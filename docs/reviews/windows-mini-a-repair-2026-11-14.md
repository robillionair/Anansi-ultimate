# Mini Checkpoint A repair — focused Windows review, 2026-11-14

Runtime: f3d7147d310f71a883b61cf56d112fd5618cd98d. Verdict: CHANGES REQUIRED for packaging; MA-W01 and MA-W02 closed in focused Windows source/test scope.

## Delivery verification

Incoming ZIP SHA-256 66608464bda5c1299d4cea8031b74a2e2e7bb0b6b304192651e9bb1a25f57bc7. MANIFEST hashes and sizes 20/20 matched. Full-history bundle verifies, bundle tip exact, reviewer baseline c02a28da preserved. Both original reviewer probes are byte-identical (empty Git diff).

## Original findings

MA-W01: compiled approved model and per-platform runtime pins now gate manifest claims before hashing. Original rewritten-manifest probe passes on Windows. MA-W02: absent assets now report unavailable without spawning. Original missing-assets probe passes. These close the reproduced defects, not packaged/native acceptance.

## MA-W03 — P2: packaging check still self-authenticates runtime bytes

scripts/check-mini-packaging.mjs compares the model to a fixed SHA, but compares runtime release labels only. It then verifies runtime bytes against r.files from the adjacent editable manifest, and derives the required resource set from that same list. It never compares runtime file names/hash/size to the approved compiled per-platform set. Consequently the packaging check can accept an internally consistent replacement runtime and claim the staged assets are verified, even though the repaired backend rejects that runtime at launch.

Independent deterministic probe: tests/reviewer-mini-packaging-trust.test.mjs. It supplies fixture approved model/runtime identities and a known approved runtime file identity, writes replacement runtime bytes and matching rewritten adjacent hashes, and expects refusal. The current check returns ok=true. No binary is executed, no real model is needed, no production pins are weakened. This is a fixture-level proof of the verifier algorithm, not a claim that a full real-asset installer was built. Static review confirms the production CLI uses the same runtime comparison without any approved per-file identity source.

Required repair: use a shared authoritative generated approved file set for both packaging and backend checks. Require exact runtime file membership, hashes and sizes independently of manifest claims. Retain this probe unchanged, add positive approved-set and missing/duplicate/extra-entry coverage, and compare the generated trust data across both consumers.

## Windows evidence

- Focused Rust: 14/14 with ANANSI_MINI_ASSETS pointing at an absent isolated directory. This filter is mini::, not all mini_approved tests. The positive real-assets test returns early without assets; its harness 'ok' is NOT real-assets verification.
- Asset/help/packaging node tests: 14/14.
- New packaging reviewer probe: 0/1, reproduces MA-W03.
- UI: 380/380. TypeScript exit 0. Docs: PASS 430 files before this report.
- Missing-directory packaging CLI: exit 1 as required.
- Windows compile adds one dead_code warning for MiniChild.job (RAII ownership field). Preserve kill-on-close ownership; use an intentional ownership naming/convention to remove the warning rather than deleting the handle. Strict Clippy was not run and is not claimed clean.

## Unverified / held

No real assets downloaded or sidecar executed, no model/cloud calls, no desktop/installer build or installation. Tauri setup compilation, actual installed offline startup, normal/abrupt Job Object teardown, trusted real-assets positive verification, and installed tamper/missing refusal remain outstanding. The packaging gap holds qualification before spending time building a knowingly misvalidated payload. Existing installer, previews and owner data untouched. No B/C work or promotion.

## Reproduce

```powershell
$env:CARGO_TARGET_DIR='E:\Anansi\target'
$env:TEMP='E:\Anansi\tmp'; $env:TMP=$env:TEMP
$env:ANANSI_MINI_ASSETS='E:\Anansi\scratch\mini-review-missing-assets-2026-11-14'
node scripts/cargo.mjs test --locked -p anansi-core --lib mini::
node --test tests/mini-assets.test.mjs tests/mini-help-pack.test.mjs tests/mini-packaging.test.mjs
node --test tests/reviewer-mini-packaging-trust.test.mjs
```
