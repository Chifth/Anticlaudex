// ─── Cross-AI Roadmap & Plans Orchestrator Section (Sessions Tab) ────────────
// Shared server-rendered UI fragment for both Antigravity IDE WebView and
// Antigravity App Sidecar. Strictly CSP-safe (all dynamic text escaped with
// `esc()`), responsive down to 360px AUX_PANE width, zero external assets.

import * as path from 'path';
import { escapeHtml } from './i18n-core';
import { esc } from './webview-helpers';
import type { CliDetectionResult } from './providers/plan-cli-runner';
import {
    orchestratorProviderLabel,
    type OrchestratorProvider,
    type PlanDocument,
    type PlanRole,
    type PlanStatus,
    type ProviderQuotaRecommendation,
    type RoadmapSnapshot,
} from './providers/plan-orchestrator';

export interface PlansSectionRenderOptions {
    roadmapPlans?: RoadmapSnapshot | null;
    recommendations?: {
        planner?: readonly ProviderQuotaRecommendation[];
        implementer?: readonly ProviderQuotaRecommendation[];
        reviewer?: readonly ProviderQuotaRecommendation[];
    };
    cliStatuses?: readonly CliDetectionResult[] | null;
    cliRunnerEnabled?: boolean;
    /** Optional map from raw session ID (e.g. `claude:uuid`) to safe DOM handle (`s:...`). */
    sessionKeyByRawId?: Readonly<Record<string, string>>;
    privacyMasked?: boolean;
}

const ALL_PROVIDERS: readonly OrchestratorProvider[] = ['claude-code', 'antigravity', 'codex'];
const ALL_STATUSES: readonly PlanStatus[] = ['todo', 'in_progress', 'review', 'changes_requested', 'done', 'blocked'];

export function planStatusLabel(status: PlanStatus): string {
    switch (status) {
        case 'todo': return 'Queued';
        case 'in_progress': return 'In progress';
        case 'review': return 'In review';
        case 'changes_requested': return 'Changes req.';
        case 'done': return 'Done';
        case 'blocked': return 'Blocked';
    }
}

function providerShortLabel(provider: OrchestratorProvider): string {
    switch (provider) {
        case 'claude-code': return 'Claude';
        case 'antigravity': return 'Gemini';
        case 'codex': return 'Codex';
    }
}

function renderRoleSelect(
    domPlanId: string,
    mtimeMs: number,
    role: PlanRole,
    selected: OrchestratorProvider,
    displayTitle: string,
    masked: boolean,
): string {
    const label = role === 'planner'
        ? 'Planner'
        : role === 'implementer'
            ? 'Implementer'
            : 'Reviewer';
    const disabledAttr = masked ? ' disabled' : '';
    return `<label class="plans-role-field"><span>${esc(label)}</span>`
        + `<select data-action="assignPlanRole" data-plan-id="${esc(domPlanId)}" data-plan-mtime="${mtimeMs}" data-plan-role="${role}" aria-label="${esc(label)} for ${esc(displayTitle)}"${disabledAttr}>`
        + ALL_PROVIDERS.map(p => `<option value="${p}"${p === selected ? ' selected' : ''}>${esc(providerShortLabel(p))}</option>`).join('')
        + `</select></label>`;
}

function renderQuotaRoutingBar(options: PlansSectionRenderOptions): string {
    const implRecs = options.recommendations?.implementer ?? [];
    const revRecs = options.recommendations?.reviewer ?? [];
    if (!implRecs.length && !revRecs.length) { return ''; }
    const bestImpl = implRecs.find(r => r.recommended);
    const bestRev = revRecs.find(r => r.recommended);
    const byProv = new Map<OrchestratorProvider, ProviderQuotaRecommendation>();
    for (const r of [...implRecs, ...revRecs]) {
        if (!byProv.has(r.provider)) { byProv.set(r.provider, r); }
    }
    const chips = ALL_PROVIDERS.map((p) => {
        const rec = byProv.get(p);
        const fh = rec && rec.fiveHourRemainingPct !== null ? `${Math.round(rec.fiveHourRemainingPct)}%` : '—';
        const wk = rec && rec.weeklyRemainingPct !== null ? `${Math.round(rec.weeklyRemainingPct)}%` : '—';
        const isBestImpl = bestImpl?.provider === p;
        const isBestRev = bestRev?.provider === p;
        const tag = isBestImpl
            ? `<em class="plans-rec-tag">${'Best Impl'}</em>`
            : isBestRev
                ? `<em class="plans-rec-tag">${'Best Review'}</em>`
                : '';
        return `<div class="plans-quota-chip" data-provider="${p}">`
            + `<span class="sx-provider-badge" data-provider="${p}">${esc(orchestratorProviderLabel(p))}</span>`
            + `<span class="plans-quota-vals">5h <strong>${fh}</strong> · 7d <strong>${wk}</strong></span>${tag}</div>`;
    }).join('');
    return `<div class="plans-quota-bar" aria-label="${esc('Live provider quota routing')}">${chips}</div>`;
}

function renderCliChipStrip(cliStatuses: readonly CliDetectionResult[] | null | undefined, enabled: boolean): string {
    if (!cliStatuses?.length) { return ''; }
    const chips = cliStatuses.map((s) => {
        const stateText = s.available
            ? (s.version ? esc(s.version.slice(0, 24)) : esc('Ready'))
            : (s.statusNote ? esc(s.statusNote) : esc('Not in PATH'));
        return `<span class="plans-cli-chip${s.available ? ' is-ready' : ''}" data-provider="${s.provider}">`
            + `${esc(providerShortLabel(s.provider))} CLI: ${stateText}</span>`;
    }).join('');
    const modeLabel = enabled
        ? 'Phase 2 CLI: opt-in enabled'
        : 'Phase 2 CLI: preview only (1-click handoff active)';
    return `<div class="plans-cli-strip"><small>${modeLabel}</small>${chips}</div>`;
}

function renderPlanCard(
    plan: PlanDocument,
    planIndex: number,
    snapshot: RoadmapSnapshot,
    planById: ReadonlyMap<string, PlanDocument>,
    titleById: ReadonlyMap<string, string>,
    domIdByRealId: ReadonlyMap<string, string>,
    options: PlansSectionRenderOptions,
): string {
    const masked = Boolean(options.privacyMasked);
    const domPlanId = domIdByRealId.get(plan.id) ?? (masked ? `plan-${planIndex + 1}` : plan.id);
    const disabledAttr = masked ? ' disabled' : '';
    const displayTitle = masked ? `Plan ${planIndex + 1}` : plan.title;
    const pct = plan.totalCount > 0 ? Math.round((plan.doneCount / plan.totalCount) * 100) : (plan.status === 'done' ? 100 : 0);
    const parentPlan = plan.parentId ? planById.get(plan.parentId) : undefined;
    const childIds = snapshot.childrenByParentId[plan.id] ?? [];
    const safeSessionMap = options.sessionKeyByRawId ?? {};
    const hotlinks: string[] = [];

    if (plan.parentId) {
        const parentDomId = domIdByRealId.get(plan.parentId) ?? (masked ? 'plan-0' : plan.parentId);
        const parentLabel = masked
            ? (titleById.get(plan.parentId) || 'Parent plan')
            : (parentPlan?.title || plan.parentId);
        hotlinks.push(
            `<button type="button" class="sx-hotlink" data-plan-focus="${esc(parentDomId)}">↑ ${esc('Parent')}: ${esc(parentLabel)}</button>`,
        );
    }
    for (const cid of childIds.slice(0, 4)) {
        const child = planById.get(cid);
        const childDomId = domIdByRealId.get(cid) ?? (masked ? 'plan-0' : cid);
        const childLabel = masked
            ? (titleById.get(cid) || 'Child plan')
            : (child?.title || cid);
        hotlinks.push(
            `<button type="button" class="sx-hotlink" data-plan-focus="${esc(childDomId)}">↓ ${esc(childLabel)}</button>`,
        );
    }
    if (childIds.length > 4) {
        hotlinks.push(`<span class="plans-more-tag">+${childIds.length - 4}</span>`);
    }
    for (const depId of plan.dependsOn.slice(0, 3)) {
        const dep = planById.get(depId);
        const depDomId = domIdByRealId.get(depId) ?? (masked ? 'plan-0' : depId);
        const depLabel = masked
            ? (titleById.get(depId) || 'Dependency')
            : (dep?.id || depId);
        hotlinks.push(
            `<button type="button" class="sx-hotlink is-dep" data-plan-focus="${esc(depDomId)}">⇥ ${esc(depLabel)}</button>`,
        );
    }
    for (const role of ['planner', 'implementer', 'reviewer'] as const) {
        const rawSid = plan.linkedSessions[role];
        if (!rawSid) { continue; }
        const domKey = safeSessionMap[rawSid] ?? (/^s:[a-f0-9]{24}$/.test(rawSid) ? rawSid : '');
        if (domKey) {
            hotlinks.push(
                `<button type="button" class="sx-hotlink is-session" data-sx-open="${esc(domKey)}">⇄ ${esc(role)}</button>`,
            );
        }
    }

    const activeOwner: OrchestratorProvider = plan.status === 'review'
        ? plan.reviewer
        : (plan.status === 'todo' && !plan.doneCount ? plan.implementer : plan.implementer);

    const statusOptions = ALL_STATUSES.map(s =>
        `<option value="${s}"${s === plan.status ? ' selected' : ''}>${esc(planStatusLabel(s))}</option>`,
    ).join('');

    const checklistHtml = plan.checklist.length
        ? `<ul class="plans-checklist">${plan.checklist.map((item, j) => {
            const itemText = masked ? `Item ${j + 1}` : item.text;
            const textAttr = masked ? '' : ` data-plan-text="${esc(item.text)}"`;
            return `<li><label><input type="checkbox" data-action="togglePlanChecklistItem" data-plan-id="${esc(domPlanId)}" data-plan-line="${item.line}" data-plan-mtime="${plan.mtimeMs}"${textAttr}${item.checked ? ' checked' : ''}${disabledAttr}><span>${esc(itemText)}</span></label></li>`;
        }).join('')}</ul>`
        : `<small class="plans-muted">${'No checklist items yet.'}</small>`;

    const notesHtml = plan.reviewNotes.length
        ? `<div class="plans-notes"><strong>${'Review notes'} (${plan.openReviewCount} ${'open'})</strong><ul>${plan.reviewNotes.map((n, j) => {
            const authorText = masked ? 'reviewer' : n.author;
            const noteText = masked ? `Note ${j + 1}` : n.text;
            return `<li class="is-${n.severity}${n.resolved ? ' is-resolved' : ''}"><b>${esc(n.severity)}</b> <small>(${esc(authorText)})</small> ${esc(noteText)}</li>`;
        }).join('')}</ul></div>`
        : '';

    const primaryAction = plan.status === 'changes_requested'
        ? `<button type="button" class="action-btn plans-btn-primary" data-action="buildPlanHandoff" data-plan-id="${esc(domPlanId)}" data-plan-mode="fix"${disabledAttr}>${esc('Fix Notes')} → ${esc(providerShortLabel(plan.implementer))}</button>`
        : plan.status === 'review'
            ? `<button type="button" class="action-btn plans-btn-primary" data-action="buildPlanHandoff" data-plan-id="${esc(domPlanId)}" data-plan-mode="review"${disabledAttr}>${esc('Review')} → ${esc(providerShortLabel(plan.reviewer))}</button>`
            : `<button type="button" class="action-btn plans-btn-primary" data-action="buildPlanHandoff" data-plan-id="${esc(domPlanId)}" data-plan-mode="implement"${disabledAttr}>${esc('Implement')} → ${esc(providerShortLabel(plan.implementer))}</button>`;

    const warnBanner = plan.isMaxRoundsReached
        ? `<div class="plans-round-warn">${escapeHtml(`Max review rounds (${plan.maxRounds}) reached — escalate to ${orchestratorProviderLabel(plan.planner)}.`)}</div>`
        : '';

    const displayIdLabel = masked ? `plan-${planIndex + 1}` : plan.id;

    return `<article class="plans-item" id="plan-card-${esc(domPlanId)}" data-plan-card="${esc(domPlanId)}" data-plan-status="${plan.status}">
        <div class="plans-item-head">
            <div class="plans-item-title">
                <span class="sx-task-pill" data-task-status="${plan.status}">${esc(planStatusLabel(plan.status))}</span>
                <span class="sx-provider-badge" data-provider="${activeOwner}">${esc(providerShortLabel(activeOwner))}</span>
                <strong>${esc(displayTitle)}</strong>
                <small class="plans-item-id">${esc(displayIdLabel)} · ${'Round'} ${plan.round}/${plan.maxRounds}</small>
            </div>
            <div class="plans-item-progress" aria-label="${pct}%">
                <span>${plan.doneCount}/${plan.totalCount}</span>
                <i><b style="width:${pct}%"></b></i>
            </div>
        </div>
        ${hotlinks.length ? `<div class="sx-hotlinks">${hotlinks.join('')}</div>` : ''}
        ${warnBanner}
        <div class="plans-item-actions">
            ${primaryAction}
            <button type="button" class="action-btn" data-action="buildPlanHandoff" data-plan-id="${esc(domPlanId)}" data-plan-mode="review"${disabledAttr}>${esc('Review')}</button>
            <button type="button" class="action-btn" data-action="previewPlanCliCommand" data-plan-id="${esc(domPlanId)}" data-plan-mode="${plan.status === 'review' ? 'review' : (plan.status === 'changes_requested' ? 'fix' : 'implement')}"${disabledAttr}>${esc('CLI Preview')}</button>
            <button type="button" class="action-btn" data-action="openPlanFile" data-plan-id="${esc(domPlanId)}"${disabledAttr}>${esc('Open .md')}</button>
            <select class="plans-status-select" data-action="updatePlanStatus" data-plan-id="${esc(domPlanId)}" data-plan-mtime="${plan.mtimeMs}" aria-label="${esc('Status')}"${disabledAttr}>${statusOptions}</select>
        </div>
        <details class="plans-details"${plan.status === 'changes_requested' || plan.blockingReviewCount > 0 ? ' open' : ''}>
            <summary>${'Roles, checklist &amp; review notes'}</summary>
            <div class="plans-roles-row">
                ${renderRoleSelect(domPlanId, plan.mtimeMs, 'planner', plan.planner, displayTitle, masked)}
                ${renderRoleSelect(domPlanId, plan.mtimeMs, 'implementer', plan.implementer, displayTitle, masked)}
                ${renderRoleSelect(domPlanId, plan.mtimeMs, 'reviewer', plan.reviewer, displayTitle, masked)}
            </div>
            ${checklistHtml}
            ${notesHtml}
        </details>
    </article>`;
}

export function buildPlansOrchestratorSection(options: PlansSectionRenderOptions = {}): string {
    const snap = options.roadmapPlans;
    const quotaBar = renderQuotaRoutingBar(options);
    const cliStrip = renderCliChipStrip(options.cliStatuses, Boolean(options.cliRunnerEnabled));
    const displayDir = (!options.privacyMasked && snap?.plansDir && snap?.workspaceRoot)
        ? (path.relative(snap.workspaceRoot, snap.plansDir).replace(/\\/g, '/') || '.agents/plans')
        : '.agents/plans';

    const headerActions = `<div class="plans-head-actions">`
        + `<button type="button" class="action-btn" data-action="buildPlanHandoff" data-plan-mode="plan">${esc('Planner Prompt')}</button>`
        + `<button type="button" class="action-btn" data-action="createPlanScaffold">${esc('+ Plan')}</button>`
        + `<button type="button" class="action-btn" data-action="refreshPlans">${esc('Refresh')}</button>`
        + `</div>`;

    if (!snap || !snap.exists || snap.plans.length === 0) {
        return `<section id="plans-orchestrator-section" class="card plans-card" data-plans-orchestrator="true">
            <div class="plans-head">
                <div>
                    <h3>${'Cross-AI Plans &amp; Orchestrator'}</h3>
                    <small>${esc(displayDir)} · ${'Claude → Gemini → Codex workflow'}</small>
                </div>
                ${headerActions}
            </div>
            ${quotaBar}
            <div class="plans-empty">
                <p>${'No plan files found in .agents/plans/ yet. Initialize a starter roadmap and task plan to assign work across Claude Code, Gemini, and Codex with hotlinks to linked sessions.'}</p>
                <div class="plans-empty-actions">
                    <button type="button" class="action-btn plans-btn-primary" data-action="createPlanScaffold" data-init-roadmap="true">${'Init .agents/plans/'}</button>
                    <button type="button" class="action-btn" data-action="buildPlanHandoff" data-plan-mode="plan">${'Copy Roadmap Prompt'}</button>
                </div>
            </div>
            ${cliStrip}
            <div id="plansFeedback" class="plans-feedback" role="status" aria-live="polite"></div>
        </section>`;
    }

    const planById = new Map(snap.plans.map(p => [p.id, p]));
    const titleById = new Map(snap.plans.map((p, i) => [p.id, options.privacyMasked ? `Plan ${i + 1}` : p.title]));
    const domIdByRealId = new Map(snap.plans.map((p, i) => [p.id, options.privacyMasked ? `plan-${i + 1}` : p.id]));
    const sum = snap.summary;
    const filterPills: Array<[string, string, number]> = [
        ['all', 'All', sum.total],
        ['todo', planStatusLabel('todo'), sum.todo],
        ['in_progress', planStatusLabel('in_progress'), sum.inProgress],
        ['review', planStatusLabel('review'), sum.review],
        ['changes_requested', planStatusLabel('changes_requested'), sum.changesRequested],
        ['done', planStatusLabel('done'), sum.done],
    ];
    const pillsHtml = `<div class="plans-filter-row" role="group" aria-label="${esc('Filter plans by status')}">`
        + filterPills.map(([key, label, count], i) =>
            `<button type="button" class="plans-filter-pill" data-plan-filter="${key}" aria-pressed="${i === 0 ? 'true' : 'false'}">${esc(label)} <span>${count}</span></button>`,
        ).join('')
        + `</div>`;

    const cardsHtml = snap.plans.map((p, i) => renderPlanCard(p, i, snap, planById, titleById, domIdByRealId, options)).join('');

    return `<section id="plans-orchestrator-section" class="card plans-card" data-plans-orchestrator="true">
        <div class="plans-head">
            <div>
                <h3>${'Cross-AI Plans &amp; Orchestrator'} <span class="plans-count">${sum.done}/${sum.total}</span></h3>
                <small>${esc(displayDir)} · ${sum.changesRequested ? escapeHtml(`${sum.changesRequested} need fixes`) : 'Hotlinks connect tasks &amp; AI sessions'}</small>
            </div>
            ${headerActions}
        </div>
        ${quotaBar}
        ${pillsHtml}
        <div class="plans-list" data-plans-list>${cardsHtml}</div>
        ${cliStrip}
        <div id="plansFeedback" class="plans-feedback" role="status" aria-live="polite"></div>
    </section>`;
}

export function getPlansSectionStyles(): string {
    return `
.plans-card { margin-bottom:12px; padding:12px; display:grid; gap:10px; min-width:0; }
.plans-head { display:flex; flex-wrap:wrap; align-items:flex-start; justify-content:space-between; gap:8px; }
.plans-head h3 { margin:0; font-size:15px; font-weight:650; display:flex; align-items:center; gap:6px; }
.plans-head small { color:var(--ed-ink-muted); font-size:11.5px; }
.plans-count { font-size:12px; font-weight:600; padding:1px 7px; border-radius:999px; background:var(--ed-surface-well); color:var(--ed-ink-secondary); }
.plans-head-actions, .plans-empty-actions, .plans-item-actions, .plans-filter-row, .plans-cli-strip { display:flex; flex-wrap:wrap; gap:6px; align-items:center; }
.plans-quota-bar { display:grid; grid-template-columns:repeat(auto-fit,minmax(160px,1fr)); gap:6px; }
.plans-quota-chip { display:flex; flex-wrap:wrap; align-items:center; gap:6px; padding:6px 8px; border-radius:var(--ed-radius-sm); background:var(--ed-surface-well); border:1px solid var(--ed-border); font-size:11.5px; }
.plans-quota-vals { color:var(--ed-ink-secondary); font-variant-numeric:tabular-nums; }
.plans-rec-tag { font-style:normal; font-size:10.5px; font-weight:650; padding:1px 6px; border-radius:999px; background:var(--ed-accent-tint); color:var(--ed-accent-text); border:1px solid var(--ed-accent-border); }
.plans-filter-pill { min-height:26px; padding:2px 8px; font-size:11.5px; border-radius:999px; border:1px solid var(--ed-border); background:var(--ed-surface); color:var(--ed-ink-secondary); cursor:pointer; }
.plans-filter-pill[aria-pressed=true] { background:var(--ed-accent-tint); color:var(--ed-accent-text); border-color:var(--ed-accent-border); font-weight:650; }
.plans-filter-pill span { opacity:.75; margin-inline-start:3px; }
.plans-list { display:grid; gap:8px; }
.plans-item { border:1px solid var(--ed-border); border-radius:var(--ed-radius-sm); padding:10px; background:var(--ed-surface); display:grid; gap:7px; min-width:0; }
.plans-item[hidden] { display:none; }
.plans-item-head { display:flex; flex-wrap:wrap; justify-content:space-between; gap:6px 10px; align-items:flex-start; }
.plans-item-title { display:flex; flex-wrap:wrap; align-items:center; gap:5px 7px; min-width:0; flex:1; }
.plans-item-title strong { font-size:13.5px; font-weight:650; overflow-wrap:anywhere; }
.plans-item-id { color:var(--ed-ink-muted); font-size:11px; flex-basis:100%; }
.plans-item-progress { display:flex; align-items:center; gap:6px; font-size:11.5px; color:var(--ed-ink-secondary); min-width:86px; }
.plans-item-progress i { width:56px; height:5px; border-radius:999px; background:var(--ed-track); overflow:hidden; display:block; }
.plans-item-progress b { display:block; height:100%; background:var(--ed-accent); }
.plans-btn-primary { background:var(--ed-accent-tint); color:var(--ed-accent-text); border-color:var(--ed-accent-border); font-weight:600; }
.plans-status-select { min-height:26px; font-size:11.5px; background:var(--ed-surface-well); color:var(--ed-ink); border:1px solid var(--ed-border); border-radius:var(--ed-radius-xs); padding:2px 6px; }
.plans-details summary { cursor:pointer; font-size:12px; color:var(--ed-accent-text); font-weight:550; }
.plans-roles-row { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:6px; margin-top:8px; }
.plans-role-field { display:grid; gap:2px; font-size:11px; color:var(--ed-ink-muted); }
.plans-role-field select { min-height:26px; font-size:12px; background:var(--ed-surface-well); color:var(--ed-ink); border:1px solid var(--ed-border); border-radius:var(--ed-radius-xs); }
.plans-checklist { list-style:none; margin:8px 0 0; padding:0; display:grid; gap:4px; }
.plans-checklist label { display:flex; gap:6px; align-items:flex-start; font-size:12px; cursor:pointer; }
.plans-notes { margin-top:8px; padding:7px 9px; border-radius:var(--ed-radius-xs); background:var(--ed-surface-well); border:1px solid var(--ed-border); font-size:12px; }
.plans-notes ul { margin:4px 0 0; padding-inline-start:16px; display:grid; gap:3px; }
.plans-notes li.is-blocking b { color:var(--ed-danger-text); }
.plans-notes li.is-minor b { color:var(--ed-warn-text); }
.plans-notes li.is-resolved { opacity:.6; text-decoration:line-through; }
.plans-round-warn { padding:5px 8px; border-radius:var(--ed-radius-xs); border:1px solid var(--ed-warn-text); color:var(--ed-warn-text); font-size:11.5px; }
.plans-empty { padding:10px; border-radius:var(--ed-radius-sm); background:var(--ed-surface-well); display:grid; gap:8px; font-size:12.5px; color:var(--ed-ink-secondary); }
.plans-empty p { margin:0; }
.plans-cli-strip { padding-top:4px; border-top:1px solid var(--ed-border); }
.plans-cli-chip { font-size:11px; padding:1px 7px; border-radius:999px; background:var(--ed-surface-well); color:var(--ed-ink-muted); border:1px solid var(--ed-border); }
.plans-cli-chip.is-ready { color:var(--ed-good-text); border-color:var(--ed-good-text); }
.plans-feedback:empty { display:none; }
.plans-feedback { font-size:11.5px; color:var(--ed-accent-text); }
.plans-more-tag { font-size:11px; color:var(--ed-ink-muted); }
.plans-dialog { max-width:min(680px,92vw); width:100%; border:1px solid var(--ed-border); border-radius:var(--ed-radius-md); background:var(--ed-surface); color:var(--ed-ink); padding:14px; }
.plans-dialog pre { max-height:55vh; overflow:auto; white-space:pre-wrap; overflow-wrap:anywhere; background:var(--ed-surface-well); padding:10px; border-radius:var(--ed-radius-xs); font-size:11.5px; margin:8px 0; }
.plans-dialog-actions { display:flex; justify-content:flex-end; gap:8px; }
@media (max-width:480px) {
  .plans-roles-row { grid-template-columns:minmax(0,1fr); }
  .plans-quota-bar { grid-template-columns:minmax(0,1fr); }
}
`;
}
