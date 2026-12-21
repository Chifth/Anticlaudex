import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DurableState } from '../src/durable-state';
import { copyLegacyStateToAnticlaudex } from '../src/core/state-storage-mode';
import { loadGeneration } from '../src/core/sharded-json-store';
import { createTempDirTracker } from './helpers/factories';

const dirs = createTempDirTracker();
let source: string;
let target: string;
let file: string;

beforeEach(() => {
    source = dirs.make();
    target = dirs.make();
    file = join(source, 'state-v1.json');
});
afterEach(() => dirs.cleanup());

describe('isolated history import', () => {
    it('stages a verifiable generation and reopens it without copying transient leases', async () => {
        const state = new DurableState(file, { debounceMs: 0 });
        try {
            expect((await state.updateGlobalWithReceipt('displayLanguage', 'en')).committed).toBe(true);
            expect((await state.updateGlobalWithReceipt('displayLanguage', 'both')).committed).toBe(true);
        } finally { state.dispose(); }
        const sourceV2 = join(source, 'telemetry-v2');
        writeFileSync(join(sourceV2, 'shared-rpc-lease.json'), 'ephemeral');
        writeFileSync(join(target, 'storage-prefs.json'), '{}');
        expect(loadGeneration(sourceV2)?.receipt.generation).toBeGreaterThan(1);
        const result = copyLegacyStateToAnticlaudex(source, target);
        expect(result).toMatchObject({ ok: true });
        const copiedV2 = join(target, 'telemetry-v2');
        expect(loadGeneration(copiedV2)?.receipt).toEqual(loadGeneration(sourceV2)?.receipt);
        expect(existsSync(join(copiedV2, 'shared-rpc-lease.json'))).toBe(false);
        expect(existsSync(join(copiedV2, 'manifest.lock'))).toBe(false);
        expect(readFileSync(join(target, 'storage-prefs.json'), 'utf8')).toBe('{}');
        const reopened = new DurableState(result.targetStatePath);
        try { expect(reopened.globalBucket().get('displayLanguage', null)).toBe('both'); }
        finally { reopened.dispose(); }
    });

    it.each(['state-v1.json', 'state-v1.json.lock', 'telemetry-v2/manifest.g2.json'])(
        'refuses to overlay %s', name => {
            writeFileSync(file, JSON.stringify({ version: 1, global: {}, workspaces: {} }));
            if (name.includes('/')) { mkdirSync(join(target, 'telemetry-v2')); }
            const prior = join(target, name);
            writeFileSync(prior, 'existing');
            expect(copyLegacyStateToAnticlaudex(source, target).ok).toBe(false);
            expect(readFileSync(prior, 'utf8')).toBe('existing');
            expect(readdirSync(target)).toEqual([name.split('/')[0]]);
        },
    );

    it('does not publish a slim control without its checkpoint', () => {
        writeFileSync(file, JSON.stringify({
            version: 1, global: { v2StorageMeta: { epoch: 2, manifestGeneration: 1 } }, workspaces: {},
        }));
        expect(copyLegacyStateToAnticlaudex(source, target).ok).toBe(false);
        expect(readdirSync(target)).toEqual([]);
    });

    it('rejects corrupted shard bytes without exposing staged files', async () => {
        const state = new DurableState(file, { debounceMs: 0 });
        try { expect((await state.updateGlobalWithReceipt('displayLanguage', 'both')).committed).toBe(true); }
        finally { state.dispose(); }
        const root = join(source, 'telemetry-v2');
        const shard = Object.values(loadGeneration(root)!.manifest.shardPaths)[0];
        writeFileSync(join(root, shard), 'broken');
        expect(copyLegacyStateToAnticlaudex(source, target).ok).toBe(false);
        expect(readdirSync(target)).toEqual([]);
    });
});

it('allows retry from a contributed command after dismissing first-run storage setup', async () => {
    const vscode = await import('vscode');
    const storage = await import('../src/core/state-storage-mode');
    const { activate } = await import('../src/extension');
    const context = {
        subscriptions: [] as Array<{ dispose(): void }>,
        extension: { packageJSON: { contributes: { commands: [{ command: 'anticlaudex.configureStorage' }] } } },
    };
    try {
        vi.stubEnv('VITEST', undefined);
        vi.stubEnv('ANTIGRAVITY_CONTEXT_MONITOR_STATE_PATH', undefined);
        vi.spyOn(storage, 'readStoragePrefs').mockReturnValue(null);
        vi.spyOn(storage, 'resolveAnticlaudexDataDir').mockReturnValue(target);
        vi.spyOn(storage, 'detectLegacyAntigravityState').mockReturnValue({
            exists: true, legacyDataDir: source, legacyStatePath: file, sizeBytes: 100, hasTelemetryV2: false,
        });
        const prompt = vi.spyOn(vscode.window, 'showInformationMessage').mockResolvedValue(undefined);
        const registered = vi.spyOn(vscode.commands, 'registerCommand');
        await activate(context as unknown as import('vscode').ExtensionContext);
        const cmd = registered.mock.calls.find(([id]) => id === 'anticlaudex.configureStorage');
        expect(cmd).toBeDefined();
        await cmd![1]();
        expect(prompt.mock.calls.filter(([text]) => text.includes('Found Antigravity'))).toHaveLength(2);
        expect(readdirSync(target)).toEqual([]);
    } finally {
        for (const item of context.subscriptions) { item.dispose(); }
        vi.restoreAllMocks();
        vi.unstubAllEnvs();
    }
});
