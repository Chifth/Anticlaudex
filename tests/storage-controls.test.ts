import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as vscode from 'vscode';
import { afterEach, expect, it, vi } from 'vitest';
import { DurableState, type StorageDiagnostics } from '../src/durable-state';
import { createStorageControls } from '../src/client/browser/storage-controls';
import { runStorageAction } from '../src/app/storage-actions';
import { createSidecarRuntimeProvider } from '../src/app/sidecar-runtime';
import { registerIdeV118HostHooks } from '../src/app/sidecar-types';
import { isCommandAllowedForScope } from '../src/app/sidecar-server';
import { showMonitorPanel } from '../src/webview-panel';
import { makeTrajectory, makeUsage } from './helpers/host-sync';

const stats: StorageDiagnostics = { status: 'ok', totalBytes: 2900000000, reclaimableBytes: 2800000000,
    pendingBytes: 12000, generation: 235, lastCleanupMs: 1700000000000 };
const request = { command: 'optimizeStorage', requestId: 7, confirmed: true };

afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
});

it('requires a check and explicit confirmation, rejects stale replies, and recovers from a timeout', () => {
    vi.useFakeTimers();
    const nodes = new Map<string, HTMLElement>();
    const byId = (id: string) => {
        if (!nodes.has(id)) { nodes.set(id, { focus: vi.fn() } as unknown as HTMLElement); }
        return nodes.get(id)!;
    };
    const send = vi.fn();
    const ui = createStorageControls(byId, send, (f, ms) => setTimeout(f, ms), t => clearTimeout(t));
    const summary = () => byId('storageSummary').textContent;
    ui.click('storageConfirmBtn');
    expect(send).not.toHaveBeenCalled();
    ui.click('storageCheckBtn');
    ui.receive({ requestId: 1, ok: true, ...stats });
    expect(summary()).toContain('GB');
    expect(summary()).toContain('Generation 235');
    expect(summary()).toContain('Pending grace period');
    ui.click('storageOptimizeBtn');
    expect(byId('storageConfirm').hidden).toBe(false);
    ui.click('storageCancelBtn');
    ui.click('storageConfirmBtn');
    expect(send).toHaveBeenCalledTimes(1);
    ui.click('storageOptimizeBtn');
    ui.click('storageConfirmBtn');
    expect(send.mock.calls[1][0]).toEqual({ ...request, requestId: 2 });
    ui.receive({ requestId: 1, ok: true, ...stats });
    expect(summary()).toContain('Optimizing');
    vi.advanceTimersByTime(180000);
    expect(summary()).toContain('unavailable');
    ui.click('storageCheckBtn');
    ui.receive({ requestId: 3, ok: true, ...stats, totalBytes: -1 });
    expect(summary()).toContain('unavailable');
    ui.click('storageCheckBtn');
    ui.receive({ requestId: 4, ok: true, ...stats, status: 'error', lastCleanupMs: null });
    expect(summary()).toContain('Storage error');
    expect(summary()).toContain('No record');
    ui.click('storageCheckBtn');
    send.mock.calls.at(-1)![1]({ ok: false });
    expect(summary()).toContain('unavailable');
    ui.click('storageCheckBtn');
    ui.receive({ requestId: 6, ok: true, ...stats, reclaimableBytes: 0, pendingBytes: 0 });
    expect((byId('storageOptimizeBtn') as HTMLButtonElement).disabled).toBe(true);
});

it('rejects unconfirmed optimization, keeps file paths private and blocks overlay commands', async () => {
    const state = { storageDiagnostics: vi.fn().mockRejectedValue(new Error('private path')), optimizeStorage: vi.fn() };
    expect(await runStorageAction(state, { ...request, confirmed: 'true' })).toMatchObject({ ok: false });
    expect(await runStorageAction(state, { ...request, requestId: null })).toMatchObject({ ok: false });
    expect(state.optimizeStorage).not.toHaveBeenCalled();
    expect(await runStorageAction(state, { command: 'storageDiagnostics', requestId: 1 })).toEqual({
        command: 'storageDiagnosticsResult', requestId: 1, ok: false,
    });
    for (const command of ['storageDiagnostics', 'optimizeStorage']) {
        expect(isCommandAllowedForScope('cdp', command)).toBe(false);
        expect(isCommandAllowedForScope('standalone', command)).toBe(true);
    }
});

it('routes a confirmed IDE action to the bound store and returns only numeric diagnostics and status', async () => {
    let send!: (m: object) => Promise<void>, dispose!: () => void;
    const postMessage = vi.fn(async (_m: unknown) => true);
    const panel = {
        visible: true, webview: { html: '', postMessage, onDidReceiveMessage: (cb: typeof send) => { send = cb; } },
        onDidChangeViewState: vi.fn(), onDidDispose: (cb: typeof dispose) => { dispose = cb; },
    };
    vi.spyOn(vscode.window, 'createWebviewPanel').mockReturnValue(panel as unknown as vscode.WebviewPanel);
    const storageActions = { storageDiagnostics: vi.fn(), optimizeStorage: vi.fn().mockResolvedValue({ ...stats, path: 'secret' }) };
    registerIdeV118HostHooks({ storageActions });
    try {
        const trajectory = makeTrajectory('main');
        const currentUsage = makeUsage(trajectory);
        showMonitorPanel({ currentUsage, allTrajectoryUsages: [currentUsage], allTrajectories: [trajectory],
            modelConfigs: [], userInfo: null, activeConversationId: trajectory.cascadeId, windowSelectionState: null });
        expect(panel.webview.html).toContain('storageOptimizeBtn');
        await send({ ...request, path: 'ignored' });
        expect(storageActions.optimizeStorage).toHaveBeenCalledWith();
        expect(postMessage).toHaveBeenCalledWith({ __acmHostNonce: expect.any(String), command: 'storageDiagnosticsResult', requestId: 7, ok: true, ...stats });
    } finally { dispose?.(); registerIdeV118HostHooks(null); }
});

it('checks storage on the Sidecar instance without accepting a path from the client', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'acx-storage-ui-'));
    const inspect = vi.spyOn(DurableState.prototype, 'storageDiagnostics').mockResolvedValue(stats);
    const provider = createSidecarRuntimeProvider({ statePath: join(dir, 'state.json'), autoStart: false, disableCliScan: true });
    try {
        const result = await provider.handleAction({ command: 'storageDiagnostics', requestId: 3, path: 'ignored' });
        expect(result).toMatchObject({ ok: true, messages: [{ ...stats, requestId: 3 }] });
        expect(inspect).toHaveBeenCalledWith();
    } finally { await provider.dispose(); rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); }
});
