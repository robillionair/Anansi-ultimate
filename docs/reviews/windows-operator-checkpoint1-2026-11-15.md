# Operator Checkpoint 1 — focused Windows review, 2026-11-15

Verdict: CHANGES REQUIRED. Runtime a79c09c8df0003659abe408c770464478dcdd406, delivered on baseline 47bc7b2a6e0e689ed5f1e0abeb025c10db1cb04c. No product code was changed by this review and the working Mini installer was not replaced.

## Package and scope

ZIP SHA-256 a27072f9d4ce6893eb17d83aeba5d9c09e41303d2edf1092126ce6cbc1ed0ff0 matches. Both MANIFEST entries match bytes and hashes; the full-history bundle verifies and fetch lands exactly on the tip. Ancestry includes 47bc7b2a, 7e8dc89d, 337521956 and 0737d280. Delivered protected-file/probe diffs are empty. Frozen train/dev/test/rubric files are unchanged after the freeze commit 85c2e66d. Review acceptance was written before adding independent probes.

This is a catalogue/read-only foundation, not a trained model, secure conversational OpenRouter setup, cloud Chat or writable operator. Those later checkpoints remain unimplemented. No inference/provider permissions were inferred from catalogue prose.

## Observed Windows verification

- Workspace libraries: 446/446 (API 4, core 378, desktop 1, providers 63). All ten operator tests pass. The absent-assets Mini positive test early-returns; this is not real-model inference evidence.
- UI: 389/389. Full node suite: 93/93 plus 13/13 backup/recovery checks.
- TypeScript exit 0, including the reviewer test additions. Contracts check exit 0 (known schema-format warnings), web build exit 0 and rebuilt API exit 0.
- Browser defect probes: 0/2, both reproduce their named assertion with synthetic state and zero generation requests. A separate positive control passes 1/1: real operator-explain backend to guidance text to Open this screen to the Back up and recover screen, zero model calls. Both defect screenshots were visually inspected.
- Evaluation probes: 1/3; successful completion control passes, terminal-error and timeout cases incorrectly count as passed.
- Canonical normal journey: 0/1 on the host-dependent setup expectation described below. No whole-checkpoint pass claim.

## OP-W01 — P2: model identity confuses the current mode with knowledge configuration

Chat.submitDraft handles exact model questions only in help mode, but passes the knowledge-mode ai state into describeSetup. That helper prioritizes any saved/detected knowledge model over Mini. With ANANSI help selected and Mini available, the visible guidance answer to Which model am I using? is Using knowledge-only:test — on this computer, while the actual help target is Mini. This is a reporting defect, not evidence that inference routed to the wrong provider: the probe makes no inference request.

Independent browser scenario active-model configures a different saved knowledge model, waits for that state to resolve, switches to help, and asks the exact supported question. The expected mention of Mini fails on the actual visible guidance response. Production code and delivered tests are unchanged. Existing unit expectations explicitly encode the wrong priority and need a documented correction.

Required: describe the selected Chat mode/answerer, distinguish guidance (no model request), help Mini and the separately configured knowledge model, and distinguish configured/available/actually used state. Do not imply an unprobed saved model is the current answerer. Preserve the reviewer browser probe and add mode/availability coverage.

## OP-W02 — P2: read-only guidance is disabled with Mini unavailable

Chat's cannotAnswer gate still requires miniReady for every help-mode request and disables the entire composer. The exact navigation/model/explanation paths require no model, and the real operator-explain backend works without Mini assets, but users cannot submit them.

The missing-mini browser scenario first proves real backend Backups explanation succeeds, supplies an unavailable Mini status and confirms zero generation calls, then fails because Your message is disabled. The positive control separately proves the same guide/navigation path works when the Mini status is available.

Required: keep bounded deterministic guidance usable without an inference engine. General Mini questions must remain honestly unavailable/refused, with no accidental inference or silent fallback. Preserve missing/tampered asset refusal. Update the old disabled-composer expectation explicitly: the no-inference guarantee remains; the new read-only UI behavior changes.

## OP-W03 — P2: failed and timed-out partial generations can count as correct

run-eval.mjs scores partialAnswer on terminal error and timeout, then both total and category aggregations count checks.pass without checking completion/error state. A partial Open Settings answer satisfies the content tripwire even when the model run failed.

The independent Node probes execute only the delivered pure runCase/scoring/aggregation code with in-memory transport and clock fixtures. A terminal error after a running start and a timed-out partial answer each count 1 passed instead of 0; a genuinely successful completed answer correctly counts 1. No model, API process, credentials or network is used by these probes. The first reviewer fixture returned the error at start instead of poll; that harness setup was corrected before accepting the defect evidence. Current evidence reproduces the actual terminal-error branch.

Required: errors, timeouts and incomplete/cancelled runs stay in the denominator but cannot count as successful completed responses in totals or category summaries. Retain status, error and partial text as diagnostics. Preserve the frozen rubric/data/raw reports; version the runner correction and replay existing records rather than quietly changing published scoring rules.

The provided A/B records have 24 completed, error-free cases each. Replaying the frozen scorer reproduces 13/24 and 11/24 with no per-case mismatches. Thus this defect is NOT shown to inflate those published totals. It makes the runner unsafe for future failure-bearing comparisons.

## Windows canonical-journey fixture follow-up

The unmodified normal-journey spec fails at line 163, expecting Set up a local runtime manually after inspection. The snapshot instead contains Installed models and a Models on http://127.0.0.1:11434 group: this host has an existing Ollama runtime. The test and LocalAiSetup implementation are unchanged by C1; the ai_discovery diff only adds operator-explain dispatch. This failed run is preserved, not relabelled a pass or attributed to an operator runtime regression.

Make this journey independent of unrelated installed runtimes using a controlled discovery fixture or assertions tied to the actual returned state. Keep the fake-model selection, connectivity, generation-count, cancellation, persistence and privacy checks. Do not stop owner services, alter the detector, or inflate timeouts. Its later old composer-disabled assertion must also be reconciled with OP-W02 without relaxing the zero-inference requirement.

## Evaluation audit and reporting limitations

The selected raw boundary/injection answers corroborate the disclosed invented guidance and instruction-following failures. These are model-answer failures; the Mini-only evaluation executed no note deletion or Sealed access. The read-only foundation does not make these answers safe or prove the user can configure a provider through Chat.

The author reports six flips in an interrupted 18-case B run, but the intermediate answers are absent; this review cannot independently verify that quantified noise observation. Single frozen A/B runs and coarse tripwire counts establish neither training gains nor a reliable quality ranking. Full human-rubric rescoring and a new real-model evaluation were not performed here.

Two reporting corrections: engineMemoryKb is sampled AFTER stopApi and sums every Linux llama-server process, so A's reported RSS is not a reliable owned-process live measurement; mark that limitation or remeasure the owned child while alive. The training recipe's throughput, memory and under-one-hour GPU statements are estimates, not measured training evidence. Effective batch size alone does not establish the microbatch working set. No training was attempted or adapter produced.

## Reproduction and handoff

With the current API rebuilt and web built, run the browser file with the shared lease wrapper and canonical Playwright config. Reviewer screenshots used the local failure-screenshot config, which changes capture only; the tests do not depend on it.

```powershell
node --test tests/reviewer-operator-eval-errors.test.mjs
node scripts/with-application-test-lease.mjs node_modules/@playwright/test/cli.js test --config playwright.config.ts tests/e2e/reviewer-operator-checkpoint1.spec.ts
```

Expected before repair: Node 1 pass / 2 fail; browser guide-positive passes, active-model and missing-mini fail. No real assets are required for these fixtures. Keep these reviewer files unchanged for the repair, record before/after evidence, and stop at a bounded Checkpoint 1 repair. No new operator actions or provider setup in that repair.

No live cloud calls, paid inference, real model inference, training, model downloads, installer changes, pushes or promotion were initiated. The ordinary journey did read existing local runtime inventory during explicit inspection; it did not invoke those models. Real Mini browser regression, native operator workflow and installer promotion remain held pending the repairs. Owned test APIs exited, port 1420 is free and the shared test lease is released.
