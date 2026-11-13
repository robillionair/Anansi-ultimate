# Choose your AI — delivery handoff

Guided "Choose your AI" first-launch experience for ANANSI v1:
after workspace creation and privacy review, step 4 offers three
choices — use AI on this computer, connect an online AI provider,
or decide later — and the same setup is available later through
Settings. Complete vertical workflow; no new provider dispatch,
no downloads, no inference on save.

## Identity

- Baseline (published checkpoint, verified `origin/master` tip
  before branching): `94fd4f6f8353b79eb76d3712c5ff30d24afd853d`
  ("docs: publish current pilot progress, README and Windows
  evidence [skip ci]").
- Branch: `muse/choose-your-ai-first-launch`.
- Tip: see `MANIFEST.json` in the delivery ZIP (exact tip, commit
  list, and verification summary).
- Design + acceptance criteria (AC-CA1..CA13) were committed
  before implementation:
  `docs/handoffs/choose-your-ai-design.md`.
- Application version stays the generic `0.1.0`; build identity
  is the source commit + branch + bundle hash, never the version
  alone.

## What changed

Backend (schema 11 → 12):

- New migration `crates/core/migrations/0012_local_ai.sql` adds
  nullable `local_ai_endpoint` / `local_ai_model` columns to
  `workspace_settings`. The upgrade chain, restore validation
  (new `core12` schema group + v11 staging branch), and vault
  version allow-lists all accept 12. Restore validation
  distinguishes 11 from 12 by structure: SQLite rewrites the
  stored CREATE text on ALTER TABLE ADD COLUMN, so the
  `workspace_settings` schema row differs — pinned by the
  updated `schema_groups_differ_only_on_lineage_key_and_local_ai_columns`
  test. Existing v11 workspaces migrate in place with settings
  preserved and the new fields unset (covered by a fixture
  test).
- `updateSettings` accepts a tri-state `localAi` preference:
  absent = unchanged, null = clear, object = set. Validation
  reuses the Ask loopback rule (shared `parse_loopback_url`;
  Ask's private copy untouched) with the exact backend message,
  and model tags are 1–128 chars, trimmed, no control chars.
- Contracts regenerated; the diff contains only the intended
  additions (`LocalAiChoice`, `localAi` on
  `UpdateSettingsRequest`, `localAiEndpoint`/`localAiModel` on
  `WorkspaceSettings`).

Frontend:

- New `ChooseAi.tsx`: the three choices, shared by onboarding
  step 4 and Settings. The onboarding heading `Choose AI setup`
  (focus target) and the skip button's exact accessible name
  `Skip AI setup and enter ANANSI` are preserved byte-for-byte;
  `scripts/verify-workspace.mjs` selectors are unaffected.
- New `LocalAiSetup.tsx`: explanation → explicit `Inspect this
  computer` click (never auto-probes) → hardware states
  (detected / unavailable / unknown) → installed models first
  with a conservative suggestion → explicit connectivity-only
  `Check connection` → save. Save requires a fresh check for
  the exact current selection; changing the selection or
  re-probing invalidates the check; a probe-generation guard
  discards superseded responses. No runtime/model shows the
  manual path (official Ollama/LM Studio links, copyable
  `ollama run <tag>` text, never executed). No download or
  install button exists anywhere in the slice: the machinery
  inventory found no download/pull/install code, and automatic
  installation remains a separate approved design (§6 of the
  design doc).
- `ConnectAiFlow.tsx`: the Connect AI guided flow extracted
  verbatim from `Providers.tsx` (state, handlers, labels,
  control ids, copy, discard semantics) and shared by the
  Providers view and the wizard. The wizard adds a step-1
  provider picker and the billing sentence ("Provider API
  billing is separate from any ChatGPT subscription; this setup
  never asks for a ChatGPT login", also in step-5 review help
  in both modes). `Providers.tsx` re-exports the moved helpers
  so existing importers are unaffected; the Providers view
  behaves as before (proven by the unchanged `connect-ai`
  E2E spec).
- `AskAnansi.tsx` prefills endpoint/model from the saved local
  AI setup on mount (defaults unchanged when nothing is saved
  or the read fails; user-typed values are never overwritten)
  and states that Ask uses the local runtime path while other
  provider-backed screens use AI Providers setup.
- `Settings.tsx` gains an AI setup section (summary + change
  entry); `Workspace.tsx` threads the client through.
  `LocalModels.tsx` only change: `formatBytes` exported for
  reuse.

Untouched: provider dispatch, authorization, budgets,
Zero-Cost Lock, ChatGPT sign-in (still dev-gated, OAuth
disabled/deferred), recovery/jobs, documents/ingestion,
installer and verify scripts, Antigravity-owned status files,
`docs/MASTER_SPEC.md`.

## Acceptance mapping (AC-CA1..CA13)

- CA1 — three choices in step 4 with the §2.1 wordings;
  heading focus + exact skip name preserved; usable without
  setup. Evidence: `choose-ai` E2E steps 1, 10; UI tests.
- CA2 — Settings hosts the same component and saves.
  Evidence: E2E step 9; UI tests.
- CA3 — inspection only on explicit click; explanation names
  what is/is not read; discovery op unchanged. Evidence: E2E
  step 2 (zero runtime requests before the click); UI test
  (no probe on render).
- CA4 — detected/unavailable/unknown hardware states;
  installed-first; explained recommendations; §2.5
  suggestion. Evidence: 15 UI tests over deterministic
  fixtures (capable, low RAM, low disk, unknown GPU,
  offline, no runtime, no model); E2E steps 3–4 (unknown
  GPU shown on this VM).
- CA5 — save persists; Ask prefilled; restart preserves;
  clear restores defaults; providers/budgets untouched.
  Evidence: Rust save/reopen/clear/validation test; E2E
  steps 7–9.
- CA6 — explicit connectivity-only check; save requires a
  fresh check; stale/superseded results never authorize a
  save. Evidence: probe-guard unit test; E2E steps 5–6
  (selection change invalidates; unreachable endpoint
  fails honestly, then succeeds).
- CA7 — manual path with official links + copyable command;
  no download/install button, download, installation,
  generation, or paid call. Evidence: E2E step 3; fake
  runtime request log (model-list GETs only); code
  inventory (§6 of the design doc).
- CA8 — cloud path reuses catalog + Connect AI backend
  end-to-end; browser refusal with desktop direction;
  no key material in React/forms/URLs/logs/screenshots/
  saved files; no inference on save; Zero-Cost Lock,
  authorization, budgets intact; billing explained;
  OAuth stays disabled. Evidence: E2E step 11 (browser
  side) + unchanged `connect-ai` E2E spec; native
  credential prompt is Windows-only — see rerun
  checklist, NOT claimed from Linux.
- CA9 — skip/cancel/back/retry/restart: no broken partial
  configuration; discard semantics preserved; scan
  discarded on close. Evidence: E2E steps 2 (back to
  choices discards the scan), 8 (restart), 11 (back/
  retry in the cloud wizard); `connect-ai` spec
  (discard in the Providers view).
- CA10 — returning users keep connections, models,
  budgets; migration preserves v11 workspaces/settings.
  Evidence: Rust v11 migration fixture test; E2E step 8
  (seeded provider + budget survive).
- CA11 — Ask's local path stays distinct in behavior and
  words. Evidence: Ask copy + prefill (local only);
  wizard copy never claims every provider works
  everywhere.
- CA12 — native controls, keyboard navigation, `role`
  status/alerts, no new animations, reduced-motion
  mechanism untouched. Evidence: code inspection; the
  wizard uses only native buttons, radios, inputs, and
  links.
- CA13 — verification matrix: see "Linux evidence" below.
  No Windows hardware, native credential, or real-model
  evidence is claimed. Native vs paired-browser
  credential behavior is covered on the browser side
  only; the native side is a Windows rerun item.

## Linux evidence

All runs on this Linux VM, synthetic data only, real stack
(built web app + real API binary + synthetic loopback
runtime). Logs are in the delivery ZIP under `logs/`.

- Rust: `cargo test -p anansi-core --locked --no-fail-fast`
  (61 targets, run at `9d2f421`): 727 passed, 5 failed. Four
  failures are the pre-existing live-Ollama
  `semantic_workflow` embedding tests (no Ollama on this VM;
  they fail immediately on connection, unrelated to this
  slice — the same 4 known failures as the standing
  baseline). The fifth was a stale schema-11 assertion in
  `title_search`, fixed in `08d1104` and re-verified 1/1 on
  the final tree; `backup_restore` was likewise re-verified
  7/7 on the final tree, including the new local-AI
  restore assertions. Lib alone: 349/349, including the
  updated schema-group pinning test.
- Contracts: `node scripts/contracts.mjs --check` exit 0
  (no drift beyond the intended additions).
- `tsc --noEmit`: 0 errors.
- UI suite (`pnpm test:ui`, includes the new 15-test
  `choose-ai.test.tsx`): 362/362.
- Node suite (docs validation, hygiene, doctor,
  native-setup, installer, candidate-locations,
  qualification fixtures, native artifact acceptance):
  69/70; the sole failure is the pre-existing
  Windows-only MSVC installer test, which fails on Linux
  by design (same baseline as the NQ-01 delivery).
- E2E (one spec per lease invocation, API + web rebuilt):
  `choose-ai` 1/1, `connect-ai` 1/1, `pilot-journey`
  1/1, `ask_anansi` 1/1.
- The E2E fake runtime logged only `GET /v1/models`
  requests — zero generation calls — and the refused
  cloud save wrote no provider config.

## Deviations from the design doc (verified, not silent)

1. §7 planned pilot-docs schema-fact updates. Grep showed
   `docs/pilot/` contains only generic "schema" mentions
   with no version number, and the one "schema 11" line
   lives in the historical handoff
   `docs/handoffs/v1-pilot-scope.md`, which must not be
   edited. No pilot-doc changes were made.
2. §4 planned UI tests for save/clear call shapes. The UI
   suite has no DOM/interaction runner, so call shapes
   are covered instead by the Rust settings tests and the
   E2E save/clear flow; the UI tests cover the pure
   suggestion/state helpers, the probe guard, and static
   entry states.
3. The extraction commit message cites AC-CA6; the cloud
   extraction belongs to AC-CA8. This mapping table is
   authoritative.

## Windows rerun checklist (reviewer)

Run from a fresh clone of this branch at the exact tip in
`MANIFEST.json`, on the Windows host, with synthetic data
only. No step requires a real API key, a paid call, or a
model download beyond a runtime the reviewer already has.

1. `git fetch origin` + verify the tip and ancestry
   (`git rev-parse HEAD`, `git merge-base --is-ancestor
   94fd4f6f8353b79eb76d3712c5ff30d24afd853d HEAD`).
2. `node scripts/cargo.mjs test -p anansi-core --locked
   --no-fail-fast` — expect the lib + integration
   aggregate with only the known live-Ollama
   `semantic_workflow` failures if no Ollama is
   installed; record the exact counts.
3. `pnpm typecheck`, `pnpm test:ui`, and the node suite
   (`node --test tests/docs-validation.test.mjs
   tests/repository-hygiene.test.mjs tests/doctor.test.mjs
   tests/native-setup.test.mjs tests/installer.test.mjs
   tests/candidate-locations.test.mjs
   tests/qualification-fixtures.test.mjs
   tests/native-artifact-acceptance.test.mjs`) — on
   Windows the MSVC installer test is expected to pass.
4. Build API + web, then run each E2E spec once under the
   lease:
   `node scripts/with-application-test-lease.mjs
   node_modules/@playwright/test/cli.js test
   tests/e2e/choose-ai.spec.ts` (then `connect-ai`,
   `pilot-journey`, `ask_anansi`).
5. Real hardware states (native desktop build): capable
   hardware, low RAM, unknown GPU — confirm the wizard
   shows detected/unavailable/unknown honestly and the
   recommendation text names memory sizes with no speed
   claim. Record the actual hardware profile shown.
6. Real runtime: with Ollama or LM Studio installed,
   confirm installed models list first, the suggestion,
   the connection check, save, restart persistence, and
   Ask prefill. Confirm no download or install button
   appears when no model is installed (manual path only).
7. Native credential prompt: in the desktop app, run the
   cloud wizard to credential setup with a synthetic key
   reference; confirm the native prompt appears, cancel
   behaves, and no key material appears in the UI, logs,
   or saved workspace files. Confirm saving performs no
   inference (no provider traffic).
8. Existing-provider preservation: with a configured
   provider + budget, complete the local wizard and
   confirm the provider and budget are unchanged.
9. Fresh v11 workspace restore: restore a v11 backup made
   from the published checkpoint and confirm it opens,
   settings are preserved, and the local-AI fields start
   unset.

## Known limitations

- Automatic runtime/model installation is NOT built;
  the manual path is the only path (§6 of the design
  doc records the required separate design).
- GPU `None` means "no adapter description readable",
  reported as "not detected" — it is not a measured
  claim that no GPU exists.
- Non-Windows hardware values use the backend's
  existing dev fallbacks, not measurements; only
  Windows Win32 values are real readings.
- The disk warning (< 5 GB free) is a UI-only judgment,
  not a measured model requirement; it warns, never
  blocks.
- The connection check confirms the runtime answers and
  lists the model; it says nothing about generation
  quality or speed.
- This slice changes application source. Prior gate
  evidence (G1–G9/W gates, installer/native acceptance)
  was recorded against earlier source and does NOT
  transfer to this tip; no gate claim is made here.
- The wizard's sub-flow headings are not focus targets
  on view change; navigation relies on native controls
  and `role="status"` announcements.

## Proposed global status updates (for Antigravity; not edited here)

- Workspace schema is now 12 (migration
  `0012_local_ai.sql`); v11 workspaces migrate in
  place.
- The "Choose your AI" guided setup exists in onboarding
  step 4 and Settings; Ask prefills from the saved
  local setup. Windows verification of this slice is
  outstanding (checklist above).
- No requirement status change is proposed by this
  slice; gate evidence does not transfer to the new
  tip.
