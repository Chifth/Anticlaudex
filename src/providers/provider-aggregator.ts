// ─── Multi-Provider Telemetry Aggregator ─────────────────────────────────────
// Coordinates ClaudeCodeScanner and CodexScanner across BOTH Antigravity IDE
// (`src/extension.ts`) and Antigravity App Sidecar (`src/app/sidecar-runtime.ts`).
//
// Zero VS Code, DOM, or external npm dependencies.

import { ScanQueue } from './scan-queue';
import { buildSummaryFromConversations } from '../gm/summary';
import type { GMConversationData, GMSummary } from '../gm/types';
import type { ModelQuotaGroup } from '../model-quota';
import {
    costFromTokensWithCacheWrite,
    findPricingForDate,
    getOrchestratorPricingMode,
    type ModelPricing,
    type OrchestratorPricingMode,
} from '../pricing-store';
import {
    computeAdditiveTokens,
    type DailyCycleEntry,
    type DailyRecord,
    type GMModelCycleStats,
    type MonthCostBreakdown,
    type MonthModelCost,
} from '../daily-store';
import { toLocalDateKey } from '../daily-archival';
import { normalizeModelDisplayName } from '../models';
import type { ContextUsage } from '../tracker';
import type { AccountSnapshot, ResetPool } from '../webview-account-popover';
import { ClaudeCodeScanner } from './claude-code-scanner';
import { ClaudeUsageApiPoller } from './claude-usage-api';
import { CodexScanner } from './codex-scanner';
import {
    toModelQuotaGroup,
    type ExternalProviderId,
    type MultiProviderSnapshot,
    type ProviderAggregateSnapshot,
    type ProviderContextSnapshot,
} from './types';

export interface ProviderAggregatorConfig {
    enableClaudeCode: boolean;
    enableCodex: boolean;
    claudeHomeDir?: string;
    codexHomeDir?: string;
    workspaceUris?: readonly string[];
    customPricing?: Record<string, ModelPricing>;
    maxFiles?: number;
    maxAgeDays?: number;
    nowMs?: number;
    homedir?: () => string;
    claudePluginInstalled?: boolean;
    codexPluginInstalled?: boolean;
    claudeCompactWindowTokens?: number;
    contextPctBasis?: 'compaction' | 'native';
    /** Opt-in: poll Anthropic's usage API with Claude Code's OAuth access token. Default off. */
    claudeUsageApiEnabled?: boolean;
}

export function toProviderContextUsage(snapshot: ProviderContextSnapshot): ContextUsage {
    const used = Math.max(0, Math.round(snapshot.usedTokens));
    const limit = Math.max(1, Math.round(snapshot.limitTokens));
    const pct = (used / limit) * 100;
    const responseOutput = Math.max(0, snapshot.outputTokens - snapshot.thinkingTokens);
    return {
        cascadeId: snapshot.sessionId,
        trajectoryId: snapshot.sessionId,
        title: snapshot.title,
        model: snapshot.model,
        modelDisplayName: snapshot.modelDisplay,
        contextUsed: used,
        totalOutputTokens: snapshot.outputTokens,
        totalToolCallOutputTokens: 0,
        contextLimit: limit,
        usagePercent: pct,
        stepCount: snapshot.breakdown?.stepCount ?? 0,
        lastModifiedTime: new Date(snapshot.lastUpdatedMs).toISOString(),
        status: 'IDLE',
        isEstimated: false,
        lastModelUsage: {
            model: snapshot.model,
            inputTokens: snapshot.inputTokens,
            outputTokens: snapshot.outputTokens,
            responseOutputTokens: responseOutput,
            cacheReadTokens: snapshot.cacheReadTokens,
            cacheCreationTokens: snapshot.cacheWriteTokens,
        },
        estimatedDeltaSinceCheckpoint: 0,
        imageGenStepCount: 0,
        hasGaps: false,
        compressionDetected: false,
        checkpointCompressionDrop: 0,
        checkpointModel: '',
        createdTime: new Date(snapshot.lastUpdatedMs).toISOString(),
        lastUserInputTime: new Date(snapshot.lastUpdatedMs).toISOString(),
        lastUserInputStepIndex: Math.max(0, (snapshot.breakdown?.stepCount ?? 1) - 1),
        repositoryName: '',
        gitOriginUrl: '',
        branchName: '',
        gitRootUri: snapshot.workspacePath || '',
    };
}

function disabledAggregate(provider: ExternalProviderId, nowMs: number): ProviderAggregateSnapshot {
    const d = new Date(nowMs);
    const dateKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return {
        provider,
        enabled: false,
        available: false,
        activeSession: null,
        allSessions: [],
        conversations: [],
        workspaceBySessionId: {},
        lastActivityBySessionId: {},
        quota: null,
        todayTotals: {
            dateKey,
            calls: 0,
            inputTokens: 0,
            outputTokens: 0,
            thinkingTokens: 0,
            cacheReadTokens: 0,
            cacheCreationTokens: 0,
            estimatedCostUsd: 0,
            hasUnpricedCalls: false,
        },
        sessionCostUsd: null,
        lastScanAtMs: nowMs,
    };
}

interface BackgroundResult {
    snapshot: ProviderAggregateSnapshot;
    usage: MultiProviderSnapshot['claudeUsageApi'];
}

export class ProviderAggregator {
    private readonly background = {
        'claude-code': new ScanQueue<unknown, BackgroundResult>(),
        codex: new ScanQueue<unknown, BackgroundResult>(),
    };
    private backgroundKey?: string;
    private lastScanErrors: Partial<Record<ExternalProviderId, { atMs: number; stale: boolean }>> = {};

    /** Return immediately. Changed roots, settings or disabled providers invalidate in-flight results. */
    scanBackground(
        config: ProviderAggregatorConfig,
        force: boolean,
        script: string,
        ready: (snapshot: MultiProviderSnapshot) => void,
        failed: (provider: ExternalProviderId) => void,
    ): MultiProviderSnapshot | null {
        const { homedir, nowMs: requestedTime, ...options } = config;
        const nowMs = requestedTime ?? Date.now();
        const mode = getOrchestratorPricingMode();
        const home = homedir?.();
        const key = JSON.stringify([options, home, mode]);
        if (this.backgroundKey !== key) {
            this.clearCache();
            this.backgroundKey = key;
        } else if (!force && nowMs - this.lastScanAtMs < 2500) {
            return this.lastSnapshot;
        }
        this.lastScanAtMs = nowMs;
        if (!options.enableClaudeCode && !options.enableCodex) return this.scan(config, true);

        for (const kind of ['claude-code', 'codex'] as const) {
            const claude = kind === 'claude-code';
            if (!(claude ? options.enableClaudeCode : options.enableCodex)) continue;
            this.background[kind].scan(script, {
                input: {
                    kind, home, mode,
                    config: { ...options, nowMs, enableClaudeCode: claude, enableCodex: !claude },
                },
                done: ({ snapshot, usage }) => {
                    delete this.lastScanErrors[kind];
                    const previous = this.lastSnapshot;
                    ready(this.combine(
                        claude ? snapshot : previous?.claudeCode ?? disabledAggregate('claude-code', nowMs),
                        claude ? previous?.codex ?? disabledAggregate('codex', nowMs) : snapshot,
                        claude ? usage : previous?.claudeUsageApi,
                        this.lastScanAtMs,
                    ));
                },
                failed: () => {
                    this.lastScanErrors[kind] = { atMs: Date.now(), stale: true };
                    const previous = this.lastSnapshot;
                    if (previous) {
                        ready(this.combine(
                            previous.claudeCode,
                            previous.codex,
                            previous.claudeUsageApi,
                            this.lastScanAtMs,
                        ));
                    }
                    failed(kind);
                },
            });
        }
        return this.lastSnapshot;
    }

    private readonly claudeScanner = new ClaudeCodeScanner();
    private readonly codexScanner = new CodexScanner();
    private readonly claudeUsageApi: ClaudeUsageApiPoller;
    private lastSnapshot: MultiProviderSnapshot | null = null;
    private lastScanAtMs = 0;

    constructor(claudeUsageApi: ClaudeUsageApiPoller = new ClaudeUsageApiPoller()) {
        this.claudeUsageApi = claudeUsageApi;
    }

    clearCache(): void {
        this.background['claude-code'].clear();
        this.background.codex.clear();
        this.backgroundKey = undefined;
        this.lastScanErrors = {};
        this.claudeScanner.clearCache();
        this.codexScanner.clearCache();
        this.lastSnapshot = null;
        this.lastScanAtMs = 0;
    }

    getCachedSnapshot(): MultiProviderSnapshot | null {
        return this.lastSnapshot;
    }

    scan(config: ProviderAggregatorConfig, force = false): MultiProviderSnapshot {
        const nowMs = config.nowMs ?? Date.now();
        if (!force && this.lastSnapshot && nowMs - this.lastScanAtMs < 2_500) {
            return this.lastSnapshot;
        }

        const usageApiEnabled = config.enableClaudeCode && config.claudeUsageApiEnabled === true;
        if (usageApiEnabled) {
            // Fire-and-forget: the result is picked up by the next scan.
            void this.claudeUsageApi.maybeRefresh({
                claudeHomeDir: config.claudeHomeDir,
                homedir: config.homedir,
                nowMs,
            });
        } else {
            this.claudeUsageApi.reset();
        }

        const claudeCode = config.enableClaudeCode
            ? this.claudeScanner.scan({
                claudeHomeDir: config.claudeHomeDir,
                workspaceUris: config.workspaceUris,
                customPricing: config.customPricing,
                maxFiles: config.maxFiles,
                maxAgeDays: config.maxAgeDays,
                nowMs,
                homedir: config.homedir,
                pluginInstalled: config.claudePluginInstalled,
                compactWindowTokens: config.claudeCompactWindowTokens,
                contextPctBasis: config.contextPctBasis,
                liveUsageSnapshot: usageApiEnabled ? this.claudeUsageApi.getSnapshot() : null,
            })
            : disabledAggregate('claude-code', nowMs);

        const codex = config.enableCodex
            ? this.codexScanner.scan({
                codexHomeDir: config.codexHomeDir,
                workspaceUris: config.workspaceUris,
                customPricing: config.customPricing,
                maxFiles: config.maxFiles,
                maxAgeDays: config.maxAgeDays,
                nowMs,
                homedir: config.homedir,
                pluginInstalled: config.codexPluginInstalled,
            })
            : disabledAggregate('codex', nowMs);

        return this.combine(claudeCode, codex, this.claudeUsageApi.getStatus(usageApiEnabled), nowMs);
    }

    private combine(
        claudeCode: ProviderAggregateSnapshot,
        codex: ProviderAggregateSnapshot,
        claudeUsageApi: MultiProviderSnapshot['claudeUsageApi'],
        nowMs: number,
    ): MultiProviderSnapshot {
        const claudeErr = this.lastScanErrors['claude-code'];
        const codexErr = this.lastScanErrors.codex;
        claudeCode = claudeErr ? { ...claudeCode, scanError: claudeErr } : (claudeCode.scanError ? { ...claudeCode, scanError: undefined } : claudeCode);
        codex = codexErr ? { ...codex, scanError: codexErr } : (codex.scanError ? { ...codex, scanError: undefined } : codex);
        const lastActivityMap: Record<string, number> = {
            ...claudeCode.lastActivityBySessionId,
            ...codex.lastActivityBySessionId,
        };
        const workspaceBySessionId: Record<string, string> = {
            ...claudeCode.workspaceBySessionId,
            ...codex.workspaceBySessionId,
        };
        const combinedConversations: GMConversationData[] = [
            ...claudeCode.conversations,
            ...codex.conversations,
        ].sort((a, b) => (lastActivityMap[b.cascadeId] ?? 0) - (lastActivityMap[a.cascadeId] ?? 0));

        const combinedSummary: GMSummary | null = combinedConversations.length > 0
            ? buildSummaryFromConversations(combinedConversations, new Date(nowMs).toISOString())
            : null;

        const extraQuotaGroups: ModelQuotaGroup[] = [];
        if (claudeCode.quota) {
            extraQuotaGroups.push(toModelQuotaGroup(claudeCode.quota));
        }
        if (codex.quota) {
            extraQuotaGroups.push(toModelQuotaGroup(codex.quota));
        }

        const contextUsagesByProvider: Partial<Record<ExternalProviderId, ContextUsage>> = {};
        if (claudeCode.activeSession) {
            contextUsagesByProvider['claude-code'] = toProviderContextUsage(claudeCode.activeSession);
        }
        if (codex.activeSession) {
            contextUsagesByProvider.codex = toProviderContextUsage(codex.activeSession);
        }

        const snapshot: MultiProviderSnapshot = {
            claudeCode,
            codex,
            combinedConversations,
            workspaceBySessionId,
            combinedSummary,
            extraQuotaGroups,
            contextUsagesByProvider,
            claudeUsageApi,
        };
        this.lastSnapshot = snapshot;
        this.lastScanAtMs = nowMs;
        return snapshot;
    }
}

/**
 * Merge Antigravity's native GMSummary with external provider conversations (Claude Code / Codex)
 * without mutating Antigravity's persistent GMTracker state.
 */
export function mergeGMSummariesWithProviders(
    baseSummary: GMSummary | null,
    externalConversations: readonly GMConversationData[],
): GMSummary | null {
    if (externalConversations.length === 0) { return baseSummary; }
    if (!baseSummary) {
        return buildSummaryFromConversations([...externalConversations], new Date().toISOString());
    }
    const existingIds = new Set(baseSummary.conversations.map(c => c.cascadeId));
    const additions = externalConversations.filter(c => !existingIds.has(c.cascadeId));
    if (additions.length === 0) { return baseSummary; }
    return buildSummaryFromConversations([...baseSummary.conversations, ...additions], baseSummary.fetchedAt || new Date().toISOString());
}

/**
 * Convert scanned Claude Code & Codex conversations into canonical `DailyRecord[]`
 * keyed by local `YYYY-MM-DD`, computing additive tokens and historical/custom API costs.
 */
export function buildExternalProviderDailyRecords(
    externalProviders: MultiProviderSnapshot | null | undefined,
    providerFilter: 'all' | 'antigravity' | 'claude-code' | 'codex' = 'all',
    customPricing: Record<string, ModelPricing> = {},
    orchestratorPricingMode: OrchestratorPricingMode = getOrchestratorPricingMode(),
): DailyRecord[] {
    if (!externalProviders || providerFilter === 'antigravity') { return []; }
    const convs: GMConversationData[] = [];
    if (providerFilter !== 'codex' && externalProviders.claudeCode?.conversations?.length) {
        convs.push(...externalProviders.claudeCode.conversations);
    }
    if (providerFilter !== 'claude-code' && externalProviders.codex?.conversations?.length) {
        convs.push(...externalProviders.codex.conversations);
    }
    if (!convs.length) { return []; }

    type DayAcc = {
        startTime: string;
        endTime: string;
        calls: number;
        credits: number;
        inputTokens: number;
        outputTokens: number;
        thinkingTokens: number;
        cacheReadTokens: number;
        cacheCreationTokens: number;
        estimatedCost: number;
        hasPricedCost: boolean;
        models: Record<string, GMModelCycleStats & { ttftSum: number; ttftN: number; spdOut: number; spdSec: number }>;
    };
    const byDate = new Map<string, DayAcc>();
    const seenKeys = new Set<string>();

    for (const conv of convs) {
        for (let idx = 0; idx < (conv.calls?.length ?? 0); idx++) {
            const call = conv.calls[idx];
            if (!call.createdAt) { continue; }
            const ms = Date.parse(call.createdAt);
            if (!Number.isFinite(ms)) { continue; }
            const dedupKey = call.executionId || `${conv.cascadeId}:${call.createdAt}:${idx}`;
            if (seenKeys.has(dedupKey)) { continue; }
            seenKeys.add(dedupKey);
            const dateKey = toLocalDateKey(new Date(ms));
            const day = byDate.get(dateKey) ?? {
                startTime: call.createdAt, endTime: call.createdAt,
                calls: 0, credits: 0, inputTokens: 0, outputTokens: 0,
                thinkingTokens: 0, cacheReadTokens: 0, cacheCreationTokens: 0,
                estimatedCost: 0, hasPricedCost: false, models: {},
            };
            if (!byDate.has(dateKey)) { byDate.set(dateKey, day); }
            if (call.createdAt < day.startTime) { day.startTime = call.createdAt; }
            if (call.createdAt > day.endTime) { day.endTime = call.createdAt; }

            const modelKey = call.responseModel || call.model || 'unknown';
            const pricing = findPricingForDate(modelKey, customPricing, call.createdAt, undefined, orchestratorPricingMode);
            const writeTok = call.cacheCreationTokens || 0;
            const callCost = pricing
                ? costFromTokensWithCacheWrite({
                    inputTokens: call.inputTokens || 0,
                    outputTokens: call.outputTokens || 0,
                    thinkingTokens: call.thinkingTokens || 0,
                    cacheReadTokens: call.cacheReadTokens || 0,
                    cacheCreationTokens: writeTok,
                    ...(call.creditType === 'claude-cache-1h' ? { cacheCreation1hTokens: writeTok, cacheCreation5mTokens: 0 } : {}),
                }, pricing)
                : 0;

            day.calls += 1;
            day.credits += call.credits || 0;
            day.inputTokens += call.inputTokens || 0;
            day.outputTokens += call.outputTokens || 0;
            day.thinkingTokens += call.thinkingTokens || 0;
            day.cacheReadTokens += call.cacheReadTokens || 0;
            day.cacheCreationTokens += writeTok;
            if (pricing) {
                day.estimatedCost += callCost;
                day.hasPricedCost = true;
            }

            const m = day.models[modelKey] ?? (day.models[modelKey] = {
                calls: 0, credits: 0, inputTokens: 0, outputTokens: 0, thinkingTokens: 0,
                cacheReadTokens: 0, cacheCreationTokens: 0, avgTTFT: 0, cacheHitRate: 0,
                estimatedCost: 0, ttftSum: 0, ttftN: 0, spdOut: 0, spdSec: 0,
            });
            m.calls += 1;
            m.credits += call.credits || 0;
            m.inputTokens += call.inputTokens || 0;
            m.outputTokens += call.outputTokens || 0;
            m.thinkingTokens += call.thinkingTokens || 0;
            m.cacheReadTokens = (m.cacheReadTokens || 0) + (call.cacheReadTokens || 0);
            m.cacheCreationTokens = (m.cacheCreationTokens || 0) + writeTok;
            if (pricing) { m.estimatedCost = (m.estimatedCost || 0) + callCost; }
            if (call.ttftSeconds > 0) { m.ttftSum += call.ttftSeconds; m.ttftN += 1; }
            if (call.streamingSeconds > 0 && call.outputTokens > 0) {
                m.spdOut += call.outputTokens;
                m.spdSec += call.streamingSeconds;
            }
        }
    }

    const records: DailyRecord[] = [];
    for (const [date, day] of [...byDate.entries()].sort(([a], [b]) => a.localeCompare(b))) {
        const gmModelStats: Record<string, GMModelCycleStats> = {};
        for (const [modelKey, m] of Object.entries(day.models)) {
            const promptTok = m.inputTokens + (m.cacheReadTokens || 0) + (m.cacheCreationTokens || 0);
            const row: GMModelCycleStats = {
                calls: m.calls,
                credits: m.credits,
                inputTokens: m.inputTokens,
                outputTokens: m.outputTokens,
                thinkingTokens: m.thinkingTokens,
                cacheReadTokens: m.cacheReadTokens,
                cacheCreationTokens: m.cacheCreationTokens,
                avgTTFT: m.ttftN > 0 ? m.ttftSum / m.ttftN : 0,
                cacheHitRate: promptTok > 0 ? (m.cacheReadTokens || 0) / promptTok : 0,
                tokenCacheHitRate: promptTok > 0 ? (m.cacheReadTokens || 0) / promptTok : undefined,
                ...(m.spdSec > 0 ? { avgGenTokPerSec: m.spdOut / m.spdSec } : {}),
                ...(day.hasPricedCost ? { estimatedCost: m.estimatedCost } : {}),
            };
            gmModelStats[modelKey] = row;
        }
        const totalTokens = computeAdditiveTokens(day);
        const surfStats = {
            calls: day.calls,
            inputTokens: day.inputTokens,
            outputTokens: day.outputTokens,
            thinkingTokens: day.thinkingTokens,
            cacheReadTokens: day.cacheReadTokens,
            cacheCreationTokens: day.cacheCreationTokens,
            credits: day.credits,
            estimatedCost: day.estimatedCost,
        };
        const cycle: DailyCycleEntry = {
            startTime: day.startTime,
            endTime: day.endTime,
            totalReasoning: 0,
            totalToolCalls: 0,
            totalErrors: 0,
            totalInputTokens: day.inputTokens,
            totalOutputTokens: day.outputTokens,
            estSteps: day.calls,
            modelNames: Object.keys(gmModelStats),
            gmTotalCalls: day.calls,
            gmTotalCredits: day.credits,
            gmTotalTokens: day.inputTokens + day.outputTokens,
            gmTotalAllTokens: totalTokens,
            ...(day.cacheReadTokens > 0 ? { gmTotalCacheRead: day.cacheReadTokens } : {}),
            ...(day.cacheCreationTokens > 0 ? { gmTotalCacheCreation: day.cacheCreationTokens } : {}),
            ...(day.thinkingTokens > 0 ? { gmTotalThinkingTokens: day.thinkingTokens } : {}),
            ...(day.hasPricedCost ? { estimatedCost: day.estimatedCost } : {}),
            gmModelStats,
            surface: 'cli',
            surfaceBreakdown: { cli: surfStats },
        };
        records.push({ date, cycles: [cycle] });
    }
    return records;
}

/** Merge current-month totals from external provider `DailyRecord[]` into a `MonthCostBreakdown`. */
export function mergeMonthCostBreakdowns(
    base: MonthCostBreakdown | undefined,
    extRecords: readonly DailyRecord[],
    year: number,
    month: number,
): MonthCostBreakdown | undefined {
    const prefix = `${year}-${String(month).padStart(2, '0')}`;
    const extMonth = extRecords.filter(r => r.date.startsWith(prefix));
    if (!extMonth.length) { return base; }
    const modelMap = new Map<string, MonthModelCost>();
    for (const m of base?.models ?? []) {
        modelMap.set(m.name, { ...m });
    }
    let grandTotal = base?.grandTotal ?? 0;
    let cycleCount = base?.cycleCount ?? 0;
    let earliestDate = base?.earliestDate ?? '';
    for (const rec of extMonth) {
        if (!earliestDate || rec.date < earliestDate) { earliestDate = rec.date; }
        for (const c of rec.cycles) {
            cycleCount++;
            grandTotal += c.estimatedCost || 0;
            if (!c.gmModelStats) { continue; }
            for (const [rawName, gm] of Object.entries(c.gmModelStats)) {
                const name = normalizeModelDisplayName(rawName) || rawName;
                const prev = modelMap.get(name) ?? { name, totalCost: 0, calls: 0, inputTokens: 0, outputTokens: 0, thinkingTokens: 0, credits: 0 };
                prev.totalCost += gm.estimatedCost || 0;
                prev.calls += gm.calls || 0;
                prev.inputTokens += gm.inputTokens || 0;
                prev.outputTokens += gm.outputTokens || 0;
                prev.thinkingTokens += gm.thinkingTokens || 0;
                prev.credits += gm.credits || 0;
                modelMap.set(name, prev);
            }
        }
    }
    return {
        year,
        month,
        grandTotal,
        cycleCount,
        earliestDate,
        models: [...modelMap.values()].sort((a, b) => b.totalCost - a.totalCost),
    };
}

/**
 * Project detected local Claude Code & Codex accounts/quotas into `AccountSnapshot[]`
 * so the Account Panel displays all known AI providers alongside Antigravity accounts.
 */
export function buildExternalProviderAccountSnapshots(
    externalProviders: MultiProviderSnapshot | null | undefined,
    nowMs = Date.now(),
): AccountSnapshot[] {
    if (!externalProviders) { return []; }
    const out: AccountSnapshot[] = [];

    const pushProvider = (
        agg: ProviderAggregateSnapshot | undefined,
        meta: {
            provider: 'codex' | 'claude-code';
            name: string;
            sourceNote: string;
            defaultPlan: string;
            shortPrefix: string;
        },
    ) => {
        if (!agg || !agg.enabled) { return; }
        const hasSignal = Boolean(agg.available || agg.quota || agg.activeSession || agg.todayTotals.calls > 0);
        if (!hasSignal) { return; }

        const resetPools: ResetPool[] = [];
        const allResetTimes: string[] = [];
        const addWindow = (winKey: '5h' | '7d', winLabel: string, win: { remainingPercent: number | null; usedPercent: number | null; resetAtMs: number | null } | null | undefined) => {
            if (!win && !agg.quota) { return; }
            if (!win) { return; }
            const resetIso = typeof win.resetAtMs === 'number' && Number.isFinite(win.resetAtMs) && win.resetAtMs > 0
                ? new Date(win.resetAtMs).toISOString()
                : '';
            if (resetIso && !allResetTimes.includes(resetIso)) {
                allResetTimes.push(resetIso);
            }
            const rem = typeof win.remainingPercent === 'number' && Number.isFinite(win.remainingPercent)
                ? Math.max(0, Math.min(100, win.remainingPercent))
                : undefined;
            const used = typeof win.usedPercent === 'number' && Number.isFinite(win.usedPercent)
                ? win.usedPercent
                : (rem !== undefined ? 100 - rem : 0);
            resetPools.push({
                pool: `${meta.provider}:${winKey}`,
                resetTime: resetIso,
                modelLabels: [`${meta.shortPrefix} · ${winLabel}`],
                modelIds: [`${meta.provider}:${winKey}`],
                hasUsage: used > 0,
                ...(rem !== undefined ? { remainingPercent: rem } : {}),
            });
        };

        addWindow('5h', '5h', agg.quota?.fiveHour);
        addWindow('7d', '7d', agg.quota?.weekly);

        allResetTimes.sort();
        const planRaw = (agg.quota?.planType || agg.accountIdentity?.planType || '').trim();
        const planName = planRaw || meta.defaultPlan;
        const tierName = agg.activeAccountLabel || (planRaw ? `${meta.defaultPlan} ${planRaw}` : meta.defaultPlan);
        const lastSeenMs = agg.quota?.updatedAtMs ?? agg.lastScanAtMs ?? nowMs;
        const credits = typeof agg.quota?.creditsBalance === 'number' && Number.isFinite(agg.quota.creditsBalance)
            ? [{ creditType: `${meta.shortPrefix} Credits`, creditAmount: agg.quota.creditsBalance }]
            : undefined;
        const identityEmail = (agg.accountIdentity?.email || '').trim();
        const identityName = (agg.accountIdentity?.name || '').trim();
        const resolvedName = identityName && identityName.toLowerCase() !== meta.name.toLowerCase()
            ? `${meta.name} · ${identityName}`
            : meta.name;

        out.push({
            email: identityEmail || meta.sourceNote,
            accountHandle: `provider:${meta.provider}`,
            name: resolvedName,
            planName,
            tierName,
            earliestResetTime: allResetTimes[0] || '',
            allResetTimes,
            resetPools,
            isActive: true,
            lastSeen: new Date(lastSeenMs).toISOString(),
            ...(credits ? { credits } : {}),
            provider: meta.provider,
        });
    };

    pushProvider(externalProviders.codex, {
        provider: 'codex',
        name: 'Codex (ChatGPT)',
        sourceNote: 'Local CLI (~/.codex)',
        defaultPlan: 'ChatGPT',
        shortPrefix: 'Codex',
    });
    pushProvider(externalProviders.claudeCode, {
        provider: 'claude-code',
        name: 'Claude Code',
        sourceNote: 'Local CLI (~/.claude)',
        defaultPlan: 'Claude',
        shortPrefix: 'Claude Code',
    });

    return out;
}

export interface ExternalQuotaResetEvent {
    provider: ExternalProviderId;
    providerLabel: string;
    window: '5h' | '7d';
    resetAtMs: number;
    previousRemainingPercent: number;
    currentRemainingPercent: number;
}

export interface TrackedExternalQuotaWindow {
    remainingPercent: number;
    resetAtMs: number;
    observedAtMs: number;
}

export interface SerializedExternalQuotaResetState {
    tracked: Record<string, TrackedExternalQuotaWindow>;
    notifiedKeys: string[];
}

/**
 * Tracks 5h/7d quota windows across external AI providers (Codex, Claude Code)
 * and emits one-time reset notifications whenever a used quota window resets or recovers.
 */
export class ExternalQuotaResetTracker {
    private readonly tracked = new Map<string, TrackedExternalQuotaWindow>();
    private readonly notifiedKeys = new Set<string>();
    private dirty = false;

    restore(raw: unknown): void {
        this.tracked.clear();
        this.notifiedKeys.clear();
        this.dirty = false;
        if (!raw || typeof raw !== 'object') { return; }
        const rec = raw as Partial<SerializedExternalQuotaResetState>;
        if (rec.tracked && typeof rec.tracked === 'object') {
            for (const [k, v] of Object.entries(rec.tracked)) {
                if (!v || typeof v !== 'object') { continue; }
                const rem = Number(v.remainingPercent);
                const resetAtMs = Number(v.resetAtMs);
                const observedAtMs = Number(v.observedAtMs);
                if (Number.isFinite(rem) && Number.isFinite(resetAtMs) && resetAtMs > 0) {
                    this.tracked.set(k, {
                        remainingPercent: Math.max(0, Math.min(100, rem)),
                        resetAtMs,
                        observedAtMs: Number.isFinite(observedAtMs) ? observedAtMs : 0,
                    });
                }
            }
        }
        if (Array.isArray(rec.notifiedKeys)) {
            for (const key of rec.notifiedKeys.slice(-200)) {
                if (typeof key === 'string' && key) {
                    this.notifiedKeys.add(key);
                }
            }
        }
    }

    serialize(): SerializedExternalQuotaResetState {
        return {
            tracked: Object.fromEntries(this.tracked.entries()),
            notifiedKeys: [...this.notifiedKeys].slice(-200),
        };
    }

    consumeDirty(): boolean {
        const was = this.dirty;
        this.dirty = false;
        return was;
    }

    check(
        snapshot: MultiProviderSnapshot | null | undefined,
        nowMs = Date.now(),
    ): ExternalQuotaResetEvent[] {
        const events: ExternalQuotaResetEvent[] = [];
        const candidates: ReadonlyArray<{
            provider: ExternalProviderId;
            providerLabel: string;
            agg: ProviderAggregateSnapshot | undefined;
        }> = [
            { provider: 'codex', providerLabel: 'Codex (ChatGPT)', agg: snapshot?.codex },
            { provider: 'claude-code', providerLabel: 'Claude Code', agg: snapshot?.claudeCode },
        ];

        for (const { provider, providerLabel, agg } of candidates) {
            const windows: ReadonlyArray<{ winKey: '5h' | '7d'; win: { remainingPercent: number | null; resetAtMs: number | null } | null | undefined }> = [
                { winKey: '5h', win: agg?.quota?.fiveHour },
                { winKey: '7d', win: agg?.quota?.weekly },
            ];

            for (const { winKey, win } of windows) {
                const trackKey = `${provider}:${winKey}`;
                const prev = this.tracked.get(trackKey);
                const curRem = typeof win?.remainingPercent === 'number' && Number.isFinite(win.remainingPercent)
                    ? Math.max(0, Math.min(100, win.remainingPercent))
                    : null;
                const curReset = typeof win?.resetAtMs === 'number' && Number.isFinite(win.resetAtMs) && win.resetAtMs > 0
                    ? win.resetAtMs
                    : null;

                // 1. Previously tracked used window crossed its reset timestamp
                if (prev && prev.remainingPercent < 99.5 && prev.resetAtMs <= nowMs) {
                    const notifyKey = `${trackKey}:${Math.floor(prev.resetAtMs / 60_000)}`;
                    if (!this.notifiedKeys.has(notifyKey)) {
                        this.notifiedKeys.add(notifyKey);
                        events.push({
                            provider,
                            providerLabel,
                            window: winKey,
                            resetAtMs: prev.resetAtMs,
                            previousRemainingPercent: prev.remainingPercent,
                            currentRemainingPercent: curRem ?? 100,
                        });
                    }
                    this.tracked.delete(trackKey);
                    this.dirty = true;
                } else if (
                    // 2. Active window rolled forward to a newer reset cycle with materially restored quota
                    prev
                    && prev.remainingPercent <= 85
                    && curRem !== null
                    && curReset !== null
                    && curReset > prev.resetAtMs + 5 * 60_000
                    && (curRem >= prev.remainingPercent + 15 || curRem >= 95)
                ) {
                    const notifyKey = `${trackKey}:${Math.floor(prev.resetAtMs / 60_000)}`;
                    if (!this.notifiedKeys.has(notifyKey)) {
                        this.notifiedKeys.add(notifyKey);
                        events.push({
                            provider,
                            providerLabel,
                            window: winKey,
                            resetAtMs: prev.resetAtMs,
                            previousRemainingPercent: prev.remainingPercent,
                            currentRemainingPercent: curRem,
                        });
                    }
                    this.tracked.delete(trackKey);
                    this.dirty = true;
                }

                // Update tracked pending window if we currently observe usage with a future reset time
                if (curRem !== null && curReset !== null && curReset > nowMs && curRem < 99.5) {
                    const existing = this.tracked.get(trackKey);
                    const minRem = existing && Math.abs(existing.resetAtMs - curReset) <= 5 * 60_000
                        ? Math.min(existing.remainingPercent, curRem)
                        : curRem;
                    if (!existing || Math.abs(existing.resetAtMs - curReset) > 60_000 || Math.abs(existing.remainingPercent - minRem) >= 1) {
                        this.tracked.set(trackKey, {
                            remainingPercent: minRem,
                            resetAtMs: curReset,
                            observedAtMs: nowMs,
                        });
                        this.dirty = true;
                    }
                }
            }
        }

        return events;
    }
}
