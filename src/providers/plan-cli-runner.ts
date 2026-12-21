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

import { execFile } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import type { OrchestratorProvider, PlanDocument, PlanHandoffMode } from './plan-orchestrator';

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
    source: 'override' | 'path' | 'missing';
    /** Optional human-readable diagnostic (e.g. npm shim without JS target or invalid override). */
    statusNote?: string;
}

export interface DetectCliToolOptions {
    env?: NodeJS.ProcessEnv;
    platform?: NodeJS.Platform;
}

const ALLOWED_CLI_BASENAMES = new Set(['claude', 'agy', 'codex']);
export const PLAN_CLI_PROBE_INTERVAL_MS = 10 * 60_000;
const NPM_SHIM_MAX_BYTES = 64 * 1024;
const NPM_SHIM_NON_RUNNABLE_NOTE = 'Installed (npm shim, not runnable without shell)';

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

function getKnownWindowsCliPaths(binaryName: string, env: NodeJS.ProcessEnv): string[] {
    const localAppData = getEnvValueCaseInsensitive(env, 'LOCALAPPDATA');
    const userProfile = getEnvValueCaseInsensitive(env, 'USERPROFILE');
    const candidates: string[] = [];
    if (binaryName === 'claude') {
        if (userProfile) {
            candidates.push(path.win32.join(userProfile, '.local', 'bin', 'claude.exe'));
        }
        if (localAppData) {
            candidates.push(path.win32.join(localAppData, 'Programs', 'claude', 'claude.exe'));
            candidates.push(path.win32.join(localAppData, 'Microsoft', 'WinGet', 'Links', 'claude.exe'));
        }
    } else if (binaryName === 'agy') {
        if (localAppData) {
            candidates.push(path.win32.join(localAppData, 'Programs', 'antigravity', 'agy.exe'));
            candidates.push(path.win32.join(localAppData, 'Programs', 'Antigravity', 'agy.exe'));
            candidates.push(path.win32.join(localAppData, 'Programs', 'agy', 'agy.exe'));
            candidates.push(path.win32.join(localAppData, 'Microsoft', 'WinGet', 'Links', 'agy.exe'));
        }
        if (userProfile) {
            candidates.push(path.win32.join(userProfile, '.local', 'bin', 'agy.exe'));
        }
    } else if (binaryName === 'codex' && localAppData) {
        candidates.push(path.win32.join(localAppData, 'Microsoft', 'WinGet', 'Links', 'codex.exe'));
    }
    return candidates;
}

export function resolveWindowsBinary(
    binaryName: string,
    env: NodeJS.ProcessEnv = process.env,
): string | null {
    const pathVar = getEnvValueCaseInsensitive(env, 'PATH');
    const pathExtRaw = getEnvValueCaseInsensitive(env, 'PATHEXT') || '.EXE;.CMD;.BAT;.COM';
    const exts = pathExtRaw
        .split(';')
        .map(e => e.trim())
        .filter(Boolean);
    const dirs = pathVar
        .split(';')
        .map(d => d.trim().replace(/^"(.*)"$/, '$1'))
        .filter(Boolean);

    for (const dir of dirs) {
        for (const ext of exts) {
            const candidate = path.join(dir, `${binaryName}${ext.toLowerCase()}`);
            if (isExistingFile(candidate)) { return candidate; }
            if (ext !== ext.toLowerCase()) {
                const candidateOrig = path.join(dir, `${binaryName}${ext}`);
                if (isExistingFile(candidateOrig)) { return candidateOrig; }
            }
        }
    }

    for (const known of getKnownWindowsCliPaths(binaryName, env)) {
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
    options?: { timeoutMs?: number; worktreePath?: string; autoApprove?: boolean },
): CliInvocationSpec {
    const command = profile.overridePath?.trim() || profile.binaryName;
    const cwd = path.resolve(options?.worktreePath || workspaceRoot);
    const timeoutMs = Math.max(5_000, options?.timeoutMs ?? DEFAULT_CLI_TIMEOUT_MS);
    const extra = [...(profile.extraArgs ?? [])];
    const autoApprove = options?.autoApprove === true;
    let args: string[];

    if (profile.provider === 'claude-code') {
        const permissionMode = mode === 'review' ? 'plan' : (autoApprove ? 'acceptEdits' : 'default');
        args = ['-p', prompt, '--permission-mode', permissionMode, ...extra];
    } else if (profile.provider === 'codex') {
        args = mode === 'review'
            ? ['exec', '--sandbox', 'read-only', ...extra, prompt]
            : (autoApprove
                ? ['exec', '--full-auto', ...extra, prompt]
                : ['exec', ...extra, prompt]);
    } else {
        // Antigravity (`agy`) CLI scaffold
        args = ['prompt', prompt, ...extra];
    }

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

/** Read-only probe checking whether a configured CLI or PATH binary is installed. */
export async function detectCliTool(
    profile: CliProviderProfile,
    probeFn: CliVersionProbeFn = defaultProbeExec,
    options?: DetectCliToolOptions,
): Promise<CliDetectionResult> {
    const platform = options?.platform ?? process.platform;
    const env = options?.env ?? process.env;
    const isWin = platform === 'win32';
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
            };
        }
        const lowerOverride = validated.path.toLowerCase();
        if (isWin && (lowerOverride.endsWith('.cmd') || lowerOverride.endsWith('.bat'))) {
            const jsTarget = parseNpmCmdShim(validated.path);
            if (!jsTarget) {
                return {
                    provider: profile.provider,
                    available: false,
                    resolvedPath: validated.path,
                    version: null,
                    source: 'override',
                    statusNote: NPM_SHIM_NON_RUNNABLE_NOTE,
                };
            }
            const res = await probeFn(process.execPath, [jsTarget, '--version'], DEFAULT_CLI_PROBE_TIMEOUT_MS);
            const ver = (res.stdout || res.stderr).trim().split(/\r?\n/)[0]?.slice(0, 80) || null;
            return {
                provider: profile.provider,
                available: res.exitCode === 0,
                resolvedPath: jsTarget,
                version: res.exitCode === 0 ? ver : null,
                source: 'override',
            };
        }
        const res = await probeFn(validated.path, ['--version'], DEFAULT_CLI_PROBE_TIMEOUT_MS);
        const ver = (res.stdout || res.stderr).trim().split(/\r?\n/)[0]?.slice(0, 80) || null;
        return {
            provider: profile.provider,
            available: res.exitCode === 0,
            resolvedPath: validated.path,
            version: res.exitCode === 0 ? ver : null,
            source: 'override',
        };
    }

    if (isWin) {
        const resolved = resolveWindowsBinary(profile.binaryName, env);
        if (!resolved) {
            return {
                provider: profile.provider,
                available: false,
                resolvedPath: null,
                version: null,
                source: 'missing',
            };
        }
        const lower = resolved.toLowerCase();
        if (lower.endsWith('.cmd') || lower.endsWith('.bat')) {
            const jsTarget = parseNpmCmdShim(resolved);
            if (!jsTarget) {
                return {
                    provider: profile.provider,
                    available: false,
                    resolvedPath: resolved,
                    version: null,
                    source: 'path',
                    statusNote: NPM_SHIM_NON_RUNNABLE_NOTE,
                };
            }
            const res = await probeFn(process.execPath, [jsTarget, '--version'], DEFAULT_CLI_PROBE_TIMEOUT_MS);
            if (res.exitCode !== 0) {
                return {
                    provider: profile.provider,
                    available: false,
                    resolvedPath: jsTarget,
                    version: null,
                    source: 'path',
                    statusNote: NPM_SHIM_NON_RUNNABLE_NOTE,
                };
            }
            const ver = (res.stdout || res.stderr).trim().split(/\r?\n/)[0]?.slice(0, 80) || null;
            return {
                provider: profile.provider,
                available: true,
                resolvedPath: jsTarget,
                version: ver,
                source: 'path',
            };
        }
        const res = await probeFn(resolved, ['--version'], DEFAULT_CLI_PROBE_TIMEOUT_MS);
        if (res.exitCode !== 0) {
            return {
                provider: profile.provider,
                available: false,
                resolvedPath: resolved,
                version: null,
                source: 'missing',
            };
        }
        const ver = (res.stdout || res.stderr).trim().split(/\r?\n/)[0]?.slice(0, 80) || null;
        return {
            provider: profile.provider,
            available: true,
            resolvedPath: resolved,
            version: ver,
            source: 'path',
        };
    }

    const res = await probeFn(profile.binaryName, ['--version'], DEFAULT_CLI_PROBE_TIMEOUT_MS);
    if (res.exitCode !== 0) {
        return {
            provider: profile.provider,
            available: false,
            resolvedPath: null,
            version: null,
            source: 'missing',
        };
    }
    const ver = (res.stdout || res.stderr).trim().split(/\r?\n/)[0]?.slice(0, 80) || null;
    return {
        provider: profile.provider,
        available: true,
        resolvedPath: profile.binaryName,
        version: ver,
        source: 'path',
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
}

/**
 * State-machine scaffold for Phase 2 autonomous execution.
 * Disabled by default (`enabled: false`) so Phase 1 never spawns agents automatically.
 */
export class PlanRunController {
    private readonly enabled: boolean;
    private readonly executor?: CliExecutorFn;
    private readonly worktreeGuard?: WorktreeGuard;
    private readonly now: () => number;
    private readonly states = new Map<string, PlanRunState>();
    private readonly controllers = new Map<string, AbortController>();

    constructor(options: PlanRunControllerOptions = {}) {
        this.enabled = Boolean(options.enabled);
        this.executor = options.executor;
        this.worktreeGuard = options.worktreeGuard;
        this.now = options.now ?? Date.now;
    }

    isEnabled(): boolean {
        return this.enabled;
    }

    getState(planId: string): PlanRunState | null {
        return this.states.get(planId) ?? null;
    }

    listStates(): PlanRunState[] {
        return Array.from(this.states.values());
    }

    cancel(planId: string): boolean {
        const ac = this.controllers.get(planId);
        if (!ac) { return false; }
        ac.abort();
        const prev = this.states.get(planId);
        if (prev) {
            this.states.set(planId, {
                ...prev,
                phase: 'cancelled',
                finishedAtMs: this.now(),
                lastMessage: 'Run cancelled by user.',
            });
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
            };
            this.states.set(plan.id, state);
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
            };
            this.states.set(plan.id, state);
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
            lastMessage: null,
        };
        this.states.set(plan.id, runningState);

        try {
            if (this.worktreeGuard) {
                const wt = await this.worktreeGuard.ensureWorktree(plan.id);
                worktreeBranch = wt.branchName;
                effectiveSpec = { ...spec, cwd: wt.worktreePath };
            }
            const res = await this.executor(effectiveSpec, ac.signal);
            if (ac.signal.aborted) {
                return this.getState(plan.id) ?? {
                    ...runningState,
                    phase: 'cancelled',
                    worktreeBranch,
                    finishedAtMs: this.now(),
                };
            }
            const phase: PlanRunPhase = res.exitCode === 0
                ? (spec.mode === 'review' ? 'completed' : 'awaiting_review')
                : 'failed';
            const doneState: PlanRunState = {
                ...runningState,
                phase,
                worktreeBranch,
                finishedAtMs: this.now(),
                lastMessage: res.exitCode === 0
                    ? (res.stdout.trim().slice(0, 240) || 'Completed.')
                    : (res.stderr.trim().slice(0, 240) || `Exited with code ${res.exitCode}.`),
            };
            this.states.set(plan.id, doneState);
            return doneState;
        } catch (err) {
            const cancelled = ac.signal.aborted;
            const failState: PlanRunState = {
                ...runningState,
                phase: cancelled ? 'cancelled' : 'failed',
                worktreeBranch,
                finishedAtMs: this.now(),
                lastMessage: cancelled ? 'Run cancelled by user.' : (err instanceof Error ? err.message : String(err)),
            };
            this.states.set(plan.id, failState);
            return failState;
        } finally {
            if (this.controllers.get(plan.id) === ac) {
                this.controllers.delete(plan.id);
            }
        }
    }
}
