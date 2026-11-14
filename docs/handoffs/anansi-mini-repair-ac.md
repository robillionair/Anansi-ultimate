# ANANSI Mini — Windows-findings repair: acceptance criteria (committed before implementation)

Reviewer baseline: `c02a28da` (review of runtime `7e3b8882`, verdict CHANGES
REQUIRED). Findings MA-W01 (P1, trust root) and MA-W02 (P2, availability).
This repair also completes the deferred Windows integration (packaging,
installed path resolution, Job Object containment). No Checkpoint B/C work.

## Findings

- AC-MR1 (MA-W01 trust root): the approved release identity — model
  id/revision/file/sha256/bytes/license, runtime name/build/commit/license/
  server binary, and the complete per-platform runtime file set with
  sha256+bytes — is compiled into anansi-core from the pinned Qwen2.5-0.5B
  Q4_K_M + llama.cpp b12366 release. `verify_mini_manifest` rejects any
  adjacent manifest whose claims differ from the compiled pins, before
  hashing file bytes. Replacement bytes with rewritten adjacent hashes are
  refused. No production bypass and no test-fixture exemption: the
  verification path is identical in tests and production.
- AC-MR2 (MA-W01 dependencies): verification requires the COMPLETE approved
  runtime file set for the host platform — no missing files, no extra files
  in the manifest's runtime list — and hash+size verifies every listed file;
  the server binary is among the verified files. The compiled pins are
  generated from the pinned release archives by a committed generator script
  and cross-checked against the acquisition script's pins and the reference
  manifest.
- AC-MR3 (MA-W01 positive coverage): approved-assets positive coverage
  exists and passes with real acquired assets, calling the same verification
  path (env-gated: silent skip when no assets directory is configured —
  never a fake pass, never a bypass). The real-engine E2E spec still passes.
- AC-MR4 (MA-W02 truthful status): `mini_status` distinguishes asset
  availability from cold engine state. Missing/unreadable/unsupported
  manifest, claims mismatch, byte mismatch, or missing files yield state
  `unavailable` with the verification reason, before any Send; valid cold
  assets may remain `not-started`. Status never spawns the engine and never
  runs inference. The Chat ready line appears only for verified cold assets;
  the unavailable panel shows the backend reason verbatim. Existing specs
  are updated to the truthful states; no spec asserts ready without assets.

## Windows integration

- AC-MR5 (packaging): `tauri.conf.json` lists the bundled Mini resources
  explicitly (manifest + model + every win-x64 runtime file). A staging
  script acquires/verifies the win-x64 set into
  `apps/desktop/src-tauri/mini-assets/` (gitignored, never committed). A
  missing or invalid staged set fails the packaging check; the bundle
  cannot silently ship without assets.
- AC-MR6 (fail-closed check): `scripts/check-mini-packaging.mjs` verifies
  the staged set against the `tauri.conf.json` resources list AND the pinned
  release identity (model hash, runtime build/commit, per-file hashes from
  the staged manifest), and exits non-zero on any mismatch, missing, or
  extra file. It is wired as the desktop `preinstaller` script. It is
  verified on Linux against a staged Windows set (hash verification is
  platform-independent) and against absent/tampered sets (must fail).
- AC-MR7 (installed path resolution): the desktop host resolves bundled
  assets via the Tauri resource directory, set as `ANANSI_MINI_ASSETS` in
  Tauri setup only when the variable is not already set (developer
  overrides win). The API/browser host keeps env-then-beside-exe
  resolution. Resolution alone never trusts a directory: every candidate
  goes through the same compiled-pin verification.
- AC-MR8 (Job Object containment): on Windows, the owned sidecar is
  assigned at spawn to a Job Object with kill-on-job-close; the job handle
  is owned by the engine state, never inherited by the child, and closed
  on teardown. Assignment failure kills the child and fails the start
  (fail-closed: no uncontained engine). Unix parent-death behavior is
  unchanged. The Windows code compiles under the
  `x86_64-pc-windows-msvc` cross-target check; runtime normal/abrupt
  cleanup is a Windows reviewer item, stated and not claimed from Linux.

## Preservation, boundaries, verification, delivery

- AC-MR9: the two reviewer probes are preserved unchanged and pass with
  `ANANSI_MINI_ASSETS` set to an absent isolated directory. Replacement
  probe bytes are never executed.
- AC-MR10: no Checkpoint B/C implementation, no OAuth, no larger models, no
  paid calls, no training claims; help pack v1 and the limited eval claims
  unchanged; the existing installer and owner data untouched; no pushes, no
  preview promotion; Antigravity-owned docs untouched; reviewer-owned specs
  untouched (adaptations proposed, not applied).
- AC-MR11: Linux verification: cargo lib + full tests, tsc, contracts, UI
  suite, node suite, docs validator, E2E (mini-chat + new unavailable and
  tamper specs + journey regressions), credential sweep; before/after probe
  logs recorded; cross-target Windows check for anansi-core (desktop crate
  if the toolchain permits; limitations stated honestly).
- AC-MR12: delivery is one checksummed bundle ZIP with exact baseline/tip,
  source changes, raw before/after logs, acceptance mapping,
  dependency/license notices, explicit unresolved gates, and a precise
  Windows rerun checklist.
