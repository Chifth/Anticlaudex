type Reply = Record<string, unknown>;

function size(bytes: number) {
    const unit = Math.min(3, Math.floor(Math.log10(Math.max(1, bytes)) / 3));
    return (bytes / 1000 ** unit).toLocaleString(undefined, { maximumFractionDigits: 2 }) + ' ' + ['B', 'KB', 'MB', 'GB'][unit];
}

export function createStorageControls(
    byId: (id: string) => HTMLElement | null,
    send: (request: Reply, result: (data: Reply | null) => void, fail: () => void) => void,
    schedule: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>,
    cancel: (handle: ReturnType<typeof setTimeout>) => void,
) {
    let sequence = 0;
    let busy = false;
    let confirmedPrompt = false;
    let eligible = false;
    let summary = '';
    let timer: ReturnType<typeof setTimeout>;
    function render() {
        const status = byId('storageSummary');
        if (!status) { return; }
        if (summary) { status.textContent = summary; }
        const check = byId('storageCheckBtn') as HTMLButtonElement | null;
        const optimize = byId('storageOptimizeBtn') as HTMLButtonElement | null;
        const prompt = byId('storageConfirm');
        if (check) { check.disabled = busy; }
        if (optimize) { optimize.disabled = busy || confirmedPrompt || !eligible; }
        if (prompt) { prompt.hidden = !confirmedPrompt; }
    }
    function receive(data: Reply | null) {
        if (!busy || !data || data.requestId !== sequence) { return; }
        cancel(timer);
        busy = false;
        const { totalBytes, pendingBytes, reclaimableBytes, generation, lastCleanupMs } = data;
        const valid = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
        if (data.ok === true && (data.status === 'ok' || data.status === 'error')
            && valid(totalBytes) && valid(pendingBytes) && valid(reclaimableBytes) && valid(generation)
            && (lastCleanupMs === null || (valid(lastCleanupMs) && lastCleanupMs <= 8.64e15))) {
            eligible = data.status === 'error' || pendingBytes > 0 || reclaimableBytes > 0;
            const last = lastCleanupMs === null ? 'No record' : new Date(lastCleanupMs).toLocaleString();
            summary = [
                data.status === 'ok' ? 'Storage checked' : 'Storage error. Check again before retrying cleanup',
                'Generation ' + generation,
                'Total ' + size(totalBytes),
                'Reclaimable ' + size(reclaimableBytes),
                'Pending grace period ' + size(pendingBytes),
                'Last successful cleanup: ' + last,
            ].join(' · ');
        } else {
            eligible = false;
            summary = 'Storage check unavailable. Try again.';
        }
        render();
    }
    function click(id: string) {
        if (busy) { return; }
        if (id === 'storageOptimizeBtn' || id === 'storageCancelBtn') {
            confirmedPrompt = eligible && id === 'storageOptimizeBtn';
            render();
            byId(confirmedPrompt ? 'storageCancelBtn' : 'storageOptimizeBtn')?.focus();
            return;
        }
        const optimize = id === 'storageConfirmBtn' && confirmedPrompt && eligible;
        if (!optimize && id !== 'storageCheckBtn') { return; }
        confirmedPrompt = false;
        busy = true;
        eligible = false;
        summary = optimize ? 'Optimizing storage…' : 'Checking storage…';
        render();
        const requestId = ++sequence;
        const fail = () => receive({ requestId, ok: false });
        timer = schedule(fail, 180_000);
        const result = (data: Reply | null) => {
            if (data?.requestId === requestId) { receive(data); }
            else { fail(); }
        };
        try {
            send(optimize ? { command: 'optimizeStorage', confirmed: true, requestId }
                : { command: 'storageDiagnostics', requestId }, result, fail);
        } catch { fail(); }
    }
    return { click, receive, render };
}
