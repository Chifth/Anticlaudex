import type { DurableState } from '../durable-state';

export type StorageActions = Pick<DurableState, 'storageDiagnostics' | 'optimizeStorage'>;

// Bind only to the current host. Never accept a directory, generation list or cutoff from a panel.
export async function runStorageAction(
    state: StorageActions | undefined,
    action: { command: string; requestId?: unknown; confirmed?: unknown },
) {
    const requestId = typeof action.requestId === 'number' && Number.isSafeInteger(action.requestId)
        && action.requestId > 0 ? action.requestId : null;
    const base = { command: 'storageDiagnosticsResult', requestId };
    const optimize = action.command === 'optimizeStorage' && action.confirmed === true;
    if (!state || !requestId || (!optimize && action.command !== 'storageDiagnostics')) {
        return { ...base, ok: false };
    }
    try {
        const { status, totalBytes, reclaimableBytes, pendingBytes, generation, lastCleanupMs } =
            await (optimize ? state.optimizeStorage() : state.storageDiagnostics());
        return { ...base, ok: true, status, totalBytes, reclaimableBytes, pendingBytes, generation, lastCleanupMs };
    } catch {
        return { ...base, ok: false };
    }
}
