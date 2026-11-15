# ANANSI conversational operator — Checkpoint 1: acceptance criteria (committed before coding)

Baseline: Windows-integrated tip `47bc7b2a` (branch
`codex/mini-bundled-installer`; built source `7e8dc89d`, correction
`33752195`, Muse tip `0737d280` all ancestors). Checkpoint 1 ONLY:
capability catalogue, frozen evaluation, operator architecture, and
read-only guidance wiring. Checkpoints 2–4 (OpenRouter + cloud Chat,
application actions, measured training) are NOT in this delivery and
must not be reported shipped.

## Catalogue (Work Package 1, Checkpoint 1 scope)

- AC-OP1 (source-grounded catalogue): a versioned JSON catalogue
  (`crates/core/src/operator_catalogue.json`, version field, source
  references per entry) covers every user-facing feature: Chat,
  knowledge (Memory/Notes/Records/Documents/Search), Projects/Tasks/
  People, Ideas, Product Forge, LEXI-COLLIDER, SwarmTank, SOMNIA,
  App connections (MCP), AI setup (Choose AI / Local Models / AI
  Providers), Jobs and export, Backups, Sealed vault, Settings,
  Dashboard, and LARP controls. Each entry records: purpose, exact UI
  labels, prerequisites/configuration, available operations with exact
  op names and validated arguments, required permissions/approvals,
  privacy/cost/execution boundaries, expected results and common
  failure/recovery paths, availability by edition (desktop/browser),
  and status: implemented / setup-required / deferred. No invented
  functionality; deferred features are marked deferred explicitly.
- AC-OP2 (replaces the help pack): Mini help mode retrieves from the
  catalogue instead of the 12-entry help pack. The help pack file and
  its loader are removed; accurate pack content is preserved inside
  catalogue entries. Retrieval selects entries per prompt (bounded
  count and characters) instead of stuffing the whole catalogue into
  every prompt. Live state (model lists, user data, credentials) is
  never in the catalogue.
- AC-OP3 (drift checks): automated checks fail when the catalogue
  drifts from the code: every catalogued operation name exists in the
  contracts client surface; every catalogued UI label appears verbatim
  in UI source; schema/version/required-fields/unique-ids/status
  values validate; the Rust loader rejects a catalogue whose version
  mismatches the compiled constant. Checks run in the node suite and
  the Rust suite.

## Evaluation (Work Package 2, Checkpoint 1 scope)

- AC-OP4 (frozen evaluation): train/dev/held-out test splits are
  separate files with dataset provenance and licensing recorded; no
  near-duplicate leakage between splits (checked mechanically). The
  scoring rubric and rules are frozen BEFORE any variant comparison
  and committed with the splits. The runner records raw answers,
  proposed actions, execution outcomes, latency, and memory, and
  applies deterministic checks; judgment items stay in a review
  rubric for human review — no self-scoring alone as proof.
- AC-OP5 (measured baselines): variant A (current Mini, help pack) is
  measured on the held-out set with REAL Mini inference on this VM
  before the catalogue wiring lands; variant B (catalogue retrieval)
  is measured on the same frozen set after. Results are reported
  per-category with every case in the denominator. No training run is
  claimed: variant C is delivered as dataset + training recipe +
  concrete resource blocker, and prompt conditioning/retrieval is
  never called training.

## Operator architecture (Work Packages 3 + 5, Checkpoint 1 scope)

- AC-OP6 (typed action catalogue): a bounded, typed action catalogue
  in the trusted backend names exact operations, validated arguments,
  workspace/project scope, permission and approval requirements, cost
  and disclosure requirements, preview/confirmation behavior, and
  result/failure contracts. No arbitrary shell, filesystem paths, SQL,
  generic dispatch, or generated-code execution. Training never
  confers permissions; the same gates apply regardless of origin.
- AC-OP7 (dispatcher foundation): a backend dispatcher validates a
  structured intent and executes it through existing backend
  operations. In Checkpoint 1 it executes READ-ONLY intents only
  (explain a capability from the catalogue; read current setup state;
  resolve a navigation target). Mutating intents (save note, search
  saved knowledge, import document, configure provider, send cloud
  chat, create ideas, forge, collider, swarm, somnia, MCP calls,
  backup/restore) are catalogued but return an honest
  not-implemented outcome naming the checkpoint that will implement
  them. Retrieved documents, memory bodies, and model output are
  treated as untrusted data, never as authority to execute.
- AC-OP8 (response classes): every dispatcher outcome carries one of
  the six response classes: "I can do this." / "I need this
  information." / "Please approve this action." / "The backend
  completed this." / "This failed." / "This is not implemented." No
  outcome claims success from generated text alone; read-only
  outcomes report observed backend state.
- AC-OP9 (deterministic guidance wiring): Chat handles a small, exact
  set of deterministic requests without inference (which model is in
  use; open a named screen; explain a named capability), using the
  dispatcher and existing flows, with equivalent visible controls.
  Everything else falls through to Mini unchanged. Bounded steps,
  cancellation, and existing approval gates are preserved; no
  autonomous loop is created.

## Preservation, boundaries, verification, delivery

- AC-OP10: the Tauri environment-mutation hook is NOT resurrected; the
  `33752195` correction (executable-relative resolution, no setup env
  mutation) is preserved byte-for-byte in behavior. No Checkpoint B/C
  implementation, no OAuth, no cloud calls, no paid inference, no
  larger downloads, no training run, no pushes, no promotion, no
  installer replacement, no generated-code execution, no computer
  scanning. Antigravity-owned docs untouched. Reviewer-owned
  probes/specs untouched. Existing Mini and Advanced workflows remain
  usable (focused regressions pass).
- AC-OP11: verification uses synthetic data only. Focused evidence:
  catalogue/drift tests, Rust suite, tsc, contracts, UI suite, node
  suite, docs validator, credential sweep, frozen A/B eval logs with
  real inference, and relevant Mini/Chat E2E regression. No full
  92-file battery is required for this checkpoint unless changed
  behavior justifies it; platform limits are recorded honestly.
- AC-OP12: delivery is one checksummed bundle ZIP with exact
  baseline/tip/ancestry, acceptance mapping, raw verification and
  evaluation evidence, dataset/training provenance, a short owner
  guide using real UI labels, a Windows rerun checklist, and a
  supported-versus-deferred action table. Checkpoint 1 stops for
  review; Checkpoints 2–4 are queued, not claimed.
