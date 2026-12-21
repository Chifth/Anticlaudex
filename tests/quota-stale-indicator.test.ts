import { describe, expect, it, vi } from 'vitest';

const createdItems: Array<{ text: string; color?: unknown; backgroundColor?: unknown; tooltip?: unknown; show: () => void; hide: () => void; dispose: () => void }> = [];

vi.mock('vscode', () => {
    class ThemeColor {
        constructor(public readonly id: string) {}
    }
    class MarkdownString {
        supportThemeIcons = false;
        isTrusted = false;
        constructor(public readonly value: string) {}
    }
    return {
        ThemeColor,
        MarkdownString,
        StatusBarAlignment: { Left: 1, Right: 2 },
        window: {
            createStatusBarItem: () => {
                const item = {
                    text: '',
                    color: undefined,
                    backgroundColor: undefined,
                    tooltip: undefined,
                    name: '',
                    command: '',
                    show: vi.fn(),
                    hide: vi.fn(),
                    dispose: vi.fn(),
                };
                createdItems.push(item);
                return item;
            },
        },
        workspace: {
            getConfiguration: () => ({ get: (_k: string, d: unknown) => d }),
            workspaceFolders: [],
        },
    };
});

import { DEFAULT_QUOTA_STALE_MS, isQuotaDataStale, type ProviderAggregateSnapshot } from '../src/providers/types';
import { ProviderStatusBarController } from '../src/providers/provider-statusbar';

function makeClaudeAgg(updatedAtMs: number, remainingPercent = 65): ProviderAggregateSnapshot {
    return {
        provider: 'claude-code',
        enabled: true,
        available: true,
        activeSession: null,
        allSessions: [],
        conversations: [],
        workspaceBySessionId: {},
        lastActivityBySessionId: {},
        quota: {
            provider: 'claude-code',
            label: 'Claude Code',
            fiveHour: { usedPercent: 100 - remainingPercent, remainingPercent, resetAtMs: null, windowMinutes: 300 },
            weekly: null,
            source: 'live',
            updatedAtMs,
        },
        todayTotals: {
            dateKey: '2026-12-19',
            calls: 1,
            inputTokens: 0,
            outputTokens: 0,
            thinkingTokens: 0,
            cacheReadTokens: 0,
            cacheCreationTokens: 0,
            estimatedCostUsd: 0,
            hasUnpricedCalls: false,
        },
        sessionCostUsd: null,
        lastScanAtMs: updatedAtMs,
    };
}

describe('stale quota indicator (>10m)', () => {
    it('flags quota readings strictly older than 10 minutes as stale', () => {
        const now = 1_000_000_000;
        expect(isQuotaDataStale(now - DEFAULT_QUOTA_STALE_MS, now)).toBe(false);
        expect(isQuotaDataStale(now - DEFAULT_QUOTA_STALE_MS - 1, now)).toBe(true);
        expect(isQuotaDataStale(null, now)).toBe(false);
        expect(isQuotaDataStale(0, now)).toBe(false);
    });

    it('renders ~ prefix, white dot, and muted descriptionForeground in ProviderStatusBarController when stale', () => {
        createdItems.length = 0;
        const mgr = new ProviderStatusBarController();
        const now = 2_000_000_000;
        const opts = {
            prefs: {
                showContext: false,
                showQuota: true,
                showResetCountdown: false,
                showAiCredits: false,
                showSpeed: false,
                showCacheHit: false,
                showSessionCost: false,
                showQuotaValue: false,
                showCacheSize: false,
                separateProviderItems: true,
                tooltipDensity: 'auto' as const,
            },
            quotaWindowMode: '5h' as const,
            quotaDirectionMode: 'remaining' as const,
            currency: { code: 'USD' as const, symbol: '$', rate: 1 },
            theme: {
                isDark: true,
                fg: '#fff',
                muted: '#aaa',
                border: '#333',
                track: '#222',
                good: '#0f0',
                warn: '#ff0',
                crit: '#f00',
                accent: '#09f',
            },
            nowMs: now,
        };

        // Fresh (5m ago)
        mgr.update({ claudeCode: makeClaudeAgg(now - 5 * 60_000, 65), codex: { ...makeClaudeAgg(now), provider: 'codex', available: false, quota: null, todayTotals: { ...makeClaudeAgg(now).todayTotals, calls: 0 } } } as never, opts as never);
        expect(createdItems[0].text).toContain('🟢 Claude 65%');
        expect(createdItems[0].text).not.toContain('~65%');
        expect(createdItems[0].color).toBeUndefined();

        // Stale (15m ago)
        mgr.update({ claudeCode: makeClaudeAgg(now - 15 * 60_000, 65), codex: { ...makeClaudeAgg(now), provider: 'codex', available: false, quota: null, todayTotals: { ...makeClaudeAgg(now).todayTotals, calls: 0 } } } as never, opts as never);
        expect(createdItems[0].text).toContain('⚪ Claude ~65%');
        expect((createdItems[0].color as { id?: string })?.id).toBe('descriptionForeground');
        expect(String((createdItems[0].tooltip as { value?: string })?.value)).toContain('stale');

        mgr.dispose();
    });
});
