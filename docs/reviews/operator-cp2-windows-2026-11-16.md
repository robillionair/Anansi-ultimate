# Operator Checkpoint 2 — Windows review, 2026-11-16

Verdict: CHANGES REQUIRED. No installer promotion or native credential acceptance.

## Verified identity

Incoming ZIP SHA-256 cd107bfff058f492c95ca68edd687b4a709dccedeaab301c0dd5753b29c420f0 (15,855,587 bytes). Manifest 5/5 hashes and sizes match. Full-history bundle SHA-256 69730763c63d29c3c407aca35ef6ae43130fd661dc469f3111ee1f5c85e00006 verifies. Exact source 63ca1cbd9d3d8948a52906cbe08624e8ae14cdef; accepted cb70ab8ca2f0ae18db7588365a37e0eb25d481f1 is ancestor. Prior Windows fixture files are byte-unchanged. Reviewer edits add probes/docs only.

## Findings

### C2-W01 — P1: cancelling during credential entry leaks the late-stored draft

OpenRouterSetup.tsx handleEnterKey (105–129) has no operation-generation/unmount guard. Cancel/unmount cleanup (90–103, 151–158) removes only a draft already marked stored. If the native operation is pending, Cancel closes the panel; a later successful credential-set response only calls setCredentialStored on an unmounted component and never removes the new OS record.

Synchronized browser probe gates a synthetic credential-set response, cancels setup while pending, releases success, and expects guarded credential removal. Observed removals: 0, expected 1. This tests the frontend completion lifecycle, not real CredUI/Windows Credential Manager. Implement lifecycle-aware ownership and late-success cleanup; preserve the same reference across retries and avoid deleting any reference adopted by a saved configuration.

### C2-W02 — P1: Cancel during Save deletes the credential and continues changing the target

handleSave (160–221) awaits configure-add without a cancellation guard, while Cancel remains available and sees saved=false until the response. Cancel removes the draft key even when configuration has committed but its response is pending. On late success, handleSave calls providersCloudTargetSet after the panel has closed. This can leave a saved configuration referencing a deleted credential and change the target after cancellation.

Probe gates configure-add, cancels, releases its successful response, crosses the browser rendering boundary, and observes target-set count 1 (expected 0). Define truthful commit/cancel semantics for an in-flight irreversible save: either make the operation atomic/cancellable with proper ownership, or establish an explicit commit point that prevents abandoning it and preserves its credential. Do not pretend an already committed configuration was rolled back. Cover both late success and failure, preserving the old working configuration where promised.

### C2-W03 — P1: closing saved setup leaves its test stream running

Unmount cleanup returns immediately when draft.saved is true (line 96), before cancelling testRun. It also never invalidates testEpoch. The done view permits Back to chat / Start Cloud chat during a test. Leaving can therefore continue a test stream (including an authorized paid test), polling after the component is gone; a pending stream-start or permit can also complete after close.

Probe saves a synthetic configuration, starts the optional synthetic stream, waits until polling begins, closes setup, and observes stream-cancel count 0 (expected 1). Separate run teardown from draft credential cleanup. Invalidate the test epoch on every abandonment, cancel owned runs, and cancel a late-started run if the panel has already closed. Add synchronized pending-authorization/start cases as well as an active-run case.

## Evidence and limits

- Actual delivered backend, Windows integration operator_checkpoint2: 10/10, 38.50s after build.
- UI 404/404; TypeScript exit 0; Vite web build exit 0.
- Independent frontend lifecycle probes 0/3 twice after correcting the reviewer harness to use a missing-assets root. All failures are the named assertions, not startup/selector errors.
- First reviewer harness attempt accidentally inherited real Mini discovery and timed out before setup; retained separately, not defect evidence.
- Probes exercise the exact delivered built frontend with mocked credential/configuration/stream responses. A local isolated API provides workspace scaffolding; that scaffolding executable is the previously reviewed CP1 optimized API. The new backend is separately compiled and exercised by the Rust integration suite. No claim that these probes prove native CredUI or the complete current API browser journey.
- Original source and reviewer CP1 probes/frozen evaluation data unchanged. No real credential, cloud call, paid inference, download, installed-app change or native prompt interaction.
- Broad libraries, provider-dispatch, contracts, node/docs battery, canonical browser regressions, and native click-through not completed as acceptance for this tip: stop at reproduced blocking lifecycle findings. Documentation consistency is checked after this report.

## Repair assignment

Repair C2-W01..03 together as one setup ownership/lifecycle slice on this reviewer tip. Commit acceptance criteria first; reproduce the included probes unchanged; add deterministic pending-prompt, in-flight-save, pending-permit/start and active-stream-close tests. Preserve security boundaries, free-only enforcement, target bindings, prior fixture corrections and all existing assertions. Add actual native acceptance only on Windows, not from Linux. Deliver a self-contained full-history bundle ZIP with checksums, exact ancestry, before/after evidence and Windows checklist. No Checkpoint 3, live calls, pushes, installer replacement or promotion.
