import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { processClaudeStatuslinePayload } from '../src/cli/claude-statusline-entry';
import {
    inspectClaudeBridgeStatus,
    removeClaudeStatuslineBridge,
    setupClaudeStatuslineBridge,
} from '../src/providers/claude-bridge-setup';
import { costFromTokensWithCacheWrite, findPricingWithCustom } from '../src/pricing-store';
import { ClaudeCodeScanner } from '../src/providers/claude-code-scanner';
import {
    DEFAULT_MAX_FILE_BYTES,
    collectRecentJsonlFiles,
    scanJsonlFileIncremental,
    type IncrementalFileEntry,
} from '../src/providers/jsonl-scan-utils';
import { CodexScanner } from '../src/providers/codex-scanner';
import {
    ExternalQuotaResetTracker,
    ProviderAggregator,
    buildExternalProviderAccountSnapshots,
    buildExternalProviderDailyRecords,
    mergeMonthCostBreakdowns,
} from '../src/providers/provider-aggregator';
import { ICON } from '../src/webview-icons';
import { buildAccountStatusPanel } from '../src/webview-account-popover';
import { CompactionRecoveryBriefTracker } from '../src/app/sidecar-types';
import { APPROVED_GITHUB_REPO_OWNER, APPROVED_GITHUB_REPO_NAME } from '../src/core/release-security';
import { buildAboutTabContent } from '../src/webview-about-tab';
import { buildDisplayMetadata, withDisplayMetadata } from '../src/core/display-identity';
import { buildRequestsChartSvg, decodeRequestRows, type RequestRowsIsland } from '../src/webview-requests-tab';
import { summarizeOverviewActivity } from '../src/webview-overview-activity';
import { getLanguage } from '../src/i18n-core';
import { PricingStore } from '../src/pricing-store';
import { parseGMEntry } from '../src/gm/parser';
import { ProviderCacheSizeScanner, formatCacheSizeMb } from '../src/providers/cache-size-scanner';
import { AgentActivityTracker, classifyTabAsExternalProvider } from '../src/providers/agent-activity-tracker';
import {
    buildCrossAiTransferPrompt,
    extractAntigravityTransferContext,
    extractClaudeTransferContext,
    extractCodexTransferContext,
    redactSecretsFromText,
} from '../src/providers/context-transfer';
import { StatusBarManager } from '../src/statusbar';
import { buildMonitorDocumentHtml, buildMonitorTabsPayload } from '../src/webview-document';
import { buildOverviewTabContent } from '../src/webview-overview-tab';
import {
    copyLegacyStateToAnticlaudex,
    detectLegacyAntigravityState,
    readStoragePrefs,
    resolveAnticlaudexDataDir,
    resolveLegacyAntigravityDataDir,
    splitAnticlaudexProviderPatch,
    updateStoredProviderPrefs,
    writeStoragePrefs,
} from '../src/core/state-storage-mode';

function makeTempDir(prefix: string): string {
    return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

const tempDirs: string[] = [];
afterEach(() => {
    while (tempDirs.length > 0) {
        const dir = tempDirs.pop()!;
        try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
    }
    vi.restoreAllMocks();
});

describe('Claude Code & Codex Local Scanners + Multi-Provider StatusBar', () => {
    it('scans Codex rollout JSONL, deduplicates total_token_usage, computes context & 5h/7d quotas', () => {
        const root = makeTempDir('acm-codex-');
        tempDirs.push(root);
        const codexDir = path.join(root, '.codex');
        const sessDir = path.join(codexDir, 'sessions', '2026', '12', '17');
        fs.mkdirSync(sessDir, { recursive: true });

        fs.writeFileSync(path.join(codexDir, 'models_cache.json'), JSON.stringify({
            models: [{ slug: 'gpt-6.3-astra', display_name: 'GPT-6.3 Astra', context_window: 272000 }],
        }), 'utf8');

        const nowMs = Date.parse('2026-12-17T10:00:00.000Z');
        const reset5hSec = Math.floor((nowMs + 4 * 3600_000 + 48 * 60_000) / 1000);
        const reset7dSec = Math.floor((nowMs + 6 * 86_400_000 + 23 * 3600_000) / 1000);

        const rolloutPath = path.join(sessDir, 'rollout-1.jsonl');
        const lines = [
            JSON.stringify({
                timestamp: '2026-12-17T09:50:00.000Z',
                type: 'session_meta',
                payload: { id: 'codex-sess-1', cwd: 'f:\\Projects\\Demo', context_window: 258400 },
            }),
            JSON.stringify({
                timestamp: '2026-12-17T09:50:01.000Z',
                type: 'turn_context',
                payload: { model: 'gpt-6.3-astra', effort: 'high' },
            }),
            JSON.stringify({
                timestamp: '2026-12-17T09:50:02.000Z',
                type: 'response_item',
                payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'Implement multi-provider support' }] },
            }),
            JSON.stringify({
                timestamp: '2026-12-17T09:50:05.000Z',
                type: 'response_item',
                payload: { type: 'custom_tool_call', name: 'exec_command', arguments: '{"cmd":"npm test"}' },
            }),
            JSON.stringify({
                timestamp: '2026-12-17T09:50:10.000Z',
                type: 'event_msg',
                payload: {
                    type: 'token_count',
                    info: {
                        total_token_usage: { input_tokens: 25000, cached_input_tokens: 10000, output_tokens: 500, reasoning_output_tokens: 100, total_tokens: 25500 },
                        last_token_usage: { input_tokens: 25000, cached_input_tokens: 10000, output_tokens: 500, reasoning_output_tokens: 100, total_tokens: 25500 },
                        model_context_window: 258400,
                    },
                    rate_limits: {
                        plan_type: 'plus',
                        primary: { used_percent: 3.0, window_minutes: 300, resets_at: reset5hSec },
                        secondary: { used_percent: 1.0, window_minutes: 10080, resets_at: reset7dSec },
                    },
                },
            }),
            // Duplicate cumulative token_count event — must be ignored for call counting
            JSON.stringify({
                timestamp: '2026-12-17T09:50:11.000Z',
                type: 'event_msg',
                payload: {
                    type: 'token_count',
                    info: {
                        total_token_usage: { input_tokens: 25000, cached_input_tokens: 10000, output_tokens: 500, reasoning_output_tokens: 100, total_tokens: 25500 },
                        last_token_usage: { input_tokens: 25000, cached_input_tokens: 10000, output_tokens: 500, reasoning_output_tokens: 100, total_tokens: 25500 },
                        model_context_window: 258400,
                    },
                },
            }),
        ];
        fs.writeFileSync(rolloutPath, lines.join('\n') + '\n', 'utf8');

        const scanner = new CodexScanner();
        const snap = scanner.scan({
            codexHomeDir: codexDir,
            workspaceUris: ['file:///f:/Projects/Demo'],
            nowMs,
        });

        expect(snap.available).toBe(true);
        expect(snap.conversations).toHaveLength(1);
        expect(snap.conversations[0].calls).toHaveLength(1);

        const call = snap.conversations[0].calls[0];
        expect(call.inputTokens).toBe(15000); // 25000 - 10000 cached
        expect(call.cacheReadTokens).toBe(10000);
        expect(call.outputTokens).toBe(500);
        expect(call.thinkingTokens).toBe(100);
        expect(call.toolNames).toEqual(['exec_command']);

        expect(snap.activeSession).not.toBeNull();
        expect(snap.activeSession!.usedTokens).toBe(25500);
        expect(snap.activeSession!.limitTokens).toBe(258400);
        expect(snap.activeSession!.modelDisplay).toBe('GPT-6.3 Astra (High)');
        expect(snap.activeSession!.breakdown?.segments.length).toBeGreaterThan(0);

        expect(snap.quota?.planType).toBe('plus');
        expect(snap.quota?.fiveHour?.remainingPercent).toBe(97);
        expect(snap.quota?.weekly?.remainingPercent).toBe(99);
        expect(snap.todayTotals.calls).toBe(1);
        expect(snap.todayTotals.estimatedCostUsd).toBeGreaterThan(0);
    });

    it('prices both Claude cache lifetimes once even with an aggregate count', () => {
        const claudeHomeDir = makeTempDir('acm-claude-mixed-');
        const dir = path.join(claudeHomeDir, 'projects', 'mixed');
        fs.mkdirSync(dir, { recursive: true });
        const timestamp = '2026-12-17T10:00:00.000Z';
        fs.writeFileSync(path.join(dir, 'mixed.jsonl'), JSON.stringify({
            type: 'assistant', sessionId: 'mixed', requestId: 'req-mixed', timestamp,
            message: { id: 'msg-mixed', model: 'claude-opus-5-5', content: [], usage: {
                input_tokens: 100, output_tokens: 20, cache_creation_input_tokens: 30000,
                cache_creation: { ephemeral_5m_input_tokens: 10000, ephemeral_1h_input_tokens: 20000 },
            } },
        }) + '\n');
        const snap = new ClaudeCodeScanner().scan({ claudeHomeDir, workspaceUris: [], nowMs: Date.parse(timestamp) });
        expect(snap.conversations[0].calls[0]).toMatchObject({
            cacheCreation5mTokens: 10000, cacheCreation1hTokens: 20000, cacheCreationTokens: 30000,
        });
        expect(snap.todayTotals.estimatedCostUsd).toBeCloseTo((100 * 4 + 20 * 20 + 10000 * 5 + 20000 * 8) / 1e6, 8);
    });

    it('scans Claude Code JSONL, deduplicates streaming chunks by requestId, and reads statusLine bridge quotas', () => {
        const root = makeTempDir('acm-claude-');
        tempDirs.push(root);
        const claudeDir = path.join(root, '.claude');
        const projDir = path.join(claudeDir, 'projects', 'demo-proj');
        fs.mkdirSync(projDir, { recursive: true });

        const nowMs = Date.parse('2026-12-17T10:00:00.000Z');
        const reset5hSec = Math.floor((nowMs + 2 * 3600_000) / 1000);
        const reset7dSec = Math.floor((nowMs + 5 * 86_400_000) / 1000);

        // Simulate Claude Code piping statusLine JSON to claude-statusline-bridge
        const bridgeRes = processClaudeStatuslinePayload(JSON.stringify({
            session_id: 'claude-sess-1',
            model: { id: 'claude-opus-5-5', display_name: 'Opus 5.5' },
            context_window: {
                context_window_size: 1_000_000,
                current_usage: { input_tokens: 10, cache_read_input_tokens: 50000, cache_creation_input_tokens: 10000, output_tokens: 500 },
            },
            rate_limits: {
                five_hour: { used_percentage: 18, resets_at: reset5hSec },
                seven_day: { used_percentage: 42, resets_at: reset7dSec },
            },
        }), { claudeHomeDir: claudeDir }, nowMs);
        expect(bridgeRes.line).toContain('Opus 5.5');
        expect(bridgeRes.line).toContain('5h 82%');

        const jsonlPath = path.join(projDir, 'claude-sess-1.jsonl');
        const sharedAssistant = (ts: string, toolName?: string) => JSON.stringify({
            type: 'assistant',
            timestamp: ts,
            sessionId: 'claude-sess-1',
            cwd: 'f:\\Projects\\Demo',
            requestId: 'req_abc123',
            effort: 'high',
            message: {
                id: 'msg_abc123',
                model: 'claude-opus-5-5',
                content: toolName
                    ? [{ type: 'tool_use', name: toolName, input: { path: 'a.ts' } }]
                    : [{ type: 'text', text: 'Done' }],
                usage: {
                    input_tokens: 10,
                    cache_read_input_tokens: 50000,
                    cache_creation_input_tokens: 10000,
                    cache_creation: { ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: 10000 },
                    output_tokens: 500,
                    output_tokens_details: { thinking_tokens: 120 },
                },
            },
        });

        fs.writeFileSync(jsonlPath, [
            JSON.stringify({ type: 'ai-title', aiTitle: 'Add Claude Support', sessionId: 'claude-sess-1', timestamp: '2026-12-17T09:55:00.000Z' }),
            sharedAssistant('2026-12-17T09:55:01.000Z', 'Read'),
            sharedAssistant('2026-12-17T09:55:02.000Z'), // same requestId -> must dedup!
        ].join('\n') + '\n', 'utf8');

        const scanner = new ClaudeCodeScanner();
        const snap = scanner.scan({
            claudeHomeDir: claudeDir,
            workspaceUris: ['file:///f:/Projects/Demo'],
            nowMs,
        });

        expect(snap.conversations).toHaveLength(1);
        expect(snap.conversations[0].title).toBe('Add Claude Support');
        expect(snap.conversations[0].calls).toHaveLength(1);
        expect(snap.conversations[0].calls[0].toolNames).toEqual(['Read']);
        expect(snap.conversations[0].calls[0].creditType).toBe('claude-cache-1h');

        // Verify exact 1h cache pricing
        const pricing = findPricingWithCustom('claude-opus-5-5', {});
        expect(pricing).not.toBeNull();
        const expectedCost = costFromTokensWithCacheWrite({
            inputTokens: 10,
            outputTokens: 500,
            thinkingTokens: 120,
            cacheReadTokens: 50000,
            cacheCreation1hTokens: 10000,
        }, pricing!);
        expect(snap.todayTotals.estimatedCostUsd).toBeCloseTo(expectedCost, 6);

        expect(snap.activeSession?.usedTokens).toBe(60510);
        expect(snap.activeSession?.limitTokens).toBe(1_000_000);
        expect(snap.quota?.fiveHour?.remainingPercent).toBe(82);
        expect(snap.quota?.weekly?.remainingPercent).toBe(58);
    });

    it('renders unified multi-provider StatusBar (paired Antigravity + Claude Code + Codex) by default and supports opt-in separate items', () => {
        const root = makeTempDir('acm-agg-');
        tempDirs.push(root);
        const claudeDir = path.join(root, '.claude');
        const codexDir = path.join(root, '.codex');
        fs.mkdirSync(path.join(claudeDir, 'projects', 'p1'), { recursive: true });
        fs.mkdirSync(path.join(codexDir, 'sessions'), { recursive: true });

        const nowMs = Date.parse('2026-12-17T10:00:00.000Z');
        processClaudeStatuslinePayload(JSON.stringify({
            session_id: 'c1',
            rate_limits: { five_hour: { used_percentage: 25, resets_at: Math.floor((nowMs + 3600_000) / 1000) } },
        }), { claudeHomeDir: claudeDir }, nowMs);

        fs.writeFileSync(path.join(claudeDir, 'projects', 'p1', 'c1.jsonl'), JSON.stringify({
            type: 'assistant',
            timestamp: '2026-12-17T09:58:00.000Z',
            sessionId: 'c1',
            cwd: 'f:\\Projects\\Demo',
            requestId: 'req_1',
            message: {
                model: 'claude-sonnet-5-5',
                usage: { input_tokens: 100, cache_read_input_tokens: 20000, cache_creation_input_tokens: 0, output_tokens: 400 },
            },
        }) + '\n', 'utf8');

        fs.writeFileSync(path.join(codexDir, 'sessions', 'rollout-1.jsonl'), [
            JSON.stringify({ timestamp: '2026-12-17T09:59:00.000Z', type: 'session_meta', payload: { id: 'x1', cwd: 'f:\\Projects\\Demo', context_window: 272000 } }),
            JSON.stringify({ timestamp: '2026-12-17T09:59:01.000Z', type: 'turn_context', payload: { model: 'gpt-5-codex' } }),
            JSON.stringify({
                timestamp: '2026-12-17T09:59:05.000Z',
                type: 'event_msg',
                payload: {
                    type: 'token_count',
                    info: {
                        total_token_usage: { input_tokens: 30000, cached_input_tokens: 10000, output_tokens: 600, total_tokens: 30600 },
                        last_token_usage: { input_tokens: 30000, cached_input_tokens: 10000, output_tokens: 600, total_tokens: 30600 },
                        model_context_window: 272000,
                    },
                    rate_limits: { primary: { used_percent: 10, window_minutes: 300, resets_at: Math.floor((nowMs + 7200_000) / 1000) } },
                },
            }),
        ].join('\n') + '\n', 'utf8');

        const agg = new ProviderAggregator();
        const multi = agg.scan({
            enableClaudeCode: true,
            enableCodex: true,
            claudeHomeDir: claudeDir,
            codexHomeDir: codexDir,
            workspaceUris: ['f:\\Projects\\Demo'],
            nowMs,
        }, true);

        const createSpy = vi.spyOn(vscode.window, 'createStatusBarItem');
        vi.useFakeTimers();
        vi.setSystemTime(nowMs);
        const manager = new StatusBarManager();
        try {
            expect(createSpy).toHaveBeenCalledTimes(1);

            manager.setQuotaSummary({
                groups: [
                    {
                        pool: 'gemini',
                        displayName: 'Gemini Models',
                        fiveHour: { bucketId: 'g-5h', window: '5h', displayName: '5h', remainingFraction: 0.97, resetTime: new Date(nowMs + 3600_000).toISOString(), resetAt: nowMs + 3600_000 },
                        buckets: [],
                    },
                    {
                        pool: 'premium',
                        displayName: 'Claude / GPT',
                        fiveHour: { bucketId: 'p-5h', window: '5h', displayName: '5h', remainingFraction: 0.15, resetTime: new Date(nowMs + 7200_000).toISOString(), resetAt: nowMs + 7200_000 },
                        buckets: [],
                    },
                ],
            });
            manager.showNoConversation('1M', 'MODEL_PLACEHOLDER_M535');
            manager.setExternalProviderSnapshots(multi, nowMs);
            // Claude quota is 15% (warn <= 20%), so ONLY Claude quota gets yellow warningBackground
            // while Gemini (97%), Codex (90%), and Claude Code (75%) remain unhighlighted!
            const createdItems = createSpy.mock.results.map(r => r.value as vscode.StatusBarItem);
            const mainItem = createdItems[0];
            expect(mainItem.name).toContain('Anticlaudex');
            expect(mainItem.name).not.toContain('Antigravity Context Monitor');
            expect(mainItem.name).not.toContain('Context Window Monitor');
            const joinedBarText = createdItems.map(i => i.text).join(' ');
            expect(mainItem.text).toContain('🟢 Gemini 97%');
            expect(mainItem.backgroundColor).toBeUndefined();
            const warnItem = createdItems.find(i => i.text.includes('🔴 Claude 15%'));
            expect(warnItem).toBeDefined();
            expect((warnItem?.backgroundColor as { id?: string } | undefined)?.id).toBe('statusBarItem.warningBackground');
            // External Codex appears BEFORE Claude (Claude Code), separated by '|'
            const codexIdx = joinedBarText.indexOf('🟢 Codex 90%');
            const claudeCodeIdx = joinedBarText.indexOf('🟢 Claude 75%');
            expect(codexIdx).toBeGreaterThan(-1);
            expect(claudeCodeIdx).toBeGreaterThan(codexIdx);
            expect(joinedBarText).not.toContain('Claude Code');
            // Every AI quota and context token lives in its own StatusBarItem
            const codexBarItem = createdItems.find(i => i.text.includes('🟢 Codex 90%'));
            const codexCtxItem = createdItems.find(i => i.text.includes('30.6k/272k'));
            const claudeCodeBarItem = createdItems.find(i => i.text.includes('🟢 Claude 75%'));
            const claudeCodeCtxItem = createdItems.find(i => i.text.includes('20.5k/1M'));
            expect(codexBarItem).toBeDefined();
            expect(codexCtxItem).toBeDefined();
            expect(codexCtxItem).not.toBe(codexBarItem);
            expect(codexCtxItem?.name).toContain('Codex Context');
            expect(claudeCodeBarItem).toBeDefined();
            expect(claudeCodeCtxItem).toBeDefined();
            expect(claudeCodeCtxItem).not.toBe(claudeCodeBarItem);
            expect(claudeCodeCtxItem?.name).toContain('Claude Code Context');
            const mainTip = (mainItem.tooltip as vscode.MarkdownString)?.value ?? '';
            expect(mainTip).toContain('| AI | \u00A0 | 5h | 7d | Left\u00A05h | Left\u00A07d | Left\u00A0Mo |');
            expect(mainTip).toContain('|:---|:---|:---|:---|:---|:---|:---|');
            expect(mainTip).toContain('| Usage | Today | 7d | 30d | Total |');
            expect(mainTip).toContain('|:---|:---|:---|:---|:---|');
            expect(mainTip).toContain('Claude\u00A0Code');
            expect(mainTip).toContain('Codex');
            expect(mainTip).toContain('Avg\u00A0Speed');
            expect(mainTip).toContain('Avg\u00A0TTFT');
            expect(mainTip).toContain('command:anticlaudex.configureProviders');
            // Per-AI direct compact & transfer action buttons right after each AI's name
            expect(mainTip).toContain(`command:anticlaudex.compactCurrentContext?${encodeURIComponent(JSON.stringify(['antigravity']))}`);
            expect(mainTip).toContain(`command:anticlaudex.transferContext?${encodeURIComponent(JSON.stringify(['antigravity']))}`);
            expect(mainTip).toContain(`command:anticlaudex.compactCurrentContext?${encodeURIComponent(JSON.stringify(['codex']))}`);
            expect(mainTip).toContain(`command:anticlaudex.transferContext?${encodeURIComponent(JSON.stringify(['codex']))}`);
            expect(mainTip).toContain(`command:anticlaudex.compactCurrentContext?${encodeURIComponent(JSON.stringify(['claude-code']))}`);
            expect(mainTip).toContain(`command:anticlaudex.transferContext?${encodeURIComponent(JSON.stringify(['claude-code']))}`);
            expect(mainTip).not.toContain('Some steps are missing');
            expect(mainTip).not.toContain('Image workflow data is incomplete');

            // Verify abbreviated B/M tokens, multi-period Antigravity usage, est. left, and 3-AI cache column in grid
            manager.setAntigravityPeriodUsage({
                today: { tokens: 48_200_000, costUsd: 32.51 },
                week: { tokens: 312_000_000, costUsd: 184 },
                month: { tokens: 1_120_000_000, costUsd: 640 },
                total: { tokens: 1_480_000_000, costUsd: 820 },
            });
            manager.setProviderCacheSizes({
                antigravityBytes: 210 * 1024 * 1024,
                antigravityBrainBytes: 47 * 1024 * 1024,
                antigravityChatsBytes: 163 * 1024 * 1024,
                codexBytes: 401 * 1024 * 1024,
                claudeCodeBytes: 182 * 1024 * 1024,
                scannedAtMs: nowMs,
            });
            const richTip = manager.buildRichTooltip(nowMs);
            expect(richTip).toContain('| Usage | Today | 7d | 30d | Total | Cache |');
            expect(richTip).toContain('48.2M');
            expect(richTip).toContain('1.12B');
            expect(richTip).toContain('1.48B');
            expect(richTip).toContain('**Total**');
            expect(richTip).toContain('210MB\u00A0(47+163)');
            expect(richTip).toContain('401MB');
            expect(richTip).toContain('182MB');
            // Session rows live inside the same invisible Usage grid (aligned columns)
            expect(richTip).toContain('| **$(pulse)\u00A0Session** | *Avg\u00A0Speed* | *Avg\u00A0TTFT* | *Context* | \u00A0 | \u00A0 |');

            // Opt-in separate items mode still works when explicitly enabled
            const countBeforeSeparate = createSpy.mock.calls.length;
            manager.setDisplayPrefs({ separateProviderItems: true });
            manager.setExternalProviderSnapshots(multi, nowMs);
            expect(createSpy.mock.calls.length).toBe(countBeforeSeparate + 2);

            const claudeItem = createSpy.mock.results[countBeforeSeparate].value as vscode.StatusBarItem;
            const codexItem = createSpy.mock.results[countBeforeSeparate + 1].value as vscode.StatusBarItem;
            expect(claudeItem.text).toContain('🟢 Claude 75%');
            expect(claudeItem.text).toContain('20.5k/1M');
            expect(codexItem.text).toContain('🟢 Codex 90%');
            expect(codexItem.text).toContain('30.6k/272k');
            const claudeTip = (claudeItem.tooltip as vscode.MarkdownString)?.value ?? '';
            expect(claudeTip).toContain('command:anticlaudex.configureProviders');
        } finally {
            manager.dispose();
            vi.useRealTimers();
        }

        // Also check dashboard rendering (IDE + Sidecar shared webview-document)
        const tabs = buildMonitorTabsPayload({
            currentUsage: null,
            modelConfigs: [],
            userInfo: null,
            externalProviders: multi,
            claudeBridgeStatus: {
                state: 'not_configured',
                command: null,
                bridgeScriptPath: '~/.claude/anticlaudex-statusline-bridge.mjs',
                settingsPath: '~/.claude/settings.json',
            },
            now: nowMs,
            privacyMasked: false,
        });
        expect(tabs.models).toContain('external-provider-quotas');
        expect(tabs.models).not.toContain('providerQuickSetupBanner'); // hidden when live quota is already present
        // Overview displays all active providers in status-bar order (Codex before Claude Code)
        expect(tabs.overview).toContain('data-overview-all-providers');
        const ovCodexPos = tabs.overview.indexOf('data-overview-provider="codex"');
        const ovClaudePos = tabs.overview.indexOf('data-overview-provider="claude-code"');
        expect(ovCodexPos).toBeGreaterThan(-1);
        expect(ovClaudePos).toBeGreaterThan(ovCodexPos);
        expect(tabs.overview).toContain('data-shine-key="card:codex:speed"');
        expect(tabs.overview).toContain('data-shine-key="card:codex:cost"');
        expect(tabs.overview).toContain('data-shine-key="card:codex:tokens">30.6k<');
        expect(tabs.overview).toContain('data-shine-key="card:claude-code:speed"');
        expect(tabs.overview).toContain('data-shine-key="card:claude-code:cost"');
        expect(tabs.overview).toContain('data-shine-key="card:claude-code:tokens">20.5k<');

        // Loading skeletons show when externalProvidersLoading=true & externalProviders=null without flashing quick-setup banner
        const skelTabs = buildMonitorTabsPayload({
            currentUsage: null,
            modelConfigs: [],
            userInfo: null,
            externalProviders: null,
            externalProvidersLoading: true,
            claudeBridgeStatus: {
                state: 'not_configured',
                command: null,
                bridgeScriptPath: '~/.claude/anticlaudex-statusline-bridge.mjs',
                settingsPath: '~/.claude/settings.json',
            },
            now: nowMs,
            privacyMasked: false,
        });
        expect(skelTabs.overview).toContain('class="acm-skel-card"');
        expect(skelTabs.overview).not.toContain('providerQuickSetupBanner');
        expect(skelTabs.models).toContain('class="acm-skel-card"');
        expect(skelTabs.models).not.toContain('providerQuickSetupBanner');

        // Mixed-model conversation in Antigravity keeps Gemini and Claude (AGY) KPIs separated per pool
        const mixedCid = 'mixed-agy-conv';
        const mixedTs = new Date(nowMs).toISOString();
        const mixedTabs = buildMonitorTabsPayload({
            currentUsage: {
                cascadeId: mixedCid,
                trajectoryId: 'traj-mixed',
                title: 'Mixed Session',
                model: 'MODEL_CLAUDE_4_5_SONNET',
                modelDisplayName: 'Claude Opus 5.5 (Medium)',
                contextUsed: 367_000,
                contextLimit: 256_000,
                totalOutputTokens: 2_000,
                totalToolCallOutputTokens: 0,
                usagePercent: 143.3,
                isEstimated: false,
                lastModelUsage: null,
                createdTime: mixedTs,
                lastUserInputTime: mixedTs,
                lastUserInputStepIndex: 1,
                lastModifiedTime: mixedTs,
                stepCount: 12,
                status: 'CASCADE_RUN_STATUS_IDLE',
                compressionDetected: false,
                checkpointCompressionDrop: 0,
                checkpointModel: '',
                hasGaps: false,
                estimatedDeltaSinceCheckpoint: 0,
                imageGenStepCount: 0,
                repositoryName: '',
                gitOriginUrl: '',
                branchName: '',
                gitRootUri: '',
            },
            sessionCostUsd: 99.99,
            modelConfigs: [],
            userInfo: null,
            antigravityPoolContexts: {
                gemini: { cascadeId: mixedCid, modelDisplayName: 'Gemini 4 Neon (High)', usedTokens: 275_000, limitTokens: 512_000, usagePercent: 53.7 },
                claude: { cascadeId: mixedCid, modelDisplayName: 'Claude Opus 5.5 (Medium)', usedTokens: 367_000, limitTokens: 256_000, usagePercent: 143.3 },
            },
            gmConversations: {
                [mixedCid]: {
                    cascadeId: mixedCid,
                    title: 'Mixed Session',
                    totalSteps: 12,
                    coveredSteps: 12,
                    coverageRate: 1,
                    checkpointSummaries: [],
                    calls: [
                        parseGMEntry({
                            executionId: 'g-1',
                            stepIndices: [1],
                            chatModel: {
                                model: 'gemini-4-neon-high',
                                modelDisplay: 'Gemini 4 Neon (High)',
                                responseModel: 'gemini-4-neon',
                                usage: { inputTokens: 1_000_000, outputTokens: 5_000 },
                                chatStartMetadata: { createdAt: new Date(nowMs - 60_000).toISOString() },
                                timeToFirstToken: '1.5s',
                                streamingDuration: '25s',
                            },
                        }),
                        parseGMEntry({
                            executionId: 'c-1',
                            stepIndices: [2],
                            chatModel: {
                                model: 'claude-opus-5-5',
                                modelDisplay: 'Claude Opus 5.5 (Medium)',
                                responseModel: 'claude-opus-5-5',
                                usage: { inputTokens: 20_000, outputTokens: 1_000 },
                                chatStartMetadata: { createdAt: mixedTs },
                                timeToFirstToken: '4.2s',
                                streamingDuration: '10s',
                            },
                        }),
                    ],
                },
            },
            now: nowMs,
            privacyMasked: false,
        });
        const gTokMatch = /data-shine-key="card:antigravity-gemini:tokens">([^<]+)</.exec(mixedTabs.overview);
        const cTokMatch = /data-shine-key="card:antigravity-claude:tokens">([^<]+)</.exec(mixedTabs.overview);
        const gSpeedMatch = /data-shine-key="card:antigravity-gemini:speed">([^<]+)</.exec(mixedTabs.overview);
        const cSpeedMatch = /data-shine-key="card:antigravity-claude:speed">([^<]+)</.exec(mixedTabs.overview);
        expect(gTokMatch?.[1]).toBe('1M');
        expect(cTokMatch?.[1]).toBe('21k');
        expect(gSpeedMatch?.[1]).not.toBe(cSpeedMatch?.[1]);

        const unlinkedTabs = buildMonitorTabsPayload({
            currentUsage: null,
            modelConfigs: [],
            userInfo: null,
            externalProviders: { ...multi, claudeCode: { ...multi.claudeCode, quota: null } },
            claudeBridgeStatus: {
                state: 'not_configured',
                command: null,
                bridgeScriptPath: '~/.claude/anticlaudex-statusline-bridge.mjs',
                settingsPath: '~/.claude/settings.json',
            },
            now: nowMs,
            privacyMasked: false,
        });
        expect(unlinkedTabs.models).toContain('providerQuickSetupBanner');
        expect(unlinkedTabs.overview).toContain('providerQuickSetupBanner');
        expect(tabs.models).toContain('Claude Code');
        expect(tabs.models).toContain('Codex (ChatGPT)');
        expect(tabs.requests).toContain('claude-code');
        expect(tabs.requests).toContain('codex');

        const doc = buildMonitorDocumentHtml({
            currentUsage: null,
            modelConfigs: [],
            userInfo: null,
            externalProviders: multi,
            now: nowMs,
            privacyMasked: false,
        });
        expect(doc).toContain('settings-providers');
        expect(doc).toContain('anticlaudex-statusline-bridge.mjs');
        expect(doc).toContain('id="providerFilterGroup"');
        expect(doc).toContain('id="setupClaudeBridgeBtn"');
        expect(doc).toContain('id="toggleEnableClaudeCode"');
        expect(doc).toContain('id="toggleEnableCodex"');

        manager.dispose();
    });

    it('filters dashboard tabs cleanly by dashboardProviderFilter (all / antigravity / claude-code / codex)', () => {
        const root = makeTempDir('acm-filter-');
        tempDirs.push(root);
        const claudeDir = path.join(root, '.claude');
        const codexDir = path.join(root, '.codex');
        fs.mkdirSync(path.join(claudeDir, 'projects', 'p1'), { recursive: true });
        fs.mkdirSync(path.join(codexDir, 'sessions'), { recursive: true });
        const nowMs = Date.UTC(2026, 11, 17, 10, 0, 0);

        fs.writeFileSync(path.join(claudeDir, 'projects', 'p1', 'c1.jsonl'), JSON.stringify({
            type: 'assistant',
            timestamp: '2026-12-17T09:58:00.000Z',
            sessionId: 'c1',
            cwd: 'f:\\Projects\\Demo',
            requestId: 'req_1',
            message: {
                model: 'claude-sonnet-5-5',
                usage: { input_tokens: 100, cache_read_input_tokens: 1000, cache_creation_input_tokens: 0, output_tokens: 200 },
            },
        }) + '\n', 'utf8');

        fs.writeFileSync(path.join(codexDir, 'sessions', 'rollout-1.jsonl'), [
            JSON.stringify({ timestamp: '2026-12-17T09:59:00.000Z', type: 'session_meta', payload: { id: 'x1', cwd: 'f:\\Projects\\Demo', context_window: 272000 } }),
            JSON.stringify({ timestamp: '2026-12-17T09:59:01.000Z', type: 'turn_context', payload: { model: 'gpt-5-codex' } }),
            JSON.stringify({
                timestamp: '2026-12-17T09:59:05.000Z',
                type: 'event_msg',
                payload: {
                    type: 'token_count',
                    info: {
                        total_token_usage: { input_tokens: 5000, cached_input_tokens: 1000, output_tokens: 200, total_tokens: 5200 },
                        last_token_usage: { input_tokens: 5000, cached_input_tokens: 1000, output_tokens: 200, total_tokens: 5200 },
                        model_context_window: 272000,
                    },
                    rate_limits: { primary: { used_percent: 20, window_minutes: 300, resets_at: Math.floor((nowMs + 3600_000) / 1000) } },
                },
            }),
        ].join('\n') + '\n', 'utf8');

        const multi = new ProviderAggregator().scan({
            enableClaudeCode: true,
            enableCodex: true,
            claudeHomeDir: claudeDir,
            codexHomeDir: codexDir,
            workspaceUris: ['f:\\Projects\\Demo'],
            nowMs,
        }, true);

        const codexOnly = buildMonitorTabsPayload({
            currentUsage: null,
            modelConfigs: [],
            userInfo: null,
            externalProviders: multi,
            providerFilter: 'codex',
            now: nowMs,
            privacyMasked: false,
        });
        expect(codexOnly.models).toContain('Codex (ChatGPT)');
        expect(codexOnly.models).not.toContain('Claude Code');
        expect(codexOnly.models).not.toContain('Sign in to Antigravity');
        expect(codexOnly.requests).toContain('codex');
        expect(codexOnly.requests).not.toContain('claude-code');
        expect(codexOnly.mastheadControls).toContain('data-provider-filter="codex"');

        const agyOnly = buildMonitorTabsPayload({
            currentUsage: null,
            modelConfigs: [],
            userInfo: null,
            externalProviders: multi,
            providerFilter: 'antigravity',
            now: nowMs,
            privacyMasked: false,
        });
        expect(agyOnly.models).not.toContain('external-provider-quotas');
        expect(agyOnly.requests).not.toContain('codex');
        expect(agyOnly.requests).not.toContain('claude-code');
    });

    it('safely installs, detects conflicts with backup, and cleanly disconnects Claude statusLine bridge', () => {
        const root = makeTempDir('acm-bridge-');
        tempDirs.push(root);
        const claudeDir = path.join(root, '.claude');
        fs.mkdirSync(claudeDir, { recursive: true });

        expect(inspectClaudeBridgeStatus({ claudeHomeDir: claudeDir }).state).toBe('not_configured');

        // Clean install preserving existing settings
        fs.writeFileSync(path.join(claudeDir, 'settings.json'), JSON.stringify({ theme: 'dark', model: 'sonnet' }), 'utf8');
        const res1 = setupClaudeStatuslineBridge({ claudeHomeDir: claudeDir });
        expect(res1.ok).toBe(true);
        expect(res1.status.state).toBe('connected');
        expect(fs.existsSync(res1.status.bridgeScriptPath)).toBe(true);
        const saved = JSON.parse(fs.readFileSync(path.join(claudeDir, 'settings.json'), 'utf8')) as Record<string, unknown>;
        expect(saved.theme).toBe('dark');
        expect(saved.model).toBe('sonnet');
        expect((saved.statusLine as Record<string, unknown>).command).toContain('anticlaudex-statusline-bridge.mjs');

        // Disconnect removes our bridge and preserves other keys
        const rem1 = removeClaudeStatuslineBridge({ claudeHomeDir: claudeDir });
        expect(rem1.ok).toBe(true);
        expect(rem1.status.state).toBe('not_configured');
        const afterRem = JSON.parse(fs.readFileSync(path.join(claudeDir, 'settings.json'), 'utf8')) as Record<string, unknown>;
        expect(afterRem.theme).toBe('dark');
        expect(afterRem.statusLine).toBeUndefined();

        // Conflict protection when user already has a custom statusLine
        fs.writeFileSync(path.join(claudeDir, 'settings.json'), JSON.stringify({
            statusLine: { type: 'command', command: 'echo my-custom-bar' },
        }), 'utf8');
        const conflictRes = setupClaudeStatuslineBridge({ claudeHomeDir: claudeDir });
        expect(conflictRes.ok).toBe(false);
        expect(conflictRes.conflict).toBe(true);
        expect(inspectClaudeBridgeStatus({ claudeHomeDir: claudeDir }).state).toBe('custom_existing');

        // Explicit force=true backs up and installs, then disconnect restores original custom statusLine
        const forcedRes = setupClaudeStatuslineBridge({ claudeHomeDir: claudeDir, force: true });
        expect(forcedRes.ok).toBe(true);
        expect(forcedRes.status.state).toBe('connected');
        const restored = removeClaudeStatuslineBridge({ claudeHomeDir: claudeDir });
        expect(restored.ok).toBe(true);
        expect(restored.status.state).toBe('custom_existing');
        expect(restored.status.command).toBe('echo my-custom-bar');
    });

    it('isolates Anticlaudex data folder, copies legacy Antigravity DB safely, and keeps Claude/Codex keys out of shared DB patches', () => {
        const root = makeTempDir('acm-storage-');
        tempDirs.push(root);
        const fakeAppData = path.join(root, 'AppData', 'Roaming');
        const ownDir = resolveAnticlaudexDataDir('win32', { APPDATA: fakeAppData }, () => root);
        const legacyDir = resolveLegacyAntigravityDataDir('win32', { APPDATA: fakeAppData }, () => root);
        expect(ownDir).toBe(path.join(fakeAppData, 'Anticlaudex'));
        expect(legacyDir).toBe(path.join(fakeAppData, 'Antigravity Context Monitor'));
        expect(detectLegacyAntigravityState(legacyDir).exists).toBe(false);

        // Seed legacy DB + telemetry-v2 + transient .lock/.tmp files
        fs.mkdirSync(path.join(legacyDir, 'telemetry-v2'), { recursive: true });
        fs.writeFileSync(path.join(legacyDir, 'state-v1.json'), JSON.stringify({
            version: 1,
            global: { cachedPlanName: 'Pro', dailyStoreState: { version: 1, records: {} } },
            workspaces: {},
        }), 'utf8');
        fs.writeFileSync(path.join(legacyDir, 'state-v1.json.lock'), '123', 'utf8');
        fs.writeFileSync(path.join(legacyDir, 'telemetry-v2', 'control.json'), '{"version":1}', 'utf8');
        fs.writeFileSync(path.join(legacyDir, 'telemetry-v2', 'control.json.tmp-99'), 'stale', 'utf8');

        const detected = detectLegacyAntigravityState(legacyDir);
        expect(detected.exists).toBe(true);
        expect(detected.hasTelemetryV2).toBe(true);

        const copyRes = copyLegacyStateToAnticlaudex(legacyDir, ownDir);
        expect(copyRes.ok).toBe(true);
        expect(copyRes.copiedShards).toBe(1); // Skips .tmp-99 and .lock
        expect(fs.existsSync(path.join(ownDir, 'state-v1.json'))).toBe(true);
        expect(fs.existsSync(path.join(ownDir, 'telemetry-v2', 'control.json'))).toBe(true);
        expect(fs.existsSync(path.join(ownDir, 'telemetry-v2', 'control.json.tmp-99'))).toBe(false);

        // Verify shared-mode protection: Claude/Codex keys are stripped from shared appSettings patch
        const split = splitAnticlaudexProviderPatch({
            pollingInterval: 10,
            enableClaudeCode: false,
            enableCodex: true,
            claudeHomeDir: 'C:\\custom\\.claude',
            codexHomeDir: 'C:\\custom\\.codex',
            dashboardProviderFilter: 'codex',
        });
        expect(split.sharedPatch).toEqual({ pollingInterval: 10 });
        expect(split.providerPatch).toEqual({
            enableClaudeCode: false,
            enableCodex: true,
            claudeHomeDir: 'C:\\custom\\.claude',
            codexHomeDir: 'C:\\custom\\.codex',
            dashboardProviderFilter: 'codex',
        });

        writeStoragePrefs({ mode: 'shared', promptHandled: true }, ownDir);
        updateStoredProviderPrefs(split.providerPatch, ownDir);
        const loadedPrefs = readStoragePrefs(ownDir);
        expect(loadedPrefs?.mode).toBe('shared');
        expect(loadedPrefs?.providerPrefs?.claudeHomeDir).toBe('C:\\custom\\.claude');
        expect(loadedPrefs?.providerPrefs?.dashboardProviderFilter).toBe('codex');
    });

    it('preserves Codex rate limits when a subsequent null limit_id=premium ping arrives and falls back to 7d when 5h expired', () => {
        const root = makeTempDir('acm-codex-null-rl-');
        tempDirs.push(root);
        const codexDir = path.join(root, '.codex');
        fs.mkdirSync(path.join(codexDir, 'sessions'), { recursive: true });
        const nowMs = Date.parse('2026-12-17T12:36:00.000Z');
        const expired5hSec = Math.floor((nowMs - 3600_000) / 1000);
        const active7dSec = Math.floor((nowMs + 6 * 86400_000) / 1000);

        fs.writeFileSync(path.join(codexDir, 'sessions', 'rollout-1.jsonl'), [
            JSON.stringify({ timestamp: '2026-12-17T02:45:43.000Z', type: 'session_meta', payload: { id: 'c1', cwd: 'f:\\Demo' } }),
            JSON.stringify({
                timestamp: '2026-12-17T02:45:43.704Z',
                type: 'event_msg',
                payload: {
                    type: 'token_count',
                    rate_limits: {
                        limit_id: 'codex',
                        plan_type: 'plus',
                        primary: { used_percent: 100, window_minutes: 300, resets_at: expired5hSec },
                        secondary: { used_percent: 15, window_minutes: 10080, resets_at: active7dSec },
                    },
                },
            }),
            JSON.stringify({
                timestamp: '2026-12-17T02:45:49.189Z',
                type: 'event_msg',
                payload: {
                    type: 'token_count',
                    rate_limits: {
                        limit_id: 'premium',
                        plan_type: 'plus',
                        primary: null,
                        secondary: null,
                    },
                },
            }),
        ].join('\n') + '\n', 'utf8');

        const scan = new CodexScanner().scan({ codexHomeDir: codexDir, nowMs });
        expect(scan.quota?.fiveHour?.remainingPercent).toBe(100);
        expect(scan.quota?.fiveHour?.usedPercent).toBe(0);
        expect(scan.quota?.fiveHour?.resetAtMs).toBeNull();
        expect(scan.quota?.weekly?.remainingPercent).toBe(85);
    });

    it('reads live Claude Code cachedUsageUtilization from .claude.json, respects freshness over bridge, and filters expired windows', () => {
        const root = makeTempDir('acm-claude-cache-');
        tempDirs.push(root);
        const claudeDir = path.join(root, '.claude');
        fs.mkdirSync(claudeDir, { recursive: true });
        const nowMs = Date.parse('2026-12-17T12:38:00.000Z');

        // Write an older bridge file (used 50%)
        fs.writeFileSync(path.join(claudeDir, 'anticlaudex-quota.json'), JSON.stringify({
            updatedAtMs: nowMs - 600_000,
            rateLimits: {
                five_hour: { used_percentage: 50, resets_at: Math.floor((nowMs + 3600_000) / 1000) },
                seven_day: { used_percentage: 40, resets_at: Math.floor((nowMs + 5 * 86400_000) / 1000) },
            },
        }), 'utf8');

        // Write a newer ~/.claude.json cachedUsageUtilization (as written by anthropic.claude-code IDE plugin)
        fs.writeFileSync(path.join(root, '.claude.json'), JSON.stringify({
            cachedUsageUtilization: {
                fetchedAtMs: nowMs - 10_000,
                utilization: {
                    five_hour: { utilization: 16, utilization_precise: 15.7, resets_at: '2026-12-17T13:20:00+00:00' },
                    seven_day: { utilization: 36, utilization_precise: 35.8, resets_at: '2026-12-23T17:00:00+00:00' },
                    limits: [
                        { kind: 'session', percent: 16, resets_at: '2026-12-17T13:20:00+00:00' },
                        { kind: 'weekly_all', percent: 36, resets_at: '2026-12-23T17:00:00+00:00' },
                    ],
                },
            },
        }), 'utf8');

        const scanner = new ClaudeCodeScanner();
        const freshScan = scanner.scan({ claudeHomeDir: claudeDir, nowMs });
        expect(freshScan.available).toBe(true);
        expect(freshScan.quota?.source).toBe('live');
        expect(freshScan.quota?.fiveHour?.remainingPercent).toBe(84);
        expect(freshScan.quota?.weekly?.remainingPercent).toBe(64);
        expect(freshScan.quota?.fiveHour?.resetAtMs).toBe(Date.parse('2026-12-17T13:20:00+00:00'));

        // Verify limits[] fallback + expired 5h window filtering after passing 13:20Z
        const laterMs = Date.parse('2026-12-17T13:25:00.000Z');
        const nextBridgeFile = path.join(claudeDir, 'anticlaudex-quota.json');
        fs.rmSync(nextBridgeFile, { force: true });
        fs.writeFileSync(path.join(root, '.claude.json'), JSON.stringify({
            cachedUsageUtilization: {
                fetchedAtMs: laterMs - 5000,
                utilization: {
                    limits: [
                        { kind: 'session', percent: 16, resets_at: '2026-12-17T13:20:00+00:00' },
                        { kind: 'weekly_all', percent: 36, resets_at: '2026-12-23T17:00:00+00:00' },
                    ],
                },
            },
        }), 'utf8');
        const cachedAfterEdit = scanner.scan({ claudeHomeDir: claudeDir, nowMs: laterMs });
        expect(cachedAfterEdit.quota?.fiveHour?.remainingPercent).toBe(100);
        expect(cachedAfterEdit.quota?.fiveHour?.usedPercent).toBe(0);
        expect(cachedAfterEdit.quota?.fiveHour?.resetAtMs).toBeNull();
        expect(cachedAfterEdit.quota?.weekly?.remainingPercent).toBe(64);
    });

    it('resolves Claude Code auto-compact window thresholds (settings.json / override / native basis) and tracks running + unread across all 4 agents', () => {
        const root = makeTempDir('acm-compact-activity-');
        tempDirs.push(root);
        const claudeDir = path.join(root, '.claude');
        const codexDir = path.join(root, '.codex');
        const sessProj = path.join(claudeDir, 'projects', 'demo');
        const sessStatusDir = path.join(claudeDir, 'sessions');
        const codexSessDir = path.join(codexDir, 'sessions');
        fs.mkdirSync(sessProj, { recursive: true });
        fs.mkdirSync(sessStatusDir, { recursive: true });
        fs.mkdirSync(codexSessDir, { recursive: true });

        const nowMs = Date.parse('2026-12-17T15:00:00.000Z');
        fs.writeFileSync(path.join(claudeDir, 'settings.json'), JSON.stringify({
            modelSettings: {
                'claude-opus-5-5': { autoCompactWindow: 256_000 },
            },
        }), 'utf8');
        fs.writeFileSync(path.join(sessProj, 'c1.jsonl'), [
            JSON.stringify({
                timestamp: '2026-12-17T14:58:00.000Z',
                sessionId: 'claude-c1',
                cwd: 'f:\\Demo',
                type: 'api-request',
                params: { model: 'claude-opus-5-5', betas: ['context-1m-2025-08-07'] },
            }),
            JSON.stringify({
                timestamp: '2026-12-17T14:59:00.000Z',
                sessionId: 'claude-c1',
                type: 'assistant',
                message: {
                    id: 'm1',
                    model: 'claude-opus-5-5',
                    stop_reason: 'tool_use',
                    usage: { input_tokens: 128_000, output_tokens: 500, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
                },
            }),
        ].join('\n') + '\n', 'utf8');
        fs.writeFileSync(path.join(sessStatusDir, '99999.json'), JSON.stringify({
            pid: 99999,
            sessionId: 'claude-c1',
            status: 'running',
            statusUpdatedAt: nowMs - 2000,
        }), 'utf8');

        const claudeScanner = new ClaudeCodeScanner();
        const compactScan = claudeScanner.scan({ claudeHomeDir: claudeDir, nowMs, checkProcessAlive: false });
        expect(compactScan.isRunning).toBe(true);
        expect(compactScan.activeSession?.limitTokens).toBe(256_000);
        expect(compactScan.activeSession?.nativeLimitTokens).toBe(1_000_000);
        expect(compactScan.activeSession?.usagePercent).toBeCloseTo(128_500 / 256_000 * 100, 2);

        const nativeScan = claudeScanner.scan({ claudeHomeDir: claudeDir, nowMs, contextPctBasis: 'native', checkProcessAlive: false });
        expect(nativeScan.activeSession?.limitTokens).toBe(1_000_000);

        const overrideScan = claudeScanner.scan({ claudeHomeDir: claudeDir, nowMs, compactWindowTokens: 512_000, checkProcessAlive: false });
        expect(overrideScan.activeSession?.limitTokens).toBe(512_000);

        // Codex task_started -> running -> task_complete
        const codexFile = path.join(codexSessDir, 'rollout-live.jsonl');
        fs.writeFileSync(codexFile, [
            JSON.stringify({ timestamp: '2026-12-17T14:58:00.000Z', type: 'session_meta', payload: { id: 'cx-1', cwd: 'f:\\Demo' } }),
            JSON.stringify({ timestamp: '2026-12-17T14:59:30.000Z', type: 'event_msg', payload: { type: 'task_started' } }),
        ].join('\n') + '\n', 'utf8');
        const codexScanner = new CodexScanner();
        const cxRunning = codexScanner.scan({ codexHomeDir: codexDir, nowMs });
        expect(cxRunning.isRunning).toBe(true);

        // Track warm-up + transitions across all 4 agents
        const tracker = new AgentActivityTracker();
        tracker.updateAntigravity({
            trajectories: [
                { cascadeId: 'g1', isRunning: true, stepCount: 3, pool: 'gemini' },
                { cascadeId: 'c1', isRunning: false, stepCount: 2, pool: 'premium' },
            ],
            activeViewedCascadeId: 'c1',
            windowFocused: true,
        });
        tracker.updateExternal({
            snapshot: { provider: 'claude-code', isRunning: true, lastCompletedAtMs: null },
            isTabFocused: false,
            windowFocused: true,
        });
        tracker.updateExternal({
            snapshot: { provider: 'codex', isRunning: true, lastCompletedAtMs: null },
            isTabFocused: false,
            windowFocused: true,
        });
        expect(tracker.getState()['antigravity-gemini']?.isRunning).toBe(true);
        expect(tracker.getState()['antigravity-gemini']?.unreadCompleted).toBe(0);
        expect(tracker.getState()['claude-code']?.isRunning).toBe(true);
        expect(tracker.getState().codex?.isRunning).toBe(true);

        // Gemini completes while user is still viewing c1 (not g1), Codex completes while tab not focused -> unread = 1
        fs.appendFileSync(codexFile, JSON.stringify({
            timestamp: '2026-12-17T15:00:05.000Z',
            type: 'event_msg',
            payload: { type: 'task_complete' },
        }) + '\n', 'utf8');
        const cxDone = codexScanner.scan({ codexHomeDir: codexDir, nowMs: nowMs + 6000 });
        expect(cxDone.isRunning).toBe(false);
        expect(cxDone.lastCompletedAtMs).toBe(Date.parse('2026-12-17T15:00:05.000Z'));

        tracker.updateAntigravity({
            trajectories: [
                { cascadeId: 'g1', isRunning: false, stepCount: 4, pool: 'gemini' },
                { cascadeId: 'c1', isRunning: false, stepCount: 2, pool: 'premium' },
            ],
            activeViewedCascadeId: 'c1',
            windowFocused: true,
        });
        tracker.updateExternal({
            snapshot: { provider: 'codex', isRunning: false, lastCompletedAtMs: cxDone.lastCompletedAtMs ?? null },
            isTabFocused: false,
            windowFocused: true,
        });
        expect(tracker.getState()['antigravity-gemini']?.unreadCompleted).toBe(1);
        expect(tracker.getState().codex?.unreadCompleted).toBe(1);

        // Opening/focusing g1 and Codex tab clears unread badges
        tracker.updateAntigravity({
            trajectories: [
                { cascadeId: 'g1', isRunning: false, stepCount: 4, pool: 'gemini' },
                { cascadeId: 'c1', isRunning: false, stepCount: 2, pool: 'premium' },
            ],
            activeViewedCascadeId: 'g1',
            windowFocused: true,
        });
        tracker.markViewedExternal('codex');
        expect(tracker.getState()['antigravity-gemini']?.unreadCompleted).toBe(0);
        expect(tracker.getState().codex?.unreadCompleted).toBe(0);

        // Tab classification skips Anticlaudex's own panel
        expect(classifyTabAsExternalProvider('Anticlaudex', 'webview')).toBeNull();
        expect(classifyTabAsExternalProvider('Claude Code', 'webviewPanel')).toBe('claude-code');
        expect(classifyTabAsExternalProvider('Codex', 'webviewPanel')).toBe('codex');
    });

    it('scans per-provider cache sizes (Antigravity, Claude Code, Codex) and renders 5h/7d dual percentages + MB badges', () => {
        const root = makeTempDir('acm-cache-dual-');
        tempDirs.push(root);
        const agyRoot = path.join(root, '.gemini', 'antigravity');
        const claudeDir = path.join(root, '.claude');
        const codexDir = path.join(root, '.codex');
        fs.mkdirSync(path.join(agyRoot, 'brain'), { recursive: true });
        fs.mkdirSync(path.join(agyRoot, 'conversations'), { recursive: true });
        fs.mkdirSync(path.join(claudeDir, 'projects'), { recursive: true });
        fs.mkdirSync(path.join(codexDir, 'sessions'), { recursive: true });

        fs.writeFileSync(path.join(agyRoot, 'brain', 'b.bin'), Buffer.alloc(2 * 1024 * 1024));
        fs.writeFileSync(path.join(agyRoot, 'conversations', 'c.pb'), Buffer.alloc(4 * 1024 * 1024));
        fs.writeFileSync(path.join(claudeDir, 'projects', 'p.jsonl'), Buffer.alloc(3 * 1024 * 1024));
        fs.writeFileSync(path.join(codexDir, 'sessions', 's.jsonl'), Buffer.alloc(5 * 1024 * 1024));

        const scanner = new ProviderCacheSizeScanner();
        const sizes = scanner.scan({ antigravityRoot: agyRoot, claudeHomeDir: claudeDir, codexHomeDir: codexDir, nowMs: 1000 });
        expect(sizes.antigravityBrainBytes).toBe(2 * 1024 * 1024);
        expect(sizes.antigravityChatsBytes).toBe(4 * 1024 * 1024);
        expect(sizes.antigravityBytes).toBe(6 * 1024 * 1024);
        expect(sizes.claudeCodeBytes).toBe(3 * 1024 * 1024);
        expect(sizes.codexBytes).toBe(5 * 1024 * 1024);
        expect(formatCacheSizeMb(sizes.antigravityBytes, 'compact')).toBe('6.0MB');

        const createSpy = vi.spyOn(vscode.window, 'createStatusBarItem');
        const manager = new StatusBarManager();
        manager.setProviderCacheSizes(sizes);
        const nowMs = Date.now();
        manager.setQuotaSummary({
            groups: [
                {
                    pool: 'gemini',
                    displayName: 'Gemini Models',
                    fiveHour: { bucketId: 'g-5h', window: '5h', displayName: '5h', remainingFraction: 0.71, resetTime: new Date(nowMs + 3 * 3600_000 + 37 * 60_000).toISOString(), resetAt: nowMs + 3 * 3600_000 + 37 * 60_000 },
                    weekly: { bucketId: 'g-7d', window: '7d', displayName: '7d', remainingFraction: 0.79, resetTime: new Date(nowMs + 6 * 86400_000).toISOString(), resetAt: nowMs + 6 * 86400_000 },
                    buckets: [],
                },
                {
                    pool: 'premium',
                    displayName: 'Claude / GPT',
                    fiveHour: { bucketId: 'c-5h', window: '5h', displayName: '5h', remainingFraction: 1, resetTime: null, resetAt: null },
                    weekly: { bucketId: 'c-7d', window: '7d', displayName: '7d', remainingFraction: 1, resetTime: null, resetAt: null },
                    buckets: [],
                },
            ],
        });
        manager.showNoConversation('512k', 'MODEL_PLACEHOLDER_M535');
        const item = createSpy.mock.results[0].value as vscode.StatusBarItem;
        // Default shows 5h quota & reset only (not 5h/7d pair), and cache sizes live in hover tooltip only
        expect(item.text).toContain('🟢 Gemini 71%');
        expect(item.text).not.toContain('71%/79%');
        expect(item.text).not.toContain('6.0MB');
        expect(item.text).not.toContain('$(database)');
        const initialItems = createSpy.mock.results.map(r => r.value as vscode.StatusBarItem);
        const claudeAgyItem = initialItems.find(i => i.text.includes('🟢 Claude 100%'));
        expect(claudeAgyItem).toBeDefined();
        expect(claudeAgyItem).not.toBe(item);
        const hoverMd = (item.tooltip as vscode.MarkdownString).value;
        expect(hoverMd).toContain('Antigravity **6.0 MB**');
        expect(hoverMd).toContain('Codex **5.0 MB**');
        expect(hoverMd).toContain('Claude Code **3.0 MB**');

        // Separate Antigravity Gemini & Claude contexts render in their own separate StatusBarItems
        manager.setAntigravityPoolContexts({
            gemini: { usedTokens: 120_000, limitTokens: 512_000, usagePercent: 23.4 },
            claude: { usedTokens: 40_000, limitTokens: 200_000, usagePercent: 20 },
        }, nowMs);
        manager.update({
            model: 'MODEL_PLACEHOLDER_M535',
            modelDisplayName: 'Gemini 4 Neon',
            contextUsed: 120_000,
            contextLimit: 512_000,
            usagePercent: 23.4,
            cascadeId: 'c-agy-ctx',
            title: 'Active AGY',
            stepCount: 5,
            isEstimated: false,
            lastModifiedTime: new Date(nowMs).toISOString(),
            status: 'CASCADE_RUN_STATUS_IDLE',
            totalOutputTokens: 1000,
            totalToolCallOutputTokens: 0,
            lastModelUsage: null,
            estimatedDeltaSinceCheckpoint: 0,
            imageGenStepCount: 0,
            compressionDetected: false,
            checkpointCount: 0,
            hasGaps: true, // measured despite gaps -> must NOT append stray $(warning)
        } as unknown as Parameters<StatusBarManager['update']>[0]);
        const separateItems = createSpy.mock.results.map(r => r.value as vscode.StatusBarItem);
        expect(item.text).toContain('🟢 Gemini 71%');
        expect(item.text).not.toContain('120k/512k');
        const geminiCtxItem = separateItems.find(s => s.text.includes('120k/512k'));
        const claudeAgyCtxItem = separateItems.find(s => s.text.includes('40k/200k'));
        expect(geminiCtxItem).toBeDefined();
        expect(claudeAgyCtxItem).toBeDefined();
        expect(claudeAgyCtxItem).not.toBe(claudeAgyItem);
        expect(separateItems.map(s => s.text).join(' ')).not.toContain('$(warning)');
        expect(item.backgroundColor).toBeUndefined();

        // Weekly limit <= 10% switches status bar pill to show weekly (7d) instead of 5h and highlights ONLY that pill red
        manager.setQuotaSummary({
            groups: [
                {
                    pool: 'gemini',
                    displayName: 'Gemini Models',
                    fiveHour: { bucketId: 'g-5h', window: '5h', displayName: '5h', remainingFraction: 0.90, resetTime: new Date(nowMs + 2 * 3600_000).toISOString(), resetAt: nowMs + 2 * 3600_000 },
                    weekly: { bucketId: 'g-7d', window: '7d', displayName: '7d', remainingFraction: 0.08, resetTime: new Date(nowMs + 3 * 86400_000).toISOString(), resetAt: nowMs + 3 * 86400_000 },
                    buckets: [],
                },
                {
                    pool: 'premium',
                    displayName: 'Claude / GPT',
                    fiveHour: { bucketId: 'c-5h', window: '5h', displayName: '5h', remainingFraction: 1, resetTime: null, resetAt: null },
                    weekly: { bucketId: 'c-7d', window: '7d', displayName: '7d', remainingFraction: 1, resetTime: null, resetAt: null },
                    buckets: [],
                },
            ],
        });
        manager.showNoConversation('512k', 'MODEL_PLACEHOLDER_M535');
        const wkItems = createSpy.mock.results.map(r => r.value as vscode.StatusBarItem);
        expect(wkItems[0].text).toContain('🔴 Gemini 7d 8%');
        expect(wkItems[0].text).not.toContain('90%');
        expect((wkItems[0].backgroundColor as { id?: string } | undefined)?.id).toBe('statusBarItem.errorBackground');
        const healthyTail = wkItems.find(s => s.text.includes('🟢 Claude 100%'));
        expect(healthyTail?.backgroundColor).toBeUndefined();

        // Critical Gemini context (96%) highlights ONLY Gemini context token in red, leaving healthy quotas gray
        manager.setQuotaSummary({
            groups: [
                {
                    pool: 'gemini',
                    displayName: 'Gemini Models',
                    fiveHour: { bucketId: 'g-5h', window: '5h', displayName: '5h', remainingFraction: 0.71, resetTime: new Date(nowMs + 3 * 3600_000).toISOString(), resetAt: nowMs + 3 * 3600_000 },
                    weekly: { bucketId: 'g-7d', window: '7d', displayName: '7d', remainingFraction: 0.79, resetTime: new Date(nowMs + 6 * 86400_000).toISOString(), resetAt: nowMs + 6 * 86400_000 },
                    buckets: [],
                },
                {
                    pool: 'premium',
                    displayName: 'Claude / GPT',
                    fiveHour: { bucketId: 'c-5h', window: '5h', displayName: '5h', remainingFraction: 1, resetTime: null, resetAt: null },
                    weekly: { bucketId: 'c-7d', window: '7d', displayName: '7d', remainingFraction: 1, resetTime: null, resetAt: null },
                    buckets: [],
                },
            ],
        });
        manager.setAntigravityPoolContexts({
            gemini: { usedTokens: 492_000, limitTokens: 512_000, usagePercent: 96.1 },
            claude: { usedTokens: 40_000, limitTokens: 200_000, usagePercent: 20 },
        }, nowMs);
        const splitItems = createSpy.mock.results.map(r => r.value as vscode.StatusBarItem);
        expect(splitItems[0].backgroundColor).toBeUndefined();
        expect(splitItems[0].text).toContain('🟢 Gemini 71%');
        const redCtxItem = splitItems.find(s => s.text.includes('492k/512k'));
        expect((redCtxItem?.backgroundColor as { id?: string } | undefined)?.id).toBe('statusBarItem.errorBackground');
        const tailGrayItem = splitItems.find(s => s.text.includes('🟢 Claude 100%'));
        expect(tailGrayItem?.backgroundColor).toBeUndefined();

        // Expired 5h reset stays on 5h ("Reset…") instead of flipping to non-critical 7d 46%
        manager.setQuotaSummary({
            groups: [
                {
                    pool: 'gemini',
                    displayName: 'Gemini Models',
                    fiveHour: { bucketId: 'g-5h', window: '5h', displayName: '5h', remainingFraction: 0.0, resetTime: new Date(nowMs - 5_000).toISOString(), resetAt: nowMs - 5_000 },
                    weekly: { bucketId: 'g-7d', window: '7d', displayName: '7d', remainingFraction: 0.46, resetTime: new Date(nowMs + 6 * 86400_000).toISOString(), resetAt: nowMs + 6 * 86400_000 },
                    buckets: [],
                },
                {
                    pool: 'premium',
                    displayName: 'Claude / GPT',
                    fiveHour: { bucketId: 'c-5h', window: '5h', displayName: '5h', remainingFraction: 0.5, resetTime: new Date(nowMs + 4 * 3600_000).toISOString(), resetAt: nowMs + 4 * 3600_000 },
                    weekly: { bucketId: 'c-7d', window: '7d', displayName: '7d', remainingFraction: 0.5, resetTime: new Date(nowMs + 6 * 86400_000).toISOString(), resetAt: nowMs + 6 * 86400_000 },
                    buckets: [],
                },
            ],
        });
        manager.showNoConversation('512k', 'MODEL_PLACEHOLDER_M535');
        const resetItems = createSpy.mock.results.map(r => r.value as vscode.StatusBarItem);
        expect(resetItems[0].text).toContain('Gemini Reset…');
        expect(resetItems[0].text).not.toContain('7d 46%');
        manager.dispose();
    });

    it('detects Claude Code compact threshold from /autocompact JSONL commands and tengu_glimmering_blanket feature flags', () => {
        const tmpRoot = makeTempDir('acm-claude-ac-');
        const claudeDir = path.join(tmpRoot, '.claude');
        const projDir = path.join(claudeDir, 'projects', 'proj-ac');
        fs.mkdirSync(projDir, { recursive: true });
        const nowIso = '2026-12-17T15:30:00.000Z';
        const nowMs = Date.parse(nowIso);

        // 1) Feature flag default (400k) when autoCompactWindowsCache is null
        fs.writeFileSync(path.join(tmpRoot, '.claude.json'), JSON.stringify({
            autoCompactWindowsCache: null,
            cachedFeatureFlags: {
                tengu_glimmering_blanket: {
                    windows: { 'claude-opus-5-5': 400_000 },
                },
            },
        }), 'utf8');

        const sessPath = path.join(projDir, 'sess-ac.jsonl');
        fs.writeFileSync(sessPath, [
            JSON.stringify({
                type: 'api-request',
                sessionId: 'sess-ac',
                cwd: 'f:/work/app',
                timestamp: nowIso,
                params: { model: 'claude-opus-5-5', betas: ['context-1m-2025-08-07'] },
            }),
            JSON.stringify({
                type: 'assistant',
                sessionId: 'sess-ac',
                requestId: 'req-1',
                timestamp: nowIso,
                message: {
                    model: 'claude-opus-5-5',
                    stop_reason: 'end_turn',
                    usage: { input_tokens: 100_000, output_tokens: 2_000 },
                    content: [{ type: 'text', text: 'ok' }],
                },
            }),
        ].join('\n') + '\n', 'utf8');

        const scanner = new ClaudeCodeScanner();
        const resFlag = scanner.scan({ claudeHomeDir: claudeDir, nowMs, checkProcessAlive: false });
        expect(resFlag.activeSession?.limitTokens).toBe(400_000);
        expect(resFlag.activeSession?.nativeLimitTokens).toBe(1_000_000);

        // 2) User runs `/autocompact 256k` in session JSONL -> overrides feature default to 256k
        fs.appendFileSync(sessPath, JSON.stringify({
            type: 'user',
            sessionId: 'sess-ac',
            timestamp: '2026-12-17T15:31:00.000Z',
            message: {
                role: 'user',
                content: '<command-name>/autocompact</command-name>\n<command-args>256k</command-args>',
            },
        }) + '\n', 'utf8');
        scanner.clearCache();
        const resCmd = scanner.scan({ claudeHomeDir: claudeDir, nowMs: nowMs + 60_000, checkProcessAlive: false });
        expect(resCmd.activeSession?.limitTokens).toBe(256_000);
        expect(resCmd.activeSession?.compactLimitTokens).toBe(256_000);
    });

    it('extracts cross-AI transfer briefs from Antigravity, Claude Code, and Codex with secret redaction', () => {
        const tmpRoot = makeTempDir('acm-xfer-');
        tempDirs.push(tmpRoot);

        // Secret redaction check (use synthetic test strings)
        const syntheticKey = 'sk-proj-' + 'abcdefghijklmnopqrstuvwxyz123456';
        const syntheticOvsx = 'ovsxat_' + 'abcdefghijklmnopqrstuvwxyz123456';
        const redacted = redactSecretsFromText(`token=${syntheticKey} publish=${syntheticOvsx}`);
        expect(redacted).not.toContain(syntheticKey);
        expect(redacted).not.toContain(syntheticOvsx);
        expect(redacted).toContain('[REDACTED]');

        // 1) Antigravity transfer extraction
        const agyCtx = extractAntigravityTransferContext({
            usage: {
                title: 'Anticlaudex UI Polish',
                cascadeId: 'cid-99',
                model: 'MODEL_PLACEHOLDER_M535',
                modelDisplayName: 'Gemini 4 Neon',
                contextUsed: 120_000,
                contextLimit: 512_000,
                usagePercent: 23.4,
                stepCount: 2,
                isEstimated: false,
                lastModifiedTime: '2026-12-17T17:00:00.000Z',
                status: 'CASCADE_RUN_STATUS_IDLE',
                totalOutputTokens: 1000,
                totalToolCallOutputTokens: 0,
                lastModelUsage: null,
                estimatedDeltaSinceCheckpoint: 0,
                imageGenStepCount: 0,
                compressionDetected: false,
                _fetchedSteps: [
                    {
                        type: 'CORTEX_STEP_TYPE_USER_INPUT',
                        userInput: { items: [{ text: 'Add compact and cross-AI transfer buttons to tooltip' }] },
                    },
                    {
                        type: 'CORTEX_STEP_TYPE_PLANNER_RESPONSE',
                        plannerResponse: { response: `Implemented buttons in src/statusbar.ts with key ${syntheticKey}` },
                    },
                ],
            } as unknown as Parameters<typeof extractAntigravityTransferContext>[0]['usage'],
            workspacePath: 'f:/Android/StudioProjects/chifty/Anticlaudex',
            openEditorFiles: ['src/statusbar.ts', 'src/extension.ts'],
        });
        expect(agyCtx.sourceProvider).toBe('antigravity');
        expect(agyCtx.recentUserPrompts[0]).toContain('Add compact');
        expect(agyCtx.latestAssistantSummaries[0]).toContain('[REDACTED]');
        expect(agyCtx.latestAssistantSummaries[0]).not.toContain(syntheticKey);
        const agyToCodex = buildCrossAiTransferPrompt({ source: agyCtx, targetProvider: 'codex' });
        expect(agyToCodex).toContain('# Context Transfer: Antigravity (Gemini / Claude) → Codex (ChatGPT)');
        expect(agyToCodex).toContain('`src/statusbar.ts`');
        expect(agyToCodex).toContain('120k / 512k');

        // 1b) Antigravity local transcript.jsonl extraction (when _fetchedSteps is absent)
        const agyRoot = path.join(tmpRoot, 'antigravity');
        const transcriptDir = path.join(agyRoot, 'brain', 'cid-live', '.system_generated', 'logs');
        fs.mkdirSync(transcriptDir, { recursive: true });
        fs.writeFileSync(path.join(transcriptDir, 'transcript.jsonl'), [
            JSON.stringify({
                step_index: 10,
                source: 'SYSTEM',
                type: 'CHECKPOINT',
                content: '# Resuming from a compaction\n\n# Previous Session Summary\nBuilt multi-AI statusbar and hover tooltip.',
            }),
            JSON.stringify({
                step_index: 11,
                source: 'USER_EXPLICIT',
                type: 'USER_INPUT',
                content: '<USER_REQUEST>\nMove compact and transfer buttons next to each AI name\n</USER_REQUEST>\n<ADDITIONAL_METADATA>ignored</ADDITIONAL_METADATA>',
            }),
            JSON.stringify({
                step_index: 12,
                source: 'MODEL',
                type: 'PLANNER_RESPONSE',
                content: `Updated per-AI action icons in src/statusbar.ts (secret=${syntheticKey}).`,
                tool_calls: [{ name: 'edit_file', args: { Path: '"f:/Android/StudioProjects/chifty/Anticlaudex/src/statusbar.ts"' } }],
            }),
        ].join('\n') + '\n', 'utf8');
        const agyDiskCtx = extractAntigravityTransferContext({
            usage: {
                title: 'Live AGY',
                cascadeId: 'cid-live',
                model: 'MODEL_PLACEHOLDER_M535',
                modelDisplayName: 'Gemini 4 Neon',
                contextUsed: 98_000,
                contextLimit: 512_000,
                usagePercent: 19.2,
                stepCount: 12,
                isEstimated: false,
                lastModifiedTime: '2026-12-17T17:35:00.000Z',
                status: 'CASCADE_RUN_STATUS_IDLE',
                totalOutputTokens: 1000,
                totalToolCallOutputTokens: 0,
                lastModelUsage: null,
                estimatedDeltaSinceCheckpoint: 0,
                imageGenStepCount: 0,
                compressionDetected: false,
            } as unknown as Parameters<typeof extractAntigravityTransferContext>[0]['usage'],
            workspacePath: 'f:/Android/StudioProjects/chifty/Anticlaudex',
            antigravityRoots: [agyRoot],
        });
        expect(agyDiskCtx.checkpointSummary).toContain('Built multi-AI statusbar');
        expect(agyDiskCtx.recentUserPrompts).toEqual(['Move compact and transfer buttons next to each AI name']);
        expect(agyDiskCtx.latestAssistantSummaries[0]).toContain('[REDACTED]');
        expect(agyDiskCtx.latestAssistantSummaries[0]).not.toContain(syntheticKey);
        expect(agyDiskCtx.touchedFiles).toContain('src/statusbar.ts');
        const diskBrief = buildCrossAiTransferPrompt({ source: agyDiskCtx, targetProvider: 'codex' });
        expect(diskBrief).toContain('## Session Summary (Prior Compaction)');
        expect(diskBrief).toContain('## Recent User Requests');
        expect(diskBrief).toContain('## Latest Progress & Conclusions');
        expect(diskBrief).toContain('## Relevant / Modified Files');
        expect(diskBrief).toContain('**Full Local Transcript**');

        // 2) Claude Code JSONL transfer extraction
        const claudeFile = path.join(tmpRoot, 'claude-sess.jsonl');
        fs.writeFileSync(claudeFile, [
            JSON.stringify({
                type: 'user',
                sessionId: 'cl-1',
                cwd: 'f:/work/demo',
                message: { role: 'user', content: 'Refactor auth middleware in src/auth.ts' },
            }),
            JSON.stringify({
                type: 'assistant',
                sessionId: 'cl-1',
                message: {
                    role: 'assistant',
                    model: 'claude-opus-5-5',
                    content: [
                        { type: 'tool_use', name: 'Edit', input: { file_path: 'src/auth.ts' } },
                        { type: 'text', text: 'Updated JWT verification in src/auth.ts.' },
                    ],
                },
            }),
        ].join('\n') + '\n', 'utf8');
        const claudeCtx = extractClaudeTransferContext({
            session: {
                provider: 'claude-code',
                sessionId: 'claude:cl-1',
                title: 'Auth refactor',
                model: 'claude-opus-5-5',
                modelDisplay: 'Claude Opus 5.5',
                usedTokens: 95_000,
                limitTokens: 256_000,
                usagePercent: 37.1,
                inputTokens: 90_000,
                outputTokens: 5_000,
                thinkingTokens: 0,
                cacheReadTokens: 0,
                cacheWriteTokens: 0,
                workspacePath: 'f:/work/demo',
                lastUpdatedMs: Date.parse('2026-12-17T17:00:00.000Z'),
            },
            jsonlPath: claudeFile,
        });
        expect(claudeCtx.recentUserPrompts).toEqual(['Refactor auth middleware in src/auth.ts']);
        expect(claudeCtx.latestAssistantSummaries[0]).toContain('Updated JWT verification');
        expect(claudeCtx.touchedFiles).toContain('src/auth.ts');

        // 3) Codex JSONL transfer extraction
        const codexFile = path.join(tmpRoot, 'codex-rollout.jsonl');
        fs.writeFileSync(codexFile, [
            JSON.stringify({
                type: 'session_meta',
                payload: { id: 'cx-77', cwd: 'f:/work/demo', git: { branch: 'feat/auth' } },
            }),
            JSON.stringify({
                type: 'event_msg',
                payload: { type: 'user_message', message: 'Fix unit tests in tests/auth.test.ts' },
            }),
            JSON.stringify({
                type: 'response_item',
                payload: {
                    type: 'custom_tool_call',
                    input: '*** Update File: tests/auth.test.ts\n@@\n+ok',
                },
            }),
            JSON.stringify({
                type: 'event_msg',
                payload: { type: 'agent_message', message: 'All 12 auth tests now pass.' },
            }),
        ].join('\n') + '\n', 'utf8');
        const codexCtx = extractCodexTransferContext({
            session: {
                provider: 'codex',
                sessionId: 'codex:cx-77',
                title: 'Fix unit tests',
                model: 'gpt-5.4',
                modelDisplay: 'GPT-5.4',
                usedTokens: 42_000,
                limitTokens: 258_400,
                usagePercent: 16.3,
                inputTokens: 40_000,
                outputTokens: 2_000,
                thinkingTokens: 0,
                cacheReadTokens: 0,
                cacheWriteTokens: 0,
                workspacePath: 'f:/work/demo',
                lastUpdatedMs: Date.parse('2026-12-17T17:05:00.000Z'),
            },
            jsonlPath: codexFile,
        });
        expect(codexCtx.branchName).toBe('feat/auth');
        expect(codexCtx.recentUserPrompts).toEqual(['Fix unit tests in tests/auth.test.ts']);
        expect(codexCtx.latestAssistantSummaries[0]).toContain('All 12 auth tests now pass.');
        expect(codexCtx.touchedFiles).toContain('tests/auth.test.ts');
        const codexToClaude = buildCrossAiTransferPrompt({ source: codexCtx, targetProvider: 'claude-code' });
        expect(codexToClaude).toContain('# Context Transfer: Codex (ChatGPT) → Claude Code');
    });

    it('renders vertically aligned Overview AI cards (without 1M native), multi-AI 7-day stacked bars, and compact multi-AI quota block', () => {
        const now = Date.parse('2026-12-17T18:00:00.000Z');
        const ext = {
            codex: {
                provider: 'codex' as const,
                enabled: true,
                available: true,
                activeSession: {
                    provider: 'codex' as const,
                    sessionId: 'codex:s1',
                    title: 'Codex Work',
                    model: 'gpt-6.3-astra',
                    modelDisplay: 'GPT-6.3-Astra',
                    workspacePath: 'f:/work',
                    usedTokens: 30_200,
                    limitTokens: 258_400,
                    usagePercent: 11.7,
                    inputTokens: 29_000,
                    outputTokens: 1_200,
                    thinkingTokens: 0,
                    cacheReadTokens: 0,
                    cacheWriteTokens: 0,
                    lastUpdatedMs: now - 5_000,
                },
                allSessions: [],
                conversations: [],
                workspaceBySessionId: {},
                lastActivityBySessionId: {},
                quota: {
                    provider: 'codex' as const,
                    label: 'Codex',
                    source: 'live' as const,
                    updatedAtMs: now,
                    fiveHour: { usedPercent: 2, remainingPercent: 98, resetAtMs: now + 36 * 60_000, windowMinutes: 300 },
                    weekly: { usedPercent: 17, remainingPercent: 83, resetAtMs: now + 5 * 86400_000, windowMinutes: 10080 },
                },
                todayTotals: { dateKey: '2026-12-17', calls: 14, inputTokens: 10_000, outputTokens: 2_000, thinkingTokens: 0, cacheReadTokens: 0, cacheCreationTokens: 0, estimatedCostUsd: 13.14, hasUnpricedCalls: false },
                sessionCostUsd: 13.14,
                lastScanAtMs: now,
            },
            claudeCode: {
                provider: 'claude-code' as const,
                enabled: true,
                available: true,
                activeSession: {
                    provider: 'claude-code' as const,
                    sessionId: 'claude:c1',
                    title: 'Claude Work',
                    model: 'claude-opus-5-5',
                    modelDisplay: 'Claude Opus 5.5',
                    workspacePath: 'f:/work',
                    usedTokens: 95_700,
                    limitTokens: 400_000,
                    nativeLimitTokens: 1_000_000,
                    compactLimitTokens: 400_000,
                    usagePercent: 23.9,
                    inputTokens: 90_000,
                    outputTokens: 5_700,
                    thinkingTokens: 0,
                    cacheReadTokens: 0,
                    cacheWriteTokens: 0,
                    lastUpdatedMs: now - 10_000,
                },
                allSessions: [],
                conversations: [],
                workspaceBySessionId: {},
                lastActivityBySessionId: {},
                quota: {
                    provider: 'claude-code' as const,
                    label: 'Claude Code',
                    source: 'live' as const,
                    updatedAtMs: now,
                    fiveHour: { usedPercent: 7, remainingPercent: 93, resetAtMs: now + 21 * 60_000, windowMinutes: 300 },
                    weekly: { usedPercent: 38, remainingPercent: 62, resetAtMs: now + 6 * 86400_000, windowMinutes: 10080 },
                },
                todayTotals: { dateKey: '2026-12-17', calls: 10, inputTokens: 8_000, outputTokens: 1_500, thinkingTokens: 0, cacheReadTokens: 0, cacheCreationTokens: 0, estimatedCostUsd: 12.11, hasUnpricedCalls: false },
                sessionCostUsd: 12.11,
                lastScanAtMs: now,
            },
            combinedConversations: [],
            workspaceBySessionId: {},
            combinedSummary: null,
            extraQuotaGroups: [],
            contextUsagesByProvider: {},
        };

        const html = buildOverviewTabContent(
            null,
            [],
            null,
            0,
            { state: 'active' },
            now,
            {
                quotaSummary: {
                    groups: [
                        {
                            pool: 'gemini',
                            displayName: 'Gemini',
                            fiveHour: { bucketId: 'g5', window: '5h', displayName: '5h', remainingFraction: 0.82, resetTime: new Date(now + 4 * 3600_000).toISOString(), resetAt: now + 4 * 3600_000 },
                            weekly: { bucketId: 'g7', window: '7d', displayName: '7d', remainingFraction: 0.66, resetTime: new Date(now + 6 * 86400_000).toISOString(), resetAt: now + 6 * 86400_000 },
                            buckets: [],
                        },
                        {
                            pool: 'premium',
                            displayName: 'Claude / GPT',
                            fiveHour: { bucketId: 'c5', window: '5h', displayName: '5h', remainingFraction: 1, resetTime: null, resetAt: null },
                            weekly: { bucketId: 'c7', window: '7d', displayName: '7d', remainingFraction: 1, resetTime: null, resetAt: null },
                            buckets: [],
                        },
                    ],
                },
                externalProviders: ext,
                providerCacheSizes: {
                    antigravityBytes: 217 * 1024 * 1024,
                    antigravityBrainBytes: 50 * 1024 * 1024,
                    antigravityChatsBytes: 167 * 1024 * 1024,
                    codexBytes: 401 * 1024 * 1024,
                    claudeCodeBytes: 182 * 1024 * 1024,
                    scannedAtMs: now,
                },
                requests: [
                    { id: 'agy-1', sessionHandle: 's:1', model: 'Gemini 4 Neon', timestampMs: now - 3600_000, uncachedInput: 1000, outputTokens: 200 },
                    { id: 'codex:1', sessionHandle: 'codex:s1', model: 'GPT-6.3-Astra', timestampMs: now - 1800_000, uncachedInput: 800, outputTokens: 150 },
                    { id: 'claude:1', sessionHandle: 'claude:c1', model: 'Claude Opus 5.5', timestampMs: now - 900_000, uncachedInput: 900, outputTokens: 300 },
                ],
            },
        );

        // 1) Aligned AI cards: all 4 cards have subtitle, progress bar, footer, shine keys, and NO "1M native"
        expect(html).not.toContain('1M native');
        expect((html.match(/class="ov-prov-sub"/g) || []).length).toBe(4);
        expect((html.match(/class="ov-prov-bar(?=[" ])/g) || []).length).toBe(4);
        expect((html.match(/class="ov-prov-meta"/g) || []).length).toBe(4);
        expect(html).toContain('data-shine-key="card:claude-code:quota"');

        // 2) Multi-AI stacked 7-day request chart legend
        expect(html).toContain('data-ova-provider-legend');
        expect(html).toContain('Antigravity');
        expect(html).toContain('Codex');
        expect(html).toContain('Claude Code');

        // 3) Compact multi-AI Quota left block with all 4 pools
        expect(html).toContain('ov-qcompact-list');
        expect(html).toContain('data-pool-key="gemini"');
        expect(html).toContain('data-pool-key="claude-agy"');
        expect(html).toContain('data-pool-key="codex"');
        expect(html).toContain('data-pool-key="claude-code"');
        expect(html).toContain('Compacts');
        expect(html).toContain('TTFT');
        expect(html).toContain('Cache');
    });

    it('guards compaction recovery brief against same-number drops, aligns Requests buckets to midnight, and merges external AIs into Usage & Cost', () => {
        const tracker = new CompactionRecoveryBriefTracker();
        // Same-number drop without positive dropTokens must be suppressed (no "283.6k -> 283.6k")
        expect(tracker.evaluate({
            cascadeId: 'c1', model: 'Gemini 4 Neon', role: 'single', branch: 'develop',
            stepCount: 20, compactionEventAnchor: 19, previousTokens: 283_600, currentTokens: 283_600,
            dropTokens: null, limitTokens: 512_000, compressionDetected: true, isUndo: false, nowMs: 1_797_530_000_000,
        })).toBeNull();
        // With positive explicit dropTokens, previousTokens is reconstructed accurately
        const brief = tracker.evaluate({
            cascadeId: 'c2', model: 'Gemini 4 Neon', role: 'single', branch: 'develop',
            stepCount: 25, compactionEventAnchor: 24, previousTokens: 3_200, currentTokens: 3_200,
            dropTokens: 246_800, limitTokens: 512_000, compressionDetected: true, isUndo: false, nowMs: 1_797_530_000_000,
        });
        expect(brief?.previousTokens).toBe(250_000);
        expect(brief?.currentTokens).toBe(3_200);

        // Midnight calendar alignment on Requests chart (timeRange='all' with DAY_MS span >= 9 days)
        const day08Morning = new Date(2026, 11, 8, 10, 0, 0).getTime();
        const day17Morning = new Date(2026, 11, 17, 10, 0, 0).getTime();
        const day17Afternoon = new Date(2026, 11, 17, 18, 0, 0).getTime();
        const rows = [
            { id: 'r1', model: 'Gemini 4 Neon', timestampMs: day08Morning, uncachedInput: 100, outputTokens: 20 } as never,
            { id: 'r2', model: 'Codex Auto Review', timestampMs: day17Morning, uncachedInput: 100, outputTokens: 20 } as never,
            { id: 'r3', model: 'Claude Opus 5.5', timestampMs: day17Afternoon, uncachedInput: 100, outputTokens: 20 } as never,
        ];
        const svg = buildRequestsChartSvg(rows, { metric: 'requests', timeRange: 'all', nowMs: day17Afternoon + 1000 });
        expect(svg).toContain('data-req-chart-style="stack"');
        expect(svg).toContain('data-req-count="2"');
        expect(svg).toContain('aria-label="12/17 00:00');

        // External provider records merge cleanly into Monthly Cost + Calendar + English About / Repo Security / No privacy toggle or lang switcher
        const zeroBucket = { calls: 0, inputTokens: 0, outputTokens: 0, thinkingTokens: 0, cacheReadTokens: 0, cacheCreationTokens: 0, totalTokens: 0, estimatedCostUsd: 0 };
        const todayEmpty = { ...zeroBucket, dateKey: '2026-12-17', hasUnpricedCalls: false };
        const extSnapshot = {
            claudeCode: {
                provider: 'claude-code' as const, enabled: true, available: true,
                periodTotals: { today: zeroBucket, week: zeroBucket, month: zeroBucket, all: zeroBucket },
                allSessions: [], todayTotals: todayEmpty, sessionCostUsd: 0, lastScanAtMs: day17Afternoon,
                activeSession: null, quota: null, lastActivityBySessionId: {}, workspaceBySessionId: {},
                conversations: [{
                    cascadeId: 'claude:s1', trajectoryId: 'claude:s1', title: 'Claude Test',
                    calls: [{
                        ...parseGMEntry({ executionId: 'c-ext-1', stepIndices: [1], chatModel: { model: 'claude-opus-4-6', responseModel: 'claude-opus-4-6', usage: { inputTokens: 10_000, outputTokens: 2_000 } } }),
                        createdAt: '2026-12-17T12:00:00.000Z', ttftSeconds: 1.5, streamingSeconds: 2, contextTokensUsed: 12_000,
                    }],
                    totalSteps: 1, coveredSteps: 1, coverageRate: 1, checkpointSummaries: [],
                }],
            },
            codex: {
                provider: 'codex' as const, enabled: true, available: true,
                periodTotals: { today: zeroBucket, week: zeroBucket, month: zeroBucket, all: zeroBucket },
                allSessions: [], todayTotals: todayEmpty, sessionCostUsd: 0, lastScanAtMs: day17Afternoon,
                activeSession: null, quota: null, lastActivityBySessionId: {}, workspaceBySessionId: {},
                conversations: [{
                    cascadeId: 'codex:s1', trajectoryId: 'codex:s1', title: 'Codex Test',
                    calls: [{
                        ...parseGMEntry({ executionId: 'x-ext-1', stepIndices: [1], chatModel: { model: 'gpt-5-codex', responseModel: 'gpt-5-codex', usage: { inputTokens: 20_000, outputTokens: 1_000 } } }),
                        createdAt: '2026-12-17T13:00:00.000Z', ttftSeconds: 1.2, streamingSeconds: 1, contextTokensUsed: 21_000,
                    }],
                    totalSteps: 1, coveredSteps: 1, coverageRate: 1, checkpointSummaries: [],
                }],
            },
            combinedConversations: [
                {
                    cascadeId: 'claude:s1', trajectoryId: 'claude:s1', title: 'Claude Test',
                    calls: [{
                        ...parseGMEntry({ executionId: 'c-ext-1', stepIndices: [1], chatModel: { model: 'claude-opus-4-6', responseModel: 'claude-opus-4-6', usage: { inputTokens: 10_000, outputTokens: 2_000 } } }),
                        createdAt: '2026-12-17T12:00:00.000Z', ttftSeconds: 1.5, streamingSeconds: 2, contextTokensUsed: 12_000,
                    }],
                    totalSteps: 1, coveredSteps: 1, coverageRate: 1, checkpointSummaries: [],
                },
                {
                    cascadeId: 'codex:s1', trajectoryId: 'codex:s1', title: 'Codex Test',
                    calls: [{
                        ...parseGMEntry({ executionId: 'x-ext-1', stepIndices: [1], chatModel: { model: 'gpt-5-codex', responseModel: 'gpt-5-codex', usage: { inputTokens: 20_000, outputTokens: 1_000 } } }),
                        createdAt: '2026-12-17T13:00:00.000Z', ttftSeconds: 1.2, streamingSeconds: 1, contextTokensUsed: 21_000,
                    }],
                    totalSteps: 1, coveredSteps: 1, coverageRate: 1, checkpointSummaries: [],
                },
            ], workspaceBySessionId: {}, combinedSummary: null,
            extraQuotaGroups: [], contextUsagesByProvider: {},
        };
        const extRecords = buildExternalProviderDailyRecords(extSnapshot, 'all');
        expect(extRecords.length).toBeGreaterThanOrEqual(1);
        const mergedMonth = mergeMonthCostBreakdowns(undefined, extRecords, 2026, 12);
        expect(mergedMonth?.models.length).toBe(2);

        const tabs = buildMonitorTabsPayload({
            externalProviders: extSnapshot,
            pricingStore: new PricingStore(),
            now: day17Afternoon,
            version: '2.0.0',
        });
        expect(tabs.calendar).toContain('33.0k');
        expect(tabs.pricing).toContain('gpt-5-codex');
        expect(tabs.pricing).toContain('$0.135');

        const doc = buildMonitorDocumentHtml({ now: day17Afternoon, surface: 'ide' });
        expect(doc).not.toContain('id="displayPrivacyToggle"');
        expect(doc).not.toContain('class="lang-switcher"');

        const prevLang = getLanguage();
        const about = buildAboutTabContent('2.0.0', { surface: 'ide' });
        expect(about).toContain('Anticlaudex');
        expect(about).toContain('https://github.com/Chifth/Anticlaudex');
        expect(about).not.toMatch(/[\u4e00-\u9fff]/);
        expect(`${APPROVED_GITHUB_REPO_OWNER}/${APPROVED_GITHUB_REPO_NAME}`).toBe('Chifth/Anticlaudex');
    });

    it('retains Antigravity local requestHistory on Overview and Requests when providerFilter is All, and isolates it for external-only filters', () => {
        const nowMs = Date.UTC(2026, 11, 17, 15, 0, 0);
        const agyHistoryCall1 = {
            ...parseGMEntry({
                executionId: 'agy-hist-1',
                stepIndices: [1],
                chatModel: { model: 'gemini-4-carbon', responseModel: 'gemini-4-carbon', usage: { inputTokens: 8_000, outputTokens: 1_200 } },
            }),
            modelAccuracy: 'exact' as const,
            createdAt: '2026-12-16T10:00:00.000Z',
        };
        const agyHistoryCall2 = {
            ...parseGMEntry({
                executionId: 'agy-hist-2',
                stepIndices: [2],
                chatModel: { model: 'gemini-4-carbon', responseModel: 'gemini-4-carbon', usage: { inputTokens: 6_000, outputTokens: 800 } },
            }),
            modelAccuracy: 'exact' as const,
            createdAt: '2026-12-17T09:00:00.000Z',
        };
        const requestHistory = [
            { cascadeId: 'agy-hist-session', trajectoryId: 'agy-hist-traj', calls: [agyHistoryCall1, agyHistoryCall2] },
        ];

        const zeroBucket = { calls: 0, inputTokens: 0, outputTokens: 0, thinkingTokens: 0, cacheReadTokens: 0, cacheCreationTokens: 0, estimatedCostUsd: 0, hasUnpricedCalls: false };
        const todayEmpty = { dateKey: '2026-12-17', ...zeroBucket };
        const claudeConv = {
            cascadeId: 'claude:hist-check-1', trajectoryId: 'claude:hist-check-1', title: 'Claude Session',
            calls: [{
                ...parseGMEntry({ executionId: 'cl-1', stepIndices: [1], chatModel: { model: 'claude-opus-4-6', responseModel: 'claude-opus-4-6', usage: { inputTokens: 4_000, outputTokens: 500 } } }),
                createdAt: '2026-12-17T11:00:00.000Z',
            }],
            totalSteps: 1, coveredSteps: 1, coverageRate: 1, checkpointSummaries: [],
        };
        const codexConv = {
            cascadeId: 'codex:hist-check-1', trajectoryId: 'codex:hist-check-1', title: 'Codex Session',
            calls: [{
                ...parseGMEntry({ executionId: 'cx-1', stepIndices: [1], chatModel: { model: 'gpt-5-codex', responseModel: 'gpt-5-codex', usage: { inputTokens: 5_000, outputTokens: 600 } } }),
                createdAt: '2026-12-17T12:00:00.000Z',
            }],
            totalSteps: 1, coveredSteps: 1, coverageRate: 1, checkpointSummaries: [],
        };
        const extSnapshot = {
            claudeCode: {
                provider: 'claude-code' as const, enabled: true, available: true,
                periodTotals: { today: zeroBucket, week: zeroBucket, month: zeroBucket, all: zeroBucket },
                allSessions: [], todayTotals: todayEmpty, sessionCostUsd: 0, lastScanAtMs: nowMs,
                activeSession: null, quota: null, lastActivityBySessionId: {}, workspaceBySessionId: {},
                conversations: [claudeConv],
            },
            codex: {
                provider: 'codex' as const, enabled: true, available: true,
                periodTotals: { today: zeroBucket, week: zeroBucket, month: zeroBucket, all: zeroBucket },
                allSessions: [], todayTotals: todayEmpty, sessionCostUsd: 0, lastScanAtMs: nowMs,
                activeSession: null, quota: null, lastActivityBySessionId: {}, workspaceBySessionId: {},
                conversations: [codexConv],
            },
            combinedConversations: [claudeConv, codexConv],
            workspaceBySessionId: {},
            combinedSummary: null,
            extraQuotaGroups: [],
            contextUsagesByProvider: {},
        };

        const renderWithFilter = (providerFilter: 'all' | 'antigravity' | 'claude-code' | 'codex', externalProviders = extSnapshot) => {
            const display = buildDisplayMetadata(
                { scope: { host: 'ide', windowId: 'win-all-test' }, secret: new Uint8Array(32).fill(7) },
                { trajectories: [], fallbacks: [], active: [], settled: [], requestHistory },
            );
            const params = withDisplayMetadata({
                now: nowMs,
                backendStatus: 'connected',
                privacyMasked: false,
                surface: 'ide',
                externalProviders,
                providerFilter,
            }, display);
            const tabs = buildMonitorTabsPayload(params);
            const raw = tabs.requests.match(/id="acmRequestsRowsJson"[^>]*>(.*?)<\/template>/s)![1];
            const island = JSON.parse(raw) as RequestRowsIsland;
            return { tabs, island, rows: decodeRequestRows(island) };
        };

        // 1. All filter must preserve Antigravity history alongside Claude Code and Codex
        const allRes = renderWithFilter('all');
        expect(allRes.rows).toHaveLength(4);
        const allActivity = summarizeOverviewActivity(allRes.rows, nowMs);
        expect(allActivity.total.count).toBe(4);
        expect(allActivity.total.providers).toEqual({
            antigravity: 2,
            codex: 1,
            'claude-code': 1,
        });
        expect(allRes.tabs.overview).toContain('data-ova-provider-legend');
        expect(allRes.tabs.overview).toContain('Antigravity <b>2</b>');
        expect(allRes.tabs.overview).toContain('Codex <b>1</b>');
        expect(allRes.tabs.overview).toContain('Claude Code <b>1</b>');

        // 2. Antigravity filter shows only Antigravity requests
        const agyRes = renderWithFilter('antigravity');
        expect(agyRes.rows).toHaveLength(2);
        expect(summarizeOverviewActivity(agyRes.rows, nowMs).total.providers).toEqual({
            antigravity: 2,
            codex: 0,
            'claude-code': 0,
        });

        // 3. External-only filter never leaks Antigravity history even when the selected provider has 0 sessions
        const emptyCodexExt = {
            ...extSnapshot,
            codex: { ...extSnapshot.codex, conversations: [] },
            combinedConversations: [claudeConv],
        };
        const codexEmptyRes = renderWithFilter('codex', emptyCodexExt);
        expect(codexEmptyRes.island.history).toBeUndefined();
        expect(codexEmptyRes.rows).toHaveLength(0);

        // 4. classifyRowProvider respects row.source even with opaque session handles
        const opaqueActivity = summarizeOverviewActivity([
            { id: 'r:1', sessionHandle: 's:opaque1', source: 'codex', model: 'gpt-5-codex', timestampMs: nowMs - 60_000, uncachedInput: 10, outputTokens: 5 },
            { id: 'r:2', sessionHandle: 's:opaque2', source: 'claude-code', model: 'claude-opus-4-6', timestampMs: nowMs - 30_000, uncachedInput: 10, outputTokens: 5 },
            { id: 'r:3', sessionHandle: 's:opaque3', source: 'history', model: 'gemini-4-carbon', timestampMs: nowMs - 10_000, uncachedInput: 10, outputTokens: 5 },
        ], nowMs);
        expect(opaqueActivity.total.providers).toEqual({
            antigravity: 1,
            codex: 1,
            'claude-code': 1,
        });
    });

    it('renders inline Quota left icon filters, inline Last 7 days count, inline SVG brand logo, Account Panel reveal toggle + Claude/Codex accounts, and detects external quota resets', () => {
        // 1. Brand logo renders inline SVG (never broken data-URI <img>)
        expect(ICON.brandLogo).toContain('<svg');
        expect(ICON.brandLogo).not.toContain('<img');

        const nowMs = Date.UTC(2026, 11, 17, 16, 0, 0);
        const zeroBucket = { calls: 0, inputTokens: 0, outputTokens: 0, thinkingTokens: 0, cacheReadTokens: 0, cacheCreationTokens: 0, estimatedCostUsd: 0, hasUnpricedCalls: false };
        const todayEmpty = { dateKey: '2026-12-17', ...zeroBucket };
        const claudeUiConv = {
            cascadeId: 'claude:ui-1', trajectoryId: 'claude:ui-1', title: 'Claude UI',
            calls: [{
                ...parseGMEntry({ executionId: 'cl-ui-1', stepIndices: [1], chatModel: { model: 'claude-opus-4-6', responseModel: 'claude-opus-4-6', usage: { inputTokens: 1000, outputTokens: 200 } } }),
                createdAt: '2026-12-17T15:30:00.000Z',
            }],
            totalSteps: 1, coveredSteps: 1, coverageRate: 1, checkpointSummaries: [],
        };
        const extSnapshot = {
            claudeCode: {
                provider: 'claude-code' as const, enabled: true, available: true,
                periodTotals: { today: zeroBucket, week: zeroBucket, month: zeroBucket, all: zeroBucket },
                allSessions: [], todayTotals: todayEmpty, sessionCostUsd: 0, lastScanAtMs: nowMs,
                activeSession: null, lastActivityBySessionId: {}, workspaceBySessionId: {},
                conversations: [claudeUiConv],
                quota: {
                    provider: 'claude-code' as const, label: 'Claude Code', planType: 'Max', source: 'live' as const, updatedAtMs: nowMs,
                    fiveHour: { usedPercent: 40, remainingPercent: 60, resetAtMs: nowMs + 90 * 60_000, windowMinutes: 300 },
                    weekly: { usedPercent: 38, remainingPercent: 62, resetAtMs: nowMs + 5 * 86_400_000, windowMinutes: 10080 },
                },
            },
            codex: {
                provider: 'codex' as const, enabled: true, available: true,
                periodTotals: { today: zeroBucket, week: zeroBucket, month: zeroBucket, all: zeroBucket },
                allSessions: [], todayTotals: todayEmpty, sessionCostUsd: 0, lastScanAtMs: nowMs,
                activeSession: null, lastActivityBySessionId: {}, workspaceBySessionId: {},
                conversations: [],
                quota: {
                    provider: 'codex' as const, label: 'Codex (ChatGPT)', planType: 'Plus', source: 'jsonl' as const, updatedAtMs: nowMs,
                    fiveHour: { usedPercent: 25, remainingPercent: 75, resetAtMs: nowMs + 120 * 60_000, windowMinutes: 300 },
                    weekly: { usedPercent: 17, remainingPercent: 83, resetAtMs: nowMs + 6 * 86_400_000, windowMinutes: 10080 },
                },
            },
            combinedConversations: [claudeUiConv],
            workspaceBySessionId: {},
            combinedSummary: null,
            extraQuotaGroups: [],
            contextUsagesByProvider: {},
        };

        // 2. External account snapshots include both Codex and Claude Code with 5h/7d reset pools
        const extAccounts = buildExternalProviderAccountSnapshots(extSnapshot, nowMs);
        expect(extAccounts).toHaveLength(2);
        expect(extAccounts.map(a => a.provider)).toEqual(['codex', 'claude-code']);
        expect(extAccounts[0].resetPools.map(p => p.pool)).toEqual(['codex:5h', 'codex:7d']);
        expect(extAccounts[1].resetPools.map(p => p.pool)).toEqual(['claude-code:5h', 'claude-code:7d']);

        const prevLang = getLanguage();
        const tabs = buildMonitorTabsPayload({
            now: nowMs,
            backendStatus: 'connected',
            privacyMasked: true,
            surface: 'ide',
            externalProviders: extSnapshot,
            accountSnapshots: [{
                email: 'acct_test123',
                name: 'User',
                planName: 'Pro',
                tierName: 'Google AI Pro',
                earliestResetTime: new Date(nowMs + 3600_000).toISOString(),
                allResetTimes: [new Date(nowMs + 3600_000).toISOString()],
                resetPools: [{
                    resetTime: new Date(nowMs + 3600_000).toISOString(),
                    modelLabels: ['Gemini 4'],
                    modelIds: ['gemini-4'],
                    hasUsage: true,
                    remainingPercent: 50,
                }],
                isActive: true,
                lastSeen: new Date(nowMs).toISOString(),
            }],
        });

        // 3. Overview Quota left header has inline icon controls + shortened "View" link, and Last 7 days count is inline inside ova-heading
        expect(tabs.overview).toContain('class="ov-quota-top-right"');
        expect(tabs.overview).toContain('is-compact-icons');
        expect(tabs.overview).toContain('<span>View</span>');
        expect(tabs.overview).not.toContain('<span>View quotas</span>');
        expect(tabs.overview).toMatch(/<div class="ova-heading">[\s\S]*?data-shine-key="ova:total-count"/);

        // 4. Account Panel has Reveal toggle and displays Codex + Claude Code without masking their provider titles
        expect(tabs.accountPopover).toContain('data-action="togglePrivacyMask"');
        expect(tabs.accountPopover).toContain('Codex (ChatGPT)');
        expect(tabs.accountPopover).toContain('Claude Code');
        expect(tabs.accountPopover).toContain('data-acct-provider="codex"');
        expect(tabs.accountPopover).toContain('data-acct-provider="claude-code"');

        // 5. ExternalQuotaResetTracker emits a single reset notification after resetAtMs passes and survives serialize/restore
        const tracker = new ExternalQuotaResetTracker();
        expect(tracker.check(extSnapshot, nowMs)).toEqual([]);
        expect(tracker.consumeDirty()).toBe(true);

        const persisted = tracker.serialize();
        const restored = new ExternalQuotaResetTracker();
        restored.restore(persisted);

        // Advance past Claude Code 5h reset (+90m), before Codex 5h reset (+120m)
        const afterClaudeReset = nowMs + 95 * 60_000;
        const evs1 = restored.check({
            ...extSnapshot,
            claudeCode: {
                ...extSnapshot.claudeCode,
                quota: {
                    ...extSnapshot.claudeCode.quota,
                    fiveHour: { usedPercent: 0, remainingPercent: 100, resetAtMs: null, windowMinutes: 300 },
                },
            },
        }, afterClaudeReset);
        expect(evs1).toHaveLength(1);
        expect(evs1[0]).toMatchObject({ provider: 'claude-code', window: '5h', currentRemainingPercent: 100 });

        // Calling again does not duplicate notification
        expect(restored.check(extSnapshot, afterClaudeReset + 60_000)).toEqual([]);
    });

    it('uses 64 MB default limit and tail-scans oversized JSONL files without losing incremental appends', () => {
        expect(DEFAULT_MAX_FILE_BYTES).toBe(64 * 1024 * 1024);
        const root = makeTempDir('acm-jsonl-tail-');
        tempDirs.push(root);
        const filePath = path.join(root, 'big.jsonl');
        const oldLine = JSON.stringify({ id: 'old', pad: 'x'.repeat(2000) });
        const midLine = JSON.stringify({ id: 'mid', pad: 'y'.repeat(1200) });
        const tailLine = JSON.stringify({ id: 'tail' });
        fs.writeFileSync(filePath, `${oldLine}\n${midLine}\n${tailLine}\n`, 'utf8');

        // Default collectRecentJsonlFiles does not drop oversized files when no strict maxFileBytes is passed
        expect(collectRecentJsonlFiles([root])).toHaveLength(1);
        expect(collectRecentJsonlFiles([root], { maxFileBytes: 1024 })).toHaveLength(0);

        const st1 = fs.statSync(filePath);
        const cache = new Map<string, IncrementalFileEntry<string[]>>();
        const ids1 = scanJsonlFileIncremental(
            { filePath, mtimeMs: st1.mtimeMs, size: st1.size },
            cache,
            () => [],
            (rec, state) => { if (typeof rec.id === 'string') { state.push(rec.id); } },
            { maxFullReadBytes: 2048, tailBytes: 1024 },
        );
        expect(ids1).toEqual(['tail']);

        // Subsequent append reads only new line and preserves tail state
        fs.appendFileSync(filePath, `${JSON.stringify({ id: 'new' })}\n`, 'utf8');
        const st2 = fs.statSync(filePath);
        const ids2 = scanJsonlFileIncremental(
            { filePath, mtimeMs: st2.mtimeMs, size: st2.size },
            cache,
            () => [],
            (rec, state) => { if (typeof rec.id === 'string') { state.push(rec.id); } },
            { maxFullReadBytes: 2048, tailBytes: 1024 },
        );
        expect(ids2).toEqual(['tail', 'new']);
    });

    it('computes Claude Code streamingSeconds from thinkingDurationMs, toolInputStreamMs, and chunk span', () => {
        const root = makeTempDir('acm-claude-speed-');
        tempDirs.push(root);
        const claudeDir = path.join(root, '.claude');
        const projDir = path.join(claudeDir, 'projects', 'demo');
        fs.mkdirSync(projDir, { recursive: true });
        const jsonlPath = path.join(projDir, 'sess.jsonl');
        const nowIso = '2026-12-18T08:10:42.729Z';
        const lines = [
            // Multi-chunk request: thinking + two tool_use chunks
            JSON.stringify({
                type: 'assistant', sessionId: 's1', cwd: 'f:\\demo', requestId: 'req-1',
                timestamp: '2026-12-18T08:10:42.729Z', thinkingDurationMs: 958,
                message: { model: 'claude-opus-5-5', stop_reason: 'tool_use', usage: { input_tokens: 10, output_tokens: 1984 }, content: [{ type: 'thinking' }] },
            }),
            JSON.stringify({
                type: 'assistant', sessionId: 's1', cwd: 'f:\\demo', requestId: 'req-1',
                timestamp: '2026-12-18T08:10:52.924Z', toolInputStreamMs: 10194,
                message: { model: 'claude-opus-5-5', stop_reason: 'tool_use', usage: { input_tokens: 10, output_tokens: 1984 }, content: [{ type: 'tool_use', name: 'edit_file' }] },
            }),
            JSON.stringify({
                type: 'assistant', sessionId: 's1', cwd: 'f:\\demo', requestId: 'req-1',
                timestamp: '2026-12-18T08:10:54.727Z', toolInputStreamMs: 1801,
                message: { model: 'claude-opus-5-5', stop_reason: 'tool_use', usage: { input_tokens: 10, output_tokens: 1984 }, content: [{ type: 'tool_use', name: 'run_command' }] },
            }),
            // Tool-only request without thinkingDurationMs
            JSON.stringify({
                type: 'assistant', sessionId: 's1', cwd: 'f:\\demo', requestId: 'req-2',
                timestamp: '2026-12-18T08:11:00.000Z', toolInputStreamMs: 1200,
                message: { model: 'claude-opus-5-5', stop_reason: 'tool_use', usage: { input_tokens: 10, output_tokens: 180 }, content: [{ type: 'tool_use', name: 'read_file' }] },
            }),
        ];
        fs.writeFileSync(jsonlPath, `${lines.join('\n')}\n`, 'utf8');

        const snap = new ClaudeCodeScanner().scan({ claudeHomeDir: claudeDir, nowMs: Date.parse(nowIso) + 60_000, checkProcessAlive: false });
        const calls = snap.conversations[0].calls;
        expect(calls).toHaveLength(2);
        // (54.727 - 42.729) + 0.958 = 12.956s (>= blockSum 12.953s)
        expect(calls[0].streamingSeconds).toBeCloseTo(12.956, 3);
        expect(calls[1].streamingSeconds).toBeCloseTo(1.2, 3);
    });

    it('isolates Claude Code & Codex activeSession, sessionCostUsd, and isRunning strictly to matching workspaceUris', () => {
        const root = makeTempDir('acm-ws-iso-');
        tempDirs.push(root);
        const claudeDir = path.join(root, '.claude');
        const claudeProj = path.join(claudeDir, 'projects', 'repo-a');
        const claudeSess = path.join(claudeDir, 'sessions');
        const codexDir = path.join(root, '.codex');
        const codexSess = path.join(codexDir, 'sessions');
        fs.mkdirSync(claudeProj, { recursive: true });
        fs.mkdirSync(claudeSess, { recursive: true });
        fs.mkdirSync(codexSess, { recursive: true });

        const nowMs = Date.parse('2026-12-18T10:00:00.000Z');
        fs.writeFileSync(path.join(claudeProj, 'a.jsonl'), [
            JSON.stringify({
                type: 'assistant', sessionId: 'c-a', cwd: 'f:\\Projects\\RepoA', requestId: 'r1',
                timestamp: '2026-12-18T09:59:30.000Z',
                message: {
                    model: 'claude-sonnet-5-5', stop_reason: 'tool_use',
                    usage: {
                        input_tokens: 1000, output_tokens: 200, cache_read_input_tokens: 50_000, cache_creation_input_tokens: 10_000,
                        cache_creation: { ephemeral_1h_input_tokens: 10_000, ephemeral_5m_input_tokens: 0 },
                    },
                },
            }),
        ].join('\n') + '\n', 'utf8');
        fs.writeFileSync(path.join(claudeSess, '111.json'), JSON.stringify({
            pid: 111, sessionId: 'c-a', cwd: 'f:\\Projects\\RepoA', status: 'running', statusUpdatedAt: nowMs - 1000,
        }), 'utf8');

        fs.writeFileSync(path.join(codexSess, 'rollout-a.jsonl'), [
            JSON.stringify({ timestamp: '2026-12-18T09:59:00.000Z', type: 'session_meta', payload: { id: 'x-a', cwd: 'f:\\Projects\\RepoA', context_window: 272000 } }),
            JSON.stringify({ timestamp: '2026-12-18T09:59:10.000Z', type: 'event_msg', payload: { type: 'task_started' } }),
            JSON.stringify({
                timestamp: '2026-12-18T09:59:20.000Z', type: 'event_msg',
                payload: { type: 'token_count', info: { total_token_usage: { input_tokens: 20000, cached_input_tokens: 5000, output_tokens: 300, total_tokens: 20300 }, last_token_usage: { input_tokens: 20000, cached_input_tokens: 5000, output_tokens: 300, total_tokens: 20300 }, model_context_window: 272000 } },
            }),
        ].join('\n') + '\n', 'utf8');

        const claudeScanner = new ClaudeCodeScanner();
        const codexScanner = new CodexScanner();

        // Matching workspace sees active session, running state, and 1h cache TTL
        const claudeMatch = claudeScanner.scan({ claudeHomeDir: claudeDir, workspaceUris: ['file:///f:/Projects/RepoA'], nowMs, checkProcessAlive: false });
        expect(claudeMatch.isRunning).toBe(true);
        expect(claudeMatch.activeSession?.sessionId).toBe('claude:c-a');
        expect(claudeMatch.activeSession?.cacheTtlSeconds).toBe(3600);
        const codexMatch = codexScanner.scan({ codexHomeDir: codexDir, workspaceUris: ['file:///f:/Projects/RepoA'], nowMs });
        expect(codexMatch.isRunning).toBe(true);
        expect(codexMatch.activeSession?.sessionId).toBe('codex:x-a');

        // Unrelated workspace gets NO activeSession, NO sessionCostUsd, and NO spinner
        const claudeOther = claudeScanner.scan({ claudeHomeDir: claudeDir, workspaceUris: ['file:///f:/Projects/RepoB'], nowMs, checkProcessAlive: false });
        expect(claudeOther.isRunning).toBe(false);
        expect(claudeOther.activeSession).toBeNull();
        expect(claudeOther.sessionCostUsd).toBeNull();
        expect(claudeOther.conversations).toHaveLength(1); // still scanned for global history/totals

        const codexOther = codexScanner.scan({ codexHomeDir: codexDir, workspaceUris: ['file:///f:/Projects/RepoB'], nowMs });
        expect(codexOther.isRunning).toBe(false);
        expect(codexOther.activeSession).toBeNull();
        expect(codexOther.sessionCostUsd).toBeNull();
    });

    it('renders cold context as muted ↺ without warning background and shows resume cost in tooltip', () => {
        const nowMs = Date.parse('2026-12-18T10:00:00.000Z');
        const created: vscode.StatusBarItem[] = [];
        vi.spyOn(vscode.window, 'createStatusBarItem').mockImplementation((...args: unknown[]) => {
            const orig = {
                alignment: args[0], priority: args[1], text: '', tooltip: undefined, color: undefined,
                backgroundColor: undefined, command: undefined, name: undefined,
                show: vi.fn(), hide: vi.fn(), dispose: vi.fn(),
            } as unknown as vscode.StatusBarItem;
            created.push(orig);
            return orig;
        });
        vi.useFakeTimers();
        vi.setSystemTime(nowMs);
        const manager = new StatusBarManager();
        try {
            manager.setQuotaSummary({
                groups: [{
                    pool: 'gemini', displayName: 'Gemini',
                    fiveHour: { bucketId: 'g-5h', window: '5h', displayName: '5h', remainingFraction: 1, resetTime: new Date(nowMs + 3600_000).toISOString(), resetAt: nowMs + 3600_000 },
                    buckets: [],
                }],
                fetchedAt: new Date(nowMs).toISOString(),
            } as never);
            manager.setAntigravityPoolContexts({
                gemini: {
                    usedTokens: 420_000, limitTokens: 512_000, usagePercent: 82,
                    lastUpdatedMs: nowMs - 14 * 3600_000, cacheTtlSeconds: 3600,
                },
            });
            manager.setExternalProviderSnapshots({
                claudeCode: {
                    provider: 'claude-code', enabled: true, available: true, isRunning: false,
                    activeSession: {
                        provider: 'claude-code', sessionId: 'claude:old', title: 'Old chat', model: 'claude-opus-5-5',
                        modelDisplay: 'Claude Opus 5.5', workspacePath: 'f:\\Demo', usedTokens: 268_200, limitTokens: 400_000,
                        usagePercent: 67.05, inputTokens: 0, outputTokens: 0, thinkingTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0,
                        lastUpdatedMs: nowMs - 14 * 3600_000, cacheTtlSeconds: 300, coldResumeCostUsd: 1.25,
                    },
                    allSessions: [], conversations: [], workspaceBySessionId: {}, lastActivityBySessionId: {},
                    quota: { provider: 'claude-code', label: 'Claude Code', fiveHour: { usedPercent: 0, remainingPercent: 100, resetAtMs: null, windowMinutes: 300 }, source: 'live', updatedAtMs: nowMs },
                    todayTotals: { dateKey: '2026-12-18', calls: 0, inputTokens: 0, outputTokens: 0, thinkingTokens: 0, cacheReadTokens: 0, cacheCreationTokens: 0, estimatedCostUsd: 0, hasUnpricedCalls: false },
                    sessionCostUsd: null, lastScanAtMs: nowMs,
                },
                codex: {
                    provider: 'codex', enabled: false, available: false, activeSession: null, allSessions: [],
                    conversations: [], workspaceBySessionId: {}, lastActivityBySessionId: {}, quota: null,
                    todayTotals: { dateKey: '2026-12-18', calls: 0, inputTokens: 0, outputTokens: 0, thinkingTokens: 0, cacheReadTokens: 0, cacheCreationTokens: 0, estimatedCostUsd: 0, hasUnpricedCalls: false },
                    sessionCostUsd: null, lastScanAtMs: nowMs,
                },
                combinedConversations: [], workspaceBySessionId: {}, combinedSummary: null, extraQuotaGroups: [], contextUsagesByProvider: {},
            }, nowMs);
            manager.showNoConversation('1M', 'MODEL_PLACEHOLDER_M535');

            const geminiCtxItem = created.find(i => i.name?.includes('Gemini Context'));
            const claudeCtxItem = created.find(i => i.name?.includes('Claude Code Context'));
            expect(geminiCtxItem?.text).toBe('↺ 420k');
            expect(geminiCtxItem?.backgroundColor).toBeUndefined();
            expect((geminiCtxItem?.color as vscode.ThemeColor | undefined)?.id).toBe('descriptionForeground');
            expect(claudeCtxItem?.text).toBe('↺ 268.2k');
            expect(claudeCtxItem?.backgroundColor).toBeUndefined();
            const tip = (created[0].tooltip as vscode.MarkdownString | undefined)?.value ?? '';
            expect(tip).toContain('1.25');
        } finally {
            manager.dispose();
            vi.useRealTimers();
        }
    });

    it('extracts non-secret user email/name from Claude ~/.claude.json oauthAccount and Codex id_token claims while respecting privacyMasked', () => {
        const home = makeTempDir('acm-ext-id-');
        const claudeDir = path.join(home, '.claude');
        const codexDir = path.join(home, '.codex');
        fs.mkdirSync(claudeDir, { recursive: true });
        fs.mkdirSync(codexDir, { recursive: true });

        fs.writeFileSync(path.join(home, '.claude.json'), JSON.stringify({
            oauthAccount: {
                emailAddress: 'vadym.dudar@example.com',
                displayName: 'Vadym',
                fullName: 'Vadym Dudar',
                organizationRateLimitTier: 'default_claude_max_5x',
            },
            cachedUsageUtilization: {
                utilization: {
                    five_hour: { utilization: 10, resets_at: new Date(Date.now() + 3600_000).toISOString() },
                    seven_day: { utilization: 75, resets_at: new Date(Date.now() + 48 * 3600_000).toISOString() },
                },
            },
        }), 'utf8');

        const idClaims = Buffer.from(JSON.stringify({
            email: 'chat@example.com',
            name: 'Team Account',
            'https://api.openai.com/auth': { chatgpt_plan_type: 'plus' },
        })).toString('base64url');
        fs.writeFileSync(path.join(codexDir, 'auth.json'), JSON.stringify({
            tokens: {
                access_token: 'SECRET_ACCESS_TOKEN_MUST_NOT_LEAK',
                refresh_token: 'SECRET_REFRESH_TOKEN_MUST_NOT_LEAK',
                id_token: `hdr.${idClaims}.sig`,
            },
        }), 'utf8');

        const claudeScanner = new ClaudeCodeScanner();
        const codexScanner = new CodexScanner();
        const claudeRes = claudeScanner.scan({ claudeHomeDir: claudeDir, homedir: () => home });
        const codexRes = codexScanner.scan({ codexHomeDir: codexDir, homedir: () => home });

        expect(claudeRes.accountIdentity).toEqual({
            email: 'vadym.dudar@example.com',
            name: 'Vadym Dudar',
            planType: 'Max 5x',
        });
        expect(codexRes.accountIdentity).toEqual({
            email: 'chat@example.com',
            name: 'Team Account',
            planType: 'plus',
        });
        expect(JSON.stringify(codexRes)).not.toContain('SECRET_ACCESS_TOKEN');
        expect(JSON.stringify(codexRes)).not.toContain('SECRET_REFRESH_TOKEN');

        const multi = {
            claudeCode: claudeRes,
            codex: codexRes,
            combinedConversations: [],
            workspaceBySessionId: {},
            combinedSummary: null,
            extraQuotaGroups: [],
            contextUsagesByProvider: {},
        };

        // Unmasked Account Panel shows both AI network + user name + email
        const unmaskedSnaps = buildExternalProviderAccountSnapshots(multi);
        const unmaskedPanel = buildAccountStatusPanel(unmaskedSnaps, {}, { privacyMasked: false });
        expect(unmaskedPanel).toContain('Claude Code · Vadym Dudar');
        expect(unmaskedPanel).toContain('vadym.dudar@example.com');
        expect(unmaskedPanel).toContain('Codex (ChatGPT) · Team Account');
        expect(unmaskedPanel).toContain('chat@example.com');

        // Masked Account Panel redacts personal name/email while keeping provider titles intact
        const maskedPanel = buildAccountStatusPanel(unmaskedSnaps, {}, { privacyMasked: true });
        expect(maskedPanel).toContain('Claude Code');
        expect(maskedPanel).toContain('Codex (ChatGPT)');
        expect(maskedPanel).not.toContain('vadym.dudar@example.com');
        expect(maskedPanel).not.toContain('Vadym Dudar');
        expect(maskedPanel).not.toContain('chat@example.com');
        expect(maskedPanel).not.toContain('Team Account');
    });
});
