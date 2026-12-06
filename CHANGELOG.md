# Changelog

## 0.2.1-beta.31 — 2026-12-06

- Improve Windows desktop mascot navigation: Open Seneschal restores an existing local workspace window when it can reliably identify it, and opens a new window only as a fallback.
- Refine desktop speaking animation and speech-driven mouth movement, including safer status updates when playback changes.
- Make the private phone conversation header and composer more compact, retaining conversation actions, workspace tools, conversation context and the companion through touch-friendly controls.
- Add an **Access** shortcut in the conversation header and improve chat content, tool details and responsive navigation while preserving existing permission decisions and access boundaries.

## 0.2.1-beta.30 — 2026-12-06

- Clarify the scope and activation of saved Build approval presets and distinguish them from engine-reported project rules. Existing native approvals are not bypassed.
- Clean up interrupted proxy streams when a browser refreshes or disconnects, without replaying requests.
- Add a restorable compact chat header; keep the conversation title, status and Stop control visible.
- Rebuild the 3D mascot's performance library in Blender: a working book with turning pages, interactive keyboard, planning board, review tablet, expressive attention hops and hand gestures. Its monitor face shows animated, local status graphics; choose Expressive, Professional or Minimal motion.
- Read new typed replies aloud independently of microphone/Talk mode, with a default-on, persistent speaker toggle and device-local synthesis by default. Optional typed cloud narration requires separate consent.
- Improve the explicit native Windows desktop companion: synchronized authored character motions, true always-on-top behavior above ordinary applications without taking keyboard focus, and honest stale-status feedback even when the main workspace is minimized.
- Improve work-surface poses and gaze with Blender contact constraints and geometry checks; persistent performances rest briefly and repeat, including approval attention gestures while the request is pending.
- Keep the chat transcript and latest response available beside the floating mascot during approval requests instead of reserving an empty vertical band.
- Clarify saved versus engine-reported approval settings, selected working folder and role, and add a read-only recheck before leaving work running. No permission decisions are automated.
- Make the typed-reply voice provider an independent, discoverable choice under Voice and Settings, including a configured NVIDIA option with explicit typed-only consent and no silent browser fallback.
- Keep the mascot's actual expanded, compact and full-screen states consistent during pending approvals. Explicitly opening the character remains possible, and a return-to-chat control restores the approval layout.
- Route optional spoken approval alerts through the selected reply voice provider, with separate consent for NVIDIA's fixed generic announcement. Report the actual speech route and never substitute Browser speech for NVIDIA.
- Keep the explicitly enabled desktop mascot preference across Seneschal restarts, while respecting the native Close and Desktop off controls. Hide the independent companion while the workspace has focus and return it without activation when the user switches away; clarify its actual visibility and remove the internal Ares branding from the native header.
- Add PC-local Unattended document tasks: explicitly select ordinary text documents, a connected model and a new result name, consent to the bounded job, and let the PC complete it without keeping the browser open. Revoke active authorization immediately; the separate document session has tools disabled and never grants native Build permissions or changes source files.
- Add Preapproved task reads for an ordinary Build conversation. Explicitly authorize selected text-file copies for the exact conversation and model, with a time limit and immediate revocation. The next matching typed Build request receives those copies once; no native permission reply, tool grant or broad filesystem access is added.
- Make the native desktop companion movable from its non-interactive surface, including the character itself, and resizable from all four edges and corners. Keep its controls clickable, animation proportionate, and its passive always-on-top behavior unchanged.
- Correct a native WPF mouse-activation handler that could close the companion on the first click. Add desktop navigation shortcuts for Talk and approval review in the authenticated workspace; microphone activation and individual approval decisions remain explicit actions in that workspace.
- Make desktop Talk, Open Seneschal and Review approvals handoffs report a matching host result or a retryable failure, refresh visibility at the click, and request a visible browser window instead of silently resetting the opening message.
- Correct the Windows-native navigation file-identity check when path metadata omits the volume identifier. Add a Windows integration fixture that exercises the actual WPF shortcut, host consumption and matching acknowledgement with an inert launcher.
- Replace the desktop mascot's Talk navigation shortcut with an explicit one-turn native microphone and spoken-reply workflow. Keep the existing selected conversation and ordinary send/approval path; no browser is opened, recording is bounded and cancellable, and cloud voice uses only its existing explicit consent.
- Verify completed unattended document results correctly on Windows when pathname metadata lacks its volume serial, without accepting a different file or weakening content verification.

## 0.2.1-beta.29 — 2026-11-29

- Combine creating and managing custom features under one Creator entry, and add a Personal Memory shortcut with the current memory status to Home.
- Make the memory mode directly editable from the Memory overview without changing unrelated privacy and provider preferences.
- Dismiss ordinary settings and personalization dialogs by clicking outside them, while keeping explicit confirmation and approval safeguards.
- Refine hover, keyboard and touch help transitions and make Settings card headings easier to scan across both themes and languages.
- Keep Settings navigation and Close accessible while scrolling, improve small-screen wrapping and right-to-left alignment, and keep live response scrolling responsive while preserving deliberate smooth navigation.

## 0.2.1-beta.28 — 2026-11-29

- Preserve and upgrade the exact Phone Access qualification fixtures when updating from older launchers, including installations whose previous updater omitted the tests directory.
- Retain all Beta 27 memory and plain-language approval functionality.

## 0.2.1-beta.27 — 2026-11-29

- Add local, opt-in Personalization & Memory: editable global and project notes, manual/assisted/automatic modes, provider selection, reviewable suggestions, no-memory conversations and explicit selected-chat review.
- Add evidence-based approval summaries, collapsible technical details, separate verified remembered-approval confirmation and optional local voice alerts.
- Keep existing access policies, OpenCode configuration and update recovery; memory is independent of installed models and does not add paid background requests.

## 0.2.1-beta.26 — 2026-11-29

- Correct Windows updater handoff: the original desktop launcher remains alive, installs the verified package after the host exits, and starts the host again.
- Confirm success only after the updated host answers; keep an update result, logs and backups when installation fails.
- Older installations with the background-launcher bug need the new installer or a one-time updater repair before installing further releases in Settings.

## 0.2.1-beta.25 — 2026-11-29

- Review formatted release notes, release dates, download sizes, release channel, and version information directly in Settings before updating Seneschal.
- See changes from skipped published versions and open the official release or complete changelog; OpenCode release notes are available separately.
- Keep the existing checksum verification, backup, and manual installation confirmation.

## 0.2.1-beta.24

- Restore the current desktop Creator, custom panels, workspace layout and appearance controls, responsive navigation, integrated guides and updated localization to the downloadable application.
- Include the Beta 23 prerequisite selection installer and keep its selected Node.js, WSL and OpenCode paths in use after an in-app update.
- Keep the existing update flow, local settings and independent OpenCode installation. Phone Access must be reverified when its qualified files change.

## 0.2.1-beta.23 — 2026-11-28

- Guide Windows users through choosing their existing Node.js location, WSL distribution and Linux OpenCode location individually, with version checks before installation.
- Support executable and folder paths, including the Windows Explorer view of Linux files, and remember each selected location for future launches and engine version checks.
- Add a check-only setup mode and preserve legacy Desktop files when using manual setup.

## 0.2.1-beta.22 — 2026-11-22

- Fix clean installation on Windows PowerShell 5.1 when the Windows and WSL usernames differ: write UTF-8 without a byte-order mark and accept BOM-prefixed settings from previous installs.

## 0.2.1-beta.21 — 2026-11-22

- Restore task plans, observed tool activity and explicitly available reasoning summaries after a page refresh or reconnect; distinguish live, last-seen and restored records without duplicating private history.
- Add GPT-6.2 Astra, GPT-6.2 Sol and GPT-6.1 Terra. Request optional faster provider processing independently of reasoning effort using synchronized lightning toggles in the header and composer.
- Add optional local Sequential Thinking planning metadata and the opt-in Agenttrail map; preserve existing permissions and keep raw planning arguments out of the progress panel.
- Translate new controls and progress states in English and Persian, with accessible toggles and responsive layouts.
- Preserve the existing private-access qualification boundary: re-run isolated verification after updating protected source files before starting phone access.

## 0.2.1-beta.20 — 2026-11-01

- Add a private, owner-paired Phone Access gateway with PC-only management, filtered routes, device revocation and source-hash qualification.
- Separate available tools from approval grants; migrate older conversation overrides only with consent and confirmed engine compatibility. Add visible question controls and uncertain-reply recovery.
- Add native Activity history/usage/service views, optional host-start preference and read-only phone history access.
- Add optional consent-gated NVIDIA transcription and speech, request-matched reply playback, explicit browser failure states and separate microphone/speaker mute controls.
- Bundle the new Seneschal companion with six animations, camera controls, floating/docked layouts and full-screen voice view.
- Add local original/Afterlight wallpaper scenes, scene actions and motion controls without external art hosting.
- Add hover/hold feature explanations, English/Persian UI, RTL-safe paths and translated dynamic panel messages.
- Refine mobile Options, completed-tool collapse, non-overlapping notices/composer layout, compact sidebars and bounded hover motion.
- Publish current source/tests, plain-language usage and private-access guides. Exclude local runtime files and replace developer-specific paths with explicit inputs.
- Soften decorative wallpaper visibility on home and conversation views while retaining personal visibility settings, animation and full-strength scene previews.
- Update the interface screenshot and package the current workspace with the existing Windows/WSL installer. OpenCode, provider accounts and model/browser runtimes remain separate prerequisites.

## 0.2.1-beta.19 — 2026-10-12

- Check and update Seneschal and OpenCode independently; explicitly label unavailable updates and keep engine upgrades on the installed major version.
- Match the engine launcher's shell environment for update checks and fix unreadable service error responses.
- Embed the local Agent Trail dashboard with narrowly scoped frame permissions and an external-window fallback; add session-filtered chat activity for recorded tools and provider-reported summaries.
- Simplify the composer with a unified Voice control, secondary agent settings under More options, and browser controls retained in the inspector.
- Improve prompt contrast and compact sizing, restore a persistent Latest navigation button, and add a draft-preserving collapse control for reading.
- Fit maintenance dialogs to the viewport with responsive cards and internal scrolling.
- This remains a beta: live WSL upgrades and dashboard embedding require on-device verification. Private model reasoning is not exposed.

## 0.2.1-beta.18 — 2026-10-12

- Render Markdown tables, headings, lists, quotes, and fenced code as readable, escaped HTML; keep wide tables keyboard-scrollable.
- Add Settings → App updates with GitHub release checks, checksum-verified downloads, backups, restart, and preservation of local data/config/runtime.
- Add Settings → Agent activity with session filters, expandable live events, pause/resume, and JSON export.
- Integrate optional Agent Trail 0.1.7 installation/launch in WSL for persistent OpenCode history and replay. Requires Node 22+; installation and startup errors are reported rather than hidden.
- Automatic updates require a published release ZIP with a GitHub SHA-256 digest. Git source checkouts are not overwritten.

## 0.2.1-beta.17 — 2026-10-03

- Keep approval requests visible while a session is working and through delayed permission snapshots, instead of briefly flashing and disappearing.
- Route approval polling and replies through the session's actual working directory so moved or reorganized sessions remain actionable.
- Add safe project display-name editing without renaming folders, moving files, or changing tool working paths.
- Add direct links to OpenAI's official Work and Codex usage dashboard from the sidebar and Workspace settings.
- Normalize session status payloads across engine response shapes and extend smoke coverage for approvals, project labels, and usage controls.

## 0.2.1-beta.16 — 2026-09-15

- Make session renaming open reliably and add persistent project organization without changing a session's original tool working folder.
- Store project assignments in Seneschal's local data so engine refreshes cannot silently undo them; support WSL paths, Windows paths, and existing named project entries.
- Preserve the exact selected plan when sending one response to Agent Board and save a usable default team before optional AI customization.
- Prevent old or partial assistant replies from completing a new board run, enforce the configured parallel-agent limit, and make stop controls cover agents that are still starting.
- Improve conversation readability, responsive composer wrapping, narrow-window inspector behavior, and visual distinction between navigation, board, and inspector sections.
- Add GPT-6 Astra to the requested OpenAI catalog and the locally configured quantized Ternary Bonsai 27B runtime.
- Improve hidden-launcher diagnostics and avoid treating harmless native stderr warnings as startup failures under Windows PowerShell 5.1.
- Add behavior tests for durable project assignment, exact plan handoff, current-run completion, and parallel scheduling.

## 0.2.1-beta.15 — 2026-08-31

- Separate Agent Board history and its internal worker sessions from ordinary Sessions, pinned Sessions, archives, project counts, and command search.
- Add a dedicated **Board history** entry in the left sidebar with a saved-board count.
- Replace the ambiguous restore flow with **Open board**, which loads the exact saved team without resending its plan or running the Board Architect again.
- Keep the background-animation control in the sidebar and Settings so the top navigation remains focused on primary work controls.

## 0.2.1-beta.14 — 2026-08-31

- Generate an Agent Board from one selected plan response with automatic roles, tasks, dependencies, access, and concurrency.
- Add visible agent-to-agent correction requests, supervisor-led acceptance and rework, and bounded retry passes.
- Add local Agent Board history with restore and safe record deletion.
- Repair stale Playwright launchers at startup and foreground the visible agent-controlled browser window.
- Move panel controls into their sidebars, minimize right-side sections independently, and simplify the top navigation.

## 0.2.1-beta.13 — 2026-08-30

- Upgrades the optional VS Code companion from a project launcher into a full in-editor Seneschal workspace
- Adds connected-provider model selection, project session selection and creation, and session-specific model memory inside VS Code
- Adds Plan and Build modes, explicit current-selection or current-file context, response and tool-activity history, stop, approval notices, full-session opening, and Source Control review
- Keeps the Seneschal panel independent from GitHub Copilot: provider accounts and models remain controlled by Seneschal/OpenCode
- Refreshes the local authenticated VS Code connection whenever Seneschal starts, so the installed panel also works when VS Code is launched directly
- Adds a local-only companion fallback for upgraded installations whose older elevated Seneschal process has not restarted yet
- Packages the Activity Bar icon, webview UI, and updated companion documentation in the release installer

## 0.2.1-beta.12 — 2026-08-30

- Repairs legacy Playwright launchers that were permanently hard-coded to hidden mode, then reconnects only Playwright so other sessions keep running
- Detects direct browser requests, URLs, and the common `playwrite` misspelling before a task starts, enabling the visible agent-controlled Brave window automatically
- Lets an existing planning session become the Agent Board's retained source brief without copying or losing its conversation
- Adds per-agent model, role, access profile, multi-agent dependencies, live provider summary/tool activity, individual stop, edit, retry, and retained-session controls
- Makes the Supervisor a normal configurable agent that can use any connected model and wait for every required worker
- Adds guided Agent Board onboarding and makes the distinction between provider summaries and private chain-of-thought explicit
- Adds an optional VS Code companion with a Seneschal status-bar button for opening the current project, choosing a project session, or creating a new project session
- Adds a fresh privacy-safe Agent Board screenshot and packages the companion extension in the installer and release ZIP

## 0.2.1-beta.11 — 2026-08-30

- Adds a persistent Agent Board backed by real OpenCode sessions
- Adds configurable parallelism, dependency waiting, labelled handoffs, retained session links, pause/stop controls, and a Planner → Builder → Reviewer → Supervisor starter team
- Adds a local Visual Studio Code bridge for opening the current WSL project or an exact file, line, and column
- Automatically enables the visible Playwright Brave window for explicit browser prompts, including prompts typed directly into a session
- Preserves other running sessions when browser visibility changes by reconnecting only the Playwright MCP bridge
- Adds updated privacy-safe workspace and Agent Board screenshots
- Expands installer cleanup through beta 10 while preserving the single Seneschal desktop shortcut

## 0.2.1-beta.10 — 2026-08-30

- Keeps each session's selected model independent instead of changing every session
- Makes session switching explicitly preserve and report work continuing in the background
- Labels command-palette model changes as applying to the current session only
- Restarts only the Playwright MCP connection when browser visibility changes, preserving every running session
- Reads visibility from the exact Playwright launcher configured in OpenCode so the visible Brave window actually opens

## 0.2.1-beta.9 — 2026-08-29

- Adds confirmed Delete controls to normal, pinned, and archived session rows
- Adds confirmed local message deletion while accurately preserving OpenCode source transcripts
- Adds safe project removal from Seneschal without deleting project folders, files, or sessions
- Makes Browser tasks enable visible Brave before the prompt is sent instead of silently running headlessly
- Blocks a Browser task with a clear restart instruction when the visible bridge backend is stale

## 0.2.1-beta.8 — 2026-08-29

- Adds per-conversation message pinning with a compact pinned-message shelf
- Adds persistent session pinning with pinned sessions sorted to the top
- Adds a dedicated pinned-sessions sidebar section with its own count and minimize control
- Adds reversible local session archiving with an archive counter and restore action
- Adds an Archived sessions manager in Settings with one-click restore controls
- Adds reversible local message archiving with a session archive counter
- Adds independent minimize controls for Projects, Sessions, and pinned messages
- Adds a visible Brave switch for the actual Playwright MCP browser
- Restarts only Seneschal's Playwright bridge when browser visibility changes

## 0.2.1-beta.7 — 2026-08-29

- Makes every Desktop shortcut click open Seneschal directly in Brave
- Reopens the authenticated workspace when the background server is already running
- Waits for an in-progress startup instead of exiting silently
- Discards stale instance locks left behind by a previous Windows boot

## 0.2.1-beta.6 — 2026-08-29

- Reworked Workspace Pulse into fixed six-second buckets with stable magnitude scaling
- Separated genuine model/tool work from ambient connection and status events
- Added clear Work and Ambient legends, rolling counts, and per-bucket explanations
- Added privacy-safe README, GitHub social-preview, and LinkedIn launch artwork
- Expanded the public README with an accurate interface overview
- Added a practical LinkedIn launch kit with post copy, project copy, alt text, and asset guidance

## 0.2.1-beta.5 — 2026-08-28

- Replaced the original decorative Workspace Pulse bars with a rolling one-minute OpenCode event chart
- Separated last-minute activity, session event total, connection status, and engine version
- Added safe migration of local instructions and settings from the legacy OpenCode Atelier installation
- Added automatic backup and migration of the legacy Digital Servant agent identity to Seneschal
- Fixed the installer crash when WSL is paused or returns no output
- Restored compatibility with the Windows PowerShell 5.1 JSON parser
- Detects OpenCode through the same interactive Bash environment used by the working launcher
- Migrates legacy Playwright and Blender launchers before removing OpenCode Atelier
- Updates live OpenCode MCP paths and agent labels to Seneschal with a configuration backup
- Removes obsolete Digital Servant shortcuts and superseded beta installers only after migration verification
- Shows a clear launcher error and saves `data/launcher.log` instead of failing invisibly

## 0.2.0-beta.1 — 2026-08-28

- Renamed the product from Digital Servant to Seneschal
- Updated the agent identity, installer, desktop shortcut, interface copy, and public documentation
- Added organized locations for brand assets, README screenshots, and runtime imagery
- Added safe serving for local interface images under `/workspace/assets/`
- Kept legacy local preference keys and environment variables readable during migration

## 0.1.0-beta.1 — 2026-08-28

- First public beta
- Localhost-only secure proxy for OpenCode
- Plan, Build, and Chat roles
- Approval profiles and visible tool state
- Model, thinking, session, message, and composer controls
- Instruction and reusable skill editor
- Attachment and JSON normalization support
- Voice input and spoken-response controls
- Optional browser and Blender status surfaces
- Matte day/night themes and switchable motion backgrounds
- Windows installer with WSL detection and desktop shortcut
