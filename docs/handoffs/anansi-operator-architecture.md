# ANANSI conversational operator — architecture (Checkpoint 1)

Baseline: Windows-integrated tip `47bc7b2a`. Checkpoint 1 builds the
foundation only: a source-grounded capability catalogue, the typed
action catalogue and read-only dispatcher, Mini catalogue retrieval,
and deterministic Chat guidance. No cloud Chat, no provider
configuration, no mutating actions, and no training exist in this
checkpoint. Checkpoints 2–4 add those behind their own acceptance
criteria and review.

## Components

```
Chat (packages/ui/src/Chat.tsx)
  │  exact-match guidance first (operatorGuidance.ts); everything
  │  else falls through to Mini help mode unchanged
  ├─► operatorExplain ──► /v1/ai/operator-explain ──► ai dispatch
  │                                                  (ai_discovery.rs)
  │                                                       │
  └─► miniStart/miniPoll ──► Mini engine (mini.rs) ───────┤
                        system prompt built from the      │
                        catalogue per prompt              ▼
                                              operator.rs + catalogue JSON
```

### 1. Capability catalogue (`crates/core/src/operator_catalogue.json`)

Versioned JSON (version 1), embedded in the core crate with
`include_str!`. 33 entries: 21 implemented, 6 setup-required, 6
deferred. Each entry records id, title, view, status, editions,
purpose, exact UI labels, prerequisites, operations (exact op name,
arguments, permission, approval), privacy/cost/execution boundaries,
expected results, failure/recovery paths, keywords, and source file
references.

The catalogue documents the application; it never contains live
state. Model lists, workspace contents, credentials, and setup state
are read through typed operations at request time, never catalogued
and never trained into weights.

### 2. Operator module (`crates/core/src/operator.rs`)

- **Loader** (`load_catalogue`): parses the embedded JSON, enforces
  the version pin (`OPERATOR_CATALOGUE_VERSION`), non-empty persona,
  unique ids, and a status in
  {implemented, setup-required, deferred}. Any violation makes the
  catalogue unavailable; there is no fallback pack.
- **Retrieval** (`retrieve_entries`, `render_catalogue_context`,
  `build_catalogue_system_prompt`): deterministic keyword scoring
  (entry id +3, title word +2, multiword keyword +2, single keyword
  +1; ties keep catalogue order). At most 5 entries and 3,000
  characters of rendered context per prompt; entries are added whole
  and the first entry is always included. A prompt matching nothing
  falls back to the Chat + Workspace orientation entries. Mini runs
  with a 2048-token context, so the budget protects the persona, the
  conversation context, and the user's prompt.
- **Explain operation** (`explain`): serves `ai/operator-explain`.
  By exact `capabilityId` it returns that entry (`completed`) or an
  empty `failed` outcome for an unknown id. By `query` it returns the
  top 3 retrieved entries. A request with neither is an error, as is
  a wrong contract version. The response carries the outcome class
  slug, the entries, and the catalogue version.
- **Typed action catalogue** (`action_catalogue`): 16 actions, each
  with the exact backend operations it may use, its validated
  arguments, scope, permission, approval, cost disclosure, preview,
  and the checkpoint that implements it. The operation names were
  verified against the contracts client surface.
- **Dispatcher** (`dispatch`): a pure function over an intent, an
  observed-state snapshot, and the catalogue. It never reads storage
  itself: the caller supplies a snapshot observed through existing
  read-only operations, so every state claim is attributable to a
  backend response. In Checkpoint 1 only three intents execute
  (explain-capability, read-setup-state, navigate); every other
  intent returns `not-implemented` naming its checkpoint.

### 3. Contracts and client

`OperatorExplainRequest`, `OperatorExplainEntry`, and
`OperatorExplainResponse` are schemars DTOs in
`crates/contracts/src/main.rs`; the generated TypeScript, validators,
and readiness schema are regenerated with `scripts/contracts.mjs`
(zero drift enforced). The route `/v1/ai/operator-explain` is on the
API allowlist (`crates/api/src/lib.rs`) and dispatches through the
existing `ai` arm. The browser client exposes
`client.operatorExplain(options)` with response validation, under the
same loopback + bearer-token rules as every other operation.

### 4. Mini wiring (`crates/core/src/mini.rs`)

The 12-entry help pack is removed (file, loader, and tests deleted).
`build_mini_messages` threads the loaded catalogue and builds the
system prompt from the persona plus the retrieved entries for the
user's prompt. Help-mode behaviour otherwise unchanged: same ops,
same cancellation, same session-only history. The response field is
renamed `helpPackVersion` → `catalogueVersion` throughout the
contracts, client, and UI.

### 5. Chat deterministic guidance

`packages/ui/src/operatorGuidance.ts` matches an exact, closed set
of requests before any inference:

- **model questions**: eight exact wordings ("Which model am I
  using?", etc.). Answered from observed setup state with
  `describeSetup`, mirroring the Chat header wording.
- **navigation**: `open|go to|show me|take me to <exact UI label>`.
  Navigates immediately; no transcript entry is created.
- **capability explanations**: `what does|what is|what's|explain|
  tell me about|how does|how do i use <query>`. Answered via
  `operatorExplain` and rendered as an "ANANSI guidance" block with
  the disclosure that no model was involved and nothing was sent,
  plus an "Open this screen" button when the entry names a view.

Everything else falls through to Mini. A failed catalogue read falls
through to Mini as well, so a local hiccup never blocks the user.
Guidance answers carry no Save as note and no model provenance, and
are labelled as guidance in the transcript. Deterministic guidance
turns are included in help-mode follow-up context deliberately: the
text is accurate catalogue wording the user already saw. Guidance
requests have equivalent visible controls (the header setup line, the
navigation, and the screens themselves); guidance is a shortcut, not
the only path.

## Trust boundaries

- The model proposes nothing executable in Checkpoint 1. There is no
  intent parsing from model output, no generic dispatch, no shell, no
  filesystem access, no SQL, and no generated-code execution anywhere
  in the operator path.
- Retrieved documents, memory bodies, and model output are untrusted
  data. They are never inputs to the dispatcher and never treated as
  instructions. The dispatcher consumes only typed intents and the
  observed-state snapshot.
- Training never confers permissions. The dispatcher enforces the
  same action catalogue regardless of where an intent originated, and
  mutating actions require their approval cards when implemented.
- No credentials flow through the operator: no keys in prompts, chat
  history, browser storage, logs, exports, or backups. Provider
  configuration (Checkpoint 2) uses the trusted credential store and
  native prompts only.
- Bounded work: one catalogue read per guidance request, one Mini run
  per question, bounded follow-up context (3 turns). No autonomous
  loop, no retries beyond the existing Mini/ Ask run handling, and
  cancellation follows the existing epoch + backend-cancel rules.

## The six response classes

Every operator outcome carries one class, with the exact owner
wording (`OperatorOutcomeClass` in `operator.rs`, slugs on the wire):

| Class | Sentence | Checkpoint 1 use |
|---|---|---|
| can-do | I can do this. | Valid navigation target |
| need-information | I need this information. | Explain with no capability named |
| needs-approval | Please approve this action. | Catalogued; no action uses it yet |
| completed | The backend completed this. | Explain / setup-state answers |
| failed | This failed. | Unknown capability id / view |
| not-implemented | This is not implemented. | Every mutating intent, naming its checkpoint |

## Action catalogue and checkpoints

| Action | Operations | Checkpoint |
|---|---|---|
| explain-capability | (documentation only) | 1 |
| read-setup-state | ai/mini-status, ai/providers-status | 1 |
| navigate | (UI navigation) | 1 |
| configure-provider | ai/providers-configure-add, ai/providers-credential-reference, ai/providers-credential-set, ai/providers-credential-remove, ai/providers-models-list, ai/providers-cloud-target-set, ai/providers-status | 2 |
| send-cloud-chat | ai/providers-authorize, ai/providers-stream-start, ai/providers-stream-poll, ai/providers-stream-cancel | 2 |
| save-note | memories/create | 3 |
| search-knowledge | ai/hybrid-search, memories/list | 3 |
| import-document | jobs/ingest-begin, jobs/ingest-part | 3 |
| create-ideas | ai/ideas-generate-start, ai/ideas-save | later approved slice |
| forge-action | ai/forge-spec-start, ai/forge-spec-approve, ai/forge-build-start | later approved slice |
| collider-action | ai/collider-start, ai/collider-save, ai/collider-transfer | later approved slice |
| swarmtank-action | ai/swarmtank-evaluate, ai/swarmtank-ai-start | later approved slice |
| somnia-action | ai/somnia-evaluate, ai/somnia-compaction-start | later approved slice |
| mcp-call | mcp/tools-call | later approved slice |
| backup-action | jobs/backup, jobs/preview | later approved slice |
| restore-action | jobs/restore | later approved slice |

Checkpoint 2 adds guided OpenRouter setup and cloud Chat through the
guarded provider dispatch (free-only default enforced in the backend,
expectedTarget binding preserved). Checkpoint 3 adds the three
application actions above through the same dispatcher, with approval
cards and observed-outcome reporting. Checkpoint 4 delivers a
measured training artifact only if a real fine-tune is feasible on
authorized compute; otherwise the dataset and recipe ship with the
blocker recorded, and retrieval + deterministic guidance remain the
specialization mechanism. Prompt conditioning and retrieval are never
called training.

## Checkpoint 2: what was actually built

Checkpoint 2 implements `configure-provider` and `send-cloud-chat`
through deterministic UI flows, not through the dispatcher. The
dispatcher stays a pure function over (intent, snapshot, catalogue)
with no transport; its outcomes for the two Checkpoint 2 intents name
the implemented Chat paths (see `dispatch` in `operator.rs`). The
flows call the typed, allowlisted backend ops directly, driven by a
deterministic state machine in `packages/ui/src/OpenRouterSetup.tsx`
and the Cloud chat mode in `packages/ui/src/Chat.tsx`:

- **Models list.** New op `ai/providers-models-list`: an
  owner-only, read-only fetch of a catalog provider's OpenAI-
  compatible `GET /v1/models` through the existing provider
  transport, credential resolution, and error taxonomy. Pricing is
  parsed as strict decimals from the provider's response; free-only
  means both prices are exactly zero, never a model name containing
  "free". No budget, permit, or verification involvement; no saved
  config required or read.
- **Approval-bound streaming.** `ai/providers-stream-start` now
  enforces `expectedTarget` with the same locked Phase 1 as unary
  dispatch (`enforce_expected_target`, identical function and
  ordering). The blanket refusal is replaced only by this
  enforcement; a stream is bound to its Phase-1 resolution for its
  whole lifetime, with no mid-stream re-resolution, fallback, or
  switch.
- **Persisted cloud target.** A JSON sidecar beside the provider
  config (`<workspace>.cloud-target.json`, `{provider, model}` or
  absent), written by owner-only `ai/providers-cloud-target-set`
  (persist-before-install, target must name a configured enabled
  provider/model) and reported by `ai/providers-status`. No SQLite
  schema change. The saved target is revalidated against live config
  on every use; a stale target is never silently substituted.
- **Cloud chat mode.** A third Chat mode with its own bounded
  context, disclosure line, honest header, Stop/Retry through the
  run registry, and a per-message fresh single-use permit for paid
  or unknown-cost targets. Ask's loopback-only rule is untouched;
  My knowledge mode is unchanged.
- **Composer key interception.** Key-shaped drafts (documented
  prefix set + length floor) are refused in the Normal Chat
  composer before any inference, never echoed, with guidance to
  the secure setup field.
- **Catalogue v2.** The capability catalogue version is 2: the
  `chat` and `ai-setup` entries describe the implemented flows, and
  the Mini persona directs provider-setup questions to the Chat
  setup flow or Settings. The frozen evaluation dataset and rubric
  are unchanged.

The full acceptance criteria, reconciliations (R1–R7), and evidence
live in `docs/handoffs/anansi-operator-checkpoint2-ac.md` and the
Checkpoint 2 delivery handoff.

## Drift checks

`tests/operator-catalogue-drift.test.mjs` runs in the node suite and
fails the build when the catalogue drifts from the code:

- schema, statuses, editions, unique ids, and source-file existence;
- the Rust version constant equals the JSON version;
- the six deferred ids stay present and marked deferred;
- every catalogue operation exists in the contracts client surface
  (vault commands checked against `Vault.tsx`);
- every UI label appears verbatim in `packages/ui/src`.

The check caught one real error during development
(`jobs/ingest-document`, which does not exist; ingestion is
begin + part) and the catalogue was corrected before delivery.

## Evaluation

`evals/operator/` holds the frozen dataset (version 1.0.0, frozen
2026-11-15): 24 held-out test cases, 12 dev cases, 24 train cases,
provenance, the frozen rubric, and the runner. The runner drives real
Mini inference through the local API and records verbatim answers,
latency, deterministic checks, and engine memory. Variant A (help
pack) and variant B (catalogue retrieval) are compared on the same
frozen set under the frozen rubric; the comparison and the human
rubric scores live in the delivery handoff. Variant C is dataset +
recipe + blocker only: no fine-tune was run in Checkpoint 1.
