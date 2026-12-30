import { buildSync } from 'esbuild';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { commitGeneration, digest, loadGeneration, retireGenerations } from '../src/core/sharded-json-store';
import { DurableState } from '../src/durable-state';

const root = mkdtempSync(join(tmpdir(), 'acm-background-'));
const worker = join(root, 'storage-worker.js');
beforeAll(() => {
    buildSync({ entryPoints: ['src/storage-worker.ts'], bundle: true, outfile: worker, platform: 'node' });
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

it('opens in a real worker, coalesces reloads and retains concurrent local edits', async () => {
    const file = join(root, 'state-v1.json');
    const local = await DurableState.openBackground(worker, file);
    const peer = new DurableState(file);
    try {
        const ack = peer.updateGlobalWithReceipt('languagePreference', 'uk');
        expect((await peer.flush()).committed).toBe(true);
        await ack;
        const reads = Array.from({ length: 100 }, () => local.refreshInBackground());
        const write = local.updateGlobalWithReceipt('cdpOverlayHighContrast', true);
        await Promise.all(reads);
        expect((await local.flush()).committed).toBe(true);
        await write;
        const reopened = new DurableState(file);
        try {
            expect(reopened.globalBucket().get('languagePreference', '')).toBe('uk');
            expect(reopened.globalBucket().get('cdpOverlayHighContrast', false)).toBe(true);
        } finally { reopened.dispose(); }
    } finally { local.dispose(); peer.dispose(); }
}, 30000);

it('rejects missing worker without writing a fallback state', async () => {
    await expect(DurableState.openBackground(join(root, 'missing.js'), join(root, 'missing-data.json'))).rejects.toThrow();
});

it('keeps the host event loop responsive during a 3s worker read delay', async () => {
    const dir = mkdtempSync(join(root, 'slow-'));
    const file = join(dir, 'state-v1.json');
    const seed = new DurableState(file);
    await seed.updateGlobalWithReceipt('languagePreference', 'en');
    await seed.flush();
    seed.dispose();

    const slowWorker = join(dir, 'slow-worker.cjs');
    writeFileSync(slowWorker, `
        const { parentPort } = require('node:worker_threads');
        const realPath = ${JSON.stringify(worker)};
        // Intercept initial load immediately, then pause 3s on second read.
        let reads = 0;
        const { Worker } = require('node:worker_threads');
        const inner = new Worker(realPath);
        parentPort.on('message', req => {
            if (req.kind === 'read' && ++reads === 2) {
                setTimeout(() => inner.postMessage(req), 3000);
            } else {
                inner.postMessage(req);
            }
        });
        inner.on('message', msg => parentPort.postMessage(msg));
    `);

    const local = await DurableState.openBackground(slowWorker, file);
    const peer = new DurableState(file);
    const lag = monitorEventLoopDelay({ resolution: 10 });
    lag.enable();
    try {
        await peer.updateGlobalWithReceipt('languagePreference', 'uk');
        await peer.flush();
        const refreshPromise = local.refreshInBackground();
        // Exercise event loop ticks while worker sleeps for 3 seconds.
        for (let i = 0; i < 15; i++) {
            await new Promise(resolve => setTimeout(resolve, 20));
        }
        await refreshPromise;
        expect(local.globalBucket().get('languagePreference', '')).toBe('uk');
        expect(lag.percentile(99) / 1e6).toBeLessThan(100);
        expect(lag.max / 1e6).toBeLessThan(200);
    } finally {
        lag.disable();
        await local.disposeAsync();
        peer.dispose();
    }
}, 20000);

it('retains last verified snapshot with stale marker on worker crash and recovers on next refresh', async () => {
    const dir = mkdtempSync(join(root, 'crash-read-'));
    const file = join(dir, 'state-v1.json');
    const seed = new DurableState(file);
    await seed.updateGlobalWithReceipt('languagePreference', 'en');
    await seed.flush();
    seed.dispose();

    const marker = join(dir, 'crash-once.flag');
    writeFileSync(marker, '1');
    const flakyWorker = join(dir, 'flaky-worker.cjs');
    writeFileSync(flakyWorker, `
        const fs = require('node:fs');
        const { parentPort, Worker } = require('node:worker_threads');
        const inner = new Worker(${JSON.stringify(worker)});
        parentPort.on('message', req => {
            if (req.kind === 'read' && fs.existsSync(${JSON.stringify(marker)})) {
                fs.unlinkSync(${JSON.stringify(marker)});
                process.exit(1);
            }
            inner.postMessage(req);
        });
        inner.on('message', msg => parentPort.postMessage(msg));
    `);

    // First open consumes marker and crashes; reopen cleanly, then crash during refresh.
    await expect(DurableState.openBackground(flakyWorker, file)).rejects.toThrow();
    const local = await DurableState.openBackground(flakyWorker, file);
    const peer = new DurableState(file);
    try {
        expect(local.isSnapshotStale()).toBe(false);
        await peer.updateGlobalWithReceipt('languagePreference', 'uk');
        await peer.flush();
        writeFileSync(marker, '1');
        await expect(local.refreshInBackground()).rejects.toThrow();
        expect(local.isSnapshotStale()).toBe(true);
        expect(local.globalBucket().get('languagePreference', '')).toBe('en');

        await local.refreshInBackground();
        expect(local.isSnapshotStale()).toBe(false);
        expect(local.globalBucket().get('languagePreference', '')).toBe('uk');
    } finally {
        await local.disposeAsync();
        peer.dispose();
    }
}, 20000);

it('recovers without duplicating writes when worker exits between publish and reply', async () => {
    const dir = mkdtempSync(join(root, 'crash-after-publish-'));
    const file = join(dir, 'state-v1.json');
    const seed = new DurableState(file);
    await seed.updateGlobalWithReceipt('languagePreference', 'en');
    await seed.flush();
    seed.dispose();

    const dropReplyOnce = join(dir, 'drop-reply.flag');
    writeFileSync(dropReplyOnce, '1');
    const wrapper = join(dir, 'drop-reply-worker.cjs');
    writeFileSync(wrapper, `
        const fs = require('node:fs');
        const { parentPort, Worker } = require('node:worker_threads');
        const inner = new Worker(${JSON.stringify(worker)});
        let pendingWrite = false;
        parentPort.on('message', req => {
            pendingWrite = req.kind === 'write';
            inner.postMessage(req);
        });
        inner.on('message', msg => {
            if (pendingWrite && fs.existsSync(${JSON.stringify(dropReplyOnce)})) {
                fs.unlinkSync(${JSON.stringify(dropReplyOnce)});
                // Worker already wrote control-published.json; die before replying.
                process.exit(1);
            }
            parentPort.postMessage(msg);
        });
    `);

    const local = await DurableState.openBackground(wrapper, file);
    try {
        const writePromise = local.updateGlobalWithReceipt('customFxRate', 41.5);
        const firstReceipt = await local.flush();
        expect(firstReceipt.committed).toBe(false);
        expect(firstReceipt.status).toBe('failed');
        await local.refreshInBackground();
        const secondReceipt = await local.flush();
        expect(secondReceipt.committed).toBe(true);
        await writePromise;

        const reopened = new DurableState(file);
        try {
            expect(reopened.globalBucket().get('customFxRate', null)).toBe(41.5);
            expect(reopened.historyPublication.generation).toBe(2);
        } finally { reopened.dispose(); }
    } finally {
        await local.disposeAsync();
    }
}, 20000);

it('bounds retireGenerations per run while preserving shards needed by deferred manifests', async () => {
    const dir = mkdtempSync(join(root, 'retire-batch-'));
    const v2 = join(dir, 'telemetry-v2');
    mkdirSync(v2, { recursive: true });
    const fence = async () => {};
    let head = await commitGeneration(dir ? v2 : v2, null, {
        control: {}, shards: { a: { v: 1 } }, rollback: {},
    }, digest('s'), {}, fence, () => {});
    for (let i = 2; i <= 5; i++) {
        head = await commitGeneration(v2, head, {
            control: { step: i }, shards: { a: { v: i <= 3 ? 1 : i } }, rollback: {},
        }, digest('s'), {}, fence, () => {});
    }
    // Generation 1, 2, 3 expire when now is far in the future; first call records timestamps.
    const first = await retireGenerations(v2, head, fence, Date.now(), { maxExpiredPerRun: 1 });
    expect(first).toEqual({ hasMore: false });
    const afterFirst = await retireGenerations(v2, head, fence, Date.now() + 120_000, { maxExpiredPerRun: 1 });
    expect(afterFirst).toEqual({ hasMore: true });
    // Shared shard a.g1.json is still referenced by deferred manifest g3!
    expect(existsSync(join(v2, 'records', 'a.g1.json')) || existsSync(join(v2, head.manifest.shardPaths['a']))).toBe(true);
    // Load generation 3 indirectly: g1.json must NOT be deleted before g3 retires.
    const m3 = JSON.parse(readFileSync(join(v2, 'manifest.g3.json'), 'utf8'));
    expect(existsSync(join(v2, m3.shardPaths['a']))).toBe(true);
    const second = await retireGenerations(v2, head, fence, Date.now() + 120_000, { maxExpiredPerRun: 1 });
    expect(second).toEqual({ hasMore: true });
    const third = await retireGenerations(v2, head, fence, Date.now() + 120_000, { maxExpiredPerRun: 10 });
    expect(third).toEqual({ hasMore: false });
    expect(loadGeneration(v2)?.receipt.generation).toBe(5);
});

it('terminates a hung worker cleanly on disposeAsync timeout', async () => {
    const dir = mkdtempSync(join(root, 'hung-dispose-'));
    const file = join(dir, 'state-v1.json');
    const seed = new DurableState(file);
    await seed.updateGlobalWithReceipt('languagePreference', 'en');
    await seed.flush();
    seed.dispose();

    const hungWorker = join(dir, 'hung-worker.cjs');
    writeFileSync(hungWorker, `
        const { parentPort, Worker } = require('node:worker_threads');
        const inner = new Worker(${JSON.stringify(worker)});
        parentPort.on('message', req => {
            if (req.kind === 'write') return; // intentionally hang forever
            inner.postMessage(req);
        });
        inner.on('message', msg => parentPort.postMessage(msg));
    `);

    const local = await DurableState.openBackground(hungWorker, file);
    void local.updateGlobalWithReceipt('languagePreference', 'uk');
    const flushPromise = local.flush();
    const start = Date.now();
    await local.disposeAsync(150);
    expect(Date.now() - start).toBeLessThan(1500);
    const receipt = await flushPromise;
    expect(receipt.committed).toBe(false);
});

it('rejects out-of-order worker read responses and surfaces commit status transitions in worker mode', async () => {
    const dir = mkdtempSync(join(root, 'stale-rev-'));
    const file = join(dir, 'state-v1.json');
    const seed = new DurableState(file);
    await seed.updateGlobalWithReceipt('languagePreference', 'en');
    await seed.flush();
    await seed.updateGlobalWithReceipt('languagePreference', 'uk');
    await seed.flush();
    seed.dispose();

    const staleWorker = join(dir, 'stale-rev-worker.cjs');
    writeFileSync(staleWorker, `
        const { parentPort, Worker } = require('node:worker_threads');
        const inner = new Worker(${JSON.stringify(worker)});
        let reads = 0;
        parentPort.on('message', req => {
            if (req.kind === 'read') reads++;
            inner.postMessage(req);
        });
        inner.on('message', msg => {
            if (reads === 2 && msg.value?.state) {
                // Forge an older generation than local s.gn (2 -> 1).
                msg.value.state.gn = 1;
            }
            parentPort.postMessage(msg);
        });
    `);

    const local = await DurableState.openBackground(staleWorker, file);
    const peer = new DurableState(file);
    try {
        await peer.updateGlobalWithReceipt('languagePreference', 'de');
        await peer.flush();
        await local.refreshInBackground();
        // Out-of-order response with gn=1 < s.gn=2 must be discarded cleanly.
        expect(local.globalBucket().get('languagePreference', '')).toBe('uk');

        const pendingPromise = local.updateGlobalWithReceipt('customFxRate', 39.5);
        expect(['pending', 'committed']).toContain(local.getCommitStatus().status);
        const waited = await local.waitForCommit();
        expect(waited.committed).toBe(true);
        expect(waited.status).toBe('committed');
        await pendingPromise;
    } finally {
        await local.disposeAsync();
        peer.dispose();
    }
}, 20000);

it('preserves distinct and appSettings updates across concurrent worker and peer writers', async () => {
    const dir = mkdtempSync(join(root, 'two-proc-'));
    const file = join(dir, 'state-v1.json');
    const local = await DurableState.openBackground(worker, file);
    const peer = new DurableState(file);
    try {
        const localWrites = [
            local.patchAppSettingsWithReceipt({ showModelInternalId: true }),
            local.updateGlobalWithReceipt('cdpOverlayHighContrast', true),
        ];
        const peerWrites = [
            peer.patchAppSettingsWithReceipt({ pollingInterval: 9 }),
            peer.updateGlobalWithReceipt('languagePreference', 'uk'),
        ];
        await Promise.all([...localWrites, ...peerWrites]);
        expect((await local.flush()).committed).toBe(true);
        expect((await peer.flush()).committed).toBe(true);

        const reopened = new DurableState(file);
        try {
            expect(reopened.getAppSettings().showModelInternalId).toBe(true);
            expect(reopened.getAppSettings().pollingInterval).toBe(9);
            expect(reopened.globalBucket().get('cdpOverlayHighContrast', false)).toBe(true);
            expect(reopened.globalBucket().get('languagePreference', '')).toBe('uk');
        } finally { reopened.dispose(); }
    } finally {
        await local.disposeAsync();
        peer.dispose();
    }
}, 25000);
