import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { buildSync } from 'esbuild';
import { ProviderAggregator } from '../src/providers/provider-aggregator';
import { ProviderCacheSizeScanner } from '../src/providers/cache-size-scanner';
import type { MultiProviderSnapshot, ProviderCacheSizes } from '../src/providers/types';
import { ScanQueue } from '../src/providers/scan-queue';
import { jsonlMetrics, setJsonlMetrics } from '../src/providers/jsonl-scan-utils';
import { collectRecentJsonlFiles, scanJsonlFileIncremental, type IncrementalFileEntry } from '../src/providers/jsonl-scan-utils';

const roots: string[] = [];
function fixture() {
    const dir = fs.mkdtempSync(join(tmpdir(), 'acm-provider-'));
    roots.push(dir);
    const file = join(dir, 'chat.jsonl');
    const cache = new Map<string, IncrementalFileEntry<string[]>>();
    const read = () => scanJsonlFileIncremental(collectRecentJsonlFiles([dir])[0],
        cache, () => [] as string[], (row, state) => state.push(String(row.id)));
    return { dir, file, read };
}
afterEach(() => { for (const dir of roots.splice(0)) fs.rmSync(dir, { recursive: true, force: true }); });

it('replays a split UTF-8 record once and tolerates malformed lines', () => {
    const { file, read } = fixture();
    const bytes = Buffer.from('{"id":"ok"}\nbroken\n{"id":"🙂"}\n');
    fs.writeFileSync(file, bytes.subarray(0, -5));
    expect(read()).toEqual(['ok']);
    fs.appendFileSync(file, bytes.subarray(-5));
    expect(read()).toEqual(['ok', '🙂']);
    expect(read()).toEqual(['ok', '🙂']);
});

it('invalidates a larger replacement and a truncated file', () => {
    const { file, read } = fixture();
    fs.writeFileSync(file, '{"id":"a"}\n');
    expect(read()).toEqual(['a']);
    fs.renameSync(file, file + '.old');
    fs.writeFileSync(file, '{"id":"longer"}\n');
    expect(read()).toEqual(['longer']);
    fs.writeFileSync(file, '{"id":"b"}\n');
    expect(read()).toEqual(['b']);
});

it('uses zero content reads on a warm scan and bounds the append verification', () => {
    const { file, read } = fixture();
    fs.writeFileSync(file, '{"id":"a"}\n'.repeat(1000));
    setJsonlMetrics(true);
    try {
        read();
        const cold = jsonlMetrics();
        expect(cold.bytes).toBeGreaterThan(10000);
        read();
        expect(jsonlMetrics().bytes).toBe(cold.bytes);
        fs.appendFileSync(file, '{"id":"b"}\n');
        expect(read().length).toBe(1001);
        expect(jsonlMetrics().bytes - cold.bytes).toBeLessThan(250);
        fs.writeFileSync(file, '{"id":"x"}\n'.repeat(1100));
        expect(read()).toEqual(Array(1100).fill('x'));
    } finally { setJsonlMetrics(false); }
});

it('coalesces requests and discards late results after reset', async () => {
    const { dir } = fixture();
    const script = join(dir, 'delay.cjs');
    fs.writeFileSync(script, `const {parentPort} = require('node:worker_threads');
        parentPort.on('message', value => setTimeout(() => parentPort.postMessage({ok:true, value}), 30))`);
    const queue = new ScanQueue<number, number>();
    const received: number[] = [];
    const failed = vi.fn();
    const done = (value: number) => received.push(value);
    try {
        queue.scan(script, { input: -1, done, failed });
        queue.clear();
        for (let input = 0; input < 100; input++) queue.scan(script, { input, done, failed });
        await vi.waitFor(() => expect(received).toEqual([0, 99]), { timeout: 5000 });
        expect(failed).not.toHaveBeenCalled();
    } finally { queue.clear(); }
});

it('scans both providers and sizes in actual workers and matches a full rescan', async () => {
    const { dir } = fixture();
    const claudeHomeDir = join(dir, '.claude');
    const codexHomeDir = join(dir, '.codex');
    fs.mkdirSync(join(claudeHomeDir, 'projects', 'p'), { recursive: true });
    fs.mkdirSync(join(codexHomeDir, 'sessions'), { recursive: true });
    const file = join(claudeHomeDir, 'projects', 'p', 'c1.jsonl');
    const nowMs = Date.now();
    const record = (id: string) => JSON.stringify({
        type: 'assistant', sessionId: 'c1', requestId: id, timestamp: new Date(nowMs).toISOString(),
        message: { id, model: 'claude-sonnet-5-5', usage: { input_tokens: 100, output_tokens: 200 } },
    }) + '\n';
    fs.writeFileSync(file, record('r1'));
    const codex = join(codexHomeDir, 'sessions', 'rollout-1.jsonl');
    const index = join(codexHomeDir, 'session_index.jsonl');
    const timestamp = new Date(nowMs - 1000).toISOString();
    const usage = { input_tokens: 5000, cached_input_tokens: 1000, output_tokens: 200, total_tokens: 5200 };
    fs.writeFileSync(codex, [
        { timestamp, type: 'session_meta', payload: { id: 'x1', cwd: dir, context_window: 272000 } },
        { timestamp, type: 'turn_context', payload: { model: 'gpt-5-codex' } },
        { timestamp, type: 'event_msg', payload: { type: 'token_count', info: {
            total_token_usage: usage, last_token_usage: usage, model_context_window: 272000,
        } } },
    ].map(row => JSON.stringify(row)).join('\n') + '\n');
    fs.writeFileSync(index, '{"id":"x1","title":"demo"}\n');
    const script = join(dir, 'scanner.cjs');
    buildSync({ entryPoints: ['src/providers/provider-scan-worker.ts'], bundle: true, platform: 'node',
        outfile: script, format: 'cjs', external: ['vscode'] });
    const config = { claudeHomeDir, codexHomeDir, nowMs, homedir: () => dir,
        enableClaudeCode: true, enableCodex: true };
    const aggregator = new ProviderAggregator();
    const sizes = new ProviderCacheSizeScanner();
    const results: MultiProviderSnapshot[] = [];
    const measurements: ProviderCacheSizes[] = [];
    const failed = vi.fn();
    const ready = (value: MultiProviderSnapshot) => results.push(value);
    try {
        expect(aggregator.scanBackground(config, false, script, ready, failed)).toBeNull();
        const sizeOptions = { ...config, antigravityRoot: join(dir, 'fake-ag') };
        expect(sizes.scanBackground(sizeOptions, script, size => measurements.push(size))).toBeNull();
        await vi.waitFor(() => {
            expect(failed).not.toHaveBeenCalled();
            expect(results.length).toBe(2);
            expect(measurements.length).toBe(1);
        }, {timeout: 10000});
        expect(measurements[0]).toEqual(new ProviderCacheSizeScanner().scan(sizeOptions));
        expect(results[1].claudeCode.conversations.length).toBe(1);
        expect(results[1].codex.conversations.length).toBe(1);
        expect(results[1]).toEqual(new ProviderAggregator().scan(config));
        fs.appendFileSync(file, record('r2'));
        fs.appendFileSync(index, '{"id":"x1","title":"updated"}\n');
        fs.appendFileSync(codex, JSON.stringify({ timestamp, type: 'turn_context', payload: { model: 'gpt-5-codex' } }) + '\n');
        aggregator.scanBackground(config, true, script, ready, failed);
        await vi.waitFor(() => expect(results.length).toBe(4), { timeout: 5000 });
        expect(results[3]).toEqual(new ProviderAggregator().scan(config));
        const disabled = aggregator.scanBackground({ ...config, enableClaudeCode: false,
            enableCodex: false }, false, script, ready, failed);
        expect(disabled?.claudeCode.enabled).toBe(false);
        expect(disabled?.codex.enabled).toBe(false);
    } finally {
        sizes.clearCache();
        aggregator.clearCache();
    }
}, 20000);

it('retains last valid snapshot with scanError.stale when a scan worker fails and clears it on recovery', async () => {
    const { dir } = fixture();
    const claudeHomeDir = join(dir, '.claude');
    const codexHomeDir = join(dir, '.codex');
    fs.mkdirSync(join(claudeHomeDir, 'projects', 'p'), { recursive: true });
    fs.mkdirSync(join(codexHomeDir, 'sessions'), { recursive: true });
    const nowMs = Date.now();
    fs.writeFileSync(join(claudeHomeDir, 'projects', 'p', 'c1.jsonl'), JSON.stringify({
        type: 'assistant', sessionId: 'c1', requestId: 'r1', timestamp: new Date(nowMs).toISOString(),
        message: { id: 'r1', model: 'claude-sonnet-4-5', usage: { input_tokens: 100, output_tokens: 200 } },
    }) + '\n');
    const realScript = join(dir, 'real-scanner.cjs');
    buildSync({ entryPoints: ['src/providers/provider-scan-worker.ts'], bundle: true, platform: 'node',
        outfile: realScript, format: 'cjs', external: ['vscode'] });

    const failFlag = join(dir, 'fail-claude.flag');
    const flakyScript = join(dir, 'flaky-scanner.cjs');
    fs.writeFileSync(flakyScript, `
        const fs = require('node:fs');
        const { parentPort } = require('node:worker_threads');
        const { Worker } = require('node:worker_threads');
        const inner = new Worker(${JSON.stringify(realScript)});
        parentPort.on('message', req => {
            if (req.kind === 'claude-code' && fs.existsSync(${JSON.stringify(failFlag)})) {
                parentPort.postMessage({ ok: false });
                return;
            }
            inner.postMessage(req);
        });
        inner.on('message', msg => parentPort.postMessage(msg));
    `);

    const aggregator = new ProviderAggregator();
    const config = { claudeHomeDir, codexHomeDir, nowMs, homedir: () => dir, enableClaudeCode: true, enableCodex: false };
    const results: MultiProviderSnapshot[] = [];
    const failedProviders: string[] = [];
    try {
        aggregator.scanBackground(config, false, flakyScript, s => results.push(s), p => failedProviders.push(p));
        await vi.waitFor(() => expect(results.length).toBe(1), { timeout: 5000 });
        expect(results[0].claudeCode.conversations.length).toBe(1);
        expect(results[0].claudeCode.scanError).toBeUndefined();

        fs.writeFileSync(failFlag, '1');
        aggregator.scanBackground(config, true, flakyScript, s => results.push(s), p => failedProviders.push(p));
        await vi.waitFor(() => expect(failedProviders).toEqual(['claude-code']), { timeout: 5000 });
        const staleSnap = results.at(-1)!;
        expect(staleSnap.claudeCode.conversations.length).toBe(1);
        expect(staleSnap.claudeCode.scanError?.stale).toBe(true);

        fs.unlinkSync(failFlag);
        aggregator.scanBackground(config, true, flakyScript, s => results.push(s), p => failedProviders.push(p));
        await vi.waitFor(() => expect(results.at(-1)?.claudeCode.scanError).toBeUndefined(), { timeout: 5000 });
        expect(results.at(-1)?.claudeCode.conversations.length).toBe(1);
    } finally {
        aggregator.clearCache();
    }
}, 20000);
