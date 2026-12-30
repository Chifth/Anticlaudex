import { enableProjectionCache, clearProjectionCache } from './core/v2-state-projection';
import { parentPort } from 'node:worker_threads';
import {
    clearWorkerGenerationCache,
    enableWorkerGenerationCache,
    performStorageWork,
    type StorageRequest,
} from './durable-state';
import { startDiagnostics } from './core/ide-performance';
import { setStorageWorkMetrics, storageWorkMetrics } from './core/sharded-json-store';

if (!parentPort) throw new Error('Storage worker requires a parent');
enableProjectionCache();
enableWorkerGenerationCache();
setStorageWorkMetrics(process.env.ANTICLAUDEX_PERF === '1');
startDiagnostics('storage', storageWorkMetrics);
parentPort.on('message', async (request: StorageRequest) => {
    try {
        const value = await performStorageWork(request);
        if (value && 'ok' in value && !value.ok) {
            clearProjectionCache();
            clearWorkerGenerationCache();
        }
        parentPort!.postMessage({ value });
    } catch (error) {
        clearProjectionCache();
        clearWorkerGenerationCache();
        const code = (error as NodeJS.ErrnoException)?.code;
        parentPort!.postMessage({ error: code && /^E[A-Z0-9_]+$/.test(code) ? code : 'ESTORAGEUNAVAILABLE' });
    }
});
