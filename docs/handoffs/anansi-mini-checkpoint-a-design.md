# ANANSI Mini — Checkpoint A design, spike criteria, acceptance criteria, checkpoint plan

Date: 2026-11-13. Branch: `muse/anansi-mini-checkpoint1`, from handoff tip
`5cffc55dc1e1ba2a7fa4f9db88a656d0319a0178` (ancestry verified through
`41ef3211` / `7b1b2f81` / `9c9d9824`). Owner assignment:
`docs/handoffs/anansi-mini-guided-ai-owner-assignment.md`. This design is
committed BEFORE implementation, per the assignment and repo execution
policy. It does not amend the master specification; new behavior is
specified here and proven by the tests named in §7.

## 1. Scope and checkpoint boundaries

Checkpoint A (this delivery, implemented): a working bundled offline Mini
plus the clean white Chat surface, real Linux inference evidence, and the
asset manifests. Checkpoint B (guided stronger local models) and Checkpoint
C (conversational provider setup + real cloud Chat) are DELIVERED AS
DETAILED DESIGNS in this delivery; their implementation proceeds only on
the accepted checkpoint supplied after Windows review, and is not silently
integrated here. The fine-tuning assessment (§6) is delivered as
data/design/blocker alongside the working prompt/help-pack baseline.

Authority notes: MASTER_SPEC §17 (model routing; never silently transmit
local-only data to the cloud) and §18 (local AI detection, hardware
analysis, consent before large downloads, must remain functional offline)
govern the routing/selector designs. ADR-0028's discovery consent boundary
(read-only probes; never trigger downloads, installs, or cloud inference)
is preserved: Checkpoint B's Install action is a separate explicit
approval, specified in the B design, not an extension of inspection.
SPEC §17's "fallback chains" line is NOT adopted for Checkpoint C: the
owner assignment forbids provider fallback without explicit policy/
selection, and the owner's words decide. ADR-0010's native-setup boundary
(explicit, no self-elevation, no security-setting changes) governs the
Checkpoint B provisioning design.

Preserved without change in behavior: the accepted Normal-mode flows and
installer lineage (installer `023b473c…`, standalone `031570bd…`, source
`7b1b2f81`, runtime `9c9d9824`), the five closed Windows findings, all
independent probes, Advanced/LARP behavior, memory/restore provenance, the
native credential boundary, Zero-Cost Lock, all existing authority checks,
and Ask's truthful insufficient-evidence behavior. No `tauri.conf.json`
change, no release-tooling change, and no BUILD_STATUS/ROADMAP edit in this
slice: packaging configuration for the FULL installer is specified in §5
for the Windows integrator to apply and prove.

## 2. Spike criteria (model, runtime, licensing)

The spike selects a genuinely redistributable ~0.5B instruction model and a
small host-controlled CPU runtime, and records pinned evidence. Decision
rules (SC):

- SC-1 Model: Qwen/Qwen2.5-0.5B-Instruct is the initial candidate. The
  selected artifact MUST be the official Qwen GGUF repo
  (Qwen/Qwen2.5-0.5B-Instruct-GGUF) at a pinned revision, Apache-2.0, with
  the LICENSE file captured. Third-party quantizations are rejected for
  redistribution provenance unless the official repo lacks a usable quant.
- SC-2 Quantization: compare q4_k_m (primary, smallest) against q8_0 on
  the held-out help eval (§6) plus RAM/startup/tokens-per-second. Select
  the smallest quant that passes the eval bar; record both measurements.
- SC-3 Runtime: llama.cpp at a pinned build tag with published CPU
  binaries for Linux x64 AND Windows x64, MIT license captured, per-asset
  SHA-256 recorded. The runtime MUST run CPU-only with no GPU, no Python,
  and no system-wide install.
- SC-4 Comparison: bundled sidecar (llama-server, loopback, owned
  lifecycle) vs portable Ollama vs linked library. The spike justifies the
  smallest reliable Windows option on: shipped size, startup time,
  lifecycle ownership, loopback exposure, failure/restart behavior, and
  whether any system-wide install or user account is required. No
  requirement to install system-wide Ollama merely to run Mini.
- SC-5 Measurements (Linux, this VM, real inference — never synthetic):
  exact model/runtime hashes, artifact sizes, disk footprint, peak RAM,
  cold-start time to first token, steady tokens/second, and the held-out
  eval results per quant. No cross-platform performance claims.
- SC-6 Budgets: at most 2 GiB of original model assets for development
  acquisition; every download recorded with provenance + totals. No larger
  model downloads, paid services, or cloud inference.

## 3. Checkpoint A architecture

### 3.1 Mini engine (backend)

A new `mini` module in `crates/core` plus API routes in `crates/api`,
mirroring the proven Ask run-registry pattern (`ask_stream.rs`: bounded
retained runs, expiry with active cancellation before drop, cancel closes
the inference socket):

- Engine supervision: the API spawns ONE `llama-server` child with a FIXED
  argv (binary path, `-m <verified model path>`, bounded `-c` context,
  `--host 127.0.0.1`, an API-allocated loopback port, `--no-mmap` behavior
  per the pinned build's flags as measured in the spike, no GPU offload).
  No user input, model text, or config value may alter the argv except the
  verified asset paths from the pinned manifest.
- Manifest verification: before ANY execution, the engine verifies the
  model file and server binary against `mini-assets.json` (pinned
  revision, SHA-256, byte size). A mismatch, missing file, or unreadable
  manifest refuses startup with a plain-language error; nothing executes.
- Asset resolution order: explicit dev override env (development only,
  never shipped default) → Tauri resource dir → directory alongside the
  API binary. All candidates go through the same hash verification.
- Lifecycle: lazy start on first Mini use; readiness probed via the
  server's health endpoint with a bounded wait; crash detection with ONE
  bounded restart, then a plain-language failure; ownership-aware teardown
  (only the child this API process spawned, by handle; never kill by port
  or process-name scan); stop on API shutdown. No LAN listener, no
  authentication surface: loopback only, and the browser never talks to
  the engine directly — all traffic goes through the API's Mini ops.
- Bounds: context window, max output tokens, and per-run timeouts are
  fixed constants in the backend (spike-measured, §2). Runs are
  single-turn plus the bounded follow-up context (§3.3); no unbounded
  history is sent to the engine.

### 3.2 Mini ops (contracts)

New versioned DTOs + routes, generated through the existing contracts flow
(`scripts/contracts.mjs`, no drift):

- `ai/mini-status`: engine state (ready / starting / unavailable + reason,
  model id + quant, asset manifest revision). Read-only; starting the
  engine is a SEPARATE explicit action, never a side effect of status.
- `ai/mini-start`: starts a bounded Mini run (prompt ≤ 500 chars, the
  bounded follow-up context, help-pack version). Returns a run id.
  Workspace-independent: no workspace id is required, so the ops stay
  usable for a future pre-workspace Chat without a contract change. No
  workspace reads happen on this path; no Sealed data is reachable.
- `ai/mini-poll` / `ai/mini-cancel` / `ai/mini-forget`: mirror Ask's
  poll/cancel/forget semantics exactly, including partial streaming text,
  terminal states, and the cancellation hard line (no UI Cancelled event
  while backend work remains active; cancel closes the inference stream).
- The Mini inference call uses the server's OpenAI-compatible
  `/v1/chat/completions` streaming endpoint on loopback, with the same
  HTTP client shape Ask uses for OpenAI-compatible runtimes. No new
  unguarded HTTP path: the call is loopback-only, fixed endpoint, fixed
  model, bounded payload.

### 3.3 Persona, help pack, and routing

- Persona: warm, concise, practical, honest about limitations. The system
  prompt is versioned data in the repo, NOT a security boundary, and is
  labeled as prompting — never as training.
- Help pack: a small versioned pack (`mini-help-pack.json`, version 1)
  derived ONLY from checked shipping behavior (nav entries, Ask/Chat/
  Knowledge/Create/Projects/Settings capabilities, backup/restore, MCP
  app connections, provider setup, LARP/Advanced presence). Each entry
  carries the feature key it describes; a test asserts every pack key
  names a shipped view or capability present in the UI registry. The pack
  is bounded in size and embedded into the Mini system context; it never
  contains user data, keys, or file paths.
- Routing (explicit, honest separation): Chat offers TWO modes, visible in
  the UI: "ANANSI help" (Mini: greetings, general conversation, product
  guidance; works with an empty workspace; answers are labeled as Mini's
  own knowledge, never as saved sources, and carry NO citations) and "My
  knowledge" (Ask: evidence-grounded, unchanged behavior, real citations,
  insufficient-evidence preserved). The mode control names the actual
  model in use. Mini NEVER claims an action succeeded; action guidance
  names the real UI path and stops there. Mini output is never saved as
  knowledge except through the existing explicit "Save as note" action,
  which keeps its current semantics and labels the note's origin.
- Follow-up context for Mini mirrors Chat's Ask rule: last ≤3 completed
  answers only, truncated, capped; stopped/failed attempts contribute
  nothing.
- Pre-workspace Chat (design note, NOT built in A): the Mini ops are
  workspace-independent by design, so a future slice can render Chat
  before workspace creation with UI-gating changes only (nav enablement +
  a Mini-only Chat branch). Building it in A would touch the accepted
  onboarding flow; it is specified here and deferred, per "preferably" in
  the assignment.

### 3.4 White Chat redesign

A centered readable white conversation column (max-width column, calm
surfaces, ANANSI branding, no copied logos or affiliation claims):

- Clear user/assistant turns; compact composer; streaming with visible
  partial text; Stop/Retry/New conversation preserved with the existing
  epoch + run-id stale guards; the actual selected model visible at all
  times; mode control (§3.3) beside the model label.
- Automatic scroll that respects reading: auto-scroll to the newest turn
  ONLY while the user is already at (or near) the bottom; a "jump to
  latest" affordance appears when the user has scrolled up. No scroll
  hijacking during streaming.
- Keyboard/IME-safe Enter: Enter sends ONLY when not composing
  (`isComposing` / keyCode 229 guard); Shift+Enter inserts a newline.
  Focus moves predictably after send/stop/retry; visible focus styles;
  contrast meets the existing token palette on white.
- Narrow layouts (390px/320px, zero horizontal overflow, no masking),
  reduced-motion behavior (no animated streaming indicators under reduced
  motion), and accessible disclosure: citations/sources/disclosure collapse
  into `<details>` without removal; status announcements via polite live
  regions.
- Retention policy UNCHANGED (session-only, explicit Save as note, the
  existing disclosure text preserved). No persistence, no auto-memory.

## 4. Threat boundaries (TB)

- TB-1 No arbitrary process/filesystem capability reaches the paired
  browser. The browser can only invoke the versioned Mini ops; it cannot
  choose binaries, argv, paths, ports, or models.
- TB-2 No execution before verification: model + binary hashes checked
  against the pinned manifest on every engine start. Models are data.
- TB-3 Loopback-only engine exposure; no LAN listener; no unauthenticated
  endpoint. The engine binds 127.0.0.1 only.
- TB-4 No credentials anywhere near Mini: API keys never enter prompts,
  transcripts, notes, logs, backups, or exports. Mini prompts contain
  only the persona, the help pack, the bounded follow-up context, and the
  user's message. (Key-paste protection is specified in the Checkpoint C
  design; Checkpoint A adds no credential handling.)
- TB-5 Model output is never a security boundary and never authorization:
  Mini cannot approve, dispatch, provision, or mutate anything. No tool
  calls, no function calling, no generated commands.
- TB-6 Privacy: Mini help mode performs no workspace reads and no
  retrieval; Sealed data stays excluded everywhere (the Ask path is
  unchanged). No private context leaves the device on the Mini path
  (loopback only, no network).
- TB-7 Cancellation/crash/restart: bounded worker exit, accounting
  cleanup, no UI Cancelled event while backend work is active (the
  standing hard line). Engine crash surfaces as a plain-language failure
  with retry; no silent fallback to a different model or endpoint.
- TB-8 No silent installs, downloads, driver changes, or system-setting
  changes in Checkpoint A. Provisioning is Checkpoint B (design only
  here). The Mini assets ship WITH the installer (integrator); there is
  no first-launch Mini download in this design.

## 5. Packaging (specified for the Windows integrator)

- Model/runtime assets stay OUT of Git. The repo carries: the pinned
  manifest (`mini-assets.json`: per-platform asset name, revision, size,
  SHA-256, license + notice paths), the deterministic acquisition script
  (`scripts/acquire-mini-assets.mjs`: pinned URLs, hash verification,
  failure = loud refusal, no fallback mirrors), and the license/notices
  bundle (Apache-2.0 model LICENSE, MIT runtime LICENSE, plus a
  redistribution notice naming Qwen/Alibaba Cloud and the ggml authors).
- The FULL desktop installer must include the Mini assets under Tauri
  `bundle.resources` (exact config addition specified in the delivery
  handoff, applied by the integrator): resource paths for the model file,
  the Windows CPU server binary + its required DLLs, and the notices.
  A build without verified assets MUST fail loudly in the acquisition
  step, never silently ship a Mini-less installer. An optional
  lightweight installer without Mini must be separate and clearly
  labelled; it is not part of this slice.
- The current installer (`023b473c…`) and its build pipeline are
  untouched by this slice. Actual Windows packaging/launch proof is an
  explicit Windows acceptance item, not claimed from Linux.
- Asset archive: the delivery includes the pinned manifests + acquisition
  script; the model/runtime files themselves travel as a licensed
  separate asset archive OR via the deterministic acquisition script.
  An assetless source handoff is not proof the FULL installer bundles
  Mini, and is labeled as such.

## 6. Fine-tuning assessment (delivered with A)

- Baseline first: the prompt/help-pack persona (§3.3), labeled accurately
  as prompting. Quantization, renaming, system prompt, and retrieval are
  NOT retraining, and are never described as such.
- Data: a versioned synthetic training set derived ONLY from licensed
  shipping help (the help pack + public Qwen-licensed model card text
  where applicable), with a genuinely held-out evaluation split and
  baseline answers recorded BEFORE any training claim. No private user
  chats, files, keys, or customer data. Dataset license/provenance
  recorded per file.
- Eval: app-guidance accuracy, honest capability refusal, help without a
  workspace, safe setup instructions, prompt-injection resistance, and
  action/secret boundaries. Model output must never be the security
  boundary; eval failures are reported raw.
- Experiment design: a real small LoRA experiment specification (exact
  training configuration, base revision, dataset revision, hyperparameters,
  hardware requirements, adapter artifact format, before/after held-out
  comparison protocol). Train ONLY if available resources and a bounded
  experiment justify it; otherwise deliver the data/design/resource
  blocker with the resource math, keep the working prompt baseline, and
  do not stall A. The Windows integrator must compare actual packaged
  adapter/base behavior before adopting any adapter. No improvement claim
  without held-out before/after results.

## 7. Acceptance criteria — Checkpoint A

- AC-A1 Real inference: the pinned Mini model + runtime produce real
  streamed answers on Linux; exact hashes/sizes/RAM/startup/tokens-per-
  second recorded; synthetic UI tests are labeled synthetic and kept
  separate from real-model evidence.
- AC-A2 Fresh offline Mini: on a fresh profile with an empty workspace and
  no network-dependent fetch, Mini answers greetings + ANANSI help with
  streaming; no Ollama, Python, GPU, account, or API key involved.
- AC-A3 Streaming/Stop/Retry/restart: partial text streams; Stop ends
  backend work promptly with accounting cleanup; Retry re-runs; restart
  of the app recovers a working Mini (engine restarts under supervision).
- AC-A4 Routing honesty: help mode carries no citations and no saved-
  source claims; knowledge mode preserves Ask behavior exactly, including
  insufficient-evidence; the visible model label always matches the
  engine that answered.
- AC-A5 Help-pack truth: every pack entry maps to a shipped capability;
  Mini refuses or defers unshipped-capability claims; no invented
  progress, memories, or consciousness.
- AC-A6 White Chat: centered white column; narrow widths without overflow
  or masking; IME-safe Enter; scroll-respecting behavior; reduced motion;
  accessible focus/contrast/disclosure; Save as note + retention policy
  unchanged.
- AC-A7 Engine safety: hash verification refuses tampered/missing assets
  before execution; loopback-only binding verified; crash → plain-language
  failure + bounded restart; teardown kills only the owned child; no
  browser-reachable process/filesystem capability.
- AC-A8 No inference on inspect: status/hardware/configuration inspection
  performs no inference; no provisioning, download, or install happens in
  Checkpoint A.
- AC-A9 Regressions retained: full sequential battery; Advanced/LARP,
  normal/readiness/knowledge/create/provider/restore suites pass at their
  accepted levels; failures kept in the denominator with signatures.
- AC-A10 Packaging truth: manifests + acquisition script + notices in the
  delivery; assets out of Git; no claim that the source handoff alone
  proves FULL-installer bundling; Windows packaging/launch items explicit.
- AC-A11 Credentials sweep clean on the full slice diff + evidence logs.

## 8. Acceptance criteria — designs + assessment (delivered with A)

- AC-D1 Checkpoint B design: hardware inspection boundaries, honest fit
  rules, slider-to-configuration mapping, the single approved Install
  action (exact asset/version/size/destination first, progress, bounded
  retries, cancellation, interruption recovery, disk + integrity checks,
  health checks, failure preserves Mini + old selection), native-authority
  handoff truth, license/notice recording. No implementation.
- AC-D2 Checkpoint C design: conversational state machine (Mini → Local/
  Online → provider → secure credential → verified Chat), key-paste
  protection + limits, native credential-store reuse, OpenRouter-first
  adapter use, approval-bound streaming design that does NOT remove or
  circumvent the stream-start expectedTarget refusal, stale-target
  rejection, Zero-Cost Lock + unknown-cost refusals, switch-back-to-Mini
  + restart survival, fake-only development tests. No implementation, no
  real credentials, no cloud inference.
- AC-D3 Tuning assessment: versioned synthetic dataset + held-out split +
  baseline answers + eval protocol + LoRA experiment specification +
  train-or-blocker decision with resource math. No training claim without
  held-out before/after results; no stalling of A.

## 9. Checkpoint plan

1. Spike (SC-1..SC-6): acquire pinned assets, run real inference,
   measure, compare, select. Spike evidence recorded in
   `docs/handoffs/anansi-mini-spike-evidence.md`.
2. Checkpoint A implementation in small commits: contracts + Mini ops +
   engine supervision (Rust, unit-tested with a loopback fake server);
   help pack + persona; Chat routing + white redesign (UI-tested);
   E2E (fresh offline Mini with the REAL engine, streaming/Stop/Retry,
   routing honesty, layout/keyboard/IME/reduced-motion, regressions).
3. B/C designs + tuning assessment committed as design docs with their
   own AC mappings (AC-D1..D3).
4. Final sequential regression battery; credentials sweep; packaging
   (bundle ZIP + manifests + acquisition script + notices); independent
   scratch verification; delivery with the ZIP attached; STOP for
   Windows review. B/C implementation only on the accepted checkpoint
   supplied after review.
