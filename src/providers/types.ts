// ─── Multi-Provider Telemetry Types ──────────────────────────────────────────
// Shared pure-TypeScript contracts for Antigravity, Claude Code, and Codex
// (ChatGPT) scanners, status bar indicators, and dashboard projections.
//
// Zero VS Code, DOM, or external npm dependencies.

import type { GMCallEntry, GMConversationData, GMSummary } from '../gm/types';
import type { ModelQuotaGroup } from '../model-quota';
import type { ContextBreakdownSnapshot } from '../context-breakdown';
import type { ContextUsage } from '../tracker';
import type { ClaudeUsageApiStatus } from './claude-usage-api';

export type { ClaudeUsageApiState, ClaudeUsageApiStatus } from './claude-usage-api';

export type ProviderId = 'antigravity' | 'claude-code' | 'codex';

export type ExternalProviderId = Exclude<ProviderId, 'antigravity'>;

export type AgentKey = 'antigravity-gemini' | 'antigravity-claude' | 'claude-code' | 'codex';

export interface AgentActivityIndicator {
    isRunning: boolean;
    unreadCompleted: number;
}

export type AgentActivityStateMap = Partial<Record<AgentKey, AgentActivityIndicator>>;

export interface ProviderCacheSizes {
    antigravityBytes: number | null;
    antigravityBrainBytes: number | null;
    antigravityChatsBytes: number | null;
    claudeCodeBytes: number | null;
    codexBytes: number | null;
    scannedAtMs: number;
}

export interface PoolContextDisplay {
    usedTokens: number;
    limitTokens: number;
    usagePercent: number;
    isOverflow?: boolean;
    hasGaps?: boolean;
    modelDisplayName?: string;
    title?: string;
    cascadeId?: string;
    compactionCount?: number;
    latestTtftSeconds?: number | null;
    cacheHitPct?: number | null;
    /** Epoch ms of the latest message/activity for this pool context (used for warm/cold indicator). */
    lastUpdatedMs?: number;
    /** Prompt cache TTL in seconds before this context is considered cold/stale. */
    cacheTtlSeconds?: number;
}

export interface AntigravityPoolContexts {
    gemini?: PoolContextDisplay | null;
    claude?: PoolContextDisplay | null;
}

export interface ProviderQuotaWindow {
    /** Used percentage (0..100). */
    usedPercent: number | null;
    /** Remaining percentage (0..100). */
    remainingPercent: number | null;
    /** Epoch ms when this window resets, or null if unknown. */
    resetAtMs: number | null;
    /** Window duration in minutes (e.g. 300 for 5h, 10080 for 7d). */
    windowMinutes: number;
}

export interface ProviderQuotaSnapshot {
    provider: ProviderId;
    label: string;
    planType?: string | null;
    creditsBalance?: number | null;
    fiveHour?: ProviderQuotaWindow | null;
    weekly?: ProviderQuotaWindow | null;
    source: 'live' | 'bridge' | 'jsonl' | 'estimated';
    updatedAtMs: number;
}

export interface ProviderContextSnapshot {
    provider: ProviderId;
    sessionId: string;
    title: string;
    model: string;
    modelDisplay: string;
    workspacePath: string;
    usedTokens: number;
    limitTokens: number;
    usagePercent: number;
    inputTokens: number;
    outputTokens: number;
    thinkingTokens: number;
    cacheReadTokens: number;
    cacheWriteTokens: number;
    lastUpdatedMs: number;
    /** Optional native model context window before auto-compact cap (e.g. 1_000_000). */
    nativeLimitTokens?: number;
    /** Optional resolved auto-compact ceiling (e.g. 256_000 or 512_000) when configured. */
    compactLimitTokens?: number | null;
    /** Optional richer breakdown for Context tab / hover tooltip. */
    breakdown?: ContextBreakdownSnapshot | null;
    /** True when this session comes from a subagent / sidechain. */
    isSubagent?: boolean;
    /** Number of auto-compaction boundaries observed in this session. */
    compactionCount?: number;
    /** Latest measured first-token latency in seconds (when available). */
    latestTtftSeconds?: number | null;
    /** Latest turn prompt cache hit percentage (0..100). */
    cacheHitPct?: number | null;
    /** Prompt cache TTL in seconds (e.g. 300 for 5m ephemeral, 3600 for 1h ephemeral). */
    cacheTtlSeconds?: number;
    /** Estimated 1x API USD cost to re-cache `usedTokens` on a cold resume (null when unpriced). */
    coldResumeCostUsd?: number | null;
}

export interface ProviderDailyTotals {
    dateKey: string;
    calls: number;
    inputTokens: number;
    outputTokens: number;
    thinkingTokens: number;
    cacheReadTokens: number;
    cacheCreationTokens: number;
    estimatedCostUsd: number;
    hasUnpricedCalls: boolean;
}

export interface UsagePeriodMetric {
    tokens: number;
    costUsd: number;
}

export interface ProviderPeriodUsageSummary {
    today: UsagePeriodMetric;
    week: UsagePeriodMetric;
    month: UsagePeriodMetric;
    total: UsagePeriodMetric;
    active5h?: UsagePeriodMetric;
}

export interface ProviderAggregateSnapshot {
    provider: ExternalProviderId;
    enabled: boolean;
    available: boolean;
    activeSession: ProviderContextSnapshot | null;
    allSessions: ProviderContextSnapshot[];
    conversations: GMConversationData[];
    workspaceBySessionId: Record<string, string>;
    lastActivityBySessionId: Record<string, number>;
    quota: ProviderQuotaSnapshot | null;
    todayTotals: ProviderDailyTotals;
    periodUsage?: ProviderPeriodUsageSummary;
    sessionCostUsd: number | null;
    activeAccountLabel?: string;
    accountIdentity?: {
        email?: string;
        name?: string;
        planType?: string;
    } | null;
    isRunning?: boolean;
    lastCompletedAtMs?: number | null;
    runningSessionId?: string | null;
    lastScanAtMs: number;
    scanError?: { atMs: number; stale: boolean };
}

export interface MultiProviderSnapshot {
    claudeCode: ProviderAggregateSnapshot;
    codex: ProviderAggregateSnapshot;
    combinedConversations: GMConversationData[];
    workspaceBySessionId: Record<string, string>;
    combinedSummary: GMSummary | null;
    extraQuotaGroups: ModelQuotaGroup[];
    /** Per-provider ContextUsage compatible projections (for active workspace). */
    contextUsagesByProvider: Partial<Record<ExternalProviderId, ContextUsage>>;
    /** Opt-in Claude Code usage API poller status (token-free). */
    claudeUsageApi?: ClaudeUsageApiStatus;
}

/** Strip personal `accountIdentity` metadata from external providers when privacy masking is active. */
export function redactExternalProvidersForPrivacy(
    ext: MultiProviderSnapshot | null | undefined,
    privacyMasked: boolean,
): MultiProviderSnapshot | null | undefined {
    if (!privacyMasked || !ext) { return ext; }
    return {
        ...ext,
        claudeCode: ext.claudeCode?.accountIdentity ? { ...ext.claudeCode, accountIdentity: null } : ext.claudeCode,
        codex: ext.codex?.accountIdentity ? { ...ext.codex, accountIdentity: null } : ext.codex,
    };
}

export const DEFAULT_PROMPT_CACHE_TTL_SECONDS = 300;
export const DEFAULT_ANTIGRAVITY_STALE_SECONDS = 3600;

export function isContextCacheCold(
    lastUpdatedMs: number | undefined,
    ttlSeconds: number,
    nowMs: number,
): boolean {
    if (typeof lastUpdatedMs !== 'number' || !Number.isFinite(lastUpdatedMs) || lastUpdatedMs <= 0) {
        return false;
    }
    return nowMs - lastUpdatedMs > ttlSeconds * 1000;
}

export function formatCompactAge(ageMs: number): string {
    const mins = Math.max(1, Math.floor(ageMs / 60_000));
    if (mins < 60) { return `${mins}m`; }
    const hours = Math.floor(mins / 60);
    if (hours < 48) { return `${hours}h`; }
    return `${Math.floor(hours / 24)}d`;
}

export function clampPercent(value: unknown): number | null {
    if (typeof value !== 'number' || !Number.isFinite(value)) { return null; }
    return Math.max(0, Math.min(100, value));
}

export function toModelQuotaGroup(snapshot: ProviderQuotaSnapshot): ModelQuotaGroup {
    const label = snapshot.provider === 'claude-code' ? 'Claude Code' : 'Codex (ChatGPT)';
    const key = `provider:${snapshot.provider}`;
    const fiveRem = snapshot.fiveHour?.remainingPercent ?? null;
    const fiveResetMs = snapshot.fiveHour?.resetAtMs ?? null;
    const fiveResetIso = fiveResetMs !== null && Number.isFinite(fiveResetMs) && fiveResetMs > 0
        ? new Date(fiveResetMs).toISOString()
        : null;
    const weekRem = snapshot.weekly?.remainingPercent ?? null;
    const weekResetMs = snapshot.weekly?.resetAtMs ?? null;
    const weekResetIso = weekResetMs !== null && Number.isFinite(weekResetMs) && weekResetMs > 0
        ? new Date(weekResetMs).toISOString()
        : null;

    const primaryFrac = fiveRem !== null ? fiveRem / 100 : (weekRem !== null ? weekRem / 100 : null);
    const primaryResetAt = fiveResetMs ?? weekResetMs ?? null;
    const primaryResetIso = fiveResetIso ?? weekResetIso ?? null;

    return {
        key,
        label,
        tagTitle: snapshot.planType ? `${snapshot.planType}` : undefined,
        efforts: [],
        readings: primaryFrac !== null || primaryResetIso !== null
            ? [{
                model: key,
                label,
                remaining: primaryFrac,
                resetTime: primaryResetIso,
                resetAt: primaryResetAt,
            }]
            : [],
        members: [{
            key,
            label,
            tagTitle: snapshot.planType ? `${snapshot.planType}` : undefined,
            efforts: [],
            readings: primaryFrac !== null || primaryResetIso !== null
                ? [{
                    model: key,
                    label,
                    remaining: primaryFrac,
                    resetTime: primaryResetIso,
                    resetAt: primaryResetAt,
                }]
                : [],
        }],
        minimum: primaryFrac,
        maximum: primaryFrac,
        quotaDiffers: false,
        resetDiffers: false,
        missingQuota: primaryFrac === null,
        missingReset: primaryResetAt === null,
        resetTime: primaryResetIso,
        ...(snapshot.fiveHour ? {
            fiveHourQuota: {
                bucketId: `${key}:5h`,
                window: '5h',
                displayName: `${label} (5h)`,
                remainingFraction: snapshot.fiveHour.remainingPercent !== null
                    ? snapshot.fiveHour.remainingPercent / 100
                    : null,
                resetTime: fiveResetIso,
                resetAt: fiveResetMs,
            },
        } : {}),
        ...(snapshot.weekly ? {
            weeklyQuota: {
                bucketId: `${key}:weekly`,
                window: 'weekly',
                displayName: `${label} (7d)`,
                remainingFraction: snapshot.weekly.remainingPercent !== null
                    ? snapshot.weekly.remainingPercent / 100
                    : null,
                resetTime: weekResetIso,
                resetAt: weekResetMs,
            },
        } : {}),
    };
}

export function normalizeProviderWorkspacePath(rawPath?: string | null): string {
    if (!rawPath || typeof rawPath !== 'string') { return ''; }
    let cleaned = rawPath.trim();
    if (!cleaned) { return ''; }
    if (/^file:\/\//i.test(cleaned)) {
        try {
            const url = new URL(cleaned);
            cleaned = decodeURIComponent(url.pathname || '');
            if (/^\/[A-Za-z]:\//.test(cleaned)) {
                cleaned = cleaned.slice(1);
            }
        } catch {
            cleaned = cleaned.replace(/^file:\/\//i, '');
        }
    }
    cleaned = cleaned.replace(/\\/g, '/').replace(/\/+$/, '');
    if (/^[A-Za-z]:$/.test(cleaned)) {
        cleaned += '/';
    }
    return process.platform === 'win32' ? cleaned.toLowerCase() : cleaned;
}

export function doWorkspacePathsMatch(sessionCwd: string, workspaceUris: readonly string[]): boolean {
    if (!sessionCwd || workspaceUris.length === 0) { return false; }
    const normSession = normalizeProviderWorkspacePath(sessionCwd);
    if (!normSession) { return false; }
    for (const root of workspaceUris) {
        const normRoot = normalizeProviderWorkspacePath(root);
        if (!normRoot) { continue; }
        if (normSession === normRoot) { return true; }
        if (normSession.startsWith(normRoot.endsWith('/') ? normRoot : `${normRoot}/`)) { return true; }
        if (normRoot.startsWith(normSession.endsWith('/') ? normSession : `${normSession}/`)) { return true; }
    }
    return false;
}

export function sumCallTokensAdditive(call: Pick<GMCallEntry, 'inputTokens' | 'outputTokens' | 'cacheReadTokens' | 'cacheCreationTokens'>): number {
    return Math.max(0, call.inputTokens || 0)
        + Math.max(0, call.outputTokens || 0)
        + Math.max(0, call.cacheReadTokens || 0)
        + Math.max(0, call.cacheCreationTokens || 0);
}

export type DashboardProviderFilter = 'all' | 'antigravity' | 'claude-code' | 'codex';

export interface ClaudeBridgeInstallStatus {
    state: 'connected' | 'not_configured' | 'custom_existing';
    command: string | null;
    bridgeScriptPath: string;
    settingsPath: string;
    hasBackup?: boolean;
}

/** Quota readings older than 10 minutes are displayed with a `~` prefix and muted/gray color. */
export const DEFAULT_QUOTA_STALE_MS = 10 * 60_000;

export function isQuotaDataStale(
    updatedAtMs: number | null | undefined,
    nowMs: number,
    staleThresholdMs: number = DEFAULT_QUOTA_STALE_MS,
): boolean {
    if (typeof updatedAtMs !== 'number' || !Number.isFinite(updatedAtMs) || updatedAtMs <= 0) {
        return false;
    }
    return nowMs - updatedAtMs > staleThresholdMs;
}
