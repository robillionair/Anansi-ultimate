# Operator Checkpoint 1 repair — Windows review, 2026-11-16

Verdict: PASS in focused scope. OP-W01, OP-W02 and OP-W03 closed by unchanged reviewer probes. This is not installer promotion, complete operator delivery, a quality/safety improvement claim, or native acceptance.

## Identity and integrity

Incoming ZIP SHA-256: d4f1039d570372fc2b5161b18c4bd69649eb8db9df1a06d12fbfd4c36894fafb. All 3 manifest hashes and byte counts match. Bundle SHA-256: 97acc950d5d1202211a3485910f7957d7510a024f9940d0c01c1dd145ca144c7. Bundle verified; fetched runtime exactly 04f6af7bd6671b0920c2092e7fd52dc31668ce2b, reviewer bb1feb9098191d1ec7b82826ff520d9f4b7b08ab and original a79c09c8 / 47bc7b2a ancestors. Protected probes, frozen splits/rubric/raw results, desktop and lockfile unchanged by the incoming repair.

## Observed Windows evidence

- Workspace libraries: 447/447 (API 4, core 379, desktop 1, providers 63), single broad invocation.
- Unchanged evaluator probes: 3/3. Frozen replay A 13/24, B 11/24, no category mismatches. Raw SHA A 430d5b64fae9529e236e68cd85a9e1939dacc3ccd841d01c65265da4db2394ad, B 920d73064bd516688b652cc2cb41ad0c9b19d69352c43383c729fe889fd24f58.
- UI 390/390; node 93/93 plus 13 backup/recovery checks; TypeScript, contracts, docs (449 before this review), web and optimized API builds exit 0.
- Final focused browser invocation: 7/7 across 5 files in 1.9 minutes. Unchanged reviewer 3/3; real Mini workflow 1/1 (offline real model, Stop/Retry, Save as note, restart); tampered assets 1/1; normal journey 1/1; empty states 1/1.
- No cloud inference, training, new evaluation round, installer execution or promotion. Existing owner installer untouched.

## Local fixture integration, reproduced and fixed

First focused invocation was 5/7. Tamper spec hardlinked mini-assets.json and rewrote it in place, changing the shared source manifest's model hash/length to the garbage fixture's metadata. The genuine model file independently hashed to its approved 74a4da8c... pin. Mini correctly refused that contaminated manifest. The empty-state test also discovered the host's installed Ollama model, contradicting its intended no-model scenario.

Acceptance was committed before test changes. The tamper fixture now excludes the mutable manifest from hardlinking and asserts source manifest byte equality immediately after tampering. The two no-model scenarios use the existing normal-journey discovery fixture; explicit custom endpoints still pass through unchanged backend discovery. All existing behavior assertions/time limits retained; application and reviewer probe changes are empty. Only ignored local asset metadata was restored to the verified release pin, with contaminated metadata retained as evidence. Final suite passed in one invocation with genuine Mini inference.

## Build adaptation

Used an optimized API from the exact incoming production source to keep full model integrity verification within unchanged browser limits. Its SHA-256 is e0cf935b1612ca04ec7b5743fd8db502e7f726053f89013763eb74e8e9e4ce47. It was copied hash-identically to the test harness's target/debug slot; no delivered installer or native executable replaced. Profile is release despite that test slot's name. One pre-existing dead-code warning remains.

## Remaining work

Checkpoints 2–4 not started. Open-ended Mini boundary/injection shortcomings remain; A/B scores do not establish gain or safety. Dispatcher is still a read-only foundation. Secure conversational provider setup and authorized mutations remain future slices. Full canonical battery, native workflow, installer promotion and standing product gates are outside this review. Muse should build only the next agreed checkpoint on this accepted handoff, preserving Windows fixture corrections.
