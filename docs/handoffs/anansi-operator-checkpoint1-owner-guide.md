# ANANSI conversational operator — Checkpoint 1 owner guide

Checkpoint 1 adds a built-in guide to Chat and a truthful foundation
for the assistant. It does not add cloud Chat, provider setup from
Chat, or actions from Chat. Those arrive in later checkpoints, after
review.

## What is new

**ANANSI guidance in Chat.** In Chat, in the help view (ANANSI help),
three kinds of request are now answered directly from ANANSI's
built-in guide and the current setup, without the model. These
answers appear under the heading "ANANSI guidance" with the note
that no message was sent anywhere.

**A single built-in guide.** Help answers now draw on one versioned
capability guide covering every screen, instead of a small separate
help pack. The guide states what each feature does, what it needs,
and what it cannot do.

**Honest "not implemented" answers.** The assistant's action list is
fixed. Anything it cannot do yet says so plainly and names the
checkpoint that will add it, instead of guessing.

## Try these in Chat (ANANSI help)

Type any of these exactly:

- "Which model am I using?" — answers from the current setup, the
  same information shown in the Chat header. Also: "What model am I
  using?", "Which AI am I using?", "What AI am I using?"
- "Open Backups" — goes straight to that screen. Also: "Go to
  Documents", "Show me My knowledge", "Take me to Settings". Use the
  screen's own name as shown in the navigation.
- "What does Backups do?" — explains the screen from the built-in
  guide, with an "Open this screen" button. Also: "What is
  SwarmTank?", "Explain Product Forge", "Tell me about LARP",
  "How do I use Projects?"

Anything else goes to ANANSI Mini as before. If the built-in guide
cannot be read for some reason, your question falls through to Mini
instead of failing.

## What Chat can and cannot do in Checkpoint 1

Chat answers questions about ANANSI and about your saved knowledge
(My knowledge mode). In help mode, Mini's answers use the built-in
guide and general knowledge — never your saved knowledge, and never
with sources.

Chat cannot, in this checkpoint:

- Set up a provider (including OpenRouter) from Chat. Use Settings,
  then AI setup, and follow the guided setup there. Conversational
  setup arrives in Checkpoint 2.
- Save, search, import, or change anything from a chat request.
  "Save this answer as a note" works from the "Save as note" button
  under an answer, as before. Actions from Chat arrive in
  Checkpoint 3.
- Run code, scan your computer, sign in with ChatGPT, or work with
  others in a shared workspace. These are marked as not available in
  the built-in guide, and the assistant says so when asked.
- See Sealed notes or vault contents. Sealed material stays excluded
  from Chat and search.

## How the assistant reports results

Every assistant outcome uses one of six plain statements:

- "I can do this." — the request names something available.
- "I need this information." — something is missing, and the answer
  says what.
- "Please approve this action." — nothing in Checkpoint 1 uses this
  yet; later actions will ask approval before running.
- "The backend completed this." — the application itself finished
  the work (in Checkpoint 1, this covers guide and setup answers).
- "This failed." — something went wrong; the answer says what.
- "This is not implemented." — the request names a later checkpoint;
  the answer names it, and the screen itself remains the way to do
  the task.

The assistant never reports success from generated text alone. When
actions arrive, success means the backend observed the result.

## Privacy in Checkpoint 1

Everything in this checkpoint runs on your computer. Guidance
answers involve no model call and no network use. Mini runs locally
and offline. No provider is contacted, no key is requested, and
nothing is sent anywhere from Chat. The built-in guide contains no
personal data and no live state — your workspace contents are never
written into it.

## If an answer looks wrong

Mini is a small local model and sometimes invents steps or screen
names. Guidance answers (labeled "ANANSI guidance") come from the
built-in guide and are the reliable ones for "what does this do"
questions. For anything Mini says about a procedure, check the
screen itself: the labels and buttons on the screen are always the
truth. If Mini claims it did something (saved, imported, configured
anything), it did not — Mini performs no actions in this checkpoint.
