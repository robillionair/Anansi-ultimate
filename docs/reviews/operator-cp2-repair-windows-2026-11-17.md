# Operator Checkpoint 2 repair — Windows focused verification, 2026-11-17

Verdict: PASS in focused lifecycle scope. C2-W01, C2-W02 and C2-W03 are closed by a corrected before/after probe and the final 19/19 focused browser run. Native CredUI and complete desktop setup remain unverified; no installer promotion.

## Identity

Incoming ZIP SHA-256 913c7186b55790af79c52ed13964a1ef8aec61aaacf7a3be1e57e39bf1423c91, 15,879,492 bytes. All 8 MANIFEST hashes and sizes match. Full-history bundle SHA-256 a9f1fc8062060590a344fad85abcf29b7c031e26a665d36da2c1ebbfd33a6883 verifies. Exact incoming tip 13de29df4bf8dc28b36e68fef23726f3ff760d97; reviewer baseline 9a87fe6b9921c67287d2bec531d238eba17192b2 and accepted CP1 cb70ab8c are ancestors. Incoming diff: one UI component, one new test spec, acceptance and handoff docs only. Backend/contracts/Chat/desktop/lockfile and prior Windows fixture corrections unchanged.

## Reviewer correction, explicitly superseding prior C2-W03 probe evidence

Muse correctly identified my reviewer fixture error: providers-stream-poll omitted the required disclosure field. The generated validProviderPollResponse rejects that exact payload with "must have required property 'disclosure'". The earlier C2-W03 assertion failure alone did not prove active-stream teardown; it was obscured by a failed poll decode. That earlier evidence claim is withdrawn. C2-W01 and W02 were not affected.

I corrected only the poll response's missing disclosure, using the same record as stream-start. Validator proof is included. No assertion or timeout changed. With the corrected probe and the original 9a87fe6b component temporarily built, all three probes fail at the named assertions (0 removals after late key success; 1 new target mutation after cancel; 0 stream cancels on active close). The incoming repaired component was restored byte-for-byte and built; corrected probes plus the new seven scenarios then pass 10/10. This establishes C2-W03 with a live synthetic run rather than relying on the invalid old fixture. Temporary old-component runs used the previous CP1 API only for workspace scaffolding with provider operations mocked. Final verification below uses a freshly built API from the incoming source.

## Verified behavior

A single abandonment path invalidates model/test continuations and cancels an owned run independently of draft-key cleanup. Late successful key entry removes its abandoned draft. Save invocation transfers key ownership until its outcome is known: late success preserves the adopted credential and starts no new target-set after abandonment; late failure permits cleanup. Save is a commit point, not a rollback guarantee. An already-started target-set may finish, and an unused authorized permit expires rather than being revoked (no revoke operation exists). These are disclosed limits, not claimed cancellations of already committed work.

## Actual Windows checks

- Final focused browser invocation: 19/19, nine specs, 3.0 minutes, one worker, unchanged time limits. Corrected reviewer lifecycle 3/3, new lifecycle 7/7, CP2 canonical 1/1, Connect AI 1/1, normal journey 1/1, empty states 1/1, CP1 reviewer 3/3, real Mini 1/1, tampered assets 1/1. Includes real local Mini Stop/Retry/save/restart and source-manifest preservation; synthetic provider traffic only.
- Current backend operator_checkpoint2 integration 10/10, 61.97s. Backend source unchanged by repair.
- UI 404/404; TypeScript exit 0 on final repair source; Node 93/93 plus 13 backup/recovery checks.
- Contracts drift check exit 0; web/API builds exit 0. Documentation validation before this review: 458 Markdown files; final review validation logged separately.
- Optimized API SHA-256 d29f49da2da90f4689bfda9fd39bbf9dcb62f749d937dc1529c74cba1beae041, built from incoming source, copied hash-identically to the harness target/debug slot. This is a release-profile test binary despite the debug slot name; no installer binary was replaced. Existing dead-code warning and known Vite chunk-size warning remain.
- Full Rust aggregate and the full canonical browser battery were not repeated for this UI-only repair; this report makes no whole-product acceptance claim.

## Remaining scope

Native CredUI open/cancel/retry and Windows Credential Manager click-through, full native setup-to-test journey, installer promotion and standing product gates remain open. No real credential, live cloud provider, paid inference, training, download, push or owner-data/installed-app change. Checkpoints 3–4 remain unimplemented. This source is a usable baseline for the next agreed checkpoint, while native qualification proceeds separately.
