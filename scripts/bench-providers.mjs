// Usage: node scripts/bench-providers.mjs [filesPerProvider=20] [rowsPerFile=120]
// Measures 4 provider modes (none, claude-only, codex-only, both) across cold, warm, and append scans.
import { buildSync } from 'esbuild';
import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';

const require = createRequire(import.meta.url);
const bundleDir = fs.mkdtempSync(join(tmpdir(), 'acm-prov-bundle-'));
const bundleFile = join(bundleDir, 'bench-target.cjs');
buildSync({
    stdin: {
        contents: `
            export { ProviderAggregator } from './src/providers/provider-aggregator';
            export { jsonlMetrics, setJsonlMetrics } from './src/providers/jsonl-scan-utils';
        `,
        resolveDir: process.cwd(),
        sourcefile: 'bench-entry.ts',
        loader: 'ts',
    },
    bundle: true,
    platform: 'node',
    format: 'cjs',
    external: ['vscode'],
    outfile: bundleFile,
});
const { ProviderAggregator, jsonlMetrics, setJsonlMetrics } = require(bundleFile);

const filesPerProvider = Math.max(1, Number(process.argv[2] ?? 20));
const rowsPerFile = Math.max(1, Number(process.argv[3] ?? 120));

function seedFixtures(root) {
    const claudeHomeDir = join(root, '.claude');
    const codexHomeDir = join(root, '.codex');
    const projectDir = join(claudeHomeDir, 'projects', 'bench-proj');
    const sessionsDir = join(codexHomeDir, 'sessions');
    fs.mkdirSync(projectDir, { recursive: true });
    fs.mkdirSync(sessionsDir, { recursive: true });

    const nowMs = Date.now();
    const claudeFiles = [];
    const codexFiles = [];

    for (let i = 0; i < filesPerProvider; i++) {
        const cFile = join(projectDir, `session-${i}.jsonl`);
        const lines = [];
        for (let r = 0; r < rowsPerFile; r++) {
            lines.push(JSON.stringify({
                type: 'assistant',
                sessionId: `c-${i}`,
                requestId: `req-${i}-${r}`,
                timestamp: new Date(nowMs - (rowsPerFile - r) * 1000).toISOString(),
                message: {
                    id: `req-${i}-${r}`,
                    model: 'claude-sonnet-4-5',
                    usage: { input_tokens: 150 + r, output_tokens: 60, cache_read_input_tokens: 400 },
                },
            }));
        }
        fs.writeFileSync(cFile, lines.join('\n') + '\n');
        claudeFiles.push(cFile);

        const xFile = join(sessionsDir, `rollout-${i}.jsonl`);
        const xLines = [
            JSON.stringify({ timestamp: new Date(nowMs - 5000).toISOString(), type: 'session_meta', payload: { id: `x-${i}`, cwd: root, context_window: 272000 } }),
            JSON.stringify({ timestamp: new Date(nowMs - 4000).toISOString(), type: 'turn_context', payload: { model: 'gpt-5-codex' } }),
        ];
        for (let r = 0; r < rowsPerFile; r++) {
            const totalIn = 1000 + r * 50;
            xLines.push(JSON.stringify({
                timestamp: new Date(nowMs - (rowsPerFile - r) * 1000).toISOString(),
                type: 'event_msg',
                payload: {
                    type: 'token_count',
                    info: {
                        total_token_usage: { input_tokens: totalIn, cached_input_tokens: 500, output_tokens: 100 + r * 10, total_tokens: totalIn + 100 + r * 10 },
                        last_token_usage: { input_tokens: 50, cached_input_tokens: 10, output_tokens: 10, total_tokens: 60 },
                        model_context_window: 272000,
                    },
                },
            }));
        }
        fs.writeFileSync(xFile, xLines.join('\n') + '\n');
        codexFiles.push(xFile);
    }
    return { claudeHomeDir, codexHomeDir, claudeFiles, codexFiles, nowMs };
}

function delta(before, after, elapsedMs) {
    return {
        files: after.files - before.files,
        warmHits: after.warmHits - before.warmHits,
        bytes: after.bytes - before.bytes,
        records: after.records - before.records,
        walkMs: Number((after.walkMs - before.walkMs).toFixed(2)),
        parseMs: Number((after.parseMs - before.parseMs).toFixed(2)),
        totalMs: Number(elapsedMs.toFixed(2)),
    };
}

const modes = [
    { name: 'none', enableClaudeCode: false, enableCodex: false },
    { name: 'claude-only', enableClaudeCode: true, enableCodex: false },
    { name: 'codex-only', enableClaudeCode: false, enableCodex: true },
    { name: 'both', enableClaudeCode: true, enableCodex: true },
];

try {
    for (const mode of modes) {
        const root = fs.mkdtempSync(join(tmpdir(), 'acm-prov-bench-'));
        try {
            const { claudeHomeDir, codexHomeDir, claudeFiles, codexFiles, nowMs } = seedFixtures(root);
            const aggregator = new ProviderAggregator();
            const cfg = {
                claudeHomeDir,
                codexHomeDir,
                nowMs,
                homedir: () => root,
                enableClaudeCode: mode.enableClaudeCode,
                enableCodex: mode.enableCodex,
            };

            setJsonlMetrics(true);
            const runStep = (phase, offsetMs = 0) => {
                const before = jsonlMetrics();
                const start = performance.now();
                aggregator.scan({ ...cfg, nowMs: nowMs + offsetMs }, true);
                const elapsed = performance.now() - start;
                const after = jsonlMetrics();
                console.log(JSON.stringify({ mode: mode.name, phase, ...delta(before, after, elapsed) }));
            };

            runStep('cold', 0);
            for (let i = 1; i <= 5; i++) {
                runStep(`warm-${i}`, i * 100);
            }
            fs.appendFileSync(claudeFiles[0], JSON.stringify({
                type: 'assistant',
                sessionId: 'c-0',
                requestId: 'req-append',
                timestamp: new Date(nowMs + 1000).toISOString(),
                message: { id: 'req-append', model: 'claude-sonnet-4-5', usage: { input_tokens: 200, output_tokens: 80 } },
            }) + '\n');
            fs.appendFileSync(codexFiles[0], JSON.stringify({
                timestamp: new Date(nowMs + 1000).toISOString(),
                type: 'turn_context',
                payload: { model: 'gpt-5-codex' },
            }) + '\n');
            runStep('append', 1000);
        } finally {
            setJsonlMetrics(false);
            fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
        }
    }
} finally {
    fs.rmSync(bundleDir, { recursive: true, force: true, maxRetries: 3 });
}
