// ─── Phase 2 Scaffold: Headless CLI Plan Runner ──────────────────────────────
// Safe, ToS-compliant skeleton for optionally invoking official user-installed
// CLIs (`claude`, `codex`, `agy`) against plans managed by `plan-orchestrator.ts`.
//
// Design guarantees:
//   • DISABLED by default (`enabled: false`). Zero background execution without
//     explicit opt-in (`planCliRunnerEnabled: true`), viewing the Plans section,
//     or clicking Refresh inside the Plans section — and only when the plans dir exists.
//   • NEVER reads OAuth tokens or calls private provider HTTP endpoints.
//   • Builds strictly argv-array invocations (never `sh -c` / `cmd /c` / `shell: true`).
//   • Uses `AbortController` signals for cancellation (no `kill`/`taskkill` calls).
//   • Enforces `maxRounds` escalation cap to prevent infinite fix↔review loops.
//
// Zero VS Code, DOM, or external npm dependencies.

import { execFile, spawn } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
    linkPlanSession,
    resolvePlansDir,
    writePlanHandoffFile,
    type OrchestratorProvider,
    type PlanDefaultRoles,
    type PlanDocument,
    type PlanHandoffMode,
    type PlanHandoffResult,
    type PlanRole,
} from './plan-orchestrator';

export interface CliProviderProfile {
    provider: OrchestratorProvider;
    binaryName: string;
    overridePath?: string;
    extraArgs?: readonly string[];
}

export interface CliDetectionResult {
    provider: OrchestratorProvider;
    available: boolean;
    resolvedPath: string | null;
    version: string | null;
    source: 'override' | 'path' | 'extension' | 'standard' | 'missing';
    /** Optional human-readable diagnostic (e.g. npm shim without JS target or invalid override). */
    statusNote?: string;
    /** True when a companion IDE/App extension (`anthropic.claude-code` or `openai.chatgpt`) is detected. */
    extensionDetected?: boolean;
    /** Best-effort check whether local credentials/API key env exist for subscription/CLI execution. */
    authReady?: boolean;
    /** Human-readable auth readiness detail. */
    authNote?: string;
}

export interface DetectCliToolOptions {
    env?: NodeJS.ProcessEnv;
    platform?: NodeJS.Platform;
    homedir?: string;
    claudeHomeDir?: string;
    codexHomeDir?: string;
}

export type CliInstallMethodId = 'npm' | 'native' | 'winget' | 'brew';

export interface CliInstallOption {
    id: CliInstallMethodId;
    label: string;
    command: string;
    automated: boolean;
    availableOnHost: boolean;
    recommended?: boolean;
}

export interface CliProviderSetupGuide {
    provider: OrchestratorProvider;
    displayName: string;
    binaryName: string;
    status: CliDetectionResult;
    installOptions: CliInstallOption[];
    loginCommand: string;
    quotaNote: string;
    docsUrl: string;
}

export interface CliInstallResult {
    ok: boolean;
    provider: OrchestratorProvider;
    method: CliInstallMethodId;
    output: string;
    error?: string;
    detection: CliDetectionResult;
}

export interface CliProgressEvent {
    sessionId?: string;
    message?: string;
    stream: 'stdout' | 'stderr';
}

const ALLOWED_CLI_BASENAMES = new Set(['claude', 'agy', 'codex']);
export const PLAN_CLI_PROBE_INTERVAL_MS = 10 * 60_000;
const NPM_SHIM_MAX_BYTES = 64 * 1024;
const NPM_SHIM_NON_RUNNABLE_NOTE = 'Installed (npm shim, not runnable without shell)';
const MAX_CLI_CAPTURE_BYTES = 512 * 1024;
const DEFAULT_CLI_INSTALL_TIMEOUT_MS = 3 * 60_000;

export function validateCliOverridePath(
    rawPath: string,
): { ok: true; path: string } | { ok: false; reason: string } {
    const trimmed = typeof rawPath === 'string' ? rawPath.trim() : '';
    if (!trimmed) {
        return { ok: false, reason: 'Empty override path' };
    }
    const isAbs = path.isAbsolute(trimmed) || /^[a-zA-Z]:[\\/]/.test(trimmed);
    if (!isAbs) {
        return { ok: false, reason: 'Override path must be absolute' };
    }
    let st: fs.Stats;
    try {
        st = fs.statSync(trimmed);
    } catch {
        return { ok: false, reason: 'Override path does not exist' };
    }
    if (!st.isFile()) {
        return { ok: false, reason: 'Override path is not a file' };
    }
    const base = path.win32.basename(trimmed).toLowerCase().replace(/\.(exe|cmd|bat|com)$/i, '');
    if (!ALLOWED_CLI_BASENAMES.has(base)) {
        return { ok: false, reason: 'Override binary must be claude, agy, or codex' };
    }
    return { ok: true, path: trimmed };
}

function getEnvValueCaseInsensitive(env: NodeJS.ProcessEnv, key: string): string {
    if (typeof env[key] === 'string') { return env[key] as string; }
    const upper = key.toUpperCase();
    for (const [k, v] of Object.entries(env)) {
        if (k.toUpperCase() === upper && typeof v === 'string') { return v; }
    }
    return '';
}

function isExistingFile(filePath: string): boolean {
    try {
        return fs.statSync(filePath).isFile();
    } catch {
        return false;
    }
}

function resolveDetectionHomeDir(options: DetectCliToolOptions | undefined, platform: NodeJS.Platform): string {
    if (typeof options?.homedir === 'string') {
        return options.homedir.trim();
    }
    if (options?.env !== undefined || platform !== process.platform) {
        return '';
    }
    try {
        return os.homedir();
    } catch {
        return '';
    }
}

function getStandardCliCandidatePaths(
    binaryName: string,
    platform: NodeJS.Platform,
    env: NodeJS.ProcessEnv,
    homedir: string,
): string[] {
    const candidates: string[] = [];
    const pushUnique = (p: string) => {
        if (p && !candidates.includes(p)) { candidates.push(p); }
    };
    if (platform === 'win32') {
        const localAppData = getEnvValueCaseInsensitive(env, 'LOCALAPPDATA');
        const appData = getEnvValueCaseInsensitive(env, 'APPDATA');
        const userProfile = getEnvValueCaseInsensitive(env, 'USERPROFILE') || homedir;
        if (binaryName === 'claude') {
            if (userProfile) {
                pushUnique(path.win32.join(userProfile, '.local', 'bin', 'claude.exe'));
            }
            if (localAppData) {
                pushUnique(path.win32.join(localAppData, 'Programs', 'claude', 'claude.exe'));
                pushUnique(path.win32.join(localAppData, 'Microsoft', 'WinGet', 'Links', 'claude.exe'));
            }
            if (appData) {
                pushUnique(path.win32.join(appData, 'npm', 'claude.cmd'));
            }
        } else if (binaryName === 'agy') {
            if (userProfile) {
                pushUnique(path.win32.join(userProfile, '.local', 'bin', 'agy.exe'));
                pushUnique(path.win32.join(userProfile, '.gemini', 'bin', 'agy.exe'));
            }
            if (localAppData) {
                pushUnique(path.win32.join(localAppData, 'Programs', 'antigravity', 'agy.exe'));
                pushUnique(path.win32.join(localAppData, 'Programs', 'Antigravity', 'agy.exe'));
                pushUnique(path.win32.join(localAppData, 'Programs', 'Antigravity', 'bin', 'agy.exe'));
                pushUnique(path.win32.join(localAppData, 'Programs', 'Antigravity', 'bin', 'agy.cmd'));
                pushUnique(path.win32.join(localAppData, 'Programs', 'agy', 'agy.exe'));
                pushUnique(path.win32.join(localAppData, 'Microsoft', 'WinGet', 'Links', 'agy.exe'));
            }
        } else if (binaryName === 'codex') {
            if (userProfile) {
                pushUnique(path.win32.join(userProfile, '.local', 'bin', 'codex.exe'));
            }
            if (localAppData) {
                pushUnique(path.win32.join(localAppData, 'Microsoft', 'WinGet', 'Links', 'codex.exe'));
            }
            if (appData) {
                pushUnique(path.win32.join(appData, 'npm', 'codex.cmd'));
            }
        }
        return candidates;
    }

    if (homedir) {
        pushUnique(path.posix.join(homedir, '.local', 'bin', binaryName));
        pushUnique(path.posix.join(homedir, '.npm-global', 'bin', binaryName));
        if (binaryName === 'agy') {
            pushUnique(path.posix.join(homedir, '.gemini', 'bin', 'agy'));
        }
    }
    if (platform === 'darwin') {
        pushUnique(`/opt/homebrew/bin/${binaryName}`);
    }
    pushUnique(`/usr/local/bin/${binaryName}`);
    pushUnique(`/usr/bin/${binaryName}`);
    return candidates;
}

function resolvePathEntriesBinary(
    binaryName: string,
    platform: NodeJS.Platform,
    env: NodeJS.ProcessEnv,
): string | null {
    if (platform === 'win32') {
        const pathVar = getEnvValueCaseInsensitive(env, 'PATH');
        const pathExtRaw = getEnvValueCaseInsensitive(env, 'PATHEXT') || '.EXE;.CMD;.BAT;.COM';
        const exts = pathExtRaw.split(';').map(e => e.trim()).filter(Boolean);
        const dirs = pathVar.split(';').map(d => d.trim().replace(/^"(.*)"$/, '$1')).filter(Boolean);
        for (const dir of dirs) {
            if (!path.win32.isAbsolute(dir)) { continue; }
            for (const ext of exts) {
                const candidate = path.join(dir, `${binaryName}${ext.toLowerCase()}`);
                if (isExistingFile(candidate)) { return candidate; }
                if (ext !== ext.toLowerCase()) {
                    const candidateOrig = path.join(dir, `${binaryName}${ext}`);
                    if (isExistingFile(candidateOrig)) { return candidateOrig; }
                }
            }
        }
        return null;
    }

    const pathVar = typeof env.PATH === 'string' ? env.PATH : '';
    for (const rawSeg of pathVar.split(':')) {
        const dir = rawSeg.trim();
        if (!dir || !path.posix.isAbsolute(dir)) { continue; }
        const candidate = path.posix.join(dir, binaryName);
        if (isExistingFile(candidate)) { return candidate; }
    }
    return null;
}

function getExtensionRoots(homedir: string): string[] {
    if (!homedir) { return []; }
    return [
        path.join(homedir, '.antigravity', 'extensions'),
        path.join(homedir, '.antigravityide', 'extensions'),
        path.join(homedir, '.antigravity-ide', 'extensions'),
        path.join(homedir, '.vscode', 'extensions'),
        path.join(homedir, '.vscode-insiders', 'extensions'),
        path.join(homedir, '.cursor', 'extensions'),
    ];
}

function compareSemverFolderDesc(a: string, b: string): number {
    const parseNums = (s: string): number[] => (s.match(/\d+/g) ?? []).map(n => Number(n));
    const na = parseNums(a);
    const nb = parseNums(b);
    const len = Math.max(na.length, nb.length);
    for (let i = 0; i < len; i++) {
        const diff = (nb[i] ?? 0) - (na[i] ?? 0);
        if (diff !== 0) { return diff; }
    }
    return b.localeCompare(a);
}

/**
 * Inspect installed IDE/App extensions (`anthropic.claude-code-*` / `openai.chatgpt-*`)
 * for a companion bundled CLI binary so extension users do not need a duplicate global install.
 */
export function detectExtensionBundleCli(
    provider: OrchestratorProvider,
    homedir: string,
    platform: NodeJS.Platform = process.platform,
): { extensionDetected: boolean; binaryPath: string | null } {
    if (!homedir || (provider !== 'codex' && provider !== 'claude-code')) {
        return { extensionDetected: false, binaryPath: null };
    }
    const prefix = provider === 'codex' ? 'openai.chatgpt-' : 'anthropic.claude-code-';
    let extensionDetected = false;
    const isWin = platform === 'win32';
    const exeSuffix = isWin ? '.exe' : '';

    for (const root of getExtensionRoots(homedir)) {
        let entries: string[];
        try {
            entries = fs.readdirSync(root)
                .filter(name => name.toLowerCase().startsWith(prefix))
                .sort(compareSemverFolderDesc);
        } catch {
            continue;
        }
        if (!entries.length) { continue; }
        extensionDetected = true;
        for (const folder of entries) {
            const extDir = path.join(root, folder);
            if (provider === 'codex') {
                const archCandidates = isWin
                    ? ['windows-x86_64', 'windows-aarch64']
                    : (platform === 'darwin' ? ['macos-aarch64', 'macos-x86_64'] : ['linux-x86_64', 'linux-aarch64']);
                for (const archDir of archCandidates) {
                    const candidate = path.join(extDir, 'bin', archDir, `codex${exeSuffix}`);
                    if (isExistingFile(candidate)) {
                        return { extensionDetected: true, binaryPath: candidate };
                    }
                }
                const direct = path.join(extDir, 'bin', `codex${exeSuffix}`);
                if (isExistingFile(direct)) {
                    return { extensionDetected: true, binaryPath: direct };
                }
            } else {
                const candidates = [
                    path.join(extDir, 'resources', 'native-binary', `claude${exeSuffix}`),
                    path.join(extDir, 'resources', `claude${exeSuffix}`),
                    path.join(extDir, 'bin', `claude${exeSuffix}`),
                ];
                for (const candidate of candidates) {
                    if (isExistingFile(candidate)) {
                        return { extensionDetected: true, binaryPath: candidate };
                    }
                }
            }
        }
    }
    return { extensionDetected, binaryPath: null };
}

export function resolveWindowsBinary(
    binaryName: string,
    env: NodeJS.ProcessEnv = process.env,
): string | null {
    const pathHit = resolvePathEntriesBinary(binaryName, 'win32', env);
    if (pathHit) { return pathHit; }
    for (const known of getStandardCliCandidatePaths(binaryName, 'win32', env, '')) {
        if (isExistingFile(known)) { return known; }
    }
    return null;
}

/**
 * Parse an npm-generated `.cmd`/`.bat` shim to extract the underlying JS entrypoint
 * so Node can execute it directly via argv without `shell: true`.
 */
export function parseNpmCmdShim(cmdFilePath: string): string | null {
    let content: string;
    try {
        const st = fs.statSync(cmdFilePath);
        if (!st.isFile() || st.size <= 0 || st.size > NPM_SHIM_MAX_BYTES) { return null; }
        content = fs.readFileSync(cmdFilePath, 'utf8');
    } catch {
        return null;
    }
    const baseDir = path.dirname(cmdFilePath);
    const patterns = [
        /"%(?:~)?dp0%[\\/]([^"]+\.(?:js|mjs|cjs))"/gi,
        /%(?:~)?dp0%[\\/]([^\s"']+\.(?:js|mjs|cjs))/gi,
    ];
    for (const re of patterns) {
        let m: RegExpExecArray | null;
        while ((m = re.exec(content)) !== null) {
            const rel = m[1].replace(/[\\/]+/g, path.sep);
            const target = path.resolve(baseDir, rel);
            if (isExistingFile(target)) {
                return target;
            }
        }
    }
    return null;
}

export interface CliInvocationSpec {
    provider: OrchestratorProvider;
    mode: PlanHandoffMode;
    command: string;
    args: string[];
    cwd: string;
    timeoutMs: number;
    displayCommand: string;
}

export type PlanRunPhase =
    | 'idle'
    | 'running'
    | 'awaiting_review'
    | 'fixing'
    | 'completed'
    | 'failed'
    | 'cancelled'
    | 'max_rounds_reached';

export interface PlanRunState {
    planId: string;
    phase: PlanRunPhase;
    provider: OrchestratorProvider;
    mode: PlanHandoffMode;
    round: number;
    maxRounds: number;
    worktreeBranch: string | null;
    startedAtMs: number | null;
    finishedAtMs: number | null;
    lastMessage: string | null;
    sessionId?: string | null;
}

/** Optional per-plan git worktree isolation interface (implemented when enabling Phase 2 execution). */
export interface WorktreeGuard {
    ensureWorktree(planId: string, baseBranch?: string): Promise<{ worktreePath: string; branchName: string }>;
    diffStat(worktreePath: string): Promise<string>;
    cleanupWorktree(worktreePath: string, deleteBranch?: boolean): Promise<void>;
}

export interface CliExecResult {
    exitCode: number;
    stdout: string;
    stderr: string;
}

export type CliVersionProbeFn = (
    binary: string,
    args: readonly string[],
    timeoutMs: number,
) => Promise<CliExecResult>;

export type CliExecutorFn = (
    spec: CliInvocationSpec,
    signal: AbortSignal,
    onProgress?: (event: CliProgressEvent) => void,
) => Promise<CliExecResult>;

export const DEFAULT_CLI_TIMEOUT_MS = 10 * 60_000;
export const DEFAULT_CLI_PROBE_TIMEOUT_MS = 2_500;

export const DEFAULT_CLI_PROFILES: Readonly<Record<OrchestratorProvider, CliProviderProfile>> = Object.freeze({
    'claude-code': {
        provider: 'claude-code',
        binaryName: 'claude',
        extraArgs: [],
    },
    antigravity: {
        provider: 'antigravity',
        binaryName: 'agy',
        extraArgs: [],
    },
    codex: {
        provider: 'codex',
        binaryName: 'codex',
        extraArgs: [],
    },
});

export function resolveCliProfile(
    provider: OrchestratorProvider,
    overridePaths?: Partial<Record<OrchestratorProvider, string>>,
): CliProviderProfile {
    const base = DEFAULT_CLI_PROFILES[provider];
    const override = overridePaths?.[provider]?.trim();
    return {
        ...base,
        ...(override ? { overridePath: override } : {}),
    };
}

/** Sanitized git branch name for per-plan worktree isolation. */
export function planWorktreeBranchName(planId: string): string {
    const safe = planId
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9._-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 48) || 'task';
    return `plan/${safe}`;
}

function shellQuotePreview(arg: string): string {
    if (/^[a-zA-Z0-9._/:=-]+$/.test(arg)) { return arg; }
    return `"${arg.replace(/"/g, '\\"')}"`;
}

/**
 * Deterministically build an argv-only CLI invocation for dry-run previews
 * and opt-in Phase 2 execution. Never builds shell command strings.
 */
export function buildCliInvocation(
    plan: PlanDocument | null,
    mode: PlanHandoffMode,
    prompt: string,
    profile: CliProviderProfile,
    workspaceRoot: string,
    options?: {
        timeoutMs?: number;
        worktreePath?: string;
        autoApprove?: boolean;
        resolvedBinaryPath?: string | null;
    },
): CliInvocationSpec {
    const rawTarget = profile.overridePath?.trim()
        || options?.resolvedBinaryPath?.trim()
        || profile.binaryName;
    const isJsEntrypoint = /\.(?:js|mjs|cjs)$/i.test(rawTarget);
    const command = isJsEntrypoint ? process.execPath : rawTarget;
    const cwd = path.resolve(options?.worktreePath || workspaceRoot);
    const timeoutMs = Math.max(5_000, options?.timeoutMs ?? DEFAULT_CLI_TIMEOUT_MS);
    const extra = [...(profile.extraArgs ?? [])];
    const autoApprove = options?.autoApprove === true;
    let providerArgs: string[];

    if (profile.provider === 'claude-code') {
        const permissionMode = mode === 'review' ? 'plan' : (autoApprove ? 'acceptEdits' : 'default');
        providerArgs = ['-p', prompt, '--permission-mode', permissionMode, '--output-format', 'stream-json', '--verbose', ...extra];
    } else if (profile.provider === 'codex') {
        providerArgs = mode === 'review'
            ? ['exec', '--sandbox', 'read-only', '--json', '--skip-git-repo-check', ...extra, prompt]
            : (autoApprove
                ? ['exec', '--full-auto', '--json', '--skip-git-repo-check', ...extra, prompt]
                : ['exec', '--json', '--skip-git-repo-check', ...extra, prompt]);
    } else {
        // Antigravity (`agy`) CLI headless invocation
        providerArgs = ['-p', prompt, ...extra];
    }

    const args = isJsEntrypoint ? [rawTarget, ...providerArgs] : providerArgs;
    const previewArgs = args.map(a => a === prompt ? `<prompt:${prompt.length} chars>` : a);
    const displayCommand = [shellQuotePreview(command), ...previewArgs.map(shellQuotePreview)].join(' ');

    return {
        provider: profile.provider,
        mode,
        command,
        args,
        cwd,
        timeoutMs,
        displayCommand,
    };
}

function redactCliOutputExcerpt(raw: string, maxLen = 220): string {
    const clean = raw
        .replace(/\b(?:sk-(?:ant-|proj-)?[A-Za-z0-9_-]{16,}|Bearer\s+[A-Za-z0-9._~+/=-]+)\b/gi, '[REDACTED]')
        .replace(/[\x00-\x1F\x7F]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    return clean.length <= maxLen ? clean : `${clean.slice(0, maxLen - 1)}…`;
}

/**
 * Parse one NDJSON event line from `claude --output-format stream-json` or `codex exec --json`
 * to extract the canonical session ID (`claude:<id>` / `codex:<id>`) and concise progress snippet.
 */
export function parseCliStreamLine(
    provider: OrchestratorProvider,
    line: string,
): { sessionId?: string; message?: string } {
    const trimmed = line.trim();
    if (!trimmed) { return {}; }
    if (!trimmed.startsWith('{')) {
        return { message: redactCliOutputExcerpt(trimmed, 180) };
    }
    let parsed: Record<string, unknown>;
    try {
        const obj = JSON.parse(trimmed) as unknown;
        if (!obj || typeof obj !== 'object' || Array.isArray(obj)) { return {}; }
        parsed = obj as Record<string, unknown>;
    } catch {
        return {};
    }

    let sessionId: string | undefined;
    const rawSid = typeof parsed.session_id === 'string' && parsed.session_id.trim()
        ? parsed.session_id.trim()
        : (typeof parsed.thread_id === 'string' && parsed.thread_id.trim() ? parsed.thread_id.trim() : '');
    if (rawSid) {
        if (provider === 'claude-code') {
            sessionId = rawSid.startsWith('claude:') ? rawSid : `claude:${rawSid}`;
        } else if (provider === 'codex') {
            sessionId = rawSid.startsWith('codex:') ? rawSid : `codex:${rawSid}`;
        } else {
            sessionId = rawSid;
        }
    }

    let message: string | undefined;
    if (provider === 'claude-code') {
        if (typeof parsed.result === 'string' && parsed.result.trim()) {
            message = redactCliOutputExcerpt(parsed.result, 200);
        } else if (parsed.message && typeof parsed.message === 'object') {
            const msgObj = parsed.message as Record<string, unknown>;
            const content = Array.isArray(msgObj.content) ? msgObj.content : [];
            for (const block of content) {
                if (!block || typeof block !== 'object') { continue; }
                const b = block as Record<string, unknown>;
                if (b.type === 'text' && typeof b.text === 'string' && b.text.trim()) {
                    message = redactCliOutputExcerpt(b.text, 180);
                } else if (b.type === 'tool_use' && typeof b.name === 'string') {
                    message = `Tool: ${b.name}`;
                }
            }
        }
    } else if (provider === 'codex') {
        const item = parsed.item && typeof parsed.item === 'object' ? (parsed.item as Record<string, unknown>) : null;
        if (item) {
            if (typeof item.text === 'string' && item.text.trim()) {
                message = redactCliOutputExcerpt(item.text, 180);
            } else if (typeof item.command === 'string' && item.command.trim()) {
                message = `Cmd: ${redactCliOutputExcerpt(item.command, 140)}`;
            } else if (typeof item.type === 'string') {
                message = `Step: ${item.type}`;
            }
        } else if (parsed.type === 'turn.completed') {
            message = 'Turn completed.';
        } else if (typeof parsed.message === 'string' && parsed.message.trim()) {
            message = redactCliOutputExcerpt(parsed.message, 180);
        }
    } else if (typeof parsed.message === 'string' && parsed.message.trim()) {
        message = redactCliOutputExcerpt(parsed.message, 180);
    }

    return {
        ...(sessionId ? { sessionId } : {}),
        ...(message ? { message } : {}),
    };
}

function buildSanitizedCliChildEnv(parent: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
    const child: NodeJS.ProcessEnv = Object.create(null);
    for (const key of Object.keys(parent)) {
        const norm = key.toUpperCase().replace(/-/g, '_');
        if (
            /^(?:ANTIGRAVITY|AGY|CODEIUM)_(?:LS|LANGUAGE_SERVER|CSRF|SIDECAR)(?:_|$)/.test(norm)
            || /^(?:X_)?(?:CODEIUM_)?CSRF_TOKEN$/.test(norm)
            || /^(?:LS|LANGUAGE_SERVER|SIDECAR)_(?:\w+_)?(?:ADDRESS|PORT|URL|TOKEN)$/.test(norm)
            || /^ANTIGRAVITY_(?:SERVER_URL|SERVER_PORT|SERVER_TOKEN|SESSION_TOKEN|HOST_TOKEN|CONVERSATION_ID)$/.test(norm)
            || norm === 'ANTIGRAVITY_STANDALONE_PAIRING_FILE'
            || norm === 'AGY_BROWSER_ACTIVE_PORT_FILE'
        ) { continue; }
        child[key] = parent[key];
    }
    return child;
}

const UNSAFE_WIN_CMD_CHARS_RE = /[&|;<>^%!"`\r\n\0]/;

function resolveWinComSpec(env: NodeJS.ProcessEnv): string {
    const raw = getEnvValueCaseInsensitive(env, 'COMSPEC');
    if (raw && path.win32.isAbsolute(raw) && !/[\0\r\n]/.test(raw)) { return raw; }
    const sysRoot = getEnvValueCaseInsensitive(env, 'SystemRoot') || 'C:\\Windows';
    return path.win32.join(sysRoot, 'System32', 'cmd.exe');
}

function quoteWinCmdArg(arg: string): string {
    if (!arg) { return '""'; }
    if (!/[\s"]/.test(arg)) { return arg; }
    return `"${arg.replace(/"/g, '\\"')}"`;
}

/**
 * Default streaming CLI executor built strictly on `spawn` + `AbortSignal` (never `shell: true`,
 * never `.kill()` calls). Parses NDJSON progress events in real time for session linking & live status.
 */
export function createStreamingCliExecutor(options?: { env?: NodeJS.ProcessEnv }): CliExecutorFn {
    return (spec, signal, onProgress) => new Promise((resolve) => {
        if (signal.aborted) {
            resolve({ exitCode: 130, stdout: '', stderr: 'Run aborted before launch.' });
            return;
        }
        const env = buildSanitizedCliChildEnv(options?.env ?? process.env);
        const timeoutAc = new AbortController();
        const timer = setTimeout(() => { timeoutAc.abort(); }, spec.timeoutMs);
        timer.unref?.();
        const onCallerAbort = () => { timeoutAc.abort(); };
        signal.addEventListener('abort', onCallerAbort, { once: true });

        let spawnFile = spec.command;
        let spawnArgs = [...spec.args];
        let windowsVerbatimArguments = false;
        if (process.platform === 'win32' && /\.(?:cmd|bat)$/i.test(spec.command)) {
            if (UNSAFE_WIN_CMD_CHARS_RE.test(spec.command) || spec.args.some(a => /[\0]/.test(a))) {
                clearTimeout(timer);
                signal.removeEventListener('abort', onCallerAbort);
                resolve({ exitCode: 1, stdout: '', stderr: 'Rejected unsafe Windows batch wrapper path.' });
                return;
            }
            spawnFile = resolveWinComSpec(env);
            const quoted = [quoteWinCmdArg(spec.command), ...spec.args.map(quoteWinCmdArg)].join(' ');
            spawnArgs = ['/d', '/s', '/c', `"${quoted}"`];
            windowsVerbatimArguments = true;
        }

        let settled = false;
        let stdoutBuf = '';
        let stderrBuf = '';
        let lineCarry = '';
        let lastProgressMsg = '';

        const finish = (exitCode: number) => {
            if (settled) { return; }
            settled = true;
            clearTimeout(timer);
            signal.removeEventListener('abort', onCallerAbort);
            resolve({
                exitCode,
                stdout: stdoutBuf || lastProgressMsg,
                stderr: stderrBuf,
            });
        };

        try {
            const child = spawn(spawnFile, spawnArgs, {
                cwd: spec.cwd,
                env,
                windowsHide: true,
                windowsVerbatimArguments,
                signal: timeoutAc.signal,
                stdio: ['ignore', 'pipe', 'pipe'],
            });

            child.stdout?.on('data', (chunk: Buffer | string) => {
                const text = typeof chunk === 'string' ? chunk : chunk.toString('utf8');
                if (stdoutBuf.length < MAX_CLI_CAPTURE_BYTES) {
                    stdoutBuf += text.slice(0, MAX_CLI_CAPTURE_BYTES - stdoutBuf.length);
                }
                lineCarry += text;
                const lines = lineCarry.split(/\r?\n/);
                lineCarry = lines.pop() ?? '';
                for (const ln of lines) {
                    const ev = parseCliStreamLine(spec.provider, ln);
                    if (ev.message) { lastProgressMsg = ev.message; }
                    if (ev.sessionId || ev.message) {
                        onProgress?.({ ...ev, stream: 'stdout' });
                    }
                }
            });

            child.stderr?.on('data', (chunk: Buffer | string) => {
                const text = typeof chunk === 'string' ? chunk : chunk.toString('utf8');
                if (stderrBuf.length < MAX_CLI_CAPTURE_BYTES) {
                    stderrBuf += text.slice(0, MAX_CLI_CAPTURE_BYTES - stderrBuf.length);
                }
                const trimmed = redactCliOutputExcerpt(text, 180);
                if (trimmed) {
                    onProgress?.({ message: trimmed, stream: 'stderr' });
                }
            });

            child.on('error', (err) => {
                if (lineCarry.trim()) {
                    const ev = parseCliStreamLine(spec.provider, lineCarry);
                    if (ev.message) { lastProgressMsg = ev.message; }
                    if (ev.sessionId || ev.message) { onProgress?.({ ...ev, stream: 'stdout' }); }
                    lineCarry = '';
                }
                if (signal.aborted) {
                    finish(130);
                    return;
                }
                const msg = timeoutAc.signal.aborted
                    ? `Timed out after ${Math.round(spec.timeoutMs / 1000)}s.`
                    : redactCliOutputExcerpt(err instanceof Error ? err.message : String(err));
                if (msg && !stderrBuf) { stderrBuf = msg; }
                finish(1);
            });

            child.on('close', (code) => {
                if (lineCarry.trim()) {
                    const ev = parseCliStreamLine(spec.provider, lineCarry);
                    if (ev.message) { lastProgressMsg = ev.message; }
                    if (ev.sessionId || ev.message) { onProgress?.({ ...ev, stream: 'stdout' }); }
                    lineCarry = '';
                }
                if (signal.aborted) {
                    finish(130);
                    return;
                }
                finish(typeof code === 'number' ? code : (timeoutAc.signal.aborted ? 124 : 1));
            });
        } catch (err) {
            stderrBuf = redactCliOutputExcerpt(err instanceof Error ? err.message : String(err));
            finish(1);
        }
    });
}

const defaultProbeExec: CliVersionProbeFn = (binary, args, timeoutMs) =>
    new Promise((resolve) => {
        try {
            execFile(binary, [...args], { timeout: timeoutMs, windowsHide: true, maxBuffer: 64 * 1024 }, (err, stdout, stderr) => {
                const code = err && typeof (err as { code?: unknown }).code === 'number'
                    ? (err as { code: number }).code
                    : (err ? 1 : 0);
                resolve({
                    exitCode: code,
                    stdout: String(stdout ?? ''),
                    stderr: String(stderr ?? ''),
                });
            });
        } catch (err) {
            resolve({ exitCode: 1, stdout: '', stderr: err instanceof Error ? err.message : String(err) });
        }
    });

function inspectCliAuthStatus(
    provider: OrchestratorProvider,
    options?: DetectCliToolOptions,
): { authReady?: boolean; authNote?: string } {
    const platform = options?.platform ?? process.platform;
    const env = options?.env ?? process.env;
    const homedir = resolveDetectionHomeDir(options, platform);
    if (provider === 'codex') {
        if (getEnvValueCaseInsensitive(env, 'OPENAI_API_KEY').trim()) {
            return { authReady: true, authNote: 'OPENAI_API_KEY configured' };
        }
        if (!homedir) { return {}; }
        const codexDir = options?.codexHomeDir?.trim() || path.join(homedir, '.codex');
        if (isExistingFile(path.join(codexDir, 'auth.json'))) {
            return { authReady: true, authNote: 'Signed in (~/.codex/auth.json)' };
        }
        return { authReady: false, authNote: 'Run `codex login` to sign in with ChatGPT' };
    }
    if (provider === 'claude-code') {
        if (getEnvValueCaseInsensitive(env, 'ANTHROPIC_API_KEY').trim()) {
            return { authReady: true, authNote: 'ANTHROPIC_API_KEY configured' };
        }
        if (!homedir) { return {}; }
        const claudeDir = options?.claudeHomeDir?.trim() || path.join(homedir, '.claude');
        if (isExistingFile(path.join(claudeDir, '.credentials.json'))) {
            return { authReady: true, authNote: 'Signed in (~/.claude/.credentials.json)' };
        }
        try {
            const claudeJson = path.join(homedir, '.claude.json');
            if (isExistingFile(claudeJson) && fs.readFileSync(claudeJson, 'utf8').includes('"oauthAccount"')) {
                return { authReady: true, authNote: 'Signed in (~/.claude.json)' };
            }
        } catch { /* ignore unreadable config */ }
        return { authReady: false, authNote: 'Run `claude auth login` (or `claude`) to sign in' };
    }
    return { authReady: true, authNote: 'Uses active Antigravity account' };
}

async function probeResolvedCandidate(
    provider: OrchestratorProvider,
    resolved: string,
    source: 'override' | 'path' | 'extension' | 'standard',
    isWin: boolean,
    probeFn: CliVersionProbeFn,
    extensionDetected: boolean,
    auth: { authReady?: boolean; authNote?: string },
    env: NodeJS.ProcessEnv = process.env,
): Promise<CliDetectionResult> {
    const lower = resolved.toLowerCase();
    if (isWin && (lower.endsWith('.cmd') || lower.endsWith('.bat'))) {
        const jsTarget = parseNpmCmdShim(resolved);
        if (!jsTarget) {
            if (provider === 'antigravity' && probeFn === defaultProbeExec && !UNSAFE_WIN_CMD_CHARS_RE.test(resolved)) {
                const comSpec = resolveWinComSpec(env);
                const quoted = `""${resolved}" --version"`;
                const cmdRes = await new Promise<CliExecResult>((resolve) => {
                    execFile(comSpec, ['/d', '/s', '/c', quoted], {
                        timeout: DEFAULT_CLI_PROBE_TIMEOUT_MS,
                        windowsHide: true,
                        windowsVerbatimArguments: true,
                        maxBuffer: 64 * 1024,
                        env,
                    }, (err, stdout, stderr) => {
                        const code = err && typeof (err as { code?: unknown }).code === 'number'
                            ? (err as { code: number }).code : (err ? 1 : 0);
                        resolve({ exitCode: code, stdout: String(stdout ?? ''), stderr: String(stderr ?? '') });
                    });
                });
                const ver = (cmdRes.stdout || cmdRes.stderr).trim().split(/\r?\n/)[0]?.slice(0, 80) || null;
                if (cmdRes.exitCode === 0) {
                    return {
                        provider,
                        available: true,
                        resolvedPath: resolved,
                        version: ver,
                        source,
                        ...(extensionDetected ? { extensionDetected: true } : {}),
                        ...auth,
                    };
                }
            }
            return {
                provider,
                available: false,
                resolvedPath: resolved,
                version: null,
                source,
                statusNote: NPM_SHIM_NON_RUNNABLE_NOTE,
                ...(extensionDetected ? { extensionDetected: true } : {}),
                ...auth,
            };
        }
        const res = await probeFn(process.execPath, [jsTarget, '--version'], DEFAULT_CLI_PROBE_TIMEOUT_MS);
        const ver = (res.stdout || res.stderr).trim().split(/\r?\n/)[0]?.slice(0, 80) || null;
        return {
            provider,
            available: res.exitCode === 0,
            resolvedPath: jsTarget,
            version: res.exitCode === 0 ? ver : null,
            source,
            ...(res.exitCode !== 0 ? { statusNote: NPM_SHIM_NON_RUNNABLE_NOTE } : {}),
            ...(extensionDetected ? { extensionDetected: true } : {}),
            ...auth,
        };
    }
    const res = await probeFn(resolved, ['--version'], DEFAULT_CLI_PROBE_TIMEOUT_MS);
    const ver = (res.stdout || res.stderr).trim().split(/\r?\n/)[0]?.slice(0, 80) || null;
    if (res.exitCode !== 0) {
        return {
            provider,
            available: false,
            resolvedPath: resolved,
            version: null,
            source: source === 'override' ? 'override' : 'missing',
            ...(extensionDetected ? { extensionDetected: true } : {}),
            ...auth,
        };
    }
    return {
        provider,
        available: true,
        resolvedPath: resolved,
        version: ver,
        source,
        ...(extensionDetected ? { extensionDetected: true } : {}),
        ...auth,
    };
}

/** Read-only probe checking whether a configured CLI, PATH binary, or extension binary is installed. */
export async function detectCliTool(
    profile: CliProviderProfile,
    probeFn: CliVersionProbeFn = defaultProbeExec,
    options?: DetectCliToolOptions,
): Promise<CliDetectionResult> {
    const platform = options?.platform ?? process.platform;
    const env = options?.env ?? process.env;
    const isWin = platform === 'win32';
    const homedir = resolveDetectionHomeDir(options, platform);
    const extBundle = detectExtensionBundleCli(profile.provider, homedir, platform);
    const auth = inspectCliAuthStatus(profile.provider, options);
    const override = profile.overridePath?.trim();
    if (override) {
        const validated = validateCliOverridePath(override);
        if (!validated.ok) {
            return {
                provider: profile.provider,
                available: false,
                resolvedPath: null,
                version: null,
                source: 'override',
                statusNote: validated.reason,
                ...(extBundle.extensionDetected ? { extensionDetected: true } : {}),
                ...auth,
            };
        }
        return probeResolvedCandidate(
            profile.provider,
            validated.path,
            'override',
            isWin,
            probeFn,
            extBundle.extensionDetected,
            auth,
            env,
        );
    }

    const pathHit = resolvePathEntriesBinary(profile.binaryName, platform, env);
    if (pathHit) {
        return probeResolvedCandidate(
            profile.provider,
            pathHit,
            'path',
            isWin,
            probeFn,
            extBundle.extensionDetected,
            auth,
            env,
        );
    }

    for (const stdPath of getStandardCliCandidatePaths(profile.binaryName, platform, env, homedir)) {
        if (isExistingFile(stdPath)) {
            const probed = await probeResolvedCandidate(
                profile.provider,
                stdPath,
                isWin && options?.env !== undefined ? 'path' : 'standard',
                isWin,
                probeFn,
                extBundle.extensionDetected,
                auth,
                env,
            );
            if (probed.available || probed.statusNote) { return probed; }
        }
    }

    if (extBundle.binaryPath) {
        const extRes = await probeResolvedCandidate(
            profile.provider,
            extBundle.binaryPath,
            'extension',
            isWin,
            probeFn,
            true,
            auth,
            env,
        );
        if (extRes.available) { return extRes; }
    }

    if (!isWin) {
        const directRes = await probeFn(profile.binaryName, ['--version'], DEFAULT_CLI_PROBE_TIMEOUT_MS);
        if (directRes.exitCode === 0) {
            const ver = (directRes.stdout || directRes.stderr).trim().split(/\r?\n/)[0]?.slice(0, 80) || null;
            return {
                provider: profile.provider,
                available: true,
                resolvedPath: profile.binaryName,
                version: ver,
                source: 'path',
                ...(extBundle.extensionDetected ? { extensionDetected: true } : {}),
                ...auth,
            };
        }
    }

    return {
        provider: profile.provider,
        available: false,
        resolvedPath: null,
        version: null,
        source: 'missing',
        ...(extBundle.extensionDetected
            ? {
                extensionDetected: true,
                statusNote: 'IDE extension detected, standalone CLI binary not found',
            }
            : {}),
        ...auth,
    };
}

export async function detectAllCliTools(
    overridePaths?: Partial<Record<OrchestratorProvider, string>>,
    probeFn: CliVersionProbeFn = defaultProbeExec,
    options?: DetectCliToolOptions,
): Promise<CliDetectionResult[]> {
    const providers: OrchestratorProvider[] = ['claude-code', 'antigravity', 'codex'];
    return Promise.all(providers.map(p => detectCliTool(resolveCliProfile(p, overridePaths), probeFn, options)));
}

function hasHostCommand(binaryName: string, platform: NodeJS.Platform, env: NodeJS.ProcessEnv, homedir: string): boolean {
    if (resolvePathEntriesBinary(binaryName, platform, env)) { return true; }
    for (const p of getStandardCliCandidatePaths(binaryName, platform, env, homedir)) {
        if (isExistingFile(p)) { return true; }
    }
    if (platform === 'win32' && binaryName === 'npm') {
        const pf = getEnvValueCaseInsensitive(env, 'ProgramFiles') || 'C:\\Program Files';
        if (isExistingFile(path.win32.join(pf, 'nodejs', 'npm.cmd'))) { return true; }
    }
    return false;
}

/** Build structured installation & login guidance for all 3 worker CLIs based on host capabilities. */
export function buildAllCliSetupGuides(
    statuses: readonly CliDetectionResult[],
    options?: DetectCliToolOptions,
): CliProviderSetupGuide[] {
    const platform = options?.platform ?? process.platform;
    const env = options?.env ?? process.env;
    const homedir = resolveDetectionHomeDir(options, platform) || (() => { try { return os.homedir(); } catch { return ''; } })();
    const npmAvail = hasHostCommand('npm', platform, env, homedir);
    const wingetAvail = platform === 'win32' && hasHostCommand('winget', platform, env, homedir);
    const brewAvail = platform !== 'win32' && hasHostCommand('brew', platform, env, homedir);
    const psAvail = platform === 'win32';
    const curlBashAvail = platform !== 'win32';
    const byProv = new Map(statuses.map(s => [s.provider, s]));

    const mkStatus = (provider: OrchestratorProvider): CliDetectionResult =>
        byProv.get(provider) ?? {
            provider,
            available: false,
            resolvedPath: null,
            version: null,
            source: 'missing',
        };

    const claudeOpts: CliInstallOption[] = platform === 'win32'
        ? [
            {
                id: 'native',
                label: 'Official Installer (PowerShell)',
                command: 'irm https://claude.ai/install.ps1 | iex',
                automated: true,
                availableOnHost: psAvail,
                recommended: true,
            },
            {
                id: 'npm',
                label: 'npm Global (@anthropic-ai/claude-code)',
                command: 'npm install -g @anthropic-ai/claude-code',
                automated: true,
                availableOnHost: npmAvail,
            },
            {
                id: 'winget',
                label: 'WinGet (Anthropic.ClaudeCode)',
                command: 'winget install Anthropic.ClaudeCode',
                automated: true,
                availableOnHost: wingetAvail,
            },
        ]
        : [
            {
                id: 'native',
                label: 'Official Installer (curl)',
                command: 'curl -fsSL https://claude.ai/install.sh | bash',
                automated: true,
                availableOnHost: curlBashAvail,
                recommended: true,
            },
            ...(platform === 'darwin'
                ? [{
                    id: 'brew' as const,
                    label: 'Homebrew Cask',
                    command: 'brew install --cask claude-code',
                    automated: true,
                    availableOnHost: brewAvail,
                }]
                : []),
            {
                id: 'npm',
                label: 'npm Global (@anthropic-ai/claude-code)',
                command: 'npm install -g @anthropic-ai/claude-code',
                automated: true,
                availableOnHost: npmAvail,
            },
        ];

    const codexOpts: CliInstallOption[] = [
        {
            id: 'npm',
            label: 'npm Global (@openai/codex)',
            command: 'npm install -g @openai/codex',
            automated: true,
            availableOnHost: npmAvail,
            recommended: true,
        },
        ...(platform === 'darwin'
            ? [{
                id: 'brew' as const,
                label: 'Homebrew Cask',
                command: 'brew install --cask codex',
                automated: true,
                availableOnHost: brewAvail,
            }]
            : []),
    ];

    const agyOpts: CliInstallOption[] = platform === 'win32'
        ? [{
            id: 'native',
            label: 'Official Antigravity CLI Installer',
            command: 'irm https://antigravity.google/cli/install.ps1 | iex',
            automated: true,
            availableOnHost: psAvail,
            recommended: true,
        }]
        : [{
            id: 'native',
            label: 'Official Antigravity CLI Installer',
            command: 'curl -fsSL https://antigravity.google/cli/install.sh | bash',
            automated: true,
            availableOnHost: curlBashAvail,
            recommended: true,
        }];

    return [
        {
            provider: 'claude-code',
            displayName: 'Claude Code',
            binaryName: 'claude',
            status: mkStatus('claude-code'),
            installOptions: claudeOpts,
            loginCommand: 'claude auth login',
            quotaNote: 'Uses your Claude Pro/Max/Team subscription quota via OAuth login (or ANTHROPIC_API_KEY if set). All session tokens & costs are tracked automatically.',
            docsUrl: 'https://docs.anthropic.com/en/docs/claude-code/overview',
        },
        {
            provider: 'codex',
            displayName: 'Codex (OpenAI)',
            binaryName: 'codex',
            status: mkStatus('codex'),
            installOptions: codexOpts,
            loginCommand: 'codex login',
            quotaNote: 'Uses your ChatGPT Plus/Pro/Team subscription quota via codex login (shared with the Codex extension; OPENAI_API_KEY is only used if set).',
            docsUrl: 'https://github.com/openai/codex',
        },
        {
            provider: 'antigravity',
            displayName: 'Antigravity (Gemini)',
            binaryName: 'agy',
            status: mkStatus('antigravity'),
            installOptions: agyOpts,
            loginCommand: 'agy',
            quotaNote: 'Uses your Antigravity account quota / AI credits. You can also use 1-click Copy Prompt to run directly in Antigravity chat without installing agy CLI.',
            docsUrl: 'https://antigravity.google/',
        },
    ];
}

function resolveInstallCommandSpec(
    provider: OrchestratorProvider,
    method: CliInstallMethodId,
    platform: NodeJS.Platform,
    env: NodeJS.ProcessEnv,
): { file: string; args: string[]; isWinCmd?: boolean } | { error: string } {
    const resolveNpm = (): { file: string; args: string[]; isWinCmd?: boolean } | { error: string } => {
        const npmPkg = provider === 'claude-code'
            ? '@anthropic-ai/claude-code'
            : (provider === 'codex' ? '@openai/codex' : '');
        if (!npmPkg) { return { error: `${provider} is not distributed via npm.` }; }
        if (platform === 'win32') {
            const pf = getEnvValueCaseInsensitive(env, 'ProgramFiles') || 'C:\\Program Files';
            const npmPath = resolvePathEntriesBinary('npm', 'win32', env)
                || (isExistingFile(path.win32.join(pf, 'nodejs', 'npm.cmd')) ? path.win32.join(pf, 'nodejs', 'npm.cmd') : null);
            if (!npmPath) { return { error: 'npm was not found on PATH. Install Node.js first or use the official native installer.' }; }
            if (/\.(?:cmd|bat)$/i.test(npmPath)) {
                const jsEntry = parseNpmCmdShim(npmPath);
                if (jsEntry) {
                    return { file: process.execPath, args: [jsEntry, 'install', '-g', npmPkg] };
                }
                return { file: npmPath, args: ['install', '-g', npmPkg], isWinCmd: true };
            }
            return { file: npmPath, args: ['install', '-g', npmPkg] };
        }
        return { file: 'npm', args: ['install', '-g', npmPkg] };
    };

    if (method === 'npm') {
        return resolveNpm();
    }
    if (method === 'winget') {
        if (platform !== 'win32' || provider !== 'claude-code') {
            return { error: 'WinGet installer is only available for Claude Code on Windows.' };
        }
        return {
            file: 'winget',
            args: ['install', '--id', 'Anthropic.ClaudeCode', '--accept-package-agreements', '--accept-source-agreements'],
        };
    }
    if (method === 'brew') {
        if (platform === 'win32' || provider === 'antigravity') {
            return { error: 'Homebrew cask is not available for this provider/OS.' };
        }
        const cask = provider === 'claude-code' ? 'claude-code' : 'codex';
        return { file: 'brew', args: ['install', '--cask', cask] };
    }
    if (method === 'native') {
        if (provider === 'codex') {
            return { error: 'Codex uses npm or Homebrew rather than a native installer script.' };
        }
        const url = provider === 'claude-code'
            ? (platform === 'win32' ? 'https://claude.ai/install.ps1' : 'https://claude.ai/install.sh')
            : (platform === 'win32' ? 'https://antigravity.google/cli/install.ps1' : 'https://antigravity.google/cli/install.sh');
        if (platform === 'win32') {
            return {
                file: 'powershell.exe',
                args: ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', `irm '${url}' | iex`],
            };
        }
        return {
            file: 'bash',
            args: ['-c', `curl -fsSL '${url}' | bash`],
        };
    }
    return { error: `Unsupported install method: ${method}` };
}

/**
 * Execute a strictly allowlisted official CLI install command and immediately re-probe the CLI.
 * Never accepts arbitrary command strings from callers.
 */
export async function installCliTool(
    provider: OrchestratorProvider,
    method: CliInstallMethodId,
    options?: DetectCliToolOptions & {
        overridePaths?: Partial<Record<OrchestratorProvider, string>>;
        execRunner?: (file: string, args: readonly string[], timeoutMs: number) => Promise<CliExecResult>;
        probeFn?: CliVersionProbeFn;
    },
): Promise<CliInstallResult> {
    const platform = options?.platform ?? process.platform;
    const env = options?.env ?? process.env;
    const resolvedSpec = resolveInstallCommandSpec(provider, method, platform, env);
    if ('error' in resolvedSpec) {
        const detection = await detectCliTool(resolveCliProfile(provider, options?.overridePaths), options?.probeFn, options);
        return {
            ok: false,
            provider,
            method,
            output: '',
            error: resolvedSpec.error,
            detection,
        };
    }

    const runner = options?.execRunner ?? ((file: string, args: readonly string[], timeoutMs: number): Promise<CliExecResult> => {
        if (resolvedSpec.isWinCmd && platform === 'win32') {
            if (UNSAFE_WIN_CMD_CHARS_RE.test(file)) {
                return Promise.resolve({ exitCode: 1, stdout: '', stderr: 'Rejected unsafe npm wrapper path.' });
            }
            const comSpec = resolveWinComSpec(env);
            const quoted = [quoteWinCmdArg(file), ...args.map(quoteWinCmdArg)].join(' ');
            return new Promise((resolve) => {
                execFile(comSpec, ['/d', '/s', '/c', `"${quoted}"`], {
                    timeout: timeoutMs,
                    maxBuffer: MAX_CLI_CAPTURE_BYTES,
                    windowsHide: true,
                    windowsVerbatimArguments: true,
                    env,
                }, (err, stdout, stderr) => {
                    const code = err && typeof (err as { code?: unknown }).code === 'number'
                        ? (err as { code: number }).code : (err ? 1 : 0);
                    resolve({ exitCode: code, stdout: String(stdout ?? ''), stderr: String(stderr ?? '') });
                });
            });
        }
        return new Promise((resolve) => {
            execFile(file, [...args], {
                timeout: timeoutMs,
                maxBuffer: MAX_CLI_CAPTURE_BYTES,
                windowsHide: true,
                env,
            }, (err, stdout, stderr) => {
                const code = err && typeof (err as { code?: unknown }).code === 'number'
                    ? (err as { code: number }).code : (err ? 1 : 0);
                resolve({ exitCode: code, stdout: String(stdout ?? ''), stderr: String(stderr ?? '') });
            });
        });
    });

    const execRes = await runner(resolvedSpec.file, resolvedSpec.args, DEFAULT_CLI_INSTALL_TIMEOUT_MS);
    const combinedOutput = [execRes.stdout, execRes.stderr].filter(Boolean).join('\n').trim().slice(-4000);
    const detection = await detectCliTool(resolveCliProfile(provider, options?.overridePaths), options?.probeFn, options);
    const ok = execRes.exitCode === 0 && detection.available;
    return {
        ok,
        provider,
        method,
        output: combinedOutput || (ok ? 'Installed and verified.' : 'Installer finished.'),
        ...(ok ? {} : {
            error: execRes.exitCode !== 0
                ? (redactCliOutputExcerpt(execRes.stderr || execRes.stdout, 260) || `Installer exited with code ${execRes.exitCode}`)
                : 'Installer completed, but the CLI binary was not detected yet. Click Re-check or set the binary path below.',
        }),
        detection,
    };
}

export function resolveRoleForHandoffMode(mode: PlanHandoffMode): 'planner' | 'implementer' | 'reviewer' {
    if (mode === 'review') { return 'reviewer'; }
    if (mode === 'plan') { return 'planner'; }
    return 'implementer';
}

export function isCliSetupNeeded(
    detection: CliDetectionResult | undefined,
    ignoreAuthWarning = false,
): 'missing_cli' | 'auth_required' | null {
    if (!detection || !detection.available) { return 'missing_cli'; }
    if (!ignoreAuthWarning && detection.authReady === false) { return 'auth_required'; }
    return null;
}

export function redactCliStatusesForPrivacy(
    statuses: readonly CliDetectionResult[] | null | undefined,
): CliDetectionResult[] | null {
    if (!statuses) { return null; }
    return statuses.map((s) => ({
        ...s,
        resolvedPath: s.resolvedPath ? path.basename(s.resolvedPath) : null,
    }));
}

export function redactCliGuidesForPrivacy(
    guides: readonly CliProviderSetupGuide[],
): CliProviderSetupGuide[] {
    return guides.map((g) => ({
        ...g,
        status: {
            ...g.status,
            resolvedPath: g.status.resolvedPath ? path.basename(g.status.resolvedPath) : null,
        },
    }));
}

export function redactPlanRunStatesForPrivacy(
    states: Readonly<Record<string, PlanRunState>> | null | undefined,
): Record<string, PlanRunState> | null {
    if (!states) { return null; }
    const out: Record<string, PlanRunState> = {};
    for (const [k, st] of Object.entries(states)) {
        out[k] = {
            ...st,
            lastMessage: st.lastMessage ? `${st.phase} (${st.provider})` : null,
            worktreeBranch: null,
        };
    }
    return out;
}

export interface PlanCliWorkflowHostDeps {
    getWorkspaceRoot: () => string;
    getPlansConfig: () => { plansDir?: string; defaults: PlanDefaultRoles; cliRunnerEnabled: boolean };
    getOverridePaths: () => Partial<Record<OrchestratorProvider, string>> | undefined;
    saveOverridePath: (provider: OrchestratorProvider, nextPath: string) => Promise<void> | void;
    enableCliRunner: () => Promise<void> | void;
    getClaudeHomeDir?: () => string | undefined;
    getCodexHomeDir?: () => string | undefined;
    isPrivacyMasked?: () => boolean;
    onPlansUpdated: () => void;
    onProvidersRefreshNeeded: () => void;
    onCliStatusesUpdated: (statuses: CliDetectionResult[]) => void;
    onRunStateChanged?: (state: PlanRunState) => void;
    executor?: CliExecutorFn;
    probeFn?: CliVersionProbeFn;
    now?: () => number;
}

/**
 * Shared Phase 2 CLI orchestration coordinator used by both App Sidecar and IDE WebView
 * so detection, setup guides, 1-click install, path override, streaming run, and live
 * session linking behave identically without duplicating host logic.
 */
export class PlanCliWorkflowHost {
    private readonly deps: PlanCliWorkflowHostDeps;
    readonly runController: PlanRunController;
    private readonly linkedSessionByRun = new Map<string, string>();
    private readonly planFileById = new Map<string, string>();
    private lastProgressPushMs = 0;

    constructor(deps: PlanCliWorkflowHostDeps) {
        this.deps = deps;
        this.runController = new PlanRunController({
            enabled: true,
            executor: deps.executor ?? createStreamingCliExecutor(),
            now: deps.now,
            onProgress: (state, ev) => {
                if (ev.sessionId) {
                    const role = resolveRoleForHandoffMode(state.mode);
                    const cacheKey = `${state.planId}:${role}`;
                    if (this.linkedSessionByRun.get(cacheKey) !== ev.sessionId) {
                        this.linkedSessionByRun.set(cacheKey, ev.sessionId);
                        this.tryLinkSession(state.planId, role, ev.sessionId);
                    }
                }
                const nowMs = (deps.now ?? Date.now)();
                if (nowMs - this.lastProgressPushMs >= 700) {
                    this.lastProgressPushMs = nowMs;
                    this.deps.onRunStateChanged?.(state);
                }
            },
            onStateChange: (state) => {
                this.deps.onRunStateChanged?.(state);
            },
        });
    }

    private tryLinkSession(planId: string, role: PlanRole, sessionId: string): void {
        const wsRoot = this.deps.getWorkspaceRoot();
        if (!wsRoot || !sessionId) { return; }
        const cfg = this.deps.getPlansConfig();
        const plansDir = resolvePlansDir(wsRoot, cfg.plansDir);
        const candidates = [
            this.planFileById.get(planId),
            path.join(plansDir, planId, 'plan.md'),
            path.join(plansDir, `${planId}.md`),
        ].filter((p): p is string => Boolean(p));
        const planPath = candidates.find(p => fs.existsSync(p));
        if (!planPath) { return; }
        const res = linkPlanSession(planPath, plansDir, role, sessionId, {
            workspaceRoot: wsRoot,
            defaults: cfg.defaults,
        });
        if (res.ok) {
            this.deps.onPlansUpdated();
            this.deps.onProvidersRefreshNeeded();
        }
    }

    getRunStatesRecord(): Record<string, PlanRunState> {
        return this.runController.getStatesRecord();
    }

    private detectOptions(): DetectCliToolOptions {
        return {
            claudeHomeDir: this.deps.getClaudeHomeDir?.(),
            codexHomeDir: this.deps.getCodexHomeDir?.(),
        };
    }

    async detectAllAndUpdate(): Promise<CliDetectionResult[]> {
        const statuses = await detectAllCliTools(
            this.deps.getOverridePaths(),
            this.deps.probeFn,
            this.detectOptions(),
        );
        this.deps.onCliStatusesUpdated(statuses);
        return statuses;
    }

    buildSetupGuideMessage(
        statuses: readonly CliDetectionResult[],
        options?: {
            targetProvider?: OrchestratorProvider;
            needsSetup?: boolean;
            reason?: 'missing_cli' | 'auth_required' | null;
            planId?: string | null;
            mode?: PlanHandoffMode;
            prompt?: string;
            messageEn?: string;
        },
    ): Record<string, unknown> {
        const guides = buildAllCliSetupGuides(statuses, this.detectOptions());
        const masked = Boolean(this.deps.isPrivacyMasked?.());
        const outGuides = masked ? redactCliGuidesForPrivacy(guides) : guides;
        const outStatuses = masked ? redactCliStatusesForPrivacy(statuses) : statuses;
        const overridePaths = masked ? undefined : (this.deps.getOverridePaths() ?? {});
        return {
            command: 'planCliSetupGuide',
            ok: true,
            needsSetup: Boolean(options?.needsSetup),
            ...(options?.reason ? { reason: options.reason } : {}),
            targetProvider: options?.targetProvider ?? 'claude-code',
            ...(options?.planId ? { planId: options.planId } : {}),
            ...(options?.mode ? { mode: options.mode } : {}),
            ...(options?.prompt ? { prompt: options.prompt } : {}),
            ...(options?.messageEn ? { messageEn: options.messageEn } : {}),
            overridePaths,
            cliStatuses: outStatuses,
            guides: outGuides,
        };
    }

    async handleOpenSetupGuide(targetProvider?: OrchestratorProvider): Promise<Record<string, unknown>> {
        const statuses = await this.detectAllAndUpdate();
        return this.buildSetupGuideMessage(statuses, { targetProvider });
    }

    async handleInstallCliTool(
        provider: OrchestratorProvider,
        method: CliInstallMethodId,
    ): Promise<Record<string, unknown>> {
        const res = await installCliTool(provider, method, {
            ...this.detectOptions(),
            overridePaths: this.deps.getOverridePaths(),
            probeFn: this.deps.probeFn,
        });
        const statuses = await this.detectAllAndUpdate();
        const guides = buildAllCliSetupGuides(statuses, this.detectOptions());
        const masked = Boolean(this.deps.isPrivacyMasked?.());
        return {
            command: 'planCliInstallResult',
            ok: res.ok,
            provider: res.provider,
            method: res.method,
            output: res.output,
            ...(res.error ? { error: res.error } : {}),
            detection: masked ? redactCliStatusesForPrivacy([res.detection])?.[0] : res.detection,
            cliStatuses: masked ? redactCliStatusesForPrivacy(statuses) : statuses,
            guides: masked ? redactCliGuidesForPrivacy(guides) : guides,
            messageEn: res.ok
                ? `${provider} CLI installed (${res.detection.version || 'ready'}).`
                : (res.error || `Failed to install ${provider} CLI.`),
        };
    }

    async handleSetOverridePath(
        provider: OrchestratorProvider,
        rawPath: string,
    ): Promise<Record<string, unknown>> {
        const trimmed = rawPath.trim();
        if (trimmed) {
            const check = validateCliOverridePath(trimmed);
            if (!check.ok) {
                const statuses = await this.detectAllAndUpdate();
                return {
                    ...this.buildSetupGuideMessage(statuses, {
                        targetProvider: provider,
                        messageEn: check.reason,
                    }),
                    ok: false,
                    error: check.reason,
                };
            }
        }
        await this.deps.saveOverridePath(provider, trimmed);
        const statuses = await this.detectAllAndUpdate();
        const det = statuses.find(s => s.provider === provider);
        const okMsg = trimmed
            ? (det?.available ? `Connected ${provider} CLI (${det.version || 'ready'}).` : `Saved path, but CLI probe did not succeed.`)
            : `Cleared custom path for ${provider}.`;
        return {
            ...this.buildSetupGuideMessage(statuses, {
                targetProvider: provider,
                messageEn: okMsg,
            }),
            ok: trimmed ? Boolean(det?.available) : true,
            ...(trimmed && !det?.available ? { error: det?.statusNote || 'Binary did not respond to --version.' } : {}),
        };
    }

    async handleRunPlan(
        plan: PlanDocument | null,
        handoff: PlanHandoffResult,
        options?: { autoApprove?: boolean; ignoreAuthWarning?: boolean; reason?: string },
    ): Promise<{ started: boolean; messagePayload: Record<string, unknown> }> {
        const targetProvider = handoff.targetProvider;
        const statuses = await this.detectAllAndUpdate();
        const detection = statuses.find(s => s.provider === targetProvider);
        const setupReason = isCliSetupNeeded(detection, options?.ignoreAuthWarning);
        if (setupReason) {
            return {
                started: false,
                messagePayload: this.buildSetupGuideMessage(statuses, {
                    targetProvider,
                    needsSetup: true,
                    reason: setupReason,
                    planId: handoff.planId,
                    mode: handoff.mode,
                    prompt: handoff.prompt,
                }),
            };
        }

        const wsRoot = this.deps.getWorkspaceRoot();
        const cfg = this.deps.getPlansConfig();
        if (!cfg.cliRunnerEnabled) {
            await this.deps.enableCliRunner();
        }
        const plansDir = resolvePlansDir(wsRoot, cfg.plansDir);
        let handoffRelPath: string | undefined;
        let runPlanTarget = plan;
        if (plan) {
            const nextStatus = (handoff.mode === 'implement' || handoff.mode === 'continue') && plan.status === 'todo'
                ? 'in_progress'
                : undefined;
            const saved = writePlanHandoffFile(plansDir, plan, handoff, {
                workspaceRoot: wsRoot,
                defaults: cfg.defaults,
                nowMs: (this.deps.now ?? Date.now)(),
                reason: options?.reason,
                updateStatus: nextStatus,
            });
            if (saved.ok && saved.handoff) {
                handoffRelPath = saved.handoff.relPath;
                if (saved.plan) { runPlanTarget = saved.plan; }
                this.deps.onPlansUpdated();
            }
        }
        if (runPlanTarget) {
            this.planFileById.set(runPlanTarget.id, runPlanTarget.filePath);
        }

        if (!runPlanTarget) {
            return {
                started: false,
                messagePayload: {
                    command: 'planCliRunUpdate',
                    ok: false,
                    error: 'Select or create a plan first before launching a headless CLI worker.',
                },
            };
        }

        const spec = buildCliInvocation(
            runPlanTarget,
            handoff.mode,
            handoff.prompt,
            resolveCliProfile(targetProvider, this.deps.getOverridePaths()),
            wsRoot,
            {
                autoApprove: Boolean(options?.autoApprove),
                resolvedBinaryPath: detection?.resolvedPath,
            },
        );

        const runPromise = this.runController.runStep(runPlanTarget, spec).then((finalState) => {
            if (finalState.sessionId) {
                this.tryLinkSession(runPlanTarget!.id, resolveRoleForHandoffMode(handoff.mode), finalState.sessionId);
            }
            this.deps.onPlansUpdated();
            this.deps.onProvidersRefreshNeeded();
            this.deps.onRunStateChanged?.(finalState);
            return finalState;
        });
        void runPromise.catch(() => {});

        const currentState = this.runController.getState(runPlanTarget.id);
        const masked = Boolean(this.deps.isPrivacyMasked?.());
        const outState = masked && currentState
            ? redactPlanRunStatesForPrivacy({ [runPlanTarget.id]: currentState })?.[runPlanTarget.id] ?? currentState
            : currentState;
        return {
            started: true,
            messagePayload: {
                command: 'planCliRunUpdate',
                ok: true,
                planId: runPlanTarget.id,
                mode: handoff.mode,
                targetProvider,
                handoffRelPath,
                runState: outState,
                messageEn: `Started ${targetProvider} (${handoff.mode}) for ${runPlanTarget.id}.`,
            },
        };
    }

    handleCancelRun(planId: string): Record<string, unknown> {
        const cancelled = this.runController.cancel(planId);
        const runState = this.runController.getState(planId);
        return {
            command: 'planCliRunUpdate',
            ok: cancelled,
            planId,
            runState,
            messageEn: cancelled ? `Stopped active CLI run for ${planId}.` : 'No active CLI run to stop.',
        };
    }
}

export interface PlanCliProbeRequest {
    plansDirExists: boolean;
    cliRunnerEnabled: boolean;
    sectionVisible: boolean;
    explicitRefresh?: boolean;
    overridePaths?: Partial<Record<OrchestratorProvider, string>>;
    nowMs?: number;
}

/**
 * Coordinates throttled, opt-in CLI `--version` probes with an in-flight guard.
 * Never probes when the plans directory does not exist, or when neither opt-in,
 * section visibility, nor explicit refresh is active.
 */
export class PlanCliProbeScheduler {
    private inFlight: Promise<CliDetectionResult[]> | null = null;
    private lastProbeMs = 0;
    private lastResults: CliDetectionResult[] | null = null;
    private readonly intervalMs: number;
    private readonly probeAll: (
        overridePaths?: Partial<Record<OrchestratorProvider, string>>,
    ) => Promise<CliDetectionResult[]>;

    constructor(options?: {
        intervalMs?: number;
        probeAll?: (overridePaths?: Partial<Record<OrchestratorProvider, string>>) => Promise<CliDetectionResult[]>;
    }) {
        this.intervalMs = options?.intervalMs ?? PLAN_CLI_PROBE_INTERVAL_MS;
        this.probeAll = options?.probeAll ?? ((overrides) => detectAllCliTools(overrides));
    }

    getLastResults(): CliDetectionResult[] | null {
        return this.lastResults;
    }

    isInFlight(): boolean {
        return this.inFlight !== null;
    }

    maybeProbe(req: PlanCliProbeRequest): Promise<CliDetectionResult[]> | null {
        if (!req.plansDirExists) { return null; }
        if (!req.cliRunnerEnabled && !req.sectionVisible && !req.explicitRefresh) {
            return null;
        }
        if (this.inFlight) {
            return this.inFlight;
        }
        const nowMs = req.nowMs ?? Date.now();
        if (!req.explicitRefresh && this.lastResults !== null && nowMs - this.lastProbeMs < this.intervalMs) {
            return null;
        }
        this.lastProbeMs = nowMs;
        const flight = this.probeAll(req.overridePaths)
            .then((res) => {
                this.lastResults = res;
                return res;
            })
            .finally(() => {
                if (this.inFlight === flight) {
                    this.inFlight = null;
                }
            });
        this.inFlight = flight;
        return flight;
    }
}

export interface PlanRunControllerOptions {
    enabled?: boolean;
    executor?: CliExecutorFn;
    worktreeGuard?: WorktreeGuard;
    now?: () => number;
    onProgress?: (state: PlanRunState, event: CliProgressEvent) => void;
    onStateChange?: (state: PlanRunState) => void;
}

/**
 * State-machine for Phase 2 autonomous CLI execution.
 * Disabled by default (`enabled: false`) so Phase 1 never spawns agents automatically.
 */
export class PlanRunController {
    private enabled: boolean;
    private readonly executor?: CliExecutorFn;
    private readonly worktreeGuard?: WorktreeGuard;
    private readonly now: () => number;
    private readonly onProgress?: (state: PlanRunState, event: CliProgressEvent) => void;
    private readonly onStateChange?: (state: PlanRunState) => void;
    private readonly states = new Map<string, PlanRunState>();
    private readonly controllers = new Map<string, AbortController>();

    constructor(options: PlanRunControllerOptions = {}) {
        this.enabled = Boolean(options.enabled);
        this.executor = options.executor;
        this.worktreeGuard = options.worktreeGuard;
        this.now = options.now ?? Date.now;
        this.onProgress = options.onProgress;
        this.onStateChange = options.onStateChange;
    }

    isEnabled(): boolean {
        return this.enabled;
    }

    setEnabled(enabled: boolean): void {
        this.enabled = Boolean(enabled);
    }

    getState(planId: string): PlanRunState | null {
        return this.states.get(planId) ?? null;
    }

    listStates(): PlanRunState[] {
        return Array.from(this.states.values());
    }

    getStatesRecord(): Record<string, PlanRunState> {
        return Object.fromEntries(this.states.entries());
    }

    cancel(planId: string): boolean {
        const ac = this.controllers.get(planId);
        if (!ac) { return false; }
        ac.abort();
        const prev = this.states.get(planId);
        if (prev) {
            const next: PlanRunState = {
                ...prev,
                phase: 'cancelled',
                finishedAtMs: this.now(),
                lastMessage: 'Run cancelled by user.',
            };
            this.states.set(planId, next);
            this.onStateChange?.(next);
        }
        return true;
    }

    async runStep(plan: PlanDocument, spec: CliInvocationSpec): Promise<PlanRunState> {
        if (spec.mode === 'fix' && plan.round >= plan.maxRounds) {
            const state: PlanRunState = {
                planId: plan.id,
                phase: 'max_rounds_reached',
                provider: spec.provider,
                mode: spec.mode,
                round: plan.round,
                maxRounds: plan.maxRounds,
                worktreeBranch: planWorktreeBranchName(plan.id),
                startedAtMs: null,
                finishedAtMs: this.now(),
                lastMessage: `Max rounds (${plan.maxRounds}) reached; escalate to planner or user.`,
                sessionId: null,
            };
            this.states.set(plan.id, state);
            this.onStateChange?.(state);
            return state;
        }

        if (!this.enabled || !this.executor) {
            const state: PlanRunState = {
                planId: plan.id,
                phase: 'idle',
                provider: spec.provider,
                mode: spec.mode,
                round: plan.round,
                maxRounds: plan.maxRounds,
                worktreeBranch: planWorktreeBranchName(plan.id),
                startedAtMs: null,
                finishedAtMs: null,
                lastMessage: this.enabled
                    ? 'No CLI executor configured (Phase 2 scaffold).'
                    : 'CLI runner is disabled; use 1-click handoff or enable Phase 2.',
                sessionId: null,
            };
            this.states.set(plan.id, state);
            this.onStateChange?.(state);
            return state;
        }

        if (this.controllers.has(plan.id)) {
            const active = this.states.get(plan.id);
            return active ?? {
                planId: plan.id,
                phase: 'running',
                provider: spec.provider,
                mode: spec.mode,
                round: plan.round,
                maxRounds: plan.maxRounds,
                worktreeBranch: planWorktreeBranchName(plan.id),
                startedAtMs: null,
                finishedAtMs: null,
                lastMessage: 'A run for this plan is already in progress.',
                sessionId: null,
            };
        }

        const ac = new AbortController();
        this.controllers.set(plan.id, ac);
        let worktreeBranch = planWorktreeBranchName(plan.id);
        let effectiveSpec = spec;
        const startedAtMs = this.now();

        const runningState: PlanRunState = {
            planId: plan.id,
            phase: spec.mode === 'fix' ? 'fixing' : 'running',
            provider: spec.provider,
            mode: spec.mode,
            round: plan.round,
            maxRounds: plan.maxRounds,
            worktreeBranch,
            startedAtMs,
            finishedAtMs: null,
            lastMessage: 'Starting CLI worker…',
            sessionId: null,
        };
        this.states.set(plan.id, runningState);
        this.onStateChange?.(runningState);

        try {
            if (this.worktreeGuard) {
                const wt = await this.worktreeGuard.ensureWorktree(plan.id);
                worktreeBranch = wt.branchName;
                effectiveSpec = { ...spec, cwd: wt.worktreePath };
            }
            const res = await this.executor(effectiveSpec, ac.signal, (ev) => {
                if (ac.signal.aborted) { return; }
                const cur = this.states.get(plan.id);
                if (!cur || (cur.phase !== 'running' && cur.phase !== 'fixing')) { return; }
                const updated: PlanRunState = {
                    ...cur,
                    ...(ev.sessionId ? { sessionId: ev.sessionId } : {}),
                    ...(ev.message ? { lastMessage: ev.message } : {}),
                };
                this.states.set(plan.id, updated);
                this.onProgress?.(updated, ev);
            });
            if (ac.signal.aborted) {
                return this.getState(plan.id) ?? {
                    ...runningState,
                    phase: 'cancelled',
                    worktreeBranch,
                    finishedAtMs: this.now(),
                };
            }
            const latest = this.states.get(plan.id);
            const phase: PlanRunPhase = res.exitCode === 0
                ? (spec.mode === 'review' ? 'completed' : 'awaiting_review')
                : 'failed';
            const doneState: PlanRunState = {
                ...runningState,
                ...(latest?.sessionId ? { sessionId: latest.sessionId } : {}),
                phase,
                worktreeBranch,
                finishedAtMs: this.now(),
                lastMessage: res.exitCode === 0
                    ? (latest?.lastMessage || redactCliOutputExcerpt(res.stdout, 220) || 'Completed.')
                    : (redactCliOutputExcerpt(res.stderr || res.stdout, 220) || `Exited with code ${res.exitCode}.`),
            };
            this.states.set(plan.id, doneState);
            this.onStateChange?.(doneState);
            return doneState;
        } catch (err) {
            const cancelled = ac.signal.aborted;
            const latest = this.states.get(plan.id);
            const failState: PlanRunState = {
                ...runningState,
                ...(latest?.sessionId ? { sessionId: latest.sessionId } : {}),
                phase: cancelled ? 'cancelled' : 'failed',
                worktreeBranch,
                finishedAtMs: this.now(),
                lastMessage: cancelled ? 'Run cancelled by user.' : redactCliOutputExcerpt(err instanceof Error ? err.message : String(err)),
            };
            this.states.set(plan.id, failState);
            this.onStateChange?.(failState);
            return failState;
        } finally {
            if (this.controllers.get(plan.id) === ac) {
                this.controllers.delete(plan.id);
            }
        }
    }
}
