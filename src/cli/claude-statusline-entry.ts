// ─── Claude Code StatusLine Bridge Entrypoint ────────────────────────────────
// Reads Claude Code's statusLine JSON payload from stdin, atomically persists
// live rate_limits (5h / 7d), context_window, model, and cost to
// `~/.claude/anticlaudex-quota.json` for Anticlaudex IDE/Sidecar, and prints a
// clean status line to stdout for Claude Code CLI.
//
// Zero external dependencies — Node built-ins only.

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

const MAX_STDIN_BYTES = 64 * 1024;
const STDIN_TIMEOUT_MS = 1500;

export interface ClaudeBridgeOptions {
    claudeHomeDir?: string;
    noOutput?: boolean;
    noColor?: boolean;
    showCost?: boolean;
    help?: boolean;
}

export function parseBridgeArgs(argv: readonly string[]): ClaudeBridgeOptions {
    const opts: ClaudeBridgeOptions = {};
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg === '--help' || arg === '-h') { opts.help = true; }
        else if (arg === '--no-output') { opts.noOutput = true; }
        else if (arg === '--no-color') { opts.noColor = true; }
        else if (arg === '--show-cost') { opts.showCost = true; }
        else if (arg === '--claude-dir' && argv[i + 1]) { opts.claudeHomeDir = argv[++i]; }
    }
    return opts;
}

function fmtTokens(n: number): string {
    if (!Number.isFinite(n) || n <= 0) { return '0'; }
    if (n >= 1_000_000) { return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`; }
    if (n >= 1_000) { return `${Math.round(n / 1_000)}K`; }
    return String(Math.round(n));
}

function fmtResetCountdown(resetsAtSec: number | undefined, nowMs: number): string {
    if (typeof resetsAtSec !== 'number' || !Number.isFinite(resetsAtSec) || resetsAtSec <= 0) { return ''; }
    const targetMs = resetsAtSec > 1e12 ? resetsAtSec : resetsAtSec * 1000;
    const diffMs = Math.max(0, targetMs - nowMs);
    const totalMin = Math.floor(diffMs / 60_000);
    if (totalMin < 60) { return `${totalMin}m`; }
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    if (h >= 24) {
        const d = Math.floor(h / 24);
        const remH = h % 24;
        return `${d}d ${remH}h`;
    }
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

export function processClaudeStatuslinePayload(
    rawJson: string,
    options: ClaudeBridgeOptions = {},
    nowMs = Date.now(),
): { line: string; snapshotPath: string | null } {
    const trimmed = rawJson.trim();
    if (!trimmed.startsWith('{')) {
        return { line: '', snapshotPath: null };
    }
    let payload: Record<string, unknown>;
    try {
        payload = JSON.parse(trimmed) as Record<string, unknown>;
    } catch {
        return { line: '', snapshotPath: null };
    }

    const claudeDir = options.claudeHomeDir?.trim() || path.join(os.homedir(), '.claude');
    const snapshotPath = path.join(claudeDir, 'anticlaudex-quota.json');

    const snapshot = {
        updatedAtMs: nowMs,
        sessionId: typeof payload.session_id === 'string' ? payload.session_id : undefined,
        model: payload.model && typeof payload.model === 'object' ? payload.model : undefined,
        contextWindow: payload.context_window && typeof payload.context_window === 'object' ? payload.context_window : undefined,
        cost: payload.cost && typeof payload.cost === 'object' ? payload.cost : undefined,
        rateLimits: payload.rate_limits && typeof payload.rate_limits === 'object' ? payload.rate_limits : undefined,
    };

    try {
        fs.mkdirSync(claudeDir, { recursive: true });
        const tmpPath = `${snapshotPath}.${process.pid}.tmp`;
        fs.writeFileSync(tmpPath, JSON.stringify(snapshot, null, 2), 'utf8');
        fs.renameSync(tmpPath, snapshotPath);
    } catch {
        // Non-fatal: still render terminal statusline if filesystem is read-only
    }

    if (options.noOutput) {
        return { line: '', snapshotPath };
    }

    const modelObj = (snapshot.model as Record<string, unknown> | undefined) ?? {};
    const cw = (snapshot.contextWindow as Record<string, unknown> | undefined) ?? {};
    const costObj = (snapshot.cost as Record<string, unknown> | undefined) ?? {};
    const rl = (snapshot.rateLimits as Record<string, unknown> | undefined) ?? {};
    const five = (rl.five_hour as Record<string, unknown> | undefined) ?? {};

    const parts: string[] = [];
    const modelName = typeof modelObj.display_name === 'string' && modelObj.display_name
        ? modelObj.display_name
        : (typeof modelObj.id === 'string' ? modelObj.id : '');
    if (modelName) { parts.push(modelName); }

    const cu = (cw.current_usage as Record<string, unknown> | undefined) ?? {};
    const usedTok = (Number(cu.input_tokens) || 0)
        + (Number(cu.cache_read_input_tokens) || 0)
        + (Number(cu.cache_creation_input_tokens) || 0)
        + (Number(cu.output_tokens) || 0);
    const limitTok = Number(cw.context_window_size) || 0;
    const usedPct = typeof cw.used_percentage === 'number'
        ? cw.used_percentage
        : (limitTok > 0 && usedTok > 0 ? (usedTok / limitTok) * 100 : null);
    if (usedTok > 0 && limitTok > 0) {
        parts.push(`Ctx ${fmtTokens(usedTok)}/${fmtTokens(limitTok)} (${Math.round(usedPct ?? 0)}%)`);
    } else if (usedPct !== null) {
        parts.push(`Ctx ${Math.round(usedPct)}%`);
    }

    if (typeof five.used_percentage === 'number' && Number.isFinite(five.used_percentage)) {
        const rem = Math.max(0, Math.min(100, 100 - five.used_percentage));
        const reset = fmtResetCountdown(typeof five.resets_at === 'number' ? five.resets_at : undefined, nowMs);
        parts.push(`5h ${Math.round(rem)}%${reset ? ` (${reset})` : ''}`);
    }

    if (options.showCost && typeof costObj.total_cost_usd === 'number' && Number.isFinite(costObj.total_cost_usd)) {
        parts.push(`$${costObj.total_cost_usd.toFixed(2)}`);
    }

    return { line: parts.join(' | '), snapshotPath };
}

function readStdinBounded(): Promise<string> {
    return new Promise((resolve) => {
        if (process.stdin.isTTY) {
            resolve('');
            return;
        }
        const chunks: Buffer[] = [];
        let total = 0;
        let done = false;
        const finish = () => {
            if (done) { return; }
            done = true;
            clearTimeout(timer);
            resolve(Buffer.concat(chunks).toString('utf8'));
        };
        const timer = setTimeout(finish, STDIN_TIMEOUT_MS);
        process.stdin.on('data', (chunk: Buffer) => {
            const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
            if (total + buf.length > MAX_STDIN_BYTES) {
                const remain = MAX_STDIN_BYTES - total;
                if (remain > 0) { chunks.push(buf.subarray(0, remain)); }
                finish();
                return;
            }
            chunks.push(buf);
            total += buf.length;
        });
        process.stdin.on('end', finish);
        process.stdin.on('error', finish);
        process.stdin.resume();
    });
}

async function main(): Promise<void> {
    const opts = parseBridgeArgs(process.argv.slice(2));
    if (opts.help) {
        process.stdout.write(
            'claude-statusline-bridge — Save Claude Code rate_limits to ~/.claude/anticlaudex-quota.json\n'
            + 'Options: --no-output, --show-cost, --claude-dir <path>, --help\n',
        );
        return;
    }
    const stdin = await readStdinBounded();
    const { line } = processClaudeStatuslinePayload(stdin, opts);
    if (line && !opts.noOutput) {
        process.stdout.write(line);
    }
}

if (typeof __ACM_IMPORT_META_MAIN__ !== 'undefined' ? __ACM_IMPORT_META_MAIN__ : (process.argv[1] && /claude-statusline/i.test(process.argv[1]))) {
    void main();
}

declare const __ACM_IMPORT_META_MAIN__: boolean | undefined;
