import { buildSync } from 'esbuild';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import {
    commitGeneration,
    digest,
    loadGeneration,
    readCheckpointForTesting,
    repairGeneration,
    retireGenerations,
    setStorageWorkMetrics,
    storageWorkMetrics,
    verifyFullHistory,
} from '../src/core/sharded-json-store';
import { clearWorkerGenerationCache, DurableState, enableWorkerGenerationCache, performStorageWork } from '../src/durable-state';

const roots: string[] = [];
const fence = async () => {};

function tempRoot(prefix = 'acm-cp-') {
    const dir = fs.mkdtempSync(join(tmpdir(), prefix));
    roots.push(dir);
    return dir;
}

afterEach(() => {
    setStorageWorkMetrics(false);
    for (const dir of roots.splice(0)) {
        fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
    }
});

async function seedGenerations(v2: string, count: number) {
    fs.mkdirSync(v2, { recursive: true });
    let head = await commitGeneration(v2, null, {
        control: { step: 1 }, shards: { a: { v: 1 }, b: { keep: true } }, rollback: {},
    }, digest('s'), {}, fence, () => {});
    for (let i = 2; i <= count; i++) {
        head = await commitGeneration(v2, head, {
            control: { step: i }, shards: { a: { v: i }, b: { keep: true } }, rollback: {},
        }, digest('s'), {}, fence, () => {});
    }
    return head;
}

it('creates dual root checkpoints, verifies tail in O(tail), and stays 100% readable by full scan', async () => {
    const v2 = join(tempRoot(), 'telemetry-v2');
    const head = await seedGenerations(v2, 10);

    // Record retirement times then advance past 60s grace with stride=4, tailKeep=2 -> C = 8
    await retireGenerations(v2, head, fence, 1000, { checkpointStride: 4, checkpointTailKeep: 2, compactReceipts: false });
    await retireGenerations(v2, head, fence, 70_000, { checkpointStride: 4, checkpointTailKeep: 2, compactReceipts: false });

    expect(fs.existsSync(join(v2, 'checkpoint-a.json'))).toBe(true);
    expect(fs.existsSync(join(v2, 'checkpoint-b.json'))).toBe(true);
    // Old v2.0.1 rejects unknown files inside receipts-a/ or receipts-b/
    expect(fs.readdirSync(join(v2, 'receipts-a')).every(n => /^[1-9]\d*\.json$/.test(n))).toBe(true);
    expect(fs.readdirSync(join(v2, 'receipts-b')).every(n => /^[1-9]\d*\.json$/.test(n))).toBe(true);

    const cp = readCheckpointForTesting(v2);
    expect(cp?.generation).toBe(8);

    setStorageWorkMetrics(true);
    const loaded = loadGeneration(v2);
    expect(loaded?.receipt.generation).toBe(10);
    // Reads only checkpoint generation (8) + tail (9, 10) = 3 receipt pairs, not all 10!
    expect(storageWorkMetrics()?.receiptReadsA).toBe(3);
    expect(storageWorkMetrics()?.receiptReadsB).toBe(3);

    // Full audit (and v2.0.1 reader) still verifies every generation 1..10 cleanly.
    const audit = verifyFullHistory(v2);
    expect(audit.head.generation).toBe(10);
    expect(audit.checkedCount).toBe(10);
});

it('repairs single corrupt checkpoint only after verifying the entire tail, and fails closed on dual corruption or forgery', async () => {
    const v2 = join(tempRoot(), 'telemetry-v2');
    const head = await seedGenerations(v2, 10);
    await retireGenerations(v2, head, fence, 1000, { checkpointStride: 4, checkpointTailKeep: 2, compactReceipts: false });
    await retireGenerations(v2, head, fence, 70_000, { checkpointStride: 4, checkpointTailKeep: 2, compactReceipts: false });

    const cpA = join(v2, 'checkpoint-a.json');
    const cpB = join(v2, 'checkpoint-b.json');
    const originalA = fs.readFileSync(cpA, 'utf8');

    // Damage tail generation 9 + checkpoint-a: repairGeneration MUST NOT repair checkpoint-a!
    fs.writeFileSync(cpA, 'corrupt');
    const r9a = join(v2, 'receipts-a', '9.json');
    const r9b = join(v2, 'receipts-b', '9.json');
    const orig9a = fs.readFileSync(r9a, 'utf8');
    fs.writeFileSync(r9a, 'broken');
    fs.writeFileSync(r9b, 'broken');
    await expect(repairGeneration(v2, head, fence)).rejects.toThrow('ESTORAGEUNAVAILABLE');
    expect(fs.readFileSync(cpA, 'utf8')).toBe('corrupt');

    // Restore tail 9; now repairGeneration fixes checkpoint-a from checkpoint-b.
    fs.writeFileSync(r9a, orig9a);
    fs.writeFileSync(r9b, orig9a);
    await repairGeneration(v2, head, fence);
    expect(fs.readFileSync(cpA, 'utf8')).toBe(originalA);

    // Forged prefixHash fails closed.
    const forged = JSON.parse(originalA);
    forged.prefixHash = digest('forged');
    fs.writeFileSync(cpA, JSON.stringify(forged));
    fs.writeFileSync(cpB, JSON.stringify(forged));
    expect(() => loadGeneration(v2)).toThrow('ESTORAGEUNAVAILABLE');

    // Dual corruption fails closed.
    fs.writeFileSync(cpA, 'bad');
    fs.writeFileSync(cpB, 'bad');
    expect(() => loadGeneration(v2)).toThrow('ESTORAGEUNAVAILABLE');
});

it('handles interrupted checkpoint advancement (a=8 vs b=4) by verifying from smaller generation and re-aligning', async () => {
    const v2 = join(tempRoot(), 'telemetry-v2');
    let head = await seedGenerations(v2, 6);
    await retireGenerations(v2, head, fence, 1000, { checkpointStride: 3, checkpointTailKeep: 2, compactReceipts: false });
    await retireGenerations(v2, head, fence, 70_000, { checkpointStride: 3, checkpointTailKeep: 2, compactReceipts: false });
    const cpB = join(v2, 'checkpoint-b.json');
    const cpAt4 = fs.readFileSync(cpB, 'utf8');
    expect(JSON.parse(cpAt4).generation).toBe(4);

    for (let i = 7; i <= 10; i++) {
        head = await commitGeneration(v2, head, {
            control: { step: i }, shards: { a: { v: i }, b: { keep: true } }, rollback: {},
        }, digest('s'), {}, fence, () => {});
    }
    await retireGenerations(v2, head, fence, 80_000, { checkpointStride: 3, checkpointTailKeep: 2, compactReceipts: false });
    await retireGenerations(v2, head, fence, 150_000, { checkpointStride: 3, checkpointTailKeep: 2, compactReceipts: false });
    expect(JSON.parse(fs.readFileSync(join(v2, 'checkpoint-a.json'), 'utf8')).generation).toBe(8);

    // Simulate crash after updating checkpoint-a to 8 while checkpoint-b is still at 4.
    fs.writeFileSync(cpB, cpAt4);
    setStorageWorkMetrics(true);
    const loaded = loadGeneration(v2);
    expect(loaded?.receipt.generation).toBe(10);
    // Must verify from smaller checkpoint (4..10 = 7 pairs), not skip 5..8!
    expect(storageWorkMetrics()?.receiptReadsA).toBe(7);

    await repairGeneration(v2, head, fence);
    // Safe fallback aligns both copies to the verified min generation (4); next retirement advances to 8.
    expect(JSON.parse(fs.readFileSync(join(v2, 'checkpoint-a.json'), 'utf8')).generation).toBe(4);
    expect(JSON.parse(fs.readFileSync(cpB, 'utf8')).generation).toBe(4);
    await retireGenerations(v2, head, fence, 160_000, { checkpointStride: 3, checkpointTailKeep: 2, compactReceipts: false });
    expect(JSON.parse(fs.readFileSync(join(v2, 'checkpoint-a.json'), 'utf8')).generation).toBe(8);
    expect(JSON.parse(fs.readFileSync(cpB, 'utf8')).generation).toBe(8);
});

it('rejects history truncated below checkpoint generation and enforces installation.key HMAC', async () => {
    const dir = tempRoot('acm-hmac-');
    const file = join(dir, 'state-v1.json');
    const state = new DurableState(file);
    try {
        for (let i = 1; i <= 8; i++) {
            await state.updateGlobalWithReceipt('pollingInterval', i + 2);
            expect((await state.flush()).committed).toBe(true);
        }
        const v2 = state.getV2RootDir();
        const head = loadGeneration(v2)!;
        await retireGenerations(v2, head, fence, Date.now(), { checkpointStride: 4, checkpointTailKeep: 2 });
        await retireGenerations(v2, head, fence, Date.now() + 120_000, { checkpointStride: 4, checkpointTailKeep: 2 });
        const cpA = join(v2, 'checkpoint-a.json');
        const cpB = join(v2, 'checkpoint-b.json');
        expect(JSON.parse(fs.readFileSync(cpA, 'utf8')).installationKeyDigest).toMatch(/^[0-9a-f]{64}$/);

        // Forging HMAC (even with recomputed seal) must be rejected.
        const tampered = JSON.parse(fs.readFileSync(cpA, 'utf8'));
        tampered.hmac = digest('wrong-hmac');
        fs.writeFileSync(cpA, JSON.stringify(tampered));
        fs.writeFileSync(cpB, JSON.stringify(tampered));
        expect(() => loadGeneration(v2)).toThrow('ESTORAGEUNAVAILABLE');

        // Truncating receipts below checkpoint generation must fail closed.
        await state.flush();
        const dirTrunc = tempRoot('acm-trunc-');
        const v2Trunc = join(dirTrunc, 'telemetry-v2');
        const hTrunc = await seedGenerations(v2Trunc, 8);
        await retireGenerations(v2Trunc, hTrunc, fence, 1000, { checkpointStride: 4, checkpointTailKeep: 2 });
        await retireGenerations(v2Trunc, hTrunc, fence, 70_000, { checkpointStride: 4, checkpointTailKeep: 2 });
        for (const stream of ['receipts-a', 'receipts-b'] as const) {
            fs.unlinkSync(join(v2Trunc, stream, '7.json'));
            fs.unlinkSync(join(v2Trunc, stream, '8.json'));
        }
        expect(() => loadGeneration(v2Trunc)).toThrow('ESTORAGEUNAVAILABLE');
    } finally {
        state.dispose();
    }
});

it('reuses cached shards inside storage-worker and sends only changed shards over IPC', async () => {
    const dir = tempRoot('acm-worker-cache-');
    const worker = join(dir, 'storage-worker.js');
    buildSync({ entryPoints: ['src/storage-worker.ts'], bundle: true, outfile: worker, platform: 'node' });
    const file = join(dir, 'state-v1.json');
    const local = await DurableState.openBackground(worker, file);
    try {
        await local.updateGlobalWithReceipt('languagePreference', 'uk');
        expect((await local.flush()).committed).toBe(true);
        await local.updateGlobalWithReceipt('pollingInterval', 12);
        expect((await local.flush()).committed).toBe(true);

        // Trigger background read after peer write and confirm unchanged shards & data survive.
        const peer = new DurableState(file);
        try {
            await peer.updateGlobalWithReceipt('customFxRate', 42.1);
            expect((await peer.flush()).committed).toBe(true);
        } finally { peer.dispose(); }

        await local.refreshInBackground();
        expect(local.globalBucket().get('languagePreference', '')).toBe('uk');
        expect(local.globalBucket().get('pollingInterval', 5)).toBe(12);
        expect(local.globalBucket().get('customFxRate', null)).toBe(42.1);
    } finally {
        await local.disposeAsync();
    }

    // Verify warm workerGenerationCache directly produces shardReuses > 0 and compact diffs.
    enableWorkerGenerationCache();
    setStorageWorkMetrics(true);
    try {
        const r1 = await performStorageWork({ kind: 'read', fp: file, gn: 0, ic: false, accounts: [] });
        if ('generationPatch' in r1 && r1.generationPatch) {
            const known = { checksum: r1.generationPatch.receipt.checksum, shardDigests: r1.generationPatch.manifest.shardDigests };
            const r2 = await performStorageWork({ kind: 'read', fp: file, gn: 0, ic: false, accounts: [], knownGeneration: known });
            expect(storageWorkMetrics()?.shardReuses).toBeGreaterThan(0);
            if ('generationPatch' in r2 && r2.generationPatch) {
                expect(Object.keys(r2.generationPatch.changedShards)).toHaveLength(0);
            }
        }
    } finally {
        clearWorkerGenerationCache();
        setStorageWorkMetrics(false);
    }
}, 20000);
