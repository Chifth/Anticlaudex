// ─── Per-Provider IDE Status Bar Items (Claude Code & Codex) ────────────────
// Renders dedicated, independent VS Code StatusBarItem indicators with
// distinct icons, quota %, reset countdown timers, context size, and rich
// hover tooltips (including inline SVG bars) for Claude Code and Codex.

import * as vscode from 'vscode';
import { formatCurrencyAmount, type CurrencyConfig } from '../core/currency';
import {
    buildStatusBarHoverSvgs,
    type ContextSvgPartitionKey,
    type ResolvedStatusBarTheme,
} from '../core/statusbar-svg';
import { formatNumber } from '../i18n';
import { MONITOR_COMMAND } from '../monitor-overview';
import { formatUsdCost } from '../pricing-store';
import { projectQuotaDisplay, type QuotaDirectionMode, type QuotaWindowMode } from '../quota-runway';
import { formatResetAbsolute, formatResetCountdownFromMs } from '../reset-time';
import {
    formatContextLimit,
    formatTokenCount,
    providerBrandGlyph,
    type ProviderIconBrand,
    type StatusBarDisplayPrefs,
} from '../statusbar';
import { formatCacheSizeMb } from './cache-size-scanner';
import {
    DEFAULT_PROMPT_CACHE_TTL_SECONDS,
    formatCompactAge,
    isContextCacheCold,
    isQuotaDataStale,
    type AgentActivityIndicator,
    type AgentActivityStateMap,
    type ExternalProviderId,
    type MultiProviderSnapshot,
    type ProviderAggregateSnapshot,
    type ProviderCacheSizes,
    type ProviderQuotaWindow,
} from './types';

const REFRESH_COMMAND = 'anticlaudex.refresh';
const CONFIGURE_PROVIDERS_COMMAND = 'anticlaudex.configureProviders';
const CONNECT_BRIDGE_COMMAND = 'anticlaudex.connectClaudeBridge';

interface ProviderVisualMeta {
    readonly shortLabel: string;
    readonly fullLabel: string;
    readonly brand: ProviderIconBrand;
    readonly priority: number;
}

const PROVIDER_META: Record<ExternalProviderId, ProviderVisualMeta> = {
    codex: {
        shortLabel: 'Codex',
        fullLabel: 'Codex (ChatGPT)',
        brand: 'codex',
        priority: 99,
    },
    'claude-code': {
        shortLabel: 'Claude',
        fullLabel: 'Claude Code',
        brand: 'claude',
        priority: 98,
    },
};

export interface ProviderStatusBarRenderOptions {
    prefs: StatusBarDisplayPrefs;
    quotaWindowMode: QuotaWindowMode;
    quotaDirectionMode: QuotaDirectionMode;
    currency: CurrencyConfig;
    theme: ResolvedStatusBarTheme;
    agentActivityState?: AgentActivityStateMap;
    providerCacheSizes?: ProviderCacheSizes | null;
    runningAnimFrame?: number;
    nowMs?: number;
}

function formatProviderCost(usd: number, currency: CurrencyConfig): string {
    if (currency.code === 'USD') {
        return formatUsdCost(usd, { precision: 'standard' });
    }
    return formatCurrencyAmount(usd, currency, { mode: 'standard' });
}

function statusDotForRemaining(remainingPct: number | null): string {
    if (remainingPct === null || !Number.isFinite(remainingPct)) { return '$(circle-outline)'; }
    if (remainingPct <= 15) { return '$(error)'; }
    if (remainingPct <= 35) { return '$(warning)'; }
    return '$(pass-filled)';
}

function formatWindowSummary(
    win: ProviderQuotaWindow | null | undefined,
    direction: QuotaDirectionMode,
    nowMs: number,
): { pctText: string; resetText: string; remainingPct: number | null } {
    if (!win || win.remainingPercent === null) {
        return { pctText: 'N/A', resetText: 'N/A', remainingPct: null };
    }
    const val = direction === 'used'
        ? Math.max(0, Math.min(100, 100 - win.remainingPercent))
        : Math.max(0, Math.min(100, win.remainingPercent));
    const pctText = `${Math.round(val)}%`;
    let resetText = 'N/A';
    if (win.resetAtMs !== null && Number.isFinite(win.resetAtMs)) {
        const diff = win.resetAtMs - nowMs;
        resetText = diff > 0 ? formatResetCountdownFromMs(diff) : '0m';
    }
    return { pctText, resetText, remainingPct: win.remainingPercent };
}

function pickPrimaryWindow(
    agg: ProviderAggregateSnapshot,
    windowMode: QuotaWindowMode,
    nowMs: number,
): {
    effectiveWindow: '5h' | '7d';
    selected: ProviderQuotaWindow | null;
    projLabel: string;
} {
    const q5 = agg.quota?.fiveHour;
    const q7 = agg.quota?.weekly;
    const proj = projectQuotaDisplay({
        windowMode,
        directionMode: 'remaining',
        window5h: q5 && q5.remainingPercent !== null
            ? {
                remainingFraction: q5.remainingPercent / 100,
                resetTimeMs: q5.resetAtMs ?? undefined,
            }
            : null,
        window7d: q7 && q7.remainingPercent !== null
            ? {
                remainingFraction: q7.remainingPercent / 100,
                resetTimeMs: q7.resetAtMs ?? undefined,
            }
            : null,
        nowMs,
    });
    const eff = proj.effectiveWindow === '7d' ? '7d' : '5h';
    const selected = eff === '7d' ? (q7 ?? null) : (q5 ?? q7 ?? null);
    return {
        effectiveWindow: eff,
        selected,
        projLabel: eff === '7d' ? '7d' : '',
    };
}

function buildPartitionsFromBreakdown(
    agg: ProviderAggregateSnapshot,
): Partial<Record<ContextSvgPartitionKey, number>> | undefined {
    const segs = agg.activeSession?.breakdown?.segments;
    if (!segs || segs.length === 0) { return undefined; }
    const out: Partial<Record<ContextSvgPartitionKey, number>> = {};
    for (const seg of segs) {
        let target: ContextSvgPartitionKey | null = null;
        if (seg.key === 'system') { target = 'system'; }
        else if (seg.key === 'user') { target = 'chat'; }
        else if (seg.key === 'tools') { target = 'tool_calls'; }
        else if (seg.key === 'assistant_thinking') { target = 'thinking'; }
        else if (seg.key === 'rules_skills') { target = 'skills'; }
        if (target) {
            out[target] = (out[target] ?? 0) + seg.tokens;
        }
    }
    return Object.keys(out).length > 0 ? out : undefined;
}

class SingleProviderItem {
    private item: vscode.StatusBarItem | null = null;
    private committedText = '';
    private committedTooltip = '';
    private visible = false;

    constructor(private readonly providerId: ExternalProviderId) {}

    private ensureItem(): vscode.StatusBarItem {
        if (!this.item) {
            const meta = PROVIDER_META[this.providerId];
            this.item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, meta.priority);
            this.item.name = `Anticlaudex · ${meta.fullLabel}`;
            this.item.command = MONITOR_COMMAND;
        }
        return this.item;
    }

    update(agg: ProviderAggregateSnapshot | undefined, opts: ProviderStatusBarRenderOptions): void {
        if (!agg || !agg.enabled || (!agg.available && !agg.activeSession && !agg.quota && agg.todayTotals.calls === 0)) {
            this.hide();
            return;
        }

        const nowMs = opts.nowMs ?? Date.now();
        const meta = PROVIDER_META[this.providerId];
        const item = this.ensureItem();
        const act: AgentActivityIndicator | undefined = opts.agentActivityState?.[this.providerId];
        const isRunning = Boolean(act?.isRunning ?? agg.isRunning);
        const unread = act?.unreadCompleted ?? 0;

        const q5 = agg.quota?.fiveHour ?? null;
        const q7 = agg.quota?.weekly ?? null;
        const q5Pct = q5?.remainingPercent ?? null;
        const q7Pct = q7?.remainingPercent ?? null;
        const weeklyCritical = typeof q7Pct === 'number' && Number.isFinite(q7Pct) && q7Pct <= 10;
        const useWeekly = weeklyCritical
            || (opts.quotaWindowMode === '7d' && q7Pct !== null)
            || (q5Pct === null && q7Pct !== null);
        const effectiveWindow: '5h' | '7d' = useWeekly ? '7d' : '5h';
        const selected = useWeekly ? q7 : q5;
        const winSummary = formatWindowSummary(selected, opts.quotaDirectionMode, nowMs);
        const isQuotaStale = Boolean(agg.quota && winSummary.remainingPct !== null && isQuotaDataStale(agg.quota.updatedAtMs, nowMs));

        const healthPct = winSummary.remainingPct;
        const dot = (healthPct === null || isQuotaStale) ? '⚪' : (healthPct <= 10 ? '🔴' : (healthPct <= 25 ? '🟡' : '🟢'));
        const leadIcon = isRunning
            ? '$(loading~spin)'
            : (unread > 0 ? `${dot}$(bell-dot)` : dot);

        const textParts: string[] = [];
        if (opts.prefs.showQuota) {
            const winPrefix = effectiveWindow === '7d' ? '7d ' : '';
            const pctDisplay = (isQuotaStale && winSummary.pctText !== 'N/A') ? `~${winSummary.pctText}` : winSummary.pctText;
            textParts.push(`${leadIcon} ${meta.shortLabel} ${winPrefix}${pctDisplay}`);
        } else {
            textParts.push(`${leadIcon} ${meta.shortLabel}`);
        }

        if (opts.prefs.showResetCountdown && winSummary.resetText !== 'N/A') {
            textParts.push(winSummary.resetText);
        } else if (opts.prefs.showResetCountdown && opts.prefs.showQuota && winSummary.pctText === 'N/A') {
            textParts.push('N/A');
        }

        const isColdContext = Boolean(
            agg.activeSession
            && !isRunning
            && isContextCacheCold(
                agg.activeSession.lastUpdatedMs,
                agg.activeSession.cacheTtlSeconds ?? DEFAULT_PROMPT_CACHE_TTL_SECONDS,
                nowMs,
            ),
        );
        if (opts.prefs.showContext && agg.activeSession) {
            const s = agg.activeSession;
            textParts.push(isColdContext
                ? `↺ ${formatTokenCount(s.usedTokens)}`
                : `${formatTokenCount(s.usedTokens)}/${formatContextLimit(s.limitTokens)}`);
        }

        if (opts.prefs.showSessionCost) {
            const costToShow = agg.sessionCostUsd ?? (agg.todayTotals.estimatedCostUsd > 0 ? agg.todayTotals.estimatedCostUsd : null);
            if (costToShow !== null && costToShow > 0) {
                textParts.push(`$(credit-card) ${formatProviderCost(costToShow, opts.currency)}`);
            }
        }

        const nextText = textParts.join(' · ');
        if (this.committedText !== nextText) {
            this.committedText = nextText;
            item.text = nextText;
        }

        // Severity background highlight when active (warm) context >= 80% or fresh quota <= 20%
        const ctxPct = isColdContext ? 0 : (agg.activeSession?.usagePercent ?? 0);
        const lowQuota = !isQuotaStale && winSummary.remainingPct !== null && winSummary.remainingPct <= 10;
        const warnQuota = !isQuotaStale && winSummary.remainingPct !== null && winSummary.remainingPct <= 20;
        if (ctxPct >= 95 || lowQuota) {
            item.backgroundColor = new vscode.ThemeColor('statusBarItem.errorBackground');
            item.color = undefined;
        } else if (ctxPct >= 80 || warnQuota) {
            item.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground');
            item.color = undefined;
        } else {
            item.backgroundColor = undefined;
            item.color = (isColdContext || isQuotaStale) ? new vscode.ThemeColor('descriptionForeground') : undefined;
        }

        const tooltipMd = this.buildTooltip(agg, opts, effectiveWindow, nowMs);
        if (this.committedTooltip !== tooltipMd) {
            this.committedTooltip = tooltipMd;
            const md = new vscode.MarkdownString(tooltipMd);
            md.supportThemeIcons = true;
            md.isTrusted = { enabledCommands: [MONITOR_COMMAND, REFRESH_COMMAND, CONFIGURE_PROVIDERS_COMMAND, CONNECT_BRIDGE_COMMAND] };
            item.tooltip = md;
        }

        if (!this.visible) {
            item.show();
            this.visible = true;
        }
    }

    private buildTooltip(
        agg: ProviderAggregateSnapshot,
        opts: ProviderStatusBarRenderOptions,
        effectiveWindow: '5h' | '7d',
        nowMs: number,
    ): string {
        const meta = PROVIDER_META[this.providerId];
        const lines: string[] = [];
        const planBadge = agg.quota?.planType ? ` *(${agg.quota.planType})*` : '';
        const modelBadge = agg.activeSession?.modelDisplay ? ` · \`${agg.activeSession.modelDisplay}\`` : '';
        lines.push(`$(anticlaudex-${meta.brand}) **${meta.fullLabel}**${planBadge}${modelBadge}`);

        const sess = agg.activeSession;
        const q5 = agg.quota?.fiveHour;
        const q7 = agg.quota?.weekly;
        const primaryQuota = effectiveWindow === '7d' ? q7 : (q5 ?? q7);

        const svgs = buildStatusBarHoverSvgs(
            sess
                ? {
                    usedTokens: sess.usedTokens,
                    limitTokens: sess.limitTokens,
                    basis: 'native',
                    nativeLimit: sess.limitTokens,
                    partitions: buildPartitionsFromBreakdown(agg),
                    fallbackHints: {
                        outputTokens: sess.outputTokens,
                        thinkingTokens: sess.thinkingTokens,
                    },
                }
                : { usedTokens: null, limitTokens: null },
            {
                primary: {
                    remainingPct: primaryQuota?.remainingPercent ?? null,
                },
                secondary: q5 && q7 && q7.remainingPercent !== null
                    ? { remainingPct: q7.remainingPercent }
                    : null,
                directionMode: opts.quotaDirectionMode,
            },
            opts.theme,
        );

        // Context Window section
        if (sess) {
            const pctStr = `${sess.usagePercent.toFixed(1)}%`;
            const titleShort = sess.title.length > 48 ? `${sess.title.slice(0, 45)}...` : sess.title;
            const ttl = sess.cacheTtlSeconds ?? DEFAULT_PROMPT_CACHE_TTL_SECONDS;
            const act = opts.agentActivityState?.[this.providerId];
            const running = Boolean(act?.isRunning ?? agg.isRunning);
            const cold = !running && isContextCacheCold(sess.lastUpdatedMs, ttl, nowMs);
            lines.push('');
            lines.push(`$(window) **${'Context Window'}** · **${formatTokenCount(sess.usedTokens)} / ${formatContextLimit(sess.limitTokens)}** (${pctStr})`);
            if (cold) {
                const age = formatCompactAge(nowMs - sess.lastUpdatedMs);
                const costNote = typeof sess.coldResumeCostUsd === 'number' && Number.isFinite(sess.coldResumeCostUsd) && sess.coldResumeCostUsd > 0
                    ? ` · ${'Resume re-cache'}: **~${formatProviderCost(sess.coldResumeCostUsd, opts.currency)}** · ${'New chat'}: **${formatProviderCost(0, opts.currency)}**`
                    : '';
                lines.push(`↺ *${`Cache expired ${age} ago`}*${costNote}`);
            }
            if (svgs.withinBudget && svgs.context.dataUri) {
                lines.push(`![Context](${svgs.context.dataUri})`);
            }
            if (titleShort) {
                lines.push(`*${titleShort}*`);
            }
        } else {
            lines.push('');
            lines.push(`$(window) **${'Context Window'}** · ${'No active session in workspace'}`);
        }

        // Rate Limits section (5h & Weekly)
        lines.push('');
        const s5 = formatWindowSummary(q5, opts.quotaDirectionMode, nowMs);
        const s7 = formatWindowSummary(q7, opts.quotaDirectionMode, nowMs);
        const dirLabel = opts.quotaDirectionMode === 'used' ? 'Used' : 'Remaining';
        lines.push(`| ${'Limit Window'} | ${dirLabel} | ${'Reset'} |`);
        lines.push('|:---|---:|---:|');
        const abs5 = q5?.resetAtMs ? ` (${formatResetAbsolute(new Date(q5.resetAtMs).toISOString())})` : '';
        const abs7 = q7?.resetAtMs ? ` (${formatResetAbsolute(new Date(q7.resetAtMs).toISOString())})` : '';
        const staleQuota = Boolean(agg.quota && (s5.remainingPct !== null || s7.remainingPct !== null) && isQuotaDataStale(agg.quota.updatedAtMs, nowMs));
        lines.push(`| ${staleQuota ? '⚪' : statusDotForRemaining(s5.remainingPct)} **5h** | **${staleQuota && s5.pctText !== 'N/A' ? `~${s5.pctText}` : s5.pctText}** | ${s5.resetText}${abs5} |`);
        lines.push(`| ${staleQuota ? '⚪' : statusDotForRemaining(s7.remainingPct)} **Weekly (7d)** | **${staleQuota && s7.pctText !== 'N/A' ? `~${s7.pctText}` : s7.pctText}** | ${s7.resetText}${abs7} |`);
        if (staleQuota && agg.quota) {
            const age = formatCompactAge(nowMs - agg.quota.updatedAtMs);
            lines.push(`*${`Quota data is stale (updated ${age} ago) — open Usage or enable auto-refresh.`}*`);
        }
        if (svgs.withinBudget && svgs.quota.dataUri) {
            lines.push(`![Quota](${svgs.quota.dataUri})`);
        }

        if (this.providerId === 'claude-code' && !q5 && !q7) {
            lines.push(`$(plug) [**${'Connect Claude 5h/7d Bridge'}**](command:${CONNECT_BRIDGE_COMMAND}) · *${'streams live 5h/7d limits via ~/.claude/settings.json'}*`);
        }

        // Cost & Daily Telemetry
        const today = agg.todayTotals;
        const sessCost = agg.sessionCostUsd !== null ? formatProviderCost(agg.sessionCostUsd, opts.currency) : '—';
        const todayCost = today.estimatedCostUsd > 0 ? formatProviderCost(today.estimatedCostUsd, opts.currency) : '—';
        const totalPrompt = today.inputTokens + today.cacheReadTokens + today.cacheCreationTokens;
        const cachePct = totalPrompt > 0 ? `${((today.cacheReadTokens / totalPrompt) * 100).toFixed(1)}%` : '—';
        lines.push('');
        lines.push(`$(credit-card) **${'Session / Today'}**: **${sessCost}** / **${todayCost}** · ${formatNumber(today.calls)} ${'calls'} · Cache **${cachePct}**`);
        const extBytes = this.providerId === 'claude-code'
            ? opts.providerCacheSizes?.claudeCodeBytes
            : opts.providerCacheSizes?.codexBytes;
        if (opts.prefs.showCacheSize !== false && typeof extBytes === 'number' && extBytes > 0) {
            lines.push(`$(database) **${'Cache Size'}**: **${formatCacheSizeMb(extBytes, 'detailed')}**`);
        }

        // Footer navigation links
        const navLink = (tab: string, label: string) => `[${label}](command:${MONITOR_COMMAND}?${encodeURIComponent(JSON.stringify([tab]))})`;
        lines.push('');
        lines.push([
            navLink('overview', '1.Overview'),
            navLink('requests', '2.Requests'),
            navLink('sessions', '3.Sessions'),
            navLink('context', '4.Context'),
            navLink('quotas', '6.Quotas'),
            navLink('settings', '7.Settings'),
            `[$(plug) ${'Setup'}](command:${CONFIGURE_PROVIDERS_COMMAND})`,
            `[Refresh](command:${REFRESH_COMMAND})`,
        ].join(' · '));

        return lines.join('\n');
    }

    hide(): void {
        if (this.item && this.visible) {
            this.item.hide();
            this.visible = false;
        }
    }

    dispose(): void {
        if (this.item) {
            this.item.dispose();
            this.item = null;
            this.visible = false;
            this.committedText = '';
            this.committedTooltip = '';
        }
    }
}

export class ProviderStatusBarController {
    private readonly claudeItem = new SingleProviderItem('claude-code');
    private readonly codexItem = new SingleProviderItem('codex');

    update(snapshot: MultiProviderSnapshot | null, opts: ProviderStatusBarRenderOptions): void {
        if (!snapshot) {
            this.claudeItem.hide();
            this.codexItem.hide();
            return;
        }
        this.claudeItem.update(snapshot.claudeCode, opts);
        this.codexItem.update(snapshot.codex, opts);
    }

    dispose(): void {
        this.claudeItem.dispose();
        this.codexItem.dispose();
    }
}
