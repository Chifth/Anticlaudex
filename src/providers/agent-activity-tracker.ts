// ─── Multi-Agent Execution & Unread Completion Tracker ────────────────────────
// Tracks live running state and unread completed tasks across all 4 agents:
//   - antigravity-gemini
//   - antigravity-claude
//   - claude-code
//   - codex
//
// Zero VS Code or DOM dependencies so state transitions are 100% unit-testable.

import type { AgentActivityStateMap, AgentKey, ExternalProviderId } from './types';

export interface TrackedAntigravityTrajectory {
    cascadeId: string;
    isRunning: boolean;
    stepCount: number;
    pool: 'gemini' | 'premium';
    isSubagent?: boolean;
}

export interface TrackedExternalSnapshot {
    provider: ExternalProviderId;
    isRunning: boolean;
    lastCompletedAtMs: number | null;
}

interface PreviousAntigravityState {
    isRunning: boolean;
    stepCount: number;
    pool: 'gemini' | 'premium';
}

interface PreviousExternalState {
    initialized: boolean;
    wasRunning: boolean;
    lastCompletedAtMs: number;
}

/**
 * Pure heuristic identifying whether an open IDE editor tab belongs to
 * Claude Code or Codex (ChatGPT) so viewing the tab clears unread badges.
 */
export function classifyTabAsExternalProvider(
    label: string | undefined,
    viewType?: string | undefined,
): ExternalProviderId | null {
    const combined = `${label || ''} ${viewType || ''}`.toLowerCase();
    if (!combined.trim()) { return null; }
    // Avoid misclassifying Anticlaudex's own dashboard tab as an external chat tab
    if (combined.includes('anticlaudex')) { return null; }
    if (combined.includes('claude code') || combined.includes('anthropic.claude-code') || combined.includes('claude-code')) {
        return 'claude-code';
    }
    if (combined.includes('codex') || combined.includes('chatgpt') || combined.includes('openai.chatgpt')) {
        return 'codex';
    }
    return null;
}

export class AgentActivityTracker {
    private antigravityInitialized = false;
    private prevAntigravity = new Map<string, PreviousAntigravityState>();
    private runningPools: Record<'gemini' | 'premium', boolean> = { gemini: false, premium: false };
    private unreadCascades = new Map<string, 'gemini' | 'premium'>();

    private externalRunning: Record<ExternalProviderId, boolean> = {
        'claude-code': false,
        codex: false,
    };
    private externalPrev: Record<ExternalProviderId, PreviousExternalState> = {
        'claude-code': { initialized: false, wasRunning: false, lastCompletedAtMs: 0 },
        codex: { initialized: false, wasRunning: false, lastCompletedAtMs: 0 },
    };
    private externalUnread: Record<ExternalProviderId, number> = {
        'claude-code': 0,
        codex: 0,
    };

    updateAntigravity(opts: {
        trajectories: readonly TrackedAntigravityTrajectory[];
        activeViewedCascadeId: string | null;
        windowFocused: boolean;
    }): void {
        const nextRunning: Record<'gemini' | 'premium', boolean> = { gemini: false, premium: false };
        const activeIds = new Set<string>();

        for (const tr of opts.trajectories) {
            if (!tr.cascadeId) { continue; }
            activeIds.add(tr.cascadeId);
            if (tr.isRunning) {
                nextRunning[tr.pool] = true;
            }

            if (this.antigravityInitialized) {
                const prev = this.prevAntigravity.get(tr.cascadeId);
                const finishedFromRunning = prev ? (prev.isRunning && !tr.isRunning) : false;
                // Also detect background completion that ran between poll intervals on non-subagent chats
                const completedBetweenPolls = Boolean(
                    prev
                    && !tr.isRunning
                    && !tr.isSubagent
                    && tr.stepCount > prev.stepCount,
                );
                if ((finishedFromRunning || completedBetweenPolls) && !tr.isSubagent) {
                    const isCurrentlyViewed = opts.windowFocused && opts.activeViewedCascadeId === tr.cascadeId;
                    if (!isCurrentlyViewed) {
                        this.unreadCascades.set(tr.cascadeId, tr.pool);
                    }
                }
            }

            this.prevAntigravity.set(tr.cascadeId, {
                isRunning: tr.isRunning,
                stepCount: tr.stepCount,
                pool: tr.pool,
            });
        }

        // Prune trajectories that no longer exist
        for (const id of [...this.prevAntigravity.keys()]) {
            if (!activeIds.has(id)) {
                this.prevAntigravity.delete(id);
            }
        }
        for (const id of [...this.unreadCascades.keys()]) {
            if (!activeIds.has(id)) {
                this.unreadCascades.delete(id);
            }
        }

        if (opts.windowFocused && opts.activeViewedCascadeId) {
            this.unreadCascades.delete(opts.activeViewedCascadeId);
        }

        this.runningPools = nextRunning;
        this.antigravityInitialized = true;
    }

    updateExternal(opts: {
        snapshot: TrackedExternalSnapshot;
        isTabFocused: boolean;
        windowFocused: boolean;
    }): void {
        const { provider, isRunning, lastCompletedAtMs } = opts.snapshot;
        const prev = this.externalPrev[provider];
        this.externalRunning[provider] = isRunning;

        const completedTs = lastCompletedAtMs ?? 0;
        const isCurrentlyViewed = opts.windowFocused && opts.isTabFocused;

        if (prev.initialized) {
            const stoppedRunning = prev.wasRunning && !isRunning;
            const newerCompletion = completedTs > prev.lastCompletedAtMs;
            if (stoppedRunning || newerCompletion) {
                if (!isCurrentlyViewed) {
                    this.externalUnread[provider] += 1;
                }
            }
        }

        if (isCurrentlyViewed && !isRunning) {
            this.externalUnread[provider] = 0;
        }

        this.externalPrev[provider] = {
            initialized: true,
            wasRunning: isRunning,
            lastCompletedAtMs: Math.max(prev.lastCompletedAtMs, completedTs),
        };
    }

    markViewedExternal(provider: ExternalProviderId): void {
        this.externalUnread[provider] = 0;
    }

    markViewedAntigravity(cascadeId: string): void {
        if (cascadeId) {
            this.unreadCascades.delete(cascadeId);
        }
    }

    markAllRead(agent?: AgentKey): void {
        if (!agent || agent === 'antigravity-gemini') {
            for (const [id, pool] of this.unreadCascades) {
                if (pool === 'gemini') { this.unreadCascades.delete(id); }
            }
        }
        if (!agent || agent === 'antigravity-claude') {
            for (const [id, pool] of this.unreadCascades) {
                if (pool === 'premium') { this.unreadCascades.delete(id); }
            }
        }
        if (!agent || agent === 'claude-code') {
            this.externalUnread['claude-code'] = 0;
        }
        if (!agent || agent === 'codex') {
            this.externalUnread.codex = 0;
        }
    }

    getState(): AgentActivityStateMap {
        let geminiUnread = 0;
        let claudeUnread = 0;
        for (const pool of this.unreadCascades.values()) {
            if (pool === 'gemini') { geminiUnread += 1; }
            else { claudeUnread += 1; }
        }
        return {
            'antigravity-gemini': {
                isRunning: this.runningPools.gemini,
                unreadCompleted: geminiUnread,
            },
            'antigravity-claude': {
                isRunning: this.runningPools.premium,
                unreadCompleted: claudeUnread,
            },
            'claude-code': {
                isRunning: this.externalRunning['claude-code'],
                unreadCompleted: this.externalUnread['claude-code'],
            },
            codex: {
                isRunning: this.externalRunning.codex,
                unreadCompleted: this.externalUnread.codex,
            },
        };
    }
}
