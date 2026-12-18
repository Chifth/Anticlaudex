import * as fs from 'node:fs';
import * as path from 'node:path';
import { formatAccountDisplayLabel, isHashedAccountId } from './v2-state-projection';

export interface AccountIdentityRecord {
    email: string;
    name: string;
}

export interface PersistedQuotaResetNotifyState {
    version: 1;
    lastToastDate: string;
    notifiedKeys: string[];
}

export interface ClaimDailyNotifyParams {
    stateDir: string;
    todayDateKey: string;
    candidateKeys: readonly string[];
    nowMs?: number;
}

export interface ClaimDailyNotifyResult {
    shouldNotify: boolean;
    claimedKeys: string[];
    lockContended?: boolean;
}

export interface AccountResetNoticeCandidate {
    kind: 'account';
    accountKey: string;
    displayLabel: string;
    modelLabels: string[];
}

export interface ExternalResetNoticeCandidate {
    kind: 'external';
    providerLabel: string;
    window: '5h' | '7d';
}

export type ResetNoticeCandidate = AccountResetNoticeCandidate | ExternalResetNoticeCandidate;

const NOTIFY_FILE = 'quota-reset-notify.json';
const NOTIFY_LOCK_FILE = 'quota-reset-notify.lock';
const STALE_LOCK_MS = 10_000;
const MAX_NOTIFIED_KEYS = 500;

/**
 * Resolve a human-readable Google account label + subscription tier for notifications
 * and unmasked displays, falling back to `Account #xxxx` instead of raw 64-char HMACs.
 */
export function formatAccountNotificationLabel(
    snap: { email?: string; name?: string; planName?: string; tierName?: string },
    identityMap?: ReadonlyMap<string, AccountIdentityRecord>,
): { label: string; tier: string; resolvedEmail: string; resolvedName: string } {
    const rawEmail = (snap.email || '').trim();
    const lookup = identityMap?.get(rawEmail) ?? identityMap?.get(rawEmail.toLowerCase());
    const resolvedEmail = rawEmail && !isHashedAccountId(rawEmail)
        ? rawEmail
        : (lookup?.email || '').trim();
    const resolvedName = (snap.name || lookup?.name || '').trim();

    let base: string;
    if (resolvedEmail) {
        base = resolvedName && resolvedName.toLowerCase() !== resolvedEmail.toLowerCase()
            ? `${resolvedName} (${resolvedEmail})`
            : resolvedEmail;
    } else if (rawEmail && isHashedAccountId(rawEmail)) {
        base = formatAccountDisplayLabel(rawEmail);
    } else {
        base = resolvedName || rawEmail || 'Account';
    }

    const tier = (snap.tierName || snap.planName || '').trim();
    const label = tier ? `${base} [${tier}]` : base;
    return { label, tier, resolvedEmail, resolvedName };
}

function readNotifyState(filePath: string): PersistedQuotaResetNotifyState {
    try {
        if (!fs.existsSync(filePath)) {
            return { version: 1, lastToastDate: '', notifiedKeys: [] };
        }
        const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Partial<PersistedQuotaResetNotifyState>;
        const lastToastDate = typeof raw.lastToastDate === 'string' ? raw.lastToastDate : '';
        const notifiedKeys = Array.isArray(raw.notifiedKeys)
            ? raw.notifiedKeys.filter((k): k is string => typeof k === 'string' && k.length > 0).slice(-MAX_NOTIFIED_KEYS)
            : [];
        return { version: 1, lastToastDate, notifiedKeys };
    } catch {
        return { version: 1, lastToastDate: '', notifiedKeys: [] };
    }
}

function writeNotifyStateAtomic(filePath: string, state: PersistedQuotaResetNotifyState): void {
    const dir = path.dirname(filePath);
    fs.mkdirSync(dir, { recursive: true });
    const tmpPath = path.join(dir, `${NOTIFY_FILE}.${process.pid}.${Date.now()}.tmp`);
    const payload: PersistedQuotaResetNotifyState = {
        version: 1,
        lastToastDate: state.lastToastDate,
        notifiedKeys: state.notifiedKeys.slice(-MAX_NOTIFIED_KEYS),
    };
    fs.writeFileSync(tmpPath, JSON.stringify(payload), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmpPath, filePath);
}

function tryAcquireLock(lockPath: string, nowMs: number): boolean {
    fs.mkdirSync(path.dirname(lockPath), { recursive: true });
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
            const code = (err as NodeJS.ErrnoException)?.code;
            if (code !== 'EEXIST') { return false; }
            try {
                const st = fs.statSync(lockPath);
                if (nowMs - st.mtimeMs >= STALE_LOCK_MS) {
                    fs.unlinkSync(lockPath);
                    continue;
                }
            } catch {
                // Lock disappeared between EEXIST and stat; retry once
                continue;
            }
            return false;
        }
    }
    return false;
}

/**
 * Atomically claim at most one quota-reset toast notification per local calendar day
 * across all IDE windows sharing `stateDir`. Keys persisted on disk must be Zero-PII.
 */
export function claimDailyQuotaResetNotification(params: ClaimDailyNotifyParams): ClaimDailyNotifyResult {
    const uniqueCandidates = [...new Set(params.candidateKeys.filter(Boolean))];
    if (uniqueCandidates.length === 0 || !params.stateDir) {
        return { shouldNotify: false, claimedKeys: [] };
    }
    const nowMs = params.nowMs ?? Date.now();
    const stateFile = path.join(params.stateDir, NOTIFY_FILE);
    const lockFile = path.join(params.stateDir, NOTIFY_LOCK_FILE);

    if (!tryAcquireLock(lockFile, nowMs)) {
        return { shouldNotify: false, claimedKeys: [], lockContended: true };
    }

    try {
        const state = readNotifyState(stateFile);
        const seen = new Set(state.notifiedKeys);
        const freshKeys = uniqueCandidates.filter(k => !seen.has(k));
        if (freshKeys.length === 0) {
            return { shouldNotify: false, claimedKeys: [] };
        }

        const alreadyShownToday = state.lastToastDate === params.todayDateKey;
        const mergedKeys = [...state.notifiedKeys, ...freshKeys].slice(-MAX_NOTIFIED_KEYS);
        writeNotifyStateAtomic(stateFile, {
            version: 1,
            lastToastDate: alreadyShownToday ? state.lastToastDate : params.todayDateKey,
            notifiedKeys: mergedKeys,
        });

        if (alreadyShownToday) {
            return { shouldNotify: false, claimedKeys: [] };
        }
        return { shouldNotify: true, claimedKeys: freshKeys };
    } catch {
        return { shouldNotify: false, claimedKeys: [] };
    } finally {
        try { fs.unlinkSync(lockFile); } catch { /* ignore */ }
    }
}

/**
 * Aggregate 1+ reset candidates (multiple pools and/or accounts) into a single
 * concise daily notification message.
 */
export function buildDailyQuotaResetNotificationMessage(
    candidates: readonly ResetNoticeCandidate[],
    tBi: (en: string, zh: string) => string,
): string | null {
    if (candidates.length === 0) { return null; }

    const accountGroups = new Map<string, { displayLabel: string; models: string[]; modelSeen: Set<string> }>();
    const externalGroups = new Map<string, { providerLabel: string; windows: Set<'5h' | '7d'> }>();

    for (const item of candidates) {
        if (item.kind === 'account') {
            let grp = accountGroups.get(item.accountKey);
            if (!grp) {
                grp = { displayLabel: item.displayLabel, models: [], modelSeen: new Set() };
                accountGroups.set(item.accountKey, grp);
            }
            for (const m of item.modelLabels) {
                if (m && !grp.modelSeen.has(m)) {
                    grp.modelSeen.add(m);
                    grp.models.push(m);
                }
            }
        } else {
            let grp = externalGroups.get(item.providerLabel);
            if (!grp) {
                grp = { providerLabel: item.providerLabel, windows: new Set() };
                externalGroups.set(item.providerLabel, grp);
            }
            grp.windows.add(item.window);
        }
    }

    const acctList = [...accountGroups.values()];
    const extList = [...externalGroups.values()];
    const totalSources = acctList.length + extList.length;

    if (acctList.length === 1 && extList.length === 0) {
        const only = acctList[0];
        const shown = only.models.slice(0, 3).join(', ');
        const extra = only.models.length > 3 ? ` +${only.models.length - 3}` : '';
        return tBi(
            `✅ ${only.displayLabel}: ${shown}${extra} quota has reset. You can switch to this account now.`,
            `✅ ${only.displayLabel}: ${shown}${extra} 配额已重置，可以切换到该账号了。`,
        );
    }

    if (acctList.length === 0 && extList.length === 1) {
        const only = extList[0];
        const wins = [...only.windows]
            .map(w => (w === '7d' ? tBi('weekly (7d)', '每周 (7d)') : '5h'))
            .join(' & ');
        return tBi(
            `✅ ${only.providerLabel}: ${wins} quota has reset.`,
            `✅ ${only.providerLabel}: ${wins} 配额已重置。`,
        );
    }

    const labels: string[] = [
        ...acctList.map(a => a.displayLabel),
        ...extList.map(e => `${e.providerLabel} (${[...e.windows].join('/')})`),
    ];
    const shown = labels.slice(0, 3).join(', ');
    const extra = labels.length > 3 ? ` +${labels.length - 3}` : '';
    return tBi(
        `✅ Quota has reset for ${totalSources} accounts (${shown}${extra}). Open Account Panel for details.`,
        `✅ ${totalSources} 个账号配额已重置（${shown}${extra}），可打开账号面板查看详情。`,
    );
}
