import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { commitGeneration, digest, loadGeneration, repairGeneration, retireGenerations, setStorageWorkMetrics, storageWorkMetrics, type Generation } from '../src/core/sharded-json-store';
import { DurableState } from '../src/durable-state';

vi.mock('node:fs', async importOriginal => {
    const io = await importOriginal<typeof import('node:fs')>();
    return { ...io, readFileSync: vi.fn(io.readFileSync) };
});

const fence = async () => {};
let root: string;
let head: Generation;
const replica = (stream: 'a' | 'b', generation: number) => join(root, 'receipts-' + stream, generation + '.json');

beforeEach(async () => {
    root = fs.mkdtempSync(join(tmpdir(), 'acm-history-'));
    let previous: Generation | null = null;
    for (let n = 1; n <= 3; n++) {
        previous = await commitGeneration(root, previous, { control: { n }, shards: {}, rollback: {} },
            digest('fixture'), {}, fence, () => {});
    }
    head = loadGeneration(root)!;
});

afterEach(() => {
    vi.clearAllMocks();
    fs.rmSync(root, { recursive: true, force: true });
});

it('checks each healthy replica once during repair and heals either side of an older decision', async () => {
    const reads = vi.mocked(fs.readFileSync).mockClear();
    await repairGeneration(root, head, fence);
    for (const stream of ['a', 'b'] as const) {
        for (let n = 1; n <= 3; n++) {
            expect(reads.mock.calls.filter(([path]) => path === replica(stream, n))).toHaveLength(1);
        }
    }
    const first = fs.readFileSync(replica('b', 1));
    const second = fs.readFileSync(replica('a', 2));
    fs.writeFileSync(replica('a', 1), 'damaged');
    fs.unlinkSync(replica('b', 2));
    await repairGeneration(root, head, fence);
    expect(fs.readFileSync(replica('a', 1))).toEqual(first);
    expect(fs.readFileSync(replica('b', 2))).toEqual(second);
    expect(loadGeneration(root)?.receipt).toEqual(head.receipt);
});

it('does not repair earlier copies until the entire chain has been validated', async () => {
    fs.unlinkSync(replica('a', 1));
    const broken = { ...head.receipt, predecessor: digest('wrong predecessor') };
    broken.checksum = digest(JSON.stringify([broken.generation, broken.predecessor, broken.primary, broken.image]));
    for (const stream of ['a', 'b'] as const) { fs.writeFileSync(replica(stream, 3), JSON.stringify(broken)); }
    await expect(repairGeneration(root, head, fence)).rejects.toThrow('ESTORAGEUNAVAILABLE');
    expect(fs.existsSync(replica('a', 1))).toBe(false);
});

it('retirement checks every healthy receipt once and rejects an alternate head', async () => {
    const reads = vi.mocked(fs.readFileSync).mockClear();
    await retireGenerations(root, head, fence);
    for (const stream of ['a', 'b'] as const) {
        for (let n = 1; n <= 3; n++) {
            expect(reads.mock.calls.filter(([file]) => file === replica(stream, n))).toHaveLength(1);
        }
    }
    const other = { ...head, receipt: { ...head.receipt, image: digest('altered') } };
    await expect(retireGenerations(root, other, fence)).rejects.toThrow('ESTORAGEUNAVAILABLE');
});

// Fixture files only. Recheck the full history for each independent operation,
// including older damage that does not bump the head or directory timestamp.
it.each([1, 2, 3])('repairs either replica and rejects dual corruption at generation %i', async generation => {
    for (const stream of ['a', 'b'] as const) {
        const file = replica(stream, generation);
        const bytes = fs.readFileSync(file);
        fs.writeFileSync(file, 'corrupt');
        expect(loadGeneration(root, 3, head)?.receipt).toEqual(head.receipt);
        await repairGeneration(root, head, fence);
        expect(fs.readFileSync(file)).toEqual(bytes);
    }
    for (const stream of ['a', 'b'] as const) { fs.writeFileSync(replica(stream, generation), 'corrupt'); }
    expect(() => loadGeneration(root, 3, head)).toThrow('ESTORAGEUNAVAILABLE');
    await expect(repairGeneration(root, head, fence)).rejects.toThrow('ESTORAGEUNAVAILABLE');
});

it('rejects gaps and divergent valid receipts even with the previous head cached', () => {
    const file = replica('a', 2);
    const entry = JSON.parse(fs.readFileSync(file, 'utf8'));
    entry.primary = digest('alternative');
    entry.checksum = digest(JSON.stringify([entry.generation, entry.predecessor, entry.primary, entry.image]));
    fs.writeFileSync(file, JSON.stringify(entry));
    expect(() => loadGeneration(root, 3, head)).toThrow('ESTORAGEUNAVAILABLE');
    fs.unlinkSync(file);
    fs.unlinkSync(replica('b', 2));
    expect(() => loadGeneration(root, 3, head)).toThrow('ESTORAGEUNAVAILABLE');
});

it('validates the whole receipt chain before repairing a missing immutable manifest', async () => {
    const immutable = join(root, 'manifest.g3.json');
    fs.unlinkSync(immutable);
    for (const stream of ['a', 'b'] as const) { fs.writeFileSync(replica(stream, 2), 'broken'); }
    await expect(repairGeneration(root, head, fence)).rejects.toThrow('ESTORAGEUNAVAILABLE');
    expect(fs.existsSync(immutable)).toBe(false);
});

it('rejects a stale repair if both copies of the final receipt disappeared', async () => {
    for (const stream of ['a', 'b'] as const) { fs.unlinkSync(replica(stream, 3)); }
    await expect(repairGeneration(root, head, fence)).rejects.toThrow('ELOCKLOST');
});

it('counts work only on request and still checks cached shard bytes', async () => {
    expect(storageWorkMetrics()).toBeUndefined();
    const current = await commitGeneration(root, head, {
        control: {}, shards: { 'gm-accounting': { calls: 1 } }, rollback: {},
    }, digest('fixture'), {}, fence, () => {});
    const file = join(root, current.manifest.shardPaths['gm-accounting']);
    setStorageWorkMetrics(true);
    try {
        loadGeneration(root, 4, current);
        const snapshot = storageWorkMetrics();
        expect(snapshot).toMatchObject({
            historyScans: 1, receiptReadsA: 4, receiptReadsB: 4, shardReads: 1, shardReuses: 1,
            shardBytes: fs.statSync(file).size,
        });
        expect(snapshot?.receiptBytes).toBeGreaterThan(0);
        fs.writeFileSync(file, '{}');
        expect(() => loadGeneration(root, 4, current)).toThrow('ESTORAGEUNAVAILABLE');
        expect(storageWorkMetrics()?.historyScans).toBe(2);
        expect(snapshot?.historyScans).toBe(1);
        expect(storageWorkMetrics()?.shardReuses).toBe(1);
    } finally { setStorageWorkMetrics(false); }
    expect(storageWorkMetrics()).toBeUndefined();
});

it('checks only surviving manifest candidates after collection, in generation order', async () => {
    await retireGenerations(root, head, fence, 1);
    await retireGenerations(root, head, fence, 60_002);
    expect(fs.existsSync(join(root, 'manifest.g1.json'))).toBe(false);
    setStorageWorkMetrics(true);
    try {
        const next = await commitGeneration(root, head, { control: {}, shards: {}, rollback: {} },
            digest('fixture'), {}, fence, () => {});
        expect(next.manifest.retainedManifestRoots).toEqual([2, 3]);
        expect(storageWorkMetrics()?.manifestProbes).toBe(2);
    } finally { setStorageWorkMetrics(false); }
});

it('performs zero historyScans on unchanged reloadIfChanged and clean flush', async () => {
    const dir = fs.mkdtempSync(join(tmpdir(), 'acm-zero-scan-'));
    const file = join(dir, 'state-v1.json');
    const state = new DurableState(file);
    try {
        await state.updateGlobalWithReceipt('languagePreference', 'uk');
        expect((await state.flush()).committed).toBe(true);
        setStorageWorkMetrics(true);
        for (let i = 0; i < 10; i++) {
            expect(state.reloadIfChanged()).toBe(false);
            expect((await state.flush()).committed).toBe(true);
        }
        expect(storageWorkMetrics()?.historyScans).toBe(0);
    } finally {
        setStorageWorkMetrics(false);
        state.dispose();
        fs.rmSync(dir, { recursive: true, force: true });
    }
});
