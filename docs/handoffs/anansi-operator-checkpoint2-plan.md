# ANANSI conversational operator — Checkpoint 2: implementation plan (committed before coding)

Companion to `anansi-operator-checkpoint2-ac.md`. Baseline:
Windows-verified tip `cb70ab8c`. Checkpoint 2 ONLY.

## 1. What lands, in order

1. **Models-list backend.** Pure adapter pieces in the providers
   crate: build the `GET {base}/models` request (OpenAI-compatible
   family, bearer auth when material exists) and parse the
   response into model entries with pricing (exact-decimal
   prompt/completion, unknown when missing/unparseable). A new
   owner-only op `providers-models-list` resolves the credential
   from the store by reference, executes through the existing
   `Transport`, and returns the entries with no inference. Error
   taxonomy reuses `map_error_status` (401/403 auth, 429 with
   Retry-After, 5xx, malformed). The op takes provider + endpoint
   + credential reference explicitly: it runs BEFORE any config
   is saved, so it must not require a saved config. Endpoint
   policy validation mirrors configure.
2. **Approval-bound stream-start.** Replace the blanket
   `expectedTarget` refusal in `providers-stream-start` with the
   locked Phase-1 `enforce_expected_target` call, mirroring unary
   dispatch exactly (same function, same locked section, before
   permit + runtime acquisition). The stream stays bound to the
   Phase-1 resolution for its lifetime: no mid-stream
   re-resolution exists in the run registry, and a mid-stream
   failure ends the stream with the bound target named. The TS
   client gains the `expectedTarget` option on stream-start (and
   dispatch, which already enforces it server-side).
3. **Persisted cloud target.** Schema 14 migration
   (`0014_cloud_chat.sql`): `cloud_chat_provider` /
   `cloud_chat_model` on `workspace_settings`, nullable, set or
   cleared as one unit via the settings op (tri-state discipline,
   mirroring `LocalAiChoice`). `WorkspaceSettings` gains the two
   `#[serde(default)]` fields; contracts regenerate.
4. **Cloud Chat mode.** `ChatMode` gains `'cloud'` with its own
   context slice. `runCloud` starts an approval-bound stream
   (ChooseModel + `chosen` + `expectedTarget` from the validated
   target, lock on for free / fresh permit + lock off for paid
   tests only, `explicit_cloud_authorization` as the existing
   cloud callers set it), polls events, and cancels through the
   run registry. Disclosure line + honest header. Save-as-note
   for cloud answers carries provider/model provenance, never
   workspace-evidence wording.
5. **Conversational setup flow.** A deterministic UI state
   machine (`OpenRouterSetup` component) rendered inside Chat,
   driven by fixed transitions and the allowlisted ops
   (reference, credential-set, models-list, configure-add,
   status, settings save). Free/paid branches, review card,
   cancel/discard handling via the existing guarded-remove path,
   generation guards against late responses, and the test step
   on the same stream path as cloud Chat. Entry: deterministic
   guidance matcher phrases + a visible button.
6. **Composer key interception.** A documented prefix-set check
   in `submitDraft` (Normal Chat composer, all modes) that
   refuses key-shaped drafts before guidance/inference, shows a
   deterministic guidance-style refusal with no echo, and offers
   to open setup. UI-tested for true/false positives.
7. **Catalogue + dispatcher honesty updates.** The capability
   catalogue entries for AI setup / Chat describe the new flow
   accurately (drift-checked labels + operations). The dispatcher
   outcomes for `configure-provider` / `send-cloud-chat` name
   the implemented UI path. The architecture doc gains a
   Checkpoint 2 section; the owner guide is updated.
8. **Docs + delivery.** Delivery handoff (AC mapping, evidence,
   Windows checklist, proposed BUILD_STATUS wording), bundle ZIP
   with SHA-256 sidecar, scratch-verified. Stop for review.

## 2. What does NOT land

See the AC doc §3. In particular: no parallel dispatcher, no new
routing mode, no provider fallback, no browser key field, no
model-text-driven setup, no training, no installer work.

## 3. Verification plan

- Rust: new unit tests (pricing parse incl. the `:free`-name
  trap, unknown pricing, error mapping), new integration tests
  in `crates/core/tests/` with a fake OpenRouter server (models
  list incl. 401/429/empty/malformed; save + restart retention;
  stream-start binding incl. stale/changed/non-ChooseModel
  refusals before traffic; exact-target test with zero requests
  to replacements; cancel; failed-save preservation), lib +
  full core suites.
- TypeScript: tsc, contracts drift, UI suite (state machine,
  interception, cloud-mode rendering, staleness guards), node
  suite (drift checks incl. new catalogue content).
- E2E (lease wrapper, synthetic loopback OpenRouter fake):
  browser setup flow to the credential refusal + desktop
  direction; seeded-config cloud Chat (stream, Stop/Retry,
  restart retention); regressions: normal-journey, mini-chat,
  tampered-assets, empty-states, reviewer spec. The desktop
  native-prompt path is proven in Rust tests (debug hooks +
  keyring mock) and left to Windows review with the real
  desktop app — the browser session is non-owner by design.
- Credential sweep over the diff; `Cargo.lock` untouched (no
  new deps); no live provider request; no real credential.

## 4. Evidence handling

All evidence is synthetic (fake loopback providers, mock
keyring, debug credential hooks with synthetic values). Raw
logs stay under `~/workspace/deliveries/` (out of Git); the
delivery ZIP carries the handoff + manifest. No credentials, no
private data, no live calls anywhere in this checkpoint.
