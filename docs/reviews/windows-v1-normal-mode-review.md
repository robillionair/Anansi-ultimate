# Windows review — v1 Normal mode, Checkpoint 1

Date: 2026-11-13. Verdict: CHANGES REQUIRED. Runtime: `d0c2e82e38bd7a9fc8762cc044f3427b3c023306`; baseline: `94fd4f6f8353b79eb76d3712c5ff30d24afd853d`.

## Identity and scope

Incoming ZIP SHA-256 `9c952d67843fcb726b756fb853895de8a433bd4292cd26684851f2b08e3f32ff`: all 27 manifest hashes match, full-history bundle verified, exact tip fetched. Review uses synthetic local data and loopback fakes. No production source, canonical test, owner data, installed application or installer was changed.

## Findings requiring repair

### U-W01 — Windows module resolution blocks TypeScript and the UI suite

`packages/ui/tests/normal-mode.test.tsx:9` imports `../src/Mcp` without the extension. On Windows this resolves to the lowercase helper `mcp.ts`, which does not export McpView, and introduces TS1149 casing conflict. TSC reports TS2305 and TS1149. UI result is 364 passed, one failed test file (365 reported entries), not 372 passing tests. The existing `mcp.test.tsx` uses the explicit `../src/Mcp.tsx` component path. Repair module resolution without disabling casing checks, changing compiler settings, or dropping the tests.

### U-W02 — canonical Stop fixture assumes inference has already started

The unchanged normal journey fails at line 241: fakeHits expected 3, observed 2. Stop can legitimately cancel during retrieval, before a generation request arrives. To exercise the intended in-flight cancellation, synchronize with the fake's held request before pressing Stop. Preserve the exact request-count, stopped-state, no-late-answer and Retry assertions; do not replace them with a weaker expectation or arbitrary sleep.

A separate reviewer copy adds only that synchronization and a synthetic screenshot. It passes the complete journey, including grounded answers, bounded follow-up context, Stop/Retry, Save as note, document import, guided Create and restart. This diagnoses the fixture; it does not turn the unchanged canonical failure into a pass.

### U-W03 — Choose-AI test assumes a GPU-less host

The unchanged choose-ai spec fails at line 202 because it requires the unknown-graphics-card text on every machine. The Windows discovery response names NVIDIA GeForce GTX 1050 with 2 GiB VRAM. A separate reviewer copy compares the displayed GPU against the actual response, retaining the unknown branch when appropriate; that full journey passes. Repair the cross-platform test with deterministic hardware-state fixtures and/or response-bound checks. Keep unknown/unavailable/detected state coverage. This is a test assumption, not a failed GPU detector.

### CA-W01 — prior release schema mismatch remains, now also for schema 13

The application migrates to schema 13 while `scripts/windows-release/launch-acceptance.mjs` still accepts only versions 1..11. The prior schema-12 probe remains unchanged and failing; a new probe applies both actual migrations to a valid version-11 control and proves schema 13 is rejected too. Align the release contract with supported schemas and their required structure, preserving malformed/unknown refusals. Do not claim the current installer has been rebuilt.

### CA-W02 — prior insufficient-model recommendation remains

The prior two assertions remain unchanged and failing: with the backend's actual Qwen 14B tag/minimum of 14 GiB, an 8 GiB synthetic host gets that model recommended and a claim of memory headroom. Chat's automatic detected-model resolution also reuses this recommendation helper. Refuse automatic recommendation of known-insufficient choices and make explanations honest; manual choices may remain visible with appropriate warnings.

## Observed verification

- API build and web build: exit 0, exact runtime source.
- Contracts drift: exit 0. Documentation: PASS, 412 files before this review document.
- Node suite: 70/70.
- New backend conversation-section tests: 6/6 (348 unrelated library tests filtered out); no full Rust acceptance claim.
- TypeScript: FAIL (U-W01). UI: 364 passed, one file-load failure (U-W01).
- Canonical browser: normal-empty-states 1/1; connect-ai 1/1; normal-journey 0/1 (U-W02); choose-ai 0/1 (U-W03), separate sequential lease invocations.
- Separate reviewer diagnostics: synchronized normal journey 1/1; hardware-aware choose-ai 1/1. Original assertions retained except the explicitly replaced GPU-less assumption in the diagnostic copy; these are not canonical passes.
- Independent prior/new release and recommendation probes: 0/4, covering CA-W01/CA-W02.
- Captured and inspected synthetic Chat screenshot: readable five-entry navigation, conversation turns, citations, disclosure and Save as note. This is browser observation, not native acceptance or real-model answer-quality evidence.

## Limits and next action

Stop broader acceptance at these findings rather than presenting an all-green battery. Full adapted browser battery, full Rust suite/schema-13 restore qualification, native/installer qualification and real-runtime/credential behavior remain unverified at this tip. No existing gate transfers. Chat remains local-only, conversations session-only, memory saving explicit; cloud Chat and Checkpoint 2 automatic/reviewable memory are not implemented here. Existing pilot installer remains unchanged.

Muse should repair these findings on the exact reviewed lineage, preserve reviewer probes, and deliver evidence before the independent Windows rerun. Raw logs, diagnostic specs, screenshot and a bounded prompt accompany the reviewer bundle.
