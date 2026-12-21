# Verifying a v2 build

[Installation](../../AGENTS.md#english) · [Backup](../architecture.md#backup)

This is a checklist. Record results per commit, build ID, platform, runtime and host version. Keep synthetic checks, packaged artifact checks and live host observations separate. Mark skipped or unavailable checks explicitly. Never publish raw logs containing local paths, accounts or conversations.

## Local checks

Use a disposable full Git checkout with a supported [Node version](../../package.json). Run each step only after the previous step succeeds. Packaging rebuilds bundles. `--require-all` produces a manifest for the App ZIP, App tarball and IDE VSIX together.

The distribution check reads the v1.18.5 installer from Git history for backward compatibility. In a shallow clone, fetch the v1.18.5 tag and its objects first. A source ZIP alone lacks that history.

```sh
npm ci
npm run typecheck
npm run typecheck:client
npm run typecheck:tests
npm run build:bundles
npm run gate:ast
npm run gate:tos
npm run test:all
npm run package
node scripts/package-app-plugin.mjs --require-all
npm run test:dist
```

Where the official CLI is installed, run `agy plugin validate --strict --json dist/antigravity-context-monitor-app`. Compare the ZIP, tarball and VSIX SHA-256 values to `dist/SHA256SUMS.txt`. A local App-only build does not validate the VSIX. [Browser fixtures](../../tests/e2e) use synthetic data. Static checks only establish the rules they inspect.

## Runtime evidence

The optional [manifest verifier](../../scripts/verify-v2-gate-manifest.mjs) checks one full native run (`lane`) or the three native systems together (`matrix`). This replaces the old phase reports. To collect evidence, run the commands below in place of `npm run test:all` after a clean build. Use an empty output directory outside the repository. Install or locate a compatible browser and `agent-browser` before the dashboard run. Use `ACM_GATE_CHROMIUM` to select a local browser.

On macOS or Ubuntu, start a fresh run in a shell.

```sh
export ACM_GATE_RUN_ID="$(node -p 'require("node:crypto").randomUUID()')"
REPORTS="$(mktemp -d)"
```

On Windows, use PowerShell.

```powershell
$env:ACM_GATE_RUN_ID = [guid]::NewGuid().ToString()
$REPORTS = (New-Item -ItemType Directory -Path (Join-Path $env:TEMP $env:ACM_GATE_RUN_ID)).FullName
$ACM_GATE_RUN_ID = $env:ACM_GATE_RUN_ID
```

```sh
npm test -- --reporter=default --reporter=./scripts/vitest-assertion-reporter.mjs --outputFile="$REPORTS/vitest-unit.json"
npm run test:integration -- --reporter=default --reporter=./scripts/vitest-assertion-reporter.mjs --outputFile="$REPORTS/vitest-integration.json"
node scripts/run-browser-e2e-gate.mjs --run-id "$ACM_GATE_RUN_ID" --output "$REPORTS/browser-e2e.json"
node scripts/verify-v2-gate-manifest.mjs --scope lane --run-id "$ACM_GATE_RUN_ID" --reports-dir "$REPORTS"
```

For `--scope matrix`, share one fresh run ID and byte-identical source inputs across all jobs. Put their respective reports in `darwin/`, `linux/` and `win32/` under a common reports directory and pass that parent to the verifier. Each job may set a distinct `ACM_GATE_JOB_ID`. Never copy one platform’s reports into another. A passing manifest covers the automated checks only.

Vitest requires at least one assertion in each passing test. The report records observed `assertionCalls`. The AST check finds incomplete `expect` chains and disabled tests. The browser runner counts its own checks. The verifier rejects missing suites, undeclared skips, duplicated cases, stale reports and input changes. A platform-specific skip leaves that behavior unverified on that system.

## Regression checks

- **Storage** — Seed a disposable v1 state with large workspace snapshots, migrate and warm up. Repeat identical and timestamp-only account updates, advancing `lastSeen` by 15 seconds over two minutes. Count state and shard writes separately from process-wide I/O. Change quota, restart and verify data. Race a timestamp update with a second writer’s quota change, switch or removal.
- **SQLite** — Use temporary databases with rows in the main file and a live WAL. Check both scanner paths for current rows, bytes copied, invalidation after a commit, missing shared memory, concurrent writes and budget limits. Leave user databases alone.
- **History** — Seed a session with model A on one day and model B on another. Check combined filters, undated legacy calls, repeated step identifiers, local midnight and return navigation. Verify partial pricing, pending history and unavailable exports.
- **Privacy and settings** — Use synthetic names. Toggle the shield before a delayed refresh, then check visible labels, accessible names, tooltips and details. Use disposable rules files for conflicts, blank saves and changed paths.

## Optional native IDE test

After packaging and generating `dist/SHA256SUMS.txt`, run `npm run test:ide` on a desktop with Antigravity IDE installed. This separate [smoke test](../../tests/installed-ide-ui.cjs) opens a dedicated IDE test window. It checks the VSIX checksum and compares the installed extension with `dist-stage/ide/extension.js`. It uses a temporary home, user data directory and extensions directory. The test host verifies activation and command registration, opens Overview, refreshes and opens Requests, checking that the panel is reused.

| OS | Executable |
| --- | --- |
| macOS, Ubuntu / Linux | Use `antigravity-ide` on `PATH` or set `ACM_IDE_CLI` to the CLI executable path. |
| Windows | Set `ACM_IDE_CLI` to the absolute path of the IDE’s `.exe`. |

This flow passed on macOS during 2.0 development. It checks native commands and panel reuse. Verify rendered data, live conversations, other platforms and the App separately.

## Native hosts

Repeat with the same verified artifacts on Windows, macOS and Ubuntu. Record each App and IDE result independently. Only exercise optional integrations with permission.

| Surface | What to verify |
| --- | --- |
| App | Installed and running build IDs, enabled plugin, responsive Sidecar, both **+** and **Plugins**, independent pause and manual refresh. |
| IDE | Activation after reload, status bar, hover, keyboard shortcut, detail panel, switching windows and pinned sessions. |
| Both | Seven tabs, **ⓘ About**, empty and populated views, unavailable data, narrow and wide layouts, keyboard, locale, high contrast and saved preferences after restart. |
| Optional | CLI stdin boundaries, authorized App overlays, Remote-SSH focus and graceful fallback. |

Use [the product guide](../../PRODUCT.md) for navigation, and check hover help, overlay actions and compaction counts (the 1.18.5 regressions) on every build. Earlier host observations do not verify a new build.
