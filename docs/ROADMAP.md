# ANANSI Ultimate — Approved Development Roadmap

## Current Development Status & Baseline (2026-11-09)

- **Baseline Tip**: `bf0291670e67a5982b919026abde6ae9b360f2bf` on branch `codex/windows-preview-acceptance-closure`.
- **Authoritative Status Ledger**: [docs/evidence/project-status-ledger-2026-11-05.md](evidence/project-status-ledger-2026-11-05.md) and [docs/reviews/owner-manual-security-checklist.md](reviews/owner-manual-security-checklist.md).
- **Milestones Complete**: M0 (Foundation), M1 (Desktop & Web Shell), M2 (Local Memory OS automated boundaries & recovery), M6 (Opportunity Engine), M7 (Product Forge native preview review loop & data export), M8 (LEXI-COLLIDER local context, 3D visualization and WebView2 file-input handling), M9 (SwarmTank 3D v2), M10 (SOMNIA), M11 (GHOST-PROMPT), M12 (Product Lifecycle Guided Walk & Launch Studio), HOME (Command Dashboard), LARP Mode (9 observatory scenes, animated portrait relief, telemetry bus).
- **Milestones In Progress / Open Gates**:
  - **M13 (Integrations & MCP)**: Model Context Protocol (MCP) Integration Slices 1–5 verified on Windows NTFS. Local document ingestion foundation (TXT, Markdown, bounded PDF text extraction with page-aware search & citations) verified on Windows (AN-025). Broad external connectors and OCR remain planned.
  - **M2/M5 Owner Security Boundary**: Automated cryptography and provider dispatch verified; real OS Credential Manager and interactive Win32 CredUI prompts reserved for manual owner verification ([docs/reviews/owner-manual-security-checklist.md](reviews/owner-manual-security-checklist.md)).
  - **M7 Execution Sandbox (§32 / AN-032)**: Generated software execution remains strictly disabled; source packages exported as data only.
  - **M15 (Release Tooling)**: Windows release test harness qualified; production code signing and EV certificates remain open.
- **Milestone Scheduled Next**: M14 (macOS & ANANSI Core Appliance).

Historical authorization and roadmap planning records follow intact below:

Current Owner authorization (2026-10-20): complete remaining M2–M4 application integration and local acceptance in the [integration checkout](handoffs/M2-M4-integration-owner.md). Historical scheduling exceptions below are superseded within this scope. M2–M4 are incomplete; [M5 readiness](evidence/M5-READINESS.md) is pending. Remote publication/certification and independent audit remain explicitly deferred, never passed. Do not implement M5 in this task.

Scheduling exception, 2026-10-19: the user explicitly authorized independent next-phase work while awaiting audit feedback. [M3.1 title search](../plans/03-search-and-ollama.md) may proceed on verified M2.1–M2.5 record/transport contracts without a persistent plaintext index or inference. Earlier stop-before-M3 wording is superseded only for that slice. M2.6/G1, M2.7 and M2.8 remain incomplete; no milestone tag or full Memory OS/search completion is implied. ADR-0024 records the boundaries. M3.2 body indexing, local runtime and Ask slices retain separate design/privacy gates.

Approved planning baseline: user reconciliation instruction, 2026-10-16. Product scope remains [MASTER_SPEC.md](MASTER_SPEC.md); its section 82 numbering is retained. M0 and M1 development desktop/browser foundation are verified complete; see [build status](BUILD_STATUS.md) and [M1.5 evidence](evidence/M1-5.md). The user accepted the [detailed Memory OS plan](../plans/02-memory-system.md). M2.1 local memory create/read/revise/history now has actual native/browser [evidence](evidence/M2-1.md); full Memory OS remains in progress. M2.2 notes/lifecycle is verified with [evidence](evidence/M2-2.md); M2.3 entities/relationships and acceptance repair at 5b83338 are verified with [evidence](evidence/M2-3.md); M2.4 jobs/export local acceptance passed at 8f7ff87 with [verification evidence](evidence/M2-4.md); M2.5 local acceptance passed at cfc28af with [verification evidence](evidence/M2-5.md), including catalog snapshots, scheduling, saved-file recovery and native/browser workflows. Exact CI/publication/source recovery are resolved in its permanent ledger. M2.5 publication and all three CI jobs are verified. [M2.6 reconciliation](../plans/M2-vault-security.md) preserves user approval and records adopted corrections G2–G4 and open audit gate G1; stop before M2.7. M2 remains incomplete. Later milestone plans remain tracked design tasks.

| Milestone | Scope retained | Plan |
|---|---|---|
| M0 — Source protection and recovery | Repository integrity, CI, lockfile, local and remote source recovery, shared architecture preparation | [PHASE-000-foundation.md](../plans/PHASE-000-foundation.md) |
| M1 — Windows desktop .exe and web UI foundation | Tauri 2, React, shared contracts/UI, SQLite migrations, local workspace, navigation, settings, browser API boundary; development NSIS .exe | [PHASE-001-runnable-shell.md](../plans/PHASE-001-runnable-shell.md) |
| M2 — Memory OS | Memory lifecycle, notes, projects, tasks, people, organizations, decisions, events, documents, relationships, Markdown, backups and restore | [02-memory-system.md](../plans/02-memory-system.md) |
| M3 — Search and local AI | FTS5, authorized local runtimes/hardware detection, Ask ANANSI, streaming, cancellation, grounded citations; minimum context/privacy/cost enforcement | [03-search-and-ollama.md](../plans/03-search-and-ollama.md) |
| M4 — Semantic intelligence | Embedding evaluation, vector/hybrid retrieval, reranking, complete Context Compiler and disclosure manifest; Big Brain tracked design | [PHASE-004-semantic-intelligence.md](../plans/PHASE-004-semantic-intelligence.md) |
| M5 — AI Matrix and OAuth | Official provider verification, OAuth/API keys, vaults, routing, quotas, Zero-Cost Lock, custom/enterprise endpoints | [04-ai-matrix.md](../plans/04-ai-matrix.md) |
| M6 — Innovation Studio foundation | Opportunity Engine, 5–10 ideas, scoring, universal product projects and versioned artifact registry | [PHASE-006-innovation-studio.md](../plans/PHASE-006-innovation-studio.md) |
| M7 — Product Forge | One approved sandboxed application template first; specs, repository, generation, tests/build, preview, revision, export; remaining product types tracked | [05-product-forge.md](../plans/05-product-forge.md) |
| M8 — LEXI-COLLIDER | Six-stage pipeline, versioned outputs, approved Forge transfer, real-state 3D and accessible alternative | [06-lexi-collider.md](../plans/06-lexi-collider.md) |
| M9 — SwarmTank 3D | Synthetic personas, seeded decisions, sensitivity controls, reports, accessible 2D/3D, approved product improvement loop | [07-swarmtank.md](../plans/07-swarmtank.md) |
| M10 — SOMNIA | Isolated redacted replay, nightmares, baseline/candidate/held-out tests, recoverable proposals, consented scheduling | [08-somnia.md](../plans/08-somnia.md) |
| M11 — GHOST-PROMPT | Off-by-default editor consent, bounded in-memory revisions, approved comparisons, deletion verification, accessible 2D/3D | [09-ghost-prompt.md](../plans/09-ghost-prompt.md) |
| M12 — Integrated product lifecycle and Launch Studio | Discover-to-launch guided project flow, version sharing/rollback, Launch Studio deliverables and explicit publishing approval | [PHASE-012-product-lifecycle.md](../plans/PHASE-012-product-lifecycle.md) |
| M13 — MCP and integrations | All specified document formats, local OCR/transcription where possible, resumable jobs, connectors, authenticated MCP client/server | [PHASE-013-integrations.md](../plans/PHASE-013-integrations.md) |
| M14 — macOS and ANANSI Core | Native Apple Silicon, Keychain, MLX where supported, authenticated pairing/headless operation; enterprise isolation design gate | [PHASE-014-core-and-macos.md](../plans/PHASE-014-core-and-macos.md) |
| M15 — Security, performance and release certification | Signed Windows/macOS installers and updates, browser release, security/accessibility/performance/recovery tests, complete workflow certification | [10-release.md](../plans/10-release.md) |

Dependencies follow section 82: each milestone requires the preceding foundation and its relevant verified contracts. Privacy, permissions, provenance, accessibility, cost limits, recovery and export apply when each feature is introduced; M15 certifies them rather than delaying enforcement. M3 must implement minimum context and spending checks before inference even though full Context Compiler and AI Matrix arrive in M4/M5. M6 introduces durable job/artifact contracts; earlier asynchronous operations require their own recoverable job slice from M2/M3.

M1 includes a buildable/installable development Windows NSIS `.exe` and working browser foundation. It does not satisfy signed production release, updates or clean-machine certification, retained in M15. M1 also includes SQLite/workspace foundations from section 82, not merely a navigation mockup.

## Windows v1 pilot usability

[Easier AI provider onboarding](../plans/v1-provider-onboarding.md) tracks an API-key setup flow that preserves existing provider connections. The separate ChatGPT sign-in and Codex path depends on verified OpenAI eligibility and account authorization.

## Decisions — verification-first work surface (owner direction, 2027-01-01)

Owner authorization (2027-01-01): ANANSI gains a **Decisions** surface so delegated work is audited and decided by people, instead of reviewed only inside chat. The same surface serves an enterprise audit team (ANANSI does the work; a small number of people audit and decide) and a single builder/operator.

- **Decisions tab** · A sidebar entry with a pending-count badge, present in normal and advanced navigation, so anything needing a human decision is visible at a glance and clears as decisions are made.
- **Calm decision card** · One card at a time, problem first in plain language, choices spelled out by end result ("Then: ..."), the team's suggestion marked, and technical detail (evidence, checks, hashes, records) tucked behind "See the details behind this". Consequential choices keep a deliberate confirm pause; Undo, Decide later, and a calm All-clear state are part of the flow. Destructive or paid actions deep-link to their existing full-friction authorization cards; the queue never weakens them to one tap.
- **Simple / Detailed / Ultra** · Simple is the default view (owner direction: about 90% of use); Detailed opens evidence and the decision log; Ultra adds the advanced grouped navigation and each card's record line. Depth is available on demand, never forced.
- **Slice 1 — Decisions queue (UNVERIFIED)** · Built on branch `muse/decisions-slice1`, tip `a87d16fd119dd5f80cf8bee199e63233c9ce6f91`, with its README and acceptance criteria in `unverified/decisions-slice1/README.md` on that branch. Linux evidence at the final tree: TypeScript 0 errors, UI tests 410/410, production web build succeeds. **Windows verification and owner acceptance are outstanding; Slice 1 is not merged and must not merge to `master` until those gates pass.** Proposed memories are wired as real cards that deep-link to Memory's existing consent lifecycle; four cards from real past deliveries are labelled Demo and decide only in local in-tab state.
- **Slice 2 — Work Item and independent verifier (UNVERIFIED, owner-accepted 2027-01-01)** · Built on branch `muse/decisions-slice2`, tip `2cdce8fb9c1739b4f914aa8d732a8ea033d4571d`, README in `unverified/decisions-slice2/README.md` on that branch. Delegated work becomes a tracked object (outcome, permissions, budget, status, claims, evidence, hash, declared scope), and a deterministic checker independent of the acting agent verifies evidence links, hash match, test evidence, scope, budget, and provenance before a card reaches the human; any failure is amber and named, never presented clean. Linux evidence: TypeScript 0 errors, UI tests 415/415, injected-error fixtures (wrong hash, missing evidence, failing tests, scope creep, over-budget, missing provenance) all caught. **Owner accepted 2027-01-01. Windows verification outstanding; not merged and must not merge to `master` until the Windows gate passes.**
- **Slice 3 — Cloud task packet and local custody (UNVERIFIED, owner-accepted 2027-01-01)** · Built on branch `muse/decisions-slice3`, tip `f9819daf2688bd3a98c111b24b536311417ecbff`, README in `unverified/decisions-slice3/README.md` on that branch. Packet preview shows what leaves, what stays, destination, purpose, and expiry; a deterministic checker blocks secrets (red) and PII (amber) as never-send without echoing raw values, and answers return as proposals verified locally, executing nothing directly. No real cloud call, paid inference, or credential was used; fixtures are synthetic and labelled Demo. Linux evidence: TypeScript 0 errors, UI tests 424/424, injected fake secret blocked with approval disabled. **Owner accepted 2027-01-01. Windows verification outstanding; not merged and must not merge to `master` until the Windows gate passes.**
- **Slice 4 — Policies and audit sampling (UNVERIFIED, owner-accepted 2027-01-01)** · Built on branch `muse/decisions-slice4`, tip `7e956e06e402b71ef6c5dc93e65817324f4ed620`, README in `unverified/decisions-slice4/README.md` on that branch. Autonomous, supervised, and approval-required modes per work type, with blast radius overriding policy (high always asks, amber never autonomous); batch approval is low-risk only with high-blast work blocked out by test, seeded audit sampling is reproducible, and aggregate health shows in Detailed/Ultra. Policy edits are in-tab only, not yet persisted or enforced in core. Linux evidence: TypeScript 0 errors, UI tests 432/432. **Owner accepted 2027-01-01. Windows verification outstanding; not merged and must not merge to `master` until the Windows gate passes.**
- **Connect your AI — subscription routes (planned)** · Bring the AI subscription already paid for, where the provider officially allows it: ChatGPT through Sign in with ChatGPT, Grok through the xAI sign-in, Claude through the official unmodified Claude Code with the user's own login, and Gemini through an API key; local models and OpenRouter remain supported. Subscription limits are the provider's and are shared with that provider's own apps; enterprise deployments retain API/enterprise-contract routes. No provider route is claimed available until its eligibility and terms are verified for ANANSI.
- **ANANSI Mini gatekeeper setup (UNVERIFIED, owner-accepted 2027-01-01)** · Built on branch `muse/mini-gatekeeper`, tip `bd161f155e8daecea8d8a692ca37c4ddb9d57f68`, README in `unverified/mini-gatekeeper/README.md` on that branch. Audit findings: the existing local-AI setup scan was manual-click only with no automatic scan, no Mini/bigger/Ultimate model tiers, and dead-end manual-install instructions when no runtime was found; there was no setup conversation, no permission broker, and no gatekeeper explanation layer. The slice adds deterministic tier recommendation by RAM/CPU (with graceful too-small and unknown-hardware paths), a setup conversation with default-deny, revocable files/cloud/computer permission cards, and Mini as the plain-language explanation layer on Decisions verdicts. Gatekeeping decisions remain in deterministic local policy; Mini explains, it does not judge. Mini voice is a template stub, permissions are in-tab only and not yet persisted or enforced in core, and nothing was downloaded or installed. Linux evidence: TypeScript 0 errors, UI tests 438/438, production web build succeeds. **Owner accepted 2027-01-01. Windows verification outstanding; not merged and must not merge to `master` until the Windows gate passes.**

Status honesty for this section: Slices 1–4 and the Mini gatekeeper slice are built on their branches and **unverified**; Slices 2–4 and Mini gatekeeper are **owner-accepted (2027-01-01)**, which is design acceptance, not verification. **Windows verification is outstanding for all five, and none merges to `master` until the Windows gate passes.** Subscription routes are **planned**, not implemented or verified. Nothing in this section marks a requirement complete.

## First update after v1

**ANANSI Ultimate 2.0** is the first feature package after the primary release. Implementation starts after 1.0 ships.

- **Nanzi** · Persistent, project-scoped AI teammates with assigned roles, approved context, and inspectable work history.
- **OpenJEV-inspired decision layer** · Structured workflow routing, classification, and clarification decisions.
- **Second Brain computer scan** · Opt-in folder, drive, or whole-computer scanning, optional AI analysis of supported files and photos, and reviewable organization into separate bubbles.
- **Conversation-first Ask ANANSI** · A simple chat interface for coordinating the workflows and asking for missing information or approval.

[ANANSI Ultimate 2.0 master plan addendum](../plans/post-v1-nanzi.md)

**ANANSI Corporate** is the 2.0 company workspace track: permission-aware system/shared-drive discovery, a catalog of file contents and locations, CRM-style companies/contacts/pipelines/tasks, and chat-driven authorized actions. Conventional boards and the chatbot use the same records. [Corporate scope, delivery sequence and acceptance](../plans/post-v1-anansi-corporate.md)

**Enterprise Workspaces** supplies Corporate's institution-controlled inference, compartmented Second Brain collections, delegated access administration, and AI activity auditing. The first pilot is read-only and limited to one institution. [Enterprise foundation](../plans/post-v1-enterprise-workspaces.md)

## Previous roadmap mapping

| Previous docs/ROADMAP milestone | Canonical milestones | Resolution |
|---|---|---|
| M0 Foundation | M0 | Retained, source recovery and CI made explicit |
| M1 Runnable shell | M1 | Add SQLite/workspace/settings and development installer; preserve browser parity |
| M2 Core readiness slice | M1, M2, M14 | Contracts in M1; usable memory in M2; actual appliance/pairing in M14 |
| M3 Memory/search combined | M2, M3, M4 | Separate memory, FTS5/local AI and semantic retrieval to honor dependencies |
| M4 Ask/context | M3, M4 | Minimum authorized context before inference; full compiler in M4 |
| M5 Desktop release | M1, M15 | Early development .exe, final signed release certification |
| M6 Providers/tools/Big Brain | M4, M5, M13 | Big Brain design in M4; providers in M5; MCP in M13 |
| M7 Advanced workflows | M7, M8, M10, M11, M12 | Independent milestones with integrated lifecycle retained |
| M8 SwarmTank | M9 | Full synthetic model/report and 2D parity included |
| M9 Enterprise hosting | M5, M14, M15 | Enterprise endpoints in M5; future tenancy/hosting design tracked in M14; no multi-user claim before isolation review |

## Existing plan mapping and conflicts

Legacy numeric filenames are stable references, not canonical milestone IDs: 00→M0, 01→M1, 02→M2, 03→M3/M4, 04→M5, 05→M7, 06→M8, 07→M9, 08→M10, 09→M11, 10→M15. New files cover M4/M6/M12/M13/M14. The two missing PHASE-000/001 targets now exist.

The previous roadmap omitted dedicated Innovation Studio, integrated lifecycle/Launch Studio, integrations and macOS milestones and conflated semantic search with Memory OS. These scopes are now explicit. The old plans also treated SOMNIA requirements as absent and GHOST-PROMPT as prompt transformation; the restored specification defines isolated evaluation and explicit editor revision consent instead. All plans now cite the authoritative behavior.

The specification’s empty-repository/start-now wording (sections 1/90) describes the original greenfield start, not authority to replace this existing repository or bypass phase gates. Its section 28 supported product types exceed section 82’s single-template Forge MVP: M7 must track every type and design gated follow-up slices, without claiming the MVP covers all types. Big Brain is named in section 8 but lacks a behavior specification: M4 must design and resolve it before implementation. Section 81 lists potential commercial tiers; enterprise architecture is retained as future gated design, not invented mandatory billing or a deployed service. “Protected main branch” is a protection requirement on the existing default `master`, not a mandate to rename it. See [DECISIONS.md](DECISIONS.md).

All 90 original sections are indexed in [SPEC_COVERAGE.md](SPEC_COVERAGE.md). No product requirement is marked complete by this reconciliation.
