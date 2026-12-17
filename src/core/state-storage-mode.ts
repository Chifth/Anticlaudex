// ─── Anticlaudex Storage Mode & Legacy DB Coexistence / Migration ────────────
// Isolates Anticlaudex into its own app data folder (`Anticlaudex/state-v1.json`)
// by default, while letting users who previously ran Antigravity Context Monitor:
//   1. Copy their existing history & costs into Anticlaudex's own folder, OR
//   2. Work alongside Antigravity Context Monitor using its shared DB safely,
//      keeping all Claude Code & Codex settings/telemetry strictly outside the
//      shared DB so the original extension is never disrupted.

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import type { DashboardProviderFilter } from '../providers/types';

export type StateStorageMode = 'isolated' | 'shared';

export const ANTICLAUDEX_PROVIDER_SETTING_KEYS = [
    'enableClaudeCode',
    'enableCodex',
    'claudeHomeDir',
    'codexHomeDir',
    'dashboardProviderFilter',
] as const;

export type AnticlaudexProviderSettingKey = (typeof ANTICLAUDEX_PROVIDER_SETTING_KEYS)[number];

export interface AnticlaudexProviderPrefs {
    enableClaudeCode?: boolean;
    enableCodex?: boolean;
    claudeHomeDir?: string;
    codexHomeDir?: string;
    dashboardProviderFilter?: DashboardProviderFilter;
}

export interface AnticlaudexStoragePrefs {
    mode: StateStorageMode;
    promptHandled: boolean;
    updatedAt?: string;
    providerPrefs?: AnticlaudexProviderPrefs;
}

export interface LegacyAntigravityDetection {
    exists: boolean;
    legacyDataDir: string;
    legacyStatePath: string;
    sizeBytes: number;
    hasTelemetryV2: boolean;
}

export interface StorageCopyResult {
    ok: boolean;
    targetStatePath: string;
    copiedBytes: number;
    copiedShards: number;
    error?: string;
}

function sanitizeLinuxXdgDir(raw: string | undefined): string | undefined {
    const trimmed = raw?.trim();
    if (!trimmed || !path.isAbsolute(trimmed)) { return undefined; }
    return trimmed;
}

export function resolveAnticlaudexDataDir(
    platform: NodeJS.Platform = process.platform,
    env: NodeJS.ProcessEnv = process.env,
    homedir: () => string = os.homedir,
): string {
    if (platform === 'win32' && env.APPDATA) {
        return path.join(env.APPDATA, 'Anticlaudex');
    }
    if (platform === 'darwin') {
        return path.join(homedir(), 'Library', 'Application Support', 'Anticlaudex');
    }
    const stateHome = sanitizeLinuxXdgDir(env.XDG_STATE_HOME) ?? path.join(homedir(), '.local', 'state');
    return path.join(stateHome, 'anticlaudex');
}

export function resolveLegacyAntigravityDataDir(
    platform: NodeJS.Platform = process.platform,
    env: NodeJS.ProcessEnv = process.env,
    homedir: () => string = os.homedir,
): string {
    if (platform === 'win32' && env.APPDATA) {
        return path.join(env.APPDATA, 'Antigravity Context Monitor');
    }
    if (platform === 'darwin') {
        return path.join(homedir(), 'Library', 'Application Support', 'Antigravity Context Monitor');
    }
    const stateHome = sanitizeLinuxXdgDir(env.XDG_STATE_HOME) ?? path.join(homedir(), '.local', 'state');
    return path.join(stateHome, 'antigravity-context-monitor');
}

export function resolveAnticlaudexStatePath(
    dataDir: string = resolveAnticlaudexDataDir(),
): string {
    return path.join(dataDir, 'state-v1.json');
}

export function resolveLegacyAntigravityStatePath(
    legacyDir: string = resolveLegacyAntigravityDataDir(),
): string {
    return path.join(legacyDir, 'state-v1.json');
}

export function resolveStoragePrefsPath(
    dataDir: string = resolveAnticlaudexDataDir(),
): string {
    return path.join(dataDir, 'storage-prefs.json');
}

export function normalizeProviderPrefs(raw: unknown): AnticlaudexProviderPrefs {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return {};
    }
    const rec = raw as Record<string, unknown>;
    const out: AnticlaudexProviderPrefs = {};
    if (typeof rec.enableClaudeCode === 'boolean') { out.enableClaudeCode = rec.enableClaudeCode; }
    if (typeof rec.enableCodex === 'boolean') { out.enableCodex = rec.enableCodex; }
    if (typeof rec.claudeHomeDir === 'string') { out.claudeHomeDir = rec.claudeHomeDir.trim(); }
    if (typeof rec.codexHomeDir === 'string') { out.codexHomeDir = rec.codexHomeDir.trim(); }
    if (
        rec.dashboardProviderFilter === 'all'
        || rec.dashboardProviderFilter === 'antigravity'
        || rec.dashboardProviderFilter === 'claude-code'
        || rec.dashboardProviderFilter === 'codex'
    ) {
        out.dashboardProviderFilter = rec.dashboardProviderFilter;
    }
    return out;
}

export function readStoragePrefs(dataDir: string = resolveAnticlaudexDataDir()): AnticlaudexStoragePrefs | null {
    const filePath = resolveStoragePrefsPath(dataDir);
    try {
        if (!fs.existsSync(filePath)) { return null; }
        const raw = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) { return null; }
        const mode: StateStorageMode = parsed.mode === 'shared' ? 'shared' : 'isolated';
        return {
            mode,
            promptHandled: Boolean(parsed.promptHandled),
            updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : undefined,
            providerPrefs: normalizeProviderPrefs(parsed.providerPrefs),
        };
    } catch {
        return null;
    }
}

export function writeStoragePrefs(
    prefs: AnticlaudexStoragePrefs,
    dataDir: string = resolveAnticlaudexDataDir(),
): void {
    fs.mkdirSync(dataDir, { recursive: true });
    const filePath = resolveStoragePrefsPath(dataDir);
    const tmpPath = `${filePath}.tmp-${process.pid}-${Date.now()}`;
    const existing = readStoragePrefs(dataDir);
    const payload: AnticlaudexStoragePrefs = {
        mode: prefs.mode === 'shared' ? 'shared' : 'isolated',
        promptHandled: Boolean(prefs.promptHandled),
        updatedAt: prefs.updatedAt ?? new Date().toISOString(),
        providerPrefs: {
            ...(existing?.providerPrefs ?? {}),
            ...(prefs.providerPrefs ? normalizeProviderPrefs(prefs.providerPrefs) : {}),
        },
    };
    fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmpPath, filePath);
}

export function updateStoredProviderPrefs(
    patch: AnticlaudexProviderPrefs,
    dataDir: string = resolveAnticlaudexDataDir(),
): void {
    const current = readStoragePrefs(dataDir);
    writeStoragePrefs(
        {
            mode: current?.mode ?? 'isolated',
            promptHandled: current?.promptHandled ?? false,
            providerPrefs: {
                ...(current?.providerPrefs ?? {}),
                ...normalizeProviderPrefs(patch),
            },
        },
        dataDir,
    );
}

export function detectLegacyAntigravityState(
    legacyDir: string = resolveLegacyAntigravityDataDir(),
): LegacyAntigravityDetection {
    const legacyStatePath = resolveLegacyAntigravityStatePath(legacyDir);
    let exists = false;
    let sizeBytes = 0;
    let hasTelemetryV2 = false;
    try {
        if (fs.existsSync(legacyStatePath)) {
            const st = fs.statSync(legacyStatePath);
            if (st.isFile() && st.size > 0) {
                exists = true;
                sizeBytes = st.size;
            }
        }
        const v2Dir = path.join(legacyDir, 'telemetry-v2');
        hasTelemetryV2 = fs.existsSync(v2Dir) && fs.statSync(v2Dir).isDirectory();
    } catch {
        // Ignore unreadable legacy paths
    }
    return {
        exists,
        legacyDataDir: legacyDir,
        legacyStatePath,
        sizeBytes,
        hasTelemetryV2,
    };
}

function copyDirectoryTreeSafe(srcDir: string, dstDir: string): number {
    let copiedFiles = 0;
    fs.mkdirSync(dstDir, { recursive: true });
    for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
        if (entry.name.endsWith('.lock') || entry.name.includes('.tmp')) { continue; }
        const srcPath = path.join(srcDir, entry.name);
        const dstPath = path.join(dstDir, entry.name);
        if (entry.isDirectory()) {
            copiedFiles += copyDirectoryTreeSafe(srcPath, dstPath);
        } else if (entry.isFile()) {
            const data = fs.readFileSync(srcPath);
            const tmpPath = `${dstPath}.tmp-${process.pid}`;
            fs.writeFileSync(tmpPath, data, { mode: 0o600 });
            fs.renameSync(tmpPath, dstPath);
            copiedFiles++;
        }
    }
    return copiedFiles;
}

/**
 * Safely copy `Antigravity Context Monitor/state-v1.json` (and optional `telemetry-v2` shards)
 * into Anticlaudex's isolated directory without modifying the original files.
 */
export function copyLegacyStateToAnticlaudex(
    legacyDir: string = resolveLegacyAntigravityDataDir(),
    targetDir: string = resolveAnticlaudexDataDir(),
): StorageCopyResult {
    const legacyStatePath = resolveLegacyAntigravityStatePath(legacyDir);
    const targetStatePath = resolveAnticlaudexStatePath(targetDir);

    if (!fs.existsSync(legacyStatePath)) {
        return {
            ok: false,
            targetStatePath,
            copiedBytes: 0,
            copiedShards: 0,
            error: `Legacy state file not found at ${legacyStatePath}`,
        };
    }

    try {
        const rawText = fs.readFileSync(legacyStatePath, 'utf8').replace(/^\uFEFF/, '');
        const parsed = JSON.parse(rawText) as Record<string, unknown>;
        if (!parsed || typeof parsed !== 'object' || parsed.version !== 1) {
            return {
                ok: false,
                targetStatePath,
                copiedBytes: 0,
                copiedShards: 0,
                error: 'Legacy state file does not contain a valid version-1 envelope.',
            };
        }

        fs.mkdirSync(targetDir, { recursive: true });
        const normalizedBytes = Buffer.from(JSON.stringify(parsed), 'utf8');
        const tmpTarget = `${targetStatePath}.tmp-${process.pid}-${Date.now()}`;
        fs.writeFileSync(tmpTarget, normalizedBytes, { mode: 0o600 });
        fs.renameSync(tmpTarget, targetStatePath);

        let copiedShards = 0;
        const legacyV2 = path.join(legacyDir, 'telemetry-v2');
        const targetV2 = path.join(targetDir, 'telemetry-v2');
        if (fs.existsSync(legacyV2) && fs.statSync(legacyV2).isDirectory()) {
            copiedShards = copyDirectoryTreeSafe(legacyV2, targetV2);
        }

        return {
            ok: true,
            targetStatePath,
            copiedBytes: normalizedBytes.length,
            copiedShards,
        };
    } catch (err) {
        return {
            ok: false,
            targetStatePath,
            copiedBytes: 0,
            copiedShards: 0,
            error: err instanceof Error ? err.message : String(err),
        };
    }
}

/**
 * Strip Anticlaudex-only Claude Code / Codex provider keys before writing
 * `appSettings` into a shared Antigravity Context Monitor database.
 */
export function splitAnticlaudexProviderPatch<T extends Record<string, unknown>>(
    patch: T,
): {
    sharedPatch: Record<string, unknown>;
    providerPatch: AnticlaudexProviderPrefs;
} {
    const sharedPatch: Record<string, unknown> = {};
    const providerPatchRaw: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(patch)) {
        if ((ANTICLAUDEX_PROVIDER_SETTING_KEYS as readonly string[]).includes(k)) {
            providerPatchRaw[k] = v;
        } else {
            sharedPatch[k] = v;
        }
    }
    return {
        sharedPatch,
        providerPatch: normalizeProviderPrefs(providerPatchRaw),
    };
}
