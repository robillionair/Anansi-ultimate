# ANANSI v1 usability overhaul — Normal mode and conversational Ask: design

Status: design committed BEFORE implementation. Checkpoint 1 is implemented in
this slice; Checkpoint 2 is designed here and implemented only after Windows
review of Checkpoint 1. Baseline: published checkpoint
`94fd4f6f8353b79eb76d3712c5ff30d24afd853d`.

## 0. Problem and approach

The owner finds the current interface too complicated; this is a pilot
usability blocker. The current navigation exposes seventeen views, two buttons
that both open Projects ("Ideas & Product Forge" and "Projects"), raw
endpoint/model fields on the Ask surface, and dead disabled buttons whose
titles name milestones that have already shipped.

Approach: add a simple default surface (Normal mode) WITHOUT removing or
rebuilding the detailed tools. Mode changes the navigation list and the
landing view; it never gates a view. Every detailed view stays reachable by
direct navigation in both modes, and Advanced mode lists all of them. The
previous Choose-AI slice is incorporated as the one shared setup experience
(see §1); no second setup flow is built.

## 1. Incorporation of the Choose-AI slice

The `muse/choose-your-ai-first-launch` branch (tip `095cf0d7`, 9 commits on
this same baseline) is cherry-picked onto this branch after this design
commit, unchanged. It supplies:

- the three-choice wizard (`ChooseAi.tsx`) in onboarding step 4 and Settings;
- the local inspection flow (`LocalAiSetup.tsx`) and the verbatim-extracted
  cloud flow (`ConnectAiFlow.tsx`);
- the schema 11→12 migration (`local_ai_endpoint`/`local_ai_model`);
- Ask prefill from the saved local choice.

Checkpoint 1 reuses these pieces as-is. The wizard becomes the single
connection/setup experience, reached from onboarding, from Settings, and from
Chat/Create empty states. Any later change to setup behavior is made once, in
the shared components. The cherry-picked commits keep their original messages;
the handoff records the incorporation explicitly.

## 2. Modes

### 2.1 Mode set and default

Two modes: `normal` (default) and `advanced`. The mode is a workspace
preference, persisted in a new nullable `ui_mode` TEXT column on
`workspace_settings` (migration `0013_ui_mode.sql`, schema 12→13; see §8).
`NULL` and `'normal'` mean Normal; `'advanced'` means Advanced; any other
stored value fails closed to Normal. The mode travels with backup/restore
like other settings, because settings rows are copied whole.

`updateSettings` gains a tri-state `uiMode` preference following the exact
`localAi` precedent from the Choose-AI slice: absent = unchanged, explicit
null = clear (back to Normal), object/string = set. Invalid values are
rejected with `InvalidRequest`. Contracts are regenerated; only the intended
additions may appear.

### 2.2 Navigation

Normal mode lists exactly five entries, in this order:

1. Chat
2. My knowledge
3. Create
4. Projects
5. Settings

Advanced mode lists the current full navigation, with two corrections (see
§6.4): the duplicate "Ideas & Product Forge" button is removed (Projects is
the single entry), and "MCP" becomes "App connections (MCP)".

The Connection (pairing) view is not a Normal-mode nav entry; in Normal mode
it is reached from Settings ("Connection & pairing"). In Advanced mode it
keeps its current nav entry. The "Explore planned tools" disclosure stays
exactly as it is in both modes.

### 2.3 Switching and landing

- A mode switcher lives in Settings in both modes ("Simple view" /
  "Detailed view", plain words; the stored values stay `normal`/`advanced`).
- Switching modes preserves the selected workspace, all saved data, and all
  backend work (jobs, runs). It preserves the current view when that view is
  listed in the target mode's navigation; otherwise it lands on the target
  mode's home (Chat in Normal, Dashboard in Advanced). Ephemeral form state
  in the previous view follows today's navigation semantics: navigating away
  discards unsaved form edits, and mode switching is navigation. This is
  stated in the UI copy next to the switcher ("Switching views keeps your
  saved work. Unsaved edits on this screen are discarded, as when you move
  to another screen.").
- After onboarding completes, Normal mode lands on Chat; Advanced mode lands
  on Dashboard (today's behavior).
- Returning users keep their stored mode. A workspace created before this
  slice has `ui_mode` NULL and opens in Normal mode.
- The workspace overview card ("Your local workspace", Close workspace,
  Vault) is reachable in Normal mode from Settings ("Manage workspace");
  in Advanced mode it keeps its current reachability.

## 3. Chat (Normal-mode replacement for the Ask form)

### 3.1 Surface

A new `Chat` view (`packages/ui/src/Chat.tsx`) with:

- a conversation-style message timeline (user questions and assistant
  answers in order, newest at the bottom);
- a multiline composer (textarea, Enter sends, Shift+Enter newline, 500
  character limit matching the backend bound, visible character count);
- streaming answers: partial text appears as it arrives, using the existing
  `startAsk`/`pollAsk`/`cancelAsk`/`forgetAsk` ops and the existing 50 ms
  poll loop from `AskAnansi.tsx`;
- Stop (calls `cancelAsk`, closing the backend socket — the same bounded
  cancellation as today; stopping UI polling alone never counts as
  cancelling), Retry (re-sends the same question as a fresh run; the failed
  or stopped attempt stays visible, marked as stopped/failed), and New
  conversation (clears the timeline after the timeline's own confirmation
  state — see §3.4);
- an AI indicator above the composer naming the model in use and its
  locality, e.g. "Using llama3.2:3b — on this computer". No endpoint URL and
  no editable model tag appear on the normal chat surface. The indicator is
  a link to AI setup in Settings.
- per-answer Sources and disclosure, reusing the exact rendering of
  `AskAnansi.tsx`: the status banner, the answer, the grounded citations
  list, and the "View What ANANSI Sent (Disclosure)" disclosure (runtime,
  endpoint, model, characters, estimated tokens, routing reason, sources,
  compiled prompt). To keep the two surfaces identical, the answer,
  citations, and disclosure rendering is extracted into a shared
  `AnswerView` component used by both `AskAnansi.tsx` and `Chat.tsx`,
  following the `ConnectAiFlow` extraction precedent: move the rendering
  verbatim first, then wire Chat to it. No behavior change to Advanced Ask.
- understandable failures: the backend error text is shown with a plain
  explanation and the next step (e.g. runtime offline → "Your local AI
  did not answer. Check that it is running, or open AI setup."). Raw
  error codes are never the only message.

Keyboard access: the composer is a labelled textarea; Stop/Retry/New
conversation are real buttons; timeline updates are announced via a polite
live region for the latest answer state. Reduced motion: no animation is
added; streaming text appears without transitions, under the existing
reduced-motion handling. Narrow windows: the existing 760 px breakpoint
applies; the composer and timeline use the card layout with wrapping
actions, no fixed widths.

### 3.2 Which AI Chat uses (no hardcoded default)

Chat resolves its AI in this order, and shows the resolution in the
indicator:

1. The saved local choice from AI setup (`localAiEndpoint`/`localAiModel`
   on workspace settings), when present.
2. Otherwise, detected installed models: Chat probes discovery once on
   mount (the same `aiDiscovery` op the Local Models view already calls on
   mount) and picks the suggestion from the shared `suggestInstalledChoice`
   helper. No hardcoded model tag is used anywhere on the normal surface.
   The `qwen2.5:0.5b` / `http://127.0.0.1:11434` defaults remain only
   inside the Advanced Ask form, where they are visible and editable.
3. Otherwise (no saved choice, no detected runtime/model), Chat shows an
   empty state: "Chat needs a local AI model to answer from your
   knowledge." with actions "Set up AI" (opens the shared setup) and
   "Decide later" (leaves Chat in the empty state; the workspace stays
   fully usable).

The embedding model for retrieval is the internal default `all-minilm:22m`
(the same value the Advanced Ask form pre-fills), passed to `startAsk` and
disclosed in the manifest's routing reason. It is not user-editable on the
normal surface.

### 3.3 Local-only in Checkpoint 1 (cloud decision, recorded)

The Ask backend (`crates/core/src/ask.rs`) is loopback-only by construction:
the endpoint is validated with `parse_loopback_url`, runtime probing uses
`probe_runtime`, and generation uses raw loopback HTTP to Ollama/LM Studio.
There is no provider-routing path in Ask, and the provider dispatch
machinery (permits, budgets, disclosure records, authorization) is a
separate system used by the Create workflows.

Checkpoint 1 does NOT extend Ask to cloud providers. Building a parallel
dispatcher is forbidden by the assignment, and routing Ask through provider
dispatch (with its permit/budget/disclosure/streaming contract) is a
separate design that must not be smuggled into a usability slice. Therefore:

- Chat uses the local runtime path only, exactly like Ask today.
- The AI indicator always shows a local model and "on this computer".
- If the user configured only a cloud provider, Chat shows the empty state
  from §3.2 step 3, worded to explain that Chat answers from a local model
  while the configured provider powers Create tasks, with the setup action.
- Cloud-backed Chat is recorded as remaining work (§9) with its required
  design: route through the existing provider dispatch, reuse permits,
  budgets, disclosure, and approval machinery, and keep the grounding
  manifest truthful about what was sent where. No cloud support is promised
  in UI copy.

### 3.4 Conversation persistence, retention, deletion (explicit policy)

The policy, shown in Chat under a "How conversations are kept" disclosure
and in the delivery handoff:

- Conversations live in tab memory only. They are NOT written to disk, NOT
  included in backups, and NOT restored after restart, reload, workspace
  close, or navigation away from Chat. Closing the tab discards them.
- "New conversation" discards the current timeline immediately (the button
  label says "Start a new conversation (discards this one)"; there is no
  silent retention to confirm against, and no separate confirmation dialog
  is needed because nothing is persisted — the label itself is the
  disclosure).
- Nothing about a conversation is sent anywhere except the single Ask
  request for the current question, whose compiled prompt is disclosed per
  answer (§3.1). Conversation turns sent as context are part of that one
  request only; the backend keeps no transcript (Ask runs are transient,
  bounded to 4 retained runs, expired after 600 s, and forgotten on
  completion — unchanged).
- Saving is explicit and user-initiated: each answer has "Save as note",
  which creates a note memory (kind `note`, status Proposed, like any new
  record) titled from the question, containing the answer and its cited
  source titles. Saved notes appear in My knowledge, are backed up and
  restored with the workspace, and can ground future answers as ordinary
  user-confirmed records. Chat never creates knowledge on its own.
- Deletion of saved notes follows the existing memory lifecycle (archive is
  reversible; there is no hard-delete UI). Retention of saved notes is the
  workspace's retention: they persist until the user archives them.
- A future persisted-conversation store is NOT built in this slice. If the
  owner wants it, it needs its own design (storage, retention, deletion,
  backup/restore, privacy) — recorded in §9.

The verification journey (§7) proves the restart behavior: after restart,
the timeline is empty and the saved note is present in My knowledge.

### 3.5 Follow-up context (real multi-turn support)

Displaying old messages is not multi-turn support. Each Chat send includes
bounded prior-turn context in the Ask request, and the backend uses it.

Backend change (`AskRequest`, contracts-regenerated):

- New optional field `conversationContext: Vec<ConversationTurn>`,
  `#[serde(default)]`, where `ConversationTurn { question: String, answer:
  String }` (camelCase, deny_unknown_fields). Absent = today's behavior
  exactly. Advanced Ask never sends it.
- Bounds, enforced in `ask_anansi_controlled` with `InvalidRequest` on
  violation: at most 3 turns; each question at most 500 characters (the
  existing question bound); each answer truncated server-side to 600
  characters (truncation, not rejection — answers are model output, and
  rejecting a follow-up because a prior answer was long would be wrong);
  total context at most 2,000 characters after truncation. The `start_ask`
  prompt bound is unchanged (it bounds `prompt` only).
- Use: after context compilation, the turns are appended to the compiled
  prompt as a clearly delimited section:

  ```
  Earlier in this conversation (not evidence; do not cite):
  Q: <question>
  A: <answer, truncated>
  ...
  ```

  The section is appended in `ask.rs` after compilation, NOT inside the
  shared context compiler (which is also used by the explicit context
  application command). The section is included in the manifest's
  `character_count`/`estimated_tokens` and visible in the disclosed
  compiled prompt, so the distinction between conversation content and
  saved evidence is inspectable.
- Grounding is preserved: retrieval uses the CURRENT question only (the
  retrieval query is unchanged); citations come only from compiled
  evidence; the insufficient-evidence rule is unchanged (no citations for
  the current question → `insufficientEvidence`, even with conversation
  context — the model never answers from conversation alone); the
  conversation section is labelled "not evidence; do not cite" in the
  prompt itself.
- Relevance is by recency bounding (last 3 turns, most recent last), stated
  honestly: no semantic selection of turns is claimed.

Frontend: Chat sends the last 3 completed turns (question + final answer
text; stopped/failed attempts send nothing for that turn — a stopped
attempt has no answer to carry forward). Retry sends the same context the
original send used (the failed attempt contributes no turn).

### 3.6 Stale responses

Each send carries an epoch (the existing `cancelled`/`active` ref pattern
from `AskAnansi.tsx`, extended with a monotonically increasing run epoch):
poll responses for a superseded run are ignored; Stop cancels the backend
run and marks the attempt stopped; a late completion after Stop is never
rendered as an answer. The probe-generation guard precedent from the
Choose-AI slice (`createProbeGuard`) is followed in spirit: only the
current run may write to the timeline.

## 4. My knowledge

A new `Knowledge` hub view (`packages/ui/src/Knowledge.tsx`), the single
Normal-mode entry for documents, notes, and saved memories:

- One screen showing what is saved: counts and recent items for documents
  (kind `document`), notes (kind `note`), and memories (kind `memory`),
  loaded via the existing `listMemories` op with kind filters. Each item
  shows its title, kind, privacy label, and project association when the
  record carries one.
- "Available to future answers" explanation, in plain words and truthful
  to the compiler: Chat answers draw on saved documents, notes, memories,
  and records across the whole workspace; Sealed records are never sent
  (fail-closed exclusion in the compiler); project labels are shown for
  provenance, and nothing crosses workspace boundaries (every op is
  workspace-scoped). The hub states: "Chat does not automatically create
  knowledge. Only what you save here — or explicitly save from Chat — can
  be used as evidence."
- Entry actions: "Add a document" (navigates to the Documents view),
  "Write a note" / "Write a memory" (navigate to the Notes/Memory views),
  and per-item "Open" actions navigating to the detail view. Detail views
  are reachable by navigation in both modes (see §2.2); the hub is the
  understandable front door, not a replacement editor. The hub does not
  duplicate the Memory editor, lifecycle actions, or the Documents import
  flow.
- Empty states name the next step ("No documents yet. Add a document to
  make its contents available to Chat answers.").

## 5. Create

A new `Create` hub view (`packages/ui/src/Create.tsx`) presenting four
plain-language tasks, each with a short explanation and the advanced
product name as a secondary label:

1. "Develop an idea" — "Turn a topic into a set of evaluated product
   concepts for a project." (Ideas)
2. "Combine ideas" — "Blend concepts, memories, and sources into new
   combinations and test whether they hold together." (LEXI-COLLIDER)
3. "Explore customer reactions" — "See how different kinds of customers
   might respond to an idea before you build it." (SwarmTank)
4. "Prepare a prototype" — "Turn an approved concept into a reviewable
   source package and export. Code is never run here." (Product Forge)

Behavior:

- Every entry opens a useful starting screen: the hub routes into the
  Projects view with the project opened and the matching section focused,
  extending the existing `focusProjectId`/`focusSection` mechanism with
  sections `ideas`, `swarm`, and `forge` (headings `project-ideas-heading`,
  `project-swarmtank-heading`, `project-artifacts-heading` already exist;
  `walk` and `collider` are unchanged). The Dashboard's `onOpenProject`
  type extends the same way.
- When a project is required (all four tasks are project-scoped), the hub
  first offers "Choose project" (list from `listMemories` kind `project`)
  and "Create project" (inline name form creating via the same
  `createMemory` kind-`project` path the Projects view uses, with the
  same validation; on success the hub continues into the chosen task with
  the new project). No task silently picks a project.
- Prerequisites are explained with an actionable next step, before the
  user reaches a dead end:
  - No provider configured (checked via the existing `providersStatus`
    op): the task card states "Needs a connected AI provider" with a
    "Set up AI" action opening the shared setup. The section itself keeps
    its existing gates (Zero-Cost Lock, permits, budgets, approval); the
    hub never bypasses them.
  - No project: the Choose/Create step above.
  - Missing source material (e.g. Collider with no memories selected):
    the section's existing guidance applies; the hub links to My
    knowledge for adding material.
- Immutable artifacts, approval gates, and existing workflow semantics
  are untouched: the hub only routes; all generation, review, revision,
  and export behavior stays in the existing Projects/Forge/Collider/
  SwarmTank components.
- The hub never shows an enabled button that silently does nothing: every
  action either navigates, creates, or explains why it cannot proceed
  (disabled only with a truthful reason in the label or adjacent text).

## 6. Navigation fixes, MCP, and dead buttons

### 6.1 "Ideas & Product Forge" fix

The CREATE-group button labelled "Ideas & Product Forge" navigates to the
same `projects` view as the WORK-group "Projects" button. It is removed
from `Navigation.tsx` in both modes. The Create hub (Normal) and the
Projects entry (Advanced) are the honest entries. No other nav behavior
changes.

### 6.2 App connections (MCP)

In Advanced mode the nav entry becomes "App connections (MCP)" and the
view heading becomes "App connections". The `McpView` intro gains a
purpose sentence: "App connections let ANANSI talk to other programs on
this computer that speak the MCP protocol — for example, to read data from
a tool you already use." The existing approval-per-call copy stays
verbatim. Only implemented capabilities are shown (server registration,
probing, tools/prompts/resources discovery, per-call authorization, call
history) — the view already does this; the change is the name, the purpose
sentence, and an audit pass over the register form and dialogs removing
any arbitrary-app-control wording if found (none is expected; the audit
result is recorded in the handoff). No automatic tool execution is added
or implied: the authorization dialog and per-call approval stay exactly
as they are.

### 6.3 Stale disabled buttons in ConceptCard

`ConceptCard` (Projects evaluation view) carries two disabled buttons with
stale milestone titles: "Send to Collider" ("The Lexi-Collider arrives in
M8" — M8 shipped) and "Start Building" ("Product projects arrive with the
Build milestone (M9)" — M9 closed). No direct concept-to-Collider or
concept-to-Forge action exists in that card. Both buttons are REMOVED;
the Create hub's "Combine ideas" and "Prepare a prototype" entries are
the honest routes to those workflows. The disabled "Compare" button is
KEPT: its hint is truthful and actionable ("Save the idea set as an
artifact to compare and evaluate it." / "Use Compare & evaluate below").

### 6.4 Settings additions

Settings gains, in both modes: the mode switcher (§2.3), the shared AI
setup entry (§1, from the cherry-picked slice), "Manage workspace"
(navigates to the workspace overview card), and "Connection & pairing"
(navigates to the Connection view). The existing intent and motion forms
are unchanged.

## 7. Verification plan (Checkpoint 1)

E2E (Playwright, synthetic data, fake loopback runtime, one spec per
lease invocation, following the established harness):

- `normal-journey.spec.ts`: fresh start → onboarding → choose AI (fake
  runtime, detected model, no hardcoded default asserted) → Chat: ask a
  grounded question → follow-up using conversation context (fake runtime
  echoes the compiled prompt; assert the prior turn appears in the
  "Earlier in this conversation" section AND citations come from evidence
  only) → Stop a slow generation (fake runtime delays; assert cancel
  reaches the backend and no late answer renders) → Retry → Save as note
  → add a document (TXT, synthetic) → find it in My knowledge → start a
  guided creation task (Create hub → Choose project → lands on the Ideas
  section with the project open; provider-gated run is NOT executed —
  assert the prerequisite explanation, not a generation) → save/reopen →
  restart (API restart) → timeline empty per policy, saved note present,
  mode preserved.
- `normal-empty-states.spec.ts`: no provider/no project/no model states;
  mode switching preserves workspace + data; narrow viewport (700 px)
  renders Chat/Knowledge/Create without horizontal overflow; keyboard-only
  path (Tab to composer, type, Enter sends); reduced-motion setting
  leaves the timeline usable.
- Regressions: existing suites (cargo lib, contracts check, tsc, UI
  suite, node suite, docs validation) plus the approval/privacy/
  Zero-Cost-Lock e2e specs (connect-ai, pilot-journey, ask_anansi,
  choose-ai) re-run unmodified where they still apply; Ask advanced
  behavior unchanged (same spec, same assertions).

Unit/integration tests (with every new behavior):

- Rust: `conversationContext` bounds (3-turn cap, question bound,
  answer truncation, total cap, invalid → InvalidRequest); compiled
  prompt contains the delimited section; manifest counts include it;
  retrieval/citations unchanged with context present;
  insufficient-evidence unchanged with context present; `ui_mode`
  migration + tri-state updateSettings + invalid-value rejection;
  restore validation for schema 13 (new group, staging migrators).
- UI: mode navigation lists (Normal 5, Advanced full, no duplicate
  Projects entry); Chat resolution order (saved choice > detected >
  empty state) with fixtures; follow-up context assembly (last 3
  completed turns, stopped attempts excluded); stale-run epoch guard;
  Create hub routing + prerequisite copy; Knowledge hub counts/copy;
  MCP rename labels.

No real-model quality is claimed: the fake runtime returns canned text;
tests assert plumbing, grounding boundaries, and disclosure, not answer
quality. No Windows/native evidence is claimed from Linux.

## 8. Storage changes (complete list)

1. Cherry-picked: migration `0012_local_ai.sql` (schema 11→12) — from the
   Choose-AI slice, unchanged.
2. New: migration `0013_ui_mode.sql` adding nullable `ui_mode` TEXT to
   `workspace_settings`; `CURRENT_SCHEMA` bumped to 13; `SCHEMA_12`
   frozen const added; restore validation gains the `core13` group and
   staging migrators (11→12→13 chain); vault version allow-lists extended
   to 13; `WorkspaceSettings` gains `ui_mode: Option<String>`;
   `updateSettings` gains the tri-state `uiMode` preference. The
   schema-group difference test is extended to pin 12→13 (only the
   lineage key and the new column may differ).
3. No other schema, contract, or storage changes. No conversation store
   is created (§3.4). No MCP/provider storage changes.

## 9. Remaining work (stated plainly, not built here)

- Checkpoint 2 implementation: "Remember this" + reviewable memory
  suggestions (designed in §10).
- Cloud-backed Chat: provider-dispatch routing for Ask (§3.3).
- Persisted conversations (opt-in store with retention/deletion design).
- Automatic runtime/model installation (separate approved design; the
  manual path from the Choose-AI slice stands).
- Any new workflow capability in Ideas/Collider/SwarmTank/Forge: out of
  scope; the hub only routes.

## 10. CHECKPOINT 2 DESIGN — Reviewable chat memory (design only, no code)

Implemented only after Windows review of Checkpoint 1. This section is
the design the owner reviews; no behavior in Checkpoint 1 depends on it.

### 10.1 Four separated categories

1. **Transcripts** — the raw question/answer exchange. Session-only by
   default (§3.4). Checkpoint 2 may add OPT-IN transcript retention:
   off by default, enabled per workspace with explicit consent, stored
   in workspace storage (plaintext, like everything else), with a
   user-chosen retention limit (number of conversations or days) and
   per-conversation + clear-all deletion. Transcripts are NEVER
   grounding evidence and NEVER shown as knowledge.
2. **User-confirmed facts** — records the user authored or explicitly
   confirmed, with status Confirmed/Durable in the existing memory
   lifecycle. Provenance: author = user, source = the record itself.
   These ground answers.
3. **Preferences** — workspace settings the user set deliberately (mode,
   intent, motion, AI choice). Stored as settings, not as memories.
   Never inferred silently.
4. **Model suggestions** — candidate facts the model proposes ("Remember
   this?"), stored as Proposed records with `generatorModel` set and a
   "suggested" marker, pending user review. Suggestions NEVER ground
   answers, NEVER appear in My knowledge as confirmed facts, and are
   visually separated in a review queue until the user confirms, edits,
   or discards them. Promoting a suggestion creates a new revision with
   user authorship and the suggestion's provenance retained in history;
   the suggestion itself is never silently rewritten into a fact.

"Remembering" in this design means storing and retrieving records. It
does NOT mean training model weights, fine-tuning, or changing any model.
That sentence appears in the UI copy.

### 10.2 "Remember this" and suggestions

- "Remember this" is an explicit per-answer (or per-selection) action in
  Chat. It opens a review card pre-filled with the proposed fact text;
  the user edits, confirms (creates a Proposed record, then the normal
  lifecycle confirmation), or discards. Nothing is stored by clicking
  "Remember this" alone — confirmation in the review card is the write.
- Automatic remembering is OPT-IN and off by default: a per-workspace
  setting, enabled only with explicit consent, under which the model may
  PROPOSE suggestions after answers (suggestions still require review;
  "automatic" covers proposing, never storing as fact). The setting
  states what is proposed from (the current conversation only), and can
  be turned off at any time; turning it off stops new proposals and
  leaves existing queued suggestions untouched for review.
- Suggestions carry provenance: the conversation turn they came from
  (question + answer excerpt), the model tag, the timestamp, and the
  project scope active at the time (or workspace scope when none).
  Provenance is shown in the review queue and retained in the record
  history after promotion.

### 10.3 Deduplication, corrections, conflicts

- Deduplication: before a suggestion enters the queue, exact-duplicate
  text against existing records and queued suggestions is suppressed
  (the existing record is linked instead). Near-duplicates are NOT
  auto-merged; the queue shows "Similar to: <existing title>" and the
  user decides.
- Corrections: correcting a fact creates a new revision (existing
  lifecycle); the prior revision stays readable. A suggestion that
  corrects an existing fact is presented as a correction with both texts
  shown; confirming applies it as a revision, never as a silent
  overwrite.
- Conflicting facts: when a suggestion contradicts an existing confirmed
  fact (same subject, different value — detected only by the explicit
  correction flow, never by silent inference), both are shown side by
  side in the queue; the user keeps one, keeps both (with a note), or
  discards the suggestion. No automatic resolution.

### 10.4 Scope, retention, export/restore, forgetting

- Project scope: suggestions inherit the project active in Chat at
  proposal time (Chat gains an optional project context picker in
  Checkpoint 2; until then, suggestions are workspace-scoped). A
  suggestion's scope is shown in the queue and can be changed at review
  time. Grounding scope stays workspace-wide (§4) unless a future design
  changes it explicitly.
- Retention: queued suggestions persist until reviewed (no auto-expiry);
  the user may set a queue retention limit (days) after which unreviewed
  suggestions are discarded (with the discard recorded in the queue
  history, not silent). Confirmed facts follow the memory lifecycle.
  Opt-in transcripts follow §10.1(1).
- Export/restore: suggestions export with their Proposed status, marker,
  and provenance intact; restore preserves status (a restored suggestion
  is still a suggestion, never a fact). Backup/restore of transcripts
  follows the opt-in retention setting; session-only transcripts are
  never in backups.
- Forgetting: "Forget this" on a suggestion removes it from the queue
  (recorded as discarded). "Forget this" on a confirmed fact follows the
  memory lifecycle (archive; expiry hides without deleting). Forgetting
  removes the record from future grounding; it does not rewrite history
  or delete other records that cited it. A workspace-level "Forget all
  suggestions" clears the queue with confirmation.

### 10.5 Checkpoint 2 acceptance criteria (for the later slice)

- AC-M1: the four categories are stored, displayed, and labelled
  separately; no UI surface mixes them.
- AC-M2: "Remember this" stores nothing before review-card confirmation.
- AC-M3: opt-in automatic remembering defaults off; enabling requires
  explicit consent; proposals never become facts without review.
- AC-M4: provenance (turn, model, time, scope) is shown for every
  suggestion and retained after promotion.
- AC-M5: exact duplicates suppressed with a link; near-duplicates shown
  with a similarity note; no auto-merge.
- AC-M6: corrections create revisions; conflicts show both texts; no
  silent overwrite or auto-resolution.
- AC-M7: retention, export/restore, and forgetting behave as specified
  in §10.4, verified by tests including a backup/restore round-trip
  that preserves suggestion status.
- AC-M8: UI copy states remembering is not model training; no surface
  claims otherwise.

## 11. Acceptance criteria — Checkpoint 1

- AC-U1: Normal mode is the default; its navigation lists exactly Chat,
  My knowledge, Create, Projects, Settings, in that order. Advanced
  mode lists the full navigation with the duplicate Projects entry
  removed and MCP renamed to "App connections (MCP)".
- AC-U2: the mode persists per workspace (schema 13), survives restart
  and backup/restore, and fails closed to Normal on invalid values.
- AC-U3: mode switching preserves workspace, saved data, and backend
  work; the landing rules of §2.3 hold; the switcher's disclosure copy
  is present.
- AC-U4: Chat renders a timeline + multiline composer; streaming, Stop,
  Retry, and New conversation behave as specified in §3.1/§3.6; stale
  responses never render.
- AC-U5: the AI indicator names the model and locality, links to setup,
  and no endpoint/model-tag field exists on the normal chat surface.
- AC-U6: Chat resolves its AI saved-choice → detected-installed → empty
  state (§3.2); no hardcoded default is used on the normal surface.
- AC-U7: every answer shows sources and disclosure identical in content
  to Advanced Ask (shared `AnswerView`); conversation content and saved
  evidence are distinguished in the compiled prompt and disclosure.
- AC-U8: follow-ups send bounded conversation context (≤3 turns, per-turn
  and total caps); retrieval and citations use the current question's
  evidence only; insufficient-evidence behavior is unchanged.
- AC-U9: the §3.4 persistence policy holds: no transcript is stored;
  restart empties the timeline; "Save as note" creates a Proposed note
  that appears in My knowledge and survives restart.
- AC-U10: Create presents the four plain-language tasks with secondary
  advanced labels; every entry opens a useful starting screen; project
  Choose/Create is explicit; missing provider/project/source
  prerequisites explain the next step; no enabled dead buttons.
- AC-U11: the duplicate "Ideas & Product Forge" nav button is gone; the
  two stale ConceptCard buttons are removed; Compare keeps its truthful
  hint.
- AC-U12: My knowledge shows documents/notes/memories with provenance
  and project labels, states what grounds answers truthfully (including
  the Sealed exclusion), and does not claim chat creates knowledge.
- AC-U13: App connections (MCP) shows only implemented capabilities,
  explains its purpose, keeps per-call authorization, and makes no
  arbitrary-control or automatic-execution promise.
- AC-U14: the shared setup experience is the ONLY setup flow (no second
  flow is built); onboarding, Settings, Chat, and Create all route to
  it; Zero-Cost Lock, approval, privacy, and recovery regressions pass.
- AC-U15: the normal journey of §7 passes end to end on synthetic data
  with a fake provider; empty states, cancellation, stale responses,
  mode switching, keyboard access, reduced motion, and narrow windows
  are covered; no real-model quality or Windows/native acceptance is
  claimed.
- AC-U16: Chat is local-only in Checkpoint 1 (§3.3); no UI copy promises
  cloud-backed chat; cloud-backed chat is recorded as remaining work.

## 12. Out of scope (explicit)

- Checkpoint 2 implementation (§10 is design only).
- Cloud-backed Chat (§3.3), persisted conversations (§3.4), automatic
  installation (§9).
- New Ideas/Collider/SwarmTank/Forge capabilities; workflow semantics,
  approval gates, and immutable artifacts are preserved, not extended.
- MASTER_SPEC, BUILD_STATUS, README, and Antigravity-owned files: not
  edited. No pushes, publication, installer promotion, or
  Antigravity-worktree changes.
