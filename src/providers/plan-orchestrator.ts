// ─── Cross-AI Roadmap & Plan Orchestrator Core ─────────────────────────────
// Pure Node/TS module for reading, updating, linking, and handing off
// Markdown roadmaps & detailed task plans in `<workspace>/.agents/plans/`.
//
// Features:
//   - Deterministic YAML-subset frontmatter parser & lossless patch updater
//   - Parent / child / dependent task graph & linked AI session maps
//   - Atomic writes (tmp + rename) strictly confined to `plansDir`
//   - Quota-aware provider recommendation across Claude Code, Antigravity, Codex
//   - Scoped handoff prompts (`plan` | `implement` | `review` | `fix`) with
//     secret redaction via `redactSecretsFromText`
//
// Zero VS Code, DOM, network, or external npm dependencies.

import * as fs from 'fs';
import * as path from 'path';
import type { ModelConfig, UserQuotaSummary } from '../models';
import { redactSecretsFromText } from './context-transfer';
import type { MultiProviderSnapshot, ProviderQuotaSnapshot } from './types';

export type OrchestratorProvider = 'claude-code' | 'antigravity' | 'codex';

export type PlanRole = 'planner' | 'implementer' | 'reviewer';

export type PlanStatus =
    | 'todo'
    | 'in_progress'
    | 'review'
    | 'changes_requested'
    | 'done'
    | 'blocked';

export type PlanHandoffMode = 'plan' | 'implement' | 'review' | 'fix' | 'continue';

export interface PlanHandoffEntry {
    id: string;
    planId: string;
    filePath: string;
    relPath: string;
    mode: PlanHandoffMode;
    targetProvider: OrchestratorProvider;
    createdAtIso: string;
    title: string;
    reason?: string;
    bucket?: 'todo' | 'done' | 'handoffs';
    mtimeMs: number;
}

export interface PlanLinkedSessions {
    planner?: string;
    implementer?: string;
    reviewer?: string;
}

export interface PlanChecklistItem {
    /** 1-based line number in the markdown file. */
    line: number;
    text: string;
    checked: boolean;
}

export interface PlanReviewNote {
    line: number;
    author: string;
    severity: 'blocking' | 'minor' | 'info';
    text: string;
    resolved: boolean;
}

export interface PlanDocument {
    id: string;
    filePath: string;
    relPath: string;
    title: string;
    status: PlanStatus;
    parentId: string | null;
    planner: OrchestratorProvider;
    implementer: OrchestratorProvider;
    reviewer: OrchestratorProvider;
    round: number;
    maxRounds: number;
    dependsOn: string[];
    linkedSessions: PlanLinkedSessions;
    targetFiles: string[];
    verifyCommands: string[];
    goal: string;
    checklist: PlanChecklistItem[];
    acceptanceCriteria: string[];
    reviewNotes: PlanReviewNote[];
    doneCount: number;
    totalCount: number;
    openReviewCount: number;
    blockingReviewCount: number;
    isMaxRoundsReached: boolean;
    mtimeMs: number;
    /** Directory containing `plan.md` (when using the clean folder-per-plan layout). */
    planDir?: string | null;
    /** Persisted task transfer / handoff .md files in `<plan>/todo/`, `<plan>/done/`, or legacy `handoffs/`. */
    handoffs?: PlanHandoffEntry[];
}

export interface RoadmapSummaryCounts {
    total: number;
    todo: number;
    inProgress: number;
    review: number;
    changesRequested: number;
    done: number;
    blocked: number;
}

export interface RoadmapSnapshot {
    workspaceRoot: string;
    plansDir: string;
    exists: boolean;
    roadmapPath: string | null;
    executionLogPath?: string | null;
    plans: PlanDocument[];
    childrenByParentId: Record<string, string[]>;
    plansBySessionId: Record<string, string[]>;
    handoffsByPlanId?: Record<string, PlanHandoffEntry[]>;
    summary: RoadmapSummaryCounts;
    scannedAtMs: number;
}

export interface PlanDefaultRoles {
    planner?: OrchestratorProvider;
    implementer?: OrchestratorProvider;
    reviewer?: OrchestratorProvider;
}

export interface PlansConfig {
    plansDir: string | undefined;
    defaults: Required<PlanDefaultRoles>;
    cliRunnerEnabled: boolean;
}

export interface PlanSettingsLike {
    plansDir?: string;
    planDefaultPlanner?: OrchestratorProvider;
    planDefaultImplementer?: OrchestratorProvider;
    planDefaultReviewer?: OrchestratorProvider;
    planCliRunnerEnabled?: boolean;
}

export interface VscodeConfigLike {
    get<T>(key: string, defaultValue: T): T;
}

export function resolvePlansConfig(
    shared: PlanSettingsLike,
    vscodeCfg?: VscodeConfigLike | null,
): PlansConfig {
    const rawDir = vscodeCfg
        ? vscodeCfg.get<string>('plans.dir', shared.plansDir ?? '')
        : (shared.plansDir ?? '');
    const trimmedDir = typeof rawDir === 'string' ? rawDir.trim() : '';
    const plannerRaw = vscodeCfg
        ? vscodeCfg.get<string>('plans.defaultPlanner', shared.planDefaultPlanner ?? 'claude-code')
        : (shared.planDefaultPlanner ?? 'claude-code');
    const implRaw = vscodeCfg
        ? vscodeCfg.get<string>('plans.defaultImplementer', shared.planDefaultImplementer ?? 'antigravity')
        : (shared.planDefaultImplementer ?? 'antigravity');
    const revRaw = vscodeCfg
        ? vscodeCfg.get<string>('plans.defaultReviewer', shared.planDefaultReviewer ?? 'codex')
        : (shared.planDefaultReviewer ?? 'codex');
    const cliEnabledRaw = vscodeCfg
        ? vscodeCfg.get<boolean>('plans.cliRunnerEnabled', Boolean(shared.planCliRunnerEnabled))
        : Boolean(shared.planCliRunnerEnabled);
    return {
        plansDir: trimmedDir || undefined,
        defaults: {
            planner: normalizeOrchestratorProvider(plannerRaw, 'claude-code'),
            implementer: normalizeOrchestratorProvider(implRaw, 'antigravity'),
            reviewer: normalizeOrchestratorProvider(revRaw, 'codex'),
        },
        cliRunnerEnabled: Boolean(cliEnabledRaw),
    };
}

export interface PlanMutationOptions {
    workspaceRoot?: string;
    defaults?: PlanDefaultRoles;
    expectedMtimeMs?: number;
}

export interface PlanMutationResult {
    ok: boolean;
    error?: string;
    stale?: boolean;
    plan?: PlanDocument;
}

export interface ScanRoadmapOptions {
    plansDir?: string;
    defaults?: PlanDefaultRoles;
    nowMs?: number;
}

export interface ProviderQuotaStanding {
    provider: OrchestratorProvider;
    label: string;
    fiveHourRemainingPct: number | null;
    weeklyRemainingPct: number | null;
    /** Tightest remaining window (`min(5h, 7d)` when both present), or null if unavailable. */
    effectiveRemainingPct: number | null;
    bottleneckWindow?: '5h' | '7d' | 'both' | null;
    isLowQuota?: boolean;
    isExhausted?: boolean;
    available?: boolean;
    unavailableReason?: string | null;
    updatedAtMs: number | null;
    source: string | null;
}

export interface ProviderQuotaRecommendation {
    provider: OrchestratorProvider;
    label: string;
    effectiveRemainingPct: number | null;
    fiveHourRemainingPct: number | null;
    weeklyRemainingPct: number | null;
    bottleneckWindow?: '5h' | '7d' | 'both' | null;
    isLowQuota?: boolean;
    isExhausted?: boolean;
    available?: boolean;
    recommended: boolean;
    reasonEn: string;
}

export interface PlanRoleSwitchSuggestion {
    role: PlanRole;
    currentProvider: OrchestratorProvider;
    currentStanding: ProviderQuotaStanding;
    suggestedProvider: OrchestratorProvider;
    suggestedStanding: ProviderQuotaStanding;
    reason: 'exhausted' | 'low' | 'unavailable';
    messageEn: string;
}

export interface WorkspaceOnboardingCheck {
    hasAgentsDir: boolean;
    existingAgentsSubdirs: string[];
    missingAgentsSubdirs: string[];
    hasAgentsMd: boolean;
    duplicateRuleFiles: string[];
    foundDocFiles: string[];
}

export interface ProviderAvailabilitySummary {
    available: OrchestratorProvider[];
    unavailable: OrchestratorProvider[];
    reasonByProvider: Partial<Record<OrchestratorProvider, string>>;
}

export interface PlanHandoffContext {
    workspaceRoot?: string;
    roadmapPath?: string | null;
    gitDiffStat?: string | null;
    changedFiles?: readonly string[];
    userGoal?: string | null;
    overrideProvider?: OrchestratorProvider;
    availableProviders?: readonly OrchestratorProvider[];
    fallbackProvider?: OrchestratorProvider;
    lowQuotaThresholdPct?: number;
    checkpointReason?: string | null;
    handoffFileRelPath?: string | null;
    maxChars?: number;
}

export interface PlanHandoffResult {
    mode: PlanHandoffMode;
    planId: string | null;
    targetProvider: OrchestratorProvider;
    prompt: string;
    maxRoundsWarning: boolean;
}

export const DEFAULT_PLANS_REL_DIR = path.join('.agents', 'plans');
export const MAX_PLAN_FILE_BYTES = 512 * 1024;
export const DEFAULT_MAX_ROUNDS = 3;
export const LOW_QUOTA_HANDOFF_THRESHOLD_PCT = 15;

const VALID_STATUSES: readonly PlanStatus[] = [
    'todo',
    'in_progress',
    'review',
    'changes_requested',
    'done',
    'blocked',
];

const VALID_PROVIDERS: readonly OrchestratorProvider[] = [
    'claude-code',
    'antigravity',
    'codex',
];

const PROVIDER_LABELS: Record<OrchestratorProvider, string> = {
    'claude-code': 'Claude Code',
    antigravity: 'Antigravity (Gemini)',
    codex: 'Codex',
};

export function orchestratorProviderLabel(provider: OrchestratorProvider): string {
    return PROVIDER_LABELS[provider];
}

export function normalizeOrchestratorProvider(
    raw: unknown,
    fallback: OrchestratorProvider = 'antigravity',
): OrchestratorProvider {
    const clean = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
    if (clean === 'claude-code' || clean === 'claude' || clean === 'anthropic') { return 'claude-code'; }
    if (clean === 'codex' || clean === 'openai' || clean === 'chatgpt') { return 'codex'; }
    if (clean === 'antigravity' || clean === 'gemini' || clean === 'agy' || clean === 'google') { return 'antigravity'; }
    return (VALID_PROVIDERS as readonly string[]).includes(clean) ? (clean as OrchestratorProvider) : fallback;
}

export function normalizePlanStatus(raw: unknown, fallback: PlanStatus = 'todo'): PlanStatus {
    const clean = typeof raw === 'string' ? raw.trim().toLowerCase().replace(/[\s-]+/g, '_') : '';
    if (clean === 'queued' || clean === 'pending' || clean === 'open') { return 'todo'; }
    if (clean === 'inprogress' || clean === 'active' || clean === 'working' || clean === 'running') { return 'in_progress'; }
    if (clean === 'in_review' || clean === 'awaiting_review' || clean === 'ready_for_review') { return 'review'; }
    if (clean === 'changes' || clean === 'needs_fixes' || clean === 'fixes' || clean === 'fix') { return 'changes_requested'; }
    if (clean === 'completed' || clean === 'complete' || clean === 'finished' || clean === 'closed') { return 'done'; }
    return (VALID_STATUSES as readonly string[]).includes(clean) ? (clean as PlanStatus) : fallback;
}

export function isPathInsideDir(targetPath: string, baseDir: string): boolean {
    const resolvedBase = path.resolve(baseDir);
    const resolvedTarget = path.resolve(targetPath);
    const rel = path.relative(resolvedBase, resolvedTarget);
    if (!rel) { return true; }
    return !rel.startsWith('..') && !path.isAbsolute(rel);
}

/**
 * Resolve the workspace plans directory safely (defaults to `<workspaceRoot>/.agents/plans`).
 * Rejects path traversal escaping `workspaceRoot`.
 */
export function resolvePlansDir(workspaceRoot: string, override?: string | null): string {
    const root = path.resolve(workspaceRoot);
    const trimmed = typeof override === 'string' ? override.trim() : '';
    if (!trimmed) {
        return path.join(root, DEFAULT_PLANS_REL_DIR);
    }
    const candidate = path.isAbsolute(trimmed) ? path.resolve(trimmed) : path.resolve(root, trimmed);
    if (!isPathInsideDir(candidate, root) || !path.relative(root, candidate)) {
        return path.join(root, DEFAULT_PLANS_REL_DIR);
    }
    return candidate;
}

function unquoteYamlScalar(raw: string): string {
    const t = raw.trim();
    if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
        return t.slice(1, -1).replace(/\\"/g, '"').replace(/\\'/g, "'");
    }
    return t;
}

function parseInlineArray(raw: string): string[] {
    const t = raw.trim();
    if (!t.startsWith('[') || !t.endsWith(']')) { return []; }
    const inner = t.slice(1, -1).trim();
    if (!inner) { return []; }
    return inner
        .split(',')
        .map(s => unquoteYamlScalar(s))
        .filter(Boolean);
}

function parseInlineSessionsMap(raw: string): PlanLinkedSessions {
    const result: PlanLinkedSessions = {};
    const t = raw.trim();
    if (!t.startsWith('{') || !t.endsWith('}')) { return result; }
    const inner = t.slice(1, -1).trim();
    if (!inner) { return result; }
    // Split on top-level commas while respecting single/double quotes.
    const entries: string[] = [];
    let current = '';
    let quote: '"' | "'" | null = null;
    for (let i = 0; i < inner.length; i++) {
        const ch = inner[i];
        if (quote) {
            if (ch === '\\' && i + 1 < inner.length) {
                current += ch + inner[i + 1];
                i++;
                continue;
            }
            if (ch === quote) { quote = null; }
            current += ch;
        } else if (ch === '"' || ch === "'") {
            quote = ch;
            current += ch;
        } else if (ch === ',') {
            entries.push(current);
            current = '';
        } else {
            current += ch;
        }
    }
    if (current.trim()) { entries.push(current); }
    for (const entry of entries) {
        const colonIdx = entry.indexOf(':');
        if (colonIdx <= 0) { continue; }
        const k = entry.slice(0, colonIdx).trim().toLowerCase();
        const v = unquoteYamlScalar(entry.slice(colonIdx + 1));
        if (v && (k === 'planner' || k === 'implementer' || k === 'reviewer')) {
            result[k] = v;
        }
    }
    return result;
}

interface ParsedFrontmatter {
    scalars: Record<string, string>;
    lists: Record<string, string[]>;
    sessions: PlanLinkedSessions;
    bodyStartLine: number;
    hasFrontmatter: boolean;
    endOffset: number;
}

function parseFrontmatter(content: string): ParsedFrontmatter {
    const scalars: Record<string, string> = {};
    const lists: Record<string, string[]> = {};
    const sessions: PlanLinkedSessions = {};
    const normalized = content.replace(/^\uFEFF/, '');
    const m = normalized.match(/^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/);
    if (!m) {
        return { scalars, lists, sessions, bodyStartLine: 1, hasFrontmatter: false, endOffset: 0 };
    }
    const yamlBlock = m[1];
    const endOffset = m[0].length;
    const bodyStartLine = m[0].split(/\r?\n/).length;
    let activeKey = '';
    for (const rawLine of yamlBlock.split(/\r?\n/)) {
        const line = rawLine.replace(/\s+$/, '');
        if (!line.trim() || line.trim().startsWith('#')) { continue; }
        const listMatch = line.match(/^[ \t]+-[ \t]+(.*)$/);
        if (listMatch && activeKey) {
            const val = unquoteYamlScalar(listMatch[1]);
            if (val) {
                (lists[activeKey] ??= []).push(val);
            }
            continue;
        }
        const nestedKv = line.match(/^[ \t]+([a-zA-Z0-9_-]+)[ \t]*:[ \t]*(.*)$/);
        if (nestedKv && activeKey === 'sessions') {
            const k = nestedKv[1].toLowerCase();
            const v = unquoteYamlScalar(nestedKv[2]);
            if (v && (k === 'planner' || k === 'implementer' || k === 'reviewer')) {
                sessions[k] = v;
            }
            continue;
        }
        const kv = line.match(/^([a-zA-Z0-9_-]+)[ \t]*:[ \t]*(.*)$/);
        if (!kv) { continue; }
        const key = kv[1].toLowerCase();
        const rawVal = kv[2].trim();
        activeKey = key;
        if (!rawVal) {
            if (key !== 'sessions') { lists[key] ??= []; }
            continue;
        }
        if (rawVal.startsWith('[') && rawVal.endsWith(']')) {
            lists[key] = parseInlineArray(rawVal);
        } else if (key === 'sessions' && rawVal.startsWith('{') && rawVal.endsWith('}')) {
            Object.assign(sessions, parseInlineSessionsMap(rawVal));
        } else {
            scalars[key] = unquoteYamlScalar(rawVal);
        }
    }
    return { scalars, lists, sessions, bodyStartLine, hasFrontmatter: true, endOffset };
}

function sanitizePlanId(raw: string): string {
    return raw
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9._-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 64) || 'plan';
}

function parseReviewNoteLine(lineText: string, lineNo: number): PlanReviewNote | null {
    const trimmed = lineText.trim();
    if (!trimmed || trimmed.startsWith('<!--')) { return null; }
    const m = trimmed.match(/^[-*]\s+\[([ xX])\]\s*(.*)$/);
    if (!m) { return null; }
    const resolved = m[1].toLowerCase() === 'x';
    let rest = m[2].trim();
    let severity: PlanReviewNote['severity'] = 'minor';
    const sevMatch = rest.match(/^\[(blocking|blocker|critical|minor|nit|info)\]\s*/i);
    if (sevMatch) {
        const s = sevMatch[1].toLowerCase();
        severity = (s === 'blocking' || s === 'blocker' || s === 'critical')
            ? 'blocking'
            : (s === 'info' ? 'info' : 'minor');
        rest = rest.slice(sevMatch[0].length).trim();
    }
    let author = 'reviewer';
    const authMatch = rest.match(/^\(([^)]+)\)\s*/);
    if (authMatch) {
        author = authMatch[1].trim() || 'reviewer';
        rest = rest.slice(authMatch[0].length).trim();
    }
    if (!rest) { return null; }
    return { line: lineNo, author, severity, text: rest, resolved };
}

export function parsePlanMarkdown(
    content: string,
    meta: { filePath: string; workspaceRoot: string; mtimeMs?: number; defaults?: PlanDefaultRoles },
): PlanDocument {
    const fm = parseFrontmatter(content);
    const lines = content.replace(/^\uFEFF/, '').split(/\r?\n/);
    const baseName = path.basename(meta.filePath, path.extname(meta.filePath));
    const defaults = meta.defaults ?? {};

    let title = fm.scalars.title || '';
    let goal = '';
    const checklist: PlanChecklistItem[] = [];
    const acceptanceCriteria: string[] = [];
    const reviewNotes: PlanReviewNote[] = [];

    let section: 'none' | 'goal' | 'checklist' | 'acceptance' | 'review' | 'other' = 'none';
    const goalLines: string[] = [];

    for (let i = Math.max(0, fm.bodyStartLine - 1); i < lines.length; i++) {
        const lineNo = i + 1;
        const line = lines[i];
        const h1 = !title ? line.match(/^#\s+(.+?)\s*$/) : null;
        if (h1) {
            title = h1[1].trim();
            continue;
        }
        const h2 = line.match(/^##\s+(.+?)\s*$/);
        if (h2) {
            const heading = h2[1].trim().toLowerCase();
            if (/^goal|summary|objective|ціль|мета/.test(heading)) { section = 'goal'; }
            else if (/^checklist|tasks|steps|план|кроки/.test(heading)) { section = 'checklist'; }
            else if (/^acceptance|criteria|verify|критерії/.test(heading)) { section = 'acceptance'; }
            else if (/^review|notes|findings|зауваження/.test(heading)) { section = 'review'; }
            else { section = 'other'; }
            continue;
        }
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('<!--')) { continue; }

        if (section === 'goal') {
            goalLines.push(trimmed);
            continue;
        }
        if (section === 'review') {
            const note = parseReviewNoteLine(line, lineNo);
            if (note) { reviewNotes.push(note); }
            continue;
        }
        if (section === 'acceptance') {
            const bullet = trimmed.match(/^[-*]\s+(?:\[[ xX]\]\s+)?(.+)$/);
            if (bullet) { acceptanceCriteria.push(bullet[1].trim()); }
            continue;
        }
        const cb = line.match(/^\s*[-*]\s+\[([ xX])\]\s+(.+)$/);
        if (cb && (section === 'checklist' || section === 'none')) {
            checklist.push({
                line: lineNo,
                checked: cb[1].toLowerCase() === 'x',
                text: cb[2].trim(),
            });
        }
    }

    goal = goalLines.join('\n').trim();
    const id = sanitizePlanId(fm.scalars.id || baseName);
    const status = normalizePlanStatus(fm.scalars.status, 'todo');
    const planner = normalizeOrchestratorProvider(fm.scalars.planner, defaults.planner ?? 'claude-code');
    const implementer = normalizeOrchestratorProvider(fm.scalars.implementer, defaults.implementer ?? 'antigravity');
    const reviewer = normalizeOrchestratorProvider(fm.scalars.reviewer, defaults.reviewer ?? 'codex');
    const parsedRound = Number(fm.scalars.round);
    const round = Number.isFinite(parsedRound) && parsedRound >= 0 ? Math.floor(parsedRound) : 0;
    const parsedMax = Number(fm.scalars.max_rounds ?? fm.scalars.maxrounds);
    const maxRounds = Number.isFinite(parsedMax) && parsedMax >= 1 ? Math.floor(parsedMax) : DEFAULT_MAX_ROUNDS;
    const parentId = fm.scalars.parent_id || fm.scalars.parentid || fm.scalars.parent || null;
    const dependsOn = fm.lists.depends_on ?? fm.lists.dependson ?? [];
    const targetFiles = fm.lists.target_files ?? fm.lists.targetfiles ?? fm.lists.files ?? [];
    const verifyCommands = fm.lists.verify_commands ?? fm.lists.verifycommands ?? fm.lists.verify ?? [];

    const doneCount = checklist.filter(c => c.checked).length;
    const totalCount = checklist.length;
    const openNotes = reviewNotes.filter(n => !n.resolved);
    const blockingReviewCount = openNotes.filter(n => n.severity === 'blocking').length;

    const relPath = path.relative(path.resolve(meta.workspaceRoot), path.resolve(meta.filePath)).replace(/\\/g, '/');
    return {
        id,
        filePath: path.resolve(meta.filePath),
        relPath,
        title: title || baseName,
        status,
        parentId: parentId ? sanitizePlanId(parentId) : null,
        planner,
        implementer,
        reviewer,
        round,
        maxRounds,
        dependsOn: dependsOn.map(sanitizePlanId),
        linkedSessions: fm.sessions,
        targetFiles,
        verifyCommands,
        goal,
        checklist,
        acceptanceCriteria,
        reviewNotes,
        doneCount,
        totalCount,
        openReviewCount: openNotes.length,
        blockingReviewCount,
        isMaxRoundsReached: round >= maxRounds && status === 'changes_requested',
        mtimeMs: meta.mtimeMs ?? 0,
    };
}

function writeAtomicUtf8(filePath: string, content: string): void {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, content, 'utf8');
    fs.renameSync(tmp, filePath);
}

function patchFrontmatterLines(
    content: string,
    patch: Partial<{
        status: PlanStatus;
        planner: OrchestratorProvider;
        implementer: OrchestratorProvider;
        reviewer: OrchestratorProvider;
        round: number;
        sessions: PlanLinkedSessions;
    }>,
): string {
    const normalized = content.replace(/^\uFEFF/, '');
    const eol = normalized.includes('\r\n') ? '\r\n' : '\n';
    const m = normalized.match(/^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(\r?\n|$)/);
    if (!m) {
        const header: string[] = ['---'];
        if (patch.status) { header.push(`status: ${patch.status}`); }
        if (patch.planner) { header.push(`planner: ${patch.planner}`); }
        if (patch.implementer) { header.push(`implementer: ${patch.implementer}`); }
        if (patch.reviewer) { header.push(`reviewer: ${patch.reviewer}`); }
        if (typeof patch.round === 'number') { header.push(`round: ${Math.max(0, Math.floor(patch.round))}`); }
        if (patch.sessions && (patch.sessions.planner || patch.sessions.implementer || patch.sessions.reviewer)) {
            header.push('sessions:');
            for (const role of ['planner', 'implementer', 'reviewer'] as const) {
                if (patch.sessions[role]) { header.push(`  ${role}: ${patch.sessions[role]}`); }
            }
        }
        header.push('---', '');
        return header.join(eol) + normalized;
    }

    const body = normalized.slice(m[0].length);
    const lines = m[1].split(/\r?\n/);
    const seen = new Set<string>();
    const out: string[] = [];
    let inSessions = false;
    const sessionSeen = new Set<string>();

    const flushMissingSessions = () => {
        if (!patch.sessions) { return; }
        for (const role of ['planner', 'implementer', 'reviewer'] as const) {
            const val = patch.sessions[role];
            if (val !== undefined && !sessionSeen.has(role)) {
                out.push(`  ${role}: ${val}`);
                sessionSeen.add(role);
            }
        }
    };

    for (const line of lines) {
        const isNested = /^[ \t]+/.test(line);
        if (inSessions && !isNested) {
            flushMissingSessions();
            inSessions = false;
        }
        if (inSessions && isNested && patch.sessions) {
            const nm = line.match(/^([ \t]+)(planner|implementer|reviewer)[ \t]*:/i);
            if (nm) {
                const role = nm[2].toLowerCase() as PlanRole;
                const val = patch.sessions[role];
                if (val !== undefined) {
                    out.push(`${nm[1]}${role}: ${val}`);
                    sessionSeen.add(role);
                    continue;
                }
            }
            out.push(line);
            continue;
        }

        const kv = line.match(/^([a-zA-Z0-9_-]+)[ \t]*:[ \t]*(.*)$/);
        if (kv) {
            const key = kv[1].toLowerCase();
            const rawVal = kv[2].trim();
            if (key === 'sessions') {
                if (!patch.sessions) {
                    // Preserve existing sessions line (inline or block) verbatim.
                    out.push(line);
                    continue;
                }
                seen.add('sessions');
                if (rawVal.startsWith('{') && rawVal.endsWith('}')) {
                    const merged: PlanLinkedSessions = {
                        ...parseInlineSessionsMap(rawVal),
                        ...patch.sessions,
                    };
                    out.push('sessions:');
                    for (const role of ['planner', 'implementer', 'reviewer'] as const) {
                        const val = merged[role];
                        if (val !== undefined) {
                            out.push(`  ${role}: ${val}`);
                            sessionSeen.add(role);
                        }
                    }
                    // Inline map is single-line; do not enter nested-line rewrite mode.
                    continue;
                }
                inSessions = true;
                out.push('sessions:');
                continue;
            }
            if (key === 'status' && patch.status !== undefined) {
                seen.add('status');
                out.push(`status: ${patch.status}`);
                continue;
            }
            if (key === 'planner' && patch.planner !== undefined) {
                seen.add('planner');
                out.push(`planner: ${patch.planner}`);
                continue;
            }
            if (key === 'implementer' && patch.implementer !== undefined) {
                seen.add('implementer');
                out.push(`implementer: ${patch.implementer}`);
                continue;
            }
            if (key === 'reviewer' && patch.reviewer !== undefined) {
                seen.add('reviewer');
                out.push(`reviewer: ${patch.reviewer}`);
                continue;
            }
            if (key === 'round' && patch.round !== undefined) {
                seen.add('round');
                out.push(`round: ${Math.max(0, Math.floor(patch.round))}`);
                continue;
            }
        }
        out.push(line);
    }

    if (inSessions) { flushMissingSessions(); }
    if (patch.status !== undefined && !seen.has('status')) { out.push(`status: ${patch.status}`); }
    if (patch.planner !== undefined && !seen.has('planner')) { out.push(`planner: ${patch.planner}`); }
    if (patch.implementer !== undefined && !seen.has('implementer')) { out.push(`implementer: ${patch.implementer}`); }
    if (patch.reviewer !== undefined && !seen.has('reviewer')) { out.push(`reviewer: ${patch.reviewer}`); }
    if (patch.round !== undefined && !seen.has('round')) { out.push(`round: ${Math.max(0, Math.floor(patch.round))}`); }
    if (patch.sessions && !seen.has('sessions')) {
        out.push('sessions:');
        flushMissingSessions();
    }

    return `---${eol}${out.join(eol)}${eol}---${m[2] || eol}${body}`;
}

const STALE_PLAN_ERROR = 'Plan changed on disk — refreshed';

function hasExpectedMtime(filePath: string, expectedMtimeMs: number | undefined): boolean {
    if (expectedMtimeMs === undefined || !Number.isFinite(expectedMtimeMs) || expectedMtimeMs <= 0) {
        return true;
    }
    const st = fs.statSync(filePath);
    return st.mtimeMs === expectedMtimeMs;
}

export function resolvePlanFilePath(
    plansDir: string,
    snapshot: RoadmapSnapshot | null | undefined,
    input: { planId?: unknown; relPath?: unknown; filePath?: unknown },
): string {
    const planId = typeof input.planId === 'string' ? input.planId.trim() : '';
    if (planId && snapshot?.plans?.length) {
        const match = snapshot.plans.find(p => p.id === planId);
        if (match && match.filePath && isPathInsideDir(match.filePath, plansDir)) {
            return match.filePath;
        }
    }
    const rel = typeof input.relPath === 'string' ? input.relPath.trim() : '';
    if (rel && !path.isAbsolute(rel)) {
        const candidate = path.resolve(plansDir, rel);
        if (isPathInsideDir(candidate, plansDir)) {
            return candidate;
        }
    }
    const fp = typeof input.filePath === 'string' ? input.filePath.trim() : '';
    if (fp && isPathInsideDir(fp, plansDir)) {
        return fp;
    }
    return '';
}

export function formatPlanTimestampPrefix(nowMs: number = Date.now()): string {
    const d = new Date(nowMs);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}-${pad(d.getMinutes())}`;
}

export function getPlanFolderPath(plansDir: string, plan: Pick<PlanDocument, 'id' | 'filePath' | 'planDir'>): string {
    if (plan.planDir && isPathInsideDir(plan.planDir, plansDir) && path.resolve(plan.planDir) !== path.resolve(plansDir)) {
        return path.resolve(plan.planDir);
    }
    if (plan.filePath && path.basename(plan.filePath).toLowerCase() === 'plan.md' && isPathInsideDir(plan.filePath, plansDir)) {
        const parent = path.dirname(path.resolve(plan.filePath));
        if (parent !== path.resolve(plansDir)) { return parent; }
    }
    return path.join(path.resolve(plansDir), sanitizePlanId(plan.id));
}

export function getPlanTaskDir(
    plansDir: string,
    plan: Pick<PlanDocument, 'id' | 'filePath' | 'planDir'>,
    bucket: 'todo' | 'done' = 'todo',
): string {
    const folder = getPlanFolderPath(plansDir, plan);
    const candidate = path.join(folder, bucket);
    if (!isPathInsideDir(candidate, plansDir)) {
        return path.join(path.resolve(plansDir), bucket);
    }
    return candidate;
}

export function appendExecutionLog(
    plansDir: string,
    entry: {
        event: string;
        planId?: string;
        title?: string;
        provider?: OrchestratorProvider;
        detail?: string;
        nowMs?: number;
    },
): void {
    const logPath = path.join(path.resolve(plansDir), 'execution-log.md');
    if (!isPathInsideDir(logPath, plansDir)) { return; }
    try {
        fs.mkdirSync(plansDir, { recursive: true });
        const d = new Date(entry.nowMs ?? Date.now());
        const pad = (n: number) => String(n).padStart(2, '0');
        const stamp = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
        const parts = [`- \`${stamp}\` **${entry.event}**`];
        if (entry.planId) { parts.push(`\`${entry.planId}\``); }
        if (entry.title) { parts.push(entry.title.replace(/\r?\n/g, ' ').slice(0, 80)); }
        if (entry.provider) { parts.push(`→ \`${entry.provider}\``); }
        if (entry.detail) { parts.push(`— ${redactSecretsFromText(entry.detail).replace(/\r?\n/g, ' ').slice(0, 180)}`); }
        const line = parts.join(' ');
        if (!fs.existsSync(logPath)) {
            const header = [
                '# Execution Log',
                '',
                '> Chronological log of plans created, task transfers, status changes, and completed-plan cleanups.',
                '',
                line,
                '',
            ].join('\n');
            writeAtomicUtf8(logPath, header);
        } else {
            const raw = fs.readFileSync(logPath, 'utf8');
            const eol = raw.includes('\r\n') ? '\r\n' : '\n';
            const suffix = raw.endsWith('\n') ? '' : eol;
            writeAtomicUtf8(logPath, `${raw}${suffix}${line}${eol}`);
        }
    } catch {
        // Non-fatal best-effort log append
    }
}

export function syncRoadmapSummary(plansDir: string): void {
    const resolvedPlansDir = path.resolve(plansDir);
    const roadmapPath = path.join(resolvedPlansDir, 'roadmap.md');
    if (!fs.existsSync(resolvedPlansDir) || !isPathInsideDir(roadmapPath, resolvedPlansDir)) {
        return;
    }
    try {
        const wsRoot = path.dirname(path.dirname(resolvedPlansDir));
        const snap = scanRoadmapPlans(wsRoot, { plansDir: resolvedPlansDir });
        const s = snap.summary;
        const linkFor = (p: PlanDocument) => path.relative(resolvedPlansDir, p.filePath).replace(/\\/g, '/');
        const activePlans = snap.plans.filter(p => p.status !== 'done');
        const donePlans = snap.plans.filter(p => p.status === 'done');
        const formatLine = (p: PlanDocument) => {
            const mark = p.status === 'done' ? 'x' : ' ';
            const todoCount = (p.handoffs ?? []).filter(h => h.bucket === 'todo').length;
            const doneCount = (p.handoffs ?? []).filter(h => h.bucket === 'done').length;
            const taskMeta = (todoCount + doneCount) > 0 ? ` · tasks: ${todoCount} todo / ${doneCount} done` : '';
            return `- [${mark}] [${p.title}](${linkFor(p)}) — \`${p.status}\` (planner: \`${p.planner}\`, worker: \`${p.implementer}\`, reviewer: \`${p.reviewer}\`)${taskMeta}`;
        };
        const lines = [
            '# Project Roadmap',
            '',
            '> Managed by Anticlaudex Cross-AI Orchestrator. Each plan lives in its own dated folder `YYYY-MM-DD-HH-MM-<slug>/` with `plan.md`, `todo/`, and `done/`.',
            '> See [Execution Log](execution-log.md) for chronological activity.',
            '',
            '## Summary',
            '| Total | Queued | In Progress | In Review | Changes Req. | Done | Blocked |',
            '| ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
            `| ${s.total} | ${s.todo} | ${s.inProgress} | ${s.review} | ${s.changesRequested} | ${s.done} | ${s.blocked} |`,
            '',
            `## Active & To Do (${activePlans.length})`,
            ...(activePlans.length ? activePlans.map(formatLine) : ['_No active plans._']),
            '',
            `## Completed (${donePlans.length})`,
            ...(donePlans.length ? donePlans.map(formatLine) : ['_No completed plans yet._']),
            '',
        ];
        writeAtomicUtf8(roadmapPath, lines.join('\n'));
    } catch {
        // Non-fatal best-effort sync
    }
}

function syncRoadmapPlanLine(plansDir: string, _plan: PlanDocument): void {
    syncRoadmapSummary(plansDir);
}

function movePlanTodosToDone(plansDir: string, plan: PlanDocument): Map<string, string> {
    const moved = new Map<string, string>();
    const planDir = getPlanFolderPath(plansDir, plan);
    if (!isPathInsideDir(planDir, plansDir)) { return moved; }
    const doneDir = path.join(planDir, 'done');
    for (const srcBucket of ['todo', 'handoffs'] as const) {
        const srcDir = path.join(planDir, srcBucket);
        if (!fs.existsSync(srcDir) || !isPathInsideDir(srcDir, plansDir)) { continue; }
        let names: string[];
        try { names = fs.readdirSync(srcDir); } catch { continue; }
        for (const name of names) {
            if (!/\.md$/i.test(name)) { continue; }
            const srcPath = path.resolve(srcDir, name);
            if (!isPathInsideDir(srcPath, plansDir)) { continue; }
            try {
                fs.mkdirSync(doneDir, { recursive: true });
                let destPath = path.resolve(doneDir, name);
                if (fs.existsSync(destPath)) {
                    destPath = path.resolve(doneDir, `${Date.now()}-${name}`);
                }
                const raw = fs.readFileSync(srcPath, 'utf8');
                const updated = patchFrontmatterLines(raw, { status: 'done' });
                writeAtomicUtf8(destPath, updated);
                fs.unlinkSync(srcPath);
                moved.set(srcPath, destPath);
            } catch {
                // ignore individual move failure
            }
        }
    }
    return moved;
}

export function cleanCompletedPlans(
    plansDir: string,
    options?: { workspaceRoot?: string; nowMs?: number },
): { ok: boolean; removedCount: number; removedIds: string[]; error?: string } {
    const resolvedPlansDir = path.resolve(plansDir);
    if (!fs.existsSync(resolvedPlansDir)) {
        return { ok: true, removedCount: 0, removedIds: [] };
    }
    try {
        const wsRoot = options?.workspaceRoot ?? path.dirname(path.dirname(resolvedPlansDir));
        const snap = scanRoadmapPlans(wsRoot, { plansDir: resolvedPlansDir });
        const donePlans = snap.plans.filter(p => p.status === 'done');
        const removedIds: string[] = [];
        for (const p of donePlans) {
            const isFolderPlan = path.basename(p.filePath).toLowerCase() === 'plan.md'
                && p.planDir
                && isPathInsideDir(p.planDir, resolvedPlansDir)
                && path.resolve(p.planDir) !== resolvedPlansDir;
            if (isFolderPlan) {
                fs.rmSync(p.planDir!, { recursive: true, force: true });
                removedIds.push(p.id);
            } else if (isPathInsideDir(p.filePath, resolvedPlansDir)) {
                fs.rmSync(p.filePath, { force: true });
                const maybeSubdir = path.join(resolvedPlansDir, sanitizePlanId(p.id));
                if (fs.existsSync(maybeSubdir) && isPathInsideDir(maybeSubdir, resolvedPlansDir) && maybeSubdir !== resolvedPlansDir) {
                    fs.rmSync(maybeSubdir, { recursive: true, force: true });
                }
                removedIds.push(p.id);
            }
        }
        if (removedIds.length > 0) {
            clearPlanOrchestratorCache();
            appendExecutionLog(resolvedPlansDir, {
                event: 'clean-done',
                detail: `Removed ${removedIds.length} completed plan(s): ${removedIds.join(', ')}`,
                nowMs: options?.nowMs,
            });
            syncRoadmapSummary(resolvedPlansDir);
        }
        return { ok: true, removedCount: removedIds.length, removedIds };
    } catch (err) {
        return { ok: false, removedCount: 0, removedIds: [], error: err instanceof Error ? err.message : String(err) };
    }
}

export function getPlanHandoffsDir(plansDir: string, planId: string): string {
    const safeId = sanitizePlanId(planId);
    const candidate = path.join(path.resolve(plansDir), safeId, 'todo');
    if (!isPathInsideDir(candidate, plansDir)) {
        return path.join(path.resolve(plansDir), 'todo');
    }
    return candidate;
}

function nextFreeHandoffName(handoffsDir: string, mode: PlanHandoffMode, targetProvider: OrchestratorProvider): string {
    let maxSeq = 0;
    if (fs.existsSync(handoffsDir)) {
        try {
            for (const name of fs.readdirSync(handoffsDir)) {
                const m = name.match(/^(\d+)-/);
                if (m) {
                    const n = Number(m[1]);
                    if (Number.isFinite(n) && n > maxSeq) { maxSeq = n; }
                }
            }
        } catch {
            // ignore
        }
    }
    let seq = maxSeq + 1;
    let candidate = `${String(seq).padStart(2, '0')}-${mode}-${targetProvider}`;
    while (fs.existsSync(path.join(handoffsDir, `${candidate}.md`))) {
        seq += 1;
        candidate = `${String(seq).padStart(2, '0')}-${mode}-${targetProvider}`;
    }
    return candidate;
}

function appendHandoffLogToPlanFile(
    planFilePath: string,
    plansDir: string,
    entry: {
        linkRelToPlansDir: string;
        label: string;
        mode: PlanHandoffMode;
        targetProvider: OrchestratorProvider;
        createdAtIso: string;
        reason?: string;
    },
): boolean {
    if (!isPathInsideDir(planFilePath, plansDir) || !fs.existsSync(planFilePath)) {
        return false;
    }
    try {
        const raw = fs.readFileSync(planFilePath, 'utf8');
        const eol = raw.includes('\r\n') ? '\r\n' : '\n';
        const stamp = entry.createdAtIso.slice(0, 16).replace('T', ' ');
        const reasonSuffix = entry.reason ? ` — ${entry.reason.replace(/\r?\n/g, ' ').slice(0, 160)}` : '';
        const logLine = `- \`${stamp}\` **${entry.mode}** → \`${entry.targetProvider}\`: [${entry.label}](${entry.linkRelToPlansDir})${reasonSuffix}`;
        const headingRe = /^##\s+Handoff Log\s*$/im;
        let updated: string;
        if (headingRe.test(raw)) {
            const lines = raw.split(/\r?\n/);
            const idx = lines.findIndex(l => headingRe.test(l));
            let insertAt = idx + 1;
            while (insertAt < lines.length && !/^##\s+/.test(lines[insertAt])) {
                insertAt += 1;
            }
            // Insert before trailing blank lines prior to next heading
            while (insertAt > idx + 1 && !lines[insertAt - 1].trim()) {
                insertAt -= 1;
            }
            lines.splice(insertAt, 0, logLine);
            updated = lines.join(eol);
        } else {
            const suffix = raw.endsWith('\n') ? '' : eol;
            updated = `${raw}${suffix}${eol}## Handoff Log${eol}${logLine}${eol}`;
        }
        writeAtomicUtf8(planFilePath, updated);
        return true;
    } catch {
        return false;
    }
}

export function writePlanHandoffFile(
    plansDir: string,
    plan: PlanDocument,
    handoff: PlanHandoffResult,
    options?: {
        workspaceRoot?: string;
        defaults?: PlanDefaultRoles;
        nowMs?: number;
        reason?: string;
        updateStatus?: PlanStatus;
    },
): { ok: boolean; error?: string; handoff?: PlanHandoffEntry; plan?: PlanDocument } {
    if (!isPathInsideDir(plan.filePath, plansDir)) {
        return { ok: false, error: 'Refused to write handoff outside plans directory.' };
    }
    try {
        const handoffsDir = getPlanTaskDir(plansDir, plan, 'todo');
        if (!isPathInsideDir(handoffsDir, plansDir)) {
            return { ok: false, error: 'Invalid handoff directory.' };
        }
        fs.mkdirSync(handoffsDir, { recursive: true });
        const handoffId = nextFreeHandoffName(handoffsDir, handoff.mode, handoff.targetProvider);
        const handoffPath = path.join(handoffsDir, `${handoffId}.md`);
        const nowIso = new Date(options?.nowMs ?? Date.now()).toISOString();
        const reasonClean = options?.reason ? redactSecretsFromText(options.reason.trim()).slice(0, 240) : '';
        const title = `${handoff.mode.charAt(0).toUpperCase() + handoff.mode.slice(1)} handoff → ${PROVIDER_LABELS[handoff.targetProvider]}`;
        const content = [
            '---',
            `id: ${handoffId}`,
            'kind: handoff',
            `plan_id: ${plan.id}`,
            `title: "${title.replace(/"/g, '\\"')}"`,
            `mode: ${handoff.mode}`,
            `target_provider: ${handoff.targetProvider}`,
            'status: todo',
            `created_at: ${nowIso}`,
            ...(reasonClean ? [`reason: "${reasonClean.replace(/"/g, '\\"')}"`] : []),
            '---',
            '',
            handoff.prompt,
            '',
        ].join('\n');
        writeAtomicUtf8(handoffPath, content);
        const hStat = fs.statSync(handoffPath);
        const wsRoot = options?.workspaceRoot ?? path.dirname(plansDir);
        const relToPlan = path.relative(path.dirname(path.resolve(plan.filePath)), handoffPath).replace(/\\/g, '/');
        const relPath = path.relative(path.resolve(wsRoot), handoffPath).replace(/\\/g, '/');

        appendHandoffLogToPlanFile(plan.filePath, plansDir, {
            linkRelToPlansDir: relToPlan,
            label: `${handoffId}.md`,
            mode: handoff.mode,
            targetProvider: handoff.targetProvider,
            createdAtIso: nowIso,
            reason: reasonClean || undefined,
        });
        appendExecutionLog(plansDir, {
            event: `handoff:${handoff.mode}`,
            planId: plan.id,
            provider: handoff.targetProvider,
            detail: reasonClean || `Created ${relToPlan}`,
            nowMs: options?.nowMs,
        });

        if (options?.updateStatus) {
            updatePlanStatus(plan.filePath, plansDir, options.updateStatus, {
                workspaceRoot: wsRoot,
                defaults: options?.defaults,
            });
        }

        const updatedRaw = fs.readFileSync(plan.filePath, 'utf8');
        const pStat = fs.statSync(plan.filePath);
        const updatedPlan = parsePlanMarkdown(updatedRaw, {
            filePath: plan.filePath,
            workspaceRoot: wsRoot,
            mtimeMs: pStat.mtimeMs,
            defaults: options?.defaults,
        });
        clearPlanOrchestratorCache();
        syncRoadmapSummary(plansDir);

        return {
            ok: true,
            handoff: {
                id: handoffId,
                planId: plan.id,
                filePath: handoffPath,
                relPath,
                mode: handoff.mode,
                targetProvider: handoff.targetProvider,
                createdAtIso: nowIso,
                title,
                bucket: 'todo',
                ...(reasonClean ? { reason: reasonClean } : {}),
                mtimeMs: hStat.mtimeMs,
            },
            plan: updatedPlan,
        };
    } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
}

export function updatePlanStatus(
    filePath: string,
    plansDir: string,
    nextStatus: PlanStatus,
    options?: PlanMutationOptions,
): PlanMutationResult {
    if (!isPathInsideDir(filePath, plansDir)) {
        return { ok: false, error: 'Refused to modify file outside plans directory.' };
    }
    try {
        const initialStat = fs.statSync(filePath);
        if (options?.expectedMtimeMs !== undefined && Number.isFinite(options.expectedMtimeMs) && options.expectedMtimeMs > 0 && initialStat.mtimeMs !== options.expectedMtimeMs) {
            return { ok: false, stale: true, error: STALE_PLAN_ERROR };
        }
        const raw = fs.readFileSync(filePath, 'utf8');
        const wsRoot = options?.workspaceRoot ?? path.dirname(plansDir);
        const current = parsePlanMarkdown(raw, { filePath, workspaceRoot: wsRoot, defaults: options?.defaults });
        const normalizedNext = normalizePlanStatus(nextStatus, current.status);
        const shouldBumpRound = current.status === 'review' && normalizedNext === 'changes_requested';
        const nextRound = shouldBumpRound ? current.round + 1 : current.round;
        const updated = patchFrontmatterLines(raw, { status: normalizedNext, round: nextRound });
        if (!hasExpectedMtime(filePath, initialStat.mtimeMs)) {
            return { ok: false, stale: true, error: STALE_PLAN_ERROR };
        }
        writeAtomicUtf8(filePath, updated);
        const st = fs.statSync(filePath);
        const parsedPlan = parsePlanMarkdown(updated, { filePath, workspaceRoot: wsRoot, mtimeMs: st.mtimeMs, defaults: options?.defaults });
        if (normalizedNext === 'done') {
            movePlanTodosToDone(plansDir, parsedPlan);
        }
        clearPlanOrchestratorCache();
        if (normalizedNext !== current.status) {
            appendExecutionLog(plansDir, {
                event: `status:${normalizedNext}`,
                planId: parsedPlan.id,
                title: parsedPlan.title,
            });
        }
        syncRoadmapPlanLine(plansDir, parsedPlan);
        return {
            ok: true,
            plan: parsedPlan,
        };
    } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
}

export function assignPlanRole(
    filePath: string,
    plansDir: string,
    role: PlanRole,
    provider: OrchestratorProvider,
    options?: PlanMutationOptions,
): PlanMutationResult {
    if (!isPathInsideDir(filePath, plansDir)) {
        return { ok: false, error: 'Refused to modify file outside plans directory.' };
    }
    try {
        const initialStat = fs.statSync(filePath);
        if (options?.expectedMtimeMs !== undefined && Number.isFinite(options.expectedMtimeMs) && options.expectedMtimeMs > 0 && initialStat.mtimeMs !== options.expectedMtimeMs) {
            return { ok: false, stale: true, error: STALE_PLAN_ERROR };
        }
        const raw = fs.readFileSync(filePath, 'utf8');
        const normProv = normalizeOrchestratorProvider(provider);
        const updated = patchFrontmatterLines(raw, { [role]: normProv });
        if (!hasExpectedMtime(filePath, initialStat.mtimeMs)) {
            return { ok: false, stale: true, error: STALE_PLAN_ERROR };
        }
        writeAtomicUtf8(filePath, updated);
        const st = fs.statSync(filePath);
        const wsRoot = options?.workspaceRoot ?? path.dirname(plansDir);
        const parsedPlan = parsePlanMarkdown(updated, { filePath, workspaceRoot: wsRoot, mtimeMs: st.mtimeMs, defaults: options?.defaults });
        syncRoadmapPlanLine(plansDir, parsedPlan);
        return {
            ok: true,
            plan: parsedPlan,
        };
    } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
}

export function linkPlanSession(
    filePath: string,
    plansDir: string,
    role: PlanRole,
    sessionId: string,
    options?: PlanMutationOptions,
): PlanMutationResult {
    if (!isPathInsideDir(filePath, plansDir)) {
        return { ok: false, error: 'Refused to modify file outside plans directory.' };
    }
    try {
        const initialStat = fs.statSync(filePath);
        if (options?.expectedMtimeMs !== undefined && Number.isFinite(options.expectedMtimeMs) && options.expectedMtimeMs > 0 && initialStat.mtimeMs !== options.expectedMtimeMs) {
            return { ok: false, stale: true, error: STALE_PLAN_ERROR };
        }
        const raw = fs.readFileSync(filePath, 'utf8');
        const cleanSession = sessionId.trim().slice(0, 160);
        const updated = patchFrontmatterLines(raw, { sessions: { [role]: cleanSession } });
        if (!hasExpectedMtime(filePath, initialStat.mtimeMs)) {
            return { ok: false, stale: true, error: STALE_PLAN_ERROR };
        }
        writeAtomicUtf8(filePath, updated);
        const st = fs.statSync(filePath);
        const wsRoot = options?.workspaceRoot ?? path.dirname(plansDir);
        const parsedPlan = parsePlanMarkdown(updated, { filePath, workspaceRoot: wsRoot, mtimeMs: st.mtimeMs, defaults: options?.defaults });
        syncRoadmapPlanLine(plansDir, parsedPlan);
        return {
            ok: true,
            plan: parsedPlan,
        };
    } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
}

export function togglePlanCheckbox(
    filePath: string,
    plansDir: string,
    lineNumber: number,
    checked: boolean,
    options?: PlanMutationOptions & { expectedText?: string },
): PlanMutationResult {
    if (!isPathInsideDir(filePath, plansDir)) {
        return { ok: false, error: 'Refused to modify file outside plans directory.' };
    }
    try {
        const initialStat = fs.statSync(filePath);
        if (options?.expectedMtimeMs !== undefined && Number.isFinite(options.expectedMtimeMs) && options.expectedMtimeMs > 0 && initialStat.mtimeMs !== options.expectedMtimeMs) {
            return { ok: false, stale: true, error: STALE_PLAN_ERROR };
        }
        const raw = fs.readFileSync(filePath, 'utf8');
        const eol = raw.includes('\r\n') ? '\r\n' : '\n';
        const lines = raw.split(/\r?\n/);
        const expectedText = typeof options?.expectedText === 'string' ? options.expectedText.trim() : '';
        let idx = Math.floor(lineNumber) - 1;
        if (expectedText) {
            const matches: number[] = [];
            for (let i = 0; i < lines.length; i++) {
                const m = lines[i].match(/^\s*[-*]\s+\[([ xX])\]\s+(.+)$/);
                if (m && m[2].trim() === expectedText) {
                    matches.push(i);
                }
            }
            if (matches.length !== 1) {
                return { ok: false, stale: true, error: STALE_PLAN_ERROR };
            }
            idx = matches[0];
        } else if (idx < 0 || idx >= lines.length) {
            return { ok: false, error: 'Checklist line out of range.' };
        }
        const replaced = lines[idx].replace(/^(\s*[-*]\s+)\[[ xX]\]/, `$1[${checked ? 'x' : ' '}]`);
        if (replaced === lines[idx]) {
            return { ok: false, error: 'Target line is not a markdown checkbox.' };
        }
        lines[idx] = replaced;
        const updated = lines.join(eol);
        if (!hasExpectedMtime(filePath, initialStat.mtimeMs)) {
            return { ok: false, stale: true, error: STALE_PLAN_ERROR };
        }
        writeAtomicUtf8(filePath, updated);
        const st = fs.statSync(filePath);
        const wsRoot = options?.workspaceRoot ?? path.dirname(plansDir);
        const parsedPlan = parsePlanMarkdown(updated, { filePath, workspaceRoot: wsRoot, mtimeMs: st.mtimeMs, defaults: options?.defaults });
        syncRoadmapPlanLine(plansDir, parsedPlan);
        return {
            ok: true,
            plan: parsedPlan,
        };
    } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
}

export function nextFreePlanId(plansDir: string, base = 'task'): string {
    const safeBase = sanitizePlanId(base);
    let maxNum = 0;
    if (fs.existsSync(plansDir)) {
        const mdFiles: string[] = [];
        collectMarkdownFiles(plansDir, mdFiles);
        for (const fp of mdFiles) {
            const relToPlans = path.relative(plansDir, fp).replace(/\\/g, '/');
            if (/(?:^|\/)(?:handoffs|todo|done)\/[^/]+$/i.test(relToPlans)) { continue; }
            const rawBase = path.basename(fp, path.extname(fp));
            const lower = rawBase.toLowerCase();
            if (lower === 'roadmap' || lower === 'execution-log' || lower === 'readme' || lower === 'index') { continue; }
            const name = lower === 'plan' && relToPlans.includes('/')
                ? path.basename(path.dirname(fp))
                : rawBase;
            // Ignore dated folder prefixes (YYYY-MM-DD-...) so year 2026 doesn't become 2027-task
            if (/^\d{4}-\d{2}-\d{2}(?:[-_]|$)/.test(name)) { continue; }
            const m = name.match(/^(\d+)(?:[-_]|$)/);
            if (m) {
                const n = Number(m[1]);
                if (Number.isFinite(n) && n > maxNum) { maxNum = n; }
            }
        }
    }
    let nextNum = maxNum + 1;
    let candidate = `${String(nextNum).padStart(2, '0')}-${safeBase}`;
    while (fs.existsSync(path.join(plansDir, `${candidate}.md`)) || fs.existsSync(path.join(plansDir, candidate))) {
        nextNum += 1;
        candidate = `${String(nextNum).padStart(2, '0')}-${safeBase}`;
    }
    return candidate;
}

export function inspectWorkspaceOnboarding(workspaceRoot?: string | null): WorkspaceOnboardingCheck {
    const expectedSubdirs = ['README.md', 'access', 'docs', 'ideas', 'skills', 'local', 'plans'];
    if (!workspaceRoot || !fs.existsSync(workspaceRoot)) {
        return {
            hasAgentsDir: false,
            existingAgentsSubdirs: [],
            missingAgentsSubdirs: expectedSubdirs,
            hasAgentsMd: false,
            duplicateRuleFiles: [],
            foundDocFiles: [],
        };
    }
    const root = path.resolve(workspaceRoot);
    const agentsDir = path.join(root, '.agents');
    const hasAgentsDir = fs.existsSync(agentsDir);
    const existingAgentsSubdirs: string[] = [];
    const missingAgentsSubdirs: string[] = [];
    for (const sub of expectedSubdirs) {
        if (hasAgentsDir && fs.existsSync(path.join(agentsDir, sub))) {
            existingAgentsSubdirs.push(sub);
        } else {
            missingAgentsSubdirs.push(sub);
        }
    }
    const hasAgentsMd = fs.existsSync(path.join(root, 'AGENTS.md'));
    const duplicateRuleFiles = ['CLAUDE.md', 'GEMINI.md', 'CODEX.md'].filter(f => fs.existsSync(path.join(root, f)));
    const candidateDocs = ['README.md', 'TODO.md', 'ROADMAP.md', 'CHANGELOG.md', 'docs', 'package.json', 'pyproject.toml', 'Cargo.toml', 'go.mod'];
    const foundDocFiles = candidateDocs.filter(f => fs.existsSync(path.join(root, f)));
    return {
        hasAgentsDir,
        existingAgentsSubdirs,
        missingAgentsSubdirs,
        hasAgentsMd,
        duplicateRuleFiles,
        foundDocFiles,
    };
}

function buildOnboardingPlanTemplate(options: {
    id: string;
    title: string;
    planner: OrchestratorProvider;
    implementer: OrchestratorProvider;
    reviewer: OrchestratorProvider;
    availableProviders?: readonly OrchestratorProvider[];
    check: WorkspaceOnboardingCheck;
}): string {
    const avail = options.availableProviders?.length
        ? options.availableProviders
        : Array.from(new Set<OrchestratorProvider>([options.planner, options.implementer, options.reviewer]));
    const availLabels = avail.map(p => PROVIDER_LABELS[p]).join(', ');
    const singleNote = avail.length === 1
        ? `Only **1 AI provider** (${availLabels}) is currently available — use it for all roles (planner, implementer, reviewer). Never block waiting for other AIs.`
        : (avail.length === 2
            ? `**2 AI providers** (${availLabels}) are currently available — distribute planner, implementer, and reviewer across them.`
            : `All **3 AI providers** (${availLabels}) are available — split planning, implementation, and review across them (or reassign roles anytime).`);

    const agentsStatus = options.check.hasAgentsDir
        ? `Found \`.agents/\` (${options.check.existingAgentsSubdirs.join(', ') || 'empty'})${options.check.missingAgentsSubdirs.length ? `; missing: ${options.check.missingAgentsSubdirs.join(', ')}` : ''}`
        : 'Not found yet — verify whether `.agents/` should be initialized (`README.md`, `docs/`, `ideas/`, `skills/`, `access/`, `local/`, `plans/`).';
    const agentsMdStatus = options.check.hasAgentsMd
        ? `Found unified root \`AGENTS.md\`.${options.check.duplicateRuleFiles.length ? ` Review standalone rule files: ${options.check.duplicateRuleFiles.join(', ')}.` : ' No duplicate standalone rule files detected.'}`
        : `Missing root \`AGENTS.md\`.${options.check.duplicateRuleFiles.length ? ` Found legacy files to consolidate: ${options.check.duplicateRuleFiles.join(', ')}.` : ''}`;
    const docsStatus = options.check.foundDocFiles.length
        ? options.check.foundDocFiles.join(', ')
        : 'Run a quick directory scan to identify docs and manifests.';

    return [
        '---',
        `id: ${options.id}`,
        `title: "${options.title.replace(/"/g, '\\"')}"`,
        'status: todo',
        `planner: ${options.planner}`,
        `implementer: ${options.implementer}`,
        `reviewer: ${options.reviewer}`,
        'round: 0',
        `max_rounds: ${DEFAULT_MAX_ROUNDS}`,
        'depends_on: []',
        'sessions:',
        '  planner: ""',
        '  implementer: ""',
        '  reviewer: ""',
        'target_files:',
        '  - AGENTS.md',
        '  - .agents/README.md',
        '  - .agents/ideas/roadmap.md',
        'verify_commands:',
        '  - git status -s',
        '---',
        '',
        '## Goal',
        'Onboard the AI planner to this project: inspect the repository structure, verify `.agents/` and a single unified `AGENTS.md`, run a quick project checkup (TODOs, plans, ideas), and walk the user through launching agents based on the AI providers available on this PC.',
        '',
        '### Detected Environment Snapshot',
        `- **Available AIs**: ${singleNote}`,
        `- **\`.agents/\` folder**: ${agentsStatus}`,
        `- **Root \`AGENTS.md\`**: ${agentsMdStatus}`,
        `- **Project docs / manifests found**: ${docsStatus}`,
        '',
        '## Checklist',
        '- [ ] Explore the project structure, tech stack, key scripts, and `git status -s` (keep context lean — read summaries, not entire files)',
        '- [ ] Check `.agents/` structure (`README.md`, `docs/`, `ideas/`, `skills/`, `access/`, `local/`, `plans/`) and propose creating any missing folders',
        '- [ ] Verify a single unified root `AGENTS.md` is configured (and check there are no conflicting standalone `CLAUDE.md`, `GEMINI.md`, or `CODEX.md` rule files)',
        '- [ ] Run a quick project checkup: locate existing `TODO` / `FIXME` notes, roadmaps, plans, and ideas across the repo and summarize top 3–5 next actions in `.agents/ideas/roadmap.md`',
        '- [ ] Walk the user through launching agents for specific tasks using the AI provider(s) available on this PC (use 1 active worker per task by default; if only 1–2 AIs are available, use them for all steps without blocking)',
        `- [ ] Practice creating a task handoff \`.md\` file inside \`.agents/plans/${options.id}/todo/\` (moved to \`done/\` when finished) and marking completed items \`- [x]\` here and in \`roadmap.md\``,
        '',
        '## Acceptance Criteria',
        '- User has a concise checkup summary (project overview, `.agents/` & `AGENTS.md` status, discovered TODOs/plans/ideas)',
        '- User knows how to pick role defaults, copy lean handoff prompts, and switch providers cleanly if 5h/7d quota runs low',
        '- `.agents/plans/roadmap.md` and this plan reflect completed checkboxes and `status: done` (or `review`)',
        '',
        '## Operating Rules (Token Economy & Safety)',
        '- Run at most **1 streaming worker per task** unless the user explicitly asks for more.',
        '- Persist all cross-agent task transfers as `.md` files in `.agents/plans/' + options.id + '/todo/` (moved to `done/` when finished), link them under `## Handoff Log`, and log events in `execution-log.md`.',
        '- Monitor this plan and `roadmap.md` periodically; if 5h or 7d quota drops low (<= 15%), **stop early**, save progress, write a `continue` handoff file, and alert the user or switch to the provider with the highest headroom.',
        '',
        '## Handoff Log',
        '<!-- Anticlaudex appends links to .agents/plans/' + options.id + '/todo/*.md here -->',
        '',
        '## Review Notes',
        '<!-- Reviewer appends: - [ ] [blocking|minor] (reviewer) Finding description -->',
        '',
    ].join('\n');
}

export function createPlanScaffold(
    plansDir: string,
    input: {
        id?: string;
        title?: string;
        parentId?: string | null;
        goal?: string;
        defaults?: PlanDefaultRoles;
        initRoadmap?: boolean;
        template?: 'default' | 'onboarding';
        workspaceRoot?: string;
        availableProviders?: readonly OrchestratorProvider[];
    } = {},
): { ok: boolean; created: boolean; error?: string; roadmapPath: string | null; planPath: string } {
    try {
        const roadmapPath = path.join(plansDir, 'roadmap.md');
        const folderAlreadyExists = fs.existsSync(plansDir);
        const explicitId = typeof input.id === 'string' && input.id.trim().length > 0;
        if (input.template === 'onboarding' && folderAlreadyExists) {
            return {
                ok: false,
                created: false,
                error: '.agents/plans/ already exists — use + Plan to add a task.',
                roadmapPath: fs.existsSync(roadmapPath) ? roadmapPath : null,
                planPath: '',
            };
        }
        fs.mkdirSync(plansDir, { recursive: true });
        const shouldInitRoadmap = input.initRoadmap !== false;
        const createdRoadmap = shouldInitRoadmap && !fs.existsSync(roadmapPath);
        const useOnboarding = input.template === 'onboarding' || (createdRoadmap && !explicitId && !input.title);
        const tsPrefix = formatPlanTimestampPrefix();
        const slug = useOnboarding ? 'project-onboarding' : 'task';
        let id = explicitId ? sanitizePlanId(input.id!) : `${tsPrefix}-${slug}`;
        if (!explicitId) {
            let suffix = 2;
            while (fs.existsSync(path.join(plansDir, id)) || fs.existsSync(path.join(plansDir, `${id}.md`))) {
                id = `${tsPrefix}-${slug}-${suffix}`;
                suffix += 1;
            }
        }
        const title = (input.title || (useOnboarding ? 'Project Onboarding & Checkup' : 'New plan task')).trim();
        const avail = input.availableProviders?.length ? input.availableProviders : undefined;
        const fallbackProv = avail?.[0] ?? 'antigravity';
        const rawPlanner = input.defaults?.planner ?? 'claude-code';
        const rawImpl = input.defaults?.implementer ?? 'antigravity';
        const rawRev = input.defaults?.reviewer ?? 'codex';
        const planner = !avail || avail.includes(rawPlanner) ? rawPlanner : fallbackProv;
        const implementer = !avail || avail.includes(rawImpl) ? rawImpl : fallbackProv;
        const reviewer = !avail || avail.includes(rawRev) ? rawRev : fallbackProv;
        const planFolder = path.join(plansDir, id);
        const planPath = path.join(planFolder, 'plan.md');
        if (!isPathInsideDir(planPath, plansDir)) {
            return { ok: false, created: false, error: 'Invalid plan id.', roadmapPath: null, planPath };
        }
        if (fs.existsSync(planPath) || fs.existsSync(path.join(plansDir, `${id}.md`))) {
            return {
                ok: false,
                created: false,
                error: 'Plan already exists.',
                roadmapPath: fs.existsSync(roadmapPath) ? roadmapPath : null,
                planPath,
            };
        }
        fs.mkdirSync(path.join(planFolder, 'todo'), { recursive: true });
        fs.mkdirSync(path.join(planFolder, 'done'), { recursive: true });
        const template = useOnboarding
            ? buildOnboardingPlanTemplate({
                id,
                title,
                planner,
                implementer,
                reviewer,
                availableProviders: avail,
                check: inspectWorkspaceOnboarding(input.workspaceRoot ?? path.dirname(path.dirname(plansDir))),
            })
            : [
                '---',
                `id: ${id}`,
                `title: "${title.replace(/"/g, '\\"')}"`,
                'status: todo',
                ...(input.parentId ? [`parent_id: ${sanitizePlanId(input.parentId)}`] : []),
                `planner: ${planner}`,
                `implementer: ${implementer}`,
                `reviewer: ${reviewer}`,
                'round: 0',
                `max_rounds: ${DEFAULT_MAX_ROUNDS}`,
                'depends_on: []',
                'sessions:',
                '  planner: ""',
                '  implementer: ""',
                '  reviewer: ""',
                'target_files: []',
                'verify_commands:',
                '  - npm run typecheck',
                '  - npm test',
                '---',
                '',
                '## Goal',
                (input.goal || 'Describe the self-contained goal and constraints for this task.').trim(),
                '',
                '## Checklist',
                '- [ ] Implement the core change',
                '- [ ] Add or update unit tests',
                '- [ ] Run verification commands',
                '',
                '## Acceptance Criteria',
                '- All checklist items completed and verified',
                '',
                '## Handoff Log',
                `<!-- Anticlaudex appends links to .agents/plans/${id}/todo/*.md (moved to done/ on completion) -->`,
                '',
                '## Review Notes',
                '<!-- Reviewer appends: - [ ] [blocking|minor] (codex) Finding description -->',
                '',
            ].join('\n');
        writeAtomicUtf8(planPath, template);
        clearPlanOrchestratorCache();
        appendExecutionLog(plansDir, {
            event: useOnboarding ? 'init' : 'create',
            planId: id,
            title,
            provider: planner,
        });
        syncRoadmapSummary(plansDir);
        return {
            ok: true,
            created: true,
            roadmapPath: fs.existsSync(roadmapPath) ? roadmapPath : null,
            planPath,
        };
    } catch (err) {
        return {
            ok: false,
            created: false,
            error: err instanceof Error ? err.message : String(err),
            roadmapPath: null,
            planPath: '',
        };
    }
}

const SAFE_DOM_SESSION_HANDLE_RE = /^s:[a-f0-9]{24}$/;

export function redactRoadmapPlansForPrivacy(snapshot: RoadmapSnapshot | null): RoadmapSnapshot | null {
    if (!snapshot) { return null; }
    // Plan ids are file names chosen by the user (e.g. `01-acme-launch`), so they are
    // replaced with positional aliases that match the masked DOM ids (`plan-N`).
    // References to plans outside the snapshot collapse to `plan-0`.
    const aliasById = new Map(snapshot.plans.map((p, idx) => [p.id, `plan-${idx + 1}`]));
    const alias = (id: string): string => aliasById.get(id) ?? 'plan-0';
    const plans: PlanDocument[] = snapshot.plans.map((p, idx) => {
        const linkedSessions: PlanLinkedSessions = {};
        for (const role of ['planner', 'implementer', 'reviewer'] as const) {
            const sid = p.linkedSessions[role];
            if (sid && SAFE_DOM_SESSION_HANDLE_RE.test(sid)) {
                linkedSessions[role] = sid;
            }
        }
        return {
            ...p,
            id: alias(p.id),
            parentId: p.parentId ? alias(p.parentId) : null,
            dependsOn: p.dependsOn.map(alias),
            filePath: '',
            planDir: null,
            relPath: `.agents/plans/plan-${idx + 1}/plan.md`,
            title: `Plan ${idx + 1}`,
            goal: '',
            targetFiles: [],
            verifyCommands: [],
            acceptanceCriteria: [],
            linkedSessions,
            checklist: p.checklist.map((item, j) => ({
                line: item.line,
                checked: item.checked,
                text: `Item ${j + 1}`,
            })),
            reviewNotes: p.reviewNotes.map((note, j) => ({
                line: note.line,
                author: 'reviewer',
                severity: note.severity,
                resolved: note.resolved,
                text: `Note ${j + 1}`,
            })),
            handoffs: (p.handoffs ?? []).map((h, j) => ({
                ...h,
                id: `handoff-${j + 1}`,
                planId: alias(p.id),
                filePath: '',
                relPath: `.agents/plans/plan-${idx + 1}/${h.bucket === 'done' ? 'done' : 'todo'}/handoff-${j + 1}.md`,
                title: `Handoff ${j + 1}`,
                reason: undefined,
            })),
        };
    });
    const plansBySessionId: Record<string, string[]> = {};
    for (const [sid, ids] of Object.entries(snapshot.plansBySessionId)) {
        if (SAFE_DOM_SESSION_HANDLE_RE.test(sid)) {
            plansBySessionId[sid] = ids.map(alias);
        }
    }
    const childrenByParentId: Record<string, string[]> = {};
    for (const [parentId, ids] of Object.entries(snapshot.childrenByParentId)) {
        childrenByParentId[alias(parentId)] = ids.map(alias);
    }
    const handoffsByPlanId: Record<string, PlanHandoffEntry[]> = {};
    for (const [pid, entries] of Object.entries(snapshot.handoffsByPlanId ?? {})) {
        handoffsByPlanId[alias(pid)] = entries.map((h, j) => ({
            ...h,
            id: `handoff-${j + 1}`,
            planId: alias(pid),
            filePath: '',
            relPath: `.agents/plans/${alias(pid)}/${h.bucket === 'done' ? 'done' : 'todo'}/handoff-${j + 1}.md`,
            title: `Handoff ${j + 1}`,
            reason: undefined,
        }));
    }
    return {
        ...snapshot,
        workspaceRoot: '',
        plansDir: '.agents/plans',
        roadmapPath: snapshot.roadmapPath ? '.agents/plans/roadmap.md' : null,
        plans,
        childrenByParentId,
        plansBySessionId,
        handoffsByPlanId,
    };
}

interface PlanFileCacheEntry {
    mtimeMs: number;
    size: number;
    doc: PlanDocument;
}

const planFileCache = new Map<string, PlanFileCacheEntry>();

export function clearPlanOrchestratorCache(): void {
    planFileCache.clear();
}

function collectMarkdownFiles(dir: string, out: string[], depth = 0): void {
    if (depth > 2) { return; }
    let entries: fs.Dirent[];
    try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
        return;
    }
    for (const entry of entries) {
        if (entry.name.startsWith('.')) { continue; }
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            collectMarkdownFiles(full, out, depth + 1);
        } else if (entry.isFile() && /\.md$/i.test(entry.name)) {
            out.push(full);
        }
    }
}

export function scanRoadmapPlans(workspaceRoot: string, options: ScanRoadmapOptions = {}): RoadmapSnapshot {
    const nowMs = options.nowMs ?? Date.now();
    const plansDir = resolvePlansDir(workspaceRoot, options.plansDir);
    const summary: RoadmapSummaryCounts = {
        total: 0,
        todo: 0,
        inProgress: 0,
        review: 0,
        changesRequested: 0,
        done: 0,
        blocked: 0,
    };

    if (!fs.existsSync(plansDir)) {
        return {
            workspaceRoot: path.resolve(workspaceRoot),
            plansDir,
            exists: false,
            roadmapPath: null,
            plans: [],
            childrenByParentId: {},
            plansBySessionId: {},
            summary,
            scannedAtMs: nowMs,
        };
    }

    const mdFiles: string[] = [];
    collectMarkdownFiles(plansDir, mdFiles);
    mdFiles.sort((a, b) => a.localeCompare(b));

    let roadmapPath: string | null = null;
    let executionLogPath: string | null = null;
    const plans: PlanDocument[] = [];
    const handoffsByPlanId: Record<string, PlanHandoffEntry[]> = {};
    const seenPaths = new Set<string>();

    for (const fp of mdFiles) {
        const lower = path.basename(fp).toLowerCase();
        const relToPlans = path.relative(plansDir, fp).replace(/\\/g, '/');
        const isRootMeta = !relToPlans.includes('/');
        if (isRootMeta && (lower === 'roadmap.md' || lower === 'execution-log.md' || lower === 'readme.md' || lower === 'index.md')) {
            if (lower === 'roadmap.md' && !roadmapPath) { roadmapPath = fp; }
            if (lower === 'execution-log.md' && !executionLogPath) { executionLogPath = fp; }
            continue;
        }
        if (lower === 'readme.md' || lower === 'index.md') { continue; }
        const bucketMatch = relToPlans.match(/(?:^|\/)(todo|done|handoffs)\/[^/]+$/i);
        const isSubtaskFile = Boolean(bucketMatch);
        seenPaths.add(fp);
        try {
            const st = fs.statSync(fp);
            if (!st.isFile() || st.size <= 0 || st.size > MAX_PLAN_FILE_BYTES) { continue; }
            if (isSubtaskFile) {
                const bucket = bucketMatch![1].toLowerCase() as 'todo' | 'done' | 'handoffs';
                const raw = fs.readFileSync(fp, 'utf8');
                const fm = parseFrontmatter(raw);
                const parts = relToPlans.split('/');
                const inferredPlanId = parts.length >= 3 ? parts[parts.length - 3] : '';
                const planId = sanitizePlanId(fm.scalars.plan_id || inferredPlanId || 'plan');
                const modeRaw = (fm.scalars.mode || '').toLowerCase();
                const mode: PlanHandoffMode = (modeRaw === 'plan' || modeRaw === 'review' || modeRaw === 'fix' || modeRaw === 'continue')
                    ? modeRaw
                    : 'implement';
                const targetProvider = normalizeOrchestratorProvider(fm.scalars.target_provider, 'antigravity');
                const relPath = path.relative(path.resolve(workspaceRoot), path.resolve(fp)).replace(/\\/g, '/');
                const entry: PlanHandoffEntry = {
                    id: sanitizePlanId(fm.scalars.id || path.basename(fp, path.extname(fp))),
                    planId,
                    filePath: path.resolve(fp),
                    relPath,
                    mode,
                    targetProvider,
                    createdAtIso: fm.scalars.created_at || new Date(st.mtimeMs).toISOString(),
                    title: fm.scalars.title || `${mode} → ${PROVIDER_LABELS[targetProvider]}`,
                    bucket,
                    ...(fm.scalars.reason ? { reason: fm.scalars.reason } : {}),
                    mtimeMs: st.mtimeMs,
                };
                (handoffsByPlanId[planId] ??= []).push(entry);
                continue;
            }
            const cached = planFileCache.get(fp);
            let doc: PlanDocument;
            if (cached && cached.mtimeMs === st.mtimeMs && cached.size === st.size) {
                doc = cached.doc;
            } else {
                const raw = fs.readFileSync(fp, 'utf8');
                const fm = parseFrontmatter(raw);
                if (fm.scalars.kind?.toLowerCase() === 'handoff') {
                    const planId = sanitizePlanId(fm.scalars.plan_id || 'plan');
                    const modeRaw = (fm.scalars.mode || '').toLowerCase();
                    const mode: PlanHandoffMode = (modeRaw === 'plan' || modeRaw === 'review' || modeRaw === 'fix' || modeRaw === 'continue')
                        ? modeRaw
                        : 'implement';
                    const targetProvider = normalizeOrchestratorProvider(fm.scalars.target_provider, 'antigravity');
                    const relPath = path.relative(path.resolve(workspaceRoot), path.resolve(fp)).replace(/\\/g, '/');
                    (handoffsByPlanId[planId] ??= []).push({
                        id: sanitizePlanId(fm.scalars.id || path.basename(fp, path.extname(fp))),
                        planId,
                        filePath: path.resolve(fp),
                        relPath,
                        mode,
                        targetProvider,
                        createdAtIso: fm.scalars.created_at || new Date(st.mtimeMs).toISOString(),
                        title: fm.scalars.title || `${mode} → ${PROVIDER_LABELS[targetProvider]}`,
                        bucket: fm.scalars.status === 'done' ? 'done' : 'todo',
                        ...(fm.scalars.reason ? { reason: fm.scalars.reason } : {}),
                        mtimeMs: st.mtimeMs,
                    });
                    continue;
                }
                doc = parsePlanMarkdown(raw, {
                    filePath: fp,
                    workspaceRoot,
                    mtimeMs: st.mtimeMs,
                    defaults: options.defaults,
                });
                if (lower === 'plan.md' && path.dirname(path.resolve(fp)) !== path.resolve(plansDir)) {
                    doc.planDir = path.dirname(path.resolve(fp));
                }
                planFileCache.set(fp, { mtimeMs: st.mtimeMs, size: st.size, doc });
            }
            plans.push(doc);
        } catch {
            // Skip unreadable plan files
        }
    }

    for (const cachedKey of Array.from(planFileCache.keys())) {
        if (isPathInsideDir(cachedKey, plansDir) && !seenPaths.has(cachedKey)) {
            planFileCache.delete(cachedKey);
        }
    }

    const childrenByParentId: Record<string, string[]> = {};
    const plansBySessionId: Record<string, string[]> = {};
    for (const p of plans) {
        const planHandoffs = handoffsByPlanId[p.id];
        if (planHandoffs?.length) {
            if (p.status === 'done' && planHandoffs.some(h => h.bucket !== 'done')) {
                const moved = movePlanTodosToDone(plansDir, p);
                if (moved.size > 0) {
                    for (const h of planHandoffs) {
                        const dest = moved.get(path.resolve(h.filePath));
                        if (dest) {
                            h.filePath = dest;
                            h.relPath = path.relative(path.resolve(workspaceRoot), dest).replace(/\\/g, '/');
                            h.bucket = 'done';
                        }
                    }
                }
            }
            planHandoffs.sort((a, b) => a.id.localeCompare(b.id));
            p.handoffs = planHandoffs;
        } else {
            p.handoffs = [];
        }
        summary.total += 1;
        if (p.status === 'todo') { summary.todo += 1; }
        else if (p.status === 'in_progress') { summary.inProgress += 1; }
        else if (p.status === 'review') { summary.review += 1; }
        else if (p.status === 'changes_requested') { summary.changesRequested += 1; }
        else if (p.status === 'done') { summary.done += 1; }
        else if (p.status === 'blocked') { summary.blocked += 1; }

        if (p.parentId) {
            (childrenByParentId[p.parentId] ??= []).push(p.id);
        }
        for (const sid of [p.linkedSessions.planner, p.linkedSessions.implementer, p.linkedSessions.reviewer]) {
            if (!sid) { continue; }
            const bucket = (plansBySessionId[sid] ??= []);
            if (!bucket.includes(p.id)) { bucket.push(p.id); }
        }
    }

    return {
        workspaceRoot: path.resolve(workspaceRoot),
        plansDir,
        exists: true,
        roadmapPath,
        executionLogPath,
        plans,
        childrenByParentId,
        plansBySessionId,
        handoffsByPlanId,
        summary,
        scannedAtMs: nowMs,
    };
}

function pctFromExternalQuota(q: ProviderQuotaSnapshot | null | undefined): {
    fiveHour: number | null;
    weekly: number | null;
    effective: number | null;
    updatedAtMs: number | null;
    source: string | null;
} {
    if (!q) {
        return { fiveHour: null, weekly: null, effective: null, updatedAtMs: null, source: null };
    }
    const fh = typeof q.fiveHour?.remainingPercent === 'number' && Number.isFinite(q.fiveHour.remainingPercent)
        ? Math.max(0, Math.min(100, q.fiveHour.remainingPercent))
        : null;
    const wk = typeof q.weekly?.remainingPercent === 'number' && Number.isFinite(q.weekly.remainingPercent)
        ? Math.max(0, Math.min(100, q.weekly.remainingPercent))
        : null;
    const effective = fh !== null && wk !== null ? Math.min(fh, wk) : (fh ?? wk);
    return { fiveHour: fh, weekly: wk, effective, updatedAtMs: q.updatedAtMs ?? null, source: q.source ?? null };
}

function pctFromAntigravityQuota(
    quotaSummary?: UserQuotaSummary | null,
    modelConfigs?: readonly ModelConfig[] | null,
): { fiveHour: number | null; weekly: number | null; effective: number | null } {
    let min5h: number | null = null;
    let minWk: number | null = null;
    const allGroups = quotaSummary?.groups ?? [];
    const geminiGroups = allGroups.filter(g => /gemini/i.test(g.displayName || ''));
    const groups = geminiGroups.length > 0 ? geminiGroups : allGroups;
    for (const g of groups) {
        if (typeof g.fiveHour?.remainingFraction === 'number' && Number.isFinite(g.fiveHour.remainingFraction)) {
            const p = Math.max(0, Math.min(100, g.fiveHour.remainingFraction * 100));
            min5h = min5h === null ? p : Math.min(min5h, p);
        }
        if (typeof g.weekly?.remainingFraction === 'number' && Number.isFinite(g.weekly.remainingFraction)) {
            const p = Math.max(0, Math.min(100, g.weekly.remainingFraction * 100));
            minWk = minWk === null ? p : Math.min(minWk, p);
        }
    }
    if (min5h === null && Array.isArray(modelConfigs)) {
        for (const mc of modelConfigs) {
            const frac = mc.quotaInfo?.remainingFraction;
            if (typeof frac === 'number' && Number.isFinite(frac)) {
                const p = Math.max(0, Math.min(100, frac * 100));
                min5h = min5h === null ? p : Math.min(min5h, p);
            }
        }
    }
    const effective = min5h !== null && minWk !== null ? Math.min(min5h, minWk) : (min5h ?? minWk);
    return { fiveHour: min5h, weekly: minWk, effective };
}

function resolveBottleneckWindow(fh: number | null, wk: number | null): '5h' | '7d' | 'both' | null {
    if (fh === null && wk === null) { return null; }
    if (fh !== null && wk === null) { return '5h'; }
    if (fh === null && wk !== null) { return '7d'; }
    if (Math.abs(fh! - wk!) <= 1) { return 'both'; }
    return fh! < wk! ? '5h' : '7d';
}

export function detectAvailableProviders(input: {
    externalProviders?: MultiProviderSnapshot | null;
    cliStatuses?: ReadonlyArray<{ provider: OrchestratorProvider; available: boolean }> | null;
    enableClaudeCode?: boolean;
    enableCodex?: boolean;
}): ProviderAvailabilitySummary {
    const cliReady = new Set((input.cliStatuses ?? []).filter(c => c.available).map(c => c.provider));
    const available: OrchestratorProvider[] = ['antigravity'];
    const unavailable: OrchestratorProvider[] = [];
    const reasonByProvider: Partial<Record<OrchestratorProvider, string>> = {};

    const hasExt = input.externalProviders !== undefined && input.externalProviders !== null;
    const checkExt = (p: 'claude-code' | 'codex', enabledFlag: boolean | undefined, snap: MultiProviderSnapshot['claudeCode'] | undefined) => {
        if (enabledFlag === false) {
            unavailable.push(p);
            reasonByProvider[p] = 'Disabled in settings';
            return;
        }
        if (!hasExt) {
            available.push(p);
            return;
        }
        const detected = Boolean(snap?.available || snap?.quota || cliReady.has(p));
        if (detected) {
            available.push(p);
        } else {
            unavailable.push(p);
            reasonByProvider[p] = 'Not detected locally';
        }
    };

    checkExt('claude-code', input.enableClaudeCode, input.externalProviders?.claudeCode);
    checkExt('codex', input.enableCodex, input.externalProviders?.codex);

    return { available, unavailable, reasonByProvider };
}

export function resolveEffectiveRoleDefaults(
    defaults: Required<PlanDefaultRoles>,
    available: readonly OrchestratorProvider[],
): Required<PlanDefaultRoles> {
    if (!available.length) { return defaults; }
    const pick = (preferred: OrchestratorProvider, index: number): OrchestratorProvider => {
        if (available.includes(preferred)) { return preferred; }
        return available[index % available.length];
    };
    return {
        planner: pick(defaults.planner, 0),
        implementer: pick(defaults.implementer, 0),
        reviewer: pick(defaults.reviewer, available.length > 1 ? 1 : 0),
    };
}

export function collectProviderQuotaStandings(input: {
    externalProviders?: MultiProviderSnapshot | null;
    quotaSummary?: UserQuotaSummary | null;
    modelConfigs?: readonly ModelConfig[] | null;
    cliStatuses?: ReadonlyArray<{ provider: OrchestratorProvider; available: boolean }> | null;
    enableClaudeCode?: boolean;
    enableCodex?: boolean;
    lowQuotaThresholdPct?: number;
}): ProviderQuotaStanding[] {
    const threshold = typeof input.lowQuotaThresholdPct === 'number' && Number.isFinite(input.lowQuotaThresholdPct)
        ? Math.max(1, Math.min(50, input.lowQuotaThresholdPct))
        : LOW_QUOTA_HANDOFF_THRESHOLD_PCT;
    const availSummary = detectAvailableProviders({
        externalProviders: input.externalProviders,
        cliStatuses: input.cliStatuses,
        enableClaudeCode: input.enableClaudeCode,
        enableCodex: input.enableCodex,
    });
    const availSet = new Set(availSummary.available);
    const claude = pctFromExternalQuota(input.externalProviders?.claudeCode?.quota);
    const codex = pctFromExternalQuota(input.externalProviders?.codex?.quota);
    const agy = pctFromAntigravityQuota(input.quotaSummary, input.modelConfigs);

    const make = (
        provider: OrchestratorProvider,
        q: { fiveHour: number | null; weekly: number | null; effective: number | null; updatedAtMs: number | null; source: string | null },
    ): ProviderQuotaStanding => {
        const isExhausted = q.effective !== null && q.effective <= 0;
        const isLowQuota = q.effective !== null && q.effective <= threshold;
        const available = availSet.has(provider);
        return {
            provider,
            label: PROVIDER_LABELS[provider],
            fiveHourRemainingPct: q.fiveHour,
            weeklyRemainingPct: q.weekly,
            effectiveRemainingPct: q.effective,
            bottleneckWindow: resolveBottleneckWindow(q.fiveHour, q.weekly),
            isLowQuota,
            isExhausted,
            available,
            unavailableReason: available ? null : (availSummary.reasonByProvider[provider] ?? 'Unavailable'),
            updatedAtMs: q.updatedAtMs,
            source: q.source,
        };
    };

    return [
        make('claude-code', claude),
        make('antigravity', { ...agy, updatedAtMs: null, source: agy.effective !== null ? 'rpc' : null }),
        make('codex', codex),
    ];
}

export function recommendProviderByQuota(
    role: PlanRole,
    standings: readonly ProviderQuotaStanding[],
    excludeProvider?: OrchestratorProvider,
): ProviderQuotaRecommendation[] {
    const sorted = [...standings].sort((a, b) => {
        const aAvail = a.available === false ? 1 : 0;
        const bAvail = b.available === false ? 1 : 0;
        if (aAvail !== bAvail) { return aAvail - bAvail; }
        const aEx = a.provider === excludeProvider ? 1 : 0;
        const bEx = b.provider === excludeProvider ? 1 : 0;
        if (aEx !== bEx) { return aEx - bEx; }
        const aVal = a.effectiveRemainingPct ?? -1;
        const bVal = b.effectiveRemainingPct ?? -1;
        if (aVal !== bVal) { return bVal - aVal; }
        // Tie-breaker based on role strength
        const pref: Record<PlanRole, OrchestratorProvider[]> = {
            planner: ['claude-code', 'antigravity', 'codex'],
            implementer: ['antigravity', 'codex', 'claude-code'],
            reviewer: ['codex', 'claude-code', 'antigravity'],
        };
        return pref[role].indexOf(a.provider) - pref[role].indexOf(b.provider);
    });

    const top = sorted.find(s => s.available !== false) ?? sorted[0];
    return sorted.map((s) => {
        const isRec = s.provider === top?.provider
            && s.available !== false
            && (s.effectiveRemainingPct === null || s.effectiveRemainingPct > 0);
        const fh = s.fiveHourRemainingPct !== null ? `${Math.round(s.fiveHourRemainingPct)}% 5h` : '— 5h';
        const wk = s.weeklyRemainingPct !== null ? `${Math.round(s.weeklyRemainingPct)}% 7d` : '— 7d';
        const bn = s.bottleneckWindow === '7d'
            ? ' (7d tightest)'
            : (s.bottleneckWindow === '5h' ? ' (5h tightest)' : '');
        const reasonEn = s.available === false
            ? (s.unavailableReason || 'Not available locally')
            : (isRec ? `Highest headroom (${fh} / ${wk})${bn}` : `${fh} / ${wk}${bn}`);
        return {
            provider: s.provider,
            label: s.label,
            effectiveRemainingPct: s.effectiveRemainingPct,
            fiveHourRemainingPct: s.fiveHourRemainingPct,
            weeklyRemainingPct: s.weeklyRemainingPct,
            bottleneckWindow: s.bottleneckWindow ?? null,
            isLowQuota: s.isLowQuota ?? false,
            isExhausted: s.isExhausted ?? false,
            available: s.available !== false,
            recommended: isRec,
            reasonEn,
        };
    });
}

export function recommendRoleSwitches(
    defaults: Required<PlanDefaultRoles>,
    standings: readonly ProviderQuotaStanding[],
    options?: { lowQuotaThresholdPct?: number },
): PlanRoleSwitchSuggestion[] {
    const threshold = options?.lowQuotaThresholdPct ?? LOW_QUOTA_HANDOFF_THRESHOLD_PCT;
    const byProv = new Map(standings.map(s => [s.provider, s]));
    const suggestions: PlanRoleSwitchSuggestion[] = [];
    for (const role of ['planner', 'implementer', 'reviewer'] as const) {
        const currentProvider = defaults[role];
        const currentStanding = byProv.get(currentProvider);
        if (!currentStanding) { continue; }
        const curEff = currentStanding.effectiveRemainingPct;
        const isUnavail = currentStanding.available === false;
        const isExhausted = curEff !== null && curEff <= 0;
        const isLow = curEff !== null && curEff <= threshold;
        if (!isUnavail && !isExhausted && !isLow) { continue; }

        const recs = recommendProviderByQuota(role, standings, currentProvider);
        const best = recs.find(r => r.provider !== currentProvider && r.available !== false && (r.effectiveRemainingPct === null || r.effectiveRemainingPct > 0));
        if (!best) { continue; }
        const suggestedStanding = byProv.get(best.provider);
        if (!suggestedStanding) { continue; }
        // Only suggest switch when target genuinely improves headroom (or current is unavailable)
        if (!isUnavail && curEff !== null && best.effectiveRemainingPct !== null && best.effectiveRemainingPct <= curEff) {
            continue;
        }
        const reason: PlanRoleSwitchSuggestion['reason'] = isUnavail
            ? 'unavailable'
            : (isExhausted ? 'exhausted' : 'low');
        const curWindow = currentStanding.bottleneckWindow === '7d'
            ? `7d ${Math.round(currentStanding.weeklyRemainingPct ?? 0)}%`
            : (currentStanding.bottleneckWindow === '5h'
                ? `5h ${Math.round(currentStanding.fiveHourRemainingPct ?? 0)}%`
                : (curEff !== null ? `${Math.round(curEff)}%` : 'unavailable'));
        const bestWindow = best.effectiveRemainingPct !== null ? `${Math.round(best.effectiveRemainingPct)}% min headroom` : 'available';
        const roleName = role === 'planner' ? 'Planner' : (role === 'implementer' ? 'Implementer' : 'Reviewer');
        const statusWord = reason === 'unavailable' ? 'is unavailable' : (reason === 'exhausted' ? 'hit its quota limit' : 'is running low');
        suggestions.push({
            role,
            currentProvider,
            currentStanding,
            suggestedProvider: best.provider,
            suggestedStanding,
            reason,
            messageEn: `${roleName} (${currentStanding.label}) ${statusWord} (${curWindow}). Switch to ${best.label} (${bestWindow}).`,
        });
    }
    return suggestions;
}

export function buildPlanHandoffPrompt(
    plan: PlanDocument | null,
    mode: PlanHandoffMode,
    context: PlanHandoffContext = {},
): PlanHandoffResult {
    const maxChars = Math.max(1200, Math.min(24_000, context.maxChars ?? 12_000));
    const targetProvider: OrchestratorProvider = context.overrideProvider
        ?? (mode === 'plan'
            ? (plan?.planner ?? 'claude-code')
            : mode === 'review'
                ? (plan?.reviewer ?? 'codex')
                : (plan?.implementer ?? 'antigravity'));
    const fallbackProv = context.fallbackProvider && context.fallbackProvider !== targetProvider
        ? PROVIDER_LABELS[context.fallbackProvider]
        : 'the available provider with the highest remaining 5h/7d headroom';
    const lowThresh = Math.max(1, Math.min(50, Math.round(context.lowQuotaThresholdPct ?? LOW_QUOTA_HANDOFF_THRESHOLD_PCT)));
    const lines: string[] = [];
    let maxRoundsWarning = false;

    const appendOperatingGuardrails = (planFileRef: string, handoffDirRef: string) => {
        lines.push(
            '',
            '## Token Economy, Monitoring & Quota Safety',
            '- **Keep context lean**: Read only relevant files/lines; never paste whole files, long logs, or chat history.',
            '- **Single-worker default**: Run at most **1 active streaming worker per task** unless the user explicitly asks for more.',
            `- **Plan monitoring & transfers**: Re-read \`${planFileRef}\` and \`.agents/plans/roadmap.md\` periodically to coordinate child/dependent steps. Save every handoff to another role/AI as a \`.md\` file inside \`${handoffDirRef}\` and link it under \`## Handoff Log\` in the main plan.`,
            `- **Low-quota checkpoint**: If you (or the parent planner) see 5h or 7d quota dropping to **<= ${lowThresh}% remaining** or hitting a limit, **stop early**, check off finished \`- [x]\` items, write a \`continue\` handoff \`.md\` file in \`${handoffDirRef}\` (completed vs remaining work, touched files), and hand off to ${fallbackProv} — or pause and ask the user how to proceed.`,
        );
    };

    if (mode === 'plan' || !plan) {
        const availList = context.availableProviders?.length
            ? context.availableProviders.map(p => `${p} (${PROVIDER_LABELS[p]})`).join(', ')
            : 'claude-code, antigravity, codex';
        lines.push(`# Cross-AI Roadmap & Plan Task (${PROVIDER_LABELS[targetProvider]})`);
        lines.push('');
        lines.push('Create or update `.agents/plans/roadmap.md` and one self-contained Markdown plan file per item in `.agents/plans/`.');
        lines.push(`Available AI providers on this PC: ${availList}. Assign roles only from available providers (if only 1 is available, use it for all roles without blocking).`);
        if (context.userGoal) {
            lines.push('', '## Goal', context.userGoal.trim());
        }
        lines.push(
            '',
            '## Required Plan File Format',
            'Each `.agents/plans/<id>.md` file MUST start with YAML frontmatter:',
            '- `id`, `title`, `status: todo`, `parent_id` (optional), `planner`, `implementer`, `reviewer`',
            '- `round: 0`, `max_rounds: 3`, `depends_on: []`',
            '- `sessions:` (block YAML):',
            '```yaml',
            'sessions:',
            '  planner: <id>',
            '  implementer: <id>',
            '  reviewer: <id>',
            '```',
            '- `target_files: [...]`, `verify_commands: [...]`',
            '',
            'And sections: `## Goal`, `## Checklist` (using `- [ ]`), `## Acceptance Criteria`, `## Handoff Log`, `## Review Notes`.',
            'Keep each plan self-contained so a different AI can implement or review it without reading this chat history.',
        );
        appendOperatingGuardrails('.agents/plans/<YYYY-MM-DD-HH-MM-slug>/plan.md', '.agents/plans/<YYYY-MM-DD-HH-MM-slug>/todo/');
    } else if (mode === 'implement') {
        const openItems = plan.checklist.filter(c => !c.checked);
        const handoffDir = `.agents/plans/${plan.id}/todo/`;
        lines.push(`# Implement Plan: ${plan.title} (\`${plan.id}\`)`);
        lines.push(`File: \`${plan.relPath}\` · Role: Implementer (${PROVIDER_LABELS[targetProvider]})`);
        lines.push(`Status: \`${plan.status}\` · Round: ${plan.round}/${plan.maxRounds}`);
        if (context.handoffFileRelPath) {
            lines.push(`Handoff File: \`${context.handoffFileRelPath}\``);
        }
        if (plan.goal) { lines.push('', '## Goal', plan.goal); }
        if (plan.targetFiles.length) {
            lines.push('', '## Target Files', ...plan.targetFiles.map(f => `- \`${f}\``));
        }
        lines.push('', '## Open Checklist Items');
        if (openItems.length) {
            lines.push(...openItems.map(i => `- [ ] ${i.text}`));
        } else {
            lines.push('- (No unchecked items — verify acceptance criteria and finalize)');
        }
        if (plan.acceptanceCriteria.length) {
            lines.push('', '## Acceptance Criteria', ...plan.acceptanceCriteria.map(a => `- ${a}`));
        }
        if (plan.verifyCommands.length) {
            lines.push('', '## Verify Commands', ...plan.verifyCommands.map(c => `- \`${c}\``));
        }
        lines.push(
            '',
            '## Completion Instructions',
            `1. Implement all open items strictly within the scope of \`${plan.relPath}\`.`,
            '2. Run the verification commands above and fix any errors.',
            `3. Mark completed items \`- [x]\` in \`${plan.relPath}\`, update frontmatter \`status: review\` (or \`done\` if single-AI/no review step), and sync \`.agents/plans/roadmap.md\`.`,
        );
        appendOperatingGuardrails(plan.relPath, handoffDir);
    } else if (mode === 'review') {
        const handoffDir = `.agents/plans/${plan.id}/todo/`;
        lines.push(`# Review Plan Implementation: ${plan.title} (\`${plan.id}\`)`);
        lines.push(`File: \`${plan.relPath}\` · Role: Reviewer (${PROVIDER_LABELS[targetProvider]})`);
        lines.push(`Round: ${plan.round}/${plan.maxRounds}`);
        if (context.handoffFileRelPath) {
            lines.push(`Handoff File: \`${context.handoffFileRelPath}\``);
        }
        if (plan.goal) { lines.push('', '## Goal', plan.goal); }
        if (plan.acceptanceCriteria.length) {
            lines.push('', '## Acceptance Criteria', ...plan.acceptanceCriteria.map(a => `- ${a}`));
        }
        if (plan.verifyCommands.length) {
            lines.push('', '## Expected Verification', ...plan.verifyCommands.map(c => `- \`${c}\``));
        }
        if (context.changedFiles?.length) {
            lines.push('', '## Changed Files', ...context.changedFiles.map(f => `- \`${f}\``));
        }
        if (context.gitDiffStat && context.gitDiffStat.trim()) {
            lines.push('', '## Git Diff Summary', '```', context.gitDiffStat.trim().slice(0, 3000), '```');
        }
        lines.push(
            '',
            '## Review Instructions',
            `1. Inspect the implementation against \`${plan.relPath}\` and the current \`git diff\`.`,
            '2. If bugs, regressions, or missing requirements are found:',
            `   - Append each finding under \`## Review Notes\` in \`${plan.relPath}\` as \`- [ ] [blocking|minor] (${targetProvider}) <file/issue>\`.`,
            `   - Update frontmatter \`status: changes_requested\`, increment \`round: ${plan.round + 1}\`, write a \`fix\` handoff file in \`${handoffDir}\`, and sync \`.agents/plans/roadmap.md\`.`,
            '3. If everything passes cleanly:',
            `   - Update frontmatter \`status: done\`, move task files from \`${handoffDir}\` to \`.agents/plans/${plan.id}/done/\` (with frontmatter \`status: done\`), and mark the line \`- [x]\` in \`.agents/plans/roadmap.md\`.`,
        );
        appendOperatingGuardrails(plan.relPath, handoffDir);
    } else if (mode === 'continue') {
        const doneItems = plan.checklist.filter(c => c.checked);
        const openItems = plan.checklist.filter(c => !c.checked);
        const handoffDir = `.agents/plans/${plan.id}/todo/`;
        lines.push(`# Continue Plan (Checkpoint Transfer): ${plan.title} (\`${plan.id}\`)`);
        lines.push(`File: \`${plan.relPath}\` · New Owner: ${PROVIDER_LABELS[targetProvider]}`);
        lines.push(`Status: \`${plan.status}\` · Progress: ${plan.doneCount}/${plan.totalCount}`);
        if (context.checkpointReason) {
            lines.push(`Transfer Reason: ${context.checkpointReason.trim()}`);
        }
        if (context.handoffFileRelPath) {
            lines.push(`Handoff File: \`${context.handoffFileRelPath}\``);
        }
        if (plan.goal) { lines.push('', '## Goal', plan.goal); }
        if (doneItems.length) {
            lines.push('', '## Already Completed (do NOT redo)', ...doneItems.map(i => `- [x] ${i.text}`));
        }
        lines.push('', '## Remaining Open Items');
        if (openItems.length) {
            lines.push(...openItems.map(i => `- [ ] ${i.text}`));
        } else {
            lines.push('- (Verify acceptance criteria, review notes, and finalize status)');
        }
        if (plan.targetFiles.length) {
            lines.push('', '## Target Files', ...plan.targetFiles.map(f => `- \`${f}\``));
        }
        if (plan.verifyCommands.length) {
            lines.push('', '## Verify Commands', ...plan.verifyCommands.map(c => `- \`${c}\``));
        }
        lines.push(
            '',
            '## Resume Instructions',
            '1. Check `git status -s` and `git diff --stat` first — do NOT redo completed items.',
            `2. Finish ONLY the remaining open items inside \`${plan.relPath}\`.`,
            `3. Mark completed items \`- [x]\`, update frontmatter \`status: review\` (or \`done\`), and sync \`.agents/plans/roadmap.md\`.`,
        );
        appendOperatingGuardrails(plan.relPath, handoffDir);
    } else {
        // mode === 'fix'
        const handoffDir = `.agents/plans/${plan.id}/todo/`;
        maxRoundsWarning = plan.round >= plan.maxRounds;
        const openNotes = plan.reviewNotes.filter(n => !n.resolved);
        lines.push(`# Fix Review Notes: ${plan.title} (\`${plan.id}\`)`);
        lines.push(`File: \`${plan.relPath}\` · Role: Implementer (${PROVIDER_LABELS[targetProvider]})`);
        lines.push(`Round: ${plan.round}/${plan.maxRounds}`);
        if (context.handoffFileRelPath) {
            lines.push(`Handoff File: \`${context.handoffFileRelPath}\``);
        }
        if (maxRoundsWarning) {
            lines.push('', `> WARNING: Max review rounds (${plan.maxRounds}) reached. Escalate to planner (${PROVIDER_LABELS[plan.planner]}) or user if root design is unclear.`);
        }
        lines.push('', '## Open Review Notes');
        if (openNotes.length) {
            lines.push(...openNotes.map(n => `- [ ] [${n.severity}] (${n.author}) ${n.text}`));
        } else {
            lines.push('- (No open review notes parsed — check `## Review Notes` directly in the plan file)');
        }
        if (plan.verifyCommands.length) {
            lines.push('', '## Verify Commands', ...plan.verifyCommands.map(c => `- \`${c}\``));
        }
        lines.push(
            '',
            '## Completion Instructions',
            '1. Address all blocking (and requested minor) review notes minimally without unrelated refactors.',
            '2. Re-run the verification commands above.',
            `3. Mark resolved notes \`- [x]\` in \`${plan.relPath}\`, update frontmatter \`status: review\`, and sync \`.agents/plans/roadmap.md\`.`,
        );
        appendOperatingGuardrails(plan.relPath, handoffDir);
    }

    let prompt = redactSecretsFromText(lines.join('\n').trim());
    if (prompt.length > maxChars) {
        prompt = `${prompt.slice(0, maxChars - 1).trimEnd()}…`;
    }

    return {
        mode,
        planId: plan?.id ?? null,
        targetProvider,
        prompt,
        maxRoundsWarning,
    };
}
