# ANANSI Mini — packaging trust repair (MA-W03): acceptance criteria (committed before implementation)

Reviewer baseline: `a4cb0d3f` (review of runtime `f3d7147d`, verdict
CHANGES REQUIRED for packaging; MA-W01/MA-W02 closed in focused Windows
source/test scope). Finding MA-W03 (P2): the packaging check
self-authenticates runtime bytes from the editable adjacent manifest.
This repair is focused: no Checkpoint B/C work, no new features.

## Finding

- AC-MW1 (shared authoritative pins): one generation step
  (`scripts/generate-mini-approved-pins.mjs`, from the verified pinned
  archives) emits BOTH the compiled Rust trust root
  (`crates/core/src/mini_approved.rs`) AND the JS approved pins module
  (`scripts/mini-approved-pins.mjs`) from the same in-memory verified
  data. Both consumers carry the same model identity and the same
  per-platform runtime file sets (exact names, SHA-256, byte counts).
  Regenerating from the pinned archives reproduces both files
  byte-identically; a drift test compares the JS pins against the Rust
  pins on every node-suite run.
- AC-MW2 (packaging verifies against approved pins): `checkPackaging`
  compares the staged manifest's runtime claims against the approved
  win-x64 set — exact membership (no missing, extra, or duplicate
  entries), exact per-file SHA-256 and byte counts, exact server binary
  — and verifies staged runtime bytes against the APPROVED hashes, never
  the manifest's claims. The expected resource set and the allowed
  staging-root set derive from the approved set, not the manifest list.
  A replacement runtime with rewritten adjacent hashes is refused.
- AC-MW3 (probe preserved): `tests/reviewer-mini-packaging-trust.test.mjs`
  is unchanged and goes from fail (0/1) to pass (1/1). The original
  MA-W01/MA-W02 Rust probes remain byte-identical and passing.
- AC-MW4 (new coverage): `tests/mini-packaging.test.mjs` gains positive
  approved-set, altered-hash, omitted-dependency, duplicate-entry, and
  extra-entry cases, all with explicit fixture pins passed as test
  inputs. Fixture pins remain test inputs only: the CLI always uses the
  generated real pins; no CLI or production override exists.
- AC-MW5 (narrow code change): the acquisition script's pinned constants
  and manifest builder are unchanged unless the shared generation
  requires it; the generator and check changes are limited to the trust
  data flow. No drift between JS and Rust trust data: the drift test
  fails if either generated file is hand-edited out of step.
- AC-MW6 (dead_code warning): the Windows `MiniChild.job` dead_code
  warning is removed without deleting the handle or its kill-on-close
  lifetime, via an intentional ownership convention (documented
  allow + rationale on the field). Unix behavior is unchanged. A
  Windows-target scratch check confirms the warning is gone for the
  mirrored shape.

## Preservation, boundaries, verification, delivery

- AC-MW7: no Checkpoint B/C implementation, no OAuth, no larger models,
  no paid/cloud calls, no training claims; help pack v1 and eval claims
  unchanged; the existing installer and owner data untouched; no pushes,
  no preview promotion; Antigravity-owned docs untouched (the reviewer's
  BUILD_STATUS entry is not edited); reviewer-owned specs/probes
  untouched.
- AC-MW8: focused Linux verification per the review prompt (no full
  92-file battery for this narrow packaging fix): before/after probe
  logs; packaging + asset + help node tests; cargo lib mini tests
  including both original probes; tsc; contracts; UI suite; node suite;
  docs validator; credential sweep; packaging CLI PASS/FAIL on real
  staged, absent, and tampered sets; generator reproduction of both
  outputs; Windows-target scratch check; one relevant Mini E2E
  regression (tamper spec + mini-chat). Windows runtime/installer gates
  stay unresolved and are stated, never claimed from Linux.
- AC-MW9: delivery is one checksummed bundle ZIP with exact baseline/tip,
  source changes, raw before/after logs, acceptance mapping,
  dependency/license notes, explicit unresolved gates, and a precise
  Windows rerun checklist.
