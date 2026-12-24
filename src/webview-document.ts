// ─── Shared Pure Webview Document Builder ────────────────────────────────────
// Renders the complete Studio Telemetry Ledger HTML document and incremental
// tab payloads for BOTH Antigravity IDE (VS Code Webview) and Antigravity App
// (Desktop 2.0+ native Sidecar plugin).
//
// ZERO `vscode` runtime imports — safe in pure Node / Sidecar / unit tests.

import {
    DUAL_LAYER_TIPS,
    formatClockTime,
    getCopyRegister,
    getLanguage,
    t,
    tHtml,
    tReg,
    tRegHtml,
    type CopyRegister,
    type Language,
    escapeHtml,
} from './i18n-core';
import { randomBytes } from 'node:crypto';
import {
    buildDisplayMetadata,
    currentDisplayMetadata,
    getRequestHistory,
    withDisplayMetadata,
    type DisplayIdentity,
    type DisplayMetadata,
} from './core/display-identity';
import type { ContextUsage, TrajectorySummary } from './tracker';
import {
    getModelDisplayName,
    localizePickerEffortLabel,
    resolveModelId,
    type FullUserStatus,
    type ModelConfig,
    type OrchestratorSettings,
    type UserQuotaSummary,
    type UserStatusInfo,
} from './models';
import type { ActivitySummary } from './activity-tracker';
import {
    buildAccountStatusPanel,
    countAccountReadyAccounts,
    getAccountPopoverStyles,
    hasAccountReadyPool,
    type AccountSnapshot,
    type ResetPool,
} from './webview-account-popover';
import type {
    DailyLedger,
    LedgerAccountBucket,
    LedgerSettledEntry,
    SwarmGroupAttributionSpec,
} from './daily-ledger';
import { buildPricingTabContent, getPricingTabStyles } from './pricing-panel';
import { cacheWriteSplit } from './gm/types';
import { cacheWriteRates, createBatchPricingLookup, getOrchestratorBaseMapping, PricingStore, selectPricingModel, type ModelPricing, type OrchestratorPricingMode } from './pricing-store';
import { buildSummaryFromConversations, type GMCallEntry, type GMConversationData, type GMSummary } from './gm-tracker';
import { isValidCallTimestamp } from './gm/parser';
import { extractValidStepAnchor } from './gm/tracker';
import type { RequestHistoryCall } from './core/request-history';
import { ICON } from './webview-icons';
import { esc, richTipAttrs as docRichTipAttrs, skeletonCard } from './webview-helpers';
import { buildModelsTabContent, getModelsTabStyles } from './webview-models-tab';
import { buildProfileContent, computeQuotaWindowElapsedPct, quotaGroupAt, resolveQuotaUsedBarVisual } from './webview-profile-tab';
import {
    buildSettingsContent,
    DEFAULT_MONITOR_DOCUMENT_SETTINGS,
    normalizeMonitorDocumentSettings,
    type MonitorDocumentSettings,
    type MonitorDocumentSettingsInput,
    type PanelHintPreferences,
    type StorageDiagnostics,
    type UpdateStatusView,
} from './webview-settings-tab';
import { buildAboutTabContent, getAboutTabStyles } from './webview-about-tab';
import {
    buildCalendarDashboardContent,
    getCalendarTabStyles,
    type CalendarRenderOptions,
} from './webview-calendar-tab';
import { buildSessionsDashboardContent } from './webview-chat-history-tab';
import { getRequestsTabStyles } from './webview-requests-styles';
import { getSessionsStyles } from './webview-sessions-styles';
import { getPlansSectionStyles } from './webview-plans-section';
import {
    LOW_QUOTA_HANDOFF_THRESHOLD_PCT,
    collectProviderQuotaStandings,
    detectAvailableProviders,
    recommendProviderByQuota,
    type PlanDefaultRoles,
    type RoadmapSnapshot,
} from './providers/plan-orchestrator';
import type { CliDetectionResult, PlanRunState } from './providers/plan-cli-runner';
import {
    allocateWaffle400,
    buildContextTabContent,
    getContextTabStyles,
    type ContentPartitionKey,
} from './webview-context-tab';
import {
    buildRequestsTabContent,
    classifyRequestToolCategory,
    decodeRequestRows,
    formatSpeedUnitLabel,
    requestHistoryNotice,
    requestSourceLabel,
    type RequestHistoryTable,
    type RequestRowsIsland,
    type RequestLedgerRow,
    type RequestModelTariff,
    type RequestSourceSurface,
} from './webview-requests-tab';
import {
    buildSvgPatternDefsHtml,
    PARTITION_VISUAL_META,
    PARTITION_VISUAL_ORDER,
} from './core/svg-print-patterns';
import {
    CANONICAL_TABS,
    CANONICAL_TAB_IDS,
    listAll186RouteSpellings,
    resolveRouteFocusTarget,
    resolveTabRoute,
    ROUTE_MAP,
    type CanonicalRouteTabId,
    type CanonicalTabId,
} from './core/tab-routes';
import { DailyStore, type DailyStoreState } from './daily-store';
import {
    maskAccountText,
    maskModelConfigOutput,
    maskQuotaCapOutput,
} from './core/privacy-mask';
import { getScript } from './webview-script';
import { getStyles } from './webview-styles';
import { paletteEditorStyles } from './webview-palette-styles';
import { normalizePaletteView, type PaletteView } from './core/palette-profile';
import { paletteCss } from './core/palette-resolver';
import {
    getEditorialStyles,
    getInlineWidgetStyles,
    resolveEffectiveThemeId,
    type EffectiveThemeId,
} from './webview-editorial-styles';
import {
    buildOverviewTabContent,
    getOverviewStyles,
    deriveSwarmOverviewFromTopology,
    type CompactionRecoveryBriefData,
    type HandoffV2PreviewData,
    type LowQuotaWarningItem,
    type LowQuotaWarningState,
    type MonitorStaleState,
    type SwarmOverviewDisplayData,
} from './webview-overview-tab';
import type { ActiveQuotaAlertBannerItem } from './core/quota-alert-coordinator';
import type { SwarmGroupCostSummary, SwarmTopologySnapshot } from './core/swarm-registry';
import type { ContextDisplayBasis } from './core/context-display';
import { projectQuotaDisplay, type QuotaDirectionMode, type QuotaRunwayEstimate, type QuotaWindowMode, type WeeklyQuotaRunwayEstimate } from './quota-runway';
import type { PromptCacheTtlEvaluation, SpeedMetricMode } from './telemetry-metrics';
import {
    buildQuotaCapUiSummary,
    extractOverviewTelemetry,
    formatCompactTokens,
    formatQuotaLevelPercent,
    formatQuotaWindowPercent,
    getContextReading,
    resetCountdown,
    resolveActiveOrchestratorRoute,
    selectMonitorQuotaGroups,
    sanitizeQuotaSummaryForPrivacy,
    type AgyUsageCliUiStatus,
    type MonitorStatus,
    type OverviewDestination,
    type QuotaCapUiSummary,
} from './monitor-overview';
import type { QuotaCapEstimator, QuotaCapPersistedState } from './core/quota-cap-estimator';
import type { ContextBreakdownSnapshot } from './context-breakdown';
import type { TurnDiagnosticsSummary } from './turn-diagnostics';
import type { ConversationOption } from './conversation-selector';
import {
    analyzeUserTurnCacheStates,
    computeContextWatermarks,
    evaluateSpeedSample,
    getOrchestratorAttributionStyles,
    type ContextDualWatermark,
    type OrchestratorSplitSummary,
    type SpeedSampleEvaluation,
    type UserTurnCacheSummary,
} from './orchestrator-attribution';
import { formatCachePercent, formatLatency } from './telemetry-metrics';
import {
    projectForNativeHud,
    type PublishedMonitorObservation,
} from './core/context-display';
import {
    formatCurrencyAmount,
    formatDualCurrencyAmount,
    resolveCurrencyConfig,
    type CurrencyConfig,
    type CurrencyInput,
} from './core/currency';
import {
    normalizeSubscriptionPlanId,
    type SubscriptionPlanPresetId,
} from './core/pricing-validation';
import type { SubscriptionConfig } from './cli-usage-scanner';
import {
    redactExternalProvidersForPrivacy,
    type AgentActivityStateMap,
    type AntigravityPoolContexts,
    type ClaudeBridgeInstallStatus,
    type MultiProviderSnapshot,
    type ProviderCacheSizes,
} from './providers/types';
import {
    buildExternalProviderAccountSnapshots,
    buildExternalProviderDailyRecords,
    mergeGMSummariesWithProviders,
    mergeMonthCostBreakdowns,
    toProviderContextUsage,
} from './providers/provider-aggregator';
import { isUpdateAvailableForVersion, normalizeDashboardProviderFilter, panelAppearanceSettings, type DashboardProviderFilter, type LastUpdateCheckRecord } from './durable-state';
import type { AppSettingsWithV118, CdpStatus, UpdateCheckResult } from './app/sidecar-types';
import type { GlobalRulesStatus } from './global-rules';

export {
    CANONICAL_TABS,
    CANONICAL_TAB_IDS,
    DEFAULT_MONITOR_DOCUMENT_SETTINGS,
    listAll186RouteSpellings,
    normalizeMonitorDocumentSettings,
    resolveRouteFocusTarget,
    resolveTabRoute,
    ROUTE_MAP,
};
export type {
    AccountSnapshot,
    CanonicalRouteTabId,
    CanonicalTabId,
    LowQuotaWarningItem,
    LowQuotaWarningState,
    MonitorDocumentSettings,
    MonitorStaleState,
    PanelHintPreferences,
    ResetPool,
    StorageDiagnostics,
    UpdateStatusView,
};

// ─── Contracts ───────────────────────────────────────────────────────────────

export type MonitorSurface = 'ide' | 'app-sidecar';

export type CanonicalMainTabId = CanonicalTabId;
export type CanonicalUtilityViewId = 'about';
export type CanonicalViewId = CanonicalRouteTabId;

export const CANONICAL_MAIN_TABS: readonly CanonicalMainTabId[] = CANONICAL_TAB_IDS;

export interface ResolvedTabRoute {
    tab: CanonicalViewId;
    anchor?: string;
}

/**
 * Superset v2 navigation alias table derived from `ROUTE_MAP` (`src/core/tab-routes.ts`),
 * mapping all 62 canonical & historical keys (including all 18 v1 aliases) to the 7 primary
 * v2 tabs (`overview`, `requests`, `sessions`, `context`, `usage`, `quotas`, `settings`) + `about`.
 */
export const ALL_TAB_ALIASES: Readonly<Record<string, ResolvedTabRoute>> = Object.freeze(
    Object.fromEntries(
        Object.entries(ROUTE_MAP).map(([key, target]) => [
            key,
            target.anchor ? { tab: target.tab, anchor: target.anchor } : { tab: target.tab },
        ]),
    ),
);

export function resolveTabAlias(raw: string | null | undefined): ResolvedTabRoute | null {
    if (typeof raw !== 'string') { return null; }
    const resolved = resolveTabRoute(raw);
    if (!resolved.isKnownRoute) { return null; }
    return resolved.anchor
        ? { tab: resolved.tab, anchor: resolved.anchor }
        : { tab: resolved.tab };
}

export type MonitorTabId =
    | OverviewDestination
    | CanonicalViewId
    | 'gm'
    | 'gmdata'
    | 'gm-data'
    | 'activity'
    | 'chats'
    | 'chat-history'
    | 'calendar'
    | 'usage'
    | 'cost'
    | 'pricing'
    | 'models'
    | 'profile'
    | 'account'
    | 'accounts'
    | string;

export interface MonitorDocumentV1175Extras extends Partial<DisplayMetadata> {
    historyState?: RequestRowsIsland['historyState'];
    surface?: MonitorSurface;
    version?: string;
    contextBreakdown?: ContextBreakdownSnapshot | null;
    turnDiagnostics?: TurnDiagnosticsSummary | null;
    quotaRunways?: Record<string, QuotaRunwayEstimate>;
    isCustomModelActive?: boolean;
    staleState?: MonitorStaleState | null;
    conversationOptions?: ConversationOption[];
    activeConversationId?: string | null;
    pinnedConversationId?: string | null;
    lockToMainAgent?: boolean;
    extraHeadHtml?: string;
    extraBodyEndHtml?: string;
    imagesBaseUri?: string;
    // v1.17.6 optional extras
    calendarOptions?: CalendarRenderOptions;
    orchestratorPricingMode?: OrchestratorPricingMode;
    appSettings?: Partial<AppSettingsWithV118>;
    /** Only the committed active colors. The editor requests the library separately. */
    paletteView?: PaletteView;
    /** Optional render-time register supplied by the authenticated snapshot. */
    copyRegister?: CopyRegister;
    cdpStatus?: CdpStatus | null;
    updateStatus?: UpdateStatusView | UpdateCheckResult | null;
    lowQuotaWarning?: LowQuotaWarningState | null;
    quotaAlerts?: ActiveQuotaAlertBannerItem[] | null;
    turnCacheInfo?: UserTurnCacheSummary | null;
    watermarks?: ContextDualWatermark | null;
    speedSample?: SpeedSampleEvaluation | null;
    orchestratorSplit?: OrchestratorSplitSummary | null;
    /** When true (default, fail-closed), redact account & identity markup across tabs and popovers. */
    privacyMasked?: boolean;
    /** Opaque account handle for active account controls (replaces plaintext `data-email`). */
    accountHandle?: string;
    // v1.18 D9 / D3 / Plan C optional extras (all optional for 100% IDE backward compatibility)
    observation?: PublishedMonitorObservation | null;
    inspectedMemberId?: string | null;
    inspectedMemberLabel?: string | null;
    lockedRootId?: string | null;
    lockPendingUnavailable?: boolean;
    retargetOfferId?: string | null;
    retargetOfferTitle?: string | null;
    viewportWidthPx?: number | null;
    nativeHudAutoHideOnOverview?: boolean;
    showPanelHoverTooltips?: boolean;
    swarmOverview?: SwarmOverviewDisplayData | null;
    swarmTopology?: SwarmTopologySnapshot | null;
    swarmGroupCost?: SwarmGroupCostSummary | null;
    handoffPreview?: HandoffV2PreviewData | null;
    recoveryBrief?: CompactionRecoveryBriefData | null;
    cacheTtl?: PromptCacheTtlEvaluation | null;
    promptCacheTtl?: PromptCacheTtlEvaluation | null;
    weeklyRunways?: Record<string, WeeklyQuotaRunwayEstimate> | readonly WeeklyQuotaRunwayEstimate[];
    weeklyQuotaRunways?: Record<string, WeeklyQuotaRunwayEstimate>;
    contextPctBasis?: ContextDisplayBasis;
    speedMetricMode?: SpeedMetricMode;
    quotaWindowMode?: QuotaWindowMode;
    quotaDirectionMode?: QuotaDirectionMode;
    /** Optional metadata-only Antigravity global rules file snapshot for the Settings tab (`null` hides card). */
    globalRules?: GlobalRulesStatus | null;
    /** Optional per-response CSP script nonce (emitted only when caller supplies a nonce compatible with all head/body scripts). */
    cspNonce?: string;
    // v1.18.4 optional quota cap & CLI calibration extras
    quotaCapSummary?: QuotaCapUiSummary | null;
    quotaCapEstimator?: QuotaCapEstimator | QuotaCapPersistedState | null;
    agyUsageCliStatus?: Partial<AgyUsageCliUiStatus> | null;
    showQuotaValue?: boolean;
    externalProviders?: MultiProviderSnapshot | null;
    externalProvidersLoading?: boolean;
    providerCacheSizes?: ProviderCacheSizes | null;
    antigravityPoolContexts?: AntigravityPoolContexts | null;
    agentActivityState?: AgentActivityStateMap | null;
    providerFilter?: DashboardProviderFilter;
    claudeBridgeStatus?: ClaudeBridgeInstallStatus | null;
    roadmapPlans?: RoadmapSnapshot | null;
    planCliStatuses?: CliDetectionResult[] | null;
    planRunStates?: Record<string, PlanRunState> | null;
    planCliRunnerEnabled?: boolean;
    planGuideDismissed?: boolean;
}

export interface MonitorDocumentBuildParams extends MonitorDocumentV1175Extras {
    /** Active conversation context usage (IDE name). */
    currentUsage?: ContextUsage | null;
    /** Alias for `currentUsage` accepted from App Sidecar runtime. */
    data?: ContextUsage | null;
    /** Backend / monitor connection status (IDE name). */
    monitorStatus?: MonitorStatus;
    /** Alias for `monitorStatus` accepted from App Sidecar runtime. */
    backendStatus?: MonitorStatus | 'connected' | 'disconnected' | 'connecting' | 'idle' | 'active' | 'empty';
    allTrajectoryUsages?: ContextUsage[];
    allTrajectories?: TrajectorySummary[];
    modelConfigs?: ModelConfig[];
    userInfo?: UserStatusInfo | null;
    /** Optional combined user status (populates `userInfo` & `modelConfigs` when omitted). */
    userStatus?: FullUserStatus | null;
    workspaceUri?: string;
    activitySummary?: ActivitySummary | null;
    gmSummary?: GMSummary | null;
    gmFullSummary?: GMSummary | null;
    gmConversations?: Record<string, GMConversationData>;
    pricingStore?: PricingStore;
    customPricing?: Record<string, ModelPricing>;
    /** Alias for `customPricing` accepted from App Sidecar runtime. */
    pricingOverrides?: Record<string, ModelPricing>;
    dailyStore?: DailyStore;
    /** Optional serialized DailyStore snapshot (auto-hydrated when `dailyStore` is omitted). */
    dailyStoreSnapshot?: DailyStoreState | null;
    /** Optional DailyLedger instance or active/settled snapshot (accepted from App Sidecar runtime). */
    dailyLedger?: Pick<DailyLedger, 'getTodayActive' | 'getSettledEntries'> | { active?: LedgerAccountBucket[]; settled?: LedgerSettledEntry[] } | null;
    storageDiagnostics?: StorageDiagnostics;
    panelHintPrefs?: PanelHintPreferences;
    zoomLevel?: number;
    accountSnapshots?: AccountSnapshot[];
    activeAccountKey?: string;
    billingDays?: Record<string, number>;
    todayLedgerActive?: LedgerAccountBucket[];
    ledgerSettled?: LedgerSettledEntry[];
    ledgerDateKey?: string;
    orchestratorSettings?: OrchestratorSettings | null;
    quotaSummary?: UserQuotaSummary | null;
    todayCostUsd?: number;
    sessionCostUsd?: number;
    calendarYear?: number;
    calendarMonth?: number;
    paused?: boolean;
    /** Alias for `paused` accepted from App Sidecar runtime. */
    isPaused?: boolean;
    initialTab?: MonitorTabId;
    /** Plain document settings (zero `vscode` dependency). */
    settings?: MonitorDocumentSettingsInput;
    /** Explicit formatted clock string (defaults to `formatClockTime(new Date(now), getLanguage())`). */
    lastUpdatedTime?: string;
    /** Optional deterministic timestamp (ms) for tests. */
    now?: number;
    /** Optional nested v1.17.5 / v1.17.6 extras (merged with top-level flat fields; flat fields take precedence). */
    extras?: MonitorDocumentV1175Extras;
}

export interface MonitorTabsPayload {
    overview: string;
    requests: string;
    gm: string;
    gmdata: string;
    sessions: string;
    chats: string;
    context: string;
    usage: string;
    pricing: string;
    quotas: string;
    models: string;
    calendar: string;
    profile: string;
    about: string;
    accountPopover: string;
    accountPopoverHasReady: boolean;
    accountPopoverReadyCount: string;
    mastheadControls: string;
    nativeHud: string;
    [key: string]: string | boolean;
}

export interface MonitorShellParams {
    tabs: MonitorTabsPayload;
    settingsHtml: string;
    extras: MonitorDocumentV1175Extras;
    paused: boolean;
    initialTab?: MonitorTabId;
    panelHintPrefs: PanelHintPreferences;
    zoomLevel: number;
    accountSnapshots: AccountSnapshot[];
    billingDays: Record<string, number>;
    lastUpdatedTime: string;
}

export interface NativeHudBuildInput {
    /** Reuse the current render's active-session reading. A null reading is already resolved. */
    activeOverviewTelemetry?: ReturnType<typeof extractOverviewTelemetry>;
    speedMetricMode?: SpeedMetricMode;
    quotaWindowMode?: QuotaWindowMode;
    quotaDirectionMode?: QuotaDirectionMode;
    usage: ContextUsage | null;
    modelConfigs: readonly ModelConfig[];
    quotaSummary?: UserQuotaSummary | null;
    gmSummary?: GMSummary | null;
    gmConversations?: Record<string, GMConversationData>;
    customPricing?: Record<string, ModelPricing>;
    sessionCostUsd?: number;
    todayCostUsd?: number;
    displayCurrency?: CurrencyInput;
    contextBreakdown?: ContextBreakdownSnapshot | null;
    isCustomModelActive?: boolean;
    activeCascadeId?: string | null;
    speedSample?: SpeedSampleEvaluation | null;
    watermarks?: ContextDualWatermark | null;
    turnCacheInfo?: UserTurnCacheSummary | null;
    orchestratorSettings?: OrchestratorSettings | null;
    orchestratorPricingMode?: OrchestratorPricingMode;
    /** v1.18 D9: Single frozen observation projected into Native HUD for 100% surface parity. */
    observation?: PublishedMonitorObservation | null;
    now?: number;
    /** v1.18.4: Optional pre-projected per-pool `5h` & `7d` implied quota cap summary. */
    quotaCapSummary?: QuotaCapUiSummary | null;
    /** v1.18.4: Optional raw `QuotaCapEstimator` or persisted state. */
    quotaCapEstimator?: QuotaCapEstimator | QuotaCapPersistedState | null;
    /** v1.18.4: When true on wide viewports, append compact primary `$` (`· ~$39`) on the Quota chip. */
    showQuotaValue?: boolean;
    /** v1.18.4: Viewport width in CSS px (`<=480` suppresses compact `$` on HUD chip). */
    viewportWidthPx?: number | null;
    privacyMasked?: boolean;
    account?: string | null;
    copyRegister?: CopyRegister;
    contextWarnPct?: number;
    contextCriticalPct?: number;
    swarmOverview?: SwarmOverviewDisplayData | null;
    swarmTopology?: SwarmTopologySnapshot | null;
}

// ─── Internal Helpers ────────────────────────────────────────────────────────

function buildEocSentinel(): string {
    return `<div class="eoc-sentinel"><span class="eoc-sentinel-text">${'End of content'}</span></div>`;
}

function resolveExtras(params: MonitorDocumentBuildParams): MonitorDocumentV1175Extras {
    const nested = params.extras ?? {};
    const appS = params.appSettings ?? nested.appSettings;
    const pick = <K extends keyof MonitorDocumentV1175Extras>(k: K): MonitorDocumentV1175Extras[K] =>
        (params[k] !== undefined ? params[k] : nested[k]);
    const appearance = panelAppearanceSettings({
        ...params.settings,
        ...appS,
        themeMode: appS?.themeMode ?? (appS && 'theme' in appS ? appS.theme : params.settings?.themeMode),
        copyRegister: pick('copyRegister') ?? appS?.copyRegister ?? params.settings?.copyRegister ?? getCopyRegister(),
    });
    return {
        surface: params.surface ?? nested.surface ?? 'ide',
        version: pick('version'),
        contextBreakdown: pick('contextBreakdown'),
        turnDiagnostics: pick('turnDiagnostics'),
        quotaRunways: pick('quotaRunways'),
        isCustomModelActive: pick('isCustomModelActive'),
        staleState: pick('staleState'),
        conversationOptions: pick('conversationOptions'),
        activeConversationId: pick('activeConversationId'),
        pinnedConversationId: pick('pinnedConversationId'),
        lockToMainAgent: pick('lockToMainAgent') ?? params.settings?.lockToMainAgent ?? appS?.lockToMainAgent ?? false,
        extraHeadHtml: pick('extraHeadHtml'),
        extraBodyEndHtml: pick('extraBodyEndHtml'),
        imagesBaseUri: pick('imagesBaseUri'),
        calendarOptions: pick('calendarOptions'),
        orchestratorPricingMode: pick('orchestratorPricingMode'),
        appSettings: { ...appS, ...appearance },
        paletteView: pick('paletteView'),
        copyRegister: appearance.copyRegister,
        cdpStatus: pick('cdpStatus'),
        updateStatus: pick('updateStatus'),
        lowQuotaWarning: pick('lowQuotaWarning'),
        quotaAlerts: pick('quotaAlerts'),
        turnCacheInfo: pick('turnCacheInfo'),
        watermarks: pick('watermarks'),
        speedSample: pick('speedSample'),
        orchestratorSplit: pick('orchestratorSplit'),
        privacyMasked: pick('privacyMasked') ?? true,
        displayPolicy: pick('displayPolicy') ?? 'strict',
        displayLocalAvailable: pick('displayLocalAvailable') === true,
        displayIdentities: pick('displayIdentities'),
        workspaceDisplayIdentities: pick('workspaceDisplayIdentities'),
        displayRequestHandle: pick('displayRequestHandle'),
        accountHandle: pick('accountHandle'),
        observation: pick('observation'),
        inspectedMemberId: pick('inspectedMemberId'),
        inspectedMemberLabel: pick('inspectedMemberLabel'),
        lockedRootId: pick('lockedRootId'),
        lockPendingUnavailable: pick('lockPendingUnavailable'),
        retargetOfferId: pick('retargetOfferId'),
        retargetOfferTitle: pick('retargetOfferTitle'),
        viewportWidthPx: pick('viewportWidthPx'),
        nativeHudAutoHideOnOverview: pick('nativeHudAutoHideOnOverview') ?? appS?.nativeHudAutoHideOnOverview ?? params.settings?.nativeHudAutoHideOnOverview,
        showPanelHoverTooltips: pick('showPanelHoverTooltips')
            ?? appS?.showPanelHoverTooltips
            ?? params.settings?.showPanelHoverTooltips,
        swarmOverview: pick('swarmOverview'),
        swarmTopology: pick('swarmTopology'),
        swarmGroupCost: pick('swarmGroupCost'),
        handoffPreview: pick('handoffPreview'),
        recoveryBrief: pick('recoveryBrief'),
        cacheTtl: pick('cacheTtl') ?? pick('promptCacheTtl'),
        promptCacheTtl: pick('promptCacheTtl') ?? pick('cacheTtl'),
        weeklyRunways: pick('weeklyRunways') ?? pick('weeklyQuotaRunways'),
        weeklyQuotaRunways: pick('weeklyQuotaRunways'),
        contextPctBasis: pick('contextPctBasis') ?? appS?.contextPctBasis ?? params.settings?.contextPctBasis,
        speedMetricMode: pick('speedMetricMode') ?? appS?.speedMetricMode ?? params.settings?.speedMetricMode,
        quotaWindowMode: pick('quotaWindowMode') ?? appS?.quotaWindowMode ?? params.settings?.quotaWindowMode,
        quotaDirectionMode: pick('quotaDirectionMode') ?? appS?.quotaDirectionMode ?? params.settings?.quotaDirectionMode,
        globalRules: pick('globalRules'),
        cspNonce: pick('cspNonce'),
        quotaCapSummary: pick('quotaCapSummary'),
        quotaCapEstimator: pick('quotaCapEstimator'),
        agyUsageCliStatus: pick('agyUsageCliStatus'),
        showQuotaValue: pick('showQuotaValue')
            ?? (appS as Record<string, unknown> | undefined)?.showQuotaValue as boolean | undefined
            ?? params.settings?.showQuotaValue,
        externalProviders: pick('externalProviders'),
        externalProvidersLoading: pick('externalProvidersLoading'),
        providerCacheSizes: pick('providerCacheSizes'),
        antigravityPoolContexts: pick('antigravityPoolContexts'),
        agentActivityState: pick('agentActivityState'),
        providerFilter: pick('providerFilter') ?? appS?.dashboardProviderFilter,
        claudeBridgeStatus: pick('claudeBridgeStatus'),
        roadmapPlans: pick('roadmapPlans'),
        planCliStatuses: pick('planCliStatuses'),
        planRunStates: pick('planRunStates'),
        planCliRunnerEnabled: pick('planCliRunnerEnabled'),
        planGuideDismissed: pick('planGuideDismissed'),
    };
}

function resolveUpdateStatusView(
    raw: UpdateStatusView | UpdateCheckResult | null | undefined,
    fallbackCheck: LastUpdateCheckRecord | null | undefined,
    currentVersion?: string,
): UpdateStatusView | null {
    if (raw) {
        const latestVer = raw.latestVersion ?? ('releaseInfo' in raw ? raw.releaseInfo?.version : undefined) ?? null;
        const versionAwareAvailable = currentVersion && latestVer
            ? isUpdateAvailableForVersion({
                checkedAt: raw.checkedAt ?? 0,
                latestVersion: latestVer,
                hasUpdate: Boolean(raw.hasUpdate || ('updateAvailable' in raw && raw.updateAvailable)),
                etag: null,
            }, currentVersion)
            : Boolean(('updateAvailable' in raw && raw.updateAvailable) || raw.hasUpdate || raw.status === 'update_available');
        return {
            currentVersion: ('currentVersion' in raw && raw.currentVersion) ? raw.currentVersion : currentVersion,
            latestVersion: latestVer,
            updateAvailable: versionAwareAvailable,
            hasUpdate: versionAwareAvailable,
            status: raw.status === 'update_available' && !versionAwareAvailable ? 'up_to_date' : raw.status,
            checkedAt: raw.checkedAt ?? null,
            releaseUrl: ('releaseUrl' in raw ? raw.releaseUrl : undefined) ?? ('releaseInfo' in raw ? raw.releaseInfo?.releaseUrl : undefined) ?? null,
            releaseNotesSummary: ('releaseNotesSummary' in raw ? raw.releaseNotesSummary : undefined) ?? ('releaseInfo' in raw ? raw.releaseInfo?.releaseNotesSummary : undefined) ?? null,
            error: raw.error ?? null,
            requiresReload: 'requiresReload' in raw ? raw.requiresReload : undefined,
        };
    }
    if (fallbackCheck) {
        const versionAwareAvailable = currentVersion
            ? isUpdateAvailableForVersion(fallbackCheck, currentVersion)
            : Boolean(fallbackCheck.hasUpdate);
        return {
            currentVersion,
            latestVersion: fallbackCheck.latestVersion ?? null,
            updateAvailable: versionAwareAvailable,
            hasUpdate: versionAwareAvailable,
            status: fallbackCheck.error
                ? 'error'
                : (versionAwareAvailable ? 'update_available' : 'up_to_date'),
            checkedAt: fallbackCheck.checkedAt,
            releaseUrl: fallbackCheck.releaseUrl ?? null,
            releaseNotesSummary: fallbackCheck.releaseNotesSummary ?? null,
            error: fallbackCheck.error ?? null,
        };
    }
    return null;
}

function resolveDisplayCurrencyFromSettings(
    settings: MonitorDocumentSettingsInput | undefined,
    appSettings: Partial<AppSettingsWithV118> | undefined,
): CurrencyConfig {
    const code = appSettings?.displayCurrency ?? settings?.displayCurrency ?? 'USD';
    const customRate = appSettings?.customFxRate !== undefined
        ? appSettings.customFxRate
        : settings?.customFxRate;
    const customFxCurrency = appSettings?.customFxCurrency !== undefined
        ? appSettings.customFxCurrency
        : settings?.customFxCurrency;
    return {
        code,
        ...(typeof customRate === 'number' && Number.isFinite(customRate) && customRate > 0
            ? { customRatePerUsd: customRate }
            : {}),
        ...(customFxCurrency !== undefined ? { customFxCurrency } : {}),
    };
}

function resolveSubscriptionFromSettings(
    settings: MonitorDocumentSettingsInput | undefined,
    appSettings: Partial<AppSettingsWithV118> | undefined,
    currency: CurrencyConfig,
): SubscriptionConfig | null {
    const fee = appSettings?.subscriptionMonthlyFee !== undefined
        ? appSettings.subscriptionMonthlyFee
        : settings?.subscriptionMonthlyFee;
    const rawPlan = appSettings?.subscriptionPlan ?? settings?.subscriptionPlan;
    const planId = normalizeSubscriptionPlanId(rawPlan, typeof fee === 'number' ? fee : null);
    if (planId === 'none') { return null; }
    const feeCurrency = appSettings?.subscriptionCurrency ?? settings?.subscriptionCurrency ?? currency.code;
    return {
        planId,
        ...(typeof fee === 'number' && Number.isFinite(fee) && fee > 0 ? { monthlyFee: fee } : {}),
        feeCurrency: feeCurrency as SubscriptionConfig['feeCurrency'],
        ...(currency.customRatePerUsd ? { customRatePerUsd: currency.customRatePerUsd } : {}),
    };
}

function resolvePricingStore(params: MonitorDocumentBuildParams): {
    store: PricingStore | undefined;
    customPricing: Record<string, ModelPricing>;
} {
    if (params.pricingStore) {
        return {
            store: params.pricingStore,
            customPricing: params.pricingStore.getCustom(),
        };
    }
    const overrides = params.customPricing ?? params.pricingOverrides;
    if (overrides !== undefined || params.gmSummary || params.gmFullSummary) {
        const ephemeral = new PricingStore();
        ephemeral.init({
            get: <T>(_k: string, d: T): T => (overrides !== undefined ? (overrides as unknown as T) : d),
            update: async () => {},
        });
        return {
            store: ephemeral,
            customPricing: overrides ?? {},
        };
    }
    return { store: undefined, customPricing: {} };
}

function resolveDailyStore(params: MonitorDocumentBuildParams): DailyStore | undefined {
    if (params.dailyStore) { return params.dailyStore; }
    if (params.dailyStoreSnapshot) {
        const hydrated = new DailyStore();
        hydrated.restoreSnapshot(params.dailyStoreSnapshot);
        return hydrated;
    }
    return undefined;
}

function truncateText(text: string, maxLen: number): string {
    const clean = text.replace(/\s+/g, ' ').trim();
    if (clean.length <= maxLen) { return clean; }
    return `${clean.slice(0, Math.max(1, maxLen - 1))}…`;
}

function safeJsonForDataScript(value: unknown): string {
    return JSON.stringify(value)
        .replace(/</g, '\\u003c')
        .replace(/>/g, '\\u003e')
        .replace(/&/g, '\\u0026')
        .replace(/\u2028/g, '\\u2028')
        .replace(/\u2029/g, '\\u2029');
}

function formatConversationOptionLabel(opt: ConversationOption, index: number, display?: DisplayIdentity): string {
    const tags: string[] = [];
    if (opt.isRunning) { tags.push('Running'); }
    if (opt.isSubagent) { tags.push('Subagent'); }
    if (opt.isLockedMain) { tags.push('Main'); }
    if (display?.workspaceLabel) { tags.push(truncateText(display.workspaceLabel, 24)); }
    const rawTitle = display?.sessionLabel || 'Session' + ' #' + (index + 1);
    const titlePart = truncateText(rawTitle, 38);
    return tags.length > 0 ? `${titlePart} [${tags.join(' · ')}]` : titlePart;
}

/** Per-render pricing and model resolution. Rate selection still sees the exact usage instant. */
function requestModelLookup(custom: Record<string, ModelPricing>, mode?: OrchestratorPricingMode) {
    const lookup = createBatchPricingLookup(custom, mode);
    const models = new Map<string, { modelLabel: string; resolvedId: string; billing: string; isOrchestrator: boolean }>();
    const tariffs = new WeakMap<ModelPricing, RequestModelTariff>();
    return (call: Pick<GMCallEntry, 'model' | 'modelDisplay' | 'responseModel' | 'createdAt'>) => {
        const key = JSON.stringify([call.model, call.modelDisplay, call.responseModel]);
        let meta = models.get(key);
        if (!meta) {
            const resolvedId = resolveModelId(call.model) || call.model || call.responseModel || 'unknown';
            const fallback = selectPricingModel(call.modelDisplay || '', call.responseModel || '', custom);
            meta = {
                modelLabel: call.modelDisplay || resolvedId,
                resolvedId,
                billing: selectPricingModel(call.model || '', fallback, custom),
                isOrchestrator: getOrchestratorBaseMapping(resolvedId) !== null,
            };
            models.set(key, meta);
        }
        const price = meta.billing ? lookup(meta.billing, call.createdAt || '') : null;
        if (!price) { return { ...meta, tariff: null }; }
        let tariff = tariffs.get(price);
        if (!tariff) {
            const { cacheWrite5m, cacheWrite1h } = cacheWriteRates(price);
            tariff = {
                inUsd: price.input, outUsd: price.output, cacheReadUsd: price.cacheRead,
                cacheWrite5mUsd: cacheWrite5m, cacheWrite1hUsd: cacheWrite1h,
                thinkingUsd: price.thinking ?? price.output,
            };
            tariffs.set(price, tariff);
        }
        return { ...meta, tariff };
    };
}

function measuredCacheTokens(call: RequestHistoryCall) {
    const nullable = call.cacheReadTokensNullable !== undefined || call.cacheCreationTokensNullable !== undefined;
    const measure = (value?: number | null) => call.cacheTelemetryAvailable !== false
        && typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
    const read = measure(nullable ? call.cacheReadTokensNullable : call.cacheReadTokens);
    const created = measure(nullable ? call.cacheCreationTokensNullable : call.cacheCreationTokens);
    const split = cacheWriteSplit(measure(call.cacheCreation5mTokens), measure(call.cacheCreation1hTokens));
    return {
        cacheReadTokens: read, cacheCreationTokens: created, ...split,
        cacheTelemetryAvailable: read !== null || created !== null
            || split.cacheCreation5mTokens !== undefined || split.cacheCreation1hTokens !== undefined,
    };
}

// Only an execution and its first step prove a duplicate within a trajectory.
// Preserve the multiplicity of weaker observations without making their IDs
// depend on token counters or tool steps that can grow during streaming.
function requestEntries<T extends RequestHistoryCall>(calls: readonly T[], trajectory?: string): Map<string, T> {
    const entries = new Map<string, T>();
    const occurrences = new Map<string, number>();
    for (const call of calls) {
        const step = extractValidStepAnchor(call.stepIndices);
        if (call.executionId && step !== null) {
            const key = JSON.stringify([trajectory, call.executionId, step]);
            const previous = entries.get(key);
            if (!previous || previous.stepIndices.length <= call.stepIndices.length) { entries.set(key, call); }
        } else {
            const key = JSON.stringify([trajectory, call.executionId, step, call.model || call.responseModel || call.modelDisplay, call.createdAt]);
            const ordinal = occurrences.get(key) ?? 0;
            occurrences.set(key, ordinal + 1);
            entries.set(JSON.stringify([key, ordinal]), call);
        }
    }
    return entries;
}

/** Live calls replace the entire stored cascade, even when the new trajectory is shorter.
 * Join keys stay on the host. Estimates require an exact response model, a valid timestamp and an applicable rate. No fallback surface, tool or context projection. */
function encodeRequestHistory(display: DisplayMetadata, live: RequestLedgerRow[], now: number,
    modelFor: ReturnType<typeof requestModelLookup>): RequestHistoryTable | undefined {
    const history = getRequestHistory(display);
    if (!history.length) { return; }
    const taken = new Set(live.map(r => r.sessionHandle));
    const models = new Map<string, number>();
    const tariffs = new Map<RequestModelTariff, number>();
    const index = <T>(map: Map<T, number>, key: T) => {
        if (!map.has(key)) { map.set(key, map.size); }
        return map.get(key)!;
    };
    const sessions: RequestHistoryTable['sessions'] = [];
    for (const conv of history) {
        const identity = display.displayIdentities.get(conv.cascadeId);
        if (!identity || taken.has(identity.sessionHandle)) { continue; }
        taken.add(identity.sessionHandle);
        const calls: RequestHistoryTable['sessions'][number][1] = [];
        for (const [fingerprint, c] of requestEntries(conv.calls, conv.trajectoryId)) {
            const at = isValidCallTimestamp(c.createdAt) ? Date.parse(c.createdAt) : NaN;
            const timestamp = at >= Date.UTC(2000, 0, 1) && at <= now ? at : null;
            const exact = c.modelAccuracy === 'exact' && c.responseModel;
            // Only the response identifies the historical model. Never price a requested fallback.
            const rate = timestamp && exact && modelFor({
                model: exact, modelDisplay: '', responseModel: exact, createdAt: c.createdAt,
            }).tariff;
            const cache = measuredCacheTokens(c);
            const row: typeof calls[number] = [
                display.displayRequestHandle(identity.sessionHandle, fingerprint),
                index(models, c.modelDisplay || resolveModelId(c.model) || c.model || 'Unknown'),
                exact ? index(models, exact) : null, timestamp,
                c.inputTokens, c.outputTokens, c.thinkingTokens, cache.cacheReadTokens, cache.cacheCreationTokens,
                c.ttftSeconds > 0 ? c.ttftSeconds : null, c.streamingSeconds > 0 ? c.streamingSeconds : null,
                c.hasError ?? null, c.retries ?? null, rate ? index(tariffs, rate) : null,
            ];
            // Keep the legacy tuple intact when the provider reported no lifetimes.
            const { cacheCreation5mTokens: five, cacheCreation1hTokens: hour } = cache;
            if (five !== undefined || hour !== undefined) { row.push(five ?? null); }
            if (hour !== undefined) { row.push(hour); }
            calls.push(row);
        }
        if (calls.length) {
            // Put the distinguishing code before the text that narrow tables truncate.
            const code = '#' + identity.sessionHandle.slice(2, 8).toUpperCase();
            const name = identity.sessionLabel;
            const generated = /^(?:历史|History) · /.test(name) && name.endsWith(' · ' + code);
            const detail = generated ? name.split(' · ').slice(1, -1).join(' · ') : name;
            const sessionLabel = [code, display.displayPolicy === 'local' && detail, requestSourceLabel('history')]
                .filter(Boolean).join(' · ');
            sessions.push([{ ...identity, sessionLabel }, calls]);
        }
    }
    return sessions.length ? { models: [...models.keys()], tariffs: [...tariffs.keys()], sessions } : undefined;
}

function buildRequestLedgerRowsFromTelemetry(options: {
    gmSummary: GMSummary | null;
    gmConversations: Record<string, GMConversationData>;
    display: DisplayMetadata;
    surface: MonitorSurface;
    privacyMasked: boolean;
    nowMs: number;
    modelFor: ReturnType<typeof requestModelLookup>;
}): RequestLedgerRow[] {
    const { gmSummary, gmConversations, surface, privacyMasked, nowMs, display, modelFor } = options;
    const convMap = new Map<string, GMConversationData>();
    if (gmSummary?.conversations) {
        for (const c of gmSummary.conversations) {
            if (c?.cascadeId) { convMap.set(c.cascadeId, c); }
        }
    }
    for (const [cid, c] of Object.entries(gmConversations)) {
        if (cid && c && (!convMap.has(cid) || (c.calls?.length ?? 0) > (convMap.get(cid)?.calls?.length ?? 0))) {
            convMap.set(cid, c);
        }
    }
    const rows: RequestLedgerRow[] = [];
    const defaultReqSource: RequestSourceSurface = surface === 'app-sidecar' ? 'app' : 'ide';
    for (const [cascadeId, conv] of convMap.entries()) {
        const reqSource: RequestSourceSurface = cascadeId.startsWith('claude:')
            ? 'claude-code'
            : (cascadeId.startsWith('codex:') ? 'codex' : defaultReqSource);
        const identity = display.displayIdentities.get(cascadeId);
        if (!identity) { continue; }
        const { sessionHandle, workspaceHandle } = identity;
        const seenSteps = new Set<number>();
        let prevCtxUsed: number | null = null;
        let turnIndex = 0;
        for (const [fingerprint, call] of requestEntries(conv.calls ?? [], conv.trajectoryId)) {
            const { modelLabel, resolvedId, isOrchestrator, tariff } = modelFor(call);
            const tsMs = call.createdAt ? Date.parse(call.createdAt) : NaN;
            const validTsMs = Number.isFinite(tsMs) ? tsMs : null;
            const ctxUsed = typeof call.contextTokensUsed === 'number' && call.contextTokensUsed > 0
                ? call.contextTokensUsed
                : null;
            const deltaTok = ctxUsed !== null && prevCtxUsed !== null ? ctxUsed - prevCtxUsed : null;
            if (ctxUsed !== null) {
                prevCtxUsed = ctxUsed;
            }
            const steps = call.stepIndices ?? [];
            const callId = display.displayRequestHandle(sessionHandle, fingerprint);
            // GM metadata can broadcast the entire conversation's tool dictionary to
            // multiple requests. Count only invocations on this request's own steps.
            const tools: string[] = [];
            for (const step of steps) {
                const names = call.toolCallsByStep?.[step];
                if (!names?.length || seenSteps.has(step)) { continue; }
                seenSteps.add(step);
                for (const name of names) {
                    if (typeof name === 'string' && name.trim()) { tools.push(name); }
                }
            }
            if ((reqSource === 'claude-code' || reqSource === 'codex') && tools.length === 0 && Array.isArray(call.toolNames) && call.toolNames.length > 0) {
                for (const name of call.toolNames) {
                    if (typeof name === 'string' && name.trim() && !tools.includes(name)) {
                        tools.push(name);
                    }
                }
            }
            const cache = measuredCacheTokens(call);
            const writeTok = cache.cacheCreationTokens ?? 0;
            const cacheTtlFields = cache.cacheCreation5mTokens != null || cache.cacheCreation1hTokens != null ? {} : writeTok > 0 && call.creditType === 'claude-cache-1h'
                ? { cacheCreation1hTokens: writeTok, cacheCreation5mTokens: 0, inferredWriteTtl: '1h' as const }
                : (writeTok > 0 && call.creditType === 'claude-cache-5m'
                    ? { cacheCreation5mTokens: writeTok, cacheCreation1hTokens: 0, inferredWriteTtl: '5m' as const }
                    : {});
            const isPriceableUnpriced = !tariff && ((call.inputTokens ?? 0) > 0 || (call.outputTokens ?? 0) > 0
                || (cache.cacheReadTokens ?? 0) > 0 || (cache.cacheCreationTokens ?? 0) > 0
                || (cache.cacheCreation5mTokens ?? 0) > 0 || (cache.cacheCreation1hTokens ?? 0) > 0);
            const compacted = (call.checkpointSummaries?.length ?? 0) > 0;
            const retries = call.retries ?? 0;
            rows.push({
                id: callId,
                callKey: callId,
                timestampMs: validTsMs,
                source: reqSource,
                display: identity, workspaceHandle, sessionHandle, sessionId: sessionHandle,
                ...(isOrchestrator ? { isOrchestrator } : {}),
                model: privacyMasked ? maskAccountText(modelLabel) : modelLabel,
                responseModel: privacyMasked ? maskAccountText(call.responseModel || resolvedId) : (call.responseModel || resolvedId),
                // Input is the new (uncached) portion. Cache reads and writes are additive.
                uncachedInput: call.inputTokens ?? null,
                ...cache,
                ...cacheTtlFields,
                outputTokens: call.outputTokens ?? null,
                thinkingTokens: call.thinkingTokens ?? null,
                ttftSeconds: typeof call.ttftSeconds === 'number' && call.ttftSeconds > 0 ? call.ttftSeconds : null,
                streamingSeconds: typeof call.streamingSeconds === 'number' && call.streamingSeconds > 0 ? call.streamingSeconds : null,
                idleSeconds: typeof call.timeSinceLastInvocation === 'number' && Number.isFinite(call.timeSinceLastInvocation)
                    ? call.timeSinceLastInvocation
                    : null,
                contextDeltaTokens: deltaTok,
                contextTokensUsed: ctxUsed,
                ...(compacted ? { compacted: true } : {}),
                status: call.hasError ? 'failed' : (retries > 0 ? 'retried' : 'ok'),
                ...(retries > 0 ? { retries } : {}),
                ...(call.hasError ? { errorCode: 'RPC_ERROR' } : {}),
                ...(tools.length ? { toolCategory: classifyRequestToolCategory(undefined, tools) } : {}),
                ...(!privacyMasked && display.displayPolicy === 'local' && tools.length ? { toolNames: tools } : {}),
                turnIndex: ++turnIndex,
                tariff,
                ...(isPriceableUnpriced ? { isPriceableUnpriced: true } : {}),
            });
        }
    }
    return rows;
}

// ─── Native Sidecar Collapsible Ambient HUD (v1.17.6, Zero-CDP) ─────────────

/**
 * Render the sleek Studio-Telemetry collapsible ambient HUD strip placed right
 * below the topbar. Works out of the box with zero CDP on both App and IDE.
 */
export function buildNativeHudHtml(input: NativeHudBuildInput): string {
    const now = input.now ?? Date.now();
    const obsProj = input.observation ? projectForNativeHud(input.observation) : null;
    const activeCascadeId = obsProj ? obsProj.subjectCascadeId : input.activeCascadeId ?? input.usage?.cascadeId;
    const usage = input.usage?.cascadeId === activeCascadeId ? input.usage : null;
    const current = !!activeCascadeId && !obsProj?.isZeroStepFresh && !obsProj?.isIncomplete;
    const copyReg = input.copyRegister ?? getCopyRegister();
    const plain = copyReg === 'plain';
    const legacyReading = !obsProj && usage ? getContextReading(usage) : null;
    const reading = obsProj
        ? {
            used: obsProj.usedTokens,
            limit: obsProj.denominatorTokens,
            percent: obsProj.primaryPct,
        }
        : legacyReading;
    const rawPct = reading?.percent ?? null;
    const clampedPct = obsProj
        ? obsProj.geometryFillPct
        : (rawPct !== null && Number.isFinite(rawPct) ? Math.max(0, Math.min(100, rawPct)) : 0);
    const ringCircumference = 2 * Math.PI * 8; // r = 8 -> 50.265
    const ringOffset = ringCircumference * (1 - clampedPct / 100);
    const warnThreshold = typeof input.contextWarnPct === 'number' && Number.isFinite(input.contextWarnPct)
        ? input.contextWarnPct
        : 65;
    const critThreshold = typeof input.contextCriticalPct === 'number' && Number.isFinite(input.contextCriticalPct)
        ? input.contextCriticalPct
        : 80;
    const ringTone = obsProj
        ? (obsProj.isIncomplete
            ? ' is-muted'
            : (obsProj.healthStatus === 'overflow'
                || obsProj.healthStatus === 'high_pressure'
                || obsProj.compactionWarningLevel === 'critical'
                || obsProj.compactionWarningLevel === 'overflow')
                ? ' is-danger'
                : (obsProj.healthStatus === 'elevated' || obsProj.compactionWarningLevel === 'elevated')
                    ? ' is-warn'
                    : ' is-good')
        : (rawPct === null
            ? ' is-muted'
            : rawPct >= critThreshold
                ? ' is-danger'
                : rawPct >= warnThreshold
                    ? ' is-warn'
                    : ' is-good');
    const ctxPctText = obsProj
        ? obsProj.primaryPctText
        : (rawPct !== null && Number.isFinite(rawPct) ? `${Math.round(rawPct)}%` : '—');

    const ctxDetails: string[] = [];
    const native = obsProj?.actualBasis === 'native';
    const missing = 'Not reported';
    const usedLimit = reading && reading.used !== null && reading.limit !== null
        ? `${formatCompactTokens(reading.used)} / ${formatCompactTokens(reading.limit)}` : '';
    const basis = (isNative: boolean, cap: string) =>
        tReg(isNative ? 'ctx.basis.native' : 'ctx.basis.compaction', { cap }, copyReg);
    if (reading && reading.used !== null && reading.limit !== null) {
        ctxDetails.push(basis(native, usedLimit));
        if (obsProj?.secondaryDenominatorTokens) {
            ctxDetails.push(basis(!native, formatCompactTokens(obsProj.secondaryDenominatorTokens)));
        }
        const watermarks = obsProj || !usage ? null : input.watermarks !== undefined ? input.watermarks : computeContextWatermarks({
            contextUsed: reading.used, compactionLimit: reading.limit,
            physicalContextWindow: input.contextBreakdown?.nativeLimitTokens, model: usage.model,
        });
        if (watermarks?.hasDistinctPhysicalWindow) {
            ctxDetails.push(basis(true, formatCompactTokens(watermarks.physicalContextWindow)));
        }
        if (obsProj?.markers.some(m => m.id === 'tier_200k') || watermarks?.showLongContextMarker) {
            ctxDetails.push(reading.used > 200_000 ? '> 200k tier' : '≤ 200k tier');
        }
    }
    const pressure = ringTone === ' is-danger' ? 'High'
        : ringTone === ' is-warn' ? 'Elevated' : '';
    const compaction = native && obsProj?.compactionWarningActive
        ? `${'Auto-summary'} ${obsProj.compactionPct}%` : '';
    const ctxNote = [pressure, compaction].filter(Boolean).join(' · ');
    const ctxDetail = ctxDetails.join(' · ') || (obsProj?.isZeroStepFresh ? 'New conversation' : missing);
    const ctxTipAttr = docRichTipAttrs({
        key: 'hud:chip:context',
        title: 'Context used',
        body: ctxDetail,
        // A published observation carries the actual level, not its configurable thresholds.
        meta: obsProj ? ctxNote : `Warn ≥${warnThreshold}% · High ≥${critThreshold}%`,
    });

    const telemetry = obsProj && !current
        ? null
        : input.activeOverviewTelemetry !== undefined ? input.activeOverviewTelemetry
        : extractOverviewTelemetry(input.gmSummary, activeCascadeId ?? undefined, input.customPricing, input.orchestratorPricingMode);
    const primary = current && telemetry?.primaryScope === 'active' ? telemetry.primary : null;
    const speedSample = !current
        ? null
        : ((usage ? input.speedSample : null)
            ?? primary?.latestSpeedSample
            ?? (primary?.latestCall
                ? evaluateSpeedSample({
                    outputTokens: primary.latestCall.outputTokens,
                    streamingSeconds: primary.latestCall.streamingSeconds,
                    ttftSeconds: primary.latestCall.ttftSeconds,
                })
                : null));

    const speedUnitStr = formatSpeedUnitLabel(copyReg);
    const fmtHudSpeed = (tps: number): string => `${tps.toFixed(1)} ${speedUnitStr}`;
    const e2e = (obsProj?.speedMode ?? input.speedMetricMode) === 'e2e';
    const avgSpeed = e2e ? primary?.weightedEndToEndTokPerSec : primary?.weightedGenTokPerSec;
    const effectiveSpeed = obsProj ? obsProj.displaySpeedTps
        : e2e ? primary?.latestEndToEndTokPerSec ?? avgSpeed : primary && telemetry?.speedPrimary;
    const speedTitle = plain
        ? e2e ? 'Including first-token wait' : 'Output speed'
        : t(e2e ? 'speed.e2eModelCall' : 'speed.decode');
    let speedValHtml = '—';
    let speedChipCls = ' is-muted';
    let speedAttr = '';
    let speedTip = missing;
    if (effectiveSpeed != null && (obsProj || !(speedSample?.isWaitingTtft || speedSample?.isShortSample))) {
        const unit = plain ? 'tok/s' : speedUnitStr;
        speedValHtml = `${effectiveSpeed.toFixed(1)} ${unit}`;
        speedChipCls = '';
        speedTip = avgSpeed != null ? `${'Avg'} ${fmtHudSpeed(avgSpeed)}` : speedTitle;
        if (obsProj?.speedSampleScope === 'conversation_weighted') {
            speedValHtml = `${'Avg'} ${speedValHtml}`;
        }
    } else if (speedSample?.isWaitingTtft) {
        speedValHtml = escapeHtml(plain ? 'Waiting first token' : 'Waiting TTFT');
        speedAttr = ' data-hud-speed="waiting-ttft"';
        speedTip = 'Waiting for first token';
    } else if (speedSample?.isShortSample) {
        speedValHtml = 'Short sample';
        speedAttr = ' data-hud-speed="short-sample"';
        speedTip = speedSample.rawSpeed !== null
            ? `${'Raw output'}: ${fmtHudSpeed(speedSample.rawSpeed)}`
            : '<16 tokens or <0.3s';
    }
    const speedTipAttr = docRichTipAttrs({
        key: 'hud:chip:speed', title: speedTitle, body: speedTip,
        meta: plain ? '' : e2e ? 'outputTokens / (TTFT + streamingSeconds)' : 'outputTokens / streamingSeconds',
    });

    const ttftVal = primary && !speedSample?.isWaitingTtft ? formatLatency(telemetry?.ttftPrimary) : '—';
    const ttftCls = ttftVal === '—' ? ' is-muted' : '';
    const ttftDetails = [
        primary?.avgTtftSeconds != null ? `${'Avg'}: ${formatLatency(primary.avgTtftSeconds)}` : '',
        primary?.medianTtftSeconds != null ? `p50: ${formatLatency(primary.medianTtftSeconds)}` : '',
        primary?.cachedAvgTtftSeconds != null ? `${'Cached'}: ${formatLatency(primary.cachedAvgTtftSeconds)}` : '',
        primary?.uncachedAvgTtftSeconds != null ? `${'Cache Miss'}: ${formatLatency(primary.uncachedAvgTtftSeconds)}` : '',
    ].filter(Boolean);
    const ttftTipAttr = docRichTipAttrs({
        key: 'hud:chip:ttft',
        title: plain ? 'First token' : t('speed.ttft'),
        body: ttftDetails.join(' · ') || missing,
    });

    const cacheVal = primary ? formatCachePercent(primary.tokenCacheHitRate) : '—';
    const cacheCls = primary?.tokenCacheHitRate != null && primary.tokenCacheHitRate > 0 ? ' is-good' : ' is-muted';
    const cacheTipAttr = docRichTipAttrs({
        key: 'hud:chip:cache',
        title: 'Prompt Cache Hit',
        body: primary && primary.totalPromptTokens > 0
            ? `${formatCompactTokens(primary.totalCacheReadTokens)} / ${formatCompactTokens(primary.totalPromptTokens)} tokens · ${primary.cachedCallCount}/${primary.totalCalls}`
            : missing,
    });

    // Cost (selected display currency)
    const nonNegative = (v?: number | null) => typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
    const session = nonNegative(obsProj ? obsProj.sessionCostUsd : input.sessionCostUsd);
    const today = nonNegative(input.todayCostUsd);
    const todayOnly = !obsProj && session === null && today !== null;
    const primaryCostUsd = todayOnly ? today : session;
    const { preset: currencyPreset } = resolveCurrencyConfig(input.displayCurrency);
    const costDisplay = primaryCostUsd !== null ? formatCurrencyAmount(primaryCostUsd, input.displayCurrency) : '—';
    const costCls = costDisplay === '—' ? ' is-muted' : '';
    const costRefLine = primaryCostUsd !== null
        ? (currencyPreset.code !== 'USD' ? formatDualCurrencyAmount(primaryCostUsd, input.displayCurrency) : costDisplay)
        : 'No priced calls yet.';
    const costTipAttr = docRichTipAttrs({
        key: 'hud:chip:cost',
        title: todayOnly ? 'Today’s estimate' : 'Session estimate',
        body: costRefLine,
        meta: 'API reference, not a bill.',
    });

    // Tightest Quota % + reset tag + optional v1.18.4 implied `$` value
    const quotaGroups = selectMonitorQuotaGroups(input.privacyMasked ? maskModelConfigOutput(input.modelConfigs) : input.modelConfigs,
        usage?.model, input.privacyMasked ? sanitizeQuotaSummaryForPrivacy(input.quotaSummary, maskAccountText) : input.quotaSummary);
    const rawHudCapSummary: QuotaCapUiSummary | null = input.quotaCapSummary !== undefined
        ? input.quotaCapSummary
        : (input.quotaCapEstimator !== undefined && input.quotaCapEstimator !== null
            ? buildQuotaCapUiSummary(input.quotaCapEstimator, {
                account: input.account,
                quotaGroups,
                displayCurrency: input.displayCurrency,
                quotaWindowMode: input.quotaWindowMode,
                quotaDirectionMode: input.quotaDirectionMode,
                privacyMask: input.privacyMasked,
                isCustomModelActive: input.isCustomModelActive,
                showQuotaValue: input.showQuotaValue,
                viewportWidthPx: input.viewportWidthPx,
            })
            : null);
    const resolvedHudCapSummary = rawHudCapSummary && input.privacyMasked ? maskQuotaCapOutput(rawHudCapSummary) : rawHudCapSummary;
    const isWideHudViewport = input.viewportWidthPx === undefined || input.viewportWidthPx === null || input.viewportWidthPx > 480;
    const showHudChipQuotaValue = Boolean((input.showQuotaValue ?? resolvedHudCapSummary?.showQuotaValue) && isWideHudViewport);

    const awaiting = 'Awaiting update';
    const quotaRows = quotaGroups.map(raw => {
        const group = quotaGroupAt(raw, now);
        // A picker-only sample can stand in for the legacy single window,
        // never for a missing short window beside a reported weekly quota.
        const fiveHour = group.fiveHourQuota ?? (group.weeklyQuota ? undefined
            : { remainingFraction: group.minimum, resetTime: group.resetTime });
        const quota = projectQuotaDisplay({
            windowMode: input.quotaWindowMode ?? '5h',
            directionMode: input.quotaDirectionMode ?? 'remaining',
            window5h: fiveHour, window7d: group.weeklyQuota,
        });
        const weekly = quota.effectiveWindow === '7d';
        const win = weekly ? group.weeklyQuota : fiveHour;
        // Use the same raw reading as the Quotas page, even just before a threshold.
        const remaining = quota.effectiveWindow ? win?.remainingFraction ?? null : null;
        const used = quota.directionMode === 'used';
        const pct = remaining === null ? '' : formatQuotaLevelPercent(used ? 100 - remaining * 100 : remaining * 100, used);
        const pending = quota.isUnavailable && ((quota.requestedWindowMode !== '7d' && group.expired5h)
            || (quota.requestedWindowMode !== '5h' && group.expired7d));
        const label = pending ? `${quota.windowLabelEn} · ${awaiting}`
            : `${quota.metricLabelEn} ${pct}`.trim();
        const pool = resolvedHudCapSummary?.pools[(group.pool || group.key).toLowerCase()];
        return { group, quota, remaining, pct, label, pending, reset: win?.resetTime, pool, cap: weekly ? pool?.weekly : pool?.fiveHour };
    });
    let quotaHtml = '—';
    let quotaCls = ' is-muted';
    let quotaTip = 'Waiting for quota data.';
    let quotaNote = '';
    let shownGroup = '';
    let quotaLabel = 'Quota';
    if (input.isCustomModelActive) {
        quotaHtml = escapeHtml(plain ? 'Custom' : 'BYOK');
        quotaCls = '';
        quotaTip = 'Custom model quota is separate.';
    } else {
        const lowest = quotaRows.filter(r => r.remaining !== null).sort((a, b) => a.remaining! - b.remaining!)[0];
        if (lowest) {
            const { group, quota, remaining, pct, label, reset, cap } = lowest;
            const horizon = quota.effectiveWindow!;
            const weekly = horizon === '7d';
            const vis = resolveQuotaUsedBarVisual(remaining! * 100, horizon);
            const used = Number(vis.usedPct!.toPrecision(14));
            const elapsed = computeQuotaWindowElapsedPct(reset, weekly ? 'weekly' : '5h', now);
            const chipVal = showHudChipQuotaValue && cap?.compactChipValueText
                ? `<span class="native-hud-chip-cap" data-hud-quota-value="true"> · ${esc(cap.compactChipValueText)}</span>` : '';
            const showRemaining = quota.directionMode === 'remaining';
            const period = weekly ? 'Week' : '5h';
            const usedText = 'used';
            // The elapsed-time tick shares an axis with consumption. Keep the
            // used value adjacent to the fill even when the user asks for remaining.
            const pattern = vis.barTone === 'is-healthy' ? '' :
                `<svg aria-hidden="true" width="100%" height="100%"><rect width="100%" height="100%" fill="url(#${vis.patternId})"/></svg>`;
            const meter = elapsed === null ? '' : ` <span style="white-space:nowrap"><span class="native-hud-quota-track" data-quota-horizon="${horizon}" aria-hidden="true"><span class="native-hud-quota-fill" style="width:${used}%">${pattern}</span><span class="q-elapsed" style="left:${elapsed}%"></span></span>${showRemaining ? ` ${usedText} ${esc(formatQuotaLevelPercent(used, true))}` : ''}</span>`;
            shownGroup = group.key;
            quotaLabel = esc(group.label);
            quotaHtml = `${period} ${showRemaining ? 'left' : usedText} ${esc(pct)}${chipVal}${meter}`;
            quotaCls = vis.showHankoAlert ? ' is-danger' : vis.barTone === 'is-warn' ? ' is-warn' : ' is-good';
            const resetMs = Date.parse(reset || '');
            const countdown = resetCountdown(resetMs, now);
            const resetText = resetMs > now ? `${'Resets in'} ${countdown}` : countdown;
            const tick = elapsed === null ? '' : ` · ${'Tick: time elapsed'} ${formatQuotaWindowPercent(elapsed / 100)}`;
            const alert = remaining === 0 ? 'Exhausted' : vis.showHankoAlert ? 'Very low' : vis.barTone === 'is-warn' ? 'Low' : '';
            quotaNote = [group.label, label, alert, resetText].filter(Boolean).join(' · ') + tick;
            quotaTip = quotaNote + (cap?.projection.isEstimated ? ` · ${cap.valueText}` : '');
        } else if (quotaRows.some(row => row.pending)) {
            quotaLabel = input.quotaWindowMode === '7d' ? 'Week'
                : input.quotaWindowMode === 'tightest' ? quotaLabel : '5h';
            quotaHtml = 'Awaiting update';
            quotaTip = 'The reset time has passed. Refresh to check this cycle.';
        }
    }
    const quotaTipAttr = docRichTipAttrs({
        key: 'hud:chip:quota',
        title: shownGroup ? 'Lowest remaining quota' : 'Model quota',
        body: quotaTip,
    });

    const group = input.swarmOverview;
    const team = group && (group.rootId === activeCascadeId || group.members.some(m => m.cascadeId === activeCascadeId))
        ? group : deriveSwarmOverviewFromTopology(input.swarmTopology, activeCascadeId ?? undefined, null, null);
    const teamHelperCount = team ? team.members.filter(m => m.cascadeId !== team.rootId).length : current && input.swarmTopology ? 0 : null;
    const teamChipCls = teamHelperCount ? ' is-good' : ' is-muted';
    const teamTipAttr = docRichTipAttrs({
        key: 'hud:chip:team',
        title: plain ? 'Parallel helpers' : 'Swarm workers',
        body: teamHelperCount === null ? missing : `${teamHelperCount} helpers, excluding the main session.`,
    });

    // Turn cache start (for expanded micro-breakdown drawer)
    let turnCache = current && usage ? input.turnCacheInfo ?? null : null;
    if (!turnCache && current && activeCascadeId) {
        const calls = input.gmConversations?.[activeCascadeId]?.calls
            ?? input.gmSummary?.conversations?.find(c => c.cascadeId === activeCascadeId)?.calls
            ?? [];
        if (calls.length > 0) {
            turnCache = analyzeUserTurnCacheStates(calls, {
                orchestratorConfig: usage?.orchestratorConfig,
                orchestratorHistory: usage?.orchestratorHistory,
                orchestratorSettings: input.orchestratorSettings,
                orchestratorPricingMode: input.orchestratorPricingMode,
            });
        }
    }

    const model = obsProj?.measuredModel || usage?.model;
    const rawModelLabel = model
        ? localizePickerEffortLabel(resolveModelId(model) || model, model === usage?.model && usage.modelDisplayName || getModelDisplayName(model), getLanguage())
        : activeCascadeId ? 'Model not reported' : 'No active conversation';
    const activeRoute = current && usage ? resolveActiveOrchestratorRoute(usage) : null;
    const route = activeRoute ? ` · ${activeRoute.plannerLabel} → ${activeRoute.executorLabel}` : '';
    const worker = obsProj?.subjectKind === 'worker' || obsProj?.subjectKind === 'subagent';
    const modelLabel = input.privacyMasked ? maskAccountText(rawModelLabel + route) : rawModelLabel + route;

    const segments = current && usage && !obsProj?.isIncomplete ? input.contextBreakdown?.segments : null;
    const topSegmentsText = segments?.length
        ? segments.slice(0, 3).map(s => `${s.labelEn} ${formatCompactTokens(s.tokens)}`).join(' · ')
        : ctxDetail;

    const turnCacheLabel = turnCache?.latestTurn && turnCache.latestTurn.cacheStart !== 'unknown'
        ? (() => {
            const lt = turnCache.latestTurn;
            const stateStr = lt.cacheStart === 'warm'
                ? 'Warm'
                : lt.cacheStart === 'partial'
                    ? 'Partial'
                    : 'Cold';
            const deltaStr = lt.netContextDeltaTokens !== null
                ? ` · Δ ${lt.netContextDeltaTokens >= 0 ? '+' : '−'}${formatCompactTokens(Math.abs(lt.netContextDeltaTokens))}`
                : '';
            return `${stateStr}${lt.cacheHitPct !== null ? ` (${lt.cacheHitPct.toFixed(0)}%)` : ''}${deltaStr}`;
        })()
        : 'Turn not reported';

    const quotaSummaryText = input.isCustomModelActive ? quotaTip
        : [quotaNote, ...quotaRows.filter(row => row.group.key !== shownGroup)
            .map(row => `${row.group.label} ${row.label}`)].filter(Boolean).slice(0, 3).join(' · ') || quotaTip;
    const hudDrawerCapsText = !input.isCustomModelActive && resolvedHudCapSummary
        ? Object.values(resolvedHudCapSummary.pools)
            .map(p => {
                const group = quotaRows.find(row => row.pool === p)?.group;
                return `${p.label}: 5h ${group?.expired5h ? awaiting : p.fiveHour.compactValueText} · 7d ${group?.expired7d ? awaiting : p.weekly.compactValueText}`;
            })
            .join(' | ')
        : '';

    const hudObsAttrs = obsProj
        ? ` data-observation-subject="${esc(obsProj.subjectCascadeId ?? '')}" data-observation-data-rev="${obsProj.dataRevision}" data-observation-pct="${esc(obsProj.primaryPctText)}" data-observation-denom="${obsProj.denominatorTokens ?? ''}" data-observation-basis="${esc(obsProj.actualBasis)}" data-observation-health="${esc(obsProj.healthStatus)}" data-observation-fill="${obsProj.geometryFillPct}" data-compaction-warning="${esc(obsProj.compactionWarningActive ? obsProj.compactionWarningLevel : 'none')}"`
        : '';

    return `<section class="native-hud-bar" id="nativeHudBar" data-native-hud="true" data-hud-expanded="false"${hudObsAttrs} aria-label="${esc('Session and quota summary')}">
        <div class="native-hud-strip">
            <div class="native-hud-metrics">
                <button type="button" class="native-hud-chip${ringTone}" data-hud-metric="context" data-hud-target-tab="context" data-navigate-tab="context"${ctxTipAttr}>
                    <svg class="native-hud-ring-svg" viewBox="0 0 24 24" aria-hidden="true">
                        <circle class="native-hud-ring-track" cx="12" cy="12" r="8"></circle>
                        <circle class="native-hud-ring-fill" cx="12" cy="12" r="8" stroke-dasharray="${ringCircumference.toFixed(2)}" stroke-dashoffset="${ringOffset.toFixed(2)}"></circle>
                    </svg>
                    <span class="native-hud-chip-label">${'Context'}</span>
                    <span class="native-hud-chip-val">${esc(ctxPctText)}</span>${compaction ? `<span class="sr-only">${esc(compaction)}</span>` : ''}
                </button>
                <button type="button" class="native-hud-chip${speedChipCls}" data-hud-metric="speed" data-hud-target-tab="requests" data-navigate-tab="requests"${speedAttr}${speedTipAttr}>
                    <span class="native-hud-chip-label">${'Speed'}</span>
                    <span class="native-hud-chip-val">${speedValHtml}</span>
                    <span class="native-hud-ttft-inline${ttftCls}" data-hud-metric="ttft" data-navigate-tab="requests"${ttftTipAttr}> · <span class="native-hud-chip-val"><span class="sr-only">${'First token'}</span>${esc(ttftVal)}</span></span>
                </button>
                <button type="button" class="native-hud-chip${cacheCls}" data-hud-metric="cache" data-hud-target-tab="context" data-navigate-tab="context"${cacheTipAttr}>
                    <span class="native-hud-chip-label">${'Cache'}</span>
                    <span class="native-hud-chip-val">${esc(cacheVal)}</span>
                </button>
                <button type="button" class="native-hud-chip${costCls}" data-hud-metric="cost" data-hud-target-tab="usage" data-navigate-tab="usage"${costTipAttr}>
                    <span class="native-hud-chip-label">${todayOnly ? 'Today' : 'Cost'}</span>
                    <span class="native-hud-chip-val">${primaryCostUsd === null ? '—' : `≈${esc(costDisplay)}`}</span>
                </button>
                <button type="button" class="native-hud-chip${quotaCls}" data-hud-metric="quota" data-hud-target-tab="quotas" data-navigate-tab="quotas"${quotaTipAttr}>
                    <span class="native-hud-chip-label"${shownGroup ? ' style="flex:none;max-width:7em;white-space:normal"' : ''}>${quotaLabel}</span>
                    <span class="native-hud-chip-val">${quotaHtml}</span>
                </button>
                <button type="button" class="native-hud-chip${teamChipCls}" data-hud-metric="team" data-hud-target-tab="sessions" data-navigate-tab="sessions" data-hud-team-count="${teamHelperCount ?? ''}"${teamTipAttr}>
                    <span class="native-hud-chip-label">${copyReg === 'plain' ? 'Team' : 'Swarm'}</span>
                    <span class="native-hud-chip-val tnum">${teamHelperCount ?? '—'}</span>
                </button>
            </div>
            <button type="button" class="native-hud-toggle" id="nativeHudToggle"
                data-action="toggleNativeHud" aria-expanded="false" aria-controls="nativeHudDrawer"
                aria-label="${esc('Toggle details')}">
                <span>${'Details'}</span>
                ${ICON.chevron}
            </button>
        </div>
        <div class="native-hud-drawer" id="nativeHudDrawer" data-hud-masked="${input.privacyMasked ? 'true' : 'false'}" hidden>
            <div class="native-hud-drawer-head">
                <span class="native-hud-drawer-model">${worker ? `${esc(t('swarm.inspectedWorker'))} · ` : ''}${esc(modelLabel)}</span>
                ${usedLimit ? `<span>${esc(usedLimit)} ${'tokens'}</span>` : ''}
            </div>
            <div class="native-hud-drawer-grid">
                <div class="native-hud-card">
                    <span class="native-hud-card-label">${'Context Breakdown'}</span>
                    <span class="native-hud-card-val">${esc(ctxPctText)}${ctxNote ? ` · ${esc(ctxNote)}` : ''}</span>
                    <span class="native-hud-card-sub">${esc(topSegmentsText)}</span>
                </div>
                <div class="native-hud-card">
                    <span class="native-hud-card-label">${copyReg === 'plain' ? 'Speed &amp; First Token' : 'Speed &amp; TTFT'}</span>
                    <span class="native-hud-card-val">${speedValHtml} · ${esc(ttftVal)}</span>
                    <span class="native-hud-card-sub">${esc(speedTip)}</span>
                </div>
                <div class="native-hud-card">
                    <span class="native-hud-card-label">${'Prompt Cache &amp; Turn'}</span>
                    <span class="native-hud-card-val">${esc(cacheVal)}</span>
                    <span class="native-hud-card-sub">${esc(turnCacheLabel)}</span>
                </div>
                <div class="native-hud-card">
                    <span class="native-hud-card-label">${'Estimates &amp; quotas'}</span>
                    <span class="native-hud-card-val">${'Session'} ${esc(session === null ? '—' : costDisplay)}${today !== null ? ` · ${'Today'} ${esc(formatCurrencyAmount(today, input.displayCurrency))}` : ''}</span>
                    <span class="native-hud-card-sub">${esc(quotaSummaryText)}</span>
                    ${hudDrawerCapsText ? `<span class="native-hud-card-sub native-hud-quota-caps" data-hud-quota-caps="true">${esc(hudDrawerCapsText)}</span>` : ''}
                </div>
            </div>
        </div>
    </section>`;
}

// ─── Masthead Context Controls (Conversation Switcher, Lock, Surface, Stale) ─

/**
 * Render the compact masthead toolbar inner HTML containing:
 * - Conversation Switcher `<select>` (Follow Active + conversation options)
 * - Persistent "Lock to Main Agent" toggle button
 * - Surface badge (`Antigravity App` / `Antigravity IDE`)
 * - Cached / Stale badge when `staleState?.isStale` is true
 */
export function buildMonitorMastheadControlsHtml(extras: MonitorDocumentV1175Extras): string {
    const surface: MonitorSurface = extras.surface ?? 'ide';
    const options = extras.conversationOptions ?? [];
    const pinnedId = extras.pinnedConversationId || '';
    const activeId = extras.activeConversationId || '';
    const locked = Boolean(extras.lockToMainAgent);
    const currentLang = getLanguage();

    const identities = currentDisplayMetadata(extras)?.displayIdentities;
    const activeOption = activeId ? identities?.get(activeId) : undefined;
    const followSuffix = !pinnedId && activeOption
        ? ` · ${truncateText(activeOption.sessionLabel, 30)}`
        : '';
    const followLabel = 'Follow Active' + followSuffix;

    const optionTags: string[] = [
        `<option value=""${!pinnedId ? ' selected' : ''}>${esc(followLabel)}</option>`,
    ];
    for (let idx = 0; idx < options.length; idx++) {
        const opt = options[idx];
        const isSelected = Boolean(pinnedId && opt.cascadeId === pinnedId);
        const display = identities?.get(opt.cascadeId);
        const label = formatConversationOptionLabel(opt, idx, display);
        optionTags.push(
            `<option value="${esc(opt.cascadeId)}"${isSelected ? ' selected' : ''} data-session-handle="${esc(display?.sessionHandle ?? '')}" data-workspace-handle="${esc(display?.workspaceHandle ?? '')}" data-subagent="${opt.isSubagent ? 'true' : 'false'}" data-active="${opt.isActive ? 'true' : 'false'}">${esc(label)}</option>`,
        );
    }

    const surfaceLabelHtml = surface === 'app-sidecar'
        ? 'Antigravity App'
        : 'Antigravity IDE';

    const staleBadgeHtml = extras.staleState?.isStale ? (() => {
        const ts = extras.staleState.lastSuccessAtMs ? ` · ${esc(formatClockTime(new Date(extras.staleState.lastSuccessAtMs), currentLang))}` : '';
        const errLine = extras.staleState.lastError ? `\n${extras.staleState.lastError}` : '';
        const staleTipAttrs = docRichTipAttrs({
            key: 'topbar:stale-badge',
            title: 'Cached / Stale Data',
            body: `${'Local service unreachable; keeping last snapshot.'}${errLine}`,
            focusable: true,
        });
        return `<span class="stale-badge" id="staleBadge" role="status"${staleTipAttrs}><span class="stale-dot" aria-hidden="true"></span><span>${'Cached / Stale'}${ts}</span></span>`;
    })() : '';

    const lockTipAttrs = docRichTipAttrs({
        key: 'topbar:lock-main',
        title: 'Lock to Main Agent',
        body: 'Stay on the main session while assistants work in the background.',
        meta: locked ? 'Locked' : 'Unlocked',
    });

    const surfaceTipAttrs = docRichTipAttrs({
        key: 'topbar:surface-badge',
        title: surface === 'app-sidecar' ? 'Antigravity App' : 'Antigravity IDE',
        body: surface === 'app-sidecar'
            ? 'Native Antigravity App Sidecar plugin.'
            : 'Antigravity IDE extension webview.',
        focusable: true,
    });

    const activeFilter = normalizeDashboardProviderFilter(extras.providerFilter ?? extras.appSettings?.dashboardProviderFilter);
    const providerButtons: Array<{ id: DashboardProviderFilter; en: string; bodyEn: string; }> = [
        {
            id: 'all', en: 'All',
            bodyEn: 'Combine Antigravity, Claude Code, and Codex telemetry across tabs.',
        },
        {
            id: 'antigravity', en: 'Antigravity',
            bodyEn: 'Show Antigravity local language service telemetry only.',
        },
        {
            id: 'claude-code', en: 'Claude Code',
            bodyEn: 'Show Claude Code (~/.claude) sessions, costs, context, and 5h/7d quotas only.',
        },
        {
            id: 'codex', en: 'Codex',
            bodyEn: 'Show ChatGPT / Codex (~/.codex) sessions, costs, context, and 5h/7d quotas only.',
        },
    ];
    const providerFilterHtml = `<div class="masthead-provider-filter" id="providerFilterGroup" role="group" aria-label="${esc('Filter by provider')}" data-provider-filter="${activeFilter}">${
        providerButtons.map(btn => {
            const isActive = activeFilter === btn.id;
            const pTip = docRichTipAttrs({
                key: `topbar:provider:${btn.id}`,
                title: btn.en,
                body: btn.bodyEn,
            });
            return `<button type="button" class="provider-filter-btn${isActive ? ' is-active' : ''}" id="providerFilterBtn-${btn.id}" data-action="setProviderFilter" data-provider="${btn.id}" aria-pressed="${isActive ? 'true' : 'false'}"${pTip}>${esc(btn.en)}</button>`;
        }).join('')
    }</div>`;

    return `
        <div class="masthead-context-controls">
            <label class="conv-switcher-wrap" for="conversationSwitcher">
                <span class="sr-only">${'Conversation Switcher'}</span>
                <select id="conversationSwitcher" class="conv-switcher-select" aria-label="${esc('Conversation Switcher')}" data-active-id="${esc(activeId)}" data-pinned-id="${esc(pinnedId)}">
                    ${optionTags.join('')}
                </select>
            </label>
            <button type="button" class="lock-main-btn${locked ? ' is-locked' : ''}" id="lockMainBtn"
                data-action="toggleLockMain" aria-pressed="${locked ? 'true' : 'false'}"${lockTipAttrs}>
                ${locked ? ICON.lock : ICON.unlock}
                <span>${'Lock to Main Agent'}</span>
            </button>
            ${providerFilterHtml}
        </div>
        <div class="masthead-context-badges">
            ${staleBadgeHtml}
            <span class="surface-badge" data-surface="${surface}"${surfaceTipAttrs}>${surfaceLabelHtml}</span>
        </div>`;
}

// ─── Public Tab & Document Builders ──────────────────────────────────────────

function normalizeMonitorStatus(
    status: MonitorDocumentBuildParams['monitorStatus'] | MonitorDocumentBuildParams['backendStatus'],
    usage: ContextUsage | null,
): MonitorStatus | undefined {
    if (!status) { return undefined; }
    if (typeof status === 'string') {
        if (status === 'connected') {
            return { state: usage ? 'active' : 'empty' };
        }
        if (status === 'disconnected') {
            return { state: 'disconnected', backendIssue: 'lost' };
        }
        return { state: status };
    }
    return status;
}

function resolveDailyLedgerBuckets(params: MonitorDocumentBuildParams): {
    todayLedgerActive: LedgerAccountBucket[];
    ledgerSettled: LedgerSettledEntry[];
} {
    let todayLedgerActive = params.todayLedgerActive;
    let ledgerSettled = params.ledgerSettled;
    const dl = params.dailyLedger;
    if (dl) {
        if (!todayLedgerActive) {
            if ('getTodayActive' in dl && typeof dl.getTodayActive === 'function') {
                todayLedgerActive = dl.getTodayActive();
            } else if ('active' in dl && Array.isArray(dl.active)) {
                todayLedgerActive = dl.active;
            }
        }
        if (!ledgerSettled) {
            if ('getSettledEntries' in dl && typeof dl.getSettledEntries === 'function') {
                ledgerSettled = dl.getSettledEntries();
            } else if ('settled' in dl && Array.isArray(dl.settled)) {
                ledgerSettled = dl.settled;
            }
        }
    }
    return {
        todayLedgerActive: todayLedgerActive ?? [],
        ledgerSettled: ledgerSettled ?? [],
    };
}

const fallbackDisplaySecret = randomBytes(32);

/**
 * Build incremental tab HTML fragments (shared by initial document build,
 * VS Code `updateTabs` messages, and App Sidecar `/api/snapshot`).
 */
export function buildMonitorTabsPayload(params: MonitorDocumentBuildParams): MonitorTabsPayload {
    let extras = resolveExtras(params);
    let display = currentDisplayMetadata(extras);
    if (!display) {
        // Headless fixtures, legacy callers and mismatched snapshots never get
        // a local label grant. Rebuild aliases without retaining any old labels.
        const current = params.currentUsage ?? params.data;
        display = buildDisplayMetadata({
            scope: { host: 'standalone' }, secret: fallbackDisplaySecret,
        }, {
            trajectories: params.allTrajectories ?? [],
            fallbacks: [current ? [current] : [], params.allTrajectoryUsages ?? [], Object.values(params.gmConversations ?? {}),
                params.gmFullSummary?.conversations ?? [], params.gmSummary?.conversations ?? [], extras.conversationOptions ?? []],
            active: [], settled: [],
        });
        params = withDisplayMetadata({ ...params, conversationOptions: extras.conversationOptions }, display);
        extras = resolveExtras(params);
        display = currentDisplayMetadata(extras) ?? display;
    }
    const privacyMasked = extras.privacyMasked !== false;
    const rawExternalProviders = redactExternalProvidersForPrivacy(
        extras.externalProviders ?? params.externalProviders ?? null,
        privacyMasked,
    ) ?? null;
    const providerFilter: DashboardProviderFilter = normalizeDashboardProviderFilter(
        extras.providerFilter ?? extras.appSettings?.dashboardProviderFilter ?? params.settings?.dashboardProviderFilter,
    );
    const isExternalOnlyFilter = providerFilter === 'claude-code' || providerFilter === 'codex';
    const externalProviders: MultiProviderSnapshot | null = !rawExternalProviders || providerFilter === 'antigravity'
        ? null
        : providerFilter === 'all'
            ? rawExternalProviders
            : {
                claudeCode: providerFilter === 'claude-code'
                    ? rawExternalProviders.claudeCode
                    : { ...rawExternalProviders.claudeCode, available: false, enabled: false, activeSession: null, conversations: [], quota: null },
                codex: providerFilter === 'codex'
                    ? rawExternalProviders.codex
                    : { ...rawExternalProviders.codex, available: false, enabled: false, activeSession: null, conversations: [], quota: null },
                combinedConversations: providerFilter === 'claude-code'
                    ? rawExternalProviders.claudeCode.conversations
                    : rawExternalProviders.codex.conversations,
                workspaceBySessionId: providerFilter === 'claude-code'
                    ? rawExternalProviders.claudeCode.workspaceBySessionId
                    : rawExternalProviders.codex.workspaceBySessionId,
                combinedSummary: rawExternalProviders.combinedSummary,
                extraQuotaGroups: rawExternalProviders.extraQuotaGroups.filter(g => g.key === `provider:${providerFilter}`),
                contextUsagesByProvider: providerFilter === 'claude-code' && rawExternalProviders.contextUsagesByProvider['claude-code']
                    ? { 'claude-code': rawExternalProviders.contextUsagesByProvider['claude-code'] }
                    : (providerFilter === 'codex' && rawExternalProviders.contextUsagesByProvider.codex
                        ? { codex: rawExternalProviders.contextUsagesByProvider.codex }
                        : {}),
            };
    const rawUsage = params.currentUsage !== undefined ? params.currentUsage : (params.data ?? null);
    const nativeUsage = isExternalOnlyFilter
        ? null
        : (extras.observation && extras.observation.subjectCascadeId !== rawUsage?.cascadeId ? null : rawUsage);
    const fallbackExternalSession = !nativeUsage && externalProviders
        ? (externalProviders.claudeCode.activeSession ?? externalProviders.codex.activeSession ?? null)
        : null;
    const usage = nativeUsage ?? (fallbackExternalSession ? toProviderContextUsage(fallbackExternalSession) : null);
    // Overview, Context and the HUD must all discard the previous subject's checkpoints.
    const scopedContextBreakdown = nativeUsage
        ? (extras.observation && extras.observation.isZeroStepFresh ? null : extras.contextBreakdown)
        : (fallbackExternalSession?.breakdown ?? (isExternalOnlyFilter ? null : (extras.contextBreakdown ?? null)));
    const monitorStatus = normalizeMonitorStatus(params.monitorStatus ?? params.backendStatus, usage);
    const allUsages = isExternalOnlyFilter
        ? (usage ? [usage] : [])
        : (params.allTrajectoryUsages ?? (usage ? [usage] : []));
    const allTrajectories = isExternalOnlyFilter ? [] : (params.allTrajectories ?? []);
    const rawUser = isExternalOnlyFilter
        ? null
        : (params.userInfo !== undefined ? params.userInfo : (params.userStatus?.userInfo ?? null));
    const userInfo = rawUser && privacyMasked ? { ...rawUser,
        defaultModelLabel: maskAccountText(rawUser.defaultModelLabel || ''),
        userTierDescription: maskAccountText(rawUser.userTierDescription || ''),
        modelSortOrder: rawUser.modelSortOrder?.map(maskAccountText),
    } : rawUser;
    const configs = isExternalOnlyFilter ? [] : (params.modelConfigs ?? params.userStatus?.configs ?? []);
    const modelConfigs = privacyMasked ? maskModelConfigOutput(configs) : configs;
    const workspaceUri = params.workspaceUri ?? '';
    const accountSnapshots = params.accountSnapshots ?? [];
    const billingDays = params.billingDays ?? {};
    const quotaSummary = isExternalOnlyFilter
        ? undefined
        : (privacyMasked ? sanitizeQuotaSummaryForPrivacy(params.quotaSummary, maskAccountText) : params.quotaSummary);
    const activeAccountHandle = extras.accountHandle
        || accountSnapshots.find(s => s.isActive)?.accountHandle
        || params.activeAccountKey
        || '';
    const activeBillingDay = billingDays[activeAccountHandle]
        ?? billingDays[userInfo?.email ?? params.activeAccountKey ?? '']
        ?? 0;
    const resolvedActiveCascadeId = nativeUsage
        ? (extras.observation ? extras.observation.subjectCascadeId ?? undefined : extras.activeConversationId ?? usage?.cascadeId ?? undefined)
        : (fallbackExternalSession?.sessionId ?? (isExternalOnlyFilter ? undefined : extras.activeConversationId) ?? undefined);
    const { todayLedgerActive: rawTodayLedgerActive, ledgerSettled: rawLedgerSettled } = resolveDailyLedgerBuckets(params);
    const todayLedgerActive = isExternalOnlyFilter ? [] : rawTodayLedgerActive;
    const ledgerSettled = isExternalOnlyFilter ? [] : rawLedgerSettled;
    const externalConvs = externalProviders?.combinedConversations ?? [];
    const gmSummary = isExternalOnlyFilter
        ? (externalConvs.length > 0 ? buildSummaryFromConversations([...externalConvs], new Date(params.now ?? Date.now()).toISOString()) : null)
        : mergeGMSummariesWithProviders(params.gmSummary ?? null, externalConvs);
    const gmFullSummary = isExternalOnlyFilter
        ? gmSummary
        : mergeGMSummariesWithProviders(params.gmFullSummary ?? params.gmSummary ?? null, externalConvs);
    const gmConversations: Record<string, GMConversationData> = isExternalOnlyFilter
        ? {}
        : { ...(params.gmConversations ?? {}) };
    for (const extConv of externalConvs) {
        if (!gmConversations[extConv.cascadeId]) {
            gmConversations[extConv.cascadeId] = extConv;
        }
    }
    const baseDisplay = display;
    // Ensure displayIdentities includes external provider sessions so Requests & Sessions render them cleanly
    if (externalConvs.length > 0) {
        const extIdentities = new Map(display.displayIdentities);
        let addedAny = false;
        for (const extConv of externalConvs) {
            if (!extIdentities.has(extConv.cascadeId)) {
                addedAny = true;
                const maskExternalNames = display.displayPolicy !== 'local';
                const label = maskExternalNames ? `Session ${extIdentities.size + 1}` : (extConv.title || extConv.cascadeId);
                const wsPath = externalProviders?.workspaceBySessionId?.[extConv.cascadeId] || '';
                const wsLeaf = wsPath ? wsPath.replace(/\\/g, '/').split('/').filter(Boolean).pop() || 'Workspace' : 'Local';
                extIdentities.set(extConv.cascadeId, {
                    sessionHandle: extConv.cascadeId,
                    sessionLabel: label,
                    workspaceHandle: wsPath || '__local__',
                    workspaceLabel: maskExternalNames ? 'Workspace' : wsLeaf,
                    workspaceAttributed: Boolean(wsPath),
                });
            }
        }
        if (addedAny) {
            display = { ...display, displayIdentities: extIdentities };
        }
    }
    const { store: pricingStore, customPricing } = resolvePricingStore(params);
    const dailyStore = extras.calendarOptions?.archiveState ? undefined : resolveDailyStore(params);
    const now = params.now ?? Date.now();
    const nowDate = new Date(now);
    const calYear = params.calendarYear ?? nowDate.getFullYear();
    const calMonth = params.calendarMonth ?? (nowDate.getMonth() + 1);
    const eoc = buildEocSentinel();

    const orchestratorPricingMode: OrchestratorPricingMode | undefined = extras.orchestratorPricingMode
        ?? extras.appSettings?.orchestratorPricingMode
        ?? params.settings?.orchestratorPricingMode
        ?? pricingStore?.getOrchestratorPricingMode?.();
    const displayCurrency = resolveDisplayCurrencyFromSettings(params.settings, extras.appSettings);
    const subscriptionConfig = resolveSubscriptionFromSettings(params.settings, extras.appSettings, displayCurrency);
    const quotaNotificationThreshold = extras.appSettings?.quotaNotificationThreshold
        ?? params.settings?.quotaNotificationThreshold;
    const resolvedUpdateStatus = resolveUpdateStatusView(
        extras.updateStatus,
        extras.appSettings?.lastUpdateCheck,
        extras.version,
    );

    const swarmOverview = extras.swarmOverview ?? deriveSwarmOverviewFromTopology(
        extras.swarmTopology, resolvedActiveCascadeId, extras.inspectedMemberId, extras.lockedRootId, extras.swarmGroupCost,
    );
    const activeAccountKey = userInfo?.email || accountSnapshots.find(s => s.isActive)?.email || extras.accountHandle || 'default';
    const rawQuotaCapSummary: QuotaCapUiSummary | null = extras.quotaCapSummary !== undefined
        ? extras.quotaCapSummary
        : (extras.quotaCapEstimator !== undefined && extras.quotaCapEstimator !== null
            ? buildQuotaCapUiSummary(extras.quotaCapEstimator, {
                account: activeAccountKey,
                configs,
                quotaSummary,
                displayCurrency,
                quotaWindowMode: extras.quotaWindowMode,
                quotaDirectionMode: extras.quotaDirectionMode,
                privacyMask: privacyMasked,
                isCustomModelActive: extras.isCustomModelActive,
                showQuotaValue: extras.showQuotaValue,
                viewportWidthPx: extras.viewportWidthPx,
                agyUsageCliStatus: extras.agyUsageCliStatus,
            })
            : null);
    const resolvedQuotaCapSummary = rawQuotaCapSummary && privacyMasked ? maskQuotaCapOutput(rawQuotaCapSummary) : rawQuotaCapSummary;
    const appSettingsRec = (extras.appSettings ?? {}) as Record<string, unknown>;
    const settingsRec = (params.settings ?? {}) as Record<string, unknown>;
    const copyRegister = extras.copyRegister ?? getCopyRegister();
    const a11yPatternOverlay = extras.appSettings?.a11yPatternOverlay === true;
    const contextWarnPct = typeof (appSettingsRec.contextWarnPct ?? settingsRec.contextWarnPct) === 'number'
        ? Number(appSettingsRec.contextWarnPct ?? settingsRec.contextWarnPct)
        : 65;
    const contextCriticalPct = typeof (appSettingsRec.contextCriticalPct ?? settingsRec.contextCriticalPct) === 'number'
        ? Number(appSettingsRec.contextCriticalPct ?? settingsRec.contextCriticalPct)
        : 85;

    const modelFor = requestModelLookup(customPricing, orchestratorPricingMode);
    const liveRows = buildRequestLedgerRowsFromTelemetry({
        gmSummary: gmFullSummary ?? gmSummary,
        gmConversations,
        display, modelFor,
        surface: extras.surface ?? 'ide',
        privacyMasked,
        nowMs: now,
    });
    const historyNotice = isExternalOnlyFilter ? undefined : requestHistoryNotice(params.historyState, liveRows.length);
    const island = {
        rows: liveRows,
        history: historyNotice || isExternalOnlyFilter ? undefined : encodeRequestHistory(baseDisplay, liveRows, now, modelFor),
        historyState: isExternalOnlyFilter ? undefined : params.historyState,
        currency: displayCurrency,
    };
    const requestRows = decodeRequestRows(island);
    const isEmptySessionState = !usage && allTrajectories.length === 0 && requestRows.length === 0;
    const requestsDataIsland = `<template id="acmRequestsRowsJson" data-requests-island="true" hidden>${safeJsonForDataScript(island)}</template>`;
    const hasContextProseItems = [
        ...(gmSummary?.conversations ?? []),
        ...Object.values(gmConversations),
    ].some((conv) =>
        (conv?.checkpointSummaries?.length ?? 0) > 0
        || (conv?.systemContextItems?.length ?? 0) > 0
        || (conv?.calls ?? []).some(
            (call) => (call.checkpointSummaries?.length ?? 0) > 0 || (call.systemContextItems?.length ?? 0) > 0,
        ),
    );
    const maskedProseSentinelHtml = privacyMasked && hasContextProseItems
        ? '<span class="sr-only" data-masked-context-items="true">[Redacted]</span>'
        : '';
    const requestsHtml = buildRequestsTabContent(requestRows, {
        historyNotice,
        viewportWidthPx: extras.viewportWidthPx,
        currency: displayCurrency,
        privacyMasked,
        copyRegister,
        usePatterns: a11yPatternOverlay,
        emptySessionState: isEmptySessionState,
        filter: { nowMs: now },
    }) + maskedProseSentinelHtml + requestsDataIsland;

    const activeConvCalls = resolvedActiveCascadeId && !extras.observation?.isZeroStepFresh
        ? (gmConversations[resolvedActiveCascadeId]?.calls
            ?? gmSummary?.conversations?.find(c => c.cascadeId === resolvedActiveCascadeId)?.calls
            ?? [])
        : [];
    // All three surfaces use the same account-scoped summary and pricing for this render.
    const activeOverviewTelemetry = extras.observation && (!extras.observation.subjectCascadeId || extras.observation.isZeroStepFresh)
        ? null
        : extractOverviewTelemetry(gmSummary, resolvedActiveCascadeId, customPricing, orchestratorPricingMode);

    const overviewHtml = buildOverviewTabContent(
        usage,
        modelConfigs,
        userInfo,
        activeBillingDay,
        monitorStatus,
        now,
        {
            requests: requestRows, historyNotice, copyRegister, a11yPatternOverlay, activeOverviewTelemetry,
            diagnosticsHandle: usage ? display.displayIdentities.get(usage.cascadeId)?.sessionHandle : undefined,
            gmSummary,
            gmConversations,
            customPricing,
            activeCascadeId: resolvedActiveCascadeId,
            readableMemberIds: new Set(allTrajectories.map(tr => tr.cascadeId)),
            orchestratorSettings: params.orchestratorSettings,
            orchestratorPricingMode,
            quotaSummary,
            todayCostUsd: isExternalOnlyFilter
                ? ((providerFilter === 'claude-code'
                    ? externalProviders?.claudeCode.todayTotals.estimatedCostUsd
                    : externalProviders?.codex.todayTotals.estimatedCostUsd) ?? 0)
                : params.todayCostUsd,
            sessionCostUsd: isExternalOnlyFilter
                ? undefined
                : params.sessionCostUsd,
            contextBreakdown: scopedContextBreakdown,
            quotaRunways: isExternalOnlyFilter ? undefined : extras.quotaRunways,
            isCustomModelActive: isExternalOnlyFilter ? false : extras.isCustomModelActive,
            staleState: extras.staleState,
            surface: extras.surface,
            displayCurrency,
            quotaNotificationThreshold,
            lowQuotaWarning: isExternalOnlyFilter ? undefined : extras.lowQuotaWarning,
            quotaAlerts: extras.quotaAlerts ?? null,
            turnCacheInfo: isExternalOnlyFilter ? undefined : extras.turnCacheInfo,
            watermarks: isExternalOnlyFilter ? undefined : extras.watermarks,
            speedSample: isExternalOnlyFilter ? undefined : extras.speedSample,
            orchestratorSplit: isExternalOnlyFilter ? undefined : extras.orchestratorSplit,
            observation: isExternalOnlyFilter ? undefined : extras.observation,
            inspectedMemberId: isExternalOnlyFilter ? undefined : extras.inspectedMemberId,
            lockToMainAgent: extras.lockToMainAgent,
            inspectedMemberLabel: isExternalOnlyFilter ? undefined : extras.inspectedMemberLabel,
            lockedRootId: isExternalOnlyFilter ? undefined : extras.lockedRootId,
            lockPendingUnavailable: isExternalOnlyFilter ? undefined : extras.lockPendingUnavailable,
            retargetOfferId: isExternalOnlyFilter ? undefined : extras.retargetOfferId,
            retargetOfferTitle: isExternalOnlyFilter ? undefined : extras.retargetOfferTitle,
            swarmOverview: isExternalOnlyFilter ? undefined : swarmOverview,
            swarmTopology: isExternalOnlyFilter ? undefined : extras.swarmTopology,
            swarmGroupCost: isExternalOnlyFilter ? undefined : extras.swarmGroupCost,
            handoffPreview: extras.handoffPreview,
            recoveryBrief: extras.recoveryBrief,
            cacheTtl: extras.cacheTtl,
            contextPctBasis: extras.contextPctBasis,
            speedMetricMode: extras.speedMetricMode,
            quotaWindowMode: extras.quotaWindowMode,
            quotaDirectionMode: extras.quotaDirectionMode,
            appOnboardingDismissed: Boolean(
                extras.appSettings?.appOnboardingDismissed
                ?? params.settings?.appOnboardingDismissed,
            ),
            cdpStatus: extras.cdpStatus,
            appTopBarEnabled: extras.appSettings?.appTopBarEnabled ?? params.settings?.appTopBarEnabled,
            appComposerRingEnabled: extras.appSettings?.appComposerRingEnabled ?? params.settings?.appComposerRingEnabled,
            quotaCapSummary: resolvedQuotaCapSummary,
            agyUsageCliStatus: extras.agyUsageCliStatus,
            viewportWidthPx: extras.viewportWidthPx,
            privacyMasked,
            account: activeAccountKey,
            showQuotaValue: extras.showQuotaValue,
            externalProviders,
            externalProvidersLoading: extras.externalProvidersLoading,
            providerCacheSizes: extras.providerCacheSizes ?? params.providerCacheSizes ?? null,
            antigravityPoolContexts: extras.antigravityPoolContexts ?? params.antigravityPoolContexts ?? null,
            agentActivityState: extras.agentActivityState ?? params.agentActivityState ?? null,
            claudeBridgeStatus: extras.claudeBridgeStatus ?? null,
        },
    );
    const contextReading = usage ? getContextReading(usage) : null;
    const contextBasis: 'compaction' | 'native' = extras.contextPctBasis === 'native' ? 'native' : 'compaction';
    const contextOptions = {
        requests: liveRows,
        activeIdentity: resolvedActiveCascadeId ? display.displayIdentities.get(resolvedActiveCascadeId) : undefined,
        observation: extras.observation,
        displayPolicy: display.displayPolicy,
        usedTokens: extras.observation
            ? (extras.observation.isIncomplete ? null : extras.observation.usedTokens)
            : (contextReading?.used ?? scopedContextBreakdown?.usedTokens ?? null),
        compactionLimitTokens: extras.observation?.compactionLimit ?? contextReading?.limit ?? scopedContextBreakdown?.effectiveBudgetTokens ?? null,
        nativeLimitTokens: extras.observation?.nativeLimit ?? scopedContextBreakdown?.nativeLimitTokens ?? null,
        basis: contextBasis,
        legacyBreakdown: scopedContextBreakdown ?? null,
        modelId: usage?.model ?? null,
        modelLabel: usage?.modelDisplayName ?? null,
        sessionCallCount: activeConvCalls.length,
        cacheHitPct: activeOverviewTelemetry?.primary?.tokenCacheHitRate != null
            ? activeOverviewTelemetry.primary.tokenCacheHitRate * 100
            : null,
        errorOrRetryCount: activeConvCalls.filter(c => c.hasError || (c.retries ?? 0) > 0).length,
        displayCurrency,
        a11yPatternOverlay,
        privacyMasked,
        copyRegister,
    };
    const contextHtml = buildContextTabContent(contextOptions);

    const chatOptions = {
        historyNotice,
        swarmTopology: isExternalOnlyFilter ? undefined : extras.swarmTopology,
        swarmOverview: isExternalOnlyFilter ? undefined : swarmOverview,
        inspectedMemberId: isExternalOnlyFilter ? undefined : extras.inspectedMemberId,
        lockedRootId: isExternalOnlyFilter ? undefined : extras.lockedRootId,
        displayCurrency, privacyMasked, copyRegister, a11yPatternOverlay,
        requests: requestRows,
        displayIdentities: extras.displayIdentities,
        activeCascadeId: resolvedActiveCascadeId ?? undefined,
    };
    const planAppSettings = extras.appSettings as Record<string, unknown> | undefined;
    const planLowQuotaThresholdPct = typeof quotaNotificationThreshold === 'number' && quotaNotificationThreshold > 0
        ? Math.max(10, Math.min(50, quotaNotificationThreshold))
        : LOW_QUOTA_HANDOFF_THRESHOLD_PCT;
    const planDefaultRoles: PlanDefaultRoles = {
        planner: (planAppSettings?.planDefaultPlanner === 'claude-code' || planAppSettings?.planDefaultPlanner === 'antigravity' || planAppSettings?.planDefaultPlanner === 'codex')
            ? planAppSettings.planDefaultPlanner
            : 'claude-code',
        implementer: (planAppSettings?.planDefaultImplementer === 'claude-code' || planAppSettings?.planDefaultImplementer === 'antigravity' || planAppSettings?.planDefaultImplementer === 'codex')
            ? planAppSettings.planDefaultImplementer
            : 'antigravity',
        reviewer: (planAppSettings?.planDefaultReviewer === 'claude-code' || planAppSettings?.planDefaultReviewer === 'antigravity' || planAppSettings?.planDefaultReviewer === 'codex')
            ? planAppSettings.planDefaultReviewer
            : 'codex',
    };
    const planAvailSummary = detectAvailableProviders({
        externalProviders,
        cliStatuses: extras.planCliStatuses ?? null,
        enableClaudeCode: planAppSettings?.enableClaudeCode !== false,
        enableCodex: planAppSettings?.enableCodex !== false,
    });
    const planStandings = collectProviderQuotaStandings({
        externalProviders,
        quotaSummary,
        modelConfigs,
        cliStatuses: extras.planCliStatuses ?? null,
        enableClaudeCode: planAppSettings?.enableClaudeCode !== false,
        enableCodex: planAppSettings?.enableCodex !== false,
        lowQuotaThresholdPct: planLowQuotaThresholdPct,
    });
    const planGuideDismissed = Boolean(extras.planGuideDismissed ?? planAppSettings?.planGuideDismissed);
    const chatOptionsWithPlans = {
        ...chatOptions,
        roadmapPlans: extras.roadmapPlans ?? null,
        planStandings,
        planRecommendations: {
            planner: recommendProviderByQuota('planner', planStandings),
            implementer: recommendProviderByQuota('implementer', planStandings),
            reviewer: recommendProviderByQuota('reviewer', planStandings),
        },
        planDefaultRoles,
        planAvailableProviders: planAvailSummary.available,
        planLowQuotaThresholdPct,
        planGuideDismissed,
        planCliStatuses: extras.planCliStatuses ?? null,
        planRunStates: extras.planRunStates ?? null,
        planCliRunnerEnabled: Boolean(extras.planCliRunnerEnabled),
        plansPrivacyMasked: privacyMasked && display.displayPolicy !== 'local',
    };
    const chatsHtml = buildSessionsDashboardContent(
        allTrajectories, usage, gmSummary, gmConversations, workspaceUri, undefined, chatOptionsWithPlans,
    );

    const externalCalendarRecords = buildExternalProviderDailyRecords(
        externalProviders,
        providerFilter,
        customPricing,
        orchestratorPricingMode,
    );
    const agyMonthCosts = isExternalOnlyFilter
        ? undefined
        : (pricingStore && dailyStore?.getMonthCostBreakdown(nowDate.getFullYear(), nowDate.getMonth() + 1));
    const monthCosts = pricingStore
        ? mergeMonthCostBreakdowns(agyMonthCosts, externalCalendarRecords, nowDate.getFullYear(), nowDate.getMonth() + 1)
        : undefined;
    const pricingHtml = pricingStore
        ? buildPricingTabContent(
            gmFullSummary,
            pricingStore,
            monthCosts,
            isExternalOnlyFilter ? [] : ledgerSettled,
            isExternalOnlyFilter ? [] : todayLedgerActive,
            [usage, ...allUsages].some(item => (item?.imageGenStepCount || 0) > 0),
            {
                privacyMasked,
                orchestratorSettings: params.orchestratorSettings,
                ledgerDateKey: params.ledgerDateKey,
                now,
                copyRegister,
                orchestratorPricingMode,
                currency: displayCurrency,
            },
        )
        : `<p class="empty-msg">${'Initializing...'}</p>`;

    const modelsHtml = buildModelsTabContent(userInfo, modelConfigs, {
        copyRegister,
        a11yPatternOverlay,
        nowMs: now,
        orchestratorSettings: params.orchestratorSettings,
        quotaSummary,
        customPricing,
        orchestratorPricingMode,
        quotaRunways: extras.quotaRunways,
        weeklyRunways: extras.weeklyRunways ?? extras.weeklyQuotaRunways,
        quotaWindowMode: extras.quotaWindowMode,
        quotaDirectionMode: extras.quotaDirectionMode,
        isCustomModelActive: extras.isCustomModelActive,
        staleState: extras.staleState,
        quotaCapSummary: resolvedQuotaCapSummary,
        agyUsageCliStatus: extras.agyUsageCliStatus,
        displayCurrency,
        privacyMasked,
        account: activeAccountKey,
        viewportWidthPx: extras.viewportWidthPx,
        externalProviders,
        externalProvidersLoading: extras.externalProvidersLoading,
        providerFilter,
        claudeBridgeStatus: extras.claudeBridgeStatus ?? null,
        surface: extras.surface === 'app-sidecar' ? 'app-sidecar' : 'ide',
    });

    const hasLiveLedgerData = todayLedgerActive.length > 0 || ledgerSettled.length > 0;
    const derivedSwarmGroups: SwarmGroupAttributionSpec[] | undefined = extras.swarmTopology && extras.swarmTopology.groupsByRootId.size > 0
        ? [...extras.swarmTopology.groupsByRootId.values()].map(g => ({
            rootId: g.rootId,
            memberIds: [...g.memberIds],
        }))
        : undefined;
    const activeSourceFilter = extras.calendarOptions?.sourceFilter ?? 'all';
    const liveSurface: 'app' | 'ide' = extras.surface === 'app-sidecar' ? 'app' : 'ide';
    const liveMatchesSourceFilter = activeSourceFilter === 'all' || activeSourceFilter === liveSurface;
    const derivedSwarmGroupCosts: Record<string, SwarmGroupCostSummary> | undefined = extras.swarmGroupCost && liveMatchesSourceFilter
        ? { [extras.swarmGroupCost.rootId]: extras.swarmGroupCost }
        : undefined;
    const defaultCalendarOptions: CalendarRenderOptions = {
        copyRegister,
        a11yPatternOverlay,
        ...(!isExternalOnlyFilter && hasLiveLedgerData
            ? {
                liveLedger: {
                    active: todayLedgerActive,
                    settled: ledgerSettled,
                    customPricing,
                    defaultSurface: extras.surface === 'app-sidecar' ? 'app' : 'ide',
                },
            }
            : {}),
        ...(externalCalendarRecords.length > 0 ? { externalRecords: externalCalendarRecords } : {}),
        currency: displayCurrency as CalendarRenderOptions['currency'],
        subscription: subscriptionConfig as CalendarRenderOptions['subscription'],
        customPricing,
        privacyMasked,
        swarmTopology: privacyMasked ? undefined : extras.swarmTopology ?? undefined,
        ...(derivedSwarmGroups ? { swarmGroups: derivedSwarmGroups } : {}),
        ...(derivedSwarmGroupCosts ? { swarmGroupCosts: derivedSwarmGroupCosts } : {}),
        ...(resolvedQuotaCapSummary ? { quotaCapSummary: resolvedQuotaCapSummary } : {}),
        now,
    };
    const mergedCalendarOptions = {
        ...defaultCalendarOptions, ...extras.calendarOptions,
        ...(isExternalOnlyFilter ? { sourceFilter: 'all' as const } : {}),
        privacyMasked: privacyMasked || extras.calendarOptions?.privacyMasked === true,
        workspaceDisplayIdentities: display.workspaceDisplayIdentities,
    };

    const calendarHtml = buildCalendarDashboardContent(isExternalOnlyFilter ? undefined : dailyStore, calYear, calMonth, mergedCalendarOptions);
    const profileHtml = buildProfileContent(userInfo, activeBillingDay, {
        privacyMasked,
        accountHandle: activeAccountHandle || undefined,
    });
    const aboutHtml = buildAboutTabContent(extras.version, {
        surface: extras.surface ?? 'ide',
        copyRegister,
        updateStatus: resolvedUpdateStatus,
        now,
    });

    const surfaceNativeHudSetting = extras.surface === 'app-sidecar'
        ? extras.appSettings?.appShowNativeHudBar ?? params.settings?.appShowNativeHudBar
        : extras.appSettings?.ideShowNativeHudBar ?? params.settings?.ideShowNativeHudBar;
    const showNativeHudBar = surfaceNativeHudSetting
        ?? extras.appSettings?.showNativeHudBar
        ?? params.settings?.showNativeHudBar
        ?? (extras.surface === 'app-sidecar');
    const nativeHudHtml = showNativeHudBar
        ? buildNativeHudHtml({
            activeOverviewTelemetry,
            speedMetricMode: extras.speedMetricMode,
            quotaWindowMode: extras.quotaWindowMode,
            quotaDirectionMode: extras.quotaDirectionMode,
            usage,
            modelConfigs,
            quotaSummary,
            gmSummary,
            gmConversations,
            customPricing,
            sessionCostUsd: params.sessionCostUsd,
            todayCostUsd: params.todayCostUsd,
            displayCurrency,
            contextBreakdown: scopedContextBreakdown,
            isCustomModelActive: extras.isCustomModelActive,
            activeCascadeId: resolvedActiveCascadeId,
            speedSample: extras.speedSample,
            watermarks: extras.watermarks,
            turnCacheInfo: extras.turnCacheInfo,
            orchestratorSettings: params.orchestratorSettings,
            orchestratorPricingMode,
            observation: extras.observation,
            now,
            quotaCapSummary: resolvedQuotaCapSummary,
            showQuotaValue: extras.showQuotaValue,
            viewportWidthPx: extras.viewportWidthPx,
            privacyMasked,
            account: activeAccountKey,
            copyRegister,
            contextWarnPct,
            contextCriticalPct,
            swarmOverview,
            swarmTopology: extras.swarmTopology,
        })
        : '';

    const accountPanelOpts = {
        privacyMasked,
        quotaCapSummary: rawQuotaCapSummary,
        quotaCapEstimator: extras.quotaCapEstimator,
        displayCurrency,
        quotaWindowMode: extras.quotaWindowMode,
        quotaDirectionMode: extras.quotaDirectionMode,
    };

    const combinedAccountSnapshots = [
        ...accountSnapshots,
        ...buildExternalProviderAccountSnapshots(rawExternalProviders, now),
    ];
    const accountReadyCount = combinedAccountSnapshots.length > 0
        ? countAccountReadyAccounts(combinedAccountSnapshots, now)
        : 0;

    const tabs: MonitorTabsPayload = {
        overview: overviewHtml + eoc,
        requests: requestsHtml,
        gm: requestsHtml,
        gmdata: requestsHtml,
        sessions: chatsHtml,
        chats: chatsHtml,
        context: contextHtml,
        usage: calendarHtml,
        pricing: pricingHtml,
        quotas: modelsHtml,
        models: modelsHtml,
        calendar: calendarHtml,
        profile: profileHtml,
        about: aboutHtml + eoc,
        accountPopover: combinedAccountSnapshots.length > 0 ? buildAccountStatusPanel(combinedAccountSnapshots, billingDays, accountPanelOpts) : '',
        accountPopoverHasReady: accountReadyCount > 0,
        accountPopoverReadyCount: String(accountReadyCount),
        mastheadControls: buildMonitorMastheadControlsHtml({ ...extras, providerFilter }),
        nativeHud: nativeHudHtml,
    };
    // Keep legacy property reads, but serialize each large HTML fragment only once per poll.
    for (const key of ['gm', 'gmdata', 'chats', 'usage', 'quotas', 'accountPopoverReadyCount']) {
        Object.defineProperty(tabs, key, { enumerable: false });
    }
    return tabs;
}

/**
 * Assemble the full HTML5 document shell from prebuilt tab panes and settings markup.
 */
export function buildMonitorShellHtml(params: MonitorShellParams): string {
    const {
        tabs,
        settingsHtml,
        extras,
        paused,
        initialTab,
        panelHintPrefs,
        zoomLevel,
        accountSnapshots,
        billingDays,
        lastUpdatedTime,
    } = params;
    const surface: MonitorSurface = extras.surface ?? 'ide';
    const privacyMasked = extras.privacyMasked !== false;
    const currentLang = getLanguage();
    const eoc = buildEocSentinel();
    const imagesAttr = extras.imagesBaseUri ? ` data-images-base-uri="${esc(extras.imagesBaseUri)}"` : '';
    const nativeHudHtml = typeof tabs.nativeHud === 'string' ? tabs.nativeHud : '';
    const hudAutoHideOnOverview = extras.nativeHudAutoHideOnOverview !== undefined
        ? Boolean(extras.nativeHudAutoHideOnOverview)
        : (extras.appSettings?.nativeHudAutoHideOnOverview !== undefined
            ? Boolean(extras.appSettings.nativeHudAutoHideOnOverview)
            : true);
    const rawShowPanelHoverTooltips = extras.showPanelHoverTooltips ?? extras.appSettings?.showPanelHoverTooltips;
    const showPanelHoverTooltips = rawShowPanelHoverTooltips !== false;

    const { themeMode, autoThemePair, a11yPatternOverlay, copyRegister } = panelAppearanceSettings({
        ...extras.appSettings,
        copyRegister: extras.copyRegister ?? extras.appSettings?.copyRegister ?? getCopyRegister(),
    });
    const effectiveTheme: EffectiveThemeId = resolveEffectiveThemeId({
        themeMode,
        autoThemePair,
        prefersDark: true,
    });

    const resolvedInitial = resolveTabAlias(initialTab);
    const activeView: CanonicalViewId = resolvedInitial?.tab ?? 'overview';
    const initialAnchor = resolvedInitial?.anchor ?? '';
    const initialTabAttr = resolvedInitial ? ` data-initial-tab="${esc(resolvedInitial.tab)}"` : '';
    const initialAnchorAttr = initialAnchor ? ` data-initial-anchor="${esc(initialAnchor)}"` : '';

    const hints: Record<CanonicalMainTabId, string> = {
        overview: 'Current conversation, recent requests and quotas.',
        requests: 'Find slow, retried or failed requests.',
        sessions: 'Browse sessions and their requests by project.',
        context: 'See what takes up space and when it changed.',
        usage: 'Daily usage, estimated costs and pricing.',
        quotas: 'Check model groups, quota periods and resets.',
        settings: 'Theme, language, currency, overlays, Global Rules and updates.',
    };
    const aboutActive = activeView === 'about';
    const mainTabButtonsHtml = CANONICAL_TABS.map(({ id, glossaryKey, shortEn }, idx) => {
        const active = activeView === id;
        const tabIndex = active || (aboutActive && idx === 0) ? 0 : -1;
        const name = tReg(glossaryKey, undefined, copyRegister);
        const short = shortEn;
        const tip = docRichTipAttrs({ key: `nav:tab:${id}`, title: name, body: hints[id] });
        const alias = name.includes(short) ? '' : ` aria-label="${esc(name)} · ${esc(short)}"`;
        return `<button type="button" class="tab-btn${active ? ' active' : ''}" id="tabBtn-${id}" role="tab" data-tab="${id}" aria-selected="${active}" aria-controls="tab-${id}" tabindex="${tabIndex}"${active ? ' aria-current="page"' : ''}${alias}${tip}><span class="tab-icon icon" aria-hidden="true">${ICON[id]}</span><span class="tab-label tab-label-wide">${tRegHtml(glossaryKey, undefined, copyRegister)}</span><span class="tab-label-short" aria-hidden="true">${esc(short)}</span></button>`;
    }).join('');
    const plain = copyRegister === 'plain';
    const freezeLabel = plain ? 'Pause updates' : t('panel.freeze');
    const unfreezeLabel = plain ? 'Resume updates' : t('panel.unfreeze');
    const pauseHint = 'Pause automatic updates in this panel.';
    const pausedText = plain ? 'Paused' : 'FROZEN';
    const frozenHint = t('panel.frozenHint');
    const requestsSlotHtml = typeof tabs.requests === 'string'
        ? tabs.requests
        : (typeof tabs.gm === 'string' ? tabs.gm : tabs.gmdata);
    const activitySlotHtml = typeof tabs.activity === 'string' ? tabs.activity : '';
    const sessionsSlotHtml = typeof tabs.sessions === 'string' ? tabs.sessions : tabs.chats;
    const contextSlotHtml = typeof tabs.context === 'string' ? tabs.context : '';
    const calendarSlotHtml = typeof tabs.calendar === 'string'
        ? tabs.calendar
        : (typeof tabs.usage === 'string' ? tabs.usage : '');
    const modelsSlotHtml = typeof tabs.models === 'string'
        ? tabs.models
        : (typeof tabs.quotas === 'string' ? tabs.quotas : '');
    const rawCspNonce = typeof extras.cspNonce === 'string' ? extras.cspNonce.trim() : '';
    const safeCspNonce = /^[A-Za-z0-9+/=_-]{8,128}$/.test(rawCspNonce) ? rawCspNonce : '';
    const cspMetaHtml = safeCspNonce
        ? `\n<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https: data:; style-src 'unsafe-inline'; script-src 'nonce-${esc(safeCspNonce)}';">`
        : '';
    const scriptNonceAttr = safeCspNonce ? ` nonce="${esc(safeCspNonce)}"` : '';
    const tipCatalogJson = safeJsonForDataScript(DUAL_LAYER_TIPS);
    const palette = normalizePaletteView(extras.paletteView);

    return `<!DOCTYPE html>
<html lang="en" data-acm-theme="${effectiveTheme}" data-theme="${effectiveTheme}" data-theme-mode="${themeMode}" data-auto-theme-pair="${autoThemePair}" data-a11y-pattern="${a11yPatternOverlay ? 'true' : 'false'}" data-copy-register="${copyRegister}" data-hide-scrollbar="${panelHintPrefs.showScrollbar ? 'false' : 'true'}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">${cspMetaHtml}
<title>${esc('Anticlaudex')}</title>
<style>
${getStyles()}
${getOverviewStyles()}
${getAccountPopoverStyles()}
${getContextTabStyles()}
${getPricingTabStyles()}
${getCalendarTabStyles()}
${getOrchestratorAttributionStyles()}
${getAboutTabStyles()}
${getEditorialStyles()}
${getModelsTabStyles()}
${getSessionsStyles()}
${getPlansSectionStyles()}
${getRequestsTabStyles()}
${paletteEditorStyles()}
.native-hud-quota-fill svg { display:none; }
body[data-a11y-pattern="true"] .native-hud-quota-fill svg { display:block; }
</style>
<style id="acm-palette" data-view="${esc(JSON.stringify(palette))}">${paletteCss(palette)}</style>
${extras.extraHeadHtml || ''}
</head>
<body data-editorial="true" data-acm-surface="${surface}" data-acm-theme="${effectiveTheme}" data-theme="${effectiveTheme}" data-theme-mode="${themeMode}" data-auto-theme-pair="${autoThemePair}" data-a11y-pattern="${a11yPatternOverlay ? 'true' : 'false'}" data-copy-register="${copyRegister}" data-active-tab="${activeView}" data-hud-auto-hide-overview="${hudAutoHideOnOverview ? 'true' : 'false'}" data-hide-hover-tips="${showPanelHoverTooltips ? 'false' : 'true'}"${initialTabAttr}${initialAnchorAttr}${imagesAttr} data-display-policy="${extras.displayPolicy === 'local' ? 'local' : 'strict'}" data-display-local-available="${extras.displayLocalAvailable === true}" data-privacy-default="true" data-privacy-masked="${privacyMasked ? 'true' : 'false'}" data-zoom="${zoomLevel}" data-tab-hint-enabled="false" data-hide-scrollbar="${panelHintPrefs.showScrollbar ? 'false' : 'true'}" data-hide-eoc="${panelHintPrefs.showEndOfContent ? 'false' : 'true'}">
    ${buildSvgPatternDefsHtml()}
    <div class="panel-topbar">
        <header class="topbar-title">
            <div class="topbar-title-left">
                <h1>
                    ${ICON.brandLogo}
                    <span class="topbar-brand-text">${'Anticlaudex'}</span>
                </h1>
                <div class="acct-popover-anchor">
                    ${(() => {
                        const parsedReadyCount = Number(tabs.accountPopoverReadyCount);
                        const readyCount = Number.isFinite(parsedReadyCount) && tabs.accountPopoverReadyCount !== ''
                            ? parsedReadyCount
                            : (tabs.accountPopoverHasReady || hasAccountReadyPool(accountSnapshots) ? countAccountReadyAccounts(accountSnapshots) || 1 : 0);
                        const hasReady = readyCount > 0 || Boolean(tabs.accountPopoverHasReady);
                        const tipBody = hasReady
                            ? `${readyCount || 1} account(s) have a reset quota. Open to view account names, subscription tier, and pools.`
                            : 'View account status, subscription tiers, and quota resets.';
                        const dotHtml = hasReady
                            ? `<span class="acct-popover-dot${readyCount > 1 ? ' has-count' : ''}" aria-hidden="true">${readyCount > 1 ? readyCount : ''}</span>`
                            : '';
                        return `<button type="button" class="acct-popover-trigger${hasReady ? ' has-ready' : ''}" id="acctPopoverTrigger" aria-expanded="false" aria-controls="acctPopoverPanel"${docRichTipAttrs({
                            key: 'topbar:account',
                            title: 'Account Panel',
                            body: tipBody,
                        })}>
                        ${ICON.user}
                        <span>${'Account Panel'}</span>
                        ${dotHtml}
                    </button>`;
                    })()}
                </div>
            </div>
            <div class="header-actions">
                <button type="button" class="action-btn${paused ? ' paused' : ''}" id="pauseBtn"
                    aria-pressed="${paused}" aria-label="${esc(paused ? unfreezeLabel : freezeLabel)}"
                    data-label-pause="${esc(freezeLabel)}"
                    data-label-resume="${esc(unfreezeLabel)}"
                    data-label-paused="${esc(pausedText)}"
                    data-tip-body-pause="${esc(pauseHint)}"
                    data-tip-body-resume="${esc(frozenHint)}"
                    data-popover-key="topbar:pause"
                    data-tip-title="${esc(paused ? unfreezeLabel : freezeLabel)}"
                    data-tip-body="${esc(paused ? frozenHint : pauseHint)}">
                    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">${paused
            ? '<path fill="currentColor" d="M11.596 8.697l-6.363 3.692c-.54.313-1.233-.066-1.233-.697V4.308c0-.63.692-1.01 1.233-.696l6.363 3.692a.802.802 0 0 1 0 1.393"/>'
            : '<path fill="currentColor" d="M5.5 3.5A1.5 1.5 0 0 1 7 5v6a1.5 1.5 0 0 1-3 0V5a1.5 1.5 0 0 1 1.5-1.5m5 0A1.5 1.5 0 0 1 12 5v6a1.5 1.5 0 0 1-3 0V5a1.5 1.5 0 0 1 1.5-1.5"/>'
        }</svg>
                </button>
                <button type="button" class="action-btn" id="refreshBtn" aria-label="${esc('Refresh')}"
                    data-popover-key="topbar:refresh"
                    data-tip-title="${esc('Refresh Now')}"
                    data-tip-body="${esc('Check the latest readings.')}">
                    ${ICON.refresh}
                </button>
                <button type="button" class="action-btn topbar-util-btn${aboutActive ? ' active' : ''}" id="topbarAboutBtn"
                    data-utility-view="about" aria-pressed="${aboutActive ? 'true' : 'false'}" aria-controls="tab-about"
                    aria-label="${esc(t('nav.about'))}"
                    data-popover-key="topbar:about"
                    data-tip-title="${esc('About Anticlaudex')}"
                    data-tip-body="${esc('Version, supported features, privacy, and project links.')}">
                    ${ICON.about}
                </button>
                <span class="update-time">${paused ? `<span class="paused-indicator">${esc(pausedText)}</span>` : ''} ${esc(lastUpdatedTime)}</span>
            </div>
        </header>

        <div class="masthead-context-bar" id="mastheadContextBar">
            ${tabs.mastheadControls}
        </div>

        <div class="tab-bar-wrapper" id="primaryTabNav">
        <nav class="tab-bar is-v2-seven-tabs" id="tabBar" data-tab-count="7" role="tablist" aria-label="${esc('Monitor sections')}">
        <div class="tab-slider" aria-hidden="true"></div>
        ${mainTabButtonsHtml}
    </nav>
    </div>

    <div class="acct-popover-dropdown" id="acctPopoverPanel" hidden>
        <div class="acct-popover-body" id="acctPopoverBody">
            ${tabs.accountPopover || (accountSnapshots.length > 0 ? buildAccountStatusPanel(accountSnapshots, billingDays, {
                privacyMasked,
                quotaCapSummary: extras.quotaCapSummary,
                quotaCapEstimator: extras.quotaCapEstimator,
                quotaWindowMode: extras.quotaWindowMode,
                quotaDirectionMode: extras.quotaDirectionMode,
            }) : (extras.externalProvidersLoading
                ? skeletonCard(2, 'Loading account status…')
                : `<p class="empty-msg">${'No account data yet.'}</p>`))}
        </div>
    </div>
    </div>
    <div class="native-hud-host" id="nativeHudHost" data-hud-enabled="${nativeHudHtml ? 'true' : 'false'}"${nativeHudHtml ? '' : ' hidden'}>${nativeHudHtml}</div>
    <main id="monitor-content">
    <div class="tab-pane${activeView === 'overview' ? ' active' : ''}" id="tab-overview" role="tabpanel" aria-labelledby="tabBtn-overview">
        ${tabs.overview}
    </div>
    <div class="tab-pane${activeView === 'requests' ? ' active' : ''}" id="tab-requests" role="tabpanel" aria-labelledby="tabBtn-requests">
        <span id="tab-gm" data-legacy-pane-alias="requests" hidden></span>
        <div class="tab-slot" id="slot-requests" data-tab-slot="requests"><div id="slot-gm" data-tab-slot="gm">${requestsSlotHtml}</div></div>
        ${activitySlotHtml ? `<div class="tab-slot tab-slot-secondary" id="slot-activity-legacy" data-tab-slot="activity">${activitySlotHtml}</div>` : ''}
        ${eoc}
    </div>
    <div class="tab-pane${activeView === 'sessions' ? ' active' : ''}" id="tab-sessions" role="tabpanel" aria-labelledby="tabBtn-sessions">
        <div class="tab-slot" id="slot-sessions" data-tab-slot="sessions">${sessionsSlotHtml}</div>
        ${eoc}
    </div>
    <div class="tab-pane${activeView === 'context' ? ' active' : ''}" id="tab-context" role="tabpanel" aria-labelledby="tabBtn-context">
        <div class="tab-slot" id="slot-context" data-tab-slot="context">${contextSlotHtml}</div>
        ${eoc}
    </div>
    <div class="tab-pane${activeView === 'usage' ? ' active' : ''}" id="tab-usage" role="tabpanel" aria-labelledby="tabBtn-usage">
        <span id="tab-calendar" data-legacy-pane-alias="usage" hidden></span>
        <div class="tab-slot" id="slot-calendar" tabindex="-1" data-tab-slot="calendar">${calendarSlotHtml}</div>
        <div class="tab-slot tab-slot-secondary" id="slot-pricing" tabindex="-1" data-tab-slot="pricing">${tabs.pricing}</div>
        ${eoc}
    </div>
    <div class="tab-pane${activeView === 'quotas' ? ' active' : ''}" id="tab-quotas" role="tabpanel" aria-labelledby="tabBtn-quotas">
        <span id="tab-models" data-legacy-pane-alias="quotas" hidden></span>
        <div class="tab-slot" id="slot-models" data-tab-slot="models">${modelsSlotHtml}</div>
        <div class="tab-slot tab-slot-secondary" id="slot-profile" data-tab-slot="profile">${tabs.profile}</div>
        ${eoc}
    </div>
    <div class="tab-pane${activeView === 'settings' ? ' active' : ''}" id="tab-settings" role="tabpanel" aria-labelledby="tabBtn-settings">
        ${settingsHtml}
        ${eoc}
    </div>
    <div class="tab-pane${activeView === 'about' ? ' active' : ''}" id="tab-about" role="region" aria-label="${esc(t('nav.about'))}">
        ${tabs.about}
    </div>

    </main>
    <aside id="acmPersistentDrawerRoot" class="acm-persistent-drawer" role="complementary" aria-label="${esc('Detail Inspector')}" hidden>
        <div class="acm-drawer-header">
            <div class="acm-drawer-title-wrap">
                <h3 class="acm-drawer-title" id="acmPersistentDrawerTitle"></h3>
                <p class="acm-drawer-subtitle" id="acmPersistentDrawerSubtitle" hidden></p>
            </div>
            <button type="button" class="acm-drawer-close-btn" id="acmPersistentDrawerCloseBtn" data-action="closePersistentDrawer" aria-label="${esc('Close')}">${ICON.close}</button>
        </div>
        <div class="acm-drawer-body" id="acmPersistentDrawerBody" data-scroll-key="drawer-body"></div>
    </aside>
    <div id="acmLiveRegion" class="sr-only" role="status" aria-live="polite" aria-atomic="true" aria-label="${esc(t('a11y.statusRegionLabel'))}"></div>
    <div id="acmRichTipPopover" class="acm-rich-tip" role="tooltip" hidden data-pinned="false" data-placement="top" aria-hidden="true">
        <div class="acm-rich-tip-head" id="acmRichTipHead" hidden>
            <div class="acm-rich-tip-title" id="acmRichTipTitle"></div>
            <button type="button" class="acm-rich-tip-close" id="acmRichTipClose" aria-label="${esc('Close tip')}" hidden>${ICON.close}</button>
        </div>
        <div class="acm-rich-tip-body" id="acmRichTipBody"></div>
        <div class="acm-rich-tip-meta" id="acmRichTipMeta" hidden></div>
    </div>
    <script type="application/json" id="acmTipCatalog"${scriptNonceAttr}>${tipCatalogJson}</script>
    <script${scriptNonceAttr}>
        ${getScript({ copyRegister })}
    </script>
    ${extras.extraBodyEndHtml || ''}
</body>
</html>`;
}

/**
 * Render a complete, self-contained Monitor HTML document for either
 * Antigravity IDE (`surface: 'ide'`) or Antigravity App (`surface: 'app-sidecar'`).
 */
export function buildMonitorDocumentHtml(params: MonitorDocumentBuildParams): string {
    const extras = resolveExtras(params);
    const tabs = buildMonitorTabsPayload(params);
    const configs = params.modelConfigs ?? params.userStatus?.configs ?? [];
    const modelConfigs = extras.privacyMasked !== false ? maskModelConfigOutput(configs) : configs;
    const panelHintPrefs: PanelHintPreferences = params.panelHintPrefs ?? {
        showTabScrollHint: true,
        showScrollbar: false,
        showEndOfContent: true,
    };
    const mergedSettings = params.settings
        ? {
            ...params.settings,
            ...(extras.lockToMainAgent !== undefined ? { lockToMainAgent: extras.lockToMainAgent } : {}),
            ...(extras.orchestratorPricingMode !== undefined ? { orchestratorPricingMode: extras.orchestratorPricingMode } : {}),
        }
        : (extras.surface === 'app-sidecar'
            ? {
                ...DEFAULT_MONITOR_DOCUMENT_SETTINGS,
                lockToMainAgent: !!extras.lockToMainAgent,
                ...(extras.orchestratorPricingMode !== undefined ? { orchestratorPricingMode: extras.orchestratorPricingMode } : {}),
            }
            : undefined);

    const resolvedUpdateStatus = resolveUpdateStatusView(
        extras.updateStatus,
        extras.appSettings?.lastUpdateCheck,
        extras.version,
    );
    const zoomLevel = params.zoomLevel ?? 100;

    const mergedAppSettingsForSettingsTab: Partial<AppSettingsWithV118> | undefined = (
        extras.appSettings
        || extras.nativeHudAutoHideOnOverview !== undefined
        || extras.showPanelHoverTooltips !== undefined
        || extras.contextPctBasis !== undefined
        || extras.speedMetricMode !== undefined
        || extras.quotaWindowMode !== undefined
        || extras.quotaDirectionMode !== undefined
    )
        ? {
            ...(extras.appSettings ?? {}),
            ...(extras.nativeHudAutoHideOnOverview !== undefined ? { nativeHudAutoHideOnOverview: extras.nativeHudAutoHideOnOverview } : {}),
            ...(extras.showPanelHoverTooltips !== undefined ? { showPanelHoverTooltips: extras.showPanelHoverTooltips } : {}),
            ...(extras.contextPctBasis !== undefined ? { contextPctBasis: extras.contextPctBasis } : {}),
            ...(extras.speedMetricMode !== undefined ? { speedMetricMode: extras.speedMetricMode } : {}),
            ...(extras.quotaWindowMode !== undefined ? { quotaWindowMode: extras.quotaWindowMode } : {}),
            ...(extras.quotaDirectionMode !== undefined ? { quotaDirectionMode: extras.quotaDirectionMode } : {}),
        }
        : undefined;

    const settingsHtml = buildSettingsContent(
        modelConfigs,
        params.storageDiagnostics,
        panelHintPrefs,
        {
            settings: mergedSettings,
            appSettings: mergedAppSettingsForSettingsTab,
            surface: extras.surface ?? 'ide',
            zoomLevel,
            version: extras.version,
            cdpStatus: extras.cdpStatus,
            updateStatus: resolvedUpdateStatus,
            globalRules: extras.globalRules,
            privacyMasked: extras.privacyMasked !== false,
            externalProviders: extras.externalProviders ?? params.externalProviders ?? null,
            claudeBridgeStatus: extras.claudeBridgeStatus ?? null,
        },
    );

    const paused = Boolean(params.paused ?? params.isPaused ?? false);
    const now = params.now ?? Date.now();
    const lastUpdatedTime = params.lastUpdatedTime || formatClockTime(new Date(now), getLanguage());

    return buildMonitorShellHtml({
        tabs,
        settingsHtml,
        extras,
        paused,
        initialTab: params.initialTab,
        panelHintPrefs,
        zoomLevel,
        accountSnapshots: params.accountSnapshots ?? [],
        billingDays: params.billingDays ?? {},
        lastUpdatedTime,
    });
}

// ─── Zero-Specificity `:where(#acm-inline-root)` Compact Inline Widget Builder ─

export interface InlineWidgetPreviewOptions {
    readonly theme?: EffectiveThemeId;
    readonly paletteView?: PaletteView;
    readonly a11yPatternOverlay?: boolean;
    readonly copyRegister?: CopyRegister;
    readonly privacyMasked?: boolean;
    readonly activeTab?: 'context' | 'quotas' | 'waterfall' | 'ambient';
    readonly quotaPreset?: 'calm' | 'alert';
    readonly usedTokens?: number | null;
    readonly limitTokens?: number | null;
    readonly partitions?: Readonly<Partial<Record<ContentPartitionKey, number>>> | null;
    readonly quotaRemainingPct?: number;
    readonly quotaHorizon?: '5h' | '7d';
    readonly quotaElapsedPct?: number;
    readonly speedTps?: number;
    readonly ttftMs?: number;
    readonly cliLinePreview?: string;
}

/**
 * Renders the zero-specificity `:where(#acm-inline-root)` compact 4-tab inline widget
 * (`widget-inline-preview.html` parity: Context 400-cell Waffle + 8 `>= 24×24px` legend buttons,
 * Quotas Calm/Alert, 5-Stage Waterfall, and Ambient Ring/HUD/IDE Hover/Pure-Stdin CLI).
 */
export function buildInlineWidgetPreviewHtml(options: InlineWidgetPreviewOptions = {}): string {
    const theme: EffectiveThemeId = options.theme ?? 'light';
    const usePatterns = Boolean(options.a11yPatternOverlay) || theme === 'paper' || theme === 'ink';
    const reg: CopyRegister = options.copyRegister ?? getCopyRegister();
    const masked = Boolean(options.privacyMasked);
    const activeTab = options.activeTab ?? 'context';
    const quotaPreset = options.quotaPreset ?? 'calm';

    const usedTok = options.usedTokens !== undefined ? options.usedTokens : 215_000;
    const limitTok = options.limitTokens ?? 512_000;
    const defaultParts: Record<ContentPartitionKey, number> = {
        chat: 41_000,
        skills: 30_000,
        rules: 21_500,
        tool_results: 86_000,
        tool_calls: 15_000,
        system: 13_000,
        thinking: 8_500,
    };
    const waffle = allocateWaffle400(options.partitions ?? defaultParts, usedTok, limitTok);
    const cellsHtml = waffle
        ? waffle.cells.map((pk) => {
            const meta = PARTITION_VISUAL_META[pk];
            const fill = usePatterns ? `url(#${meta.patternId})` : meta.colorVar;
            return `<span class="wf-cell" data-partition-key="${pk}"><svg viewBox="0 0 8 8" width="100%" height="100%" preserveAspectRatio="none" aria-hidden="true"><rect width="8" height="8" fill="${fill}"/></svg></span>`;
        }).join('')
        : `<p class="empty-msg">${'No active session evidence'}</p>`;

    const legendButtonsHtml = PARTITION_VISUAL_ORDER.map((pk) => {
        const meta = PARTITION_VISUAL_META[pk];
        const count = waffle?.counts[pk] ?? 0;
        const lbl = reg === 'technical'
            ? meta.techEn
            : meta.plainEn;
        return `<button type="button" class="inline-legend-btn" data-partition-key="${pk}" style="min-width:24px;min-height:24px;"><span>${esc(lbl)}</span><span class="tnum">${count}</span></button>`;
    }).join('');

    const qRem = Math.min(100, Math.max(0, options.quotaRemainingPct ?? (quotaPreset === 'alert' ? 12 : 68)));
    const qUsed = Math.max(0, Math.min(100, 100 - qRem));
    const qElap = options.quotaElapsedPct ?? (quotaPreset === 'alert' ? 45 : 35);
    const qColor = resolveQuotaUsedBarVisual(qRem, options.quotaHorizon).barColor;
    const speedUnit = formatSpeedUnitLabel(reg);
    const speedTps = options.speedTps ?? 48.2;
    const ttftSec = ((options.ttftMs ?? 620) / 1000).toFixed(2);
    const cliLine = masked
        ? `[Masked] · Neon · 42% · ${`${qRem}% left`}`
        : (options.cliLinePreview ?? `antigravity · Neon · 42% · ${`${qRem}% left`}`);

    return `<div id="acm-inline-root" data-acm-theme="${theme}" data-theme="${theme}" data-a11y-pattern="${options.a11yPatternOverlay ? 'true' : 'false'}" data-copy-register="${reg}" data-privacy-masked="${masked ? 'true' : 'false'}">
    <style>${getInlineWidgetStyles()}${paletteCss(normalizePaletteView(options.paletteView), true)}</style>
    ${buildSvgPatternDefsHtml({ svgId: 'acmInlinePatternDefs' })}
    <div class="inline-widget-tabs" role="tablist" aria-label="${esc('Inline preview tabs')}">
        <button type="button" role="tab" data-inline-tab="context" aria-selected="${activeTab === 'context' ? 'true' : 'false'}">${tRegHtml('nav.context', undefined, reg)}</button>
        <button type="button" role="tab" data-inline-tab="quotas" aria-selected="${activeTab === 'quotas' ? 'true' : 'false'}">${tRegHtml('nav.quotas', undefined, reg)}</button>
        <button type="button" role="tab" data-inline-tab="waterfall" aria-selected="${activeTab === 'waterfall' ? 'true' : 'false'}">${tRegHtml('nav.requests', undefined, reg)}</button>
        <button type="button" role="tab" data-inline-tab="ambient" aria-selected="${activeTab === 'ambient' ? 'true' : 'false'}">${'Surfaces'}</button>
    </div>
    <section data-inline-pane="context"${activeTab === 'context' ? '' : ' hidden'}>
        <div class="ctx-waffle-400" data-waffle-total="${waffle?.totalCells ?? 0}">${cellsHtml}</div>
        <div class="ctx-v2-legend" role="group" aria-label="${esc('Context partitions')}">${legendButtonsHtml}</div>
    </section>
    <section data-inline-pane="quotas" data-quota-preset="${quotaPreset}"${activeTab === 'quotas' ? '' : ' hidden'}>
        <div class="inline-quota-row">
            <span class="tnum">${'Used'} ${esc(formatQuotaLevelPercent(qUsed, true))}</span>
            <div class="inline-quota-bar" style="position:relative;height:6px;background:var(--ed-track);border:1px solid var(--ed-control-border);">
                <div style="width:${qUsed.toFixed(1)}%;height:100%;background:${qColor};"></div>
                <span class="wm-tick q-elapsed" style="left:${qElap.toFixed(1)}%;"></span>
            </div>
        </div>
    </section>
    <section data-inline-pane="waterfall"${activeTab === 'waterfall' ? '' : ' hidden'}>
        <div class="inline-wf-strip tnum">${esc(tReg('wf.stages.5', undefined, reg))}</div>
    </section>
    <section data-inline-pane="ambient"${activeTab === 'ambient' ? '' : ' hidden'}>
        <div class="inline-ambient-row">
            <span class="hud-chip-btn tnum">${esc(`${speedTps.toFixed(1)} ${speedUnit} · ${ttftSec}s`)}</span>
            <div class="cli-strip mono tnum">${esc(cliLine)}</div>
        </div>
    </section>
</div>`;
}
