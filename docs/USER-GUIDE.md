# Getting the most from Seneschal

## Install using the tools you already have

Extract the release ZIP and open `install.cmd`. Setup asks for three items:

1. **Node.js on Windows.** Accept the detected executable, enter the folder containing node.exe, or type `browse` to select it.
2. **Linux distribution.** Select an installed WSL distribution from the list. Ubuntu is recommended. Open your chosen distribution once and complete its first-run account setup.
3. **OpenCode inside that distribution.** Accept the detected executable, enter its Linux path or containing folder, or type `browse` to select it through Windows Explorer.

Setup checks each prerequisite before installing. If one is missing or fails validation, correct its location or install it first. You can cancel and rerun setup later. OpenCode currently runs through WSL; the Windows-native OpenCode executable is not used by this installer. Connect your model provider inside the chosen Linux distribution.

For existing Seneschal installations, quit the app before rerunning setup from an extracted release. The saved paths appear as defaults and can be replaced independently.

## Start with one project and a small task

Open Seneschal from its desktop shortcut, connect a provider through OpenCode and select a project folder. Choose a model in the top bar. Start a new conversation when changing the folder in which tools should work; moving a conversation between sidebar groups does not change the engine's original working folder.

Use **Plan** to understand a task before changing files, **Build** to carry it out with your configured permissions, or **Chat** for a conversation without active tools. A useful first request is: “Read this project's instructions and explain its structure. Do not change anything.”

## Understand decisions before approving them

Open **Permissions → Manage** to choose the policy. Tool availability and tool approval are separate: making an integration available does not grant permission to use it. The approval card describes the reported action, its target, the agent's stated purpose when supplied, and possible impact; technical details remain expandable. **Allow once** applies to the pending request; **Reject** denies it. **Remember approval** is secondary and only enabled when the installed engine scope is verified. On tested V1 engines, matching requests in the same actual working directory may be covered across chats until the engine restarts, so review and confirm the exact patterns before saving. Optional voice approval alerts use the selected reply voice and honor the speaker mute control.

**Manage access changes a global preset, not a single project's permissions.** Trusted Build reduces prompts for Build edits and commands, while other approvals remain possible (including external-directory, web, browser, Blender and task actions). Plan and Chat remain restricted. Project configuration, custom agents, saved conversation rules and engine behavior may differ. The saved preset estimate and current engine-reported entries are separate, and neither guarantees a particular approval decision. A patterned read rule is not blanket allowance. After saving, finish active tasks, run the installed `scripts/restart-seneschal.ps1` in PowerShell, review its confirmation, then recheck the engine-reported configuration. Closing or hard-refreshing the web browser alone is not an engine restart. Existing pending requests remain decisions for the user.

**Preapproved task reads** work inside a normal Build conversation. Open the Workspace menu beside the composer or Manage access, choose the Preapproved task reads control, and select up to eight ordinary `.txt`, `.md`, `.csv` or `.tsv` files (192 KiB total), including explicit copies of files outside your project. Confirm the conversation, model, input list and 5–60 minute expiration. The host temporarily holds those selected text copies; only the next matching typed Build message includes them, as ordinary reference data. Your agent can use their contents without needing a native file-read tool for the copies. This does not open arbitrary directories or approve commands, edits, skills, delegated tasks, browser or network actions. It does not answer an existing native permission request. Ordinary Build permissions are unchanged.

Use the status/Revoke control beside the composer or reopen the Preapproved task reads panel at any time. Revoking or expiry withdraws unused authorization immediately; restarting the host clears all pending scopes. To change the conversation, model or files, revoke and make a new explicit scope. A used scope cannot be sent again. Initial authorization and attachment are PC-only. Once submitted, copies may be present in ordinary conversation history (including any paired device allowed to view that chat) and provider processing; revocation cannot recall them. Start a new conversation if you later change providers and do not want that previous context included. Never select secrets, credentials or sensitive reference files without considering model disclosure.

**Unattended document tasks** are separate from the global engine preset. Open an ordinary conversation with a connected model, then choose Unattended document tasks in the Workspace menu beside the composer or in Manage access. Select up to eight ordinary `.txt`, `.md`, `.csv` or `.tsv` files (192 KiB total), including reference files you explicitly choose from another folder, and enter a summary, draft, organization or review task. Choose a new `.txt` or `.md` result name and a time limit. Review your input list, the selected model, and the explicit consent before starting. Only the selected document copies and task instructions are submitted; the provider's normal limits and privacy rules apply. The model runs in a separate, tool-disabled conversation, and Seneschal stores the completed plain-text result inside its own local result area. The project files are not changed or overwritten. Download the result from the task panel to save it wherever you choose.

The host can continue a document task while the browser is closed, provided Seneschal and the PC remain running. Open Unattended docs to see its status and result or select **Revoke** at any time to withdraw approval for further work and prevent the unfinished result from being saved. A completed result is not undone by revocation, and text already sent to a provider cannot be recalled. To change the input or model scope, revoke the current job and authorize a new one. An expired or interrupted task is not automatically replayed. The recent task list is kept in the running host; completed output files remain in Seneschal's `data/unattended-documents/results` directory after a restart. Commands, arbitrary file edits, directory-wide access, browser and network tools, delegated tasks, and unknown actions remain under the ordinary native approval system. To work directly inside another directory, make it an actual project working folder and use the native approvals for that project. Do not select sensitive files or secrets as document inputs.

The **Before leaving a task running** section shows your selected role and the conversation's actual working folder. It flags a mismatch between the saved Trusted Build preset and the engine-reported Build edit/command entries, and reports separate entries for skills, external directories, delegated tasks and web tools. Use **Recheck engine** to refresh those entries without changing anything. Before leaving, make sure your task uses the intended project folder and review its needed permissions; actions outside the approved scope can still pause the task.

An older conversation may have saved blanket tool overrides. Seneschal asks before migrating them and stops if the migration cannot be confirmed. Cancel preserves the draft and sends nothing. That migration dialog is different from the approval for the next tool action. See [permission correction](PERMISSION-OVERRIDES.md).

Questions are separate again: an agent can pause to ask for information without requesting a tool permission. Answer or dismiss the specific question card. See [question controls](QUESTION-CONTROLS.md).

### Personalization & Memory

Open **Personal Memory** on Home, **Memory** beside the input, through Workspace, or Settings. It is off until you choose otherwise. From the Overview, change the memory mode at any time. **Manual** saves only explicit entries; **Assisted** offers local suggestions for review after completed messages; **Automatic** additionally saves only narrowly recognized low-risk preferences. Use and learn are independent. Select provider sharing, project scope, and No memory for a conversation. Review exactly which memories were added to the last managed prompt. See [memory and approvals](MEMORY-AND-APPROVALS.md) for privacy, compatibility, and recovery details.

## Keep the conversation comfortable

Upload is next to the prompt. Open **Options** for Skills, Thinking and Agent settings. Voice, Mascot and Send/Stop stay easy to reach. Stop remains available while the agent is working.

Completed Bash and other tool results start compact. Expand the result when you need its details; running tools and errors remain visible. The message Actions menu contains message controls such as copy, pin, edit and retry.

Collapse a sidebar to keep its shortcut icons without losing the main conversation. The collapse controls stay at their established edges. The arrow at the end of the chat header collapses its extra actions while retaining the title, live status, and Stop control. Restore it using the same arrow; this preference is saved on your device. Hover over a control or focus it with the keyboard for a short explanation; on touch screens, hold it to read the explanation without activating it. Press Escape to dismiss help. Choose English or فارسی in Settings. Persian mode changes interface copy and reading direction while preserving chat content, file paths and drafts.

## Voice and the mascot

Click the main Voice button to start or stop the current mode. Use its dropdown arrow to change voice options.

- **Browser voice** uses the speech capabilities provided by the browser and operating system. Availability and audio processing vary by browser.
- **NVIDIA cloud voice** is optional and requires supported NVIDIA access plus explicit cloud-audio consent. Audio and reply text are processed by NVIDIA for speech. Developer access may be limited; it is not a promise of unlimited free use. The server keeps the API key out of the frontend. The current integration uses its configured speaker; it does not offer a general speaker catalogue selector.

Use the laptop microphone or open the private phone page and allow that device's microphone. Speech output and the chat model are separate choices. Mic mute and speaker mute are separate controls; muting one does not stop the entire conversation. If access fails, inspect the displayed error instead of assuming another service was selected.

The **Speaker** button beside Voice is on by default for new typed messages. It reads the final reply to the message you sent from this browser, without using the microphone. Click it again to switch off or stop playback immediately; your tasks and chat continue. The setting is remembered on the device. Standard playback uses a matching device-local voice; if the browser lacks one, the full reply stays in chat. The originating reply can play while the workspace is minimized if the browser permits playback. Open the **Voice arrow → Spoken typed replies → Reply voice provider** (also reachable from Settings). Choose Browser or NVIDIA independently of the Talk/microphone service. For NVIDIA, review and enable typed-only consent and check the reported provider configuration. If it is unavailable, the selected NVIDIA setting explains why and does not silently fall back to Browser. Switching to Browser withdraws typed-cloud consent. Other conversations, history and internal tool output are not narrated.

Optional **Voice approval alerts** follow the same selected reply voice. Under Voice settings, NVIDIA requires an additional, separate consent for generic approval alerts. This sends only a fixed English reminder, not approval targets, conversation content or microphone audio. NVIDIA remains silent if consent is missing or synthesis fails; no device-local fallback is played. The status identifies the actual audio route.

Turn on **Mascot** to show the Seneschal companion. Its authored 3D animations follow observed work, reading, research, editing, planning, tool activity, approvals, questions, connection state and voice in your selected chat. It handles real 3D props (book, keyboard, planning board and review tablet), with animated graphics on its monitor face. The character looks toward its activities and persistent performances repeat after a short rest; the expressive approval hop repeats only while approval remains pending. A completed turn is not proof that a task succeeded. Choose **Layout → Character animation**: Expressive (full performances), Professional (calmer motion) or Minimal (still expressive poses); reduced-motion and Pause are also supported. Use its header to move a floating card, Layout to adjust placement/size/camera, and Minimize/Maximize/Restore to change the view. Escape returns from the full-screen companion. The canvas can rotate around the character. Voice controls remain available in the companion; animation is approximate/audio-reactive rather than phoneme-perfect lip synchronization.

When room is limited by the approval card or composer, the floating companion can compact to a header to keep chat readable. Restore or maximize the character; its full-screen view shows the pending status and offers **Return to chat** (or Escape). A new decision brings the conversation back automatically so it remains reachable.

On the local Windows PC, click the **Desktop** monitor button in the mascot's header (or its Desktop control under **Layout**). This enables an independent, animated, always-on-top character above ordinary applications. While you're actively using the Seneschal workspace, the desktop character hides so you see only the in-app mascot. It returns when you minimize Seneschal or switch windows, without taking keyboard focus. Click and hold any non-interactive area, including the character or the status surface, to move it. Drag any of the four edges or corners when the resize cursor appears to change the window size; the character retains its proportions. Buttons remain independently clickable. The control distinguishes disabled, enabled and current window visibility; use it again or click the desktop companion's Close button to disable it. Your explicit opt-in is remembered when you reopen Seneschal; the helper is not a Windows startup service. If Seneschal stops reporting status, the helper shows a stale-connection message until fresh status arrives or the host closes. Windows Show Desktop, exclusive fullscreen and other topmost windows can behave differently. Animation style and reduced-motion preferences are respected.

**Talk on the desktop:** Leave the Seneschal workspace open or minimized with the intended conversation and model selected. Click Talk on the desktop mascot and speak when it indicates listening. One click captures one bounded voice turn, submits it through the ordinary selected conversation controls, and reads only that reply; another click is required to record again. Stop cancels capture, pending voice processing or playback, but does not cancel an already-submitted agent task. No new browser window opens. Desktop-local voice uses installed Windows speech capabilities; if they are unavailable, the mascot explains why. NVIDIA speech uses the selected cloud provider and its existing explicit audio/reply consent. No voice provider is silently substituted. The selected speaker and microphone preferences are respected. Speech data is limited to the explicit turn and is not retained by the desktop helper after use; messages sent to the conversation remain in its usual history. If the minimized workspace is disconnected, reopen it once to reconnect. The separate **Review approvals** shortcut opens the existing approval review; Talk does not change approvals or select a decision automatically.

## Activity and wallpapers

**Activity** provides Overview, Sessions, Usage and Service views. Prepare the optional local history service on the PC to inspect recorded history. Live progress captured in the current window and persistent indexed history are different sources. Usage estimates can be incomplete and are not provider invoices. See [Activity integration](ACTIVITY-INTEGRATION.md) and [startup](ACTIVITY-STARTUP.md).

Open **Wallpapers** from the sidebar or Settings. The collection includes original Seneschal scenes, five Afterlight worlds and still/geometry options. Gallery images are still previews; choose **Explore full scene** for animation and interactions. Visibility, scene activity, lights and frame-rate controls are local preferences. You can pause motion or keep conversations still. No speech permission or model call is needed for a wallpaper. See [atmospheres](ATMOSPHERES.md).

Use **Open Seneschal** on the floating desktop companion to return to the existing workspace window if Windows can identify it. Otherwise Seneschal opens a workspace window as a fallback. The Talk button still starts only an explicit voice turn.

## Work from your phone

Keep Seneschal running on the PC. Pair your own phone browser through the private Tailscale gateway; this does not move the engine into the cloud. See [private phone setup](PRIVATE-ACCESS-SETUP.md). Only the selected cloud providers process the requests sent to them; a private address does not change a provider's retention policy.

In a phone conversation, the compact header keeps the main chat actions close at hand. Open **More** for conversation actions and **Workspace** for the tools and guides; the composer keeps essential controls within reach while the transcript scrolls. Permission decisions keep their normal review flow.

If the PC Activity service is unavailable, prepare it there and optionally enable **Start Activity with Seneschal** for future host launches. The phone reads the available index and cannot administer the service.

## Larger tasks and integrations

For a task with independent parts, create a plan first and use **To board** on that specific response. Review the proposed roles, models, access and dependencies before running it. Downstream workers receive completed outputs from their dependencies. Use a supervisor for the results you actually want reviewed; more workers are not automatically better.

Browser automation, Blender and the VS Code companion need their own installed integrations. Making an integration visible does not approve its actions. A missing bridge should produce a status or setup error, not a promise that it is working.

## Update and recover

Source checkouts update through Git. Packaged installations use **Settings → App updates** for published ZIP releases; a new source commit is not automatically a packaged release. Finish active tasks before a host restart. Refresh each browser page after interface changes.

Seneschal attempts to reconnect and catch up after a lost connection without resending your prompt or approving work. An uncertain response is not an invitation to repeatedly click Send or Allow. Inspect the current state first. See [connection recovery](CONNECTION-RECOVERY.md), [backups](BACKUP-RECOVERY.md) and [security](../SECURITY.md).
