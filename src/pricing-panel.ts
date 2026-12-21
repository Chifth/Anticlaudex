// ─── Pricing Tab Content Builder ─────────────────────────────────────────────
// Renders the "Pricing" tab: cost estimation and editable pricing table.

import { maskedOutputKeys } from './core/privacy-mask';
import { getCopyRegister, getLanguage, escapeHtml } from './i18n';
import type { GMSummary } from './gm-tracker';
import { buildSummaryFromConversations } from './gm/summary';
import { toLocalDateKey } from './daily-archival';
import {
    PricingStore,
    PRICING_LAST_UPDATED,
    calculateCosts,
    resolvePricingDetail,
    calculateLedgerModelCosts,
    selectPricingModel,
    samePricingModel,
    getUpcomingRateChanges,
    getOrchestratorPricingMode,
    formatUsdCost,
    formatUsdPerMillion,
    formatUsdSavings,
    type ModelPricing,
    type ModelCostRow,
    type OrchestratorPricingMode,
    type PricingProvenance,
} from './pricing-store';
import { esc, richTipAttrs, toSafeTipKey } from './webview-helpers';
import { ICON } from './webview-icons';
import {
    formatCurrencyAmount,
    resolveAppCurrencyConfig,
    resolveCurrencyConfig,
    type CurrencyCode,
    type CurrencyInput,
} from './core/currency';
import type { MonthCostBreakdown } from './daily-store';
import {
    normalizeModelDisplayName,
    getModelBaseName,
    resolveModelId,
    getModelDisplayName,
    getModelThinkingEffortLabel,
    localizePickerEffortLabel,
    type OrchestratorSettings,
} from './models';
import { isPlatformModelId } from './core/model-catalog-sync';
import type { LedgerSettledEntry, LedgerAccountBucket } from './daily-ledger';

export type PricingCostBasis = 'with_cache' | 'uncached_list';

export const OFFICIAL_NANO_BANANA_3_PRICING_URL = 'https://ai.google.dev/gemini-api/docs/pricing#gemini-nano-banana-3';
export const OFFICIAL_GEMINI_31_FLASH_IMAGE_PRICING_URL = 'https://ai.google.dev/gemini-api/docs/pricing#gemini-3.1-flash-image';

/**
 * Resolves the official Gemini API image pricing documentation URL.
 * Defaults to Nano Banana 3 (`#gemini-nano-banana-3`) unless `imageModelIds`
 * exclusively references legacy `MODEL_PLACEHOLDER_M21` / `gemini-3.1-flash-image`.
 */
export function resolveOfficialImagePricingUrl(imageModelIds?: readonly string[]): string {
    if (Array.isArray(imageModelIds) && imageModelIds.length > 0) {
        const allLegacyM21 = imageModelIds.every(raw => {
            const clean = (raw || '').trim();
            if (!clean) { return false; }
            const resolved = resolveModelId(clean) || clean;
            return clean === 'MODEL_PLACEHOLDER_M21'
                || clean === 'gemini-3.1-flash-image'
                || resolved === 'MODEL_PLACEHOLDER_M21'
                || resolved === 'gemini-3.1-flash-image';
        });
        if (allLegacyM21) {
            return OFFICIAL_GEMINI_31_FLASH_IMAGE_PRICING_URL;
        }
    }
    return OFFICIAL_NANO_BANANA_3_PRICING_URL;
}

export interface CacheVsUncachedSummary {
    basis: PricingCostBasis;
    hasPriced: boolean;
    hasUnpriced: boolean;
    allNoEvidence: boolean;
    allUnpriced: boolean;
    costWithCacheUsd: number | null;
    costWithoutCacheUsd: number | null;
    shownCostUsd: number | null;
    savedUsd: number | null;
    netSavingsPct: number | null;
    isNetCacheWriteSurcharge: boolean;
    surchargePct: number;
    effectiveDisplay: string;
    uncachedDisplay: string;
    shownDisplay: string;
    deltaDisplay: string;
}

function uncachedCost(row: ModelCostRow): number {
    if (!row.pricing || row.costBreakdownUnavailable) { return row.totalCost; }
    const tokens = row.inputTokens + row.cacheTokens + (row.cacheWriteTokens ?? 0);
    const prompt = row.uncachedPromptCost ?? (tokens * row.pricing.input / 1_000_000);
    return prompt + row.outputCost + row.thinkingCost;
}

export function computeCacheVsUncachedSummary(
    rows: readonly ModelCostRow[],
    options: {
        currency?: CurrencyInput;
        costBasis?: PricingCostBasis;
        hasUnmeteredImageUsage?: boolean;
    } = {},
): CacheVsUncachedSummary {
    const basis: PricingCostBasis = options.costBasis ?? 'with_cache';
    const currencyCfg = resolveCurrencyConfig(options.currency ?? 'USD');
    let hasPriced = false;
    let hasUnpriced = Boolean(options.hasUnmeteredImageUsage);
    let anyEvidence = false;
    let effSum = 0;
    let listSum = 0;

    for (const r of rows) {
        const rowTokens = (r.inputTokens || 0)
            + (r.outputTokens || 0)
            + (r.cacheTokens || 0)
            + (r.thinkingTokens || 0)
            + (r.cacheWriteTokens || 0);
        if (rowTokens > 0 || (r.totalCost || 0) > 0) {
            anyEvidence = true;
        }
        if (!r.pricing) {
            if (rowTokens > 0) {
                hasUnpriced = true;
            }
            continue;
        }
        if (rowTokens <= 0 && (r.totalCost || 0) <= 0) {
            continue;
        }
        hasPriced = true;
        const rowEff = Math.max(0, Number(r.totalCost) || 0);
        effSum += rowEff;
        listSum += uncachedCost(r);
    }

    const allNoEvidence = !anyEvidence && !hasPriced && !hasUnpriced;
    const allUnpriced = !hasPriced && hasUnpriced;

    if (allNoEvidence || (!hasPriced && !hasUnpriced)) {
        return {
            basis,
            hasPriced: false,
            hasUnpriced: false,
            allNoEvidence: true,
            allUnpriced: false,
            costWithCacheUsd: null,
            costWithoutCacheUsd: null,
            shownCostUsd: null,
            savedUsd: null,
            netSavingsPct: null,
            isNetCacheWriteSurcharge: false,
            surchargePct: 0,
            effectiveDisplay: '—',
            uncachedDisplay: '—',
            shownDisplay: '—',
            deltaDisplay: '—',
        };
    }

    if (allUnpriced) {
        const unpricedLabel = 'Unpriced';
        return {
            basis,
            hasPriced: false,
            hasUnpriced: true,
            allNoEvidence: false,
            allUnpriced: true,
            costWithCacheUsd: null,
            costWithoutCacheUsd: null,
            shownCostUsd: null,
            savedUsd: null,
            netSavingsPct: null,
            isNetCacheWriteSurcharge: false,
            surchargePct: 0,
            effectiveDisplay: unpricedLabel,
            uncachedDisplay: unpricedLabel,
            shownDisplay: unpricedLabel,
            deltaDisplay: '—',
        };
    }

    const effClean = Number(effSum.toFixed(8));
    const listClean = Number(listSum.toFixed(8));
    const shownUsd = basis === 'uncached_list' ? listClean : effClean;
    const savedUsd = Number((listClean - effClean).toFixed(8));
    const isNetCacheWriteSurcharge = effClean > listClean + 1e-12 && listClean > 0;
    const netSavingsPct = listClean > 0 ? ((listClean - effClean) / listClean) * 100 : 0;
    const surchargePct = isNetCacheWriteSurcharge ? ((effClean - listClean) / listClean) * 100 : 0;

    const effectiveDisplay = `${formatCurrencyAmount(effClean, currencyCfg, { mode: 'standard' })}${hasUnpriced ? '+' : ''}`;
    const uncachedDisplay = `${formatCurrencyAmount(listClean, currencyCfg, { mode: 'standard' })}${hasUnpriced ? '+' : ''}`;
    const shownDisplay = basis === 'uncached_list' ? uncachedDisplay : effectiveDisplay;

    let deltaDisplay = '—';
    if (isNetCacheWriteSurcharge) {
        const surchargeAmt = formatCurrencyAmount(Math.abs(savedUsd), currencyCfg, {
            mode: Math.abs(savedUsd) < 0.1 ? 'call' : 'standard',
        });
        deltaDisplay = `Net cache write +${surchargePct.toFixed(1)}% (+${surchargeAmt})`;
    } else if (listClean > 0) {
        const savedAmt = formatCurrencyAmount(Math.max(0, savedUsd), currencyCfg, { mode: 'standard' });
        const pctStr = savedUsd > 1e-12 ? netSavingsPct.toFixed(1) : '0.0';
        deltaDisplay = `Cache saved ${savedAmt} (${pctStr}%)`;
    }

    return {
        basis,
        hasPriced: true,
        hasUnpriced,
        allNoEvidence: false,
        allUnpriced: false,
        costWithCacheUsd: effClean,
        costWithoutCacheUsd: listClean,
        shownCostUsd: shownUsd,
        savedUsd,
        netSavingsPct,
        isNetCacheWriteSurcharge,
        surchargePct,
        effectiveDisplay,
        uncachedDisplay,
        shownDisplay,
        deltaDisplay,
    };
}

export function buildCustomTariffModalHtml(
    modelKey: string,
    custom: Record<string, ModelPricing> = {},
    options: { mode?: OrchestratorPricingMode } = {},
): string {
    const mode = options.mode ?? getOrchestratorPricingMode();
    const detail = resolvePricingDetail(modelKey, custom, { orchestratorPricingMode: mode });
    const existing = custom[modelKey];
    const displayName = normalizeModelDisplayName(modelKey) || modelKey;
    const fields: Array<{ key: keyof ModelPricing | 'cacheWrite5m' | 'cacheWrite1h'; en: string; val: string; ph: string }> = [
        {
            key: 'input',
            en: 'Input ($ / 1M)',
            val: existing?.input !== undefined ? String(existing.input) : '',
            ph: detail.pricing ? String(detail.pricing.input) : 'Leave blank for unpriced',
        },
        {
            key: 'cacheRead',
            en: 'Cache Read ($ / 1M)',
            val: existing?.cacheRead !== undefined ? String(existing.cacheRead) : '',
            ph: detail.pricing ? String(detail.pricing.cacheRead) : 'Leave blank for unpriced',
        },
        {
            key: 'cacheWrite5m',
            en: 'Cache Write 5m ($ / 1M)',
            val: (existing as (ModelPricing & { cacheWrite5m?: number }) | undefined)?.cacheWrite5m !== undefined
                ? String((existing as ModelPricing & { cacheWrite5m?: number }).cacheWrite5m)
                : (existing?.cacheWrite !== undefined ? String(existing.cacheWrite) : ''),
            ph: detail.pricing?.cacheWrite !== undefined ? String(detail.pricing.cacheWrite) : 'Leave blank for default',
        },
        {
            key: 'cacheWrite1h',
            en: 'Cache Write 1h ($ / 1M)',
            val: (existing as (ModelPricing & { cacheWrite1h?: number }) | undefined)?.cacheWrite1h !== undefined
                ? String((existing as ModelPricing & { cacheWrite1h?: number }).cacheWrite1h)
                : '',
            ph: 'Leave blank for default',
        },
        {
            key: 'output',
            en: 'Output ($ / 1M)',
            val: existing?.output !== undefined ? String(existing.output) : '',
            ph: detail.pricing ? String(detail.pricing.output) : 'Leave blank for unpriced',
        },
        {
            key: 'thinking',
            en: 'Thinking ($ / 1M)',
            val: existing?.thinking !== undefined ? String(existing.thinking) : '',
            ph: detail.pricing ? String(detail.pricing.thinking) : 'Leave blank for output rate',
        },
    ];

    const inputsHtml = fields.map(f => `<label class="prc-modal-field">
        <span class="prc-edit-field-label">${escapeHtml(f.en)}</span>
        <input type="number" step="any" min="0" class="prc-edit-input" data-tariff-model="${esc(modelKey)}" data-tariff-field="${esc(String(f.key))}" value="${esc(f.val)}" placeholder="${esc(f.ph)}" aria-label="${esc(`${displayName} ${f.en}`)}" />
    </label>`).join('');

    return `<div class="prc-tariff-modal" id="customTariffDialog" role="dialog" aria-modal="true" aria-labelledby="customTariffDialogTitle" data-tariff-target="${esc(modelKey)}">
        <h3 id="customTariffDialogTitle">${escapeHtml(`Custom 1× API Tariff — ${displayName}`)}</h3>
        <p class="cost-note">${'Blank fields preserve built-in defaults or unpriced audit status — blank is never coerced to $0.00.'}</p>
        <div class="prc-modal-grid">${inputsHtml}</div>
        <div class="prc-edit-actions">
            <button type="button" class="prc-btn" id="priceDialogCancelBtn">${'Cancel'}</button>
            <button type="button" class="prc-btn prc-btn-primary" id="priceDialogSaveBtn">${'Save Tariff'}</button>
        </div>
    </div>`;
}

export interface PricingTabOptions {
    privacyMasked?: boolean;
    /** Same clock as the host's monthly archive query. */
    now?: number;
    /** Recorded ledger day for settled usage without individual call times. */
    ledgerDateKey?: string;
    orchestratorSettings?: OrchestratorSettings | null;
    orchestratorPricingMode?: OrchestratorPricingMode;
    /** Optional 10-currency display configuration (supports all 10 currencies incl. CAD & bound FX). Default: `'USD'`. */
    currency?: CurrencyInput;
    /** Optional custom FX rate override (used when `currency` is passed as a bare CurrencyCode string). */
    customFxRate?: number | null;
    /** Currency code to which `customFxRate` is bound (mismatched rates are rejected per D5). */
    customFxCurrency?: CurrencyCode | string | null;
    /** Optional detected image-generation model IDs (defaults link to Nano Banana 3 `#gemini-nano-banana-3`; uses `#gemini-3.1-flash-image` only when exclusively M21). */
    imageModelIds?: readonly string[];
    /** Optional v2 pricing basis toggle (`'with_cache'` default vs `'uncached_list'`). */
    costBasis?: PricingCostBasis;
    /** Optional copy register (`'plain'` default vs `'technical'`). */
    copyRegister?: 'plain' | 'technical';
}

function resolvePricingTabCurrency(options?: PricingTabOptions): CurrencyInput {
    const raw = options?.currency;
    if (raw && typeof raw === 'object') {
        const merged = {
            ...raw,
            ...(raw.customRatePerUsd === undefined && options?.customFxRate !== undefined
                ? { customRatePerUsd: options.customFxRate }
                : {}),
            ...(raw.customFxCurrency === undefined && options?.customFxCurrency !== undefined
                ? { customFxCurrency: options.customFxCurrency }
                : {}),
        };
        const resolved = resolveCurrencyConfig(merged);
        return {
            code: resolved.preset.code,
            customRatePerUsd: resolved.isCustomRate ? resolved.ratePerUsd : null,
            customFxCurrency: resolved.customFxCurrency,
        };
    }
    const resolved = resolveAppCurrencyConfig({
        displayCurrency: raw ?? 'USD',
        customFxRate: options?.customFxRate,
        ...(options?.customFxCurrency !== undefined ? { customFxCurrency: options.customFxCurrency } : {}),
    });
    return {
        code: resolved.preset.code,
        customRatePerUsd: resolved.isCustomRate ? resolved.ratePerUsd : null,
        customFxCurrency: resolved.customFxCurrency,
    };
}

// ─── Public API ──────────────────────────────────────────────────────────────

// Never use a redacted label as a persistence key. A platform ID is safe when it round-trips.
function publicPricingKey(value: string): string {
    if (/^claude-(?:opus|sonnet)-5-5@default$/.test(value)) { return value; }
    if (!/[@\\]|%40|(?:^|\s)(?:[A-Za-z]:)?\/\S|:\/\//i.test(value)) { return value; }
    const id = resolveModelId(value);
    return isPlatformModelId(id) ? id : '';
}

function publicPricingLabel(value: string): string {
    return publicPricingKey(value) || 'Private model';
}

export function buildPricingTabContent(
    summary: GMSummary | null | undefined,
    store: PricingStore,
    monthBreakdown?: MonthCostBreakdown,
    ledgerSettled?: LedgerSettledEntry[],
    todayLedgerActive?: LedgerAccountBucket[],
    hasUnmeteredImageUsage = false,
    options?: PricingTabOptions,
): string {
    const mode: OrchestratorPricingMode = options?.orchestratorPricingMode
        ?? store.getOrchestratorPricingMode?.()
        ?? getOrchestratorPricingMode();
    const now = new Date(options?.now ?? Date.now());
    const technical = (options?.copyRegister ?? getCopyRegister()) === 'technical';
    const custom = store.getCustom();
    const masked = options?.privacyMasked === true;
    let pendingArchiveCost = 0;
    const hasActive = !!((todayLedgerActive && todayLedgerActive.some(b => b.totalCalls > 0)) || (summary && summary.totalCalls > 0));
    const hasSettled = !!(ledgerSettled && ledgerSettled.length > 0);
    const hasGM = hasActive || hasSettled;
    const parts: string[] = [];

    const mergedRowsMap = new Map<string, ModelCostRow>();
    let activeGrandTotal = 0;

    // Both active and modern settled ledgers retain the per-model token totals.
    // Use call timestamps when present to preserve rates across a UTC cutover.
    function addLedgerModelRows(
        modelStats: LedgerAccountBucket['modelStats'],
        recordedCalls: LedgerAccountBucket['recordedCalls'],
        ledgerDateKey?: string,
    ): number {
        let subtotal = 0;
        for (const [modelKey, ms] of Object.entries(modelStats)) {
            if (ms.calls <= 0) { continue; }
            const displayName = normalizeModelDisplayName(modelKey);
            const baseName = getModelBaseName(modelKey) || displayName;
            // Retained call timestamps keep rate changes from re-pricing old
            // usage; custom prices still apply consistently to every call.
            const { pricing, provenance, mappedBaseLabel, inputCost, outputCost, cacheCost, cacheWriteTokens, cacheWriteCost,
                uncachedPromptCost, thinkingCost, totalCost, costBreakdownUnavailable, usesHistoricalRates } =
                calculateLedgerModelCosts(modelKey, ms, { recordedCalls }, custom, ledgerDateKey, mode);
            subtotal += totalCost;

            const existing = mergedRowsMap.get(baseName);
            if (existing) {
                existing.inputCost += inputCost;
                existing.outputCost += outputCost;
                existing.cacheCost += cacheCost;
                existing.cacheWriteTokens = (existing.cacheWriteTokens ?? 0) + (cacheWriteTokens ?? 0);
                existing.cacheWriteCost = (existing.cacheWriteCost ?? 0) + (cacheWriteCost ?? 0);
                existing.uncachedPromptCost = (existing.uncachedPromptCost ?? 0) + (uncachedPromptCost ?? 0);
                existing.thinkingCost += thinkingCost;
                existing.totalCost += totalCost;
                existing.inputTokens += ms.inputTokens;
                existing.outputTokens += Math.max(0, ms.outputTokens - ms.thinkingTokens);
                existing.cacheTokens += ms.cacheReadTokens;
                existing.thinkingTokens += ms.thinkingTokens;
                existing.costBreakdownUnavailable ||= costBreakdownUnavailable;
                existing.usesHistoricalRates ||= usesHistoricalRates;
                if (!pricing) {
                    existing.pricing = null;
                    existing.provenance = 'unpriced';
                }
            } else {
                mergedRowsMap.set(baseName, {
                    name: displayName, responseModel: modelKey, cacheWriteTokens, cacheWriteCost, uncachedPromptCost,
                    inputCost, outputCost, cacheCost, thinkingCost, totalCost,
                    inputTokens: ms.inputTokens,
                    outputTokens: Math.max(0, ms.outputTokens - ms.thinkingTokens),
                    cacheTokens: ms.cacheReadTokens,
                    thinkingTokens: ms.thinkingTokens,
                    pricing: pricing || null,
                    provenance: pricing ? (provenance ?? 'official') : 'unpriced',
                    ...(mappedBaseLabel ? { mappedBaseLabel } : {}),
                    costBreakdownUnavailable,
                    usesHistoricalRates,
                });
            }
        }
        return subtotal;
    }

    const mergeSummaryRows = (srcSummary: GMSummary | null | undefined) => {
        if (!srcSummary) { return; }
        const costResult = options?.orchestratorPricingMode !== undefined
            ? calculateCosts(srcSummary, custom, mode)
            : store.calculateCosts(srcSummary);
        activeGrandTotal += costResult.grandTotal;
        for (const r of costResult.rows) {
            const baseKey = getModelBaseName(r.responseModel || r.name) || r.name;
            const prev = mergedRowsMap.get(baseKey);
            if (prev) {
                prev.inputCost += r.inputCost;
                prev.outputCost += r.outputCost;
                prev.cacheCost += r.cacheCost;
                prev.cacheWriteCost = (prev.cacheWriteCost ?? 0) + (r.cacheWriteCost ?? 0);
                prev.cacheWriteTokens = (prev.cacheWriteTokens ?? 0) + (r.cacheWriteTokens ?? 0);
                prev.uncachedPromptCost = (prev.uncachedPromptCost ?? 0) + (r.uncachedPromptCost ?? 0);
                prev.thinkingCost += r.thinkingCost;
                prev.totalCost += r.totalCost;
                prev.inputTokens += r.inputTokens;
                prev.outputTokens += r.outputTokens;
                prev.cacheTokens += r.cacheTokens;
                prev.thinkingTokens += r.thinkingTokens;
                prev.costBreakdownUnavailable ||= r.costBreakdownUnavailable;
                prev.usesHistoricalRates ||= r.usesHistoricalRates;
                if (!r.pricing) {
                    prev.pricing = null;
                    prev.provenance = 'unpriced';
                }
            } else {
                mergedRowsMap.set(baseKey, { ...r });
            }
        }
    };

    const todayDateKey = /^\d{4}-\d{2}-\d{2}$/.test(options?.ledgerDateKey ?? '')
        ? options!.ledgerDateKey!
        : toLocalDateKey(now);
    const buildExtTodaySummary = (): GMSummary | null => {
        const extTodayConvs = (summary?.conversations ?? [])
            .filter(conv => conv.cascadeId.startsWith('claude:') || conv.cascadeId.startsWith('codex:'))
            .map(conv => ({
                ...conv,
                calls: (conv.calls ?? []).filter(call => {
                    if (!call.createdAt) { return false; }
                    const ms = Date.parse(call.createdAt);
                    return Number.isFinite(ms) && toLocalDateKey(new Date(ms)) === todayDateKey;
                }),
            }))
            .filter(conv => conv.calls.length > 0);
        return extTodayConvs.length > 0
            ? buildSummaryFromConversations(extTodayConvs, summary?.fetchedAt || now.toISOString())
            : null;
    };

    if (todayLedgerActive && todayLedgerActive.length > 0) {
        for (const bucket of todayLedgerActive) {
            activeGrandTotal += addLedgerModelRows(bucket.modelStats, bucket.recordedCalls);
        }
        // DailyLedger only records Antigravity calls; merge today's external Codex & Claude Code
        // calls from `summary` so Today's Cost Panel displays all active providers together.
        mergeSummaryRows(buildExtTodaySummary());
    } else if (summary) {
        // Fallback to active summary stats when today's active ledger is empty.
        const nativeConvs = (summary.conversations ?? []).filter(
            conv => !conv.cascadeId.startsWith('claude:') && !conv.cascadeId.startsWith('codex:'),
        );
        const hasExtConvs = nativeConvs.length < (summary.conversations?.length ?? 0);
        if (hasExtConvs) {
            if (nativeConvs.length > 0) {
                mergeSummaryRows(buildSummaryFromConversations(nativeConvs, summary.fetchedAt));
            }
            mergeSummaryRows(buildExtTodaySummary());
        } else {
            mergeSummaryRows(summary);
        }
    }

    // Merge model breakdown from settled ledger
    if (ledgerSettled && ledgerSettled.length > 0) {
        for (const entry of ledgerSettled) {
            if (entry.totalCalls <= 0) { continue; }
            if (entry.modelStats && Object.keys(entry.modelStats).length) {
                pendingArchiveCost += addLedgerModelRows(entry.modelStats, entry.settledCalls ?? [], options?.ledgerDateKey);
                continue;
            }
            // Legacy archives retain only pool totals and per-model call counts.
            pendingArchiveCost += entry.totalEstimatedCost || 0;
            for (const [modelKey, calls] of Object.entries(entry.modelCalls)) {
                const ratio = calls / entry.totalCalls;
                const inputTokens = Math.round(entry.totalInputTokens * ratio);
                const outputTokens = Math.round(entry.totalOutputTokens * ratio);
                const cacheTokens = Math.round(entry.totalCacheRead * ratio);
                const totalCost = (entry.totalEstimatedCost || 0) * ratio;

                const displayName = normalizeModelDisplayName(modelKey);
                const baseName = getModelBaseName(modelKey) || displayName;
                const detail = resolvePricingDetail(modelKey, custom, { at: entry.settledAt, orchestratorPricingMode: mode });
                const pricing = detail.pricing;

                // Only a frozen pool total survives settlement; a rate at its
                // end time cannot reconstruct historical per-token cost parts.
                const inputCost = 0;
                const outputCost = 0;
                const cacheCost = 0;
                const thinkingCost = 0;

                const existing = mergedRowsMap.get(baseName);
                if (existing) {
                    existing.inputCost += inputCost;
                    existing.outputCost += outputCost;
                    existing.cacheCost += cacheCost;
                    existing.totalCost += totalCost;
                    existing.inputTokens += inputTokens;
                    existing.outputTokens += outputTokens;
                    existing.cacheTokens += cacheTokens;
                    existing.costBreakdownUnavailable = true;
                    if (!pricing) {
                        existing.pricing = null;
                        existing.provenance = 'unpriced';
                    }
                } else {
                    mergedRowsMap.set(baseName, {
                        name: displayName, responseModel: modelKey,
                        inputCost, outputCost, cacheCost, thinkingCost, totalCost,
                        inputTokens, outputTokens, cacheTokens,
                        thinkingTokens: 0, pricing: pricing || null,
                        provenance: pricing ? detail.provenance : 'unpriced',
                        ...(detail.mappedBaseLabel ? { mappedBaseLabel: detail.mappedBaseLabel } : {}),
                        costBreakdownUnavailable: true,
                    });
                }
            }
        }
    }

    const rows = [...mergedRowsMap.values()].sort((a, b) => b.totalCost - a.totalCost);

    const currency: CurrencyInput = resolvePricingTabCurrency(options);

    if (hasUnmeteredImageUsage) {
        const url = esc(resolveOfficialImagePricingUrl(options?.imageModelIds));
        parts.push(`<p class="prc-info-bar prc-info-warn image-cost-unavailable"><span>${'Estimates exclude image-generation fees because separate usage was unavailable.'} <a data-action="openExternalUrl" data-url="${url}" href="${url}" target="_blank" rel="noopener noreferrer">${'Official image pricing reference'}</a></span></p>`);
    }
    const source = [
        todayLedgerActive?.length ? 'Active ledger' : summary?.totalCalls ? 'Session summary' : '',
        hasSettled ? 'Settled cycles' : '',
    ].filter(Boolean).join(' + ');
    const ledgerDay = /^\d{4}-\d{2}-\d{2}$/.test(options?.ledgerDateKey ?? '') ? options?.ledgerDateKey : '';
    const scope = [ledgerDay, source].filter(Boolean).join(' · ');
    parts.push(`<div class="prc-scope">${'API estimates · Separate from your subscription. Calendar filters do not apply below.'} · ${esc(resolveCurrencyConfig(currency).preset.code)}</div><div class="prc-overview">`);
    if (monthBreakdown) {
        parts.push(buildMonthlyCostSummary(monthBreakdown, activeGrandTotal, rows, pendingArchiveCost, hasUnmeteredImageUsage, currency, now, scope, masked));
    }

    // Highlight the actual called model's editor even if the response uses a
    // shared family or names a different model.
    const calledModelKeys = new Set<string>();
    for (const r of rows) {
        if (r.totalCost > 0 || r.inputTokens > 0 || r.outputTokens > 0 || r.thinkingTokens > 0 || r.cacheTokens > 0 || r.cacheWriteTokens) {
            const model = selectPricingModel(r.name, r.responseModel, custom);
            calledModelKeys.add(samePricingModel(model, r.responseModel) ? r.responseModel : model);
        }
    }

    const hasCosts = hasGM && rows.length > 0;
    const displayRows = masked ? rows.map(row => ({
        ...row,
        name: publicPricingLabel(row.name),
        responseModel: publicPricingKey(row.responseModel),
    })) : rows;
    parts.push(hasCosts
        ? buildCostPanel(displayRows, activeGrandTotal + pendingArchiveCost, summary, ledgerSettled, todayLedgerActive, hasUnmeteredImageUsage, currency, options?.costBasis ?? 'with_cache', scope, technical)
        : `<p class="prc-scope">${esc(scope)} ${'No model details in the current ledger.'}</p>`);

    parts.push('</div>', buildUpcomingRateChangeBanner(now.getTime()));

    const count = Object.keys(custom).length;
    const merged = store.getMerged();
    parts.push(`<details id="usagePricing" class="card usage-fold">
        <summary>${'Adjust model prices &amp; orchestrator estimates'}
            <small>${escapeHtml(`${count} custom · ${mode === 'strict' ? 'Strict' : 'Mapped'}`)}</small>
        </summary>
        ${buildActiveOrchestratorPricingCard(options?.orchestratorSettings, custom, mode, masked)}
        ${hasCosts ? buildEditablePricingTable(calledModelKeys, merged, custom, mode, masked) : buildDefaultPricingTable(merged, custom, mode, masked)}
    </details>`);

    return parts.join('');
}

export function getPricingTabStyles(): string {
    return `
    /* Independent monthly archive and current ledger. */
    .prc-overview { display:grid; grid-template-columns:minmax(0,1fr); gap:var(--ed-gap); margin-top:var(--ed-gap); }
    .prc-overview > * { min-width:0; }
    .prc-monthly-header, .prc-monthly-header h2, .prc-monthly-grand, .prc-monthly-calendar-link, .cost-chips,
    .cost-sub-header, .cost-legend, .cost-legend-item, .cost-detail-items, .cost-detail-item, .prc-edit-actions,
    .prc-orch-head, .prc-orch-title, .prc-orch-toggle, .prc-orch-role-head, .prc-orch-role-model, .prc-orch-rates, .prc-edit-card-name {
        display:flex; align-items:center; flex-wrap:wrap; gap:6px 10px;
    }
    .prc-monthly-header, .prc-orch-head { justify-content:space-between; gap:6px; }
    .prc-monthly-header h2, .prc-overview h2.act-section-title, .prc-orch-title { margin:0; font-size:1.08rem; line-height:1.35; min-height:32px; }
    .prc-monthly-header svg, .cost-sub-header svg, .prc-info-bar svg { width:15px; height:15px; color:var(--ed-accent-text); flex:none; }
    .prc-monthly-grand, .cost-chips { gap:6px 14px; margin-block:10px; }
    .prc-scope, .prc-unit-note, .prc-monthly-grand-label, .prc-monthly-grand-breakdown, .prc-monthly-note, .prc-monthly-empty,
    .cost-legend, .cost-note, .cost-share-sub, .cost-chip, .prc-info-bar, .prc-orch-note, .prc-mapped-sub, .prc-orch-effort {
        font-size:.81rem; line-height:1.55; color:var(--ed-ink-secondary);
    }
    .prc-monthly-grand-val, .cost-chip-total {
        font-size:clamp(1.55rem,3vw,2.2rem); line-height:1.2; font-weight:700; letter-spacing:-.02em; color:var(--ed-highlight);
    }
    .prc-monthly-grand-breakdown, .cost-chip-total { flex-basis:100%; }
    .cost-chip-total small { font-size:.85rem; font-weight:600; letter-spacing:normal; color:var(--ed-warn-text); }
    .prc-monthly-grand-val.is-unavailable, .prc-cost-unavailable { color:var(--ed-unknown); }
    .prc-monthly-grand-label.is-partial, .prc-cost-partial-tag, .cost-note, .prc-info-warn, .prc-unpriced-badge { color:var(--ed-warn-text); }
    .prc-monthly-note, .cost-note, .prc-scope { margin:6px 0; }
    .prc-monthly-card, .cost-bar-row, .cost-detail-row, .prc-edit-row, .prc-orch-card { border-bottom:1px solid var(--ed-border); }
    .prc-monthly-card > summary, .cost-bar-row {
        display:grid; grid-template-columns:minmax(0,1fr) minmax(50px,1fr) fit-content(36%);
        align-items:center; gap:5px 10px; padding:10px 0; font-size:.88rem;
    }
    .prc-monthly-card > summary { grid-template-columns:10px minmax(0,1fr) minmax(48px,1fr) fit-content(36%); }
    .prc-monthly-card > summary::-webkit-details-marker { display:none; }
    .prc-monthly-card > summary::before {
        content:""; width:6px; height:6px; border-right:1.5px solid currentColor; border-bottom:1.5px solid currentColor;
        transform:rotate(-45deg); color:var(--ed-accent-text);
    }
    .prc-monthly-card[open] > summary::before { transform:rotate(45deg); }
    .prc-monthly-model-cost, .cost-bar-val, .cost-detail-total { font-weight:650; text-align:end; }
    .prc-monthly-bar-wrap, .cost-bar-track {
        display:flex; height:9px; border-radius:4px; overflow:hidden; background:var(--ed-track);
    }
    .prc-monthly-bar-fill { background:var(--ed-bar); }
    .cost-seg-input { background:var(--c1); }
    .cost-seg-output { background:var(--c4); }
    .cost-seg-cache { background:var(--c2); }
    .cost-seg-think { background:var(--c3); }
    .cost-seg-historical { background:var(--ed-unknown); }
    [data-a11y-pattern=true] :is(.cost-seg-cache,.cal-tok-seg.is-cache,.cal-tok-dot.is-cache) { background-image:repeating-linear-gradient(45deg,transparent 0 3px,var(--ed-surface) 3px 4px); }
    [data-a11y-pattern=true] :is(.cost-seg-output,.cal-tok-seg.is-output,.cal-tok-dot.is-output) { background-image:repeating-linear-gradient(90deg,transparent 0 2px,var(--ed-surface) 2px 3px); }
    [data-a11y-pattern=true] :is(.cost-seg-think,.cal-tok-seg.is-cwrite,.cal-tok-dot.is-cwrite) { background-image:repeating-linear-gradient(135deg,transparent 0 4px,var(--ed-surface) 4px 5px); }
    .cost-sub-header { margin-top:18px; color:var(--ed-ink-secondary); font-size:.84rem; font-weight:600; }
    .cost-legend { margin:8px 0; }
    .cost-legend-item, .cost-detail-item { gap:5px; }
    .cost-legend-dot { display:inline-block; width:9px; height:9px; border-radius:2px; }
    .cost-detail-row { display:grid; grid-template-columns:1fr auto; align-items:start; gap:8px; padding-block:12px; font-size:.875rem; }
    .cost-detail-total { grid-column:2; grid-row:1; max-width:10em; }
    .cost-detail-items { grid-column:1/-1; color:var(--ed-ink-secondary); }
    .cost-detail-saved, .cost-chip-saved { color:var(--ed-good-text); }
    .prc-comparison { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px; color:var(--ed-ink-secondary); font-size:.81rem; }
    .prc-comparison strong { display:block; color:var(--ed-ink); font-size:1.08rem; }
    .prc-info-bar { display:flex; align-items:flex-start; gap:8px; margin-block:12px; }
    .prc-info-bar svg { margin-top:3px; color:inherit; }
    .prc-info-bar-body ul { margin:0; padding-inline-start:16px; }
    .prc-info-bar-body li + li { margin-top:6px; }
    .image-cost-unavailable a { color:var(--ed-accent-text); text-decoration:underline; }
    .usage-fold > summary {
        cursor:pointer; color:var(--ed-accent-text); font-weight:600; padding-block:7px;
        line-height:1.45; overflow-wrap:anywhere;
    }
    .usage-fold > summary small { margin-inline-start:10px; color:var(--ed-ink-muted); font-weight:450; }
    .usage-fold > summary svg { width:1em; height:1em; margin-inline-end:6px; vertical-align:middle; }

    /* Keep labels next to real inputs, including when the price catalog reflows. */
    .prc-edit-row, .prc-edit-row-right, .prc-edit-field, .prc-orch-grid { display:grid; gap:10px; min-width:0; }
    .prc-edit-row { grid-template-columns:minmax(0,1fr); align-items:center; padding-block:14px; }
    .prc-edit-card-name, .prc-orch-role-model { font-size:.92rem; font-weight:600; }
    .prc-edit-card-name-text { min-width:0; }
    .prc-edit-row-right { grid-template-columns:repeat(4,minmax(0,1fr)); }
    .prc-edit-field { gap:4px; grid-template-rows:1fr auto; grid-template-columns:minmax(0,1fr); }
    .prc-edit-field-label { font-size:.81rem; align-self:end; color:var(--ed-ink-secondary); }
    .prc-edit-input {
        min-width:0; width:100%; min-height:34px; padding:6px; border-radius:var(--ed-radius-sm);
        border:1px solid var(--ed-control-border); background:var(--ed-surface-well); color:var(--ed-ink);
        font:inherit; font-variant-numeric:tabular-nums;
    }
    body[data-acm-theme="light"] .prc-edit-input { background:var(--ed-surface); }
    .prc-edit-input::placeholder { color:var(--ed-ink-muted); opacity:1; }
    .prc-edit-input:invalid { border-color:var(--ed-danger); }
    .prc-edit-actions { margin-block:14px; }
    .prc-btn, .prc-orch-toggle-btn, .prc-monthly-calendar-link {
        font:inherit; font-size:.84rem; min-height:32px; max-width:100%; border:1px solid var(--ed-control-border);
        color:var(--ed-ink); background:none; border-radius:var(--ed-radius-sm); padding:5px 9px; overflow-wrap:anywhere;
    }
    .prc-monthly-calendar-link { color:var(--ed-accent-text); border-color:transparent; gap:6px; }
    .prc-btn-primary { color:var(--ed-accent-ink); background:var(--ed-accent); border-color:var(--ed-accent); }
    .prc-orch-toggle-btn.is-active { background:var(--ed-soft); color:var(--ed-accent-text); border-color:var(--ed-accent); font-weight:650; }
    .prc-btn:disabled, .prc-edit-input:disabled { color:var(--ed-ink-muted); background:var(--ed-surface-well); cursor:default; }
    #pricingResetBtn, .prc-feedback[role=alert] { color:var(--ed-danger-text); }
    .prc-feedback { color:var(--ed-good-text); font-size:.88rem; }
    .prc-feedback[role=alert] { opacity:1 !important; }
    .prc-custom-badge, .prc-called-badge, .prc-mapped-badge, .prc-unpriced-badge {
        display:inline-block; padding:2px 6px; border-radius:4px; font-size:.78rem; font-weight:500;
    }
    .prc-called-badge, .prc-custom-badge { background:var(--ed-soft); color:var(--ed-accent-text); }
    .prc-mapped-badge { background:var(--ed-surface-well); color:var(--ed-ink-secondary); }
    .prc-orch-card { padding-block:12px; margin-bottom:18px; }
    .prc-orch-grid { grid-template-columns:repeat(auto-fit,minmax(min(100%,290px),1fr)); margin-block:12px; }
    .prc-orch-role { min-width:0; }
    .prc-orch-role-head, .prc-orch-rates { color:var(--ed-ink-secondary); font-size:.81rem; }
    .prc-orch-role-model { margin-block:4px; }
    .prc-orch-note { margin:10px 0 0; }
    #slot-pricing :focus-visible { outline:2px solid var(--ed-focus); outline-offset:1px; }
    #slot-pricing .cost-bar-seg:focus-visible { outline-color:var(--ed-surface); outline-offset:-2px; }
    @media (forced-colors:active) {
        :is(.prc-monthly-bar-fill,.cost-bar-seg,.cost-legend-dot,.cal-tok-seg,.cal-tok-dot) {
            forced-color-adjust:none; background-color:CanvasText!important; --ed-surface:Canvas;
        }
        :is(.cost-bar-seg,.cal-tok-seg) + * { border-inline-start:1px solid Canvas; }
    }
    @media (hover:hover) {
        .prc-monthly-card > summary:hover, .cost-bar-row:hover, .prc-edit-row:hover { background:var(--ed-surface-hover); }
        .prc-btn:enabled:hover, .prc-orch-toggle-btn:hover, .prc-monthly-calendar-link:hover { text-decoration:underline; }
    }
    @media (min-width:960px) {
        .prc-overview:has(.prc-monthly-section):has(.cost-panel) { grid-template-columns:minmax(0,1fr) minmax(0,1.12fr); }
        .prc-monthly-section + section { padding-inline-start:var(--ed-gap); border-inline-start:1px solid var(--ed-border); }
        .prc-edit-row { grid-template-columns:minmax(0,1fr) minmax(0,2fr); }
    }
    @media (max-width:959px) {
        .prc-monthly-section + section { padding-top:var(--ed-gap); border-top:1px solid var(--ed-border); }
    }
    @media (max-width:580px) {
        .prc-edit-row-right, .cost-bar-row { grid-template-columns:repeat(2,minmax(0,1fr)); }
        .prc-monthly-card > summary { grid-template-columns:10px minmax(0,1fr) minmax(0,1fr); }
        .prc-monthly-bar-wrap, .cost-bar-track { grid-column:1/-1; grid-row:2; }
        .cost-detail-row { grid-template-columns:minmax(0,1fr) minmax(0,.7fr); }
    }
    `;
}

// ─── Shared Cost Formatters ──────────────────────────────────────────────────

function fmtCost(n: number, currency: CurrencyInput = 'USD'): string {
    if (!Number.isFinite(n)) { return '—'; }
    const resolved = resolveCurrencyConfig(currency);
    if (resolved.preset.code === 'USD' && !resolved.isCustomRate) {
        const abs = Math.abs(n);
        const precision = abs > 0 && abs < 0.01 ? 'standard' : 'call';
        return formatUsdCost(n, { precision });
    }
    return formatCurrencyAmount(n, currency, { mode: 'standard' });
}

function fmtSavedMagnitude(usd: number, currency: CurrencyInput = 'USD'): string | null {
    if (!Number.isFinite(usd) || usd < 0.0001) { return null; }
    const resolved = resolveCurrencyConfig(currency);
    if (resolved.preset.code === 'USD' && !resolved.isCustomRate) {
        const signed = formatUsdSavings(usd);
        if (signed === '—') { return null; }
        return signed.replace(/^-/, '');
    }
    return formatCurrencyAmount(usd, currency, { mode: 'standard' });
}

function renderProvenanceBadge(
    provenance: PricingProvenance | undefined,
    mappedBaseLabel?: string,
    keySuffix = 'badge',
): string {
    const safeKey = toSafeTipKey(keySuffix);
    if (provenance === 'custom') {
        const tip = richTipAttrs(
            `prc-prov-custom-${safeKey}`,
            'Custom Override',
            'Uses the custom per-1M token rates you saved below, overriding all built-in API reference rates.',
            'Clear all fields in a row to restore built-in rates',
        );
        return `<span class="prc-custom-badge" data-pricing-provenance="custom" ${tip} tabindex="0">${'Custom'}</span>`;
    }
    if (provenance === 'mapped_base') {
        const baseTextEn = mappedBaseLabel
            ? `Estimated via ${mappedBaseLabel} public API reference rates (Mapped Base Pricing).`
            : 'Estimated via the mapped base model public API reference rates (Mapped Base Pricing).';
        const metaText = 'Mapped Base Pricing estimates legacy orchestrator usage via its base model; Strict Mode leaves it unpriced unless custom-overridden.';
        const tip = richTipAttrs(
            `prc-prov-mapped-${safeKey}`,
            'Est. via Base Model',
            baseTextEn,
            metaText,
        );
        return `<span class="prc-mapped-badge" data-pricing-provenance="mapped_base" ${tip} tabindex="0">${'Est. via Base Model'}</span>`;
    }
    if (provenance === 'unpriced') {
        const tip = richTipAttrs(
            `prc-prov-unpriced-${safeKey}`,
            'Price Unavailable',
            'No verified public API rate (or call timestamp for a dated rate change) applies to this model, so its usage is excluded from totals.',
            'Missing prices are never treated as $0; enter custom rates below to include',
        );
        return `<span class="prc-unpriced-badge" data-pricing-provenance="unpriced" ${tip} tabindex="0">${'Price unavailable'}</span>`;
    }
    return '';
}

/**
 * Active Orchestrator Pricing Banner & Mode Toggle card.
 * Shows currently configured Orchestrator Model + Executor Model (with thinking effort &
 * effective input/output/cache/thinking rates) and a toggle between Mapped Base Pricing (Default)
 * and Strict Mode. Exported for standalone tests and Phase B integration.
 */
export function buildActiveOrchestratorPricingCard(
    orchestratorSettings: OrchestratorSettings | null | undefined,
    customPricing: Record<string, ModelPricing> = {},
    mode: OrchestratorPricingMode = getOrchestratorPricingMode(),
    masked = false,
): string {
    const lang = getLanguage();
    const orchSvg = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="6" cy="6" r="3"/><circle cx="18" cy="6" r="3"/><circle cx="12" cy="18" r="3"/><path d="M8.5 7.5 11 15.5"/><path d="M15.5 7.5 13 15.5"/></svg>`;

    const renderRoleCard = (
        roleKey: 'orchestrator' | 'executor',
        titleEn: string,
        modelId: string,
        rawLabel: string,
    ): string => {
        const label = localizePickerEffortLabel(modelId, rawLabel || getModelDisplayName(modelId) || modelId, lang);
        const effort = getModelThinkingEffortLabel(modelId, lang);
        const detail = resolvePricingDetail(modelId, customPricing, { orchestratorPricingMode: mode });
        const badge = renderProvenanceBadge(detail.provenance, detail.mappedBaseLabel, `orch-card-${roleKey}`);
        const effortHtml = effort
            ? `<span class="prc-orch-effort" ${richTipAttrs(
                `prc-orch-effort-${roleKey}`,
                'Thinking Effort Tier',
                'Controls how much reasoning effort the model spends per turn. Published per-1M token rates are identical across effort tiers.',
                `Active tier: ${effort}`,
            )}>${esc(effort)}</span>`
            : '';
        const ratesHtml = detail.pricing
            ? `<div class="prc-orch-rates">
                <span>${'In'} ${esc(formatUsdPerMillion(detail.pricing.input))}</span>
                <span>${'Out'} ${esc(formatUsdPerMillion(detail.pricing.output))}</span>
                <span>${'Cache'} ${esc(formatUsdPerMillion(detail.pricing.cacheRead))}</span>
                <span>${'Think'} ${esc(formatUsdPerMillion(detail.pricing.thinking))}</span>
            </div>`
            : `<div class="prc-orch-rates"><span>${'No verified price (set override below)'}</span></div>`;

        return `<div class="prc-orch-role" data-orch-pricing-role="${roleKey}">
            <div class="prc-orch-role-head">
                <span>${escapeHtml(titleEn)}</span>
                ${badge}
            </div>
            <div class="prc-orch-role-model">
                <span>${esc((masked ? publicPricingLabel(label) : label) || '—')}</span>
                ${effortHtml}
            </div>
            ${ratesHtml}
        </div>`;
    };

    const rolesGrid = orchestratorSettings && (orchestratorSettings.effectiveOrchestratorModel || orchestratorSettings.effectiveExecutorModel)
        ? `<div class="prc-orch-grid">
            ${orchestratorSettings.effectiveOrchestratorModel
                ? renderRoleCard('orchestrator', 'Orchestrator Model', orchestratorSettings.effectiveOrchestratorModel, orchestratorSettings.effectiveOrchestratorLabel)
                : ''}
            ${orchestratorSettings.effectiveExecutorModel
                ? renderRoleCard('executor', 'Executor Model', orchestratorSettings.effectiveExecutorModel, orchestratorSettings.effectiveExecutorLabel)
                : ''}
        </div>`
        : '';

    const noteHtml = mode === 'mapped'
        ? 'Mapped Base Pricing (Default): Legacy server-managed Orchestrator (Neon, Carbon, Argon) and Orchestrator Worker models estimate costs via their verified Gemini 4 base family rates (honoring UTC cutovers). Custom overrides below always win.'
        : 'Strict Mode: Legacy server-managed Orchestrator (Neon, Carbon, Argon) and Orchestrator Worker models remain unpriced unless you enter a custom override below. Custom Orchestrator Mode continues billing automatically via concrete base models.';

    const mappedBtnTip = richTipAttrs(
        'prc-orch-mode-mapped',
        'Mapped Base Pricing (Default)',
        'Estimates legacy server-managed Orchestrator and Worker calls using their underlying Gemini 4 base family API rates.',
        'Honors scheduled UTC cutover dates; custom overrides always take precedence',
    );
    const strictBtnTip = richTipAttrs(
        'prc-orch-mode-strict',
        'Strict Mode',
        'Leaves legacy server-managed Orchestrator and Worker calls unpriced unless you explicitly enter custom prices below.',
        'Custom Orchestrator concrete models still price automatically',
    );

    return `<section class="prc-orch-card" id="activeOrchestratorPricingCard" data-orchestrator-pricing-mode="${mode}">
        <div class="prc-orch-head">
            <h2 class="prc-orch-title">${orchSvg}<span>${'Orchestrator Pricing'}</span></h2>
            <div class="prc-orch-toggle" role="radiogroup" aria-label="${esc('Orchestrator pricing mode')}">
                <button type="button" class="prc-orch-toggle-btn${mode === 'mapped' ? ' is-active' : ''}" id="orchPricingModeMapped" data-action="setOrchestratorPricingMode" data-mode="mapped" role="radio" aria-checked="${mode === 'mapped' ? 'true' : 'false'}" ${mappedBtnTip}>${'Mapped Base Pricing (Default)'}</button>
                <button type="button" class="prc-orch-toggle-btn${mode === 'strict' ? ' is-active' : ''}" id="orchPricingModeStrict" data-action="setOrchestratorPricingMode" data-mode="strict" role="radio" aria-checked="${mode === 'strict' ? 'true' : 'false'}" ${strictBtnTip}>${'Strict Mode'}</button>
            </div>
        </div>
        ${rolesGrid}
        <p class="prc-orch-note">${noteHtml}</p>
    </section>`;
}

function buildUpcomingRateChangeBanner(nowMs: number): string {
    const changes = getUpcomingRateChanges(nowMs, 45);
    if (changes.length === 0) { return ''; }
    // Group by effective date so Carbon + Argon (2026-12-01) and Flash 3.6/3.7/3.8 (2027-01-01) read cleanly.
    const byDate = new Map<string, typeof changes>();
    for (const change of changes) {
        const list = byDate.get(change.effectiveDate) || [];
        list.push(change);
        byDate.set(change.effectiveDate, list);
    }
    const items: string[] = [];
    for (const [date, group] of byDate.entries()) {
        const names = group.map(g => g.familyLabel).join(', ');
        const days = group[0].daysRemaining;
        const mult = group[0].multiplier;
        const sample = group[0];
        items.push(`<li><strong>${esc(names)}</strong>: ${escapeHtml(`intro rate ($${sample.currentPricing.input}/$${sample.currentPricing.output}) ends before ${date} (${days}d left → ${mult}× standard $${sample.nextPricing.input}/$${sample.nextPricing.output})`)}</li>`);
    }
    const clockSvg = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`;
    const bannerTip = richTipAttrs(
        'prc-rate-change-banner',
        'Scheduled API Rate Changes',
        'Prices are listed as Input / Output USD per 1M tokens. Calls before the effective date keep their historical intro rate.',
        'Cutover rule: automatic transition at 00:00 UTC on the effective date',
    );
    return `<div class="rate-change-banner" role="note">
        <div class="rate-change-banner-head" ${bannerTip} tabindex="0">${clockSvg}<span>${'Upcoming Scheduled Rate Changes'}</span></div>
        <ul class="rate-change-banner-list">${items.join('')}</ul>
    </div>`;
}

function fmtTok(n: number): string {
    if (n >= 1_000_000) { return (n / 1_000_000).toFixed(1) + 'M'; }
    if (n >= 1_000) { return (n / 1_000).toFixed(1) + 'k'; }
    return String(n);
}

function fmtTokPrice(tokens: number, price: number): string {
    return `${fmtTok(tokens)} tokens × $${price} per 1M`;
}

// ─── Unified Cost Panel ──────────────────────────────────────────────────────

function buildCostPanel(
    rows: import('./pricing-store').ModelCostRow[],
    grandTotal: number,
    summary: GMSummary | null | undefined,
    ledgerSettled?: LedgerSettledEntry[],
    todayLedgerActive?: LedgerAccountBucket[],
    hasUnmeteredImageUsage = false,
    currency: CurrencyInput = 'USD',
    costBasis: PricingCostBasis = 'with_cache',
    scope = '',
    technical = false,
): string {
    const priced = rows.filter(r => r.pricing);
    const unpriced = rows.filter(r => !r.pricing);
    if (priced.length === 0 && unpriced.length === 0 && grandTotal <= 0) { return ''; }

    const basisSummary = computeCacheVsUncachedSummary(rows, {
        currency,
        costBasis,
        hasUnmeteredImageUsage,
    });
    const effectiveGrandTotal = costBasis === 'uncached_list' && basisSummary.costWithoutCacheUsd !== null
        ? basisSummary.costWithoutCacheUsd
        : grandTotal;

    const topModel = priced.length > 0 ? priced[0] : null;
    const totalCalls = (todayLedgerActive?.length ? todayLedgerActive.reduce((s, e) => s + (e.totalCalls || 0), 0) : (summary?.totalCalls || 0))
        + (ledgerSettled ? ledgerSettled.reduce((s, e) => s + (e.totalCalls || 0), 0) : 0);
    const avgPerCall = totalCalls > 0 ? effectiveGrandTotal / totalCalls : 0;
    const isPartial = unpriced.length > 0 || hasUnmeteredImageUsage;
    const allUnavailable = !Number.isFinite(grandTotal) || (unpriced.length > 0 && priced.length === 0 && grandTotal <= 0) || (basisSummary.allNoEvidence && grandTotal <= 0);

    const totalCacheSavedUsd = basisSummary.savedUsd ?? 0;
    let totalThinkingCostUsd = 0;
    for (const r of priced) {
        if (!r.costBreakdownUnavailable && r.pricing) {
            totalThinkingCostUsd += r.thinkingCost;
        }
    }

    const resolvedCurrency = resolveCurrencyConfig(currency);
    let html = `<section><h2 class="act-section-title"><span>${'Current ledger'}</span></h2>
        <div class="prc-scope">${esc(scope)}</div>`;
    html += `<div class="cost-panel" data-cost-basis="${costBasis}" data-currency="${esc(resolvedCurrency.preset.code)}" data-currency-symbol="${esc(resolvedCurrency.preset.symbol)}" data-fx-rate="${esc(String(resolvedCurrency.ratePerUsd))}" data-fx-custom="${resolvedCurrency.isCustomRate ? 'true' : 'false'}">`;
    // ── Summary chips (inline, compact, frozen #acmRichTipPopover) ──
    html += '<div class="cost-chips">';
    const totalLabel = basisSummary.allNoEvidence && grandTotal <= 0
        ? '<span>—</span>'
        : allUnavailable
            ? `<span>${'Not available'}</span>`
            : `<span>${esc(fmtCost(effectiveGrandTotal, currency))}</span>${isPartial ? ` <small>${'Partial total'}</small>` : ''}`;
    const totalTip = allUnavailable
        ? richTipAttrs(
            'prc-cost-chip-total',
            'Cost Not Available',
            'None of the active models have a verified public API price or valid usage date yet, so an API reference total cannot be computed.',
            'Trigger: 0 priced models and $0 known total · Set custom prices below',
        )
        : isPartial
            ? richTipAttrs(
                'prc-cost-chip-total',
                'Partial Total (API Reference)',
                'Only includes models with verified public API rates; unpriced models or unmetered image-generation fees are excluded. This is an API reference estimate, not your subscription bill.',
                `Trigger: ${unpriced.length > 0 ? `${unpriced.length} unpriced model(s)` : ''}${unpriced.length > 0 && hasUnmeteredImageUsage ? ' + ' : ''}${hasUnmeteredImageUsage ? 'unmetered image usage' : ''}`,
            )
            : richTipAttrs(
                'prc-cost-chip-total',
                'Estimated API Reference Cost',
                `Estimated ${resolvedCurrency.preset.code} equivalent if billed at public per-1M token API list rates — not your actual Antigravity subscription charge.`,
                'Sum of active today ledger + settled quota cycles',
            );
    html += `<span class="cost-chip cost-chip-total${isPartial ? ' is-partial' : ''}" ${totalTip} tabindex="0">${totalLabel}</span>`;
    if (topModel && Number.isFinite(topModel.totalCost)) {
        const topTip = richTipAttrs(
            'prc-cost-chip-top',
            'Top Spender',
            `${topModel.name} accounts for the largest share of API reference cost in this view (${fmtCost(topModel.totalCost, currency)}).`,
            topModel.responseModel && topModel.responseModel !== topModel.name
                ? `${topModel.name} · ${topModel.responseModel}`
                : `Ranked by total reference ${resolvedCurrency.preset.code} cost`,
        );
        html += `<span class="cost-chip" ${topTip} tabindex="0"><span>${esc(topModel.name)} ${esc(fmtCost(topModel.totalCost, currency))}</span></span>`;
    }
    if (!isPartial && !allUnavailable && totalCalls > 0) {
        const avgTip = richTipAttrs(
            'prc-cost-chip-avg',
            'Average Cost per Call',
            'Average API reference cost across every recorded model call in this period.',
            `Formula: ${fmtCost(effectiveGrandTotal, currency)} ÷ ${totalCalls} ${totalCalls === 1 ? 'call' : 'calls'}`,
        );
        html += `<span class="cost-chip" ${avgTip} tabindex="0"><span>${esc(fmtCost(avgPerCall, currency))} ${'per call'}</span></span>`;
    }
    const totalSavedLabel = fmtSavedMagnitude(totalCacheSavedUsd, currency);
    if (basisSummary.isNetCacheWriteSurcharge) {
        const surchargeTip = richTipAttrs(
            'prc-cost-chip-surcharge',
            'Net Cache Write Investment',
            'Measured cache-write fees exceeded the discount from cache reads.',
            'Signed delta: shown honestly as Net cache write +X%, never negative savings',
        );
        html += `<span class="cost-chip cost-chip-surcharge" data-cache-net-write="true" ${surchargeTip} tabindex="0"><span>${esc(basisSummary.deltaDisplay)}</span></span>`;
    } else if (totalSavedLabel) {
        const savedTip = richTipAttrs(
            'prc-cost-chip-saved',
            'Prompt Cache Savings',
            'Estimated USD saved because cached prompt tokens are billed at the discounted Cache Read rate instead of the full Input rate.',
            'Uncached prompt estimate minus the cost of fresh input, reads and measured writes.',
        );
        html += `<span class="cost-chip cost-chip-saved" ${savedTip} tabindex="0"><span>${'Estimated cache difference'} ${esc(totalSavedLabel)}</span></span>`;
    }
    if (totalThinkingCostUsd > 0 && grandTotal > 0) {
        const thinkSharePct = Math.round((totalThinkingCostUsd / grandTotal) * 100);
        if (thinkSharePct > 0) {
            const thinkTip = richTipAttrs(
                'prc-cost-chip-thinking',
                'Thinking Cost Share',
                'Portion of total API reference cost spent on internal reasoning/thinking tokens.',
                `Thinking (${fmtCost(totalThinkingCostUsd, currency)}) is priced separately and excluded from Output to prevent double-counting`,
            );
            html += `<span class="cost-chip" ${thinkTip} tabindex="0"><span>${'Thinking'} ${thinkSharePct}%</span></span>`;
        }
    }
    const modelsTip = richTipAttrs(
        'prc-cost-chip-models',
        'Priced Models',
        'Number of called models that currently have a verified, mapped-base, or custom price applied.',
        unpriced.length > 0
            ? `${unpriced.length} additional model(s) unpriced`
            : 'All called models are priced',
    );
    html += `<span class="cost-chip" ${modelsTip} tabindex="0"><span>${'Models priced'} ${priced.length}/${rows.length}</span></span>`;
    if (totalCalls > 0) {
        const callsTip = richTipAttrs(
            'prc-cost-chip-calls',
            'Total Model Calls',
            'Total model invocations aggregated across today’s live ledger and settled quota-reset windows.',
        );
        html += `<span class="cost-chip" ${callsTip} tabindex="0"><span>${totalCalls} ${escapeHtml(totalCalls === 1 ? 'call' : 'calls')}</span></span>`;
    }
    html += '</div>';

    if (!allUnavailable) {
        html += `<div class="prc-comparison">
            <div data-up="effective">${'With cache'} <strong>${esc(basisSummary.effectiveDisplay)}</strong></div>
            <div data-up="raw">${'Uncached list'} <strong>${esc(basisSummary.uncachedDisplay)}</strong></div>
        </div>`;
    }

    // ── Bar chart (proportional per-model) ──
    const chartSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>`;
    const detailSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>`;
    if (priced.some(r => Number.isFinite(r.totalCost))) {
        html += `<div class="cost-bar-section">`;
        html += `<div class="cost-sub-header">${chartSvg}<span>${'By model · relative to highest cost'}</span></div>`;
        const maxCost = priced.reduce((max, r) => Math.max(max, r.totalCost || 0), 0);
        for (let ri = 0; ri < priced.length; ri++) {
            const r = priced[ri];
            const rowSlug = `${toSafeTipKey(r.name)}-${ri}`;
            const pct = maxCost > 0 && r.totalCost > 0 ? (r.totalCost / maxCost) * 100 : 0;
            const total = r.totalCost || 1;
            const inputPct = (r.inputCost / total) * pct;
            const outputPct = (r.outputCost / total) * pct;
            const cachePct = ((r.cacheCost + (r.cacheWriteCost ?? 0)) / total) * pct;
            const thinkPct = (r.thinkingCost / total) * pct;

            const barLabelTip = richTipAttrs(
                `prc-bar-label-${rowSlug}`,
                r.name,
                `Estimated API reference total: ${fmtCost(r.totalCost, currency)} (${pct.toFixed(0)}% of top model).`,
                r.responseModel && r.responseModel !== r.name ? r.responseModel : undefined,
            );
            const segHistTip = richTipAttrs(
                `prc-bar-seg-${rowSlug}-hist`,
                'Historical Total',
                'Preserved frozen cost from settled cycles where per-token cost components are no longer split.',
                `Recorded total: ${fmtCost(r.totalCost, currency)}`,
            );
            const segInTip = richTipAttrs(
                `prc-bar-seg-${rowSlug}-in`,
                'Input Cost',
                `Fresh (non-cached) prompt input tokens billed at the standard input rate: ${fmtCost(r.inputCost, currency)}.`,
                r.usesHistoricalRates
                    ? `${'Priced at each call date'} · ${fmtTok(r.inputTokens)} tokens`
                    : fmtTokPrice(r.inputTokens, r.pricing!.input),
            );
            const segOutTip = richTipAttrs(
                `prc-bar-seg-${rowSlug}-out`,
                'Output Cost (Visible)',
                `Visible response tokens excluding thinking tokens: ${fmtCost(r.outputCost, currency)}.`,
                r.usesHistoricalRates
                    ? `${'Priced at each call date'} · ${fmtTok(r.outputTokens)} tokens`
                    : fmtTokPrice(r.outputTokens, r.pricing!.output),
            );
            const segCacheTip = richTipAttrs(
                `prc-bar-seg-${rowSlug}-cache`,
                'Cache Cost',
                `Cache reads ${fmtCost(r.cacheCost, currency)} and writes ${fmtCost(r.cacheWriteCost ?? 0, currency)}.`,
                r.usesHistoricalRates
                    ? `${'Priced at each call date'} · ${fmtTok(r.cacheTokens)} tokens`
                    : fmtTokPrice(r.cacheTokens, r.pricing!.cacheRead),
            );
            const segThinkTip = richTipAttrs(
                `prc-bar-seg-${rowSlug}-think`,
                'Thinking Cost',
                `Internal reasoning tokens priced separately and excluded from Output above: ${fmtCost(r.thinkingCost, currency)}.`,
                r.usesHistoricalRates
                    ? `${'Priced at each call date'} · ${fmtTok(r.thinkingTokens)} tokens`
                    : fmtTokPrice(r.thinkingTokens, r.pricing!.thinking),
            );

            html += `<div class="cost-bar-row">
                <span class="cost-bar-label" ${barLabelTip} tabindex="0">${esc(r.name)}</span>
                <div class="cost-bar-track">
                    ${r.costBreakdownUnavailable ? `<div class="cost-bar-seg cost-seg-historical" style="width:${pct}%" ${segHistTip} tabindex="0"></div>` : `
                    ${inputPct > 0 ? `<div class="cost-bar-seg cost-seg-input" style="width:${inputPct}%" ${segInTip} tabindex="0"></div>` : ''}
                    ${outputPct > 0 ? `<div class="cost-bar-seg cost-seg-output" style="width:${outputPct}%" ${segOutTip} tabindex="0"></div>` : ''}
                    ${cachePct > 0 ? `<div class="cost-bar-seg cost-seg-cache" style="width:${cachePct}%" ${segCacheTip} tabindex="0"></div>` : ''}
                    ${thinkPct > 0 ? `<div class="cost-bar-seg cost-seg-think" style="width:${thinkPct}%" ${segThinkTip} tabindex="0"></div>` : ''}`}
                </div>
                <span class="cost-bar-val">${esc(fmtCost(r.totalCost, currency))}</span>
            </div>`;
        }

        // Legend with structured explanations (Output vs Thinking exclusion, Cache Write / 5m TTL note)
        const legInTip = richTipAttrs(
            'prc-legend-input',
            'Input',
            'Fresh prompt tokens not served from prompt cache.',
        );
        const legOutTip = richTipAttrs(
            'prc-legend-output',
            'Output',
            'Visible assistant reply tokens. Thinking tokens are already subtracted here so they are never double-counted.',
            'Formula: max(0, outputTokens − thinkingTokens)',
        );
        const legCacheTip = richTipAttrs(
            'prc-legend-cache',
            'Cache (Read + Write)',
            'Includes discounted reads and priced writes with a reported lifetime.',
        );
        const legThinkTip = richTipAttrs(
            'prc-legend-thinking',
            'Thinking',
            'Internal reasoning tokens generated before the final answer, priced at the model’s thinking rate and shown separately from Output.',
        );
        html += `<div class="cost-legend">
            <span class="cost-legend-item" ${legInTip} tabindex="0"><span class="cost-legend-dot cost-seg-input"></span><span>${'Input'}</span></span>
            <span class="cost-legend-item" ${legOutTip} tabindex="0"><span class="cost-legend-dot cost-seg-output"></span><span>${'Output'}</span></span>
            <span class="cost-legend-item" ${legCacheTip} tabindex="0"><span class="cost-legend-dot cost-seg-cache"></span><span>${'Cache'}</span></span>
            <span class="cost-legend-item" ${legThinkTip} tabindex="0"><span class="cost-legend-dot cost-seg-think"></span><span>${'Thinking'}</span></span>
        </div>`;
        html += `</div>`; // cost-bar-section
    }

    // ── Per-model cost breakdown ──
    if (priced.length > 0) {
        html += `<details class="cost-detail-section usage-fold" id="usageModelBreakdown">`;
        html += `<summary>${detailSvg}${technical ? 'Token cost breakdown' : 'How costs add up'} · ${priced.length}</summary>`;
        html += '<div class="cost-detail-rows">';
        for (let ri = 0; ri < priced.length; ri++) {
            const r = priced[ri];
            const rowSlug = `${toSafeTipKey(r.name)}-${ri}`;
            const rateMeta = (tokens: number, rate: number): string => r.usesHistoricalRates
                ? `${'Priced at each call date'} · ${fmtTok(tokens)} tokens`
                : fmtTokPrice(tokens, rate);
            const rowSavedUsd = uncachedCost(r) - r.totalCost;
            const rowSavedLabel = fmtSavedMagnitude(rowSavedUsd, currency);
            const rowThinkShare = !r.costBreakdownUnavailable && r.thinkingCost > 0 && r.totalCost > 0
                ? Math.round((r.thinkingCost / r.totalCost) * 100)
                : 0;
            const provBadge = r.provenance === 'mapped_base'
                ? ` ${renderProvenanceBadge('mapped_base', r.mappedBaseLabel, `detail-${rowSlug}`)}`
                : '';
            const nameTip = richTipAttrs(
                `prc-detail-name-${rowSlug}`,
                r.name,
                r.responseModel && r.responseModel !== r.name
                    ? `Matched backend response model: ${r.responseModel}`
                    : 'Per-category API reference cost breakdown for this model.',
                `Total: ${fmtCost(r.totalCost, currency)}`,
            );
            const detInTip = richTipAttrs(
                `prc-detail-in-${rowSlug}`,
                'Input Cost',
                'Fresh non-cached input tokens billed at standard input pricing.',
                rateMeta(r.inputTokens, r.pricing!.input),
            );
            const detOutTip = richTipAttrs(
                `prc-detail-out-${rowSlug}`,
                'Output Cost (excl. Thinking)',
                'Visible output tokens only; thinking tokens are excluded here and itemized separately.',
                rateMeta(r.outputTokens, r.pricing!.output),
            );
            const detCacheTip = richTipAttrs(
                `prc-detail-cache-${rowSlug}`,
                'Cache Cost',
                'Discounted cache reads. Measured writes appear separately.',
                rateMeta(r.cacheTokens, r.pricing!.cacheRead),
            );
            const detThinkTip = richTipAttrs(
                `prc-detail-think-${rowSlug}`,
                'Thinking Cost',
                'Reasoning/thinking tokens billed separately and excluded from Output above.',
                rateMeta(r.thinkingTokens, r.pricing!.thinking),
            );
            const detSavedTip = richTipAttrs(
                `prc-detail-saved-${rowSlug}`,
                'Saved by Prompt Cache',
                'Discount earned by serving cached prompt tokens instead of paying full input rates.',
                `${fmtTok(r.cacheTokens)} cached × ($${r.pricing!.input} − $${r.pricing!.cacheRead}) / 1M`,
            );
            html += `<div class="cost-detail-row">
                <span class="cost-detail-name" ${nameTip} tabindex="0">${esc(r.name)}${provBadge}</span>
                <div class="cost-detail-items">
                    ${r.costBreakdownUnavailable ? `<span class="cost-note">${'Historical total; token cost breakdown unavailable'}</span>` : `
                    <span class="cost-detail-item" ${detInTip} tabindex="0">
                        <span class="cost-legend-dot cost-seg-input"></span>${'Input'} ${esc(fmtCost(r.inputCost, currency))}
                    </span>
                    <span class="cost-detail-item" ${detOutTip} tabindex="0">
                        <span class="cost-legend-dot cost-seg-output"></span>${'Output'} ${esc(fmtCost(r.outputCost, currency))}
                    </span>
                    <span class="cost-detail-item" ${detCacheTip} tabindex="0">
                        <span class="cost-legend-dot cost-seg-cache"></span>${'Cache'} ${esc(fmtCost(r.cacheCost, currency))}
                    </span>
                    ${r.cacheWriteTokens ? `<span class="cost-detail-item"><span class="cost-legend-dot cost-seg-cache"></span>Cache write ${esc(fmtCost(r.cacheWriteCost ?? 0, currency))}</span>` : ''}
                    ${r.thinkingTokens > 0 ? `<span class="cost-detail-item" ${detThinkTip} tabindex="0">
                        <span class="cost-legend-dot cost-seg-think"></span>${'Thinking'} ${esc(fmtCost(r.thinkingCost, currency))}${rowThinkShare > 0 ? ` <span class="cost-share-sub">(${rowThinkShare}%)</span>` : ''}
                    </span>` : ''}
                    ${rowSavedLabel ? `<span class="cost-detail-saved" ${detSavedTip} tabindex="0">${'Est. difference'} ${esc(rowSavedLabel)}</span>` : ''}`}
                </div>
                <span class="cost-detail-total">${esc(fmtCost(r.totalCost, currency))}</span>
            </div>`;
        }
        html += '</div>';
        html += '</details>'; // cost-detail-section
    }

    // Unpriced models note
    if (unpriced.length > 0) {
        html += `<p class="cost-note">${escapeHtml(unpriced.length === 1
                ? '1 model has calls that lack verified prices or usage dates'
                : `${unpriced.length} models lack verified prices or usage dates`)}: ${unpriced.map(r => esc(r.name)).join(', ')}. ${'The total is incomplete. Set custom prices below to include this usage.'}</p>`;
    }

    html += `<div class="prc-info-bar">${PRC_INFO_SVG}<span class="prc-info-bar-body">${'Estimates use published or custom rates. The cache comparison only covers priced models.'}</span></div>`;

    html += '</div></section>';
    return html;
}

const PRC_INFO_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>`;

const FIELD_LABELS: Record<string, string> = {
    input: 'Input',
    output: 'Output',
    cacheRead: 'Cache Read',
    cacheWrite: 'Cache Write',
    thinking: 'Thinking',
};

function pricingDisplayName(model: string): string {
    const claude = model.match(/^claude-(opus|sonnet)-(\d+)-(\d+)$/);
    if (claude) { return `Claude ${claude[1][0].toUpperCase()}${claude[1].slice(1)} ${claude[2]}.${claude[3]}`; }
    return model.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

const UNVERIFIED_PRICE_KEYS = [
    'gemini-pro-orchestrator-neon', 'gemini-pro-orchestrator', 'gemini-pro-orchestrator-argon',
    'gemini-flash-worker-agy',
];

function editablePriceKeys(merged: Record<string, ModelPricing>): string[] {
    const keys = Object.keys(merged);
    const configuredIds = new Set(keys.map(resolveModelId));
    // Respect existing custom keys, including saved localized labels, instead of
    // adding a second blank or conflicting editor for the same identity.
    return [...keys, ...UNVERIFIED_PRICE_KEYS.filter(key => !configuredIds.has(resolveModelId(key)))];
}

function orchestratorPricingNote(mode: OrchestratorPricingMode = getOrchestratorPricingMode()): string {
    const leadEn = 'Custom Orchestrator Mode executes on concrete Orchestrator and Executor models (e.g. Gemini 4 Neon/Carbon/Argon, Claude Opus 5.5, Gemini 4 Hydrogen, Claude Sonnet 5.5) and bills each call automatically at its base model rate with no orchestration surcharge. ';
    const tailEn = mode === 'mapped'
        ? 'In Mapped Base Pricing mode, legacy server-managed Orchestrator (Neon/Carbon/Argon) and Orchestrator Worker models estimate via their verified Gemini 4 base family rates (enter custom values above to override, or switch to Strict Mode).'
        : 'In Strict Mode, legacy server-managed Orchestrator (Neon/Carbon/Argon) and Orchestrator Worker entries remain unpriced unless custom-overridden.';
    return `<li>${escapeHtml(leadEn + tailEn)}</li>`;
}

function cutoverGemini4PricingNote(modelName: string, url: string): string {
    return `<li>${escapeHtml(`${modelName} standard API reference (USD per 1M tokens): input $2, output including thinking $10, implicit cache reads $0.10 through 2026-11-30; $4, $20, $0.20 from 2026-12-01. Automatic changes use UTC dates; day-only archives use their saved calendar day. Explicit caching is not supported before 2027-01-12. These are not Batch/Flex rates or Antigravity subscription charges.`)} <a data-action="openExternalUrl" data-url="${url}" href="${url}" target="_blank" rel="noopener noreferrer">${'Official pricing'}</a></li>`;
}

function neonPricingNote(): string {
    return `<li>${'Gemini 4 Neon standard API reference (USD per 1M tokens), verified 2026-11-22: input $3.00, output including thinking $15.00, implicit cache reads $0.15 (95% off), flat across the full 1M context window. The same rates apply to Low, Medium, High, and Extra High (XHigh). The input and output rates are flat. The 5-minute write rate applies from 2027-01-12.'} <a data-action="openExternalUrl" data-url="https://aistudio.google.com/docs/whats-new-gemini-4-neon" href="https://aistudio.google.com/docs/whats-new-gemini-4-neon" target="_blank" rel="noopener noreferrer">${'Official pricing'}</a></li>`;
}

function hydrogenPricingNote(): string {
    return `<li>${'Gemini 4 Hydrogen standard API reference (USD per 1M tokens), verified 2026-11-13: input $1.50, output including thinking $7.50, implicit cache reads $0.075. The same rates apply to Low, Medium, High and Extra High (XHigh). No scheduled price change is published. Explicit caching is not supported before 2027-01-12. These are not Batch/Flex rates or Antigravity subscription charges.'} <a data-action="openExternalUrl" data-url="https://aistudio.google.com/docs/pricing#gemini-4-hydrogen" href="https://aistudio.google.com/docs/pricing#gemini-4-hydrogen" target="_blank" rel="noopener noreferrer">${'Official pricing'}</a></li>`;
}

function carbonPricingNote(): string {
    return cutoverGemini4PricingNote('Gemini 4 Carbon', 'https://aistudio.google.com/docs/pricing#gemini-4-carbon');
}

function argonPricingNote(): string {
    return cutoverGemini4PricingNote('Gemini 4 Argon', 'https://ai.google.dev/gemini-api/docs/pricing#gemini-4-argon');
}

interface PricingEditorRowSpec {
    name: string;
    responseModel: string;
    isCalled: boolean | null;
}

function renderPricingEditorSection(
    entries: PricingEditorRowSpec[],
    custom: Record<string, ModelPricing>,
    mode: OrchestratorPricingMode,
    isDefaultTable: boolean,
    masked: boolean,
): string {
    if (masked) {
        // Saving replaces all overrides. Never submit a redaction or silently
        // drop a saved key by resolving it to a different public identifier.
        if (Object.keys(custom).some(key => publicPricingKey(key) !== key)) {
            return '<p class="prc-scope">A saved model key is private. Turn off the shield to edit prices.</p>';
        }
        entries = entries.filter(entry => publicPricingKey(entry.responseModel) === entry.responseModel)
            .map(entry => ({ ...entry, name: publicPricingLabel(entry.name) }));
    }
    if (entries.length === 0) { return ''; }
    const fields: (keyof ModelPricing)[] = ['input', 'output', 'cacheRead', 'thinking'];
    const pfx = isDefaultTable ? 'def' : 'edit';
    const unitNoteTip = richTipAttrs(
        isDefaultTable ? 'prc-default-unit-note' : 'prc-edit-unit-note',
        'API Reference Unit',
        'All rates are in USD per 1,000,000 tokens for API reference estimates — separate from Antigravity subscription pricing.',
    );
    let html = `<h2 class="act-section-title"><span>${'Custom Pricing'}</span> <span class="prc-unit-note" ${unitNoteTip} tabindex="0">(${'USD per 1M tokens'})</span></h2><div class="prc-edit-section">
        <p class="prc-scope">${'Enter all four rates per model. Leave a row blank to use its default. Changes affect estimates only.'}</p><div class="prc-edit-list">`;

    // Keep active and overridden models visible, even when the rest of the catalog is closed.
    const primary = entries.filter(e => e.isCalled || custom[e.responseModel]);
    const ordered = primary.length ? [...primary, ...entries.filter(e => !e.isCalled && !custom[e.responseModel])] : entries;
    for (let i = 0; i < ordered.length; i++) {
        if (i && i === primary.length) {
            html += `<details class="usage-fold" id="usagePriceCatalog"><summary>${'Other models'} · ${ordered.length - i}</summary>`;
        }
        const entry = ordered[i];
        const slug = `${toSafeTipKey(entry.responseModel)}-${i}`;
        const detail = resolvePricingDetail(entry.responseModel, custom, { orchestratorPricingMode: mode });
        const pricing = detail.pricing;
        const isCustom = !!custom[entry.responseModel];
        const isMapped = detail.provenance === 'mapped_base';
        const rowStateClass = entry.isCalled === null ? '' : (entry.isCalled ? ' prc-edit-called' : ' prc-edit-uncalled');
        const provBadge = isCustom
            ? renderProvenanceBadge('custom', undefined, `${pfx}-${slug}`)
            : isMapped
                ? renderProvenanceBadge('mapped_base', detail.mappedBaseLabel, `${pfx}-${slug}`)
                : !pricing
                    ? renderProvenanceBadge('unpriced', undefined, `${pfx}-${slug}`)
                    : '';
        const mappedSub = isMapped && detail.mappedBaseLabel
            ? `<span class="prc-mapped-sub">→ ${esc(detail.mappedBaseLabel)}</span>`
            : '';
        const cardNameTip = richTipAttrs(
            `prc-${pfx}-name-${slug}`,
            entry.name,
            entry.responseModel && entry.responseModel !== entry.name
                ? `Pricing key: ${entry.responseModel}`
                : 'Edit per-1M token USD rates to override built-in reference pricing for this model.',
            isMapped && detail.mappedBaseLabel
                ? `Currently mapped to ${detail.mappedBaseLabel} (leave blank to keep mapped rate)`
                : undefined,
        );
        const calledBadge = entry.isCalled
            ? `<span class="prc-called-badge" ${richTipAttrs(
                `prc-edit-active-${slug}`,
                'Active Model',
                'This model has recorded usage in the current cost window.',
            )}>${'Active'}</span>`
            : '';

        html += `<div class="prc-edit-row${rowStateClass}" data-pricing-provenance="${detail.provenance}"><div class="prc-edit-row-left"><span class="prc-edit-card-name" ${cardNameTip} tabindex="0"><span class="prc-edit-card-name-text">${esc(entry.name)}</span>${calledBadge}${provBadge}${mappedSub}</span></div><div class="prc-edit-row-right">`;
        for (const f of fields) {
            const en = FIELD_LABELS[f] || f;
            const value = pricing && !isMapped ? String(pricing[f]) : '';
            const placeholder = isMapped && pricing ? String(pricing[f]) : 'Not set';
            const mappedAttr = isMapped && pricing ? ` data-mapped-value="${esc(String(pricing[f]))}"` : '';
            html += `<label class="prc-edit-field"><span class="prc-edit-field-label">${escapeHtml(en)}</span><input type="number" class="prc-edit-input pricing-input" data-model="${esc(entry.responseModel)}" data-field="${f}" data-original-value="${esc(value)}" data-was-custom="${isCustom ? '1' : '0'}" data-cache-write="${pricing?.cacheWrite ?? 0}" data-cache-write-5m="${esc(String(pricing?.cacheWrite5m ?? ''))}" data-cache-write-1h="${esc(String(pricing?.cacheWrite1h ?? ''))}"${mappedAttr} value="${esc(value)}" placeholder="${esc(placeholder)}" step="any" min="0" aria-label="${esc(entry.name)} ${esc(en)}"></label>`;
        }
        html += `</div></div>`;
    }

    if (primary.length && primary.length < ordered.length) { html += '</details>'; }
    const resetLine = 'To remove one override, clear its entire row and save. Missing prices are not zero prices.';
    html += `</div><div class="prc-edit-actions"><button type="button" class="prc-btn prc-btn-primary" id="pricingSaveBtn"><span>${'Save Prices'}</span></button><details class="usage-fold"><summary>${'Restore defaults'}</summary>
        <button type="button" class="prc-btn" id="pricingResetBtn"><span>${'Remove all custom prices'}</span></button></details><span class="prc-feedback" id="pricingFeedback" role="status"></span></div>`;
    html += `<div class="prc-info-bar">${PRC_INFO_SVG}<div class="prc-info-bar-body"><ul><li>${'Edit prices above and click Save. Changes persist across sessions.'}</li><li>${resetLine}</li>${orchestratorPricingNote(mode)}${neonPricingNote()}${hydrogenPricingNote()}${carbonPricingNote()}${argonPricingNote()}<li>${'Measured 5-minute and 1-hour writes use separate rates. Unclassified writes add no estimated fee. For Gemini 4 Neon, Hydrogen, Carbon and Argon, 5-minute writes use 1.25 times the input rate from 2027-01-12 UTC.'}</li><li>${'Default prices last updated:'} <span class="prc-info-date">${PRICING_LAST_UPDATED}</span></li></ul></div></div></div>`;
    return html;
}

function buildEditablePricingTable(
    calledModelKeys: Set<string>,
    merged: Record<string, ModelPricing>,
    custom: Record<string, ModelPricing>,
    mode: OrchestratorPricingMode = getOrchestratorPricingMode(),
    masked = false,
): string {
    const editableKeys = editablePriceKeys(merged);
    const editorKeyById = new Map(editableKeys.map(key => [resolveModelId(key), key]));
    const calledEditorKeys = new Set(Array.from(calledModelKeys, key => {
        const id = resolveModelId(key);
        return id && !editableKeys.includes(key) ? editorKeyById.get(id) || key : key;
    }));
    const allEntries: PricingEditorRowSpec[] = [];
    for (const responseModel of calledEditorKeys) {
        allEntries.push({ name: normalizeModelDisplayName(responseModel), responseModel, isCalled: true });
    }
    for (const model of editableKeys) {
        if (!calledEditorKeys.has(model)) {
            const resolved = resolveModelId(model);
            allEntries.push({ name: resolved ? getModelDisplayName(resolved) : pricingDisplayName(model), responseModel: model, isCalled: false });
        }
    }
    return renderPricingEditorSection(allEntries, custom, mode, false, masked);
}

/** Pricing table using default keys — shown when no GM data is available. */
function buildDefaultPricingTable(
    merged: Record<string, ModelPricing>,
    custom: Record<string, ModelPricing>,
    mode: OrchestratorPricingMode = getOrchestratorPricingMode(),
    masked = false,
): string {
    const allEntries: PricingEditorRowSpec[] = editablePriceKeys(merged).map(model => {
        const resolved = resolveModelId(model);
        return { name: resolved ? getModelDisplayName(resolved) : pricingDisplayName(model), responseModel: model, isCalled: null };
    });
    return renderPricingEditorSection(allEntries, custom, mode, true, masked);
}

// ─── Monthly Cost Summary Builder ────────────────────────────────────────────

const MONTH_NAMES_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const CALENDAR_LINK_ICON = ICON.clock;
const DOLLAR_ICON = ICON.chart;

/** Build the monthly cost summary section for the Pricing tab. */
function buildMonthlyCostSummary(
    breakdown: MonthCostBreakdown,
    currentCycleCost: number,
    currentCycleRows: ModelCostRow[],
    pendingArchiveCost: number,
    hasUnmeteredImageUsage: boolean,
    currency: CurrencyInput,
    now: Date,
    scope: string,
    masked = false,
): string {
    const monthEn = MONTH_NAMES_EN[breakdown.month - 1];
    const isCurrentMonth = breakdown.year === now.getFullYear() && breakdown.month === (now.getMonth() + 1);

    // Merge archived data with current live cycle
    const mergedModels = new Map<string, { name: string; totalCost: number; inputTokens: number; outputTokens: number; thinkingTokens: number }>();

    // The archive folds absent estimates into zero. Today's list price cannot verify a historic zero.
    const unpricedNames = new Set<string>();
    for (const m of breakdown.models) {
        const cleanName = getModelBaseName(m.name) || m.name;
        if (!Number.isFinite(m.totalCost) || m.totalCost <= 0) { unpricedNames.add(cleanName); }
        const existing = mergedModels.get(cleanName);
        if (existing) {
            existing.totalCost += m.totalCost;
            existing.inputTokens += m.inputTokens;
            existing.outputTokens += m.outputTokens;
            existing.thinkingTokens += m.thinkingTokens;
        } else {
            mergedModels.set(cleanName, {
                name: cleanName,
                totalCost: m.totalCost,
                inputTokens: m.inputTokens,
                outputTokens: m.outputTokens,
                thinkingTokens: m.thinkingTokens,
            });
        }
    }

    // 2. Current live cycle (not yet archived)
    if (isCurrentMonth && currentCycleRows.length > 0) {
        for (const row of currentCycleRows) {
            const key = getModelBaseName(row.name) || row.name;
            if (!row.pricing) { unpricedNames.add(key); }
            const existing = mergedModels.get(key);
            if (existing) {
                existing.totalCost += row.totalCost;
                existing.inputTokens += row.inputTokens;
                existing.outputTokens += row.outputTokens;
                existing.thinkingTokens += row.thinkingTokens;
            } else {
                mergedModels.set(key, {
                    name: key,
                    totalCost: row.totalCost,
                    inputTokens: row.inputTokens,
                    outputTokens: row.outputTokens,
                    thinkingTokens: row.thinkingTokens,
                });
            }
        }
    }

    const grandTotal = breakdown.grandTotal + (isCurrentMonth ? currentCycleCost : 0) + (isCurrentMonth ? pendingArchiveCost : 0);
    const includesCurrent = isCurrentMonth && (currentCycleRows.length > 0 || currentCycleCost + pendingArchiveCost > 0);
    const label = masked ? maskedOutputKeys(mergedModels.keys(), publicPricingLabel) : (name: string) => name;
    const models = [...mergedModels.values()].sort((a, b) => b.totalCost - a.totalCost);
    const maxCost = models.reduce((max, m) => Math.max(max, m.totalCost || 0), 0);

    // Determine if data is incomplete (started mid-month)
    let dataCoverageNote = '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(breakdown.earliestDate)) {
        const dayNum = parseInt(breakdown.earliestDate.split('-')[2], 10);
        if (dayNum > 1) {
            dataCoverageNote = escapeHtml(`First archived day · ${breakdown.earliestDate}`);
        }
    }

    let html = `<section class="prc-monthly-section">`;

    // Header with title and calendar link
    html += `<div class="prc-monthly-header">
        <h2>${DOLLAR_ICON} <span>${escapeHtml(`${monthEn} ${breakdown.year} estimate`)}</span></h2>
        <button type="button" class="prc-monthly-calendar-link" data-scroll-to="slot-calendar">
            ${CALENDAR_LINK_ICON} <span>${'View History'}</span>
        </button>
    </div>`;

    if (models.length === 0 && grandTotal === 0 && !breakdown.cycleCount && !includesCurrent) {
        html += `<p class="prc-monthly-empty">${'No cost data recorded for this month yet.'}</p>`;
        html += `</section>`;
        return html;
    }

    // Grand total highlight
    const archivedLabel = escapeHtml(`${breakdown.cycleCount} archived cycles`)
        + (includesCurrent ? ' + ' + esc(scope || 'current ledger') : '');
    const pricedCount = models.length - unpricedNames.size;
    const allUnavailable = !Number.isFinite(grandTotal) || (!pricedCount && grandTotal <= 0);
    const isPartial = unpricedNames.size > 0 || hasUnmeteredImageUsage || !!dataCoverageNote;
    const coverage = models.length
        ? escapeHtml(`Models without known gaps ${pricedCount}/${models.length}`)
        : 'No model breakdown';

    const monthlyValTip = richTipAttrs(
        'prc-monthly-grand-val',
        'Monthly API estimate',
        'Archived amounts plus any included current ledger. Subscription fees are separate.',
    );
    const monthlyLabelTip = richTipAttrs(
        'prc-monthly-grand-label',
        'Estimate coverage',
        'An archived zero can mean a missing amount. Coverage counts models, not individual calls.',
    );
    const cyclesTip = richTipAttrs(
        'prc-monthly-cycles',
        'Archived cycles',
        'Each cycle ends at a quota reset or local midnight.',
    );
    html += `<div class="prc-monthly-grand">
        <span class="prc-monthly-grand-val${allUnavailable ? ' is-unavailable' : ''}" ${monthlyValTip} tabindex="0">${allUnavailable ? 'Not available' : esc(fmtCost(grandTotal, currency))}</span>
        <span class="prc-monthly-grand-label${isPartial ? ' is-partial' : ''}" ${monthlyLabelTip} tabindex="0">${isPartial && !allUnavailable ? 'Partial total' + ' · ' : ''}${coverage}</span>
        <span class="prc-monthly-grand-breakdown" ${cyclesTip} tabindex="0">${archivedLabel}${dataCoverageNote ? ' · ' + dataCoverageNote : ''}</span>
    </div>`;
    if (models.length) {
        html += `<div class="cost-sub-header">${'By model · relative to highest cost'}</div>`;
    }

    // Per-model rows with proportional bar
    html += `<div class="prc-monthly-models">`;
    for (let mi = 0; mi < models.length; mi++) {
        const m = models[mi];
        const mSlug = `${toSafeTipKey(label(m.name))}-${mi}`;
        const isUnpriced = !Number.isFinite(m.totalCost) || unpricedNames.has(m.name);
        const pct = maxCost > 0 && m.totalCost > 0 ? m.totalCost / maxCost * 100 : 0;
        const partialTagTip = richTipAttrs(
            `prc-monthly-partial-${mSlug}`,
            'Partial Model Total',
            'Part of this model’s monthly usage lacked a verified price or usage date and is excluded from the subtotal.',
        );
        const unavailTip = richTipAttrs(
            `prc-monthly-unavail-${mSlug}`,
            'Cost Unavailable',
            'The amount, rate or call date could not be verified.',
        );
        const costHtml = isUnpriced
            ? (m.totalCost > 0
                ? `${esc(fmtCost(m.totalCost, currency))} <span class="prc-cost-partial-tag" ${partialTagTip} tabindex="0">· ${'Partial'}</span>`
                : `<span class="prc-cost-unavailable" ${unavailTip} tabindex="0">${'Cost unavailable'}</span>`)
            : esc(fmtCost(m.totalCost, currency));
        const modelNameTip = richTipAttrs(
            `prc-monthly-model-${mSlug}`,
            label(m.name),
            `Monthly API reference cost: ${isUnpriced && m.totalCost <= 0 ? 'unavailable' : fmtCost(m.totalCost, currency)}.`,
            `In ${fmtTok(m.inputTokens)} · Out ${fmtTok(m.outputTokens)}${m.thinkingTokens > 0 ? ` · Think ${fmtTok(m.thinkingTokens)}` : ''}`,
        );
        html += `<details class="prc-monthly-card" id="prc-month-${mSlug}">
            <summary><span class="prc-monthly-model-name" ${modelNameTip}>${esc(label(m.name))}</span>
                <span class="prc-monthly-bar-wrap" aria-hidden="true">${pct > 0 ? `<span class="prc-monthly-bar-fill" style="width:${pct}%"></span>` : ''}</span>
                <span class="prc-monthly-model-cost">${costHtml}</span>
            </summary>
            <div class="prc-scope">${'Input'} ${fmtTok(m.inputTokens)} · ${'Output'} ${fmtTok(m.outputTokens)} · ${'Thinking'} ${fmtTok(m.thinkingTokens)} Token</div>
        </details>`;
    }
    html += `</div>`;
    if (unpricedNames.size > 0) {
        html += `<p class="prc-monthly-note"><span>${'Some amounts, prices or call dates could not be verified.'}</span></p>`;
    }

    html += `</section>`;
    return html;
}
