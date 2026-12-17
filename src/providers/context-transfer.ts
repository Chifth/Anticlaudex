// ─── Cross-AI Context Transfer & Compaction Brief Builder ────────────────────
// Pure read-only extraction of recent prompts, latest assistant conclusions,
// and touched files from Antigravity steps, Claude Code JSONL, and Codex JSONL
// to seamlessly hand off an active chat from one AI to another.
//
// Zero VS Code, network, or write dependencies — 100% unit-testable.

import * as fs from 'fs';
import * as path from 'path';
import type { ContextBreakdownSnapshot } from '../context-breakdown';
import type { ContextUsage } from '../tracker';
import type { ProviderContextSnapshot, ProviderId } from './types';

export type TransferProviderId = ProviderId;

export interface ExtractedChatTurn {
    role: 'user' | 'assistant';
    text: string;
}

export interface TransferSourceContext {
    sourceProvider: TransferProviderId;
    sourceLabel: string;
    title: string;
    modelDisplay: string;
    workspacePath: string;
    branchName?: string;
    transcriptPath?: string;
    usedTokens: number | null;
    limitTokens: number | null;
    checkpointSummary?: string;
    recentUserPrompts: string[];
    latestAssistantSummaries: string[];
    touchedFiles: string[];
    openEditorFiles?: string[];
}

export interface BuildTransferPromptOptions {
    source: TransferSourceContext;
    targetProvider: TransferProviderId;
    maxTotalChars?: number;
}

const TAIL_READ_MAX_BYTES = 1536 * 1024;

const PROVIDER_LABELS: Record<TransferProviderId, string> = {
    antigravity: 'Antigravity (Gemini / Claude)',
    codex: 'Codex (ChatGPT)',
    'claude-code': 'Claude Code',
};

export function providerDisplayName(id: TransferProviderId): string {
    return PROVIDER_LABELS[id];
}

/**
 * Scrub obvious API keys, bearer tokens, and JWTs before copying a transfer brief
 * into the clipboard or handing it off to another AI assistant.
 */
export function redactSecretsFromText(text: string): string {
    if (!text) { return ''; }
    return text
        .replace(/\b(sk-[a-zA-Z0-9_-]{16,}|ovsxat_[a-zA-Z0-9_-]{16,}|ghp_[a-zA-Z0-9]{20,}|gho_[a-zA-Z0-9]{20,}|AIza[0-9A-Za-z_-]{25,})\b/g, '[REDACTED]')
        .replace(/\bBearer\s+[A-Za-z0-9._-]{20,}\b/gi, 'Bearer [REDACTED]')
        .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, '[REDACTED_JWT]');
}

function cleanExcerpt(raw: string, maxChars: number): string {
    const normalized = redactSecretsFromText(raw)
        .replace(/\r\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    if (normalized.length <= maxChars) { return normalized; }
    return `${normalized.slice(0, Math.max(0, maxChars - 1)).trimEnd()}…`;
}

function asRec(v: unknown): Record<string, unknown> | null {
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function normalizeFilePathHint(raw: string, workspacePath?: string): string | null {
    const trimmed = raw.trim().replace(/^["'`]|["'`]$/g, '');
    if (!trimmed || trimmed.length > 260 || /[\r\n]/.test(trimmed)) { return null; }
    if (!/[\\/.]/.test(trimmed)) { return null; }
    if (workspacePath) {
        const normWs = workspacePath.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
        const normRaw = trimmed.replace(/\\/g, '/');
        if (normRaw.toLowerCase().startsWith(normWs + '/')) {
            return normRaw.slice(normWs.length + 1);
        }
    }
    return trimmed.replace(/\\/g, '/');
}

function readTailLines(filePath: string, maxBytes = TAIL_READ_MAX_BYTES): string[] {
    try {
        if (!filePath || !fs.existsSync(filePath)) { return []; }
        const st = fs.statSync(filePath);
        if (!st.isFile() || st.size <= 0) { return []; }
        const readSize = Math.min(st.size, maxBytes);
        const startOffset = st.size - readSize;
        const fd = fs.openSync(filePath, 'r');
        try {
            const buf = Buffer.alloc(readSize);
            const bytesRead = fs.readSync(fd, buf, 0, readSize, startOffset);
            const text = buf.subarray(0, bytesRead).toString('utf8');
            const lines = text.split('\n');
            if (startOffset > 0 && lines.length > 1) {
                // Drop potentially partial first line when reading from mid-file
                lines.shift();
            }
            return lines.filter(l => l.trim().length > 0);
        } finally {
            fs.closeSync(fd);
        }
    } catch {
        return [];
    }
}

function unwrapAntigravityUserRequest(raw: string): string {
    const reqMatch = raw.match(/<USER_REQUEST>\s*([\s\S]*?)\s*<\/USER_REQUEST>/i);
    if (reqMatch && reqMatch[1]) {
        return reqMatch[1].trim();
    }
    return raw
        .replace(/<ADDITIONAL_METADATA>[\s\S]*?<\/ADDITIONAL_METADATA>/gi, '')
        .replace(/<CONTEXT_SUMMARY>[\s\S]*?<\/CONTEXT_SUMMARY>/gi, '')
        .trim();
}

function cleanCheckpointSummary(raw: string, maxChars = 2200): string {
    let text = raw
        .replace(/^#\s*Resuming from a compaction[\s\S]*?(?=\n#\s|\n<summary>|$)/i, '')
        .replace(/<\/?summary>/gi, '')
        .trim();
    const prevIdx = text.search(/^#\s*Previous Session Summary/im);
    if (prevIdx >= 0) {
        text = text.slice(prevIdx).trim();
    }
    return cleanExcerpt(text, maxChars);
}

function unquoteArgString(raw: unknown): string | null {
    if (typeof raw !== 'string') { return null; }
    const trimmed = raw.trim();
    if (!trimmed) { return null; }
    if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
        try {
            const parsed = JSON.parse(trimmed);
            if (typeof parsed === 'string') { return parsed; }
        } catch {
            // fall through to strip quotes
        }
    }
    return trimmed;
}

/**
 * Locate Antigravity's local read-only conversation transcript (`transcript.jsonl`)
 * under `~/.gemini/antigravity/brain/<cascadeId>/.system_generated/logs/`.
 */
export function findAntigravityTranscriptPath(
    antigravityRoots: readonly string[],
    cascadeId?: string | null,
): string | null {
    const bareId = (cascadeId ?? '').trim();
    for (const root of antigravityRoots) {
        const brainDir = path.join(root, 'brain');
        if (bareId) {
            for (const name of ['transcript.jsonl', 'transcript_full.jsonl']) {
                const direct = path.join(brainDir, bareId, '.system_generated', 'logs', name);
                try {
                    if (fs.existsSync(direct) && fs.statSync(direct).isFile()) {
                        return direct;
                    }
                } catch {
                    // ignore
                }
            }
        }
    }
    // Fallback: pick most recently updated transcript.jsonl if cascadeId was unavailable
    let newestPath: string | null = null;
    let newestMtime = 0;
    for (const root of antigravityRoots) {
        const brainDir = path.join(root, 'brain');
        try {
            if (!fs.existsSync(brainDir)) { continue; }
            for (const entry of fs.readdirSync(brainDir, { withFileTypes: true })) {
                if (!entry.isDirectory()) { continue; }
                const candidate = path.join(brainDir, entry.name, '.system_generated', 'logs', 'transcript.jsonl');
                try {
                    const st = fs.statSync(candidate);
                    if (st.isFile() && st.mtimeMs > newestMtime) {
                        newestMtime = st.mtimeMs;
                        newestPath = candidate;
                    }
                } catch {
                    // ignore missing
                }
            }
        } catch {
            // ignore unreadable dir
        }
    }
    return newestPath;
}

/**
 * Extract recent prompts, compaction summary, latest assistant responses, and touched files
 * from an active Antigravity conversation (preferring local read-only `transcript.jsonl`,
 * falling back to in-memory `_fetchedSteps` & breakdown).
 */
export function extractAntigravityTransferContext(opts: {
    usage: ContextUsage | null;
    breakdown?: ContextBreakdownSnapshot | null;
    workspacePath?: string;
    openEditorFiles?: readonly string[];
    transcriptPath?: string | null;
    antigravityRoots?: readonly string[];
}): TransferSourceContext {
    const {
        usage,
        breakdown,
        workspacePath = '',
        openEditorFiles = [],
        antigravityRoots = [],
    } = opts;
    const resolvedTranscript = opts.transcriptPath
        ?? (antigravityRoots.length > 0 ? findAntigravityTranscriptPath(antigravityRoots, usage?.cascadeId) : null);

    const userPrompts: string[] = [];
    const assistantReplies: string[] = [];
    const editedFiles = new Set<string>();
    const readFiles = new Set<string>();
    let checkpointSummary: string | undefined;

    // 1) Primary source: local read-only Antigravity transcript.jsonl
    if (resolvedTranscript) {
        for (const line of readTailLines(resolvedTranscript)) {
            let rec: Record<string, unknown> | null = null;
            try { rec = asRec(JSON.parse(line)); } catch { continue; }
            if (!rec) { continue; }
            const recType = typeof rec.type === 'string' ? rec.type : '';
            const recSource = typeof rec.source === 'string' ? rec.source : '';
            const content = typeof rec.content === 'string' ? rec.content : '';

            if (recType === 'CHECKPOINT' && content.trim()) {
                const cleaned = cleanCheckpointSummary(content, 2200);
                if (cleaned) { checkpointSummary = cleaned; }
            } else if (recType === 'USER_INPUT' && recSource !== 'SYSTEM' && content.trim()) {
                const unwrapped = unwrapAntigravityUserRequest(content);
                const cleaned = cleanExcerpt(unwrapped, 450);
                if (cleaned && !cleaned.startsWith('<SYSTEM_MESSAGE>') && !/^\/compact\b/i.test(cleaned)) {
                    userPrompts.push(cleaned);
                }
            } else if (recType === 'PLANNER_RESPONSE') {
                const cleaned = cleanExcerpt(content, 900);
                if (cleaned && cleaned.length >= 20) {
                    assistantReplies.push(cleaned);
                }
                const toolCalls = Array.isArray(rec.tool_calls) ? rec.tool_calls : [];
                for (const tc of toolCalls) {
                    const tcRec = asRec(tc);
                    const tcName = typeof tcRec?.name === 'string' ? tcRec.name : '';
                    const isEdit = /edit|write|replace/i.test(tcName);
                    const argsObj = asRec(tcRec?.args);
                    if (argsObj) {
                        for (const k of ['Path', 'TargetFile', 'AbsolutePath', 'file_path', 'path']) {
                            const val = unquoteArgString(argsObj[k]);
                            if (!val) { continue; }
                            const fp = normalizeFilePathHint(val, workspacePath);
                            if (fp && !fp.includes('.system_generated')) {
                                if (isEdit) { editedFiles.add(fp); } else { readFiles.add(fp); }
                            }
                        }
                    }
                }
            }
        }
    }

    // 2) Fallback: in-memory `_fetchedSteps` when transcript.jsonl is absent or empty
    if (userPrompts.length === 0 && assistantReplies.length === 0) {
        const steps = Array.isArray(usage?._fetchedSteps) ? usage!._fetchedSteps : [];
        const scanStart = Math.max(0, steps.length - 160);
        for (let i = scanStart; i < steps.length; i++) {
            const step = asRec(steps[i]);
            if (!step) { continue; }
            const stepType = typeof step.type === 'string' ? step.type : '';

            // User input step
            const userInput = asRec(step.userInput);
            if (userInput || stepType.includes('USER_INPUT')) {
                const textCandidate = typeof userInput?.userResponse === 'string'
                    ? userInput.userResponse
                    : (Array.isArray(userInput?.items)
                        ? userInput.items
                            .map(it => {
                                const r = asRec(it);
                                return typeof r?.text === 'string' ? r.text : '';
                            })
                            .filter(Boolean)
                            .join('\n')
                        : '');
                const cleaned = cleanExcerpt(unwrapAntigravityUserRequest(textCandidate), 450);
                if (cleaned && !cleaned.startsWith('<SYSTEM_MESSAGE>') && !/^\/compact\b/i.test(cleaned)) {
                    userPrompts.push(cleaned);
                }
            }

            // Planner / assistant response step
            const planner = asRec(step.plannerResponse);
            if (planner) {
                const resp = typeof planner.modifiedResponse === 'string' && planner.modifiedResponse.trim()
                    ? planner.modifiedResponse
                    : (typeof planner.response === 'string' ? planner.response : '');
                const cleaned = cleanExcerpt(resp, 900);
                if (cleaned) {
                    assistantReplies.push(cleaned);
                }
                const toolCalls = Array.isArray(planner.toolCalls) ? planner.toolCalls : [];
                for (const tc of toolCalls) {
                    const tcRec = asRec(tc);
                    const argsRaw = typeof tcRec?.argumentsJson === 'string' ? tcRec.argumentsJson : '';
                    if (argsRaw) {
                        try {
                            const parsed = asRec(JSON.parse(argsRaw));
                            for (const k of ['Path', 'TargetFile', 'AbsolutePath', 'file_path', 'path']) {
                                if (typeof parsed?.[k] === 'string') {
                                    const fp = normalizeFilePathHint(parsed[k] as string, workspacePath);
                                    if (fp) { editedFiles.add(fp); }
                                }
                            }
                        } catch {
                            // ignore non-JSON tool args
                        }
                    }
                }
            }

            // Direct file edit / view step metadata
            for (const subKey of ['codeAction', 'viewFile', 'writeToFile', 'replaceFileContent']) {
                const sub = asRec(step[subKey]);
                if (!sub) { continue; }
                for (const k of ['targetFile', 'filePath', 'absolutePath', 'path']) {
                    if (typeof sub[k] === 'string') {
                        const fp = normalizeFilePathHint(sub[k] as string, workspacePath);
                        if (fp) { editedFiles.add(fp); }
                    }
                }
            }
        }
    }

    if (breakdown?.largestItems) {
        for (const item of breakdown.largestItems) {
            if (item.title) {
                const fp = normalizeFilePathHint(item.title, workspacePath);
                if (fp && /\.[a-z0-9]{1,6}$/i.test(fp)) {
                    readFiles.add(fp);
                }
            }
        }
    }

    const touchedFiles = [...new Set([...editedFiles, ...readFiles])].slice(-14);

    return {
        sourceProvider: 'antigravity',
        sourceLabel: providerDisplayName('antigravity'),
        title: usage?.title || 'Antigravity Session',
        modelDisplay: usage?.modelDisplayName || usage?.model || 'Antigravity',
        workspacePath,
        branchName: usage?.branchName || undefined,
        transcriptPath: resolvedTranscript ?? undefined,
        usedTokens: usage && usage.contextUsed > 0 ? usage.contextUsed : null,
        limitTokens: usage && usage.contextLimit > 0 ? usage.contextLimit : null,
        checkpointSummary,
        recentUserPrompts: userPrompts.slice(-5),
        latestAssistantSummaries: assistantReplies.slice(-2),
        touchedFiles,
        openEditorFiles: openEditorFiles.slice(0, 8),
    };
}

/**
 * Locate the JSONL transcript file for a given Claude Code sessionId inside `~/.claude/projects`.
 */
export function findClaudeSessionJsonlPath(claudeRoots: readonly string[], rawSessionId: string): string | null {
    const bareId = rawSessionId.replace(/^claude:/, '').trim();
    if (!bareId) { return null; }
    for (const root of claudeRoots) {
        const projRoot = path.join(root, 'projects');
        try {
            if (!fs.existsSync(projRoot)) { continue; }
            for (const dir of fs.readdirSync(projRoot, { withFileTypes: true })) {
                if (!dir.isDirectory()) { continue; }
                const candidate = path.join(projRoot, dir.name, `${bareId}.jsonl`);
                if (fs.existsSync(candidate)) { return candidate; }
            }
        } catch {
            // ignore unreadable dir
        }
    }
    return null;
}

/**
 * Extract recent user prompts, latest assistant response, and touched files from a Claude Code JSONL file.
 */
export function extractClaudeTransferContext(opts: {
    session: ProviderContextSnapshot | null;
    jsonlPath?: string | null;
    openEditorFiles?: readonly string[];
}): TransferSourceContext {
    const { session, jsonlPath, openEditorFiles = [] } = opts;
    const workspacePath = session?.workspacePath || '';
    const userPrompts: string[] = [];
    const assistantReplies: string[] = [];
    const touchedSet = new Set<string>();

    if (jsonlPath) {
        for (const line of readTailLines(jsonlPath)) {
            let rec: Record<string, unknown> | null = null;
            try { rec = asRec(JSON.parse(line)); } catch { continue; }
            if (!rec) { continue; }
            const recType = typeof rec.type === 'string' ? rec.type : '';
            const msg = asRec(rec.message);
            if (!msg) { continue; }

            if (recType === 'user') {
                const content = msg.content;
                let text = '';
                if (typeof content === 'string') {
                    text = content;
                } else if (Array.isArray(content)) {
                    text = content
                        .map(b => {
                            const br = asRec(b);
                            return br?.type === 'text' && typeof br.text === 'string' ? br.text : '';
                        })
                        .filter(Boolean)
                        .join('\n');
                }
                const trimmed = text.trim();
                if (trimmed && !trimmed.startsWith('<command-name>') && !trimmed.startsWith('<local-command-')) {
                    userPrompts.push(cleanExcerpt(trimmed, 450));
                }
            } else if (recType === 'assistant' && Array.isArray(msg.content)) {
                const texts: string[] = [];
                for (const block of msg.content) {
                    const br = asRec(block);
                    if (!br) { continue; }
                    if (br.type === 'text' && typeof br.text === 'string' && br.text.trim()) {
                        texts.push(br.text.trim());
                    } else if (br.type === 'tool_use') {
                        const input = asRec(br.input);
                        for (const k of ['file_path', 'path', 'TargetFile', 'notebook_path']) {
                            if (typeof input?.[k] === 'string') {
                                const fp = normalizeFilePathHint(input[k] as string, workspacePath);
                                if (fp) { touchedSet.add(fp); }
                            }
                        }
                    }
                }
                if (texts.length > 0) {
                    assistantReplies.push(cleanExcerpt(texts.join('\n'), 700));
                }
            }
        }
    }

    return {
        sourceProvider: 'claude-code',
        sourceLabel: providerDisplayName('claude-code'),
        title: session?.title || 'Claude Code Session',
        modelDisplay: session?.modelDisplay || session?.model || 'Claude Code',
        workspacePath,
        transcriptPath: jsonlPath ?? undefined,
        usedTokens: session && session.usedTokens > 0 ? session.usedTokens : null,
        limitTokens: session && session.limitTokens > 0 ? session.limitTokens : null,
        recentUserPrompts: userPrompts.slice(-5),
        latestAssistantSummaries: assistantReplies.slice(-2),
        touchedFiles: [...touchedSet].slice(-12),
        openEditorFiles: openEditorFiles.slice(0, 8),
    };
}

/**
 * Locate the rollout JSONL file for a Codex sessionId inside `~/.codex/sessions`.
 */
export function findCodexSessionJsonlPath(codexRoots: readonly string[], rawSessionId: string): string | null {
    const bareId = rawSessionId.replace(/^codex:/, '').trim();
    if (!bareId) { return null; }
    const walk = (dir: string, depth: number): string | null => {
        if (depth > 5) { return null; }
        try {
            if (!fs.existsSync(dir)) { return null; }
            for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
                const full = path.join(dir, entry.name);
                if (entry.isDirectory()) {
                    const found = walk(full, depth + 1);
                    if (found) { return found; }
                } else if (entry.isFile() && entry.name.endsWith('.jsonl') && entry.name.includes(bareId)) {
                    return full;
                }
            }
        } catch {
            // ignore unreadable dirs
        }
        return null;
    };
    for (const root of codexRoots) {
        const found = walk(path.join(root, 'sessions'), 0);
        if (found) { return found; }
    }
    return null;
}

/**
 * Extract recent user prompts, latest assistant response, and touched files from a Codex rollout JSONL file.
 */
export function extractCodexTransferContext(opts: {
    session: ProviderContextSnapshot | null;
    jsonlPath?: string | null;
    openEditorFiles?: readonly string[];
}): TransferSourceContext {
    const { session, jsonlPath, openEditorFiles = [] } = opts;
    const workspacePath = session?.workspacePath || '';
    const userPrompts: string[] = [];
    const assistantReplies: string[] = [];
    const touchedSet = new Set<string>();
    let branchName: string | undefined;

    const fallbackUserPrompts: string[] = [];
    const fallbackAssistantReplies: string[] = [];

    if (jsonlPath) {
        for (const line of readTailLines(jsonlPath)) {
            let rec: Record<string, unknown> | null = null;
            try { rec = asRec(JSON.parse(line)); } catch { continue; }
            if (!rec) { continue; }
            const recType = typeof rec.type === 'string' ? rec.type : '';
            const payload = asRec(rec.payload);
            if (!payload) { continue; }

            if (recType === 'session_meta') {
                const git = asRec(payload.git);
                if (typeof git?.branch === 'string' && git.branch) {
                    branchName = git.branch;
                }
            } else if (recType === 'event_msg') {
                const evType = typeof payload.type === 'string' ? payload.type : '';
                if (evType === 'user_message' && typeof payload.message === 'string' && payload.message.trim()) {
                    userPrompts.push(cleanExcerpt(payload.message, 450));
                } else if (evType === 'agent_message' && typeof payload.message === 'string' && payload.message.trim()) {
                    assistantReplies.push(cleanExcerpt(payload.message, 900));
                }
            } else if (recType === 'response_item') {
                const pType = typeof payload.type === 'string' ? payload.type : '';
                if (pType === 'message' && Array.isArray(payload.content)) {
                    const role = typeof payload.role === 'string' ? payload.role : '';
                    const text = payload.content
                        .map(b => {
                            const br = asRec(b);
                            return typeof br?.text === 'string' ? br.text : '';
                        })
                        .filter(Boolean)
                        .join('\n')
                        .trim();
                    if (text) {
                        if (role === 'user' && !text.startsWith('<environment_context>')) {
                            fallbackUserPrompts.push(cleanExcerpt(text, 450));
                        } else if (role === 'assistant') {
                            fallbackAssistantReplies.push(cleanExcerpt(text, 900));
                        }
                    }
                } else if (pType === 'function_call' || pType === 'custom_tool_call') {
                    const rawArgs = typeof payload.arguments === 'string'
                        ? payload.arguments
                        : (typeof payload.input === 'string' ? payload.input : '');
                    // Check apply_patch file headers
                    for (const m of rawArgs.matchAll(/\*\*\*\s+(?:Update|Add|Delete)\s+File:\s+([^\r\n]+)/g)) {
                        const fp = normalizeFilePathHint(m[1], workspacePath);
                        if (fp) { touchedSet.add(fp); }
                    }
                    if (rawArgs.trim().startsWith('{')) {
                        try {
                            const parsed = asRec(JSON.parse(rawArgs));
                            for (const k of ['file_path', 'path', 'target_file', 'workdir']) {
                                if (typeof parsed?.[k] === 'string' && k !== 'workdir') {
                                    const fp = normalizeFilePathHint(parsed[k] as string, workspacePath);
                                    if (fp) { touchedSet.add(fp); }
                                }
                            }
                        } catch {
                            // ignore non-JSON
                        }
                    }
                }
            }
        }
    }

    const effectiveUsers = userPrompts.length > 0 ? userPrompts : fallbackUserPrompts;
    const effectiveAssistant = assistantReplies.length > 0 ? assistantReplies : fallbackAssistantReplies;

    return {
        sourceProvider: 'codex',
        sourceLabel: providerDisplayName('codex'),
        title: session?.title || 'Codex Session',
        modelDisplay: session?.modelDisplay || session?.model || 'Codex',
        workspacePath,
        branchName,
        transcriptPath: jsonlPath ?? undefined,
        usedTokens: session && session.usedTokens > 0 ? session.usedTokens : null,
        limitTokens: session && session.limitTokens > 0 ? session.limitTokens : null,
        recentUserPrompts: effectiveUsers.slice(-5),
        latestAssistantSummaries: effectiveAssistant.slice(-2),
        touchedFiles: [...touchedSet].slice(-12),
        openEditorFiles: openEditorFiles.slice(0, 8),
    };
}

/**
 * Format a clean, compact, self-contained Cross-AI Transfer Prompt ready to paste
 * into the target AI assistant to continue the task without repeating completed work.
 */
export function buildCrossAiTransferPrompt(opts: BuildTransferPromptOptions): string {
    const { source, targetProvider, maxTotalChars = 8500 } = opts;
    const targetLabel = providerDisplayName(targetProvider);
    const lines: string[] = [];

    lines.push(`# Context Transfer: ${source.sourceLabel} → ${targetLabel}`);
    lines.push('');
    lines.push('## Session Metadata');
    if (source.workspacePath) {
        lines.push(`- **Workspace**: \`${source.workspacePath}\`${source.branchName ? ` (branch: \`${source.branchName}\`)` : ''}`);
    }
    lines.push(`- **Source Session**: ${cleanExcerpt(source.title, 120)} (${source.modelDisplay})`);
    if (source.usedTokens !== null && source.limitTokens !== null && source.limitTokens > 0) {
        const pct = ((source.usedTokens / source.limitTokens) * 100).toFixed(1);
        lines.push(`- **Context Size**: ${Math.round(source.usedTokens / 1000)}k / ${Math.round(source.limitTokens / 1000)}k (${pct}%)`);
    }
    if (source.transcriptPath) {
        lines.push(`- **Full Local Transcript**: \`${source.transcriptPath}\` *(optional — inspect if earlier details are needed)*`);
    }

    if (source.checkpointSummary) {
        lines.push('');
        lines.push('## Session Summary (Prior Compaction)');
        lines.push(source.checkpointSummary);
    }

    if (source.recentUserPrompts.length > 0) {
        lines.push('');
        lines.push('## Recent User Requests');
        source.recentUserPrompts.forEach((p, idx) => {
            lines.push(`${idx + 1}. ${p.replace(/\n+/g, ' ')}`);
        });
    }

    if (source.latestAssistantSummaries.length > 0) {
        lines.push('');
        lines.push('## Latest Progress & Conclusions');
        for (const reply of source.latestAssistantSummaries) {
            lines.push(`> ${reply.replace(/\n/g, '\n> ')}`);
            lines.push('');
        }
    }

    const combinedFiles = [...new Set([
        ...source.touchedFiles,
        ...(source.openEditorFiles ?? []),
    ])].slice(0, 14);
    if (combinedFiles.length > 0) {
        lines.push('');
        lines.push('## Relevant / Modified Files');
        for (const f of combinedFiles) {
            lines.push(`- \`${f}\``);
        }
    }

    lines.push('');
    lines.push('## Continuation Instructions');
    lines.push('Continue this task from the current workspace state without repeating completed work. Verify modified files if needed, then proceed directly with the next action.');

    const joined = lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    if (joined.length <= maxTotalChars) {
        return joined;
    }
    return `${joined.slice(0, maxTotalChars - 16).trimEnd()}\n\n…(truncated)`;
}
