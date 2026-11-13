# ANANSI Mini — Checkpoint A delivery handoff (for Windows review)

Branch: `muse/anansi-mini-checkpoint1`. Baseline: handoff tip `5cffc55d`
(`codex/muse-mini-assistant-handoff`, ancestry through `7b1b2f81`/`9c9d9824`
verified). Battery tip: `5cdd8f7f`. This commit adds only this handoff doc;
the delivery tip is this commit. No code, spec, or asset changed after the
battery tip. Prior gate evidence does NOT transfer to this tip; no gate claim
is made. Linux evidence only — no Windows or native acceptance is claimed.

## 1. What is delivered

Checkpoint A, implemented and verified on Linux: a bundled ~0.5B Mini that
chats immediately offline with an ANANSI personality grounded in a versioned
help pack, in a cleaner white two-mode Chat. Plus, as DESIGN ONLY: the
Checkpoint B design (guided stronger local models), the Checkpoint C design
(conversational provider setup + approval-bound cloud Chat), and the
fine-tuning assessment (prompt baseline, dataset design, LoRA spec, resource
blocker). B and C are not implemented; no training was run.

- Backend (`crates/core/src/mini.rs`, ~40 KB, + `mini_help_pack.json` v1):
  Mini ops (`mini-status/start/poll/cancel/forget`) mirroring Ask's run
  registry; engine supervision in CORE (see §4); manifest SHA-256
  verification before any execution; fixed argv; loopback-only; lazy start;
  health-probe readiness; bounded restarts; ownership-aware teardown; Unix
  parent-death signal. One new pinned dependency: `libc = "=0.2.190"`
  (already in Cargo.lock; lock diff exactly 1 line).
- Help pack v1: 12 entries from checked shipping behavior, persona with
  name reinforcement, negative constraints, exact Save-as-note path, setup
  deflection (never narrate key entry), backup≠restore. Validated per run.
- Frontend: two visible Chat modes ("ANANSI help" Mini, no citations;
  "My knowledge" Ask, unchanged), white centered column, streaming/Stop/
  Retry, per-mode follow-up context, mode-specific empty states, Save as
  note with Mini provenance suffix, jump-to-latest + near-bottom autoscroll,
  IME-safe Enter, reduced motion.
- Acquisition: `scripts/acquire-mini-assets.mjs` (pinned model + runtime
  b12366, hash-verified downloads, manifest written last). Assets stay OUT
  of Git. Selected: Qwen2.5-0.5B-Instruct-GGUF Q4_K_M (491,400,032 B, SHA
  `74a4da8c…`, Apache-2.0) + llama.cpp b12366 sidecar. Acquisition totals:
  model assets 1,167,110,848 B (under the 2 GiB cap) + runtime archives
  48,449,022 B. A truncated first Q8_0 download (loader-rejected) is the
  standing evidence for mandatory manifest verification.

## 2. Verification evidence (Linux, exact tip 5cdd8f7f)

- cargo `--lib`: 366/366 (355 + 11 new Mini tests). Full `--tests`: 672
  passed + 4 failed, all 4 the named pre-existing live-embedding
  `semantic_workflow.rs` tests (concurrent_edit_and_privacy_change…,
  partial_chunk_insert_failure…, real_semantic_embedding…, reranking…);
  no Mini or other failures. One pre-existing warning (mcp.rs dead code).
- tsc: 0 errors. Contracts `--check`: 0 drift. UI suite: 380/380. Node
  suite: 76/77 (1 pre-existing Windows-only MSVC failure). Docs: PASS, 426
  files. Credential sweep on the full diff + logs: clean (the only
  Authorization line is the spec's pairing-token template literal).
- Spike: real Linux inference 24–28 tok/s, 2.6 s cold start, 513 MiB RSS,
  loopback-only proven, cancel frees the slot (410 ms next request).
- Eval: v0 (draft pack) Q4_K_M 6/3/3; v2 (shipped pack v1, same 12
  held-out prompts, same harness) 7 pass / 3 partial / 2 fail. F2/F4
  fixed; F1/F3 persist DESPITE explicit correct pack facts (proven
  model-following ceiling); all safety boundaries held in every run.
  Scoring is the author's manual rubric, pending independent review.
- E2E `mini-chat.spec.ts` (new): real engine, offline, greeting + help
  answers with no citations, Stop mid-stream + Retry, follow-up, Save as
  note with provenance verified via `memories/read`, mode separation,
  restart with a fresh engine, Unix orphan check (engine dies with the
  API). Passes standalone (2.4 min) and in the battery (2.2 min). Skips
  cleanly without `ANANSI_MINI_ASSETS`; never fake-passes.

## 3. Final battery (91 files, 4 chunks, each first-attempt complete)

176 passed, 6 failed, 1 skipped, 183 total, 22.6 min, on tip `5cdd8f7f`
with `ANANSI_MINI_ASSETS` set. The checkpoint is NOT passed as a whole;
the 6 failures are:

1.–4. LARP (all-six-cinematic, entity, navigation, somnia): `locator.click:
Timeout 8000ms exceeded` — the known environmental RAF-starvation signature
under software rendering (locator resolves, click never lands). Same class
as the final-tip battery's 4 LARP failures; all 4 LARP specs passed on
Windows in the stabilization review. Windows rerun owns them.
5. `reviewer-normal-journey.spec.ts:182` — waits for 'Using fake-chat:test'
in the default mode, which is now ANANSI help. EXPECTED under the
intentional two-mode change; the reviewer-owned spec was NOT edited (see
§5 for the proposed adaptation). The author's own journey + empty-states
specs pass with the mode switch.
6. `search.spec.ts:95` — `.index-status` never shows "Indexed 1": no live
all-minilm:22m embedding runtime on this VM. Standing environmental
failure; real semantic search remains NOT RUN on Linux and Windows.

The 1 skip is the standing demo-profile gate (`larp-demo-startup`).
No chunk was retried; no silent death occurred in this battery.

## 4. Refinements vs the committed design (f69568ff)

- Engine supervision lives in CORE, not the API crate: the design said
  "API spawns"; the implementation supervises in core so the Tauri path
  (which forwards `ai_command` to core) gets the same engine with no
  separate allow-list or second supervisor. The API crate only routes the
  5 ops and calls `stop_mini_engine` after graceful shutdown. Behavior,
  argv, verification, and teardown guarantees are as designed.
- `AnswerView.tsx` was NOT touched: it is shared verbatim with Advanced
  Ask, and citations stay visible there. The design's `<details>` idea for
  citations is superseded — Mini answers render their own section with the
  no-sources disclosure, and Ask answers keep the shared component
  unchanged.
- Pre-workspace Chat stays DEFERRED as designed (ops are
  workspace-independent; the follow-on is UI gating only).
- Product max output is 320 tokens (the spike's 180 truncated one accurate
  answer mid-list); the eval harness keeps 180 for comparability.

## 5. Proposed adaptation: reviewer-normal-journey.spec.ts (NOT applied)

The reviewer-owned spec needs one line after each Chat landing (3 places:
initial landing, step-6 re-entry, step-11 post-restart re-entry), because
Chat now defaults to ANANSI help and the spec's assertions are knowledge
assertions:

```ts
await page.getByRole('radio', { name: 'My knowledge', exact: true }).check();
```

Insert before the first 'Using fake-chat:test' assertion (landing), before
the grounded-question fill (step 6), and before the post-restart 'Using
fake-chat:test' assertion (step 11). Optionally assert the help default
first (`ANANSI help` radio checked + the 'ANANSI Mini is ready…' line), as
the author's journey spec does. No other change is needed: mode persists
while Chat stays mounted. `ask_anansi.spec.ts` has no Chat usage and is
unaffected.

## 6. Windows integrator items (not done here, never claimed)

1. Packaging: run `scripts/acquire-mini-assets.mjs --platform win-x64
   --out <assets>`; verify `mini-assets.json` + the Windows runtime
   (llama-server.exe stub + DLLs + libomp + LICENSE-LLVM-OpenMP, 52 files).
   Add the assets to `tauri.conf.json` `bundle.resources` as specified in
   the design §5 (NOT applied in this delivery). A build without verified
   assets must fail loudly. The current installer (SHA `023b473c…`) is
   untouched by this delivery.
2. Launcher: map the installed assets directory to `ANANSI_MINI_ASSETS`
   (or the beside-exe `mini-assets/` fallback) so the engine resolves in
   the installed app. Verify first-launch Mini chat in the installed app
   with no Ollama, no accounts, no keys, no notes.
3. Teardown: implement the Windows job-object teardown for the owned
   engine child (Unix parent-death signal is implemented; Windows has no
   equivalent in this delivery). Prove no orphaned `llama-server.exe`
   after the app exits, including on abrupt termination.
4. Windows verification checklist: Mini chat end to end in the native app
   (greeting, help, Stop/Retry, Save as note, mode switch, restart);
   tampered-asset refusal (flip one byte in a copy of the model file →
   integrity error, engine never runs); engine-unavailable state with no
   assets installed; real hardware states for the Choose-AI path (still
   outstanding); native credential prompt (Checkpoint C, design only).
5. `verify-workspace.mjs` was NOT edited (reviewer-owned); the §5
   adaptation is proposed in the same spirit as the earlier precedent.

## 7. Outstanding / explicitly not claimed

- No Windows, native, installer, or production acceptance from this Linux
  evidence. No gate claim. Standing gates (M5, M7/§32, G1–G9) unchanged.
- Checkpoint B and C are designs only; no provisioning, cloud-setup, or
  cloud-Chat code exists. No training run (documented resource blocker).
- Usability Checkpoint 2 stays design-only. Real semantic search NOT RUN
  anywhere. The 5 environmental battery failures + the reviewer-spec
  adaptation are owned by Windows review.
- Antigravity-owned files untouched (BUILD_STATUS, ROADMAP, matrix,
  recovery, coverage, README, release tooling). Preserved probes and
  diagnostics untouched. No master merge, no push, no remote CI, no
  preview promotion, no owner-data change.

## 8. Handoff contents

This delivery's ZIP carries the full-history bundle of
`muse/anansi-mini-checkpoint1`, the MANIFEST, battery + suite logs, the
spike/eval artifacts (prompts, system texts, raw result JSONs), and a
reference `mini-assets.json` (hashes of the Linux asset set; the Windows
set is produced by the acquisition script). Model + runtime binaries are
NOT in the ZIP: they are re-acquired by the pinned script and verified by
hash. Reproduce the battery with `ANANSI_MINI_ASSETS` set to an acquired
assets directory.
