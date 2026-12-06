# Personalization and clear approvals

## Try memory

1. Open **Personal Memory** from Home, **Memory** from the composer, or the Workspace or Settings menus. Choose a memory mode directly in **Overview** and select **Save mode**. Assisted is recommended to start; memory is off by default.
2. Change your choice from Overview whenever you like. Switching modes does not remove saved records or change provider-sharing preferences. Use **Privacy & sharing** for more detailed use/learning options, and to choose which connected providers may receive shared notes. No provider is opted in automatically.
3. Add a preference manually, such as “I prefer concise answers.” To share it with selected cloud providers, choose Selected providers for that record; Local only keeps it eligible only for the verified app-managed local Bonsai model.
4. For a project memory, select an ordinary conversation in that project's actual working directory. Global notes follow you between projects; project notes are only retrieved in that verified scope.
5. Send an ordinary chat message. The memory indicator shows which approved notes were included. If no note is relevant, none is added. You can review or edit the notes in the Memory Center.
6. Say “Remember that …” or use `/remember` to open a reviewable entry. `/forget` searches saved memories so you can choose what to delete; `/memory` opens the center.

## Learning, scopes and privacy

- Memory is stored in the host's protected `data/memory` directory, separately from original OpenCode records and optional Activity history. It is not part of the downloadable app or routine activity logs. It is not an encrypted vault; use your operating system's storage protection and avoid sensitive information.
- Manual, Assisted, and Automatic modes never change the model, tool settings, agent roles, project instructions, or permission policies. Automatic learning is limited to narrowly recognized low-risk style preferences; uncertain or conflicting preferences require review.
- Learning inspects only short user-authored text from a matching completed managed turn; files, referenced transcripts, assistant/tool content, and hidden reasoning do not automatically become memories. No additional cloud-model calls or embedding service are required.
- Memory is selected locally with a bounded multilingual relevance rank. Only selected notes are attached to the current ordinary prompt, in addition to existing instructions. Phone memory is off by default and must be explicitly allowed on the PC. The phone shows a reduced disclosure and can toggle its conversation memory; managing the complete library, import/export and history review are PC-only.
- A selected cloud provider receives the approved shared notes attached to the prompt. The OpenCode history and prior model responses may retain information already supplied; a paired browser that has chat-history access may see previously supplied conversation context. Phone memory controls new memory use, not deletion of earlier history. Switching providers in an existing chat after local-only context was used is refused on managed sends; start a new chat. External engine clients, Creator, engine slash commands and automated Board prompts are not routed through memory. This is not an account-wide provider retention guarantee.
- No memory excludes a conversation from new retrieval and learning, including future historical reviews. Restoring retrieval does not make the excluded chat eligible for learning again. No memory is not an incognito chat and does not delete the original conversation.
- Forget/delete clears saved records and derived suggestions and retains minimal exclusion markers to prevent rediscovery. Previous engine transcript contents, exported files and provider-held copies remain separate. Clearing memory intentionally suppresses automatic relearning until you enable it again.
- Previous-chat review is a separate opt-in: open a specific existing chat, choose review, and inspect proposed notes from at most 40 recent messages. This does not scan all history, upload the transcript, or automatically accept its suggestions.
- Exports contain approved records only, not source IDs or sharing settings. Inspect the preview before importing. Imported memories are local-only until explicitly shared; project scopes must be confirmed. The app's updater preserves the host data folder. You control separately saved exports and backups.

## Approvals

Each permission card now shows a plain-language description derived from the engine's reported permission type, the actual conversation, and bounded request data. The stated reason is the agent's own description, not an independent guarantee. Expand technical details for the original reported targets. Never approve a request just to dismiss the card.

Allow once and Reject remain direct explicit choices; remembering an approval is separately reviewed. It shows the precise engine-proposed pattern and scope before confirmation. Broad patterns are clearly labelled. Remembered scope is verified only for tested OpenCode V1 versions (1.18.21 and 1.19.0); for these, approved patterns live in the directory-scoped engine instance until it restarts. Unknown versions or missing metadata do not expose a broad approval. No new permission route, automated approval, or policy authority is added.

Unattended document tasks are a separate local workflow, not an engine approval preset. Each run requires a fresh confirmed list of ordinary input-file copies, a chosen connected model, a result name and expiration. It uses a fresh verified tool-disabled engine conversation in an app-owned workspace, never answers a native permission request, and only creates a new plain-text result in its managed result area. Revocation cuts off further work and prevents an incomplete output from being committed. A browser close does not cancel an admitted local document job; a host restart does not replay it. Native project and conversation permissions remain independent, including any previously allowed operations in Trusted Build. Do not select sensitive files for model processing.

Preapproved task reads are a separate opt-in for normal Build conversation context. The PC stores explicitly selected ordinary text copies only in memory until a single matching typed Build send. It verifies the conversation's actual directory and the exact selected model again before adding the copies as untrusted reference data. No native permission request is answered and no tool permission is granted; unused authority expires or can be revoked immediately. Submitted copies become ordinary conversation context and cannot be recalled from the model. The same scope is never resent automatically, including after an uncertain delivery. Do not select sensitive files and be mindful of subsequent provider changes.

In Settings → Manage access, you can enable a brief local voice alert. It is off by default, speaks no request details, requires an available local device voice, honors the speaker mute, and does not interrupt Talk.

## Compatibility and verification

Node 20 remains supported. Memory uses versioned, bounded atomic local storage, with a user/SYSTEM-only Windows folder ACL and no extra package/runtime installation. If the folder, store or engine context cannot be safely accessed, ordinary chat continues without new memory context. Saved preferences and manual instructions remain separate.

Synthetic tests cover scope and provider boundaries, memory-disabled sessions, corrupted state, learning only after the completed matching turn, deletion and restoration, approval review, phone management boundaries and responsive layouts. No live provider account or personal conversation is required for the fixtures.

Beta 28 also carries the exact qualification fixtures inside the app's managed scripts directory so older updaters that omitted the tests directory can recover them during verification. Updated fixture files are backed up locally. Maintainers should stage test changes and run `scripts/build-qualification-bundle.ps1` before creating a release archive.
