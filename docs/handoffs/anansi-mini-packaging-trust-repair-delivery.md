# ANANSI Mini Checkpoint A — packaging trust repair (MA-W03): delivery handoff

Branch: `muse/mini-a-packaging-trust-repair`.
Reviewer baseline: `a4cb0d3f` (review of runtime `f3d7147d`, verdict
CHANGES REQUIRED for packaging; MA-W01/MA-W02 closed in focused Windows
source/test scope).
Code tip verified on Linux: `f0e81c39`. The delivery tip adds only this
document. Ancestry includes `a4cb0d3f`, `f3d7147d`, `c02a28da`,
`7e3b8882`, and the published checkpoint `94fd4f6f`. No Checkpoint B/C
work, no pushes, no preview promotion. The existing installer and owner
data are untouched.

## Commits (2, on top of `a4cb0d3f`)

- `50ef8c63` — acceptance criteria AC-MW1..MW9, committed before code.
- `f0e81c39` — MA-W03 fix + dead_code fix + coverage.

## The defect (MA-W03, P2)

`scripts/check-mini-packaging.mjs` compared the model to a fixed SHA but
compared runtime release labels only, then verified runtime bytes against
`r.files` from the adjacent editable manifest and derived the required
resource set from that same list. It never compared runtime file
names/hashes/sizes to the approved compiled per-platform set, so the
packaging check could accept an internally consistent replacement runtime
and claim the staged assets verified, even though the repaired backend
rejects that runtime at launch. The reviewer probe proved it: fixture
replacement bytes + rewritten adjacent hashes returned `ok=true`.

## What changed

### Shared authoritative generated pins (AC-MW1)

`scripts/generate-mini-approved-pins.mjs` now emits BOTH consumers of the
trust root in one run from the same verified in-memory data (same pinned
archives, same hash+size verification, same Linux reference-manifest
cross-check):

- `crates/core/src/mini_approved.rs` (unchanged output — the extended
  generator reproduces the committed file byte-identically), and
- `scripts/mini-approved-pins.mjs` (new, generated): `APPROVED_MODEL` +
  `APPROVED_RUNTIME` with per-platform `{serverBinary, archive, files}`
  sets (Linux 39 files, Windows 30 files).

A drift test (`tests/mini-approved-pins-drift.test.mjs`) parses the
generated Rust file and asserts deep equality with the JS pins (model
fields, runtime labels, both file sets, both server binaries) on every
node-suite run. Regenerating from the pinned archives reproduces both
files byte-identically (verified; log in the ZIP). The acquisition
script's pinned constants and manifest builder are unchanged.

### Packaging check verifies against the approved pins (AC-MW2)

`checkPackaging` now:

- compares the staged manifest's runtime claims against the approved
  win-x64 set: exact membership (no missing, extra, or duplicate
  entries), exact per-file SHA-256 and byte counts, exact server binary;
- verifies staged runtime bytes against the APPROVED hashes, never the
  manifest's claims (the model was already claim-checked; it is now
  byte-verified against the pins directly, symmetrically);
- derives the expected resource set and the allowed staging-root set
  from the approved set, not the manifest list (the runtime archive
  itself remains a tolerated staging-root entry; it is never executed
  or bundled);
- fails closed when the approved win-x64 set is empty.

Fixture pins remain explicit test inputs to `checkPackaging`. The CLI
always uses the generated real pins; no CLI or production override
exists.

### Dead_code warning (AC-MW6)

`MiniChild.job` keeps its kill-on-close ownership: a documented
`#[allow(dead_code)]` on the field records that the handle is held for
its Drop and never read by design. Unix behavior is unchanged (the field
is Windows-only). A Windows-target scratch check reproduces the exact
warning without the allow (1 warning: "field `job` is never read") and
shows zero warnings with it. This is compile evidence for the mirrored
shape, not a full-crate Windows build (still blocked by `ring`/`lib.exe`
on this VM).

## Acceptance mapping (AC-MW1..MW9)

- MW1 shared pins: one generation step, two outputs, drift test,
  byte-identical reproduction of both files.
- MW2 approved-set verification: claims equality + byte verification
  against approved pins; resources/root derived from the approved set.
- MW3 probe preserved: `tests/reviewer-mini-packaging-trust.test.mjs`
  unchanged (empty Git diff), fail 0/1 before → pass 1/1 after. The
  original MA-W01/MA-W02 Rust probes are byte-identical and pass.
- MW4 new coverage: 4 new cases in `tests/mini-packaging.test.mjs`
  (altered hash, omitted dependency, duplicate masking an omission,
  fully self-consistent extra entry) on a two-file approved fixture;
  the existing complete-set test is the positive approved-set case.
  Fixture pins are test inputs only.
- MW5 narrow change: acquisition constants/builder untouched; generator
  + check + tests only; drift test guards JS/Rust agreement.
- MW6 dead_code: documented allow, ownership preserved, scratch proof.
- MW7 boundaries: no B/C, OAuth, larger models, paid/cloud calls, or
  training claims; help pack and eval unchanged; installer/owner data
  untouched; no pushes or promotion; Antigravity-owned docs untouched
  (the reviewer's BUILD_STATUS entry is not edited); reviewer-owned
  probe untouched.
- MW8 focused verification: see below. Before/after logs in the ZIP.
- MW9 delivery: this ZIP (bundle + MANIFEST + sidecar + logs).

## Linux verification (code tip `f0e81c39`)

- Probe: before 0/1 (fail, same as Windows); after 1/1. Packaging +
  drift + probe node tests: 14/14.
- Rust `mini::` with an absent isolated `ANANSI_MINI_ASSETS`: 14/14,
  including both original probes (matches the reviewer's Windows
  filter). Cargo `--lib`: 369/369.
- tsc: 0 errors. Contracts `--check`: 0 drift. UI suite: 380/380. Node
  suite: 90/91 — the single failure is the pre-existing Windows-only
  MSVC test (`spawnSync powershell ENOENT` on Linux); the 4 new
  packaging tests, 2 drift tests, and the reviewer probe all pass
  inside the suite. Docs validator: PASS, 432 files.
- Packaging CLI: PASS on the real staged Windows set (36 resources);
  FAIL exit 1 on an absent directory; FAIL exit 1 on a tampered copy
  ("runtime size mismatch: ggml.dll (expected 78848, got 14)"); the
  source staged set re-verified intact afterward.
- Generator reproduction: both outputs byte-identical to committed.
- Credential sweep over the repair diff: clean. `Cargo.lock` diff:
  empty. No new dependency.
- E2E regression (relevant Mini specs): mini-assets-tampered + mini-chat
  2/2 passed (3.8m) with real assets.
- Full 92-file battery: NOT re-run, per the review prompt — this is a
  narrow packaging-time fix with no runtime behavior change (the only
  Rust change is a comment + allow attribute on a Windows-only field);
  the focused evidence above plus the Mini regression covers the
  changed behavior. The previous full battery (177/6/1 on `fea19456`)
  stands for the unchanged runtime.

## Honest Windows limitations (not claimed from Linux)

- Full-crate `cargo check -p anansi-core --target x86_64-pc-windows-msvc`
  remains blocked environmentally (`ring` needs MSVC `lib.exe`). The
  scratch-crate check is compile evidence for the mirrored containment
  shape only.
- The Tauri `.setup()` hook is Windows-only code and has never compiled
  on Linux. The Windows reviewer builds it.
- Runtime Job Object cleanup (normal AND abrupt parent exit), packaged
  offline startup, installed tamper/missing refusal, installer build
  with staged assets, and trusted real-assets positive verification
  remain Windows reviewer items. No claim is made about them from Linux
  evidence.
- Real semantic search was not run (no Ollama/all-minilm on this VM).

## Dependency and license notes

- No new dependency and no dependency change: `Cargo.lock` unchanged.
- Model: Qwen2.5-0.5B-Instruct-GGUF, Apache-2.0. Runtime: llama.cpp
  b12366, MIT. OpenMP runtime: LLVM license. Notices unchanged.
- No credentials, keys, or tokens in the diff (sweep clean). No model
  assets are committed.

## Unresolved gates (explicit)

- Windows review of this repair (MA-W03 closure + dead_code warning
  closure + integration proof).
- Installer build with staged assets; bundle build without assets must
  fail via the preinstaller check.
- Job Object normal/abrupt cleanup proof on Windows.
- Packaged offline Mini chat; installed tamper/missing refusal; trusted
  real-assets positive verification.
- Real semantic search (live embedding runtime) — unchanged.
- Checkpoints B/C: not started, design only, as commissioned.
- Standing gates unchanged: M7 native desktop acceptance + preview
  promotion (§32), M5 production gates, prior Windows reruns.

## Windows rerun checklist (precise)

1. Verify the ZIP: MANIFEST hashes+bytes, bundle verify inside a repo,
   fresh clone + branch checkout yields the delivery tip; clean tree.
2. Probe: `node --test tests/reviewer-mini-packaging-trust.test.mjs` —
   must pass 1/1. Confirm the probe file is byte-identical to the
   reviewer's committed form.
3. Node suite: `pnpm test` — expect all tests to pass on Windows
   (including the MSVC test); the 4 new packaging cases, 2 drift tests,
   and the reviewer probe run inside the suite.
4. Focused Rust: `ANANSI_MINI_ASSETS` at an absent isolated directory,
   `node scripts/cargo.mjs test --locked -p anansi-core --lib mini::` —
   14/14 including both original probes. Full lib: 369/369.
5. Confirm the Windows build shows NO `MiniChild.job` dead_code warning
   (and no new warnings from this repair); the job handle must still be
   present with kill-on-close ownership.
6. Packaging CLI: stage via `scripts/stage-mini-assets.mjs`; the check
   must PASS on the staged set, FAIL on an absent directory, and FAIL
   on a tampered copy. Confirm the preinstaller wiring runs it.
7. Replacement-runtime refusal at packaging time: stage a set whose
   runtime bytes are replaced AND whose manifest hashes are rewritten to
   match — the check must refuse (this is the probe's shape at full
   scale, with real file names).
8. Build the desktop app and installer WITH staged assets; confirm the
   installer contains `mini-assets/` beside the exe.
9. Installed app, offline: complete onboarding, skip AI setup, open Chat
   — Mini must answer in help mode with no network. Kill the app normally
   and confirm no `llama-server.exe` remains; then kill the app process
   abruptly (taskkill /F) and confirm no orphan remains (Job Object
   proof).
10. Installed tamper refusal: replace the installed model file with other
    bytes AND rewrite the installed manifest hashes to match — Chat must
    show unavailable with the approved-release reason and the composer
    disabled; nothing may execute the replacement bytes.
11. Installed missing refusal: rename `mini-assets/` away — Chat must
    show unavailable, never ready.
12. Bundle build WITHOUT staged assets must fail (preinstaller check).
13. E2E: mini-chat, mini-assets-tampered, normal-journey,
    normal-empty-states, choose-ai, connect-ai, onboarding, ask_anansi.
    Reviewer-normal-journey adaptation (proposed, spec untouched): after
    landing on Chat, select the "My knowledge" radio before asserting the
    fake-provider line.
14. Report: MA-W03 closure, dead_code closure, integration proof per
    items 8–12, and any new finding with the exact failing command and
    output.

## Proposed BUILD_STATUS entry (for Antigravity; not applied here)

Mini Checkpoint A packaging trust repair (MA-W03) delivered for Windows
review: packaging check now verifies runtime bytes against the shared
generated approved pins (same generation as the compiled trust root);
reviewer probe passes; MiniChild.job dead_code warning removed with
ownership preserved. Linux: probe 1/1, mini:: 14/14, lib 369/369, UI
380/380, node 90/91 (pre-existing MSVC failure on Linux). Windows proof
outstanding: packaged offline startup, Job Object cleanup, installed
tamper/missing refusal, installer build with assets.
