// ─── Per-Provider Chat & Brain Cache Size Scanner ────────────────────────────
// Read-only, TTL-cached byte size calculator for local chat/brain/cache folders:
//   - Antigravity : ~/.gemini/antigravity/{brain,conversations,code_tracker,annotations}
//   - Claude Code : ~/.claude/{projects,file-history,shell-snapshots,plans,backups,cache,telemetry,sessions}
//   - Codex       : ~/.codex/{sessions,sqlite,.tmp,tmp,cache,memories,*.sqlite*}
//
// Zero VS Code, DOM, or external npm dependencies.

import { ScanQueue } from './scan-queue';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import type { ProviderCacheSizes } from './types';

function measureDirectoryBytes(rootDir: string): number {
    if (!fs.existsSync(rootDir)) { return 0; }
    let total = 0;
    const stack: string[] = [rootDir];
    while (stack.length > 0) {
        const current = stack.pop()!;
        let entries: fs.Dirent[];
        try {
            entries = fs.readdirSync(current, { withFileTypes: true });
        } catch {
            continue;
        }
        for (const entry of entries) {
            if (entry.isSymbolicLink()) { continue; }
            const fullPath = path.join(current, entry.name);
            if (entry.isDirectory()) {
                stack.push(fullPath);
            } else if (entry.isFile()) {
                try {
                    total += fs.statSync(fullPath).size;
                } catch {
                    // Ignore transient vanished/locked files
                }
            }
        }
    }
    return total;
}

function measureNamedSubdirs(baseDir: string, subdirs: readonly string[]): number | null {
    if (!baseDir || !fs.existsSync(baseDir)) { return null; }
    let sum = 0;
    let sawAny = false;
    for (const sub of subdirs) {
        const full = path.join(baseDir, sub);
        if (fs.existsSync(full)) {
            sawAny = true;
            sum += measureDirectoryBytes(full);
        }
    }
    return sawAny ? sum : 0;
}

function measureMatchingRootFiles(baseDir: string, pattern: RegExp): number {
    if (!baseDir || !fs.existsSync(baseDir)) { return 0; }
    let total = 0;
    try {
        for (const entry of fs.readdirSync(baseDir, { withFileTypes: true })) {
            if (!entry.isFile() || !pattern.test(entry.name)) { continue; }
            try {
                total += fs.statSync(path.join(baseDir, entry.name)).size;
            } catch {
                // Ignore transient file errors
            }
        }
    } catch {
        // Ignore unreadable dir
    }
    return total;
}

export function formatCacheSizeMb(bytes: number | null | undefined, style: 'compact' | 'detailed' = 'compact'): string {
    if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) { return ''; }
    const mb = bytes / (1024 * 1024);
    if (style === 'compact') {
        if (mb >= 1024) {
            return `${(mb / 1024).toFixed(1).replace(/\.0$/, '')}GB`;
        }
        return mb >= 10 || mb === 0 ? `${Math.round(mb)}MB` : `${mb.toFixed(1)}MB`;
    }
    return `${mb.toFixed(1)} MB`;
}

export interface CacheSizeScanOptions {
    antigravityRoot?: string;
    claudeHomeDir?: string;
    codexHomeDir?: string;
    homedir?: () => string;
    nowMs?: number;
    ttlMs?: number;
    force?: boolean;
}

export class ProviderCacheSizeScanner {
    private readonly background = new ScanQueue<unknown, ProviderCacheSizes>();
    private backgroundKey?: string;
    private requestedAt?: number;

    scanBackground(options: CacheSizeScanOptions, script: string, ready: (sizes: ProviderCacheSizes) => void): ProviderCacheSizes | null {
        const { homedir, ...config } = options;
        const home = homedir?.();
        const key = JSON.stringify([home, config.antigravityRoot, config.claudeHomeDir, config.codexHomeDir]);
        const now = options.nowMs ?? Date.now();
        if (key !== this.backgroundKey) {
            this.clearCache();
            this.backgroundKey = key;
        } else if (!options.force && this.requestedAt !== undefined && now - this.requestedAt < (options.ttlMs ?? 300000)) {
            return this.cached;
        }
        this.requestedAt = now;
        this.background.scan(script, {
            input: { kind: 'sizes', config, home },
            done: sizes => { this.cached = sizes; ready(sizes); },
            failed: () => { this.requestedAt = undefined; },
        });
        return this.cached;
    }

    private cached: ProviderCacheSizes | null = null;
    private cacheKey = '';

    clearCache(): void {
        this.background.clear();
        this.backgroundKey = undefined;
        this.requestedAt = undefined;
        this.cached = null;
        this.cacheKey = '';
    }

    scan(options: CacheSizeScanOptions = {}): ProviderCacheSizes {
        const nowMs = options.nowMs ?? Date.now();
        const ttlMs = options.ttlMs ?? 5 * 60_000;
        const home = (options.homedir ?? os.homedir)();

        const agyRoot = options.antigravityRoot?.trim() || path.join(home, '.gemini', 'antigravity');
        const claudeRoot = options.claudeHomeDir?.trim() || path.join(home, '.claude');
        const codexRoot = options.codexHomeDir?.trim() || path.join(home, '.codex');
        const key = `${agyRoot}|${claudeRoot}|${codexRoot}`;

        if (!options.force && this.cached && this.cacheKey === key && nowMs - this.cached.scannedAtMs < ttlMs) {
            return this.cached;
        }

        const brainBytes = fs.existsSync(agyRoot) ? measureDirectoryBytes(path.join(agyRoot, 'brain')) : null;
        const convBytes = fs.existsSync(agyRoot)
            ? (
                measureDirectoryBytes(path.join(agyRoot, 'conversations'))
                + measureDirectoryBytes(path.join(agyRoot, 'code_tracker'))
                + measureDirectoryBytes(path.join(agyRoot, 'annotations'))
            )
            : null;
        const agyTotal = brainBytes !== null && convBytes !== null ? brainBytes + convBytes : null;

        const claudeBytes = measureNamedSubdirs(claudeRoot, [
            'projects',
            'file-history',
            'shell-snapshots',
            'plans',
            'backups',
            'cache',
            'telemetry',
            'sessions',
        ]);

        const codexDirBytes = measureNamedSubdirs(codexRoot, [
            'sessions',
            'sqlite',
            '.tmp',
            'tmp',
            'cache',
            'memories',
        ]);
        const codexRootSqliteBytes = measureMatchingRootFiles(codexRoot, /\.sqlite(?:-(?:wal|shm))?$/i);
        const codexTotal = codexDirBytes !== null ? codexDirBytes + codexRootSqliteBytes : null;

        const result: ProviderCacheSizes = {
            antigravityBytes: agyTotal,
            antigravityBrainBytes: brainBytes,
            antigravityChatsBytes: convBytes,
            claudeCodeBytes: claudeBytes,
            codexBytes: codexTotal,
            scannedAtMs: nowMs,
        };
        this.cached = result;
        this.cacheKey = key;
        return result;
    }
}
