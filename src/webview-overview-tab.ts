import { aiCreditTotal } from './account-credits';
import {
    formatClockTime,
    formatNumber,
    getCopyRegister,
    getLanguage,
    renderDualLayerHelpButtonHtml,
    t,
    tBi,
    tHtml,
    tReg,
    tRegHtml,
    type CopyRegister,
} from './i18n-core';
import {
    contextCategory,
    computeContextHealthScore,
    isClaudeFamilyModel,
    renderPartition7BarSvgHtml,
} from './webview-context-tab';
import { getDaysUntilBillingDay } from './billing-day';
import {
    formatCurrencyAmount,
    formatDualCurrencyAmount,
    resolveCurrencyConfig,
    type CurrencyInput,
} from './core/currency';
import {
    projectForOverview,
    type ContextDisplayBasis,
    type ContextThresholdMarker,
    type PublishedMonitorObservation,
    type SurfaceObservationProjection,
} from './core/context-display';
import type { SwarmGroupCostSummary, SwarmTopologySnapshot } from './core/swarm-registry';
import type {
    AgentActivityStateMap,
    AntigravityPoolContexts,
    ClaudeBridgeInstallStatus,
    MultiProviderSnapshot,
    PoolContextDisplay,
    ProviderCacheSizes,
    ProviderQuotaWindow,
} from './providers/types';
import { formatCacheSizeMb } from './providers/cache-size-scanner';
import { formatResetCountdownFromMs } from './reset-time';
import { buildProviderQuickSetupBannerHtml } from './webview-models-tab';
import {
    CONTEXT_CATEGORY_META,
    CONTEXT_FREE_SPACE_META,
    buildDotMatrix,
    getMeasurementNote,
    type CompactionCheckpoint,
    type ContextBreakdownItem,
    type ContextBreakdownSnapshot,
    type ContextCategoryKey,
    type ContextCategorySegment,
    type ContextMeasurementState,
} from './context-breakdown';
import type { GMCallEntry, GMConversationData } from './gm/types';
import type { QuotaCapEstimator, QuotaCapPersistedState } from './core/quota-cap-estimator';
import {
    buildQuotaCapUiSummary, extractOverviewTelemetry, formatCompactTokens, formatOverviewCost, formatOverviewSavings,
    formatQuotaLevelPercent, getContextReading, getContextRemaining, quotaPercentage,
    resolveActiveOrchestratorRoute, selectMonitorQuotaGroups, usableCount,
    type AgyUsageCliUiStatus, type MonitorStatus, type OverviewTelemetryInput, type OverviewTelemetrySnapshot,
    type QuotaCapPoolUiSummary, type QuotaCapUiSummary, type QuotaCapWindowUiSummary,
} from './monitor-overview';
import type { ModelQuotaGroup } from './model-quota';
import {
    getModelDisplayName,
    getQuotaPoolKey,
    isShowModelShortId,
    localizePickerEffortLabel,
    normalizeModelDisplayName,
    resolveModelId,
    type ModelConfig,
    type QuotaWindowSummary,
    type UserStatusInfo,
} from './models';
import {
    analyzeUserTurnCacheStates,
    buildOrchestratorSplitCardHtml,
    computeContextWatermarks,
    computeOrchestratorSplit,
    evaluateSpeedSample,
    type ContextDualWatermark,
    type OrchestratorSplitSummary,
    type SpeedSampleEvaluation,
    type UserTurnCacheSummary,
} from './orchestrator-attribution';
import {
    costFromTokensWithCacheWrite,
    findPricingForDate,
    type ModelPricing,
    type OrchestratorPricingMode,
} from './pricing-store';
import {
    projectQuotaDisplay,
    type QuotaDirectionMode,
    type QuotaRunwayEstimate,
    type QuotaWindowMode,
} from './quota-runway';
import { formatResetAbsolute } from './reset-time';
import { parsePositivePoolResetMs } from './pool-utils';
import { quotaGroupAt } from './webview-profile-tab';
import {
    formatCachePercent,
    formatLatency,
    formatSpeed,
    type CacheState,
    type PromptCacheTtlEvaluation,
    type SpeedMetricMode,
} from './telemetry-metrics';
import type { ContextUsage } from './tracker';
import type { CdpStatus } from './app/sidecar-types';
import { ICON } from './webview-icons';
import { buildOverviewActivity, getOverviewActivityStyles } from './webview-overview-activity';
import type { RequestLedgerRow } from './webview-requests-tab';
import { esc, richTipAttrs, skeletonCard, tBiHtml, type RichTipSpec } from './webview-helpers';

// ─── Pure Compression Stats Helper (shared with statusbar.ts, zero vscode) ───

export interface CompressionStats {
    source: 'context' | 'checkpoint';
    dropTokens: number;
    dropPercent: number;
}

/**
 * Calculate compression amount for UI display.
 */
export function calculateCompressionStats(usage: ContextUsage): CompressionStats | null {
    if (!usage.compressionDetected) { return null; }

    if (usage.previousContextUsed !== undefined && usage.previousContextUsed > usage.contextUsed) {
        const dropTokens = usage.previousContextUsed - usage.contextUsed;
        const dropPercent = usage.previousContextUsed > 0
            ? (dropTokens / usage.previousContextUsed) * 100
            : 0;
        return { source: 'context', dropTokens, dropPercent };
    }

    if (usage.checkpointCompressionDrop > 0) {
        const currentInput = usage.lastModelUsage
            ? usage.lastModelUsage.inputTokens + usage.lastModelUsage.cacheReadTokens + (usage.lastModelUsage.cacheCreationTokens || 0)
            : undefined;
        const previousInput = currentInput !== undefined
            ? currentInput + usage.checkpointCompressionDrop
            : 0;
        const dropPercent = previousInput > 0
            ? (usage.checkpointCompressionDrop / previousInput) * 100
            : 0;
        return { source: 'checkpoint', dropTokens: usage.checkpointCompressionDrop, dropPercent };
    }

    return null;
}

const MAX_COMPACTION_TIP_ITEMS = 8;

function formatCompactionCheckpointLine(cp: CompactionCheckpoint): string {
    const saved = Number.isFinite(cp.savedTokens) && cp.savedTokens > 0 ? cp.savedTokens : 0;
    return `#${cp.stepIndex}: ${formatCompactTokens(cp.beforeTokens)} → ${formatCompactTokens(cp.afterTokens)} (−${formatCompactTokens(saved)})`;
}

function buildCompactionHistoryTipDetails(
    checkpoints: readonly CompactionCheckpoint[],
    effectiveCount: number,
    compression?: CompressionStats | null,
): { title: string; body: string; meta?: string } {
    const title = tBi('Session Compactions', '会话压缩次数');
    if (checkpoints.length > 0) {
        const totalReclaimed = checkpoints.reduce(
            (sum, cp) => sum + (Number.isFinite(cp.savedTokens) && cp.savedTokens > 0 ? cp.savedTokens : 0),
            0,
        );
        const shown = checkpoints.length > MAX_COMPACTION_TIP_ITEMS
            ? checkpoints.slice(-MAX_COMPACTION_TIP_ITEMS)
            : checkpoints;
        const hiddenEarlier = checkpoints.length - shown.length;
        const header = hiddenEarlier > 0
            ? tBi(
                `Showing latest ${shown.length} of ${checkpoints.length} compaction checkpoints (+${hiddenEarlier} earlier):`,
                `显示最近 ${shown.length} / ${checkpoints.length} 次压缩检查点（另有 ${hiddenEarlier} 次较早记录）：`,
            )
            : tBi(
                `${checkpoints.length === 1 ? '1 compaction checkpoint recorded' : `${checkpoints.length} compaction checkpoints recorded`}:`,
                `已记录 ${checkpoints.length} 次压缩检查点：`,
            );
        const lines = [header, ...shown.map(formatCompactionCheckpointLine)];
        const meta = totalReclaimed > 0
            ? tBi(
                `Total reclaimed: −${formatNumber(totalReclaimed)} tokens`,
                `累计释放：−${formatNumber(totalReclaimed)} tokens`,
            )
            : tBi(
                `Checkpoints recorded: ${checkpoints.length}`,
                `已记录检查点：${checkpoints.length} 个`,
            );
        return { title, body: lines.join('\n'), meta };
    }
    if (effectiveCount >= 1) {
        const base = tBi(
            'Auto-compaction detected in this session (earlier checkpoint steps are not available in the current trajectory window).',
            '检测到本会话发生过自动压缩（当前轨迹窗口中暂未包含较早检查点步骤明细）。',
        );
        const dropMeta = compression && compression.dropTokens > 0
            ? tBi(
                `Latest drop: −${formatNumber(compression.dropTokens)} tokens (${number(compression.dropPercent, 1)}%)`,
                `最近释放：−${formatNumber(compression.dropTokens)} tokens（${number(compression.dropPercent, 1)}%）`,
            )
            : undefined;
        return { title, body: base, ...(dropMeta ? { meta: dropMeta } : {}) };
    }
    return {
        title,
        body: tBi(
            'No auto-compaction has occurred in this session yet.',
            '本会话尚未发生上下文自动压缩。',
        ),
    };
}

// ─── Shared v1.17.5 / v1.17.6 Types & Banner/Runway Helpers ─────────────────

export interface MonitorStaleState {
    isStale: boolean;
    lastSuccessAtMs: number | null;
    lastError?: string | null;
}

export interface LowQuotaWarningItem {
    poolKey: string;
    label: string;
    remainingPct: number;
    windowLabel?: string;
    resetTime?: string | null;
}

export interface LowQuotaWarningState {
    threshold: number;
    pools: LowQuotaWarningItem[];
}

export interface SwarmMemberLiveRow {
    cascadeId: string;
    memberName: string;
    role?: string;
    isCoordinator?: boolean;
    relationshipKind?: 'swarm_member' | 'direct_subagent' | 'nested_helper' | 'fork';
    phase?: string;
    killed?: boolean;
    /** Assigned model from swarm manifest (strictly distinct from measuredModel). */
    assignedModel?: string | null;
    /** Actual model measured from RPC telemetry. */
    measuredModel?: string | null;
    contextPct?: number | null;
    contextUsedTokens?: number | null;
    contextLimitTokens?: number | null;
    directCostUsd?: number | null;
    recordedCalls?: number;
    unpricedCalls?: number;
    lastObservedAt?: number | null;
    isInspected?: boolean;
    isLockedRoot?: boolean;
}

export interface SwarmOverviewDisplayData {
    rootId: string;
    title?: string;
    members: readonly SwarmMemberLiveRow[];
    totalMemberCount?: number;
    observedMemberCount?: number;
    partialCoverage?: boolean;
    /** Deduplicated inclusive group cost across unique logical calls (USD). */
    groupTotalCostUsd?: number | null;
    groupUnpricedCalls?: number;
    membersWithCalls?: number;
    lastSweepAtMs?: number | null;
}

export interface HandoffV2PreviewData {
    subjectCascadeId: string;
    dataRevision: number;
    markdown: string;
    generatedAtMs?: number;
}

export interface CompactionRecoveryBriefData {
    eventKey: string;
    cascadeId: string;
    model?: string;
    role?: string;
    branch?: string;
    beforeTokens?: number | null;
    afterTokens?: number | null;
    savedTokens?: number | null;
    summaryText: string;
    observedAtMs?: number;
    dismissed?: boolean;
}

export interface OverviewExtras extends OverviewTelemetryInput {
    /** Window-scoped display handle for the usage shown in diagnostics. */
    diagnosticsHandle?: string;
    /** Same projection as the requests tab, including scoped labels and per-call prices. */
    requests?: readonly RequestLedgerRow[];
    historyNotice?: string;
    /** Shared with Context and HUD for this subject and render only. Null means no readings. */
    activeOverviewTelemetry?: OverviewTelemetrySnapshot | null;
    contextBreakdown?: ContextBreakdownSnapshot | null;
    quotaRunways?: Record<string, QuotaRunwayEstimate>;
    isCustomModelActive?: boolean;
    staleState?: MonitorStaleState | null;
    /** v1.17.6: Surface identifier ('ide' | 'app-sidecar'). */
    surface?: 'ide' | 'app-sidecar';
    /** v1.17.6: Orchestrator pricing mode ('mapped' | 'strict'). */
    orchestratorPricingMode?: OrchestratorPricingMode;
    /** v1.17.6: Display currency & optional custom FX rate. */
    displayCurrency?: CurrencyInput;
    /** v1.17.6: Low-quota threshold percentage (0 = disabled, 1..99 = active). */
    quotaNotificationThreshold?: number;
    /** v1.17.6: Explicit pre-computed low-quota warning banner state. */
    lowQuotaWarning?: LowQuotaWarningState | null;
    /** v1.17.6: Pre-computed user-turn cache start & +Δ net growth summary. */
    turnCacheInfo?: UserTurnCacheSummary | null;
    /** v1.17.6: Pre-computed dual context watermarks (compaction limit + 200k tier). */
    watermarks?: ContextDualWatermark | null;
    /** v1.17.6: Pre-computed sparse-sample speed evaluation. */
    speedSample?: SpeedSampleEvaluation | null;
    /** v1.17.6: Pre-computed Orchestrator vs Executor breakdown. */
    orchestratorSplit?: OrchestratorSplitSummary | null;
    /** v1.17.6: Optional per-conversation GM call records for live split/turn analysis. */
    gmConversations?: Record<string, GMConversationData>;
    /** v1.18 D9: Single frozen observation backing cross-surface parity. */
    observation?: PublishedMonitorObservation | null;
    /** v1.18 D9: Active inspected worker/subagent cascade ID (when inspecting without changing lockedRootId). */
    inspectedMemberId?: string | null;
    /** v1.18 D9: Display label/title for the currently inspected member. */
    inspectedMemberLabel?: string | null;
    /** v1.18 D9: Currently locked main coordinator cascade ID (if any). */
    lockedRootId?: string | null;
    /** v1.18 D9: True when the locked root is transiently absent (pending, never silently cleared). */
    lockPendingUnavailable?: boolean;
    /** v1.18 D9: Optional non-intrusive offer to retarget lockedRootId to a newly focused main conversation. */
    retargetOfferId?: string | null;
    /** v1.18 D9: Optional display title for the retarget offer target. */
    retargetOfferTitle?: string | null;
    /** Conversations available from this host, distinct from manifest-only membership. */
    readableMemberIds?: ReadonlySet<string>;
    /** v1.18 D9: Optional pre-aggregated Swarm / Subagents live tracking payload. */
    swarmOverview?: SwarmOverviewDisplayData | null;
    /** v1.18 D9: Optional raw Swarm topology snapshot (auto-projected if swarmOverview omitted). */
    swarmTopology?: SwarmTopologySnapshot | null;
    swarmGroupCost?: SwarmGroupCostSummary | null;
    /** v1.18 §5.2.4: Optional pre-populated Handoff v2 preview bound to (subjectCascadeId, dataRevision). */
    handoffPreview?: HandoffV2PreviewData | null;
    /** v1.18 §5.2.4: Optional read-only Compaction Recovery Brief card (dismissible, never auto-injected). */
    recoveryBrief?: CompactionRecoveryBriefData | null;
    /** v1.18 §5.2.1: Optional active Prompt Cache 5m idle TTL heuristic evaluation. */
    cacheTtl?: PromptCacheTtlEvaluation | null;
    /** v1.18 D9: Active context percentage display basis ('compaction' | 'native'). */
    contextPctBasis?: ContextDisplayBasis;
    /** v1.18 §5.2.2: Active speed metric mode ('decode' | 'e2e'). */
    speedMetricMode?: SpeedMetricMode;
    /** v1.18 §5.2.3: Active quota display window ('5h' | '7d' | 'tightest'). */
    quotaWindowMode?: QuotaWindowMode;
    /** v1.18 §5.2.3: Active quota percentage direction ('remaining' | 'used'). */
    quotaDirectionMode?: QuotaDirectionMode;
    /** v1.18.1: Whether user dismissed the App Overlays & CDP quick-setup banner. */
    appOnboardingDismissed?: boolean;
    /** v1.18.1: Current App CDP status (used to auto-hide onboarding banner once overlays are active). */
    cdpStatus?: CdpStatus | null;
    /** v1.18.1: Whether App Top-Right Status Bar CDP overlay is enabled. */
    appTopBarEnabled?: boolean;
    /** v1.18.1: Whether App Composer Context Ring CDP overlay is enabled. */
    appComposerRingEnabled?: boolean;
    /** v1.18.4: Optional pre-projected per-pool `5h` & `7d` implied quota cap summary. */
    quotaCapSummary?: QuotaCapUiSummary | null;
    /** v1.18.4: Optional raw `QuotaCapEstimator` or persisted state (auto-projected when `quotaCapSummary` omitted). */
    quotaCapEstimator?: QuotaCapEstimator | QuotaCapPersistedState | null;
    /** v1.18.4: Optional `agy usage` CLI calibration status. */
    agyUsageCliStatus?: Partial<AgyUsageCliUiStatus> | null;
    /** v1.18.4: Optional viewport width in CSS px (`<=360px` triggers narrow compact layout). */
    viewportWidthPx?: number | null;
    /** v1.18.4: Optional privacy mask flag (defaults to `true`). */
    privacyMasked?: boolean;
    /** v1.18.4: Optional active account key for quota cap series lookup. */
    account?: string | null;
    /** v1.18.4: Whether compact bars/pills display estimated quota value. */
    showQuotaValue?: boolean;
    /** v2.1: Plain-first vs Developer technical terminology register. */
    copyRegister?: CopyRegister;
    /** v2.1: Orthogonal colorblind-safe SVG pattern overlay flag. */
    a11yPatternOverlay?: boolean;
    /** v2.1: Optional raw partition counts for Overview compact partition bar. */
    partitionTokens?: Readonly<Partial<Record<string, number>>> | null;
    /** v2.1: Optional pre-computed remaining turns headroom estimate (`~N turns`). */
    headroomTurns?: number | null;
    /** v2.1: Whether Lock to Main Chat (`#lockRootBtn`) is currently active. */
    lockToMainAgent?: boolean;
    /** v2.1: True when 0 retained/recent conversations exist (`D14` `#ovRestoreSessionsBtn`). */
    hasZeroRetainedSessions?: boolean;
    /** Multi-provider external telemetry & Claude statusLine bridge state. */
    externalProviders?: MultiProviderSnapshot | null;
    /** True while the first external provider scan is deferred (render skeleton cards). */
    externalProvidersLoading?: boolean;
    providerCacheSizes?: ProviderCacheSizes | null;
    antigravityPoolContexts?: AntigravityPoolContexts | null;
    agentActivityState?: AgentActivityStateMap | null;
    claudeBridgeStatus?: ClaudeBridgeInstallStatus | null;
}

export interface OverviewBriefGeneratorInput {
    readonly sessionTitle?: string | null;
    readonly modelLabel?: string | null;
    readonly usedTokens?: number | null;
    readonly limitTokens?: number | null;
    readonly basis?: ContextDisplayBasis;
    readonly headroomTurns?: number | null;
    readonly largestItems?: ReadonlyArray<{ readonly title: string; readonly tokens: number }>;
    readonly beforeCompactionTokens?: number | null;
    readonly afterCompactionTokens?: number | null;
    readonly cacheReusePct?: number | null;
    readonly quotaSummaryLine?: string | null;
}

/**
 * Generates 3 distinct, non-overlapping copyable Markdown briefs (`CC-38`):
 * 1. `'context'` (`/context` live telemetry diagnostic table)
 * 2. `'handoff'` (`Handoff Brief v2` continuation prompt for starting a fresh chat)
 * 3. `'recovery'` (`Compaction Recovery Brief` post-compaction delta & verification checklist)
 */
export function buildDistinctOverviewBriefMarkdown(
    kind: 'context' | 'handoff' | 'recovery',
    input: OverviewBriefGeneratorInput,
): string {
    const title = input.sessionTitle?.trim() || 'Active Session';
    const model = input.modelLabel?.trim() || 'Gemini 4';
    const used = typeof input.usedTokens === 'number' ? formatCompactTokens(input.usedTokens) : '—';
    const limit = typeof input.limitTokens === 'number' ? formatCompactTokens(input.limitTokens) : '512k';
    const pct =
        typeof input.usedTokens === 'number' &&
        typeof input.limitTokens === 'number' &&
        input.limitTokens > 0
            ? `${((input.usedTokens / input.limitTokens) * 100).toFixed(1)}%`
            : '—';
    const topList = (input.largestItems || [])
        .slice(0, 5)
        .map((it, idx) => `${idx + 1}. ${it.title} (${formatCompactTokens(it.tokens)})`)
        .join('\n');

    if (kind === 'context') {
        return [
            `# /context Diagnostic Snapshot — ${title}`,
            `- Model: ${model}`,
            `- Window Fill (${input.basis === 'native' ? 'Max Capacity' : 'Auto-Compact'}): ${used} / ${limit} (${pct})`,
            input.headroomTurns != null ? `- Est. Headroom: ~${input.headroomTurns} turns` : null,
            input.cacheReusePct != null ? `- Prompt Cache Reuse: ${input.cacheReusePct.toFixed(1)}%` : null,
            input.quotaSummaryLine ? `- Quota Status: ${input.quotaSummaryLine}` : null,
            topList ? `\n## Top Space Consumers\n${topList}` : null,
        ]
            .filter(Boolean)
            .join('\n');
    }

    if (kind === 'handoff') {
        return [
            `# Handoff Brief v2 — Continuation Context`,
            `Continue work from "${title}" (previous window reached ${used} / ${limit}, ${pct} on ${model}).`,
            `\n## Preserved Working Context`,
            topList || '- Inspect active workspace files and recent git diff before editing.',
            `\n## Next Steps Checklist`,
            `- [ ] Re-verify current workspace state and failing checks`,
            `- [ ] Resume remaining tasks with lean targeted file reads`,
        ].join('\n');
    }

    const before =
        typeof input.beforeCompactionTokens === 'number'
            ? formatCompactTokens(input.beforeCompactionTokens)
            : used;
    const after =
        typeof input.afterCompactionTokens === 'number'
            ? formatCompactTokens(input.afterCompactionTokens)
            : used;
    return [
        `# Compaction Recovery Brief — ${title}`,
        `- Compaction Transition: ${before} -> ${after} on ${model}`,
        `- Read-Only Notice: Generated locally for reference (never auto-injected into chat).`,
        `\n## Post-Compaction Sanity Check`,
        `- Re-confirm active file paths and constraints not retained in summary`,
        topList ? `\n## Largest Retained Context Items\n${topList}` : null,
    ]
        .filter(Boolean)
        .join('\n');
}

export function formatRunwayDurationHtml(ms: number): string {
    if (!Number.isFinite(ms) || ms <= 0) {
        return tBiHtml('<1m', '<1 分钟');
    }
    const totalMinutes = Math.max(1, Math.ceil(ms / 60_000));
    const hours = Math.floor(totalMinutes / 60);
    const days = Math.floor(hours / 24);
    const remHours = hours % 24;
    const remMinutes = totalMinutes % 60;
    if (days > 0) {
        return remHours > 0
            ? tBiHtml(`${days}d ${remHours}h`, `${days} 天 ${remHours} 小时`)
            : tBiHtml(`${days}d`, `${days} 天`);
    }
    if (hours > 0) {
        return remMinutes > 0
            ? tBiHtml(`${hours}h ${remMinutes}m`, `${hours} 小时 ${remMinutes} 分钟`)
            : tBiHtml(`${hours}h`, `${hours} 小时`);
    }
    return tBiHtml(`${totalMinutes}m`, `${totalMinutes} 分钟`);
}

export function formatRunwayBadgeHtml(estimate: QuotaRunwayEstimate | undefined, keyPrefix = 'runway'): string {
    if (!estimate || estimate.status === 'custom_model_isolated') { return ''; }
    const poolSlug = estimate.poolKey || 'pool';
    const hasRate = typeof estimate.burnRatePctPerHour === 'number' && Number.isFinite(estimate.burnRatePctPerHour) && estimate.burnRatePctPerHour > 0;
    const burnRatePart = hasRate ? ` · ${esc(estimate.burnRatePctPerHour!.toFixed(1))}%/h` : '';
    const windowRule = tBi('45-minute rolling burn slope.', '按最近 45 分钟滚动窗口消耗斜率推算。');
    const rateLine = hasRate ? `\n${tBi('Burn rate', '消耗速率')}: ${estimate.burnRatePctPerHour!.toFixed(1)}%/h` : '';
    const renderPill = (statusAttr: string, cls: string, titleEn: string, titleZh: string, bodyEn: string, bodyZh: string, textHtml: string) => {
        const attrs = richTipAttrs({ key: `${keyPrefix}:runway:${poolSlug}`, title: tBi(titleEn, titleZh), body: `${tBi(bodyEn, bodyZh)}${rateLine}`, meta: windowRule, focusable: true });
        return `<div class="quota-runway-row" data-runway-status="${statusAttr}"><span class="quota-runway-pill ${cls}"${attrs}>${textHtml}</span></div>`;
    };
    if (estimate.status === 'safe_until_reset') {
        return renderPill('safe_until_reset', 'is-safe', 'Quota Runway: Safe', '配额续航：充裕', 'Remaining quota should last until reset.', '按近期速率，配额可撑到下次重置。', `${tBiHtml('Safe before reset', '重置前充裕')}${burnRatePart}`);
    }
    if (estimate.status === 'at_risk') {
        const ex = estimate.estExhaustMs !== null ? formatRunwayDurationHtml(estimate.estExhaustMs) : '—';
        return renderPill('at_risk', 'is-risk', 'Quota Runway: At Risk', '配额续航：预警', 'May run out before next reset.', '按当前速率可能在重置前耗尽。', `${tBiHtml('Est. exhaust in', '预计耗尽')} ${ex}${burnRatePart}`);
    }
    if (estimate.status === 'exhausted') {
        return renderPill('exhausted', 'is-exhausted', 'Quota Exhausted', '配额已耗尽', 'Remaining allowance reached 0%.', '该配额池剩余配额已降至 0%。', tBiHtml('Quota exhausted', '配额已耗尽'));
    }
    if (estimate.recoveredRecently) {
        return renderPill('recovered', 'is-safe', 'Quota Recovered', '配额刚恢复', 'Quota recovered after recent reset.', '检测到配额刚重置回升。', tBiHtml('Quota recently recovered', '配额刚恢复'));
    }
    if (hasRate) {
        return renderPill('insufficient_data', 'is-muted', 'Quota Burn Rate', '配额消耗速率', 'Observed hourly burn rate.', '观测到的每小时配额消耗速率。', `${tBiHtml('Burn rate', '消耗速率')} ${esc(estimate.burnRatePctPerHour!.toFixed(1))}%/h`);
    }
    return '';
}

export function buildAppOnboardingBannerHtml(telemetry?: OverviewExtras): string {
    if (telemetry?.surface !== 'app-sidecar' || telemetry.appOnboardingDismissed) { return ''; }
    const cdpOn = telemetry.cdpStatus?.state === 'connected';
    if (cdpOn && (telemetry.appTopBarEnabled || telemetry.appComposerRingEnabled)) { return ''; }
    const inst = Boolean(telemetry.cdpStatus?.launcherStatus?.installed);
    const reg: CopyRegister = telemetry.copyRegister ?? getCopyRegister();
    const badgeLabel = reg === 'technical'
        ? tBiHtml('Overlays & CDP Setup', '悬浮层与 CDP 设置')
        : tBiHtml('Optional window overlays', '可选功能 · 窗口浮条与进度环');
    const bodyCopy = tBiHtml(
        'The launcher adds a status bar and composer ring. The side panel works without it.',
        '启动器可开启顶部状态栏和输入框进度环。侧栏可独立使用。',
    );
    const btnCreateLabel = inst
        ? tBiHtml('Recreate Overlay Launcher', '重新创建启动器')
        : tBiHtml('Create overlay launcher', '创建悬浮增强启动器');
    const btnSettingsLabel = tBiHtml('Open Overlay Settings', '打开悬浮增强设置');
    return `<details class="app-onboarding-banner" id="appOnboardingBanner" data-state-key="overview-onboarding" data-app-onboarding-banner="true" data-cdp-connected="${cdpOn}" data-launcher-installed="${inst}">
        <summary id="app-onboarding-heading">${badgeLabel}</summary>
        <p class="app-onboarding-body">${bodyCopy}</p><div class="app-onboarding-actions"><button type="button" class="action-btn stg-btn-primary" id="onboardingSetupCdpBtn" data-action="setupCdpLauncher" data-feedback-id="onboardingFeedback"><span>${btnCreateLabel}</span></button><button type="button" class="action-btn" id="onboardingGoCdpBtn" data-action="openOverlaysCdpSettings"><span>${btnSettingsLabel}</span></button><button type="button" class="action-btn app-onboarding-dismiss-btn" id="onboardingDismissBtn" data-action="dismissAppOnboarding"><span>${tBiHtml("Don't show again", '不再提示')}</span></button><span id="onboardingFeedback" class="threshold-feedback" role="status"></span></div></details>`;
}

export function buildStaleBannerHtml(staleState: MonitorStaleState | null | undefined, keyPrefix = 'stale'): string {
    if (!staleState?.isStale) { return ''; }
    const lastTime = staleState.lastSuccessAtMs ? formatClockTime(new Date(staleState.lastSuccessAtMs), getLanguage()) : '';
    const updatedPart = lastTime ? ` <span class="stale-banner-time">· ${tBiHtml('Last updated', '上次更新')} ${esc(lastTime)}</span>` : '';
    const errLine = staleState.lastError ? `\n${tBi('Last error', '最近错误')}: ${staleState.lastError}` : '';
    const tipAttrs = richTipAttrs({
        key: `${keyPrefix}:stale-banner`,
        title: tBi('Cached / Stale Telemetry', '缓存数据（待刷新）'),
        body: `${tBi('Local service unreachable; showing last good snapshot.', '暂时无法连接本地服务，保留上次成功快照。')}${errLine}`,
        focusable: true,
    });
    return `<div class="stale-data-banner" role="status" data-stale-banner="true"${tipAttrs}><span class="stale-badge-pill"><span class="stale-dot" aria-hidden="true"></span><span>${tBiHtml('Cached / Stale', '缓存数据（待刷新）')}</span></span><span class="stale-banner-desc">${tBiHtml('Showing last known telemetry while reconnecting.', '正在重连本地服务，保留上次缓存数据。')}${updatedPart}</span></div>`;
}

export function buildCustomModelBannerHtml(keyPrefix = 'byok'): string {
    const tipAttrs = richTipAttrs({
        key: `${keyPrefix}:byok-banner`,
        title: tBi('Custom / BYOK Model Isolation', '自定义 / BYOK 模型配额隔离'),
        body: tBi('Custom/BYOK endpoints do not consume Google Antigravity quota pools.', '自定义 / BYOK 模型由自有服务商计费，不占用 Google Antigravity 配额池。'),
        focusable: true,
    });
    return `<div class="custom-model-banner" role="status" data-custom-model-isolated="true"${tipAttrs}><span class="custom-model-pill">${tBiHtml('Custom Model Isolated', '自定义模型（配额独立）')}</span><span class="custom-model-desc">${tBiHtml('Custom / BYOK model active; Google quota pool alerts suppressed.', '当前使用自定义 / BYOK 模型，不消耗 Google 配额池，已静音池预警。')}</span></div>`;
}

// ─── v1.17.6 Low-Quota Warning Banner & Jargon Tooltips ──────────────────────

/**
 * Evaluate whether any quota pool's remaining percentage is at or below `threshold`.
 * Automatically suppressed when `threshold <= 0` or `isCustomModelActive` is true.
 */
export function evaluateLowQuotaWarning(
    groups: readonly ModelQuotaGroup[],
    threshold: number | undefined,
    isCustomModelActive = false,
    now = Date.now(),
): LowQuotaWarningState | null {
    if (isCustomModelActive) { return null; }
    if (typeof threshold !== 'number' || !Number.isFinite(threshold) || threshold <= 0) {
        return null;
    }
    const clampedThreshold = Math.min(99, Math.max(1, Math.round(threshold)));
    const triggered: LowQuotaWarningItem[] = [];

    for (const raw of groups) {
        const group = quotaGroupAt(raw, now);
        let minFrac: number | null = null;
        let windowLabel: string | undefined;
        let resetTime: string | null | undefined = group.resetTime;

        const consider = (frac: number | null | undefined, label: string | undefined, rt?: string | null) => {
            if (typeof frac !== 'number' || !Number.isFinite(frac) || frac < 0 || frac > 1) { return; }
            if (minFrac === null || frac < minFrac) {
                minFrac = frac;
                windowLabel = label;
                if (rt !== undefined) { resetTime = rt; }
            }
        };

        if (group.fiveHourQuota) {
            consider(group.fiveHourQuota.remainingFraction, tBi('5h', '5h'), group.fiveHourQuota.resetTime);
        }
        if (group.weeklyQuota) {
            consider(group.weeklyQuota.remainingFraction, t('quota.weekly'), group.weeklyQuota.resetTime);
        }
        if (!group.fiveHourQuota && !group.weeklyQuota && group.minimum !== null) {
            consider(group.minimum, undefined, group.resetTime);
        }
        if (minFrac === null) { continue; }

        const pct = Math.round(minFrac * 100);
        if (minFrac * 100 <= clampedThreshold || pct <= clampedThreshold) {
            triggered.push({
                poolKey: group.pool || group.key,
                label: group.label,
                remainingPct: pct,
                windowLabel,
                resetTime,
            });
        }
    }

    if (triggered.length === 0) { return null; }
    triggered.sort((a, b) => a.remainingPct - b.remainingPct);
    return { threshold: clampedThreshold, pools: triggered };
}

export function buildLowQuotaWarningBannerHtml(
    warning: LowQuotaWarningState | null | undefined,
    now = Date.now(),
): string {
    if (!warning || !Array.isArray(warning.pools) || warning.pools.length === 0) {
        return '';
    }
    const pools = warning.pools.filter(pool => (parsePositivePoolResetMs(pool.resetTime) ?? Infinity) > now);
    if (!pools.length) { return ''; }
    const poolChips = pools.map((pool) => {
        const winPart = pool.windowLabel ? ` (${esc(pool.windowLabel)})` : '';
        const resetPart = pool.resetTime ? ` · ${formatResetDurationHtml(pool.resetTime, now)}` : '';
        return `<span class="low-quota-pool-chip" data-low-quota-pool="${esc(pool.poolKey)}">
            <span>${esc(pool.label)}${winPart}</span>
            <strong>${esc(String(pool.remainingPct))}%</strong>
            ${resetPart ? `<span class="low-quota-reset">${resetPart}</span>` : ''}
        </span>`;
    }).join('');

    const bannerTipAttrs = richTipAttrs({
        key: 'overview:low-quota-banner',
        title: tBi('Low Quota Warning', '低配额警告'),
        body: tBi(
            `One or more shared quota pools dropped to or below your alert threshold (${warning.threshold}%).`,
            `有共享配额池的剩余配额已降至你设定的提醒阈值（≤ ${warning.threshold}%）。`,
        ),
        meta: tBi(
            'Click "Threshold" to adjust the percentage or set 0 to disable alerts.',
            '点击「调整阈值」可修改百分比，设为 0 可关闭低配额横幅提醒。',
        ),
        focusable: true,
    });

    return `<div class="low-quota-banner" id="lowQuotaBanner" role="alert" data-low-quota-banner="true" data-threshold="${warning.threshold}"${bannerTipAttrs}>
        <div class="low-quota-banner-head">
            <span class="low-quota-title">${ICON.bolt} <span>${tBiHtml('Low Quota Warning', '低配额警告')} (≤ ${warning.threshold}%)</span></span>
            <button type="button" class="low-quota-settings-btn" data-overview-target="settings" data-overview-anchor="quotaNotifyInput">${tBiHtml('Threshold', '调整阈值')}</button>
        </div>
        <div class="low-quota-pools">${poolChips}</div>
    </div>`;
}

type JargonKey = 'ttft' | 'dual-cap' | 'session-cost';

const JARGON_CATALOG = `ttft\tFirst-Token Wait\t首字响应耗时\tWait time until the first output token.\t发出请求到收到首个返回词元的等待耗时。
dual-cap\tAuto-summary and capacity\t自动整理与总容量\tThe app may summarize older messages before the model window fills.\t应用可能在用满模型窗口前整理较早的消息。
session-cost\tAPI Reference Cost\tAPI 参考费用\tEquivalent public API spend (reference only, not your bill).\t按公开单价折算的参考费用，并非实际订阅账单。`;

const JARGON_MAP: Record<string, readonly [string, string, string, string]> = Object.fromEntries(
    JARGON_CATALOG.split('\n').map(l => {
        const [k, te, tz, be, bz] = l.split('\t');
        return [k, [te, tz, be, bz] as const];
    }),
);

function jargonTipHtml(key: JargonKey): string {
    const [te, tz, be, bz] = JARGON_MAP[key];
    const title = tBi(te, tz);
    const body = tBi(be, bz);
    const attrs = richTipAttrs({ key: `overview:jargon:${key}`, title, body, pin: true });
    return `<button type="button" class="jargon-tip q-help-btn" data-jargon="${key}"${attrs} aria-label="${esc(`${title}: ${body}`)}">?</button>`;
}

const TIER_200K_NOTICE_EN = 'Gemini 4 is flat-priced across the entire 1M window with zero >200K tier surcharge — this tick marks a 200K long-context reference only.';
const TIER_200K_NOTICE_ZH = 'Gemini 4 在整个 1M 窗口内统一平价，无 >200K 阶梯涨价——该刻度仅作 200K 长上下文参考线。';
const CACHE_REUSE_PREFIX_EN = 'Real server-side Prompt Cache reuse: ';
const CACHE_REUSE_PREFIX_ZH = '真实服务端提示词缓存复用：';

const OVERVIEW_GLOSSARY_CATALOG = `Auto-summary guide (Auto-Compact)\t自动整理参考线（自动精简线）\tA guide to space left before the app summarizes older messages. Model capacity is a separate limit.\t估算整理较早消息前还能用多少空间。模型总容量是另一个上限。
200K Long-Context Reference\t200K 长上下文参考线\tMarks 200K prompt depth for long-context awareness. {t200e}\t标记 200K 上下文深度参考位置。{t200z}
Prompt Cache Reuse\t上文复用（对话缓存）\t{cpe}Gemini 4 can reuse input past 5m. The server reports actual reuse.\t{cpz}Gemini 4 停顿超过 5 分钟仍可能复用输入，以服务端记录为准。
First-Token Wait & Output Speed\t首字响应与生成速度\tFirst-token wait measures initial delay. Very short outputs may not yield a reliable speed.\t首字响应为首次输出等待耗时；输出过短记为短样本。
Quota Burn Pace & Forecast\t配额消耗节奏与预测\tCompares used % against elapsed cycle time (2-tone vertical tick).\t将已用比例与当前周期走过的时间刻度（双色竖线）对比。
API Reference Cost\tAPI 参考费用\tPublic API rate estimate for value reference (not your subscription bill).\t按公开 API 单价折算的参考费用，并非实际订阅账单。`;

function buildOverviewGlossaryHtml(): string {
    const itemsHtml = OVERVIEW_GLOSSARY_CATALOG.split('\n').map(line => {
        const [te, tz, de, dz] = line.split('\t');
        const en = de.replace('{t200e}', () => TIER_200K_NOTICE_EN).replace('{cpe}', () => CACHE_REUSE_PREFIX_EN);
        const zh = dz.replace('{t200z}', () => TIER_200K_NOTICE_ZH).replace('{cpz}', () => CACHE_REUSE_PREFIX_ZH);
        return `<div class="overview-glossary-entry"><dt>${tBiHtml(te, tz)}</dt><dd>${tBiHtml(en, zh)}</dd></div>`;
    }).join('');
    return `<details id="overview-glossary" class="overview-details overview-glossary" data-state-key="overview-glossary"><summary><span>${tBiHtml('Core metrics quick reference', '核心指标速查')}</span></summary><dl class="overview-glossary-list">${itemsHtml}</dl></details>`;
}

// ─── Overview Rendering Helpers ──────────────────────────────────────────────

const arrow = '<svg aria-hidden="true" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8h9m-4-4 4 4-4 4"/></svg>';

type MeterTone = 'default' | 'graphite' | 'healthy' | 'warn' | 'attention';

function number(value: unknown, digits = 0): string {
    return usableCount(value) ? formatNumber(value, {
        maximumFractionDigits: digits,
    }) : '—';
}

function metric(labelHtml: string, valueHtml: string, tip?: RichTipSpec): string {
    const attrs = tip ? richTipAttrs({ ...tip, focusable: true }) : '';
    return `<div class="overview-metric"${attrs}><dt>${labelHtml}</dt><dd>${valueHtml}</dd></div>`;
}

function contextMeterTone(percent: number): MeterTone {
    if (percent >= 85) { return 'attention'; }
    if (percent >= 65) { return 'warn'; }
    return 'graphite';
}

function observationHealthTone(proj: SurfaceObservationProjection): MeterTone {
    if (proj.isIncomplete) { return 'default'; }
    if (
        proj.healthStatus === 'overflow'
        || proj.healthStatus === 'high_pressure'
        || proj.compactionWarningLevel === 'critical'
        || proj.compactionWarningLevel === 'overflow'
    ) {
        return 'attention';
    }
    if (proj.healthStatus === 'elevated' || proj.compactionWarningLevel === 'elevated') {
        return 'warn';
    }
    return 'graphite';
}

function buildObservationMarkersHtml(
    label: string,
    proj: SurfaceObservationProjection,
    watermarks: ContextDualWatermark | null,
    pills: string[],
): string {
    const tone = observationHealthTone(proj);
    const baseMeter = meter(label, proj.geometryFillPct, proj.primaryPctText, tone);
    const markerItems: ContextThresholdMarker[] = proj.markers ? [...proj.markers] : [];
    const ticks: string[] = [];

    for (const mk of markerItems) {
        const leftPct = Math.max(0, Math.min(100, mk.positionPct));
        const is200k = mk.id === 'tier_200k';
        const isCompaction = mk.id === 'compaction_limit';
        const tickCls = is200k
            ? `is-tier-200k${mk.exceeded ? ' is-exceeded' : ''}`
            : (isCompaction ? 'is-compaction-cap' : '');
        const wmAttr = is200k ? 'long-context-200k' : (isCompaction ? 'compaction-limit' : mk.id);
        const body = is200k
            ? tBi(
                `200k long-context tier on ${proj.actualBasis} axis (${leftPct.toFixed(1)}%).`,
                `${proj.actualBasis === 'native' ? '原生窗口' : '自动压缩'}坐标系上的 200k 长上下文阶梯线（${leftPct.toFixed(1)}%）。`,
            )
            : tBi(
                `${mk.label} (${formatCompactTokens(mk.tokens)}) positioned at ${leftPct.toFixed(1)}% on the ${proj.actualBasis} axis.`,
                `${mk.label}（${formatCompactTokens(mk.tokens)}）位于${proj.actualBasis === 'native' ? '原生窗口' : '自动压缩'}坐标系的 ${leftPct.toFixed(1)}% 处。`,
            );
        const tickTip = richTipAttrs({
            key: `overview:obs-marker:${mk.id}`,
            title: mk.label,
            body,
        });
        const pillTip = richTipAttrs({
            key: `overview:obs-marker:${mk.id}`,
            title: mk.label,
            body,
            focusable: true,
        });
        ticks.push(`<span class="overview-watermark-tick ${tickCls}" data-watermark="${esc(wmAttr)}" data-marker-axis="${esc(mk.axis)}" data-marker-pos="${leftPct.toFixed(1)}" style="left:${leftPct.toFixed(1)}%"${tickTip} aria-hidden="true"></span>`);
        if (is200k) {
            const rem200k = proj.usedTokens !== null ? Math.max(0, mk.tokens - proj.usedTokens) : 0;
            pills.push(`<span class="overview-watermark-pill${mk.exceeded ? ' is-tier-exceeded' : ''}" data-watermark-pill="long-context-200k"${pillTip}>${
                mk.exceeded
                    ? tBiHtml('> 200K Long-Ctx Ref', '已过 200K 长上文参考线')
                    : `${tBiHtml('200K Long-Ctx Ref', '200K 长上文参考线')} · ${esc(formatCompactTokens(rem200k))} ${tBiHtml('left', '剩余')}`
            }</span>`);
        } else if (isCompaction && proj.denominatorTokens !== null) {
            pills.push(`<span class="overview-watermark-pill" data-watermark-pill="compaction-limit"${pillTip}>${tBiHtml('Auto-Compact', '自动精简线')} ${esc(formatCompactTokens(mk.tokens))} / ${tBiHtml('Max Capacity', '最大容量')} ${esc(formatCompactTokens(proj.denominatorTokens))}</span>`);
        }
    }

    if (ticks.length === 0 && pills.length === 0) {
        if (proj.actualBasis === 'compaction' && watermarks) {
            return buildDualWatermarkMeterHtml(label, proj.geometryFillPct, proj.primaryPctText, tone, watermarks, pills);
        }
        return baseMeter;
    }

    return `<div class="overview-meter-wrap" data-dual-watermark="true" data-marker-axis="${esc(proj.actualBasis)}">
        ${baseMeter}
        <div class="overview-meter-markers">${ticks.join('')}</div>
    </div>`;
}

function buildD9SelectionBannersHtml(telemetry?: OverviewExtras): string {
    if (!telemetry) { return ''; }
    const reg: CopyRegister = telemetry.copyRegister ?? getCopyRegister();
    const banners: string[] = [];
    if (telemetry.inspectedMemberId) {
        const node = telemetry.swarmTopology?.nodesById.get(telemetry.inspectedMemberId);
        const member = telemetry.swarmOverview?.members.find(row => row.cascadeId === telemetry.inspectedMemberId);
        const label = member?.memberName || node?.memberName || telemetry.inspectedMemberLabel?.trim() || telemetry.inspectedMemberId.slice(0, 8);
        const root = (member?.isCoordinator ?? node?.isCoordinator) || (!member && !node && telemetry.observation?.subjectKind === 'main');
        const measured = telemetry.observation?.subjectCascadeId === telemetry.inspectedMemberId && telemetry.observation?.usedTokens != null;
        const unavailable = !measured && telemetry.lockPendingUnavailable;
        const rootNote = telemetry.lockedRootId && !root
            ? ` <span class="overview-d9-root-tag">${tBiHtml('Main chat locked', '主对话已锁定')}</span>`
            : '';
        const inspectBannerLabel = root
            ? `${tBiHtml('Main Chat', '主对话')}: <strong class="swarm-member-name">${esc(label)}</strong>`
            : `<span class="swarm-member-name">${tRegHtml('lock.workerBanner', { name: label }, reg)}</span>`;
        banners.push(`<div id="swarm-inspection-banner" tabindex="-1" class="overview-d9-banner is-inspect is-sticky" role="status" data-inspect-banner="true" data-inspected-member="${esc(telemetry.inspectedMemberId)}" data-subject-kind="${root ? 'main' : 'worker'}">
            <span class="overview-d9-banner-text">${inspectBannerLabel}${rootNote}${unavailable ? ` · ${tBiHtml('Live trajectory unavailable', '实时轨迹暂不可读')}` : ''}</span>
            <button type="button" class="action-btn" data-action="clearInspect">${tRegHtml('lock.backToMain', undefined, reg)}</button>
        </div>`);
    }
    if (telemetry.lockPendingUnavailable && telemetry.lockedRootId && !telemetry.readableMemberIds?.has(telemetry.lockedRootId)) {
        banners.push(`<div class="overview-d9-banner is-lock-pending" role="status" data-lock-pending="true" data-locked-root="${esc(telemetry.lockedRootId ?? '')}">
            <span class="overview-d9-banner-text"><span class="swarm-phase-badge is-warn">${tBiHtml('Pending', '等待重连')}</span> <span>${tBiHtml('Locked main chat is temporarily unavailable (lock preserved).', '已锁定的主对话暂不可用（锁定锚点已保留）。')}</span></span>
        </div>`);
    }
    if (telemetry.retargetOfferId) {
        const offerLabel = telemetry.retargetOfferTitle?.trim() || telemetry.retargetOfferId.slice(0, 8);
        banners.push(`<div class="overview-d9-banner is-retarget" role="status" data-retarget-banner="true" data-retarget-offer="${esc(telemetry.retargetOfferId)}">
            <span class="overview-d9-banner-text">${tBiHtml('Switch locked main chat to', '是否将锁定主对话切换为')}: <strong class="swarm-member-name">${esc(offerLabel)}</strong></span>
            <button type="button" class="action-btn" data-action="retargetLockedRoot" data-cascade-id="${esc(telemetry.retargetOfferId)}">${tBiHtml('Switch Lock', '切换锁定')}</button>
        </div>`);
    }
    return banners.join('');
}

export function deriveSwarmOverviewFromTopology(
    topo: SwarmTopologySnapshot | null | undefined,
    activeCascadeId: string | undefined,
    inspectedMemberId: string | null | undefined,
    lockedRootId: string | null | undefined,
    groupCost?: SwarmGroupCostSummary | null,
): SwarmOverviewDisplayData | null {
    if (!topo || topo.groupsByRootId.size === 0) { return null; }
    let selectedGroup = null;
    const probeIds = [inspectedMemberId, activeCascadeId, lockedRootId].filter((v): v is string => Boolean(v));
    for (const id of probeIds) {
        const node = topo.nodesById.get(id);
        if (node && topo.groupsByRootId.has(node.rootId)) {
            selectedGroup = topo.groupsByRootId.get(node.rootId)!;
            break;
        }
        if (topo.groupsByRootId.has(id)) {
            selectedGroup = topo.groupsByRootId.get(id)!;
            break;
        }
    }
    if (!selectedGroup) { return null; }
    const cost = groupCost?.rootId === selectedGroup.rootId ? groupCost : null;
    const ids = Array.from(new Set([...selectedGroup.coordinatorIds, ...selectedGroup.memberIds]));
    const members: SwarmMemberLiveRow[] = [];
    for (const id of ids) {
        const n = topo.nodesById.get(id);
        if (!n) { continue; }
        const ledger = cost?.directCostByMember[n.cascadeId];
        members.push({
            cascadeId: n.cascadeId,
            memberName: n.memberName || n.cascadeId.slice(0, 8),
            role: n.assignedRole,
            isCoordinator: Boolean(n.isCoordinator || n.cascadeId === selectedGroup.rootId),
            relationshipKind: n.relationshipKind,
            phase: n.phase,
            killed: n.killed,
            assignedModel: n.assignedModel ?? null,
            measuredModel: n.measuredModel ?? null,
            contextPct: n.contextPct ?? null,
            directCostUsd: ledger && ledger.pricedCallCount > 0 ? ledger.directCostUsd : null,
            recordedCalls: ledger?.callCount,
            unpricedCalls: ledger?.unpricedCallCount,
            lastObservedAt: n.lastObservedAt ?? null,
            isInspected: inspectedMemberId === n.cascadeId,
            isLockedRoot: lockedRootId === n.cascadeId,
        });
    }
    if (members.length === 0) { return null; }
    return {
        rootId: selectedGroup.rootId,
        title: selectedGroup.title,
        members,
        totalMemberCount: members.length,
        observedMemberCount: members.filter(m => m.lastObservedAt != null).length,
        groupTotalCostUsd: cost && cost.pricedCallCount > 0 ? cost.inclusiveGroupCostUsd : null,
        membersWithCalls: cost ? Object.values(cost.directCostByMember).filter(member => member.callCount > 0).length : undefined,
        groupUnpricedCalls: cost?.unpricedCallCount,
        lastSweepAtMs: topo.lastSweepAtMs,
    };
}

export function renderSwarmMemberItemHtml(
    m: SwarmMemberLiveRow & { depth?: number; anomalyTags?: readonly string[] },
    options?: {
        displayCurrency?: CurrencyInput;
        inspectedMemberId?: string | null;
        lockedRootId?: string | null;
        treeMode?: boolean;
        activeCascadeId?: string;
        readableMemberIds?: ReadonlySet<string>;
        groupId?: string;
    },
): string {
    const lang = getLanguage();
    const isInsp = options?.inspectedMemberId === m.cascadeId || Boolean(m.isInspected);
    const isLocked = options?.lockedRootId === m.cascadeId || Boolean(m.isLockedRoot);
    const pctNum = typeof m.contextPct === 'number' && Number.isFinite(m.contextPct) ? m.contextPct : null;
    const pctStr = pctNum !== null ? `${Math.round(pctNum)}%` : '—';
    const pctTone = pctNum !== null ? (pctNum >= 80 ? ' is-danger' : pctNum >= 65 ? ' is-warn' : ' is-good') : '';
    const displayModel = (raw: string) => localizePickerEffortLabel(resolveModelId(raw) ?? raw, getModelDisplayName(raw), lang);
    const modelHtml = [
        m.assignedModel ? `<span class="swarm-model-assigned">${tHtml('swarm.assignedModel')}: ${esc(displayModel(m.assignedModel))}</span>` : '',
        m.measuredModel ? `<span class="swarm-model-measured">${tHtml('swarm.measuredModel')}: ${esc(displayModel(m.measuredModel))}</span>` : '',
    ].filter(Boolean).join(' ');
    const directCostHtml = typeof m.directCostUsd === 'number' && Number.isFinite(m.directCostUsd)
        ? `<span class="swarm-member-cost" data-member-direct-cost="true">${tHtml('swarm.directCost')}: ${esc(formatCurrencyAmount(m.directCostUsd, options?.displayCurrency))}</span>`
        : m.recordedCalls === 0 ? `<span class="swarm-member-cost">${tHtml('swarm.noCalls')}</span>`
        : m.unpricedCalls ? `<span class="swarm-member-cost">${tHtml('swarm.noPrice')}</span>` : '';
    const obsHtml = typeof m.lastObservedAt === 'number' && Number.isFinite(m.lastObservedAt)
        ? `<span class="swarm-member-obs" data-last-observed-at="${m.lastObservedAt}">${tHtml('swarm.lastObserved')}: ${esc(formatClockTime(new Date(m.lastObservedAt), lang))}</span>`
        : '';
    const roleLabel = m.relationshipKind === 'nested_helper' ? tBi('Nested', '嵌套助手')
        : m.relationshipKind === 'direct_subagent' ? tBi('Subagent', '子智能体')
            : m.relationshipKind === 'fork' ? tBi('Fork', '分支')
                : (!m.role || m.role.toLowerCase() === 'worker' ? tBi('Worker', '成员') : m.role);
    const roleHtml = m.isCoordinator
        ? `<span class="swarm-role-badge is-root">${tHtml('swarm.rootLabel')}</span>`
        : `<span class="swarm-role-badge">${esc(roleLabel)}</span>`;
    const anomalyHtml = (m.anomalyTags || []).map(tag => `<span class="swarm-phase-badge is-warn">${esc(tag)}</span>`).join('');
    const isCurrent = m.cascadeId === options?.activeCascadeId;
    const readable = options?.readableMemberIds?.has(m.cascadeId) === true;
    const memberKey = [options?.treeMode ? 'sessions' : 'overview', options?.groupId, m.cascadeId].filter(Boolean).join('-');
    const action = isInsp
        ? `<button type="button" class="action-btn swarm-inspect-btn" data-action="clearInspect">${tHtml('swarm.backToMain')}</button>`
        : isCurrent
            ? (options?.treeMode ? `<button type="button" class="action-btn swarm-inspect-btn" data-action="showCurrentMemberOverview">${tHtml('swarm.openOverview')}</button>` : '')
            : `<button type="button" class="action-btn swarm-inspect-btn" data-action="inspectMember" data-cascade-id="${esc(m.cascadeId)}" aria-label="${esc(`${t('swarm.openOverview')}: ${m.memberName}`)}">${tHtml('swarm.openOverview')}</button>`;
    const phaseLabels: Record<string, [string, string]> = {
        RUNNING: ['Running', '运行中'], WORKING: ['Working', '工作中'], WAITING: ['Waiting', '等待中'],
        IDLE: ['Idle', '空闲'], KILLED: ['Terminated', '已终止'], COMPLETED: ['Completed', '已完成'],
        FAILED: ['Failed', '失败'], CANCELLED: ['Cancelled', '已取消'], STOPPED: ['Stopped', '已停止'],
    };
    const phase = m.killed ? 'KILLED' : m.phase ?? '';
    const phaseLabel = Object.prototype.hasOwnProperty.call(phaseLabels, phase) ? tBiHtml(...phaseLabels[phase]) : esc(phase);
    const detailId = `swarm-detail-${esc(memberKey)}`;
    const itemCls = options?.treeMode ? 'swarm-tree-node' : 'swarm-member-row';
    const dataAttr = options?.treeMode
        ? `data-swarm-node="${esc(m.cascadeId)}" data-swarm-depth="${m.depth ?? 0}" style="--swarm-depth:${m.depth ?? 0}"`
        : `data-swarm-member="${esc(m.cascadeId)}"`;
    return `<li class="${itemCls}${isInsp ? ' is-inspected' : ''}${m.killed ? ' is-killed' : ''}" ${dataAttr}>
        <details class="swarm-member-details" id="${detailId}">
            <summary id="${detailId}-toggle"><span class="swarm-member-name">${esc(m.memberName)}</span>
                <span class="swarm-member-tags">${roleHtml}${isLocked ? `<span class="swarm-phase-badge is-root-lock">${tBiHtml('Locked', '已锁定')}</span>` : ''}${phaseLabel ? `<span class="swarm-phase-badge${m.killed ? ' is-killed' : ''}">${phaseLabel}</span>` : ''}${anomalyHtml}${isCurrent ? `<span class="swarm-role-badge">${tBiHtml('Current', '当前查看')}</span>` : ''}</span>
                <span class="swarm-summary-label">${tHtml('swarm.inspect')}</span></summary>
            <div class="swarm-member-meta">
                ${pctNum !== null ? `<span class="swarm-member-pct${pctTone}">${tBiHtml('Context', '上下文')} ${esc(pctStr)}</span>` : ''}
                ${modelHtml}${directCostHtml}${obsHtml}
            </div>
            ${!readable && !isCurrent ? `<p class="swarm-member-note">${tHtml('swarm.noTrajectory')}</p>` : ''}
            ${action ? `<div class="swarm-member-actions">${action}<button type="button" data-action="cancelMemberNavigation" class="action-btn swarm-inspect-btn" hidden>${tBiHtml('Cancel', '取消')}</button><span role="status" class="swarm-inspect-feedback"></span></div>` : ''}
        </details></li>`;

}

export function renderSwarmRecordedCost(swarm: SwarmOverviewDisplayData, currency?: CurrencyInput): string {
    const parts: string[] = [];
    if (typeof swarm.groupTotalCostUsd === 'number' && Number.isFinite(swarm.groupTotalCostUsd)) {
        parts.push(`<span>${tHtml('swarm.groupCost')}: <strong>${esc(formatCurrencyAmount(swarm.groupTotalCostUsd, currency))}</strong></span>`);
    }
    if (swarm.membersWithCalls !== undefined) {
        parts.push(`<span>${tHtml('swarm.costCoverage')} ${swarm.membersWithCalls}/${swarm.totalMemberCount ?? swarm.members.length}</span>`);
    }
    if (swarm.groupUnpricedCalls) {
        parts.push(`<span class="swarm-unpriced-tag">${tHtml('swarm.unpricedCalls')}: ${swarm.groupUnpricedCalls}</span>`);
    }
    return parts.join(' · ');
}

export function buildSwarmLiveStripHtml(
    swarm: SwarmOverviewDisplayData | null | undefined,
    options?: {
        displayCurrency?: CurrencyInput;
        inspectedMemberId?: string | null;
        lockedRootId?: string | null;
        readableMemberIds?: ReadonlySet<string>;
        activeCascadeId?: string;
    },
): string {
    if (!swarm || !Array.isArray(swarm.members) || swarm.members.length === 0) { return ''; }
    const totalMembers = swarm.totalMemberCount ?? swarm.members.length;
    const observedMembers = swarm.observedMemberCount ?? swarm.members.filter(m => m.lastObservedAt != null).length;
    const isPartial = Boolean(swarm.partialCoverage || observedMembers < totalMembers);
    const partialBadgeHtml = isPartial
        ? `<span class="swarm-partial-badge" data-swarm-partial-coverage="true">${tHtml('swarm.partialCoverage')}${observedMembers > 0 ? ` (${observedMembers}/${totalMembers})` : ''}</span>`
        : '';
    const costSummary = renderSwarmRecordedCost(swarm, options?.displayCurrency);
    const groupCostHtml = costSummary ? `<div class="swarm-cost-summary" data-swarm-group-cost="true">${costSummary}</div>` : '';
    const sortedMembers = [...swarm.members].sort((a, b) =>
        (Number(Boolean(b.isCoordinator)) - Number(Boolean(a.isCoordinator)))
        || (Number(Boolean(a.killed)) - Number(Boolean(b.killed)))
        || a.memberName.localeCompare(b.memberName),
    );
    const renderRows = (members: SwarmMemberLiveRow[]) => `<ul class="swarm-member-list">${members.map(m => renderSwarmMemberItemHtml(m, options)).join('')}</ul>`;
    const visible = sortedMembers.filter(m => !m.killed || m.isInspected || m.isCoordinator || m.cascadeId === options?.activeCascadeId);
    const archived = sortedMembers.filter(m => !visible.includes(m));
    const rowsHtml = renderRows(visible) + (archived.length ? `<details class="swarm-ended" id="overview-ended-${esc(swarm.rootId)}"><summary>${tBiHtml('Terminated members', '已终止成员')} (${archived.length})</summary>${renderRows(archived)}</details>` : '');
    const helperCount = Math.max(0, totalMembers - 1);
    const reg: CopyRegister = getCopyRegister();
    const headingTitleHtml = reg === 'technical'
        ? tHtml('swarm.liveTracking')
        : tRegHtml('team.header', { n: helperCount }, reg);
    return `<section class="overview-swarm-strip" id="overviewSwarmStrip" data-swarm-live-strip="true" aria-labelledby="overview-swarm-heading"><div class="overview-swarm-head"><h4 id="overview-swarm-heading">${headingTitleHtml} <span class="swarm-count-pill">${totalMembers}</span></h4>${partialBadgeHtml}</div>${groupCostHtml}${rowsHtml}</section>`;
}

function ovSegSwitch(
    settingKey: string,
    activeValue: string,
    ariaLabel: string,
    items: ReadonlyArray<{ val: string; labelHtml: string; ariaLabel?: string; tip?: string; disabled?: boolean }>,
    extraCls = '',
): string {
    const btns = items.map(it => {
        const active = activeValue === it.val;
        const aLabel = it.ariaLabel ? ` aria-label="${esc(it.ariaLabel)}"` : '';
        return `<button type="button" class="ov-seg-btn${active ? ' is-active' : ''}" data-action="setOverviewSetting" data-setting-key="${settingKey}" data-setting-value="${it.val}" aria-pressed="${active}"${aLabel}${it.disabled ? ' disabled' : ''}${it.tip || ''}>${it.labelHtml}</button>`;
    }).join('');
    return `<span class="ov-seg-switch${extraCls ? ` ${extraCls}` : ''}" role="group" data-setting-switch="${settingKey}" aria-label="${esc(ariaLabel)}">${btns}</span>`;
}

function buildCacheTtlBadgeHtml(
    cacheTtl: PromptCacheTtlEvaluation | null | undefined,
    modelId?: string | null,
    copyRegister?: CopyRegister,
): string {
    const reg: CopyRegister = copyRegister ?? getCopyRegister();
    const isClaude = isClaudeFamilyModel(modelId);
    if (!cacheTtl) { return ''; }
    if (cacheTtl.shouldResetHeuristic || cacheTtl.clockAnomaly !== 'none') {
        return `<span class="cache-ttl-badge is-unknown" data-cache-ttl-state="unknown" data-cache-ttl-source="local_ttl_heuristic">${tBiHtml('Clock jump paused idle timer', '系统休眠后暂停计时')}</span>`;
    }
    // Provider-aware Empirical Cache (`CC-38`): Gemini 4 uses automatic implicit LRU with zero false 5m cliff alarm!
    if (!isClaude) {
        const pct = cacheTtl.hasMeasuredCacheTelemetry && cacheTtl.measuredReusePct !== null
            ? Math.round(cacheTtl.measuredReusePct)
            : null;
        if (pct === null) {
            return '';
        }
        const remSec = typeof cacheTtl.remainingTtlSeconds === 'number' && Number.isFinite(cacheTtl.remainingTtlSeconds)
            ? Math.max(0, 300 - Math.round(cacheTtl.remainingTtlSeconds))
            : 60;
        const ageLabel = remSec >= 60 ? `${Math.max(1, Math.round(remSec / 60))}m` : `${Math.max(1, remSec)}s`;
        return `<span class="cache-ttl-badge is-warm" data-cache-ttl-state="warm" data-cache-provider="gemini">${tRegHtml('cache.gemini', { p: pct, age: ageLabel }, reg)}</span>`;
    }
    let cls = 'is-unknown';
    let labelHtml = reg === 'technical' ? tHtml('cache.ttl5mHeuristic') : tBiHtml('Short-term (~5m est.)', '临时记忆（约 5 分钟）');
    if (cacheTtl.ttlEstimateState === 'warm') {
        cls = 'is-warm';
        labelHtml = tHtml('cache.ttlWarm');
    } else if (cacheTtl.ttlEstimateState === 'cooling') {
        cls = 'is-cooling';
        labelHtml = tHtml('cache.ttlExpiring');
    } else if (cacheTtl.ttlEstimateState === 'cold') {
        cls = 'is-cold';
        labelHtml = tHtml('cache.ttlColdPredicted');
    }
    const remSec = typeof cacheTtl.remainingTtlSeconds === 'number' && Number.isFinite(cacheTtl.remainingTtlSeconds)
        ? Math.max(0, Math.round(cacheTtl.remainingTtlSeconds))
        : null;
    const countdownText = remSec !== null && !cacheTtl.shouldResetHeuristic && cacheTtl.ttlEstimateState !== 'cold'
        ? ` · ${Math.floor(remSec / 60)}:${String(remSec % 60).padStart(2, '0')}`
        : '';
    return `<span class="cache-ttl-badge ${cls}" data-cache-ttl-state="${esc(cacheTtl.ttlEstimateState)}" data-cache-ttl-source="local_ttl_heuristic"${remSec !== null ? ` data-ttl-remaining-sec="${remSec}"` : ''}>${labelHtml}${esc(countdownText)}</span>`;
}

function buildHandoffV2SectionHtml(
    preview: HandoffV2PreviewData | null | undefined,
    activeCascadeId: string | undefined,
    dataRevision: number,
    showBudgetWarning: boolean,
): string {
    const subjectId = preview?.subjectCascadeId || activeCascadeId || '';
    const rev = preview?.dataRevision ?? dataRevision;
    const isVisible = Boolean(preview && preview.markdown);
    const warningHtml = showBudgetWarning
        ? `<div class="ctx-budget-warning-bar" data-context-budget-warning="true" role="status">
            <span>${tHtml('context.compactionWarning')}</span>
            <button type="button" class="ctx-action-btn is-handoff-v2" id="previewHandoffV2Btn" data-action="previewHandoffV2" data-cascade-id="${esc(subjectId)}" data-data-revision="${rev}">${ICON.file} <span>${tHtml('handoff.previewTitle')}</span></button>
        </div>`
        : `<div class="ctx-handoff-v2-trigger-row">
            <button type="button" class="ctx-action-btn is-handoff-v2" id="previewHandoffV2Btn" data-action="previewHandoffV2" data-cascade-id="${esc(subjectId)}" data-data-revision="${rev}">${ICON.file} <span>${tHtml('handoff.previewTitle')}</span></button>
        </div>`;

    const boxHtml = `<section class="handoff-preview-box" id="handoffV2PreviewBox" data-handoff-preview="true" data-subject-cascade-id="${esc(subjectId)}" data-data-revision="${rev}"${isVisible ? '' : ' hidden'} aria-labelledby="handoff-v2-heading">
        <div class="handoff-preview-head">
            <strong id="handoff-v2-heading">${tHtml('handoff.previewTitle')}</strong>
            <div class="handoff-preview-actions">
                <button type="button" class="action-btn" data-action="copyHandoffPreviewText">${ICON.copy} <span>${tHtml('action.copyHandoffPrompt')}</span></button>
                <button type="button" class="action-btn" data-action="closeHandoffPreview" aria-label="${esc(tBi('Close preview', '关闭预览'))}">×</button>
            </div>
        </div>
        <p class="handoff-preview-notice">${tHtml('handoff.readOnlyNotice')}</p>
        <textarea id="handoffV2PreviewText" class="handoff-preview-text" readonly rows="6" aria-label="${esc(t('handoff.previewTitle'))}">${esc(preview?.markdown || '')}</textarea>
    </section>`;

    return `${warningHtml}${boxHtml}`;
}

function buildCompactionRecoveryBriefHtml(brief: CompactionRecoveryBriefData | null | undefined): string {
    if (!brief || brief.dismissed || !brief.summaryText) { return ''; }
    const deltaText = typeof brief.beforeTokens === 'number' && typeof brief.afterTokens === 'number'
        ? `${formatCompactTokens(brief.beforeTokens)} → ${formatCompactTokens(brief.afterTokens)}${brief.savedTokens ? ` (−${formatCompactTokens(brief.savedTokens)})` : ''}`
        : '';
    return `<section class="recovery-brief-card" id="compactionRecoveryBrief" data-recovery-brief="true" data-event-key="${esc(brief.eventKey)}" data-read-only="true" aria-labelledby="recovery-brief-heading">
        <div class="recovery-brief-head">
            <div>
                <h3 id="recovery-brief-heading">${tHtml('compaction.recoveryTitle')}</h3>
                <p class="overview-meta">${tHtml('compaction.recoverySubtitle')}${deltaText ? ` · ${esc(deltaText)}` : ''}</p>
            </div>
            <div class="recovery-brief-actions">
                <button type="button" class="action-btn" data-action="copyRecoveryBrief">${ICON.copy} <span>${tBiHtml('Copy', '复制')}</span></button>
                <button type="button" class="action-btn" data-action="dismissRecoveryBrief" data-event-key="${esc(brief.eventKey)}">${tHtml('compaction.dismissBrief')}</button>
            </div>
        </div>
        <pre class="recovery-brief-body">${esc(brief.summaryText)}</pre>
    </section>`;
}

/**
 * SANROKstudio Graphite Quota Tone (`CC-38`, `CC-46`):
 * Evaluates strictly by `usedPct = 100 - remainingPercent`:
 * - `usedPct < 65%` (`remaining > 35%`) -> normal period color
 * - `65% <= usedPct < 85%` (`15% < remaining <= 35%`) -> `'warn'` (`--ed-warn`)
 * - `usedPct >= 85%` (`remaining <= 15%`) -> `'attention'` (`--ed-danger`)
 */
function quotaMeterTone(remainingPercent: number): MeterTone {
    return contextMeterTone(100 - remainingPercent);
}

function meter(
    label: string,
    value: number,
    spoken: string,
    tone: MeterTone,
    elapsedPct?: number | null,
): string {
    const fill = Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : 0;
    const toneClass = tone === 'default' ? '' : ` is-${tone}`;
    const tickHtml =
        typeof elapsedPct === 'number' && Number.isFinite(elapsedPct) && elapsedPct >= 0 && elapsedPct <= 100
            ? `<i class="q-elapsed" data-elapsed-pct="${elapsedPct.toFixed(1)}" style="left:${elapsedPct.toFixed(1)}%" aria-hidden="true"></i>`
            : '';
    return `<div class="overview-meter${toneClass}" role="meter"
        aria-label="${esc(label)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${fill}" aria-valuetext="${esc(spoken)}">
        <span aria-hidden="true" style="width:${fill}%"></span>${tickHtml}
    </div>`;
}

function statusHeadingHtml(state: MonitorStatus['state']): string {
    switch (state) {
        case 'connecting': return tBiHtml('Connecting to Antigravity', '正在连接 Antigravity');
        case 'disconnected': return tBiHtml('Backend disconnected', '后端连接已断开');
        case 'empty': return tBiHtml('No active conversation', '无活跃会话');
        case 'idle': return tBiHtml('Conversation idle', '会话空闲');
        case 'active': return tBiHtml('Active conversation', '会话进行中');
    }
}

function backendMessageHtml(issue: MonitorStatus['backendIssue']): string {
    if (issue === 'notFound') {
        return tBiHtml(
            'Antigravity backend not found. Waiting for the language server or agy hub.',
            '未找到 Antigravity 后端，正在等待语言服务器或 agy hub 启动。',
        );
    }
    if (issue === 'lost') {
        return tBiHtml(
            'Connection to the Antigravity backend was lost. Reconnecting...',
            '与 Antigravity 后端的连接已断开，正在重新连接...',
        );
    }
    return tBiHtml(
        'Unable to read the local backend. Refresh to try again.',
        '无法读取本地后端，请刷新后重试。',
    );
}

function modelFamilyCountHtml(count: number): string {
    return tBiHtml(count === 1 ? '1 model' : `${count} models`, `${count} 个模型`);
}

function formatResetDurationHtml(resetTime: string | null | undefined, now: number): string {
    if (!resetTime) { return tBiHtml('Reset time unavailable', '暂无重置时间'); }
    const at = parsePositivePoolResetMs(resetTime);
    if (at === null || !Number.isFinite(now)) {
        return tBiHtml('Reset time unavailable', '暂无重置时间');
    }
    const remaining = at <= now ? tBiHtml('Awaiting update', '等待读取')
        : `${tBiHtml('Reset in', '距重置')} ${formatRunwayDurationHtml(at - now)}`;
    return `${remaining} <span class="ov-at">· ${esc(formatResetAbsolute(resetTime))}</span>`;
}

function quotaResetHtml(group: Pick<ModelQuotaGroup, 'resetDiffers' | 'resetTime'>, now: number): string {
    if (group.resetDiffers) { return tBiHtml('Reset times vary', '重置时间不同'); }
    return formatResetDurationHtml(group.resetTime, now);
}

function buildQuotaCapTipDetails(
    winCap: QuotaCapWindowUiSummary,
    poolCap: QuotaCapPoolUiSummary,
): { bodyLines: string[]; disclaimer: string } {
    const bodyLines: string[] = [
        `${winCap.projection.directionMode === 'used' ? t('quota.estUsedValue') : t('quota.estRemainingValue')}: ${winCap.projection.isEstimated ? winCap.projection.formattedPrimaryDual : winCap.valueText}`,
        `${t('quota.estApiEqvCap')}: ${winCap.projection.isEstimated ? winCap.projection.formattedCapDual : winCap.provenanceLabel} (${winCap.provenanceLabel})`,
    ];
    if (winCap.projection.pairedBurnFraction > 0) {
        bodyLines.push(`Δcost / Δquota: ${winCap.pairedCostFormatted} / ${winCap.pairedBurnPctText}`);
    }
    const mixItems = [
        winCap.activeDominantModelLabel ? `${tBi('Dominant model', '主力模型')}: ${winCap.activeDominantModelLabel}` : '',
        winCap.activeCacheHitText ? `${tBi('Cache hit', '缓存命中')}: ${winCap.activeCacheHitText}` : '',
    ].filter(Boolean);
    if (mixItems.length > 0) {
        bodyLines.push(mixItems.join(' · '));
    }
    if (winCap.baselineBadgeText) {
        bodyLines.push(winCap.baselineBadgeText);
    }
    if (winCap.mixShiftNote) {
        bodyLines.push(winCap.mixShiftNote);
    }
    if (winCap.partialUnpricedNote) {
        bodyLines.push(winCap.partialUnpricedNote);
    }
    if (winCap.overageFrozenNote) {
        bodyLines.push(winCap.overageFrozenNote);
    }
    return {
        bodyLines,
        disclaimer: poolCap.fullDisclaimerText,
    };
}

function dualQuotaWindowHtml(
    groupLabel: string,
    poolKey: string,
    kind: '5h' | 'weekly',
    win: QuotaWindowSummary,
    now: number,
    direction: QuotaDirectionMode,
    tighter: boolean,
    selected: boolean,
    winCap?: QuotaCapWindowUiSummary,
    poolCap?: QuotaCapPoolUiSummary,
    isNarrow360 = false,
): string {
    const horizon = kind === '5h' ? '5h' : '7d';
    const labelHtml = kind === '5h' ? tBiHtml('5-Hour', '5 小时') : tBiHtml('Weekly', '每周');
    const labelPlain = kind === '5h' ? tBi('5-Hour', '5 小时') : tBi('Weekly', '每周');
    const rawFrac = win.remainingFraction;
    const validFrac = typeof rawFrac === 'number' && Number.isFinite(rawFrac) && rawFrac >= 0 && rawFrac <= 1 ? rawFrac : null;
    const unknown = validFrac === null;
    const displayFrac = validFrac === null ? null : direction === 'used' ? 1 - validFrac : validFrac;
    const pctText = displayFrac === null ? tBi('Unknown', '未知') : formatQuotaLevelPercent(displayFrac * 100, direction === 'used');
    const pctHtml = unknown ? `<span class="overview-quota-unknown">${tBiHtml('Unknown', '未知')}</span>` : `<strong>${esc(pctText)}</strong>`;

    // 2-Tone .q-elapsed tick + [-5%, +5%] pace deadband (`CC-46`)
    const windowDurationMs = kind === '5h' ? 5 * 3_600_000 : 7 * 86_400_000;
    const resetAtMs = win.resetTime ? Date.parse(win.resetTime) : Number.NaN;
    const remMs = Number.isFinite(resetAtMs) ? resetAtMs - now : Number.NaN;
    const elapsedPct =
        Number.isFinite(remMs) && remMs > 0 && remMs <= windowDurationMs
            ? Math.max(0, Math.min(100, ((windowDurationMs - remMs) / windowDurationMs) * 100))
            : null;
    const tickPositionPct =
        elapsedPct !== null
            ? direction === 'used'
                ? elapsedPct
                : 100 - elapsedPct
            : null;
    const tone = validFrac === null ? 'default' : quotaMeterTone(validFrac * 100);
    const directionLabel = direction === 'used' ? tBi('Used', '已用') : tBi('Remaining', '剩余');
    const meterHtml = displayFrac === null || validFrac === null
        ? '<div class="overview-meter is-unknown" aria-hidden="true"></div>'
        : meter(`${groupLabel} · ${labelPlain} · ${directionLabel}`, displayFrac * 100, pctText, tone, tickPositionPct);

    let paceRowHtml = '';
    if (validFrac !== null && elapsedPct !== null && !isNarrow360) {
        const usedPct = (1 - validFrac) * 100;
        const delta = Math.round(usedPct - elapsedPct);
        const reg = getCopyRegister();
        const paceTextHtml =
            Math.abs(delta) <= 5
                ? tRegHtml('quota.pace.on', undefined, reg)
                : delta < -5
                  ? tRegHtml('quota.pace.under', { p: Math.abs(delta) }, reg)
                  : tRegHtml('quota.pace.over', { p: delta }, reg);
        paceRowHtml = `<p class="overview-meta q-pace-note" data-pace-delta="${delta}">${paceTextHtml}</p>`;
    }

    const baseBody = `${labelPlain} · ${directionLabel} ${pctText}`;
    const capTip = winCap && poolCap ? buildQuotaCapTipDetails(winCap, poolCap) : null;
    const resetMeta = win.resetTime ? `${tBi('Reset', '重置')}: ${formatResetAbsolute(win.resetTime)}` : '';
    const combinedMeta = [resetMeta, capTip?.disclaimer || ''].filter(Boolean).join(' · ') || undefined;
    const winTipAttrs = richTipAttrs({
        key: `overview:quota-win:${poolKey}:${kind}`,
        title: `${groupLabel} · ${labelPlain}`,
        body: capTip ? [baseBody, ...capTip.bodyLines].join('\n') : baseBody,
        meta: combinedMeta,
        focusable: true,
    });
    const capRowHtml = winCap
        ? `<div class="quota-cap-inline-row" data-quota-cap-window="${horizon}" data-quota-cap-provenance="${esc(winCap.projection.provenance)}"><span class="quota-cap-value">${esc(winCap.valueText)}</span>${winCap.baselineBadgeText ? `<span class="quota-cap-delta-badge is-${winCap.baselineTone}${isNarrow360 ? ' is-compact' : ''}" data-quota-cap-baseline="${esc(winCap.projection.comparison.status)}">${esc(isNarrow360 ? winCap.compactBaselineBadgeText : winCap.baselineBadgeText)}</span>` : ''}</div>`
        : '';
    return `<div class="quota-dual-item" data-quota-window="${kind}"${winTipAttrs}>
        <div class="quota-dual-head">
            <span class="quota-dual-label"${selected ? ' aria-current="true"' : ''}>${labelHtml}${tighter ? ` · ${tBiHtml('Tighter', '较紧')}` : ''}</span>
            <span class="quota-dual-pct">${pctHtml}</span>
        </div>
        ${meterHtml}
        <p class="overview-meta quota-dual-reset">${formatResetDurationHtml(win.resetTime, now)}</p>
        ${paceRowHtml}
        ${capRowHtml}
    </div>`;
}

function creditExpiryHtml(days: number | null): string {
    if (days === null || !Number.isFinite(days) || days < 0) {
        return tBiHtml('Expiry date not set', '未设置到期日');
    }
    if (days === 0) {
        return tBiHtml('Expires today', '今日到期');
    }
    return tBiHtml(days === 1 ? 'Expires in 1 day' : `Expires in ${days} days`, `${days} 天后到期`);
}

function cacheWarmthMeta(state: CacheState): { cls: string; html: string } | null {
    switch (state) {
        case 'warm':
            return { cls: 'is-warm', html: tBiHtml('Warm', '热缓存（命中）') };
        case 'warming':
            return { cls: 'is-warming', html: tBiHtml('Warming', '缓存预热中') };
        case 'cold':
            return { cls: 'is-cold', html: tHtml('telemetry.cacheState.cold') };
        default:
            return null;
    }
}

function formatOverviewCostInCurrency(
    usd: number | undefined,
    displayCurrency?: CurrencyInput,
): { display: string; title?: string } | null {
    if (usd === undefined || !Number.isFinite(usd) || usd < 0) {
        return null;
    }
    const { preset } = resolveCurrencyConfig(displayCurrency);
    if (preset.code === 'USD') {
        const formatted = formatOverviewCost(usd);
        return formatted ? { display: formatted } : null;
    }
    const display = formatCurrencyAmount(usd, displayCurrency);
    if (!display || display === '—') { return null; }
    return {
        display,
        title: formatDualCurrencyAmount(usd, displayCurrency),
    };
}

function buildCostTelemetryCell(
    sessionCostUsd: number | undefined,
    todayCostUsd: number | undefined,
    displayCurrency?: CurrencyInput,
    orchestratorPricingMode?: OrchestratorPricingMode,
): string {
    const sessionCost = formatOverviewCostInCurrency(sessionCostUsd, displayCurrency);
    const todayCost = formatOverviewCostInCurrency(todayCostUsd, displayCurrency);
    if (!sessionCost && !todayCost) { return ''; }
    const costHelpTip = jargonTipHtml('session-cost');
    const modeRule = orchestratorPricingMode === 'strict'
        ? tBi('Strict official rate mode.', '严格官方定价模式。')
        : tBi('Base-model estimation mode.', '按底座估算模式。');
    if (sessionCost) {
        const subHtml = todayCost ? `<span class="overview-telemetry-sub">${tBiHtml('Today', '今日')} ${esc(todayCost.display)}</span>` : '';
        const detailParts = [
            sessionCost.title || `${tBi('Session', '会话')}: ${sessionCost.display}`,
            todayCost ? `${tBi('Today', '今日')}: ${todayCost.title || todayCost.display}` : '',
        ].filter(Boolean);
        const cellTipAttrs = richTipAttrs({
            key: 'overview:telemetry:cost',
            title: tBi('Session API Reference Cost', '会话 API 参考费用'),
            body: detailParts.join(' · '),
            meta: modeRule,
            focusable: true,
        });
        return `<div class="overview-telemetry-cell" data-telemetry-cell="cost"${cellTipAttrs}><span class="overview-telemetry-label">${tBiHtml('Session Cost', '会话费用')}${costHelpTip}</span><strong class="overview-telemetry-value">${esc(sessionCost.display)}</strong>${subHtml}</div>`;
    }
    const cellTipAttrs = richTipAttrs({
        key: 'overview:telemetry:cost',
        title: tBi('Today API Reference Cost', '今日 API 参考费用'),
        body: todayCost!.title || todayCost!.display,
        meta: modeRule,
        focusable: true,
    });
    return `<div class="overview-telemetry-cell" data-telemetry-cell="cost"${cellTipAttrs}><span class="overview-telemetry-label">${tBiHtml('Today Cost', '今日费用')}${costHelpTip}</span><strong class="overview-telemetry-value">${esc(todayCost!.display)}</strong></div>`;
}

function telemetryStrip(
    snapshot: OverviewTelemetrySnapshot,
    sessionCostUsd?: number,
    todayCostUsd?: number,
    options?: {
        speedSample?: SpeedSampleEvaluation | null;
        observation?: SurfaceObservationProjection | null;
        displayCurrency?: CurrencyInput;
        orchestratorPricingMode?: OrchestratorPricingMode;
        speedMetricMode?: SpeedMetricMode;
        cacheTtl?: PromptCacheTtlEvaluation | null;
        copyRegister?: CopyRegister;
        modelId?: string | null;
        healthScoreText?: string | null;
    },
): string {
    const { primary, primaryScope, ttftPrimary } = snapshot;
    const speedMode: SpeedMetricMode = options?.speedMetricMode === 'e2e' ? 'e2e' : 'decode';
    const reg: CopyRegister = options?.copyRegister ?? getCopyRegister();

    const speedPrimary = options?.observation ? options.observation.displaySpeedTps
        : speedMode === 'e2e' ? primary.latestEndToEndTokPerSec ?? primary.weightedEndToEndTokPerSec : snapshot.speedPrimary;
    // 1. Speed (with sparse-sample Short sample / Waiting first-token guard & `词元/秒` in zh plain)
    const speedSample = options?.speedSample
        ?? primary.latestSpeedSample
        ?? (primary.latestCall
            ? evaluateSpeedSample({
                outputTokens: primary.latestCall.outputTokens,
                streamingSeconds: primary.latestCall.streamingSeconds,
                ttftSeconds: primary.latestCall.ttftSeconds,
            })
            : null);

    const fmtLocalizedSpeed = (tps: number | null | undefined): string => {
        if (tps === null || tps === undefined || !Number.isFinite(tps) || tps <= 0) {
            return '—';
        }
        return tReg('perf.speedUnit', { v: tps.toFixed(1) }, reg);
    };

    let speedHtml: string;
    let speedClass = '';
    let speedStateAttr = '';
    if (!options?.observation && speedSample?.isWaitingTtft) {
        const waitSuffix = typeof speedSample.waitingSeconds === 'number' && Number.isFinite(speedSample.waitingSeconds) && speedSample.waitingSeconds > 0
            ? ` (${speedSample.waitingSeconds.toFixed(1)}s)`
            : '';
        speedHtml = `${reg === 'technical' ? tBiHtml('Waiting TTFT', '等待首字') : tBiHtml('Waiting first token', '等待首字')}${esc(waitSuffix)}`;
        speedClass = ' is-muted is-short-sample';
        speedStateAttr = ' data-speed-state="waiting-ttft"';
    } else if (!options?.observation && speedSample?.isShortSample) {
        speedHtml = tBiHtml('Short sample', '短样本');
        speedClass = ' is-muted is-short-sample';
        speedStateAttr = ' data-speed-state="short-sample"';
    } else {
        speedHtml = esc(fmtLocalizedSpeed(speedPrimary));
        speedClass = speedPrimary === null ? ' is-muted' : '';
    }

    let speedSubHtml = '';
    if (speedSample?.isShortSample && primary.weightedGenTokPerSec !== null) {
        speedSubHtml = esc(`avg ${fmtLocalizedSpeed(primary.weightedGenTokPerSec)}`);
    } else if (primary.hasThinking && primary.weightedVisibleTokPerSec !== null) {
        speedSubHtml = `${tBiHtml('Visible resp', '正文速度')} ${esc(fmtLocalizedSpeed(primary.weightedVisibleTokPerSec))}`;
    } else if (
        primary.latestGenTokPerSec !== null
        && primary.weightedGenTokPerSec !== null
        && formatSpeed(primary.latestGenTokPerSec) !== formatSpeed(primary.weightedGenTokPerSec)
    ) {
        speedSubHtml = esc(`avg ${fmtLocalizedSpeed(primary.weightedGenTokPerSec)}`);
    }
    const speedTipParts: string[] = [];
    if (speedSample?.isShortSample && speedSample.rawSpeed !== null) {
        speedTipParts.push(`${tBi('Raw (short sample)', '原始值（短样本）')}: ${formatSpeed(speedSample.rawSpeed)}`);
    }
    if (primary.latestGenTokPerSec !== null) {
        speedTipParts.push(`${tBi('Latest', '最近')}: ${formatSpeed(primary.latestGenTokPerSec)}`);
    }
    if (primary.weightedGenTokPerSec !== null) {
        speedTipParts.push(`${tBi('Weighted Avg', '加权平均')}: ${formatSpeed(primary.weightedGenTokPerSec)}`);
    }
    if (primary.hasThinking && primary.weightedVisibleTokPerSec !== null) {
        speedTipParts.push(`${tBi('Visible Response Speed', '可见正文速度')}: ${formatSpeed(primary.weightedVisibleTokPerSec)}`);
    }
    const speedTipAttrs = richTipAttrs({
        key: 'overview:telemetry:speed',
        title: speedMode === 'e2e' ? t('speed.e2eModelCall') : tBi('Generation Speed', '生成速度'),
        body: speedMode === 'e2e' ? t('speed.e2eScopeHint') : speedTipParts.join(' · ') || tBi('Streaming output throughput.', '流式输出吞吐速度。'),
        meta: speedMode === 'e2e' ? 'outputTokens / (TTFT + streamingSeconds)' : 'outputTokens / streamingSeconds',
        focusable: true,
    });

    // 2. TTFT
    const ttftValue = formatLatency(ttftPrimary);
    const ttftClass = ttftPrimary === null ? ' is-muted' : '';
    let ttftSubHtml = '';
    if (primary.cachedAvgTtftSeconds !== null) {
        const cachedLatency = formatLatency(primary.cachedAvgTtftSeconds);
        ttftSubHtml = tBiHtml(`cached ${cachedLatency}`, `缓存首字 ${cachedLatency}`);
    } else if (primary.medianTtftSeconds !== null) {
        ttftSubHtml = esc(`p50 ${formatLatency(primary.medianTtftSeconds)}`);
    }
    const ttftTipParts = [
        primary.avgTtftSeconds !== null ? `${tBi('Avg', '均值')}: ${formatLatency(primary.avgTtftSeconds)}` : '',
        primary.medianTtftSeconds !== null ? `p50: ${formatLatency(primary.medianTtftSeconds)}` : '',
        primary.cachedAvgTtftSeconds !== null ? `${tBi('Cached', '热缓存')}: ${formatLatency(primary.cachedAvgTtftSeconds)}` : '',
        primary.uncachedAvgTtftSeconds !== null ? `${tBi('Cache Miss', '缓存未命中')}: ${formatLatency(primary.uncachedAvgTtftSeconds)}` : '',
    ].filter(Boolean);
    const ttftTipAttrs = richTipAttrs({
        key: 'overview:telemetry:ttft',
        title: t('speed.ttft'),
        body: ttftTipParts.join(' · ') || tBi('Wait time before first token.', '等待首字输出耗时。'),
        focusable: true,
    });

    // 3. Cache Hit
    const cacheHitValue = formatCachePercent(primary.tokenCacheHitRate);
    const cacheHitClass = primary.tokenCacheHitRate !== null && primary.tokenCacheHitRate > 0 ? ' is-cache' : ' is-muted';
    const cacheHitSubHtml = primary.totalCacheReadTokens > 0
        ? esc(`${formatCompactTokens(primary.totalCacheReadTokens)} · ${primary.cachedCallCount}/${primary.totalCalls}`)
        : (primary.totalCalls > 0 ? esc(`${primary.cachedCallCount}/${primary.totalCalls}`) : '');
    const cacheHitDetail = primary.totalPromptTokens > 0
        ? `${formatCompactTokens(primary.totalCacheReadTokens)} / ${formatCompactTokens(primary.totalPromptTokens)} tokens · ${primary.cachedCallCount}/${primary.totalCalls}`
        : tBi('Prompt tokens served from server-side cache.', '服务端提示词缓存复用占比。');
    const cacheHitTipAttrs = richTipAttrs({
        key: 'overview:telemetry:cache-hit',
        title: tBi('Prompt Cache Hit Rate', '缓存命中率'),
        body: cacheHitDetail,
        focusable: true,
    });

    // 4. Cache Saved
    const savingsFormatted = formatOverviewSavings(primary.estCacheSavingsUsd);
    const { preset: currencyPreset } = resolveCurrencyConfig(options?.displayCurrency);
    let savedValueHtml: string;
    let savedClass = '';
    let savedDetail = '';
    if (savingsFormatted !== null && primary.estCacheSavingsUsd !== null) {
        const displaySav = currencyPreset.code === 'USD' ? savingsFormatted : formatCurrencyAmount(primary.estCacheSavingsUsd, options?.displayCurrency);
        savedValueHtml = esc(displaySav);
        const savRef = currencyPreset.code === 'USD' ? savingsFormatted : formatDualCurrencyAmount(primary.estCacheSavingsUsd, options?.displayCurrency);
        savedDetail = primary.estCacheSavedTokens > 0 ? `${savRef} · ${formatCompactTokens(primary.estCacheSavedTokens)} tokens` : savRef;
    } else if (primary.estCacheSavedTokens > 0) {
        savedValueHtml = `${esc(formatCompactTokens(primary.estCacheSavedTokens))} tokens`;
        savedDetail = savedValueHtml;
    } else {
        savedValueHtml = '—';
        savedClass = ' is-muted';
    }
    const warmth = cacheWarmthMeta(primary.latestCacheState);
    const savedTipAttrs = richTipAttrs({
        key: 'overview:telemetry:cache-saved',
        title: tBi('Prompt Cache Savings', '缓存节省'),
        body: savedDetail || tBi('Estimated cost or tokens saved via prompt cache.', '命中缓存节省的参考费用或 Token。'),
        focusable: true,
    });
    const costCellHtml = buildCostTelemetryCell(
        sessionCostUsd,
        todayCostUsd,
        options?.displayCurrency,
        options?.orchestratorPricingMode,
    );

    const ariaLabel = primaryScope === 'active'
        ? tBi('Active conversation speed and prompt cache', '当前会话速度与提示词缓存')
        : tBi('Session speed and prompt cache', '会话速度与提示词缓存');

    const speedModeSwitchHtml = ovSegSwitch('speedMetricMode', speedMode, reg === 'technical' ? t('speed.decode') : tBi('Output speed mode', '速度口径'), [
        { val: 'decode', labelHtml: reg === 'technical' ? tBiHtml('Decode', '解码') : tBiHtml('Stream', '流式') },
        { val: 'e2e', labelHtml: reg === 'technical' ? 'E2E' : tBiHtml('Total', '全程'), tip: richTipAttrs({ key: 'overview:speed:e2e-hint', title: tBi('Full Reply Speed', '单次回复全程速度'), body: tBi('Includes first-token wait plus streaming output.', '包含首字等待与持续生成耗时。') }) },
    ], 'is-inline');
    const cacheTtlHtml = buildCacheTtlBadgeHtml(options?.cacheTtl, options?.modelId, reg);
    const firstTokenLabelHtml = reg === 'technical' ? tHtml('speed.ttft') : tBiHtml('First Token', '首字响应');
    const healthCellHtml = options?.healthScoreText
        ? `<div class="overview-telemetry-cell" data-telemetry-cell="health">
            <span class="overview-telemetry-label">${tBiHtml('Space Health', '空间健康度')} ${renderDualLayerHelpButtonHtml('health', { instanceKey: 'ov-health' })}</span>
            <strong class="overview-telemetry-value">${esc(options.healthScoreText)}</strong>
        </div>`
        : '';

    return `<div class="overview-telemetry-strip${costCellHtml ? ' has-cost' : ''}" data-telemetry-scope="${primaryScope}" data-speed-mode="${speedMode}" role="group" aria-label="${esc(ariaLabel)}">
        <div class="overview-telemetry-cell" data-telemetry-cell="speed"${speedTipAttrs}${speedStateAttr}>
            <span class="overview-telemetry-label">${speedMode === 'e2e' ? tHtml('speed.e2eModelCall') : tBiHtml('Speed', '生成速度')} ${speedModeSwitchHtml}</span>
            <strong class="overview-telemetry-value${speedClass}">${speedHtml}</strong>
            ${speedSubHtml ? `<span class="overview-telemetry-sub">${speedSubHtml}</span>` : ''}
        </div>
        <div class="overview-telemetry-cell" data-telemetry-cell="ttft"${ttftTipAttrs}>
            <span class="overview-telemetry-label">${firstTokenLabelHtml}${jargonTipHtml('ttft')}</span>
            <strong class="overview-telemetry-value${ttftClass}">${esc(ttftValue)}</strong>
            ${ttftSubHtml ? `<span class="overview-telemetry-sub">${ttftSubHtml}</span>` : ''}
        </div>
        <div class="overview-telemetry-cell" data-telemetry-cell="cache-hit"${cacheHitTipAttrs}>
            <span class="overview-telemetry-label">${tBiHtml('Cache Reuse', '上文复用')} ${renderDualLayerHelpButtonHtml('cache', { instanceKey: 'ov-cache' })}</span>
            <strong class="overview-telemetry-value${cacheHitClass}">${esc(cacheHitValue)}</strong>
            ${cacheHitSubHtml ? `<span class="overview-telemetry-sub">${cacheHitSubHtml}</span>` : ''}
            ${cacheTtlHtml}
        </div>
        <div class="overview-telemetry-cell" data-telemetry-cell="cache-saved"${savedTipAttrs}>
            <span class="overview-telemetry-label">${tBiHtml('Cache Saved', '复用节省')}</span>
            <strong class="overview-telemetry-value${savedClass}">${savedValueHtml}</strong>
            ${warmth ? `<span class="overview-telemetry-sub ${warmth.cls}">${warmth.html}</span>` : ''}
        </div>
        ${costCellHtml}
        ${healthCellHtml}
    </div>`;
}

// ─── Context Composition Breakdown Card (v1.17.5) ────────────────────────────

function measurementBadgeMeta(state: ContextMeasurementState): { cls: string; html: string } {
    switch (state) {
        case 'measured':
            return { cls: 'is-measured', html: tBiHtml('Measured', '实测') };
        case 'estimated_post_compaction':
            return { cls: 'is-compacted', html: tBiHtml('Estimated (Post-Compaction)', '估算（压缩后）') };
        case 'estimated_rewind':
            return { cls: 'is-rewind', html: tBiHtml('Estimated (Rewind)', '估算（回退重算）') };
        case 'awaiting_generation':
        default:
            return { cls: 'is-awaiting', html: tBiHtml('Awaiting Generation', '等待生成') };
    }
}

function buildCategoryDrawerTemplateHtml(
    seg: ContextCategorySegment,
    fallbackItems: readonly ContextBreakdownItem[],
    register: CopyRegister,
): string {
    const meta = CONTEXT_CATEGORY_META[seg.key];
    const items = (seg.topItems && seg.topItems.length > 0)
        ? seg.topItems.slice(0, 3)
        : fallbackItems.filter(it => it.category === seg.key).slice(0, 3);
    const topItemsHtml = items.length > 0
        ? `<div class="ctx-drawer-subhead">${tBiHtml('Top items in this category', '该分类最大占用项 (Top 3)')}</div>
            <ol class="ctx-drawer-items">${items.map(it => `<li class="ctx-drawer-item">
                <span class="ctx-drawer-item-title">${esc(it.title)}</span>
                <span class="ctx-drawer-item-val">${esc(formatCompactTokens(it.tokens))}</span>
                <span class="ctx-drawer-item-pct">${esc(it.pct.toFixed(1))}%</span>
            </li>`).join('')}</ol>`
        : '';
    return `<template data-ctx-drawer-cat="${seg.key}">
        <div class="ctx-drawer-head">
            <span class="ctx-drawer-title-wrap">
                <span class="ctx-legend-swatch" style="background:var(${seg.colorToken})" aria-hidden="true"></span>
                <span class="ctx-drawer-title">${esc(contextCategory(seg.key, register).label)}</span>
            </span>
            <button type="button" class="ctx-drawer-close" data-action="closeCtxDrawer" aria-label="${esc(tBi('Close category details', '关闭分类详情'))}">×</button>
        </div>
        <p class="ctx-drawer-desc">${tBiHtml(meta.descEn, meta.descZh)}</p>
        <div class="ctx-drawer-metrics">
            <span class="ctx-drawer-stat"><strong>${esc(formatNumber(seg.tokens))}</strong> tokens</span>
            <span class="ctx-drawer-stat">${tBiHtml('Budget', '占压缩上限')} <strong>${esc(seg.pct.toFixed(1))}%</strong></span>
            <span class="ctx-drawer-stat">${tBiHtml('Used share', '占当前已用')} <strong>${esc(seg.sharePct.toFixed(1))}%</strong></span>
            <span class="ctx-drawer-stat">${tBiHtml('Items', '条目数')} <strong>${esc(String(seg.itemCount))}</strong></span>
        </div>
        ${topItemsHtml}
        <p class="ctx-drawer-tip"><strong>${tBiHtml('How to trim:', '偏高时如何瘦身：')}</strong> ${tBiHtml(meta.tipEn, meta.tipZh)}</p>
    </template>`;
}

function buildFreeDrawerTemplateHtml(
    usedTokens: number,
    capacity: number,
    freeTokens: number,
    freePct: number,
    watermarks?: ContextDualWatermark | null,
): string {
    const show200k = watermarks ? watermarks.showLongContextMarker : capacity > 200_000;
    const exceeded200k = watermarks ? watermarks.exceedsLongContextTier : usedTokens > 200_000;
    const rem200k = Math.max(0, 200_000 - usedTokens);
    const tierStatHtml = show200k
        ? (exceeded200k
            ? `<span class="ctx-drawer-stat">${tBiHtml('200k tier', '200k 阶梯')} <strong>${tBiHtml('Exceeded', '已超出')} (+${esc(formatCompactTokens(usedTokens - 200_000))})</strong></span>`
            : `<span class="ctx-drawer-stat">${tBiHtml('Before 200k tier', '距 200k 阶梯')} <strong>${esc(formatCompactTokens(rem200k))}</strong></span>`)
        : '';
    return `<template data-ctx-drawer-cat="free">
        <div class="ctx-drawer-head">
            <span class="ctx-drawer-title-wrap">
                <span class="ctx-legend-swatch" style="background:var(--ctx-cat-free, var(--ed-track));border:1px solid var(--ed-border-strong)" aria-hidden="true"></span>
                <span class="ctx-drawer-title">${tBiHtml(CONTEXT_FREE_SPACE_META.labelEn, CONTEXT_FREE_SPACE_META.labelZh)}</span>
            </span>
            <button type="button" class="ctx-drawer-close" data-action="closeCtxDrawer" aria-label="${esc(tBi('Close category details', '关闭分类详情'))}">×</button>
        </div>
        <p class="ctx-drawer-desc">${tBiHtml(CONTEXT_FREE_SPACE_META.descEn, CONTEXT_FREE_SPACE_META.descZh)}</p>
        <div class="ctx-drawer-metrics">
            <span class="ctx-drawer-stat"><strong>${esc(formatNumber(freeTokens))}</strong> tokens</span>
            <span class="ctx-drawer-stat">${tBiHtml('Free share', '剩余占比')} <strong>${esc(freePct.toFixed(1))}%</strong></span>
            <span class="ctx-drawer-stat">${tBiHtml('To compaction ceiling', '距自动压缩上限')} <strong>${esc(formatCompactTokens(freeTokens))}</strong></span>
            ${tierStatHtml}
        </div>
        <p class="ctx-drawer-tip"><strong>${tBiHtml('Tip:', '建议：')}</strong> ${tBiHtml(CONTEXT_FREE_SPACE_META.tipEn, CONTEXT_FREE_SPACE_META.tipZh)}</p>
    </template>`;
}

export function buildContextBreakdownCard(
    cb: ContextBreakdownSnapshot | null | undefined,
    watermarks?: ContextDualWatermark | null,
    register = getCopyRegister(),
): string {
    if (!cb) { return ''; }

    const badge = measurementBadgeMeta(cb.measurementState);
    const capacity = cb.effectiveBudgetTokens > 0
        ? cb.effectiveBudgetTokens
        : (cb.nativeLimitTokens > 0 ? cb.nativeLimitTokens : cb.usedTokens);
    const latestCompaction = cb.compactionCheckpoints.length > 0
        ? cb.compactionCheckpoints[cb.compactionCheckpoints.length - 1]
        : null;

    const measureBadgeTipAttrs = richTipAttrs({
        key: 'overview:ctx-measure-badge',
        title: tBi('Measurement State', '计量状态'),
        body: getMeasurementNote(cb.measurementState, getLanguage()),
        focusable: true,
    });

    // ── Dual-Cap Clarity strip ──
    const effCapTipAttrs = richTipAttrs({
        key: 'overview:ctx-cap:effective',
        title: tBi('Effective Budget (Compaction Limit)', '自动压缩上限（有效预算）'),
        body: `${formatCompactTokens(cb.usedTokens)} / ${formatCompactTokens(cb.effectiveBudgetTokens)} (${cb.effectivePct.toFixed(1)}%)`,
        focusable: true,
    });
    const natCapTipAttrs = richTipAttrs({
        key: 'overview:ctx-cap:native',
        title: tBi('Native Ceiling', '原生窗口上限'),
        body: `${formatCompactTokens(cb.usedTokens)} / ${formatCompactTokens(cb.nativeLimitTokens)} (${cb.nativePct.toFixed(1)}%)`,
        focusable: true,
    });
    const dualCapHtml = cb.hasDualCap ? `<div class="ctx-dual-cap-row" data-dual-cap="true">
        <div class="ctx-cap-pill is-effective"${effCapTipAttrs}>
            <span class="ctx-cap-label">${tBiHtml('Effective Budget', '自动压缩上限（有效预算）')}${jargonTipHtml('dual-cap')}</span>
            <strong class="ctx-cap-value">${esc(formatCompactTokens(cb.usedTokens))} / ${esc(formatCompactTokens(cb.effectiveBudgetTokens))}</strong>
            <span class="ctx-cap-pct">${esc(cb.effectivePct.toFixed(1))}%</span>
        </div>
        <div class="ctx-cap-pill is-native"${natCapTipAttrs}>
            <span class="ctx-cap-label">${tBiHtml('Native Ceiling', '原生窗口上限')}</span>
            <strong class="ctx-cap-value">${esc(formatCompactTokens(cb.usedTokens))} / ${esc(formatCompactTokens(cb.nativeLimitTokens))}</strong>
            <span class="ctx-cap-pct">${esc(cb.nativePct.toFixed(1))}%</span>
        </div>
    </div>` : '';

    // ── Compaction count & saved summary chip (Issue #92) ──
    const compactionCount = cb.compactionCheckpoints.length;
    let compactionChipHtml = '';
    if (latestCompaction && compactionCount > 0) {
        const chipTip = buildCompactionHistoryTipDetails(cb.compactionCheckpoints, compactionCount);
        const savedAttr = latestCompaction.savedTokens > 0
            ? ` data-compaction-saved="${latestCompaction.savedTokens}"`
            : '';
        const savedDetailHtml = latestCompaction.savedTokens > 0
            ? `<span class="ctx-compaction-label">${tBiHtml('Latest saved', '最近节省')}</span><strong>−${esc(formatCompactTokens(latestCompaction.savedTokens))} tokens</strong><span class="ctx-compaction-range">(${esc(formatCompactTokens(latestCompaction.beforeTokens))} → ${esc(formatCompactTokens(latestCompaction.afterTokens))})</span>`
            : `<span class="ctx-compaction-range">(${esc(formatCompactTokens(latestCompaction.beforeTokens))} → ${esc(formatCompactTokens(latestCompaction.afterTokens))})</span>`;
        compactionChipHtml = `<div class="ctx-compaction-chip" data-compaction-count="${compactionCount}"${savedAttr}${richTipAttrs({
            key: 'overview:ctx-compaction-saved',
            title: chipTip.title,
            body: chipTip.body,
            meta: chipTip.meta ?? `#${latestCompaction.stepIndex}`,
            focusable: true,
        })}><span class="ctx-compaction-count-badge">${tBiHtml(`Compactions: ${compactionCount}`, `已压缩 ${compactionCount} 次`)}</span>${savedDetailHtml}</div>`;
    }

    const isAwaiting = cb.measurementState === 'awaiting_generation' || cb.segments.length === 0;

    let vizHtml = '';
    if (isAwaiting) {
        vizHtml = `<p class="ctx-awaiting-msg">${tBiHtml(
            'Awaiting model generation metadata to measure context composition.',
            '等待模型生成元数据以统计上下文构成。',
        )}</p>`;
    } else {
        const denom = Math.max(capacity, cb.usedTokens, 1);
        const segByKey = new Map<ContextCategoryKey, ContextCategorySegment>();
        for (const seg of cb.segments) {
            segByKey.set(seg.key, seg);
        }

        const freeTokens = Math.max(0, capacity - cb.usedTokens);
        const freePct = capacity > 0 ? Math.max(0, (freeTokens / denom) * 100) : 0;
        const show200k = watermarks ? watermarks.showLongContextMarker : capacity > 200_000;
        const exceeded200k = watermarks ? watermarks.exceedsLongContextTier : cb.usedTokens > 200_000;
        const free200kLine = show200k
            ? (exceeded200k
                ? ` · ${tBi(`+${formatCompactTokens(cb.usedTokens - 200_000)} over 200k tier`, `已超 200k 阶梯 +${formatCompactTokens(cb.usedTokens - 200_000)}`)}`
                : ` · ${tBi(`${formatCompactTokens(Math.max(0, 200_000 - cb.usedTokens))} before 200k tier`, `距 200k 阶梯余量 ${formatCompactTokens(Math.max(0, 200_000 - cb.usedTokens))}`)}`)
            : '';

        const makeCatTip = (seg: ContextCategorySegment, key: string): string => {
            const meta = CONTEXT_CATEGORY_META[seg.key];
            return richTipAttrs({
                key,
                title: contextCategory(seg.key, register).label,
                body: `${tBi(meta.descEn, meta.descZh)}\n${formatNumber(seg.tokens)} tokens · ${seg.pct.toFixed(1)}% ${tBi('of budget', '占压缩上限')} · ${seg.sharePct.toFixed(1)}% ${tBi('of used', '占当前已用')}`,
                meta: tBi(
                    `${seg.itemCount} item(s) · Click to lock highlight & view top 3 items + trim tip`,
                    `共 ${seg.itemCount} 项 · 点击锁定高亮并展开 Top 3 明细与瘦身建议`,
                ),
            });
        };
        const makeFreeTip = (key: string): string => richTipAttrs({
            key,
            title: tBi(CONTEXT_FREE_SPACE_META.labelEn, CONTEXT_FREE_SPACE_META.labelZh),
            body: `${tBi(CONTEXT_FREE_SPACE_META.descEn, CONTEXT_FREE_SPACE_META.descZh)}\n${tBi('Remaining before compaction', '距自动压缩上限余量')}: ${formatNumber(freeTokens)} tokens (${freePct.toFixed(1)}%)${free200kLine}`,
            meta: tBi('Click to lock & inspect remaining headroom.', '点击锁定并展开剩余空间与阶梯余量详情。'),
        });

        const segBarSlices = cb.segments.map((seg) => {
            const rawW = (seg.tokens / denom) * 100;
            const widthPct = Math.min(100, rawW);
            return `<span class="ctx-seg-slice" data-ctx-cat="${seg.key}" tabindex="0" role="button" aria-label="${esc(`${contextCategory(seg.key, register).label}: ${formatNumber(seg.tokens)} tokens (${seg.pct.toFixed(1)}%)`)}" style="width:${widthPct}%;background:var(${seg.colorToken})"${makeCatTip(seg, `overview:ctx-bar:${seg.key}`)}></span>`;
        }).join('');
        const freeSlice = freePct > 0
            ? `<span class="ctx-seg-slice is-free" data-ctx-cat="free" tabindex="0" role="button" aria-label="${esc(`${tBi(CONTEXT_FREE_SPACE_META.labelEn, CONTEXT_FREE_SPACE_META.labelZh)}: ${formatNumber(freeTokens)} tokens`)}" style="width:${freePct}%"${makeFreeTip('overview:ctx-bar:free')}></span>`
            : '';

        const summarySpoken = `${tBi('Context composition', '上下文构成')}: ${formatCompactTokens(cb.usedTokens)} / ${formatCompactTokens(capacity)} (${cb.effectivePct.toFixed(1)}%), ${cb.segments.slice(0, 4).map(s => `${contextCategory(s.key, register).label} ${s.pct.toFixed(1)}%`).join(', ')}`;

        // 20x5 = 100-dot matrix (adapts to 10x10 at <=420px via CSS)
        const dotCells = buildDotMatrix(cb.segments, cb.usedTokens, capacity, 100);
        const dotsHtml = dotCells.map((cell) => {
            if (cell.isFree) {
                return `<span class="ctx-dot is-free" data-ctx-cat="free"${makeFreeTip(`overview:ctx-dot:${cell.index}:free`)} aria-hidden="true"></span>`;
            }
            const catKey = cell.category as ContextCategoryKey;
            const seg = segByKey.get(catKey);
            const dotTipAttrs = seg
                ? makeCatTip(seg, `overview:ctx-dot:${cell.index}:${catKey}`)
                : richTipAttrs({
                    key: `overview:ctx-dot:${cell.index}:${catKey}`,
                    title: tBi(cell.labelEn, cell.labelZh),
                    body: tBi(CONTEXT_CATEGORY_META[catKey].descEn, CONTEXT_CATEGORY_META[catKey].descZh),
                });
            return `<span class="ctx-dot" data-ctx-cat="${catKey}" style="background:var(${cell.colorToken})"${dotTipAttrs} aria-hidden="true"></span>`;
        }).join('');

        // Interactive legend (only populated segments — never fake 0s)
        const legendHtml = cb.segments.map((seg) => {
            return `<li class="ctx-legend-row"><button type="button" class="ctx-legend-item" data-ctx-cat="${seg.key}" aria-pressed="false"${makeCatTip(seg, `overview:ctx-legend:${seg.key}`)}>
                <span class="ctx-legend-swatch" style="background:var(${seg.colorToken})" aria-hidden="true"></span>
                <span class="ctx-legend-name">${esc(contextCategory(seg.key, register).label)}</span>
                <span class="ctx-legend-val">${esc(formatCompactTokens(seg.tokens))}</span>
                <span class="ctx-legend-pct">${esc(seg.pct.toFixed(1))}%</span>
            </button></li>`;
        }).join('');

        const freeLegend = freeTokens > 0 ? `<li class="ctx-legend-row"><button type="button" class="ctx-legend-item" data-ctx-cat="free" aria-pressed="false"${makeFreeTip('overview:ctx-legend:free')}>
            <span class="ctx-legend-swatch" style="background:var(--ed-track)" aria-hidden="true"></span>
            <span class="ctx-legend-name">${tBiHtml('Remaining', '剩余空间')}</span>
            <span class="ctx-legend-val">${formatCompactTokens(freeTokens)}</span>
            <span class="ctx-legend-pct">${freePct.toFixed(1)}%</span>
        </button></li>` : '';
        const drawerTemplatesHtml = cb.segments
            .map(seg => buildCategoryDrawerTemplateHtml(seg, cb.largestItems, register))
            .join('') + buildFreeDrawerTemplateHtml(cb.usedTokens, capacity, freeTokens, freePct, watermarks);

        vizHtml = `
            <p class="overview-meta">${tBiHtml('Share of the auto-summary guide, including free space', '按自动整理参考线计算，含剩余空间')}</p>
            <div class="ctx-viz-bar-wrap">
                <div class="ctx-seg-bar" role="group" aria-label="${esc(summarySpoken)}">${segBarSlices}${freeSlice}</div>
            </div>
            <div class="ctx-viz-dots-wrap">
                <div class="ctx-dot-matrix" role="img" aria-label="${esc(summarySpoken)}">${dotsHtml}</div>
            </div>
            <div class="ctx-selected-drawer" id="ctxSelectedDrawer" data-ctx-drawer-active="" hidden></div>
            <ul class="ctx-legend" aria-label="${esc(tBi('Context category breakdown', '上下文分类明细'))}">${legendHtml}${freeLegend}</ul>
            ${drawerTemplatesHtml}`;
    }

    // ── Largest Items (collapsible Top 5) ──
    const largestItemsHtml = cb.largestItems.length > 0 ? `
        <details id="overview-largest-items" class="ctx-largest-details" data-state-key="overview-largest-items">
            <summary>
                <span>${tBiHtml('Largest Items', '最大占用项')}</span>
                <span class="ctx-largest-count">${cb.largestItems.length}</span>
            </summary>
            <ol class="ctx-largest-list">
                ${cb.largestItems.slice(0, 5).map((item, idx) => {
        const meta = CONTEXT_CATEGORY_META[item.category];
        const colorToken = meta?.colorToken || '--ctx-cat-other';
        const itemTipAttrs = richTipAttrs({
            key: `overview:ctx-largest:${idx}`,
            title: contextCategory(item.category, register).label,
            body: `${item.title}\n${formatNumber(item.tokens)} tokens · ${item.pct.toFixed(1)}% ${tBi('of used', '占当前已用')}${item.budgetPct > 0 ? ` · ${item.budgetPct.toFixed(1)}% ${tBi('of budget', '占压缩上限')}` : ''}`,
            meta: item.stepIndex !== undefined
                ? tBi(`From step #${item.stepIndex}`, `来自第 #${item.stepIndex} 步`)
                : undefined,
            focusable: true,
        });
        return `<li class="ctx-largest-row" data-ctx-cat="${item.category}"${itemTipAttrs}>
                        <span class="ctx-legend-swatch" style="background:var(${colorToken})" aria-hidden="true"></span>
                        <span class="ctx-largest-title">${esc(item.title)}</span>
                        <span class="ctx-largest-tokens">${esc(formatCompactTokens(item.tokens))}</span>
                        <span class="ctx-largest-pct">${esc(item.pct.toFixed(1))}%</span>
                    </li>`;
    }).join('')}
            </ol>
        </details>` : '';

    // ── One-click Quick Actions ──
    const copyCtxTipAttrs = richTipAttrs({
        key: 'overview:action:copy-context',
        title: tBi('Copy /context Report', '复制 /context 报告'),
        body: tBi('Copy plain-text context breakdown and quota summary.', '复制纯文本上下文占比与配额摘要。'),
    });
    const copyHandoffTipAttrs = richTipAttrs({
        key: 'overview:action:copy-handoff',
        title: tBi('Copy Handoff Prompt', '复制交接提示词'),
        body: tBi('Generate a ready-to-paste HANDOFF.md continuation prompt.', '生成可直接粘贴到新会话的 HANDOFF.md 交接提示词。'),
    });
    const quickActionsHtml = `<div class="ctx-quick-actions">
        <button type="button" class="ctx-action-btn" id="copyContextReportBtn" data-action="copyContextReport"${copyCtxTipAttrs}>${ICON.copy} <span>${tBiHtml('Copy /context Report', '复制 /context 报告')}</span></button>
        <button type="button" class="ctx-action-btn" id="copyHandoffPromptBtn" data-action="copyHandoffPrompt"${copyHandoffTipAttrs}>${ICON.file} <span>${tBiHtml('Copy Handoff Brief v2', '复制交接简报 v2')}</span></button>
        <button type="button" class="ctx-action-btn" id="copyRecoveryBriefBtn" data-action="copyRecoveryBrief">${ICON.compress} <span>${tBiHtml('Copy Recovery Brief', '复制压缩恢复摘要')}</span></button>
        <span id="ctxCopyFeedback" class="threshold-feedback" role="status"></span>
    </div>`;

    return `<details id="overview-context-composition" class="ctx-breakdown-card overview-details" data-ctx-breakdown="true" data-viz-mode="bar" aria-labelledby="ctx-breakdown-heading">
        <summary><span id="ctx-breakdown-heading">${tBiHtml('Context Composition', '上下文构成')}</span></summary>
        <div class="ctx-breakdown-head">
            <span class="ctx-measure-badge ${badge.cls}" data-measurement-state="${cb.measurementState}"${measureBadgeTipAttrs}>${badge.html}</span>
            ${isAwaiting ? '' : `<div class="ctx-viz-toggle" role="group" aria-label="${esc(tBi('Visualization mode', '视图模式'))}">
                <button type="button" class="ctx-viz-btn is-active" data-ctx-viz="bar" aria-pressed="true">${tBiHtml('Bar View', '条形视图')}</button>
                <button type="button" class="ctx-viz-btn" data-ctx-viz="dots" aria-pressed="false">${tBiHtml('Dot Matrix', '点阵视图')}</button>
            </div>`}
        </div>
        ${dualCapHtml}
        ${compactionChipHtml}
        ${vizHtml}
        ${largestItemsHtml}
        ${quickActionsHtml}
    </details>`;
}

function buildDualWatermarkMeterHtml(
    label: string,
    percent: number,
    spoken: string,
    tone: MeterTone,
    watermarks: ContextDualWatermark | null,
    pills: string[],
    native = false,
): string {
    const baseMeter = meter(label, percent, spoken, tone);
    if (!watermarks) { return baseMeter; }

    const markers: string[] = [];

    const leftPct = native ? watermarks.longContextMarkerPctOfPhysical : watermarks.longContextMarkerPctOfCompaction;
    if (leftPct !== null) {
        const exceeded = watermarks.exceedsLongContextTier;
        const tierBody = exceeded
            ? tBi(`Context (${formatCompactTokens(watermarks.contextUsed)}) crossed 200K. ${TIER_200K_NOTICE_EN}`, `当前上下文（${formatCompactTokens(watermarks.contextUsed)}）已超过 200K。${TIER_200K_NOTICE_ZH}`)
            : tBi(`${formatCompactTokens(watermarks.tokensUntilLongContextTier ?? 0)} left before 200K. ${TIER_200K_NOTICE_EN}`, `距 200K 长上下文参考线还剩 ${formatCompactTokens(watermarks.tokensUntilLongContextTier ?? 0)}。${TIER_200K_NOTICE_ZH}`);
        const tierTitle = tBi('200K Long-Context Reference', '200K 长上下文参考线');
        const tickAttrs = richTipAttrs({ key: 'overview:watermark:200k-tick', title: tierTitle, body: tierBody });
        const pillAttrs = richTipAttrs({ key: 'overview:watermark:200k-pill', title: tierTitle, body: tierBody, focusable: true });
        markers.push(`<span class="overview-watermark-tick is-tier-200k${exceeded ? ' is-exceeded' : ''}" data-watermark="long-context-200k" style="left:${leftPct.toFixed(1)}%"${tickAttrs} aria-hidden="true"></span>`);
        pills.push(`<span class="overview-watermark-pill${exceeded ? ' is-tier-exceeded' : ''}" data-watermark-pill="long-context-200k"${pillAttrs}>${
            exceeded
                ? tBiHtml('> 200K Long-Ctx Ref', '已过 200K 长上下文参考线')
                : `${tBiHtml('200K Long-Ctx Ref', '200K 长上下文参考线')} · ${esc(formatCompactTokens(watermarks.tokensUntilLongContextTier ?? 0))} ${tBiHtml('left', '剩余')}`
        }</span>`);
    }

    if (watermarks.hasDistinctPhysicalWindow) {
        const compBody = tBi(
            `Compaction ${formatCompactTokens(watermarks.compactionLimit)} (${watermarks.compactionMarkerPct.toFixed(0)}% of ${formatCompactTokens(watermarks.physicalContextWindow)} native window).`,
            `自动压缩上限 ${formatCompactTokens(watermarks.compactionLimit)}（占 ${formatCompactTokens(watermarks.physicalContextWindow)} 原生窗口上限的 ${watermarks.compactionMarkerPct.toFixed(0)}%）。`,
        );
        const compTitle = tBi('Auto-Compaction Ceiling', '自动压缩上限');
        const compTickAttrs = richTipAttrs({ key: 'overview:watermark:compaction-tick', title: compTitle, body: compBody });
        const compPillAttrs = richTipAttrs({ key: 'overview:watermark:compaction-pill', title: compTitle, body: compBody, focusable: true });
        markers.push(`<span class="overview-watermark-tick is-compaction-cap" data-watermark="compaction-limit" style="left:${native ? watermarks.compactionMarkerPct : 100}%"${compTickAttrs} aria-hidden="true"></span>`);
        pills.push(`<span class="overview-watermark-pill" data-watermark-pill="compaction-limit"${compPillAttrs}>${tBiHtml('Compaction', '自动压缩上限')} ${esc(formatCompactTokens(watermarks.compactionLimit))} / ${tBiHtml('Native', '原生上限')} ${esc(formatCompactTokens(watermarks.physicalContextWindow))}</span>`);
    }

    if (markers.length === 0 && pills.length === 0) {
        return baseMeter;
    }

    return `<div class="overview-meter-wrap" data-dual-watermark="true">${baseMeter}${markers.length > 0 ? `<div class="overview-meter-markers">${markers.join('')}</div>` : ''}</div>`;
}

function buildTurnCacheSummaryHtml(turnCacheInfo: UserTurnCacheSummary | null | undefined): string {
    const latest = turnCacheInfo?.latestTurn;
    if (!latest || latest.cacheStart === 'unknown') { return ''; }

    const startMeta = latest.cacheStart === 'warm'
        ? { cls: 'is-warm', html: tBiHtml('Warm Start', '热缓存启动'), en: 'reused ≥70% cached history.', zh: '复用了 ≥70% 已缓存历史。' }
        : latest.cacheStart === 'partial'
            ? { cls: 'is-partial', html: tBiHtml('Partial Start', '部分命中'), en: 'reused 10%–70% cached history.', zh: '命中 10%–70% 缓存历史。' }
            : { cls: 'is-cold', html: tBiHtml('Cold Start', '冷启动'), en: '<10% hit (first turn / >5m idle / model switch).', zh: '命中 <10%（首轮 / 闲置超 5 分钟 / 切换模型）。' };
    const pillBody = tBi(`${CACHE_REUSE_PREFIX_EN}${startMeta.en}`, `${CACHE_REUSE_PREFIX_ZH}${startMeta.zh}`);
    const pillTipAttrs = richTipAttrs({
        key: 'overview:turn-cache-start',
        title: tBi('Latest Turn Cache Start', '本轮缓存启动状态'),
        body: latest.cacheHitPct !== null ? `${pillBody}\n${tBi('Cache hit', '缓存命中')}: ${latest.cacheHitPct.toFixed(1)}%` : pillBody,
        meta: tBi('Warm ≥70% · Partial 10%–70% · Cold <10%', '热缓存 ≥70% · 部分命中 10%–70% · 冷启动 <10%'),
        focusable: true,
    });
    const hitPctHtml = latest.cacheHitPct !== null ? ` <span>(${esc(latest.cacheHitPct.toFixed(0))}%)</span>` : '';
    let deltaHtml = '';
    if (latest.netContextDeltaTokens !== null) {
        const sign = latest.netContextDeltaTokens >= 0 ? '+' : '−';
        const formatted = `${sign}${formatCompactTokens(Math.abs(latest.netContextDeltaTokens))}`;
        const deltaTipAttrs = richTipAttrs({
            key: 'overview:turn-net-delta',
            title: tBi('Turn Net Context Growth (Δ)', '本轮上下文净变化 (Δ)'),
            body: tBi(`Net context change: ${formatted} tokens.`, `本轮上下文净变化：${formatted} tokens。`),
            focusable: true,
        });
        deltaHtml = `<span class="overview-turn-delta${latest.isCompactionDrop ? ' is-compaction' : ''}" data-turn-net-delta="${latest.netContextDeltaTokens}"${deltaTipAttrs}>${tBiHtml('Δ Context', '上下文净变化')} ${esc(formatted)}</span>`;
    }
    const switchHtml = latest.hadColdCacheSwitch
        ? `<span class="orch-cold-switch-pill"${richTipAttrs({
            key: 'overview:turn-cold-switch',
            title: tBi('Switch Cold Start', '切换冷启动'),
            body: tBi('Mid-turn model switch invalidated prompt cache (<10% hit).', '本轮切换模型导致缓存失效（命中率 <10%）。'),
            focusable: true,
        })}>${tBiHtml('Switch Cold', '切换冷启动')}</span>`
        : '';
    return `<div class="overview-turn-cache-row" data-turn-cache-state="${latest.cacheStart}" data-turn-index="${latest.turnIndex}"><span class="turn-start-pill ${startMeta.cls}" data-turn-start="${latest.cacheStart}"${pillTipAttrs}>${startMeta.html}${hitPctHtml}</span>${deltaHtml}${switchHtml}</div>`;
}

function resolveActiveConversationCalls(
    telemetry: OverviewExtras | undefined,
    activeCascadeId: string | undefined,
): GMCallEntry[] {
    if (!telemetry || !activeCascadeId) { return []; }
    if (telemetry.gmConversations && telemetry.gmConversations[activeCascadeId]?.calls?.length) {
        return telemetry.gmConversations[activeCascadeId].calls;
    }
    const convs = telemetry.gmSummary?.conversations;
    if (!Array.isArray(convs) || convs.length === 0) { return []; }
    const match = convs.find(c => c.cascadeId === activeCascadeId);
    if (match?.calls?.length) { return match.calls; }
    // Never fall back to another conversation's calls when the active conversation has none.
    return [];
}

function sessionDetails(
    usage: ContextUsage,
    reading: ReturnType<typeof getContextReading>,
    v1176: {
        diagnosticsHandle?: string;
        turnCacheHtml?: string;
        observationProjection?: SurfaceObservationProjection | null;
        cacheTtlHtml?: string;
        handoffV2Html?: string;
        subjectBadgeHtml?: string;
        compactionCheckpoints?: readonly CompactionCheckpoint[] | null;
    },
): { live: string; diagnostics: string } {
    const obsProj = v1176.observationProjection ?? null;
    const tokenUnit = tBi('tokens', '词元');
    const compression = calculateCompressionStats(usage);
    const last = usage.lastModelUsage;
    const isPlanner = usage.tokenUsageSource === 'planner';
    const modelLabel = localizePickerEffortLabel(resolveModelId(usage.model) || usage.model, usage.modelDisplayName, getLanguage());
    const activeRoute = resolveActiveOrchestratorRoute(usage);
    const routePillHtml = activeRoute
        ? `<div class="orch-route-pill" data-cross-pool="${activeRoute.isCrossPool ? 'true' : 'false'}"${richTipAttrs({
            key: 'overview:orch-route',
            title: tBi('Orchestrator Route', '编排路由'),
            body: activeRoute.isCrossPool
                ? tBi(
                    `${activeRoute.plannerLabel} plans the task and delegates execution to ${activeRoute.executorLabel}. Cross-pool means the two roles draw from different shared quota pools.`,
                    `由 ${activeRoute.plannerLabel} 负责规划任务，并交由 ${activeRoute.executorLabel} 执行；「跨配额池」表示两个角色消耗不同共享配额池的配额。`,
                )
                : tBi(
                    `${activeRoute.plannerLabel} plans the task and delegates execution to ${activeRoute.executorLabel}.`,
                    `由 ${activeRoute.plannerLabel} 负责规划任务，并交由 ${activeRoute.executorLabel} 执行。`,
                ),
            meta: tBi('Configure Planner / Executor roles in Antigravity Orchestrator Settings.', '可在 Antigravity 编排设置中调整规划与执行模型。'),
            focusable: true,
        })}>
            <span class="orch-route-label">${tBiHtml('Orchestrator', '编排模型')}</span>
            <span class="orch-route-pair">${esc(activeRoute.plannerLabel)} <span class="orch-route-arrow" aria-hidden="true">→</span> ${esc(activeRoute.executorLabel)}</span>
            ${activeRoute.isCrossPool ? `<span class="orch-route-badge">${tBiHtml('Cross-pool', '跨配额池')}</span>` : ''}
        </div>`
        : '';
    const precisionTipAttrs = richTipAttrs({
        key: 'overview:precision-badge',
        title: usage.isEstimated ? tBi('Estimated Context Reading', '估算上下文读数') : tBi('Measured Context Reading', '实测上下文读数'),
        body: usage.isEstimated
            ? tBi(
                'Inferred from observed trajectory steps or checkpoint delta because a newer model usage snapshot has not arrived yet.',
                '当前基于已观测步骤或检查点增量推算，待下一次模型调用完成后将校准为实测值。',
            )
            : tBi(
                'Directly measured from the latest model usage telemetry reported by Antigravity.',
                '直接来自 Antigravity 最近一次模型调用上报的真实 Token 计量。',
            ),
        focusable: true,
    });
    const precisionHtml = obsProj?.isIncomplete || obsProj?.isZeroStepFresh || reading.used === null ? '' : `<span class="overview-precision-pill"${precisionTipAttrs}>${usage.isEstimated ? tBiHtml('Estimated', '估算') : tBiHtml('Measured', '实测')}</span>`;
    const compactionCheckpoints = v1176.compactionCheckpoints ?? [];
    const effectiveCompactionCount = compactionCheckpoints.length > 0
        ? compactionCheckpoints.length
        : (!obsProj?.isZeroStepFresh && usage.compressionDetected ? 1 : 0);
    const compactionTip = buildCompactionHistoryTipDetails(
        compactionCheckpoints,
        effectiveCompactionCount,
        compression,
    );
    const compactionPillHtml = effectiveCompactionCount >= 1
        ? `<span class="overview-precision-pill overview-compaction-pill" data-compaction-count="${effectiveCompactionCount}"${richTipAttrs({
            key: 'overview:compaction-count',
            title: compactionTip.title,
            body: compactionTip.body,
            ...(compactionTip.meta ? { meta: compactionTip.meta } : {}),
            focusable: true,
        })}>${compactionCheckpoints.length ? tBiHtml(`Compactions: ${effectiveCompactionCount}`, `已压缩 ${effectiveCompactionCount} 次`) : tBiHtml('Compactions: 1+', '至少已压缩 1 次')}</span>`
        : '';
    const over = obsProj ? obsProj.isOverflow : (reading.percent ?? 0) > 100;
    const warnings = [
        ...(usage.hasGaps ? [tBiHtml('Data may be incomplete (some step batches failed to load)', '数据可能不完整（部分步骤批次加载失败）')] : []),
        ...(over ? [tBiHtml('Above the context limit', '已超过上下文上限')] : []),
        ...(obsProj?.compactionWarningActive ? [tBiHtml('Near or above the auto-summary guide', '接近或已超过自动整理参考线')
            + (obsProj.compactionPct === null ? '' : ` · ${number(obsProj.compactionPct, 1)}%`)] : []),
        ...(usage.imageGenerationIncomplete
            ? [tBiHtml('Image workflow data is incomplete', '图片工作流数据不完整')] : []),
    ];
    const diagnostics = [
        metric(tBiHtml('Model Output', '模型输出'), esc(number(usage.totalOutputTokens)), {
            key: 'overview:diag:output',
            title: tBi('Model Output', '模型输出'),
            body: tBi('Cumulative generated tokens.', '本会话累计输出 Token。'),
        }),
        metric(tBiHtml('Tool Results', '工具结果'), esc(number(usage.totalToolCallOutputTokens)), {
            key: 'overview:diag:tools',
            title: tBi('Tool Results', '工具结果'),
            body: tBi('Cumulative tool return tokens.', '工具累计返回 Token。'),
        }),
        metric(tBiHtml('Steps', '步骤数'), esc(number(usage.stepCount)), {
            key: 'overview:diag:steps',
            title: tBi('Steps', '步骤数'),
            body: tBi('Recorded conversation steps.', '会话记录总步骤数。'),
        }),
        metric(tBiHtml('Compactions', '压缩次数'), esc(number(effectiveCompactionCount)), {
            key: 'overview:diag:compactions',
            title: compactionTip.title,
            body: compactionTip.body,
            ...(compactionTip.meta ? { meta: compactionTip.meta } : {}),
        }),
    ];
    if (usage.compressionDetected) {
        const label = compression?.source === 'checkpoint'
            ? tBiHtml('Checkpoint Input Drop', '检查点输入压缩量')
            : tBiHtml('Context Drop', '上下文压缩量');
        diagnostics.push(metric(label, esc(compression ? `${number(compression.dropTokens)} ${tokenUnit} · ${number(compression.dropPercent, 1)}%` : '—'), {
            key: 'overview:diag:drop',
            title: tBi('Compaction Drop', '压缩释放量'),
            body: tBi('Tokens reclaimed by auto-compaction.', '自动压缩释放的 Token 量。'),
        }));
        if (usableCount(usage.previousContextUsed)) {
            diagnostics.push(metric(tBiHtml('Before', '压缩前'), esc(number(usage.previousContextUsed)), {
                key: 'overview:diag:before',
                title: tBi('Before Compaction', '压缩前'),
                body: tBi('Context size before compaction.', '压缩前上下文占用。'),
            }));
            diagnostics.push(metric(tBiHtml('After', '压缩后'), esc(number(reading.used)), {
                key: 'overview:diag:after',
                title: tBi('After Compaction', '压缩后'),
                body: tBi('Context size after compaction.', '压缩后上下文占用。'),
            }));
        }
    }
    if (usage.estimatedDeltaSinceCheckpoint > 0) {
        const source = isPlanner
            ? tBiHtml('since last model call', '自上次模型调用')
            : tBiHtml('since last checkpoint', '自上次检查点');
        diagnostics.push(metric(tBiHtml('Est. delta', '估算增量'), `+${esc(number(usage.estimatedDeltaSinceCheckpoint))} · ${source}`, {
            key: 'overview:diag:delta',
            title: tBi('Est. Delta', '估算增量'),
            body: tBi('Estimated tokens since last measured call.', '上次实测后的新增估算增量。'),
        }));
    }
    if (usage.imageGenStepCount > 0) {
        const models = usage.imageGenerationModels?.map(normalizeModelDisplayName).join(' · ');
        diagnostics.push(metric(tBiHtml('Image Gen', '图片生成'), esc(number(usage.imageGenStepCount)), {
            key: 'overview:diag:img-count',
            title: tBi('Image Gen', '图片生成'),
            body: tBi('Image generation steps.', '图片生成步骤数。'),
        }));
        if (models) {
            diagnostics.push(metric(tBiHtml('Image model', '图片模型'), esc(models), {
                key: 'overview:diag:img-model',
                title: tBi('Image Model', '图片模型'),
                body: tBi('Image generation model used.', '调用的图片生成模型。'),
            }));
        }
        if (usage.imageGenerationIncomplete) {
            diagnostics.push(metric(tBiHtml('Image status', '图片状态'), tBiHtml('Image workflow data is incomplete', '图片工作流数据不完整'), {
                key: 'overview:diag:img-status',
                title: tBi('Image Status', '图片状态'),
                body: tBi('Partial image workflow metadata was reported.', '部分图片工作流元数据不完整。'),
            }));
        }
    }
    const checkpointId = !isPlanner && isShowModelShortId() && usage.checkpointModel
        ? ` · ${usage.checkpointModel.replace(/^MODEL_PLACEHOLDER_/, '')}` : '';

    const live = `<div class="ov-session-meta">
        ${v1176.subjectBadgeHtml || ''}
        ${esc(modelLabel)} ${precisionHtml} ${compactionPillHtml} ${v1176.cacheTtlHtml || ''}
    </div>
    ${routePillHtml}
    ${v1176.turnCacheHtml || ''}
    ${v1176.handoffV2Html || ''}
    ${warnings.length ? `<ul class="overview-notices">${warnings.map(warning => `<li>${warning}</li>`).join('')}</ul>` : ''}`;
    const diagnosticsHtml = `<details id="overview-session-diagnostics" class="overview-details" data-state-key="overview-diagnostics:${esc(v1176.diagnosticsHandle ?? '')}">
            <summary data-overview-focus="diagnostics"><span>${tBiHtml('Session diagnostics', '会话诊断')}</span></summary>
            <dl class="overview-metrics">${diagnostics.join('')}</dl>
            ${last ? `<h3>${isPlanner ? tBiHtml('Latest Model Usage', '最近模型用量') : tBiHtml('Last Checkpoint', '最近检查点')}${esc(checkpointId)}</h3>
                <dl class="overview-metrics">
                    ${metric(tBiHtml('Input', '输入'), esc(number(last.inputTokens)), {
            key: 'overview:diag:last-input',
            title: tBi('Uncached Input Tokens', '新增未缓存输入'),
            body: tBi('Fresh input tokens not served from prompt cache in the latest call.', '最近一次调用中未命中缓存、需完整计算的新增输入 Token。'),
        })}
                    ${metric(tBiHtml('Output', '输出'), esc(number(last.outputTokens)), {
            key: 'overview:diag:last-output',
            title: tBi('Model Output Tokens', '模型输出'),
            body: tBi('Total output tokens (including Thinking tokens) emitted by the latest call.', '最近一次调用模型生成的总输出 Token（含思考过程）。'),
        })}
                    ${metric(tBiHtml('Cache', '缓存'), esc(number(last.cacheReadTokens)), {
            key: 'overview:diag:last-cache',
            title: tBi('Cache Read Tokens', '热缓存读取'),
            body: tBi('Prompt tokens served directly from server-side prompt cache (additive with Input).', '直接从服务端热缓存复用的提示词 Token（与新增输入为相加关系）。'),
        })}
                    ${metric(tBiHtml('Cache creation', '缓存创建'), esc(number(last.cacheCreationTokens ?? 0)), {
            key: 'overview:diag:last-cache-create',
            title: tBi('Cache Creation Tokens', '缓存写入'),
            body: tBi('Prompt tokens written into server-side cache for subsequent turns.', '本次新写入服务端缓存、供后续对话复用的提示词 Token。'),
        })}
                </dl>` : ''}
        </details>`;
    return { live, diagnostics: diagnosticsHtml };
}

function action(tab: 'models' | 'gm' | 'gmdata' | 'settings', labelHtml: string, anchor?: string): string {
    return `<button type="button" class="overview-action" data-overview-target="${tab}" data-overview-focus="${esc(anchor || tab)}"${anchor ? ` data-overview-anchor="${esc(anchor)}"` : ''}><span>${labelHtml}</span> ${arrow}</button>`;
}

export interface QuotaCardRenderOptions {
    quotaWindowMode?: QuotaWindowMode;
    quotaDirectionMode?: QuotaDirectionMode;
    quotaRunways?: Record<string, QuotaRunwayEstimate>;
    activeRoute?: ReturnType<typeof resolveActiveOrchestratorRoute>;
    isCustomModelActive?: boolean;
    quotaCapSummary?: QuotaCapUiSummary | null;
    quotaCapEstimator?: QuotaCapEstimator | QuotaCapPersistedState | null;
    displayCurrency?: CurrencyInput;
    privacyMasked?: boolean;
    account?: string | null;
    viewportWidthPx?: number | null;
    agyUsageCliStatus?: Partial<AgyUsageCliUiStatus> | null;
    externalProviders?: MultiProviderSnapshot | null;
    now?: number;
}

export function buildQuotaCard(
    groups: readonly ModelQuotaGroup[],
    options: QuotaCardRenderOptions = {},
): string {
    const now = options.now ?? Date.now();
    const quotaWindowMode: QuotaWindowMode = options.quotaWindowMode === '7d' || options.quotaWindowMode === 'tightest'
        ? options.quotaWindowMode
        : '5h';
    const quotaDirectionMode: QuotaDirectionMode = options.quotaDirectionMode === 'used' ? 'used' : 'remaining';
    const isCustomModelActive = Boolean(options.isCustomModelActive);
    const activeRoute = options.activeRoute ?? null;
    const runways = options.quotaRunways;

    const resolvedCapSummary: QuotaCapUiSummary | null = options.quotaCapSummary !== undefined
        ? options.quotaCapSummary
        : (options.quotaCapEstimator !== undefined && options.quotaCapEstimator !== null
            ? buildQuotaCapUiSummary(options.quotaCapEstimator, {
                account: options.account,
                quotaGroups: groups,
                displayCurrency: options.displayCurrency,
                quotaWindowMode,
                quotaDirectionMode,
                privacyMask: options.privacyMasked,
                isCustomModelActive,
                viewportWidthPx: options.viewportWidthPx,
                agyUsageCliStatus: options.agyUsageCliStatus,
            })
            : null);
    const isNarrow360 = Boolean(
        resolvedCapSummary?.isNarrow360
        || (typeof options.viewportWidthPx === 'number' && options.viewportWidthPx > 0 && options.viewportWidthPx <= 360),
    );

    const quotaTitlePlain = quotaDirectionMode === 'used' ? t('quota.directionUsed') : t('quota.directionRemaining');
    const quotaTitleHtml = quotaDirectionMode === 'used' ? tBiHtml('Quota used', '已用配额') : tBiHtml('Quota left', '剩余配额');
    const iconLowerQuota = '<svg class="ov-qctrl-icon" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" focusable="false"><path d="M8 2.5v7.5m0 0-2.8-2.8M8 10l2.8-2.8M3 13h10" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    const iconRemaining = '<svg class="ov-qctrl-icon" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" focusable="false"><rect x="1.8" y="4" width="10.4" height="8" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M12.5 6.5h1.5v3h-1.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/><rect x="3.5" y="5.7" width="4.8" height="4.6" rx="0.6" fill="currentColor"/></svg>';
    const iconUsed = '<svg class="ov-qctrl-icon" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" focusable="false"><circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M8 2.5A5.5 5.5 0 0 1 13.5 8H8Z" fill="currentColor"/></svg>';
    const quotaControlsHtml = `<div class="ov-quota-controls is-inline" data-quota-window-mode="${quotaWindowMode}" data-quota-direction-mode="${quotaDirectionMode}">${ovSegSwitch('quotaWindowMode', quotaWindowMode, tBi('Quota window', '配额窗口'), [
        { val: '5h', labelHtml: '5h', ariaLabel: t('quota.window5h'), tip: richTipAttrs({ key: 'ov:qwin:5h', title: t('quota.window5h'), body: tBi('Show 5-hour rolling quota window.', '显示 5 小时滚动配额窗口。') }) },
        { val: '7d', labelHtml: '7d', ariaLabel: t('quota.window7d'), tip: richTipAttrs({ key: 'ov:qwin:7d', title: t('quota.window7d'), body: tBi('Show weekly (7-day) quota window.', '显示每周（7 天）配额窗口。') }) },
        { val: 'tightest', labelHtml: iconLowerQuota, ariaLabel: t('quota.windowTightest'), tip: richTipAttrs({ key: 'ov:qwin:tightest', title: t('quota.windowTightest'), body: tBi('Automatically highlight whichever window has lower remaining quota.', '自动优先显示剩余更低的配额窗口。') }) },
    ], 'is-compact-icons')}${ovSegSwitch('quotaDirectionMode', quotaDirectionMode, tBi('Quota display mode', '配额显示方向'), [
        { val: 'remaining', labelHtml: iconRemaining, ariaLabel: t('quota.directionRemaining'), tip: richTipAttrs({ key: 'ov:qdir:remaining', title: t('quota.directionRemaining'), body: tBi('Show remaining quota percentage.', '按剩余配额百分比显示。') }) },
        { val: 'used', labelHtml: iconUsed, ariaLabel: t('quota.directionUsed'), tip: richTipAttrs({ key: 'ov:qdir:used', title: t('quota.directionUsed'), body: tBi('Show used quota percentage.', '按已用配额百分比显示。') }) },
    ], 'is-compact-icons')}</div>`;

    const ext = options.externalProviders ?? null;
    const isExtVisible = (agg: MultiProviderSnapshot['codex'] | undefined): boolean =>
        Boolean(agg && agg.enabled && (agg.available || agg.activeSession || agg.quota || agg.todayTotals.calls > 0));
    const hasMultiAiQuota = !isCustomModelActive && (isExtVisible(ext?.codex) || isExtVisible(ext?.claudeCode));

    if (hasMultiAiQuota) {
        const isUsedDir = quotaDirectionMode === 'used';
        const fmtWinPct = (remPct: number | null | undefined): string => {
            if (typeof remPct !== 'number' || !Number.isFinite(remPct)) { return '—'; }
            const v = isUsedDir ? Math.max(0, Math.min(100, 100 - remPct)) : Math.max(0, Math.min(100, remPct));
            return `${Math.round(v)}%`;
        };
        const barFill = (remPct: number | null | undefined): number => {
            if (typeof remPct !== 'number' || !Number.isFinite(remPct)) { return 0; }
            const v = isUsedDir ? 100 - remPct : remPct;
            return Math.max(0, Math.min(100, v));
        };
        const toneCls = (remPct: number | null | undefined): string => {
            if (typeof remPct !== 'number' || !Number.isFinite(remPct)) { return ''; }
            if (remPct <= 10) { return ' is-danger'; }
            if (remPct <= 20) { return ' is-warn'; }
            return '';
        };
        const fmtResetShort = (ms: number | null | undefined): string => {
            if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= now) { return ''; }
            return formatResetCountdownFromMs(ms - now);
        };

        interface CompactQuotaEntry {
            id: string;
            brand: 'gemini' | 'claude' | 'codex';
            label: string;
            q5Rem: number | null;
            q5Reset: string;
            q7Rem: number | null;
            q7Reset: string;
            capHint?: string;
        }
        const entries: CompactQuotaEntry[] = [];

        const pushAgyCompact = (pool: 'gemini' | 'premium', id: string, brand: 'gemini' | 'claude', label: string) => {
            const raw = groups.find(g => g.pool === pool);
            if (!raw) { return; }
            const g = quotaGroupAt(raw, now);
            const f5 = g.fiveHourQuota?.remainingFraction ?? g.minimum;
            const f7 = g.weeklyQuota?.remainingFraction ?? null;
            const r5 = g.fiveHourQuota?.resetAt ?? parsePositivePoolResetMs(g.fiveHourQuota?.resetTime ?? g.resetTime);
            const r7 = g.weeklyQuota?.resetAt ?? parsePositivePoolResetMs(g.weeklyQuota?.resetTime);
            const poolCap = resolvedCapSummary?.pools[(g.pool || g.key).toLowerCase()];
            const capBits: string[] = [];
            if (poolCap?.fiveHour?.valueText && !g.expired5h) { capBits.push(poolCap.fiveHour.valueText.split('/')[0].trim()); }
            if (poolCap?.weekly?.valueText && !g.expired7d) { capBits.push(poolCap.weekly.valueText.split('/')[0].trim()); }
            entries.push({
                id,
                brand,
                label,
                q5Rem: typeof f5 === 'number' && Number.isFinite(f5) ? f5 * 100 : null,
                q5Reset: fmtResetShort(r5),
                q7Rem: typeof f7 === 'number' && Number.isFinite(f7) ? f7 * 100 : null,
                q7Reset: fmtResetShort(r7),
                capHint: capBits.length > 0 ? capBits.join(' / ') : undefined,
            });
        };

        pushAgyCompact('gemini', 'gemini', 'gemini', 'Gemini');
        pushAgyCompact('premium', 'claude-agy', 'claude', 'Claude (AGY)');

        const pushExtCompact = (agg: MultiProviderSnapshot['codex'] | undefined, id: string, brand: 'codex' | 'claude', label: string) => {
            if (!isExtVisible(agg)) { return; }
            const q5 = agg!.quota?.fiveHour;
            const q7 = agg!.quota?.weekly;
            entries.push({
                id,
                brand,
                label,
                q5Rem: typeof q5?.remainingPercent === 'number' && Number.isFinite(q5.remainingPercent) ? q5.remainingPercent : null,
                q5Reset: fmtResetShort(q5?.resetAtMs),
                q7Rem: typeof q7?.remainingPercent === 'number' && Number.isFinite(q7.remainingPercent) ? q7.remainingPercent : null,
                q7Reset: fmtResetShort(q7?.resetAtMs),
            });
        };

        pushExtCompact(ext?.codex, 'codex', 'codex', 'Codex');
        pushExtCompact(ext?.claudeCode, 'claude-code', 'claude', 'Claude Code');

        const compactRowsHtml = entries.map((e) => {
            const p5 = fmtWinPct(e.q5Rem);
            const p7 = fmtWinPct(e.q7Rem);
            const w5 = barFill(e.q5Rem);
            const w7 = barFill(e.q7Rem);
            const t5 = toneCls(e.q5Rem);
            const t7 = toneCls(e.q7Rem);
            return `<li class="overview-quota-row ov-qcompact-row" data-pool-key="${esc(e.id)}" data-quota-win-tag="${quotaWindowMode}" data-quota-dir-tag="${quotaDirectionMode}">
                <div class="ov-qcompact-head">
                    <span class="ov-qcompact-name"><span class="ov-qcompact-icon">${OVERVIEW_PROVIDER_SVGS[e.brand]}</span><strong>${esc(e.label)}</strong></span>
                    ${e.capHint ? `<span class="ov-qcompact-cap" data-shine-key="qc:${esc(e.id)}:cap">${esc(e.capHint)}</span>` : ''}
                </div>
                <div class="ov-qcompact-bars">
                    <div class="ov-qcompact-win">
                        <div class="ov-qcompact-win-meta"><span>5h${e.q5Reset ? ` · ${esc(e.q5Reset)}` : ''}</span><b class="${t5}" data-shine-key="qc:${esc(e.id)}:5h">${esc(p5)}</b></div>
                        <div class="ov-qcompact-track"><i class="is-5h${t5}" data-shine-bar="qc:${esc(e.id)}:5h-bar" style="width:${w5.toFixed(1)}%"></i></div>
                    </div>
                    <div class="ov-qcompact-win">
                        <div class="ov-qcompact-win-meta"><span>7d${e.q7Reset ? ` · ${esc(e.q7Reset)}` : ''}</span><b class="${t7}" data-shine-key="qc:${esc(e.id)}:7d">${esc(p7)}</b></div>
                        <div class="ov-qcompact-track"><i class="is-7d${t7}" data-shine-bar="qc:${esc(e.id)}:7d-bar" style="width:${w7.toFixed(1)}%"></i></div>
                    </div>
                </div>
            </li>`;
        }).join('');

        return `<section class="overview-quota is-multi-compact${isNarrow360 ? ' is-narrow-360' : ''}" aria-labelledby="overview-quota-heading">
                <div class="overview-quota-top">
                    <h3 id="overview-quota-heading" class="overview-section-heading"><span>${quotaTitleHtml}</span></h3>
                    <div class="ov-quota-top-right">${quotaControlsHtml}${action('models', tBiHtml('View', '查看'))}</div>
                </div>
                <ul class="overview-quotas ov-qcompact-list">${compactRowsHtml}</ul>
            </section>`;
    }

    const quotaRows = groups.map(raw => {
        const group = quotaGroupAt(raw, now);
        const poolKey = group.pool || group.key;
        const poolCap = resolvedCapSummary?.pools[poolKey.toLowerCase()];
        const proj = projectQuotaDisplay({
            windowMode: quotaWindowMode,
            directionMode: quotaDirectionMode,
            window5h: group.fiveHourQuota
                ? {
                    remainingFraction: group.fiveHourQuota.remainingFraction,
                    resetTimeMs: group.fiveHourQuota.resetTime ? Date.parse(group.fiveHourQuota.resetTime) : null,
                }
                : (!group.weeklyQuota && group.minimum !== null ? { remainingFraction: group.minimum, resetTimeMs: group.resetTime ? Date.parse(group.resetTime) : null } : null),
            window7d: group.weeklyQuota
                ? {
                    remainingFraction: group.weeklyQuota.remainingFraction,
                    resetTimeMs: group.weeklyQuota.resetTime ? Date.parse(group.weeklyQuota.resetTime) : null,
                }
                : null,
            nowMs: now,
        });
        const hasDualWindow = Boolean(group.fiveHourQuota || group.weeklyQuota);
        const short = group.fiveHourQuota?.remainingFraction;
        const week = group.weeklyQuota?.remainingFraction;
        const compare = short != null && short >= 0 && short <= 1 && week != null && week >= 0 && week <= 1;
        const selected = proj.isUnavailable ? null : proj.effectiveWindow === '7d' ? week : hasDualWindow ? short : group.minimum;
        const unknownQuota = selected == null;
        const fraction = unknownQuota ? null : quotaDirectionMode === 'used' ? 1 - selected : selected;
        const band = !hasDualWindow && group.minimum !== group.maximum && quotaDirectionMode === 'remaining'
            ? quotaPercentage(group) : formatQuotaLevelPercent(fraction === null ? null : fraction * 100, quotaDirectionMode === 'used');
        const modeTagHtml = hasDualWindow && !unknownQuota ? '' : `<span class="ov-quota-mode-tag">${tBiHtml(proj.metricLabelEn, proj.metricLabelZh)}</span>`;
        const partial = (group.missingQuota && group.minimum !== null) || (group.missingReset && group.resetTime);
        const poolRoleTag = activeRoute?.isCrossPool && group.pool
            ? (activeRoute.plannerPool === group.pool
                ? ` <span class="orch-route-badge"${richTipAttrs({
                    key: `overview:quota-role:${poolKey}`,
                    title: tBi('Planner Role Pool', '规划角色配额池'),
                    body: tBi('Your active Orchestrator Planner model draws quota from this shared pool.', '当前活跃会话的「规划（编排）」模型正在消耗该配额池的配额。'),
                    focusable: true,
                })}>${tBiHtml('Planner', '规划')}</span>`
                : activeRoute.executorPool === group.pool
                    ? ` <span class="orch-route-badge"${richTipAttrs({
                        key: `overview:quota-role:${poolKey}`,
                        title: tBi('Executor Role Pool', '执行角色配额池'),
                        body: tBi('Your active Orchestrator Executor model draws quota from this shared pool.', '当前活跃会话的「执行」模型正在消耗该配额池的配额。'),
                        focusable: true,
                    })}>${tBiHtml('Executor', '执行')}</span>`
                    : '')
            : '';
        const runwayEstimate = runways
            ? ((group.pool && runways[group.pool]) || runways[group.key])
            : undefined;
        const runwayHtml = isCustomModelActive || group.expired5h ? '' : formatRunwayBadgeHtml(runwayEstimate, 'overview');

        const singleCapHtml = !hasDualWindow && poolCap && poolCap.primaryWindow === proj.effectiveWindow
            ? `<div class="quota-cap-inline-row" data-quota-cap-window="${poolCap.primaryWindow}" data-quota-cap-provenance="${esc(poolCap.primary.projection.provenance)}"><span class="quota-cap-value">${esc(poolCap.primary.valueText)}</span>${poolCap.primary.baselineBadgeText ? `<span class="quota-cap-delta-badge is-${poolCap.primary.baselineTone}${isNarrow360 ? ' is-compact' : ''}" data-quota-cap-baseline="${esc(poolCap.primary.projection.comparison.status)}">${esc(isNarrow360 ? poolCap.primary.compactBaselineBadgeText : poolCap.primary.baselineBadgeText)}</span>` : ''}</div>`
            : '';
        const dualHtml = hasDualWindow
            ? `<div class="quota-dual-row">
                ${group.fiveHourQuota ? dualQuotaWindowHtml(group.label, poolKey, '5h', group.fiveHourQuota, now, quotaDirectionMode, compare && short < week, proj.effectiveWindow === '5h', group.expired5h ? undefined : poolCap?.fiveHour, poolCap, isNarrow360) : ''}
                ${group.weeklyQuota ? dualQuotaWindowHtml(group.label, poolKey, 'weekly', group.weeklyQuota, now, quotaDirectionMode, compare && week < short, proj.effectiveWindow === '7d', group.expired7d ? undefined : poolCap?.weekly, poolCap, isNarrow360) : ''}
            </div>`
            : `${fraction === null || selected == null
                ? '<div class="overview-meter is-unknown" aria-hidden="true"></div>'
                : meter(`${group.label} · ${quotaTitlePlain}`, fraction * 100, band, quotaMeterTone(selected * 100))}
            ${singleCapHtml}
            <p class="overview-meta">${quotaWindowMode === '7d' ? tBiHtml('Reset time unavailable', '暂无重置时间') : group.expired5h ? tBiHtml('Awaiting update', '等待读取') : quotaResetHtml(group, now)}${partial ? ` · ${tBiHtml('Partial data', '数据不完整')}` : ''}</p>`;

        const primaryCapTip = poolCap && proj.effectiveWindow
            ? buildQuotaCapTipDetails(proj.effectiveWindow === '7d' ? poolCap.weekly : poolCap.fiveHour, poolCap) : null;
        const basePoolBody = group.members.length ? tBi(
            `Shared quota pool grouping ${group.members.length === 1 ? '1 model' : `${group.members.length} models`} under one allowance (${unknownQuota ? 'remaining unavailable' : `${band} ${proj.directionLabelEn.toLowerCase()}`}).`,
            `共享配额池，共包含 ${group.members.length} 个模型，共用同一配额（${unknownQuota ? '暂无剩余数据' : `${proj.directionLabelZh} ${band}`}）。`,
        ) : tBi(
            'Shared quota pool reported by Antigravity.',
            '由 Antigravity 上报的共享配额池。',
        );
        const basePoolMeta = tBi(
            'Models in the same pool share the same rate-limit allowance and reset timer.',
            '同一配额池内的模型共享相同的可用配额与重置倒计时。',
        );
        const poolHeadingTip = richTipAttrs({
            key: `overview:quota-pool:${poolKey}`,
            title: group.label,
            body: primaryCapTip ? [basePoolBody, ...primaryCapTip.bodyLines].join('\n') : basePoolBody,
            meta: primaryCapTip ? `${basePoolMeta} · ${primaryCapTip.disclaimer}` : basePoolMeta,
            focusable: true,
        });
        return `<li class="overview-quota-row${isNarrow360 ? ' is-narrow-360' : ''}" data-pool-key="${esc(poolKey)}" data-quota-win-tag="${proj.effectiveWindow ?? 'unknown'}" data-quota-dir-tag="${quotaDirectionMode}">
            <div class="overview-quota-heading">
                <div${poolHeadingTip}><h3>${esc(group.label)}${poolRoleTag}</h3></div>
                <div class="overview-quota-reading">${modeTagHtml}${unknownQuota ? `<strong class="overview-quota-unknown">${tBiHtml('Unknown', '未知')}</strong>` : hasDualWindow ? '' : `<strong>${esc(band)}</strong>`}</div>
            </div>
            ${dualHtml}
            ${runwayHtml}
            ${group.members.length && !isNarrow360 ? `<details class="overview-model-families ov-quota-secondary" id="ov-pool-${esc(poolKey)}"><summary>${modelFamilyCountHtml(group.members.length)}</summary>${group.members.map(member => esc(member.label)).join(' · ')}</details>` : ''}
        </li>`;
    }).join('');

    const quotaBodyHtml = isCustomModelActive
        ? `${buildCustomModelBannerHtml('overview')}${quotaRows ? `<details id="overview-custom-model-pools" class="custom-model-pools-collapse" data-state-key="overview-custom-model-pools">
            <summary><span>${tBiHtml('Google Quota Pools (Paused for Custom Model)', 'Google 配额池（自定义模型已隔离）')}</span></summary>
            <ul class="overview-quotas">${quotaRows}</ul>
        </details>` : ''}`
        : (quotaRows
            ? `<ul class="overview-quotas">${quotaRows}</ul>`
            : `<p class="overview-empty">${tBiHtml('Waiting for quota data.', '等待配额数据。')}</p>`);

    return `<section class="overview-quota${isNarrow360 ? ' is-narrow-360' : ''}" aria-labelledby="overview-quota-heading">
                <div class="overview-quota-top">
                    <h3 id="overview-quota-heading" class="overview-section-heading"><span>${quotaTitleHtml}</span></h3>
                    <div class="ov-quota-top-right">${quotaControlsHtml}${action('models', tBiHtml('View', '查看'))}</div>
                </div>
                ${quotaBodyHtml}
            </section>`;
}

const OVERVIEW_PROVIDER_SVGS: Record<'gemini' | 'claude' | 'codex', string> = {
    gemini: '<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M12 0.8C13.1 6.7 17.3 10.9 23.2 12C17.3 13.1 13.1 17.3 12 23.2C10.9 17.3 6.7 13.1 0.8 12C6.7 10.9 10.9 6.7 12 0.8Z"/></svg>',
    claude: '<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M4.709 15.955l4.72-2.647.08-.23-.08-.128H9.2l-.79-.048-2.698-.073-2.339-.097-2.266-.122-.571-.121L0 11.784l.055-.352.48-.321.686.06 1.52.103 2.278.158 1.652.097 2.449.255h.389l.055-.157-.134-.098-.103-.097-2.358-1.596-2.552-1.688-1.336-.972-.724-.491-.364-.462-.158-1.008.656-.722.881.06.225.061.893.686 1.908 1.476 2.491 1.833.365.304.145-.103.019-.073-.164-.274-1.355-2.446-1.446-2.49-.644-1.032-.17-.619a2.97 2.97 0 01-.104-.729L6.283.134 6.696 0l.996.134.42.364.62 1.414 1.002 2.229 1.555 3.03.456.898.243.832.091.255h.158V9.01l.128-1.706.237-2.095.23-2.695.08-.76.376-.91.747-.492.584.28.48.685-.067.444-.286 1.851-.559 2.903-.364 1.942h.212l.243-.242.985-1.306 1.652-2.064.73-.82.85-.904.547-.431h1.033l.76 1.129-.34 1.166-1.064 1.347-.881 1.142-1.264 1.7-.79 1.36.073.11.188-.02 2.856-.606 1.543-.28 1.841-.315.833.388.091.395-.328.807-1.969.486-2.309.462-3.439.813-.042.03.049.061 1.549.146.662.036h1.622l3.02.225.79.522.474.638-.079.485-1.215.62-1.64-.389-3.829-.91-1.312-.329h-.182v.11l1.093 1.068 2.006 1.81 2.509 2.33.127.578-.322.455-.34-.049-2.205-1.657-.851-.747-1.926-1.62h-.128v.17l.444.649 2.345 3.521.122 1.08-.17.353-.608.213-.668-.122-1.374-1.925-1.415-2.167-1.143-1.943-.14.08-.674 7.254-.316.37-.729.28-.607-.461-.322-.747.322-1.476.389-1.924.315-1.53.286-1.9.17-.632-.012-.042-.14.018-1.434 1.967-2.18 2.945-1.726 1.845-.414.164-.717-.37.067-.662.401-.589 2.388-3.036 1.44-1.882.93-1.086-.006-.158h-.055L4.132 18.56l-1.13.146-.487-.456.061-.746.231-.243 1.908-1.312-.006.006z"/></svg>',
    codex: '<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M13.795 23.856q-1.188 0-2.256-.448a6.1 6.1 0 0 1-1.9-1.247 5.8 5.8 0 0 1-1.875.306 5.8 5.8 0 0 1-2.944-.777 6.1 6.1 0 0 1-2.184-2.12q-.807-1.34-.808-2.99 0-.682.19-1.482a6.3 6.3 0 0 1-1.472-2.002 5.76 5.76 0 0 1 .024-4.85q.546-1.177 1.52-2.024a5.5 5.5 0 0 1 2.303-1.2A5.55 5.55 0 0 1 5.485 2.62 6.06 6.06 0 0 1 7.575.925 5.85 5.85 0 0 1 10.21.313q1.187 0 2.255.447a6.1 6.1 0 0 1 1.9 1.248 5.8 5.8 0 0 1 1.875-.306q1.59 0 2.944.776a5.9 5.9 0 0 1 2.16 2.12q.832 1.34.832 2.99 0 .682-.19 1.483a6.2 6.2 0 0 1 1.472 2.024q.522 1.13.522 2.378 0 1.272-.546 2.449a6.1 6.1 0 0 1-1.543 2.048 5.45 5.45 0 0 1-2.28 1.177 5.4 5.4 0 0 1-1.115 2.402 5.8 5.8 0 0 1-2.066 1.695 5.85 5.85 0 0 1-2.635.612M7.93 20.913q1.188 0 2.066-.495l4.463-2.542a.52.52 0 0 0 .238-.448v-2.024L8.95 18.676a.97.97 0 0 1-1.044 0L3.419 16.11a.7.7 0 0 1-.024.165v.282q0 1.201.57 2.213.594.99 1.639 1.554 1.044.59 2.326.589m.238-3.838q.143.07.26.07a.46.46 0 0 0 .238-.07l1.781-1.012-5.722-3.296q-.522-.306-.522-.918v-5.11a4.27 4.27 0 0 0-1.9 1.602 4.13 4.13 0 0 0-.712 2.354q0 1.155.594 2.213.593 1.06 1.543 1.601zm5.627 5.227q1.258 0 2.279-.565a4.25 4.25 0 0 0 1.614-1.554q.594-.99.594-2.213v-5.085q0-.283-.237-.424l-1.805-1.036v6.568q0 .613-.522.919l-4.487 2.566q1.163.825 2.564.824m.902-8.617v-3.202l-2.683-1.507-2.707 1.507v3.202l2.707 1.507zm-6.933-7.51q0-.612.522-.918l4.488-2.567a4.34 4.34 0 0 0-2.564-.824q-1.26 0-2.28.565a4.25 4.25 0 0 0-1.614 1.554q-.57.99-.57 2.213v5.062q0 .283.237.447l1.781 1.036zm12.061 11.253a4.13 4.13 0 0 0 1.876-1.6 4.2 4.2 0 0 0 .712-2.355q0-1.154-.593-2.213-.594-1.06-1.544-1.6l-4.44-2.543q-.142-.095-.26-.071a.46.46 0 0 0-.238.07l-1.78.99 5.745 3.319q.26.141.38.377a.9.9 0 0 1 .142.518zm-4.772-11.96q.522-.33 1.045 0l4.51 2.614v-.424q0-1.13-.57-2.142a4.1 4.1 0 0 0-1.59-1.648q-1.02-.613-2.374-.613-1.187 0-2.066.495L9.545 6.292a.52.52 0 0 0-.238.448v2.025z"/></svg>',
};

function buildAllActiveProvidersOverviewHtml(opts: {
    groups: readonly ModelQuotaGroup[];
    activeUsage: ContextUsage | null;
    activeReading: { used: number | null; limit: number | null; percent: number | null } | null;
    telemetry?: OverviewExtras;
    now: number;
    quotaDirectionMode: QuotaDirectionMode;
    activeTelemetry?: OverviewTelemetrySnapshot | null;
    activeSessionCostUsd?: number;
    activeCascadeId?: string;
}): string {
    const {
        groups,
        activeUsage,
        activeReading,
        telemetry,
        now,
        quotaDirectionMode,
        activeTelemetry,
        activeSessionCostUsd,
        activeCascadeId,
    } = opts;
    const ext = telemetry?.externalProviders ?? null;
    const cacheSizes = telemetry?.providerCacheSizes ?? null;
    const poolCtxs = telemetry?.antigravityPoolContexts ?? null;
    const actState = telemetry?.agentActivityState ?? null;
    const isUsedDir = quotaDirectionMode === 'used';
    const currencyCfg = resolveCurrencyConfig(telemetry?.displayCurrency);

    const fmtPct = (remPct: number | null | undefined): string => {
        if (typeof remPct !== 'number' || !Number.isFinite(remPct)) { return '—'; }
        const v = isUsedDir ? Math.max(0, Math.min(100, 100 - remPct)) : Math.max(0, Math.min(100, remPct));
        return `${Math.round(v)}%`;
    };
    const quotaToneClass = (rem5h: number | null | undefined, rem7d: number | null | undefined): string => {
        const vals = [rem5h, rem7d].filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
        if (vals.length === 0) { return ''; }
        const m = Math.min(...vals);
        if (m <= 10) { return ' is-danger'; }
        if (m <= 20) { return ' is-warn'; }
        return '';
    };
    const ctxToneClass = (pct: number | null): string => {
        if (pct === null || !Number.isFinite(pct)) { return ''; }
        if (pct >= 95) { return ' is-danger'; }
        if (pct >= 80) { return ' is-warn'; }
        return '';
    };
    const fmtReset = (resetAtMs: number | null | undefined): string => {
        if (typeof resetAtMs !== 'number' || !Number.isFinite(resetAtMs) || resetAtMs <= now) { return ''; }
        return formatResetCountdownFromMs(resetAtMs - now);
    };

    interface ProviderCardSpec {
        id: string;
        brand: 'gemini' | 'claude' | 'codex';
        title: string;
        subtitle?: string;
        isRunning: boolean;
        unread: number;
        q5RemPct: number | null;
        q7RemPct: number | null;
        resetText: string;
        ctxUsed: number | null;
        ctxLimit: number | null;
        compactionCount: number | null;
        ttftSeconds: number | null;
        cacheHitPct: number | null;
        speedTokPerSec: number | null;
        sessionCostUsd: number | null;
        sessionTokens: number | null;
        todayCostUsd?: number | null;
        cacheBytes?: number | null;
    }

    const customPricing: Record<string, ModelPricing> = telemetry?.customPricing ?? {};
    const pricingMode: OrchestratorPricingMode | undefined = telemetry?.orchestratorPricingMode;

    const extractConversationSessionMetrics = (calls: readonly GMCallEntry[]) => {
        let speedTokPerSec: number | null = null;
        let outSum = 0;
        let secSum = 0;
        let sessionTokensSum = 0;
        let costSum = 0;
        let pricedCount = 0;

        for (let i = calls.length - 1; i >= 0; i--) {
            const c = calls[i];
            if (speedTokPerSec === null) {
                const sample = evaluateSpeedSample({
                    outputTokens: c.outputTokens,
                    streamingSeconds: c.streamingSeconds,
                    ttftSeconds: c.ttftSeconds,
                });
                if (sample.displaySpeed !== null && Number.isFinite(sample.displaySpeed) && sample.displaySpeed > 0) {
                    speedTokPerSec = sample.displaySpeed;
                }
            }
            if (c.streamingSeconds > 0 && c.outputTokens > 0) {
                outSum += c.outputTokens;
                secSum += c.streamingSeconds;
            }
            sessionTokensSum += Math.max(0, c.inputTokens || 0)
                + Math.max(0, c.outputTokens || 0)
                + Math.max(0, c.cacheReadTokens || 0)
                + Math.max(0, c.cacheCreationTokens || 0);
            const pricing = findPricingForDate(
                c.responseModel || c.model || c.modelDisplay,
                customPricing,
                c.createdAt,
                undefined,
                pricingMode,
            );
            if (pricing) {
                pricedCount++;
                const wTok = Math.max(0, c.cacheCreationTokens || 0);
                const c5m = wTok > 0 && /5m/i.test(c.creditType || '') ? wTok : undefined;
                const c1h = wTok > 0 && /1h/i.test(c.creditType || '') ? wTok : undefined;
                costSum += costFromTokensWithCacheWrite({
                    inputTokens: Math.max(0, c.inputTokens || 0),
                    outputTokens: Math.max(0, c.outputTokens || 0),
                    thinkingTokens: Math.max(0, c.thinkingTokens || 0),
                    cacheReadTokens: Math.max(0, c.cacheReadTokens || 0),
                    cacheCreationTokens: wTok,
                    cacheCreation5mTokens: c5m,
                    cacheCreation1hTokens: c1h,
                }, pricing);
            }
        }
        if (speedTokPerSec === null && secSum >= 0.3 && outSum >= 20) {
            speedTokPerSec = outSum / secSum;
        }
        return {
            speedTokPerSec,
            sessionTokens: sessionTokensSum > 0 ? sessionTokensSum : null,
            sessionCostUsd: pricedCount > 0 ? costSum : null,
        };
    };

    const cards: ProviderCardSpec[] = [];

    const geminiGroup = groups.find(g => g.pool === 'gemini');
    const claudeGroup = groups.find(g => g.pool === 'premium');
    const activeIsClaude = Boolean(activeUsage?.model && isClaudeFamilyModel(activeUsage.model));

    const findConvForCascade = (cascadeId: string | undefined): GMConversationData | undefined => {
        if (!cascadeId) { return undefined; }
        return telemetry?.gmConversations?.[cascadeId]
            ?? telemetry?.gmSummary?.conversations?.find(c => c.cascadeId === cascadeId);
    };
    const isCallInAgyPool = (call: GMCallEntry, targetPool: 'gemini' | 'premium'): boolean => {
        const callModel = call.responseModel || call.model || call.modelDisplay || '';
        if (!callModel) { return targetPool === 'gemini'; }
        const resolved = resolveModelId(callModel) || callModel;
        const pool = getQuotaPoolKey(resolved);
        const isPremium = pool === 'premium' || isClaudeFamilyModel(resolved) || /gpt-oss/i.test(resolved);
        return targetPool === 'premium' ? isPremium : !isPremium;
    };

    const extractAgyPoolStats = (
        ctx: PoolContextDisplay | null,
        fallbackActive: boolean,
        targetPool: 'gemini' | 'premium',
    ) => {
        const cid = ctx?.cascadeId ?? (fallbackActive ? activeUsage?.cascadeId : undefined);
        const conv = findConvForCascade(cid);
        const allCalls = conv?.calls ?? [];
        const calls = allCalls.filter(c => isCallInAgyPool(c, targetPool));
        const hasMixedPools = allCalls.length > 0 && calls.length < allCalls.length;
        let latestTtft: number | null = !hasMixedPools ? (ctx?.latestTtftSeconds ?? null) : null;
        if (latestTtft === null) {
            for (let i = calls.length - 1; i >= 0; i--) {
                const t = calls[i]?.ttftSeconds;
                if (typeof t === 'number' && Number.isFinite(t) && t > 0) {
                    latestTtft = t;
                    break;
                }
            }
        }
        let cachePct: number | null = !hasMixedPools ? (ctx?.cacheHitPct ?? null) : null;
        if (cachePct === null) {
            for (let i = calls.length - 1; i >= 0; i--) {
                const c = calls[i];
                const denom = (c?.inputTokens || 0) + (c?.cacheReadTokens || 0) + (c?.cacheCreationTokens || 0);
                if (denom > 0) {
                    cachePct = Math.max(0, Math.min(100, ((c.cacheReadTokens || 0) / denom) * 100));
                    break;
                }
            }
            if (cachePct === null && fallbackActive && !hasMixedPools && activeUsage?.lastModelUsage) {
                const lu = activeUsage.lastModelUsage;
                const luPool = lu.model && isClaudeFamilyModel(lu.model) ? 'premium' : 'gemini';
                if (luPool === targetPool) {
                    const denom = lu.inputTokens + lu.cacheReadTokens + (lu.cacheCreationTokens || 0);
                    if (denom > 0) {
                        cachePct = Math.max(0, Math.min(100, (lu.cacheReadTokens / denom) * 100));
                    }
                }
            }
        }
        let compacts: number | null = !hasMixedPools ? (ctx?.compactionCount ?? null) : null;
        if (compacts === null) {
            const callCpCount = calls.reduce((sum, c) => sum + (c.checkpointSummaries?.length ?? 0), 0);
            if (hasMixedPools) {
                compacts = callCpCount;
            } else {
                const cpCount = (fallbackActive ? telemetry?.contextBreakdown?.compactionCheckpoints?.length : undefined)
                    ?? (conv?.checkpointSummaries?.length || callCpCount);
                compacts = cpCount > 0 ? cpCount : (fallbackActive && activeUsage?.compressionDetected ? 1 : 0);
            }
        }
        const convMetrics = extractConversationSessionMetrics(calls);
        const matchesActive = Boolean(cid && cid === (activeCascadeId ?? activeUsage?.cascadeId));
        const activeModel = activeUsage?.lastModelUsage?.model || activeUsage?.model || '';
        const activePoolMatch = activeModel
            ? (isClaudeFamilyModel(activeModel) || getQuotaPoolKey(resolveModelId(activeModel) || activeModel) === 'premium' ? 'premium' : 'gemini') === targetPool
            : fallbackActive;
        const liveSpeed = matchesActive && !hasMixedPools && activePoolMatch
            ? (telemetry?.speedSample?.displaySpeed ?? activeTelemetry?.speedPrimary ?? null)
            : null;
        const speedTokPerSec = convMetrics.speedTokPerSec
            ?? (liveSpeed !== null && Number.isFinite(liveSpeed) && liveSpeed > 0 ? liveSpeed : null);
        const sessionCostUsd = convMetrics.sessionCostUsd
            ?? (matchesActive && !hasMixedPools && activePoolMatch && typeof activeSessionCostUsd === 'number' && Number.isFinite(activeSessionCostUsd) && activeSessionCostUsd >= 0
                ? activeSessionCostUsd
                : null);
        let sessionTokens = convMetrics.sessionTokens;
        if (sessionTokens === null && matchesActive && !hasMixedPools && activePoolMatch) {
            const promptTot = activeTelemetry?.primary.totalPromptTokens ?? 0;
            const outTot = activeUsage?.totalOutputTokens ?? 0;
            if (promptTot + outTot > 0) {
                sessionTokens = promptTot + outTot;
            }
        }
        return {
            compacts,
            ttftSeconds: latestTtft,
            cacheHitPct: cachePct,
            speedTokPerSec,
            sessionCostUsd,
            sessionTokens,
        };
    };

    const fallbackActivePoolCtx: PoolContextDisplay | null =
        activeReading && activeReading.used !== null && activeReading.limit !== null && activeReading.limit > 0
            ? {
                usedTokens: activeReading.used,
                limitTokens: activeReading.limit,
                usagePercent: activeReading.percent ?? (activeReading.used / activeReading.limit) * 100,
                modelDisplayName: activeUsage?.modelDisplayName,
                title: activeUsage?.title,
                cascadeId: activeUsage?.cascadeId,
            }
            : null;

    const geminiCtx = poolCtxs?.gemini ?? (!activeIsClaude ? fallbackActivePoolCtx : null);
    const agyClaudeCtx = poolCtxs?.claude ?? (activeIsClaude ? fallbackActivePoolCtx : null);

    const resolveGroupPct = (g: ModelQuotaGroup | undefined) => {
        if (!g) { return { q5: null as number | null, q7: null as number | null, reset: '' }; }
        const at = quotaGroupAt(g, now);
        const f5 = at.fiveHourQuota?.remainingFraction ?? at.minimum;
        const f7 = at.weeklyQuota?.remainingFraction ?? null;
        const r5 = at.fiveHourQuota?.resetAt ?? parsePositivePoolResetMs(at.fiveHourQuota?.resetTime ?? at.resetTime);
        const r7 = at.weeklyQuota?.resetAt ?? parsePositivePoolResetMs(at.weeklyQuota?.resetTime);
        return {
            q5: typeof f5 === 'number' && Number.isFinite(f5) ? f5 * 100 : null,
            q7: typeof f7 === 'number' && Number.isFinite(f7) ? f7 * 100 : null,
            reset: fmtReset(r5) || fmtReset(r7),
        };
    };

    // 1. Antigravity · Gemini
    const agyTodayCost = typeof telemetry?.todayCostUsd === 'number' && Number.isFinite(telemetry.todayCostUsd) && telemetry.todayCostUsd > 0
        ? telemetry.todayCostUsd
        : null;
    if (geminiGroup || geminiCtx) {
        const gq = resolveGroupPct(geminiGroup);
        const gs = extractAgyPoolStats(geminiCtx, !activeIsClaude, 'gemini');
        cards.push({
            id: 'antigravity-gemini',
            brand: 'gemini',
            title: 'Antigravity · Gemini',
            subtitle: geminiCtx?.modelDisplayName || 'Gemini Pool',
            isRunning: Boolean(actState?.['antigravity-gemini']?.isRunning),
            unread: actState?.['antigravity-gemini']?.unreadCompleted ?? 0,
            q5RemPct: gq.q5,
            q7RemPct: gq.q7,
            resetText: gq.reset,
            ctxUsed: geminiCtx?.usedTokens ?? null,
            ctxLimit: geminiCtx?.limitTokens ?? null,
            compactionCount: gs.compacts,
            ttftSeconds: gs.ttftSeconds,
            cacheHitPct: gs.cacheHitPct,
            speedTokPerSec: gs.speedTokPerSec,
            sessionCostUsd: gs.sessionCostUsd,
            sessionTokens: gs.sessionTokens,
            todayCostUsd: agyTodayCost,
            cacheBytes: cacheSizes?.antigravityBytes ?? null,
        });
    }

    // 2. Antigravity · Claude
    if (claudeGroup || agyClaudeCtx) {
        const cq = resolveGroupPct(claudeGroup);
        const cs = extractAgyPoolStats(agyClaudeCtx, activeIsClaude, 'premium');
        cards.push({
            id: 'antigravity-claude',
            brand: 'claude',
            title: 'Antigravity · Claude',
            subtitle: agyClaudeCtx?.modelDisplayName || 'Claude / GPT Pool',
            isRunning: Boolean(actState?.['antigravity-claude']?.isRunning),
            unread: actState?.['antigravity-claude']?.unreadCompleted ?? 0,
            q5RemPct: cq.q5,
            q7RemPct: cq.q7,
            resetText: cq.reset,
            ctxUsed: agyClaudeCtx?.usedTokens ?? null,
            ctxLimit: agyClaudeCtx?.limitTokens ?? null,
            compactionCount: cs.compacts,
            ttftSeconds: cs.ttftSeconds,
            cacheHitPct: cs.cacheHitPct,
            speedTokPerSec: cs.speedTokPerSec,
            sessionCostUsd: cs.sessionCostUsd,
            sessionTokens: cs.sessionTokens,
            cacheBytes: !geminiGroup && !geminiCtx ? (cacheSizes?.antigravityBytes ?? null) : null,
        });
    }

    // 3. Codex (ChatGPT) — before Claude Code, matching status bar order
    const pushExt = (
        agg: MultiProviderSnapshot['codex'] | undefined,
        id: 'codex' | 'claude-code',
        brand: 'codex' | 'claude',
        title: string,
        cacheBytes: number | null | undefined,
    ) => {
        if (!agg || !agg.enabled || (!agg.available && !agg.activeSession && !agg.quota && agg.todayTotals.calls === 0)) {
            return;
        }
        const q5: ProviderQuotaWindow | null | undefined = agg.quota?.fiveHour;
        const q7: ProviderQuotaWindow | null | undefined = agg.quota?.weekly;
        const sess = agg.activeSession;
        const activeConv = sess
            ? (agg.conversations.find(c => c.cascadeId === sess.sessionId) ?? agg.conversations[0])
            : undefined;
        const extMetrics = extractConversationSessionMetrics(activeConv?.calls ?? []);
        const fallbackSessTokens = sess
            ? (Math.max(0, sess.inputTokens || 0)
                + Math.max(0, sess.outputTokens || 0)
                + Math.max(0, sess.cacheReadTokens || 0)
                + Math.max(0, sess.cacheWriteTokens || 0))
            : 0;
        let extCachePct: number | null = sess?.cacheHitPct ?? null;
        if (extCachePct === null && sess) {
            const denom = id === 'codex'
                ? sess.inputTokens
                : sess.inputTokens + sess.cacheReadTokens + sess.cacheWriteTokens;
            if (denom > 0) {
                extCachePct = Math.max(0, Math.min(100, (sess.cacheReadTokens / denom) * 100));
            }
        }
        cards.push({
            id,
            brand,
            title,
            subtitle: sess?.modelDisplay || agg.quota?.planType || 'Ready',
            isRunning: Boolean(actState?.[id]?.isRunning ?? agg.isRunning),
            unread: actState?.[id]?.unreadCompleted ?? 0,
            q5RemPct: q5?.remainingPercent ?? null,
            q7RemPct: q7?.remainingPercent ?? null,
            resetText: fmtReset(q5?.resetAtMs) || fmtReset(q7?.resetAtMs),
            ctxUsed: sess?.usedTokens ?? null,
            ctxLimit: sess?.limitTokens ?? null,
            compactionCount: sess ? (sess.compactionCount ?? 0) : null,
            ttftSeconds: sess?.latestTtftSeconds ?? null,
            cacheHitPct: extCachePct,
            speedTokPerSec: extMetrics.speedTokPerSec,
            sessionCostUsd: agg.sessionCostUsd ?? extMetrics.sessionCostUsd,
            sessionTokens: extMetrics.sessionTokens ?? (fallbackSessTokens > 0 ? fallbackSessTokens : null),
            todayCostUsd: agg.todayTotals.estimatedCostUsd > 0 ? agg.todayTotals.estimatedCostUsd : null,
            cacheBytes: cacheBytes ?? null,
        });
    };

    pushExt(ext?.codex, 'codex', 'codex', 'Codex (ChatGPT)', cacheSizes?.codexBytes);
    pushExt(ext?.claudeCode, 'claude-code', 'claude', 'Claude Code', cacheSizes?.claudeCodeBytes);

    // While the first ~/.claude + ~/.codex scan is deferred, reserve their card slots with skeletons.
    const extSkeletonHtml = telemetry?.externalProvidersLoading && !ext
        ? [
            skeletonCard(4, tBi('Loading Codex…', '正在加载 Codex…')),
            skeletonCard(4, tBi('Loading Claude Code…', '正在加载 Claude Code…')),
        ].join('')
        : '';

    if (cards.length === 0 && !extSkeletonHtml) {
        return '';
    }

    const cardHtml = cards.map((c) => {
        const has5 = c.q5RemPct !== null;
        const has7 = c.q7RemPct !== null;
        const quotaPair = has5 && has7
            ? `${fmtPct(c.q5RemPct)} / ${fmtPct(c.q7RemPct)}`
            : has5 ? fmtPct(c.q5RemPct) : has7 ? `7d ${fmtPct(c.q7RemPct)}` : 'N/A';
        const qTone = quotaToneClass(c.q5RemPct, c.q7RemPct);
        const ctxPct = c.ctxUsed !== null && c.ctxLimit !== null && c.ctxLimit > 0
            ? (c.ctxUsed / c.ctxLimit) * 100
            : null;
        const cTone = ctxToneClass(ctxPct);
        const ctxFill = ctxPct !== null ? Math.max(0, Math.min(100, ctxPct)) : 0;
        const ctxText = c.ctxUsed !== null && c.ctxLimit !== null
            ? `${formatCompactTokens(c.ctxUsed)} / ${formatCompactTokens(c.ctxLimit)}`
            : 'No active chat';
        const compactsText = c.compactionCount !== null ? String(c.compactionCount) : '—';
        const ttftText = c.ttftSeconds !== null && Number.isFinite(c.ttftSeconds) && c.ttftSeconds > 0
            ? formatLatency(c.ttftSeconds)
            : '—';
        const cachePctText = c.cacheHitPct !== null && Number.isFinite(c.cacheHitPct)
            ? formatCachePercent(c.cacheHitPct / 100)
            : '—';
        const speedText = c.speedTokPerSec !== null && Number.isFinite(c.speedTokPerSec) && c.speedTokPerSec > 0
            ? formatSpeed(c.speedTokPerSec)
            : '—';
        const sessionCostText = c.sessionCostUsd !== null && Number.isFinite(c.sessionCostUsd) && c.sessionCostUsd >= 0
            ? formatCurrencyAmount(c.sessionCostUsd, currencyCfg, { mode: 'standard' })
            : '—';
        const sessionTokensText = c.sessionTokens !== null && Number.isFinite(c.sessionTokens) && c.sessionTokens > 0
            ? formatCompactTokens(c.sessionTokens)
            : '—';
        const stateBadge = c.isRunning
            ? `<span class="ov-prov-badge is-running">Running</span>`
            : (c.unread > 0
                ? `<span class="ov-prov-badge is-unread">Unread (${c.unread})</span>`
                : '');
        const metaItems: string[] = [];
        if (c.todayCostUsd && c.todayCostUsd > 0) {
            metaItems.push(`<span>Today <b data-shine-key="card:${esc(c.id)}:today">${esc(formatCurrencyAmount(c.todayCostUsd, currencyCfg, { mode: 'standard' }))}</b></span>`);
        }
        if (typeof c.cacheBytes === 'number' && c.cacheBytes > 0) {
            metaItems.push(`<span>Disk <b data-shine-key="card:${esc(c.id)}:cache">${esc(formatCacheSizeMb(c.cacheBytes, 'compact'))}</b></span>`);
        }
        if (metaItems.length === 0) {
            metaItems.push(`<span class="ov-prov-meta-muted">${c.id === 'antigravity-claude' ? 'Shared Antigravity cache' : '—'}</span>`);
        }
        return `<article class="ov-provider-card" data-overview-provider="${esc(c.id)}">
            <header class="ov-prov-head">
                <span class="ov-prov-icon${c.isRunning ? ' is-running' : ''}">${OVERVIEW_PROVIDER_SVGS[c.brand]}</span>
                <div class="ov-prov-titles">
                    <strong>${esc(c.title)}</strong>
                    <span class="ov-prov-sub">${esc(c.subtitle || '\u00A0')}</span>
                </div>
                ${stateBadge}
            </header>
            <div class="ov-prov-metrics">
                <div class="ov-prov-row">
                    <span class="ov-prov-label">5h / 7d Quota</span>
                    <span class="ov-prov-val${qTone}" data-shine-key="card:${esc(c.id)}:quota">${esc(quotaPair)}${c.resetText ? ` <small>${esc(c.resetText)}</small>` : ''}</span>
                </div>
                <div class="ov-prov-row">
                    <span class="ov-prov-label">Context</span>
                    <span class="ov-prov-val${cTone}" data-shine-key="card:${esc(c.id)}:ctx">${esc(ctxText)}${ctxPct !== null ? ` <small>(${Math.round(ctxPct)}%)</small>` : ''}</span>
                </div>
                <div class="ov-prov-bar${ctxPct === null ? ' is-idle' : ''}" aria-hidden="true"><span class="ov-prov-bar-fill${cTone}" data-shine-bar="card:${esc(c.id)}:bar" style="width:${ctxFill.toFixed(1)}%"></span></div>
                <div class="ov-prov-kpis">
                    <div class="ov-prov-kpi"><span>Compacts</span><b data-shine-key="card:${esc(c.id)}:compacts">${esc(compactsText)}</b></div>
                    <div class="ov-prov-kpi"><span>TTFT</span><b data-shine-key="card:${esc(c.id)}:ttft">${esc(ttftText)}</b></div>
                    <div class="ov-prov-kpi"><span>Cache</span><b data-shine-key="card:${esc(c.id)}:cachepct">${esc(cachePctText)}</b></div>
                    <div class="ov-prov-kpi"><span>Speed</span><b data-shine-key="card:${esc(c.id)}:speed">${esc(speedText)}</b></div>
                    <div class="ov-prov-kpi"><span>Session</span><b data-shine-key="card:${esc(c.id)}:cost">${esc(sessionCostText)}</b></div>
                    <div class="ov-prov-kpi"><span>Tokens</span><b data-shine-key="card:${esc(c.id)}:tokens">${esc(sessionTokensText)}</b></div>
                </div>
            </div>
            <footer class="ov-prov-meta">${metaItems.join('')}</footer>
        </article>`;
    }).join('');

    return `<section class="ov-all-providers" data-overview-all-providers aria-label="${esc(tBi('All active AI providers', '所有活跃 AI 提供商'))}">
        <div class="ov-all-providers-grid">${cardHtml}${extSkeletonHtml}</div>
    </section>`;
}

export function buildOverviewTabContent(
    usage: ContextUsage | null,
    configs: readonly ModelConfig[],
    userInfo: UserStatusInfo | null,
    billingDay = 0,
    status: MonitorStatus = { state: usage ? 'active' : configs.length || userInfo ? 'empty' : 'connecting' },
    now = Date.now(),
    telemetry?: OverviewExtras,
): string {
    const appOnboardingBannerHtml = buildAppOnboardingBannerHtml(telemetry);
    const providerQuickSetupHtml = buildProviderQuickSetupBannerHtml({
        externalProviders: telemetry?.externalProviders,
        externalProvidersLoading: telemetry?.externalProvidersLoading,
        claudeBridgeStatus: telemetry?.claudeBridgeStatus,
        surface: telemetry?.surface,
    });
    const staleBannerHtml = buildStaleBannerHtml(telemetry?.staleState, 'overview');
    const d9SelectionBannersHtml = buildD9SelectionBannersHtml(telemetry);
    const obsProjection = telemetry?.observation ? projectForOverview(telemetry.observation) : null;
    const hasStaleFallbackData = Boolean(telemetry?.staleState?.isStale && (configs.length > 0 || usage || userInfo));
    const connected = (status.state !== 'connecting' && status.state !== 'disconnected') || hasStaleFallbackData;
    const matchesObservation = !obsProjection || usage?.cascadeId === obsProjection.subjectCascadeId;
    const active = matchesObservation && (status.state === 'active' || hasStaleFallbackData) ? usage : null;
    const scopedContextBreakdown = matchesObservation && !obsProjection?.isZeroStepFresh ? telemetry?.contextBreakdown : null;
    const isCustomModelActive = Boolean(telemetry?.isCustomModelActive);
    const activeCascadeId = obsProjection ? obsProjection.subjectCascadeId ?? undefined : (telemetry?.activeCascadeId ?? active?.cascadeId);

    const activeReading = obsProjection
        ? { used: obsProjection.usedTokens, limit: obsProjection.denominatorTokens, percent: obsProjection.primaryPct }
        : active ? getContextReading(active) : null;
    const resolvedWatermarks = active
        ? (telemetry?.watermarks !== undefined
            ? telemetry.watermarks
            : (activeReading && activeReading.used !== null && activeReading.limit !== null
                ? computeContextWatermarks({
                    contextUsed: activeReading.used,
                    compactionLimit: telemetry?.observation?.compactionLimit ?? activeReading.limit,
                    physicalContextWindow: telemetry?.observation?.nativeLimit ?? scopedContextBreakdown?.nativeLimitTokens,
                    model: active.model,
                })
                : null))
        : null;

    const compact = telemetry?.observation ? telemetry.observation.compactionLimit : activeReading?.limit;
    const native = telemetry?.observation ? telemetry.observation.nativeLimit : scopedContextBreakdown?.nativeLimitTokens;
    const contextPctBasis = obsProjection?.actualBasis ?? (native && (!compact || telemetry?.contextPctBasis === 'native') ? 'native' : 'compaction');
    if (!obsProjection && activeReading && contextPctBasis === 'native' && native && native > 0) {
        activeReading.limit = native;
        activeReading.percent = activeReading.used === null ? null : activeReading.used / native * 100;
    }
    const breakdownHtml = connected ? buildContextBreakdownCard(scopedContextBreakdown, resolvedWatermarks, telemetry?.copyRegister) : '';

    const effectiveSessionCostUsd = obsProjection
        ? (obsProjection.isZeroStepFresh ? undefined : (obsProjection.sessionCostUsd ?? undefined))
        : activeCascadeId ? telemetry?.sessionCostUsd : undefined;

    const speedMetricMode: SpeedMetricMode = (obsProjection?.speedMode ?? telemetry?.speedMetricMode) === 'e2e' ? 'e2e' : 'decode';
    const quotaWindowMode: QuotaWindowMode = telemetry?.quotaWindowMode === '7d' || telemetry?.quotaWindowMode === 'tightest' ? telemetry.quotaWindowMode : '5h';
    const quotaDirectionMode: QuotaDirectionMode = telemetry?.quotaDirectionMode === 'used' ? 'used' : 'remaining';

    const telemetryData = !connected || (obsProjection && (!obsProjection.subjectCascadeId || obsProjection.isZeroStepFresh))
        ? null
        : telemetry?.activeOverviewTelemetry !== undefined ? telemetry.activeOverviewTelemetry : extractOverviewTelemetry(
            telemetry?.gmSummary,
            activeCascadeId,
            telemetry?.customPricing,
            telemetry?.orchestratorPricingMode,
        );
    const copyRegister: CopyRegister = telemetry?.copyRegister ?? getCopyRegister();
    const a11yPatternOverlay = Boolean(telemetry?.a11yPatternOverlay);
    const hasActiveSession = Boolean(active || (obsProjection && !obsProjection.isIncomplete));
    const healthEval = computeContextHealthScore({
        hasActiveSession,
        callCount: telemetryData?.primary.totalCalls ?? (active?.stepCount || 0),
        cacheHitPct:
            telemetryData?.primary.tokenCacheHitRate !== null && telemetryData?.primary.tokenCacheHitRate !== undefined
                ? telemetryData.primary.tokenCacheHitRate * 100
                : null,
    });

    let telemetryHtml = telemetryData
        ? telemetryStrip(telemetryData, effectiveSessionCostUsd, telemetry?.todayCostUsd, {
            speedSample: telemetry?.speedSample,
            observation: obsProjection,
            displayCurrency: telemetry?.displayCurrency,
            orchestratorPricingMode: telemetry?.orchestratorPricingMode,
            speedMetricMode,
            cacheTtl: telemetry?.cacheTtl,
            copyRegister,
            modelId: active?.model ?? null,
            healthScoreText: healthEval.displayText,
        })
        : '';
    if (!telemetryHtml && connected) {
        const standaloneCost = buildCostTelemetryCell(
            effectiveSessionCostUsd,
            telemetry?.todayCostUsd,
            telemetry?.displayCurrency,
            telemetry?.orchestratorPricingMode,
        );
        if (standaloneCost) {
            telemetryHtml = `<div class="overview-telemetry-strip is-cost-only" data-telemetry-scope="cost" role="group" aria-label="${esc(tBi('Session and today cost', '会话与今日费用'))}">${standaloneCost}</div>`;
        }
    }

    const activeCalls = connected ? resolveActiveConversationCalls(telemetry, activeCascadeId) : [];
    const splitOptions = {
        orchestratorConfig: active?.orchestratorConfig,
        orchestratorHistory: active?.orchestratorHistory,
        orchestratorSettings: telemetry?.orchestratorSettings,
        orchestratorPricingMode: telemetry?.orchestratorPricingMode,
    };
    const resolvedSplit = connected
        ? (telemetry?.orchestratorSplit !== undefined
            ? telemetry.orchestratorSplit
            : (activeCalls.length > 0
                ? computeOrchestratorSplit(activeCalls, splitOptions, telemetry?.customPricing || {})
                : null))
        : null;
    const orchestratorSplitHtml = buildOrchestratorSplitCardHtml(resolvedSplit, { compact: true });

    const resolvedTurnCache = connected
        ? (telemetry?.turnCacheInfo !== undefined
            ? telemetry.turnCacheInfo
            : (activeCalls.length > 0 ? analyzeUserTurnCacheStates(activeCalls, splitOptions) : null))
        : null;
    const turnCacheHtml = buildTurnCacheSummaryHtml(resolvedTurnCache);
    const cacheTtlHtml = !telemetryData ? buildCacheTtlBadgeHtml(telemetry?.cacheTtl, active?.model, copyRegister) : '';

    const resolvedSwarm = connected
        ? (telemetry?.swarmOverview ?? deriveSwarmOverviewFromTopology(
            telemetry?.swarmTopology,
            activeCascadeId,
            telemetry?.inspectedMemberId,
            telemetry?.lockedRootId,
            telemetry?.swarmGroupCost,
        ))
        : null;
    const swarmLiveStripHtml = buildSwarmLiveStripHtml(resolvedSwarm, {
        displayCurrency: telemetry?.displayCurrency,
        inspectedMemberId: telemetry?.inspectedMemberId,
        lockedRootId: telemetry?.lockedRootId,
        activeCascadeId,
        readableMemberIds: telemetry?.readableMemberIds,
    });

    const showBudgetWarning = Boolean(
        obsProjection?.compactionWarningActive
        || (activeReading?.percent !== null && activeReading?.percent !== undefined && activeReading.percent >= 65)
        || active?.compressionDetected,
    );
    const handoffV2Html = connected && (active || telemetry?.handoffPreview)
        ? buildHandoffV2SectionHtml(
            telemetry?.handoffPreview,
            activeCascadeId,
            obsProjection?.dataRevision ?? 0,
            showBudgetWarning,
        )
        : '';
    const recoveryBriefHtml = connected ? buildCompactionRecoveryBriefHtml(telemetry?.recoveryBrief) : '';
    const isInspectingWorker = Boolean(
        (telemetry?.inspectedMemberId && obsProjection?.subjectKind !== 'main' && !resolvedSwarm?.members.find(m => m.cascadeId === telemetry.inspectedMemberId)?.isCoordinator)
        || obsProjection?.subjectKind === 'worker'
        || obsProjection?.subjectKind === 'subagent',
    );
    const subjectBadgeHtml = isInspectingWorker
        ? `<span class="swarm-role-badge is-worker" data-subject-badge="worker">${tHtml('swarm.inspectedWorker')}</span>`
        : (telemetry?.lockedRootId || resolvedSwarm || obsProjection?.subjectKind === 'main'
            ? `<span class="swarm-role-badge is-root" data-subject-badge="root">${copyRegister === 'technical' ? tHtml('swarm.rootLabel') : tBiHtml('Main', '主会话')}</span>`
            : '');

    const groups = connected ? selectMonitorQuotaGroups(configs, active?.model, telemetry?.quotaSummary) : [];
    const resolvedLowQuota = connected
        ? (telemetry?.lowQuotaWarning !== undefined
            ? (isCustomModelActive ? null : telemetry.lowQuotaWarning)
            : evaluateLowQuotaWarning(groups, telemetry?.quotaNotificationThreshold, isCustomModelActive, now))
        : null;
    const lowQuotaBannerHtml = buildLowQuotaWarningBannerHtml(resolvedLowQuota, now);
    const activeRoute = active ? resolveActiveOrchestratorRoute(active) : null;
    const credits = aiCreditTotal(userInfo?.availableCredits || []);
    const expiryHtml = creditExpiryHtml(getDaysUntilBillingDay(billingDay, new Date(now)));
    const plan = userInfo ? [...new Set([userInfo.planName, userInfo.userTierName].filter(Boolean))].join(' · ') : '';
    const quotaCardHtml = connected
        ? buildQuotaCard(groups, {
            quotaWindowMode,
            quotaDirectionMode,
            quotaRunways: telemetry?.quotaRunways,
            activeRoute,
            isCustomModelActive,
            quotaCapSummary: telemetry?.quotaCapSummary,
            quotaCapEstimator: telemetry?.quotaCapEstimator,
            displayCurrency: telemetry?.displayCurrency,
            privacyMasked: telemetry?.privacyMasked,
            account: telemetry?.account ?? userInfo?.email,
            viewportWidthPx: telemetry?.viewportWidthPx,
            agyUsageCliStatus: telemetry?.agyUsageCliStatus,
            externalProviders: telemetry?.externalProviders,
            now,
        })
        : '';

    const emptyContextHtml = telemetry?.inspectedMemberId ? tHtml('swarm.readUnavailable') : status.state === 'idle'
        ? 'No context measurement for this conversation yet.'
        : 'Open an Antigravity conversation to see its context usage.';

    const glossaryHtml = connected ? buildOverviewGlossaryHtml() : '';
    const aiCreditsTipAttrs = richTipAttrs({
        key: 'overview:ai-credits',
        title: 'Account AI Credits',
        body: credits === null
            ? 'Not reported by local service.'
            : `Available: ${number(credits)}`,
        focusable: true,
    });

    const activity = connected && telemetry?.requests
        ? buildOverviewActivity(telemetry.requests, now, telemetry.displayCurrency, telemetry.historyNotice)
        : '';
    const directory = 'data-overview-drill="directory" data-navigate-tab="sessions"';
    const urgent = (activeReading?.percent ?? 0) >= 85;
    const contextLink = active || obsProjection?.subjectCascadeId
        ? `<button type="button" class="ova-link" data-navigate-tab="context"${urgent ? ' data-action="locateLargestContextItem"' : ''}>${tRegHtml(urgent ? 'ctx.cta.largest' : 'ctx.cta.inspect', undefined, copyRegister)}</button>`
        : `<button type="button" class="ova-link" id="ovRestoreSessionsBtn" data-action="restoreRecentSessions" ${directory}>Browse sessions →</button>`;
    const sessionTitle = active?.title
        ? `<span class="overview-session-title">${esc(active.title)}</span>`
        : '';
    const heading = sessionTitle && activeReading?.percent != null
        ? sessionTitle
        : tRegHtml('overview.title', undefined, copyRegister);
    const session = active && activeReading ? sessionDetails(active, activeReading, {
        diagnosticsHandle: telemetry?.diagnosticsHandle,
        turnCacheHtml, observationProjection: obsProjection,
        cacheTtlHtml, handoffV2Html: showBudgetWarning ? handoffV2Html : '',
        subjectBadgeHtml, compactionCheckpoints: scopedContextBreakdown?.compactionCheckpoints,
    }) : null;
    const tools = [
        !session || !showBudgetWarning ? handoffV2Html : '',
        orchestratorSplitHtml, session?.diagnostics, breakdownHtml,
    ].join('');
    const support = `${telemetryHtml ? `<h3>${telemetryData?.primaryScope === 'active' ? 'Current session' : 'Performance'}</h3>${telemetryHtml}` : ''}
        ${!activity ? action('gm', tRegHtml('nav.requests', undefined, copyRegister)) : ''}
        ${swarmLiveStripHtml}${providerQuickSetupHtml}${appOnboardingBannerHtml}${glossaryHtml}`;

    const allProvidersStripHtml = buildAllActiveProvidersOverviewHtml({
        groups,
        activeUsage: active,
        activeReading,
        telemetry,
        now,
        quotaDirectionMode,
        activeTelemetry: telemetryData,
        activeSessionCostUsd: effectiveSessionCostUsd,
        activeCascadeId,
    });

    return `<section class="monitor-overview" data-monitor-overview data-monitor-state="${status.state}" aria-labelledby="overview-heading">
        <header class="overview-header">
            <h2 id="overview-heading" data-overview-focus="heading" tabindex="-1">${heading}</h2>
            ${connected ? contextLink : ''}
        </header>
        ${staleBannerHtml}
        ${d9SelectionBannersHtml}
        ${lowQuotaBannerHtml}
        ${recoveryBriefHtml}
        ${allProvidersStripHtml}
        ${connected ? `<div class="overview-grid${activity ? ' has-activity' : ''}">
            ${!allProvidersStripHtml && !activity ? `<p class="overview-empty">${emptyContextHtml}</p>` : ''}
            ${activity}
            ${quotaCardHtml}
            ${tools ? `<div class="ova-tools">${tools}</div>` : ''}
            ${activity ? `<div class="ova-support">${support}</div>` : ''}
        </div>
        ${!activity ? support : ''}` : `<div class="overview-connection">
            <h3 class="overview-section-heading"><span class="overview-state-dot" aria-hidden="true"></span><span>${statusHeadingHtml(status.state)}</span></h3>
            <p class="overview-empty">${status.state === 'disconnected'
                ? backendMessageHtml(status.backendIssue)
                : tBiHtml('Waiting for the local backend.', '正在等待本地后端。')}</p>
            ${status.state === 'connecting'
                ? `<div class="acm-skel-grid" style="margin-top:12px">${skeletonCard(3, tBi('Connecting to backend…', '正在连接后端…'))}${skeletonCard(3, tBi('Loading quotas…', '正在加载配额…'))}</div>`
                : ''}
        </div>`}
        ${!connected || userInfo || billingDay > 0 ? `<footer class="overview-footer">
            ${connected && (userInfo || billingDay > 0) ? `<p${aiCreditsTipAttrs}>
                <span>${tBiHtml('AI credits', 'AI 积分')}</span>
                ${credits === null ? `<span class="overview-meta">${tBiHtml('Not reported', '未上报')}</span>` : `<strong>${number(credits)}</strong>`}
                <span class="overview-meta">${expiryHtml}</span>
            </p>` : ''}
            ${connected && userInfo
                ? action('models', tBiHtml('Set credits expiry day', '设置积分到期日'), 'profileBillingDayInput')
                : (!connected ? action('settings', tHtml('nav.settings')) : '')}
        </footer>` : ''}
    </section>`;
}

export function getOverviewStyles(): string {
    return `
        .monitor-overview {
            font-variant-numeric: tabular-nums;
            width: min(100%, 1072px);
            margin-inline: auto;
            padding-block: 4px 30px;
            color: var(--ed-ink);
            line-height: 1.5;
            overflow-wrap: anywhere;
        }
        .monitor-overview *, .monitor-overview *::before { box-sizing: border-box; }
        .overview-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            flex-wrap: wrap;
            gap: 8px 16px;
            padding-bottom: clamp(10px, 1.8vh, 20px);
            margin: 0;
        }
        .overview-header h2 {
            flex: 1 1 130px; min-width: 0;
            color: inherit;
            margin: 0;
            padding: 0;
            font-size: clamp(16px, 2.1vw, 22px);
            font-weight: 550;
            line-height: 1.24;
            letter-spacing: -.02em;
        }
        .overview-header .overview-meta { margin-top: 0; }
        .overview-plan-pill {
            display: inline-flex;
            align-items: center;
            padding: 2px 10px;
            border-radius: var(--ed-radius-pill, 9999px);
            background: var(--ed-surface-well, transparent);
            border: 1px solid var(--ed-border);
            color: var(--ed-ink-secondary);
            font-size: .75rem;
            font-weight: 500;
        }
        .overview-grid {
            --ov-gap: clamp(20px, 4vw, 52px);
            display: grid; grid-template-columns: minmax(0, 1fr); align-items: start; gap: 22px 0;
        }
        .overview-grid > * { min-width: 0; }
        .overview-context { grid-column: 1 / -1; }
        .ova-tools, .ova-support { border-top: 1px solid var(--ed-border); padding-top: 14px; grid-column: 1 / -1; }
        .ova-support h3 { margin-bottom: 8px; }
        @media (min-width: 840px) {
            .overview-grid.has-activity { grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); gap: clamp(24px, 4vh, 52px) 0; }
            .ova-activity { padding-right: var(--ov-gap); }
            .has-activity .overview-quota { border-inline-start: 1px solid var(--ed-border); padding-left: var(--ov-gap); }
        }
        .monitor-overview h3 { margin: 0; padding: 0; color: inherit; font-size: .875rem; font-weight: 600; }
        .monitor-overview .overview-section-heading { display: flex; gap: 8px; align-items: center; font-size: .9375rem; }
        .monitor-overview :is(.ova-heading, .overview-quota-top) h3 { font-size: clamp(16px, 1.6vw, 18px); }
        .ov-status, .ov-session-meta, .ov-left, .ov-scale, .ov-more { display: flex; flex-wrap: wrap; align-items: center; gap: 5px 9px; }
        .monitor-overview :is(.ov-status, .ov-status h3) { font-size: 12px; color: var(--ed-ink-secondary); }
        .ov-status { margin-top: 6px; }
        .ov-status .overview-notices { margin-block: 4px; }
        .ov-more { justify-content: space-between; font-size: 13px; }
        .ov-more details[open] { flex: 1 1 100%; }
        .ov-more summary, .overview-model-families summary { min-height: 26px; line-height: 26px; color: var(--ed-accent-text); cursor: pointer; }
        .monitor-overview .ov-more details { max-width: 100%; }
        .monitor-overview .overview-reading .overview-meter-wrap { margin-top: 6px; }
        .monitor-overview .overview-watermark-tick.is-tier-200k { background: var(--ed-focus); }
        .overview-quota .quota-dual-reset, .overview-quota .q-pace-note { line-height: 1.4; }
        .ov-status > :not(h3,.ov-session-meta) { width: 100%; }
        .overview-state-dot { flex: 0 0 8px; height: 8px; border-radius: 50%; background: currentColor; color: var(--ed-ink-muted); align-self: center; }
        [data-monitor-state="active"] .overview-state-dot { color: var(--ed-good); }
        [data-monitor-state="disconnected"] .overview-state-dot { color: var(--ed-danger-text); }
        .monitor-overview p { margin: 0; }
        .monitor-overview .overview-meta { color: var(--ed-ink-muted); font-size: .75rem; }
        .monitor-overview .overview-empty { color: var(--ed-ink-muted); margin: 13px 0 17px; max-width: 45ch; }
        .monitor-overview .overview-session-title { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .overview-reading { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 3fr); gap: 6px 24px; align-items: start; margin-bottom: 12px; }
        .ov-left { align-items: baseline; font-size: clamp(14px, 1.4vw, 16px); margin-bottom: 7px; gap: 3px 7px; }
        .ov-left strong { color: var(--ed-highlight); font: 700 clamp(28px, 3.8vw, 48px)/1.14 var(--ed-numbers); letter-spacing: -.025em; }
        .ov-left button { align-self: center; }
        .ov-scale { justify-content: space-between; color: var(--ed-ink-secondary); font-size: 13px; }
        .ov-scale b { font-size: clamp(14px, 1.25vw, 16px); color: var(--ed-ink); }
        .overview-meter { position: relative; margin: 9px 0 8px; height: 7px; border-radius: 8px; background: var(--ed-track); }
        .overview-reading .overview-meter { height: 9px; }
        .overview-meter span { display: block; height: 100%; border-radius: inherit; background: var(--ed-meter); }
        .overview-quota { --ed-meter: var(--ed-short); }
        .overview-quota [data-quota-window="weekly"] { --ed-meter: var(--ed-week); }
        .overview-quota :is(.quota-dual-item, .overview-quota-row):has(> .overview-meter.is-warn) :is(.quota-dual-pct, .overview-quota-reading strong) { color: var(--ed-warn-text); }
        .overview-quota :is(.quota-dual-item, .overview-quota-row):has(> .overview-meter.is-attention) :is(.quota-dual-pct, .overview-quota-reading strong) { color: var(--ed-danger-text); }
        .overview-meter.is-warn span { background: var(--ed-warn); }
        .overview-meter.is-attention span { background: var(--ed-danger); }
        .ov-header-controls, .ov-lock-wrap { display: inline-flex; align-items: center; flex-wrap: wrap; gap: 6px 8px; }
        .ov-lock-btn { height: 28px; padding: 0 10px; font-size: 11.5px; gap: 5px; }
        .ov-lock-btn.is-active { background: var(--ed-chrome-fill); color: var(--ed-cta-ink); border-color: var(--ed-chrome-fill); }
        .monitor-overview .ov-seg-switch { max-width: 100%; }
        .monitor-overview .ov-seg-btn { white-space: normal; min-width: 0; overflow-wrap: anywhere; min-height: 26px; }
        .ov-7bar-wrap { display: flex; align-items: center; gap: 8px; width: min(100%, 330px); min-height: 30px; padding: 0; border: 0; background: none; font: inherit; font-size: 12px; color: var(--ed-ink-secondary); cursor: pointer; }
        .ov-7bar-wrap span { flex: none; }
        .ov-7bar-wrap svg { min-width: 0; }
        .ov-7bar-wrap:hover { color: var(--ed-accent-text); text-decoration: underline; }
        .monitor-overview .ctx-seg-slice:focus-visible { outline-offset: -2px; }
        .ov-headroom-pill { font-weight: 600; color: var(--ed-ink); }
        .q-pace-note { margin-top: 2px; }
        .overview-meter.is-unknown { background: none; border: 1px dashed var(--ed-unknown); }
        .overview-telemetry-strip {
            display: grid;
            grid-template-columns: repeat(4, minmax(0, 1fr));
            gap: 10px 12px;
            margin: 12px 0 10px;
            padding: 10px 12px;
            background: var(--ed-surface-well);
            border: 1px solid var(--ed-border);
            border-radius: var(--ed-radius-sm, 6px);
        }
        .overview-telemetry-strip.has-cost {
            grid-template-columns: repeat(5, minmax(0, 1fr));
        }
        .overview-telemetry-strip.is-cost-only {
            grid-template-columns: minmax(0, 1fr);
        }
        .overview-telemetry-cell {
            display: flex;
            flex-direction: column;
            gap: 2px;
            min-width: 0;
        }
        .overview-telemetry-label {
            display: block;
            min-width: 0;
            font-size: .72rem;
            font-weight: 500;
            line-height: 1.35;
            color: var(--ed-ink-muted);
        }
        .overview-telemetry-value {
            display: block;
            min-width: 0;
            font-size: .9375rem;
            font-weight: 650;
            line-height: 1.25;
            letter-spacing: -.012em;
            color: var(--ed-ink);
        }
        .overview-telemetry-value.is-cache {
            --ed-chart-cache: var(--ed-chart-cache-text);
            color: var(--ed-chart-cache);
        }
        .overview-telemetry-value.is-muted {
            color: var(--ed-ink-muted);
            font-weight: 550;
        }
        .overview-telemetry-sub {
            display: block;
            min-width: 0;
            font-size: .72rem;
            font-weight: 500;
            line-height: 1.35;
            color: var(--ed-ink-muted);
        }
        .overview-telemetry-sub.is-warm {
            color: var(--ed-good-text);
            font-weight: 550;
        }
        .overview-telemetry-sub.is-warming {
            color: var(--ed-warn-text);
            font-weight: 550;
        }
        .overview-telemetry-sub.is-cold {
            color: var(--ed-ink-muted);
        }
        .monitor-overview .overview-telemetry-sub:is(.is-warm, .is-warming) :is(.bi-zh, .bi-sep) {
            color: inherit;
        }
        .overview-quota-unknown { color: var(--ed-unknown); font-weight: 500; font-size: .8125rem; }
        .overview-notices { margin: 12px 0; padding-inline-start: 18px; font-size: .8125rem; color: var(--ed-warn-text); }
        .overview-quotas { padding: 0; margin: 6px 0 12px; list-style: none; }
        .overview-quota-row { padding-block: 6px; }
        .overview-quota .quota-dual-row { grid-template-columns: minmax(0, 1fr); gap: 10px; }
        .overview-quota .quota-dual-item { gap: 1px; }
        .overview-quota [aria-current="true"] { color: var(--ed-ink); text-decoration: underline; text-underline-offset: 3px; }
        .ov-at { display: inline-block; max-width: 100%; }
        .overview-quota-reading:empty { display: none; }
        .overview-quota-top { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 6px 8px; }
        .ov-quota-top-right { display: inline-flex; align-items: center; flex-wrap: wrap; gap: 6px; margin-inline-start: auto; }
        .monitor-overview .overview-quota-top .overview-action { font-size: 12.5px; padding: 3px 6px; margin-inline-start: 0; gap: 4px; }
        .overview-quota .quota-dual-pct { font-size: clamp(17px, 1.7vw, 21px); }
        .overview-quota .quota-dual-pct strong { font-weight: 700; }
        .overview-quota .ov-quota-controls { display: inline-flex; align-items: center; gap: 4px; margin: 0; justify-content: end; }
        .overview-quota .ov-seg-switch.is-compact-icons { padding: 1px; gap: 1px; border-radius: var(--ed-radius-sm, 6px); }
        .overview-quota .ov-seg-switch.is-compact-icons .ov-seg-btn { min-height: 22px; height: 22px; padding: 0 5px; font-size: 11px; font-weight: 600; display: inline-flex; align-items: center; justify-content: center; line-height: 1; white-space: nowrap; }
        .overview-quota .ov-qctrl-icon { display: block; flex: none; }
        .overview-quota-heading { display: flex; justify-content: space-between; align-items: baseline; gap: 4px 8px; flex-wrap: wrap; }
        .overview-quota-heading > div { min-width: 0; }
        .overview-quota-reading { display: flex; flex-wrap: wrap; justify-content: end; align-items: baseline; gap: 4px 7px; }
        body .overview-quota-reading .ov-quota-mode-tag { white-space: normal; }
        .overview-quota-heading strong { flex: 0 0 auto; font-weight: 650; font-size: 1rem; }
        .quota-cap-inline-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 3px 6px; margin: 2px 0 3px; font-size: .72rem; color: var(--ed-ink-muted); min-width: 0; }
        .quota-cap-value { font-variant-numeric: tabular-nums lining-nums; overflow-wrap: anywhere; min-width: 0; }
        .quota-cap-delta-badge { display: inline-flex; align-items: center; padding: 1px 6px; border-radius: var(--ed-radius-pill, 9999px); border: 1px solid var(--ed-border); font-size: .68rem; font-weight: 600; line-height: 1.3; max-width: 100%; overflow-wrap: anywhere; }
        .quota-cap-delta-badge.is-danger { color: var(--ed-danger-text); border-color: var(--ed-danger-border, currentColor); background: var(--ed-danger-tint, transparent); }
        .quota-cap-delta-badge.is-good { color: var(--ed-good-text); border-color: var(--ed-good-border, currentColor); background: var(--ed-good-tint, transparent); }
        .quota-cap-delta-badge.is-warn { color: var(--ed-warn-text); border-color: var(--ed-warn-border, currentColor); background: var(--ed-warn-tint, transparent); }
        .monitor-overview .overview-model-families { margin-top: 2px; color: var(--ed-ink-muted); font-size: .75rem; }
        .overview-details { margin: 12px 0 0; padding: 0; }
        .overview-details summary { padding-block: 8px; cursor: pointer; font-weight: 550; min-height: 30px; }
        .overview-metrics { margin: 4px 0 12px; }
        .overview-metric { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 10px; padding-block: 3px; font-size: .8125rem; }
        .overview-metric dt { color: var(--ed-ink-muted); }
        .overview-metric dd { max-width: 24ch; margin: 0; text-align: end; }
        .overview-action { border: 1px solid transparent; font: inherit; font-weight: 550; background: transparent; color: var(--ed-accent-text); padding: 5px 8px; margin-inline-start: -8px; cursor: pointer; border-radius: var(--ed-radius-sm, 6px); display: inline-flex; align-items: center; gap: 6px; text-align: start; transition: background 150ms var(--ed-ease, ease-out), color 150ms var(--ed-ease, ease-out); }
        .overview-action svg { flex-shrink: 0; transition: transform 150ms var(--ed-ease, ease-out); }
        .overview-action:hover { background: var(--ed-soft); }
        .overview-action:hover svg { transform: translateX(2px); }
        .monitor-overview :focus-visible { outline: 2px solid var(--ed-focus); outline-offset: 2px; }
        .overview-footer { display: flex; justify-content: space-between; align-items: center; gap: 8px 16px; flex-wrap: wrap; margin-top: 16px; padding-top: 12px; border-top: 1px solid var(--ed-border); }
        .overview-footer p { display: flex; gap: 4px 10px; flex-wrap: wrap; align-items: baseline; }
        @media (min-width: 681px) and (max-width: 980px), (max-width: 640px) {
            .overview-telemetry-strip,
            .overview-telemetry-strip.has-cost { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        }
        @media (max-width: 839px) {
            .overview-quota { padding-top: 6px; }
            .overview-quotas { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 136px), 1fr)); gap: 16px; margin-top: 2px; }
            .overview-quota .quota-dual-row { margin-top: 4px; gap: 6px; }
            .overview-quota .quota-dual-head { gap: 0 4px; }
            .overview-quota .quota-dual-reset { display: flex; flex-wrap: wrap; gap: 0 4px; }
            .overview-quota .quota-dual-label { font-size: 12px; }
            .overview-quota-row { padding-block: 2px; }
        }
        @media (max-width: 740px) {
            .overview-reading { grid-template-columns: minmax(0, 1fr); }
            .overview-header { gap: 0 8px; padding-bottom: 8px; }
            .overview-grid { row-gap: 10px; }
            .monitor-overview .overview-reading { margin: 0; gap: 4px; }
            .monitor-overview .ov-more .ov-header-controls { gap: 3px; }
            .ov-left { margin-bottom: 4px; }
        }
        @media (max-width: 360px) {
            .overview-quotas { column-gap: 12px; }
            .ov-quota-secondary { display: none; }
            .overview-quota-top, .ov-quota-controls { gap: 4px; }
            .quota-cap-inline-row { font-size: .68rem; gap: 2px 4px; }
        }
        :is(.vscode-high-contrast, .vscode-high-contrast-light, [data-acm-theme="hc"], [data-acm-theme="hc-light"]) .overview-action { border-color: var(--ed-border); margin-inline-start: 0; }
        :is(.vscode-high-contrast, .vscode-high-contrast-light, [data-acm-theme="hc"], [data-acm-theme="hc-light"]) .overview-meter { outline: 1px solid var(--ed-border); }
        .ov-all-providers { margin: 8px 0 14px; }
        .ov-all-providers-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 10px; align-items: stretch; }
        .ov-provider-card { border: 1px solid var(--ed-border); border-radius: var(--ed-radius-md, 10px); padding: 10px 12px; background: var(--ed-surface-subtle, rgba(128,128,128,.04)); display: flex; flex-direction: column; gap: 7px; min-width: 0; }
        .ov-prov-head { display: flex; align-items: center; gap: 8px; min-width: 0; min-height: 34px; }
        .ov-prov-icon { display: inline-flex; align-items: center; justify-content: center; flex: 0 0 auto; color: var(--ed-ink); opacity: .92; }
        @keyframes ov-prov-levitate { 0%, 100% { transform: translateY(0) scale(1); opacity: .9; } 50% { transform: translateY(-2px) scale(1.06); opacity: 1; } }
        .ov-prov-icon.is-running { animation: ov-prov-levitate 1.3s ease-in-out infinite; }
        .ov-prov-titles { display: flex; flex-direction: column; min-width: 0; flex: 1 1 auto; }
        .ov-prov-titles strong { font-size: .84rem; font-weight: 650; line-height: 1.25; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .ov-prov-sub { font-size: .72rem; line-height: 1.35; min-height: 1.35em; color: var(--ed-ink-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .ov-prov-badge { flex: 0 0 auto; font-size: .68rem; font-weight: 600; padding: 1px 6px; border-radius: 999px; border: 1px solid var(--ed-border); }
        .ov-prov-badge.is-running { color: var(--ed-accent-text); border-color: var(--ed-accent-text); }
        .ov-prov-badge.is-unread { color: #38bdf8; border-color: #38bdf8; }
        .ov-prov-metrics { display: flex; flex-direction: column; gap: 5px; font-size: .78rem; }
        .ov-prov-row { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; min-height: 1.35em; }
        .ov-prov-label { color: var(--ed-ink-muted); flex: 0 0 auto; }
        .ov-prov-val { font-weight: 600; font-variant-numeric: tabular-nums lining-nums; text-align: end; white-space: nowrap; }
        .ov-prov-val small { font-weight: 500; color: var(--ed-ink-muted); }
        .ov-prov-val.is-warn { color: var(--ed-warn-text, #f59e0b); }
        .ov-prov-val.is-danger { color: var(--ed-danger-text, #ef4444); }
        .ov-prov-bar { height: 4px; border-radius: 999px; background: var(--ed-border); overflow: hidden; margin-top: 2px; }
        .ov-prov-bar.is-idle { opacity: .4; }
        .ov-prov-bar-fill { display: block; height: 100%; border-radius: 999px; background: var(--ed-accent-text, currentColor); transition: width .35s ease; }
        .ov-prov-bar-fill.is-warn { background: var(--ed-warn-text, #f59e0b); }
        .ov-prov-bar-fill.is-danger { background: var(--ed-danger-text, #ef4444); }
        .ov-prov-kpis { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; padding-top: 4px; margin-top: 2px; border-top: 1px dashed var(--ed-border); }
        .ov-prov-kpi { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
        .ov-prov-kpi span { font-size: .66rem; color: var(--ed-ink-muted); line-height: 1.25; white-space: nowrap; }
        .ov-prov-kpi b { font-size: .76rem; font-weight: 600; font-variant-numeric: tabular-nums lining-nums; color: var(--ed-ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .ov-prov-meta { margin-top: auto; display: flex; flex-wrap: nowrap; align-items: center; gap: 10px; font-size: .72rem; line-height: 1.35; min-height: 1.35em; color: var(--ed-ink-muted); padding-top: 5px; border-top: 1px dashed var(--ed-border); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .ov-prov-meta b { color: var(--ed-ink); font-weight: 600; }
        .ov-prov-meta-muted { opacity: .7; }
        .ov-qcompact-list { list-style: none; margin: 4px 0 6px; padding: 0; display: flex; flex-direction: column; gap: 8px; }
        .ov-qcompact-row { padding: 7px 10px; border: 1px solid var(--ed-border); border-radius: var(--ed-radius-sm, 8px); background: var(--ed-surface-subtle, rgba(128,128,128,.03)); display: flex; flex-direction: column; gap: 5px; }
        .ov-qcompact-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: .78rem; }
        .ov-qcompact-name { display: inline-flex; align-items: center; gap: 6px; min-width: 0; }
        .ov-qcompact-icon { display: inline-flex; align-items: center; opacity: .88; flex: none; }
        .ov-qcompact-icon svg { width: 13px; height: 13px; }
        .ov-qcompact-cap { font-size: .70rem; color: var(--ed-ink-muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
        .ov-qcompact-bars { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
        .ov-qcompact-win { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
        .ov-qcompact-win-meta { display: flex; justify-content: space-between; align-items: baseline; gap: 4px; font-size: .71rem; color: var(--ed-ink-muted); font-variant-numeric: tabular-nums; }
        .ov-qcompact-win-meta b { color: var(--ed-ink); font-weight: 650; }
        .ov-qcompact-win-meta b.is-warn { color: var(--ed-warn-text, #f59e0b); }
        .ov-qcompact-win-meta b.is-danger { color: var(--ed-danger-text, #ef4444); }
        .ov-qcompact-track { height: 4px; border-radius: 999px; background: var(--ed-border); overflow: hidden; }
        .ov-qcompact-track i { display: block; height: 100%; border-radius: 999px; transition: width .35s ease; }
        .ov-qcompact-track i.is-5h { background: var(--ed-accent-text, #38bdf8); }
        .ov-qcompact-track i.is-7d { background: #e879f9; }
        .ov-qcompact-track i.is-warn { background: var(--ed-warn-text, #f59e0b); }
        .ov-qcompact-track i.is-danger { background: var(--ed-danger-text, #ef4444); }
        @keyframes acm-slide-shine-rtl {
            0% { background-position: 140% 0; filter: brightness(1); }
            45% { filter: brightness(1.32); }
            100% { background-position: -140% 0; filter: brightness(1); }
        }
        [data-shine-key].acm-shine-flip {
            background-image: linear-gradient(105deg, transparent 22%, rgba(255, 255, 255, 0.34) 50%, transparent 78%);
            background-size: 240% 100%;
            background-repeat: no-repeat;
            border-radius: 3px;
            animation: acm-slide-shine-rtl 650ms cubic-bezier(0.22, 1, 0.36, 1) 1;
        }
        @media (prefers-reduced-motion: reduce) {
            .overview-action, .overview-action svg { transition: none; }
            .ov-prov-icon.is-running { animation: none; }
            [data-shine-key].acm-shine-flip { animation: none; background-image: none; }
        }
        ${getOverviewActivityStyles()}
    `;
}
