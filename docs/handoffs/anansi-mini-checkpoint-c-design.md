# ANANSI Mini — Checkpoint C design: conversational provider setup + real cloud Chat (DESIGN ONLY)

Status: detailed design, delivered with Checkpoint A for review. NOT IMPLEMENTED.
No code in the Checkpoint A delivery performs cloud setup, cloud Chat, or any
change to provider dispatch. Implementation starts only after owner review of
this design and a separate commission. Two hard rules from the assignment
govern the whole design: model text never becomes setup instruction, and the
generic stream-start `expectedTarget` refusal is ENFORCED by an approval-bound
streaming design, never removed or circumvented.

## 1. Goal and non-goals

Goal: a person chatting with Mini can set up a cloud provider conversationally
— Mini explains, in plain language, what will happen — and then chat with a
real cloud model through the existing guarded M5 routing, with the same
approval, locality, cost, and credential protections that govern provider
dispatch today. OpenRouter is the first cloud provider, through the existing
adapters.

Non-goals: any new provider adapter (existing adapters only); any fallback or
provider switch without an explicit policy/selection (the standing rule); any
weakening of the stream-start refusal, the Zero-Cost Lock, or the permit
system; any path by which model-generated text configures, authorizes, or
executes anything; any key entry in chat, notes, or browser fields.

## 2. Conversational setup: a deterministic state machine

The setup conversation is NOT free-form. It is a deterministic state machine
whose steps, transitions, and side effects are fixed in code; Mini's words
explain the current step and nothing else:

States: `explain` → `choose-provider` → `credential-prompt` →
`verify-connection` → `choose-model` → `confirm-save` → `done`, with
`cancelled` reachable from every state and `failed` carrying the step name and
the plain-language reason. Each state renders a fixed UI (buttons, the native
credential prompt, a progress line); Mini's text is generated only for the
`explain` state and for failure explanations, and is never parsed, never
treated as a command, and never allowed to advance the machine. Advancing
requires the person's explicit click on the fixed UI for that state.

- `choose-provider`: a fixed list of the providers the existing adapters
  support, OpenRouter first. No free text, no model-suggested provider.
- `credential-prompt`: the operating system's native credential prompt (the
  same mechanism Connect AI uses). The key never appears in chat, in a browser
  field, in a note, in a transcript, in localStorage, in a log, or in an
  export. There is no key field anywhere in the conversation.
- `verify-connection`: the existing verification dispatch (unary, approval
  bound) against the saved connection. A success records verification only if
  the connection is unchanged since the pre-call snapshot (the existing
  Connect AI repair binding).
- `choose-model`: the verified provider's model list from backend state, with
  cost class shown. The choice is explicit; there is no automatic selection.
- `confirm-save`: a summary card (provider, model, endpoint, locality, cost
  class) the person confirms. Saving stores the connection through the
  existing settings path; nothing is saved before this confirmation.

Key-paste protection: if the person pastes key-shaped text into the Chat
composer, the composer refuses to send it, explains that keys go only through
the native prompt, and offers to open the setup flow. Key-shaped means the
existing key-pattern detection used by the credential sweep; the refused text
is never logged, never sent, and never stored. This protection is part of the
design, not an optional hardening.

Stated limits, shown in the flow: cloud Chat sends the person's messages to
the chosen provider; Mini's offline guarantee does not extend to cloud Chat;
the provider's own terms apply; the Zero-Cost Lock (§4) still governs spend.

## 3. Approval-bound streaming: enforcing expectedTarget

Today, `providers-dispatch` (unary) enforces an approval binding in its locked
Phase 1: `enforce_expected_target` verifies the caller-supplied
ExpectedDispatchTarget {provider, model, endpoint, locality, cost} against
live backend state, requires explicit `chooseModel` selection, takes the
permit, acquires the runtime, and snapshots connection fingerprints — all
before any traffic. Stream-start refuses `expected_target` outright
(`provider_dispatch.rs`: "expectedTarget is not supported on stream-start;
use a unary dispatch for an approval-bound target"), because streaming does
not enforce the binding.

The design extends stream-start with the SAME locked Phase 1; it does not
remove the refusal and does not ignore the field:

1. Locked Phase 1 (new for stream-start, mirroring unary): resolve policy
   from backend state only; if `expected_target` is present, run
   `enforce_expected_target` (chooseModel + matching `chosen` + live-config
   match); take the permit; acquire the runtime; snapshot fingerprints. Any
   mismatch refuses BEFORE the runtime is acquired and before any traffic.
   A configuration change between approval and stream-start refuses the
   stream; a stale target is never streamed.
2. The stream is BOUND to the Phase-1 resolution for its whole lifetime:
   the provider, model, endpoint, locality, and cost class are fixed at
   start. No mid-stream re-resolution, no fallback to another provider or
   model, no silent switch. If the bound runtime fails mid-stream, the
   stream ends with an error naming the bound target; retry requires a
   fresh approval-bound start.
3. The run registry mirrors Ask/Mini runs: one registry, cancel closes the
   inference socket, bounded retention, prune-with-cancel, no UI Cancelled
   event while backend work remains active (the standing cancellation rule).
4. Verification recording mirrors unary: on success, verification is
   recorded only for the connection actually served, and only if that
   connection is unchanged since the Phase-1 snapshot.
5. The blanket refusal is replaced ONLY by this enforcement. A stream-start
   that carries `expected_target` without passing Phase 1 is refused with
   the same plain-language refusal family as unary. There is no code path
   in which `expected_target` is present and unenforced.

The implementation must add tests proving: a stale target refuses before
traffic; a non-chooseModel mode with a binding refuses; a changed config
between approval and start refuses; a mid-stream runtime failure ends the
stream without switching; cancel ends backend work boundedly.

## 4. Routing, cost, and locality

- Cloud Chat goes through the existing M5 routing with the existing
  adapters. No parallel dispatcher, no new routing mode. The Ask loopback
  rule is untouched: local Chat stays loopback-only; cloud Chat is a
  separate, explicitly chosen mode with its own disclosure line (provider,
  model, "your messages go to this provider").
- Zero-Cost Lock: paid use requires explicit authorization, exactly as
  today. Setting up a provider never authorizes spend; the setup flow
  states the cost class and the lock state, and a paid model needs the
  existing paid-use authorization before the first dispatch.
- No provider fallback or switch without an explicit policy/selection: the
  bound target (§3) is the whole policy for a stream. The person switches
  providers only by choosing again in Settings or the setup flow.
- Disclosure: every cloud answer carries the provider/model line and the
  sources/disclosure treatment Chat already has for grounded answers; help
  answers from Mini keep their no-citations disclosure. The two are never
  mixed in one turn.

## 5. Threat boundaries (TB-C)

- TB-C1: Model text never advances the setup machine, never configures a
  provider, never authorizes spend, and is never executed in any form.
- TB-C2: `expected_target` on stream-start is enforced by the locked Phase
  1 (§3) or the stream is refused. No unenforced path exists.
- TB-C3: Keys enter only through the native credential prompt; key-shaped
  composer input is refused and never stored, logged, or sent.
- TB-C4: No fallback, switch, or re-resolution mid-stream; a failed bound
  stream ends, it never redirects.
- TB-C5: Zero-Cost Lock unchanged; setup never authorizes paid use.
- TB-C6: No parallel dispatcher; cloud Chat uses the existing M5 routing
  and adapters only.
- TB-C7: Locality and cost disclosures are shown before the first cloud
  message and on every cloud answer; the offline Mini guarantee is never
  claimed for cloud Chat.

## 6. Acceptance criteria — Checkpoint C (design acceptance, AC-C)

- AC-C1: The setup conversation advances only through fixed-UI clicks; no
  model text can advance, configure, or authorize any step.
- AC-C2: Keys appear nowhere except the native prompt and the OS credential
  store; pasting key-shaped text into the composer is refused with guidance
  and leaves no stored, logged, or sent copy.
- AC-C3: Stream-start with `expected_target` enforces the binding in a
  locked phase mirroring unary dispatch; stale targets, changed configs,
  and non-chooseModel modes refuse before any traffic.
- AC-C4: A bound stream never switches provider, model, endpoint, locality,
  or cost mid-stream; a mid-stream failure ends the stream with the bound
  target named.
- AC-C5: Cancel ends backend work boundedly with accounting cleanup; no UI
  Cancelled event fires while backend work remains active.
- AC-C6: Verification is recorded only for the served connection and only
  when it is unchanged since the Phase-1 snapshot.
- AC-C7: Zero-Cost Lock holds: setup authorizes no spend; a paid model
  needs the existing paid-use authorization before the first dispatch.
- AC-C8: Cloud Chat discloses provider, model, locality, and cost before
  the first message and on every answer; Mini's offline disclosure is never
  applied to cloud answers.
- AC-C9: OpenRouter works end to end through the existing adapter with a
  real (owner-supplied, dev-gated) credential on Windows review; no
  synthetic result is presented as live-provider verification.
- AC-C10: Local Chat (Mini + Ask) is unchanged: loopback-only, no new
  network, no behavior change when no provider is configured.

## 7. Open questions for review

1. Key-shape detection: the review confirms the pattern set and the refusal
   wording for pasted keys, and whether the refusal also applies to the
   Advanced Ask composer.
2. Permit scope for a chat session: one permit per stream, or one permit
   per conversation with per-stream binding checks? The design requires a
   binding check per stream either way; the review decides the permit
   granularity.
3. The review confirms OpenRouter stays first, and whether any second
   provider is in scope for the implementation slice.

## 8. What review must decide before implementation

Approve this design (including the §7 answers), confirm the deterministic
state machine and the approval-bound streaming enforcement, and commission
implementation as its own bounded slice with its own acceptance criteria
committed first — including the live-provider verification plan and who
supplies the dev-gated credential. Until then, no cloud-setup or cloud-Chat
code is written, and the Checkpoint A delivery contains none.
