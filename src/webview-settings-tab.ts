// ─── Settings Tab Content Builder ────────────────────────────────────────────
// Builds HTML for the "Settings" tab: storage diagnostics, App Ambient Overlays
// (Opt-In CDP), Updates & Release Checks, Cost/Currency/History, quota threshold,
// polling, collapsible IDE status bar toggles, advanced display, zoom, and panel prefs.
//
// Pure Node/TypeScript safe: ZERO top-level `vscode` import so Antigravity App
// Sidecar and pure Node tests can render Settings without VS Code.

import { getLanguage, t, tHtml, escapeHtml } from './i18n-core';
import { PARTITION_VISUAL_META, renderPatternSwatchSvgHtml } from './core/svg-print-patterns';
import type { ModelConfig } from './models';
import { parseTooltipDensity } from './tooltip-budget';
import {
    CURRENCY_CODES,
    CURRENCY_PRESETS,
    SUPPORTED_DISPLAY_CURRENCIES,
    normalizeCurrencyCode,
    resolveAppCurrencyConfig,
    type CurrencyCode,
} from './core/currency';
import {
    normalizeSubscriptionPlanId,
    SUBSCRIPTION_PLAN_PRESET_ORDER,
    SUBSCRIPTION_PLAN_PRESETS,
    type SubscriptionPlanPresetId,
} from './core/pricing-validation';
import { resolveRuntimeVersion } from './core/version';
import type { ContextDisplayBasis, SpeedDisplayMode } from './core/context-display';
import type { QuotaDirectionMode, QuotaWindowMode } from './quota-runway';
import {
    type DisplayCurrencyCode as BaseDisplayCurrencyCode,
    type OrchestratorPricingMode,
} from './durable-state';
import type { AppSettingsWithV118, CdpDiagnosticCode, CdpLauncherStatus, CdpStatus } from './app/sidecar-types';
import type { ClaudeBridgeInstallStatus, DashboardProviderFilter, MultiProviderSnapshot } from './providers/types';
import {
    DEFAULT_MASKED_GLOBAL_RULES_PATH,
    GLOBAL_RULES_CANDIDATE_PATHS,
    GLOBAL_RULES_MAX_BYTES,
    GLOBAL_RULES_OPAQUE_HANDLES,
    READONLY_REPO_AGENTS_LABEL,
    getGlobalRulesOpaqueHandle,
    getMaskedGlobalRulesPath,
    type GlobalRulesStatus,
} from './global-rules';
import { ICON } from './webview-icons';
import { esc, formatFileSize, richTipBiAttrs as stgRichTipAttrs } from './webview-helpers';
import { buildClaudeUsageApiSettingsHtml } from './webview-claude-usage-api';

export interface StorageDiagnostics {
    stateFilePath: string;
    stateFileExists: boolean;
    stateFileSizeBytes: number;
    stateFileOpenWarnBytes: number;
    calendarDayCount: number;
}

export interface PanelHintPreferences {
    showTabScrollHint: boolean;
    showScrollbar: boolean;
    showEndOfContent: boolean;
}

export interface UpdateStatusView {
    currentVersion?: string;
    latestVersion?: string | null;
    updateAvailable?: boolean;
    hasUpdate?: boolean;
    status?: 'idle' | 'checking' | 'update_available' | 'up_to_date' | 'not_modified' | 'throttled' | 'error' | 'applying' | 'applied';
    checkedAt?: number | null;
    releaseUrl?: string | null;
    releaseNotesSummary?: string | null;
    error?: string | null;
    requiresReload?: boolean;
}

export interface MonitorDocumentSettings {
    pollingInterval: number;
    quotaNotificationThreshold: number;
    showContext: boolean;
    showQuota: boolean;
    showResetCountdown: boolean;
    showAiCredits: boolean;
    showSpeed: boolean;
    showCacheHit: boolean;
    showSessionCost: boolean;
    tooltipDensity: 'auto' | 'compact' | 'full';
    showModelInternalId: boolean;
    maxRecentSteps?: number;
    maxArchives?: number;
    lockToMainAgent?: boolean;
    // v1.17.6 optional settings (100% backward-compatible with v1.17.5 callers)
    appComposerRingEnabled?: boolean;
    appTopBarEnabled?: boolean;
    showNativeHudBar?: boolean;
    orchestratorPricingMode?: OrchestratorPricingMode;
    displayCurrency?: BaseDisplayCurrencyCode;
    customFxRate?: number | null;
    customFxCurrency?: CurrencyCode | null;
    subscriptionPlan?: SubscriptionPlanPresetId;
    subscriptionMonthlyFee?: number | null;
    subscriptionCurrency?: BaseDisplayCurrencyCode;
    calendarRetentionDays?: number;
    autoCheckUpdates?: boolean;
    activityMaxRecentSteps?: number;
    activityMaxArchives?: number;
    // v1.18 optional settings
    contextPctBasis?: ContextDisplayBasis;
    speedMetricMode?: SpeedDisplayMode;
    quotaWindowMode?: QuotaWindowMode;
    quotaDirectionMode?: QuotaDirectionMode;
    appShowNativeHudBar?: boolean;
    ideShowNativeHudBar?: boolean;
    nativeHudAutoHideOnOverview?: boolean;
    cdpOverlayFontSize?: 'compact' | 'normal' | 'large';
    cdpOverlayHighContrast?: boolean;
    appOnboardingDismissed?: boolean;
    // v1.18.4 optional settings
    showQuotaValue?: boolean;
    showPanelHoverTooltips?: boolean;
    // v2.0 optional settings
    composerRingSize?: 'compact' | 'normal' | 'large' | 'xlarge';
    themeMode?: 'auto' | 'paper' | 'ink' | 'light' | 'dark';
    autoThemePair?: 'paper-ink' | 'light-dark';
    a11yPatternOverlay?: boolean;
    copyRegister?: 'plain' | 'technical';
    contextWarnPct?: number;
    contextCriticalPct?: number;
    // Multi-provider local telemetry
    enableClaudeCode?: boolean;
    enableCodex?: boolean;
    claudeUsageApiEnabled?: boolean;
    claudeHomeDir?: string;
    codexHomeDir?: string;
    dashboardProviderFilter?: DashboardProviderFilter;
    externalProviders?: MultiProviderSnapshot | null;
}

export type ComposerRingSizePreset = 'compact' | 'normal' | 'large' | 'xlarge';

export const COMPOSER_RING_SIZE_PX_MAP: Readonly<Record<ComposerRingSizePreset, 26 | 28 | 30 | 32>> = {
    compact: 26,
    normal: 28,
    large: 30,
    xlarge: 32,
};

export const CONSENT_STRIPPED_BACKUP_KEYS = [
    'appTopBarEnabled',
    'appComposerRingEnabled',
    'cdpTopBarDensity',
] as const;

/**
 * Strips machine-local CDP / overlay auto-attach consent flags from portable settings
 * backups on both Export and Import (`PRD §5.9` / `TOS-08`).
 */
export function sanitizePortableSettingsBackup(
    rawPayload: Readonly<Record<string, unknown>>,
): { sanitized: Record<string, unknown>; strippedKeys: string[] } {
    const sanitized: Record<string, unknown> = {};
    const strippedKeys: string[] = [];
    const stripExact = new Set<string>(CONSENT_STRIPPED_BACKUP_KEYS);

    for (const [k, v] of Object.entries(rawPayload || {})) {
        if (stripExact.has(k) || /^cdpOverlay/i.test(k)) {
            strippedKeys.push(k);
            continue;
        }
        sanitized[k] = v;
    }
    return { sanitized, strippedKeys };
}

export type MonitorDocumentSettingsInput = Partial<Omit<MonitorDocumentSettings, 'displayCurrency' | 'subscriptionCurrency'>> & {
    displayCurrency?: CurrencyCode | BaseDisplayCurrencyCode;
    subscriptionCurrency?: CurrencyCode | BaseDisplayCurrencyCode;
};

export interface SettingsTabOptions {
    settings?: MonitorDocumentSettingsInput;
    appSettings?: Partial<AppSettingsWithV118>;
    surface?: 'ide' | 'app-sidecar' | 'app';
    zoomLevel?: number;
    version?: string;
    buildId?: string;
    sidecarLivenessState?: 'healthy' | 'wedged' | 'unknown';
    mixedVersionPeerDetected?: boolean;
    orphanBucketCount?: number;
    ideGlobalStateMode?: 'active' | 'deferred_coexistence';
    cdpStatus?: CdpStatus | null;
    updateStatus?: UpdateStatusView | null;
    globalRules?: GlobalRulesStatus | null;
    includeRepoRulesReference?: boolean;
    privacyMasked?: boolean;
    externalProviders?: MultiProviderSnapshot | null;
    claudeBridgeStatus?: ClaudeBridgeInstallStatus | null;
}

export const DEFAULT_MONITOR_DOCUMENT_SETTINGS: MonitorDocumentSettings = {
    pollingInterval: 5,
    quotaNotificationThreshold: 20,
    showContext: true,
    showQuota: true,
    showResetCountdown: true,
    showAiCredits: true,
    showSpeed: false,
    showCacheHit: false,
    showSessionCost: false,
    tooltipDensity: 'auto',
    showModelInternalId: false,
    maxRecentSteps: 100,
    maxArchives: 20,
    lockToMainAgent: false,
    appComposerRingEnabled: false,
    appTopBarEnabled: false,
    showNativeHudBar: true,
    orchestratorPricingMode: 'mapped',
    displayCurrency: 'USD',
    customFxRate: null,
    subscriptionPlan: 'none',
    subscriptionMonthlyFee: null,
    subscriptionCurrency: 'USD',
    calendarRetentionDays: 400,
    autoCheckUpdates: true,
    activityMaxRecentSteps: 100,
    activityMaxArchives: 20,
    showQuotaValue: false,
    showPanelHoverTooltips: true,
    themeMode: 'light',
    autoThemePair: 'light-dark',
    a11yPatternOverlay: false,
    copyRegister: 'plain',
};

function clampNumber(value: unknown, fallback: number, min: number, max: number): number {
    const n = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(n)) { return fallback; }
    return Math.min(Math.max(Math.round(n), min), max);
}

function normalizeCurrency(value: unknown, fallback: CurrencyCode = 'USD'): CurrencyCode {
    if (typeof value !== 'string') { return fallback; }
    const upper = value.trim().toUpperCase();
    return (SUPPORTED_DISPLAY_CURRENCIES as readonly string[]).includes(upper)
        ? normalizeCurrencyCode(upper, fallback)
        : fallback;
}

function normalizeNullablePositive(value: unknown, allowZero = false): number | null {
    if (value === null || value === undefined || value === '') { return null; }
    const n = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(n)) { return null; }
    if (allowZero ? n < 0 : n <= 0) { return null; }
    return n;
}

function normalizeSubscriptionPlan(
    rawPlan: unknown,
    monthlyFee: number | null,
): SubscriptionPlanPresetId {
    return normalizeSubscriptionPlanId(rawPlan, monthlyFee);
}

/** Normalize partial plain settings into a complete, bounds-checked settings object. */
export function normalizeMonitorDocumentSettings(
    partial?: MonitorDocumentSettingsInput | null,
): MonitorDocumentSettings {
    const src = partial ?? {};
    const maxRecentSteps = src.activityMaxRecentSteps !== undefined
        ? clampNumber(src.activityMaxRecentSteps, 100, 10, 500)
        : (src.maxRecentSteps !== undefined
            ? clampNumber(src.maxRecentSteps, 100, 10, 500)
            : DEFAULT_MONITOR_DOCUMENT_SETTINGS.maxRecentSteps!);
    const maxArchives = src.activityMaxArchives !== undefined
        ? clampNumber(src.activityMaxArchives, 20, 1, 100)
        : (src.maxArchives !== undefined
            ? clampNumber(src.maxArchives, 20, 1, 100)
            : DEFAULT_MONITOR_DOCUMENT_SETTINGS.maxArchives!);
    const subscriptionMonthlyFee = normalizeNullablePositive(src.subscriptionMonthlyFee, true);
    const subscriptionPlan = normalizeSubscriptionPlan(src.subscriptionPlan, subscriptionMonthlyFee);

    return {
        pollingInterval: clampNumber(src.pollingInterval, DEFAULT_MONITOR_DOCUMENT_SETTINGS.pollingInterval, 1, 60),
        quotaNotificationThreshold: clampNumber(src.quotaNotificationThreshold, DEFAULT_MONITOR_DOCUMENT_SETTINGS.quotaNotificationThreshold, 0, 99),
        showContext: src.showContext ?? DEFAULT_MONITOR_DOCUMENT_SETTINGS.showContext,
        showQuota: src.showQuota ?? DEFAULT_MONITOR_DOCUMENT_SETTINGS.showQuota,
        showResetCountdown: src.showResetCountdown ?? DEFAULT_MONITOR_DOCUMENT_SETTINGS.showResetCountdown,
        showAiCredits: src.showAiCredits ?? DEFAULT_MONITOR_DOCUMENT_SETTINGS.showAiCredits,
        showSpeed: src.showSpeed ?? DEFAULT_MONITOR_DOCUMENT_SETTINGS.showSpeed,
        showCacheHit: src.showCacheHit ?? DEFAULT_MONITOR_DOCUMENT_SETTINGS.showCacheHit,
        showSessionCost: src.showSessionCost ?? DEFAULT_MONITOR_DOCUMENT_SETTINGS.showSessionCost,
        tooltipDensity: parseTooltipDensity(src.tooltipDensity ?? DEFAULT_MONITOR_DOCUMENT_SETTINGS.tooltipDensity),
        showModelInternalId: src.showModelInternalId ?? DEFAULT_MONITOR_DOCUMENT_SETTINGS.showModelInternalId,
        maxRecentSteps,
        maxArchives,
        lockToMainAgent: src.lockToMainAgent ?? DEFAULT_MONITOR_DOCUMENT_SETTINGS.lockToMainAgent,
        appComposerRingEnabled: typeof src.appComposerRingEnabled === 'boolean'
            ? src.appComposerRingEnabled
            : DEFAULT_MONITOR_DOCUMENT_SETTINGS.appComposerRingEnabled,
        appTopBarEnabled: typeof src.appTopBarEnabled === 'boolean'
            ? src.appTopBarEnabled
            : DEFAULT_MONITOR_DOCUMENT_SETTINGS.appTopBarEnabled,
        showNativeHudBar: typeof src.showNativeHudBar === 'boolean'
            ? src.showNativeHudBar
            : undefined,
        orchestratorPricingMode: src.orchestratorPricingMode === 'strict' ? 'strict' : 'mapped',
        displayCurrency: normalizeCurrency(src.displayCurrency, 'USD') as unknown as BaseDisplayCurrencyCode,
        customFxRate: normalizeNullablePositive(src.customFxRate, false),
        customFxCurrency: src.customFxCurrency ? normalizeCurrency(src.customFxCurrency, 'USD') : null,
        subscriptionPlan,
        subscriptionMonthlyFee,
        subscriptionCurrency: normalizeCurrency(src.subscriptionCurrency, 'USD') as unknown as BaseDisplayCurrencyCode,
        calendarRetentionDays: clampNumber(src.calendarRetentionDays, DEFAULT_MONITOR_DOCUMENT_SETTINGS.calendarRetentionDays!, 30, 3650),
        autoCheckUpdates: typeof src.autoCheckUpdates === 'boolean'
            ? src.autoCheckUpdates
            : DEFAULT_MONITOR_DOCUMENT_SETTINGS.autoCheckUpdates,
        activityMaxRecentSteps: maxRecentSteps,
        activityMaxArchives: maxArchives,
        ...(src.contextPctBasis === 'compaction' || src.contextPctBasis === 'native'
            ? { contextPctBasis: src.contextPctBasis }
            : {}),
        ...(src.speedMetricMode === 'decode' || src.speedMetricMode === 'e2e'
            ? { speedMetricMode: src.speedMetricMode }
            : {}),
        ...(src.quotaWindowMode === '5h' || src.quotaWindowMode === '7d' || src.quotaWindowMode === 'tightest'
            ? { quotaWindowMode: src.quotaWindowMode }
            : {}),
        ...(src.quotaDirectionMode === 'remaining' || src.quotaDirectionMode === 'used'
            ? { quotaDirectionMode: src.quotaDirectionMode }
            : {}),
        ...(typeof src.appShowNativeHudBar === 'boolean'
            ? { appShowNativeHudBar: src.appShowNativeHudBar }
            : {}),
        ...(typeof src.ideShowNativeHudBar === 'boolean'
            ? { ideShowNativeHudBar: src.ideShowNativeHudBar }
            : {}),
        ...(typeof src.nativeHudAutoHideOnOverview === 'boolean'
            ? { nativeHudAutoHideOnOverview: src.nativeHudAutoHideOnOverview }
            : {}),
        ...(src.cdpOverlayFontSize === 'compact' || src.cdpOverlayFontSize === 'normal' || src.cdpOverlayFontSize === 'large'
            ? { cdpOverlayFontSize: src.cdpOverlayFontSize }
            : {}),
        ...(typeof src.cdpOverlayHighContrast === 'boolean'
            ? { cdpOverlayHighContrast: src.cdpOverlayHighContrast }
            : {}),
        ...(typeof src.appOnboardingDismissed === 'boolean'
            ? { appOnboardingDismissed: src.appOnboardingDismissed }
            : {}),
        ...(typeof src.showQuotaValue === 'boolean'
            ? { showQuotaValue: src.showQuotaValue }
            : {}),
        showPanelHoverTooltips: src.showPanelHoverTooltips !== false,
        ...(src.composerRingSize === 'compact' || src.composerRingSize === 'normal' || src.composerRingSize === 'large' || src.composerRingSize === 'xlarge'
            ? { composerRingSize: src.composerRingSize }
            : {}),
        themeMode: src.themeMode === 'auto' || src.themeMode === 'paper' || src.themeMode === 'ink' || src.themeMode === 'light' || src.themeMode === 'dark'
            ? src.themeMode : DEFAULT_MONITOR_DOCUMENT_SETTINGS.themeMode,
        ...(src.autoThemePair === 'paper-ink' || src.autoThemePair === 'light-dark'
            ? { autoThemePair: src.autoThemePair }
            : {}),
        ...(typeof src.a11yPatternOverlay === 'boolean'
            ? { a11yPatternOverlay: src.a11yPatternOverlay }
            : {}),
        ...(src.copyRegister === 'plain' || src.copyRegister === 'technical'
            ? { copyRegister: src.copyRegister }
            : {}),
        ...(src.contextWarnPct !== undefined
            ? { contextWarnPct: clampNumber(src.contextWarnPct, 65, 40, 95) }
            : {}),
        ...(src.contextCriticalPct !== undefined
            ? { contextCriticalPct: clampNumber(src.contextCriticalPct, 85, 50, 99) }
            : {}),
    };
}

let hostSettingsProvider: (() => Partial<MonitorDocumentSettings>) | null = null;

/**
 * Register a host-specific settings reader (e.g. VS Code `workspace.getConfiguration`)
 * used when `buildSettingsContent` is invoked without explicit `options.settings`.
 * Keeps `webview-settings-tab.ts` 100% pure Node/TypeScript with zero `vscode` imports.
 */
export function registerSettingsProvider(
    provider: (() => Partial<MonitorDocumentSettings>) | null,
): void {
    hostSettingsProvider = provider;
}

/**
 * Lazy optional VS Code configuration reader — used only when `settings` is
 * omitted by legacy IDE callers/tests. Never fails in pure Node / App Sidecar.
 */
function readOptionalVsCodeSettings(): Partial<MonitorDocumentSettings> {
    if (hostSettingsProvider) {
        try {
            return hostSettingsProvider() || {};
        } catch {
            return {};
        }
    }
    try {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const vscodeApi = require('vscode') as {
            workspace?: {
                getConfiguration?: (section: string) => {
                    get<T>(key: string, defaultValue: T): T;
                };
            };
        };
        const cfg = vscodeApi?.workspace?.getConfiguration?.('anticlaudex');
        if (!cfg) { return {}; }
        return {
            pollingInterval: cfg.get<number>('pollingInterval', 5),
            quotaNotificationThreshold: cfg.get<number>('quotaNotificationThreshold', 20),
            showContext: cfg.get<boolean>('statusBar.showContext', true),
            showQuota: cfg.get<boolean>('statusBar.showQuota', true),
            showResetCountdown: cfg.get<boolean>('statusBar.showResetCountdown', true),
            showAiCredits: cfg.get<boolean>('statusBar.showAiCredits', true),
            showSpeed: cfg.get<boolean>('statusBar.showSpeed', false),
            showCacheHit: cfg.get<boolean>('statusBar.showCacheHit', false),
            showSessionCost: cfg.get<boolean>('statusBar.showSessionCost', false),
            tooltipDensity: parseTooltipDensity(cfg.get<string>('statusBar.tooltipDensity', 'auto')),
            showModelInternalId: cfg.get<boolean>('showModelInternalId', false),
            maxRecentSteps: cfg.get<number>('activity.maxRecentSteps', 100),
            maxArchives: cfg.get<number>('activity.maxArchives', 20),
            lockToMainAgent: cfg.get<boolean>('lockToMainAgent', false),
            showPanelHoverTooltips: cfg.get<boolean>('showPanelHoverTooltips', true),
            themeMode: cfg.get('themeMode', DEFAULT_MONITOR_DOCUMENT_SETTINGS.themeMode),
            autoThemePair: cfg.get('autoThemePair', 'light-dark'),
            a11yPatternOverlay: cfg.get('a11yPatternOverlay', false),
            copyRegister: cfg.get('copyRegister', 'plain'),
        };
    } catch {
        return {};
    }
}

function resolveCdpDiagnosticCode(
    cdpStatus: CdpStatus | null | undefined,
    composerEnabled: boolean,
    topBarEnabled: boolean,
): CdpDiagnosticCode {
    if (cdpStatus?.diagnosticCode) {
        return cdpStatus.diagnosticCode;
    }
    const anyEnabled = composerEnabled || topBarEnabled;
    const state = cdpStatus?.state ?? (anyEnabled ? 'cdp_unavailable' : 'disabled');
    if (state === 'connected') { return 'connected'; }
    if (state === 'probing') { return 'probing'; }
    if (state === 'error') { return 'ws_error'; }
    if (state === 'cdp_unavailable') { return 'missing_port_file'; }
    return 'disabled';
}

const STG_SHARED_RAW = `cdpProbingText\tChecking…
cdpConnectedText\tConnected
cdpErrorText\tCDP Error
cdpInactiveText\tCDP Inactive
cdpDisabledText\tDisabled
cdpDiagProbingText\tChecking Antigravity App CDP connection…
cdpLauncherInstalledText\tInstalled
cdpLauncherNotInstalledText\tNot created
cdpLauncherCreateBtnText\tCreate Persistent Launcher
cdpLauncherRecreateBtnText\tRecreate Launcher
cdpLauncherRevealDarwinText\tReveal in Finder
cdpLauncherRevealWinText\tShow in Explorer
cdpLauncherRevealLinuxText\tOpen Folder
updateAvailablePillTpl\tUpdate available: {ver}
upToDatePillTpl\tUp to date ({ver})
currentVerPillTpl\tCurrent {ver}
aboutReadyText\tReady
aboutUpToDatePlainText\tUp to date
checkFailedText\tCheck failed
updateTipTitleAvailable\tUpdate Available
updateTipTitleError\tUpdate Check Failed
updateTipTitleOk\tPlugin Up to Date
updateTipTitleIdle\tVersion Check Status
updateTipBodyAvailableTpl\tRelease {ver} is available on GitHub Releases.
updateTipMetaAvailable\tClick "Upgrade Now" (App) or update from Open VSX (IDE).
updateTipBodyErrorFallback\tUnable to query GitHub Releases.
updateTipMetaError\tCheck network/proxy and retry.
updateTipBodyOk\tRunning the latest published version.
updateTipBodyIdle\tClick "Check for Updates" to check GitHub Releases.
cdpPillTipTitle\tDesktop Overlays (CDP) Status
cdpPillTipConnectedFallback\tConnected via local CDP port.
cdpPillTipProbingBody\tChecking local CDP debugging port.
cdpPillTipInactiveBody\tRunning without --remote-debugging-port=0. Launch via "Antigravity (CDP)" and click Recheck CDP.
cdpPillTipDisabledBody\tOptional desktop overlays are turned off.
cdpPillTipErrorFallback\tFailed to attach to local CDP target.
cdpPillTipMeta\tCore panel and in-panel HUD work natively without CDP.
tabHintEnabledText\tAuto Hint Enabled
tabHintDisabledText\tAuto Hint Disabled
grLoadEditBtnText\tLoad / Edit
grReloadBtnText\tReload
grTooLargeText\tExceeds 200 KiB limit — use Open File.
grTooLargePillText\tToo Large
grInvalidPathText\tInvalid Path
grSymlinkErrorText\tRefused: the rules file or its configuration directory is a symlink.
grMissingText\tMissing
grUnloadedPlaceholderText\tClick "Load / Edit" to load the global rules file.
grEditablePlaceholderText\tWrite global rules, then click Save…`;

export const STG_SHARED: Readonly<Record<string, string>> = Object.fromEntries(
    STG_SHARED_RAW.split('\n').map(l => {
        const [k, en] = l.split('\t');
        return [k, en];
    }),
);

const sBi = (k: string): string => STG_SHARED[k];
const sHtml = (k: string): string => escapeHtml(STG_SHARED[k]);

function buildCdpStatusPillHtml(
    cdpStatus: CdpStatus | null | undefined,
    composerEnabled: boolean,
    topBarEnabled: boolean,
): string {
    const anyEnabled = composerEnabled || topBarEnabled;
    const state = cdpStatus?.state ?? (anyEnabled ? 'cdp_unavailable' : 'disabled');
    const diagCode = resolveCdpDiagnosticCode(cdpStatus, composerEnabled, topBarEnabled);
    const title = sBi('cdpPillTipTitle');
    const meta = diagCode && state !== 'connected' && state !== 'probing' && state !== 'disabled'
        ? `${diagCode} · ${sBi('cdpPillTipMeta')}`
        : sBi('cdpPillTipMeta');
    const tipAttrs = (body: string) =>
        ` data-popover-key="settings-cdp-status-pill" data-tip-title="${esc(title)}" data-tip-body="${esc(body)}" data-tip-meta="${esc(meta)}"`;
    if (state === 'connected') {
        const portPart = typeof cdpStatus?.discoveredPort === 'number' ? `:${cdpStatus.discoveredPort}` : '';
        const targetInfo = cdpStatus?.targetTitle
            ? `${cdpStatus.targetTitle}${portPart ? ` (${portPart})` : ''}`
            : (portPart ? `CDP ${portPart}` : sBi('cdpPillTipConnectedFallback'));
        return `<span class="stg-status-pill is-connected" id="cdpStatusPill" data-cdp-state="connected" data-cdp-diagnostic="${esc(diagCode)}"${tipAttrs(targetInfo)}>${sHtml('cdpConnectedText')}</span>`;
    }
    if (state === 'probing') {
        return `<span class="stg-status-pill" id="cdpStatusPill" data-cdp-state="probing" data-cdp-diagnostic="probing"${tipAttrs(sBi('cdpPillTipProbingBody'))}>${sHtml('cdpProbingText')}</span>`;
    }
    if (state === 'error') {
        const errBody = cdpStatus?.errorMessage?.trim() || sBi('cdpPillTipErrorFallback');
        return `<span class="stg-status-pill is-error" id="cdpStatusPill" data-cdp-state="error" data-cdp-diagnostic="${esc(diagCode)}"${tipAttrs(errBody)}>${sHtml('cdpErrorText')}</span>`;
    }
    if (state === 'cdp_unavailable') {
        return `<span class="stg-status-pill is-inactive" id="cdpStatusPill" data-cdp-state="cdp_unavailable" data-cdp-diagnostic="${esc(diagCode)}"${tipAttrs(sBi('cdpPillTipInactiveBody'))}>${sHtml('cdpInactiveText')}</span>`;
    }
    return `<span class="stg-status-pill is-disabled" id="cdpStatusPill" data-cdp-state="disabled" data-cdp-diagnostic="disabled"${tipAttrs(sBi('cdpPillTipDisabledBody'))}>${sHtml('cdpDisabledText')}</span>`;
}

function getRevealLauncherKey(platform?: string): string {
    if (platform === 'win32') { return 'cdpLauncherRevealWinText'; }
    if (platform === 'linux') { return 'cdpLauncherRevealLinuxText'; }
    return 'cdpLauncherRevealDarwinText';
}

const CDP_DIAG_RAW = `stepsEn\tStep 1: click "Create Persistent Launcher" below. Step 2: launch from "Antigravity (CDP)" (original icon untouched), then click Recheck CDP.
instPrefixEn\tPersistent launcher is ready, but this session lacks --remote-debugging-port=0. Launch from 
darwinTailEn\t"Antigravity (CDP)" ("Reveal in Finder" below and drag into Dock — never "Keep in Dock" on running icon)
winTailEn\tdirect "Antigravity (CDP)" shortcut (right-click to Pin to Taskbar, or "Show in Explorer" below)
linuxTailEn\t"Antigravity (CDP)" app launcher entry (pin to Ubuntu Dock, or "Open Folder" below)
connectedEn\tConnected to Antigravity Hub{port}{title}.
unreachableEn\tDevToolsActivePort{port} unreachable (stale). Quit Antigravity, relaunch with --remote-debugging-port=0, then click Recheck CDP.
noHubEn\tCDP port{port} open, but no Hub window target found. Open a workspace window and click Recheck CDP.
wsErrorEn\tCDP WebSocket failed{err}. Click Recheck CDP or relaunch with --remote-debugging-port=0.
evalErrorEn\tConnected to Hub, but overlay injection failed{err}. Click Recheck CDP after loading.
missingPrefixEn\tDevToolsActivePort not found — 
hostMissingPrefixEn\tAntigravity App lacks --remote-debugging-port=0 (or relaunched within ~5s after Cmd+Q). `;

export const CDP_DIAG_SHARED: Readonly<Record<string, string>> = Object.fromEntries(
    CDP_DIAG_RAW.split('\n').map(l => {
        const i = l.indexOf('\t');
        return [l.slice(0, i), l.slice(i + 1)];
    }),
);

function buildCdpDiagnosticHintHtml(
    cdpStatus: CdpStatus | null | undefined,
    composerEnabled: boolean,
    topBarEnabled: boolean,
    activePlatform?: string,
): string {
    const anyEnabled = composerEnabled || topBarEnabled;
    const state = cdpStatus?.state ?? (anyEnabled ? 'cdp_unavailable' : 'disabled');
    const diagCode = resolveCdpDiagnosticCode(cdpStatus, composerEnabled, topBarEnabled);
    if (state === 'disabled' || diagCode === 'disabled') {
        return `<div class="stg-diagnostic-hint" id="cdpDiagnosticHint" data-cdp-diagnostic="disabled" role="status" hidden></div>`;
    }
    if (state === 'probing' || diagCode === 'probing') {
        return `<div class="stg-diagnostic-hint" id="cdpDiagnosticHint" data-cdp-diagnostic="probing" role="status">${sHtml('cdpDiagProbingText')}</div>`;
    }
    const portEn = typeof cdpStatus?.discoveredPort === 'number' ? ` (port ${cdpStatus.discoveredPort})` : '';
    const titleSuffix = cdpStatus?.targetTitle ? ` — ${cdpStatus.targetTitle}` : '';
    const errEn = cdpStatus?.errorMessage ? `: ${cdpStatus.errorMessage}` : '';
    const launcherInstalled = Boolean(cdpStatus?.launcherStatus?.installed);
    const resolvedPlatform = cdpStatus?.launcherStatus?.platform || activePlatform || cdpStatus?.platformGuide?.platform || 'darwin';
    const d = CDP_DIAG_SHARED;
    const fill = (tpl: string, port: string, err: string) =>
        tpl.replace('{port}', () => port).replace('{title}', () => titleSuffix).replace('{err}', () => err);

    const buildInstalledLauncherHint = (prefixEn: string): string => {
        const tailEn = resolvedPlatform === 'win32' ? d.winTailEn : resolvedPlatform === 'linux' ? d.linuxTailEn : d.darwinTailEn;
        return escapeHtml(`${prefixEn}${d.instPrefixEn}${tailEn}, then click Recheck CDP.`);
    };

    const noLauncherStepsEn = `${d.hostMissingPrefixEn}${d.stepsEn}`;

    let toneClass = 'is-warn';
    let messageHtml = '';
    switch (diagCode) {
        case 'connected':
            toneClass = 'is-good';
            messageHtml = escapeHtml(fill(d.connectedEn, portEn, errEn));
            break;
        case 'port_unreachable':
            messageHtml = escapeHtml(fill(d.unreachableEn, portEn, errEn));
            break;
        case 'no_hub_target':
            messageHtml = escapeHtml(fill(d.noHubEn, portEn, errEn));
            break;
        case 'ws_error':
            toneClass = 'is-error';
            messageHtml = escapeHtml(fill(d.wsErrorEn, portEn, errEn));
            break;
        case 'eval_error':
            toneClass = 'is-error';
            messageHtml = escapeHtml(fill(d.evalErrorEn, portEn, errEn));
            break;
        case 'host_missing_flag':
            messageHtml = launcherInstalled ? buildInstalledLauncherHint('') : escapeHtml(noLauncherStepsEn);
            break;
        case 'missing_port_file':
        default:
            messageHtml = launcherInstalled
                ? buildInstalledLauncherHint(d.missingPrefixEn)
                : escapeHtml(`${d.missingPrefixEn}${noLauncherStepsEn}`);
            break;
    }
    return `<div class="stg-diagnostic-hint ${toneClass}" id="cdpDiagnosticHint" data-cdp-diagnostic="${esc(diagCode)}" role="status">${messageHtml}</div>`;
}

function getDefaultLauncherDisplayPath(platform?: string): string {
    if (platform === 'win32') { return '%USERPROFILE%\\Desktop\\Antigravity (CDP).lnk'; }
    if (platform === 'linux') { return '~/.local/share/applications/antigravity-cdp.desktop'; }
    return '/Applications/Antigravity (CDP).app';
}

function getDefaultLauncherNote(platform?: string): { en: string } {
    if (platform === 'win32') {
        return {
            en: 'Exit Antigravity from the system tray first. You can pin the desktop shortcut to the taskbar.',
        };
    }
    if (platform === 'linux') {
        return {
            en: 'The launcher detects standard, Snap, Flatpak and AppImage installs. Flatpak uses com.google.Antigravity and keeps its sandbox permissions. Desktop matching uses StartupWMClass=Antigravity on X11 and app_id=Antigravity on Wayland.',
        };
    }
    return {
        en: 'Drag the launcher from Finder to the Dock. Avoid “Keep in Dock” on the running icon. The confirmation defaults to Cancel.',
    };
}

function buildCdpLauncherRowHtml(
    launcherStatus: CdpLauncherStatus | null | undefined,
    activePlatform?: string,
): string {
    const installed = Boolean(launcherStatus?.installed);
    const resolvedPlatform = launcherStatus?.platform || activePlatform || 'darwin';
    const displayPath = launcherStatus?.launcherPath?.trim()
        || getDefaultLauncherDisplayPath(resolvedPlatform);
    const statusBadgeHtml = installed
        ? `<span class="stg-cdp-launcher-badge is-installed">${sHtml('cdpLauncherInstalledText')}</span>`
        : `<span class="stg-cdp-launcher-badge">${launcherStatus ? sHtml('cdpLauncherNotInstalledText') : 'Not checked'}</span>`;
    const setupLabelHtml = installed
        ? sHtml('cdpLauncherRecreateBtnText')
        : sHtml('cdpLauncherCreateBtnText');
    const revealLabelHtml = sHtml(getRevealLauncherKey(resolvedPlatform));
    const defaultNote = getDefaultLauncherNote(resolvedPlatform);
    const noteHtml = escapeHtml(launcherStatus?.noteEn?.trim() || defaultNote.en);
    const launcherNote = `<p class="stg-cdp-launcher-note" id="cdpLauncherNote">${noteHtml}</p>`;
    return `
            <div class="stg-cdp-launcher-box" id="cdpLauncherBox">
                <div class="stg-cdp-launcher-head">
                    <span class="stg-cdp-launcher-title">${'CDP launcher'}</span>
                    <span class="stg-cdp-launcher-status" id="cdpLauncherStatus" data-launcher-installed="${installed ? 'true' : 'false'}" data-launcher-platform="${esc(resolvedPlatform)}" data-launcher-path="${esc(displayPath)}">${statusBadgeHtml}<code class="stg-cdp-launcher-path">${esc(displayPath)}</code></span>
                </div>
                ${resolvedPlatform === 'linux' ? `
                    <p>${'Pin “Antigravity (CDP)” from the applications menu. The running icon may open the regular app.'}</p>
                    <details class="stg-guide-details" id="settings-linux-launcher" data-state-key="settings-linux-launcher">
                        <summary>${'Linux packages and desktop integration'}</summary>
                        ${launcherNote}
                    </details>` : launcherNote}
                <div class="storage-actions stg-cdp-launcher-actions">
                    <button type="button" class="action-btn${installed ? '' : ' stg-btn-primary'}" aria-describedby="cdpLauncherImpact" id="cdpSetupLauncherBtn" data-action="setupCdpLauncher"><span>${setupLabelHtml}</span></button>
                    <button type="button" class="action-btn${installed ? ' stg-btn-primary' : ''}" id="cdpRevealLauncherBtn" data-action="revealCdpLauncher" data-launcher-platform="${esc(resolvedPlatform)}"${installed ? '' : ' hidden'}>${ICON.folder} <span>${revealLabelHtml}</span></button>
                    <button type="button" class="action-btn" aria-describedby="cdpLauncherImpact" id="cdpRemoveLauncherBtn" data-action="removeCdpLauncher"${installed ? '' : ' hidden'}><span>${'Remove Launcher'}</span></button>
                    <span id="cdpLauncherFeedback" class="threshold-feedback" role="status"></span>
                </div>
            </div>`;
}

export function buildUpdateStatusPillHtml(
    currentVersion: string,
    updateStatus: UpdateStatusView | null | undefined,
    mode: 'settings' | 'about' = 'settings',
): { pillHtml: string; updateAvailable: boolean; latestTag: string | null } {
    const isAbout = mode === 'about';
    const curTag = currentVersion.startsWith('v') ? currentVersion : `v${currentVersion}`;
    const rawLatest = updateStatus?.latestVersion?.trim() || null;
    const latestTag = rawLatest ? (rawLatest.startsWith('v') ? rawLatest : `v${rawLatest}`) : null;
    const updateAvailable = Boolean(
        updateStatus?.updateAvailable
        || updateStatus?.hasUpdate
        || updateStatus?.status === 'update_available',
    );
    const tipKey = isAbout ? 'about-update-status-pill' : 'settings-update-status-pill';
    const statusAttr = (st: string) => isAbout
        ? `data-about-update-status="${st}"`
        : `id="updateStatusPill" data-update-status="${st}"`;
    const fillVer = (k: string, v: string) => {
        return escapeHtml(STG_SHARED[k].replace('{ver}', () => v));
    };
    const mkTip = (title: string, body: string, meta?: string) =>
        ` data-popover-key="${tipKey}" data-tip-title="${esc(title)}" data-tip-body="${esc(body)}"${meta ? ` data-tip-meta="${esc(meta)}"` : ''}`;
    const phase = updateStatus?.status;
    const showUpgrade = updateAvailable && !!latestTag;
    const progress = phase === 'checking' ? 'Checking…'
        : phase === 'applying' ? 'Updating files…'
            : phase === 'applied' || updateStatus?.requiresReload ? 'Files updated. Reload pending.'
                : '';
    if (progress && phase !== 'error') {
        return {
            updateAvailable: showUpgrade,
            latestTag,
            pillHtml: `<span class="stg-status-pill" ${statusAttr(phase === 'checking' || phase === 'applying' ? phase : 'applied')} role="status">${esc(progress)}</span>`,
        };
    }
    if (updateAvailable && latestTag && phase !== 'error') {
        const tip = mkTip(
            sBi('updateTipTitleAvailable'),
            STG_SHARED.updateTipBodyAvailableTpl.replace('{ver}', () => latestTag),
            sBi('updateTipMetaAvailable'),
        );
        return {
            updateAvailable: true,
            latestTag,
            pillHtml: `<span class="stg-status-pill is-update" ${statusAttr('update_available')}${tip}>${fillVer('updateAvailablePillTpl', latestTag)}</span>`,
        };
    }
    if (updateStatus?.status === 'error') {
        const errDetail = updateStatus.error?.trim() || sBi('updateTipBodyErrorFallback');
        const tip = mkTip(sBi('updateTipTitleError'), errDetail, sBi('updateTipMetaError'));
        return {
            updateAvailable: showUpgrade,
            latestTag,
            pillHtml: `<span class="stg-status-pill is-error" ${statusAttr('error')}${tip}>${sHtml('checkFailedText')}</span>`,
        };
    }
    if (phase === 'up_to_date' || phase === 'not_modified') {
        const tip = mkTip(sBi('updateTipTitleOk'), sBi('updateTipBodyOk'));
        return {
            updateAvailable: false,
            latestTag,
            pillHtml: `<span class="stg-status-pill is-uptodate" ${statusAttr('up_to_date')}${tip}>${isAbout ? sHtml('aboutUpToDatePlainText') : fillVer('upToDatePillTpl', curTag)}</span>`,
        };
    }
    const tip = mkTip(sBi('updateTipTitleIdle'), sBi('updateTipBodyIdle'));
    return {
        updateAvailable: false,
        latestTag,
        pillHtml: `<span class="stg-status-pill" ${statusAttr('idle')}${tip}>${phase === 'throttled' ? 'Check deferred' : 'Updates not checked'}</span>`,
    };
}

function buildGlobalRulesCardHtml(
    grInput: GlobalRulesStatus | null | undefined,
    privacyMasked: boolean,
    includeRepoReference = true,
): string {
    const gr: GlobalRulesStatus = grInput ?? {
        path: DEFAULT_MASKED_GLOBAL_RULES_PATH, exists: false, sizeBytes: 0, tooLarge: false, content: '',
    };
    const ex = Boolean(gr.exists);
    const tooLarge = Boolean(gr.tooLarge);
    const hasErr = Boolean(gr.error);
    // Keep rules content out of SSR and require a load before modifying existing rules.
    const loaded = !ex && !tooLarge && !hasErr;
    const maskedPath = getMaskedGlobalRulesPath(gr.path);
    const displayPath = privacyMasked ? maskedPath : (gr.path || maskedPath);
    const safeBytes = typeof gr.sizeBytes === 'number' && Number.isFinite(gr.sizeBytes) && gr.sizeBytes >= 0 ? gr.sizeBytes : 0;
    const estTok = Math.ceil(safeBytes / 3.4);
    const sizeLabel = grInput && !hasErr && ex && Number.isFinite(gr.sizeBytes) && gr.sizeBytes >= 0
        ? `${formatFileSize(safeBytes)} (~${estTok.toLocaleString()} tok)` : '—';
    const stateClass = ex && !tooLarge && !hasErr ? 'is-ready' : 'is-missing';
    const stateLabelHtml = !grInput ? 'Not checked'
        : hasErr ? sHtml('grInvalidPathText')
            : tooLarge ? sHtml('grTooLargePillText')
                : ex ? 'Not loaded' : 'New file on save';
    const loadPrimary = ex && !tooLarge && !hasErr;
    const editorAttrs = (tooLarge || hasErr) ? ' disabled' : (ex ? ' readonly' : '');
    const ph = gr.error === 'SYMLINK_ESCAPE' ? sBi('grSymlinkErrorText')
        : tooLarge ? sBi('grTooLargeText')
            : ex ? sBi('grUnloadedPlaceholderText') : sBi('grEditablePlaceholderText');
    const selectedHandle = gr.selectedHandle ?? getGlobalRulesOpaqueHandle(maskedPath);
    const mtimeAttr = typeof gr.mtimeMs === 'number' && Number.isFinite(gr.mtimeMs)
        ? ` data-gr-mtime-ms="${Math.round(gr.mtimeMs)}"`
        : '';
    const shaAttr = gr.contentSha256 ? ` data-gr-sha256="${esc(gr.contentSha256)}"` : '';

    const scopeLabels: ReadonlyArray<string> = [
        'Config Dir Agent Contract',
        'Config Dir GEMINI.md',
        'Global Agent Contract',
        'Global Primary Rules',
    ];
    const pathOptionsHtml = GLOBAL_RULES_CANDIDATE_PATHS.map((candPath, idx) => {
        const handle = GLOBAL_RULES_OPAQUE_HANDLES[idx];
        const sEn = scopeLabels[idx];
        return `<option value="${esc(handle)}"${selectedHandle === handle ? ' selected' : ''}>${esc(`${candPath} (${sEn})`)}</option>`;
    }).join('') + (includeRepoReference
        ? `<option value="r:repo" data-readonly-ref="true">${esc(`${READONLY_REPO_AGENTS_LABEL} (${'Workspace Read-Only Ref'})`)}</option>`
        : '');

    return `<details class="stg-card stg-group" id="globalRulesCard" data-settings-group="global-rules" data-accent="rules" data-gr-loaded="${loaded}" data-gr-exists="${ex}" data-gr-too-large="${tooLarge}" data-gr-max-bytes="${GLOBAL_RULES_MAX_BYTES}" data-gr-dirty-guard="4s" data-gr-blank-guard="true" data-gr-mtime-guard="true"${mtimeAttr}${shaAttr}>
        <summary class="stg-header"><span class="stg-header-icon">${ICON.file}</span><span class="stg-group-label">${'Antigravity Global Rules'}</span></summary>
        <span class="storage-path-state ${stateClass}" id="globalRulesState" role="status" data-gr-exists="${ex}" data-gr-too-large="${tooLarge}"${hasErr ? ` data-gr-error="${esc(gr.error!)}"` : ''}><span>${stateLabelHtml}</span></span>
        <p class="raw-desc">${'Edits affect all workspaces. Check the path first. A reload or file change can discard your draft.'}</p>
        <div class="stg-field" style="margin-bottom:8px">
            <label for="globalRulesPathSelect">${'Rules file (one at a time)'}</label>
            <select id="globalRulesPathSelect" class="stg-select" aria-describedby="globalRulesPathText">${pathOptionsHtml}</select>
        </div>
        <div class="storage-path-box"><code class="storage-path-text" id="globalRulesPathText" data-masked-path="${esc(maskedPath)}">${esc(displayPath)}</code></div>
        <div class="storage-actions stg-globalrules-actions">
            <button type="button" class="action-btn${loadPrimary ? ' stg-btn-primary' : ''}" id="globalRulesReloadBtn" data-action="readGlobalRulesFile">${ICON.refresh} <span>${loadPrimary ? sHtml('grLoadEditBtnText') : sHtml('grReloadBtnText')}</span></button>
            <button type="button" class="action-btn" id="globalRulesOpenBtn" data-action="openGlobalRulesFile">${ICON.file} <span>${'Open File'}</span></button>
            <button type="button" class="action-btn" id="globalRulesRevealBtn" data-action="revealGlobalRulesFile">${ICON.folder} <span>${'Reveal'}</span></button>
            <button type="button" class="action-btn${loaded ? ' stg-btn-primary' : ''}" aria-describedby="globalRulesGuardNotice globalRulesPathText" id="globalRulesSaveBtn" data-action="saveGlobalRulesFile"${loaded ? '' : ' disabled aria-disabled="true" data-gr-save-locked="true"'}><span>${'Save'}</span></button>
            <span id="globalRulesFeedback" class="threshold-feedback" role="status"></span>
        </div>
        <textarea aria-describedby="globalRulesState globalRulesGuardNotice" id="globalRulesEditor" class="stg-globalrules-editor" rows="8" spellcheck="false" aria-label="${esc('Antigravity Global Rules')}" placeholder="${esc(ph)}"${editorAttrs}></textarea>
        <p class="stg-hint-note" id="globalRulesGuardNotice" role="status">${'Load existing rules before editing. If the file changed elsewhere, review it again before saving. Clearing it requires confirmation.'}</p>
        <div class="storage-stat-grid">
            <div class="storage-stat"><span class="storage-stat-val" id="globalRulesSizeVal">${esc(sizeLabel)}</span><span class="storage-stat-label">${'File Size (UTF-8)'}</span></div>
            <div class="storage-stat"><span class="storage-stat-val">${'All workspaces'}</span><span class="storage-stat-label">${'Scope'}</span></div>
        </div>
        <p class="stg-hint-note">${'Up to 200 KiB. Symbolic links are blocked. Suggested by @gitstq.'}</p>
    </details>`;
}

// ─── Public API ──────────────────────────────────────────────────────────────

/** Build the Settings tab HTML from plain settings (or lazy VS Code config fallback). */
export function buildSettingsContent(
    _configs: ModelConfig[],
    storage?: StorageDiagnostics,
    panelPrefs?: PanelHintPreferences,
    options?: SettingsTabOptions,
): string {
    const surface = options?.surface ?? 'ide';
    const isAppSidecar = surface === 'app-sidecar' || surface === 'app';
    const baseSettings = options?.settings ? options.settings : readOptionalVsCodeSettings();
    const mergedRaw: MonitorDocumentSettingsInput = {
        ...baseSettings,
        ...(options?.appSettings ?? {}),
    };
    const resolved = normalizeMonitorDocumentSettings(mergedRaw);

    const {
        pollingInterval,
        showContext,
        showQuota,
        showResetCountdown,
        showAiCredits,
        showSpeed,
        showCacheHit,
        showSessionCost,
        tooltipDensity,
        showModelInternalId,
        quotaNotificationThreshold: quotaNotifyThreshold,
    } = resolved;
    const lockToMainAgent = !!resolved.lockToMainAgent;
    const appComposerRingEnabled = !!resolved.appComposerRingEnabled;
    const appTopBarEnabled = !!resolved.appTopBarEnabled;
    const appShowNativeHudBar = resolved.appShowNativeHudBar ?? resolved.showNativeHudBar ?? true;
    const ideShowNativeHudBar = resolved.ideShowNativeHudBar ?? (isAppSidecar ? false : (resolved.showNativeHudBar ?? false));
    const activeSurfaceHudEnabled = isAppSidecar ? appShowNativeHudBar : ideShowNativeHudBar;
    const nativeHudAutoHideOnOverview = resolved.nativeHudAutoHideOnOverview ?? true;
    const showPanelHoverTooltips = resolved.showPanelHoverTooltips !== false;
    const contextPctBasis: ContextDisplayBasis = resolved.contextPctBasis === 'native' ? 'native' : 'compaction';
    const speedMetricMode: SpeedDisplayMode = resolved.speedMetricMode === 'e2e' ? 'e2e' : 'decode';
    const quotaWindowMode: QuotaWindowMode = resolved.quotaWindowMode ?? '5h';
    const quotaDirectionMode: QuotaDirectionMode = resolved.quotaDirectionMode === 'used' ? 'used' : 'remaining';
    const showQuotaValue = Boolean(
        resolved.showQuotaValue
        ?? (options?.appSettings as Record<string, unknown> | undefined)?.showQuotaValue,
    );
    const cdpOverlayFontSize = resolved.cdpOverlayFontSize ?? 'normal';
    const composerRingSize: ComposerRingSizePreset = resolved.composerRingSize ?? 'normal';
    const themeMode = resolved.themeMode ?? DEFAULT_MONITOR_DOCUMENT_SETTINGS.themeMode!;
    const autoThemePair = resolved.autoThemePair ?? 'light-dark';
    const a11yPatternOverlay = Boolean(resolved.a11yPatternOverlay);
    const copyRegister = resolved.copyRegister ?? 'plain';
    const technical = copyRegister === 'technical';
    const cdpOverlayHighContrast = !!resolved.cdpOverlayHighContrast;
    const appOnboardingDismissed = Boolean(resolved.appOnboardingDismissed);
    const privacyMasked = options?.privacyMasked !== false;
    const orchestratorPricingMode: OrchestratorPricingMode = resolved.orchestratorPricingMode === 'strict' ? 'strict' : 'mapped';
    const displayCurrency: CurrencyCode = normalizeCurrency(resolved.displayCurrency, 'USD');
    const hasExplicitBoundCurrency = Object.prototype.hasOwnProperty.call(mergedRaw, 'customFxCurrency')
        && mergedRaw.customFxCurrency !== undefined;
    const resolvedFx = resolveAppCurrencyConfig({
        displayCurrency,
        customFxRate: resolved.customFxRate ?? null,
        ...(hasExplicitBoundCurrency ? { customFxCurrency: resolved.customFxCurrency } : {}),
    });
    const customFxRate = resolvedFx.isCustomRate ? resolvedFx.ratePerUsd : null;
    const boundFxCurrency = resolvedFx.customFxCurrency;
    const subscriptionPlan: SubscriptionPlanPresetId = resolved.subscriptionPlan ?? 'none';
    const subscriptionMonthlyFee = resolved.subscriptionMonthlyFee ?? null;
    const subscriptionCurrency: CurrencyCode = normalizeCurrency(resolved.subscriptionCurrency, 'USD');
    const calendarRetentionDays = resolved.calendarRetentionDays ?? 400;
    const autoCheckUpdates = resolved.autoCheckUpdates ?? true;
    const activityMaxRecentSteps = resolved.activityMaxRecentSteps ?? resolved.maxRecentSteps ?? 100;
    const activityMaxArchives = resolved.activityMaxArchives ?? resolved.maxArchives ?? 20;

    const resolvedZoom = clampNumber(options?.zoomLevel, 100, 60, 150);
    const currentVersion = (options?.version && options.version.trim()) || options?.updateStatus?.currentVersion || resolveRuntimeVersion();
    const activePlatform = options?.cdpStatus?.launcherStatus?.platform
        || options?.cdpStatus?.platformGuide?.platform
        || (typeof process !== 'undefined' ? process.platform : 'darwin');

    const tabScrollHintEnabled = panelPrefs?.showTabScrollHint ?? true;
    const showScrollbar = panelPrefs?.showScrollbar ?? false;
    const showEndOfContent = panelPrefs?.showEndOfContent ?? true;
    const unknown = 'Unknown';
    const stateBytes = storage?.stateFileExists && Number.isFinite(storage.stateFileSizeBytes) && storage.stateFileSizeBytes >= 0
        ? storage.stateFileSizeBytes : null;
    const stateFileSizeLabel = storage?.stateFileExists === false ? 'No file'
        : stateBytes === null ? unknown : formatFileSize(stateBytes);
    const ideOnlyDisabledAttr = isAppSidecar ? ' disabled aria-disabled="true"' : '';

    // ── Shared Rich-Tip Attributes ──
    const stgTipsCatalog = `nativeHud\tsettings-tip-native-hud\tNative Panel Compact HUD\tPins a compact strip atop this panel (split for App vs IDE, no CDP).
composerRing\tsettings-tip-composer-ring\tComposer Context Ring (CDP)\tRead-only ring beside the chat input when CDP is enabled.
topBarOverlay\tsettings-tip-topbar-overlay\tTop-Right Status Bar & Quota Board (CDP)\tRead-only floating capsule and quota board in the top-right corner.
orchMapped\tsettings-tip-orch-mapped\tMapped Base Mode\tEstimates fixed Orchestrator models via underlying base official API rate.
orchStrict\tsettings-tip-orch-strict\tStrict Pricing Mode\tMarks fixed Orchestrator models Unpriced until custom rates are entered.
customFx\tsettings-tip-custom-fx\tCustom FX Rate (Currency-Bound)\tRate per 1 USD bound strictly to the selected currency.
subRoi\tsettings-tip-subscription-roi\tSubscription Plan (ROI Reference)\tCompares API reference value vs prorated fee in Advanced ROI.
calRetention\tsettings-tip-calendar-retention\tCalendar Retention (Days)\tDaily usage archive retention limit (30–3,650 days).
maxRecentSteps\tsettings-tip-max-recent-steps\tMax Recent Activity Steps\tMax recent timeline steps in Model Calls (10–500).
maxArchives\tsettings-tip-max-archives\tMax Archived Activity Sessions\tMax past conversation activity archives (1–100).
panelTips\tsettings-tip-panel-tips\tTab-Bar Scroll Hint\tControls the top tab-bar horizontal scroll hint in narrow side panes.
cacheHit\tsettings-tip-cache-hit\tPrompt Cache Hit Rate\tShows the percentage of prompt tokens served from provider cache in the IDE status bar.
hoverDensity\tsettings-tip-hover-density\tIDE Status Bar Hover Density\tControls how many detail sections appear when hovering the IDE status bar item.
polling\tsettings-tip-polling-interval\tPolling Interval\tLocal service polling interval (1–60s).
lockMain\tsettings-tip-lock-main-agent\tLock to Main Agent\tAnchors focus on the main root conversation.
modelInternalId\tsettings-tip-model-internal-id\tShow Model Internal ID\tAppends internal catalog ID next to model names.`;
    const stgTip: Record<string, string> = {};
    for (const row of stgTipsCatalog.split('\n')) {
        const [k, pKey, tEn, bEn] = row.split('\t');
        stgTip[k] = stgRichTipAttrs(pKey, tEn, bEn);
    }
    const nativeHudTip = stgTip.nativeHud;
    const composerRingTip = stgTip.composerRing;
    const topBarOverlayTip = stgTip.topBarOverlay;
    const orchMappedTip = stgTip.orchMapped;
    const orchStrictTip = stgTip.orchStrict;
    const customFxTip = stgTip.customFx;
    const subRoiTip = stgTip.subRoi;
    const calRetentionTip = stgTip.calRetention;
    const maxRecentStepsTip = stgTip.maxRecentSteps;
    const maxArchivesTip = stgTip.maxArchives;
    const panelHoverTipsTip = stgRichTipAttrs(
        'settings-tip-panel-hover-tooltips',
        t('settings.showPanelHoverTooltips', 'en'),
        t('settings.showPanelHoverTooltipsHint', 'en'),
    );
    const renderToggleRow = (id: string, checked: boolean, labelHtml: string, inputAttrs = '', labelAttrs = ''): string =>
        `<label class="toggle-row"${labelAttrs}><input type="checkbox" id="${id}" class="toggle-cb"${inputAttrs}${checked ? ' checked' : ''} /><span class="toggle-track"><span class="toggle-thumb"></span></span><span>${labelHtml}</span></label>`;
    const renderSelectField = (
        id: string,
        settingKey: string,
        feedbackId: string,
        labelHtml: string,
        opts: ReadonlyArray<readonly [string, string]>,
        selected: string,
        fieldAttrs = '',
    ): string => `<div class="stg-field"${fieldAttrs}><label for="${id}">${labelHtml}</label><select id="${id}" class="stg-select" data-app-setting="${settingKey}" data-feedback-id="${feedbackId}">${opts.map(([v, txt]) => `<option value="${v}"${selected === v ? ' selected' : ''}>${esc(txt)}</option>`).join('')}</select></div>`;

    const renderNumSpinner = (
        id: string,
        val: number,
        min: number,
        max: number,
        step: number,
        decLabel: string,
        incLabel: string,
        extraInputAttrs = '',
        withTarget = true,
    ): string => {
        const tgt = withTarget ? ` data-target="${id}"` : '';
        return `<div class="num-spinner"><button type="button" class="num-spinner-btn decrement"${tgt} aria-label="${esc(decLabel)}">−</button><input type="number" id="${id}" class="threshold-input" ${extraInputAttrs} value="${val}" min="${min}" max="${max}" step="${step}" /><button type="button" class="num-spinner-btn increment"${tgt} aria-label="${esc(incLabel)}">+</button></div>`;
    };
    const buildCurrencyOptions = (selected: CurrencyCode): string => CURRENCY_CODES.map((code) => {
        const p = CURRENCY_PRESETS[code];
        return `<option value="${code}"${selected === code ? ' selected' : ''}>${esc(`${code} — ${p.nameEn}`)}</option>`;
    }).join('');

    const zoomPresetButtons = [80, 90, 100, 110, 120, 130]
        .map(pct => `<button type="button" class="preset-btn zoom-preset${resolvedZoom === pct ? ' is-active' : ''}" data-zoom="${pct}" aria-pressed="${resolvedZoom === pct}">${pct}%</button>`)
        .join('\n                    ');

    const statusBarTitleHtml = isAppSidecar
        ? 'Antigravity IDE Status Bar'
        : 'IDE status bar';
    const statusBarOption = (id: string, checked: boolean, label: string, format: string, tip = '') =>
        renderToggleRow(id, checked,
            `<span id="${id}Label">${label}</span><code>${esc(format)}</code>`,
            `${ideOnlyDisabledAttr} aria-labelledby="${id}Label"`, tip);
    const showUsed = quotaDirectionMode === 'used';

    // ── Group 1: Display & Language ──
    const patternPreview = (['skills', 'rules', 'thinking'] as const).map(key => {
        const meta = PARTITION_VISUAL_META[key];
        return `<span data-partition-key="${key}">${renderPatternSwatchSvgHtml({
            patternId: meta.patternId, fallbackFill: meta.colorVar, usePattern: a11yPatternOverlay, widthPx: 18, heightPx: 14,
        })}</span>`;
    }).join(' ');
    const group1DisplayLanguage = `
        <details class="stg-card stg-group" id="settingsGroupDisplay" data-settings-group="display-language" data-accent="display" open>
            <summary class="stg-header">
                <span class="stg-header-icon">${ICON.zoom}</span>
                <span class="stg-group-label">Appearance</span>
            </summary>
            <div class="stg-form-grid">
                ${renderSelectField('themeModeSelect', 'themeMode', 'appearanceFeedback', 'Theme', [
                    ['auto', 'Follow Antigravity'],
                    ['light', 'Light'],
                    ['dark', 'Dark'],
                    ['paper', 'Paper · Warm light'],
                    ['ink', 'Ink · Warm dark'],
                ], themeMode)}
                ${renderSelectField('autoThemePairSelect', 'autoThemePair', 'appearanceFeedback', 'Light and dark pair', [
                    ['light-dark', 'Light / Dark'],
                    ['paper-ink', 'Paper / Ink'],
                ], autoThemePair, ' id="autoThemePairField"' + (themeMode === 'auto' ? '' : ' hidden'))}
                ${renderSelectField('copyRegisterSelect', 'copyRegister', 'appearanceFeedback', 'Wording', [
                    ['plain', 'Plain language'],
                    ['technical', 'Technical terms'],
                ], copyRegister)}
            </div>
            <div id="paletteEditor"></div>
            <p class="stg-hint-note" id="panelHighContrastNote" role="status" hidden>High contrast is active. Your theme will return when you turn it off.</p>
            <p class="stg-hint-note" aria-live="polite">
                <span data-register-example="plain"${technical ? ' hidden' : ''}>Labels explain what the numbers mean.</span>
                <span data-register-example="technical"${technical ? '' : ' hidden'}>Shows technical terms and units.</span>
            </p>
            <div class="toggle-group" style="margin-top:8px">
                ${renderToggleRow('toggleA11yPatternOverlay', a11yPatternOverlay, `${'Add chart patterns'} <span aria-hidden="true">${patternPreview}</span>`, ' data-app-setting="a11yPatternOverlay" data-feedback-id="appearanceFeedback"')}
            </div>

            <div class="stg-divider"></div>

            <div class="toggle-group">
                ${renderToggleRow('toggleNativeHudBar', activeSurfaceHudEnabled, isAppSidecar ? tHtml('settings.hudApp') : tHtml('settings.hudIde'), ` data-app-setting="${isAppSidecar ? 'appShowNativeHudBar' : 'ideShowNativeHudBar'}" data-feedback-id="appearanceFeedback"`, nativeHudTip)}
                ${renderToggleRow(isAppSidecar ? 'toggleIdeNativeHudBar' : 'toggleAppNativeHudBar', isAppSidecar ? ideShowNativeHudBar : appShowNativeHudBar, isAppSidecar ? tHtml('settings.hudIde') : tHtml('settings.hudApp'), ` data-app-setting="${isAppSidecar ? 'ideShowNativeHudBar' : 'appShowNativeHudBar'}" data-feedback-id="appearanceFeedback"`)}
                ${renderToggleRow('toggleNativeHudAutoHide', nativeHudAutoHideOnOverview, tHtml('settings.hudAutoHideOverview'), ' data-app-setting="nativeHudAutoHideOnOverview" data-feedback-id="appearanceFeedback"')}
                ${renderToggleRow('togglePanelHoverTooltips', showPanelHoverTooltips, tHtml('settings.showPanelHoverTooltips'), ' data-app-setting="showPanelHoverTooltips" aria-describedby="panelHoverTooltipsHint" data-feedback-id="appearanceFeedback"', panelHoverTipsTip)}
                <span id="appearanceFeedback" class="threshold-feedback" role="status"></span>
            </div>
            <p class="stg-hint-note" id="panelHoverTooltipsHint">${tHtml('settings.showPanelHoverTooltipsHint')}</p>

            <div class="stg-divider"></div>

            <div class="setting-row">
                <label for="zoomRange">${'Zoom (60–150%)'}</label>
                <div class="zoom-control">
                    <div class="zoom-presets">${zoomPresetButtons}</div>
                    <div class="zoom-slider-row">
                        <input type="range" id="zoomRange" class="zoom-range" aria-label="${esc('Zoom (60–150%)')}" min="60" max="150" step="5" value="${resolvedZoom}" />
                        <span class="zoom-value" id="zoomValue">${resolvedZoom}%</span>
                    </div>
                </div>
            </div>

            <div class="toggle-group">
                ${renderToggleRow('toggleScrollbar', showScrollbar, 'Show scrollbar')}
                ${renderToggleRow('toggleEndOfContent', showEndOfContent, 'Show &quot;end of content&quot; indicator')}
            </div>

            <div class="storage-actions" style="margin-top:8px">
                <button type="button" class="action-btn" id="restoreTabScrollHint"${stgTip.panelTips}>${ICON.refresh} <span>${'Show tab scroll hint'}</span></button>
                <span class="storage-path-state ${tabScrollHintEnabled ? 'is-ready' : 'is-missing'}" id="tabHintState"><span>${tabScrollHintEnabled ? sHtml('tabHintEnabledText') : sHtml('tabHintDisabledText')}</span></span>
                <span id="panelHintFeedback" class="threshold-feedback" role="status"></span>
            </div>

            <div class="stg-divider"></div>

            <details id="settings-ide-status-bar" class="stg-card-details${isAppSidecar ? ' is-ide-only' : ''}" data-surface-scope="ide-only" data-state-key="settings-ide-status-bar"${isAppSidecar ? '' : ' open'}>
                <summary class="stg-header stg-card-summary">
                    <span class="stg-header-icon">${ICON.chart}</span>
                    <h3>${statusBarTitleHtml}</h3>
                    ${isAppSidecar ? `<span class="stg-ide-only-badge">${'IDE Only'}</span>` : ''}
                </summary>
                <div class="stg-card-details-body">
                    <p class="raw-desc" id="statusBarFormatNote">
                        ${isAppSidecar ? 'Change these options in the IDE extension.' : ''}
                        ${'Format preview only. Live values, units and currency may differ.'}
                    </p>
                    <div class="toggle-group" role="group" aria-describedby="statusBarFormatNote">
                        ${statusBarOption('toggleContext', showContext, 'Context usage', '45k/1M')}
                        ${statusBarOption('toggleQuota', showQuota, tHtml(showUsed ? 'quota.directionUsed' : 'quota.directionRemaining'), showUsed ? '15%' : '85%')}
                        ${statusBarOption('toggleCountdown', showResetCountdown, 'Reset countdown', '4h32m')}
                        ${statusBarOption('toggleAiCredits', showAiCredits, 'AI Credits balance', '14,701')}
                        ${statusBarOption('toggleSpeed', showSpeed, 'Generation speed', speedMetricMode === 'e2e' ? '64 tok/s E2E' : '64 tok/s')}
                        ${statusBarOption('toggleCacheHit', showCacheHit, technical ? 'Prompt cache hit rate' : 'Input reuse', 'Cache 84%', stgTip.cacheHit)}
                        ${statusBarOption('toggleSessionCost', showSessionCost, 'Session cost estimate', '$0.27')}
                    </div>
                    <label class="stg-select-row" for="statusTooltipDensity"${stgTip.hoverDensity}>
                        <span>${'Status bar tip detail'}</span>
                        <select id="statusTooltipDensity"${ideOnlyDisabledAttr}>
                            <option value="auto"${tooltipDensity === 'auto' ? ' selected' : ''}>${esc('Automatic')}</option>
                            <option value="compact"${tooltipDensity === 'compact' ? ' selected' : ''}>${esc('Compact')}</option>
                            <option value="full"${tooltipDensity === 'full' ? ' selected' : ''}>${esc('Full')}</option>
                        </select>
                    </label>
                </div>
            </details>
        </details>`;

    // ── Group 2: Telemetry & Metrics ──
    const group2TelemetryMetrics = `
        <details class="stg-card stg-group" id="settingsGroupTelemetry" data-settings-group="telemetry-metrics" data-accent="poll">
            <summary class="stg-header">
                <span class="stg-header-icon">${ICON.clock}</span>
                <span class="stg-group-label">${tHtml('settings.group.telemetry')}</span>
            </summary>
            <div class="stg-form-grid">
                ${renderSelectField('contextPctBasisSelect', 'contextPctBasis', 'telemetryMetricsFeedback', 'Context compared with', [
                    ['compaction', technical ? t('context.basisCompaction') : 'Auto-summary guide'],
                    ['native', technical ? t('context.basisNative') : 'Model capacity'],
                ], contextPctBasis)}
                ${renderSelectField('speedMetricModeSelect', 'speedMetricMode', 'telemetryMetricsFeedback', 'Speed calculation', [
                    ['decode', technical ? t('speed.decode') : 'Output only'],
                    ['e2e', technical ? t('speed.e2eModelCall') : 'Include initial wait'],
                ], speedMetricMode)}
                ${renderSelectField('quotaWindowModeSelect', 'quotaWindowMode', 'telemetryMetricsFeedback', 'Quota period', [
                    ['5h', '5 hours'], ['7d', 'Weekly'],
                    ['tightest', 'Less remaining'],
                ], quotaWindowMode)}
                ${renderSelectField('quotaDirectionModeSelect', 'quotaDirectionMode', 'telemetryMetricsFeedback', 'Show quota as', [['remaining', 'Remaining %'], ['used', 'Used %']], quotaDirectionMode)}
            </div>
            <div class="toggle-group" style="margin-top:8px">
                ${renderToggleRow('toggleShowQuotaValue', showQuotaValue, tHtml('settings.showQuotaValue'), ' data-app-setting="showQuotaValue" aria-describedby="quotaValueHint" data-feedback-id="telemetryMetricsFeedback"', stgRichTipAttrs('settings-tip-show-quota-value', t('settings.showQuotaValue', 'en'), t('settings.showQuotaValueHint', 'en')))}
            </div>
            <p class="stg-hint-note" id="quotaValueHint">${tHtml('settings.showQuotaValueHint')}</p>
            <p class="stg-hint-note">${'Display settings leave your model and both quota limits unchanged. Speeds exclude tool time.'}</p>
            <span id="telemetryMetricsFeedback" class="threshold-feedback" role="status"></span>

            <div class="stg-divider"></div>

            <div class="stg-form-grid">
                <div class="stg-field">
                    <label for="pollingInput"${stgTip.polling}>${'Refresh interval (1–60 s)'}</label>
                    <div class="threshold-input-row">
                        ${renderNumSpinner('pollingInput', pollingInterval, 1, 60, 1, 'Decrease polling interval', 'Increase polling interval')}
                        <button type="button" class="action-btn" id="pollingSaveBtn" aria-label="${esc('Save refresh interval')}"><span>${'Save'}</span></button>
                        <span id="pollingFeedback" class="threshold-feedback" role="status"></span>
                    </div>
                </div>
                <div class="stg-field">
                    <label for="quotaNotifyInput">${'Alert below this quota (0–99%, 0 off)'}</label>
                    <div class="threshold-input-row">
                        ${renderNumSpinner('quotaNotifyInput', quotaNotifyThreshold, 0, 99, 5, 'Decrease quota warning threshold', 'Increase quota warning threshold', '', false)}
                        <button type="button" class="action-btn" id="quotaNotifySaveBtn" aria-label="${esc('Save quota alert')}"><span>${'Save'}</span></button>
                        <span id="quotaNotifyFeedback" class="threshold-feedback" role="status"></span>
                    </div>
                </div>
            </div>

            <div class="toggle-group" style="margin-top:10px">
                ${renderToggleRow('toggleLockMainAgent', lockToMainAgent, 'Keep the main session in view', '', stgTip.lockMain)}
                ${renderToggleRow('toggleModelInternalId', showModelInternalId, `${'Show model internal ID'} <code>(M16)</code>`, '', stgTip.modelInternalId)}
            </div>

            <div class="stg-form-grid" style="margin-top:10px">
                <div class="stg-field">
                    <label for="activityMaxRecentStepsInput"${maxRecentStepsTip}>${'Recent steps (10–500)'}</label>
                    <div class="threshold-input-row">
                        ${renderNumSpinner('activityMaxRecentStepsInput', activityMaxRecentSteps, 10, 500, 10, 'Decrease max recent activity steps', 'Increase max recent activity steps', 'data-app-setting="activityMaxRecentSteps" data-setting-type="int" data-feedback-id="activityMaxRecentStepsFeedback"')}
                        <span id="activityMaxRecentStepsFeedback" class="threshold-feedback" role="status"></span>
                    </div>
                </div>
                <div class="stg-field">
                    <label for="activityMaxArchivesInput"${maxArchivesTip}>${'Archived sessions (1–100)'}</label>
                    <div class="threshold-input-row">
                        ${renderNumSpinner('activityMaxArchivesInput', activityMaxArchives, 1, 100, 5, 'Decrease max archived activity sessions', 'Increase max archived activity sessions', 'data-app-setting="activityMaxArchives" data-setting-type="int" data-feedback-id="activityMaxArchivesFeedback"')}
                        <span id="activityMaxArchivesFeedback" class="threshold-feedback" role="status"></span>
                    </div>
                </div>
            </div>
        </details>`;

    // ── Group 3: Currency & Pricing ──
    const currencyOptionsHtml = buildCurrencyOptions(displayCurrency);
    const subCurrencyOptionsHtml = buildCurrencyOptions(subscriptionCurrency);
    const planOptionsHtml = SUBSCRIPTION_PLAN_PRESET_ORDER.map((planId) => {
        const preset = SUBSCRIPTION_PLAN_PRESETS[planId];
        const feeHint = preset.monthlyUsd > 0 ? ` ($${preset.monthlyUsd}/mo)` : '';
        const label = `${preset.labelEn}${feeHint}`;
        return `<option value="${planId}"${subscriptionPlan === planId ? ' selected' : ''}>${esc(label)}</option>`;
    }).join('');
    const subscriptionFeePlaceholder = String(
        SUBSCRIPTION_PLAN_PRESETS[subscriptionPlan]?.monthlyUsd > 0
            ? SUBSCRIPTION_PLAN_PRESETS[subscriptionPlan].monthlyUsd
            : SUBSCRIPTION_PLAN_PRESETS['google-ai-pro'].monthlyUsd,
    );
    const defaultFxPlaceholder = String(CURRENCY_PRESETS[displayCurrency]?.defaultRatePerUsd ?? 1);

    const group3CurrencyPricing = `
        <details class="stg-card stg-group" id="costCurrencyHistoryCard" data-settings-group="currency-pricing" data-accent="history">
            <summary class="stg-header">
                <span class="stg-header-icon">${ICON.chart}</span>
                <span class="stg-group-label">${'Currency, rates &amp; subscription'}</span>
            </summary>
            <div class="stg-form-grid">
                <div class="stg-field">
                    <label for="displayCurrencySelect">${'Display currency'}</label>
                    <select id="displayCurrencySelect" class="stg-select" data-app-setting="displayCurrency" data-feedback-id="customFxRateFeedback">
                        ${currencyOptionsHtml}
                    </select>
                </div>
                <div class="stg-field">
                    <label for="customFxRateInput"${customFxTip}>${'Exchange rate per USD'}</label>
                    <input type="number" id="customFxRateInput" class="threshold-input" aria-describedby="fxRateHint"
                           data-app-setting="customFxRate" data-setting-type="nullable-float" data-custom-fx-currency="${esc(boundFxCurrency || '')}" data-feedback-id="customFxRateFeedback"
                           min="0.0001" max="100000" step="0.01"
                           value="${customFxRate !== null ? esc(String(customFxRate)) : ''}"
                           placeholder="${esc(defaultFxPlaceholder)}" />
                    <span id="customFxRateFeedback" class="threshold-feedback" role="status"></span>
                </div>
            </div>
            <p id="fxRateHint" class="stg-hint-note">${'The rate applies only to this currency. Leave blank for the built-in reference rate.'}</p>

            <div class="stg-divider"></div>

            <div class="setting-row">
                <label>${'Orchestrator cost estimate'}</label>
                <div class="stg-seg-group" role="radiogroup" aria-describedby="orchScope" aria-label="${esc('Orchestrator cost estimate')}">
                    <button type="button" class="stg-seg-btn${orchestratorPricingMode === 'mapped' ? ' is-active' : ''}" id="stgOrchModeMapped" data-action="setOrchestratorPricingMode" data-mode="mapped" role="radio" aria-checked="${orchestratorPricingMode === 'mapped' ? 'true' : 'false'}"${orchMappedTip}>${'Use base rates'}</button>
                    <button type="button" class="stg-seg-btn${orchestratorPricingMode === 'strict' ? ' is-active' : ''}" id="stgOrchModeStrict" data-action="setOrchestratorPricingMode" data-mode="strict" role="radio" aria-checked="${orchestratorPricingMode === 'strict' ? 'true' : 'false'}"${orchStrictTip}>${'Custom rates only'}</button>
                </div>
                <span id="orchPricingModeFeedback" class="threshold-feedback" role="status"></span>
                <p class="stg-hint-note" id="orchScope">${'With custom rates only, calls without a price are excluded from estimates.'}</p>
            </div>

            <div class="stg-divider"></div>

            <div class="stg-form-grid stg-form-grid-subscription">
                <div class="stg-field stg-field-plan">
                    <label for="subscriptionPlanSelect"${subRoiTip}>${'Compare plan fees'}</label>
                    <select id="subscriptionPlanSelect" class="stg-select" data-app-setting="subscriptionPlan" data-feedback-id="subscriptionFeedback">
                        ${planOptionsHtml}
                    </select>
                </div>
                <div class="stg-field">
                    <label for="subscriptionFeeInput">${'Monthly fee'}</label>
                    <input type="number" id="subscriptionFeeInput" class="threshold-input"
                           data-app-setting="subscriptionMonthlyFee" data-setting-type="nullable-float" data-feedback-id="subscriptionFeedback"
                           min="0" max="100000" step="0.01"
                           value="${subscriptionMonthlyFee !== null ? esc(String(subscriptionMonthlyFee)) : ''}"
                           placeholder="${esc(subscriptionFeePlaceholder)}" />
                </div>
                <div class="stg-field">
                    <label for="subscriptionCurrencySelect">${'Fee currency'}</label>
                    <select id="subscriptionCurrencySelect" class="stg-select" data-app-setting="subscriptionCurrency" data-feedback-id="subscriptionFeedback">
                        ${subCurrencyOptionsHtml}
                    </select>
                    <span id="subscriptionFeedback" class="threshold-feedback" role="status"></span>
                </div>
            </div>
            <p class="stg-hint-note">${'Usage &amp; Cost compares API estimates with your plan fee. This changes neither your subscription nor your bill.'}</p>
        </details>`;

    // ── Group 4: Overlays & CDP ──
    const cdpPillHtml = buildCdpStatusPillHtml(options?.cdpStatus, appComposerRingEnabled, appTopBarEnabled);
    const cdpDiagnosticHintHtml = buildCdpDiagnosticHintHtml(options?.cdpStatus, appComposerRingEnabled, appTopBarEnabled, activePlatform);
    const cdpLauncherRowHtml = buildCdpLauncherRowHtml(options?.cdpStatus?.launcherStatus, activePlatform);
    const macWaitLaunchCmd = `while pgrep -f '^/Applications/Antigravity\\.app/Contents/MacOS/Antigravity($| )' >/dev/null; do sleep 0.5; done; open -a "/Applications/Antigravity.app" --args --remote-debugging-port=0`;
    const winPsCmd = '& "$env:LOCALAPPDATA\\Programs\\Antigravity\\Antigravity.exe" --remote-debugging-port=0';
    const winCmdShortcut = '"%LOCALAPPDATA%\\Programs\\Antigravity\\Antigravity.exe" --remote-debugging-port=0';
    const linuxLaunchCmd = 'antigravity --remote-debugging-port=0';

    const showResetOnboardingBtn = isAppSidecar && appOnboardingDismissed && options?.cdpStatus?.state !== 'connected';
    const group4OverlaysCdp = `
        <details class="stg-card stg-group" id="settings-cdp-card" data-settings-group="overlays-cdp" data-accent="display">
            <summary class="stg-header">
                <span class="stg-header-icon">${ICON.bolt}</span>
                <span class="stg-group-label">${tHtml('settings.group.overlays')} · ${'Optional'}</span>
            </summary>
            <div id="appOverlaysCard">
            ${cdpPillHtml}
            <p class="raw-desc" id="cdpScope">${'The panel and its status strip work without CDP. Optional App overlays, including Remote-SSH, need a local debugging port. Other local programs may access that port.'}</p>
            <div class="toggle-group">
                ${renderToggleRow('toggleAppComposerRing', appComposerRingEnabled, 'Show a ring beside the input', ' data-app-setting="appComposerRingEnabled" aria-describedby="cdpScope" data-feedback-id="appOverlaysFeedback"', composerRingTip)}
                ${renderToggleRow('toggleAppTopBar', appTopBarEnabled, 'Show the window bar and quota panel', ' data-app-setting="appTopBarEnabled" aria-describedby="cdpScope" data-feedback-id="appOverlaysFeedback"', topBarOverlayTip)}
                ${renderToggleRow('toggleCdpOverlayHighContrast', cdpOverlayHighContrast, 'High contrast for overlays', ' data-app-setting="cdpOverlayHighContrast" data-feedback-id="appOverlaysFeedback"')}
            </div>
            <div class="stg-form-grid" style="margin-top:8px">
                ${renderSelectField('cdpOverlayFontSizeSelect', 'cdpOverlayFontSize', 'appOverlaysFeedback', 'Overlay font size', [['compact', 'Compact'], ['normal', 'Normal'], ['large', 'Large']], cdpOverlayFontSize)}
                ${renderSelectField('composerRingSizeSelect', 'composerRingSize', 'appOverlaysFeedback', 'Composer Ring diameter (px)', [
                    ['compact', 'Compact (26px)'],
                    ['normal', 'Default (28px)'],
                    ['large', 'Large (30px)'],
                    ['xlarge', 'Extra Large (32px)'],
                ], composerRingSize)}
            </div>
            ${cdpDiagnosticHintHtml}
            <div class="storage-actions stg-cdp-actions">
                <button type="button" class="action-btn" id="cdpRecheckBtn" data-action="recheckCdp">${ICON.refresh} <span>${'Recheck CDP'}</span></button>
                ${isAppSidecar ? `<button type="button" class="action-btn" id="settingsResetOnboardingBtn" data-action="resetAppOnboarding"${showResetOnboardingBtn ? '' : ' hidden'}><span>${'Show Overview Setup Tip'}</span></button>` : ''}
                <span id="appOverlaysFeedback" class="threshold-feedback" role="status"></span>
            </div>
            <p class="stg-hint-note" id="cdpLauncherImpact">${'Creating the launcher only adds an entry. Save work before restarting the App from it. Removing it only removes the entry.'}</p>
            ${cdpLauncherRowHtml}
            <details id="settings-cdp-guide" class="stg-guide-details" data-state-key="settings-cdp-guide">
                <summary>${'Manual CDP launch and technical details'}</summary>
                <div class="stg-guide-body">
                    <p>${'How it works: overlays mount read-only Shadow DOM widgets via Chrome DevTools Protocol (DevToolsActivePort) — zero app.asar or host binary modification, local loopback only.'}</p>
                    <p class="stg-guide-step">${'Step 1 — Quit Antigravity App completely first (macOS: Cmd+Q and wait ~5s for background teardown; Windows/Linux: close all windows &amp; tray icon).'}</p>
                    <p class="stg-guide-step">${'Step 2 — Relaunch Antigravity App with --remote-debugging-port=0, then click Recheck CDP:'}</p>
                    <div class="stg-code-list">${([
                        ['darwin', 'macOS (Terminal — race-free wait &amp; launch)', macWaitLaunchCmd, 'Copy macOS command'],
                        ['win32', 'Windows (PowerShell)', winPsCmd, 'Copy Windows PowerShell command'],
                        ['win32', 'Windows (CMD / Shortcut)', winCmdShortcut, 'Copy Windows CMD command'],
                        ['linux', 'Linux', linuxLaunchCmd, 'Copy Linux command'],
                    ] as const).map(([plat, title, cmd, ariaEn]) =>
                        `<div class="stg-code-item${activePlatform === plat ? ' is-current-platform' : ''}"><div class="stg-code-item-head"><strong>${title}</strong><button type="button" class="action-btn cdp-copy-btn" data-copy-command="${esc(cmd)}" aria-label="${esc(ariaEn)}">${ICON.copy} <span>${'Copy'}</span></button></div><code>${esc(cmd)}</code></div>`,
                    ).join('')}</div>
                    <p class="stg-guide-note">${'Dock &amp; Taskbar tips: macOS drag &quot;Antigravity (CDP).app&quot; from Finder into Dock (never choose &quot;Keep in Dock&quot; on the running icon); Windows right-click .lnk to Pin to Taskbar; Linux pin &quot;Antigravity (CDP)&quot; from launcher to Ubuntu Dock.'}</p>
                </div>
            </details>
            </div>
        </details>`;

    // ── Group 5: Data, Backup & Diagnostics ──
    const updateInfo = buildUpdateStatusPillHtml(currentVersion, options?.updateStatus);
    const storageSectionHtml = storage ? `
            <div class="stg-divider"></div>
            <div class="setting-row">
                <label>${'Monitor records'}</label>
                <div class="storage-path-box">
                    <code class="storage-path-text">${esc(storage.stateFilePath)}</code>
                    <span class="storage-path-state ${storage.stateFileExists ? 'is-ready' : 'is-missing'}"><span>${storage.stateFileExists ? 'Ready' : 'Missing'}</span></span>
                </div>
                ${!isAppSidecar && stateBytes !== null && stateBytes >= storage.stateFileOpenWarnBytes
                    ? `<p class="stg-hint-note" role="status">${'Opening a large file may stall the editor. Reveal it in its folder first.'}</p>` : ''}
                <div class="storage-actions">
                    <button type="button" class="action-btn" id="copyStatePath">${ICON.copy} <span>${'Copy Path'}</span></button>
                    ${isAppSidecar ? '' : `<button type="button" class="action-btn" id="openStateFile">${ICON.file} <span>${'Open File'}</span></button>`}
                    <button type="button" class="action-btn" id="revealStateFile">${ICON.folder} <span>${'Reveal'}</span></button>
                    <span id="statePathFeedback" class="threshold-feedback" role="status"></span>
                </div>
                <div class="storage-stat-grid">
                    <div class="storage-stat"><span class="storage-stat-val">${esc(stateFileSizeLabel)}</span><span class="storage-stat-label">${'File Size'}</span></div>
                    <div class="storage-stat"><span class="storage-stat-val">${Number.isInteger(storage.calendarDayCount) && storage.calendarDayCount >= 0 ? storage.calendarDayCount : esc(unknown)}</span><span class="storage-stat-label">${'Calendar Days'}</span></div>
                </div>
            </div>` : '';

    const stateBudgetCeilingBytes = 1_572_864; // 1.5 MB hard ceiling
    const stateWithinBudget = stateBytes === null ? 'unknown' : String(stateBytes <= stateBudgetCeilingBytes);
    const ideGlobalStateMode = options?.ideGlobalStateMode ?? 'unknown';
    const storageModeLabel = ideGlobalStateMode === 'deferred_coexistence'
        ? 'Cleanup postponed'
        : ideGlobalStateMode === 'active' ? 'Stored in separate files' : unknown;
    const group5DataBackupDiag = `
        <details class="stg-card stg-group" id="settingsBackupCard" data-settings-group="data-backup-diagnostics" data-accent="storage">
            <summary class="stg-header">
                <span class="stg-header-icon">${ICON.database}</span>
                <span class="stg-group-label">${tHtml('settings.group.backupDiag')}</span>
            </summary>
            <div id="storageHealthCard" tabindex="-1" data-storage-health="true" data-state-within-budget="${stateWithinBudget}" data-ide-global-state="${esc(ideGlobalStateMode)}">
                <div class="storage-stat-grid" style="margin-bottom:10px">
                    <div class="storage-stat"><span class="storage-stat-val">${esc(stateFileSizeLabel)} / 1.50 MB</span><span class="storage-stat-label">${technical ? 'state-v1.json' : 'Main file size / limit'}</span></div>
                    <div class="storage-stat"><span class="storage-stat-val">${esc(storageModeLabel)}</span><span class="storage-stat-label">${technical ? 'telemetry-v2 / IDE globalState' : 'History storage'}</span></div>
                </div>
                <div class="storage-actions" style="margin-bottom:10px">
                    <button type="button" class="action-btn" id="storageCheckBtn" data-action="storageDiagnostics">Check storage</button>
                    <button type="button" class="action-btn" id="storageOptimizeBtn" data-action="optimizeStorage" disabled>Optimize storage</button>
                </div>
                <div id="storageSummary" role="status" aria-live="polite" class="stg-hint-note">Check local history size and space available for cleanup.</div>
                ${stateWithinBudget === 'false'
                    ? `<p id="storageBloatHint" class="stg-hint-note" role="status">${'Main storage file exceeds the 1.50 MB budget. Run Check storage and Optimize storage to reclaim obsolete versions safely.'}</p>` : ''}
                <div id="storageConfirm" hidden>
                    <p>Remove obsolete storage versions? Current history and the previous recovery point will be kept.</p>
                    <button type="button" class="action-btn" id="storageConfirmBtn" data-action="confirmOptimizeStorage">Remove obsolete versions</button>
                    <button type="button" class="action-btn" id="storageCancelBtn" data-action="cancelOptimizeStorage">Cancel</button>
                </div>
            </div>
            <div class="setting-row" data-backup-diagnostics="true">
                <label>${'Settings backup and diagnostics'}</label>
                <div class="storage-actions">
                    <button type="button" class="action-btn" aria-describedby="backupScope" id="exportSettingsBackupBtn" data-action="exportSettingsBackup">${ICON.file} <span>${tHtml('settings.exportJsonBackup')}</span></button>
                    <button type="button" class="action-btn" aria-describedby="backupScope" id="importSettingsBackupBtn" data-action="importSettingsBackup">${ICON.folder} <span>${tHtml('settings.importJsonBackup')}</span></button>
                    <input type="file" id="settingsBackupFileInput" accept=".json,application/json" hidden />
                    <button type="button" class="action-btn" aria-describedby="backupScope" id="exportRedactedDiagBtn" data-action="exportRedactedDiagnostics">${ICON.shield} <span>${tHtml('settings.exportRedactedDiag')}</span></button>
                    <span id="settingsBackupFeedback" class="threshold-feedback" role="status"></span>
                </div>
                <p id="backupScope" class="stg-hint-note" data-backup-exclusions="true">${'Import replaces included preferences only (JSON, ≤64 KB). Backups exclude chat history and local overlay consent.'} ${tHtml('settings.backupExclusions')}</p>
            </div>

            <div class="stg-divider"></div>

            <div class="setting-row">
                <label for="calendarRetentionInput"${calRetentionTip}>${'Keep daily usage (30–3,650 days)'}</label>
                <div class="threshold-input-row">
                    ${renderNumSpinner('calendarRetentionInput', calendarRetentionDays, 30, 3650, 30, 'Decrease calendar retention days', 'Increase calendar retention days', 'data-app-setting="calendarRetentionDays" data-setting-type="int" data-feedback-id="calendarRetentionFeedback"')}
                    <button type="button" class="action-btn" id="calendarRetentionSaveBtn" aria-label="${esc('Save days to keep')}"><span>${'Save'}</span></button>
                    <span id="calendarRetentionFeedback" class="threshold-feedback" role="status"></span>
                </div>
            </div>

            ${storageSectionHtml}
        </details>`;

    const groupGlobalRules = buildGlobalRulesCardHtml(options?.globalRules, privacyMasked, options?.includeRepoRulesReference !== false);

    const tag = currentVersion.startsWith('v') ? currentVersion : `v${currentVersion}`;
    const buildIdBadge = options?.buildId ? ` <code class="spec-short-id" data-build-id="${esc(options.buildId)}">${esc(options.buildId)}</code>` : '';
    const liveness = options?.sidecarLivenessState;
    const reload = isAppSidecar
        ? 'After upgrading, switch the plugin off and on in Customizations. Keep the App open.'
        : 'After upgrading, run Developer: Reload Window in the IDE.';
    const serviceStatus = liveness === 'wedged'
        ? 'Monitor service is not responding.'
        : liveness === 'unknown' ? 'Service status unknown.'
            : liveness === 'healthy' ? 'Service responding.' : '';
    const livenessNoteHtml = `<p class="stg-hint-note" data-safe-reload-rule="true"${liveness ? ` data-sidecar-liveness="${esc(liveness)}"` : ''}>${serviceStatus} ${reload}</p>`;
    const mixedPeerBannerHtml = options?.mixedVersionPeerDetected
        ? `<p class="stg-hint-note" data-mixed-version-coexistence="true">${'An older window is open. Records are merged and writes are limited to preserve compatibility.'}</p>`
        : '';
    const checkedAt = options?.updateStatus?.checkedAt;
    const checkedTime = typeof checkedAt === 'number' ? new Date(checkedAt) : null;
    const validTime = checkedTime && Number.isFinite(checkedTime.getTime()) && checkedTime.getTime() > 0;
    const openVsxUrl = 'https://open-vsx.org/extension/chifty/anticlaudex';
    const reloadPending = options?.updateStatus?.status === 'applied' || Boolean(options?.updateStatus?.requiresReload);
    const updates = `
        <section class="stg-card stg-updates" id="updatesSettingsCard" data-settings-group="version-updates">
            <div class="stg-header">
                <h2>${'Version &amp; Updates'}</h2>
                ${updateInfo.pillHtml}
            </div>
            <div class="stg-update-summary">
                <p>${'Running'} <strong>${esc(tag)}</strong>${buildIdBadge}
                    <span class="stg-checked-at">${'Last checked'} <time id="settingsUpdateCheckedAt"${validTime ? ` datetime="${checkedTime.toISOString()}"` : ''}>${validTime ? esc(checkedTime.toLocaleString('en-US')) : ''}</time></span>
                </p>
                <div class="storage-actions">
                    <button type="button" class="action-btn" id="settingsCheckUpdatesBtn" data-action="checkForUpdates">${ICON.refresh} <span>${'Check for Updates'}</span></button>
                    <button type="button" class="action-btn stg-btn-primary" id="settingsUpgradeNowBtn" data-action="applyPluginUpdate"${updateInfo.updateAvailable && !reloadPending ? '' : ' hidden'}>${'Upgrade Now'}</button>
                    ${isAppSidecar
            ? `<a class="action-btn stg-btn-primary" id="settingsOpenCustomizationsLink" href="customization://antigravity-context-monitor"${reloadPending ? '' : ' hidden'}>${ICON.externalLink} <span>${'Open Customizations'}</span></a>`
            : `<button type="button" class="action-btn stg-btn-primary" id="settingsReloadWindowBtn" data-action="reloadIdeWindow"${reloadPending ? '' : ' hidden'}>${ICON.refresh} <span>${'Reload Window'}</span></button>
                    <a class="action-btn" id="settingsOpenVsxLink" data-action="openExternalUrl" data-url="${openVsxUrl}" href="${openVsxUrl}" target="_blank" rel="noopener noreferrer">${ICON.externalLink} <span>${'Open VSX'}</span></a>`}
                    <span id="updatesFeedback" class="threshold-feedback" role="status"></span>
                </div>
            </div>
            ${livenessNoteHtml}
            ${mixedPeerBannerHtml}
            <label class="toggle-row">
                <input type="checkbox" id="toggleAutoCheckUpdates" class="toggle-cb" data-app-setting="autoCheckUpdates" data-feedback-id="updatesFeedback"${autoCheckUpdates ? ' checked' : ''} />
                <span class="toggle-track"><span class="toggle-thumb"></span></span>
                <span>${'Check GitHub Releases automatically'}</span>
            </label>
            <details id="settings-agent-install" class="stg-guide-details">
                <summary>${'Install or upgrade with an AI agent'}</summary>
                <p class="stg-hint-note"><code>Follow AGENTS.md in Chifth/Anticlaudex to install or upgrade this plugin.</code></p>
            </details>
        </section>`;

    const claudeEnabled = mergedRaw.enableClaudeCode !== false;
    const codexEnabled = mergedRaw.enableCodex !== false;
    const claudeHomeDirVal = typeof mergedRaw.claudeHomeDir === 'string' ? mergedRaw.claudeHomeDir : '';
    const codexHomeDirVal = typeof mergedRaw.codexHomeDir === 'string' ? mergedRaw.codexHomeDir : '';
    const ext = options?.externalProviders;
    const bridgeStatus = options?.claudeBridgeStatus;
    const bridgeConnected = bridgeStatus?.state === 'connected';
    const bridgeConflict = bridgeStatus?.state === 'custom_existing';

    const claudeStatusText = !claudeEnabled
        ? 'Disabled'
        : ext?.claudeCode?.quota?.fiveHour || ext?.claudeCode?.quota?.weekly
            ? 'Active + Live 5h/7d Quotas'
            : bridgeConnected
                ? 'Bridge Connected (awaiting prompt)'
                : bridgeConflict
                    ? 'Custom statusLine detected'
                    : ext?.claudeCode?.available
                        ? 'Sessions Active (Bridge not yet linked)'
                        : 'Waiting for ~/.claude data';
    const claudePillClass = !claudeEnabled
        ? 'stg-status-pill'
        : ext?.claudeCode?.quota?.fiveHour || bridgeConnected
            ? 'stg-status-pill is-uptodate'
            : bridgeConflict
                ? 'stg-status-pill is-error'
                : 'stg-status-pill';

    const codexStatusText = !codexEnabled
        ? 'Disabled'
        : ext?.codex?.quota?.fiveHour || ext?.codex?.quota?.weekly
            ? 'Active + Live 5h/7d Quotas'
            : ext?.codex?.available
                ? 'Sessions Active'
                : 'Waiting for ~/.codex data';
    const codexPillClass = !codexEnabled
        ? 'stg-status-pill'
        : ext?.codex?.quota?.fiveHour || ext?.codex?.available
            ? 'stg-status-pill is-uptodate'
            : 'stg-status-pill';

    const claudeBridgeSnippet = JSON.stringify({
        statusLine: {
            type: 'command',
            command: 'node "~/.claude/anticlaudex-statusline-bridge.mjs"',
        },
    }, null, 2);

    const groupProviders = `
        <details class="stg-card stg-group" id="settings-providers" data-settings-group="external-providers" data-accent="display">
            <summary class="stg-header">
                <span class="stg-header-icon">${ICON.settings}</span>
                <span class="stg-group-label">${'External Providers (Claude Code &amp; Codex)'}</span>
            </summary>
            <div class="toggle-group">
                <div class="toggle-row" style="justify-content:space-between;gap:8px;flex-wrap:wrap;">
                    ${renderToggleRow('toggleEnableClaudeCode', claudeEnabled, `<strong>Claude Code</strong> <span class="dim">(~/.claude)</span>`, ' data-app-setting="enableClaudeCode" data-feedback-id="providersFeedback"')}
                    <span class="${claudePillClass}" id="claudeProviderStatusPill">${esc(claudeStatusText)}</span>
                </div>
                <div class="toggle-row" style="justify-content:space-between;gap:8px;flex-wrap:wrap;">
                    ${renderToggleRow('toggleEnableCodex', codexEnabled, `<strong>Codex (ChatGPT)</strong> <span class="dim">(~/.codex)</span>`, ' data-app-setting="enableCodex" data-feedback-id="providersFeedback"')}
                    <span class="${codexPillClass}" id="codexProviderStatusPill">${esc(codexStatusText)}</span>
                </div>
            </div>
            <div class="stg-divider"></div>
            <div class="setting-row">
                <label>${'Claude Code live 5h/7d quota bridge'}</label>
                <p class="stg-hint-note">${'Codex 5h/7d limits are read directly from local session logs. For Claude Code, click below to install a lightweight read-only statusLine script into ~/.claude/settings.json.'}</p>
                <div class="storage-actions" style="margin-top:8px;">
                    <button type="button" class="action-btn${bridgeConnected ? '' : ' stg-btn-primary'}" id="setupClaudeBridgeBtn" data-action="setupClaudeBridge" data-feedback-id="providersFeedback">
                        ${ICON.bolt} <span>${bridgeConnected
                            ? 'Reinstall statusLine Bridge'
                            : (bridgeConflict
                                ? 'Replace Existing statusLine'
                                : 'Connect statusLine Bridge')}</span>
                    </button>
                    <button type="button" class="action-btn" id="removeClaudeBridgeBtn" data-action="removeClaudeBridge" data-feedback-id="providersFeedback"${bridgeConnected ? '' : ' hidden'}>
                        ${ICON.trash} <span>${'Disconnect Bridge'}</span>
                    </button>
                    <button type="button" class="action-btn cdp-copy-btn" id="copyClaudeBridgeBtn" data-copy-command="${esc(claudeBridgeSnippet)}">
                        ${ICON.copy} <span>${'Copy JSON'}</span>
                    </button>
                    <span id="providersFeedback" class="threshold-feedback" role="status"></span>
                </div>
                <pre class="storage-path-box" style="overflow-x:auto;font-size:11px;padding:8px;margin-top:8px;"><code>${esc(claudeBridgeSnippet)}</code></pre>
            </div>
            <div class="stg-divider"></div>
            ${buildClaudeUsageApiSettingsHtml(mergedRaw.claudeUsageApiEnabled === true, ext?.claudeUsageApi, claudeEnabled)}
            <details id="settings-provider-dirs" class="stg-guide-details">
                <summary>${'Custom provider directories (optional)'}</summary>
                <div class="stg-form-grid" style="margin-top:8px;">
                    <div class="stg-field">
                        <label for="claudeHomeDirInput">${'Claude Code directory'}</label>
                        <div style="display:flex;gap:6px;align-items:center;">
                            <input type="text" id="claudeHomeDirInput" class="threshold-input" style="flex:1;" data-app-setting="claudeHomeDir" data-setting-type="string" data-feedback-id="providersDirsFeedback" value="${esc(claudeHomeDirVal)}" placeholder="~/.claude" />
                            ${isAppSidecar ? '' : `<button type="button" class="action-btn" data-action="browseProviderDir" data-target="claudeHomeDir" data-feedback-id="providersDirsFeedback">${ICON.folder} <span>${'Browse…'}</span></button>`}
                        </div>
                    </div>
                    <div class="stg-field">
                        <label for="codexHomeDirInput">${'Codex directory'}</label>
                        <div style="display:flex;gap:6px;align-items:center;">
                            <input type="text" id="codexHomeDirInput" class="threshold-input" style="flex:1;" data-app-setting="codexHomeDir" data-setting-type="string" data-feedback-id="providersDirsFeedback" value="${esc(codexHomeDirVal)}" placeholder="~/.codex" />
                            ${isAppSidecar ? '' : `<button type="button" class="action-btn" data-action="browseProviderDir" data-target="codexHomeDir" data-feedback-id="providersDirsFeedback">${ICON.folder} <span>${'Browse…'}</span></button>`}
                        </div>
                    </div>
                </div>
                <div class="storage-actions" style="margin-top:8px;">
                    <button type="button" class="action-btn" id="saveProviderDirsBtn"><span>${'Save Paths'}</span></button>
                    ${isAppSidecar ? '' : `<button type="button" class="action-btn" id="openProviderWizardBtn" data-action="openProviderWizard">${ICON.bolt} <span>${'Setup Wizard…'}</span></button>`}
                    <span id="providersDirsFeedback" class="threshold-feedback" role="status"></span>
                </div>
            </details>
        </details>`;

    return `${updates}<div class="stg-categories">
        <div class="stg-column">${isAppSidecar ? group4OverlaysCdp : ''}${group1DisplayLanguage}${group2TelemetryMetrics}${isAppSidecar ? '' : group3CurrencyPricing}</div>
        <div class="stg-column">${isAppSidecar ? group3CurrencyPricing : group4OverlaysCdp}${groupProviders}${groupGlobalRules}${group5DataBackupDiag}</div>
    </div>`;
}

export function getSettingsTabStyles(): string {
    return `
#tab-settings .stg-card {
    box-shadow: none;
    border: 0;
    border-radius: 0;
    background: transparent;
    padding-inline: 0;
    min-width: 0;
    overflow-wrap: anywhere;
}
#tab-settings .stg-column { gap: 0; }
#tab-settings .stg-group { border-top: 1px solid var(--ed-border); }
#tab-settings .stg-header { gap: 8px; }
#tab-settings .stg-header-icon {
    width: 18px;
    height: 18px;
    border: 0;
    background: transparent;
    color: inherit;
}
#tab-settings .stg-group[open] > summary {
    border: 0;
    margin-bottom: 0;
    color: var(--ed-highlight);
}
#tab-settings .stg-updates { padding-block: 0; }
#tab-settings .stg-updates .stg-header { flex-wrap: wrap; }
#tab-settings .stg-checked-at:not(:has(time[datetime])) { display: none; }
#tab-settings .toggle-row { min-height: 36px; border-radius: 0; }
#settings-ide-status-bar .toggle-row > span:last-child {
    display: flex;
    flex: 1;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 4px;
}
#settings-ide-status-bar code { margin-inline-start: auto; white-space: nowrap; }
#settings-linux-launcher p { margin-top: 6px; font-size: .8125rem; color: var(--ed-ink-secondary); }
#tab-settings .stg-update-summary strong {
    color: var(--ed-highlight);
    font-size: 1.25rem;
    font-variant-numeric: tabular-nums;
}
#tab-settings .stg-hint-note { color: var(--ed-ink-secondary); max-width: 75ch; }
#tab-settings .storage-path-text, #tab-settings .action-btn,
#tab-settings .stg-seg-btn, #tab-settings .stg-status-pill {
    white-space: normal;
    overflow-wrap: anywhere;
    max-width: 100%;
    height: auto;
}
#tab-settings :is(.action-btn,.stg-seg-btn,.preset-btn) { min-height: 32px; }

#tab-settings .stg-seg-group, #tab-settings .storage-path-box { flex-wrap: wrap; }
#tab-settings :is(.stg-seg-btn,.zoom-preset).is-active {
    color: var(--ed-highlight);
    background: var(--ed-soft);
    border-color: currentColor;
    font-weight: 650;
}
#tab-settings [data-sidecar-liveness="wedged"],
#tab-settings [data-state-within-budget="false"] .storage-stat:first-child .storage-stat-val { color: var(--ed-danger-text); }
#tab-settings :is(summary,button,select,textarea,input:not(.toggle-cb),a):focus-visible {
    outline: 2px solid var(--ed-focus);
    outline-offset: 2px;
}
#tab-settings .stg-field[hidden] { display: none; }
@media (max-width: 899px) {
    #tab-settings .stg-categories { gap: 0; grid-template-columns: minmax(0,1fr); }
}
`;
}
