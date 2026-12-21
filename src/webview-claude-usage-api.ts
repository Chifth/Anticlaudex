// ─── Claude Code usage API: consent UI (settings + overview card) ────────────
// Server-rendered fragments shared by the Settings tab and the Overview
// Claude Code card. The consent dialog itself is opened by the webview client
// (`webview-main.ts`), which clones `<template data-claude-usage-api-consent>`
// into `document.body` so periodic re-renders never close it.

import { escapeHtml } from './i18n-core';
import { esc } from './webview-helpers';
import type { ClaudeUsageApiState, ClaudeUsageApiStatus } from './providers/types';

export function claudeUsageApiStateLabel(state: ClaudeUsageApiState): string {
    switch (state) {
        case 'disabled': return 'Off';
        case 'pending': return 'Starting…';
        case 'ok': return 'Live';
        case 'no-token': return 'No Claude Code sign-in found';
        case 'token-expired': return 'Waiting for Claude Code to refresh sign-in';
        case 'unauthorized': return 'Token rejected (401/403)';
        case 'rate-limited': return 'Rate limited, retrying later';
        case 'unsupported': return 'Not supported on macOS (Keychain)';
        case 'error':
        default: return 'Request failed, retrying later';
    }
}

function pillClass(enabled: boolean, state: ClaudeUsageApiState): string {
    if (!enabled) { return 'stg-status-pill'; }
    if (state === 'ok') { return 'stg-status-pill is-uptodate'; }
    if (state === 'pending' || state === 'token-expired' || state === 'rate-limited') { return 'stg-status-pill is-inactive'; }
    return 'stg-status-pill is-error';
}

export function formatAgoShort(ms: number | null | undefined, now: number): string {
    if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) { return ''; }
    const sec = Math.max(0, Math.round((now - ms) / 1000));
    if (sec < 60) { return 'just now'; }
    const min = Math.round(sec / 60);
    if (min < 60) { return `${min}m ago`; }
    const h = Math.round(min / 60);
    if (h < 48) { return `${h}h ago`; }
    return `${Math.round(h / 24)}d ago`;
}

/** Risk explanation, shared by the settings disclosure and the consent dialog. */
export function buildClaudeUsageApiRisksHtml(): string {
    const items: string[] = [
        'The plugin reads the OAuth access token that Claude Code saved in ~/.claude/.credentials.json. It is the same sign-in Claude Code uses for chats: besides reading limits it can send model requests billed to your subscription (scope user:inference) until it expires, usually within a few hours.',
        'Anticlaudex only reads it: it sends the token solely to https://api.anthropic.com/api/oauth/usage (one GET about every 2 minutes), never stores, logs or refreshes it, and never touches the long-lived refresh token.',
        'The endpoint is undocumented and may change or stop working at any time. Anthropic\'s terms may not cover using Claude Code\'s sign-in from another tool; enable it only if you accept that.',
        'Any other extension or program running as your user can already read the same file; this option does not change that, but it adds one more process that handles the token.',
        'Not available on macOS, where Claude Code keeps the token in the Keychain. You can turn it off at any time; live values are discarded immediately.',
    ];
    return `<ul class="cua-risks">${items.map(en => `<li>${escapeHtml(en)}</li>`).join('')}</ul>`;
}

/** Hidden consent dialog template; the client clones it into `document.body`. */
export function buildClaudeUsageApiConsentTemplateHtml(): string {
    return `<template data-claude-usage-api-consent>
        <dialog class="cua-dialog" aria-labelledby="cuaDialogTitle">
            <form method="dialog" class="cua-dialog-body">
                <h3 id="cuaDialogTitle">${'Auto-refresh Claude Code limits?'}</h3>
                <p>${'Claude Code only updates its 5h / 7d limits when you open “View usage”. Anticlaudex can instead ask Anthropic for them directly, using your Claude Code sign-in. Please read before enabling:'}</p>
                ${buildClaudeUsageApiRisksHtml()}
                <div class="cua-dialog-actions">
                    <button type="submit" value="cancel" class="action-btn" data-cua-cancel autofocus>${'Keep off'}</button>
                    <button type="submit" value="confirm" class="action-btn stg-btn-primary" data-cua-confirm>${'I understand, enable'}</button>
                </div>
            </form>
        </dialog>
    </template>`;
}

/** Settings → External Providers row. */
export function buildClaudeUsageApiSettingsHtml(
    enabled: boolean,
    status: ClaudeUsageApiStatus | null | undefined,
    claudeEnabled: boolean,
    now: number = Date.now(),
): string {
    const state: ClaudeUsageApiState = enabled ? (status?.state && status.state !== 'disabled' ? status.state : 'pending') : 'disabled';
    const ago = enabled && state === 'ok' ? formatAgoShort(status?.lastSuccessAtMs, now) : '';
    const pillText = claudeUsageApiStateLabel(state) + (ago ? ` · ${ago}` : '');
    return `<div class="setting-row" id="claudeUsageApiRow" data-claude-usage-api-enabled="${enabled ? 'true' : 'false'}">
        <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center;">
            <label>${'Auto-refresh Claude Code limits via Anthropic API (opt-in)'}</label>
            <span class="${pillClass(enabled, state)}" id="claudeUsageApiStatusPill">${esc(pillText)}</span>
        </div>
        <p class="stg-hint-note">${'Use this when you work in the Claude Code IDE extension: it never runs the statusLine bridge, and its cached limits refresh only when you open “View usage”. Off by default because it uses your Claude Code sign-in token.'}</p>
        <div class="storage-actions" style="margin-top:8px;">
            <button type="button" class="action-btn stg-btn-primary" data-action="claudeUsageApiConsent" data-cua-when="off"${enabled ? ' hidden' : ''}${claudeEnabled ? '' : ' disabled'}>
                <span>${'Enable…'}</span>
            </button>
            <button type="button" class="action-btn" data-action="claudeUsageApiDisable" data-cua-when="on"${enabled ? '' : ' hidden'}>
                <span>${'Turn off'}</span>
            </button>
            <span id="claudeUsageApiFeedback" class="threshold-feedback" role="status"></span>
        </div>
        <details class="stg-guide-details" id="claudeUsageApiRisks">
            <summary>${'What are the risks?'}</summary>
            ${buildClaudeUsageApiRisksHtml()}
        </details>
        ${buildClaudeUsageApiConsentTemplateHtml()}
    </div>`;
}

/**
 * Footer meta item for the Overview Claude Code card: limit freshness plus an
 * entry point to the consent dialog (when off) or the live API state (when on).
 */
export function buildClaudeUsageApiCardMetaHtml(
    status: ClaudeUsageApiStatus | null | undefined,
    quotaUpdatedAtMs: number | null | undefined,
    now: number = Date.now(),
): string {
    const enabled = status?.enabled === true;
    const ago = formatAgoShort(quotaUpdatedAtMs, now);
    const parts: string[] = [];
    if (ago) {
        parts.push(`<span>${'Limits'} <b>${esc(ago)}</b></span>`);
    }
    if (enabled) {
        const state = status?.state ?? 'pending';
        if (state !== 'ok') {
            parts.push(`<span class="ov-prov-meta-muted" title="${esc(status?.detail ?? '')}">API: ${esc(claudeUsageApiStateLabel(state))}</span>`);
        } else {
            parts.push(`<span class="ov-prov-meta-muted">API ✓</span>`);
        }
    } else {
        parts.push(`<button type="button" class="cua-card-btn" data-action="claudeUsageApiConsent" title="${esc('Refresh 5h/7d limits automatically (opt-in, read the risks first)')}">${'Auto-refresh…'}</button>`);
        parts.push(buildClaudeUsageApiConsentTemplateHtml());
    }
    return parts.join('');
}

export const CLAUDE_USAGE_API_STYLES = `
        body .cua-risks { margin: 6px 0 0; padding-inline-start: 18px; display: grid; gap: 6px; font-size: 12px; line-height: 1.45; color: var(--ed-ink); }
        body .cua-dialog { max-width: min(560px, 94vw); padding: 0; border: 1px solid var(--ed-warn-border, var(--ed-border)); border-radius: var(--ed-radius-lg, 10px); background: var(--ed-surface); color: var(--ed-ink); box-shadow: var(--ed-shadow-popover, 0 12px 32px rgb(0 0 0 / .3)); }
        body .cua-dialog::backdrop { background: rgb(0 0 0 / .45); }
        body .cua-dialog-body { display: grid; gap: 10px; padding: 16px 18px; max-height: 86vh; overflow: auto; }
        body .cua-dialog-body h3 { margin: 0; font-size: 15px; }
        body .cua-dialog-body p { margin: 0; font-size: 12.5px; line-height: 1.5; }
        body .cua-dialog-body .cua-risks { padding: 10px 12px 10px 28px; border-radius: var(--ed-radius-sm, 6px); background: var(--ed-warn-soft, var(--ed-surface-well)); border: 1px solid var(--ed-warn-border, var(--ed-border)); }
        body .cua-dialog-actions { display: flex; justify-content: flex-end; gap: 8px; flex-wrap: wrap; }
        body .cua-card-btn { font: inherit; font-size: inherit; padding: 0; border: 0; background: none; color: var(--ed-accent-text, var(--ed-accent)); cursor: pointer; text-decoration: underline; text-underline-offset: 2px; }
        body .cua-card-btn:focus-visible { outline: 2px solid var(--ed-accent); outline-offset: 2px; border-radius: 2px; }
`;
