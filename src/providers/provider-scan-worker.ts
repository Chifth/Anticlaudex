import { startDiagnostics, timed } from '../core/ide-performance';
import { jsonlMetrics, scanWithReadErrors, setJsonlMetrics } from './jsonl-scan-utils';
import { parentPort } from 'node:worker_threads';
import { setOrchestratorPricingMode, type OrchestratorPricingMode } from '../pricing-store';
import { ProviderAggregator, type ProviderAggregatorConfig } from './provider-aggregator';
import { ProviderCacheSizeScanner, type CacheSizeScanOptions } from './cache-size-scanner';

type Request =
    | { kind: 'sizes'; config: CacheSizeScanOptions; home?: string }
    | { kind: 'claude-code' | 'codex'; config: ProviderAggregatorConfig; mode: OrchestratorPricingMode; home?: string };

const aggregator = new ProviderAggregator();
const sizes = new ProviderCacheSizeScanner();
setJsonlMetrics(process.env.ANTICLAUDEX_PERF === '1');
let initialized = false;
parentPort?.on('message', (request: Request) => {
    try {
        if (!initialized) {
            startDiagnostics(request.kind, jsonlMetrics);
            initialized = true;
        }
        const home = request.home;
        if (home !== undefined) request.config.homedir = () => home;
        if (request.kind === 'sizes') {
            parentPort!.postMessage({ ok: true, value: timed('scan', () => sizes.scan(request.config)) });
        } else {
            setOrchestratorPricingMode(request.mode);
            const result = timed('scan', () => scanWithReadErrors(() => aggregator.scan(request.config, true)));
            parentPort!.postMessage({
                ok: true,
                value: {
                    snapshot: request.kind === 'codex' ? result.codex : result.claudeCode,
                    usage: result.claudeUsageApi,
                },
            });
        }
    } catch {
        // Raw errors may carry file paths. Retain the last good snapshot in the host.
        parentPort!.postMessage({ ok: false });
    }
});
