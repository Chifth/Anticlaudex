import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
    CLAUDE_USAGE_API_BETA_HEADER,
    CLAUDE_USAGE_API_INTERVAL_MS,
    CLAUDE_USAGE_API_RATE_LIMIT_BACKOFF_MS,
    CLAUDE_USAGE_API_URL,
    ClaudeUsageApiPoller,
    isAllowedClaudeUsageApiUrl,
    parseClaudeUsageApiBody,
    readClaudeAccessToken,
    type ClaudeUsageHttpGet,
} from '../src/providers/claude-usage-api';
import { ClaudeCodeScanner } from '../src/providers/claude-code-scanner';
import { ProviderAggregator } from '../src/providers/provider-aggregator';
import { normalizeProviderPrefs, splitAnticlaudexProviderPatch } from '../src/core/state-storage-mode';
import { DEFAULT_APP_SETTINGS } from '../src/durable-state';
import {
    buildClaudeUsageApiCardMetaHtml,
    buildClaudeUsageApiSettingsHtml,
} from '../src/webview-claude-usage-api';
import { auditSourceText } from '../scripts/gate-tos-audit.mjs';

const NOW = Date.parse('2026-12-19T10:00:00.000Z');
const ACCESS = 'sk-ant-oat01-test-access';
const REFRESH = 'sk-ant-ort01-test-refresh';

const tempDirs: string[] = [];
afterEach(() => {
    for (const d of tempDirs.splice(0)) {
        fs.rmSync(d, { recursive: true, force: true });
    }
});

function makeClaudeDir(credentials: unknown | null): string {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'acm-cua-'));
    tempDirs.push(root);
    const claudeDir = path.join(root, '.claude');
    fs.mkdirSync(claudeDir, { recursive: true });
    if (credentials !== null) {
        fs.writeFileSync(path.join(claudeDir, '.credentials.json'), JSON.stringify(credentials), 'utf8');
    }
    return claudeDir;
}

function validCreds(expiresAt = NOW + 4 * 3600_000) {
    return { claudeAiOauth: { accessToken: ACCESS, refreshToken: REFRESH, expiresAt, scopes: ['user:inference'] } };
}

const usageBody = JSON.stringify({
    five_hour: { utilization: 23, resets_at: '2026-12-19T12:00:00+00:00' },
    seven_day: { utilization: 41, resets_at: '2026-12-24T17:00:00+00:00' },
    seven_day_opus: null,
});

function recordingHttp(status = 200, body = usageBody) {
    const calls: Array<{ url: string; headers: Record<string, string> }> = [];
    const get: ClaudeUsageHttpGet = async (url, headers) => {
        calls.push({ url, headers });
        return { status, body };
    };
    return { calls, get };
}

describe('Claude Code usage API poller (opt-in)', () => {
    it('reads only the access token and treats near-expiry tokens as expired', () => {
        const dir = makeClaudeDir(validCreds());
        const file = path.join(dir, '.credentials.json');
        const ok = readClaudeAccessToken(file, NOW);
        expect(ok).toEqual({ token: ACCESS, state: 'ok' });
        expect(JSON.stringify(ok)).not.toContain(REFRESH);

        expect(readClaudeAccessToken(file, NOW + 4 * 3600_000 - 30_000).state).toBe('token-expired');
        expect(readClaudeAccessToken(path.join(dir, 'missing.json'), NOW).state).toBe('no-token');
    });

    it('parses five_hour / seven_day windows and rejects other shapes', () => {
        const snap = parseClaudeUsageApiBody(usageBody, NOW);
        expect(snap?.fiveHourRaw?.utilization).toBe(23);
        expect(snap?.weeklyRaw?.utilization).toBe(41);
        expect(parseClaudeUsageApiBody('{"error":"x"}', NOW)).toBeNull();
        expect(parseClaudeUsageApiBody('not json', NOW)).toBeNull();
    });

    it('only allows https://api.anthropic.com URLs for the token', () => {
        expect(isAllowedClaudeUsageApiUrl(CLAUDE_USAGE_API_URL)).toBe(true);
        expect(isAllowedClaudeUsageApiUrl('https://api.anthropic.com:443/api/oauth/usage')).toBe(true);
        expect(isAllowedClaudeUsageApiUrl('http://api.anthropic.com/api/oauth/usage')).toBe(false);
        expect(isAllowedClaudeUsageApiUrl('https://api.anthropic.com.evil.example/x')).toBe(false);
        expect(isAllowedClaudeUsageApiUrl('https://user:pw@api.anthropic.com/x')).toBe(false);
        expect(isAllowedClaudeUsageApiUrl('https://api.anthropic.com:8443/x')).toBe(false);
    });

    it('sends one GET with the bearer token, then honours the refresh interval', async () => {
        const dir = makeClaudeDir(validCreds());
        const http = recordingHttp();
        const poller = new ClaudeUsageApiPoller(http.get, () => NOW);

        await poller.maybeRefresh({ claudeHomeDir: dir, nowMs: NOW, platform: 'win32' });
        expect(http.calls).toHaveLength(1);
        expect(http.calls[0].url).toBe(CLAUDE_USAGE_API_URL);
        expect(http.calls[0].headers.Authorization).toBe(`Bearer ${ACCESS}`);
        expect(http.calls[0].headers['anthropic-beta']).toBe(CLAUDE_USAGE_API_BETA_HEADER);
        expect(JSON.stringify(http.calls[0])).not.toContain(REFRESH);
        expect(poller.getStatus(true)).toMatchObject({ enabled: true, state: 'ok', lastSuccessAtMs: NOW });
        expect(poller.getSnapshot()?.fiveHourRaw?.utilization).toBe(23);

        await poller.maybeRefresh({ claudeHomeDir: dir, nowMs: NOW + CLAUDE_USAGE_API_INTERVAL_MS - 1, platform: 'win32' });
        expect(http.calls).toHaveLength(1);
        await poller.maybeRefresh({ claudeHomeDir: dir, nowMs: NOW + CLAUDE_USAGE_API_INTERVAL_MS, platform: 'win32' });
        expect(http.calls).toHaveLength(2);
    });

    it('makes no request without a valid token or on macOS', async () => {
        const http = recordingHttp();
        const noCreds = new ClaudeUsageApiPoller(http.get, () => NOW);
        await noCreds.maybeRefresh({ claudeHomeDir: makeClaudeDir(null), nowMs: NOW, platform: 'linux' });
        expect(noCreds.getStatus(true).state).toBe('no-token');

        const expired = new ClaudeUsageApiPoller(http.get, () => NOW);
        await expired.maybeRefresh({ claudeHomeDir: makeClaudeDir(validCreds(NOW - 1)), nowMs: NOW, platform: 'linux' });
        expect(expired.getStatus(true).state).toBe('token-expired');

        const mac = new ClaudeUsageApiPoller(http.get, () => NOW);
        await mac.maybeRefresh({ claudeHomeDir: makeClaudeDir(validCreds()), nowMs: NOW, platform: 'darwin' });
        expect(mac.getStatus(true).state).toBe('unsupported');

        expect(http.calls).toHaveLength(0);
    });

    it('backs off after HTTP 429 and forgets everything on reset', async () => {
        const dir = makeClaudeDir(validCreds());
        const http = recordingHttp(429, '');
        const poller = new ClaudeUsageApiPoller(http.get, () => NOW);
        await poller.maybeRefresh({ claudeHomeDir: dir, nowMs: NOW, platform: 'win32' });
        expect(poller.getStatus(true).state).toBe('rate-limited');
        await poller.maybeRefresh({ claudeHomeDir: dir, nowMs: NOW + CLAUDE_USAGE_API_RATE_LIMIT_BACKOFF_MS - 1, platform: 'win32' });
        expect(http.calls).toHaveLength(1);

        poller.reset();
        expect(poller.getSnapshot()).toBeNull();
        expect(poller.getStatus(false)).toEqual({ enabled: false, state: 'disabled', lastSuccessAtMs: null, lastAttemptAtMs: null, detail: null });
    });

    it('prefers a newer API snapshot over Claude Code\'s cached .claude.json values', () => {
        const dir = makeClaudeDir(null);
        fs.writeFileSync(path.join(path.dirname(dir), '.claude.json'), JSON.stringify({
            cachedUsageUtilization: {
                fetchedAtMs: NOW - 3600_000,
                utilization: { five_hour: { utilization: 80, resets_at: '2026-12-19T12:00:00+00:00' } },
            },
        }), 'utf8');
        const scanner = new ClaudeCodeScanner();
        const stale = scanner.scan({ claudeHomeDir: dir, nowMs: NOW });
        expect(stale.quota?.fiveHour?.remainingPercent).toBe(20);

        const live = scanner.scan({
            claudeHomeDir: dir,
            nowMs: NOW,
            liveUsageSnapshot: parseClaudeUsageApiBody(usageBody, NOW - 5_000),
        });
        expect(live.quota?.fiveHour?.remainingPercent).toBe(77);
        expect(live.quota?.weekly?.remainingPercent).toBe(59);
        expect(live.quota?.updatedAtMs).toBe(NOW - 5_000);

        const olderApi = scanner.scan({
            claudeHomeDir: dir,
            nowMs: NOW,
            liveUsageSnapshot: parseClaudeUsageApiBody(usageBody, NOW - 7200_000),
        });
        expect(olderApi.quota?.fiveHour?.remainingPercent).toBe(20);
    });

    it('stays off by default in the aggregator and polls only when enabled', async () => {
        const dir = makeClaudeDir(validCreds());
        const http = recordingHttp();
        const poller = new ClaudeUsageApiPoller(http.get, () => NOW);
        const agg = new ProviderAggregator(poller);
        const base = { enableClaudeCode: true, enableCodex: false, claudeHomeDir: dir, nowMs: NOW };

        const off = agg.scan(base, true);
        expect(http.calls).toHaveLength(0);
        expect(off.claudeUsageApi).toMatchObject({ enabled: false, state: 'disabled' });

        agg.scan({ ...base, claudeUsageApiEnabled: true }, true);
        await Promise.resolve();
        await new Promise(r => setTimeout(r, 0));
        const on = agg.scan({ ...base, claudeUsageApiEnabled: true }, true);
        expect(http.calls).toHaveLength(1);
        expect(on.claudeUsageApi).toMatchObject({ enabled: true, state: 'ok' });
        expect(on.claudeCode.quota?.fiveHour?.remainingPercent).toBe(77);

        const offAgain = agg.scan(base, true);
        expect(offAgain.claudeCode.quota).toBeNull();
        expect(poller.getSnapshot()).toBeNull();

        const disabledProvider = agg.scan({ ...base, enableClaudeCode: false, claudeUsageApiEnabled: true }, true);
        expect(disabledProvider.claudeUsageApi?.enabled).toBe(false);
        expect(http.calls).toHaveLength(1);
    });

    it('persists the opt-in as an Anticlaudex-only provider preference, default off', () => {
        expect(DEFAULT_APP_SETTINGS.claudeUsageApiEnabled).toBe(false);
        expect(normalizeProviderPrefs({ claudeUsageApiEnabled: true })).toEqual({ claudeUsageApiEnabled: true });
        expect(normalizeProviderPrefs({ claudeUsageApiEnabled: 'yes' })).toEqual({});
        const split = splitAnticlaudexProviderPatch({ claudeUsageApiEnabled: true, showQuota: false });
        expect(split.providerPatch).toEqual({ claudeUsageApiEnabled: true });
        expect(split.sharedPatch).toEqual({ showQuota: false });
    });

    it('renders consent entry points and the risk explanation', () => {
        const offHtml = buildClaudeUsageApiSettingsHtml(false, null, true, NOW);
        expect(offHtml).toContain('data-action="claudeUsageApiConsent"');
        expect(offHtml).toMatch(/data-action="claudeUsageApiDisable"[^>]*hidden/);
        expect(offHtml).toContain('<template data-claude-usage-api-consent>');
        expect(offHtml).toContain('user:inference');
        expect(offHtml).toContain('data-cua-confirm');

        const onHtml = buildClaudeUsageApiSettingsHtml(true, { enabled: true, state: 'ok', lastSuccessAtMs: NOW - 120_000, lastAttemptAtMs: NOW, detail: null }, true, NOW);
        expect(onHtml).toMatch(/data-action="claudeUsageApiConsent"[^>]*hidden/);
        expect(onHtml).toContain('2m ago');

        const cardOff = buildClaudeUsageApiCardMetaHtml({ enabled: false, state: 'disabled', lastSuccessAtMs: null, lastAttemptAtMs: null, detail: null }, NOW - 26 * 60_000, NOW);
        expect(cardOff).toContain('26m ago');
        expect(cardOff).toContain('data-action="claudeUsageApiConsent"');
        expect(cardOff).toContain('<template data-claude-usage-api-consent>');

        const cardOn = buildClaudeUsageApiCardMetaHtml({ enabled: true, state: 'no-token', lastSuccessAtMs: null, lastAttemptAtMs: NOW, detail: 'x' }, null, NOW);
        expect(cardOn).not.toContain('data-action="claudeUsageApiConsent"');
        expect(cardOn).toContain('API:');
    });

    it('ToS gate pins api.anthropic.com to the usage module only', () => {
        const src = `import * as https from 'https';\nhttps.request('https://api.anthropic.com/api/oauth/usage', {}, () => {});\n`;
        expect(auditSourceText('src/providers/claude-usage-api.ts', src)).toEqual([]);
        expect(auditSourceText('src/providers/claude-code-scanner.ts', src).length).toBeGreaterThan(0);
        const otherHost = `import * as https from 'https';\nhttps.request('https://evil.example/x', {}, () => {});\n`;
        expect(auditSourceText('src/providers/claude-usage-api.ts', otherHost).length).toBeGreaterThan(0);
        const fetchCall = `fetch('https://api.anthropic.com/api/oauth/usage');\n`;
        expect(auditSourceText('src/providers/claude-usage-api.ts', fetchCall).length).toBeGreaterThan(0);
    });
});
