import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { readInstallationKey } from './sharded-json-store';
import { isHashedAccountId, type AccountIdentityRecord } from './quota-reset-notification';
import type { AccountSnapshot } from '../webview-account-popover';

export const ACCOUNT_IDENTITY_VAULT_FILE = 'account-identities.enc';
const VAULT_LOCK_FILE = 'account-identities.lock';
const VAULT_LOCK_STALE_MS = 5_000;
const VAULT_KEY_DOMAIN = 'anticlaudex-identity-vault-v1';

interface EncryptedVaultEnvelope {
    v: 1;
    iv: string;
    tag: string;
    data: string;
}

function deriveVaultKey(stateDir: string, keyDir?: string): Buffer | null {
    if (!stateDir) { return null; }
    const candidates = [
        ...(keyDir ? [keyDir] : []),
        stateDir,
        path.join(stateDir, 'telemetry-v2'),
    ];
    for (const dir of candidates) {
        try {
            const master = readInstallationKey(dir);
            return crypto.createHmac('sha256', master).update(VAULT_KEY_DOMAIN).digest();
        } catch {
            // Try next candidate location
        }
    }
    return null;
}

function parseIdentityPayload(rawJson: string): Map<string, AccountIdentityRecord> {
    const out = new Map<string, AccountIdentityRecord>();
    try {
        const parsed = JSON.parse(rawJson) as Record<string, unknown>;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) { return out; }
        for (const [acctId, val] of Object.entries(parsed)) {
            if (!acctId || !val || typeof val !== 'object' || Array.isArray(val)) { continue; }
            const rec = val as Record<string, unknown>;
            const email = typeof rec.email === 'string' ? rec.email.trim() : '';
            const name = typeof rec.name === 'string' ? rec.name.trim() : '';
            if (email && !isHashedAccountId(email)) {
                out.set(acctId, { email, name });
            }
        }
    } catch {
        // Corrupt payload returns empty map rather than throwing
    }
    return out;
}

function decryptVaultFile(filePath: string, key: Buffer): Map<string, AccountIdentityRecord> {
    try {
        if (!fs.existsSync(filePath)) { return new Map(); }
        const st = fs.statSync(filePath);
        if (!st.isFile() || st.size <= 0 || st.size > 512 * 1024) { return new Map(); }
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Partial<EncryptedVaultEnvelope>;
        if (
            parsed?.v !== 1
            || typeof parsed.iv !== 'string'
            || typeof parsed.tag !== 'string'
            || typeof parsed.data !== 'string'
        ) {
            return new Map();
        }
        const iv = Buffer.from(parsed.iv, 'base64');
        const tag = Buffer.from(parsed.tag, 'base64');
        const ciphertext = Buffer.from(parsed.data, 'base64');
        if (iv.length !== 12 || tag.length !== 16 || ciphertext.length === 0) {
            return new Map();
        }
        const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
        decipher.setAuthTag(tag);
        const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
        return parseIdentityPayload(plain);
    } catch {
        return new Map();
    }
}

function encryptVaultPayload(records: ReadonlyMap<string, AccountIdentityRecord>, key: Buffer): string {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const plain = JSON.stringify(Object.fromEntries(records.entries()));
    const ciphertext = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    const envelope: EncryptedVaultEnvelope = {
        v: 1,
        iv: iv.toString('base64'),
        tag: tag.toString('base64'),
        data: ciphertext.toString('base64'),
    };
    return JSON.stringify(envelope);
}

function tryAcquireVaultLock(lockPath: string, nowMs = Date.now()): boolean {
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
                if (nowMs - st.mtimeMs >= VAULT_LOCK_STALE_MS) {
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

function writeVaultAtomic(filePath: string, content: string): void {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmpPath = `${filePath}.tmp.${process.pid}.${crypto.randomUUID()}`;
    try {
        fs.writeFileSync(tmpPath, content, { encoding: 'utf8', mode: 0o600 });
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
 * Load encrypted account identity mappings (`acct-<hmac>` -> `{ email, name }`)
 * from `stateDir/account-identities.enc` using the installation master key.
 */
export function loadAccountIdentityVault(stateDir: string, keyDir?: string): Map<string, AccountIdentityRecord> {
    const key = deriveVaultKey(stateDir, keyDir);
    if (!key) { return new Map(); }
    return decryptVaultFile(path.join(stateDir, ACCOUNT_IDENTITY_VAULT_FILE), key);
}

/**
 * Persist an account identity record into `stateDir/account-identities.enc`.
 * Uses AES-256-GCM ciphertext so zero plaintext emails are stored on disk.
 */
export function saveAccountIdentityToVault(
    stateDir: string,
    accountId: string,
    record: AccountIdentityRecord,
    nowMs = Date.now(),
    keyDir?: string,
): boolean {
    const cleanId = (accountId || '').trim();
    const cleanEmail = (record?.email || '').trim();
    const cleanName = (record?.name || '').trim();
    if (!stateDir || !cleanId || !cleanEmail || isHashedAccountId(cleanEmail)) {
        return false;
    }
    const key = deriveVaultKey(stateDir, keyDir);
    if (!key) { return false; }

    const filePath = path.join(stateDir, ACCOUNT_IDENTITY_VAULT_FILE);
    const lockPath = path.join(stateDir, VAULT_LOCK_FILE);
    if (!tryAcquireVaultLock(lockPath, nowMs)) {
        return false;
    }
    try {
        const current = decryptVaultFile(filePath, key);
        const existing = current.get(cleanId);
        const nextName = cleanName || existing?.name || '';
        if (existing && existing.email === cleanEmail && existing.name === nextName) {
            return true;
        }
        current.set(cleanId, { email: cleanEmail, name: nextName });
        writeVaultAtomic(filePath, encryptVaultPayload(current, key));
        return true;
    } catch {
        return false;
    } finally {
        try { fs.unlinkSync(lockPath); } catch { /* ignore */ }
    }
}

/**
 * Batch-merge a map of account identity records into `stateDir/account-identities.enc`.
 */
export function syncAccountIdentitiesToVault(
    stateDir: string,
    entries: ReadonlyMap<string, AccountIdentityRecord> | Readonly<Record<string, AccountIdentityRecord>>,
    nowMs = Date.now(),
    keyDir?: string,
): boolean {
    if (!stateDir) { return false; }
    const key = deriveVaultKey(stateDir, keyDir);
    if (!key) { return false; }
    const pairs = entries instanceof Map ? [...entries.entries()] : Object.entries(entries);
    if (pairs.length === 0) { return true; }

    const filePath = path.join(stateDir, ACCOUNT_IDENTITY_VAULT_FILE);
    const lockPath = path.join(stateDir, VAULT_LOCK_FILE);
    if (!tryAcquireVaultLock(lockPath, nowMs)) { return false; }
    try {
        const current = decryptVaultFile(filePath, key);
        let dirty = false;
        for (const [acctId, rec] of pairs) {
            const cleanId = (acctId || '').trim();
            const cleanEmail = (rec?.email || '').trim();
            const cleanName = (rec?.name || '').trim();
            if (!cleanId || !cleanEmail || isHashedAccountId(cleanEmail)) { continue; }
            const existing = current.get(cleanId);
            const nextName = cleanName || existing?.name || '';
            if (!existing || existing.email !== cleanEmail || existing.name !== nextName) {
                current.set(cleanId, { email: cleanEmail, name: nextName });
                dirty = true;
            }
        }
        if (dirty) {
            writeVaultAtomic(filePath, encryptVaultPayload(current, key));
        }
        return true;
    } catch {
        return false;
    } finally {
        try { fs.unlinkSync(lockPath); } catch { /* ignore */ }
    }
}

/**
 * Hydrate in-memory `accountSnapshots` keys (`acct-<hmac>` -> real `email`) and display names
 * from an identity map (combining vault + IDE SecretStorage). Mutates `snapshots` in place cleanly.
 */
export function hydrateAccountSnapshotIdentities(
    snapshots: Map<string, AccountSnapshot>,
    identityMap: ReadonlyMap<string, AccountIdentityRecord>,
    resolveHmacId?: (email: string) => string | null,
    billingDaysMap?: Record<string, number>,
): boolean {
    let changed = false;
    for (const [key, snap] of [...snapshots.entries()]) {
        if (isHashedAccountId(key)) {
            const rec = identityMap.get(key);
            if (!rec) { continue; }
            if (!snapshots.has(rec.email)) {
                snapshots.delete(key);
                snapshots.set(rec.email, {
                    ...snap,
                    email: rec.email,
                    name: rec.name || snap.name,
                });
                changed = true;
            }
            if (billingDaysMap && Object.hasOwn(billingDaysMap, key) && !Object.hasOwn(billingDaysMap, rec.email)) {
                billingDaysMap[rec.email] = billingDaysMap[key];
                delete billingDaysMap[key];
                changed = true;
            }
        } else if (!snap.name && resolveHmacId) {
            const acctId = resolveHmacId(key);
            const rec = acctId ? identityMap.get(acctId) : undefined;
            if (rec?.name) {
                snapshots.set(key, { ...snap, name: rec.name });
                changed = true;
            }
        }
    }
    return changed;
}
