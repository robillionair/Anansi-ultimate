# ANANSI v1 usability overhaul, Checkpoint 1 — delivery handoff

Normal mode (default) plus conversational Ask: a simple interface
(Chat, My knowledge, Create, Projects, Settings) with the existing
detailed tools available through Advanced mode, one shared AI setup
experience, and a real multi-turn chat over workspace evidence. The
Choose-AI slice is incorporated, not duplicated: its nine commits are
cherry-picked unchanged after the design commit, and the wizard is the
only setup flow. Complete vertical workflow; no new provider dispatch,
no downloads, no inference on save, no generated-code execution.

## Identity

- Baseline (published checkpoint, verified `origin/master` tip
  before branching): `94fd4f6f8353b79eb76d3712c5ff30d24afd853d`
  ("docs: publish current pilot progress, README and Windows
  evidence [skip ci]").
- Branch: `muse/v1-usability-normal-mode`.
- Tip: see `MANIFEST.json` in the delivery ZIP (exact tip, commit
  list, and verification summary).
- Design + acceptance criteria (AC-U1..U16, AC-M1..M8) were committed
  before implementation:
  `docs/handoffs/v1-usability-normal-mode-design.md`.
- Application version stays the generic `0.1.0`; build identity
  is the source commit + branch + bundle hash, never the version
  alone.

## What changed

Backend (schema 12 → 13):

- New migration `crates/core/migrations/0013_ui_mode.sql` adds
  the nullable `ui_mode` column to `workspace_settings`.
  `UpdateSettingsRequest.uiMode` follows the same tri-state
  discipline as the local-AI choice (absent = unchanged, null =
  clear, string = set; only `"normal"`/`"advanced"` accepted).
  Restore validation, staging migrators, schema-group pinning, and
  the vault version allow-list all cover schema 13; backup/restore
  round-trips the mode (asserted in `backup_restore.rs`).
- `AskRequest` gains the optional `conversationContext` field
  (`ConversationTurn[]`, serde default, unknown fields rejected).
  Bounds are validated before compilation: at most 3 turns, empty
  or over-long questions rejected, answers truncated to 600 chars,
  whole section capped at 2,000 chars by dropping the oldest turns.
  The section is appended after context compilation, never inside
  the shared compiler, labelled "Earlier in this conversation (not
  evidence; do not cite):". Retrieval uses the current question
  only; citations come from evidence only; the insufficient-evidence
  rule is unchanged. No cloud extension: Ask stays loopback-only by
  construction (AC-U16, §3.3 of the design).

Frontend:

- `Navigation.tsx`: Normal mode renders exactly Chat, My knowledge,
  Create, Projects, Settings in order. Advanced mode renders the
  full navigation minus the duplicate "Ideas & Product Forge"
  button, with MCP relabelled "App connections (MCP)". Mode never
  gates a view: every view stays reachable by direct navigation.
- `Workspace.tsx`: the mode derives from `settings.uiMode`
  (NULL/other = Normal, fail closed); landing is the mode home
  (Chat / Dashboard); switching preserves the current view when it
  is listed in the target mode. The workspace overview card now
  points at Create.
- `Settings.tsx`: view switcher with the §2.3 disclosure copy, plus
  "Manage workspace" and "Connection & pairing" links so Normal
  mode can reach every destination. The AI-setup summary now names
  Chat as well as Ask.
- `Chat.tsx` (new): conversation timeline, multiline composer
  (Enter sends, Shift+Enter breaks the line), streaming with Stop /
  Retry / New conversation, per-answer "Save as note", an AI
  indicator naming the model and "on this computer", and the
  session-only persistence policy under "How conversations are
  kept". AI resolution is saved choice → detected installed model
  → empty state; there is no hardcoded default and no raw
  endpoint/model-tag field on the surface. Stale responses are
  guarded by run epoch + run id: superseded polls never write
  state, and cleanup forgets only its own run.
- `AnswerView.tsx` (new): the answer/citations/disclosure rendering
  extracted verbatim from `AskAnansi.tsx`, with per-answer toggle
  state and a parameterised manifest id, so Chat and Advanced Ask
  disclose identical content.
- `Knowledge.tsx` (new): one entry for documents, notes, and
  memories, with counts, provenance, project labels, and truthful
  grounding copy (workspace-wide grounding, Sealed records never
  sent, chat never creates knowledge).
- `Create.tsx` (new): four plain-language tasks with advanced names
  as secondary labels, an explicit Choose-project / Create-project
  step reusing the existing project-focus mechanism, and a
  provider-prerequisite explanation that never blocks routing
  (sections keep their own gates). Product Forge copy states code
  is never run here.
- `Projects.tsx` / `Dashboard.tsx`: focus sections extended to
  `ideas`/`swarm`/`forge`; the two stale ConceptCard buttons
  ("Send to Collider", "Start Building", with false milestone
  titles) are removed; "Compare" keeps its truthful hint.
- `Mcp.tsx`: heading "App connections" plus a purpose sentence; the
  approval-per-call copy is unchanged.
- `tokens.css`: minimal chat/create styles; no global rule changed.

Checkpoint 2 is design only (§10 of the design doc, AC-M1..M8). No
Checkpoint 2 code was written.

## Refinement from the design (recorded honestly)

The design said follow-up context uses the last turns. The
implementation sends only turns with result status `answered`:
offline, insufficient-evidence, stopped, and failed attempts
contribute nothing, because canned and partial messages are not
conversation content. Retry re-sends the same question with the same
stored context and appends a new message; the failed/stopped attempt
stays visible, marked. Both behaviors are covered by unit tests
(`followUpContext`) and by the journey spec.

## Acceptance mapping (AC-U1..U16)

- AC-U1: unit tests (exact 5-button Normal list, order, Advanced
  full list, no duplicate) + journey spec nav assertions.
- AC-U2: schema-13 migration, tri-state update, restore/vault
  handling, backup round-trip assertion; mode persistence across
  restart asserted in the choose-ai regression (Dashboard landing
  after restart) and in the journey spec (Normal nav after
  restart).
- AC-U3: mode-switching assertions in the empty-states spec
  (workspace + kept note visible in both modes, disclosure copy,
  landing rules); backend work is untouched by the switch (nav
  lists only).
- AC-U4: Chat streaming/Stop/Retry/New-conversation covered by
  the journey spec (held generation, stopped copy, no late answer,
  retry answers); epoch/id guards covered by code review + the
  stale-response assertions.
- AC-U5: indicator assertions in both new specs; the UI test
  asserts no endpoint/model field renders on Chat.
- AC-U6: `resolveChatAi` unit tests (saved > detected > null);
  journey spec asserts the detected model is used and no
  `qwen2.5:0.5b` default appears; empty-states spec asserts the
  no-model empty state names no default.
- AC-U7: shared `AnswerView`; journey spec asserts citations from
  evidence only on both the first and the follow-up answer, and
  the recorded generation prompt carries the not-evidence label.
- AC-U8: 6 backend unit tests + contracts regeneration; journey
  spec proves the bounded context reached the model (recorded
  prompt contains the section label + first Q/A) and that the
  first prompt has no section; insufficient-evidence behavior
  covered by the no-evidence turn (zero generation calls).
- AC-U9: journey spec asserts leaving Chat discards the timeline,
  restart empties it, and "Save as note" creates a note visible in
  My knowledge that survives restart.
- AC-U10: Create hub unit tests + journey/empty-states specs
  (four tasks, secondary labels, Create-project and
  Choose-project paths, provider explanation, no dead buttons —
  the Continue button stays disabled until a project is chosen).
- AC-U11: unit tests assert the duplicate nav button is gone in
  both modes; the ConceptCard removal is verified by code
  inspection (no remaining references) + tsc + UI suite.
- AC-U12: Knowledge unit tests + journey spec (document found in
  My knowledge, Sealed/no-auto-knowledge copy asserted).
- AC-U13: McpView unit test (purpose sentence, approval-per-call
  copy, no automatic execution); copy audit below.
- AC-U14: the Choose-AI commits are cherry-picked unchanged; no
  second setup flow exists (Chat/Create/Settings route to the one
  wizard); connect-ai, pilot-journey, ask_anansi, and choose-ai
  regressions pass (Zero-Cost Lock, approval, privacy, recovery
  behavior preserved).
- AC-U15: normal-journey + normal-empty-states specs (see
  Verification). No real-model quality or Windows/native claim is
  made anywhere in this handoff.
- AC-U16: Chat is local-only; the empty state explains that a
  cloud provider powers Create tasks while Chat needs a local
  model; no UI copy promises cloud-backed chat. Cloud-backed chat
  is remaining work (§9 of the design).

## MCP copy audit (AC-U13)

`Mcp.tsx` was audited for arbitrary-app-control or automatic-
execution wording: the only automation-related sentences are the
existing denials ("Nothing is invoked automatically, and remote
servers are never called", "never sent anywhere automatically").
No over-promise was found; no register-form or dialog copy was
changed. The list label "MCP servers" and the empty state "No MCP
servers configured yet." are accurate and were kept.

## Spec adaptations (intended behavior changes, stated plainly)

Normal mode is the default, so pre-existing specs that exercise
Advanced surfaces needed mechanical, meaning-preserving updates.
Nothing was weakened: every adapted spec asserts the same product
behavior as before, in Detailed view where it tests Advanced
surfaces.

- All API `workspaces/settings` calls in specs, and the shared
  `startSession` helper (`collider-three-helpers.ts`), now set
  `uiMode: 'advanced'`. 37 files, one field each.
- Specs that walk onboarding UI (pilot-journey, choose-ai, memory,
  backups, export, vault, entities, memory-lifecycle, dashboard
  empty-state, workspace, onboarding) switch to Detailed view via
  Settings after Skip and assert the Chat landing first.
- `choose-ai` additionally proves mode persistence: after restart
  the landing is Dashboard because Detailed view was saved.
- `job-recovery`'s mock workspace settings gain `uiMode:
  'advanced'` (it mounts the Jobs view against a mock API).
- MCP specs click "App connections (MCP)" (the renamed nav label).
- `onboarding` no longer clicks the removed "Ideas & Product
  Forge" button (uses "Projects"); `onboarding` and `workspace`
  no longer click a button named exactly "Workspace", which does
  not exist anywhere in the UI (the components test asserts its
  absence from the nav) — they use Settings → "Manage workspace".
  Those clicks cannot have passed in the browser client as
  written; the adaptation restores the specs to working order.
- `onboarding` asserted step-4 copy ("Local Models can inspect
  your hardware…") that the Choose-AI slice removed in 157f152;
  it now asserts the current wizard copy. That failure predates
  this slice and surfaces now that onboarding is re-run.
- `verify-workspace.mjs` (reviewer-owned installed-workflow
  script) was NOT edited: after Skip it expects the workspace
  overview (`.workspace-id`) and a Dashboard → Manage workspace
  close path, both of which need a Detailed-view switch under the
  new default. Proposed adaptation for the reviewer: after Skip,
  switch to Detailed view via Settings (or navigate via Settings
  → Manage workspace); `close()` can go via Settings → Manage
  workspace in both modes. See the Windows checklist.

## Verification (Linux only — no Windows claim)

- Cargo lib: 355/355 (349 at the Choose-AI tip + 6 conversation-
  context tests).
- Full core run (`cargo test -p anansi-core --locked
  --no-fail-fast`): 735 passed, 4 failed. The 4 failures are the
  pre-existing live-Ollama `semantic_workflow` tests (no Ollama on
  this VM; connection refused at 127.0.0.1:11434), unchanged from
  the Choose-AI tip. An earlier full run also caught one missed
  test expectation (the v1-migration settings snapshot lacked the
  new `uiMode` field); fixed test-only in `f707211` and
  re-verified by this clean re-run.
- Contracts: `node scripts/contracts.mjs --check` exit 0
  (regeneration adds only `ConversationTurn`,
  `conversationContext?`, and `uiMode?`).
- TypeScript: `tsc --noEmit` exit 0.
- UI suite: 372/372 (362 + 8 new normal-mode tests + 2 new
  navigation tests).
- Node suite: 69/70; the sole failure is the pre-existing
  Windows-only MSVC installer test, which fails on Linux by
  design.
- Docs validation: PASS (411 Markdown files).
- Vite build: exit 0 (pre-existing chunk-size warning only).

End-to-end (real API binary + built web app + loopback fakes,
synthetic data only, one spec per lease invocation):

- `normal-journey.spec.ts` 1/1 — fresh start, Choose AI with a
  fake runtime, grounded chat, follow-up context proven in the
  recorded generation prompt, Stop/Retry, Save as note, document
  import found in My knowledge, guided Create task, restart under
  the session-only policy.
- `normal-empty-states.spec.ts` 1/1 — no-AI empty state, Decide
  later, mode switching with data preserved, Choose-project path,
  700 px no-overflow check, keyboard sending (Enter / Shift+Enter),
  reduced motion.
- Regressions, all 1/1 unless noted: `choose-ai`, `connect-ai`,
  `pilot-journey`, `ask_anansi`, `memory`, `mcp` (6/6),
  `job-recovery`, `onboarding` (3/3), `workspace`.
- `dashboard.spec.ts`: 5/6. The failing test ("quick actions jump
  to Ask, LARP, and project creation") fails identically on the
  unmodified baseline `94fd4f6` in a scratch worktree (built from
  the published checkpoint alone): after LARP mode is enabled, the
  fullscreen LARP HUD canvas intercepts the "+ New Project" click.
  This is a pre-existing LARP overlay failure, not caused by this
  slice; no LARP code or global style was touched. It is recorded
  here, not fixed: LARP repair is separate scope.
- The remaining adapted specs (collider/forge/swarmtank/somnia/
  transfer/evaluations/artifacts/ideas/opportunities/search/
  larp/app_checkpoint and the rest) were adapted by the same
  mechanical `uiMode` change but were NOT individually re-run on
  Linux in this slice; the Windows reviewer should run the full
  battery. The adapted set is listed in the commit
  "E2E: normal journey + empty states; adapt specs to the Normal
  default".

What was NOT verified: real hardware states, the native credential
prompt, a real runtime/model, native desktop behavior, installer
behavior, and anything on Windows. Prior gate evidence (G1–G9,
W1–W7) does NOT transfer to this tip; no gate claim is made.

## Windows rerun checklist (for the reviewer)

1. Fetch and verify the bundle + MANIFEST from the ZIP alone;
   check out the exact tip; confirm a clean tree and the baseline
   ancestry.
2. `tsc`, contracts `--check`, UI suite, node suite, docs
   validation, cargo lib + full core run (expect only the 4
   pre-existing live-Ollama `semantic_workflow` failures where no
   local model is present).
3. E2E battery: the two new specs, the four named regressions,
   and the full adapted set (see above). Confirm the dashboard
   LARP failure reproduces on Windows as at baseline, or record
   any difference.
4. Real hardware states in the local-AI inspection (detected /
   unavailable / unknown), a real runtime with a real installed
   model driving Chat end to end, and the native credential prompt
   on the cloud path.
5. A v12 backup restore (schema 13 migration on restore), mode
   persistence across a real restart, and backup/restore of the
   mode.
6. Narrow-window (700 px) + keyboard-only + reduced-motion pass on
   Windows.
7. `verify-workspace.mjs`: apply the proposed Detailed-view
   adaptation above (reviewer-owned file, not edited here) and
   re-run the installed-workflow checks.
8. Confirm no Linux-only result above is presented as Windows
   acceptance.

## Known limitations

- Chat is local-only in Checkpoint 1. A cloud-only user sees the
  empty state explaining Chat needs a local model; cloud-backed
  chat needs the separate provider-routing design (§3.3).
- Conversations are session-only by explicit policy: leaving Chat,
  reloading, restarting, or closing the tab discards them. Only
  "Save as note" persists an answer, as a Proposed note.
- Automatic runtime/model installation was not built; the manual
  path with official links is the only install path, as in the
  Choose-AI slice.
- The mode switch discards unsaved edits on the current screen,
  as when moving to another screen (disclosed in Settings).
  Backend work (jobs, Ask runs) is unaffected by the switch.
- The dashboard LARP quick-actions failure (above) is pre-existing
  and open.
- `verify-workspace.mjs` needs the reviewer-side adaptation above
  before the installed-workflow checks run against this tip.

## Remaining work (not built here)

- Checkpoint 2 implementation ("Remember this" + reviewable
  memory suggestions, AC-M1..M8) — design only in this slice, to
  be implemented after Windows review of Checkpoint 1.
- Cloud-backed Chat through the existing provider routing,
  disclosure, privacy, cost, and approval machinery (no parallel
  dispatcher).
- Persisted conversations (opt-in retention per the §3.4 policy
  discussion), if ever commissioned.
- Automatic installation (separate approved design required).
- Windows verification of everything above; installer/native
  qualification remains with the reviewer.

## Proposed global corrections (for Antigravity; nothing edited)

- BUILD_STATUS / decision sheet: record this slice as delivered
  for Windows review with prior gate evidence NOT transferred;
  add the dashboard LARP quick-actions failure as a known
  pre-existing failure reproduced at baseline; note the
  `verify-workspace.mjs` adaptation need.
- No README, MASTER_SPEC, REQUIREMENTS_MATRIX, or Antigravity-
  owned file was edited in this slice.

## Boundaries honored

- No merge to master, force-push, or remote CI; delivery is a
  verified Git bundle inside a checksummed ZIP.
- No real credentials, inference, model downloads, owner-data
  changes, generated-code execution, pushes, publication, or
  installer promotion. No Antigravity-worktree modification.
- No application behavior was changed outside the granted slice:
  workflow semantics, approval gates, immutable artifacts,
  Zero-Cost Lock, and recovery behavior are preserved; the only
  backend changes are the bounded `conversationContext` field and
  the `ui_mode` preference column.
- Checkpoint 2 was designed, not implemented. Work stops after
  this Checkpoint 1 delivery.
