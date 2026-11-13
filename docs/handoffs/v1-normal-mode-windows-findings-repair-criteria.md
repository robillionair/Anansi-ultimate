# Repair criteria — Windows findings on Normal mode Checkpoint 1

Bounded repair of the five findings in the independent Windows
review of Checkpoint 1 (verdict CHANGES REQUIRED). Criteria are
committed before code. No new features, no cloud Chat, no
Checkpoint 2, no downloads, no credentials, no real inference, no
generated-code execution, no preview/installer promotion, no
pushes.

## Lineage

- Delivered runtime (preserved as ancestor):
  `d0c2e82e38bd7a9fc8762cc044f3427b3c023306`
  (branch `muse/v1-usability-normal-mode`).
- Reviewer tip (this branch starts here):
  `b25e09b95aa1d05bb066e3e861f2b7bbaf1529b8`
  (branch `codex/review-v1-normal-mode`, one docs-only commit on
  the runtime: review doc, BUILD_STATUS note, two diagnostic
  specs, one probe file).
- Review package: `anansi-v1-normal-mode-windows-review-2026-11-13.zip`
  (SHA-256 `b170b3f5…`, 157,229 bytes); MANIFEST 25/25 hashes+bytes
  verified; reviewer bundle verified in-repo (incremental on the
  runtime).
- Review doc: `docs/reviews/windows-v1-normal-mode-review.md`.
  Before-evidence is quoted from the reviewer's logs; the
  original failures are recorded as failures, never relabelled
  as passes.

## Preserved, unchanged

- `tests/reviewer-choose-ai-acceptance.test.mjs`: the four
  independent probes (2× CA-W01, 2× CA-W02). Byte-identical
  content modulo line endings; never edited.
- `tests/e2e/reviewer-normal-journey.spec.ts` and
  `tests/e2e/reviewer-choose-ai.spec.ts`: reviewer diagnostic
  specs. Independent evidence; never edited, never deleted.
- `docs/BUILD_STATUS.md`: reviewer-owned; not edited.
- The reviewer's before-evidence logs stay in the review
  package; this repair ships its own after-logs separately.

## Findings and criteria

### U-W01 — Windows module resolution blocks TypeScript and UI

Before: `tsc` fails with TS2305 + TS1149 on
`packages/ui/tests/normal-mode.test.tsx:9`, which imports
`../src/Mcp` without an extension; on case-insensitive Windows
resolution this binds the lowercase helper `mcp.ts`, which does
not export `McpView`. UI suite: 364 passed, one failed test file.

- AC-R1: the import uses the unambiguous component path
  `../src/Mcp.tsx`, the same form `mcp.test.tsx` and
  `Workspace.tsx` already use.
- AC-R2: no compiler setting, casing check, or test is disabled
  or dropped; the normal-mode test file loads and all 8 of its
  tests run.

### U-W02 — canonical Stop fixture races retrieval

Before: the unchanged normal journey fails at line 241:
`fakeHits` expected 3, observed 2. Stop can cancel during
retrieval, before any generation request arrives, so the held
generation the test means to stop never existed.

- AC-R3: the canonical spec synchronizes with the fake's held
  request (a poll on the gate becoming armed) before pressing
  Stop — the shape the reviewer diagnostic proves.
- AC-R4: the exact hit counts (3 before release, 4 after Retry),
  the stopped-state copy, the no-late-answer assertion, the
  Retry assertions, and the restart assertions are preserved
  verbatim in meaning. No fixed sleep is the fix (the existing
  500 ms wait-after-release, which observes the absence of late
  output, stays as it is).
- AC-R5: the reviewer's E:-path screenshot line is NOT copied
  into the canonical spec; the canonical spec keeps its own
  `test-results/` screenshot.

### U-W03 — Choose-AI test assumes a GPU-less host

Before: the unchanged choose-ai spec fails at line 202,
requiring the unknown-graphics-card text on every machine. The
Windows detector actually reports NVIDIA GeForce GTX 1050 with
2 GiB VRAM. The detector is not at fault; the assumption is.

- AC-R6: the canonical spec binds the graphics-card assertion
  to the actual discovery response: when the response names a
  GPU, the displayed card names it; when it does not, the
  unknown text is required. No reviewer instrumentation
  (console logging) is copied into the canonical spec.
- AC-R7: detected/unknown/unavailable state coverage is kept:
  the deterministic `gpuSummary` fixture tests in
  `choose-ai.test.tsx` stay intact, and the E2E spec still
  exercises the unknown branch on hosts without a GPU.

### CA-W01 — release guard rejects schemas 12 and 13

Before: `scripts/windows-release/launch-acceptance.mjs` accepts
only user versions 1..11 while the application migrates to 13.
Both independent probes fail (`user_version=12/13, expected
1..11`), each applying the actual migrations to a valid
version-11 control.

- AC-R8: `verifyAnansiCatalogContract` admits user versions 12
  and 13, and requires the columns each version's migration
  adds: `local_ai_endpoint` + `local_ai_model` at 12+,
  `ui_mode` at 13+. Columns are checked against the live table,
  per the claimed version.
- AC-R9: refusal is retained for unsupported versions (below 1,
  above 13), missing tables, and a catalog whose claimed
  version lacks the required columns (malformed). The v10/v11
  control behavior is unchanged.
- AC-R10: the repair is covered by the two preserved probes
  plus new standalone guard tests for the version/column
  matrix (admit 11/12/13 with correct structure; refuse 14,
  refuse 13-without-`ui_mode`, refuse 12-without-local-AI
  columns). No claim is made that the installer was rebuilt.

### CA-W02 — insufficient model recommended, headroom claimed

Before: with the backend's actual Qwen 14B tag/minimum (14 GiB),
an 8 GiB synthetic host gets that model auto-recommended, and
the explanation claims "leaving headroom for other programs".
Chat's automatic detected-model resolution reuses the same
helper, so the defect reaches Chat too. The canonical UI test
`the only installed model is suggested even when its fit is
insufficient` encodes the defective behavior and must be
rewritten explicitly, not silently adjusted.

- AC-R11: `suggestInstalledChoice` never returns a model the
  backend rates `insufficient`, even when it is the only
  installed model (returns null; Chat's fallback therefore
  shows the no-model empty state instead of auto-using it).
  Unrated models keep ranking as comfortable; tight models
  remain suggestible. Manual selection of any installed model
  stays possible, with an honest warning shown at the point of
  choice for insufficient-rated models.
- AC-R12: `suggestionExplanation` never claims headroom for an
  insufficient or uncertain fit. Insufficient: names the
  minimum and the shortfall and says the model is not
  recommended. Tight (or minimum at/above total): names the
  minimum and total with no headroom claim. Unknown memory:
  keeps the existing could-not-be-read wording. Adequate fits
  keep the existing headroom sentence. Coverage spans all four
  cases: adequate, tight, insufficient, unknown.

## Verification (Linux; Windows remains the reviewer's job)

- `tsc --noEmit` 0 errors; UI suite fully loading with the
  normal-mode file green; contracts `--check` clean; docs
  validation PASS; node/release tooling suite as before.
- Preserved probes: 4/4 via `node --import tsx --test`.
- Focused Rust suites: schema/settings/conversation/backup/
  restore targets (no Rust behavior change is expected; the
  suites guard against accidental drift).
- Rebuilt API/web; canonical normal-journey,
  normal-empty-states, choose-ai, connect-ai, and relevant
  regressions sequentially under the lease; adapted browser
  battery where feasible, every not-run and known failure
  recorded separately.
- Before/after evidence: the reviewer's before-logs (immutable,
  in the review package) against fresh after-logs in the
  delivery ZIP. No Windows result is inferred from Linux.

## Boundaries

- Only the five findings are repaired. The dashboard LARP
  quick-actions failure (pre-existing at baseline, recorded in
  the Checkpoint 1 handoff) is not in scope.
- `verify-workspace.mjs` remains reviewer-owned and unedited.
- The existing installer and owner data stay untouched.
- Work stops after delivery, for the independent Windows rerun.
