# Operator Checkpoint 2 repair — delivery handoff

Repair of Windows review findings C2-W01, C2-W02, C2-W03
(REVIEW.md, 2026-11-16, CHANGES REQUIRED) as one setup
ownership/lifecycle slice. Branch
`muse/operator-checkpoint2-repair`, code tip `7ebb73b92`
(4 commits over the reviewer tip; this handoff is the final
docs-only commit — exact delivery tip in the delivery
message). Baseline: reviewer tip
`9a87fe6b9921c67287d2bec531d238eba17192b2`
(`codex/review-operator-cp2`; delivered runtime `63ca1cbd`
is its ancestor). No merge, no push, no installer change.
Checkpoints 3–4 are NOT started. This delivery STOPS after
the repair.

## What changed (one file of product code)

`packages/ui/src/OpenRouterSetup.tsx` only (+104/−24): a
single abandonment flag, test epoch, and credential
ownership record govern every async continuation in the
setup flow. Teardown is one idempotent function: it sets
abandonment, invalidates the test epoch and models
sequence, cancels an owned test run, and removes a stored
draft key only when no save owns or adopted it. The Save
click invoking configure-add is the commit point: from
there the credential is save-owned, on success adopted by
the saved configuration (never removed here), on failure
reverted to a draft the late continuation cleans up. No
continuation starts a new backend operation after
abandonment. No backend, contract, catalog, or Chat change.

- C2-W01: a credential-set completing after abandonment
  removes the just-stored key exactly once; a late failure
  removes nothing; a late mint starts no credential-set.
- C2-W02: Cancel during a save cannot delete the credential
  (save-owned while in flight, adopted on success) and the
  late save starts no target-set; a late save failure
  cleans up the unadopted draft once. The committed
  configuration stands — no rollback is claimed.
- C2-W03: every close path invalidates the epoch and
  cancels the owned run (run teardown separated from
  credential cleanup); a late permit starts no stream; a
  late-started run is cancelled by its own continuation.

## The probe-harness finding (read before the rerun)

The unchanged reviewer probe passes 2/3 after the fix
(credential-cancel, save-cancel). Its test-close scenario
cannot pass as written, on any platform, with any correct
implementation: the probe's `providers-stream-poll` mock
returns `{contractVersion, events, done}` without the
`disclosure` field the `ProviderPollResponse` contract
requires (`crates/core/src/provider_dispatch.rs`; verified
against the generated validator: `must have required
property 'disclosure'`). The client rejects the first poll,
the run fails before the close, and no live run exists for
teardown to cancel. The probe file was NOT edited.

Proposed one-line adaptation for the Windows rerun (reviewer
decision, not applied here): in
`tests/e2e/reviewer-operator-cp2-lifecycle.spec.ts`, the
`providers-stream-poll` mock gains the same disclosure
object the probe's stream-start mock already carries:

```js
value = {contractVersion:1, events:[], done:false, disclosure:{attempts:[], costClass:'free', endpointHost:'openrouter.ai', estimatedInputTokens:10, local:false, messageCount:1, model:'review/free', provider:'openrouter', redactionCount:0, routingMode:'chooseModel', routingReason:'review', segmentCount:1}};
```

Evidence the adaptation is sufficient and the repair is
complete: a throwaway copy of the probe with only that line
changed passes 3/3 on Linux (deleted after the run, never
committed). The new repair spec below uses contract-valid
mocks throughout and proves C2-W03 directly.

## Linux verification (code tip 7ebb73b92; the delivery tip adds only this handoff, docs-only)

- Reviewer probes unchanged: 0/3 before (reproduced, same
  named assertions as Windows), 2/3 after — the remaining
  failure is the mock-shape finding above, not a product
  gap. Before/after logs are in the package.
- New spec `tests/e2e/operator-checkpoint2-repair.spec.ts`:
  7/7 — save-cancel late failure (removal once, no
  target-set), save-cancel late success (no removal, no
  target-set), credential-cancel late failure (no removal),
  pending-permit close (no stream-start), pending-start
  close (late run cancelled once, never polled), active-run
  close via Start Cloud chat (cancel once), fetch unmount
  (draft removed, no further ops, no page errors). Fake
  provider hits 0 in every scenario.
- Regressions on the final tip: C2 spec, connect-ai,
  normal-journey, normal-empty-states, reviewer-C1: all
  pass (14/14 with the repair spec). Mini-chat +
  mini-assets-tampered with real assets: 2/2.
- Rust: providers lib 67/67, core lib 381/381,
  operator_checkpoint2 10/10, provider_dispatch 39/39.
- TypeScript 0 errors, contracts check 0 drift, UI suite
  404/404, docs validation 21/21, node suite 92/93 (the 1
  failure is the pre-existing MSVC/PowerShell check,
  untouched by this slice).
- Diff vs the reviewer tip: 3 files (AC doc, the one
  component, the new spec). The probe spec, reviewer docs,
  BUILD_STATUS, fixture-correction specs, and frozen
  evaluation data are byte-untouched. Credential sweep over
  the diff: clean. No live provider request ran; no real
  credential; no paid inference.

## Corrections and decisions disclosed

1. The AC-CR7 criterion as first committed ("probes pass
   3/3 after") was corrected by a follow-up docs commit
   after reproduction proved the poll-mock gap; the
   correction records the evidence and the proposed
   adaptation rather than silently rewriting the criterion.
2. During spec authoring, a redacted rendering of the
   probe's pairing header was briefly copied into the new
   spec as a literal; it was caught by the first run (a
   syntax error, no test executed) and replaced with the
   probe's exact form before any result was recorded.
3. An unused permit issued before abandonment is not
   revoked (no permit-release op exists; the review asks
   only that no stream starts). A target-set already in
   flight at close is allowed to land (authorized, started
   before abandonment). Both are stated in the AC doc.

## What Windows must verify next (rerun checklist)

1. Apply the one-line poll-mock adaptation above (or an
   equivalent contract-valid poll mock) and rerun the
   reviewer probe spec: expect 3/3.
2. Rerun the new repair spec `operator-checkpoint2-repair`:
   expect 7/7.
3. Rerun the canonical browser regressions on the repair
   tip (C2, connect-ai, journey, empty-states, reviewer-C1,
   mini-chat, tamper).
4. Native click-through (still unproven anywhere): the
   desktop CredUI prompt, key in Windows Credential
   Manager, cancel/retry of the prompt, and the full
   setup → save → test journey in the installed app.
   A live OpenRouter call needs explicit owner
   authorization; the backend path is proven with fakes.
5. Confirm the diff touches no reviewer-owned file and the
   fixture corrections remain intact.

## Proposed BUILD_STATUS wording (handoff only — the file is Antigravity-owned and untouched)

> Operator Checkpoint 2 repair delivered for Windows review
> on branch `muse/operator-checkpoint2-repair` (code tip
> `7ebb73b92`, baseline reviewer tip `9a87fe6b`; exact
> delivery tip in the delivery message): single
> abandonment/ownership mechanism fixing C2-W01..W03 in
> `OpenRouterSetup.tsx`; reviewer probes 2/3 unchanged
> (test-close blocked by the probe poll mock omitting the
> required `disclosure` field — one-line adaptation
> proposed in the handoff, adapted probe 3/3 on Linux);
> new synchronized lifecycle spec 7/7; regressions green.
> Windows rerun + native click-through outstanding. No
> Checkpoint 3 work. STOPPED after the repair.
