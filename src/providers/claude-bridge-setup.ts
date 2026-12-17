// ─── Claude Code StatusLine Bridge Installer Helper ──────────────────────────
// Safely inspects, connects, or disconnects the read-only Claude Code statusLine
// bridge in `~/.claude/settings.json` on explicit user request. Never clobbers an
// unrelated user statusLine command unless `force: true` is passed (and backs up
// any replaced command cleanly first).

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import type { ClaudeBridgeInstallStatus } from './types';

export interface ClaudeBridgeSetupOptions {
    claudeHomeDir?: string;
    homedir?: () => string;
    existingPluginBinPath?: string;
    force?: boolean;
}

export interface ClaudeBridgeActionResult {
    ok: boolean;
    conflict?: boolean;
    existingCommand?: string | null;
    messageEn: string;
    messageZh: string;
    error?: string;
    status: ClaudeBridgeInstallStatus;
}

const BRIDGE_SCRIPT_FILENAME = 'anticlaudex-statusline-bridge.mjs';
const BRIDGE_BACKUP_FILENAME = 'settings.anticlaudex.bak.json';
const OWN_BRIDGE_MARKER_RE = /(?:anticlaudex-statusline-bridge|claude-statusline-bridge)\.mjs/i;

function resolveClaudeDir(options: ClaudeBridgeSetupOptions = {}): string {
    const custom = options.claudeHomeDir?.trim();
    if (custom) {
        return path.resolve(custom);
    }
    const home = (options.homedir ?? os.homedir)();
    return path.join(home, '.claude');
}

function readJsonObjectSafe(filePath: string): { ok: true; data: Record<string, unknown> } | { ok: false; error: string } {
    if (!fs.existsSync(filePath)) {
        return { ok: true, data: {} };
    }
    try {
        const raw = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '').trim();
        if (!raw) { return { ok: true, data: {} }; }
        const parsed = JSON.parse(raw) as unknown;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            return { ok: false, error: 'Existing settings.json is not a JSON object.' };
        }
        return { ok: true, data: parsed as Record<string, unknown> };
    } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
}

function writeAtomicUtf8(filePath: string, content: string, executable = false): void {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, content, 'utf8');
    if (executable && process.platform !== 'win32') {
        try { fs.chmodSync(tmp, 0o755); } catch { /* ignore chmod errors */ }
    }
    fs.renameSync(tmp, filePath);
}

function buildStandaloneBridgeScript(): string {
    return [
        '#!/usr/bin/env node',
        '// Auto-installed by Anticlaudex — read-only Claude Code statusLine bridge.',
        "import * as fs from 'node:fs';",
        "import * as os from 'node:os';",
        "import * as path from 'node:path';",
        'const MAX_BYTES = 65536;',
        'const chunks = [];',
        'let total = 0;',
        'let finished = false;',
        'const fmtTok = (n) => n >= 1e6 ? `${(n / 1e6).toFixed(1).replace(/\\.0$/, "")}M` : n >= 1000 ? `${Math.round(n / 1000)}K` : String(Math.round(n || 0));',
        'const fmtReset = (sec, now) => {',
        '  if (typeof sec !== "number" || !Number.isFinite(sec) || sec <= 0) return "";',
        '  const ms = Math.max(0, (sec > 1e12 ? sec : sec * 1000) - now);',
        '  const m = Math.floor(ms / 60000);',
        '  if (m < 60) return `${m}m`;',
        '  const h = Math.floor(m / 60);',
        '  if (h >= 24) return `${Math.floor(h / 24)}d ${h % 24}h`;',
        '  return m % 60 > 0 ? `${h}h ${m % 60}m` : `${h}h`;',
        '};',
        'function handle(raw) {',
        '  const t = String(raw || "").trim();',
        '  if (!t.startsWith("{")) return;',
        '  let p; try { p = JSON.parse(t); } catch { return; }',
        '  const now = Date.now();',
        '  const dir = path.join(os.homedir(), ".claude");',
        '  const out = path.join(dir, "anticlaudex-quota.json");',
        '  const snap = { updatedAtMs: now, sessionId: typeof p.session_id === "string" ? p.session_id : undefined, model: p.model, contextWindow: p.context_window, cost: p.cost, rateLimits: p.rate_limits };',
        '  try { fs.mkdirSync(dir, { recursive: true }); const tmp = `${out}.${process.pid}.tmp`; fs.writeFileSync(tmp, JSON.stringify(snap, null, 2)); fs.renameSync(tmp, out); } catch {}',
        '  const parts = [];',
        '  const mName = p.model?.display_name || p.model?.id || ""; if (mName) parts.push(mName);',
        '  const cu = p.context_window?.current_usage || {};',
        '  const used = (Number(cu.input_tokens) || 0) + (Number(cu.cache_read_input_tokens) || 0) + (Number(cu.cache_creation_input_tokens) || 0) + (Number(cu.output_tokens) || 0);',
        '  const lim = Number(p.context_window?.context_window_size) || 0;',
        '  const pct = typeof p.context_window?.used_percentage === "number" ? p.context_window.used_percentage : (lim > 0 && used > 0 ? (used / lim) * 100 : null);',
        '  if (used > 0 && lim > 0) parts.push(`Ctx ${fmtTok(used)}/${fmtTok(lim)} (${Math.round(pct || 0)}%)`);',
        '  else if (pct !== null) parts.push(`Ctx ${Math.round(pct)}%`);',
        '  const fh = p.rate_limits?.five_hour;',
        '  if (typeof fh?.used_percentage === "number") {',
        '    const rem = Math.max(0, Math.min(100, 100 - fh.used_percentage));',
        '    const rst = fmtReset(fh.resets_at, now);',
        '    parts.push(`5h ${Math.round(rem)}%${rst ? ` (${rst})` : ""}`);',
        '  }',
        '  if (parts.length) process.stdout.write(parts.join(" | "));',
        '}',
        'function done() { if (!finished) { finished = true; handle(Buffer.concat(chunks).toString("utf8")); } }',
        'if (process.stdin.isTTY) done();',
        'else {',
        '  const timer = setTimeout(done, 1500);',
        '  process.stdin.on("data", (c) => { const b = Buffer.isBuffer(c) ? c : Buffer.from(String(c)); if (total + b.length >= MAX_BYTES) { chunks.push(b.subarray(0, MAX_BYTES - total)); clearTimeout(timer); done(); } else { chunks.push(b); total += b.length; } });',
        '  process.stdin.on("end", () => { clearTimeout(timer); done(); });',
        '  process.stdin.on("error", () => { clearTimeout(timer); done(); });',
        '  process.stdin.resume();',
        '}',
        '',
    ].join('\n');
}

function readExistingBridgeSource(options: ClaudeBridgeSetupOptions): string {
    const home = (options.homedir ?? os.homedir)();
    const candidates = [
        options.existingPluginBinPath,
        path.join(home, '.gemini', 'config', 'plugins', 'antigravity-context-monitor', 'bin', 'claude-statusline-bridge.mjs'),
    ].filter((v): v is string => Boolean(v && v.trim()));
    for (const candidate of candidates) {
        try {
            if (fs.existsSync(candidate)) {
                const raw = fs.readFileSync(candidate, 'utf8');
                if (raw.trim().length > 0) { return raw; }
            }
        } catch {
            // Fall through to embedded standalone script
        }
    }
    return buildStandaloneBridgeScript();
}

export function inspectClaudeBridgeStatus(options: ClaudeBridgeSetupOptions = {}): ClaudeBridgeInstallStatus {
    const claudeDir = resolveClaudeDir(options);
    const settingsPath = path.join(claudeDir, 'settings.json');
    const bridgeScriptPath = path.join(claudeDir, BRIDGE_SCRIPT_FILENAME);
    const backupPath = path.join(claudeDir, BRIDGE_BACKUP_FILENAME);
    const hasBackup = fs.existsSync(backupPath);

    const parsed = readJsonObjectSafe(settingsPath);
    if (!parsed.ok) {
        return {
            state: 'not_configured',
            command: null,
            bridgeScriptPath,
            settingsPath,
            hasBackup,
        };
    }

    const sl = parsed.data.statusLine;
    const cmd = sl && typeof sl === 'object' && !Array.isArray(sl) && typeof (sl as Record<string, unknown>).command === 'string'
        ? String((sl as Record<string, unknown>).command).trim()
        : (typeof sl === 'string' ? sl.trim() : '');

    if (!cmd) {
        return { state: 'not_configured', command: null, bridgeScriptPath, settingsPath, hasBackup };
    }
    if (OWN_BRIDGE_MARKER_RE.test(cmd)) {
        return { state: 'connected', command: cmd, bridgeScriptPath, settingsPath, hasBackup };
    }
    return { state: 'custom_existing', command: cmd, bridgeScriptPath, settingsPath, hasBackup };
}

export function setupClaudeStatuslineBridge(options: ClaudeBridgeSetupOptions = {}): ClaudeBridgeActionResult {
    const current = inspectClaudeBridgeStatus(options);
    const claudeDir = resolveClaudeDir(options);
    const settingsPath = current.settingsPath;
    const bridgeScriptPath = current.bridgeScriptPath;
    const backupPath = path.join(claudeDir, BRIDGE_BACKUP_FILENAME);

    const parsed = readJsonObjectSafe(settingsPath);
    if (!parsed.ok) {
        return {
            ok: false,
            error: parsed.error,
            messageEn: `Could not read Claude settings.json: ${parsed.error}`,
            messageZh: `无法读取 Claude settings.json：${parsed.error}`,
            status: current,
        };
    }

    if (current.state === 'custom_existing' && !options.force) {
        return {
            ok: false,
            conflict: true,
            existingCommand: current.command,
            messageEn: 'Another custom statusLine is already set in ~/.claude/settings.json. Click again to replace it (a backup will be saved).',
            messageZh: '~/.claude/settings.json 中已配置其他 statusLine 命令。再次点击将备份原配置并替换为本插件桥接。',
            status: current,
        };
    }

    try {
        if (current.state === 'custom_existing' && parsed.data.statusLine !== undefined) {
            writeAtomicUtf8(backupPath, JSON.stringify({ statusLine: parsed.data.statusLine, savedAt: new Date().toISOString() }, null, 2));
        }

        const scriptSource = readExistingBridgeSource(options);
        writeAtomicUtf8(bridgeScriptPath, scriptSource, true);

        const command = `node "${bridgeScriptPath.replace(/\\/g, '/')}"`;
        const nextSettings: Record<string, unknown> = {
            ...parsed.data,
            statusLine: {
                type: 'command',
                command,
            },
        };
        writeAtomicUtf8(settingsPath, `${JSON.stringify(nextSettings, null, 2)}\n`);

        const nextStatus = inspectClaudeBridgeStatus(options);
        return {
            ok: true,
            messageEn: 'Claude Code statusLine bridge connected. Live 5h/7d quotas will appear on your next Claude Code prompt.',
            messageZh: '已连接 Claude Code statusLine 桥接。下次在 Claude Code 对话后将显示实时 5h/7d 配额。',
            status: nextStatus,
        };
    } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return {
            ok: false,
            error: msg,
            messageEn: `Failed to configure Claude Code bridge: ${msg}`,
            messageZh: `配置 Claude Code 桥接失败：${msg}`,
            status: inspectClaudeBridgeStatus(options),
        };
    }
}

export function removeClaudeStatuslineBridge(options: ClaudeBridgeSetupOptions = {}): ClaudeBridgeActionResult {
    const current = inspectClaudeBridgeStatus(options);
    const claudeDir = resolveClaudeDir(options);
    const settingsPath = current.settingsPath;
    const backupPath = path.join(claudeDir, BRIDGE_BACKUP_FILENAME);

    const parsed = readJsonObjectSafe(settingsPath);
    if (!parsed.ok) {
        return {
            ok: false,
            error: parsed.error,
            messageEn: `Could not read Claude settings.json: ${parsed.error}`,
            messageZh: `无法读取 Claude settings.json：${parsed.error}`,
            status: current,
        };
    }

    try {
        if (current.state === 'connected') {
            const nextSettings: Record<string, unknown> = { ...parsed.data };
            delete nextSettings.statusLine;
            if (fs.existsSync(backupPath)) {
                const bak = readJsonObjectSafe(backupPath);
                if (bak.ok && bak.data.statusLine !== undefined) {
                    nextSettings.statusLine = bak.data.statusLine;
                }
                try { fs.unlinkSync(backupPath); } catch { /* ignore */ }
            }
            writeAtomicUtf8(settingsPath, `${JSON.stringify(nextSettings, null, 2)}\n`);
        }

        if (fs.existsSync(current.bridgeScriptPath)) {
            try { fs.unlinkSync(current.bridgeScriptPath); } catch { /* ignore */ }
        }

        const nextStatus = inspectClaudeBridgeStatus(options);
        return {
            ok: true,
            messageEn: nextStatus.state === 'custom_existing'
                ? 'Removed Anticlaudex bridge and restored your previous statusLine.'
                : 'Removed Anticlaudex statusLine bridge from ~/.claude/settings.json.',
            messageZh: nextStatus.state === 'custom_existing'
                ? '已移除 Anticlaudex 桥接并恢复原有的 statusLine 配置。'
                : '已从 ~/.claude/settings.json 移除 Anticlaudex statusLine 桥接。',
            status: nextStatus,
        };
    } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return {
            ok: false,
            error: msg,
            messageEn: `Failed to remove Claude Code bridge: ${msg}`,
            messageZh: `移除 Claude Code 桥接失败：${msg}`,
            status: inspectClaudeBridgeStatus(options),
        };
    }
}
