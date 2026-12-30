// ─── Fast Incremental Generation-Addressed Sharded Store (Zero Subprocess) ──
// Consolidates sharded-json-store.ts + pure-Node atomic IO + 3-way settings overlay.
// - ZERO PowerShell / C# Add-Type subprocesses (native handle.sync() + jittered rename + POSIX dir fsync).
// - ZERO monolithic per-commit recovery.g<N> full-store dumps: writes ONLY dirty shards
//   (<shard>.g<gen>.json) + manifest.g<gen>.json + manifest.prev.json + manifest.json + dual receipts,
//   retaining >=2 committed checkpoints and >=60s post-retirement grace for crash recovery.

import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as zlib from 'node:zlib';

export type Fence = () => Promise<void>;
export type JsonMap = Record<string, unknown>;

export const digest = (value: string | Buffer): string => crypto.createHash('sha256').update(value).digest('hex');
export const storageError = (code = 'ESTORAGEUNAVAILABLE'): Error => Object.assign(new Error(`Durable storage: ${code}`), { code });
export const object = (value: unknown): value is JsonMap => !!value && typeof value === 'object' && !Array.isArray(value);

export function readOptional(file: string): Buffer | null {
    try { return fs.readFileSync(file); } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') { return null; }
        throw error;
    }
}

export function parseLegacyBytes(bytes: Buffer): unknown {
    try {
        const source = new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^\uFEFF/, '');
        const parsed: unknown = JSON.parse(source);
        let offset = 0;
        const whitespace = () => { while (offset < source.length && /[\t\n\r ]/.test(source[offset])) { offset++; } };
        function stringEnd(): number {
            const start = offset++;
            while (source[offset] !== '"') { if (source[offset++] === '\\') { offset++; } }
            offset++;
            return start;
        }
        function scan(depth: number): void {
            if (depth > 256) { throw storageError(); }
            whitespace();
            const token = source[offset];
            if (token === '{' || token === '[') {
                const keys = new Set<string>();
                offset++;
                whitespace();
                while (source[offset] !== (token === '{' ? '}' : ']')) {
                    if (token === '{') {
                        const start = stringEnd();
                        const key: string = JSON.parse(source.slice(start, offset));
                        if (keys.has(key)) { throw storageError(); }
                        keys.add(key);
                        whitespace(); offset++;
                    }
                    scan(depth + 1); whitespace();
                    if (source[offset] === ',') { offset++; whitespace(); }
                }
                offset++;
            } else if (token === '"') { stringEnd(); } else {
                const start = offset;
                while (offset < source.length && !/[\s\]},]/.test(source[offset])) { offset++; }
                if (token === '-' || (token >= '0' && token <= '9')) {
                    const number = Number(source.slice(start, offset));
                    if (!Number.isFinite(number) || (Number.isInteger(number) && !Number.isSafeInteger(number))) { throw storageError(); }
                }
            }
        }
        scan(0);
        return parsed;
    } catch { throw storageError('EINVALIDSTATE'); }
}

export function syncDirectory(directory: string): void {
    if (process.platform === 'win32') { return; }
    let descriptor: number | undefined;
    try {
        descriptor = fs.openSync(directory, 'r');
        fs.fsyncSync(descriptor);
    } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        if (!['EINVAL', 'ENOTSUP', 'EISDIR', 'EPERM'].includes(code ?? '')) { throw error; }
    } finally {
        if (descriptor !== undefined) { fs.closeSync(descriptor); }
    }
}

export function privateDirectory(directory: string): void {
    try {
        const stat = fs.lstatSync(directory);
        if (!stat.isDirectory()) { throw storageError(); }
        return;
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') { throw error; }
    }
    fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
    if (!fs.lstatSync(directory).isDirectory()) { throw storageError(); }
    syncDirectory(path.dirname(directory));
}

export const namespaceIO = {
    async replace(source: string, target: string): Promise<void> {
        await fs.promises.rename(source, target);
    },
};

export async function publish(
    file: string,
    chunks: Iterable<string | Buffer>,
    fence: Fence,
    opts?: { syncParentDir?: boolean },
): Promise<void> {
    const temp = `${file}.tmp.${process.pid}.${crypto.randomUUID()}`;
    const mode = process.platform === 'win32' ? undefined : 0o600;
    const handle = await fs.promises.open(temp, 'wx', mode);
    try {
        try {
            for (const chunk of chunks) { await handle.writeFile(chunk); }
            await handle.sync();
        } finally { await handle.close(); }
        const delays = [15, 35, 80, 180, 400];
        for (let attempt = 0; ; attempt++) {
            await fence();
            try {
                await namespaceIO.replace(temp, file);
                break;
            } catch (error) {
                if (attempt >= delays.length || !['EPERM', 'EACCES', 'EBUSY'].includes((error as NodeJS.ErrnoException).code || '')) { throw error; }
                await new Promise(resolve => setTimeout(resolve, delays[attempt] + Math.random() * 8));
            }
        }
        if (process.platform !== 'win32' && opts?.syncParentDir !== false) {
            syncDirectory(path.dirname(file));
        }
    } finally {
        await fs.promises.rm(temp, { force: true });
    }
}

export function readInstallationKey(root: string): Buffer {
    const file = path.join(root, 'installation.key');
    const descriptor = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
    try {
        const stat = fs.fstatSync(descriptor);
        if (!stat.isFile() || stat.nlink !== 1 || stat.size !== 32
            || (process.platform !== 'win32' && (stat.mode & 0o077) !== 0)
            || (process.getuid && stat.uid !== process.getuid())) {
            throw storageError('EINSTALLATIONKEY');
        }
        return fs.readFileSync(descriptor);
    } finally { fs.closeSync(descriptor); }
}

export async function installationKey(root: string, fence: Fence): Promise<Buffer> {
    try { return readInstallationKey(root); } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') { throw error; }
    }
    if (fs.readdirSync(root).some(name => !name.startsWith('manifest.lock') && !/^installation\.key\.tmp\.\d+\.[a-f0-9-]{36}$/.test(name))) {
        throw storageError('EINSTALLATIONKEY');
    }
    const fresh = crypto.randomBytes(32);
    await publish(path.join(root, 'installation.key'), [fresh], fence);
    const installed = readInstallationKey(root);
    if (!crypto.timingSafeEqual(fresh, installed)) { throw storageError('EINSTALLATIONKEY'); }
    return installed;
}

export function canonical(value: unknown): string {
    if (Array.isArray(value)) { return `[${value.map(canonical).join(',')}]`; }
    if (!object(value)) { return JSON.stringify(value); }
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
}

export function utf16CodeUnitBytes(rawId: string): Buffer { return Buffer.from(rawId, 'utf16le'); }
export function encodeShardId(rawId: string): string {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(rawId)
        ? `uuid-${rawId}` : `u16-${digest(utf16CodeUnitBytes(rawId)).slice(0, 32)}`;
}

// ─── Tagged-Presence Per-Setting 3-Way Overlay (§2.1 Rule 3) ─────────────────

const settingGroups = ['appSettings', 'customModelPricing', 'languagePreference'] as const;
const owns = (map: JsonMap, key: string): boolean => Object.hasOwn(map, key) && map[key] !== undefined;
export const canonicalSettingSlotDigest = (map: JsonMap, key: string): string =>
    owns(map, key) ? `PRESENT:${digest(canonical(map[key]))}` : 'ABSENT';

function slots(global: JsonMap): JsonMap {
    const result: JsonMap = Object.create(null);
    for (const group of settingGroups) {
        if (!owns(global, group)) { continue; }
        const value = global[group];
        if (group !== 'languagePreference' && object(value)) {
            result[JSON.stringify([group])] = 'object';
            for (const [key, field] of Object.entries(value)) {
                // Only the fenced palette transaction owns this slot. Never
                // duplicate it in legacy merge bases or resolve it by mtime.
                if (group !== 'appSettings' || key !== 'paletteProfile') { result[JSON.stringify([group, key])] = field; }
            }
        } else { result[JSON.stringify([group])] = value; }
    }
    return result;
}

export function settingTouches(before: JsonMap, after: JsonMap, now: number): Map<string, number> {
    const base = slots(before);
    const local = slots(after);
    const changed = new Map<string, number>();
    for (const key of new Set([...Object.keys(base), ...Object.keys(local)])) {
        if (canonicalSettingSlotDigest(base, key) !== canonicalSettingSlotDigest(local, key)) { changed.set(key, now); }
    }
    return changed;
}

export function mergePendingSettings(disk: JsonMap, base: JsonMap, local: JsonMap, touches: Map<string, number>, diskTime: number): JsonMap {
    const overlay = buildOverlay(0, '', 0, base, local, null, 0, 0);
    overlay.fieldUpdatedAtMs = Object.fromEntries(touches);
    return applySettings(disk, disk, overlay, diskTime);
}

export interface Overlay {
    generation: number;
    lastObservedEnvelopeSha256: string;
    lastObservedWriterFence: number;
    perSettingMergeBase: JsonMap;
    perSettingBaseDigests: Record<string, string>;
    settings: JsonMap;
    fieldUpdatedAtMs: Record<string, number>;
    legacyWriterActiveUntilMs: number;
}

export function buildOverlay(
    generation: number,
    envelopeDigest: string,
    fence: number,
    disk: JsonMap,
    merged: JsonMap,
    previous: Overlay | null,
    legacyUntil: number,
    now: number,
): Overlay {
    const base = slots(disk);
    const settings = slots(merged);
    const all = new Set([...Object.keys(base), ...Object.keys(settings), ...Object.keys(previous?.settings ?? {})]);
    const times: Record<string, number> = Object.create(null);
    const digests: Record<string, string> = Object.create(null);
    for (const key of all) {
        digests[key] = canonicalSettingSlotDigest(base, key);
        times[key] = previous && canonicalSettingSlotDigest(previous.settings, key) === canonicalSettingSlotDigest(settings, key)
            ? previous.fieldUpdatedAtMs[key] ?? now : now;
    }
    return {
        generation,
        lastObservedEnvelopeSha256: envelopeDigest,
        lastObservedWriterFence: fence,
        perSettingMergeBase: base,
        perSettingBaseDigests: digests,
        settings,
        fieldUpdatedAtMs: times,
        legacyWriterActiveUntilMs: legacyUntil,
    };
}

export function unpackOverlay(bytes: Buffer | null): Overlay | null {
    if (!bytes) { return null; }
    const { checksum, ...data } = JSON.parse(bytes.toString('utf8'));
    if (!object(data) || digest(JSON.stringify(data)) !== checksum || !object(data.settings) || !object(data.fieldUpdatedAtMs)
        || !object(data.perSettingBaseDigests) || !object(data.perSettingMergeBase)) { throw storageError(); }
    return data as unknown as Overlay;
}

export function packOverlay(data: Overlay): string { return JSON.stringify({ ...data, checksum: digest(JSON.stringify(data)) }); }

export function applySettings(global: JsonMap, disk: JsonMap, overlay: Overlay, mtime: number): JsonMap {
    const diskSlots = slots(disk);
    const result = { ...global };
    for (const group of settingGroups) { delete result[group]; }
    const keys = new Set([...Object.keys(overlay.perSettingBaseDigests), ...Object.keys(diskSlots), ...Object.keys(overlay.settings)]);
    const chosen: JsonMap = Object.create(null);
    for (const key of keys) {
        const base = overlay.perSettingBaseDigests[key] ?? 'ABSENT';
        const local = canonicalSettingSlotDigest(overlay.settings, key);
        const remote = canonicalSettingSlotDigest(diskSlots, key);
        const fromOverlay = local !== base && (remote === base || (overlay.fieldUpdatedAtMs[key] ?? 0) >= mtime);
        const from = fromOverlay ? overlay.settings : diskSlots;
        if (owns(from, key)) { chosen[key] = from[key]; }
    }
    for (const group of settingGroups) {
        const key = JSON.stringify([group]);
        if (!owns(chosen, key)) { continue; }
        result[group] = chosen[key] !== 'object' || group === 'languagePreference' ? chosen[key] : Object.fromEntries(
            Object.entries(chosen).flatMap(([slot, value]) => {
                const fields = JSON.parse(slot);
                return fields[0] === group && fields.length === 2 ? [[fields[1], value]] : [];
            }),
        );
    }
    if (object(global.appSettings) && owns(global.appSettings, 'paletteProfile')) {
        result.appSettings = { ...(object(result.appSettings) ? result.appSettings : {}), paletteProfile: global.appSettings.paletteProfile };
    }
    return result;
}

// Two single-event timelines can each have a unique model or cascade while
// describing different steps. Prefer their projected event identities.
const ARRAY_IDENTITIES: ((row: JsonMap) => unknown)[] = [
    ...['id', 'email', 'activityId', 'model', 'cascadeId', 'stepFingerprint', 'name'].map(field => (row: JsonMap) => row[field]),
    // An archive has two nested timelines and no id of its own.
    row => object(row.summary) && Array.isArray(row.summary.recentSteps)
        && typeof row.startTime === 'string' && row.startTime && typeof row.endTime === 'string' && row.endTime
        ? canonical([row.startTime, row.endTime]) : undefined,
];

export function mergeLegacyDelta(committed: unknown, base: unknown, incoming: unknown): unknown {
    if (canonical(base) === canonical(incoming) || canonical(committed) === canonical(incoming)) { return committed; }
    if (canonical(base) === canonical(committed)) { return incoming; }
    if (committed === undefined) { return incoming; }
    if (incoming === undefined) { return committed; }
    if (object(committed) && object(incoming) && (base === undefined || object(base))) {
        const merged: JsonMap = {};
        for (const key of new Set([...Object.keys(committed), ...Object.keys(incoming)])) {
            if (key === '__proto__') { continue; }
            const value = mergeLegacyDelta(
                owns(committed, key) ? committed[key] : undefined,
                base && owns(base, key) ? base[key] : undefined,
                owns(incoming, key) ? incoming[key] : undefined,
            );
            if (value !== undefined) {
                Object.defineProperty(merged, key, { value, enumerable: true, configurable: true, writable: true });
            }
        }
        return merged;
    }
    if (Array.isArray(committed) && Array.isArray(incoming) && (base === undefined || Array.isArray(base))) {
        const [shorter, longer] = committed.length <= incoming.length ? [committed, incoming] : [incoming, committed];
        const prefix = (l: unknown[], r: unknown[]) => l.length <= r.length && l.every((v, i) => canonical(v) === canonical(r[i]));
        if ((!base || prefix(base, shorter)) && prefix(shorter, longer)) { return longer; }

        const present = [base, committed, incoming].filter((a): a is JsonMap[] => Array.isArray(a) && a.length > 0);
        const identity = present.length && present.every(a => a.every(object))
            ? ARRAY_IDENTITIES.find(getId => present.every(a => {
                const seen = new Set<string>();
                return a.every(row => {
                    const id = getId(row);
                    if (typeof id !== 'string' || !id.trim() || seen.has(id)) { return false; }
                    seen.add(id);
                    return true;
                });
            }))
            : undefined;
        if (identity) {
            const toMap = (a?: unknown[]) => new Map(((a as JsonMap[] | undefined) ?? []).map(x => [String(identity(x)), x]));
            const bMap = base ? toMap(base) : undefined, cMap = toMap(committed), iMap = toMap(incoming);
            const out: unknown[] = [];
            for (const id of new Set([...cMap.keys(), ...iMap.keys()])) {
                const cVal = cMap.get(id), iVal = iMap.get(id), bVal = bMap?.get(id);
                if (!cVal || !iVal) {
                    const lone = (cVal ?? iVal)!;
                    if (!bVal || canonical(bVal) !== canonical(lone)) { out.push(lone); }
                } else {
                    out.push(mergeLegacyDelta(cVal, bVal, iVal));
                }
            }
            return out;
        }

        const isPrim = (v: unknown) => v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean';
        if (committed.every(isPrim) && incoming.every(isPrim) && (!base || base.every(isPrim))) {
            const bSet = base ? new Set(base.map(canonical)) : null;
            const cSet = new Set(committed.map(canonical)), iSet = new Set(incoming.map(canonical)), seen = new Set<string>();
            return [...committed, ...incoming].filter(item => {
                const k = canonical(item);
                if (seen.has(k) || (bSet?.has(k) && (!cSet.has(k) || !iSet.has(k)))) { return false; }
                seen.add(k);
                return true;
            });
        }
        return committed;
    }
    return committed;
}

// ─── Incremental Generation-Addressed Sharded Store ──────────────────────────

export interface Projection { control: JsonMap; shards: JsonMap; rollback: JsonMap }
export interface Manifest {
    schemaVersion: 2;
    generationId: number;
    committedAtMs: number;
    sourceDigest: string;
    rollbackDigest: string;
    installationKeyDigest: string;
    overlay: Overlay;
    control: JsonMap;
    totals: JsonMap;
    shardPaths: Record<string, string>;
    shardDigests: Record<string, string>;
    retainedManifestRoots: number[];
}
export interface Receipt { generation: number; predecessor: string; primary: string; image: string; checksum: string }
export interface Generation { manifest: Manifest; shards: JsonMap; receipt: Receipt; primaryOK: boolean; imageOK: boolean }

export const DEFAULT_CHECKPOINT_STRIDE = 256;
export const DEFAULT_CHECKPOINT_TAIL_KEEP = 64;
export const DEFAULT_MAX_RECEIPT_UNLINKS_PER_RUN = 2048;
const hashPattern = /^[0-9a-f]{64}$/;
const streamNames = ['receipts-a', 'receipts-b'] as const;
const checkpointNames = ['checkpoint-a.json', 'checkpoint-b.json'] as const;
const archiveDirName = 'receipts-archive';
const archiveIndexFileName = 'index.json';
const archiveSegmentFilePattern = /^receipts-archive\/g([1-9]\d*)-g([1-9]\d*)\.ndjson\.gz$/;
const rootName = (generation: number) => `manifest.g${generation}.json`;
const legacyImageName = (generation: number) => `recovery.g${generation}`;

export interface ReceiptArchiveSegment {
    from: number;
    to: number;
    file: string;
    sha256: string;
    firstChecksum: string;
    lastChecksum: string;
}

export interface ReceiptArchiveIndex {
    indexVersion: 1;
    segments: ReceiptArchiveSegment[];
    checksum: string;
}

export interface ReceiptCheckpoint {
    checkpointVersion: 1 | 2;
    generation: number;
    predecessor: string;
    primary: string;
    image: string;
    checksum: string;
    prefixHash: string;
    installationKeyDigest: string;
    archiveIndexSha256?: string;
    receiptsCompactedThrough?: number;
    hmac: string;
    seal: string;
}

function stem(key: string): string {
    const logical = key.replace(/^telemetry-v2\//, '').replace(/\.json$/, '');
    if (logical.startsWith('conversations/')) { return `conversations/${encodeShardId(logical.slice(14))}`; }
    if (/^daily-archive\/\d{4}-\d{2}$/.test(logical) || /^(?:gm-accounting|activity-recent|quota-history|topology-edges|daily-ledger-active|conversations-index(?:\.p\d+)?)$/.test(logical)) {
        return logical;
    }
    return `records/${encodeShardId(key)}`;
}

export function rankedShardLocks(keys: string[]): string[] {
    const paths = new Map<string, number>();
    for (const key of keys) {
        const name = stem(key);
        const index = name.startsWith('conversations-index');
        paths.set(
            index ? 'conversations-index.lock' : `${name}.lock`,
            index ? 2 : name.startsWith('conversations/') ? 3 : name.startsWith('daily-archive/') ? 4 : 5,
        );
    }
    return [...paths]
        .sort(([left, leftRank], [right, rightRank]) => leftRank - rightRank || Buffer.compare(Buffer.from(left), Buffer.from(right)))
        .map(([name]) => name);
}

function shardBytes(key: string, value: unknown): string { return JSON.stringify({ rawId: key, value }); }

/** Called under manifest.lock with the verified head. Reuse the same object
 * commitGeneration recognizes as immutable. Deleted keys still need locks. */
export function prepareShardLocks(shards: JsonMap, previous: Generation | null): string[] {
    const changed = new Set(Object.keys(previous?.shards ?? {}));
    for (const [key, value] of Object.entries(shards)) {
        const prior = previous?.manifest.shardDigests[key];
        if (previous && prior && prior === digest(shardBytes(key, value))) {
            changed.delete(key);
            shards[key] = previous.shards[key];
        } else {
            changed.add(key);
        }
    }
    return rankedShardLocks([...changed]);
}

function receipt(generation: number, predecessor: string, primary: string, image: string): Receipt {
    return { generation, predecessor, primary, image, checksum: digest(JSON.stringify([generation, predecessor, primary, image])) };
}

function shardMapDigest(shardDigests: Record<string, string>): string {
    return digest(canonical(shardDigests));
}

function parseReceipt(raw: string | undefined, generation: number): Receipt | undefined {
    if (!raw) { return undefined; }
    let record: Receipt;
    try { record = JSON.parse(raw); } catch { return undefined; }
    if (!record || record.generation !== generation || !hashPattern.test(record.primary) || !hashPattern.test(record.image)
        || record.checksum !== receipt(generation, record.predecessor, record.primary, record.image).checksum) { return undefined; }
    return record;
}

/** Per-isolate, opt-in totals. Never retain file paths, IDs or raw data. */
export interface StorageWorkMetrics {
    historyScans: number;
    historyMs: number;
    receiptReadsA: number;
    receiptReadsB: number;
    receiptBytes: number;
    shardReads: number;
    shardBytes: number;
    shardReuses: number;
    manifestProbes: number;
}
let work: StorageWorkMetrics | undefined;
export function setStorageWorkMetrics(enabled: boolean): void {
    work = enabled ? {
        historyScans: 0, historyMs: 0, receiptReadsA: 0, receiptReadsB: 0, receiptBytes: 0,
        shardReads: 0, shardBytes: 0, shardReuses: 0, manifestProbes: 0,
    } : undefined;
}
export function storageWorkMetrics(): Readonly<StorageWorkMetrics> | undefined {
    return work && { ...work };
}

function tryReadInstallationKey(root: string): { key?: Buffer; present: boolean } {
    try {
        return { key: readInstallationKey(root), present: true };
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
            return { present: false };
        }
        throw error;
    }
}

function checkpointHmac(key: Buffer, body: Omit<ReceiptCheckpoint, 'hmac' | 'seal'>): string {
    return crypto.createHmac('sha256', key).update(canonical(body)).digest('hex');
}

function checkpointSeal(bodyWithHmac: Omit<ReceiptCheckpoint, 'seal'>): string {
    return digest(canonical(bodyWithHmac));
}

function parseCheckpoint(raw: string | undefined, keyInfo: { key?: Buffer; present: boolean }): ReceiptCheckpoint | undefined {
    if (!raw) { return undefined; }
    let parsed: ReceiptCheckpoint;
    try { parsed = JSON.parse(raw); } catch { return undefined; }
    if (!object(parsed) || (parsed.checkpointVersion !== 1 && parsed.checkpointVersion !== 2)
        || !Number.isSafeInteger(parsed.generation) || parsed.generation < 1
        || (parsed.generation === 1 ? parsed.predecessor !== '' : !hashPattern.test(parsed.predecessor))
        || !hashPattern.test(parsed.primary)
        || !hashPattern.test(parsed.image)
        || !hashPattern.test(parsed.checksum)
        || !hashPattern.test(parsed.prefixHash)
        || typeof parsed.installationKeyDigest !== 'string'
        || typeof parsed.hmac !== 'string'
        || !hashPattern.test(parsed.seal)) {
        return undefined;
    }
    if (parsed.checkpointVersion === 2) {
        if (typeof parsed.archiveIndexSha256 !== 'string'
            || (parsed.archiveIndexSha256 !== '' && !hashPattern.test(parsed.archiveIndexSha256))
            || !Number.isSafeInteger(parsed.receiptsCompactedThrough)
            || (parsed.receiptsCompactedThrough as number) < 0
            || (parsed.receiptsCompactedThrough as number) > parsed.generation) {
            return undefined;
        }
    } else if (parsed.archiveIndexSha256 !== undefined || parsed.receiptsCompactedThrough !== undefined) {
        return undefined;
    }
    const { seal, ...withHmac } = parsed;
    if (checkpointSeal(withHmac) !== seal) { return undefined; }
    if (parsed.installationKeyDigest !== '') {
        if (!hashPattern.test(parsed.installationKeyDigest) || !keyInfo.key
            || digest(keyInfo.key) !== parsed.installationKeyDigest || !hashPattern.test(parsed.hmac)) {
            return undefined;
        }
        const { hmac: expectedHmac, ...body } = withHmac;
        const actual = checkpointHmac(keyInfo.key, body);
        if (!crypto.timingSafeEqual(Buffer.from(actual, 'hex'), Buffer.from(expectedHmac, 'hex'))) {
            return undefined;
        }
    } else if (keyInfo.present) {
        return undefined;
    }
    return parsed;
}

function readArchiveIndex(root: string, expectedSha256?: string): ReceiptArchiveIndex {
    const raw = readOptional(path.join(root, archiveDirName, archiveIndexFileName));
    if (!raw) { throw storageError(); }
    if (expectedSha256 && digest(raw) !== expectedSha256) { throw storageError(); }
    let parsed: ReceiptArchiveIndex;
    try { parsed = JSON.parse(raw.toString('utf8')); } catch { throw storageError(); }
    if (!object(parsed) || parsed.indexVersion !== 1 || !Array.isArray(parsed.segments) || !hashPattern.test(parsed.checksum)) {
        throw storageError();
    }
    if (digest(canonical({ indexVersion: 1, segments: parsed.segments })) !== parsed.checksum) {
        throw storageError();
    }
    let expectedFrom = 1;
    for (const seg of parsed.segments) {
        if (!object(seg) || !Number.isSafeInteger(seg.from) || !Number.isSafeInteger(seg.to)
            || seg.from !== expectedFrom || seg.to < seg.from
            || typeof seg.file !== 'string' || !archiveSegmentFilePattern.test(seg.file)
            || !hashPattern.test(seg.sha256) || !hashPattern.test(seg.firstChecksum) || !hashPattern.test(seg.lastChecksum)) {
            throw storageError();
        }
        expectedFrom = seg.to + 1;
    }
    return parsed;
}

function readArchiveSegmentReceipts(root: string, seg: ReceiptArchiveSegment): Receipt[] {
    const rawGz = readOptional(path.join(root, seg.file));
    if (!rawGz || digest(rawGz) !== seg.sha256) { throw storageError(); }
    let text: string;
    try { text = zlib.gunzipSync(rawGz).toString('utf8'); } catch { throw storageError(); }
    const lines = text.split('\n').filter(Boolean);
    if (lines.length !== seg.to - seg.from + 1) { throw storageError(); }
    const out: Receipt[] = [];
    for (let i = 0; i < lines.length; i++) {
        const gen = seg.from + i;
        const parsed = parseReceipt(lines[i], gen);
        if (!parsed) { throw storageError(); }
        if (i === 0 && parsed.checksum !== seg.firstChecksum) { throw storageError(); }
        if (i === lines.length - 1 && parsed.checksum !== seg.lastChecksum) { throw storageError(); }
        if (i > 0 && parsed.predecessor !== out[i - 1].checksum) { throw storageError(); }
        out.push(parsed);
    }
    return out;
}

function readVerifiedCheckpoint(root: string): { checkpoint: ReceiptCheckpoint | null; repair: boolean } {
    const rawA = readReceiptText(path.join(root, checkpointNames[0]));
    const rawB = readReceiptText(path.join(root, checkpointNames[1]));
    if (rawA === undefined && rawB === undefined) {
        return { checkpoint: null, repair: false };
    }
    const keyInfo = tryReadInstallationKey(root);
    const a = parseCheckpoint(rawA, keyInfo);
    const b = rawA === rawB ? a : parseCheckpoint(rawB, keyInfo);
    if (!a && !b) { throw storageError(); }
    if (a && b) {
        if (a.generation === b.generation) {
            if (a.seal !== b.seal) { throw storageError(); }
            return { checkpoint: a, repair: rawA !== rawB || rawA !== JSON.stringify(a) };
        }
        // Crash between publishing checkpoint-a and checkpoint-b: verify from the smaller generation.
        return { checkpoint: a.generation < b.generation ? a : b, repair: true };
    }
    return { checkpoint: (b ?? a)!, repair: true };
}

export function readCheckpointForTesting(root: string): ReceiptCheckpoint | null {
    return readVerifiedCheckpoint(root).checkpoint;
}

function readVerifiedReceiptAt(
    root: string,
    generation: number,
    expectedPredecessor: string | undefined,
    repairs?: Receipt[],
    metrics?: StorageWorkMetrics,
): Receipt {
    const name = `${generation}.json`;
    if (metrics) { metrics.receiptReadsA++; }
    const a = readReceiptText(path.join(root, streamNames[0], name));
    if (metrics) { metrics.receiptReadsB++; }
    const b = readReceiptText(path.join(root, streamNames[1], name));
    if (metrics) { metrics.receiptBytes += Buffer.byteLength(a ?? '') + Buffer.byteLength(b ?? ''); }
    const first = parseReceipt(a, generation);
    const second = a === b ? first : parseReceipt(b, generation);
    if (first && second && first.checksum !== second.checksum) { throw storageError(); }
    const record = second ?? first;
    if (!record) { throw storageError(); }
    if (expectedPredecessor !== undefined && record.predecessor !== expectedPredecessor) { throw storageError(); }
    if (repairs && (a !== b || a !== JSON.stringify(record))) { repairs.push(record); }
    return record;
}

// Always verify the complete chain from genesis or from a verified root checkpoint.
function readHistory(
    root: string,
    repairs?: Receipt[],
    collect?: Receipt[],
    opts?: { fullAudit?: boolean; checkpointRepairOut?: { value?: ReceiptCheckpoint }; checkpointUsedOut?: { value?: ReceiptCheckpoint | null } },
): Receipt | undefined {
    const metrics = work;
    if (!metrics) { return scanHistory(root, repairs, collect, undefined, opts); }
    metrics.historyScans++;
    const start = performance.now();
    try { return scanHistory(root, repairs, collect, metrics, opts); }
    finally { metrics.historyMs += performance.now() - start; }
}

function scanHistory(
    root: string,
    repairs?: Receipt[],
    collect?: Receipt[],
    metrics?: StorageWorkMetrics,
    opts?: { fullAudit?: boolean; checkpointRepairOut?: { value?: ReceiptCheckpoint }; checkpointUsedOut?: { value?: ReceiptCheckpoint | null } },
): Receipt | undefined {
    const directories = streamNames.map(stream => path.join(root, stream));
    let highest = 0;
    for (const directory of directories) {
        let names: string[];
        try { names = fs.readdirSync(directory); } catch (error) {
            if ((error as NodeJS.ErrnoException).code === 'ENOENT') { continue; }
            throw error;
        }
        for (const name of names) {
            if (/\.tmp\.\d+\.[\da-f-]+$/.test(name)) { continue; }
            if (!/^[1-9]\d*\.json$/.test(name)) { throw storageError(); }
            const generation = Number(name.slice(0, -5));
            if (!Number.isSafeInteger(generation)) { throw storageError(); }
            highest = Math.max(highest, generation);
        }
    }
    const cpResult = opts?.fullAudit ? { checkpoint: null, repair: false } : readVerifiedCheckpoint(root);
    if (opts?.checkpointUsedOut) { opts.checkpointUsedOut.value = cpResult.checkpoint; }
    if (highest === 0) {
        if (cpResult.checkpoint || readOptional(path.join(root, checkpointNames[0])) || readOptional(path.join(root, checkpointNames[1]))) {
            throw storageError();
        }
        return undefined;
    }
    let startGeneration = 1;
    let head: Receipt | undefined;
    if (cpResult.checkpoint) {
        const cp = cpResult.checkpoint;
        if (highest < cp.generation) { throw storageError(); }
        if (cpResult.repair && opts?.checkpointRepairOut) {
            opts.checkpointRepairOut.value = cp;
        }
        const compacted = (cp.receiptsCompactedThrough ?? 0) >= cp.generation;
        if (compacted) {
            const index = readArchiveIndex(root, cp.archiveIndexSha256);
            const lastSeg = index.segments[index.segments.length - 1];
            if (!lastSeg || lastSeg.to !== cp.generation || lastSeg.lastChecksum !== cp.checksum) {
                throw storageError();
            }
            head = {
                generation: cp.generation,
                predecessor: cp.predecessor,
                primary: cp.primary,
                image: cp.image,
                checksum: cp.checksum,
            };
        } else {
            const boundary = readVerifiedReceiptAt(root, cp.generation, cp.predecessor, repairs, metrics);
            if (boundary.checksum !== cp.checksum || boundary.primary !== cp.primary || boundary.image !== cp.image) {
                throw storageError();
            }
            head = boundary;
        }
        startGeneration = cp.generation + 1;
    }
    // Read both copies at every verification boundary. Only identical copies
    // can share parsing and checksum work, and only within this one scan.
    for (let generation = startGeneration; generation <= highest; generation++) {
        const record = readVerifiedReceiptAt(root, generation, head?.checksum ?? '', repairs, metrics);
        head = record;
        collect?.push(record);
    }
    return head;
}

export function verifyFullHistory(root: string): {
    head: Receipt;
    checkedCount: number;
    archivedCount: number;
    tailCount: number;
    checkpoint: ReceiptCheckpoint | null;
} {
    const cpResult = readVerifiedCheckpoint(root);
    const cp = cpResult.checkpoint;
    if (cp && (cp.receiptsCompactedThrough ?? 0) > 0) {
        const compactedThrough = cp.receiptsCompactedThrough!;
        const index = readArchiveIndex(root, cp.archiveIndexSha256);
        let prefixHash = '';
        let prevChecksum = '';
        let archivedCount = 0;
        let boundaryReceipt: Receipt | undefined;
        for (const seg of index.segments) {
            const entries = readArchiveSegmentReceipts(root, seg);
            for (const entry of entries) {
                if (entry.predecessor !== prevChecksum) { throw storageError(); }
                prevChecksum = entry.checksum;
                prefixHash = digest(prefixHash + ':' + entry.checksum);
                archivedCount++;
                if (entry.generation === cp.generation) { boundaryReceipt = entry; }
            }
        }
        if (archivedCount !== compactedThrough || !boundaryReceipt
            || boundaryReceipt.checksum !== cp.checksum || prefixHash !== cp.prefixHash) {
            throw storageError();
        }
        const tail: Receipt[] = [];
        const head = readHistory(root, undefined, tail);
        if (!head || head.generation < cp.generation) { throw storageError(); }
        return {
            head,
            checkedCount: archivedCount + tail.length,
            archivedCount,
            tailCount: tail.length,
            checkpoint: cp,
        };
    }
    const all: Receipt[] = [];
    const head = readHistory(root, undefined, all, { fullAudit: true });
    if (!head) { throw storageError(); }
    let prefixHash = '';
    for (const entry of all) {
        prefixHash = digest(prefixHash + ':' + entry.checksum);
        if (cp && entry.generation === cp.generation) {
            if (entry.checksum !== cp.checksum || prefixHash !== cp.prefixHash) {
                throw storageError();
            }
        }
    }
    if (cp && all.length < cp.generation) { throw storageError(); }
    return { head, checkedCount: all.length, archivedCount: 0, tailCount: all.length, checkpoint: cp };
}

function normalizeCollectedRanges(nums: Iterable<number>): Array<[number, number]> {
    const sorted = [...new Set(nums)].filter(n => Number.isSafeInteger(n) && n >= 1).sort((a, b) => a - b);
    const ranges: Array<[number, number]> = [];
    for (const n of sorted) {
        const last = ranges[ranges.length - 1];
        if (last && n <= last[1] + 1) {
            if (n > last[1]) { last[1] = n; }
        } else {
            ranges.push([n, n]);
        }
    }
    return ranges;
}

function addToRanges(existing: ReadonlyArray<readonly [number, number]>, extra: Iterable<number>): Array<[number, number]> {
    const sorted = [...extra].filter(n => Number.isSafeInteger(n) && n >= 1).sort((a, b) => a - b);
    const combined: Array<[number, number]> = existing.map(([from, to]) => [from, to]);
    for (const n of sorted) {
        combined.push([n, n]);
    }
    combined.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const merged: Array<[number, number]> = [];
    for (const [from, to] of combined) {
        const last = merged[merged.length - 1];
        if (last && from <= last[1] + 1) {
            if (to > last[1]) { last[1] = to; }
        } else {
            merged.push([from, to]);
        }
    }
    return merged;
}

function isInRanges(ranges: ReadonlyArray<readonly [number, number]>, generation: number): boolean {
    let lo = 0;
    let hi = ranges.length - 1;
    while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const [from, to] = ranges[mid];
        if (generation < from) { hi = mid - 1; }
        else if (generation > to) { lo = mid + 1; }
        else { return true; }
    }
    return false;
}

function readGcJournal(root: string): {
    raw: Buffer | null;
    version: 1 | 2;
    times: Record<string, number>;
    ranges: Array<[number, number]>;
} {
    const raw = readOptional(path.join(root, 'gc-retirements.json'));
    if (!raw) {
        return { raw: null, version: 1, times: {}, ranges: [] };
    }
    const stored = JSON.parse(raw.toString('utf8'));
    if (!object(stored) || !object(stored.times)) { throw storageError(); }
    if (stored.version === 2) {
        if (!Array.isArray(stored.collectedRanges)
            || digest(canonical({ version: 2, times: stored.times, collectedRanges: stored.collectedRanges })) !== stored.checksum) {
            throw storageError();
        }
        let prevEnd = 0;
        const ranges: Array<[number, number]> = [];
        for (const item of stored.collectedRanges) {
            if (!Array.isArray(item) || item.length !== 2
                || !Number.isSafeInteger(item[0]) || !Number.isSafeInteger(item[1])
                || item[0] <= prevEnd || item[1] < item[0]) {
                throw storageError();
            }
            ranges.push([item[0], item[1]]);
            prevEnd = item[1];
        }
        return { raw, version: 2, times: { ...(stored.times as Record<string, number>) }, ranges };
    }
    if (!Array.isArray(stored.collected)
        || digest(canonical({ times: stored.times, collected: stored.collected })) !== stored.checksum) {
        throw storageError();
    }
    return {
        raw,
        version: 1,
        times: { ...(stored.times as Record<string, number>) },
        ranges: normalizeCollectedRanges(stored.collected as number[]),
    };
}

function serializeGcJournal(times: Record<string, number>, ranges: Array<[number, number]>, useV2: boolean): string {
    if (useV2) {
        return JSON.stringify({
            version: 2,
            times,
            collectedRanges: ranges,
            checksum: digest(canonical({ version: 2, times, collectedRanges: ranges })),
        });
    }
    const collected: number[] = [];
    for (const [from, to] of ranges) {
        for (let g = from; g <= to; g++) { collected.push(g); }
    }
    return JSON.stringify({ times, collected, checksum: digest(canonical({ times, collected })) });
}

function isCollectedGeneration(root: string, generation: number): boolean {
    try {
        const { ranges } = readGcJournal(root);
        return isInRanges(ranges, generation);
    } catch {
        return false;
    }
}

function readReceiptText(file: string): string | undefined {
    // Use Node's native UTF-8 path for the two small files at every generation.
    try { return fs.readFileSync(file, 'utf8'); }
    catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') { return undefined; }
        throw error;
    }
}

export function loadLegacyMergeBaseGeneration(
    root: string,
    generation: number,
    cached?: Generation | null,
): { manifest: Manifest | null; shards: JsonMap | null } {
    const history: Receipt[] = [];
    const checkpointUsedOut: { value?: ReceiptCheckpoint | null } = {};
    readHistory(root, undefined, history, { checkpointUsedOut });
    let record = history.find(entry => entry.generation === generation);
    const cp = checkpointUsedOut.value;
    if (!record && cp && generation >= 1 && generation <= cp.generation) {
        if ((cp.receiptsCompactedThrough ?? 0) >= generation) {
            const index = readArchiveIndex(root, cp.archiveIndexSha256);
            const seg = index.segments.find(s => generation >= s.from && generation <= s.to);
            if (seg) {
                record = readArchiveSegmentReceipts(root, seg).find(e => e.generation === generation);
            }
        } else {
            record = readVerifiedReceiptAt(root, generation, undefined, undefined, work);
        }
    }
    if (!record || record.generation !== generation) { throw storageError('ELEGACYCONFLICT'); }
    const bytes = readOptional(path.join(root, rootName(generation)));
    if (!bytes) {
        if (isCollectedGeneration(root, generation)) { return { manifest: null, shards: null }; }
        throw storageError('ELEGACYCONFLICT');
    }
    const manifest = manifestFrom(bytes.toString('utf8'), record);
    try {
        return { manifest, shards: readAllShards(root, manifest, cached) };
    } catch (err) {
        if (isCollectedGeneration(root, generation)) { return { manifest, shards: null }; }
        throw err;
    }
}

function manifestFrom(raw: string, record: Receipt): Manifest {
    if (digest(raw) !== record.primary) { throw storageError(); }
    const manifest: Manifest = JSON.parse(raw);
    if (manifest.schemaVersion !== 2 || manifest.generationId !== record.generation || !object(manifest.control)
        || !object(manifest.shardPaths) || !object(manifest.shardDigests) || !object(manifest.totals)
        || Object.keys(manifest.shardPaths).length !== Object.keys(manifest.shardDigests).length) { throw storageError(); }
    for (const [key, filename] of Object.entries(manifest.shardPaths)) {
        const match = /\.g([1-9]\d*)\.json$/.exec(filename);
        if (!match || Number(match[1]) > record.generation || filename !== `${stem(key)}${match[0]}` || !hashPattern.test(manifest.shardDigests[key])) {
            throw storageError();
        }
    }
    return manifest;
}

function decodeShard(key: string, bytes: string, manifest: Manifest): unknown {
    if (digest(bytes) !== manifest.shardDigests[key]) { throw storageError(); }
    const frame = JSON.parse(bytes);
    if (!object(frame) || frame.rawId !== key || !Object.hasOwn(frame, 'value')) { throw storageError(); }
    return frame.value;
}

function readAllShards(root: string, manifest: Manifest, cached?: Generation | null): JsonMap {
    const shards: JsonMap = Object.create(null);
    for (const [key, filename] of Object.entries(manifest.shardPaths)) {
        const fullPath = path.join(root, filename);
        if (work) { work.shardReads++; }
        const raw = readOptional(fullPath);
        if (!raw) { throw storageError(); }
        if (work) { work.shardBytes += raw.length; }
        if (cached && cached.manifest.shardDigests[key] === manifest.shardDigests[key] && digest(raw) === manifest.shardDigests[key]) {
            if (work) { work.shardReuses++; }
            shards[key] = cached.shards[key];
            continue;
        }
        shards[key] = decodeShard(key, raw.toString('utf8'), manifest);
    }
    return shards;
}

function readVerifiedManifestRoot(root: string, record: Receipt): { manifest: Manifest; primaryOK: boolean; imageOK: boolean } {
    let primaryManifest: Manifest | undefined;
    let verifiedRaw: string | undefined;
    let primaryOK = false;
    const publishedRaw = readOptional(path.join(root, 'manifest.json'))?.toString('utf8');
    if (publishedRaw !== undefined) {
        try {
            if (digest(publishedRaw) === record.primary) {
                primaryManifest = manifestFrom(publishedRaw, record);
                verifiedRaw = publishedRaw;
                primaryOK = true;
            } else {
                const candidate = JSON.parse(publishedRaw);
                if (object(candidate) && candidate.generationId === record.generation + 1
                    && publishedRaw === readOptional(path.join(root, rootName(Number(candidate.generationId))))?.toString('utf8')) {
                    const prevRaw = readOptional(path.join(root, 'manifest.prev.json'))?.toString('utf8');
                    if (prevRaw !== undefined && digest(prevRaw) === record.primary) {
                        primaryManifest = manifestFrom(prevRaw, record);
                        verifiedRaw = prevRaw;
                        primaryOK = true;
                    }
                }
            }
        } catch {
            primaryOK = false;
        }
    }

    let immutableManifest: Manifest | undefined;
    let imageOK = false;
    const immutableRaw = readOptional(path.join(root, rootName(record.generation)))?.toString('utf8')
        ?? readOptional(path.join(root, 'manifest.prev.json'))?.toString('utf8');
    if (immutableRaw !== undefined) {
        try {
            immutableManifest = primaryManifest && immutableRaw === verifiedRaw
                ? primaryManifest : manifestFrom(immutableRaw, record);
            imageOK = true;
        } catch {
            imageOK = false;
        }
    }

    const manifest = primaryManifest ?? immutableManifest;
    if (!manifest) { throw storageError(); }
    return { manifest, primaryOK, imageOK };
}

export function loadGeneration(root: string, minimum = 0, cached?: Generation | null): Generation | null {
    const checkpointUsedOut: { value?: ReceiptCheckpoint | null } = {};
    const record = readHistory(root, undefined, undefined, { checkpointUsedOut });
    if ((record?.generation ?? 0) < minimum) { throw storageError(); }
    if (!record) {
        if (readOptional(path.join(root, 'manifest.prev.json')) || readOptional(path.join(root, 'v1-rollback.json.gz'))) {
            throw storageError();
        }
        return null;
    }
    const { manifest, primaryOK, imageOK } = readVerifiedManifestRoot(root, record);
    if (checkpointUsedOut.value?.installationKeyDigest && manifest.installationKeyDigest !== checkpointUsedOut.value.installationKeyDigest) {
        throw storageError();
    }
    const shards = readAllShards(root, manifest, cached);
    return { manifest, shards, receipt: record, primaryOK, imageOK };
}

async function publishReceipts(root: string, record: Receipt, fence: Fence): Promise<void> {
    const bytes = JSON.stringify(record);
    for (const stream of streamNames) {
        const directory = path.join(root, stream);
        privateDirectory(directory);
        const file = path.join(directory, `${record.generation}.json`);
        if (readOptional(file)?.toString('utf8') !== bytes) {
            // Finish each stream's directory barrier before attempting its
            // twin. A failed second rename must not strand the first barrier.
            await publish(file, [bytes], fence);
        }
    }
    for (const stream of streamNames) {
        if (fs.readFileSync(path.join(root, stream, `${record.generation}.json`), 'utf8') !== bytes) { throw storageError(); }
    }
}

export async function repairGeneration(root: string, generation: Generation, fence: Fence): Promise<void> {
    const { manifest, receipt: record } = generation;
    // Do not publish even a manifest or checkpoint repair before validating
    // the whole tail chain and checking that this is still the committed head.
    const repairs: Receipt[] = [];
    const checkpointRepairOut: { value?: ReceiptCheckpoint } = {};
    const verifyHead = () => {
        repairs.length = 0;
        checkpointRepairOut.value = undefined;
        if (readHistory(root, repairs, undefined, { checkpointRepairOut })?.checksum !== record.checksum) {
            throw storageError('ELOCKLOST');
        }
    };
    verifyHead();
    const manifestBytes = JSON.stringify(manifest);
    const immutable = path.join(root, rootName(record.generation));
    let rootTouched = false;
    if (digest(readOptional(immutable) ?? '') !== record.primary) {
        await publish(immutable, [manifestBytes], fence, { syncParentDir: false });
        rootTouched = true;
    }
    const current = path.join(root, 'manifest.json');
    if (digest(readOptional(current) ?? '') !== record.primary) {
        if (rootTouched) { verifyHead(); }
        await publish(current, [manifestBytes], fence, { syncParentDir: false });
        rootTouched = true;
    }
    if (rootTouched) { syncDirectory(root); }
    readAllShards(root, manifest, generation);
    // A publication yielded to other work. Never reuse a pre-publication repair list.
    if (rootTouched) { verifyHead(); }
    for (const entry of repairs) { await publishReceipts(root, entry, fence); }
    if (checkpointRepairOut.value) {
        const cpBytes = JSON.stringify(checkpointRepairOut.value);
        for (const name of checkpointNames) {
            const file = path.join(root, name);
            if (readOptional(file)?.toString('utf8') !== cpBytes) {
                await publish(file, [cpBytes], fence, { syncParentDir: false });
            }
        }
        syncDirectory(root);
    }
}

export async function commitGeneration(
    root: string,
    previous: Generation | null,
    projection: Projection,
    sourceDigest: string,
    totals: JsonMap,
    fence: Fence,
    validate: (control: JsonMap, shards: JsonMap) => void,
    extraBytes = 0,
    overlay = buildOverlay((previous?.receipt.generation ?? 0) + 1, sourceDigest, 0, {}, {}, null, 0, Date.now()),
    rollbackDigest = '',
    installationKeyDigest = '',
    onPrepared?: (checksum: string) => void,
): Promise<Generation> {
    const generation = (previous?.receipt.generation ?? 0) + 1;
    if (readHistory(root)?.checksum !== previous?.receipt.checksum) { throw storageError('ELOCKLOST'); }
    // Collected checkpoints have receipts but no roots. Probe only existing
    // candidate names, not thousands of missing files. Preserve numeric order.
    const candidates = new Set<number>();
    for (const file of fs.readdirSync(root)) {
        const match = /^manifest\.g([1-9]\d*)\.json$/i.exec(file);
        if (match && Number(match[1]) < generation) { candidates.add(Number(match[1])); }
    }
    if (work) { work.manifestProbes += candidates.size; }
    const retainedManifestRoots = [...candidates]
        .filter(id => fs.existsSync(path.join(root, rootName(id))))
        .sort((a, b) => a - b);

    const manifest: Manifest = {
        schemaVersion: 2,
        generationId: generation,
        committedAtMs: Date.now(),
        sourceDigest,
        rollbackDigest,
        installationKeyDigest,
        overlay,
        control: projection.control,
        totals,
        shardPaths: Object.create(null),
        shardDigests: Object.create(null),
        retainedManifestRoots,
    };

    const dirtyWrites: Array<{ key: string; filename: string; frame: string }> = [];
    let dirtyWriteBytes = Buffer.byteLength(JSON.stringify(projection.control)) + extraBytes;

    for (const [key, value] of Object.entries(projection.shards)) {
        if (previous && previous.shards[key] === value && previous.manifest.shardDigests[key]) {
            manifest.shardDigests[key] = previous.manifest.shardDigests[key];
            manifest.shardPaths[key] = previous.manifest.shardPaths[key];
            continue;
        }
        const frame = shardBytes(key, value);
        const frameDigest = digest(frame);
        manifest.shardDigests[key] = frameDigest;
        if (previous?.manifest.shardDigests[key] === frameDigest) {
            manifest.shardPaths[key] = previous.manifest.shardPaths[key];
        } else {
            const filename = `${stem(key)}.g${generation}.json`;
            manifest.shardPaths[key] = filename;
            dirtyWriteBytes += Buffer.byteLength(frame);
            dirtyWrites.push({ key, filename, frame });
        }
    }

    if (new Set(Object.values(manifest.shardPaths)).size !== Object.keys(projection.shards).length) {
        throw storageError('ESHARDCOLLISION');
    }

    const manifestBytes = JSON.stringify(manifest);
    const stat = fs.statfsSync(root);
    const requiredFreeBytes = Math.max(32 * 1024 * 1024, 3 * (dirtyWriteBytes + 4 * Buffer.byteLength(manifestBytes) + 8192));
    if (stat.bavail * stat.bsize < requiredFreeBytes) { throw storageError('ENOSPC'); }

    // Write ONLY dirty shards in bounded parallel batches and sync each touched parent dir once.
    const touchedDirs = new Set<string>([root]);
    for (const item of dirtyWrites) {
        const dir = path.dirname(path.join(root, item.filename));
        privateDirectory(dir);
        touchedDirs.add(dir);
    }
    const BATCH_SIZE = 8;
    for (let offset = 0; offset < dirtyWrites.length; offset += BATCH_SIZE) {
        const batch = dirtyWrites.slice(offset, offset + BATCH_SIZE);
        // A failed publish must not release the writer lock while a sibling
        // can still rename a file for the generation a retry will reuse.
        const results = await Promise.allSettled(batch.map(item =>
            publish(path.join(root, item.filename), [item.frame], fence, { syncParentDir: false }),
        ));
        const failed = results.find(result => result.status === 'rejected');
        if (failed) { throw failed.reason; }
    }

    await publish(path.join(root, rootName(generation)), [manifestBytes], fence, { syncParentDir: false });
    for (const dir of touchedDirs) { syncDirectory(dir); }

    const record = receipt(generation, previous?.receipt.checksum ?? '', digest(manifestBytes), shardMapDigest(manifest.shardDigests));
    const stagedShards = readAllShards(root, manifest, previous);
    validate(manifest.control, stagedShards);

    if (previous) {
        await publish(path.join(root, 'manifest.prev.json'), [JSON.stringify(previous.manifest)], fence, { syncParentDir: false });
    }
    await publish(path.join(root, 'manifest.json'), [manifestBytes], fence, { syncParentDir: false });
    syncDirectory(root);

    manifestFrom(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'), record);
    onPrepared?.(record.checksum);
    await publishReceipts(root, record, fence);

    return { manifest, shards: stagedShards, receipt: record, primaryOK: true, imageOK: true };
}

async function advanceCheckpoint(
    root: string,
    current: Generation,
    fence: Fence,
    options?: {
        checkpointStride?: number;
        checkpointTailKeep?: number;
        compactReceipts?: boolean;
    },
): Promise<ReceiptCheckpoint | null> {
    const stride = typeof options?.checkpointStride === 'number' && options.checkpointStride >= 1
        ? Math.floor(options.checkpointStride) : DEFAULT_CHECKPOINT_STRIDE;
    const tailKeep = typeof options?.checkpointTailKeep === 'number' && options.checkpointTailKeep >= 2
        ? Math.floor(options.checkpointTailKeep) : DEFAULT_CHECKPOINT_TAIL_KEEP;
    const prev = readVerifiedCheckpoint(root);
    const prevC = prev.checkpoint?.generation ?? 0;
    const compact = options?.compactReceipts ?? true;
    const prevCompacted = prev.checkpoint?.receiptsCompactedThrough ?? 0;
    let targetC = current.receipt.generation - tailKeep;
    const writerFence = current.manifest.overlay.lastObservedWriterFence;
    if (writerFence > 0) {
        targetC = Math.min(targetC, writerFence - 1);
    }
    const needsInitialCompaction = compact && prev.checkpoint && prevCompacted < prevC;
    if (targetC < 1 || (!needsInitialCompaction && (targetC <= prevC || targetC - prevC < stride))) {
        return prev.checkpoint;
    }
    if (needsInitialCompaction && targetC < prevC) {
        targetC = prevC;
    }
    const keyInfo = tryReadInstallationKey(root);
    const keyDigest = keyInfo.key ? digest(keyInfo.key) : '';
    if (current.manifest.installationKeyDigest && current.manifest.installationKeyDigest !== keyDigest) {
        throw storageError('EINSTALLATIONKEY');
    }

    const repairs: Receipt[] = [];
    let prefixHash = prev.checkpoint?.prefixHash ?? '';
    let headChecksum = prev.checkpoint?.checksum ?? '';
    const newEntries: Receipt[] = [];
    for (let generation = prevC + 1; generation <= targetC; generation++) {
        const entry = readVerifiedReceiptAt(root, generation, headChecksum, repairs, work);
        headChecksum = entry.checksum;
        prefixHash = digest(prefixHash + ':' + entry.checksum);
        newEntries.push(entry);
    }
    if (repairs.length) {
        return prev.checkpoint;
    }
    let targetReceipt: Receipt | undefined = newEntries[newEntries.length - 1];
    if (!targetReceipt && prev.checkpoint && targetC === prevC) {
        targetReceipt = {
            generation: prev.checkpoint.generation,
            predecessor: prev.checkpoint.predecessor,
            primary: prev.checkpoint.primary,
            image: prev.checkpoint.image,
            checksum: prev.checkpoint.checksum,
        };
    }
    if (!targetReceipt) {
        return prev.checkpoint;
    }

    if (!compact) {
        const body = {
            checkpointVersion: 1 as const,
            generation: targetReceipt.generation,
            predecessor: targetReceipt.predecessor,
            primary: targetReceipt.primary,
            image: targetReceipt.image,
            checksum: targetReceipt.checksum,
            prefixHash,
            installationKeyDigest: keyDigest,
        };
        const hmac = keyInfo.key ? checkpointHmac(keyInfo.key, body) : '';
        const withHmac = { ...body, hmac };
        const cp: ReceiptCheckpoint = { ...withHmac, seal: checkpointSeal(withHmac) };
        const bytes = JSON.stringify(cp);
        await publish(path.join(root, checkpointNames[0]), [bytes], fence, { syncParentDir: false });
        await publish(path.join(root, checkpointNames[1]), [bytes], fence, { syncParentDir: false });
        syncDirectory(root);
        return cp;
    }

    // Archive prefix segments cleanly before updating checkpoints and deleting raw receipts.
    const archiveDir = path.join(root, archiveDirName);
    privateDirectory(archiveDir);
    const prevSegments: ReceiptArchiveSegment[] = prev.checkpoint?.archiveIndexSha256
        ? readArchiveIndex(root, prev.checkpoint.archiveIndexSha256).segments
        : [];
    const archiveStart = prevSegments.length ? prevSegments[prevSegments.length - 1].to + 1 : 1;
    const toArchive: Receipt[] = [];
    if (archiveStart <= prevC) {
        let prevArcSum = prevSegments.length ? prevSegments[prevSegments.length - 1].lastChecksum : '';
        for (let g = archiveStart; g <= prevC; g++) {
            const r = readVerifiedReceiptAt(root, g, prevArcSum, repairs, work);
            prevArcSum = r.checksum;
            toArchive.push(r);
        }
        if (repairs.length) { return prev.checkpoint; }
    }
    toArchive.push(...newEntries);

    const segChunkSize = Math.max(16, Math.min(256, stride));
    const addedSegments: ReceiptArchiveSegment[] = [];
    for (let offset = 0; offset < toArchive.length; offset += segChunkSize) {
        const chunk = toArchive.slice(offset, offset + segChunkSize);
        const from = chunk[0].generation;
        const to = chunk[chunk.length - 1].generation;
        const relFile = `${archiveDirName}/g${from}-g${to}.ndjson.gz`;
        const fullFile = path.join(root, relFile);
        const gz = zlib.gzipSync(Buffer.from(chunk.map(item => JSON.stringify(item)).join('\n') + '\n', 'utf8'));
        await publish(fullFile, [gz], fence, { syncParentDir: false });
        const seg: ReceiptArchiveSegment = {
            from,
            to,
            file: relFile,
            sha256: digest(gz),
            firstChecksum: chunk[0].checksum,
            lastChecksum: chunk[chunk.length - 1].checksum,
        };
        // Read back and verify every compressed archive segment before linking it into index.json.
        readArchiveSegmentReceipts(root, seg);
        addedSegments.push(seg);
    }
    if (addedSegments.length) { syncDirectory(archiveDir); }

    const allSegments = [...prevSegments, ...addedSegments];
    const indexObj: ReceiptArchiveIndex = {
        indexVersion: 1,
        segments: allSegments,
        checksum: digest(canonical({ indexVersion: 1, segments: allSegments })),
    };
    const indexBytes = JSON.stringify(indexObj);
    await publish(path.join(archiveDir, archiveIndexFileName), [indexBytes], fence);
    const archiveIndexSha256 = digest(indexBytes);

    const body = {
        checkpointVersion: 2 as const,
        generation: targetReceipt.generation,
        predecessor: targetReceipt.predecessor,
        primary: targetReceipt.primary,
        image: targetReceipt.image,
        checksum: targetReceipt.checksum,
        prefixHash,
        installationKeyDigest: keyDigest,
        archiveIndexSha256,
        receiptsCompactedThrough: targetReceipt.generation,
    };
    const hmac = keyInfo.key ? checkpointHmac(keyInfo.key, body) : '';
    const withHmac = { ...body, hmac };
    const cp: ReceiptCheckpoint = { ...withHmac, seal: checkpointSeal(withHmac) };
    const bytes = JSON.stringify(cp);
    await publish(path.join(root, checkpointNames[0]), [bytes], fence, { syncParentDir: false });
    await publish(path.join(root, checkpointNames[1]), [bytes], fence, { syncParentDir: false });
    syncDirectory(root);
    return cp;
}

async function planRetirement(root: string, current: Generation, now: number) {
    if (!fs.lstatSync(root).isDirectory()) { throw storageError(); }
    const repairs: Receipt[] = [];

    const tailHistory: Receipt[] = [];
    const checkpointUsedOut: { value?: ReceiptCheckpoint | null } = {};
    const head = readHistory(root, repairs, tailHistory, { checkpointUsedOut });
    // A clean scan already established that both copies equal JSON.stringify(head).
    // Compare those verified bytes to the caller's receipt within the same synchronous
    // boundary instead of opening the head files again.
    if (repairs.length || !head || JSON.stringify(head) !== JSON.stringify(current.receipt)
        || digest(readOptional(path.join(root, 'manifest.json')) ?? '') !== current.receipt.primary) {
        throw storageError();
    }
    const cpGen = checkpointUsedOut.value?.generation ?? 0;
    const roots = new Set(fs.readdirSync(root));
    const survivingPreCheckpoint: Receipt[] = [];
    if (cpGen > 0) {
        const preGens: number[] = [];
        for (const file of roots) {
            const match = /^manifest\.g([1-9]\d*)\.json$/i.exec(file);
            if (match) {
                const gen = Number(match[1]);
                if (gen <= cpGen) { preGens.push(gen); }
            }
        }
        preGens.sort((a, b) => a - b);
        const compactedThrough = checkpointUsedOut.value?.receiptsCompactedThrough ?? 0;
        const archiveSegs = compactedThrough > 0 && preGens.some(g => g <= compactedThrough)
            ? readArchiveIndex(root, checkpointUsedOut.value?.archiveIndexSha256).segments
            : [];
        for (const gen of preGens) {
            if (gen <= compactedThrough) {
                const seg = archiveSegs.find(s => gen >= s.from && gen <= s.to);
                if (!seg) { throw storageError(); }
                const entries = readArchiveSegmentReceipts(root, seg);
                const found = entries.find(e => e.generation === gen);
                if (!found) { throw storageError(); }
                survivingPreCheckpoint.push(found);
            } else {
                survivingPreCheckpoint.push(readVerifiedReceiptAt(root, gen, undefined, repairs, work));
            }
        }
        if (repairs.length) { throw storageError(); }
    }
    const history = [...survivingPreCheckpoint, ...tailHistory];
    for (const dir of ['conversations', 'records', 'daily-archive', ...streamNames]) {
        const stat = fs.lstatSync(path.join(root, dir), { throwIfNoEntry: false });
        if (stat && !stat.isDirectory()) { throw storageError(); }
    }
    const journal = path.join(root, 'gc-retirements.json');
    const gcState = readGcJournal(root);
    const { raw, times, ranges: baseRanges, version: journalVersion } = gcState;
    const retiredExtras = new Set<number>();
    const isRetired = (gen: number) => isInRanges(baseRanges, gen) || retiredExtras.has(gen);
    const pinned = new Set<string>();
    const protectedFiles = new Set<string>();
    const waiting = new Set<string>();
    const expired: Array<{ record: Receipt; paths: string[]; pinPaths: string[] }> = [];
    const candidates = new Set<string>();
    const conflicts: Array<{ file: string; hash: string }> = [];
    const activeCheckpoint = (gen: number) => gen >= current.receipt.generation - 1;
    const protectedRoot = (gen: number) => activeCheckpoint(gen)
        || (gen === current.manifest.overlay.lastObservedWriterFence && !isRetired(gen));
    if (baseRanges.some(([, to]) => to >= current.receipt.generation - 1)) {
        throw storageError();
    }
    let timesChanged = false;

    for (const record of history) {
        const gen = record.generation;
        const file = path.join(root, rootName(gen));
        // Yield between batches of large historical manifests so host events can run.
        if (gen % 32 === 0 && !isRetired(gen)) { await new Promise<void>(resolve => setImmediate(resolve)); }
        const data = roots.has(rootName(gen)) ? readOptional(file) : null;
        if (!data) {
            if (!isRetired(gen)) { throw storageError(); }
            if (Object.hasOwn(times, gen)) { delete times[gen]; timesChanged = true; }
            continue;
        }
        // An import into a nonempty folder may leave foreign roots for
        // generations already collected by the source. Never follow their paths.
        if (isRetired(gen) && digest(data) !== record.primary) {
            conflicts.push({ file, hash: digest(data) });
            continue;
        }
        const manifest = manifestFrom(data.toString('utf8'), record);
        if (protectedRoot(gen)) {
            readAllShards(root, manifest, current);
            for (const name of Object.values(manifest.shardPaths)) { protectedFiles.add(name); }
        }
        if (gen < current.receipt.generation && !Object.hasOwn(times, gen)) {
            times[gen] = now;
            timesChanged = true;
        }
        if (protectedRoot(gen)
            || !Number.isFinite(times[gen])
            || now - times[gen] < 60_000) {
            if (!protectedRoot(gen)) { waiting.add(rootName(gen)); }
            for (const name of Object.values(manifest.shardPaths)) {
                pinned.add(name);
                if (!protectedRoot(gen)) { waiting.add(name); }
            }
        } else {
            // Keep the first reference only. Its root is retired after its
            // shards, so an interrupted batch can be retried from that root.
            const paths: string[] = [];
            for (const name of Object.values(manifest.shardPaths)) {
                if (candidates.has(name)) { continue; }
                candidates.add(name);
                paths.push(name);
            }
            if (roots.has(legacyImageName(gen))) { paths.push(legacyImageName(gen)); }
            expired.push({ record, paths, pinPaths: Object.values(manifest.shardPaths) });
        }
    }

    return { journal, raw, journalVersion, baseRanges, retiredExtras, times, timesChanged, expired, conflicts, pinned, protectedFiles, waiting };
}

export async function measureGenerations(root: string, current: Generation, now = Date.now()) {
    const { expired, pinned, waiting, protectedFiles } = await planRetirement(root, current, now);
    const ready = new Set<string>();
    for (const { record, paths } of expired) {
        ready.add(rootName(record.generation));
        for (const name of paths) { if (!pinned.has(name)) { ready.add(name); } }
    }
    let totalBytes = 0, reclaimableBytes = 0, pendingBytes = 0;
    function visit(folder: string, prefix: string) {
        for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
            const full = path.join(folder, entry.name);
            const name = prefix + entry.name;
            if (entry.isDirectory() && !prefix) { visit(full, name + '/'); }
            if (!entry.isFile()) { continue; }
            const size = fs.lstatSync(full).size;
            totalBytes += size;
            if (ready.has(name)) { reclaimableBytes += size; }
            else if (waiting.has(name) && !protectedFiles.has(name)) { pendingBytes += size; }
        }
    }
    visit(root, '');
    return { totalBytes, reclaimableBytes, pendingBytes };
}

async function unlinkFileWithBackoff(fullPath: string, root: string, fence: Fence, touchedDirs: Set<string>): Promise<void> {
    const unlinkDelays = [15, 35, 80];
    for (let attempt = 0; ; attempt++) {
        await fence();
        const parent = path.dirname(fullPath);
        if (parent !== root && !fs.lstatSync(parent).isDirectory()) { throw storageError(); }
        const entry = fs.lstatSync(fullPath, { throwIfNoEntry: false });
        if (!entry) { return; }
        if (!entry.isFile()) { throw storageError(); }
        try {
            await fs.promises.unlink(fullPath);
            touchedDirs.add(path.dirname(fullPath));
            return;
        } catch (error) {
            const code = (error as NodeJS.ErrnoException).code || '';
            if (code === 'ENOENT') { return; }
            if (attempt >= unlinkDelays.length || !['EPERM', 'EACCES', 'EBUSY'].includes(code)) { throw error; }
            await new Promise(resolve => setTimeout(resolve, unlinkDelays[attempt] + Math.random() * 8));
        }
    }
}

async function unlinkCompactedRawReceipts(
    root: string,
    compactedThrough: number,
    fence: Fence,
    maxPerRun: number,
): Promise<{ hasMore: boolean }> {
    if (compactedThrough < 1) { return { hasMore: false }; }
    const cpCheck = readVerifiedCheckpoint(root);
    if (!cpCheck.checkpoint || cpCheck.repair || (cpCheck.checkpoint.receiptsCompactedThrough ?? 0) < compactedThrough) {
        return { hasMore: false };
    }
    const candidates: number[] = [];
    for (const stream of streamNames) {
        let names: string[];
        try { names = fs.readdirSync(path.join(root, stream)); } catch { continue; }
        for (const name of names) {
            const match = /^([1-9]\d*)\.json$/.exec(name);
            if (!match) { continue; }
            const gen = Number(match[1]);
            if (gen <= compactedThrough) { candidates.push(gen); }
        }
    }
    if (!candidates.length) { return { hasMore: false }; }
    const unique = [...new Set(candidates)].sort((a, b) => a - b);
    const batch = unique.length > maxPerRun ? unique.slice(0, maxPerRun) : unique;
    const touchedDirs = new Set<string>();
    for (const gen of batch) {
        for (const stream of streamNames) {
            await unlinkFileWithBackoff(path.join(root, stream, `${gen}.json`), root, fence, touchedDirs);
        }
    }
    for (const dir of touchedDirs) { syncDirectory(dir); }
    return { hasMore: unique.length > batch.length };
}

export async function retireGenerations(
    root: string,
    current: Generation,
    fence: Fence,
    now = Date.now(),
    options?: {
        maxExpiredPerRun?: number;
        checkpointStride?: number;
        checkpointTailKeep?: number;
        compactReceipts?: boolean;
        maxReceiptUnlinksPerRun?: number;
        compactGcJournal?: boolean;
    },
): Promise<{ hasMore: boolean }> {
    const { journal, raw, journalVersion, baseRanges, retiredExtras, times, timesChanged, expired, conflicts, pinned } = await planRetirement(root, current, now);
    for (const { file, hash } of conflicts) {
        await fence();
        if (!fs.lstatSync(file).isFile() || digest(fs.readFileSync(file)) !== hash) { throw storageError(); }
        await fs.promises.rename(file, file + '.quarantine-' + crypto.randomUUID());
        syncDirectory(root);
    }

    const limit = typeof options?.maxExpiredPerRun === 'number' && options.maxExpiredPerRun > 0
        ? Math.floor(options.maxExpiredPerRun)
        : Infinity;
    const batch = expired.length > limit ? expired.slice(0, limit) : expired;
    const deferred = expired.length > limit ? expired.slice(limit) : [];
    for (const item of deferred) {
        for (const name of item.pinPaths) { pinned.add(name); }
    }

    // Record the retirement decision before unlinking anything. If the host
    // exits mid-batch, intact roots are retried and missing roots are known.
    for (const { record } of batch) { retiredExtras.add(record.generation); }

    const touchedDirs = new Set<string>();
    if (batch.length || conflicts.length) {
        const mergedRanges = addToRanges(baseRanges, retiredExtras);
        const useV2Pre = journalVersion === 2 || Boolean(options?.compactGcJournal);
        const journalBytes = serializeGcJournal(times, mergedRanges, useV2Pre);
        if (raw?.toString('utf8') !== journalBytes) { await publish(journal, [journalBytes], fence); }
        for (const { record, paths } of batch) {
            const obsoleteFiles = [
                ...paths.filter(name => !pinned.has(name)),
                rootName(record.generation),
            ];
            for (const name of obsoleteFiles) {
                await unlinkFileWithBackoff(path.join(root, name), root, fence, touchedDirs);
            }
        }
        for (const dir of touchedDirs) { syncDirectory(dir); }
        await publish(path.join(root, 'gc-success.json'), [JSON.stringify({ at: now })], fence);
    } else if (timesChanged) {
        const mergedRanges = addToRanges(baseRanges, retiredExtras);
        const useV2Pre = journalVersion === 2 || Boolean(options?.compactGcJournal);
        const journalBytes = serializeGcJournal(times, mergedRanges, useV2Pre);
        if (raw?.toString('utf8') !== journalBytes) { await publish(journal, [journalBytes], fence); }
    }

    const cp = await advanceCheckpoint(root, current, fence, options);
    const compactedThrough = cp?.receiptsCompactedThrough ?? 0;
    let hasMoreReceipts = false;
    if (compactedThrough > 0) {
        const mergedRanges = addToRanges(baseRanges, retiredExtras);
        const latestJournal = readOptional(journal);
        const v2Bytes = serializeGcJournal(times, mergedRanges, true);
        if (latestJournal?.toString('utf8') !== v2Bytes) {
            await publish(journal, [v2Bytes], fence);
        }
        const unlinkLimit = typeof options?.maxReceiptUnlinksPerRun === 'number' && options.maxReceiptUnlinksPerRun > 0
            ? Math.floor(options.maxReceiptUnlinksPerRun)
            : DEFAULT_MAX_RECEIPT_UNLINKS_PER_RUN;
        hasMoreReceipts = (await unlinkCompactedRawReceipts(root, compactedThrough, fence, unlinkLimit)).hasMore;
    }
    return { hasMore: deferred.length > 0 || hasMoreReceipts };
}

/** Rollback utility: rehydrates archived receipts back into v2.0.1-compatible raw files + gc-retirements v1. */
export async function rehydrateReceipts(root: string, fence: Fence): Promise<{ restoredCount: number }> {
    const audit = verifyFullHistory(root);
    const cp = audit.checkpoint;
    if (cp && (cp.receiptsCompactedThrough ?? 0) > 0) {
        const index = readArchiveIndex(root, cp.archiveIndexSha256);
        for (const seg of index.segments) {
            const entries = readArchiveSegmentReceipts(root, seg);
            for (const entry of entries) {
                const bytes = JSON.stringify(entry);
                for (const stream of streamNames) {
                    const dir = path.join(root, stream);
                    privateDirectory(dir);
                    const file = path.join(dir, `${entry.generation}.json`);
                    if (readOptional(file)?.toString('utf8') !== bytes) {
                        await publish(file, [bytes], fence, { syncParentDir: false });
                    }
                }
            }
        }
        for (const stream of streamNames) { syncDirectory(path.join(root, stream)); }
    }
    const gc = readGcJournal(root);
    if (gc.raw || gc.version === 2) {
        const v1Bytes = serializeGcJournal(gc.times, gc.ranges, false);
        await publish(path.join(root, 'gc-retirements.json'), [v1Bytes], fence);
    }
    for (const cpName of checkpointNames) {
        await fs.promises.rm(path.join(root, cpName), { force: true });
    }
    await fs.promises.rm(path.join(root, archiveDirName), { recursive: true, force: true });
    syncDirectory(root);
    const verified = verifyFullHistory(root);
    return { restoredCount: verified.checkedCount };
}
