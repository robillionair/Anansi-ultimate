# Operator Checkpoint 2 repair — acceptance criteria

Repair of the Windows review findings C2-W01, C2-W02, C2-W03
(REVIEW.md, 2026-11-16, verdict CHANGES REQUIRED) as ONE
setup ownership/lifecycle slice. Baseline: reviewer tip
`9a87fe6b9921c67287d2bec531d238eba17192b2`
(`codex/review-operator-cp2`; delivered runtime `63ca1cbd` is
its ancestor). The reviewer probe spec
`tests/e2e/reviewer-operator-cp2-lifecycle.spec.ts` is
reproduced UNCHANGED; reviewer docs and BUILD_STATUS are not
edited.

## The one problem

`OpenRouterSetup.tsx` has no lifecycle/ownership model for its
async operations. Cancel, close, and unmount abandon the UI
but leave pending operations free to complete afterward with
no guard: a late credential-set stores a key nobody removes, a
late save deletes-then-targets after Cancel, and a test stream
keeps running after the panel closes. The repair introduces a
single mechanism — an abandonment flag, a test epoch, and
explicit credential ownership — and every async continuation
in the flow honors it. This is a frontend-only slice: no
backend, contract, or catalog change. The backend's guarded
remove (refuses references in use) stays as defense in depth,
not as the repair.

## Definitions

- **Abandonment.** Any path out of the flow: the Cancel
  button, the done-view close buttons (which unmount the
  panel), and unmount itself. Abandonment sets the flag once
  and runs teardown exactly once (idempotent).
- **No new operation after abandonment.** Once abandoned, no
  continuation may START a backend operation it had not
  already started: no credential-set after a late mint, no
  target-set after a late save, no stream-start after a late
  permit. Operations already in flight when abandonment
  happens settle truthfully (see the commit point); their
  continuations issue no further operations and update no
  state.
- **Credential ownership.** A minted reference is a *draft*
  until the save commit point. Draft keys are removed on
  abandonment (once, best-effort). From the commit point the
  credential is *save-owned*: abandonment must not remove it
  while the outcome is unknown. On save success it is
  *adopted* by the saved configuration and this flow must
  never remove it. On save failure it reverts to draft.
- **Save commit point.** The Save click invoking
  `providers-configure-add`. Configure-add is irreversible:
  abandonment after the commit point cannot roll the
  configuration back, and the repair must never claim it
  did. Cancel stays clickable during a save (the user can
  always leave); leaving only abandons the UI, never the
  commit. If the save commits after abandonment, the
  configuration stands, the target is NOT set by this flow
  (a new operation after abandonment), and Chat's existing
  target chooser covers the unset target.
- **Test ownership.** A test run is owned by the panel.
  Every abandonment invalidates the test epoch and cancels
  the owned run. Run teardown is separate from credential
  cleanup: a saved setup still cancels its test on close.

## Criteria

- **AC-CR1 (one mechanism).** A single abandonment flag,
  test epoch, and ownership record govern every async
  continuation in the setup flow (credential mint/set,
  models list, save, target retry, permit, stream start,
  stream poll). No per-finding ad hoc flags. Teardown is
  idempotent: repeated abandonment paths never double-remove
  a credential or double-cancel a run.
- **AC-CR2 (C2-W01 late credential).** Credential-set
  pending at Cancel/unmount, then succeeding: the stored key
  is removed exactly once. The same pending set, then
  failing: nothing is removed (nothing was stored). The
  reference is still minted once and reused across retries;
  a mint completing after abandonment starts no
  credential-set. No reference adopted by a saved
  configuration is ever removed by this flow.
- **AC-CR3 (C2-W02 save commit point).** Configure-add
  pending at Cancel, then succeeding: the credential is NOT
  removed, NO target-set is issued, and the saved
  configuration stands (no rollback claim). The same pending
  save, then failing: the draft key is removed exactly once,
  no target-set is issued, and the previous configuration is
  preserved (the backend guarantee, unchanged). When the
  panel stays open, save success/failure behavior is exactly
  as delivered (done step, target warning + retry, review
  error with "previous configuration is unchanged").
- **AC-CR4 (C2-W03 test teardown).** Closing saved setup
  during an active test cancels the run exactly once and
  invalidates the epoch, via every close path (Back to chat,
  Start Cloud chat, unmount). A permit completing after
  abandonment starts no stream. A stream-start completing
  after abandonment cancels the late-started run. Polling
  stops; no state updates land after unmount. In-panel Stop
  keeps its existing behavior.
- **AC-CR5 (late models/catalog).** A models-list or catalog
  response completing after abandonment changes nothing: no
  state update, no step advance, no new operation.
- **AC-CR6 (preservation).** Security boundaries unchanged:
  native-prompt-only credential entry, no key in browser
  fields/history/logs, composer interception untouched.
  Target binding, free-only enforcement (pricing-derived),
  Zero-Cost Lock behavior, and the approval-bound stream
  path unchanged. The Windows fixture corrections and all
  existing assertions preserved; the reviewer probe spec,
  reviewer docs, BUILD_STATUS, and frozen evaluation data
  byte-untouched. No Checkpoint 3 work, no backend change,
  no new op, no new contract.
- **AC-CR7 (reviewer probes).** The unchanged probe spec
  fails 0/3 before the fix (reproduced on Linux) and passes
  2/3 after it. CORRECTION (found during reproduction, before
  the fix commit): the probe's `providers-stream-poll` mock
  returns `{contractVersion, events, done}` without the
  `disclosure` field the `ProviderPollResponse` contract
  requires (`crates/core/src/provider_dispatch.rs`, verified
  against the generated validator: `must have required
  property 'disclosure'`). The client therefore rejects the
  first poll, the test run fails before the close, and no
  live run exists for teardown to cancel — the test-close
  scenario cannot observe C2-W03 as written, on any
  platform, with any correct implementation. The probe file
  is NOT edited. The repair is proven instead by AC-CR8's
  contract-valid tests and by a throwaway adapted copy of
  the probe (one line: the poll mock gains the same
  disclosure object the probe's stream-start mock already
  carries), which passes 3/3; the throwaway copy is deleted
  and never committed. The delivery handoff proposes that
  exact one-line adaptation for the Windows rerun.
- **AC-CR8 (synchronized added tests).** A new spec
  mirroring the probe harness (gated synthetic responses)
  covers: save-cancel with late failure (removal once, no
  target-set); save-cancel with late success (no removal, no
  target-set); credential-cancel with late failure (no
  removal); pending-permit close (no stream-start); pending-
  start close (late-started run cancelled once); active-run
  close via Start Cloud chat (cancel once); unmount during
  models fetch (no operations, no errors). All use synthetic
  providers and credentials only.
- **AC-CR9 (verification scope).** Focused set on the final
  tip: TypeScript, contracts check, UI suite, the new + probe
  + C2 + connect-ai + journey + empty-states + reviewer-C1
  E2E specs, and the Rust operator/provider suites. Linux
  evidence is labeled Linux; native CredUI click-through and
  the full desktop journey remain Windows review items. The
  full 92-file battery is not re-run for this narrow slice.
- **AC-CR10 (delivery).** Checksummed ZIP with a
  full-history bundle, scratch-verified from the ZIP alone,
  with before/after probe evidence, the exact tip and
  ancestry, and a Windows rerun checklist. No push, merge,
  installer change, promotion, live call, real credential,
  or paid inference. Stop after the repair.

## Out of scope (stated, not silent)

- An unused permit issued before abandonment is not
  revoked: there is no permit-release op, and the review
  asks only that no stream starts after abandonment. The
  permit was authorized by the explicit test click; it
  expires unused, exactly as an in-panel Stop during
  authorization already behaves.
- A target-set already in flight when the panel closes is
  allowed to land: it was authorized by the Save click and
  started before abandonment. Only STARTING a target-set
  after abandonment is forbidden.
- No UI is added to report a save that committed after
  abandonment; the configuration stands and Chat's target
  chooser covers the unset target, as in the existing
  target-warning path.
