<div align="center">

<img src="build/icon.png" width="104" alt="SnAgentsOS" />

# SnAgentsOS

**A command center for AI coding agents and terminals, on your desktop and your phone.**

Run Claude Code, Codex and plain shells side by side in a tiling mosaic, see at a glance which agent is working, finished or waiting for you, and answer it from the PC or from your phone.

[![Latest release](https://img.shields.io/github/v/release/ValentinTarnovsky/SnAgentsOS?color=6366f1&label=release)](https://github.com/ValentinTarnovsky/SnAgentsOS/releases/latest)
[![CI](https://github.com/ValentinTarnovsky/SnAgentsOS/actions/workflows/ci.yml/badge.svg)](https://github.com/ValentinTarnovsky/SnAgentsOS/actions/workflows/ci.yml)
[![Release](https://github.com/ValentinTarnovsky/SnAgentsOS/actions/workflows/release.yml/badge.svg)](https://github.com/ValentinTarnovsky/SnAgentsOS/actions/workflows/release.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-6366f1.svg)](./LICENSE)
![Windows | macOS | Linux](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-334155.svg)

[**Download**](https://github.com/ValentinTarnovsky/SnAgentsOS/releases/latest) · [Features](#features) · [Quick start](#quick-start) · [CLI](#automation-with-snaos) · [Development](#development)

*Engineered in silence.*

</div>

![SnAgentsOS](docs/screenshot.png)

<p align="center"><sub>One workspace, four consoles: a Claude Code agent writing a rate limiter, another one that finished the tests, Codex reviewing the billing code and a PowerShell running the suite.</sub></p>

> **Status:** `v2.16.1`, stable. Upgrading from a 1.x version? Your data moves over by itself, see [Upgrading from 1.x](#upgrading-from-1x). Built in public as a VibeCoding showcase, open source under MIT.

## Why SnAgentsOS

Running several coding agents at once gets messy fast: one terminal per agent, no idea which one is stuck on a permission prompt, and nothing you can do about it once you leave the desk. SnAgentsOS keeps them in one window and tells you which ones need you.

- **Workspaces, not chats.** A workspace is a folder plus its consoles and their exact grid. Open it and everything is where you left it, scrollback included.
- **Agents first.** Claude Code and Codex get live status, attention lists and notifications, on the desktop and on the phone.
- **Runs on your machine.** Real shells and the agent CLIs you already use, with your own logins. No account to create: phones and other PCs connect straight to your PC over your LAN or Tailscale.

## Features

### Know which agent needs you

![The command palette opens on the consoles waiting for you](docs/screenshots/waiting-for-you.png)

- Every Claude Code and Codex console shows whether it is **working, done, waiting for you or failed**, in its header, in the sidebar, on the agents board (`Ctrl+Shift+A`) and in the palette.
- `Ctrl+K` opens on the consoles waiting for you and `Ctrl+Shift+J` jumps to the next one.
- What the agent is doing right now ("Editing server.ts"), why a turn failed ("Usage limit until 15:30"), how full its context is, and a warning when a working agent gives no sign of life for a while.
- Agents can ask you for something without blocking (`snaos needs`), like the request above.
- Sessions resume after a restart, idle agents hibernate, agent races run the same task across worktrees, and the PC stays awake while agents work.
- Optional auto-yes to Claude Code permission prompts (off by default), and up to 8 saved Claude logins that switch by hand, from the phone or automatically when one runs out.
- Desktop notifications, Discord, ntfy and Web Push, with an optional delay so the phone stays quiet while you are at the PC.

### Review what the agents changed

![The Changes panel with a diff written by an agent](docs/screenshots/changes.png)

- A branch and changes chip in the header and the sidebar.
- The **Changes** panel (`Ctrl+Shift+D`): every file with its diff, staged and unstaged, and review notes sent to a console in one paste.
- Consoles in isolated git worktrees, so two agents can work on the same repo without stepping on each other.

### Notes and task tables

![A workspace note in task mode](docs/screenshots/task-notes.png)

- Markdown notes per workspace (`Ctrl+Shift+M`) with Edit, Split and Preview, kept as real `.md` files an agent can read by path.
- **Task mode** turns a note into a table like a Notion table: one row per task, a status you pick, your own columns and statuses, filters, and a saved sort (by status in your order, or any column) or your own order by dragging. It stays a Markdown table, so an agent marks a task done by writing the status in its row.
- **Open in a window** moves a workspace's notes to a window of their own: full screen (F11), always on top, on another monitor, and it opens again where you left it.
- A **Files** drawer (`Ctrl+Shift+E`) with the workspace tree and a code editor.

### Your agents on your phone

<table>
<tr>
<td width="62%" valign="top">

Pair a phone over your LAN or Tailscale with a QR code from **Settings > Remote control**. No app store, no account: the phone opens a web client served by your PC.

- A Home with every workspace and **Waiting for you** on top.
- Tap-to-answer permission, question and plan cards.
- A Chat view of agent consoles, the real terminal with a key bar, and a composer with dictation.
- Changes, notes, Quick Commands, session history with resume and image upload.
- Web Push to the locked phone (secure mode through `tailscale serve`) or ntfy.

</td>
<td width="38%" valign="top">

<img src="docs/screenshots/phone.png" alt="The phone client's Home" />

</td>
</tr>
</table>

### Terminals that hold up

- **Real terminals**: true PTYs via `node-pty` and `xterm.js` (Canvas renderer, WebGL opt-in), Unicode 11 widths, scrollback that survives a restart, in-pane find, clickable `file:line` links, an exit card with in-place restart and PowerShell shell integration (prompt marks, jumps, per-command exit codes, copy output).
- **Tiling mosaic**: a drag-to-reorder grid of 1 to 12 panes per workspace. Maximize a pane, middle-click to close, move a console to another workspace.
- **Models**: Shell, Claude Code and Codex out of the box, plus your own AI CLIs (command, args, env, default directory) in **Settings > Models**.
- **Connection profiles**: reusable login sequences (an SSH session, a password, a `cd`) that run before the model starts, in every console of the workspace. See [below](#connection-profiles-ssh-and-more).
- **Global prompt** (`Ctrl+Shift+G`) types one prompt into every console of the workspace, without Enter, so you review it in each one. **Quick Commands** (`Ctrl+Shift+Q`) keep saved prompts and actions, global or per workspace.

### Automation

- The `snaos` CLI is available inside every console, so agents can drive the app: spawn and message other consoles, watch them, keep the workspace notes, read the usage bars and ask you for something. See [Automation with snaos](#automation-with-snaos).
- A `.snagentsos.json` per repo (consoles, grid, setup, Quick Commands), trusted by hash.
- Recurring per-console schedules, cron included, that wait for the agent to be free.

### Share between PCs

Share a console or a whole workspace with another SnAgentsOS over Tailscale or your LAN, end-to-end encrypted. Each guest gets View only, Type only (type without sending) or Full control, plus their own switches for Chat, Changes, editable notes and read-only files. Secrets and `.git` always stay hidden, and every guest needs a password or your approval.

### Voice (Windows)

- **Dictation** into any console from a mic button or `Ctrl+Shift+H`, with a local Whisper model (large-v3-turbo on an NVIDIA GPU, small on the CPU) downloaded once from Settings. It types on one line and never presses Enter. Audio never leaves the PC.
- **Hands-free voice** (Labs, Windows x64): a wake word ("Agent") and voice commands to switch workspace or console, dictate and send. A narrator tells you which console finished and reads its reply, summarized by a quick Haiku run on your own Claude login when it is long. It speaks with a local offline voice or your own ElevenLabs voice.

### Teams (Labs)

Off by default. Agents with roles (Lead, Dev, QA, Research) work on one repo from a task board, without a terminal. Plans, final OKs and new roles wait for your approval, or the **Autopilot** settles what it can. Each task gets QA rounds and its own git worktree, and **Integrate** lands it as a merge commit you start on the PC, or, for a repo you contribute to through your fork, opens the pull request on GitHub with a description a writer role drafts. Routines bring a daily summary, **Take control** opens any agent in a real console, and the board, the approvals and the Lead chat are on the phone too.

### Make it yours

Themes (Midnight, Light, Nord, Dracula, Solarized and a fully custom palette), English and Spanish, remappable shortcuts, an optional global hotkey to summon the window, a sidebar you can trim, a frameless window with tray integration, launch on startup and a crash-safe config with automatic backups.

## Quick start

1. Install SnAgentsOS from **[Releases](https://github.com/ValentinTarnovsky/SnAgentsOS/releases)** (see [Download](#download)).
2. For agent consoles, install and log in to [Claude Code](https://github.com/anthropics/claude-code) and/or the [Codex CLI](https://github.com/openai/codex) as you normally would.
3. Create a workspace (`Ctrl+Shift+N`) and pick a folder.
4. Open consoles with **New console** (`Ctrl+Shift+T`): Shell, Claude Code, Codex or one of your own models.
5. Turn on agent status in **Settings > Notifications** (see below), and pair your phone in **Settings > Remote control** if you want it.

## Agent status and notifications

Open **Settings > Notifications** to enable the integrations:

1. **Claude:** install or repair the status hooks, then restart the Claude session. Existing third-party hooks are preserved. Settings show whether hooks are complete and events have arrived.
2. **Codex:** the local integration is on by default (since 2.4.0); restart a console that was open before. Interactive `codex` commands use a private App Server for each console, preserving the shell environment and directory. Existing sessions keep their transport until they exit. Requires a native Codex executable in PATH supporting `app-server --stdio` and `--remote` (tested with 0.157.1).
3. **Discord:** enter a webhook URL and your Discord user ID, enable delivery, and use **Send test to Discord**. Leave the user ID empty for messages without a ping. Intervention/failure and turn-completion messages have separate switches. Discord works while the app is focused and independently of desktop notifications.

Use **Test desktop notification** to check the system channel. If Windows blocks it, enable SnAgentsOS under **Windows Settings > System > Notifications**. The app reports native delivery errors in its notification settings.

Console headers and both sidebar layouts show violet for working, amber for pending input, green for a completed turn, red for failure, gray for idle, and a hollow dot for lost status. Pending requests remain visible while an agent continues working. Sidebar counters include hidden consoles in the active workspace.

<details>
<summary>Integration limits and privacy</summary>

Integration limits: remote SSH/WSL sessions, explicit executable paths, `--remote`, and `--no-daemon` bypass the local Codex launcher. Initial login/trust dialogs and free-form questions may not emit structured events; completion notifications cover the end of those responses. Claude title fallback is approximate. Codex async message questions are acknowledged when the server accepts the next user input; individually identified RPC requests resolve separately.

Discord sends only provider, workspace/pane names, reason and time. Webhook URLs remain in the local config and its backups, are hidden in the UI, and are removed from config exports. No prompts, command output, or terminal contents are sent. A network timeout can leave delivery unconfirmed; the app reports it without blindly duplicating the message.

In the phone web client, vertical finger drags also scroll applications that capture the mouse, such as Claude. These gestures become terminal wheel events; regular shell scrollback, horizontal pan and taps to open the keyboard retain their usual behavior.

</details>

## Connection profiles (SSH and more)

Define a profile once in **Settings > Connections**, then pick it when you create a workspace and it applies to every console:

1. `send` &nbsp;`ssh root@your-server`
2. `wait` for `password:` &nbsp;then `send` your password (stored masked)
3. `wait` for the shell prompt &nbsp;then `send` `cd /your/path`
4. ... the model command (Claude Code, Codex, ...) runs once the sequence finishes.

Each step supports a fixed delay, a wait timeout (it proceeds anyway if the text never appears), a `secret` flag that masks the value in the UI, and substring or `/regex/` matching. The sequence runs in the main process, so it keeps going even if the UI reloads, and every console runs it independently (so N consoles all connect in parallel).

## Automation with snaos

Every console gets the `snaos` CLI on its PATH, already bound to that console. An agent can hand work to another agent, follow it and report back:

```bash
snaos spawn claude --title "Rate limiter" --prompt-file task.md   # open a console and send it the task
snaos ls                                                          # workspaces, consoles and their state
snaos peek 2                                                      # what console 2 is doing or asking
snaos wait 2 --idle --timeout 110                                 # block until it is done or needs you
snaos chat 2 --turns 1                                            # its last answer, from the transcript
snaos needs "Approve the staging migration"                       # flag yourself for the user, without blocking
snaos notes append "Sprint 14" "Rate limiter shipped"             # keep the workspace notes
```

It also covers `send`, `read`, `status`, `notify`, `note`, `focus`, `rename`, `restart`, `kill`, `ws`, `usage` and `account`. `snaos help` lists everything, and **Settings > Automation** installs a skill that teaches it to Claude Code or Codex.

## Download

Grab the latest build from **[Releases](https://github.com/ValentinTarnovsky/SnAgentsOS/releases)**:

| Platform | Artifact |
|----------|----------|
| Windows (installer) | `SnAgentsOS-x.y.z-setup.exe` |
| Windows (portable) | `SnAgentsOS-x.y.z-portable.exe` (stores its config in `snagentsos-data` next to the `.exe`) |
| macOS | `SnAgentsOS-x.y.z.dmg` / `-mac.zip` (x64 + arm64) |
| Linux | `SnAgentsOS-x.y.z.AppImage` / `snagentsos_x.y.z_amd64.deb` |

Every file has a `.sha256` next to it, and the built-in updater refuses a download without one.

> CI builds all three platforms on every `v*` tag into a draft release and publishes it only once all 16 files are attached (see `.github/workflows/release.yml`).
> Builds are unsigned for now, so Windows SmartScreen / macOS Gatekeeper may warn on first launch.

<!-- legacy-start -->
<a name="upgrading-from-1x"></a>

## Formerly SnMultiCC (upgrading from 1.x)

Up to 1.14.1 this app was called **SnMultiCC**. Version 2.0.0 is the same app under a new name, and the upgrade is automatic: install it over 1.x (or let the 1.x updater do it) and there is nothing else to do.

<details>
<summary>What happens on the first start, the safety backup and recovery</summary>

**What happens on the first start**

1. SnAgentsOS copies your SnMultiCC data into its own folder: settings, workspaces, models, connection profiles, config backups and paired phones. It checks every file against the original (SHA-256 and a full config parse) before it trusts the copy.
2. It writes a safety backup, `migration-backup-v1.zip`, reopens it and checks it.
3. Only then does it delete what SnMultiCC left behind, in the background:
   - the old data folder (`%APPDATA%\snmulticc`, or `snmulticc-data` next to a portable `.exe`; `~/Library/Application Support/snmulticc` on macOS, `~/.config/snmulticc` on Linux) and `%APPDATA%\snmulticc-dev` if it exists;
   - the old install folder and its entry in **Settings > Apps** (the installer runs the old uninstaller), plus the Start menu and desktop shortcuts;
   - the launch-on-startup entry (registered again for SnAgentsOS first, if it was on) and the old notification registration;
   - the updater cache and temporary files, including the `%TEMP%\SnMultiCC` extraction of the 1.x portable;
   - the 1.x Claude Code hooks (rewritten to SnAgentsOS; hooks of other tools are left alone) and `~/.claude/settings.json.snmulticc.bak` (it goes into the zip first);
   - on the portable, the running `.exe` is renamed to `SnAgentsOS-portable.exe`, older `SnMultiCC-x.y.z-portable.exe` files next to it are deleted, and shortcuts that pointed to it are redirected.

A one-time notice lists what came over and shows the cleanup status. A file that is still in use is retried by itself (after a minute, every 5 minutes while the app is open, and on every start). If the copy fails, a banner says so, your SnMultiCC data stays untouched and the migration runs again on the next start. Every step is written to `logs/legacy-migration.log` in the data folder.

**The safety backup and recovery**

`migration-backup-v1.zip` lives in the SnAgentsOS data folder (`%APPDATA%\snagentsos` for the installed app, `snagentsos-data` next to the portable `.exe`, `~/Library/Application Support/snagentsos` on macOS, `~/.config/snagentsos` on Linux). **Settings > Data** shows its path and the date it goes away, with a **Show** button. It holds your 1.x files exactly as they were (`config.json`, `remote-devices.json`, `backups/`, the hooks backup) and is **deleted automatically 30 days after the migration**. It contains your phone pairing secrets, so do not share it.

It exists only for a disaster. To recover from it:

1. Quit SnAgentsOS completely (tray icon > Quit if it is set to close to the tray).
2. Open the zip (Explorer, Finder or `tar -xf migration-backup-v1.zip`) and copy `config.json` and `remote-devices.json` into the data folder above, replacing the current ones.
3. Start SnAgentsOS.

**Going back to SnMultiCC 1.x is not supported.** The old data folder no longer exists, so a reinstalled 1.14.1 starts empty, and it does not recognize the new Claude Code hooks: if you do it anyway, disable the integration in SnAgentsOS (**Settings > Notifications**) first. Running a 1.x portable next to 2.x is not supported either (both would fight over the Claude Code hooks).

**Good to know**

- **Firewall (Windows):** the old firewall rule for `SnMultiCC.exe` stays behind, inert, because its program no longer exists (removing it needs admin rights, and the app never asks for them). With remote control on, Windows asks for permission for SnAgentsOS once: allow it on private networks and paired phones reconnect by themselves, with no new QR.
- **Taskbar pin (Windows):** if the pin survives the upgrade, the app points it to SnAgentsOS. The old uninstaller may remove it, though, and Windows does not let apps pin themselves: in that case the notice asks you to pin SnAgentsOS again.
- **Installed for all users:** the setup asks for admin rights (UAC), as every 1.x update did. If you picked "Only for me" on top of a per-machine 1.x, uninstall SnMultiCC from **Settings > Apps** (the notice says so too).
- **Portable:** only what sits next to the `.exe` is cleaned; a 1.x portable in another folder is not touched. Do not keep a portable (or its data folder) inside the installation folder: the setup stops and asks you to move it.
- **Phone:** the web client keeps its pairing. A home-screen app added on iOS keeps the old name until you remove it and add it again; Android picks up the new name.
- **macOS:** `SnMultiCC.app` is moved to the Trash. If macOS denies it (an app installed by another user), the notice asks you to move it yourself.
- **Linux:** the old `.deb` needs root, so remove it yourself with `sudo apt remove snmulticc`. An AppImage still named after SnMultiCC is renamed to `SnAgentsOS.AppImage` in place; `.desktop` launchers you created for the old file name are not updated.

</details>

<!-- legacy-end -->

## Tech

- **Electron** + **React** + **Vite** + **TypeScript** (via [`electron-vite`](https://electron-vite.org)).
- Terminals: [`xterm.js`](https://xtermjs.org) + [`node-pty`](https://github.com/microsoft/node-pty) (N-API, no native rebuild).
- State: `zustand` · Validation + config schema: `zod` · Layout: a custom CSS-grid tiling engine.
- Styling: **Tailwind CSS v4**, `framer-motion`, `lucide-react`.
- Packaging: `electron-builder`.

## Development

```bash
npm install
npm run dev        # launch with HMR
npm run typecheck  # type-check main + renderer
npm test           # status, rebrand and migration regressions, then the brand guard
npm run test:ui    # isolated Electron visual smoke, after npm run build
npm run test:mobile # real xterm touch-scroll regression, after npm run build:mobile
```

## Build

```bash
npm run pack:dir   # unpacked app (quick sanity build)
npm run dist:win   # Windows: NSIS installer + portable .exe
npm run dist:mac   # macOS: dmg + zip
npm run dist:linux # Linux: AppImage + deb
```

## License

[MIT](./LICENSE) © Valentin Tarnovsky
