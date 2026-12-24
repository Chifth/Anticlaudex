// ─── OpenAI / Codex CLI Local Telemetry Scanner ──────────────────────────────
// Strictly read-only, incremental scanner for `~/.codex/sessions/**/rollout-*.jsonl`
// and `~/.codex/models_cache.json`. Extracts:
//   - Per-turn token usage (uncached input, cached input, output, reasoning)
//   - Exact live context window occupancy & limit (`model_context_window` / catalog)
//   - Live 5-hour (`primary`) and 7-day (`secondary`) rate-limit percentages & reset timers
//   - Session metadata (cwd, session_id, title, tool calls)
//
// Zero VS Code, DOM, or external npm dependencies.

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import type { GMCallEntry, GMConversationData } from '../gm/types';
import { getContextLimit } from '../models';
import type { ModelPricing } from '../pricing-store';
import {
    buildProviderContextBreakdown,
    cleanSessionTitle,
    collectRecentJsonlFiles,
    computeConversationCostUsd,
    computeProviderPeriodUsage,
    computeProviderTodayTotals,
    createBaseProviderCall,
    estimateColdResumeCostUsd,
    localDateKeyFromIso,
    providerApiLabel,
    resolveProviderBaseDirs,
    scanJsonlFileIncremental,
    selectActiveProviderSession,
    type DiscoveredJsonlFile,
    type IncrementalFileEntry,
} from './jsonl-scan-utils';
import {
    DEFAULT_PROMPT_CACHE_TTL_SECONDS,
    clampPercent,
    doWorkspacePathsMatch,
    type ProviderAggregateSnapshot,
    type ProviderContextSnapshot,
    type ProviderQuotaSnapshot,
    type ProviderQuotaWindow,
} from './types';

export interface CodexScanOptions {
    codexHomeDir?: string;
    workspaceUris?: readonly string[];
    customPricing?: Record<string, ModelPricing>;
    maxFiles?: number;
    maxAgeDays?: number;
    nowMs?: number;
    homedir?: () => string;
    pluginInstalled?: boolean;
}

interface CodexFileParseState {
    sessionId: string;
    cwd: string;
    title: string;
    currentModel: string;
    currentEffort: string;
    modelContextWindow: number;
    firstTimestampMs: number;
    lastTimestampMs: number;
    lastEventTsMs: number;
    hasActiveTask: boolean;
    lastCompletedAtMs: number;
    lastTotalSignature: string;
    compactionCount: number;
    calls: GMCallEntry[];
    pendingTools: string[];
    latestRateLimits: {
        updatedAtMs: number;
        planType: string | null;
        creditsBalance: number | null;
        primary: ProviderQuotaWindow | null;
        secondary: ProviderQuotaWindow | null;
    } | null;
    latestContext: {
        usedTokens: number;
        limitTokens: number;
        inputTokens: number;
        cachedInputTokens: number;
        outputTokens: number;
        reasoningTokens: number;
        systemTokens: number;
        chatTokens: number;
        toolCallTokens: number;
        toolResultTokens: number;
    } | null;
    toolCallChars: number;
    toolResultChars: number;
    messageChars: number;
}

interface CodexModelCatalogEntry {
    contextWindow: number;
    displayName: string;
}

function asRecord(value: unknown): Record<string, unknown> | null {
    return value && typeof value === 'object' && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : null;
}

function nonNegInt(value: unknown): number {
    return typeof value === 'number' && Number.isFinite(value) && value > 0
        ? Math.round(value)
        : 0;
}

function parseCodexWindow(raw: unknown): ProviderQuotaWindow | null {
    const rec = asRecord(raw);
    if (!rec) { return null; }
    const usedPercent = clampPercent(rec.used_percent);
    const windowMinutes = nonNegInt(rec.window_minutes);
    const resetsRaw = typeof rec.resets_at === 'number' && Number.isFinite(rec.resets_at)
        ? rec.resets_at
        : null;
    // Codex stores resets_at in Unix seconds (occasionally ms if > 1e12)
    const resetAtMs = resetsRaw !== null && resetsRaw > 0
        ? (resetsRaw > 1e12 ? Math.round(resetsRaw) : Math.round(resetsRaw * 1000))
        : null;
    if (usedPercent === null && resetAtMs === null) { return null; }
    return {
        usedPercent,
        remainingPercent: usedPercent !== null ? Math.max(0, Math.min(100, 100 - usedPercent)) : null,
        resetAtMs,
        windowMinutes,
    };
}

export function formatCodexModelDisplay(modelSlug: string, effort?: string, catalogDisplay?: string): string {
    const base = catalogDisplay || modelSlug || 'Codex';
    const cleanEffort = (effort || '').trim();
    if (!cleanEffort || /\([^)]+\)$/.test(base)) { return base; }
    const cap = cleanEffort.charAt(0).toUpperCase() + cleanEffort.slice(1).toLowerCase();
    return `${base} (${cap})`;
}

export class CodexScanner {
    private fileCache = new Map<string, IncrementalFileEntry<CodexFileParseState>>();
    private catalogCache = new Map<string, { mtimeMs: number; models: Map<string, CodexModelCatalogEntry> }>();
    private identityCache = new Map<string, { mtimeMs: number; size: number; identity: { email?: string; name?: string; planType?: string } | null }>();

    clearCache(): void {
        this.fileCache.clear();
        this.catalogCache.clear();
        this.identityCache.clear();
    }

    /**
     * Read ONLY non-secret OpenID profile claims (email, name, plan) from local `~/.codex/auth.json`
     * `tokens.id_token` payload. Access/refresh tokens and API keys are never extracted or retained.
     */
    private readCodexAccountIdentity(
        roots: readonly string[],
    ): { email?: string; name?: string; planType?: string } | null {
        for (const root of roots) {
            const authPath = path.join(root, 'auth.json');
            try {
                if (!fs.existsSync(authPath)) { continue; }
                const st = fs.statSync(authPath);
                if (!st.isFile() || st.size <= 0 || st.size > 256 * 1024) { continue; }
                const cached = this.identityCache.get(authPath);
                if (cached && cached.mtimeMs === st.mtimeMs && cached.size === st.size) {
                    if (cached.identity) { return cached.identity; }
                    continue;
                }
                let identity: { email?: string; name?: string; planType?: string } | null = null;
                const parsed = asRecord(JSON.parse(fs.readFileSync(authPath, 'utf8')));
                const tokens = asRecord(parsed?.tokens);
                const idToken = typeof tokens?.id_token === 'string' ? tokens.id_token : '';
                const parts = idToken ? idToken.split('.') : [];
                if (parts.length === 3 && parts[1]) {
                    const claims = asRecord(JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')));
                    if (claims) {
                        const email = typeof claims.email === 'string' && claims.email.trim()
                            ? claims.email.trim() : undefined;
                        const name = typeof claims.name === 'string' && claims.name.trim()
                            ? claims.name.trim() : undefined;
                        const authNs = asRecord(claims['https://api.openai.com/auth']);
                        const planType = typeof authNs?.chatgpt_plan_type === 'string' && authNs.chatgpt_plan_type.trim()
                            ? authNs.chatgpt_plan_type.trim() : undefined;
                        if (email || name || planType) {
                            identity = {
                                ...(email ? { email } : {}),
                                ...(name ? { name } : {}),
                                ...(planType ? { planType } : {}),
                            };
                        }
                    }
                }
                this.identityCache.set(authPath, { mtimeMs: st.mtimeMs, size: st.size, identity });
                if (identity) { return identity; }
            } catch {
                // Ignore missing or unreadable auth profile claims
            }
        }
        return null;
    }

    private loadModelCatalog(roots: readonly string[]): Map<string, CodexModelCatalogEntry> {
        const merged = new Map<string, CodexModelCatalogEntry>();
        for (const root of roots) {
            const catalogPath = path.join(root, 'models_cache.json');
            try {
                if (!fs.existsSync(catalogPath)) { continue; }
                const st = fs.statSync(catalogPath);
                const cached = this.catalogCache.get(catalogPath);
                if (cached && cached.mtimeMs === st.mtimeMs) {
                    for (const [k, v] of cached.models) { merged.set(k, v); }
                    continue;
                }
                const raw = JSON.parse(fs.readFileSync(catalogPath, 'utf8')) as { models?: unknown[] };
                const map = new Map<string, CodexModelCatalogEntry>();
                if (Array.isArray(raw?.models)) {
                    for (const item of raw.models) {
                        const rec = asRecord(item);
                        if (!rec || typeof rec.slug !== 'string') { continue; }
                        const cw = nonNegInt(rec.context_window);
                        const disp = typeof rec.display_name === 'string' && rec.display_name.trim()
                            ? rec.display_name.trim()
                            : rec.slug;
                        map.set(rec.slug, { contextWindow: cw, displayName: disp });
                    }
                }
                this.catalogCache.set(catalogPath, { mtimeMs: st.mtimeMs, models: map });
                for (const [k, v] of map) { merged.set(k, v); }
            } catch {
                // Ignore invalid models_cache.json
            }
        }
        return merged;
    }

    private loadSessionTitles(roots: readonly string[]): Map<string, string> {
        const titles = new Map<string, string>();
        for (const root of roots) {
            const idxPath = path.join(root, 'session_index.jsonl');
            try {
                if (!fs.existsSync(idxPath)) { continue; }
                const st = fs.statSync(idxPath);
                if (st.size > 4 * 1024 * 1024) { continue; }
                const lines = fs.readFileSync(idxPath, 'utf8').split('\n');
                for (const line of lines) {
                    const trimmed = line.trim();
                    if (!trimmed.startsWith('{')) { continue; }
                    try {
                        const rec = JSON.parse(trimmed) as Record<string, unknown>;
                        const id = typeof rec.id === 'string' ? rec.id : '';
                        const title = typeof rec.thread_name === 'string' ? rec.thread_name
                            : (typeof rec.title === 'string' ? rec.title : '');
                        if (id && title) {
                            titles.set(id, cleanSessionTitle(title, id));
                        }
                    } catch {
                        // Ignore bad line
                    }
                }
            } catch {
                // Ignore unreadable index
            }
        }
        return titles;
    }

    scan(options: CodexScanOptions = {}): ProviderAggregateSnapshot {
        const nowMs = options.nowMs ?? Date.now();
        const roots = resolveProviderBaseDirs('.codex', {
            overrideDir: options.codexHomeDir,
            homedir: options.homedir,
        });
        const todayKey = localDateKeyFromIso(undefined, nowMs);

        if (roots.length === 0) {
            return {
                provider: 'codex',
                enabled: true,
                available: false,
                activeSession: null,
                allSessions: [],
                conversations: [],
                workspaceBySessionId: {},
                lastActivityBySessionId: {},
                quota: null,
                todayTotals: computeProviderTodayTotals([], todayKey, options.customPricing ?? {}),
                sessionCostUsd: null,
                lastScanAtMs: nowMs,
            };
        }

        const catalog = this.loadModelCatalog(roots);
        const indexTitles = this.loadSessionTitles(roots);
        const sessionDirs = roots
            .map(r => path.join(r, 'sessions'))
            .filter(d => fs.existsSync(d));
        const files = collectRecentJsonlFiles(sessionDirs, {
            maxFiles: options.maxFiles,
            maxAgeDays: options.maxAgeDays,
            nowMs,
        });

        // Evict stale cache entries for deleted files
        const presentPaths = new Set(files.map(f => f.filePath));
        for (const cachedPath of this.fileCache.keys()) {
            if (!presentPaths.has(cachedPath)) {
                this.fileCache.delete(cachedPath);
            }
        }

        const conversations: GMConversationData[] = [];
        const workspaceBySessionId: Record<string, string> = {};
        const lastActivityBySessionId: Record<string, number> = {};
        const allSessions: ProviderContextSnapshot[] = [];
        let freshestQuota: CodexFileParseState['latestRateLimits'] = null;
        const customPricing = options.customPricing ?? {};

        for (const file of files) {
            const state = this.parseRolloutFile(file, catalog);
            if (!state.sessionId) {
                state.sessionId = path.basename(file.filePath, '.jsonl');
            }
            const resolvedTitle = indexTitles.get(state.sessionId) || state.title || `Codex (${state.sessionId.slice(0, 8)})`;

            if (
                state.latestRateLimits
                && (state.latestRateLimits.primary || state.latestRateLimits.secondary)
                && (!freshestQuota || state.latestRateLimits.updatedAtMs > freshestQuota.updatedAtMs)
            ) {
                freshestQuota = state.latestRateLimits;
            }

            if (state.calls.length > 0) {
                const convId = `codex:${state.sessionId}`;
                if (state.cwd) { workspaceBySessionId[convId] = state.cwd; }
                lastActivityBySessionId[convId] = state.lastTimestampMs || file.mtimeMs;
                conversations.push({
                    cascadeId: convId,
                    title: resolvedTitle,
                    totalSteps: state.calls.length,
                    calls: state.calls,
                    hydrated: true,
                    coveredSteps: state.calls.length,
                    coverageRate: 1,
                    checkpointSummaries: [],
                });
            }

            if (state.latestContext && state.latestContext.usedTokens > 0) {
                const catalogEntry = catalog.get(state.currentModel);
                const limitTokens = state.latestContext.limitTokens
                    || state.modelContextWindow
                    || catalogEntry?.contextWindow
                    || getContextLimit(state.currentModel || 'gpt-5-codex');
                const usedTokens = state.latestContext.usedTokens;
                const modelSlug = state.currentModel || 'codex';
                const modelDisplay = formatCodexModelDisplay(modelSlug, state.currentEffort, catalogEntry?.displayName);
                const breakdown = buildProviderContextBreakdown({
                    model: modelSlug,
                    modelDisplayName: modelDisplay,
                    usedTokens,
                    limitTokens,
                    systemTokens: state.latestContext.systemTokens,
                    chatTokens: state.latestContext.chatTokens,
                    toolTokens: state.latestContext.toolCallTokens + state.latestContext.toolResultTokens,
                    thinkingTokens: state.latestContext.reasoningTokens,
                    sourceLabel: 'Codex',
                    stepCount: state.calls.length,
                });

                const cacheDenom = state.latestContext.inputTokens;
                const cacheHitPct = cacheDenom > 0
                    ? Math.max(0, Math.min(100, (state.latestContext.cachedInputTokens / cacheDenom) * 100))
                    : null;
                let inferredCompactions = state.compactionCount;
                if (inferredCompactions === 0 && state.calls.length > 1) {
                    for (let ci = 1; ci < state.calls.length; ci++) {
                        const prevCtx = state.calls[ci - 1].contextTokensUsed;
                        const curCtx = state.calls[ci].contextTokensUsed;
                        if (prevCtx > 0 && curCtx > 0 && curCtx < prevCtx * 0.6 && prevCtx - curCtx >= 20_000) {
                            inferredCompactions++;
                        }
                    }
                }
                allSessions.push({
                    provider: 'codex',
                    sessionId: `codex:${state.sessionId}`,
                    title: resolvedTitle,
                    model: modelSlug,
                    modelDisplay,
                    workspacePath: state.cwd,
                    usedTokens,
                    limitTokens,
                    usagePercent: limitTokens > 0 ? (usedTokens / limitTokens) * 100 : 0,
                    inputTokens: state.latestContext.inputTokens,
                    outputTokens: state.latestContext.outputTokens,
                    thinkingTokens: state.latestContext.reasoningTokens,
                    cacheReadTokens: state.latestContext.cachedInputTokens,
                    cacheWriteTokens: 0,
                    lastUpdatedMs: state.lastTimestampMs || file.mtimeMs,
                    breakdown,
                    compactionCount: inferredCompactions,
                    latestTtftSeconds: null,
                    cacheHitPct,
                    cacheTtlSeconds: DEFAULT_PROMPT_CACHE_TTL_SECONDS,
                    coldResumeCostUsd: estimateColdResumeCostUsd(state.currentModel, usedTokens, DEFAULT_PROMPT_CACHE_TTL_SECONDS, customPricing),
                });
            }
        }

        const workspaceUris = options.workspaceUris ?? [];
        const activeSession = selectActiveProviderSession(allSessions, workspaceUris);
        const activeConv = activeSession
            ? conversations.find(c => c.cascadeId === activeSession.sessionId)
            : (workspaceUris.length === 0 ? conversations[0] : undefined);
        const sessionCostUsd = computeConversationCostUsd(activeConv, customPricing);
        const todayTotals = computeProviderTodayTotals(conversations, todayKey, customPricing);

        let isRunning = false;
        let runningSessionId: string | null = null;
        let maxCompletedAtMs = 0;
        for (const file of files) {
            const st = this.fileCache.get(file.filePath)?.state;
            if (!st) { continue; }
            if (workspaceUris.length > 0 && !doWorkspacePathsMatch(st.cwd, workspaceUris)) {
                continue;
            }
            if (st.lastCompletedAtMs > maxCompletedAtMs) {
                maxCompletedAtMs = st.lastCompletedAtMs;
            }
            const activityTs = st.lastEventTsMs > 0 ? st.lastEventTsMs : file.mtimeMs;
            if (st.hasActiveTask && nowMs - activityTs <= 10 * 60_000) {
                isRunning = true;
                if (!runningSessionId && st.sessionId) {
                    runningSessionId = `codex:${st.sessionId}`;
                }
            }
        }

        const normalizeLiveWindow = (w: ProviderQuotaWindow | null | undefined): ProviderQuotaWindow | null => {
            if (!w) { return null; }
            if (w.resetAtMs !== null && w.resetAtMs <= nowMs) {
                return {
                    usedPercent: 0,
                    remainingPercent: 100,
                    resetAtMs: null,
                    windowMinutes: w.windowMinutes,
                };
            }
            return w;
        };
        const livePrimary = normalizeLiveWindow(freshestQuota?.primary);
        const liveSecondary = normalizeLiveWindow(freshestQuota?.secondary);
        const quota: ProviderQuotaSnapshot | null = freshestQuota && (livePrimary || liveSecondary || freshestQuota.primary || freshestQuota.secondary) ? {
            provider: 'codex',
            label: 'Codex (ChatGPT)',
            planType: freshestQuota.planType,
            creditsBalance: freshestQuota.creditsBalance,
            fiveHour: livePrimary,
            weekly: liveSecondary,
            source: 'jsonl',
            updatedAtMs: freshestQuota.updatedAtMs,
        } : null;

        const periodUsage = computeProviderPeriodUsage(conversations, nowMs, customPricing, quota?.fiveHour?.resetAtMs);
        const accountIdentity = this.readCodexAccountIdentity(roots);
        const resolvedPlan = freshestQuota?.planType || accountIdentity?.planType || undefined;

        return {
            provider: 'codex',
            enabled: true,
            available: files.length > 0 || roots.length > 0 || Boolean(options.pluginInstalled),
            activeSession,
            allSessions,
            conversations,
            workspaceBySessionId,
            lastActivityBySessionId,
            quota: quota ? { ...quota, ...(resolvedPlan ? { planType: resolvedPlan } : {}) } : null,
            todayTotals,
            periodUsage,
            sessionCostUsd,
            ...(accountIdentity ? { accountIdentity } : {}),
            activeAccountLabel: resolvedPlan ? `ChatGPT ${resolvedPlan}` : undefined,
            isRunning,
            lastCompletedAtMs: maxCompletedAtMs > 0 ? maxCompletedAtMs : null,
            runningSessionId,
            lastScanAtMs: nowMs,
        };
    }

    private parseRolloutFile(
        file: DiscoveredJsonlFile,
        catalog: Map<string, CodexModelCatalogEntry>,
    ): CodexFileParseState {
        return scanJsonlFileIncremental<CodexFileParseState>(
            file,
            this.fileCache,
            () => ({
                sessionId: '',
                cwd: '',
                title: '',
                currentModel: 'codex',
                currentEffort: '',
                modelContextWindow: 0,
                firstTimestampMs: 0,
                lastTimestampMs: file.mtimeMs,
                lastEventTsMs: 0,
                hasActiveTask: false,
                lastCompletedAtMs: 0,
                lastTotalSignature: '',
                compactionCount: 0,
                calls: [],
                pendingTools: [],
                latestRateLimits: null,
                latestContext: null,
                toolCallChars: 0,
                toolResultChars: 0,
                messageChars: 0,
            }),
            (rec, state) => {
                const tsStr = typeof rec.timestamp === 'string' ? rec.timestamp : '';
                const tsMs = tsStr ? Date.parse(tsStr) : NaN;
                if (Number.isFinite(tsMs)) {
                    if (!state.firstTimestampMs) { state.firstTimestampMs = tsMs; }
                    if (tsMs > state.lastTimestampMs) { state.lastTimestampMs = tsMs; }
                    if (tsMs > state.lastEventTsMs) { state.lastEventTsMs = tsMs; }
                }

                const topType = typeof rec.type === 'string' ? rec.type : '';
                const payload = asRecord(rec.payload);

                if (topType === 'session_meta' && payload) {
                    if (typeof payload.id === 'string' && payload.id) { state.sessionId = payload.id; }
                    else if (typeof payload.session_id === 'string' && payload.session_id) { state.sessionId = payload.session_id; }
                    if (typeof payload.cwd === 'string' && payload.cwd) { state.cwd = payload.cwd; }
                    if (typeof payload.model === 'string' && payload.model) { state.currentModel = payload.model; }
                    const cw = nonNegInt(payload.context_window);
                    if (cw > 0) { state.modelContextWindow = cw; }
                    return;
                }

                if (topType === 'turn_context' && payload) {
                    if (typeof payload.model === 'string' && payload.model) { state.currentModel = payload.model; }
                    if (typeof payload.effort === 'string') { state.currentEffort = payload.effort; }
                    if (typeof payload.cwd === 'string' && payload.cwd && !state.cwd) { state.cwd = payload.cwd; }
                    return;
                }

                if (topType === 'response_item' && payload) {
                    const itemType = typeof payload.type === 'string' ? payload.type : '';
                    if (itemType === 'custom_tool_call' || itemType === 'function_call') {
                        const toolName = typeof payload.name === 'string' ? payload.name.trim() : '';
                        if (toolName && !state.pendingTools.includes(toolName)) {
                            state.pendingTools.push(toolName);
                        }
                        const argsLen = typeof payload.arguments === 'string' ? payload.arguments.length
                            : (typeof payload.input === 'string' ? payload.input.length : 0);
                        state.toolCallChars += argsLen;
                    } else if (itemType === 'custom_tool_call_output' || itemType === 'function_call_output') {
                        const outLen = typeof payload.output === 'string' ? payload.output.length : 0;
                        state.toolResultChars += outLen;
                    } else if (itemType === 'message') {
                        const role = typeof payload.role === 'string' ? payload.role : '';
                        if (role === 'user' && !state.title && Array.isArray(payload.content)) {
                            for (const block of payload.content) {
                                const b = asRecord(block);
                                const txt = typeof b?.text === 'string' ? b.text.trim() : '';
                                if (txt && !txt.startsWith('<environment_context>') && !txt.startsWith('# AGENTS')) {
                                    state.title = cleanSessionTitle(txt, '');
                                    break;
                                }
                            }
                        }
                        const contentLen = Array.isArray(payload.content)
                            ? payload.content.reduce((sum, blk) => {
                                const b = asRecord(blk);
                                return sum + (typeof b?.text === 'string' ? b.text.length : 0);
                            }, 0)
                            : 0;
                        state.messageChars += contentLen;
                    }
                    return;
                }

                if (topType === 'event_msg' && payload) {
                    const msgType = typeof payload.type === 'string' ? payload.type : '';
                    const evTsMs = Number.isFinite(tsMs) ? tsMs : state.lastTimestampMs || file.mtimeMs;
                    if (msgType === 'context_compacted') {
                        state.compactionCount += 1;
                        return;
                    }
                    if (msgType === 'task_started') {
                        state.hasActiveTask = true;
                        return;
                    }
                    if (msgType === 'task_complete' || msgType === 'turn_aborted') {
                        state.hasActiveTask = false;
                        if (evTsMs > state.lastCompletedAtMs) {
                            state.lastCompletedAtMs = evTsMs;
                        }
                        return;
                    }
                }

                if (topType === 'event_msg' && payload && payload.type === 'token_count') {
                    const eventTsMs = Number.isFinite(tsMs) ? tsMs : state.lastTimestampMs;
                    const rateLimits = asRecord(payload.rate_limits);
                    if (rateLimits) {
                        const primary = parseCodexWindow(rateLimits.primary);
                        const secondary = parseCodexWindow(rateLimits.secondary);
                        const creditsRec = asRecord(rateLimits.credits);
                        const balRaw = creditsRec && typeof creditsRec.balance === 'string'
                            ? parseFloat(creditsRec.balance)
                            : (typeof creditsRec?.balance === 'number' ? creditsRec.balance : NaN);
                        const planType = typeof rateLimits.plan_type === 'string' ? rateLimits.plan_type : null;
                        const creditsBalance = Number.isFinite(balRaw) ? balRaw : null;
                        if (primary || secondary) {
                            state.latestRateLimits = {
                                updatedAtMs: eventTsMs,
                                planType: planType ?? state.latestRateLimits?.planType ?? null,
                                creditsBalance: creditsBalance ?? state.latestRateLimits?.creditsBalance ?? null,
                                primary: primary ?? state.latestRateLimits?.primary ?? null,
                                secondary: secondary ?? state.latestRateLimits?.secondary ?? null,
                            };
                        } else if (!state.latestRateLimits && (planType || creditsBalance !== null)) {
                            state.latestRateLimits = {
                                updatedAtMs: eventTsMs,
                                planType,
                                creditsBalance,
                                primary: null,
                                secondary: null,
                            };
                        }
                    }

                    const info = asRecord(payload.info);
                    if (!info) { return; }
                    const totalUsage = asRecord(info.total_token_usage);
                    const lastUsage = asRecord(info.last_token_usage);
                    if (!lastUsage) { return; }

                    const totalSig = totalUsage
                        ? `${nonNegInt(totalUsage.input_tokens)}:${nonNegInt(totalUsage.cached_input_tokens)}:${nonNegInt(totalUsage.output_tokens)}`
                        : '';
                    // Codex can emit duplicate token_count messages with identical cumulative totals
                    if (totalSig && totalSig === state.lastTotalSignature) {
                        return;
                    }
                    if (totalSig) { state.lastTotalSignature = totalSig; }

                    const totalInputInTurn = nonNegInt(lastUsage.input_tokens);
                    const cachedInput = Math.min(totalInputInTurn, nonNegInt(lastUsage.cached_input_tokens));
                    const freshInput = Math.max(0, totalInputInTurn - cachedInput);
                    const cacheWrite = nonNegInt(lastUsage.cache_write_input_tokens);
                    const outputTokens = nonNegInt(lastUsage.output_tokens);
                    const reasoningTokens = nonNegInt(lastUsage.reasoning_output_tokens);
                    const responseTokens = Math.max(0, outputTokens - reasoningTokens);

                    const ctxWin = nonNegInt(info.model_context_window);
                    if (ctxWin > 0) { state.modelContextWindow = ctxWin; }

                    const catalogEntry = catalog.get(state.currentModel);
                    const modelSlug = state.currentModel || 'codex';
                    const modelDisplay = formatCodexModelDisplay(modelSlug, state.currentEffort, catalogEntry?.displayName);
                    const limitTokens = ctxWin || state.modelContextWindow || catalogEntry?.contextWindow || getContextLimit(modelSlug);
                    // Latest turn prompt + output represents current context occupancy
                    const contextTokensUsed = totalInputInTurn + outputTokens;

                    const stepIndex = state.calls.length;
                    const tools = state.pendingTools.splice(0, state.pendingTools.length);
                    const createdAt = tsStr || new Date(eventTsMs).toISOString();
                    const prevCall = state.calls[state.calls.length - 1];
                    const prevMs = prevCall?.createdAt ? Date.parse(prevCall.createdAt) : NaN;
                    const gapSec = Number.isFinite(prevMs) && eventTsMs > prevMs ? (eventTsMs - prevMs) / 1000 : 0;

                    state.calls.push(createBaseProviderCall({
                        stepIndices: [stepIndex],
                        executionId: `codex-${state.sessionId || path.basename(file.filePath)}-${stepIndex}`,
                        model: modelSlug,
                        modelDisplay,
                        responseModel: modelSlug,
                        inputTokens: freshInput,
                        outputTokens,
                        thinkingTokens: reasoningTokens,
                        responseTokens,
                        cacheReadTokens: cachedInput,
                        cacheCreationTokens: cacheWrite,
                        apiProvider: providerApiLabel('codex'),
                        streamingSeconds: 0,
                        creditType: '',
                        hasError: false,
                        errorMessage: '',
                        contextTokensUsed,
                        completionConfig: null,
                        toolNames: tools,
                        timeSinceLastInvocation: gapSec,
                        createdAt,
                        latestStableMessageIndex: stepIndex,
                        startStepIndex: stepIndex,
                        toolCallsByStep: tools.length > 0 ? { [stepIndex]: tools } : {},
                        contextWindowCapacity: limitTokens,
                        accountEmail: 'codex-local',
                    }));

                    // Estimate proportional breakdown for Context tab visual
                    const systemBaseline = Math.min(totalInputInTurn, state.calls[0]?.inputTokens + state.calls[0]?.cacheReadTokens || 12_000);
                    const remainder = Math.max(0, contextTokensUsed - systemBaseline - reasoningTokens);
                    const charSum = Math.max(1, state.messageChars + state.toolCallChars + state.toolResultChars);
                    const chatTok = Math.round(remainder * (state.messageChars / charSum));
                    const toolCallTok = Math.round(remainder * (state.toolCallChars / charSum));
                    const toolResTok = Math.max(0, remainder - chatTok - toolCallTok);

                    state.latestContext = {
                        usedTokens: contextTokensUsed,
                        limitTokens,
                        inputTokens: freshInput,
                        cachedInputTokens: cachedInput,
                        outputTokens,
                        reasoningTokens,
                        systemTokens: systemBaseline,
                        chatTokens: chatTok,
                        toolCallTokens: toolCallTok,
                        toolResultTokens: toolResTok,
                    };
                }
            },
        );
    }
}
