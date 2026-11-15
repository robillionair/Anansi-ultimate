# Operator Checkpoint 1 — Windows-findings repair: acceptance criteria (criteria first)

Repair scope only: the three Windows findings OP-W01/OP-W02/OP-W03,
the canonical-journey host-dependence follow-up, and the reporting
corrections in PROMPT-for-Muse.txt (review package
`anansi-operator-checkpoint1-windows-review-2026-11-15_3_sz4z.zip`,
reviewer tip `bb1feb90`, runtime `a79c09c8`). No Checkpoint 2 cloud
setup, no writable actions, no training, no OAuth, no larger models.
Reviewer probes stay byte-identical; frozen rubric, splits, and raw
A/B JSONs stay untouched.

## AC-OR1 — OP-W01: model answers are mode-aware (Chat UI)

Deterministic model/setup answers name the answerer for the SELECTED
Chat mode. In ANANSI help mode the answer leads with ANANSI Mini as
the help answerer when Mini is ready/not-started, and never presents
the separately saved/detected knowledge model as the current help
answerer; the knowledge model is described only as configured for
My knowledge answers (saved vs detected distinguished). In My
knowledge mode the answer names the configured knowledge model, or
states plainly that none is set up — Mini is never claimed as the
knowledge answerer. Configured, available, and actually-used states
are distinguished in the wording. The existing unit expectations
that encode the faulty knowledge-first priority are corrected with
an explicit explanation in the test and in the delivery handoff —
not silently, and not with a claim that every assertion stayed
unchanged. The reviewer active-model browser case passes.

## AC-OR2 — OP-W01: dispatcher setup answers are mode-aware (Rust)

`ReadSetupState` in the trusted dispatcher takes the selected Chat
mode from the state snapshot and applies the same distinctions as
AC-OR1: help mode is Mini-led with the knowledge model described
only as configured; knowledge mode names the configured model or
states none is set up. Unit tests cover help+saved-model,
knowledge+saved-model, and knowledge+no-model-with-Mini-ready.

## AC-OR3 — OP-W02: read-only guidance stays usable without Mini

When Mini is unavailable, the help-mode composer stays enabled once
the Mini status is known, so exact navigation, model, and
capability-explanation requests can still be submitted and answered
deterministically through the real `operator-explain` backend. The
reviewer missing-mini browser case passes, with zero generation
requests. The reviewer guide-positive control keeps passing.

## AC-OR4 — OP-W02: general requests refuse honestly, zero inference

General help questions while Mini is unavailable fail or refuse
honestly through the existing backend refusal (manifest verification
before any spawn), with no accidental inference and no silent
fallback to another model or provider. No new fallback path is
added. The engine-restart path is preserved: an engine that stopped
is still restartable by sending a message, because the backend —
not a UI string match — remains the source of truth for whether a
start may proceed.

## AC-OR5 — OP-W02: missing/tampered asset protections retained

Missing and tampered Mini assets still refuse before any spawn.
The canonical disabled-composer assertions that encode the old
whole-composer block are updated to the new intent-aware behavior
(composer enabled; guidance works; general requests refused) with
the zero-inference guarantee preserved and stated explicitly in the
spec comments and the handoff. The tampered-assets spec keeps
passing with its refusal intact.

## AC-OR6 — OP-W03: failed/timeout/incomplete runs never count as passed

The evaluator scores content checks only as diagnostics for runs
that did not complete successfully. A terminal error, a timeout, a
cancelled run, or a completed state carrying an error keeps the
case in the denominator but cannot count as passed in the total or
in any per-category summary, in both the per-case record and the
aggregation. Errors and partial text stay in the record as
diagnostics. The reviewer evaluator file passes all three cases
unchanged.

## AC-OR7 — OP-W03: replay preserves published totals; runner versioned

Replaying the supplied error-free A/B records under the corrected
aggregation still yields 13/24 and 11/24 with no per-case
mismatches; the correction is not presented as a quality
improvement. The runner correction is versioned (report carries a
runner version; the frozen rubric version, splits, and raw A/B
JSONs are byte-identical). Memory sampling is fixed to the owned
engine process while the API is alive (null when unmeasurable, with
the method labelled); the legacy post-teardown summed RSS value in
the preserved variant A record is withdrawn as a reliable
owned-engine measurement in the handoff, with the raw data kept.

## AC-OR8 — Journey fixture is host-independent

The unmodified-journey failure (manual-setup heading absent on a
host with installed Ollama models) is fixed by a controlled
discovery fixture or assertions tied to the actual returned state,
without altering the real detector, stopping owner services,
inflating timeouts, or removing the workflow. Fake-model selection,
connectivity, generation counts, Stop/Retry, persistence, and
privacy checks are preserved. The journey's later disabled-composer
expectation is replaced under OP-W02 (see AC-OR5) and the
replacement is recorded.

## AC-OR9 — Reporting corrections are explicit

The delivery handoff (and a dated correction addendum on the
Checkpoint 1 handoff) labels: (a) the legacy RSS measurement as
unreliable per AC-OR7; (b) the 6/18 interrupted-run flips as resting
on retained per-case verdict lines only — intermediate answers were
never retained — so it is not a quantified validated noise
threshold; (c) training resource/hour claims in the recipe as
estimates, not measurements, with the batch-size statement
corrected (effective batch size does not determine the microbatch
working set) and no training run or GPU guarantee claimed.

## AC-OR10 — Preservation and delivery

Reviewer probe files, reviewer docs, and `docs/BUILD_STATUS.md`
are untouched. No Tauri hook resurrection, no Checkpoint B/C code
beyond this repair, no OAuth/cloud/paid/downloads/training/push/
promotion/installer work, no owner keys or private data. Cargo.lock
unchanged. Focused verification only: revised UI/eval tests, all
unchanged reviewer probes, TypeScript/contracts/docs, relevant Rust
operator/Mini tests, and the canonical regression pair plus the
tampered-assets spec where supported — not the unrelated 92-file
battery. Delivery is one checksummed source-bundle ZIP with exact
base/tip, before/after evidence, explicit assertion changes,
preserved evaluation records, a Windows checklist, and unresolved
limits. Stop for Windows review.
