import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
    formatAccountNotificationLabel,
    isHashedAccountId,
    type AccountIdentityRecord,
} from './quota-reset-notification';

export const QUOTA_ALERTS_STATE_FILE = 'quota-alerts-state.json';
const QUOTA_ALERTS_LOCK_FILE = 'quota-alerts-state.lock';
const LOCK_STALE_MS = 10_000;
export const WEEKLY_DROP_REPEAT_INTERVAL_MS = 4 * 60 * 60 * 1000;
const RECOVERY_BANNER_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const RESET_BUCKET_MS = 5 * 60 * 1000;
const EPS = 0.05;

export type QuotaAlertNetwork =
    | 'antigravity-gemini'
    | 'antigravity-claude'
    | 'claude-code'
    | 'codex';

export type QuotaAlertStage = 'none' | 'warn30' | 'crit10';
export type AckableQuotaAlertStage = Exclude<QuotaAlertStage, 'none'>;
export type QuotaAlertSurface = 'ide' | 'app';

export interface QuotaAlertObservation {
    /** Stable zero-PII key (`acct-<64hex>` or hashed external key, NEVER raw email). */
    stableAccountId: string;
    /** AI network pool identifier. */
    network: QuotaAlertNetwork;
    /** Display name of the AI network (e.g. 'Gemini (Antigravity)'). */
    networkLabel: string;
    /** True when actively polled/live; false for cached logged-out account snapshots. */
    isLive: boolean;
    /** Weekly (7d) remaining percentage `0..100`, or null if unavailable. */
    weeklyRemainingPercent: number | null;
    /** Weekly (7d) reset timestamp in epoch ms, or null if unknown. */
    weeklyResetAtMs: number | null;
    /** Account tier / subscription label (non-PII, e.g. 'Google AI Pro', 'Max', 'Plus'). */
    tier?: string;
}

export interface PersistedQuotaAlertEntry {
    stableAccountId: string;
    network: QuotaAlertNetwork;
    networkLabel: string;
    tier?: string;
    lastWeeklyRemainingPct: number | null;
    knownWeeklyResetAtMs: number | null;
    stage: QuotaAlertStage;
    ackedStage: AckableQuotaAlertStage | null;
    ackedAtMs: number | null;
    lastDropNotifiedBySurface: Partial<Record<QuotaAlertSurface, number>>;
    lastRecoveryNotifiedKey: string | null;
    recoveryBannerPending: boolean;
    recoveryKind: 'live-100' | 'cached-timer' | null;
    recoveryTriggeredAtMs: number | null;
    recoveryNotifiedBySurface: Partial<Record<QuotaAlertSurface, string>>;
    updatedAtMs: number;
}

export interface PersistedQuotaAlertsState {
    version: 1;
    entries: Record<string, PersistedQuotaAlertEntry>;
}

export interface ClaimedQuotaDropNotice {
    alertKey: string;
    stableAccountId: string;
    network: QuotaAlertNetwork;
    networkLabel: string;
    stage: AckableQuotaAlertStage;
    remainingPercent: number;
    weeklyResetAtMs: number | null;
    tier?: string;
}

export interface ClaimedQuotaRecoveryNotice {
    alertKey: string;
    stableAccountId: string;
    network: QuotaAlertNetwork;
    networkLabel: string;
    recoveryKind: 'live-100' | 'cached-timer';
    recoveryKey: string;
    weeklyResetAtMs: number | null;
    tier?: string;
}

export interface ActiveQuotaAlertBannerItem {
    alertKey: string;
    stableAccountId: string;
    network: QuotaAlertNetwork;
    networkLabel: string;
    kind: 'drop' | 'recovery';
    stage?: AckableQuotaAlertStage;
    recoveryKind?: 'live-100' | 'cached-timer';
    remainingPercent: number | null;
    weeklyResetAtMs: number | null;
    accountLabel: string;
    tier?: string;
    triggeredAtMs: number;
}

export interface EvaluateQuotaAlertsResult {
    lockContended: boolean;
    dropNotices: ClaimedQuotaDropNotice[];
    recoveryNotices: ClaimedQuotaRecoveryNotice[];
    activeAlerts: ActiveQuotaAlertBannerItem[];
}

/**
 * Derive a zero-PII stable disk key for any account / provider without storing `@` or plaintext PII.
 */
export function toZeroPiiAccountKey(rawIdOrProvider: string, providerPrefix?: string): string {
    const clean = (rawIdOrProvider || '').trim();
    if (isHashedAccountId(clean)) {
        return clean.toLowerCase();
    }
    const seed = `${providerPrefix ? `${providerPrefix}:` : ''}${clean.toLowerCase() || 'default'}`;
    const hash = crypto.createHash('sha256').update(seed).digest('hex').slice(0, 24);
    return providerPrefix ? `ext-${providerPrefix}-${hash}` : `acct-hash-${hash}`;
}

export function makeQuotaAlertKey(stableAccountId: string, network: QuotaAlertNetwork): string {
    return `${stableAccountId}|${network}`;
}

function normalizePercent(raw: number | null | undefined): number | null {
    if (typeof raw !== 'number' || !Number.isFinite(raw)) { return null; }
    return Math.max(0, Math.min(100, raw));
}

function normalizeResetMs(raw: number | null | undefined): number | null {
    if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) { return null; }
    return Math.round(raw);
}

export function computeWeeklyAlertStage(remainingPercent: number | null): QuotaAlertStage {
    if (remainingPercent === null) { return 'none'; }
    if (remainingPercent <= 10 + EPS) { return 'crit10'; }
    if (remainingPercent <= 30 + EPS) { return 'warn30'; }
    return 'none';
}

export function isStageAcknowledged(
    stage: QuotaAlertStage,
    ackedStage: AckableQuotaAlertStage | null | undefined,
): boolean {
    if (stage === 'none' || !ackedStage) { return false; }
    if (stage === 'crit10') { return ackedStage === 'crit10'; }
    // For 'warn30', both 'warn30' and 'crit10' acks silence 4h repeats until 100% recovery or <=10% drop.
    return ackedStage === 'warn30' || ackedStage === 'crit10';
}

function recoveryBucketKey(resetAtMs: number | null, fallbackNowMs: number): string {
    if (resetAtMs && resetAtMs > 0) {
        return `reset:${Math.floor(resetAtMs / RESET_BUCKET_MS)}`;
    }
    return `recover:${Math.floor(fallbackNowMs / (60 * 60_000))}`;
}

function tryAcquireAlertLock(lockPath: string, nowMs: number): boolean {
    for (let attempt = 0; attempt < 2; attempt++) {
        try {
            const fd = fs.openSync(lockPath, 'wx', 0o600);
            try {
                fs.writeFileSync(fd, `${process.pid}:${nowMs}`, 'utf8');
            } finally {
                fs.closeSync(fd);
            }
            return true;
        } catch (err) {
            const code = (err as { code?: string })?.code;
            if (code !== 'EEXIST') { return false; }
            try {
                const st = fs.statSync(lockPath);
                if (nowMs - st.mtimeMs >= LOCK_STALE_MS) {
                    fs.unlinkSync(lockPath);
                    continue;
                }
            } catch {
                continue;
            }
            return false;
        }
    }
    return false;
}

function readAlertsState(filePath: string): PersistedQuotaAlertsState {
    const empty: PersistedQuotaAlertsState = { version: 1, entries: {} };
    try {
        if (!fs.existsSync(filePath)) { return empty; }
        const raw = fs.readFileSync(filePath, 'utf8');
        if (!raw.trim()) { return empty; }
        const parsed = JSON.parse(raw) as Partial<PersistedQuotaAlertsState>;
        if (!parsed || typeof parsed !== 'object' || !parsed.entries || typeof parsed.entries !== 'object') {
            return empty;
        }
        const entries: Record<string, PersistedQuotaAlertEntry> = {};
        for (const [k, v] of Object.entries(parsed.entries)) {
            if (!v || typeof v !== 'object' || k.includes('@')) { continue; }
            if (typeof v.stableAccountId !== 'string' || !v.stableAccountId || v.stableAccountId.includes('@')) { continue; }
            if (typeof v.network !== 'string') { continue; }
            entries[k] = {
                stableAccountId: v.stableAccountId,
                network: v.network as QuotaAlertNetwork,
                networkLabel: typeof v.networkLabel === 'string' && v.networkLabel ? v.networkLabel : v.network,
                ...(typeof v.tier === 'string' && v.tier ? { tier: v.tier } : {}),
                lastWeeklyRemainingPct: normalizePercent(v.lastWeeklyRemainingPct),
                knownWeeklyResetAtMs: normalizeResetMs(v.knownWeeklyResetAtMs),
                stage: v.stage === 'crit10' || v.stage === 'warn30' ? v.stage : 'none',
                ackedStage: v.ackedStage === 'crit10' || v.ackedStage === 'warn30' ? v.ackedStage : null,
                ackedAtMs: typeof v.ackedAtMs === 'number' && Number.isFinite(v.ackedAtMs) ? v.ackedAtMs : null,
                lastDropNotifiedBySurface: v.lastDropNotifiedBySurface && typeof v.lastDropNotifiedBySurface === 'object'
                    ? { ...v.lastDropNotifiedBySurface }
                    : {},
                lastRecoveryNotifiedKey: typeof v.lastRecoveryNotifiedKey === 'string' ? v.lastRecoveryNotifiedKey : null,
                recoveryBannerPending: v.recoveryBannerPending === true,
                recoveryKind: v.recoveryKind === 'live-100' || v.recoveryKind === 'cached-timer' ? v.recoveryKind : null,
                recoveryTriggeredAtMs: typeof v.recoveryTriggeredAtMs === 'number' && Number.isFinite(v.recoveryTriggeredAtMs)
                    ? v.recoveryTriggeredAtMs : null,
                recoveryNotifiedBySurface: v.recoveryNotifiedBySurface && typeof v.recoveryNotifiedBySurface === 'object'
                    ? { ...v.recoveryNotifiedBySurface }
                    : {},
                updatedAtMs: typeof v.updatedAtMs === 'number' && Number.isFinite(v.updatedAtMs) ? v.updatedAtMs : 0,
            };
        }
        return { version: 1, entries };
    } catch {
        return empty;
    }
}

function writeAlertsStateAtomic(filePath: string, state: PersistedQuotaAlertsState): void {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmpPath = `${filePath}.tmp.${process.pid}.${crypto.randomUUID()}`;
    try {
        fs.writeFileSync(tmpPath, JSON.stringify(state), { encoding: 'utf8', mode: 0o600 });
        try {
            fs.renameSync(tmpPath, filePath);
        } catch {
            fs.copyFileSync(tmpPath, filePath);
        }
    } finally {
        try { fs.unlinkSync(tmpPath); } catch { /* ignore */ }
    }
}

/**
 * Format an account display label for alerts/UI respecting identity resolution and privacy mask.
 */
export function resolveAlertAccountLabel(
    stableAccountId: string,
    identityMap: ReadonlyMap<string, AccountIdentityRecord>,
    options?: {
        privacyMasked?: boolean;
        fallbackEmail?: string;
        fallbackName?: string;
        tier?: string;
    },
): string {
    const rec = identityMap.get(stableAccountId);
    const email = (rec?.email || options?.fallbackEmail || '').trim();
    const name = (rec?.name || options?.fallbackName || '').trim();

    if (options?.privacyMasked) {
        if (stableAccountId.startsWith('acct-')) {
            return `Account #${stableAccountId.slice(5, 9)}`;
        }
        return 'Account';
    }

    if (email && !isHashedAccountId(email)) {
        if (name && name.toLowerCase() !== email.toLowerCase()) {
            return `${name} (${email})`;
        }
        return email;
    }
    if (name) {
        return name;
    }
    return formatAccountNotificationLabel(
        {
            email: isHashedAccountId(stableAccountId) ? stableAccountId : '',
            name: '',
            planName: options?.tier || '',
            tierName: '',
        },
        identityMap,
    ).label;
}

function buildActiveAlertBannerItems(
    state: PersistedQuotaAlertsState,
    identityMap: ReadonlyMap<string, AccountIdentityRecord>,
    liveAccountIds: ReadonlySet<string>,
    nowMs: number,
    privacyMasked: boolean,
): ActiveQuotaAlertBannerItem[] {
    const items: ActiveQuotaAlertBannerItem[] = [];
    for (const [alertKey, entry] of Object.entries(state.entries)) {
        if (entry.stage !== 'none' && !isStageAcknowledged(entry.stage, entry.ackedStage)) {
            // Only display live drop banners for active/connected accounts & local CLIs
            if (liveAccountIds.size === 0 || liveAccountIds.has(entry.stableAccountId)) {
                items.push({
                    alertKey,
                    stableAccountId: entry.stableAccountId,
                    network: entry.network,
                    networkLabel: entry.networkLabel,
                    kind: 'drop',
                    stage: entry.stage,
                    remainingPercent: entry.lastWeeklyRemainingPct,
                    weeklyResetAtMs: entry.knownWeeklyResetAtMs,
                    accountLabel: resolveAlertAccountLabel(entry.stableAccountId, identityMap, {
                        privacyMasked,
                        tier: entry.tier,
                    }),
                    ...(entry.tier ? { tier: entry.tier } : {}),
                    triggeredAtMs: entry.updatedAtMs || nowMs,
                });
                continue;
            }
        }
        if (
            entry.recoveryBannerPending
            && entry.recoveryTriggeredAtMs !== null
            && nowMs - entry.recoveryTriggeredAtMs <= RECOVERY_BANNER_MAX_AGE_MS
        ) {
            items.push({
                alertKey,
                stableAccountId: entry.stableAccountId,
                network: entry.network,
                networkLabel: entry.networkLabel,
                kind: 'recovery',
                recoveryKind: entry.recoveryKind ?? 'live-100',
                remainingPercent: entry.lastWeeklyRemainingPct ?? 100,
                weeklyResetAtMs: entry.knownWeeklyResetAtMs,
                accountLabel: resolveAlertAccountLabel(entry.stableAccountId, identityMap, {
                    privacyMasked,
                    tier: entry.tier,
                }),
                ...(entry.tier ? { tier: entry.tier } : {}),
                triggeredAtMs: entry.recoveryTriggeredAtMs,
            });
        }
    }
    items.sort((a, b) => {
        if (a.kind !== b.kind) { return a.kind === 'drop' ? -1 : 1; }
        if (a.stage !== b.stage) { return a.stage === 'crit10' ? -1 : 1; }
        return b.triggeredAtMs - a.triggeredAtMs;
    });
    return items;
}

/**
 * Evaluate all observed weekly quota pools (active accounts, external CLIs, and cached accounts),
 * claiming cross-window drop alerts (<=30% & <=10%, 4h cadence until acknowledged)
 * and recovery notifications (100% live recovery & cached account weekly timer expiry).
 */
export function evaluateAndClaimQuotaAlerts(params: {
    stateDir: string;
    surface: QuotaAlertSurface;
    observations: readonly QuotaAlertObservation[];
    identityMap?: ReadonlyMap<string, AccountIdentityRecord>;
    privacyMasked?: boolean;
    nowMs?: number;
}): EvaluateQuotaAlertsResult {
    const nowMs = params.nowMs ?? Date.now();
    const identityMap = params.identityMap ?? new Map<string, AccountIdentityRecord>();
    const privacyMasked = Boolean(params.privacyMasked);
    const liveAccountIds = new Set<string>(
        params.observations.filter(o => o.isLive).map(o => o.stableAccountId),
    );

    if (!params.stateDir) {
        return { lockContended: false, dropNotices: [], recoveryNotices: [], activeAlerts: [] };
    }

    const filePath = path.join(params.stateDir, QUOTA_ALERTS_STATE_FILE);
    const lockPath = path.join(params.stateDir, QUOTA_ALERTS_LOCK_FILE);
    if (!tryAcquireAlertLock(lockPath, nowMs)) {
        const snapshotState = readAlertsState(filePath);
        return {
            lockContended: true,
            dropNotices: [],
            recoveryNotices: [],
            activeAlerts: buildActiveAlertBannerItems(snapshotState, identityMap, liveAccountIds, nowMs, privacyMasked),
        };
    }

    try {
        const state = readAlertsState(filePath);
        let dirty = false;
        const dropNotices: ClaimedQuotaDropNotice[] = [];
        const recoveryNotices: ClaimedQuotaRecoveryNotice[] = [];
        const seenLiveKeys = new Set<string>();

        for (const obs of params.observations) {
            const stableId = (obs.stableAccountId || '').trim();
            if (!stableId || stableId.includes('@')) { continue; }
            const alertKey = makeQuotaAlertKey(stableId, obs.network);
            const remPct = normalizePercent(obs.weeklyRemainingPercent);
            const resetMs = normalizeResetMs(obs.weeklyResetAtMs);
            if (obs.isLive) { seenLiveKeys.add(alertKey); }

            let entry = state.entries[alertKey];
            const existed = Boolean(entry);
            if (!entry) {
                entry = {
                    stableAccountId: stableId,
                    network: obs.network,
                    networkLabel: obs.networkLabel,
                    ...(obs.tier ? { tier: obs.tier } : {}),
                    lastWeeklyRemainingPct: remPct,
                    knownWeeklyResetAtMs: resetMs,
                    stage: 'none',
                    ackedStage: null,
                    ackedAtMs: null,
                    lastDropNotifiedBySurface: {},
                    lastRecoveryNotifiedKey: null,
                    recoveryBannerPending: false,
                    recoveryKind: null,
                    recoveryTriggeredAtMs: null,
                    recoveryNotifiedBySurface: {},
                    updatedAtMs: nowMs,
                };
                state.entries[alertKey] = entry;
                dirty = true;
            } else {
                if (entry.networkLabel !== obs.networkLabel) {
                    entry.networkLabel = obs.networkLabel;
                    dirty = true;
                }
                if (obs.tier && entry.tier !== obs.tier) {
                    entry.tier = obs.tier;
                    dirty = true;
                }
            }

            if (obs.isLive) {
                const prevRem = existed ? entry.lastWeeklyRemainingPct : null;
                const prevResetMs = existed ? entry.knownWeeklyResetAtMs : null;
                const prevStage = existed ? entry.stage : 'none';

                // Update known timer & usage when live telemetry provides valid weekly info
                if (resetMs !== null && entry.knownWeeklyResetAtMs !== resetMs) {
                    // Only overwrite expired/empty timer unless shifting cleanly to future reset
                    if (resetMs > nowMs || entry.knownWeeklyResetAtMs === null) {
                        entry.knownWeeklyResetAtMs = resetMs;
                        dirty = true;
                    }
                }

                if (remPct !== null && remPct >= 99.5) {
                    // Recovered to 100%!
                    const hadPriorUsage = prevRem !== null && prevRem < 99.5;
                    const hadExpiredTimer = prevResetMs !== null && prevResetMs <= nowMs && (prevRem === null || prevRem < 99.5);
                    if (entry.stage !== 'none' || entry.ackedStage !== null || Object.keys(entry.lastDropNotifiedBySurface).length > 0) {
                        entry.stage = 'none';
                        entry.ackedStage = null;
                        entry.ackedAtMs = null;
                        entry.lastDropNotifiedBySurface = {};
                        dirty = true;
                    }
                    if (hadPriorUsage || hadExpiredTimer) {
                        const rKey = recoveryBucketKey(prevResetMs ?? resetMs, nowMs);
                        if (entry.lastRecoveryNotifiedKey !== rKey) {
                            entry.lastRecoveryNotifiedKey = rKey;
                            entry.recoveryBannerPending = true;
                            entry.recoveryKind = 'live-100';
                            entry.recoveryTriggeredAtMs = nowMs;
                            entry.recoveryNotifiedBySurface = { [params.surface]: rKey };
                            dirty = true;
                            recoveryNotices.push({
                                alertKey,
                                stableAccountId: stableId,
                                network: obs.network,
                                networkLabel: entry.networkLabel,
                                recoveryKind: 'live-100',
                                recoveryKey: rKey,
                                weeklyResetAtMs: resetMs,
                                ...(entry.tier ? { tier: entry.tier } : {}),
                            });
                        } else if (
                            entry.recoveryBannerPending
                            && entry.recoveryNotifiedBySurface[params.surface] !== rKey
                        ) {
                            // Allow each surface (e.g. IDE vs App) to display the unacknowledged recovery notice once
                            entry.recoveryNotifiedBySurface[params.surface] = rKey;
                            dirty = true;
                            recoveryNotices.push({
                                alertKey,
                                stableAccountId: stableId,
                                network: obs.network,
                                networkLabel: entry.networkLabel,
                                recoveryKind: entry.recoveryKind ?? 'live-100',
                                recoveryKey: rKey,
                                weeklyResetAtMs: resetMs,
                                ...(entry.tier ? { tier: entry.tier } : {}),
                            });
                        }
                    }
                    if (entry.lastWeeklyRemainingPct !== remPct) {
                        entry.lastWeeklyRemainingPct = remPct;
                        dirty = true;
                    }
                    entry.updatedAtMs = nowMs;
                } else if (remPct !== null) {
                    // Consumed weekly quota (< 99.5%)
                    if (entry.recoveryBannerPending) {
                        entry.recoveryBannerPending = false;
                        entry.recoveryKind = null;
                        entry.recoveryTriggeredAtMs = null;
                        dirty = true;
                    }
                    const nextStage = computeWeeklyAlertStage(remPct);
                    if (nextStage !== prevStage) {
                        entry.stage = nextStage;
                        if (nextStage === 'crit10' && prevStage !== 'crit10') {
                            // Escalating from warn30 -> crit10 re-arms notification cadence
                            entry.lastDropNotifiedBySurface = {};
                        }
                        dirty = true;
                    }
                    if (entry.lastWeeklyRemainingPct !== remPct) {
                        entry.lastWeeklyRemainingPct = remPct;
                        dirty = true;
                    }
                    entry.updatedAtMs = nowMs;

                    if (entry.stage !== 'none' && !isStageAcknowledged(entry.stage, entry.ackedStage)) {
                        const lastSurfaceTs = entry.lastDropNotifiedBySurface[params.surface] ?? 0;
                        const due = !lastSurfaceTs
                            || prevStage !== entry.stage
                            || nowMs - lastSurfaceTs >= WEEKLY_DROP_REPEAT_INTERVAL_MS;
                        if (due) {
                            entry.lastDropNotifiedBySurface[params.surface] = nowMs;
                            dirty = true;
                            dropNotices.push({
                                alertKey,
                                stableAccountId: stableId,
                                network: obs.network,
                                networkLabel: entry.networkLabel,
                                stage: entry.stage,
                                remainingPercent: remPct,
                                weeklyResetAtMs: entry.knownWeeklyResetAtMs,
                                ...(entry.tier ? { tier: entry.tier } : {}),
                            });
                        }
                    }
                }
            } else {
                // Cached (non-active) account seed: ignore cycles that were already settled/notified
                if (resetMs !== null && entry.lastRecoveryNotifiedKey === recoveryBucketKey(resetMs, nowMs)) {
                    continue;
                }
                if (!existed || (remPct !== null && (entry.lastWeeklyRemainingPct === null || remPct < entry.lastWeeklyRemainingPct))) {
                    if (remPct !== null) {
                        entry.lastWeeklyRemainingPct = remPct;
                        entry.stage = computeWeeklyAlertStage(remPct);
                        dirty = true;
                    }
                }
                if (resetMs !== null && (entry.knownWeeklyResetAtMs === null || resetMs > entry.knownWeeklyResetAtMs)) {
                    entry.knownWeeklyResetAtMs = resetMs;
                    dirty = true;
                }
                entry.updatedAtMs = nowMs;
            }
        }

        // Check ALL persisted / cached accounts whose known weekly timer expired while not live
        for (const [alertKey, entry] of Object.entries(state.entries)) {
            if (seenLiveKeys.has(alertKey)) { continue; }
            const resetMs = entry.knownWeeklyResetAtMs;
            const prevRem = entry.lastWeeklyRemainingPct;
            if (resetMs !== null && resetMs > 0 && nowMs >= resetMs && (prevRem === null || prevRem < 99.5)) {
                const rKey = recoveryBucketKey(resetMs, nowMs);
                entry.lastWeeklyRemainingPct = 100;
                entry.stage = 'none';
                entry.ackedStage = null;
                entry.ackedAtMs = null;
                entry.lastDropNotifiedBySurface = {};
                entry.knownWeeklyResetAtMs = null;
                entry.updatedAtMs = nowMs;
                dirty = true;

                if (entry.lastRecoveryNotifiedKey !== rKey) {
                    entry.lastRecoveryNotifiedKey = rKey;
                    entry.recoveryBannerPending = true;
                    entry.recoveryKind = 'cached-timer';
                    entry.recoveryTriggeredAtMs = nowMs;
                    entry.recoveryNotifiedBySurface = { [params.surface]: rKey };
                    recoveryNotices.push({
                        alertKey,
                        stableAccountId: entry.stableAccountId,
                        network: entry.network,
                        networkLabel: entry.networkLabel,
                        recoveryKind: 'cached-timer',
                        recoveryKey: rKey,
                        weeklyResetAtMs: resetMs,
                        ...(entry.tier ? { tier: entry.tier } : {}),
                    });
                }
            } else if (
                entry.recoveryBannerPending
                && entry.recoveryTriggeredAtMs !== null
                && nowMs - entry.recoveryTriggeredAtMs <= RECOVERY_BANNER_MAX_AGE_MS
                && entry.lastRecoveryNotifiedKey
                && entry.recoveryNotifiedBySurface[params.surface] !== entry.lastRecoveryNotifiedKey
            ) {
                entry.recoveryNotifiedBySurface[params.surface] = entry.lastRecoveryNotifiedKey;
                dirty = true;
                recoveryNotices.push({
                    alertKey,
                    stableAccountId: entry.stableAccountId,
                    network: entry.network,
                    networkLabel: entry.networkLabel,
                    recoveryKind: entry.recoveryKind ?? 'cached-timer',
                    recoveryKey: entry.lastRecoveryNotifiedKey,
                    weeklyResetAtMs: entry.knownWeeklyResetAtMs,
                    ...(entry.tier ? { tier: entry.tier } : {}),
                });
            }
        }

        if (dirty) {
            writeAlertsStateAtomic(filePath, state);
        }

        const activeAlerts = buildActiveAlertBannerItems(state, identityMap, liveAccountIds, nowMs, privacyMasked);
        return {
            lockContended: false,
            dropNotices,
            recoveryNotices,
            activeAlerts,
        };
    } catch {
        return { lockContended: false, dropNotices: [], recoveryNotices: [], activeAlerts: [] };
    } finally {
        try { fs.unlinkSync(lockPath); } catch { /* ignore */ }
    }
}

/**
 * Acknowledge a drop or recovery alert across ALL windows & surfaces.
 * For drop alerts, records `ackedStage` so 4h repeats stop until 100% recovery or <=10% drop.
 */
export function acknowledgeQuotaAlert(params: {
    stateDir: string;
    alertKey: string;
    stage?: AckableQuotaAlertStage;
    nowMs?: number;
}): boolean {
    const nowMs = params.nowMs ?? Date.now();
    const cleanKey = (params.alertKey || '').trim();
    if (!params.stateDir || !cleanKey) { return false; }
    const filePath = path.join(params.stateDir, QUOTA_ALERTS_STATE_FILE);
    const lockPath = path.join(params.stateDir, QUOTA_ALERTS_LOCK_FILE);
    if (!tryAcquireAlertLock(lockPath, nowMs)) { return false; }

    try {
        const state = readAlertsState(filePath);
        const entry = state.entries[cleanKey];
        if (!entry) { return false; }

        let changed = false;
        if (entry.recoveryBannerPending) {
            entry.recoveryBannerPending = false;
            changed = true;
        }
        const ackTarget = params.stage ?? (entry.stage !== 'none' ? entry.stage : null);
        if (ackTarget && !isStageAcknowledged(ackTarget, entry.ackedStage)) {
            entry.ackedStage = ackTarget;
            entry.ackedAtMs = nowMs;
            changed = true;
        }
        if (changed) {
            entry.updatedAtMs = nowMs;
            writeAlertsStateAtomic(filePath, state);
        }
        return changed;
    } catch {
        return false;
    } finally {
        try { fs.unlinkSync(lockPath); } catch { /* ignore */ }
    }
}

/**
 * Read active unacknowledged quota alerts without mutating claim state.
 */
export function readActiveQuotaAlertBanners(params: {
    stateDir: string;
    identityMap?: ReadonlyMap<string, AccountIdentityRecord>;
    liveAccountIds?: ReadonlySet<string>;
    privacyMasked?: boolean;
    nowMs?: number;
}): ActiveQuotaAlertBannerItem[] {
    if (!params.stateDir) { return []; }
    const state = readAlertsState(path.join(params.stateDir, QUOTA_ALERTS_STATE_FILE));
    return buildActiveAlertBannerItems(
        state,
        params.identityMap ?? new Map(),
        params.liveAccountIds ?? new Set(),
        params.nowMs ?? Date.now(),
        Boolean(params.privacyMasked),
    );
}

/**
 * Format a clear per-network, per-account drop notification string.
 */
export function formatQuotaDropNotificationMessage(
    notice: ClaimedQuotaDropNotice,
    identityMap: ReadonlyMap<string, AccountIdentityRecord>,
): string {
    const accountLabel = resolveAlertAccountLabel(notice.stableAccountId, identityMap, {
        privacyMasked: false,
        tier: notice.tier,
    });
    const pctStr = Math.round(notice.remainingPercent).toString();
    const thresholdTag = notice.stage === 'crit10' ? '≤10%' : '≤30%';
    const icon = notice.stage === 'crit10' ? '🚨' : '⚠';
    return `${icon} ${notice.networkLabel} · ${accountLabel}: weekly limit dropped to ${pctStr}% (${thresholdTag}).`;
}

/**
 * Format a clear per-network, per-account weekly recovery notification string.
 */
export function formatQuotaRecoveryNotificationMessage(
    notice: ClaimedQuotaRecoveryNotice,
    identityMap: ReadonlyMap<string, AccountIdentityRecord>,
): string {
    const accountLabel = resolveAlertAccountLabel(notice.stableAccountId, identityMap, {
        privacyMasked: false,
        tier: notice.tier,
    });
    if (notice.recoveryKind === 'cached-timer') {
        return `✅ ${notice.networkLabel} · ${accountLabel}: known weekly limit timer expired — ready to switch/re-login.`;
    }
    return `✅ ${notice.networkLabel} · ${accountLabel}: weekly limit recovered to 100%.`;
}

export interface CollectAlertObservationsInput {
    activeEmail?: string | null;
    activeName?: string | null;
    activeTier?: string | null;
    isCustomModelActive?: boolean;
    quotaSummary?: {
        groups?: ReadonlyArray<{
            pool?: string;
            displayName?: string;
            weekly?: {
                remainingFraction?: number | null;
                resetAt?: number | null;
                resetTime?: string | null;
            } | null;
        }>;
    } | null;
    externalProviders?: {
        codex?: {
            enabled?: boolean;
            available?: boolean;
            accountIdentity?: { email?: string; name?: string; planType?: string } | null;
            quota?: {
                planType?: string | null;
                weekly?: { remainingPercent?: number | null; resetAtMs?: number | null } | null;
            } | null;
        } | null;
        claudeCode?: {
            enabled?: boolean;
            available?: boolean;
            accountIdentity?: { email?: string; name?: string; planType?: string } | null;
            quota?: {
                planType?: string | null;
                weekly?: { remainingPercent?: number | null; resetAtMs?: number | null } | null;
            } | null;
        } | null;
    } | null;
    accountSnapshots?: Iterable<{
        email: string;
        name?: string;
        planName?: string;
        tierName?: string;
        isActive?: boolean;
        provider?: string;
        weeklyPools?: ReadonlyArray<{
            pool?: string;
            label?: string;
            resetTime?: string;
            resetAtMs?: number | null;
            remainingPercent?: number | null;
        }>;
        resetPools?: ReadonlyArray<{
            pool?: string;
            resetTime?: string;
            modelLabels?: string[];
            hasUsage?: boolean;
            remainingPercent?: number;
        }>;
    }>;
    identityMap?: ReadonlyMap<string, AccountIdentityRecord>;
    resolveStableAccountId: (email: string) => string;
}

function parseIsoMs(raw: string | null | undefined): number | null {
    if (!raw || typeof raw !== 'string') { return null; }
    const ms = Date.parse(raw);
    return Number.isFinite(ms) && ms > 0 ? ms : null;
}

/**
 * Normalize live Antigravity weekly pools, external AI CLIs (Claude Code / Codex),
 * and cached account weekly timers into uniform `QuotaAlertObservation[]` + merged identity map.
 */
export function collectQuotaAlertObservations(input: CollectAlertObservationsInput): {
    observations: QuotaAlertObservation[];
    identityMap: Map<string, AccountIdentityRecord>;
    liveAccountIds: Set<string>;
} {
    const observations: QuotaAlertObservation[] = [];
    const identityMap = new Map<string, AccountIdentityRecord>(input.identityMap ?? []);
    const liveAccountIds = new Set<string>();

    const activeEmail = (input.activeEmail || '').trim();
    const activeName = (input.activeName || '').trim();
    const activeTier = (input.activeTier || '').trim();
    if (activeEmail && !input.isCustomModelActive && input.quotaSummary?.groups?.length) {
        const stableId = input.resolveStableAccountId(activeEmail);
        if (stableId && !stableId.includes('@')) {
            liveAccountIds.add(stableId);
            if (!isHashedAccountId(activeEmail)) {
                const prev = identityMap.get(stableId);
                identityMap.set(stableId, { email: activeEmail, name: activeName || prev?.name || '' });
            }
            for (const g of input.quotaSummary.groups) {
                const wk = g?.weekly;
                if (!wk) { continue; }
                const remFrac = typeof wk.remainingFraction === 'number' && Number.isFinite(wk.remainingFraction)
                    ? wk.remainingFraction
                    : null;
                const resetAtMs = typeof wk.resetAt === 'number' && Number.isFinite(wk.resetAt) && wk.resetAt > 0
                    ? wk.resetAt
                    : parseIsoMs(wk.resetTime);
                if (remFrac === null && resetAtMs === null) { continue; }
                const isGemini = g.pool === 'gemini' || /gemini/i.test(g.displayName || '');
                const network: QuotaAlertNetwork = isGemini ? 'antigravity-gemini' : 'antigravity-claude';
                const networkLabel = isGemini ? 'Gemini (Antigravity)' : 'Claude / GPT (Antigravity)';
                observations.push({
                    stableAccountId: stableId,
                    network,
                    networkLabel,
                    isLive: true,
                    weeklyRemainingPercent: remFrac !== null ? Math.max(0, Math.min(100, remFrac * 100)) : null,
                    weeklyResetAtMs: resetAtMs,
                    ...(activeTier ? { tier: activeTier } : {}),
                });
            }
        }
    }

    const pushExternal = (
        provider: 'claude-code' | 'codex',
        networkLabel: string,
        agg: NonNullable<CollectAlertObservationsInput['externalProviders']>['claudeCode'],
    ) => {
        if (!agg || agg.enabled === false) { return; }
        const wk = agg.quota?.weekly;
        if (!wk) { return; }
        const remPct = typeof wk.remainingPercent === 'number' && Number.isFinite(wk.remainingPercent)
            ? Math.max(0, Math.min(100, wk.remainingPercent))
            : null;
        const resetAtMs = typeof wk.resetAtMs === 'number' && Number.isFinite(wk.resetAtMs) && wk.resetAtMs > 0
            ? wk.resetAtMs
            : null;
        if (remPct === null && resetAtMs === null) { return; }

        const idEmail = (agg.accountIdentity?.email || '').trim();
        const idName = (agg.accountIdentity?.name || '').trim();
        const tier = (agg.quota?.planType || agg.accountIdentity?.planType || '').trim();
        const stableId = toZeroPiiAccountKey(idEmail || provider, provider);
        liveAccountIds.add(stableId);
        if (idEmail || idName) {
            identityMap.set(stableId, { email: idEmail, name: idName });
        }
        observations.push({
            stableAccountId: stableId,
            network: provider,
            networkLabel,
            isLive: true,
            weeklyRemainingPercent: remPct,
            weeklyResetAtMs: resetAtMs,
            ...(tier ? { tier } : {}),
        });
    };

    pushExternal('claude-code', 'Claude Code', input.externalProviders?.claudeCode);
    pushExternal('codex', 'Codex (ChatGPT)', input.externalProviders?.codex);

    if (input.accountSnapshots) {
        for (const snap of input.accountSnapshots) {
            if (!snap || snap.isActive) { continue; }
            if (snap.provider === 'claude-code' || snap.provider === 'codex') { continue; }
            const stableId = input.resolveStableAccountId(snap.email);
            if (!stableId || stableId.includes('@')) { continue; }
            if (snap.email && !isHashedAccountId(snap.email)) {
                const prev = identityMap.get(stableId);
                identityMap.set(stableId, {
                    email: snap.email,
                    name: (snap.name || '').trim() || prev?.name || '',
                });
            }
            const tier = (snap.tierName || snap.planName || '').trim();
            const seenCachedNets = new Set<QuotaAlertNetwork>();
            for (const wp of snap.weeklyPools || []) {
                const isGemini = wp.pool === 'gemini' || /gemini/i.test(wp.label || '');
                const network: QuotaAlertNetwork = isGemini ? 'antigravity-gemini' : 'antigravity-claude';
                if (seenCachedNets.has(network)) { continue; }
                const resetAtMs = typeof wp.resetAtMs === 'number' && Number.isFinite(wp.resetAtMs) && wp.resetAtMs > 0
                    ? wp.resetAtMs
                    : parseIsoMs(wp.resetTime);
                const remPct = typeof wp.remainingPercent === 'number' && Number.isFinite(wp.remainingPercent)
                    ? Math.max(0, Math.min(100, wp.remainingPercent))
                    : null;
                if (resetAtMs === null && remPct === null) { continue; }
                seenCachedNets.add(network);
                observations.push({
                    stableAccountId: stableId,
                    network,
                    networkLabel: isGemini ? 'Gemini (Antigravity)' : 'Claude / GPT (Antigravity)',
                    isLive: false,
                    weeklyRemainingPercent: remPct,
                    weeklyResetAtMs: resetAtMs,
                    ...(tier ? { tier } : {}),
                });
            }
        }
    }

    return { observations, identityMap, liveAccountIds };
}

export function extractWeeklyPoolsFromSummary(
    summary: CollectAlertObservationsInput['quotaSummary'],
): Array<{
    pool: string;
    label: string;
    resetTime: string;
    resetAtMs?: number;
    remainingPercent?: number;
}> | undefined {
    const groups = summary?.groups;
    if (!groups || groups.length === 0) { return undefined; }
    const out: Array<{
        pool: string;
        label: string;
        resetTime: string;
        resetAtMs?: number;
        remainingPercent?: number;
    }> = [];
    for (const g of groups) {
        const wk = g?.weekly;
        if (!wk) { continue; }
        const resetAtMs = typeof wk.resetAt === 'number' && Number.isFinite(wk.resetAt) && wk.resetAt > 0
            ? wk.resetAt
            : parseIsoMs(wk.resetTime);
        const remFrac = typeof wk.remainingFraction === 'number' && Number.isFinite(wk.remainingFraction)
            ? Math.max(0, Math.min(1, wk.remainingFraction))
            : null;
        if (resetAtMs === null && remFrac === null) { continue; }
        const pool = g.pool || (/gemini/i.test(g.displayName || '') ? 'gemini' : 'premium');
        const label = g.displayName || (pool === 'gemini' ? 'Gemini Models' : 'Claude and GPT models');
        const resetTime = (typeof wk.resetTime === 'string' && wk.resetTime.trim())
            ? wk.resetTime.trim()
            : (resetAtMs !== null ? new Date(resetAtMs).toISOString() : '');
        out.push({
            pool,
            label,
            resetTime,
            ...(resetAtMs !== null ? { resetAtMs } : {}),
            ...(remFrac !== null ? { remainingPercent: Math.round(remFrac * 1000) / 10 } : {}),
        });
    }
    return out.length > 0 ? out : undefined;
}
