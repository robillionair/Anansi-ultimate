# Mini packaging trust repair — Windows review and integration

Verdict: PASS in focused packaging/native-candidate scope after the local Windows integration correction; installer qualification remains held.

Incoming runtime: 0737d2802beb3c2cd2bf8be2305e8c6ff9e4d6f7. Incoming ZIP SHA-256: cb97c46a95fdf8f83f69aa797fadcb081a6a27263a79cf3f9f26c617a59c000e. All 16 MANIFEST hashes and sizes match; complete-history bundle verifies and exact tip/ancestry match. Reviewer packaging probe unchanged (empty Git diff).

## MA-W03 closed in focused Windows scope

The packaging verifier now imports a generated approved file set shared with the compiled Rust pins. Manifest claims are compared to that set; expected byte hashes and resource membership no longer come from editable manifest claims. Independent reviewer probe plus packaging/drift tests: 14/14. Full-sized Windows staging succeeds. Replacing llama-server.exe and rewriting the adjacent manifest hash/size fails with both approved-release mismatch and runtime size mismatch. The harmless replacement was never executed.

Actual pnpm preinstaller wiring was exercised with --help (no installer build): valid staged assets run the guard then reach Tauri help; temporarily absent staging fails in preinstaller, before Tauri. Staging was restored in finally. These are guard/wiring proofs, not an NSIS build claim.

## Windows-only integration corrections made here

The real desktop build exposed E0599: app.path() requires tauri::Manager. Adding that import exposed E0133: edition-2024 std::env::set_var is unsafe in the Tauri setup hook. Both failing logs are retained. Rather than add an unsafe process-global mutation after runtime initialization, the redundant setup hook was removed.

The pinned Tauri 2.12.4 path documentation and tauri-utils 2.10.2 platform::resource_dir_from implementation both resolve Windows resources to the main executable's directory. Mini's existing current_exe()/mini-assets fallback already matches it exactly, while preserving an explicit developer override. Final product diff against Muse is confined to that one desktop source file. Integration source commit: 337521956cde1c5f6d73197ff7f0a0663fa91c25; the preceding import-only attempt is 713de5a57 and is superseded by the final safe resolution. Acceptance criteria were recorded first.

Desktop build after the safe fix: exit 0, custom-protocol dev profile, no new compiler warnings. Binary SHA-256: f36bd2288271c466fd0bfcffadecc4c0644af9d1fa55660e2e208a35572db6c9, 40,940,544 bytes. Binary path E:/Anansi/target/debug/anansi-desktop.exe; its bundled assets sit in mini-assets beside it. This debug candidate is not the existing installer and is not an installed NSIS release.

## Other observed Windows checks

- Mini Rust: 14/14 with the absent isolated directory, including the two original reviewer probes.
- Real approved model/runtime positive Rust check: 1/1, actually hashed the acquired Windows assets (57.72s in unoptimized debug); not the early-return/no-assets path.
- Full node suite: 91/91, including the MSVC check; backup/recovery: 13/13.
- UI: 380/380. TypeScript: exit 0. Contracts: exit 0 (known uint-format warnings only). Web production build: exit 0 (known chunk warning). Desktop file rustfmt check: exit 0. Documentation validation before this report: 433 files PASS.
- No whole-repository Rust or 92-file browser battery rerun is claimed for this packaging/desktop-only integration change. No strict Clippy run is claimed.

## Native qualification

Final verifier rerun exited 0 on the same exact candidate hash, with fresh isolated E: storage/UDF and the shared lease:

- Default bundled path, no ANANSI_MINI_ASSETS override: real Mini completion, non-empty answer, no provider setup. Normal CloseMainWindow terminated the parent and owned engine (PIDs 16016 / 1064).
- Fresh native restart, default bundled path: another real Mini completion. Forced termination of the parent removed its engine (11904 / 17188).
- Missing asset fixture: unavailable, start refused, zero engine children.
- Tampered runtime plus rewritten adjacent manifest fixture: approved-release refusal, start refused, zero engine children; replacement bytes never executed.

This proves native IPC/engine behavior, not the full Chat UI/onboarding/Save-as-note journey. No customer timing claim: this unoptimized candidate repeatedly hashes about 530 MB. The test sent only synthetic greeting prompts; it used no cloud credential or configured external provider.

First verifier attempt is retained as a failed attempt: both real completions occurred and normal cleanup passed, but the verifier waited only for exitCode after forced termination. Node reports a signalCode for that path, so the verifier timed out despite independently observed parent/engine absence. The verifier now accepts either numeric or signal termination; the complete fresh-root rerun passed. No application behavior or timeout was changed for that correction.

Final cleanup check: no anansi-desktop or llama-server process remains; shared lease free and port 19325 free. Evidence: mini-trust-windows-native.log, mini-trust-windows-native-rerun.log and mini-trust-windows-cleanup.log.

## Limits and next action

NSIS build/installation, installed offline startup and installed tamper/missing checks remain open. Candidate tests do not close those installed-product gates, native file-picker acceptance, sign-in eligibility, signing, production certification, or standing master-plan gates. No customer performance claim is based on this unoptimized debug build. Mini personality remains prompt/help-pack conditioning, not fine-tuning; the limited content-quality evaluation is unchanged. Checkpoints B/C remain unimplemented.

Existing installer, previews and owner data were not replaced. No keys, cloud calls, paid inference, pushes or generated-product execution. All model/runtime acquisition and test roots are on E:. Downloaded weights and runtime binaries stay ignored and outside the review Git bundle.
