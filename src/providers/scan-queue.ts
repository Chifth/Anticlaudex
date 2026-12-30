import { Worker } from 'node:worker_threads';

interface ScanJob<T, R> {
    input: T;
    done: (result: R) => void;
    failed: () => void;
}

/** One independent persistent worker per scanner, at most one follow-up request. */
export class ScanQueue<T, R> {
    private worker?: Worker;
    private active?: ScanJob<T, R>;
    private pending?: ScanJob<T, R>;

    clear(): void {
        const worker = this.worker;
        this.worker = this.active = this.pending = undefined;
        if (worker) void worker.terminate().catch(() => {});
    }

    scan(script: string, job: ScanJob<T, R>): void {
        if (this.active) {
            this.pending = job;
            return;
        }
        this.active = job;
        try {
            if (!this.worker) {
                const worker = this.worker = new Worker(script, { execArgv: [], workerData: { anticlaudex: 'scan' } });
                const unavailable = () => {
                    if (worker !== this.worker) return;
                    const latest = this.pending ?? this.active;
                    this.clear();
                    latest?.failed();
                };
                worker.on('error', unavailable);
                worker.on('exit', unavailable);
                worker.on('message', (message: { ok: boolean; value: R }) => {
                    if (worker !== this.worker || !this.active) return;
                    const current = this.active;
                    const next = this.pending;
                    this.active = this.pending = undefined;
                    if (next) this.scan(script, next);
                    // Deliver interim results too, so frequent polls cannot starve the UI.
                    if (message.ok) current.done(message.value);
                    else current.failed();
                });
                worker.unref();
            }
            this.worker.postMessage(job.input);
        } catch {
            this.clear();
            job.failed();
        }
    }
}
