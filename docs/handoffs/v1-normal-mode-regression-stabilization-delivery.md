# Delivery handoff — v1 Normal-mode regression stabilization

Date: 2026-11-13. Branch: `muse/v1-normal-mode-regression-stabilization`.
Baseline: reviewer tip `089b84e8330309556195c2110a0c7fffe1810d2e`.
Accepted runtime `f5eacdc31f8037c4c66cf9972adb1d9462f033d7` and
`d0c2e82e` ancestry preserved. Tip: see MANIFEST.json.

## 1. What the Windows review closed, and what this checkpoint does

The Windows review (package
`anansi-v1-normal-mode-repair-windows-reviewed-2026-11-13.zip`, SHA
`41838b38…`, MANIFEST 43/43 verified, bundle verified in-repo, one
reviewer commit on `f5eacdc`) returned **PASS for U-W01, U-W02, U-W03,
CA-W01 and CA-W02 in focused Windows scope** — TSC 0, UI 377/377,
probes 4/4, guard matrix 6/6, core lib 354/354, six canonical browser
workflows, both preserved diagnostics — with overall checkpoint
promotion **HELD** for the remaining regression inventory. The five
findings are not reopened here: no file changed by the findings
repair is modified in this slice.

This checkpoint works the remaining inventory only, per the
accompanying Muse prompt, under the criteria committed first in
`docs/handoffs/v1-normal-mode-regression-stabilization-criteria.md`
(AC-S1..S17). No new features, no cloud Chat, no automatic memory, no
OAuth enablement, no model installation, no generated-code execution,
no pushes, no CI, no preview/installer promotion, no owner-data
changes.

## 2. Before/after per item

### 2.1 app_checkpoint (AC-S1, AC-S2)

- Before: `pairAndOpen` expected h1 `Checkpoint Workspace` after
  opening the workspace. Both Windows and Linux failed: the actual
  Advanced landing is the Dashboard.
- After: `pairAndOpen` asserts h1 `Dashboard`, the overview
  `.workspace-id code` equal to the opened workspace ID, and the
  workspace name in the overview region. The workspace-name h1
  belongs to the workspace view itself, not the landing; no Chat
  assertion was substituted (the mode here is Advanced by API
  setup). All lifecycle, search, dispatch, streaming/cancel,
  disclosure, and restart assertions are unchanged.
- Evidence: `logs/e2e-app_checkpoint.log`, 1/1. The full battery
  found the identical stale assertion in `artifacts.spec.ts`; it
  received the identical fix (criteria addendum committed first)
  and passes on rerun — see §4.

### 2.2 Connection workflow (AC-S3..S7)

- Before: after pairing with no workspace, the app showed the
  workspace-setup cards with the Normal nav fully disabled, and the
  Connection view was reachable only from Settings — which requires
  a ready workspace. There was no way to inspect the core
  connection, re-check readiness, or forget the browser session
  before onboarding completed. All three readiness tests failed at
  the removed Connection nav button.
- After: the app header has a **Connection details** button beside
  the connection status badge, always enabled, in both modes, at
  every stage (unpaired, paired pre-workspace, onboarding, workspace
  open). It navigates to the existing Connection view — the same
  pairing form, readiness details, Check again, and Forget session
  surface, not a duplicate. The Normal nav stays exactly five
  entries; the Advanced nav is unchanged. The Connection view offers
  **Back to workspace setup** while a client is paired but no
  workspace is ready, returning to the setup cards or the onboarding
  flow. No new API operations; the token stays in tab memory only,
  forgotten on reload; Forget session clears client, readiness,
  token, and error exactly as before.
- The readiness spec's `connect()` helper clicks Connection details;
  the first test additionally covers the Back return with the
  pairing still connected. All recovery, forget, token-persistence,
  layout, and keyboard assertions are preserved verbatim.
- Evidence: `logs/e2e-readiness.log`, 3/3; UI tests in
  `packages/ui/tests/normal-mode.test.tsx` (header entry in unpaired
  and paired static markup; five-entry Normal nav).

### 2.3 providers and vault routes (AC-S8, AC-S9)

- Before: providers step 4b clicked a `Workspace` nav button that
  does not exist; vault expected the Sealed vault region while
  sitting on the Dashboard, where it never renders.
- After: providers 4b routes Dashboard, then Manage workspace, then
  asserts h1 `Providers E2E Workspace`, then returns to AI
  Providers. Vault navigates Dashboard, then Manage workspace,
  before the Sealed vault assertions. Unmount-cancellation
  semantics, the `0 / 0` usage assertion, the under-8-seconds bound,
  and all vault authorization, backup, export, restore, lock, and
  restart assertions are unchanged.
- Evidence: `logs/e2e-providers.log`, 1/1; `logs/e2e-vault.log`, 1/1.

### 2.4 Narrow layout (AC-S10, AC-S11)

- Before: at 390 px the Linux document measured 398 px wide. The
  only overflowing elements were the header group, the LARP toggle
  frame, and the toggle button (right edge 397.7 px): the header is
  a non-wrapping flex row, and Linux fallback fonts run wider than
  Windows Segoe UI (Windows measured 390 px, no offenders).
- After: the header and the header group wrap (`flex-wrap`), so the
  badge and toggle move to a following line instead of overflowing.
  No `overflow:hidden` masking, no content removed, no control
  hidden.
- Evidence: `logs/verify-layout-390-320.log` — 390 px: width 390,
  zero offenders; 320 px: width 320, zero offenders (reviewer's
  measurement method). The reviewer pairing-layout probe is
  untouched.

### 2.5 LARP (AC-S12..S14)

- Dashboard: the quick-actions test clicked Dashboard controls while
  the fullscreen HUD intentionally covers them (the HUD takes all
  pointer events by design). The spec now exits via the documented
  global Ctrl+Shift+L toggle and asserts the HUD is gone before
  clicking Dashboard controls again. All original jumps (Ask, LARP,
  + New Project) are preserved. Evidence: `logs/e2e-dashboard.log`,
  6/6.
- The four LARP specs (navigation, entity, all-six-cinematic,
  somnia): diagnosis proves there is no genuine HUD hit-testing
  defect. `elementsFromPoint` at a dock button's center returns the
  button's own span, then the button, then the dock; the button's
  box is stable across 20 samples; raw mouse input switches views.
  The stall is frame-budget starvation under software rendering:
  `requestAnimationFrame` fires 121 times in 2 s before the HUD and
  after exiting it, but 4 times in 2 s (frames of 500–1000 ms) on
  the heavy 3D/entity views 1, 2, and 7, while cheap view 4 stays at
  60 FPS — so Playwright's RAF-dependent actionability cannot
  complete inside the click timeouts. On Windows with GPU
  acceleration the same clicks pass (larp-navigation 1/1 in the
  review). No product change, no spec change, no force clicks, no
  delays, no gating, no render-loop change: Windows behavior is
  kept byte for byte. The Linux failures are recorded as
  environmental; the Windows rerun owns the four specs. Diagnostic
  logs: `logs/diag-larp-click.log`, `logs/diag-larp-stability.log`,
  `logs/diag-larp-variants.log`, `logs/diag-larp-frames.log`,
  `logs/repro-larp-navigation-1.log`,
  `logs/repro-larp-somnia-1.log`.

### 2.6 Search (AC-S15)

- The live semantic workflow needs a real embedding runtime
  (`all-minilm:22m`); the lexical-fallback plumbing assertions pass
  and the failure is at the indexing step, with no local model or
  runtime on this VM. `search.spec.ts` is unchanged: no model
  download, no cloud inference, no skip/gate. The failure is
  recorded as an environmental prerequisite, separate from any
  synthetic plumbing evidence.

## 3. Preservation

- Diff vs the reviewer tip touches exactly the files this slice
  owns: the criteria doc, this handoff, `Workspace.tsx`, two CSS
  files, one UI test file, and five E2E specs. The preserved probes
  (`tests/reviewer-choose-ai-acceptance.test.mjs`), all three
  reviewer diagnostic specs, `playwright.reviewer-normal.config.ts`,
  and `docs/BUILD_STATUS.md` are untouched. No file changed by the
  findings repair is modified.
- The `crates` tree hash is identical to the accepted runtime
  (`465b371f548dcfd615156bceb4e979f166eba199`); no Rust code changed.
  The release-tooling `RUNNING_EXECUTABLE` guard is unchanged and
  the host-precondition hold stands. The installed-workflow script
  is untouched (see §6).

## 4. Verification on this tip (Linux)

- Full adapted canonical battery (87 spec files, one lease
  invocation, 3 reviewer diagnostics excluded), run at tip
  `c09f22c`: **171 passed, 6 failed, 1 skipped** (demo-profile
  gate), 19.8 minutes. The 6 failures: the four LARP specs and
  search (all five recorded environmental, see §2.5–§2.6), plus
  `artifacts.spec.ts` — the identical stale-h1 class as
  app_checkpoint, found by this run (it had passed once before by
  poll timing against the one-render transient). The artifacts fix
  (criteria addendum + spec adaptation, the only behavioral delta
  after the battery run) was verified by rerun on the fix tip: 1/1
  (`logs/e2e-artifacts-rerun.log`). Effective final-tip accounting:
  172 passed, 5 failed (all environmental), 1 skipped. The initial
  artifacts failure is retained in `logs/e2e-full-battery.log`;
  the rerun does not erase it.
- Final-tip battery (supersedes the accounting above): the full
  adapted canonical battery (same 87 spec files, same 3 reviewer
  diagnostics excluded) was re-run in four chunks on the exact
  final tip `cadb630`, each chunk completing on its first attempt
  after the environment recovered (see the environmental note
  below): **172 passed, 5 failed, 1 skipped, 178 total**, 19.3
  minutes combined (chunk1 33 passed; chunk2 45 passed, 1 skipped,
  2 failed; chunk3 42 passed, 2 failed; chunk4 52 passed,
  1 failed). The 5 failures are exactly the five environmental
  failures recorded in §2.5–§2.6, with identical signatures:
  `larp-all-six-cinematic`, `larp-entity`, `larp-navigation`,
  `larp-somnia` (all `locator.click` 8000 ms timeouts on resolved
  dock buttons — the RAF-starvation stall under software
  rendering), and `search.spec.ts` (`.index-status` never reaches
  "Indexed 1" — no live `all-minilm:22m` embedding runtime on this
  VM). The skip is the standing demo-profile gate
  (`larp-demo-startup.spec.ts`, `ANANSI_DEMO_TEST` unset). The
  checkpoint is therefore NOT passed as a whole: the LARP
  performance requirement (GPU-accelerated rendering for the heavy
  3D/entity views) and the live-embedding requirement remain open
  and unresolved on Linux, owned by the Windows rerun. Chunk logs:
  `logs/final-tip-chunks/chunk1..4.log`.
- Environmental note (disclosure, not a test result): the first
  final-tip run died 41 tests in when the sandbox began refusing
  `write()` syscalls with EPERM (Vite temp-config writes, lease
  writes, `cp`/`sed` — caught red-handed by an instrumented lease
  wrapper at 16:11 CET; 159 consecutive chunk attempts then
  produced 0-byte logs over 16 minutes). A runtime VM replacement
  at ~16:29 CET cleared the fault; a single-spec probe passed
  cleanly, and the chunked battery above ran immediately after.
  No test, spec, or product file was modified to work around the
  fault; the chunked runner and its lease-compatible wrapper live
  outside the repo. The partial 41-test log is retained as
  `logs/e2e-final-tip-battery.log`.
- Static: `tsc` 0 errors; contracts `--check` exit 0; docs
  validation PASS (418 files); node suite 69/70 (sole failure the
  pre-existing Windows-only MSVC installer test, no PowerShell on
  Linux).
- UI suite: 379/379 (377 at the accepted runtime + 2 new).
- Preserved probes: 4/4. Guard matrix: 6/6.
- Cargo: `anansi-core --lib` 355/355. No Rust code changed.
- Named workflows, one per lease invocation: readiness 3/3,
  app_checkpoint 1/1, providers 1/1, vault 1/1, dashboard 6/6,
  normal-journey 1/1, normal-empty-states 1/1, choose-ai 1/1,
  connect-ai 1/1, ask_anansi 1/1, pilot-journey 1/1, onboarding 3/3,
  workspace 1/1, memory 1/1, mcp 6/6, job-recovery 1/1.
- Layout: 390 px and 320 px pairing screens measure viewport width
  with zero offenders (see §2.4).
- All inference in verification uses loopback fakes and synthetic
  data. No real provider calls, credentials, or model downloads.

## 5. Windows rerun checklist

- Re-run the preserved probes, guard matrix, and the six canonical
  workflows on this tip.
- Re-run the four LARP specs (navigation, entity, all-six-cinematic,
  somnia) — Linux cannot verify them under software rendering; the
  diagnosis and the Windows navigation pass are in §2.5.
- Re-run search only where a real embedding runtime is available;
  otherwise record the prerequisite as open.
- Confirm the Connection details header entry and the Back control
  in the native desktop build, and the 390 px pairing layout on
  Windows fonts.
- Full integration/vault ladder qualification, native credential
  store/runtime behavior, installed-workflow adaptation, fresh
  native/installer qualification, and standing product gates remain
  open. No gate claim is made; prior gate evidence does not transfer
  to this tip.

## 6. Proposals for the Windows integrator (nothing edited)

- The installed-workflow adaptation proposed in the Checkpoint 1
  handoff still stands (the script expects Dashboard landing;
  propose Settings, then Manage workspace, or a Detailed-view
  switch). The new Connection details header entry is available
  pre-workspace if the script's pairing checks need a connection
  surface before workspace setup.
- The LARP frame-budget behavior on software rendering (500–1000 ms
  frames on heavy views) is worth a future performance slice for
  low-power/VM/remote-desktop machines; it was deliberately not
  changed here, to keep the Windows-closed LARP behavior intact.
- No change to `docs/BUILD_STATUS.md` is proposed beyond recording
  this tip's verification status once the Windows rerun returns.
