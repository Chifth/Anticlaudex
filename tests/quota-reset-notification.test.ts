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
    acknowledgeQuotaAlert,
    collectQuotaAlertObservations,
    evaluateAndClaimQuotaAlerts,
    extractWeeklyPoolsFromSummary,
    formatQuotaDropNotificationMessage,
    formatQuotaRecoveryNotificationMessage,
    toZeroPiiAccountKey,
    WEEKLY_DROP_REPEAT_INTERVAL_MS,
} from '../src/core/quota-alert-coordinator';
import {
    hydrateAccountSnapshotIdentities,
    loadAccountIdentityVault,
    saveAccountIdentityToVault,
} from '../src/core/account-identity-vault';
import { computeAccountHmacId } from '../src/core/v2-state-projection';
import { installationKey } from '../src/core/sharded-json-store';
import {
    buildAccountStatusPanel,
    countAccountReadyAccounts,
    hasAccountReadyPool,
    type AccountSnapshot,
} from '../src/webview-account-popover';
import { buildQuotaAlertsBannerHtml } from '../src/webview-overview-tab';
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

    it('enforces cross-window 4h weekly drop cadence (<=30% & <=10%), Acknowledge suppression, per-AI separation, and 100% / cached-timer recovery alerts', () => {
        const stateDir = makeTempDir('acm-weekly-alerts-');
        const identMap = new Map<string, AccountIdentityRecord>([
            [hashedIdA, { email: 'alice.work@gmail.com', name: 'Alice Work' }],
            [hashedIdB, { email: 'bob.personal@gmail.com', name: 'Bob Personal' }],
        ]);
        const now0 = Date.UTC(2026, 11, 21, 10, 0, 0);
        const futureResetA = now0 + 5 * 24 * 3600_000;
        const resetB = now0 + 2 * 3600_000;

        // Seed collection: Account A active with Gemini at 28% (<=30%) and Claude at 45% (no drop),
        // Claude Code at 25% (<=30%) with user identity, Codex at 8% (<=10%) with user identity,
        // and cached Account B (inactive) with known weekly timer in 2h at 15% remaining.
        const col1 = collectQuotaAlertObservations({
            activeEmail: 'alice.work@gmail.com',
            activeName: 'Alice Work',
            activeTier: 'Google AI Pro',
            quotaSummary: {
                groups: [
                    { pool: 'gemini', displayName: 'Gemini Models', weekly: { remainingFraction: 0.28, resetAt: futureResetA } },
                    { pool: 'premium', displayName: 'Claude and GPT models', weekly: { remainingFraction: 0.45, resetAt: futureResetA } },
                ],
            },
            externalProviders: {
                claudeCode: {
                    enabled: true,
                    accountIdentity: { email: 'claude.user@example.com', name: 'Claude Dev', planType: 'Max' },
                    quota: { planType: 'Max', weekly: { remainingPercent: 25, resetAtMs: now0 + 3 * 24 * 3600_000 } },
                },
                codex: {
                    enabled: true,
                    accountIdentity: { email: 'codex.user@example.com', name: 'Codex Team', planType: 'plus' },
                    quota: { planType: 'plus', weekly: { remainingPercent: 8, resetAtMs: now0 + 3 * 24 * 3600_000 } },
                },
            },
            accountSnapshots: [{
                email: hashedIdB,
                name: 'Bob Personal',
                tierName: 'Pro',
                isActive: false,
                weeklyPools: [{
                    pool: 'premium',
                    label: 'Claude and GPT models',
                    resetTime: new Date(resetB).toISOString(),
                    resetAtMs: resetB,
                    remainingPercent: 15,
                }],
            }],
            identityMap: identMap,
            resolveStableAccountId: (e) => e === 'alice.work@gmail.com' ? hashedIdA : (e.startsWith('acct-') ? e : toZeroPiiAccountKey(e)),
        });

        // Window 1 in IDE claims separate per-AI notifications: Gemini (<=30%), Claude Code (<=30%), Codex (<=10%)
        const win1 = evaluateAndClaimQuotaAlerts({
            stateDir,
            surface: 'ide',
            observations: col1.observations,
            identityMap: col1.identityMap,
            nowMs: now0,
        });
        expect(win1.dropNotices.map(n => n.network)).toEqual(['antigravity-gemini', 'claude-code', 'codex']);
        expect(win1.dropNotices.map(n => n.stage)).toEqual(['warn30', 'warn30', 'crit10']);
        expect(formatQuotaDropNotificationMessage(win1.dropNotices[0], col1.identityMap))
            .toBe('⚠ Gemini (Antigravity) · Alice Work (alice.work@gmail.com): weekly limit dropped to 28% (≤30%).');
        expect(formatQuotaDropNotificationMessage(win1.dropNotices[1], col1.identityMap))
            .toBe('⚠ Claude Code · Claude Dev (claude.user@example.com): weekly limit dropped to 25% (≤30%).');
        expect(formatQuotaDropNotificationMessage(win1.dropNotices[2], col1.identityMap))
            .toBe('🚨 Codex (ChatGPT) · Codex Team (codex.user@example.com): weekly limit dropped to 8% (≤10%).');

        // Zero plaintext emails inside quota-alerts-state.json (TOS-F04)
        const stateDisk = fs.readFileSync(path.join(stateDir, 'quota-alerts-state.json'), 'utf8');
        expect(stateDisk).not.toContain('@');

        // Window 2 polling immediately afterwards sees ZERO duplicate drops on IDE surface
        const win2 = evaluateAndClaimQuotaAlerts({
            stateDir,
            surface: 'ide',
            observations: col1.observations,
            identityMap: col1.identityMap,
            nowMs: now0 + 30_000,
        });
        expect(win2.dropNotices).toEqual([]);
        expect(win2.activeAlerts.filter(a => a.kind === 'drop')).toHaveLength(3);

        // 2 hours later (< 4h): STILL silenced across all windows
        const twoHoursLater = evaluateAndClaimQuotaAlerts({
            stateDir,
            surface: 'ide',
            observations: col1.observations,
            identityMap: col1.identityMap,
            nowMs: now0 + 2 * 3600_000,
        });
        expect(twoHoursLater.dropNotices).toEqual([]);

        // Note: at now0 + 2h, cached Account B's known weekly reset timer expired!
        expect(twoHoursLater.recoveryNotices).toHaveLength(1);
        expect(twoHoursLater.recoveryNotices[0].recoveryKind).toBe('cached-timer');
        expect(formatQuotaRecoveryNotificationMessage(twoHoursLater.recoveryNotices[0], col1.identityMap))
            .toContain('Bob Personal (bob.personal@gmail.com): known weekly limit timer expired — ready to switch/re-login.');

        // Render UI banner HTML with Acknowledge & Accounts buttons cleanly
        const bannerHtml = buildQuotaAlertsBannerHtml(twoHoursLater.activeAlerts, now0 + 2 * 3600_000);
        expect(bannerHtml).toContain('data-action="acknowledgeQuotaAlert"');
        expect(bannerHtml).toContain('data-action="openAccountPopoverFromAlert"');
        expect(bannerHtml).toContain('Bob Personal (bob.personal@gmail.com)');

        // Acknowledge Antigravity Gemini at warn30 -> silences 4h repeats even AFTER 5h pass!
        const geminiNotice = win1.dropNotices[0];
        expect(acknowledgeQuotaAlert({ stateDir, alertKey: geminiNotice.alertKey, stage: 'warn30', nowMs: now0 + 2 * 3600_000 })).toBe(true);

        const after4hPlus = evaluateAndClaimQuotaAlerts({
            stateDir,
            surface: 'ide',
            observations: col1.observations,
            identityMap: col1.identityMap,
            nowMs: now0 + WEEKLY_DROP_REPEAT_INTERVAL_MS + 60_000,
        });
        // Gemini was acknowledged -> silent; Claude Code & Codex were unacknowledged -> repeat once after 4h
        expect(after4hPlus.dropNotices.map(n => n.network)).toEqual(['claude-code', 'codex']);
        expect(after4hPlus.activeAlerts.find(a => a.alertKey === geminiNotice.alertKey)).toBeUndefined();

        // Acknowledged Gemini drops from 28% -> 9% (<=10%) -> overrides warn30 ack and triggers immediately!
        const escalatedObs = col1.observations.map(o =>
            o.network === 'antigravity-gemini' ? { ...o, weeklyRemainingPercent: 9 } : o,
        );
        const escalated = evaluateAndClaimQuotaAlerts({
            stateDir,
            surface: 'ide',
            observations: escalatedObs,
            identityMap: col1.identityMap,
            nowMs: now0 + WEEKLY_DROP_REPEAT_INTERVAL_MS + 120_000,
        });
        expect(escalated.dropNotices.map(n => n.network)).toEqual(['antigravity-gemini']);
        expect(escalated.dropNotices[0].stage).toBe('crit10');

        // Acknowledged at crit10, then recovers to 100% -> resets ack state and triggers 100% recovery notice!
        expect(acknowledgeQuotaAlert({ stateDir, alertKey: geminiNotice.alertKey, stage: 'crit10', nowMs: now0 + WEEKLY_DROP_REPEAT_INTERVAL_MS + 180_000 })).toBe(true);
        const recoveredObs = escalatedObs.map(o =>
            o.network === 'antigravity-gemini' ? { ...o, weeklyRemainingPercent: 100, weeklyResetAtMs: futureResetA + 7 * 24 * 3600_000 } : o,
        );
        const recovered = evaluateAndClaimQuotaAlerts({
            stateDir,
            surface: 'ide',
            observations: recoveredObs,
            identityMap: col1.identityMap,
            nowMs: futureResetA + 1_000,
        });
        expect(recovered.recoveryNotices.some(r => r.network === 'antigravity-gemini' && r.recoveryKind === 'live-100')).toBe(true);
        expect(recovered.dropNotices.some(d => d.network === 'antigravity-gemini')).toBe(false);

        // Next cycle drops to 27% again -> freshly alerts because 100% recovery re-armed it!
        const nextCycleObs = recoveredObs.map(o =>
            o.network === 'antigravity-gemini' ? { ...o, weeklyRemainingPercent: 27 } : o,
        );
        const reArmed = evaluateAndClaimQuotaAlerts({
            stateDir,
            surface: 'ide',
            observations: nextCycleObs,
            identityMap: col1.identityMap,
            nowMs: futureResetA + 60_000,
        });
        expect(reArmed.dropNotices.some(d => d.network === 'antigravity-gemini' && d.stage === 'warn30')).toBe(true);
    });

    it('persists and hydrates encrypted account identities across restarts with zero plaintext email in vault', async () => {
        const stateDir = makeTempDir('acm-id-vault-');
        const key = await installationKey(stateDir, async () => {});
        const acctId = computeAccountHmacId('cached.user@example.com', key);
        expect(saveAccountIdentityToVault(stateDir, acctId, {
            email: 'cached.user@example.com',
            name: 'Cached User',
        })).toBe(true);

        // Vault file on disk must be encrypted (zero plaintext email)
        const encText = fs.readFileSync(path.join(stateDir, 'account-identities.enc'), 'utf8');
        expect(encText).not.toContain('cached.user@example.com');
        expect(encText).not.toContain('Cached User');

        const loaded = loadAccountIdentityVault(stateDir);
        expect(loaded.get(acctId)).toEqual({ email: 'cached.user@example.com', name: 'Cached User' });

        const snapMap = new Map<string, AccountSnapshot>([[
            acctId,
            {
                email: acctId,
                name: '',
                planName: 'Pro',
                tierName: 'Google AI Pro',
                earliestResetTime: '',
                allResetTimes: [],
                resetPools: [],
                isActive: false,
                lastSeen: new Date().toISOString(),
            },
        ]]);
        const changed = hydrateAccountSnapshotIdentities(snapMap, loaded);
        expect(changed).toBe(true);
        expect(snapMap.has(acctId)).toBe(false);
        expect(snapMap.get('cached.user@example.com')?.name).toBe('Cached User');

        const weekly = extractWeeklyPoolsFromSummary({
            groups: [
                { pool: 'gemini', displayName: 'Gemini Models', weekly: { remainingFraction: 0.72, resetTime: '2026-12-28T00:00:00Z', resetAt: 1798416000000 } },
            ],
        });
        expect(weekly).toEqual([{
            pool: 'gemini',
            label: 'Gemini Models',
            resetTime: '2026-12-28T00:00:00Z',
            resetAtMs: 1798416000000,
            remainingPercent: 72,
        }]);
    });
});
