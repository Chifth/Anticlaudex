# Anticlaudex

**Antigravity, Claude Code and Codex usage monitor** (v2.0.1) — a unified IDE status bar, hover tooltip, and analytics dashboard for monitoring **Gemini (Antigravity)**, **Claude (Claude Code)**, and **ChatGPT (Codex CLI)** side by side, plus a **cross-AI plans orchestrator** that hands work between them.

Track active context window headroom, session & daily token cost, cache efficiency, and 5-hour / weekly (7-day) quota reset timers without leaving your editor.

![Anticlaudex multi-provider Overview showing Antigravity Gemini, Antigravity Claude, Codex, and Claude Code cards, 7-day request activity, and quota pools](docs/images/en/v2-overview.png)

![Anticlaudex Usage & Cost dashboard and live multi-provider IDE status bar](docs/images/en/v2-usage-cost.png)

---

## Supported Providers

| Provider | What is monitored | Setup |
| --- | --- | --- |
| **Antigravity (Gemini)** | Live conversation context window, step activity timeline, Swarm worker focus, prompt cache hit rate, model quota pools & reset timers, daily cost ledger | Automatic when running inside Antigravity IDE or Antigravity App |
| **Claude Code (`~/.claude`)** | Session JSONL transcripts (`input`, `output`, `cache_read`, `cache_creation`), context window %, estimated API cost, and **5h / 7d rate-limit windows** | Auto-detected from `~/.claude`. Limits come from Claude Code's own usage cache, the **1-click `statusLine` Bridge** (terminal CLI), or the opt-in **Auto-refresh via Anthropic API** (IDE extension) |
| **ChatGPT / Codex (`~/.codex`)** | Session rollout JSONL logs, token breakdown, reasoning tokens, primary **5h** & secondary **7d** quota limits, reset timers, and plan tier | Auto-detected automatically from `~/.codex` |

---

## Key Features

### 1. Per-Provider Status Bar & Rich Hover Tooltips
- Dedicated status bar items for **Antigravity (Gemini)**, **Claude Code**, and **ChatGPT / Codex**, each showing its provider badge, active context window or remaining quota percentage, and live reset countdown.
- Rich hover tooltips with visual quota progress bars, reset times, session cost, cache reuse metrics, and one-click links to open **Anticlaudex** details or launch the **Provider Setup Wizard**.

### 2. Multi-Provider Dashboard (`All | Antigravity | Claude Code | Codex`)
Filter every major view across **Overview**, **Requests**, **Sessions**, **Context**, **Usage & Cost**, and **Quotas** by a single provider or view everything combined:
- **Overview** — Active conversation context meter, multi-day activity chart, and model quota pool cards.
- **Context** — Detailed token partition breakdown (`chat`, `skills`, `rules`, `tool results`, `tool calls`, `system`, `thinking`) and prompt cache health scorecard.
- **Requests & Sessions** — Per-call and per-session token, duration, and cost ledger with local history search.
- **Usage & Cost** — Daily expenditure ledger, model pricing breakdown, and cache savings estimates.
- **Quotas** — Side-by-side 5-hour and weekly reset windows, runway forecasts, and Antigravity model pools.

### 3. Seamless 1-Click Provider Connection
No manual JSON editing required:
- Click **Connect Claude 5h/7d Bridge** directly inside **Overview**, **Quotas**, **Settings**, or the Status Bar hover tooltip to install a lightweight read-only Node statusLine helper (`~/.claude/anticlaudex-statusline-bridge.mjs`). Existing `~/.claude/settings.json` keys are preserved and backups are created automatically.
- Run **Anticlaudex: Configure Claude Code & Codex Providers** (`anticlaudex.configureProviders`) from the Command Palette or **Setup Wizard…** button to toggle providers or browse custom `~/.claude` / `~/.codex` folders.

### 4. Cross-AI Plans & Sessions Orchestrator
Coordinate one task across Claude Code, Antigravity and Codex from the **Sessions** tab (or **Anticlaudex: Open Cross-AI Plans & Sessions Orchestrator**):
- Reads Markdown roadmap and plan files from `.agents/plans` (configurable with `anticlaudex.plans.dir`) — status, checklists, parent / child tasks and linked AI sessions.
- Assign **planner**, **implementer** and **reviewer** roles per plan (defaults in `anticlaudex.plans.default*`), update status, tick checklist items and create new plans without leaving the panel.
- Copy scoped handoff prompts (`plan`, `implement`, `review`, `fix`) with secrets redacted, and get a quota-aware recommendation of which provider has the most headroom.
- Detects installed `claude`, `agy` and `codex` CLIs. The headless CLI runner is opt-in (`anticlaudex.plans.cliRunnerEnabled`, off by default) and currently only previews commands.

### 5. Fresh Claude Code Limits (opt-in)
The Claude Code IDE extension refreshes its cached 5h / 7d limits only when you open *View usage*, and the `statusLine` bridge runs only in the terminal CLI. Readings older than 10 minutes are marked stale (`~` and a grey dot).
- **Auto-refresh via Anthropic API** (**Settings → External Providers**, or **Auto-refresh…** on the Overview Claude Code card) polls `https://api.anthropic.com/api/oauth/usage` every 2 minutes with the OAuth access token Claude Code keeps in `~/.claude/.credentials.json`.
- **Off by default.** A consent dialog explains the risks before it is enabled: the token is the same sign-in Claude Code uses for chats and can also authorize model requests, the endpoint is undocumented, and Anthropic's terms may not cover this use. Anticlaudex only reads the token, never stores or refreshes it, never touches the refresh token, and sends it only to `api.anthropic.com`. Not available on macOS (Keychain).

### 6. Privacy & Local-First Design
- Reads local session transcripts and Antigravity telemetry locally on your machine — no external telemetry upload. The only outbound requests are GitHub update checks and, if you opt in, the Claude Code usage refresh above.
- Built-in **Privacy Shield** anonymizes project names, file paths, and account identifiers before screen sharing.

---

## Installation & Releases

- **Antigravity IDE (Open VSX):** Install [`chifty.anticlaudex`](https://open-vsx.org/extension/chifty/anticlaudex) directly from Open VSX Marketplace, or download `anticlaudex-2.0.1.vsix` from [GitHub Releases](https://github.com/Chifth/Anticlaudex/releases) ([Latest Release](https://github.com/Chifth/Anticlaudex/releases/latest)).
- **Antigravity App (Sidecar):** Install or upgrade via `node scripts/install-app-plugin.mjs --from-github --version 2.0.1` (see [AGENTS.md](AGENTS.md#english) and [Release 2.0.1 Notes](docs/releases/2.0.1.md)).
- **Automatic Updates:** Anticlaudex periodically checks [GitHub Releases](https://github.com/Chifth/Anticlaudex/releases) (every 6 hours) and verifies downloads against `SHA256SUMS.txt`:
  - In **Antigravity IDE**, click **Update & Reload** in the update notification (or **Upgrade Now** → **Reload Window** in **Settings → Version & Updates**).
  - In **Antigravity App (Sidecar)**, click **Upgrade Now** in **Settings → Version & Updates** and toggle the plugin **Off → On** in **Customizations**.

## Quick Start

1. **Open the Dashboard**: Click any Anticlaudex indicator in the bottom status bar, or press `Ctrl+Alt+M` (`Cmd+Alt+M` on macOS).
2. **Connect Providers**:
   - **Gemini / Antigravity** and **Codex (`~/.codex`)** appear automatically when sessions exist on your machine.
   - For **Claude Code 5h/7d live quotas**, click **Connect Claude 5h/7d Bridge** (terminal CLI) or enable **Auto-refresh via Anthropic API** (IDE extension) in **Settings → External Providers**.
3. **Refresh**: Press `Ctrl+Alt+Shift+R` (`Cmd+Alt+Shift+R` on macOS) or run **Refresh Context Window Monitor**.

---

## Commands & Shortcuts

| Command | Shortcut | Description |
| --- | --- | --- |
| `anticlaudex.showDetails` | `Ctrl+Alt+M` / `Cmd+Alt+M` | Open the Anticlaudex dashboard |
| `anticlaudex.refresh` | `Ctrl+Alt+Shift+R` / `Cmd+Alt+Shift+R` | Refresh all provider metrics and quotas |
| `anticlaudex.configureProviders` | Command Palette | Open interactive Claude Code & Codex Setup Wizard |
| `anticlaudex.connectClaudeBridge` | Command Palette | Install or verify Claude Code `statusLine` 5h/7d bridge |
| `anticlaudex.openPlans` | Command Palette | Open the cross-AI plans & sessions orchestrator |
| `anticlaudex.transferContext` | Command Palette | Transfer the current chat context to another AI |

---

## Troubleshooting

- **Missing or stale Claude 5h/7d rate-limit %**: The terminal CLI reports `rate_limits` only through its `statusLine` hook — click **Connect Claude 5h/7d Bridge** in **Settings → External Providers** and run one prompt. The IDE extension never runs `statusLine`; open *View usage* in Claude Code, or opt in to **Auto-refresh via Anthropic API**.
- **No plans listed**: create `.agents/plans/` in the workspace (or set `anticlaudex.plans.dir`) and use **+ Plan** in the Sessions tab.
- **Custom `~/.claude` or `~/.codex` location**: Open **Settings → Providers** and click **Browse…** to select custom home directories.

---

## License

[MIT License](LICENSE) · [Release 2.0.1 Notes](docs/releases/2.0.1.md) · [Changelog](CHANGELOG.md) · [GitHub Releases](https://github.com/Chifth/Anticlaudex/releases) · [Open VSX](https://open-vsx.org/extension/chifty/anticlaudex) · [Source Repository](https://github.com/Chifth/Anticlaudex)
