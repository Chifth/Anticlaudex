#!/usr/bin/env node
// Usage: node scripts/rehydrate-receipts.mjs --root <path-to-telemetry-v2> [--verify-only]
// Rehydrates archived receipts back to raw v2.0.1-compatible receipts-a/b + gc-retirements.json v1.
import { buildSync } from 'esbuild';
import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, '..');

function parseArgs(argv) {
    let root = '';
    let verifyOnly = false;
    for (let i = 0; i < argv.length; i++) {
        if (argv[i] === '--root' && argv[i + 1]) { root = resolve(argv[++i]); }
        else if (argv[i] === '--verify-only') { verifyOnly = true; }
    }
    if (!root) {
        console.error('Usage: node scripts/rehydrate-receipts.mjs --root <telemetry-v2-dir> [--verify-only]');
        process.exit(1);
    }
    return { root, verifyOnly };
}

const { root, verifyOnly } = parseArgs(process.argv.slice(2));
const bundleDir = fs.mkdtempSync(join(tmpdir(), 'acm-rehydrate-cli-'));
const bundleFile = join(bundleDir, 'store.cjs');
try {
    buildSync({
        stdin: {
            contents: `
                export { rehydrateReceipts, verifyFullHistory } from './src/core/sharded-json-store';
                export { acquireFencedLockFile } from './src/durable-state';
            `,
            resolveDir: repoRoot,
            sourcefile: 'rehydrate-entry.ts',
            loader: 'ts',
        },
        bundle: true,
        platform: 'node',
        format: 'cjs',
        external: ['vscode', 'node:sqlite'],
        outfile: bundleFile,
    });
    const { rehydrateReceipts, verifyFullHistory, acquireFencedLockFile } = require(bundleFile);
    const audit = verifyFullHistory(root);
    if (verifyOnly) {
        console.log(JSON.stringify({ ok: true, verifyOnly: true, ...audit }));
    } else {
        const lock = await acquireFencedLockFile(join(root, 'manifest.lock'));
        try {
            const fence = async () => {
                if (!await lock.verifyOwned()) { throw new Error('ELOCKLOST'); }
            };
            const res = await rehydrateReceipts(root, fence);
            console.log(JSON.stringify({ ok: true, ...res }));
        } finally {
            await lock.release();
        }
    }
} finally {
    fs.rmSync(bundleDir, { recursive: true, force: true, maxRetries: 3 });
}
