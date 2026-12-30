import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

function browserCandidates(): string[] {
    if (process.env.ACM_GATE_CHROMIUM) { return [process.env.ACM_GATE_CHROMIUM]; }
    switch (process.platform) {
        case 'darwin':
            return [
                '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
                '/Applications/Chromium.app/Contents/MacOS/Chromium',
                '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
            ];
        case 'win32': {
            const roots = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA];
            return ['Google/Chrome/Application/chrome.exe', 'Microsoft/Edge/Application/msedge.exe']
                .flatMap(relative => roots.flatMap(root => root ? [join(root, relative)] : []));
        }
        default:
            // Ubuntu CI can also have a chromium snap shim without a working sandbox.
            return ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
    }
}

export const chrome = browserCandidates().find(file => existsSync(file));
if (!chrome && (process.env.ACM_GATE_CHROMIUM || process.env.CI)) {
    throw new Error('Offline browser tests require Chrome, Chromium or Edge. Set ACM_GATE_CHROMIUM to the browser executable.');
}

// On Windows, GUI-subsystem Chrome/Edge detaches --dump-dom stdout when spawning child processes.
// Use ephemeral localhost CDP (--remote-debugging-port=0) to retrieve the rendered DOM reliably.
function renderViaCdp(bin: string, profileDir: string, fileUrl: string, virtualTimeMs?: number): string {
    const script = `
        const { spawn } = require('node:child_process');
        const fs = require('node:fs');
        const path = require('node:path');
        const [bin, profileDir, fileUrl, vtRaw] = process.argv.slice(1);
        const virtualTimeMs = vtRaw ? Number(vtRaw) : 0;
        const child = spawn(bin, [
            '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
            '--disable-background-networking', '--disable-component-update',
            '--host-resolver-rules=MAP * ~NOTFOUND', '--use-mock-keychain', '--password-store=basic',
            '--remote-debugging-port=0', '--user-data-dir=' + profileDir, fileUrl,
        ], { stdio: 'ignore', windowsHide: true });
        (async () => {
            const portFile = path.join(profileDir, 'DevToolsActivePort');
            let ws;
            try {
                let pageUrl;
                for (let i = 0; i < 100 && !pageUrl; i++) {
                    if (fs.existsSync(portFile)) {
                        try {
                            const [port] = fs.readFileSync(portFile, 'utf8').trim().split(/\\r?\\n/);
                            const targets = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
                            pageUrl = targets.find(t => t.type === 'page')?.webSocketDebuggerUrl;
                        } catch {}
                    }
                    if (!pageUrl) await new Promise(r => setTimeout(r, 50));
                }
                if (!pageUrl) throw new Error('Timed out waiting for headless Chromium CDP');
                ws = new WebSocket(pageUrl);
                await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
                let seq = 0;
                const pending = new Map();
                const events = [];
                ws.onmessage = ev => {
                    const msg = JSON.parse(ev.data);
                    if (msg.id && pending.has(msg.id)) {
                        const { res, rej } = pending.get(msg.id);
                        pending.delete(msg.id);
                        if (msg.error) rej(new Error(msg.error.message));
                        else res(msg.result);
                    } else if (msg.method) {
                        for (const fn of events) fn(msg);
                    }
                };
                const call = (method, params = {}) => new Promise((res, rej) => {
                    const id = ++seq;
                    pending.set(id, { res, rej });
                    ws.send(JSON.stringify({ id, method, params }));
                });
                const evalExpr = async expression => {
                    const r = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
                    return r?.result?.value ?? '';
                };
                // Wait for page load + iframe script completion (with extra budget if virtualTimeMs was requested).
                const deadline = Date.now() + Math.max(8000, virtualTimeMs + 5000);
                while (Date.now() < deadline) {
                    const done = await evalExpr('document.readyState === "complete" && (!document.querySelector("iframe") || (document.body && document.body.textContent.trim().length > 0))');
                    if (done) break;
                    await new Promise(r => setTimeout(r, 40));
                }
                const html = await evalExpr('document.documentElement.outerHTML');
                process.stdout.write(html);
                await call('Browser.close').catch(() => {});
            } finally {
                try { ws?.close(); } catch {}
                if (child.exitCode === null) {
                    try { child.kill(); } catch {}
                    await new Promise(resolve => {
                        const t = setTimeout(resolve, 600);
                        child.once('exit', () => { clearTimeout(t); resolve(undefined); });
                    });
                }
            }
        })().catch(err => { console.error(err?.stack || err); process.exitCode = 1; });
    `;
    return execFileSync(
        process.execPath,
        ['-e', script, bin, profileDir, fileUrl, virtualTimeMs ? String(virtualTimeMs) : ''],
        { encoding: 'utf8', timeout: 17_000, maxBuffer: 8 * 1024 * 1024, windowsHide: true },
    );
}

// Desktop Chrome can clamp --window-size. An iframe gives the panel the actual target viewport.
export function renderOffline(html: string, width: number, height = 800, virtualTimeMs?: number): string {
    if (!chrome) { throw new Error('No local Chromium executable found'); }
    const dir = mkdtempSync(join(tmpdir(), 'acm-browser-'));
    try {
        const htmlPath = join(dir, 'panel.html');
        const profileDir = join(dir, 'profile');
        const srcdoc = html.replaceAll('&', '&amp;').replaceAll('"', '&quot;');
        writeFileSync(htmlPath, `<!doctype html><body><iframe width="${width}" height="${height}" srcdoc="${srcdoc}"></iframe>`);
        const fileUrl = pathToFileURL(htmlPath).href;
        if (process.platform === 'win32') {
            return renderViaCdp(chrome, profileDir, fileUrl, virtualTimeMs);
        }
        return execFileSync(chrome, [
            '--headless', ...(process.platform === 'darwin' ? ['--disable-gpu'] : []),
            '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
            '--disable-component-update', '--host-resolver-rules=MAP * ~NOTFOUND', '--use-mock-keychain',
            '--password-store=basic', '--user-data-dir=' + profileDir,
            ...(virtualTimeMs ? ['--virtual-time-budget=' + virtualTimeMs] : []),
            '--dump-dom', fileUrl,
        ], { encoding: 'utf8', timeout: 17_000, maxBuffer: 8 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    } finally {
        try { rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }); } catch { /* Windows Crashpad handle release lag */ }
    }
}
