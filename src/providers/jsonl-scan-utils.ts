// ─── Shared Read-Only JSONL Scanner Utilities ────────────────────────────────
// Incremental byte-offset JSONL reader, directory walker, WSL home resolver,
// and ContextBreakdownSnapshot builder shared by Claude Code and Codex scanners.
//
// Zero VS Code, DOM, or external npm dependencies.

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { StringDecoder } from 'string_decoder';
import { isWSL, resolveWslWindowsUserProfile } from '../discovery';
import {
    CONTEXT_CATEGORY_META,
    type ContextBreakdownSnapshot,
    type ContextCategoryKey,
    type ContextCategorySegment,
} from '../context-breakdown';
import type { GMCallEntry, GMConversationData } from '../gm/types';
import { findPricingForDate, findPricingWithCustom, hasUnavailableCacheWrites, costFromTokensWithCacheWrite, type ModelPricing } from '../pricing-store';
import type {
    ProviderContextSnapshot,
    ProviderDailyTotals,
    ProviderId,
    ProviderPeriodUsageSummary,
    UsagePeriodMetric,
} from './types';
import { doWorkspacePathsMatch } from './types';

let metricsEnabled = false;
let strictScan = false;
const work = { files: 0, warmHits: 0, bytes: 0, records: 0, walkMs: 0, parseMs: 0 };

export function setJsonlMetrics(enabled: boolean): void {
    metricsEnabled = enabled;
}

export function jsonlMetrics() { return { ...work }; }

/** Worker scans can reject the whole batch; legacy synchronous consumers remain best-effort. */
export function scanWithReadErrors<T>(action: () => T): T {
    const previous = strictScan;
    strictScan = true;
    try { return action(); } finally { strictScan = previous; }
}

function surfaceReadError(error: unknown) {
    if (strictScan && (error as NodeJS.ErrnoException)?.code !== 'ENOENT') throw error;
}

export const DEFAULT_MAX_SCAN_FILES = 120;
export const DEFAULT_MAX_FILE_BYTES = 64 * 1024 * 1024;
/** When a JSONL file exceeds `DEFAULT_MAX_FILE_BYTES` on cold start, read only its trailing slice instead of skipping it. */
export const DEFAULT_LARGE_FILE_TAIL_BYTES = 16 * 1024 * 1024;
export const DEFAULT_MAX_AGE_DAYS = 90;

export interface DiscoveredJsonlFile {
    filePath: string;
    mtimeMs: number;
    size: number;
    identity?: string;
    ctimeMs?: number;
}

export function describeJsonlFile(filePath: string, st: fs.Stats): DiscoveredJsonlFile {
    return {
        filePath, mtimeMs: st.mtimeMs, size: st.size,
        identity: [st.dev, st.ino, st.birthtimeMs].join(':'),
        ctimeMs: st.ctimeMs,
    };
}

export interface IncrementalFileEntry<TState> {
    mtimeMs: number;
    size: number;
    byteOffset: number;
    identity?: string;
    ctimeMs?: number;
    boundary: Buffer;
    trailingPartial: string;
    decoder: StringDecoder;
    dropFirstPartialLine: boolean;
    state: TState;
}

export function resolveProviderBaseDirs(
    subDirName: string,
    options?: { overrideDir?: string; homedir?: () => string },
): string[] {
    const dirs: string[] = [];
    const seen = new Set<string>();
    const add = (candidate: string | null | undefined) => {
        if (!candidate || typeof candidate !== 'string') { return; }
        const resolved = path.resolve(candidate.trim());
        const key = process.platform === 'win32' ? resolved.toLowerCase() : resolved;
        if (seen.has(key)) { return; }
        try {
            if (fs.statSync(resolved).isDirectory()) {
                seen.add(key);
                dirs.push(resolved);
            }
        } catch (error) {
            surfaceReadError(error);
        }
    };

    if (options?.overrideDir && options.overrideDir.trim()) {
        add(options.overrideDir);
        return dirs;
    }

    const home = (options?.homedir ?? os.homedir)();
    add(path.join(home, subDirName));

    if (isWSL()) {
        const winProfile = resolveWslWindowsUserProfile();
        if (winProfile) {
            add(path.join(winProfile, subDirName));
        }
    }

    return dirs;
}

export function collectRecentJsonlFiles(
    roots: readonly string[],
    options?: { maxFiles?: number; maxAgeDays?: number; maxFileBytes?: number; nowMs?: number },
): DiscoveredJsonlFile[] {
    const started = metricsEnabled ? performance.now() : 0;
    const maxFiles = Math.max(1, options?.maxFiles ?? DEFAULT_MAX_SCAN_FILES);
    const maxAgeDays = Math.max(1, options?.maxAgeDays ?? DEFAULT_MAX_AGE_DAYS);
    const strictMaxFileBytes = typeof options?.maxFileBytes === 'number'
        ? Math.max(1024, options.maxFileBytes)
        : null;
    const cutoffMs = (options?.nowMs ?? Date.now()) - maxAgeDays * 86_400_000;
    const found: DiscoveredJsonlFile[] = [];

    const walk = (dir: string, depth: number) => {
        if (depth > 6) { return; }
        let entries: fs.Dirent[];
        try {
            entries = fs.readdirSync(dir, { withFileTypes: true });
        } catch (error) {
            surfaceReadError(error);
            return;
        }
        for (const entry of entries) {
            const fullPath = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                walk(fullPath, depth + 1);
            } else if (entry.isFile() && entry.name.endsWith('.jsonl')) {
                try {
                    const st = fs.statSync(fullPath);
                    if (st.size <= 0 || (strictMaxFileBytes !== null && st.size > strictMaxFileBytes)) { continue; }
                    if (st.mtimeMs < cutoffMs) { continue; }
                    found.push(describeJsonlFile(fullPath, st));
                } catch (error) {
                    surfaceReadError(error);
                }
            }
        }
    };

    for (const root of roots) {
        walk(root, 0);
    }

    found.sort((a, b) => b.mtimeMs - a.mtimeMs);
    if (metricsEnabled) work.walkMs += performance.now() - started;
    return found.slice(0, maxFiles);
}

/**
 * Incrementally read appended JSONL lines from `filePath` without re-reading unchanged prefixes.
 * Resets cleanly if the file shrank or was replaced.
 */
export function scanJsonlFileIncremental<TState>(
    file: DiscoveredJsonlFile,
    cache: Map<string, IncrementalFileEntry<TState>>,
    createInitialState: (file: DiscoveredJsonlFile) => TState,
    onRecord: (record: Record<string, unknown>, state: TState, file: DiscoveredJsonlFile) => void,
    options?: { maxFullReadBytes?: number; tailBytes?: number },
): TState {
    const started = metricsEnabled ? performance.now() : 0;
    if (metricsEnabled) work.files++;
    const previous = cache.get(file.filePath);
    const prev = previous?.identity === file.identity ? previous : undefined;
    if (prev && prev.mtimeMs === file.mtimeMs && prev.ctimeMs === file.ctimeMs && prev.size === file.size) {
        if (metricsEnabled) work.warmHits++;
        return prev.state;
    }

    // A writer can truncate and regrow the same inode between scans. Compare
    // a bounded suffix before applying the delta to the old accumulator.
    let canAppend = false;
    if (prev && file.size > prev.size) {
        let fd: number | undefined;
        try {
            fd = fs.openSync(file.filePath, 'r');
            const check = Buffer.alloc(prev.boundary.length);
            canAppend = fs.readSync(fd, check, 0, check.length, prev.byteOffset - check.length) === check.length
                && check.equals(prev.boundary);
            if (metricsEnabled) work.bytes += check.length;
        } catch (error) {
            if (strictScan) throw error;
            return prev.state;
        } finally { if (fd !== undefined) fs.closeSync(fd); }
    }
    const maxFullReadBytes = Math.max(1024, options?.maxFullReadBytes ?? DEFAULT_MAX_FILE_BYTES);
    const tailBytes = Math.max(1024, Math.min(maxFullReadBytes, options?.tailBytes ?? DEFAULT_LARGE_FILE_TAIL_BYTES));
    let byteOffset = canAppend ? prev!.byteOffset : 0;
    let dropFirstPartialLine = canAppend && prev!.dropFirstPartialLine;
    let boundary = Buffer.alloc(0);
    const decoder = canAppend ? prev!.decoder : new StringDecoder('utf8');
    if (!canAppend && file.size > maxFullReadBytes) {
        byteOffset = Math.max(0, file.size - tailBytes);
        dropFirstPartialLine = byteOffset > 0;
    }
    let trailingPartial = canAppend ? prev!.trailingPartial : '';
    const state = canAppend ? prev!.state : createInitialState(file);

    const bytesToRead = file.size - byteOffset;
    if (bytesToRead > 0) {
        let fd: number | null = null;
        try {
            fd = fs.openSync(file.filePath, 'r');
            const chunkSize = 256 * 1024;
            const buf = Buffer.allocUnsafe(Math.min(chunkSize, bytesToRead));
            const current = describeJsonlFile(file.filePath, fs.fstatSync(fd));
            if (current.size < file.size || (file.identity && current.identity !== file.identity)) {
                throw new Error('Session file changed during scan');
            }
            let pos = byteOffset;
            let text = trailingPartial;

            const processCompleteLines = (flush: boolean) => {
                let start = 0;
                while (true) {
                    const nl = text.indexOf('\n', start);
                    if (nl === -1) { break; }
                    if (dropFirstPartialLine) {
                        dropFirstPartialLine = false;
                        start = nl + 1;
                        continue;
                    }
                    const rawLine = text.slice(start, nl).trim();
                    start = nl + 1;
                    if (!rawLine || !rawLine.startsWith('{')) { continue; }
                    try {
                        const parsed = JSON.parse(rawLine) as unknown;
                        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                            if (metricsEnabled) work.records++;
                            onRecord(parsed as Record<string, unknown>, state, file);
                        }
                    } catch {
                        // Ignore malformed JSONL line
                    }
                }
                text = text.slice(start);
                if (flush && !dropFirstPartialLine && text.trim().startsWith('{')) {
                    const tail = text.trim();
                    try {
                        const parsed = JSON.parse(tail) as unknown;
                        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                            onRecord(parsed as Record<string, unknown>, state, file);
                            text = '';
                        }
                    } catch {
                        // Partial trailing line still being written; keep in trailingPartial
                    }
                }
            };

            while (pos < file.size) {
                const toRead = Math.min(buf.length, file.size - pos);
                const bytesRead = fs.readSync(fd, buf, 0, toRead, pos);
                if (bytesRead <= 0) throw new Error('Session file truncated during scan');
                if (metricsEnabled) work.bytes += bytesRead;
                pos += bytesRead;
                text += decoder.write(buf.subarray(0, bytesRead));
                processCompleteLines(false);
            }
            // Keep the decoder across polls. end() would replace a split
            // multibyte sequence with U+FFFD before its remaining bytes arrive.
            boundary = Buffer.alloc(Math.min(96, pos));
            if (fs.readSync(fd, boundary, 0, boundary.length, pos - boundary.length) !== boundary.length) {
                throw new Error('Session file changed during scan');
            }
            if (metricsEnabled) work.bytes += boundary.length;
            processCompleteLines(true);

            byteOffset = pos;
            trailingPartial = text;
        } catch (error) {
            // A partial read may already have advanced the parser. Retry from a
            // clean state and let the background coordinator keep the last result.
            cache.delete(file.filePath);
            if (strictScan) throw error;
            return createInitialState(file);
        } finally {
            if (fd !== null) {
                try { fs.closeSync(fd); } catch { /* ignore */ }
            }
        }
    }

    if (metricsEnabled) work.parseMs += performance.now() - started;
    cache.set(file.filePath, {
        mtimeMs: file.mtimeMs,
        size: file.size,
        byteOffset,
        trailingPartial,
        identity: file.identity,
        ctimeMs: file.ctimeMs,
        decoder,
        dropFirstPartialLine,
        boundary,
        state,
    });
    return state;
}

export function buildProviderContextBreakdown(
    input: {
        model: string;
        modelDisplayName: string;
        usedTokens: number;
        limitTokens: number;
        systemTokens?: number;
        chatTokens?: number;
        toolTokens?: number;
        thinkingTokens?: number;
        sourceLabel: string;
        stepCount: number;
    },
): ContextBreakdownSnapshot {
    const used = Math.max(0, Math.round(input.usedTokens));
    const nativeLimit = Math.max(1, Math.round(input.limitTokens));
    const rawParts: Array<{ key: ContextCategoryKey; labelEn: string; tokens: number }> = [
        { key: 'system', labelEn: 'System / Cached Prefix', tokens: Math.max(0, Math.round(input.systemTokens ?? 0)) },
        { key: 'user', labelEn: 'Chat Messages', tokens: Math.max(0, Math.round(input.chatTokens ?? 0)) },
        { key: 'tools', labelEn: 'Tools & Results', tokens: Math.max(0, Math.round(input.toolTokens ?? 0)) },
        { key: 'assistant_thinking', labelEn: 'Thinking / Reasoning', tokens: Math.max(0, Math.round(input.thinkingTokens ?? 0)) },
    ];

    const sumParts = rawParts.reduce((s, p) => s + p.tokens, 0);
    const normalized: ContextCategorySegment[] = [];
    if (used > 0 && sumParts > 0) {
        let allocated = 0;
        const nonZero = rawParts.filter(p => p.tokens > 0);
        for (let i = 0; i < nonZero.length; i++) {
            const part = nonZero[i];
            const tokens = i === nonZero.length - 1
                ? Math.max(0, used - allocated)
                : Math.round((part.tokens / sumParts) * used);
            allocated += tokens;
            if (tokens > 0) {
                const meta = CONTEXT_CATEGORY_META[part.key];
                const pct = (tokens / nativeLimit) * 100;
                const sharePct = (tokens / used) * 100;
                normalized.push({
                    key: part.key,
                    labelEn: part.labelEn,
                    colorToken: meta.colorToken,
                    tokens,
                    pct,
                    sharePct,
                    itemCount: 1,
                    topItems: [{
                        title: `${input.sourceLabel}: ${part.labelEn}`,
                        category: part.key,
                        tokens,
                        pct: sharePct,
                        budgetPct: pct,
                    }],
                });
            }
        }
    } else if (used > 0) {
        const meta = CONTEXT_CATEGORY_META.user;
        const pct = (used / nativeLimit) * 100;
        normalized.push({
            key: 'user',
            labelEn: 'Context Prompt',
            colorToken: meta.colorToken,
            tokens: used,
            pct,
            sharePct: 100,
            itemCount: 1,
            topItems: [{
                title: `${input.sourceLabel}: Context Prompt`,
                category: 'user',
                tokens: used,
                pct: 100,
                budgetPct: pct,
            }],
        });
    }

    const freeTokens = Math.max(0, nativeLimit - used);
    const effectivePct = (used / nativeLimit) * 100;
    return {
        model: input.model,
        modelDisplayName: input.modelDisplayName,
        usedTokens: used,
        effectiveBudgetTokens: nativeLimit,
        nativeLimitTokens: nativeLimit,
        hasDualCap: false,
        effectivePct,
        nativePct: effectivePct,
        segments: normalized,
        largestItems: normalized.slice(0, 5).map(seg => ({
            category: seg.key,
            title: `${input.sourceLabel}: ${seg.labelEn}`,
            tokens: seg.tokens,
            pct: seg.sharePct,
            budgetPct: seg.pct,
        })),
        compactionCheckpoints: [],
        attributionSource: 'token_breakdown',
        measurementState: used > 0 ? 'measured' : 'awaiting_generation',
        stepCount: Math.max(0, input.stepCount),
        hasPromptSections: false,
    };
}

export function selectActiveProviderSession(
    sessions: readonly ProviderContextSnapshot[],
    workspaceUris: readonly string[],
): ProviderContextSnapshot | null {
    if (sessions.length === 0) { return null; }
    const primarySessions = sessions.filter(s => !s.isSubagent);
    const pool = primarySessions.length > 0 ? primarySessions : sessions;
    if (workspaceUris.length > 0) {
        const wsMatches = pool
            .filter(s => doWorkspacePathsMatch(s.workspacePath, workspaceUris))
            .sort((a, b) => b.lastUpdatedMs - a.lastUpdatedMs);
        return wsMatches[0] ?? null;
    }
    const sorted = [...pool].sort((a, b) => b.lastUpdatedMs - a.lastUpdatedMs);
    return sorted[0] ?? null;
}

export function computeProviderTodayTotals(
    conversations: readonly GMConversationData[],
    dateKey: string,
    customPricing: Record<string, ModelPricing>,
): ProviderDailyTotals {
    let calls = 0;
    let inputTokens = 0;
    let outputTokens = 0;
    let thinkingTokens = 0;
    let cacheReadTokens = 0;
    let cacheCreationTokens = 0;
    let estimatedCostUsd = 0;
    let hasUnpricedCalls = false;

    for (const conv of conversations) {
        for (const call of conv.calls) {
            const callDate = localDateKeyFromIso(call.createdAt);
            if (callDate !== dateKey) { continue; }
            calls++;
            inputTokens += call.inputTokens || 0;
            outputTokens += call.outputTokens || 0;
            thinkingTokens += call.thinkingTokens || 0;
            cacheReadTokens += call.cacheReadTokens || 0;
            cacheCreationTokens += call.cacheCreationTokens || 0;

            const pricing = findPricingForDate(call.responseModel || call.model || call.modelDisplay, customPricing, call.createdAt || '');
            if (pricing) {
                hasUnpricedCalls ||= hasUnavailableCacheWrites(call, pricing);
                estimatedCostUsd += costFromTokensWithCacheWrite(call, pricing);
            } else {
                hasUnpricedCalls = true;
            }
        }
    }

    return {
        dateKey,
        calls,
        inputTokens,
        outputTokens,
        thinkingTokens,
        cacheReadTokens,
        cacheCreationTokens,
        estimatedCostUsd,
        hasUnpricedCalls,
    };
}

/**
 * Aggregate token counts (input + output + thinking + cache read + cache write) and USD cost
 * across today, 7d, 30d, total (all scanned conversations), and the active 5h window.
 */
export function computeProviderPeriodUsage(
    conversations: readonly GMConversationData[],
    nowMs: number,
    customPricing: Record<string, ModelPricing>,
    fiveHourResetAtMs?: number | null,
): ProviderPeriodUsageSummary {
    const todayKey = localDateKeyFromIso(undefined, nowMs);
    const weekCutoffMs = nowMs - 7 * 86_400_000;
    const monthCutoffMs = nowMs - 30 * 86_400_000;
    const active5hStartMs = (typeof fiveHourResetAtMs === 'number' && Number.isFinite(fiveHourResetAtMs) && fiveHourResetAtMs > nowMs)
        ? fiveHourResetAtMs - 5 * 3_600_000
        : nowMs - 5 * 3_600_000;

    const today: UsagePeriodMetric = { tokens: 0, costUsd: 0 };
    const week: UsagePeriodMetric = { tokens: 0, costUsd: 0 };
    const month: UsagePeriodMetric = { tokens: 0, costUsd: 0 };
    const total: UsagePeriodMetric = { tokens: 0, costUsd: 0 };
    const active5h: UsagePeriodMetric = { tokens: 0, costUsd: 0 };

    for (const conv of conversations) {
        for (const call of conv.calls) {
            const callTokens = (call.inputTokens || 0)
                + (call.outputTokens || 0)
                + (call.thinkingTokens || 0)
                + (call.cacheReadTokens || 0)
                + (call.cacheCreationTokens || 0);
            let callCost = 0;
            const pricing = findPricingForDate(call.responseModel || call.model || call.modelDisplay, customPricing, call.createdAt || '');
            if (pricing) {
                callCost = costFromTokensWithCacheWrite(call, pricing);
            }

            total.tokens += callTokens;
            total.costUsd += callCost;

            const callDate = localDateKeyFromIso(call.createdAt);
            if (callDate === todayKey) {
                today.tokens += callTokens;
                today.costUsd += callCost;
            }
            const callMs = call.createdAt ? Date.parse(call.createdAt) : NaN;
            if (Number.isFinite(callMs)) {
                if (callMs >= weekCutoffMs) {
                    week.tokens += callTokens;
                    week.costUsd += callCost;
                }
                if (callMs >= monthCutoffMs) {
                    month.tokens += callTokens;
                    month.costUsd += callCost;
                }
                if (callMs >= active5hStartMs) {
                    active5h.tokens += callTokens;
                    active5h.costUsd += callCost;
                }
            }
        }
    }

    return { today, week, month, total, active5h };
}

export function estimateColdResumeCostUsd(
    model: string | undefined,
    usedTokens: number,
    cacheTtlSeconds: number,
    customPricing: Record<string, ModelPricing>,
): number | null {
    if (!model || !Number.isFinite(usedTokens) || usedTokens <= 0) { return null; }
    const pricing = findPricingWithCustom(model, customPricing);
    if (!pricing) { return null; }
    const writeCost = costFromTokensWithCacheWrite({
        inputTokens: 0,
        outputTokens: 0,
        thinkingTokens: 0,
        cacheReadTokens: 0,
        cacheCreationTokens: usedTokens,
        ...(cacheTtlSeconds >= 3600
            ? { cacheCreation1hTokens: usedTokens }
            : { cacheCreation5mTokens: usedTokens }),
    }, pricing);
    if (Number.isFinite(writeCost) && writeCost > 0) { return writeCost; }
    const inputCost = costFromTokensWithCacheWrite({
        inputTokens: usedTokens,
        outputTokens: 0,
        thinkingTokens: 0,
        cacheReadTokens: 0,
        cacheCreationTokens: 0,
    }, pricing);
    return Number.isFinite(inputCost) && inputCost > 0 ? inputCost : null;
}

export function computeConversationCostUsd(
    conv: GMConversationData | undefined,
    customPricing: Record<string, ModelPricing>,
): number | null {
    if (!conv || conv.calls.length === 0) { return null; }
    let total = 0;
    let pricedCount = 0;
    for (const call of conv.calls) {
        const pricing = findPricingForDate(call.responseModel || call.model || call.modelDisplay, customPricing, call.createdAt || '');
        if (!pricing) { continue; }
        pricedCount++;
        total += costFromTokensWithCacheWrite(call, pricing);
    }
    return pricedCount > 0 ? total : null;
}

export function localDateKeyFromIso(iso: string | undefined, fallbackMs?: number): string {
    const ms = iso ? Date.parse(iso) : (fallbackMs ?? NaN);
    if (!Number.isFinite(ms)) { return ''; }
    const d = new Date(ms);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

export function providerApiLabel(provider: ProviderId): string {
    switch (provider) {
        case 'claude-code': return 'API_PROVIDER_CLAUDE_CODE';
        case 'codex': return 'API_PROVIDER_OPENAI_CODEX';
        default: return 'API_PROVIDER_ANTIGRAVITY';
    }
}

export function cleanSessionTitle(raw: string | undefined, fallback: string): string {
    const clean = (raw || '').replace(/\s+/g, ' ').trim();
    if (!clean) { return fallback; }
    return clean.length > 90 ? `${clean.slice(0, 87)}...` : clean;
}

export function createBaseProviderCall(
    fields: Pick<
        GMCallEntry,
        | 'stepIndices'
        | 'executionId'
        | 'model'
        | 'modelDisplay'
        | 'responseModel'
        | 'inputTokens'
        | 'outputTokens'
        | 'thinkingTokens'
        | 'responseTokens'
        | 'cacheReadTokens'
        | 'cacheCreationTokens'
        | 'cacheCreation5mTokens'
        | 'cacheCreation1hTokens'
        | 'apiProvider'
        | 'streamingSeconds'
        | 'creditType'
        | 'hasError'
        | 'errorMessage'
        | 'contextTokensUsed'
        | 'completionConfig'
        | 'toolNames'
        | 'timeSinceLastInvocation'
        | 'createdAt'
        | 'latestStableMessageIndex'
        | 'startStepIndex'
        | 'toolCallsByStep'
        | 'contextWindowCapacity'
        | 'accountEmail'
    >,
): GMCallEntry {
    return {
        ...fields,
        modelAccuracy: 'exact',
        modelSource: 'chatModel',
        ttftSeconds: 0,
        credits: 0,
        systemPromptSnippet: '',
        toolCount: fields.toolNames.length,
        promptSectionTitles: [],
        promptSnippet: '',
        promptSource: 'none',
        messagePromptCount: 0,
        messageMetadataKeys: [],
        responseHeaderKeys: [],
        userMessageAnchors: [],
        aiSnippetsByStep: {},
        retries: 0,
        stopReason: '',
        retryTokensIn: 0,
        retryTokensOut: 0,
        retryCredits: 0,
        retryErrors: [],
        tokenBreakdownGroups: [],
        checkpointIndex: 0,
        checkpointSummaries: [],
        systemContextItems: [],
        cacheReadTokensNullable: fields.cacheReadTokens,
        cacheCreationTokensNullable: fields.cacheCreationTokens,
        cacheTelemetryAvailable: true,
    };
}
