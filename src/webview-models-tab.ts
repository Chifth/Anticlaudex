// ─── Models Tab Content Builder ─────────────────────────────────────────────
// Centralizes model-related information: default model, personal model quota,
// and official model configurations and limit parameters without GM data contamination.

import type { CurrencyCode, CurrencyInput } from './core/currency';
import { formatCurrencyAmount } from './core/currency';
import type { ClaudeBridgeInstallStatus, DashboardProviderFilter, MultiProviderSnapshot, ProviderAggregateSnapshot, ProviderQuotaWindow } from './providers/types';
import { formatResetCountdownFromMs } from './reset-time';
import type { QuotaCapEstimator, QuotaCapPersistedState } from './core/quota-cap-estimator';
import { formatNumber, getLanguage, tHtml } from './i18n-core';
import type { AgyUsageCliUiStatus, QuotaCapUiSummary } from './monitor-overview';
import {
    DEFAULT_CONTEXT_LIMITS,
    ModelConfig,
    UserStatusInfo,
    getCatalogModelSpec,
    getModelSpecs,
    ModelSpec,
    getAvailableImageModelSpecs,
    getQuotaPoolKey,
    isImageGenerationModel,
    localizePickerEffortLabel,
    type OrchestratorSettings,
    type UserQuotaSummary,
} from './models';
import {
    resolvePricingDetail,
    formatUsdPerMillion,
    type ModelPricing,
    type OrchestratorPricingMode,
} from './pricing-store';
import {
    DEFAULT_MIN_WEEKLY_ACTIVE_DAYS,
    DEFAULT_MIN_WEEKLY_ACTIVE_HOURS,
    DEFAULT_MIN_WEEKLY_SPAN_HOURS,
    type QuotaDirectionMode,
    type QuotaRunwayEstimate,
    type QuotaWindowMode,
    type WeeklyQuotaRunwayEstimate,
} from './quota-runway';
import { ICON } from './webview-icons';
import {
    buildCustomModelBannerHtml,
    buildStaleBannerHtml,
    formatRunwayBadgeHtml,
    type MonitorStaleState,
} from './webview-overview-tab';
import {
    buildDefaultModelCard,
    buildModelQuotaGrid,
    resolveQuotaUsedBarVisual,
    sortModels,
    type QuotaAlignedTableSortCol,
    type QuotaAlignedTableSortDir,
    type QuotaBurnPoolInput,
    type QuotaValuationBasis,
} from './webview-profile-tab';
import { esc, richTipBiAttrs as richTipAttrs, skeletonCard, slugKey } from './webview-helpers';

export interface ModelsTabOptions {
    orchestratorSettings?: OrchestratorSettings | null;
    quotaSummary?: UserQuotaSummary | null;
    customPricing?: Record<string, ModelPricing>;
    orchestratorPricingMode?: OrchestratorPricingMode;
    quotaRunways?: Record<string, QuotaRunwayEstimate>;
    /** Optional Weekly Active-Hours Quota Pace Forecast estimates keyed by pool (or array). */
    weeklyRunways?: Record<string, WeeklyQuotaRunwayEstimate> | readonly WeeklyQuotaRunwayEstimate[];
    /** Active quota horizon window mode (`'5h' | '7d' | 'tightest'`). */
    quotaWindowMode?: QuotaWindowMode;
    /** Active quota display direction (`'remaining' | 'used'`). */
    quotaDirectionMode?: QuotaDirectionMode;
    /** Explicit zero-day unseen model IDs to tag with the adaptive badge (auto-detected when omitted). */
    zeroDayModelIds?: readonly string[] | ReadonlySet<string>;
    isCustomModelActive?: boolean;
    staleState?: MonitorStaleState | null;
    /** v1.18.4: Optional pre-projected per-pool `5h` & `7d` implied quota cap summary. */
    quotaCapSummary?: QuotaCapUiSummary | null;
    /** v1.18.4: Optional raw `QuotaCapEstimator` or persisted state. */
    quotaCapEstimator?: QuotaCapEstimator | QuotaCapPersistedState | null;
    /** v1.18.4: Optional `agy usage` CLI calibration status. */
    agyUsageCliStatus?: Partial<AgyUsageCliUiStatus> | null;
    displayCurrency?: CurrencyInput;
    customFxRate?: number | null;
    customFxCurrency?: CurrencyCode | string | null;
    privacyMasked?: boolean;
    account?: string | null;
    viewportWidthPx?: number | null;
    /** v2.0: Quota valuation basis (`'actual_api_1x'` default vs `'pool_baseline_weighted'`). */
    quotaValuationBasis?: QuotaValuationBasis;
    /** v2.0: Quota layout view (`'cards'` default vs `'table'`). */
    quotaView?: 'cards' | 'table';
    /** v2.0: 3-state sort column for aligned cycle table. */
    quotaSortCol?: QuotaAlignedTableSortCol;
    /** v2.0: 3-state sort direction for aligned cycle table. */
    quotaSortDir?: QuotaAlignedTableSortDir;
    /** v2.0: Optional quota curve series for `#quotaBurnSvg` OLS forecast chart. */
    quotaCurves?: readonly QuotaBurnPoolInput[];
    /** v2.0: Active selected curve ID in `#quotaBurnSvg`. */
    selectedQuotaCurveId?: string;
    /** v2.0: Copy register (`'plain'` default vs `'technical'`). */
    copyRegister?: 'plain' | 'technical';
    /** v2.0: Orthogonal `+CB` colorblind-safe SVG pattern overlay. */
    a11yPatternOverlay?: boolean;
    /** v2.0: Render empirical shared-pool weight disclaimer card. */
    showEmpiricalDisclaimer?: boolean;
    /** v2.0: Reference timestamp (ms) for deterministic elapsed ticks & OLS forecasts. */
    nowMs?: number;
    /** Multi-provider external telemetry (Claude Code & Codex). */
    externalProviders?: MultiProviderSnapshot | null;
    externalProvidersLoading?: boolean;
    providerFilter?: DashboardProviderFilter;
    claudeBridgeStatus?: ClaudeBridgeInstallStatus | null;
    surface?: 'ide' | 'app-sidecar';
}

const ORCH_ICON_SVG = '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="6" r="3"/><circle cx="18" cy="6" r="3"/><circle cx="12" cy="18" r="3"/><path d="M8.5 7.5 11 15.5"/><path d="M15.5 7.5 13 15.5"/></svg>';

const SPEC_ICON_SVG = '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2" ry="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>';
const IMAGE_SPEC_ICON_SVG = '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg>';

/** Use the selected UI locale, independent of the extension host's OS locale. */
function formatTokensHtml(value: number): string {
    return Number.isSafeInteger(value) && value > 0
        ? esc(formatNumber(value))
        : 'Not available';
}

function thinkingDescriptionHtml(spec: ModelSpec): string {
    if (spec.thinkingCapabilityReported === false) {
        return 'Not reported by host';
    }
    if (!spec.supportsThinking) { return 'Not supported'; }
    if (spec.supportsAdaptiveThinking) { return 'Adaptive'; }
    if (spec.thinkingBudget === -1) { return 'Dynamic'; }
    if (Number.isFinite(spec.thinkingBudget) && spec.thinkingBudget > 0) {
        return `${'Budget'}: ${formatTokensHtml(spec.thinkingBudget)}`;
    }
    // A zero/absent budget does not mean thinking is disabled. New adaptive
    // Claude models expose supportsThinking=true without a fixed token budget.
    return 'Supported · Budget unspecified';
}

function thinkingRichTipAttrs(key: string, spec: ModelSpec): string {
    if (spec.thinkingCapabilityReported === false) {
        return richTipAttrs(
            key,
            'Thinking Capability',
            'The host has not reported reasoning capabilities for this model.',
        );
    }
    if (!spec.supportsThinking) {
        return richTipAttrs(
            key,
            'Thinking: Not Supported',
            'This model generates direct answers without a separate internal reasoning trace.',
            'Catalog flag: supportsThinking = false.',
        );
    }
    if (spec.supportsAdaptiveThinking) {
        return richTipAttrs(
            key,
            'Adaptive Thinking',
            'The model automatically scales its internal reasoning depth based on task difficulty.',
            'Mode: Adaptive · Higher effort tiers allow deeper reasoning.',
        );
    }
    if (spec.thinkingBudget === -1) {
        return richTipAttrs(
            key,
            'Dynamic Thinking',
            'The backend allocates thinking tokens dynamically per turn instead of enforcing a fixed cap.',
            'Mode: Dynamic (thinkingBudget = -1).',
        );
    }
    if (Number.isFinite(spec.thinkingBudget) && spec.thinkingBudget > 0) {
        const formatted = formatNumber(spec.thinkingBudget);
        return richTipAttrs(
            key,
            'Fixed Thinking Budget',
            `The model can spend up to ${formatted} internal reasoning tokens before writing the final answer.`,
            'Mode: Budget · Thinking tokens count inside Max Output.',
        );
    }
    return richTipAttrs(
        key,
        'Thinking Supported',
        'Extended reasoning is supported, though the host catalog did not publish a fixed token cap.',
        'Mode: Supported · Budget managed by server or effort tier.',
    );
}

function providerLabelHtml(provider: string): string {
    const key = provider.replace(/^API_PROVIDER_/, '');
    const labels: Record<string, string> = {
        GOOGLE_GEMINI: 'Google Gemini',
        ANTHROPIC_VERTEX: 'Anthropic · Vertex',
        ANTHROPIC: 'Anthropic',
        OPENAI_VERTEX: 'OpenAI · Vertex',
        OPENAI: 'OpenAI',
    };
    const resolved = labels[key] || key.replace(/_/g, ' ');
    return resolved ? esc(resolved) : 'Provider not available';
}

function providerRichTipAttrs(key: string, provider: string, isImageGeneration = false): string {
    const normalized = provider.replace(/^API_PROVIDER_/, '');
    const descMap: Record<string, readonly [string, string]> = {
        GOOGLE_GEMINI: isImageGeneration
            ? [
                'Served directly by Google Gemini infrastructure; image-generation allowance is separate from chat quota pools.',
                'Served directly by Google Gemini infrastructure; image-generation allowance is separate from chat quota pools.',
            ]
            : [
                'Served directly by Google Gemini infrastructure and billed against the Gemini shared quota pool.',
                'Served directly by Google Gemini infrastructure and billed against the Gemini shared quota pool.',
            ],
        ANTHROPIC_VERTEX: [
            'Anthropic Claude model hosted through Google Cloud Vertex AI, drawing from the Claude / GPT quota pool.',
            'Anthropic Claude model hosted through Google Cloud Vertex AI, drawing from the Claude / GPT quota pool.',
        ],
        ANTHROPIC: [
            'Anthropic Claude model served via Anthropic API routing.',
            'Anthropic Claude model served via Anthropic API routing.',
        ],
        OPENAI_VERTEX: [
            'OpenAI model hosted via Vertex AI integration, drawing from the Claude / GPT quota pool.',
            'OpenAI model hosted via Vertex AI integration, drawing from the Claude / GPT quota pool.',
        ],
        OPENAI: [
            'OpenAI model served via OpenAI API routing.',
            'OpenAI model served via OpenAI API routing.',
        ],
    };
    const desc = Object.hasOwn(descMap, normalized) ? descMap[normalized] : undefined;
    if (!provider.trim()) {
        return richTipAttrs(
            key,
            'Model Provider',
            'The local service did not report a provider identifier for this catalog entry.',
        );
    }
    return richTipAttrs(
        key,
        'Model Provider',
        desc ? desc[0] : `Model backend provider reported by the host (${normalized.replace(/_/g, ' ')}).`,
        `Catalog enum: ${provider}`,
    );
}

/** A configured route is a capability, not proof of per-request delegation. */
function orchestrationDescription(spec: ModelSpec, cardKey: string): string {
    const target = spec.executionModelId;
    if (!target || !/^MODEL_[A-Z0-9_]+$/.test(target) || target.includes('UNSPECIFIED')
        || target === spec.placeholderId) { return ''; }
    const worker = getModelSpecs().find(candidate => candidate.placeholderId === target);
    const routeTip = richTipAttrs(
        `models-spec-execroute-${cardKey}`,
        'Configured Execution Model',
        'Fixed worker model paired with this coordinator on the server to handle concrete tool and coding steps.',
        'Capability only — actual usage & cost follow whichever model is reported per call.',
    );
    return `<div class="spec-orchestration"${routeTip}>
        <p><strong>${'Configured execution model'}:</strong> ${esc(worker?.displayName || target)}</p>
        <p><code>${esc(worker?.modelId || target)}</code></p>
        ${worker ? `<p>${'Execution context &amp; max output'}: ${formatTokensHtml(worker.maxTokens)} / ${formatTokensHtml(worker.maxOutputTokens)}</p>` : ''}
        <p>${'Server-managed fixed coordinator route. Usage and costs follow the actual model reported per call; Custom Orchestrator Mode pairs eligible models dynamically via Orchestrator Settings.'}</p>
    </div>`;
}

function formatRoleFamilyName(stem: string): string {
    const known: Record<string, string> = {
        'gemini-4-neon': 'Gemini 4 Neon',
        'gemini-4-carbon': 'Gemini 4 Carbon',
        'gemini-4-argon': 'Gemini 4 Argon',
        'gemini-4-hydrogen': 'Gemini 4 Hydrogen',
        'gemini-3.8-flash': 'Gemini 3.8 Flash',
        'claude-opus-5-5': 'Claude Opus 5.5',
        'claude-sonnet-5-5': 'Claude Sonnet 5.5',
    };
    const key = stem.trim().toLowerCase();
    if (Object.hasOwn(known, key)) { return known[key]; }
    return key
        .replace(/-(\d+)-(\d+)$/, ' $1.$2')
        .split(/[-_]+/)
        .filter(Boolean)
        .map(part => part.charAt(0).toUpperCase() + part.slice(1))
        .join(' ');
}

function poolChipHtml(modelId: string, keyPrefix: string): string {
    const pool = getQuotaPoolKey(modelId);
    if (pool === 'gemini') {
        const tip = richTipAttrs(
            `${keyPrefix}-pool-gemini`,
            'Gemini Shared Quota Pool',
            'All Gemini chat models and effort tiers draw from this shared 5-hour and weekly quota pool.',
            'Separate from the Claude / GPT pool.',
        );
        return `<span class="orch-pool-chip"${tip}>Gemini</span>`;
    }
    if (pool === 'premium') {
        const tip = richTipAttrs(
            `${keyPrefix}-pool-premium`,
            'Claude / GPT Shared Quota Pool',
            'Claude and GPT models share this separate 5-hour and weekly quota pool.',
            'Cross-pool routing splits usage across Gemini and Claude / GPT pools.',
        );
        return `<span class="orch-pool-chip"${tip}>Claude / GPT</span>`;
    }
    return '';
}

function buildPricingProvenanceTipAttrs(
    key: string,
    provenance: 'official' | 'mapped_base' | 'custom' | 'unpriced',
    mappedBaseLabel?: string,
): string {
    if (provenance === 'mapped_base') {
        const baseTextEn = mappedBaseLabel ? ` (${mappedBaseLabel})` : '';
        return richTipAttrs(
            key,
            'Est. via Base Model',
            `Fixed Orchestrator model has no standalone public API list price; estimated using its underlying base model rate${baseTextEn}.`,
            'Switch to Strict mode in Settings to mark mapped models Unpriced until custom rates are set.',
        );
    }
    if (provenance === 'custom') {
        return richTipAttrs(
            key,
            'Custom Rate',
            'Uses the custom per-1M token rate you saved in the Usage & Cost tab instead of built-in reference rates.',
            'Reference estimate only — does not affect Antigravity subscription billing.',
        );
    }
    return richTipAttrs(
        key,
        'Unpriced Model',
        'No public per-1M token rate is available (or Strict mode hides mapped-base estimates), so USD cost is omitted.',
        'You can enter a custom rate in the Usage & Cost tab at any time.',
    );
}

function buildRoleEffectiveRatesHtml(
    modelId: string,
    roleKey: string,
    customPricing?: Record<string, ModelPricing>,
    orchestratorPricingMode?: OrchestratorPricingMode,
): string {
    if (!modelId) { return ''; }
    const detail = resolvePricingDetail(modelId, customPricing || {}, { orchestratorPricingMode });
    if (!detail.pricing) {
        const tip = buildPricingProvenanceTipAttrs(`models-orch-price-${roleKey}`, 'unpriced');
        return `<div class="orch-role-rates" data-price-state="unpriced"><span class="spec-price-badge is-unpriced"${tip}>${'Unpriced'}</span></div>`;
    }
    const items: string[] = [
        `${'In'} ${esc(formatUsdPerMillion(detail.pricing.input))}`,
        `${'Out'} ${esc(formatUsdPerMillion(detail.pricing.output))}`,
    ];
    if (detail.pricing.cacheRead > 0) {
        items.push(`${'Cache'} ${esc(formatUsdPerMillion(detail.pricing.cacheRead))}`);
    }
    if (detail.pricing.thinking > 0 && detail.pricing.thinking !== detail.pricing.output) {
        items.push(`${'Think'} ${esc(formatUsdPerMillion(detail.pricing.thinking))}`);
    }
    const ratesTip = richTipAttrs(
        `models-orch-rates-${roleKey}`,
        'API Reference Rates',
        'Public per-1M token list rates used to estimate equivalent API cost — not your actual subscription charge.',
        'In = fresh input · Out = output · Cache = prompt cache read (USD per 1M tokens).',
    );
    const provTag = detail.provenance === 'mapped_base'
        ? ` <span class="orch-role-status" data-pricing-provenance="mapped_base"${buildPricingProvenanceTipAttrs(`models-orch-prov-${roleKey}`, 'mapped_base', detail.mappedBaseLabel)}>${'Est. via Base Model'}</span>`
        : detail.provenance === 'custom'
            ? ` <span class="orch-role-status is-custom" data-pricing-provenance="custom"${buildPricingProvenanceTipAttrs(`models-orch-prov-${roleKey}`, 'custom')}>${'Custom'}</span>`
            : '';
    return `<div class="orch-role-rates" data-price-state="${detail.provenance === 'mapped_base' ? 'mapped' : 'priced'}"><span class="spec-price-values"${ratesTip}>${items.join(' · ')}</span>${provTag}</div>`;
}

export function buildOrchestratorSettingsCard(
    settings: OrchestratorSettings | null | undefined,
    options?: Pick<ModelsTabOptions, 'customPricing' | 'orchestratorPricingMode'>,
): string {
    if (!settings) { return ''; }
    const language = getLanguage();
    const orchLabel = localizePickerEffortLabel(
        settings.effectiveOrchestratorModel,
        settings.effectiveOrchestratorLabel || settings.effectiveOrchestratorModel,
        language,
    );
    const execLabel = localizePickerEffortLabel(
        settings.effectiveExecutorModel,
        settings.effectiveExecutorLabel || settings.effectiveExecutorModel,
        language,
    );
    const modeBadge = settings.mode === 'custom'
        ? `<span class="orch-mode-pill is-custom"${richTipAttrs(
            'models-orch-mode',
            'Custom Orchestrator Mode',
            'You pinned a custom Orchestrator or Executor model instead of using the automatic platform default.',
            'Each role draws from its own model quota pool.',
        )}>${'Custom'}</span>`
        : `<span class="orch-mode-pill is-default"${richTipAttrs(
            'models-orch-mode',
            'Default Orchestrator Mode',
            'Antigravity automatically pairs the highest-effort default models for planning and execution.',
            'Configure custom pairing inside Antigravity Orchestrator Settings.',
        )}>${'Default'}</span>`;
    const roleStatus = (roleKey: string, isCustom: boolean) => isCustom
        ? `<span class="orch-role-status is-custom"${richTipAttrs(
            `models-orch-status-${roleKey}`,
            'Pinned Role Model',
            'Explicitly pinned in your Orchestrator Settings instead of following the automatic default.',
            'Source: explicit user override.',
        )}>${'Pinned'}</span>`
        : `<span class="orch-role-status"${richTipAttrs(
            `models-orch-status-${roleKey}`,
            'Auto Default',
            'Automatically selects the highest available reasoning effort tier of the default model family.',
            'Rule: active when no custom model is pinned for this role.',
        )}>${'Auto default'}</span>`;
    const orchFamilies = settings.roles.orchestrators.map(formatRoleFamilyName);
    const execFamilies = settings.roles.executors.map(formatRoleFamilyName);
    const shortId = (roleKey: string, id: string) => id
        ? `<code class="spec-short-id"${richTipAttrs(
            `models-orch-shortid-${roleKey}`,
            'Internal Model ID',
            `Full catalog placeholder ID: ${id}`,
            'Used internally by Antigravity to route requests and match pricing.',
        )}>${esc(id.replace(/^MODEL_PLACEHOLDER_/, ''))}</code>` : '';
    const sourceBadge = settings.settingsSource === 'config_fallback'
        ? `<span class="orch-role-status" data-settings-source="config_fallback"${richTipAttrs(
            'models-orch-source',
            'Local Config Fallback',
            'Loaded from ~/.gemini/config/config.json because live orchestrator settings were not yet returned by the local service.',
            'Updates automatically once live settings sync.',
        )}>${'Local config'}</span>`
        : '';
    const creditsMeta = typeof settings.useAiCredits === 'boolean'
        ? `<div class="orch-family-row"${richTipAttrs(
            'models-orch-ai-credits',
            'AI Credit Overages',
            'When enabled, Antigravity can spend your Account AI Credits to keep running after a shared quota pool reaches 0%.',
            settings.useAiCredits
                ? 'Current state: Enabled · Check balance in the Profile tab.'
                : 'Current state: Disabled · Calls pause until quota resets.',
        )}><dt>${'AI Credit Overages'}</dt><dd>${settings.useAiCredits ? 'Enabled' : 'Disabled'}</dd></div>`
        : '';
    const orchRoleTip = richTipAttrs(
        'models-orch-role-orchestrator',
        'Orchestrator Model (Planner)',
        'High-level planner model that decomposes tasks, decides strategy, and coordinates tool/subagent steps.',
        'Consumes its own quota pool and is metered per actual model reported on each call.',
    );
    const execRoleTip = richTipAttrs(
        'models-orch-role-executor',
        'Executor Model (Worker)',
        'Worker model delegated by the Orchestrator to perform routine edits, searches, and concrete execution steps.',
        'Can use a different quota pool from the Orchestrator (cross-pool routing).',
    );

    return `
        <section class="card orch-settings-card" data-orchestrator-mode="${settings.mode}">
            <div class="orch-settings-header">
                <h2>${ORCH_ICON_SVG} <span>${'Orchestrator Settings'}</span></h2>
                ${sourceBadge}
                ${modeBadge}
            </div>
            <div class="orch-role-list">
                <div class="orch-role-row" data-orch-role="orchestrator">
                    <div class="orch-role-meta">
                        <span class="orch-role-title"${orchRoleTip}>${'Orchestrator Model'}</span>
                        ${roleStatus('orchestrator', settings.isCustomOrchestrator)}
                    </div>
                    <div class="orch-role-value">
                        <strong>${esc(orchLabel || '—')}</strong>
                        ${shortId('orchestrator', settings.effectiveOrchestratorModel)}
                        ${poolChipHtml(settings.effectiveOrchestratorModel, 'models-orch-planner')}
                    </div>
                    ${buildRoleEffectiveRatesHtml(settings.effectiveOrchestratorModel, 'orchestrator', options?.customPricing, options?.orchestratorPricingMode)}
                </div>
                <div class="orch-role-row" data-orch-role="executor">
                    <div class="orch-role-meta">
                        <span class="orch-role-title"${execRoleTip}>${'Executor Model'}</span>
                        ${roleStatus('executor', settings.isCustomExecutor)}
                    </div>
                    <div class="orch-role-value">
                        <strong>${esc(execLabel || '—')}</strong>
                        ${shortId('executor', settings.effectiveExecutorModel)}
                        ${poolChipHtml(settings.effectiveExecutorModel, 'models-orch-worker')}
                    </div>
                    ${buildRoleEffectiveRatesHtml(settings.effectiveExecutorModel, 'executor', options?.customPricing, options?.orchestratorPricingMode)}
                </div>
            </div>
            ${(orchFamilies.length > 0 || execFamilies.length > 0 || creditsMeta) ? `
            <dl class="orch-families-grid">
                ${orchFamilies.length > 0 ? `<div class="orch-family-row"><dt>${'Orchestrator families'}</dt><dd>${esc(orchFamilies.join(' · '))}</dd></div>` : ''}
                ${execFamilies.length > 0 ? `<div class="orch-family-row"><dt>${'Executor families'}</dt><dd>${esc(execFamilies.join(' · '))}</dd></div>` : ''}
                ${creditsMeta}
            </dl>` : ''}
            <p class="orch-settings-note">${'Orchestrator and Executor calls each draw from their own model&#39;s quota pool (Gemini vs Claude / GPT) and are metered under the actual model reported per call.'}</p>
        </section>`;
}

function buildSpecPriceRowHtml(
    spec: ModelSpec,
    cardKey: string,
    options?: Pick<ModelsTabOptions, 'customPricing' | 'orchestratorPricingMode'>,
): string {
    const custom = options?.customPricing || {};
    const mode = options?.orchestratorPricingMode;
    const detail = spec.isImageGeneration
        ? { pricing: null, provenance: 'unpriced' as const }
        : (() => {
            const byPlaceholder = resolvePricingDetail(spec.placeholderId, custom, { orchestratorPricingMode: mode });
            return byPlaceholder.pricing
                ? byPlaceholder
                : resolvePricingDetail(spec.modelId, custom, { orchestratorPricingMode: mode });
        })();
    const pricing = detail.pricing;
    const labelTip = richTipAttrs(
        `models-spec-pricelabel-${cardKey}`,
        'API Reference Price',
        'Public per-1M token list rates used only to estimate equivalent API value — not your actual subscription billing.',
        'Unit: USD per 1M tokens (In = fresh input, Out = output, Cache = cache read).',
    );
    if (!pricing) {
        const unpricedTip = buildPricingProvenanceTipAttrs(`models-spec-unpriced-${cardKey}`, 'unpriced');
        return `<div class="spec-price-row is-unpriced" data-price-state="unpriced">
            <span class="spec-price-label"${labelTip}>${'API reference'}</span>
            <span class="spec-price-badge is-unpriced"${unpricedTip}>${'Unpriced'}</span>
        </div>`;
    }
    const items: string[] = [
        `${'In'} ${esc(formatUsdPerMillion(pricing.input))}`,
        `${'Out'} ${esc(formatUsdPerMillion(pricing.output))}`,
    ];
    if (pricing.cacheRead > 0) {
        items.push(`${'Cache'} ${esc(formatUsdPerMillion(pricing.cacheRead))}`);
    }
    const isMapped = detail.provenance === 'mapped_base';
    const badgeHtml = isMapped
        ? ` <span class="spec-price-badge is-mapped" data-pricing-provenance="mapped_base"${buildPricingProvenanceTipAttrs(`models-spec-prov-${cardKey}`, 'mapped_base', detail.mappedBaseLabel)}>${'Est. via Base Model'}</span>`
        : detail.provenance === 'custom'
            ? ` <span class="spec-price-badge is-custom" data-pricing-provenance="custom"${buildPricingProvenanceTipAttrs(`models-spec-prov-${cardKey}`, 'custom')}>${'Custom'}</span>`
            : '';
    return `<div class="spec-price-row${isMapped ? ' is-mapped' : ''}" data-price-state="${isMapped ? 'mapped' : 'priced'}">
        <span class="spec-price-label"${labelTip}>${'API reference'}</span>
        <span class="spec-price-values">${items.join(' · ')}${badgeHtml}</span>
    </div>`;
}

export function isZeroDayUnknownModel(
    placeholderId: string,
    explicitZeroDayIds?: readonly string[] | ReadonlySet<string>,
): boolean {
    const clean = (placeholderId || '').trim();
    if (!clean || clean === 'MODEL_UNSPECIFIED' || isImageGenerationModel(clean)) {
        return false;
    }
    if (explicitZeroDayIds) {
        if (explicitZeroDayIds instanceof Set) {
            if (explicitZeroDayIds.has(clean)) { return true; }
        } else if (Array.isArray(explicitZeroDayIds) && explicitZeroDayIds.includes(clean)) {
            return true;
        }
    }
    if (getCatalogModelSpec(clean)) {
        return false;
    }
    return !Object.prototype.hasOwnProperty.call(DEFAULT_CONTEXT_LIMITS, clean);
}

export function buildModelInfoGrid(
    specs: ModelSpec[],
    kind: 'chat' | 'image' = 'chat',
    options?: Pick<ModelsTabOptions, 'customPricing' | 'orchestratorPricingMode' | 'zeroDayModelIds'>,
): string {
    const language = getLanguage();
    const cards = specs.map((s, idx) => {
        const name = localizePickerEffortLabel(s.placeholderId, s.displayName, language);
        const cardKey = `${kind}-${idx}-${slugKey(s.placeholderId || s.modelId)}`;
        const shortId = s.placeholderId.replace(/^MODEL_PLACEHOLDER_/, '');
        const isZeroDay = kind === 'chat' && isZeroDayUnknownModel(s.placeholderId, options?.zeroDayModelIds);
        const zeroDayBadgeHtml = isZeroDay
            ? `<span class="spec-zeroday-badge" data-zero-day-model="true"${richTipAttrs(
                `models-spec-zeroday-${cardKey}`,
                'Zero-Day Adaptive Model',
                'Unseen model ID adapted dynamically from live host metadata.',
            )}>${'Adaptive · Zero-Day'}</span>`
            : '';
        const extraId = s.placeholderId && s.placeholderId !== s.modelId
            ? `<code class="spec-short-id"${richTipAttrs(
                `models-spec-shortid-${cardKey}`,
                'Internal Model ID',
                `Full placeholder identifier: ${s.placeholderId}`,
                'Matches the internal model ID used in routing and diagnostics.',
            )}>${esc(shortId)}</code>` : '';
        const compactionTip = richTipAttrs(
            `models-spec-compaction-${cardKey}`,
            'Effective Budget (Compaction Limit)',
            'Token threshold where Antigravity automatically summarizes older turns so context stays fast and within budget.',
            'Usually lower than Native Ceiling; Overview usage % uses this budget as its denominator.',
        );
        const checkpointTip = richTipAttrs(
            `models-spec-checkpoint-${cardKey}`,
            'Checkpoint Threshold',
            'Token size threshold that triggers Antigravity to write an internal checkpoint snapshot for recovery and summarization.',
            'Separate platform setting from Effective Budget — does not hard-cap your prompt directly.',
        );
        const nativeTip = richTipAttrs(
            `models-spec-native-${cardKey}`,
            'Native Ceiling (Model Context)',
            'Physical maximum context window reported for the underlying model before any platform compaction rule.',
            'Antigravity normally auto-compacts earlier at the Effective Budget rather than filling to this ceiling.',
        );
        const maxOutTip = richTipAttrs(
            `models-spec-maxout-${cardKey}`,
            'Max Output',
            'Maximum tokens the model can generate in a single response turn.',
            'Includes internal thinking tokens when extended reasoning is active.',
        );
        const modelIdTip = richTipAttrs(
            `models-spec-modelid-${cardKey}`,
            'Catalog Model ID',
            `Full backend model identifier: ${s.modelId}`,
            'Matches the model key reported in Model Calls and Usage & Cost pricing tables.',
        );
        return `
            <details class="spec-card" id="spec-${cardKey}" data-state-key="model-spec-${kind}-${esc(s.placeholderId || s.modelId)}" data-model-id="${esc(s.placeholderId)}"${isZeroDay ? ' data-zero-day="true"' : ''}>
                <summary class="spec-header"><h3 class="spec-name">${esc(name)}</h3></summary>
                <div class="spec-body">
                    ${zeroDayBadgeHtml}
                    <p class="spec-provider"${providerRichTipAttrs(`models-spec-provider-${cardKey}`, s.apiProvider, Boolean(s.isImageGeneration))}>${providerLabelHtml(s.apiProvider)}</p>
                    <dl class="spec-metrics">
                        <div class="spec-metric spec-limit" data-metric="compression-limit"${compactionTip}>
                            <dt>${'Effective Budget (Compaction Limit)'}</dt>
                            <dd>${s.isImageGeneration ? 'Not applicable' : formatTokensHtml(s.cpLimit)}</dd>
                        </div>
                        <div class="spec-metric" data-metric="checkpoint-threshold"${checkpointTip}>
                            <dt>${'Checkpoint Threshold'}</dt>
                            <dd>${s.isImageGeneration ? 'Not applicable' : formatTokensHtml(s.cpThreshold)}</dd>
                        </div>
                        <div class="spec-metric" data-metric="native-context"${nativeTip}>
                            <dt>${'Native Ceiling (Model Context)'}</dt>
                            <dd>${formatTokensHtml(s.maxTokens)}</dd>
                        </div>
                        <div class="spec-metric" data-metric="max-output"${maxOutTip}>
                            <dt>${'Max Output'}</dt>
                            <dd>${formatTokensHtml(s.maxOutputTokens)}</dd>
                        </div>
                        <div class="spec-metric spec-thinking"${thinkingRichTipAttrs(`models-spec-thinking-${cardKey}`, s)}>
                            <dt>${'Thinking'}</dt>
                            <dd>${thinkingDescriptionHtml(s)}</dd>
                        </div>
                    </dl>
                    ${buildSpecPriceRowHtml(s, cardKey, options)}
                    ${orchestrationDescription(s, cardKey)}
                    <div class="spec-identity">
                        <code class="spec-model-id"${modelIdTip}>${esc(s.modelId)}</code>${extraId}
                    </div>
                </div>
            </details>`;
    }).join('');

    const icon = kind === 'image' ? IMAGE_SPEC_ICON_SVG : SPEC_ICON_SVG;
    const sectionClass = kind === 'image'
        ? 'card model-info-section model-info-image-section'
        : 'card model-info-section';

    return `
        <section class="${sectionClass}" data-model-kind="${kind}">
            <details id="model-specs-${kind}" class="spec-catalog">
                <summary class="spec-catalog-summary"><h2>${icon} <span>${kind === 'image' ? 'Image generation models' : 'Model Info'}</span> <span class="spec-count">${specs.length}</span></h2></summary>
                <p class="spec-description">${kind === 'image'
                ? 'Available image models. Catalog limits may differ from public API limits.'
                : 'Choose a model to inspect its limits and reference pricing. Catalog limits may differ from public API limits.'}</p>
                <div class="spec-grid">
                    ${cards}
                </div>
            </details>
        </section>`;
}

function formatRunwayPoolName(poolKey: string): string {
    const key = poolKey.trim().toLowerCase();
    if (key === 'gemini') { return 'Gemini'; }
    if (key === 'premium') { return 'Claude / GPT'; }
    return poolKey;
}

function buildRunwayItemTipAttrs(poolKey: string, estimate: QuotaRunwayEstimate): string {
    const poolName = formatRunwayPoolName(poolKey);
    const rateStr = typeof estimate.burnRatePctPerHour === 'number' && Number.isFinite(estimate.burnRatePctPerHour) && estimate.burnRatePctPerHour > 0
        ? `${estimate.burnRatePctPerHour.toFixed(1)}%/h`
        : '';
    const en = estimate.status === 'safe_until_reset'
        ? 'Likely to last until reset at this rate.'
        : estimate.status === 'at_risk'
            ? 'May run out before reset.'
            : estimate.status === 'exhausted'
                ? 'No quota left. Extra calls may use AI credits if enabled.'
                : estimate.recoveredRecently
                    ? 'Just reset. Waiting for new usage.'
                    : 'Too little usage to forecast.';
    return richTipAttrs(
        `models-runway-${slugKey(poolKey)}`, poolName, en,
        `45-minute window ${rateStr}`,
    );
}

function buildModelsRunwayStrip(runways?: Record<string, QuotaRunwayEstimate>): string {
    if (!runways) { return ''; }
    const items: string[] = [];
    for (const [poolKey, estimate] of Object.entries(runways)) {
        const badgeHtml = formatRunwayBadgeHtml(estimate);
        if (!badgeHtml) { continue; }
        items.push(`<div class="models-runway-item" data-runway-pool="${esc(poolKey)}"${buildRunwayItemTipAttrs(poolKey, estimate)}>
            <span class="models-runway-pool">${esc(formatRunwayPoolName(poolKey))}</span>
            ${badgeHtml}
        </div>`);
    }
    if (items.length === 0) { return ''; }
    const headingTip = richTipAttrs(
        'models-runway-heading',
        'Quota forecast',
        'Compares the last 45 minutes of usage with time to reset.',
    );
    return `<section class="card models-runway-card" aria-label="${esc('Quota forecast')}">
        <div class="models-runway-head">
            <h3${headingTip}>${ICON.clock} <span>${'Quota forecast'}</span></h3>
        </div>
        <div class="models-runway-grid acm-runway-grid">${items.join('')}</div>
    </section>`;
}

function buildWeeklyQuotaPaceCard(
    weeklyRunways: ModelsTabOptions['weeklyRunways'],
    quotaSummary?: UserQuotaSummary | null,
): string {
    const list: WeeklyQuotaRunwayEstimate[] = Array.isArray(weeklyRunways)
        ? [...weeklyRunways]
        : (weeklyRunways ? Object.values(weeklyRunways) : []);
    const hasWeeklySummary = Boolean(quotaSummary?.groups?.some(g => g.weekly));
    if (list.length === 0 && weeklyRunways === undefined && !hasWeeklySummary) {
        return '';
    }

    const itemsHtml = list.length > 0
        ? list.map((est, idx) => {
            const poolName = formatRunwayPoolName(est.pool);
            const cov = est.coverage;
            const covStr = `${cov.activeHours.toFixed(1)}h / ${cov.minActiveHours}h · ${cov.activeDays}/${cov.minActiveDays}d · ${'Span'} ${cov.observedSpanHours}/${cov.minSpanHours}h`;
            const isInsufficient = est.status === 'insufficient_history' || est.status === 'insufficient_data' || (!cov.meetsThreshold && est.status !== 'exhausted');
            const statusTone = isInsufficient
                ? 'is-insufficient'
                : est.status === 'safe_until_reset'
                    ? 'is-safe'
                    : est.status === 'at_risk'
                        ? 'is-risk'
                        : est.status === 'exhausted' ? 'is-exhausted' : 'is-insufficient';
            const detailHtml = isInsufficient
                ? `<span class="weekly-pace-badge is-insufficient" data-weekly-status="insufficient_history">${tHtml('quota.insufficientHistory')}</span><span class="weekly-pace-meta">${tHtml('quota.activeHoursSample')}: ${esc(covStr)}</span>`
                : `<span class="weekly-pace-badge ${statusTone}" data-weekly-status="${esc(est.status)}">${est.status === 'safe_until_reset'
                    ? 'Likely to last until reset'
                    : est.status === 'at_risk'
                        ? 'At Risk Before Reset'
                        : est.status === 'exhausted' ? 'Exhausted'
                            : est.status === 'reset_time_unknown' ? 'Reset time unavailable'
                                : tHtml('quota.customModelIsolated')}</span>`
                + `<span class="weekly-pace-meta">${tHtml('quota.burnRate')}: ${est.burnRatePctPerActiveHour !== null ? `${est.burnRatePctPerActiveHour.toFixed(1)}%/h` : '—'} · ${est.projectedDailyBurnPct !== null ? `${est.projectedDailyBurnPct.toFixed(1)}%/d` : '—'} · ${esc(covStr)}</span>`;
            const tip = richTipAttrs(
                `models-weekly-pace-${idx}-${slugKey(est.pool)}`,
                `${poolName} · Weekly Pace`,
                isInsufficient ? `Insufficient active-hours history (${covStr}).` : `Based on active hours (${covStr}, offline gaps excluded).`,
            );
            return `<div class="models-runway-item weekly-pace-item" data-weekly-pool="${esc(est.pool)}" data-weekly-meets-threshold="${cov.meetsThreshold ? 'true' : 'false'}"${tip}><span class="models-runway-pool">${esc(poolName)} (${esc(est.window)})</span><div class="weekly-pace-body">${detailHtml}</div></div>`;
        }).join('')
        : `<div class="models-runway-item weekly-pace-item" data-weekly-meets-threshold="false" data-weekly-status="insufficient_history"><span class="weekly-pace-badge is-insufficient">${tHtml('quota.insufficientHistory')}</span><span class="weekly-pace-meta">${'Minimum activity'} ${DEFAULT_MIN_WEEKLY_ACTIVE_HOURS}h / ${DEFAULT_MIN_WEEKLY_ACTIVE_DAYS}d · ${'Minimum span'} ${DEFAULT_MIN_WEEKLY_SPAN_HOURS}h</span></div>`;

    const headTip = richTipAttrs(
        'models-weekly-pace-heading',
        'Weekly Active-Hours Quota Pace Forecast',
        'Based on recorded active hours, excluding offline time.',
    );

    return `<section class="card models-weekly-pace-card" id="modelsWeeklyPaceCard" data-weekly-forecast="true" aria-label="${esc('Weekly Active-Hours Forecast')}">
        <div class="models-runway-head">
            <h3${headTip}>${ICON.clock} <span>${'Weekly usage forecast'}</span></h3>
        </div>
        <div class="models-runway-grid acm-runway-grid">${itemsHtml}</div>
    </section>`;
}

function formatProviderCompactTokens(n: number): string {
    if (!Number.isFinite(n) || n <= 0) { return '0'; }
    if (n >= 1_000_000) { return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`; }
    if (n >= 1_000) { return `${Math.round(n / 1_000)}K`; }
    return String(Math.round(n));
}

function buildExternalProvidersQuotaHtml(
    externalProviders: MultiProviderSnapshot | null | undefined,
    options: ModelsTabOptions,
): string {
    if (!externalProviders) { return ''; }
    const items: ProviderAggregateSnapshot[] = [externalProviders.claudeCode, externalProviders.codex]
        .filter(p => p.enabled && (p.available || p.activeSession || p.quota || p.todayTotals.calls > 0));
    if (items.length === 0) { return ''; }

    const nowMs = options.nowMs ?? Date.now();
    const isUsed = options.quotaDirectionMode === 'used';
    const currency = options.displayCurrency ?? { code: 'USD' as const };

    const renderWinCell = (win: ProviderQuotaWindow | null | undefined): string => {
        if (!win || win.remainingPercent === null) {
            return `<span class="dim">N/A</span>`;
        }
        const pct = Math.round(isUsed ? 100 - win.remainingPercent : win.remainingPercent);
        const reset = win.resetAtMs && win.resetAtMs > nowMs
            ? ` <span class="dim">· ${esc(formatResetCountdownFromMs(win.resetAtMs - nowMs))}</span>`
            : '';
        const visual = resolveQuotaUsedBarVisual(win.remainingPercent, win.windowMinutes > 400 ? '7d' : '5h');
        return `<div><strong>${pct}%</strong>${reset}<div style="height:4px;background:var(--ed-track,#e5e7eb);border-radius:2px;margin-top:4px;overflow:hidden;"><div style="height:100%;width:${Math.max(2, Math.min(100, pct))}%;background:${esc(visual.barColor || 'var(--ed-short)')};"></div></div></div>`;
    };

    const rowsHtml = items.map((p) => {
        const title = p.provider === 'claude-code' ? 'Claude Code' : 'Codex (ChatGPT)';
        const plan = p.quota?.planType ? ` <span class="badge">${esc(p.quota.planType)}</span>` : '';
        const ctx = p.activeSession;
        const ctxHtml = ctx
            ? `<div><strong>${esc(formatProviderCompactTokens(ctx.usedTokens))} / ${esc(formatProviderCompactTokens(ctx.limitTokens))}</strong> <span class="dim">(${ctx.usagePercent.toFixed(1)}%)</span><div style="font-size:11px;" class="dim">${esc(ctx.modelDisplay)}</div></div>`
            : `<span class="dim">${'No active session'}</span>`;
        const todayCost = p.todayTotals.estimatedCostUsd > 0
            ? esc(formatCurrencyAmount(p.todayTotals.estimatedCostUsd, currency, { mode: 'standard' }))
            : '—';
        return `<tr>
            <td><strong>${esc(title)}</strong>${plan}<div style="font-size:11px;" class="dim">${formatNumber(p.todayTotals.calls)} ${'calls today'} · ${todayCost}</div></td>
            <td>${renderWinCell(p.quota?.fiveHour)}</td>
            <td>${renderWinCell(p.quota?.weekly)}</td>
            <td>${ctxHtml}</td>
        </tr>`;
    }).join('');

    const sectionHeadingHtml = options.providerFilter === 'claude-code'
        ? esc('Claude Code')
        : (options.providerFilter === 'codex'
            ? esc('Codex (ChatGPT)')
            : 'External Providers (Claude Code &amp; Codex)');
    return `<section id="external-provider-quotas" class="card" style="margin-bottom:14px;">
        <div class="card-header"><h3>${sectionHeadingHtml}</h3></div>
        <div class="table-wrap"><table>
            <thead><tr>
                <th>${'Provider'}</th>
                <th>5h ${isUsed ? 'Used' : 'Left'}</th>
                <th>7d ${isUsed ? 'Used' : 'Left'}</th>
                <th>${'Context Window'}</th>
            </tr></thead>
            <tbody>${rowsHtml}</tbody>
        </table></div>
    </section>`;
}

export function buildProviderQuickSetupBannerHtml(options: {
    externalProviders?: MultiProviderSnapshot | null;
    externalProvidersLoading?: boolean;
    claudeBridgeStatus?: ClaudeBridgeInstallStatus | null;
    surface?: 'ide' | 'app-sidecar';
}): string {
    if (options.externalProvidersLoading && !options.externalProviders) { return ''; }
    const ext = options.externalProviders;
    const bridge = options.claudeBridgeStatus;
    if (!ext && !bridge) { return ''; }
    const claudeEnabled = ext?.claudeCode?.enabled !== false;
    const bridgeConnected = bridge?.state === 'connected';
    const hasLiveClaudeQuota = Boolean(ext?.claudeCode?.quota?.fiveHour || ext?.claudeCode?.quota?.weekly);
    if (!claudeEnabled || bridgeConnected || hasLiveClaudeQuota) { return ''; }

    const isConflict = bridge?.state === 'custom_existing';
    const isIde = options.surface !== 'app-sidecar';
    return `<section class="card app-onboarding-banner" id="providerQuickSetupBanner" style="margin-bottom:12px;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
            <div>
                <strong>${'Connect Claude Code &amp; Codex Telemetry'}</strong>
                <p class="app-onboarding-body" style="margin-top:4px;">${'Codex (~/.codex) 5h/7d limits are auto-detected. Connect the lightweight statusLine bridge in ~/.claude/settings.json to unlock live 5h/7d quotas for Claude Code.'}</p>
            </div>
            <div class="app-onboarding-actions">
                <button type="button" class="action-btn stg-btn-primary" data-action="setupClaudeBridge" data-feedback-id="providerBannerFeedback">
                    ${ICON.bolt} <span>${isConflict ? 'Replace statusLine with Bridge' : 'Connect Claude 5h/7d Bridge'}</span>
                </button>
                ${isIde ? `<button type="button" class="action-btn" data-action="openProviderWizard">${ICON.settings} <span>${'Setup Wizard…'}</span></button>` : ''}
                <button type="button" class="action-btn" data-action="openProviderSettings">${'Provider Settings'}</button>
                <span id="providerBannerFeedback" class="threshold-feedback" role="status"></span>
            </div>
        </div>
    </section>`;
}

export function buildModelsTabContent(
    userInfo: UserStatusInfo | null,
    configs: ModelConfig[],
    options: ModelsTabOptions = {},
): string {
    const parts: string[] = [];
    const sortedConfigs = userInfo ? sortModels(configs, userInfo.modelSortOrder) : configs;

    // 0. External Providers (Claude Code & Codex)
    const quickSetupHtml = buildProviderQuickSetupBannerHtml({
        externalProviders: options.externalProviders,
        externalProvidersLoading: options.externalProvidersLoading,
        claudeBridgeStatus: options.claudeBridgeStatus,
        surface: options.surface,
    });
    if (quickSetupHtml) {
        parts.push(quickSetupHtml);
    }
    const externalQuotaHtml = buildExternalProvidersQuotaHtml(options.externalProviders, options);
    if (externalQuotaHtml) {
        parts.push(externalQuotaHtml);
    } else if (options.externalProvidersLoading && !options.externalProviders) {
        parts.push(`<section class="card acm-skel-grid">${skeletonCard(3, 'Loading Codex quotas…')}${skeletonCard(3, 'Loading Claude Code quotas…')}</section>`);
    }

    if (options.providerFilter === 'claude-code' || options.providerFilter === 'codex') {
        if (parts.length === 0) {
            const label = options.providerFilter === 'claude-code' ? 'Claude Code (~/.claude)' : 'Codex (~/.codex)';
            return `
                <section class="card empty">
                    <h2>${ICON.bolt} <span>${esc(label)}</span></h2>
                    <p class="empty-desc">${'No quota or usage data recorded yet for this provider.'}</p>
                </section>`;
        }
        return parts.join('');
    }

    // 0b. Stale-Safe Cached Banner (when RPC hiccup occurred)
    const staleHtml = buildStaleBannerHtml(options.staleState);
    if (staleHtml) {
        parts.push(staleHtml);
    }

    // 2. Personal Model Quota Grid (dual-window 5h + Weekly + Runway + Weekly Active-Hours Forecast + Custom-Model Isolation)
    const quotaHtml = buildModelQuotaGrid(sortedConfigs, {
        ...options,
        account: options.account ?? userInfo?.email,
        showAgyCalibrate: true,
    });
    if (options.isCustomModelActive) {
        parts.push(buildCustomModelBannerHtml());
        const byokSummaryTip = richTipAttrs(
            'models-byok-pools-summary',
            'Custom provider',
            'BYOK (Bring Your Own Key) and custom-* models use your own API provider and do not consume Google Antigravity shared quota pools.',
            'Pools are collapsed and low-quota alerts are suppressed while this session is active.',
        );
        parts.push(`<details id="models-custom-model-pools" class="custom-model-pools-collapse" data-state-key="models-custom-model-pools">
            <summary${byokSummaryTip}><span>${'Google Quota Pools (Paused for Custom Model)'}</span></summary>
            ${quotaHtml}
        </details>`);
    } else {
        parts.push(quotaHtml, buildModelsRunwayStrip(options.quotaRunways),
            buildWeeklyQuotaPaceCard(options.weeklyRunways, options.quotaSummary));
    }

    const roles = buildOrchestratorSettingsCard(options.orchestratorSettings, {
        customPricing: options.customPricing,
        orchestratorPricingMode: options.orchestratorPricingMode,
    });
    parts.push(buildDefaultModelCard(userInfo));
    if (roles) {
        parts.push(`<details id="modelRoles" class="usage-fold"><summary>${'Orchestrator, executor &amp; rates'}</summary>${roles}</details>`);
    }

    // 3. Official Model Info Grid
    // Strictly scoped to foreground UI models displayed in sortedConfigs
    const specs: ModelSpec[] = [];
    const allSpecs = getModelSpecs();
    const specMap = new Map<string, ModelSpec>();
    for (const spec of allSpecs) {
        specMap.set(spec.placeholderId, spec);
    }

    const shown = new Set<string>();
    for (const config of sortedConfigs) {
        if (!config.model || shown.has(config.model)) { continue; }
        shown.add(config.model);
        const spec = specMap.get(config.model);
        if (spec?.isImageGeneration) { continue; }
        // A picker label establishes availability. It supplies no context or reasoning limits.
        specs.push(spec ? { ...spec, displayName: config.label } : {
            modelId: config.modelId || config.model, placeholderId: config.model,
            displayName: config.label, apiProvider: '', maxTokens: 0, maxOutputTokens: 0,
            cpLimit: 0, cpThreshold: 0, thinkingBudget: 0, supportsThinking: false,
            thinkingCapabilityReported: false,
        });
    }

    if (specs.length > 0) {
        parts.push(buildModelInfoGrid(specs, 'chat', options));
    } else {
        parts.push(`
            <section class="card empty model-info-section">
                <h2>${SPEC_ICON_SVG} <span>${'Model Info'}</span></h2>
                <p class="empty-desc">
                    ${'Model information is not available yet. Sign in to Antigravity, then refresh.'}
                </p>
            </section>`);
    }

    // Image generation has a separate authoritative catalog; accepting images
    // in a chat prompt does not identify an image-generation model.
    const imageSpecs = getAvailableImageModelSpecs();
    if (imageSpecs.length > 0) {
        parts.push(buildModelInfoGrid(imageSpecs, 'image', options));
    }

    if (parts.length === 0) {
        return `
            <section class="card empty">
                <h2>${ICON.bolt} <span>${'Models'}</span></h2>
                <p class="empty-desc">${'Waiting for model-related data from the local service...'}</p>
                <div class="acm-skel-grid" style="margin-top:10px">${skeletonCard(3, 'Loading models…')}${skeletonCard(3)}</div>
            </section>`;
    }

    return parts.join('');
}

/** Shared quotas pane, including its account slot. */
export function getModelsTabStyles(): string {
    return `
    #slot-models :is(.models-runway-card,.models-weekly-pace-card,.models-runway-item) { padding:0; border:0; background:none; }
    #slot-models .model-quota-section + .card { margin-top:var(--ed-gap); }
    #slot-models .weekly-pace-item { align-items:start; }
    #slot-models .model-quota-section { overflow-wrap:anywhere; }
    #q-check-info { display:grid; place-items:center; cursor:pointer; color:var(--ed-highlight); width:30px; height:30px; list-style:none; }
    #q-check-help[open] { max-width:60ch; }
    #slot-models .quota-calibrate-btn { white-space:normal; height:auto; }
    #model-quota-heading { font-size:clamp(19px,2vw,25px); }
    .q-note { color:var(--ed-ink-secondary); margin:0 0 16px; }
    #slot-models .model-grid { display:block; border-bottom:1px solid var(--ed-border); }
    #slot-models .model-card {
        --q-gap:clamp(12px,4vw,52px); background:none; border:0; border-radius:0;
        border-top:1px solid var(--ed-border); padding:16px 0;
    }
    #slot-models :is(.q-row,.q-expand) {
        display:grid; grid-template-columns:minmax(0,1fr) repeat(2,minmax(0,1.1fr)); align-items:center;
        gap:12px var(--q-gap); padding:18px; border-radius:12px;
    }
    summary.q-row { list-style:none; cursor:pointer; }
    .q-row::-webkit-details-marker { display:none; }
    @media(hover:hover) { summary.q-row:hover { background:var(--ed-surface-well); } }
    [open] > .q-row { background:var(--ed-soft); }
    .q-action { color:var(--ed-highlight); font-size:13px; }
    .q-action::after { content:""; display:inline-block; width:6px; height:6px; border:solid currentColor; border-width:0 1.5px 1.5px 0; transform:rotate(45deg); margin:0 8px 3px; }
    [open] > .q-row .q-action::after { transform:rotate(225deg); margin-bottom:0; }
    #slot-models .model-card-name { flex-direction:column; align-items:start; font:620 clamp(19px,2vw,23px)/1.35 var(--ed-numbers); letter-spacing:-.02em; gap:12px; }
    #slot-models .quota-dual-row,.q-single { grid-column:2/-1; min-width:0; }
    #slot-models .quota-dual-row { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:3px var(--q-gap); margin:0; }
    #slot-models .quota-dual-item { display:grid; grid-row:span 3; grid-template-rows:subgrid; row-gap:3px; }
    #slot-models .quota-dual-head { align-items:center; }
    .q-row .icon { color:var(--ed-highlight); vertical-align:middle; }
    #slot-models .quota-dual-pct { font-family:var(--ed-numbers,inherit); font-size:clamp(24px,3vw,35px); font-weight:650; line-height:1.35; font-variant-numeric:tabular-nums; letter-spacing:-.025em; }
    #slot-models .is-unknown { color:var(--ed-unknown); }
    #slot-models .quota-dual-pct .is-unknown { font-size:.68em; }
    #slot-models .quota-bar-wrap { margin:8px 0; height:clamp(8px,1vw,9px); }
    #slot-models .quota-bar-wrap.is-unknown { opacity:1; outline:1px dashed var(--ed-unknown); outline-offset:-1px; }
    #slot-models .quota-bar { border-radius:0; }
    body:not([data-a11y-pattern="true"]) #slot-models .q-pattern-off,
    body[data-a11y-pattern="false"] #slot-models .quota-bar svg { display:none; }
    @media (forced-colors:active) {
        #slot-models .quota-bar-wrap.is-unknown { outline-color:CanvasText; }
        #slot-models .quota-bar svg { display:none; }
        #slot-models .q-elapsed { background:CanvasText; border-color:Canvas; }
    }
    #slot-models summary.q-row [data-tip-body] { cursor:pointer; }
    #slot-models .model-card-meta { flex-wrap:wrap; align-items:start; gap:4px; margin:0; }
    #slot-models .model-card-reset { color:var(--ed-ink-secondary); font-size:clamp(12px,1.1vw,14px); }
    #slot-models :is(.q-warn,.quota-cap-mix-note,.is-warn) { color:var(--ed-warn-text); }
    #slot-models :is(.hanko-alert,.quota-cap-delta-badge.is-danger) { color:var(--ed-danger-text); }
    #slot-models .q-expand { background:var(--ed-surface-well); align-items:start; }
    #slot-models .quota-cap-bar-meta { display:grid; justify-items:start; justify-content:stretch; margin:0; font-size:13px; }
    #slot-models .q-expand > * { min-width:0; }
    #slot-models .quota-cap-value { font-size:15px; color:var(--ed-ink); }
    #slot-models .quota-cap-disclaimer { grid-column:1/-1; font-size:12px; color:var(--ed-ink-secondary); }
    #slot-models :is(.quota-cap-pin-btn,.model-quota-details > summary) { min-height:var(--ed-control-height); font-size:13px; white-space:normal; }
    #slot-models .model-quota-details { border:0; padding:0 1%; margin:0; }
    #slot-models .model-quota-details > summary { flex-wrap:nowrap; }
    #slot-models .quota-cycle-history-details .sr-only { white-space:normal; }
    #slot-models .model-quota-details > summary::before { flex:none; }
    #slot-models .quota-cycle-table { font-size:12px; }
    #slot-models .quota-cycle-table :is(th,td) { white-space:normal; }
    #slot-models .quota-cycle-table td:nth-child(3) { font-weight:650; }
    @media(max-width:740px) {
        #slot-models :is(.q-row,.q-expand) { grid-template-columns:repeat(2,minmax(0,1fr)); padding:4px; }
        #slot-models .q-expand { padding:12px; margin-top:12px; }
        #slot-models :is(.q-row > *,.q-expand > :first-child) { grid-column:1/-1; }
        #slot-models .model-card-name { flex-direction:row; align-items:center; justify-content:space-between; }
        #slot-models .quota-cycle-table thead { position:absolute; clip-path:inset(100%); width:1px; height:1px; overflow:hidden; }
        #slot-models .quota-cycle-table tr { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); border-bottom:1px solid var(--ed-border); }
        #slot-models .quota-cycle-table td { border:0; }
        #slot-models .quota-cycle-table td::before { content:attr(data-label); display:block; color:var(--ed-ink-secondary); font-weight:400; }
    }
    @media(max-width:440px) {
        #slot-models .q-expand { grid-template-columns:minmax(0,1fr); }
        #slot-models .quota-dual-head { gap:2px; }
        #slot-models .q-row { padding-inline:0; }
        #slot-models .quota-dual-pct { margin-left:auto; }
        #slot-models .model-quota-details li { grid-template-columns:1fr; }
    }
    #slot-models .spec-catalog-summary { min-height: var(--ed-control-height); padding-block: 0; }
    #slot-profile .profile-body-grid { gap: var(--ed-gap); }
    #slot-profile :is(.profile-identity,.profile-ai) { padding: var(--ed-pad); overflow-wrap: anywhere; }
    #slot-profile .profile-wait { display:flex; flex-wrap:wrap; gap:var(--ed-gap-sm); align-items:center; }
    #slot-profile .profile-wait > * { margin:0; }
    #slot-profile .profile-wait p { color:var(--ed-ink-muted); font-size:.8125rem; }
    `;
}
