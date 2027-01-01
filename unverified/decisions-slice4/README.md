# Decisions — Slice 4 (UNVERIFIED): policies + audit sampling

**Status: UNVERIFIED. Do not merge to master.**

Owner-commissioned 2027-01-01 by Robin-Kevin. Branch
`muse/decisions-slice4`, based on Slice 3 local tip `ffce65595` (remote
Slice 3 branch `muse/decisions-slice3` tip `f9819daf`). Lineage:
Slice 1 remote `a87d16fd` → Slice 2 remote `2cdce8fb` → Slice 3 remote
`f9819daf` → this Slice 4. Master `52ba8994a` carries the Decisions
roadmap in `docs/ROADMAP.md`; this slice is the roadmap's Slice 4.
Note: the remote lineage carries five documentation/e2e files from the
master side that the local operator-branch lineage does not; the Decisions
slice files themselves are identical local vs remote (verified by diff).

## Gates required before merge to master

1. **Linux battery** at the exact final tip (typecheck + UI tests + vite
   build, counts recorded below).
2. **Windows reviewer verification** (browser scope at minimum; native
   qualification remains separate and is not claimed).
3. **Owner acceptance** of the policy / audit-sampling UX.

Until all three pass: no merge to master, no claim of Windows verification,
demo/synthetic policy and health data must not be presented as live
enterprise metrics.

## What this slice is

At scale nobody reviews everything; people set **policy per work type**
and audit exceptions plus a sample:

- **Modes per work type**: autonomous ("handle on its own"), supervised
  ("handle it, then show me"), approval-required ("ask me first").
- **Blast-radius routing overrides policy**: high blast radius always
  requires approval whatever the mode says; medium is at least supervised;
  autonomous applies only to low blast radius with a passing verifier
  verdict. An amber verdict never routes autonomous.
- **Batch approval only for low risk**: low blast radius + passing verdict.
  High (and medium, and amber) items are blocked from batch approval and
  stay in the queue for individual decisions — the rubber-stamp guard.
- **Random audit sampling**: a deterministic seeded sample of completed
  work is re-checked; same seed + same pool = same sample (reproducible
  audit), different seed = different sample.
- **Aggregate health** (Detailed/Ultra): counts by verdict and by mode,
  average/median decision time — exceptions and health, not item walls.
- **Policy editor** in Decisions: plain language in Simple, routing and
  sampling depth in Detailed/Ultra. Edits are local in-tab state in this
  slice; nothing is persisted or enforced in core yet.

UI-layer model only: no generated-contract or core-entity change, no real
autonomous execution, no credentials, no paid inference. Health/audit
fixtures are synthetic and labelled Demo/synthetic.

## Acceptance criteria (written before code)

- AC1: Per-work-type policy with the three modes; defaults are
  conservative (nothing high-impact defaults to autonomous).
- AC2: Blast-radius routing: high → approval-required regardless of mode;
  medium → at least supervised; autonomous only low + verifier pass;
  amber never autonomous. Each route carries a plain-words reason.
- AC3: Batch approval accepts only low-risk (low blast + pass) items;
  a test proves a high-blast item is blocked and remains queued, and
  amber/medium items are likewise excluded with reasons.
- AC4: Audit sampling is deterministic seeded: same seed reproduces the
  exact sample (test), rate bounds respected (0 → none, 1 → all).
- AC5: Aggregate health counts by verdict and mode plus decision-time
  average/median, shown in Detailed/Ultra only.
- AC6: Policy editor UI: Simple plain language ("Ask me first" etc.),
  Detailed/Ultra add routing reasons, audit sample and health. Confirm
  pause, Undo, Decide later keep working (Slice 1 behaviour).
- AC7: Typecheck, full UI tests, vite build pass on Linux at final tip;
  counts recorded. Windows verification outstanding.

## Wired vs demo

- Wired: routing, batch-eligibility, seeded sampling and health
  aggregation are real deterministic UI-layer logic, exercised by tests;
  batch approval acts on the actual queue in-tab; proposed-memory cards
  remain wired to real workspace data.
- Demo: default policies, the completed-work audit pool and health records
  are synthetic fixtures, labelled as such. Policy edits do not persist
  and do not change core behaviour in this slice.

## Linux evidence

At final tree: `tsc --noEmit` 0 errors; full UI battery **432/432 pass**
(424 Slice 3 + 8 new policy tests; high blast radius blocked from batch
approval with medium/amber/unchecked likewise excluded, blast-radius
routing overrides autonomous policy, amber never autonomous, seeded audit
sample reproducible — same seed identical 5-of-20 sample, different seed
different, rate bounds 0/1 respected — aggregate health counts and
decision-time average/median verified); `vite build` succeeds.
Screenshots (simulated Linux render, labelled in-image, not Windows
verification): `anansi-decisions-slice4-shots/decisions-slice4-simple.png`
and `decisions-slice4-detailed.png`, viewed and checked.
Linux-only — Windows verification and owner acceptance outstanding.

## Run / verify

- Typecheck: `node_modules/.bin/tsc --noEmit`
- UI tests: `pnpm test:ui` (the `package.json` list now includes
  `packages/ui/tests/policies.test.tsx`)
- Build: `pnpm build:web` (vite build in `apps/web`)
- Screenshots: Simple + Detailed policy view, simulated Linux render,
  labelled in-image "not Windows verification".

## Limitations

- Policy is not yet enforced by core execution paths; this slice proves
  the routing/batch/sample logic and the editor UX at UI layer.
- Seeded sampling is reproducible by design for audit; it is not a
  cryptographic randomness source.
- Health data is synthetic until real decision records are persisted.
