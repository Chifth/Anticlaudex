// English-only build contract suite for i18n-core, locale helpers, PlainCopyLint, and status bar messages.
import { describe, expect, it } from 'vitest';
import { type StateBucket } from '../src/durable-state';
import {
    CORE_TRANSLATIONS,
    DUAL_LAYER_TIPS,
    DUAL_LAYER_TIP_TOPICS,
    formatClockTime,
    formatNumber,
    getLanguage,
    lintPlainCopy,
    PHASE3_TRANSLATIONS,
    renderDualLayerTipCardInnerHtml,
    setCopyRegisterInMemory,
    t,
    tHtml,
    tReg,
    tRegHtml,
    translations,
    V2_GLOSSARY_KEYS,
} from '../src/i18n-core';

class MemoryBucket implements StateBucket {
    readonly store = new Map<string, unknown>();

    constructor(initial?: Record<string, unknown>) {
        if (initial) {
            for (const [k, v] of Object.entries(initial)) {
                this.store.set(k, v);
            }
        }
    }

    get<T>(key: string, defaultValue: T): T {
        return this.store.has(key) ? this.store.get(key) as T : defaultValue;
    }

    async update(key: string, value: unknown): Promise<void> {
        if (value === undefined) {
            this.store.delete(key);
            return;
        }
        this.store.set(key, value);
    }
}

describe('[i18n-parity-and-glossary] English-only build contract', () => {

    it('renders backend connection status labels in English', () => {
        expect(t('statusBar.backendNotFound')).toContain('Antigravity backend not found');
        expect(t('statusBar.backendConnectionLost')).toContain('Connection to the Antigravity backend was lost');
    });
});
