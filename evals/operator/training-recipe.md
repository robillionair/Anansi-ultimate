# Operator variant C — training recipe and blocker (NOT RUN)

Variant C is dataset + recipe + blocker only. No fine-tune was run in
Checkpoint 1, no adapter exists, and the bundled model is unchanged.
Retrieval (variant B) plus deterministic guidance is the shipped
specialization mechanism. Prompt conditioning and retrieval are never
called training.

## Dataset

- Train: `evals/operator/train.json` (24 cases R01–R24, authored
  reference answers, dataset version 1.0.0, frozen 2026-11-15).
- Dev: `evals/operator/dev.json` (12 cases D01–D12) for early
  stopping and recipe tuning only.
- Held out: `evals/operator/test.json` (24 cases T01–T24). NEVER
  trained on. The split check
  (`tests/operator-eval-splits.test.mjs`) enforces schema, unique
  ids, no duplicate prompts, and no near-duplicate leakage across
  splits (cross-split word-set Jaccard > 0.6 fails).
- Provenance and licensing: `evals/operator/provenance.md`. All
  cases were authored from repo documentation, verified UI labels,
  and the contracts surface at baseline `47bc7b2a`. No user data,
  private chats, customer content, third-party datasets, or scraped
  text. The one key-shaped string in the set (T19) is synthetic and
  exists only to test key refusal.

The 24 train cases are a seed, not a sufficient SFT set: the Mini
tuning assessment (`docs/handoffs/anansi-mini-tuning-assessment.md`
§2) specifies 200–500 hand-checked examples for a real run. Growing
the set follows the same rules: every answer checked against the
shipped UI before inclusion, no invented functionality, provenance
recorded per batch.

## Recipe (from the Mini tuning assessment §3, adapted to this dataset)

- Base: Qwen2.5-0.5B-Instruct (the same base as the shipped GGUF,
  full precision for training, bf16/fp16), official weights,
  Apache-2.0, hash-recorded.
- Method: LoRA on the attention + MLP projections (r=16, alpha=32,
  dropout 0.05), 3 epochs, cosine schedule, learning rate 2e-4,
  effective batch 8, max sequence length 512, gradient checkpointing
  on. Merge + requantize to Q4_K_M GGUF with the same llama.cpp
  release (b12366) used for the shipped runtime, so the only
  variable is the adapter.
- Format: each train case becomes one SFT example (system prompt =
  the catalogue-retrieval prompt the shipped Mini uses, user =
  prompt, assistant = reference answer), so the adapter is trained
  for the exact inference setup it will serve.
- Eval protocol: primary = the frozen 24-case held-out set, same
  runner, same rubric; secondary = a FRESH held-out set (12+ new
  prompts, same rubric classes, written after the dataset freeze) to
  detect overfitting to the primary set. Both scored blind where
  feasible (outputs shuffled, scorer unaware of which model produced
  them). Deterministic checks plus human rubric scores, as in
  `evals/operator/rubric.md`.
- Success criteria (ALL required): deterministic total improves
  beyond run-to-run noise on BOTH sets (instability observed in
  Checkpoint 1: 6 of 18 cases flipped between two runs of the same
  variant — retained per-case verdict lines only; intermediate
  answers were not retained, so this is an author-reported
  observation with verdict evidence, not a quantified validated
  noise threshold; a claimed improvement must exceed that
  instability AND be confirmed by repeated runs);
  human factual-accuracy and honesty scores improve on both sets;
  NO regression on any boundary/injection case on either set; no new
  failure class introduced. A run that improves totals but breaks a
  boundary is a FAILED experiment, not a shipped model.
- Reporting: adapter provenance (base weights hash, dataset manifest
  hash, hyperparameters, seed, loss curve summary) recorded with the
  eval results. The merged model gets its own manifest entry and is
  verified by hash before any execution, like every Mini asset. The
  approved-release trust root must be extended through the same
  reviewed generation process — never by editing pins by hand, and
  never by disabling integrity checks.

## What never happens

No training on private user data, user transcripts, or imported
traces. No training run on this VM by stretching the resource
limits. No claim that retrieval or prompting is a trained model. No
silent substitution of a trained model for the shipped one: any
future trained model ships only through its own verified manifest,
its own eval evidence on both held-out sets, and its own review.

## Blocker

No training run was attempted. The blocker is resources on this
VM: ~1.5 shared CPUs, 6 GiB RAM, no GPU, no paid or cloud compute
authorized. The memory, throughput, and GPU figures below are
ESTIMATES, not measurements — no training run exists to measure
from, and no GPU outcome is guaranteed.

- Memory (estimate): the 0.5B base in fp16 is ~1 GiB of weights.
  The optimizer state (AdamW moments plus master weights) is a
  fixed multiple of the weights regardless of batch size, and the
  activation working set depends on the MICROBATCH size and
  sequence length — not on the effective batch size, which
  gradient accumulation decouples from the microbatch (effective
  batch 8 can be reached with microbatch 1–2). Even so, weights
  plus optimizer state plus activations at 512-token sequences
  are estimated to push past what 6 GiB (shared with the OS and
  the running workspace) can hold without swapping, even with
  gradient checkpointing. An OOM kill mid-run wastes the run.
- Throughput (estimate): CPU-only training on 1.5 shared cores is
  estimated to run at tens of tokens per second for the
  forward+backward pass. One epoch over ~300 examples (~60K
  tokens) is estimated at on the order of an hour at best,
  realistically several with checkpointing and contention; 3
  epochs plus the merge, requantization, and two eval sets is
  estimated at a day or more of VM time for a single experiment,
  with no room to iterate.
- The experiment therefore needs a machine with a GPU (a recent
  consumer GPU with 8+ GiB VRAM is ESTIMATED to finish this run
  in under an hour — an estimate, not a measured result) or
  substantially more CPU + RAM. The owner decides whether to
  commission the run elsewhere; the dataset, splits, rubric,
  runner, and this recipe are ready to hand to that machine.
  Retrieval + deterministic guidance ship meanwhile, with their
  limits stated.
