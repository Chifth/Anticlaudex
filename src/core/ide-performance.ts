import { randomBytes } from 'node:crypto';
import { monitorEventLoopDelay, performance, PerformanceObserver } from 'node:perf_hooks';

const enabled = process.env.ANTICLAUDEX_PERF === '1';
export type Phase =
    | 'start' | 'inspect' | 'project' | 'restore' | 'merge' | 'compare'
    | 'write' | 'retire' | 'poll' | 'manual' | 'external' | 'providers'
    | 'skip' | 'lock' | 'noOp' | 'publish' | 'queue' | 'scan';

const syncSamples = new Map<Phase, number[]>();
const asyncSamples = new Map<Phase, number[]>();

export function nextOpId(): string {
    return randomBytes(4).toString('hex');
}

function record(target: Map<Phase, number[]>, name: Phase, elapsedMs: number): void {
    const values = target.get(name) ?? [];
    if (values.length === 512) values.shift();
    values.push(elapsedMs);
    target.set(name, values);
}

export function startPhase(name: Phase) {
    if (!enabled) return noop;
    const start = performance.now();
    return () => record(syncSamples, name, performance.now() - start);
}

export function startAsyncSpan(name: Phase, _opId?: string) {
    if (!enabled) return noop;
    const start = performance.now();
    return () => record(asyncSamples, name, performance.now() - start);
}

function noop() {}

export function timed<T>(phase: Phase, action: () => T): T {
    const end = startPhase(phase);
    try { return action(); } finally { end(); }
}

function summarize(source: Map<Phase, number[]>) {
    return Array.from(source, ([phase, times]) => {
        times.sort((a, b) => a - b);
        const quantile = (p: number) => Math.round(times[Math.ceil(times.length * p) - 1] * 100) / 100;
        return { phase, n: times.length, p50: quantile(.5), p95: quantile(.95), max: quantile(1) };
    });
}

export function startDiagnostics(role: 'host' | 'storage' | 'claude-code' | 'codex' | 'sizes', counters: () => unknown) {
    if (!enabled) return noop;
    const lag = monitorEventLoopDelay({ resolution: 10 });
    lag.enable();
    let gcCount = 0;
    let gcTotalMs = 0;
    let gcMaxMs = 0;
    let gcObserver: PerformanceObserver | undefined;
    try {
        gcObserver = new PerformanceObserver(list => {
            for (const entry of list.getEntries()) {
                gcCount++;
                gcTotalMs += entry.duration;
                if (entry.duration > gcMaxMs) gcMaxMs = entry.duration;
            }
        });
        gcObserver.observe({ entryTypes: ['gc'] });
    } catch {
        gcObserver = undefined;
    }
    let cpu = process.cpuUsage();
    const timer = setInterval(() => {
        const { heapUsed, rss } = process.memoryUsage();
        console.info('[Anticlaudex perf]', JSON.stringify({
            role,
            phases: summarize(syncSamples),
            asyncPhases: summarize(asyncSamples),
            gc: { count: gcCount, totalMs: Math.round(gcTotalMs * 100) / 100, maxMs: Math.round(gcMaxMs * 100) / 100 },
            heapUsed,
            rss,
            cpuProcess: process.cpuUsage(cpu),
            lag99Ms: lag.percentile(99) / 1e6,
            lagMaxMs: lag.max / 1e6,
            work: counters(),
        }));
        cpu = process.cpuUsage();
        gcCount = gcTotalMs = gcMaxMs = 0;
        syncSamples.clear();
        asyncSamples.clear();
        lag.reset();
    }, 30000);
    timer.unref();
    return () => {
        clearInterval(timer);
        lag.disable();
        gcObserver?.disconnect();
        syncSamples.clear();
        asyncSamples.clear();
    };
}
