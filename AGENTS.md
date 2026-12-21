# Anticlaudex (Antigravity Context Window Monitor) · Agent installation guide

[English](#english) · [GitHub Releases](https://github.com/Chifth/Anticlaudex/releases) · [Open VSX](https://open-vsx.org/extension/chifty/anticlaudex)

## English

> Read `AGENTS.md` in `https://github.com/Chifth/Anticlaudex` and install or upgrade Anticlaudex for my Antigravity App or IDE.

### Safety boundaries

1. Never patch `app.asar`, `Info.plist`, `language_server`, `agy` or any host binary. Never re-sign Antigravity. Use the official Sidecar directory or an IDE VSIX.
2. **NEVER kill or force-quit Antigravity App or IDE.** Never run `kill`, `pkill`, `killall`, `taskkill`, `Stop-Process` or a script to quit the host. An active chat and unsaved work can be lost. Guide the user through a safe reload.
3. Fetch release assets only from this repository over HTTPS 443 on `github.com`, `api.github.com`, `objects.githubusercontent.com` or `release-assets.githubusercontent.com`. Use `install-app-plugin.mjs` for the App. Stop if repository, tag, asset, `SHA256SUMS.txt` or extraction checks fail. Verify a downloaded VSIX against the same release’s manifest before installing it.
4. **Never overwrite `~/.gemini/config/config.json` by hand.** Use the v2 installer’s official `agy plugin enable antigravity-context-monitor` path. If unavailable or unsuccessful, leave configuration untouched and ask the user to enable it in Customizations.
5. The installer, Sidecar, IDE extension and CLI status line use Node built-ins at runtime. Use system Node, bundled `agy-node` or an Antigravity Electron helper with `ELECTRON_RUN_AS_NODE=1`. Only source builds require development dependencies.

### Choose the requested source

Before switching versions, preserve the previous package and a [consistent copy of the local state and shards](docs/architecture.md#backup). Keep App and IDE on compatible builds. Replacing the package alone cannot restore the data.

- **Published 2.0.1** — download from [GitHub Releases](https://github.com/Chifth/Anticlaudex/releases) once the tag and release assets are available. From a trusted v2 checkout, use `node scripts/install-app-plugin.mjs --from-github --version 2.0.1`. Unpinned `--upgrade` and `--from-github` select a published GitHub Release. Never substitute these for a requested local build.
- **Local v2 build** — use the [build and install commands](#local). If the local artifact is absent or invalid, stop. The App installs into `~/.gemini/config/plugins/antigravity-context-monitor`.
- **IDE only when requested** — use the [VSIX steps](#ide). Keep optional overlays, launchers and CLI settings unchanged unless requested.

### Verify the running plugin

Run `node scripts/install-app-plugin.mjs --status --json` before and after from the trusted checkout. Use `--check-remote` only for a GitHub comparison. Keep paths, account data and raw status local.

- Check `appPlugin.installed` and `appPlugin.enabled`, then match `version` and `buildId` to the selected App package. Cross-check `agy plugin list --json` when available.
- Require `sidecar.processActive`, `healthResponsive` and matching `runningVersion` and `runningBuildId`. If `reloadRequired` is true or health is missing, report the difference and guide the user to [Antigravity Context Monitor](customization://antigravity-context-monitor) → **Off → On**. Recheck status. A false reload flag alone cannot prove readiness.
- Only for a responsive Sidecar, offer [Context Monitor](sidecar://antigravity-context-monitor/context_monitor/) or **+** for the narrow pane. **Plugins → Context Monitor** opens the wide panel. Use the shield before sharing. Check the selected path before editing a single Global Rules file.

<a id="bootstrap"></a>

## Release install for App 2.0.1

**Use only after the `v2.0.1` tag and release assets are published on [GitHub Releases](https://github.com/Chifth/Anticlaudex/releases).** Back up your state first, then run from a trusted checkout or download `install-app-plugin.mjs` from the verified release tag:

```sh
node scripts/install-app-plugin.mjs --status --json
node scripts/install-app-plugin.mjs --from-github --version 2.0.1
node scripts/install-app-plugin.mjs --status --json
```

<a id="local"></a>

## Local build

Use [the project Node version](package.json) and a trusted checkout. Run each command only if the previous one succeeds. For an already verified App build, start at the install command after checking the current status.

```sh
node scripts/install-app-plugin.mjs --status --json
npm ci
npm run build:bundles
node scripts/package-app-plugin.mjs --app-only
node scripts/install-app-plugin.mjs --install --local-dir dist/antigravity-context-monitor-app --no-remote-fallback
node scripts/install-app-plugin.mjs --status --json
```

<a id="ide"></a>

## Antigravity IDE · VSIX

For a local build, use `npm ci`, `npm run package` and `node scripts/package-app-plugin.mjs --require-all` from the same checkout. Check `dist/SHA256SUMS.txt`. For a published VSIX, download it and `SHA256SUMS.txt` from the same release. Compare the exact filename and SHA-256 using `shasum -a 256` (macOS), `sha256sum` (Ubuntu) or `Get-FileHash -Algorithm SHA256` (PowerShell). Run the command in the verified package directory.

```sh
antigravity-ide --install-extension anticlaudex-2.0.1.vsix --force
```

Save work and ask the user to run **Developer: Reload Window**. Open **Show Context Window Details** with `Cmd+Alt+M` on macOS or `Ctrl+Alt+M` on Windows/Linux. Verify the version under **ⓘ About**.

## Optional actions

- [CLI status line](docs/telemetry-and-pricing.md#cli) — `agy-statusline.mjs` reads stdin only.
- [CDP launcher](docs/cdp-overlays.md) — Never enable automatically. The macOS dialog defaults to **Cancel**. Only the user may quit the App for a relaunch.
- `node scripts/install-app-plugin.mjs --uninstall` removes the App plugin when explicitly requested.
