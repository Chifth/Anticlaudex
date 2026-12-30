// Node 22.23+ or 24.22+. Usage: node scripts/bench-history.mjs 100,1000,20000,50000 10 1024,1048576
// Only exercises the underlying storage boundary. A warm load still validates both replicas.
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
    buildOverlay, canonical, commitGeneration, digest, loadGeneration, repairGeneration,
    retireGenerations, setStorageWorkMetrics, storageWorkMetrics,
} from '../src/core/sharded-json-store.ts';

function numbers(spec, min, max) {
    const parsed = spec.split(',').map(Number);
    assert(parsed.every(n => Number.isSafeInteger(n) && n >= min && n <= max));
    return parsed;
}

const counts = numbers(process.argv[2] ?? '100,1000', 2, 50000);
const [repetitions] = numbers(process.argv[3] ?? '10', 1, 100);
const sizes = numbers(process.argv[4] ?? '1024', 1, 16777216);
const fence = async () => {};
const source = digest('synthetic');
const streams = ['receipts-a', 'receipts-b'];

// Construct the same receipt chain in linear time as if old roots had been collected.
// The two live checkpoints share one payload and are fully verified by the real loader.
function populate(root, count, size) {
    for (const stream of streams) { fs.mkdirSync(join(root, stream)); }
    const payload = JSON.stringify({ rawId: 'gm-accounting', value: { padding: 'x'.repeat(size) } });
    fs.writeFileSync(join(root, 'gm-accounting.g1.json'), payload);
    const shardDigests = { 'gm-accounting': digest(payload) };
    const image = digest(canonical(shardDigests));
    let predecessor = '';
    for (let generation = 1; generation <= count; generation++) {
        const manifest = JSON.stringify({
            schemaVersion: 2, generationId: generation, committedAtMs: generation, sourceDigest: source,
            rollbackDigest: '', installationKeyDigest: '',
            overlay: buildOverlay(generation, source, 0, {}, {}, null, 0, generation),
            control: { generation }, totals: {}, shardPaths: { 'gm-accounting': 'gm-accounting.g1.json' },
            shardDigests, retainedManifestRoots: generation > 1 ? [generation - 1] : [],
        });
        const primary = digest(manifest);
        const checksum = digest(JSON.stringify([generation, predecessor, primary, image]));
        const receipt = JSON.stringify({ generation, predecessor, primary, image, checksum });
        for (const stream of streams) { fs.writeFileSync(join(root, stream, generation + '.json'), receipt); }
        if (generation >= count - 1) {
            fs.writeFileSync(join(root, 'manifest.g' + generation + '.json'), manifest);
            fs.writeFileSync(join(root, generation === count ? 'manifest.json' : 'manifest.prev.json'), manifest);
        }
        predecessor = checksum;
    }
    const journal = { times: {}, collected: Array.from({ length: count - 2 }, (_, index) => index + 1) };
    fs.writeFileSync(join(root, 'gc-retirements.json'), JSON.stringify({ ...journal, checksum: digest(canonical(journal)) }));
}

async function run(root, count, size, withCheckpoint = false, withCompact = false) {
    populate(root, count, size);
    const samples = new Map();
    async function measure(phase, operation, enabled = true) {
        setStorageWorkMetrics(enabled);
        const start = performance.now();
        const result = await operation();
        const ms = performance.now() - start;
        const work = storageWorkMetrics();
        const rows = samples.get(phase) ?? [];
        rows.push({ ms, work });
        samples.set(phase, rows);
        return result;
    }
    let head = await measure('firstLoad', () => loadGeneration(root));
    assert.equal(head.receipt.generation, count);
    if (withCheckpoint || withCompact) {
        const retireOpts = { compactReceipts: withCompact, maxReceiptUnlinksPerRun: Infinity };
        await retireGenerations(root, head, fence, 1000, retireOpts);
        await retireGenerations(root, head, fence, 70_000, retireOpts);
        samples.clear();
        head = await measure(withCompact ? 'firstLoadCompacted' : 'firstLoadCheckpointed', () => loadGeneration(root));
    }
    for (let i = 0; i < repetitions; i++) {
        head = await measure('cachedLoad', () => loadGeneration(root, count, head));
        await measure('repair', () => repairGeneration(root, head, fence));
        // Pair one measured and one uninstrumented commit, alternating their order.
        for (const enabled of i % 2 ? [false, true] : [true, false]) {
            const generation = head.receipt.generation + 1;
            head = await measure(enabled ? 'commit' : 'commitUninstrumented', () => commitGeneration(
                root, head, { control: { generation }, shards: head.shards, rollback: {} }, source, {}, fence,
                (control, shards) => {
                    assert.equal(control.generation, generation);
                    assert.equal(shards['gm-accounting'].padding.length, size);
                },
            ), enabled);
        }
        await measure('retirement', () => retireGenerations(root, head, fence, Date.now(), { compactReceipts: withCompact }));
    }
    for (const [phase, rows] of samples) {
        const times = rows.map(row => row.ms).sort((a, b) => a - b);
        const pct = p => Number(times[Math.ceil(p * times.length) - 1].toFixed(2));
        const receiptFiles = withCompact
            ? fs.readdirSync(join(root, 'receipts-a')).length + fs.readdirSync(join(root, 'receipts-b')).length
            : undefined;
        console.log(JSON.stringify({ node: process.version, count, size, checkpointed: withCheckpoint, compacted: withCompact, phase, n: rows.length,
            p50: pct(.5), p95: pct(.95), max: pct(1), receiptFiles, firstWork: rows[0].work }));
    }
}

const useCompact = process.argv.includes('--compact');
const useCheckpoint = process.argv.includes('--checkpoint') || useCompact;
for (const count of counts) {
    for (const size of sizes) {
        const root = fs.mkdtempSync(join(tmpdir(), 'acm-history-bench-'));
        try { await run(root, count, size, useCheckpoint, useCompact); }
        finally {
            setStorageWorkMetrics(false);
            fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
        }
    }
}
