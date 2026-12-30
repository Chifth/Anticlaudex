import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { afterEach, expect, it } from 'vitest';
import {
    commitGeneration,
    digest,
    loadGeneration,
    readCheckpointForTesting,
    rehydrateReceipts,
    repairGeneration,
    retireGenerations,
    setStorageWorkMetrics,
    storageWorkMetrics,
    verifyFullHistory,
} from '../src/core/sharded-json-store';
import { DurableState } from '../src/durable-state';

const roots: string[] = [];
const fence = async () => {};

function tempRoot(prefix = 'acm-compact-') {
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

async function seedChain(v2: string, count: number) {
    fs.mkdirSync(v2, { recursive: true });
    let head = await commitGeneration(v2, null, {
        control: { step: 1 }, shards: { a: { v: 1 } }, rollback: {},
    }, digest('s'), {}, fence, () => {});
    for (let i = 2; i <= count; i++) {
        head = await commitGeneration(v2, head, {
            control: { step: i }, shards: { a: { v: i } }, rollback: {},
        }, digest('s'), {}, fence, () => {});
    }
    return head;
}

it('archives old receipts into ndjson.gz segments, writes gc-retirements v2, and bounds receipt files', async () => {
    const v2 = join(tempRoot(), 'telemetry-v2');
    const head = await seedChain(v2, 160);

    await retireGenerations(v2, head, fence, 1000, {
        checkpointStride: 32, checkpointTailKeep: 16, compactReceipts: true, maxReceiptUnlinksPerRun: 50,
    });
    // Second call after 60s grace creates checkpoints + archives 1..144 and deletes first 50 pairs
    const step1 = await retireGenerations(v2, head, fence, 70_000, {
        checkpointStride: 32, checkpointTailKeep: 16, compactReceipts: true, maxReceiptUnlinksPerRun: 50,
    });
    expect(step1.hasMore).toBe(true);
    // Store remains 100% readable mid-unlink!
    expect(loadGeneration(v2)?.receipt.generation).toBe(160);

    // Subsequent calls drain remaining old raw receipt pairs
    for (let i = 0; i < 10; i++) {
        const res = await retireGenerations(v2, head, fence, 75_000 + i * 1000, {
            checkpointStride: 32, checkpointTailKeep: 16, compactReceipts: true, maxReceiptUnlinksPerRun: 50,
        });
        if (!res.hasMore) break;
    }

    const cp = readCheckpointForTesting(v2);
    expect(cp?.checkpointVersion).toBe(2);
    expect(cp?.receiptsCompactedThrough).toBeGreaterThanOrEqual(144);
    expect(fs.existsSync(join(v2, 'receipts-archive', 'index.json'))).toBe(true);

    const aCount = fs.readdirSync(join(v2, 'receipts-a')).length;
    const bCount = fs.readdirSync(join(v2, 'receipts-b')).length;
    expect(aCount).toBeLessThanOrEqual(32 + 16);
    expect(bCount).toBe(aCount);

    const gc = JSON.parse(fs.readFileSync(join(v2, 'gc-retirements.json'), 'utf8'));
    expect(gc.version).toBe(2);
    expect(Array.isArray(gc.collectedRanges)).toBe(true);
    expect(gc.collected).toBeUndefined();

    setStorageWorkMetrics(true);
    const loaded = loadGeneration(v2)!;
    expect(loaded.receipt.generation).toBe(160);
    expect(storageWorkMetrics()?.receiptReadsA).toBeLessThanOrEqual(32 + 16);

    // Committing and repairing after raw prefix deletion works cleanly
    await repairGeneration(v2, loaded, fence);
    const next = await commitGeneration(v2, loaded, {
        control: { step: 161 }, shards: { a: { v: 161 } }, rollback: {},
    }, digest('s'), {}, fence, () => {});
    expect(next.receipt.generation).toBe(161);

    // Full streaming audit verifies archive segments + tail
    const audit = verifyFullHistory(v2);
    expect(audit.head.generation).toBe(161);
    expect(audit.checkedCount).toBe(161);
    expect(audit.archivedCount).toBe(cp!.receiptsCompactedThrough);
}, 90000);

it('detects corruption in any archived segment or boundary via verifyFullHistory', async () => {
    const v2 = join(tempRoot(), 'telemetry-v2');
    const head = await seedChain(v2, 80);
    await retireGenerations(v2, head, fence, 1000, { checkpointStride: 32, checkpointTailKeep: 16, compactReceipts: true });
    await retireGenerations(v2, head, fence, 70_000, {
        checkpointStride: 32, checkpointTailKeep: 16, compactReceipts: true, maxReceiptUnlinksPerRun: Infinity,
    });
    const audit = verifyFullHistory(v2);
    expect(audit.archivedCount).toBeGreaterThan(0);

    // Corrupt first archived segment
    const indexPath = join(v2, 'receipts-archive', 'index.json');
    const index = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
    const segFile = join(v2, index.segments[0].file);
    const orig = fs.readFileSync(segFile);
    fs.writeFileSync(segFile, Buffer.from('corrupt-gzip'));
    expect(() => verifyFullHistory(v2)).toThrow('ESTORAGEUNAVAILABLE');
    fs.writeFileSync(segFile, orig);
    expect(verifyFullHistory(v2).checkedCount).toBe(80);

    // Corrupt tail receipt just after C
    const c = audit.archivedCount;
    const tailFile = join(v2, 'receipts-a', `${c + 1}.json`);
    const tailOrig = fs.readFileSync(tailFile, 'utf8');
    fs.writeFileSync(tailFile, 'broken');
    fs.writeFileSync(join(v2, 'receipts-b', `${c + 1}.json`), 'broken');
    expect(() => verifyFullHistory(v2)).toThrow('ESTORAGEUNAVAILABLE');
    fs.writeFileSync(tailFile, tailOrig);
    fs.writeFileSync(join(v2, 'receipts-b', `${c + 1}.json`), tailOrig);
    expect(verifyFullHistory(v2).checkedCount).toBe(80);
}, 60000);

it('rehydrates compacted store back to 100% v2.0.1-compatible raw receipts and gc-retirements v1', async () => {
    const dir = tempRoot('acm-rehydrate-');
    const file = join(dir, 'state-v1.json');
    const ds = new DurableState(file);
    let v2 = '';
    try {
        for (let i = 1; i <= 48; i++) {
            await ds.updateGlobalWithReceipt('pollingInterval', i + 1);
            expect((await ds.flush()).committed).toBe(true);
        }
        v2 = ds.getV2RootDir();
        const head = loadGeneration(v2)!;
        await retireGenerations(v2, head, fence, Date.now(), {
            checkpointStride: 16, checkpointTailKeep: 8, compactReceipts: true,
        });
        await retireGenerations(v2, head, fence, Date.now() + 120_000, {
            checkpointStride: 16, checkpointTailKeep: 8, compactReceipts: true, maxReceiptUnlinksPerRun: Infinity,
        });
        expect(fs.existsSync(join(v2, 'receipts-a', '1.json'))).toBe(false);
    } finally {
        ds.dispose();
    }

    // Run CLI rollback script scripts/rehydrate-receipts.mjs
    execFileSync(process.execPath, ['scripts/rehydrate-receipts.mjs', '--root', v2], { encoding: 'utf8' });

    expect(fs.existsSync(join(v2, 'receipts-a', '1.json'))).toBe(true);
    expect(fs.existsSync(join(v2, 'receipts-b', '48.json'))).toBe(true);
    expect(fs.existsSync(join(v2, 'checkpoint-a.json'))).toBe(false);
    expect(fs.existsSync(join(v2, 'checkpoint-b.json'))).toBe(false);
    expect(fs.existsSync(join(v2, 'receipts-archive'))).toBe(false);
    const gcV1 = JSON.parse(fs.readFileSync(join(v2, 'gc-retirements.json'), 'utf8'));
    expect(Array.isArray(gcV1.collected)).toBe(true);
    expect(gcV1.version).toBeUndefined();

    // Reopen via DurableState without checkpoints
    const reopened = new DurableState(file);
    try {
        expect(reopened.globalBucket().get('pollingInterval', 5)).toBe(49);
        expect(reopened.historyPublication.generation).toBe(48);
        expect(verifyFullHistory(v2).checkedCount).toBe(48);
    } finally {
        reopened.dispose();
    }
}, 60000);
