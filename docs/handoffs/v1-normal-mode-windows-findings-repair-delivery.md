# Windows-findings repair — Normal mode Checkpoint 1: delivery handoff

Bounded repair of all five findings from the independent Windows
review (verdict CHANGES REQUIRED) of Checkpoint 1. Repair
criteria (AC-R1..R12) were committed before code in
`docs/handoffs/v1-normal-mode-windows-findings-repair-criteria.md`.
The reviewer's probes and diagnostic specs are preserved
unchanged; the original failures are recorded as failures, never
relabelled as passes. No new features, no cloud Chat, no
Checkpoint 2, no downloads, no credentials, no real inference, no
generated-code execution, no preview/installer promotion.

## Identity

- Delivered runtime (preserved as ancestor):
  `d0c2e82e38bd7a9fc8762cc044f3427b3c023306`.
- Reviewer tip (repair baseline):
  `b25e09b95aa1d05bb066e3e861f2b7bbaf1529b8`
  (branch `codex/review-v1-normal-mode`, one docs-only commit).
- Review package: `anansi-v1-normal-mode-windows-review-2026-11-13.zip`
  (SHA-256 `b170b3f5b813cb01c624c883f354891764032185083b8d37cd1f09ca9460373d`,
  157,229 bytes); MANIFEST 25/25 hashes+bytes verified; reviewer
  bundle verified in-repo (incremental on the runtime).
- Branch: `muse/v1-normal-mode-windows-findings-repair`.
- Tip: see `MANIFEST.json` in the delivery ZIP (exact tip,
  commit list, and verification summary).
- Application version stays the generic `0.1.0`; build identity
  is the source commit + branch + bundle hash, never the version
  alone.

## What changed (8 files vs the reviewer tip)

### U-W01 — Windows module resolution (AC-R1, AC-R2)

- `packages/ui/tests/normal-mode.test.tsx`: the `McpView`
  import now uses the explicit `../src/Mcp.tsx` component path,
  the same unambiguous form `mcp.test.tsx` and `Workspace.tsx`
  already use. The extensionless import resolved to the
  lowercase helper `mcp.ts` on case-insensitive Windows
  resolution (TS2305 + TS1149; the UI file failed to load).
- Before (reviewer log): `tsc` exit 1, TS2305 + TS1149;
  UI 364 passed, one failed test file.
- After (Linux): `tsc` 0 errors; the normal-mode file loads and
  its tests run (UI suite 377/377, see Verification). The
  Windows-specific resolution failure cannot reproduce on a
  case-sensitive filesystem; the fix is the exact form the
  reviewer prescribed, and the Windows rerun re-proves it.
- No compiler setting, casing check, or test was disabled or
  dropped. A repo-wide grep confirms this was the only
  ambiguous `Mcp` import; product code already used `.tsx`.

### U-W02 — canonical Stop fixture races retrieval (AC-R3..R5)

- `tests/e2e/normal-journey.spec.ts`: before pressing Stop, the
  spec now polls until the fake arms its hold gate
  (`expect.poll(() => gate.release !== null)`), proving a
  generation request is actually in flight. Stop can otherwise
  cancel during retrieval, before any generation request
  arrives — the shape the reviewer diagnostic proves.
- Before (reviewer log): line 241, `fakeHits` expected 3,
  observed 2.
- After (Linux): normal-journey 1/1, with the exact hit counts
  (3 before release, 4 after Retry), stopped-state copy,
  no-late-answer, Retry, and restart assertions preserved
  verbatim. No fixed sleep was added as the fix; the existing
  500 ms wait-after-release (observing the absence of late
  output) is unchanged. The reviewer's E:-path screenshot line
  was NOT copied into the canonical spec.

### U-W03 — Choose-AI test assumes a GPU-less host (AC-R6, AC-R7)

- `tests/e2e/choose-ai.spec.ts`: the graphics-card assertion is
  now bound to the actual `ai/discovery` response — the
  displayed card must name the detected GPU when the response
  names one, and the unknown text is required when it does
  not. No reviewer instrumentation was copied in.
- Before (reviewer log): line 202, the unknown-graphics-card
  text never appears; the Windows detector reports NVIDIA
  GeForce GTX 1050 with 2 GiB VRAM. The detector was never at
  fault; the assumption was.
- After (Linux): choose-ai 1/1 (unknown branch on this
  GPU-less VM). Detected/unknown/unavailable coverage is kept
  by the deterministic `gpuSummary` fixture tests in
  `choose-ai.test.tsx`, untouched.

### CA-W01 — release guard rejects schemas 12 and 13 (AC-R8..R10)

- `scripts/windows-release/launch-acceptance.mjs`:
  `supportedSchemaVersions` extends to 13, and a new
  `versionedColumns` contract requires the columns each
  version's migration adds, checked against the live table:
  `local_ai_endpoint` + `local_ai_model` at 12+,
  `ui_mode` at 13+. Extra columns stay allowed; a catalog whose
  claimed version lacks its columns is refused as malformed.
- Before (reviewer probes 0/4): `user_version=12/13, expected
  1..11`, with the actual migrations applied to a valid v11
  control.
- After (Linux): both preserved CA-W01 probes pass, and new
  standalone matrix tests
  (`tests/windows-release/catalog-contract-versions.test.mjs`,
  6/6) cover admit-11/12/13 plus refuse-14,
  refuse-13-without-`ui_mode`, and
  refuse-12-without-local-AI-columns. The v10/v11 control
  behavior is unchanged. No claim is made that the installer
  was rebuilt; the existing installer is untouched.

### CA-W02 — insufficient model recommended, headroom claimed (AC-R11, AC-R12)

- `packages/ui/src/LocalAiSetup.tsx`:
  `suggestInstalledChoice` now excludes models the backend
  rates `insufficient` before ranking, returning null when
  nothing suggestible is installed. Chat's
  `resolveChatAi` reuses this helper, so the Chat fallback now
  shows the no-model empty state instead of auto-using a model
  that cannot fit; an explicit saved choice still wins (a
  manual decision, not an automatic recommendation).
  `suggestionExplanation` branches on fit: insufficient warns
  with the minimum and the shortfall and says the model is not
  recommended; tight (or minimum at/above total) names little
  room left; unknown memory keeps the could-not-be-read
  wording; only adequate fits keep the headroom sentence. A
  rating that disagrees with the numbers still warns. The
  model list shows an explicit warning suffix for
  insufficient-rated (`— not recommended for this computer
  (needs at least …)`) and tight models; manual selection
  stays possible.
- Before (reviewer probes): the 14B model (14 GiB minimum) was
  recommended on an 8 GiB host, with the explanation claiming
  "leaving headroom for other programs". The canonical UI test
  `the only installed model is suggested even when its fit is
  insufficient` encoded this defective behavior.
- After (Linux): both preserved CA-W02 probes pass. The stale
  canonical test was rewritten explicitly to assert the new
  behavior (never suggested, still listed, warning without a
  headroom claim); new tests cover adequate, tight,
  insufficient, unknown-memory, rating-vs-numbers disagreement,
  comfortable-over-insufficient ranking, and the Chat fallback.
  No behavior outside the recommendation helpers changed.

## Preserved, verified unchanged

- `tests/reviewer-choose-ai-acceptance.test.mjs`: byte-identical
  content (modulo line endings) vs the reviewer tip; 4/4 green
  after the repair (was 0/4 before).
- `tests/e2e/reviewer-normal-journey.spec.ts`,
  `tests/e2e/reviewer-choose-ai.spec.ts`: unchanged; kept as
  independent evidence, excluded from the canonical battery
  (the journey diagnostic writes a screenshot to a Windows-only
  path).
- `docs/BUILD_STATUS.md`: unchanged (reviewer-owned).
- Diff vs the reviewer tip touches exactly 8 files: the
  criteria doc, the two E2E specs, the guard script + its new
  matrix tests, `LocalAiSetup.tsx`, and the two UI test files.
  No Rust code, contract, schema, migration, or reviewer-owned
  file changed.

## Verification (Linux only — no Windows claim)

- TypeScript: `tsc --noEmit` 0 errors.
- UI suite: 377/377 (372 + 5 new: 4 fit-case tests, 1 Chat
  fallback test), normal-mode file loading.
- Contracts: `node scripts/contracts.mjs --check` exit 0
  (no contract change; regeneration untouched).
- Docs validation: PASS (414 Markdown files).
- Node suite: 69/70; the sole failure is the pre-existing
  Windows-only MSVC installer test.
- Preserved reviewer probes: 4/4 (was 0/4).
- Guard matrix tests: 6/6.
- Cargo lib: 355/355. Focused integration suites
  (workspace_roundtrip, backup_restore, backup_artifacts,
  title_search, entities_roundtrip, ask_anansi, ask_streaming,
  ask_recall, memory_roundtrip, memory_lifecycle,
  jobs_recovery, collider): 113/113. No Rust behavior change
  was made; these guard against drift.
- E2E (rebuilt API + web, one spec per lease invocation):
  normal-journey 1/1, normal-empty-states 1/1, choose-ai 1/1,
  connect-ai 1/1, ask_anansi 1/1, pilot-journey 1/1,
  onboarding 3/3, workspace 1/1, memory 1/1, mcp 6/6,
  job-recovery 1/1, dashboard 5/6 (sole failure: the known
  pre-existing LARP quick-actions failure, reproduced at
  baseline `94fd4f6` in the Checkpoint 1 slice; out of scope
  here, not re-triaged).
- Adapted battery (remaining 75 spec files, one lease
  invocation, reviewer diagnostics excluded): 142 passed, 11
  failed, 1 skipped (the demo-profile-gated larp-demo-startup
  test, which requires `ANANSI_DEMO_TEST=1`). The 11 failures,
  recorded separately with signatures:
  - Normal-default adaptation gaps left by Checkpoint 1 (those
    specs were not individually re-run on Linux in that slice;
    this repair changes no navigation, landing, or mode code):
    app_checkpoint (expects the workspace h1 after open, lands
    on Chat); readiness ×2 (expects the Advanced-only
    'Connection' nav button); readiness narrow-layout (390 px
    pairing-screen overflow); vault ('Sealed vault' heading
    after opening a workspace); providers (the stale
    'Workspace' button — the same class as the two stale
    clicks fixed in Checkpoint 1).
  - LARP HUD overlay family ×4 (click timeouts with the target
    visible and stable but the click intercepted — the same
    signature as the known dashboard failure):
    larp-all-six-cinematic, larp-entity, larp-navigation,
    larp-somnia.
  - Environmental ×1: search (needs a live embedding runtime;
    no Ollama on this VM — the same family as the 4
    live-Ollama Rust failures).
  - None of the 11 is caused by this repair: the repair's only
    product-code change is `LocalAiSetup.tsx`, none of the
    failing specs reaches the changed helpers (all fail at
    navigation, landing, canvas, or embedding steps), and the
    specs that do exercise the changed code (choose-ai,
    normal-journey) pass. They are recorded, not fixed: outside
    the five-finding scope, owned by the Windows rerun.
- Grand total, individually-run files plus battery: 165 passed,
  12 failed (11 battery + dashboard), 1 skipped, across 87 spec
  files. The 2 reviewer diagnostic specs were excluded from the
  canonical battery (independent evidence; the journey
  diagnostic writes a screenshot to a Windows-only path).

What was NOT verified: anything on Windows or native, the
installer, real hardware states beyond the reviewer's own
evidence, the native credential prompt, a real runtime/model,
and full-Rust-suite/schema-13 restore qualification. Prior gate
evidence does NOT transfer to this tip; no gate claim is made.

## Windows rerun checklist (for the reviewer)

1. Fetch and verify the bundle + MANIFEST from the ZIP alone;
   check out the exact tip; confirm a clean tree, the reviewer
   tip and the runtime in the ancestry.
2. Confirm the preserved probe file and diagnostic specs are
   byte-identical to the review package (modulo line endings).
3. `tsc`, contracts `--check`, UI suite (expect the
   normal-mode file to load: U-W01), docs validation, node
   suite, preserved probes 4/4, guard matrix 6/6.
4. E2E: canonical normal-journey (U-W02), choose-ai on the
   GTX 1050 host (U-W03 — expect the detected branch),
   normal-empty-states, connect-ai, and the full adapted
   battery; confirm the dashboard LARP failure is unchanged
   from baseline.
5. Re-run the reviewer's own diagnostic specs unchanged as
   independent evidence.
6. Confirm no Linux-only result above is presented as Windows
   acceptance.

## Known limitations

- The dashboard LARP quick-actions failure is pre-existing
  (reproduced at baseline) and remains open; it is not one of
  the five findings.
- U-W01's Windows resolution failure cannot be reproduced on a
  case-sensitive filesystem; the Windows rerun is the proof.
- A user may still manually save an insufficient model after
  the connection check; the wizard warns at the choice point
  and in the recommendations list, but does not block. That is
  the specified behavior ("manual choices may remain visible
  with honest warnings").
- `verify-workspace.mjs` remains reviewer-owned and unedited.
- The existing installer and owner data are untouched.

## Remaining work (not built here)

- Checkpoint 2 implementation (design only, after Windows
  review of Checkpoint 1 as repaired).
- Cloud-backed Chat, persisted conversations, automatic
  installation — all still separate, uncommissioned designs.
- Windows verification of everything above; installer/native
  qualification remains with the reviewer.

## Proposed global corrections (for Antigravity; nothing edited)

- BUILD_STATUS / decision sheet: record this repair as
  delivered for Windows rerun with the five findings addressed
  on Linux and the preserved probes 4/4; prior gate evidence
  still does not transfer; the dashboard LARP failure remains
  a known pre-existing failure.
- No README, MASTER_SPEC, REQUIREMENTS_MATRIX, or Antigravity-
  owned file was edited in this slice.

## Boundaries honored

- No merge to master, force-push, or remote CI; delivery is a
  verified Git bundle inside a checksummed ZIP.
- No real credentials, inference, model downloads, owner-data
  changes, generated-code execution, pushes, publication, or
  installer promotion. No Antigravity-worktree modification.
- Only the five findings were repaired. Work stops after this
  delivery, for the independent Windows rerun.
