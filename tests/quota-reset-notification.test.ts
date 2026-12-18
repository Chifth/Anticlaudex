import { afterEach, describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
    buildDailyQuotaResetNotificationMessage,
    claimDailyQuotaResetNotification,
    formatAccountNotificationLabel,
    type AccountIdentityRecord,
} from '../src/core/quota-reset-notification';
import {
    buildAccountStatusPanel,
    countAccountReadyAccounts,
    hasAccountReadyPool,
    type AccountSnapshot,
} from '../src/webview-account-popover';
import { buildMonitorDocumentHtml, buildMonitorTabsPayload } from '../src/webview-document';
import { assertFrozenRichTipContract } from './helpers/rich-tip-contract';

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
    tempDirs.push(dir);
    return dir;
}

afterEach(() => {
    while (tempDirs.length > 0) {
        const dir = tempDirs.pop()!;
        try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
    }
});

describe('Quota reset notification gate & account identity formatting', () => {
    const hashedIdA = 'acct-' + '4121e6b6bc4e512ad568835d3bceec919b6b943ac83155025c535359c6c83dfc';
    const hashedIdB = 'acct-' + '612db69721094e544a96c14860ddff6180142d3002f29993d3bce821550362cf';

    it('resolves real email & name from identity map and falls back cleanly to Account #xxxx instead of 64-char hex', () => {
        const identities = new Map<string, AccountIdentityRecord>([
            [hashedIdA, { email: 'alice.work@gmail.com', name: 'Alice Work' }],
        ]);

        const resolved = formatAccountNotificationLabel(
            { email: hashedIdA, name: '', planName: 'Pro', tierName: 'Google AI Pro' },
            identities,
        );
        expect(resolved.resolvedEmail).toBe('alice.work@gmail.com');
        expect(resolved.resolvedName).toBe('Alice Work');
        expect(resolved.tier).toBe('Google AI Pro');
        expect(resolved.label).toBe('Alice Work (alice.work@gmail.com) [Google AI Pro]');

        const fallback = formatAccountNotificationLabel(
            { email: hashedIdB, name: '', planName: 'Free', tierName: '' },
            identities,
        );
        expect(fallback.label).toBe('Account #612d [Free]');
        expect(fallback.label).not.toContain('612db697');
    });

    it('claims at most one notification per day across windows and never re-notifies stale reset cycles next day', () => {
        const stateDir = makeTempDir('acm-reset-gate-');
        const key1 = `${hashedIdA}|2026-12-18T08:00:00Z|claude-opus`;
        const key2 = `${hashedIdB}|2026-12-18T09:00:00Z|gemini-4`;
        const key3 = `${hashedIdA}|2026-12-19T08:00:00Z|claude-opus`;

        // Window 1 claims today's notification
        const win1 = claimDailyQuotaResetNotification({
            stateDir,
            todayDateKey: '2026-12-18',
            candidateKeys: [key1],
            nowMs: 1_000,
        });
        expect(win1).toEqual({ shouldNotify: true, claimedKeys: [key1] });

        // Window 2 checking the same key sees it was already claimed
        const win2Same = claimDailyQuotaResetNotification({
            stateDir,
            todayDateKey: '2026-12-18',
            candidateKeys: [key1],
            nowMs: 1_100,
        });
        expect(win2Same).toEqual({ shouldNotify: false, claimedKeys: [] });

        // Another pool resets later the SAME day -> suppressed from toast (already shown today),
        // but recorded so it does NOT pop up tomorrow either
        const sameDayLater = claimDailyQuotaResetNotification({
            stateDir,
            todayDateKey: '2026-12-18',
            candidateKeys: [key2],
            nowMs: 2_000,
        });
        expect(sameDayLater).toEqual({ shouldNotify: false, claimedKeys: [] });

        // Next day: stale keys (key1, key2) must NOT re-trigger
        const nextDayStale = claimDailyQuotaResetNotification({
            stateDir,
            todayDateKey: '2026-12-19',
            candidateKeys: [key1, key2],
            nowMs: 90_000,
        });
        expect(nextDayStale).toEqual({ shouldNotify: false, claimedKeys: [] });

        // Next day: a brand new reset cycle (key3) claims once
        const nextDayFresh = claimDailyQuotaResetNotification({
            stateDir,
            todayDateKey: '2026-12-19',
            candidateKeys: [key3],
            nowMs: 91_000,
        });
        expect(nextDayFresh).toEqual({ shouldNotify: true, claimedKeys: [key3] });

        // State file contains zero plaintext emails
        const disk = fs.readFileSync(path.join(stateDir, 'quota-reset-notify.json'), 'utf8');
        expect(disk).not.toContain('@');
    });

    it('recovers stale lock files and yields on active lock contention', () => {
        const stateDir = makeTempDir('acm-reset-lock-');
        const lockPath = path.join(stateDir, 'quota-reset-notify.lock');
        fs.writeFileSync(lockPath, '99999:100', 'utf8');

        // Fresh lock causes lockContended without losing the candidate
        const freshNow = fs.statSync(lockPath).mtimeMs + 100;
        const contended = claimDailyQuotaResetNotification({
            stateDir,
            todayDateKey: '2026-12-18',
            candidateKeys: ['k1'],
            nowMs: freshNow,
        });
        expect(contended).toEqual({ shouldNotify: false, claimedKeys: [], lockContended: true });

        // Stale lock (>10s) is cleared and claimed cleanly
        const staleNow = fs.statSync(lockPath).mtimeMs + 15_000;
        const recovered = claimDailyQuotaResetNotification({
            stateDir,
            todayDateKey: '2026-12-18',
            candidateKeys: ['k1'],
            nowMs: staleNow,
        });
        expect(recovered).toEqual({ shouldNotify: true, claimedKeys: ['k1'] });
    });

    it('aggregates multiple pools for one account and multiple accounts into one concise message', () => {
        const tBi = (en: string) => en;

        const singleAcctMultiPool = buildDailyQuotaResetNotificationMessage([
            {
                kind: 'account',
                accountKey: 'a1',
                displayLabel: 'alice@gmail.com [Google AI Pro]',
                modelLabels: ['Claude Opus 5.5 (Low)', 'Claude Opus 5.5 (Medium)'],
            },
            {
                kind: 'account',
                accountKey: 'a1',
                displayLabel: 'alice@gmail.com [Google AI Pro]',
                modelLabels: ['Gemini 4 Neon (High)', 'Gemini 4 Neon (Medium)'],
            },
        ], tBi);
        expect(singleAcctMultiPool).toContain('alice@gmail.com [Google AI Pro]');
        expect(singleAcctMultiPool).toContain('Claude Opus 5.5 (Low), Claude Opus 5.5 (Medium), Gemini 4 Neon (High) +1 quota has reset');

        const multiAcct = buildDailyQuotaResetNotificationMessage([
            {
                kind: 'account',
                accountKey: 'a1',
                displayLabel: 'alice@gmail.com [Google AI Pro]',
                modelLabels: ['Claude Opus 5.5'],
            },
            {
                kind: 'account',
                accountKey: 'a2',
                displayLabel: 'bob@gmail.com [Free]',
                modelLabels: ['Gemini 4 Neon'],
            },
        ], tBi);
        expect(multiAcct).toContain('Quota has reset for 2 accounts');
        expect(multiAcct).toContain('alice@gmail.com [Google AI Pro], bob@gmail.com [Free]');
    });

    it('marks cached ready accounts and pools in Account Panel and renders ready count badge on trigger', () => {
        const now = Date.now();
        const pastIso = new Date(now - 3_600_000).toISOString();
        const futureIso = new Date(now + 3_600_000).toISOString();

        const snapshots: AccountSnapshot[] = [
            {
                email: 'active@gmail.com',
                name: 'Active User',
                planName: 'Ultra',
                tierName: 'Google AI Ultra',
                earliestResetTime: futureIso,
                allResetTimes: [futureIso],
                resetPools: [{
                    resetTime: futureIso,
                    modelLabels: ['Gemini 4 Neon'],
                    modelIds: ['gemini-4'],
                    hasUsage: true,
                    remainingPercent: 60,
                }],
                isActive: true,
                lastSeen: new Date(now).toISOString(),
            },
            {
                email: hashedIdA,
                name: '',
                planName: 'Pro',
                tierName: 'Google AI Pro',
                earliestResetTime: pastIso,
                allResetTimes: [pastIso],
                resetPools: [{
                    resetTime: pastIso,
                    modelLabels: ['Claude Opus 5.5'],
                    modelIds: ['claude-opus'],
                    hasUsage: true,
                    remainingPercent: 20,
                }],
                isActive: false,
                lastSeen: new Date(now - 7_200_000).toISOString(),
            },
            {
                email: 'ready2@gmail.com',
                name: 'Ready Two',
                planName: 'Free',
                tierName: 'Free',
                earliestResetTime: pastIso,
                allResetTimes: [pastIso],
                resetPools: [{
                    resetTime: pastIso,
                    modelLabels: ['Gemini 4 Flash'],
                    modelIds: ['gemini-flash'],
                    hasUsage: true,
                    remainingPercent: 40,
                }],
                isActive: false,
                lastSeen: new Date(now - 10_800_000).toISOString(),
            },
        ];

        expect(countAccountReadyAccounts(snapshots, now)).toBe(2);
        expect(hasAccountReadyPool(snapshots)).toBe(true);

        // Masked view: masks hashed acct- IDs cleanly without exposing 64-char hex
        const maskedHtml = buildAccountStatusPanel(snapshots, {}, { privacyMasked: true });
        assertFrozenRichTipContract(maskedHtml, 'Masked ready accounts');
        expect(maskedHtml).not.toContain(hashedIdA);
        expect(maskedHtml).toContain('acct-tag-ready');
        expect(maskedHtml).toContain('Quota reset · Ready');
        expect(maskedHtml).toContain('Google AI Pro');

        // Unmasked view: shows Account #4121 + sign-in hint for unhydrated hash, and real email for hydrated accounts
        const unmaskedHtml = buildAccountStatusPanel(snapshots, {}, { privacyMasked: false });
        assertFrozenRichTipContract(unmaskedHtml, 'Unmasked ready accounts');
        expect(unmaskedHtml).toContain('Account #4121');
        expect(unmaskedHtml).not.toContain(`<span class="acct-email">${hashedIdA}</span>`);
        expect(unmaskedHtml).toContain('Sign in once to show Google email');
        expect(unmaskedHtml).toContain('ready2@gmail.com');
        expect(unmaskedHtml).toContain('Google AI Ultra');
        expect(unmaskedHtml).toContain('Google AI Pro');

        // Topbar trigger shows ready badge & count
        const tabs = buildMonitorTabsPayload({
            now,
            surface: 'ide',
            privacyMasked: false,
            accountSnapshots: snapshots,
        });
        expect(tabs.accountPopoverHasReady).toBe(true);
        expect(tabs.accountPopoverReadyCount).toBe('2');

        const doc = buildMonitorDocumentHtml({
            now,
            surface: 'ide',
            privacyMasked: false,
            accountSnapshots: snapshots,
        });
        expect(doc).toContain('acct-popover-trigger has-ready');
        expect(doc).toContain('<span class="acct-popover-dot has-count" aria-hidden="true">2</span>');
    });
});
