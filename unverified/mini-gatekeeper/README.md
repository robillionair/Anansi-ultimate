# Mini gatekeeper — UNVERIFIED

Status: UNVERIFIED. Branch `muse/mini-gatekeeper` from Decisions Slice 4
local tip `73daee9e` (remote `7e956e06`, owner-accepted). Gates before
merge to master: Linux battery at exact tip, Windows reviewer
verification, owner acceptance. No merge until all pass.

## Audit findings (2027-01-01, current code)

1. `LocalAiSetup.tsx`: hardware scan exists but only on manual click;
   no automatic scan, no Mini/bigger/Ultimate tier naming, dead-end
   manual-install instructions when no runtime found.
2. No setup conversation: no questions, no guided first-run flow.
3. No permission broker: files/cloud/computer access have no explicit
   default-deny, revocable grant cards.
4. No gatekeeper explanation: Decisions/packet verdicts show plain
   text but nothing explains *why* in Mini's voice; policy vs
   explainer boundary not stated in UI.
5. Mini pins verified in repo: Qwen2.5-0.5B-Instruct Q4_K_M,
   llama.cpp b12366 (`crates/core/src/mini_approved.rs`).

## Acceptance criteria (written before code)

- AC1 Deterministic tier recommendation from RAM/CPU: Mini / Bigger /
  Ultimate / too-small, plain explanation, unknown hardware handled.
- AC2 Setup conversation: step questions, each permission (files,
  cloud, computer) explicit, default deny, revocable, summary.
- AC3 Gatekeeper explanation on Decisions cards: Mini explains,
  deterministic policy decides; explanation never overrides verdict.
- AC4 Graceful no-model/too-small path: ANANSI still usable, no
  download, no dead end.
- AC5 No model download, paid inference, or credentials; stub labelled.
- AC6 Linux battery green; Windows outstanding, labelled.

## Wired vs demo

Real deterministic logic: tier rules, permission state machine,
explanation generation from verdicts. Demo/stub: hardware profile
fixtures in setup preview (real scan via existing aiDiscovery is the
wiring point, not re-implemented), Mini voice is template text, not a
running model. Permissions in-tab only, not persisted/enforced in core.
