import { afterEach, describe, expect, it } from 'vitest';
import {
    DUAL_LAYER_TIP_TOPICS,
    DUAL_LAYER_TIPS,
    getCopyRegister,
    getLanguage,
    lintPlainCopy,
    renderDualLayerTipCardInnerHtml,
    setCopyRegisterInMemory,
    t,
    tReg,
    type CopyRegister,
} from '../src/i18n-core';
import { buildAboutTabContent } from '../src/webview-about-tab';
import { buildMonitorDocumentHtml } from '../src/webview-document';
import { getScript } from '../src/webview-script';
import { buildSettingsContent, buildUpdateStatusPillHtml, DEFAULT_MONITOR_DOCUMENT_SETTINGS } from '../src/webview-settings-tab';
import { extractAttributeValues } from './helpers/rich-tip-contract';

const language = getLanguage();
const register = getCopyRegister();

afterEach(() => {
    setCopyRegisterInMemory(register);
});

// Inspect the JSON passed to the client without running the bundle or a host.
function strings(copyRegister?: CopyRegister): Record<string, string> {
    const source = getScript({ copyRegister });
    const prefix = '__ACM_WEBVIEW_FACTORY__.mountWebviewClient(';
    const start = source.lastIndexOf(prefix);
    expect(start).toBeGreaterThan(0);
    return JSON.parse(source.slice(start + prefix.length, source.lastIndexOf(');})();'))).strings;
}

describe('Settings and shared wording', () => {

    it.each(['ide', 'app-sidecar'] as const)('keeps unknown storage separate from measured zeros in %s', surface => {
        const options = { surface, settings: { showPanelHoverTooltips: false, quotaDirectionMode: 'used' as const } };
        const storageCard = (html: string) => {
            const card = html.match(/<details[^>]*id="settingsBackupCard"[^>]*>[\s\S]*?<\/details>/)?.[0] ?? '';
            expect(card).toContain('id="storageHealthCard"');
            expect(card).not.toMatch(/示例|45k\/1M|Cache 84%/);
            return card;
        };
        const missing = buildSettingsContent([], undefined, undefined, options);
        const unknown = storageCard(missing);
        expect(unknown).toContain('data-state-within-budget="unknown"');
        expect(unknown).toContain('class="storage-stat-val">Unknown / 1.50 MB</span>');
        expect(unknown).not.toMatch(/0 B \/ 1\.50 MB|data-orphan-count="0"|class="storage-stat-val">0</);
        expect(unknown).toContain('id="storageCheckBtn"');
        expect(unknown).toContain('id="storageOptimizeBtn"');
        expect(missing).toContain('aria-describedby="panelHoverTooltipsHint"');
        expect(missing).toContain('aria-describedby="backupScope"');
        expect(missing).toContain('local overlay consent');
        expect(missing).toMatch(/id="toggleQuotaLabel">Used<\/span><code>15%<\/code>/);
        const empty = storageCard(buildSettingsContent([], {
            stateFileExists: true, stateFilePath: '[masked]', stateFileSizeBytes: 0,
            stateFileOpenWarnBytes: 1024, calendarDayCount: 0,
        }, undefined, { ...options, orphanBucketCount: 0 }));
        expect(empty).toContain('class="storage-stat-val">0 B / 1.50 MB</span>');
        expect(empty).toContain('class="storage-stat-val">0 B</span><span class="storage-stat-label">File Size');
        expect(empty).toContain('class="storage-stat-val">0</span><span class="storage-stat-label">Calendar Days');
        expect(empty).toContain('id="storageCheckBtn"');
        expect(empty).toContain('id="storageOptimizeBtn" data-action="optimizeStorage" disabled');
        expect(empty).toContain('data-state-within-budget="true"');
        expect(empty).not.toContain('id="storageBloatHint"');
        const bloated = storageCard(buildSettingsContent([], {
            stateFileExists: true, stateFilePath: '[masked]', stateFileSizeBytes: 2_000_000,
            stateFileOpenWarnBytes: 1024, calendarDayCount: 5,
        }, undefined, options));
        expect(bloated).toContain('data-state-within-budget="false"');
        expect(bloated).toContain('id="storageBloatHint"');
    });

    it.each(['checking', 'applying', 'applied', 'throttled', 'error'] as const)(
        'does not infer a current release from a timestamp while %s', status => {
            const view = { status, checkedAt: 1234 };
            const result = buildUpdateStatusPillHtml('2.0.0', view);
            expect(result.updateAvailable).toBe(false);
            expect(result.pillHtml).not.toMatch(/已是最新|up to date/i);
            const about = buildAboutTabContent('2.0.0', { updateStatus: view });
            expect(about).not.toContain('data-about-update-status="up_to_date"');
            expect(about).toContain('data-navigate-tab="updates"');
        },
    );
});
