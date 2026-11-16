# ANANSI conversational operator — Checkpoint 2: acceptance criteria (committed before coding)

Baseline: Windows-verified tip `cb70ab8ca2f0ae18db7588365a37e0eb25d481f1`
(`codex/review-operator-cp1-repair`; runtime `04f6af7b`; ZIP SHA-256
`33b5650b…`, MANIFEST 18/18 verified). Checkpoint 2 ONLY: conversational
OpenRouter setup + approval-bound cloud Chat. Checkpoints 3–4 are not
started by this work.

## 1. Reconciliation with the existing Checkpoint 2 plan

The Checkpoint 1 plan (§6) and the Checkpoint C design govern this
slice, reconciled with the owner's Checkpoint 2 commission as follows.
Each reconciliation is deliberate, reviewable, and recorded here —
not a silent substitution.

- **R1 — Credential entry.** The commission says the flow "opens a
  dedicated masked credential field inside the setup flow"; the
  Checkpoint C design and the Connect AI slice both require keys to
  enter ONLY through the operating system's native credential prompt,
  never through a browser field. Reconciled: the flow's credential
  step opens the EXISTING native prompt (the masked field, supplied
  by the OS) from inside the flow, and the key goes straight to the
  OS credential store under a host-minted reference. No browser
  password field is added anywhere. In the browser edition the step
  shows the existing refusal + desktop direction, exactly as
  Connect AI does. The commission's own security section ("Use the
  existing secure credential store", "Keep credentials out of
  conversation history, model prompts, logs…") supports this
  reading; a browser key field would violate the standing rule.
- **R2 — Mini's role.** The commission says "Mini guides the
  conversation" and also "Do not depend on the 0.5B model reliably
  following security instructions." Reconciled: the setup flow's
  guidance text is FIXED, deterministic, reviewable copy — it plays
  the guiding role without depending on Mini. NO model-generated
  text appears inside the flow, advances it, or authorizes anything.
  Mini remains available in the surrounding Chat conversation, and
  the flow is entered deterministically (exact phrases + a visible
  button). This is stricter than the Checkpoint C design (which
  allowed Mini text for the explain step) and is justified by the
  commission's own security instruction.
- **R3 — Test message.** The commission's separate explicit test
  message runs on the SAME approval-bound stream path as cloud
  Chat (one path, proven once), with a fixed prompt shown to the
  user before the click. It is not a second dispatch mechanism.
- **R4 — Persisted cloud target (REVISED 2026-11-16, before
  implementation).** As first written, R4 proposed a schema 14
  SQLite migration mirroring the local-AI choice. Grounding found
  the schema bump's blast radius disproportionate for a two-field
  preference: the storage migrator, the restore-validation schema
  groups and staging migrators, the vault version allow-list, and
  the release acceptance scripts all key off the schema version
  (the schema 13 slice touched all of them). Revised: the cloud
  Chat target persists as an atomic JSON sidecar beside the
  provider config (`<root>/provider-config/<workspace>
  .cloud-target.json`, `{provider, model}` or absent), written
  by a new owner-only op `providers-cloud-target-set`
  (set/clear), reported by `providers-status`, and validated
  against live config on every use. No SQLite schema change. The
  restart promise is unchanged: the target survives restart and a
  stale target is re-chosen, never silently substituted. Dispatch
  re-validates via `expectedTarget` regardless.
- **R5 — Free-only.** Enforced in the backend from the provider's
  CURRENT pricing response: exact-zero prompt AND completion
  prices, parsed as decimals. A model name containing "free"
  proves nothing either way. Unknown pricing is excluded from
  free-only and treated as paid (M5-D5) elsewhere.
- **R6 — Dispatcher.** The typed dispatcher stays a read-only
  foundation in this checkpoint (no transport op; that is a
  Checkpoint 3 item per the architecture doc). The setup flow uses
  the typed, allowlisted backend ops directly, driven by a
  deterministic UI state machine. The action-catalogue entries for
  `configure-provider` / `send-cloud-chat` keep checkpoint 2 and
  the dispatcher outcomes for them name the implemented UI path
  instead of a future checkpoint.
- **R7 — Scope.** OpenRouter only in the conversational flow. The
  new models-list backend op accepts any OpenAI-compatible catalog
  provider (the adapter family is provider-agnostic); the UI
  allowlist is OpenRouter. No OAuth, no fine-tuning, no automatic
  installation, no unrelated operator actions, no Ask-composer key
  interception (Normal Chat composer only; the Advanced Ask
  composer is explicitly out of scope, per Checkpoint C open
  question 1, left for review).

## 2. Acceptance criteria

### Setup flow — deterministic state machine

- **AC-C2-1 (entry).** The exact phrases "Help me set up
  OpenRouter", "Set up OpenRouter", and "Set up OpenRouter using
  free models" open the setup flow from Chat via the deterministic
  guidance matcher, before any inference; a visible "Set up
  OpenRouter" button offers the same entry. No model output can
  open or advance the flow.
- **AC-C2-2 (states).** The flow is a fixed state machine:
  explain → cost preference (free-only default; paid is a
  separate explicit choice) → credential → retrieve models →
  choose model → review → save → done + test offer, with Cancel
  reachable from every state. Each state renders fixed UI and
  fixed text; advancing requires the person's explicit click.
  Cancel abandons the draft without saving; a stored-but-unsaved
  key is handled through the existing guarded-remove / orphan
  path, never duplicated.
- **AC-C2-3 (credential).** The key enters only through the
  native prompt into the OS store under a host-minted reference
  (existing ops). It never appears in chat, prompts, logs,
  telemetry, fixtures, exports, backups, or DTOs. In the browser
  edition the step refuses with the desktop direction and the
  flow pauses there (no dead end, no key field). A cancelled
  prompt changes nothing and offers a clean retry.
- **AC-C2-4 (free-only enforcement).** The backend derives the
  saved model's cost class from the retrieved pricing: free-only
  candidates have prompt == 0 AND completion == 0 as exact
  decimals from the provider response. A `:free`-suffixed name
  with nonzero pricing is NOT free-eligible; a name without
  ":free" with zero pricing IS eligible. Missing or unparseable
  pricing is "unknown": excluded from free-only, saved as cost
  `unknown` (treated as paid) if chosen in the paid branch, with
  the lock consequence explained.
- **AC-C2-5 (retrieval failures).** 401 → credential-refused copy
  with the next step; empty list → "no models returned" + retry;
  429 → rate-limited copy honoring Retry-After, with retry;
  network failure and malformed responses → plain actionable
  errors. No failure path saves anything or generates anything.
  A late (superseded) list response cannot overwrite newer state.
- **AC-C2-6 (save).** Saving happens only after explicit
  confirmation of the exact review card (provider, endpoint,
  locality, credential stored state, model, cost class/pricing,
  preserved-budget note, cloud-Chat target). The save uses the
  existing atomic `providers-configure-add`; a failed save leaves
  the previous working configuration intact and usable, with
  retry returning to the review step. Zero provider requests
  occur during setup, before the test.
- **AC-C2-7 (restart).** After a restart, the saved provider,
  budget, credential presence, and cloud-Chat target survive
  (persisted config + keyring + settings). Verification remains
  session-scoped and is not claimed across a restart.

### Cloud Chat + test message

- **AC-C2-8 (approval-bound streaming).** Stream-start enforces
  `expectedTarget` in the locked phase mirroring unary dispatch
  (ChooseModel mode + `chosen` match + live-config match,
  including endpoint, locality, and cost). Stale targets,
  changed configs, and non-ChooseModel modes refuse BEFORE any
  traffic. The blanket refusal is replaced ONLY by this
  enforcement; no path accepts `expectedTarget` unenforced.
- **AC-C2-9 (test message).** The test is a separate explicit
  action with the fixed prompt and the exact target shown before
  the click. The approved target receives the request; a
  replaced/changed target receives ZERO requests (proven by fake
  hit counts). The outcome reports actual success or the
  actionable error; no silent substitution ever occurs.
- **AC-C2-10 (cloud Chat mode).** Chat gains a third mode with
  its own conversation context (never mixed with help/knowledge).
  The disclosure line (provider, model, "your messages go to
  this provider", cost class) appears before the first message
  and on every answer; the header shows the configured
  provider/model honestly. Stop/Retry work through the stream
  run registry under the standing cancellation rule. A mid-stream
  failure ends the stream naming the bound target; it never
  switches provider, model, endpoint, locality, or cost.
  My knowledge restrictions are unchanged (loopback-only,
  sources, no cloud).
- **AC-C2-11 (cancellation/staleness).** Cancelling a cloud run
  ends backend work boundedly with accounting cleanup; no UI
  Cancelled event fires while backend work remains active. Late
  responses for superseded runs cannot display obsolete answers
  or save obsolete configuration. Cancelling setup mid-flight
  leaves no partial config.
- **AC-C2-12 (paid branch).** Paid choice is a separate explicit
  selection; the review card shows pricing and the Zero-Cost
  Lock state. A paid test dispatch requires a fresh single-use
  permit with a stated token cap, and the request carries the
  lock off for that single dispatch only — both disclosed before
  the click. Setup itself never authorizes spend; the lock
  default stays on everywhere else. Unknown-cost models are
  blocked under the lock without a permit (existing gate).

### Security

- **AC-C2-13 (composer interception).** Key-shaped text pasted
  into the Normal Chat composer (documented prefix set:
  `sk-or-v1-`, `sk-`, `sk-ant-`, `AIza`, `xai-`, `hf_`, with a
  length floor) is refused BEFORE any inference, with guidance
  to the secure field and an offer to open setup. The refused
  text is never sent, stored, logged, or echoed — the refusal
  contains no part of it. Ordinary prose, UUIDs, and bare hashes
  do not trigger.
- **AC-C2-14 (no credential leakage).** Cloud Chat prompts
  contain only the conversation; the key is resolved server-side
  at dispatch. No test fixture contains a real-shaped key
  (synthetic values only, documented). A credential sweep over
  the diff is clean.
- **AC-C2-15 (billing wording).** The flow states that provider
  API billing is separate from any ChatGPT subscription, reusing
  the existing Connect AI wording, and never asks for a ChatGPT
  login.

### Preservation + verification

- **AC-C2-16 (preservation).** Mini help, unavailable-Mini
  guidance, model-identity answers, the normal journey, tamper
  protection, the Connect AI Settings flow, and the Windows
  fixture corrections (tamper-manifest isolation, no-model
  discovery fixtures) all still pass; the fixture-correction
  blocks are untouched.
- **AC-C2-17 (verification).** Rust (lib + provider-dispatch +
  new tests), UI suite, contracts 0 drift, tsc 0, docs PASS,
  node suite, and focused E2E (new setup/cloud specs +
  regressions) run on the final tip. Linux evidence is
  distinguished from Windows acceptance. No live provider
  request ran; no real credential was used; no paid call was
  made. The full 92-file battery is not re-run (narrow slice;
  the focused set + regressions are the evidence).

## 3. What does NOT land

OAuth, fine-tuning, automatic software installation, unrelated
operator actions, dispatcher execution of mutations, a transport op
for the dispatcher (Checkpoint 3), Ask-composer interception,
changes to the Tauri setup hook (never resurrected), BUILD_STATUS /
ROADMAP / REQUIREMENTS_MATRIX edits (Antigravity-owned),
reviewer-probe edits, installer changes, or any weakening of the
stream-start refusal, the Zero-Cost Lock, or the permit system.
