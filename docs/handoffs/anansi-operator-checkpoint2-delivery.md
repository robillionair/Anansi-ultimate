# ANANSI conversational operator — Checkpoint 2 delivery handoff

Branch `muse/operator-checkpoint2`, code tip
`65412790b15f5ed45593a34477b98f8233804a93`, baseline the
Windows-verified tip `cb70ab8ca2f0ae18db7588365a37e0eb25d481f1`
(`codex/review-operator-cp1-repair`; runtime `04f6af7b`). This
handoff is the final docs-only commit on the branch; the exact
delivery tip is in the delivery message. No merge, no push, no
installer change. Checkpoints 3–4 are NOT started. This delivery
STOPS after Checkpoint 2.

Acceptance criteria were committed before code
(`docs/handoffs/anansi-operator-checkpoint2-ac.md`, AC-C2-1..17)
with reconciliations R1–R7; the plan is
`docs/handoffs/anansi-operator-checkpoint2-plan.md`. The owner
guide is `docs/handoffs/anansi-operator-checkpoint2-owner-guide.md`.
The architecture doc carries a Checkpoint 2 section.

## What was built

**Backend** (`crates/providers`, `crates/core`, contracts, client).

- `ai/providers-models-list` (new, owner-only): a read-only fetch
  of a catalog provider's OpenAI-compatible `GET /v1/models`
  through the existing transport, credential resolution, and
  error taxonomy. Runs before any configuration is saved; sends
  no prompt and generates nothing. Pricing is parsed as strict
  decimals from the provider response: `is_free` only when both
  prices are known and exactly zero. No budget, permit, or
  verification involvement. Network call outside the backend lock.
- `ai/providers-stream-start` now enforces `expectedTarget` with
  the same locked Phase 1 as unary dispatch — the identical
  `enforce_expected_target` function, in the identical position
  (after `enforce_configured_model`, before the stream cap,
  permit, runtime, and fingerprint snapshot). The blanket refusal
  is replaced ONLY by this enforcement; the enforcement runs
  only when `expectedTarget` is present, so streams without it
  behave exactly as before.
- `ai/providers-cloud-target-set` (new, owner-only) + the JSON
  sidecar `<root>/provider-config/<workspace>.cloud-target.json`
  (`{provider, model}` or absent; R4 revision — no SQLite schema
  change). Persist-before-install; a set target must name a
  configured, enabled provider/model; clearing is always allowed.
  `ai/providers-status` reports the target and the full
  configured base URL (configuration metadata; the binding
  compares the exact endpoint).
- Contracts regenerated (0 drift); the client gained
  `providersModelsList`, `providersCloudTargetSet`, and
  `expectedTarget` on dispatch/stream-start, and surfaces
  models-list errors verbatim.

**Frontend** (`packages/ui`).

- `OpenRouterSetup.tsx`: the deterministic setup state machine
  (explain → cost preference → credential → retrieve → choose →
  review → save → done + test). Fixed copy throughout; no model
  text inside the flow; no browser key field — the credential
  step launches the existing native prompt under a host-minted
  reference (minted once, reused across retries), with the
  browser refusal + desktop direction. Cancel from every step;
  stored-but-unsaved keys are removed best-effort through the
  guarded remove. Save is `providers-configure-add` +
  `providers-cloud-target-set`; a target-set failure warns
  instead of failing the save. The test message is a separate
  explicit action on the approval-bound stream path with the
  fixed prompt shown first.
- `Chat.tsx`: a third `cloud` mode with its own bounded context,
  disclosure line, honest header, Stop/Retry through the run
  registry, a target chooser, and save-as-note with provider
  provenance. The composer intercepts key-shaped drafts before
  any inference (documented prefix set + length floor), with no
  echo. The guidance matcher opens setup on the three exact
  phrases; model questions answer deterministically in cloud
  mode too. My knowledge mode is unchanged.
- Pure helpers, all unit-tested: `credentialGuard.ts`,
  `pricing.ts` (exact string arithmetic for per-million display),
  `cloudChat.ts` (free-only filtering, pricing-derived cost
  class, live-status target resolution, binding construction,
  bounded trimmed context).

**Catalogue + dispatcher.** Capability catalogue v2: the `chat`
and `ai-setup` entries describe the implemented flows, and the
Mini persona directs provider-setup questions to the Chat flow or
Settings. The dispatcher stays a pure read-only function; its
`configure-provider` / `send-cloud-chat` outcomes now direct
callers to the implemented Chat paths instead of refusing. All
other mutating intents still refuse honestly naming their
checkpoint. The frozen evaluation dataset and rubric are
unchanged.

## Acceptance mapping

- **AC-C2-1 entry.** Exact phrases + visible button. Unit tests
  pin the three phrases and near-miss nulls; the E2E spec proves
  the phrase opens the flow and the empty-state button exists.
- **AC-C2-2 states.** Fixed machine, Cancel everywhere, draft
  cleanup via guarded remove. E2E proves explain → preference
  (free checked by default) → credential → browser refusal →
  close; the later states are desktop-gated (see Limits).
- **AC-C2-3 credential.** Native prompt only; no browser field
  (static test asserts no `<input>` in the first render and no
  password field); browser refusal E2E-proven; the reference is
  minted once and reused across prompt retries.
- **AC-C2-4 free-only.** Rust integration test: both directions
  of the `:free` trap, verbatim paid pricing, missing/numeric/
  malformed pricing all unknown and never free. Unit tests pin
  `visibleModels` / `costClassFor`.
- **AC-C2-5 retrieval failures.** Rust tests: 401 credential
  copy, 429 with Retry-After seconds named, empty list as
  success-with-zero, malformed/missing-data unreadable-list
  errors, unreachable endpoint. Late-response protection is the
  `modelsSeq` guard in the flow (see Limits).
- **AC-C2-6 save.** Review card shows provider, endpoint,
  locality, model, pricing, credential state, Zero-Cost Lock
  behavior, and the Cloud Chat target; save is atomic
  configure-add; the Rust test proves a failed configure-add
  preserves the previous configuration and target; E2E proves
  zero fake-provider hits during setup.
- **AC-C2-7 restart.** Rust test: config + credential presence +
  target survive a fresh Core; verification stays session-scoped;
  the sidecar holds no secret and no credential reference. E2E
  proves the sidecar survives API restarts through the UI.
- **AC-C2-8 approval-bound streaming.** Rust tests: exact-target
  streams; auto mode, mismatched chosen, stale endpoint, cost
  and locality mismatch, and config-changed-after-approval all
  refuse before traffic (hit counts zero on both fakes).
- **AC-C2-9 test message.** One path (R3). The Rust bound-stream
  test proves the approved target serves and the replacement
  receives zero requests, with completion verifying only the
  serving connection. The UI test click itself is desktop-gated
  (see Limits).
- **AC-C2-10 cloud mode.** Own context (unit test: cloud turns
  stay in cloud mode), disclosure + header, Stop/Retry, failures
  name the bound target, no mid-stream switching (the poll loop
  only polls the started run; the binding is verified once in
  Phase 1). My knowledge untouched (regressions green).
- **AC-C2-11 cancellation/staleness.** Stop initiates the
  backend cancel and bumps the epoch so late events are
  discarded; the Rust cancel test proves bounded exit (a
  Cancelled error surfaces, no completion, no verification).
  This matches the existing Chat modes: the `stopped` UI state
  records the user's action; no backend Cancelled event is
  fabricated. Setup cancel leaves no partial config (save is a
  single atomic op; draft cleanup is best-effort guarded
  remove). The models-list sequence guard is code-reviewed, not
  executably tested (see Limits).
- **AC-C2-12 paid branch.** Separate explicit choice; review
  card shows pricing and lock behavior; paid/unknown test and
  chat turns use a fresh single-use permit with the stated cap
  and the lock off for that message only, disclosed before the
  click (header + test-step copy). Setup never authorizes spend;
  the lock default is unchanged.
- **AC-C2-13 interception.** Unit tests (shapes trigger incl.
  mid-prose; UUIDs/hashes/short prefixes/prose do not) + E2E
  (warning, cleared composer, no timeline entry, the fake key
  appears nowhere on the page).
- **AC-C2-14 no leakage.** Credential sweep over the full diff:
  clean — only prefix constants, placeholder test fixtures
  (sequential/FAKE tails), and the Rust test fake key
  `sk-or-fake-test-key-0000`. Cloud prompts contain only
  conversation text; the key is resolved server-side at
  dispatch. Config files and the sidecar hold references/targets
  only (asserted in Rust tests).
- **AC-C2-15 billing wording.** Reused verbatim in the explain
  and review steps; asserted in the E2E spec.
- **AC-C2-16 preservation.** Normal journey, empty states,
  reviewer operator probes (3/3), mini-chat (real engine),
  tamper protection, and the Connect AI flow all pass. The
  Windows fixture-correction blocks are byte-untouched (empty
  diff on all four spec files vs the baseline).
- **AC-C2-17 verification.** See below. No live provider
  request ran; no real credential was used; no paid call was
  made. The full 92-file battery was NOT re-run (narrow slice;
  the focused set + regressions are the evidence).

## Corrections disclosed (found during this work, not silent)

1. The first `pricing.ts` draft misaligned leading zeros when
   shifting decimals; caught by inspection before testing and
   fixed (zeros are stripped only after the whole part is
   sliced). Unit tests pin exact formatting.
2. The first integration run was 9/10: the test fake lowercased
   the whole header line before capturing the Authorization
   value, so the assertion saw `bearer` instead of `Bearer`.
   The fake was fixed (key matched case-insensitively, value
   kept verbatim); the re-run is 10/10. No product code changed.
3. The first tsc run surfaced the catalog field name
   (`providers`, not `entries`) and a missing `CostClass`
   re-export; both fixed in the frontend slice.
4. An AC re-read before delivery found the review card missing
   the locality row and the Zero-Cost Lock row, the paid
   disclosures not naming the lock-off, and cloud failures not
   naming the bound target. All four were fixed in the final
   commit (`65412790`); tsc 0 and UI 404/404 re-verified after.

## Linux verification (code tip 65412790; the delivery tip adds only this handoff and the owner guide, docs-only)

| Check | Result |
|---|---|
| providers lib | 67/67 |
| core lib | 381/381 |
| `operator_checkpoint2` integration | 10/10 |
| `provider_dispatch` integration | 39/39 |
| tsc | 0 errors |
| contracts check | 0 drift |
| UI suite | 404/404 |
| node suite | 92/93 — the 1 failure is the pre-existing MSVC test (`spawnSync powershell ENOENT`, Linux has no PowerShell; file untouched by this slice; identical to the Checkpoint 1 record) |
| E2E `operator-checkpoint2` | 1/1 |
| E2E `connect-ai` | 1/1 |
| E2E `normal-journey`, `normal-empty-states`, `reviewer-operator-checkpoint1` | 5/5 |
| E2E `mini-chat`, `mini-assets-tampered` (real Mini assets) | 2/2, run on `c9615671`; the final tip differs from it only by the four copy-only edits in `65412790`, which touch no string or path those specs exercise |

All E2E used the real built app + real API binary + synthetic
loopback providers. No live provider request, no real credential,
no paid call, no download occurred in any verification run.

## Explicit answers

- **What users can now do.** Set up OpenRouter from Chat in the
  desktop app (guided flow, native-prompt key entry, live model
  list with pricing, review, save, optional test); use Cloud
  chat with the configured model under the approval binding;
  paste a key into the chat box safely (it is refused, never
  sent). In the browser edition, the flow opens and explains
  itself but the credential step directs the user to the desktop
  app; seeded configurations show honest Cloud chat states.
- **What remains unsupported.** Other providers in the
  conversational flow (Connect AI in Settings covers them);
  actions from Chat (Checkpoint 3); OAuth; fine-tuning;
  automatic installation; Ask-composer interception; any
  automatic routing or fallback. The dispatcher still performs
  no transport.
- **Did any real provider request run?** No. Every provider
  interaction in development and verification hit synthetic
  loopback servers. The models-list op and the bound stream were
  proven against fakes only.
- **Did credentials ever reach a model?** No. Keys travel
  native prompt → OS store → server-side resolution → the
  `Authorization` header of a provider request, and never enter
  a prompt, a DTO, a log, or the conversation. The composer
  interception refuses key-shaped drafts before inference, and
  the diff sweep is clean. (On Linux the OS store path itself
  was exercised only through the keyring mock in Rust tests;
  the real CredUI prompt is a Windows item below.)

## Limits (honest, for the reviewer)

- The desktop native-prompt path (real CredUI open/cancel/
  retry, key stored in Windows Credential Manager) was NOT
  exercised on Linux: the Linux keyring target has no backend
  in this build, so the full click-through — credential step →
  live model list → choose → review → save → test — is proven
  at the backend level (Rust tests with the keyring mock) and
  at the UI level only up to the browser refusal. Windows
  review owns the desktop click-through.
- The models-list late-response sequence guard (`modelsSeq`)
  and the setup component's later steps have no executable UI
  test on Linux (no DOM harness in the UI suite); they are
  code-reviewed. The guard mirrors Chat's epoch guard.
- A Windows reviewer testing the full flow against the real
  OpenRouter endpoint needs a real key and makes a live list
  call; that requires the owner's explicit authorization. The
  backend path is already proven with fakes, so a live call is
  a reviewer/owner decision, not a requirement of this slice.
- The full 92-file battery was not re-run (AC-C2-17).

## Windows review checklist

1. Scratch-verify the ZIP (manifest, bundle, fresh clone yields
   the exact tip, clean tree, ancestry incl. `cb70ab8c`).
2. `cargo test -p anansi-providers --lib`, `-p anansi-core
   --lib`, `--test operator_checkpoint2`, `--test
   provider_dispatch`; confirm the 4 pre-existing live-Ollama
   failures if the full suite is run, and no new ones.
3. `pnpm contracts:check` (0 drift), `pnpm typecheck` (0),
   `pnpm test:ui` (404/404), `pnpm test` (the MSVC test should
   pass on Windows; anything else failing is new).
4. E2E set: `operator-checkpoint2`, `connect-ai`,
   `normal-journey`, `normal-empty-states`,
   `reviewer-operator-checkpoint1`, `mini-chat`,
   `mini-assets-tampered` (with Mini assets).
5. Confirm the fixture-correction blocks are untouched (empty
   diff on the four spec files vs `cb70ab8c`).
6. Desktop (packaged or dev app): the setup phrase opens the
   flow; free-only is default; the native CredUI prompt opens
   from the credential step; cancelling the prompt changes
   nothing and retry reuses the reference (no orphaned second
   reference in status); entering a key stores it (status shows
   stored, connection not yet verified).
7. Desktop: the model list loads (with owner authorization for
   any live call, or against a loopback fake through the
   API-level op); free/paid/unknown pricing displays match the
   response; the review card shows locality and lock behavior;
   save persists config + sidecar; restart retains both.
8. Desktop: the optional test message reaches the chosen model
   and reports success or the actionable error; a paid test
   discloses the permit cap and lock-off before the click.
9. Desktop: Cloud chat streams, Stop/Retry work, a stale target
   (rename the model in config, restart) is reported, never
   substituted; My knowledge still answers locally with sources.
10. Desktop: pasting a key-shaped draft into the Chat composer
    is refused with no echo and no inference.
11. Confirm no BUILD_STATUS/ROADMAP/REQUIREMENTS_MATRIX/README
    edits and no reviewer-probe edits in the branch.

## Proposed BUILD_STATUS wording (handoff only; the file is Antigravity-owned and untouched)

> Operator Checkpoint 2 (conversational OpenRouter setup +
> approval-bound Cloud Chat) delivered for Windows review on
> branch `muse/operator-checkpoint2` (code tip `65412790`,
> baseline `cb70ab8c`; exact delivery tip in the delivery
> message): models-list op, approval-bound stream-start,
> persisted Cloud Chat target sidecar, deterministic setup flow,
> Cloud chat mode, composer key interception, catalogue v2.
> Linux evidence only; Windows review outstanding (desktop
> native-prompt click-through unproven on Linux). Checkpoints
> 3–4 not started.

## Stop

Work stops after Checkpoint 2 per the commission. No
Checkpoint 3 work, no promotion, no installer change, no
master merge, no push was performed or is implied.
