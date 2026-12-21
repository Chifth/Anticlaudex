# Changelog Archive

> [Current changelog](../CHANGELOG.md) · [1.18.5](releases/1.18.5.md) · [1.18.4 and earlier](#1184-english)
>
> The first entry preserves the original v2 draft for reference. Use the [current product guide](../PRODUCT.md) and [verification guide](qa/verification.md) for implementation and acceptance.
>

## 2026-12-09 · v2.0.0 planning draft

### English

- **7-Tab + 3-Drawer Dashboard & SANROKstudio 8-State Design System:** Expands the shared App Sidecar (`AUX_PANE` `360px` & `SIDEBAR` wide) and IDE VSIX panel to **Overview · Requests · Sessions · Context · Usage & Cost · Quotas · Settings** + topbar **`ⓘ About`** with keyed 4-second incremental DOM patching (preserving CJK IME, focus, scroll, drafts, and non-modal `<aside id="acmPersistentDrawerRoot">`) and all 18 legacy tab aliases (`186` route spellings). Introduces 42-token `宣纸 Paper (#EDEAE4)` · `松烟 Ink (#1F2829)` · `Light` · `Dark` + High Contrast themes × 12 opaque `acm-pat-*` colorblind-safe SVG `<pattern>`s, `0ms` opposite-polarity cuts, a 56-key Plain ↔ Technical (`tok/s`) glossary, 17 dual-layer `?` explain cards, and 1-click Takeaway CTAs.
- **Context Anatomy (`Tab 4`), Resumable `16 MiB`/tick Transcript Scanner & `ctxtext` Secret Scrubber:** Reconciles `7+1` context partitions across a 2-level `share^0.35` Squarified Treemap ↔ exact `400`-cell Hamilton Waffle, 4-facet weighted Health Ring, `slug` + `realpath` deduplicated skill frontmatter sizer, `0.45..0.92 × compactionLimit` Space-Saving Simulator (`Off/32K/16K/8K/4K` tool trim + conditional Claude `5m vs 1h`), and Drawer 3 (`ctxtext-inspector.ts` stateful 18-category pre-pagination secret scrubber, 6-field `mcp_config.json` structural summary, `<= 20,000`-unit grapheme-safe chunks, and `<= 256 KiB` transient image preview).
- **Virtualized Requests (`Tab 2` + Waterfall Drawer 1) & Fork-Deduplicated Swarm Sessions (`Tab 3` + Turn Drawer 2):** Retires legacy `activity-panel.ts` HTML builders in favor of a `>= 2,500`-row virtualized Request ledger (`<= 60` mounted DOM rows), 7-metric Bar / Fritsch-Carlson Line chart, Top-7 leaderboard, full-set OWASP-hardened CSV export (`escapeCsvCell`), and conserved 5-stage Waterfall Drawer 1 (`thinkingMsEst + decodeMsEst === totalStreamingMs`). Upgrades **Sessions** with depth-16 fork-prefix-deduplicated Swarm `Roll-up ↔ Self` trees (keeping single-window Context `%` and `'killed'` worker history), 1:1 turn-`k` staircase sparklines (`↓` compaction & `↺` rewind), Turn `k / N` Drawer 2, and a 6-KPI + 4-card **Activity Bento** (`7×24` matrix, 6-bin depth histogram, top skills, 9-category Tool Mix + 16-week trend).
- **Empirical Cache, Pool-Weighted Quotas (`Tab 6`), `371`-Day Heatmap (`Tab 5`) & Nano Banana 3 (`M470`):** Adds **Nano Banana 3** (`gemini-nano-banana-3` / `MODEL_PLACEHOLDER_M470`, `131,072` context / `65,536` max output, isolated `image:MODEL_PLACEHOLDER_M470` pool, Sidecar `applyModelCatalogSync` parity, and `#gemini-nano-banana-3` pricing reference) alongside Gemini 4 and dated `2026-10-07` Claude Opus/Sonnet 5.5 `cacheWrite5m`/`1h` (`$5/$8` & `$2.50/$4`) tariffs; implements the 32-case empirical cache engine, `Remaining First` Quotas (`1× API-$ ↔ Pool-Baseline Neon 1× Eqv` with `Carbon/Argon w=3` & `7d = 4.0× 5h`, float-tolerant `L1 >= 0.15 - 1e-9`, `60m` `7d` grace, 7-state strict-precedence OLS incl. `reset_time_unknown`, `±5%` pace deadband, untouched `100%` pool preservation), and a `53–54`-column `371`-day Monday-aligned quartile heatmap with 3-field DST offset splitting across 10 currencies.
- **5 Ambient Surfaces (A1–A5), Zero-PII `telemetry-v2/` Storage & Antigravity ToS Clause 6 Hardening:** Upgrades A1 App TopBar (`< 1,843 B` envelope, `<= 640 B` `'bridge'|'inert'` fallback, 5-tab Popover incl. `'cost'`, `409 StaleMemberHandle` guard), A2 `26/28/30/32px` 7-arc Composer Ring (`>= 9px`), A3 IDE Status Bar + 8-state Base64 SVG Hover (`2,400 / 3,200 / 5,200` atomic caps + 7-tab footer), A4 zero-CDP 6-chip `#nativeHudHost`, and A5 pure-stdin `agy-statusline.mjs` (`--show-cache`, `--quota-mode`, `--lang`, `--privacy-mask`, OSC-8 strip, 2-col grapheme width). Moves heavy state into generation-addressed `telemetry-v2/` shards (`state-v1.json <= 1.5 MB`, lossless v1 migration, `acct-<hmac>` zero-plaintext-email storage, `_rawResponse` dropped, 3-tier read-only SQLite, `pendingLaunchNonces` per-panel session isolation, zero-subprocess `shared-rpc-lease.json` with `>=60s`/`>=180s` floors and `0 RPC/min` idle sleep, 4-path Global Rules `EBLANKSAVE`/`ECONFLICT` guards, and 10-rule AST/bundle ToS audit gate).

[Release notes](releases/2.0.0.md)

<a id="1184-english"></a>

## [1.18.4] - 2026-12-04

### English

- **Passive 5h & Weekly Implied Quota Cap Estimation (`Est. API-Eqv Cap`):** Estimates each shared pool's API-equivalent capacity and remaining/used value from local token rates and IEEE-754 `RetrieveUserQuotaSummary` float burn (`>=1%` preliminary, `>=5%` calibrated, with automatic historical-median and pinned-baseline fallback at `100%`), guarded against `100%` plateaus, `0%` AI Credit overages, offline/multi-device drops, and BYOK/unpriced calls. Includes 1-click **Pin / Unpin Baseline**, cache/model **Workload Mix Shift** attribution, 10-currency + custom FX + privacy mask support, and optional `~$` readouts across Overview, Models & Quotas (**Cycle Quota History**), Usage & Cost (**Plan ROI**), Account Popover, `/context`, Native HUD (`showQuotaValue`), CDP Overlays, IDE Status Bar (`statusBar.showQuotaValue`), and `agy-statusline.mjs` (`--show-quota-value`).
- **Official `agy usage --json` (`agy >= 1.5.23`) Integration:** Shared camelCase/snake_case quota parser, non-blocking low-frequency (`>=5m`) automatic fallback when no Language Server quota summary is reachable, and 1-click **Calibrate via `agy usage`** (`10s` cooldown) with email-less `unverified_cli` estimator isolation and read-only display fallback.
- **Multi-Step Tool-Use Ledger Fix ([Issue #89](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/89)):** Replaced bare `executionId` deduplication across `GMTracker`, `DailyLedger`, `DailyStore`, `DurableState` 3-way merge, and `CliUsageScanner` (`.db`/`.jsonl`) with step-anchor keys (`exec:<id>|step:<minStep>`) and zero-double-count `v1.18.3 -> v1.18.4` upgrade migration so Today's Ledger, Recorded Local Total, Today/Cumulative Cost, Subscription Plan ROI, and Calendar count every step call accurately.
- **Call-Log Reset Archival, Friendly Model Names & Full Timestamps:** Fixed 7-day subagent call leaks after pool resets (`M530` `gemini-4-hydrogen-tiered-high` `/teamwork` calls, restored `lifetimeCalls` baselines, and undated call bounds), normalized raw `responseModel` slugs across Recent Model Calls / Sessions / Status Bar, expanded catalog specs (`M50`, `M198`, `M530`/`M531`, `M578`, `M322`, `GEMINI_2_5_FLASH*`, `claude-opus-4-6`, `gpt-oss-120b`), standardized timestamps to `YYYY-MM-DD HH:mm:ss`, and added the **Current Cycle / Today** vs **All Retained History** scope toggle.

[Release notes](releases/1.18.4.md)

## [1.18.3] - 2026-11-30

### English

- Recent Activity requests new steps with an overlap. If a large conversation exceeds the RPC response limit, the monitor can resume from a smaller tail without renumbering steps. Thanks to @orangeezhu for reporting the stall and contributing a late-discovery regression case. [Issue #86](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/86) · [PR #87](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/87)
- The Global Rules editor recognizes `AGENTS.md` and `GEMINI.md` in both `~/.gemini/config/` and `~/.gemini/`. It edits the displayed file and requires a reload if the selected path changes before save. Thanks to @gitstq for the four-path detection proposal. [PR #85](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/85)
- Overview, Models & Quotas and the IDE status bar now show the host's shared quotas even when the model picker is empty or incomplete. The status bar and Overview prefer live pool readings over older model-level values.
- Fixed a Windows build failure where the bundler treated drive-letter and UNC entry paths as external packages. Runtime dependency checks still apply to imports.

[Release notes](releases/1.18.3.md)

## [1.18.2] - 2026-11-29

### English

- **Models & Quotas** shows the shared model quota once in the App and IDE. The account section links to it instead of repeating the cards; AI credits and the monthly expiry reminder remain separate. [Release notes](releases/1.18.2.md)

## [1.18.1] - 2026-11-28

### English

- After a full compaction, Overview shows an estimate until the next planner measurement arrives. A missing estimate is displayed as unavailable. Delayed calls, branch changes and manual refresh can update an idle session.
- Model Calls can recover missing worker timestamps from matching planner steps. Recent worker calls appear in chronological order while the root stays selected.
- Usage & Cost uses retained model usage and call dates for settlements. Strict pricing excludes inherited mapped costs for unpriced Orchestrator calls. The App and IDE use the same ledger day for historical rates.
- Fixed Node detection in a fresh PowerShell session and local installation from paths containing spaces.
- Added English and Chinese walkthroughs, light-theme galleries and Chinese guides. [Release notes](releases/1.18.1.md)

## [1.18.0] - 2026-11-28

### English

- **Inspect a swarm member.** In Overview or Sessions, expand **Member details** to see the member’s last reported state and available measurements. Choose **Open member overview** to read that member directly. **Back to Main** returns to the root. The App and IDE also show members missing from the host’s public session list when a local swarm manifest identifies them.
- **Read the group estimate.** Usage & Cost shows how many members have call records. Each recorded call counts once toward its group. A worker with no recorded calls has no estimate. The current group’s session history and the ledger for the selected period have separate labels.
- **Find model limits and quota.** Expand **Model Info** under Models & Quotas, then a model name to see its limits and reference rates. Open multiple models to compare them. **Lower remaining quota** selects between the 5-hour and weekly windows. The reading names the selected window, for example **Weekly quota remaining 71%**.
- **Find updates and credit settings.** **Version & Updates** is first in Settings. About links directly there. **Set credits expiry day** in Overview opens Models & Quotas and focuses the monthly expiry field for the current account. [Release notes](releases/1.18.0.md)

## [1.17.11] - 2026-11-27

### English

- **Three-Platform Zero-Patch Persistent CDP Launcher Upgrade, `CDP` Icon Badges & Pinning Guides (`src/app/cdp-launcher.ts`, `src/app/cdp-injector.ts`, `scripts/install-app-plugin.mjs`):**
  - **macOS `/Applications` priority, stale cleanup & native `CDP` badge:** Prefers writable `/Applications/Antigravity (CDP).app` (automatically falling back to `~/Applications/Antigravity (CDP).app`), cleans up any stale copy in the alternate directory safely (`basename === 'Antigravity (CDP).app'`), inspects & removes across both directories, composites a zero-dependency `CDP` corner badge onto the copied icon via JXA AppKit + `sips` + `iconutil` (silently falling back to raw `icon.icns`), and documents Finder-drag Dock pinning (warning against clicking *Keep in Dock* on the running `Antigravity` icon).
  - **Windows OneDrive-aware Desktop, direct `.lnk` shortcuts & `CDP` `.ico` badge:** Resolves Desktop via UTF-8 PowerShell `[Environment]::GetFolderPath('Desktop')`, points Desktop & Start Menu `.lnk` shortcuts directly at `Antigravity.exe` with `--remote-debugging-port=0` and `WindowStyle=1` (native Pin to Taskbar, zero CMD flash), removes legacy `launch-antigravity-cdp.cmd`, and generates a `.NET System.Drawing` PNG-embedded `.ico` with a `CDP` badge (falling back to `Antigravity.exe,0`).
  - **Linux Snap/AppImage process detection, non-killing conflict notice & `CDP` SVG badge:** Detects running Antigravity across standard binary, Snap, and AppImage via `ps | awk` while excluding `antigravity-cdp`/helpers/`language_server`/crashpad/IDE, shows a non-killing conflict notice (`zenity` → `kdialog` → `notify-send` → `stderr`), generates `~/.local/share/icons/hicolor/scalable/apps/antigravity-cdp.svg` (removed on uninstall), sets `StartupWMClass=Antigravity` with Ubuntu Dock guidance, and refreshes the desktop database via best-effort `update-desktop-database`. Full 100% parity between `src/app/cdp-launcher.ts` and `scripts/install-app-plugin.mjs`.
- **Fixed Cross-Session Context Usage Jumps (`54% → 9%` Flicker), Swarm Worker Isolation & Hub `focusConversation` Hook (`src/conversation-selector.ts`, `src/tracker.ts`, `src/app/host-bridge.ts`, `src/app/sidecar-runtime.ts`, `src/app/sidecar-server.ts`, `src/app/sidecar-types.ts`, `src/app/cdp-injector.ts`, `src/app/cdp-overlay-assets.ts`):**
  - **Clean `0%` brand-new conversation startup:** Introduced `hostPending` (gated strictly to live UI/CDP/query focus, never static startup `ANTIGRAVITY_CONVERSATION_ID`), `hostNewConversationPending`, `deletedConversationIds`, and `newlyCreatedIds` tracking so starting a brand-new conversation renders clean `0%` / `0 tokens` instead of briefly flashing an older/background `54%` session; `processSteps([])` returns `contextUsed: 0` (eliminating phantom `10_000` overhead), and `getAllTrajectories()` falls back to `createdTime` when `lastModifiedTime` is empty.
  - **Swarm worker / subagent isolation & auto-follow preemption guard:** Extended `getAllTrajectories()` metadata extraction, `extractLinkedSubagentIds()` (`CORTEX_STEP_TYPE_SWARM` / `SPAWN_SUBAGENT` / `INVOKE_SUBAGENT`), and `isSubagentTrajectory()` `.gemini/antigravity/worktrees/.../swarm-*` worktree/branch detection (keeping Swarm coordinators as main conversations) so concurrent Swarm workers and background `lastModifiedTime` bumps never hijack an active/new main conversation in default `auto_follow` mode.
  - **Atomic telemetry refresh & live Hub focus sync (`focusConversation`):** Added a monotonic `telemetryRefreshSeq` epoch in `refreshActiveConversationTelemetry()` to commit `currentUsage`, `contextBreakdown`, `turnDiagnostics`, and raw step caches atomically (plus strict `cascadeId` matching in `buildCdpOverlayPayload()` and `computeLiveCostSnapshot()`); updated `host-bridge.ts` to react immediately to `window.sidecar.conversationId` changes/clears; and wired Trusted-Types-safe `detectHubConversationFocus()` + deduplicated `syncHubConversationFocus()` over the validated `focusConversation` loopback bridge action (`POST /api/overlay/action`, `CDP_OVERLAY_SCRIPT_VERSION = '1.17.11'`).
- **Unified Body-Level Adaptive Rich Popover Engine (`#acmRichTipPopover` — `src/webview-document.ts`, `src/webview-script.ts`, `src/webview-editorial-styles.ts`, `src/webview-styles.ts`):**
  - Mounted a single body-level `#acmRichTipPopover` (`position: fixed; z-index: 950`, max `300×340px` scrollable) supporting `[data-tip-body]`, `[data-tip-html-id]` (`<template>` cloning), `[data-popover-key]`, `[data-tip-title]`, `[data-tip-meta]`, `.rich-tip-disabled-wrap`, and legacy `[data-tooltip]` fallback while neutralizing clipped CSS `[data-tooltip]::after` rules and suppressing native browser `title` double-tooltips.
  - Added CSS `zoom` (`zoomLevel / 100`, `80%–150%`) coordinate scaling, top/bottom auto-flip (zero topbar `y=0` clipping), `320px` `AUX_PANE` clamping, 180ms hover grace timer cancelled on popover entry, click/`Enter`/`Space` pin + `×`/outside/`Esc` dismiss, nested button guards, `switchTab` dismiss, and flicker-free 5s `applyIncrementalUpdate` re-anchoring by `data-popover-key`.
- **Context Breakdown Overhaul (`src/context-breakdown.ts`, `src/webview-overview-tab.ts`, `src/webview-editorial-styles.ts`, `src/webview-script.ts`):**
  - Added per-category Top 3 `topItems` (extracted before global `MAX_LARGEST_ITEMS = 5`), bilingual `descEn`/`descZh`/`tipEn`/`tipZh` for all 9 categories + `CONTEXT_FREE_SPACE_META`, and a calibrated 9-category 4-theme palette (Dark, Light, High-Contrast Dark, and fixed High-Contrast Light / `forced-colors`).
  - Added hover quick popovers + click-lock inline diagnostic drawer (`#ctxSelectedDrawer` backed by `<template data-ctx-drawer-cat="...">` showing Top 3 items & optimization advice, surviving 5s incremental refreshes), responsive `10×10` dot matrix at `<=420px`, and aligned Native HUD context danger threshold to `>=80%`.
- **Full 8-Tab, Topbar/Native HUD, Account Popover & CDP Overlay Terminology Unification & UX Fixes (`src/webview-overview-tab.ts`, `src/activity-panel.ts`, `src/orchestrator-attribution.ts`, `src/pricing-panel.ts`, `src/webview-chat-history-tab.ts`, `src/webview-models-tab.ts`, `src/webview-profile-tab.ts`, `src/webview-calendar-tab.ts`, `src/webview-settings-tab.ts`, `src/webview-about-tab.ts`, `src/tooltip-budget.ts`, `src/i18n-core.ts`, `src/app/cdp-overlay-assets.ts`):**
  - Unified EN/ZH/Bilingual terminology (`自动压缩上限`, `原生窗口上限`, `编排设置`, `账号`, `子智能体`, `热缓存（已命中）`, `正文速度`, `侧边插件 (Sidecar)`, `本地服务`), removed raw internal `M537/M667/M681/M669` codes from user-facing Cost/Overview/Settings copy, and added a default-collapsed Overview glossary (`#overview-glossary`) plus two-layer plain-language popovers across every tab, Topbar button, Native HUD chip, Account Popover, and CDP overlay.
  - Clarified **`200k Tier`** (standard API long-context reference tier; **not** an extra Antigravity subscription charge or hard cutoff) and server-side **Prompt Cache** (`Warm ≥70%` / `Partial 10%–70%` / `Cold <10%`) across Overview, Native HUD, GM Data, and CDP overlays; fixed unreachable CDP watermark ticks (`.acm-watermark-tick` & `.acm-qp-watermark-tick` with `pointer-events: auto`, 10px hit target, keyboard focus & edge-clamped Shadow DOM tooltips) and interactive Turn Cache pill tooltips.
  - Fixed tab-specific UX bugs: GM Data focusable timeline `?` legend, error details on `.rc-status.is-err`, and visible `.acct-quota-pct` in Account Popover; Sessions `.rich-tip-disabled-wrap` disabled-button explanations; Models unified 3-limit labels & `mappedBaseLabel` tips; Profile `.model-tag-badge` surfacing `config.tagDescription`; Calendar migrating all heatmap/month/bar/chip tooltips off broken `[data-tooltip]`/`title=` and labeling `.cal-chip-credits`; Settings & About surfacing `updateStatus.error` and CDP diagnostics on rich-tip pills, reconciling standalone CLI non-support vs Calendar CLI logs, and clarifying plain-language CDP/Dock guides.
- **Regression Suite & Release Validation:** Added 4 new comprehensive test suites (`tests/context-jump-regression.test.ts`, `tests/rich-tip-popover-and-ctx.test.ts`, `tests/tabs-data-ux-tooltips.test.ts`, `tests/tabs-meta-ux-tooltips.test.ts`) and expanded CDP launcher/injector/overlay suites (**88/88 test files, 1,600/1,600 tests** passing, 0 TypeScript errors) plus `agy plugin validate --strict` (**0 findings**). See the English-then-Chinese [1.17.11 release notes and validation](releases/1.17.11.md).

## [1.17.10] - 2026-11-26

### English

- **Fixed Windows Inline TopBar WCO Blank Gap & Hardened WCO Boundary Guards (credits: [`@Number444`](https://github.com/Number444), [Issue #77](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/77) — `CDP_OVERLAY_SCRIPT_VERSION = '1.17.10'` — `src/app/cdp-overlay-assets.ts`):**
  - **Zero inline `.acm-wco-spacer` gap (`computeWcoInsetPx(isFixedAnchor)`):** Returned `0` immediately when `!isFixedAnchor` so inline Top-Right Status Bar hosts (`right-overlay` and `pane-titlebar-toolbar`) never insert a phantom ~146px blank spacer between `.acm-bar-cluster` and adjacent native buttons (such as `toggle-aux-sidebar`) on Windows Antigravity 2.35.2's two-row header layout (where Row 1 hosts `_ □ ×` and Row 2 hosts the conversation header without a `window-controls-reserve` element).
  - **Hardened `fixed`-mode `computeWcoInsetPx(true)` boundary checks:** `findVisibleTopRightWcoReserve()` iterates `document.querySelectorAll(reserveSel)` to find the first visible top-**right** reserve (`resRect.top < 48 && resRect.width > 0 && resRect.width < vw * 0.5 && resRect.right >= vw - 60`), preventing both hidden `legacy-window-controls-reserve` nodes and top-left reserves (e.g., macOS traffic-light or Windows RTL reserves) from miscomputing right-edge WCO insets; validates `rect.right > 0` and `rightGap < vw * 0.5` so transitional empty Chromium `DOMRect(0,0,0,0)` readings never blow up spacer width to `vw + 8`; and returns `0` authoritatively when `wco.visible && rect.right > 0 && rightGap === 0` so Windows Fullscreen / RTL layouts no longer fall through to the `138px` Windows default fallback.
- **Inline Row-Accurate Right-Chrome Budgeting, Empty Row-1 WCO Cutout Guard, Idempotent Anchoring & Live `geometrychange` (`src/app/cdp-overlay-assets.ts`):**
  - **Row-accurate inline free-space budgeting (`getRightChromeLeftPx()`):** Stopped subtracting phantom `computeWcoInsetPx(true)` from `vw - 10` in inline mode (which previously truncated available width by ~120–146px on Windows 2.35.2 and prematurely collapsed pills into `···`); inspects visible same-row following siblings of `state.topBarHost` first and scans inline right-chrome controls up to `r.top < 96` (supporting Row-2 headers with `top >= 48` alongside open `AUX_PANE` viewports), while preserving `vw - 10 - computeWcoInsetPx(true)` and `r.top < 48` strictly for `fixed` mode.
  - **Empty Row-1 `pane-titlebar-toolbar` WCO cutout guard (`findTopBarAnchor()` Tier 3):** Skips an empty `pane-titlebar-toolbar` (zero visible native element children besides `state.topBarHost`, no visible top-right `window-controls-reserve`) when it vertically and horizontally overlaps the right WCO cutout (`tbContentRight > wcoRect.right`, with safe `getComputedStyle` fallback), falling through cleanly to Tier 4 `fixed` so pills never collide with Windows/Linux `_ □ ×` buttons while Row-2 or right-padded toolbars remain inline with `0px` spacer.
  - **Idempotent `anchor.before` normalization & `geometrychange` listener:** Normalized self-referential `anchor.before === host` to `host.nextSibling` in both `anchorTopBarHost()` and `anchorComposerHost()` so repeat update ticks never invoke `insertBefore(host, host)` or trigger redundant popover repositions; added a guarded `navigator.windowControlsOverlay` `geometrychange` listener (with cleanup in `unmountSlot('all')`) to keep `fixed` WCO insets synced across fullscreen/DPI/WCO transitions.
- **Regression Suite & Release Validation:** Expanded `tests/app-cdp-overlay-layout-regressions.test.ts` (17 tests total, including exact Issue #77 Windows 2.35.2 two-row inline repro with `AUX_PANE` closed & open, single-row inline without `window-controls-reserve`, empty Row-1 vs Row-2/padded `pane-titlebar-toolbar` WCO cutout guard, `fixed` ↔ `inline` round-trip transitions, `computeWcoInsetPx(true)` RTL/fullscreen/empty-`DOMRect`/hidden-reserve/macOS top-left reserve boundary cases, idempotent Tier 3 `anchorTopBarHost()` & Tier 2c `anchorComposerHost()` repeat anchoring, and `geometrychange` live updates & cleanup) and synced version assertions across the test suite (**84/84 test files, 1,524/1,524 tests** passing) plus `agy plugin validate --strict` (**0 findings**). See the English-then-Chinese [1.17.10 release notes and validation](releases/1.17.10.md).

## [1.17.9] - 2026-11-25

### English

- **Top-Right Status Bar 4-Tier Anchoring, Sidebar-Safe Insets & Free-Space Budgeting (`CDP_OVERLAY_SCRIPT_VERSION = '1.17.9'` — `src/app/cdp-overlay-assets.ts`):**
  - **Fixed collapsed-sidebar collision over macOS traffic lights, sidebar toggle, back/forward & search controls:** Removed the tree-order comma selector `[data-testid="pane-titlebar-toolbar"], [class*="@container/titlebar"]` (which matched the parent `@container/titlebar` at `x=0`) and the broken `div.absolute.right-0.top-0` selector (which matched invisible `.agy-hover-actions`). Replaced with a strict 4-tier `findTopBarAnchor()` (`toggle-aux-sidebar` before `toggle-maximize-pane` → Windows/Linux `window-controls-reserve` → standalone visible non-hover `pane-titlebar-toolbar` → `fixed` top-right with WCO spacer and non-double-subtracted `host`/`cluster` `maxWidth` safe insets clearing left chrome).
  - **Live re-anchoring & accurate free-space budgeting:** Removed the sticky `isConnected` early return in `anchorTopBarHost()` so TopBar automatically re-anchors into Antigravity's Right Chrome Overlay (`z-50`, outside `agy-sheet`) when navigating from Settings/New Conversation into a conversation; added `:host { flex-shrink: 0 }` and live free-space budgeting (`applyTopBarResponsiveLayout()`) that keeps all 4 pills visible when `AUX_PANE` has wide drag-spacer room and collapses cleanly without self-width feedback loops.
- **Top Layer Popover (`popover="manual"`), Sidebar-Aware Clamping & Dynamic Transition Observers (`src/app/cdp-overlay-assets.ts`):**
  - **Escaped `agy-sheet` (`z:0; overflow:hidden`) stacking-context occlusion:** Promoted `.acm-quota-popover`, `.acm-overflow-menu`, and Composer `.acm-popover` into Chromium's Top Layer via `popover="manual"` + `inset: auto; margin: 0;` + safe `openTopLayerPopover()`/`closeTopLayerPopover()` helpers so popovers are never clipped or tucked underneath the left sidebar, resize sashes, or `AUX_PANE` iframes.
  - **Sidebar-aware clamping & dynamic sync:** Upgraded `positionPopoverNear()` with live `getOpenSidebarRightPx()` safe-left clamping (`sidebarRight + 8` when the main viewport fits, else Top Layer fallback to `10px`), steady `r.cluster` anchoring across all 4 tabs (`Quota` / `Context` / `Speed` / `Total`), and vertical clamping. Added `ResizeObserver` (`.agy-sheet`, sidebar outer, `aux-pane-split`, `data-side-panel-strip`), layout-attribute `MutationObserver` (`data-sidebar-closed`, `data-side-panel-docked`, `data-side-panel-maximized`, `data-pane-unfocused`, `aria-expanded`, `hidden`), and `transitionend` listeners with full cleanup on `unmount('all')`.
- **Composer Context Ring Anchoring Left of `Turbo` & HTTPS Hub Target Selection (`src/app/cdp-overlay-assets.ts`, `src/app/cdp-injector.ts`):**
  - **Fixed misplacement next to `This Computer` on New Conversation:** Removed legacy metadata bar `[data-testid="input-box-bottom-toolbar"]` (`This Computer` / project / git branch) from Tier 2 composer footers, explicitly blacklisted metadata bars (`location-selector-trigger` / `project-selector-trigger` without `permissions-selector-trigger`, without misclassifying outer `surface-composer`), and switched `findComposerAnchor()` to strict global tiering preferring visible focused panes (`[data-pane-unfocused]` awareness) with deep ancestor visibility checks (`depth < 64`).
  - **Preset, i18n, icon-only & wrapper resilience:** Expanded approval-mode matching (`Request Review`, `Default`, `Auto`, `Turbo`, Chinese labels, `aria-label`, and `<400px` icon-only `[data-testid="permissions-selector-trigger"]`), added `input-cancel-button` & mic fallbacks walking up out of `span[data-testid="voice-live-pill"]` into `rightGroup`, removed sticky `isConnected` early return in `anchorComposerHost()`, and hardened `:host { flex-shrink: 0 }` + `.acm-ring-trigger { margin-right: 2px }`.
  - **Fixed HTTPS Hub target title self-exclusion (`src/app/cdp-injector.ts`):** Updated `isExcludedSidecarOrDevToolsTitle()` so real HTTPS Antigravity/Jetski Hub windows (`... - Antigravity`) are never excluded when the active workspace or conversation title contains `"antigravity context monitor"` or `"swarm"`.
- **Regression Suite & Release Validation:** Added `tests/app-cdp-overlay-layout-regressions.test.ts` (10 tests reproducing live Antigravity 2.35.1 DOM structures, Top Layer popovers, sidebar toggle/drag clamping, Windows WCO `fixed` maxWidth, hidden-node fallthrough, deep hidden panes, and `data-pane-unfocused` switching) plus Hub title coverage in `tests/app-cdp-injector.test.ts` (**84/84 test files, 1,517/1,517 tests** passing) and `agy plugin validate --strict` (**0 findings**). See the English-then-Chinese [1.17.9 release notes and validation](releases/1.17.9.md).

## [1.17.8] - 2026-11-25

### English

- **Top-Right Status Bar 4-View Popover, Local `HH:MM:SS` Clock & Context-Aware `Open Panel` (`CDP_OVERLAY_SCRIPT_VERSION = '1.17.8-r1'` — `src/app/cdp-overlay-assets.ts`, `src/app/sidecar-types.ts`, `src/app/sidecar-runtime.ts`, `src/app/sidecar-server.ts`, `src/app/cdp-injector.ts`, `src/webview-script.ts`):**
  - **Dedicated 4-View Popover (`Quota` / `Context` / `Speed` / `Total`):** Clicking any Top-Right Status Bar metric pill now opens the popover directly on its corresponding view — **Model Quota Board (`quota`)**, **Context Window (`context`)**, **Speed & Latency (`speed`)**, or **Total Usage & ROI (`total`)** — with an interactive 4-segment view switcher inside the popover, smooth cross-pill switching without accidental close-on-switch, direct narrow-titlebar `···` overflow routing to the clicked view, and a human-readable local `HH:MM:SS` update clock instead of raw UTC ISO timestamps.
  - **8 New Live `CdpOverlayPayload` Telemetry Fields (`buildCdpOverlayPayload()`):** Populated `todayTokens`, `todayCostFormatted`, `cumulativeCostFormatted`, `recordedDaysCount`, `sessionCount`, `peakOutputSpeedTps` (filtering `Short sample` bursts via `evaluateSpeedSample()`), `recentCallCount`, and `subscriptionRoiSummary` (honoring configured `subscriptionPlan` presets and returning `null` when off) directly from live runtime state (`DailyLedger`, `DailyStore`, `CliUsageScanner`, `GMTracker`, `allTrajectories`, and `estimateSubscriptionRoi()`). Also fixed `getActiveUiGmSummary()` so injected `deps.fetchGM` summaries are never shadowed by an unused fresh `GMTracker`.
  - **Context-Aware `Open Panel` `targetTab` Routing:** Clicking **Open Panel** inside any Top-Right popover view forwards its validated logical `targetTab` (`quota → models`, `context → overview`, `speed → gm`, `total → cost`) over the authenticated 256-bit `POST /api/overlay/action` bridge into monotonic snapshot `meta.overlayTargetTab` (`{ seq, tab }`), and `src/webview-script.ts` maps logical names (`gm → gmdata`, `sessions → chats`, `cost → pricing`, `accounts → profile`) to switch tabs cleanly while deduplicating stale `seq` values across polls.
- **Persistent CDP Launcher UX, One-Click Reveal & Cross-Platform Hardening (`src/app/cdp-launcher.ts`, `src/app/sidecar-runtime.ts`, `src/webview-panel.ts`, `src/webview-settings-tab.ts`, `src/webview-script.ts`, `src/webview-editorial-styles.ts`, `scripts/install-app-plugin.mjs`):**
  - **macOS foreground dialog & Automation TCC fallback:** Added explicit AppleScript `activate` in `~/Applications/Antigravity (CDP).app/Contents/MacOS/launch` so user confirmation dialogs never hide behind other windows, plus a graceful Automation/TCC error fallback alert guiding users to quit Antigravity cleanly (`Cmd+Q`) if macOS denies Apple Events permission.
  - **One-Click `Reveal in Finder / Explorer / Folder` (`#cdpRevealLauncherBtn` / `revealCdpLauncher`):** Added `revealCdpLauncher()` in `src/app/cdp-launcher.ts` and wired `revealCdpLauncher` end-to-end across BOTH Antigravity App Sidecar (`src/app/sidecar-runtime.ts` + `host-bridge.ts`) and Antigravity IDE (`src/webview-panel.ts`), surfacing live `cdpLauncherResult` feedback and synced Settings controls.
  - **Clearer Step 1 / Step 2 guidance, Linux escaping & narrow `<select>` polish:** Clarified bilingual Settings guidance separating launcher creation from launching via the generated app/shortcut, hardened Linux launcher `DEFAULT_BIN` lookup and Freedesktop `.desktop` `Exec=` escaping, and made the Subscription Plan ROI `<select>` responsive so long labels like `Google AI Ultra 20x ($199.99/mo)` never clip on narrow `AUX_PANE` viewports.
- **Hermetic CDP Test Isolation & Regression Suite:** Isolated `HOME` / `USERPROFILE` / `APPDATA` / `XDG_CONFIG_HOME` alongside `AGY_BROWSER_ACTIVE_PORT_FILE` in `tests/runtime-v1176-sync.test.ts` so `npm test` always passes 100% hermetically against a real `HOME` even when `Antigravity (CDP).app` is actively running with a live `DevToolsActivePort`. Added comprehensive regression coverage in `tests/app-cdp-topbar-views.test.ts`, `tests/app-cdp-launcher.test.ts`, `tests/runtime-v1176-sync.test.ts`, `tests/webview-v1176-ui.test.ts`, and `tests/install-app-plugin.test.ts` (**83/83 test files, 1,507/1,507 tests** passing) plus strict `agy plugin validate --strict` (**0 findings**). See the English-then-Chinese [1.17.8 release notes and validation](releases/1.17.8.md).

## [1.17.7] - 2026-11-25

### English

- **Idle Polling, ETag Stability & GM Cache Optimization (credits: [`@reidentify`](https://github.com/reidentify), [Issue #75](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/75) / [PR #76](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/76) + follow-up hardening — `src/app/sidecar-runtime.ts`, `src/app/sidecar-server.ts`, `src/app/host-bridge.ts`, `src/gm/tracker.ts`, `src/extension.ts`):**
  - **Fixed Sidecar idle-backoff self-lock:** Passive `GET /api/snapshot` polling no longer resets `lastClientActivityMs`; only genuine user interactions (`?active=1` or `/api/action`) refresh activity and immediately wake sleeping poll timers (including post-in-flight wake when a passive response returns with a slower interval, capping visible client idle polls at `≤ 15s`). Added `CascadeStatus.RUNNING` guard so active generation stays at base cadence (`5s`) while truly idle sessions back off `5s → 30s`.
  - **Eliminated ~4,900+ idle LS RPCs/hour (App + IDE parity):** `GMTracker.fetchAll()` now skips unchanged idle active conversations (preserving `RUNNING → IDLE` trailing capture), records settled idle step counts (`_settledIdleStepCounts`) to stop empty/unrecoverable-timestamp loops, applies bounded exponential error backoff (`60s → 10m`, cleared on manual Refresh on BOTH App Sidecar and IDE `pollContextUsage(true)`) on transient `GetCascadeTrajectory` failures instead of permanently settling incomplete entries, hardens `inheritEnrichedCallFields()` with `buildGMMatchKey()` + `mergeGMCallEntries()` and non-conflicting `executionId` guards to preserve all enriched fields (`model`, `responseModel`, `modelAccuracy`, `executionModel`, anchors, prompt/tools, and conversation-level checkpoints), protects `RUNNING → IDLE` trailing enrichment against premature mid-stream locking, and skips redundant `LS_REVALIDATION_INTERVAL` probes when `lsInfo.source === 'env'`.
  - **Stable ETag & multi-slot minute-bucket `snapshotCache`:** Excluded volatile `meta.pollCount` from `computeSnapshotHash()`, upgraded `snapshotCache` to a bounded `Map` (max 8) keyed with a 1-minute bucket (`Math.floor(now / 60_000)`) so simultaneous `AUX_PANE` + `SIDEBAR` views never thrash while live reset countdowns, Account Ready dots, and 60s CLI rescans stay fresh; expanded `computeDataSignature()` across all rendered state (incl. `cdpStatus.launcherStatus` & `hostHasDebugFlag`), added missing `bumpStateRevision()` hooks, and bumped revision in `handleAction()` `finally` to prevent async cache-poisoning races.
- **App CDP Discovery, Floating Overlays, Live Diagnostics (`host_missing_flag`) & 1-Click Zero-Patch Persistent CDP Launcher (`src/app/cdp-launcher.ts`, `src/app/cdp-injector.ts`, `src/app/cdp-overlay-assets.ts`, `src/app/sidecar-types.ts`, `src/webview-settings-tab.ts`, `src/webview-script.ts`, `src/webview-editorial-styles.ts`, `src/webview-panel.ts`, `scripts/install-app-plugin.mjs`):**
  - **1-Click Zero-Patch Persistent CDP Launcher (`src/app/cdp-launcher.ts`, Settings UI + CLI `--setup-cdp-launcher` / `--remove-cdp-launcher`):** Pure Node.js generator creating zero-patch, auto-update-proof launchers for macOS (`~/Applications/Antigravity (CDP).app` with `LSUIElement=true`, native `icon.icns`, user-confirmed graceful quit, and race-free 15s exit polling eliminating Antigravity's ~5s `before-quit` `language_server` shutdown race), Windows (`%LOCALAPPDATA%\AntigravityContextMonitor\launch-antigravity-cdp.cmd` + Desktop & Start Menu `.lnk`), and Linux (`~/.local/bin/antigravity-cdp` + `~/.local/share/applications/antigravity-cdp.desktop`). Exposed via Settings `#cdpSetupLauncherBtn` / `#cdpRemoveLauncherBtn`, `cdpLauncherResult` live feedback across both App Sidecar and IDE, and `cdpLauncher` status in `install-app-plugin.mjs --status --json`.
  - **Smart host argv discovery, anti-self-attachment, IPv6 fallback & concurrency hardening:** Fixed `selectAntigravityHubTarget()` self-attachment by auto-excluding `ANTIGRAVITY_SIDECAR_WEB_PORT`, `ANTIGRAVITY_SIDECAR_PORT`, standalone listening port (`setListeningPort()` + `addExcludedPort()`), `plugin://` URLs, and sidecar/swarm titles while preferring `https:` loopback Hub and `Jetski Web`; added read-only grandparent host process inspection (`inspectAntigravityHostProcess`) supporting `host_missing_flag`, custom `--user-data-dir` `DevToolsActivePort` prepending, and fixed `--remote-debugging-port=<N>` fallback; fixed `ensureConnected()` `createBridgeFn()` catch to `await detachClient(false)` (no socket leak/backoff bypass); added IPv6 `[::1]` fallback, an in-flight WebSocket mutex, and loopback TCP reachability probing (`127.0.0.1` → `::1`) in `install-app-plugin.mjs --status` (`cdp.stale`).
  - **Overlay anchoring, WCO, theme, `Open Panel` & live dual-surface Settings sync (`CDP_OVERLAY_SCRIPT_VERSION = '1.17.7-r1'`):** Anchored Top-Right Status Bar before `[data-testid="toggle-maximize-pane"]` without duplicating inline Windows WCO spacers; fixed Composer Ring visibility/hidden-tab re-anchoring and `input-box-bottom-toolbar` / `permissions-selector-trigger` fallback; wired `Open Panel` to expand collapsed `[data-testid="toggle-aux-sidebar"]`; improved `detectHostTheme()`; wired live `#cdpStatusPill`, bilingual `#cdpDiagnosticHint` (incl. `host_missing_flag`), `#updateStatusPill`, `#cdpRecheckBtn`, copyable commands (`.cdp-copy-btn`), race-free macOS ~5s wait-and-launch terminal command, and immediate IDE toggle-ON CDP probing (never stuck on stale `disabled`).
- **Updated Subscription Plan ROI Presets (`src/cli-usage-scanner.ts`, `package.json`, `src/webview-settings-tab.ts`, `src/webview-script.ts`, `src/app/sidecar-runtime.ts`, `src/extension.ts`, `src/webview-panel.ts`, `src/webview-document.ts`):**
  - Updated Calendar Subscription Plan ROI presets to **Google AI Pro (`$19.99/mo`)**, **Google AI Ultra 5x (`$99.99/mo`)**, and **Google AI Ultra 20x (`$199.99/mo`)** (plus `custom`), with centralized `normalizeSubscriptionPlanId()` providing non-destructive migration for legacy `'google-ai-ultra'` selections (preserving historical saved monthly fees such as `$249.99`) and dynamic `#subscriptionFeeInput` placeholder updates.
- **Regression suite & release validation:** Added comprehensive regression tests in `tests/sidecar-idle-backoff-and-gm-cache.test.ts`, `tests/app-cdp-launcher.test.ts`, `tests/app-cdp-injector.test.ts`, `tests/runtime-v1176-sync.test.ts`, `tests/webview-v1176-ui.test.ts`, `tests/cli-usage-scanner.test.ts`, and `tests/install-app-plugin.test.ts` (**82/82 test files, 1,498/1,498 tests** passing) plus strict `agy plugin validate --strict` (**0 findings**). See the English-then-Chinese [1.17.7 release notes and validation](releases/1.17.7.md).

## [1.17.6] - 2026-11-23

### English

- **One-Sentence AI Agent Install / Upgrade & Zero-Dep Cross-Platform Installers (`AGENTS.md`, `scripts/install-app-plugin.{mjs,sh,ps1}`, `scripts/package-app-plugin.mjs`):** Added bilingual root `AGENTS.md` (with mandatory safety boundaries: zero `app.asar`/binary patching, never killing running Antigravity processes, HTTPS GitHub allowlist + fail-closed `SHA256SUMS.txt` verification, non-clobbering `config.json` merge, zero external npm deps), upgraded cross-platform installers with `--from-github`, `--upgrade`, `--install` (local-first with automatic GitHub fallback), `--status [--check-remote] [--json]`, `--uninstall`, and `--print-cdp-guide`, expanded `.sh`/`.ps1` bundled `agy-node` & Electron `ELECTRON_RUN_AS_NODE=1` discovery, emitted `dist/SHA256SUMS.txt` in `package-app-plugin.mjs`, updated `SKILL.md` with upgrade/status guidance, and removed obsolete legacy stub `CHANGELOG-v2.md`.
- **In-App Auto / Manual Update Checker & One-Click Self-Upgrade (`src/app/plugin-updater.ts`, `src/webview-settings-tab.ts`, `src/webview-about-tab.ts`):** Added conditional ETag GitHub Releases checking (`If-None-Match` / `304`, 6-hour throttle when `autoCheckUpdates` is enabled, manual **Check for Updates** in Settings & About) plus fail-closed one-click **Upgrade Now** on Antigravity App (strict HTTPS + port `443` redirect allowlist, mandatory `SHA256SUMS.txt` verification, pure-Node zip-slip/symlink/CRC-32 extraction, atomic backup+swap with automatic rollback & Windows `EBUSY`/`EPERM` copy-replace fallback, safe Off → On reload prompt) and Open VSX link on Antigravity IDE.
- **Native Sidecar Ambient HUD & Strictly Opt-In CDP Overlays (`src/app/cdp-injector.ts`, `src/app/cdp-overlay-assets.ts`, `src/app/sidecar-server.ts`, `src/webview-document.ts`):**
  - Added a zero-CDP collapsible **Native Ambient HUD** pinned atop the Sidecar panel (enabled by default in App, configurable on both surfaces via `showNativeHudBar`).
  - Added two independent, default-`OFF`, strictly opt-in CDP Ambient Overlays: **Composer Context Ring** (left of `Turbo`/`Auto`/`Ask`/`Plan` with hover & pin frosted-glass Usage Card featuring clean single-column metric rows for TPS, TTFT, Cache Hit, USD + local currency, and bottom quick pill) and **Top-Right Status Bar + Model Quota Board** (tightest quota ring, context ring, speed / `Short sample` guard, cumulative tokens, Windows WCO spacer, narrow-window `···` overflow). Zero-patch & read-only boundaries: zero `app.asar`/binary patching, pure-Node RFC 6455 WebSocket client, Trusted-Types-safe Shadow DOM (zero `innerHTML`/`outerHTML`/`insertAdjacentHTML`/`eval`), authenticated loopback `POST /api/overlay/action` bridge (constant-time 256-bit `X-Monitor-Token` + strict loopback/Hub `Origin` + command allowlist), immediate unmount on toggle-off, and quiet `cdp_unavailable` degradation with platform launch guide.
- **52-Week Activity Heatmap Calendar, Multi-Source Telemetry, Multi-Currency & Exports (`src/cli-usage-scanner.ts`, `src/daily-store.ts`, `src/daily-ledger.ts`, `src/daily-archival.ts`, `src/webview-calendar-tab.ts`):** Added non-destructive **Live Today** merge from `DailyLedger` (zero rollover double-counting), fixed all Calendar totals to true additive tokens (`input + cacheRead + cacheCreation + output`), expanded default retention from 90 → **400 days** (`30–3650` configurable), added zero-dep strictly read-only `CliUsageScanner` for `~/.gemini/antigravity-cli` (SQLite `immutable=1` + JSONL fallback, mtime+size LRU cache, zero `-wal`/`-shm` sidecars), added `All / App / IDE / CLI` source filtering, **52-Week Heatmap** ↔ **Month Grid**, `Daily / Weekly / Monthly / This Year / All-Time` periods, `Tokens / API Cost` toggle, **9-currency** FX conversion (`USD`, `CNY`, `EUR`, `JPY`, `KRW`, `GBP`, `AUD`, `HKD`, `TWD` + custom FX rate), optional **Subscription Plan ROI** presets with non-billing disclaimer, RFC 4180 formula-safe **CSV / JSON export**, DST-safe UTC week/day math, and a **2-step Clear History** guard.
- **Orchestrator Base-Mapped Pricing & Full-Stack Role Attribution (`src/orchestrator-attribution.ts`, `src/pricing-store.ts`, `src/pricing-panel.ts`, `src/telemetry-metrics.ts`, `src/activity-panel.ts`, `src/webview-models-tab.ts`, `src/webview-overview-tab.ts`):** Combined live RPC `Orchestrator Settings` with read-only `~/.gemini/config/config.json` fallback (`userSettings.{orchestratorModel, orchestratorExecutorModel, useAiCredits}`); added **Mapped Base Pricing (Default)** (`M537`→Neon, `M667`→Carbon dated, `M681`→Argon dated, `M669`→Hydrogen) vs **Strict Mode** with custom override precedence & untouched-Save protection; surfaced auto-hiding **Orchestrator Split** cards, `Orchestrator / Executor / Subagent` role badges, `Switch Cold` (`cacheRead === 0`) cross-model switch detection, `Short sample` speed guard, dual context watermarks (**Compaction** cap + **200k** tier), effective per-1M rates in Models' Orchestrator Settings card, and interactive jargon tooltips.
- **App ↔ IDE Bidirectional Hot Sync, UI/a11y Polish & Cross-Platform Hardening (`src/durable-state.ts`, `src/discovery.ts`, `src/extension.ts`, `src/app/sidecar-runtime.ts`, `src/app/theme-adapter.ts`, `src/webview-panel.ts`):** Added `AppSettings` 3-way merge & bidirectional hot sync (`syncFromDurableStateIfChanged()`, `async deactivate()` awaiting flush, 9 new VS Code settings totaling 22), hardened `DurableState` lockfile with dead-PID reclamation, owner-token release & strict live-writer protection; added App-side **Low-Quota Warning Banner** (BYOK-suppressed), collapsed IDE-only status bar card in App, overrode Antigravity `/preload.js` inline body fallbacks to preserve Dark/HC WCAG contrast, wrapped `320px` settings headers cleanly, unified EN/ZH terminology (`账号信息`, `编排模型`/`执行模型`, `锁定主会话`), added dynamic WSL mount/home resolution (`drvfs`/`9p`/`wslpath`), fixed Windows `explorer.exe /select,` quoting for spaces & commas, and refreshed all 9 UI screenshots (`src/images/monitor-*.png`). Validated with **80/80 test files (1,462/1,462 tests)**, **24/24** live App Sidecar & bridge security checks, **432/432** App Sidecar Chromium layout cells + **332/332** axe-core WCAG 2.1 AA audits (**0 violations**), **16/16** real Chromium CDP Trusted-Types Shadow DOM checks, **742/742** installed IDE UI checks, and `agy plugin validate --strict` (**0 findings**). See the English-then-Chinese [1.17.6 release notes and validation](releases/1.17.6.md).
- **Acknowledgments:** Built independently from scratch atop our own TypeScript core and official Sidecar / VSIX APIs without patching `app.asar` or copying third-party code, gratefully adding [`Lumidarin/agy-capsule`](https://github.com/Lumidarin/agy-capsule) (compact desktop capsule & composer-adjacent ring UX inspiration) and [`evenluo/agy-pulse`](https://github.com/evenluo/agy-pulse) (multi-period activity pulse heatmaps & analytics inspiration) alongside our v1.17.5 community acknowledgments.

## [1.17.5] - 2026-11-23

### English

- **Native Antigravity App (Desktop 2.0+ Sidecar Plugin):** Shipped full first-class Antigravity App support (`app-plugin/`, `src/app/`, `scripts/package-app-plugin.mjs`, `scripts/install-app-plugin.{mjs,sh,ps1}`):
  - **Dual UI entrypoints + Companion Skill:** Exposes compact `AUX_PANE` (`/`) and full-width `SIDEBAR` (`/full`) views via `sidecar.json` plus `skills/context-monitor/SKILL.md` (`sidecar://antigravity-context-monitor/context_monitor/`). Runs directly on Antigravity App's bundled Node runtime (`v24.22.0`) with **zero external npm runtime dependencies**, **zero LLM tool-schema token overhead**, and **zero `app.asar` patching or CDP hacks**.
  - **Shared zero-`vscode` document engine & live Sidecar runtime (`src/webview-document.ts`, `src/app/sidecar-runtime.ts`, `src/app/sidecar-server.ts`, `src/app/host-bridge.ts`, `src/app/theme-adapter.ts`):** Extracted the pure 9-tab Studio Telemetry Ledger document builder (`buildMonitorDocumentHtml` / `buildMonitorTabsPayload`) shared by both IDE and App Sidecar; added loopback HTTP/Sidecar server (`/`, `/full`, `/api/health`, ETag-diffed `/api/snapshot`, `/api/action`, `/assets/images/*.png`), browser-side visibility-gated ETag poller + `acquireVsCodeApi` polyfill (`host-bridge.ts`), full `dark`/`light`/`hc`/`hc-light` host CSS token bridging (`theme-adapter.ts`), and cross-platform zero-dependency `.zip` / `.tar.gz` packager & installers validated with **0 findings** by `agy plugin validate --strict`.
- **Context Composition Breakdown & Dual-Cap Clarity (`src/context-breakdown.ts`, `src/webview-overview-tab.ts`):** Added semantic category attribution (`system`, `rules_skills`, `plugins_mcp`, `subagents`, `user`, `assistant_thinking`, `tools`, `media_files`, `other`) with interactive **Bar View ↔ 20×5 (100-cell) Dot Matrix** switching, interactive `<ul class="ctx-legend">` cross-highlighting, **Dual-Cap** readout (`Effective Budget` vs `Native Ceiling`), honest measurement badges (`Measured`, `Estimated (Post-Compaction)`, `Estimated (Rewind)`, `Awaiting Generation`), compaction checkpoint saved-token chips, collapsible **Top 5 Largest Items**, and one-click **Copy `/context` Report** & **Copy Handoff Prompt** actions.
- **Header Conversation Switcher & Lock to Main Agent (`src/conversation-selector.ts`, `src/webview-document.ts`):** Added the compact Masthead Context Bar across both App and IDE surfaces with `Follow Active` / manual conversation pinning, **Lock to Main Agent** subagent-burst immunity, surface badges (`Antigravity App` / `Antigravity IDE`), stale-cache indicators, and full stale-telemetry clearing on conversation switches (`clearActiveContextTelemetry()`).
- **Turn-Level Cache Diagnostics (`src/turn-diagnostics.ts`, `src/activity-panel.ts`):** Added per-turn prompt-cache analysis comparing **Last-Turn** vs token-weighted **Session Cache Hit** rates, **Cold (`<10%`) / Partial (`10%–<70%`) / Warm (`≥70%`) Start** classification pills, and **`+Δ` net context growth** (with compaction/rewind drop indicators) inside **GM Data**.
- **Quota Burn-Rate Runway, Stale-Safe Fallback & `custom-*` Model Isolation (`src/quota-runway.ts`, `src/webview-overview-tab.ts`, `src/webview-models-tab.ts`):** Added rolling 45-minute jitter-filtered burn-rate tracking (`Safe before reset`, `Est. exhaust in ...`, `Quota exhausted`, `Quota recently recovered`), stale-safe cached snapshot retention (`Cached / Stale` banner with last-updated timestamp during transient RPC failures), and `custom-*` / BYOK / local model isolation suppressing irrelevant Google quota pool alerts.
- **Concurrent App + IDE Persistence, Discovery & WCAG 2.1 AA Hardening (`src/durable-state.ts`, `src/discovery.ts`, `src/i18n-core.ts`):** Added cross-platform atomic `O_CREAT | O_EXCL` lockfile protection (`state-v1.json.lock`, stale-lock recovery, `0o600` on POSIX, Windows NTFS `EPERM`/`EACCES`/`EBUSY` contention retry, 3-way merge, and unnotified external-change tracking) to `DurableState` so App and IDE run concurrently without clobbering shared history; added unified App + IDE surface-isolated discovery (`ANTIGRAVITY_LS_ADDRESS`, `daemon/hub_<port>.json` surface classification, Linux `/proc/<pid>` socket fallback); decoupled pure `i18n-core.ts`; and resolved all WCAG 2.1 AA contrast, `<title>`, `#privacyToggle` WCAG 2.5.3 `label-content-name-mismatch`, ARIA list structure, and scrollable-region focusability checks (**0/432 violations** on App Sidecar Chromium matrix; **739/739** IDE UI matrix PASS; **71/71 test files, 1,350/1,350 unit tests** PASS). See the English-then-Chinese [1.17.5 release notes and validation](releases/1.17.5.md).
- **Acknowledgments:** Built independently from scratch atop our own TypeScript core and official Sidecar / VSIX APIs without patching `app.asar` or copying code, while gratefully acknowledging UX and architectural inspiration from the open-source Antigravity community: [`dimitr-io/antigravity-desktop-context`](https://github.com/dimitr-io/antigravity-desktop-context), [`elviscjn-cjn/antigravity-context-viewer`](https://github.com/elviscjn-cjn/antigravity-context-viewer), [`yuhuan-dev/antigravity-usage-monitor`](https://github.com/yuhuan-dev/antigravity-usage-monitor), [`ahmetdotsh/agy-context`](https://github.com/ahmetdotsh/agy-context) & [`agy-usage`](https://github.com/ahmetdotsh/agy-usage), [`arthurcavallari/antigravity-context-monitor`](https://github.com/arthurcavallari/antigravity-context-monitor) & [`antigravity-sidecar-kit`](https://github.com/arthurcavallari/antigravity-sidecar-kit), [`jule-x/antigravity-context-monitor`](https://github.com/jule-x/antigravity-context-monitor), [`bocai991/antigravity-quota-meter`](https://github.com/bocai991/antigravity-quota-meter), [`vladsboev-web/chat_tokens`](https://github.com/vladsboev-web/chat_tokens), and [`benedictusrey/Antigravity-Monitor`](https://github.com/benedictusrey/Antigravity-Monitor).

## [1.17.4] - 2026-11-22

### English

- **Status Bar Hover Tooltip flicker fix (3-layer elimination):** Eliminated the 5-second hover tooltip disappear/reappear blink caused by unconditional `StatusBarItem` setter writes interacting with VS Code's `markdownStringEqual()` object-identity check on `MarkdownString.isTrusted = { enabledCommands: [...] }`:
  - **Diff-guarded commits (`src/statusbar.ts`):** Consolidated all mutable `StatusBarItem` property assignments (`name`, `backgroundColor` by `ThemeColor.id`, `text`, `accessibilityInformation`, and `tooltip` by rendered Markdown string) into a single diff-guarded path while keeping the strict `isTrusted` command allowlist (`showDetails`, `refresh`) intact. Unchanged renders perform **zero** property assignments and emit zero IPC `$setEntry` updates.
  - **Caller hygiene (`src/extension.ts`):** Added structural change detection (`hasAuxiliaryMetadataChanged`) in `triggerLiveAuxiliaryMetadataRefresh()` so unchanged 10-second `OrchestratorSettings`/`UserQuotaSummary` polls skip redundant status bar & WebView refreshes; fixed the `!hadUiSummary` double-render bug when GM UI summary is still absent; stopped 5–15s disconnected `Initializing` ↔ `Disconnected` ping-pong while preserving `Initializing` feedback on explicit manual `Refresh`; and moved compression detection ahead of `statusBar.update()` for single-pass updates.
  - **Stabilized monotonic countdowns (`src/statusbar.ts`):** Unified each render onto a single `nowMs` snapshot with wall-clock minute alignment and per-pool ±45s `resetTime` jitter hysteresis (`stabilizeResetMinute` + bounded key pruning + account-switch clearing), eliminating staggered multi-pool ticks, `0m` / `2m → 0m` skips, and backward jitter jumps across the 60s boundary while preserving immediate `Ready` expiry.
- **Secondary-port TLS-first discovery & `GetUserStatus` shape validation (credits: `@AxelDZP`, PR #74):** Hardened `probeProcess()` (`src/discovery.ts`) so declared `--hub-port` / primary `hintPort` still probes HTTP first for `agy --hub`, while secondary ports discovered via `lsof`/`ss`/`netstat` after a primary port fails probe **HTTPS/TLS first** — eliminating spurious `HTTP 400` / Go `http: TLS handshake error` noise on paired TLS hub ports across Windows, macOS, Linux, and IPv6 `[::1]`. Tightened `GetUserStatus` validation in both `probeEndpoint()` (`src/discovery.ts`) and `fetchFullUserStatus()` (`src/tracker.ts`) to require a non-null, non-array `userStatus` object (rejecting `{}`, `null`, `[]`, and soft-200 error payloads).
- **Strict RFC 3339 / ISO-8601 epoch-0 & chronological pool reset handling (credits: `@AxelDZP`, PR #74):** Exported strict `parseStrictResetTimestamp()` (`src/tracker.ts`) with full calendar-date, leap-year, and timezone-offset validation (handling equivalent proto3 epoch-0 spellings like `1970-01-01T00:00:00.000Z` and `+00:00`, while rejecting loose `Date.parse` inputs like `'0'`, `'1970'`, `'2026-02-30T00:00:00Z'`, and invalid offsets). Applied `parsePositivePoolResetMs()` and chronological `comparePoolResetTimes()` across `groupModelConfigsByQuotaPool()`, `updateAccountSnapshot()`, `shouldSettleOnResetTimeChange()`, `baselineExpiredPoolsForAccount()`, proactive `DailyLedger` settlement, `checkCachedAccountResets()`, and `StatusBarManager`, preventing epoch-0 or malformed timestamps from triggering premature settlement or sorting ahead of valid reset times.
- **Regression suite & metadata:** Updated extension version and About fallback to `1.17.4` (`package.json`, `package-lock.json`, `src/webview-about-tab.ts`, refreshed `src/images/monitor-about.png`). Unit suite passes **60/60 test files (1,216/1,216 tests)** including `StatusBarItem` setter-spy zero-write tests, real ephemeral-TLS secondary-port discovery tests, and strict ISO/epoch-0 regressions. See the English-then-Chinese [1.17.4 release notes and validation](releases/1.17.4.md).

## [1.17.3] - 2026-11-22

### English

- **Backend discovery fix (`Context: Unavailable` / `agy` v1.5.14+ compatibility):** Replaced the single-endpoint `GetUnleashData` CSRF probe (which began returning HTTP 404 after `agy` v1.5.14 / LS 2.34.0 removed `GetUnleashData`) with a resilient multi-endpoint probe chain (`GetStatus → GetUnleashData → GetUserStatus`) treating 404/501 as unsupported-endpoint fallback rather than invalid CSRF. Added `daemon/hub_<port>.json` & direct-hint discovery fallback, hardened Windows (`powershell.exe` UTF-8 + `Get-CimInstance` + `netstat` + `localhost`), macOS (`/usr/sbin/lsof`), Linux (`ps -axww` + `/usr/sbin/ss`), and IPv6 (`[::1]`) loopback parsing, and tightened `isSameBackendConnection` / `doesConnectionMatchActiveHint` so backend restarts or port/protocol/token rotations trigger immediate reconnect.
- **Custom Orchestrator Mode, Orchestrator Settings & 512K Gemini 4 catalog:** Added live **Orchestrator Settings** discovery via `JetboxSubscribeToState` (Connect streaming frame 1) paired with `GetMendelFlags` (`orchestrator-model-roles`), surfacing active **Orchestrator Model** and **Executor Model** (Default vs Custom/Pinned) in **Models** and cross-pool `Planner → Executor` routing pills in **Overview** and Hover Tooltip (e.g., `Claude Opus 5.5` + `Gemini 4 Hydrogen`, `Gemini 4 Neon` + `Claude Sonnet 5.5`). Aligned `Extra High` / `超高` thinking-effort labeling across Gemini 4 Neon & Hydrogen, updated Gemini 4 & Orchestrator checkpointer compression limits to `512,000`, registered `M669` (`Gemini 4 Hydrogen (Orchestrator)`), `M530`/`M531` (`Gemini 4 Hydrogen (Tiered High / Tiered XHigh)`), and `M578` (`Gemini 4 Hydrogen (Sonar)`), and surfaced GPT-OSS 120B `Notice` sunset badges.
- **Official model pricing (verified 2026-11-22, USD):** Added official `Gemini 4 Neon` flat-1M pricing (`$3.00 / $15.00 / $0.15` per 1M input/output/cacheRead; automatic zero-cost reconciliation/backfill for historical calls), corrected `Claude Sonnet 5.5` cache read rate (`$0.20 → $0.10`), bounded `Gemini 3.6 Flash` intro pricing schedule to `[2026-08-13, 2027-01-01)`, added 45-day upcoming rate-change countdown banners (Carbon/Argon `2026-12-01` 2×, Flash `2027-01-01` 2×), guarded undated calls and unpriced/internal models (`M537`, `M667`, `M681`, `M669`, `M578`, `M21`) from fake `$0.00` totals, displayed USD API reference prices on **Models** spec cards, and consolidated hardened USD cost/savings/rate formatting in `src/pricing-store.ts`.
- **Dual-Window Quota (`5-Hour` + `Weekly`):** Integrated `RetrieveUserQuotaSummary` to render synchronized **5-Hour** and **Weekly** remaining gauges and reset countdowns (with floored sub-100% precision like `99.3%` and `<1%` floor, plus graceful 5h-only fallback) across **Overview**, **Models**, **Profile**, and Status Bar Hover Tooltip.
- **Priority-tiered Hover Tooltip overhaul & GM Data Recent Calls Ledger:** Rebuilt Status Bar hover rendering on `src/tooltip-budget.ts` (`P0`–`P5` zoom-aware line budgets across `compact` / `auto` / `full`, protecting `Quota remaining` from ever dropping), adding the **Latest Call** 4-column micro-table (Fresh In, Output + thinking %, Cache Hit %, Cost, TTFT & Total Latency, noise-gated Speed, Status), **Session & Today Cost** + positive Cache Savings + Effective Blended Input Rate, **Orchestrator Split**, event alerts (rate-change countdown, model sunset notice, retry waste, AI credits), 1-click trusted footer links (`Overview · Activity · Cost · Models · Settings · Refresh`), and opt-in `statusBar.showSessionCost`. Added the collapsible, keyboard-accessible **Recent Calls Ledger** (`#recentCallsLedger`) in **GM Data**, dynamic `package.json` version pill in **About**, and WCAG 2.1 AA scrollable-region focusability fix. Unit suite passes **60/60 test files (1,188/1,188 tests)** and full Chromium UI matrix passes **739/739 checks**. See the English-then-Chinese [1.17.3 release notes and validation](releases/1.17.3.md).

## [1.17.2] - 2026-11-19

### English

- **Model generation speed (`tok/s`), TTFT (Cached vs Uncached) & First-Token / Prompt Cache telemetry:** Added pure telemetry engine `src/telemetry-metrics.ts` built on verified Antigravity protobuf semantics — decode-only `streamingSeconds` (excluding TTFT), additive `totalPromptTokens = inputTokens + cacheReadTokens + cacheCreationTokens`, inclusive `outputTokens` separating explicit and Gemini implicit thinking into visible response speed, time-weighted ratio-of-sums throughput, two-gate noise filters (`≥ 0.05s & ≥ 2 tokens` hard validity; `≥ 0.25s & ≥ 10 tokens` representative spread), Cached vs Uncached TTFT speedup comparison, internal compaction exclusion, and unpriced USD savings guards (never fabricating `$0.00`). Surfaced across **Overview** (4-cell L2 `.overview-telemetry-strip`), **GM Data** (account-filtered KPI strip, 2-column **Speed & First-Token Cache Ledger** `#telemetryLedgerSection` with proportional Cached vs Uncached TTFT bars and a 3-segment Prompt Cache bar, unified `Calls`-first per-model speed & token-weighted cache cards, and per-step/per-turn timeline telemetry pills), **Calendar** (archived speed `.cal-chip-speed`, adaptive TTFT, and token-weighted cache hit rate), and **Status Bar / Hover** (opt-in `statusBar.showSpeed` & `statusBar.showCacheHit` toggles, default `false` and hidden on cold start, plus `compact`/`auto`/`full` hover telemetry).
- **GM, Activity & v1-compatible persistence telemetry fixes:** Fixed zero-TTFT and zero-streaming dilution in `GMModelStats` merges (`src/gm/summary.ts`, `src/activity/helpers.ts`), replaced misleading call-ratio-only `100%` cache readouts with token-weighted prompt cache hit rates (`cacheRead / totalPromptTokens`) paired with call-hit ratios, aligned GM Data KPI totals with account-filtered summaries, preserved `gmResponseTokens` and `gmCacheCreationTokens` on `StepEvent`, and extended `DailyLedger` → `DailyArchival` → `DailyStore` with backward-compatible optional v1 timing and cache-token persistence so Calendar retains accurate archived speed, TTFT, and token-weighted cache hit rates across rollovers.
- **Studio Telemetry Ledger UI redesign (all 9 views):** Rebuilt the monitor panel with studio-neutral **Obsidian Slate Dark**, **Alabaster Studio Light**, and native **High-Contrast** themes (`src/webview-editorial-styles.ts`), sticky hairline masthead with a 2px sliding Studio Cobalt tab indicator, Zero-Songti CJK/Latin typography, structured bilingual subordination (`tBiHtml`), semantic health meters, 4-series Cost chart palette, unified `32px` tactile controls, WCAG 2.1 AA contrast, and zero horizontal overflow across `320px–1440px`.
- **Status bar, hover summary & Overview:** Upgraded the bottom-right status bar and native Markdown hover tooltip with `auto` / `compact` / `full` densities, opt-in speed & cache hit toggles (`statusBar.showSpeed` / `statusBar.showCacheHit`), live Speed / TTFT / Prompt Cache hover telemetry, used + remaining context tokens, exact reset clock time + countdown across all densities (eliminating cross-pool reset leaks and proto3 epoch artifacts), unknown-safe AI credits, and allowlisted quick links to **Overview**, **Models**, and **Settings**.
- **Universal base-model effort merging:** Collapsed verified thinking-effort variants into single base-model families across Gemini 4 Neon/Hydrogen/Carbon/Argon, Flash, Pro, Claude Opus/Sonnet/Haiku, GPT-OSS, legacy placeholders, and guarded future catalog families — keeping Orchestrators distinct and preserving exact per-effort IDs in Model Info, GM Data, and Cost.
- **Gemini 4 Neon & Orchestrator (Neon):** Registered `Gemini 4 Neon` Low / Medium / High / Extra (`M534`/`M533`/`M532`/`M535`) and `Orchestrator (Neon)` (`M537`, configured `M669` execution route) with 512,000 live compression limits, shared Gemini quota, and independent usage/custom pricing.
- **Modernized Profile & unknown-safe AI credits:** Retired legacy Prompt and Flow quota counters across Profile, Account Popover, and restored snapshots; added `src/account-credits.ts` to deduplicate and localize Google AI credits, labeling unreported/ambiguous readings **Not reported** (never fabricated `0`) alongside shared model quota pools, default-on privacy masking, per-account monthly expiry day, and collapsible plan limits/capabilities.
- **Cross-platform & i18n fixes:** Hardened Windows/Linux URI normalization, locale-stable number formatting, CRLF-safe hover truncation, unknown-safe quota fractions, natural Chinese developer terminology (`tokens`/`Token`, `个人`, `精简`), localized Sessions badges, and bilingual Calendar/GM Data/About layouts. Unit suite passes **57/57 test files (1,076/1,076 tests)**. See the English-then-Chinese [1.17.2 release notes and validation](releases/1.17.2.md).

## [1.17.1] - 2026-11-13

### English

- Support Orchestrator (Carbon) M667 and Orchestrator (Argon) M681 with verified distinct output limits and their shared hidden M669 execution model. Preserve the old Orchestrator alias and history.
- Group both coordinators into Gemini shared quota while retaining independent usage and custom prices. Prevent the legacy Orchestrator custom rate from leaking into Argon; expose all three price editors even before usage exists.
- Add split-model, alias, malformed-input, live-metadata, account-catalog, pricing, persistence and three-language regressions. Repackage and install 1.17.1 for actual IDE testing; see [validation and limitations](releases/1.17.1.md#validation).

## [1.17.0] - 2026-11-13

### English

- Publishes the complete Hydrogen and Orchestrator update under a new, increasing version because Open VSX extension versions are immutable, including removed versions. Use `antigravity-context-monitor-1.17.0.vsix`; do not attempt to republish 1.16.21.
- Includes all four Hydrogen efforts, Orchestrator M667/M669 delegation with shared Gemini quota and separate accounting, corrected workflow call timestamps/enrichment, and protection against false compression on model switches.
- Updates the manifest, lockfile, About page, installation instructions and bilingual release documentation. Model/accounting runtime is unchanged from the validated functional build; unknown standalone Orchestrator prices remain explicit.
- GitHub build/test CI remains removed. Local checks and installed-package validation are documented in [1.17.0 release notes](releases/1.17.0.md#validation).

## [1.16.21] - 2026-11-13

### English

- **CI policy:** Disables the GitHub build/test workflow and removes `verify.yml`; outstanding runs are cancelled. Local compilation, Vitest, and installed-IDE validation remain available. This packaging/documentation update does not change extension runtime code.

- **Orchestrator amendment:** Registers M667 coordinator and hidden M669 worker, exposes localized delegation metadata, keeps unverified prices independently editable, and fixes shared execution-ID timestamp/enrichment ambiguity and false compression across underlying model changes. Three additional real IDE requests produced nine distinct calls, including actual 4+3 coordinator/worker delegation; synthetic code passed five tests. Adds 24 route/pricing browser checks, for 174 total. Reinstall this amended 1.16.21 VSIX; the same version number now identifies a revised artifact.

Adds **Gemini 4 Hydrogen Low / Medium / High / Extra**, retaining existing models and history.

- **Verified identity and metadata:** Low / Medium / High / Extra map to `M527` / `M526` / `M525` / `M528`. The fourth tier is `gemini-4-hydrogen-xhigh`, labeled XHigh by the backend and Extra in the IDE menu; its thinking level is **100**. All four report 1,048,576 context, 262,144 maximum output, 256,000 compression, and 50,000 checkpoint-threshold tokens.
- **Tier and quota boundaries:** Extra/XHigh and localized aliases retain one fourth-tier identity. Family-only responses preserve the requested effort; malformed names and conflicting learned aliases cannot acquire a known tier or price. Hydrogen and Orchestrator share the Gemini allowance; coordinator and worker accounting remains distinct. Current account catalogs, empty states, per-tier history, and custom prices remain distinct.
- **Live rename and quota guards:** Account-specific display names retain verified built-in prices without overriding custom display-name rates. Dynamic shared-pool inference requires both an effort-specific branded catalog ID and matching provider; M667/M669 are explicitly registered in the Gemini pool, while unknown future models retain the guarded inference.
- **Reference pricing and i18n:** [Official Hydrogen Standard API prices](https://aistudio.google.com/docs/pricing#gemini-4-hydrogen), checked 2026-11-13, are $1.50 input / $7.50 output including thinking / $0.075 implicit cache reads per million tokens. No Carbon/Argon date schedule or explicit cache-write fee applies. Quota efforts support English, Chinese, and bilingual labels, including Extra
- **Release validation:** The rebuilt 1.16.21 package, installed IDE tests, automated regressions, browser fixtures, and platform limitations are tracked in the English-then-Chinese [release notes](releases/1.16.21.md#validation). Compilation and 899 tests in 50 files passed; 47 installed JavaScript files matched the build, and live checks covered 21 chat entries, one image entry, and eight real Hydrogen replies, including Low → Extra → High → Medium in one conversation. Installed-code browser fixtures passed 36 display, 9 ordinary corner, 60 interaction, 21 header, and 24 quota-edge checks. Native three-language and light/dark UI checks passed. Native Windows/Linux IDE tests were not performed. Hosted build/test CI is now disabled; the recorded local platform-mocked tests remain distinct from native verification.

## [1.16.20] - 2026-11-11

### English

Adds **Gemini 4 Carbon Low / Medium / High**, preserving existing model identities and saved history.

- **Verified IDE metadata:** Low / Medium / High map to `M438` / `M437` / `M427` and `gemini-4-carbon-{low,medium,high}`. Each tier reports 1,048,576 model-context tokens, 262,144 maximum output tokens, a 256,000 compression limit, and a separate 50,000 checkpoint threshold. Thinking levels are 1 / 2 / 3; no fixed thinking budget is inferred.
- **Identity and quota:** Placeholder IDs, catalog aliases, English/Chinese tier labels, context tracking, GM data, and persisted usage share one identity path. Family-only responses cannot overwrite a known tier. Carbon joins the Gemini quota pool and precedes Argon when no current model or live recommendation takes priority.
- **Alias and price boundaries:** Rejects concatenated names such as `Gemini 4 CarbonHigh`, unmatched parentheses, and unsupported effort labels instead of inferring a known identity or family price. Conflicting uppercase/catalog or Chinese-label aliases cannot overwrite registered effort tiers.
- **Shared quota pools:** Model Quota shows two cards: Gemini (Carbon, Argon, and Flash; nine current tiers) and Claude / GPT (Opus, Sonnet, and GPT-OSS; seven current tiers). Each pool lists available families and efforts. Percentages are not summed or averaged; inconsistent data uses ranges and per-model details, and missing data remains explicit. Unknown and image identities stay separate. Model Info, GM statistics, and pricing retain each effort tier. Installed-IDE checks verified both pools and all six family rows in English, Chinese, and bilingual modes.
- **Official dated pricing:** [Carbon Standard API rates](https://aistudio.google.com/docs/pricing#gemini-4-carbon), verified 2026-11-11, are $2 input / $10 output including thinking / $0.10 implicit cache reads per million tokens through 2026-11-30, then $4 / $20 / $0.20 from 2026-12-01. Call UTC dates select rates; custom family/tier prices and archived totals keep precedence. Carbon and Argon retain separate pricing identities. No explicit cache-write fee is added; unknown-model prices remain explicitly unavailable.
- **Validation and documentation:** Local compilation and **753 tests in 46 files** passed; all **47 installed JavaScript files** matched compiled output. Live checks verified 16 chat entries, one image entry, six Carbon text requests, shared-pool/model cards, and About 1.16.20 / IDE 2.6.0. Browser fixtures passed **36/36** display, **9/9** ordinary corner, **54/54** interaction, **21/21** header-boundary, and **18/18** quota-edge cases, with no accessibility violations. Native light/dark and three-language checks passed; Chinese, Light Modern, and Carbon Medium were restored. A hosted-runner account lock prevented all three [CI jobs](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/actions/runs/42900949800) from starting; Windows/Linux native CI and native IDE behavior were not verified. English-then-Chinese [release notes](releases/1.16.20.md) distinguish those limits from local platform-mocked tests.

## [1.16.19] - 2026-10-31

### English

Adds **Gemini 4 Argon Low / Medium / High** with dated official prices, audits all 13 current chat variants and the separate image-generation catalog, and restores monitoring in Antigravity IDE builds using the `agy` hub backend.

- **Verified model identities:** Low / Medium / High use `MODEL_PLACEHOLDER_M419` / `M418` / `M417` and `gemini-4-argon-{low,medium,high}`. Catalog IDs, localized labels, quota grouping, context tracking, GM capture, and saved history share consistent identities; family-only responses preserve known effort tiers.
- **Live metadata:** The running IDE reports 1,048,576 IDE-reported model-context tokens, 65,536 maximum output tokens, a 256,000 platform compression limit, and a separate 50,000 checkpointer threshold. Thinking levels are 1 / 2 / 3, with a minimum supported budget of 32 rather than a fixed per-request budget.
- **Precise context and live updates:** Reads provider `modelUsage` from current planner responses as well as legacy checkpoints, recognizes the selected tier before the first response, and keeps GM estimates separate from precise counts. Context includes fresh input, cache reads, cache creation, and output, so cache hits cannot silently shrink occupancy or trigger false compression. Invalidates old usage caches and re-fetches running steps; GM capacity falls back to `cwm.maxContextTokens`, and successful retry records do not duplicate retry counts.
- **Current metadata and empty/narrow UI:** Refreshes Gemini 3.8 Flash thinking levels and the 50,000 checkpointer trigger, clearing obsolete defaults only from complete live metadata. Empty status now says **No active conversation**; narrow dashboard headers wrap to prevent overlapping controls.
- **Hub discovery:** Recognizes `agy --hub` / `agy.exe` and equals-separated connection options, validates hub ports, and preserves legacy language-server and platform-specific discovery. A connected backend with no loaded conversations is an empty state, even when saved history exists.
- **Recorded-call upgrade repair:** Reconciles late timestamps and formerly unpriced zero-cost records without adding calls or tokens; preserves existing positive costs and remains idempotent.
- **Official Argon pricing:** [Google Standard API rates](https://ai.google.dev/gemini-api/docs/pricing#gemini-4-argon) are $2 input / $10 output including thinking / $0.10 implicit cache reads per million tokens through 2026-11-30, then $4 / $20 / $0.20 from 2026-12-01. Call UTC timestamps select the rate; existing archival totals and custom overrides are preserved. No explicit caching/write charge is added. Generic unknown-price safeguards remain.
- **Complete current metadata and image catalog:** Audits 13 chat variants including GPT-OSS 80,000 compression / 50,000 trigger. `imageGenerationModelIds` exposes M21 (`gemini-3.1-flash-image`, Nano Banana 2) separately with IDE limits 65,536 / 65,536; compression settings are not applicable and independent image quota is unavailable. Cards say Model context and distinguish IDE values from public API limits. Older identities remain available for saved history.
- **Image workflow and metering:** Follows bounded, deduplicated linked-subagent image steps while preserving the parent model/context. Actual M21 generation returned no separate image token/credit/GM usage; the Cost tab explicitly labels known subtotals excluding image fees. Missing image thinking metadata is shown as Not reported by IDE rather than unsupported.
- **Connection state and instance isolation:** Reads the current IDE connection from already active built-in extension exports without activating another extension. Missing/lost-backend tooltips support English, Chinese, and bilingual modes and update immediately on language changes.
- **Toolchain:** Includes Vitest 4.1.12, Node.js engines `^22.23.4 || ^24.22.1 || >=26.12.1`, and CI Node.js 26.12.1 with the updated lockfile.
- **Validation and documentation:** Local TypeScript compilation and 635 tests passed; [native CI](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/actions/workflows/verify.yml) passed on Windows, macOS, and Linux. The installed macOS plugin verified all 13 real chat variants and one real image workflow. Updates English/Chinese documentation, installation instructions, and [1.16.19 release notes](releases/1.16.19.md), with exact cache-inclusive token results and image-fee limitations.

## [1.16.18] - 2026-10-03

### English

Adds all six **Claude Opus 5.5 / Claude Sonnet 5.5** effort variants and redesigns the Models tab's model-information cards. Model configuration is based on a metadata-only probe of the locally running Antigravity IDE.

- **Exact model identities:** Opus Low / Medium / High use `MODEL_PLACEHOLDER_M400` / `M401` / `M402`; Sonnet uses `M403` / `M404` / `M405`. Catalog IDs are `claude-opus-5-5-{low,medium,high}` and `claude-sonnet-5-5-{low,medium,high}`. Placeholder IDs, catalog IDs, English/Chinese effort names, quota pooling, context limits, and pricing use consistent normalization. Family-only response names do not overwrite a requested effort tier.
- **Verified parameters:** All six models have a 1,000,000-token native context, 128,000 maximum output, 256,000 platform compression limit, and a separate 50,000 checkpointer threshold. The static context fallback is 255,000. Adaptive thinking uses effort levels 1 / 2 / 3; an omitted token budget is no longer described as no thinking budget or disabled thinking.
- **Account-specific compatibility:** Retains Claude 4.6 for accounts where it remains available and for historical usage. The live account picker determines which models appear, covering paid Pro/Ultra 5.5 rollouts, unpaid accounts that still expose 4.6, and Gemini-only pickers. No subscription-name or removal-date access rule is hardcoded.
- **Model cards:** Replaces colored threshold badges and glow effects with neutral IDE theme surfaces and aligned metric rows. Cards distinguish compression limits from native context, show readable providers and complete wrapping model IDs, and support adaptive/dynamic/fixed-budget thinking states. English, Chinese, bilingual, narrow-panel, light, dark, and high-contrast variants share the layout.
- **Pricing:** Adds official Claude Opus 5.5 rates of $4 input / $20 output / $0.20 cache read / $5 cache write (5 minutes), and Sonnet 5.5 rates of $2 / $10 / $0.20 / $2.50 respectively, per million tokens. Official 1-hour cache-write rates are $8 for Opus and $4 for Sonnet. The built-in cache-write reference rate is for 5 minutes. Cost estimates continue to exclude cache creation fees because telemetry does not reliably identify creation tokens and TTL; 1-hour write fees are not added automatically either. Reported cache reads remain included. Cost values are local API-equivalent estimates, not Antigravity subscription charges.
- **Regression coverage and reproducibility:** Extends model identity, adaptive metadata, account model lists, pricing, quota, i18n, and model-card edge-case coverage. Adds a Node.js 22 compile/test workflow for Windows, macOS, and Linux and commits the existing dependency lockfile without upgrading dependencies.
- **Model refresh and editing fixes:** A successful empty picker clears the previous account's visible model list; live catalog IDs remain intact; pricing does not cross model generations. Price drafts survive polling and a first call appearing for another effort tier in the same family. Invalid prices cannot be saved, and pause/resume keeps its label, ARIA state, and indicator synchronized.
- **Verified locally:** TypeScript compilation and **362 tests across 26 files** passed. The new VSIX was installed in the running **Antigravity IDE 2.5.5 on macOS** and verified after reload; all 45 installed JavaScript files matched the package and local build byte for byte. The installed build also passed **36/36 browser rendering cases** and **15/15 interaction assertions**. The Windows/macOS/Linux compile/test matrix reports its results in [GitHub Actions](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/actions/workflows/verify.yml).
- Updates the English/Chinese README, technical guide, project structure, package version, and [versioned release notes](releases/1.16.18.md).

Pricing source: [official Claude pricing](https://platform.claude.com/docs/en/about-claude/pricing), 2026-10-03. Verification results and installation details are recorded in the [1.16.18 release notes](releases/1.16.18.md).

## [1.16.17] - 2026-09-05

### English

Adds complete Gemini 3.8 Flash support using data cross-verified from both language-server instances of the locally running **Antigravity IDE**. This is not a display-label-only update: identity resolution, static fallbacks, live checkpointer overrides, model specs, quota pooling, default-model selection, cost estimation, historical backfill, localized aliases, GM capture, UI ordering, docs, tests, and the packaged manifest all move together.

- **High / Medium / Low** are `MODEL_PLACEHOLDER_M318` / `M319` / `M320`, with catalog IDs `gemini-3.8-flash-high` / `-medium` / `-low`. The catalog-only tiered router is `M322`.
- All four catalog entries report a 1,048,576 native context, 65,536 max output, 256,000 checkpointer limit, 140,000 threshold, Google Gemini provider, and thinking support. Picker thinking budgets are dynamic (`-1`) / 4,000 / 1,000.
- `M318` replaces `M298` as the platform default and as the status-bar Gemini-pool representative. The live Google AI Pro picker remains 14 items: 3.8 / 3.7 / 3.6 Flash, 3.1 Pro, Claude 4.6, and GPT-OSS; 3.5 remains registered for catalog/history compatibility.
- Adds the official introductory Gemini 3.8 Flash rate: $0.75 / 1M input and $3.75 / 1M output through 2026-12-31, then $1.50 / $7.50. Historical backfill preserves the 2026 rate after the 2027 table cutover, including raw placeholder and Chinese-localized keys.
- Adds Chinese `高` / `中` / `低` identity aliases so pricing, quota pooling, archival, and display normalization agree before or without a live label fetch.
- Verification: TypeScript clean; 23 test files / 297 tests green (+15); the two live IDE language servers returned identical picker/catalog model facts. The newly packaged VSIX was installed into Antigravity IDE and verified on a fresh extension host.

Official pricing sources: [Google Antigravity](https://antigravity.google/blog/gemini-3-8-flash-in-google-antigravity) and [Google Blog](https://blog.google/innovation-and-ai/models-and-research/gemini-models/3-8-flash-and-3-8-flash-cyber/).

## [1.16.16] - 2026-08-14

> A correctness patch on v1.16.15, from an adversarial review of the released tree. Fixes a cost-recovery defect that could **silently double an archived day's total** on the legacy archival path; brings the `ss` port parser in line with the `netstat` and `lsof` ones, which matters more than it looks because v1.16.15 made `ss` the primary port source for a WSL-hosted extension; and stops the Cost tab and the Calendar disagreeing about the same usage. tsc clean, 23 files / 282 vitest tests green.

### 🐛 Fixed

- **Cost recovery could double an archived day, permanently and without a trace**:
  The legacy archival path wrote each model's cost under its normalized display name while the rows themselves are keyed by the raw model id. Whenever those two disagreed — a raw `MODEL_PLACEHOLDER_Mxxx` key, a retired placeholder alongside its replacement, or the short-id diagnostic naming — every per-model row was archived with no cost at all, even though the day total already held the full amount. v1.16.15's cost recovery then read those rows as unpriced and added the same money a second time. A re-run would find every row priced and report nothing left to fix, so the inflated figure was permanent. Archival now keys per-model costs by the raw key the rows are actually stored under, and the recovery pass refuses any cycle whose total exceeds what its priced rows account for, which also protects days already archived in that shape. Only the legacy path was affected — the ledger path, which is what a machine that has been running v1.18.0 or later uses, was correct.

- **The `ss` port parser could not read the IPv6 forms it actually prints**:
  v1.16.15 widened the accepted bind addresses for `netstat` and `lsof` but left `ss` on its old pattern, which cannot match the bracketed forms iproute2 has printed since 4.13 — in `[::]:8082` the `::` is followed by `]` rather than by the port separator. A server bound to IPv6 therefore reproduced issue #64 exactly: the row passes the PID filter, no port comes out, and discovery reports the server missing. v1.16.15 made this worse rather than better: the new WSL-local discovery skips `netstat` outright, and a minimal WSL distro image often has no `lsof`, so `ss` became that path's primary port source rather than a rarely-used fallback. It now reads the Local Address column positionally through the same helper as the other two, so all three agree on every bind form, and it also handles the interface suffix `ss` appends to a device-bound socket.

- **The Cost tab and the Calendar disagreed about the same usage**:
  v1.16.15 routed every cost surface through the lookup that lets a user's custom price win — except the Cost tab itself, which was left on the merged-table lookup. A merged table cannot apply a custom price when the ledger key is a raw placeholder or a catalog id, both of which are legitimate ledger keys, so the Cost tab showed the built-in rate today while the Calendar showed the custom rate tomorrow.

- **Activity model cards billed thinking tokens twice**:
  Thinking tokens are a subset of the reported output count and must be subtracted before the output rate applies. Two of the five cost sites in the Activity panel applied both rates to the same tokens, overcharging by exactly the thinking count times the output rate. Pre-existing; both now use the same shared formula as everything else.

- **A port outside the valid range aborted the whole of discovery**:
  Node rejects a port above 65535 by throwing synchronously from inside the probe, and that throw is caught above the port loop — so a single out-of-range value abandoned every remaining port rather than skipping itself. Not reachable from kernel output, but it is the payload half of the parsing defect below.

- **The lsof reader could take a port from the COMMAND column**:
  It scanned columns left to right and returned the first that parsed as an address. COMMAND is the first column and holds a process name, which a program can set for itself — the one column whose contents can also look like an address. Since only the first match per line is used, a name shaped like `0.0.0.0:8080` would have replaced the real port outright rather than merely adding a wrong one. Not reachable in practice, because `lsof` is invoked with `-a -p <pid>` so the name is always the language server's own, but the test that claimed to cover this asserted something about the columns that is not true. It now reads right to left, where the address column always is.

### 📝 Docs

- Corrected an unverified claim in the v1.16.15 entry: German is the only Windows locale with real evidence of a translated `netstat` State column. French, Spanish, Portuguese, Russian, Korean, Chinese and Japanese captures all print the English `LISTENING`; the translation lists circulating elsewhere are contradicted by real output. The fix never depended on a word list, so only the wording changed.

### ✅ Tests

  The doubling defect is pinned from both ends: one test asserts archival writes the cost under the raw breakdown key, another that the recovery pass refuses a cycle whose total already covers its unpriced rows, and a third that it still fills when the priced rows account for the whole total. Discovery gained the bracketed IPv6 forms for `ss`, its header and non-listening rows, a COMMAND column shaped like an address, an out-of-range port, and a cross-check that all three extractors agree on every bind form they share.

## [1.16.15] - 2026-08-14

> Adds full support for the new **Gemini 3.7 Flash** family (High / Medium / Low) with registry data live-probed from the running IDE, and repairs a silent break the platform introduced meanwhile: **Gemini 3.6 Flash was renumbered** from `M264` / `M265` / `M266` to `M71` / `M72` / `M73`, which left every 3.6 tier unrecognised on v1.16.14. Fixes **issue #64** (reported by @SecretLUL, who also sent PR #65): language-server discovery failed on non-English Windows, and separately missed a server bound to all interfaces. Overhauls how cost is priced — custom prices never actually reached the ledger, localized display names resolved to no price at all so every Gemini model read $0 on a non-English UI, and days archived before a model had a price row are now recovered from their stored token counts. Also corrects registry values that had drifted from what the language server reports and hardens the quota-pool matcher against M-number prefix collisions. Probes were cross-checked against two live language-server instances; pricing was verified against Google's own launch post. tsc clean, 23 files / 273 vitest tests green.

### ✨ Added

- **Gemini 3.7 Flash (High / Medium / Low) support**:
  Live-probed from the running IDE (two language-server instances cross-checked, picker + catalog): `MODEL_PLACEHOLDER_M298` / `M299` / `M300` (`gemini-3.7-flash-high` / `-medium` / `-low`). Registered across all six registry tables — `DEFAULT_CONTEXT_LIMITS` (255,000 fallback; live checkpointer 256,000 / threshold 140,000), `responseModelAliases`, `KNOWN_QUOTA_POOLS` (**gemini** pool), `STATIC_MODEL_NAME_FALLBACKS`, `activeModelSpecs` (native 1M context / 64K output, `supportsThinking: true`, thinking budget −1 / 4,000 / 1,000 by tier), and the Models-tab order, which now mirrors the platform's own Recommended sort. `M298` is the new platform default model, tagged "Fast" / "Limited time". The picker grew from 11 entries to 14 — three Flash generations now coexist.

- **Gemini 3.7 Flash pricing**:
  New `gemini-3.7-flash` family key in `DEFAULT_PRICING`: **$0.75 input / $3.75 output per 1M tokens**, context caching $0.075 — exactly half of 3.6 Flash. Per Google's launch post footnote, this is *introductory* pricing that expires **2026-12-31**; from 2027-01-01 the rates double to $1.50 / $7.50 (parity with 3.6 Flash), and the pricing row carries a dated in-code note to flip it. Without this key `findPricing()` cannot fuzzy-match 3.7 responseModels onto any neighbouring Flash generation — `gemini-3.7-flash-high` shares no prefix with `gemini-3-flash`, `gemini-3.5-flash` or `gemini-3.6-flash` — so every 3.7 call would have been silently costed at $0, including the costs written into daily archives.

- **Anti-drift invariants over the whole registry**:
  Three new tests assert properties of **every** registered model rather than of a hand-listed few, which is what a partial patch slips past. (1) Every model in `activeModelSpecs` must be recognised by `guessContextLimitSpec()` and never fall through to the `{0, 0, 0}` unknown branch — the exact failure mode that has now shipped twice, where a model reaches the spec tables but its M-number is forgotten in the heuristic's exact-match set and the UI shows a permanent "calculating threshold…" shimmer with no error anywhere. (2) Every model's static fallback must sit exactly 1,000 below its spec's real limit, which is the registry's own convention for telling a fallback from a live capture. (3) Every model's raw catalog id must agree with its placeholder on the context limit, so the status bar and the Models tab can never report different windows for the same model. Writing (3) immediately surfaced a real case worth keeping: a retired spec that shares its catalog name with the model that took its identity over.

### 🐛 Fixed

- **Gemini 3.6 Flash renumbered by the platform — all three tiers went unrecognised**:
  Live probing found `gemini-3.6-flash-high` / `-medium` / `-low` now resolving to `M71` / `M72` / `M73`, not the `M264` / `M265` / `M266` that v1.16.14 registered. On v1.16.14 that means each 3.6 tier missed `DEFAULT_CONTEXT_LIMITS`, missed the `guessContextLimitSpec()` exact-match set (a permanent "calculating threshold…" shimmer), and missed `KNOWN_QUOTA_POOLS` — so `getQuotaPoolKey()` fell back to the raw `resetTime` and split 3.6 into phantom pools separate from the rest of Gemini. All aliases and reverse lookups now point at the active numbers. The old numbers are **kept as retired IDs**, not deleted: upgrading users have daily ledgers and archives keyed by `M264`-`M266`, and dropping those keys would render historical rows as a raw placeholder string with no limit. Because old and new share a display label, `resolveModelId()` resolves the label to the **active** ID (via `RETIRED_PLACEHOLDER_IDS`), and `getModelBaseName()` merges both onto one cost row and one quota pool — so nothing double-counts and nothing splits in two.

- **Quota-pool matcher collided on M-number prefixes**:
  Three fallback paths in `gm/tracker.ts` compared model identifiers with two-way `includes()`. When `normalizeModelDisplayName()` cannot resolve an ID it returns the raw ID unchanged, so those comparisons ran on raw IDs where M-numbers are plain decimal and therefore prefix-collide: `model_placeholder_m187` contains `model_placeholder_m18`, and the new `m298` / `m300` contain `m29` / `m30`. A call could be matched into the wrong quota pool or counted as already archived under another model's pool, zeroing the running daily total for a model still in use. Substring matching is now restricted to human-readable labels; raw IDs go through exact equality only, which was already present on every one of those paths.

- **New platform models could be ignored by the live-parameter sync**:
  The checkpointer sync only called `updateModelSpec()` when `resolveModelId()` already knew the model, so a model the platform ships *before* the extension registers it was skipped entirely — even though its real parameters were sitting in the response just parsed. Canonical `MODEL_*` identifiers handed to us by the platform are now trusted directly, so a future unregistered model still picks up its live context limit, threshold and thinking profile instead of showing an indefinite shimmer.

- **Model discovery failed on non-English Windows**:
  `netstatLineMatchesPid()` gated on the literal English string `LISTENING`. Windows localizes netstat's State column on at least one locale — German prints `ABHÖREN` — so on those machines every candidate line was rejected, no port was ever found, and the extension reported "LS not found" indefinitely. The English fast path is unchanged; a locale-independent structural check was added behind it (a listening TCP row is `TCP <local> <foreign> <STATE> <PID>` with a wildcard foreign address). Connected sockets and UDP rows are still rejected, now with tests covering both.

- **Registry values that had drifted from live data**:
  Every Gemini Flash tier reports `supportsThinking: true` with a non-zero thinking budget, but the tables hardcoded `false` / `0`; Claude `M35` / `M26` report a checkpointer threshold of 50,000 and a 1,024 thinking budget, not the 100,000 / 32,000 on record; Gemini 3.1 Pro reports a 50,000 threshold and thinking support, not 60,000 without; and `gemini-3-flash` (`M18`) reports a 128,000 limit against a stale 159,000 fallback. `M18` is also not retired — it is a live catalog model that simply never appears in the picker, and both READMEs said otherwise. All corrected against the probe.

- **Thinking budget rendered as a raw "-1"**:
  `-1` is the platform's sentinel for a dynamic, model-decided thinking budget, and it is what every "High" tier reports (3.7 / 3.6 / 3.5 High, plus `M18` and `M196`). The Models tab printed it verbatim as "Enabled (Budget: -1)". It now renders as "Dynamic" / "动态" on its own — an unbounded budget is one fact, not "enabled" plus a number. Real budgets still render as "Enabled (Budget: N)", and inside that wrapper a `0` reads "None" / "无" and a non-finite value reads "Unspecified" / "未指定".

- **Status-bar tooltip showed three identical rows and hid the default model**:
  The compact quota table listed one row per MODEL, but all 11 Gemini models share a single quota pool and therefore report the same percentage and the same reset time. With the tie broken alphabetically — and whenever the model you are on is not itself the alphabetical winner — the three visible rows were Gemini 3.1 Pro (High), Gemini 3.1 Pro (Low) and Gemini 3.5 Flash (High) — the same number three times — while "… and 11 more models" hid everything else, including Gemini 3.7 Flash (High), the platform default. The table now collapses each quota pool into ONE row labelled with a representative model and a count ("Gemini 3.7 Flash (High) · 11"), preferring the model you are using, then the platform default, then the newest generation. Measured against the real 14-model payload: compact went from 3 rows / 11 hidden to 2 rows / 0 hidden.

- **Tooltip density is measured in quota pools, so the default tooltip is no longer forced compact**:
  The density heuristic counted MODELS while the table renders POOLS. With 14 models across 2 pools it forced compact mode on a two-row table, folding away session detail lines for no reason. It now counts what is actually rendered. Practical effect: at `window.zoomLevel` 0 to 0.49 the tooltip returns to normal density (it was compact since the picker passed 8 models); at zoom ≥ 0.5 nothing changes — issue #63's clipping mitigation still engages there, and the quota table is two rows rather than fourteen, so it has far more headroom than before. The fold hint also now says "quota pools" rather than "models", since a single hidden row can stand for eleven models.

- **A successful-but-empty parameter sync latched forever**:
  The checkpointer sync reported success even when it resolved zero overrides, and the caller latched on that success and skipped the sync for the rest of the session. An empty result means either the platform moved the response envelope — this is the only place in the codebase that reads a nested `response.models` rather than a top-level field, so a platform-side reshuffle lands here first — or no model currently carries a checkpointer experiment. Both are recoverable on a later poll, but the old code left every model pinned to its static fallback while the log said "Sync completed successfully". It now reports failure so the next poll retries, and logs the response's top-level keys once so an envelope change is visible instead of silent.

- **Raw placeholder strings could be written into the persisted ledger**:
  The daily ledger keys each model bucket by display name, but the helper that produces it returns its input unchanged when it cannot resolve a name — and that value is truthy, so the intended fallback chain never fired. Meanwhile the ledger is written before the language server is ever contacted (startup archival) and again on every poll before the LS block, so any model the registry did not yet know was filed under a literal `MODEL_PLACEHOLDER_Mxxx` key. Once on disk it never merged with that model's named row: the same model showed up twice in the calendar, in the activity panel and in archived daily stats. Two changes close the window — the label table is now seeded from the last known good configs at activation and refreshed on every periodic user-status poll (previously only on first language-server discovery and on PID change, both silently swallowed on failure), and the ledger key resolution now refuses to file a raw platform identifier when any human-readable form is available.

- **Unknown models were isolated into phantom quota pools by default**:
  `getQuotaPoolKey()` fell straight through to the raw reset time for any model not in the static pool table — an assumption that an unregistered model belongs to no existing pool. That is the unsafe direction, and it is what turned each new or renumbered Gemini tier into its own phantom pool three releases running. Lookups now also normalize catalog ids and display labels to their placeholder (previously only the placeholder form worked, and a raw reset time is a poor pool key because it drifts — on 2026-08-14 the same models reported 23:27:33 via one endpoint and 23:31:25 via another minutes apart, so pool members recorded from different samples land in different buckets), and an unregistered model falls back to its provider from the live spec, so a future Google model pools with Gemini without waiting for a release.

- **Remote-WSL discovery was case-sensitive**:
  The Remote-WSL branch matched the language-server process line with a case-sensitive test, so an install path spelled `Antigravity` produced zero matches and "no language_server process found inside distro" on a perfectly healthy machine. Both the generic process filter and the native Windows branch were made case-insensitive when issue #62 was fixed in v1.16.13; this branch was missed. The line is lower-cased for the comparison only — the original is preserved byte-for-byte because it carries the CSRF token.

- **Registry self-consistency holes found by the new invariants**:
  `getModelSpecs()` writes the resolved name back onto the shared spec object, and the name resolver echoes the raw key when it knows nothing — so `MODEL_UNSPECIFIED`, which is in neither the API map nor the static fallbacks, permanently overwrote its own spec name with the placeholder string. The generation detector in `guessContextLimitSpec()` only understood dotted versions, so every underscore-spelled platform id (`MODEL_GOOGLE_GEMINI_2_5_FLASH_LITE`, the older catalog spelling of the sub-agent model the README describes) was given the 3.5+ profile of 256K with thinking support instead of its real 128K without. Both fixed, both pinned by tests.

- **Port discovery missed a language server bound to all interfaces (issue #64)**:
  Reported by **@SecretLUL**, who also opened **PR #65** with a fix. Their report is what surfaced the localized-`netstat` break above; their patch additionally widened the bind addresses accepted when reading the port back out, which the localized-state fix alone did not cover. Both `extractPortFromNetstat` and the `lsof` path matched only a literal `127.0.0.1:PORT`, so a server listening on `0.0.0.0` (or `*`, `[::]`, `[::1]`) passed the PID and state checks and then yielded no port at all — discovery reported "no listening ports found" for a server that was running and reachable. Both now read the local-address column and accept every form that a client on 127.0.0.1 can reach. The column is read positionally rather than by scanning the line: a `netstat` listening row carries `0.0.0.0:0` in its *foreign* column, so scanning hands back port 0 for any row whose local address is a real interface IP.

- **Custom pricing never reached the ledger, for two separate reasons**:
  The daily ledger priced calls against the built-in table only, so the Cost tab and the Calendar disagreed about the same day. Passing the merged table in — the obvious fix — changes nothing, which is why this survived: custom rows are unreachable through a merged table twice over. The prefix and fuzzy passes in `findPricing` walk keys in insertion order, so built-in `gemini-3.7-flash` is always reached before any custom row and wins for every variant id that starts with it. And the two sides do not even use the same key space — the Pricing tab labels its editable rows with the ledger's model key, a display name such as "Gemini 3.7 Flash (High)", while the ledger looks pricing up by catalog id such as `gemini-3.7-flash-high`. A new `findPricingWithCustom()` consults the custom table first and under every spelling a model answers to, and the archival, Calendar, Today's-ledger, model-card and timeline cost paths all go through it.

- **Costs archived at $0 are now recovered from their stored tokens**:
  A call is priced the moment it is recorded, so a model the platform ships mid-cycle — one with no price row yet — was recorded at $0 and then frozen into the archive that way. Gemini 3.7 Flash is exactly this case, and it became the platform default, so it likely affected everyone who kept the default. Two changes recover it. Archival now re-prices the day from the token counts the ledger kept alongside, which is the moment a number becomes permanent and so should use the best price available then rather than whatever the table held that morning. And a self-healing pass at startup fills per-model rows in already-archived days that carry no cost at all. That pass only ever fills gaps — a row already holding a number was priced correctly when written and comes out byte-identical — which is what makes it safe to run on every activation instead of once: a row whose model is still unknown today gets filled by whichever future release adds that price. Backfilled figures are flagged, because archived rows never kept cache-read tokens and a re-priced figure therefore excludes cache and is an underestimate. A model that resolves to no price is left absent rather than written as 0, which would be indistinguishable from a real zero-cost day. Days inside the Gemini 3.7 Flash introductory window are priced at the introductory rate even when backfilled after it expires, so a 2026 day cannot silently double once the table rolls over to the 2027 rates.

- **Localized display names resolved to no pricing at all**:
  With a non-English UI the cost of every Gemini model read $0. Model tiers are only resolvable while their suffix is in English, and the localized suffix survives kebab-casing, so "Gemini 3.1 Pro (高)" reached the end of `findPricing` unmatched. Claude names happened to survive — their built-in keys spell the decimal with a dash, matching the fallback's rewrite — while every Gemini key keeps the dot and so did not, which is why this went unnoticed. Both decimal spellings are now tried, along with the name stripped of its trailing tier parenthetical, which is locale-independent.

- **A WSL-hosted extension never looked for the server in its own distro**:
  Under Remote-WSL the IDE spawns `language_server_linux_x64` inside the distro, and when the extension host also runs there that server is directly reachable on 127.0.0.1. But discovery treated "we are under WSL" as "the server is on the Windows host" and went straight to `/mnt/c` interop, so the one server such a host can actually connect to was never enumerated — the process filter's own WSL branch was unreachable code as a result. It now tries the local Linux server first and falls through to the Windows host as before. When the Windows-side server is found but every probe fails, the log now says why instead of reporting a generic failure that reads like the server is down.

- **Low-quota warning truncated by the model list**:
  The shared gemini pool now spans three Flash generations plus Pro, and the warning joined every label — producing a notification so long that VS Code truncated it before the remaining-percentage, the only number that matters there. The list is now capped at three names plus a `+N` suffix, matching what the reset notification already did.

### ✨ Improved

- **Panels hold up as the model list keeps growing**:
  With 14 models in the picker, the quota grid, Models-tab spec cards and Activity model cards switched to `repeat(auto-fill, minmax(min(100%, 220px), 1fr))` (240px for the Models-tab spec cards) so they reflow to a single column in a narrow panel instead of overflowing a fixed two-column layout; no count is hardcoded. The pricing editor rows no longer depend on `subgrid` (Chromium 114, which ships in VS Code 1.85, does not enable it) and stack vertically below 480px. Left accent colours cycle every 6 rows instead of running out. Long names such as "Gemini 3.7 Flash (Medium)" now wrap or ellipsise with a full `title`, and badges no longer get pushed off-screen — checked in both English and Chinese, where label widths differ. `color-mix(in srgb, …)` usages gained `rgba` fallbacks.

- **Bilingual gaps**:
  Model tag titles (`Fast` / `New` / `Preview` / `Beta` / `Limited time`), Activity credits / checkpoint / MCP / artifact labels, DNA and completion config labels (`maxTokens`, `topK`, `topP`, …) and the cost-detail `tok × $…/M` line are now bilingual. Model display names themselves remain untranslated by design — they are the LS API's `label` verbatim, and reverse lookups resolve IDs by matching that exact string.

### ⚠️ Known issues

- **Backfilled costs exclude cache reads and are an underestimate**:
  Archived per-model rows never kept cache-read token counts — they are dropped when a day rolls over — so a cost recovered from an archived day covers input, output and thinking only. How far it falls short is not knowable from the archive either, since the cache *hit rate* that is kept counts calls, not tokens. Such rows are flagged so a re-priced estimate is not mistaken for an original record. Days still in today's ledger are unaffected: cache tokens are present there and re-pricing is exact.

- **A recovered cost can flicker while an older window is still open**:
  Persisted state is written as a whole-file snapshot with no cross-window watcher, so any window still holding the copy it read at startup reverts whatever another window wrote — this is long-standing and applies to every field in the store, not just cost. Observed directly during testing: with a window from before the upgrade still running, a recovered cost appeared, was overwritten back to nothing, then reappeared. It converges, because the recovery only ever fills gaps and re-runs on every activation, and no amount can be double-counted — a row already holding a number is skipped. Closing windows that predate the upgrade settles it immediately.

- **Cost settled at a quota reset cannot be re-priced**:
  A settled entry keeps pool-level totals and per-model call counts but no per-model token split, so there is nothing to re-price it from and it keeps the cost it was written with. Its per-model share is apportioned by call count, which is approximate whenever models sharing a pool have different token profiles. Pre-existing and unchanged.

- **A Windows-hosted language server stays unreachable from inside WSL**:
  This release makes a WSL-hosted extension find the language server running inside its own distro, which is the case it can actually connect to. The other case cannot be fixed from here: the Windows-side server binds the Windows loopback address, and under WSL2's default NAT networking no address the extension could dial reaches a socket bound there — the kernel refuses the connection outright, so this is not a firewall setting anyone can change. Discovery now says so explicitly rather than reporting a generic probe failure. The two workarounds are to install the extension on the Windows side (the default `extensionKind: ["ui", "workspace"]` behaviour under Remote-WSL, so most users are already there) or to enable `networkingMode=mirrored`, which Microsoft documents as making Windows services reachable on localhost from Linux — reported as unreliable on some builds, hence a workaround rather than a fix.

### ✅ Tests

  Two new files cover the cost work. `pricing-resolution.test.ts` pins the localized display names that used to resolve to nothing, the two independent reasons a custom price could not reach the ledger — including a test that asserts the *old* merged-table behaviour, so the regression cannot come back unnoticed — and archival re-pricing recovering a cost the ledger froze at zero. `cost-backfill.test.ts` covers the backfill's guarantees rather than one happy path: a row with a cost is untouched, an unresolvable model stays absent instead of becoming 0, a model with no tokens likewise, a custom price outranks the introductory-window special case, a 2026 Gemini 3.7 Flash day is priced at the introductory rate even against a post-2027 table, the day total moves by exactly the sum of the rows filled, running twice equals running once, and the persisted version stays 1 so no reader discards the blob. Discovery gained wildcard-bind cases for both `netstat` and `lsof`, a guard that the foreign column is never mistaken for the local one, and the WSL binary override. Verified against this machine's real archive: 2 rows recovered, 53 already-priced rows byte-identical, second run a no-op.
  New coverage for the 3.7 registration (alias resolution, display names, 255K fallback, gemini pooling against a live resetTime, pooling by catalog id and display label as well as by placeholder, introductory pricing that must not bleed into the 3.6 / 3.5 rows, and the per-tier thinking profile), for the 3.6 renumber (active-ID preference on label lookup, archived `M264`-`M266` still resolving, old and new merging onto one aggregation key and one pool, identical pricing, and a GM-tracker case proving a call tagged with a retired placeholder is still counted into a pool expressed with live IDs), an exact-match collision guard for the new numbers (`M2980` / `M710` / `M7` must not inherit the Flash profile) plus a GM-tracker guard that an unrelated model is not swept in by M-number prefix collision, the three whole-registry invariants described above, a whole-lineup pooling test spanning three Flash generations, underscore-spelled platform ids resolving to the right generation, quota-pool collapsing in the tooltip under the real 14-model payload, and localized-Windows netstat cases including a connected socket and a UDP row.

## [1.16.14] - 2026-07-22

> Adds full support for the new **Gemini 3.6 Flash** family (High / Medium / Low) with registry data live-probed from the running IDE, and fixes the **issue #63** status-bar tooltip clipping under `window.zoomLevel`. Ships registry corrections found during probing: M84's takeover of the "Gemini 3.5 Flash (High)" identity, doubled Flash context limits (128K → 256K), and an M-number substring-collision fix in the context-limit heuristic. Verified with a two-round codex adversarial review, cross-checked probes against two live language-server instances, and a live IDE install test. tsc clean, 21 files / 203 vitest tests green.
>
> Thanks **@damifan3** for the clear issue #63 report with screenshots (`window.zoomLevel: 0.5` + a clipped, unscrollable quota table) — it pinned the root cause immediately!

### ✨ Added

- **Gemini 3.6 Flash (High / Medium / Low) support**:
  Live-probed from the running IDE (two language-server instances cross-checked, picker + catalog): `MODEL_PLACEHOLDER_M264` / `M265` / `M266` (`gemini-3.6-flash-high` / `-medium` / `-low`), plus the catalog-only `M196` (`gemini-3.6-flash-tiered`). Registered across all six registry tables — `DEFAULT_CONTEXT_LIMITS` (255,000 fallback; live checkpointer 256,000 / threshold 140,000), `responseModelAliases`, `KNOWN_QUOTA_POOLS` (**gemini** pool, evidenced by provider + checkpointer profile + sort group; without this entry `getQuotaPoolKey()` would fall back to raw `resetTime` and split 3.6 into phantom pools), `STATIC_MODEL_NAME_FALLBACKS`, `activeModelSpecs` (native 1M context / 64K output), and the Models-tab order. 3.6 coexists with 3.5 — the platform now defaults to M264 (tagged "Fast" / "Limited time").

- **Gemini 3.6 Flash pricing**:
  New `gemini-3.6-flash` family key in `DEFAULT_PRICING`: **$1.50 input / $7.50 output per 1M tokens** (official Gemini API pricing, verified 2026-07-22 — output is cheaper than 3.5 Flash's $9.00). Without this key, 3.6 responseModels cannot fuzzy-match the 3.5 keys and every call would be silently costed at $0 — including costs written into daily archives, permanently under-reporting history.

### 🐛 Fixed

- **Status-bar tooltip clipped under `window.zoomLevel`, with no scrollbar** (issue #63, thanks **@damifan3**):
  VS Code's status-bar hover has a fixed max height and cannot scroll, and the quota table grew one row per model — so under zoom the tooltip bottom (quota rows, credits, CTA) was simply cut off. New setting `antigravityContextMonitor.statusBar.tooltipDensity` (`auto` | `compact` | `full`, default `auto`) plus content-side budgeting in the new pure module `tooltip-budget.ts`: the quota table is capped (compact 3 / normal 5 rows; current model pinned first, scarcest quota next) with an "… and N more models — click to view all" line, low-priority sections fold first (checkpoint block, per-line details), and the "click to view details" CTA always stays last. All three tooltip entry points (active / idle / no-conversation) share the same budget. `auto` compacts when `window.zoomLevel ≥ 0.5`, when quota rows overflow, or under bilingual display pressure; configuration changes hot-reload the tooltip and a one-shot `Tooltip density: …` diagnostic line is logged for field debugging. The full model list remains available in the details panel (click the status bar), which scrolls properly.

- **Model registry drift: M84 identity takeover & doubled Flash limits**:
  Live probing showed `gemini-3-flash-agent` now resolves to **M84**, which has taken over the "Gemini 3.5 Flash (High)" identity, while M133 / M132 / M47 have been fully retired platform-side (kept as archived-data fallbacks, marked `[Retired]`). The 3.5 Flash checkpointer limit doubled to 256,000 in 2026-07, so the stale 127,000 static fallbacks for M84 / M20 / M187 were corrected to 255,000 (the intentional −1K offset distinguishes a static fallback from a live capture).

- **Context-limit heuristic M-number substring collision**:
  `guessContextLimitSpec()` matched placeholder IDs by substring, so `M264` / `M265` / `M266` (all containing `m26`) would have been misclassified as Claude 160K thinking models. Placeholder IDs now match by exact M-number; unknown placeholders defer to live telemetry (returning the "calculating threshold…" shimmer) instead of falling back to keyword guessing. Hardened further after adversarial review: the Flash keyword branch is now generation-aware (pre-3.5 names such as `gemini-2.5-flash` / `gemini-3.1-flash-lite` keep the 128K profile; 3.5+ and unversioned names get 256,000 / 140,000), raw catalog names resolve through registered placeholders first (so `gemini-3-flash` matches M18's limit instead of a keyword guess), display labels resolve to the active ID rather than a retired one (`Gemini 3.5 Flash (High)` → M84), and the `MODEL_UNSPECIFIED` spec was aligned to the doubled Flash profile.

- **Bilingual gaps**:
  The initializing status-bar text and the About-page platform-chip `aria-label`s are now bilingual (previously English-only).

### ✅ Tests

  New `tests/statusbar-tooltip.test.ts` (42 cases: quota-row selection, density-mode matrix incl. the zoom 0.5 boundary, CTA-last invariant, compact line budget, "… and N more" interpolation, protected quota-table budget regressions incl. a 45-line full-load scenario, emoji display width) and `tests/models-registry.test.ts` (12 cases: collision guard M264-266 vs M26/M35 incl. a hypothetical M350, Models-tab order, `gemini-3-flash-agent` → M84, 3.6 pricing lookup, plus 4 adversarial-review regression pins — label → active-ID resolution, raw-name/placeholder split closure, UNSPECIFIED spec alignment, generation-aware Flash fallback), plus extended pool-grouping (`KNOWN_QUOTA_POOLS` beats `resetTime` fallback), GM alias-capture, and display-name regression cases.

### 📊 Stats

- **Files changed**: 13 code (10 modified + `src/tooltip-budget.ts`, `tests/statusbar-tooltip.test.ts`, `tests/models-registry.test.ts` new) + docs
- **TypeScript compile**: Zero errors · **vitest**: 21 files / 203 tests green
- **DailyLedger contract**: untouched (`serialize()` keys unchanged; `hasData` contract tests green) / DailyLedger 契约未触碰（`serialize()` 键集不变，`hasData` 契约用例全绿）

## [1.16.13] - 2026-07-02

> Fixes the Windows-only "LS not found" reported in **issue #62** (Windows 11 + Antigravity v2.1.1): the native discovery branch invoked `wmic` / `powershell.exe` / `netstat` by bare name, so a truncated Extension Host `PATH` silently broke language-server detection. Verified with a three-layer pass — Codex adversarial review (which caught and fixed a PID-range regression), an empty-`PATH` isolation probe, and a live IDE reload test (`PATH check: hasWbem=true` + `LS found pid=… port=…`, 0 errors). tsc clean, 19 files / 153 vitest tests green.
>
> Reported by **@SecretLUL** with a clear, reproducible Windows 11 / Antigravity 2.1.1 write-up (including the Administrator `launch-failed` crash) that made the root cause easy to pin down — huge thanks!

### 🐛 Fixed

- **Windows LS discovery no longer depends on the Extension Host `PATH`** (issue #62):
  The native Windows branch now invokes `wmic` / `powershell.exe` / `netstat` by absolute `%SystemRoot%` path (`System32\wbem\WMIC.exe`, `System32\WindowsPowerShell\v1.0\powershell.exe`, `System32\NETSTAT.EXE`) via a new exported `buildWindowsExePath()`, mirroring what the WSL branch already did. When Antigravity is launched from the GUI with a truncated `PATH` (e.g. Win11 24H2+/25H2 removed WMIC as a Feature-on-Demand, dropping `System32\wbem`; or a missing `System32\WindowsPowerShell\v1.0`), `execFile` no longer fails with `ENOENT` and silently returns "LS not found". It falls back to the bare name only when `%SystemRoot%`/`windir` is genuinely absent (WSL interop keeps its `/mnt/c/...` paths).

- **Robust Windows PID / port parsing**:
  A new exported `extractWindowsPid()` parses both the `wmic` CSV layout (PID in the last column) and the PowerShell `ConvertTo-Csv` layout (quoted PID in the first column), and accepts the full 32-bit Windows PID range — fixing an over-tight `< 1_000_000` cap (caught by the adversarial review) that could have rejected large process IDs the old `wmic`-only path accepted. `netstatLineMatchesPid()` now matches the trailing PID exactly on `LISTENING` lines, fixing a prior `endsWith` bug where PID `123` also matched `1123`. Process matching is case-insensitive but returns the original line unchanged, preserving the exact-case `csrf_token`.

- **Defensive PowerShell fallback**:
  The PowerShell process-scan fallback is now wrapped in `try/catch` with an `existsSync` pre-probe, so an unexpected spawn failure degrades gracefully instead of throwing; `wmic` is only cached as "available" when its output actually contains a `language_server_windows` line.

- **Discovery diagnostics in the Output channel**:
  Discovery now logs a one-shot `PATH check: hasWbem=… hasWindowsPowerShell=… SystemRoot=…` line plus a distinct message at every "return null" exit, all threaded to **Output → "Antigravity Context Monitor"**, so a future "LS not found" report can be diagnosed to the exact failing step without a rebuild.

### 📝 Docs

- **README / readme_CN**: added a Windows troubleshooting note — read the `PATH check:` line in the Output channel when the status bar is stuck on `LS not found`, and **do not run Antigravity as Administrator** (it does not help detection and can crash the IDE at launch with `The window terminated unexpectedly (reason: 'launch-failed', code: '18')`, an Electron/Chromium sandbox issue unrelated to this extension).

## [1.16.12] - 2026-06-11

> Contributed fix by **@NightMin2002** (PR #61), verified with a three-way independent review (codex adversarial + gemini cross + Claude corner-case) and 7 zero-mock probes against real persisted state — which caught a live specimen of this very bug (an empty ledger stuck at `2026-06-05` for 6 days). Maintainer runtime follow-up included below. Huge thanks to **@NightMin2002**!

### 🐛 Fixed

- **Today's Ledger recovers from stale empty state** (PR #61 by **@NightMin2002**):
  DailyLedger restore now normalizes a previous-day empty ledger to today's date instead of preserving a stale `dateKey` with no data to archive. This prevents new calls from being extracted repeatedly but rejected with `added=0`, which kept the "Today's Ledger" panel hidden after a no-usage previous day.

- **Runtime midnight-crossover self-heal (maintainer follow-up)**:
  The same wedge could still occur without a restart: when an empty ledger survived midnight in a running IDE, archival skipped it (`hasData=false`), its `dateKey` stayed on yesterday, every new call was rejected, and once `lastArchivalDateKey` advanced there was no trigger left to repair it. A new `DailyLedger.normalizeIfStaleEmpty()` single source of truth now normalizes stale/future **empty** ledgers at all three entry points — `restore()`, `performDailyArchival()` and `recordCalls()` — so recording self-heals even the already-persisted wedge form (verified against a live specimen: an empty ledger stuck at `2026-06-05` with `lastArchivalDateKey` already on today). Data-bearing stale ledgers keep the archival-first ordering (still rejected until archived). Also removed the `toLocalDateKey()` double-evaluation race in the restore guard, added one-line startup/polling logs whenever normalization fires, and locked the behavior with 8 new red-first regression tests (19 files / 127 tests green).

- **Normalization never persists an empty snapshot**:
  A normalization-only (still empty) ledger is no longer written back to durable state at startup or before recording — flushing an empty full snapshot could overwrite another window's just-written data via the known multi-window last-writer-wins issue. Normalization is idempotent at every entry point, and the first `added>0` persist writes the corrected `dateKey`. The startup log now also requires `version === 1` so unrecognized legacy states are not misreported as "normalized". (Caught by the second-round codex adversarial review.)

## [1.16.11] - 2026-06-03

### 🛠️ Maintainer Review & Hardening

> Post-merge follow-up after a multi-model review (codex backend + Antigravity frontend + Claude cross-verification) and zero-mock probe testing of PR #60. Huge thanks to **@NightMin2002** for the DailyLedger refactor that solves real archival data-loss pain.

- **Timezone-independent daily-archival tests**: `tests/daily-archival-time.test.ts` hard-coded `+08:00` timestamps and only passed under UTC+8 (2 failures elsewhere). Rebuilt them on the local-time `Date` constructor to match `toLocalDateKey()`; the suite now passes under UTC, America/New_York, Australia/Melbourne and Asia/Shanghai (19 files / 118 tests).

- **Quota-reset settlement is now cutoff-aware**: `settleForQuotaReset()` gained a `cutoffTime` parameter and per-call retention, so a new-cycle call recorded before the proactive settle stays in the active bucket instead of being swept into the old cycle's settled entry.

- **Settled entries preserve thinking & cache-creation tokens**: `LedgerSettledEntry` now carries `totalThinkingTokens` and `totalCacheCreation`, propagated into midnight archival (no longer hard-coded to 0); per-model rounding remainder is allocated so per-model sums reconcile with the total.

- **No daily-ledger data loss when archival is skipped**: GMTracker now commits ledger read-positions only after the ledger accepts the calls, so calls rejected during a date-change window are retried instead of being permanently dropped if `performDailyArchival` is skipped or throws.

- **Defensive clamps + safer legacy migration**: all active-bucket subtractions are clamped with `Math.max(0, …)`; legacy migration now distinguishes `not_found / imported / empty / failed` and only marks itself done on a definitive outcome, so a transient DB-read failure no longer permanently skips recovery.

- **Ledger revert / restart resilience + settlement completeness**: dedup keys now embed the call identity (`conv:index|exec:…`), so calls made after a conversation is reverted are recorded while unchanged calls that return are still de-duplicated; a conversation reverted below its recorded position lowers the tracker read-position and is reported so its stale ledger ids get cleared; submitted call identities and positions now persist through `serialize()/restore()`, so this protection survives an IDE restart (with legacy-position backfill for older snapshots). Quota-reset settlement additionally clears any restored legacy aggregate not backed by per-call records, and calls with missing/invalid `createdAt` are stamped at observed-time so they settle instead of getting stuck in "today".

- **Frontend hardening**: escaped the model display name / id / placeholder / provider in the Models tab to remove an HTML-injection vector; added VS Code light-theme overrides for the Today's Ledger cards (previously white-on-light, invisible); removed dead code (`thresholdSaved` listener, orphaned `.qt-*` and `data-accent="debug"` CSS, an unused variable).

- **Docs sync**: removed the deleted Quota Tracking tab (and its screenshot) from README/readme_CN and dropped `webview-history-tab.ts` from the module list in `docs/technical_implementation.md`.

### ⚠️ Known Issues

- **Multi-window ledger writes are last-writer-wins**: when multiple IDE windows poll concurrently they each serialize the full `dailyLedgerState`, so one window can overwrite another's just-written ledger. Low probability in practice (writes only on new-call detection); a proper cross-window merge/lock is deferred to a follow-up.

### 🐛 Fixed

- **Quota-reset settlement no longer triggered by resetTime drift**:
  Added a stricter reset-time turnover gate: settlement now requires the previous reset time to have passed and the new reset time to jump forward by a meaningful cycle window. Small future drift or first-use resetTime correction no longer moves today's active ledger into the settled bucket. GM archival filtering now prefers exact archived call IDs when hydrated calls are available, and stale future account-model cutoffs are purged on restore/build/serialize so they cannot keep hiding later same-model calls.

- **Live GM panels no longer replay stale persisted snapshots**:
  `getUiSummary()` and the UI full-summary path now wait for live GM hydration instead of returning restored `_lastSummary` as if it were current data. The GM Data model cards also require a live `gm.modelBreakdown` and no longer fall back to stale Activity summary fragments. This prevents Context Intelligence, Context Growth, Conversation Distribution, Error Details, and Model Stats from displaying old data as live state after startup or account/model switches.

- **Hardened GM model identity capture for M132/M133-style drift**:
  `chatModel.model` is now treated as the authoritative model identity. If GM metadata is missing the model or only resolved through a low-trust `responseModel` alias, the enriched trajectory path can fill it from `steps[].metadata.requestedModel`, `metadata.generatorModel`, or the user planner requested model. `responseModel` alias registration now rejects conflicting remaps and unspecified targets, and each GM call records an optional `modelSource` for diagnostics.

- **GM Data containers disappearing after restart or idle restore**:
  Prevented `GMTracker.fetchAll()` from skipping restored idle conversation stubs whose `calls` array is still empty, and rehydrated file-backed `gmDetailedSummary` into `GMTracker` during startup. This fixes cases where `Context Intelligence`, `Conversations`, `Context Growth`, and `Error Details` vanished until the user re-activated the conversation manually.

- **Missed refresh when only GM details changed**:
  Replaced the old coarse `hasGMSummaryChanged()` counters-only check with a lightweight signature over model DNA, context growth, tool/error distributions, tool catalog, recent error entries, and per-conversation latest call / checkpoint / system-context content. Panel refresh and persistence now trigger even when totals stay the same but GM detail fields have changed.

- **Stale Sessions GM snapshot when call count stayed flat**:
  `monitor-store.ts` now compares latest GM call identity, latest model, credits, and timestamp instead of only `calls.length`, so the Sessions tab keeps up with GM detail changes that do not increase the number of calls.

- **Recent Activity warm-up no longer hard-capped at 30 and runtime timeline no longer truncates**:
  Removed the old warm-up tail cap that only injected the last 30 steps per conversation, and stopped trimming the live `recentSteps` runtime buffer. The timeline now keeps the full in-memory recent activity stream for the current session, while persistence still applies a safety cap to avoid uncontrolled state-file growth after restart.

- **Midnight archival no longer skipped by early-return poll branches**:
  Moved the daily archival check to the front half of the polling cycle and refreshed the panel even when there is no current conversation. This fixes cases where crossing midnight with no active chat could leave the previous day unarchived until a later interaction.

- **DailyLedger day-bucket boundary hardening**:
  `DailyLedger.recordCalls()` now rejects calls that fall outside the bucket's local-day window on both sides, blocking not only historical backfill pollution but also future-day calls from being written into the current day's ledger during cross-midnight reload scenarios.

- **Quota Tracking UI removed while retaining backend settlement logic**:
  Removed the dedicated `Quota Tracking` tab, the related Settings toggle, the About navigation card, and the obsolete `webview-history-tab.ts` renderer. `QuotaTracker` remains in place as a backend-only component for quota-reset settlement, cached-account archival, and GM summary repair, but the panel no longer passes its instance through the webview payload.

- **Removed Settings debug/testing controls**:
  Deleted the Settings tab's debug/testing card and its private simulate/restore/clear command chain, along with the temporary dev snapshot state. This leaves the production panel focused on user-facing configuration only.

### ✅ Tests

- **Added regression coverage for quota reset filtering and model capture**:
  Added `tests/reset-time-turnover.test.ts`, `tests/gm-quota-reset-filter.test.ts`, and `tests/gm-model-capture.test.ts` to cover resetTime drift suppression, exact-call quota archival, stale future cutoff cleanup, trajectory model fallback, responseModel alias conflict protection, and authoritative `chatModel.model` preservation.

- **Added regression coverage for GM restore and detail-refresh paths**:
  Added `tests/gm-tracker-restore-fetch.test.ts`, `tests/gm-summary-change.test.ts`, and `tests/monitor-store-gm.test.ts` to cover restored idle stub re-fetching, detailed GM summary diffing, and Sessions GM snapshot refresh behavior.

- **Added time-simulation coverage for rollover and recent-activity behavior**:
  Added `tests/activity-recent-steps.test.ts`, `tests/daily-ledger-date-filter.test.ts`, and `tests/daily-archival-time.test.ts` to cover full warm-up activity injection, local-day ledger boundary filtering, cross-midnight archival rollover, and stale-ledger startup recovery.

### ✨ Added & Refactored

- **Double-ledger multi-path cost breakdown merging**:
  Redesigned the "Pricing" tab rendering logic to pass both the settled ledger (`lastLedgerSettled`) and the daily active ledger (`lastTodayLedgerActive`) directly to `buildPricingTabContent()`. Merges active ledger's per-model token metrics (input, output, cache, and thinking) with settled ledger's proportional metrics under a unified dual-ledger merging routine. This resolves the empty pricing card warning ("Cost analysis will appear...") and retains the day's total telemetry (e.g. merging today's $11.64 active cost with $0.818 settled cost for a $12.458 grand total) even when switching to idle/no-conversation sessions.

- **Called custom pricing model highlighting**:
  Extracted all active responseModel IDs directly from the dual-ledger merged rows to compile a dedicated `calledModelKeys` set, passing it directly to `buildEditablePricingTable()`. Features lookups via `calledModelKeys.has(entry.responseModel)`. This decouples the custom pricing card from the current conversation's volatile memory, ensuring that all models called today remain highlighted across any chat session restarts.

- **Dead code removal for pendingArchives container**:
  Removed the deprecated baselined cycles `pendingArchives` and `_pendingArchives` storage, serialize/restore, and reset lifetime routines across `gm/tracker.ts`, `daily-archival.ts`, and `gm/types.ts`, since the new `DailyLedger` now manages both active and settled telemetry as a single source of truth.

### ⚙️ Refactored & Optimized

- **Automatic legacy data migration for seamless upgrades**:
  Introduced a self-contained `legacy-migration.ts` module to auto-detect pre-2.0 Antigravity settings and SQLite databases (`state.vscdb`) upon extension activation. Extracts historical calendar records and language preferences via a child process invoking `node --experimental-sqlite`. Automatically merges retrieved history into `DailyStore` without overwriting active data.

- **DailyStore.mergeRecords() for incremental data merging**:
  Added a safe merge utility to prevent accidental database overwrites during cross-version data recovery and import tasks.

- **Comprehensive multi-account archival integration tests**:
  Added `tests/multi-account-archival.test.ts` to ensure data isolation, serialization consistency, and robust multi-account baseline rollover.

- **Unified Gemini Quota Pool mapping**:
  Merged `gemini-pro` and `gemini-flash` quota pools into a single unified `gemini` pool in `KNOWN_QUOTA_POOLS` (defined in `src/models.ts`), aligning with the mid-2026 platform-level shared quota policy for the Gemini 3.5 model family.

### ⚙️ Refactored & Optimized

  In `GMTracker._buildSummary()`, `getNewCallsSinceLastRecord()`, `baselineForQuotaReset()`, and `buildModelCards()`, calls are filtered by checking `Date.parse(createdAt) < dayStartMs`. This prevents historical calls from older or archived conversations from being counted in today's active metrics, while still allowing the "Recent Activity" timeline to render the full history.

- **Skip redundant RPC requests for idle sessions**:
  Optimized the `GMTracker.fetchAll()` loop by skipping RPC trajectory requests when a conversation is idle, not currently active, and its step count matches the cached state. This resolves the polling lag where concurrently checking dozen of dormant sessions could block initial loading for up to one minute.

- **Quota reset baseline with cutoff time tracking**:
  Integrated quota reset tracking across both the background polling thread (`pollContextUsage`) and active account stat updates (`processAccountStats`). The tracking now passes the exact quota `resetTime` as a baseline cutoff parameter to `gmTracker.baselineForQuotaReset()`, cleanly separating the old cycle's calls from today's new calls. The legacy day-key check was removed to ensure that pending quota resets from prior days (e.g. after booting up from suspension) are fully settled without UI persistence issues or data confusion.

- **Independent DailyLedger for GM call accounting**:
  The previous archival system relied on the Language Server's conversation cache, which is volatile — restarting the IDE or the LS dropping old conversations led to zero-data calendar entries. The new `DailyLedger` module records GM calls incrementally after every poll via `GMTracker.getNewCallsSinceLastRecord()`, with position-based tracking and `dedupKey` (cascadeId:arrayIndex) deduplication. Data is bucketed by date + account email and persisted to `globalState`, surviving IDE restarts.

- **Quota-reset settlement decoupled from LS lifecycle**:
  When a model's quota resets, `DailyLedger.settleForQuotaReset()` freezes the matching pool's accumulated stats into a separate "settled" bucket. This ensures pre-reset usage is preserved even if the LS subsequently drops the conversation data. At midnight, `rollover()` merges all active + settled data into the final daily snapshot for `DailyStore`.

- **daily-archival.ts dual-path data sourcing**:
  `performDailyArchival()` now prioritizes `DailyLedger.rollover()` as the GM data source. Falls back to the legacy `getArchivalSummary()` + `pendingArchives` path when the ledger is empty (e.g., fresh install transition period).

- **Dynamic Checkpointer limit capture with offset indicator**:
  The extension dynamically queries the language server via LSP RPC (`GetAvailableModels`) upon connection or reconnection to retrieve genuine model context limits and overrides internal limits. Active parsing resolves and maps both canonical Placeholder IDs and model IDs simultaneously, robustly handling string-formatted values via `parseInt` extraction. Static fallback limits in the codebase are offset by -1,000 (1K) tokens (e.g., Gemini 3.5 Flash fallback is `127,000` instead of `128,000`), serving as a simple status indicator: if you see clean integers (e.g., `128,000`), dynamic capture is active; if you see offset limits (e.g., `127,000`), it has fallen back to static values.

- **Removed redundant limits & warning threshold settings and upgraded to percentage-based adaptive warnings**:
  Deprecated and removed the static `contextLimits` settings, the Settings WebView's `Model Context Limits` card, the `compressionWarningThreshold` configuration, and all associated IPC synchronization handlers. Status bar and hover warnings are now directly determined by the model context usage percentage (50% yellow warning, 80% red critical warning). This guarantees optimal warning behaviors automatically scaled for all current and future model architectures.

- **Rebuilt the Models Tab's Model Info grid with dynamic capture & exact parameters**:
  Removed all hardcoded parameters from the codebase, initializing `activeModelSpecs` as an empty object `{}`. All specifications are dynamically captured via LSP RPC (`GetAvailableModels`) and injected at runtime. Display range is strictly mapped to active UI models (`configs`), filtering out backend command models. Precise numerical displays format lossless exact integers with thousands separators (e.g., `1,048,576 max tokens`) instead of fuzzy estimations (e.g. `1.0M`).

- **Removed redundant checkpointer limit from Model Quota cards**:
  Removed the redundant checkpointer limit display from the individual quota cards to keep the UI clean, lightweight, and focused on a single source of truth.

### 🐛 Fixed

- **Active conversation poll skip delay in Recent Activity**:
  Exempted the current active conversation (`!isCurrentActive`) from the `fetchAll` idle skip condition. While the batch skip routine successfully blocks concurrent RPC congestion for dozens of background idle threads during startup, it was overly aggressive and caught the active thread as well. The active conversation now correctly fetches Generator Metadata on every poll, ensuring that async-delayed GM calls from the backend render in the timeline instantly instead of lagging until the next manual step.

- **Language selection persistence**:
  Originally planned to resolve the display language resetting to Bilingual across IDE sessions. However, developer @Yeoman-Hamilton addressed this in `v1.16.10` with a cohesive `setLanguage` double-write signature and a comprehensive suite of 9 real-file IO persistence tests. Recognizing their implementation is structurally cleaner and better tested, we have adopted their version into this branch and deprecated our draft adaptation.

- **Placeholder-data dedup collision causing undercounting**:
  For RUNNING conversations, the lightweight GM metadata API returns calls with zero tokens and empty stepIndices. The original content-based callId generated identical keys for all calls in the same conversation, causing the ledger to reject valid new calls as duplicates. Fix: tracker now provides an externally-guaranteed unique `dedupKey` (cascadeId:arrayIndex) for each call.

- **Conversation revert breaking ledger accumulation**:
  When a user reverts to an earlier step, the calls array shrinks but `_ledgerPositions` retained the old (higher) value, preventing any subsequent calls from being captured. Additionally, new calls at reused array indices had colliding dedupKeys with previously recorded calls. Fix: (1) clamp position down when calls array shrinks, (2) clear stale dedup IDs for the reverted conversation via `clearRecordedIdsForConversation()`.

- **Restore missing Checkpoint cards and resolve virtual step duplication**:
  Newer IDE versions deprecated the USER message injection inside `messagePrompts`, rendering the previous regex parser blank. When shadow steps lacked native `stepIdx` values, the key fell back to a shared key (`-1`), causing extractions to override each other. Fix: implemented `extractCheckpointsFromTrajectorySteps(steps)` to parse checkpoints directly from `trajectory.steps` returned by the LSP RPC. Resolved key duplication by allocating high-range virtual step indices (`100000 + i * 100 + checkpointNumber`), and filtered out the raw virtual step IDs (`>= 100000`) in WebView chips.

- **Fix Checkpointer synchronization lock, type parsing, and UI display**:
  The initial implementation set `hasSyncedCheckpointer = true` before the asynchronous LSP RPC request completed. If the RPC failed or timed out during the early discovery phase, subsequent polling cycles lacked a retry mechanism, silencing the feature. Physical model IDs from the official RPC response (e.g., `gemini-3-flash-agent`) were mismatching canonical Placeholder IDs, and the `max_token_limit` value was returned as a String, which was silently filtered out by strict `typeof` constraints. Fix: introduced `isSyncingCheckpointer` status lock to prevent concurrent reentrance, updated the handler to only mark `hasSyncedCheckpointer = true` upon a successful RPC response (enabling retries on failure), enhanced parsing to resolve physical IDs, introduced `parseInt` to support string-formatted metrics under strict type constraints, and exposed the resolved Checkpointer limit directly in the Monitor Panel's model cards.

- **Blank model quota on status bar and hover tooltip when idle**:
  Status bar rendering (`showNoConversation()` and `showIdle()`) filtered out model quota indicators (`quotaSuffix`) and reset countdowns (`resetSuffix`) when there was no active trajectory. In addition, the no-conversation tooltip skipped the `buildQuotaLines()` call table. Fix: updated both methods to accept an optional `modelId` (passing `lastKnownModel`), enabling proper quota rendering under idle/no-conversation states, and restored the full quota table in the no-conversation tooltip.

- **Model quota reset baseline matching mismatch**:
  On quota reset, display labels (e.g. `["Gemini 3.1 Pro (High)"]`) were passed to `gmTracker.baselineForQuotaReset()`. If the reverse lookup `resolveModelId` failed, it fell back to matching the display label with the raw model ID (e.g., `"MODEL_PLACEHOLDER_M16"`), resulting in 0 matched calls. Fix: introduced `modelIds` in `AccountSnapshot` and `ResetPool`, and updated all `isPoolArchived()`, `baselineForQuotaReset()`, and `archiveExpiredSessions()` handlers to match using stable, canonical Model IDs, while retaining display label fuzzy matching as a fallback for 100% matching coverage.

  Midnight archival wrote only `gmTracker.getArchivalSummary()` (active cache) to the `DailyStore` calendar snapshot. However, intra-day baselined GM calls in `_pendingArchives` were completely ignored and cleared on `gmTracker.reset()`, causing all calls consumed prior to a quota reset to vanish from the calendar. If the IDE was reloaded or restarted, `_cache.calls` was cleared during serialization, producing zero-data calendar summaries. Fix: updated `performDailyArchival` to explicitly fetch and merge all entries from `gmTracker.getPendingArchives()` (including call counts, tokens, credits, and cost breakdown proportions) into the daily summary before saving to `DailyStore`, ensuring complete daily telemetry even after IDE restarts.

- **Stale quota-reset jump misjudgment in QuotaTracker**:
  Removed the `Math.abs` absolute value check in `QuotaTracker.isCycleEnded` when evaluating resetTime drifts. Originally, any large drift (including timezone offsets or backward adjustments when switching conversations and initializing the language server) was mistakenly treated as a quota reset. Restricting the detection to positive forward jumps (`curMs - cycleMs > 30min`) prevents the "Today's Ledger" active counts from being prematurely settled into the "Settled" list, while still fully capturing genuine server-side resets even across IDE offline periods.

- **Startup archival fallback with maximum call telemetry**:
  Implemented a robust fallback during startup archival in `performDailyArchival`. If the active cache was cleared due to an IDE reload, it compares the call counts between `liveSummary` and `lastGMSummary` and selects the maximum value, preventing stats from zeroing out after IDE restarts.

### 🎨 UI

- **"Today's Ledger" and "Settled" panels in GM Data tab**:
  Two new UI containers in the GM Data tab display real-time ledger data: a teal/cyan "Today's Ledger" panel showing active call accumulation per model, and an indigo/purple "Settled" panel showing data frozen by quota resets. Both panels clear at midnight after rollover.

### 📊 Stats

- **Files changed**: 19 (`package.json`, `src/models.ts`, `src/extension.ts`, `src/statusbar.ts`, `src/webview-panel.ts`, `src/webview-settings-tab.ts`, `src/webview-script.ts`, `src/webview-profile-tab.ts`, `src/webview-icons.ts`, `src/activity-panel.ts`, `src/quota-tracker.ts`, `src/daily-archival.ts`, `src/gm/parser.ts`, `src/gm/tracker.ts`, `src/daily-ledger.ts` *(new)*, `src/legacy-migration.ts` *(new)*, `src/daily-store.ts`, `src/gm/types.ts`, `tests/multi-account-archival.test.ts` *(new)*)
- **TypeScript compile**: Zero errors
- **Tests**: 8 files / 80 tests passing (`npm test` / `npx vitest run`)
---

## [1.16.10] - 2026-05-30

### 🐛 Fixed

- **Language selection now persists across sessions** (thanks @Yeoman-Hamilton, #59): The webview language toggle (中文 / English / Bilingual) only wrote VS Code `globalState`, but the extension reads its custom `DurableState` JSON file as the source of truth on startup — so a webview language change was silently reset to "Bilingual" on every restart (the command-palette path was unaffected). `setLanguage()` now also writes the durable state bucket when invoked from the webview, so the choice survives restarts.

### ✨ Improved

- **Hardened webview language input validation**: Added an `isLanguage()` type guard; the webview `switchLanguage` handler now rejects invalid values instead of an unchecked `as Language` cast.
- **Fixed latent DurableState cross-instance aliasing**: `DurableState._load()` now returns fresh nested objects instead of shallow-spreading the shared `DEFAULT_STATE` singleton, preventing state bleed between instances (no impact in single-instance production, but required for reliable persistence tests).
- **Added persistence regression tests**: New `tests/i18n-persistence.test.ts` (9 cases: round-trip, fallback double-write, webview path, corner cases, multi-instance isolation) using zero-mock real-file IO. Also fixed `.gitignore` erroneously ignoring the entire `tests/` directory, so test sources are now version-controlled.

## [1.16.9] - 2026-05-20

### ✨ Improved

- **Gemini 3.5 Flash model adaptation**: Added M20 (Gemini 3.5 Flash Medium) to `DEFAULT_CONTEXT_LIMITS` (128K), `KNOWN_QUOTA_POOLS` (`gemini-flash`), and `package.json` defaults. Updated M132 comments to reflect its new identity as "Gemini 3.5 Flash (High)".

- **Gemini 3.5 Flash pricing**: Added `gemini-3.5-flash` and `gemini-3-flash-a` pricing entries ($1.50/$9.00 per 1M input/output, AI Studio standard tier). `PRICING_LAST_UPDATED` updated to 2026-05-20.

- **About tab platform scope notice**: Added Antigravity product line chips (IDE / Desktop / SDK / CLI) to the About tab hero section. IDE is highlighted as the active target; Desktop is marked as a separate companion project; SDK and CLI are not supported. All chips include ARIA accessibility attributes and flex-wrap for narrow viewports.

- **Error dedup normalization enhancement**: Expanded `normalizeErrorMessage()` with ~15 new rules to merge semantically identical errors that only differ in file paths, TCP endpoints, model names, token limits, or URL subdomains. Real-world 61-kind error catalog reduced to ~29 kinds.

### 🐛 Fixed

- **M133 display name fallback**: M133 (checkpoint ghost, `gemini-3-flash-b`) was not in `clientModelConfigs`, so its display name relied on M132's API label. After M132 was renamed to "Gemini 3.5 Flash (High)", M133 fell back to raw placeholder ID. Fix: M133 retains "Gemini 3 Flash" in `STATIC_MODEL_NAME_FALLBACKS` (its correct legacy identity), while M132 is "Gemini 3.5 Flash" and new M20 is "Gemini 3.5 Flash (Medium)" — all three have unique names to prevent reverse-lookup ambiguity.

- **Model DNA key resolution priority**: `getModelDNAKey()` now resolves `responseModel` alias first (e.g. `gemini-3-flash-b` → `MODEL_PLACEHOLDER_M133`) before falling back to display name resolution. This prevents stale persisted entries (keyed by old display name "Gemini 3 Flash") from creating ghost "cached" cards in the Models tab that could not be merged with the current M133 entry.

- **Legacy model name reverse lookup**: `resolveModelId()` now includes reverse lookup for `LEGACY_MODEL_NAMES` values, allowing old display names persisted in model DNA and daily store to resolve back to their canonical model IDs.

### 🛡️ Hardened

- **ReDoS protection in error normalization**: Added input length guard (2000 char cap) to `normalizeErrorMessage()` to prevent catastrophic regex backtracking on pathological input. 100K-char stress test: 16.6s → 9ms.

### 📊 Stats

- **Files changed**: 6 (`src/models.ts`, `src/pricing-store.ts`, `src/model-dna-store.ts`, `src/webview-about-tab.ts`, `src/gm/summary.ts`, `package.json`)
- **TypeScript compile**: Zero errors
- **Contributors**: Thanks to [@NightMin2002](https://github.com/NightMin2002) for the initial PR with Gemini 3.5 Flash adaptation, pricing updates, and error dedup enhancements.

---

## [1.16.8] - 2026-05-19

### ✨ Improved

- **Context limit corrections from API diagnostic data**: Updated `DEFAULT_CONTEXT_LIMITS` in `models.ts` and `contextLimits` defaults in `package.json` based on real Checkpointer `max_token_limit` / `token_threshold` values extracted from `GetAvailableModels` RPC. Gemini 3.1 Pro: 120K -> 128K. Gemini 3 Flash (M133/M132/M84/M47): 160K -> 128K (matches observed compression trigger at ~128K). GPT-OSS 120B: 128K -> 80K (cp_limit=80000). Claude limits unchanged at 160K.

- **Gemini 3 Flash M132/M133 model transition**: Gemini 3 Flash physical model IDs now include M133 (`gemini-3-flash-b`) and M132 (`gemini-3-flash-agent`). Added both to `DEFAULT_CONTEXT_LIMITS` (128K), `KNOWN_QUOTA_POOLS` (`gemini-flash`), and `package.json` defaults. Added static display fallbacks for current and legacy model IDs so startup/archive views do not expose raw internal IDs.

- **Settings model limits "Restore Defaults" button**: Added a "Restore Defaults" button next to "Save All" in the Settings model limits section. Clicking it resets all model limit inputs to their `getContextLimit()` defaults and clears the explicit `contextLimits` override, so future built-in default changes are not masked by stale saved values. "Save All" now persists only values that differ from defaults. Input elements now carry `data-default` attributes for client-side default tracking.

### 🔧 Hardening

- **Quota pool grouping**: Account snapshots and low-quota notifications now use the same stable `getQuotaPoolKey()` grouping as `QuotaTracker`, preventing unrelated known pools with identical `resetTime` strings from being merged.

- **Context limits migration v2**: Startup migration clears stale explicit defaults saved by older versions (`120K` Gemini Pro, `160K` Flash, `128K` GPT-OSS) so corrected v1.16.8 defaults can take effect while preserving unrelated custom limits.

### 📚 Documentation

- Updated `README.md`, `readme_CN.md`, `docs/technical_implementation.md`, and `docs/project_structure.md` to describe the v1.16.8 platform thresholds, restore-defaults behavior, and current test coverage.

### 📊 Stats

- **Files changed**: 13 (`src/models.ts`, `src/extension.ts`, `src/webview-script.ts`, `src/webview-settings-tab.ts`, `src/webview-about-tab.ts`, `tests/extension-selection.test.ts`, `tests/webview-script.test.ts`, `package.json`, `README.md`, `readme_CN.md`, `docs/technical_implementation.md`, `docs/project_structure.md`, `CHANGELOG.md`)
- **TypeScript compile**: Zero errors
- **Tests**: 5 files / 63 tests passing (`npm test`)

---

## [1.16.7] - 2026-05-14

### ✨ Added

- **AI Credits status bar integration**: Status bar now shows real-time AI Credits balance (e.g. `⚡14,701`) as a new segment. Credits are fetched via `LanguageServerService/GetUserStatus` and displayed in full numeric format (no abbreviation). The segment is automatically hidden when credits are zero. Controlled by new `statusBar.showAiCredits` toggle in Settings (default: enabled).

- **Status bar `||` separator format**: All status bar segments are now wrapped with `||` on both sides, e.g. `|| ⚠ 121.2k/160k || 🟡40% || ⏳4h6m || ⚡14,701 ||`. The icon is inside the first `||` pair for visual consistency.

- **Profile tab billing day setting**: Moved the monthly billing day configuration from Settings to the Profile tab as an inline input with spinner buttons, save button, and descriptive explanation text. Users can set their subscription renewal date (1-31) directly in the Profile page. Setting to 0 disables the countdown. The "Expiry date not set" badge links to the input below via smooth scroll.

- **Credits expiry countdown**: Profile tab shows a dynamic badge next to credits: "Expires today", "Xd until expiry / X天后到期", or "Expiry date not set". Status bar tooltip also displays the countdown. External "Activity Dashboard" link opens `antigravity.google/g1-activity`.

- **Zero-credits UI state**: When credits are zero, status bar and tooltip hide the credits segment (no wasted space). Profile tab still shows "AI Credits: 0" with the expiry badge if billing day is configured, so users can track their cycle even without active credits.

### ✨ Improved

- **Num-spinner body delegation**: Migrated all `.num-spinner-btn` click handlers from direct `addEventListener` binding to `document.body` click delegation. This ensures spinner buttons work reliably across all tabs (including Profile) regardless of DOM rebuilds during polling refreshes.

- **Profile billing day save via delegation**: The billing day save button uses body-level click delegation (same pattern as other panel buttons), ensuring it survives innerHTML replacements from polling updates.

- **Per-account billing day**: Each account now has its own billing day setting, stored as an `email → day` map. The account panel shows expiry countdown per-account (only if that account's billing day is configured).

- **Durable billing day storage**: Billing days are now stored in `durableFileGlobalState` (JSON file) instead of VS Code settings. Data survives extension uninstall/reinstall, consistent with how account snapshots are persisted.

- **Instant billing day refresh on account switch**: When the active account changes, the status bar billing day countdown updates immediately without waiting for the next polling cycle.

- **Raw display for Context Intelligence**: Removed the rudimentary Markdown rendering for all Context Intelligence items (MCP servers, checkpoints, system preambles, etc.) in favor of high-fidelity raw text blocks. Added a distinct dashed divider and "ORIGINAL USER PROMPT" label specifically to the "User Rules" section.

### 🔧 Hardening (post-PR multi-model review)

- **DST-safe billing-day countdown**: Extracted a shared helper `src/billing-day.ts` that computes the calendar-day delta using `Date.UTC(y,m,d)` instead of `Math.ceil(ms/86400000)`. Replaces three duplicated implementations in `statusbar.ts`, `webview-profile-tab.ts`, and `activity-panel.ts`. The previous logic added 1 extra day when the interval crossed a daylight-saving boundary (e.g. `TZ=Australia/Melbourne, 2026-03-31 → billingDay=30` returned 31 instead of 30).
- **Instant status bar refresh on save**: `setAccountBillingDay()` now calls `applyDisplayPrefs() + statusBar.update(currentUsage)` when the saved email is the current account, so users no longer have to wait for the next polling cycle.
- **Input validation hardening**: `setAccountBillingDay()` now rejects non-integer days, untrimmed emails, and unknown accounts; `restoreBillingDays()` validates every entry from durable state and drops malformed records to prevent webview HTML injection via corrupted JSON.
- **A11y `prefers-reduced-motion`**: The `refreshPulse` animation on `gai-refresh-today` now respects `prefers-reduced-motion: reduce`, matching the other animations in this codebase (`starTwinkle`, `heartbeat`, `pauseBlink`).
- **Light theme overrides**: Added `body.vscode-light` overrides for `.billing-day-inline` and `.gai-refresh-badge*` so the new UI remains visible on light themes (the original `rgba(255,255,255,0.02)` background blended into white).
- **a-tag scroll-jacking fix**: `data-scroll-to` delegation now calls `e.preventDefault()` to stop the browser from running the `<a>` default action before smooth-scroll.
- **Save feedback for invalid email**: Profile billing-day save now shows a `!` feedback when the input lacks a `data-email`, instead of silently bailing out.
- **Durable persistence visibility**: `durableFileGlobalState.update()` now logs caught write errors instead of silently swallowing them; the in-memory mirror behavior is preserved.

### 📊 Stats

- **Files changed**: 11 (`src/billing-day.ts` *(new)*, `src/statusbar.ts`, `src/extension.ts`, `src/activity-panel.ts`, `src/webview-panel.ts`, `src/webview-profile-tab.ts`, `src/webview-settings-tab.ts`, `src/webview-script.ts`, `src/webview-styles.ts`, `src/durable-state.ts`, `package.json`)
- **TypeScript compile**: Zero errors
- **Tests**: 6 files / 57 tests passing (1 new `tests/billing-day.test.ts` covering 31-on-short-month, leap year, year boundary, today-is-billing-day, and DST transitions)
- **Review pipeline**: codex (backend) + gemini (frontend) + claude (orchestration) + codex adversarial-review (fix)

---

## [1.16.6] - 2026-05-12

### ✨ Improved

- **Gemini M16/M84 model ecosystem adaptation**: Adapted to Gemini platform-level model remapping where M16 replaced M37 as Gemini 3.1 Pro (High) and M84 replaced M47 as Gemini 3 Flash. Added static context limits (M16: 120K, M84: 160K) and quota pool mappings to `models.ts`. Added `gemini-pro-default` pricing entry to `pricing-store.ts` to fix cost calculation for M16's responseModel.

- **responseModel reverse alias resolution**: Added `responseModelAliases` registry and `registerResponseModelAlias()` in `models.ts`. When GM data reveals that `gemini-pro-default` maps to `MODEL_PLACEHOLDER_M16`, the alias is automatically registered so `normalizeModelDisplayName('gemini-pro-default')` correctly resolves to "Gemini 3.1 Pro (High)" instead of displaying the raw engine name. `resolveModelId()` now checks this alias map as an additional lookup layer. `gm/parser.ts` calls `registerResponseModelAlias()` during GM entry parsing to auto-learn mappings.

- **Diagnostic short ID suffix on model display names**: `normalizeModelDisplayName()` now appends the model's internal short ID as a suffix, e.g. "Gemini 3.1 Pro (High) (M16)", "Claude Opus 4.6 (Thinking) (M26)". This makes platform-level model ID changes (such as M37->M16 remapping) immediately visible in the Cost tab, GM Data, Model cards, and Monitor dashboard, serving as an early-warning canary for model ecosystem shifts. `resolveModelId()` automatically strips the suffix for backward compatibility with persisted data. **Disabled by default** — controlled via the new `showModelInternalId` setting (see below).

- **Show Model Internal ID setting**: Added `antigravityContextMonitor.showModelInternalId` setting (default: `false`) with a toggle in the Settings tab under "Advanced Display". When enabled, all model display names append their internal short ID (e.g. `(M16)`, `(M26)`) and the status bar tooltip shows the shadow/checkpoint model identifier. Changes take effect immediately without reload.

- **Cost aggregation merges same-model rows**: `calculateCosts()` in `pricing-store.ts` and `buildMonthlyCostSummary()` in `pricing-panel.ts` now merge cost rows by base model name (via new `getModelBaseName()`). Models sharing the same display name but different internal IDs (e.g. M37 and M16 both being "Gemini 3.1 Pro (High)") are combined into a single cost row with summed totals, instead of appearing as separate entries.

- **Legacy model name fallback**: Added `LEGACY_MODEL_NAMES` static map in `models.ts` for retired model IDs (M37 -> "Gemini 3.1 Pro (High)", M47 -> "Gemini 3 Flash"). Historical calendar and cost data that references these retired IDs now displays proper model names instead of raw placeholder strings.

- **Account panel shows credits per account**: `AccountSnapshot` now stores `credits` (from `availableCredits`). Each account card in the popover displays credit chips (e.g. "GOOGLE ONE AI **18,350**") below the email line, making it easy to compare balances across multi-account setups.

- **Account card layout overhaul**: Identity section now shows 4 distinct rows: name + status, email, plan badge, and credits. Quota pool rows moved progress bar to far-right for consistent alignment. Removed popover-specific `flex-wrap: wrap` override that forced pools onto a separate line, eliminating the empty space at top-right.

### 📊 Stats

- **Files changed**: 10 (`src/models.ts`, `src/tracker.ts`, `src/extension.ts`, `src/pricing-store.ts`, `src/pricing-panel.ts`, `src/webview-settings-tab.ts`, `src/webview-script.ts`, `src/statusbar.ts`, `src/activity-panel.ts`, `src/webview-styles.ts`, `src/webview-panel.ts`, `package.json`)
- **TypeScript compile**: Zero errors

---

## [1.16.5] - 2026-05-07

### 🐛 Fixed

- **Workspace switch no longer leaves the monitor blank**: When Antigravity keeps reporting a stale workspace URI after a project switch, the monitor now keeps current-workspace RUNNING conversations first, then falls back to a RUNNING conversation from the shared language server. This covers the real “new workspace is active but filtered out” failure without changing the normal priority order. The selected cross-workspace trajectory is also included in the recent usage scope so the WebView and persisted monitor snapshot stay consistent.

### 🧪 Tests

- Added unit coverage for RUNNING trajectory selection: current-workspace RUNNING still wins, cross-workspace RUNNING fallback is explicit, the old no-workspace RUNNING path still works, and cross-workspace active usage is included in the recent usage list.

### 📝 Docs

- Updated README, Chinese README, technical implementation notes, and project structure notes for the v1.16.5 behavior. `CHANGELOG-v2.md` remains as an old-link compatibility pointer; new release notes still belong in `CHANGELOG.md` only. Thanks to @NightMin2002 for the original [PR 52](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/52).

### ✅ Validation

- `npm test`: 56 tests passed across 5 test files.
- `npm run compile`: passed.
- `npm run package`: produced `antigravity-context-monitor-1.16.5.vsix`.
- Antigravity CLI isolated install probe listed `agi-is-going-to-arrive.antigravity-context-monitor@1.16.5`.

---

## [1.16.4] - 2026-05-06

### ✨ Improved

- **Cost tab visual hierarchy and safer pricing editor**: Refined the Cost tab with clearer sections, blue tab styling, structured notes, and row-based pricing editing. The pricing editor now shows called models plus built-in default pricing models, but only persists rows that are already custom or actually changed by the user.

- **Models tab row layout**: Reworked model info cards into full-width rows with compact stats on the left and expandable technical details on the right.

- **GM Data tool catalog UX**: Tool catalog is now collapsible, uses smarter chip tooltips, and includes a clear action that removes stale catalog entries without resetting tool ranking counts.

### 🐛 Fixed

- **CHECKPOINT shadow model display**: CHECKPOINT steps no longer overwrite the user-visible model in the status bar. The internal checkpoint model is still shown as diagnostic context when available.

- **Tool catalog clear persistence**: Clearing the tool catalog now updates both normal tracker state and file-backed GM summary state, preventing old catalog entries from returning after reload.

- **Empty `responseModel` pricing edge case**: Placeholder GM data with an empty `responseModel` no longer hides all built-in pricing rows or renders editable rows with an empty model key.

### 📝 Docs

- Updated `README.md`, `readme_CN.md`, `CHANGELOG.md`, `docs/project_structure.md`, and `docs/technical_implementation.md` for the v1.16.4 code and validation state. `CHANGELOG.md` is now the canonical changelog; `CHANGELOG-v2.md` is kept only as an old-link compatibility pointer. Thanks to @NightMin2002 for the original [PR 51](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/51).

### ✅ Validation

- `npm test`: 49 tests passed.
- `npm run compile`: passed.
- `npm run package`: produced `antigravity-context-monitor-1.16.4.vsix`.
- Antigravity CLI isolated install probe listed `agi-is-going-to-arrive.antigravity-context-monitor@1.16.4`.

---

## [1.16.3] - 2026-04-30

### 🐛 Fixed

- **🔥 Model quota showing 100% when actually exhausted (proto3 regression)**: The v1.16.1 fix (`?? 0` → `?? 1`) corrected untouched-quota display but introduced a regression: when quota is truly exhausted, proto3 JSON serialization omits `remainingFraction` (default `0.0` is elided), and `?? 1` incorrectly treated this as "full". Fix: replaced blind `?? 1` with `resolveRemainingFraction()` that uses `resetTime` as discriminator — epoch `1970-01-01T00:00:00Z` (or empty) means untouched → 1.0; real future date means exhausted (proto3 default omission) → 0.0; explicit value used as-is.

### 📝 Docs

- Updated version to 1.16.3 across `package.json`, `README.md`, `readme_CN.md`, and `CHANGELOG.md`.

---

## [1.16.2] - 2026-04-29

### 🧹 Refactor

- **Simplify Settings storage stats — remove 7 redundant cards (#49)**: Reduced Settings tab's "Persistent Storage" section from 9 stat cards to 2 (File Size + Calendar Days). Removed 7 cards that duplicated stats already shown in GM Data, Cost, and Calendar tabs: GM Calls, Input Tokens, Output Tokens, Credits Used, Est. Total Cost, Archival Days (identical to Calendar Days), Calendar Cycles (equivalent to days). Cleaned up dead code: `formatTokenCount()`, `computeAllTimeCost()`, and 7 `StorageDiagnostics` interface fields.

### 📝 Docs

- Updated version to 1.16.2 across `package.json`, `README.md`, `readme_CN.md`, and `CHANGELOG.md`.

---

## [1.16.1] - 2026-04-28

### 🐛 Fixed

- **🔥 Model quota always showing 0% for full-quota users**: Fixed a critical bug where all model quotas displayed 0% even when the user had full credits (e.g., Pro plan with prompt=500, flow=100). Root cause: the Language Server omits the `remainingFraction` field from `quotaInfo` when quota is untouched (full), but the code incorrectly defaulted missing values to `0` (exhausted) instead of `1` (full). This caused false "Low quota" warnings and red indicators for every model. Fixed the default from `?? 0` to `?? 1` across 4 locations (`tracker.ts`, `quota-tracker.ts`, `extension.ts`), and corrected the `hasUsage` detection logic that also treated missing `remainingFraction` as "consumed".

### 📝 Docs

- Updated version to 1.16.1 across `package.json`, `README.md`, `readme_CN.md`, and `CHANGELOG.md`.

---

## [1.16.0] - 2026-04-26

### 🚀 Major

- **Full-stack evolutionary improvements**: Merged 71 commits from contributor @NightMin2002 covering GM-only Timeline rewrite, full UI modernization, precise cost analysis, context intelligence, multi-account architecture, lossy persistence (~245MB → ~1MB state files), daily archival refactor, and code modularization (activity/ and gm/ modules).

### 🐛 Fixed

- **creditCallCount double-counting**: Fixed duplicate `creditCallCount` increment in `gm/summary.ts` that inflated credit-bearing call counts by 2x.

- **recentErrors cap inconsistency**: Aligned hardcoded `30` in `gm/tracker.ts` to match `MAX_RECENT_ERRORS = 20` constant in `gm/summary.ts`.

- **Undefined CSS variable**: Added missing `--color-warn-border` CSS custom property to `:root` in `webview-styles.ts`, fixing invisible border on `.cost-chip-total` in dark theme.

- **Dead import cleanup**: Removed unused `toLocalDateKey` import from `extension.ts`.

- **Redundant function call**: Removed duplicate `checkCachedAccountResets()` call inside try block (already called in finally block) in `extension.ts`.

### 📝 Docs

- Updated version to 1.16.0 across `package.json`, `readme.md`, `readme_CN.md`, and `changelog.md`.

---

## [1.15.1] - 2026-04-14

### 🐛 Fixed

- **Status Bar Plan Tier Cache**: Fixed a stale hover-label bug where the status bar could keep showing an old secondary plan tier such as `Google AI Ultra` after Antigravity stopped returning the latest `userTierName`. `StatusBarManager.setPlanName()` now always overwrites the cached tier value, and an empty latest tier explicitly clears the old suffix.

### 🧪 Tests

- **Status Bar Hover Regression Test**: Added a regression test covering the transition from `Pro · Google AI Ultra` to `Pro` when the newest tier field becomes empty.

- **Timezone-Safe Reset-Time Tests**: Updated `reset-time.test.ts` to derive expected absolute local time from the current runtime timezone instead of hardcoding a single timezone-specific clock value. This makes `npm test` pass consistently across environments.

### 📝 Docs

- Refreshed README, README_CN, and technical docs for the `v1.15.1` release. Thanks to contributor @NightMin2002 for surfacing the stale plan-tier behavior and helping narrow the safe merge scope.

---

## [1.15.0] - 2026-04-10

### 🐛 Fixed

- **🔥 Stale LS Connection After Antigravity Update — workspace_id Architecture Change**: Fixed a critical bug where the context monitor stopped tracking real-time data after Antigravity updated to v1.22.2+. Root cause: Antigravity 1.22.2 changed its Language Server (LS) architecture from per-workspace processes (with `--workspace_id` argument) to a single shared LS process (without `--workspace_id`). When the IDE updated, the old LS process (with workspace_id) remained alive alongside the new shared LS (without workspace_id). The plugin's `selectMatchingProcessLine()` prioritized exact workspace_id matches, so it **always connected to the old stale LS** — which responded to RPC calls but returned frozen data (wrong step counts, no RUNNING status, missing new conversations). Fix: reversed the selection priority in `selectMatchingProcessLine()` — processes WITHOUT `--workspace_id` (new shared LS architecture) are now preferred over those WITH workspace_id (legacy per-workspace LS). Falls back to workspace_id matching only when no new-style LS exists, maintaining backward compatibility.

- **Periodic LS PID Re-validation**: Added a periodic PID re-validation mechanism to the polling loop. Every ~30 seconds, the plugin re-runs `discoverLanguageServer()` and compares the current LS PID with the cached PID. If they differ (e.g., Antigravity spawned a new LS after a silent update), the plugin automatically reconnects without requiring a window reload.

- **Staleness Heuristic for Zombie LS Detection**: Added a secondary defense layer: if the plugin is tracking a conversation but the LS reports all conversations as IDLE for 4+ consecutive polls, the plugin assumes the LS is stale and forces a re-discovery attempt. This catches edge cases where the PID doesn't change but the LS data becomes outdated.

- **New Conversation First-Poll Delay**: Fixed a UX issue where starting a new conversation required two poll cycles before data appeared. Root cause: the new-trajectory detection priority (`Priority 3`) was gated by `!trackedCascadeId` — it only switched to new conversations when NO cascade was being tracked. Since the plugin always has a sticky tracked cascade, new conversations were silently ignored on their first appearance. Fix: removed the `!trackedCascadeId` guard so new trajectories immediately take priority over sticky tracking.

### ✨ Improved

- **Staleness Idle Guard**: Added `stalenessConfirmedIdle` flag to prevent the staleness heuristic from repeatedly calling `discoverLanguageServer()` on genuinely idle workspaces. After confirming the LS PID is unchanged (false alarm), the flag suppresses further staleness checks until activity resumes. Reduces idle-state discovery calls from ~15/min to ~2/min (PID revalidation only).

- **Cascade Switch State Reset**: Reset `consecutiveIdlePolls` and `stalenessConfirmedIdle` when the tracked cascade changes. Prevents idle poll counts from one conversation carrying over to another, which could cause premature staleness detection for the newly tracked cascade.

### 📊 Stats

- **Files changed**: 3 (`discovery.ts`, `extension.ts`, `discovery.test.ts`)
- **TypeScript compile**: Zero errors
- **Tests**: 85 discovery + state-machine tests passing

---

## [1.14.9] - 2026-04-08

### ✨ Improved

- **Panel Title Rename**: Renamed the WebView panel from "Context Monitor" to "Antigravity Monitor / Antigravity 监控面板". The panel now hosts 9 feature tabs well beyond basic context monitoring, and the new name better reflects its role as a comprehensive monitoring dashboard.

### ✨ Added

- **Monthly Total Cost Summary**: Added a new "Monthly Cost" summary section at the top of the Pricing tab. Features:
  - Displays the aggregated monthly total cost across all archived quota cycles **plus** the current active cycle's real-time cost, ensuring the total is always up-to-date.
  - Per-model cost breakdown with proportional bar visualization and token usage chips (input/output/thinking/calls).
  - Handles incomplete months: shows a note when data recording started mid-month.
  - "View History" button navigates directly to the Calendar tab for historical cost exploration via `data-switch-tab` delegation.
  - Architecture: new `DailyStore.getMonthCostBreakdown()` method aggregates per-model cost from `gmModelStats` in archived cycles; new `MonthModelCost` and `MonthCostBreakdown` exported types; `buildPricingTabContent()` signature extended with optional `monthBreakdown` and `currentCycleCost` parameters.

### 🐛 Fixed

- **Stale Data Flash on Panel Re-Show**: Fixed a visual glitch where switching away from the WebView panel and returning would briefly display stale data before the next polling cycle refreshed it. Root cause: VS Code destroys the webview DOM when the panel is hidden (default `retainContextWhenHidden: false`), and restores from the last `webview.html` snapshot on re-show — which contains old data. Fix: added `panel.onDidChangeViewState` listener that immediately sends an `updateTabs` message with the latest cached data (`lastUsage`, `lastAllUsages`, `lastConfigs`, `lastUserInfo`, `lastQuotaTracker`) when the panel becomes visible again, eliminating the 5-second polling gap.

- **Pause-Aware Visibility Refresh**: The `onDidChangeViewState` handler now respects the pause state — when paused, re-showing the panel no longer forces a data refresh, preserving the frozen snapshot the user expects.

- **Monthly Cost Call Count Accuracy**: Improved call count attribution in the monthly cost summary when merging current cycle data with archived cycles.

### 📊 Stats

- **Files changed**: 6 (`daily-store.ts`, `pricing-panel.ts`, `webview-panel.ts`, `i18n.ts`, `CHANGELOG.md`, `project_structure.md`)
- **TypeScript compile**: Zero errors

---

## [1.14.8] - 2026-04-02

### 🐛 Fixed

- **Light Theme — Session Panel Visibility** (PR #40 by @NightMin2002): Fixed multiple visibility issues in the session history panel when using a light VS Code theme. Includes: search input text and placeholder color now properly contrast against light backgrounds; all cyan/blue-leaning Tab color tokens overridden with darker variants for light mode; shortcut card count bubble uses proper teal contrast; filter button active and focus-visible states added for light theme; workspace/repo/current/running badge colors unified with the CSS variable token system (`--lt-teal`, `--lt-blue`, `--lt-green`, `--lt-amber`).

## [1.14.7] - 2026-04-02

### ✨ Added

- **Calendar Monthly Summary Toggle**: Added segmented toggle buttons (Monthly / All-Time) to the calendar summary section. Users can now instantly see current month's consumption breakdown alongside all-time stats. Default view is monthly. Empty-month states show friendly guidance. Toggle state survives poll refreshes via event delegation.

- **Tab Arrow Navigation**: Added left/right scroll arrow buttons flanking the tab bar. Arrows intelligently show/hide based on overflow state: no overflow = both faded, scrolled to start = left faded, scrolled to end = right faded, middle = both visible. Uses `opacity` + `pointer-events` fade transition (0.25s) instead of `display: none` to **preserve layout space and prevent accidental tab clicks** when an arrow disappears at scroll endpoints. Click scrolls 150px with smooth behavior.

- **Quota Tracking Disabled State Feedback**: When quota timeline tracking is disabled in Settings, the Quota Tracking tab now shows a clear “tracking is paused” message with a “Go to Settings” button that navigates directly to the Settings tab, instead of the misleading “No active quota consumption detected” empty state.

### ✨ Improved

- **Quota Tracking Toggle Migration**: Moved the quota timeline tracking toggle from the Quota Tracking tab to the Settings tab. Root cause: the polling mechanism (`innerHTML` replacement) destroyed the toggle's event listeners on every refresh cycle. The Settings tab is not subject to incremental DOM updates, ensuring stable state persistence. Default changed to enabled (`true`) since performance overhead is negligible.

- **Session Card Visual Overhaul**: Enhanced session history cards with modern aesthetics: `::before` pseudo-element top glow line for depth, 3px green left accent border for current sessions, enhanced multi-layer hover shadows (`4px+12px`), `translateY(-2px)` hover lift, spotlight card hover interactions, upgraded action buttons (`radius-md` + hover float + box-shadow), and comprehensive `body.vscode-light` theme overrides for all card components.

### 🐛 Fixed

- **Light Theme — Full Panel Visibility**: Fixed ~50 UI components that remained invisible or near-invisible when VS Code was set to a light theme. Root cause: hardcoded `rgba(255,255,255,X)` backgrounds (white overlays on dark backgrounds) became white-on-white in light mode. Fix: added comprehensive `body.vscode-light` CSS overrides across all three style sources — `webview-styles.ts`, `activity-panel.ts`, and `webview-calendar-tab.ts`. Covers: action buttons, stat cards, progress bar tracks, quota bars, model cards, timeline cards, pool badges, feature/MIME tags, chat history cards (including gradient replacements), monitor mini panel, activity card headers, timeline legend, GM perf items, X-ray visualization, rank bars, and calendar navigation.

- **Session Card Animation Re-Triggering**: Removed the `historyRowSlideIn` staggered entry animation that re-triggered on every poll refresh. Root cause: CSS animations always fire on newly-inserted DOM elements, and the polling architecture replaces `innerHTML` entirely — creating new elements each cycle.

- **GM Prompt Snippet Falling Back to Internal IDs**: Fixed cases where GM prompt extraction preferred opaque internal identifiers such as `bot-*`, `toolu_*`, `req_vrtx_*`, or `session-*` over actual prompt text. The extractor now filters internal identifier fields and keeps structural timeline rows focused on tool and step metadata.

- **Quota History Clear Button**: Added a dedicated Clear button next to “Completed Sessions” in the Quota Tracking tab. The action is scoped to archived history only, while the existing “Active Tracking” clear button still clears runtime tracking state.

- **End-of-Content Fade-In Repeating on Poll Refresh**: Fixed by caching per-tab HTML, skipping unchanged pane swaps, preserving visible sentinel state across refreshes, and adding idempotent listener guards for `<details>` blocks and session catalog filters.

### 🧪 Tests

- **4 new regression tests**: GM prompt snippet filtering (prefers real text over internal IDs, drops bot-only snippets), activity tracker planner/gm_virtual structural integrity (no backfill of pseudo AI replies).

### 📊 Stats

- **TypeScript compile**: Zero errors

---

## [1.14.5] - 2026-04-01

### 🐛 Fixed

- **Multi-Window LS Discovery Failure**: Fixed a critical bug where opening a second VS Code window with a different workspace caused permanent “LS not found” failure. Root cause: `selectMatchingProcessLine()` used a fail-closed strategy (v1.13.3), returning `null` when no exact `--workspace_id` match existed. Since Antigravity shares a single LS process across all windows, the second window's workspace_id never matched, making the context monitor completely unusable. Fix: `selectMatchingProcessLine()` now prefers an exact workspace_id match but **falls back to the first available LS** when no match exists, enabling all windows to connect to the shared LS.

- **No-Workspace Window Always Shows 0k**: Fixed a bug where opening a window without any folder (no workspace) caused the context monitor to permanently show `0k/1M` even while conversations were active. Root cause: the trajectory filter used `t.workspaceUris.length === 0` for no-workspace windows, but Antigravity assigns workspace URIs to all conversations regardless, so every trajectory was filtered out. Fix: when no workspace is open, show **all trajectories** instead of filtering — since there is no folder to filter by.

- **LS Re-Discovery After RPC Failure Also Used Aggressive Backoff**: When an RPC call failed and the extension attempted to re-discover the LS, a failed re-discovery (`handleLsFailure('LS connection lost')`) incorrectly used the 60-second RPC backoff cap instead of the faster 15-second discovery cap. Now correctly applies the discovery backoff.

- **Light-Theme Visibility — Timeline Tags**: Fixed near-invisible GM data tags, duration capsules, context labels, and credit indicators in light theme. Root cause: backgrounds used `rgba(255,255,255,0.xx)` (transparent white-on-white) and text colors used pastel hex values designed for dark backgrounds only. Fix: GM tag colors now default to dark-saturated variants (e.g., `#2563eb`, `#16a34a`, `#dc2626`), with `body.vscode-dark` overrides restoring the original pastel palette. Duration, tool-name, step-index, model, and context-marker backgrounds replaced with `var(--color-surface)` + `var(--color-border)`. Segment borders and checkpoint-model borders also updated.

- **VS Code Theme Detection — `body.vscode-dark` vs `prefers-color-scheme`**: Replaced incorrect `@media (prefers-color-scheme: dark)` with `body.vscode-dark` selectors for dark-theme overrides. VS Code WebViews signal theme via body class (`vscode-dark` / `vscode-light`), not the CSS media query, which is unreliable in embedded Chromium WebViews.

- **Quota Tracking Ghost-Session Loop**: Fixed an infinite loop where quota tracking would repeatedly create and immediately archive 0-second ghost sessions after a quota reset. Root cause: the API continues reporting the OLD `resetTime` (already in the past) for several minutes after a reset. `QuotaTracker` entered tracking with a stale `cycleResetTime`, causing `isCycleEnded()` to fire on the very next poll → archive → idle → re-enter tracking → loop. Each iteration also triggered `onQuotaReset`, causing duplicate Activity/GM archives. Fix: added a **stale-resetTime guard** at both idle→tracking entry paths — if `resetTime <= now`, the model stays idle until the API provides a future `resetTime` for the new cycle.

### ✨ Added

- **Scrollbar Hiding — Defense in Depth**: Implemented a three-layer scrollbar hiding mechanism to reliably override VS Code WebView's injected UA stylesheets:
  1. **Layer 1 — Static CSS**: `html[data-hide-scrollbar=”true”]` selectors with `scrollbar-width: none !important` + `::-webkit-scrollbar { display: none; width: 0; height: 0 }`.
  2. **Layer 2 — HTML attributes**: `data-hide-scrollbar` set on both `<html>` and `<body>` elements for full selector reach.
  3. **Layer 3 — Runtime JS injection**: `applyScrollbarHide()` dynamically creates a `<style id=”ag-scrollbar-override”>` element appended to `<head>` tail for maximum specificity, bypassing VS Code's injected stylesheets.
  Default is **hidden** (`showScrollbar: false`); users can re-enable scrollbars in Settings.

- **End-of-Content Sentinel**: Added persistent `— 已到底 —` indicator at the bottom of all tab panes. Sentinels are appended in `buildTabContents()` to survive `innerHTML` swaps during incremental updates. An `IntersectionObserver` shows/hides the sentinel with a fade-in animation, re-binding after every `updateTabs` poll refresh. Configurable via Settings (independent toggle for EOC indicator visibility).

- **Scrollbar Appearance Settings Card**: Added a “Scrollbar Appearance” card in the Settings tab with two independent toggles: scrollbar visibility and EOC indicator visibility. Preferences are persisted via `PanelHintPreferences` in `DurableState`.

### ✨ Improved

- **Faster LS Discovery Backoff**: Introduced a separate `MAX_DISCOVERY_BACKOFF_MS` (15 seconds) for LS discovery failures, distinct from the `MAX_BACKOFF_INTERVAL_MS` (60 seconds) used for RPC communication failures. This ensures the extension detects a newly started or restarted LS within ~15 seconds instead of ~60 seconds. Backoff sequence: 5s → 10s → 15s (capped) vs. the previous 5s → 10s → 20s → 40s → 60s.

- **WebView Panel Lightweight Mode**: Removed `retainContextWhenHidden` from the WebView panel options. The panel now rebuilds its content when re-shown, reducing memory footprint and avoiding potential ServiceWorker scope conflicts in multi-window Electron environments.

- **Polling Overhead Reduction**: The main polling loop now reuses cached `ContextUsage` for unchanged conversations instead of recomputing token usage every cycle. Recent-session background refresh also skips unchanged snapshots, reducing redundant `GetCascadeTrajectorySteps` RPC batches, repeated token estimation, and idle-time CPU spikes on long conversations.

- **Fresh-Install GM Baseline**: New `GMTracker` instances now start in baseline mode, so existing historical GM calls are treated as pre-existing data on first install / first launch instead of being counted directly into the current cycle. This prevents the “first install immediately shows a huge amount of GM data” problem.

- **GM Snapshot Persistence De-duplication**: `gmDetailedSummary`, Monitor GM conversation snapshots, and related model-DNA persistence now only update when GM aggregates actually change. This cuts repeated deep clones, repeated JSON serialization, and unnecessary external-state writes during idle polling.

- **Durable State Batched Writes**: External `state-v1.json` persistence was changed from synchronous whole-file rewrites on every update to async debounced batch flushes with unchanged-content short-circuiting. This significantly lowers disk writes while preserving the same recovery model.

### 🧪 Tests

- **21 new discovery tests** (50 total, was 29): Multi-window fallback simulation (2nd/3rd window different workspace), exact match preference, edge cases (empty URI, undefined URI), Windows-specific tests (drive letter encoding, CJK paths `%E6%95%B0%E6%8D%AE`, cross-workspace CJK fallback), WSL/vscode-remote URI tests, and backoff constant validation (discovery caps at 15s, RPC caps at 60s, custom base intervals).

### 📊 Stats

- **Files changed**: 15 (13 source + 2 tests)
- **TypeScript compile**: Zero errors
- **Vitest**: 12 files / 139 cases — 137 passing, 2 pre-existing timezone-related failures in `reset-time.test.ts`

---

## [1.14.3] - 2026-03-29

### ✨ Added

- **Session Catalog Tab**: New `Sessions` tab displaying all Cascade conversations grouped by workspace/repository. Features include: session count & total credits summary, quick-access shortcut cards (current workspace / current repo / running / recordable), search bar with text filtering, filter toolbar (All / Current Workspace / Current Repo / Running / Recordable), and per-session action buttons to reveal workspace folders, brain directories, or raw `.pb` files. New file `webview-chat-history-tab.ts` (484 lines).

- **Tab Scroll Hint**: When the tab bar overflows horizontally (9 tabs), a hint banner appears below suggesting Shift+Scroll navigation. Users can dismiss the hint, and the preference is persisted via `DurableState`. A "Show hint now" button in Settings allows re-enabling it.

- **GM Credit Display in Activity Panel**: Conversation distribution section now shows total credit consumption per session, and session list entries display short cascade IDs alongside credit usage.

### ✨ Improved

- **Sessions Tab UI Overhaul**: Consolidated 6 stat cards into 3 compact dual-metric cards (Conversations·Groups / Workspace·Running / Recordable). Shortcut cards switched from `grid auto-fit` to `flex` equal-width layout with hidden redundant "固定入口" kicker. Removed verbose toolbar note paragraph. Reduced per-session footer from 3 timestamps to 2 (dropped "Last Input"). Spotlight sub-panels switched from `grid` to compact `flex` layout with reduced padding and font-weight. Action buttons downsized from large `flex: 1 1 140px` to small `inline-flex` with separator border-top.

- **Settings Button Upgrade**: Global `.action-btn` upgraded from icon-only style (`padding: space-1`, transparent bg) to text+icon hybrid with proper `gap`, `font-size`, `font-weight`, gradient background, and hover shadow lift. Added `.stg-card .action-btn` override for increased padding and micro-gradient. Added `.danger-action` variant with red color scheme. `.storage-actions` children now respect `flex: 0 1 auto` sizing.

- **Persistent Storage Diagnostics Expanded**: The Settings "Persistent Storage" card now displays the real external state file size and the current large-file open warning threshold. Users can see why the large-file guard triggers before attempting to open the JSON file, instead of guessing or blindly tuning values.

- **State File Open Flow Hardened**: WebView click handling now normalizes delegated targets and returns explicit success/failure feedback for "Open File" and "Reveal". The open path prefers command-level `vscode.open` and falls back to editor APIs only when needed, improving compatibility with non-standard VS Code-like hosts.

- **Large State File Safety Guard**: Opening the external state JSON now checks the real file size first. Files at or above `1 MB` trigger a warning dialog with three outcomes: open anyway, reveal in file manager instead, or cancel. This reduces the chance of users freezing the editor by opening a very large JSON blob directly.

### ⚡ Refactored

- **`makePanelPayload()` Helper**: Extracted a `makePanelPayload()` helper in `extension.ts` that constructs the full `PanelPayload` from cached state. Replaced 7 inline payload object literals across `showMonitorPanel` / `updateMonitorPanel` call sites, eliminating parameter duplication and ensuring consistent data delivery. Also added `lastTrajectories` caching to avoid redundant RPC calls.

- **`restoreDetailsState()` Extraction**: Extracted `<details>` open/closed state restoration into a reusable `restoreDetailsState()` function in `webview-script.ts`, called both on initial load and after each `updateTabs` incremental refresh. Eliminates the previous pattern of duplicating restoration logic in two places.

- **`formatFileSize()` Unified**: Merged duplicate `formatFileSize()` (webview-panel.ts) and `formatStorageBytes()` (webview-settings-tab.ts) into a single canonical export in `webview-helpers.ts`. Both consumers now import from the shared module.

- **`reportStateFileError()` Extraction**: Extracted repeated 4-line catch-block pattern into a dedicated `reportStateFileError()` helper in `webview-panel.ts`. Replaced 3 duplicate catch blocks with single-line calls.

### 🐛 Fixed

- **Tab Scroll Hint Disappearing After "Show Now"**: Fixed a race condition where clicking "Show hint now" in Settings triggered a `setPanelPref` message round-trip. The backend responded with `panelPrefUpdated`, which called `updateTabOverflowHint()` — this re-checked overflow width and hid the hint if tabs didn't overflow at that moment. Fix: introduced `data-force-show` attribute mechanism. When user manually shows the hint, the attribute is set on `#tabScrollHint`, and `updateTabOverflowHint()` skips auto-hide when it detects this attribute. The attribute is only removed when user explicitly clicks the dismiss button.

- **Settings Hint Badge Not Updating in Real-Time**: Fixed the "Panel Tips" section in Settings where the enabled/disabled badge did not react to the `panelPrefUpdated` message when toggling the hint from the hint bar itself. The `configSaved` feedback path now correctly maps `panelShowTabScrollHint` to its feedback element.

- **Settings "Open File" Button Silent No-Op**: Fixed the Settings "Open File" action silently doing nothing in some hosts. Root cause was a combination of brittle delegated click targeting inside the WebView and host-specific differences in editor-opening behavior. The button now reliably posts its message, reports action status back to the UI, and opens through a host-tolerant command-first path.

### 🗑 Removed

- **Dead Code Cleanup**: Removed `countPbFiles()` function (file system scan no longer needed after stat card consolidation). Removed ~30 lines of orphaned toolbar note HTML template.

### Changed

- **Tab Bar Compacted**: Reduced tab bar `gap` (6px→4px), `padding` (6px→4px), tab button `padding` (10px 16px→7px 12px), `font-size` (0.8em→0.76em), `gap` (6px→5px), and slider inset (6px→4px) to better accommodate 9 tabs within typical VS Code panel widths.

- **Session Catalog Tab Label Shortened**: Tab button text changed from `Session Catalog` to `Sessions` for horizontal space savings.

### 📊 Stats

- **Files changed**: 11 (10 modified + 1 new)
- **TypeScript compile**: Zero errors
- **Vitest**: 12 files / 117 cases — all passing
- **New file**: `src/webview-chat-history-tab.ts` (484 lines)
- **Net addition**: ~1754 lines across styles, script logic, and tab content

### Contributors

- Thanks to [@NightMin2002](https://github.com/NightMin2002) for the Sessions tab, UI improvements, state file hardening, and extensive code deduplication ([PR #36](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/36)).

## [1.14.2] - 2026-03-28

### ⚡ Refactored

- **PanelPayload Interface — Parameter Object Refactoring**: Replaced the 17-positional-parameter signatures of `showMonitorPanel()` and `updateMonitorPanel()` with a single `PanelPayload` object interface. All 9 call sites in `extension.ts` updated. Added `buildPanelPayload()` helper to construct payloads from cached state. Improves readability, type safety, and extensibility — new fields can be added without touching call sites.

- **Event Delegation — Eliminate Re-binding**: Migrated 5 categories of button event handlers (Copy JSON, Pricing Save/Reset, Clear Active Tracking, Privacy Toggle, Tab Switching) from individual `addEventListener` bindings to a single `document.body`-level click delegation handler using `closest()` matching. Completely eliminated the ~130-line re-binding block inside the `updateTabs` message handler. Body-level delegation survives `innerHTML` swaps during incremental updates, so `updateTabs` now only needs to restore DOM visual state (privacy mask, active classes) without re-attaching any event listeners.

- **Light Theme Tokenization**: Replaced 60+ hardcoded `rgba()` and hex color values in the `body.vscode-light` CSS overrides with 18 semantic CSS variables (`--lt-green`, `--lt-green-text`, `--lt-green-deep`, `--lt-amber`, `--lt-blue`, `--lt-red`, `--lt-orange`, `--lt-teal` and their text/deep variants). Future light-mode color adjustments can be made in one place (the variable declarations) rather than across 80+ individual CSS rules.

- **CSS Deduplication — Profile Tab Redundancy Removal**: Removed ~50 lines of duplicate CSS declarations in the Profile Tab region (`.credit-header`, `.credit-bar-wrap`, `.credit-bar`, `.feature-tag`, `.feature-tag.enabled`, `.default-model`, `.mime-count`) where identical selectors appeared twice — later declarations silently overriding earlier ones. Unique properties from the later block were merged back into the first definition.

### 🐛 Fixed

- **`::selection` Missing `color` Declaration**: Added `color: var(--vscode-editor-selectionForeground, #fff)` to the global `::selection` rule. Previously only `background` was set, which could result in invisible selected text on certain VS Code themes where the selection background color is close to the default text color.

- **Tab Slider Position Drift After Incremental Update**: Added `updateTabSlider()` call at the end of the `updateTabs` message handler. Previously, after `innerHTML` replacement changed tab button text width (e.g., due to language differences or dynamic content), the capsule slider position was not recalculated, causing it to drift from the active tab.

### 📊 Stats

- **Net reduction**: ~230 lines removed across 4 files
- **TypeScript compile**: Zero errors
- **Vitest**: 12 files / 117 cases — all passing
- **Visual regression**: None — zero UI/UX changes

### Contributors

- Thanks to [@NightMin2002](https://github.com/NightMin2002) for the bug fix and code quality refactors ([PR #35](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/35)).

## [1.14.1] - 2026-03-28

### 🐛 Fixed

- **GM Data Persists After Quota Reset (Empty Cache Race)**: Fixed a critical data persistence bug where Gemini model statistics (call counts, tokens, credits, cards) remained visible in the UI after a quota reset. Root cause: `serialize()` strips `calls[]` to save space, so after an extension restart, `_cache.calls` is empty. When `onQuotaReset` fired before `fetchAll()` repopulated the cache, the per-call `_archivedCallIds` mechanism had nothing to archive — and when `fetchAll()` later returned old calls from the API, they passed through unfiltered. Fix: replaced the permanent model-level blacklist (`_archivedModelIds: Set<string>`) with a **timestamp-based cutoff mechanism** (`_archivedModelCutoffs: Map<string, string>`). `reset()` now records `new Date().toISOString()` as the cutoff for each resetting model. `_buildSummary()` compares each call's `createdAt` against its model's cutoff — calls created at or before the cutoff are filtered out, while new calls in subsequent quota cycles pass through normally. Cutoffs survive extension restarts via `serialize()`/`restore()`. Calls with missing or unparseable `createdAt` are treated as stale and filtered by default.

## [1.14.0] - 2026-03-28

### 🐛 Fixed

- **Workspace ID Mismatch for CJK (Chinese/Japanese/Korean) Folder Names**: Fixed a critical bug where workspaces with non-ASCII folder names (e.g., `简历投递`, `テスト`) could never discover the Language Server, permanently showing "LS not found". Root cause: when percent-encoded CJK characters appear in the URI (e.g., `%E7%AE%80`), the directory separator `/` and the percent sign `%` are both replaced by `_`, producing adjacent double underscores (`__E7`). The Language Server collapses `__` → `_` on all platforms, but the plugin only performed this collapse on Windows/WSL, causing a permanent `workspace_id` mismatch on macOS and Linux. Fix: moved the `/__+/g` → `_` collapse out of the Windows-only branch so it executes on all platforms, exactly mirroring the LS behavior.

### ✅ Tests

- Added 3 new `buildExpectedWorkspaceId()` tests in `discovery.test.ts`: Chinese folder names (`%E7%AE%80%E5%8E%86%E6%8A%95%E9%80%92`), mixed space + CJK paths (`linux%20do/%E7%AE%80%E5%8E%86`), and Japanese folder names (`%E3%83%86%E3%82%B9%E3%83%88`). All 25 discovery tests pass.

## [1.13.91] - 2026-03-27

### 🐛 Fixed

- **GM Archive Resurrection**: Fixed a quota-cycle bug where GM calls archived during a reset could reappear in the next poll if the same historical invocation came back with a different `executionId`. GM reset now keeps both the original `executionId` marker and a stable archive key built from step indices, model identity, and call timestamp, so old calls no longer leak back into `GM 数据`、`成本`、`模型`、`监控` after archive.

- **Monitor GM Fallback No Longer Rehydrates Archived Data**: Tightened the Monitor tab fallback path so once live `gmSummary` exists, it no longer mixes in stale `monitor-store` GM conversation snapshots for the current cycle. This prevents post-reset monitor cards from being repopulated by historical per-conversation GM data.

- **Calendar Import Backfill Completeness**: Fixed `DailyStore.importArchives()` so when it encounters an existing cycle, it now backfills the missing fields instead of only patching `modelStats`. Older calendar entries can now补齐 `triggeredBy`、`gmTotalCalls`、`gmTotalCredits`、`gmTotalTokens`、`gmRetry*`、`estimatedCost`、`gmModelStats`，避免出现“活动统计有了，但 GM/费用/触发来源缺半边”的日历脏数据。

- **Calendar Cache Hit Rate Weighting**: Fixed the calendar summary's GM cache-hit aggregation so `0%` hit cycles are no longer dropped from the denominator. Cache hit rates are now weighted by actual call count even when a cycle had zero cache hits, preventing the daily merged cache rate from being systematically inflated.

- **Dev Reset Simulation Now Clears Activity for Real**: The dev reset button previously passed a fake model scope into `activityTracker.archiveAndReset()`, which meant GM/Cost/Model panes reset while `GM 数据` 里的 Activity 统计还残留。 The simulation path now performs a real global Activity archive/reset before rebuilding GM summaries, so the test result matches actual quota-cycle behavior.

- **Gemini Recent Activity Duplicate / Replacement Fix**: Fixed a timeline bug that was most visible on Gemini Pro conversations, where user messages could appear twice, earlier AI replies could be repeated, or GM exact data could make a user row look like it had been "replaced". The tracker no longer treats `stepIndex` as the only stable identity for recent-step deduplication. Real step rows now carry a stable fingerprint built from conversation, step type, and creation time, so recent activity remains consistent even when the visible steps window shifts.

- **Startup Timeline Self-Healing**: Added a startup repair pass for persisted recent activity state. When the extension restores old timeline data containing duplicated step rows or user rows polluted by GM metadata, it now compacts and sanitizes that state immediately and writes the cleaned result back to persistence, so users do not need to wait for later polls to gradually self-heal stale duplicates.

### Changed

- **Reset Test Tools Are Now Reversible**: The Settings tab's debug tools now revolve around a single safe flow: `模拟额度重置` captures a snapshot first, performs the reset simulation, and exposes a shared `恢复快照` button to roll Activity / GM / Calendar back to the pre-test state in the same extension session.

- **Settings Tab Simplified**: Removed `活动设置` and `历史设置` from the Settings tab, and also removed the unreliable `初始化 GM 数据` test entry. The debug area now keeps only the reset simulation + restore pair, reducing confusion and lowering the chance of users accidentally mutating internal counters in unsupported ways.

### ✅ Tests

- Added a new `daily-store.test.ts` to lock the calendar import/backfill behavior and ensure old cycles can recover missing GM and cost fields.

- Expanded `gm-tracker.test.ts` with a regression case covering archived GM calls being refetched under a different `executionId`, ensuring they stay hidden after reset.

- Expanded `activity-tracker.test.ts` with Gemini-specific timeline regressions covering unstable `stepIndex` remapping, user-row GM pollution, and persisted duplicate cleanup on restore.

## [1.13.9] - 2026-03-27

### 🐛 Fixed

- **Quota Pool Representative Stability**: Fixed a pool-dedup edge case where an already-tracking representative model could be replaced by another member of the same shared `resetTime` pool on a later poll. Once replaced, the old representative stopped receiving cycle-end checks, so a session could remain stuck in "tracking" even after its `cycleResetTime` had already passed. Pool selection now prefers members that are already actively tracking, ensuring reset archival still fires on time.

- **Quota Active-Session Sanitization**: Hardened restore and tracking-start logic against dirty persisted sessions. The tracker now clamps future `startTime` values, drops future/invalid snapshots, re-sorts restored snapshots, and recomputes elapsed durations so corrupted sessions no longer render impossible timelines such as `0s` duration with older snapshots beneath them.

- **Explicit Quota-Pool Mapping**: Replaced the old “same resetTime means same pool” assumption with explicit known pool rules. Gemini Pro High/Low now share one pool, Gemini Flash is tracked independently, and Claude Sonnet / Claude Opus / GPT-OSS remain in the same shared pool. This prevents independent models that happen to refresh at the same moment from being incorrectly archived together.

- **Targeted GM Residue Repair**: Startup-time GM repair is now limited to clearly provable historical contamination only. The extension only prunes GM calls when old quota history explicitly shows a session’s recorded `poolModels` contained models that do not belong to that model’s real pool, avoiding accidental removal of valid current-cycle counts before archive.

### ✅ Tests

- Expanded `quota-tracker.test.ts` again to cover shared-pool representative stability and dirty active-session sanitization, including the case where a previously tracking pool member must remain the representative so `resetTime`-based archival still triggers correctly.

- Added pool-regression coverage so Gemini Flash and Gemini Pro remain separate even when their `resetTime` happens to be identical, and expanded GM tracker tests to verify only historically contaminated residual calls are repaired during startup.

### ✨ Added

- **Model Tab + Persistent Model DNA**: Added a dedicated `Models` tab to centralize model-related information. Personal model quota, default model, and GM-derived model DNA are now grouped together instead of being scattered across `Profile` and `Pricing`. Model DNA is now persisted independently from quota-cycle archives: static fields such as `responseModel`, provider, completion config, tool count, prompt sections, and system-prompt availability remain visible after archive, while current-cycle counters like calls, steps, credits, retries, and errors still reset normally with the quota cycle.

- **Archive / GM Troubleshooting Map**: Added a new document `docs/archive_gm_troubleshooting.md` to explain archive triggers, GM cycle boundaries, per-page data scope differences, related persisted state keys, and a symptom-to-module troubleshooting map for faster diagnosis of quota and GM issues.

### Changed

- **Tab Order and Naming Cleanup**: Reordered the main panel tabs to match daily usage priority: `Monitor → GM Data → Cost → Models → Quota Tracking → Calendar → Profile → Settings`. Renamed `Pricing` to `Cost` to better reflect that the page includes both estimation and editable pricing, and renamed `Quota` to `Quota Tracking` to distinguish it from the current model quota cards now shown in the `Models` tab.

- **Models Tab UI Cleanup**: Simplified the new `Models` tab so it reads like product UI instead of a diagnostics console. Model quota cards now focus on quota and reset timing only, while MIME capability evidence was moved into the `Model Info` cards as expandable details. `Model DNA` was renamed to `Model Info`, the dense chip-style metadata strip was removed, raw model IDs were removed from quota cards, and low-value fields were collapsed into a `Technical Params` details section.

### 🐛 Fixed

- **Checkpoint Ghost Models Removed from GM Data Surface**: Removed the `Sub-Agent Tokens` card group from the GM Data tab. Those cards were primarily surfacing internal checkpoint-related models such as `MODEL_PLACEHOLDER_M50` and `MODEL_GOOGLE_GEMINI_2_5_FLASH_LITE`, which are useful for low-level diagnostics but confusing in the main UI because they look like normal user-facing models and can be mistaken for archive residue or quota bugs.

- **Model Info Details Stay Open Across Auto-Refresh**: Added stable detail IDs for the `MIME Types` and `Technical Params` sections so WebView incremental refresh can restore their expanded state correctly instead of collapsing them after every `updateTabs` render.

- **Duplicate Model Cards Merged by Stable DNA Key**: Tightened model-DNA key normalization so known models are keyed by stable internal model identity first, rather than allowing history to keep separate entries for display name, placeholder ID, and `responseModel`. This prevents the `Models` tab from showing duplicated “current + cached” cards for the same model after restore.

### ✅ Tests

- Added `model-dna-store.test.ts` to lock the new persistence semantics: model DNA remains available after archive even when the current-cycle GM summary becomes empty, while the live counters still follow the active quota cycle.

### Changed

- **Monitor Tab Upgraded from Session View to Overview Dashboard**: Reworked the `Monitor` tab into a real overview surface instead of a quota-only landing page. The top section now combines four concise summaries: model quota health, GM totals, cost snapshot, and quota-tracking status, while the current session and other-session sections remain below. This makes the first tab answer the core questions immediately: "what am I using now, how much have I called, how much did it cost, and which quotas are still active?"

- **Quota Overview Simplified**: Removed the old `Details` 跳转按钮 and replaced the previous one-line quota pills with a denser quota-health card. The monitor page now shows all visible models directly, highlights the current model, lowest remaining model, and nearest reset, and keeps each model's reset countdown inside the card instead of pushing the user elsewhere for basic quota awareness.

- **Mini GM Summary + Dense Model Call Grid**: Added a compact GM overview card with calls, input, output, thinking, cache hit rate, and average TTFT, then filled the previously empty lower area with a dense top-4 model call grid. Each mini card now shows the model name, call count, and call-share percentage so the monitor page exposes useful GM trends without requiring users to jump into the full `GM 数据` tab for every glance.

- **Cost Snapshot Now Uses Total-Cost Share**: The cost list in the monitor tab no longer uses a "relative to the most expensive model" progress bar, which looked visually full even when the real share was much smaller. Bars now represent each model's share of the total cycle cost, and each row shows the model's call count, total-cost percentage, and final USD estimate. This makes the mini cost panel behave like a real bill summary rather than an ambiguous ranking strip.

- **Quota Tracking Snapshot Redesigned**: The quota-tracking summary is no longer reduced to a single "lowest remaining" number. It has been redesigned as a full-width active-tracking card that lists each currently tracked model with status, remaining percentage, elapsed tracking time, reset countdown, and absolute reset time. This makes the monitor page much more useful for judging whether tracking is alive and whether archive timing still looks sane.

## [1.13.8] - 2026-03-26

### ✨ Added

- **Sticky TopBar — Fixed Navigation & Info Chips**: Consolidated header, three information banners (GitHub, multi-window notice, data disclaimer), and the capsule tab bar into a single `position: sticky` top container (`.panel-topbar`). The tab bar is now always visible during scrolling, enabling instant tab switching at any scroll depth. Fixed-area vertical footprint reduced from ~172px to ~92px (−47%).

- **Info Chips with Dropdown Panels**: Three banners compressed into compact chip buttons (`[GitHub ↗]` `[⚠ 提示]` `[ℹ 声明]`). Clicking a chip toggles its dropdown panel with mutually exclusive behavior (opening one auto-closes others). Expanded state persisted via `vscode.setState()` to survive auto-refresh and tab switches.

- **Frosted Glass & Scroll Shadow**: TopBar background uses `backdrop-filter: blur(16px)` with 92% opacity for frosted glass translucency. A subtle bottom shadow (`.scrolled` class) appears when `scrollY > 8px`, reinforcing the visual separation between fixed header and scrolling content.

### 🐛 Fixed

- **Quota Tracker No Longer Assumes Another Pool's Window**: Removed the old "borrow the max `timeToReset` across all 100% models" behavior when backdating tracking start time. This could incorrectly project a short-window model or pool onto a different provider's longer window. `quota-tracker.ts` now only trusts the same model/pool's previously learned full-window duration (`knownWindowMs`), and otherwise falls back to conservative official `resetTime` observation instead of inventing a 5-hour-style start point.

- **0% Rebound Handling**: A session that reaches `0%` is no longer locked into a stale completed state. If the service later reports quota rising again (for example `0% → 20%`) before the quota cycle truly ends, the tracker now clears the completed marker and resumes active tracking instead of splitting or corrupting the session.

- **Monitor Lifetime Call Counter Survives Rewind**: Added per-conversation `lifetimeCalls` to GM conversation data and surfaced it in the Monitor tab. The current branch's call count may still shrink after rewind, but the new lifetime counter preserves cumulative usage history so users can distinguish "current visible calls" from "all calls ever made in this conversation".

- **Reset Time Display Now Includes Date Context**: Reset UI no longer renders long-window resets as a misleading bare clock like `09:05`. Status bar, Profile, and Quota Tracking views now format reset information as countdown plus local date/time, e.g. `1d19h (03/28 09:05)`, making long rolling windows immediately understandable.

- **Recent Activity Late-Fill Recovery**: Fixed a timeline gap where some models could surface a `PLANNER_RESPONSE` step before its final `response/modifiedResponse` text was filled in. The old tracker advanced `processedIndex` immediately, skipped the empty step, and never revisited it if `stepCount` stayed unchanged, causing user anchors to appear without the matching AI reply. `activity-tracker.ts` now keeps a short-lived pending set for empty planner steps, re-scans the visible tail even when `stepCount` does not grow, and repairs late-filled responses in place. This is model-agnostic and applies to any provider that emits placeholder planner steps first, although it was most visible on Gemini Pro conversations.

- **Deterministic Recent-Activity Ordering**: Added a render-time fallback sort in `activity-panel.ts` using `timestamp → stepIndex → source` so restored state, GM enrichment, and late repairs cannot accidentally shuffle the timeline order. The view remains a debugging-oriented execution timeline, but row order is now stable even when events are patched after the first render.

- **Recent Activity Stale-Row Cleanup**: Fixed another timeline corruption case where a later poll could insert internal non-rendered steps (such as image-generation or ephemeral system steps) before a final planner response, shifting the visible step numbers. The old repair logic added the new rows but failed to delete the obsolete reasoning row that previously occupied that `stepIndex`, making Claude conversations appear to "send the same AI message twice". `activity-tracker.ts` now removes stale `step` events whenever a tail re-scan proves that a given `stepIndex` now belongs to a non-rendered internal step. This is the same model-agnostic repair path used for step reordering, not a Claude-only special case.

- **Cross-Language Model Bucket Merge**: Fixed a persistence bug where Activity and GM summaries used localized display labels as internal keys. If stats were saved in English and later restored in Chinese (or vice versa), the same model could split into parallel buckets such as `Gemini 3.1 Pro (High)` and `Gemini 3.1 Pro (强)`, causing duplicate model cards and incomplete per-pool archival on quota reset. The tracker now normalizes `modelId / English label / Chinese label / bilingual label` to one canonical current-language display name before aggregation, restore, cache reuse, and archive filtering.

### ✅ Tests

- Added `reset-time.test.ts` to lock the new reset-time formatting behavior and expanded `quota-tracker.test.ts` to cover `0%` completion persistence, genuine reset archival, and rebound recovery.

- Added `activity-tracker.test.ts` coverage for late-filled planner responses: one case verifies that an empty planner step is repaired when the same `stepIndex` later gains a real response without `stepCount` growth, and another verifies that short restored conversations self-heal on the next poll.

- Expanded `activity-tracker.test.ts` again to cover step-index shifts caused by later insertion of internal non-rendered steps. The test asserts that stale reasoning rows are removed and only the final, still-valid response remains visible in the timeline.

- Added cross-language restore regression coverage for model-key normalization: Activity restore now merges English and Chinese historical buckets into the current-language model card, and `gm-tracker.test.ts` verifies that restored GM summaries no longer surface duplicate model cards after language switching.

## [1.13.7] - 2026-03-26

### ✨ Added

- **Capsule Tab Bar with Color Themes**: Replaced the flat underline tab bar with a pill-shaped capsule container featuring a sliding indicator. Each tab has a unique theme color (Monitor=blue, Profile=green, GM Data=orange, Pricing=purple, Calendar=cyan, Quota=yellow, Settings=gray). The slider smoothly transitions between tabs with spring easing (`cubic-bezier(.34,1.56,.64,1)`) and its color dynamically follows the active tab's theme via CSS custom properties (`--tab-c`, `--slider-c`).

- **Heartbeat Animation**: Added a pulsing heart icon (`ICON.heart`) with a double-peak CSS `@keyframes heartbeat` animation (1.4s cycle) to the GitHub support banner. The animation mimics a natural cardiac rhythm using `transform: scale()` keyframes.

- **Star Twinkle Animation**: Added a breathing `@keyframes starTwinkle` animation (2.4s cycle) to the star icon, using `opacity` and `transform: rotate()` oscillation. The desynchronized rhythm (1.4s vs 2.4s) prevents mechanical synchronization with the heartbeat.

### Changed

- **Quota Tab Label Shortened**: "Quota Tracking" shortened to "Quota" for better fit in the capsule tab bar.

### Accessibility

- All new animations include `@media (prefers-reduced-motion: reduce)` overrides to disable motion for users who prefer reduced motion. Tab slider transition is also disabled under this preference.

### 🐛 Fixed

- **Quota Tracker "Resurrection" Bug**: Fixed a critical bug where reaching 0% immediately archived the session and entered a `done` state. If the API subsequently reported the fraction bouncing back (e.g., to 20%), the data would split and corrupt. Now, 0% only marks the session as `completed` while tracking continues until the actual quota cycle ends (detected via `cycleResetTime`).

- **Quota Tracker Stale "Tracking..." Bug**: Fixed a bug where sessions stayed stuck in "追踪中" forever. Root cause: `lastResetTime` was overwritten every poll cycle, so if the API's `resetTime` transitioned from T1→T2 between two polls, the old value was lost and cycle-end could never be detected. Introduced `cycleResetTime` (locked at tracking start) as the immutable anchor for cycle-end detection.

- **Clear Active Tracking Button Not Responding**: The button lost its event listener after incremental poll updates (`innerHTML` swap). Added re-bind logic in the `updateTabs` message handler.

- **Zoom Level Not Persisted**: Fixed zoom settings being lost when the panel was closed or the extension was restarted. Previously stored only in webview-internal state (`vscode.getState()`), which is volatile. Now persisted to `DurableState` file (`%APPDATA%/Antigravity Context Monitor/state-v1.json`), surviving panel close, extension reload, VS Code updates, and even uninstall/reinstall.

### ✨ Added

- **Clear Active Tracking Button**: Added a "Clear" button next to the "Active Tracking" section header. Resets all tracking states without clearing archived history, useful for troubleshooting stuck sessions.

- **GM Data Scope Note**: Added a collapsible "Data Scope" info panel at the top of the GM Data tab. Explains that metrics accumulate per quota cycle (not per-session or per-day) and that each model pool (e.g., Claude+OSS vs Gemini Pro) resets independently.

### Architecture

- **Eliminated `done` state from quota tracker**: Simplified state machine from `idle→tracking→done` to `idle→tracking→(archive)→idle`. Legacy `done` states are auto-migrated to `idle` on extension load.

- **Extracted `startTracking()` helper**: Deduplicated 3 identical session-creation code paths into a single `startTracking()` method.

- **Added `isCycleEnded()` method**: Centralizes cycle-end detection logic: (a) `cycleResetTime` has passed, or (b) API `resetTime` jumped >30 min.

## [1.13.6] - 2026-03-25

### ⚡ Refactored

- **Unified Polling Loop**: Eliminated the redundant dual-loop polling architecture (`pollContextUsage` 5s + `pollActivity` 3s) and merged all data collection into a single global loop. Reduces `getAllTrajectories()` RPC calls from ~8 to ~3 per 15-second window, eliminating UI flickering caused by double WebView refreshes. Activity data processing now reuses the trajectory cache from the main poll instead of making independent RPC calls.

- **Dead Code Removal**: Removed `activityPollingTimer`, `activityPollGeneration`, `isActivityPolling`, `pollActivity()`, `scheduleActivityPoll()` and a non-existent `statusBar.registerModelAliases()` call that was a latent compile risk.

### Changed

- **Compression Warning Threshold Default**: Lowered default `compressionWarningThreshold` from **200K** to **150K** tokens. Antigravity does not utilize the full 1M context window; actual effective context is roughly 128K–200K.

- **Data Disclaimer Enhancements**:
  - Added `▸` indicator to "Click to expand" text for clearer interactive affordance.
  - Added **Context Window Limitation** section: documents that the effective context is ~128K–200K, not the model's nominal 1M.
  - Added **Language Switching** hint: directs users to the 中文 | EN | 双语 buttons in the top-right corner.

- **Status Bar Tooltip Enhancement**: The "Click to view details" line at the bottom of all tooltip variants (no conversation, idle, active) now renders with a `$(link-external)` icon, separator line, and **bold** Markdown formatting, making the clickable action immediately obvious.

## [1.13.5] - 2026-03-24

### Fixed

- **🔥 Workspace ID Mismatch for Paths with Special Characters**: Fixed critical bug where `buildExpectedWorkspaceId()` called `decodeURIComponent()` before constructing the workspace ID, but the Language Server builds workspace IDs from the **raw** (percent-encoded) URI. For paths containing spaces (e.g., `linux%20do/final/test`), the extension produced `linux do` (with space) while the LS produced `linux_20do` (percent sign replaced by underscore, preserving the `20` digits). This mismatch caused `selectMatchingProcessLine()` to fail, making LS discovery permanently fail for any workspace path containing spaces, parentheses, or other special characters. Fix: removed `decodeURIComponent()` and replaced individual character substitutions (`/`, `-`, `%`) with a single catch-all regex `[^a-zA-Z0-9_]` → `_`, exactly mirroring the LS's workspace ID generation behavior. This comprehensively handles all special characters and prevents future mismatches.

### Tests

- Added 4 new tests for `buildExpectedWorkspaceId()` in `discovery.test.ts`: percent-encoded spaces (`%20` → `_20`), multiple percent-encoded characters, parentheses/special chars, and `vscode-remote://` URIs.

## [1.13.4] - 2026-03-24

### Added

- **Interface Zoom Control**: New zoom control card in the Settings tab allows users to scale all WebView content (text, icons, spacing) from 60% to 150%. Features 6 preset buttons (80%–130%) and a fine-grained range slider (step 5%). Zoom level is persisted in WebView State (`vscode.getState()`) — survives poll refreshes, tab switches, language changes, and panel hide/reveal. Implementation uses CSS `zoom` on `<body>` (native Chromium support). New `ICON.zoom` (magnifier-plus SVG) and `data-accent="zoom"` purple accent (`#a78bfa`). Custom range slider thumb with hover scale animation and focus-visible ring.

- **GitHub Project Banner**: Added an info banner above the data disclaimer crediting the original author (**AGI-is-going-to-arrive**) with a direct link to the GitHub repository. Includes an inline star icon as a gentle encouragement for users to support the project. New `ICON.externalLink` SVG icon. Styled with green accent border (`--color-ok`) and a compact link button with hover/focus/active states. Full light-theme overrides included.

- **Multi-Window Usage Warning**: Added an amber-toned info banner recommending single-window usage. Multi-window setups may cause data desync between extension instances (activity timeline, quota tracking, etc.). New `ICON.windows` SVG icon. Styled consistently with the GitHub banner using the `.info-banner` base class.

- **Daily Aggregation Summary**: `webview-calendar-tab.ts` now merges all quota cycles for a single day into a unified summary card. Per-model stats (reasoning, toolCalls, errors, estSteps, tokens) are summed across cycles; GM stats (calls, credits, tokens) are summed with TTFT and cache hit rate computed as call-weighted averages. When a day has >1 cycle, individual cycle cards collapse into a `<details>` element; single-cycle days render inline.

- **Top Summary Bar Enhancements**: Added GM Calls, weighted-average Cache Hit Rate, and Errors (red) to the day summary bar. Token display now prefers GM token totals (precise per-call API data) over Activity Tracker estimates when available — fixes the 139.6k → 6.5M discrepancy.

### Changed

- **Calendar Grid Compaction**: Removed `aspect-ratio: 1` constraint from calendar cells, switching to compact `padding: var(--space-1) 0` layout. Significantly reduces vertical footprint.

- **Font Size Uplift**: Systematically increased font sizes across all calendar labels, chips, and stat values (e.g., `0.7em` → `0.85em+`) for improved readability.

- **All-Time Summary Position**: Moved "All-Time Summary" section to the top of the Calendar tab for immediate visibility on tab switch.

- **Inline Style Cleanup**: Migrated remaining inline `style="..."` attributes to dedicated CSS classes (`.cal-clear-section`, `.cal-cycle-stats-spaced`, `.cal-day-total-danger`, `.cal-cycles-details`, `.cal-cycles-summary`).

- **WebView Theme Color Refactoring**: Full removal of hardcoded purple (`#a78bfa`, `#8b5cf6`, etc.) across 5 source files (~30 sites). Replaced with functional semantic colors: Output→teal (`#2dd4bf`), Thinking/Context Growth→orange (`#f97316`), neutral labels→`var(--color-text-dim)`. Added comprehensive `body.vscode-light` overrides in `webview-styles.ts` (~25 selectors) and `webview-calendar-tab.ts` (~12 selectors) ensuring all GM chips, timeline tags, calendar chips, and disclaimer banner use high-contrast dark text (e.g., `#1d4ed8`, `#15803d`, `#92400e`) on light backgrounds. Dark theme AI response previews changed from blue `var(--color-accent)` to warm orange `#fb923c`.

- **Hover Theme-Awareness Fix**: Introduced `--color-border-hover` and `--color-surface-hover` CSS tokens with dark/light/high-contrast definitions. Replaced ~30 hardcoded `rgba(255,255,255,...)` hover styles across `webview-styles.ts` (15 selectors: `.card`, `.call-card`, `.compress-card`, `.ts-card`, `.collapsible`, `.model-card`, `.session-summary-row`, `.num-spinner-btn`, `.radio-row`, `.timeline-card`), `webview-calendar-tab.ts` (`.cal-nav-btn`, `.cal-cycle`, `.cal-cell`), and `pricing-panel.ts` (`.prc-cost-card`, `.prc-edit-card`, `.prc-edit-input`, `.prc-btn`, `.prc-dna-field`, `.prc-viz-highlight`, `.prc-bar-track`, `.prc-section-tag`). Added 10 light-theme overrides for pricing-panel color tags. Fixes counter-intuitive behavior where card borders turned invisible/white on hover in light mode.

- **Settings Panel Light Theme Fix**: Replaced 8 hardcoded `rgba(255,255,255,...)` values with semantic tokens across Settings UI selectors (`.action-btn:hover`, `.num-spinner-btn`, `.preset-btn`, `.copy-btn`, `.storage-path-box`, `.storage-stat`). Added `--color-danger-border` / `--color-danger-surface` fallback tokens for `.danger-action`. Introduced 11 `body.vscode-light` overrides for `.toggle-track`, `.num-spinner`, `.threshold-input`, `.raw-json`, `.danger-action`, and `.storage-path-state` to ensure full light-theme readability.

- **Settings Panel UI Redesign**: Introduced `.stg-card` card system replacing generic `.card` in Settings: colored left accent border (`::before`, 3px gradient), per-section data-accent attributes (10 colors: storage/warn/quota/poll/display/model/activity/privacy/history/debug), `.stg-header` with 28px circular icon background, `.storage-stat` upgrade (centered layout, hover translateY(-1px) + box-shadow, `--color-info` numerals), `.danger-action` refinement (font-weight 700, larger padding, border-radius). Full light-theme overrides for new components.

- **Privacy Mask Default-ON**: Privacy mask now defaults to ON. Removed the Settings panel Privacy card and `privacy.defaultMask` configuration property from `package.json`. Hardcoded `data-privacy-default="true"` in panel body. Added `.privacy-hint` visible text below account info in Profile tab explaining how to toggle. Fixed incremental update (`updateTabs`) privacy restore bug: `!!privState.privacyMasked` returned `false` when state was `undefined` (user never clicked); now falls back to `data-privacy-default` attribute, matching initial-load logic.

### Changed

- **Sticky Current-Conversation Selection**: `extension.ts` now keeps the already tracked cascade stable as long as it still exists, instead of letting unrelated conversations with step-count changes or newer timestamps steal the GM Data view. This reduces cross-conversation jumps in the monitor panel during parallel or resumed sessions.

- **Window-Outside Attribution Cleanup on Pool Reset**: `activity-tracker.ts` now trims `_windowOutsideAttribution` during per-pool archival, removing or shrinking only the affected models' outside-window step attribution. This prevents archived pool data from leaking stale estimated steps back into active cycles after a reset.

- **Timeline Three-Zone Layout**: Refactored timeline rows into fixed-left (time+stepIdx) / elastic-center (model+detail) / fixed-right (meta+GM+duration) layout with `text-overflow: ellipsis`. User rows now have a green dot indicator matching AI rows for visual alignment.

- **Timeline Legend**: Replaced `act-dist-note` with a collapsible `<details id="d-tl-legend">` table legend explaining 9 timeline elements. State persisted via existing `details[id]` restoration logic in webview-script.

- **Removed "Exact" Label**: Removed `act-tl-tag-exact` CSS and `buildMetaTags` rendering. Precision is conveyed through the legend.

- **Cache Token Label**: Changed GM cache-read token suffix from `$` to `缓存` / `cache`.

- **Timeline Legend UI Overhaul**: Replaced `<table>` layout with flex-based `.act-tl-legend-row` card system. Groups wrapped in bordered+rounded containers with tinted header bars. Each row uses `.act-tl-legend-sample` (90px fixed) + `.act-tl-legend-desc` (fluid) two-column flex layout. Added hover highlight, border on info card and formula bar. Matches the card-based aesthetic of the information note.

- **Monitor Panel Full Audit**:
  1. **Remove absolutism** — Replaced all "精确/Precise/Exact" labels with "GM" branding or softer "实际/Exact" phrasing. i18n `preciseShort` → `GM`.
  2. **Soften data disclaimer** — Rewrote disclaimer banner: "precise per-call values" → "higher per-call fidelity", added "All numbers are best-effort approximations" / "所有数值均为尽力计算的近似值".
  3. **LLM Call Details newest-first** — Reversed call detail rendering so latest calls appear at top instead of bottom.
  4. **Call-row → call-card** — Replaced flat `.call-row` dividers with bordered `.call-card` cards featuring left accent border, hover highlight, and tag-chip stat layout (`.call-chip`).
  5. **Context X-ray children chip-ified** — Replaced dense comma-separated `breakdown-children` text with `.breakdown-chip` tag system: each child gets a pill with colored left border, name, token count, and percentage.
  6. **Other Sessions badge** — Changed `✓/精` source badge to unified `GM` for non-estimated sessions.
  7. **Default-collapsed expert blocks** — Wrapped Output Breakdown, Cache Efficiency, GM Stats, and Context X-ray in `<details>` (default collapsed). Users can expand at will.
  8. **Compression History redesign** — Replaced plain `detail-row` with `.compress-card` cards: left warn-color accent, before/after progress bar, token counts with arrow.
  9. **Timestamps redesign** — Replaced flat rows with a 2×2 `.ts-grid` of `.ts-card` icon cards. Each card shows SVG icon + uppercase label + value. Cascade ID moved to a separate bottom strip.

- **Pricing Panel Card Redesign**: Cost breakdown table replaced from 7-column table to responsive card grid. Edit pricing table replaced from wide table to 2-column field cards. Font sizes systematically increased (0.68→0.78em, 0.72→0.82em). All text labels bilingualized (legends, tooltips, column headers, badges). Remaining inline `style="..."` migrated to CSS classes.

- **Quota Tracking Tab UI Overhaul**:
  - **Session Cards**: Left border coloring by state (active=blue, completed=green, reset=yellow). New horizontal progress bar (current%→0%, breathing animation when active). Meta row redesigned from plain text to chip-style (icon + background + border). Header switched to `space-between` layout.
  - **History Summary**: New stats bar showing average duration, fastest, slowest, completed count, and reset count with flex-distributed layout.
  - **Timeline Enhancements**: Vertical track changed to gradient (green→yellow→red, 0.4 opacity). Long timelines (>6 nodes) auto-collapse middle entries with "+N more" indicator. Font sizes increased (tl-content 0.82→0.88em, tl-time 0.9→0.92em).
  - **Motion**: `prefers-reduced-motion` degradation disables progress bar and pulse animations. Progress bar fill uses 0.4s transition.

### Bug Fixes

- **Timeline Step Deduplication**: Fixed bug where `_injectTimelineEvent()` in `activity-tracker.ts` injected the most recent 20 steps on every `statusChanged` (IDLE→RUNNING) transition without checking for existing entries. Since `_pushEvent()` only performs `push` + `sort` with no dedup, this caused identical step events to accumulate in `_recentSteps`, producing duplicate AI and user entries in the "Recent Activity" timeline when scrolling down. Fix: added `cascadeId` + `stepIndex` + `source='step'` dedup guard at the entry of `_injectTimelineEvent()`.

- **Estimated Event Placeholder**: Replaced hardcoded `等待 GM...` with `estimatedModel` variable.

- **Estimated Event Deduplication**: Resolved estimated events are now removed from `_recentSteps` after GM data covers them (`estimatedResolved` flag).

- **GM User Anchor Deduplication**: Added text-based deduplication for `gm_user` anchors (trimmed first 120 chars) preventing duplicate user message rows from different GM calls with different `stepIndex` offsets. Also filters anchors whose text matches existing `step`-source user events.

- **GM Data Resolution Latency**: `injectGMData()` now returns `boolean` indicating whether it modified the timeline (estimated resolution or virtual event injection). `pollActivity()` in `extension.ts` uses this return value in its UI refresh condition (`activityChanged || gmChanged || timelineChanged`), ensuring the panel updates immediately when GM data resolves estimated events — previously required the next user message to trigger a refresh.

- **User Message Text Extraction**: Fixed critical bug where `_processStep()` and `_injectTimelineEvent()` extracted user text from `userInput.items[0].text` (always empty in current API) instead of `userInput.userResponse`. User message rows were always blank. Added `userResponse` as fallback.

- **User Message Expand Logic**: Replaced fixed character threshold (80/96) with "truncation implies expandable" logic. `fullUserInput` now always stores original text; `hasExpand` is naturally determined by `fullText.length > previewText.length` — if truncation happened, expand is available.

- **User Message Expand CSS Priority**: Added `.act-tl-user.act-tl-expandable` CSS rule to override `.act-tl-user`'s `cursor: default`, enabling pointer cursor on expandable user messages.

- **GM Nearest-Neighbor Matching**: Some `PLANNER_RESPONSE` steps share an LLM call with adjacent steps but are not listed in GM's `stepIndices`. Added ±3 step range fallback in `injectGMData()` so these "continuation" reasoning steps still receive token annotations.

- **Expand Indicator False Positive**: `hasExpand` now strictly checks `fullText.length > previewText.length` rather than just `!!fullText`, eliminating dotted underlines on short messages that have no hidden content.

### Documentation

- **Project Structure Sync**: Updated `docs/project_structure.md` to reflect the current repository layout, refreshed `activity-tracker.ts` / `gm-tracker.ts` responsibilities, and aligned the Vitest count to **88 tests**.

- **Bilingual UX Copy Audit**: Performed a user-visible wording audit across notifications, status bar tooltip, QuickPick details, Monitor / Profile / Pricing tabs, and `readme_CN.md`. Localized remaining labels and units such as `tokens`, `cr`, `Cascade ID`, pricing-unit subtitles, and WebView action feedback, while clarifying Chinese-facing terminology in the disclaimer and README.

### Quality

- **Codebase Health Check**: Re-ran `npm run compile` and `npm test` against the current workspace state. Result: compile passes, **88/88** tests pass. During this review the primary desync found was documentation drift (test counts / structure description lagging behind code), which is now synchronized in `docs/project_structure.md`.

### Fixed

- **🔥 Sub-Agent Data Loss on Restore — Key Mismatch**: Fixed critical bug where `restore()` used `entry.modelId` as the Map key when restoring `_subAgentTokens`, but creation used composite key `${rawModel}::${ownerModel}`. When the same sub-agent model served multiple parent models (e.g., Flash Lite for both Sonnet and Opus), restoration collapsed entries via last-write-wins, permanently losing data.

- **🔥 Sub-Agent Migration False Trigger — Ratio Threshold Too Aggressive**: Fixed bug where `needsSubAgentMigration` check used `subAgentTotalCount < totalCheckpoints * 0.5` — a ratio-based threshold that falsely triggered nuclear reset when sub-agent activity was legitimately low relative to checkpoints. Nuclear reset cleared all restored data and forced re-warm-up, which could only see ~500 steps per conversation via API window, permanently losing older historical sub-agent data. Now only triggers when sub-agent data is entirely absent (old format migration).

- **Timeline Model Name Truncation**: Fixed `.act-tl-model` CSS that used `white-space: nowrap; overflow: hidden; text-overflow: ellipsis` to truncate long model names. Changed to `word-break: break-word; overflow-wrap: anywhere` to allow natural wrapping, consistent with `.act-card-header` behavior.

- **Conversation Breakdown Key Mismatch on Restore**: Fixed bug where `restore()` used `ConversationBreakdown.id` (short 8-char ID) as Map key, but `_updateConversationBreakdown()` uses full `cascadeId` UUID. After restore, GM-based corrections in `injectGMData()` couldn't find entries. Now uses trajectory baselines to reconstruct full cascadeId keys on restore.

### Added

- **Sub-Agent Conversation Attribution**: `SubAgentTokenEntry` interface extended with `cascadeIds?: string[]` field tracking which conversations generated the sub-agent consumption. `_processStep()` now receives `cascadeId` parameter, transparently passed from all 4 call sites in `processTrajectories()`. Activity panel sub-agent cards now display: conversation count row, owner model badge (`→ ownerModel`), and footer with conversation ID short tags.

- **🚀 GM-Powered Sub-Agent Window Bypass**: `GetCascadeTrajectorySteps` API has a hard ~500 step window — sub-agent data from earlier steps is permanently lost on re-warm-up. New `injectGMData()` supplement uses `GetCascadeTrajectoryGeneratorMetadata` (no window limit) to extract sub-agent calls from OUTSIDE the step API window. Separate `_gmSubAgentTokens` Map (runtime-only, rebuilt each poll) is merged with CP-based `_subAgentTokens` in `getSummary()`. Dominant model is determined from trajectory cache or GM call frequency fallback. Pool resets and full resets correctly clear both Maps.

- **GM Conversation Steps Correction**: `_conversationBreakdown.steps` was limited by the Steps API ~500 window — always capped at the number of steps returned. Now `injectGMData()` corrects step counts using `GMConversationData.totalSteps` which reflects the actual total without window limitation.

- **GM Context Growth History Supplement**: `_checkpointHistory` was built only from CHECKPOINT steps within the API window, missing context growth from earlier steps. Now `injectGMData()` prepends virtual `CheckpointSnapshot` entries from `GMSummary.contextGrowth` data points that fall outside the step window, including compression detection. One-time injection guard prevents duplicate prepends across poll cycles.

### Refactored

- **Monitor ↔ GM Data Deduplication**: Removed 5 redundant data sections from the Monitor tab that overlap with the global-scope GM Data tab. Monitor now focuses exclusively on **current session** real-time status; all analytical/aggregated visualizations are delegated to GM Data.

  |---|---|

- **Context X-ray → GM Data Composition**: Context X-ray detail view (per-group progress bars + child chip tags + total) relocated from Monitor tab to GM Data tab's "Context Composition" section. Rendered as a collapsible `<details>` beneath the donut chart — donut provides instant visual summary, expand reveals detailed per-group breakdown with progress bars and child chip tags.

- **X-ray Detail Scroll Persistence**: `.xray-body` receives `max-height: 280px` + `overflow-y: auto` with themed 4px scrollbar. Added to `scrollableSelectors` array in `webview-script.ts` for automatic scroll position save/restore across DOM rebuilds.

## [1.13.3] - 2026-03-23

### Added

- **Profile Panel Data Mining**: Deep analysis of `GetUserStatus` response uncovered 227 leaf nodes and 3 previously unused fields: `userTier.description` (subscription status text), `upgradeSubscriptionText` (upgrade hint), and `clientModelSorts` (LS-recommended model ordering). Added `userTierDescription`, `upgradeSubscriptionText`, `modelSortOrder` to `UserStatusInfo` interface.

- **Profile Panel Model Card Grid**: Model quota section redesigned as a responsive 2-column grid of `.model-card` components. Each card displays: model name with `tagTitle` badge (e.g., "New"), quota progress bar, MIME type categories (Docs/Code/Image/Media) with counts as `.mime-chip` tags, reset countdown, and full MIME list in collapsible section. Models sorted by LS-recommended `clientModelSorts` order.

- **Profile Panel Subscription Hint**: Account section now displays `upgradeSubscriptionText` as a `.subscription-hint` styled prompt, and Google AI Credits are inlined as `.gai-credits` badge.

- **Profile Panel Merged Sections**: Feature Flags and Team Config merged into a single "Features & Team" collapsible section for reduced clutter.

- **Probe Data: Retry Overhead Tracking**: `GMCallEntry` now captures `retryTokensIn`, `retryTokensOut`, `retryCredits`, `retryErrors` from `retryInfos[]` in GeneratorMetadata. `GMSummary` aggregates `totalRetryTokens`, `totalRetryCredits`, `totalRetryCount`. A new "Retry" card in the Summary Bar and a dedicated Retry Overhead section display retry token waste, credit loss, and retry count. Stop reason distribution (`stopReasonCounts`) also tracked and visualized.

- **Probe Data: Token Breakdown Donut Chart**: New `buildTokenBreakdownChart()` function renders a CSS donut chart visualizing the latest token composition (System Prompt, Chat Messages, MCP Tools, Rules, Skills, Native Tools, etc.) from `tokenBreakdown.groups[]`. Each segment has a distinct color from a predefined palette.

- **Probe Data: stopReason & timeSinceLastInvocation**: `GMCallEntry` now captures `stopReason` (from `plannerResponse.stopReason`) and `timeSinceLastInvocation` for richer per-call diagnostics.

- **Durable External Persistence**: Added `durable-state.ts`, an external JSON-file persistence layer mirrored with VS Code state. Key Monitor / GM Data / Pricing / Calendar / Quota History state is now recoverable after uninstall/reinstall as long as the state file remains.

- **Monitor Snapshot Store**: Added `monitor-store.ts` to persist `ContextUsage` plus per-conversation `GMConversationData` snapshots. The Monitor tab can now restore call counts, cache, retry, model distribution, compression history, and recent call details even when live `gmSummary` is unavailable.

- **Settings Storage Diagnostics**: The Settings tab now includes a "Persistent Storage" card showing the external state file path, existence status, and counters for Monitor / GM / Calendar / Pricing data. Added copy/open/reveal file actions for direct verification.

### Fixed

- **🔥 Privacy Toggle Broken After Refresh**: Fixed critical bug where the privacy shield button (name/email masking) stopped working after any auto-refresh cycle. Root cause: `updateTabs` incremental refresh replaced Profile tab `innerHTML`, destroying the old `#privacyToggle` button and its click event listener. The re-apply logic (line 609-617) only restored mask text state but never re-bound the click handler. Fix: `updateTabs` handler now re-creates the full click listener on the new `#privacyToggle` button, restores `.active` class, and properly toggles `privacyMasked` state via `vscode.setState()`.

- **🔥 Per-Pool Quota Reset Clears All Models' Data**: Fixed critical bug where a single model pool's quota reset (e.g., Gemini Pro) wiped GM data (call counts, tokens, credits) and Activity data (reasoning, tool calls, timeline events) for ALL models including unrelated ones (e.g., Claude). Root causes: (1) `gmTracker.reset()` was called globally without model IDs, clearing all call baselines; `dailyStore.addCycle()` archived all GM data regardless of pool. (2) `activityTracker.archiveAndReset()` cleared all `_modelStats`, timeline events, and GM breakdown even when `modelIds` were provided. Fix: (1) `GMTracker.reset(modelIds?)` now uses `_archivedCallIds` Set to track per-pool archived calls; `_buildSummary()` filters them out. (2) `ActivityTracker.archiveAndReset(modelIds?)` now converts model IDs to display names, builds filtered archive containing only pool models' stats/events, and preserves non-pool data. (3) `extension.ts` adds `expandToPool()` helper that groups models by `resetTime` and passes full pool member lists to both trackers.

- **🔥 Pool Archival Boundary & Cross-Tab Pollution**: Fixed follow-up issues where one pool reset still leaked unrelated models' data into Calendar / Pricing archives, and some Activity-derived Monitor / GM Data metrics could appear mixed after pool resets. `extension.ts` now splits reset callbacks by reset-time pool, archives each pool independently using the matching `QuotaSession` time window, filters GM snapshots before cost calculation, and recalculates tool rankings from surviving per-model stats. `subAgentTokens` now carry `ownerModel` so pool resets only clear matching entries.

- **🔥 Monitor Detail Loss After Restart/Reinstall**: Fixed issue where Monitor tab could still show the session list but lose per-conversation GM details (calls, thinking split, cache, retry, model distribution, recent call rows) after reconnect, restart, or reinstall. `monitor-store.ts` now persists conversation-level GM snapshots, and `webview-monitor-tab.ts` falls back to them automatically when live GM data is not yet available.

- **Settings Schema / UI Mismatch**: Fixed anti-intuitive mismatch where UI text said `quotaNotificationThreshold=0` disables notifications, but `package.json` schema still enforced minimum `1`. Minimum is now `0`, and `setConfig` applies explicit normalization/clamping for quota notification, activity limits, privacy toggle, and context limit overrides.

### Changed

- **Monitor Tab: LS Raw Data Section Removed**: Removed `buildRawDataSection()` from `webview-monitor-tab.ts`. Raw LS data is now fully represented by enriched GM Data tab components, making the redundant raw dump unnecessary.

- **Daily Store: Retry Archiving**: `DailyCycleEntry` now includes `gmRetryTokens`, `gmRetryCredits`, `gmRetryCount` optional fields. `addCycle()` populates them from `GMSummary` during quota reset archiving, ensuring retry overhead is preserved in calendar history.

- **Profile Tab UI Overhaul**: Complete rewrite of `buildProfileContent()` in `webview-profile-tab.ts`. Account section integrates Google AI Credits inline. Model quota switches from flat list to card grid with MIME chips. Features and Team merged. New CSS classes added to `webview-styles.ts`: `.subscription-hint`, `.gai-credits`, `.model-grid`, `.model-card`, `.mime-chips`, `.mime-chip`.

- **Per-Pool Quota Reset Isolation**: `onQuotaReset` callback now expands triggering model IDs to their full quota pool via `expandToPool()` (groups by `resetTime`). Both `gmTracker.reset(poolModelIds)` and `activityTracker.archiveAndReset(poolModelIds)` now only affect data for models within the resetting pool. `GMTrackerState` extended with `archivedCallIds` for cross-session persistence of per-pool archived call tracking.

- **Monitor / GM Persistence Strategy / Monitor**: `GMTracker.serialize()` still keeps a slim summary for fast baseline recovery, but `getDetailedSummary()` now exports a full `GMSummary` (with calls) to the external state file. This separates "lightweight cycle state" from "rich UI recovery state" and avoids forcing the WebView to wait for a fresh poll before restoring details.

- **Settings UX**: Added success feedback mapping for quota notification, activity limits, quota-history max size, and persistent-state path copy action. Developer clear/reset actions now also refresh storage diagnostics immediately.

- **Data Disclaimer Wording Update**: Disclaimer banner now clearly distinguishes data sources: items with a green **GM** badge are precise per-call values from Generator Metadata, while other metrics (context usage, token estimates) are derived from checkpoint snapshots or character-based heuristics. Previous wording implied all data was "estimated".

- **Monitor Tab: GM Precision Sections**: `buildMonitorSections()` now receives `GMSummary` and renders three new sections in the Monitor tab: ① **Output Split** — stacked bar chart showing input/output/cache/thinking token proportions per model, ② **Per-Call Detail** — expandable collapsible entries for each LLM call with full GM breakdown (tokens, TTFT, streaming speed, credits, stop reason, retry info), ③ **Stop Reason Distribution** — counts of each stop reason across all calls. New CSS classes in `webview-styles.ts`: `.gm-split-section`, `.gm-cache-section`, `.gm-stats-section`, `.output-split-bar`, `.call-row`, `.call-detail`.

## [1.13.3] - 2026-03-23

### Fixed

- **🔥 WebView Disposed → Status Bar IDLE Loop**: Fixed critical bug where closing the Monitor Panel caused `panel.webview.postMessage()` to throw `Error: Webview is disposed`, which propagated to the `pollContextUsage()` catch block and triggered `handleLsFailure()` — creating an infinite backoff loop showing "不可用" in the status bar. Fix: introduced `safePostMessage()` wrapper that catches disposed errors at the source and calls `clearDisposedPanel()` to clean up state. All 11 `postMessage` call sites replaced.

- **🔥 Multi-Workspace LS Cross-Binding**: Fixed critical bug where multiple VS Code windows with different workspaces could bind to the same Language Server process. Root cause: three discovery functions (WSL, Windows, macOS/Linux) silently fell back to `lines[0]` (the first discovered LS) when no exact `workspace_id` match was found. Fix: introduced `selectMatchingProcessLine()` with fail-closed behavior — when a `workspaceUri` is provided but no matching LS process exists, returns `null` instead of falling back. Three inline matching blocks replaced.

### Added

- **`safePostMessage()`**: Sync try-catch wrapper for `panel.webview.postMessage()`. Catches disposed errors silently, re-throws non-disposed errors to preserve call stacks.

- **`selectMatchingProcessLine()`**: New function for workspace-aware LS process selection. Without URI, falls back to first process (backward compat). With URI, performs exact `workspace_id` match and fails closed on mismatch.

- **`decodeURIComponent` defense in `buildExpectedWorkspaceId()`**: Percent-encoded workspace URIs (e.g., `file:///c%3A/...`) are now decoded before workspace ID construction, preventing match failures when VS Code sends encoded paths.

### Tests

- Added 7 new tests for `selectMatchingProcessLine()` (6 branch tests) and `buildExpectedWorkspaceId()` (percent-encoded path test) in `discovery.test.ts`.

### Contributors

- Thanks to [@NightMin2002](https://github.com/NightMin2002) for identifying both bugs and proposing fixes ([PR #27](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/27)).

## [1.13.2] - 2026-03-23

### Added

- **Unified GM Data Tab**: Merged the former "Activity" and "GM Data" tabs into a single "GM Data" tab. Activity tracking (timeline, tools, distribution) and GM precision data (performance, cache efficiency, context growth, conversations) now coexist in one view. Former `gm-panel.ts` deleted; all rendering consolidated into `activity-panel.ts` via `buildGMDataTabContent()`. Tab count reduced from 8 to 7.

- **GM Call Baselines — Cycle Isolation**: `GMTracker` now tracks per-conversation call baselines (`_callBaselines` Map) to isolate quota cycles. `_buildSummary()` uses `calls.slice(baseline)` to count only current-cycle calls. Baselines are persisted in `GMTrackerState.callBaselines` and restored across sessions. `reset()` sets baselines and preserves cache stubs; `fullReset()` clears everything and sets `_needsBaselineInit` for zero-start counting.

- **Quota Pool Deduplication**: `QuotaTracker.processUpdate()` now groups models sharing the same `resetTime` into pools. Only one representative per pool is tracked (lowest fraction, alphabetical tie-break), preventing duplicate sessions in history from same-pool models (e.g., Claude Sonnet/Opus sharing quota).

- **Quota Pool Model Labels**: `QuotaSession` now includes `poolModels?: string[]` field collecting display labels of all models in the same quota pool. `processUpdate()` builds a `poolLabelsForModel` map and injects it into sessions at creation and during tracking updates. The Quota Tracking tab renders additional pool members as `.pool-badge` tags next to the primary model label.

- **Debug / Testing Section in Settings**: New section with two developer tools: "Simulate Quota Reset" (archives Activity + GM + Cost to Calendar, then resets baselines) and "Clear GM Data & Baselines" (nuclear reset, baselines all existing API data on next fetch).

- **Default Pricing Table**: Pricing tab now shows an editable default pricing table even when no GM data is available, via `buildDefaultPricingTable()`. Users can configure custom prices before any AI conversations.

- **Immediate First Poll**: `activate()` now triggers `pollContextUsage()` → `pollActivity()` chain immediately, reducing panel data readiness from ~6s to ~1-2s. Scheduled polls continue in parallel; `isPolling`/`isActivityPolling` guards prevent duplication.

- **`devPersistActivity` Command**: New internal command `antigravity-context-monitor.devPersistActivity` persists the current `activityTracker` state to `globalState`. Called by `clearActivityData` to ensure the cleared state survives extension reload/reinstall.

### Fixed

- **🔥 IDLE Conversations GM Data Lost After Restart**: Fixed critical bug where `serialize()` strips `calls[]` for storage efficiency, but `fetchAll()` skipped IDLE conversations with matching `totalSteps` — never re-fetching their calls. After restart, only RUNNING conversations had GM data; all IDLE conversations showed 0 calls. Fix: skip condition now requires `cached.calls.length > 0`, forcing a one-time re-fetch for restored stubs with empty calls.

- **🔥 Settings Tab Buttons/Toggles Unresponsive**: Fixed critical bug where `updateTabs` incremental refresh replaced Settings tab `innerHTML` every 3-5s, destroying all event listeners on toggles, dev buttons, and inputs. Fix: Settings tab excluded from `buildTabContents()` incremental updates; only rebuilt during full HTML renders (panel open, language switch, user actions).

- **Panel Shows Stale GM Data After Quota Reset**: Fixed desync where `onQuotaReset` set `extension.ts lastGMSummary = null` but `pollContextUsage()`'s `updateMonitorPanel()` call didn't pass `lastGMSummary`, leaving the panel's cached copy unchanged. Both `updateMonitorPanel` calls in `pollContextUsage()` (idle path and normal path) now pass `lastGMSummary`.

- **GM Change Detection Failure on null→empty**: Fixed edge case where `lastGMSummary = null` after reset, then `fetchAll()` returns `totalCalls=0` — `0 !== (null?.totalCalls ?? 0)` evaluated to false, leaving `lastGMSummary` permanently null. Fix: explicit `!lastGMSummary` check triggers update when transitioning from null to any valid summary.

- **Old Version Upgrade Shows Archived Data**: Fixed migration issue where upgrading from pre-callBaselines version (no `callBaselines` in persisted state) caused all historical API data to display unfiltered. `restore()` now sets `_needsBaselineInit = true` when `callBaselines` is absent, baselining all existing API data on first fetch.

- **🔥 Calendar Data Persists After Clear + Reinstall**: Fixed critical bug where calendar highlights reappeared after "Clear Activity Data" → extension reinstall. Root cause: `importArchives()` ran on every `activate()`, re-populating `DailyStore` from `activityTracker.getArchives()` unconditionally. Also `clearActivityData` was missing `dailyStore.clear()` and didn't persist the cleared `activityTracker` state. Fix: (1) `DailyStoreState` now includes `backfilled?: boolean` flag; `importArchives()` skips entirely when `_backfilled` is true, and sets it after first run. (2) `clear()` sets `_backfilled = true` to prevent re-import. (3) `clearActivityData` now calls `dailyStore.clear()` and `devPersistActivity`.

- **Calendar Data Duplication from Live Snapshot**: Removed the live-snapshot code path from `extension.ts activate()` that wrote current active session data into `DailyStore` on every activation. Calendar data is now written exclusively via `onQuotaReset` callback (authoritative) and `importArchives` one-time cold-start backfill, eliminating duplicate cycle entries.

### Changed

- **Removed `gm-panel.ts`**: Content merged into `activity-panel.ts`. Functions `buildPerformanceChart`, `buildCacheEfficiency`, `buildContextGrowth`, `buildConversations` migrated. Exports renamed: `buildActivityTabContent` → `buildGMDataTabContent`, `getActivityTabStyles` → `getGMDataTabStyles`.

- **Removed `statusBar.showActivity` and `activityDisplayMode`**: Removed `statusBar.showActivity` toggle and `activityDisplayMode` radio (global/currentModel) from both `package.json` configuration and Settings tab UI. Related script handlers also removed.

- **`showActivityPanel` command now opens GM Data tab**: The command `antigravity-context-monitor.showActivityPanel` now sets `initialTab` to `'gmdata'` instead of `'activity'`.

- **`clearActivityData` Full-Chain Cleanup**: "Clear Activity Data" now also clears `DailyStore` (calendar data), persists the cleared `activityTracker` state to `globalState`, resets quota tracking states, clears quota history, and triggers `devClearGM`. All data subsystems are synchronized.

- **`importArchives` One-Time Migration**: `DailyStore.importArchives()` is now a one-time operation. Once backfill completes, a `backfilled` flag is persisted to `globalState`, preventing subsequent `activate()` calls from re-importing cleared data. `clear()` also sets this flag.

### Tests

- Added `poolModels` population test in `quota-tracker.test.ts`.
- Total test count: 75 (was 67 in v1.12.2).

## [1.13.0] - 2026-03-22

### Fixed

- **🔥 Remote-WSL LS Discovery**: When connected via Remote-WSL, the Antigravity IDE spawns a separate `language_server_linux_x64` process **inside** the WSL distro. Previously, the extension (running on the Windows UI side via `extensionKind`) only discovered the Windows-side LS, completely missing the WSL LS and its trajectory data. The extension now detects `vscode-remote://wsl+<distro>/...` workspace URIs, runs `wsl -d <distro> -- ps aux` to locate the LS inside WSL, extracts connection info (CSRF token, PID), discovers listening ports via `ss -tlnp`, and probes them from Windows via localhost (WSL2 auto-forwarding). This resolves the "idle / 0k/1M" display in Remote-WSL workspaces.

### Added

- **`extractWslDistro()` helper**: Extracts WSL distro name from `vscode-remote://` URIs, handling both URL-encoded (`wsl%2Bubuntu`) and raw (`wsl+Ubuntu`) formats.

- **`discoverWslLanguageServer()` function**: Complete WSL-side LS discovery pipeline: process scanning → workspace_id matching → CSRF/PID extraction → port discovery → RPC probing.

## [1.13.1] - 2026-03-22

### Added

- **Incremental Refresh (PostMessage)**: Auto-refresh no longer replaces the entire WebView HTML. Instead, `updateMonitorPanel()` sends tab contents via `postMessage`, and the frontend updates each tab pane's `innerHTML` in-place. Scroll position, `<details>` expand states, disclaimer banner, and all UI state are preserved naturally. Full HTML rebuild only occurs on first show and user-initiated actions (language switch, clear data, etc.). Interactive elements (copy JSON, pricing save/reset, switch-tab links, privacy mask) are re-bound after each incremental update.

- **Kill Native Number Input Spinners**: Added global CSS to hide WebKit/Firefox native spinner buttons on `input[type="number"]`. Applies to pricing custom input fields.

- **Data Disclaimer Banner**: Collapsible disclaimer banner at the top of the monitor panel. Explains that data is derived from internal interfaces, provided best-effort, and not officially endorsed. Uses `<details>` for keyboard accessibility, amber-toned styling. Collapsed by default. Bilingual via `tBi()`.

- **Calendar Tab — Daily History**: New 8th tab in WebView panel. Displays a 7×6 calendar grid with data indicators (dots on days with activity). Click any day to expand and view per-cycle details including Activity stats (reasoning/tools/tokens), GM data (calls/credits), and cost estimates. Month navigation with ◀/▶ buttons. All-time summary card with aggregated stats.

- **`daily-store.ts` — Daily Store Data Layer**: New module managing per-day aggregation of Activity + GM + Pricing snapshots. Persisted via globalState. Auto-trims records older than 90 days. Snapshots captured automatically at quota reset (archiveAndReset hook).

- **`webview-calendar-tab.ts` — Calendar UI Builder**: New module rendering Calendar tab HTML: month navigation, calendar grid, expandable day detail panels, cycle cards, overall summary.

- **Retroactive Archive Import**: `DailyStore.importArchives()` method imports existing `ActivityArchive` history into the calendar on startup. Uses `startTime`-based dedup for idempotent re-import across restarts. Also snapshots the current active session into today.

- **Calendar: Per-Model Cycle Detail**: Each cycle card now shows per-model breakdown rows with color-coded SVG stat chips: reasoning (purple), tools (blue), errors (red), est-steps (yellow), tokens (green). Data stored via new `ModelCycleStats` interface in `DailyCycleEntry.modelStats`.

- **Pricing: Cost Overview Visualization**: New visual section above the cost table: 4 highlight cards (Total Cost, Top Spender, Avg/Call, Models) + stacked bar chart per model showing Input/Output/Cache/Thinking cost breakdown with color-coded segments and legend.

- **GM Tracker Persistence**: `GMTracker` now supports `serialize()` / `restore()` for cross-session persistence via globalState. `serialize()` strips raw `calls[]` arrays (~1.4KB vs 537KB full). Restored on activate, cached summary available instantly via `getCachedSummary()`.

- **Calendar: GM Per-Model Breakdown**: Each cycle card now includes a GM Breakdown section showing per-model stats with color-coded chips: calls, credits, avg TTFT, cache hit rate, estimated cost (USD), and token counts (input/output/thinking). Data stored via new `GMModelCycleStats` interface in `DailyCycleEntry.gmModelStats`.

### Fixed

- **🔥 GM Data Flickering Between Poll Paths**: Fixed critical bug where GM data in the model statistics panel flickered on/off every few seconds. Root cause: `pollContextUsage` (5s) called `updateMonitorPanel` *without* GM overrides, while `pollActivity` (3s) called it *with* GM data — the context poll overwrote the activity poll's GM data. Fix: `getSummary()` now uses persistent `_gmTotals`/`_gmModelBreakdown` caches populated by `injectGMData()`, and the redundant global override in `pollActivity()` was removed.

- **🔥 Sub-Agent Data Stale After Reload**: Fixed critical bug where sub-agent data (FLASH_LITE) only showed data for the first checkpoint or went missing entirely after extension reload. `restore()` migration logic was too lenient — it didn't trigger re-warm-up when `subAgentTokens` contained stale data or when new GM persistence fields were absent. Now checks `subAgentTotalCount < totalCheckpoints * 0.5` and `!data.gmTotals` as additional nuclear reset triggers.

- **Nuclear Reset Missing `_sampleDist` Cleanup**: Fixed anti-intuitive bug where `archiveAndReset()` and the nuclear reset path in `restore()` did not clear `_sampleDist` and `_sampleTotal`. Stale sampling distribution ratios from before the reset could pollute step type estimation after re-warm-up.

- **🔥 GM Data Duplication on Quota Reset**: Fixed critical bug where `gmTracker` and `lastGMSummary` were never reset during quota cycles. This caused the same full GM dataset and associated per-model costs to be archived into `dailyStore` on every quota reset, producing duplicate entries in the calendar. Now `gmTracker.reset()` + `lastGMSummary = null` are called after `dailyStore.addCycle()`, ensuring each cycle archives its own GM data and starts fresh.

- **GM Cache Full-Clear on Quota Reset**: `gmTracker.reset()` now clears `_cache` (all cached conversation GM data) in addition to `_lastSummary`. Previously, the cache was intentionally preserved to avoid re-fetching, but this caused the GM panel to re-aggregate ALL historical calls after a reset — appearing as if data never zeroed out. Activity Tracker correctly baselines per-cycle but GM did not. Calendar already archives the pre-reset GM snapshot via `dailyStore.addCycle()`, so no data is lost. The one-time RPC re-fetch cost on next poll is negligible (quota resets occur every 5h–7d).

- **Monitor Tab Scroll Jumping to Middle**: Fixed page-level scroll jumping to wrong position on Monitor tab during auto-refresh. Root cause: `innerHTML` replacement collapsed `<details>` elements (Raw JSON ~10KB), drastically shrinking page height. The subsequent `scrollTop` read on inner elements forced a browser layout at the wrong height, permanently adjusting page scroll. Fix: reordered the `updateTabs` handler to restore `details[id]` open states **immediately** after `innerHTML` swap, before any layout-forcing DOM reads.

- **Inner Scrollable Element State Loss**: Fixed inner scroll position of `.raw-json`, `.act-timeline`, `.details-body` elements resetting to top on each auto-refresh. These elements have their own scrollbars (CSS `overflow`) — when their parent `innerHTML` is replaced, the new elements start at `scrollTop: 0`. Fix: save `scrollTop` of all known scrollable selectors before DOM swap, restore after details are reopened.

- **Per-Tab Page Scroll Persistence**: `switchTab()` now saves the outgoing tab's `window.scrollY` into `tabScrolls[tab]` and restores the incoming tab's scroll position via double `requestAnimationFrame` + `setTimeout` fallback for layout stabilization. Guards against saving `scrollY = 0` during DOM teardown.

- **🔥 stepIndex Absolute Index Alignment**: Fixed critical bug where `_recentSteps` used 0-based array indices as `stepIndex` while GM `stepIndices` used absolute conversation indices. When Steps API returns a windowed subset (e.g., 416 of 576 steps), the array index `[0..415]` misaligned with GM's `[160..575]`. Now all 5 stepIndex assignment sites use `offset = totalSteps - fetchedSteps.length` to produce absolute indices, enabling correct GM annotation and virtual event generation.

- **Timeline GM Tags Reasoning-Only**: GM precision tags (IN/OUT/TTFT/cache) now only display on 🧠 reasoning steps. Tool steps sharing the same LLM call no longer show duplicate GM data, reducing visual noise.

### Changed

- **Sub-Agent Card Enhancement**: `SubAgentTokenEntry` interface extended with `cacheReadTokens`, `compressionEvents`, and `lastInputTokens` fields. Activity panel sub-agent card now displays: Cache Read tokens, Avg Input per Checkpoint (computed), and compression event count (when > 0, shown in orange). Compression detection uses ≥30% inputTokens drop between consecutive checkpoints.

- **`daily-store.ts`**: Added `GMModelCycleStats` interface with `estimatedCost` field. `addCycle()` now accepts `costPerModel` parameter to archive per-model cost breakdown alongside GM model breakdown.

- **`extension.ts`**: `onQuotaReset` callback now extracts per-model costs from `pricingStore.calculateCosts()`, passes them to `dailyStore.addCycle()`, then resets GM state (`gmTracker.reset()` + `lastGMSummary = null` + persist). GM state also saved in dispose and 30s throttle.

- **History Tab → Quota Tracking**: Renamed "History" tab to "Quota Tracking" (额度追踪). Removed archived quota sessions and usage history sections (migrated to Calendar). Tab now only contains quota tracking toggle and active tracking.

- **Removed `buildArchiveHistory`**: Deleted `buildArchiveHistory()` and `formatDateShort()` from `activity-panel.ts`, along with Archive History CSS (~140 lines). Data now fully served by Calendar tab via `DailyStore`.

- **`webview-panel.ts`**: Registered Calendar as 8th tab, added calendar CSS, DailyStore parameter, month navigation and clear history message handlers.

- **`webview-script.ts`**: Replaced per-element click handlers with event delegation on `document.body` using `target.closest()` for robust child-element detection. Added `calendarSelectedDate` to `vscode.setState()` persistence — expanded panel and cell highlight now survive auto-refresh. Restored panels skip `calFadeIn` animation to prevent visual flicker.

### Added

- **Pricing Tab — Model DNA & Custom Pricing**: New "Pricing" tab in WebView panel. Displays model DNA cards (completionConfig, tools, promptSections, systemPrompt indicator, error/retry counts), cost estimation table, and **editable** custom pricing inputs with globalState persistence.

- **`pricing-store.ts` — Pricing Data Layer**: New module managing pricing data: DEFAULT_PRICING table (5 active models, sourced from official Claude/Google Cloud docs as of 2026-03-22), 3-tier fuzzy model lookup, cost calculation engine, PricingStore class with globalState persistence.

- **`pricing-panel.ts` — Pricing UI Builder**: New module rendering Pricing tab HTML: model DNA grid cards, cost summary table, editable pricing form with save/reset buttons.

- **Model DNA Capture**: Extended `gm-tracker.ts` GMCallEntry/GMModelStats interfaces with: `completionConfig` (maxTokens, temperature, topK/topP, stopPatterns), `systemPromptSnippet`, `toolNames`/`toolCount`, `promptSectionTitles`, `retries`, `errorMessage`/`errorCount`. New `GMCompletionConfig` interface and `parseCompletionConfig()` parser.

### Refactored

- **Pricing code migrated from `gm-panel.ts`**: Removed legacy `DEFAULT_PRICING` table, `ModelPricing` interface, `findPricing()`, `buildCostSummary()`, `buildPricingTable()`, and all related CSS from `gm-panel.ts` (552 → 279 lines). All pricing/cost functionality now lives in `pricing-store.ts` + `pricing-panel.ts`.

- **Removed built-in pricing reference section**: Deleted `buildBuiltInReference()` collapsible table from `pricing-panel.ts`. Default prices now shown inline in the editable table with "Built-in" source indicator.

### Added

- **GM Data Tab — Generator Metadata Analytics**: New "GM Data" tab in the WebView panel that calls `GetCascadeTrajectoryGeneratorMetadata` to fetch per-LLM-call data across all conversations. Displays 8 UI sections: Summary Bar, Model Cards, Cost Estimate, Performance Baseline, Cache Efficiency, Context Growth, Conversation Distribution, and Pricing Reference Table.

- **Cost Estimation**: Per-model cost breakdown table calculating USD costs from token counts × public API pricing. Supports 5 token types: Input, Output, Cache Read, Cache Write, Thinking. Hover tooltips show raw token counts and per-token prices. Grand Total aggregated across all models.

- **Dynamic Pricing Reference Table**: Pricing table dynamically displays only models captured in the current session — no hardcoded model list. Auto-matches prices from `pricing-store.ts` `DEFAULT_PRICING`; unmatched models show $0 with editable inputs in the Pricing tab.

- **`gm-tracker.ts` — GM Data Layer**: New module (325 lines) implementing `GMTracker` class. Calls `GetCascadeTrajectoryGeneratorMetadata` RPC, parses `generatorMetadata[]` entries (stepIndices, responseModel, usage, TTFT, streaming duration, cache tokens, consumed credits), aggregates per-model stats (`GMModelStats`) and per-conversation data (`GMConversationData`), produces `GMSummary` for the panel layer. Includes smart caching to avoid redundant RPC calls.

- **`gm-panel.ts` — GM Data Panel**: New module (~280 lines) generating HTML for the GM Data tab. 6 builder functions: `buildSummaryBar`, `buildModelCards`, `buildPerformanceBaseline`, `buildCacheEfficiency`, `buildContextGrowth`, `buildConversationList`. CSS variables for styling, SVG charts for cache/context visualizations.

### Documentation

- Updated `docs/ls-monitor-technical-notes.md`: Added `GetCascadeTrajectoryGeneratorMetadata` to RPC endpoint table. Added 5 new tech notes (#27-#31): generatorMetadata full structure, responseModel vs generatorModel precision, consumedCredits rules, cost estimation design, cacheCreationTokens vs cacheReadTokens.

- Updated `docs/project_structure.md`: Added `gm-tracker.ts`, `gm-panel.ts` module descriptions. Updated dependency graph and data flow diagram. Added `diag-scripts/` directory.

## [1.12.2] - 2026-03-21

### Fixed

- **🔥 Quota Reset Archive Fragmentation**: Refactored `onQuotaReset` callback from parameterless `() => void` to `(modelIds: string[]) => void`. Previously, each model's quota reset independently triggered `archiveAndReset()`, causing fragmented archives when multiple models in the same quota pool (e.g., Gemini Pro High + Low) reset simultaneously. Now `processUpdate()` batches all resets into a single callback with the full list of reset model IDs.

- **Archive Debounce for Cross-Pool Resets**: Added 5-minute debounce interval (`MIN_ARCHIVE_INTERVAL_MS`) to `archiveAndReset()`. When different quota pools (e.g., Gemini pool and Claude pool) reset within 5 minutes of each other, the second archive merges into the first instead of creating a separate entry. Beyond 5 minutes, independent archives are created correctly.

- **Remote WSL Workspace Matching**: `normalizeUri()` now strips `vscode-remote://` scheme+authority (e.g., `vscode-remote://wsl+Ubuntu/path` → `/path`) before comparison, so trajectory workspace filtering works correctly when the extension runs on the local (UI) side via `extensionKind`. `buildExpectedWorkspaceId()` similarly reconstructs remote URIs as `file://` before transformation. Previously, workspace matching silently failed in Remote-WSL, causing the panel to show "idle" with 0k/1M even though the LS was successfully connected.

### Added

- **Archive Trigger Source Tracking**: `ActivityArchive` interface now includes `triggeredBy?: string[]` field recording which model ID(s) triggered each archive. Backward compatible with older archives lacking this field.

### Improved

- **Activity Panel SVG Icon Consistency**: Replaced all remaining Emojis (🧠⚡💾❌📊🪙⏱∑🌐🔍📂📄✏️📋) in model stats, timeline, archive history, and accuracy notes with consistent inline SVG icons. Only the main status bar retains native Emojis for maximum visibility.

- **Activity Panel Four-Section Layout**: Reorganized the Activity tab into four logical sections: ① Summary + Recent Activity, ② Model Stats, ③ Model Distribution + Tool Ranking, ④ Context Growth + Conversation Breakdown. Uses CSS Grid two-column layout with `auto-fit` responsive breakpoints.

- **Summary Stat Tooltips**: Each stat cell in the summary bar now has a `data-tooltip` hover tooltip (CSS `::after` pseudo-element) with bilingual descriptions.

- **Model Name Word-Wrap**: Long model names in card headers now wrap instead of being truncated (`word-break: break-word; overflow-wrap: anywhere`).

- **Archive Stat Chips**: Per-model stats in usage history now use `.act-archive-stat-chip` bubble tags with rounded borders, subtle background, and hover highlight for visual separation.

- **Context Growth Chart Enhancement**: Fixed `height: 240px` with `flex: 1` fill. Increased SVG viewBox height, stronger gradient fill (`stop-opacity: 0.5`), and thicker stroke for better visual presence in split layouts.

- **Monitor Panel Responsive Stat Grid**: `.stat-grid` upgraded to `repeat(auto-fit, minmax(...))` for fluid column layout across different panel widths.

### Removed

- **Activity Status Bar Item**: Removed the secondary status bar item (`ActivityStatusBarItem`) and its `statusBar.showActivity` configuration. The Activity tab is now accessed via the main status bar or command palette.

### Tests

- Added batching behavior test to `quota-tracker.test.ts`: verifies same-pool multi-model reset produces single callback with all model IDs.
- Total test count: 67.

## [1.12.1] - 2026-03-21

### Fixed

- **Remote WSL "LS not found" Fix**: Added `extensionKind: ["ui", "workspace"]` to `package.json`, telling VS Code to prefer running the extension on the **local (UI) side** where the Antigravity Language Server process lives. Previously, when connecting to WSL via VS Code Remote-WSL or Remote SSH, the extension defaulted to running on the remote side (`extensionKind` was missing, defaulting to `["workspace"]`), where no LS process exists — causing perpetual "LS not found" status. Users only need to reinstall the updated VSIX; no additional configuration required.

### Improved

- **Remote Workspace URI Logging**: `getWorkspaceUri()` now logs when a `vscode-remote://` workspace URI is detected, aiding diagnostics for remote connection scenarios.

## [1.12.0] - 2026-03-21

### Added

- **WSL (Windows Subsystem for Linux) Support**: Full support for running the extension inside WSL via VS Code Remote-WSL. The extension now detects WSL environment via `/proc/version`, and uses Windows-side tools (`WMIC.exe`, `powershell.exe`, `netstat.exe`) through WSL interop for Language Server process and port discovery. Previously, the extension showed "LS not found" in WSL because Linux `ps` cannot see Windows host processes.

- **`isWSL()` Detection Function**: New exported function in `discovery.ts` that detects WSL by reading `/proc/version` for Microsoft/WSL signatures. Result is cached for performance (file I/O only once).

### Improved

- **Cross-Environment Process Discovery**: `discoverWindowsProcesses()` now dynamically selects executable paths — `/mnt/c/Windows/System32/wbem/WMIC.exe` in WSL vs `wmic` on native Windows. Port discovery similarly uses `/mnt/c/Windows/System32/netstat.exe` when in WSL.

- **WSL-Aware Workspace ID**: `buildExpectedWorkspaceId()` now applies Windows-style transformations (colon hex-encoding `_3A_`, double-underscore collapse) when running in WSL, matching the Windows host LS's encoding.

### Tests

- Added `isWSL()` and `extractPortFromSs()` tests in `discovery.test.ts`.
- Total test count: 42 (was 40 in v1.11.3).

## [1.11.3] - 2026-03-20

### Added

- **Independent Activity Polling**: Activity tracking now runs on a separate 3-second polling loop (`pollActivity()`), decoupled from the global 5-second poll. Changes trigger immediate UI refresh.

- **Tool Name Display**: Timeline now prominently displays the tool name for each tool call (e.g., `gh/search_issues`, `view_file`, `run_command`). MCP tool names are extracted with namespace prefix.

- **Step Index Display**: Each timeline entry shows its step index badge (e.g., `#142`), matching the LS internal step numbering for easier cross-referencing with diagnostic tools.

- **Diagnostic Scripts Documentation**: Added comprehensive documentation for `diag-verify.ts` (static data integrity checks, 6 verification phases) and `diag-monitor.ts` (real-time step monitoring) in technical notes.

- **Status Bar Activity Display Mode**: New `statusBar.activityDisplayMode` setting with radio buttons in the Settings tab. Choose between `global` (all models combined) and `currentModel` (stats for the active model only).

- **Context Growth Trend**: SVG area chart visualizing inputTokens across all CHECKPOINTs. Compression events (≥30% inputTokens drop) marked with red circles. Displayable when ≥2 checkpoints exist.

- **Tool Ranking**: Top 10 tool usage visualized as CSS horizontal bar chart with 10-color rainbow palette (CSS classes, CSP-safe). Each bar's count displayed in matching color.

- **Conversation Breakdown**: Per-conversation stats showing step count and token usage (input/output). Tokens extracted from last CHECKPOINT cumulative snapshot.

- **Summary Bar Enhancement**: CSS Grid card layout with session duration, checkpoint count, toolReturnTokens. All emoji icons replaced with semantically accurate inline SVGs (lightbulb for reasoning, arrows for input/output).

### Improved

- **RUNNING-Only Step Fetching**: Incremental updates now only fetch steps for `RUNNING` conversations, skipping already-processed IDLE ones. Reduces unnecessary API calls.

- **Precise Incremental Capture**: Incremental path now re-fetches steps via `GetCascadeTrajectorySteps` instead of relying on `stepCount` delta estimation. Only steps beyond the API window (~500) use delta estimation.

- **Model Stats Accuracy Disclaimer**: When estimated steps exist, a note is shown below the "Model Stats" title clarifying that reasoning/tool/error counts are precisely recorded, while steps beyond the API window are estimates.

- **Faster Quota Status Refresh**: `STATUS_REFRESH_INTERVAL` reduced from 6 to 2 (user status now refreshes every ~10 seconds instead of ~30s), enabling quicker detection of quota changes reported by the API.

### Fixed

- **Activity Panel Migration**: Fixed missing data for context trend and conversation breakdown after upgrading. Three migration triggers in `restore()` force re-warm-up: missing subAgentTokens, empty checkpointHistory, or all-zero conversationBreakdown (caused by wrong field path `meta.cortexStepType` → corrected to `step.type`).

- **Tool Ranking Bar Rendering**: Fixed invisible bar chart caused by `<span>` elements lacking `display: block`. Added CSS class-based 10-color palette to avoid CSP-blocked inline styles.

- **🔥 Ghost Model Attribution**: Fixed critical bug where `CHECKPOINT.modelUsage.model` always reported `MODEL_GOOGLE_GEMINI_2_5_FLASH_LITE` regardless of the actual generating model, causing all token stats to be attributed to Flash Lite. Diagnosis across 5 conversations (29 CHECKPOINTs) confirmed 100% ghost attribution. Token attribution now uses `contextModel` (detected from `generatorModel` of surrounding steps) with priority: `contextModel` > `generatorModel` > `modelUsage.model` (fallback).

- **🤖 Sub-Agent Token Transparency**: CHECKPOINT's `modelUsage.model` (e.g. Gemini 2.5 Flash Lite) is now tracked as sub-agent token consumption when it differs from the main generating model. A new "Sub-Agent Tokens" section appears in the Activity panel showing the sub-agent's display name, token counts (in/out), and checkpoint count. This makes the sub-agent's resource usage fully visible instead of hidden.

- **🔥 Instant Usage Detection at 100%**: Completely reworked dynamic usage detection with three-layer strategy. **Layer 1 (Instant)**: On the very first poll, calculates `elapsedInCycle = maxTimeToReset − thisTimeToReset` across all models; if ≥10 min → model is immediately tracked with backDated startTime. **Layer 2 (Drift)**: If resetTime stays locked (no API refresh) for ≥10 min → model is tracked. **Layer 3 (Fraction)**: fraction < 100% → immediate tracking. Previously required waiting 10 minutes before any detection. *Verified over a full 5-hour live cycle with Claude + Flash models.*

- **Cycle Start Backdating**: Both instant detection (100%) and fraction-drop detection (<100%) now backdate the session `startTime` to the estimated cycle start (`resetTime − maxTimeToReset`) instead of using the current poll time. Previously, sessions started at "now" which was misleading.

- **Persist/Restore Missing Fields**: Fixed `persist()` silently dropping `lastResetTime`, `baselineResetTime`, and `idleSince` from serialized ModelState. Added backward-compatible `restore()` backfill for older state data. Without these fields, dynamic detection logic produced incorrect drift calculations after extension reload.

- **Early Quota Tracking**: Fixed critical delay where quota tracking only started after the fraction dropped below 100%. Now uses `isUnusedModel(resetTime)` to detect active models: when `resetTime` drifts more than 10 minutes from a full cycle (indicating usage), a tracking session is created immediately — even while the API still reports 100%. Previously, models could be used for 20+ minutes before any tracking began.

- **Tracking State 100% Reset False Positive**: Fixed bug where early-started tracking sessions (at 100%) were immediately archived on the next poll because `fraction >= 1.0` in the `tracking` state was unconditionally treated as a quota reset. Now checks `lastFraction`: if the previous fraction was also 100% (quota hasn't dropped yet), the session continues tracking instead of being falsely archived.

- **New Conversation First Message Delay**: Fixed bug where new conversations with initial `stepCount=0` created empty tracking entries, causing the first message to be skipped until the second poll cycle.

- **Warm-up Swallows First Message**: Fixed warm-up phase consuming all existing steps with `emitEvent=false`, making the first user message invisible in "Recent Activity" timeline. Now injects last 30 steps from RUNNING conversations after warm-up using `_injectTimelineEvent()`.

- **Conversation Switch / Rollback / Resend Not Recorded**: Fixed `statusChanged` detection being blocked by early skip logic (`currSteps <= processedIndex`). Now detects `IDLE→RUNNING` transitions before any skips, handles `stepCount` decrease (rollback/resend), and injects recent timeline events on conversation resume.

- **Empty Reasoning Steps**: Reasoning timeline entries with empty `response` now show "正在思考" fallback text when `thinkingDuration` is present, instead of appearing blank.

- **Thinking Duration Removed from Timeline**: Removed per-step thinking duration display from timeline as it was inaccurate with 3-second polling (captures partial values). Aggregate `thinkingTimeMs` in model stats retained.

### Documentation

- Added gotcha #22 (Ghost Model Attribution) to `docs/ls-monitor-technical-notes.md`.

- Added `diag-conversation.ts` v2.0 diagnostic script with batch analysis capability.

- Updated `docs/ls-monitor-technical-notes.md`: Architecture diagram reflects dual polling, added 9 new gotcha records (#12-#20), diagnostic scripts section, new step types (TASK_BOUNDARY, NOTIFY_USER).

- Updated `docs/project_structure.md`: Reflects independent polling, diagnostic scripts, 21 step types, tool detail extraction.

- **Model Activity Monitor Panel**: New Activity tab in the WebView panel that tracks real-time AI model usage across all conversations. Includes model stats cards, operation timeline, model distribution donut chart, and quota linkage view.

- **Activity Status Bar Indicator**: Second status bar item showing live reasoning count (`🧠`), tool call count (`⚡`), and token consumption (`🪙`). Click to open the activity panel.

- **Activity Data Persistence**: Activity tracking data is automatically saved to `globalState` and restored across VS Code sessions. Throttled to max once per 30 seconds to minimize I/O.

- **`statusBar.showActivity` Setting**: New configuration option to toggle the activity indicator visibility in the status bar.

- **Quota Reset Auto-Archive**: When model quota resets (fraction jumps back to 100%), the current activity session is automatically archived to history and stats are reset. Archives are displayed in the Activity tab's new "📋 Usage History" section.

- **Full Quota-Cycle Stats**: Warm-up now processes ALL conversations (including IDLE) to reflect full usage within the current quota cycle. Combined with auto-archive, each quota period produces a complete usage report.

- **Estimated Steps Tracking**: When conversations exceed the LS API's ~500 step retrieval window, additional steps are tracked as a separate `estSteps` counter per model. Clearly distinguished from actual data in the UI with 📊 icon.

- **Per-Trajectory Model Binding**: Each conversation trajectory now records its dominant model. Estimated steps are attributed directly to the correct model instead of being distributed proportionally across all models.

- **Estimated Steps Persistence**: `estSteps` and per-trajectory `dominantModel` are now persisted across VS Code restarts via `globalState`.

### Improved

- **Status Bar → Activity Tab Navigation**: Clicking the activity status bar item now correctly opens the monitor panel and switches to the Activity tab via `postMessage`.

- **Usage History Redesign**: Archived usage history now displays each model on its own row with right-aligned stats (🧠/⚡/📊), sorted by step count. Total steps show actual+estimated breakdown.

- **Quota Indicator Color Thresholds**: Adjusted from (≥60%/≥40%/<40%) to (80-100% 🟢 / 40-60% 🟡 / 0-20% 🔴) for more useful early warning.

- **AI Response Preview Removed**: Removed the expandable `<details>` AI response preview from the timeline. Now only shows a brief inline excerpt. Full responses can be viewed in the official tool.

- **WebView Module Split**: Refactored the monolithic `webview-panel.ts` (1200+ lines) into 8 focused modules: `webview-styles.ts`, `webview-script.ts`, `webview-helpers.ts`, `webview-icons.ts`, `webview-monitor-tab.ts`, `webview-settings-tab.ts`, `webview-profile-tab.ts`, `webview-history-tab.ts`.

### Fixed

- **Archive Reset Data Integrity**: Fixed critical bug where `archiveAndReset()` cleared trajectory baselines causing warm-up to re-count all historical steps.

- **Restore Duplicate Events**: Fixed bug where `restore()` kept old `recentSteps` then warm-up added duplicates.

- **Estimated Steps Misattribution**: Fixed bug where estimated steps were distributed proportionally across ALL models instead of only the trajectory's actual model.

- **Removed Recheck Mechanism**: Removed the processedIndex back-by-1 recheck logic for streaming AI responses (no longer needed after removing expandable preview).

## [1.11.1] - 2026-03-19

### Improved
- **Card-Style Collapsible Panels**: All collapsible sections (quota, features, sessions, raw data, etc.) upgraded from plain dividers to rounded card containers with hover highlights and a custom expand/collapse arrow button.
- **Custom Number Spinners**: Replaced browser-default number input spinners with custom [−] [+] buttons for all numeric settings (compression threshold, polling interval, model limits).

### Contributors
- Thanks to [@NightMin2002](https://github.com/NightMin2002) for contributing UI polish ([PR #15](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/15)).

## [1.11.0] - 2026-03-19

### Added
- **Interactive Settings Dashboard**: Split the WebView panel into dual tabs ('Monitor' and 'Settings'). The new settings page provides an intuitive UI to configure extension behaviors directly.
- **Custom Compression Warning Threshold**: Added a UI setting to adjust the context compression warning threshold. Default 200K matches Antigravity's internal compression point.
- **Custom Model Context Limits**: Each model's context limit can now be independently overridden directly from the Settings tab.
- **Status Bar Quota Indicator**: Current model's quota percentage is now directly visible on the status bar.
- **Current-Model Reset Countdown**: The status bar countdown now tracks the reset time of the model you are currently using.
- **Status Bar Display Toggles**: Added toggle switches in the Settings panel for Context Usage, Quota Indicator, and Reset Countdown.
- **Polling Interval UI**: Modify the polling interval directly from the settings menu.

### Fixed
- **State Clean-up**: Fixed a minor timer leak by ensuring StatusBarManager properly disposes the reset countdown timer when the extension is deactivated.

## [1.10.3] - 2026-03-17

### Added

- **Status Bar Quota Summary**: Tooltip now includes per-model quota percentages with color indicators (🟢≥60% / 🟡≥40% / 🔴<40%), reset countdown per model, and plan/tier display (Markdown table layout).

- **Auto-Refresh User Status**: Model quotas and plan info automatically refresh every ~60 seconds. Data is persisted via `globalState` for instant display on reload.

### Contributors

- Follow-up to [PR #10](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/10) — these changes were committed after the original merge and need to be applied separately.

## [1.10.2] - 2026-03-17

### Fixed

- **Cross-Platform Workspace ID Hyphen Handling**: `buildExpectedWorkspaceId()` now replaces hyphens (`-`) with underscores (`_`) on **all platforms**, not just Windows. Previously, macOS and Linux users with hyphens in their project folder names (e.g., `my-project`, `schic-diff`) would experience workspace discovery matching the wrong LS process, causing stale data from a different workspace to be displayed.

### Tests

- Added cross-platform hyphen handling test in `discovery.test.ts`.
- Total test count: 38 (was 37 in v1.10.0).

### Contributors

- Thanks to [@FlorianHuo](https://github.com/FlorianHuo) for reporting and fixing this issue ([PR #12](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/12)).

## [1.10.1] - 2026-03-16

### Added

- **WebView Monitor Panel**: Click the status bar to open a full dashboard showing account info, Credits balance, model quotas, feature flags, team config, and Google AI credits — all from the existing `GetUserStatus` API (zero additional network calls).

- **Privacy Mask**: Shield button in the panel header masks name and email. State persists across refreshes.

- **Collapsible Sections**: Plan Limits, Feature Flags, Team Config, and Google AI Credits are hidden by default in collapsible sections. Open/close state persists.

- **Status Bar Quota Summary**: Tooltip now includes per-model quota percentages with color indicators.

### Changed

- **showDetails Command Now Opens WebView Panel**: Clicking the status bar or running `Show Context Window Details` now opens the WebView side panel instead of the QuickPick popup. The old `showDetailsPanel()` method is preserved but no longer the default entry point.

- **`models.ts` Interface Expansion**: `ModelConfig` extended with `quotaInfo`, `allowedTiers`, `tagTitle`, `mimeTypeCount` fields. Added `QuotaInfo`, `PlanLimits`, `TeamConfig`, `CreditInfo`, `UserStatusInfo`, `FullUserStatus` interfaces mapping the full `GetUserStatus` API response.

- **`tracker.ts` Added `fetchFullUserStatus()`**: Added `fetchFullUserStatus()` to fetch complete user status (account, quotas, feature flags) for the WebView panel. Original `fetchModelConfigs()` marked as `@deprecated`.

### Contributors

- Thanks to [@NightMin2002](https://github.com/NightMin2002) for contributing this feature ([PR #10](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/10)).

## [1.10.0] - 2026-03-15

### Added

- **Language Switching**: New command `Switch Display Language` allows users to choose between Chinese-only, English-only, or bilingual display mode. Preference is persisted via `globalState`. Accessible directly from the details panel (Settings section).

- **i18n Module**: Centralized translation system (`src/i18n.ts`) with `t(key)` and `tBi(en, zh)` helper functions. 80+ translation keys covering all user-facing strings.

### Changed

- **Claude 4.6 Context Limits Updated**: Both Claude Sonnet 4.6 (`MODEL_PLACEHOLDER_M35`) and Claude Opus 4.6 (`MODEL_PLACEHOLDER_M26`) context limits updated from 200K to **1M tokens**, reflecting the GA release on 2026-03-13.

### Refactored

- **Module Extraction**: Broke down the 838-line `tracker.ts` into focused modules:
  - `src/rpc-client.ts` — RPC communication layer
  - `src/models.ts` — Model configuration and display names (with i18n support)
  - `src/constants.ts` — All magic strings and numeric constants centralized
  - `src/i18n.ts` — Internationalization system

- **processSteps() Decomposition**: Extracted helper functions from the 240-line monolithic function.

- **Token Formatting Unified**: Merged duplicate logic between `formatTokenCount` and `formatContextLimit` into a single `formatTokenValue()`.

- **Magic Strings → Constants**: Extracted `CASCADE_RUN_STATUS_RUNNING`, `CORTEX_STEP_TYPE_*` and all numeric constants into `src/constants.ts`.

### Tests

- Added `src/tracker.test.ts` (16 tests) and `src/statusbar.test.ts` (11 tests).

- Added `__mocks__/vscode.ts` and `vitest.config.ts` for proper VS Code API mocking in unit tests.

- Total test count: 37 (was 10 in v1.9.0).

### Documentation

- **README.md & readme_CN.md Updated for v1.10.0**: Rewrote "Bilingual Interface" feature as "Language Switching" to reflect the new three-mode display (Chinese-only / English-only / bilingual). Updated Claude 4.6 context limits from 200K to 1M in the supported models table. Revised sub-agent switching note (no longer causes visible limit change). Added new "Commands" section listing all available commands. Version bumped to 1.10.0.

- **Technical Implementation Docs Updated**: Updated `docs/technical_implementation.md` module list to include newly extracted modules (`rpc-client.ts`, `models.ts`, `constants.ts`, `i18n.ts`). Corrected test count to 37 (3 test files).

## [1.9.0] - 2026-03-15

### Fixed (Critical)

- **Gemini 3 Flash Model ID Rename**: Gemini 3 Flash's internal model ID changed from `MODEL_PLACEHOLDER_M18` to `MODEL_PLACEHOLDER_M47` on the backend. Updated `DEFAULT_CONTEXT_LIMITS` and `modelDisplayNames` in `tracker.ts` to use M47 as the primary entry. `MODEL_PLACEHOLDER_M18` is preserved as a backward-compatible legacy alias so older trajectories still display correctly.

- **`package.json` Default Config**: Added `MODEL_PLACEHOLDER_M47` to the default `contextLimits` configuration object so new installations automatically recognize the updated model ID.

### Verified

- Confirmed via live LS probe (`GetUserStatus` RPC): M18 is absent from the server's `cascadeModelConfigData`, replaced by M47 with the same label "Gemini 3 Flash". All other model IDs (M37, M36, M35, M26, GPT-OSS 120B) remain unchanged.

### Notes

- The `GetUserStatus` API does not expose context window limits — they remain hardcoded in `DEFAULT_CONTEXT_LIMITS`. Gemini 3 Flash (M47) context limit remains 1,000,000 tokens.

## [1.8.0] - 2026-03-15

### Added
- **Priority 1b & 4 Fallbacks**: Added sophisticated trajectory selection fallbacks to handle "Idle" status and new conversations. Priority 1b detects running conversations that haven't registered a workspace URI yet (common in new chats), while Priority 4 falls back to the most recently modified trajectory in the workspace when all are idle. This ensures the context monitor stays active and accurate even between turns.

### Fixed
- **Windows Process Discovery Cache**: Added caching for `wmic` availability and optimized PowerShell commands to reduce polling overhead on Windows systems.

### Known Issues & Notes
- **Summarization Threshold**: Antigravity IDE has a hardcoded 7500 token "Summarization Threshold" for checkpoint summaries. This may lead to slight calculation discrepancies during long conversations. Reference: [Reddit Post](https://www.reddit.com/r/google_antigravity/comments/1q7zcag/heres_how_to_find_which_mcp_tools_are_leading_to/)
- **Dynamic Sub-Agent Switching**: When using Claude models, Antigravity may call Gemini 2.5 Flash Lite as a sub-agent for lightweight tasks. This causes the context limit to temporarily jump to 1M, returning to 200k when Claude resumes execution.

## [1.7.1] - 2026-03-14

### Fixed (Critical)

- **Windows Workspace ID Matching**: `buildExpectedWorkspaceId()` now correctly hex-encodes the drive-letter colon as `_3A_` and replaces hyphens with underscores on `win32`, matching the LS process's actual `--workspace_id` encoding. Previously, multi-workspace setups on Windows would connect to the wrong LS instance, causing "no conversation" or "idle" status.

- **Windows URI Normalization**: `normalizeUri()` now strips the leading `/` before Windows drive letters (e.g., `/c:/Users/...` → `c:/Users/...`) for semantically correct path comparison.

## [1.7.0] - 2026-03-14

### Added

- **Windows Platform Support**: Full Windows compatibility for process discovery. `filterLsProcessLines()` dynamically selects binary name (`language_server_windows` for Windows, `language_server_linux` for Linux, `language_server_macos` for macOS) based on `process.platform`. Process discovery uses `wmic.exe` (native executable, no PowerShell startup overhead) with PowerShell `Get-CimInstance` fallback for future Windows versions that may deprecate wmic. Port discovery uses `netstat -ano` (~25ms, fastest available option). New `extractPortFromNetstat()` parser exported for unit testing.

- **Windows Case-Insensitive Path Handling**: `normalizeUri()` in `tracker.ts` now applies `toLowerCase()` on both macOS (`darwin`) and Windows (`win32`), preserving case sensitivity only on Linux file systems.

### Verified

- Tested on Windows 10/11 (x64) with Antigravity installed. Confirmed `language_server_windows_x64.exe` process discovery with correct `csrf_token` and port extraction via `wmic` + `netstat`. All RPC endpoints (GetUnleashData, GetUserStatus, GetAllCascadeTrajectories) verified working over HTTPS.

## [1.6.0] - 2026-03-07

### Added

- **Linux Platform Support**: Full Linux compatibility for process discovery. `filterLsProcessLines()` dynamically selects binary name (`language_server_linux` for Linux, `language_server_macos` for macOS) based on `process.platform`. Supports both x64 (`language_server_linux_x64`) and ARM64 (`language_server_linux_arm`) architectures.

- **`ss` Fallback for Port Discovery**: New `findListeningPorts()` function prioritizes `lsof` and falls back to `ss -tlnp` on Linux if `lsof` is unavailable. Includes dedicated `extractPortFromSs()` parser.

- **Case-Sensitive Path Handling**: `normalizeUri()` in `tracker.ts` now conditionally applies `toLowerCase()` only on macOS (`process.platform === 'darwin'`), preserving case sensitivity on Linux file systems.

### Changed

- **README Restructure**: Split bilingual README into pure English `README.md` (default) and Chinese `readme_CN.md` with cross-links. Improved readability by eliminating mixed-language paragraphs.

### Verified

- Tested in Docker (Ubuntu 22.04 / ARM64) with Antigravity installed via APT. Confirmed `language_server_linux_arm` process discovery with correct `csrf_token` and `extension_server_port` extraction.

## [1.5.3] - 2026-02-22

### Fixed (Medium)

- **CR3-Fix2**: `discoverLanguageServer` workspace matching now delegates to the exported `extractWorkspaceId()` instead of duplicating the regex inline — eliminates regex drift risk between production code and tests

### Tests

- **CR3-Fix3**: Added `tests/extension.test.ts` (7 tests) covering polling race logic: `activate`/`deactivate` lifecycle, `disposed` guard, `isPolling` reentrance guard, `pollGeneration` orphan chain prevention, LS discovery failure recovery
- Total test count: 78 (was 57 in v1.5.2)

## [1.5.2] - 2026-02-22

### Fixed (Critical)

- **CR2-Fix1**: `schedulePoll` generation counter — `restartPolling()` increments `pollGeneration` so the old chain's `finally` block silently exits instead of creating orphan parallel timers

- **CR2-Fix3**: `probePort` now handles response-side stream errors via `res.on('error')` — previously could hang until timeout on TCP RST or half-broken connections

- **CR2-Fix4**: Extracted 6 parsing functions (`buildExpectedWorkspaceId`, `extractPid`, `extractCsrfToken`, `extractWorkspaceId`, `filterLsProcessLines`, `extractPort`) from `discoverLanguageServer()` as exports. Tests now import production code directly instead of reimplementing regex logic

### Fixed (Medium)

- **CR2-Fix2**: Status bar main text now appends `⚠️` when `hasGaps` is true — previously gaps warning was only visible in tooltip

- **CR2-Fix5**: `pollContextUsage` captures `cachedLsInfo` to local `lsInfo` snapshot at entry — concurrent refresh command setting `cachedLsInfo=null` can no longer cause null to be passed to downstream RPC calls

- **CR2-Fix6**: Batch step fetching now limited to `MAX_CONCURRENT_BATCHES=5` — prevents bursting hundreds of concurrent RPC calls on long conversations

- **CR2-Fix7**: `effectiveModel` priority chain: `generatorModel → checkpoint muModel → requestedModel`. Checkpoint's `modelUsage.model` now correctly overrides `generatorModel`

### Fixed (Minor)

- **CR2-Fix8**: `getContextLimit` clamps custom limits to minimum 1; `formatContextLimit` clamps input to minimum 0 — prevents negative/zero context limits from user configuration

### Tests

- Rewrote `discovery.test.ts` to import production parsing functions (16 tests)
- Added tests for negative/zero custom limits in `getContextLimit` and `formatContextLimit`
- Added test for checkpoint `modelUsage.model` priority in `processSteps`

## [1.5.1] - 2026-02-22

### Improved

- **Two-Layer Compression Detection**: Primary layer compares consecutive checkpoint `inputTokens` in `processSteps()` — drop > 5000 tokens flags compression. Immune to Undo false positives (checkpoint data immutable). Fallback layer: cross-poll `contextUsed` comparison with Undo exclusion guard (skips when `stepCount` decreases). Both layers feed `compressionPersistCounters` (3 poll cycles ~15s)

- **SYSTEM_PROMPT_OVERHEAD**: Updated from 2000 to 10,000 tokens based on real Antigravity LS measurement (~10K actual system prompt tokens)

## [1.4.1] - 2026-02-22

### Fixed (Critical)

- **CR-C2**: `probePort` in `discovery.ts` now supports `AbortSignal` for cancellation on extension deactivate; uses `settled` guard pattern to prevent double resolution

- **CR-C3**: Added `hasGaps` flag to `TokenUsageResult` and `ContextUsage` — when step batch fetching has gaps, UI shows "⚠️ Data may be incomplete" in tooltip and `[⚠️Gaps/缺失]` tag in QuickPick

### Fixed (Medium)

- **CR-M2**: Renamed `const MODEL_DISPLAY_NAMES` to `let modelDisplayNames` to accurately reflect runtime mutability via `updateModelDisplayNames()`

- **CR-M3**: `rpcCall` now uses `settled` flag with `safeResolve`/`safeReject` wrappers to prevent double reject from abort + error event overlap

- **CR-M5**: Polling interval now has `Math.max(1, ...)` lower bound — 0 or negative config values no longer cause excessive polling

### Improved

- **CR-m1**: `formatTokenCount` now displays `M` suffix for values ≥ 1,000,000 (e.g., `1.5M` instead of `1500k`) for better readability

- **CR-m5**: Added `discovery.test.ts` with 16 unit tests for parsing logic (workspace ID generation, PID/CSRF/port extraction, process line filtering)

## [1.4.0] - 2026-02-22

### Added

- **Content-Based Token Estimation**: Replaced fixed constants (`USER_INPUT_OVERHEAD=500`, `PLANNER_RESPONSE_ESTIMATE=800`) with character-based estimates from actual step text content (`userInput.userResponse`, `plannerResponse.response/thinking/toolCalls`). Fixed constants remain as fallback.

- **Dynamic Model Display Names**: Fetch model configurations from `GetUserStatus` API on LS connection to dynamically update display names. Hardcoded names preserved as fallback.

- **Retry Token Observation**: Checkpoint `retryInfos[].usage` token data is now logged for analysis (observation mode — not yet counted toward totals pending verification of double-counting risk).

### Fixed

- **CR-C1**: Added `isPolling` reentrance lock to prevent concurrent `pollContextUsage()` execution when RPC calls exceed the polling interval

- **CR-M2**: Fallback estimation formula (no checkpoint path) now uses accumulated `estimationOverhead` from content-based estimates instead of recalculating with fixed constants

- **CR-m1**: `escapeMarkdown` now escapes `<` and `>` to prevent MarkdownString HTML interpretation

- **CR-m2**: `formatTokenCount` guards against negative values with `Math.max(0, count)`

- **CR-m3**: `previousContextUsedMap` now cleaned up in `updateBaselines` — stale entries for disappeared trajectories are removed

- **CR-m6**: `selectionReason` context preserved through cascade selection → display logic, improving debug log quality

## [1.3.1] - 2026-02-21

### Fixed

- **C3 Fix**: Fixed `globalStepIdx` off-by-one bug in image generation detection — both stepType and model name checks now use the same step index, preventing duplicate counting

### Improved

- **Bilingual CHANGELOG**: All CHANGELOG entries now include both English and Chinese descriptions
- **README limitations**: Added documentation for known limitations (same-workspace multi-window, compression detection timing)

## [1.3.0] - 2026-02-21

### Fixed (Critical)

- **C2**: `contextUsed` now includes `outputTokens` from the last checkpoint — both input and output tokens count toward context window occupation

- **C3**: Added real compression detection via cross-poll comparison. When `contextUsed` drops between polls, tooltip shows before/after values with 🗜 indicator

### Fixed (Medium)

- **M1**: `globalStepIdx` now increments per step regardless of metadata presence, fixing potential image generation dedup index skew

- **M4**: `lastKnownModel` is now persisted to `workspaceState`, surviving extension restarts

- **M5**: README version synced to 1.3.0

- **M7**: Internal model context limits kept at 1M (no LS API available to query them dynamically)

### Improved

- **m5**: Added `escapeMarkdown` helper for tooltip content — special characters (`|`, `*`, `_`, etc.) no longer break MarkdownString rendering

- **m6**: QuickPick detail now uses newline-separated layout for better readability

- **Compression UX**: Tooltip distinguishes between "compressing" (>100%) and "compressed" (detected drop) states with different messages

### Cleaned

- Removed all old `.vsix` build artifacts from project root
- Removed empty file `0` from project root

## [1.2.0] - 2026-02-21

### Fixed (Critical)

- **C1**: Fixed `contextUsed` calculation — separated actual output tokens from estimation overhead (USER_INPUT_OVERHEAD, PLANNER_RESPONSE_ESTIMATE) to prevent potential double-counting

- **C2**: Fixed `totalOutputTokens` to only include actual output tokens (toolCallOutputTokens + checkpoint outputTokens), not estimation overhead

### Added

- **Image Generation Tracking**: Explicit detection of image generation steps (by step type and model name). Shows 📷 indicator in tooltip and QuickPick panel when detected.

- **Estimation Delta Display**: Tooltip now shows `estimatedDeltaSinceCheckpoint` when applicable, helping verify accuracy.

- **Output Tokens Display**: Tooltip now explicitly shows output token count separate from total context usage.

- **Exponential Backoff**: Polling backs off (5s → 10s → 20s → 60s) when LS discovery fails, resets on reconnect. Reduces CPU overhead when Antigravity is not running.

- **Manual Refresh Reset**: "Refresh" command now resets backoff state immediately.

### Changed

- **Probe Endpoint**: Switched from `GetUserStatus` to lightweight `GetUnleashData` for port probing (per openusage reference docs).

- **RPC Timeout**: `GetCascadeTrajectorySteps` now uses 30s timeout (was 10s) to handle large conversations.

- **Context Limits Description**: Settings now include model ID → display name mapping for user clarity.

- **README**: Added macOS-only platform note. Added image generation tracking and exponential backoff to features.

## [1.1.0] - 2026-02-21

### Fixed (Critical)

- Replaced ALL placeholder model IDs (`MODEL_PLACEHOLDER_M7`, `M8`, etc.) with real IDs discovered from live Antigravity LS (`MODEL_PLACEHOLDER_M37`, `M36`, `M18`, `MODEL_OPENAI_GPT_OSS_120B_MEDIUM`)

- Fixed duplicate Claude Sonnet 4.6 model mapping (`334` vs `MODEL_PLACEHOLDER_M35`)

- Undo/Rewind detection now catches stepCount **decrease** (not just increase), ensuring context usage immediately reflects undone steps

### Fixed (Medium)

- Context compression (>100%) now displays `~100% 🗜` with compression indicator instead of raw `>100%` value

- Tooltip clarifies that "Used" includes both input and output tokens (total context window occupation)

- Polling interval reduced from 15s to 5s for more responsive updates

- Status bar severity thresholds adjusted: critical at 95% (was 100%)

### Fixed (Minor)

- `.vscodeignore` now excludes debug scripts and temp files from packaged extension

- Bilingual improvements across all user-facing strings

- Default status bar background returns `undefined` (not a ThemeColor) for 'ok' state

## [1.0.2] - 2026-02-21

### Fixed

- Fixed bug where context usage displayed data from previous conversation after rewind

## [1.0.1] - 2026-02-21

### Fixed

- Minor stability improvements

## [1.0.0] - 2026-02-21

### Added

- Initial release with full context window monitoring
- Multi-window workspace isolation
- Bilingual UI (English + Simplified Chinese)
- Undo/Rewind support
  支持 Undo/Rewind
- Context compression awareness

## [0.4.6] - 2026-02-21

### Fixed

- Fixed an issue where context usage would incorrectly display data from a previous conversation after rewinding/clearing the current conversation to an empty state.

---

## Detailed v1.15.2+ Maintenance Notes

The detailed notes that used to live in `CHANGELOG-v2.md` are now imported here as maintenance detail, not as a second release index. `CHANGELOG.md` is the only canonical changelog.

### Imported detail: [1.16.4] UI polish, shadow checkpoint visibility, and safer catalog/pricing persistence — 2026-05-06

#### Added

- **Checkpoint shadow model visibility**:
  The status bar tooltip now shows the latest checkpoint's internal model in a short form such as `(M50)`. This is shown as diagnostic context only; the main model row still follows the user-selected model.

- **Tool catalog cleanup**:
  GM Data now has a collapsible tool catalog with smarter chip tooltips and a clear button. Clearing the catalog removes stale inventory entries only; tool ranking counts are not reset.

- **Shared empty-state styling**:
  `.empty-msg` is now available as a shared WebView empty-state style, including light-theme coverage.

#### Improved

- **Cost tab readability**:
  The cost analysis area uses clearer sub-sections, chip-style totals, blue tab coloring, and structured info bars for notes and billing disclaimers.

- **Pricing editor coverage**:
  The pricing editor shows called models first and appends built-in default pricing models that were not called yet. Saving now persists only existing custom rows or rows the user actually changed, so untouched default prices stay as built-ins.

- **Models tab layout**:
  Model info cards moved from a two-column grid to full-width rows with compact stats on the left and expandable details on the right. Narrow screens still stack the sections vertically.

- **Context Intelligence scrolling**:
  Context Intelligence scroll containers now contain overscroll inside the card/list instead of leaking wheel gestures to the whole WebView page.

#### Fixed

- **Shadow model pollution**:
  `CHECKPOINT` steps no longer overwrite the user-visible display model. They still provide token baselines and now flow separately through `checkpointModel`.

- **Empty `responseModel` pricing edge case**:
  Placeholder GM data with an empty `responseModel` no longer marks every built-in price as covered and no longer renders editable rows with `data-model=""`.

- **Tool catalog reload persistence**:
  Clearing the tool catalog now writes the cleared summary to both `gmTrackerState` and the file-backed `gmDetailedSummary`, preventing stale catalog entries from coming back after reload or reinstall.

#### Validation

- **Tests**: 49 passed (`npm test`)
- **TypeScript compile**: passed (`npm run compile`)
- **Package**: passed (`npm run package`)
- **Antigravity CLI probe**: packaged VSIX installed and activated in an isolated Antigravity profile

#### Files

- **Code changed**: `src/activity-panel.ts`, `src/extension.ts`, `src/gm/tracker.ts`, `src/pricing-panel.ts`, `src/statusbar.ts`, `src/tracker.ts`, `src/webview-panel.ts`, `src/webview-script.ts`, `src/webview-styles.ts`
- **Tests added**: `tests/pricing-panel.test.ts`, `tests/webview-script.test.ts`, `tests/tool-catalog-clear.test.ts`
- **Docs updated**: `README.md`, `readme_CN.md`, `CHANGELOG.md`, `docs/project_structure.md`, `docs/technical_implementation.md`; `CHANGELOG-v2.md` is now an old-link compatibility pointer

---

### Imported detail: [1.16.2] Settings 持久化存储统计精简 — 2026-04-29

#### 移除 / Removed

- **7 个冗余存储统计卡片 / 7 Redundant Storage Stat Cards**:

  Reviewed 9 storage stat cards in the Settings tab's \"Persistent Storage\" section. Reduced to 2 after removing duplicates and stats already shown in other tabs.

  |--------|---------|
  | GM Calls (Cycle) | GM 数据标签页 Dashboard Grid 已显示 |
  | Output Tokens | 同上 |
  | Archival Days | 与 Calendar Days 数据源完全相同（`dailyStore.totalDays`）|

#### 清理 / Cleanup

#### 统计 / Stats

- **Files changed**: 3 (`src/webview-settings-tab.ts`, `src/extension.ts`, `src/webview-panel.ts`)
- **Docs updated**: 1 (`docs/project_structure.md`)
- **TypeScript compile**: Zero errors

---

### Imported detail: 错误种类

#### 修复 / Fixed

- **错误种类

  Error types and tool catalog were stored per-account, showing inconsistent counts when switching accounts. Fix: read phase aggregates ALL account buckets; write phase merges into a single `__shared__` bucket. Legacy per-account data is automatically migrated on first rebuild.

- **"关于"标签图标深色主题不可见 / About Tab Icon Invisible in Dark Theme**:

  Fix: Added `fill="currentColor"` to the second `<path>` in the About tab button SVG icon.

#### 改进 / Improved

- **错误去重增强：目标 IP 归一化 / Enhanced Error Dedup: Destination IP Normalization**:

  New normalization rule for TCP destination `IP:port` in `normalizeErrorMessage()`. Connection errors to different backend IPs (e.g., `.22` vs `.57`) are now correctly collapsed into a single error type.

#### 统计 / Stats

- **Files changed**: 3 (`src/gm/tracker.ts`, `src/gm/summary.ts`, `src/webview-panel.ts`)
- **Docs updated**: 1 (`docs/project_structure.md`)
- **TypeScript compile**: Zero errors

---

### Imported detail: 新增"关于"标签页 + 移除 TopBar Chips — 2026-04-24

#### 新增 / Added

  New "About" tab at the end of the tab bar with feature navigation cards, GitHub info, tips, disclaimer, and language hints.

#### 移除 / Removed

- **TopBar Chips (GitHub**:

  Removed GitHub/Notice/Disclaimer chip dropdowns from topbar; content relocated to the About tab for permanent display.

#### 修复 / Fixed

- **浅色主题可见性 / Light Theme Visibility**:

  Fix: CSS variable overrides scoped to `.about-card-icon` for light theme; GitHub link button and info boxes use darker accent colors.

- **免责声明修订 / Disclaimer Revision**:

  Removed GM badge mention from disclaimer, updated context window range to 120K–160K, removed data source label from statusbar tooltip.

- **模型名暴露原始 ID / Raw Model ID Exposed in UI**:

  Fix: Apply `normalizeModelDisplayName()` to `modelBreakdown` keys in cost calculation and GM model cards. Display-only change; storage keys unchanged.

#### 清理 / Cleanup

- **TopBar Chips 死代码清理 / Dead Code Removal**:
  - `webview-styles.ts`: topbar-chips / info-chip / chip-dropdown / disclaimer-body / info-banner-link CSS + 浅色主题 overrides (~210行)

  Removed ~254 lines of dead CSS, JS, and i18n keys from the former topbar chips system.

#### 统计 / Stats

- **New file**: `src/webview-about-tab.ts` (About tab builder + styles)
- **Files changed**: 7 (`webview-panel.ts`, `webview-script.ts`, `webview-about-tab.ts`, `webview-styles.ts`, `statusbar.ts`, `i18n.ts`, `pricing-store.ts`, `activity-panel.ts`)
- **Dead code removed**: ~254 lines
- **TypeScript compile**: Zero errors

---

### Imported detail: Model DNA 会话隔离修复 — 2026-04-24

#### 修复 / Fixed

- **DNA 卡片跨会话污染 / Cross-session DNA Card Leakage**:

  Fixed DNA cards showing models from all sessions. Now filtered to current conversation's models only via `primaryModels` set.

- **上下文窗口数据跨会话取值 / Context Window Cross-session Data**:

  Fixed context window progress bar pulling data from all conversations instead of the current one.

---

### Imported detail: 报错统计修复 + Tooltip 跳跃修复 — 2026-04-23

#### 修复 / Fixed

- **报错统计跨账号污染 / Error Count Cross-Account Contamination**:

  Error count mixed in other accounts' historical errors. `retryErrorCodes` was correctly aggregated from `accountFilteredCalls`, but then unconditionally inflated by max-wins merge with persisted data. Fix: persisted data now used only as fallback when fresh data is zero (API not yet repopulated after restart), matching how totalCalls/totalCredits work.

- **Tooltip 鼠标离开时跳跃 / Tooltip Jump on Mouse Leave**:

  Two tooltip styles conflicted: global used `bottom` (upward) + transition, act-stat overrode to `top` (downward) only in `:hover`. On mouse leave, the hover override disappeared, tooltip jumped from bottom to top then faded out. Fix: override direction in base `::after` state so it's always consistent.

#### 统计 / Stats

- **Files changed**: 2 (`src/gm/tracker.ts`, `src/activity-panel.ts`)
- **TypeScript compile**: Zero errors

---

### Imported detail: Timeline 用户消息重复修复 — 2026-04-23

#### 修复 / Fixed

- **用户消息重复显示 / Duplicate User Messages in Timeline**:

  **双层根因 / Two-Layer Root Cause**:

  Duplicate user messages appeared in adjacent turns (e.g., same step #36 in Turn 3 and Turn 2). Two-layer fix: (1) stable dedup key using cascadeId+stepIndex instead of drifting timestamp, (2) stepIndex-based fallback for filtering step-source user events when text matching fails.

#### 统计 / Stats

- **Files changed**: 1 (`src/activity/tracker.ts`)
- **TypeScript compile**: Zero errors

---

### Imported detail: 成本标签页 UI 重构 — 2026-04-23

#### 重构 / Refactored

- **成本标签页 UI 重构 / Cost Tab UI Overhaul**:

  Merged "Cost Overview" and "Cost Breakdown" into a unified "Cost Analysis" panel, eliminating triple Grand Total display. CSS namespace unified from `prc-viz-*` / `prc-cost-*` to `cost-*`.

  |------|------|------|

- **重复函数清理 / Duplicate Function Cleanup**:

  Deduplicated three formatting functions into shared file-level `fmtUsd()` + `fmtTok()`.

#### 移除 / Removed

- `prc-viz-*` CSS（~90 行 highlight + bar chart 样式）
- `prc-cost-*` CSS（~90 行 card grid 样式）

#### 统计 / Stats

- **Files changed**: 1 (`src/pricing-panel.ts`)
- **Docs updated**: 2 (`docs/project_structure.md`, `CHANGELOG-v2.md`)
- **TypeScript compile**: Zero errors
- **Net lines**: ~-120
- **New CSS classes**: `cost-panel`, `cost-chips`, `cost-chip`, `cost-bar-*`, `cost-detail-*`, `cost-legend-*`, `cost-note`

---

### Imported detail: 会话标签页 UI 重构 — 2026-04-23

#### 重构 / Refactored

- **会话标签页 UI 全面重构 / Sessions Tab UI Overhaul**:

  Sessions tab visual design unified with GM Data panel. CSS namespace migrated from `history-*` to `ses-*`.

  |------|------|------|

- **会话行精简 / Session Row Simplification**:

  Removed calls, steps, credits, and model name chips from session rows (already shown in GM Data). Each row now shows: time range + storage tags only.

#### 新增 / Added

- **CSS Tooltip 系统 / CSS Tooltip System**:

  Pure CSS tooltip via `data-tooltip` attribute + `::after` pseudo-element. Instant display on hover (0.12s fade-in + scale micro-animation), no JS needed. Supports disabled state, light/dark theme, and focus-visible accessibility.

#### 移除 / Removed

- **`history-*` 死代码清理 / Dead CSS Cleanup**:

#### 统计 / Stats

- **Files changed**: 3 (`src/webview-chat-history-tab.ts`, `src/webview-styles.ts`, `src/webview-script.ts`)
- **Docs updated**: 2 (`docs/project_structure.md`, `CHANGELOG-v2.md`)
- **TypeScript compile**: Zero errors
- **CSS net**: ~-740 行旧 `history-*` + ~250 行新 `ses-*` + ~35 行 CSS tooltip = **净减 ~455 行 CSS**
- **New CSS classes**: `ses-shortcut`, `ses-toolbar`, `ses-search-wrap`, `ses-row`, `ses-badge`, `ses-chip`, `ses-act-btn`, `[data-tooltip]`

---

### Imported detail: Thinking Tokens 费用修复 — 2026-04-23

#### 修复 / Fixed

- **Thinking Tokens 费用双重计算 / Thinking Token Double-Counting Bug**:

  Fix: `outputTokens` includes `thinkingOutputTokens`, but the cost formula was using both `outputTokens × output_price` AND `thinkingTokens × thinking_price`, double-charging thinking. All 8 cost calculation sites now use `respOut = outputTokens - thinkingTokens` for the output cost.

- **月费用总计未包含待归档区 / Monthly Cost Missing Pending Archive**:

  Fix: Monthly cost now includes pending archive `estimatedCost` sum. All three cost display sections (overview, breakdown, monthly) unified.

#### 改进 / Improved

- **移除 Cache Write 费用显示 / Remove Cache Write Cost Display**:

  Removed cacheWrite cost from all UI surfaces since API never reports `cacheCreationTokens`. `ModelPricing` and `DEFAULT_PRICING` retain the field for future use.

#### 统计 / Stats

- **Files changed**: 5 (`src/pricing-store.ts`, `src/pricing-panel.ts`, `src/activity-panel.ts`, `src/gm/tracker.ts`, `src/webview-panel.ts`)
- **Docs updated**: 2 (`docs/project_structure.md`, `CHANGELOG-v2.md`)
- **TypeScript compile**: Zero errors

---

### Imported detail: Turn Header 气泡组重排 — 2026-04-23

#### 重构 / Refactored

- **Turn Header 气泡组重排 / Turn Header Chip Reordering**:

  Turn header chips reordered for right-alignment stability: stable elements anchor the right edge, occasional items grow leftward when present.

  |---|---|---|

- **事件行标签重排 / Event Row Tag Reordering**:

  Event row GM tags reordered (left→right): cache → in → out → ctx → credits. Context anchors the right edge, matching Turn headers.

#### 新增 / Added

- **上下文窗口气泡 / Context Window Chip**:

  New `seg-chip-ctx` (purple theme) showing the last reasoning event's context window size per turn.

#### 移除 / Removed

  Removed imprecise duration chip (depended on first/last event timestamp diff). Removed `durationSec` calculation from `buildSegmentStats()`.

  Removed `seg-chip-model` from Turn headers — model name already displayed per-event-row via `act-tl-model`.

#### 统计 / Stats

- **Files changed**: 1 (`src/activity-panel.ts`)
- **Docs updated**: 2 (`docs/project_structure.md`, `CHANGELOG-v2.md`)
- **TypeScript compile**: Zero errors

---

### Imported detail: 模型信息卡 UI 重构 — 2026-04-23

#### 重构 / Refactored

- **模型信息卡 UI 重构 / Model Info Card UI Overhaul**:

  Rewrites model info cards from `prc-dna-card` grid layout to `act-model-card` row-based layout, matching the GM Data tab's "Model Stats" visual style.

- **同名模型去重 / Same-Name Model Deduplication**:

  Deduplicates by normalized displayName after sorting. Entries with current GM data take priority; persisted-only duplicates are merged and discarded.

- **responseModel 智能隐藏 / Smart responseModel Suppression**:

  Hides `responseModel` when it's essentially the same as the card title after stripping punctuation/spaces.

- **Meta 信息条视觉升级 / Meta Bar Visual Enhancement**:

  `prc-dna-meta` → `prc-dna-meta-bar`: from plain text to a container with blue left border, subtle background, and rounded border for better visual hierarchy.

#### 统计 / Stats

- **Files changed**: 2 (`src/pricing-panel.ts`, `docs/project_structure.md`)
- **TypeScript compile**: Zero errors

---

### Imported detail: 日历模块 GM-only 清理 — 2026-04-23

#### 重构 / Refactored

- **日历模块 GM-only 清理 / Calendar Module GM-Only Cleanup**:

  **汇总网格清理 / Summary Grid Cleanup**:
  |------|------|------|

  **日详情面板清理 / Day Detail Panel Cleanup**:

  **死代码清理 / Dead Code Removal**:

  **highActivity 判断修正 / High Activity Detection Fix**:

#### 统计 / Stats

- **Files changed**: 2 (`src/webview-calendar-tab.ts`, `src/daily-store.ts`)
- **Docs updated**: 2 (`docs/project_structure.md`, `CHANGELOG-v2.md`)
- **TypeScript compile**: Zero errors
- **Net lines**: ~-155

---

### Imported detail: Credits 显示统一 — 2026-04-23

#### 重构 / Refactored

- **Credits 显示统一 (i18n) / Credits Display Unification**:

  |------|------|------|
  | Summary Bar 芯片 label | `Credits` | `tBi('Credits', '积分')` |
  | Summary Bar tooltip | `消耗的 credits` | `消耗的积分` |
  | Timeline 事件行 tag | `cr` | `tBi('credits', '积分')` |
  | Timeline segment header chip | `87.0 cr` | `87.0 credits |

#### 新增 / Added

- **积分调用次数 / Credit Call Count**:

- **对话分布账号贡献标注 / Per-Account Credit Annotation in Conversations**:

#### 移除 / Removed

- **Timeline 冗余模型气泡 / Timeline Redundant Model Chip**:

- **模型卡片冗余 responseModel footer / Model Card Redundant Footer Tag**:

#### 统计 / Stats

- **Files changed**: 4 (`src/activity-panel.ts`, `src/gm/types.ts`, `src/gm/tracker.ts`, `src/gm/summary.ts`)
- **TypeScript compile**: Zero errors
- **Net lines**: +38 -19

---

### Imported detail: GM Data 面板视觉精简 — 2026-04-23

#### 重构 / Refactored

- **GM Data 面板视觉精简 / GM Data Panel Visual Refinement**:

  |------|------|------|
  | Performance Baseline | 独立双列区块 | 移除（TTFT 数据已在 Model Cards 显示） |
  | Cache Efficiency | 独立双列区块 | 移除（Cache Hit Rate 已在 Model Cards 显示） |

- **时间线图例重设计 / Timeline Legend Redesign**:

  Legend replaced from large collapsible block to a compact `(?)` hover tooltip button in the section title bar.

- **检查点查看器移入 Timeline / Checkpoint Viewer Embedded in Timeline**:

  Checkpoint viewer moved from standalone section into the Timeline section header area.

- **对话分布卡片化重设计 / Conversation Cards Redesign**:

  |------|------|------|
  | 交互 | 无 | hover 微位移 + 完整 cascadeId tooltip |

#### 新增 / Added

- **对话标题解析 / Conversation Title Resolution**:

  Timeline title and conversation cards now resolve actual conversation titles from GM data.

#### 移除 / Removed

- Summary Bar `gmTag` 逻辑
- Timeline `GM xx%` 覆盖率 badge

#### 统计 / Stats

- **Files changed**: 2 (`src/activity-panel.ts`, `src/pricing-panel.ts`)
- **Docs updated**: 2 (`docs/project_structure.md`, `CHANGELOG-v2.md`)
- **TypeScript compile**: Zero errors
- **CSS net**: 删除 ~140 行旧 legend CSS，新增 ~100 行 tooltip CSS + ~90 行 conversation card CSS

#### 修复 / Fixed

- **错误详情展开/收缩交互修复 / Error Details Expand/Collapse Fix**:

  |---|------|------|------|

  Files changed: 2 (`src/activity-panel.ts`, `src/webview-script.ts`)

---

### Imported detail: GM-only Timeline 架构 — 2026-04-22

#### 重构 / Refactored

- **GM-only Timeline 架构 / GM-Only Timeline Architecture**:

  `injectGMData()` refactored from "GM annotates step events" to "GM replaces entire Timeline". All `step`/`estimated` events are purged and replaced by `gm_virtual` + `gm_user` events. Timeline no longer depends on Step API's `processedIndex`, immune to conversation rewind data loss.

- **Segment Header 轮次编号 / Turn Number Headers**:

  Segment headers changed from repeating user message preview to turn numbers (`第 N 轮` / `Turn N`). User message displayed once in the segment body only.

#### 修复 / Fixed

- **GM 最后一条调用丢失 / Last GM Call Missing**:

  `GMTracker.fetchAll()` skipped IDLE conversations. The last GM call might not have been captured during the final RUNNING poll; once IDLE, it was never re-fetched. Fix: new `_lastRunningStatus` Map tracks RUNNING→IDLE transition and forces one extra re-fetch.

- **Timeline 新步骤空白 / Timeline Blank on New Steps**:

  GM-only replacement deleted all step events, but `injectGMData()` only ran when `activityChanged || gmChanged`. Fix: now runs unconditionally whenever `lastGMSummary` exists.

- **GM Coverage Boundary 保护 / Coverage Boundary Protection**:

  Steps API is faster than GM API. Fix: compute `maxGMStep` per conversation, only remove step events within GM coverage range. Beyond-coverage step events are kept as temporary placeholders until GM catches up.

#### 新增 / Added

- **System 事件渲染 / System Event Rendering**:

  CHECKPOINT and Conversation History injections now create `category: 'system'` events with amber styling instead of being filtered out. EPHEMERAL still skipped.

- **卸载重装 Timeline Bootstrap / Reinstall Timeline Bootstrap**:

  `activate()` detects fresh install (no saved activity state) but existing file-backed GM summary, bootstrapping the timeline immediately. Text previews populate after the first poll cycle.

#### 移除 / Removed

- **展开功能 / Expand Feature**:

  Removed expandable full-text feature for both user messages and AI responses. Under GM-only architecture, expand has no useful content to show.

- **Estimated 事件 / Estimated Events**:

  Removed ~24 lines of estimated event creation from `processTrajectories()`. Cleaned up `estimated` branches from `buildMetaTags()` and `buildSegmentStats()`.

#### 统计 / Stats

- **Files changed**: 4 (`src/activity/tracker.ts`, `src/activity-panel.ts`, `src/extension.ts`, `src/gm/tracker.ts`)
- **Docs updated**: 2 (`docs/project_structure.md`, `CHANGELOG-v2.md`)
- **TypeScript compile**: Zero errors

---

### Imported detail: Step API 数据清除 — 2026-04-21

#### 🗑 Removed

- **Step API 不可信数据全面清除 / Step API Unreliable Data Purge**:
  Removed all Step API-based imprecise statistics from both the Activity panel and Calendar panel. Step API step details are limited to a ~500-step window, causing data loss in long conversations.

  **Activity 面板移除项 / Activity Panel**:

#### ✨ Added

- **GM 重试统计 / GM Retry Stats**:
  New red retry stat card showing `gm.totalRetryCount` with GM badge. Tooltip includes wasted token count.

#### 🎨 Styles

- **Dashboard Grid 布局 / Dashboard Grid Layout**:
  Summary Bar upgraded from loose flex-wrap cards to CSS Grid unified panel with 1px gap grid lines and outline-based rounded corners.

- **Tooltip 边缘适配 / Tooltip Edge Anchoring**:

- **模型卡片头部 / Model Card Headers**:

#### 📊 Stats

- **Files changed**: 3 (`src/activity-panel.ts`, `src/webview-calendar-tab.ts`, `docs/project_structure.md`)
- **Net change**: +57, −194 (net −137)
- **TypeScript compile**: Zero errors

---

### Imported detail: QuotaTracker 使用检测重构 — 2026-04-21

#### 🏗 Refactored

- **QuotaTracker 使用检测策略重构 / Usage Detection Overhaul**:
  Removed unreliable instant detect (elapsed time inference from `knownWindowMs`) and observation window (10-min resetTime stability check) strategies — both produced ghost sessions under 20% quantization. Replaced with GMTracker-assisted detection via new `usedModelIds` parameter. Removed unused `ELAPSED_THRESHOLD_MS` and `OBSERVATION_WINDOW_MS` constants.

- **QuotaTracker 按账号隔离 / Per-Account State Isolation**:
  `modelStates` key changed from `modelId` to `email:modelId`. Each account's tracking state is fully independent — switching accounts freezes the old state in the map without overwriting, resuming when switching back.

- **公共 `buildUsedModelIds()` / Shared Helper**:
  Extracted duplicated GMTracker call filtering logic into a shared function, used by both account snapshot `hasUsage` detection and QuotaTracker early tracking entry.

#### ✨ Added

- **QuotaSession 账号归属 / Session Account Attribution**:

- **追踪卡片账号标识 / Tracking Card Account Badge**:
  Both the Quota Tracking tab and Monitor tab session cards now show a blue account badge with user SVG icon displaying the email prefix.

#### ✨ Improved

- **追踪描述文案更新 / Tracking Description Update**:

#### 📊 Stats

- **Files changed**: 4 (`src/extension.ts`, `src/quota-tracker.ts`, `src/webview-history-tab.ts`, `src/webview-monitor-tab.ts`)
- **Docs updated**: 1 (`docs/project_structure.md`)
- **TypeScript compile**: Zero errors
- **Key architectural decision**: GMTracker call records as the definitive usage signal at frac=1.0, replacing unreliable time-based heuristics

---

### Imported detail: Timeline 统一化 — 2026-04-18

#### 🏗 Refactored

- **Timeline Unification — GM-Only Truth**:
  Replaced the dual Steps+GM event system with a single GM-driven timeline. All GM calls now generate virtual events covering the full conversation, not just the window-outside range. Steps API events with `stepIndex ≤ maxGMStep` are range-suppressed, eliminating all duplicates.

- **Right-Aligned Chip System — Two-Group Layout**:
  Split right-side metadata into two independent flex containers:

  | Group | CSS Class | Content | Alignment |
  |-------|-----------|---------|-----------|
  | **statusParts** | `.act-tl-gm-status` | retry, tools, TTFT, duration | 可选，左浮动 |

  **statusParts order** (right→left): `duration → TTFT → 🔧tools → retry`
  **tokenParts order** (fixed): `Ctx → input → output → cache → credits`

  This ensures token columns stay vertically aligned across all rows, regardless of whether retry/tools/TTFT are present.

#### ✨ Improved

- **Context Chip Regrouped**:
  Moved `上下文 138k` from `buildMetaTags` (separated, misaligned) into `tokenParts` as the first element (purple `.act-tl-gm-ctx` chip). Now vertically aligned with other token data.

- **TTFT Labeled**:
  Changed ambiguous `2.5s` to `TTFT 2.5s` to distinguish from step duration.

- **Retry Format**:
  Changed cryptic `r1` to human-readable `retry(1)` / `retry(1)⚠429`. Orange color for 429, red for other errors.

- **Turn Header Enhanced**:
  - Tools: `🔧N` count → `🔧16 工具` (accumulated from all calls)
  - Added summary retry chip: `retry(5)⚠429`
  - Tokens split: `15.2k tok` → `8.5k 输入 / 2.0k 输出`

- **GM-STRUCT/GM-TEXT Tags Removed**:
  Stripped redundant source tags from timeline rows — GM is now the only source.

#### 🐛 Fixed

- **Tool Name Extraction Bug**:
  `buildGMVirtualPreview` was extracting tool names from `aiSnippetsByStep` `🔧` markers, which are **historical tool results in context** (dozens of tool definitions), not the **current call's tool invocations**. Fixed by computing tool count from `stepIndices.length - 1` (non-reasoning steps).

- **Left-Side Tool Name Duplication**:
  When detail contained only tool names without `→` prefix, the left-side strip regex failed, showing raw tool names on both left and right. Fixed by always preserving the `→` prefix in `toolSuffix`.

- **`gmRetryHas429` Structural Detection**:
  Added `gmRetryHas429: boolean` to `StepEvent`, populated from `retryErrors` array. Retry badge color now determined by structure, not by scanning detail text.

#### 🎨 Styles

- **New CSS classes**:
  - `.act-tl-gm-status` — status chips container (flex, min-width 7em, right-justified)
  - `.act-tl-gm-ctx` — context window chip (purple: `#8b5cf6` light / `#a78bfa` dark)
  - `.act-tl-gm-retry429` — 429 rate-limit retry chip (orange)
  - `.seg-chip-retry` / `.seg-chip-retry429` — turn header retry chips

#### 📊 Stats

- **Files changed**: 5 (`src/activity-panel.ts`, `src/activity/tracker.ts`, `src/activity/helpers.ts`, `src/activity/types.ts`, `src/webview-styles.ts`)
- **TypeScript compile**: Zero errors
- **Key architectural decision**: GM data as single source of truth; Steps API events serve only as fallback for the latest uncovered steps

---

### Imported detail: GM 驱动活动分类 — 2026-04-18

#### 🚀 Enhanced

- **GM-Driven Activity Classification**:
  Replaced the blind `+N steps (estimated)` counters with precise GM-derived category counts.
  Each window-outside GM call is now classified into reasoning / toolCalls / errors / userInputs,
  feeding directly into `ModelActivityStats`. The status bar and activity panel now show real
  numbers instead of zeros for long conversations that exceed the ~500 Steps API window.

- **Timeline Retry / 429 Display**:
  Virtual GM timeline events now show retry and rate-limit information inline:
  `⚠️2×retry(429)` for rate-limited calls, `🔄1×retry` for other retries.

#### 🐛 Fixed

- **Retry Count Inflation**:
  `retryInfos` array always includes the successful attempt as its last entry (no error).
  The parser now only counts entries with actual error messages as retries, fixing the bug
  where every GM call showed `retries=1` even without any failures.

- **Category Counter Inflation**:
  `_normalizeModelState()` was stripping `categoriesByModel` from `_windowOutsideAttribution`
  on every poll, causing the reconciliation to skip reversal of old categories and add full
  new categories each cycle — inflating reasoning/toolCalls/userInputs indefinitely.
  Fixed by preserving `categoriesByModel` during normalization.

#### 📊 Stats

- **Files changed**: 3 (`src/gm/parser.ts`, `src/activity/tracker.ts`, `src/extension.ts`)
- **TypeScript compile**: Zero errors
- **Key insight**: `retryInfos` always contains N+1 entries (N failures + 1 success)

---

### Imported detail: GM 模块化拆分 — 2026-04-18

#### 🏗 Refactored

- **GM Module Modularization**:
  Split `gm-tracker.ts` (1728 lines) into 5 focused sub-modules under `src/gm/`:

  | Module | Lines | Responsibility |
  |--------|:-----:|----------------|
  | `tracker.ts` | ~500 | GMTracker 类核心 |
  | `index.ts` | ~50 | barrel re-export |

  Original `gm-tracker.ts` reduced to a ~40-line backward-compatible re-export shim.
  All 12 external import sites (`import { ... } from './gm-tracker'`) work unchanged.

- **Interrupted Call Detection**:
  GM timeline rows for interrupted/cancelled calls (0 tokens in + 0 tokens out) now show `⚡ 已中断` instead of falling back to user message bubble or generic "GM 调用".

- **User Message Fallback Removed**:
  GM rows no longer echo the user's input text as a fallback preview. GM rows should only display AI behavior (responses, tool calls, or status).

- **Activity Module Modularization**:
  Split `activity-tracker.ts` (2718 lines) into 3 focused sub-modules under `src/activity/`:

  | Module | Lines | Responsibility |
  |--------|:-----:|----------------|
  | `tracker.ts` | ~2260 | ActivityTracker 类核心 |
  | `index.ts` | ~45 | barrel re-export |

  Original `activity-tracker.ts` reduced to a ~40-line backward-compatible re-export shim.
  All 4 external import sites (`import { ... } from './activity-tracker'`) work unchanged.

#### 📊 Stats

- **Files changed**: 4 (`gm-tracker.ts`, `activity-tracker.ts`, `docs/project_structure.md`, `CHANGELOG-v2.md`)
- **Files created**: 9 (`src/gm/{types,parser,summary,tracker,index}.ts`, `src/activity/{types,helpers,tracker,index}.ts`)
- **TypeScript compile**: Zero errors
- **Net LOC**: ~80 (2 re-export shims) replaces ~4446 (2 monoliths) — zero logic change

---

### Imported detail: AI 回复逐步提取 — 2026-04-18

#### 🔬 Breakthrough

- **Per-Step AI Response Extraction**:
  Discovered that `GetCascadeTrajectory` endpoint's embedded GM data contains `messagePrompts` with complete conversation history, where each SYSTEM message carries a `stepIdx` field. Built a `stepIdx → AI snippet` mapping system that enables each GM call to display its **own** AI response text or tool calls, rather than sharing identical previews.

  **Data Pipeline**:
  ```
  GetCascadeTrajectory → embedded GM → messagePrompts (array[180+])
    → SYSTEM messages with { stepIdx, prompt, toolCalls }
    → extractAISnippetsByStep() → Record<stepIdx, snippet>
    → maybeEnrichCallsFromTrajectory() broadcasts to ALL calls
    → buildGMVirtualPreview() lookups by call.stepIndices
  ```

#### ✨ Improved

- **GM Timeline Row Previews**:
  - AI text responses now show actual response content (e.g. "OK！", "读完了！v1.15.2...")
  - Tool-call-only steps show `🔧 view_file` instead of generic "GM 调用"
  - Combined steps show text + tool badge: `好的，让我看...  🔧grep_search`
  - Eliminated duplicate metrics in detail text (tokens/TTFT already shown as right-side chips)

- **Data Model Upgrade**:
  `GMCallEntry.lastAISnippet: string` → `GMCallEntry.aiSnippetsByStep: Record<number, string>` — from single shared string to per-step indexed map, solving the "all rows show same text" problem.

#### 🔧 Tools

- **`gm-live-watcher.ts` v3**: Real-time GM call monitor with dual-endpoint cross-validation (`GetCascadeTrajectoryGeneratorMetadata` vs `GetCascadeTrajectory`). Displays per-call AI response (📝), thinking preview (🧠), and tool invocations (🔧). Key diagnostic tool for validating data pipeline changes.

#### 📊 Stats

- **Files changed**: 3 (`gm-tracker.ts`, `activity-tracker.ts`, `diag-scripts/deep-dive/gm-live-watcher.ts`)
- **TypeScript compile**: Zero errors
- **Key discovery**: `GetCascadeTrajectoryGeneratorMetadata` has NO messagePrompts; only `GetCascadeTrajectory` embedded GM has them

---
