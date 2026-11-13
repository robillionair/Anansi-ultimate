# Design and acceptance criteria — v1 Normal-mode regression stabilization

Date: 2026-11-13. Baseline: reviewer tip
`089b84e8330309556195c2110a0c7fffe1810d2e` (review branch
`codex/review-v1-normal-mode-repair`), preserving accepted runtime
`f5eacdc31f8037c4c66cf9972adb1d9462f033d7` and `d0c2e82e` ancestry.
The five findings U-W01, U-W02, U-W03, CA-W01, CA-W02 are CLOSED in
focused Windows scope and are not reopened here. This checkpoint
stabilizes the remaining regression inventory from the Windows
review; it adds no features, no cloud Chat, no automatic memory, no
OAuth enablement, no model installation, no generated-code
execution, no pushes, no CI, no preview/installer promotion, and no
owner-data changes.

## 1. app_checkpoint — adapt the stale landing assertion (AC-S1, AC-S2)

Diagnosis: the spec creates a workspace via the API with
`onboardingComplete: true, uiMode: 'advanced'`, then expects the
workspace-name h1 after opening it. The actual landing is the
Dashboard: h1 `Dashboard`, with the workspace name and ID in the
Workspace overview region (Windows error-context snapshot; the Linux
battery failed identically). The workspace-name h1 exists only on the
workspace view itself.

- AC-S1: `pairAndOpen` asserts the actual Advanced landing — h1
  `Dashboard`, the overview `.workspace-id code` equal to the opened
  workspace ID, and the workspace name in the overview region. No
  Chat assertion: the mode here is Advanced by API setup.
- AC-S2: every other assertion in the spec is unchanged: memory
  lifecycle + search, provider configuration persistence, unary
  dispatch + disclosure + usage, streamed cancel, and restart
  persistence.

Addendum (found by the full battery on this tip):
`artifacts.spec.ts` `pairAndOpen` carries the identical stale
assertion (h1 `Registry Workspace` after opening). It passed once in
the prior battery by poll timing against the one-render transient
before the auto-nav effect fires to the Dashboard; it is the same
defect class, not a new behavior. AC-S1 applies to it identically.
No other spec carries this pattern (verified by grep over all
specs, including the providers workspace-view assertion, which
follows a real Manage workspace navigation and is correct).

## 2. Connection workflow — a deliberate route at every stage (AC-S3..S7)

Diagnosis: after pairing with no workspace, the app shows the
workspace-setup cards and the Normal nav (all five buttons disabled
until a workspace is ready). The Connection (pairing) view is
reachable in Normal mode only from Settings, which requires a ready
workspace — so before onboarding completes there is no way to inspect
the core connection, re-check readiness, or forget the browser
session. The approved Checkpoint 1 design routes Connection via
Settings; this checkpoint closes the pre-workspace gap without
changing the nav lists.

Intended UX, defined before implementation:

- The app header gains a **Connection details** button beside the
  connection status badge. It is always enabled, in both modes, at
  every stage: unpaired (opens the pairing form), paired before a
  workspace exists, during onboarding, and with a workspace open. It
  navigates to the existing Connection view — the same pairing form,
  readiness details, Check again, and Forget session surface. It does
  not duplicate that surface anywhere else.
- The Normal nav list stays exactly five entries; the Advanced nav is
  unchanged (its always-enabled Connection entry remains).
- The Connection view gains a **Back to workspace setup** button when
  a client is paired but no workspace is ready (no workspace yet, or
  onboarding incomplete). It returns to the workspace view, which
  renders the setup cards or the onboarding flow as applicable. When
  a workspace is ready, the nav provides the return, unchanged.
- No new API operations. No token-persistence change: the token stays
  in tab memory only, forgotten on reload; Forget session clears the
  client, readiness, token, and error exactly as today.

- AC-S3: the header button renders in static markup for the unpaired
  and paired states, and the Normal nav still lists exactly the five
  entries (UI tests).
- AC-S4: the readiness spec's `connect()` helper clicks
  Connection details instead of the removed nav button; all other
  assertions are preserved verbatim — application/platform/uptime
  details, uptime increasing on Check again, token non-persistence
  (empty storage, cookies, search, hash), Forget session returning to
  the empty pairing form with Not connected, and reload forgetting
  the session.
- AC-S5: wrong-token rejection and unavailable-core recovery keep
  their exact assertions, and the narrow-layout/keyboard test keeps
  its 390 px width assertion and Tab-order assertion.
- AC-S6: the Back to workspace setup control is covered end to end:
  from the Connection view before any workspace exists, returning
  reaches the workspace-setup cards, and the pairing stays connected.
- AC-S7: the Advanced nav Connection entry and the Settings
  "Connection & pairing" route keep working (regression specs that
  use them still pass).

## 3. providers and vault — repair the intended routes (AC-S8, AC-S9)

Diagnosis: providers step 4b clicks a `Workspace` nav button that
does not exist; the intended route off the Providers screen is via
the Dashboard's Manage workspace control, which reaches the workspace
view whose h1 is the workspace name. Vault reaches the Dashboard and
then expects the Sealed vault region, which renders only on the
workspace view.

- AC-S8: providers 4b routes Dashboard, then Manage workspace, then
  asserts h1 `Providers E2E Workspace`, then returns to AI Providers.
  The unmount-cancellation semantics, the `0 / 0` usage assertion,
  and the under-8-seconds bound are unchanged.
- AC-S9: vault navigates Dashboard, then Manage workspace, before the
  Sealed vault assertions. All authorization, encrypted
  backup/export/preview/restore, lock, and restart-revocation
  assertions are unchanged.

## 4. Narrow layout — wrap the header, never mask it (AC-S10, AC-S11)

Diagnosis (Linux reproduction with the reviewer's measurement
method): at 390 px the document is 398 px wide; the only overflowing
elements are the header group, the LARP toggle frame, and the toggle
button (right edge 397.7 px). The header is a non-wrapping flex row;
on Linux fallback fonts the eyebrow plus badge plus toggle exceed the
row. Windows measures 390 px with no offenders (Segoe UI metrics).
This is a genuine small layout defect, not a test artifact.

- AC-S10: the header and the header group wrap (`flex-wrap`) so the
  badge and toggle move to a following line instead of overflowing.
  No `overflow:hidden` masking anywhere, no content removed, no
  control hidden.
- AC-S11: at 390 px the document width equals the viewport with zero
  overflowing elements by the reviewer's measurement method; at
  320 px the pairing screen likewise does not overflow. Keyboard
  focus order and all content stay reachable. The reviewer
  pairing-layout probe is untouched (Windows-only screenshot
  diagnostic, separate from the canonical battery).

## 5. LARP — distinguish blocking from inaccessibility (AC-S12..S14)

Diagnosis (Linux reproduction with hit-target and frame-budget
probes, logs preserved in the delivery):

- Hit-testing is correct: `elementsFromPoint` at a dock button's
  center returns the button's own span, then the button, then the
  dock; the button's box is stable across 20 samples; raw mouse
  input switches views. No overlay intercepts HUD-own controls.
- The stall is frame-budget starvation under software rendering:
  `requestAnimationFrame` fires 121 times in 2 s before the HUD and
  after exiting it, but 4 times in 2 s (frames of 500–1000 ms) on
  the heavy 3D/entity views (1, 2, 7) — while cheap view 4 stays at
  60 FPS. Playwright's RAF-dependent actionability cannot complete
  inside the click timeouts. On Windows with GPU acceleration the
  same clicks pass (larp-navigation 1/1). There is no genuine
  HUD hit-testing defect to repair, and the render loop is not
  changed: Windows behavior is preserved.
- The Dashboard quick-actions failure is different: it clicks
  Dashboard controls while the fullscreen HUD intentionally covers
  them (the HUD takes all pointer events by design). The real
  workflow is to exit the HUD first.

- AC-S12: the dashboard quick-actions spec exits the HUD via the
  documented global Ctrl+Shift+L toggle and asserts the HUD is gone
  before clicking Dashboard controls again. All original jumps (Ask,
  LARP, + New Project) are preserved.
- AC-S13: the four LARP specs (navigation, entity,
  all-six-cinematic, somnia) receive no product change and no spec
  change — no force clicks, no arbitrary delays, no gating. Their
  Linux failures are recorded as environmental (software-rendering
  frame starvation) with the diagnostic evidence; the Windows rerun
  owns them.
- AC-S14: no render-loop, scheduler, or HUD hit-testing code
  changes. The successful Windows behavior is kept byte for byte.

## 6. Search — environmental prerequisite, recorded not gated (AC-S15)

Diagnosis: the live semantic workflow needs a real embedding runtime
(`all-minilm:22m`); the lexical-fallback plumbing assertions pass and
the failure is at the indexing step, with no local model or runtime
on this VM.

- AC-S15: `search.spec.ts` is unchanged. No model download, no cloud
  inference, no skip/gate. The failure is recorded as an
  environmental prerequisite in the handoff, separate from any
  synthetic plumbing evidence.

## 7. Preservation and verification (AC-S16, AC-S17)

- AC-S16: the five closed findings stay closed — no file changed by
  the findings repair is modified here. The preserved probes, all
  reviewer diagnostic specs (including the pairing-layout probe),
  and `docs/BUILD_STATUS.md` are untouched. The release-tooling
  `RUNNING_EXECUTABLE` guard is unchanged and the host-precondition
  hold stands. The installed-workflow script is untouched; any
  needed adaptation is proposed in the handoff only.
- AC-S17: verification runs on the exact final tip: static checks,
  UI/contracts/docs checks, relevant Rust suites, rebuilt API/web,
  the named workflows, and the entire adapted canonical browser
  battery, with exact distinct counts, all attempts, actual
  environment prerequisites, and any unresolved blockers reported. A
  successful retry does not erase an initial failure or establish
  its cause. Linux results do not close Windows/native gates.
