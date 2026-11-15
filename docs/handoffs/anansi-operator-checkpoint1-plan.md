# ANANSI conversational operator — Checkpoint 1: implementation plan (committed before coding)

Companion to `anansi-operator-checkpoint1-ac.md`. Baseline: Windows-integrated
tip `47bc7b2a` (`codex/mini-bundled-installer`). Checkpoint 1 ONLY.

## 1. What lands, in order

1. **Frozen evaluation first.** Dataset splits (`evals/operator/`
   train/dev/test JSON), provenance + license record, frozen rubric and
   scoring rules, and a runner that drives REAL Mini inference through
   the local API with synthetic workspaces. Deterministic checks in the
   runner; judgment items stay in a human review rubric. Variant A
   (current help-pack Mini) is measured on the frozen held-out set
   BEFORE the catalogue wiring changes any product code.
2. **Capability catalogue.** `crates/core/src/operator_catalogue.json`
   (versioned, source-referenced) + Rust loader with version pin +
   retrieval (per-prompt keyword-overlap selection, bounded count and
   characters) wired into Mini help mode, REPLACING
   `mini_help_pack.json` and its loader. Accurate pack content is
   migrated into catalogue entries. Drift checks: node suite (op names
   against the contracts client surface, UI labels verbatim in UI
   source, schema/status/unique-id validation) + Rust suite (loader
   version + entry validation). Variant B is measured on the same
   frozen held-out set after the wiring lands.
3. **Operator architecture.** Trusted-backend typed action catalogue
   (`crates/core/src/operator.rs`): bounded intent enum, validated
   argument structs, permission/approval/cost/disclosure metadata,
   result/failure contracts, and the six response classes. A dispatcher
   executes read-only intents only (explain capability, read setup
   state, resolve navigation target) through existing backend
   operations; every mutating intent returns an honest not-implemented
   outcome naming its future checkpoint. No new transport route in
   Checkpoint 1: the dispatcher is exercised through Rust unit tests
   and the deterministic Chat wiring below; the transport op is a
   Checkpoint 3 item, named in the architecture doc.
4. **Deterministic guidance wiring.** Chat gains a small exact-match
   path (no inference): "which model am I using", "open <named screen>",
   "what does <named capability> do" — answered from dispatcher +
   catalogue + existing navigation, with equivalent visible controls.
   All other messages fall through to Mini unchanged.
5. **Docs + delivery.** Architecture doc, owner guide (real UI labels),
   supported-vs-deferred action table, Windows rerun checklist, and the
   handoff with acceptance mapping and raw evidence. Bundle ZIP with
   SHA-256 sidecar, scratch-verified. Stop for review.

## 2. What does NOT land

OpenRouter setup, cloud Chat, approval-bound streaming changes,
mutations of any kind, training runs, adapter artifacts, model
replacement, installer changes, the Tauri setup hook (never
resurrected), BUILD_STATUS/ROADMAP/REQUIREMENTS_MATRIX edits
(Antigravity-owned), reviewer-probe edits, or any change to
`33752195` behavior.

## 3. Training honesty (Work Package 2)

Variant C is dataset + recipe + concrete blocker only. The recipe
records the exact intended configuration (base revision, LoRA
parameters, data splits, evaluation command) but no training run is
executed or claimed on this VM: 1.5 shared CPUs / 6 GiB RAM cannot run
a real 0.5B fine-tune in bounded time, and no paid/cloud compute is
authorized. Prompt conditioning and retrieval are never called
training. The bundled model is not replaced.

## 4. Verification plan

- Rust: `cargo test` (lib focus + full core), incl. new catalogue /
  operator / retrieval unit tests.
- TypeScript: `tsc`, contracts drift check, UI suite, node suite
  (incl. new drift + eval-split checks), docs validator.
- Evaluation: frozen A/B runs with real Mini inference; raw logs kept
  under `evals/operator/runs/` (gitignored raw outputs are NOT
  committed; the summarized report + rubric ARE — see §5).
- E2E: mini-chat + normal-journey regression (focused, not the full
  92-file battery) via the lease wrapper.
- Credential sweep over the diff; `Cargo.lock` untouched (no new deps).

## 5. Evidence handling

Raw eval transcripts may contain model text only (synthetic prompts,
no user data); the summarized comparison report is committed in the
handoff. The runner writes run logs to `~/workspace/deliveries/` (out
of Git) and the delivery ZIP carries the report. No credentials, no
private data, no live calls anywhere in this checkpoint.

## 6. Checkpoint boundaries after review

- Checkpoint 2: guided OpenRouter setup + approval-bound cloud Chat
  (Checkpoint C design governs; `expectedTarget` enforcement, never
  removal).
- Checkpoint 3: bounded application-action slice (save note, search +
  open, document import, navigation/explain execution adapters).
- Checkpoint 4: measured training artifact, only if feasible resources
  are authorized and the frozen criteria are met.
