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

export type PlanHandoffMode = 'plan' | 'implement' | 'review' | 'fix';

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
    plans: PlanDocument[];
    childrenByParentId: Record<string, string[]>;
    plansBySessionId: Record<string, string[]>;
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
    updatedAtMs: number | null;
    source: string | null;
}

export interface ProviderQuotaRecommendation {
    provider: OrchestratorProvider;
    label: string;
    effectiveRemainingPct: number | null;
    fiveHourRemainingPct: number | null;
    weeklyRemainingPct: number | null;
    recommended: boolean;
    reasonEn: string;
}

export interface PlanHandoffContext {
    workspaceRoot?: string;
    roadmapPath?: string | null;
    gitDiffStat?: string | null;
    changedFiles?: readonly string[];
    userGoal?: string | null;
    overrideProvider?: OrchestratorProvider;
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
        return {
            ok: true,
            plan: parsePlanMarkdown(updated, { filePath, workspaceRoot: wsRoot, mtimeMs: st.mtimeMs, defaults: options?.defaults }),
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
        return {
            ok: true,
            plan: parsePlanMarkdown(updated, { filePath, workspaceRoot: wsRoot, mtimeMs: st.mtimeMs, defaults: options?.defaults }),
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
        return {
            ok: true,
            plan: parsePlanMarkdown(updated, { filePath, workspaceRoot: wsRoot, mtimeMs: st.mtimeMs, defaults: options?.defaults }),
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
        return {
            ok: true,
            plan: parsePlanMarkdown(updated, { filePath, workspaceRoot: wsRoot, mtimeMs: st.mtimeMs, defaults: options?.defaults }),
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
            const name = path.basename(fp, path.extname(fp));
            const lower = name.toLowerCase();
            if (lower === 'roadmap' || lower === 'readme' || lower === 'index') { continue; }
            const m = name.match(/^(\d+)(?:[-_]|$)/);
            if (m) {
                const n = Number(m[1]);
                if (Number.isFinite(n) && n > maxNum) { maxNum = n; }
            }
        }
    }
    let nextNum = maxNum + 1;
    let candidate = `${String(nextNum).padStart(2, '0')}-${safeBase}`;
    while (fs.existsSync(path.join(plansDir, `${candidate}.md`))) {
        nextNum += 1;
        candidate = `${String(nextNum).padStart(2, '0')}-${safeBase}`;
    }
    return candidate;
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
    } = {},
): { ok: boolean; created: boolean; error?: string; roadmapPath: string | null; planPath: string } {
    try {
        fs.mkdirSync(plansDir, { recursive: true });
        const roadmapPath = path.join(plansDir, 'roadmap.md');
        const shouldInitRoadmap = input.initRoadmap !== false;
        const createdRoadmap = shouldInitRoadmap && !fs.existsSync(roadmapPath);
        const explicitId = typeof input.id === 'string' && input.id.trim().length > 0;
        const id = explicitId
            ? sanitizePlanId(input.id!)
            : nextFreePlanId(plansDir, 'initial-task');
        const title = (input.title || 'Initial roadmap task').trim();
        const planner = input.defaults?.planner ?? 'claude-code';
        const implementer = input.defaults?.implementer ?? 'antigravity';
        const reviewer = input.defaults?.reviewer ?? 'codex';
        const planPath = path.join(plansDir, `${id}.md`);
        if (!isPathInsideDir(planPath, plansDir)) {
            return { ok: false, created: false, error: 'Invalid plan id.', roadmapPath: null, planPath };
        }
        if (fs.existsSync(planPath)) {
            return {
                ok: false,
                created: false,
                error: 'Plan already exists.',
                roadmapPath: fs.existsSync(roadmapPath) ? roadmapPath : null,
                planPath,
            };
        }
        const template = [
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
            '## Review Notes',
            '<!-- Reviewer appends: - [ ] [blocking|minor] (codex) Finding description -->',
            '',
        ].join('\n');
        writeAtomicUtf8(planPath, template);
        if (createdRoadmap) {
            const roadmapMd = [
                '# Project Roadmap',
                '',
                '> Managed by Anticlaudex Cross-AI Orchestrator. Each item links to a self-contained plan file in this folder.',
                '',
                `- [ ] [${title}](${id}.md) — \`todo\` (planner: \`${planner}\`, implementer: \`${implementer}\`, reviewer: \`${reviewer}\`)`,
                '',
            ].join('\n');
            writeAtomicUtf8(roadmapPath, roadmapMd);
        }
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
            relPath: `.agents/plans/plan-${idx + 1}.md`,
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
    return {
        ...snapshot,
        workspaceRoot: '',
        plansDir: '.agents/plans',
        roadmapPath: snapshot.roadmapPath ? '.agents/plans/roadmap.md' : null,
        plans,
        childrenByParentId,
        plansBySessionId,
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
    const plans: PlanDocument[] = [];
    const seenPaths = new Set<string>();

    for (const fp of mdFiles) {
        const lower = path.basename(fp).toLowerCase();
        if (lower === 'roadmap.md' || lower === 'readme.md' || lower === 'index.md') {
            if (lower === 'roadmap.md' && !roadmapPath) { roadmapPath = fp; }
            continue;
        }
        seenPaths.add(fp);
        try {
            const st = fs.statSync(fp);
            if (!st.isFile() || st.size <= 0 || st.size > MAX_PLAN_FILE_BYTES) { continue; }
            const cached = planFileCache.get(fp);
            let doc: PlanDocument;
            if (cached && cached.mtimeMs === st.mtimeMs && cached.size === st.size) {
                doc = cached.doc;
            } else {
                const raw = fs.readFileSync(fp, 'utf8');
                doc = parsePlanMarkdown(raw, {
                    filePath: fp,
                    workspaceRoot,
                    mtimeMs: st.mtimeMs,
                    defaults: options.defaults,
                });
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
        plans,
        childrenByParentId,
        plansBySessionId,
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
    const groups = quotaSummary?.groups ?? [];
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

export function collectProviderQuotaStandings(input: {
    externalProviders?: MultiProviderSnapshot | null;
    quotaSummary?: UserQuotaSummary | null;
    modelConfigs?: readonly ModelConfig[] | null;
}): ProviderQuotaStanding[] {
    const claude = pctFromExternalQuota(input.externalProviders?.claudeCode?.quota);
    const codex = pctFromExternalQuota(input.externalProviders?.codex?.quota);
    const agy = pctFromAntigravityQuota(input.quotaSummary, input.modelConfigs);
    return [
        {
            provider: 'claude-code',
            label: PROVIDER_LABELS['claude-code'],
            fiveHourRemainingPct: claude.fiveHour,
            weeklyRemainingPct: claude.weekly,
            effectiveRemainingPct: claude.effective,
            updatedAtMs: claude.updatedAtMs,
            source: claude.source,
        },
        {
            provider: 'antigravity',
            label: PROVIDER_LABELS.antigravity,
            fiveHourRemainingPct: agy.fiveHour,
            weeklyRemainingPct: agy.weekly,
            effectiveRemainingPct: agy.effective,
            updatedAtMs: null,
            source: agy.effective !== null ? 'rpc' : null,
        },
        {
            provider: 'codex',
            label: PROVIDER_LABELS.codex,
            fiveHourRemainingPct: codex.fiveHour,
            weeklyRemainingPct: codex.weekly,
            effectiveRemainingPct: codex.effective,
            updatedAtMs: codex.updatedAtMs,
            source: codex.source,
        },
    ];
}

export function recommendProviderByQuota(
    role: PlanRole,
    standings: readonly ProviderQuotaStanding[],
    excludeProvider?: OrchestratorProvider,
): ProviderQuotaRecommendation[] {
    const sorted = [...standings].sort((a, b) => {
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

    const top = sorted[0];
    return sorted.map((s) => {
        const isRec = s.provider === top?.provider && (s.effectiveRemainingPct === null || s.effectiveRemainingPct > 0);
        const fh = s.fiveHourRemainingPct !== null ? `${Math.round(s.fiveHourRemainingPct)}% 5h` : '— 5h';
        const wk = s.weeklyRemainingPct !== null ? `${Math.round(s.weeklyRemainingPct)}% 7d` : '— 7d';
        return {
            provider: s.provider,
            label: s.label,
            effectiveRemainingPct: s.effectiveRemainingPct,
            fiveHourRemainingPct: s.fiveHourRemainingPct,
            weeklyRemainingPct: s.weeklyRemainingPct,
            recommended: isRec,
            reasonEn: isRec ? `Highest headroom (${fh} / ${wk})` : `${fh} / ${wk}`,
        };
    });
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

    const lines: string[] = [];
    let maxRoundsWarning = false;

    if (mode === 'plan' || !plan) {
        lines.push(`# Cross-AI Roadmap & Plan Task (${PROVIDER_LABELS[targetProvider]})`);
        lines.push('');
        lines.push('Create or update `.agents/plans/roadmap.md` and one self-contained Markdown plan file per item in `.agents/plans/`.');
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
            'And sections: `## Goal`, `## Checklist` (using `- [ ]`), `## Acceptance Criteria`, `## Review Notes`.',
            'Keep each plan self-contained so a different AI can implement or review it without reading this chat history.',
        );
    } else if (mode === 'implement') {
        const openItems = plan.checklist.filter(c => !c.checked);
        lines.push(`# Implement Plan: ${plan.title} (\`${plan.id}\`)`);
        lines.push(`File: \`${plan.relPath}\` · Role: Implementer (${PROVIDER_LABELS[targetProvider]})`);
        lines.push(`Status: \`${plan.status}\` · Round: ${plan.round}/${plan.maxRounds}`);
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
            `3. Mark completed items \`- [x]\` in \`${plan.relPath}\` and update frontmatter \`status: review\`.`,
        );
    } else if (mode === 'review') {
        lines.push(`# Review Plan Implementation: ${plan.title} (\`${plan.id}\`)`);
        lines.push(`File: \`${plan.relPath}\` · Role: Reviewer (${PROVIDER_LABELS[targetProvider]})`);
        lines.push(`Round: ${plan.round}/${plan.maxRounds}`);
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
            `   - Update frontmatter \`status: changes_requested\` and increment \`round: ${plan.round + 1}\`.`,
            '3. If everything passes cleanly:',
            `   - Update frontmatter \`status: done\`.`,
        );
    } else {
        // mode === 'fix'
        maxRoundsWarning = plan.round >= plan.maxRounds;
        const openNotes = plan.reviewNotes.filter(n => !n.resolved);
        lines.push(`# Fix Review Notes: ${plan.title} (\`${plan.id}\`)`);
        lines.push(`File: \`${plan.relPath}\` · Role: Implementer (${PROVIDER_LABELS[targetProvider]})`);
        lines.push(`Round: ${plan.round}/${plan.maxRounds}`);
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
            `3. Mark resolved notes \`- [x]\` in \`${plan.relPath}\` and update frontmatter \`status: review\`.`,
        );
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
