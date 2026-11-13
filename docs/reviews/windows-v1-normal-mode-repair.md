# Windows review — Normal mode five-finding repair

Date: 2026-11-13. **PASS for U-W01, U-W02, U-W03, CA-W01 and CA-W02 in focused Windows scope. Overall checkpoint promotion remains HELD.**

## Identity and integrity

Delivered runtime `f5eacdc31f8037c4c66cf9972adb1d9462f033d7`, branch `muse/v1-normal-mode-windows-findings-repair`, reviewer baseline `b25e09b95aa1d05bb066e3e861f2b7bbaf1529b8`, original runtime `d0c2e82e38bd7a9fc8762cc044f3427b3c023306` preserved. Incoming ZIP SHA-256 `b772fef0cc272f5f61e178f309b64c0923bccfea0f88e0836fdbc0302c130b85`. All 27 manifest hashes matched; full-history bundle verified and exact tip fetched. Preserved independent probes and both diagnostic specs have empty diffs against the reviewer baseline.

The repair changes no crates or app backend source. The `crates` tree hash is identical to d0c2e82e (`465b371f548dcfd615156bceb4e979f166eba199`). Browser runs reused the API built from that identical backend tree (binary SHA-256 `68a0e0621edf875876fd7dc3ce93ce8230bc1de5aef86d0d4ab2c44b5349ae95`); the repaired web app was rebuilt. This is not a new native build or installer.

## Closed in focused scope

- U-W01: TypeScript exit 0 and UI 377/377 on Windows, including the previously unloadable Normal-mode test file. Explicit Mcp.tsx import; casing checks unchanged.
- U-W02: unchanged post-repair canonical Normal journey 1/1. It waits for the fake's hold gate before Stop; exact hit counts, no-late-answer, Retry, Save as note, guided Create and restart assertions pass.
- U-W03: canonical Choose-AI 1/1 on the detected-GPU Windows host. The preserved independent diagnostic also passes and records GTX 1050, 2 GiB VRAM. No assumption of a GPU-less host remains in that assertion.
- CA-W01: preserved independent probes 4/4; version/column guard matrix 6/6, including schemas 11/12/13, unsupported 14 and malformed 12/13 refusals.
- CA-W02: the recommendation and explanation probes pass; UI tests cover fit cases and Chat fallback. Known-insufficient choices are not automatically suggested, manual choices remain visible with warnings. No real model capacity/performance claim follows from synthetic fit tests.

## Fresh Windows checks

- Core library: 354/354, default concurrency, exit 0. This is an anansi-core library run, not the full workspace or all integration binaries.
- UI/contracts tests: 377/377. TypeScript and contracts drift exit 0.
- Node suite: 70/70. Docs validation PASS (415 files before this review document). Web build exit 0.
- Canonical browser workflows: normal-journey, normal-empty-states, choose-ai, connect-ai, ask_anansi, pilot-journey: 6/6, one file per lease invocation. Pilot journey includes document import, backup, fresh restore and reopening.
- Preserved independent browser diagnostics: 2/2, not additional distinct product workflows.
- Extra Windows samples: LARP navigation 1/1 (zoom/orbit/pan/keyboard/reset, 1.8 minutes); pairing layout 1/1 at 390 px (document width 390, no overflowing elements; screenshot captured and inspected).
- All inference in this review uses loopback fakes and synthetic data. No real provider calls or credentials were used.

## Outstanding acceptance work, with observed failures retained

1. `app_checkpoint.spec.ts` fails its old workspace-name h1 expectation. The Windows screenshot/snapshot shows **Dashboard in Advanced mode**, with the correct workspace name in the overview. The supplied Linux handoff described Chat; do not copy that explanation into the Windows record. Preserve workspace identity, lifecycle/search, dispatch, streaming, disclosure and restart coverage when adapting the test.
2. `readiness.spec.ts` is 0/3, all at the old `Connection` navigation button. Normal navigation does not list it, and Settings is unavailable before workspace onboarding completes. The third test passes its 390 px width assertion here, then fails on the same missing button. Restore a meaningful connection-details/recovery/Forget-session workflow and its token-retention assertions; do not simply remove the tests or force hidden navigation.
3. The delivered Linux wider battery remains 165 passed / 12 failed / 1 skipped as reported, not a Windows result. Providers/vault and the other LARP cases were not all rerun here. The sampled LARP navigation failure and initial 390 px overflow did not reproduce on Windows. Root-cause each remaining case on its actual platform before assigning a product fix or calling the full battery green.
4. Full integration/vault ladder qualification, native credential store/runtime behavior, installed-workflow adaptation, fresh native/installer qualification and standing product gates remain open. Existing unsigned pilot installer was not replaced.

## Release tooling safety hold

Full Windows release-tooling attempt: 52 passed, 8 failed to reach their intended checks. The isolated rerun, with no browser lease, still reports `RUNNING_EXECUTABLE`: an existing installed anansi-desktop.exe (PID 107396, started 10:40 on this date) is active. The guard correctly refuses another launch. Owner application was not closed or modified. This is a host-precondition hold, not evidence of eight new application defects. The schema-specific matrix above passes independently.

An earlier tooling attempt overlapped the browser lease; that scheduling mistake and its log are retained, not cited as acceptance. Screenshot capture initially used an unsupported CLI switch, so those invocations ran no tests; corrected reviewer config changes only screenshot capture, and the actual runs are recorded separately. No thresholds, timeouts, canonical assertions or application source were changed by this review.

## Reproduction and next step

Run `pnpm typecheck`, `pnpm test:ui`, `node --import tsx --test tests/reviewer-choose-ai-acceptance.test.mjs`, `node --test tests/windows-release/catalog-contract-versions.test.mjs`, `node scripts/contracts.mjs --check`, and `node scripts/cargo.mjs test --locked -p anansi-core --lib`. Rebuild web and use `scripts/with-application-test-lease.mjs` for each browser spec against the matching API. The reviewer capture config inherits canonical settings and adds failure screenshots only.

Next bounded task: stabilize the remaining Normal-mode regressions and connection workflow on this accepted repair lineage. Do not redo the five closed findings, add new features, claim cloud Chat, automatic memory or a new installer. The accompanying Muse prompt specifies evidence and boundaries. Review branch and bundle preserve the exact accepted runtime and all raw outcomes.
