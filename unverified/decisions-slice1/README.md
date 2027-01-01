# Decisions — Slice 1 (UNVERIFIED)

**Status: UNVERIFIED. Do not merge to master.**

Owner-commissioned 2027-01-01 by Robin-Kevin. Branch `muse/decisions-slice1`,
based on `muse/operator-checkpoint2-repair` tip `13de29df` locally; the GitHub branch was created from `codex/review-operator-cp2-repair` (that tip + 4 docs/test-fixture commits, the nearest remote branch containing the base) because HTTPS git push has no credentials in the build VM and the connector creates branches from branches, not SHAs. Slice code is identical either way. This folder holds
the slice documentation/design so the work stays clearly labelled unverified
until every gate below passes. Code changes are isolated to the UI package
(`packages/ui/src/Decisions.tsx`, `decisions.ts`, navigation/workspace wiring,
tokens.css additions, tests).

## Gates required before merge to master

1. **Linux battery** at the exact final tip (typecheck + UI tests, counts recorded).
2. **Windows reviewer verification** (browser scope at minimum; native/installer
   qualification remains separate and is not claimed by this slice).
3. **Owner acceptance** of the Decisions UX (calm card, Simple default).

Until all three pass, this branch must not merge to master, must not be
presented as Windows-verified, and demo cards must not be presented as live
pending work.

## What this slice is

A **Decisions** tab in the real sidebar with a pending-count badge, opening a
calm one-card-at-a-time queue:

- Problem first, in plain words — like a team member asking the manager.
- Each choice is spelled out by its end result ("Then: …"); the team's
  suggestion is marked.
- Technical detail (checks, hashes, records) sits behind
  "See the details behind this".
- Big decisions get a deliberate confirm pause before they can be confirmed.
- Undo, Decide later, and a calm "All clear" end state.
- **Simple / Detailed / Ultra** toggle, Simple by default (owner: ~90% simple).
  Detailed opens evidence + decision log; Ultra also shows each card's record
  line. Advanced grouped navigation already exists in advanced UI mode.
- Real ANANSI styling from `packages/ui/src/tokens.css`. No LARP styling.

## Acceptance criteria (written before code)

- AC1: Sidebar shows "Decisions" with a pending-count badge in both normal and
  advanced modes; badge hides at zero.
- AC2: Queue shows one card at a time; problem and choices are understandable
  without technical knowledge; each choice states its end result.
- AC3: Simple is the default view; Detailed and Ultra reveal progressively more
  (evidence/log, then record line) without changing the decision itself.
- AC4: High-blast-radius choices cannot be confirmed instantly — a confirm
  step with a read pause is required. Destructive/paid actions are never
  one-tap in the queue; they deep-link to the existing full-friction surface
  (Memory lifecycle consent, MCP authorization card, AI Providers review).
- AC5: Decide later, Undo (for locally decided demo cards), and All-clear work.
- AC6: Proposed memories from the real workspace appear as cards (wired);
  demo cards derived from real past deliveries are clearly labelled "Demo".
- AC7: UI tests cover the card flow rendering, mode toggle content, badge, and
  deep-link choices; typecheck passes. Linux-only evidence; Windows
  verification outstanding.

## Wired vs demo

- **Wired:** proposed memory records (`status === 'proposed'`) from
  `client.listMemories` become cards. Confirming deep-links to Memory, where
  the existing consent-checkbox lifecycle flow runs unchanged. Nothing is
  confirmed from the queue itself.
- **Demo (labelled in UI):** four cards derived from real past deliveries —
  Zero-Cost Lock hole, Operator Checkpoint 2 repair Windows rerun, an MCP
  authorization example, preserved unsigned installer. Deciding them only
  updates local in-tab state + decision log; nothing executes. Their
  consequential choices deep-link to Providers / MCP instead of acting.
- **Not in this slice:** Work Item entity, independent verifier, cloud task
  packet, policies/audit sampling (later slices 3–5 in the audit plan).
  MCP authorizations are synchronous and cannot queue; the demo card only
  demonstrates the shape and deep-links to the real card.

## How to run / verify (Linux)

```bash
pnpm install --frozen-lockfile
pnpm typecheck
node --import tsx --test packages/ui/tests/decisions.test.tsx
pnpm test:ui
pnpm build:web
```

Open the app, finish onboarding, choose **Decisions** in the sidebar.
Create a memory (it starts Proposed) and it should appear as a card;
confirming it takes you to Memory's consent flow.

## Limitations

- Badge count = demo cards + proposed memories (first 100 listed); decided
  demo cards reset on reload (in-tab state only, by design for Slice 1).
- No persistence of decision log; no notifications; no batch approval.
- Windows verification outstanding; Linux results do not close it.

## Next slices

Slice 2: queue over more existing pending sources. Slice 3: Work Item +
verifier for one workflow. Slice 4: cloud task packet. Slice 5: policies +
audit sampling. See audit `anansi-decision-queue-audit-2027-01-01.md`.
