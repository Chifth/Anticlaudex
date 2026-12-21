import { type CopyRegister, getCopyRegister, t } from './i18n';
import { CDP_DIAG_SHARED, STG_SHARED } from './webview-settings-tab';
import {
    SUBSCRIPTION_PLAN_PRESET_ORDER,
    SUBSCRIPTION_PLAN_PRESETS,
} from './cli-usage-scanner';
import { collectPricingInputOverrides } from './client/pricing-overrides';
import {
    WEBVIEW_CLIENT_BUILD_ID,
    WEBVIEW_CLIENT_BUNDLE,
} from './client/generated/client-bundles.generated';
import type { WebviewClientBootstrapConfig } from './client/webview-config-types';

interface WebviewClientA11yConfig {
    tabChanged: string;
    panelFrozen: string;
    panelResumed: string;
    lockAnchored: string;
    lockReleased: string;
    workerInspected: string;
    memberOpening?: string;
    memberStillOpening?: string;
    memberOpenFailed?: string;
    returnedToMain: string;
    settingsSaved: string;
    settingsSaveFailed: string;
    privacyMasked: string;
    privacyRevealed: string;
    backupImported: string;
    backupImportFailed: string;
    handoffLoading: string;
    handoffFailed: string;
}

type WebviewClientConfigPayload = WebviewClientBootstrapConfig & { a11y: WebviewClientA11yConfig };

export { collectPricingInputOverrides, WEBVIEW_CLIENT_BUILD_ID };

const SUBSCRIPTION_PLAN_PLACEHOLDERS: Readonly<Record<string, string>> = Object.fromEntries(
    SUBSCRIPTION_PLAN_PRESET_ORDER
        .filter((planId) => SUBSCRIPTION_PLAN_PRESETS[planId].monthlyUsd > 0)
        .map((planId) => [planId, String(SUBSCRIPTION_PLAN_PRESETS[planId].monthlyUsd)]),
);
const DEFAULT_SUBSCRIPTION_FEE_PLACEHOLDER = String(SUBSCRIPTION_PLAN_PRESETS['google-ai-pro'].monthlyUsd);

/**
 * Serialize a JS value safely for embedding inside an inline `<script>` tag.
 * Escapes `<`, `>`, `&`, U+2028, and U+2029 so no string can break script boundaries.
 */
function safeJsonForInlineScript(value: unknown): string {
    return JSON.stringify(value)
        .replace(/</g, '\\u003c')
        .replace(/>/g, '\\u003e')
        .replace(/&/g, '\\u0026')
        .replace(/\u2028/g, '\\u2028')
        .replace(/\u2029/g, '\\u2029');
}

const WEBVIEW_STRINGS_CATALOG = `copiedText\t✓\tCopied
savedText\t✓\tSaved
resetText\t✓\tReset
openingText\t\tOpening...
revealingText\t\tRevealing...
openedText\t✓\tOpened
revealedText\t✓\tRevealed
openFailedText\t\tOpen failed
revealFailedText\t\tReveal failed
invalidBillingDayText\t\tCheck the value
invalidPricingText\t\tEnter a non-negative price in every field of each row, or clear the entire row.
checkingUpdatesText\t\tChecking...
upgradingText\t\tUpgrading...
upToDateText\t✓\tUp to date
updateAvailableText\t\tUpdate available
upgradeDoneText\t✓\tFiles updated. Reload the plugin.
exportedText\t\tExport requested
cdpCheckingText\t\tChecking CDP...
cdpLauncherCreatingText\t\tCreating launcher...
cdpLauncherRemovingText\t\tRemoving launcher...
cdpLauncherActionFailedText\t\tLauncher action failed
closeTipAriaText\t\tClose tip
grLoadedText\t✓\tLoaded
grFailedText\t\tAction failed
grStandaloneBlockedText\t\tRequires App sidecar or IDE window (blocked in standalone browser).
privacyRemaskingText\t\tHiding private details…
privacyRemaskFailedText\t\tRefresh failed. Private details remain hidden.
privacyRetryBtnText\t\tRetry
handoffStaleRevisionText\t\tContext changed. Reopen the handoff preview.`;

function buildWebviewClientConfig({ buildId, copyRegister = getCopyRegister() }: WebviewScriptOptions): WebviewClientConfigPayload {
    const d = CDP_DIAG_SHARED;
    const stringsMap: Record<string, string> = {};
    for (const [k, en] of Object.entries(STG_SHARED)) {
        stringsMap[k] = en;
    }
    for (const line of WEBVIEW_STRINGS_CATALOG.split('\n')) {
        if (!line) { continue; }
        const [k, pfx, en] = line.split('\t');
        if (k) { stringsMap[k] = pfx ? `${pfx} ${en}` : en; }
    }
    stringsMap.cdpDiagHostMissingText = `${d.hostMissingPrefixEn}${d.stepsEn}`;
    stringsMap.cdpDiagMissingText = `${d.missingPrefixEn}${d.hostMissingPrefixEn}${d.stepsEn}`;
    stringsMap.cdpDiagInstalledDarwinText = `${d.instPrefixEn}${d.darwinTailEn}, then click Recheck CDP.`;
    stringsMap.cdpDiagInstalledWinText = `${d.instPrefixEn}${d.winTailEn}, then click Recheck CDP.`;
    stringsMap.cdpDiagInstalledLinuxText = `${d.instPrefixEn}${d.linuxTailEn}, then click Recheck CDP.`;
    stringsMap.cdpDiagMissingPortPrefixText = d.missingPrefixEn;
    stringsMap.cdpDiagUnreachableTpl = d.unreachableEn;
    stringsMap.cdpDiagNoHubTpl = d.noHubEn;
    stringsMap.cdpDiagWsErrorTpl = d.wsErrorEn;
    stringsMap.cdpDiagEvalErrorTpl = d.evalErrorEn;
    stringsMap.cdpDiagConnectedTpl = d.connectedEn;
    stringsMap.emptyAccountPopoverHtml = `<p class="empty-msg">${'No account data yet.'}</p>`;
    // A register change can arrive before the next full shell render.
    stringsMap.quotaCopyRegister = copyRegister;
    const quotaCopy = (key: string, plain: string, technical: string) => {
        stringsMap[key] = copyRegister === 'technical' ? technical : plain;
        stringsMap[key + 'Alt'] = copyRegister === 'technical' ? plain : technical;
    };
    quotaCopy('pinBaselineText', 'Save as reference', t('quota.action.pinBaseline'));
    quotaCopy('unpinBaselineText', 'Unpin reference', t('quota.action.unpinBaseline'));
    quotaCopy('baselinePinnedText', 'Reference saved', t('quota.provenance.pinned'));
    quotaCopy('baselineUnpinnedText', 'Reference unpinned', 'Unpinned baseline');
    quotaCopy('agyCalibrateBtnText', 'Check latest quota', t('quota.agyUsage.calibrate'));
    quotaCopy('agyCalibratingText', 'Checking…', t('quota.agyUsage.calibrating'));
    quotaCopy('agyCalibratedText', 'Quota checked', t('quota.agyUsage.calibrated'));
    stringsMap.agyNotFoundText = t('quota.agyUsage.notFound');
    stringsMap.agyCooldownText = t('quota.agyUsage.cooldown');
    return {
        buildId: buildId || WEBVIEW_CLIENT_BUILD_ID,
        subscriptionPlanPlaceholders: SUBSCRIPTION_PLAN_PLACEHOLDERS,
        defaultSubscriptionFeePlaceholder: DEFAULT_SUBSCRIPTION_FEE_PLACEHOLDER,
        a11y: {
            tabChanged: t('a11y.tabChanged'),
            panelFrozen: t('a11y.panelFrozen'),
            panelResumed: t('a11y.panelResumed'),
            lockAnchored: t('a11y.lockAnchored'),
            lockReleased: t('a11y.lockReleased'),
            workerInspected: t('a11y.workerInspected'),
            memberOpening: t('swarm.opening'),
            memberStillOpening: t('swarm.stillOpening'),
            memberOpenFailed: t('swarm.openFailed'),
            returnedToMain: t('a11y.returnedToMain'),
            settingsSaved: t('a11y.settingsSaved'),
            settingsSaveFailed: t('a11y.settingsSaveFailed'),
            privacyMasked: t('a11y.privacyMasked'),
            privacyRevealed: t('a11y.privacyRevealed'),
            backupImported: 'Settings backup imported',
            backupImportFailed: 'Settings backup import failed',
            handoffLoading: 'Preparing handoff preview…',
            handoffFailed: 'Could not prepare handoff preview',
        },
        strings: stringsMap as unknown as WebviewClientBootstrapConfig['strings'],
    };
}

export interface WebviewScriptOptions {
    buildId?: string;
    copyRegister?: CopyRegister;
}

/**
 * Returns the complete `<script>` block content (without `<script>` tags).
 * Consumes the independently typechecked & esbuild-bundled browser client
 * (`src/client/browser/webview-main.ts`) with safe inline JSON serialization.
 */
export function getScript(options: WebviewScriptOptions = {}): string {
    const config = buildWebviewClientConfig(options);
    return `(function(){${WEBVIEW_CLIENT_BUNDLE};return __ACM_WEBVIEW_FACTORY__.mountWebviewClient(${safeJsonForInlineScript(config)});})();`;
}
