// ─── About Tab Content Builder ───────────────────────────────────────────────
// Streamlined About utility view: single-source version, update checks, 7-tab
// navigation, objective compliance summary, community credits, and disclaimer.

import { resolveRuntimeVersion } from './core/version';
import { getCopyRegister, tRegHtml, type CopyRegister } from './i18n-core';
import { buildUpdateStatusPillHtml, getSettingsTabStyles, type UpdateStatusView } from './webview-settings-tab';
import { ICON } from './webview-icons';
import { esc, richTipAttrs } from './webview-helpers';

export interface AboutTabOptions {
    surface?: 'ide' | 'app-sidecar' | 'app';
    updateStatus?: UpdateStatusView | null;
    now?: number;
    copyRegister?: CopyRegister;
}

const AGENTS_INSTALL_PROMPT_EN =
    'Read AGENTS.md in https://github.com/Chifth/Anticlaudex and install/upgrade Anticlaudex.';

function aboutTip(key: string, title: string, body: string): string {
    return richTipAttrs({ key, title, body, leadingSpace: true });
}

function getFeatureRows(register: CopyRegister): string {
    const tech = register === 'technical';
    const rows = [
        ['overview', tech
            ? 'Live AI provider cards (Antigravity Gemini & Claude, Codex, Claude Code), 7-day stacked activity, and compact multi-provider quotas.'
            : 'Monitor Antigravity, Codex, and Claude Code quotas, context windows, first-token wait, cache hit %, compactions, and 7-day usage in one view.'],
        ['requests', tech
            ? 'Unified multi-AI request ledger with TTFT, decode speed, cache reuse, retries, and 5-stage request waterfall.'
            : 'Inspect every request across Antigravity, Codex, and Claude Code with timing, cache reuse, and cost estimates.'],
        ['sessions', 'Browse active and historical conversations, parallel subagents, tool usage, and context growth across providers.'],
        ['context', 'Inspect context composition, largest items, compaction history, and per-request context usage over time.'],
        ['usage', 'Unified Usage & Cost dashboard combining Antigravity, Codex, and Claude Code daily usage, heatmaps, exports, and model pricing.'],
        ['quotas', 'Compare 5-hour and 7-day limits, reset countdowns, runway estimates, and quick-connect setup for all providers.'],
        ['settings', 'Configure theme, currency, alerts, Codex / Claude Code scanners, global rules, and GitHub release update checks.'],
    ] as const;
    return rows.map(([tab, desc]) => `
        <button type="button" class="about-card" data-navigate-tab="${tab}">
            <span class="about-card-title">${tRegHtml(`nav.${tab}`, undefined, register)}</span>
            <span class="about-card-desc">${esc(desc)}</span>
        </button>`).join('');
}

const ACK_PROJECTS_CATALOG = [
    ['AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor', 'https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor', 'Upstream Antigravity context & telemetry foundation.'],
    ['dimitr-io/antigravity-desktop-context', 'https://github.com/dimitr-io/antigravity-desktop-context', 'AUX_PANE workflow, dot-matrix & /context report ideas.'],
    ['benedictusrey/Antigravity-Monitor', 'https://github.com/benedictusrey/Antigravity-Monitor', 'Quota visualization reference.'],
    ['elviscjn-cjn/antigravity-context-viewer', 'https://github.com/elviscjn-cjn/antigravity-context-viewer', 'Desktop telemetry UX & turn/cache visualization.'],
    ['yuhuan-dev/antigravity-usage-monitor', 'https://github.com/yuhuan-dev/antigravity-usage-monitor', 'Zero-dep Sidecar & Lock to Main Agent concept.'],
] as const;

export function buildAboutTabContent(version = resolveRuntimeVersion(), options?: AboutTabOptions): string {
    const register: CopyRegister = options?.copyRegister ?? getCopyRegister();
    const normalizedVersion = typeof version === 'string' && version.trim() ? version.trim() : resolveRuntimeVersion();
    const versionTag = normalizedVersion.startsWith('v') ? normalizedVersion : `v${normalizedVersion}`;
    const { pillHtml } = buildUpdateStatusPillHtml(normalizedVersion, options?.updateStatus, 'about');

    const hero = `
    <header class="about-hero">
        <div class="about-hero-heading">
            ${ICON.brandLogoLg}
            <h2 class="about-hero-title">Anticlaudex</h2>
            <span class="about-version-pill">${esc(versionTag)}</span>
            ${pillHtml}
            <button type="button" class="about-action-btn" data-navigate-tab="updates">Version &amp; Updates</button>
        </div>
        <p class="about-hero-subtitle">Unified context window, token cost, and 5h/7d quota monitor for Antigravity (Gemini &amp; Claude), Codex (ChatGPT), and Claude Code.</p>
        <div class="about-platform-chips" role="group" aria-label="Supported providers and hosts">
            <span class="about-platform-chip about-platform-active" role="status"${aboutTip('about-platform-ide', 'Antigravity IDE (VSIX)', 'Full VSIX dashboard, status bar multi-provider indicators, hover quick-actions, and context transfer.')}><span>Antigravity IDE</span></span>
            <span class="about-platform-chip about-platform-active" role="status"${aboutTip('about-platform-codex', 'Codex (ChatGPT)', 'Reads ~/.codex rollouts for live context fill, 5h/7d quotas, cache sizes, requests, and API cost estimates.')}><span>Codex (ChatGPT)</span></span>
            <span class="about-platform-chip about-platform-active" role="status"${aboutTip('about-platform-claude', 'Claude Code', 'Reads ~/.claude sessions and optional statusLine bridge for compact-aware context fill, 5h/7d limits, and costs.')}><span>Claude Code</span></span>
            <span class="about-platform-chip about-platform-active" role="status"${aboutTip('about-platform-app', 'Antigravity App (Sidecar)', 'Compatible with the official Antigravity App Desktop Sidecar API.')}><span>Antigravity App (Sidecar)</span></span>
        </div>
        <p class="about-platform-note">All monitoring runs locally using your IDE language service and local ~/.claude / ~/.codex session files.</p>
    </header>`;

    const agentPromptSection = `
    <section class="about-section" data-about-agent-prompt="true">
        <h3 class="about-section-title">${ICON.copy} <span>Install or upgrade with an AI agent</span></h3>
        <div class="about-info-box">
            <p>Send this prompt to your AI agent to check releases and update from GitHub with SHA-256 verification.</p>
            <code class="about-agent-prompt-code" id="aboutAgentsOneLinerCode">${esc(AGENTS_INSTALL_PROMPT_EN)}</code>
            <div>
                <button type="button" class="about-action-btn" data-action="copyAgentsInstallPrompt" data-copy-en="${esc(AGENTS_INSTALL_PROMPT_EN)}">${ICON.copy} <span>Copy Prompt</span></button>
            </div>
        </div>
    </section>`;

    const nav = `
    <section class="about-section">
        <h3 class="about-section-title">${ICON.windows} <span>Views</span></h3>
        <div class="about-cards">${getFeatureRows(register)}</div>
    </section>`;

    const compliance = `
    <section class="about-section" data-about-compliance="true">
        <h3 class="about-section-title">${ICON.shield} <span>Data, Privacy &amp; Links</span></h3>
        <div class="about-info-box about-info-compat">
            <p>Anticlaudex reads local session telemetry without intercepting traffic, modifying host binaries (app.asar), sending prompts, or uploading telemetry. Release checks query GitHub Releases (Chifth/Anticlaudex).</p>
            <div style="display:flex;flex-wrap:wrap;gap:12px;">
                <a class="about-github-link" data-action="openExternalUrl" data-url="https://github.com/Chifth/Anticlaudex" href="https://github.com/Chifth/Anticlaudex" target="_blank" rel="noopener noreferrer">${ICON.externalLink} <span>GitHub (Chifth/Anticlaudex)</span></a>
                <a class="about-github-link" data-action="openExternalUrl" data-url="https://open-vsx.org/extension/chifty/anticlaudex" href="https://open-vsx.org/extension/chifty/anticlaudex" target="_blank" rel="noopener noreferrer">${ICON.externalLink} <span>Open VSX</span></a>
            </div>
        </div>
    </section>`;

    const ackItems = ACK_PROJECTS_CATALOG.map(([label, href, desc]) =>
        `<li class="about-ack-item"><a class="about-ack-link" data-action="openExternalUrl" data-url="${esc(href)}" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a> — <span class="about-ack-desc">${esc(desc)}</span></li>`
    ).join('');

    const acknowledgments = `
    <details class="about-section about-acks usage-fold" id="aboutCredits">
        <summary>${ICON.heart} <span>Acknowledgments</span></summary>
        <div class="about-info-box about-info-acks">
            <p>Built on top of open-source Antigravity community work and telemetry research.</p>
            <ul class="about-ack-list">${ackItems}</ul>
        </div>
    </details>`;

    const disclaimer = `
    <section class="about-section about-section-disclaimer">
        <h3 class="about-section-title">${ICON.shield} <span>Disclaimer</span></h3>
        <div class="about-info-box about-info-disclaimer">
            <p><strong class="about-disclaimer-lead">Independent community extension, not affiliated with Google, Anthropic, or OpenAI.</strong> API reference costs are estimates based on public per-1M token rates; see your provider dashboard for actual billing.</p>
        </div>
    </section>`;

    return `<div class="about-page">${hero}${nav}${compliance}${disclaimer}${agentPromptSection}${acknowledgments}</div>`;
}

// ─── Styles ──────────────────────────────────────────────────────────────────

export function getAboutTabStyles(): string {
    // The two utility views share the same stylesheet slot in the panel shell.
    return `${getSettingsTabStyles()}
.about-page {
    display: flex;
    flex-direction: column;
    color: var(--ed-ink);
    overflow-wrap: anywhere;
    line-height: 1.5;
}
#tab-about :is(.about-hero,.about-section) { min-width: 0; }
#tab-about .about-hero, #aboutCredits { grid-column: 1 / -1; }
.about-hero-heading, .about-platform-chips, .about-section-title, .about-github-link {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px 12px;
}
.about-hero-title { font-size: 1.25rem; margin: 0; }
.about-version-pill { color: var(--ed-highlight); font-size: 1.25rem; font-weight: 700; }
.about-hero-heading .about-action-btn { margin-inline-start: auto; }
.about-hero-subtitle, .about-platform-note, .about-info-box p { margin: 6px 0; max-width: 75ch; }
.about-platform-chips { margin-top: 12px; }
.about-platform-chip, .about-platform-note, .about-ack-desc, .about-card-desc {
    color: var(--ed-ink-secondary);
    font-size: .8125rem;
}
.about-platform-active { font-weight: 600; }
.about-section-title { font-size: 1rem; margin: 0; }
.about-section-title svg { width: 16px; height: 16px; }
#tab-about .about-info-box { padding: 0; border: 0; background: transparent; }
#tab-about .about-cards {
    display: flex;
    flex-direction: column;
    gap: 0;
    margin-top: 8px;
    border-bottom: 1px solid var(--ed-border);
}
#tab-about .about-card {
    display: grid;
    grid-template-columns: minmax(100px,22%) 1fr 10px;
    gap: 12px;
    align-items: center;
    min-height: 44px;
    padding: 10px 6px;
    border: 0;
    border-top: 1px solid var(--ed-border);
    border-radius: 0;
    background: transparent;
    text-align: start;
    font: inherit;
    color: inherit;
    cursor: pointer;
}
.about-card-title { font-weight: 600; }
.about-card::after {
    content: '';
    width: 6px;
    height: 6px;
    border: solid currentColor;
    border-width: 1.5px 1.5px 0 0;
    transform: rotate(45deg);
}
#tab-about .about-card:is(:hover,:focus-visible) { background: var(--ed-soft); }
#tab-about :is(button,a,summary):focus-visible { outline: 2px solid var(--ed-focus); outline-offset: 1px; }
.about-agent-prompt-code {
    display: block;
    background: var(--ed-surface-well);
    margin-block: 8px;
    padding: 10px;
    white-space: pre-wrap;
    font-size: .8125rem;
}
.about-github-link, .about-ack-link { color: var(--ed-accent-text); text-decoration: underline; text-underline-offset: .2em; }
.about-github-link { width: fit-content; max-width: 100%; min-height: 32px; }
.about-ack-list { margin: 0; padding-inline-start: 18px; }
.about-ack-item { padding-block: 5px; }
@media(max-width: 560px) {
    #tab-about .about-card { grid-template-columns: 1fr 10px; gap: 3px 8px; }
    .about-card-desc { grid-column: 1; }
    .about-card::after { grid-area: 1 / 2 / 3; }
    .about-hero-heading .about-action-btn { margin-inline-start: 0; }
}
`;
}
