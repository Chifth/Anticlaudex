# Changelog

[1.18.4 and earlier](docs/CHANGELOG_ARCHIVE.md)

## [2.0.2] - 2026-12-29

[Release notes](docs/releases/2.0.2.md#english)

- **Non-blocking Worker Thread storage & provider scanning.** Moved `telemetry-v2` disk verification, projection, write publication, generation retirement, and Claude Code / Codex JSONL scanning off the Extension Host thread into dedicated worker threads (`storage-worker` and `ScanQueue`), eliminating Extension Host freezes during edits and Git operations.
- **O(1) checkpointed receipt chain & compact archive.** Added HMAC-sealed dual checkpoints (`checkpoint-a.json` / `checkpoint-b.json`), segmented gzip receipt archives (`receipts-archive/*.ndjson.gz`), compact range-based `gc-retirements.json` v2, warm `Generation` cache + shard-diff IPC, and `scripts/rehydrate-receipts.mjs` rollback support.
- **Bounded projection LRU cache & narrow-panel responsive fix.** Added a 48 MB / 4096-entry worker LRU cache for deterministic conversation projections and fixed narrow-panel (`<= 360px`) masthead provider filter overflow.

## [2.0.1] - 2026-12-20

[Release notes](docs/releases/2.0.1.md#english)

- **Cross-AI Plans & Sessions Orchestrator.** A new Plans section in the Sessions tab (command **Anticlaudex: Open Cross-AI Plans & Sessions Orchestrator**) reads Markdown roadmap and plan files from `.agents/plans` (or `anticlaudex.plans.dir`). Track status, tick checklist items, assign planner / implementer / reviewer roles across Claude Code, Antigravity and Codex, link AI sessions, create new plans, and copy scoped handoff prompts (`plan`, `implement`, `review`, `fix`) with secrets redacted and a quota-aware provider recommendation. Default roles are configurable (`anticlaudex.plans.default*`). Detected `claude`, `agy` and `codex` CLIs are shown, and the opt-in headless CLI runner (`anticlaudex.plans.cliRunnerEnabled`, off by default) only previews commands for now.
  - Edits are refused and the list refreshes when the plan file changed on disk since it was shown; checklist items are matched by text. The `sessions:` front matter is preserved in block and inline form.
  - `anticlaudex.plans.dir` and the default roles apply to the list and to every action in both the IDE and the App. **+ Plan** picks the next free number and reports a failure.
  - CLI detection runs only while the plans folder exists and is in use, at most every 10 minutes, and resolves Windows npm `.cmd` shims without a shell.
  - The privacy shield masks plan titles, file names and checklist items and disables plan actions while it is on. The panel no longer receives absolute plan paths.
- **Opt-in Claude Code limit refresh.** Claude Code's IDE extension refreshes its cached 5h/7d limits only when you open *View usage*. A new, default-off option polls `https://api.anthropic.com/api/oauth/usage` every 2 minutes with Claude Code's local OAuth access token, after a consent dialog that explains the risks (Settings → External Providers, or **Auto-refresh…** on the Overview Claude Code card). The token is read-only, never stored or refreshed, and only sent to `api.anthropic.com`. Not available on macOS.
- **Stale quota indicator.** Claude Code and Codex quota readings older than 10 minutes are marked with `~` and a grey dot in the status bar and tooltip, and the Overview card shows how old the limits are.
- **English only.** The interface always uses English; the language setting and the **Switch Language** command are removed. Removed the Chinese README, `docs/zh/` and the Chinese sections of the guides, release notes and setting descriptions.

## [2.0.0]

[GitHub Releases](https://github.com/Chifth/Anticlaudex/releases) lists published versions and dates (VSIX builds are also published to [Open VSX](https://open-vsx.org/extension/chifty/anticlaudex)).

[Release notes](docs/releases/2.0.0.md#english) · [Upgrade and rollback](docs/architecture.md#backup)

- **Multi-Provider Support (Anticlaudex).** Added Claude Code (`~/.claude`) and ChatGPT/Codex (`~/.codex`) scanners, unified status bar indicators, 1-click Claude `statusLine` bridge, and cross-AI context transfer.
- **Automated Releases & In-App Updater.** Added GitHub Actions CI & tag-triggered Open VSX / GitHub Release publishing plus periodic 6-hour update checks with SHA-256 verification and IDE **Update & Reload** / Sidecar **Upgrade Now** actions.
- **App and IDE** share seven tabs. Trace a time range from Overview to Requests or Sessions, compare context history with a call, and inspect the daily ledger separately. Local history can span accounts.
- **Storage** separates the state file from history shards, combines idle timestamp updates ([#94](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/94)), reads eligible live SQLite databases in place ([#95](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/95)), and bounds stalled snapshot reads. Keep the state file and the entire `telemetry-v2/` directory together.
- **Display** adds a privacy shield, 36 palettes and custom colors. App panels pause independently. IDE status readings follow the selected conversation. App overlays prioritize current metrics when space is tight.

## [1.18.5] - 2026-12-09

[Release notes](docs/releases/1.18.5.md)

- **#90** Remote-SSH overlay actions and focus via CDP binding
- **#91** Optional panel hover cards with on-demand help
- **#92** Session compaction counts in Overview and the optional Composer Ring
