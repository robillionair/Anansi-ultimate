# Windows review — Normal-mode regression stabilization

Date: 2026-11-13. **PASS in focused Windows browser scope. This is not whole-checkpoint, native, installer or production acceptance.**

## Identity and delivery audit

Runtime `9c9d9824dc387fc96754fd555172d66780f5de69`, branch `muse/v1-normal-mode-regression-stabilization`, baseline `089b84e8330309556195c2110a0c7fffe1810d2e`. Incoming ZIP SHA-256 `eecc1d52c5d79033a02f0143c3a8e336f0ffdbc71fe4167683947863df9b4d65`. All 41 manifest hashes and byte lengths matched; complete-history bundle verified and exact tip fetched. Accepted f5eacdc and d0c2e82e ancestry remains intact.

`cadb630` to the delivered tip changes only the delivery handoff document. Independent audit of the four supplied final-tip chunk logs finds 178 result lines across all 87 canonical spec files, none missing. Totals reconcile to 172 passed, 5 failed, 1 skipped. The current source inventory independently lists 178 tests in those 87 files. This corroborates the final accounting; it does not independently establish the VM replacement narrative. Supplied EPERM/partial-run evidence and Linux failures are not converted into Windows results.

## Fresh Windows results

- TypeScript: exit 0, including the reviewer's added narrow-layout assertion.
- UI suite: 379/379. Node suite: 70/70.
- Independent preserved findings probes: 4/4; versioned catalog guard matrix: 6/6.
- Contracts drift: exit 0. Docs: PASS (418 files before this review document). Web build: exit 0.
- Canonical targeted browser run: **26/26, 16 files, one invocation, 12.6 minutes**, no retries. Config inherits canonical bounds/workers/server and changes only failure screenshot capture.
- Additional independent layout/lexical run: **3/3**. Pairing screen at 390 px measures width 390 with no offenders; at 320 px, width 320 with no offenders and Connection details visible. Both screenshots inspected as rendered pixels. Lexical title-search workflow includes literal content, exact revision, updates and restart.

The 26-case run includes readiness (3), app_checkpoint, providers, vault, dashboard (6), artifacts, normal-journey, normal-empty-states, choose-ai, connect-ai, ask_anansi, pilot-journey, and the four LARP spec files. All seven cases across those four LARP files pass, including no-WebGL fallbacks. These are functional assertions, not a new FPS or real-model quality benchmark.

## Workflow findings closed in this Windows scope

Connection details is reachable before workspace onboarding; Back to workspace setup works; live readiness refresh, wrong-token/offline recovery, explicit Forget session and token non-persistence pass. The prior three readiness failures are closed here.

The checkpoint and artifact tests now assert the actual Dashboard landing and workspace identity rather than relying on a transient workspace-name h1. The full downstream lifecycle/search, registry versions, dispatch/stream/cancel/disclosure and restart assertions pass. Provider/vault management routes work. Dashboard exits the modal HUD through its documented shortcut before using underlying controls; its six tests pass.

The Linux-failing cinematic, entity, navigation and SOMNIA specs pass on this Windows host. This establishes Windows functional evidence only. Linux software-rendering frame starvation was not repaired by these changes, and no universal hardware/performance claim is made.

## Backend and test boundaries

No crates changed: the crates tree remains `465b371f548dcfd615156bceb4e979f166eba199`, identical to accepted f5eacdc. The review reused the API built from that same backend (SHA-256 `68a0e0621edf875876fd7dc3ce93ce8230bc1de5aef86d0d4ab2c44b5349ae95`) and rebuilt the web app. Prior Windows core-lib 354/354 is unchanged-backend evidence, not a newly repeated Rust run. No new API/native build, full integration/vault ladder rerun or full 87-file Windows battery is claimed.

The only reviewer test change appends a 320 px assertion to the existing independent layout spec; the earlier 390 px test is retained. No application code, canonical assertion, timeout, casing setting, privacy/approval gate or release guard was changed by this review. All review data and model responses are synthetic/loopback; no credentials, paid calls, downloads or generated-code execution were used.

## Remaining open

- Real semantic search: Ollama at `http://127.0.0.1:11434` is unavailable; the required `all-minilm:22m` model could not be inspected. The real semantic case was NOT RUN, not passed or replaced. The lexical case above is separate evidence.
- Linux low-frame-rate behavior on heavy LARP views remains disclosed. Passing Windows functionality does not repair or certify that environment.
- Full native/installer qualification of this exact source, real runtime/credential-store observations, standing M5/G1/CI/product gates remain open. Existing installer and running installed app (observed PID 107396) were untouched; no promotion, owner-data migration, push or publication occurred.
- Cloud-backed Chat, conversation persistence and automatic/reviewable memory remain outside this checkpoint. Chat retains its existing local-only/session-only policy.

## Next step

Use this accepted Windows browser checkpoint as the baseline for isolated native/installer qualification, following the pilot decision sheet. Record a new build/source/hash identity rather than transferring the old installer's evidence. Preserve the current installed application and its data; the existing running-app guard must not be bypassed. No further repair of the now-passing browser navigation tests is commissioned by this review.

Raw Windows logs, Linux accounting audit, semantic prerequisite record, narrow screenshots and exact reviewer bundle identity accompany the review package.
