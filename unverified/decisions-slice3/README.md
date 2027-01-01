# Decisions — Slice 3 (UNVERIFIED): cloud task packet / local custody

**Status: UNVERIFIED. Do not merge to master.**

Owner-commissioned 2027-01-01 by Robin-Kevin (Slice 2 design accepted).
Branch `muse/decisions-slice3`, based on Slice 2 local tip `6cfe9395c`
(remote Slice 2 branch `muse/decisions-slice2` tip `2cdce8fb`, same tree,
different commit because HTTPS git push has no credentials in the build VM
and the GitHub connector creates branches from branches). Lineage:
Slice 1 `muse/decisions-slice1` remote `a87d16fd` → Slice 2 remote
`2cdce8fb` → this Slice 3. Master `52ba8994a` carries the Decisions
roadmap in `docs/ROADMAP.md`; this slice is the roadmap's Slice 3.

## Gates required before merge to master

1. **Linux battery** at the exact final tip (typecheck + UI tests + vite
   build, counts recorded below).
2. **Windows reviewer verification** (browser scope at minimum; native
   qualification remains separate and is not claimed).
3. **Owner acceptance** of the packet-preview / local-custody UX.

Until all three pass: no merge to master, no claim of Windows verification,
demo/synthetic packet cards must not be presented as live pending work.

## What this slice is

Before anything leaves this computer, the cloud task is a **scoped packet**
the owner can inspect on a Decisions card: what leaves, what is withheld or
redacted, the destination provider, the purpose, and the expiry. A
deterministic local checker (verifier-style, pure function, no model in the
trust path) scans every included item:

- **Secrets** (API-key shapes, bearer tokens, private-key blocks,
  `password=`/`api_key=` assignments) → **blocked (red), never send**.
- **Personal data** (email, phone, IBAN, card-number, national-id shapes)
  → **amber, never send until removed/redacted**.
- **Policy**: private or sealed items included in a packet, an expired
  packet, a missing destination/purpose/expiry, or an empty packet →
  **blocked**.
- Findings never echo the matched value; snippets are masked, and the
  preview shows redacted content only.

The cloud answer **returns as a proposal only**: a Work Item (Slice 2)
verified locally by the Slice 2 verifier plus proposal checks (references
its packet, still awaiting decision, proposal-only permissions). Nothing
executes on return; a dirty proposal (unbacked claims, claims it already
ran) is amber and never shown clean.

**No real cloud call, no paid inference, no credentials.** The provider and
all packet/proposal fixtures are synthetic and labelled Demo/synthetic in
the UI. UI-layer model only: no generated-contract or core-entity change
(contracts are expensive to change; a core packet entity is a later,
separately-gated decision).

## Acceptance criteria (written before code)

- AC1: Packet type carries destination provider, purpose, expiry, and
  items with classification (public/standard/private/sealed) and
  included/withheld state; preview lists what leaves vs what stays.
- AC2: Deterministic checker blocks (canSend = false) on: injected secret
  (red), PII pattern (amber), private/sealed item included, expired
  packet, missing destination/purpose. A clean packet passes (canSend).
- AC3: Findings and preview never contain the raw secret/PII value;
  redaction replaces matches with a labelled placeholder.
- AC4: Packet preview card in Decisions: Simple shows destination,
  purpose, expiry, what leaves / what stays in plain words; Detailed/Ultra
  add findings and redacted item content. A blocked packet disables its
  approve choice with the reason shown; confirm pause, Undo and Decide
  later keep working (Slice 1 behaviour).
- AC5: Proposal-only return: synthetic cloud answer arrives as a Work Item
  proposal, verified by the Slice 2 verifier + proposal checks; a clean
  proposal passes, a dirty proposal (unbacked claim or "already executed")
  is amber. No direct execution path exists in this slice.
- AC6: Everything synthetic is labelled Demo/synthetic; no network call,
  no credential, no paid inference anywhere in the slice.
- AC7: Typecheck, full UI tests, vite build pass on Linux at final tip;
  counts recorded. Windows verification outstanding.

## Wired vs demo

- Wired: the checker, redaction, preview and proposal verification are real
  deterministic UI-layer logic, exercised by tests; proposed-memory cards
  from Slice 1/2 remain wired to real workspace data.
- Demo: all packet and proposal cards (clean packet, blocked packet with a
  deliberately injected fake secret, returned proposal) are synthetic
  fixtures with a synthetic provider. Approving a demo packet sends
  nothing; decisions remain local in-tab state.

## Linux evidence

At final tree: `tsc --noEmit` 0 errors; full UI battery **424/424 pass**
(415 Slice 2 + 9 new cloud-packet tests; injected fake secret blocked red
with approve disabled and the raw value never echoed/rendered, PII amber
and never-send, private/sealed/expired/missing-destination policy blocks,
clean packet clear, clean proposal verified locally, dirty proposal —
unbacked claim / already-executed / wrong packet — amber); `vite build`
succeeds (166 modules). Screenshots (simulated Linux render, labelled
in-image, not Windows verification):
`anansi-decisions-slice3-shots/decisions-slice3-simple.png` and
`decisions-slice3-detailed.png`, viewed and checked.
Linux-only — Windows verification and owner acceptance outstanding.

## Run / verify

- Typecheck: `node_modules/.bin/tsc --noEmit`
- UI tests: `pnpm test:ui` (or the `node --import tsx --test …` list in
  `package.json`, which now includes `packages/ui/tests/cloud-packet.test.tsx`)
- Build: `pnpm build:web` (vite build in `apps/web`)
- Screenshots: Simple + Detailed packet card, simulated Linux render,
  labelled in-image "not Windows verification".

## Limitations

- Pattern-based redaction is a safety net, not a guarantee: novel secret
  formats can evade patterns, which is why scope selection (only included
  items leave), classification policy, expiry and owner inspection all
  apply together. Sealed/private exclusion is by policy check in the UI
  layer here, not yet by construction in core storage.
- No packet log persistence, no real provider dispatch, no core entity or
  contract change in this slice.
