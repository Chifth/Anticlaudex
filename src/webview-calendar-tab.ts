// ─── Calendar & Activity Heatmap Dashboard Builder ───────────────────────────
// Studio Telemetry Ledger Calendar tab:
// - Live DailyLedger + archived DailyStore + read-only CLI multi-source merge
// - Canonical additive token totals (input + cacheRead + cacheCreation + output)
// - Controls bar (Source filter, Tokens/Cost toggle, 5 Period views, View toggle, CSV/JSON export)
// - 4-card KPI header (Total, Today, This Month, This Year) + legacy Monthly/All-Time summary band
// - 52-week 5-level intensity heatmap, Month Grid, Weekly/Monthly/Year bar charts, All-Time cumulative strip
// - Range summary footer with Calendar Daily Avg, Active Day Avg, Streak, Multi-Currency & Plan ROI
// - Enhanced Click-Day Detail Drawer with token breakdown, model proportion bars & collapsible cycle history
// - Safe two-step confirmation for Clear History; WCAG 2.1 AA compliant across Dark/Light/HC themes.

import { getCopyRegister, getLanguage, tHtml, type Language, escapeHtml } from './i18n-core';
import {
    computeAdditiveTokens,
    computeCycleTokenTotals,
    getCycleSurfaces,
    type DailyCycleEntry,
    type DailyRecord,
    type DailyStore,
    type GMModelCycleStats,
} from './daily-store';
import {
    mergeArchivedAndLiveRecords,
    toLocalDateKey,
    type LiveLedgerSource,
} from './daily-archival';
import {
    aggregateWorkspaceLeaderboard,
    normalizeUsageSurface,
    type DailyLedger,
    type LedgerAccountBucket,
    type LedgerSettledEntry,
    type SwarmGroupAttributionSpec,
    type UsageSurface,
    type WorkspaceLeaderboardResult,
} from './daily-ledger';
import type { WorkspaceDisplayIdentity } from './core/display-identity';
import type { SwarmGroupCostSummary, SwarmTopologySnapshot } from './core/swarm-registry';
import {
    buildCalendarExportJson,
    buildCalendarExportMarkdown,
    calendarCsvCosts,
    calendarExportCost,
    cliDayRecordToDailyRecord,
    computeActivityStreaks,
    estimateSubscriptionRoi,
    type CalendarExportDayRow,
    type CalendarExportMetadata,
    type CalendarExportModelRow,
    type CliDailyUsageRecord,
    type SubscriptionConfig,
} from './cli-usage-scanner';
import {
    formatCurrencyAmount,
    formatDualCurrencyAmount,
    resolveCurrencyConfig,
    type CurrencyCode,
    type CurrencyConfig,
    type CurrencyInput,
} from './core/currency';
import {
    QUOTA_CAP_DISCLAIMER_EN,
    type QuotaCapEstimator,
    type QuotaCapPersistedState,
} from './core/quota-cap-estimator';
import { buildQuotaCapUiSummary, type QuotaCapUiSummary } from './monitor-overview';
import type { ModelPricing } from './pricing-store';
import { ICON } from './webview-icons';
import { esc, escapeCsvCell, formatShortTime, richTipAttrs, skeletonCard, slugKey } from './webview-helpers';
import { normalizeModelDisplayName } from './models';
import { formatCachePercent, formatLatency, formatSpeed } from './telemetry-metrics';
import { maskAccountText, maskedOutputKeys, maskQuotaCapOutput } from './core/privacy-mask';

// ─── Public Types ────────────────────────────────────────────────────────────

export type CalendarSourceFilter = 'all' | 'app' | 'ide' | 'cli';
export type CalendarMetricMode = 'tokens' | 'cost';
export type UsageHeatmapMetric = 'tokens' | 'calls' | 'cost';
export type CalendarPeriodMode = 'daily' | 'weekly' | 'monthly' | 'year' | 'all';
export type CalendarViewMode = 'heatmap' | 'monthGrid';

export interface CalendarLiveLedgerInput {
    dateKey?: string;
    active?: LedgerAccountBucket[];
    settled?: LedgerSettledEntry[];
    ledger?: Pick<DailyLedger, 'dateKey' | 'hasData' | 'getLiveDaySnapshot' | 'getTodayActive' | 'getSettledEntries'> | null;
    customPricing?: Record<string, ModelPricing>;
    defaultSurface?: UsageSurface;
}

interface CalendarSharedOptions {
    copyRegister?: 'plain' | 'technical';
    /** Daily publication is independent of permission to inspect individual requests. */
    archiveState?: 'checking' | 'unavailable';
    canExport?: boolean;
    /** Live DailyLedger instance or `{ active, settled, dateKey }` snapshot for real-time Today merge. */
    liveLedger?: DailyLedger | CalendarLiveLedgerInput | null;
    /** Optional scanned Antigravity CLI daily usage records. */
    cliDays?: readonly CliDailyUsageRecord[] | null;
    /** Active source filter pill ('all' | 'app' | 'ide' | 'cli'). Default: 'all'. */
    sourceFilter?: CalendarSourceFilter;
    /** Metric visualized in heatmap/charts ('tokens' | 'cost'). Default: 'tokens'. */
    metricMode?: CalendarMetricMode;
    /** Active period tab ('daily' | 'weekly' | 'monthly' | 'year' | 'all'). Default: 'daily'. */
    periodMode?: CalendarPeriodMode;
    /**
     * Sub-view toggle in Daily mode ('heatmap' | 'monthGrid').
     * When omitted, both the 52-week Heatmap and interactive Month Grid are shown.
     */
    viewMode?: CalendarViewMode;
    /** Display currency code or custom FX rate config. Default: 'USD'. */
    currency?: CurrencyCode | Partial<CurrencyConfig>;
    /** Optional Subscription Plan ROI configuration. */
    subscription?: SubscriptionConfig | null;
    /** Currently expanded date ('YYYY-MM-DD'). */
    selectedDate?: string;
    /** Explicit UI language override ('en' | 'zh' | 'both'). Defaults to global getLanguage(). */
    language?: Language;
    /** Deterministic clock override for tests. */
    now?: Date | number;
    /** Number of weeks shown in the Daily heatmap (default: 52, clamped 12–53). */
    heatmapWeeks?: number;
    /** Optional custom pricing overrides for live ledger re-pricing. */
    customPricing?: Record<string, ModelPricing>;
    /** Render the two-step Clear History confirmation bar expanded when true (default: false). */
    confirmingClear?: boolean;
    /** Optional explicit inclusive start date ('YYYY-MM-DD') for range-scoped exports. */
    rangeStart?: string;
    /** Optional explicit inclusive end date ('YYYY-MM-DD') for range-scoped exports. */
    rangeEnd?: string;
    /** When true, scope export strictly to `selectedDate` (returns empty when `selectedDate` is blank/unmatched). */
    exportSelectedDateOnly?: boolean;
    /** Optional explicit list of selected `YYYY-MM-DD` dates (empty array strictly produces empty export/range). */
    selectedDates?: readonly string[];
    /** Optional Swarm group specs for direct vs inclusive unique-call group cost breakdown. */
    swarmGroups?: readonly SwarmGroupAttributionSpec[];
    /** Optional pre-computed Swarm group cost summaries keyed by rootId. */
    swarmGroupCosts?: Record<string, SwarmGroupCostSummary>;
    swarmTopology?: SwarmTopologySnapshot;
    /** Host projection keyed by the exact ledger workspace key. Never derive a label from that key. */
    workspaceDisplayIdentities?: ReadonlyMap<string, WorkspaceDisplayIdentity>;
    /** Mask account and session details independently of projected project labels. */
    privacyMasked?: boolean;
    /** Optional timezone label carried through export metadata. */
    timezone?: string;
    /** Optional week-start convention (`1` Monday ISO default, `0` Sunday). */
    weekStartsOn?: 0 | 1;
    /** v1.18.4: Optional pre-projected per-pool `5h` & `7d` implied quota cap summary. */
    quotaCapSummary?: QuotaCapUiSummary | null;
    /** v1.18.4: Optional raw `QuotaCapEstimator` or persisted state for active `5h`/`7d` pool caps. */
    quotaCapEstimator?: QuotaCapEstimator | QuotaCapPersistedState | null;
    /** v1.18.4: Optional active account key for quota cap projection. */
    account?: string | null;
    /** v2.0: Orthogonal `+CB` colorblind-safe SVG pattern overlay on heatmap squares. */
    a11yPatternOverlay?: boolean;
    /** v2.0: Scanned Codex & Claude Code daily usage records merged into calendar totals. */
    externalRecords?: DailyRecord[];
}

interface Rolling371Options {
    /** v2.0: Enable rolling 371-day Monday-aligned 53–54-column quartile heatmap in Daily view. */
    rolling371?: boolean;
    /** v2.0: Metric for the 371-day heatmap (`'tokens'` | `'calls'` | `'cost'`). */
    heatmapMetric?: UsageHeatmapMetric;
    /** v2.0: Unpriced model count for the Usage & Cost Takeaway CTA banner. */
    unpricedModelCount?: number;
}

/** Reject preview options even when host settings arrive through object spreads. */
export type CalendarRenderOptions = CalendarSharedOptions & { [K in keyof Rolling371Options]?: never };
export type CalendarTabOptions = CalendarSharedOptions & Rolling371Options;

export interface CalendarExportBundle {
    rows: CalendarExportDayRow[];
    meta: CalendarExportMetadata;
    json: string;
    csv: string;
    markdown: string;
}

// ─── SVG Icons ───────────────────────────────────────────────────────────────

const CALENDAR_ICON = '<svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M3.5 0a.5.5 0 0 1 .5.5V1h8V.5a.5.5 0 0 1 1 0V1h1a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H2a2 2 0 0 1-2-2V3a2 2 0 0 1 2-2h1V.5a.5.5 0 0 1 .5-.5M1 4v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V4z"/></svg>';
const CHEVRON_LEFT = '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path fill="currentColor" d="M11.354 1.646a.5.5 0 0 1 0 .708L5.707 8l5.647 5.646a.5.5 0 0 1-.708.708l-6-6a.5.5 0 0 1 0-.708l6-6a.5.5 0 0 1 .708 0"/></svg>';
const CHEVRON_RIGHT = '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path fill="currentColor" d="M4.646 1.646a.5.5 0 0 1 .708 0l6 6a.5.5 0 0 1 0 .708l-6 6a.5.5 0 0 1-.708-.708L10.293 8 4.646 2.354a.5.5 0 0 1 0-.708"/></svg>';

const CAL_ICON = {
    calls: ICON.bolt,
    credit: ICON.star,
    speed: ICON.bolt,
    clock: ICON.clock,
    cache: ICON.database,
    dollar: ICON.chart,
} as const;

// ─── Constants & Formatters ──────────────────────────────────────────────────

const MONTH_NAMES_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY_HEADERS_EN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function calSlugKey(raw: string): string {
    return slugKey(raw, 48);
}

function calRichTipAttrs(key: string, title: string, body: string, meta?: string): string {
    return richTipAttrs({ key, title, body, meta: meta || undefined, leadingSpace: true });
}

function calRichTipRawAttrs(key: string, title: string, body: string, meta?: string): string {
    return richTipAttrs({ key, title, body, meta, leadingSpace: true });
}

function formatTokensCompact(n: number): string {
    if (!Number.isFinite(n) || n <= 0) { return '0'; }
    if (n >= 1_000_000_000) { return `${(n / 1_000_000_000).toFixed(2)}B`; }
    if (n >= 1_000_000) { return `${(n / 1_000_000).toFixed(1)}M`; }
    if (n >= 1_000) { return `${(n / 1_000).toFixed(1)}k`; }
    return String(Math.round(n));
}

function formatCostValue(usd: number, currency?: CurrencyInput): string {
    if (!Number.isFinite(usd) || usd <= 0) { return '—'; }
    return formatCurrencyAmount(usd, currency, { zeroAsDash: true });
}

function recordedCost(day: { costUsd: number; hasCost?: boolean }, currency: CurrencyInput): string {
    return day.hasCost && day.costUsd === 0 ? formatCurrencyAmount(0, currency) : formatCostValue(day.costUsd, currency);
}

function resolveNowDate(now?: Date | number): Date {
    if (now instanceof Date && Number.isFinite(now.getTime())) { return now; }
    if (typeof now === 'number' && Number.isFinite(now)) { return new Date(now); }
    return new Date();
}

function parseDateKeyLocal(dateStr: string): Date | null {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
    if (!m) { return null; }
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function addLocalDays(date: Date, deltaDays: number): Date {
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate() + deltaDays);
    return d;
}

/** DST-safe integer day index using UTC midnight for the Date's local Y/M/D. */
function utcDayNumber(date: Date): number {
    return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000);
}

function getMonthGrid(year: number, month: number): { daysInMonth: number; startDay: number } {
    const daysInMonth = new Date(year, month, 0).getDate();
    const firstDay = new Date(year, month - 1, 1).getDay(); // 0=Sun
    const startDay = firstDay === 0 ? 6 : firstDay - 1; // Convert to 0=Mon
    return { daysInMonth, startDay };
}

function getIsoWeekKey(dateStr: string): { key: string; label: string; startDate: string; endDate: string } {
    const d = parseDateKeyLocal(dateStr);
    if (!d) { return { key: dateStr.slice(0, 7), label: dateStr.slice(0, 7), startDate: dateStr, endDate: dateStr }; }
    const dayOfWeek = d.getDay() === 0 ? 7 : d.getDay(); // 1=Mon..7=Sun
    const monday = addLocalDays(d, 1 - dayOfWeek);
    const sunday = addLocalDays(monday, 6);
    // ISO week number using Thursday of the week
    const thursday = addLocalDays(monday, 3);
    const isoYear = thursday.getFullYear();
    const jan4 = new Date(isoYear, 0, 4);
    const jan4Day = jan4.getDay() === 0 ? 7 : jan4.getDay();
    const week1Monday = new Date(isoYear, 0, 4 + (1 - jan4Day));
    const weekNum = Math.floor((utcDayNumber(monday) - utcDayNumber(week1Monday)) / 7) + 1;
    const wStr = String(Math.max(1, Math.min(53, weekNum))).padStart(2, '0');
    return {
        key: `${isoYear}-W${wStr}`,
        label: `W${wStr}`,
        startDate: toLocalDateKey(monday),
        endDate: toLocalDateKey(sunday),
    };
}

// ─── Normalized Day Aggregation (Source-Filtered & Additive) ─────────────────

interface MergedCalendarGMModel {
    hasCost: boolean;
    incomplete: boolean;
    calls: number;
    credits: number;
    inputTokens: number;
    outputTokens: number;
    thinkingTokens: number;
    cacheReadTokens: number;
    cacheCreationTokens: number;
    totalTokens: number;
    ttftSum: number;
    ttftWeight: number;
    speedOutputSum: number;
    speedTimeSum: number;
    speedFallbackSum: number;
    speedFallbackWeight: number;
    tokenCacheSum: number;
    tokenCacheWeight: number;
    legacyCacheSum: number;
    legacyCacheWeight: number;
    cost: number;
}

interface AggregatedCalendarDay {
    /** Missing cost is not a measured zero. Never infer prices from the current catalog. */
    hasCost: boolean;
    incomplete: boolean;
    partialModelCalls?: number;
    date: string;
    cycles: DailyCycleEntry[];
    cycleCount: number;
    isLive: boolean;
    sources: UsageSurface[];
    calls: number;
    credits: number;
    inputTokens: number;
    outputTokens: number;
    thinkingTokens: number;
    cacheReadTokens: number;
    cacheCreationTokens: number;
    totalTokens: number;
    costUsd: number;
    avgTTFT?: number;
    avgGenTokPerSec?: number;
    cacheHitRate?: number;
    models: Record<string, MergedCalendarGMModel>;
}

function safeCost(n: number | undefined): number {
    return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : 0;
}

function safeInt(n: number | undefined): number {
    return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Filter a single DailyCycleEntry for a requested source ('all' | 'app' | 'ide' | 'cli').
 * Returns `null` when the cycle has no activity matching the source.
 * Strictly uses exact per-surface counts — NEVER proportionally scales models across surfaces.
 */
function filterCycleBySource(
    cycle: DailyCycleEntry,
    sourceFilter: CalendarSourceFilter,
): { cycle: DailyCycleEntry; surfaces: UsageSurface[] } | null {
    const surfaces = getCycleSurfaces(cycle);
    if (sourceFilter === 'all') {
        return { cycle, surfaces };
    }

    // Exact surfaceBreakdown match (zero proportional model scaling across mixed surfaces!)
    if (cycle.surfaceBreakdown) {
        const surfStats = cycle.surfaceBreakdown[sourceFilter];
        if (!surfStats || (surfStats.calls <= 0 && computeAdditiveTokens(surfStats) <= 0 && surfStats.estimatedCost <= 0)) {
            return null;
        }
        const surfTok = computeAdditiveTokens(surfStats);
        const isPureMatchingSurface = surfaces.length === 1 && surfaces[0] === sourceFilter
            && (!cycle.gmTotalCalls || cycle.gmTotalCalls === surfStats.calls);
        let exactModels: Record<string, GMModelCycleStats> | undefined;
        if (isPureMatchingSurface) {
            exactModels = cycle.gmModelStats;
        } else if (cycle.lateMergedCalls) {
            const matchingCalls = Object.values(cycle.lateMergedCalls).filter(
                c => normalizeUsageSurface(c.surface) === sourceFilter,
            );
            if (matchingCalls.length > 0) {
                exactModels = Object.create(null) as Record<string, GMModelCycleStats>;
                for (const c of matchingCalls) {
                    const key = c.modelId || 'unknown';
                    const entry = exactModels[key] || (exactModels[key] = {
                        calls: 0, credits: 0, inputTokens: 0, outputTokens: 0, thinkingTokens: 0,
                        cacheReadTokens: 0, cacheCreationTokens: 0, avgTTFT: 0, cacheHitRate: 0,
                    });
                    entry.calls += 1;
                    entry.credits += safeInt(c.credits);
                    entry.inputTokens += safeInt(c.inputTokens);
                    entry.outputTokens += safeInt(c.outputTokens);
                    entry.thinkingTokens += safeInt(c.thinkingTokens);
                    entry.cacheReadTokens = (entry.cacheReadTokens || 0) + safeInt(c.cacheReadTokens);
                    entry.cacheCreationTokens = (entry.cacheCreationTokens || 0) + safeInt(c.cacheCreationTokens);
                    if (!c.unpriced && Number.isFinite(c.estimatedCost) && c.estimatedCost >= 0) {
                        entry.estimatedCost = (entry.estimatedCost ?? 0) + c.estimatedCost;
                    }
                }
            }
        }
        const filteredCycle: DailyCycleEntry = {
            ...cycle,
            // computeCycleTokenTotals falls back to these fields on incomplete model rows.
            totalInputTokens: surfStats.inputTokens,
            totalOutputTokens: surfStats.outputTokens,
            gmRetryCount: isPureMatchingSurface ? cycle.gmRetryCount : undefined,
            triggeredBy: isPureMatchingSurface ? cycle.triggeredBy : undefined,
            accountEmail: isPureMatchingSurface ? cycle.accountEmail : undefined,
            gmTotalCalls: surfStats.calls,
            gmTotalCredits: surfStats.credits,
            gmTotalTokens: surfStats.inputTokens + surfStats.outputTokens,
            gmTotalAllTokens: surfTok,
            gmTotalCacheRead: surfStats.cacheReadTokens,
            gmTotalCacheCreation: surfStats.cacheCreationTokens,
            gmTotalThinkingTokens: surfStats.thinkingTokens,
            // Surface counters also use zero for missing prices. A matching archive
            // amount is independent evidence for a real zero on a single surface.
            estimatedCost: surfStats.estimatedCost > 0 || (isPureMatchingSurface && cycle.estimatedCost === 0)
                ? surfStats.estimatedCost : undefined,
            gmModelStats: exactModels,
            surface: sourceFilter,
            surfaceBreakdown: { [sourceFilter]: surfStats },
        };
        return { cycle: filteredCycle, surfaces: [sourceFilter] };
    }

    // Single-surface cycle match
    const cycleSurf = normalizeUsageSurface(cycle.surface);
    if (cycleSurf !== sourceFilter) {
        return null;
    }
    return { cycle, surfaces: [cycleSurf] };
}

function aggregateRecordForSource(
    record: DailyRecord,
    sourceFilter: CalendarSourceFilter,
): AggregatedCalendarDay | null {
    const matchingCycles: DailyCycleEntry[] = [];
    const surfaceSet = new Set<UsageSurface>();

    let calls = 0;
    let credits = 0;
    let costUsd = 0;
    let hasCost = false;
    let incomplete = false;
    let inputTokens = 0;
    let outputTokens = 0;
    let thinkingTokens = 0;
    let cacheReadTokens = 0;
    let cacheCreationTokens = 0;
    let totalTokens = 0;
    let isLive = false;

    const mergedGM: Record<string, MergedCalendarGMModel> = {};

    for (const rawCycle of record.cycles) {
        const filtered = filterCycleBySource(rawCycle, sourceFilter);
        if (!filtered) { continue; }
        const c = filtered.cycle;
        matchingCycles.push(c);
        for (const s of filtered.surfaces) { surfaceSet.add(s); }
        if (c.isLive) { isLive = true; }

        calls += safeInt(c.gmTotalCalls);
        credits += safeInt(c.gmTotalCredits);
        costUsd += safeCost(c.estimatedCost);
        const recorded = typeof c.estimatedCost === 'number' && Number.isFinite(c.estimatedCost) && c.estimatedCost >= 0;
        hasCost ||= recorded;
        const missingPrices = c.lateMergedCalls && new Set(Object.values(c.lateMergedCalls)
            .filter(call => call.unpriced && (sourceFilter === 'all' || normalizeUsageSurface(call.surface) === sourceFilter))
            .flatMap(call => [call.modelId, call.modelKey]));
        incomplete ||= !recorded || !!missingPrices?.size || Object.values(c.workspaceBreakdown ?? {}).some(w =>
            w.unpricedCalls > 0 && (sourceFilter === 'all' || w.bySurface?.[sourceFilter]?.calls === w.calls));

        const cTok = computeCycleTokenTotals(c);
        inputTokens += cTok.inputTokens;
        outputTokens += cTok.outputTokens;
        thinkingTokens += cTok.thinkingTokens;
        cacheReadTokens += cTok.cacheReadTokens;
        cacheCreationTokens += cTok.cacheCreationTokens;
        totalTokens += cTok.totalTokens;

        if (c.gmModelStats) {
            for (const [rawName, gm] of Object.entries(c.gmModelStats)) {
                const name = normalizeModelDisplayName(rawName) || rawName;
                const g: MergedCalendarGMModel = mergedGM[name] || (mergedGM[name] = {
                    calls: 0, credits: 0,
                    inputTokens: 0, outputTokens: 0, thinkingTokens: 0,
                    cacheReadTokens: 0, cacheCreationTokens: 0, totalTokens: 0,
                    ttftSum: 0, ttftWeight: 0,
                    speedOutputSum: 0, speedTimeSum: 0, speedFallbackSum: 0, speedFallbackWeight: 0,
                    tokenCacheSum: 0, tokenCacheWeight: 0, legacyCacheSum: 0, legacyCacheWeight: 0,
                    cost: 0, hasCost: false, incomplete: false,
                });
                const mIn = safeInt(gm.inputTokens);
                const mOut = safeInt(gm.outputTokens);
                const mThink = safeInt(gm.thinkingTokens);
                const mCacheRead = safeInt(gm.cacheReadTokens);
                const mCacheWrite = safeInt(gm.cacheCreationTokens);

                g.calls += safeInt(gm.calls);
                g.credits += safeInt(gm.credits);
                g.inputTokens += mIn;
                g.outputTokens += mOut;
                g.thinkingTokens += mThink;
                g.cacheReadTokens += mCacheRead;
                g.cacheCreationTokens += mCacheWrite;
                g.totalTokens += mIn + mCacheRead + mCacheWrite + mOut;
                g.cost += safeCost(gm.estimatedCost);
                const priced = gm.estimatedCost !== undefined && Number.isFinite(gm.estimatedCost) && gm.estimatedCost >= 0;
                g.hasCost ||= priced;
                if (missingPrices?.has(rawName) || (!priced && gm.calls > 0)) {
                    g.incomplete = true;
                    incomplete = true;
                }

                if (Number.isFinite(gm.avgTTFT) && gm.avgTTFT > 0) {
                    const weight = gm.calls > 0 ? gm.calls : 1;
                    g.ttftSum += gm.avgTTFT * weight;
                    g.ttftWeight += weight;
                }
                // Legacy cycles only have a rate. New cycles carry the exact decode-eligible weights.
                const timedOut = safeInt(gm.timedOutputTokens), timedStream = safeInt(gm.timedStreamingSeconds);
                if (timedOut > 0 && timedOut <= mOut && timedStream > 0) {
                    g.speedOutputSum += timedOut;
                    g.speedTimeSum += timedStream;
                } else if (typeof gm.avgGenTokPerSec === 'number' && Number.isFinite(gm.avgGenTokPerSec) && gm.avgGenTokPerSec > 0) {
                    if (mOut > 0) {
                        g.speedOutputSum += mOut;
                        g.speedTimeSum += mOut / gm.avgGenTokPerSec;
                    } else {
                        const weight = gm.calls > 0 ? gm.calls : 1;
                        g.speedFallbackSum += gm.avgGenTokPerSec * weight;
                        g.speedFallbackWeight += weight;
                    }
                }
                const hasTokenRate = typeof gm.tokenCacheHitRate === 'number'
                    && Number.isFinite(gm.tokenCacheHitRate)
                    && gm.tokenCacheHitRate >= 0;
                const hasCacheRead = typeof gm.cacheReadTokens === 'number'
                    && Number.isFinite(gm.cacheReadTokens)
                    && gm.cacheReadTokens >= 0;
                if (hasCacheRead) {
                    const promptTok = mIn + mCacheRead + mCacheWrite;
                    if (promptTok > 0) {
                        const rate = hasTokenRate ? gm.tokenCacheHitRate! : (mCacheRead / promptTok);
                        g.tokenCacheSum += Math.min(1, Math.max(0, rate)) * promptTok;
                        g.tokenCacheWeight += promptTok;
                    } else if (hasTokenRate) {
                        const weight = gm.calls > 0 ? gm.calls : 1;
                        g.tokenCacheSum += Math.min(1, Math.max(0, gm.tokenCacheHitRate!)) * weight;
                        g.tokenCacheWeight += weight;
                    }
                } else if (hasTokenRate) {
                    const weight = mIn > 0 ? mIn : (gm.calls > 0 ? gm.calls : 1);
                    g.tokenCacheSum += Math.min(1, Math.max(0, gm.tokenCacheHitRate!)) * weight;
                    g.tokenCacheWeight += weight;
                } else if (gm.calls > 0 && Number.isFinite(gm.cacheHitRate) && gm.cacheHitRate >= 0) {
                    g.legacyCacheSum += Math.min(1, Math.max(0, gm.cacheHitRate)) * gm.calls;
                    g.legacyCacheWeight += gm.calls;
                }
            }
        }
    }

    if (matchingCycles.length === 0) { return null; }

    // Day-level weighted telemetry summary
    let dayTtftSum = 0, dayTtftWeight = 0;
    let daySpeedOut = 0, daySpeedTime = 0;
    let dayCacheSum = 0, dayCacheWeight = 0;
    let dayLegacyCacheSum = 0, dayLegacyCacheWeight = 0;
    let modelCalls = 0;
    for (const g of Object.values(mergedGM)) {
        modelCalls += g.calls;
        dayTtftSum += g.ttftSum;
        dayTtftWeight += g.ttftWeight;
        daySpeedOut += g.speedOutputSum;
        daySpeedTime += g.speedTimeSum;
        dayCacheSum += g.tokenCacheSum;
        dayCacheWeight += g.tokenCacheWeight;
        dayLegacyCacheSum += g.legacyCacheSum;
        dayLegacyCacheWeight += g.legacyCacheWeight;
    }

    // A mixed archive may retain only some late calls for the selected source.
    // Keep their individual metrics without presenting the subset as the entire day.
    const partialModels = sourceFilter !== 'all' && modelCalls > 0 && modelCalls < calls;
    const avgTTFT = dayTtftWeight > 0 ? dayTtftSum / dayTtftWeight : undefined;
    const avgGenTokPerSec = daySpeedTime > 0 ? daySpeedOut / daySpeedTime : undefined;
    const cacheHitRate = dayCacheWeight > 0
        ? dayCacheSum / dayCacheWeight
        : (dayLegacyCacheWeight > 0 ? dayLegacyCacheSum / dayLegacyCacheWeight : undefined);

    return {
        date: record.date,
        cycles: matchingCycles, hasCost, incomplete,
        cycleCount: matchingCycles.length,
        isLive,
        sources: [...surfaceSet],
        calls,
        credits,
        inputTokens,
        outputTokens,
        thinkingTokens,
        cacheReadTokens,
        cacheCreationTokens,
        totalTokens,
        costUsd,
        ...(partialModels ? { partialModelCalls: modelCalls } : { avgTTFT, avgGenTokPerSec, cacheHitRate }),
        models: mergedGM,
    };
}

function toExportDayRow(day: AggregatedCalendarDay): CalendarExportDayRow {
    const models: Record<string, CalendarExportModelRow> = {};
    for (const [name, g] of Object.entries(day.models)) {
        models[name] = {
            calls: g.calls,
            inputTokens: g.inputTokens,
            outputTokens: g.outputTokens,
            thinkingTokens: g.thinkingTokens,
            cacheReadTokens: g.cacheReadTokens,
            cacheCreationTokens: g.cacheCreationTokens,
            totalTokens: g.totalTokens,
            ...calendarExportCost(g.hasCost ? g.cost : null, g.incomplete),
            credits: g.credits,
        };
    }
    return {
        date: day.date,
        sources: day.sources,
        calls: day.calls,
        cycles: day.cycleCount,
        inputTokens: day.inputTokens,
        outputTokens: day.outputTokens,
        thinkingTokens: day.thinkingTokens,
        cacheReadTokens: day.cacheReadTokens,
        cacheCreationTokens: day.cacheCreationTokens,
        totalTokens: day.totalTokens,
        ...calendarExportCost(day.hasCost ? day.costUsd : null, day.incomplete),
        credits: day.credits,
        avgTTFT: day.avgTTFT,
        avgGenTokPerSec: day.avgGenTokPerSec,
        cacheHitRate: day.cacheHitRate,
        isLive: day.isLive,
        models,
    };
}

function buildUnifiedDayMap(
    store: DailyStore | undefined,
    options: CalendarSharedOptions,
    nowDate: Date,
): {
    filteredDays: Map<string, AggregatedCalendarDay>;
    availableSources: Set<UsageSurface>;
    mergedRaw: Map<string, DailyRecord>;
} {
    const cliRecords = (options.cliDays || []).map(cliDayRecordToDailyRecord);
    const mergedRaw = mergeArchivedAndLiveRecords({
        store,
        liveLedger: options.liveLedger as LiveLedgerSource | null | undefined,
        cliRecords,
        customPricing: options.customPricing,
        now: nowDate,
    });
    if (options.externalRecords?.length) {
        for (const ext of options.externalRecords) {
            const prev = mergedRaw.get(ext.date);
            mergedRaw.set(ext.date, prev
                ? { ...prev, cycles: [...prev.cycles, ...ext.cycles] }
                : ext);
        }
    }

    const sourceFilter: CalendarSourceFilter = options.sourceFilter ?? 'all';
    const filteredDays = new Map<string, AggregatedCalendarDay>();
    const availableSources = new Set<UsageSurface>();

    for (const [date, record] of [...mergedRaw.entries()].sort(([a], [b]) => a.localeCompare(b))) {
        const allAgg = aggregateRecordForSource(record, 'all');
        if (allAgg) {
            for (const s of allAgg.sources) { availableSources.add(s); }
        }
        const filteredAgg = sourceFilter === 'all'
            ? allAgg
            : aggregateRecordForSource(record, sourceFilter);
        if (filteredAgg) {
            filteredDays.set(date, filteredAgg);
        }
    }

    if (options.privacyMasked) {
        const modelKey = maskedOutputKeys([...filteredDays.values()].flatMap(day => Object.keys(day.models)));
        for (const [date, day] of filteredDays) {
            const models = Object.fromEntries(Object.entries(day.models).map(([key, stats]) => [modelKey(key), stats]));
            filteredDays.set(date, { ...day, models });
        }
    }
    return { filteredDays, availableSources, mergedRaw };
}

function calendarQuotaCaps(options: CalendarSharedOptions): QuotaCapUiSummary | null {
    const summary = options.quotaCapSummary !== undefined ? options.quotaCapSummary
        : options.quotaCapEstimator ? buildQuotaCapUiSummary(options.quotaCapEstimator, {
            account: options.account, displayCurrency: options.currency ?? 'USD',
            privacyMask: options.privacyMasked,
        }) : null;
    return summary && options.privacyMasked ? maskQuotaCapOutput(summary) : summary;
}

function computeIntensityLevel(value: number, maxValue: number): 0 | 1 | 2 | 3 | 4 {
    if (!Number.isFinite(value) || value <= 0) { return 0; }
    if (!Number.isFinite(maxValue) || maxValue <= 0) { return 1; }
    const ratio = value / maxValue;
    if (ratio >= 0.75) { return 4; }
    if (ratio >= 0.45) { return 3; }
    if (ratio >= 0.20) { return 2; }
    return 1;
}

function dayMetricValue(day: AggregatedCalendarDay | undefined, metricMode: CalendarMetricMode): number {
    if (!day) { return 0; }
    return metricMode === 'cost' ? day.costUsd : day.totalTokens;
}

const WEEKLY_CHART_WEEKS = 16;

interface WeeklyWindowSpec {
    weekInfos: Array<{ key: string; startDate: string; endDate: string }>;
    rangeStart: string;
    rangeEnd: string;
    spanDays: number;
}

/**
 * Single authoritative 16-ISO-week window resolver shared by BOTH `buildWeeklyChartSection`
 * and `filterDaysForRange` / `buildCalendarExportData` so 16w display and exports match 1:1.
 */
function resolveWeekly16Window(todayDate: Date): WeeklyWindowSpec {
    const todayKey = toLocalDateKey(todayDate);
    const seen = new Set<string>();
    const weekInfos: Array<{ key: string; startDate: string; endDate: string }> = [];
    for (let w = WEEKLY_CHART_WEEKS - 1; w >= 0; w--) {
        const refDate = addLocalDays(todayDate, -w * 7);
        const info = getIsoWeekKey(toLocalDateKey(refDate));
        if (!seen.has(info.key)) {
            seen.add(info.key);
            weekInfos.push(info);
        }
    }
    const rangeStart = weekInfos[0]?.startDate || toLocalDateKey(addLocalDays(todayDate, -(WEEKLY_CHART_WEEKS * 7 - 1)));
    const startD = parseDateKeyLocal(rangeStart);
    const spanDays = startD
        ? Math.max(1, utcDayNumber(todayDate) - utcDayNumber(startD) + 1)
        : WEEKLY_CHART_WEEKS * 7;
    return { weekInfos, rangeStart, rangeEnd: todayKey, spanDays };
}

/**
 * Single authoritative `heatmapWeeks` (default 52w) ISO-Monday-aligned window resolver
 * shared by BOTH `buildHeatmapSection` and `filterDaysForRange` / `buildCalendarExportData`.
 */
function resolveDailyHeatmapWindow(anchorDate: Date, heatmapWeeks: number, capEndKey?: string): {
    startMonday: Date;
    endSunday: Date;
    rangeStart: string;
    rangeEnd: string;
    spanDays: number;
} {
    const anchorDay = anchorDate.getDay() === 0 ? 7 : anchorDate.getDay(); // 1=Mon..7=Sun
    const endSunday = addLocalDays(anchorDate, 7 - anchorDay);
    const startMonday = addLocalDays(endSunday, -(heatmapWeeks * 7 - 1));
    const rangeStart = toLocalDateKey(startMonday);
    const endSundayKey = toLocalDateKey(endSunday);
    const rangeEnd = capEndKey && capEndKey < endSundayKey ? capEndKey : endSundayKey;
    const endD = parseDateKeyLocal(rangeEnd) ?? endSunday;
    const spanDays = Math.max(1, utcDayNumber(endD) - utcDayNumber(startMonday) + 1);
    return { startMonday, endSunday, rangeStart, rangeEnd, spanDays };
}

function filterDaysForRange(
    filteredDays: Map<string, AggregatedCalendarDay>,
    periodMode: CalendarPeriodMode,
    currentYear: number,
    todayDate: Date,
    heatmapWeeks: number,
    explicitSelection?: {
        rangeStart?: string;
        rangeEnd?: string;
        selectedDate?: string;
        exportSelectedDateOnly?: boolean;
        selectedDates?: readonly string[];
    },
): { days: AggregatedCalendarDay[]; rangeStart: string; rangeEnd: string; spanDays: number } {
    const todayKey = toLocalDateKey(todayDate);
    const allSorted = [...filteredDays.values()].sort((a, b) => a.date.localeCompare(b.date));

    // Explicit multi-date selection array: empty array MUST export strictly empty,
    // and when explicit `rangeStart`/`rangeEnd` are also provided, intersect with the range!
    if (explicitSelection?.selectedDates !== undefined) {
        const rawStart = (explicitSelection.rangeStart || '').trim();
        const rawEnd = (explicitSelection.rangeEnd || '').trim();
        const validStart = /^\d{4}-\d{2}-\d{2}$/.test(rawStart) ? rawStart : '';
        const validEnd = /^\d{4}-\d{2}-\d{2}$/.test(rawEnd) ? rawEnd : '';
        if ((rawStart && !validStart) || (rawEnd && !validEnd) || (validStart && validEnd && validStart > validEnd)) {
            return { days: [], rangeStart: validStart, rangeEnd: validEnd, spanDays: 0 };
        }
        const effRangeStart = validStart || validEnd;
        const effRangeEnd = validEnd || validStart;
        const validSet = new Set(
            explicitSelection.selectedDates
                .map(d => (d || '').trim())
                .filter(d => (
                    /^\d{4}-\d{2}-\d{2}$/.test(d)
                    && (!effRangeStart || d >= effRangeStart)
                    && (!effRangeEnd || d <= effRangeEnd)
                )),
        );
        if (validSet.size === 0) {
            return { days: [], rangeStart: '', rangeEnd: '', spanDays: 0 };
        }
        const sortedKeys = [...validSet].sort();
        const matched = allSorted.filter(d => validSet.has(d.date));
        return {
            days: matched,
            rangeStart: sortedKeys[0],
            rangeEnd: sortedKeys[sortedKeys.length - 1],
            spanDays: sortedKeys.length,
        };
    }

    // Explicit single-date selection export: empty or unmatched selection MUST export empty!
    if (explicitSelection?.exportSelectedDateOnly) {
        const cleanSel = (explicitSelection.selectedDate || '').trim();
        if (!cleanSel || !/^\d{4}-\d{2}-\d{2}$/.test(cleanSel)) {
            return { days: [], rangeStart: '', rangeEnd: '', spanDays: 0 };
        }
        const match = filteredDays.get(cleanSel);
        return {
            days: match ? [match] : [],
            rangeStart: cleanSel,
            rangeEnd: cleanSel,
            spanDays: 1,
        };
    }

    // Explicit date range selection: strict inclusive filter with ZERO fallback to all history!
    const hasExplicitRange = Boolean(explicitSelection?.rangeStart || explicitSelection?.rangeEnd);
    if (hasExplicitRange) {
        const startKey = (explicitSelection?.rangeStart || '').trim();
        const endKey = (explicitSelection?.rangeEnd || '').trim();
        const validStart = /^\d{4}-\d{2}-\d{2}$/.test(startKey) ? startKey : '';
        const validEnd = /^\d{4}-\d{2}-\d{2}$/.test(endKey) ? endKey : '';
        if ((startKey && !validStart) || (endKey && !validEnd) || (validStart && validEnd && validStart > validEnd)) {
            return { days: [], rangeStart: validStart, rangeEnd: validEnd, spanDays: 0 };
        }
        const effStart = validStart || validEnd;
        const effEnd = validEnd || validStart;
        const inExplicit = allSorted.filter(d => d.date >= effStart && d.date <= effEnd);
        const sD = parseDateKeyLocal(effStart);
        const eD = parseDateKeyLocal(effEnd);
        const spanDays = sD && eD && eD >= sD ? utcDayNumber(eD) - utcDayNumber(sD) + 1 : 0;
        return { days: inExplicit, rangeStart: effStart, rangeEnd: effEnd, spanDays };
    }

    if (periodMode === 'year') {
        const yearPrefix = `${currentYear}-`;
        const rangeStart = `${currentYear}-01-01`;
        const isCurYear = currentYear === todayDate.getFullYear();
        const rangeEnd = isCurYear ? todayKey : `${currentYear}-12-31`;
        const startD = new Date(currentYear, 0, 1);
        const endD = isCurYear ? todayDate : new Date(currentYear, 11, 31);
        const spanDays = Math.max(1, utcDayNumber(endD) - utcDayNumber(startD) + 1);
        return {
            days: allSorted.filter(d => d.date.startsWith(yearPrefix)),
            rangeStart,
            rangeEnd,
            spanDays,
        };
    }

    if (periodMode === 'monthly') {
        // Last 12 months ending at selected/current month
        const startD = new Date(todayDate.getFullYear(), todayDate.getMonth() - 11, 1);
        const rangeStart = toLocalDateKey(startD);
        const spanDays = Math.max(1, utcDayNumber(todayDate) - utcDayNumber(startD) + 1);
        return {
            days: allSorted.filter(d => d.date >= rangeStart && d.date <= todayKey),
            rangeStart,
            rangeEnd: todayKey,
            spanDays,
        };
    }

    if (periodMode === 'weekly') {
        // Unified 16-ISO-week window matching buildWeeklyChartSection 1:1
        const w16 = resolveWeekly16Window(todayDate);
        return {
            days: allSorted.filter(d => d.date >= w16.rangeStart && d.date <= w16.rangeEnd),
            rangeStart: w16.rangeStart,
            rangeEnd: w16.rangeEnd,
            spanDays: w16.spanDays,
        };
    }

    if (periodMode === 'all') {
        if (allSorted.length === 0) {
            return { days: [], rangeStart: '', rangeEnd: '', spanDays: 0 };
        }
        const rangeStart = allSorted[0].date;
        const rangeEnd = allSorted[allSorted.length - 1].date;
        const sD = parseDateKeyLocal(rangeStart);
        const eD = parseDateKeyLocal(rangeEnd);
        const spanDays = sD && eD && eD >= sD
            ? utcDayNumber(eD) - utcDayNumber(sD) + 1
            : Math.max(1, allSorted.length);
        return { days: allSorted, rangeStart, rangeEnd, spanDays };
    }

    // Default 'daily': unified 52-week (heatmapWeeks) window — strictly NO fallback to allSorted when empty!
    const win = resolveDailyHeatmapWindow(todayDate, heatmapWeeks, todayKey);
    const inWindow = allSorted.filter(d => d.date >= win.rangeStart && d.date <= win.rangeEnd);
    return {
        days: inWindow,
        rangeStart: win.rangeStart,
        rangeEnd: win.rangeEnd,
        spanDays: win.spanDays,
    };
}

/**
 * Shared OWASP-hardened RFC 4180 CSV export builder for Calendar / Usage & Cost (`TOS-12` / `ISS-024`).
 * Uses `escapeCsvCell` from `src/webview-helpers.ts` to neutralize leading `=`, `+`, `-`, `@`, `|`,
 * `\t`, `\r`, `\n`, ASCII control characters, zero-width prefixes, and fullwidth `＝`, `＋`, `－`, `＠`, `｜`.
 */
export function buildSafeUsageExportCsv(
    days: readonly CalendarExportDayRow[],
    meta: CalendarExportMetadata = {},
): string {
    const sorted = [...days].sort((a, b) => a.date.localeCompare(b.date));
    const { preset, ratePerUsd } = resolveCurrencyConfig(meta.currency);
    const localDecimals = preset.standardDecimals === 0 ? 2 : 4;

    const header = [
        'date',
        'sources',
        'is_live',
        'calls',
        'cycles',
        'total_tokens',
        'input_tokens',
        'cache_read_tokens',
        'cache_creation_tokens',
        'output_tokens',
        'thinking_tokens',
        'estimated_cost_usd',
        'currency',
        'estimated_cost_local',
        'credits',
        'cache_hit_rate_pct',
        'avg_ttft_sec',
        'avg_tps',
        'top_models',
    ];

    const rows: string[] = [header.join(',')];

    for (const d of sorted) {
        const totalTokens = d.totalTokens > 0 ? d.totalTokens : computeAdditiveTokens(d);
        const [usd, local] = calendarCsvCosts(d, ratePerUsd, localDecimals);
        const topModels = Object.entries(d.models || {})
            .sort((a, b) => (b[1].totalTokens || 0) - (a[1].totalTokens || 0))
            .slice(0, 5)
            .map(([name, m]) => `${name}:${m.totalTokens || computeAdditiveTokens(m)}`)
            .join('; ');

        const cols = [
            escapeCsvCell(d.date),
            escapeCsvCell((d.sources || ['unknown']).join('|'), true),
            d.isLive ? 'true' : 'false',
            String(d.calls),
            String(d.cycles),
            String(totalTokens),
            String(d.inputTokens),
            String(d.cacheReadTokens),
            String(d.cacheCreationTokens),
            String(d.outputTokens),
            String(d.thinkingTokens),
            usd,
            escapeCsvCell(preset.code),
            local,
            String(d.credits),
            d.cacheHitRate !== undefined && Number.isFinite(d.cacheHitRate) ? (d.cacheHitRate * 100).toFixed(1) : '',
            d.avgTTFT !== undefined && Number.isFinite(d.avgTTFT) && d.avgTTFT > 0 ? d.avgTTFT.toFixed(3) : '',
            d.avgGenTokPerSec !== undefined && Number.isFinite(d.avgGenTokPerSec) && d.avgGenTokPerSec > 0 ? d.avgGenTokPerSec.toFixed(1) : '',
            escapeCsvCell(topModels, true),
        ];
        rows.push(cols.join(','));
    }

    return rows.join('\n') + '\n';
}

export interface QuartileHeatmapThresholds {
    q1: number;
    q2: number;
    q3: number;
}

export function computeQuartileThresholds(values: readonly number[]): QuartileHeatmapThresholds {
    const nonZero = values
        .filter(v => typeof v === 'number' && Number.isFinite(v) && v > 0)
        .sort((a, b) => a - b);
    if (nonZero.length === 0) {
        return { q1: 1, q2: 2, q3: 3 };
    }
    return {
        q1: nonZero[Math.floor(nonZero.length * 0.25)] ?? nonZero[0],
        q2: nonZero[Math.floor(nonZero.length * 0.50)] ?? nonZero[0],
        q3: nonZero[Math.floor(nonZero.length * 0.75)] ?? nonZero[nonZero.length - 1],
    };
}

export function computeQuartileHeatmapLevel(value: number, thresholds: QuartileHeatmapThresholds): 0 | 1 | 2 | 3 | 4 {
    if (!Number.isFinite(value) || value <= 0) { return 0; }
    if (value <= thresholds.q1) { return 1; }
    if (value <= thresholds.q2) { return 2; }
    if (value <= thresholds.q3) { return 3; }
    return 4;
}

export interface Rolling371DaySlot {
    kind: 'day' | 'pad';
    col: number;
    dow: number; // 0 = Monday .. 6 = Sunday
    dayIndex: number | null; // 0..370 for civil days, null for partial-week pads
    dateKey: string | null;
    value: number;
    level: 0 | 1 | 2 | 3 | 4;
    calls: number;
    totalTokens: number;
    costUsd: number;
}

export interface Rolling371HeatmapGrid {
    totalCivilDays: 371;
    weekColumns: 53 | 54;
    leadPadCount: number;
    trailPadCount: number;
    activeDaysCount: number;
    longestStreak: number;
    thresholds: QuartileHeatmapThresholds;
    startDateKey: string;
    endDateKey: string;
    columns: Rolling371DaySlot[][];
}

/**
 * Builds the exact Monday-aligned 371-day (53- or 54-column) quartile heatmap grid.
 * - `53` columns when Day 1 is Monday (`leadPadCount = 0`, `trailPadCount = 0`)
 * - `54` columns when Day 1 is Tue–Sun (`leadPadCount = 1..6`, `trailPadCount = (7 - ((leadPad + 371) % 7)) % 7`)
 * - DST-safe local civil-date arithmetic via `addLocalDays`.
 */
export function buildRolling371HeatmapGrid(
    anchorInput: Date | string,
    dayLookup: ReadonlyMap<string, { totalTokens?: number; calls?: number; costUsd?: number }>,
    metric: UsageHeatmapMetric = 'tokens',
): Rolling371HeatmapGrid {
    const anchorDate = typeof anchorInput === 'string'
        ? (parseDateKeyLocal(anchorInput) ?? new Date())
        : resolveNowDate(anchorInput);

    const civilDays: Array<{
        dayIndex: number;
        dateKey: string;
        dow: number;
        value: number;
        calls: number;
        totalTokens: number;
        costUsd: number;
    }> = [];

    for (let i = 0; i < 371; i++) {
        const dt = addLocalDays(anchorDate, -(370 - i));
        const dateKey = toLocalDateKey(dt);
        const dow = (dt.getDay() + 6) % 7; // 0=Mon..6=Sun
        const rec = dayLookup.get(dateKey);
        const calls = Math.max(0, Number(rec?.calls) || 0);
        const totalTokens = Math.max(0, Number(rec?.totalTokens) || 0);
        const costUsd = Math.max(0, Number(rec?.costUsd) || 0);
        const value = metric === 'calls'
            ? calls
            : metric === 'cost'
                ? costUsd
                : totalTokens;
        civilDays.push({ dayIndex: i, dateKey, dow, value, calls, totalTokens, costUsd });
    }

    const thresholds = computeQuartileThresholds(civilDays.map(d => d.value));
    const leadPadCount = civilDays[0].dow; // 0..6
    const weekColumns = Math.ceil((leadPadCount + 371) / 7) as 53 | 54;
    const trailPadCount = weekColumns * 7 - (leadPadCount + 371);

    let activeDaysCount = 0;
    let longestStreak = 0;
    let curStreak = 0;
    for (const d of civilDays) {
        if (d.value > 0) {
            activeDaysCount += 1;
            curStreak += 1;
            if (curStreak > longestStreak) { longestStreak = curStreak; }
        } else {
            curStreak = 0;
        }
    }

    const columns: Rolling371DaySlot[][] = [];
    for (let w = 0; w < weekColumns; w++) {
        const col: Rolling371DaySlot[] = [];
        for (let dow = 0; dow < 7; dow++) {
            const idx = w * 7 + dow - leadPadCount;
            if (idx < 0 || idx >= 371) {
                col.push({
                    kind: 'pad',
                    col: w,
                    dow,
                    dayIndex: null,
                    dateKey: null,
                    value: 0,
                    level: 0,
                    calls: 0,
                    totalTokens: 0,
                    costUsd: 0,
                });
                continue;
            }
            const cd = civilDays[idx];
            col.push({
                kind: 'day',
                col: w,
                dow: cd.dow,
                dayIndex: cd.dayIndex,
                dateKey: cd.dateKey,
                value: cd.value,
                level: computeQuartileHeatmapLevel(cd.value, thresholds),
                calls: cd.calls,
                totalTokens: cd.totalTokens,
                costUsd: cd.costUsd,
            });
        }
        columns.push(col);
    }

    return {
        totalCivilDays: 371,
        weekColumns,
        leadPadCount,
        trailPadCount,
        activeDaysCount,
        longestStreak,
        thresholds,
        startDateKey: civilDays[0].dateKey,
        endDateKey: civilDays[370].dateKey,
        columns,
    };
}

// Keep the swatch and cell identical across live texture changes. Higher levels use CSS.
export function heatmapTexture(level: number): string {
    return level === 1
        ? '<svg width="100%" height="100%" aria-hidden="true"><rect width="100%" height="100%" fill="url(#acm-pat-ochre)"/></svg>'
        : '';
}

const FULL_WEEKDAYS_EN = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;

/**
 * Renders the v2 371-day Monday-aligned 53–54-column quartile heatmap section:
 * - Exact 371 keyboard-focusable (`tabindex="0"`) civil-day cells (`min-width:24px; min-height:24px`)
 * - 0 focusable blank cells (`<div aria-hidden="true" data-heat-pad="1">` for partial-week pads)
 * - Full weekday `aria-label` (`Monday..Sunday`)
 * - Polarity-neutral legend (`Less [h0..h4] More` — never `"darker = more active"`)
 * - Zero native `title="..."` attributes (uses frozen `calRichTipRawAttrs` popover contract).
 */
export function buildRolling371HeatmapSectionHtml(
    filteredDays: ReadonlyMap<string, { totalTokens?: number; calls?: number; costUsd?: number; isLive?: boolean }>,
    anchorDate: Date | string,
    options: {
        metric?: UsageHeatmapMetric;
        currency?: CurrencyInput;
        selectedDate?: string;
        todayKey?: string;
        language?: Language;
        a11yPatternOverlay?: boolean;
        unpricedModelCount?: number;
        exportScope?: CalendarExportScope;
    } = {},
): string {
    const lang: Language = options.language ?? getLanguage();
    const metric: UsageHeatmapMetric = options.metric ?? 'tokens';
    const currency: CurrencyInput = options.currency ?? 'USD';
    const grid = buildRolling371HeatmapGrid(anchorDate, filteredDays, metric);
    const todayKey = options.todayKey || grid.endDateKey;
    const selectedDate = options.selectedDate || '';

    const monthLabels: string[] = [];
    let lastMonth = -1;
    for (let w = 0; w < grid.weekColumns; w++) {
        const colSlots = grid.columns[w];
        let headerSlot = colSlots.find(s => s.kind === 'day' && s.dateKey?.endsWith('-01'))
            ?? colSlots.find(s => s.kind === 'day');
        let mLbl = '';
        if (headerSlot && headerSlot.dateKey) {
            const mIdx = Number(headerSlot.dateKey.slice(5, 7)) - 1;
            if (mIdx >= 0 && mIdx < 12 && mIdx !== lastMonth) {
                lastMonth = mIdx;
                mLbl = MONTH_NAMES_EN[mIdx];
            }
        }
        if (mLbl) {
            monthLabels.push(`<span class="cal-hm-month-label" style="grid-column:${w + 1}">${esc(mLbl)}</span>`);
        }
    }

    const colHtmlList: string[] = [];
    for (let w = 0; w < grid.weekColumns; w++) {
        const slotHtmlList: string[] = [];
        for (const slot of grid.columns[w]) {
            if (slot.kind === 'pad' || !slot.dateKey || slot.dayIndex === null) {
                slotHtmlList.push(`<div aria-hidden="true" data-heat-pad="1" data-dow="${slot.dow}" class="cal-hm-pad" style="visibility:hidden"></div>`);
                continue;
            }
            const dateStr = slot.dateKey;
            const dayRec = filteredDays.get(dateStr);
            const isTodayCell = dateStr === todayKey;
            const isSelected = Boolean(selectedDate && selectedDate === dateStr);
            const costText = slot.costUsd > 0 ? formatCostValue(slot.costUsd, currency) : '—';
            const wdName = FULL_WEEKDAYS_EN[slot.dow];
            const tipTitle = dayRec?.isLive ? `${dateStr} (${wdName}) · ${'Live'}` : `${dateStr} (${wdName})`;
            const tipBody = dayRec
                ? `${formatTokensCompact(slot.totalTokens)} ${'tokens'} · ${costText} · ${slot.calls} ${'calls'}`
                : 'No recorded activity on this date.';
            const tipMeta = `Quartile intensity level ${slot.level}/4 across 371 days.`;
            const aria = `${dateStr} (${wdName}) · ${dayRec ? `${formatTokensCompact(slot.totalTokens)} tokens · ${costText} · ${slot.calls} ${'calls'}` : 'No activity'}`;
            const cls = `cal-hm-cell${dayRec ? ' has-data' : ''} cal-lvl-${slot.level}${isTodayCell ? ' is-today' : ''}${isSelected ? ' selected' : ''}${metric === 'cost' ? ' is-cost' : ''}`;
            const patInner = heatmapTexture(slot.level);
            slotHtmlList.push(`<button type="button" class="${cls}" ${dayRec ? 'data-action="calendarSelectDate"' : 'disabled'} data-heat-idx="${slot.dayIndex}" data-heat-col="${w}" data-heat-lvl="${slot.level}" data-dow="${slot.dow}" data-cal-date="${esc(dateStr)}" data-cal-level="${slot.level}" aria-pressed="${isSelected}"${calRichTipRawAttrs(`cal-hm-${dateStr}`, tipTitle, tipBody, tipMeta)} aria-label="${esc(aria)}">${patInner}</button>`);
        }
        colHtmlList.push(`<div class="cal-hm-col" data-heat-week-col="${w}">${slotHtmlList.join('')}</div>`);
    }

    const weekdayAxisHtml = [0, 1, 2, 3, 4, 5, 6].map(dow => {
        const shortLbl = DAY_HEADERS_EN[dow];
        const fullLbl = FULL_WEEKDAYS_EN[dow];
        return `<span class="cal-hm-day-label" data-weekday-idx="${dow}" aria-label="${esc(fullLbl)}" style="grid-row:${dow + 1}">${esc(shortLbl)}</span>`;
    }).join('');

    const legendSwatches = ([0, 1, 2, 3, 4] as const).map(lvl => {
        const inner = heatmapTexture(lvl);
        return `<span class="cal-hm-swatch cal-lvl-${lvl}${metric === 'cost' ? ' is-cost' : ''}" data-legend-lvl="${lvl}" aria-hidden="true">${inner}</span>`;
    }).join('');

    const legendTip = calRichTipAttrs(
        'cal-hm-legend',
        '5-Level Quartile Activity Scale',
        'Non-zero days across the 371-day window are bucketed by quartiles (0.25 / 0.50 / 0.75) from Less (0) to More (4).',
        '0 = none · 1 = ≤P25 · 2 = ≤P50 · 3 = ≤P75 · 4 = >P75.',
    );

    const unpricedCount = Math.max(0, Number(options.unpricedModelCount) || 0);
    const ctaBtnHtml = unpricedCount > 0
        ? `<button type="button" id="usageConclCtaBtn" data-cta-mode="price" data-scroll-to="usagePricing" class="cal-export-btn">${escapeHtml(`Price ${unpricedCount} Unpriced ${unpricedCount === 1 ? 'Model' : 'Models'} →`)}</button>`
        : exportControls(options.exportScope ?? {
            source: 'all', start: grid.startDateKey, end: grid.endDateKey,
            range: `${grid.startDateKey} – ${grid.endDateKey}`,
        }, undefined, true);

    return `
        <div class="cal-heatmap-section" data-cal-heatmap="true" data-rolling-371="true" data-week-cols="${grid.weekColumns}" data-civil-days="371">
            <div class="cal-heatmap-head">
                <span class="cal-heatmap-caption">${escapeHtml('371 Monday-Aligned Local Civil Days')} (${grid.activeDaysCount}/371)</span>
                ${ctaBtnHtml}
                <div class="cal-hm-legend" role="group" aria-label="${esc('Activity scale from Less to More')}"${legendTip}>
                    <span class="cal-hm-legend-text">${escapeHtml('Less')}</span>
                    ${legendSwatches}
                    <span class="cal-hm-legend-text">${escapeHtml('More')}</span>
                </div>
            </div>
            <div class="cal-heatmap-scroll" id="usageHeatmapScroller" tabindex="0" role="region" aria-label="${esc('371-day Monday-aligned activity heatmap')}">
                <div class="cal-heatmap-inner">
                    <div class="cal-hm-months" style="--cal-hm-weeks:${grid.weekColumns}">
                        ${monthLabels.join('')}
                    </div>
                    <div class="cal-hm-body">
                        <div class="cal-hm-days">${weekdayAxisHtml}</div>
                        <div class="cal-hm-grid">${colHtmlList.join('')}</div>
                    </div>
                </div>
            </div>
        </div>`;
}

/**
 * Build structured JSON, CSV & Markdown exports for the active Calendar filters & date range.
 * Shared by webview / sidecar export command handlers.
 * Empty selections or ranges with zero matching days strictly export EMPTY (never falling back to all history).
 */
export function buildCalendarExportData(
    store?: DailyStore,
    year?: number,
    month?: number,
    options: CalendarTabOptions = {},
): CalendarExportBundle {
    const nowDate = resolveNowDate(options.now);
    const currentYear = year ?? nowDate.getFullYear();
    const periodMode: CalendarPeriodMode = options.periodMode ?? 'daily';
    const sourceFilter: CalendarSourceFilter = options.sourceFilter ?? 'all';
    const heatmapWeeks = Math.min(53, Math.max(12, Math.floor(options.heatmapWeeks ?? 52)));

    const { filteredDays } = buildUnifiedDayMap(store, options, nowDate);
    const range = filterDaysForRange(filteredDays, periodMode, currentYear, nowDate, heatmapWeeks, options);
    const rows = range.days.map(toExportDayRow);

    const meta: CalendarExportMetadata = {
        exportedAt: nowDate.toISOString(),
        sourceFilter,
        periodMode,
        rangeStart: range.rangeStart,
        rangeEnd: range.rangeEnd,
        spanDays: range.spanDays,
        currency: options.currency ?? 'USD',
        subscription: options.subscription ?? null,
    };

    const resolvedCapSummary = calendarQuotaCaps(options);

    let json = buildCalendarExportJson(rows, meta);
    let markdown = buildCalendarExportMarkdown(rows, meta);
    if (resolvedCapSummary && Object.keys(resolvedCapSummary.pools).length > 0) {
        const poolCapsRecord: Record<string, unknown> = {};
        const mdCapLines: string[] = ['', '## Estimated Quota Pool Caps', ''];
        for (const [poolKey, pool] of Object.entries(resolvedCapSummary.pools)) {
            const p5 = pool.fiveHour.projection;
            const p7 = pool.weekly.projection;
            poolCapsRecord[poolKey] = {
                label: pool.label,
                fiveHour: {
                    impliedCapUsd: p5.impliedCapUsd,
                    impliedRemainingUsd: p5.impliedRemainingUsd,
                    impliedUsedUsd: p5.impliedUsedUsd,
                    formattedCap: p5.formattedCap,
                    formattedRemaining: p5.formattedRemaining,
                    formattedUsed: p5.formattedUsed,
                    provenance: p5.provenance,
                    confidence: p5.confidence,
                    baselineStatus: p5.comparison.status,
                    deltaPct: p5.comparison.deltaPct,
                },
                weekly: {
                    impliedCapUsd: p7.impliedCapUsd,
                    impliedRemainingUsd: p7.impliedRemainingUsd,
                    impliedUsedUsd: p7.impliedUsedUsd,
                    formattedCap: p7.formattedCap,
                    formattedRemaining: p7.formattedRemaining,
                    formattedUsed: p7.formattedUsed,
                    provenance: p7.provenance,
                    confidence: p7.confidence,
                    baselineStatus: p7.comparison.status,
                    deltaPct: p7.comparison.deltaPct,
                },
                disclaimer: QUOTA_CAP_DISCLAIMER_EN,
            };
            mdCapLines.push(
                `- **${pool.label}**: 5h \`${p5.isEstimated ? p5.formattedCap : pool.fiveHour.provenanceLabel}\` (${pool.fiveHour.provenanceLabel}) · 7d \`${p7.isEstimated ? p7.formattedCap : pool.weekly.provenanceLabel}\` (${pool.weekly.provenanceLabel})`,
            );
        }
        mdCapLines.push('', `> ${QUOTA_CAP_DISCLAIMER_EN}`);
        try {
            const parsed = JSON.parse(json) as Record<string, unknown>;
            if (parsed && typeof parsed.summary === 'object' && parsed.summary !== null) {
                (parsed.summary as Record<string, unknown>).quotaPoolCaps = poolCapsRecord;
            }
            json = JSON.stringify(parsed, null, 2);
        } catch {
            // Keep base JSON intact on unexpected parse failure
        }
        markdown = `${markdown}\n${mdCapLines.join('\n')}`;
    }

    return {
        rows,
        meta,
        json,
        csv: buildSafeUsageExportCsv(rows, meta),
        markdown,
    };
}

// ─── Public HTML Builder ─────────────────────────────────────────────────────

/** Public calendar builder, including the opt-in rolling heatmap preview. */
export function buildCalendarTabContent(
    store?: DailyStore,
    year?: number,
    month?: number,
    options: CalendarTabOptions = {},
): string {
    const heatmap: typeof buildHeatmapSection = options.rolling371
        ? (days, anchor, _weeks, metric, currency, selectedDate, todayKey, language, exportScope) =>
            buildRolling371HeatmapSectionHtml(days, anchor, {
                metric: options.heatmapMetric ?? metric,
                currency, selectedDate, todayKey, language,
                a11yPatternOverlay: options.a11yPatternOverlay,
                unpricedModelCount: options.unpricedModelCount, exportScope,
            })
        : buildHeatmapSection;
    return renderCalendar(store, year, month, options, heatmap);
}

/** App and IDE share the standard week-based heatmap. */
export function buildCalendarDashboardContent(
    store?: DailyStore,
    year?: number,
    month?: number,
    options: CalendarRenderOptions = {},
): string {
    return renderCalendar(store, year, month, options, buildHeatmapSection);
}

interface CalendarExportScope {
    source: CalendarSourceFilter;
    range: string;
    start: string;
    end: string;
    dates?: string[];
    cliOnly?: boolean;
    disabled?: boolean;
}

function sourceLabel(source: CalendarSourceFilter): string {
    return source === 'all' ? 'All sources' : source === 'app' ? 'App' : source.toUpperCase();
}

// Capture scope in the DOM. Highlighting a day never mutates the range buttons.
function exportControls(scope: CalendarExportScope, day?: string, csvOnly = false): string {
    const period = day ? 'This day only' : 'Daily totals';
    const label = ['Export', period, sourceLabel(scope.source), day ?? scope.range].join(' · ');
    const selected = day ?? scope.dates?.join(',');
    const attrs = selected !== undefined ? `data-selected-dates="${esc(selected)}"`
        : `data-start-date="${esc(scope.start)}" data-end-date="${esc(scope.end)}"`;
    const state = scope.disabled ? 'Unavailable' : !day && scope.dates?.length === 0 ? '0 rows' : '';
    const buttons = (csvOnly ? ['Csv'] : ['Markdown', 'Csv', 'Json']).map(action => {
        const type = action.toLowerCase();
        const name = action === 'Markdown' ? action : action.toUpperCase();
        const key = csvOnly ? 'id="usageConclCtaBtn" data-cta-mode="export_bill"' : `data-${day ? 'day' : 'cal'}-export="${type}"`;
        const tip = day || csvOnly ? '' : calRichTipRawAttrs('cal-export-' + (type === 'markdown' ? 'md' : type),
            'Export ' + name, label, action === 'Json'
                ? 'Daily totals and model details'
                : 'Daily usage and estimated API cost');
        return `<button type="button" class="cal-export-btn" data-action="calendarExport${action}" ${key}${scope.disabled ? ' disabled' : ''} aria-label="${esc(label)} · ${name}"${tip}>${name}</button>`;
    });
    return `<div class="cal-export-actions" role="group" aria-label="${esc(label)}"
        data-surface-filter="${esc(scope.source)}"${scope.cliOnly ? ' data-cli-only' : ''} ${attrs}>
        <span>${esc(label)}${state ? ' · ' + esc(state) : ''}</span>${buttons.join('')}
    </div>`;
}

function renderCalendar(
    store: DailyStore | undefined,
    year: number | undefined,
    month: number | undefined,
    options: CalendarSharedOptions,
    heatmap: typeof buildHeatmapSection,
): string {
    const lang: Language = options.language ?? getLanguage();

    const hasExternalSources = Boolean(
        options.liveLedger
        || (options.swarmGroupCosts && Object.keys(options.swarmGroupCosts).length > 0)
        || (options.cliDays && options.cliDays.length > 0)
        || (options.externalRecords && options.externalRecords.length > 0),
    );
    if (!store && !hasExternalSources && !options.archiveState) {
        return `
            <section class="card empty">
                <h2>${CALENDAR_ICON} <span>${escapeHtml('Calendar')}</span></h2>
                <p class="empty-desc">${escapeHtml('Daily records are still loading.')}</p><button type="button" class="cal-export-btn" data-cal-retry>${escapeHtml('Refresh')}</button>
                <div class="acm-skel-grid" style="margin-top:12px">${skeletonCard(3, 'Loading daily usage…')}${skeletonCard(3)}</div>
            </section>`;
    }

    const nowDate = resolveNowDate(options.now);
    const todayKey = toLocalDateKey(nowDate);
    const currentYear = year ?? nowDate.getFullYear();
    const currentMonth = month ?? (nowDate.getMonth() + 1);
    const sourceFilter: CalendarSourceFilter = options.sourceFilter ?? 'all';
    const metricMode: CalendarMetricMode = options.metricMode ?? 'tokens';
    const periodMode: CalendarPeriodMode = options.periodMode ?? 'daily';
    const viewMode: CalendarViewMode | undefined = options.viewMode;
    const currency: CurrencyInput = options.currency ?? 'USD';
    const heatmapWeeks = Math.min(53, Math.max(12, Math.floor(options.heatmapWeeks ?? 52)));
    const selectedDate = options.selectedDate || '';

    const cliOnly = sourceFilter === 'cli' && options.canExport && options.cliDays?.length && (options.archiveState || !store);
    const partial = !!options.archiveState && !cliOnly;
    const { filteredDays, availableSources, mergedRaw } = buildUnifiedDayMap(
        options.archiveState ? undefined : store, cliOnly ? { ...options, liveLedger: null } : options, nowDate,
    );
    const todayAgg = filteredDays.get(todayKey);
    const hasLiveToday = Boolean(todayAgg?.isLive);

    const range = filterDaysForRange(filteredDays, periodMode, currentYear, nowDate, heatmapWeeks, options);
    const parts: string[] = [];

    const empty = !partial && !filteredDays.size;
    if (options.archiveState) {
        const message = options.archiveState === 'checking' ? 'Verifying daily history…'
            : 'Daily history unavailable.';
        const note = cliOnly ? 'CLI logs only.'
            : (filteredDays.size ? 'Partial totals. ' : '') + 'Export paused.';
        parts.push(`<div class="req-history"><span id="calArchiveNotice" role="status">${esc(message + ' ' + note)}</span><button type="button" class="cal-export-btn" id="calArchiveRetry" data-cal-retry>${escapeHtml('Refresh')}</button></div>`);
        if (options.archiveState === 'checking' && !filteredDays.size) {
            parts.push(`<div class="acm-skel-grid" style="margin-bottom:12px">${skeletonCard(3, message)}${skeletonCard(3)}</div>`);
        }
    }
    const technical = (options.copyRegister ?? getCopyRegister()) === 'technical';
    const sourceName = sourceLabel(sourceFilter);
    const tokenUnit = technical ? 'Token' : 'Tokens';
    const dates = range.days.map(d => d.date);
    const explicit = options.selectedDates !== undefined || !dates.length;
    const rangeLabel = options.selectedDates !== undefined && dates.length ? dates.join(', ')
        : !range.spanDays ? 'Empty selection'
            : range.rangeStart === range.rangeEnd ? range.rangeStart : `${range.rangeStart} – ${range.rangeEnd}`;
    const exportScope: CalendarExportScope = {
        source: sourceFilter, range: rangeLabel, start: range.rangeStart, end: range.rangeEnd,
        dates: explicit ? dates : undefined, cliOnly: !!cliOnly, disabled: partial || options.canExport === false,
    };

    parts.push(buildControlsAndKpiCard({
        partial, technical, tokenUnit, sourceName, exportsHtml: exportControls(exportScope),
        filteredDays, availableSources, todayKey, hasLiveToday, currentYear, currentMonth,
        sourceFilter, metricMode, periodMode, viewMode, currency
    }));
    if (empty) {
        parts.push(`<details class="card usage-fold" id="calEmpty"><summary>${escapeHtml('No daily records for this source')}
            <small>${escapeHtml('Show calendar')}</small></summary>`);
    }
    // An incomplete archive cannot establish inactive days, range averages, streaks or rankings.
    if (partial) { return parts.join(''); }

    // ── 2. Main Activity Visualization Card (Heatmap / Period Chart / Month Grid / Range Footer / Day Details) ──
    // Note: Redundant legacy "Usage Summary" card removed per D5 (superseded by 4-card KPI header + Range Summary Footer).
    const vizParts: string[] = [];

    if (periodMode === 'daily') {
        if (viewMode !== 'monthGrid') {
            vizParts.push(heatmap(
                filteredDays,
                todayDateOrMonthAnchor(filteredDays, currentYear, currentMonth, nowDate),
                heatmapWeeks,
                metricMode,
                currency,
                selectedDate,
                todayKey,
                lang,
                exportScope,
            ));
        }
        if (viewMode !== 'heatmap') {
            vizParts.push(buildMonthGridSection(
                filteredDays,
                currentYear,
                currentMonth,
                metricMode,
                currency,
                selectedDate,
                todayKey
            ));
        }
    } else if (periodMode === 'weekly') {
        vizParts.push(buildWeeklyChartSection(filteredDays, nowDate, metricMode, currency));
    } else if (periodMode === 'monthly') {
        vizParts.push(buildMonthlyChartSection(filteredDays, nowDate, metricMode, currency));
    } else if (periodMode === 'year') {
        vizParts.push(buildYearChartSection(filteredDays, currentYear, metricMode, currency));
    } else if (periodMode === 'all') {
        vizParts.push(buildAllTimeStripSection(filteredDays, metricMode, currency, todayKey));
    }

    const resolvedCapSummary = calendarQuotaCaps(options);
    const footer = buildRangeSummaryFooter(
        range.days,
        range.spanDays,
        todayKey,
        currency,
        options.subscription ?? null,
        lang,
        resolvedCapSummary, technical, rangeLabel,
    );

    // Day Detail Drawers:
    // Emit drawers for all active days in the current month + selectedDate + todayKey + up to 60 recent active days
    // so both Month Grid clicks and recent Heatmap clicks open instantly without bloating huge 400-day archives.
    const detailDateSet = new Set<string>();
    const monthPrefix = `${currentYear}-${String(currentMonth).padStart(2, '0')}-`;
    for (const date of filteredDays.keys()) {
        if (date.startsWith(monthPrefix)) { detailDateSet.add(date); }
    }
    if (selectedDate && filteredDays.has(selectedDate)) {
        detailDateSet.add(selectedDate);
    }
    if (filteredDays.has(todayKey)) {
        detailDateSet.add(todayKey);
    }
    const recentDates = [...filteredDays.keys()].sort().reverse().slice(0, 60);
    for (const rd of recentDates) { detailDateSet.add(rd); }

    const detailPanels: string[] = [];
    for (const dateStr of [...detailDateSet].sort()) {
        const day = filteredDays.get(dateStr);
        if (day) {
            detailPanels.push(buildDayDetail(day, dateStr, todayKey, currency, metricMode, selectedDate === dateStr, exportControls(exportScope, dateStr), technical, Boolean(options.privacyMasked)));
        }
    }

    const sectionTitleHtml = periodMode === 'daily'
        ? escapeHtml('Daily activity')
        : periodMode === 'weekly'
            ? escapeHtml('Weekly Activity')
            : periodMode === 'monthly'
                ? escapeHtml('Monthly Activity')
                : periodMode === 'year'
                    ? escapeHtml(`${currentYear} Annual Overview`)
                    : escapeHtml('All-Time Cumulative Activity');

    parts.push(`
        <section class="card cal-activity-card" data-cal-period="${periodMode}" data-cal-metric="${metricMode}" data-cal-source="${sourceFilter}">
            <div class="cal-card-head">
                <h2>${CALENDAR_ICON} <span>${sectionTitleHtml}</span></h2>
            </div>
            ${periodMode === 'daily' && !empty ? buildDailyTrend(filteredDays, nowDate, metricMode, currency, selectedDate, tokenUnit) : ''}
            ${vizParts.join('')}
            <div class="cal-details-host">
                ${detailPanels.join('')}
            </div>
            ${footer}
        </section>`);
    if (empty) { parts.push('</details>'); }

    // ── 3. Workspace Project Leaderboard & Swarm Group Cost (Plan C / §5.2.5) ──
    const rangeDateKeys = new Set(range.days.map(d => d.date));
    const rangeRawRecords: DailyRecord[] = [];
    for (const dateKey of rangeDateKeys) {
        const rec = mergedRaw.get(dateKey);
        if (rec) { rangeRawRecords.push(rec); }
    }
    const leaderboard = aggregateWorkspaceLeaderboard({
        records: rangeRawRecords,
        surfaceFilter: sourceFilter,
        swarmGroups: options.swarmGroups,
    });
    const leaderboardHtml = buildWorkspaceLeaderboardCard(leaderboard, currency, lang, options.workspaceDisplayIdentities, metricMode);
    if (leaderboardHtml) {
        parts.push(leaderboardHtml);
    }
    const filteredLeaderboardSwarmCosts = leaderboard.swarmGroupCosts
        ? Object.fromEntries(
            Object.entries(leaderboard.swarmGroupCosts).filter(([, s]) =>
                (s.uniqueCallCount || 0) > 0 || (s.inclusiveGroupCostUsd || 0) > 0 || (s.unpricedCallCount || 0) > 0,
            ),
        )
        : undefined;
    const hasExplicitRange = Boolean(options.rangeStart || options.rangeEnd || options.exportSelectedDateOnly);
    const rangeIncludesToday = options.selectedDates !== undefined
        ? options.selectedDates.some(date => date.trim() === todayKey)
        : (!hasExplicitRange && periodMode === 'all')
            || (range.spanDays > 0 && range.rangeStart <= todayKey && todayKey <= range.rangeEnd);
    const swarmCostHtml = buildSwarmGroupCostCard(
        filteredLeaderboardSwarmCosts, rangeIncludesToday ? options.swarmGroupCosts : undefined,
        currency, lang, Boolean(options.privacyMasked), options.swarmTopology,
    );
    if (swarmCostHtml) {
        parts.push(swarmCostHtml);
    }

    // ── 4. Safe Two-Step Clear History Action ──
    if (!options.archiveState && store && store.totalDays > 0) {
        const confirming = Boolean(options.confirmingClear);
        parts.push(`
            <div class="cal-clear-section" data-cal-clear-wrap="true">
                <button type="button" class="cal-clear-btn" id="clearCalendarBtn"
                    data-action="calendarClearArm" data-confirm-step="arm"
                    aria-expanded="${confirming ? 'true' : 'false'}"
                    aria-controls="calClearConfirmBar">
                    ${ICON.trash} <span>${escapeHtml('Clear all archived days')}</span>
                </button>
                <div class="cal-clear-confirm" id="calClearConfirmBar" role="alertdialog" aria-label="${esc('Confirm clearing calendar history')}"${confirming ? '' : ' hidden'}>
                    <p class="cal-clear-confirm-text">${escapeHtml('Delete archived days for all sources and dates? Today\'s live usage stays. This cannot be undone.')}</p>
                    <div class="cal-clear-confirm-actions">
                        <button type="button" class="cal-clear-confirm-btn" id="confirmClearCalendarBtn"
                            data-action="calendarClearConfirm" data-confirm-step="confirm">
                            <span>${escapeHtml('Delete all archived days')}</span>
                        </button>
                        <button type="button" class="cal-clear-cancel-btn" id="cancelClearCalendarBtn"
                            data-action="calendarClearCancel" data-confirm-step="cancel">
                            <span>${escapeHtml('Keep records')}</span>
                        </button>
                    </div>
                </div>
            </div>`);
    }

    return parts.join('');
}

function todayDateOrMonthAnchor(
    filteredDays: Map<string, AggregatedCalendarDay>,
    currentYear: number,
    currentMonth: number,
    nowDate: Date,
): Date {
    // Anchor heatmap at today when viewing current/past range with data in the last year;
    // if user (or test fixture) only has data in a future month relative to nowDate, anchor to that month end.
    const todayKey = toLocalDateKey(nowDate);
    const yearAgoKey = toLocalDateKey(addLocalDays(nowDate, -365));
    let hasInCurrentWindow = false;
    let maxDateKey = '';
    for (const d of filteredDays.keys()) {
        if (d >= yearAgoKey && d <= todayKey) { hasInCurrentWindow = true; }
        if (!maxDateKey || d > maxDateKey) { maxDateKey = d; }
    }
    if (hasInCurrentWindow || filteredDays.size === 0) {
        return nowDate;
    }
    const lastDayOfSelected = new Date(currentYear, currentMonth, 0);
    const maxD = parseDateKeyLocal(maxDateKey);
    if (maxD && maxD > nowDate) {
        return maxD > lastDayOfSelected ? maxD : lastDayOfSelected;
    }
    return lastDayOfSelected;
}

// ─── Section Builders ────────────────────────────────────────────────────────

function buildControlsAndKpiCard(args: {
    partial: boolean;
    sourceName: string;
    technical: boolean;
    tokenUnit: string;
    exportsHtml: string;
    filteredDays: Map<string, AggregatedCalendarDay>;
    availableSources: Set<UsageSurface>;
    todayKey: string;
    hasLiveToday: boolean;
    currentYear: number;
    currentMonth: number;
    sourceFilter: CalendarSourceFilter;
    metricMode: CalendarMetricMode;
    periodMode: CalendarPeriodMode;
    viewMode?: CalendarViewMode;
    currency: CurrencyInput;
}): string {
    const {
        filteredDays, availableSources, todayKey, hasLiveToday,
        currentYear, currentMonth, sourceFilter, metricMode, periodMode,
        viewMode, currency
    } = args;

    const sourceOptions: Array<{ id: CalendarSourceFilter; en: string }> = [
        { id: 'all', en: 'All' },
        { id: 'app', en: 'App' },
        { id: 'ide', en: 'IDE' },
        { id: 'cli', en: 'CLI' },
    ];

    const periodOptions: Array<{ id: CalendarPeriodMode; en: string }> = [
        { id: 'daily', en: 'Daily' },
        { id: 'weekly', en: 'Weekly' },
        { id: 'monthly', en: 'Monthly' },
        { id: 'year', en: String(currentYear) },
        { id: 'all', en: 'All-Time' },
    ];

    const sourceTips: Record<CalendarSourceFilter, readonly [string, string, string, string]> = {
        all: [
            'All Sources',
            'All sources',
            'Combines Antigravity App, IDE, local CLI usage logs, and legacy unlabeled archive records.',
            'Combines Antigravity App, IDE, local CLI usage logs, and unattributed historical archives.',
        ],
        app: [
            'Antigravity App Source',
            'Antigravity App',
            'Filters history to calls recorded from Antigravity App (Desktop 2.0+ Sidecar).',
            'Filters to calls recorded by Antigravity App (Desktop 2.0+ sidecar plugin).',
        ],
        ide: [
            'Antigravity IDE Source',
            'Antigravity IDE Source',
            'Filters history to calls recorded from the Antigravity IDE extension.',
            'Filters history to calls recorded from the Antigravity IDE extension.',
        ],
        cli: [
            'CLI Usage Logs',
            'CLI Usage Logs',
            'Reads local Antigravity CLI usage logs into Calendar history (the live monitor plugin itself runs only in IDE & App).',
            'Reads local Antigravity CLI usage logs into Calendar history (the live monitor plugin itself runs only in IDE & App).',
        ],
    };

    const sourcePills = sourceOptions.map(opt => {
        const active = sourceFilter === opt.id;
        const st = sourceTips[opt.id];
        const tip = calRichTipAttrs(`cal-src-${opt.id}`, st[0], st[2]);
        return `<button type="button" class="cal-pill-btn${active ? ' is-active' : ''}" data-action="calendarFilterSource" data-cal-source="${opt.id}" aria-pressed="${active ? 'true' : 'false'}"${tip}><span>${escapeHtml(opt.en)}</span></button>`;
    }).join('');

    const tokensMetricTip = calRichTipAttrs(
        'cal-metric-tokens',
        'Tokens Metric (Additive)',
        'Visualizes total additive tokens per day/period across models.',
        'Formula: Fresh Input + Cache Read + Cache Write + Output (Thinking is a subset of Output, never double-counted).',
    );
    const costMetricTip = calRichTipAttrs(
        'cal-metric-cost',
        'API Reference Cost',
        'Visualizes estimated API reference cost using public per-1M token list rates (or your custom rates in Usage & Cost).',
        'Reference estimate only — not your actual subscription billing.',
    );
    const metricPills = `
        <button type="button" class="cal-pill-btn${metricMode === 'tokens' ? ' is-active' : ''}" data-action="calendarSetMetric" data-cal-metric="tokens" aria-pressed="${metricMode === 'tokens' ? 'true' : 'false'}"${tokensMetricTip}><span>${escapeHtml('Tokens')}</span></button>
        <button type="button" class="cal-pill-btn${metricMode === 'cost' ? ' is-active' : ''}" data-action="calendarSetMetric" data-cal-metric="cost" aria-pressed="${metricMode === 'cost' ? 'true' : 'false'}"${costMetricTip}><span>${args.technical ? escapeHtml('API cost') : escapeHtml('Estimate')}</span></button>`;

    const periodPills = periodOptions.map(opt => {
        const active = periodMode === opt.id;
        return `<button type="button" class="cal-pill-btn${active ? ' is-active' : ''}" data-action="calendarSetPeriod" data-cal-period="${opt.id}" aria-pressed="${active ? 'true' : 'false'}"><span>${escapeHtml(opt.en)}</span></button>`;
    }).join('');

    const viewToggleHtml = periodMode === 'daily' ? `
        <div class="cal-control-group" role="group" aria-label="${esc('Daily view mode')}">
            ${([['both', 'Both'], ['heatmap', 'Heatmap'], ['monthGrid', 'Month']] as const).map(([id, en]) => {
                const active = (viewMode ?? 'both') === id;
                return `<button type="button" class="cal-pill-btn${active ? ' is-active' : ''}" data-action="calendarSetView" data-cal-view="${id}" aria-pressed="${active}">${escapeHtml(en)}</button>`;
            }).join('')}
        </div>` : '';

    // ── Compute 4 KPI Cards: Total, Today, This Month, This Year ──
    const monthPrefix = `${currentYear}-${String(currentMonth).padStart(2, '0')}-`;
    const yearPrefix = `${currentYear}-`;

    const acc = () => ({ tokens: 0, costUsd: 0, hasCost: false, incomplete: false, costDays: 0, calls: 0, days: 0 });
    const kpiTotal = acc();
    const kpiToday = acc();
    const kpiMonth = acc();
    const kpiYear = acc();

    const addDay = (target: ReturnType<typeof acc>, d: AggregatedCalendarDay) => {
        target.tokens += d.totalTokens;
        target.costUsd += d.costUsd;
        target.hasCost ||= d.hasCost;
        if (d.hasCost) { target.costDays++; }
        target.incomplete ||= d.incomplete;
        target.calls += d.calls;
        target.days++;
    };

    for (const d of filteredDays.values()) {
        addDay(kpiTotal, d);
        if (d.date === todayKey) { addDay(kpiToday, d); }
        if (d.date.startsWith(monthPrefix)) { addDay(kpiMonth, d); }
        if (d.date.startsWith(yearPrefix)) { addDay(kpiYear, d); }
    }

    const today = filteredDays.get(todayKey);
    const todayCacheStr = today?.cacheHitRate !== undefined
        && Object.values(today.models).some(model => model.tokenCacheWeight > 0)
        ? formatCachePercent(today.cacheHitRate) : '';

    const livePillTip = calRichTipAttrs(
        'cal-live-today-pill',
        'Live Today Merge',
        'Today\'s active session telemetry is merged live atop archived history so you see Day 1 and current-day progress immediately.',
        'Deduplicated automatically across quota resets and midnight rollovers — never double-counted.',
    );
    const livePillHtml = hasLiveToday
        ? `<span class="cal-live-pill" role="status"${livePillTip}><span class="cal-live-dot" aria-hidden="true"></span><span>${escapeHtml('Live Today')}</span></span>`
        : '';

    const unknownNoticeHtml = sourceFilter === 'all' && availableSources.has('unknown')
        ? `<p class="cal-source-note">${escapeHtml('Legacy records without a surface tag are included under All (labeled Unlabeled).')}</p>`
        : '';

    const kpiAvgTip = (scope: 'total' | 'month' | 'year', daysCount: number) => calRichTipAttrs(
        `cal-kpi-meta-${scope}`,
        'Active Day Avg (KPI)',
        `The per-day figure here divides total tokens by active days with usage (${daysCount}d), excluding idle days.`,
        'Compare with "Calendar Daily Avg" in the summary footer below, which divides by every calendar day in the range.',
    );
    const kpiTodayTip = calRichTipAttrs(
        'cal-kpi-meta-today',
        'Today\'s Calls & Cache',
        'Total GM model calls today and prompt cache hit ratio across today\'s prompt tokens.',
        'Cache hit % = Cache Read ÷ (Fresh Input + Cache Read + Cache Write).',
    );

    // Share only a state that applies to every populated period. Missing records
    // and explicit zero amounts keep their own display and never imply a gap.
    const periods = [kpiToday, kpiMonth, kpiYear, kpiTotal].filter(k => k.days);
    const coverage = periods.length > 1 && periods.every(k => k.incomplete && k.hasCost)
        ? escapeHtml('All estimates are partial totals.')
        : periods.length > 1 && periods.every(k => !k.hasCost)
            ? escapeHtml('No estimates for these records.') : '';
    const card = (key: 'today' | 'month' | 'year' | 'total', label: string, k: ReturnType<typeof acc>) => {
        const cost = recordedCost(k, currency);
        const tokens = formatTokensCompact(k.tokens);
        const primary = metricMode === 'cost' ? esc(cost) : tokens;
        const secondary = metricMode === 'cost' ? tokens + ' ' + escapeHtml('tokens') : esc(cost);
        const notes: string[] = [];
        if (k.incomplete && !coverage) {
            notes.push(k.hasCost ? escapeHtml('Partial total') : escapeHtml('No estimate'));
        }
        if (k.hasCost && k.costDays < k.days) {
            notes.push(escapeHtml(`${k.costDays}/${k.days} days with amounts`));
        }
        const describedBy = [args.partial && 'calArchiveNotice', k.days && coverage && 'calCostCoverage'].filter(Boolean).join(' ');
        const meta = key === 'today'
            ? todayCacheStr ? ` · ${escapeHtml('Cache')} ${esc(todayCacheStr)}` : ''
            : k.days ? ` · ${k.days}${escapeHtml('d')} · ${formatTokensCompact(Math.round(k.tokens / k.days))}/${escapeHtml('active day')}` : '';
        return `<article class="cal-kpi-card" data-cal-kpi="${key}"${describedBy ? ` aria-describedby="${describedBy}"` : ''}>
            <div class="cal-kpi-label">${label}</div>
            <div class="cal-kpi-val">${args.partial && !k.days ? '—' : primary}</div>
            ${k.days ? `<div class="cal-kpi-sub">${secondary}</div>
            ${notes.length ? `<div class="cal-cost-note">${notes.join(' · ')}</div>` : ''}
            <div class="cal-kpi-meta"${key === 'today' ? kpiTodayTip : kpiAvgTip(key, k.days)}>${k.calls} ${escapeHtml('calls')}${meta}</div>`
                : `<div class="cal-kpi-meta">${args.partial ? escapeHtml('Unknown') : escapeHtml('No records')}</div>`}
        </article>`;
    };

    return `
        <section class="card cal-dashboard-card">
            <div class="cal-dashboard-title-row">
                <h2>${CALENDAR_ICON} <span>${escapeHtml('Usage ledger')} · ${esc(args.sourceName)}</span></h2>
                ${livePillHtml}
                <button type="button" class="cal-export-btn" data-scroll-to="slot-pricing">${escapeHtml('Monthly costs & prices')}</button>
            </div>
            <p class="cal-source-note">${todayKey} · ${escapeHtml('Coverage differs from Requests. Costs use API rates.')}</p>
            <div class="cal-controls-bar">
                <div class="cal-control-group" role="group" aria-label="${esc('Data source filter')}">
                    ${sourcePills}
                </div>
                <div class="cal-control-group" role="group" aria-label="${esc('Display metric')}">
                    ${metricPills}
                </div>
                <div class="cal-control-group" role="group" aria-label="${esc('Time period')}">
                    ${periodPills}
                </div>
                ${viewToggleHtml}
            </div>
            ${unknownNoticeHtml}
            ${coverage ? `<div id="calCostCoverage" class="cal-cost-note">${coverage}</div>` : ''}

            <div class="cal-kpi-grid">
                ${card('today', escapeHtml('Today'), kpiToday)}
                ${card('month', monthPrefix === todayKey.slice(0, 8) ? escapeHtml('This Month') : monthPrefix.slice(0, 7), kpiMonth)}
                ${card('year', yearPrefix === todayKey.slice(0, 5) ? escapeHtml('This Year') : String(currentYear), kpiYear)}
                ${card('total', escapeHtml('Total'), kpiTotal)}
            </div>
            ${args.exportsHtml}
            <div class="cal-source-note">${escapeHtml('Selecting a date keeps this range. Export one day in its details. JSON includes models.')}</div>
        </section>`;
}

function buildDailyTrend(
    days: Map<string, AggregatedCalendarDay>, now: Date, metric: CalendarMetricMode,
    currency: CurrencyInput, selected: string,
    tokenUnit: string,
): string {
    const week = Array.from({ length: 7 }, (_, i) => {
        const date = toLocalDateKey(addLocalDays(now, i - 6));
        const day = days.get(date);
        return { date, day, value: (metric === 'cost' ? day?.costUsd : day?.totalTokens) ?? 0 };
    });
    if (!week.some(d => d.day)) { return ''; }
    const peak = Math.max(...week.map(d => d.value));
    const columns = week.map(({ date, day, value }) => {
        const label = day ? (metric === 'cost' ? recordedCost(day, currency) : formatTokensCompact(value)) : '—';
        const body = day ? `${formatTokensCompact(day.totalTokens)} ${'tokens'} · ${recordedCost(day, currency)} · ${day.calls} ${'calls'}` : 'No activity';
        const attrs = day ? `data-action="calendarSelectDate"${calRichTipRawAttrs('trend-' + date, date, body)}` : 'disabled';
        return `<button type="button" class="cal-trend-day${date === selected ? ' selected' : ''}" data-cal-date="${date}" aria-pressed="${date === selected}" ${attrs} aria-label="${esc(date + ' · ' + body)}">
            <span>${esc(label)}</span><span class="cal-trend-track"><i style="height:${peak ? (value / peak * 100).toFixed(2) : 0}%"></i></span>
            <span>${date.slice(5).replace('-', '/')}</span></button>`;
    });
    return `<div class="cal-trend"><div class="cal-heatmap-head">${escapeHtml('Last 7 days')} · ${metric === 'cost' ? escapeHtml('API cost') : escapeHtml('Tokens')}
        <span>${escapeHtml('Select a day for details')}</span></div>
        <div class="cal-trend-grid">${columns.join('')}</div></div>`;
}

function buildHeatmapSection(
    filteredDays: Map<string, AggregatedCalendarDay>,
    anchorDate: Date,
    weeks: number,
    metricMode: CalendarMetricMode,
    currency: CurrencyInput,
    selectedDate: string,
    todayKey: string,
    lang: Language,
    _exportScope?: CalendarExportScope,
): string {
    // Align heatmap end to Sunday of anchorDate's ISO week via the shared window resolver
    const { startMonday } = resolveDailyHeatmapWindow(anchorDate, weeks);

    // Find max value across visible weeks for 5-level scaling
    let maxVal = 0;
    const gridDates: string[] = [];
    for (let i = 0; i < weeks * 7; i++) {
        const dKey = toLocalDateKey(addLocalDays(startMonday, i));
        gridDates.push(dKey);
        const val = dayMetricValue(filteredDays.get(dKey), metricMode);
        if (val > maxVal) { maxVal = val; }
    }

    // Build month labels along top columns
    const monthLabels: string[] = [];
    let lastMonth = -1;
    for (let w = 0; w < weeks; w++) {
        const colDate = addLocalDays(startMonday, w * 7);
        const m = colDate.getMonth();
        if (m !== lastMonth && (w > 0 || addLocalDays(colDate, 7).getMonth() === m)) {
            const mText = MONTH_NAMES_EN[m];
            monthLabels.push(`<span class="cal-hm-month-label" style="grid-column:${w + 1}">${esc(mText)}</span>`);
            lastMonth = m;
        }
    }

    // Build columns (each column = 7 rows Mon..Sun)
    const cells: string[] = [];
    for (let w = 0; w < weeks; w++) {
        const colCells: string[] = [];
        for (let r = 0; r < 7; r++) {
            const idx = w * 7 + r;
            const dateStr = gridDates[idx];
            const day = filteredDays.get(dateStr);
            const isFuture = dateStr > todayKey && !day;
            const isTodayCell = dateStr === todayKey;
            const isSelected = Boolean(selectedDate && selectedDate === dateStr);

            if (day) {
                const level = computeIntensityLevel(dayMetricValue(day, metricMode), maxVal);
                const costText = recordedCost(day, currency);
                const tip = `${dateStr} · ${formatTokensCompact(day.totalTokens)} ${'tokens'} · ${costText} · ${day.calls} ${'calls'}${day.isLive ? ` · ${'Live'}` : ''}`;
                const tipTitle = day.isLive ? `${dateStr} · ${'Live'}` : dateStr;
                const tipBody = `${formatTokensCompact(day.totalTokens)} ${'tokens'} · ${costText} · ${day.calls} ${'calls'}`;
                const tipMeta = `Intensity level ${level}/4 (relative to visible peak) · Click to view breakdown.`;
                const cls = `cal-hm-cell has-data cal-lvl-${level}${isTodayCell ? ' is-today' : ''}${isSelected ? ' selected' : ''}${metricMode === 'cost' ? ' is-cost' : ''}`;
                colCells.push(`<button type="button" class="${cls}" data-action="calendarSelectDate" data-cal-date="${esc(dateStr)}" data-cal-level="${level}" aria-pressed="${isSelected}"${calRichTipRawAttrs(`cal-hm-${dateStr}`, tipTitle, tipBody, tipMeta)} aria-label="${esc(tip)}">${heatmapTexture(level)}</button>`);
            } else {
                const emptyTip = `${dateStr} · ${'No activity'}`;
                const emptyBody = isFuture
                    ? 'Future date — no recorded activity.'
                    : 'No recorded activity on this date.';
                const emptyMeta = 'Relative intensity level 0/4.';
                const cls = `cal-hm-cell cal-lvl-0${isTodayCell ? ' is-today' : ''}${isFuture ? ' is-future' : ''}`;
                colCells.push(`<span class="${cls}" role="img" data-cal-date="${esc(dateStr)}" data-cal-level="0"${calRichTipRawAttrs(`cal-hm-${dateStr}`, dateStr, emptyBody, emptyMeta)} aria-label="${esc(emptyTip)}"></span>`);
            }
        }
        cells.push(`<div class="cal-hm-col">${colCells.join('')}</div>`);
    }

    const legendCells = [0, 1, 2, 3, 4]
        .map(lvl => `<span class="cal-hm-swatch cal-lvl-${lvl}${metricMode === 'cost' ? ' is-cost' : ''}" aria-hidden="true">${heatmapTexture(lvl)}</span>`)
        .join('');
    const legendTip = calRichTipAttrs(
        'cal-hm-legend',
        '5-Level Relative Intensity Scale',
        'Each square\'s level (0–4) is scaled relative to the highest-activity day in the visible heatmap window from Less to More.',
        '0 = none · 1 = <20% · 2 = 20–44% · 3 = 45–74% · 4 = ≥75% of peak.',
    );

    const dayAxisLabels = [0, 2, 4].map(idx => {
        const label = DAY_HEADERS_EN[idx];
        const fullWeekday = FULL_WEEKDAYS_EN[idx];
        return `<span class="cal-hm-day-label" aria-label="${esc(fullWeekday)}" style="grid-row:${idx + 1}">${esc(label)}</span>`;
    }).join('');

    return `
        <div class="cal-heatmap-section" data-cal-heatmap="true">
            <div class="cal-heatmap-head">
                <span class="cal-heatmap-caption">${escapeHtml(`${weeks} weeks · relative to peak`)}</span>
                <div class="cal-hm-legend" role="group" aria-label="${esc('Activity intensity scale')}"${legendTip}>
                    <span class="cal-hm-legend-text">${escapeHtml('Less')}</span>
                    ${legendCells}
                    <span class="cal-hm-legend-text">${escapeHtml('More')}</span>
                </div>
            </div>
            <div class="cal-heatmap-scroll" tabindex="0" role="region" aria-label="${esc(`${weeks}-week activity heatmap`)}">
                <div class="cal-heatmap-inner">
                    <div class="cal-hm-months" style="--cal-hm-weeks:${weeks}">
                        ${monthLabels.join('')}
                    </div>
                    <div class="cal-hm-body">
                        <div class="cal-hm-days" aria-hidden="true">${dayAxisLabels}</div>
                        <div class="cal-hm-grid">${cells.join('')}</div>
                    </div>
                </div>
            </div>
        </div>`;
}

function buildMonthGridSection(
    filteredDays: Map<string, AggregatedCalendarDay>,
    year: number,
    month: number,
    metricMode: CalendarMetricMode,
    currency: CurrencyInput,
    selectedDate: string,
    todayKey: string
): string {
    const { daysInMonth, startDay } = getMonthGrid(year, month);
    const prefix = `${year}-${String(month).padStart(2, '0')}-`;

    let maxMonthVal = 0;
    for (const [date, day] of filteredDays) {
        if (!date.startsWith(prefix)) { continue; }
        const v = dayMetricValue(day, metricMode);
        if (v > maxMonthVal) { maxMonthVal = v; }
    }

    const monthLabel = escapeHtml(`${MONTH_NAMES_EN[month - 1]} ${year}`);

    const headerCells = DAY_HEADERS_EN
        .map((enDay, idx) => `<div class="cal-header-cell">${escapeHtml(enDay)}</div>`)
        .join('');

    const cells: string[] = [];
    for (let i = 0; i < startDay; i++) {
        cells.push('<div class="cal-cell empty-cell" aria-hidden="true"></div>');
    }

    for (let dayNum = 1; dayNum <= daysInMonth; dayNum++) {
        const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
        const dayData = filteredDays.get(dateStr);
        const todayClass = dateStr === todayKey ? ' today' : '';
        const selectedClass = selectedDate === dateStr ? ' selected' : '';

        if (dayData) {
            const level = computeIntensityLevel(dayMetricValue(dayData, metricMode), maxMonthVal);
            const highActivity = dayData.calls > 20 || dayData.costUsd > 0.5 || level >= 3;
            const costText = recordedCost(dayData, currency);
            const tooltip = `${dateStr} · ${formatTokensCompact(dayData.totalTokens)} ${'tokens'} · ${costText} · ${dayData.calls} ${'calls'}${dayData.isLive ? ` · ${'Live'}` : ''}`;
            const tipTitle = dayData.isLive ? `${dateStr} · ${'Live'}` : dateStr;
            const tipBody = `${formatTokensCompact(dayData.totalTokens)} ${'tokens'} · ${costText} · ${dayData.calls} ${'calls'}`;
            const tipMeta = highActivity
                ? `High-activity day (calls > 20, API cost > $0.50, or level ≥ 3; currently level ${level}/4) · Click for details.`
                : `Activity level ${level}/4 (standard dot) · Click for full breakdown.`;
            const miniVal = metricMode === 'cost'
                ? costText
                : formatTokensCompact(dayData.totalTokens);
            cells.push(`
                <button type="button" class="cal-cell has-data cal-cell-lvl-${level}${todayClass}${selectedClass}${metricMode === 'cost' ? ' is-cost' : ''}" data-cal-date="${esc(dateStr)}" data-cal-level="${level}" aria-pressed="${!!selectedClass}"${calRichTipRawAttrs(`cal-grid-${dateStr}`, tipTitle, tipBody, tipMeta)} aria-label="${esc(tooltip)}">
                    <span class="cal-day-num">${dayNum}</span>
                    <span class="cal-cell-mini">${esc(miniVal)}</span>
                    <span class="cal-dot${highActivity ? ' high-activity' : ''}" aria-hidden="true"></span>
                </button>`);
        } else {
            cells.push(`<div class="cal-cell${todayClass}"><span class="cal-day-num">${dayNum}</span></div>`);
        }
    }

    const prevMonth = month === 1 ? 12 : month - 1;
    const prevYear = month === 1 ? year - 1 : year;
    const nextMonth = month === 12 ? 1 : month + 1;
    const nextYear = month === 12 ? year + 1 : year;
    const monthDotTip = calRichTipAttrs(
        'cal-month-dot-legend',
        'Month Grid Dots & Intensity',
        'Each date with recorded usage shows a dot; a highlighted high-activity dot marks heavy usage days.',
        'High-activity rule: calls > 20, API cost > $0.50, or relative level ≥ 3.',
    );

    return `
        <div class="cal-month-section">
            <div class="cal-nav">
                <button type="button" class="cal-nav-btn" aria-label="${esc('Previous month')}" data-cal-nav="prev" data-cal-year="${prevYear}" data-cal-month="${prevMonth}">
                    ${CHEVRON_LEFT}
                </button>
                <span class="cal-month-label"${monthDotTip}>${monthLabel}</span>
                <button type="button" class="cal-nav-btn" aria-label="${esc('Next month')}" data-cal-nav="next" data-cal-year="${nextYear}" data-cal-month="${nextMonth}">
                    ${CHEVRON_RIGHT}
                </button>
            </div>
            <div class="cal-grid">
                ${headerCells}
                ${cells.join('')}
            </div>
        </div>`;
}

interface PeriodBarDatum {
    hasCost?: boolean;
    key: string;
    label: string;
    sublabel: string;
    tokens: number;
    costUsd: number;
    calls: number;
    activeDays: number;
    jumpYear?: number;
    jumpMonth?: number;
    jumpDate?: string;
}

function buildPeriodBarsHtml(
    chartKind: 'weekly' | 'monthly' | 'year',
    bars: readonly PeriodBarDatum[],
    metricMode: CalendarMetricMode,
    currency: CurrencyInput,
    emptyTextHtml: string
): string {
    const hasAny = bars.some(b => b.activeDays > 0);
    if (!hasAny) {
        return `<p class="cal-summary-empty">${emptyTextHtml}</p>`;
    }

    const metricVal = (b: PeriodBarDatum) => metricMode === 'cost' ? b.costUsd : b.tokens;
    let maxVal = 0;
    let peakBar: PeriodBarDatum | null = null;
    for (const b of bars) {
        const v = metricVal(b);
        if (v > maxVal) {
            maxVal = v;
            peakBar = b;
        }
    }

    const rows = bars.map(b => {
        const v = metricVal(b);
        const pct = maxVal > 0 ? (v / maxVal) * 100 : 0;
        const isPeak = peakBar && peakBar.key === b.key && v > 0;
        const valText = !b.activeDays ? '—' : metricMode === 'cost' ? recordedCost(b, currency) : formatTokensCompact(b.tokens);
        const secondaryText = !b.activeDays ? 'No records' : metricMode === 'cost'
            ? `${formatTokensCompact(b.tokens)} · ${b.calls} ${'calls'}`
            : `${recordedCost(b, currency)} · ${b.calls} ${'calls'}`;
        const costStr = recordedCost(b, currency);
        const tip = `${b.label} (${b.sublabel}) · ${formatTokensCompact(b.tokens)} ${'tokens'} · ${costStr} · ${b.calls} ${'calls'}`;
        const tipTitle = `${b.label} (${b.sublabel})`;
        const tipBody = `${formatTokensCompact(b.tokens)} ${'tokens'} · ${costStr} · ${b.calls} ${'calls'} · ${b.activeDays} ${'active days'}`;

        const jumpAttrs = b.jumpYear && b.jumpMonth
            ? ` data-cal-nav="jump" data-cal-year="${b.jumpYear}" data-cal-month="${b.jumpMonth}"`
            : (b.jumpDate ? ` data-action="calendarJumpDate" data-cal-date="${esc(b.jumpDate)}"` : '');
        const tipMeta = jumpAttrs
            ? 'Click to jump to this period in Daily view · Bar width scales to peak period.'
            : 'No recorded activity in this period.';
        const tag = jumpAttrs ? 'button type="button"' : 'div';
        const closeTag = jumpAttrs ? 'button' : 'div';

        const ariaLabelAttr = jumpAttrs ? ` aria-label="${esc(tip)}"` : '';

        return `
            <${tag} class="cal-bar-row${isPeak ? ' is-peak' : ''}${jumpAttrs ? ' is-interactive' : ''}"${jumpAttrs}${calRichTipRawAttrs(`cal-bar-${chartKind}-${calSlugKey(b.key)}`, tipTitle, tipBody, tipMeta)}${ariaLabelAttr}>
                <span class="cal-bar-label">
                    <span class="cal-bar-title">${esc(b.label)}</span>
                    <span class="cal-bar-sub">${esc(b.sublabel)}</span>
                </span>
                <span class="cal-bar-track" aria-hidden="true">
                    <span class="cal-bar-fill${metricMode === 'cost' ? ' is-cost' : ''}" style="width:${pct}%"></span>
                </span>
                <span class="cal-bar-val">
                    <span class="cal-bar-primary">${esc(valText)}</span>
                    <span class="cal-bar-secondary">${esc(secondaryText)}</span>
                </span>
            </${closeTag}>`;
    }).join('');

    const peakCallout = peakBar ? `
        <div class="cal-peak-banner">
            <span class="cal-peak-label">${escapeHtml('Peak Period')}:</span>
            <strong class="cal-peak-val">${esc(peakBar.label)} (${esc(peakBar.sublabel)})</strong>
            <span class="cal-peak-meta">${formatTokensCompact(peakBar.tokens)} ${escapeHtml('tokens')}${peakBar.costUsd > 0 ? ` · ${esc(formatCostValue(peakBar.costUsd, currency))}` : ''}</span>
        </div>` : '';

    return `${peakCallout}<div class="cal-bar-chart">${rows}</div>`;
}

function buildWeeklyChartSection(
    filteredDays: Map<string, AggregatedCalendarDay>,
    nowDate: Date,
    metricMode: CalendarMetricMode,
    currency: CurrencyInput
): string {
    // Shares resolveWeekly16Window() with filterDaysForRange / buildCalendarExportData
    // so the 16-week display bars and 16-week CSV/JSON/Markdown exports match 1:1.
    const w16 = resolveWeekly16Window(nowDate);
    const buckets = new Map<string, PeriodBarDatum>();
    const orderedKeys: string[] = [];

    for (const info of w16.weekInfos) {
        orderedKeys.push(info.key);
        buckets.set(info.key, {
            key: info.key,
            label: info.key,
            sublabel: `${info.startDate.slice(5)}–${info.endDate.slice(5)}`,
            tokens: 0,
            costUsd: 0,
            calls: 0,
            activeDays: 0,
        });
    }

    for (const day of filteredDays.values()) {
        if (day.date < w16.rangeStart || day.date > w16.rangeEnd) { continue; }
        const info = getIsoWeekKey(day.date);
        const bucket = buckets.get(info.key);
        if (!bucket) { continue; }
        bucket.tokens += day.totalTokens;
        bucket.costUsd += day.costUsd;
        bucket.hasCost ||= day.hasCost;
        bucket.calls += day.calls;
        bucket.activeDays++;
        if (!bucket.jumpDate || day.totalTokens > 0) {
            bucket.jumpDate = day.date;
        }
    }

    const bars = orderedKeys.map(k => buckets.get(k)!);
    return `<div class="cal-period-chart" data-cal-chart="weekly">${buildPeriodBarsHtml(
        'weekly',
        bars,
        metricMode,
        currency,
        escapeHtml('No weekly activity recorded in the last 16 weeks.')
    )}</div>`;
}

function buildMonthlyChartSection(
    filteredDays: Map<string, AggregatedCalendarDay>,
    nowDate: Date,
    metricMode: CalendarMetricMode,
    currency: CurrencyInput
): string {
    const bars: PeriodBarDatum[] = [];
    const byYm = new Map<string, PeriodBarDatum>();

    for (let i = 11; i >= 0; i--) {
        const d = new Date(nowDate.getFullYear(), nowDate.getMonth() - i, 1);
        const y = d.getFullYear();
        const m = d.getMonth() + 1;
        const ym = `${y}-${String(m).padStart(2, '0')}`;
        const datum: PeriodBarDatum = {
            key: ym,
            label: ym,
            sublabel: MONTH_NAMES_EN[m - 1],
            tokens: 0,
            costUsd: 0,
            calls: 0,
            activeDays: 0,
            jumpYear: y,
            jumpMonth: m,
        };
        bars.push(datum);
        byYm.set(ym, datum);
    }

    for (const day of filteredDays.values()) {
        const bucket = byYm.get(day.date.slice(0, 7));
        if (!bucket) { continue; }
        bucket.tokens += day.totalTokens;
        bucket.costUsd += day.costUsd;
        bucket.hasCost ||= day.hasCost;
        bucket.calls += day.calls;
        bucket.activeDays++;
    }

    return `<div class="cal-period-chart" data-cal-chart="monthly">${buildPeriodBarsHtml(
        'monthly',
        bars,
        metricMode,
        currency,
        escapeHtml('No monthly activity recorded in the last 12 months.')
    )}</div>`;
}

function buildYearChartSection(
    filteredDays: Map<string, AggregatedCalendarDay>,
    year: number,
    metricMode: CalendarMetricMode,
    currency: CurrencyInput
): string {
    const bars: PeriodBarDatum[] = [];
    const byYm = new Map<string, PeriodBarDatum>();

    for (let m = 1; m <= 12; m++) {
        const ym = `${year}-${String(m).padStart(2, '0')}`;
        const datum: PeriodBarDatum = {
            key: ym,
            label: `${MONTH_NAMES_EN[m - 1]} ${year}`,
            sublabel: ym,
            tokens: 0,
            costUsd: 0,
            calls: 0,
            activeDays: 0,
            jumpYear: year,
            jumpMonth: m,
        };
        bars.push(datum);
        byYm.set(ym, datum);
    }

    for (const day of filteredDays.values()) {
        const bucket = byYm.get(day.date.slice(0, 7));
        if (!bucket) { continue; }
        bucket.tokens += day.totalTokens;
        bucket.costUsd += day.costUsd;
        bucket.hasCost ||= day.hasCost;
        bucket.calls += day.calls;
        bucket.activeDays++;
    }

    return `<div class="cal-period-chart" data-cal-chart="year">${buildPeriodBarsHtml(
        'year',
        bars,
        metricMode,
        currency,
        escapeHtml(`No activity recorded for ${year} yet.`)
    )}</div>`;
}

function buildAllTimeStripSection(
    filteredDays: Map<string, AggregatedCalendarDay>,
    metricMode: CalendarMetricMode,
    currency: CurrencyInput,
    todayKey: string
): string {
    const allSorted = [...filteredDays.values()].sort((a, b) => a.date.localeCompare(b.date));
    if (allSorted.length === 0) {
        return `<p class="cal-summary-empty">${escapeHtml('No recorded activity history yet.')}</p>`;
    }

    // Group by YYYY-MM for proportional cumulative strip
    const monthSpans = new Map<string, {
        ym: string;
        year: number;
        month: number;
        tokens: number;
        costUsd: number;
        calls: number;
        days: number;
        peakDate: string;
        peakValue: number;
        hasCost?: boolean;
    }>();

    let peakDay: AggregatedCalendarDay = allSorted[0];
    for (const d of allSorted) {
        const val = dayMetricValue(d, metricMode);
        if (val > dayMetricValue(peakDay, metricMode)) { peakDay = d; }
        const ym = d.date.slice(0, 7);
        const [ys, ms] = ym.split('-');
        let span = monthSpans.get(ym);
        if (!span) {
            span = {
                ym,
                year: Number(ys),
                month: Number(ms),
                tokens: 0,
                costUsd: 0,
                calls: 0,
                days: 0,
                peakDate: d.date,
                peakValue: val,
            };
            monthSpans.set(ym, span);
        }
        span.tokens += d.totalTokens;
        span.costUsd += d.costUsd;
        span.hasCost ||= d.hasCost;
        span.calls += d.calls;
        span.days++;
        if (val > span.peakValue) {
            span.peakValue = val;
            span.peakDate = d.date;
        }
    }

    const spans = [...monthSpans.values()].sort((a, b) => a.ym.localeCompare(b.ym));
    const useCostMetric = metricMode === 'cost';
    const spanMetric = (s: typeof spans[number]) => useCostMetric ? s.costUsd : s.tokens;
    const spanGrandTotal = spans.reduce((sum, s) => sum + spanMetric(s), 0);

    const peakSpan = spans.reduce((best, cur) => (spanMetric(cur) > spanMetric(best) ? cur : best), spans[0]);

    const streaks = computeActivityStreaks(allSorted.map(d => d.date), todayKey);

    const monthLinks: string[] = [];
    const segments = spans.map((s, idx) => {
        const val = spanMetric(s);
        const share = spanGrandTotal > 0 ? (val / spanGrandTotal) * 100 : 0;
        const tone = idx % 4;
        const isPeak = s.ym === peakSpan.ym;
        const costStr = recordedCost(s, currency);
        const tip = `${s.ym} · ${share.toFixed(1)}% · ${formatTokensCompact(s.tokens)} ${'tokens'} · ${costStr} · ${s.days} ${'days'}`;
        const segTitle = `${s.ym} · ${share.toFixed(1)}%`;
        const segBody = `${formatTokensCompact(s.tokens)} ${'tokens'} · ${costStr} · ${s.calls} ${'calls'} · ${s.days} ${'active days'}`;
        const segMeta = `Proportional share of all-time ${useCostMetric ? 'API reference cost' : 'tokens'} · Click to jump to ${s.ym}.`;
        const nav = `data-cal-nav="jump" data-cal-year="${s.year}" data-cal-month="${s.month}"`;
        monthLinks.push(`<button type="button" class="cal-export-btn" ${nav} aria-label="${esc(tip)}">${s.ym} · ${esc(useCostMetric ? costStr : formatTokensCompact(s.tokens))}</button>`);
        return share > 0 ? `<button type="button" class="cal-cum-seg cal-cum-tone-${tone}${isPeak ? ' is-peak' : ''}" style="width:${share}%" ${nav}${calRichTipRawAttrs(`cal-cum-${s.ym}`, segTitle, segBody, segMeta)} aria-label="${esc(tip)}"></button>` : '';
    }).join('');

    return `
        <div class="cal-alltime-section" data-cal-chart="all">
            <div class="cal-cum-header">
                <span class="cal-cum-span-range">${esc(allSorted[0].date)} → ${esc(allSorted[allSorted.length - 1].date)}</span>
                <span class="cal-cum-span-count">${spans.length} ${escapeHtml('months')} · ${allSorted.length} ${escapeHtml('active days')}</span>
            </div>
            <div class="cal-cum-strip" role="group" aria-label="${esc('All-time proportional cumulative activity')}">
                ${segments}
            </div>
            <details id="calMonthLinks" class="usage-fold"><summary>${escapeHtml('Monthly amounts')}</summary>${monthLinks.join(' ')}</details>
            <div class="cal-peak-callouts">${spanGrandTotal > 0 ? `
                <button type="button" class="cal-peak-chip" data-action="calendarJumpDate" data-cal-date="${esc(peakDay.date)}">
                    <span class="cal-peak-chip-k">${escapeHtml('Peak Day')}</span>
                    <strong class="cal-peak-chip-v">${esc(peakDay.date)}</strong>
                    <span class="cal-peak-chip-m">${formatTokensCompact(peakDay.totalTokens)}${peakDay.costUsd > 0 ? ` · ${esc(formatCostValue(peakDay.costUsd, currency))}` : ''}</span>
                </button>
                <button type="button" class="cal-peak-chip" data-cal-nav="jump" data-cal-year="${peakSpan.year}" data-cal-month="${peakSpan.month}">
                    <span class="cal-peak-chip-k">${escapeHtml('Peak Month')}</span>
                    <strong class="cal-peak-chip-v">${esc(peakSpan.ym)}</strong>
                    <span class="cal-peak-chip-m">${formatTokensCompact(peakSpan.tokens)}${peakSpan.costUsd > 0 ? ` · ${esc(formatCostValue(peakSpan.costUsd, currency))}` : ''}</span>
                </button>
                ` : ''}
                <div class="cal-peak-chip is-static">
                    <span class="cal-peak-chip-k">${escapeHtml('Longest Streak')}</span>
                    <strong class="cal-peak-chip-v">${streaks.longestStreak} ${escapeHtml('days')}</strong>
                    <span class="cal-peak-chip-m">${escapeHtml('Current')}: ${streaks.currentStreak}${escapeHtml('d')}</span>
                </div>
            </div>
        </div>`;
}

function buildRangeSummaryFooter(
    days: readonly AggregatedCalendarDay[],
    spanDays: number,
    todayKey: string,
    currency: CurrencyInput,
    subscription: SubscriptionConfig | null,
    lang: Language,
    quotaCapSummary: QuotaCapUiSummary | null,
    technical: boolean,
    rangeLabel: string,
): string {
    let totalTokens = 0;
    let totalCostUsd = 0;
    let totalCalls = 0;
    for (const d of days) {
        totalTokens += d.totalTokens;
        totalCostUsd += d.costUsd;
        totalCalls += d.calls;
    }

    const activeDays = days.length;
    const safeSpan = Math.max(1, spanDays);
    const calDailyAvgTok = Math.round(totalTokens / safeSpan);
    const activeDailyAvgTok = activeDays > 0 ? Math.round(totalTokens / activeDays) : 0;
    const calDailyAvgCost = totalCostUsd / safeSpan;
    const activeDailyAvgCost = activeDays > 0 ? totalCostUsd / activeDays : 0;

    const streaks = computeActivityStreaks(days.map(d => d.date), todayKey);
    const { preset } = resolveCurrencyConfig(currency);
    const withCost = days.filter(d => d.hasCost).length;
    const subtotal = days.some(d => d.incomplete);
    const costDisplay = totalCostUsd > 0
        ? (preset.code === 'USD'
            ? formatCostValue(totalCostUsd, currency)
            : formatDualCurrencyAmount(totalCostUsd, currency))
        : withCost ? formatCurrencyAmount(0, currency) : '—';

    const roi = estimateSubscriptionRoi(totalCostUsd, safeSpan, subscription, currency);
    const complete = withCost > 0 && !subtotal;
    const ratio = complete && roi?.roiMultiple != null ? `${roi.roiMultiple.toFixed(2)}×` : '—';
    const roiTip = calRichTipAttrs(
        'cal-range-roi',
        'Plan ROI Reference',
        'API Equivalent Reference Ratio, Not Actual Bill. Compares estimated public API value against prorated subscription fee.',
        `Formula: API reference value ÷ (monthly fee × ${safeSpan}d ÷ 30d).`,
    );
    const capPools = quotaCapSummary ? Object.values(quotaCapSummary.pools) : [];
    const hasCapData = capPools.some(p => p.fiveHour.projection.isEstimated || p.weekly.projection.isEstimated);
    const quotaCapsHtml = capPools.length > 0 ? `<div class="cal-quota-caps-row" data-cal-quota-caps="true">
                <span class="cal-quota-caps-label">${tHtml('quota.estApiEqvCap', lang)}:</span>
                ${capPools.map(p => `<span class="cal-quota-cap-chip" data-cal-pool="${esc(p.pool)}"><strong>${esc(p.label)}</strong> · 5h ${esc(p.fiveHour.projection.isEstimated ? p.fiveHour.projection.formattedCap : p.fiveHour.provenanceLabel)} · 7d ${esc(p.weekly.projection.isEstimated ? p.weekly.projection.formattedCap : p.weekly.provenanceLabel)}</span>`).join('')}
                <span class="cal-roi-note" data-quota-cap-disclaimer="true">${tHtml('quota.capDisclaimer', lang)}</span>
            </div>` : '';
    const roiHtml = (roi || hasCapData) ? `
        <details class="cal-roi-advanced" id="calPlanRoiAdvanced" data-cal-roi-advanced="true" data-state-key="cal-plan-roi-advanced">
            <summary class="cal-roi-advanced-summary">
                <span>${escapeHtml('Advanced')} · ${roi ? technical ? tHtml('usage.planRoiTitle', lang) : escapeHtml('Compared with prorated plan fee') : tHtml('quota.estApiEqvCap', lang)}${roi && capPools.length > 0 ? ` · ${tHtml('quota.estApiEqvCap', lang)}` : ''}</span>
                <span class="cal-roi-summary-pill">${roi ? ratio : esc(capPools.find(p => p.primary.projection.isEstimated)?.primary.projection.formattedCap || '—')}</span>
            </summary>
            ${roi ? `<div class="cal-roi-banner" data-cal-roi="true"${roiTip}>
                <span class="cal-roi-badge">
                    <strong>${esc(roi.planLabelEn)}${technical ? ' ROI' : ''}</strong>
                    ${ratio} ${subtotal && withCost ? escapeHtml('Partial total') : ''}
                    (${withCost ? esc(formatCurrencyAmount(roi.apiReferenceValueUsd, currency)) : '—'} / ${spanDays ? esc(formatCurrencyAmount(roi.proratedFeeUsd, currency)) : '—'})
                </span>
                <span class="cal-roi-note" data-roi-disclaimer="true">${escapeHtml('API Equivalent Reference Ratio, Not Actual Bill')}</span>
            </div>` : ''}
            ${quotaCapsHtml}
        </details>` : '';

    const rangeCostTip = calRichTipAttrs(
        'cal-range-cost',
        'API Reference Cost (Est.)',
        'Total estimated cost for this range computed from public per-1M token API list rates (or your custom rates).',
        'Reference estimate only — matches API Cost metric toggle, not actual subscription billing.',
    );
    const calAvgTip = calRichTipAttrs(
        'cal-range-cal-avg',
        'Calendar Daily Avg',
        `Divides range total by every calendar day in this span (${safeSpan}d), including zero-activity days.`,
        `Denominator: ${safeSpan} calendar days (vs Active Day Avg which divides by ${activeDays} active days).`,
    );
    const activeAvgTip = calRichTipAttrs(
        'cal-range-active-avg',
        'Active Day Avg',
        `Divides range total only by days with recorded activity (${activeDays}d), matching the X/d figure on the top KPI cards.`,
        `Denominator: ${activeDays} active days (idle days excluded).`,
    );
    const streakTip = calRichTipAttrs(
        'cal-range-streak',
        'Activity Streak',
        'Number of consecutive calendar days with recorded usage ending today or yesterday.',
        `Current: ${streaks.currentStreak}d · Best in range: ${streaks.longestStreak}d.`,
    );

    return `
        <footer class="cal-range-footer" aria-label="${esc('Range summary')}">
            <div class="cal-source-note">${escapeHtml('Daily totals')} · ${esc(rangeLabel)}</div>
            <div class="cal-range-grid">
                <div class="cal-range-item">
                    <div class="cal-range-label">${escapeHtml('Range Total')}</div>
                    <div class="cal-range-val">${formatTokensCompact(totalTokens)}</div>
                    <div class="cal-range-sub">${totalCalls} ${escapeHtml('calls')}</div>
                </div>
                <div class="cal-range-item"${rangeCostTip}>
                    <div class="cal-range-label">${subtotal && withCost ? escapeHtml('Partial total') : escapeHtml('API estimate')}</div>
                    <div class="cal-range-val">${esc(costDisplay)}</div>
                    <div class="cal-range-sub">${esc(preset.code)} · ${activeDays ? escapeHtml(`${withCost}/${activeDays} days with amounts`) : escapeHtml('No records')}</div>
                </div>
                <div class="cal-range-item"${calAvgTip}>
                    <div class="cal-range-label">${escapeHtml('Calendar Daily Avg')}</div>
                    <div class="cal-range-val">${formatTokensCompact(calDailyAvgTok)}</div>
                    <div class="cal-range-sub">${complete ? esc(formatCurrencyAmount(calDailyAvgCost, currency)) : '—'} · ${safeSpan}${escapeHtml('d')}</div>
                </div>
                <div class="cal-range-item"${activeAvgTip}>
                    <div class="cal-range-label">${escapeHtml(`Active Day Avg (${activeDays}d)`)}</div>
                    <div class="cal-range-val">${formatTokensCompact(activeDailyAvgTok)}</div>
                    <div class="cal-range-sub">${complete ? esc(formatCurrencyAmount(activeDailyAvgCost, currency)) : '—'}</div>
                </div>
                <div class="cal-range-item"${streakTip}>
                    <div class="cal-range-label">${escapeHtml('Streak')}</div>
                    <div class="cal-range-val">${streaks.currentStreak}${escapeHtml('d')}</div>
                    <div class="cal-range-sub">${escapeHtml('Best')}: ${streaks.longestStreak}${escapeHtml('d')}</div>
                </div>
            </div>
            ${roiHtml}
        </footer>`;
}

// ─── Workspace Project Leaderboard & Swarm Group Cost (Plan C) ──────────────

function safeCalInt(v: unknown): number {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0;
}
function safeCalNum(v: unknown): number {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
}

function buildWorkspaceLeaderboardCard(
    leaderboard: WorkspaceLeaderboardResult,
    currency: CurrencyInput,
    lang: Language,
    identities: CalendarRenderOptions['workspaceDisplayIdentities'],
    metric: CalendarMetricMode
): string {
    if (!leaderboard.rows.length) { return ''; }
    const cost = metric === 'cost';
    const value = (row: WorkspaceLeaderboardResult['rows'][number]) => cost ? row.knownCostUsd : row.totalTokens;
    const max = leaderboard.rows.reduce((v, row) => Math.max(v, value(row)), 0);
    const rows = cost ? leaderboard.rows : [...leaderboard.rows].sort((a, b) =>
        Number(a.isUnattributed) - Number(b.isUnattributed) || b.totalTokens - a.totalTokens);
    const rowsHtml = rows.map((row, idx) => {
        const identity = row.isUnattributed ? undefined : identities?.get(row.workspaceKey);
        const handle = identity && /^w:[a-f0-9]{24}$/.test(identity.workspaceHandle) ? identity.workspaceHandle : '';
        const label = handle && identity?.workspaceLabel?.trim();
        const labelHtml = row.isUnattributed
            ? `<span class="cal-ws-name is-unattributed">${tHtml('usage.unattributed', lang)}</span>`
            : `<span class="cal-ws-name">${label ? esc(label) : escapeHtml(`Project #${idx + 1}`)}</span>`;
        const barPct = max ? value(row) / max * 100 : 0;
        const costStr = row.knownCostUsd > 0
            ? formatCurrencyAmount(row.knownCostUsd, currency)
            : (row.unpricedCalls > 0 ? '—' : formatCurrencyAmount(0, currency));
        const safeCalls = safeCalInt(row.calls);
        const safeUnpricedCalls = safeCalInt(row.unpricedCalls);
        const unpricedHtml = safeUnpricedCalls > 0
            ? `<span class="cal-ws-unpriced" data-unpriced-calls="${esc(String(safeUnpricedCalls))}">${esc(String(safeUnpricedCalls))} ${tHtml('swarm.unpricedCalls', lang)}</span>`
            : '';
        const key = handle ? ` id="cal-ws-${handle.slice(2)}" data-workspace-handle="${handle}"` : '';
        return `<details class="cal-ws-row${row.isUnattributed ? ' is-unattributed' : ''}"${key} data-workspace-unattributed="${row.isUnattributed}">
            <summary>
                <span class="cal-ws-head">${labelHtml}<span class="cal-ws-metrics"><span>${safeCalls} ${escapeHtml('calls')}</span><span>${formatTokensCompact(row.totalTokens)} Token</span><strong>${esc(costStr)}</strong>${unpricedHtml}</span></span>
                <span class="cal-ws-bar-track"><span class="cal-ws-bar-fill${row.isUnattributed ? ' is-unattributed' : ''}" style="width:${barPct}%"></span></span>
            </summary>
            <div class="cal-ws-metrics">${escapeHtml('Input')} ${formatTokensCompact(row.inputTokens)} · ${escapeHtml('Cache read')} ${formatTokensCompact(row.cacheReadTokens)} · ${escapeHtml('Cache write')} ${formatTokensCompact(row.cacheCreationTokens)} · ${escapeHtml('Output')} ${formatTokensCompact(row.outputTokens)}</div>
        </details>`;
    });
    const safeTotalUnpriced = safeCalInt(leaderboard.totals.unpricedCalls);
    const totalUnpricedBadge = safeTotalUnpriced > 0
        ? `<span class="cal-ws-unpriced">${esc(String(safeTotalUnpriced))} ${tHtml('swarm.unpricedCalls', lang)}</span>`
        : '';
    return `<section class="card cal-workspace-card" id="calWorkspaceLeaderboard" data-workspace-leaderboard="true">
        <div class="cal-card-head cal-ws-card-head">
            <h2>${ICON.folder} <span>${tHtml('usage.workspaceLeaderboard', lang)}</span></h2>
            <span class="cal-ws-metrics">${cost ? escapeHtml('By known cost') : escapeHtml('By tokens')} · ${escapeHtml('Expand for details')}${totalUnpricedBadge}</span>
        </div>
        <div class="cal-ws-list">${rowsHtml.slice(0, 5).join('')}
            ${rowsHtml.length > 5 ? `<details id="calMoreProjects" class="usage-fold"><summary>${escapeHtml('More projects')} · ${rowsHtml.length - 5}</summary>${rowsHtml.slice(5).join('')}</details>` : ''}
        </div>
    </section>`;
}

function buildSwarmGroupCostCard(
    periodCosts: Record<string, SwarmGroupCostSummary> | undefined,
    sessionCosts: Record<string, SwarmGroupCostSummary> | undefined,
    currency: CurrencyInput,
    lang: Language,
    privacyMasked: boolean,
    topology: SwarmTopologySnapshot | undefined,
): string {
    const entries = [
        ...Object.values(sessionCosts ?? {}).map(summary => ({ summary, source: 'session' as const })),
        ...Object.values(periodCosts ?? {}).map(summary => ({ summary, source: 'period' as const })),
    ];
    if (entries.length === 0) { return ''; }

    const groupsHtml = entries.map(({ summary, source }, gi) => {
        const rootId = summary.rootId;
        const group = privacyMasked ? undefined : topology?.groupsByRootId.get(rootId);
        const groupAlias = `Group #${gi + 1}`;
        const displayRoot = group?.title || groupAlias;
        const scopeLabel = source === 'session' ? escapeHtml('Current group · session history') : escapeHtml('Selected period · ledger');
        const members = Object.values(summary.directCostByMember);
        const withCalls = members.filter(m => m.callCount > 0).length;
        const root = summary.directCostByMember[summary.rootId];
        const workerPriced = members.some(m => m.cascadeId !== summary.rootId && m.pricedCallCount > 0);
        const costText = (amount: number, hasPrice: boolean) => hasPrice
            ? formatCurrencyAmount(amount, currency) : '—';
        const memberRows = members.map((m, mi) => {
            const isRoot = m.cascadeId === summary.rootId;
            const name = privacyMasked ? undefined : topology?.nodesById.get(m.cascadeId)?.memberName;
            const alias = isRoot ? 'Coordinator' : `Member #${mi + 1}`;
            const memberLabel = name || alias;
            const safeMemberCalls = safeCalInt(m.callCount);
            const safeMemberUnpriced = safeCalInt(m.unpricedCallCount);
            const memberUnpriced = safeMemberUnpriced > 0
                ? `<span class="cal-ws-unpriced">${tHtml('swarm.unpricedCalls', lang)}: ${safeMemberUnpriced}</span>`
                : '';
            const amount = m.pricedCallCount > 0 ? safeCalNum(m.directCostUsd) : null;
            return `<div class="cal-swarm-member"${amount !== null ? ` data-swarm-direct-cost="${amount}"` : ''}>
                <span class="cal-swarm-member-id">${esc(memberLabel)}</span>
                <span class="cal-swarm-member-vals">${safeMemberCalls ? `<span>${safeMemberCalls} ${escapeHtml('calls')}</span><strong>${esc(costText(m.directCostUsd, amount !== null))}</strong>` : tHtml('swarm.noCalls', lang)}${memberUnpriced}</span>
            </div>`;
        }).join('');
        const safeUniqueCalls = safeCalInt(summary.uniqueCallCount);
        const safeGroupUnpriced = safeCalInt(summary.unpricedCallCount);
        const safeGroupTotal = safeCalNum(summary.inclusiveGroupCostUsd);
        return `<div class="cal-swarm-group" data-swarm-source="${source}"${summary.pricedCallCount > 0 ? ` data-swarm-group-total="${safeGroupTotal}"` : ''} data-swarm-unpriced-calls="${safeGroupUnpriced}">
            <div class="cal-swarm-group-head">
                <strong>${scopeLabel} · ${esc(displayRoot)}</strong>
                <span class="cal-swarm-group-total"><strong>${esc(costText(safeGroupTotal, summary.pricedCallCount > 0))}</strong> · ${safeUniqueCalls} ${escapeHtml('unique calls')}${safeGroupUnpriced > 0 ? ` · <span class="cal-ws-unpriced">${tHtml('swarm.unpricedCalls', lang)}: ${safeGroupUnpriced}</span>` : ''}</span>
            </div>
            <div class="cal-swarm-split-meta">
                <span>${tHtml('swarm.rootLabel', lang)}: ${esc(costText(summary.coordinatorDirectCostUsd, Boolean(root?.pricedCallCount)))}</span>
                <span>${escapeHtml('Workers')}: ${esc(costText(summary.workersDirectCostUsd, workerPriced))}</span>
            </div>
            ${memberRows ? `<details id="cal-swarm-members-${source}-${gi + 1}"><summary>${tHtml('swarm.costCoverage', lang)} ${withCalls}/${members.length}</summary><div class="cal-swarm-members">${memberRows}</div></details>` : ''}
        </div>`;
    }).join('');

    return `<section class="card cal-swarm-cost-card" id="calSwarmGroupCost" data-swarm-group-cost="true">
        <div class="cal-card-head">
            <h2>${ICON.bolt} <span>${tHtml('swarm.groupCost', lang)}</span></h2>
        </div>
        <p class="cal-swarm-note">${escapeHtml('API reference cost of recorded calls. Members without call records are excluded.')}</p>
        <div class="cal-swarm-groups">${groupsHtml}</div>
        ${periodCosts && Object.keys(periodCosts).length ? `<p class="cal-swarm-note">${escapeHtml('Ledger totals use the calls retained for this period. Older records can combine several calls from the same execution and understate costs.')}</p>` : ''}
    </section>`;
}

// ─── Day Detail Drawer (with Token Breakdown, Model Proportion Bars & Cycles) ─

function formatSurfaceBadgeHtml(surface: UsageSurface): string {
    switch (surface) {
        case 'app':
            return `<span class="cal-source-badge cal-source-app">App</span>`;
        case 'ide':
            return `<span class="cal-source-badge cal-source-ide">IDE</span>`;
        case 'cli':
            return `<span class="cal-source-badge cal-source-cli">CLI</span>`;
        case 'unknown':
        default:
            return `<span class="cal-source-badge cal-source-unknown">${escapeHtml('Unlabeled')}</span>`;
    }
}

function buildDayDetail(
    day: AggregatedCalendarDay,
    dateStr: string,
    todayKey: string,
    currency: CurrencyInput,
    metricMode: CalendarMetricMode,
    isOpen: boolean,
    exportsHtml: string,
    technical: boolean,
    privacyMasked = false,
): string {
    const todayBadge = dateStr === todayKey
        ? `<span class="badge info-badge cal-today-badge"><span>${escapeHtml('Today')}</span></span>`
        : '';
    const liveBadge = day.isLive
        ? `<span class="cal-live-badge">${escapeHtml('Live')}</span>`
        : '';
    const sourceBadges = day.sources.map(s => formatSurfaceBadgeHtml(s)).join('');

    const { preset } = resolveCurrencyConfig(currency);
    const dayCostStr = day.costUsd > 0
        ? (preset.code === 'USD'
            ? formatCostValue(day.costUsd, currency)
            : formatDualCurrencyAmount(day.costUsd, currency))
        : recordedCost(day, currency);

    // Token breakdown bar & pills (input / cacheRead / cacheCreation / output + thinking sub-note)
    const tokBreakdownHtml = day.totalTokens > 0 ? (() => {
        const denom = Math.max(1, day.totalTokens);
        const inPct = day.inputTokens / denom * 100;
        const crPct = day.cacheReadTokens / denom * 100;
        const cwPct = day.cacheCreationTokens / denom * 100;
        const outPct = day.outputTokens / denom * 100;
        const thinkNote = day.thinkingTokens > 0
            ? ` (${escapeHtml('Thinking')}: ${formatTokensCompact(day.thinkingTokens)})`
            : '';
        const tokBreakdownTip = calRichTipAttrs(
            `cal-day-tokbreakdown-${dateStr}`,
            'Additive Token Breakdown',
            'Total tokens = Fresh Input + Cache Read + Cache Write + Output.',
            'Thinking tokens are a subset already included inside Output (shown in parentheses, never double-counted).',
        );
        return `
            <div class="cal-token-breakdown" role="group" aria-label="${esc('Token breakdown')}"${tokBreakdownTip}>
                <div class="cal-tok-bar" aria-hidden="true">
                    ${day.inputTokens > 0 ? `<span class="cal-tok-seg is-input" style="width:${inPct}%"></span>` : ''}
                    ${day.cacheReadTokens > 0 ? `<span class="cal-tok-seg is-cache" style="width:${crPct}%"></span>` : ''}
                    ${day.cacheCreationTokens > 0 ? `<span class="cal-tok-seg is-cwrite" style="width:${cwPct}%"></span>` : ''}
                    ${day.outputTokens > 0 ? `<span class="cal-tok-seg is-output" style="width:${outPct}%"></span>` : ''}
                </div>
                <div class="cal-tok-legend">
                    <span class="cal-tok-item"><span class="cal-tok-dot is-input" aria-hidden="true"></span>${escapeHtml('Input')}: <strong>${formatTokensCompact(day.inputTokens)}</strong></span>
                    <span class="cal-tok-item"><span class="cal-tok-dot is-cache" aria-hidden="true"></span>${escapeHtml('Cache Read')}: <strong>${formatTokensCompact(day.cacheReadTokens)}</strong></span>
                    ${day.cacheCreationTokens > 0 ? `<span class="cal-tok-item"><span class="cal-tok-dot is-cwrite" aria-hidden="true"></span>${escapeHtml('Cache Write')}: <strong>${formatTokensCompact(day.cacheCreationTokens)}</strong></span>` : ''}
                    <span class="cal-tok-item"><span class="cal-tok-dot is-output" aria-hidden="true"></span>${escapeHtml('Output')}: <strong>${formatTokensCompact(day.outputTokens)}</strong>${thinkNote}</span>
                </div>
            </div>`;
    })() : '';

    const mergedGMHtml = buildMergedGMRows(day.models, dateStr, currency, metricMode, technical);
    const cyclesHtml = buildCyclesDetailsHtml(day.cycles, dateStr, currency, privacyMasked);
    const dayGmCallsTip = calRichTipAttrs(
        `cal-day-gmcalls-${dateStr}`,
        'GM Calls (Generator Metadata)',
        'Total model generation calls recorded in runtime Generator Metadata on this date.',
        'Includes calls across all cycles and sources matching your active filter.',
    );
    const dayCostTip = calRichTipAttrs(
        `cal-day-cost-${dateStr}`,
        'API Reference Cost',
        'Estimated public API cost for this date based on per-1M token list rates (or your custom rates).',
        'Reference estimate only — not your actual subscription charge.',
    );
    const dayCreditsTip = calRichTipAttrs(
        `cal-day-credits-${dateStr}`,
        'GM Call Credits',
        'Per-call credit units reported in Generator Metadata for this date.',
        'Separate from your Account AI Credits balance shown in the Profile tab.',
    );

    const safeDateAttr = esc(dateStr);
    const safeDayCalls = safeCalInt(day.calls);
    const safeDayCredits = safeCalNum(day.credits);
    return `
        <div class="cal-detail${isOpen ? ' cal-detail-open' : ''}" id="cal-detail-${safeDateAttr}" style="display:${isOpen ? 'block' : 'none'}" data-cal-detail="${safeDateAttr}" tabindex="-1">
            <div class="cal-detail-header">
                <span class="cal-detail-date">
                    ${CALENDAR_ICON} <span>${safeDateAttr}</span> ${todayBadge} ${liveBadge}
                </span>
                <span class="cal-detail-sources">${sourceBadges}</span>
                <button type="button" class="cal-export-btn" data-action="calendarSelectDate" data-cal-date="${safeDateAttr}">${escapeHtml('Close day')}</button>
            </div>
            ${exportsHtml}
            <div class="cal-day-summary">
                ${safeDayCalls > 0 ? `
                <div class="cal-day-total"${dayGmCallsTip}>
                    <div class="cal-day-total-val">${esc(String(safeDayCalls))}</div>
                    <div class="cal-day-total-label">${technical ? escapeHtml('GM Calls') : escapeHtml('Calls')}</div>
                </div>` : ''}
                ${day.totalTokens > 0 ? `
                <div class="cal-day-total">
                    <div class="cal-day-total-val">${esc(formatTokensCompact(day.totalTokens))}</div>
                    <div class="cal-day-total-label">${escapeHtml('Tokens')}</div>
                </div>` : ''}
                ${dayCostStr ? `
                <div class="cal-day-total"${dayCostTip}>
                    <div class="cal-day-total-val">${esc(dayCostStr)}</div>
                    <div class="cal-day-total-label">${day.incomplete && day.hasCost ? escapeHtml('Partial total') : escapeHtml('API estimate')}</div>
                </div>` : ''}
                ${safeDayCredits > 0 ? `
                <div class="cal-day-total"${dayCreditsTip}>
                    <div class="cal-day-total-val">${esc(String(safeDayCredits))}</div>
                    <div class="cal-day-total-label">${escapeHtml('Credits')}</div>
                </div>` : ''}
                ${day.cacheHitRate !== undefined ? `
                <div class="cal-day-total">
                    <div class="cal-day-total-val">${esc(formatCachePercent(day.cacheHitRate))}</div>
                    <div class="cal-day-total-label">${Object.values(day.models).some(m => m.tokenCacheWeight) ? escapeHtml('Input reused') : escapeHtml('Calls with cache hits')}</div>
                </div>` : ''}
            </div>
            ${tokBreakdownHtml}
            ${day.partialModelCalls ? `<div class="cal-source-note">${escapeHtml(`${day.partialModelCalls}/${day.calls} calls with model details`)}</div>` : ''}
            ${mergedGMHtml}
            ${cyclesHtml}
        </div>`;
}

/** Merged per-model GM rows across all cycles (with proportion bars & additive tokens) */
function buildMergedGMRows(
    merged: Record<string, MergedCalendarGMModel>,
    dateStr: string,
    currency: CurrencyInput,
    metricMode: CalendarMetricMode,
    technical: boolean,
): string {
    const entries = Object.entries(merged).sort((a, b) => {
        if (metricMode === 'cost' && b[1].cost !== a[1].cost) {
            return b[1].cost - a[1].cost;
        }
        return b[1].totalTokens - a[1].totalTokens || b[1].calls - a[1].calls;
    });
    if (entries.length === 0) { return ''; }

    const totalShareDenom = entries.reduce((sum, [, ms]) => sum + (metricMode === 'cost' ? ms.cost : ms.totalTokens), 0);
    const gmSummaryTip = calRichTipAttrs(
        `cal-gm-summary-label-${dateStr}`,
        'GM Summary (Per-Model Telemetry)',
        'Aggregates Generator Metadata calls, speed, TTFT, prompt cache hit rate, reference cost, and tokens per model across all cycles on this date.',
        'Hover or click any metric chip below to inspect its exact formula.',
    );

    let html = '<div class="cal-model-rows">';
    html += `<div class="cal-gm-section-label"${gmSummaryTip}>${technical ? escapeHtml('GM Summary') : escapeHtml('By model')} · ${metricMode === 'cost' ? escapeHtml('Share of known model costs') : escapeHtml('Share of model tokens')}</div>`;
    for (let idx = 0; idx < entries.length; idx++) {
        const [name, ms] = entries[idx];
        const rowKey = `${dateStr}-${idx}`;
        const chips: string[] = [];
        const safeMsCalls = safeCalInt(ms.calls);
        const safeMsCredits = safeCalNum(ms.credits);
        if (safeMsCalls > 0) {
            const callsTip = calRichTipAttrs(
                `cal-gm-calls-${rowKey}`,
                'Model GM Calls',
                `${name} completed ${safeMsCalls} recorded model calls on ${dateStr}.`,
            );
            chips.push(`<span class="cal-chip cal-chip-tools"${callsTip}>${CAL_ICON.calls} <span>${esc(String(safeMsCalls))} ${escapeHtml('calls')}</span></span>`);
        }
        if (safeMsCredits > 0) {
            const creditsTip = calRichTipAttrs(
                `cal-gm-credits-${rowKey}`,
                'GM Call Credits',
                `${safeMsCredits} call credits reported in Generator Metadata for ${name} on ${dateStr}.`,
                'Per-call telemetry credit units — separate from your Account AI Credits balance.',
            );
            chips.push(`<span class="cal-chip cal-chip-credits cal-chip-tokens" aria-label="${esc(`${safeMsCredits} ${'GM call credits'}`)}"${creditsTip}>${CAL_ICON.credit} <span>${esc(String(safeMsCredits))} ${escapeHtml('credits')}</span></span>`);
        }
        const avgSpeed = ms.speedTimeSum > 0
            ? ms.speedOutputSum / ms.speedTimeSum
            : (ms.speedFallbackWeight > 0 ? ms.speedFallbackSum / ms.speedFallbackWeight : 0);
        if (avgSpeed > 0) {
            const speedTip = calRichTipAttrs(
                `cal-gm-speed-${rowKey}`,
                'Avg Generation Speed',
                `Weighted average token output rate (${formatSpeed(avgSpeed)}) for ${name}.`,
                'Formula: total output tokens ÷ total streaming duration across timed calls.',
            );
            chips.push(`<span class="cal-chip cal-chip-speed" aria-label="${esc(`${'Avg generation speed'}: ${formatSpeed(avgSpeed)}`)}"${speedTip}>${CAL_ICON.speed} <span>${escapeHtml('Avg')} ${esc(formatSpeed(avgSpeed))}</span></span>`);
        }
        const avgTTFT = ms.ttftWeight > 0 ? ms.ttftSum / ms.ttftWeight : 0;
        if (avgTTFT > 0) {
            const ttftTip = calRichTipAttrs(
                `cal-gm-ttft-${rowKey}`,
                'Avg TTFT (Time to First Token)',
                `Average wait time (${formatLatency(avgTTFT)}) from sending a request until the first token begins streaming.`,
                'Weighted by call count across timed calls.',
            );
            chips.push(`<span class="cal-chip cal-chip-ttft" aria-label="${esc(`${'Avg TTFT'}: ${formatLatency(avgTTFT)}`)}"${ttftTip}>${CAL_ICON.clock} <span>${technical ? 'TTFT' : escapeHtml('Avg first token')} ${esc(formatLatency(avgTTFT))}</span></span>`);
        }
        const hasTokenCache = ms.tokenCacheWeight > 0;
        const avgCache = hasTokenCache
            ? ms.tokenCacheSum / ms.tokenCacheWeight
            : (ms.legacyCacheWeight > 0 ? ms.legacyCacheSum / ms.legacyCacheWeight : 0);
        if (hasTokenCache || ms.legacyCacheWeight > 0) {
            const cacheTip = calRichTipAttrs(
                `cal-gm-cache-${rowKey}`,
                'Prompt Cache Hit Rate',
                hasTokenCache
                    ? `Share of prompt tokens (${formatCachePercent(avgCache)}) reused from cache — reduces latency and API reference cost.`
                    : `Share of model calls (${formatCachePercent(avgCache)}) that hit prompt cache.`,
                hasTokenCache
                    ? 'Method: token-weighted — Cache Read ÷ (Fresh Input + Cache Read + Cache Write).'
                    : 'Method: legacy call-ratio fallback (token-level cache reads unavailable in older records).',
            );
            chips.push(`<span class="cal-chip cal-chip-cache" aria-label="${esc(`${'Prompt cache hit rate'}: ${formatCachePercent(avgCache)}`)}"${cacheTip}>${CAL_ICON.cache} <span>${hasTokenCache ? escapeHtml('Input reused') : escapeHtml('Calls with cache hits')} ${esc(formatCachePercent(avgCache))}</span></span>`);
        }
        const costChip = ms.hasCost ? formatCurrencyAmount(ms.cost, currency) : '';
        if (costChip) {
            const costChipTip = calRichTipAttrs(
                `cal-gm-cost-${rowKey}`,
                'API Reference Cost',
                `Estimated API cost (${costChip}) for ${name} on ${dateStr}.`,
                'Reference estimate based on public per-1M rates — not actual subscription billing.',
            );
            chips.push(`<span class="cal-chip cal-chip-cost"${costChipTip}>${CAL_ICON.dollar} <span>${esc(costChip)}${ms.incomplete ? ' · ' + escapeHtml('Partial total') : ''}</span></span>`);
        }
        if (!costChip) {
            chips.push(`<span class="cal-chip">${escapeHtml('Estimate')} —</span>`);
        }
        if (ms.totalTokens > 0) {
            const breakdownTip = `${'Input'} ${formatTokensCompact(ms.inputTokens)} + ${'Cache'} ${formatTokensCompact(ms.cacheReadTokens + ms.cacheCreationTokens)} + ${'Output'} ${formatTokensCompact(ms.outputTokens)}${ms.thinkingTokens > 0 ? ` (${'Thinking'} ${formatTokensCompact(ms.thinkingTokens)})` : ''}`;
            const tokensTip = calRichTipRawAttrs(
                `cal-gm-tokens-${rowKey}`,
                'Additive Token Breakdown',
                breakdownTip,
                'Total = Fresh Input + Cache Read + Cache Write + Output (Thinking is inside Output, never double-counted).',
            );
            chips.push(`<span class="cal-chip cal-chip-tokens"${tokensTip}><span>${formatTokensCompact(ms.totalTokens)} ${escapeHtml('tokens')}</span></span>`);
        }

        const shareVal = metricMode === 'cost' ? ms.cost : ms.totalTokens;
        const share = totalShareDenom > 0 ? shareVal / totalShareDenom * 100 : 0;
        const sharePct = share > 0 && share < .1 ? '<0.1' : String(+share.toFixed(1));
        // NOTE: Keep all inner elements as <span> inside `.cal-model-row` so row parsing remains cleanly bounded by a single closing </div>.
        const barSpan = share > 0
            ? `<span class="cal-model-bar" aria-hidden="true"><span class="cal-model-bar-fill" style="width:${share}%"></span></span>`
            : '';
        const modelNameTip = calRichTipRawAttrs(
            `cal-gm-model-${rowKey}`,
            name,
            !ms.hasCost && metricMode === 'cost' ? 'No model amount available' : `${sharePct}% · ${metricMode === 'cost' ? 'known model costs' : 'model tokens'} · ${dateStr}`,
            `${ms.calls} ${'calls'} · ${formatTokensCompact(ms.totalTokens)} ${'tokens'}`,
        );

        html += `<div class="cal-model-row"><span class="cal-model-name"${modelNameTip}>${esc(name)}${share > 0 ? ` <span class="cal-model-share">${esc(sharePct)}%</span>` : ''}</span><span class="cal-model-chips">${chips.join('')}</span>${barSpan}</div>`;
    }
    html += '</div>';
    return html;
}

/** Revived collapsible cycle history list inside each day detail drawer. */
function buildCyclesDetailsHtml(
    cycles: readonly DailyCycleEntry[],
    dateStr: string,
    currency: CurrencyInput,
    privacyMasked = false,
): string {
    if (cycles.length === 0) { return ''; }

    const items = cycles.map((c, idx) => {
        const tok = computeCycleTokenTotals(c);
        const startT = c.startTime ? formatShortTime(c.startTime) : '—';
        const endT = c.isLive ? 'Live' : (c.endTime ? formatShortTime(c.endTime) : '—');
        const surfaces = getCycleSurfaces(c).map(s => formatSurfaceBadgeHtml(s)).join('');
        const costStr = Number.isFinite(c.estimatedCost) ? formatCurrencyAmount(safeCost(c.estimatedCost), currency) : '';
        const acctTag = c.accountEmail && !privacyMasked ? `<span class="cal-account-tag">${esc(c.accountEmail)}</span>` : '';
        const safeCycleCalls = safeCalInt(c.gmTotalCalls);
        const safeCycleCredits = safeCalNum(c.gmTotalCredits);
        const safeCycleRetries = safeCalInt(c.gmRetryCount);
        const retryTag = safeCycleRetries > 0
            ? `<span class="cal-chip cal-chip-errors">${esc(String(safeCycleRetries))} ${escapeHtml('retries')}</span>`
            : '';
        const triggers = c.triggeredBy?.slice(0, 2) ?? [];
        const triggerList = (privacyMasked ? triggers.map(maskAccountText) : triggers).join(', ');
        const triggerTip = triggerList ? calRichTipAttrs(
            `cal-cycle-reset-${dateStr}-${idx}`,
            'Cycle Settlement Trigger',
            `This archival segment closed when a quota reset occurred for: ${triggerList}.`,
            'Cycles split a day cleanly across quota resets or midnight rollovers without double-counting.',
        ) : '';
        const triggerTag = triggerList
            ? `<span class="cal-chip"${triggerTip}>${escapeHtml('Reset')}: ${esc(triggerList)}</span>`
            : '';

        return `
            <div class="cal-cycle-item">
                <div class="cal-cycle-meta">
                    <span class="cal-cycle-idx">#${idx + 1}</span>
                    <span class="cal-cycle-time">${esc(startT)} – ${esc(endT)}</span>
                    ${surfaces}
                    ${acctTag}
                </div>
                <div class="cal-cycle-stats">
                    ${safeCycleCalls > 0 ? `<span class="cal-chip cal-chip-tools">${esc(String(safeCycleCalls))} ${escapeHtml('calls')}</span>` : ''}
                    ${tok.totalTokens > 0 ? `<span class="cal-chip cal-chip-tokens">${esc(formatTokensCompact(tok.totalTokens))} ${escapeHtml('tokens')}</span>` : ''}
                    ${costStr ? `<span class="cal-chip cal-chip-cost">${esc(costStr)}</span>` : ''}
                    ${safeCycleCredits > 0 ? `<span class="cal-chip">${esc(String(safeCycleCredits))} ${escapeHtml('credits')}</span>` : ''}
                    ${retryTag}
                    ${triggerTag}
                </div>
            </div>`;
    }).join('');

    const cyclesSummaryTip = calRichTipAttrs(
        `cal-cycles-summary-${dateStr}`,
        'Cycle History',
        'Each cycle is an archival segment bounded by a quota pool reset or midnight rollover (plus today\'s live segment if active).',
        `${cycles.length} segment(s) recorded on ${dateStr}.`,
    );

    const safeDateAttr = esc(dateStr);
    return `
        <details class="cal-cycles-details" id="cal-cycles-${safeDateAttr}" data-state-key="cal-cycles-${safeDateAttr}">
            <summary class="cal-cycles-summary"${cyclesSummaryTip}>
                <span>${escapeHtml('Cycle History')} (${cycles.length})</span>
            </summary>
            <div class="cal-cycles-list">${items}</div>
        </details>`;
}

// ─── Calendar Styles (Studio Telemetry Ledger, WCAG 2.1 AA) ──────────────────

/** Return calendar-specific CSS strictly using --ed-* Studio Telemetry Ledger tokens. */
export function getCalendarTabStyles(): string {
    return `
        #slot-calendar, #slot-pricing, #usagePricing, .cal-detail { scroll-margin-top:calc(var(--acm-topbar-h,118px) + 10px); }
        #slot-calendar, #slot-pricing { overflow-wrap:anywhere; font-variant-numeric:tabular-nums; }
        #slot-calendar .card, #slot-pricing .card {
            padding:0; border:0; border-radius:0; margin:0; background:none; box-shadow:none;
        }
        #slot-calendar > .card + .card, #slot-pricing #usagePricing, .cal-detail, .cal-range-footer {
            border-top:1px solid var(--ed-border); padding-top:var(--ed-gap); margin-top:var(--ed-gap);
        }
        #slot-calendar h2 { margin:0; }
        .cal-dashboard-title-row, .cal-card-head, .cal-heatmap-head, .cal-detail-header, .cal-peak-banner,
        .cal-cum-header, .cal-cycle-item, .cal-kpi-label, .cal-model-row, .cal-clear-confirm-actions {
            display:flex; align-items:center; flex-wrap:wrap; gap:6px 12px;
        }
        .cal-card-head, .cal-heatmap-head, .cal-detail-header, .cal-cum-header, .cal-model-row, .cal-cycle-item { justify-content:space-between; }
        .cal-card-head, .cal-heatmap-head { margin-bottom:12px; }
        .cal-dashboard-title-row .cal-export-btn { margin-inline-start:auto; }
        .cal-source-note, .cal-live-pill, .cal-export-actions, .cal-kpi-meta, .cal-kpi-label,
        .cal-heatmap-head, .cal-range-sub, .cal-range-label, .cal-day-total-label, .cal-cum-header,
        .cal-peak-chip-k, .cal-peak-chip-m, .cal-peak-meta, .cal-detail-sources, .cal-model-share, .cal-cycle-item {
            font-size:.81rem; color:var(--ed-ink-secondary); line-height:1.5;
        }
        .cal-source-note { margin:6px 0; }
        .cal-live-pill, .cal-live-badge { color:var(--ed-good-text); }
        .cal-live-dot, .cal-tok-dot, .cal-dot {
            display:inline-block; width:7px; height:7px; border-radius:50%; background:currentColor;
        }
        .cal-export-actions, .cal-controls-bar, .cal-control-group, .cal-detail-date, .cal-detail-sources,
        .cal-tok-legend, .cal-model-chips, .cal-cycle-meta, .cal-cycle-stats {
            display:flex; align-items:center; gap:4px; flex-wrap:wrap;
        }
        .cal-export-actions { gap:4px 6px; border-top:1px solid var(--ed-border); padding-top:10px; margin-top:14px; }
        .cal-export-actions > span { margin-inline-end:auto; }
        .cal-controls-bar { gap:8px 16px; margin:12px 0 18px; }
        .cal-control-group { gap:2px; }
        .cal-pill-btn, .cal-export-btn, .cal-nav-btn, .cal-clear-btn, .cal-clear-confirm-btn, .cal-clear-cancel-btn {
            min-height:32px; max-width:100%; padding:5px 9px; border:1px solid var(--ed-control-border);
            border-radius:var(--ed-radius-sm); color:var(--ed-ink); font:inherit; font-size:.81rem;
            background:transparent; cursor:pointer; white-space:normal; overflow-wrap:anywhere;
        }
        .cal-pill-btn { border-color:transparent; padding-inline:7px; color:var(--ed-ink-secondary); }
        .cal-pill-btn.is-active { background:var(--ed-soft); border-color:var(--ed-accent); color:var(--ed-accent-text); font-weight:650; }
        .cal-export-btn:disabled { color:var(--ed-ink-muted); border-style:dashed; cursor:default; }
        .cal-kpi-grid, .cal-range-grid, .cal-day-summary, .cal-peak-callouts {
            display:grid; gap:var(--ed-gap); grid-template-columns:repeat(auto-fit,minmax(min(100%,130px),1fr));
            align-items:start; margin-block:14px;
        }
        .cal-kpi-grid { grid-template-columns:1.4fr repeat(3,1fr); }
        .cal-kpi-card, .cal-range-item, .cal-day-total { min-width:0; }
        .cal-cost-note { font-size:.8rem; }
        .cal-cost-note, .cal-ws-unpriced { color:var(--ed-warn-text); }
        .cal-kpi-val, .cal-range-val, .cal-day-total-val {
            font-size:1.26rem; font-weight:700; line-height:1.2; margin-block:5px; letter-spacing:-.02em;
        }
        [data-cal-kpi=today] .cal-kpi-val { font-size:clamp(1.55rem,3.7vw,2.65rem); color:var(--ed-highlight); }
        .cal-kpi-sub { font-size:.95rem; font-weight:550; }

        /* Seven-day trend and calendar. Keep the newest columns in view without reversing tab order. */
        .cal-trend-grid, .cal-grid { display:grid; grid-template-columns:repeat(7,minmax(0,1fr)); gap:3px; }
        .cal-trend-day, .cal-cell, .cal-bar-row, .cal-peak-chip {
            min-width:0; font:inherit; font-size:.81rem; padding:5px 0; background:none; border:0;
            border-radius:var(--ed-radius-sm); color:inherit; overflow-wrap:anywhere;
        }
        .cal-trend-day { display:flex; flex-direction:column; align-items:stretch; justify-content:end; }
        .cal-trend-day > span:first-child { font-weight:650; }
        .cal-trend-day:disabled { cursor:default; color:var(--ed-ink-muted); }
        .cal-trend-track { height:96px; display:flex; align-items:end; margin-block:5px; border-bottom:1px solid var(--ed-border); }
        .cal-trend-track i { background:var(--ed-bar); width:min(58%,44px); margin-inline:auto; border-radius:3px 3px 0 0; }
        .cal-trend-day.selected i { background:var(--ed-selected); }
        .cal-trend-day.selected, .cal-cell.selected { background:var(--ed-soft); box-shadow:inset 0 0 0 2px var(--ed-selected); }
        .cal-heatmap-section { --cal-size:16px; min-width:0; margin-top:18px; }
        .cal-heatmap-section[data-rolling-371] { --cal-size:24px; }
        .cal-hm-legend { display:flex; align-items:center; flex-wrap:wrap; gap:4px; }
        .cal-hm-swatch { width:12px; height:12px; border-radius:2px; }
        .cal-heatmap-scroll { direction:rtl; padding:5px; max-width:100%; overflow:auto; scrollbar-color:var(--ed-control-border) var(--ed-track); }
        .cal-heatmap-inner { direction:ltr; min-width:max-content; text-align:left; padding-inline-end:10px; }
        .cal-hm-months, .cal-hm-col, .cal-hm-days { display:grid; gap:3px; }
        .cal-hm-months {
            grid-template-columns:repeat(var(--cal-hm-weeks,52),var(--cal-size)); padding-inline-start:34px;
            margin-bottom:5px; white-space:nowrap; color:var(--ed-ink-secondary); font-size:.75rem;
        }
        .cal-hm-body, .cal-hm-grid { display:flex; gap:3px; }
        .cal-hm-col, .cal-hm-days { grid-template-rows:repeat(7,var(--cal-size)); }
        .cal-hm-days {
            width:30px; position:sticky; left:0; z-index:1; background:var(--ed-surface); flex:none;
            font-size:.75rem; color:var(--ed-ink-secondary); line-height:var(--cal-size);
        }
        .cal-hm-cell {
            appearance:none; padding:0; border:0; width:var(--cal-size); height:var(--cal-size); border-radius:3px;
        }
        .cal-hm-cell:disabled { opacity:1; cursor:default; }
        .cal-hm-cell.is-future { opacity:.4; }
        .cal-lvl-0 { background:var(--ed-surface-well); }
        .cal-lvl-1 { background:color-mix(in srgb,var(--ed-bar) 22%,var(--ed-surface)); }
        .cal-lvl-2 { background:color-mix(in srgb,var(--ed-bar) 46%,var(--ed-surface)); }
        .cal-lvl-3 { background:color-mix(in srgb,var(--ed-bar) 72%,var(--ed-surface)); }
        .cal-lvl-4 { background:var(--ed-bar); }
        .cal-hm-cell.is-today { border:1px solid var(--ed-ink); }
        .cal-hm-cell.selected { outline:2px solid var(--ed-selected); outline-offset:1px; border:1px solid var(--ed-surface); }
        .cal-lvl-1 svg { display:none; pointer-events:none; border-radius:inherit; }
        [data-a11y-pattern=true] .cal-lvl-1 svg { display:block; }
        [data-a11y-pattern=true] :is(.cal-lvl-2,.cal-lvl-3) {
            --cal-hatch:repeating-linear-gradient(135deg,var(--ed-bar) 0 2px,transparent 2px 5px);
            background:var(--cal-hatch) var(--ed-surface);
        }
        [data-a11y-pattern=true] .cal-lvl-3 {
            background-image:var(--cal-hatch),repeating-linear-gradient(45deg,var(--ed-bar) 0 2px,transparent 2px 5px);
        }
        .cal-month-section { margin-top:14px; min-width:0; }
        .cal-nav { display:flex; align-items:center; gap:10px; justify-content:space-between; margin-bottom:8px; }
        .cal-nav-btn { min-width:32px; }
        .cal-month-label, .cal-heatmap-caption { font-weight:650; }
        .cal-header-cell, .cal-cell { text-align:center; color:var(--ed-ink-muted); }
        .cal-header-cell, .cal-cell-mini { font-size:.75rem; }
        .cal-cell-mini { max-width:100%; }
        .cal-cell {
            min-height:44px; display:flex; flex-direction:column; align-items:center; gap:3px; justify-content:center;
            border:1px solid transparent;
        }
        .cal-cell.has-data { color:var(--ed-ink); background:var(--ed-surface-well); }
        .cal-cell.today { border-color:var(--ed-control-border); text-decoration:underline; }
        .cal-dot { color:var(--ed-bar); }
        .cal-dot.high-activity { width:14px; border-radius:4px; }
        .cal-cell.selected .cal-dot { color:var(--ed-selected); }

        /* Period and cumulative comparisons use the same scale as their labels. */
        .cal-bar-row {
            width:100%; display:grid; grid-template-columns:minmax(76px,1fr) 2fr minmax(92px,1fr);
            align-items:center; text-align:left; gap:10px; padding:8px 4px;
        }
        .cal-bar-sub, .cal-bar-secondary { display:block; color:var(--ed-ink-secondary); font-size:.76rem; }
        .cal-bar-val { text-align:right; }
        .cal-bar-title, .cal-bar-primary { font-weight:600; }
        .cal-bar-track, .cal-model-bar, .cal-cum-strip, .cal-tok-bar {
            display:flex; background:var(--ed-track); border-radius:4px; height:8px; overflow:hidden;
        }
        .cal-bar-fill, .cal-model-bar-fill { background:var(--ed-bar); }
        .is-peak .cal-bar-fill { background:var(--ed-selected); }
        .cal-cum-strip { height:24px; margin-top:10px; }
        .cal-cum-seg { padding:0; border:0; min-width:0; }
        .cal-cum-tone-0, .cal-tok-seg.is-input, .cal-tok-dot.is-input { background:var(--c1); }
        .cal-cum-tone-1, .cal-tok-seg.is-cache, .cal-tok-dot.is-cache { background:var(--c2); }
        .cal-cum-tone-2, .cal-tok-seg.is-cwrite, .cal-tok-dot.is-cwrite { background:var(--c3); }
        .cal-cum-tone-3, .cal-tok-seg.is-output, .cal-tok-dot.is-output { background:var(--c4); }
        .cal-cum-seg.is-peak { box-shadow:inset 0 0 0 1px var(--ed-ink); }
        .cal-peak-chip { display:grid; gap:4px; text-align:start; padding:6px; }
        .cal-peak-chip-v { font-size:1rem; }
        .cal-peak-banner { background:var(--ed-soft); padding:8px; }
        .cal-roi-banner { display:flex; flex-wrap:wrap; gap:8px; color:var(--ed-ink-secondary); font-size:.81rem; padding:8px; }
        .cal-roi-badge { color:var(--ed-ink); }

        /* Selected day and exact per-model measurements. */
        .cal-detail { padding:14px 0; }
        .cal-detail-date, .cal-day-total-val { font-size:1.12rem; font-weight:650; }
        .cal-detail-date .icon, .cal-clear-btn .icon { width:15px; height:15px; }
        .cal-source-badge, .cal-today-badge, .cal-live-badge { padding:2px 5px; background:var(--ed-surface-well); border-radius:4px; font-size:.8rem; }
        .cal-model-rows, .cal-cycles-details { margin-top:16px; }
        .cal-model-row, .cal-cycle-item { padding-block:10px; border-bottom:1px solid var(--ed-border); }
        .cal-model-name, .cal-gm-section-label, .cal-cycle-idx { font-weight:650; }
        .cal-model-bar { flex-basis:100%; height:5px; }
        .cal-tok-bar { height:12px; }
        .cal-tok-legend { margin-top:8px; gap:5px 12px; font-size:.81rem; }
        .cal-tok-dot { margin-inline-end:4px; }
        .cal-chip, .cal-chip-speed, .cal-tok-item {
            display:inline-flex; align-items:center; flex-wrap:wrap; gap:4px;
            color:var(--ed-ink-secondary); font-size:.81rem;
        }
        .cal-model-chips, .cal-cycle-stats { gap:4px 12px; }
        .cal-chip svg { width:13px; height:13px; flex:none; }
        .cal-chip-cost, .cal-tok-item strong { font-weight:600; color:var(--ed-ink); }
        .cal-cycles-summary { cursor:pointer; color:var(--ed-accent-text); padding-block:6px; }
        .cal-clear-section { margin-top:var(--ed-gap); }
        .cal-clear-btn, .cal-clear-confirm-btn, .cal-chip-errors { color:var(--ed-danger-text); }
        .cal-clear-btn { display:inline-flex; align-items:center; gap:6px; }
        .cal-clear-confirm { margin-block:10px; }
        .cal-clear-confirm-btn { border-color:var(--ed-danger); }
        #slot-calendar :focus-visible { outline:2px solid var(--ed-focus); outline-offset:1px; }
        #slot-calendar .cal-cum-seg:focus-visible { outline-color:var(--ed-surface); outline-offset:-2px; }
        @media (hover:hover) {
            :is(.cal-export-btn,.cal-pill-btn:not(.is-active),.cal-nav-btn,.cal-bar-row,.cal-peak-chip,.cal-clear-btn,.cal-cell,.cal-trend-day):enabled:hover { background:var(--ed-soft); }
            .cal-hm-cell:enabled:hover:not(.selected) { outline:1px solid var(--ed-ink); }
        }
        :is([data-acm-theme^=hc],[data-vscode-theme-kind^=vscode-high-contrast]) :is(.cal-hm-cell,.cal-hm-swatch,.cal-bar-track,.cal-tok-bar,.cal-model-bar,.cal-cum-seg,.cal-cell.has-data) { border:1px solid var(--ed-control-border); }
        .cal-hm-cell.has-data.cal-lvl-0 { border:1px dashed var(--ed-unknown); }
        @media (forced-colors:active) {
            :is(.cal-hm-cell,.cal-hm-swatch) {
                forced-color-adjust:none; --ed-bar:CanvasText; --ed-surface:Canvas; --ed-surface-well:Canvas;
                --ed-ink:CanvasText; --ed-focus:Highlight; --ed-unknown:CanvasText; --ed-control-border:CanvasText;
            }
            [data-a11y-pattern=true] .cal-lvl-1 svg { display:none; }
            [data-a11y-pattern=true] .cal-lvl-1 { background:radial-gradient(CanvasText 1.25px,Canvas 1.25px) 0 0/6px 6px; }
            :is(.cal-trend-track i,.cal-dot,.cal-bar-fill,.cal-model-bar-fill,.cal-ws-bar-fill,.cal-cum-seg) {
                forced-color-adjust:none; background:CanvasText!important; --ed-surface:Canvas;
            }
            .cal-cum-seg + .cal-cum-seg { border-inline-start:1px solid Canvas; }
            :is(.cal-cell,.cal-hm-cell,.cal-trend-day).selected { outline:2px solid Highlight; }
            .cal-hm-cell.has-data:not(.cal-lvl-0), .cal-pill-btn.is-active { border:2px solid ButtonText; }
        }
        @media (min-width:940px) {
            .cal-activity-card:has(.cal-trend):has(.cal-month-section) {
                display:grid; grid-template-columns:minmax(0,1.35fr) minmax(0,1fr); column-gap:var(--ed-pad,24px);
            }
            .cal-activity-card > :is(.cal-card-head,.cal-details-host,.cal-range-footer) { grid-column:1/-1; }
            .cal-activity-card:has(.cal-trend) .cal-month-section {
                grid-column:2; grid-row:2 / span 2; margin:0; padding-inline-start:20px; border-inline-start:1px solid var(--ed-border);
            }
            .cal-activity-card:not(:has(.cal-heatmap-section)) .cal-trend-track { height:180px; }
        }
        @media (max-width:760px) {
            .cal-kpi-grid, .cal-range-grid { grid-template-columns:repeat(2,minmax(0,1fr)); }
            .cal-controls-bar { gap:6px; }
            .cal-pill-btn { padding-inline:5px; }
        }
        @media (max-width:540px), (pointer:coarse) {
            .cal-heatmap-section { --cal-size:24px; }
            .cal-trend-day { font-size:.75rem; }
            .cal-cell-mini { display:none; }
            .cal-header-cell { display:grid; justify-content:center; }
            .cal-bar-row { grid-template-columns:1fr 1fr; gap:4px; }
            .cal-bar-track { grid-column:1/-1; grid-row:2; }
        }
    .cal-roi-advanced{margin-top:10px;border:1px solid var(--ed-border);border-radius:var(--ed-radius-sm);background:var(--ed-surface-well)}
.cal-roi-advanced-summary{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 10px;cursor:pointer;font-size:12px;font-weight:550;color:var(--ed-ink-secondary);list-style:none}
.cal-roi-advanced-summary::-webkit-details-marker{display:none}
.cal-roi-summary-pill{font-family:var(--ed-mono);font-size:11px;padding:1px 7px;border-radius:var(--ed-radius-pill);background:var(--ed-surface);border:1px solid var(--ed-border);color:var(--ed-ink)}
.cal-roi-advanced .cal-roi-banner{margin:0;border:none;border-top:1px solid var(--ed-border);border-radius:0 0 var(--ed-radius-sm) var(--ed-radius-sm)}
.cal-quota-caps-row{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;padding:7px 10px;border-top:1px solid var(--ed-border);font-size:11.5px;color:var(--ed-ink-secondary)}
.cal-quota-caps-label{font-weight:600;color:var(--ed-ink)}
.cal-quota-cap-chip{display:inline-flex;align-items:center;gap:4px;padding:1px 7px;border-radius:var(--ed-radius-pill);background:var(--ed-surface);border:1px solid var(--ed-border);color:var(--ed-ink);font-variant-numeric:tabular-nums}
.cal-ws-card-head{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px}
.cal-ws-list,.cal-swarm-groups,.cal-swarm-members{display:flex;flex-direction:column;gap:8px}
.cal-ws-row{padding:var(--ed-gap-sm);border-bottom:1px solid var(--ed-border)}
.cal-ws-row summary{cursor:pointer;color:var(--ed-accent-text)}
.cal-ws-row .cal-ws-head{display:inline-flex;width:calc(100% - 21px);vertical-align:middle}
.cal-ws-row[open]{background:var(--ed-surface-well)}
.cal-ws-row.is-unattributed{border-style:dashed}
.cal-ws-head,.cal-swarm-group-head,.cal-swarm-member{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;font-size:12px}
.cal-ws-name{font-weight:600;color:var(--ed-ink);overflow-wrap:anywhere}
.cal-ws-name.is-unattributed{color:var(--ed-ink-muted);font-style:italic}
.cal-ws-metrics,.cal-swarm-member-vals,.cal-swarm-split-meta{display:inline-flex;align-items:center;flex-wrap:wrap;gap:8px;font-size:11.5px;color:var(--ed-ink-secondary);font-variant-numeric:tabular-nums}
.cal-ws-bar-track{display:block;margin:5px 0 0 18px;height:5px;border-radius:999px;overflow:hidden;background:var(--ed-track)}
.cal-ws-bar-fill{display:block;height:100%;background:var(--ed-bar);border-radius:999px}
.cal-ws-bar-fill.is-unattributed{background:var(--ed-ink-muted)}
.cal-ws-unpriced{padding:1px 6px;border-radius:var(--ed-radius-pill);font-size:10.5px;background:var(--ed-warn-tint);color:var(--ed-warn-text);border:1px solid var(--ed-warn-border)}
.cal-swarm-group{padding-block:8px;border-bottom:1px solid var(--ed-border);display:flex;flex-direction:column;gap:6px}
.cal-swarm-member{padding:4px 8px;border-radius:var(--ed-radius-xs);background:var(--ed-surface);border:1px solid var(--ed-border)}
.cal-swarm-member-id,.cal-swarm-group-head strong{overflow-wrap:anywhere;min-width:0}
.cal-swarm-note,.cal-swarm-group summary{font-size:12px;color:var(--ed-ink-secondary)}
.cal-swarm-group summary{cursor:pointer;padding:4px 0}
.cal-swarm-members{margin-top:6px}
`;
}
