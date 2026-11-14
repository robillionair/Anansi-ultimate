# ANANSI Mini Checkpoint A — Windows source review, 2026-11-14

Verdict: CHANGES REQUIRED. Runtime reviewed: 7e3b888245f1e313867b71744d22a33c42c43b9d. Incoming ZIP SHA-256: 3f8a0180af8dfab6a6f669bbdfb324705110b400a59968b7fb4c28b25a8074c1. Incoming MANIFEST verified 19/19; full-history bundle verified and exact tip fetched.

## MA-W01 — P1: adjacent manifest supplies its own trust

verify_mini_manifest verifies file bytes against hashes supplied by the editable adjacent mini-assets.json, without enforcing approved release identities from a trusted root. The independent probe uses genuine provenance labels but replacement model/runtime bytes and updated manifest hashes. Validation accepts them. No replacement executable was run. The acquisition script's pinned downloads do not authenticate a subsequently edited runtime manifest.

Required: bind model and platform runtime assets to a compiled or authenticated approved release manifest. Verify required runtime dependencies; do not introduce a production bypass for test fixtures. Preserve the reviewer probe and add positive approved-assets coverage.

## MA-W02 — P2: absent assets are presented as ready

With ANANSI_MINI_ASSETS pointing at an absent isolated directory, mini_status returns not-started. Chat treats not-started as ready and promises offline Mini availability. The independent probe expects unavailable without starting any child and fails on the delivered implementation.

Required: distinguish asset availability from cold engine state. Missing, invalid and unsupported assets must yield truthful unavailable status before Send; valid cold assets may remain not-started. Status must not spawn inference.

## Explicitly unfinished Windows integration

The delivery itself records that Tauri resource packaging, installed asset path resolution and Windows Job Object process containment remain unfinished. These are completion blockers, not independently reproduced orphan-process findings. Complete them before a bundled Windows Mini installer is claimed. Prove normal and abrupt parent exit, packaged offline startup and missing/tampered asset refusal on Windows. The existing installer is untouched.

## Evidence and limits

Windows: original Mini Rust tests 11/11; added independent probes 0/2 (expected defect reproduction), combined 11 passed / 2 failed. UI 380/380; asset/help-pack node tests 7/7; TypeScript clean; contracts check completed without drift; docs validation 427 files PASS. No real Mini assets acquired or executed, no inference/cloud calls, no native installer build or acceptance. Reviewer changes are test wiring, probes and documentation only. Linux help evaluation remains limited (7 pass, 3 partial, 2 fail); no retraining or reliable general guidance claim is added.

Reproduction (PowerShell, isolated missing asset directory):

```powershell
$env:CARGO_TARGET_DIR='E:\Anansi\target'
$env:TEMP='E:\Anansi\tmp'; $env:TMP=$env:TEMP
$env:ANANSI_MINI_ASSETS='E:\Anansi\scratch\mini-review-missing-assets-2026-11-14'
node scripts/cargo.mjs test --locked -p anansi-core --lib mini::
```
