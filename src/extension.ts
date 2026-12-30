import { nextOpId, startAsyncSpan, startDiagnostics, startPhase } from './core/ide-performance';
import * as fs from 'fs';
import * as os from 'os';
import { liveCosts, sessionCosts } from './core/live-cost';
import { ModelCatalogRefresh } from './core/model-catalog-refresh';
import { randomUUID } from 'node:crypto';
import { cachedQuotaConfigs, isKnownQuotaFraction, quotaResetTime } from './quota-tracker';
import {
    attributedWorkspaceIds,
    canonicalWorkspaceRoots,
    IdePollCadence,
    localIsoTimestamp,
    type BoundWorkspaceBucket,
} from './monitor-store';
import {
    inspectContextFileReadOnly,
    inspectLocalImageTransient,
    NO_STORE_HEADERS,
    type CtxtextImageInspectionResult,
    type CtxtextPageResult,
} from './core/ctxtext-inspector';
import { ROUTE_MAP } from './core/tab-routes';
import * as path from 'path';
import * as vscode from 'vscode';
import { backendPollBreaker, forgetPollBackend, pollDigest, registerPollBackend, setPollSupportDirectoryOverride } from './core/poll-coordinator';
import {
    ANTICLAUDEX_PROVIDER_SETTING_KEYS,
    copyLegacyStateToAnticlaudex,
    detectLegacyAntigravityState,
    hasIsolatedHistory,
    readStoragePrefs,
    resolveAnticlaudexDataDir,
    resolveAnticlaudexStatePath,
    resolveLegacyAntigravityStatePath,
    splitAnticlaudexProviderPatch,
    updateStoredProviderPrefs,
    writeStoragePrefs,
    type StateStorageMode,
} from './core/state-storage-mode';
import { LSInfo } from './discovery';
import {
    discoverPreferredBackend,
    doesConnectionMatchActiveHint,
    getActiveBackendHint,
    isSameBackendConnection,
} from './backend-connection';
import {
    getAllTrajectories,
    readUnlistedMemberStepCount,
    requireGeneratorMetadata,
    getContextUsage,
    refreshWorkflowImageUsage,
    resetImageWorkflowCache,
    getContextLimit,
    normalizeModelDisplayName,
    fetchFullUserStatus,
    fetchOrchestratorSettings,
    fetchUserQuotaSummary,
    fetchTrajectoryGeneratorMetadataResult,
    fetchTrajectorySteps,
    updateModelDisplayNames,
    ContextUsage,
    TrajectorySummary,
    UserStatusInfo,
    type FetchTrajectoryGeneratorMetadataResult,
    type FetchTrajectoryStepsResult,
    type FullUserStatusFetchResult,
} from './tracker';
import {
    applyModelCatalogSync,
    clearLiveModelSyncProvenance,
    DEFAULT_CONTEXT_LIMIT,
    getQuotaPoolKey,
    resolveModelContextLimits,
    resolveModelId,
    setAvailableImageModelIds,
    setShowModelShortId,
    type FullUserStatus,
    type ModelConfig,
    type OrchestratorSettings,
    type UserQuotaSummary,
} from './models';
import { rpcCall } from './rpc-client';
import { StatusBarManager, formatContextLimit, quotaStatusBarConfiguration, setTooltipDiagLogger } from './statusbar';
import { getLanguage } from './i18n';
import { advanceBranchStepPeak, parseContextBreakdown, type BranchStepPeakState, type ContextBreakdownSnapshot } from './context-breakdown';
import { analyzeTurnDiagnostics, type TurnDiagnosticsSummary } from './turn-diagnostics';
import {
    QuotaRunwayTracker,
    StaleCacheGuard,
    isCustomModel,
    type QuotaRunwayEstimate,
    type SerializedQuotaRunwayState,
    type WeeklyQuotaRunwayEstimate,
    type WeeklyQuotaSeriesState,
} from './quota-runway';
import {
    PromptCacheTtlTracker,
    computeWeightedSpeedMetric,
    evaluateModelCallSpeed,
    isInternalCompactionCall,
    type PromptCacheTtlEvaluation,
    type WeightedSpeedMetricSummary,
} from './telemetry-metrics';
import {
    advanceWindowBackendEpoch,
    buildConversationOptions,
    clearInspect,
    createWindowSelectionState,
    disableLockToMainAgent,
    enableLockToMainAgent,
    filterTrajectoriesByWorkspaces,
    inspectMember,
    isSubagentTrajectory,
    resolveIdeAutoFollowConversation,
    retargetLockedRoot,
    selectConversation,
    type ConversationOption,
    type NormalizeWorkspaceUriOptions,
    type WindowSelectionState,
} from './conversation-selector';
import type { MonitorStaleState } from './webview-overview-tab';
import { aiCreditTotal, currentAICredits } from './account-credits';
import { groupModelQuotas } from './model-quota';
import {
    buildQuotaCapUiSummary,
    formatIsolatedAgyQuotaSummaryText,
    MONITOR_COMMAND,
    type AgyUsageCliUiStatus,
    type QuotaCapUiSummary,
} from './monitor-overview';
import {
    createAgyUsageCliRunner,
    UNVERIFIED_CLI_ACCOUNT_KEY,
    type AgyUsageCliRunner,
    type AgyUsageRunResult,
} from './core/agy-usage-cli';
import {
    normalizeQuotaCapAccount,
    QuotaCapEstimator,
    resolveQuotaCapSeriesKey,
    type PinnedQuotaCapBaseline,
    type QuotaCapWindow,
} from './core/quota-cap-estimator';
import {
    buildAgyUsageCliUiStatusFromRunner,
    buildStatusBarQuotaCapProjections,
    countDistinctKnownAccounts,
    formatCalibrateAgyUsageActionPayload,
    observeQuotaCapFromTelemetry,
    QuotaCapStateCoordinator,
    redactQuotaCapSummaryForPrivacy,
    type CalibrateAgyUsageActionPayload,
} from './core/quota-cap-runtime';
import {
    OPEN_VSX_EXTENSION_URL,
    registerIdePanelHostBridge,
    type PanelPayload,
} from './ide-panel-types';
export { OPEN_VSX_EXTENSION_URL };
import {
    getOpaqueAccountHandle,
    showMonitorPanel,
    updateMonitorPanel,
    syncMonitorPanelPalette,
    syncMonitorPanelSettings,
    isMonitorPanelVisible,
    setPanelDurableState,
    LARGE_STATE_FILE_WARN_BYTES,
} from './webview-panel';
import { ActivityTracker, ActivityTrackerState } from './activity-tracker';
import { loadActivityHistory, type ActivityHistoryWriter } from './activity/persistence';
import { SwarmMemberInventory } from './core/swarm-member-inventory';
import { CascadeStatus, MAX_BACKOFF_INTERVAL_MS, MAX_DISCOVERY_BACKOFF_MS, COMPRESSION_PERSIST_POLLS } from './constants';
import { QuotaTracker } from './quota-tracker';
import { GMTracker, GMSummary, GMTrackerState, slimSummaryForPersistence } from './gm-tracker';
import { PricingStore, calculateLedgerModelCosts, measuredCallCost, findPricingForDate, normalizeOrchestratorPricingMode, selectPricingModel, type OrchestratorPricingMode } from './pricing-store';
import { DailyStore, computeCycleTokenTotals, type DailyStoreState } from './daily-store';
import { MonitorStore } from './monitor-store';
import {
    flushLateDaysToDailyStoreAsync,
    performDailyArchivalAsync,
    type DailyArchivalContext,
    type DailyArchivalResult,
} from './daily-archival';
import {
    DEFAULT_APP_SETTINGS,
    DurableState,
    StateBucket,
    PANEL_APPEARANCE_KEYS,
    isPanelAppearanceKey,
    isPanelAppearanceValue,
    isUpdateAvailableForVersion,
    normalizeAppSettings,
    panelAppearanceSettings,
    type AppSettings,
    type DurableStateCommitReceipt,
    type LastUpdateCheckRecord,
} from './durable-state';
import { paletteView, type PaletteView } from './core/palette-profile';
import { extractLegacyDataAsync, runLegacyMigrationOnceAsync } from './legacy-migration';
import { mergeModelDNAState, PersistedModelDNA, restoreModelDNAState, serializeModelDNAState, type ModelDNAStoreState } from './model-dna-store';
import type { StorageDiagnostics, UpdateStatusView } from './webview-settings-tab';
import type { AccountSnapshot, ResetPool, WeeklyPoolSnapshot } from './webview-account-popover';
import { isBillingDay, isBillingDaySetting } from './billing-day';
import {
    comparePoolResetTimes,
    expandModelIdsToPool,
    groupModelConfigsByQuotaPool,
    parsePositivePoolResetMs,
    type ModelQuotaPoolGroup,
} from './pool-utils';
export {
    comparePoolResetTimes,
    groupModelConfigsByQuotaPool,
    parsePositivePoolResetMs,
    type ModelQuotaPoolGroup,
};
import { DailyLedger, toLocalDateKey, type DailyLedgerState } from './daily-ledger';
import {
    CliUsageScanner,
    type CliDailyUsageRecord,
} from './cli-usage-scanner';
import {
    formatAccountNotificationLabel,
    type AccountIdentityRecord,
} from './core/quota-reset-notification';
import {
    hydrateAccountSnapshotIdentities,
    loadAccountIdentityVault,
    saveAccountIdentityToVault,
    syncAccountIdentitiesToVault,
} from './core/account-identity-vault';
import {
    acknowledgeQuotaAlert,
    collectQuotaAlertObservations,
    evaluateAndClaimQuotaAlerts,
    extractWeeklyPoolsFromSummary,
    formatQuotaDropNotificationMessage,
    formatQuotaRecoveryNotificationMessage,
    readActiveQuotaAlertBanners,
    toZeroPiiAccountKey,
    type AckableQuotaAlertStage,
    type ActiveQuotaAlertBannerItem,
} from './core/quota-alert-coordinator';
import { isHashedAccountId } from './core/v2-state-projection';
import { ExternalQuotaResetTracker, ProviderAggregator } from './providers/provider-aggregator';
import { ProviderCacheSizeScanner } from './providers/cache-size-scanner';
import {
    buildCrossAiTransferPrompt,
    extractAntigravityTransferContext,
    extractClaudeTransferContext,
    extractCodexTransferContext,
    findClaudeSessionJsonlPath,
    findCodexSessionJsonlPath,
    providerDisplayName,
    type TransferProviderId,
    type TransferSourceContext,
} from './providers/context-transfer';
import { resolveProviderBaseDirs } from './providers/jsonl-scan-utils';
import {
    AgentActivityTracker,
    classifyTabAsExternalProvider,
} from './providers/agent-activity-tracker';
import {
    inspectClaudeBridgeStatus,
    removeClaudeStatuslineBridge,
    setupClaudeStatuslineBridge,
} from './providers/claude-bridge-setup';
import {
    resolvePlansConfig,
    scanRoadmapPlans,
    type RoadmapSnapshot,
} from './providers/plan-orchestrator';
import {
    detectAllCliTools,
    PlanCliProbeScheduler,
    validateCliOverridePath,
    type CliDetectionResult,
} from './providers/plan-cli-runner';
import {
    DEFAULT_ANTIGRAVITY_STALE_SECONDS,
    type AntigravityPoolContexts,
    type MultiProviderSnapshot,
    type PoolContextDisplay,
    type ProviderCacheSizes,
    type ProviderPeriodUsageSummary,
} from './providers/types';
import {
    DEFAULT_UPDATE_CHECK_THROTTLE_MS,
    checkForUpdates,
    downloadAndVerifyIdeVsixUpdate,
} from './app/plugin-updater';
import type { PluginReleaseInfo } from './app/sidecar-types';
import {
    CompactionRecoveryBriefTracker,
    buildRedactedDiagnostics,
    buildSettingsBackupJson,
    combineSerializedRunwayWithWeekly,
    enrichLedgerEntriesForIngestion,
    isCdpOverlayFontSize,
    normalizeCdpOverlayFontSize,
    parseAndValidateSettingsBackup,
    registerIdeV118HostHooks,
    type CdpOverlayFontSizePreset,
    type CompactionRecoveryBrief,
    type UpdateCheckResult,
} from './app/sidecar-types';
import { WEBVIEW_CLIENT_BUILD_ID } from './client/generated/client-bundles.generated';
import { parseTooltipDensity } from './tooltip-budget';
import { resolveRuntimeVersion } from './core/version';
import {
    getLatestGMContextUsedForCascade,
    type GMCompactionBoundary,
} from './core/gm-context-fallback';
import {
    bindCustomFxRate,
    switchDisplayCurrency,
} from './core/currency';
import {
    SUBSCRIPTION_PLAN_PRESETS,
    normalizeSubscriptionPlanId,
    validateCustomFxRate,
    validateDisplayCurrency,
    validateOrchestratorPricingMode,
    validateSubscriptionCurrency,
    validateSubscriptionMonthlyFee,
    validateSubscriptionPlan,
    type SubscriptionPlanPresetId,
} from './core/pricing-validation';
import {
    DiagnosticAliasMap,
    buildPublishedMonitorObservation,
    type ContextLimitProvenance as ObservationLimitProvenance,
    type ContextTokenSource,
    type ObservationSubjectKind,
    type PublishedMonitorObservation,
} from './core/context-display';
import type { ContextLimitProvenance as CatalogLimitProvenance } from './core/model-catalog-sync';
import {
    DEFAULT_SWARM_POLL_BUDGET,
    withTrajectoryPollBudget, withTrajectoryRequestShare, withoutTrajectoryPollBudget,
    priceSwarmGroup,
    orderTelemetryPoll,
    SwarmPollScheduler,
    SwarmTopologyRegistry,
    type BrainRootScopeOptions,
    type RpcTopologyLinkProjection,
    type SwarmTopologySnapshot,
} from './core/swarm-registry';

// ─── Extension State ──────────────────────────────────────────────────────────
// Each VS Code window runs its own extension instance, so module-level
// variables are window-isolated — perfect for per-window cascade tracking.

let statusBar: StatusBarManager;
let pollingTimer: ReturnType<typeof setTimeout> | undefined;
let pollGeneration = 0;
let disposed = false;
let cachedLsInfo: LSInfo | null = null;
let currentUsage: ContextUsage | null = null;
let allTrajectoryUsages: ContextUsage[] = [];
let lastTrajectories: TrajectorySummary[] = [];
let cachedModelConfigs: import('./models').ModelConfig[] = [];
let cachedUserInfo: UserStatusInfo | null = null;
let cachedOrchestratorSettings: OrchestratorSettings | null = null;
let cachedQuotaSummary: UserQuotaSummary | null = null;
let pollCadence = new IdePollCadence();
let loggedCatalog: string | undefined;
let loggedPlan: string | undefined;
let outputChannel: vscode.OutputChannel;
let quotaTracker: QuotaTracker;
let activityTracker: ActivityTracker;
// A rejected timeline must never be overwritten by its in-memory replacement.
let activityWriter: ActivityHistoryWriter | undefined;
let gmTracker: GMTracker;
let lastGMSummary: GMSummary | null = null;
let pricingStore: PricingStore;
let dailyStore: DailyStore;
let dailyLedger: DailyLedger;
let monitorStore: MonitorStore;
let durableState: DurableState;
let durableGlobalState: StateBucket;
let durableFileGlobalState: StateBucket;
let durableFileWorkspaceState: BoundWorkspaceBucket;
let persistedModelDNA: Record<string, PersistedModelDNA> = {};

// ─── Multi-Account Snapshot State ─────────────────────────────────────────────
/** Map of email → AccountSnapshot, persisted across sessions. */
let accountSnapshots = new Map<string, AccountSnapshot>();
/** Tracks already-notified reset events in this session to avoid redundant disk checks. */
const notifiedAccountResets = new Set<string>();
const ACCOUNT_IDENTITIES_SECRET_KEY = 'anticlaudex.accountIdentities.v1';
const secretAccountIdentities = new Map<string, AccountIdentityRecord>();
let lastQuotaAlerts: ActiveQuotaAlertBannerItem[] = [];
let accountIdentitiesHydrationPromise: Promise<void> | null = null;
/** Currently active account email for switch detection. */
let currentAccountEmail = '';
/** Per-account billing day map (email → day 1-31), persisted in durable state. */
let billingDaysMap: Record<string, number> = {};

/** Last archived local date key ('YYYY-MM-DD'), used to detect date rollover. */
let lastArchivalDateKey: string = '';

/** Throttle activity persistence: max once per 30s */
const ACTIVITY_SAVE_INTERVAL_MS = 30_000;
let nextActivitySaveMs = 0;
let activitySavePending: 'changed' | 'retry' | undefined;
let activitySaveTimer: ReturnType<typeof setTimeout> | undefined;

function persistActivityTracker(): Promise<boolean> {
    if (!activityWriter || !durableState) { return Promise.resolve(true); }
    return activityWriter.save(durableState, activityTracker, log);
}

function resetActivitySave(): void {
    if (activitySaveTimer) { clearTimeout(activitySaveTimer); }
    activitySaveTimer = undefined;
    nextActivitySaveMs = 0;
    activitySavePending = undefined;
}

function saveActivityWhenDue(): void {
    if (!activitySavePending || accountingPoll || disposed) { return; }
    const now = Date.now();
    const remaining = nextActivitySaveMs - now;
    if (remaining > 0 && remaining <= ACTIVITY_SAVE_INTERVAL_MS) {
        if (!activitySaveTimer) {
            activitySaveTimer = setTimeout(() => {
                activitySaveTimer = undefined;
                saveActivityWhenDue();
            }, remaining);
            activitySaveTimer.unref?.();
        }
        return;
    }
    const changed = activitySavePending === 'changed';
    const writer = activityWriter;
    resetActivitySave();
    const deadline = now + ACTIVITY_SAVE_INTERVAL_MS;
    nextActivitySaveMs = deadline;
    void persistActivityTracker().then(saved => {
        if (!saved && changed && writer === activityWriter && !disposed
            && nextActivitySaveMs === deadline && !activitySavePending) {
            activitySavePending = 'retry';
            saveActivityWhenDue();
        }
    });
}

let lastActivityPersistTime = 0;

/** Extension context reference — needed for workspaceState persistence. */
let extensionContext: vscode.ExtensionContext;

/** The cascade ID that THIS window instance is tracking. */
let trackedCascadeId: string | null = null;
/** Timestamp when `trackedCascadeId` became active (anchors brand-new 0-step chats). */
let trackedCascadeSinceMs: number | undefined;
/** Monotonic backend generation incremented on reconnect / metadata invalidation. */
let backendEpoch = 0;
/** Flag set when workspace folders change or a manual refresh arrives mid-poll so no change is dropped. */
let repollNeeded = false;
let repollForceManual = false;
/** In-flight startup archival promise (awaited before the first poll cycle). */
let startupArchivalPromise: Promise<void> | null = null;
/** In-flight non-blocking legacy migration promise (for deterministic test awaiting). */
let legacyMigrationPromise: Promise<unknown> | null = null;
/** Set of explicitly linked child/subagent cascade IDs observed in this session. */
const knownSubagentCascadeIds = new Set<string>();

/** Return the in-flight async legacy migration promise launched during activate(), if any. */
export function getLegacyMigrationPromise(): Promise<unknown> | null {
    return legacyMigrationPromise;
}

/** Inspect whether a follow-up repoll is queued (e.g. after workspace folder change mid-poll). */
export function isRepollNeeded(): boolean {
    return repollNeeded;
}

// ─── Single-Poll RPC Deduplication Cache (PERF-02) ───────────────────────────

export interface PollRpcCacheKey {
    backendEpoch: number;
    authority: string;
    method: string;
    cascadeId: string;
    range: string;
    branchRevision: string;
}

export interface PollRpcCacheOptions<T> {
    /** Predicate deciding whether a fulfilled response may be cached for subsequent calls in the same poll. */
    shouldCache?: (value: T) => boolean;
}

/** Build a collision-free canonical wire-request key from all 6 required dimensions. */
export function buildPollRpcCacheKey(key: PollRpcCacheKey): string {
    return JSON.stringify([
        key.backendEpoch,
        key.authority,
        key.method,
        key.cascadeId,
        key.range,
        key.branchRevision,
    ]);
}

/** Build a secret-free authority string identifying the active LS endpoint. */
export function getLsAuthority(ls: Pick<LSInfo, 'hostname' | 'port' | 'useTls' | 'pid'>): string {
    const host = (ls.hostname || '127.0.0.1').trim().toLowerCase();
    return `${host}:${ls.port}:${ls.useTls ? 'tls' : 'http'}:pid=${ls.pid}`;
}

interface PollRpcInFlightEntry<T> {
    controller: AbortController;
    waiters: Set<{
        resolve: (value: T) => void;
        reject: (err: unknown) => void;
        cleanup: () => void;
    }>;
    settled: boolean;
}

/**
 * Single-poll wire-request deduplication cache keyed by
 * `{ backendEpoch, authority, method, cascadeId, range, branchRevision }`.
 *
 * Guarantees:
 * - Deduplicates ONLY equivalent wire requests sharing all 6 key fields.
 * - Single consumer cancellation rejects ONLY that consumer and NEVER aborts or
 *   poisons sibling consumers sharing the in-flight upstream RPC.
 * - Upstream is aborted ONLY when EVERY subscribed consumer cancels.
 * - Incomplete/gapped/failed responses (where `shouldCache(val) === false` or rejected)
 *   are NEVER cached for subsequent callers.
 */
export class PollRpcCache {
    private readonly _resolved = new Map<string, unknown>();
    private readonly _inFlight = new Map<string, PollRpcInFlightEntry<unknown>>();

    get size(): number {
        return this._resolved.size;
    }

    get inFlightCount(): number {
        return this._inFlight.size;
    }

    getOrFetch<T>(
        key: PollRpcCacheKey,
        fetcher: (upstreamSignal: AbortSignal) => Promise<T>,
        consumerSignal?: AbortSignal,
        options?: PollRpcCacheOptions<T>,
    ): Promise<T> {
        if (consumerSignal?.aborted) {
            return Promise.reject(new Error('RPC aborted'));
        }

        const cacheKey = buildPollRpcCacheKey(key);
        if (this._resolved.has(cacheKey)) {
            return Promise.resolve(this._resolved.get(cacheKey) as T);
        }

        let entry = this._inFlight.get(cacheKey) as PollRpcInFlightEntry<T> | undefined;
        let isStarter = false;
        if (!entry) {
            entry = {
                controller: new AbortController(),
                waiters: new Set(),
                settled: false,
            };
            this._inFlight.set(cacheKey, entry as PollRpcInFlightEntry<unknown>);
            isStarter = true;
        }

        const activeEntry = entry;
        const consumerPromise = new Promise<T>((resolve, reject) => {
            let done = false;
            const onAbort = () => {
                if (done) { return; }
                done = true;
                waiter.cleanup();
                activeEntry.waiters.delete(waiter);
                reject(new Error('RPC aborted'));
                // Abort upstream ONLY if every single consumer cancelled
                if (!activeEntry.settled && activeEntry.waiters.size === 0) {
                    activeEntry.settled = true;
                    if (this._inFlight.get(cacheKey) === (activeEntry as PollRpcInFlightEntry<unknown>)) {
                        this._inFlight.delete(cacheKey);
                    }
                    activeEntry.controller.abort();
                }
            };

            const waiter = {
                resolve: (value: T) => {
                    if (done) { return; }
                    done = true;
                    waiter.cleanup();
                    resolve(value);
                },
                reject: (err: unknown) => {
                    if (done) { return; }
                    done = true;
                    waiter.cleanup();
                    reject(err);
                },
                cleanup: () => {
                    if (consumerSignal) {
                        consumerSignal.removeEventListener('abort', onAbort);
                    }
                },
            };

            activeEntry.waiters.add(waiter);
            if (consumerSignal) {
                consumerSignal.addEventListener('abort', onAbort, { once: true });
            }
        });

        if (isStarter) {
            let upstreamPromise: Promise<T>;
            try {
                upstreamPromise = Promise.resolve(fetcher(activeEntry.controller.signal));
            } catch (syncErr) {
                upstreamPromise = Promise.reject(syncErr);
            }
            upstreamPromise.then(
                (value) => {
                    if (activeEntry.settled) { return; }
                    activeEntry.settled = true;
                    if (this._inFlight.get(cacheKey) === (activeEntry as PollRpcInFlightEntry<unknown>)) {
                        this._inFlight.delete(cacheKey);
                        const allowCache = options?.shouldCache ? options.shouldCache(value) : true;
                        if (allowCache) {
                            this._resolved.set(cacheKey, value);
                        }
                    }
                    const waiters = [...activeEntry.waiters];
                    activeEntry.waiters.clear();
                    for (const w of waiters) {
                        w.resolve(value);
                    }
                },
                (err) => {
                    if (activeEntry.settled) { return; }
                    activeEntry.settled = true;
                    if (this._inFlight.get(cacheKey) === (activeEntry as PollRpcInFlightEntry<unknown>)) {
                        this._inFlight.delete(cacheKey);
                    }
                    const waiters = [...activeEntry.waiters];
                    activeEntry.waiters.clear();
                    for (const w of waiters) {
                        w.reject(err);
                    }
                },
            );
        }

        return consumerPromise;
    }

    clear(): void {
        const entries = [...this._inFlight.values()];
        this._inFlight.clear();
        this._resolved.clear();
        for (const entry of entries) {
            if (!entry.settled) {
                entry.settled = true;
                entry.controller.abort();
                const waiters = [...entry.waiters];
                entry.waiters.clear();
                for (const w of waiters) {
                    w.reject(new Error('RPC aborted'));
                }
            }
        }
    }
}

// ─── v1.17.5 / v1.18 Telemetry, Runway, Stale Guard & 3-Field Selection State ─
let lockToMainAgent = false;
let pinnedConversationId: string | null = null;
let lockedMainCascadeId: string | null = null;
let windowId = 'ide-default';
let windowSelectionState: WindowSelectionState = createWindowSelectionState({
    backendEpoch,
    windowId,
});
let dataRevision = 0;
let lastPublishedObservation: PublishedMonitorObservation | null = null;
let swarmRegistry = new SwarmTopologyRegistry({ scope: resolveIdeBrainRootScope([]) });
const swarmMemberInventory = new SwarmMemberInventory();
let swarmRegistryScopeKey = '';
let swarmPollScheduler = new SwarmPollScheduler();
let telemetryPollTick = 0;
let lastSwarmTopology: SwarmTopologySnapshot | null = null;
const missingCascadeAbsenceCounts = new Map<string, number>();
const confirmedDeletedCascadeIds = new Set<string>();
const cascadeCompactionBoundaries = new Map<string, GMCompactionBoundary>();
const QUOTA_RUNWAY_IDLE_HEARTBEAT_MS = 15 * 60_000;
let quotaRunwayTracker = new QuotaRunwayTracker();
let lastRunwayPersistMs = 0;
let runwayStateDirty = false;
let lastPersistedRunwaySig: string | null = null;
let lastWeeklyQuotaRunways: Record<string, WeeklyQuotaRunwayEstimate> = {};
const promptCacheTtlTracker = new PromptCacheTtlTracker();
let lastRecordedCacheTtlCallKey = '';
let latestPromptCacheTtl: PromptCacheTtlEvaluation | null = null;
let latestSpeedMetric: WeightedSpeedMetricSummary | null = null;
let recoveryBriefTracker = new CompactionRecoveryBriefTracker();
let activeRecoveryBrief: CompactionRecoveryBrief | null = null;
const diagnosticAliasMap = new DiagnosticAliasMap();
let lastGmCallActivityMs = 0;
let sharedCdpOverlayFontSize: CdpOverlayFontSizePreset = 'normal';
let sharedCdpOverlayHighContrast = false;
const userStatusStaleGuard = new StaleCacheGuard<FullUserStatus>();
const trajectoriesStaleGuard = new StaleCacheGuard<TrajectorySummary[]>();
let lastContextBreakdown: ContextBreakdownSnapshot | null = null;
let lastContextBreakdownKey = '';
let lastActiveUsageReadAt = 0;
const ACTIVE_TELEMETRY_RECHECK_MS = 60_000;
let lastTurnDiagnostics: TurnDiagnosticsSummary | null = null;
const branchStepPeaks = new Map<string, BranchStepPeakState>();
const previousBreakdownUsedTokens = new Map<string, number>();
const gmEnhancedCascadeIds = new Set<string>();

// ─── v1.18 Shared App Settings, CLI Scanner, Updates & Bidirectional Hot Sync ─
const CLI_SCAN_TTL_MS = 60_000;

let sharedAppSettings: AppSettings = { ...DEFAULT_APP_SETTINGS, showNativeHudBar: false, ideShowNativeHudBar: false };
let activeStorageMode: StateStorageMode = 'isolated';
let activeStorageEnvOverride = false;
let confirmedPalette: PaletteView | undefined;
let sharedSubscriptionPlan: SubscriptionPlanPresetId = 'none';
let lastSyncedDiskAppSettings: AppSettings | null = null;
let hasHydratedSharedSettings = false;
let pendingConfigSyncCount = 0;
const cliUsageScanner = new CliUsageScanner();
const providerAggregator = new ProviderAggregator();
const externalQuotaResetTracker = new ExternalQuotaResetTracker();
const cacheSizeScanner = new ProviderCacheSizeScanner();
let agentActivityTracker = new AgentActivityTracker();
let lastExternalProviders: MultiProviderSnapshot | null = null;
let lastRoadmapPlans: RoadmapSnapshot | null = null;
let lastPlanCliStatuses: CliDetectionResult[] | null = null;
const planCliProbeScheduler = new PlanCliProbeScheduler({
    probeAll: (overrides) => detectAllCliTools(overrides),
});
let lastProviderCacheSizes: ProviderCacheSizes | null = null;
let lastAntigravityPoolContexts: AntigravityPoolContexts | null = null;
let lastUpdateStatusView: UpdateStatusView | null = null;
let lastCachedIdeReleaseInfo: PluginReleaseInfo | null = null;
let lastNotifiedUpdateVersion: string | null = null;
let autoUpdateCheckInFlight = false;
let ideUpdateApplyInFlight = false;
let ideUpdateCheckTimer: ReturnType<typeof setInterval> | undefined;
let quotaCapCoordinator = new QuotaCapStateCoordinator();
let ideAgyUsageRunner: AgyUsageCliRunner = createAgyUsageCliRunner();
let ideAgyUsageTestOverride: AgyUsageCliRunner | null = null;
let ideEnableAgyAutoFallbackOverride: boolean | undefined = undefined;
let lsQuotaSummaryAvailable = false;
let lastIdeAgyAccountVerified: boolean | undefined = undefined;
let lastIdeAgySource: 'manual' | 'auto_fallback' | null = null;
let unverifiedIdeCliQuotaSummary: UserQuotaSummary | null = null;

export function setIdeAgyUsageRunnerForTesting(
    runner: AgyUsageCliRunner | null,
    enableAutoFallback?: boolean,
): void {
    ideAgyUsageTestOverride = runner;
    ideEnableAgyAutoFallbackOverride = enableAutoFallback;
    ideAgyUsageRunner = runner ?? createAgyUsageCliRunner();
}

export function getIdeQuotaCapEstimator(): QuotaCapEstimator {
    return quotaCapCoordinator.estimator;
}

/**
 * Resolve host-scoped `brain/` root options for `SwarmTopologyRegistry`.
 * When VS Code is connected to a Remote-SSH / WSL / tunnel / container host
 * without a verified remote brain directory, local `~/.gemini/antigravity/brain`
 * is strictly disabled (`isRemoteHost: true`, `remoteBrainVerified: false`).
 */
export function resolveIdeBrainRootScope(
    workspaceUris: readonly string[] = [],
    options?: { remoteName?: string | null; env?: Record<string, string | undefined> },
): BrainRootScopeOptions {
    const envObj = options?.env ?? process.env;
    const vscodeRemoteName = options?.remoteName !== undefined
        ? (options.remoteName || '').trim()
        : (typeof (vscode.env as { remoteName?: unknown } | undefined)?.remoteName === 'string'
            ? ((vscode.env as { remoteName: string }).remoteName || '').trim()
            : '');
    if (vscodeRemoteName) {
        return {
            env: envObj,
            isRemoteHost: true,
            remoteAuthority: vscodeRemoteName,
            remoteBrainVerified: false,
        };
    }
    for (const rawUri of workspaceUris) {
        const uri = typeof rawUri === 'string' ? rawUri.trim() : '';
        const remoteMatch = /^vscode-remote:\/\/([^/]+)/i.exec(uri) || /^ssh:\/\/([^/]+)/i.exec(uri);
        if (remoteMatch) {
            return {
                env: envObj,
                isRemoteHost: true,
                remoteAuthority: remoteMatch[1],
                remoteBrainVerified: false,
            };
        }
    }
    return {
        env: envObj,
        isRemoteHost: false,
    };
}

function ensureSwarmRegistryForWorkspaces(workspaceUris: readonly string[]): void {
    const scope = resolveIdeBrainRootScope(workspaceUris);
    const key = `${scope.isRemoteHost ? 'remote' : 'local'}:${scope.remoteAuthority ?? ''}:${scope.brainDir ?? ''}`;
    if (key !== swarmRegistryScopeKey) {
        swarmRegistryScopeKey = key;
        swarmMemberInventory.reset();
        swarmRegistry = new SwarmTopologyRegistry({ scope });
        swarmRegistry.setBackendEpoch(backendEpoch);
        lastSwarmTopology = null;
    }
}

function mapCatalogProvenanceToObservation(
    provenance: CatalogLimitProvenance,
): ObservationLimitProvenance {
    switch (provenance) {
        case 'custom_override': return 'explicit_override';
        case 'live_checkpointer': return 'planner_config';
        case 'live_catalog': return 'ls_metadata';
        case 'static_verified': return 'model_catalog';
        case 'heuristic_guess':
        case 'default_fallback':
            return 'model_guess';
        case 'none':
        default:
            return 'unavailable';
    }
}

function computeScopedConversationSpeed(
    conv: GMSummary['conversations'][number] | undefined,
    speedMode: 'decode' | 'e2e',
    isStreaming = false,
): {
    tps: number | null;
    scope: 'latest_call' | 'conversation_weighted' | 'none';
    callId: string | null;
    metric: WeightedSpeedMetricSummary | null;
} {
    if (!conv || conv.calls.length === 0) {
        return { tps: null, scope: 'none', callId: null, metric: null };
    }
    const metric = computeWeightedSpeedMetric(conv.calls, speedMode, { isStreaming });
    const latestCall = conv.calls[conv.calls.length - 1];
    const latestSpeed = latestCall && !isInternalCompactionCall(latestCall)
        ? evaluateModelCallSpeed({
            outputTokens: latestCall.outputTokens,
            streamingSeconds: latestCall.streamingSeconds,
            ttftSeconds: latestCall.ttftSeconds,
            mode: speedMode,
            minOutputTokens: 8,
        }).displaySpeed
        : null;
    if (latestSpeed !== null && latestSpeed > 0 && latestSpeed === metric.latestTokPerSec) {
        return {
            tps: latestSpeed,
            scope: 'latest_call',
            callId: latestCall?.executionId || `${conv.cascadeId}:${conv.calls.length - 1}`,
            metric,
        };
    }
    if (metric.weightedTokPerSec !== null && Number.isFinite(metric.weightedTokPerSec) && metric.weightedTokPerSec > 0) {
        return {
            tps: metric.weightedTokPerSec,
            scope: 'conversation_weighted',
            callId: null,
            metric,
        };
    }
    return { tps: null, scope: 'none', callId: null, metric };
}

/**
 * Construct and publish a single deeply-frozen `PublishedMonitorObservation` for the
 * current IDE `(backendEpoch, windowId, subjectCascadeId, selectionRevision, dataRevision)`
 * so IDE Status Bar and Webview Overview render 100% identical percentage, denominator,
 * rounding, health status, and threshold markers.
 */
export function buildIdePublishedObservation(
    usage: ContextUsage | null,
    options?: {
        summary?: GMSummary | null;
        gmEnhanced?: boolean;
        breakdown?: Pick<ContextBreakdownSnapshot, 'measurementState' | 'usedTokens'> | null;
        bumpRevision?: boolean;
        nowMs?: number;
    },
): PublishedMonitorObservation | null {
    if (!usage) {
        lastPublishedObservation = null;
        return null;
    }
    if (options?.bumpRevision !== false) {
        dataRevision++;
    }
    const subjectCascadeId = usage.cascadeId || trackedCascadeId || null;
    const rootFromTopology = subjectCascadeId ? swarmRegistry.resolveRootId(subjectCascadeId) : null;
    const rootCascadeId = (windowSelectionState.inspectedMemberId ? rootFromTopology : null)
        || windowSelectionState.lockedRootId
        || rootFromTopology
        || subjectCascadeId;

    let subjectKind: ObservationSubjectKind = 'main';
    if (subjectCascadeId) {
        const node = swarmRegistry.getNode(subjectCascadeId);
        if (node && (node.relationshipKind === 'direct_subagent' || node.relationshipKind === 'nested_helper')) {
            subjectKind = 'subagent';
        } else if (swarmRegistry.isKnownWorkerOrSubagent(subjectCascadeId)) {
            subjectKind = 'worker';
        } else if (knownSubagentCascadeIds.has(subjectCascadeId)) {
            subjectKind = 'subagent';
        }
    }

    const measuredModel = usage.lastModelUsage?.model || usage.model || null;
    const limitModel = usage.tokenUsageSource === 'planner' && usage.lastModelUsage?.model
        ? usage.lastModelUsage.model
        : (usage.model || measuredModel || '');
    const limits = limitModel ? resolveModelContextLimits(limitModel) : null;

    // Preserve explicit live/custom/verified limits; fall back to usage.contextLimit if model is unknown
    let compactionLimit = limits?.compactionLimit ?? null;
    let compactionProv: ObservationLimitProvenance = limits
        ? mapCatalogProvenanceToObservation(limits.compactionLimitProvenance)
        : 'unavailable';
    if (compactionLimit === null && !limits?.isNativeOnly && usage.contextLimit > 0) {
        compactionLimit = usage.contextLimit;
        compactionProv = 'model_guess';
    }
    const nativeLimit = limits?.nativeLimit ?? null;
    const nativeProv: ObservationLimitProvenance = limits
        ? mapCatalogProvenanceToObservation(limits.nativeLimitProvenance)
        : 'unavailable';

    const breakdown = options?.breakdown ?? (usage === currentUsage ? lastContextBreakdown : null);
    const pendingCompaction = breakdown?.measurementState === 'estimated_post_compaction';
    const hasBreakdownTokens = !!breakdown && breakdown.usedTokens > 0;
    const usedTokens = (hasBreakdownTokens || pendingCompaction) ? breakdown.usedTokens : usage.contextUsed;
    const isZeroStepFresh = usage.stepCount === 0
        && usage.contextUsed === 0
        && !usage.lastModelUsage
        && !usage.hasGaps;
    const isSuffixRecovered = Boolean((usage as { suffixRecovered?: boolean } | null | undefined)?.suffixRecovered);
    const hasBreakdownMeasured = Boolean(breakdown?.measurementState === 'measured' && breakdown.usedTokens > 0);
    const hasGmEnhanced = Boolean(
        (options?.gmEnhanced && usage.contextUsed > 0)
        || (subjectCascadeId && gmEnhancedCascadeIds.has(subjectCascadeId) && usage.contextUsed > 0 && !usage.lastModelUsage),
    );
    const hasValidCurrentMeasurement = Boolean(
        (isSuffixRecovered && (usage.lastModelUsage || usage.postCompactionPending || usage.contextUsed > 0) && usedTokens > 0)
        || hasBreakdownMeasured
        || hasGmEnhanced,
    );
    const isIncomplete = Boolean(
        (pendingCompaction && usedTokens <= 0)
        || (usage.hasGaps && !hasValidCurrentMeasurement)
        || (!isZeroStepFresh && usedTokens <= 0 && !usage.lastModelUsage),
    );

    let tokenSource: ContextTokenSource;
    if (isZeroStepFresh) {
        tokenSource = 'zero_step_fresh';
    } else if (isIncomplete) {
        tokenSource = 'unavailable';
    } else if (hasBreakdownTokens) {
        tokenSource = breakdown.measurementState === 'measured' ? 'gm_usage' : 'breakdown_buckets';
    } else if (usage.lastModelUsage) {
        tokenSource = 'tracker_usage';
    } else if (options?.gmEnhanced) {
        tokenSource = 'gm_usage';
    } else if (usage.isEstimated) {
        tokenSource = 'step_estimate';
    } else {
        tokenSource = 'tracker_usage';
    }

    const summary = !subjectCascadeId || isZeroStepFresh ? null
        : options?.summary !== undefined ? options.summary
        : typeof gmTracker !== 'undefined' ? gmTracker.getUiSummary('readonly') : lastGMSummary;
    const conversation = summary?.conversations.find(c => c.cascadeId === subjectCascadeId);
    const speedMode = sharedAppSettings.speedMetricMode;
    const obsNowMs = options?.nowMs ?? Date.now();
    const speedInfo = isZeroStepFresh
        ? { tps: null, scope: 'none' as const, callId: null, metric: null }
        : computeScopedConversationSpeed(conversation, speedMode, usage.status === CascadeStatus.RUNNING);
    latestSpeedMetric = speedInfo.metric;
    if (!isZeroStepFresh && subjectCascadeId) {
        const convCalls = conversation?.calls ?? [];
        const ttlKey = {
            account: cachedUserInfo?.email || currentAccountEmail || 'default',
            backend: cachedLsInfo ? getLsAuthority(cachedLsInfo) : 'default',
            conversation: subjectCascadeId,
            model: measuredModel || 'unknown',
            branch: usage.branchName || 'main',
        };
        const latestCall = convCalls.length > 0 ? convCalls[convCalls.length - 1] : null;
        let measured: { inputTokens?: number; cacheReadTokens?: number; cacheCreationTokens?: number; cacheTelemetryAvailable?: boolean } | null = null;
        if (latestCall) {
            const callMs = latestCall.createdAt ? Date.parse(latestCall.createdAt) : NaN;
            const eventMs = Number.isFinite(callMs) && callMs > 0 ? callMs : obsNowMs;
            const callKey = `${subjectCascadeId}|${latestCall.executionId || ''}|${latestCall.createdAt || ''}|${convCalls.length}`;
            const explicitAvail = (latestCall as { cacheTelemetryAvailable?: boolean }).cacheTelemetryAvailable;
            const cacheTelemetryAvailable = explicitAvail === false
                ? false
                : (explicitAvail === true
                    || typeof latestCall.cacheReadTokens === 'number'
                    || typeof latestCall.cacheCreationTokens === 'number');
            measured = {
                inputTokens: latestCall.inputTokens,
                cacheReadTokens: latestCall.cacheReadTokens,
                cacheCreationTokens: latestCall.cacheCreationTokens,
                cacheTelemetryAvailable,
            };
            if (callKey !== lastRecordedCacheTtlCallKey) {
                lastRecordedCacheTtlCallKey = callKey;
                promptCacheTtlTracker.recordEvent({
                    key: ttlKey,
                    eventMs,
                    measured,
                    modelConfirmed: Boolean(measuredModel),
                    branchConfirmed: Boolean(usage.branchName),
                });
            }
        }
        latestPromptCacheTtl = promptCacheTtlTracker.evaluate({ key: ttlKey, nowMs: obsNowMs, measured });
    } else {
        latestPromptCacheTtl = null;
    }
    if (typeof statusBar !== 'undefined') {
        statusBar.setPromptCacheTtl(latestPromptCacheTtl);
    }
    const cost = conversation?.calls.length
        ? sessionCosts(conversation.calls, pricingStore?.getCustom() ?? {}, sharedAppSettings.orchestratorPricingMode).sessionCostUsd
        : 0;
    const scopedCost = cost > 0 ? cost : null;

    const extraThresholds = limits?.compactionThreshold && limits.compactionThreshold > 0
        ? [{ id: 'checkpointer_trigger', label: 'Compaction trigger', tokens: limits.compactionThreshold }]
        : undefined;

    const observation = buildPublishedMonitorObservation({
        backendEpoch,
        windowId,
        rootCascadeId,
        subjectCascadeId,
        subjectKind,
        selectionRevision: windowSelectionState.selectionRevision,
        dataRevision,
        measuredModel,
        tokenSource,
        usedTokens: isIncomplete ? null : usedTokens,
        compactionLimit,
        compactionLimitProvenance: compactionProv,
        nativeLimit,
        nativeLimitProvenance: nativeProv,
        requestedBasis: sharedAppSettings.contextPctBasis,
        speedMode,
        speedSampleScope: speedInfo.scope,
        speedCallId: speedInfo.callId,
        displaySpeedTps: speedInfo.tps,
        isZeroStepFresh,
        isIncomplete,
        sessionCostUsd: scopedCost,
        extraThresholds,
        observedAtMs: options?.nowMs ?? Date.now(),
    });
    lastPublishedObservation = observation;
    return observation;
}

function clampNum(value: number, min: number, max: number): number {
    return Math.min(Math.max(value, min), max);
}

function inferIdeSubscriptionPlan(
    rawPlan: unknown,
    monthlyFee: number | null,
): SubscriptionPlanPresetId {
    return normalizeSubscriptionPlanId(rawPlan, monthlyFee);
}

function getIdeExtensionVersion(): string {
    const raw = (extensionContext?.extension?.packageJSON as { version?: unknown } | undefined)?.version;
    return resolveRuntimeVersion({
        explicitVersion: typeof raw === 'string' && raw.trim() ? raw.trim() : null,
    });
}

const VSCODE_TO_APP_SETTING_MAP: ReadonlyArray<{
    vscodeKey: string;
    appKey: keyof AppSettings;
}> = [
    { vscodeKey: 'pollingInterval', appKey: 'pollingInterval' },
    { vscodeKey: 'quotaNotificationThreshold', appKey: 'quotaNotificationThreshold' },
    { vscodeKey: 'statusBar.showContext', appKey: 'showContext' },
    { vscodeKey: 'statusBar.showQuota', appKey: 'showQuota' },
    { vscodeKey: 'statusBar.showResetCountdown', appKey: 'showResetCountdown' },
    { vscodeKey: 'statusBar.showAiCredits', appKey: 'showAiCredits' },
    { vscodeKey: 'statusBar.showSpeed', appKey: 'showSpeed' },
    { vscodeKey: 'statusBar.showCacheHit', appKey: 'showCacheHit' },
    { vscodeKey: 'statusBar.showSessionCost', appKey: 'showSessionCost' },
    { vscodeKey: 'statusBar.tooltipDensity', appKey: 'tooltipDensity' },
    { vscodeKey: 'showModelInternalId', appKey: 'showModelInternalId' },
    { vscodeKey: 'activity.maxRecentSteps', appKey: 'activityMaxRecentSteps' },
    { vscodeKey: 'activity.maxArchives', appKey: 'activityMaxArchives' },
    { vscodeKey: 'orchestratorPricingMode', appKey: 'orchestratorPricingMode' },
    { vscodeKey: 'displayCurrency', appKey: 'displayCurrency' },
    { vscodeKey: 'customFxRate', appKey: 'customFxRate' },
    { vscodeKey: 'customFxCurrency', appKey: 'customFxCurrency' },
    { vscodeKey: 'subscriptionMonthlyFee', appKey: 'subscriptionMonthlyFee' },
    { vscodeKey: 'subscriptionCurrency', appKey: 'subscriptionCurrency' },
    { vscodeKey: 'calendarRetentionDays', appKey: 'calendarRetentionDays' },
    { vscodeKey: 'autoCheckUpdates', appKey: 'autoCheckUpdates' },
    { vscodeKey: 'showNativeHudBar', appKey: 'showNativeHudBar' },
    { vscodeKey: 'nativeHudAutoHideOnOverview', appKey: 'nativeHudAutoHideOnOverview' },
    { vscodeKey: 'showPanelHoverTooltips', appKey: 'showPanelHoverTooltips' },
    ...PANEL_APPEARANCE_KEYS.map(key => ({ vscodeKey: key, appKey: key })),
    { vscodeKey: 'contextPctBasis', appKey: 'contextPctBasis' },
    { vscodeKey: 'speedMetricMode', appKey: 'speedMetricMode' },
    { vscodeKey: 'quotaWindowMode', appKey: 'quotaWindowMode' },
    { vscodeKey: 'quotaDirectionMode', appKey: 'quotaDirectionMode' },
    { vscodeKey: 'showQuotaValue', appKey: 'showQuotaValue' },
    { vscodeKey: 'statusBar.showQuotaValue', appKey: 'statusBarShowQuotaValue' },
    { vscodeKey: 'providers.enableClaudeCode', appKey: 'enableClaudeCode' },
    { vscodeKey: 'providers.enableCodex', appKey: 'enableCodex' },
    { vscodeKey: 'providers.claudeUsageApi', appKey: 'claudeUsageApiEnabled' },
    { vscodeKey: 'providers.claudeHomeDir', appKey: 'claudeHomeDir' },
    { vscodeKey: 'providers.codexHomeDir', appKey: 'codexHomeDir' },
    { vscodeKey: 'plans.dir', appKey: 'plansDir' },
    { vscodeKey: 'plans.defaultPlanner', appKey: 'planDefaultPlanner' },
    { vscodeKey: 'plans.defaultImplementer', appKey: 'planDefaultImplementer' },
    { vscodeKey: 'plans.defaultReviewer', appKey: 'planDefaultReviewer' },
    { vscodeKey: 'plans.cliRunnerEnabled', appKey: 'planCliRunnerEnabled' },
];

// A host notification can precede or follow completion of update(). Only
// suppress our own values, so an unrelated IDE edit still reaches the store.
const displayMirrors = new Map<string, Set<unknown>>();

async function mirrorIdeSetting(cfg: vscode.WorkspaceConfiguration, key: string, value: unknown): Promise<void> {
    if (!isPanelAppearanceKey(key)) {
        return cfg.update(key, value, vscode.ConfigurationTarget?.Global);
    }
    if (displayMirrors.has(key)) { return; }
    const sent = new Set<unknown>();
    displayMirrors.set(key, sent);
    try {
        // The same key may be superseded by the App during an IDE write.
        // Finish that write first, then mirror the newest value in order.
        do {
            value = sharedAppSettings[key];
            sent.add(value);
            await cfg.update(key, value, vscode.ConfigurationTarget?.Global);
        } while (!disposed && displayMirrors.get(key) === sent && value !== sharedAppSettings[key]);
    } finally {
        if (displayMirrors.get(key) === sent) { displayMirrors.delete(key); }
    }
}

function mirrorVscodeKeysFromAppSettings(
    prev: AppSettings | null,
    next: AppSettings,
    nextPlan: SubscriptionPlanPresetId,
    prevPlan: SubscriptionPlanPresetId,
    initialDiskKeys?: ReadonlySet<string>,
): void {
    // null reads shared defaults without binding the mirror to an editor's folder.
    const cfg = vscode.workspace.getConfiguration('anticlaudex', null);
    if (typeof cfg.update !== 'function') { return; }

    const updates: Array<[string, unknown]> = [];
    const hasExplicitUserConfig = (key: string): boolean => {
        if (typeof cfg.inspect !== 'function') { return false; }
        const info = cfg.inspect(key);
        return Boolean(
            info && (
                info.globalValue !== undefined
                || info.workspaceValue !== undefined
                || info.workspaceFolderValue !== undefined
            ),
        );
    };
    for (const { vscodeKey, appKey } of VSCODE_TO_APP_SETTING_MAP) {
        const shouldMirror = prev
            ? prev[appKey] !== next[appKey]
            : Boolean(initialDiskKeys && initialDiskKeys.has(appKey));
        if (!shouldMirror) { continue; }
        // On passive startup hydration (`prev === null`), never overwrite an explicit user/workspace VS Code setting!
        if (!prev && hasExplicitUserConfig(vscodeKey)) { continue; }
        const currentVal = cfg.get(vscodeKey);
        if (currentVal !== next[appKey]) {
            updates.push([vscodeKey, next[appKey]]);
        }
    }
    const shouldMirrorPlan = prev
        ? prevPlan !== nextPlan
        : Boolean(initialDiskKeys && initialDiskKeys.has('subscriptionPlan'));
    if (shouldMirrorPlan && (prev || !hasExplicitUserConfig('subscriptionPlan')) && cfg.get('subscriptionPlan') !== nextPlan) {
        updates.push(['subscriptionPlan', nextPlan]);
    }
    if (updates.length === 0) { return; }

    pendingConfigSyncCount++;
    void Promise.allSettled(
        updates.map(([k, v]) => mirrorIdeSetting(cfg, k, v)),
    ).finally(() => {
        pendingConfigSyncCount = Math.max(0, pendingConfigSyncCount - 1);
    });
}

function hydrateSharedAppSettingsFromDisk(initialLoad: boolean): {
    changed: boolean;
    prevSettings: AppSettings | null;
} {
    if (!durableState || !durableFileGlobalState) {
        return { changed: false, prevSettings: lastSyncedDiskAppSettings };
    }
    const prevSettings = lastSyncedDiskAppSettings ? { ...lastSyncedDiskAppSettings } : null;
    const prevPlan = sharedSubscriptionPlan;
    const rawDisk = durableFileGlobalState.get<Record<string, unknown> | null>('appSettings', null);
    const hasRawDiskObj = Boolean(rawDisk && typeof rawDisk === 'object' && !Array.isArray(rawDisk));
    const diskNormalized = durableState.getAppSettings();
    const cfg = vscode.workspace.getConfiguration('anticlaudex', null);
    const configuredAppearance = panelAppearanceSettings(
        Object.fromEntries(PANEL_APPEARANCE_KEYS.map(key => [key, cfg.get(key)])),
    );
    const appearance = panelAppearanceSettings(rawDisk, configuredAppearance);
    if (initialLoad) {
        // An existing v1 settings object may predate these keys. Import only non-default IDE choices.
        const missing = PANEL_APPEARANCE_KEYS.filter(key =>
            rawDisk?.[key] === undefined && appearance[key] !== DEFAULT_APP_SETTINGS[key]);
        if (missing.length) {
            void durableState.patchAppSettingsWithReceipt(Object.fromEntries(missing.map(key => [key, appearance[key]])));
        }
    }

    // Reconcile orchestratorPricingMode between appSettings and PricingStore
    const explicitDiskOrch = hasRawDiskObj ? rawDisk!.orchestratorPricingMode : undefined;
    const resolvedOrchMode: OrchestratorPricingMode = (explicitDiskOrch === 'mapped' || explicitDiskOrch === 'strict')
        ? explicitDiskOrch
        : (pricingStore ? pricingStore.getOrchestratorPricingMode() : normalizeOrchestratorPricingMode(cfg.get('orchestratorPricingMode', 'mapped')));
    if (pricingStore && pricingStore.getOrchestratorPricingMode() !== resolvedOrchMode) {
        pricingStore.setOrchestratorPricingModeSync(resolvedOrchMode);
    }

    // Reconcile lockToMainAgent via single-time legacy migration guard:
    // once `legacyLockMigrated === true`, legacy top-level `lockToMainAgent` NEVER overrides appSettings!
    const migratedLock = durableState.resolveMigratedLegacyLock();
    const resolvedLock = migratedLock.lockToMainAgent;
    lockToMainAgent = resolvedLock;
    windowSelectionState = {
        ...windowSelectionState,
        lockToMainAgent: resolvedLock,
        lockedRootId: resolvedLock ? windowSelectionState.lockedRootId : null,
    };
    if (!resolvedLock) {
        lockedMainCascadeId = null;
    }

    // Respect explicit disk ideShowNativeHudBar / showNativeHudBar; otherwise preserve IDE's default false / prior value
    const explicitDiskIdeHud = hasRawDiskObj && typeof rawDisk!.ideShowNativeHudBar === 'boolean'
        ? rawDisk!.ideShowNativeHudBar
        : (hasRawDiskObj && typeof rawDisk!.showNativeHudBar === 'boolean'
            ? rawDisk!.showNativeHudBar
            : undefined);
    const resolvedNativeHud = explicitDiskIdeHud !== undefined
        ? explicitDiskIdeHud
        : (prevSettings ? prevSettings.ideShowNativeHudBar : cfg.get<boolean>('showNativeHudBar', false));

    const persistedPlan = durableFileGlobalState.get<string>('subscriptionPlan', '');
    const rawDiskPlan = hasRawDiskObj && typeof rawDisk!.subscriptionPlan === 'string' && rawDisk!.subscriptionPlan.trim()
        ? rawDisk!.subscriptionPlan.trim()
        : '';
    const nextPlan = inferIdeSubscriptionPlan(
        rawDiskPlan || persistedPlan || (initialLoad ? cfg.get<string>('subscriptionPlan', 'none') : ''),
        diskNormalized.subscriptionMonthlyFee,
    );

    const storedProviderPrefs = readStoragePrefs()?.providerPrefs ?? {};
    const providerOverlay = {
        enableClaudeCode: storedProviderPrefs.enableClaudeCode ?? cfg.get<boolean>('providers.enableClaudeCode', diskNormalized.enableClaudeCode !== false),
        enableCodex: storedProviderPrefs.enableCodex ?? cfg.get<boolean>('providers.enableCodex', diskNormalized.enableCodex !== false),
        claudeUsageApiEnabled: storedProviderPrefs.claudeUsageApiEnabled ?? cfg.get<boolean>('providers.claudeUsageApi', diskNormalized.claudeUsageApiEnabled === true),
        claudeHomeDir: storedProviderPrefs.claudeHomeDir ?? cfg.get<string>('providers.claudeHomeDir', diskNormalized.claudeHomeDir ?? ''),
        codexHomeDir: storedProviderPrefs.codexHomeDir ?? cfg.get<string>('providers.codexHomeDir', diskNormalized.codexHomeDir ?? ''),
        dashboardProviderFilter: storedProviderPrefs.dashboardProviderFilter ?? diskNormalized.dashboardProviderFilter ?? 'all',
    };

    const nextSettings: AppSettings = {
        ...diskNormalized,
        ...appearance,
        ...(activeStorageMode === 'shared' ? providerOverlay : {
            enableClaudeCode: storedProviderPrefs.enableClaudeCode ?? diskNormalized.enableClaudeCode,
            enableCodex: storedProviderPrefs.enableCodex ?? diskNormalized.enableCodex,
            claudeUsageApiEnabled: storedProviderPrefs.claudeUsageApiEnabled ?? diskNormalized.claudeUsageApiEnabled,
            claudeHomeDir: storedProviderPrefs.claudeHomeDir ?? diskNormalized.claudeHomeDir,
            codexHomeDir: storedProviderPrefs.codexHomeDir ?? diskNormalized.codexHomeDir,
            dashboardProviderFilter: storedProviderPrefs.dashboardProviderFilter ?? diskNormalized.dashboardProviderFilter,
        }),
        lockToMainAgent: resolvedLock,
        legacyLockMigrated: diskNormalized.legacyLockMigrated || migratedLock.needsMigrationPersist,
        orchestratorPricingMode: resolvedOrchMode,
        subscriptionPlan: nextPlan,
        showNativeHudBar: resolvedNativeHud,
        ideShowNativeHudBar: resolvedNativeHud,
        showPanelHoverTooltips: typeof rawDisk?.showPanelHoverTooltips === 'boolean'
            ? diskNormalized.showPanelHoverTooltips
            : cfg.get<boolean>('showPanelHoverTooltips', true),
    };

    // On initial load when DurableState has no appSettings yet, seed from VS Code config
    if (initialLoad && !hasRawDiskObj) {
        const seeded = normalizeAppSettings({
            ...appearance,
            ...providerOverlay,
            pollingInterval: cfg.get<number>('pollingInterval', 5),
            quotaNotificationThreshold: cfg.get<number>('quotaNotificationThreshold', 20),
            showContext: cfg.get<boolean>('statusBar.showContext', true),
            showQuota: cfg.get<boolean>('statusBar.showQuota', true),
            showResetCountdown: cfg.get<boolean>('statusBar.showResetCountdown', true),
            showAiCredits: cfg.get<boolean>('statusBar.showAiCredits', true),
            showSpeed: cfg.get<boolean>('statusBar.showSpeed', false),
            showCacheHit: cfg.get<boolean>('statusBar.showCacheHit', false),
            showSessionCost: cfg.get<boolean>('statusBar.showSessionCost', false),
            tooltipDensity: parseTooltipDensity(cfg.get('statusBar.tooltipDensity', 'auto')),
            showModelInternalId: cfg.get<boolean>('showModelInternalId', false),
            activityMaxRecentSteps: cfg.get<number>('activity.maxRecentSteps', 100),
            activityMaxArchives: cfg.get<number>('activity.maxArchives', 20),
            orchestratorPricingMode: cfg.get<string>('orchestratorPricingMode', resolvedOrchMode),
            displayCurrency: cfg.get<string>('displayCurrency', 'USD'),
            customFxRate: cfg.get<number | null>('customFxRate', null),
            subscriptionPlan: cfg.get<string>('subscriptionPlan', 'none'),
            subscriptionMonthlyFee: cfg.get<number | null>('subscriptionMonthlyFee', null),
            subscriptionCurrency: cfg.get<string>('subscriptionCurrency', 'USD'),
            calendarRetentionDays: cfg.get<number>('calendarRetentionDays', 400),
            autoCheckUpdates: cfg.get<boolean>('autoCheckUpdates', true),
            showNativeHudBar: cfg.get<boolean>('showNativeHudBar', false),
            ideShowNativeHudBar: cfg.get<boolean>('showNativeHudBar', false),
            nativeHudAutoHideOnOverview: cfg.get<boolean>('nativeHudAutoHideOnOverview', true),
            showPanelHoverTooltips: cfg.get<boolean>('showPanelHoverTooltips', true),
            contextPctBasis: cfg.get<string>('contextPctBasis', 'compaction'),
            speedMetricMode: cfg.get<string>('speedMetricMode', 'decode'),
            quotaWindowMode: cfg.get<string>('quotaWindowMode', '5h'),
            quotaDirectionMode: cfg.get<string>('quotaDirectionMode', 'remaining'),
            showQuotaValue: cfg.get<boolean>('showQuotaValue', false),
            statusBarShowQuotaValue: cfg.get<boolean>('statusBar.showQuotaValue', false),
            customFxCurrency: cfg.get<string | null>('customFxCurrency', null),
            lockToMainAgent: resolvedLock,
            legacyLockMigrated: migratedLock.needsMigrationPersist,
        });
        sharedCdpOverlayFontSize = normalizeCdpOverlayFontSize(
            durableFileGlobalState.get<unknown>('cdpOverlayFontSize', cfg.get<string>('cdpOverlayFontSize', 'normal')),
        );
        sharedCdpOverlayHighContrast = Boolean(
            durableFileGlobalState.get<boolean>('cdpOverlayHighContrast', cfg.get<boolean>('cdpOverlayHighContrast', false)),
        );
        sharedAppSettings = seeded;
        sharedSubscriptionPlan = seeded.subscriptionPlan;
        lastSyncedDiskAppSettings = { ...seeded };
        hasHydratedSharedSettings = true;
        return { changed: false, prevSettings };
    }

    sharedCdpOverlayFontSize = normalizeCdpOverlayFontSize(
        durableFileGlobalState.get<unknown>('cdpOverlayFontSize', cfg.get<string>('cdpOverlayFontSize', sharedCdpOverlayFontSize)),
    );
    sharedCdpOverlayHighContrast = Boolean(
        durableFileGlobalState.get<boolean>('cdpOverlayHighContrast', cfg.get<boolean>('cdpOverlayHighContrast', sharedCdpOverlayHighContrast)),
    );
    const changed = !prevSettings || JSON.stringify(prevSettings) !== JSON.stringify(nextSettings) || prevPlan !== nextPlan;
    sharedAppSettings = nextSettings;
    sharedSubscriptionPlan = nextPlan;
    lastSyncedDiskAppSettings = { ...nextSettings };
    hasHydratedSharedSettings = true;

    // Hydrate update status view from persisted lastUpdateCheck using version-aware comparison
    if (nextSettings.lastUpdateCheck) {
        const luc = nextSettings.lastUpdateCheck;
        const currentVersion = getIdeExtensionVersion();
        const updateAvailable = isUpdateAvailableForVersion(luc, currentVersion);
        if (!lastUpdateStatusView || (luc.checkedAt && (!lastUpdateStatusView.checkedAt || luc.checkedAt > lastUpdateStatusView.checkedAt))) {
            lastUpdateStatusView = {
                currentVersion,
                latestVersion: luc.latestVersion ?? null,
                updateAvailable,
                hasUpdate: updateAvailable,
                status: luc.error ? 'error' : (updateAvailable ? 'update_available' : 'up_to_date'),
                checkedAt: luc.checkedAt,
                releaseUrl: luc.releaseUrl ?? null,
                releaseNotesSummary: luc.releaseNotesSummary ?? null,
                error: luc.error ?? null,
            };
        }
    }

    if (initialLoad && hasRawDiskObj) {
        const presentKeys = new Set<string>(Object.keys(rawDisk!));
        if (explicitDiskOrch === 'mapped' || explicitDiskOrch === 'strict' || pricingStore) {
            presentKeys.add('orchestratorPricingMode');
        }
        if (persistedPlan) {
            presentKeys.add('subscriptionPlan');
        }
        mirrorVscodeKeysFromAppSettings(null, nextSettings, nextPlan, prevPlan, presentKeys);
    } else if (!initialLoad && changed) {
        mirrorVscodeKeysFromAppSettings(prevSettings, nextSettings, nextPlan, prevPlan);
    }

    return { changed, prevSettings };
}

// A silent reload (or our own publication) can consume the disk change before
// the next poll. Keep appearance current even with paused or absent telemetry.
function syncIdeAppearance(): void {
    if (disposed || !durableState || !statusBar) { return; }
    const profile = durableState.getPaletteProfile();
    if (confirmedPalette?.rev !== profile.rev) { confirmedPalette = paletteView(profile); }
    const appearance = panelAppearanceSettings(sharedAppSettings);
    if (statusBar.setThemePreferences({ ...appearance, paletteView: confirmedPalette })) {
        syncMonitorPanelPalette(confirmedPalette, appearance);
    }
}

/**
 * Check whether the shared DurableState file was modified externally (e.g. by
 * Antigravity App Sidecar or another IDE window) and re-hydrate all shared
 * state in-place without restarting the extension.
 */
export function syncFromDurableStateIfChanged(refreshUi = true): boolean {
    const finishSync = startPhase('external');
    try {
        if (!durableState || !durableFileGlobalState) { return false; }
        const reloaded = durableState.reloadIfChanged();
        if (!durableState.isSnapshotStale()) {
            lastStorageRefreshOkAtMs = Date.now();
        }
        if (!reloaded) {
            syncIdeAppearance();
            return false;
        }

        mergeDiskQuotaRunwaysIntoIdeTracker();
        quotaCapCoordinator.reconcileFromDurableState(durableState);
        recoveryBriefTracker.restoreDismissedKeys(
            durableFileGlobalState.get<string[]>('dismissedRecoveryBriefKeys', []),
        );

        if (pricingStore) {
            pricingStore.init(durableGlobalState);
        }

        const { prevSettings } = hydrateSharedAppSettingsFromDisk(false);
        syncIdeAppearance();

        if (dailyStore) {
            dailyStore.init(durableGlobalState, { maxDays: sharedAppSettings.calendarRetentionDays });
            dailyStore.setMaxDays(sharedAppSettings.calendarRetentionDays);
        }

    restoreAccountSnapshots();
    restoreBillingDays();

    if (dailyLedger) {
        dailyLedger = dailyLedger.withMergedState(durableFileGlobalState.get<DailyLedgerState | undefined>('dailyLedgerState', undefined));
    }

    // Apply live runtime side effects
    setShowModelShortId(sharedAppSettings.showModelInternalId);
    if (activityTracker) {
        activityTracker.updateConfig({
            maxRecentSteps: sharedAppSettings.activityMaxRecentSteps,
            maxArchives: sharedAppSettings.activityMaxArchives,
        });
    }
    if (prevSettings && prevSettings.pollingInterval !== sharedAppSettings.pollingInterval) {
        baseIntervalMs = Math.max(1, sharedAppSettings.pollingInterval) * 1000;
        currentIntervalMs = baseIntervalMs;
        if (!disposed) { restartPolling(); }
    }

    if (refreshUi) {
        if (typeof statusBar !== 'undefined') {
            applyDisplayPrefs();
            if (currentUsage) {
                const obs = buildIdePublishedObservation(currentUsage, { bumpRevision: true });
                statusBar.update(currentUsage, obs);
            }
            syncStatusBarTelemetry(true);
        }
        if (isMonitorPanelVisible()) {
            updateMonitorPanel(makePanelPayload());
            syncMonitorPanelSettings();
        }
    }
    return true;
    } finally {
        finishSync();
    }
}

/** Alias exported for webview-panel.ts & external callers. */
export const syncDurableStateFromDisk = syncFromDurableStateIfChanged;

export const MONITOR_COMMAND_DESTINATIONS: ReadonlySet<string> = new Set([
    'overview',
    'requests',
    'gm',
    'gmdata',
    'gm-data',
    'activity',
    'sessions',
    'chats',
    'chat-history',
    'context',
    'calendar',
    'usage',
    'cost',
    'pricing',
    'quotas',
    'models',
    'profile',
    'account',
    'accounts',
    'settings',
    'about',
    ...Object.keys(ROUTE_MAP),
]);

/**
 * Verified IDE host helper for Drawer 3 (`ctxtext`) live-disk read-only context inspection (`TOS-06b`).
 */
export function inspectIdeContextText(
    targetPath: string,
    options: {
        sessionId?: string;
        title?: string;
        metadataLabel?: string;
        continuationToken?: string | null;
        mediaType?: 'text' | 'image';
        privacyMasked?: boolean;
        extraAllowedRoots?: readonly string[];
    } = {},
): CtxtextPageResult | CtxtextImageInspectionResult {
    const masked = Boolean(options.privacyMasked);
    const home = os.homedir();
    const wsRoots = (vscode.workspace.workspaceFolders ?? [])
        .map(f => f.uri?.fsPath)
        .filter((p): p is string => typeof p === 'string' && p.length > 0);
    const allowedRoots = [
        ...wsRoots,
        path.join(home, '.gemini'),
        path.join(home, '.agents'),
        ...(options.extraAllowedRoots ?? []),
    ];
    const principal = {
        principalScope: 'ide_webview' as const,
        verifiedPrincipalId: 'ide:anticlaudex',
        sessionId: options.sessionId?.trim() || 'ide-panel-session',
        allowedRoots,
        privacyMasked: masked,
    };
    const isImage = options.mediaType === 'image' || /\.(?:png|jpe?g|webp|gif)$/i.test(targetPath);
    if (isImage) {
        return inspectLocalImageTransient({ principal, targetPath });
    }
    if (masked) {
        const err = new Error('Context text inspection disabled while Privacy Mask is active') as Error & {
            code?: string;
            headers?: Readonly<Record<string, string>>;
        };
        err.code = 'ERR_PRIVACY_MASKED';
        err.headers = NO_STORE_HEADERS;
        throw err;
    }
    return inspectContextFileReadOnly({
        principal,
        targetPath,
        title: options.title,
        metadataLabel: options.metadataLabel,
        continuationToken: options.continuationToken ?? null,
    });
}

/**
 * Normalize the argument passed to `antigravity-context-monitor.showDetails`
 * (including hover tooltip command URIs, array-wrapped command args, and object payloads)
 * while accepting ALL canonical and legacy tab destinations.
 */
export function resolveMonitorCommandDestination(destination: unknown): string {
    let raw: unknown = destination;
    if (Array.isArray(raw)) {
        raw = raw[0];
    }
    if (raw && typeof raw === 'object') {
        const rec = raw as Record<string, unknown>;
        raw = rec.tab ?? rec.destination ?? rec.initialTab ?? '';
    }
    if (typeof raw !== 'string') {
        return 'overview';
    }
    const normalized = raw.trim().toLowerCase().replace(/^#(?:tab-)?/, '');
    if (normalized && MONITOR_COMMAND_DESTINATIONS.has(normalized)) {
        return normalized;
    }
    return 'overview';
}

export function isSharedAppSettingsHydrated(): boolean {
    return Boolean(durableState && hasHydratedSharedSettings);
}

export function getSharedAppSettings(): AppSettings & { subscriptionPlan: SubscriptionPlanPresetId } {
    return { ...sharedAppSettings, subscriptionPlan: sharedSubscriptionPlan };
}

function makeMemoryCommittedReceipt(): DurableStateCommitReceipt {
    return {
        committed: true,
        revision: 0,
        pendingRevision: 0,
        status: 'committed',
        retryScheduled: false,
    };
}

export async function flushDurableState(): Promise<DurableStateCommitReceipt> {
    if (!durableState) {
        return makeMemoryCommittedReceipt();
    }
    return durableState.flush();
}

// A patch returns the settings captured before its debounced save. Another
// writer can commit while we await that receipt, even for a different key.
// Consume external changes normally, then use the live merged settings.
function acceptCommittedSettings(): void {
    if (syncFromDurableStateIfChanged(false)) { return; }
    sharedAppSettings = durableState.getAppSettings();
    lastSyncedDiskAppSettings = { ...sharedAppSettings };
}

export async function setSharedOrchestratorPricingMode(
    mode: OrchestratorPricingMode,
): Promise<{ ok: boolean; committed: boolean; receipt: DurableStateCommitReceipt; error?: string }> {
    const validated = validateOrchestratorPricingMode(mode);
    const normalized = validated.ok ? validated.value : normalizeOrchestratorPricingMode(mode);
    sharedAppSettings.orchestratorPricingMode = normalized;
    const pStore = pricingStore ? pricingStore.setOrchestratorPricingMode(normalized) : undefined;
    let receipt: DurableStateCommitReceipt = makeMemoryCommittedReceipt();
    if (durableState) {
        const writeRes = await durableState.patchAppSettingsWithReceipt({ orchestratorPricingMode: normalized });
        const flushReceipt = await durableState.flush();
        receipt = flushReceipt.committed ? writeRes.receipt : flushReceipt;
        if (receipt.committed && flushReceipt.committed) {
            acceptCommittedSettings();
        } else {
            log(`[DurableState] Failed to commit orchestratorPricingMode: ${flushReceipt.status}`);
        }
    }
    if (pStore) { await pStore; }
    if (!receipt.committed) {
        syncStatusBarTelemetry(true);
        return {
            ok: false,
            committed: false,
            receipt,
            error: receipt.error || 'Failed to persist orchestratorPricingMode to disk',
        };
    }
    const cfg = vscode.workspace.getConfiguration('anticlaudex');
    if (typeof cfg.update === 'function') {
        pendingConfigSyncCount++;
        try {
            await cfg.update('orchestratorPricingMode', normalized, vscode.ConfigurationTarget?.Global);
        } finally {
            pendingConfigSyncCount = Math.max(0, pendingConfigSyncCount - 1);
        }
    }
    syncStatusBarTelemetry(true);
    return { ok: true, committed: true, receipt };
}

export async function updateSharedAppSetting(
    key: string,
    value: unknown,
    expectedCurrency?: unknown,
): Promise<{ ok: boolean; normalizedKey: string; committed?: boolean; receipt?: DurableStateCommitReceipt; error?: string }> {
    const cleanKey = key.trim();
    const patch: Partial<AppSettings> = {};
    let normalizedKey = cleanKey;
    let vscodeMirrorKey: string | undefined;
    let vscodeMirrorValue: unknown;
    let mirrorPlan: SubscriptionPlanPresetId | undefined;
    let refreshObservation = false;
    let refreshProviders = false;

    switch (cleanKey) {
        case 'themeMode':
        case 'autoThemePair':
        case 'a11yPatternOverlay':
        case 'copyRegister':
            if (!isPanelAppearanceValue(cleanKey, value)) {
                return { ok: false, normalizedKey: cleanKey, error: `Invalid ${cleanKey}` };
            }
            Object.assign(patch, { [cleanKey]: value });
            vscodeMirrorKey = cleanKey;
            vscodeMirrorValue = value;
            break;
        case 'appComposerRingEnabled':
        case 'appTopBarEnabled':
            if (typeof value !== 'boolean') {
                return { ok: false, normalizedKey: cleanKey, error: `Expected boolean for ${cleanKey}` };
            }
            patch[cleanKey] = value;
            break;
        case 'appShowNativeHudBar':
            patch.appShowNativeHudBar = Boolean(value);
            break;
        case 'appOnboardingDismissed':
            patch.appOnboardingDismissed = Boolean(value);
            break;
        case 'ideShowNativeHudBar':
        case 'showNativeHudBar':
            patch.ideShowNativeHudBar = Boolean(value);
            patch.showNativeHudBar = Boolean(value);
            vscodeMirrorKey = 'showNativeHudBar';
            vscodeMirrorValue = patch.ideShowNativeHudBar;
            break;
        case 'nativeHudAutoHideOnOverview':
            patch.nativeHudAutoHideOnOverview = Boolean(value);
            vscodeMirrorKey = 'nativeHudAutoHideOnOverview';
            vscodeMirrorValue = patch.nativeHudAutoHideOnOverview;
            break;
        case 'showPanelHoverTooltips':
            if (typeof value !== 'boolean') {
                return { ok: false, normalizedKey: cleanKey, error: `Expected boolean for ${cleanKey}` };
            }
            patch.showPanelHoverTooltips = value;
            vscodeMirrorKey = 'showPanelHoverTooltips';
            vscodeMirrorValue = patch.showPanelHoverTooltips;
            break;
        case 'contextPctBasis': {
            if (value !== 'compaction' && value !== 'native') {
                return { ok: false, normalizedKey: cleanKey, error: 'Invalid contextPctBasis' };
            }
            patch.contextPctBasis = value;
            vscodeMirrorKey = 'contextPctBasis';
            vscodeMirrorValue = value;
            refreshObservation = true;
            break;
        }
        case 'speedMetricMode': {
            if (value !== 'decode' && value !== 'e2e') {
                return { ok: false, normalizedKey: cleanKey, error: 'Invalid speedMetricMode' };
            }
            patch.speedMetricMode = value;
            vscodeMirrorKey = 'speedMetricMode';
            vscodeMirrorValue = value;
            refreshObservation = true;
            break;
        }
        case 'quotaWindowMode': {
            if (value !== '5h' && value !== '7d' && value !== 'tightest') {
                return { ok: false, normalizedKey: cleanKey, error: 'Invalid quotaWindowMode' };
            }
            patch.quotaWindowMode = value;
            vscodeMirrorKey = 'quotaWindowMode';
            vscodeMirrorValue = value;
            break;
        }
        case 'quotaDirectionMode': {
            if (value !== 'remaining' && value !== 'used') {
                return { ok: false, normalizedKey: cleanKey, error: 'Invalid quotaDirectionMode' };
            }
            patch.quotaDirectionMode = value;
            vscodeMirrorKey = 'quotaDirectionMode';
            vscodeMirrorValue = value;
            break;
        }
        case 'dashboardProviderFilter': {
            if (value !== 'all' && value !== 'antigravity' && value !== 'claude-code' && value !== 'codex') {
                return { ok: false, normalizedKey: cleanKey, error: 'Invalid dashboardProviderFilter' };
            }
            patch.dashboardProviderFilter = value;
            break;
        }
        case 'enableClaudeCode':
            patch.enableClaudeCode = Boolean(value);
            vscodeMirrorKey = 'providers.enableClaudeCode';
            vscodeMirrorValue = patch.enableClaudeCode;
            refreshProviders = true;
            break;
        case 'enableCodex':
            patch.enableCodex = Boolean(value);
            vscodeMirrorKey = 'providers.enableCodex';
            vscodeMirrorValue = patch.enableCodex;
            refreshProviders = true;
            break;
        case 'claudeUsageApiEnabled':
            patch.claudeUsageApiEnabled = value === true;
            vscodeMirrorKey = 'providers.claudeUsageApi';
            vscodeMirrorValue = patch.claudeUsageApiEnabled;
            refreshProviders = true;
            break;
        case 'claudeHomeDir':
            patch.claudeHomeDir = typeof value === 'string' ? value.trim() : '';
            vscodeMirrorKey = 'providers.claudeHomeDir';
            vscodeMirrorValue = patch.claudeHomeDir;
            refreshProviders = true;
            break;
        case 'codexHomeDir':
            patch.codexHomeDir = typeof value === 'string' ? value.trim() : '';
            vscodeMirrorKey = 'providers.codexHomeDir';
            vscodeMirrorValue = patch.codexHomeDir;
            refreshProviders = true;
            break;
        case 'plansDir':
            patch.plansDir = typeof value === 'string' ? value.trim() : '';
            vscodeMirrorKey = 'plans.dir';
            vscodeMirrorValue = patch.plansDir;
            refreshProviders = true;
            break;
        case 'planDefaultPlanner':
        case 'planDefaultImplementer':
        case 'planDefaultReviewer': {
            if (value !== 'claude-code' && value !== 'antigravity' && value !== 'codex') {
                return { ok: false, normalizedKey: cleanKey, error: `Invalid ${cleanKey}` };
            }
            patch[cleanKey] = value;
            vscodeMirrorKey = cleanKey === 'planDefaultPlanner'
                ? 'plans.defaultPlanner'
                : (cleanKey === 'planDefaultImplementer' ? 'plans.defaultImplementer' : 'plans.defaultReviewer');
            vscodeMirrorValue = value;
            refreshProviders = true;
            break;
        }
        case 'planCliRunnerEnabled':
            if (typeof value !== 'boolean') {
                return { ok: false, normalizedKey: cleanKey, error: 'Expected boolean for planCliRunnerEnabled' };
            }
            patch.planCliRunnerEnabled = value;
            vscodeMirrorKey = 'plans.cliRunnerEnabled';
            vscodeMirrorValue = value;
            refreshProviders = true;
            break;
        case 'planCliPaths': {
            if (!value || typeof value !== 'object' || Array.isArray(value)) {
                return { ok: false, normalizedKey: cleanKey, error: 'Expected object for planCliPaths' };
            }
            const nextPaths: Partial<Record<'claude-code' | 'antigravity' | 'codex', string>> = {
                ...(sharedAppSettings.planCliPaths ?? {}),
            };
            for (const p of ['claude-code', 'antigravity', 'codex'] as const) {
                if (!(p in value)) { continue; }
                const raw = (value as Record<string, unknown>)[p];
                const trimmed = typeof raw === 'string' ? raw.trim() : '';
                if (!trimmed) {
                    delete nextPaths[p];
                } else {
                    const check = validateCliOverridePath(trimmed);
                    if (!check.ok) {
                        return { ok: false, normalizedKey: cleanKey, error: check.reason };
                    }
                    nextPaths[p] = check.path;
                }
            }
            patch.planCliPaths = nextPaths;
            refreshProviders = true;
            break;
        }
        case 'planGuideDismissed':
            patch.planGuideDismissed = Boolean(value);
            break;
        case 'cdpOverlayFontSize': {
            if (!isCdpOverlayFontSize(value)) {
                return { ok: false, normalizedKey: cleanKey, error: 'Invalid cdpOverlayFontSize' };
            }
            sharedCdpOverlayFontSize = value;
            let fontReceipt: DurableStateCommitReceipt = makeMemoryCommittedReceipt();
            if (durableState) {
                const r = await durableState.updateGlobalWithReceipt('cdpOverlayFontSize', value);
                const f = await durableState.flush();
                fontReceipt = r.committed ? f : r;
            }
            if (!fontReceipt.committed) {
                return { ok: false, normalizedKey: cleanKey, committed: false, receipt: fontReceipt, error: fontReceipt.error };
            }
            const cfgFont = vscode.workspace.getConfiguration('anticlaudex');
            if (typeof cfgFont.update === 'function') {
                pendingConfigSyncCount++;
                try { await cfgFont.update('cdpOverlayFontSize', value, vscode.ConfigurationTarget?.Global); }
                finally { pendingConfigSyncCount = Math.max(0, pendingConfigSyncCount - 1); }
            }
            return { ok: true, normalizedKey: 'cdpOverlayFontSize', committed: true, receipt: fontReceipt };
        }
        case 'cdpOverlayHighContrast': {
            const nextHc = Boolean(value);
            sharedCdpOverlayHighContrast = nextHc;
            let hcReceipt: DurableStateCommitReceipt = makeMemoryCommittedReceipt();
            if (durableState) {
                const r = await durableState.updateGlobalWithReceipt('cdpOverlayHighContrast', nextHc);
                const f = await durableState.flush();
                hcReceipt = r.committed ? f : r;
            }
            if (!hcReceipt.committed) {
                return { ok: false, normalizedKey: cleanKey, committed: false, receipt: hcReceipt, error: hcReceipt.error };
            }
            const cfgHc = vscode.workspace.getConfiguration('anticlaudex');
            if (typeof cfgHc.update === 'function') {
                pendingConfigSyncCount++;
                try { await cfgHc.update('cdpOverlayHighContrast', nextHc, vscode.ConfigurationTarget?.Global); }
                finally { pendingConfigSyncCount = Math.max(0, pendingConfigSyncCount - 1); }
            }
            return { ok: true, normalizedKey: 'cdpOverlayHighContrast', committed: true, receipt: hcReceipt };
        }
        case 'orchestratorPricingMode': {
            const validated = validateOrchestratorPricingMode(value);
            if (!validated.ok) {
                return { ok: false, normalizedKey: cleanKey, committed: false, error: validated.error };
            }
            const res = await setSharedOrchestratorPricingMode(validated.value);
            return {
                ok: res.ok,
                normalizedKey: 'orchestratorPricingMode',
                committed: res.committed,
                receipt: res.receipt,
                ...(res.error ? { error: res.error } : {}),
            };
        }
        case 'displayCurrency': {
            const validated = validateDisplayCurrency(value);
            if (!validated.ok) {
                return { ok: false, normalizedKey: cleanKey, error: validated.error };
            }
            const switched = switchDisplayCurrency(
                {
                    displayCurrency: sharedAppSettings.displayCurrency,
                    customFxRate: sharedAppSettings.customFxRate,
                    customFxCurrency: sharedAppSettings.customFxCurrency,
                },
                validated.value,
            );
            patch.displayCurrency = switched.displayCurrency;
            patch.customFxRate = switched.customFxRate;
            patch.customFxCurrency = switched.customFxCurrency;
            vscodeMirrorKey = 'displayCurrency';
            vscodeMirrorValue = switched.displayCurrency;
            break;
        }
        case 'customFxRate': {
            const validated = validateCustomFxRate(value);
            if (!validated.ok) {
                return { ok: false, normalizedKey: cleanKey, error: validated.error };
            }
            if (expectedCurrency !== undefined) {
                syncFromDurableStateIfChanged(false);
                if (expectedCurrency !== sharedAppSettings.displayCurrency) {
                    return { ok: false, normalizedKey, committed: false, error: 'Currency changed.' };
                }
            }
            const bound = bindCustomFxRate(sharedAppSettings.displayCurrency, validated.value);
            patch.customFxRate = bound.customFxRate;
            patch.customFxCurrency = bound.customFxCurrency;
            vscodeMirrorKey = 'customFxRate';
            vscodeMirrorValue = patch.customFxRate;
            break;
        }
        case 'customFxCurrency': {
            if (value === null || value === '' || value === undefined) {
                patch.customFxCurrency = null;
                patch.customFxRate = null;
            } else {
                const validated = validateDisplayCurrency(value);
                if (!validated.ok) {
                    return { ok: false, normalizedKey: cleanKey, error: validated.error };
                }
                patch.customFxCurrency = validated.value;
            }
            break;
        }
        case 'subscriptionPlan': {
            const validated = validateSubscriptionPlan(value, sharedAppSettings.subscriptionMonthlyFee);
            if (!validated.ok) {
                return { ok: false, normalizedKey: cleanKey, error: validated.error };
            }
            const nextPlan = validated.value;
            const preset = SUBSCRIPTION_PLAN_PRESETS[nextPlan];
            sharedSubscriptionPlan = nextPlan;
            mirrorPlan = nextPlan;
            patch.subscriptionPlan = nextPlan;
            if (nextPlan === 'none') {
                patch.subscriptionMonthlyFee = null;
            } else if (preset.monthlyUsd > 0) {
                patch.subscriptionMonthlyFee = preset.monthlyUsd;
                patch.subscriptionCurrency = 'USD';
            }
            break;
        }
        case 'subscriptionMonthlyFee': {
            const validated = validateSubscriptionMonthlyFee(value);
            if (!validated.ok) {
                return { ok: false, normalizedKey: cleanKey, error: validated.error };
            }
            patch.subscriptionMonthlyFee = validated.value;
            if (patch.subscriptionMonthlyFee !== null && sharedSubscriptionPlan === 'none') {
                sharedSubscriptionPlan = 'custom';
                mirrorPlan = 'custom';
                patch.subscriptionPlan = 'custom';
            }
            vscodeMirrorKey = 'subscriptionMonthlyFee';
            vscodeMirrorValue = patch.subscriptionMonthlyFee;
            break;
        }
        case 'subscriptionCurrency': {
            const validated = validateSubscriptionCurrency(value);
            if (!validated.ok) {
                return { ok: false, normalizedKey: cleanKey, error: validated.error };
            }
            patch.subscriptionCurrency = validated.value;
            vscodeMirrorKey = 'subscriptionCurrency';
            vscodeMirrorValue = validated.value;
            break;
        }
        case 'calendarRetentionDays': {
            const n = Number(value);
            if (!Number.isFinite(n)) {
                return { ok: false, normalizedKey: cleanKey, error: 'Invalid calendarRetentionDays' };
            }
            const clamped = clampNum(Math.round(n), 30, 3650);
            patch.calendarRetentionDays = clamped;
            dailyStore?.setMaxDays(clamped);
            vscodeMirrorKey = 'calendarRetentionDays';
            vscodeMirrorValue = clamped;
            break;
        }
        case 'autoCheckUpdates':
            patch.autoCheckUpdates = Boolean(value);
            vscodeMirrorKey = 'autoCheckUpdates';
            vscodeMirrorValue = patch.autoCheckUpdates;
            break;
        case 'activityMaxRecentSteps':
        case 'maxRecentSteps':
        case 'activity.maxRecentSteps': {
            const n = Number(value);
            if (!Number.isFinite(n)) { return { ok: false, normalizedKey: cleanKey, error: 'Invalid activityMaxRecentSteps' }; }
            const clamped = clampNum(Math.round(n), 10, 500);
            patch.activityMaxRecentSteps = clamped;
            patch.maxRecentSteps = clamped;
            activityTracker?.updateConfig({ maxRecentSteps: clamped });
            normalizedKey = 'activityMaxRecentSteps';
            vscodeMirrorKey = 'activity.maxRecentSteps';
            vscodeMirrorValue = clamped;
            break;
        }
        case 'activityMaxArchives':
        case 'maxArchives':
        case 'activity.maxArchives': {
            const n = Number(value);
            if (!Number.isFinite(n)) { return { ok: false, normalizedKey: cleanKey, error: 'Invalid activityMaxArchives' }; }
            const clamped = clampNum(Math.round(n), 1, 100);
            patch.activityMaxArchives = clamped;
            patch.maxArchives = clamped;
            activityTracker?.updateConfig({ maxArchives: clamped });
            normalizedKey = 'activityMaxArchives';
            vscodeMirrorKey = 'activity.maxArchives';
            vscodeMirrorValue = clamped;
            break;
        }
        case 'quotaNotificationThreshold': {
            const n = Number(value);
            if (!Number.isFinite(n)) { return { ok: false, normalizedKey: cleanKey, error: 'Invalid quotaNotificationThreshold' }; }
            const clamped = clampNum(Math.round(n), 0, 99);
            patch.quotaNotificationThreshold = clamped;
            vscodeMirrorKey = 'quotaNotificationThreshold';
            vscodeMirrorValue = clamped;
            break;
        }
        case 'pollingInterval': {
            const n = Number(value);
            if (!Number.isFinite(n)) { return { ok: false, normalizedKey: cleanKey, error: 'Invalid pollingInterval' }; }
            const clamped = clampNum(Math.round(n), 1, 60);
            patch.pollingInterval = clamped;
            baseIntervalMs = clamped * 1000;
            currentIntervalMs = baseIntervalMs;
            if (!disposed) { restartPolling(); }
            vscodeMirrorKey = 'pollingInterval';
            vscodeMirrorValue = clamped;
            break;
        }
        case 'showModelInternalId':
            patch.showModelInternalId = Boolean(value);
            setShowModelShortId(patch.showModelInternalId);
            vscodeMirrorKey = 'showModelInternalId';
            vscodeMirrorValue = patch.showModelInternalId;
            break;
        case 'lockToMainAgent': {
            setLockToMainAgent(Boolean(value));
            const receipt = await flushDurableState();
            return {
                ok: receipt.committed,
                normalizedKey: 'lockToMainAgent',
                committed: receipt.committed,
                receipt,
                ...(receipt.committed ? {} : { error: receipt.error || 'Failed to persist lockToMainAgent' }),
            };
        }
        case 'statusBar.tooltipDensity':
        case 'tooltipDensity':
            patch.tooltipDensity = parseTooltipDensity(value);
            normalizedKey = 'statusBar.tooltipDensity';
            vscodeMirrorKey = 'statusBar.tooltipDensity';
            vscodeMirrorValue = patch.tooltipDensity;
            break;
        case 'statusBar.showContext':
        case 'showContext':
            patch.showContext = Boolean(value);
            normalizedKey = 'statusBar.showContext';
            vscodeMirrorKey = 'statusBar.showContext';
            vscodeMirrorValue = patch.showContext;
            break;
        case 'statusBar.showQuota':
        case 'showQuota':
            patch.showQuota = Boolean(value);
            normalizedKey = 'statusBar.showQuota';
            vscodeMirrorKey = 'statusBar.showQuota';
            vscodeMirrorValue = patch.showQuota;
            break;
        case 'statusBar.showResetCountdown':
        case 'showResetCountdown':
            patch.showResetCountdown = Boolean(value);
            normalizedKey = 'statusBar.showResetCountdown';
            vscodeMirrorKey = 'statusBar.showResetCountdown';
            vscodeMirrorValue = patch.showResetCountdown;
            break;
        case 'statusBar.showAiCredits':
        case 'showAiCredits':
            patch.showAiCredits = Boolean(value);
            normalizedKey = 'statusBar.showAiCredits';
            vscodeMirrorKey = 'statusBar.showAiCredits';
            vscodeMirrorValue = patch.showAiCredits;
            break;
        case 'statusBar.showSpeed':
        case 'showSpeed':
            patch.showSpeed = Boolean(value);
            normalizedKey = 'statusBar.showSpeed';
            vscodeMirrorKey = 'statusBar.showSpeed';
            vscodeMirrorValue = patch.showSpeed;
            break;
        case 'statusBar.showCacheHit':
        case 'showCacheHit':
            patch.showCacheHit = Boolean(value);
            normalizedKey = 'statusBar.showCacheHit';
            vscodeMirrorKey = 'statusBar.showCacheHit';
            vscodeMirrorValue = patch.showCacheHit;
            break;
        case 'statusBar.showSessionCost':
        case 'showSessionCost':
            patch.showSessionCost = Boolean(value);
            normalizedKey = 'statusBar.showSessionCost';
            vscodeMirrorKey = 'statusBar.showSessionCost';
            vscodeMirrorValue = patch.showSessionCost;
            break;
        case 'showQuotaValue':
            patch.showQuotaValue = Boolean(value);
            normalizedKey = 'showQuotaValue';
            vscodeMirrorKey = 'showQuotaValue';
            vscodeMirrorValue = patch.showQuotaValue;
            break;
        case 'statusBar.showQuotaValue':
        case 'statusBarShowQuotaValue':
        case 'statusbarShowQuotaValue': {
            const nextBarVal = Boolean(value);
            patch.statusBarShowQuotaValue = nextBarVal;
            patch.statusbarShowQuotaValue = nextBarVal;
            normalizedKey = 'statusBar.showQuotaValue';
            vscodeMirrorKey = 'statusBar.showQuotaValue';
            vscodeMirrorValue = nextBarVal;
            break;
        }
        default:
            return { ok: false, normalizedKey: cleanKey, error: `Unknown setting key: ${cleanKey}` };
    }

    const { sharedPatch, providerPatch } = splitAnticlaudexProviderPatch(patch as Record<string, unknown>);
    if (!activeStorageEnvOverride && Object.keys(providerPatch).length > 0) {
        try {
            updateStoredProviderPrefs(providerPatch);
        } catch { /* non-fatal storage prefs mirror */ }
    }

    const patchForDurable = activeStorageMode === 'shared'
        ? (sharedPatch as Partial<AppSettings>)
        : patch;

    let commitReceipt: DurableStateCommitReceipt = makeMemoryCommittedReceipt();
    if (durableState) {
        const shouldWriteDurable = cleanKey === 'customFxRate' || Object.keys(patchForDurable).length > 0 || mirrorPlan !== undefined;
        const write = cleanKey === 'customFxRate' && expectedCurrency !== undefined
            ? durableState.applyCustomFxRate(expectedCurrency, patch.customFxRate ?? null).then(receipt => ({ receipt }))
            : (Object.keys(patchForDurable).length > 0
                ? durableState.patchAppSettingsWithReceipt(patchForDurable)
                : Promise.resolve({ receipt: makeMemoryCommittedReceipt() }));
        const writeRes = await write;
        const receipts: DurableStateCommitReceipt[] = [];
        if (durableFileGlobalState && (mirrorPlan !== undefined || patch.subscriptionPlan !== undefined)) {
            receipts.push(await durableState.updateGlobalWithReceipt('subscriptionPlan', sharedSubscriptionPlan));
        }
        const flushReceipt = shouldWriteDurable ? await durableState.flush() : makeMemoryCommittedReceipt();
        commitReceipt = [writeRes.receipt, ...receipts].find(receipt => !receipt.committed) ?? flushReceipt;
        if (commitReceipt.errorCode === 'EFXCONFLICT') {
            syncFromDurableStateIfChanged(false);
            return { ok: false, normalizedKey, committed: false, error: 'Currency changed.' };
        }
        if (!commitReceipt.committed) {
            log(`[DurableState] Failed to commit setting '${normalizedKey}': ${commitReceipt.status}`);
            return {
                ok: false,
                normalizedKey,
                committed: false,
                receipt: commitReceipt,
                error: commitReceipt.error || `Failed to persist setting '${normalizedKey}' to disk`,
            };
        }
        acceptCommittedSettings();
        if (cleanKey === 'customFxRate' && expectedCurrency !== undefined) {
            vscodeMirrorValue = sharedAppSettings.customFxRate;
        }
    } else {
        sharedAppSettings = { ...sharedAppSettings, ...patch };
    }
    const cfg = vscode.workspace.getConfiguration('anticlaudex');
    if (typeof cfg.update === 'function') {
        const cfgWrites: Array<[string, unknown]> = [];
        if (vscodeMirrorKey) {
            cfgWrites.push([vscodeMirrorKey, vscodeMirrorValue]);
        }
        if (cleanKey === 'displayCurrency' && patch.customFxRate === null) {
            cfgWrites.push(['customFxRate', null]);
        }
        if (mirrorPlan !== undefined) {
            cfgWrites.push(['subscriptionPlan', mirrorPlan]);
            if (patch.subscriptionMonthlyFee !== undefined) {
                cfgWrites.push(['subscriptionMonthlyFee', patch.subscriptionMonthlyFee]);
            }
            if (patch.subscriptionCurrency !== undefined) {
                cfgWrites.push(['subscriptionCurrency', patch.subscriptionCurrency]);
            }
        }
        if (cfgWrites.length > 0) {
            pendingConfigSyncCount++;
            try {
                await Promise.allSettled(
                    cfgWrites.map(([k, v]) => mirrorIdeSetting(cfg, k, v)),
                );
            } finally {
                pendingConfigSyncCount = Math.max(0, pendingConfigSyncCount - 1);
            }
        }
    }

    if (refreshProviders) {
        refreshExternalProviders(getWorkspaceUris(), true);
    }
    if (typeof statusBar !== 'undefined') {
        applyDisplayPrefs();
        if (refreshObservation && currentUsage) {
            const obs = buildIdePublishedObservation(currentUsage, { bumpRevision: true });
            statusBar.update(currentUsage, obs);
        }
        syncStatusBarTelemetry(true);
    }

    return { ok: true, normalizedKey, committed: true, receipt: commitReceipt };
}

export function getCachedCliUsageDays(force = false): CliDailyUsageRecord[] {
    const options = {
        cliRootDir: process.env.ANTIGRAVITY_CLI_DATA_DIR || undefined,
        customPricing: pricingStore?.getCustom(),
    };
    if (force) { void cliUsageScanner.scanAsync(options).catch(() => {}); }
    return cliUsageScanner.getCachedScan({ ...options, maxAgeMs: CLI_SCAN_TTL_MS, triggerRefresh: !force })?.days ?? [];
}

export function getLastUpdateStatusView(): UpdateStatusView | null {
    return lastUpdateStatusView;
}

export async function checkIdeReleaseUpdates(force = true): Promise<UpdateCheckResult> {
    const prev = sharedAppSettings.lastUpdateCheck;
    const currentVersion = getIdeExtensionVersion();
    const res = await checkForUpdates({
        currentVersion,
        force,
        etag: prev?.etag ?? null,
        lastCheckedAt: prev?.checkedAt ?? null,
    });
    if (res.status !== 'throttled') {
        if (res.releaseInfo) {
            lastCachedIdeReleaseInfo = res.releaseInfo;
        } else if (res.status !== 'not_modified') {
            lastCachedIdeReleaseInfo = null;
        }
        const record: LastUpdateCheckRecord = {
            checkedAt: res.checkedAt,
            latestVersion: res.latestVersion ?? (res.status === 'not_modified' ? prev?.latestVersion ?? null : null),
            hasUpdate: res.status === 'not_modified' ? Boolean(prev?.hasUpdate) : Boolean(res.hasUpdate),
            etag: res.etag ?? prev?.etag ?? null,
            releaseUrl: res.releaseInfo?.releaseUrl ?? (res.status === 'not_modified' ? prev?.releaseUrl ?? null : null),
            releaseNotesSummary: res.releaseInfo?.releaseNotesSummary ?? (res.status === 'not_modified' ? prev?.releaseNotesSummary ?? null : null),
            assetName: res.releaseInfo?.assetName ?? (res.status === 'not_modified' ? prev?.assetName ?? null : null),
            assetUrl: res.releaseInfo?.assetUrl ?? (res.status === 'not_modified' ? prev?.assetUrl ?? null : null),
            checksumsUrl: res.releaseInfo?.checksumsUrl ?? (res.status === 'not_modified' ? prev?.checksumsUrl ?? null : null),
            error: res.status === 'error' ? (res.error ?? 'Update check failed') : null,
        };
        const versionAwareHasUpdate = isUpdateAvailableForVersion(record, currentVersion);
        record.hasUpdate = versionAwareHasUpdate;
        if (durableState) {
            const writeRes = await durableState.patchAppSettingsWithReceipt({ lastUpdateCheck: record });
            const flushReceipt = await durableState.flush();
            if (writeRes.receipt.committed && flushReceipt.committed) {
                acceptCommittedSettings();
            }
        } else {
            sharedAppSettings = { ...sharedAppSettings, lastUpdateCheck: record };
        }
        lastUpdateStatusView = {
            currentVersion,
            latestVersion: record.latestVersion,
            updateAvailable: versionAwareHasUpdate,
            hasUpdate: versionAwareHasUpdate,
            status: res.status === 'not_modified'
                ? (versionAwareHasUpdate ? 'update_available' : 'up_to_date')
                : res.status,
            checkedAt: record.checkedAt,
            releaseUrl: record.releaseUrl,
            releaseNotesSummary: record.releaseNotesSummary,
            error: record.error,
        };
        if (isMonitorPanelVisible()) {
            syncMonitorPanelSettings();
        }
    }
    return res;
}

function notifyIdeUpdateAvailable(
    currentVersion: string,
    latestVersion: string,
    releaseUrl: string | null,
): void {
    if (disposed || process.env.VITEST) { return; }
    if (typeof vscode.window?.showInformationMessage !== 'function') { return; }
    const normalizedLatest = latestVersion.replace(/^v/i, '').trim();
    if (!normalizedLatest || lastNotifiedUpdateVersion === normalizedLatest) { return; }
    lastNotifiedUpdateVersion = normalizedLatest;

    const updateBtn = 'Update & Reload';
    const openVsxBtn = 'Open VSX';
    const releaseBtn = 'Release Notes';

    void vscode.window.showInformationMessage(
        `Anticlaudex v${normalizedLatest} is available (current v${currentVersion}).`,
        updateBtn,
        openVsxBtn,
        releaseBtn,
    ).then(async (choice) => {
        if (disposed || !choice) { return; }
        if (choice === updateBtn) {
            await applyIdeReleaseUpdate({ promptReload: true });
        } else if (choice === openVsxBtn) {
            await vscode.env.openExternal(vscode.Uri.parse(OPEN_VSX_EXTENSION_URL));
        } else if (choice === releaseBtn) {
            const url = releaseUrl || `https://github.com/Chifth/Anticlaudex/releases/tag/v${normalizedLatest}`;
            await vscode.env.openExternal(vscode.Uri.parse(url));
        }
    });
}

export async function applyIdeReleaseUpdate(
    options: { promptReload?: boolean } = {},
): Promise<{
    ok: boolean;
    previousVersion: string;
    installedVersion: string;
    requiresReload: boolean;
    checksumVerified?: boolean;
    releaseUrl?: string | null;
    message: string;
    error?: string;
}> {
    const currentVersion = getIdeExtensionVersion();
    if (process.env.VITEST && !lastCachedIdeReleaseInfo) {
        return {
            ok: false,
            previousVersion: currentVersion,
            installedVersion: currentVersion,
            requiresReload: false,
            releaseUrl: null,
            message: 'In Antigravity IDE, update the extension via Open VSX Marketplace (chifty.anticlaudex) or Extensions view.',
        };
    }
    if (ideUpdateApplyInFlight) {
        const msg = 'An update is already in progress.';
        return {
            ok: false,
            previousVersion: currentVersion,
            installedVersion: currentVersion,
            requiresReload: false,
            message: msg,
            error: msg,
        };
    }

    ideUpdateApplyInFlight = true;
    try {
        let releaseInfo = lastCachedIdeReleaseInfo;
        const knownLatest = sharedAppSettings.lastUpdateCheck?.latestVersion ?? lastUpdateStatusView?.latestVersion ?? null;
        if (releaseInfo && ((knownLatest && releaseInfo.version !== knownLatest)
            || !isUpdateAvailableForVersion({ checkedAt: Date.now(), latestVersion: releaseInfo.version }, currentVersion))) {
            releaseInfo = lastCachedIdeReleaseInfo = null;
        }

        let targetTagOrVersion: string | undefined = releaseInfo?.tagName || releaseInfo?.version;
        if (!releaseInfo) {
            const checked = await checkIdeReleaseUpdates(true);
            const checkedAvail = checked.latestVersion
                ? isUpdateAvailableForVersion({ checkedAt: checked.checkedAt, latestVersion: checked.latestVersion }, currentVersion)
                : Boolean(checked.hasUpdate);
            if (checked.releaseInfo && checkedAvail) {
                releaseInfo = checked.releaseInfo;
                targetTagOrVersion = checked.releaseInfo.tagName || checked.releaseInfo.version;
            } else if (checkedAvail && checked.latestVersion) {
                targetTagOrVersion = `v${checked.latestVersion.replace(/^v/i, '')}`;
            } else if (!checkedAvail && checked.status !== 'error') {
                const upToDateMsg = `Already on the latest version (v${currentVersion}).`;
                return {
                    ok: true,
                    previousVersion: currentVersion,
                    installedVersion: currentVersion,
                    requiresReload: false,
                    message: upToDateMsg,
                };
            } else {
                const detail = checked.error ? ` (${checked.error})` : '';
                const errMsg = `No downloadable release found${detail}. Try again or update via Open VSX (chifty.anticlaudex).`;
                return {
                    ok: false,
                    previousVersion: currentVersion,
                    installedVersion: currentVersion,
                    requiresReload: false,
                    message: errMsg,
                    error: errMsg,
                };
            }
        }

        const runDownloadAndInstall = async () => {
            const dl = await downloadAndVerifyIdeVsixUpdate({
                currentVersion,
                ...(releaseInfo ? { releaseInfo } : {}),
                ...(targetTagOrVersion ? { targetTagOrVersion } : {}),
                reResolveRelease: true,
            });
            if (!dl.ok || !dl.vsixPath) {
                return {
                    ok: false,
                    previousVersion: currentVersion,
                    installedVersion: currentVersion,
                    requiresReload: false,
                    checksumVerified: dl.checksumVerified,
                    releaseUrl: dl.releaseUrl ?? releaseInfo?.releaseUrl ?? null,
                    message: dl.message,
                    error: dl.error || dl.message,
                };
            }
            try {
                await vscode.commands.executeCommand(
                    'workbench.extensions.installExtension',
                    vscode.Uri.file(dl.vsixPath),
                );
            } finally {
                if (dl.cleanupDir) {
                    await fs.promises.rm(dl.cleanupDir, { recursive: true, force: true }).catch(() => {});
                }
            }
            lastUpdateStatusView = {
                currentVersion,
                latestVersion: dl.installedVersion,
                updateAvailable: false,
                hasUpdate: false,
                status: 'applied',
                checkedAt: Date.now(),
                releaseUrl: dl.releaseUrl ?? lastUpdateStatusView?.releaseUrl ?? null,
                releaseNotesSummary: lastUpdateStatusView?.releaseNotesSummary ?? null,
                error: null,
                requiresReload: true,
            };
            if (isMonitorPanelVisible()) {
                syncMonitorPanelSettings();
            }
            const installedMsg = `Anticlaudex v${dl.installedVersion} installed. Reload the IDE window to apply.`;
            return {
                ok: true,
                previousVersion: currentVersion,
                installedVersion: dl.installedVersion,
                requiresReload: true,
                checksumVerified: true,
                releaseUrl: dl.releaseUrl ?? null,
                message: installedMsg,
            };
        };

        const result = typeof vscode.window?.withProgress === 'function'
            ? await vscode.window.withProgress(
                {
                    location: vscode.ProgressLocation.Notification,
                    title: 'Updating Anticlaudex…',
                    cancellable: false,
                },
                runDownloadAndInstall,
            )
            : await runDownloadAndInstall();

        if (result.ok && result.requiresReload && options.promptReload !== false && !process.env.VITEST
            && typeof vscode.window?.showInformationMessage === 'function') {
            const reloadBtn = 'Reload Window';
            void vscode.window.showInformationMessage(result.message, reloadBtn).then((choice) => {
                if (choice === reloadBtn) {
                    void vscode.commands.executeCommand('workbench.action.reloadWindow');
                }
            });
        } else if (!result.ok && options.promptReload !== false && !process.env.VITEST
            && typeof vscode.window?.showWarningMessage === 'function') {
            const openVsxBtn = 'Open VSX';
            void vscode.window.showWarningMessage(result.message, openVsxBtn).then((choice) => {
                if (choice === openVsxBtn) {
                    void vscode.env.openExternal(vscode.Uri.parse(OPEN_VSX_EXTENSION_URL));
                }
            });
        }
        return result;
    } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        return {
            ok: false,
            previousVersion: currentVersion,
            installedVersion: currentVersion,
            requiresReload: false,
            message: errMsg,
            error: errMsg,
        };
    } finally {
        ideUpdateApplyInFlight = false;
    }
}

function triggerIdeBackgroundUpdateCheck(): void {
    if (disposed || autoUpdateCheckInFlight || !sharedAppSettings.autoCheckUpdates) { return; }
    if (process.env.VITEST) { return; }
    autoUpdateCheckInFlight = true;
    void checkIdeReleaseUpdates(false)
        .then((res) => {
            if (disposed) { return; }
            const latest = res.latestVersion ?? lastUpdateStatusView?.latestVersion ?? null;
            const avail = Boolean(lastUpdateStatusView?.updateAvailable);
            if (avail && latest) {
                notifyIdeUpdateAvailable(
                    getIdeExtensionVersion(),
                    latest,
                    res.releaseInfo?.releaseUrl ?? lastUpdateStatusView?.releaseUrl ?? null,
                );
            }
        })
        .catch(() => { /* offline-safe */ })
        .finally(() => { autoUpdateCheckInFlight = false; });
}

function getIdePollSupportDir(): string | undefined {
    try {
        const filePath = durableState?.getFilePath?.();
        return typeof filePath === 'string' && filePath.trim() ? path.dirname(filePath) : undefined;
    } catch {
        return undefined;
    }
}

function registerIdePollBackend(ls: LSInfo | null | undefined, signal?: AbortSignal): void {
    if (!ls) { return; }
    registerPollBackend(ls, getIdePollSupportDir(), signal ?? abortController.signal);
}

/** Discover the Antigravity IDE language server (explicitly preferring IDE when both App + IDE run). */
function discoverLanguageServer(
    workspaceUri?: string,
    signal?: AbortSignal,
    logger?: (message: string) => void,
): Promise<LSInfo | null> {
    return discoverPreferredBackend({
        workspaceUri,
        signal,
        log: logger,
        preferredSurface: 'ide',
        supportDir: getIdePollSupportDir(),
    });
}

/** Get the current per-window 3-field selection state (D9). */
export function getWindowSelectionState(): WindowSelectionState {
    return windowSelectionState;
}

/** Get the latest immutable PublishedMonitorObservation (D9). */
export function getPublishedMonitorObservation(): PublishedMonitorObservation | null {
    return lastPublishedObservation;
}

/** Get the latest reconciled SwarmTopologySnapshot (D9). */
export function getSwarmTopologySnapshot(): SwarmTopologySnapshot | null {
    return lastSwarmTopology;
}

/** Get whether Main-Agent Lock is enabled. */
export function getLockToMainAgent(): boolean {
    return lockToMainAgent;
}

/** Toggle or explicitly set Main-Agent Lock synchronously, persisting atomically in shared AppSettings. */
export function setLockToMainAgent(locked?: boolean): boolean {
    const next = typeof locked === 'boolean' ? locked : !lockToMainAgent;
    if (next) {
        windowSelectionState = enableLockToMainAgent(windowSelectionState, {
            trajectories: lastTrajectories,
            currentActiveId: trackedCascadeId,
            workspaceUris: getWorkspaceUris(),
            knownSubagentIds: knownSubagentCascadeIds,
            topologyResolveRootId: (id) => swarmRegistry.resolveRootId(id),
            ...getWorkspaceNormOptions(),
        });
    } else {
        windowSelectionState = disableLockToMainAgent(windowSelectionState);
    }
    lockToMainAgent = next;
    lockedMainCascadeId = windowSelectionState.lockedRootId;
    sharedAppSettings.lockToMainAgent = next;
    sharedAppSettings.legacyLockMigrated = true;

    if (durableState) {
        void durableState.patchAppSettingsWithReceipt({
            lockToMainAgent: next,
            legacyLockMigrated: true,
        }).then(async ({ receipt }) => {
            const flushReceipt = await durableState.flush();
            if (receipt.committed && flushReceipt.committed) {
                acceptCommittedSettings();
            }
        });
    }
    return lockToMainAgent;
}

/** Inspect a swarm worker / subagent member without overwriting `lockedRootId`. */
export function inspectSwarmMember(memberCascadeId: string): WindowSelectionState {
    const clean = typeof memberCascadeId === 'string' ? memberCascadeId.trim() : '';
    if (!clean) { return windowSelectionState; }
    windowSelectionState = inspectMember(windowSelectionState, clean, trackedCascadeId);
    trackedCascadeId = clean;
    clearActiveContextTelemetry();
    return windowSelectionState;
}

/** Exit swarm member inspection ("Back to Main"), instantly restoring `lockedRootId`. */
export function clearInspectedSwarmMember(): WindowSelectionState {
    const restore = windowSelectionState.lockedRootId || pinnedConversationId || windowSelectionState.inspectionReturnId;
    windowSelectionState = clearInspect(windowSelectionState);
    if (restore) { trackedCascadeId = restore; }
    clearActiveContextTelemetry();
    return windowSelectionState;
}

/** Explicitly retarget `lockedRootId` to a new main conversation (clearing inspection & retarget offers). */
export function retargetLockedRootConversation(newRootId: string): WindowSelectionState {
    const clean = typeof newRootId === 'string' ? newRootId.trim() : '';
    if (!clean) { return windowSelectionState; }
    windowSelectionState = retargetLockedRoot(windowSelectionState, clean, {
        trajectories: lastTrajectories,
        currentActiveId: trackedCascadeId,
        workspaceUris: getWorkspaceUris(),
        knownSubagentIds: knownSubagentCascadeIds,
        topologyResolveRootId: (id) => swarmRegistry.resolveRootId(id),
        ...getWorkspaceNormOptions(),
    });
    lockToMainAgent = true;
    lockedMainCascadeId = windowSelectionState.lockedRootId;
    if (lockedMainCascadeId) {
        trackedCascadeId = lockedMainCascadeId;
    }
    sharedAppSettings.lockToMainAgent = true;
    sharedAppSettings.legacyLockMigrated = true;
    clearActiveContextTelemetry();
    if (durableState) {
        void durableState.patchAppSettingsWithReceipt({
            lockToMainAgent: true,
            legacyLockMigrated: true,
        }).then(async ({ receipt }) => {
            const flushReceipt = await durableState.flush();
            if (receipt.committed && flushReceipt.committed) {
                acceptCommittedSettings();
            }
        });
    }
    return windowSelectionState;
}

/** Get the manually pinned conversation ID (or null for Follow Active). */
export function getPinnedConversationId(): string | null {
    return pinnedConversationId;
}

function clearActiveContextTelemetry(): void {
    lastContextBreakdown = null;
    lastContextBreakdownKey = '';
    lastTurnDiagnostics = null;
}

/** Pin a specific conversation ID or pass null/empty to return to Follow Active. */
export function selectPinnedConversation(cascadeId: string | null): void {
    const normalized = typeof cascadeId === 'string' && cascadeId.trim() ? cascadeId.trim() : null;
    const cleared = clearInspect(windowSelectionState);
    windowSelectionState = normalized !== pinnedConversationId && cleared === windowSelectionState
        ? { ...cleared, selectionRevision: cleared.selectionRevision + 1 }
        : cleared;
    pinnedConversationId = normalized;
    if (normalized) {
        trackedCascadeId = normalized;
    }
    clearActiveContextTelemetry();
    if (durableFileWorkspaceState?.scope.workspaceKey) {
        void durableFileWorkspaceState.update('pinnedConversationId', pinnedConversationId);
    }
}

export function exportIdeSettingsBackup(nowMs = Date.now()): {
    filename: string;
    content: string;
    schemaVersion: number;
    keyCount: number;
} {
    const fullSettings = {
        ...getSharedAppSettings(),
        cdpOverlayFontSize: sharedCdpOverlayFontSize,
        cdpOverlayHighContrast: sharedCdpOverlayHighContrast,
    };
    const built = buildSettingsBackupJson(fullSettings, pricingStore?.getCustom() ?? {}, nowMs);
    const filename = `antigravity-settings-backup-${toLocalDateKey(new Date(nowMs))}.json`;
    return {
        filename,
        content: built.json,
        schemaVersion: built.payload.schemaVersion,
        keyCount: Object.keys(built.payload.settings).length,
    };
}

export async function importIdeSettingsBackup(rawJson: unknown): Promise<{
    ok: boolean;
    appliedKeys?: string[];
    strippedKeys?: string[];
    customPricingImported?: boolean;
    error?: string;
}> {
    const parsed = parseAndValidateSettingsBackup(rawJson);
    if (!parsed.ok) {
        return { ok: false, strippedKeys: parsed.strippedKeys, error: parsed.error };
    }
    const prevSettings = { ...sharedAppSettings };
    const prevPlan = sharedSubscriptionPlan;
    const prevCustomPricing = pricingStore?.getCustom() ?? {};

    const appPatch: Partial<AppSettings> = {};
    const appliedKeys: string[] = [];
    for (const [k, v] of Object.entries(parsed.settingsPatch)) {
        if (k === 'appComposerRingEnabled' || k === 'appTopBarEnabled' || k === 'cdpTopBarDensity' || k.startsWith('cdpOverlay')) {
            parsed.strippedKeys.push(k);
            continue;
        }
        (appPatch as Record<string, unknown>)[k] = v;
        appliedKeys.push(k);
    }
    if (!appliedKeys.length && parsed.customPricing === undefined) {
        return { ok: false, appliedKeys, strippedKeys: parsed.strippedKeys, error: 'No valid portable settings' };
    }
    let durableCommitted = false;
    try {
        if (durableState) {
            // Stage EVERY imported mutation into durableState BEFORE flushing once atomically so a
            // partial failure never commits half the backup to disk while rolling back only memory.
            const stagedPromises: Array<Promise<unknown>> = [];
            if (Object.keys(appPatch).length > 0) {
                stagedPromises.push(durableState.patchAppSettingsWithReceipt(appPatch));
            }
            if (parsed.customPricing !== undefined && pricingStore) {
                stagedPromises.push(durableState.updateGlobalWithReceipt('customModelPricing', parsed.customPricing));
            }
            const flushReceipt = await durableState.flush();
            if (!flushReceipt.committed) {
                throw new Error(flushReceipt.error || 'Failed to flush imported settings');
            }
            await Promise.all(stagedPromises);
            durableCommitted = true;
            if (parsed.customPricing !== undefined && pricingStore) {
                // Sync from the committed durable state in memory only so we never overwrite concurrent merged App edits.
                pricingStore.reloadFromStorage();
            }
            sharedAppSettings = durableState.getAppSettings();
            if (appPatch.subscriptionPlan) {
                sharedSubscriptionPlan = appPatch.subscriptionPlan;
            }
            lastSyncedDiskAppSettings = { ...sharedAppSettings };
        } else {
            if (parsed.customPricing !== undefined && pricingStore) {
                await pricingStore.setAll(parsed.customPricing);
            }
            if (appPatch.subscriptionPlan) {
                sharedSubscriptionPlan = appPatch.subscriptionPlan;
            }
            sharedAppSettings = { ...sharedAppSettings, ...appPatch };
        }
    } catch (err) {
        if (!durableCommitted) {
            sharedAppSettings = prevSettings;
            sharedSubscriptionPlan = prevPlan;
            if (durableState) {
                // Re-sync durableState from last committed disk state so staged dirty mutations are rolled back.
                durableState.patchAppSettings(prevSettings);
                if (parsed.customPricing !== undefined && pricingStore) {
                    void durableFileGlobalState?.update('customModelPricing', prevCustomPricing);
                    pricingStore.reloadFromStorage();
                }
            } else if (parsed.customPricing !== undefined && pricingStore) {
                await pricingStore.setAll(prevCustomPricing).catch(() => {});
            }
        }
        return {
            ok: false,
            strippedKeys: parsed.strippedKeys,
            error: err instanceof Error ? err.message : 'Failed to import settings backup',
        };
    }

    if (typeof appPatch.showModelInternalId === 'boolean') {
        setShowModelShortId(appPatch.showModelInternalId);
    }
    if (appliedKeys.some(isPanelAppearanceKey)) {
        mirrorVscodeKeysFromAppSettings(
            { ...sharedAppSettings, ...panelAppearanceSettings(prevSettings) },
            sharedAppSettings, sharedSubscriptionPlan, sharedSubscriptionPlan,
        );
    }
    if (typeof appPatch.calendarRetentionDays === 'number' && dailyStore) {
        dailyStore.setMaxDays(appPatch.calendarRetentionDays);
    }
    if (typeof appPatch.enableClaudeCode === 'boolean' || typeof appPatch.enableCodex === 'boolean'
        || typeof appPatch.claudeUsageApiEnabled === 'boolean'
        || typeof appPatch.claudeHomeDir === 'string' || typeof appPatch.codexHomeDir === 'string') {
        refreshExternalProviders(getWorkspaceUris(), true);
    }
    if (typeof statusBar !== 'undefined') {
        applyDisplayPrefs();
        if (currentUsage) {
            const obs = buildIdePublishedObservation(currentUsage, { bumpRevision: true });
            statusBar.update(currentUsage, obs);
        }
        syncStatusBarTelemetry(true);
    }
    return {
        ok: true,
        appliedKeys,
        strippedKeys: parsed.strippedKeys,
        customPricingImported: parsed.customPricing !== undefined,
    };
}

export async function dismissIdeRecoveryBrief(eventKey: string): Promise<{
    ok: boolean;
    dismissed?: boolean;
    error?: string;
}> {
    const clean = typeof eventKey === 'string' ? eventKey.trim() : (activeRecoveryBrief?.eventKey ?? '');
    if (!clean) {
        return { ok: false, error: 'Missing recovery brief eventKey' };
    }
    recoveryBriefTracker.dismiss(clean);
    if (durableState) {
        const r = await durableState.updateGlobalWithReceipt(
            'dismissedRecoveryBriefKeys',
            recoveryBriefTracker.exportDismissedKeys(),
        );
        const f = await durableState.flush();
        if (!r.committed || !f.committed) {
            return { ok: false, error: f.error || r.error || 'Failed to persist recovery brief dismissal' };
        }
    }
    if (activeRecoveryBrief?.eventKey === clean) {
        activeRecoveryBrief = null;
    }
    return { ok: true, dismissed: true };
}

export function exportIdeRedactedDiagnostics(nowMs = Date.now()) {
    const obs = lastPublishedObservation ?? (currentUsage ? buildIdePublishedObservation(currentUsage, { bumpRevision: false, nowMs }) : null);
    const stale = getCurrentStaleState();
    const rootId = obs?.rootCascadeId ?? windowSelectionState.lockedRootId ?? null;
    const activeGroup = rootId && lastSwarmTopology ? lastSwarmTopology.groupsByRootId.get(rootId) : undefined;
    const runways = getCurrentQuotaRunways(nowMs);
    const runwayRows = Object.entries(runways).map(([poolKey, r]) => {
        const wk = lastWeeklyQuotaRunways[poolKey];
        return {
            poolKey,
            status: r.status,
            ...(wk ? {
                weeklyStatus: wk.status,
                activeHours: wk.coverage.activeHours,
                activeDays: wk.coverage.activeDays,
                meetsThreshold: wk.coverage.meetsThreshold,
            } : {}),
        };
    });
    let stateSize = 0;
    try {
        const p = durableState?.getFilePath();
        if (p && fs.existsSync(p)) { stateSize = fs.statSync(p).size; }
    } catch { /* ignore */ }
    const built = buildRedactedDiagnostics({
        surface: 'ide',
        version: getIdeExtensionVersion(),
        nowMs,
        buildIds: { webviewClient: WEBVIEW_CLIENT_BUILD_ID },
        counters: {
            backendEpoch,
            selectionRevision: windowSelectionState.selectionRevision,
            dataRevision,
            trajectoryCount: lastTrajectories.length,
            modelConfigCount: cachedModelConfigs.length,
            accountCount: accountSnapshots.size,
            dailyStoreDayCount: dailyStore?.totalDays ?? 0,
            stateFileSizeBytes: stateSize,
        },
        freshness: {
            isStale: Boolean(stale?.isStale),
            lastSuccessAtMs: stale?.lastSuccessAtMs ?? null,
            staleSources: stale?.isStale ? ['ide'] : [],
            lastError: stale?.lastError ?? null,
        },
        observation: obs,
        aliasMap: diagnosticAliasMap,
        selection: {
            mode: lockToMainAgent ? 'lock_main' : (pinnedConversationId ? 'pinned' : 'auto_follow'),
            lockToMainAgent,
            lockedRootId: windowSelectionState.lockedRootId,
            inspectedMemberId: windowSelectionState.inspectedMemberId,
            lockPendingUnavailable: Boolean(windowSelectionState.lockPendingUnavailable),
        },
        swarm: lastSwarmTopology
            ? {
                groupCount: lastSwarmTopology.groupsByRootId.size,
                totalNodes: lastSwarmTopology.nodesById.size,
                activeMembers: activeGroup?.activeMemberIds.length ?? 0,
                activeRootId: rootId,
            }
            : undefined,
        cacheTtl: latestPromptCacheTtl
            ? {
                ttlEstimateState: latestPromptCacheTtl.ttlEstimateState,
                measuredCacheState: latestPromptCacheTtl.measuredCacheState,
                clockAnomaly: latestPromptCacheTtl.clockAnomaly,
                idleSeconds: latestPromptCacheTtl.idleSeconds,
                causeKinds: latestPromptCacheTtl.possibleCauses.map(c => c.cause),
            }
            : null,
        quotaRunway: runwayRows,
        preferences: {
            ...panelAppearanceSettings(sharedAppSettings),
            displayCurrency: sharedAppSettings.displayCurrency,
            contextPctBasis: sharedAppSettings.contextPctBasis,
            speedMetricMode: sharedAppSettings.speedMetricMode,
            quotaWindowMode: sharedAppSettings.quotaWindowMode,
            quotaDirectionMode: sharedAppSettings.quotaDirectionMode,
            nativeHudAutoHideOnOverview: sharedAppSettings.nativeHudAutoHideOnOverview,
            showPanelHoverTooltips: sharedAppSettings.showPanelHoverTooltips !== false,
            orchestratorPricingMode: sharedAppSettings.orchestratorPricingMode,
        },
    });
    const filename = `antigravity-diagnostics-redacted-${toLocalDateKey(new Date(nowMs))}.json`;
    return { filename, content: built.json, diagnostics: built.diagnostics };
}

function bindIdePanelHostBridge(): void {
    const canReadHistory = () => !disposed && !resolveIdeBrainRootScope(getWorkspaceUris()).isRemoteHost;
    registerIdePanelHostBridge({
        removeAccountSnapshot,
        getBillingDaysMap,
        setAccountBillingDay,
        getLockToMainAgent,
        setLockToMainAgent,
        getPinnedConversationId,
        selectPinnedConversation,
        refreshStatusBarTelemetry,
        getSharedAppSettings,
        isSharedAppSettingsHydrated,
        updateSharedAppSetting,
        setSharedOrchestratorPricingMode,
        flushDurableState,
        syncDurableStateFromDisk: syncFromDurableStateIfChanged,
        getPaletteView: () => confirmedPalette,
        setStatusBarSurface: color => { if (!disposed) { statusBar?.setStatusBarSurface(color); } },
        getPaletteProfile: () => disposed ? undefined : durableState?.getPaletteProfile(),
        applyPaletteMutation: (rev, change) => disposed || !durableState
            ? Promise.resolve({ error: 'storage' })
            : durableState.applyPaletteMutation(rev, change),
        getRequestHistory: () => canReadHistory() ? durableState?.getRequestHistory() : undefined,
        getHistorySource: () => canReadHistory() && durableState && monitorStore
            ? { scope: monitorStore.scope, store: durableState } : undefined,
        getCachedCliUsageDays,
        checkIdeReleaseUpdates,
        applyIdeReleaseUpdate,
        getLastUpdateStatusView,
        getWindowSelectionState,
        inspectSwarmMember,
        refreshSelection: () => { void pollContextUsage(true); },
        clearInspectedSwarmMember,
        retargetLockedRoot: retargetLockedRootConversation,
        pinQuotaCapBaseline: pinIdeQuotaCapBaseline,
        unpinQuotaCapBaseline: unpinIdeQuotaCapBaseline,
        calibrateAgyUsage: calibrateIdeAgyUsage,
        getQuotaCapSummary: (opts) => (disposed ? null : getIdeQuotaCapSummary(opts)),
        getAgyUsageCliStatus: (opts) => buildIdeAgyUsageCliUiStatus(Date.now(), opts?.privacyMasked ?? true),
        getLatestQuotaSummary: () => resolveIdeDisplayQuotaSummary(),
        refreshExternalProviders: (force = true) => {
            if (disposed) { return; }
            refreshExternalProviders(getWorkspaceUris(), force);
            if (isMonitorPanelVisible()) { updateMonitorPanel(makePanelPayload()); }
        },
        acknowledgeQuotaAlert: (alertKey, stage) => acknowledgeIdeQuotaAlert(alertKey, stage),
        getQuotaAlerts: (opts) => getIdeQuotaAlerts({ privacyMasked: opts?.privacyMasked ?? true }),
    });
    registerIdeV118HostHooks({
        getWeeklyQuotaRunways: () => ({ ...lastWeeklyQuotaRunways }),
        getPromptCacheTtl: () => latestPromptCacheTtl,
        getRecoveryBrief: () => activeRecoveryBrief,
        dismissRecoveryBrief: dismissIdeRecoveryBrief,
        getOverlayVisualPrefs: () => ({
            cdpOverlayFontSize: sharedCdpOverlayFontSize,
            cdpOverlayHighContrast: sharedCdpOverlayHighContrast,
        }),
        exportSettingsBackup: exportIdeSettingsBackup,
        importSettingsBackup: importIdeSettingsBackup,
        storageActions: {
            storageDiagnostics: () => durableState.storageDiagnostics(),
            optimizeStorage: () => durableState.optimizeStorage(),
        },
        exportRedactedDiagnostics: exportIdeRedactedDiagnostics,
        getCurrentObservationMeta: () => ({
            subjectCascadeId: lastPublishedObservation?.subjectCascadeId ?? panelCascadeId() ?? null,
            dataRevision: lastPublishedObservation?.dataRevision ?? dataRevision,
            rootCascadeId: lastPublishedObservation?.rootCascadeId ?? windowSelectionState.lockedRootId ?? null,
        }),
        getSwarmSummary: () => {
            const rootId = lastPublishedObservation?.rootCascadeId ?? windowSelectionState.lockedRootId;
            if (!rootId || !lastSwarmTopology) { return null; }
            const grp = lastSwarmTopology.groupsByRootId.get(rootId);
            if (!grp || grp.memberIds.length <= 1) { return null; }
            const rootTraj = lastTrajectories.find(t => t.cascadeId === rootId);
            return {
                rootCascadeId: rootId,
                rootTitle: rootTraj?.summary || rootId.slice(0, 8),
                activeCount: grp.activeMemberIds.length,
                totalCount: grp.memberIds.length,
                members: grp.memberIds.slice(0, 8).map(cid => {
                    const node = lastSwarmTopology!.nodesById.get(cid);
                    const tr = lastTrajectories.find(t => t.cascadeId === cid);
                    const usageSnap = allTrajectoryUsages.find(u => u.cascadeId === cid);
                    return {
                        name: node?.memberName || tr?.summary || cid.slice(0, 8),
                        pct: usageSnap && usageSnap.contextLimit > 0
                            ? Math.round((usageSnap.contextUsed / usageSnap.contextLimit) * 1000) / 10
                            : null,
                        phase: node?.killed || tr?.killed ? 'killed' : (tr?.status === CascadeStatus.RUNNING ? 'running' : 'idle'),
                        isInspected: windowSelectionState.inspectedMemberId === cid,
                    };
                }),
            };
        },
    });
}
// Bind once on module load so decoupled webview-panel.ts resolves live IDE host callbacks
bindIdePanelHostBridge();

function mergeDiskQuotaRunwaysIntoIdeTracker(): void {
    if (!durableFileGlobalState) { return; }
    const diskRunway = durableFileGlobalState.get<SerializedQuotaRunwayState | null>('quotaRunwayState', null);
    const diskWeekly = durableFileGlobalState.get<Record<string, WeeklyQuotaSeriesState> | null>('quotaRunwayWeeklyBuckets', null);
    const combined = combineSerializedRunwayWithWeekly(diskRunway, diskWeekly);
    if (combined) {
        quotaRunwayTracker.mergeFrom(combined as unknown as SerializedQuotaRunwayState);
    }
}

function runwaySubstantiveSig(s: SerializedQuotaRunwayState): string {
    const pools = Object.entries(s.pools ?? {}).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([k, p]) => {
        const l = p.samples.at(-1);
        return [k, p.samples.length, l?.remainingFraction ?? null, l?.resetTimeMs ?? null, p.lastResetTimeMs ?? null, p.recoveredAtMs ?? null];
    });
    const weekly = Object.entries(s.weeklyBuckets ?? {}).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([k, w]) => {
        const b = w.buckets.at(-1);
        return [k, w.key, w.lastFraction ?? null, w.lastResetTimeMs ?? null, w.offlineGapCount, w.fractionalResetCount, w.buckets.length,
            // Elapsed active time alone can use the heartbeat or shutdown checkpoint.
            b ? [b.hourEpoch, b.localDateKey, b.utcOffsetMin, b.startFraction, b.endFraction, b.burnFraction, b.hasUserActivity, b.surfaces] : null];
    });
    return JSON.stringify([pools, weekly]);
}

let runwayPersistInFlight = false;
let lastStorageRefreshOkAtMs = 0;

function writeRunwaySnapshotToDurable(nowMs: number): void {
    if (!durableFileGlobalState || !runwayStateDirty) { return; }
    mergeDiskQuotaRunwaysIntoIdeTracker();
    const serialized = quotaRunwayTracker.serialize();
    void durableFileGlobalState.update('quotaRunwayState', serialized);
    if (serialized.weeklyBuckets && Object.keys(serialized.weeklyBuckets).length > 0) {
        void durableFileGlobalState.update('quotaRunwayWeeklyBuckets', serialized.weeklyBuckets);
    }
    lastPersistedRunwaySig = runwaySubstantiveSig(serialized);
    lastRunwayPersistMs = nowMs;
    runwayStateDirty = false;
}

function persistIdeQuotaRunwaysIfDue(nowMs = Date.now(), forcePersist = false): void {
    if (!durableFileGlobalState || !runwayStateDirty) { return; }
    const sig = runwaySubstantiveSig(quotaRunwayTracker.serialize());
    const minMs = lastPersistedRunwaySig === null || sig !== lastPersistedRunwaySig ? 30_000 : QUOTA_RUNWAY_IDLE_HEARTBEAT_MS;
    if (!forcePersist && lastRunwayPersistMs > 0 && (nowMs - lastRunwayPersistMs) < minMs) { return; }
    if (durableState?.hasBackgroundWorker() && !forcePersist) {
        if (runwayPersistInFlight) { return; }
        runwayPersistInFlight = true;
        void durableState.refreshInBackground()
            .catch(() => {})
            .finally(() => {
                runwayPersistInFlight = false;
                if (!disposed) { writeRunwaySnapshotToDurable(nowMs); }
            });
        return;
    }
    durableState?.reloadIfChanged();
    writeRunwaySnapshotToDurable(nowMs);
}

function getCurrentWeeklyQuotaRunways(nowMs = Date.now()): Record<string, WeeklyQuotaRunwayEstimate> {
    const acct = cachedUserInfo?.email || currentAccountEmail || 'default';
    const isCustomActive = isCustomModel(currentUsage?.model, currentUsage?.modelDisplayName);
    const out: Record<string, WeeklyQuotaRunwayEstimate> = {};
    const seenPools = new Set<string>();
    for (const g of groupModelQuotas(cachedModelConfigs, cachedQuotaSummary)) {
        const poolKey = g.pool || g.key;
        if (!poolKey || seenPools.has(poolKey)) { continue; }
        seenPools.add(poolKey);
        const has7d = g.weeklyQuota?.remainingFraction !== undefined;
        out[poolKey] = quotaRunwayTracker.estimateWeekly(
            { account: acct, pool: poolKey, window: has7d ? '7d' : '5h' },
            nowMs,
            {
                modelId: currentUsage?.model,
                modelLabel: currentUsage?.modelDisplayName,
                isCustomModel: isCustomActive,
            },
        );
    }
    return out;
}

function verifiedRunwayAccount(): string {
    return userInfoVerifiedGeneration === modelMetadataGeneration ? cachedUserInfo?.email?.trim() || '' : '';
}

function recordQuotaRunwaysFromState(
    configs: ModelConfig[],
    quotaSummary?: UserQuotaSummary | null,
    nowMs = Date.now(),
): void {
    const acct = cachedUserInfo?.email || currentAccountEmail || 'default';
    const owner = verifiedRunwayAccount();
    const hasActivityEvidence = (lastGmCallActivityMs > 0 && (nowMs - lastGmCallActivityMs) < 300_000)
        || lastTrajectories.some(t => t.status === CascadeStatus.RUNNING);
    const recordedPools = new Set<string>();
    let recordedAny = false;
    if (quotaSummary?.groups) {
        for (const group of quotaSummary.groups) {
            const poolKey = group.pool || group.displayName;
            if (!poolKey) { continue; }
            const win = group.fiveHour;
            if (win && typeof win.remainingFraction === 'number' && Number.isFinite(win.remainingFraction)) {
                if (!recordedPools.has(poolKey)) {
                    recordedPools.add(poolKey);
                    const resetMs = win.resetTime ? parsePositivePoolResetMs(win.resetTime) : null;
                    quotaRunwayTracker.record(poolKey, win.remainingFraction, nowMs, resetMs, owner);
                    quotaRunwayTracker.recordWeeklyObservation({
                        account: acct,
                        pool: poolKey,
                        window: '5h',
                        remainingFraction: win.remainingFraction,
                        timestampMs: nowMs,
                        resetTimeMs: resetMs,
                        userActivityEvidence: hasActivityEvidence,
                        surface: 'ide',
                    });
                    recordedAny = true;
                }
            }
            const wk = group.weekly;
            if (wk && typeof wk.remainingFraction === 'number' && Number.isFinite(wk.remainingFraction)) {
                const resetMs = wk.resetTime ? parsePositivePoolResetMs(wk.resetTime) : null;
                quotaRunwayTracker.recordWeeklyObservation({
                    account: acct,
                    pool: poolKey,
                    window: '7d',
                    remainingFraction: wk.remainingFraction,
                    timestampMs: nowMs,
                    resetTimeMs: resetMs,
                    userActivityEvidence: hasActivityEvidence,
                    surface: 'ide',
                });
                recordedAny = true;
            }
        }
    }
    for (const group of groupModelQuotas(configs, quotaSummary)) {
        const poolKey = group.pool || group.key;
        if (!poolKey) { continue; }
        if (!recordedPools.has(poolKey) && group.minimum !== null) {
            recordedPools.add(poolKey);
            const resetMs = group.resetTime ? parsePositivePoolResetMs(group.resetTime) : null;
            quotaRunwayTracker.record(poolKey, group.minimum, nowMs, resetMs, owner);
            quotaRunwayTracker.recordWeeklyObservation({
                account: acct,
                pool: poolKey,
                window: '5h',
                remainingFraction: group.minimum,
                timestampMs: nowMs,
                resetTimeMs: resetMs,
                userActivityEvidence: hasActivityEvidence,
                surface: 'ide',
            });
            recordedAny = true;
        }
        const f7d = group.weeklyQuota?.remainingFraction;
        if (typeof f7d === 'number' && Number.isFinite(f7d)) {
            quotaRunwayTracker.recordWeeklyObservation({
                account: acct,
                pool: poolKey,
                window: '7d',
                remainingFraction: f7d,
                timestampMs: nowMs,
                resetTimeMs: group.weeklyQuota?.resetTime ? parsePositivePoolResetMs(group.weeklyQuota.resetTime) : null,
                userActivityEvidence: hasActivityEvidence,
                surface: 'ide',
            });
            recordedAny = true;
        }
    }
    if (recordedAny) {
        runwayStateDirty = true;
        lastWeeklyQuotaRunways = getCurrentWeeklyQuotaRunways(nowMs);
        if (typeof statusBar !== 'undefined') {
            statusBar.setWeeklyQuotaRunways(lastWeeklyQuotaRunways);
        }
    }
    persistIdeQuotaRunwaysIfDue(nowMs, false);
}

function getCurrentQuotaRunways(nowMs = Date.now()): Record<string, QuotaRunwayEstimate> {
    const isCustomActive = isCustomModel(currentUsage?.model, currentUsage?.modelDisplayName);
    return quotaRunwayTracker.estimateAll(nowMs, {
        account: verifiedRunwayAccount(),
        modelId: currentUsage?.model,
        modelLabel: currentUsage?.modelDisplayName,
        isCustomModel: isCustomActive,
    });
}

function getCurrentStaleState(): MonitorStaleState | null {
    const userSnap = userStatusStaleGuard.getSnapshot();
    const trajSnap = trajectoriesStaleGuard.getSnapshot();
    const candidates = [trajSnap, userSnap].filter(
        (snap): snap is typeof trajSnap & { lastSuccessAtMs: number } =>
            snap.isStale && snap.lastSuccessAtMs !== null,
    );
    if (candidates.length === 0) {
        if (durableState?.isSnapshotStale()) {
            return {
                isStale: true,
                lastSuccessAtMs: lastStorageRefreshOkAtMs || Date.now(),
                lastError: 'Background storage refresh delayed; showing last verified snapshot.',
            };
        }
        return null;
    }
    // Never let a fresher source mask an older stale source: report the stalest (oldest lastSuccessAtMs).
    candidates.sort((a, b) => a.lastSuccessAtMs - b.lastSuccessAtMs);
    const stalest = candidates[0];
    return {
        isStale: true,
        lastSuccessAtMs: stalest.lastSuccessAtMs,
        lastError: stalest.lastError,
    };
}

/** Previous poll's step counts per cascade — used to detect activity. */
const previousStepCounts = new Map<string, number>();

/** Models that have already triggered a low-quota notification (cleared when recovered). */
const quotaNotifiedModels = new Set<string>();

/** Previous poll's known trajectory IDs — used to detect new conversations. */
const previousTrajectoryIds = new Set<string>();

type ContextObservation = Pick<ContextUsage, 'contextUsed' | 'isEstimated' | 'model' | 'tokenUsageSource'>
    & Partial<Pick<ContextUsage, 'lastModelUsage'>>;
/** Compare like-for-like measurements, never an estimate against a provider count. */
const previousContextObservations = new Map<string, ContextObservation>();



/** Whether we've completed at least one poll cycle. */
let firstPollDone = false;

/** Prevents concurrent pollContextUsage() reentrance. */
let activePoll: symbol | undefined;
let accountingPoll: symbol | undefined;
let archivalInFlight: Promise<DailyArchivalResult> | undefined;
const catalogRefresh = new ModelCatalogRefresh();
let isRefreshingAuxiliaryMetadata = false;
let auxMetadataConsecutiveFailures = 0;
const MAX_AUX_METADATA_FAILURES = 3;
let modelMetadataGeneration = 0;
let userInfoVerifiedGeneration = -1;
let hasUnverifiedIdeBackendConfigs = false;
let cachedIdeQuotaSummaryFromVerifiedCli = false;
let lastIdeLsQuotaAtMs = 0;
let lastIdeUnverifiedCliAtMs = 0;
let idePinActionQueue: Promise<unknown> = Promise.resolve();

/** Do not carry tool-model availability across accounts or backend lifetimes. */
export function invalidateLiveModelMetadata(): void {
    backendEpoch++;
    modelMetadataGeneration++;
    userInfoVerifiedGeneration = -1;
    cachedIdeQuotaSummaryFromVerifiedCli = false;
    lastIdeLsQuotaAtMs = 0;
    lastIdeUnverifiedCliAtMs = 0;
    clearLiveModelSyncProvenance();
    windowSelectionState = advanceWindowBackendEpoch(windowSelectionState, backendEpoch);
    lockedMainCascadeId = windowSelectionState.lockedRootId;
    swarmRegistry.setBackendEpoch(backendEpoch);
    swarmPollScheduler.resetForBackendEpoch();
    swarmMemberInventory.reset();
    missingCascadeAbsenceCounts.clear();
    confirmedDeletedCascadeIds.clear();
    cascadeCompactionBoundaries.clear();
    branchStepPeaks.clear();
    gmEnhancedCascadeIds.clear();
    lastPublishedObservation = null;
    resetImageWorkflowCache();
    setAvailableImageModelIds([]);
    catalogRefresh.reset();
    isRefreshingAuxiliaryMetadata = false;
    auxMetadataConsecutiveFailures = 0;
    cachedOrchestratorSettings = null;
    cachedQuotaSummary = null;
    unverifiedIdeCliQuotaSummary = null;
    lsQuotaSummaryAvailable = false;
    lastContextBreakdown = null;
    lastContextBreakdownKey = '';
    lastTurnDiagnostics = null;
    if (typeof statusBar !== 'undefined') {
        statusBar.setPublishedObservation(null);
        statusBar.setOrchestratorSettings(null);
        statusBar.setQuotaSummary(null);
        statusBar.setStaleState(null);
        statusBar.setQuotaRunways(null);
        statusBar.setQuotaCapProjections(null);
        statusBar.clearStabilizedResetTimes();
    }
}

/** Prevents schedulePoll() from creating new timers after deactivate. */
// disposed declared at top of module

/** Generation counter — prevents orphan timer chains. */
// pollGeneration declared at top of module

/** The last known model identifier — used to show correct context limit in idle state. */
let lastKnownModel = '';

// ─── Exponential Backoff State ────────────────────────────────────────────────
let baseIntervalMs = 5000;
let currentIntervalMs = 5000;

// ─── LS PID Revalidation ──────────────────────────────────────────────────────
// BUG FIX: When Antigravity updates its LS, the old process may stay alive and
// keep responding to RPC calls with stale data. The plugin caches the old
// connection and never discovers the new LS. This counter forces periodic
// re-discovery to compare PIDs and detect stale connections.
let lsRevalidationCounter = 0;
/** Re-validate LS PID every N poll cycles. At 5s polling = ~30s. */
const LS_REVALIDATION_INTERVAL = 6;
/** Tracks consecutive polls where workspace has 0 RUNNING conversations. */
let consecutiveIdlePolls = 0;
/** If we're tracking a cascade and it stays IDLE for this many polls, assume stale LS. */
const STALE_LS_IDLE_THRESHOLD = 4;
/** Set after staleness check confirms same PID — avoids repeated discovery for genuinely idle workspaces. */
let stalenessConfirmedIdle = false;
let consecutiveFailures = 0;

// AbortController — cancel in-flight RPC requests on extension deactivate.
let abortController = new AbortController();

/** Last polled workspace URI — used to detect workspace switches mid-session. */
let lastPolledWorkspaceUri: string | undefined;

/** Map of cascadeId → remaining polls to show compression indicator. */
const compressionPersistCounters = new Map<string, number>();

export function hasSameUsageInputs(
    cached: ContextUsage | null | undefined,
    trajectory: Pick<TrajectorySummary, 'cascadeId' | 'stepCount' | 'lastModifiedTime' | 'status' | 'branchName'> & { trajectoryId?: string },
): cached is ContextUsage {
    return !!cached
        && !cached.hasGaps
        && cached.tokenUsageSource !== undefined
        && cached.imageWorkflow !== undefined
        && (!cached.compressionDetected || cached.checkpointCompressionDrop > 0)
        && trajectory.status !== CascadeStatus.RUNNING
        && cached.status === trajectory.status
        && cached.cascadeId === trajectory.cascadeId
        && (cached.trajectoryId || '') === (trajectory.trajectoryId || '')
        && cached.branchName === trajectory.branchName
        && cached.stepCount === trajectory.stepCount
        && cached.lastModifiedTime === trajectory.lastModifiedTime;
}

export function measuredContextDrop(
    previous: ContextObservation | undefined,
    current: ContextObservation & Pick<ContextUsage, 'contextLimit'>,
    isUndo: boolean,
): number {
    if (!previous || isUndo || previous.isEstimated || current.isEstimated
        || !previous.model || !current.model || !previous.tokenUsageSource
        || previous.tokenUsageSource !== current.tokenUsageSource
        || (resolveModelId(previous.model) || previous.model) !== (resolveModelId(current.model) || current.model)
        || !Number.isFinite(previous.contextUsed) || !Number.isFinite(current.contextUsed)
        || !Number.isFinite(current.contextLimit) || current.contextLimit <= 0) { return 0; }
    // A coordinator may keep its selected identity while an execution worker
    // reports a different context snapshot. That transition is not compression.
    const previousMeasuredModel = previous.lastModelUsage?.model || previous.model;
    const currentMeasuredModel = current.lastModelUsage?.model || current.model;
    if ((resolveModelId(previousMeasuredModel) || previousMeasuredModel)
        !== (resolveModelId(currentMeasuredModel) || currentMeasuredModel)) { return 0; }
    const drop = previous.contextUsed - current.contextUsed;
    return drop > current.contextLimit * 0.01 ? drop : 0;
}

function rehydrateUsageForDisplay(
    usage: ContextUsage,
    customLimits?: Record<string, number>,
): ContextUsage {
    const model = usage.model || usage.lastModelUsage?.model || lastKnownModel || '';
    const modelDisplayName = normalizeModelDisplayName(model);
    const limitModel = usage.tokenUsageSource === 'planner' && usage.lastModelUsage?.model
        ? usage.lastModelUsage.model
        : model;
    const contextLimit = getContextLimit(limitModel, customLimits);
    const usagePercent = contextLimit > 0 ? (usage.contextUsed / contextLimit) * 100 : 0;
    if (
        model === usage.model
        && modelDisplayName === usage.modelDisplayName
        && contextLimit === usage.contextLimit
        && usagePercent === usage.usagePercent
    ) {
        return usage;
    }
    return {
        ...usage,
        model,
        modelDisplayName,
        contextLimit,
        usagePercent,
    };
}

function hashText(text: string): string {
    let hash = 5381;
    for (let i = 0; i < text.length; i++) {
        hash = ((hash << 5) + hash) ^ text.charCodeAt(i);
    }
    return (hash >>> 0).toString(36);
}

function stableValueSignature(value: unknown): string {
    if (Array.isArray(value)) {
        return `[${value.map(stableValueSignature).join(',')}]`;
    }
    if (value && typeof value === 'object') {
        return `{${stableRecordSignature(value as Record<string, unknown>)}}`;
    }
    if (typeof value === 'string') {
        return hashText(value);
    }
    return String(value);
}

function stableRecordSignature(record: Record<string, unknown> | null | undefined): string {
    if (!record) { return ''; }
    return Object.entries(record)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, value]) => `${key}:${stableValueSignature(value)}`)
        .join('|');
}

function buildGMModelStatsSignature(summary: GMSummary): string {
    return Object.entries(summary.modelBreakdown)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([modelName, stats]) => {
            const cfg = stats.completionConfig;
            const cfgSig = cfg
                ? `${cfg.maxTokens},${cfg.temperature},${cfg.firstTemperature},${cfg.topK},${cfg.topP},${cfg.numCompletions},${cfg.stopPatternCount}`
                : '';
            return [
                modelName,
                stats.callCount,
                stats.stepsCovered,
                stats.totalInputTokens,
                stats.totalOutputTokens,
                stats.totalThinkingTokens,
                stats.totalCacheRead,
                stats.totalCacheCreation,
                stats.totalCredits,
                stats.avgTTFT,
                stats.minTTFT,
                stats.maxTTFT,
                stats.avgStreaming,
                stats.cacheHitRate,
                stats.responseModel,
                stats.apiProvider,
                stats.hasSystemPrompt ? 1 : 0,
                stats.toolCount,
                stats.promptSectionTitles.join(','),
                stats.totalRetries,
                stats.errorCount,
                stats.creditCallCount,
                stats.exactCallCount,
                stats.placeholderOnlyCalls,
                stats.contextWindowCapacity,
                cfgSig,
            ].join('~');
        })
        .join('||');
}

function buildGMConversationSignature(summary: GMSummary): string {
    return [...summary.conversations]
        .sort((a, b) => a.cascadeId.localeCompare(b.cascadeId))
        .map(conversation => {
            const latestCall = conversation.calls[conversation.calls.length - 1];
            const totalConvCredits = conversation.calls.reduce((sum, call) => sum + call.credits, 0);
            const callIds = conversation.calls
                .map(call => `${call.executionId || `${call.model}:${call.stepIndices.join(',')}`}:${call.createdAt || ''}`)
                .join(',');
            const checkpointSig = (conversation.checkpointSummaries || [])
                .map(cp => `${cp.checkpointNumber}:${cp.stepIndex}:${cp.tokens}:${hashText(cp.fullText || '')}`)
                .join(';');
            const contextSig = (conversation.systemContextItems || [])
                .map(item => `${item.type}:${item.stepIndex}:${item.tokens}:${item.label}:${hashText(item.fullText || '')}`)
                .join(';');
            return [
                conversation.cascadeId,
                conversation.title,
                conversation.totalSteps,
                conversation.coveredSteps,
                conversation.coverageRate,
                conversation.lifetimeCalls || 0,
                conversation.accountCredits || 0,
                conversation.calls.length,
                totalConvCredits,
                latestCall?.createdAt || '',
                latestCall?.responseModel || latestCall?.modelDisplay || latestCall?.model || '',
                callIds,
                checkpointSig,
                contextSig,
            ].join('~');
        })
        .join('||');
}

function buildGMSummarySignature(summary: GMSummary): string {
    const recentErrorEntriesSig = (summary.recentErrorEntries || [])
        .map(entry => `${entry.code}:${entry.createdAt}:${hashText(entry.message || '')}`)
        .join('|');
    const uniqueErrorsSig = (summary.uniqueErrors || [])
        .map(entry => `${entry.code}:${entry.firstSeen}:${hashText(entry.message || '')}`)
        .join('|');
    const toolCatalogSig = (summary.toolCatalog || [])
        .map(entry => `${entry.name}:${entry.firstSeen}:${hashText(entry.description || '')}`)
        .join('|');
    const contextGrowthSig = summary.contextGrowth
        .map(point => `${point.step}:${point.tokens}:${point.model}`)
        .join('|');

    return [
        summary.totalCalls,
        summary.totalStepsCovered,
        summary.totalCredits,
        summary.totalInputTokens,
        summary.totalOutputTokens,
        summary.totalCacheRead,
        summary.totalCacheCreation,
        summary.totalThinkingTokens,
        summary.totalRetryCount,
        summary.totalRetryTokens,
        summary.totalRetryCredits,
        stableRecordSignature(summary.stopReasonCounts),
        stableRecordSignature(summary.retryErrorCodes),
        stableRecordSignature(summary.toolCallCounts),
        stableRecordSignature(summary.toolCallCountsByConv as Record<string, unknown> | undefined),
        stableRecordSignature(summary.retryErrorCodesByConv as Record<string, unknown> | undefined),
        summary.recentErrors.map(item => hashText(item)).join('|'),
        recentErrorEntriesSig,
        uniqueErrorsSig,
        toolCatalogSig,
        contextGrowthSig,
        buildGMModelStatsSignature(summary),
        buildGMConversationSignature(summary),
    ].join('@@');
}

export function hasGMSummaryChanged(prev: GMSummary | null | undefined, next: GMSummary | null | undefined): boolean {
    if (!!prev !== !!next) { return true; }
    if (!prev || !next) { return false; }
    return buildGMSummarySignature(prev) !== buildGMSummarySignature(next);
}

/** Write GM summary to external file, stripping heavy text/metadata fields. */
function persistGMSummaryToFile(summary: GMSummary | null | undefined): void {
    durableFileGlobalState.update('gmDetailedSummary', summary ? slimSummaryForPersistence(summary) : null);
}

interface StateWriter {
    update(key: string, value: unknown): unknown;
}

export function persistClearedToolCatalog(
    tracker: GMTracker,
    globalState: StateWriter,
    fileState: StateWriter,
): GMSummary | null {
    tracker.clearToolCatalog();
    const summary = tracker.getCachedSummary();
    globalState.update('gmTrackerState', tracker.serialize());
    fileState.update('gmDetailedSummary', summary ? slimSummaryForPersistence(summary) : null);
    return summary;
}

export interface RunningTrajectorySelection {
    candidateId: string | null;
    selectionReason: string;
    qualifiedRunning: TrajectorySummary[];
    selectedOutsideWorkspace: boolean;
}

export function selectRunningTrajectoryCandidate(
    trajectories: TrajectorySummary[],
    qualifiedTrajectories: TrajectorySummary[],
    trackedCascadeId: string | null,
): RunningTrajectorySelection {
    const qualifiedRunning = qualifiedTrajectories.filter(t => t.status === CascadeStatus.RUNNING);

    if (qualifiedRunning.length > 0) {
        const currentStillRunning = qualifiedRunning.find(t => t.cascadeId === trackedCascadeId);
        if (currentStillRunning) {
            return {
                candidateId: currentStillRunning.cascadeId,
                selectionReason: 'tracked cascade is RUNNING',
                qualifiedRunning,
                selectedOutsideWorkspace: false,
            };
        }
        return {
            candidateId: qualifiedRunning[0].cascadeId,
            selectionReason: 'new RUNNING cascade in ws',
            qualifiedRunning,
            selectedOutsideWorkspace: false,
        };
    }

    // Shared LS instances can expose active cascades from another workspace even
    // when the IDE window keeps reporting a stale workspace URI after a switch.
    const crossWorkspaceRunning = trajectories
        .filter(t => t.status === CascadeStatus.RUNNING)
        .filter(t => !qualifiedTrajectories.some(q => q.cascadeId === t.cascadeId));

    if (crossWorkspaceRunning.length === 0) {
        return {
            candidateId: null,
            selectionReason: '',
            qualifiedRunning,
            selectedOutsideWorkspace: false,
        };
    }

    const selected = crossWorkspaceRunning[0];
    const hasWorkspaceUri = selected.workspaceUris.length > 0;
    return {
        candidateId: selected.cascadeId,
        selectionReason: hasWorkspaceUri
            ? 'RUNNING cascade from another workspace (cross-workspace tracking)'
            : 'RUNNING cascade without workspace (new conversation)',
        qualifiedRunning,
        selectedOutsideWorkspace: true,
    };
}

export function buildUsageScopeTrajectories(
    qualifiedTrajectories: TrajectorySummary[],
    trajectories: TrajectorySummary[],
    activeTrajectory: TrajectorySummary | null,
): TrajectorySummary[] {
    const scope = qualifiedTrajectories.length > 0 ? qualifiedTrajectories : trajectories;
    if (!activeTrajectory || scope.some(t => t.cascadeId === activeTrajectory.cascadeId)) {
        return scope;
    }
    return [activeTrajectory, ...scope];
}

function getIdeKnownAccountCount(): number {
    return countDistinctKnownAccounts({
        emails: [cachedUserInfo?.email, currentAccountEmail],
        snapshotEmails: accountSnapshots.keys(),
        billingDaysMap,
        durableGlobalBucket: durableState?.globalBucket() ?? null,
        dailyLedger: typeof dailyLedger !== 'undefined' ? dailyLedger : null,
        estimatorSeriesKeys: quotaCapCoordinator.estimator.getKnownSeriesKeys(),
    });
}

let isIdeAccountSwitchInProgress = false;
let inFlightIdeAgyLaunchMeta: { launchAccount: string; lsGeneration: number } | null = null;

function resolveIdeDisplayQuotaSummary(): UserQuotaSummary | null {
    if (hasUnverifiedIdeBackendConfigs && currentAccountEmail) { return null; }
    if (lsQuotaSummaryAvailable && cachedQuotaSummary) {
        return cachedQuotaSummary;
    }
    if (!lsQuotaSummaryAvailable && unverifiedIdeCliQuotaSummary && lastIdeUnverifiedCliAtMs >= lastIdeLsQuotaAtMs) {
        return unverifiedIdeCliQuotaSummary;
    }
    return cachedQuotaSummary ?? (!lsQuotaSummaryAvailable ? unverifiedIdeCliQuotaSummary : null);
}

export function resolveIdeEffectiveShowQuotaValue(): {
    panelShowQuotaValue: boolean;
    statusBarShowQuotaValue: boolean;
} {
    const panelCfg = vscode.workspace.getConfiguration('anticlaudex');
    const panelVal = Boolean(sharedAppSettings.showQuotaValue || panelCfg.get<boolean>('showQuotaValue', false));
    const barCfg = quotaStatusBarConfiguration();
    const barInspect = typeof barCfg.inspect === 'function'
        ? barCfg.inspect<boolean>('statusBar.showQuotaValue')
        : undefined;
    const explicitBarSetting = barInspect
        ? (barInspect.workspaceFolderValue
            ?? barInspect.workspaceValue
            ?? barInspect.globalValue)
        : undefined;
    const barVal = typeof explicitBarSetting === 'boolean'
        ? explicitBarSetting
        : Boolean(
            panelVal
            || sharedAppSettings.statusBarShowQuotaValue
            || sharedAppSettings.statusbarShowQuotaValue
            || barCfg.get<boolean>('statusBar.showQuotaValue', false),
        );
    return { panelShowQuotaValue: panelVal, statusBarShowQuotaValue: barVal };
}

function redactIdeTextForPrivacy(raw: string): string {
    if (!raw) { return raw; }
    let out = raw;
    const knownEmails = new Set<string>();
    if (cachedUserInfo?.email) { knownEmails.add(cachedUserInfo.email); }
    if (currentAccountEmail) { knownEmails.add(currentAccountEmail); }
    for (const k of accountSnapshots.keys()) { knownEmails.add(k); }
    for (const k of Object.keys(billingDaysMap)) { knownEmails.add(k); }
    for (const email of [...knownEmails].sort((a, b) => b.length - a.length)) {
        if (!email) { continue; }
        const handle = getOpaqueAccountHandle(email);
        const escaped = email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        out = out.replace(new RegExp(escaped, 'gi'), () => handle);
    }
    out = out.replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, (m) => getOpaqueAccountHandle(m));
    if (cachedUserInfo?.name && cachedUserInfo.name.length >= 2) {
        const escapedName = cachedUserInfo.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        out = out.replace(new RegExp(escapedName, 'g'), '[redacted]');
    }
    return out;
}

function buildIdeAgyUsageCliUiStatus(nowMs = Date.now(), privacyMasked = true): Partial<AgyUsageCliUiStatus> {
    const raw = buildAgyUsageCliUiStatusFromRunner(ideAgyUsageRunner.getStatus(nowMs), {
        accountVerified: lastIdeAgyAccountVerified,
        source: lastIdeAgySource,
    });
    const rawIsolated = formatIsolatedAgyQuotaSummaryText(
        unverifiedIdeCliQuotaSummary,
        sharedAppSettings.quotaDirectionMode ?? 'remaining',
        { privacyMasked, redactFn: redactIdeTextForPrivacy },
    );
    if (!privacyMasked) {
        return rawIsolated ? { ...raw, isolatedQuotaText: rawIsolated } : raw;
    }
    return {
        ...raw,
        lastError: typeof raw.lastError === 'string' && raw.lastError
            ? redactIdeTextForPrivacy(raw.lastError)
            : raw.lastError,
        ...(rawIsolated ? { isolatedQuotaText: redactIdeTextForPrivacy(rawIsolated) } : {}),
    };
}

export function resolveIdeQuotaCapAccountKey(explicitAccount?: string | null): string {
    const trimmed = (explicitAccount ?? '').trim();
    if (trimmed) {
        return trimmed;
    }
    const activeEmail = (cachedUserInfo?.email || currentAccountEmail || '').trim();
    if (activeEmail) {
        return activeEmail;
    }
    if (
        getIdeKnownAccountCount() === 0
        && !lsQuotaSummaryAvailable
        && cachedModelConfigs.length === 0
        && unverifiedIdeCliQuotaSummary !== null
    ) {
        return UNVERIFIED_CLI_ACCOUNT_KEY;
    }
    return 'default';
}

function observeIdeQuotaCaps(
    nowMs = Date.now(),
    overrideOpts?: {
        account?: string | null;
        configs?: readonly ModelConfig[];
        quotaSummary?: UserQuotaSummary | null;
        includeAccountCalls?: boolean;
        gmSummary?: GMSummary | null;
    },
): boolean {
    const account = overrideOpts?.account !== undefined && overrideOpts.account !== null && overrideOpts.account.trim()
        ? overrideOpts.account.trim()
        : resolveIdeQuotaCapAccountKey(overrideOpts?.account);
    const isRealNamedAccount = account !== 'default' && account !== UNVERIFIED_CLI_ACCOUNT_KEY;
    // Keep unidentified backend configs (`userInfo: null` or post-`invalidateLiveModelMetadata`) strictly
    // display-only until `userInfo.email` is verified in the current `modelMetadataGeneration`!
    if (isRealNamedAccount && overrideOpts?.quotaSummary === undefined && userInfoVerifiedGeneration !== modelMetadataGeneration) {
        return false;
    }
    const canUseBackendConfigs = !isRealNamedAccount || userInfoVerifiedGeneration === modelMetadataGeneration;
    const configs = overrideOpts?.configs !== undefined
        ? overrideOpts.configs
        : (account === UNVERIFIED_CLI_ACCOUNT_KEY || !canUseBackendConfigs ? [] : cachedModelConfigs);
    const quotaSummary = overrideOpts?.quotaSummary !== undefined
        ? overrideOpts.quotaSummary
        : (account === UNVERIFIED_CLI_ACCOUNT_KEY ? unverifiedIdeCliQuotaSummary : (canUseBackendConfigs ? cachedQuotaSummary : null));
    const gmSummary = overrideOpts?.gmSummary !== undefined ? overrideOpts.gmSummary
        : typeof gmTracker !== 'undefined' ? gmTracker.getUiSummary('readonly') : lastGMSummary;
    const observed = observeQuotaCapFromTelemetry({
        estimator: quotaCapCoordinator.estimator,
        account,
        configs,
        quotaSummary,
        activeModelId: currentUsage?.model,
        dailyLedger: typeof dailyLedger !== 'undefined' ? dailyLedger : null,
        gmSummary,
        customPricing: typeof pricingStore !== 'undefined' ? pricingStore.getCustom() : {},
        orchestratorPricingMode: sharedAppSettings.orchestratorPricingMode,
        includeAccountCalls: overrideOpts?.includeAccountCalls ?? (account !== UNVERIFIED_CLI_ACCOUNT_KEY),
        nowMs,
    });
    quotaCapCoordinator.persistIfDirty(durableState);
    return observed;
}

export function getIdeQuotaCapSummary(options?: {
    privacyMasked?: boolean;
    nowMs?: number;
    showQuotaValueOverride?: boolean;
}): QuotaCapUiSummary {
    const nowMs = options?.nowMs ?? Date.now();
    const privacyMasked = options?.privacyMasked ?? true;
    const { panelShowQuotaValue } = resolveIdeEffectiveShowQuotaValue();
    const account = resolveIdeQuotaCapAccountKey();
    const isUnverifiedCli = account === UNVERIFIED_CLI_ACCOUNT_KEY;
    const isRealAcct = account !== 'default' && !isUnverifiedCli;
    const ideBackendVerified = userInfoVerifiedGeneration === modelMetadataGeneration;
    const allowLiveConfigs = !isUnverifiedCli && (!isRealAcct || (ideBackendVerified && !hasUnverifiedIdeBackendConfigs));
    const allowLiveQuotaSummary = !isRealAcct || (ideBackendVerified && !hasUnverifiedIdeBackendConfigs) || cachedIdeQuotaSummaryFromVerifiedCli;
    const built = buildQuotaCapUiSummary(quotaCapCoordinator.estimator, {
        account,
        configs: allowLiveConfigs ? cachedModelConfigs : [],
        // Strictly pass verified `cachedQuotaSummary` ONLY for named accounts — never unverified CLI or unidentified backend!
        quotaSummary: isUnverifiedCli
            ? unverifiedIdeCliQuotaSummary
            : (allowLiveQuotaSummary ? cachedQuotaSummary : null),
        displayCurrency: {
            code: sharedAppSettings.displayCurrency,
            ...(sharedAppSettings.customFxRate !== null && sharedAppSettings.customFxRate > 0
                ? {
                    customRatePerUsd: sharedAppSettings.customFxRate,
                    ...(sharedAppSettings.customFxCurrency ? { customFxCurrency: sharedAppSettings.customFxCurrency } : {}),
                }
                : {}),
        },
        customFxRate: sharedAppSettings.customFxRate,
        customFxCurrency: sharedAppSettings.customFxCurrency,
        quotaWindowMode: sharedAppSettings.quotaWindowMode,
        quotaDirectionMode: sharedAppSettings.quotaDirectionMode,
        privacyMask: privacyMasked,
        privacyMasked,
        showQuotaValue: options?.showQuotaValueOverride ?? panelShowQuotaValue,
        isCustomModelActive: isCustomModel(currentUsage?.model, currentUsage?.modelDisplayName),
        agyUsageCliStatus: buildIdeAgyUsageCliUiStatus(nowMs, privacyMasked),
    });
    if (!privacyMasked) {
        return built;
    }
    const coreRedacted = redactQuotaCapSummaryForPrivacy(built, {
        accountHandle: isRealAcct ? getOpaqueAccountHandle(account) : account,
        redactFn: redactIdeTextForPrivacy,
    });
    const scrubPoolEntry = (p: QuotaCapUiSummary['pools'][string]): QuotaCapUiSummary['pools'][string] => {
        const safePool = redactIdeTextForPrivacy(p.pool);
        const safeLabel = redactIdeTextForPrivacy(p.label);
        const scrubWin = (w: typeof p.fiveHour) => ({
            ...w,
            projection: {
                ...w.projection,
                pool: safePool,
                seriesKey: redactIdeTextForPrivacy(w.projection.seriesKey),
            },
        });
        const fiveHour = scrubWin(p.fiveHour);
        const weekly = scrubWin(p.weekly);
        return {
            ...p,
            pool: safePool,
            label: safeLabel,
            fiveHour,
            weekly,
            primary: p.primaryWindow === '7d' ? weekly : fiveHour,
        };
    };
    const safePools: QuotaCapUiSummary['pools'] = {};
    for (const [k, p] of Object.entries(coreRedacted.pools)) {
        const sp = scrubPoolEntry(p);
        safePools[redactIdeTextForPrivacy(k) || sp.pool] = sp;
    }
    return {
        ...coreRedacted,
        pools: safePools,
        tightestPool: coreRedacted.tightestPool ? scrubPoolEntry(coreRedacted.tightestPool) : null,
    };
}

function isIdeAgyLaunchStale(
    launchMeta: { launchAccount: string; lsGeneration: number } | undefined,
    trigger: 'manual' | 'auto_fallback',
): boolean {
    if (!launchMeta) {
        return false;
    }
    if (launchMeta.lsGeneration !== modelMetadataGeneration) {
        return true;
    }
    const currentAcct = (cachedUserInfo?.email || currentAccountEmail || '').trim();
    if (Boolean(launchMeta.launchAccount) !== Boolean(currentAcct)) {
        return true;
    }
    if (launchMeta.launchAccount && normalizeQuotaCapAccount(launchMeta.launchAccount) !== normalizeQuotaCapAccount(currentAcct)) {
        return true;
    }
    if (trigger === 'auto_fallback' && lsQuotaSummaryAvailable) {
        return true;
    }
    return false;
}

function applyIdeAgyUsageResult(
    res: AgyUsageRunResult,
    nowMs = Date.now(),
    launchMeta?: { launchAccount: string; lsGeneration: number },
): boolean {
    if (isIdeAgyLaunchStale(launchMeta, res.trigger)) {
        return false;
    }
    lastIdeAgyAccountVerified = res.accountVerified;
    lastIdeAgySource = res.trigger;
    if (res.ok && res.summary) {
        if (res.accountVerified) {
            if (!lsQuotaSummaryAvailable || res.trigger === 'manual') {
                cachedQuotaSummary = res.summary;
                cachedIdeQuotaSummaryFromVerifiedCli = true;
                lastIdeLsQuotaAtMs = nowMs;
                if (typeof statusBar !== 'undefined') {
                    statusBar.setQuotaSummary(res.summary);
                }
            }
            observeIdeQuotaCaps(nowMs, {
                account: res.estimatorAccountKey,
                configs: userInfoVerifiedGeneration === modelMetadataGeneration ? cachedModelConfigs : [],
                quotaSummary: res.summary,
                includeAccountCalls: true,
            });
            recordQuotaRunwaysFromState(
                userInfoVerifiedGeneration === modelMetadataGeneration ? cachedModelConfigs : [],
                cachedQuotaSummary,
            );
            if (typeof statusBar !== 'undefined') {
                statusBar.setQuotaRunways(getCurrentQuotaRunways());
            }
        } else {
            // Keep unverified CLI quota strictly separate from verified LS `cachedQuotaSummary`
            // (never feeding `res.summary` into a named account's estimator), while surfacing
            // display fallback when LS quota RPC is unavailable!
            unverifiedIdeCliQuotaSummary = res.summary;
            lastIdeUnverifiedCliAtMs = nowMs;
            if (!lsQuotaSummaryAvailable && typeof statusBar !== 'undefined') {
                statusBar.setQuotaSummary(res.summary);
            }
            observeIdeQuotaCaps(nowMs, {
                account: UNVERIFIED_CLI_ACCOUNT_KEY,
                configs: [],
                quotaSummary: res.summary,
                includeAccountCalls: false,
            });
        }
        syncStatusBarTelemetry(true);
        if (isMonitorPanelVisible()) {
            updateMonitorPanel(makePanelPayload());
        }
    } else {
        if (res.status === 'binary_not_found') {
            unverifiedIdeCliQuotaSummary = null;
            lastIdeUnverifiedCliAtMs = 0;
            if (!lsQuotaSummaryAvailable && typeof statusBar !== 'undefined') {
                statusBar.setQuotaSummary(cachedQuotaSummary);
            }
            syncStatusBarTelemetry(true);
        }
        if (isMonitorPanelVisible()) {
            updateMonitorPanel(makePanelPayload());
        }
    }
    return true;
}

function maybeTriggerIdeAutoAgyUsageFallback(nowMs = Date.now()): void {
    if (disposed || lsQuotaSummaryAvailable || ideEnableAgyAutoFallbackOverride === false) {
        return;
    }
    if (process.env.VITEST && ideEnableAgyAutoFallbackOverride !== true && !ideAgyUsageTestOverride) {
        return;
    }
    if (ideAgyUsageRunner.isRunning() || ideAgyUsageRunner.getStatus(nowMs).autoCooldownRemainingMs > 0) {
        return;
    }
    const launchAccount = (cachedUserInfo?.email || currentAccountEmail || '').trim();
    const lsGeneration = modelMetadataGeneration;
    const flightMeta = { launchAccount, lsGeneration };
    inFlightIdeAgyLaunchMeta = flightMeta;
    void ideAgyUsageRunner.run({
        pollBackend: cachedLsInfo ?? undefined,
        trigger: 'auto_fallback',
        nowMs,
        activeAccountEmail: launchAccount || null,
        knownAccountCount: getIdeKnownAccountCount(),
        signal: abortController.signal,
    }).then((res) => {
        if (!ideAgyUsageRunner.isRunning() && inFlightIdeAgyLaunchMeta === flightMeta) {
            inFlightIdeAgyLaunchMeta = null;
        }
        if (!disposed) {
            applyIdeAgyUsageResult(res, Date.now(), flightMeta);
        }
    }).catch(() => {
        if (!ideAgyUsageRunner.isRunning() && inFlightIdeAgyLaunchMeta === flightMeta) {
            inFlightIdeAgyLaunchMeta = null;
        }
    });
}

export async function calibrateIdeAgyUsage(options?: {
    privacyMasked?: boolean;
    accountHandle?: string;
    redactFn?: (text: string) => string;
}): Promise<CalibrateAgyUsageActionPayload> {
    const nowMs = Date.now();
    const callerAccount = (cachedUserInfo?.email || currentAccountEmail || '').trim();
    const callerGeneration = modelMetadataGeneration;
    // Bind `(launchAccount, lsGeneration)` strictly to the spawned flight (never post-coalesce caller state!)
    const flightMeta = ideAgyUsageRunner.isRunning() && inFlightIdeAgyLaunchMeta
        ? inFlightIdeAgyLaunchMeta
        : { launchAccount: callerAccount, lsGeneration: callerGeneration };
    if (!ideAgyUsageRunner.isRunning() || !inFlightIdeAgyLaunchMeta) {
        inFlightIdeAgyLaunchMeta = flightMeta;
    }
    let res: AgyUsageRunResult;
    try {
        res = await ideAgyUsageRunner.run({
            pollBackend: cachedLsInfo ?? undefined,
            trigger: 'manual',
            nowMs,
            activeAccountEmail: callerAccount || null,
            knownAccountCount: getIdeKnownAccountCount(),
            signal: abortController.signal,
        });
    } finally {
        if (!ideAgyUsageRunner.isRunning() && inFlightIdeAgyLaunchMeta === flightMeta) {
            inFlightIdeAgyLaunchMeta = null;
        }
    }
    const applied = applyIdeAgyUsageResult(res, Date.now(), flightMeta);
    const effectiveRes: AgyUsageRunResult = applied
        ? res
        : {
            ...res,
            ok: false,
            status: 'aborted',
            summary: null,
            errorMessage: 'Discarded stale agy usage calibration after account or backend change.',
        };
    const privacyMasked = options?.privacyMasked ?? true;
    const isRealAcct = Boolean(
        effectiveRes.estimatorAccountKey
        && effectiveRes.estimatorAccountKey !== 'default'
        && effectiveRes.estimatorAccountKey !== UNVERIFIED_CLI_ACCOUNT_KEY,
    );
    return formatCalibrateAgyUsageActionPayload(effectiveRes, {
        privacyMasked,
        accountHandle: options?.accountHandle ?? (isRealAcct ? getOpaqueAccountHandle(effectiveRes.estimatorAccountKey) : undefined),
        redactFn: options?.redactFn ?? redactIdeTextForPrivacy,
    });
}

function rollbackSingleQuotaCapSeries(
    estimator: QuotaCapEstimator,
    targetDurState: DurableState | undefined,
    seriesKey: string,
    prevPin: PinnedQuotaCapBaseline | null,
    prevTombstone: number | undefined,
    coordinatorHandledDiskRollback: boolean,
): void {
    const internalMaps = estimator as unknown as {
        pinnedBaselines?: Map<string, PinnedQuotaCapBaseline>;
        unpinnedTombstones?: Map<string, number>;
    };
    if (internalMaps.pinnedBaselines instanceof Map && internalMaps.unpinnedTombstones instanceof Map) {
        if (prevPin) {
            internalMaps.pinnedBaselines.set(seriesKey, prevPin);
        } else {
            internalMaps.pinnedBaselines.delete(seriesKey);
        }
        if (prevTombstone !== undefined) {
            internalMaps.unpinnedTombstones.set(seriesKey, prevTombstone);
        } else {
            internalMaps.unpinnedTombstones.delete(seriesKey);
        }
    } else {
        const curSnap = estimator.serialize();
        if (prevPin) {
            curSnap.pinnedBaselines[seriesKey] = prevPin;
        } else {
            delete curSnap.pinnedBaselines[seriesKey];
        }
        if (prevTombstone !== undefined) {
            curSnap.unpinnedTombstones = { ...(curSnap.unpinnedTombstones || {}), [seriesKey]: prevTombstone };
        } else if (curSnap.unpinnedTombstones) {
            delete curSnap.unpinnedTombstones[seriesKey];
        }
        estimator.restore(curSnap);
    }
    if (!coordinatorHandledDiskRollback && targetDurState) {
        const diskSnap = targetDurState.getQuotaCapState();
        if (diskSnap) {
            const nextPinned = { ...(diskSnap.pinnedBaselines || {}) };
            if (prevPin) {
                nextPinned[seriesKey] = prevPin;
            } else {
                delete nextPinned[seriesKey];
            }
            const nextTombs = { ...(diskSnap.unpinnedTombstones || {}) };
            if (prevTombstone !== undefined) {
                nextTombs[seriesKey] = prevTombstone;
            } else {
                delete nextTombs[seriesKey];
            }
            targetDurState.updateQuotaCapState({
                ...diskSnap,
                pinnedBaselines: nextPinned,
                unpinnedTombstones: nextTombs,
            });
        }
    }
}

export async function pinIdeQuotaCapBaseline(
    pool: string,
    window: '5h' | '7d',
    impliedCapUsd?: number,
): Promise<{ ok: boolean; error?: string }> {
    const cleanPool = pool.trim().toLowerCase();
    if (!cleanPool) { return { ok: false, error: 'Missing quota pool' }; }
    const win: QuotaCapWindow = window === '7d' ? '7d' : '5h';
    // Capture caller's active account BEFORE entering `idePinActionQueue` so a mid-flight account switch
    // while an earlier pin flushes never pins the newly switched account!
    const account = resolveIdeQuotaCapAccountKey();
    observeIdeQuotaCaps(Date.now(), { account });
    const task = idePinActionQueue.then(async (): Promise<{ ok: boolean; error?: string }> => {
        const nowMs = Date.now();
        if (normalizeQuotaCapAccount(resolveIdeQuotaCapAccountKey()) === normalizeQuotaCapAccount(account)) {
            observeIdeQuotaCaps(nowMs, { account });
        }
        const { seriesKey } = resolveQuotaCapSeriesKey({ account, pool: cleanPool, window: win });
        const beforeSnap = quotaCapCoordinator.estimator.serialize();
        const prevPin: PinnedQuotaCapBaseline | null = beforeSnap.pinnedBaselines[seriesKey]
            ? { ...beforeSnap.pinnedBaselines[seriesKey] }
            : null;
        const prevTombstone = beforeSnap.unpinnedTombstones?.[seriesKey];
        const pinned = quotaCapCoordinator.pinBaseline({
            account,
            pool: cleanPool,
            window: win,
            impliedCapUsd,
            nowMs,
        });
        if (!pinned) {
            return { ok: false, error: 'No estimated quota cap available to pin yet' };
        }
        if (durableState) {
            const persistFn = quotaCapCoordinator.persistAndFlush as (
                ds: DurableState,
                rb?: { seriesKey: string; prevPin: PinnedQuotaCapBaseline | null; prevTombstone?: number },
            ) => Promise<{ committed: boolean; error?: string }>;
            const receipt = await persistFn.call(quotaCapCoordinator, durableState, { seriesKey, prevPin, prevTombstone });
            if (!receipt.committed) {
                rollbackSingleQuotaCapSeries(
                    quotaCapCoordinator.estimator,
                    durableState,
                    seriesKey,
                    prevPin,
                    prevTombstone,
                    persistFn.length >= 2,
                );
                return { ok: false, error: receipt.error || 'Failed to persist quota cap baseline' };
            }
        }
        syncStatusBarTelemetry(true);
        return { ok: true };
    });
    idePinActionQueue = task.then(() => undefined, () => undefined);
    return task;
}

export async function unpinIdeQuotaCapBaseline(
    pool: string,
    window: '5h' | '7d',
): Promise<{ ok: boolean; error?: string }> {
    const cleanPool = pool.trim().toLowerCase();
    if (!cleanPool) { return { ok: false, error: 'Missing quota pool' }; }
    const win: QuotaCapWindow = window === '7d' ? '7d' : '5h';
    const account = resolveIdeQuotaCapAccountKey();
    const task = idePinActionQueue.then(async (): Promise<{ ok: boolean; error?: string }> => {
        const { seriesKey } = resolveQuotaCapSeriesKey({ account, pool: cleanPool, window: win });
        const beforeSnap = quotaCapCoordinator.estimator.serialize();
        const prevPin: PinnedQuotaCapBaseline | null = beforeSnap.pinnedBaselines[seriesKey]
            ? { ...beforeSnap.pinnedBaselines[seriesKey] }
            : null;
        const prevTombstone = beforeSnap.unpinnedTombstones?.[seriesKey];
        quotaCapCoordinator.unpinBaseline({
            account,
            pool: cleanPool,
            window: win,
            nowMs: Date.now(),
        });
        if (durableState) {
            const persistFn = quotaCapCoordinator.persistAndFlush as (
                ds: DurableState,
                rb?: { seriesKey: string; prevPin: PinnedQuotaCapBaseline | null; prevTombstone?: number },
            ) => Promise<{ committed: boolean; error?: string }>;
            const receipt = await persistFn.call(quotaCapCoordinator, durableState, { seriesKey, prevPin, prevTombstone });
            if (!receipt.committed) {
                rollbackSingleQuotaCapSeries(
                    quotaCapCoordinator.estimator,
                    durableState,
                    seriesKey,
                    prevPin,
                    prevTombstone,
                    persistFn.length >= 2,
                );
                return { ok: false, error: receipt.error || 'Failed to persist quota cap baseline removal' };
            }
        }
        syncStatusBarTelemetry(true);
        return { ok: true };
    });
    idePinActionQueue = task.then(() => undefined, () => undefined);
    return task;
}

// Keep the tracking target for the next poll, but don't present it as live after an empty list.
function panelCascadeId(): string | undefined {
    return currentUsage?.cascadeId ?? (statusBar?.monitorStatus?.state === 'empty' ? undefined : trackedCascadeId ?? undefined);
}

function makePanelPayload(extra: Partial<PanelPayload> = {}, options?: { deferExternalScan?: boolean }): PanelPayload {
    const gmSummary = gmTracker.getUiSummary('readonly');
    const gmFullSummary = gmTracker.getUiFullSummary('readonly');
    const activeId = panelCascadeId();
    const workspaceUris = getWorkspaceUris();
    const extProviders = options?.deferExternalScan
        ? lastExternalProviders
        : (lastExternalProviders ?? refreshExternalProviders(workspaceUris, false));
    const extLoading = Boolean(options?.deferExternalScan && !lastExternalProviders);
    const workspaceUri = workspaceUris[0];
    const isCustomActive = isCustomModel(currentUsage?.model, currentUsage?.modelDisplayName);
    const quotaRunways = getCurrentQuotaRunways();
    const staleState = getCurrentStaleState();
    const conversationOptions: ConversationOption[] = buildConversationOptions(
        lastTrajectories,
        activeId ?? null,
        windowSelectionState.lockedRootId ?? lockedMainCascadeId,
        {
            workspaceUris,
            knownSubagentIds: knownSubagentCascadeIds,
            ...getWorkspaceNormOptions(),
        },
    );
    const root = lastPublishedObservation?.rootCascadeId;
    const custom = pricingStore.getCustom();
    const costs = liveCosts(dailyLedger, gmSummary, activeId, custom, sharedAppSettings.orchestratorPricingMode);
    const group = root ? lastSwarmTopology?.groupsByRootId.get(root) : undefined;
    const swarmConversations = group ? gmTracker.getGroupCostConversations([group.rootId, ...group.memberIds]) : [];
    const swarmGroupCost = priceSwarmGroup(group, swarmConversations, call => {
        const model = selectPricingModel(call.model || call.modelDisplay, call.responseModel, custom);
        const price = findPricingForDate(model, custom, call.createdAt || '', undefined, sharedAppSettings.orchestratorPricingMode);
        return measuredCallCost(call, price);
    });
    return {
        currentUsage,
        monitorStatus: statusBar?.monitorStatus,
        allTrajectoryUsages,
        allTrajectories: lastTrajectories,
        modelConfigs: cachedModelConfigs,
        userInfo: cachedUserInfo,
        workspaceUri,
        activitySummary: activityTracker?.getSummary() ?? null,
        archives: activityTracker?.getArchives(),
        activityTracker,
        gmSummary,
        gmFullSummary,
        gmConversations: monitorStore.getLiveGMConversations(gmFullSummary?.conversations),
        pricingStore,
        dailyStore,
        storageDiagnostics: getStorageDiagnostics(),
        modelDNA: persistedModelDNA,
        accountSnapshots: getAccountSnapshotArray(),
        ledgerDateKey: dailyLedger.dateKey,
        todayLedgerActive: dailyLedger.getTodayActive(),
        customPricing: custom,
        ledgerSettled: dailyLedger.getSettledEntries(),
        orchestratorSettings: cachedOrchestratorSettings,
        quotaSummary: resolveIdeDisplayQuotaSummary(),
        todayCostUsd: costs.todayCostUsd > 0 ? costs.todayCostUsd : undefined,
        sessionCostUsd: costs.sessionCostUsd > 0 ? costs.sessionCostUsd : undefined,
        contextBreakdown: lastContextBreakdown,
        turnDiagnostics: lastTurnDiagnostics,
        quotaRunways,
        isCustomModelActive: isCustomActive,
        staleState,
        conversationOptions,
        activeConversationId: activeId ?? null,
        pinnedConversationId,
        lockToMainAgent,
        cliDays: getCachedCliUsageDays(false),
        orchestratorPricingMode: sharedAppSettings.orchestratorPricingMode,
        appSettings: getSharedAppSettings(),
        updateStatus: lastUpdateStatusView,
        publishedObservation: lastPublishedObservation,
        windowSelectionState,
        swarmTopology: lastSwarmTopology,
        swarmGroupCost,
        quotaCapSummary: getIdeQuotaCapSummary({ privacyMasked: true }),
        quotaCapEstimator: quotaCapCoordinator.estimator,
        agyUsageCliStatus: buildIdeAgyUsageCliUiStatus(),
        showQuotaValue: resolveIdeEffectiveShowQuotaValue().panelShowQuotaValue,
        externalProviders: extProviders,
        ...(extLoading ? { externalProvidersLoading: true } : { externalProvidersLoading: false }),
        providerCacheSizes: lastProviderCacheSizes,
        antigravityPoolContexts: lastAntigravityPoolContexts,
        agentActivityState: agentActivityTracker.getState(),
        quotaAlerts: getIdeQuotaAlerts({ privacyMasked: true }),
        roadmapPlans: lastRoadmapPlans,
        planCliStatuses: lastPlanCliStatuses,
        ...extra,
    };
}

/** Compare auxiliary live metadata payloads structurally to skip redundant status bar & panel refreshes. */
export function hasAuxiliaryMetadataChanged(prev: unknown, next: unknown): boolean {
    if (prev === next) { return false; }
    if (!prev || !next) { return true; }
    try {
        return JSON.stringify(prev) !== JSON.stringify(next);
    } catch {
        return true;
    }
}

/**
 * Refresh auxiliary live metadata (global Orchestrator Settings + dual-window
 * RetrieveUserQuotaSummary) non-blockingly in the background.
 * Guarded by in-flight dedup, per-generation failure backoff, and modelMetadataGeneration
 * so a stalled JetboxSubscribeToState stream never blocks core trajectory/context polling.
 */
function triggerLiveAuxiliaryMetadataRefresh(
    ls: LSInfo,
    configs: readonly ModelConfig[],
    generation: number,
    signal?: AbortSignal,
): void {
    if (isRefreshingAuxiliaryMetadata || auxMetadataConsecutiveFailures >= MAX_AUX_METADATA_FAILURES) {
        return;
    }
    isRefreshingAuxiliaryMetadata = true;
    void (async () => {
        try {
            const [orchRes, quotaRes] = await Promise.allSettled([
                fetchOrchestratorSettings(ls, configs, signal),
                fetchUserQuotaSummary(ls, signal),
            ]);
            if (generation !== modelMetadataGeneration || disposed || (hasUnverifiedIdeBackendConfigs && currentAccountEmail)) { return; }
            let updated = false;
            const gotOrch = orchRes.status === 'fulfilled' && !!orchRes.value;
            const gotQuota = quotaRes.status === 'fulfilled' && !!quotaRes.value;
            lsQuotaSummaryAvailable = gotQuota;
            if (gotOrch) {
                const orchChanged = hasAuxiliaryMetadataChanged(cachedOrchestratorSettings, orchRes.value);
                cachedOrchestratorSettings = orchRes.value;
                if (typeof statusBar !== 'undefined') {
                    statusBar.setOrchestratorSettings(orchRes.value);
                }
                if (orchChanged) { updated = true; }
            }
            if (gotQuota) {
                const quotaChanged = hasAuxiliaryMetadataChanged(cachedQuotaSummary, quotaRes.value);
                cachedQuotaSummary = quotaRes.value;
                cachedIdeQuotaSummaryFromVerifiedCli = false;
                lastIdeLsQuotaAtMs = Date.now();
                if (userInfoVerifiedGeneration === modelMetadataGeneration || !(cachedUserInfo?.email || currentAccountEmail)) {
                    recordQuotaRunwaysFromState(cachedModelConfigs, cachedQuotaSummary);
                }
                observeIdeQuotaCaps();
                const activeSnapEmail = cachedUserInfo?.email?.trim() || currentAccountEmail;
                const liveWeeklyPools = extractWeeklyPoolsFromSummary(cachedQuotaSummary);
                if (activeSnapEmail && liveWeeklyPools && accountSnapshots.has(activeSnapEmail)) {
                    const curSnap = accountSnapshots.get(activeSnapEmail)!;
                    accountSnapshots.set(activeSnapEmail, { ...curSnap, weeklyPools: liveWeeklyPools });
                    persistAccountSnapshots();
                }
                evaluateIdeWeeklyQuotaAlerts();
                if (typeof statusBar !== 'undefined') {
                    statusBar.setQuotaSummary(quotaRes.value);
                    statusBar.setQuotaRunways(getCurrentQuotaRunways());
                    statusBar.setQuotaCapProjections(buildStatusBarQuotaCapProjections(getIdeQuotaCapSummary({ privacyMasked: true })));
                }
                if (quotaChanged) { updated = true; }
            } else {
                maybeTriggerIdeAutoAgyUsageFallback();
            }
            if (gotOrch || gotQuota) {
                auxMetadataConsecutiveFailures = 0;
            } else {
                auxMetadataConsecutiveFailures++;
            }
            if (updated) {
                if (typeof statusBar !== 'undefined') {
                    statusBar.refreshFromConfig();
                }
                if (isMonitorPanelVisible()) {
                    updateMonitorPanel(makePanelPayload());
                }
            }
        } finally {
            if (generation === modelMetadataGeneration) {
                isRefreshingAuxiliaryMetadata = false;
            }
        }
    })();
}

interface LiveModelStatusHandlers {
    replaceConfigs(configs: ModelConfig[]): void;
    switchAccount(email: string): void;
    updateQuota(configs: ModelConfig[], email?: string): void;
}

/** Apply an authenticated empty picker, while retaining cached state on RPC failure.
 *  The same transition is used on discovery, LS replacement, and periodic refresh. */
export function applyLiveModelStatus(
    fullStatus: Pick<FullUserStatus, 'configs' | 'userInfo' | 'ok'>,
    handlers: LiveModelStatusHandlers = {
        replaceConfigs: configs => {
            cachedModelConfigs = configs;
            statusBar.setModelConfigs(configs);
        },
        switchAccount: handleAccountSwitchIfNeeded,
        updateQuota: (configs, email) => {
            const hasVerifiedEmail = Boolean(email?.trim());
            if (hasVerifiedEmail || !(cachedUserInfo?.email || currentAccountEmail)) {
                quotaTracker.processUpdate(configs, buildUsedModelIds(email), email);
            }
            if (hasVerifiedEmail || !(cachedUserInfo?.email || currentAccountEmail)) {
                recordQuotaRunwaysFromState(configs, cachedQuotaSummary);
            }
            if (hasVerifiedEmail || !(cachedUserInfo?.email || currentAccountEmail)) {
                observeIdeQuotaCaps(Date.now(), hasVerifiedEmail ? { account: email } : undefined);
            }
            if (typeof statusBar !== 'undefined') {
                statusBar.setQuotaRunways(getCurrentQuotaRunways());
                statusBar.setQuotaCapProjections(buildStatusBarQuotaCapProjections(getIdeQuotaCapSummary({ privacyMasked: true })));
            }
            checkQuotaNotification(configs);
        },
    },
): boolean {
    if (fullStatus.ok === false) { return false; }
    if (!fullStatus.userInfo?.email?.trim() && currentAccountEmail) {
        userInfoVerifiedGeneration = -1;
        hasUnverifiedIdeBackendConfigs = true;
        cachedQuotaSummary = null;
        handlers.replaceConfigs([]);
        statusBar?.setQuotaSummary(null);
        statusBar?.setQuotaRunways(null);
        lastWeeklyQuotaRunways = {};
        statusBar?.setWeeklyQuotaRunways({});
        return false;
    }
    if (fullStatus.configs.length === 0 && !fullStatus.userInfo) {
        userInfoVerifiedGeneration = -1;
        return false;
    }
    // Update `cachedUserInfo` and complete `switchAccount` + `replaceConfigs` BEFORE any
    // `observeIdeQuotaCaps` runs so `baselineExpiredPoolsForAccount -> syncStatusBarTelemetry`
    // never writes Account B's configs into Account A's estimator series!
    if (fullStatus.userInfo) {
        cachedUserInfo = fullStatus.userInfo;
    }
    const verifiedEmail = fullStatus.userInfo?.email?.trim() || '';
    isIdeAccountSwitchInProgress = true;
    try {
        if (verifiedEmail) { handlers.switchAccount(verifiedEmail); }
        handlers.replaceConfigs(fullStatus.configs);
        catalogRefresh.observe(fullStatus.configs);
        updateModelDisplayNames(fullStatus.configs, { authoritative: true });
        if (verifiedEmail) {
            userInfoVerifiedGeneration = modelMetadataGeneration;
            hasUnverifiedIdeBackendConfigs = false;
        } else {
            userInfoVerifiedGeneration = -1;
            hasUnverifiedIdeBackendConfigs = fullStatus.configs.length > 0;
        }
    } finally {
        isIdeAccountSwitchInProgress = false;
    }
    handlers.updateQuota(fullStatus.configs, verifiedEmail || undefined);
    return true;
}

// ─── Account Snapshot Helpers ─────────────────────────────────────────────────

/**
 * Build a set of model IDs that have confirmed LLM calls in the current cycle
 * for the given account. Used by both account snapshot hasUsage detection and
 * QuotaTracker's early tracking entry.
 */
function buildUsedModelIds(email?: string): Set<string> {
    const ids = new Set<string>();
    if (!lastGMSummary?.conversations) { return ids; }
    for (const conv of lastGMSummary.conversations) {
        for (const call of conv.calls) {
            if ((!call.accountEmail || call.accountEmail === email) && call.model) {
                ids.add(call.model);
            }
        }
    }
    return ids;
}

const RESET_TIME_TURNOVER_MIN_JUMP_MS = 10 * 60 * 1000;

/**
 * resetTime may drift slightly within a cycle; only treat a reset as a new cycle
 * when the previous resetTime has expired and the new resetTime jumps forward.
 */
export function shouldSettleOnResetTimeChange(
    oldResetTime: string,
    newResetTime: string,
    nowMs: number = Date.now(),
): boolean {
    if (!oldResetTime || !newResetTime || oldResetTime === newResetTime) {
        return false;
    }
    const oldMs = parsePositivePoolResetMs(oldResetTime);
    const newMs = parsePositivePoolResetMs(newResetTime);
    if (oldMs === null || newMs === null) {
        return false;
    }
    if (oldMs > nowMs || newMs <= nowMs) {
        return false;
    }
    return (newMs - oldMs) >= RESET_TIME_TURNOVER_MIN_JUMP_MS;
}

export async function fetchAndOverrideCheckpointerLimits(
    ls: LSInfo, logMessage: (message: string) => void = log, isCurrent: () => boolean = () => true,
): Promise<boolean> {
    try {
        logMessage('[Checkpointer Sync] Fetching official checkpointer parameters via LS RPC GetAvailableModels...');
        const resp = await rpcCall(ls, 'GetAvailableModels', {
            metadata: { ideName: 'antigravity', extensionName: 'antigravity' }
        }, 10000);
        if (!isCurrent()) { return false; }

        const syncRes = applyModelCatalogSync(resp, {
            isInLivePicker: (resolvedId) => cachedModelConfigs.some(cfg => cfg.model === resolvedId),
        });

        if (syncRes.diagnostics.length > 0) {
            logMessage(`[Checkpointer Sync] Official checkpointer parameters fetched for ${syncRes.diagnostics.length} models.`);
        }

        const overrideCount = Object.keys(syncRes.contextLimitOverrides).length;
        if (overrideCount > 0) {
            logMessage(`[Checkpointer Sync] Dynamically resolved and overridden ${overrideCount} model context limits from official Checkpointer!`);
            return true;
        }
        if (syncRes.imageMetadataSynced) {
            logMessage('[Checkpointer Sync] Image model metadata synchronized; no chat compression limit was reported.');
            return true;
        }

        if (syncRes.hasEffectiveUpdates) { return true; }
        logMessage(`[Checkpointer Sync] Parsed the response but found no checkpointer overrides — will retry. Envelope keys: ${Object.keys(resp ?? {}).join(', ') || '(none)'}`);
        return false;
    } catch {
        if (isCurrent()) { logMessage('[Checkpointer Sync] Optional catalog refresh failed. Using built-in static fallbacks.'); }
        return false;
    }
}

function updateAccountSnapshot(
    userInfo: UserStatusInfo,
    configs: ModelConfig[],
): void {
    const email = userInfo.email;
    if (!email) { return; }
    const nowMs = Date.now();

    // Group models by their stable quota pool first — we need the NEW resetTimes.
    // Preserve `minFraction: number | null` so all-NaN / unknown pools never fabricate 100% or 0%.
    const poolMap = new Map<string, { resetTime: string; labels: string[]; modelIds: string[]; hasUsage: boolean; minFraction: number | null }>();
    for (const group of groupModelConfigsByQuotaPool(configs)) {
        poolMap.set(group.key, {
            resetTime: group.resetTime,
            labels: group.labels,
            modelIds: group.modelIds,
            hasUsage: group.minFraction !== null && group.minFraction < 1.0,
            minFraction: group.minFraction,
        });
    }

    // ── Cycle-change settlement: detect real turnover only ──
    // resetTime often drifts by a few minutes inside the SAME cycle.
    // Do not settle unless the old reset time has actually expired and the
    // new reset time jumps back into the future by more than normal drift.
    const oldSnap = accountSnapshots.get(email);
    if (oldSnap) {
        // Build old resetTime lookup: modelId → resetTime
        const oldResetByModel = new Map<string, string>();
        for (const pool of (oldSnap.resetPools || [])) {
            if (!pool.resetTime) { continue; }
            for (const mid of (pool.modelIds || [])) {
                oldResetByModel.set(mid, pool.resetTime);
            }
        }

        // Check each new pool: if resetTime changed, settle the old pool
        for (const [, newPool] of poolMap) {
            if (!newPool.resetTime || !newPool.modelIds?.length) { continue; }
            // Find old resetTime for any model in this pool
            let oldResetTime: string | undefined;
            for (const mid of newPool.modelIds) {
                oldResetTime = oldResetByModel.get(mid);
                if (oldResetTime) { break; }
            }
            if (!oldResetTime) { continue; }
            if (!shouldSettleOnResetTimeChange(oldResetTime, newPool.resetTime, nowMs)) { continue; }
            const oldResetMs = parsePositivePoolResetMs(oldResetTime);
            const cutoffTime = oldResetMs ?? undefined;
            if (dailyLedger.isPoolSettled(newPool.modelIds, email, cutoffTime)) { continue; }
            // Settle both DailyLedger and GMTracker using oldResetTime as cutoff
            const baselinedCount = gmTracker.baselineForQuotaReset(email, newPool.modelIds, oldResetTime);
            const settled = dailyLedger.settleForQuotaReset(newPool.modelIds, email, cutoffTime);
            if (baselinedCount > 0 || settled) {
                log(`[DailyLedger] cycle-change settlement: ${baselinedCount} GM calls baselined, ${settled ? settled.totalCalls : 0} ledger calls settled for [${newPool.labels.slice(0, 3).join(', ')}] (${diagnosticAliasMap.aliasLabel(email)}) — resetTime changed ${oldResetTime} → ${newPool.resetTime}`);
                lastGMSummary = gmTracker.getDetailedSummary('readonly') || gmTracker.getCachedSummary();
                durableGlobalState.update('gmTrackerState', gmTracker.serialize());
                durableGlobalState.update('dailyLedgerState', dailyLedger.serialize());
                persistGMSummaryToFile(lastGMSummary);
                syncStatusBarTelemetry(true);
            }
        }
    }

    // ── Enhanced usage detection: GMTracker cross-reference ──────────────
    // remainingFraction is quantized in 20% steps (1.0→0.8→0.6→0.4→0.2→0.0),
    // so frac=1.0 does NOT mean "unused" — it could mean consumption < 20%.
    // The reliable signal: check GMTracker's actual call records for this cycle.
    // If any model in a pool has been called by THIS account, the pool is "used".
    //
    // Match by model ID (language-independent), NOT display name.
    // e.g. pool has "Gemini 3.1 Pro (High)" but call.modelDisplay may differ
    //      both share model ID "MODEL_PLACEHOLDER_M37" — this always matches.
    const usedModelIds = buildUsedModelIds(email);
    if (usedModelIds.size > 0) {
        for (const [, pool] of poolMap) {
            if (pool.hasUsage) { continue; } // already confirmed ≥20% consumed
            for (const mid of pool.modelIds) {
                if (usedModelIds.has(mid)) {
                    pool.hasUsage = true;
                    break;
                }
            }
        }
    }

    // Build resetPools sorted by resetTime (earliest first, chronologically by epoch ms)
    const resetPools: ResetPool[] = [];
    const allResetTimes: string[] = [];
    for (const [, pool] of [...poolMap.entries()].sort((a, b) => comparePoolResetTimes(a[1].resetTime, b[1].resetTime))) {
        const resetTime = pool.resetTime;
        const remainingPct = pool.minFraction === null ? undefined : pool.minFraction * 100;
        resetPools.push({ resetTime, modelLabels: pool.labels, modelIds: pool.modelIds, hasUsage: pool.hasUsage, remainingPercent: remainingPct });
        if (resetTime && !allResetTimes.includes(resetTime)) {
            allResetTimes.push(resetTime);
        }
    }
    const earliestResetTime = allResetTimes.length > 0 ? allResetTimes[0] : '';

    // Mark all existing snapshots as inactive
    for (const snap of accountSnapshots.values()) {
        snap.isActive = false;
    }

    // Upsert current account
    const validCredits = currentAICredits(userInfo.availableCredits || []).flatMap(c =>
        c.creditAmount === null ? [] : [{ creditType: c.creditType, creditAmount: c.creditAmount }]);

    const nextWeeklyPools: WeeklyPoolSnapshot[] | undefined = extractWeeklyPoolsFromSummary(cachedQuotaSummary) ?? oldSnap?.weeklyPools;
    accountSnapshots.set(email, {
        email,
        name: userInfo.name || '',
        planName: userInfo.planName || '',
        tierName: userInfo.userTierName || '',
        earliestResetTime,
        allResetTimes,
        resetPools,
        ...(nextWeeklyPools ? { weeklyPools: nextWeeklyPools } : {}),
        isActive: true,
        lastSeen: new Date().toISOString(),
        credits: validCredits.length > 0 ? validCredits : undefined,
    });
    rememberAccountIdentityInSecrets(email, userInfo.name || '');

    // Persist to durable state
    persistAccountSnapshots();
}

function resolveStableAccountId(email: string): string {
    const trimmed = (email || '').trim();
    if (!trimmed) { return ''; }
    if (isHashedAccountId(trimmed)) { return trimmed; }
    return durableState?.accountHmacIdForEmail(trimmed) || trimmed;
}

function getIdeAlertStateDir(): string {
    return durableState ? path.dirname(durableState.getFilePath()) : '';
}

function getIdeAlertKeyDir(): string | undefined {
    return durableState?.getV2RootDir();
}

function rememberAccountIdentityInSecrets(email: string, name: string): void {
    const cleanEmail = (email || '').trim();
    if (!cleanEmail || isHashedAccountId(cleanEmail)) { return; }
    const acctId = durableState?.accountHmacIdForEmail(cleanEmail);
    if (!acctId || !isHashedAccountId(acctId)) { return; }
    const cleanName = (name || '').trim();
    const prev = secretAccountIdentities.get(acctId);
    const next: AccountIdentityRecord = {
        email: cleanEmail,
        name: cleanName || prev?.name || '',
    };
    const stateDir = getIdeAlertStateDir();
    if (stateDir) {
        saveAccountIdentityToVault(stateDir, acctId, next, Date.now(), getIdeAlertKeyDir());
    }
    if (prev && prev.email === cleanEmail && (prev.name === cleanName || !cleanName)) {
        return;
    }
    secretAccountIdentities.set(acctId, next);
    const secrets = extensionContext?.secrets;
    if (secrets && typeof secrets.store === 'function') {
        const serialized = JSON.stringify(Object.fromEntries(secretAccountIdentities.entries()));
        void Promise.resolve(secrets.store(ACCOUNT_IDENTITIES_SECRET_KEY, serialized)).catch(() => { /* ignore */ });
    }
}

function hydrateVaultIdentitiesIntoMemory(): void {
    const stateDir = getIdeAlertStateDir();
    if (!stateDir) { return; }
    const fromVault = loadAccountIdentityVault(stateDir, getIdeAlertKeyDir());
    for (const [acctId, rec] of fromVault.entries()) {
        if (!isHashedAccountId(acctId)) { continue; }
        const prev = secretAccountIdentities.get(acctId);
        if (!prev || (!prev.name && rec.name)) {
            secretAccountIdentities.set(acctId, { email: rec.email, name: rec.name || prev?.name || '' });
        }
    }
}

function applyHydratedAccountIdentities(): boolean {
    return hydrateAccountSnapshotIdentities(
        accountSnapshots,
        secretAccountIdentities,
        (email) => durableState?.accountHmacIdForEmail(email) ?? null,
        billingDaysMap,
    );
}

async function hydrateAccountIdentitiesFromSecrets(context: vscode.ExtensionContext): Promise<void> {
    hydrateVaultIdentitiesIntoMemory();
    try {
        const raw = await context?.secrets?.get?.(ACCOUNT_IDENTITIES_SECRET_KEY);
        if (raw && typeof raw === 'string') {
            const parsed = JSON.parse(raw) as Record<string, unknown>;
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                for (const [acctId, val] of Object.entries(parsed)) {
                    if (!isHashedAccountId(acctId) || !val || typeof val !== 'object') { continue; }
                    const rec = val as Record<string, unknown>;
                    const email = typeof rec.email === 'string' ? rec.email.trim() : '';
                    const name = typeof rec.name === 'string' ? rec.name.trim() : '';
                    if (email && !isHashedAccountId(email)) {
                        const prev = secretAccountIdentities.get(acctId);
                        secretAccountIdentities.set(acctId, { email, name: name || prev?.name || '' });
                    }
                }
            }
        }
        const stateDir = getIdeAlertStateDir();
        if (stateDir && secretAccountIdentities.size > 0) {
            syncAccountIdentitiesToVault(stateDir, secretAccountIdentities, Date.now(), getIdeAlertKeyDir());
        }
        if (applyHydratedAccountIdentities() && !disposed && isMonitorPanelVisible()) {
            updateMonitorPanel(makePanelPayload());
        }
    } catch {
        // Ignore SecretStorage read/parse errors
    }
}

function persistAccountSnapshots(): void {
    const arr: AccountSnapshot[] = [];
    for (const snap of accountSnapshots.values()) {
        if (snap.email && !isHashedAccountId(snap.email)) {
            rememberAccountIdentityInSecrets(snap.email, snap.name || '');
        }
        arr.push(snap);
    }
    durableFileGlobalState.update('accountSnapshots', arr);
}

function restoreAccountSnapshots(): void {
    hydrateVaultIdentitiesIntoMemory();
    const saved = durableFileGlobalState.get<AccountSnapshot[] | null>('accountSnapshots', null);
    if (saved && Array.isArray(saved)) {
        accountSnapshots = new Map();
        for (const snap of saved) {
            if (snap.email) {
                const sanitizedCredits = Array.isArray(snap.credits)
                    ? currentAICredits(snap.credits.map(c => ({
                        creditType: c.creditType,
                        creditAmount: c.creditAmount,
                        minimumCreditAmountForUsage: 0,
                    }))).flatMap(c => c.creditAmount === null ? [] : [{ creditType: c.creditType, creditAmount: c.creditAmount }])
                    : undefined;
                // All restored snapshots start as inactive until a live fetch confirms
                accountSnapshots.set(snap.email, {
                    ...snap,
                    credits: sanitizedCredits && sanitizedCredits.length > 0 ? sanitizedCredits : undefined,
                    isActive: false,
                });
            }
        }
        applyHydratedAccountIdentities();
    }
}

/** Remove a cached (non-active) account snapshot. Returns updated snapshot list. */
export function removeAccountSnapshot(email: string): AccountSnapshot[] {
    const snap = accountSnapshots.get(email);
    if (!snap || snap.isActive) {
        // Don't remove the currently active account
        return [...accountSnapshots.values()];
    }
    accountSnapshots.delete(email);
    persistAccountSnapshots();
    return [...accountSnapshots.values()];
}

function getAccountSnapshotArray(): AccountSnapshot[] {
    return [...accountSnapshots.values()];
}

// ─── Per-Account Billing Days (durable) ──────────────────────────────────────

function persistBillingDays(): void {
    void durableFileGlobalState.update('accountBillingDays', billingDaysMap).then(undefined, err => {
        log(`Failed to persist account billing days: ${err instanceof Error ? err.name : 'Error'}`);
    });
}

function restoreBillingDays(): void {
    const saved = durableFileGlobalState.get<unknown>('accountBillingDays', null);
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) {
        billingDaysMap = {};
        return;
    }

    const restored: Record<string, number> = {};
    for (const [rawEmail, day] of Object.entries(saved)) {
        const email = rawEmail.trim();
        if (email && isBillingDay(day)) {
            restored[email] = day;
        }
    }
    billingDaysMap = restored;
}

/** Get the full billing days map. */
export function getBillingDaysMap(): Record<string, number> {
    return billingDaysMap;
}

function isKnownAccountEmail(email: string): boolean {
    return accountSnapshots.has(email) || email === currentAccountEmail || email === cachedUserInfo?.email;
}

/** Set billing day for a specific account email. day=0 removes it. */
export function setAccountBillingDay(email: string, day: number): boolean {
    const normalizedEmail = email.trim();
    if (!normalizedEmail || !isBillingDaySetting(day) || !isKnownAccountEmail(normalizedEmail)) {
        return false;
    }

    if (day > 0) {
        billingDaysMap[normalizedEmail] = day;
    } else {
        delete billingDaysMap[normalizedEmail];
    }
    persistBillingDays();
    if (normalizedEmail === currentAccountEmail && typeof statusBar !== 'undefined') {
        applyDisplayPrefs();
        statusBar.refreshFromConfig();
    }
    return true;
}

/**
 * Detect account switch for GM call attribution.
 * Also checks expired quota pools for BOTH the outgoing and incoming accounts,
 * since checkCachedAccountResets() only covers inactive accounts and would miss
    * the incoming account once it becomes active.
 */
function handleAccountSwitchIfNeeded(newEmail: string): boolean {
    if (!newEmail) { return false; }
    const ownerId = currentAccountEmail !== newEmail ? durableState.restoredAccountId(newEmail, quotaRunwayTracker) : null;
    if (ownerId) {
        gmTracker.rebindRestoredAccount(ownerId, newEmail);
        dailyLedger.rebindRestoredAccount(ownerId, newEmail);
        const snapshot = accountSnapshots.get(ownerId);
        if (snapshot && !accountSnapshots.has(newEmail)) {
            accountSnapshots.delete(ownerId);
            accountSnapshots.set(newEmail, { ...snapshot, email: newEmail });
        }
        if (Object.hasOwn(billingDaysMap, ownerId) && !Object.hasOwn(billingDaysMap, newEmail)) {
            billingDaysMap[newEmail] = billingDaysMap[ownerId];
            delete billingDaysMap[ownerId];
        }
        if (currentAccountEmail === ownerId) {
            currentAccountEmail = newEmail;
            applyDisplayPrefs();
        }
    }
    if (currentAccountEmail && currentAccountEmail !== newEmail) {
        invalidateLiveModelMetadata();
        currentUsage = null;
        trackedCascadeId = null;
        lastTrajectories = [];
        allTrajectoryUsages = [];
        lastSwarmTopology = null;
        resetConversationReadings();
        const dismissed = recoveryBriefTracker.exportDismissedKeys();
        recoveryBriefTracker = new CompactionRecoveryBriefTracker();
        recoveryBriefTracker.restoreDismissedKeys(dismissed);
        lastKnownModel = '';
        lastWeeklyQuotaRunways = {};
        if (typeof statusBar !== 'undefined') {
            statusBar.setPromptCacheTtl(null);
            statusBar.setWeeklyQuotaRunways({});
            statusBar.showInitializing();
        }
        log(`Account switch detected: ${diagnosticAliasMap.aliasLabel(currentAccountEmail)} → ${diagnosticAliasMap.aliasLabel(newEmail)}`);

        // Before switching, check both accounts for expired pools that need archival.
        // The OLD account (currentAccountEmail) is about to become "cached" (inactive),
        // and the NEW account (newEmail) is about to become "active".
        // checkCachedAccountResets() only checks isActive===false, so the new account
        // would be skipped once it becomes active. We must handle it HERE.
        baselineExpiredPoolsForAccount(currentAccountEmail);
        baselineExpiredPoolsForAccount(newEmail);

        currentAccountEmail = newEmail;
        gmTracker.setCurrentAccount(newEmail);
        lastGMSummary = null;
        if (typeof statusBar !== 'undefined') {
            statusBar.setCredits(null);
            statusBar.setPlanName('', '');
            statusBar.setTelemetry(null);
        }
        applyDisplayPrefs(); // refresh billing day for new account
        return true;
    }
    if (!currentAccountEmail) {
        invalidateLiveModelMetadata();
        currentAccountEmail = newEmail;
        gmTracker.setCurrentAccount(newEmail);
        applyDisplayPrefs(); // set billing day for initial account
        // On first connection after extension restart, the account may already
        // have expired pools from a previous session. Baseline them now before
        // updateAccountSnapshot() refreshes the snapshot with a new resetTime.
        baselineExpiredPoolsForAccount(newEmail);
    }
    return false;
}

/**
 * Check a specific account's snapshot for expired quota pools and baseline them.
 * This is the same logic as checkCachedAccountResets() but operates on a single
 * account regardless of its isActive state. Used during account switching to
 * ensure expired pools are archived before the account's active state changes.
 */
function baselineExpiredPoolsForAccount(email: string): void {
    const snap = accountSnapshots.get(email);
    if (!snap) { return; }

    const nowMs = Date.now();
    const pools = snap.resetPools || [];
    for (const pool of pools) {
        if (!pool.resetTime) { continue; }
        const resetMs = parsePositivePoolResetMs(pool.resetTime);
        if (resetMs === null) { continue; }

        const diffMs = resetMs - nowMs;
        if (diffMs > 0) { continue; } // Not yet expired

        // Skip pools with no confirmed usage — matches UI "Ready" logic
        // Also check ledger for actual data (snapshot hasUsage may be stale)
        if (pool.hasUsage === false
            && !dailyLedger.hasActiveCallsForPool(pool.modelIds || pool.modelLabels, email)) { continue; }

        // Skip if already notified/archived
        const key = `${email}:${pool.resetTime}:${pool.modelLabels.join('|')}`;
        if (notifiedAccountResets.has(key)) { continue; }

        // Skip if already archived in persisted state
        if (gmTracker.isPoolArchived(email, pool.modelIds || pool.modelLabels)) {
            notifiedAccountResets.add(key);
            log(`Account switch baseline: ${diagnosticAliasMap.aliasLabel(email)} pool [${pool.modelLabels.slice(0, 3).join(', ')}] already archived — skipped`);
            continue;
        }

        notifiedAccountResets.add(key);

        // ── Baseline GM calls for the expired pool ──
        const baselinedCount = gmTracker.baselineForQuotaReset(email, pool.modelIds || pool.modelLabels, pool.resetTime);
        // ── Settle in DailyLedger too ──
        const cutoffTime = resetMs;
        const settled = dailyLedger.settleForQuotaReset(pool.modelIds || pool.modelLabels, email, cutoffTime);
        if (baselinedCount > 0 || settled) {
            log(`Account switch baseline: ${diagnosticAliasMap.aliasLabel(email)} — ${baselinedCount} GM calls baselined for pool [${pool.modelLabels.slice(0, 3).join(', ')}]`);
            if (settled) {
                log(`  DailyLedger settled: ${settled.totalCalls} calls`);
            }
            lastGMSummary = gmTracker.getDetailedSummary('readonly') || gmTracker.getCachedSummary();
            durableGlobalState.update('gmTrackerState', gmTracker.serialize());
            durableGlobalState.update('dailyLedgerState', dailyLedger.serialize());
            persistGMSummaryToFile(lastGMSummary);
            syncStatusBarTelemetry(true);
        }

        // ── Step 3: Record in session set (notifications are handled once/day by checkCachedAccountResets) ──
        log(`Account switch baseline archived expired pool for ${diagnosticAliasMap.aliasLabel(snap.name || snap.email)} — ${pool.modelLabels.slice(0, 3).join(', ')}`);
    }
}

async function confirmDurablePersist(): Promise<boolean> {
    if (!durableState) { return true; }
    const receipt = await durableState.flush();
    return receipt.committed;
}

/**
 * Record newly extracted GM calls into DailyLedger using Wave 1A's `recordCallsDetailed`,
 * advancing per-conversation cursors strictly via `detailed.statuses` (never skipping
 * retryable entries) and persisting whenever new calls or rewinds occurred.
 */
function recordGMCallsIntoDailyLedgerDetailed(): { added: number; extracted: number } {
    if (!gmTracker || !dailyLedger) { return { added: 0, extracted: 0 }; }
    const { entries: newEntries, revertedCascadeIds } = gmTracker.getNewCallsSinceLastRecord();
    for (const cid of revertedCascadeIds) {
        dailyLedger.clearRecordedIdsForConversation(cid);
        log(`[DailyLedger] cleared dedup IDs for reverted conversation ${diagnosticAliasMap.aliasConversation(cid)}`);
    }
    let added = 0;
    if (newEntries.length > 0 || dailyLedger.hasPendingClockSkewCalls) {
        const ledgerDateBeforeRecord = dailyLedger.dateKey;
        const ledgerNormalizedBeforeRecord = dailyLedger.normalizeIfStaleEmpty();
        if (ledgerNormalizedBeforeRecord) {
            log(`[DailyLedger] normalized empty ledger date ${ledgerDateBeforeRecord} → ${dailyLedger.dateKey} before recording`);
        }
        const wsUris = getWorkspaceUris();
        const enrichedEntries = enrichLedgerEntriesForIngestion(newEntries, {
            trajectories: lastTrajectories,
            activeCascadeId: currentUsage?.cascadeId ?? trackedCascadeId,
            activeWorkspaceUri: wsUris[0],
            fallbackAuthority: resolveIdeBrainRootScope(wsUris).remoteAuthority || 'local',
            fallbackAccount: cachedUserInfo?.email || currentAccountEmail,
        });
        const detailed = dailyLedger.recordCallsDetailed(enrichedEntries, 'ide');
        added = detailed.added + (detailed.stagedAdded ?? 0);
        const nonAdded = detailed.statuses.filter(s => s !== 'added').length;
        log(`[DailyLedger] extracted=${newEntries.length} added=${added} non_added=${nonAdded} advance=${detailed.contiguousAdvanceCount}`);
        if (added > 0) {
            lastGmCallActivityMs = Date.now();
            durableGlobalState.update('dailyLedgerState', dailyLedger.serialize());
        }
        if (detailed.contiguousAdvanceCount > 0 || detailed.statuses.some(s => s !== 'retryable')) {
            gmTracker.markLedgerEntriesRecorded(newEntries, detailed.statuses);
        } else if (newEntries.length > 0) {
            log('[DailyLedger] ledger positions retained for retry because all entries were retryable');
        }
    }
    if (revertedCascadeIds.length > 0) {
        durableGlobalState.update('dailyLedgerState', dailyLedger.serialize());
    }
    return { added, extracted: newEntries.length };
}

/**
 * Perform daily archival asynchronously by delegating to `performDailyArchivalAsync`.
 * Runs an explicit async `preArchivalFlush` (fetching final GM telemetry before midnight
 * rollover when LS is available) and requires durable commit confirmation before draining
 * pending late-day queues.
 */
async function performDailyArchival(force = false, activeLs?: LSInfo | null): Promise<DailyArchivalResult> {
    const scope = monitorStore.scope;
    const signal = abortController.signal;
    const epoch = backendEpoch;
    const isCurrent = () => !signal.aborted && monitorStore.isCurrent(scope) && epoch === backendEpoch;
    if (!force && dailyLedger && dailyLedger.hasData && dailyLedger.dateKey && dailyLedger.dateKey !== toLocalDateKey()) {
        lastArchivalDateKey = dailyLedger.dateKey;
    }
    const lsForPreFlush = activeLs ?? cachedLsInfo;
    const ctx: DailyArchivalContext = {
        activityTracker,
        gmTracker,
        dailyStore,
        pricingStore,
        lastGMSummary,
        persistedModelDNA,
        lastArchivalDateKey,
        dailyLedger,
        surface: 'ide',
        preArchivalFlush: async () => {
            if (lsForPreFlush && !disposed && gmTracker && isCurrent() && !accountingPoll) {
                try {
                    const trajs = lastTrajectories.length > 0 ? lastTrajectories
                        : pollCadence.claimTrajectoryRead(vscode.window.state?.focused !== false, performance.now())
                            ? await getAllTrajectories(lsForPreFlush, signal) : [];
                    if (trajs.length > 0 && isCurrent()) {
                        const gmSummary = await gmTracker.fetchAll(
                            lsForPreFlush,
                            trajs.map(t => ({
                                cascadeId: t.cascadeId,
                                title: t.summary || t.cascadeId.substring(0, 8),
                                stepCount: t.stepCount,
                                status: t.status,
                                lastModifiedTime: t.lastModifiedTime,
                                trajectoryId: t.trajectoryId,
                                killed: t.killed,
                                manifestMember: t.manifestMember,
                            })),
                            currentUsage?.cascadeId,
                            signal,
                        );
                        if (!isCurrent()) { return; }
                        lastGMSummary = gmTracker.getDetailedSummary('readonly') || gmSummary;
                    }
                } catch {
                    // Non-fatal: still flush already-cached GM calls below
                }
            }
            if (isCurrent()) { recordGMCallsIntoDailyLedgerDetailed(); }
        },
        confirmPersist: confirmDurablePersist,
        persist: async (updates) => {
            lastArchivalDateKey = updates.lastArchivalDateKey;
            lastGMSummary = updates.lastGMSummary;
            if (updates.modelDNAChanged && updates.persistedModelDNA) {
                persistedModelDNA = updates.persistedModelDNA;
                durableGlobalState.update('modelDNAState', serializeModelDNAState(persistedModelDNA));
            }
            durableGlobalState.update('lastArchivalDateKey', lastArchivalDateKey);
            await persistActivityTracker();
            durableGlobalState.update('gmTrackerState', gmTracker.serialize());
            durableGlobalState.update('dailyLedgerState', dailyLedger.serialize());
            persistGMSummaryToFile(lastGMSummary);
            if (durableState) {
                await durableState.flush();
            }
            if (isCurrent()) { syncStatusBarTelemetry(true); }
        },
        log,
    };
    return performDailyArchivalAsync(ctx, force);
}

// ─── Activation ───────────────────────────────────────────────────────────────

export function activate(context: vscode.ExtensionContext): void | Promise<void> {
    // An isolated writer must not create its first generation while the user
    // is deciding whether to import an existing database.
    if (!process.env.ANTIGRAVITY_CONTEXT_MONITOR_STATE_PATH?.trim() && !process.env.VITEST
        && !readStoragePrefs()?.promptHandled && !hasIsolatedHistory(resolveAnticlaudexDataDir())) {
        const legacy = detectLegacyAntigravityState();
        if (legacy.exists) {
            // Dismissing setup must not create a competing database. Keep
            // contributed commands available to resume setup without a reload.
            const pending: vscode.Disposable[] = [];
            let prompting = false;
            const choose = async () => {
                if (prompting) { return; }
                prompting = true;
                try {
                    const ready = readStoragePrefs()?.promptHandled
                        || hasIsolatedHistory(resolveAnticlaudexDataDir())
                        || await promptLegacyStorageChoice(legacy);
                    if (!ready) { return; }
                    for (const item of pending.splice(0)) { item.dispose(); }
                    await activateWithStorage(context);
                } finally { prompting = false; }
            };
            const commands: Array<{command: string}> = context.extension.packageJSON.contributes.commands;
            for (const { command } of commands) {
                const handler = vscode.commands.registerCommand(command, choose);
                pending.push(handler);
                context.subscriptions.push(handler);
            }
            return choose();
        }
    }
    return activateWithStorage(context);
}

async function activateWithStorage(context: vscode.ExtensionContext): Promise<void> {
    extensionContext = context;
    bindIdePanelHostBridge();
    abortController = new AbortController();
    disposed = false;
    repollNeeded = false;
    repollForceManual = false;
    startupArchivalPromise = null;
    legacyMigrationPromise = null;
    accountIdentitiesHydrationPromise = null;
    notifiedAccountResets.clear();
    secretAccountIdentities.clear();
    lastQuotaAlerts = [];
    trackedCascadeSinceMs = undefined;
    knownSubagentCascadeIds.clear();
    missingCascadeAbsenceCounts.clear();
    confirmedDeletedCascadeIds.clear();
    cascadeCompactionBoundaries.clear();
    branchStepPeaks.clear();
    gmEnhancedCascadeIds.clear();
    lastPublishedObservation = null;
    lastSwarmTopology = null;
    lastExternalProviders = null;
    lastAntigravityPoolContexts = null;
    agentActivityTracker = new AgentActivityTracker();
    providerAggregator.clearCache();
    cacheSizeScanner.clearCache();
    swarmPollScheduler.resetForBackendEpoch();
    swarmMemberInventory.reset();
    outputChannel = vscode.window.createOutputChannel('Anticlaudex');
    log('Extension activating...');
    const initialWorkspaceUris = getWorkspaceUris();
    lastPolledWorkspaceUri = buildWorkspaceSignature(initialWorkspaceUris);
    windowId = `ide:${randomUUID()}`;
    pollCadence = new IdePollCadence();
    loggedCatalog = loggedPlan = undefined;
    lastPersistedRunwaySig = null;
    lastRunwayPersistMs = 0;
    runwayStateDirty = false;
    swarmRegistryScopeKey = '';
    ensureSwarmRegistryForWorkspaces(initialWorkspaceUris);
    const envCustomStatePath = process.env.ANTIGRAVITY_CONTEXT_MONITOR_STATE_PATH?.trim() || undefined;
    activeStorageEnvOverride = Boolean(envCustomStatePath);
    const startupStoragePrefs = envCustomStatePath ? null : readStoragePrefs();
    activeStorageMode = startupStoragePrefs?.mode === 'shared' ? 'shared' : 'isolated';
    const customStatePath = envCustomStatePath
        ?? (activeStorageMode === 'shared' ? resolveLegacyAntigravityStatePath() : resolveAnticlaudexStatePath());
    if (!envCustomStatePath) {
        setPollSupportDirectoryOverride(path.dirname(customStatePath));
    } else {
        setPollSupportDirectoryOverride(null);
    }
    log(`Data storage mode: ${envCustomStatePath ? 'env-override' : activeStorageMode} (${customStatePath})`);
    const endStartSpan = startAsyncSpan('start');
    try {
    context.subscriptions.push({ dispose: startDiagnostics('host', () => undefined) });
    durableState = process.env.VITEST ? new DurableState(customStatePath)
        : await (typeof vscode.window.withProgress === "function" && vscode.ProgressLocation
            ? vscode.window.withProgress({ location: vscode.ProgressLocation.Window, title: 'Anticlaudex' },
                () => DurableState.openBackground(__filename, customStatePath))
            : DurableState.openBackground(__filename, customStatePath));
    lastStorageRefreshOkAtMs = Date.now();
    } finally {
        endStartSpan();
    }
    if (disposed) { durableState.dispose(); return; }
    durableGlobalState = durableState.globalBucket(context.globalState);
    durableFileGlobalState = durableState.globalBucket();
    monitorStore = new MonitorStore(windowId);
    durableFileWorkspaceState = monitorStore.bindWorkspace(durableState, initialWorkspaceUris, getWorkspaceNormOptions());
    quotaCapCoordinator = new QuotaCapStateCoordinator(durableState);
    ideAgyUsageRunner = ideAgyUsageTestOverride ?? createAgyUsageCliRunner();
    lsQuotaSummaryAvailable = false;
    lastIdeAgyAccountVerified = undefined;
    lastIdeAgySource = null;
    unverifiedIdeCliQuotaSummary = null;
    userInfoVerifiedGeneration = -1;
    hasUnverifiedIdeBackendConfigs = false;
    cachedIdeQuotaSummaryFromVerifiedCli = false;
    lastIdeLsQuotaAtMs = 0;
    lastIdeUnverifiedCliAtMs = 0;
    idePinActionQueue = Promise.resolve();

    // Inject durable state into webview-panel for zoom persistence
    setPanelDurableState(durableFileGlobalState);

    // Single-time migration of legacy top-level `lockToMainAgent` into `appSettings`
    const initialMigratedLock = durableState.resolveMigratedLegacyLock();
    lockToMainAgent = initialMigratedLock.lockToMainAgent;
    if (initialMigratedLock.needsMigrationPersist) {
        void durableState.migrateLegacyLockOnce();
    }
    windowSelectionState = createWindowSelectionState({
        backendEpoch,
        windowId,
        lockToMainAgent,
        lockedRootId: null,
    });
    pinnedConversationId = durableFileWorkspaceState.get<string | null>('pinnedConversationId', null);
    const savedRunway = durableFileGlobalState.get<SerializedQuotaRunwayState | undefined>('quotaRunwayState', undefined);
    const savedRunwayWeekly = durableFileGlobalState.get<Record<string, WeeklyQuotaSeriesState> | undefined>('quotaRunwayWeeklyBuckets', undefined);
    const combinedSavedRunway = combineSerializedRunwayWithWeekly(savedRunway, savedRunwayWeekly);
    quotaRunwayTracker = combinedSavedRunway ? QuotaRunwayTracker.deserialize(combinedSavedRunway) : new QuotaRunwayTracker();
    recoveryBriefTracker.restoreDismissedKeys(
        durableFileGlobalState.get<string[]>('dismissedRecoveryBriefKeys', []),
    );
    promptCacheTtlTracker.reset();
    lastRecordedCacheTtlCallKey = '';
    latestPromptCacheTtl = null;
    activeRecoveryBrief = null;

    // Initialize quota tracker
    quotaTracker = new QuotaTracker(context, durableGlobalState);
    // The UI toggle is gone, but quota cycle detection still feeds GM repair and daily settlement.
    quotaTracker.setEnabled(true);
    quotaTracker.onQuotaReset = (modelIds: string[], cutoffTime?: string) => {
        // ── Baseline current account's GM calls for the reset pool ──
        const expandedIds = expandModelIdsToPool(modelIds, cachedModelConfigs);
        const cutoffMs = cutoffTime ? Date.parse(cutoffTime) : NaN;
        const ledgerCutoff = Number.isNaN(cutoffMs) ? undefined : cutoffMs;
        const baselinedCount = gmTracker.baselineForQuotaReset(undefined, expandedIds, cutoffTime);
        log(`Quota reset detected: [${modelIds.join(', ')}] (expanded to [${expandedIds.join(', ')}]) — ${baselinedCount} GM calls baselined for new cycle`);

        // ── Settle this pool's data in DailyLedger ──
        // Moves matching model data from "active" to "settled" (pending midnight flush)
        const settled = dailyLedger.settleForQuotaReset(expandedIds, currentAccountEmail, ledgerCutoff);
        if (settled) {
            log(`DailyLedger settled: ${settled.totalCalls} calls for pool [${settled.poolModelLabels.join(', ')}]`);
            durableGlobalState.update('dailyLedgerState', dailyLedger.serialize());
        }

        // Update cached summary and persist
        lastGMSummary = gmTracker.getDetailedSummary('readonly') || gmTracker.getCachedSummary();
        durableGlobalState.update('gmTrackerState', gmTracker.serialize());
        persistGMSummaryToFile(lastGMSummary);
        syncStatusBarTelemetry(true);

        // Refresh panel immediately so user sees fresh counts
        if (isMonitorPanelVisible()) {
            updateMonitorPanel(makePanelPayload());
        }
    };

    // Restore persisted lastKnownModel from workspaceState
    lastKnownModel = durableFileWorkspaceState.get<string>('lastKnownModel', '');
    if (lastKnownModel) {
        log(`Restored lastKnownModel from workspaceState: ${lastKnownModel}`);
    }
    const restoredMonitor = monitorStore.restore();
    currentUsage = restoredMonitor.currentUsage;
    allTrajectoryUsages = restoredMonitor.allUsages;

    statusBar = new StatusBarManager();
    setTooltipDiagLogger(log);

    pricingStore = new PricingStore();
    pricingStore.init(durableGlobalState);
    // Hydrate v1.18 shared app settings BEFORE restoring ActivityTracker so constructor-injected limits apply immediately
    hydrateSharedAppSettingsFromDisk(true);

    // Initialize activity tracker with constructor-injected retention limits (zero vscode dependency in ActivityTracker)
    const activityCfg = {
        maxRecentSteps: sharedAppSettings.activityMaxRecentSteps,
        maxArchives: sharedAppSettings.activityMaxArchives,
    };
    const loadedActivity = loadActivityHistory(durableGlobalState, activityCfg);
    activityTracker = loadedActivity.tracker;
    activityWriter = loadedActivity.writer;
    if (!loadedActivity.writer) {
        log('Activity history verification failed; keeping in-memory timeline and disabling activity writes for this session.');
        void vscode.window.showWarningMessage(
            'Anticlaudex could not verify saved activity history. Monitoring continues in memory and the saved file will not be overwritten.',
        );
    } else if (loadedActivity.restored) {
        const savedActivity = durableGlobalState.get<ActivityTrackerState | undefined>('activityTrackerState', undefined);
        if (savedActivity) {
            try {
                const normalizedActivityState = activityTracker.serialize();
                if (JSON.stringify(savedActivity) !== JSON.stringify(normalizedActivityState)) {
                    void persistActivityTracker();
                    log('Activity tracker state normalized during startup repair');
                }
            } catch (actNormErr) {
                log(`Activity tracker state normalization skipped: ${actNormErr instanceof Error ? actNormErr.message : 'Error'}`);
            }
        }
    }
    const savedGM = durableGlobalState.get<GMTrackerState | undefined>('gmTrackerState', undefined);
    gmTracker = savedGM ? GMTracker.restore(savedGM) : new GMTracker();
    lastGMSummary = durableFileGlobalState.get<GMSummary | null>('gmDetailedSummary', gmTracker.getCachedSummary());
    persistedModelDNA = restoreModelDNAState(
        durableGlobalState.get<ModelDNAStoreState | null>('modelDNAState', null),
    );
    // Restore multi-account snapshots from file-backed state
    restoreAccountSnapshots();
    externalQuotaResetTracker.restore(durableFileGlobalState.get('externalQuotaResetState', null));
    restoreBillingDays();
    accountIdentitiesHydrationPromise = hydrateAccountIdentitiesFromSecrets(context);
    // Restore current account email from GMTracker persisted state
    currentAccountEmail = gmTracker.getCurrentAccount();
    dailyStore = new DailyStore();
    dailyStore.init(durableGlobalState, { maxDays: sharedAppSettings.calendarRetentionDays });
    // Initialize DailyLedger — restores from durable state and tags IDE surface
    const savedLedger = durableGlobalState.get<DailyLedgerState | undefined>('dailyLedgerState', undefined);
    dailyLedger = DailyLedger.restore(savedLedger);
    dailyLedger.setSurface('ide');
    if (savedLedger?.version === 1 && savedLedger.dateKey && savedLedger.dateKey !== dailyLedger.dateKey) {
        // Log only — never persist a normalization-only (still empty) ledger:
        // flushing an empty full snapshot can overwrite another window's
        // just-written data (last-writer-wins). restore() re-normalizes
        // idempotently on every startup, and the first added>0 persist
        // writes the corrected dateKey to disk.
        log(`[DailyLedger] normalized empty ledger date ${savedLedger.dateKey} → ${dailyLedger.dateKey} during startup restore`);
    }

    // Restore daily archival date key BEFORE checking for cross-day startup archival
    lastArchivalDateKey = durableGlobalState.get<string>('lastArchivalDateKey', '');

    // ── Immediate cross-day archival on startup (async, awaited before first poll) ──
    // If the ledger has data from a previous day (IDE was off overnight),
    // archive it immediately — without blocking activate() synchronously.
    if (dailyLedger.hasData && dailyLedger.dateKey !== toLocalDateKey()) {
        log(`[Startup] Ledger has stale data from ${dailyLedger.dateKey}, archiving immediately`);
        // Override lastArchivalDateKey to the stale date so performDailyArchivalAsync's
        // "sameDay" guard doesn't reject it (it may already be today's date if a
        // previous instance or polling cycle set it without rolling over the ledger).
        lastArchivalDateKey = dailyLedger.dateKey;
        startupArchivalPromise = performDailyArchival(false, null)
            .then(() => {
                const backfilled = dailyStore.backfillMissingCosts(pricingStore.getCustom());
                if (backfilled > 0) {
                    log(`Cost backfill (post-startup archival): re-priced ${backfilled} archived per-model row(s)`);
                }
            })
            .catch((archErr) => {
                log(`[Startup] Cross-day archival failed: ${archErr instanceof Error ? archErr.name : 'Error'}`);
            })
            .finally(() => {
                startupArchivalPromise = null;
            });
    }

    // ── One-time migration: auto-recover data from legacy Antigravity (pre-2.0) ──
    // Non-blocking async runner (`runLegacyMigrationOnceAsync`) with `settingsGuard`
    // so user edits made during async activation are NEVER clobbered.
    try {
        const migrationDir = path.dirname(durableState.getFilePath());
        const migrationDone = durableFileGlobalState.get<boolean>('legacyMigrationDone', false);

        // --- Auto-detect old Antigravity DB (non-blocking async) ---
        if (!migrationDone) {
            legacyMigrationPromise = runLegacyMigrationOnceAsync({
                migrationDone,
                extractLegacyData: () => extractLegacyDataAsync(log),
                importLegacyData: async (legacyData) => {
                    if (disposed) { return; }
                    if (legacyData.dailyStoreState) {
                        const added = dailyStore.mergeRecords(legacyData.dailyStoreState);
                        log(`Legacy migration: merged ${added} calendar records`);
                        if (added > 0) {
                            const backfilled = dailyStore.backfillMissingCosts(pricingStore.getCustom());
                            if (backfilled > 0) {
                                log(`Legacy migration cost backfill: re-priced ${backfilled} archived per-model row(s)`);
                            }
                        }
                    }
                    if (durableState) {
                        await durableState.flush();
                    }
                },
                markDone: async () => {
                    await durableFileGlobalState.update('legacyMigrationDone', true);
                    if (durableState) {
                        await durableState.flush();
                    }
                },
                log,
            }).catch((migrationAsyncErr) => {
                log(`Legacy migration (async): failed — ${migrationAsyncErr instanceof Error ? migrationAsyncErr.name : 'Error'}`);
            });
        } else {
            log('Legacy migration: data OK, no migration needed');
        }

        // --- Manual migration file (fallback / advanced recovery) ---
        const migrationFile = path.join(migrationDir, 'migration-import.json');
        if (fs.existsSync(migrationFile)) {
            log(`Migration: found manual migration file, importing...`);
            const raw = fs.readFileSync(migrationFile, 'utf8');
            const migration = JSON.parse(raw) as {
                dailyStoreState?: DailyStoreState;
            };
            if (migration.dailyStoreState) {
                const added = dailyStore.mergeRecords(migration.dailyStoreState);
                log(`Migration: merged ${added} calendar records from manual file`);
            }
            const donePath = migrationFile.replace('.json', '.done.json');
            fs.renameSync(migrationFile, donePath);
            log(`Migration: completed, input file archived`);
        }
    } catch (migrationErr) {
        log(`Migration: failed — ${migrationErr instanceof Error ? migrationErr.name : 'Error'}`);
    }

    // ── Self-healing cost backfill ──
    // Days archived while their model had no price row carry no cost. Re-pricing them from
    // their stored tokens only fills gaps and never overwrites, so it runs on every startup
    // rather than behind a "migration done" flag: a row still unpriced today is filled by
    // whichever future release adds that price.
    const backfilledCostRows = dailyStore.backfillMissingCosts(pricingStore.getCustom());
    if (backfilledCostRows > 0) {
        log(`Cost backfill: re-priced ${backfilledCostRows} archived per-model row(s) that had no cost`);
    }

    // Restore cached user status from globalState for instant tooltip display
    const savedConfigs = durableGlobalState.get<ReturnType<typeof cachedQuotaConfigs>>('cachedModelConfigs', []);
    const savedPlan = durableGlobalState.get<string>('cachedPlanName', '');
    const savedTier = durableGlobalState.get<string>('cachedTierName', '');
    if (Array.isArray(savedConfigs) && savedConfigs.length > 0) {
        // Seed the label table from the last known good configs so that everything running before the
        // first successful LS fetch (ledger restore, GM summary repair, the status bar) resolves model
        // names instead of writing raw placeholder strings into persisted keys. The live fetch below
        // overwrites this as soon as it lands.
        cachedModelConfigs = savedConfigs.map(({ quotaInfo, ...model }) => quotaInfo ? { ...model, quotaInfo: {
            resetTime: quotaResetTime(quotaInfo.resetTime),
            remainingFraction: isKnownQuotaFraction(quotaInfo.remainingFraction) ? quotaInfo.remainingFraction : Number.NaN,
        } } : model);
        updateModelDisplayNames(cachedModelConfigs);
        statusBar.setModelConfigs(cachedModelConfigs);
    }
    if (savedPlan) {
        statusBar.setPlanName(savedPlan, savedTier);
    }

    if (lastGMSummary && cachedModelConfigs.length > 0) {
        const repairedGMSummary = gmTracker.repairSummaryFromQuotaHistory(
            lastGMSummary,
            quotaTracker.getHistory(),
            cachedModelConfigs,
        );
        if (repairedGMSummary !== lastGMSummary) {
            lastGMSummary = repairedGMSummary;
            gmTracker.setDetailedSummary(lastGMSummary);
            durableGlobalState.update('gmTrackerState', gmTracker.serialize());
            persistGMSummaryToFile(lastGMSummary);
            log('GM summary repaired from quota history during startup');
        }
    }

    if (lastGMSummary) {
        gmTracker.setDetailedSummary(lastGMSummary);
    }

    // Bootstrap timeline from file-backed GM summary after reinstall.
    // When globalState is wiped (uninstall/reinstall), activityTracker starts fresh
    // but gmDetailedSummary survives in file storage. Use it to pre-populate the
    // timeline so users see historical data immediately, not an empty panel.
    if (!loadedActivity.restored && loadedActivity.writer && lastGMSummary && lastGMSummary.conversations.length > 0) {
        const bootstrapped = activityTracker.injectGMData(lastGMSummary);
        if (bootstrapped) {
            void persistActivityTracker();
            log(`Timeline bootstrapped from file-backed GM summary (${lastGMSummary.conversations.length} convs, ${lastGMSummary.totalCalls} calls)`);
        }
    }

    const openDeferredPanel = (initialTab?: PanelPayload['initialTab'], openAccountPopover?: boolean) => {
        showMonitorPanel(makePanelPayload({ context, initialTab, ...(openAccountPopover ? { openAccountPopover: true } : {}) }, { deferExternalScan: true }));
        if (!lastExternalProviders) {
            const timer = setTimeout(() => {
                try {
                    refreshExternalProviders(getWorkspaceUris(), false);
                    if (isMonitorPanelVisible()) {
                        updateMonitorPanel(makePanelPayload());
                    }
                } catch { /* ignore deferred external scan errors */ }
            }, 10);
            if (typeof timer.unref === 'function') { timer.unref(); }
        }
    };

    // Register commands
    context.subscriptions.push(
        vscode.commands.registerCommand(MONITOR_COMMAND, (destination: unknown) => {
            const initialTab = resolveMonitorCommandDestination(destination) as PanelPayload['initialTab'];
            const rawArg = Array.isArray(destination) ? destination[0] : destination;
            const openAccountPopover = Boolean(
                rawArg && typeof rawArg === 'object' && (rawArg as Record<string, unknown>).openAccountPopover === true,
            );
            openDeferredPanel(initialTab, openAccountPopover);
        }),
        vscode.commands.registerCommand('anticlaudex.refresh', () => {
            log('Manual refresh triggered');
            statusBar.refreshFromConfig();
            // Revalidate the live connection. An unchanged backend retains its inspected member.
            lsRevalidationCounter = LS_REVALIDATION_INTERVAL;
            catalogRefresh.reset();
            consecutiveFailures = 0;
            currentIntervalMs = baseIntervalMs;
            restartPolling();
            pollContextUsage(true);
        }),
        vscode.commands.registerCommand('anticlaudex.showActivityPanel', () => {
            openDeferredPanel('gmdata');
        }),
        vscode.commands.registerCommand('anticlaudex.clearToolCatalog', () => {
            // Update the module-level lastGMSummary with the patched summary (empty catalog)
            // so makePanelPayload() doesn't serve stale data with the old catalog.
            lastGMSummary = persistClearedToolCatalog(gmTracker, durableGlobalState, durableFileGlobalState);
            log('[UI] Tool catalog cleared');
            if (isMonitorPanelVisible()) {
                updateMonitorPanel(makePanelPayload());
            }
        }),
        vscode.commands.registerCommand('anticlaudex.connectClaudeBridge', async () => {
            await connectClaudeBridgeInteractive();
        }),
        vscode.commands.registerCommand('anticlaudex.configureProviders', async () => {
            await openProviderConfigWizard();
        }),
        vscode.commands.registerCommand('anticlaudex.configureStorage', async () => {
            await openStorageModeWizard();
        }),
        vscode.commands.registerCommand('anticlaudex.markAllAgentsRead', () => {
            agentActivityTracker.markAllRead();
            if (typeof statusBar !== 'undefined') {
                statusBar.setAgentActivityState(agentActivityTracker.getState());
            }
        }),
        vscode.commands.registerCommand('anticlaudex.compactCurrentContext', async (providerArg?: unknown) => {
            await handleCompactCurrentContext(parseTransferProviderArg(providerArg));
        }),
        vscode.commands.registerCommand('anticlaudex.transferContext', async (providerArg?: unknown) => {
            await handleTransferContext(parseTransferProviderArg(providerArg));
        }),
        vscode.commands.registerCommand('anticlaudex.openPlans', async () => {
            openDeferredPanel('sessions');
        }),
        statusBar,
        outputChannel
    );

    if (typeof vscode.window.onDidChangeWindowState === 'function') {
        context.subscriptions.push(
            vscode.window.onDidChangeWindowState(state => {
                if (state.focused) {
                    const focusedExt = getFocusedExternalProviderTab();
                    if (focusedExt) { agentActivityTracker.markViewedExternal(focusedExt); }
                    if (trackedCascadeId) { agentActivityTracker.markViewedAntigravity(trackedCascadeId); }
                    syncAgentActivityToStatusBar();
                }
            }),
        );
    }
    const tabGroupsApi = (vscode.window as unknown as {
        tabGroups?: {
            onDidChangeTabs?: (listener: () => void) => vscode.Disposable;
            onDidChangeTabGroups?: (listener: () => void) => vscode.Disposable;
        };
    }).tabGroups;
    const onTabFocusChanged = () => {
        if (vscode.window.state?.focused === false) { return; }
        const focusedExt = getFocusedExternalProviderTab();
        if (focusedExt) {
            agentActivityTracker.markViewedExternal(focusedExt);
            syncAgentActivityToStatusBar();
        }
    };
    if (typeof tabGroupsApi?.onDidChangeTabs === 'function') {
        context.subscriptions.push(tabGroupsApi.onDidChangeTabs(onTabFocusChanged));
    }
    if (typeof tabGroupsApi?.onDidChangeTabGroups === 'function') {
        context.subscriptions.push(tabGroupsApi.onDidChangeTabGroups(onTabFocusChanged));
    }

    // Start polling
    const config = vscode.workspace.getConfiguration('anticlaudex');
    const intervalSec = Math.max(1, config.get<number>('pollingInterval', 5));
    baseIntervalMs = intervalSec * 1000;
    currentIntervalMs = baseIntervalMs;



    // Apply status bar display preferences
    applyDisplayPrefs();

    // Apply model internal ID display setting
    setShowModelShortId(config.get<boolean>('showModelInternalId', false));

    // Pre-scan local Claude Code & Codex providers asynchronously so activation never blocks on large cache folders
    if (process.env.VITEST) {
        try { refreshExternalProviders(initialWorkspaceUris, false); } catch { /* non-fatal startup scan */ }
        schedulePoll();
    } else {
        const startupExtTimer = setTimeout(() => {
            if (disposed) { return; }
            try {
                refreshExternalProviders(getWorkspaceUris(), false);
                if (isMonitorPanelVisible()) { updateMonitorPanel(makePanelPayload()); }
            } catch { /* non-fatal startup scan */ }
        }, 120);
        if (typeof startupExtTimer.unref === 'function') { startupExtTimer.unref(); }
        schedulePoll(50);
    }

    if (!envCustomStatePath && !startupStoragePrefs?.promptHandled && !process.env.VITEST) {
        try {
            writeStoragePrefs({ mode: activeStorageMode, promptHandled: true });
        } catch { /* non-fatal */ }
    }

    // Ensure timer and abort controller are cleaned up when extension is disposed
    context.subscriptions.push({
        dispose: () => {
            if (pollingTimer) {
                clearTimeout(pollingTimer);
                pollingTimer = undefined;
            }
            // Persist GM tracker state on dispose
            if (gmTracker) {
                durableGlobalState.update('gmTrackerState', gmTracker.serialize());
            }
            abortController.abort();
        }
    });

    // Listen for config changes (and mirror shared v1.17.6 settings into DurableState for App ↔ IDE sync)
    context.subscriptions.push(
        vscode.workspace.onDidChangeConfiguration(e => {
            if (e.affectsConfiguration('workbench.colorCustomizations')) {
                statusBar.setStatusBarSurface(undefined, true);
            }
            if (e.affectsConfiguration('anticlaudex.pollingInterval')) {
                const newConfig = vscode.workspace.getConfiguration('anticlaudex');
                const newIntervalSec = Math.max(1, newConfig.get<number>('pollingInterval', 5));
                baseIntervalMs = newIntervalSec * 1000;
                currentIntervalMs = baseIntervalMs;
                consecutiveFailures = 0;
                restartPolling();
            }

            if (e.affectsConfiguration('anticlaudex.providers')) {
                refreshExternalProviders(getWorkspaceUris(), true);
                if (isMonitorPanelVisible()) {
                    updateMonitorPanel(makePanelPayload());
                }
            }
            if (e.affectsConfiguration('anticlaudex.statusBar') || e.affectsConfiguration('anticlaudex.showQuotaValue')) {
                applyDisplayPrefs();
                statusBar.refreshFromConfig();
                if (isMonitorPanelVisible()) {
                    updateMonitorPanel(makePanelPayload());
                    syncMonitorPanelSettings();
                }
                log('Status bar display preferences updated');
            }
            if (e.affectsConfiguration('window.zoomLevel')) {
                statusBar.refreshFromConfig();
                log('Window zoom updated — status bar tooltip re-rendered');
            }
            if (e.affectsConfiguration('anticlaudex.showModelInternalId')) {
                const newConfig = vscode.workspace.getConfiguration('anticlaudex');
                setShowModelShortId(newConfig.get<boolean>('showModelInternalId', false));
                log('Model internal ID display setting updated');
            }

            // A display edit may arrive while another preference is being mirrored.
            // A mirrored value already equals sharedAppSettings and is ignored below.
            const mirroring = pendingConfigSyncCount > 0;
            const affectsShared = (key: string) => (!mirroring || key === 'showPanelHoverTooltips' || isPanelAppearanceKey(key))
                && e.affectsConfiguration(`anticlaudex.${key}`);
            if (e.affectsConfiguration('anticlaudex')) {
                const cfgNow = vscode.workspace.getConfiguration('anticlaudex', null);
                const patch: Partial<AppSettings> = {};
                let anyChanged = false;
                let orchModeChanged = false;
                let retentionChanged = false;

                for (const { vscodeKey, appKey } of VSCODE_TO_APP_SETTING_MAP) {
                    if (!affectsShared(vscodeKey)) { continue; }
                    const rawVal = cfgNow.get(vscodeKey);
                    if (displayMirrors.get(vscodeKey)?.has(rawVal)) { continue; }
                    const normPatch = normalizeAppSettings({ ...sharedAppSettings, [appKey]: rawVal });
                    const normalizedVal = normPatch[appKey];
                    if (sharedAppSettings[appKey] !== normalizedVal) {
                        (patch as Record<string, unknown>)[appKey] = normalizedVal;
                        anyChanged = true;
                        if (appKey === 'orchestratorPricingMode') { orchModeChanged = true; }
                        if (appKey === 'calendarRetentionDays') { retentionChanged = true; }
                    }
                }

                if (affectsShared('cdpOverlayFontSize')) {
                    const nextFont = normalizeCdpOverlayFontSize(cfgNow.get<string>('cdpOverlayFontSize', 'normal'));
                    if (nextFont !== sharedCdpOverlayFontSize) {
                        sharedCdpOverlayFontSize = nextFont;
                        if (durableState) {
                            void durableState.updateGlobalWithReceipt('cdpOverlayFontSize', nextFont).then(() => durableState.flush());
                        }
                        if (isMonitorPanelVisible()) { syncMonitorPanelSettings(); }
                    }
                }
                if (affectsShared('cdpOverlayHighContrast')) {
                    const nextHc = Boolean(cfgNow.get<boolean>('cdpOverlayHighContrast', false));
                    if (nextHc !== sharedCdpOverlayHighContrast) {
                        sharedCdpOverlayHighContrast = nextHc;
                        if (durableState) {
                            void durableState.updateGlobalWithReceipt('cdpOverlayHighContrast', nextHc).then(() => durableState.flush());
                        }
                        if (isMonitorPanelVisible()) { syncMonitorPanelSettings(); }
                    }
                }

                let planChanged = false;
                if (affectsShared('subscriptionPlan')) {
                    const nextPlan = inferIdeSubscriptionPlan(cfgNow.get<string>('subscriptionPlan', 'none'), patch.subscriptionMonthlyFee ?? sharedAppSettings.subscriptionMonthlyFee);
                    if (nextPlan !== sharedSubscriptionPlan) {
                        sharedSubscriptionPlan = nextPlan;
                        planChanged = true;
                        const preset = SUBSCRIPTION_PLAN_PRESETS[nextPlan];
                        if (nextPlan === 'none') {
                            patch.subscriptionMonthlyFee = null;
                            anyChanged = true;
                        } else if (preset.monthlyUsd > 0) {
                            patch.subscriptionMonthlyFee = preset.monthlyUsd;
                            patch.subscriptionCurrency = 'USD';
                            anyChanged = true;
                        }
                    }
                }

                if (anyChanged || planChanged) {
                    if (patch.displayCurrency !== undefined && patch.displayCurrency !== sharedAppSettings.displayCurrency) {
                        const switched = switchDisplayCurrency(
                            {
                                displayCurrency: sharedAppSettings.displayCurrency,
                                customFxRate: sharedAppSettings.customFxRate,
                                customFxCurrency: sharedAppSettings.customFxCurrency,
                            },
                            patch.displayCurrency,
                        );
                        patch.customFxRate = switched.customFxRate;
                        patch.customFxCurrency = switched.customFxCurrency;
                    } else if (patch.customFxRate !== undefined) {
                        const bound = bindCustomFxRate(
                            patch.displayCurrency ?? sharedAppSettings.displayCurrency,
                            patch.customFxRate,
                        );
                        patch.customFxCurrency = bound.customFxCurrency;
                    }
                    if (patch.showNativeHudBar !== undefined) {
                        patch.ideShowNativeHudBar = patch.showNativeHudBar;
                    }
                    if (planChanged) {
                        patch.subscriptionPlan = sharedSubscriptionPlan;
                    }
                    if (orchModeChanged && patch.orchestratorPricingMode && pricingStore) {
                        void pricingStore.setOrchestratorPricingMode(patch.orchestratorPricingMode);
                    }
                    if (retentionChanged && typeof patch.calendarRetentionDays === 'number' && dailyStore) {
                        dailyStore.setMaxDays(patch.calendarRetentionDays);
                    }
                    if (
                        (typeof patch.activityMaxRecentSteps === 'number' || typeof patch.activityMaxArchives === 'number')
                        && activityTracker
                    ) {
                        activityTracker.updateConfig({
                            ...(typeof patch.activityMaxRecentSteps === 'number' ? { maxRecentSteps: patch.activityMaxRecentSteps } : {}),
                            ...(typeof patch.activityMaxArchives === 'number' ? { maxArchives: patch.activityMaxArchives } : {}),
                        });
                    }
                    sharedAppSettings = { ...sharedAppSettings, ...patch };
                    const { sharedPatch: cfgSharedPatch, providerPatch: cfgProviderPatch } = splitAnticlaudexProviderPatch(patch as Record<string, unknown>);
                    if (!activeStorageEnvOverride && Object.keys(cfgProviderPatch).length > 0) {
                        try { updateStoredProviderPrefs(cfgProviderPatch); } catch { /* non-fatal */ }
                    }
                    const cfgPatchForDurable = activeStorageMode === 'shared' ? (cfgSharedPatch as Partial<AppSettings>) : patch;
                    if (durableState && (Object.keys(cfgPatchForDurable).length > 0 || planChanged)) {
                        const writeCfg = Object.keys(cfgPatchForDurable).length > 0
                            ? durableState.patchAppSettingsWithReceipt(cfgPatchForDurable)
                            : Promise.resolve({ receipt: { committed: true } as DurableStateCommitReceipt });
                        void writeCfg.then(async ({ receipt }) => {
                            if (planChanged && durableFileGlobalState) {
                                await durableFileGlobalState.update('subscriptionPlan', sharedSubscriptionPlan);
                            }
                            const flushed = await durableState.flush();
                            if (receipt.committed && flushed.committed) { acceptCommittedSettings(); }
                        });
                    }
                    if (
                        patch.plansDir !== undefined
                        || patch.planDefaultPlanner !== undefined
                        || patch.planDefaultImplementer !== undefined
                        || patch.planDefaultReviewer !== undefined
                        || patch.planCliRunnerEnabled !== undefined
                    ) {
                        const wsFolderNow = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
                        if (wsFolderNow) {
                            const plansCfg = resolvePlansConfig(sharedAppSettings, cfgNow);
                            lastRoadmapPlans = scanRoadmapPlans(wsFolderNow, {
                                plansDir: plansCfg.plansDir,
                                defaults: plansCfg.defaults,
                            });
                        }
                    }
                    applyDisplayPrefs();
                    syncStatusBarTelemetry(true);
                    if (isMonitorPanelVisible()) {
                        updateMonitorPanel(makePanelPayload());
                        syncMonitorPanelSettings();
                    }
                }
            }
        }),
        // ─── Workspace Switch Detection ─────────────────────────────────────
        // When workspace folders change (open different project, add/remove folder),
        // the cached LS and tracked cascade may be stale. Mark `repollNeeded = true`
        // so an active poll never drops the change, and force full re-discovery so
        // trajectories are re-filtered across ALL active multi-root workspace folders.
        vscode.workspace.onDidChangeWorkspaceFolders(() => {
            statusBar.setStatusBarSurface(undefined, true);
            log('Workspace folders changed — marking repollNeeded and forcing LS re-discovery');
            const roots = getWorkspaceUris();
            if (lastPolledWorkspaceUri !== buildWorkspaceSignature(roots)) { activePoll = undefined; }
            switchIdeWorkspace(roots);
            consecutiveFailures = 0;
            currentIntervalMs = baseIntervalMs;
            lsRevalidationCounter = 0;
            consecutiveIdlePolls = 0;
            stalenessConfirmedIdle = false;
            repollNeeded = true;
            restartPolling();
            if (!activePoll) {
                void pollContextUsage();
            }
        })
    );

    if (vscode.window.onDidChangeWindowState) {
        context.subscriptions.push(vscode.window.onDidChangeWindowState(state => {
            restartPolling();
            if (state?.focused && !disposed) {
                syncFromDurableStateIfChanged(false);
                triggerIdeBackgroundUpdateCheck();
            }
        }));
    }

    if (typeof vscode.window.onDidChangeActiveColorTheme === 'function') {
        context.subscriptions.push(
            vscode.window.onDidChangeActiveColorTheme(() => {
                statusBar.refreshFromConfig();
                if (isMonitorPanelVisible()) {
                    updateMonitorPanel(makePanelPayload());
                }
            }),
        );
    }

    log(`Extension activated. Polling every ${intervalSec}s`);

    // Immediate first poll: reduces panel "waiting" state from ~6s to ~1-2s.
    // Activity processing is now merged into pollContextUsage — single unified loop.
    void pollContextUsage();
    triggerIdeBackgroundUpdateCheck();
    if (!process.env.VITEST) {
        ideUpdateCheckTimer = setInterval(() => {
            if (!disposed) { triggerIdeBackgroundUpdateCheck(); }
        }, DEFAULT_UPDATE_CHECK_THROTTLE_MS);
        if (typeof ideUpdateCheckTimer.unref === 'function') {
            ideUpdateCheckTimer.unref();
        }
    }
}

// ─── Deactivation ─────────────────────────────────────────────────────────────

export async function deactivate(): Promise<void> {
    disposed = true;
    if (ideUpdateCheckTimer) {
        clearInterval(ideUpdateCheckTimer);
        ideUpdateCheckTimer = undefined;
    }
    confirmedPalette = undefined;
    activePoll = undefined;
    repollNeeded = false;
    repollForceManual = false;
    hasHydratedSharedSettings = false;
    displayMirrors.clear();
    forgetPollBackend(cachedLsInfo);
    cachedLsInfo = null;
    lastUpdateStatusView = null;
    lastCachedIdeReleaseInfo = null;
    lastNotifiedUpdateVersion = null;
    ideUpdateApplyInFlight = false;
    autoUpdateCheckInFlight = false;
    lastContextBreakdownKey = '';
    firstPollDone = false;
    trackedCascadeId = null;
    trackedCascadeSinceMs = undefined;
    lastPolledWorkspaceUri = undefined;
    resetImageWorkflowCache();
    if (pollingTimer) {
        clearTimeout(pollingTimer);
        pollingTimer = undefined;
    }
    resetActivitySave();
    abortController.abort();
    // Persist activity & GM data on deactivate
    const pendingUpdates: Array<PromiseLike<unknown>> = [];
    if (activityTracker && durableGlobalState) {
        pendingUpdates.push(persistActivityTracker());
    }
    if (gmTracker && durableGlobalState) {
        pendingUpdates.push(durableGlobalState.update('gmTrackerState', gmTracker.serialize()));
    }
    persistIdeQuotaRunwaysIfDue(Date.now(), true);
    // Attach rejection handlers before flushing. A failed flush can leave these
    // promises waiting on a retry timer beyond the host's lifetime.
    const updates = Promise.allSettled(pendingUpdates);
    try {
        if (durableState) { await quotaCapCoordinator.flushForShutdown(durableState); }
        if ((await updates).some(result => result.status === 'rejected')) {
            console.error('[IDE] A shutdown telemetry update failed.');
        }
    } catch {
        // Never print a storage error containing account data or skip the cleanup below.
        console.error('[IDE] Shutdown writes not confirmed. Local state may be incomplete.');
    }
    await durableState?.disposeAsync(3000);
    cachedUserInfo = null;
    cachedModelConfigs = [];
    lastPersistedRunwaySig = null;
    lastRunwayPersistMs = 0;
    runwayStateDirty = false;
    currentAccountEmail = '';
    isIdeAccountSwitchInProgress = false;
    inFlightIdeAgyLaunchMeta = null;
    unverifiedIdeCliQuotaSummary = null;
    userInfoVerifiedGeneration = -1;
    hasUnverifiedIdeBackendConfigs = false;
    cachedIdeQuotaSummaryFromVerifiedCli = false;
    lastIdeLsQuotaAtMs = 0;
    lastIdeUnverifiedCliAtMs = 0;
    idePinActionQueue = Promise.resolve();
    accountSnapshots.clear();
    secretAccountIdentities.clear();
    notifiedAccountResets.clear();
    accountIdentitiesHydrationPromise = null;
    billingDaysMap = {};
    lastGMSummary = null;
    currentUsage = null;
    allTrajectoryUsages = [];
    lastTrajectories = [];
    pinnedConversationId = null;
    lockedMainCascadeId = null;
    lastPublishedObservation = null;
    lastSwarmTopology = null;
    lastExternalProviders = null;
    lastAntigravityPoolContexts = null;
    agentActivityTracker = new AgentActivityTracker();
    providerAggregator.clearCache();
    cacheSizeScanner.clearCache();
    windowSelectionState = createWindowSelectionState({ backendEpoch, windowId: 'ide-default' });
    swarmPollScheduler.resetForBackendEpoch();
    swarmMemberInventory.reset();
    missingCascadeAbsenceCounts.clear();
    confirmedDeletedCascadeIds.clear();
    cascadeCompactionBoundaries.clear();
    branchStepPeaks.clear();
    gmEnhancedCascadeIds.clear();
    knownSubagentCascadeIds.clear();
    previousStepCounts.clear();
    previousTrajectoryIds.clear();
    previousContextObservations.clear();
    if (statusBar) {
        statusBar.dispose();
    }

    log('Extension deactivated');
}

// ─── Display Preferences ──────────────────────────────────────────────────────

function applyDisplayPrefs(): void {
    const cfg = vscode.workspace.getConfiguration('anticlaudex');
    const { statusBarShowQuotaValue } = resolveIdeEffectiveShowQuotaValue();
    syncIdeAppearance();
    statusBar.setCopyRegister(sharedAppSettings.copyRegister);
    statusBar.setDisplayPrefs({
        showContext: cfg.get<boolean>('statusBar.showContext', true),
        showQuota: cfg.get<boolean>('statusBar.showQuota', true),
        showResetCountdown: cfg.get<boolean>('statusBar.showResetCountdown', true),
        showAiCredits: cfg.get<boolean>('statusBar.showAiCredits', true),
        showSpeed: cfg.get<boolean>('statusBar.showSpeed', false),
        showCacheHit: cfg.get<boolean>('statusBar.showCacheHit', false),
        showSessionCost: cfg.get<boolean>('statusBar.showSessionCost', false),
        showQuotaValue: statusBarShowQuotaValue,
        showCacheSize: cfg.get<boolean>('statusBar.showCacheSize', true),
        separateProviderItems: cfg.get<boolean>('statusBar.separateProviderItems', false),
    });
    statusBar.setCurrencyConfig({
        code: sharedAppSettings.displayCurrency,
        customRatePerUsd: sharedAppSettings.customFxRate,
        customFxCurrency: sharedAppSettings.customFxCurrency,
    });
    statusBar.setQuotaDisplayModes({
        quotaWindowMode: sharedAppSettings.quotaWindowMode,
        quotaDirectionMode: sharedAppSettings.quotaDirectionMode,
        speedMetricMode: sharedAppSettings.speedMetricMode,
        showQuotaValue: statusBarShowQuotaValue,
    });
    statusBar.setQuotaCapProjections(buildStatusBarQuotaCapProjections(getIdeQuotaCapSummary({ privacyMasked: true })));
    statusBar.setWeeklyQuotaRunways(lastWeeklyQuotaRunways);
    statusBar.setPromptCacheTtl(latestPromptCacheTtl);
    statusBar.setBillingDay(billingDaysMap[currentAccountEmail] ?? 0);
}

/**
 * Push live account-filtered GM telemetry into StatusBarManager.
 * Pass `activeCascadeOverride = null` when idle/no-conversation to fall back to session scope.
 */
function computeAntigravityPeriodUsage(todayCostFallbackUsd: number): ProviderPeriodUsageSummary {
    const now = new Date();
    const fmtDateKey = (d: Date): string =>
        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const todayKey = fmtDateKey(now);
    const weekStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
    const monthStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29);
    const weekCutoffKey = fmtDateKey(weekStart);
    const monthCutoffKey = fmtDateKey(monthStart);

    const today = { tokens: 0, costUsd: 0 };
    const week = { tokens: 0, costUsd: 0 };
    const month = { tokens: 0, costUsd: 0 };
    const total = { tokens: 0, costUsd: 0 };

    if (typeof dailyLedger !== 'undefined' && dailyLedger) {
        const activeBuckets = dailyLedger.getTodayActive();
        for (const b of activeBuckets) {
            today.tokens += (b.totalInputTokens || 0)
                + (b.totalOutputTokens || 0)
                + (b.totalThinkingTokens || 0)
                + (b.totalCacheRead || 0)
                + (b.totalCacheCreation || 0);
        }
        const settled = dailyLedger.getSettledEntries();
        for (const s of settled) {
            today.tokens += (s.totalInputTokens || 0)
                + (s.totalOutputTokens || 0)
                + (s.totalThinkingTokens || 0)
                + (s.totalCacheRead || 0)
                + (s.totalCacheCreation || 0);
        }
        const ledgerTotals = dailyLedger.getTodayTotals();
        today.costUsd = Math.max(todayCostFallbackUsd, ledgerTotals.totalCost || 0);
    } else {
        today.costUsd = todayCostFallbackUsd;
    }

    if (typeof dailyStore !== 'undefined' && dailyStore) {
        for (const rec of dailyStore.getAllRecords()) {
            let dayTokens = 0;
            let dayCost = 0;
            for (const c of rec.cycles) {
                dayTokens += computeCycleTokenTotals(c).totalTokens;
                dayCost += Number.isFinite(c.estimatedCost) ? (c.estimatedCost || 0) : 0;
            }
            if (rec.date === todayKey) {
                if (today.tokens === 0) { today.tokens = dayTokens; }
                if (today.costUsd === 0) { today.costUsd = dayCost; }
                continue;
            }
            total.tokens += dayTokens;
            total.costUsd += dayCost;
            if (rec.date >= weekCutoffKey) {
                week.tokens += dayTokens;
                week.costUsd += dayCost;
            }
            if (rec.date >= monthCutoffKey) {
                month.tokens += dayTokens;
                month.costUsd += dayCost;
            }
        }
    }

    week.tokens += today.tokens;
    week.costUsd += today.costUsd;
    month.tokens += today.tokens;
    month.costUsd += today.costUsd;
    total.tokens += today.tokens;
    total.costUsd += today.costUsd;

    return { today, week, month, total };
}

function syncStatusBarTelemetry(refresh = false, activeCascadeOverride?: string | null): void {
    if (typeof statusBar === 'undefined' || typeof gmTracker === 'undefined') { return; }
    const { statusBarShowQuotaValue } = resolveIdeEffectiveShowQuotaValue();
    statusBar.setCurrencyConfig({
        code: sharedAppSettings.displayCurrency,
        customRatePerUsd: sharedAppSettings.customFxRate,
        customFxCurrency: sharedAppSettings.customFxCurrency,
    });
    statusBar.setQuotaDisplayModes({
        quotaWindowMode: sharedAppSettings.quotaWindowMode,
        quotaDirectionMode: sharedAppSettings.quotaDirectionMode,
        speedMetricMode: sharedAppSettings.speedMetricMode,
        showQuotaValue: statusBarShowQuotaValue,
    });
    const summary = gmTracker.getUiSummary('readonly');
    const activeCascadeId = activeCascadeOverride === null
        ? undefined
        : (activeCascadeOverride ?? currentUsage?.cascadeId ?? trackedCascadeId ?? undefined);
    const customPricing = pricingStore?.getCustom();
    statusBar.setTelemetry(summary, activeCascadeId, customPricing);
    if (!isIdeAccountSwitchInProgress) {
        observeIdeQuotaCaps(Date.now(), { gmSummary: summary });
    }
    statusBar.setQuotaCapProjections(buildStatusBarQuotaCapProjections(getIdeQuotaCapSummary({ privacyMasked: true })));
    const costs = liveCosts(dailyLedger, summary, activeCascadeId, customPricing ?? {}, sharedAppSettings.orchestratorPricingMode);
    statusBar.setCostSnapshot({
        todayCostUsd: costs.todayCostUsd > 0 ? costs.todayCostUsd : null,
        todayHasUnpriced: costs.todayHasUnpriced,
        sessionCostUsd: costs.sessionCostUsd > 0 ? costs.sessionCostUsd : null,
        sessionHasUnpriced: costs.sessionHasUnpriced,
    });
    statusBar.setAntigravityPeriodUsage(computeAntigravityPeriodUsage(costs.todayCostUsd > 0 ? costs.todayCostUsd : 0));
    if (refresh) {
        statusBar.refreshFromConfig();
    }
}

/** Recompute and re-render status bar telemetry (e.g. after custom pricing edits). */
export function refreshStatusBarTelemetry(): void {
    syncStatusBarTelemetry(true);
}

/**
 * Push current account's total AI credits to the status bar.
 * Passes `null` when credits are unknown/unreported so the UI never fabricates `0`.
 */
function updateStatusBarCredits(userInfo: UserStatusInfo | null): void {
    statusBar.setCredits(aiCreditTotal(userInfo?.availableCredits || []));
}

/**
 * Extract the latest measured/estimated context window from raw `GetCascadeTrajectoryGeneratorMetadata`
 * records (matching Antigravity Panel's `latestWindow()` fallback across both `chatModel.usage`
 * and `chatModel.chatStartMetadata.contextWindowMetadata.estimatedTokensUsed`).
 */
export function extractLatestGeneratorWindow(metadata: readonly unknown[] | null | undefined): {
    usedTokens: number;
    maxContextTokens: number;
    model: string;
} | null {
    if (!Array.isArray(metadata) || metadata.length === 0) { return null; }
    const toNum = (v: unknown): number => {
        if (typeof v === 'number' && Number.isFinite(v) && v > 0) { return Math.round(v); }
        if (typeof v === 'string' && v.trim()) {
            const parsed = Number(v);
            if (Number.isFinite(parsed) && parsed > 0) { return Math.round(parsed); }
        }
        return 0;
    };
    for (let i = metadata.length - 1; i >= 0; i--) {
        const entry = metadata[i];
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) { continue; }
        const gm = entry as Record<string, unknown>;
        const cm = (gm.chatModel && typeof gm.chatModel === 'object' && !Array.isArray(gm.chatModel))
            ? gm.chatModel as Record<string, unknown>
            : null;
        if (!cm) { continue; }
        const csm = (cm.chatStartMetadata && typeof cm.chatStartMetadata === 'object' && !Array.isArray(cm.chatStartMetadata))
            ? cm.chatStartMetadata as Record<string, unknown>
            : null;
        const cwm = (csm?.contextWindowMetadata && typeof csm.contextWindowMetadata === 'object' && !Array.isArray(csm.contextWindowMetadata))
            ? csm.contextWindowMetadata as Record<string, unknown>
            : null;
        const plannerCfg = (gm.plannerConfig && typeof gm.plannerConfig === 'object' && !Array.isArray(gm.plannerConfig))
            ? gm.plannerConfig as Record<string, unknown>
            : null;
        const usageRec = (cm.usage && typeof cm.usage === 'object' && !Array.isArray(cm.usage))
            ? cm.usage as Record<string, unknown>
            : null;

        const estUsed = toNum(cwm?.estimatedTokensUsed);
        const promptUsed = toNum(usageRec?.inputTokens)
            + toNum(usageRec?.cacheReadTokens)
            + toNum(usageRec?.cacheCreationTokens);
        const outUsed = toNum(usageRec?.outputTokens)
            || (toNum(usageRec?.thinkingOutputTokens) + toNum(usageRec?.responseOutputTokens));
        const usedTokens = Math.max(estUsed, promptUsed + outUsed);
        const maxContextTokens = toNum(cwm?.maxContextTokens) || toNum(plannerCfg?.truncationThresholdTokens);
        if (usedTokens <= 0) { continue; }
        const model = (typeof cm.model === 'string' && cm.model.trim())
            || (typeof cm.responseModel === 'string' && cm.responseModel.trim())
            || (typeof usageRec?.model === 'string' && usageRec.model.trim())
            || '';
        return { usedTokens, maxContextTokens, model };
    }
    return null;
}

/**
 * Extract the latest GM contextTokensUsed for a given cascade from a GMSummary via the
 * shared rewind/compaction-safe `getLatestGMContextUsedForCascade` selector.
 */
function getLatestGMContextUsed(summary: GMSummary, cascadeId: string): number {
    const boundary = cascadeCompactionBoundaries.get(cascadeId);
    return getLatestGMContextUsedForCascade(
        summary,
        cascadeId,
        boundary ? { compactionBoundary: boundary } : undefined,
    );
}

/** Fill missing provider usage with the GM pre-request context estimate. */
export function applyGMContextToUsage(usage: ContextUsage, gmContextUsed: number): boolean {
    if (usage.postCompactionPending || usage.lastModelUsage || !Number.isSafeInteger(gmContextUsed)
        || gmContextUsed <= 0) { return false; }
    if (usage.cascadeId) {
        gmEnhancedCascadeIds.add(usage.cascadeId);
    }
    if (gmContextUsed === usage.contextUsed) { return false; }
    usage.contextUsed = gmContextUsed;
    // The source field is estimatedTokensUsed, not a measured provider token count.
    usage.isEstimated = true;
    usage.usagePercent = usage.contextLimit > 0
        ? (gmContextUsed / usage.contextLimit) * 100 : 0;
    return true;
}

// ─── Polling Logic ────────────────────────────────────────────────────────────

function applyFullUserStatusIfOk(
    fullStatus: FullUserStatusFetchResult,
    lsForAux: LSInfo,
    contextLabel: string,
): boolean {
    if (fullStatus.ok !== true) {
        const errMsg = fullStatus.error || `GetUserStatus returned ok=false (${contextLabel})`;
        userStatusStaleGuard.recordFailure(errMsg);
        if (typeof statusBar !== 'undefined') {
            statusBar.setStaleState(getCurrentStaleState());
        }
        log(`GetUserStatus failed (${contextLabel})`);
        return false;
    }
    const priorAccount = currentAccountEmail;
    if (applyLiveModelStatus(fullStatus)) {
        const catalog = JSON.stringify(fullStatus.configs.map(config => JSON.stringify([config.model, config.label])).sort());
        if (catalog !== loggedCatalog) {
            loggedCatalog = catalog;
            log(`Model catalog changed (${contextLabel}): ${fullStatus.configs.length} models`);
        }
    }
    if (hasUnverifiedIdeBackendConfigs && currentAccountEmail) {
        userStatusStaleGuard.recordFailure('Account not verified');
        statusBar.setStaleState(getCurrentStaleState());
        statusBar.refreshFromConfig();
        if (isMonitorPanelVisible()) { updateMonitorPanel(makePanelPayload()); }
        return false;
    }
    userStatusStaleGuard.recordSuccess(fullStatus);
    statusBar.setStaleState(getCurrentStaleState());
    if (fullStatus.userInfo) {
        cachedUserInfo = fullStatus.userInfo;
        updateStatusBarCredits(fullStatus.userInfo);
        statusBar.setPlanName(fullStatus.userInfo.planName, fullStatus.userInfo.userTierName);
        void durableGlobalState.update('cachedModelConfigs', cachedQuotaConfigs(cachedModelConfigs)).then(undefined, err => {
            log(`Failed to persist cached model configs: ${err instanceof Error ? err.name : 'Error'}`);
        });
        durableGlobalState.update('cachedPlanName', fullStatus.userInfo.planName);
        durableGlobalState.update('cachedTierName', fullStatus.userInfo.userTierName);
        const plan = JSON.stringify([fullStatus.userInfo.planName, fullStatus.userInfo.userTierName]);
        if (plan !== loggedPlan) { loggedPlan = plan; log(`User plan changed (${contextLabel})`); }
        updateAccountSnapshot(fullStatus.userInfo, fullStatus.configs);
    }
    if (priorAccount && currentAccountEmail !== priorAccount && isMonitorPanelVisible()) {
        updateMonitorPanel(makePanelPayload());
    }
    triggerLiveAuxiliaryMetadataRefresh(lsForAux, cachedModelConfigs, modelMetadataGeneration, abortController.signal);
    return true;
}

async function fetchFullStatusViaPollCache(
    pollCache: PollRpcCache,
    ls: LSInfo,
    signal?: AbortSignal,
): Promise<FullUserStatusFetchResult> {
    return pollCache.getOrFetch(
        {
            backendEpoch,
            authority: getLsAuthority(ls),
            method: 'GetUserStatus',
            cascadeId: '',
            range: 'all',
            branchRevision: `epoch:${backendEpoch}`,
        },
        (upstreamSignal) => fetchFullUserStatus(ls, upstreamSignal),
        signal,
        { shouldCache: (res) => res.ok === true },
    );
}

async function fetchAllTrajectoriesViaPollCache(
    pollCache: PollRpcCache,
    ls: LSInfo,
    signal?: AbortSignal,
): Promise<TrajectorySummary[] | null> {
    return pollCache.getOrFetch(
        {
            backendEpoch,
            authority: getLsAuthority(ls),
            method: 'GetAllCascadeTrajectories',
            cascadeId: '',
            range: 'all',
            branchRevision: `epoch:${backendEpoch}`,
        },
        (upstreamSignal) => pollCadence.claimTrajectoryRead(vscode.window.state?.focused !== false, performance.now())
            ? getAllTrajectories(ls, upstreamSignal) : Promise.resolve(null),
        signal,
    );
}

async function connectClaudeBridgeInteractive(): Promise<void> {
    const claudeHomeDir = sharedAppSettings.claudeHomeDir || undefined;
    let res = setupClaudeStatuslineBridge({ claudeHomeDir });
    if (!res.ok && res.conflict) {
        const replaceBtn = 'Replace & Save Backup';
        const choice = await vscode.window.showWarningMessage(
            '~/.claude/settings.json already has a custom statusLine command. Replace it with Anticlaudex bridge (original config will be backed up)?',
            replaceBtn,
            'Cancel',
        );
        if (choice !== replaceBtn) { return; }
        res = setupClaudeStatuslineBridge({ claudeHomeDir, force: true });
    }
    if (res.ok) {
        refreshExternalProviders(getWorkspaceUris(), true);
        if (isMonitorPanelVisible()) {
            updateMonitorPanel(makePanelPayload());
        }
        void vscode.window.showInformationMessage(res.messageEn);
    } else {
        void vscode.window.showErrorMessage(res.messageEn);
    }
}

async function promptLegacyStorageChoice(
    legacyInfo: ReturnType<typeof detectLegacyAntigravityState>,
): Promise<boolean> {
    if (typeof vscode.window?.showInformationMessage !== 'function') { return true; }
    const copyBtn = 'Copy History';
    const shareBtn = 'Share DB';
    const freshBtn = 'Fresh';
    const sizeMb = (legacyInfo.sizeBytes / (1024 * 1024)).toFixed(1);
    const choice = await vscode.window.showInformationMessage(
        `Anticlaudex: Found Antigravity Context Monitor DB (${sizeMb} MB). Copy to own folder, share DB safely, or start fresh?`,
        { modal: true },
        copyBtn,
        shareBtn,
        freshBtn,
    );
    if (!choice) {
        void vscode.window.showInformationMessage('Anticlaudex setup paused. Run any Anticlaudex command to choose storage.');
        return false;
    }
    if (choice === copyBtn) {
        const res = copyLegacyStateToAnticlaudex(legacyInfo.legacyDataDir, resolveAnticlaudexDataDir());
        if (!res.ok) {
            const retry = await vscode.window.showErrorMessage(
                `Copy failed: ${res.error || 'Unknown error'}. No new history started. Run any Anticlaudex command to retry.`,
                'Choose Again',
            );
            return retry === 'Choose Again' ? promptLegacyStorageChoice(legacyInfo) : false;
        }
        writeStoragePrefs({ mode: 'isolated', promptHandled: true });
        return true;
    }
    if (choice === shareBtn) {
        writeStoragePrefs({ mode: 'shared', promptHandled: true });
        return true;
    }
    writeStoragePrefs({ mode: 'isolated', promptHandled: true });
    return true;
}

function getCurrentProviderPrefsSnapshot() {
    return {
        enableClaudeCode: sharedAppSettings.enableClaudeCode !== false,
        enableCodex: sharedAppSettings.enableCodex !== false,
        claudeUsageApiEnabled: sharedAppSettings.claudeUsageApiEnabled === true,
        claudeHomeDir: sharedAppSettings.claudeHomeDir ?? '',
        codexHomeDir: sharedAppSettings.codexHomeDir ?? '',
        dashboardProviderFilter: sharedAppSettings.dashboardProviderFilter ?? 'all',
    };
}

async function openStorageModeWizard(): Promise<void> {
    if (typeof vscode.window?.showQuickPick !== 'function') { return; }
    if (activeStorageEnvOverride) {
        void vscode.window.showInformationMessage('Storage path is overridden by ANTIGRAVITY_CONTEXT_MONITOR_STATE_PATH.');
        return;
    }
    const legacy = detectLegacyAntigravityState();
    const ownDir = resolveAnticlaudexDataDir();
    type StorageAction = 'copy_isolated' | 'isolated_fresh' | 'shared';
    const items: Array<vscode.QuickPickItem & { actionId: StorageAction }> = [];
    if (legacy.exists && !hasIsolatedHistory(ownDir)) {
        items.push({
            actionId: 'copy_isolated',
            label: `$(copy) ${'Isolated Own Folder — Copy Existing Antigravity Context Monitor History'}`,
            description: activeStorageMode === 'isolated' ? `${ownDir} (Current)` : ownDir,
            detail: 'Copies state-v1.json & shards into Anticlaudex folder. Original extension remains untouched.',
        });
    }
    items.push({
        actionId: 'isolated_fresh',
        label: `$(folder) ${'Isolated Own Folder (Anticlaudex Only)'}`,
        description: activeStorageMode === 'isolated' ? `${ownDir} (Active)` : ownDir,
        detail: 'Stores Anticlaudex state-v1.json separately from Antigravity Context Monitor.',
    });
    if (legacy.exists) {
        items.push({
            actionId: 'shared',
            label: `$(database) ${'Work Alongside — Share Antigravity Context Monitor DB'}`,
            description: activeStorageMode === 'shared' ? `${legacy.legacyDataDir} (Active)` : legacy.legacyDataDir,
            detail: 'Reads/writes Antigravity history in shared DB; keeps Claude Code & Codex settings/telemetry strictly separate.',
        });
    }
    const picked = await vscode.window.showQuickPick(items, {
        title: 'Anticlaudex — Data Storage Mode',
        placeHolder: `Current: ${activeStorageMode === 'shared' ? legacy.legacyDataDir : ownDir}`,
    });
    if (!picked) { return; }

    if (picked.actionId === 'copy_isolated') {
        const res = copyLegacyStateToAnticlaudex(legacy.legacyDataDir, ownDir);
        if (!res.ok) {
            void vscode.window.showErrorMessage(`Copy failed: ${res.error || 'Unknown error'}`);
            return;
        }
        writeStoragePrefs({ mode: 'isolated', promptHandled: true, providerPrefs: getCurrentProviderPrefsSnapshot() });
        const reload = 'Reload Window';
        const btn = await vscode.window.showInformationMessage(
            `Copied ${(res.copiedBytes / (1024 * 1024)).toFixed(1)} MB to ${ownDir}. Reload window to activate.`,
            reload,
        );
        if (btn === reload) {
            void vscode.commands.executeCommand('workbench.action.reloadWindow');
        }
        return;
    }

    const nextMode: StateStorageMode = picked.actionId === 'shared' ? 'shared' : 'isolated';
    writeStoragePrefs({ mode: nextMode, promptHandled: true, providerPrefs: getCurrentProviderPrefsSnapshot() });
    if (nextMode !== activeStorageMode) {
        const reload = 'Reload Window';
        const btn = await vscode.window.showInformationMessage(
            `Storage mode switched to ${nextMode}. Reload window to switch database cleanly.`,
            reload,
        );
        if (btn === reload) {
            void vscode.commands.executeCommand('workbench.action.reloadWindow');
        }
    }
}

async function openProviderConfigWizard(): Promise<void> {
    if (typeof vscode.window?.showQuickPick !== 'function') { return; }
    const claudeEnabled = sharedAppSettings.enableClaudeCode !== false;
    const codexEnabled = sharedAppSettings.enableCodex !== false;
    const claudeHomeDir = sharedAppSettings.claudeHomeDir || '';
    const codexHomeDir = sharedAppSettings.codexHomeDir || '';
    const bridgeStatus = inspectClaudeBridgeStatus({ claudeHomeDir: claudeHomeDir || undefined });

    const compactWindowTokens = vscode.workspace.getConfiguration('anticlaudex').get<number>('providers.claudeCompactWindow', 0);
    const compactLabel = compactWindowTokens >= 50_000
        ? `${Math.round(compactWindowTokens / 1000)}k`
        : 'Auto (Claude settings)';
    type WizardActionId = 'connectBridge' | 'removeBridge' | 'setCompactWindow' | 'toggleClaude' | 'toggleCodex' | 'browseClaude' | 'browseCodex' | 'configureStorage' | 'openSettings';
    const items: Array<vscode.QuickPickItem & { actionId: WizardActionId }> = [
        bridgeStatus.state === 'connected'
            ? {
                actionId: 'removeBridge',
                label: `$(pass-filled) ${'Claude Code statusLine Bridge Connected — Disconnect?'}`,
                description: '~/.claude/settings.json',
                detail: 'Removes Anticlaudex bridge and restores any backed-up statusLine.',
            }
            : {
                actionId: 'connectBridge',
                label: `$(plug) ${'Connect Claude Code Live 5h/7d Bridge'}`,
                description: bridgeStatus.state === 'custom_existing' ? 'Replaces custom statusLine (with backup)' : '~/.claude/settings.json',
                detail: 'Required for live 5h & 7d Claude Code quota tracking without touching OAuth credentials.',
            },
        {
            actionId: 'setCompactWindow',
            label: `$(fold) ${'Claude Code Auto-Compact Limit'}: ${compactLabel}`,
            description: 'anticlaudex.providers.claudeCompactWindow',
            detail: 'Set compact window denominator (Auto, 256k, 512k, 1M) for Claude Code status bar.',
        },
        {
            actionId: 'toggleClaude',
            label: `${claudeEnabled ? '$(check)' : '$(circle-slash)'} ${'Claude Code Monitoring'}: ${claudeEnabled ? 'Enabled' : 'Disabled'}`,
            description: claudeHomeDir || '~/.claude',
        },
        {
            actionId: 'toggleCodex',
            label: `${codexEnabled ? '$(check)' : '$(circle-slash)'} ${'ChatGPT / Codex Monitoring'}: ${codexEnabled ? 'Enabled' : 'Disabled'}`,
            description: codexHomeDir || '~/.codex',
        },
        {
            actionId: 'browseClaude',
            label: `$(folder-opened) ${'Choose Custom ~/.claude Folder…'}`,
            description: claudeHomeDir || 'Default (~/.claude)',
        },
        {
            actionId: 'browseCodex',
            label: `$(folder-opened) ${'Choose Custom ~/.codex Folder…'}`,
            description: codexHomeDir || 'Default (~/.codex)',
        },
        {
            actionId: 'configureStorage',
            label: `$(database) ${'Data Storage Mode (Isolated / Copy / Share Legacy DB)…'}`,
            description: activeStorageMode === 'shared' ? 'Shared (Antigravity Context Monitor)' : `Isolated (${resolveAnticlaudexDataDir()})`,
        },
        {
            actionId: 'openSettings',
            label: `$(settings-gear) ${'Open Anticlaudex Dashboard Settings'}`,
        },
    ];

    const picked = await vscode.window.showQuickPick(items, {
        title: 'Anticlaudex — Claude Code & Codex Setup',
        placeHolder: 'Select an action to configure Claude Code or Codex telemetry',
    });
    if (!picked) { return; }

    switch (picked.actionId) {
        case 'connectBridge':
            await connectClaudeBridgeInteractive();
            break;
        case 'removeBridge': {
            const rem = removeClaudeStatuslineBridge({ claudeHomeDir: claudeHomeDir || undefined });
            refreshExternalProviders(getWorkspaceUris(), true);
            if (isMonitorPanelVisible()) { updateMonitorPanel(makePanelPayload()); }
            void vscode.window.showInformationMessage(rem.messageEn);
            break;
        }
        case 'setCompactWindow': {
            const presetPick = await vscode.window.showQuickPick([
                { label: 'Auto (Claude Code config / full model limit)', value: 0 },
                { label: '256k (256,000 tokens)', value: 256_000 },
                { label: '512k (512,000 tokens)', value: 512_000 },
                { label: '1M (1,000,000 tokens)', value: 1_000_000 },
            ], {
                title: 'Claude Code Auto-Compact Limit',
                placeHolder: 'Choose compact threshold for Claude Code status bar context counter',
            });
            if (presetPick) {
                await vscode.workspace.getConfiguration('anticlaudex').update(
                    'providers.claudeCompactWindow',
                    presetPick.value,
                    vscode.ConfigurationTarget.Global,
                );
                refreshExternalProviders(getWorkspaceUris(), true);
                if (isMonitorPanelVisible()) { updateMonitorPanel(makePanelPayload()); }
            }
            break;
        }
        case 'toggleClaude':
            await updateSharedAppSetting('enableClaudeCode', !claudeEnabled);
            if (isMonitorPanelVisible()) { updateMonitorPanel(makePanelPayload()); }
            break;
        case 'toggleCodex':
            await updateSharedAppSetting('enableCodex', !codexEnabled);
            if (isMonitorPanelVisible()) { updateMonitorPanel(makePanelPayload()); }
            break;
        case 'browseClaude':
        case 'browseCodex': {
            if (typeof vscode.window?.showOpenDialog === 'function') {
                const folders = await vscode.window.showOpenDialog({
                    canSelectFiles: false,
                    canSelectFolders: true,
                    canSelectMany: false,
                    openLabel: picked.actionId === 'browseCodex' ? 'Select .codex folder' : 'Select .claude folder',
                });
                const chosen = folders && folders[0]?.fsPath ? folders[0].fsPath : '';
                if (chosen) {
                    const key = picked.actionId === 'browseCodex' ? 'codexHomeDir' : 'claudeHomeDir';
                    await updateSharedAppSetting(key, chosen);
                    if (isMonitorPanelVisible()) { updateMonitorPanel(makePanelPayload()); }
                }
            }
            break;
        }
        case 'configureStorage':
            await openStorageModeWizard();
            break;
        case 'openSettings':
            showMonitorPanel(makePanelPayload({ context: extensionContext ?? undefined, initialTab: 'settings' }));
            break;
    }
}

function collectOpenEditorRelPaths(workspacePath: string): string[] {
    const out: string[] = [];
    const normWs = workspacePath ? workspacePath.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase() : '';
    try {
        for (const ed of vscode.window.visibleTextEditors ?? []) {
            const fsPath = ed.document?.uri?.fsPath;
            if (!fsPath || ed.document.uri.scheme !== 'file') { continue; }
            const norm = fsPath.replace(/\\/g, '/');
            if (normWs && norm.toLowerCase().startsWith(normWs + '/')) {
                out.push(norm.slice(normWs.length + 1));
            } else {
                out.push(norm);
            }
        }
    } catch {
        // ignore in headless tests
    }
    return [...new Set(out)].slice(0, 8);
}

async function tryExecuteFirstAvailableCommand(commandIds: readonly string[]): Promise<string | null> {
    try {
        const all = new Set(await vscode.commands.getCommands(true));
        for (const cmd of commandIds) {
            if (all.has(cmd)) {
                await vscode.commands.executeCommand(cmd);
                return cmd;
            }
        }
    } catch {
        // fallback below
    }
    return null;
}

function parseTransferProviderArg(arg: unknown): TransferProviderId | undefined {
    const val = Array.isArray(arg) ? arg[0] : arg;
    if (val === 'antigravity' || val === 'codex' || val === 'claude-code') {
        return val;
    }
    return undefined;
}

function buildTransferSourceForProvider(provider: TransferProviderId): TransferSourceContext {
    const wsPath = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? '';
    const openEditors = collectOpenEditorRelPaths(wsPath);
    const cfg = vscode.workspace.getConfiguration('anticlaudex');

    if (provider === 'claude-code') {
        const claudeHome = cfg.get<string>('providers.claudeHomeDir', sharedAppSettings.claudeHomeDir ?? '');
        const roots = resolveProviderBaseDirs('.claude', { overrideDir: claudeHome || undefined });
        const sess = lastExternalProviders?.claudeCode?.activeSession ?? null;
        const jsonlPath = sess ? findClaudeSessionJsonlPath(roots, sess.sessionId) : null;
        return extractClaudeTransferContext({ session: sess, jsonlPath, openEditorFiles: openEditors });
    }
    if (provider === 'codex') {
        const codexHome = cfg.get<string>('providers.codexHomeDir', sharedAppSettings.codexHomeDir ?? '');
        const roots = resolveProviderBaseDirs('.codex', { overrideDir: codexHome || undefined });
        const sess = lastExternalProviders?.codex?.activeSession ?? null;
        const jsonlPath = sess ? findCodexSessionJsonlPath(roots, sess.sessionId) : null;
        return extractCodexTransferContext({ session: sess, jsonlPath, openEditorFiles: openEditors });
    }
    return extractAntigravityTransferContext({
        usage: currentUsage,
        breakdown: lastContextBreakdown,
        workspacePath: wsPath,
        openEditorFiles: openEditors,
        antigravityRoots: [path.join(os.homedir(), '.gemini', 'antigravity')],
    });
}

async function handleCompactCurrentContext(explicitProvider?: TransferProviderId): Promise<void> {
    let targetProvider: TransferProviderId | 'handoff' | undefined = explicitProvider;
    const focusedExt = getFocusedExternalProviderTab();
    const defaultTarget: TransferProviderId = explicitProvider ?? focusedExt ?? 'antigravity';

    if (!targetProvider) {
        const order: TransferProviderId[] = [
            defaultTarget,
            ...(['antigravity', 'codex', 'claude-code'] as const).filter(p => p !== defaultTarget),
        ];

        const fmtUsageHint = (p: TransferProviderId): string => {
            if (p === 'antigravity' && currentUsage && currentUsage.contextUsed > 0 && currentUsage.contextLimit > 0) {
                return `${Math.round(currentUsage.contextUsed / 1000)}k / ${Math.round(currentUsage.contextLimit / 1000)}k`;
            }
            if (p === 'codex' && lastExternalProviders?.codex?.activeSession) {
                const s = lastExternalProviders.codex.activeSession;
                return `${Math.round(s.usedTokens / 1000)}k / ${Math.round(s.limitTokens / 1000)}k`;
            }
            if (p === 'claude-code' && lastExternalProviders?.claudeCode?.activeSession) {
                const s = lastExternalProviders.claudeCode.activeSession;
                return `${Math.round(s.usedTokens / 1000)}k / ${Math.round(s.limitTokens / 1000)}k`;
            }
            return '';
        };

        const items: Array<vscode.QuickPickItem & { target: TransferProviderId | 'handoff' }> = [
            ...order.map(p => ({
                target: p as TransferProviderId,
                label: `$(fold) ${`Compact ${providerDisplayName(p)}`}`,
                description: fmtUsageHint(p),
                detail: p === 'antigravity'
                    ? 'Copies /compact to clipboard — paste (Ctrl+V → Enter) in Antigravity chat.'
                    : (p === 'claude-code'
                        ? 'Copies /compact and focuses Claude Code input — press Ctrl+V → Enter.'
                        : 'Copies /compact and opens Codex — press Ctrl+V → Enter.'),
            })),
            {
                target: 'handoff',
                label: `$(copy) ${'Copy Continuation Handoff Brief (Zero-Loss Fresh Chat)'}`,
                detail: 'Copies recent prompts, progress, and touched files from the active AI so you can start a fresh session.',
            },
        ];

        const picked = await vscode.window.showQuickPick(items, {
            title: 'Anticlaudex · Compact Current Context',
            placeHolder: 'Select which AI conversation to compact',
        });
        if (!picked) { return; }
        targetProvider = picked.target;
    }

    if (targetProvider === 'handoff') {
        const source = buildTransferSourceForProvider(defaultTarget);
        const brief = buildCrossAiTransferPrompt({ source, targetProvider: defaultTarget });
        await vscode.env.clipboard.writeText(brief);
        const btn = await vscode.window.showInformationMessage(
            'Continuation handoff brief copied to clipboard.',
            'Preview Brief',
        );
        if (btn) {
            const doc = await vscode.workspace.openTextDocument({ content: brief, language: 'markdown' });
            await vscode.window.showTextDocument(doc, { preview: true });
        }
        return;
    }

    await vscode.env.clipboard.writeText('/compact');
    if (targetProvider === 'claude-code') {
        await tryExecuteFirstAvailableCommand(['claude-vscode.focus', 'claude-vscode.editor.openLast', 'claude-vscode.editor.open']);
    } else if (targetProvider === 'codex') {
        await tryExecuteFirstAvailableCommand(['chatgpt.openSidebar', 'chatgpt.newCodexPanel']);
    }

    const transferBtn = 'Transfer to Another AI';
    const handoffBtn = 'Copy Handoff Brief';
    const action = await vscode.window.showInformationMessage(
        `Copied "/compact" for ${providerDisplayName(targetProvider)} — press Ctrl+V → Enter in chat.`,
        handoffBtn,
        transferBtn,
    );
    if (action === handoffBtn) {
        const source = buildTransferSourceForProvider(targetProvider);
        const brief = buildCrossAiTransferPrompt({ source, targetProvider });
        await vscode.env.clipboard.writeText(brief);
        const doc = await vscode.workspace.openTextDocument({ content: brief, language: 'markdown' });
        await vscode.window.showTextDocument(doc, { preview: true });
    } else if (action === transferBtn) {
        await handleTransferContext(targetProvider);
    }
}

async function handleTransferContext(explicitSource?: TransferProviderId): Promise<void> {
    let sourceProvider: TransferProviderId | undefined = explicitSource;

    if (!sourceProvider) {
        const focusedExt = getFocusedExternalProviderTab();
        const defaultSource: TransferProviderId = focusedExt ?? 'antigravity';
        const order: TransferProviderId[] = [
            defaultSource,
            ...(['antigravity', 'codex', 'claude-code'] as const).filter(p => p !== defaultSource),
        ];

        const describeSource = (p: TransferProviderId): string => {
            if (p === 'antigravity') {
                return currentUsage?.title
                    ? `${currentUsage.title}${currentUsage.contextUsed > 0 ? ` (${Math.round(currentUsage.contextUsed / 1000)}k)` : ''}`
                    : 'Active Antigravity conversation';
            }
            if (p === 'codex') {
                const s = lastExternalProviders?.codex?.activeSession;
                return s ? `${s.title} (${Math.round(s.usedTokens / 1000)}k)` : 'Latest Codex session';
            }
            const s = lastExternalProviders?.claudeCode?.activeSession;
            return s ? `${s.title} (${Math.round(s.usedTokens / 1000)}k)` : 'Latest Claude Code session';
        };

        const sourcePick = await vscode.window.showQuickPick(
            order.map(p => ({
                provider: p,
                label: `$(export) ${`From ${providerDisplayName(p)}`}`,
                description: describeSource(p),
            })),
            {
                title: 'Transfer Chat Context (Step 1/2: Source AI)',
                placeHolder: 'Select which AI conversation to transfer from',
            },
        );
        if (!sourcePick) { return; }
        sourceProvider = sourcePick.provider;
    }

    const targets = (['antigravity', 'codex', 'claude-code'] as const).filter(p => p !== sourceProvider);
    const targetPick = await vscode.window.showQuickPick(
        targets.map(p => ({
            provider: p,
            label: `$(arrow-right) ${`To ${providerDisplayName(p)}`}`,
            detail: p === 'codex'
                ? 'Copies transfer brief to clipboard and opens a new Codex Agent panel.'
                : (p === 'claude-code'
                    ? 'Copies transfer brief to clipboard and opens a new Claude Code session.'
                    : 'Copies transfer brief to clipboard ready to paste into a new Antigravity chat.'),
        })),
        {
            title: explicitSource
                ? `Transfer from ${providerDisplayName(sourceProvider)}`
                : 'Transfer Chat Context (Step 2/2: Target AI)',
            placeHolder: `Transfer from ${providerDisplayName(sourceProvider)} to…`,
        },
    );
    if (!targetPick) { return; }

    const sourceCtx = buildTransferSourceForProvider(sourceProvider);
    const brief = buildCrossAiTransferPrompt({
        source: sourceCtx,
        targetProvider: targetPick.provider,
    });
    await vscode.env.clipboard.writeText(brief);

    if (targetPick.provider === 'claude-code') {
        await tryExecuteFirstAvailableCommand(['claude-vscode.newConversation', 'claude-vscode.editor.open']);
        await tryExecuteFirstAvailableCommand(['claude-vscode.focus']);
    } else if (targetPick.provider === 'codex') {
        await tryExecuteFirstAvailableCommand(['chatgpt.newCodexPanel', 'chatgpt.newChat', 'chatgpt.openSidebar']);
    }

    const extractedParts: string[] = [];
    if (sourceCtx.checkpointSummary) { extractedParts.push('summary'); }
    if (sourceCtx.recentUserPrompts.length > 0) { extractedParts.push(`${sourceCtx.recentUserPrompts.length} prompts`); }
    if (sourceCtx.latestAssistantSummaries.length > 0) { extractedParts.push(`${sourceCtx.latestAssistantSummaries.length} replies`); }
    if (sourceCtx.touchedFiles.length > 0) { extractedParts.push(`${sourceCtx.touchedFiles.length} files`); }
    const detailSuffix = extractedParts.length > 0 ? ` (${extractedParts.join(', ')})` : '';

    const previewBtn = await vscode.window.showInformationMessage(
        `Context brief copied (${providerDisplayName(sourceProvider)} → ${providerDisplayName(targetPick.provider)})${detailSuffix}. Press Ctrl+V in target chat to continue.`,
        'Preview Brief',
    );
    if (previewBtn) {
        const doc = await vscode.workspace.openTextDocument({ content: brief, language: 'markdown' });
        await vscode.window.showTextDocument(doc, { preview: true });
    }
}

function getFocusedExternalProviderTab(): 'claude-code' | 'codex' | null {
    try {
        const tg = (vscode.window as unknown as {
            tabGroups?: {
                activeTabGroup?: {
                    activeTab?: { label?: string; input?: { viewType?: string } };
                };
            };
        }).tabGroups;
        const activeTab = tg?.activeTabGroup?.activeTab;
        if (!activeTab) { return null; }
        const viewType = typeof activeTab.input?.viewType === 'string' ? activeTab.input.viewType : undefined;
        return classifyTabAsExternalProvider(activeTab.label, viewType);
    } catch {
        return null;
    }
}

function computeAntigravityPoolContexts(
    active: ContextUsage | null,
    allUsages: readonly ContextUsage[],
    activeObs: PublishedMonitorObservation | null,
    previous: AntigravityPoolContexts | null = lastAntigravityPoolContexts,
    knownTrajectoryIds?: ReadonlySet<string>,
): AntigravityPoolContexts {
    const toDisplay = (u: ContextUsage, useObs: boolean): PoolContextDisplay | null => {
        const resolvedModel = u.lastModelUsage?.model || u.model;
        const activePool = u.model ? getQuotaPoolKey(resolveModelId(u.model) || u.model) : undefined;
        const resolvedPool = resolvedModel ? getQuotaPoolKey(resolveModelId(resolvedModel) || resolvedModel) : undefined;
        const displayModelName = u.lastModelUsage?.model && activePool && resolvedPool && activePool !== resolvedPool
            ? normalizeModelDisplayName(resolvedModel)
            : (u.modelDisplayName || normalizeModelDisplayName(u.model));
        const parsedUpdatedMs = u.lastModifiedTime ? Date.parse(u.lastModifiedTime) : NaN;
        const lastUpdatedMs = Number.isFinite(parsedUpdatedMs) && parsedUpdatedMs > 0 ? parsedUpdatedMs : undefined;
        if (useObs && activeObs && !activeObs.isIncomplete && activeObs.usedTokens !== null && activeObs.primaryLimit !== null && activeObs.primaryLimit > 0) {
            return {
                usedTokens: activeObs.usedTokens,
                limitTokens: activeObs.primaryLimit,
                usagePercent: activeObs.primaryPctRaw ?? activeObs.primaryPct ?? (activeObs.usedTokens / activeObs.primaryLimit) * 100,
                isOverflow: activeObs.isOverflow,
                hasGaps: false,
                modelDisplayName: displayModelName,
                title: u.title,
                cascadeId: u.cascadeId,
                lastUpdatedMs,
                cacheTtlSeconds: DEFAULT_ANTIGRAVITY_STALE_SECONDS,
            };
        }
        let limit = u.contextLimit;
        if (resolvedModel) {
            const limits = resolveModelContextLimits(resolvedModel);
            const known = sharedAppSettings.contextPctBasis === 'native'
                ? (limits.nativeLimit ?? limits.compactionLimit ?? getContextLimit(resolvedModel))
                : (limits.compactionLimit ?? getContextLimit(resolvedModel));
            if (known > 0 && (limit <= 0 || (limit === DEFAULT_CONTEXT_LIMIT && known > DEFAULT_CONTEXT_LIMIT))) {
                limit = known;
            }
        }
        if (u.contextUsed <= 0 || limit <= 0) { return null; }
        return {
            usedTokens: u.contextUsed,
            limitTokens: limit,
            usagePercent: (u.contextUsed / limit) * 100,
            isOverflow: (u.contextUsed / limit) * 100 >= 100,
            hasGaps: Boolean(u.hasGaps && !gmEnhancedCascadeIds.has(u.cascadeId) && !u.lastModelUsage),
            modelDisplayName: u.lastModelUsage?.model && activePool && resolvedPool && activePool !== resolvedPool
                ? normalizeModelDisplayName(resolvedModel)
                : (u.modelDisplayName || normalizeModelDisplayName(resolvedModel)),
            title: u.title,
            cascadeId: u.cascadeId,
            lastUpdatedMs,
            cacheTtlSeconds: DEFAULT_ANTIGRAVITY_STALE_SECONDS,
        };
    };

    let gemini: PoolContextDisplay | null = null;
    let claude: PoolContextDisplay | null = null;

    const consider = (u: ContextUsage | null | undefined, isPrimary: boolean) => {
        if (!u || !u.cascadeId) { return; }
        if (!isPrimary && (knownSubagentCascadeIds.has(u.cascadeId) || swarmRegistry.isKnownWorkerOrSubagent(u.cascadeId))) {
            return;
        }
        const rawModel = u.lastModelUsage?.model || u.model;
        if (!rawModel) { return; }
        const pool = getQuotaPoolKey(resolveModelId(rawModel) || rawModel);
        const disp = toDisplay(u, isPrimary);
        if (!disp) { return; }
        if (pool === 'premium') {
            if (!claude) { claude = disp; }
        } else {
            if (!gemini) { gemini = disp; }
        }
    };

    consider(active, true);
    const sortedOthers = [...allUsages]
        .filter(u => !active || u.cascadeId !== active.cascadeId)
        .sort((a, b) => Date.parse(b.lastModifiedTime || '') - Date.parse(a.lastModifiedTime || ''));
    for (const u of sortedOthers) {
        consider(u, false);
        if (gemini && claude) { break; }
    }

    // Preserve the last known valid pool context across transient incomplete/gap polls
    // so Gemini or Claude context never blinks out and back in between RPC refreshes.
    const canRetain = (prevCtx: PoolContextDisplay | null | undefined): boolean => {
        if (!prevCtx || prevCtx.usedTokens <= 0 || prevCtx.limitTokens <= 0) { return false; }
        if (!knownTrajectoryIds || knownTrajectoryIds.size === 0) { return true; }
        return !prevCtx.cascadeId || knownTrajectoryIds.has(prevCtx.cascadeId);
    };
    if (!gemini && canRetain(previous?.gemini)) {
        gemini = previous!.gemini!;
    }
    if (!claude && canRetain(previous?.claude)) {
        claude = previous!.claude!;
    }
    return { gemini, claude };
}

function syncAgentActivityToStatusBar(
    trajectoriesForPool?: TrajectorySummary[],
    usageById?: ReadonlyMap<string, ContextUsage>,
): void {
    const windowFocused = vscode.window.state?.focused !== false;
    const nowMs = Date.now();
    if (trajectoriesForPool) {
        agentActivityTracker.updateAntigravity({
            trajectories: trajectoriesForPool.map(t => {
                const rawModel = usageById?.get(t.cascadeId)?.model
                    || t.requestedModel
                    || t.generatorModel
                    || monitorStore?.getSnapshot(t.cascadeId)?.model
                    || lastKnownModel;
                const pool = rawModel && getQuotaPoolKey(resolveModelId(rawModel) || rawModel) === 'premium'
                    ? 'premium'
                    : 'gemini';
                const isSubagent = knownSubagentCascadeIds.has(t.cascadeId) || swarmRegistry.isKnownWorkerOrSubagent(t.cascadeId);
                // Guard against stale/zombie RUNNING trajectories reported by LS long after activity ended
                const lastModMs = t.lastModifiedTime ? Date.parse(t.lastModifiedTime) : NaN;
                const isFresh = !Number.isFinite(lastModMs) || (nowMs - lastModMs) <= 2 * 60_000;
                return {
                    cascadeId: t.cascadeId,
                    isRunning: t.status === CascadeStatus.RUNNING && t.killed !== true && !isSubagent && isFresh,
                    stepCount: t.stepCount,
                    pool,
                    isSubagent,
                };
            }),
            activeViewedCascadeId: trackedCascadeId,
            windowFocused,
        });
    }
    if (lastExternalProviders) {
        const focusedExt = getFocusedExternalProviderTab();
        agentActivityTracker.updateExternal({
            snapshot: {
                provider: 'claude-code',
                isRunning: Boolean(lastExternalProviders.claudeCode.isRunning),
                lastCompletedAtMs: lastExternalProviders.claudeCode.lastCompletedAtMs ?? null,
            },
            isTabFocused: focusedExt === 'claude-code',
            windowFocused,
        });
        agentActivityTracker.updateExternal({
            snapshot: {
                provider: 'codex',
                isRunning: Boolean(lastExternalProviders.codex.isRunning),
                lastCompletedAtMs: lastExternalProviders.codex.lastCompletedAtMs ?? null,
            },
            isTabFocused: focusedExt === 'codex',
            windowFocused,
        });
    }
    if (typeof statusBar !== 'undefined') {
        statusBar.setAgentActivityState(agentActivityTracker.getState());
    }
}

function refreshExternalProviders(workspaceUris: readonly string[], force = false): MultiProviderSnapshot | null {
    const finishProviders = startPhase('providers');
    try {
    if (typeof vscode.workspace?.getConfiguration !== 'function') { return null; }
    const cfg = vscode.workspace.getConfiguration('anticlaudex');
    const enableClaudeCode = cfg.get<boolean>('providers.enableClaudeCode', sharedAppSettings.enableClaudeCode !== false);
    const enableCodex = cfg.get<boolean>('providers.enableCodex', sharedAppSettings.enableCodex !== false);
    const claudeUsageApiEnabled = cfg.get<boolean>('providers.claudeUsageApi', sharedAppSettings.claudeUsageApiEnabled === true) === true;
    const claudeHomeDir = cfg.get<string>('providers.claudeHomeDir', sharedAppSettings.claudeHomeDir ?? '');
    const codexHomeDir = cfg.get<string>('providers.codexHomeDir', sharedAppSettings.codexHomeDir ?? '');
    let claudeCompactWindowTokens = cfg.get<number>('providers.claudeCompactWindow', 0);
    if (!claudeCompactWindowTokens || claudeCompactWindowTokens < 50_000) {
        const claudeExtEnv = vscode.workspace.getConfiguration('claudeCode').get<unknown>('environmentVariables');
        let envRaw: unknown;
        if (Array.isArray(claudeExtEnv)) {
            for (const entry of claudeExtEnv) {
                const rec = entry as { name?: unknown; value?: unknown } | null;
                if (rec && (rec.name === 'CLAUDE_CODE_AUTO_COMPACT_WINDOW' || rec.name === 'CLAUDE_CODE_HOST_AUTO_COMPACT_WINDOW')) {
                    envRaw = rec.value;
                    break;
                }
            }
        } else if (claudeExtEnv && typeof claudeExtEnv === 'object') {
            const rec = claudeExtEnv as Record<string, unknown>;
            envRaw = rec.CLAUDE_CODE_AUTO_COMPACT_WINDOW ?? rec.CLAUDE_CODE_HOST_AUTO_COMPACT_WINDOW;
        }
        if (typeof envRaw === 'string' && envRaw.trim()) {
            const s = envRaw.trim().toLowerCase();
            const km = s.match(/^(\d+(?:\.\d+)?)\s*k$/);
            const mm = s.match(/^(\d+(?:\.\d+)?)\s*m$/);
            const parsed = km ? Math.round(parseFloat(km[1]) * 1000)
                : mm ? Math.round(parseFloat(mm[1]) * 1_000_000)
                    : Number(s);
            if (Number.isFinite(parsed) && parsed >= 50_000) {
                claudeCompactWindowTokens = Math.round(parsed);
            }
        }
    }
    // Under Vitest unit tests, skip scanning the developer's real ~/.claude & ~/.codex unless explicitly overridden
    if (process.env.VITEST && !claudeHomeDir && !codexHomeDir) {
        return null;
    }
    const scanWorker = __filename;
    const providerConfig = {
        enableClaudeCode,
        enableCodex,
        claudeUsageApiEnabled,
        claudeHomeDir: claudeHomeDir || undefined,
        codexHomeDir: codexHomeDir || undefined,
        workspaceUris,
        customPricing: pricingStore?.getCustom() ?? {},
        claudePluginInstalled: Boolean(vscode.extensions?.getExtension?.('anthropic.claude-code')),
        codexPluginInstalled: Boolean(vscode.extensions?.getExtension?.('openai.chatgpt')),
        claudeCompactWindowTokens: claudeCompactWindowTokens > 0 ? claudeCompactWindowTokens : undefined,
        contextPctBasis: sharedAppSettings.contextPctBasis,
    };
    const snap = process.env.VITEST ? providerAggregator.scan(providerConfig, force)
        : providerAggregator.scanBackground(providerConfig, force, scanWorker, fresh => {
            if (disposed) return;
            lastExternalProviders = fresh;
            checkExternalProviderQuotaResets(fresh);
            if (typeof statusBar !== 'undefined') {
                statusBar.setExternalProviderSnapshots(fresh);
                syncAgentActivityToStatusBar();
            }
            if (isMonitorPanelVisible()) updateMonitorPanel(makePanelPayload());
        }, provider => log('Scan failed for ' + provider));
    lastExternalProviders = snap;
    if (!process.env.VITEST && workspaceUris.length > 0) {
        const wsFolder = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
        if (wsFolder) {
            const plansCfg = resolvePlansConfig(sharedAppSettings, cfg);
            lastRoadmapPlans = scanRoadmapPlans(wsFolder, {
                plansDir: plansCfg.plansDir,
                defaults: plansCfg.defaults,
            });
            const probeFlight = planCliProbeScheduler.maybeProbe({
                plansDirExists: lastRoadmapPlans.exists,
                cliRunnerEnabled: plansCfg.cliRunnerEnabled,
                sectionVisible: isMonitorPanelVisible(),
                overridePaths: sharedAppSettings.planCliPaths,
                nowMs: Date.now(),
            });
            if (probeFlight) {
                void probeFlight.then((res) => {
                    lastPlanCliStatuses = res;
                    if (!disposed && isMonitorPanelVisible()) {
                        updateMonitorPanel(makePanelPayload());
                    }
                }).catch(() => {});
            }
        }
    }
    checkExternalProviderQuotaResets(snap);
    const cacheSizes = process.env.VITEST
        ? null
        : cacheSizeScanner.scanBackground({
            claudeHomeDir: claudeHomeDir || undefined,
            codexHomeDir: codexHomeDir || undefined,
            force,
        }, scanWorker, sizes => {
            if (disposed) return;
            lastProviderCacheSizes = sizes;
            if (typeof statusBar !== 'undefined') statusBar.setProviderCacheSizes(sizes);
        });
    lastProviderCacheSizes = cacheSizes;
    if (typeof statusBar !== 'undefined') {
        if (cacheSizes) { statusBar.setProviderCacheSizes(cacheSizes); }
        statusBar.setExternalProviderSnapshots(snap);
        syncAgentActivityToStatusBar();
    }
    return snap;
    } finally {
        finishProviders();
    }
}

function pollContextUsage(isManualRefresh = false): Promise<void> {
    const endPoll = startAsyncSpan(isManualRefresh ? 'manual' : 'poll', nextOpId());
    return withTrajectoryPollBudget(DEFAULT_SWARM_POLL_BUDGET, () => runContextPoll(isManualRefresh))
        .finally(endPoll);
}

function switchIdeWorkspace(uris: readonly string[]): void {
    abortController.abort();
    abortController = new AbortController();
    forgetPollBackend(cachedLsInfo);
    cachedLsInfo = null;
    invalidateLiveModelMetadata();
    swarmRegistryScopeKey = '';
    ensureSwarmRegistryForWorkspaces(uris);
    swarmPollScheduler = new SwarmPollScheduler();
    durableFileWorkspaceState = monitorStore.bindWorkspace(durableState, uris, getWorkspaceNormOptions());
    const restored = monitorStore.restore();
    currentUsage = restored.currentUsage;
    allTrajectoryUsages = restored.allUsages;
    lastKnownModel = durableFileWorkspaceState.get('lastKnownModel', '');
    pinnedConversationId = durableFileWorkspaceState.get<string | null>('pinnedConversationId', null);
    lastPolledWorkspaceUri = buildWorkspaceSignature(uris);
    lastTrajectories = [];
    trackedCascadeId = lockedMainCascadeId = null;
    trackedCascadeSinceMs = undefined;
    windowSelectionState = createWindowSelectionState({ windowId, backendEpoch, lockToMainAgent });
    resetConversationReadings();
    statusBar.showInitializing();
    if (isMonitorPanelVisible()) { updateMonitorPanel(makePanelPayload()); }
}

function resetConversationReadings(): void {
    firstPollDone = false;
    lastActiveUsageReadAt = 0;
    previousStepCounts.clear();
    previousTrajectoryIds.clear();
    previousContextObservations.clear();
    previousBreakdownUsedTokens.clear();
    gmEnhancedCascadeIds.clear();
    compressionPersistCounters.clear();
    knownSubagentCascadeIds.clear();
    trajectoriesStaleGuard.reset();
    activeRecoveryBrief = null;
    latestSpeedMetric = null;
    latestPromptCacheTtl = null;
    lastRecordedCacheTtlCallKey = '';
    promptCacheTtlTracker.reset();
}

async function runContextPoll(isManualRefresh: boolean): Promise<void> {
    if (activePoll) {
        if (isManualRefresh) {
            repollNeeded = true;
            repollForceManual = true;
            if (typeof statusBar !== 'undefined') {
                statusBar.showInitializing();
            }
        }
        return;
    }
    const workspaceUris = getWorkspaceUris();
    if (lastPolledWorkspaceUri !== buildWorkspaceSignature(workspaceUris)) { switchIdeWorkspace(workspaceUris); }
    if (!pollCadence.claimTrajectory(vscode.window.state?.focused !== false, performance.now())) { return; }
    const owner = Symbol();
    activePoll = owner;
    repollNeeded = false;
    repollForceManual = false;
    const pollCache = new PollRpcCache();
    const scope = monitorStore.scope;
    const signal = abortController.signal;
    let pollEpoch = backendEpoch;
    const boundWorkspace = durableFileWorkspaceState;
    let selectedRevision: number | undefined;
    const stale = () => disposed || signal.aborted || !monitorStore.isCurrent(scope) || backendEpoch !== pollEpoch
        || (selectedRevision !== undefined && windowSelectionState.selectionRevision !== selectedRevision);
    const invalidateBackend = () => { invalidateLiveModelMetadata(); pollEpoch = backendEpoch; };
    const refreshStatus = async (ls: LSInfo, label: string) => {
        // A restarted backend may rotate credentials without changing its port or PID.
        const identity = pollDigest(JSON.stringify([getLsAuthority(ls), ls.csrfToken]));
        if (!pollCadence.claimStatus(identity, vscode.window.state?.focused !== false, performance.now())) { return; }
        try {
            const fullStatus = await fetchFullStatusViaPollCache(pollCache, ls, signal);
            if (stale()) { return; }
            applyFullUserStatusIfOk(fullStatus, ls, label);
            pollEpoch = backendEpoch;
        } catch (error) {
            if (stale()) { return; }
            userStatusStaleGuard.recordFailure(error);
            statusBar.setStaleState(getCurrentStaleState());
        }
    };
    let lsInfo = cachedLsInfo;
    const fetchMemberMetadata = (ls: LSInfo, id: string) => pollCache.getOrFetch(
        { backendEpoch, authority: getLsAuthority(ls), method: 'GetCascadeTrajectoryGeneratorMetadata', cascadeId: id, range: 'all', branchRevision: 'manifest-member' },
        signal => fetchTrajectoryGeneratorMetadataResult(ls, id, signal),
        signal, { shouldCache: result => result.ok },
    );
    try {
        if (startupArchivalPromise) {
            // Never stall backend discovery behind a slow/lock-contended startup archival flush.
            let startupRaceTimer: ReturnType<typeof setTimeout> | undefined;
            await Promise.race([
                startupArchivalPromise,
                new Promise<void>((resolve) => {
                    startupRaceTimer = setTimeout(resolve, 400);
                    if (typeof startupRaceTimer.unref === 'function') { startupRaceTimer.unref(); }
                }),
            ]);
            if (startupRaceTimer) { clearTimeout(startupRaceTimer); }
            if (stale()) { return; }
        }
        if (accountIdentitiesHydrationPromise) {
            await accountIdentitiesHydrationPromise;
            if (stale()) { return; }
        }

        // 1. Determine multi-root workspace URIs for this window
        const workspaceUri = workspaceUris[0];
        const normOpts = getWorkspaceNormOptions();

        // Hot-reload shared DurableState changes written externally (e.g. by App Sidecar)
        syncFromDurableStateIfChanged(false);

        // Scan Claude Code (~/.claude) & Codex (~/.codex) independently of Antigravity LS
        refreshExternalProviders(workspaceUris, isManualRefresh);

        // Midnight archival runs alongside startup without blocking initial LS connection
        // when a previous archival attempt is still running (e.g. waiting on a stale lock).
        if (!startupArchivalPromise && !archivalInFlight) {
            archivalInFlight = withoutTrajectoryPollBudget(() => performDailyArchival(false, lsInfo))
                .finally(() => { archivalInFlight = undefined; });
            if (process.env.VITEST || firstPollDone) {
                await archivalInFlight;
                if (stale()) { return; }
            }
        }

        // 2. Discover LS (with caching + fast hint-change reconnect + periodic revalidation)
        if (lsInfo) {
            const activeHint = getActiveBackendHint();
            // Registering a backend clears its authentication breaker. Only
            // rediscovery may resume a backend paused after an auth failure.
            if (backendPollBreaker(lsInfo).needsRediscovery || !doesConnectionMatchActiveHint(lsInfo, activeHint)) {
                log('Active IDE backend expired or changed — forcing LS re-discovery');
                forgetPollBackend(lsInfo);
                cachedLsInfo = null;
                lsInfo = null;
                invalidateBackend();
                lsRevalidationCounter = 0;
                consecutiveIdlePolls = 0;
                stalenessConfirmedIdle = false;
            } else {
                registerIdePollBackend(lsInfo, signal);
            }
        }
        if (!lsInfo) {
            log('Discovering language server...');
            if (isManualRefresh || statusBar.monitorStatus.state !== 'disconnected') {
                statusBar.showInitializing();
            }
            lsInfo = await discoverLanguageServer(workspaceUri, signal, log);
            if (stale()) {
                log('Discarding stale LS discovery result after workspace/backend invalidation');
                return;
            }
            cachedLsInfo = lsInfo;
            lsRevalidationCounter = 0;
            consecutiveIdlePolls = 0;

            if (!lsInfo) {
                handleLsFailure('LS not found', true);
                return;
            }
            registerIdePollBackend(lsInfo, signal);
            resetBackoff();
            log(`LS found: pid=${lsInfo.pid} port=${lsInfo.port}, tls=${lsInfo.useTls}${lsInfo.hostname ? `, host=${lsInfo.hostname}` : ''}`);

            // Dynamically update model display names from GetUserStatus (verify fullStatus.ok === true)
            await refreshStatus(lsInfo, 'initial');
        } else {
            // ─── Periodic LS Connection Revalidation ─────────────────────────
            lsRevalidationCounter++;
            if (lsRevalidationCounter >= LS_REVALIDATION_INTERVAL) {
                lsRevalidationCounter = 0;
                try {
                    const freshLs = await discoverLanguageServer(workspaceUri, signal, log);
                    if (stale()) { return; }
                    if (freshLs && !isSameBackendConnection(freshLs, lsInfo)) {
                        log(`⚠ LS connection changed: pid=${lsInfo.pid}→${freshLs.pid} port=${lsInfo.port}→${freshLs.port} tls=${lsInfo.useTls}→${freshLs.useTls}. Reconnecting to new LS.`);
                        forgetPollBackend(lsInfo);
                        lsInfo = freshLs;
                        cachedLsInfo = freshLs;
                        registerIdePollBackend(lsInfo, signal);
                        invalidateBackend();
                        consecutiveIdlePolls = 0;
                        // Re-fetch user status from new LS (verify fullStatus.ok === true)
                        await refreshStatus(lsInfo, 'revalidation');
                    }
                } catch {
                    log('LS revalidation: discovery failed, keeping current connection');
                }
            }

            if (stale()) { return; }
            await refreshStatus(lsInfo, 'periodic');
        }
        if (stale() || (hasUnverifiedIdeBackendConfigs && currentAccountEmail)) { return; }

        // A live picker change can introduce models without reconnecting the backend.
        const catalogBackend = lsInfo;
        const catalogGeneration = modelMetadataGeneration;
        void catalogRefresh.sync(
            current => fetchAndOverrideCheckpointerLimits(catalogBackend, log,
                () => current() && catalogGeneration === modelMetadataGeneration && !disposed),
            () => log('[Checkpointer Sync] Retry limit reached. Waiting for a picker change, refresh or reconnect.'),
        );

        // 3. Get all trajectories (deduplicated per poll via PollRpcCache)
        let trajectories: TrajectorySummary[];
        try {
            const listed = await fetchAllTrajectoriesViaPollCache(pollCache, lsInfo, signal);
            if (!listed || stale()) { return; }
            trajectories = listed;
            trajectoriesStaleGuard.recordSuccess(trajectories);
            statusBar.setStaleState(getCurrentStaleState());
        } catch (err) {
            if (stale()) { return; }
            log(`RPC failed, retrying discovery: ${err instanceof Error ? err.name : 'Error'}`);
            trajectoriesStaleGuard.recordFailure(err);
            statusBar.setStaleState(getCurrentStaleState());
            forgetPollBackend(lsInfo);
            invalidateBackend();
            if (vscode.window.state?.focused === false) { cachedLsInfo = null; return; }
            lsInfo = await discoverLanguageServer(workspaceUri, signal, log);
            if (stale()) { return; }
            cachedLsInfo = lsInfo;
            if (!lsInfo) {
                handleLsFailure('LS connection lost', true);
                return;
            }
            registerIdePollBackend(lsInfo, signal);
            resetBackoff();
            // Verify fullStatus.ok === true on RPC-failure rediscovery path
            await refreshStatus(lsInfo, 'rediscovery');
            if (stale() || (hasUnverifiedIdeBackendConfigs && currentAccountEmail)) { return; }
            const listed = await fetchAllTrajectoriesViaPollCache(pollCache, lsInfo, signal);
            if (!listed || stale()) { return; }
            trajectories = listed;
            trajectoriesStaleGuard.recordSuccess(trajectories);
            statusBar.setStaleState(getCurrentStaleState());
        }

        resetBackoff();
        lastTrajectories = trajectories;

        if (trajectories.length === 0) {
            const noConvLimit = getContextLimit(lastKnownModel);
            const noConvLimitStr = formatContextLimit(noConvLimit);
            lastPublishedObservation = null;
            latestPromptCacheTtl = null;
            activeRecoveryBrief = null;
            statusBar.setPublishedObservation(null);
            statusBar.setPromptCacheTtl(null);
            syncStatusBarTelemetry(false, null);
            statusBar.showNoConversation(noConvLimitStr, lastKnownModel);
            currentUsage = null;
            clearActiveContextTelemetry();
            allTrajectoryUsages = monitorStore.getAll();
            syncAgentActivityToStatusBar(trajectories);
            if (isMonitorPanelVisible()) {
                updateMonitorPanel(makePanelPayload({ currentUsage: null }));
            }
            updateBaselines(trajectories);
            return;
        }

        // 4. Multi-root workspace filtering (Remote-SSH / WSL / APFS-safe via conversation-selector.ts)
        let qualifiedTrajectories = filterTrajectoriesByWorkspaces(trajectories, workspaceUris, normOpts);
        let qualifiedRunning = qualifiedTrajectories.filter(t => t.status === CascadeStatus.RUNNING);

        log(`Trajectories: ${trajectories.length} total, ${qualifiedTrajectories.length} qualified across ${workspaceUris.length} ws root(s), ${qualifiedRunning.length} running in ws`);

        // ─── Staleness Heuristic ───────────────────────────────────────────
        if (qualifiedRunning.length === 0 && trackedCascadeId) {
            consecutiveIdlePolls++;
            if (consecutiveIdlePolls >= STALE_LS_IDLE_THRESHOLD && !stalenessConfirmedIdle && vscode.window.state?.focused !== false) {
                log(`⚠ Staleness detected: tracked cascade ${diagnosticAliasMap.aliasConversation(trackedCascadeId)} has been IDLE for ${consecutiveIdlePolls} consecutive polls. Forcing LS re-discovery.`);
                consecutiveIdlePolls = 0;
                try {
                    const freshLs = await discoverLanguageServer(workspaceUri, signal, log);
                    if (stale()) { return; }
                    if (freshLs && !isSameBackendConnection(freshLs, lsInfo)) {
                        log(`⚠ Stale LS confirmed: pid=${lsInfo.pid}→${freshLs.pid} port=${lsInfo.port}→${freshLs.port}. Reconnecting.`);
                        forgetPollBackend(lsInfo);
                        lsInfo = freshLs;
                        cachedLsInfo = freshLs;
                        registerIdePollBackend(lsInfo, signal);
                        invalidateBackend();
                        lsRevalidationCounter = 0;
                        stalenessConfirmedIdle = false;
                        // Verify fullStatus.ok === true on staleness rediscovery path
                        await refreshStatus(lsInfo, 'staleness_rediscovery');
                        if (stale() || (hasUnverifiedIdeBackendConfigs && currentAccountEmail)) { return; }
                        const listed = await fetchAllTrajectoriesViaPollCache(pollCache, lsInfo, signal);
                        if (!listed || stale()) { return; }
                        trajectories = listed;
                        lastTrajectories = trajectories;
                        qualifiedTrajectories = filterTrajectoriesByWorkspaces(trajectories, workspaceUris, normOpts);
                        qualifiedRunning = qualifiedTrajectories.filter(t => t.status === CascadeStatus.RUNNING);
                    } else if (freshLs) {
                        log('LS connection unchanged — staleness was a false alarm (cascade genuinely IDLE)');
                        stalenessConfirmedIdle = true;
                    }
                } catch {
                    log('Staleness re-discovery failed, keeping current connection');
                }
            }
        } else {
            consecutiveIdlePolls = 0;
            stalenessConfirmedIdle = false;
        }

        // ─── Bounded Swarm Topology Sweep & Reconciliation (Remote-SSH/WSL safe) ─
        if (stale()) { return; }
        const presentCascadeIds = new Set(trajectories.map(t => t.cascadeId));
        for (const cid of presentCascadeIds) {
            missingCascadeAbsenceCounts.delete(cid);
            confirmedDeletedCascadeIds.delete(cid);
        }
        const trackedAbsenceCandidates = new Set<string>([
            ...previousTrajectoryIds,
            ...(windowSelectionState.lockedRootId ? [windowSelectionState.lockedRootId] : []),
            ...(windowSelectionState.inspectedMemberId ? [windowSelectionState.inspectedMemberId] : []),
        ]);
        for (const cid of trackedAbsenceCandidates) {
            if (!presentCascadeIds.has(cid)) {
                const count = (missingCascadeAbsenceCounts.get(cid) ?? 0) + 1;
                missingCascadeAbsenceCounts.set(cid, count);
                if (count >= 2) {
                    confirmedDeletedCascadeIds.add(cid);
                }
            }
        }
        try {
            const priorityIds = [
                windowSelectionState.lockedRootId,
                windowSelectionState.inspectedMemberId,
                trackedCascadeId,
            ].filter((x): x is string => Boolean(x));
            await swarmRegistry.sweepManifests({ priorityCascadeIds: priorityIds });
            if (stale()) { return; }
            lastSwarmTopology = swarmRegistry.reconcile({
                backendEpoch,
                trajectories,
                deletedConversationIds: confirmedDeletedCascadeIds,
            });
            for (const [cid] of lastSwarmTopology.nodesById) {
                if (swarmRegistry.isKnownWorkerOrSubagent(cid)) {
                    knownSubagentCascadeIds.add(cid);
                }
            }
        } catch {
            // Non-fatal: continue with RPC trajectories if manifest sweep errors
        }

        if (stale()) { return; }
        if (lastSwarmTopology) {
            const inspected = windowSelectionState.inspectedMemberId;
            trajectories = await withTrajectoryRequestShare(() => swarmMemberInventory.expand(
                trajectories, lastSwarmTopology!, [inspected, pinnedConversationId, windowSelectionState.lockedRootId, trackedCascadeId, qualifiedTrajectories[0]?.cascadeId],
                inspected, id => readUnlistedMemberStepCount(lsInfo!, id, signal, fetchMemberMetadata), Date.now(),
            ));
            if (stale()) { return; }
            for (const tr of trajectories) {
                if (tr.manifestMember) {
                    missingCascadeAbsenceCounts.delete(tr.cascadeId);
                    confirmedDeletedCascadeIds.delete(tr.cascadeId);
                }
            }
            lastTrajectories = trajectories;
            qualifiedTrajectories = filterTrajectoriesByWorkspaces(trajectories, workspaceUris, normOpts);
        }

        // ─── Unified 3-Field Lock & Worker-Isolated Multi-Root IDE Selection ─
        const workspaceIds = attributedWorkspaceIds(boundWorkspace.scope.roots, trajectories, normOpts);
        const newlyCreatedIds = firstPollDone
            ? new Set(trajectories.filter(t => !previousTrajectoryIds.has(t.cascadeId)).map(t => t.cascadeId))
            : undefined;
        let resolved: ReturnType<typeof resolveIdeAutoFollowConversation>;
        if (windowSelectionState.lockToMainAgent || windowSelectionState.inspectedMemberId !== null) {
            const selRes = selectConversation(windowSelectionState, {
                trajectories,
                backendEpoch,
                workspaceUris,
                pinnedId: pinnedConversationId,
                currentActiveId: trackedCascadeId,
                currentActiveSinceMs: trackedCascadeSinceMs,
                knownSubagentIds: knownSubagentCascadeIds,
                newlyCreatedIds,
                deletedConversationIds: confirmedDeletedCascadeIds,
                strictWorkspaceIsolation: true,
                isolateWorkers: true,
                topologyResolveRootId: (id) => swarmRegistry.resolveRootId(id),
                ...normOpts,
            });
            windowSelectionState = selRes.state;
            resolved = selRes.resolution;
            lockedMainCascadeId = windowSelectionState.lockedRootId;
        } else {
            resolved = resolveIdeAutoFollowConversation({
                trajectories,
                workspaceUris,
                pinnedId: pinnedConversationId,
                lockToMainAgent,
                lockedMainId: lockedMainCascadeId,
                currentActiveId: trackedCascadeId,
                currentActiveSinceMs: trackedCascadeSinceMs,
                knownSubagentIds: knownSubagentCascadeIds,
                newlyCreatedIds,
                previousStepCounts: firstPollDone ? previousStepCounts : undefined,
                strictWorkspaceIsolation: true,
                isolateWorkers: true,
                ...normOpts,
            });
            lockedMainCascadeId = resolved.lockedMainId;
        }
        if (resolved.pinnedFallback && pinnedConversationId) {
            log(`Pinned conversation ${diagnosticAliasMap.aliasConversation(pinnedConversationId)} no longer exists — returning to auto-follow`);
            pinnedConversationId = null;
            if (boundWorkspace.scope.workspaceKey) {
                void boundWorkspace.update('pinnedConversationId', null);
            }
        }
        const newCandidateId = resolved.cascadeId;
        let selectionReason = resolved.reason;
        if (resolved.ignoredSubagentBurst) {
            log(`Ignored background subagent/worker burst while tracking ${diagnosticAliasMap.aliasConversation(newCandidateId) || 'none'} (${selectionReason})`);
        }

        // Update tracked cascade
        if (newCandidateId) {
            if (trackedCascadeId !== newCandidateId) {
                log(`Switched cascade: ${diagnosticAliasMap.aliasConversation(trackedCascadeId) || 'none'} → ${diagnosticAliasMap.aliasConversation(newCandidateId)} (${selectionReason})`);
                trackedCascadeId = newCandidateId;
                trackedCascadeSinceMs = Date.now();
                consecutiveIdlePolls = 0;
                stalenessConfirmedIdle = false;
                clearActiveContextTelemetry();
            } else if (selectionReason) {
                log(`Refreshing cascade ${diagnosticAliasMap.aliasConversation(trackedCascadeId)} (${selectionReason})`);
            }
        } else if (trackedCascadeId) {
            const currentTracked = qualifiedTrajectories.find(t => t.cascadeId === trackedCascadeId)
                || trajectories.find(t => t.cascadeId === trackedCascadeId);
            if (!currentTracked) {
                log(`Tracked cascade ${diagnosticAliasMap.aliasConversation(trackedCascadeId)} no longer in any list, clearing`);
                trackedCascadeId = null;
                trackedCascadeSinceMs = undefined;
                clearActiveContextTelemetry();
            }
        }

        // --- Find the trajectory to display ---
        let activeTrajectory: TrajectorySummary | null = null;

        if (trackedCascadeId) {
            activeTrajectory = qualifiedTrajectories.find(t => t.cascadeId === trackedCascadeId)
                || trajectories.find(t => t.cascadeId === trackedCascadeId)
                || null;
            if (activeTrajectory && !selectionReason) {
                selectionReason = 'tracked cascade';
            }
        }

        if (!activeTrajectory) {
            const idleLimit = getContextLimit(lastKnownModel);
            const idleLimitStr = formatContextLimit(idleLimit);
            log(`No active trajectory — showing idle (model=${lastKnownModel || 'default'}, limit=${idleLimitStr})`);
            lastPublishedObservation = null;
            statusBar.setPublishedObservation(null);
            syncStatusBarTelemetry(false, null);
            statusBar.showIdle(idleLimitStr, lastKnownModel);
            currentUsage = null;
            clearActiveContextTelemetry();
            allTrajectoryUsages = monitorStore.getAll();
            syncAgentActivityToStatusBar(qualifiedTrajectories);
            if (isMonitorPanelVisible()) {
                updateMonitorPanel(makePanelPayload({ currentUsage: null, publishedObservation: null }));
            }
            updateBaselines(trajectories);
            return;
        }

        log(`Selected: (${diagnosticAliasMap.aliasConversation(activeTrajectory.cascadeId)}) reason=${selectionReason} status=${activeTrajectory.status}`);

        // 5. Fetch GeneratorMetadata FIRST (1 cheap RPC before long step pagination can exhaust budget),
        // then compute context usage for selected trajectory.
        const authority = getLsAuthority(lsInfo);
        const branchRevision = `${activeTrajectory.trajectoryId}:${activeTrajectory.stepCount}:${activeTrajectory.lastModifiedTime}:${activeTrajectory.status}:${activeTrajectory.branchName || ''}`;
        let preMetaRes: FetchTrajectoryGeneratorMetadataResult | null = null;
        try {
            preMetaRes = activeTrajectory.manifestMember
                ? await fetchMemberMetadata(lsInfo, activeTrajectory.cascadeId)
                : await pollCache.getOrFetch(
                    {
                        backendEpoch,
                        authority,
                        method: 'GetCascadeTrajectoryGeneratorMetadata',
                        cascadeId: activeTrajectory.cascadeId,
                        range: 'all',
                        branchRevision,
                    },
                    (upstreamSignal) => fetchTrajectoryGeneratorMetadataResult(lsInfo!, activeTrajectory!.cascadeId, upstreamSignal),
                    signal,
                    { shouldCache: (r) => r.ok },
                );
        } catch {
            preMetaRes = null;
        }
        if (stale()) { return; }

        selectedRevision = windowSelectionState.selectionRevision;
        const persistedUsage = monitorStore.getSnapshot(activeTrajectory.cascadeId);
        const activeReadAge = Date.now() - lastActiveUsageReadAt;
        const recheckActive = isManualRefresh || !lastContextBreakdownKey || activeReadAge < 0 || activeReadAge >= ACTIVE_TELEMETRY_RECHECK_MS;
        const reusable = !recheckActive && hasSameUsageInputs(currentUsage, activeTrajectory) ? currentUsage
            : !recheckActive && hasSameUsageInputs(persistedUsage, activeTrajectory) ? persistedUsage : null;
        const usage = reusable ? await refreshWorkflowImageUsage(lsInfo, rehydrateUsageForDisplay(reusable), signal)
            : await getContextUsage(lsInfo, activeTrajectory, undefined, signal);
        if (stale()) { return; }
        currentUsage = usage;
        if (!reusable) { lastActiveUsageReadAt = Date.now(); }

        const preGenWindow = preMetaRes?.ok ? extractLatestGeneratorWindow(preMetaRes.metadata) : null;
        // Resolve model BEFORE checking contextLimit so long gap-recovery polls never
        // bounce between DEFAULT_CONTEXT_LIMIT (159k) and the real model window (e.g. 512k).
        const fallbackModel = preGenWindow?.model
            || activeTrajectory.requestedModel
            || activeTrajectory.generatorModel
            || lastKnownModel;
        if (!currentUsage.model && fallbackModel) {
            currentUsage.model = fallbackModel;
            currentUsage.modelDisplayName = normalizeModelDisplayName(fallbackModel);
        }
        if (currentUsage.model) {
            const knownLimit = getContextLimit(currentUsage.model);
            if (currentUsage.contextLimit <= 0 || (currentUsage.contextLimit === DEFAULT_CONTEXT_LIMIT && knownLimit > DEFAULT_CONTEXT_LIMIT)) {
                currentUsage.contextLimit = knownLimit;
            }
        }
        if (preGenWindow && preGenWindow.usedTokens > 0 && (currentUsage.contextUsed <= 0 || (currentUsage.hasGaps && !currentUsage.lastModelUsage))) {
            if ((currentUsage.contextLimit <= 0 || currentUsage.contextLimit === DEFAULT_CONTEXT_LIMIT) && preGenWindow.maxContextTokens > DEFAULT_CONTEXT_LIMIT) {
                const resolvedKnown = currentUsage.model ? getContextLimit(currentUsage.model) : 0;
                currentUsage.contextLimit = resolvedKnown > DEFAULT_CONTEXT_LIMIT ? resolvedKnown : preGenWindow.maxContextTokens;
            }
            currentUsage.contextUsed = preGenWindow.usedTokens;
            currentUsage.isEstimated = true;
            currentUsage.usagePercent = currentUsage.contextLimit > 0
                ? (preGenWindow.usedTokens / currentUsage.contextLimit) * 100
                : 0;
            if (currentUsage.cascadeId) {
                gmEnhancedCascadeIds.add(currentUsage.cascadeId);
            }
        } else if (currentUsage.contextUsed > 0 && currentUsage.contextLimit > 0) {
            currentUsage.usagePercent = (currentUsage.contextUsed / currentUsage.contextLimit) * 100;
        }
        const linkedForActive = currentUsage.imageWorkflow?.linkedCascadeIds || [];
        if (linkedForActive.length > 0) {
            const rpcLinks: RpcTopologyLinkProjection[] = [];
            const observedAtMs = Date.now();
            for (const linkedId of linkedForActive) {
                if (!linkedId) { continue; }
                knownSubagentCascadeIds.add(linkedId);
                rpcLinks.push({
                    parentCascadeId: currentUsage.cascadeId,
                    childCascadeId: linkedId,
                    kind: 'direct_subagent',
                    observedAtMs,
                });
            }
            if (rpcLinks.length > 0) {
                swarmRegistry.ingestRpcProjections(rpcLinks, backendEpoch);
            }
        }
        log(`  → contextUsed=${currentUsage.contextUsed} model=${currentUsage.model} steps=${currentUsage.stepCount} estimated=${currentUsage.isEstimated} ckpt_in=${currentUsage.lastModelUsage?.inputTokens ?? 'none'} ckpt_out=${currentUsage.lastModelUsage?.outputTokens ?? 'none'} estDelta=${currentUsage.estimatedDeltaSinceCheckpoint}`);

        // Track the model for idle-state display
        if (currentUsage.model && workspaceIds.has(currentUsage.cascadeId)) {
            lastKnownModel = currentUsage.model;
            void boundWorkspace.update('lastKnownModel', lastKnownModel);
        }

        // ─── Compression Detection & Rewind/Compaction Boundary Recording ───
        const previousObservation = previousContextObservations.get(currentUsage.cascadeId);
        const prevUsed = previousObservation?.contextUsed;
        const prevSteps = previousStepCounts.get(activeTrajectory.cascadeId);
        const activeBranchRevision = JSON.stringify([activeTrajectory.trajectoryId, activeTrajectory.branchName]);
        const previousBranchRevision = branchStepPeaks.get(activeTrajectory.cascadeId)?.lastBranchRevision;
        const branchChanged = Boolean(previousBranchRevision && previousBranchRevision !== activeBranchRevision);
        const isUndo = !branchChanged && prevSteps !== undefined && activeTrajectory.stepCount < prevSteps;

        if (branchChanged || isUndo || currentUsage.compressionDetected) {
            gmEnhancedCascadeIds.delete(currentUsage.cascadeId);
            cascadeCompactionBoundaries.set(currentUsage.cascadeId, {
                stepIndex: activeTrajectory.stepCount, timestampMs: activeTrajectory.lastModifiedTime || Date.now(),
            });
        }

        // ── Pre-enhance with cached GM data to prevent step→GM flickering ──
        let gmEnhancedPre = false;
        if (lastGMSummary && currentUsage.cascadeId) {
            gmEnhancedPre = applyGMContextToUsage(currentUsage, getLatestGMContextUsed(lastGMSummary, currentUsage.cascadeId));
        }

        if (!branchChanged && !currentUsage.compressionDetected) {
            const drop = measuredContextDrop(previousObservation, currentUsage, isUndo);
            if (drop > 0) {
                currentUsage.compressionDetected = true;
                currentUsage.previousContextUsed = prevUsed;
                compressionPersistCounters.set(currentUsage.cascadeId, COMPRESSION_PERSIST_POLLS);
                log(`Compression detected (fallback) for ${diagnosticAliasMap.aliasConversation(currentUsage.cascadeId)}: ${prevUsed} → ${currentUsage.contextUsed} (dropped ${drop})`);
            }
        }

        if (currentUsage.compressionDetected || isUndo) {
            cascadeCompactionBoundaries.set(currentUsage.cascadeId, {
                stepIndex: activeTrajectory.stepCount,
                timestampMs: activeTrajectory.lastModifiedTime || Date.now(),
            });
        }

        if (currentUsage.compressionDetected && !compressionPersistCounters.has(currentUsage.cascadeId)) {
            if (prevUsed !== undefined) {
                currentUsage.previousContextUsed = prevUsed;
            }
            compressionPersistCounters.set(currentUsage.cascadeId, COMPRESSION_PERSIST_POLLS);
            if (currentUsage.checkpointCompressionDrop > 0) {
                log(`Compression detected (checkpoint) for ${diagnosticAliasMap.aliasConversation(currentUsage.cascadeId)}: checkpoint inputTokens dropped ${currentUsage.checkpointCompressionDrop}`);
            } else {
                log(`Compression detected (checkpoint) for ${diagnosticAliasMap.aliasConversation(currentUsage.cascadeId)}: checkpoint inputTokens dropped`);
            }
        }

        if (!currentUsage.compressionDetected) {
            const remaining = compressionPersistCounters.get(currentUsage.cascadeId);
            if (remaining && remaining > 0) {
                currentUsage.compressionDetected = true;
                if (prevUsed !== undefined) {
                    currentUsage.previousContextUsed = prevUsed;
                }
                compressionPersistCounters.set(currentUsage.cascadeId, remaining - 1);
            }
        }
        previousContextObservations.set(currentUsage.cascadeId, {
            lastModelUsage: currentUsage.lastModelUsage,
            contextUsed: currentUsage.contextUsed, isEstimated: currentUsage.isEstimated,
            model: currentUsage.model, tokenUsageSource: currentUsage.tokenUsageSource,
        });
        const ideRole = currentUsage.tokenUsageSource === 'planner'
            ? 'planner'
            : (currentUsage.orchestratorConfig ? 'executor' : 'single');
        const ideCpAnchor = currentUsage.checkpointCompressionStepIndex
            ?? cascadeCompactionBoundaries.get(currentUsage.cascadeId)?.stepIndex
            ?? activeTrajectory.stepCount;
        const hasLiveCtxDrop = prevUsed !== undefined && prevUsed > currentUsage.contextUsed;
        const hasRecordedPrevDrop = currentUsage.previousContextUsed !== undefined && currentUsage.previousContextUsed > currentUsage.contextUsed;
        const hasCheckpointSpan = (currentUsage.checkpointCompressionBefore ?? 0) > (currentUsage.checkpointCompressionAfter ?? 0);
        const briefPrevTokens = hasLiveCtxDrop
            ? prevUsed!
            : hasRecordedPrevDrop
                ? currentUsage.previousContextUsed!
                : hasCheckpointSpan
                    ? currentUsage.checkpointCompressionBefore!
                    : (prevUsed ?? null);
        const briefCurTokens = hasLiveCtxDrop || hasRecordedPrevDrop || !hasCheckpointSpan
            ? currentUsage.contextUsed
            : currentUsage.checkpointCompressionAfter!;
        const briefModelLabel = currentUsage.modelDisplayName || normalizeModelDisplayName(currentUsage.model) || currentUsage.model || 'unknown';
        activeRecoveryBrief = recoveryBriefTracker.evaluate({
            cascadeId: currentUsage.cascadeId,
            model: briefModelLabel,
            role: ideRole,
            branch: currentUsage.branchName || activeTrajectory.branchName || 'main',
            stepCount: activeTrajectory.stepCount,
            compactionEventAnchor: ideCpAnchor,
            previousTokens: briefPrevTokens,
            currentTokens: briefCurTokens,
            dropTokens: currentUsage.checkpointCompressionDrop > 0 ? currentUsage.checkpointCompressionDrop : null,
            limitTokens: currentUsage.contextLimit,
            compressionDetected: Boolean(currentUsage.compressionDetected && (hasLiveCtxDrop || hasRecordedPrevDrop || currentUsage.checkpointCompressionDrop > 0)),
            isUndo,
            nowMs: Date.now(),
        });

        // The status bar also needs the post-compaction boundary when the panel is closed.
        const activeCalls = lastGMSummary?.conversations.find(c => c.cascadeId === activeTrajectory.cascadeId)?.calls;
        const latestCall = activeCalls && activeCalls[activeCalls.length - 1];
        const breakdownKey = `${backendEpoch}:${activeTrajectory.cascadeId}:${branchRevision}:${currentUsage.contextUsed}:${currentUsage.contextLimit}:${activeCalls?.length ?? 0}:${latestCall?.createdAt ?? ''}`;
        if (recheckActive || breakdownKey !== lastContextBreakdownKey) {
            if (breakdownKey !== lastContextBreakdownKey) {
                // A failed read for this revision must not publish the prior revision's counts.
                clearActiveContextTelemetry();
            }
            try {
                const metaRes: FetchTrajectoryGeneratorMetadataResult = preMetaRes !== null
                    ? preMetaRes
                    : (activeTrajectory.manifestMember
                        ? await fetchMemberMetadata(lsInfo, activeTrajectory.cascadeId)
                        : await pollCache.getOrFetch(
                        {
                            backendEpoch,
                            authority,
                            method: 'GetCascadeTrajectoryGeneratorMetadata',
                            cascadeId: activeTrajectory.cascadeId,
                            range: 'all',
                            branchRevision,
                        },
                        (upstreamSignal) => fetchTrajectoryGeneratorMetadataResult(lsInfo!, activeTrajectory!.cascadeId, upstreamSignal),
                        signal,
                        { shouldCache: (r) => r.ok },
                    ));
                if (stale()) { return; }
                const embeddedSteps = currentUsage._fetchedSteps;
                let stepsRes: FetchTrajectoryStepsResult = { ok: true, steps: [], hasGaps: false };
                let rawSteps: Array<Record<string, unknown>> | undefined;
                if (Array.isArray(embeddedSteps) && embeddedSteps.length > 0) {
                    stepsRes = {
                        ok: !currentUsage.hasGaps,
                        steps: embeddedSteps,
                        hasGaps: Boolean(currentUsage.hasGaps),
                        ...(currentUsage.suffixRecovered ? { suffixRecovered: true, suffixStartOffset: currentUsage.suffixStartOffset } : {}),
                    };
                    rawSteps = embeddedSteps;
                } else if (metaRes.ok && activeTrajectory.stepCount > 0) {
                    stepsRes = await pollCache.getOrFetch(
                        {
                            backendEpoch,
                            authority,
                            method: 'GetCascadeTrajectorySteps',
                            cascadeId: activeTrajectory.cascadeId,
                            range: `0:${activeTrajectory.stepCount}`,
                            branchRevision,
                        },
                        (upstreamSignal) => fetchTrajectorySteps(lsInfo!, activeTrajectory!.cascadeId, activeTrajectory!.stepCount, upstreamSignal),
                        signal,
                        { shouldCache: (r) => r.ok && !r.hasGaps },
                    );
                    if (stale()) { return; }
                    rawSteps = stepsRes.steps;
                }
                const stepsSuffixRecovered = Boolean(
                    stepsRes.steps.length > 0
                    && (stepsRes.suffixRecovered || stepsRes.suffixStartOffset !== undefined),
                );
                const stepsComplete = stepsRes.ok && !stepsRes.hasGaps;
                const stepsUsable = stepsComplete || stepsSuffixRecovered;
                if (metaRes.ok && (stepsUsable || metaRes.metadata.length > 0)) {
                    const peak = advanceBranchStepPeak(branchStepPeaks.get(activeTrajectory.cascadeId), {
                        stepCount: activeTrajectory.stepCount,
                        branchRevision: activeBranchRevision,
                    });
                    const prevUsedTokens = previousBreakdownUsedTokens.get(activeTrajectory.cascadeId);
                    lastContextBreakdown = parseContextBreakdown({
                        generatorMetadata: metaRes.metadata,
                        steps: rawSteps ?? [],
                        ...(stepsRes.suffixStartOffset !== undefined ? { suffixStartOffset: stepsRes.suffixStartOffset } : {}),
                        currentStepCount: activeTrajectory.stepCount,
                        branchPeakStepCount: peak.effectiveBranchPeakStepCount,
                        previousUsedTokens: prevUsedTokens,
                        model: currentUsage.model,
                        modelDisplayName: currentUsage.modelDisplayName,
                        effectiveBudgetTokens: currentUsage.contextLimit,
                    });
                    lastTurnDiagnostics = metaRes.metadata.length > 0 ? analyzeTurnDiagnostics(metaRes.metadata) : null;
                    // Only latch caches and peak tracking when history is complete (never cache partial suffix steps as complete).
                    if (stepsComplete && !currentUsage.hasGaps) {
                        branchStepPeaks.set(activeTrajectory.cascadeId, peak.state);
                        if (lastContextBreakdown.usedTokens > 0) {
                            previousBreakdownUsedTokens.set(activeTrajectory.cascadeId, lastContextBreakdown.usedTokens);
                        }
                        lastContextBreakdownKey = breakdownKey;
                    }
                } else {
                    log(`Skipped latching context breakdown cache for ${diagnosticAliasMap.aliasConversation(activeTrajectory.cascadeId)} (metaOk=${metaRes.ok}, stepsOk=${stepsRes.ok}, stepsHasGaps=${stepsRes.hasGaps})`);
                }
            } catch (bdErr) {
                log(`Context breakdown fetch error: ${bdErr instanceof Error ? bdErr.name : 'Error'}`);
            }
        }

        if (stale()) { return; }
        syncStatusBarTelemetry(false, currentUsage.cascadeId);
        syncAgentActivityToStatusBar(
            qualifiedTrajectories,
            new Map([[activeTrajectory.cascadeId, currentUsage]]),
        );
        const initialObservation = buildIdePublishedObservation(currentUsage, {
            gmEnhanced: gmEnhancedPre || gmEnhancedCascadeIds.has(currentUsage.cascadeId),
            bumpRevision: true,
        });
        const allKnownIds = new Set(trajectories.map(t => t.cascadeId));
        lastAntigravityPoolContexts = computeAntigravityPoolContexts(
            currentUsage,
            allTrajectoryUsages,
            initialObservation,
            lastAntigravityPoolContexts,
            allKnownIds,
        );
        statusBar.setAntigravityPoolContexts(lastAntigravityPoolContexts);
        statusBar.update(currentUsage, initialObservation);

        const sourceLabel = currentUsage.isEstimated ? 'estimated' : 'precise';
        log(`Context: ${currentUsage.contextUsed} tokens (${sourceLabel}) | ${currentUsage.usagePercent.toFixed(1)}% | modelOut=${currentUsage.totalOutputTokens} | toolOut=${currentUsage.totalToolCallOutputTokens} | delta=${currentUsage.estimatedDeltaSinceCheckpoint} | imageGen=${currentUsage.imageGenStepCount}`);

        // 6. Background: compute usage for other recent trajectories via fair SwarmPollScheduler (<= 3 concurrency)
        const baseScope = buildUsageScopeTrajectories(qualifiedTrajectories, trajectories, activeTrajectory);
        const baseIds = new Set(baseScope.map(t => t.cascadeId));
        const scopeTrajectories = [...baseScope, ...trajectories.filter(t => t.manifestMember && !baseIds.has(t.cascadeId))];
        const scopedById = new Map(scopeTrajectories.map(t => [t.cascadeId, t]));
        const usageById = new Map<string, ContextUsage>([[activeTrajectory.cascadeId, currentUsage]]);

        const otherTrajectories = scopeTrajectories.filter(t => t.cascadeId !== activeTrajectory!.cascadeId);
        if (otherTrajectories.length > 0) {
            await withTrajectoryRequestShare(() => swarmPollScheduler.runTick({
                rootCascadeId: swarmRegistry.resolveRootId(activeTrajectory.cascadeId) ?? activeTrajectory.cascadeId,
                inspectedMemberId: windowSelectionState.inspectedMemberId,
                members: otherTrajectories.map(t => ({
                    cascadeId: t.cascadeId,
                    isRunning: t.status === CascadeStatus.RUNNING,
                    isKilled: swarmRegistry.getNode(t.cascadeId)?.killed === true,
                })),
                budget: { maxConcurrency: 3 },
                pollMember: async (cid) => {
                    const t = scopedById.get(cid);
                    if (!t || stale()) { return { ok: true, requestsUsed: 0, pagesUsed: 0 }; }
                    const cachedUsage = monitorStore.getSnapshot(t.cascadeId);
                    if (hasSameUsageInputs(cachedUsage, t)) {
                        const refreshed = await refreshWorkflowImageUsage(lsInfo!, rehydrateUsageForDisplay(cachedUsage), signal);
                        usageById.set(cid, refreshed);
                        return { ok: true, requestsUsed: 0, pagesUsed: 0 };
                    }
                    try {
                        const fetched = await getContextUsage(lsInfo!, t, undefined, signal);
                        usageById.set(cid, fetched);
                        return { ok: true, requestsUsed: 1, pagesUsed: 1 };
                    } catch {
                        return { ok: false, requestsUsed: 1, pagesUsed: 1 };
                    }
                },
            }));
            if (stale()) { return; }
        }
        allTrajectoryUsages = scopeTrajectories
            .map(t => usageById.get(t.cascadeId))
            .filter((u): u is ContextUsage => u !== undefined);
        lastAntigravityPoolContexts = computeAntigravityPoolContexts(
            currentUsage,
            allTrajectoryUsages,
            lastPublishedObservation,
            lastAntigravityPoolContexts,
            allKnownIds,
        );
        statusBar.setAntigravityPoolContexts(lastAntigravityPoolContexts);
        lastSwarmTopology = swarmRegistry.recordMemberMeasurements(backendEpoch, new Map(allTrajectoryUsages.map(u => {
            const limits = resolveModelContextLimits(u.lastModelUsage?.model || u.model);
            const limit = sharedAppSettings.contextPctBasis === 'native' ? limits.nativeLimit ?? u.contextLimit : u.contextLimit;
            return [u.cascadeId, {
                lastObservedAt: Date.now(), measuredModel: u.lastModelUsage?.model || undefined,
                contextPct: !u.hasGaps && limit > 0 ? Math.round(u.contextUsed / limit * 1000) / 10 : undefined,
            }];
        })));
        const bgRpcLinks: RpcTopologyLinkProjection[] = [];
        const bgObservedAtMs = Date.now();
        for (const u of allTrajectoryUsages) {
            for (const linkedId of u.imageWorkflow?.linkedCascadeIds || []) {
                if (linkedId) {
                    knownSubagentCascadeIds.add(linkedId);
                    bgRpcLinks.push({
                        parentCascadeId: u.cascadeId,
                        childCascadeId: linkedId,
                        kind: 'direct_subagent',
                        observedAtMs: bgObservedAtMs,
                    });
                }
            }
        }
        if (bgRpcLinks.length > 0) {
            swarmRegistry.ingestRpcProjections(bgRpcLinks, backendEpoch);
        }
        monitorStore.record(allTrajectoryUsages.filter(item => workspaceIds.has(item.cascadeId)),
            workspaceIds.has(currentUsage.cascadeId) ? currentUsage.cascadeId : undefined, scope);
        allTrajectoryUsages = monitorStore.getAll();
        syncAgentActivityToStatusBar(qualifiedTrajectories, usageById);

        // 6c. Activity processing (merged — reuses already-fetched trajectories, no duplicate RPC)
        if (activityTracker && lsInfo && !accountingPoll) {
            accountingPoll = owner;
            try {
                const groupRoot = swarmRegistry.resolveRootId(activeTrajectory.cascadeId) ?? activeTrajectory.cascadeId;
                const groupIds = lastSwarmTopology?.groupsByRootId.get(groupRoot)?.memberIds ?? [];
                const telemetryOrder = orderTelemetryPoll(trajectories, [activeTrajectory.cascadeId, groupRoot,
                    ...gmTracker.getUnmeasuredMemberIds(groupIds)], telemetryPollTick++);
                const activityChanged = await withTrajectoryRequestShare(() => activityTracker.processTrajectories(
                    lsInfo!,
                    telemetryOrder.filter(t => !t.manifestMember || t.cascadeId === activeTrajectory.cascadeId).map(t => ({
                        cascadeId: t.cascadeId,
                        stepCount: t.stepCount,
                        status: t.status,
                        requestedModel: t.requestedModel,
                        generatorModel: t.generatorModel,
                    })),
                    signal,
                )).catch(() => {
                    log('Activity refresh failed; continuing with model calls');
                    return false;
                });
                if (stale()) { return; }

                // Fetch GM data (piggyback on same poll cycle)
                let gmChanged = false;
                const hadUiSummary = gmTracker.getUiSummary('readonly') !== null;
                try {
                    const prevSummary = lastGMSummary;
                    if (isManualRefresh) {
                        gmTracker.clearErrorBackoff(activeTrajectory.cascadeId);
                    }
                    const gmSummary = await gmTracker.fetchAll(
                        lsInfo,
                        telemetryOrder.map(t => ({ cascadeId: t.cascadeId, title: t.summary || t.cascadeId.substring(0, 8), stepCount: t.stepCount, status: t.status,
                            lastModifiedTime: t.lastModifiedTime, trajectoryId: t.trajectoryId,
                            manifestMember: t.manifestMember, killed: t.killed })),
                        currentUsage?.cascadeId,
                        signal,
                        async id => requireGeneratorMetadata(await fetchMemberMetadata(lsInfo!, id)),
                    );
                    if (stale()) { return; }
                    const detailedSummary = gmTracker.getDetailedSummary('readonly') || gmSummary;
                    gmChanged = hasGMSummaryChanged(prevSummary, detailedSummary);
                    lastGMSummary = detailedSummary;
                    monitorStore.recordGMConversations(gmTracker.getAllConversationData('readonly', workspaceIds), scope);
                    if (gmChanged || !prevSummary) {
                        persistGMSummaryToFile(detailedSummary);
                        const mergedDNA = mergeModelDNAState(persistedModelDNA, detailedSummary);
                        if (mergedDNA.changed) {
                            persistedModelDNA = mergedDNA.entries;
                            durableGlobalState.update('modelDNAState', serializeModelDNAState(persistedModelDNA));
                        }
                    }
                } catch { /* GM fetch failure is non-critical */ }
                if (stale()) { return; }

                // ── DailyLedger: record new GM calls via recordCallsDetailed + idempotent late-day flush ──
                try {
                    recordGMCallsIntoDailyLedgerDetailed();
                    if (dailyLedger.getLateDaySnapshots().length > 0 && dailyStore) {
                        const lateFlushed = await flushLateDaysToDailyStoreAsync(
                            dailyLedger,
                            dailyStore,
                            pricingStore?.getCustom(),
                            'ide',
                            log,
                            sharedAppSettings.orchestratorPricingMode,
                            confirmDurablePersist,
                        );
                        if (stale()) { return; }
                        if (lateFlushed > 0) {
                            durableGlobalState.update('dailyLedgerState', dailyLedger.serialize());
                        }
                    }
                    const reconciled = dailyLedger.reconcileRecordedCalls(gmTracker.getLedgerReconciliationEntries());
                    if (reconciled > 0) {
                        durableGlobalState.update('dailyLedgerState', dailyLedger.serialize());
                        log(`[DailyLedger] reconciled metadata/pricing for ${reconciled} recorded calls without adding calls`);
                    }
                } catch { /* Ledger recording failure is non-critical */ }
                if (stale()) { return; }

                // ── DailyLedger: proactive settlement by resetTime ──
                try {
                    const nowMs = Date.now();
                    for (const snap of accountSnapshots.values()) {
                        for (const pool of (snap.resetPools || [])) {
                            if (!pool.resetTime || !pool.modelIds?.length) { continue; }
                            const resetMs = parsePositivePoolResetMs(pool.resetTime);
                            if (resetMs === null || resetMs > nowMs) { continue; }

                            if (pool.hasUsage === false
                                && !dailyLedger.hasActiveCallsForPool(pool.modelIds, snap.email)) { continue; }
                            if (dailyLedger.isPoolSettled(pool.modelIds, snap.email, resetMs)) { continue; }
                            const settled = dailyLedger.settleForQuotaReset(pool.modelIds, snap.email, resetMs);
                            if (settled) {
                                log(`[DailyLedger] proactive settlement: ${settled.totalCalls} calls for [${settled.poolModelLabels.join(', ')}] (${diagnosticAliasMap.aliasLabel(snap.email)})`);
                                durableGlobalState.update('dailyLedgerState', dailyLedger.serialize());

                                try {
                                    const blCount = gmTracker.baselineForQuotaReset(snap.email, pool.modelIds, pool.resetTime);
                                    log(`[GMTracker] proactive baseline: ${blCount} calls for [${pool.modelIds.join(', ')}] (${diagnosticAliasMap.aliasLabel(snap.email)})`);
                                    lastGMSummary = gmTracker.getDetailedSummary('readonly') || gmTracker.getCachedSummary();
                                    durableGlobalState.update('gmTrackerState', gmTracker.serialize());
                                    persistGMSummaryToFile(lastGMSummary);
                                } catch (e) {
                                    log(`[GMTracker] proactive baseline failed: ${e instanceof Error ? e.name : 'Error'}`);
                                }
                            }
                        }
                    }
                } catch { /* Proactive settlement failure is non-critical */ }

                // Inject GM precision data into activity timeline events.
                let timelineChanged = false;
                let gmEnhancedStatusBar = false;
                if (lastGMSummary) {
                    timelineChanged = activityTracker.injectGMData(lastGMSummary);

                    if (currentUsage?.cascadeId) {
                        const gmCtx = getLatestGMContextUsed(lastGMSummary, currentUsage.cascadeId);
                        const oldUsed = currentUsage.contextUsed;
                        if (applyGMContextToUsage(currentUsage, gmCtx)) {
                            gmEnhancedStatusBar = true;
                            log(`Status bar enhanced with GM precision: contextUsed ${oldUsed} → ${gmCtx}`);
                        }
                    }
                }
                syncStatusBarTelemetry(false, currentUsage?.cascadeId || trackedCascadeId || undefined);
                const hasMeasuredGmFallback = Boolean(
                    gmEnhancedStatusBar
                    || gmEnhancedPre
                    || (currentUsage?.cascadeId && gmEnhancedCascadeIds.has(currentUsage.cascadeId))
                    || (lastContextBreakdown?.measurementState === 'measured' && lastContextBreakdown.usedTokens > 0),
                );
                if (gmEnhancedStatusBar && currentUsage) {
                    const updatedObs = buildIdePublishedObservation(currentUsage, {
                        gmEnhanced: true,
                        bumpRevision: true,
                    });
                    lastAntigravityPoolContexts = computeAntigravityPoolContexts(
                        currentUsage,
                        allTrajectoryUsages,
                        updatedObs,
                        lastAntigravityPoolContexts,
                        allKnownIds,
                    );
                    statusBar.setAntigravityPoolContexts(lastAntigravityPoolContexts);
                    statusBar.update(currentUsage, updatedObs);
                } else if (gmChanged || timelineChanged || hasMeasuredGmFallback || (!hadUiSummary && gmTracker.getUiSummary('readonly') !== null)) {
                    if (currentUsage) {
                        const refreshedObs = buildIdePublishedObservation(currentUsage, {
                            gmEnhanced: hasMeasuredGmFallback,
                            bumpRevision: true,
                        });
                        lastAntigravityPoolContexts = computeAntigravityPoolContexts(
                            currentUsage,
                            allTrajectoryUsages,
                            refreshedObs,
                            lastAntigravityPoolContexts,
                            allKnownIds,
                        );
                        statusBar.setAntigravityPoolContexts(lastAntigravityPoolContexts);
                        statusBar.update(currentUsage, refreshedObs);
                    } else {
                        statusBar.refreshFromConfig();
                    }
                }

                // Throttled activity persistence with idle flush timer (M1: max once per 30s, never loses trailing change)
                const now = Date.now();
                if (activityChanged || gmChanged || timelineChanged) {
                    activitySavePending = 'changed';
                    if (gmTracker && now - lastActivityPersistTime > ACTIVITY_SAVE_INTERVAL_MS) {
                        durableGlobalState.update('gmTrackerState', gmTracker.serialize());
                        if (lastGMSummary) {
                            persistGMSummaryToFile(lastGMSummary);
                        }
                        lastActivityPersistTime = now;
                    }
                }
            } catch (err) {
                log(`Activity processing error: ${err instanceof Error ? err.name : 'Error'}`);
            } finally {
                accountingPoll = undefined;
                saveActivityWhenDue();
            }
        }

        // A hidden webview can materialize the latest payload on reveal.
        if (stale()) { return; }
        if (isMonitorPanelVisible()) {
            updateMonitorPanel(makePanelPayload);
        }

        // 7. Update baselines for next poll
        updateBaselines(trajectories);

    } catch (err) {
        if (stale()) { return; }
        log(`Polling error: ${err instanceof Error ? err.name : 'Error'}`);
        handleLsFailure('Context poll failed');
        forgetPollBackend(lsInfo ?? cachedLsInfo);
        lsInfo = null;
        cachedLsInfo = null;
        invalidateLiveModelMetadata();
    } finally {
        pollCache.clear();
        // Always run cached-account reset check — independent of polling success/failure.
        try {
            if (!stale()) { checkCachedAccountResets(); }
        } catch (resetErr) {
            log(`[ResetCheck] ERROR: ${resetErr instanceof Error ? resetErr.name : 'Error'}`);
        }
        if (activePoll === owner) {
            activePoll = undefined;
            if (repollNeeded && !disposed) {
                const nextManual = repollForceManual;
                repollNeeded = false;
                repollForceManual = false;
                void pollContextUsage(nextManual);
            }
        }
    }
}

function handleLsFailure(message: string, isDiscoveryFailure = false): void {
    lsQuotaSummaryAvailable = false;
    consecutiveFailures++;
    trajectoriesStaleGuard.recordFailure(message);
    statusBar.setStaleState(getCurrentStaleState());
    currentUsage = null;
    allTrajectoryUsages = monitorStore.getAll();
    statusBar.showDisconnected(message);
    maybeTriggerIdeAutoAgyUsageFallback();
    if (isMonitorPanelVisible()) {
        updateMonitorPanel(makePanelPayload({ currentUsage: null }));
    }

    // Use a lower cap for discovery failures (LS not yet started) so the
    // extension detects a newly launched LS within ~15s instead of ~60s.
    const maxBackoff = isDiscoveryFailure ? MAX_DISCOVERY_BACKOFF_MS : MAX_BACKOFF_INTERVAL_MS;
    const backoffMs = Math.min(baseIntervalMs * Math.pow(2, consecutiveFailures - 1), maxBackoff);

    if (backoffMs !== currentIntervalMs) {
        currentIntervalMs = backoffMs;
        restartPolling();
        log(`Backoff: ${consecutiveFailures} consecutive failures, polling every ${currentIntervalMs / 1000}s`);
    }
}

function resetBackoff(): void {
    if (consecutiveFailures > 0) {
        log(`Backoff reset: LS reconnected after ${consecutiveFailures} failures`);
        consecutiveFailures = 0;
        currentIntervalMs = baseIntervalMs;
        restartPolling();
    }
}

function updateBaselines(trajectories: TrajectorySummary[]): void {
    previousStepCounts.clear();
    previousTrajectoryIds.clear();
    const activeIds = new Set<string>();
    for (const t of trajectories) {
        previousStepCounts.set(t.cascadeId, t.stepCount);
        previousTrajectoryIds.add(t.cascadeId);
        activeIds.add(t.cascadeId);
    }
    for (const id of previousContextObservations.keys()) {
        if (!activeIds.has(id)) {
            previousContextObservations.delete(id);
        }
    }
    for (const id of compressionPersistCounters.keys()) {
        if (!activeIds.has(id)) {
            compressionPersistCounters.delete(id);
        }
    }
    firstPollDone = true;
}

function schedulePoll(delayOverrideMs?: number): void {
    if (disposed) { return; }
    const myGeneration = ++pollGeneration;
    const delayMs = typeof delayOverrideMs === 'number'
        ? Math.max(0, delayOverrideMs)
        : pollCadence.interval(currentIntervalMs, vscode.window.state?.focused !== false);
    pollingTimer = setTimeout(async () => {
        try {
            await pollContextUsage();
        } catch (err) {
            try { log(`Unexpected polling error: ${err instanceof Error ? err.name : 'Error'}`); } catch { /* ignore */ }
        } finally {
            if (pollGeneration === myGeneration) {
                schedulePoll();
            }
        }
    }, delayMs);
}

function restartPolling(): void {
    if (pollingTimer) {
        clearTimeout(pollingTimer);
    }
    schedulePoll();
    log(`Polling restarted: ${currentIntervalMs / 1000}s interval`);
}
// ─── Cross-Window Weekly Quota Alerts & Recovery Notifications ───────────────

function buildIdeAlertContext() {
    hydrateVaultIdentitiesIntoMemory();
    const activeEmail = cachedUserInfo?.email?.trim() || currentAccountEmail || '';
    const activeName = cachedUserInfo?.name?.trim() || '';
    const activeTier = [cachedUserInfo?.userTierName, cachedUserInfo?.planName].filter(Boolean).join(' · ');
    const isCustomActive = isCustomModel(currentUsage?.model, currentUsage?.modelDisplayName);
    return collectQuotaAlertObservations({
        activeEmail,
        activeName,
        activeTier,
        isCustomModelActive: isCustomActive,
        quotaSummary: cachedQuotaSummary,
        externalProviders: lastExternalProviders,
        accountSnapshots: accountSnapshots.values(),
        identityMap: secretAccountIdentities,
        resolveStableAccountId: (e) => {
            const stable = resolveStableAccountId(e);
            return stable && !stable.includes('@') ? stable : toZeroPiiAccountKey(e);
        },
    });
}

function getIdeQuotaAlerts(options?: { privacyMasked?: boolean }): ActiveQuotaAlertBannerItem[] {
    const stateDir = getIdeAlertStateDir();
    if (!stateDir) { return lastQuotaAlerts; }
    const ctx = buildIdeAlertContext();
    return readActiveQuotaAlertBanners({
        stateDir,
        identityMap: ctx.identityMap,
        liveAccountIds: ctx.liveAccountIds,
        privacyMasked: options?.privacyMasked ?? true,
        nowMs: Date.now(),
    });
}

function acknowledgeIdeQuotaAlert(alertKey: string, stage?: AckableQuotaAlertStage): boolean {
    const stateDir = getIdeAlertStateDir();
    if (!stateDir || !alertKey) { return false; }
    const ok = acknowledgeQuotaAlert({ stateDir, alertKey, stage, nowMs: Date.now() });
    const ctx = buildIdeAlertContext();
    lastQuotaAlerts = readActiveQuotaAlertBanners({
        stateDir,
        identityMap: ctx.identityMap,
        liveAccountIds: ctx.liveAccountIds,
        privacyMasked: false,
        nowMs: Date.now(),
    });
    if (ok && !disposed && isMonitorPanelVisible()) {
        updateMonitorPanel(makePanelPayload());
    }
    return ok;
}

function evaluateIdeWeeklyQuotaAlerts(nowMs = Date.now()): void {
    const stateDir = getIdeAlertStateDir();
    if (!stateDir) { return; }
    const cfg = vscode.workspace.getConfiguration('anticlaudex');
    const alertsEnabled = cfg.get<number>('quotaNotificationThreshold', 20) > 0;
    const ctx = buildIdeAlertContext();
    const prevSig = JSON.stringify(lastQuotaAlerts.map(a => `${a.alertKey}:${a.kind}:${a.stage ?? ''}`));
    const res = evaluateAndClaimQuotaAlerts({
        stateDir,
        surface: 'ide',
        observations: ctx.observations,
        identityMap: ctx.identityMap,
        privacyMasked: false,
        nowMs,
    });
    lastQuotaAlerts = res.activeAlerts;
    const nextSig = JSON.stringify(lastQuotaAlerts.map(a => `${a.alertKey}:${a.kind}:${a.stage ?? ''}`));
    if (prevSig !== nextSig && !disposed && isMonitorPanelVisible()) {
        updateMonitorPanel(makePanelPayload());
    }

    if (!alertsEnabled || res.lockContended) { return; }

    if (typeof vscode.window?.showWarningMessage === 'function') {
        for (const notice of res.dropNotices) {
            const msg = formatQuotaDropNotificationMessage(notice, ctx.identityMap);
            const ackLabel = 'Acknowledge';
            const openMonitorLabel = 'Open Monitor';
            void vscode.window.showWarningMessage(msg, ackLabel, openMonitorLabel).then(choice => {
                if (choice === ackLabel) {
                    acknowledgeIdeQuotaAlert(notice.alertKey, notice.stage);
                } else if (choice === openMonitorLabel) {
                    void vscode.commands.executeCommand('anticlaudex.showDetails');
                }
            });
            log(`[QuotaAlert] Drop alert (${notice.stage}): ${notice.networkLabel} -> ${Math.round(notice.remainingPercent)}%`);
        }
    }

    if (typeof vscode.window?.showInformationMessage === 'function') {
        for (const notice of res.recoveryNotices) {
            const msg = formatQuotaRecoveryNotificationMessage(notice, ctx.identityMap);
            const ackLabel = 'Acknowledge';
            const viewAccountsLabel = 'View Accounts';
            void vscode.window.showInformationMessage(msg, ackLabel, viewAccountsLabel).then(choice => {
                if (choice === ackLabel) {
                    acknowledgeIdeQuotaAlert(notice.alertKey);
                } else if (choice === viewAccountsLabel) {
                    acknowledgeIdeQuotaAlert(notice.alertKey);
                    void vscode.commands.executeCommand(MONITOR_COMMAND, { tab: 'overview', openAccountPopover: true });
                }
            });
            log(`[QuotaAlert] Recovery alert (${notice.recoveryKind}): ${notice.networkLabel}`);
        }
    }
}

function checkQuotaNotification(_configs: import('./models').ModelConfig[]): void {
    evaluateIdeWeeklyQuotaAlerts(Date.now());
}

function checkExternalProviderQuotaResets(snapshot: MultiProviderSnapshot | null, nowMs = Date.now()): void {
    const events = externalQuotaResetTracker.check(snapshot, nowMs);
    if (events.length > 0 || externalQuotaResetTracker.consumeDirty()) {
        if (typeof durableFileGlobalState !== 'undefined') {
            durableFileGlobalState.update('externalQuotaResetState', externalQuotaResetTracker.serialize());
        }
    }
    evaluateIdeWeeklyQuotaAlerts(nowMs);
}

/**
 * Settle expired cached (non-active) account pools for GM/ledger tracking
 * and evaluate cross-window weekly quota alerts & known weekly timer resets.
 */
function checkCachedAccountResets(): void {
    const nowMs = Date.now();

    for (const snap of accountSnapshots.values()) {
        if (snap.isActive) { continue; }

        const pools = snap.resetPools || [];
        for (const pool of pools) {
            if (!pool.resetTime) { continue; }
            const resetMs = parsePositivePoolResetMs(pool.resetTime);
            if (resetMs === null) { continue; }

            const diffMs = resetMs - nowMs;
            if (diffMs > 0) { continue; }

            if (pool.hasUsage === false
                && !dailyLedger.hasActiveCallsForPool(pool.modelIds || pool.modelLabels, snap.email)) { continue; }

            const modelNames = pool.modelLabels.slice(0, 3).join(', ');
            const key = `${snap.email}:${pool.resetTime}:${pool.modelLabels.join('|')}`;
            if (notifiedAccountResets.has(key)) { continue; }

            if (gmTracker.isPoolArchived(snap.email, pool.modelIds || pool.modelLabels)) {
                notifiedAccountResets.add(key);
                log(`[ResetCheck] ${diagnosticAliasMap.aliasLabel(snap.email)} [${modelNames}]: already-archived — skipped`);
                continue;
            }

            log(`[ResetCheck]   [${modelNames}] >>> TRIGGERING archival for ${diagnosticAliasMap.aliasLabel(snap.email)}`);
            const baselinedCount = gmTracker.baselineForQuotaReset(snap.email, pool.modelIds || pool.modelLabels, pool.resetTime);
            const archivedSessions = quotaTracker.archiveExpiredSessions(snap.email, pool.modelIds || pool.modelLabels);
            const cutoffTime = resetMs;
            const settled = dailyLedger.settleForQuotaReset(pool.modelIds || pool.modelLabels, snap.email, cutoffTime);
            if (baselinedCount > 0 || archivedSessions > 0 || settled) {
                log(`[ResetCheck]   ${baselinedCount} GM calls baselined, ${archivedSessions} quota sessions archived`);
                if (settled) {
                    log(`[ResetCheck]   DailyLedger settled: ${settled.totalCalls} calls for [${settled.poolModelLabels.join(', ')}]`);
                }
                lastGMSummary = gmTracker.getDetailedSummary('readonly') || gmTracker.getCachedSummary();
                durableGlobalState.update('gmTrackerState', gmTracker.serialize());
                durableGlobalState.update('dailyLedgerState', dailyLedger.serialize());
                persistGMSummaryToFile(lastGMSummary);
                syncStatusBarTelemetry(true);
            } else {
                log(`[ResetCheck]   baselineForQuotaReset returned 0 — no calls to archive`);
            }
            notifiedAccountResets.add(key);
        }
    }

    evaluateIdeWeeklyQuotaAlerts(nowMs);
}


function getStorageDiagnostics(): StorageDiagnostics {
    const stateFilePath = durableState.getFilePath();
    const stateFileExists = durableState.exists();
    let stateFileSizeBytes = 0;
    try {
        stateFileSizeBytes = stateFileExists ? fs.statSync(stateFilePath).size : 0;
    } catch { /* ignore stat errors */ }

    return {
        stateFilePath,
        stateFileExists,
        stateFileSizeBytes,
        stateFileOpenWarnBytes: LARGE_STATE_FILE_WARN_BYTES,
        calendarDayCount: dailyStore?.totalDays || 0,
    };
}

function log(message: string): void {
    if (!outputChannel) { return; }
    const timestamp = localIsoTimestamp(new Date());
    outputChannel.appendLine(`[${timestamp}] ${message}`);
}

// ─── Workspace Detection ──────────────────────────────────────────────────────

function getWorkspaceNormOptions(): NormalizeWorkspaceUriOptions {
    const wslDistro = process.env.WSL_DISTRO_NAME?.trim() || undefined;
    return {
        platform: process.platform,
        ...(wslDistro ? { wslDistro } : {}),
    };
}

function buildWorkspaceSignature(
    uris: readonly string[],
    normOpts: NormalizeWorkspaceUriOptions = getWorkspaceNormOptions(),
): string {
    return JSON.stringify(canonicalWorkspaceRoots(uris, normOpts));
}

/** Collect all active workspace folder URIs in this IDE window (multi-root aware). */
export function getWorkspaceUris(): string[] {
    const folders = vscode.workspace.workspaceFolders;
    if (!folders || folders.length === 0) {
        return [];
    }
    const uris: string[] = [];
    for (const folder of folders) {
        const uri = folder?.uri?.toString?.();
        if (!uri) { return []; }
        if (!uris.includes(uri)) {
            if (uri.startsWith('vscode-remote://')) {
                log(`Remote workspace detected`);
            }
            uris.push(uri);
        }
    }
    return uris;
}

function getWorkspaceUri(): string | undefined {
    return getWorkspaceUris()[0];
}
