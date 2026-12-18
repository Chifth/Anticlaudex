/**
 * Standalone Account Switcher & Multi-Pool Quota Popover Builder (`src/webview-account-popover.ts`).
 *
 * Extracted cleanly from `src/activity-panel.ts` so Wave 2B can cut over `webview-document.ts`,
 * `webview-profile-tab.ts`, and `webview-panel.ts` without importing legacy `activity-panel.ts`.
 * Enforces pre-DOM string redaction (`[已打码]` / `[Masked]`, zero CSS `filter: blur()`).
 */

import { formatNumber, tBi, tReg } from './i18n-core';
import { esc, richTipAttrs, tBiHtml, toSafeTipKey } from './webview-helpers';
import { ICON } from './webview-icons';
import { currentAICredits, formatCreditTypeLabel } from './account-credits';
import { maskAccountText, maskedControlHandle, maskQuotaCapOutput, maskQuotaChipOutput } from './core/privacy-mask';
import type { CurrencyInput } from './core/currency';
import type { QuotaCapEstimator, QuotaCapPersistedState } from './core/quota-cap-estimator';
import { buildQuotaCapUiSummary, formatQuotaLevelPercent, type QuotaCapUiSummary } from './monitor-overview';
import type { QuotaDirectionMode, QuotaWindowMode } from './quota-runway';
import { formatResetCountdown, parseResetDate } from './reset-time';
import { resolveQuotaUsedBarVisual, creditReminderHtml } from './webview-profile-tab';
import { getDaysUntilBillingDay } from './billing-day';

/** A quota reset pool — models sharing the same reset time. */
export interface ResetPool {
    /** ISO timestamp when this pool resets */
    resetTime: string;
    /** Model labels in this pool (e.g. ["Claude 3.5 Sonnet", "GPT-4o"]) */
    modelLabels: string[];
    /** Model IDs in this pool (for stable language-independent matching) */
    modelIds: string[];
    /** Whether at least one model in this pool has consumed quota (remainingFraction < 1.0) */
    hasUsage?: boolean;
    /** Minimum remaining quota percentage across all models in this pool (0–100). undefined = unknown */
    remainingPercent?: number;
    /** Optional canonical pool key (`'gemini' | 'premium'`). */
    pool?: string;
    /** Optional preformatted implied `$` value text for this pool. */
    impliedQuotaValueText?: string;
}

/** Snapshot of an account's key status, cached per-email for multi-account display. */
export interface AccountSnapshot {
    /** Account email — natural unique key (redacted when privacy mask is ON) */
    email: string;
    /** Opaque per-session account handle used in DOM attributes & actions instead of plaintext email */
    accountHandle?: string;
    /** Display name */
    name: string;
    /** Plan tier name (e.g. "Pro", "Free") */
    planName: string;
    /** Tier display name */
    tierName: string;
    /** Earliest quota reset time ISO across all models (the soonest expiring pool) */
    earliestResetTime: string;
    /** All distinct reset times across model pools (for multi-pool visibility) */
    allResetTimes: string[];
    /** Per-pool breakdown: each pool has a resetTime and the model labels sharing it */
    resetPools: ResetPool[];
    /** Whether this is the currently active (logged-in) account */
    isActive: boolean;
    /** Last time this snapshot was updated (ISO timestamp) */
    lastSeen: string;
    /** Available credit balances (e.g. Google One AI credits) */
    credits?: { creditType: string; creditAmount: number | null }[];
    /** Optional per-pool implied quota value summary keyed by pool (`gemini`, `premium`). */
    quotaCapsByPool?: Record<string, string>;
    /** Optional provider identifier for multi-AI accounts (`antigravity`, `codex`, `claude-code`). */
    provider?: 'antigravity' | 'codex' | 'claude-code';
}

export interface AccountStatusPanelOptions {
    /** When true, mask account names/emails, use opaque popover keys, and never emit plaintext `data-email`. */
    privacyMasked?: boolean;
    /** Optional pre-projected implied quota cap summary for the active account. */
    quotaCapSummary?: QuotaCapUiSummary | null;
    /** Optional raw `QuotaCapEstimator` or persisted state for per-account pool cap lookup. */
    quotaCapEstimator?: QuotaCapEstimator | QuotaCapPersistedState | null;
    displayCurrency?: CurrencyInput;
    quotaWindowMode?: QuotaWindowMode;
    quotaDirectionMode?: QuotaDirectionMode;
}

function getPlanClass(planOrTier: string | undefined): string {
    const s = (planOrTier || '').toLowerCase();
    if (s.includes('ultra')) {
        return 'acct-plan-ultra';
    }
    if (s.includes('team') || s.includes('enterprise')) {
        return 'acct-plan-team';
    }
    if (s.includes('pro') || s.includes('plus') || s.includes('standard')) {
        return 'acct-plan-pro';
    }
    return 'acct-plan-free';
}

function formatCreditLabelHtml(creditType: string): string {
    const localized = formatCreditTypeLabel(creditType);
    return esc(localized);
}

/**
 * Detect whether any account has a quota pool that is "Ready" (expired reset time with usage).
 * Used to show a ready indicator on the account popover trigger button.
 */
export function countAccountReadyAccounts(snapshots: AccountSnapshot[], nowMs = Date.now()): number {
    let count = 0;
    for (const snap of snapshots) {
        if (hasReadyPoolInSnapshot(snap, nowMs)) {
            count++;
        }
    }
    return count;
}

export function hasReadyPoolInSnapshot(snap: AccountSnapshot, nowMs = Date.now()): boolean {
    for (const pool of snap.resetPools || []) {
        if (pool.hasUsage === false) {
            continue;
        }
        const resetDate = parseResetDate(pool.resetTime);
        if (resetDate && resetDate.getTime() > 0 && resetDate.getTime() <= nowMs) {
            return true;
        }
    }
    return false;
}

export function hasAccountReadyPool(snapshots: AccountSnapshot[], nowMs = Date.now()): boolean {
    return countAccountReadyAccounts(snapshots, nowMs) > 0;
}

function isHashedAcctEmail(value: string | undefined): boolean {
    return typeof value === 'string' && /^acct-[0-9a-f]{64}$/i.test(value.trim());
}

function shortHashedAcctLabel(value: string): string {
    return `Account #${value.trim().slice(5, 9)}`;
}

/** Account snapshots describe reset groups. They do not establish a weekly window. */
export function buildAccountStatusPanel(
    snapshots: AccountSnapshot[],
    billingDays: Record<string, number> = {},
    options?: AccountStatusPanelOptions,
): string {
    const privacyMasked = Boolean(options?.privacyMasked);
    const nowMs = Date.now();
    const sorted = [...snapshots].sort((a, b) => {
        if (a.isActive !== b.isActive) {
            return a.isActive ? -1 : 1;
        }
        return b.lastSeen.localeCompare(a.lastSeen);
    });

    const cards = sorted
        .map((snap, si) => {
            const opaqueHandle = maskedControlHandle(snap.accountHandle, `acct-${si}`);
            const acctKey = `${toSafeTipKey(opaqueHandle)}-${si}`;
            const indicatorClass = snap.isActive ? 'acct-indicator-active' : 'acct-indicator-cached';
            const planClass = getPlanClass(snap.planName || snap.tierName);
            const planLabelHtml =
                snap.tierName || snap.planName
                    ? esc(
                          privacyMasked
                              ? maskAccountText(snap.tierName || snap.planName)
                              : snap.tierName || snap.planName,
                      )
                    : tBiHtml('Standard', '标准版');

            const pools = snap.resetPools || [];
            let resetHtml = '';

            if (pools.length > 0) {
                const poolRows = pools
                    .map((pool, pi) => {
                        const reset = parseResetDate(pool.resetTime);
                        const valid = reset && reset.getTime() > 0;
                        const diff = valid ? reset.getTime() - nowMs : null;
                        const labels = privacyMasked ? pool.modelLabels.map(maskAccountText) : pool.modelLabels;
                        const key = `${acctKey}-${pi}`;
                        const chips = labels.slice(0, 3).map((name, mi) =>
                            `<span class="acct-pool-model" ${richTipAttrs(
                                `acct-pool-model-${key}-${mi}`, name,
                                tBi('Models with this reset time', '共用重置时间的模型'),
                            )}>${esc(name)}</span>`,
                        ).join('');
                        const extra = labels.slice(3);
                        const names = extra.length ? esc(extra.join(', ')) : '';
                        const more = extra.length
                            ? `<details><summary class="acct-pool-more" ${richTipAttrs(
                                `acct-pool-more-${key}`, tBi('Other models', '其他模型'), extra.join(', '),
                            )}>+${extra.length} ${tBiHtml('models', '个模型')}</summary>${names}</details>` : '';
                        const models = `<div class="acct-pool-models">${chips}${more}</div>`;
                        const expired = diff !== null && diff <= 0;
                        const rem = pool.remainingPercent ?? null;
                        const idle = pool.hasUsage === false;
                        const isCachedReady = !snap.isActive && expired && !idle;
                        const state = isCachedReady
                            ? tBi('Quota reset · Ready', '配额已重置 · 可切换')
                            : expired ? tBi('Awaiting update', '等待读取')
                            : diff === null ? tBi('Reset time unavailable', '暂无重置时间')
                            : tBi('Reset', '重置') + ' ' + formatResetCountdown(pool.resetTime, nowMs);
                        const meta = idle
                            ? tBi('No recorded usage', '未记录到用量')
                            : isCachedReady
                              ? tBi('Quota reset · Ready to switch', '配额已重置 · 可切换至该账号')
                              : state;
                        const resetTip = richTipAttrs(`acct-pool-state-${key}`, meta,
                            valid ? reset.toLocaleString() : tBi('Reset time unavailable', '暂无重置时间'));
                        const statusClass = isCachedReady
                            ? ' acct-reset-countdown-ready'
                            : (diff !== null && diff > 0 && diff < 1800000 ? ' acct-reset-countdown-warn' : '');
                        const status = `<span class="acct-reset-countdown${statusClass}" ${resetTip} tabindex="0">${esc(state)}</span>`;
                        const vis = resolveQuotaUsedBarVisual(expired ? null : rem);
                        const left = options?.quotaDirectionMode !== 'used';
                        const pct = vis.usedPct === null ? null : left ? rem : vis.usedPct;
                        const dir = left ? tBi('Remaining', '剩余') : tBi('Used', '已用');
                        const value = pct === null ? tBi('Unknown', '未知') : formatQuotaLevelPercent(pct, !left);
                        const tip = richTipAttrs(`acct-pool-quota-${key}`, `${dir} ${value}`,
                            tBi('Based on the lowest remaining share in the group.', '按组内最低剩余比例显示。'));
                        const bar = pct === null ? '' : `<span class="acct-quota-fill" style="width:${Number(pct.toPrecision(14))}%;background:${vis.barColor}"></span>`;
                        return `<div class="acct-pool-row">${models}${status}
                            <span class="acct-quota-wrap" ${tip} tabindex="0">${esc(dir)}
                                <span class="acct-quota-bar">${bar}</span>
                                <span class="acct-quota-pct${pct === null ? ' is-unknown' : vis.showHankoAlert ? ' is-danger' : vis.barTone === 'is-warn' ? ' is-warn' : ''}">${esc(value)}</span>
                            </span>
                        </div>`;
                    }).join('');
                resetHtml = `<div class="acct-pools">${poolRows}</div>`;
            }

            const isExternalProvider = snap.provider === 'codex' || snap.provider === 'claude-code';
            const statusTag = snap.isActive
                ? `<span class="acct-tag-active" ${richTipAttrs(
                      `acct-status-${acctKey}`,
                      tBi('Active Account', '当前在线账号'),
                      isExternalProvider
                          ? tBi('Detected via local CLI telemetry.', '通过本机 CLI 遥测检测到。')
                          : tBi('Signed in to Antigravity.', '当前登录的账号。'),
                  )}>${tBiHtml('Active', '在线')}</span>`
                : `<span class="acct-tag-cached" ${richTipAttrs(
                      `acct-status-${acctKey}`,
                      tBi('Cached Account', '已缓存账号'),
                      tBi('Saved locally at last sign-in.', '上次登录时保存在本机的记录。'),
                      snap.lastSeen ? tBi(`Last seen: ${snap.lastSeen}`, `上次同步：${snap.lastSeen}`) : undefined,
                  )} tabindex="0">${tBiHtml('Cached', '已缓存')}</span>`;

            const isCachedAccountReady = !snap.isActive && hasReadyPoolInSnapshot(snap, nowMs);
            const readyTag = isCachedAccountReady
                ? `<span class="acct-tag-ready" ${richTipAttrs(
                      `acct-ready-${acctKey}`,
                      tBi('Quota Reset', '配额已重置'),
                      tBi('At least one model pool passed its reset time. Switch to this account to refresh live readings.', '至少一个模型池已到重置时间，切换到该账号可刷新实时配额。'),
                  )} tabindex="0">${tBiHtml('Quota reset', '配额已重置')}</span>`
                : '';

            const deleteAttrs = privacyMasked
                ? `data-account-handle="${esc(opaqueHandle)}"`
                : `data-account-handle="${esc(snap.accountHandle || snap.email)}"`;
            const deleteLink = !snap.isActive
                ? `<button type="button" class="acct-delete-link acct-delete-btn" ${deleteAttrs} ${richTipAttrs(
                      `acct-delete-${acctKey}`,
                      tBi('Remove Cached Account', '移除缓存账号'),
                      tBi('Only removes this local snapshot. Your account stays signed in.', '仅移除本机记录，不会退出账号。'),
                  )}>${tBiHtml('Remove local record', '移除本机记录')}</button>`
                : '';

            const dedupedCredits =
                snap.credits && snap.credits.length > 0
                    ? currentAICredits(
                          snap.credits.map((c) => ({
                              creditType: c.creditType,
                              creditAmount: c.creditAmount,
                              minimumCreditAmountForUsage: 0,
                          })),
                      )
                    : [];
            const creditsChips = dedupedCredits
                .map((c) => {
                    const labelHtml = formatCreditLabelHtml(
                        privacyMasked ? maskAccountText(c.creditType) : c.creditType,
                    );
                    const valueHtml =
                        c.creditAmount !== null
                            ? `<b>${formatNumber(c.creditAmount)}</b>`
                            : `<span class="acct-credit-unknown">${tBiHtml('Not reported', '未上报')}</span>`;
                    return `<span class="acct-credit-chip"><span>${labelHtml}</span> ${valueHtml}</span>`;
                })
                .join('');
            const creditsRow = creditsChips ? `<div class="acct-credits">${creditsChips}</div>` : '';

            const billingDay =
                (snap.accountHandle ? billingDays[snap.accountHandle] : undefined) ??
                billingDays[snap.email] ??
                0;
            let expiryChip = '';
            if (billingDay >= 1 && billingDay <= 31) {
                const daysLeft = getDaysUntilBillingDay(billingDay);
                const expiryTip = richTipAttrs(
                    `acct-expiry-${acctKey}`,
                    tBi('Monthly credit reminder', '每月积分提醒日'),
                    tBi(`Local billing day reminder (day ${billingDay}). Edit in Quotas.`,
                        `按本机账单日（每月 ${billingDay} 日）提醒，可在配额页修改。`),
                );
                if (daysLeft !== null) {
                    expiryChip = `<span class="acct-credit-chip acct-expiry-chip${daysLeft === 0 ? ' is-today' : ''}" ${expiryTip} tabindex="0">${creditReminderHtml(daysLeft)}</span>`;
                }
            }
            const expiryRow = expiryChip ? `<div class="acct-credits">${expiryChip}</div>` : '';

            let quotaCapRow = '';
            const canLookupEstimatorDirectly = Boolean(
                options?.quotaCapEstimator &&
                    (!privacyMasked ||
                        (!snap.quotaCapsByPool &&
                            snap.email.includes('@') &&
                            snap.email !== '****@redacted')),
            );
            const summaryAcct = (options?.quotaCapSummary?.account || '').trim().toLowerCase();
            const snapEmailLower = (snap.email || '').trim().toLowerCase();
            const snapHandleLower = (snap.accountHandle || '').trim().toLowerCase();
            const snapMatchesSummary = Boolean(
                options?.quotaCapSummary &&
                    summaryAcct &&
                    ((snapEmailLower &&
                        snapEmailLower !== '****@redacted' &&
                        snapEmailLower === summaryAcct) ||
                        (snapHandleLower && snapHandleLower === summaryAcct) ||
                        (summaryAcct === 'default' && snap.isActive)),
            );
            const acctCapSummary =
                snapMatchesSummary && options?.quotaCapSummary
                    ? options.quotaCapSummary
                    : canLookupEstimatorDirectly && options?.quotaCapEstimator
                      ? buildQuotaCapUiSummary(options.quotaCapEstimator, {
                            account: snap.email || snap.accountHandle || 'default',
                            displayCurrency: options.displayCurrency,
                            quotaWindowMode: options.quotaWindowMode,
                            quotaDirectionMode: options.quotaDirectionMode,
                            privacyMask: privacyMasked,
                        })
                      : null;
            const capChipItems: string[] = [];
            if (acctCapSummary) {
                const displayCaps = privacyMasked
                    ? maskQuotaCapOutput(acctCapSummary)
                    : acctCapSummary;
                for (const p of Object.values(displayCaps.pools)) {
                    if (p.primary.projection.isEstimated) {
                        capChipItems.push(
                            `<span class="acct-credit-chip acct-quota-cap-chip" data-acct-quota-pool="${esc(p.pool)}"><span>${esc(p.label)} (${esc(p.primaryWindow)})</span> <b>${esc(p.primary.compactValueText)}</b></span>`,
                        );
                    }
                }
            }
            if (capChipItems.length === 0 && snap.quotaCapsByPool) {
                const chips = privacyMasked
                    ? maskQuotaChipOutput(snap.quotaCapsByPool)
                    : snap.quotaCapsByPool;
                for (const [poolName, valText] of Object.entries(chips ?? {})) {
                    if (valText) {
                        const cleanKey = poolName.trim().toLowerCase();
                        const displayLabel =
                            cleanKey === 'gemini'
                                ? 'Gemini'
                                : cleanKey === 'premium'
                                  ? 'Claude / GPT'
                                  : poolName;
                        capChipItems.push(
                            `<span class="acct-credit-chip acct-quota-cap-chip" data-acct-quota-pool="${esc(poolName)}"><span>${esc(displayLabel)}</span> <b>${esc(valText)}</b></span>`,
                        );
                    }
                }
            }
            if (capChipItems.length > 0) {
                quotaCapRow = `<div class="acct-credits acct-quota-caps" data-acct-quota-caps="true">${tBiHtml('Estimated quota value, not a balance', '配额估算，非余额')}${capChipItems.join('')}</div>`;
            }

            const isHashedEmail = isHashedAcctEmail(snap.email);
            const displayedName = privacyMasked && !isExternalProvider
                ? `${tReg('privacy.maskedToken')} #${si + 1}`
                : snap.name || (isHashedEmail ? shortHashedAcctLabel(snap.email) : '—');
            const displayedEmail = privacyMasked && !isExternalProvider
                ? (isHashedEmail ? tReg('privacy.maskedToken') : (snap.email?.trim() ? maskAccountText(snap.email) : tReg('privacy.maskedToken')))
                : (isHashedEmail ? tBi('Sign in once to show Google email', '登录一次即可显示邮箱') : snap.email);

            return `<div class="acct-card${isCachedAccountReady ? ' is-ready' : ''}"${snap.provider ? ` data-acct-provider="${esc(snap.provider)}"` : ''}>
            <div class="acct-indicator ${indicatorClass}${isCachedAccountReady ? ' acct-indicator-ready' : ''}"></div>
            <div class="acct-identity">
                <span class="acct-name">${esc(displayedName)} ${statusTag}${readyTag ? ` ${readyTag}` : ''}${deleteLink ? ` ${deleteLink}` : ''}</span>
                <span class="acct-email">${esc(displayedEmail)}</span>
                <span class="acct-plan ${planClass}">${planLabelHtml}</span>
                ${creditsRow}
                ${expiryRow}
                ${quotaCapRow}
            </div>
            ${resetHtml}
        </div>`;
        })
        .join('');

    const privacyToggleBtn = `<button type="button" class="acct-privacy-toggle${privacyMasked ? ' is-masked' : ''}" data-action="togglePrivacyMask" aria-pressed="${privacyMasked ? 'true' : 'false'}" ${richTipAttrs(
        'acct-privacy-toggle',
        privacyMasked ? tBi('Reveal Account Info', '显示账号信息') : tBi('Mask Account Info', '隐藏账号信息'),
        privacyMasked
            ? tBi('Show real account names and emails in this panel.', '在面板中显示真实账号名称和邮箱。')
            : tBi('Hide account names and emails for screen sharing.', '隐藏账号名称和邮箱，方便录屏或分享。'),
    )}>${ICON.shield} <span>${privacyMasked ? tBiHtml('Reveal', '显示') : tBiHtml('Mask', '隐藏')}</span></button>`;

    return `<div class="acct-panel"><div class="acct-panel-header">${ICON.user} <span>${tBiHtml('Account Status', '账号状态')}</span> <span class="acct-panel-count">(${sorted.length})</span>${privacyToggleBtn}</div>${cards}</div>`;
}

export function getAccountPopoverStyles(): string {
    return `
    .acct-panel { overflow-wrap:anywhere; background:var(--ed-surface); font-size:13px; color:var(--ed-ink); font-variant-numeric:tabular-nums; }
    .acct-panel-header,.acct-panel :is(.acct-card,.acct-name,.acct-credits,.acct-pool-row,.acct-pool-models,.acct-quota-wrap,.acct-credit-chip) {
        display:flex; flex-wrap:wrap; align-items:center; gap:6px; min-width:0;
    }
    .acct-panel-header { position:sticky; top:0; z-index:1; padding:8px; background:var(--ed-surface); font-size:15px; font-weight:600; }
    .acct-panel-header svg,.acct-pool-more { color:var(--ed-highlight); }
    .acct-privacy-toggle { margin-inline-start:auto; display:inline-flex; align-items:center; gap:5px; padding:3px 9px; min-height:26px; font:inherit; font-size:12px; font-weight:550; color:var(--ed-ink-secondary); background:var(--ed-surface-well); border:1px solid var(--ed-border); border-radius:var(--ed-radius-sm, 6px); cursor:pointer; }
    .acct-privacy-toggle:hover { color:var(--ed-ink); background:var(--ed-soft); border-color:var(--ed-accent); }
    .acct-privacy-toggle.is-masked { color:var(--ed-accent-text); border-color:var(--ed-accent); }
    .acct-panel .acct-card { align-items:start; padding:14px 8px; border-top:1px solid var(--ed-border); gap:10px; }
    .acct-indicator { width:8px; height:8px; border-radius:50%; margin-top:6px; background:var(--ed-ink-muted); }
    .acct-indicator-active { background:var(--ed-good); }
    .acct-indicator-ready { background:var(--ed-good); box-shadow:0 0 0 3px var(--ed-good-soft, rgba(46,160,67,0.18)); }
    .acct-card.is-ready { background:color-mix(in srgb, var(--ed-good) 5%, var(--ed-surface)); }
    .acct-tag-ready { display:inline-flex; align-items:center; padding:1px 6px; border-radius:999px; font-size:11px; font-weight:600; color:var(--ed-good-text, var(--ed-good)); background:var(--ed-good-soft, rgba(46,160,67,0.15)); border:1px solid color-mix(in srgb, var(--ed-good) 35%, transparent); }
    .acct-panel .acct-reset-countdown-ready { color:var(--ed-good-text, var(--ed-good)); font-weight:600; }
    .acct-panel .acct-identity,.acct-pools { display:grid; align-content:start; min-width:0; gap:5px; }
    .acct-panel .acct-identity { flex:1 1 180px; }
    .acct-panel .acct-pools { flex:2 1 360px; }
    .acct-name,.acct-quota-pct,.acct-credit-chip b { font-weight:650; }
    .acct-email,.acct-panel-count,.acct-credit-chip,.acct-pool-model,.acct-reset-countdown { font-size:12px; color:var(--ed-ink-secondary); }
    .acct-plan,.acct-credit-chip,.acct-pool-model { padding:2px 6px; border-radius:var(--ed-radius-xs); background:var(--ed-surface-well); max-width:100%; }
    .acct-plan { justify-self:start; font-size:12px; }
    .acct-panel .acct-pool-models { flex:1 1 160px; }
    .acct-panel .acct-pool-model { max-width:100%; }
    .acct-pool-more,.acct-delete-link { cursor:pointer; min-height:var(--ed-control-height); }
    .acct-delete-link { font:inherit; font-weight:500; border:0; background:none; }
    .acct-pool-row + .acct-pool-row { border-top:1px solid var(--ed-border); padding-top:6px; }
    .acct-panel .acct-reset-countdown-warn,.acct-panel .acct-quota-pct.is-warn { color:var(--ed-warn-text); }
    .acct-panel .acct-delete-link,.acct-panel .acct-quota-pct.is-danger,.acct-panel .acct-expiry-chip.is-today { color:var(--ed-danger-text); }
    .acct-panel .acct-quota-pct.is-unknown,.acct-panel .acct-credit-unknown { color:var(--ed-unknown); }
    .acct-quota-bar { width:64px; height:7px; background:var(--ed-track); border-radius:7px; overflow:hidden; }
    .acct-panel .acct-quota-bar:empty { outline:1px dashed var(--ed-unknown); outline-offset:-1px; }
    [data-a11y-pattern=true] .acct-quota-pct.is-warn { text-decoration:underline dashed; }
    [data-a11y-pattern=true] .acct-quota-pct.is-danger { text-decoration:underline double; }
    .acct-quota-fill { display:block; height:100%; }
    .acct-quota-wrap { max-width:100%; font-size:12px; }
    .acct-quota-pct { font-size:14px; }
    @media(max-width:620px) { .acct-panel .acct-pool-models { flex-basis:100%; } }
    @media(forced-colors:active) {
        .acct-quota-bar,#slot-models .quota-bar-wrap { forced-color-adjust:none; background:Canvas; outline:1px solid CanvasText; }
        .acct-quota-fill,#slot-models .quota-bar { background:Highlight!important; }
        .acct-panel .acct-quota-bar:empty { outline:1px dashed CanvasText; }
        .acct-quota-pct.is-warn { text-decoration:underline dashed; }
        .acct-quota-pct.is-danger { text-decoration:underline double; }
    }
    `;
}
