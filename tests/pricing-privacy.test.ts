import { describe, expect, it } from 'vitest';
import { buildMonitorTabsPayload } from '../src/webview-document';
import { buildPricingTabContent } from '../src/pricing-panel';
import { PricingStore } from '../src/pricing-store';

const label = 'Fixture user demo@example.test (High)';
const unsafe = /demo@example|demo%40example|demo[-_]example|Fixture user|private@example|Users.sensitive/i;
const rates = { input: 17, output: 5, cacheRead: 1, cacheWrite: 2, thinking: 3 };

describe('pricing privacy', () => {
    it('masks both role labels by default, retaining the explicit local view', () => {
        const params = { pricingStore: new PricingStore(), orchestratorSettings: {
            configuredOrchestratorModel: 'MODEL_A', configuredExecutorModel: 'MODEL_B',
            effectiveOrchestratorModel: 'MODEL_A', effectiveExecutorModel: 'MODEL_B',
            effectiveOrchestratorLabel: label, effectiveExecutorLabel: 'C:\\Users\\sensitive',
            roles: { orchestrators: [], executors: [] }, orchestratorCandidates: [], executorCandidates: [],
            isCustomOrchestrator: true, isCustomExecutor: true, mode: 'custom' as const,
        } };
        expect(buildMonitorTabsPayload(params).pricing).not.toMatch(unsafe);
        expect(buildMonitorTabsPayload({ ...params, privacyMasked: false }).pricing).toContain(label);
    });

    it('masks monthly tooltip keys after aggregation and keeps public inputs editable', async () => {
        const store = new PricingStore();
        await store.set('public-sku', rates);
        const html = buildPricingTabContent(null, store, {
            year: 2027, month: 1, cycleCount: 1, earliestDate: '2027-01-01', grandTotal: 5,
            models: [label, 'private@example.test', '/Users/sensitive/project'].map(name => ({
                name, totalCost: 1.25, inputTokens: 10, outputTokens: 0, thinkingTokens: 0, calls: 1, credits: 0,
            })),
        }, undefined, undefined, false, { privacyMasked: true });
        expect(html).not.toMatch(unsafe);
        expect(html).toContain('Private model');
        expect(html.match(/data-model="public-sku"/g)).toHaveLength(4);
        expect(html).toContain('id="pricingSaveBtn"');
    });

    it('does not expose or replace a private override when saving would drop it', async () => {
        const pricingStore = new PricingStore();
        await pricingStore.set(label, rates);
        const html = buildMonitorTabsPayload({ pricingStore, privacyMasked: true }).pricing;
        expect(html).not.toMatch(unsafe);
        expect(html).not.toContain('id="pricingSaveBtn"');
        expect(html).toContain('A saved model key is private');
        expect(pricingStore.getCustom()).toEqual({ [label]: rates });
        expect(buildMonitorTabsPayload({ pricingStore, privacyMasked: false }).pricing).toContain(label);
    });
});
