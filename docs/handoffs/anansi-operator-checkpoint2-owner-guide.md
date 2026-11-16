# ANANSI conversational operator — Checkpoint 2 owner guide

Checkpoint 2 adds conversational OpenRouter setup from Chat and a
Cloud chat mode. You can now set up OpenRouter by talking to Chat,
choose a model from the list OpenRouter reports right now, and use
it for general questions in Cloud chat. Setup itself makes no
inference calls, and saving happens only after you review the exact
configuration.

Checkpoint 2 does not add actions from Chat (save, search, import),
other providers in the conversational flow, or automatic setup.
Those arrive in later checkpoints, after review.

## Set up OpenRouter from Chat

In Chat, type exactly one of these and send it:

- "Help me set up OpenRouter"
- "Set up OpenRouter"
- "Set up OpenRouter using free models"

Or choose the Cloud chat mode and use the "Set up OpenRouter"
button. The setup flow walks through fixed steps; each step needs
your click, and you can cancel from any step without saving
anything.

1. **About OpenRouter.** What the service provides, and that setup
   makes no inference calls. Provider API billing is separate from
   any ChatGPT subscription; setup never asks for a ChatGPT login.
2. **Which models may ANANSI use?** "Free models only" is the
   default: only models OpenRouter currently reports as free (no
   charge for input or output) are offered. "Paid models allowed"
   is a separate choice, and choosing it still authorizes no
   spending.
3. **Your API key.** In the desktop app, a secure prompt from your
   operating system opens and your key goes straight into the
   operating system's credential store. It is never typed in the
   ANANSI window, never shown, and never sent to a model. In a
   browser, this step explains that browsers cannot enter API keys
   and asks you to finish in the desktop app; nothing is saved.
4. **Choose a model.** The list comes from OpenRouter right now,
   with the pricing OpenRouter reports for each model: "Free",
   a per-million-token price, or "Pricing unknown". Unknown-priced
   models are hidden in the free-only branch (with a count shown)
   and labelled "treated as paid" in the paid branch.
5. **Review.** Provider, endpoint, locality (Cloud), model,
   pricing, credential state, the Zero-Cost Lock behavior, and the
   Cloud Chat target. Nothing is saved until you choose "Save this
   configuration". Saving keeps your other providers and your
   budget.
6. **Done + optional test.** After saving, you can send one test
   message ("Say hello in one short sentence.") to the exact model
   you chose. The test is a separate choice; setup alone never
   sends a message. For a paid or unknown-priced model, the test
   authorizes up to 512 estimated tokens for that one message
   only, with the Zero-Cost Lock off for that message only.

If anything fails — a refused key, an empty model list, rate
limiting, or an unreachable provider — the flow says so plainly
with a next step, and nothing is saved. A failed save leaves your
previous configuration working.

## Cloud chat

Chat now has three modes: ANANSI help, My knowledge, and Cloud
chat. Cloud chat sends your messages to the provider and model
shown in the Chat header ("Using OpenRouter / \<model\> — your
messages go to OpenRouter"). It uses no saved knowledge and shows
no sources. Its conversation context is separate: follow-up
questions in Cloud chat never see your help or knowledge turns,
and vice versa.

- A free model runs under the Zero-Cost Lock with no permit.
- A paid or unknown-priced model authorizes each message
  separately with a fresh bounded permit (up to 4,096 estimated
  tokens), with the Zero-Cost Lock off for that message only.
  The header states this before your first message.
- Stop and Retry work as in the other modes. A failed answer
  names the provider and model it belongs to; Cloud chat never
  silently switches to a different provider or model.
- "Save as note" under a cloud answer saves it in My knowledge
  with Cloud chat provenance, marked as not workspace evidence.
- "Choose a different target" switches the saved Cloud Chat
  target to another configured provider/model with a stored
  credential. If the saved target goes stale (provider removed,
  model renamed, credential removed), Cloud chat says exactly
  what changed and asks you to choose again — it never
  substitutes a different target on its own.

My knowledge is unchanged: its answers still come only from a
local model on this computer, with sources, and it never sends
anything to a cloud provider.

## Keys never go in the chat box

If you paste something that looks like an API key into the Chat
message box, ANANSI refuses it before sending anything: the draft
is cleared, nothing is sent, stored, logged, or shown back, and
you are offered the setup flow, where the key enters through the
secure prompt. Ordinary messages, including long codes that are
not key-shaped, are unaffected.

## What Chat cannot do in Checkpoint 2

- Set up providers other than OpenRouter conversationally. Other
  providers still use Settings, then AI setup (Connect AI).
- Save, search, import, or change anything from a chat request.
  Actions from Chat arrive in Checkpoint 3.
- Run code, scan your computer, sign in with ChatGPT, or work
  with other people's data. Those stay unavailable, as before.
- Remember anything from a conversation automatically. Chat
  stays session-only: leaving Chat discards the conversation
  unless an answer is saved as a note.
