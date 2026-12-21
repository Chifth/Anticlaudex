// ─── Anticlaudex Storage Mode & Legacy DB Coexistence / Migration ────────────
// Isolates Anticlaudex into its own app data folder (`Anticlaudex/state-v1.json`)
// by default, while letting users who previously ran Antigravity Context Monitor:
//   1. Copy their existing history & costs into Anticlaudex's own folder, OR
//   2. Work alongside Antigravity Context Monitor using its shared DB safely,
//      keeping all Claude Code & Codex settings/telemetry strictly outside the
//      shared DB so the original extension is never disrupted.

import { randomUUID } from 'node:crypto';
import {
    canonical, digest, loadGeneration, loadLegacyMergeBaseGeneration, object, parseLegacyBytes, readInstallationKey, readOptional, unpackOverlay,
} from './sharded-json-store';
import { restoreWorkspaceState } from './v2-state-projection';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import type { DashboardProviderFilter } from '../providers/types';

export type StateStorageMode = 'isolated' | 'shared';

export const ANTICLAUDEX_PROVIDER_SETTING_KEYS = [
    'enableClaudeCode',
    'enableCodex',
    'claudeUsageApiEnabled',
    'claudeHomeDir',
    'codexHomeDir',
    'dashboardProviderFilter',
] as const;

export type AnticlaudexProviderSettingKey = (typeof ANTICLAUDEX_PROVIDER_SETTING_KEYS)[number];

export interface AnticlaudexProviderPrefs {
    enableClaudeCode?: boolean;
    enableCodex?: boolean;
    claudeUsageApiEnabled?: boolean;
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
    if (typeof rec.claudeUsageApiEnabled === 'boolean') { out.claudeUsageApiEnabled = rec.claudeUsageApiEnabled; }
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

// Imports never merge generation namespaces. A missing file in the source can
// mean that its generation was retired, not that a target copy can be reused.
export function hasIsolatedHistory(dir: string): boolean {
    return [resolveAnticlaudexStatePath(dir), path.join(dir, 'telemetry-v2')]
        .some(file => fs.lstatSync(file, { throwIfNoEntry: false }) !== undefined);
}

function stageTree(source: string, target: string): number {
    fs.mkdirSync(target, { mode: 0o700 });
    let count = 0;
    for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
        if (entry.name.endsWith('.lock') || entry.name.includes('.tmp') || entry.name === 'shared-rpc-lease.json') { continue; }
        const from = path.join(source, entry.name);
        const to = path.join(target, entry.name);
        if (entry.isDirectory()) {
            count += stageTree(from, to);
        } else if (entry.isFile()) {
            fs.writeFileSync(to, fs.readFileSync(from), { flag: 'wx', mode: 0o600 });
            count++;
        } else {
            throw new Error('Unsupported entry in source history.');
        }
    }
    return count;
}

function validateImport(root: string, global: Record<string, unknown>): void {
    const meta = global.v2StorageMeta;
    if (meta !== undefined && (!object(meta) || meta.epoch !== 2
        || !Number.isSafeInteger(meta.manifestGeneration) || Number(meta.manifestGeneration) < 1)) {
        throw new Error('Invalid history generation.');
    }
    const overlay = unpackOverlay(readOptional(path.join(root, 'v2-settings-overlay.json')));
    const generation = loadGeneration(root, Math.max(overlay?.generation ?? 0, object(meta) ? Number(meta.manifestGeneration) : 0));
    if (!generation) {
        if (fs.existsSync(path.join(root, 'manifest.json')) || fs.existsSync(path.join(root, 'manifest.g1.json'))) {
            throw new Error('Incomplete source history.');
        }
        return;
    }
    const key = readInstallationKey(root);
    if (!generation.primaryOK || !generation.imageOK || digest(key) !== generation.manifest.installationKeyDigest) {
        throw new Error('Incomplete source checkpoint.');
    }
    if (overlay?.generation === generation.receipt.generation && canonical(overlay) !== canonical(generation.manifest.overlay)) {
        throw new Error('Source settings do not match the checkpoint.');
    }
    restoreWorkspaceState(generation.manifest.control, generation.shards, key);
    if (generation.receipt.generation > 1) {
        const prior = loadLegacyMergeBaseGeneration(root, generation.receipt.generation - 1, generation);
        if (!prior.manifest || !prior.shards) { throw new Error('Missing recovery checkpoint.'); }
        restoreWorkspaceState(prior.manifest.control, prior.shards, key);
    }
}

export function copyLegacyStateToAnticlaudex(
    legacyDir: string = resolveLegacyAntigravityDataDir(),
    targetDir: string = resolveAnticlaudexDataDir(),
): StorageCopyResult {
    const legacyStatePath = resolveLegacyAntigravityStatePath(legacyDir);
    const targetStatePath = resolveAnticlaudexStatePath(targetDir);
    const legacyV2 = path.join(legacyDir, 'telemetry-v2');
    const targetV2 = path.join(targetDir, 'telemetry-v2');
    const lock = targetStatePath + '.lock';
    const token = `${process.pid}:${Date.now()}:${randomUUID()}`;
    let stage: string | undefined;
    let locked = false;
    try {
        if (!fs.lstatSync(legacyStatePath).isFile()) { throw new Error('Invalid source file.'); }
        const raw = fs.readFileSync(legacyStatePath);
        const parsed = parseLegacyBytes(raw);
        if (!object(parsed) || parsed.version !== 1 || !object(parsed.global) || !object(parsed.workspaces)) {
            throw new Error('Invalid source state.');
        }
        fs.mkdirSync(targetDir, { recursive: true, mode: 0o700 });
        if (!fs.lstatSync(targetDir).isDirectory() || hasIsolatedHistory(targetDir)) {
            throw new Error('Isolated history already exists. The existing database was preserved.');
        }
        stage = fs.mkdtempSync(path.join(targetDir, '.import-'));
        const stagedState = path.join(stage, 'state-v1.json');
        const stagedV2 = path.join(stage, 'telemetry-v2');
        fs.writeFileSync(stagedState, raw, { mode: 0o600 });
        const relative = path.relative(legacyV2, stage);
        if (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..' + path.sep)) {
            throw new Error('Import destination cannot be inside the source history.');
        }
        const source = fs.lstatSync(legacyV2, { throwIfNoEntry: false });
        if (source && !source.isDirectory()) { throw new Error('Invalid source history directory.'); }
        const markers = ['manifest.lock', 'manifest.json', 'gc-retirements.json', 'control-published.json', 'v2-settings-overlay.json'];
        const snapshot = () => markers.map(name => {
            const file = path.join(legacyV2, name);
            const st = fs.lstatSync(file, { throwIfNoEntry: false });
            if (st && !st.isFile()) { throw new Error('Invalid source marker.'); }
            return readOptional(file)?.toString('utf8');
        });
        const before = snapshot();
        const copiedShards = source ? stageTree(legacyV2, stagedV2) : 0;
        validateImport(stagedV2, parsed.global);
        fs.writeFileSync(lock, token, { flag: 'wx', mode: 0o600 });
        locked = true;
        const after = snapshot();
        if (hasIsolatedHistory(targetDir) || !raw.equals(fs.readFileSync(legacyStatePath))
            || before.some((value, i) => value !== after[i])) {
            throw new Error('History changed during import. Retry with inactive writers.');
        }
        if (source) {
            fs.writeFileSync(path.join(stagedV2, 'manifest.lock'), token, { flag: 'wx', mode: 0o600 });
            fs.renameSync(stagedV2, targetV2);
        }
        try {
            // Publish the control last with exclusive creation, never replace
            // control data from a competing writer.
            fs.linkSync(stagedState, targetStatePath);
        } catch (error) {
            if (source && fs.readFileSync(path.join(targetV2, 'manifest.lock'), 'utf8') === token) {
                fs.renameSync(targetV2, stagedV2);
            }
            throw error;
        }
        return { ok: true, targetStatePath, copiedBytes: raw.length, copiedShards };
    } catch (err) {
        return { ok: false, targetStatePath, copiedBytes: 0, copiedShards: 0,
            error: err instanceof Error ? err.message : String(err) };
    } finally {
        if (locked) {
            for (const file of [lock, path.join(targetV2, 'manifest.lock')]) {
                try { if (fs.readFileSync(file, 'utf8') === token) { fs.unlinkSync(file); } } catch { /* ownership changed */ }
            }
        }
        if (stage) {
            try { fs.rmSync(stage, { recursive: true, force: true, maxRetries: 3 }); } catch { /* private staging only */ }
        }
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
