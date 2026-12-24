import type {
    QuotaCapBaselineComparison,
    QuotaCapConfidence,
    QuotaCapProjection,
    QuotaCapProvenance,
} from './core/quota-cap-estimator';

// ─── Language & Preference Types ──────────────────────────────────────────────

export type Language = 'en';

// ─── Translation Keys ────────────────────────────────────────────────────────

export interface TranslationEntry {
    en: string;
}

function parseTranslationCatalog(raw: string): Readonly<Record<string, TranslationEntry>> {
    const out: Record<string, TranslationEntry> = {};
    for (const line of raw.split('\n')) {
        if (!line) { continue; }
        const [key, en] = line.split('\t');
        if (key) { out[key] = { en: en ?? '' }; }
    }
    return out;
}

/**
 * Core live translation keys referenced across `src/` and existing tests.
 * Core live translation keys referenced across `src/` (English-only). */
export const CORE_TRANSLATIONS: Readonly<Record<string, TranslationEntry>> = /* @__PURE__ */ parseTranslationCatalog(`statusBar.initializing\tConnecting...
statusBar.disconnectedLabel\tContext: N/A
statusBar.backendNotFound\tAntigravity backend not found. Waiting for the language server or agy hub.
statusBar.backendConnectionLost\tConnection to the Antigravity backend was lost. Reconnecting...
statusBar.noConversationTooltip\tNo active conversation
statusBar.idle\tIdle
statusBar.name\tAnticlaudex
tooltip.modelOutput\tModel Output
tooltip.toolResults\tTool Results
tooltip.compressed\tContext was auto-compressed
tooltip.contextDecreased\tMeasured context decreased
tooltip.imageGen\tImage Gen
tooltip.lastCheckpoint\tLast Checkpoint
unit.tokens\ttokens
unit.token\tToken
telemetry.promptCache\tPrompt Cache
telemetry.cacheState.warm\tWarm
telemetry.cacheState.warmCached\tWarm (Cached)
telemetry.cacheState.warming\tWarming
telemetry.cacheState.cold\tCold
telemetry.totalLatency\tTotal
telemetry.latestCall\tLatest Call
telemetry.recentCalls\tRecent Calls
telemetry.sessionCost\tSession
telemetry.todayCost\tToday
telemetry.cost\tCost
telemetry.unpriced\tUnpriced
telemetry.rateChange\tPrice Notice
telemetry.retryWaste\tRetry Waste
telemetry.blendedInput\tEff. In
orchestrator.settings\tOrchestrator Settings
orchestrator.model\tOrchestrator Model
orchestrator.executor\tExecutor Model
orchestrator.planner\tPlanner
orchestrator.worker\tExecutor
orchestrator.crossPool\tCross-pool
quota.fiveHour\t5h
quota.weekly\tWeekly
quota.notice\tNotice
context.breakdown\tContext Breakdown
context.dotMatrix\tDot Matrix
context.barView\tBar View
context.effectiveBudget\tEffective Budget
context.nativeCeiling\tNative Ceiling
context.measured\tMeasured
context.estimated\tEstimated
context.postCompaction\tPost-Compaction
context.rewind\tRewind
context.awaitingGeneration\tAwaiting Generation
context.largestItems\tLargest Items
agent.lockToMain\tLock to Main Agent
agent.followActive\tFollow Active
agent.conversationSwitcher\tConversation Switcher
agent.subagents\tSubagents
service.localService\tLocal Service
turn.coldStart\tCold Start
turn.partialStart\tPartial Start
turn.warmStart\tWarm Start
turn.lastTurnCache\tLast-Turn Cache
turn.sessionCache\tSession Cache
quota.runway\tQuota Runway
quota.safeBeforeReset\tLikely to last until reset
quota.exhaustsIn\tExhausts In
quota.cachedStale\tCached / Stale
quota.customModelIsolated\tCustom Model Isolated
action.copyContextReport\tCopy /context Report
action.copyHandoffPrompt\tCopy Handoff Prompt
action.copied\tCopied
surface.antigravityApp\tAntigravity App
surface.antigravityIde\tAntigravity IDE
nav.profile\tProfile
profile.accountInfo\tProfile
overview.compactionLimit\tCompaction Limit
panel.currentSessionLabel\tCurrent Session`);

/**
 * Phase 3 Wave 3B translation catalog (v1.18.0 IA, Cache 5m TTL, Decode vs E2E speed,
 * 5h/7d/tightest & Remaining/Used quotas, Weekly Active-Hours Forecast, Workspace Leaderboard,
 * Plan ROI reference disclaimer, Swarm/Subagent tracking, Handoff v2, Compaction Recovery Brief,
 * 6-tab Settings / JSON backup / Redacted diagnostics, and A11y polite live-region announcements).
 */
export const PHASE3_TRANSLATIONS: Readonly<Record<string, TranslationEntry>> = /* @__PURE__ */ parseTranslationCatalog(`nav.overview\tOverview
nav.modelCalls\tModel Calls
nav.sessions\tSessions
nav.usageCost\tUsage & Cost
nav.modelsQuotas\tModels & Quotas
nav.settings\tSettings
nav.about\tAbout
cache.ttl5mHeuristic\t5m Idle TTL (Heuristic)
cache.ttlWarm\tWarm (<3m idle)
cache.ttlExpiring\tExpiring Soon (3m–5m idle)
cache.ttlColdPredicted\tPredicted Cold Start (>5m idle)
cache.measuredMiss\tMeasured Cache Miss
cache.measuredReuse\tMeasured Cache Reuse
cache.possibleMissCause\tPossible Cache-Miss Cause
cache.cause.idleTtl\tLikely exceeded 5m idle TTL (heuristic)
cache.cause.modelSwitch\tPossible cause: model switched
cache.cause.branchChange\tPossible cause: conversation or branch changed
cache.cause.compaction\tPossible cause: prefix invalidated by compaction
cache.cause.promptEdit\tPossible cause: system prompt or tool schema changed
cache.cause.clockJump\tClock jump or sleep wake detected; TTL estimate paused
cache.unreported\tCache counts unreported
speed.decode\tDecode Speed
speed.e2eModelCall\tE2E Speed (Model Call)
speed.e2eScopeHint\tModel-call level: output / (TTFT + streaming), excluding tool execution
speed.ttft\tTTFT
speed.sampleCoverage\tSample Coverage
speed.waiting\tWaiting for first output
speed.shortSample\tShort sample
speed.missing\tSpeed unavailable
speed.phaseBar\tCall Latency Breakdown
modelCalls.filterAnomaly\tFailures, retries, long waits or no reuse
modelCalls.filterAll\tAll Model Calls
quota.window5h\t5-hour window
quota.window7d\tWeekly window
quota.windowTightest\tLower remaining quota
quota.directionRemaining\tRemaining
quota.directionUsed\tUsed
quota.weeklyActiveForecast\tWeekly Active-Hours Forecast
quota.insufficientHistory\tInsufficient history
quota.activeHoursSample\tObserved Active Hours
quota.burnRate\tActive Burn Rate
context.basisCompaction\tCompaction Limit
context.basisNative\tNative Window Limit
context.compactionWarning\tApproaching Auto-Compaction Limit
panel.freeze\tFreeze Panel
panel.unfreeze\tResume Live Updates
panel.frozenHint\tRefresh paused. Requests can still run.
usage.workspaceLeaderboard\tWorkspace Project Leaderboard
usage.unattributed\tUnattributed
usage.planRoiTitle\tPlan ROI Reference
usage.planRoiDisclaimer\tAPI equivalent reference ratio, not actual billing
usage.exportMarkdown\tExport Markdown
usage.exportCsv\tExport CSV
usage.exportJson\tExport JSON
usage.emptyDateRange\tNo dates selected — export will be empty
usage.currencyCad\tCAD (CA$)
swarm.liveTracking\tSwarm / Subagent Live Tracking
swarm.rootLabel\tRoot Session
swarm.inspectedWorker\tInspected Worker
swarm.inspect\tMember details
swarm.openOverview\tOpen member overview
swarm.noTrajectory\tThe member is absent from this host’s session list. Open its overview to request data directly.
swarm.readUnavailable\tNo measurement is available for this member.
swarm.opening\tOpening member overview…
swarm.stillOpening\tStill reading member data…
swarm.openFailed\tMember overview could not be loaded. Refresh and try again.
swarm.backToMain\tBack to Main
swarm.retarget\tRetarget Lock Here
swarm.retargetPrompt\tNew main conversation detected in another pane
swarm.pendingUnavailable\tPending / Unavailable
swarm.directCost\tMember cost estimate
swarm.groupCost\tGroup cost estimate
swarm.noCalls\tNo calls recorded
swarm.noPrice\tNo reference price
swarm.costCoverage\tMembers with recorded calls
swarm.unpricedCalls\tUnpriced Calls
swarm.assignedModel\tAssigned Model
swarm.measuredModel\tMeasured Model
swarm.partialCoverage\tSome members still refreshing
swarm.lastObserved\tLast Observed
handoff.previewTitle\tHandoff v2 Preview
handoff.readOnlyNotice\tRead-only preview — review before copying; never auto-injected
compaction.recoveryTitle\tCompaction Recovery Brief
compaction.recoverySubtitle\tRead-only summary for the latest compaction event
compaction.dismissBrief\tDismiss Brief
settings.group.general\tGeneral & Language
settings.group.telemetry\tMetrics, refresh & alerts
settings.group.overlays\tOverlays & CDP
settings.group.costHistory\tCost, Currency & History
settings.group.backupDiag\tStorage, backup & diagnostics
settings.exportJsonBackup\tBack up settings
settings.importJsonBackup\tImport settings
settings.exportRedactedDiag\tExport redacted diagnostics
settings.backupExclusions\tExcludes credentials, permissions, paths, release details and live session IDs. Review diagnostics before sharing.
settings.hudApp\tApp panel status strip
settings.hudIde\tIDE panel status strip
settings.hudAutoHideOverview\tHide the strip on Overview
settings.privacyMask\tPrivacy Mask (Hide Account & Paths)
a11y.statusRegionLabel\tMonitor status announcements
a11y.tabChanged\tSwitched view
a11y.panelFrozen\tPanel refresh paused
a11y.panelResumed\tPanel refresh resumed
a11y.lockAnchored\tLocked to root conversation
a11y.lockReleased\tConversation lock released
a11y.workerInspected\tViewing a helper. Main session stays pinned.
a11y.returnedToMain\tReturned to main conversation
a11y.settingsSaved\tSettings saved
a11y.settingsSaveFailed\tFailed to save settings
a11y.popoverDismissHint\tPress Escape to close details
a11y.privacyMasked\tAccount details and paths hidden
a11y.privacyRevealed\tAccount details and paths may be visible
quota.estApiEqvCap\tEst. API-Eqv Cap
quota.estRemainingValue\tEst. Remaining Value
quota.estUsedValue\tEst. Used Value
quota.capDisclaimer\tBased on local API rates. Check the provider for actual limits and charges.
quota.provenance.live\tCurrent Cycle estimate
quota.provenance.preliminary\tPreliminary (<5% used)
quota.provenance.historical\tEstimated from past cycles
quota.provenance.pinned\tPinned Baseline
quota.provenance.calibrating\tAwaiting readings
quota.cycleHistoryTitle\tCycle Quota History
quota.partialUnpricedNote\tIncludes unpriced model calls; excluded from baseline median.
quota.overageFrozenNote\tFrozen at 0% remaining so AI Credit overages do not inflate cap.
quota.baseline.shrunk\tLower vs Baseline
quota.baseline.expanded\tHigher vs Baseline
quota.baseline.stable\tNear baseline
quota.baseline.mixShift\tUsage mix changed
quota.baseline.mixCacheNote\tInput reuse changed by at least 20 percentage points. This affects the estimate per quota point.
quota.baseline.mixModelNote\tThe most-used model changed. Quota weights may differ from API rates.
quota.baseline.rollingMedian\tRolling Median
quota.action.pinBaseline\tPin Baseline
quota.action.unpinBaseline\tUnpin Baseline
quota.agyUsage.calibrate\tCalibrate via agy usage
quota.agyUsage.calibrating\tRunning agy usage…
quota.agyUsage.calibrated\tSynced fresh server quota via agy usage
quota.agyUsage.notFound\tagy CLI not found on this machine
quota.agyUsage.cooldown\tPlease wait before running agy usage again
quota.agyUsage.unverifiedAccount\tCLI account unverified — isolated from multi-account history
settings.showQuotaValue\tShow estimated quota value
settings.showQuotaValueHint\tWhen available, the status bar, panel strip and quota bars show estimates based on API rates. See your provider for actual charges.
settings.showPanelHoverTooltips\tShow panel hover tooltips
settings.showPanelHoverTooltipsHint\tWhen off, click a help icon or pinnable badge, or press Enter or Space to see details.
modelCalls.scopeCurrentCycle\tCurrent Cycle / Today
modelCalls.scopeActiveSession\tActive Session
modelCalls.scopeAllRetained\tAll Retained History
modelCalls.subagentBadge\tSubagent
modelCalls.historicalDayBadge\tPrior Day`);

/** Explicit set of v1.18.4 quota-cap, `agy usage`, and call-log scope keys. */
export const V1184_TRANSLATION_KEYS: ReadonlySet<string> = /* @__PURE__ */ new Set([
    'quota.estApiEqvCap',
    'quota.estRemainingValue',
    'quota.estUsedValue',
    'quota.capDisclaimer',
    'quota.provenance.live',
    'quota.provenance.preliminary',
    'quota.provenance.historical',
    'quota.provenance.pinned',
    'quota.provenance.calibrating',
    'quota.cycleHistoryTitle',
    'quota.partialUnpricedNote',
    'quota.overageFrozenNote',
    'quota.baseline.shrunk',
    'quota.baseline.expanded',
    'quota.baseline.stable',
    'quota.baseline.mixShift',
    'quota.baseline.mixCacheNote',
    'quota.baseline.mixModelNote',
    'quota.baseline.rollingMedian',
    'quota.action.pinBaseline',
    'quota.action.unpinBaseline',
    'quota.agyUsage.calibrate',
    'quota.agyUsage.calibrating',
    'quota.agyUsage.calibrated',
    'quota.agyUsage.notFound',
    'quota.agyUsage.cooldown',
    'quota.agyUsage.unverifiedAccount',
    'settings.showQuotaValue',
    'settings.showQuotaValueHint',
    'modelCalls.scopeCurrentCycle',
    'modelCalls.scopeActiveSession',
    'modelCalls.scopeAllRetained',
    'modelCalls.subagentBadge',
    'modelCalls.historicalDayBadge',
]);

/** Explicit set of Phase 3 Wave 3B catalog keys for programmatic dead-key audits. */
export const PHASE3_WAVE3B_KEYS: ReadonlySet<string> = /* @__PURE__ */ new Set(/* @__PURE__ */ Object.keys(PHASE3_TRANSLATIONS));

/** All translatable string keys used across the extension and Antigravity App UI. */
export const translations: Record<string, TranslationEntry> = /* @__PURE__ */ Object.assign(
    {},
    CORE_TRANSLATIONS,
    PHASE3_TRANSLATIONS,
);

// ─── Display Language ────────────────────────────────────────────────────────

/** The UI is English only. Kept so existing `lang` arguments stay typed. */
export function getLanguage(): Language {
    return 'en';
}

// ─── Translation & Formatting Helpers ────────────────────────────────────────

/**
 * Translate a key to the current (or explicitly requested) language.
 *
 * Returns English text only.
 */
export function t(key: string, _lang: Language = 'en'): string {
    const entry = translations[key];
    return entry ? entry.en : key;
}

export function escapeHtml(text: string): string {
    return text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/**
 * Translate a catalog key directly into escaped HTML.
 */
export function tHtml(key: string, _lang: Language = 'en', _separator: string = ' / '): string {
    const entry = translations[key];
    return entry ? escapeHtml(entry.en) : escapeHtml(key);
}

/**
 * Format a finite number using the extension's UI locale (`en-US`)
 * rather than the host OS locale so separators stay consistent across platforms.
 */
export function formatNumber(
    value: number,
    options?: Intl.NumberFormatOptions,
    _lang: Language = 'en',
): string {
    return value.toLocaleString('en-US', options);
}

/**
 * Format a wall-clock timestamp in deterministic 24-hour `HH:MM:SS` using explicit
 * UI locale (`zh-CN` for `'zh'`, `en-US` for `'en'`/`'both'`) instead of host OS locale.
 */
export function formatClockTime(date: Date, _lang: Language = 'en'): string {
    if (!(date instanceof Date) || !Number.isFinite(date.getTime())) {
        return '--:--:--';
    }
    const formatted = date.toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
        hourCycle: 'h23',
    });
    // Guard older ICU builds that occasionally emit "24:MM:SS" for midnight.
    return formatted.startsWith('24:') ? `00:${formatted.slice(3)}` : formatted;
}

// ─── v1.18.4 Quota Cap, Baseline & Call-Log Scope Formatters ─────────────────

export type RecentCallsScopeMode = 'current_cycle' | 'active_session' | 'all_retained';

export interface QuotaCapTextFormatOptions {
    lang?: Language | null;
    /** Render compact numeric pair (`~$31.20 / ~$45.00`) for HUD / StatusBar / narrow chips. */
    compact?: boolean;
}

/**
 * Format an implied quota cap & remaining/used value projection as English text.
 */
export function formatQuotaCapValueText(
    projection: Pick<
        QuotaCapProjection,
        'isEstimated' | 'provenance' | 'directionMode' | 'formattedPrimary' | 'formattedCap'
    >,
    options: QuotaCapTextFormatOptions = {},
): string {
    const effLang: Language = 'en';
    if (projection.provenance === 'custom_model_isolated') {
        return t('quota.customModelIsolated', effLang);
    }
    if (!projection.isEstimated) {
        return t('quota.provenance.calibrating', effLang);
    }
    if (options.compact) {
        return `${projection.formattedPrimary} / ${projection.formattedCap}`;
    }

    if (projection.directionMode === 'used') {
        return `${projection.formattedPrimary} used / ${projection.formattedCap} est.`;
    }
    return `${projection.formattedPrimary} left / ${projection.formattedCap} est.`;
}

/**
 * Format localized provenance badge label (`Current Cycle`, `Preliminary (<5% used)`,
 * `Historical Ref`, `Pinned Baseline`, `Calibrating`, or `Custom Model Isolated`).
 */
export function formatQuotaCapProvenanceLabel(
    provenance: QuotaCapProvenance,
    confidence: QuotaCapConfidence = 'calibrated',
    lang: Language = 'en',
): string {
    switch (provenance) {
        case 'custom_model_isolated':
            return t('quota.customModelIsolated', lang);
        case 'live_cycle':
            return confidence === 'preliminary'
                ? t('quota.provenance.preliminary', lang)
                : t('quota.provenance.live', lang);
        case 'historical_median':
            return t('quota.provenance.historical', lang);
        case 'pinned_baseline':
            return t('quota.provenance.pinned', lang);
        case 'calibrating':
        default:
            return t('quota.provenance.calibrating', lang);
    }
}

/**
 * Format baseline comparison status badge (`Lower vs Baseline -25%`, `Workload Mix Shift`, etc.).
 */
export function formatQuotaCapBaselineBadge(
    comparison: Pick<QuotaCapBaselineComparison, 'status' | 'deltaPct'>,
    lang: Language = 'en',
): string {
    const pctSuffix = typeof comparison.deltaPct === 'number' && Number.isFinite(comparison.deltaPct)
        ? ` (${comparison.deltaPct >= 0 ? '+' : ''}${Math.round(comparison.deltaPct * 100)}%)`
        : '';

    switch (comparison.status) {
        case 'shrunk':
            return `${t('quota.baseline.shrunk', lang)}${pctSuffix}`;
        case 'expanded':
            return `${t('quota.baseline.expanded', lang)}${pctSuffix}`;
        case 'mix_shift_likely':
            return `${t('quota.baseline.mixShift', lang)}${pctSuffix}`;
        case 'stable':
            return t('quota.baseline.stable', lang);
        case 'insufficient_history':
        default:
            return t('quota.insufficientHistory', lang);
    }
}

/**
 * Return localized workload-mix explanation when `status === 'mix_shift_likely'`.
 */
export function formatQuotaCapMixShiftNote(
    comparison: Pick<QuotaCapBaselineComparison, 'status' | 'mixNoteReason'>,
    lang: Language = 'en',
): string {
    if (comparison.status !== 'mix_shift_likely') {
        return '';
    }
    if (comparison.mixNoteReason === 'model_shift') {
        return t('quota.baseline.mixModelNote', lang);
    }
    return t('quota.baseline.mixCacheNote', lang);
}

/**
 * Format localized Recent Calls scope filter label (`current_cycle`, `active_session`, `all_retained`).
 */
export function formatRecentCallsScopeLabel(
    scope: RecentCallsScopeMode,
    lang: Language = 'en',
): string {
    switch (scope) {
        case 'active_session':
            return t('modelCalls.scopeActiveSession', lang);
        case 'all_retained':
            return t('modelCalls.scopeAllRetained', lang);
        case 'current_cycle':
        default:
            return t('modelCalls.scopeCurrentCycle', lang);
    }
}

// ─── v2.1 Unified 56-Key 4-Way Glossary, Dual-Layer ? Tips & PlainCopyLint ───

export type CopyRegister = 'plain' | 'technical';
export type InterpolationParams = Readonly<Record<string, string | number>>;

export interface GlossaryEntry {
    readonly enPlain: string;
    readonly enTechnical: string;
    /** Marks full prose sentences (kept for callers that format prose differently). */
    readonly isProse?: boolean;
}

export const V2_GLOSSARY_KEYS = [
    'nav.overview',
    'nav.requests',
    'nav.sessions',
    'nav.context',
    'nav.usage',
    'nav.quotas',
    'nav.settings',
    'nav.about',
    'overview.title',
    'lock.toggle',
    'lock.workerBanner',
    'lock.backToMain',
    'ctx.basis.compaction',
    'ctx.basis.native',
    'ctx.cta.inspect',
    'ctx.cta.largest',
    'ctx.view.map',
    'ctx.view.grid',
    'ctx.prov.exact',
    'ctx.prov.reconciled',
    'ctx.headroom',
    'ctx.health.facets',
    'ctx.tuning.title',
    'ctx.inspector.badge',
    'perf.speedUnit',
    'perf.speedTtft',
    'cache.gemini',
    'cache.claude5m',
    'cache.claude1h',
    'cache.unreported',
    'cache.netWriteCost',
    'req.payloadChip',
    'req.chartModes',
    'req.metrics.7',
    'wf.stages.5',
    'team.header',
    'team.scopeToggle',
    'sess.views',
    'sess.badges',
    'sess.toolCats.9',
    'usage.heatmap',
    'usage.costToggle',
    'quota.direction',
    'quota.pace.under',
    'quota.pace.on',
    'quota.pace.over',
    'quota.eta.safe',
    'quota.eta.deplete',
    'quota.curve',
    'ambient.names',
    'settings.themes',
    'settings.a11y',
    'settings.register',
    'settings.launcher',
    'settings.storage',
    'privacy.maskedToken',
] as const;

export type GlossaryKey = (typeof V2_GLOSSARY_KEYS)[number];

// The browser repaints only this heading. Keep its copy independent of the full glossary.
const OVERVIEW_TITLE: GlossaryEntry = {
    enPlain: 'Live Conversation Status',
    enTechnical: 'Live Mission Control',
};

/** Canonical 56-key plain/technical glossary catalog (`ARCHITECTURE_DEV_SPEC.md` §6.5.B). */
export const V2_GLOSSARY: Readonly<Record<GlossaryKey, GlossaryEntry>> = {
    'nav.overview': {
        enPlain: 'Overview',
        enTechnical: 'Overview',
    },
    'nav.requests': {
        enPlain: 'Requests',
        enTechnical: 'Requests',
    },
    'nav.sessions': {
        enPlain: 'Sessions',
        enTechnical: 'Sessions',
    },
    'nav.context': {
        enPlain: 'Context',
        enTechnical: 'Context',
    },
    'nav.usage': {
        enPlain: 'Usage & Cost',
        enTechnical: 'Usage & Cost',
    },
    'nav.quotas': {
        enPlain: 'Quotas',
        enTechnical: 'Quotas',
    },
    'nav.settings': {
        enPlain: 'Settings',
        enTechnical: 'Settings',
    },
    'nav.about': {
        enPlain: 'About',
        enTechnical: 'About',
    },
    'overview.title': OVERVIEW_TITLE,
    'lock.toggle': {
        enPlain: 'Lock to Main Chat',
        enTechnical: 'Lock Root Session',
    },
    'lock.workerBanner': {
        enPlain: 'Inspecting helper: {name}',
        enTechnical: 'Inspecting worker: {name}',
        isProse: true,
    },
    'lock.backToMain': {
        enPlain: '← Back to Main Chat',
        enTechnical: '← Back to Coordinator',
    },
    'ctx.basis.compaction': {
        enPlain: 'Auto-summary {cap}',
        enTechnical: 'Compaction limit {cap}',
    },
    'ctx.basis.native': {
        enPlain: 'Model capacity {cap}',
        enTechnical: 'Native window {cap}',
    },
    'ctx.cta.inspect': {
        enPlain: 'Inspect Space →',
        enTechnical: 'Open Context Anatomy →',
    },
    'ctx.cta.largest': {
        enPlain: 'Locate Largest Item →',
        enTechnical: 'Inspect Top Partition Item →',
    },
    'ctx.view.map': {
        enPlain: 'Area map',
        enTechnical: 'Token-weighted treemap',
    },
    'ctx.view.grid': {
        enPlain: 'Block Grid',
        enTechnical: '400-Cell Waffle (50×8)',
    },
    'ctx.prov.exact': {
        enPlain: 'Exact',
        enTechnical: 'Exact (Host RPC)',
    },
    'ctx.prov.reconciled': {
        enPlain: 'Estimate aligned to total',
        enTechnical: '~Est. (Byte-Weighted Reconciled)',
    },
    'ctx.headroom': {
        enPlain: 'About {n} turns left',
        enTechnical: '~{n} turns headroom',
        isProse: true,
    },
    'ctx.health.facets': {
        enPlain: 'Input reuse · Starting size · Growth · Success rate',
        enTechnical: 'Cache · Lean Start · Pace · Reliability',
    },
    'ctx.tuning.title': {
        enPlain: 'Space-Saving Simulator',
        enTechnical: 'Counterfactual Compaction & Pruning',
    },
    'ctx.inspector.badge': {
        enPlain: 'Read live from disk · never stored',
        enTechnical: 'In-memory ctxtext stream · zero retention',
    },
    'perf.speedUnit': {
        enPlain: '{v} tok/s',
        enTechnical: '{v} tok/s',
    },
    'perf.speedTtft': {
        enPlain: 'Output {v} tok/s · First output after {ttft}',
        enTechnical: 'Decode {v} tok/s · TTFT {ttft}',
        isProse: true,
    },
    'cache.gemini': {
        enPlain: 'Last input reuse {p}% · {age} idle',
        enTechnical: 'Implicit LRU reuse {p}% · {age} idle',
        isProse: true,
    },
    'cache.claude5m': {
        enPlain: 'Last input reuse {p}% · About 5 min of caching',
        enTechnical: 'Ephemeral ~5m reuse {p}%',
        isProse: true,
    },
    'cache.claude1h': {
        enPlain: 'Last input reuse {p}% · 1-hour cache',
        enTechnical: 'Ephemeral 1h reuse {p}%',
        isProse: true,
    },
    'cache.unreported': {
        enPlain: 'Input reuse unavailable',
        enTechnical: 'Unreported cache telemetry (excluded)',
        isProse: true,
    },
    'cache.netWriteCost': {
        enPlain: 'Net cache write +{p}%',
        enTechnical: 'Cache write surcharge +{p}%',
    },
    'req.payloadChip': {
        enPlain: 'What Each Request Sends',
        enTechnical: 'Upstream Payload Anatomy',
    },
    'req.chartModes': {
        enPlain: 'Bars / Lines',
        enTechnical: 'Stacked/Marker Bars / Monotone-X',
    },
    'req.metrics.7': {
        enPlain: 'Usage · Est. cost · Requests · Speed · Initial wait · Context change · Input reuse',
        enTechnical: 'Tokens · Cost · Count · Decode · TTFT · Context Δ · Cache %',
    },
    'wf.stages.5': {
        enPlain: '1.Idle & Cache · 2.First Token · 3.Thinking(~Est) · 4.Streaming(~Est) · 5.Tool Gap',
        enTechnical: '1.Idle & Empirical · 2.TTFT · 3.Thinking(~Est) · 4.Decode(~Est) · 5.Tool Gap',
    },
    'team.header': {
        enPlain: 'Parallel Team (Main + {n} helpers)',
        enTechnical: 'Swarm Topology (Coordinator + {n}×)',
    },
    'team.scopeToggle': {
        enPlain: 'With Parallel Helpers ↔ This Chat Only',
        enTechnical: 'Swarm Roll-up ↔ Self Only',
    },
    'sess.views': {
        enPlain: 'Conversation Tree ↔ Usage Patterns',
        enTechnical: 'Session Tree ↔ Activity Bento',
    },
    'sess.badges': {
        enPlain: 'Rewound · Auto-summarized',
        enTechnical: 'Branch Rewind · Checkpoint Compaction',
    },
    'sess.toolCats.9': {
        enPlain: 'Read File · Run Cmd · Edit Code · Search · Write File · Find Path · Subtasks · MCP Tools · Other',
        enTechnical: 'Read · Exec · Edit · Grep · Write · Glob · Subagent · MCP · Other',
    },
    'usage.heatmap': {
        enPlain: 'Daily usage',
        enTechnical: 'Daily usage heatmap (quartiles)',
    },
    'usage.costToggle': {
        enPlain: 'Est. cost with reuse ↔ Without reuse ({p}% difference)',
        enTechnical: 'With-Cache API Equiv. ↔ Uncached Base',
    },
    'quota.direction': {
        enPlain: 'Remaining First ↔ Used %',
        enTechnical: 'Left ↔ Used',
    },
    'quota.pace.under': {
        enPlain: 'Usage trails elapsed time by {p} percentage points',
        enTechnical: 'Pace −{p} pp',
        isProse: true,
    },
    'quota.pace.on': {
        enPlain: 'Usage near even pace',
        enTechnical: 'Pace within ±5 pp',
        isProse: true,
    },
    'quota.pace.over': {
        enPlain: 'Usage leads elapsed time by {p} percentage points',
        enTechnical: 'Pace +{p} pp',
        isProse: true,
    },
    'quota.eta.safe': {
        enPlain: 'Likely to last until reset',
        enTechnical: 'Active/EWMA OLS: lasts past reset',
        isProse: true,
    },
    'quota.eta.deplete': {
        enPlain: 'May run out {time} at this pace',
        enTechnical: 'Active/EWMA OLS: depletes {time}',
        isProse: true,
    },
    'quota.curve': {
        enPlain: 'Quota Burn Trend',
        enTechnical: 'quotaCurve (Even-Burn + OLS)',
    },
    'ambient.names': {
        enPlain: 'Top Bar Pill · Composer Ring · IDE Status Bar · Panel HUD · Terminal Line',
        enTechnical: 'TopBar CDP Pill · Composer Ring · IDE Status Bar · #nativeHudHost · agy-statusline',
    },
    'settings.themes': {
        enPlain: 'Light · Dark · Paper · Ink',
        enTechnical: 'Light · Dark · Paper · Ink',
    },
    'settings.a11y': {
        enPlain: 'Chart patterns',
        enTechnical: 'Chart patterns (SVG)',
    },
    'settings.register': {
        enPlain: 'Plain Language ↔ Developer Terms',
        enTechnical: 'copyRegister: plain ↔ technical',
    },
    'settings.launcher': {
        enPlain: 'Antigravity Overlay Enhancer Launcher',
        enTechnical: 'Zero-Patch Persistent CDP Launcher',
    },
    'settings.storage': {
        enPlain: 'Local records & cleanup',
        enTechnical: 'Sharded storage & cleanup',
    },
    'privacy.maskedToken': {
        enPlain: '[Masked]',
        enTechnical: '[Redacted / Masked]',
    },
};

export type ShortNavTabId =
    | 'overview'
    | 'requests'
    | 'sessions'
    | 'context'
    | 'usage'
    | 'quotas'
    | 'settings';

export const SHORT_NAV_LABELS: Readonly<Record<ShortNavTabId, string>> = {
    overview: 'Home',
    requests: 'Calls',
    sessions: 'Chats',
    context: 'Ctx',
    usage: 'Usage',
    quotas: 'Quota',
    settings: 'Prefs',
};

let currentCopyRegister: CopyRegister = 'plain';

export function isCopyRegister(value: unknown): value is CopyRegister {
    return value === 'plain' || value === 'technical';
}

export function getCopyRegister(): CopyRegister {
    return currentCopyRegister;
}

export function setCopyRegisterInMemory(register: CopyRegister): CopyRegister {
    if (isCopyRegister(register)) {
        currentCopyRegister = register;
    }
    return currentCopyRegister;
}

function interpolateTemplate(template: string, params?: InterpolationParams): string {
    if (!params) {
        return template;
    }
    return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (full, token: string) => {
        if (Object.prototype.hasOwnProperty.call(params, token)) {
            return String(params[token]);
        }
        return full;
    });
}

export function tReg(
    key: GlossaryKey,
    params?: InterpolationParams,
    register: CopyRegister = currentCopyRegister,
    langOverride?: Language,
): string {
    const entry = V2_GLOSSARY[key];
    if (!entry) {
        return key;
    }
    void langOverride;
    const reg: CopyRegister = isCopyRegister(register) ? register : 'plain';
    return interpolateTemplate(reg === 'technical' ? entry.enTechnical : entry.enPlain, params);
}

export function tOverviewTitleHtml(register: CopyRegister, _lang?: Language): string {
    return escapeHtml(register === 'technical' ? OVERVIEW_TITLE.enTechnical : OVERVIEW_TITLE.enPlain);
}

export function tRegHtml(
    key: GlossaryKey,
    params?: InterpolationParams,
    register: CopyRegister = currentCopyRegister,
    langOverride?: Language,
): string {
    const entry = V2_GLOSSARY[key];
    if (!entry) {
        return escapeHtml(key);
    }
    void langOverride;
    const reg: CopyRegister = isCopyRegister(register) ? register : 'plain';
    return escapeHtml(interpolateTemplate(reg === 'technical' ? entry.enTechnical : entry.enPlain, params));
}

/** Returns the compact `<= 640px` `AUX_PANE` short 7-tab label (`Home..Prefs`). */
export function getShortNavLabel(tabId: ShortNavTabId): string {
    return SHORT_NAV_LABELS[tabId];
}

// ─── 17-Topic Dual-Layer ? Explain Catalog (`#acmRichTipPopover`) ─────────────

export interface DualLayerTipCopy {
    readonly titleEn: string;
    readonly plainSummaryEn: string;
    readonly whenToCareEn: string;
    readonly techProvenanceEn: string;
}

export const DUAL_LAYER_TIP_TOPICS = [
    'cache',
    'speed',
    'cap',
    'pace',
    'treemap',
    'rollup',
    'health',
    'simulator',
    'waterfall',
    'rootLock',
    'orchestrator',
    'focusTime',
    'storage',
    'quotaWeights',
    'quotaValuationBasis',
    'payload',
    'privacy',
] as const;

export type DualLayerTipTopic = (typeof DUAL_LAYER_TIP_TOPICS)[number];

const QUOTA_WEIGHTS_TIP: DualLayerTipCopy = {
    titleEn: 'How models share quota',

    plainSummaryEn: 'Models in a group share quota. The 5-hour and weekly limits reset separately. Check which has less left.',

    whenToCareEn: 'Model mix and input reuse affect the estimate. A lower value does not establish a quota cut.',

    techProvenanceEn: 'Empirical C_pool = Σ(w_m·Δcost_m)/ΣΔq. Neon and Hydrogen use 1, Carbon and Argon a prior of 3. Orchestrator follows the base. The 4× weekly ratio is empirical. Unpriced routes can limit coverage.',
};

export const DUAL_LAYER_TIPS: Readonly<Record<DualLayerTipTopic, DualLayerTipCopy>> = {
    cache: {
        titleEn: 'Input reuse',

        plainSummaryEn: 'Models can read some input from cache. The calculation includes reported zeros and excludes missing readings.',

        whenToCareEn: 'Reuse alone cannot tell you how much money, time or space you saved. For repeated zeros, check for model or input changes.',

        techProvenanceEn: 'Input-weighted ΣcacheRead / Σ(input + cacheRead + cacheWrite). Excludes missing readings and zero-token aborts.',
    },
    speed: {
        titleEn: 'Output speed and initial wait',

        plainSummaryEn: 'Output speed counts tokens per second after output starts. Initial wait starts when the request is sent.',

        whenToCareEn: 'A wait over 4 seconds is a filter. The request may still succeed.',

        techProvenanceEn: 'Decode = output tokens / streaming seconds. Model-call E2E includes TTFT and excludes tool execution. Short-sample rules vary by view.',
    },
    cap: {
        titleEn: 'Auto-summary guide and model capacity',

        plainSummaryEn: 'The app may summarize older messages as a chat grows. The guide estimates room before that happens. The app decides when.',

        whenToCareEn: 'Switching the basis recalculates the percentage and room left. Your model and messages stay the same. The 200K marker is for reference.',

        techProvenanceEn: 'Usage ÷ compactionLimit or nativeLimit. Full observations default to 65% / 80% on the higher of selected and compaction usage. Overview uses 65% / 85% for basic readings alone.',
    },
    pace: {
        titleEn: 'Quota usage and resets',

        plainSummaryEn: 'The 5-hour and weekly limits are separate. A bar shows quota, and its tick tracks time in that cycle.',

        whenToCareEn: 'If usage outpaces elapsed time, quota may run out before reset. Forecasts change with usage.',

        techProvenanceEn: 'Used quota thresholds are 65% / 85%. Pace = used% − elapsed%, with a ±5 pp tolerance. Active-segment EWMA / OLS forecasts are account-specific.',
    },
    treemap: {
        titleEn: 'Context shares and grid',

        plainSummaryEn: 'Shares use the sum of category tokens. Unclassified content counts as used. Free space is separate.',

        whenToCareEn: 'The category total can differ from current usage. Check the list for items too small to fill a cell.',

        techProvenanceEn: 'Treemap area scales linearly with tokens. The 400-cell grid rounds shares using the largest remainder method.',
    },
    rollup: {
        titleEn: 'Main session and helper totals',

        plainSummaryEn: 'Totals include recorded helper usage and estimated costs. Each session has its own context percentage.',

        whenToCareEn: 'Check which members and priced requests are included. Missing records limit coverage.',

        techProvenanceEn: 'Uses conversation_summaries.parent_conversation_id and topology-edges.json to link members, including completed helpers.',
    },
    health: {
        titleEn: 'Session score',

        plainSummaryEn: 'The score out of 100 combines input reuse, context pressure, growth and reliability.',

        whenToCareEn: 'Check each measure when the score changes. The total alone cannot explain why.',

        techProvenanceEn: 'Weights are 30%, 20%, 25% and 25%, respectively. No sessions means no score.',
    },
    simulator: {
        titleEn: 'Estimate the effect of summarizing',

        plainSummaryEn: 'Compare estimated usage for different summary times and shorter tool output on this model.',

        whenToCareEn: 'Simulation leaves the chat and model settings unchanged.',

        techProvenanceEn: 'Uses 0.45–0.92 × compactionLimit, tool-output pruning levels and model cache rates.',
    },
    waterfall: {
        titleEn: 'Request timing',

        plainSummaryEn: 'Where available, compare initial wait and streaming time. Thinking and reply times are estimates.',

        whenToCareEn: 'Gaps between requests may include other activity and cannot establish tool runtime.',

        techProvenanceEn: 'Conserved split: thinkingMsEst = round(streamMs * clamp(thinking/output,0,1)), decodeMsEst = max(0, streamMs - thinkingMsEst); active = TTFT + streamMs (zero double-add, 0% width for 0ms)',
    },
    rootLock: {
        titleEn: 'Pin the main session',

        plainSummaryEn: 'Background updates keep the main session in view. You can inspect a helper and return.',

        whenToCareEn: 'Changing the view keeps other sessions running.',

        techProvenanceEn: 'SwarmFocusLockState tracks observedHostFocus, lockedRootId and inspectedMemberId separately without changing host focus.',
    },
    orchestrator: {
        titleEn: 'Replies and background requests',

        plainSummaryEn: 'Generating a title or summary or selecting a model can also create requests.',

        whenToCareEn: 'One prompt can lead to several requests. Check the scope before comparing average times.',

        techProvenanceEn: 'Preserved v1.18.4 Orchestrator Split · 0-token aborts and background routing calls never reset main-branch cache idle timers',
    },
    focusTime: {
        titleEn: 'Active time',

        plainSummaryEn: 'Only gaps under 5 minutes between consecutive activities count.',

        whenToCareEn: 'This can include waiting time. It does not measure attention.',

        techProvenanceEn: 'Includes only 0 ≤ gapMs < 300000.',
    },
    storage: {
        titleEn: 'Where records are stored',

        plainSummaryEn: 'The monitor stores local history in separate session files. Their sizes are excluded from the main file size.',

        whenToCareEn: 'Settings backups contain preferences only and cannot restore session history.',

        techProvenanceEn: 'state-v1.json stays at version 1. In telemetry-v2, manifest.json references per-session shards.',
    },
    quotaWeights: QUOTA_WEIGHTS_TIP,
    quotaValuationBasis: QUOTA_WEIGHTS_TIP,
    payload: {
        titleEn: 'Input per request',

        plainSummaryEn: 'Input may include chat history, tool results, rules and skill descriptions.',

        whenToCareEn: 'Check the scope when reviewing large items.',

        techProvenanceEn: 'Weighted by input tokens across filtered requests.',
    },
    privacy: {
        titleEn: 'Privacy when sharing your screen',

        plainSummaryEn: 'Strict mode hides project names and session titles in a linked local panel. Accounts and paths have separate masking.',

        whenToCareEn: 'Review the screen before sharing. Check exported files separately.',

        techProvenanceEn: 'Redacts text before rendering and clears stale views on change. Display preferences grant no additional history access.',
    },
};

export function getDualLayerTip(topic: string): DualLayerTipCopy | undefined {
    if (Object.prototype.hasOwnProperty.call(DUAL_LAYER_TIPS, topic)) {
        return DUAL_LAYER_TIPS[topic as DualLayerTipTopic];
    }
    return undefined;
}

export interface RenderDualLayerHelpButtonOptions {
    readonly instanceKey?: string;
    readonly langOverride?: Language | 'auto';
    readonly className?: string;
}

/**
 * Renders an accessible `>= 24×24px` `?` explain trigger (`CC-52`).
 * Carries `data-help="<topic>"` and `data-popover-key="<topic>:<instance>"` so
 * `drawer-shell.ts` enforces strictly `<= 1` `[aria-expanded="true"]` instance.
 */
export function renderDualLayerHelpButtonHtml(
    topic: DualLayerTipTopic,
    options?: RenderDualLayerHelpButtonOptions,
): string {
    const tip = DUAL_LAYER_TIPS[topic];
    const title = tip.titleEn;
    const ariaLabel = `Explain: ${title}`;
    const popKey = options?.instanceKey ? `${topic}:${options.instanceKey}` : topic;
    const cls = options?.className ? `q-help-btn ${options.className}` : 'q-help-btn';
    return `<button type="button" class="${escapeHtml(cls)}" data-help="${escapeHtml(topic)}" data-popover-key="${escapeHtml(popKey)}" aria-expanded="false" aria-label="${escapeHtml(ariaLabel)}">?</button>`;
}

/**
 * Renders the 2-layer body of `#acmRichTipPopover` for `topic`, placing technical
 * formulas strictly inside `[data-tooltip-layer="technical"]` (`PlainCopyLint` contract).
 */
export function renderDualLayerTipCardInnerHtml(
    topic: DualLayerTipTopic,
    _langOverride?: Language | 'auto',
): string {
    const tip = DUAL_LAYER_TIPS[topic];
    if (!tip) {
        return '';
    }
    return `<div class="acm-rich-tip-inner" data-tip-topic="${escapeHtml(topic)}">
        <div class="acm-rich-tip-title">${escapeHtml(tip.titleEn)}</div>
        <p class="acm-rich-tip-plain">${escapeHtml(tip.plainSummaryEn)}</p>
        <p class="acm-rich-tip-care">${escapeHtml(tip.whenToCareEn)}</p>
        <div class="acm-rich-tip-tech" data-tooltip-layer="technical">
            <span class="acm-rich-tip-tech-kicker">Methodology &amp; Provenance</span>
            <span class="acm-rich-tip-tech-body">${escapeHtml(tip.techProvenanceEn)}</span>
        </div>
    </div>`;
}

// ─── Data-Bound 1-Click Takeaway Banner Copy Helper (6 Data Tabs) ─────────────

export interface TakeawayBannerViewModel {
    readonly tone: 'normal' | 'warn' | 'danger';
    readonly summaryHtml: string;
    readonly ctaLabel: string;
    readonly ctaActionAttr: string;
    readonly ctaTargetId?: string;
    readonly disabled?: boolean;
}

export function renderTakeawayBannerHtml(vm: TakeawayBannerViewModel): string {
    const toneCls = vm.tone === 'danger' ? ' is-danger' : vm.tone === 'warn' ? ' is-warn' : '';
    const idAttr = vm.ctaTargetId ? ` id="${escapeHtml(vm.ctaTargetId)}"` : '';
    const disabledAttr = vm.disabled ? ' disabled' : '';
    return `<div class="conclusion-bar${toneCls}" role="region">
        <div class="conclusion-bar-main">
            <span class="conclusion-dot" aria-hidden="true"></span>
            <span class="conclusion-summary">${vm.summaryHtml}</span>
        </div>
        <button type="button" class="conclusion-cta"${idAttr} ${vm.ctaActionAttr}${disabledAttr}>${escapeHtml(vm.ctaLabel)}</button>
    </div>`;
}

// ─── Scoped PlainCopyLint Gate (`ARCHITECTURE_DEV_SPEC.md` §6.5.A & `CC-52`) ──

export interface PlainCopyLintRule {
    readonly id: string;
    readonly pattern: RegExp;
    readonly scope: 'text' | 'rawHtml';
}

export const PLAIN_COPY_LINT_RULES: readonly PlainCopyLintRule[] = [
    { id: 'Fritsch-Carlson', pattern: /Fritsch-Carlson/i, scope: 'text' },
    { id: 'Monotone-X', pattern: /Monotone-X/i, scope: 'text' },
    { id: 'OLS', pattern: /\bOLS\b/, scope: 'text' },
    { id: 'quotaCurve', pattern: /\bquotaCurve\b/i, scope: 'text' },
    { id: 'Implicit LRU', pattern: /Implicit\s+LRU/i, scope: 'text' },
    { id: 'Mission Control', pattern: /Mission\s+Control/i, scope: 'text' },
    { id: 'Payload Anatomy', pattern: /Payload\s+Anatomy/i, scope: 'text' },
    { id: 'Quartile Shading', pattern: /Quartile\s+Shading/i, scope: 'text' },
    { id: 'Roll-up', pattern: /Roll-up/i, scope: 'text' },
    { id: 'Treemap', pattern: /\bTreemap\b/i, scope: 'text' },
    { id: 'Waffle', pattern: /\bWaffle\b/i, scope: 'text' },
    { id: 'TTFT', pattern: /\bTTFT\b/, scope: 'text' },
    { id: 'Decode', pattern: /\bDecode\b/i, scope: 'text' },
    { id: 'Swarm', pattern: /\bSwarm\b/i, scope: 'text' },
    { id: 'Coordinator', pattern: /\bCoordinator\b/i, scope: 'text' },
    { id: 'Bento', pattern: /\bBento\b/i, scope: 'text' },
    { id: 'ctxtext', pattern: /\bctxtext\b/i, scope: 'text' },
    { id: 'Phase-0', pattern: /Phase-0/i, scope: 'text' },
    { id: 'ELOCKTIMEOUT', pattern: /\bELOCKTIMEOUT\b/i, scope: 'text' },
    { id: 'Opt-In DOM-Only', pattern: /Opt-In\s+DOM-Only/i, scope: 'text' },
    { id: 'Zero-CDP', pattern: /Zero-CDP/i, scope: 'text' },
    { id: '(CDP)', pattern: /\(CDP\)/, scope: 'text' },
    { id: 'App ZIP', pattern: /App\s+ZIP/i, scope: 'text' },
    { id: 'Okabe-Ito', pattern: /Okabe-Ito/i, scope: 'text' },
    { id: 'step_index', pattern: /\bstep_index\b/i, scope: 'text' },
    { id: 'recon-magpie', pattern: /recon-magpie/i, scope: 'text' },
    { id: '<th>Tokens</th>', pattern: /<th\b[^>]*>\s*Tokens\s*<\/th>/i, scope: 'rawHtml' },
    {
        id: '1.overview..7.settings',
        pattern: /\b[1-7]\s*\.\s*(?:overview|requests|sessions|context|usage|quotas|settings)/i,
        scope: 'text',
    },
] as const;

export interface PlainCopyLintViolation {
    readonly ruleId: string;
    readonly match: string;
}

export interface PlainCopyLintOptions {
    /** Exempt `<code>...</code>` blocks containing file paths / commands (default `true`). */
    readonly exemptCodeBlocks?: boolean;
}

function stripTechnicalTooltipSubtrees(html: string): string {
    // Iteratively remove elements marked with data-tooltip-layer="technical"
    let out = html;
    const openRe = /<([a-zA-Z0-9-]+)\b[^>]*\bdata-tooltip-layer\s*=\s*["']technical["'][^>]*>/i;
    let guard = 0;
    while (guard < 200) {
        guard += 1;
        const m = openRe.exec(out);
        if (!m) {
            break;
        }
        const tag = m[1].toLowerCase();
        const startIdx = m.index;
        let cursor = startIdx + m[0].length;
        let depth = 1;
        const tokenRe = new RegExp(`<(\\/?)${tag}\\b[^>]*>`, 'gi');
        tokenRe.lastIndex = cursor;
        let endIdx = out.length;
        while (depth > 0) {
            const tm = tokenRe.exec(out);
            if (!tm) {
                endIdx = out.length;
                break;
            }
            const fullTag = tm[0];
            const isClosing = tm[1] === '/';
            const isSelfClosing = /\/>$/.test(fullTag);
            if (isClosing) {
                depth -= 1;
                if (depth === 0) {
                    endIdx = tm.index + fullTag.length;
                    break;
                }
            } else if (!isSelfClosing) {
                depth += 1;
            }
        }
        out = out.slice(0, startIdx) + ' ' + out.slice(endIdx);
    }
    return out;
}

function decodeBasicHtmlEntities(s: string): string {
    return s
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&amp;/g, '&');
}

/**
 * Scans rendered `plain`-register HTML or text (including `aria-label`, `title`, and
 * `placeholder` attributes) while explicitly exempting `[data-tooltip-layer="technical"]`
 * footers and filesystem `<code>` path blocks (`ARCHITECTURE_DEV_SPEC.md` §6.5.A).
 */
export function lintPlainCopy(
    htmlOrText: string,
    options?: PlainCopyLintOptions,
): readonly PlainCopyLintViolation[] {
    if (!htmlOrText) {
        return [];
    }
    const violations: PlainCopyLintViolation[] = [];
    let cleaned = stripTechnicalTooltipSubtrees(htmlOrText);
    cleaned = cleaned
        .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ');
    if (options?.exemptCodeBlocks !== false) {
        cleaned = cleaned.replace(/<code\b[^>]*>[\s\S]*?<\/code>/gi, ' ');
    }

    for (const rule of PLAIN_COPY_LINT_RULES) {
        if (rule.scope === 'rawHtml') {
            const m = rule.pattern.exec(cleaned);
            if (m) {
                violations.push({ ruleId: rule.id, match: m[0] });
            }
        }
    }

    const attrValues: string[] = [];
    const attrRe = /\b(?:aria-label|title|placeholder)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
    let am: RegExpExecArray | null;
    while ((am = attrRe.exec(cleaned)) !== null) {
        const val = am[1] ?? am[2] ?? '';
        if (val) {
            attrValues.push(decodeBasicHtmlEntities(val));
        }
    }

    const visibleText = decodeBasicHtmlEntities(cleaned.replace(/<[^>]+>/g, ' '));
    const combinedText = `${visibleText}\n${attrValues.join('\n')}`;

    for (const rule of PLAIN_COPY_LINT_RULES) {
        if (rule.scope === 'text') {
            const m = rule.pattern.exec(combinedText);
            if (m) {
                violations.push({ ruleId: rule.id, match: m[0] });
            }
        }
    }
    return violations;
}
