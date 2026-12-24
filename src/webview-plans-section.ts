// ─── Cross-AI Roadmap & Plans Orchestrator Section (Sessions Tab) ────────────
// Shared server-rendered UI fragment for both Antigravity IDE WebView and
// Antigravity App Sidecar. Strictly CSP-safe (all dynamic text escaped with
// `esc()`), responsive down to 360px AUX_PANE width, zero external assets.

import * as path from 'path';
import { escapeHtml } from './i18n-core';
import { esc } from './webview-helpers';
import type { CliDetectionResult, PlanRunState } from './providers/plan-cli-runner';
import {
    LOW_QUOTA_HANDOFF_THRESHOLD_PCT,
    orchestratorProviderLabel,
    recommendRoleSwitches,
    resolveEffectiveRoleDefaults,
    type OrchestratorProvider,
    type PlanDefaultRoles,
    type PlanDocument,
    type PlanRole,
    type PlanRoleSwitchSuggestion,
    type PlanStatus,
    type ProviderQuotaRecommendation,
    type ProviderQuotaStanding,
    type RoadmapSnapshot,
} from './providers/plan-orchestrator';

export interface PlansSectionRenderOptions {
    roadmapPlans?: RoadmapSnapshot | null;
    standings?: readonly ProviderQuotaStanding[];
    recommendations?: {
        planner?: readonly ProviderQuotaRecommendation[];
        implementer?: readonly ProviderQuotaRecommendation[];
        reviewer?: readonly ProviderQuotaRecommendation[];
    };
    defaultRoles?: PlanDefaultRoles;
    availableProviders?: readonly OrchestratorProvider[];
    lowQuotaThresholdPct?: number;
    planGuideDismissed?: boolean;
    cliStatuses?: readonly CliDetectionResult[] | null;
    planRunStates?: Readonly<Record<string, PlanRunState>> | null;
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

function roleDisplayLabel(role: PlanRole): string {
    return role === 'planner'
        ? 'Planner'
        : role === 'implementer'
            ? 'Worker'
            : 'Reviewer';
}

function renderRoleSelect(
    domPlanId: string,
    mtimeMs: number,
    role: PlanRole,
    selected: OrchestratorProvider,
    displayTitle: string,
    masked: boolean,
    unavailableSet?: ReadonlySet<OrchestratorProvider>,
): string {
    const label = roleDisplayLabel(role);
    const disabledAttr = masked ? ' disabled' : '';
    return `<label class="plans-role-field"><span>${esc(label)}</span>`
        + `<select data-action="assignPlanRole" data-plan-id="${esc(domPlanId)}" data-plan-mtime="${mtimeMs}" data-plan-role="${role}" aria-label="${esc(label)} for ${esc(displayTitle)}"${disabledAttr}>`
        + ALL_PROVIDERS.map((p) => {
            const unavail = unavailableSet?.has(p) ? ' (n/a)' : '';
            return `<option value="${p}"${p === selected ? ' selected' : ''}>${esc(providerShortLabel(p) + unavail)}</option>`;
        }).join('')
        + `</select></label>`;
}

function renderUnifiedRoleRoutingBar(
    defaults: Required<PlanDefaultRoles>,
    available: readonly OrchestratorProvider[],
    standingsByProv: ReadonlyMap<OrchestratorProvider, ProviderQuotaStanding>,
    switchSuggestions: readonly PlanRoleSwitchSuggestion[],
    recommendations: PlansSectionRenderOptions['recommendations'],
): string {
    const unavailableSet = new Set(ALL_PROVIDERS.filter(p => !available.includes(p)));
    const switchByRole = new Map(switchSuggestions.map(s => [s.role, s]));
    const hasQuotaInfo = standingsByProv.size > 0
        || Boolean(recommendations?.planner?.length || recommendations?.implementer?.length || recommendations?.reviewer?.length);

    const cards = (['planner', 'implementer', 'reviewer'] as const).map((role) => {
        const label = roleDisplayLabel(role);
        const selected = defaults[role];
        const st = standingsByProv.get(selected);
        const roleRecs = recommendations?.[role] ?? [];
        const selectedRec = roleRecs.find(r => r.provider === selected);
        const fhVal = st?.fiveHourRemainingPct ?? selectedRec?.fiveHourRemainingPct ?? null;
        const wkVal = st?.weeklyRemainingPct ?? selectedRec?.weeklyRemainingPct ?? null;
        const fh = fhVal !== null ? `${Math.round(fhVal)}%` : '—';
        const wk = wkVal !== null ? `${Math.round(wkVal)}%` : '—';
        const isAvail = !unavailableSet.has(selected) && (st?.available ?? selectedRec?.available) !== false;
        const isExhausted = Boolean(st?.isExhausted ?? selectedRec?.isExhausted);
        const isLow = Boolean(st?.isLowQuota ?? selectedRec?.isLowQuota);
        const isBest = Boolean(selectedRec?.recommended && isAvail && !isExhausted && !isLow);
        const bn = st?.bottleneckWindow ?? selectedRec?.bottleneckWindow;
        const fhCls = bn === '5h' || bn === 'both' ? ' class="is-bottleneck"' : '';
        const wkCls = bn === '7d' || bn === 'both' ? ' class="is-bottleneck"' : '';
        const stateCls = !isAvail ? ' is-unavail' : (isExhausted ? ' is-exhausted' : (isLow ? ' is-low' : ''));
        const statusTag = !isAvail
            ? `<em class="plans-rec-tag is-muted">${'Not detected'}</em>`
            : (isExhausted
                ? `<em class="plans-rec-tag is-danger">${'Limit hit'}</em>`
                : (isLow
                    ? `<em class="plans-rec-tag is-warn">${'Low'}</em>`
                    : (isBest ? `<em class="plans-rec-tag">${'Best'}</em>` : '')));

        const sw = switchByRole.get(role);
        const swEff = sw?.suggestedStanding.effectiveRemainingPct;
        const swPct = swEff !== null && swEff !== undefined ? ` (${Math.round(swEff)}%)` : '';
        const switchChip = sw
            ? `<button type="button" class="plans-role-quick-switch${sw.reason === 'exhausted' ? ' is-exhausted' : ''}" data-action="switchPlanDefaultProvider" data-plan-role="${role}" data-plan-provider="${sw.suggestedProvider}" title="${esc(sw.messageEn)}">`
                + `${esc(`Switch → ${providerShortLabel(sw.suggestedProvider)}${swPct}`)}</button>`
            : '';

        const settingKey = role === 'planner'
            ? 'planDefaultPlanner'
            : (role === 'implementer' ? 'planDefaultImplementer' : 'planDefaultReviewer');

        const menuOptions = ALL_PROVIDERS.map((p) => {
            const pSt = standingsByProv.get(p);
            const pRec = roleRecs.find(r => r.provider === p);
            const pFh = pSt?.fiveHourRemainingPct ?? pRec?.fiveHourRemainingPct ?? null;
            const pWk = pSt?.weeklyRemainingPct ?? pRec?.weeklyRemainingPct ?? null;
            const pQuota = hasQuotaInfo
                ? `5h ${pFh !== null ? `${Math.round(pFh)}%` : '—'} · 7d ${pWk !== null ? `${Math.round(pWk)}%` : '—'}`
                : '';
            const pUnavail = unavailableSet.has(p);
            const pEx = Boolean(pSt?.isExhausted ?? pRec?.isExhausted);
            const pLow = Boolean(pSt?.isLowQuota ?? pRec?.isLowQuota);
            const pBest = Boolean(pRec?.recommended && !pUnavail && !pEx);
            const pTag = p === selected
                ? `<em class="plans-rec-tag is-active">${'Active'}</em>`
                : (pUnavail
                    ? `<em class="plans-rec-tag is-muted">${'n/a'}</em>`
                    : (pEx
                        ? `<em class="plans-rec-tag is-danger">${'Limit'}</em>`
                        : (pBest
                            ? `<em class="plans-rec-tag">${'Best'}</em>`
                            : (pLow ? `<em class="plans-rec-tag is-warn">${'Low'}</em>` : ''))));
            return `<button type="button" class="plans-role-opt${p === selected ? ' is-selected' : ''}${pUnavail ? ' is-unavail' : ''}" role="menuitemradio" aria-checked="${p === selected ? 'true' : 'false'}" data-action="switchPlanDefaultProvider" data-plan-role="${role}" data-setting-key="${settingKey}" data-plan-provider="${p}">`
                + `<span class="plans-role-opt-top"><span class="sx-provider-badge" data-provider="${p}">${esc(providerShortLabel(p))}</span>${pTag}</span>`
                + (pQuota ? `<span class="plans-role-opt-quota">${esc(pQuota)}</span>` : '')
                + `</button>`;
        }).join('');

        return `<div class="plans-role-card${stateCls}" data-role-card="${role}" data-provider="${selected}">`
            + `<details class="plans-role-card-details">`
            + `<summary class="plans-role-card-trigger" aria-label="${esc(`Choose ${label} AI (current: ${orchestratorProviderLabel(selected)})`)}">`
            + `<span class="plans-role-card-head"><span class="plans-role-card-name">${esc(label)}</span><span class="plans-role-card-caret" aria-hidden="true">▾</span></span>`
            + `<span class="plans-role-card-mid"><span class="sx-provider-badge" data-provider="${selected}">${esc(providerShortLabel(selected))}</span>${statusTag}</span>`
            + (hasQuotaInfo
                ? `<span class="plans-quota-vals">5h <strong${fhCls}>${fh}</strong> · 7d <strong${wkCls}>${wk}</strong></span>`
                : '')
            + `</summary>`
            + `<div class="plans-role-menu" role="menu" aria-label="${esc(`${label} AI options`)}">${menuOptions}</div>`
            + `</details>`
            + switchChip
            + `</div>`;
    }).join('');

    const availNote = available.length === 1
        ? `<small class="plans-avail-note is-single">${esc(`1 AI available on this PC — using ${orchestratorProviderLabel(available[0])} for all roles without blocking.`)}</small>`
        : (available.length === 2
            ? `<small class="plans-avail-note">${esc(`2 AIs available (${available.map(providerShortLabel).join(' + ')}) — roles adapt automatically.`)}</small>`
            : '');

    return `<div class="plans-defaults-bar" id="plansDefaultsBar" data-guide-anchor="role-defaults" aria-label="${esc('AI provider by role and live quota')}">`
        + `<div class="plans-role-cards">${cards}</div>`
        + availNote
        + `</div>`;
}

function renderCliChipStrip(
    cliStatuses: readonly CliDetectionResult[] | null | undefined,
    enabled: boolean,
    masked: boolean,
): string {
    const disabledAttr = masked ? ' disabled' : '';
    const chips = (cliStatuses ?? []).map((s) => {
        const isAuthNeeded = s.available && s.authReady === false;
        const stateText = s.available
            ? (isAuthNeeded
                ? 'Sign In Needed'
                : (s.source === 'extension'
                    ? `Ext Ready${s.version ? ` (${s.version.slice(0, 18)})` : ''}`
                    : (s.version ? s.version.slice(0, 22) : 'Ready')))
            : (s.extensionDetected
                ? 'Plugin Only — Setup'
                : (s.statusNote ? s.statusNote.slice(0, 26) : 'Setup Needed'));
        const cls = s.available && !isAuthNeeded
            ? ' is-ready'
            : (isAuthNeeded || s.extensionDetected ? ' is-warn' : '');
        return `<button type="button" class="plans-cli-chip${cls}" data-action="openCliSetupGuide" data-plan-provider="${s.provider}" title="${esc(s.authNote || s.statusNote || 'Open CLI setup & connection guide')}"${disabledAttr}>`
            + `${esc(providerShortLabel(s.provider))} CLI: ${esc(stateText)}</button>`;
    }).join('');
    const modeLabel = enabled
        ? 'Worker CLI: ready for 1-click dispatch'
        : 'Worker CLI: click Run or Setup CLIs to connect';
    return `<div class="plans-cli-strip">`
        + `<small>${esc(modeLabel)}</small>`
        + chips
        + `<button type="button" class="plans-link-chip" id="plansCliSetupBtn" data-action="openCliSetupGuide"${disabledAttr}>${esc('Setup CLIs…')}</button>`
        + `</div>`;
}

function renderPlanRunBanner(
    runState: PlanRunState | undefined,
    safeSessionMap: Readonly<Record<string, string>>,
    masked: boolean,
): string {
    if (!runState) { return ''; }
    const active = runState.phase === 'running' || runState.phase === 'fixing';
    const phaseLabel = runState.phase === 'running'
        ? 'Running'
        : runState.phase === 'fixing'
            ? 'Fixing'
            : runState.phase === 'awaiting_review'
                ? 'Awaiting review'
                : runState.phase === 'completed'
                    ? 'Completed'
                    : runState.phase === 'cancelled'
                        ? 'Stopped'
                        : runState.phase === 'max_rounds_reached'
                            ? 'Max rounds'
                            : runState.phase === 'failed'
                                ? 'Failed'
                                : 'Idle';
    const rawSid = runState.sessionId || '';
    const domSessionKey = rawSid
        ? (safeSessionMap[rawSid] ?? (/^s:[a-f0-9]{24}$/.test(rawSid) ? rawSid : ''))
        : '';
    const sessionLink = domSessionKey
        ? `<button type="button" class="sx-hotlink is-session" data-sx-open="${esc(domSessionKey)}">⇄ ${esc('Open Chat Session')}</button>`
        : '';
    const msgText = !masked && runState.lastMessage
        ? `<span class="plans-run-msg">${esc(runState.lastMessage)}</span>`
        : '';
    return `<div class="plans-run-banner is-${runState.phase}" data-run-phase="${runState.phase}">`
        + `<span class="plans-run-pill">${active ? '⏳ ' : ''}${esc(phaseLabel)} · ${esc(providerShortLabel(runState.provider))}</span>`
        + msgText
        + sessionLink
        + `</div>`;
}

function renderPlanCard(
    plan: PlanDocument,
    planIndex: number,
    snapshot: RoadmapSnapshot,
    planById: ReadonlyMap<string, PlanDocument>,
    titleById: ReadonlyMap<string, string>,
    domIdByRealId: ReadonlyMap<string, string>,
    standingsByProv: ReadonlyMap<OrchestratorProvider, ProviderQuotaStanding>,
    unavailableSet: ReadonlySet<OrchestratorProvider>,
    bestFallbackProvider: OrchestratorProvider | null,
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
        : plan.implementer;
    const ownerStanding = standingsByProv.get(activeOwner);
    const ownerNeedsTransfer = plan.status !== 'done'
        && Boolean(bestFallbackProvider && bestFallbackProvider !== activeOwner)
        && Boolean(ownerStanding?.isExhausted || ownerStanding?.isLowQuota || ownerStanding?.available === false);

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

    const handoffs = plan.handoffs ?? [];
    const todoHandoffs = handoffs.filter(h => h.bucket !== 'done');
    const doneHandoffs = handoffs.filter(h => h.bucket === 'done');
    const handoffsHtml = handoffs.length
        ? `<div class="plans-handoffs">`
            + (todoHandoffs.length
                ? `<strong>${'In todo/'} (${todoHandoffs.length})</strong><ul>${todoHandoffs.slice(-5).map((h, j) => {
                    const label = masked ? `Task ${j + 1}` : `${h.id}.md`;
                    const reasonTxt = !masked && h.reason ? ` — ${esc(h.reason)}` : '';
                    return `<li><span class="plans-handoff-mode">${esc(h.mode)}</span> → <b>${esc(providerShortLabel(h.targetProvider))}</b> <small>${esc(label)}</small>${reasonTxt}</li>`;
                }).join('')}</ul>`
                : '')
            + (doneHandoffs.length
                ? `<strong class="plans-handoff-done-head">${'In done/'} (${doneHandoffs.length})</strong><ul>${doneHandoffs.slice(-5).map((h, j) => {
                    const label = masked ? `Done ${j + 1}` : `${h.id}.md`;
                    return `<li class="is-done"><span class="plans-handoff-mode">${esc(h.mode)}</span> → <b>${esc(providerShortLabel(h.targetProvider))}</b> <small>${esc(label)}</small></li>`;
                }).join('')}</ul>`
                : '')
            + `</div>`
        : '';

    const guideAnchorAttr = planIndex === 0 ? ' data-guide-anchor="primary-action"' : '';
    const primaryAction = plan.status === 'changes_requested'
        ? `<button type="button" class="action-btn plans-btn-primary"${guideAnchorAttr} data-action="buildPlanHandoff" data-plan-id="${esc(domPlanId)}" data-plan-mode="fix"${disabledAttr}>${esc('Fix Notes')} → ${esc(providerShortLabel(plan.implementer))}</button>`
        : plan.status === 'review'
            ? `<button type="button" class="action-btn plans-btn-primary"${guideAnchorAttr} data-action="buildPlanHandoff" data-plan-id="${esc(domPlanId)}" data-plan-mode="review"${disabledAttr}>${esc('Review')} → ${esc(providerShortLabel(plan.reviewer))}</button>`
            : `<button type="button" class="action-btn plans-btn-primary"${guideAnchorAttr} data-action="buildPlanHandoff" data-plan-id="${esc(domPlanId)}" data-plan-mode="implement"${disabledAttr}>${esc('Implement')} → ${esc(providerShortLabel(plan.implementer))}</button>`;

    const runState = options.planRunStates?.[plan.id];
    const isRunning = runState?.phase === 'running' || runState?.phase === 'fixing';
    const runMode = plan.status === 'review' ? 'review' : (plan.status === 'changes_requested' ? 'fix' : 'implement');
    const runProvider = plan.status === 'review' ? plan.reviewer : plan.implementer;
    const cliStatus = (options.cliStatuses ?? []).find(s => s.provider === runProvider);
    const needsSetupHint = Boolean(cliStatus && (!cliStatus.available || cliStatus.authReady === false));
    const runActionBtn = isRunning
        ? `<button type="button" class="action-btn plans-btn-danger" data-action="cancelPlanCliRun" data-plan-id="${esc(domPlanId)}"${disabledAttr}>${esc('■ Stop')}</button>`
        : (plan.status !== 'done'
            ? `<button type="button" class="action-btn plans-btn-run${needsSetupHint ? ' is-needs-setup' : ''}" data-action="runPlanCli" data-plan-id="${esc(domPlanId)}" data-plan-mode="${runMode}" data-plan-provider="${runProvider}" title="${esc(needsSetupHint ? `Setup ${providerShortLabel(runProvider)} CLI to run in 1 click` : `Dispatch ${runMode} directly to ${providerShortLabel(runProvider)} CLI`)}"${disabledAttr}>${esc(`▶ Run → ${providerShortLabel(runProvider)}${needsSetupHint ? ' (Setup)' : ''}`)}</button>`
            : '');

    const transferBtn = ownerNeedsTransfer && bestFallbackProvider
        ? `<button type="button" class="action-btn plans-btn-switch" data-action="buildPlanHandoff" data-plan-id="${esc(domPlanId)}" data-plan-mode="continue" data-plan-provider="${bestFallbackProvider}"${disabledAttr}>${esc(`Checkpoint → ${providerShortLabel(bestFallbackProvider)}`)}</button>`
        : '';

    const warnBanner = plan.isMaxRoundsReached
        ? `<div class="plans-round-warn">${escapeHtml(`Max review rounds (${plan.maxRounds}) reached — escalate to ${orchestratorProviderLabel(plan.planner)}.`)}</div>`
        : '';
    const runBanner = renderPlanRunBanner(runState, safeSessionMap, masked);

    const displayIdLabel = masked ? `plan-${planIndex + 1}` : plan.id;
    const handoffMeta = (todoHandoffs.length + doneHandoffs.length)
        ? ` · ${todoHandoffs.length} todo / ${doneHandoffs.length} done`
        : '';

    return `<article class="plans-item" id="plan-card-${esc(domPlanId)}" data-plan-card="${esc(domPlanId)}" data-plan-status="${plan.status}">
        <div class="plans-item-head">
            <div class="plans-item-title">
                <span class="sx-task-pill" data-task-status="${plan.status}">${esc(planStatusLabel(plan.status))}</span>
                <span class="sx-provider-badge" data-provider="${activeOwner}">${esc(providerShortLabel(activeOwner))}</span>
                <strong>${esc(displayTitle)}</strong>
                <small class="plans-item-id">${esc(displayIdLabel)} · ${'Round'} ${plan.round}/${plan.maxRounds}${esc(handoffMeta)}</small>
            </div>
            <div class="plans-item-progress" aria-label="${pct}%">
                <span>${plan.doneCount}/${plan.totalCount}</span>
                <i><b style="width:${pct}%"></b></i>
            </div>
        </div>
        ${hotlinks.length ? `<div class="sx-hotlinks">${hotlinks.join('')}</div>` : ''}
        ${warnBanner}
        ${runBanner}
        <div class="plans-item-actions">
            ${primaryAction}
            ${runActionBtn}
            ${transferBtn}
            <button type="button" class="action-btn" data-action="buildPlanHandoff" data-plan-id="${esc(domPlanId)}" data-plan-mode="review"${disabledAttr}>${esc('Review')}</button>
            <button type="button" class="action-btn" data-action="previewPlanCliCommand" data-plan-id="${esc(domPlanId)}" data-plan-mode="${plan.status === 'review' ? 'review' : (plan.status === 'changes_requested' ? 'fix' : 'implement')}"${disabledAttr}>${esc('CLI Preview')}</button>
            <button type="button" class="action-btn" data-action="openPlanFile" data-plan-id="${esc(domPlanId)}"${disabledAttr}>${esc('Open .md')}</button>
            <select class="plans-status-select" data-action="updatePlanStatus" data-plan-id="${esc(domPlanId)}" data-plan-mtime="${plan.mtimeMs}" aria-label="${esc('Status')}"${disabledAttr}>${statusOptions}</select>
        </div>
        <details class="plans-details"${plan.status === 'changes_requested' || plan.blockingReviewCount > 0 ? ' open' : ''}>
            <summary>${'Roles, checklist, handoffs &amp; review notes'}</summary>
            <div class="plans-roles-row">
                ${renderRoleSelect(domPlanId, plan.mtimeMs, 'planner', plan.planner, displayTitle, masked, unavailableSet)}
                ${renderRoleSelect(domPlanId, plan.mtimeMs, 'implementer', plan.implementer, displayTitle, masked, unavailableSet)}
                ${renderRoleSelect(domPlanId, plan.mtimeMs, 'reviewer', plan.reviewer, displayTitle, masked, unavailableSet)}
            </div>
            ${checklistHtml}
            ${handoffsHtml}
            ${notesHtml}
        </details>
    </article>`;
}

export function buildPlansOrchestratorSection(options: PlansSectionRenderOptions = {}): string {
    const snap = options.roadmapPlans;
    const masked = Boolean(options.privacyMasked);
    const standings = options.standings ?? [];
    const standingsByProv = new Map(standings.map(s => [s.provider, s]));
    const available = options.availableProviders?.length
        ? [...options.availableProviders]
        : (standings.length
            ? standings.filter(s => s.available !== false).map(s => s.provider)
            : [...ALL_PROVIDERS]);
    const safeAvailable: OrchestratorProvider[] = available.length ? available : ['antigravity'];
    const unavailableSet = new Set(ALL_PROVIDERS.filter(p => !safeAvailable.includes(p)));
    const rawDefaults: Required<PlanDefaultRoles> = {
        planner: options.defaultRoles?.planner ?? 'claude-code',
        implementer: options.defaultRoles?.implementer ?? 'antigravity',
        reviewer: options.defaultRoles?.reviewer ?? 'codex',
    };
    const effectiveDefaults = resolveEffectiveRoleDefaults(rawDefaults, safeAvailable);
    const lowThresh = options.lowQuotaThresholdPct ?? LOW_QUOTA_HANDOFF_THRESHOLD_PCT;
    const switchSuggestions = standings.length
        ? recommendRoleSwitches(rawDefaults, standings, { lowQuotaThresholdPct: lowThresh })
        : [];
    const implRecs = options.recommendations?.implementer ?? [];
    const bestFallbackProvider = implRecs.find(r => r.recommended && r.available !== false)?.provider
        ?? safeAvailable[0]
        ?? null;

    const unifiedRoleBar = renderUnifiedRoleRoutingBar(
        rawDefaults,
        safeAvailable,
        standingsByProv,
        switchSuggestions,
        options.recommendations,
    );
    const cliStrip = renderCliChipStrip(options.cliStatuses, Boolean(options.cliRunnerEnabled), masked);
    const displayDir = (!masked && snap?.plansDir && snap?.workspaceRoot)
        ? (path.relative(snap.workspaceRoot, snap.plansDir).replace(/\\/g, '/') || '.agents/plans')
        : '.agents/plans';
    const workflowHint = safeAvailable.length === 1
        ? `${orchestratorProviderLabel(safeAvailable[0])} (single-AI mode)`
        : safeAvailable.map(providerShortLabel).join(' → ');

    const headerActions = `<div class="plans-head-actions">`
        + `<button type="button" class="action-btn" id="plansGuideBtn" data-action="startPlanGuide">${esc('? Guide')}</button>`
        + `<button type="button" class="action-btn" id="plansPlannerPromptBtn" data-action="buildPlanHandoff" data-plan-mode="plan" data-guide-anchor="planner-prompt">${esc('Planner Prompt')}</button>`
        + `<button type="button" class="action-btn" id="plansNewBtn" data-action="createPlanScaffold" data-guide-anchor="new-plan">${esc('+ Plan')}</button>`
        + `<button type="button" class="action-btn" id="plansRefreshBtn" data-action="refreshPlans" data-guide-anchor="refresh">${esc('Refresh')}</button>`
        + `</div>`;

    const isEmpty = !snap || !snap.exists || snap.plans.length === 0;
    const folderExists = Boolean(snap?.exists);
    const sectionDataAttrs = `data-plans-orchestrator="true" data-guide-dismissed="${options.planGuideDismissed ? 'true' : 'false'}" data-plans-empty="${isEmpty ? 'true' : 'false'}" data-plans-dir-exists="${folderExists ? 'true' : 'false'}" data-available-count="${safeAvailable.length}" data-privacy-masked="${masked ? 'true' : 'false'}" data-effective-planner="${effectiveDefaults.planner}" data-effective-implementer="${effectiveDefaults.implementer}" data-effective-reviewer="${effectiveDefaults.reviewer}"`;

    if (isEmpty) {
        const initBtnLabel = folderExists ? '.agents/plans/ Exists' : 'Init .agents/plans/';
        const initBtnTitle = folderExists
            ? 'The .agents/plans/ folder is already created. Click + Plan or Planner Prompt to add tasks.'
            : 'Initialize .agents/plans/ with roadmap.md and the onboarding checkup plan.';
        const initBtnAttrs = folderExists ? ' disabled aria-disabled="true"' : '';
        return `<section id="plans-orchestrator-section" class="card plans-card" ${sectionDataAttrs}>
            <div class="plans-head">
                <div>
                    <h3>${'Cross-AI Plans &amp; Orchestrator'}</h3>
                    <small>${esc(displayDir)} · ${esc(workflowHint)}</small>
                </div>
                ${headerActions}
            </div>
            ${unifiedRoleBar}
            <div class="plans-empty">
                <p>${folderExists
                    ? 'The .agents/plans/ folder already exists, but no task plans were found yet. Use + Plan or Copy Roadmap Prompt to add your first task.'
                    : 'Initialize a starter roadmap and a guided Project Onboarding &amp; Checkup task to verify .agents/, AGENTS.md, TODOs, and agent handoffs using the AI provider(s) available on this PC.'}</p>
                <ol class="plans-onboard-steps">
                    <li><b>1. Init</b> <span>${'Create roadmap.md + execution-log.md + dated plan folder'}</span></li>
                    <li><b>2. Route</b> <span>${'Pick 1, 2, or 3 AIs per role above (auto-adapts)'}</span></li>
                    <li><b>3. Tasks</b> <span>${'Transfers save in &lt;plan&gt;/todo/*.md → done/'}</span></li>
                </ol>
                <div class="plans-empty-actions">
                    <button type="button" class="action-btn plans-btn-primary" id="plansInitBtn" data-action="createPlanScaffold" data-init-roadmap="true" data-template="onboarding" data-guide-anchor="init" title="${esc(initBtnTitle)}"${initBtnAttrs}>${esc(initBtnLabel)}</button>
                    <button type="button" class="action-btn" data-action="buildPlanHandoff" data-plan-mode="plan">${'Copy Roadmap Prompt'}</button>
                    <button type="button" class="action-btn" data-action="startPlanGuide">${'Start Walkthrough'}</button>
                </div>
            </div>
            ${cliStrip}
            <div id="plansFeedback" class="plans-feedback" role="status" aria-live="polite"></div>
        </section>`;
    }

    const planById = new Map(snap.plans.map(p => [p.id, p]));
    const titleById = new Map(snap.plans.map((p, i) => [p.id, masked ? `Plan ${i + 1}` : p.title]));
    const domIdByRealId = new Map(snap.plans.map((p, i) => [p.id, masked ? `plan-${i + 1}` : p.id]));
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

    const activePlans = snap.plans.filter(p => p.status !== 'done');
    const donePlans = snap.plans.filter(p => p.status === 'done');
    const activeCardsHtml = activePlans.map(p => {
        const idx = snap.plans.indexOf(p);
        return renderPlanCard(p, idx, snap, planById, titleById, domIdByRealId, standingsByProv, unavailableSet, bestFallbackProvider, options);
    }).join('');
    const doneCardsHtml = donePlans.map(p => {
        const idx = snap.plans.indexOf(p);
        return renderPlanCard(p, idx, snap, planById, titleById, domIdByRealId, standingsByProv, unavailableSet, bestFallbackProvider, options);
    }).join('');

    const docLinksHtml = `<div class="plans-doc-links">`
        + `<button type="button" class="plans-link-chip" data-action="openRoadmapFile">${esc('Roadmap .md')}</button>`
        + `<button type="button" class="plans-link-chip" data-action="openExecutionLog">${esc('Execution Log')}</button>`
        + (sum.done > 0
            ? `<button type="button" class="plans-link-chip is-danger" id="plansCleanDoneBtn" data-action="promptCleanCompletedPlans">${esc(`Clean Done (${sum.done})`)}</button>`
            : '')
        + `</div>`;

    const cleanConfirmHtml = sum.done > 0
        ? `<div id="plansCleanConfirm" class="plans-clean-confirm" hidden>`
            + `<span>${esc(`Delete ${sum.done} completed plan folder(s)? Active plans, roadmap.md, and execution-log.md will be kept.`)}</span>`
            + `<div class="plans-clean-confirm-actions">`
            + `<button type="button" class="action-btn plans-btn-danger" data-action="confirmCleanCompletedPlans">${esc(`Delete ${sum.done} Folder(s)`)}</button>`
            + `<button type="button" class="action-btn" data-action="cancelCleanCompletedPlans">${esc('Cancel')}</button>`
            + `</div></div>`
        : '';

    const activeSectionHtml = `<div class="plans-group" data-plans-group="active">`
        + `<div class="plans-group-head"><strong>${esc(`To Do & Active (${activePlans.length})`)}</strong><small>${esc(masked ? 'Privacy Shield is active — disable it to run plan actions' : 'Click Implement / Review / Fix to copy prompt & save task in todo/')}</small></div>`
        + (activeCardsHtml
            ? `<div class="plans-list" data-plans-list="active">${activeCardsHtml}</div>`
            : `<p class="plans-group-empty">${esc('All plans are completed! Click + Plan or Planner Prompt to start the next one.')}</p>`)
        + `</div>`;

    const doneSectionHtml = donePlans.length
        ? `<details class="plans-group plans-done-group" data-plans-group="done">`
            + `<summary class="plans-group-head"><strong>${esc(`Completed (${donePlans.length})`)}</strong><small>${esc('Tasks moved to done/ · click Clean Done to remove folders')}</small></summary>`
            + `<div class="plans-list" data-plans-list="done">${doneCardsHtml}</div>`
            + `</details>`
        : '';

    return `<section id="plans-orchestrator-section" class="card plans-card" ${sectionDataAttrs}>
        <div class="plans-head">
            <div>
                <h3>${'Cross-AI Plans &amp; Orchestrator'} <span class="plans-count">${sum.done}/${sum.total}</span></h3>
                <small>${esc(displayDir)} · ${sum.changesRequested ? escapeHtml(`${sum.changesRequested} need fixes`) : esc(workflowHint)}</small>
            </div>
            ${headerActions}
        </div>
        ${unifiedRoleBar}
        <div class="plans-meta-row">${pillsHtml}${docLinksHtml}</div>
        ${cleanConfirmHtml}
        ${activeSectionHtml}
        ${doneSectionHtml}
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
.plans-quota-chip.is-unavail { opacity:.68; }
.plans-quota-chip.is-low { border-color:var(--ed-warn-text); }
.plans-quota-chip.is-exhausted { border-color:var(--ed-danger-text); }
.plans-quota-vals { color:var(--ed-ink-secondary); font-variant-numeric:tabular-nums; font-size:11px; }
.plans-quota-vals strong.is-bottleneck { color:var(--ed-warn-text); text-decoration:underline dotted; }
.plans-rec-tag { font-style:normal; font-size:10px; font-weight:650; padding:1px 6px; border-radius:999px; background:var(--ed-accent-tint); color:var(--ed-accent-text); border:1px solid var(--ed-accent-border); white-space:nowrap; }
.plans-rec-tag.is-muted { background:transparent; color:var(--ed-ink-muted); border-color:var(--ed-border); }
.plans-rec-tag.is-warn { background:transparent; color:var(--ed-warn-text); border-color:var(--ed-warn-text); }
.plans-rec-tag.is-danger { background:transparent; color:var(--ed-danger-text); border-color:var(--ed-danger-text); }
.plans-rec-tag.is-active { background:var(--ed-surface-well); color:var(--ed-ink-secondary); border-color:var(--ed-border); }
.plans-defaults-bar { display:grid; gap:6px; min-width:0; }
.plans-role-cards { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:6px; min-width:0; }
.plans-role-card { position:relative; display:grid; gap:5px; padding:7px 9px; border-radius:var(--ed-radius-sm); background:var(--ed-surface-well); border:1px solid var(--ed-border); min-width:0; }
.plans-role-card:hover { border-color:var(--ed-accent-border); }
.plans-role-card.is-unavail { opacity:.72; }
.plans-role-card.is-low { border-color:var(--ed-warn-text); }
.plans-role-card.is-exhausted { border-color:var(--ed-danger-text); }
.plans-role-card-details { position:relative; }
.plans-role-card-details[open] { z-index:40; }
.plans-role-card-trigger { list-style:none; cursor:pointer; display:grid; gap:4px; user-select:none; }
.plans-role-card-trigger::-webkit-details-marker { display:none; }
.plans-role-card-head { display:flex; align-items:center; justify-content:space-between; gap:6px; }
.plans-role-card-name { font-size:11.5px; font-weight:700; color:var(--ed-ink); }
.plans-role-card-caret { font-size:11px; color:var(--ed-ink-muted); transition:transform .14s ease; }
.plans-role-card-details[open] .plans-role-card-caret { transform:rotate(180deg); }
.plans-role-card-mid { display:flex; flex-wrap:wrap; align-items:center; gap:5px; }
.plans-role-menu { position:absolute; top:calc(100% + 8px); left:-9px; right:-9px; min-width:190px; z-index:50; display:grid; gap:4px; padding:6px; border-radius:var(--ed-radius-sm); border:1px solid var(--ed-accent-border); background:var(--ed-surface); box-shadow:0 10px 26px rgba(0,0,0,.35); }
.plans-role-opt { width:100%; text-align:left; display:grid; gap:2px; padding:6px 8px; border-radius:var(--ed-radius-xs); border:1px solid transparent; background:transparent; color:var(--ed-ink); cursor:pointer; font-size:11.5px; }
.plans-role-opt:hover { background:var(--ed-surface-well); border-color:var(--ed-border); }
.plans-role-opt.is-selected { background:var(--ed-accent-tint); border-color:var(--ed-accent-border); }
.plans-role-opt.is-unavail { opacity:.68; }
.plans-role-opt-top { display:flex; align-items:center; justify-content:space-between; gap:6px; }
.plans-role-opt-quota { font-size:10.5px; color:var(--ed-ink-secondary); font-variant-numeric:tabular-nums; }
.plans-role-quick-switch { width:100%; padding:3px 7px; border-radius:var(--ed-radius-xs); border:1px solid var(--ed-warn-text); background:var(--ed-surface); color:var(--ed-warn-text); font-size:11px; font-weight:650; cursor:pointer; text-align:center; }
.plans-role-quick-switch.is-exhausted { border-color:var(--ed-danger-text); color:var(--ed-danger-text); }
.plans-role-quick-switch:hover { background:var(--ed-accent-tint); }
.plans-avail-note { color:var(--ed-ink-secondary); font-size:11px; }
.plans-avail-note.is-single { color:var(--ed-accent-text); font-weight:550; }
.plans-btn-switch { border-color:var(--ed-warn-text); color:var(--ed-warn-text); font-weight:650; }
.plans-onboard-steps { list-style:none; margin:0; padding:0; display:grid; grid-template-columns:repeat(auto-fit,minmax(160px,1fr)); gap:6px; }
.plans-onboard-steps li { padding:6px 8px; border-radius:var(--ed-radius-xs); border:1px solid var(--ed-border); background:var(--ed-surface); display:grid; gap:2px; font-size:11.5px; }
.plans-onboard-steps b { color:var(--ed-accent-text); font-size:11px; }
.plans-handoffs { margin-top:8px; padding:7px 9px; border-radius:var(--ed-radius-xs); background:var(--ed-surface-well); border:1px solid var(--ed-border); font-size:11.5px; }
.plans-handoffs ul { margin:4px 0 0; padding-inline-start:16px; display:grid; gap:3px; }
.plans-handoff-mode { font-weight:650; text-transform:uppercase; font-size:10px; color:var(--ed-accent-text); }
.plans-handoff-done-head { display:block; margin-top:6px; color:var(--ed-good-text); }
.plans-handoffs li.is-done { opacity:.72; text-decoration:line-through; }
.plans-meta-row { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:6px 10px; }
.plans-doc-links { display:flex; flex-wrap:wrap; gap:5px; align-items:center; }
.plans-link-chip { min-height:24px; padding:1px 8px; font-size:11px; border-radius:999px; border:1px solid var(--ed-border); background:var(--ed-surface-well); color:var(--ed-ink-secondary); cursor:pointer; }
.plans-link-chip:hover { border-color:var(--ed-accent-border); color:var(--ed-ink); }
.plans-link-chip.is-danger { border-color:var(--ed-danger-text); color:var(--ed-danger-text); }
.plans-clean-confirm { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px; padding:8px 10px; border-radius:var(--ed-radius-sm); border:1px solid var(--ed-danger-text); background:var(--ed-surface-well); font-size:12px; color:var(--ed-ink); }
.plans-clean-confirm-actions { display:flex; gap:6px; }
.plans-btn-danger { border-color:var(--ed-danger-text); color:var(--ed-danger-text); font-weight:650; }
.plans-group { display:grid; gap:7px; }
.plans-group-head { display:flex; flex-wrap:wrap; align-items:baseline; justify-content:space-between; gap:4px 10px; font-size:12px; padding-bottom:3px; border-bottom:1px solid var(--ed-border); }
.plans-group-head small { font-size:11px; color:var(--ed-ink-muted); font-weight:400; }
.plans-done-group > summary { cursor:pointer; list-style:none; }
.plans-done-group > summary::-webkit-details-marker { display:none; }
.plans-done-group > summary strong::before { content:'▸ '; color:var(--ed-ink-muted); }
.plans-done-group[open] > summary strong::before { content:'▾ '; }
.plans-group-empty { margin:0; padding:8px 10px; border-radius:var(--ed-radius-xs); background:var(--ed-surface-well); color:var(--ed-ink-muted); font-size:12px; }
.plans-tour-backdrop { position:fixed; inset:0; z-index:9990; background:transparent; pointer-events:none; }
.plans-tour-ring { position:fixed; z-index:9991; border:2px solid var(--ed-accent); border-radius:var(--ed-radius-sm); box-shadow:0 0 0 4px rgba(88,166,255,.32), 0 0 0 9999px rgba(8,12,18,.48); pointer-events:none; transition:top .18s ease,left .18s ease,width .18s ease,height .18s ease; }
.plans-tour-highlight { position:relative; z-index:9992 !important; }
.plans-tour-popover { position:fixed; z-index:9992; width:min(340px,calc(100vw - 24px)); padding:12px 14px; border-radius:var(--ed-radius-md); border:1px solid var(--ed-accent-border); background:var(--ed-surface); color:var(--ed-ink); box-shadow:0 12px 32px rgba(0,0,0,.35); display:grid; gap:8px; }
.plans-tour-head { display:flex; align-items:center; justify-content:space-between; gap:8px; }
.plans-tour-step { font-size:10.5px; font-weight:700; text-transform:uppercase; letter-spacing:.04em; color:var(--ed-accent-text); }
.plans-tour-title { margin:0; font-size:13.5px; font-weight:700; }
.plans-tour-body { margin:0; font-size:12px; line-height:1.45; color:var(--ed-ink-secondary); }
.plans-tour-tip { padding:6px 8px; border-radius:var(--ed-radius-xs); background:var(--ed-surface-well); border:1px solid var(--ed-border); font-size:11px; color:var(--ed-ink-secondary); }
.plans-tour-actions { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:6px; margin-top:2px; }
.plans-tour-nav { display:flex; gap:6px; }
.plans-tour-close { background:transparent; border:0; color:var(--ed-ink-muted); cursor:pointer; font-size:15px; line-height:1; padding:2px 4px; }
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
.plans-cli-chip { font-size:11px; padding:2px 8px; border-radius:999px; background:var(--ed-surface-well); color:var(--ed-ink-muted); border:1px solid var(--ed-border); cursor:pointer; }
.plans-cli-chip:hover { border-color:var(--ed-accent-border); color:var(--ed-ink); }
.plans-cli-chip.is-ready { color:var(--ed-good-text); border-color:var(--ed-good-text); }
.plans-cli-chip.is-warn { color:var(--ed-warn-text); border-color:var(--ed-warn-text); }
.plans-btn-run { border-color:var(--ed-accent-border); color:var(--ed-accent-text); font-weight:600; }
.plans-btn-run.is-needs-setup { border-style:dashed; color:var(--ed-warn-text); border-color:var(--ed-warn-text); }
.plans-run-banner { display:flex; flex-wrap:wrap; align-items:center; gap:6px 8px; padding:6px 8px; border-radius:var(--ed-radius-xs); background:var(--ed-surface-well); border:1px solid var(--ed-border); font-size:11.5px; }
.plans-run-banner.is-running, .plans-run-banner.is-fixing { border-color:var(--ed-accent-border); }
.plans-run-banner.is-failed { border-color:var(--ed-danger-text); }
.plans-run-banner.is-completed, .plans-run-banner.is-awaiting_review { border-color:var(--ed-good-text); }
.plans-run-pill { font-weight:650; white-space:nowrap; }
.plans-run-msg { color:var(--ed-ink-secondary); flex:1; min-width:120px; overflow-wrap:anywhere; }
.plans-feedback:empty { display:none; }
.plans-feedback { font-size:11.5px; color:var(--ed-accent-text); }
.plans-more-tag { font-size:11px; color:var(--ed-ink-muted); }
.plans-dialog { max-width:min(680px,92vw); width:100%; border:1px solid var(--ed-border); border-radius:var(--ed-radius-md); background:var(--ed-surface); color:var(--ed-ink); padding:14px; }
.plans-dialog pre { max-height:55vh; overflow:auto; white-space:pre-wrap; overflow-wrap:anywhere; background:var(--ed-surface-well); padding:10px; border-radius:var(--ed-radius-xs); font-size:11.5px; margin:8px 0; }
.plans-dialog-actions { display:flex; flex-wrap:wrap; justify-content:flex-end; gap:8px; }
.plans-setup-dialog { max-width:min(660px,94vw); display:grid; gap:10px; }
.plans-setup-head { display:flex; align-items:flex-start; justify-content:space-between; gap:8px; }
.plans-setup-head h4 { margin:0; font-size:14.5px; font-weight:700; }
.plans-setup-sub { margin:3px 0 0; font-size:11.5px; color:var(--ed-ink-secondary); line-height:1.4; }
.plans-setup-tabs { display:flex; flex-wrap:wrap; gap:6px; }
.plans-setup-tab { padding:5px 10px; border-radius:var(--ed-radius-sm); border:1px solid var(--ed-border); background:var(--ed-surface-well); color:var(--ed-ink-secondary); cursor:pointer; font-size:12px; display:flex; align-items:center; gap:6px; }
.plans-setup-tab.is-active { background:var(--ed-accent-tint); border-color:var(--ed-accent-border); color:var(--ed-accent-text); font-weight:650; }
.plans-setup-dot { width:7px; height:7px; border-radius:999px; background:var(--ed-ink-muted); display:inline-block; }
.plans-setup-dot.is-ready { background:var(--ed-good-text); }
.plans-setup-dot.is-warn { background:var(--ed-warn-text); }
.plans-setup-box { border:1px solid var(--ed-border); border-radius:var(--ed-radius-sm); padding:10px; background:var(--ed-surface-well); display:grid; gap:8px; }
.plans-setup-status-line { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:6px; font-size:12px; }
.plans-setup-step { display:grid; gap:5px; padding-top:7px; border-top:1px solid var(--ed-border); font-size:12px; }
.plans-setup-cmd-row { display:flex; flex-wrap:wrap; align-items:center; gap:6px; }
.plans-setup-cmd { flex:1; min-width:160px; padding:5px 8px; border-radius:var(--ed-radius-xs); background:var(--ed-surface); border:1px solid var(--ed-border); font-family:var(--ed-font-mono,monospace); font-size:11.5px; overflow-wrap:anywhere; }
.plans-setup-path-row { display:flex; flex-wrap:wrap; gap:6px; align-items:center; }
.plans-setup-path-input { flex:1; min-width:180px; min-height:28px; padding:3px 8px; border-radius:var(--ed-radius-xs); border:1px solid var(--ed-border); background:var(--ed-surface); color:var(--ed-ink); font-size:12px; }
.plans-setup-log { max-height:140px; font-size:11px; margin:0; }
.plans-setup-note { font-size:11px; color:var(--ed-ink-secondary); line-height:1.4; }
.plans-setup-check { display:flex; align-items:center; gap:6px; font-size:12px; cursor:pointer; }
@media (max-width:480px) {
  .plans-roles-row, .plans-role-cards { grid-template-columns:minmax(0,1fr); }
  .plans-quota-bar { grid-template-columns:minmax(0,1fr); }
  .plans-role-menu { left:0; right:0; }
}
`;
}
