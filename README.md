# taskmaster

A desktop workspace (Electron) for running and organizing GitHub Copilot conversations across your git repositories. Manage multiple threads in parallel from a single inbox, give each thread its own branch or worktree, track project tasks, review diffs, preview running apps, and commit with AI—all without leaving the app.

## Features

### Inbox & thread lifecycle

- **Unified activity inbox:** View every thread across all projects ordered by recent activity. Cards show live status (Working, Waiting for input, Watching background shells, Done, Awakened, Committing, or active Run command), the last model family's logo (from [svgl](https://svgl.app)), and the checkout mode; hover to reveal suspend/settle buttons or right-click for the full menu.
- **Settle, suspend, and snooze:**
  - **Settle** finished threads into a collapsed section while keeping their sessions, branches, and worktrees intact; sending a new prompt unsettles them.
  - **Suspend** idle threads to park them compactly below active threads until you unsuspend, message, or settle them.
  - **Snooze** a thread for 1 hour, tomorrow at 08:00, next Monday at 08:00, or a custom time. Snoozed threads collapse above settled ones and return to the top marked **Awakened** when due.
  - Settling or snoozing the open thread closes it while keeping its project selected.
- **Work-item links & auto-settle:** Copilot automatically links threads to the GitHub issues/PRs, Azure DevOps work items, and Taskmaster tasks it works on (`taskmaster_link_work_items`). Links appear as clickable chips on the thread card (clicking a task chip opens the filtered task list). Enable **Auto settle** from a thread's menu to settle it automatically once all linked local tasks, GitHub issues/PRs, and Azure DevOps work items are completed or resolved.
- **Automatic thread titles:** Threads are named after your first message using the project's commit-message model. Rename any thread in **Edit thread** or run **Regenerate title** from its menu.
- **Session persistence & quit guard:** Conversations resume by persisted session ID across restarts—even for unused threads whose session log has not been written yet. Quitting while Copilot agents or AI commits are running asks for confirmation and lists the busy threads.

### Copilot conversations & composer

- **Rich composer with inline attachments:** Paste, drop, or pick files and images (with thumbnails) as inline `📎` chips that behave like single characters so Copilot sees exactly where they belong. Pastes longer than 15 lines collapse into clickable `📎 Pasted text, N lines` pills in both the composer and sent messages. Use `↑`/`↓` in an empty composer to recall thread prompt history.
- **Copilot skills:** Automatically discovers project and personal skills and expands them through the SDK. Type `/` at the start of a message (or `$` inline) to search and insert skills. Loaded skills appear in the conversation as grouped markers showing whether you or Copilot loaded them.
- **Models, reasoning effort & modes:** Browse models in nested family menus, star favorites (`*`) at the bottom of the picker, and tuck outdated models under a collapsed **Legacy** row in Settings (which also keeps Copilot from picking them on its own, e.g. for sub-agents). Queue model or effort changes while Copilot is working, adjust reasoning effort with `Page Up`/`Page Down`, and optionally turn on **Show the mode picker** in Settings to switch between Interactive, Plan, and Autopilot modes.
- **Questions, approvals & steering:** Copilot's questions (with visible choices and an **Other** input), permission prompts, and plan approvals stay recorded in the conversation along with your answers across restarts. You can also type directly in the composer and press **Reply** to decline a permission prompt or plan with feedback, or skip a question with a steering message.
- **Live progress & background work:** See elapsed turn time, active sub-agents (name, task, model, and runtime—including background sub-agents that outlive the turn), and a **Watching** state when Copilot is waiting on background shell commands. Markdown code blocks support a persistent line-wrap toggle.
- **Prompt rail & pinned messages:** Browse and jump between prompts from the hover-magnifying rail on the left edge (keyboard accessible). Pin important Copilot replies to a matching rail on the right, each labeled with a short AI-written title.
- **Reset, fork & asides:** From the end of any turn, **Reset to here** trims the conversation back to that point (leaving files untouched) and **Fork from here** (or **Fork thread** in the menu) opens a new thread sharing the checkout—handing off branch/worktree ownership if the original closes. Press `Ctrl+Shift+A` (or click the aside button) to open an **Aside** overlay with inherited thread context for side questions that won't disturb the main thread, with **Start over** to copy fresh context.
- **Auto-compaction:** Automatically compacts large conversations before your next message once the prompt cache expires (configurable token threshold in Settings), with a one-click option to skip compaction for individual messages.
- **Updates, permissions & MCP auth:** Installs Copilot runtime updates automatically at startup (or manually when disabled in Settings), supports automatic permission approval while still prompting for managed-policy approvals, and automatically signs in to OAuth and Entra-backed MCP servers with persistent credentials.

### Git, branches, worktrees & AI commits

- **Instant threads & flexible checkouts:** Press `Ctrl+N` to open a new thread immediately and pick **Trunk** (the primary branch), **Branch**, or **Worktree** beneath the composer (with defaults in Settings and per-project overrides). Choose an existing branch/worktree, enter a name, or leave it blank to generate one from your first message (preserving leading ticket/story numbers like `12431234-build-the-thing`). Checkouts are created when you send your first message.
- **Primary-branch protection & moving checkouts:** Mark a project's primary branch as protected to disable direct commits and pushes there. Move a thread—along with its uncommitted changes—to a new branch or worktree from the composer, by converting it to a worktree from its menu, or by asking Copilot (`taskmaster_move_thread_checkout`).
- **Worktree management & lifecycle scripts:** Inspect all worktrees for a repository (branch, remote, uncommitted changes, and thread usage) in **Edit project → Worktrees**, and safely clean up stale worktrees and local branches. Configure optional **setup** and **cleanup** scripts (supporting `{BRANCH-NAME}`, `{BRANCH-NAME-SAFE}`, and `{BRANCH-PORT}` tokens). Closing a worktree-backed thread removes its owned worktree and branch, prompting first if dirty.
- **AI commits & pushes:** When a checkout is idle with uncommitted changes, press `Ctrl+S` (or click Commit) to stage everything and commit with an AI-generated message (configurable model, effort, and optional auto-push), showing live progress for message generation and pre-commit hooks. Push unpushed commits with the same button or `Ctrl+D`. Prompts sent while a commit or push is running are queued and dispatched automatically when it completes.

### Workspace views: diff, terminal, preview & IDEs

- **Diff viewer & inline editor:** Switch to the **Diff** tab to inspect uncommitted working-tree changes or compare commit/ref ranges, switch between patch and full-file views, and edit files directly in an embedded Monaco editor.
- **Integrated terminal:** Open a plain shell in any thread's working directory on the **Terminal** tab, with a customizable terminal font-family stack in Settings.
- **Run command & Live Preview:** Configure a per-project **Run command** and **Preview URL** (with branch and port tokens) to start your app from the thread toolbar and browse it side-by-side in an isolated, sandboxed **Preview** pane. Use **Comment** (`Ctrl+Shift+C`) to click any element in the page and attach its screenshot, selector, role, HTML, and React/Vue/Svelte/Angular component name and source file to the composer.
- **External openers:** Open a thread's working directory in your file manager, VS Code, or a configured Visual Studio `.sln`/`.slnx` solution (resolved inside the thread's worktree).

### Projects & task management

- **Multi-project workspace:** Add git repositories from a folder picker, star favorites (`*`) to pin them to the top of the sidebar, and customize favicons or fallback icons and colors. A built-in **Computer** project lets you run general, non-repository threads. Removing a project clears only Taskmaster's metadata and never touches the repository, branches, or worktrees.
- **Numbered priority task lists:** Track per-project `#N` tasks with drag-and-drop or keyboard (`↑`/`↓`) priority ordering, global and project-specific color labels, debounced search with highlighted matches, label filtering (reordering works while filtered), and a searchable archive of completed tasks that can be reopened.
- **GitHub issue links & file attachments:** Link tasks to GitHub issues (`owner/repo#123` or URL) with clickable chips and search support. Attach files or images via picker, paste, or drag-and-drop—stored in app data, rendered as clickable thumbnails/chips, and readable by Copilot's task tools.
- **Built-in Copilot tools (`taskmaster_*`):** Give Copilot controlled access to list, create, edit, and complete your tasks, settle or snooze its own thread when explicitly asked, link work items and tasks automatically, and move threads off the primary branch. Toggle each tool globally in **Settings → Tools** or override per project in **Edit project → Copilot tools** (turning a tool off takes effect immediately in open sessions).

### Performance analytics & customization

- **Model performance & cost tracking:** Open **Model performance** beside Settings to chart used models over 1h, 1d, 1w, or 30 days. Toggle between **Performance** (output tokens/sec and time to first token), **AI credits**, and estimated **DKK cost** (using a startup USD→DKK lookup with a built-in fallback), with keyboard-navigable interval tooltips and 30-day local retention.
- **Themes & auto-saving settings:** Pick from five themes (**Graphite**, **Slate**, **Mist**, **Stone**, and light **Porcelain**) in **Settings → Appearance**. Both **Settings** and **Edit project** use keyboard-navigable sidebar sections that auto-save with inline validation—no Save button required.

## Keyboard shortcuts

On macOS, `Cmd` works in place of `Ctrl` for app, thread, and preview shortcuts.

### Threads & Git

| Shortcut       | Where                       | Action                                                                                     |
| -------------- | --------------------------- | ------------------------------------------------------------------------------------------ |
| `Ctrl+N`       | Anywhere (project selected) | Create a new thread                                                                        |
| `Ctrl+S`       | Copilot thread              | Stage all changes and commit with an AI-written message (and push if auto-push is enabled) |
| `Ctrl+D`       | Copilot thread              | Push unpushed commits                                                                      |
| `Ctrl+Shift+A` | Copilot thread              | Open or close the **Aside** panel                                                          |
| `Esc`          | Aside panel / dialogs       | Close the panel or dialog (saving settings automatically)                                  |

### Composer & Copilot

| Shortcut                    | Where                       | Action                                                                        |
| --------------------------- | --------------------------- | ----------------------------------------------------------------------------- |
| `Enter`                     | Message composer            | Send message (or reply to a pending question, permission, or plan approval)   |
| `Shift+Enter`               | Message composer            | Insert a newline                                                              |
| `Page Up` / `Page Down`     | Message composer            | Raise or lower the selected model's reasoning effort                          |
| `↑` / `↓`                   | Empty composer (or at edge) | Recall older or newer prompts sent in the thread                              |
| `/` (start) or `$` (inline) | Message composer            | Browse Copilot skills (`↑`/`↓` navigate, `Enter`/`Tab` insert, `Esc` dismiss) |

### Preview & Terminal

| Shortcut                  | Where                         | Action                                                             |
| ------------------------- | ----------------------------- | ------------------------------------------------------------------ |
| `Ctrl+Shift+C`            | Preview page                  | Toggle the element picker to comment on an element                 |
| `Esc`                     | Preview                       | Exit the element picker or address bar                             |
| `Ctrl+C`                  | Terminal (with text selected) | Copy selection (passes interrupt through when nothing is selected) |
| `Ctrl+V` / `Shift+Insert` | Terminal                      | Paste clipboard text into the shell                                |

### Pickers, lists & navigation

| Shortcut                           | Where                             | Action                                                        |
| ---------------------------------- | --------------------------------- | ------------------------------------------------------------- |
| `*`                                | Project picker / Model picker     | Star or unstar the highlighted project or model as a favorite |
| `↑` / `↓`                          | Focused task drag handle          | Move a task up or down in priority order                      |
| `Esc`                              | Task search input                 | Clear the search query                                        |
| `↑` / `↓`, `Home` / `End`, `Enter` | Prompt rail / Pinned-message rail | Preview and jump to a prompt or pinned reply                  |
| `←` / `→`, `Home` / `End`          | Model performance chart           | Move between recorded time intervals                          |
| `↑` / `↓`, `Home` / `End`          | Settings / Edit project sidebar   | Switch between settings sections                              |

## Stack

- Bun
- Electron + electron-vite
- React + TypeScript
- Tailwind CSS 4

## Prerequisites

- Bun
- Git
- GitHub Copilot CLI installed and already signed in (used by the Copilot SDK runtime)
- Linux: native build tools for `node-pty` (`sudo apt-get install build-essential python3` on Ubuntu/Debian)

## Install

```bash
bun install
```

The project uses Bun-native package hardening:

- `bun.lock` for reproducible dependency resolution
- direct dependency versions pinned exactly
- dependency lifecycle scripts blocked by default except explicit `trustedDependencies`
- `install.minimumReleaseAge` in `bunfig.toml`

## Development

```bash
bun run dev
```

Install the local git hooks before committing:

```bash
./scripts/register-precommit-hook.sh
```

```powershell
.\scripts\register-precommit-hook.ps1
```

If Electron or `node-pty` did not install its native binaries on Linux:

```bash
node node_modules/electron/install.js
bun run rebuild:native
```

### Build

```bash
bun run build

bun run build:win

bun run build:linux
```

Renderer dev server runs on port `5175`.

Dev builds use an orange variant of the app icon (`resources/icon-dev.png`, `build/icon-dev.ico`) so they are easy to tell apart from the installed app in the taskbar.

## Architecture

- `src/shared/contracts` is the source of truth for IPC channels and shared DTOs.
- `src/main/ipc/typed-ipc.ts` is the only place that should call `ipcMain.handle`; main features register through that adapter.
- `src/main/copilot` manages Copilot SDK sessions and runtime updates; `src/main/terminal` runs plain shells.
- `src/main/backends` contains native command, path, and git helpers.
- `src/main/preview` hardens preview `<webview>` guests (http(s) only, sandboxed, no Node or Taskmaster IPC, permissions denied except sanitized clipboard writes, popups opened in the default browser) and captures element screenshots; `src/preload/preview.ts` is the guest-only element inspector preload, which messages only its host view.
- `src/main/features` is where main-process feature logic now lives; persistence, project-task rules, branch-status parsing, and snapshot building have started moving out of `app-state.ts`.
- `src/renderer/src/shared/api/client.ts` is the renderer bridge seam; renderer code should not use `window.api` directly.
- `src/renderer/src/shared/hooks` owns renderer orchestration hooks like app snapshot loading and branch-status polling so `App.tsx` and workspace components stay smaller.

## Testing and guardrails

- `bun run test` runs Vitest coverage for git/backend helpers, state-store logic, branch-status parsing, snapshot building, shell terminals, and IPC contracts.
- `src/shared/contracts/architecture-guardrails.test.ts` enforces three core rules:
  - no raw IPC channel literals outside `src/shared/contracts/ipc.ts`
  - no direct `ipcMain.handle` outside `src/main/ipc/typed-ipc.ts`
  - no direct renderer `window.api` usage outside the shared API client
- Full validation for changes is `bun run lint && bun run test && bun run typecheck && bun run build`.

## Notes

- Worktree-backed threads prompt before deletion if the worktree is dirty.
- Worktree-backed threads can run an optional setup script on creation and an optional cleanup script on close.
- Existing worktrees can be attached as threads without rerunning the worktree setup script.
- Verified commits are enforced by local git hooks; `git commit --no-verify` is blocked.
- Normal install/dev/build flows do not require Python on platforms where native binaries are shipped.
- `node-pty` is still a native dependency; Linux may require a local rebuild with the native build tools above.
