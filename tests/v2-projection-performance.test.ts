import { createHash } from 'node:crypto';
import { performance, PerformanceObserver } from 'node:perf_hooks';
import { expect, it } from 'vitest';
import { canonical } from '../src/core/sharded-json-store';
import { enableProjectionCache, clearProjectionCache, projectionCacheStats, projectV1State, restoreV1Projection } from '../src/core/v2-state-projection';

const key = Buffer.alloc(32, 37);
const hash = (value: unknown) => createHash('sha256').update(canonical(value)).digest('hex');

function fixture(size: number) {
    const conversations = Array.from({ length: size }, (_, id) => ({
        cascadeId: 'chat-' + id, title: 'private title', checkpointSummaries: [],
        calls: Array.from({ length: 20 }, (_, step) => ({
            executionId: 'exec-' + step, stepIndices: [step], model: 'sample',
            inputTokens: step + id, outputTokens: 7, credits: 0.125, accountEmail: 'first@example.invalid',
            promptSnippet: 'private prompt', retryErrors: ['timeout'],
        })),
    }));
    const monitorSnapshotState = { version: 1, snapshots: {}, gmConversations: {
        'chat-0': structuredClone(conversations[0]),
    } };
    const records = Object.fromEntries(['2026-11-30', '2026-12-01'].map(date => [date, { date, cycles: [] }]));
    return {
        version: 1, global: {
            gmTrackerState: { version: 1, summary: { conversations, latestTokenBreakdown: [], contextGrowth: [], modelBreakdown: {} } },
            dailyStoreState: { version: 1, records },
        },
        workspaces: { '/a': { monitorSnapshotState }, '/b|/c': { monitorSnapshotState: structuredClone(monitorSnapshotState) } },
    };
}

function roundTrip(input: ReturnType<typeof fixture>, installationKey = key) {
    const projection = projectV1State(input, installationKey);
    const restored = restoreV1Projection(projection.control, projection.shards, installationKey);
    return { projection, restored };
}

it('preserves pre-optimization projection, rollback and restored bytes across edits', () => {
    const input = fixture(2);
    const original = roundTrip(input);
    enableProjectionCache();
    const first = roundTrip(input);
    expect(first).toStrictEqual(original);
    expect(roundTrip(input)).toStrictEqual(original);
    expect(projectionCacheStats().hits).toBeGreaterThan(0);
    const snapshots = [hash(first)];
    const changed = input.global.gmTrackerState.summary.conversations[0].calls[0];
    changed.inputTokens++;
    changed.accountEmail = 'other@example.invalid';
    snapshots.push(hash(roundTrip(input)));
    input.global.gmTrackerState.summary.conversations.pop();
    delete input.global.dailyStoreState.records['2026-11-30'];
    snapshots.push(hash(roundTrip(input)), hash(roundTrip(input, Buffer.alloc(32, 17))));
    expect(JSON.stringify(first)).not.toMatch(/private (title|prompt)|@example.invalid/);
    expect(snapshots).toEqual([
        '837f7dacddddf0a21646157f1143bab68ed865fc778f3de2234fa9f2e8f20ed0',
        '0912403de3af313626a1278b57d4dd5e9819cc2c50f00371d50a2d50c381e3b1',
        'e999930076c05d29ec216c5ca4201cff3f6711ccfd6600ade0badf85b76eefef',
        '205ab170f7836ffb349ade6c57956ae0bc8e27dc0902ed29bdb5605adb1017ef',
    ]);
});

it('matches uncached ordering and variant payloads across settled and provisional edits', () => {
    const input = fixture(2);
    const [conversation] = input.global.gmTrackerState.summary.conversations;
    const provisional = input.workspaces['/a'].monitorSnapshotState.gmConversations['chat-0'];
    provisional.calls[0].stepIndices = [];
    provisional.calls[2].inputTokens++;
    provisional.calls[3].executionId = '';
    for (const item of [provisional, conversation]) {
        Reflect.deleteProperty(item.calls[0], 'accountEmail');
    }
    enableProjectionCache();
    const cold = roundTrip(input);
    expect(roundTrip(input)).toStrictEqual(cold);
    expect(roundTrip(input)).toStrictEqual(cold);
    conversation.calls.reverse();
    const changed = roundTrip(input);
    clearProjectionCache();
    expect(roundTrip(input)).toStrictEqual(changed);
    expect(hash(changed)).not.toEqual(hash(cold));
});

it('detaches every result and validates new input even after a previous hit', () => {
    const input = fixture(2);
    enableProjectionCache();
    const first = roundTrip(input);
    const expected = hash(first);
    first.projection.rollback.global = {};
    first.projection.shards['telemetry-v2/conversations/chat-0.json'] = {};
    first.restored.global = {};
    expect(hash(roundTrip(input))).toBe(expected);
    Object.defineProperty(input.global.gmTrackerState.summary.conversations[0], 'title', {
        get: () => { throw new Error('invoked getter'); }, enumerable: true,
    });
    expect(() => roundTrip(input)).toThrow('Unverifiable v1 projection');
});

it('bounds the worker cache and invalidates on key changes and explicit reset', () => {
    enableProjectionCache();
    const data = fixture(1);
    data.global.gmTrackerState.summary.conversations = Array.from({ length: 2100 }, (_, i) => ({
        cascadeId: 'c' + i, calls: [], checkpointSummaries: [], title: '',
    }));
    roundTrip(data);
    expect(projectionCacheStats().entries).toBe(4096);
    expect(projectionCacheStats().bytes).toBeLessThanOrEqual(48 * 1024 * 1024);
    roundTrip(fixture(1), Buffer.alloc(32, 17));
    expect(projectionCacheStats().entries).toBe(2);
    clearProjectionCache();
    expect(projectionCacheStats()).toEqual({ entries: 0, bytes: 0, hits: 0 });
});

it.runIf(process.env.ACM_PROJECTION_BENCH === '1')('benchmarks one edit with independent data and records sampled heap', async () => {
    enableProjectionCache();
    const input = fixture(Number(process.env.ACM_PROJECTION_CONVERSATIONS ?? 1000));
    const times: number[] = [];
    let peakHeap = 0;
    let gcMs = 0;
    const observer = new PerformanceObserver(items => {
        for (const entry of items.getEntries()) { gcMs += entry.duration; }
    });
    observer.observe({ entryTypes: ['gc'] });
    try {
        roundTrip(input);
        for (let n = 0; n < Number(process.env.ACM_PROJECTION_CYCLES ?? 10); n++) {
            input.global.gmTrackerState.summary.conversations[0].calls[0].inputTokens++;
            const start = performance.now();
            const { projection } = roundTrip(input);
            times.push(performance.now() - start);
            expect(projection.totals.totalCalls).toBe(input.global.gmTrackerState.summary.conversations.length * 20);
            peakHeap = Math.max(peakHeap, process.memoryUsage().heapUsed);
            await new Promise<void>(resolve => setImmediate(resolve));
        }
        times.sort((a, b) => a - b);
        process.stdout.write(JSON.stringify({ n: times.length, medianMs: times[Math.floor(times.length / 2)], peakHeap, gcMs, ...projectionCacheStats() }) + '\n');
    } finally {
        observer.disconnect();
    }
}, 900_000);
