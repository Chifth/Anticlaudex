// ─── Claude Code Local Telemetry Scanner ─────────────────────────────────────
// Strictly read-only, incremental scanner for `~/.claude/projects/**/*.jsonl`
// plus optional live rate-limit snapshot (`~/.claude/anticlaudex-quota.json`)
// written by `bin/claude-statusline-bridge.mjs`.
//
// Features:
//   - Deduplicates streaming assistant chunks by `requestId` / `message.id`
//   - Preserves exact 5m vs 1h ephemeral cache creation tokens (`ephemeral_5m`, `ephemeral_1h`)
//   - Tracks `isSidechain` subagent sessions cleanly
//   - Computes accurate context occupancy (`input + cache_read + cache_creation + output`)
//     and detailed ContextBreakdownSnapshot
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

export interface ClaudeCodeScanOptions {
    claudeHomeDir?: string;
    quotaBridgeFile?: string;
    workspaceUris?: readonly string[];
    customPricing?: Record<string, ModelPricing>;
    maxFiles?: number;
    maxAgeDays?: number;
    nowMs?: number;
    homedir?: () => string;
    pluginInstalled?: boolean;
    /** Optional explicit compact threshold override in tokens (0 / undefined = auto-detect from Claude settings). */
    compactWindowTokens?: number;
    /** 'compaction' applies Claude Code's configured auto-compact window; 'native' shows the raw model window. */
    contextPctBasis?: 'compaction' | 'native';
    /** Allow disabling OS PID liveness check in deterministic unit tests. */
    checkProcessAlive?: boolean;
    /** Opt-in live 5h/7d snapshot from the Anthropic usage API (see claude-usage-api.ts). */
    liveUsageSnapshot?: {
        fetchedAtMs: number;
        fiveHourRaw: Record<string, unknown> | null;
        weeklyRaw: Record<string, unknown> | null;
    } | null;
}

interface ClaudeCallBuilder {
    requestKey: string;
    stepIndex: number;
    model: string;
    modelDisplay: string;
    createdAt: string;
    createdAtMs: number;
    inputTokens: number;
    outputTokens: number;
    thinkingTokens: number;
    cacheReadTokens: number;
    cacheCreationTokens: number;
    cacheCreation5mTokens: number;
    cacheCreation1hTokens: number;
    toolNames: string[];
    contextTokensUsed: number;
    thinkingDurationMs: number;
    toolInputStreamMs: number;
    firstChunkTsMs: number;
    lastChunkTsMs: number;
    firstChunkDurationMs: number;
    effort: string;
    isError: boolean;
    errorMessage: string;
}

interface ClaudeFileParseState {
    sessionId: string;
    cwd: string;
    title: string;
    isSidechain: boolean;
    currentModel: string;
    currentEffort: string;
    maxTokensConfigured: number;
    has1mBeta: boolean;
    firstTimestampMs: number;
    lastTimestampMs: number;
    turnOpen: boolean;
    lastCompletedAtMs: number;
    detectedAutocompactTokens: number | null;
    detectedAutocompactAtMs: number;
    compactionCount: number;
    callsByKey: Map<string, ClaudeCallBuilder>;
    callOrder: string[];
    systemBaselineTokens: number;
    chatChars: number;
    toolCallChars: number;
    toolResultChars: number;
}

export interface ClaudeQuotaBridgeFile {
    updatedAtMs?: number;
    sessionId?: string;
    model?: { id?: string; display_name?: string };
    contextWindow?: {
        total_input_tokens?: number;
        total_output_tokens?: number;
        context_window_size?: number;
        used_percentage?: number;
        current_usage?: {
            input_tokens?: number;
            output_tokens?: number;
            cache_creation_input_tokens?: number;
            cache_read_input_tokens?: number;
        };
    };
    cost?: {
        total_cost_usd?: number;
        total_duration_ms?: number;
    };
    rateLimits?: {
        five_hour?: { used_percentage?: number; resets_at?: number };
        seven_day?: { used_percentage?: number; resets_at?: number };
    };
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

export function formatClaudeModelDisplay(rawModel: string, effort?: string): string {
    const clean = (rawModel || '').trim();
    if (!clean) { return 'Claude'; }
    const has1m = /\[1m\]/i.test(clean);
    const stripped = clean
        .replace(/\[[^\]]*\]/g, '')
        .replace(/-\d{8}$/, '');
    const m = stripped.match(/^claude[-_](opus|sonnet|haiku)[-_](\d+)(?:[-_.](\d+))?/i);
    let label = stripped;
    if (m) {
        const fam = m[1].charAt(0).toUpperCase() + m[1].slice(1).toLowerCase();
        const ver = m[3] ? `${m[2]}.${m[3]}` : m[2];
        label = `Claude ${fam} ${ver}`;
    } else {
        const legacy = stripped.match(/^claude[-_](\d+)[-_.](\d+)[-_](opus|sonnet|haiku)/i);
        if (legacy) {
            const fam = legacy[3].charAt(0).toUpperCase() + legacy[3].slice(1).toLowerCase();
            label = `Claude ${legacy[1]}.${legacy[2]} ${fam}`;
        }
    }
    if (has1m) { label += ' [1M]'; }
    const cleanEff = (effort || '').trim();
    if (cleanEff) {
        const cap = cleanEff.charAt(0).toUpperCase() + cleanEff.slice(1).toLowerCase();
        label += ` (${cap})`;
    }
    return label;
}

export function resolveClaudeModelContextLimit(rawModel: string, has1mBeta = false): number {
    const clean = (rawModel || '').toLowerCase();
    if (has1mBeta || /\[1m\]/.test(clean)) {
        return 1_000_000;
    }
    if (/claude[-_](?:opus|sonnet)[-_]5[._-]5/.test(clean)) {
        return 1_000_000;
    }
    if (/claude/.test(clean)) {
        return 200_000;
    }
    return getContextLimit(rawModel);
}

function parseClaudeResetTimestamp(raw: unknown): number | null {
    if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
        return raw > 1e12 ? Math.round(raw) : Math.round(raw * 1000);
    }
    if (typeof raw === 'string' && raw.trim()) {
        const parsed = Date.parse(raw);
        if (Number.isFinite(parsed) && parsed > 0) {
            return Math.round(parsed);
        }
    }
    return null;
}

function parseClaudeQuotaWindow(
    raw: unknown,
    windowMinutes: number,
    nowMs: number,
): ProviderQuotaWindow | null {
    const rec = asRecord(raw);
    if (!rec) { return null; }
    const usedPercent = clampPercent(
        rec.used_percentage ?? rec.utilization ?? rec.utilization_precise ?? rec.percent ?? rec.percent_precise,
    );
    const resetAtMs = parseClaudeResetTimestamp(rec.resets_at);
    // Once a quota window passes its reset timestamp, capacity has reset to 100%.
    if (resetAtMs !== null && resetAtMs <= nowMs) {
        return {
            usedPercent: 0,
            remainingPercent: 100,
            resetAtMs: null,
            windowMinutes,
        };
    }
    if (usedPercent === null && resetAtMs === null) { return null; }
    return {
        usedPercent,
        remainingPercent: usedPercent !== null ? Math.max(0, Math.min(100, 100 - usedPercent)) : null,
        resetAtMs,
        windowMinutes,
    };
}

interface ClaudeUsageCacheSnapshot {
    fetchedAtMs: number;
    fiveHourRaw: Record<string, unknown> | null;
    weeklyRaw: Record<string, unknown> | null;
    autoCompactWindows: Record<string, number>;
}

interface ClaudeSettingsCompactHints {
    envCompactWindow: number | null;
    envCompactPct: number | null;
    topAutoCompactWindow: number | null;
    autoCompactWindows: Record<string, number>;
    modelSettingsWindows: Record<string, number>;
}

function normalizeCompactTokenCount(raw: unknown): number | null {
    if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 50_000) {
        return Math.round(raw);
    }
    if (typeof raw === 'string') {
        const trimmed = raw.trim().toLowerCase();
        if (!trimmed || trimmed === 'auto') { return null; }
        const kMatch = trimmed.match(/^(\d+(?:\.\d+)?)\s*k$/);
        if (kMatch) {
            const v = Math.round(parseFloat(kMatch[1]) * 1000);
            return v >= 50_000 ? v : null;
        }
        const mMatch = trimmed.match(/^(\d+(?:\.\d+)?)\s*m$/);
        if (mMatch) {
            const v = Math.round(parseFloat(mMatch[1]) * 1_000_000);
            return v >= 50_000 ? v : null;
        }
        const n = Number(trimmed);
        if (Number.isFinite(n) && n >= 50_000) { return Math.round(n); }
    }
    return null;
}

function normalizeCompactPercent(raw: unknown): number | null {
    const n = typeof raw === 'number' ? raw : (typeof raw === 'string' ? Number(raw.trim()) : NaN);
    if (!Number.isFinite(n) || n <= 0 || n >= 100) { return null; }
    return n;
}

function canonicalCompactModelKey(rawModel: string): string {
    return (rawModel || '')
        .trim()
        .toLowerCase()
        .replace(/\[[^\]]*\]/g, '')
        .replace(/-\d{8}$/, '')
        .replace(/^anthropic\./, '')
        .replace(/-v\d+:\d+$/, '');
}

function lookupCompactWindowForModel(map: Record<string, number>, rawModel: string): number | null {
    const rawLower = (rawModel || '').trim().toLowerCase();
    const canon = canonicalCompactModelKey(rawModel);
    if (rawLower && map[rawLower]) { return map[rawLower]; }
    if (canon && map[canon]) { return map[canon]; }
    for (const [k, val] of Object.entries(map)) {
        if (val > 0 && canonicalCompactModelKey(k) === canon && canon) {
            return val;
        }
    }
    if (map['default'] && map['default'] > 0) { return map['default']; }
    if (map['*'] && map['*'] > 0) { return map['*']; }
    return null;
}

function collectCompactWindowsMap(raw: unknown, out: Record<string, number>): void {
    const directScalar = normalizeCompactTokenCount(raw);
    if (directScalar !== null) {
        out['*'] = directScalar;
        return;
    }
    if (typeof raw === 'string' && raw.trim().startsWith('{')) {
        try {
            const parsedJson = JSON.parse(raw);
            collectCompactWindowsMap(parsedJson, out);
            return;
        } catch {
            return;
        }
    }
    const rec = asRecord(raw);
    if (!rec) { return; }
    if (rec.windows && typeof rec.windows === 'object') {
        collectCompactWindowsMap(rec.windows, out);
    }
    if (rec.byModel && typeof rec.byModel === 'object') {
        collectCompactWindowsMap(rec.byModel, out);
    }
    for (const [key, val] of Object.entries(rec)) {
        if (key === 'windows' || key === 'byModel') { continue; }
        const direct = normalizeCompactTokenCount(val);
        if (direct !== null) {
            out[key.trim().toLowerCase()] = direct;
            continue;
        }
        const nested = asRecord(val);
        const nestedVal = nested
            ? normalizeCompactTokenCount(nested.autoCompactWindow ?? nested.compactWindow ?? nested.contextWindow)
            : null;
        if (nestedVal !== null) {
            out[key.trim().toLowerCase()] = nestedVal;
        }
    }
}

function extractAutoCompactWindowsCache(root: Record<string, unknown>): {
    explicit: Record<string, number>;
    featureDefault: Record<string, number>;
} {
    const explicit: Record<string, number> = {};
    collectCompactWindowsMap(root.autoCompactWindowsCache, explicit);
    collectCompactWindowsMap(root.autoCompactWindows, explicit);

    const featureDefault: Record<string, number> = {};
    const ff = asRecord(root.cachedFeatureFlags);
    const gb = asRecord(root.cachedGrowthBookFeatures);
    const ffBlanket = asRecord(ff?.tengu_glimmering_blanket);
    const gbBlanket = asRecord(gb?.tengu_glimmering_blanket);
    collectCompactWindowsMap(ffBlanket?.windows, featureDefault);
    collectCompactWindowsMap(gbBlanket?.windows, featureDefault);
    return { explicit, featureDefault };
}

function parseAutocompactCommandOrOutput(text: string): { matched: boolean; tokens: number | null } {
    if (!text) { return { matched: false, tokens: null }; }
    // User slash command: <command-name>/autocompact</command-name> ... <command-args>256k</command-args>
    if (text.includes('/autocompact')) {
        const argsMatch = text.match(/<command-args>([^<]+)<\/command-args>/i);
        if (argsMatch) {
            const rawArg = argsMatch[1].trim().toLowerCase();
            if (rawArg === 'off' || rawArg === 'disable' || rawArg === 'auto' || rawArg === 'auto all') {
                return { matched: true, tokens: null };
            }
            const firstToken = rawArg.split(/\s+/)[0] ?? '';
            const parsed = normalizeCompactTokenCount(firstToken);
            if (parsed !== null) {
                return { matched: true, tokens: parsed };
            }
        }
    }
    // Local command stdout: <local-command-stdout>Autocompact is set to 256k...</local-command-stdout>
    if (text.includes('<local-command-stdout>') && /auto-?compact/i.test(text)) {
        const stdoutMatch = text.match(/<local-command-stdout>([\s\S]*?)<\/local-command-stdout>/i);
        const body = stdoutMatch ? stdoutMatch[1] : text;
        if (/\b(?:off|disabled)\b/i.test(body)) {
            return { matched: true, tokens: null };
        }
        const sizeMatch = body.match(/\b(\d+(?:\.\d+)?\s*[km])\b/i) ?? body.match(/\b(\d{5,7})\b/);
        if (sizeMatch) {
            const parsed = normalizeCompactTokenCount(sizeMatch[1]);
            if (parsed !== null) {
                return { matched: true, tokens: parsed };
            }
        }
    }
    return { matched: false, tokens: null };
}

function readClaudeSettingsCompactHints(settingsPath: string): ClaudeSettingsCompactHints | null {
    try {
        if (!fs.existsSync(settingsPath)) { return null; }
        const st = fs.statSync(settingsPath);
        if (st.size <= 0 || st.size > 2 * 1024 * 1024) { return null; }
        const parsed = asRecord(JSON.parse(fs.readFileSync(settingsPath, 'utf8')));
        if (!parsed) { return null; }
        const env = asRecord(parsed.env);
        const envCompactWindow = normalizeCompactTokenCount(
            env?.CLAUDE_CODE_AUTO_COMPACT_WINDOW ?? env?.CLAUDE_CODE_HOST_AUTO_COMPACT_WINDOW,
        );
        const envCompactPct = normalizeCompactPercent(env?.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE);
        const topAutoCompactWindow = normalizeCompactTokenCount(
            parsed.autoCompactWindow ?? parsed.compactWindow ?? parsed.autoCompactThreshold,
        );
        const autoCompactWindows: Record<string, number> = {};
        const modelSettingsWindows: Record<string, number> = {};
        collectCompactWindowsMap(env?.CLAUDE_CODE_ACCOUNT_AUTO_COMPACT_WINDOWS, autoCompactWindows);
        collectCompactWindowsMap(parsed.autoCompactWindows, autoCompactWindows);
        collectCompactWindowsMap(parsed.modelSettings, modelSettingsWindows);
        return {
            envCompactWindow,
            envCompactPct,
            topAutoCompactWindow,
            autoCompactWindows,
            modelSettingsWindows,
        };
    } catch {
        return null;
    }
}

function isPidAliveSafe(pid: number): boolean {
    if (!Number.isInteger(pid) || pid <= 0) { return false; }
    try {
        process.kill(pid, 0);
        return true;
    } catch (err) {
        const code = (err as { code?: string })?.code;
        return code === 'EPERM';
    }
}

interface ClaudeConfigCacheEntry {
    mtimeMs: number;
    size: number;
    snapshot: ClaudeUsageCacheSnapshot | null;
    autoCompactWindows: Record<string, number>;
    featureDefaultCompactWindows: Record<string, number>;
    accountIdentity: { email?: string; name?: string; planType?: string } | null;
}

function extractClaudeAccountIdentity(
    root: Record<string, unknown> | null,
): { email?: string; name?: string; planType?: string } | null {
    const oa = asRecord(root?.oauthAccount);
    if (!oa) { return null; }
    const email = typeof oa.emailAddress === 'string' && oa.emailAddress.trim()
        ? oa.emailAddress.trim()
        : undefined;
    const fullName = typeof oa.fullName === 'string' && oa.fullName.trim() ? oa.fullName.trim() : '';
    const displayName = typeof oa.displayName === 'string' && oa.displayName.trim() ? oa.displayName.trim() : '';
    const name = fullName || displayName || undefined;
    const rawTier = (
        typeof oa.organizationRateLimitTier === 'string' ? oa.organizationRateLimitTier
            : (typeof oa.userRateLimitTier === 'string' ? oa.userRateLimitTier : '')
    ).trim().toLowerCase();
    let planType: string | undefined;
    if (rawTier.includes('max_20x')) { planType = 'Max 20x'; }
    else if (rawTier.includes('max_5x')) { planType = 'Max 5x'; }
    else if (rawTier.includes('max') || rawTier.includes('raven')) { planType = 'Max'; }
    else if (rawTier.includes('pro')) { planType = 'Pro'; }
    else if (rawTier.includes('team')) { planType = 'Team'; }
    else if (rawTier.includes('enterprise')) { planType = 'Enterprise'; }
    if (!email && !name && !planType) { return null; }
    return { ...(email ? { email } : {}), ...(name ? { name } : {}), ...(planType ? { planType } : {}) };
}

function extractClaudeUsageCacheSnapshot(raw: unknown, fallbackMtimeMs: number): ClaudeUsageCacheSnapshot | null {
    const root = asRecord(raw);
    const autoCompactWindows = root ? extractAutoCompactWindowsCache(root).explicit : {};
    const cached = asRecord(root?.cachedUsageUtilization);
    const utilization = asRecord(cached?.utilization);
    if (!utilization) { return null; }

    let fiveHourRaw = asRecord(utilization.five_hour);
    let weeklyRaw = asRecord(utilization.seven_day);
    if (Array.isArray(utilization.limits)) {
        for (const item of utilization.limits) {
            const rec = asRecord(item);
            if (!rec) { continue; }
            const kind = typeof rec.kind === 'string' ? rec.kind.toLowerCase() : '';
            if (!fiveHourRaw && (kind === 'session' || kind === 'five_hour' || kind === '5h')) {
                fiveHourRaw = rec;
            } else if (!weeklyRaw && (kind === 'weekly_all' || kind === 'seven_day' || kind === 'weekly' || kind === '7d')) {
                weeklyRaw = rec;
            }
        }
    }
    if (!fiveHourRaw && !weeklyRaw) { return null; }

    const fetchedAtMs = typeof cached?.fetchedAtMs === 'number' && Number.isFinite(cached.fetchedAtMs) && cached.fetchedAtMs > 0
        ? cached.fetchedAtMs
        : fallbackMtimeMs;
    return { fetchedAtMs, fiveHourRaw, weeklyRaw, autoCompactWindows };
}

export class ClaudeCodeScanner {
    private fileCache = new Map<string, IncrementalFileEntry<ClaudeFileParseState>>();
    private claudeConfigCache = new Map<string, ClaudeConfigCacheEntry>();

    clearCache(): void {
        this.fileCache.clear();
        this.claudeConfigCache.clear();
    }

    private readClaudeConfigUsageCache(
        roots: readonly string[],
        options: Pick<ClaudeCodeScanOptions, 'claudeHomeDir' | 'homedir'>,
    ): {
        quotaCache: ClaudeUsageCacheSnapshot | null;
        autoCompactWindows: Record<string, number>;
        featureDefaultCompactWindows: Record<string, number>;
        accountIdentity: { email?: string; name?: string; planType?: string } | null;
    } {
        const candidates = new Set<string>();
        for (const root of roots) {
            if (path.basename(root).toLowerCase() === '.claude') {
                candidates.add(path.join(path.dirname(root), '.claude.json'));
            }
            candidates.add(path.join(root, '.claude.json'));
        }
        if (!options.claudeHomeDir) {
            const home = (options.homedir ?? os.homedir)();
            if (home) {
                candidates.add(path.join(home, '.claude.json'));
            }
        }

        let newest: ClaudeUsageCacheSnapshot | null = null;
        let resolvedIdentity: { email?: string; name?: string; planType?: string } | null = null;
        const mergedCompactWindows: Record<string, number> = {};
        const mergedFeatureDefaults: Record<string, number> = {};
        for (const candidate of candidates) {
            try {
                if (!fs.existsSync(candidate)) { continue; }
                const st = fs.statSync(candidate);
                if (st.size <= 0 || st.size > 16 * 1024 * 1024) { continue; }
                const cachedEntry = this.claudeConfigCache.get(candidate);
                let snapshot: ClaudeUsageCacheSnapshot | null;
                let compactMap: Record<string, number>;
                let featureMap: Record<string, number>;
                let accountIdentity: { email?: string; name?: string; planType?: string } | null;
                if (cachedEntry && cachedEntry.mtimeMs === st.mtimeMs && cachedEntry.size === st.size) {
                    snapshot = cachedEntry.snapshot;
                    compactMap = cachedEntry.autoCompactWindows;
                    featureMap = cachedEntry.featureDefaultCompactWindows;
                    accountIdentity = cachedEntry.accountIdentity;
                } else {
                    const parsed = JSON.parse(fs.readFileSync(candidate, 'utf8'));
                    const parsedRec = asRecord(parsed);
                    const extracted = parsedRec
                        ? extractAutoCompactWindowsCache(parsedRec)
                        : { explicit: {}, featureDefault: {} };
                    compactMap = extracted.explicit;
                    featureMap = extracted.featureDefault;
                    accountIdentity = extractClaudeAccountIdentity(parsedRec);
                    snapshot = extractClaudeUsageCacheSnapshot(parsed, st.mtimeMs);
                    this.claudeConfigCache.set(candidate, {
                        mtimeMs: st.mtimeMs,
                        size: st.size,
                        snapshot,
                        autoCompactWindows: compactMap,
                        featureDefaultCompactWindows: featureMap,
                        accountIdentity,
                    });
                }
                Object.assign(mergedCompactWindows, compactMap);
                Object.assign(mergedFeatureDefaults, featureMap);
                if (accountIdentity && !resolvedIdentity) {
                    resolvedIdentity = accountIdentity;
                }
                if (snapshot && (!newest || snapshot.fetchedAtMs > newest.fetchedAtMs)) {
                    newest = snapshot;
                }
            } catch {
                // Ignore unreadable or malformed .claude.json
            }
        }
        return {
            quotaCache: newest,
            autoCompactWindows: mergedCompactWindows,
            featureDefaultCompactWindows: mergedFeatureDefaults,
            accountIdentity: resolvedIdentity,
        };
    }

    private resolveCompactLimitForSession(
        modelSlug: string,
        nativeLimitTokens: number,
        cwd: string,
        roots: readonly string[],
        configCompactWindows: Record<string, number>,
        featureDefaultCompactWindows: Record<string, number>,
        sessionAutocompactTokens: number | null,
        options: Pick<ClaudeCodeScanOptions, 'compactWindowTokens' | 'contextPctBasis'>,
    ): number | null {
        if (options.contextPctBasis === 'native') {
            return null;
        }
        const manual = normalizeCompactTokenCount(options.compactWindowTokens);
        if (manual !== null) {
            return manual;
        }
        const envWin = normalizeCompactTokenCount(
            process.env.CLAUDE_CODE_AUTO_COMPACT_WINDOW ?? process.env.CLAUDE_CODE_HOST_AUTO_COMPACT_WINDOW,
        );
        if (envWin !== null) {
            return envWin;
        }

        // Settings precedence: project .claude/settings.local.json -> .claude/settings.json -> user ~/.claude/settings.local.json -> settings.json
        const settingsPaths: string[] = [];
        if (cwd) {
            settingsPaths.push(path.join(cwd, '.claude', 'settings.local.json'));
            settingsPaths.push(path.join(cwd, '.claude', 'settings.json'));
        }
        for (const root of roots) {
            settingsPaths.push(path.join(root, 'settings.local.json'));
            settingsPaths.push(path.join(root, 'settings.json'));
        }

        for (const sp of settingsPaths) {
            const hints = readClaudeSettingsCompactHints(sp);
            if (!hints) { continue; }
            if (hints.envCompactWindow !== null) { return hints.envCompactWindow; }
            const modelWin = lookupCompactWindowForModel(hints.modelSettingsWindows, modelSlug)
                ?? lookupCompactWindowForModel(hints.autoCompactWindows, modelSlug);
            if (modelWin !== null) { return modelWin; }
            if (hints.topAutoCompactWindow !== null) { return hints.topAutoCompactWindow; }
            if (hints.envCompactPct !== null && nativeLimitTokens > 0) {
                return Math.round((nativeLimitTokens * hints.envCompactPct) / 100);
            }
        }

        const cachedWin = lookupCompactWindowForModel(configCompactWindows, modelSlug);
        if (cachedWin !== null) { return cachedWin; }

        if (sessionAutocompactTokens !== null && sessionAutocompactTokens >= 50_000) {
            return sessionAutocompactTokens;
        }

        const envPct = normalizeCompactPercent(process.env.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE);
        if (envPct !== null && nativeLimitTokens > 0) {
            return Math.round((nativeLimitTokens * envPct) / 100);
        }

        const featureDefault = lookupCompactWindowForModel(featureDefaultCompactWindows, modelSlug);
        if (featureDefault !== null && (nativeLimitTokens <= 0 || featureDefault < nativeLimitTokens)) {
            return featureDefault;
        }
        return null;
    }

    private inspectActiveClaudeSessionFiles(
        roots: readonly string[],
        nowMs: number,
        checkProcessAlive: boolean,
        workspaceUris: readonly string[],
        workspaceBySessionId: Readonly<Record<string, string>>,
    ): { isRunning: boolean; runningSessionId: string | null } {
        let isRunning = false;
        let runningSessionId: string | null = null;
        for (const root of roots) {
            const sessDir = path.join(root, 'sessions');
            try {
                if (!fs.existsSync(sessDir)) { continue; }
                for (const entry of fs.readdirSync(sessDir, { withFileTypes: true })) {
                    if (!entry.isFile() || !entry.name.endsWith('.json')) { continue; }
                    const fp = path.join(sessDir, entry.name);
                    try {
                        const st = fs.statSync(fp);
                        if (st.size <= 0 || st.size > 64 * 1024) { continue; }
                        const parsed = asRecord(JSON.parse(fs.readFileSync(fp, 'utf8')));
                        if (!parsed) { continue; }
                        const status = typeof parsed.status === 'string' ? parsed.status.trim().toLowerCase() : '';
                        if (!status || status === 'idle' || status === 'done' || status === 'completed' || status === 'stopped' || status === 'exited' || status === 'paused') {
                            continue;
                        }
                        const updatedAt = typeof parsed.statusUpdatedAt === 'number'
                            ? parsed.statusUpdatedAt
                            : (typeof parsed.updatedAt === 'number' ? parsed.updatedAt : st.mtimeMs);
                        if (nowMs - updatedAt > 10 * 60_000) { continue; }
                        const pid = typeof parsed.pid === 'number' ? parsed.pid : 0;
                        if (checkProcessAlive && pid > 0 && !isPidAliveSafe(pid)) { continue; }
                        const rawSessionId = typeof parsed.sessionId === 'string' && parsed.sessionId ? parsed.sessionId : '';
                        if (workspaceUris.length > 0) {
                            const sessionCwd = typeof parsed.cwd === 'string' && parsed.cwd
                                ? parsed.cwd
                                : (rawSessionId ? (workspaceBySessionId[`claude:${rawSessionId}`] ?? '') : '');
                            if (!doWorkspacePathsMatch(sessionCwd, workspaceUris)) { continue; }
                        }
                        isRunning = true;
                        if (!runningSessionId && rawSessionId) {
                            runningSessionId = `claude:${rawSessionId}`;
                        }
                    } catch {
                        // Ignore malformed session status file
                    }
                }
            } catch {
                // Ignore unreadable sessions directory
            }
        }
        return { isRunning, runningSessionId };
    }

    private readQuotaBridge(roots: readonly string[], overridePath?: string): ClaudeQuotaBridgeFile | null {
        const candidates: string[] = [];
        if (overridePath && overridePath.trim()) {
            candidates.push(overridePath.trim());
        }
        for (const root of roots) {
            candidates.push(path.join(root, 'anticlaudex-quota.json'));
        }
        let newest: ClaudeQuotaBridgeFile | null = null;
        for (const candidate of candidates) {
            try {
                if (!fs.existsSync(candidate)) { continue; }
                const st = fs.statSync(candidate);
                if (st.size <= 0 || st.size > 256 * 1024) { continue; }
                const parsed = JSON.parse(fs.readFileSync(candidate, 'utf8')) as ClaudeQuotaBridgeFile;
                const ts = typeof parsed?.updatedAtMs === 'number' ? parsed.updatedAtMs : st.mtimeMs;
                if (!newest || ts > (newest.updatedAtMs ?? 0)) {
                    newest = { ...parsed, updatedAtMs: ts };
                }
            } catch {
                // Ignore corrupt bridge file
            }
        }
        return newest;
    }

    scan(options: ClaudeCodeScanOptions = {}): ProviderAggregateSnapshot {
        const nowMs = options.nowMs ?? Date.now();
        const roots = resolveProviderBaseDirs('.claude', {
            overrideDir: options.claudeHomeDir,
            homedir: options.homedir,
        });
        const todayKey = localDateKeyFromIso(undefined, nowMs);

        const projectDirs = roots
            .map(r => path.join(r, 'projects'))
            .filter(d => fs.existsSync(d));
        const files = projectDirs.length > 0
            ? collectRecentJsonlFiles(projectDirs, {
                maxFiles: options.maxFiles,
                maxAgeDays: options.maxAgeDays,
                nowMs,
            })
            : [];

        const presentPaths = new Set(files.map(f => f.filePath));
        for (const cachedPath of this.fileCache.keys()) {
            if (!presentPaths.has(cachedPath)) {
                this.fileCache.delete(cachedPath);
            }
        }

        const bridge = this.readQuotaBridge(roots, options.quotaBridgeFile);
        const {
            quotaCache: fileUsageCache,
            autoCompactWindows: configCompactWindows,
            featureDefaultCompactWindows,
            accountIdentity,
        } = this.readClaudeConfigUsageCache(roots, options);
        // The opt-in usage API snapshot and Claude Code's own `.claude.json` cache carry the
        // same payload shape; whichever was fetched last wins.
        const apiSnap = options.liveUsageSnapshot;
        const usageCache: ClaudeUsageCacheSnapshot | null = apiSnap
            && (apiSnap.fiveHourRaw || apiSnap.weeklyRaw)
            && (!fileUsageCache || apiSnap.fetchedAtMs > fileUsageCache.fetchedAtMs)
            ? {
                fetchedAtMs: apiSnap.fetchedAtMs,
                fiveHourRaw: apiSnap.fiveHourRaw,
                weeklyRaw: apiSnap.weeklyRaw,
                autoCompactWindows: fileUsageCache?.autoCompactWindows ?? {},
            }
            : fileUsageCache;
        const conversations: GMConversationData[] = [];
        const workspaceBySessionId: Record<string, string> = {};
        const lastActivityBySessionId: Record<string, number> = {};
        const allSessions: ProviderContextSnapshot[] = [];
        const customPricing = options.customPricing ?? {};
        let maxCompletedAtMs = 0;
        let jsonlRunningSessionId: string | null = null;
        let latestSessionAutocompactTokens: number | null = null;
        let latestSessionAutocompactAtMs = 0;

        // First parse files so we can pick the most recent /autocompact command across sessions
        const parsedFiles: Array<{ file: typeof files[number]; state: ClaudeFileParseState }> = [];
        for (const file of files) {
            const state = this.parseSessionFile(file);
            if (state.detectedAutocompactAtMs > latestSessionAutocompactAtMs) {
                latestSessionAutocompactAtMs = state.detectedAutocompactAtMs;
                latestSessionAutocompactTokens = state.detectedAutocompactTokens;
            }
            parsedFiles.push({ file, state });
        }

        for (const { file, state } of parsedFiles) {
            const workspaceUris = options.workspaceUris ?? [];
            const matchesWorkspaceForRunning = workspaceUris.length === 0 || doWorkspacePathsMatch(state.cwd, workspaceUris);
            if (matchesWorkspaceForRunning && state.lastCompletedAtMs > maxCompletedAtMs) {
                maxCompletedAtMs = state.lastCompletedAtMs;
            }
            const activityTs = state.lastTimestampMs || file.mtimeMs;
            if (state.turnOpen && !state.isSidechain && matchesWorkspaceForRunning && Math.abs(nowMs - activityTs) <= 3 * 60_000) {
                jsonlRunningSessionId = jsonlRunningSessionId || (state.sessionId ? `claude:${state.sessionId}` : path.basename(file.filePath, '.jsonl'));
            }
            if (!state.sessionId) {
                state.sessionId = path.basename(file.filePath, '.jsonl');
            }
            const resolvedTitle = state.title || `Claude (${state.sessionId.slice(0, 8)})`;
            const builders = state.callOrder
                .map(k => state.callsByKey.get(k))
                .filter((b): b is ClaudeCallBuilder => Boolean(b));

            if (builders.length === 0) { continue; }

            const calls: GMCallEntry[] = [];
            let totalInput = 0;
            let totalOutput = 0;
            let totalThinking = 0;
            let totalCacheRead = 0;
            let totalCacheCreation = 0;
            const toolCounts: Record<string, number> = {};

            for (let i = 0; i < builders.length; i++) {
                const b = builders[i];
                const prev = i > 0 ? builders[i - 1] : null;
                const gapSec = prev && b.createdAtMs > prev.createdAtMs
                    ? (b.createdAtMs - prev.createdAtMs) / 1000
                    : 0;
                const creditHint = b.cacheCreation1hTokens > 0 && b.cacheCreation5mTokens === 0
                    ? 'claude-cache-1h'
                    : (b.cacheCreation5mTokens > 0 && !b.cacheCreation1hTokens ? 'claude-cache-5m' : '');
                const responseTokens = Math.max(0, b.outputTokens - b.thinkingTokens);

                totalInput += b.inputTokens;
                totalOutput += b.outputTokens;
                totalThinking += b.thinkingTokens;
                totalCacheRead += b.cacheReadTokens;
                totalCacheCreation += b.cacheCreationTokens;
                for (const t of b.toolNames) {
                    toolCounts[t] = (toolCounts[t] ?? 0) + 1;
                }

                calls.push(createBaseProviderCall({
                    stepIndices: [i],
                    executionId: `claude-${state.sessionId}-${b.requestKey}`,
                    model: b.model,
                    modelDisplay: b.modelDisplay,
                    responseModel: b.model,
                    inputTokens: b.inputTokens,
                    outputTokens: b.outputTokens,
                    thinkingTokens: b.thinkingTokens,
                    responseTokens,
                    cacheReadTokens: b.cacheReadTokens,
                    cacheCreationTokens: b.cacheCreationTokens,
                    ...(b.cacheCreation5mTokens > 0 || b.cacheCreation1hTokens > 0 ? {
                        cacheCreation5mTokens: b.cacheCreation5mTokens,
                        cacheCreation1hTokens: b.cacheCreation1hTokens,
                    } : {}),
                    apiProvider: providerApiLabel('claude-code'),
                    streamingSeconds: (() => {
                        const blockSumMs = b.thinkingDurationMs + b.toolInputStreamMs;
                        const spanMs = b.firstChunkDurationMs > 0
                            && b.lastChunkTsMs > b.firstChunkTsMs
                            && b.lastChunkTsMs - b.firstChunkTsMs <= 10 * 60_000
                            ? (b.lastChunkTsMs - b.firstChunkTsMs) + b.firstChunkDurationMs
                            : 0;
                        const totalMs = Math.max(blockSumMs, spanMs);
                        return totalMs > 0 ? totalMs / 1000 : 0;
                    })(),
                    creditType: creditHint,
                    hasError: b.isError,
                    errorMessage: b.errorMessage,
                    contextTokensUsed: b.contextTokensUsed,
                    completionConfig: state.maxTokensConfigured > 0
                        ? {
                            maxTokens: state.maxTokensConfigured,
                            temperature: 0,
                            firstTemperature: 0,
                            topK: 0,
                            topP: 0,
                            numCompletions: 1,
                            stopPatternCount: 0,
                        }
                        : null,
                    toolNames: b.toolNames,
                    timeSinceLastInvocation: gapSec,
                    createdAt: b.createdAt,
                    latestStableMessageIndex: i,
                    startStepIndex: i,
                    toolCallsByStep: b.toolNames.length > 0 ? { [i]: b.toolNames } : {},
                    contextWindowCapacity: resolveClaudeModelContextLimit(b.model, state.has1mBeta),
                    accountEmail: 'claude-code-local',
                }));
            }

            const latest = builders[builders.length - 1];
            let inferredCompactions = state.compactionCount;
            if (inferredCompactions === 0 && builders.length > 1) {
                for (let bi = 1; bi < builders.length; bi++) {
                    const prevCtx = builders[bi - 1].contextTokensUsed;
                    const curCtx = builders[bi].contextTokensUsed;
                    if (prevCtx > 0 && curCtx > 0 && curCtx < prevCtx * 0.6 && prevCtx - curCtx >= 20_000) {
                        inferredCompactions++;
                    }
                }
            }
            const latestPromptDenom = latest.inputTokens + latest.cacheReadTokens + latest.cacheCreationTokens;
            const latestCacheHitPct = latestPromptDenom > 0
                ? Math.max(0, Math.min(100, (latest.cacheReadTokens / latestPromptDenom) * 100))
                : null;
            const convId = `claude:${state.sessionId}`;
            if (state.cwd) { workspaceBySessionId[convId] = state.cwd; }
            lastActivityBySessionId[convId] = state.lastTimestampMs || file.mtimeMs;
            conversations.push({
                cascadeId: convId,
                title: resolvedTitle,
                totalSteps: calls.length,
                calls,
                hydrated: true,
                coveredSteps: calls.length,
                coverageRate: 1,
                checkpointSummaries: [],
            });

            // Prefer live bridge context window size when matching the active session
            const bridgeMatchesSession = bridge?.sessionId && bridge.sessionId === state.sessionId;
            let nativeLimitTokens = resolveClaudeModelContextLimit(latest.model, state.has1mBeta);
            let usedTokens = latest.contextTokensUsed;
            if (bridgeMatchesSession && bridge?.contextWindow) {
                const bridgeWinSize = nonNegInt(bridge.contextWindow.context_window_size);
                if (bridgeWinSize > 0) { nativeLimitTokens = bridgeWinSize; }
                const cu = bridge.contextWindow.current_usage;
                if (cu) {
                    const cuSum = nonNegInt(cu.input_tokens)
                        + nonNegInt(cu.cache_read_input_tokens)
                        + nonNegInt(cu.cache_creation_input_tokens)
                        + nonNegInt(cu.output_tokens);
                    if (cuSum > 0) { usedTokens = cuSum; }
                }
            }
            const compactLimitTokens = this.resolveCompactLimitForSession(
                latest.model,
                nativeLimitTokens,
                state.cwd,
                roots,
                configCompactWindows,
                featureDefaultCompactWindows,
                latestSessionAutocompactTokens,
                options,
            );
            const limitTokens = compactLimitTokens !== null ? compactLimitTokens : nativeLimitTokens;

            if (usedTokens > 0) {
                const systemTokens = Math.min(usedTokens, state.systemBaselineTokens || 18_000);
                const thinkingTokens = latest.thinkingTokens;
                const remainder = Math.max(0, usedTokens - systemTokens - thinkingTokens);
                const charSum = Math.max(1, state.chatChars + state.toolCallChars + state.toolResultChars);
                const chatTokens = Math.round(remainder * (state.chatChars / charSum));
                const toolCallTokens = Math.round(remainder * (state.toolCallChars / charSum));
                const toolResultTokens = Math.max(0, remainder - chatTokens - toolCallTokens);

                const breakdown = buildProviderContextBreakdown({
                    model: latest.model,
                    modelDisplayName: latest.modelDisplay,
                    usedTokens,
                    limitTokens,
                    systemTokens,
                    chatTokens,
                    toolTokens: toolCallTokens + toolResultTokens,
                    thinkingTokens,
                    sourceLabel: compactLimitTokens !== null
                        ? `Claude Code · Compact ${(compactLimitTokens / 1000).toFixed(0)}k / ${(nativeLimitTokens / 1000).toFixed(0)}k`
                        : 'Claude Code',
                    stepCount: calls.length,
                });

                allSessions.push({
                    provider: 'claude-code',
                    sessionId: convId,
                    title: resolvedTitle,
                    model: latest.model,
                    modelDisplay: latest.modelDisplay,
                    workspacePath: state.cwd,
                    usedTokens,
                    limitTokens,
                    nativeLimitTokens,
                    compactLimitTokens,
                    usagePercent: limitTokens > 0 ? (usedTokens / limitTokens) * 100 : 0,
                    inputTokens: latest.inputTokens,
                    outputTokens: latest.outputTokens,
                    thinkingTokens: latest.thinkingTokens,
                    cacheReadTokens: latest.cacheReadTokens,
                    cacheWriteTokens: latest.cacheCreationTokens,
                    lastUpdatedMs: state.lastTimestampMs || file.mtimeMs,
                    breakdown,
                    isSubagent: state.isSidechain,
                    compactionCount: inferredCompactions,
                    latestTtftSeconds: null,
                    cacheHitPct: latestCacheHitPct,
                    ...(() => {
                        let lastWrite: ClaudeCallBuilder | undefined;
                        for (let bi = builders.length - 1; bi >= 0; bi--) {
                            if (builders[bi].cacheCreation1hTokens > 0 || builders[bi].cacheCreation5mTokens > 0) {
                                lastWrite = builders[bi];
                                break;
                            }
                        }
                        const cacheTtlSeconds = lastWrite && lastWrite.cacheCreation1hTokens > 0 && lastWrite.cacheCreation5mTokens === 0
                            ? 3600
                            : DEFAULT_PROMPT_CACHE_TTL_SECONDS;
                        return {
                            cacheTtlSeconds,
                            coldResumeCostUsd: estimateColdResumeCostUsd(latest.model, usedTokens, cacheTtlSeconds, customPricing),
                        };
                    })(),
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

        const sessionStatus = this.inspectActiveClaudeSessionFiles(
            roots,
            nowMs,
            options.checkProcessAlive !== false,
            workspaceUris,
            workspaceBySessionId,
        );
        const isRunning = sessionStatus.isRunning || jsonlRunningSessionId !== null;
        const runningSessionId = sessionStatus.runningSessionId ?? jsonlRunningSessionId;

        const bridgeFiveHour = parseClaudeQuotaWindow(bridge?.rateLimits?.five_hour, 300, nowMs);
        const bridgeWeekly = parseClaudeQuotaWindow(bridge?.rateLimits?.seven_day, 10080, nowMs);
        const cacheFiveHour = parseClaudeQuotaWindow(usageCache?.fiveHourRaw, 300, nowMs);
        const cacheWeekly = parseClaudeQuotaWindow(usageCache?.weeklyRaw, 10080, nowMs);

        const bridgeTs = bridge?.updatedAtMs ?? 0;
        const cacheTs = usageCache?.fetchedAtMs ?? 0;
        const preferCache = Boolean(usageCache) && cacheTs > bridgeTs;

        const fiveHour = preferCache
            ? (cacheFiveHour ?? bridgeFiveHour)
            : (bridgeFiveHour ?? cacheFiveHour);
        const weekly = preferCache
            ? (cacheWeekly ?? bridgeWeekly)
            : (bridgeWeekly ?? cacheWeekly);

        const usedCache = (cacheFiveHour && fiveHour === cacheFiveHour) || (cacheWeekly && weekly === cacheWeekly);
        const usedBridge = (bridgeFiveHour && fiveHour === bridgeFiveHour) || (bridgeWeekly && weekly === bridgeWeekly);
        const quota: ProviderQuotaSnapshot | null = (fiveHour || weekly)
            ? {
                provider: 'claude-code',
                label: 'Claude Code',
                ...(accountIdentity?.planType ? { planType: accountIdentity.planType } : {}),
                fiveHour,
                weekly,
                source: preferCache && usedCache ? 'live' : (usedBridge ? 'bridge' : 'live'),
                updatedAtMs: (preferCache && usedCache) || !usedBridge
                    ? (usageCache?.fetchedAtMs ?? nowMs)
                    : (bridge?.updatedAtMs ?? nowMs),
            }
            : null;

        const periodUsage = computeProviderPeriodUsage(conversations, nowMs, customPricing, quota?.fiveHour?.resetAtMs);

        return {
            provider: 'claude-code',
            enabled: true,
            available: files.length > 0 || Boolean(bridge) || Boolean(usageCache) || roots.length > 0 || Boolean(options.pluginInstalled),
            activeSession,
            allSessions,
            conversations,
            workspaceBySessionId,
            lastActivityBySessionId,
            quota,
            todayTotals,
            periodUsage,
            sessionCostUsd,
            ...(accountIdentity ? { accountIdentity } : {}),
            isRunning,
            lastCompletedAtMs: maxCompletedAtMs > 0 ? maxCompletedAtMs : null,
            runningSessionId,
            lastScanAtMs: nowMs,
        };
    }

    private parseSessionFile(file: DiscoveredJsonlFile): ClaudeFileParseState {
        return scanJsonlFileIncremental<ClaudeFileParseState>(
            file,
            this.fileCache,
            () => ({
                sessionId: '',
                cwd: '',
                title: '',
                isSidechain: false,
                currentModel: 'claude',
                currentEffort: '',
                maxTokensConfigured: 0,
                has1mBeta: false,
                firstTimestampMs: 0,
                // Prefer record timestamps. A copied or appended file can have a newer mtime.
                lastTimestampMs: 0,
                turnOpen: false,
                lastCompletedAtMs: 0,
                detectedAutocompactTokens: null,
                detectedAutocompactAtMs: 0,
                compactionCount: 0,
                callsByKey: new Map<string, ClaudeCallBuilder>(),
                callOrder: [],
                systemBaselineTokens: 0,
                chatChars: 0,
                toolCallChars: 0,
                toolResultChars: 0,
            }),
            (rec, state) => {
                if (typeof rec.sessionId === 'string' && rec.sessionId) { state.sessionId = rec.sessionId; }
                if (typeof rec.cwd === 'string' && rec.cwd) { state.cwd = rec.cwd; }
                if (rec.isSidechain === true) { state.isSidechain = true; }
                if (typeof rec.effort === 'string' && rec.effort) { state.currentEffort = rec.effort; }

                const tsStr = typeof rec.timestamp === 'string' ? rec.timestamp : '';
                const tsMs = tsStr ? Date.parse(tsStr) : NaN;
                if (Number.isFinite(tsMs)) {
                    if (!state.firstTimestampMs) { state.firstTimestampMs = tsMs; }
                    if (tsMs > state.lastTimestampMs) { state.lastTimestampMs = tsMs; }
                }

                const recType = typeof rec.type === 'string' ? rec.type : '';

                if (recType === 'ai-title' && typeof rec.aiTitle === 'string' && rec.aiTitle.trim()) {
                    state.title = cleanSessionTitle(rec.aiTitle, state.title);
                    return;
                }

                if (recType === 'api-request') {
                    state.turnOpen = true;
                    const params = asRecord(rec.params);
                    if (params) {
                        if (typeof params.model === 'string' && params.model) {
                            state.currentModel = params.model;
                        }
                        if (nonNegInt(params.max_tokens) > 0) {
                            state.maxTokensConfigured = nonNegInt(params.max_tokens);
                        }
                        if (Array.isArray(params.betas) && params.betas.some(b => typeof b === 'string' && /context-1m/i.test(b))) {
                            state.has1mBeta = true;
                        }
                        const outCfg = asRecord(params.output_config);
                        if (outCfg && typeof outCfg.effort === 'string' && outCfg.effort) {
                            state.currentEffort = outCfg.effort;
                        }
                    }
                    return;
                }

                if (recType === 'system') {
                    if (rec.subtype === 'compact_boundary' || rec.subtype === 'microcompact_boundary') {
                        state.compactionCount += 1;
                    }
                    if (rec.subtype === 'local_command' && typeof rec.content === 'string') {
                        const ac = parseAutocompactCommandOrOutput(rec.content);
                        if (ac.matched) {
                            const atMs = Number.isFinite(tsMs) ? tsMs : (state.lastTimestampMs || file.mtimeMs);
                            if (atMs >= state.detectedAutocompactAtMs) {
                                state.detectedAutocompactAtMs = atMs;
                                state.detectedAutocompactTokens = ac.tokens;
                            }
                        }
                    }
                    return;
                }

                if (recType === 'user') {
                    const msg = asRecord(rec.message);
                    const content = msg?.content;
                    if (typeof content === 'string') {
                        const ac = parseAutocompactCommandOrOutput(content);
                        if (ac.matched) {
                            const atMs = Number.isFinite(tsMs) ? tsMs : (state.lastTimestampMs || file.mtimeMs);
                            if (atMs >= state.detectedAutocompactAtMs) {
                                state.detectedAutocompactAtMs = atMs;
                                state.detectedAutocompactTokens = ac.tokens;
                            }
                        }
                        state.chatChars += content.length;
                        if (!state.title && !content.startsWith('<')) {
                            state.title = cleanSessionTitle(content, '');
                        }
                    } else if (Array.isArray(content)) {
                        for (const block of content) {
                            const b = asRecord(block);
                            if (!b) { continue; }
                            if (b.type === 'tool_result') {
                                const resContent = typeof b.content === 'string' ? b.content.length : JSON.stringify(b.content ?? '').length;
                                state.toolResultChars += resContent;
                            } else if (b.type === 'text' && typeof b.text === 'string') {
                                state.chatChars += b.text.length;
                                if (!state.title && !b.text.trim().startsWith('<')) {
                                    state.title = cleanSessionTitle(b.text, '');
                                }
                            }
                        }
                    }
                    return;
                }

                if (recType === 'last-prompt' || recType === 'result') {
                    if (state.turnOpen) {
                        const doneMs = Number.isFinite(tsMs) ? tsMs : (state.lastTimestampMs || file.mtimeMs);
                        if (doneMs > state.lastCompletedAtMs) { state.lastCompletedAtMs = doneMs; }
                    }
                    state.turnOpen = false;
                    return;
                }

                if (recType === 'assistant') {
                    const msg = asRecord(rec.message);
                    if (!msg) { return; }
                    const hasStopReason = Object.prototype.hasOwnProperty.call(msg, 'stop_reason');
                    const stopReason = typeof msg.stop_reason === 'string' ? msg.stop_reason : null;
                    if (stopReason === 'end_turn' || stopReason === 'stop_sequence' || stopReason === 'refusal' || !hasStopReason) {
                        state.turnOpen = false;
                        if (hasStopReason) {
                            const doneMs = Number.isFinite(tsMs) ? tsMs : (state.lastTimestampMs || file.mtimeMs);
                            if (doneMs > state.lastCompletedAtMs) { state.lastCompletedAtMs = doneMs; }
                        }
                    } else if (stopReason === 'tool_use' || (hasStopReason && msg.stop_reason === null)) {
                        state.turnOpen = true;
                    }
                    const usage = asRecord(msg.usage);
                    if (!usage) { return; }

                    const requestId = typeof rec.requestId === 'string' && rec.requestId
                        ? rec.requestId
                        : (typeof msg.id === 'string' && msg.id ? msg.id : `${tsStr}:${state.callOrder.length}`);
                    const modelSlug = typeof msg.model === 'string' && msg.model
                        ? msg.model
                        : (typeof rec.requestedModel === 'string' && rec.requestedModel ? rec.requestedModel : state.currentModel);
                    const effort = typeof rec.perTurnEffort === 'string' && rec.perTurnEffort
                        ? rec.perTurnEffort
                        : (typeof rec.effort === 'string' && rec.effort ? rec.effort : state.currentEffort);

                    const inputTokens = nonNegInt(usage.input_tokens);
                    const cacheReadTokens = nonNegInt(usage.cache_read_input_tokens);
                    const cacheCreationTokens = nonNegInt(usage.cache_creation_input_tokens);
                    const cacheCreationRec = asRecord(usage.cache_creation);
                    const cacheCreation5mTokens = nonNegInt(cacheCreationRec?.ephemeral_5m_input_tokens);
                    const cacheCreation1hTokens = nonNegInt(cacheCreationRec?.ephemeral_1h_input_tokens);
                    const outputTokens = nonNegInt(usage.output_tokens);
                    const outDetails = asRecord(usage.output_tokens_details);
                    const thinkingTokens = nonNegInt(outDetails?.thinking_tokens);
                    const thinkingDurationMs = nonNegInt(rec.thinkingDurationMs);
                    const toolInputStreamMs = nonNegInt(rec.toolInputStreamMs);
                    const chunkDurationMs = thinkingDurationMs + toolInputStreamMs;
                    const validChunkTsMs = Number.isFinite(tsMs) && tsMs > 0 ? tsMs : 0;

                    const contextTokensUsed = inputTokens + cacheReadTokens + cacheCreationTokens + outputTokens;
                    if (state.systemBaselineTokens === 0 && contextTokensUsed > 0) {
                        state.systemBaselineTokens = Math.min(contextTokensUsed, 22_000);
                    }

                    const toolNames: string[] = [];
                    if (Array.isArray(msg.content)) {
                        for (const blk of msg.content) {
                            const b = asRecord(blk);
                            if (!b) { continue; }
                            if (b.type === 'tool_use' && typeof b.name === 'string' && b.name) {
                                toolNames.push(b.name);
                                state.toolCallChars += JSON.stringify(b.input ?? '').length;
                            } else if (b.type === 'text' && typeof b.text === 'string') {
                                state.chatChars += b.text.length;
                            }
                        }
                    }

                    const existing = state.callsByKey.get(requestId);
                    if (existing) {
                        // Streaming chunks for the same requestId: keep max usage & merge tools
                        existing.inputTokens = Math.max(existing.inputTokens, inputTokens);
                        existing.cacheReadTokens = Math.max(existing.cacheReadTokens, cacheReadTokens);
                        existing.cacheCreationTokens = Math.max(existing.cacheCreationTokens, cacheCreationTokens);
                        existing.cacheCreation5mTokens = Math.max(existing.cacheCreation5mTokens, cacheCreation5mTokens);
                        existing.cacheCreation1hTokens = Math.max(existing.cacheCreation1hTokens, cacheCreation1hTokens);
                        existing.outputTokens = Math.max(existing.outputTokens, outputTokens);
                        existing.thinkingTokens = Math.max(existing.thinkingTokens, thinkingTokens);
                        existing.thinkingDurationMs += thinkingDurationMs;
                        existing.toolInputStreamMs += toolInputStreamMs;
                        if (validChunkTsMs > 0) {
                            if (existing.firstChunkTsMs === 0 || validChunkTsMs < existing.firstChunkTsMs) {
                                existing.firstChunkTsMs = validChunkTsMs;
                                if (chunkDurationMs > 0) { existing.firstChunkDurationMs = chunkDurationMs; }
                            }
                            if (validChunkTsMs > existing.lastChunkTsMs) {
                                existing.lastChunkTsMs = validChunkTsMs;
                            }
                        }
                        existing.contextTokensUsed = Math.max(existing.contextTokensUsed, contextTokensUsed);
                        for (const tn of toolNames) {
                            if (!existing.toolNames.includes(tn)) { existing.toolNames.push(tn); }
                        }
                    } else {
                        state.callOrder.push(requestId);
                        state.callsByKey.set(requestId, {
                            requestKey: requestId,
                            stepIndex: state.callOrder.length - 1,
                            model: modelSlug,
                            modelDisplay: formatClaudeModelDisplay(modelSlug, effort),
                            createdAt: tsStr || new Date(state.lastTimestampMs || file.mtimeMs).toISOString(),
                            createdAtMs: Number.isFinite(tsMs) ? tsMs : state.lastTimestampMs || file.mtimeMs,
                            inputTokens,
                            outputTokens,
                            thinkingTokens,
                            cacheReadTokens,
                            cacheCreationTokens,
                            cacheCreation5mTokens,
                            cacheCreation1hTokens,
                            toolNames,
                            contextTokensUsed,
                            thinkingDurationMs,
                            toolInputStreamMs,
                            firstChunkTsMs: validChunkTsMs,
                            lastChunkTsMs: validChunkTsMs,
                            firstChunkDurationMs: chunkDurationMs,
                            effort,
                            isError: rec.isApiErrorMessage === true,
                            errorMessage: typeof rec.error === 'string' ? rec.error : '',
                        });
                    }
                }
            },
        );
    }
}
