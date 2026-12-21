import { formatCurrencyAmount } from './core/currency';
import { estimateCoverage, formatCompactTokens } from './webview-requests-tab';
import { formatNumber, escapeHtml } from './i18n-core';
import { esc, formatFullDateMinute, formatFullDateTime } from './webview-helpers';
import { sessionCallIndex, stableSession, type SessionCall, type SessionFilters, type SessionItem, type SessionMetric, type SessionResult,
    type SessionSelection, type SessionsSource, type SessionTotals } from './webview-sessions-data';

export interface SessionsViewState {
    metric: SessionMetric;
    top: 'tokens' | 'cost' | 'focus';
    histogram: 'requests' | 'tools' | 'focus';
}

function tokens(value: number | null): string {
    return value === null ? '—' : (value < 0 ? '−' : '') + formatCompactTokens(Math.abs(value));
}

function time(ms: number | null) {
    return ms === null ? '—' : formatFullDateMinute(new Date(ms).toISOString());
}
function date(ms: number): string { return time(ms).slice(0, 10); }
function period(start: number, end: number): string {
    return date(start) + (date(end - 1) !== date(start) ? ' – ' + date(end - 1) : '');
}

export function sessionsView(source: SessionsSource) {
    const count = (value: number) => formatNumber(value, undefined, source.language);
    const known = (n: number) => source.historyNotice ? n ? count(n) + ' / —' : '—' : count(n);
    // Only fixed control labels use the panel's compact bilingual markup.
    const compact = (text: string) => text;
    const money = (usd: number | null) => usd === null ? 'Unknown' : formatCurrencyAmount(usd, source.currency);
    const price = (s: SessionTotals) => s.requests ? money(s.cost) + (s.priced && s.priced < s.requests ? '+' : '') : '—';
    const duration = (ms: number | null) => ms === null ? '—' : ms < 60000 ? +(ms / 1000).toFixed(1) + 's'
        : ms < 3600000 ? +(ms / 60000).toFixed(1) + 'm' : +(ms / 3600000).toFixed(1) + 'h';
    const missing = 'Record unavailable. Check filters or refresh.';
    const empty = () => '<div class="sx-empty">' + (source.historyNotice ? 'No visible matches' : 'No matching sessions')
        + ' <button type="button" data-sx-reset>' + 'Clear filters' + '</button></div>';
    const labels = {
        tokens: source.technical ? 'Token' : 'Tokens', output: 'Output', requests: 'Requests', sessions: 'Sessions',
        cost: 'Est. cost', focus: 'Active time',
    };
    const sorts: Record<string, string> = {
        recent: 'Recent', oldest: 'Oldest first', title: 'Title',
        tokens: labels.tokens + ' ↓', requests: labels.requests + ' ↓', cost: labels.cost + ' ↓', focus: labels.focus + ' ↓',
    };
    const scopes: Record<string, string> = {
        '': 'Scope', current: 'Current Workspace', currentrepo: 'Current Repo',
        running: 'Running', recordable: 'Backup Ready',
    };
    const tools: Record<string, string> = {
        read: 'Read', exec: 'Execute', edit: 'Edit', grep: 'Search',
        write: 'Write', glob: 'Find files', subagent: 'Agents', mcp: 'MCP', other: 'Other',
    };
    const span = (days: number) => days ? days === 1 ? 'Today' : days + ' days' : 'All';
    const weekday = (idx: number) => ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][Math.floor(idx / 24)];
    const hour = (idx: number) => weekday(idx) + ' ' + String(idx % 24).padStart(2, '0') + ':00';
    const projectNames = new Map<string, string>();
    const modelNames = new Set<string>();
    for (const i of source.items) {
        if (i.workspace) { projectNames.set(i.workspace, i.project); }
        if (i.calls.length) { i.calls.forEach(c => { if (c.model) { modelNames.add(c.model); } }); }
        else if (i.model) { modelNames.add(i.model); }
    }
    const select = (key: string, name: string, options: string[][]) =>
        '<select id="sx-' + key + '" data-sx-field="' + key + '" aria-label="' + esc(name) + '">'
        + options.map(([v, text]) => '<option value="' + esc(v) + '">' + esc(text) + '</option>').join('') + '</select>';
    const toggle = (key: string, value: string, text: string, active: boolean, disabled = false) =>
        '<button type="button" id="sx-' + key + '-' + value + '" data-sx-' + key + '="' + value + '" aria-pressed="'
        + active + '"' + (disabled ? ' disabled' : '') + '>' + (key === 'range' ? esc(text) : compact(text)) + '</button>';
    const providerLabel = (p?: string) => p === 'claude-code' ? 'Claude' : p === 'codex' ? 'Codex' : 'Gemini';
    const taskStatusText = (st?: string) => st === 'todo' ? 'Queued'
        : st === 'in_progress' ? 'In progress'
        : st === 'review' ? 'In review'
        : st === 'changes_requested' ? 'Changes req.'
        : st === 'done' ? 'Done'
        : st === 'blocked' ? 'Blocked' : '';
    const itemByKey = new Map(source.items.map(s => [s.key, s]));
    const providerSet = new Set(source.items.map(s => s.provider || 'antigravity'));
    function controls() {
        return '<div class="sx-toolbar"><input type="search" id="historySearchInput" data-sx-field="query" autocomplete="off" spellcheck="false" aria-label="'
            + 'Search sessions' + '" placeholder="' + 'Title, project, model' + '">'
            + '<div class="sx-range sx-switch">' + [1,7,30,90,0].map(d => toggle('span', String(d), span(d), !d)).join('') + '</div>'
            + select('project', 'Project', [['','Project'], ...projectNames])
            + select('model', 'Model', [['','Model'], ...Array.from(modelNames).sort().map(m => [m,m])])
            + select('scope', 'Session filter', Object.entries(scopes))
            + (providerSet.size > 1 ? select('provider', 'AI Provider', [
                ['', 'All AIs'],
                ['claude-code', 'Claude Code'],
                ['antigravity', 'Antigravity (Gemini)'],
                ['codex', 'Codex'],
            ]) : '')
            + '</div>'
            + '<div data-sx-chips class="sx-chips"></div><div role="status" data-sx-error></div>';
    }
    function listControls() {
        return '<div class="sx-list-tools"><h3>' + compact(labels.sessions) + ' <span data-sx-count aria-live="polite">' + known(source.items.length)
            + '</span></h3><div class="sx-switch">' + toggle('layout','list','List',true)
            + toggle('layout','project','Projects',false)
            + (source.items.some(s => s.parent) ? toggle('layout','tree','Tree',false) : '') + '</div>'
            + select('sort', 'Sort sessions',Object.entries(sorts)) + '</div>';
    }
    function chips(f: SessionFilters) {
        const [start,end] = f.bucket.split('-').map(Number);
        const labelsByKey: Record<keyof SessionFilters,string> = {
            overview: f.overview ? 'Overview' + ' · ' + time(f.overview.from) + ' – ' + time(f.overview.to) : '',
            span: f.span ? span(f.span) : '', query: f.query, model: f.model && 'Model' + ' · ' + f.model,
            project: f.project ? 'Project' + ' · ' + (projectNames.get(f.project) || 'Missing project') : '',
            scope: f.scope && scopes[f.scope], sort: f.sort === 'recent' ? '' : sorts[f.sort],
            bucket: f.bucket ? period(start,end) : '',
            tool: f.tool && tools[f.tool], hour: f.hour && hour(Number(f.hour)),
            provider: f.provider ? providerLabel(f.provider) : '',
        };
        const parts = Object.entries(labelsByKey).filter(([,value]) => value).map(([key, value]) =>
            '<button type="button" id="sx-clear-' + key + '" data-sx-pick="' + key + '" aria-label="'
                + 'Remove' + ' ' + esc(value) + '"><span>' + esc(value) + '</span> ×</button>');
        if (parts.length > 1) { parts.push('<button type="button" data-sx-reset>' + 'Reset all' + '</button>'); }
        return parts.join('');
    }

    function line({item, totals: s, last, calls}: SessionResult) {
        const models = [...new Set(calls.map(c => c.model).filter(Boolean))];
        const model = models.length ? (calls[sessionCallIndex(calls)]?.model || models[0]) + (models.length > 1 ? ' +' + (models.length - 1) : '') : !calls.length && item.model;
        const meta = [item.project, model, last === null ? 'Time unknown' : time(last)].filter(Boolean);
        const prov = item.provider || 'antigravity';
        const effectiveStatus = item.taskStatus || (item.running ? 'in_progress' : undefined);
        return '<span class="sx-title">'
            + '<span class="sx-provider-badge" data-provider="' + esc(prov) + '">' + esc(providerLabel(prov)) + '</span>'
            + '<strong>' + esc(item.title) + '</strong>'
            + (item.current ? '<b>' + compact('Current') + '</b>' : '')
            + (effectiveStatus ? '<span class="sx-task-pill" data-task-status="' + esc(effectiveStatus) + '">' + esc(taskStatusText(effectiveStatus)) + '</span>' : '')
            + '<small>' + esc(meta.join(' · ')) + '</small></span>'
            + '<span class="sx-amount">' + (s.requests ? tokens(s.tokens) + ' ' + compact(labels.tokens) : source.historyNotice ? '—' : compact('No requests'))
            + '<small>' + (s.requests ? count(s.requests) + ' ' + compact(labels.requests) + ' · ' + esc(price(s)) : item.steps !== undefined
                ? compact(count(item.steps) + ' steps') : '') + '</small></span>';
    }

    function hotlinks({ item }: SessionResult): string {
        const parts: string[] = [];
        if (item.parent) {
            const p = itemByKey.get(item.parent);
            parts.push('<button type="button" class="sx-hotlink" data-sx-open="' + esc(item.parent) + '">↑ ' + esc(p ? p.title.slice(0, 28) : 'Parent') + '</button>');
        }
        const kids = item.childKeys ?? [];
        if (kids.length === 1) {
            const k = itemByKey.get(kids[0]);
            parts.push('<button type="button" class="sx-hotlink" data-sx-open="' + esc(kids[0]) + '">↓ ' + esc(k ? k.title.slice(0, 24) : 'Subtask') + '</button>');
        } else if (kids.length > 1) {
            parts.push('<button type="button" class="sx-hotlink" data-sx-open="' + esc(kids[0]) + '">↓ ' + count(kids.length) + ' ' + esc('sub') + '</button>');
        }
        for (const pid of (item.linkedPlanIds ?? []).slice(0, 2)) {
            parts.push('<button type="button" class="sx-hotlink is-plan" data-plan-focus="' + esc(pid) + '">⇄ ' + esc(pid) + '</button>');
        }
        return parts.join('');
    }

    function detail(item: SessionItem, id?: string, matched?: SessionCall[], all = !matched, canReturn = false) {
        const calls = all || !matched ? item.calls : matched;
        const index = sessionCallIndex(calls,id);
        const call = calls[index];
        const cell = (name: string, value: string) => '<div><dt>' + esc(name) + '</dt><dd>' + esc(value) + '</dd></div>';
        const back = (canReturn ? '<button type="button" id="sx-return" data-sx-return>← '
            + 'Back to original request' + '</button>' : '')
            + '<button type="button" id="sx-back" data-sx-back>← ' + 'Back to sessions' + '</button>';
        const jump = (requestId?: string) => stableSession(item.key) && item.calls.length
            ? '<button type="button" id="sx-' + (requestId ? 'locate' : 'requests') + '" data-sx-requests="' + item.key + '" data-sx-id="' + esc(requestId || '') + '">'
                + (requestId ? 'Locate in Requests' : 'All requests') + ' →</button>' : '';
        const full = 'Whole session';
        const range = matched && item.calls.length ? '<div class="sx-switch">'
            + toggle('range','matches','Matching' + ' ' + count(matched.length),!all)
            + toggle('range','all',full + ' ' + count(item.calls.length),all) + '</div>' : '';
        const max = calls.reduce((m,c) => Math.max(m,(c.input ?? 0) + (c.output ?? 0)), 1);
        const start = Math.max(0, Math.min(calls.length - 36,index - 18));
        const bar = (i: number) => {
            const c = calls[i];
            const amount = (c.input ?? 0) + (c.output ?? 0);
            const label = labels.requests + ' ' + (i + 1) + ' · ' + time(c.at) + ' · ' + c.model + ' · '
                + (c.input === null && c.output === null ? '—' : tokens(amount) + ' ' + labels.tokens);
            return '<button type="button" aria-label="' + esc(label) + '" aria-pressed="' + (i === index)
                + '" data-sx-request="' + esc(c.id || '') + '" id="sx-call-' + (c.id ? esc(c.id.slice(2)) : i) + '"' + (c.id ? '' : ' disabled') + '>'
                + '<i style="height:' + amount / max * 100 + '%"></i></button>';
        };
        const hop = (offset: number) => {
            const target = calls[index + offset];
            return '<button type="button" id="sx-hop-' + (offset < 0 ? 'prev' : 'next') + '" data-sx-request="' + esc(target?.id || '')
                + '"' + (target?.id ? '' : ' disabled') + '>' + (offset < 0 ? 'Previous' : 'Next') + '</button>';
        };
        const facts = (item.steps !== undefined ? cell('Steps', count(item.steps)) : '')
            + cell('Updated',time(item.updated))
            + (item.used !== undefined && item.limit ? cell('Current context', (item.estimated ? '≈' : '')
                + tokens(item.used) + ' / ' + tokens(item.limit) + ' · ' + (item.used / item.limit * 100).toFixed(1) + '%') : '');
        const status = call?.status === 'failed' ? 'Failed' : call?.status === 'retried'
            ? 'Succeeded after retry' : call?.status === 'ok' ? 'Succeeded' : 'Status unknown';
        const origin = call?.source === 'history' ? 'Local history' : call?.source?.toUpperCase();
        const prov = item.provider || 'antigravity';
        const effectiveStatus = item.taskStatus || (item.running ? 'in_progress' : undefined);
        const linkParts: string[] = [];
        if (item.parent) {
            const p = itemByKey.get(item.parent);
            linkParts.push('<button type="button" class="sx-hotlink" data-sx-open="' + esc(item.parent) + '">↑ ' + esc('Parent') + (p ? ': ' + esc(p.title.slice(0, 32)) : '') + '</button>');
        }
        for (const ck of (item.childKeys ?? []).slice(0, 6)) {
            const c = itemByKey.get(ck);
            linkParts.push('<button type="button" class="sx-hotlink" data-sx-open="' + esc(ck) + '">↓ ' + esc(c ? c.title.slice(0, 28) : 'Subtask') + '</button>');
        }
        for (const pid of (item.linkedPlanIds ?? []).slice(0, 4)) {
            linkParts.push('<button type="button" class="sx-hotlink is-plan" data-plan-focus="' + esc(pid) + '">⇄ ' + esc('Plan') + ': ' + esc(pid) + '</button>');
        }
        return '<section class="sx-detail" data-turn-drawer="true" data-session-handle="' + esc(item.key)
            + '" data-request-id="' + esc(call?.id ?? '') + '"><div class="sx-head">' + back + '</div>'
            + '<div class="sx-detail-badges"><span class="sx-provider-badge" data-provider="' + esc(prov) + '">' + esc(providerLabel(prov)) + '</span>'
            + (effectiveStatus ? '<span class="sx-task-pill" data-task-status="' + esc(effectiveStatus) + '">' + esc(taskStatusText(effectiveStatus)) + '</span>' : '') + '</div>'
            + (linkParts.length ? '<div class="sx-hotlinks">' + linkParts.join('') + '</div>' : '')
            + range
            + (call ? '<h4>' + (range ? '' : full + ' · ') + 'Tokens per request' + (calls.length > 36
                ? ' · ' + (start + 1) + '–' + (start + 36) + ' / ' + count(calls.length) : '') + '</h4><div class="sx-timeline">'
                + calls.slice(start,start + 36).map((_,i) => bar(i + start)).join('') + '</div>'
                + '<div class="sx-head">' + hop(-1) + '<strong aria-live="polite">' + labels.requests + ' ' + (index + 1) + ' / ' + calls.length
                + '</strong>' + hop(1) + '</div><h4>' + esc(call.model) + ' · <span data-sx-status="' + esc(call.status ?? '') + '">' + status + '</span></h4>'
                + '<p>' + esc([origin, call.at ? formatFullDateTime(new Date(call.at).toISOString()) : 'Time unknown',
                    call.compacted ? 'Compaction' : '', call.rewound ? 'Rewind' : ''].filter(Boolean).join(' · ')) + '</p>'
                + '<dl>' + cell('Input incl. cache', tokens(call.input))
                + cell(labels.output,tokens(call.output)) + cell('Cache read',tokens(call.read)) + cell(labels.cost,money(call.cost))
                + (call.context !== undefined ? cell('Context at request (estimated)', '≈' + tokens(call.context)) : '')
                + (call.delta !== undefined ? cell('Context change (estimated)', '≈' + (call.delta > 0 ? '+' : '') + tokens(call.delta)) : '')
                + (call.ttft ? cell('First token',call.ttft.toFixed(2) + 's') : '')
                + (call.stream ? cell('Streaming',call.stream.toFixed(2) + 's') : '')
                + (call.tools?.length ? cell('Tool types', [...new Set(call.tools)].map(t => tools[t]).join(' · ')) : '')
                + '</dl>' + (stableSession(item.key) ? '<p>' + 'Opens all dates for this session in Requests.'
                    + '</p><div class="sx-head">' + jump() + (call.id ? jump(call.id) : '') + '</div>' : '')
                : '<p>' + (source.historyNotice ? esc(source.historyNotice) : 'No recorded requests') + '</p>')
            + '<div data-sx-error role="status"></div><h4>' + full + '</h4><dl>' + facts + '</dl>'
            + '</section>';
    }
    function analytics(v: SessionSelection, f: SessionFilters, state: SessionsViewState, expanded: boolean) {
        const s = v.totals;
        const unavailable = (m: SessionMetric) => m !== 'sessions' && (!s.requests || s[m] === null);
        const metric = unavailable(state.metric) ? (s.requests ? 'requests' : 'sessions') : state.metric;
        const unknown = source.historyNotice && !s.requests;
        const box = (label: string, value: string, note: string) => {
            const withheld = unknown && label !== labels.sessions;
            return '<div><dt>' + esc(label) + '</dt><dd>' + (withheld ? '—' : esc(value))
                + '</dd><small>' + (withheld ? '' : esc(note)) + '</small></div>';
        };
        const distribution = v.results.filter(r => r.calls.length).map(r => r.calls.length).sort((a,b) => a-b);
        const n = distribution.length;
        const median = (distribution[Math.floor((n-1)/2)] + distribution[Math.floor(n/2)]) / 2;
        const p90 = count(distribution[Math.ceil(n * .9)-1] ?? 0);
        const summary = '<dl class="sx-summary">'
            + box(labels.sessions, known(v.results.length),count(v.projectCount) + ' projects')
            + box(labels.tokens,tokens(s.tokens),'In ' + tokens(s.input) + ' · ' + 'Out ' + tokens(s.output))
            + box(labels.requests,known(s.requests), n ? 'Across ' + count(n) + ' sessions · Median ' + count(median) + ' · '
                + (source.technical ? 'P90 ' : '90% ≤ ') + p90 : '—')
            + box(labels.cost,price(s),s.requests ? estimateCoverage(s.priced,s.requests,source.language) : 'No requests')
            + box('Cache read',tokens(s.cacheRead),s.cacheBase ? 'Hit ' + ((s.cacheRead ?? 0) * 100 / s.cacheBase).toFixed(1) + '%' : '—')
            + box(labels.focus,duration(s.focus),'Gaps < 5 min') + '</dl>';
        const [start,end] = f.bucket.split('-').map(Number);
        const scope = '<small>' + compact(f.bucket ? period(start,end) : f.overview ? 'Overview' : f.span ? span(f.span) : 'All dates') + '</small>';
        const toggleSummary = '<button type="button" data-sx-charts id="sx-charts">'
            + compact(unknown ? 'Summary' : 'Summary & charts') + '</button>';
        const control = '<button type="button" id="sx-activity" data-sx-activity aria-expanded="' + expanded + '">'
            + compact('Activity') + '</button>';
        const header = '<div class="sx-analysis-bar">' + scope + toggleSummary + (unknown ? '' : control) + '</div>' + summary;
        if (unknown) { return '<div class="sx-pending">' + header + '</div>'; }
        const metricButtons = (type: 'metric' | 'top', list: SessionMetric[]) => '<div class="sx-switch">'
            + list.map(m => toggle(type,m,labels[m],(type === 'metric' ? metric : state.top) === m, unavailable(m))).join('') + '</div>';
        const value = (b: SessionSelection['bins'][number]) => metric === 'sessions' ? b.sessions : b.totals[metric];
        const maximum = Math.max(0,...v.bins.map(b => value(b) ?? 0)) || 1;
        const display = (key: SessionMetric, num: number | null, totals: SessionTotals) =>
            key === 'cost' ? price(totals) : key === 'focus' ? duration(num)
                : key === 'requests' || key === 'sessions' ? count(num ?? 0) : tokens(num);
        const options = [['','Filter dates']];
        if (f.bucket && !v.bins.some(b => b.key === f.bucket)) { options.push([f.bucket,period(start,end)]); }
        const timed = v.bins.reduce((sum,b) => sum + b.totals.requests,0);
        const chart = '<div class="sx-trend"><div class="sx-head"><h3>' + 'Trend' + ' · '
            + labels[metric] + (metric === 'output' ? ' (' + labels.tokens + ')' : '') + '</h3>'
            + metricButtons('metric',['tokens','output','requests','sessions','cost','focus'])
            + '</div><small>' + (metric === 'sessions'
                ? 'Sessions without requests use the last update.'
                : 'Timed requests' + ' ' + count(timed) + ' / ' + count(s.requests))
            + '</small><div class="sx-bars">' + v.bins.map(b => {
                const num = value(b);
                const amount = f.bucket && (b.start >= end || b.end <= start) ? '' : display(metric,num,b.totals);
                const label = period(b.start,b.end) + (amount ? ' · ' + labels[metric] + ' ' + amount : '');
                options.push([b.key, label]);
                return '<button type="button" id="sx-day-' + b.key + '" data-sx-pick="bucket" data-value="' + b.key
                    + '" aria-pressed="' + (b.key === f.bucket) + '" aria-label="' + esc(label) + '">'
                    + '<span>' + esc(label) + '</span><i style="height:' + (num ?? 0) * 100 / maximum + '%">'
                    + (v.bins.length <= 7 && amount.length <= 6 ? '<b>' + esc(amount) + '</b>' : '') + '</i></button>';
            }).join('') + '</div><div class="sx-head"><small>' + date(v.bins[0].start)
            + '</small><small>' + date(v.bins[v.bins.length-1].end-1) + '</small></div>' + select('bucket',options[0][1],options) + '</div>';
        const rank = (type: 'project'|'model', title: string, rows: SessionSelection['projects']) =>
            '<div class="sx-rank"><h3>' + title + '<small>' + (s.tokens === null ? labels.sessions : labels.tokens) + '</small></h3>'
            + (rows.slice(0,5).map((r,i) => {
                const amount = s.tokens === null ? r.sessions : r.totals.tokens;
                const pct = amount ? 100 * amount / (s.tokens ?? v.results.length) : 0;
                const key = Array.from(r.key,c => c.codePointAt(0)).join('-');
                return '<button type="button" data-sx-pick="' + type + '" id="sx-' + type + '-' + key + '" data-value="' + esc(r.key)
                    + '" aria-pressed="' + (r.key === f[type]) + '"><span>' + esc(r.label)
                    + '</span><i><b style="width:' + pct + '%;background:var(--c' + (i + 1)
                    + ')"></b></i><strong>' + (s.tokens === null ? count(r.sessions) : tokens(amount)) + '</strong></button>';
            }).join('') || '<small>' + 'No attribution' + '</small>') + '</div>';
        return header + '<div class="sx-charts">' + chart + rank('project','Projects',v.projects)
            + rank('model','Models',v.models) + '</div>'
            + (expanded ? activity(v,f,state,metricButtons('top',['tokens','cost','focus'])) : '');
    }

    function activity(v: SessionSelection, f: SessionFilters, state: SessionsViewState, buttons: string) {
        const peak = Math.max(...v.hours);
        const heat = '<div><h3>' + 'Requests by local hour' + '</h3>' + (peak
            ? '<div class="sx-heat">' + v.hours.map((count,i) =>
                (i % 24 ? '' : '<small>' + weekday(i) + '</small>') + '<button type="button" data-sx-pick="hour" id="sx-hour-'
                + i + '" data-value="' + i + '" aria-pressed="' + (f.hour === String(i)) + '" aria-label="' + hour(i) + ' · '
                + count + '" style="--sx-weight:' + count / peak * 100 + '%"' + (!count ? ' disabled' : '') + '></button>').join('')
                + '</div><small>00 ─ 23 · ' + 'Peak ' + hour(v.hours.indexOf(peak)) + ' · ' + peak + '</small>'
                + select('hour','Local hour',[['','Filter hours'],
                    ...v.hours.flatMap((n,i) => n ? [[String(i),hour(i) + ' · ' + count(n)]] : [])])
            : '<small>' + 'No timed requests' + '</small>') + '</div>';
        const top = v.results.filter(r => r.totals[state.top] !== null)
            .sort((a,b) => (b.totals[state.top] ?? 0) - (a.totals[state.top] ?? 0)).slice(0,5);
        const leaders = '<div class="sx-rank"><div class="sx-head"><h3>' + 'Top sessions' + ' · ' + labels[state.top] + '</h3>' + buttons
            + '</div>' + (top.map(({item,totals}) => '<button type="button" data-sx-open="' + esc(item.key) + '" id="sx-top-'
                + esc(item.key.replace(':','-')) + '"><span>' + esc(item.title) + '</span><strong>'
                + esc(state.top === 'cost' ? price(totals) : state.top === 'focus' ? duration(totals.focus) : tokens(totals.tokens))
                + '</strong></button>').join('') || '<small>' + 'No measured sessions' + '</small>') + '</div>';
        const hist = state.histogram;
        const samples = v.results.map(r => hist === 'focus' ? r.totals.focus === null ? null : r.totals.focus / 60000
            : hist === 'requests' ? r.calls.length || null : r.calls.reduce((n,c) => n + (c.tools?.length ?? 0),0) || null)
            .filter((n): n is number => n !== null);
        const shape = '<div><h3>' + 'Distribution' + ' · ' + count(samples.length) + ' ' + labels.sessions + '</h3><div class="sx-switch">'
            + ['requests','focus','tools'].map(k => toggle('histogram',k,k === 'tools' ? 'Tools' :
                k === 'focus' ? 'Minutes' : labels.requests,k === hist,
                k === 'focus' && v.totals.focus === null || k === 'tools' && !v.tools.size)).join('') + '</div>'
            + (samples.length ? [0,5,10,30,60].map((lo,i,limits) => {
                const hi = limits[i+1] ?? Infinity;
                const count = samples.filter(n => n >= lo && n < hi).length;
                return '<div class="sx-bin"><span>' + lo + (hi === Infinity ? '+' : ' – &lt;' + hi) + '</span><i><b style="width:'
                    + 100 * count / samples.length + '%"></b></i>' + count + '</div>';
            }).join('') : '—') + '</div>';
        const mix = '<div class="sx-rank"><h3>' + 'Tool records by type' + '</h3>'
            + ([...v.tools].sort((a,b) => b[1] - a[1]).map(([key,count]) => '<button type="button" data-sx-pick="tool" id="sx-tool-'
                + esc(key) + '" data-value="' + esc(key) + '" aria-pressed="' + (f.tool === key) + '"><span>' + esc(tools[key])
                + '</span><strong>' + count + '</strong></button>').join('') || '<small>' + 'No tool data' + '</small>') + '</div>';
        return '<div class="sx-analysis" data-sessions-activity="true">' + heat + leaders + shape + mix + '<small>'
            + 'Active time sums gaps under five minutes between consecutive matching requests per session, excluding known orchestration. Costs cover priced requests only.'
            + '</small></div>';
    }
    return { count: known, controls, listControls, line, hotlinks, detail, chips, analytics, missing, empty };
}
