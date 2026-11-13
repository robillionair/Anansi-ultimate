# Choose your AI — guided first-launch experience: design + acceptance criteria

Baseline: published checkpoint
`94fd4f6f8353b79eb76d3712c5ff30d24afd853d`
(origin/master tip at fetch; includes the NQ-01
repair, the Windows build review, the installer
workflow selector repair, the native picker
observations, and the published pilot status).
This slice builds on that checkpoint. It does not
reopen recovery, installer, or native-picker work,
and it claims no Windows acceptance from Linux.

Authority: MASTER_SPEC §7, §18–19, §67, §69–70;
AN-008, AN-009, AN-020, AN-026; M3.3 evidence
(`docs/evidence/M3-3.md`); Connect AI handoffs
(`docs/handoffs/connect-ai-api-key-setup.md`,
`connect-ai-verification-repair-design.md`).

## 1. What exists today (verified by reading)

- Onboarding (`packages/ui/src/Onboarding.tsx`) has
  4 steps. Step 4, heading `Choose AI setup`, is
  informational text plus `Skip AI setup and enter
  ANANSI` and `Back to privacy`. The installed
  workflow harness (`scripts/verify-workspace.mjs`)
  depends on the heading receiving focus and on the
  skip button's exact accessible name. Both are
  preserved byte-for-byte in this slice.
- Hardware inspection, runtime discovery, and
  tiered recommendations exist and are verified
  (M3.3): `crates/core/src/ai_discovery.rs`,
  `Core::ai_command("discovery", …)`, client
  `aiDiscovery()`. Probes are loopback-only with
  1.5s timeouts (Ollama `/api/tags`, LM Studio
  `/v1/models`, custom loopback endpoints).
  `downloadConsentRequired` is permanently true.
- The Local Models view (`LocalModels.tsx`)
  displays hardware, runtimes, installed models,
  and recommendations, and auto-probes on mount.
  It has no selection, no save, and no connection
  check. The guided flow reuses the discovery op
  but never auto-probes: inspection starts only on
  an explicit user action.
- Connect AI (`Providers.tsx`) has a guided flow:
  catalog (step 1), endpoint (2), credential (3),
  model (4), review/save (5), with host-minted
  credential references, native-prompt credential
  entry, browser refusal with desktop direction,
  discard-draft handling, and orphaned-credential
  listing. Saving calls `providersConfigureAdd`
  and performs no inference. Zero-Cost Lock
  defaults on; budgets and authorization live in
  the backend.
- Ask (`AskAnansi.tsx`) uses its own local-runtime
  path: endpoint/model are per-session UI state
  with hardcoded defaults (`qwen2.5:0.5b`,
  `http://127.0.0.1:11434`). Nothing persists them.
  Ask never reads provider configuration, and
  provider-backed workflows (Ideas, Forge,
  Collider) never read Ask's fields. That
  distinction is preserved and stated in the UI.
- Settings (`Settings.tsx`) has intent, motion,
  and privacy review only. No AI entry point.
- No download, pull, or install machinery exists
  anywhere in `crates/`, `apps/`, or `packages/`
  (searched 2026-11-13; only UI text and an
  `ollama run <tag>` command hint). See §6.

## 2. Design

### 2.1 Shared wizard: `ChooseAi`

New component `packages/ui/src/ChooseAi.tsx`,
used in exactly two places with the same behavior:

- Onboarding step 4 (mode `onboarding`), after
  privacy review.
- Settings (mode `settings`), new "AI setup"
  section. `Workspace.tsx` threads `client`,
  `workspaceId`, and `native` into `Settings`.

Choices screen (both modes), three options:

1. **Use AI on this computer** — local path (§2.2).
2. **Connect an online AI provider** — cloud path
   (§2.3).
3. **Decide later** — in onboarding mode this is
   the existing `Skip AI setup and enter ANANSI`
   button (exact name preserved, harness-safe);
   in settings mode it closes the setup without
   changing anything.

Back is available from every sub-flow to the
choices screen. Cancel/skip never writes a
provider configuration or a local-AI choice.

### 2.2 Local path: `LocalAiSetup`

Steps inside the wizard (one screen, progressive
disclosure; no auto-advance):

1. **Explain.** Plain-language text: what the
   inspection reads (processor, memory, free disk
   space, graphics card if detected, already
   installed local runtimes and their models) and
   what it never reads (personal files, documents,
   browsing history). A single `Inspect this
   computer` button starts it. Nothing is probed
   before that click.
2. **Results.** Hardware summary with three
   states per fact, derived from the contract:
   - *Detected*: value present (e.g. GPU name,
     VRAM bytes).
   - *Unavailable*: the backend reports a zero /
     failed read (total RAM 0, free space 0) —
     shown as "could not be read".
   - *Unknown*: GPU name absent — shown as "not
     detected". The backend's registry scan
     returns no name when no adapter description
     is readable; the UI never claims "CPU-only"
     as a measured fact. A detected name without
     VRAM shows VRAM as "unknown".
   Installed models are listed first, grouped by
   available runtime, each selectable. Then
   recommendations with fit badges and a
   plain-language explanation (§2.5).
3. **Select.** The user picks one runtime +
   model (radio group). A custom loopback
   endpoint field is available (same loopback
   rule as discovery; non-loopback rejected by
   the backend with `Unsupported`).
4. **Check connection.** An explicit `Check
   connection` button re-probes the selected
   endpoint through `aiDiscovery`. The UI states
   in words that this checks reachability and
   lists models only — it is not a generation
   request and sends no prompt. Save stays
   disabled until a check passes for the
   *current* selection.
5. **Save.** `Save local AI setup` persists the
   choice (§2.4) and shows a confirmation naming
   what it affects: Ask opens with this runtime
   and model prefilled. Other screens are
   unchanged; provider-backed workflows still
   need their own provider setup.
6. **No runtime / no model.** A truthful manual
   path: official installation pages
   (`https://ollama.com/download`,
   `https://lmstudio.ai/`, both verified live
   2026-11-13), the `ollama run <tag>` command
   as copyable text (never executed by ANANSI),
   and an `I've installed a runtime — check
   again` re-probe button. No download or
   install button exists in this slice (§6).
7. **Staleness.** Each probe carries a scan
   generation; a late response from a superseded
   probe is ignored. Changing the runtime/model
   selection invalidates the previous check
   result (save re-locks until a fresh check).
   Closing setup discards scan results (no
   scan data is persisted anywhere).

Endpoint unreachable: the runtime shows
`Offline` with "start the application locally"
guidance and the check reports the endpoint
could not be reached; save stays disabled for
that selection. A runtime that answers with an
unexpected contract shows `Unsupported`.

### 2.3 Cloud path: extracted `ConnectAiFlow`

The guided flow is moved verbatim (state,
handlers, labels, control ids, copy) out of
`Providers.tsx` into
`packages/ui/src/ConnectAiFlow.tsx`, and both
the AI Providers view and the wizard render it:

- Step 1: provider picker from the catalog
  (same entries the Providers view lists).
- Step 2: endpoint (catalog prefill, custom
  endpoint advanced settings, backend-derived
  locality).
- Step 3: credential — host-minted reference,
  native prompt via `providersCredentialSet`,
  status/remove, browser refusal with desktop
  direction, guarded discard-draft semantics
  (unused-key removal, owner-refusal and
  in-use handling). No key is ever requested or
  rendered in React, forms, URLs, logs, or
  saved files; only references travel.
- Step 4: model rows (unknown cost treated as
  paid, per existing behavior).
- Step 5: review and save via
  `providersConfigureAdd`. Saving performs no
  inference and never replaces existing
  providers or budgets (additive op; the
  verification repair's `connectionVerified`
  binding is untouched).
- Added copy (both hosts): provider API billing
  is separate from a ChatGPT subscription, and
  this setup never asks for a ChatGPT login.
  ChatGPT OAuth stays disabled/deferred; the
  dev-gated ChatGPT section of `Providers.tsx`
  is not part of the extracted flow and is not
  touched.

In onboarding mode, after save the wizard shows
`Enter ANANSI` (completes onboarding). In
settings mode it shows `Done`. Discard draft
returns to the choices screen (onboarding) or
closes the flow (settings). The Providers view
keeps its catalog list, connected list, permits,
dispatch playground, usage, and session access
exactly as before; only the flow section renders
the extracted component, driven by the same
catalog click that starts it today.

### 2.4 Persistence: local-AI choice in settings

New nullable columns on `workspace_settings`
via migration `0012_local_ai.sql`, following
the `0002_onboarding.sql` precedent exactly:

```sql
ALTER TABLE workspace_settings
  ADD COLUMN local_ai_endpoint TEXT;
ALTER TABLE workspace_settings
  ADD COLUMN local_ai_model TEXT;
```

- `SCHEMA_VERSION` 11 → 12; `CURRENT_SCHEMA`
  gains the migration; the upgrade chain gains
  the `locked_version < 12` step. `SCHEMA_10`
  is unchanged. Backup/restore copy tables with
  `SELECT *` + `column_names()`, so the new
  columns travel with snapshots automatically.
- `WorkspaceSettings` gains
  `local_ai_endpoint: Option<String>` and
  `local_ai_model: Option<String>`. Contracts
  regenerate (`contracts:generate`); only the
  intended additions may appear in the diff.
- `updateSettings` preferences gain
  `localAi?: { endpoint, model } | null`:
  absent = unchanged, `null` = clear, object =
  set. Backend validation reuses the Ask
  loopback rule (`http://` + `127.0.0.1` /
  `localhost` / `[::1]` + port; the helper is
  shared from `ai_discovery.rs` as `pub(crate)`,
  Ask's private copy untouched) and requires a
  model tag of 1–128 printable characters,
  trimmed, non-empty. A non-loopback endpoint
  or bad tag is rejected before any write.
- `AskAnansi` prefills endpoint/model from the
  workspace settings (one `openWorkspace` fetch
  on mount; hardcoded defaults remain the
  fallback when unset). Per-run editing is
  unchanged. The Ask view states it uses the
  local runtime path.
- Clearing is available in Settings ("Remove
  saved local AI setup") and returns Ask to its
  defaults. Saving a local choice never touches
  provider configuration, budgets, permits, or
  Zero-Cost Lock state, and vice versa.

Schema-11 facts in Muse-authored pilot docs
(limitations sheet, scope) are updated to 12
in this slice; Antigravity-owned status files
are not edited — the schema change is recorded
in the delivery handoff instead. Gates do not
transfer to the new source: the handoff states
that the decision build changes and Windows
verification is required before any gate claim.

### 2.5 Recommendation explanation (documented assumptions)

The backend fit levels are reused unchanged
(`generate_recommendations`: effective capacity
= max(VRAM, total RAM); minimum RAM 2/4/8/8/14
GB; `Tight` when available RAM is below the
minimum). The wizard's conservative suggestion
is computed in the UI from those levels:

- Suggest the largest model whose fit is
  `Recommended`; if none, the largest
  `Comfortable`; never suggest `Tight` or
  `Insufficient`.
- If an installed model matches a recommended
  tag, it is suggested first (installed beats
  download).
- The explanation names the inputs in ordinary
  language: total memory, free memory right
  now, the model's minimum memory, and that a
  suggested model leaves room for the rest of
  the system. No speed or quality guarantee is
  claimed; context-window behavior is not
  asserted (the backend carries no context
  assumption, and none is invented).
- Disk warning (UI judgment, warning only, not
  a block): free space below 5 GB shows "less
  than 5 GB free — a model download may not
  fit". The threshold is documented here as a
  UI warning heuristic, not a measured
  requirement; the user can proceed.

### 2.6 Accessibility and motion

Native buttons, inputs, radio groups with
`fieldset`/`legend`; step headings receive
focus on step change (existing Onboarding
pattern); probe/save status via `aria-live`;
errors via `role="alert"`. No new animations;
the existing reduced-motion mechanism is
untouched. Full keyboard operability; no
pointer-only controls.

## 3. Acceptance criteria

- AC-CA1: after workspace creation + privacy
  review, step 4 offers the three choices with
  the wordings in §2.1; the heading `Choose AI
  setup` receives focus and the skip button
  keeps its exact name; the app stays usable
  with no AI setup.
- AC-CA2: the same setup is available in
  Settings and behaves identically (same
  component, same saves).
- AC-CA3: local inspection starts only on an
  explicit click; the explanation names what
  is and is not inspected; no personal files,
  documents, or browsing history are read
  (discovery op unchanged).
- AC-CA4: hardware states distinguish
  detected / unavailable / unknown per §2.2;
  installed compatible models list first;
  recommendations explain themselves in
  ordinary language with no performance
  guarantee; the conservative suggestion
  follows §2.5.
- AC-CA5: selecting a runtime/model and
  saving persists via §2.4; Ask opens
  prefilled; restart preserves the choice;
  clearing restores defaults; existing
  providers/budgets are untouched.
- AC-CA6: the connection check is explicit,
  labeled connectivity-only, and performs no
  generation and no provider traffic; save
  requires a fresh check for the current
  selection; stale/superseded results never
  authorize a save.
- AC-CA7: no runtime/model shows the manual
  path with official links and copyable
  command text; no download/install button,
  automatic download, runtime installation,
  generation, or paid call exists anywhere in
  the slice.
- AC-CA8: cloud path reuses the catalog and
  Connect AI backend end-to-end (provider →
  endpoint → credential → model → review/
  save); native credential prompt on Windows;
  browser users get the desktop direction; no
  key material in React, forms, URLs, logs,
  screenshots, or saved files; saving performs
  no inference; Zero-Cost Lock, authorization,
  and budgets intact; billing-vs-subscription
  explained; ChatGPT OAuth stays
  disabled/deferred.
- AC-CA9: skip, cancel, back, retry, and
  restart behave per §2 (no broken partial
  configuration; draft discard semantics
  preserved; scan results discarded on close).
- AC-CA10: returning users keep existing
  connections, models, and budgets (additive
  saves only; migration preserves v11
  workspaces and settings).
- AC-CA11: Ask's local-runtime path stays
  distinct from provider-backed workflows in
  behavior and in words; no screen implies
  every provider works everywhere.
- AC-CA12: accessible controls, keyboard
  navigation, reduced motion, clear errors.
- AC-CA13: verification covers capable
  hardware, low RAM, insufficient disk,
  unknown GPU, existing runtime/model,
  runtime offline, no runtime, no model,
  endpoint unreachable, stale/superseded
  discovery, native vs paired-browser
  credential behavior, skip/cancel/back/
  retry/restart, existing-provider
  preservation, and zero unauthorized
  provider traffic — with deterministic
  fixtures/fakes on Linux. Existing
  onboarding/Connect AI regressions pass.
  No Windows hardware, native credential, or
  real-model evidence is invented.

## 4. Verification plan

- Rust: migration v11→v12 fixture (old
  workspace opens, settings preserved, new
  fields null); settings validation
  (non-loopback rejected, bad tag rejected,
  save/reopen/clear); restore round-trip
  preserves the choice; `cargo --lib`,
  contracts drift check (intended additions
  only), `tsc`, full UI suite, node suite,
  docs validation.
- UI tests (`packages/ui/tests/`, tsx runner,
  added to `test:ui`): wizard choices + skip
  name; local flow against a fake client for
  every §3 fixture; staleness rules; save/clear
  call shapes; cloud flow reuse (extracted
  component, same labels/ops as before).
- E2E (real stack, lease, synthetic loopback
  servers): new `choose-ai.spec.ts` — local
  path with a fake Ollama server, save,
  restart, Ask prefilled, zero inference
  traffic; skip path; Settings entry;
  preservation. Regressions: `pilot-journey`,
  `connect-ai`, `ask_anansi`.
- Windows rerun checklist in the delivery
  handoff (hardware states on real hardware,
  native credential prompt, real runtime).

## 5. Non-goals (this slice)

- Automatic runtime/model download or install
  (§6). Provider dispatch, routing, budget,
  or Zero-Cost Lock changes. ChatGPT OAuth.
  Generated-code execution. Installer,
  recovery, document-picker, or schema changes
  beyond §2.4. Any gate claim.

## 6. Remaining work (recorded, not built)

Automatic installation requires a separate
approved design: no machinery exists today.
That design must specify, before any code:
download source (official, pinned), size,
destination, integrity check, explicit
approval UI showing all three, progress,
cancellation, failure cleanup, and offline
behavior. Until it is approved, the manual
path in §2.2 is the only path, and no button
in the app may imply otherwise.

## 7. Change surface (planned)

- New: `packages/ui/src/ChooseAi.tsx`,
  `packages/ui/src/LocalAiSetup.tsx`,
  `packages/ui/src/ConnectAiFlow.tsx` (moved
  flow), `packages/ui/tests/choose-ai.test.tsx`,
  `tests/e2e/choose-ai.spec.ts`,
  `crates/core/migrations/0012_local_ai.sql`.
- Changed: `Onboarding.tsx` (step 4 hosts the
  wizard), `Settings.tsx` + `Workspace.tsx`
  (threading + section), `Providers.tsx`
  (renders extracted flow; no behavior
  change), `AskAnansi.tsx` (prefill),
  `settings.rs` / `storage.rs` / `workspace.rs`
  (fields + migration + validation),
  `ai_discovery.rs` (shared loopback helper
  visibility only), contracts (regenerated),
  `client.ts` (`updateSettings` preferences),
  `package.json` (`test:ui` list),
  pilot docs schema facts (§2.4).
- Untouched: provider dispatch/authorization/
  budgets, ChatGPT sign-in, recovery/jobs,
  documents/ingestion, installer/verify
  scripts, `verify-workspace.mjs` selectors,
  Antigravity-owned status files.
