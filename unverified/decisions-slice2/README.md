# Decisions — Slice 2 (UNVERIFIED): Work Item + independent verifier

**Status: UNVERIFIED. Do not merge to master.**

Owner-commissioned 2027-01-01 by Robin-Kevin. Branch `muse/decisions-slice2`,
based on Slice 1 local tip `eb8434107` (remote Slice 1 branch
`muse/decisions-slice1` tip `a87d16fd`, same tree, different commit because
HTTPS git push has no credentials in the build VM and the GitHub connector
creates branches from branches). Master `52ba8994a` carries the Decisions
roadmap in `docs/ROADMAP.md`; this slice is the roadmap's Slice 2.

## Gates required before merge to master

1. **Linux battery** at the exact final tip (typecheck + UI tests + vite
   build, counts recorded below).
2. **Windows reviewer verification** (browser scope at minimum; native
   qualification remains separate and is not claimed).
3. **Owner acceptance** of the Work Item / verifier UX.

Until all three pass: no merge to master, no claim of Windows verification,
demo/injected-error cards must not be presented as live pending work.

## What this slice is

One workflow first: **code delivery** (plus the already-wired memory cards).
A delegated task becomes a **Work Item** object in the UI layer — outcome,
permissions/blast radius, budget, status, evidence, claims — and an
**independent verifier** runs deterministic checks that the producing agent
does not grade itself:

- every claim has linked evidence;
- declared artifact hash matches the actual hash;
- test evidence is present and passing (passed == total, total > 0);
- changed files stay inside the declared scope;
- spend stays inside budget;
- outcome and status are present and consistent.

Verdict is `pass` only if every check passes; any failure is **amber** and
shown at the top of the card, in plain words in Simple view
("Checked: one thing did not pass — …"), with the full check list in
Detailed/Ultra. A failed card is never presented clean.

UI-layer model only: no generated-contract or core-entity change in this
slice (contracts are expensive to change; a core Work Item entity is a later,
separately-gated decision). Decision time on card is measured locally and
shown in the Detailed decision log (time-to-confident-decision
instrumentation; nothing leaves the device).

## Acceptance criteria (written before code)

- AC1: Work Item type carries outcome, blast radius/permissions, budget,
  status, evidence, claims; verifier is a pure deterministic function.
- AC2: Verifier catches, each as amber with the failing check named:
  wrong artifact hash, claim without evidence, failing/incomplete test
  evidence, out-of-scope changed file, over-budget spend.
- AC3: Injected-error test fixtures prove AC2; a clean fixture passes.
- AC4: Card shows verdict at top; Simple plain words, Detailed/Ultra check
  list; a demo card with a deliberately wrong hash is visibly flagged in UI
  and labelled Demo.
- AC5: Memory cards carry a Work Item whose source/provenance check is
  verified; missing provenance flags amber.
- AC6: Decision log records seconds-on-card locally (Detailed view).
- AC7: Typecheck, full UI tests, vite build pass on Linux at final tip;
  counts recorded. Windows verification outstanding.

## Wired vs demo

- Wired: proposed-memory cards (real workspace data) with provenance check.
- Demo: past-delivery cards from Slice 1, now with Work Items; one
  code-delivery card for Slice 1 itself (real hashes/counts) and one
  deliberately injected-error demo card (wrong hash) to show the amber path.
  Demo decisions remain local in-tab state; consequential choices deep-link.

## Linux evidence

At final tree: `tsc --noEmit` 0 errors; full UI battery **415/415 pass**
(410 Slice 1 + 5 new work-item tests; injected-error fixtures cover wrong
hash, unbacked/missing evidence, failing/absent tests, scope creep,
over-budget, missing provenance — all flagged amber); `vite build` succeeds.
Linux-only — Windows verification and owner acceptance outstanding.

## Next slices (roadmap)

Slice 3 cloud task packet / local custody; Slice 4 policies + audit sampling.
Core Work Item entity + contracts only if owner commissions it.
