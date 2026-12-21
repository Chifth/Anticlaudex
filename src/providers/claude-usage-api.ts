// ─── Claude Code live usage API poller (opt-in) ──────────────────────────────
// Refreshes Claude Code 5h / 7d rate-limit utilization in the background by
// calling the same endpoint Claude Code's own "View usage" screen uses.
//
// Why: the anthropic.claude-code IDE extension only rewrites
// `~/.claude.json#cachedUsageUtilization` when the user opens "View usage",
// and the statusLine bridge only runs inside the terminal CLI. Without this
// poller the plugin shows stale limits in IDE-only workflows.
//
// Security contract (keep in sync with docs/architecture.md and the
// `gate:tos` allowlist, which pins this module to `api.anthropic.com`):
//   • DISABLED by default; enabled only after explicit user consent in the UI.
//   • Reads `claudeAiOauth.accessToken` from `<claude dir>/.credentials.json`
//     READ-ONLY. The refresh token is never read, used or stored, and the
//     access token is never refreshed, persisted, logged or sent anywhere but
//     `https://api.anthropic.com/api/oauth/usage` (GET, no body).
//   • An expired token is skipped until Claude Code refreshes it itself.
//   • macOS keeps the token in the Keychain: unsupported there by design.
//
// Zero VS Code, DOM, or external npm dependencies.

import * as fs from 'fs';
import * as https from 'https';
import * as path from 'path';
import { resolveProviderBaseDirs } from './jsonl-scan-utils';

export const CLAUDE_USAGE_API_URL = 'https://api.anthropic.com/api/oauth/usage';
export const CLAUDE_USAGE_API_BETA_HEADER = 'oauth-2025-04-20';
/** Normal refresh cadence. */
export const CLAUDE_USAGE_API_INTERVAL_MS = 120_000;
/** Back-off after a failed attempt (network error, 5xx, 401). */
export const CLAUDE_USAGE_API_ERROR_BACKOFF_MS = 300_000;
/** Back-off after HTTP 429. */
export const CLAUDE_USAGE_API_RATE_LIMIT_BACKOFF_MS = 900_000;
/** Treat a token expiring within this margin as already expired. */
const TOKEN_EXPIRY_MARGIN_MS = 60_000;
const REQUEST_TIMEOUT_MS = 10_000;
const MAX_RESPONSE_BYTES = 256 * 1024;
const MAX_CREDENTIALS_BYTES = 64 * 1024;

export type ClaudeUsageApiState =
    | 'disabled'
    | 'pending'
    | 'ok'
    | 'no-token'
    | 'token-expired'
    | 'unauthorized'
    | 'rate-limited'
    | 'error'
    | 'unsupported';

export interface ClaudeUsageApiStatus {
    enabled: boolean;
    state: ClaudeUsageApiState;
    /** Epoch ms of the last successful response, or null. */
    lastSuccessAtMs: number | null;
    /** Epoch ms of the last attempt (success or failure), or null. */
    lastAttemptAtMs: number | null;
    /** Short, token-free diagnostic for the UI. */
    detail: string | null;
}

export interface ClaudeUsageApiSnapshot {
    fetchedAtMs: number;
    fiveHourRaw: Record<string, unknown> | null;
    weeklyRaw: Record<string, unknown> | null;
}

export interface ClaudeUsageHttpResponse {
    status: number;
    body: string;
}

/** Injectable transport for unit tests. Must perform a GET with the given headers. */
export type ClaudeUsageHttpGet = (url: string, headers: Record<string, string>) => Promise<ClaudeUsageHttpResponse>;

export interface ClaudeUsageApiRefreshOptions {
    claudeHomeDir?: string;
    homedir?: () => string;
    nowMs?: number;
    platform?: NodeJS.Platform;
}

function asRecord(value: unknown): Record<string, unknown> | null {
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

const CLAUDE_USAGE_API_ALLOWED_HOST = 'api.anthropic.com';

/** True only for `https://api.anthropic.com[:443]/…`. The token must never go anywhere else. */
export function isAllowedClaudeUsageApiUrl(url: string): boolean {
    try {
        const parsed = new URL(url);
        return parsed.protocol === 'https:'
            && parsed.hostname.toLowerCase() === CLAUDE_USAGE_API_ALLOWED_HOST
            && (parsed.port === '' || parsed.port === '443')
            && !parsed.username && !parsed.password;
    } catch {
        return false;
    }
}

/** Defaults to Node's `https` module; no proxies, no TLS overrides. */
export const defaultClaudeUsageHttpGet: ClaudeUsageHttpGet = (url, headers) => new Promise((resolve, reject) => {
    if (!isAllowedClaudeUsageApiUrl(url)) {
        reject(new Error('blocked non-Anthropic URL'));
        return;
    }
    const req = https.request(url, { method: 'GET', headers, timeout: REQUEST_TIMEOUT_MS }, (res) => {
        const chunks: Buffer[] = [];
        let total = 0;
        res.on('data', (chunk: Buffer) => {
            total += chunk.length;
            if (total > MAX_RESPONSE_BYTES) {
                req.destroy(new Error('response too large'));
                return;
            }
            chunks.push(chunk);
        });
        res.on('end', () => resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8') }));
        res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    req.end();
});

interface TokenReadResult {
    token: string | null;
    state: 'ok' | 'no-token' | 'token-expired';
}

/**
 * Read ONLY `claudeAiOauth.accessToken` + `expiresAt` from `.credentials.json`.
 * Never returns or touches the refresh token.
 */
export function readClaudeAccessToken(credentialsPath: string, nowMs: number): TokenReadResult {
    try {
        if (!fs.existsSync(credentialsPath)) { return { token: null, state: 'no-token' }; }
        const st = fs.statSync(credentialsPath);
        if (!st.isFile() || st.size <= 0 || st.size > MAX_CREDENTIALS_BYTES) { return { token: null, state: 'no-token' }; }
        const parsed = asRecord(JSON.parse(fs.readFileSync(credentialsPath, 'utf8').replace(/^\uFEFF/, '')));
        const oauth = asRecord(parsed?.claudeAiOauth);
        const token = typeof oauth?.accessToken === 'string' ? oauth.accessToken.trim() : '';
        if (!token) { return { token: null, state: 'no-token' }; }
        const expiresAt = typeof oauth?.expiresAt === 'number' && Number.isFinite(oauth.expiresAt) ? oauth.expiresAt : null;
        if (expiresAt !== null && expiresAt - TOKEN_EXPIRY_MARGIN_MS <= nowMs) {
            return { token: null, state: 'token-expired' };
        }
        return { token, state: 'ok' };
    } catch {
        return { token: null, state: 'no-token' };
    }
}

/** Parse the `/api/oauth/usage` JSON body into raw 5h / 7d window records. */
export function parseClaudeUsageApiBody(body: string, fetchedAtMs: number): ClaudeUsageApiSnapshot | null {
    let root: Record<string, unknown> | null;
    try {
        root = asRecord(JSON.parse(body));
    } catch {
        return null;
    }
    if (!root) { return null; }
    const fiveHourRaw = asRecord(root.five_hour);
    const weeklyRaw = asRecord(root.seven_day);
    if (!fiveHourRaw && !weeklyRaw) { return null; }
    return { fetchedAtMs, fiveHourRaw, weeklyRaw };
}

export class ClaudeUsageApiPoller {
    private snapshot: ClaudeUsageApiSnapshot | null = null;
    private state: ClaudeUsageApiState = 'disabled';
    private detail: string | null = null;
    private lastAttemptAtMs: number | null = null;
    private lastSuccessAtMs: number | null = null;
    private nextAttemptAtMs = 0;
    private inFlight: Promise<void> | null = null;
    private generation = 0;

    constructor(
        private readonly httpGet: ClaudeUsageHttpGet = defaultClaudeUsageHttpGet,
        private readonly clock: () => number = Date.now,
    ) {}

    /** Latest successful snapshot (null when disabled or never succeeded). */
    getSnapshot(): ClaudeUsageApiSnapshot | null {
        return this.snapshot;
    }

    getStatus(enabled: boolean): ClaudeUsageApiStatus {
        return {
            enabled,
            state: enabled ? this.state : 'disabled',
            lastSuccessAtMs: enabled ? this.lastSuccessAtMs : null,
            lastAttemptAtMs: enabled ? this.lastAttemptAtMs : null,
            detail: enabled ? this.detail : null,
        };
    }

    /** Forget everything (called when the user turns the feature off). */
    reset(): void {
        this.generation++;
        this.snapshot = null;
        this.state = 'disabled';
        this.detail = null;
        this.lastAttemptAtMs = null;
        this.lastSuccessAtMs = null;
        this.nextAttemptAtMs = 0;
        this.inFlight = null;
    }

    /**
     * Start a background refresh if the interval elapsed. Never throws and never
     * blocks the caller; returns the in-flight promise for tests.
     */
    maybeRefresh(options: ClaudeUsageApiRefreshOptions = {}): Promise<void> | null {
        const nowMs = options.nowMs ?? this.clock();
        if (this.state === 'disabled') { this.state = 'pending'; }
        if (this.inFlight || nowMs < this.nextAttemptAtMs) { return this.inFlight; }

        if ((options.platform ?? process.platform) === 'darwin') {
            this.state = 'unsupported';
            this.detail = 'macOS stores the token in the Keychain';
            this.nextAttemptAtMs = Number.POSITIVE_INFINITY;
            return null;
        }

        const roots = resolveProviderBaseDirs('.claude', { overrideDir: options.claudeHomeDir, homedir: options.homedir });
        let tokenResult: TokenReadResult = { token: null, state: 'no-token' };
        for (const root of roots) {
            tokenResult = readClaudeAccessToken(path.join(root, '.credentials.json'), nowMs);
            if (tokenResult.state !== 'no-token') { break; }
        }
        if (!tokenResult.token) {
            this.state = tokenResult.state;
            this.detail = tokenResult.state === 'token-expired'
                ? 'Waiting for Claude Code to refresh its sign-in'
                : 'No Claude Code sign-in found in .credentials.json';
            this.lastAttemptAtMs = nowMs;
            // Re-check the local file soon; no network request was made.
            this.nextAttemptAtMs = nowMs + 30_000;
            return null;
        }

        const generation = this.generation;
        const token = tokenResult.token;
        this.lastAttemptAtMs = nowMs;
        this.inFlight = this.httpGet(CLAUDE_USAGE_API_URL, {
            Authorization: `Bearer ${token}`,
            'anthropic-beta': CLAUDE_USAGE_API_BETA_HEADER,
            Accept: 'application/json',
            'User-Agent': 'anticlaudex-usage-monitor',
        }).then((res) => {
            if (generation !== this.generation) { return; }
            const doneAtMs = this.clock();
            if (res.status === 200) {
                const parsed = parseClaudeUsageApiBody(res.body, doneAtMs);
                if (parsed) {
                    this.snapshot = parsed;
                    this.state = 'ok';
                    this.detail = null;
                    this.lastSuccessAtMs = doneAtMs;
                    this.nextAttemptAtMs = nowMs + CLAUDE_USAGE_API_INTERVAL_MS;
                    return;
                }
                this.state = 'error';
                this.detail = 'Unexpected response format';
                this.nextAttemptAtMs = nowMs + CLAUDE_USAGE_API_ERROR_BACKOFF_MS;
                return;
            }
            if (res.status === 401 || res.status === 403) {
                this.state = 'unauthorized';
                this.detail = `HTTP ${res.status}`;
                this.nextAttemptAtMs = nowMs + CLAUDE_USAGE_API_ERROR_BACKOFF_MS;
                return;
            }
            if (res.status === 429) {
                this.state = 'rate-limited';
                this.detail = 'HTTP 429';
                this.nextAttemptAtMs = nowMs + CLAUDE_USAGE_API_RATE_LIMIT_BACKOFF_MS;
                return;
            }
            this.state = 'error';
            this.detail = `HTTP ${res.status}`;
            this.nextAttemptAtMs = nowMs + CLAUDE_USAGE_API_ERROR_BACKOFF_MS;
        }).catch((err: unknown) => {
            if (generation !== this.generation) { return; }
            this.state = 'error';
            const code = (err as { code?: unknown })?.code;
            this.detail = typeof code === 'string' ? code : 'Network error';
            this.nextAttemptAtMs = nowMs + CLAUDE_USAGE_API_ERROR_BACKOFF_MS;
        }).finally(() => {
            if (generation === this.generation) { this.inFlight = null; }
        });
        return this.inFlight;
    }
}
