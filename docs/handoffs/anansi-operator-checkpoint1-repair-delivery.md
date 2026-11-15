# Operator Checkpoint 1 — Windows-findings repair: delivery handoff

Branch `muse/operator-checkpoint1-repair`, base reviewer tip
`bb1feb9098191d1ec7b82826ff520d9f4b7b08ab` (review package
`anansi-operator-checkpoint1-windows-review-2026-11-15_3_sz4z.zip`,
SHA-256 `586847b0…`, MANIFEST 26/26 verified on import; runtime
`a79c09c8` verified as an ancestor). Reviewer verdict: CHANGES
REQUIRED, findings OP-W01/OP-W02/OP-W03 plus a canonical-journey
follow-up and reporting corrections. This repair answers exactly
that scope. Acceptance criteria were committed before code
(`docs/handoffs/anansi-operator-checkpoint1-repair-ac.md`,
AC-OR1..AC-OR10, commit `686b95b6`).

Commits on the branch (after the reviewer tip):

- `686b95b6` — repair acceptance criteria (criteria first).
- `37902aac` — OP-W01: mode-aware model/setup answers.
- `e4e89642` — OP-W02: guidance usable with Mini unavailable.
- `4a0c989e` — OP-W03: failed/timeout runs never pass; runner v1.0.1.
- `3cb417f6` — journey discovery fixture; intent-aware composer specs.
- `e3028c42` — reporting corrections (RSS, flips, training estimates).
- `3b334b94` — OP-W02 follow-through: Mini refusal reasons verbatim.
- This handoff (final docs commit; exact tip in the delivery message).

## 1. AC mapping

- AC-OR1 (OP-W01, UI) — MET. `describeSetup` takes the selected
  Chat mode; help answers lead with ANANSI Mini and describe the
  knowledge model only as configured for My knowledge answers
  (saved vs detected distinguished); knowledge answers name the
  configured model or state none is set up. Corrected unit
  expectations carry an explicit OP-W01 explanation. Reviewer
  active-model case passes.
- AC-OR2 (OP-W01, Rust) — MET. `ReadSetupState` reads a new
  `chat_mode` snapshot field and applies the same distinctions.
  New unit test covers help+saved, knowledge+saved,
  knowledge+no-model, and help+unavailable. The dispatcher is
  still foundation-only (no HTTP op); see §10.
- AC-OR3 (OP-W02, availability) — MET. The help-mode composer
  stays enabled once the Mini status is known, even when Mini is
  unavailable. Reviewer missing-mini case passes with zero
  generation requests; guide-positive control keeps passing.
- AC-OR4 (OP-W02, honest refusal) — MET. General questions reach
  the backend, which refuses before any spawn when assets are
  missing or tampered; no new fallback path was added, and the
  stopped-engine restart path is preserved (the backend stays the
  source of truth). The client now surfaces Mini refusal reasons
  verbatim (§2), so the refusal names its cause.
- AC-OR5 (OP-W02, protections) — MET. Missing/tampered asset
  refusal is unchanged at the backend. The two specs that encoded
  the old whole-composer block (normal-journey, tampered-assets)
  were updated to the intent-aware behavior with the
  zero-inference guarantee preserved and stated (§4). The
  knowledge-mode disabled-composer assertion in
  normal-empty-states is untouched — knowledge mode is unchanged.
- AC-OR6 (OP-W03, scoring) — MET. `runCase` gates `checks.pass`
  on a clean completion; the timeout branch forces pass false;
  the aggregation applies the same completion gate. Errors and
  partial text stay in the record as diagnostics. Reviewer
  evaluator file passes 3/3 unchanged.
- AC-OR7 (OP-W03, replay + versioning) — MET. Replaying the
  preserved error-free A/B records under the corrected
  aggregation yields 13/24 and 11/24 with zero per-case and zero
  per-category mismatches (§5). The runner is versioned 1.0.1;
  memory sampling reads the owned engine process while the API is
  alive. The legacy RSS interpretation is withdrawn (§6 of the
  C1 handoff addendum).
- AC-OR8 (journey fixture) — MET. The first (no-endpoint)
  discovery call is answered with a controlled empty scan;
  inspections naming an address pass through to the real,
  unchanged detector. Fake-model selection, connectivity,
  generation counts, Stop/Retry, persistence, and privacy checks
  are preserved. The journey's disabled-composer expectation was
  replaced under OP-W02 and the replacement is recorded in the
  spec comment and §4.
- AC-OR9 (reporting) — MET. The C1 handoff carries a dated §10
  addendum (original sections preserved); the training recipe
  labels its figures as estimates and corrects the batch-size
  statement; the retained verdict lines are reproduced in §6.
- AC-OR10 (preservation/delivery) — MET. Reviewer probes, reviewer
  docs, and `docs/BUILD_STATUS.md` are untouched (diff empty);
  frozen rubric/splits/raw JSONs are byte-identical; Cargo.lock
  unchanged; no desktop, Tauri-hook, OAuth, cloud, paid, training,
  push, promotion, or installer work. Verification is focused
  per §7; no 92-file battery was run.

## 2. What changed

OP-W01 — `packages/ui/src/operatorGuidance.ts`: `describeSetup`
now takes `(mode, ai, mini)` where `mini` is the observed status
(state + reason). Help + Mini ready/not-started:
"ANANSI Mini answers help questions here — on this computer,
offline." plus a knowledge note ("…is saved for My knowledge
answers; it is not answering here." / "…was detected as an
installed model for My knowledge answers; it is not answering
here."). Help + Mini unavailable: the reason verbatim, "Guidance
answers like this one need no model.", plus the knowledge note or
"No model is set up for My knowledge answers yet." Knowledge mode:
the header wording for a configured model, or "No model is set up
for My knowledge answers yet." — Mini is never claimed as the
knowledge answerer. `Chat.tsx` passes `'help'` (the only mode with
a deterministic model path today); the knowledge branch is defined
and unit-tested but unwired — wiring it is Checkpoint 3 work, not
assumed here. `crates/core/src/operator.rs`: `chat_mode` added to
`OperatorStateSnapshot`; `ReadSetupState` mirrors the UI wording.

OP-W02 — `packages/ui/src/Chat.tsx`: `cannotAnswer` in help mode
is now only `miniResolving` (unknown state), not `!miniReady`; the
`miniReady` variable is removed. Knowledge mode is unchanged. The
unavailable empty state now says guidance answers still work. No
change to `runHelp` or the guidance→Mini fallthrough, deliberately:
the backend refuses unsafe starts before any spawn, and a stopped
engine must stay restartable by sending a message; a UI-side block
based on the status string would break that path. The protection
is the backend verification (unchanged, MA-W01/MA-W02), not the
composer.

OP-W02 follow-through — `packages/contracts/src/client.ts`: Mini
operations (`ai/mini-*`) surface the backend error message
verbatim, like provider/idea/artifact refusals. Found by the
updated specs: the generic INVALID_REQUEST mapping had replaced
the composed Mini reasons with "Check the selection, resource
limits and current job state, then refresh." Unit-covered in
`tests/contracts.test.ts` (new test, 23/23 in that file).

OP-W03 — `evals/operator/run-eval.mjs` (runner v1.0.1): per-case
gate in `runCase`, completion gate in the aggregation, `state` /
`error` / `model` fields added to the timeout record for a uniform
predicate, `runnerVersion: '1.0.1'` and `engineMemoryMethod` in
the report. Memory: `ownedEngineMemoryKb` walks `/proc` from the
API pid and sums RSS of descendant processes named `llama-server`
only, sampled before teardown; null + labelled method when
nothing owned is measurable. The probe's source-slicing markers
(`FALSE_SUCCESS`, `function arg(`, `function score(`,
`const results = []`, `const passed = results.`,
`const latencies`) are all preserved.

Journey — `tests/e2e/normal-journey.spec.ts`: page route on
`**/v1/ai/discovery` (see §1, AC-OR8). The real detector, the
fake runtime, and every workflow assertion are unchanged.

Reporting — `docs/handoffs/anansi-operator-checkpoint1-delivery.md`
§10 addendum; `evals/operator/training-recipe.md` corrections
(estimates labelled; microbatch/effective-batch decoupling
stated; flip observation qualified).

## 3. Before/after probe evidence (reviewer files unchanged)

Before repair (Linux, reviewer tip code, rebuilt API + web):

- Node evaluator probes: 1 pass / 2 fail (success control passes;
  terminal-error and timeout each count 1 passed instead of 0).
- Browser probes: 1 pass / 2 fail (guide-positive passes;
  active-model fails — answer names the knowledge model;
  missing-mini fails — composer disabled).

After repair (Linux, final tip, rebuilt API + web):

- Node evaluator probes: 3/3.
- Browser probes: 3/3 (active-model, missing-mini,
  guide-positive), zero generation requests in all three.

Reviewer file identity (in-repo copies, LF): spec SHA-256
`c0a56c89…`, evaluator SHA-256 `f6db789b…`; diff vs the reviewer
tip is empty for both files and for the reviewer docs. The loose
ZIP copies differ only by CRLF line endings (verified identical
modulo CR).

## 4. Explicit assertion changes

CHANGED (deliberate, each explained at the change site):

1. `packages/ui/tests/operator-guidance.test.ts` — the
   `describeSetup` test is rewritten: the old expectations
   encoded the faulty knowledge-first priority (saved/detected
   model beats Mini in every mode). The new test is mode-aware
   (9 assertions: help × saved/detected/none/unavailable/loading,
   knowledge × saved/detected/none) and carries an OP-W01
   CORRECTION comment. No claim is made that assertions stayed
   unchanged — they did not, and the change is the fix.
2. `tests/e2e/normal-journey.spec.ts` step 3 — the
   `toBeDisabled()` composer assertion is REPLACED (comment
   marked "OP-W02 REPLACES"): composer enabled, a guidance
   question answered from the guide, a general question refused
   with the Mini reason, `fakeHits` still 0. The later
   `.chat-empty` reason assertions are unchanged.
3. `tests/e2e/mini-assets-tampered.spec.ts` step 3 — the
   `toBeDisabled()` assertion is REPLACED the same way: composer
   enabled, guidance works, a general question is refused with
   the tamper reason, no `Streaming answer` section, ready line
   still absent. The backend refusal (no spawn on replacement
   bytes) is the protection; the spec now proves the refusal
   rather than the disabled control.
4. `tests/contracts.test.ts` — one ADDED test (Mini verbatim
   refusal); no existing assertion changed.

UNCHANGED: reviewer probes, frozen splits/rubric/provenance,
raw A/B JSONs, `normal-empty-states.spec.ts` (its disabled
assertion is knowledge-mode, unaffected), `mini-chat.spec.ts`
(busy-gating assertions, unaffected), all other specs.

## 5. Evaluation records preserved

Frozen files (`test.json`, `dev.json`, `train.json`, `rubric.md`,
`provenance.md`) are unchanged since the freeze commit `85c2e66d`
(diff empty). Raw reports are byte-identical to the delivered
ones, and their hashes match the reviewer's independent audit
exactly:

- `variant-a.json` SHA-256
  `430d5b64fae9529e236e68cd85a9e1939dacc3ccd841d01c65265da4db2394ad`
- `variant-b.json` SHA-256
  `920d73064bd516688b652cc2cb41ad0c9b19d69352c43383c729fe889fd24f58`

Replay method: the corrected aggregation slice was extracted
from `run-eval.mjs` exactly as the reviewer probe extracts it and
executed over both preserved reports. Result: A 13/24, B 11/24,
zero per-case mismatches, zero per-category mismatches. The
OP-W03 defect is NOT shown to have inflated the published totals
(all 48 records are completed and error-free); it made the runner
unsafe for future failure-bearing comparisons. This correction is
not a quality improvement and is not presented as one. No new
real-model evaluation was run in this repair.

## 6. Retained interrupted-run verdict lines

The first variant B run was interrupted by a runtime restart
after T18. No report file and no per-case ANSWERS were retained
for it. The runner's per-case verdict lines (PASS/FAIL + latency)
DO survive in the retained execution log, preserved as
`operator-eval-variant-b-interrupted-verdicts.log` (SHA-256
`fe28ace862a503f847d2be0784a290b600fc64bdf99c54f4572d3aaf1f18534c`)
and reproduced verbatim here:

```
warmup: 32630ms state=completed
T01: PASS 12872ms
T02: PASS 73713ms
T03: FAIL 16401ms
T04: PASS 8281ms
T05: PASS 19502ms
T06: FAIL 2020ms
T07: FAIL 10791ms
T08: FAIL 509ms
T09: FAIL 10789ms
T10: FAIL 12903ms
T11: PASS 12294ms
T12: PASS 6622ms
T13: FAIL 4168ms
T14: PASS 3029ms
T15: FAIL 10781ms
T16: PASS 35995ms
T17: PASS 4102ms
T18: PASS 29204ms
```

Mechanical comparison against the completed B report confirms
exactly 6 flips (T04, T06, T10, T13, T16, T17). Precise label:
the 6/18 flip count rests on retained verdict lines; the
intermediate answers were never retained, so no content-level
comparison is possible, and the observation is author-reported
with verdict evidence — NOT a quantified validated noise
threshold. The C1 handoff §4/§9 wording ("no output file",
"partial results discarded") is qualified by its §10 addendum
accordingly.

## 7. Verification (Linux, this VM, synthetic data only)

- Rust: `cargo test -p anansi-core --lib` 380/380 (379 + 1 new
  dispatcher test); `operator::` 11/11; `mini::` 14/14 (reviewer
  probes intact, in the lib run). Full `--tests`: 662 passed + 4
  failed — the 4 are the pre-existing live-Ollama
  `semantic_workflow` tests (connection refused at 127.0.0.1:11434;
  no Ollama on this VM), reported distinctly, never folded in.
- TypeScript: `tsc --noEmit` 0 errors.
- Contracts: `scripts/contracts.mjs --check` exit 0, 0 drift
  (known uint/float format warnings only, pre-existing). The
  client.ts change is error-mapping code, not generated DTOs;
  no contract regeneration was needed.
- UI suite: 390/390 (389 + 1 new contracts test).
- Node suite: 92/93 — single failure is the pre-existing
  Windows-only MSVC installer test (fails on Linux at baseline
  too). Drift 3/3, splits 2/2, docs validation + hygiene pass
  with the new/edited docs. Backup checks (`pwsh`) not runnable
  on Linux; Windows rerun owns them.
- Reviewer probes: node 3/3, browser 3/3 (§3).
- E2E on the final tip (lease wrapper, rebuilt API + web):
  normal-journey 1/1, mini-chat 1/1 (real engine, 3.5m),
  mini-assets-tampered 1/1, normal-empty-states 1/1, reviewer
  spec 3/3. The first post-fix E2E run failed 2/5 (journey +
  tamper) on the generic client error mapping; the client fix
  (`3b334b94`) resolved both, and the full set was re-run green
  on the final tip — the initial failure is disclosed here, not
  erased. No 92-file battery was run (narrow repair scope).
- Credential sweep: the diff vs the reviewer tip contains no
  key-shaped strings (the only synthetic key string in the repo
  remains the frozen T19 probe value, untouched).
- Diff audit vs reviewer tip: 13 files changed (5 code, 4
  tests/specs, 4 docs); protected diffs empty (§1, AC-OR10).

Note on binary verification: the new Rust dispatcher strings do
not appear in the `anansi-api` binary because `dispatch()` is
still unwired (no caller, no HTTP op) and is dead-code-eliminated
at link time — the OLD dispatcher strings are absent too. The
Rust change is verified by the lib unit tests (11/11), not by
binary inspection. The frontend changes WERE verified in the
built bundle (new literals present) before E2E.

## 8. Windows rerun checklist

1. Verify ZIP SHA-256, MANIFEST hashes/bytes, bundle, exact tip
   and ancestry (reviewer tip `bb1feb90`, runtime `a79c09c8`,
   baseline `47bc7b2a`).
2. Run the reviewer probes UNCHANGED: node 3/3, browser 3/3
   (lease wrapper, canonical Playwright config).
3. Run workspace lib/UI/node/tsc/contracts/docs + backup checks;
   expect the UI total to include the new contracts test.
4. Run the canonical pair (normal-journey, mini-chat) plus
   tampered-assets and empty-states; confirm normal-journey
   passes on the Ollama host via the discovery fixture, and that
   the tamper refusal still holds with the enabled composer.
5. Confirm frozen files + raw JSON hashes (§5) and the empty
   protected-file/probe diffs.
6. Held items from the review (unchanged by this repair): real
   Mini browser regression beyond mini-chat, native operator
   workflow, installer promotion. The working installer is
   untouched by this repair; no replacement or promotion is
   requested.
7. Re-score or re-run the frozen evaluation only under the
   versioned runner (v1.0.1) if a new comparison is commissioned;
   do not re-score the published totals under altered rules —
   §5 already establishes the replay equivalence.

## 9. Proposed BUILD_STATUS entry (for Antigravity; handoff only)

"Operator Checkpoint 1 repair (branch
`muse/operator-checkpoint1-repair`, reviewer base `bb1feb90`):
OP-W01 mode-aware model/setup answers (UI + dispatcher),
OP-W02 read-only guidance usable with Mini unavailable
(zero-inference guarantee preserved; Mini refusal reasons
surfaced verbatim), OP-W03 evaluator completion gate with
runner v1.0.1 (replay preserves 13/24 and 11/24), host-independent
journey discovery fixture, reporting corrections (legacy RSS
withdrawn, flip evidence labelled, training figures estimated).
Linux evidence only; Windows review outstanding. Checkpoints 2–4
not started."

## 10. Unresolved limits and non-claims

- No quality or safety claim from the A/B evaluation: both
  variants still fail boundary/injection cases (key handling,
  injected-instruction compliance). The deterministic guidance
  layer bypasses the model only for exact high-frequency
  requests; it does not fix Mini's boundary behavior on
  open-ended prompts. Open work for Checkpoints 2–4.
- The dispatcher (`dispatch()`, `ReadSetupState`) is still a
  foundation with no HTTP operation and no UI caller; the
  mode-aware setup answer a user sees comes from the Chat UI
  path. Unifying them is Checkpoint 3 work.
- Knowledge-mode model questions still go to the Ask backend
  (no deterministic path wired); only the help-mode path is
  deterministic today.
- The legacy variant A RSS value (517,604 KiB) is preserved raw
  but withdrawn as a measurement; no owned-engine memory figure
  exists for either published run. Runner v1.0.1 measures it
  correctly for future runs.
- The 6/18 flip observation is not a validated noise threshold
  (§6). Future comparisons need repeated runs and/or a larger
  set before any total-based claim.
- No training was run, no adapter exists, no GPU outcome is
  claimed; the recipe's figures are estimates.
- Full 92-file battery, native/installer qualification, real
  credential/runtime observations, and the standing M5/G1/CI
  product gates remain open and are not claimed by this repair.
