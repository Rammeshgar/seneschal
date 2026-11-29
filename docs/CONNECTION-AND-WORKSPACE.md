# Connection and workspace guide

## Keep your phone paired

1. Keep the PC awake, online, and running Seneschal. Keep Tailscale connected on both devices. Phone Access must be running on the PC.
2. Open the private address in the same normal browser each time. Private/incognito tabs and clearing site cookies remove pairing.
3. When pairing, leave **Remember this browser for 30 days** checked on your own device. Uncheck it on a shared device for a 12-hour session. Existing 12-hour sessions keep their original expiry; pair once with the new option to use 30 days.
4. Close the tab when finished. **Sign out** forgets that browser. **Stop phone access** on the PC revokes all browsers and unused pairing codes; it is not a pause button.

The 30-day limit is fixed, not extended silently by background traffic. Access still requires the configured Tailscale owner identity, an encrypted private connection, and the paired browser cookie. PC controls can revoke a browser immediately. Rebooting the gateway preserves unexpired pairings; after restarting Seneschal, start Phone Access again if it is stopped.

A sleeping or disconnected PC cannot serve Seneschal. When the phone returns online or wakes, the app refreshes its state without resending messages or approval decisions. A temporary network failure does not require a new pairing code. Actual expiry shows a reconnect link and keeps an unsent draft on screen so it can be copied first.

## Read and write without overlap

Messages stay above the input on desktop and phone. The input, permissions, and questions reserve their own space beneath the message history. Growing the draft or opening a decision reduces the visible history area instead of covering a reply. When following the latest reply, the end of the conversation stays visible above the input; scrolling up lets you read older messages without being pulled back down. The welcome screen keeps its existing layout.

Permissions and questions remain separate decisions; neither is accepted automatically. Long content scrolls within its own pane. Sidebar restore controls stay anchored at their original edges.
The conversation-step navigator sits in the history's side gutter. It does not add blank space after the last reply and is hidden in very short views or when a message is maximized.

## Project instructions

In Instructions Studio, open **Project instructions**, then choose **Project to edit**. The list includes project folders already added to Seneschal. Add a new folder from Projects first. Selecting a folder does not move or switch the current conversation. Save and Undo apply to the displayed project. Changing projects with unsaved edits asks before discarding them. An unavailable folder leaves an error instead of silently saving somewhere else.

Project-rule writes remain PC-only. On a phone, the selector can read project instructions, while save controls explain that changes require the host PC.

## Pin messages

Use **Pin** in a message's Actions controls. The pinned shelf appears immediately above the scrollable history and opens when a new pin is added. Select a pin to jump to the original message. Use **Unpin** on the message to remove it.

Pins are saved for that conversation in this browser. They are bookmarks, not extra instructions for the model, and they do not synchronize between separate browsers or devices. Clearing site storage removes these local bookmarks.

## Defaults and your preferences

The project name beside the input follows the same saved project name as the sidebar, including renamed projects. An imported or regrouped conversation may still use a different tool folder; the session header shows that folder separately. Changing a display name does not move files or retarget tools.

Day/night changes use an approximately 0.8-second daylight-rise or nightfall dissolve, with a gentle depth effect and a sliding switch thumb. Clicking elsewhere or typing settles the effect immediately. Rapid toggles keep the last choice. Reduced-motion settings and browsers without animation support use an immediate switch. Drafts, scroll position, active tasks, and voice choices are preserved.

The floating mascot has a resize grip at the right end of its bottom controls. Drag it with a mouse or finger, or focus it and use the arrow keys. Clicking or pressing Enter opens Larger/Smaller options; Escape returns to the handle. The compact card stays wide enough for its controls to fit on one row. Sidebar-docked and full-screen views manage their own size, so the floating resize grip is hidden there.

New browser profiles show Projects, Sessions, Permissions, and Workspace Pulse expanded for discoverability. Existing choices are preserved. Completed Bash results remain collapsed, while running tools and errors stay visible. Cloud voice requires consent, microphones start only through voice controls, tools follow the configured approval policy, and no paid fallback is enabled by these changes. Models come from connected providers; no demonstration account or model is added.

These defaults do not reset your existing instructions, model, theme, wallpaper, voice choice, or approval policy.


## Companion layout, appearance and Creator

See [Creator and appearance](CREATOR-AND-APPEARANCE.md) for responsive companion controls, coordinated Day/Night changes, local panel creation, phone use and version recovery.
