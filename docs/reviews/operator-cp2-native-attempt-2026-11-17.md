# Native credential qualification attempt — 2026-11-17

Source runtime eca896da23089e617581f792e6ffa3e3ce4068fa (subsequent acceptance docs only). Optimized native candidate built successfully with the repository cargo wrapper in 6m50s. Binary SHA-256 7ad4c2c026229f5e11acaf125d8b81f590add21e4ef9bd8723f38cd7b8dc1b09. Fresh E: storage/WebView2 roots; no debug credential-provider hooks, no installer execution.

NATIVE-CRED-01 OPEN: guided setup reaches "Waiting for the secure prompt…". In the final visible attempt the user explicitly reported "No separate dialog is visible". The OS/native prompt's actual visibility, cancel and key-store path therefore did not pass. No key was entered, no model list or generation requested. UI accessibility confirms waiting state; the reference ledger records the host-minted synthetic-test reference. Process was stopped rather than claiming a successful prompt cancellation. Root cause is NOT established. Source uses hwnd_parent=null in provider_credentials.rs; that is an inspection lead, not proof of causality. Microsoft documents optional parent ownership: https://learn.microsoft.com/en-us/windows/win32/api/wincred/ns-wincred-credui_infow .

Harness incidents are separate: direct pnpm desktop build lacked Cargo on PATH (fixed by repository wrapper); first reference instrumentation observed the wrong invocation binding; a hidden-window attempt was stopped and replaced by a visible process. These are not product findings. Computer-use rules prohibit automating authentication dialogs; the human was asked to operate the prompt, and reported none was visible.

Cleanup: independent fresh native process queried all three host-minted test references through owner IPC; all absent (PASS_ALL_OWNED_TEST_REFERENCES_ABSENT). Owned processes/lease released. Existing installed app untouched. Prior focused browser lifecycle acceptance 19/19 remains valid; it did not certify native CredUI.

Owner subsequently requested the installer be finished for manual self-testing. Build may proceed with this known limitation disclosed; no native acceptance/promotion claim follows from artifact delivery.
