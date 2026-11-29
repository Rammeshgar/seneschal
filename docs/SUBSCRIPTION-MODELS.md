# ChatGPT subscription models in Seneschal

Owner update: newer models are confirmed working in Seneschal. The diagnostic history below explains the previous allowlist issue; newer-model access is no longer an outstanding task. The later question-controls change expands the private-access verifier to 55 checks.

Status: owner-terminal diagnostics confirmed the cause after a successful full restart: all four newer models are registered, but both effective and global OpenAI configuration whitelist only the three GPT-5.6 models. The provider therefore reports only those older entries. The source and installed registration helper now extend an existing OpenAI whitelist with the four requested IDs. Fresh verification and one full host/engine restart are required; actual newer-model responses are not yet verified.

Read-only confirmation after activation: run `node scripts/inspect-model-catalog.cjs` from the installed App directory. It requests only local engine health, effective config and provider metadata, projecting version, OpenAI model IDs and filtering flags. It does not print credentials, model/provider options, prompts or history, and makes no config/auth/restart changes. Expect the four requested IDs in the existing whitelist and in reported OpenAI models. Two synthetic projection tests pass. The assistant's attempt to read the live endpoints was denied with EACCES, so live confirmation must come from the owner terminal.

The `openai` provider is separate from OpenCode Zen (`opencode`). Its existing ChatGPT sign-in remains in OpenCode. This change neither creates API credentials nor changes provider endpoints, default models, approval rules, or history.

New Seneschal-owned engine launches receive GPT-6.1 Sol, GPT-6 Sol, GPT-6 Luna and GPT-6 Astra definitions through OpenCode's supported `OPENCODE_CONFIG_CONTENT` environment setting. This removes dependence on Windows being able to read the WSL config through a UNC mount. Existing inline configuration is preserved; invalid inline configuration stops startup rather than being discarded. Tool-call and text/image capabilities are explicit so the picker does not reject a newly registered model with no built-in metadata.

These definitions register model IDs, not subscription entitlements. The picker continues to display engine-reported models only. A provider's availability or permission to run a model must still be verified using that account. No paid API fallback is added.

An existing OpenAI whitelist is extended without dropping its entries, changing the blacklist, or introducing restrictions into a previously unrestricted configuration. Repeated registration does not duplicate IDs. The persisted catalog update and inline launch configuration use the same helper. Other providers, sign-in, default selection, and approval settings are preserved.

## Activation

1. Run the installed `scripts/verify-private-access.ps1`. Expect 55 passing synthetic checks, including the optional Moli adapter and question-controls checks added later. The earlier focused model-registration check passed; the expanded isolated suite has not been run in the assistant session because Docker is unavailable.
2. Save work and let all PC and phone tasks finish. Run `scripts/restart-seneschal.ps1` on the PC and type `RESTART` when prompted. A PC reboot is not required. The script verifies the Windows host and the loopback engine on port 4097, including the engine command, local credential fingerprint, and process start time, before stopping them and requesting a fresh launch. Unknown ownership or denied WSL/CIM access blocks the restart; it never terminates the whole WSL distribution or other Node apps. Closing a browser alone does not reload the engine.
3. Refresh the model picker on the PC. Confirm the newer entries appear under OpenAI, not Zen. Select GPT-6.1 Sol and confirm a normal response using the existing subscription sign-in.
4. Start phone access from Seneschal and pair if needed, then confirm the phone shows the same catalog.

Do not publish private access, replace OAuth with an API key, terminate unrelated WSL processes, or repeatedly restart active tasks to make a model appear.

The restart helper has nine passing synthetic checks with mocked processes/WSL and a passing PowerShell parser check. The host start time is now compared within the same native process API; it is not compared directly with a lower-precision CIM date. CIM identity and command checks remain in place, and any changed native tick is rejected before stopping. The owner's previous attempt stopped at the cross-API timestamp check before any kill; live timing details were unavailable in the assistant session, so a precision mismatch is a plausible cause rather than a measured finding. Bash syntax validation was blocked because Windows denied the Git Bash runtime access; this is not a passing or failing Bash syntax result. No successful live restart has been qualified from the assistant session; WSL access is denied here. If engine shutdown cannot be confirmed after the host stops, no new host is launched. Run it from your normal PC terminal and report its exact result before calling the newer models operational.

Sources: [OpenAI model availability](https://learn.chatgpt.com/docs/models), [Plus plan access](https://learn.chatgpt.com/docs/pricing), [OpenCode inline configuration](https://github.com/anomalyco/opencode/blob/v1.19.0/packages/opencode/src/config/config.ts).
