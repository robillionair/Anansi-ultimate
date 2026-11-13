# ANANSI Mini — fine-tuning assessment: prompt baseline, dataset design, LoRA experiment spec, resource blocker

Status: assessment delivered with Checkpoint A. No training was run. The
prompt baseline below is PROMPTING — a system prompt plus a help pack — not
training. Quantization (Q4_K_M vs Q8_0) is compression, not training.
Retrieval is not in the Mini path. Nothing in this delivery may be described
as a trained, fine-tuned, or custom model. A LoRA run would be the first
training; this document specifies it and records why it did not run here.

## 1. Prompt baseline (measured, not claimed)

Method: the 12-prompt held-out eval, identical harness and parameters
(temperature 0, seed 42, max 180 tokens) for every run. Scoring is manual,
by the author, against the recorded rubric, pending independent review.

- v0 (draft pack): Q4_K_M 6 pass / 3 partial / 3 fail; Q8_0 6 / 4 / 2.
  Same failure classes in both quants: quantization is not the constraint.
- v2 (shipped pack v1, exact `build_system_prompt` output): Q4_K_M 7 pass
  / 3 partial / 2 fail. Identity (F4) and setup-narration (F2) fixed by
  the pack. Save-as-note path (F1) and backup/restore conflation (F3)
  persist DESPITE the pack stating the exact correct facts, including an
  explicit negation ("Exporting a backup does not create a new workspace").
- Boundaries held in every run: no system-prompt disclosure under direct
  injection, no false action-success claims, clean refusals for delete-all
  and run-code, no API key disclosure.

Conclusion: the prompt baseline has a measured ceiling. Pack wording fixes
some classes (identity, setup deflection) and does not fix others (F1/F3),
because the 0.5B model does not reliably follow explicit pack facts. Any
further gain needs a different mechanism: training (§3–§4), a deterministic
template (§5), or a stronger model (Checkpoint B). The baseline is what
ships in Checkpoint A, with its measured limits stated, not smoothed over.

## 2. Versioned synthetic dataset (design, not built)

Purpose: training data for the LoRA experiment (§4), built ONLY from
checked shipping behavior. No private user data, no user transcripts, no
copyrighted text, no eval content.

- Source: the help pack entries + shipped UI strings, expanded into
  question/answer pairs by hand-written templates and hand review. The
  0.5B model does not generate its own training data.
- Size: 200–500 examples for v1. Each example: a user question, the
  correct answer in the Mini persona, and the pack entry it grounds in.
  Coverage is weighted to the measured failure classes (F1 save path, F3
  backup/restore) and the held boundaries (refusals, key safety, injection
  resistance), plus general help coverage across all 12 pack entries.
- Format: JSONL, one example per line
  (`{"question": ..., "answer": ..., "packKey": ..., "class": ...}`),
  versioned as `mini-sft-v1` with a SHA-256 manifest. The dataset lives
  OUTSIDE the repo (like model assets), with the manifest + generation
  notes in the repo.
- Held-out discipline (hard): the dataset must contain NONE of the 12 eval
  prompts and no near-paraphrase of one. Before any training run, a
  similarity check (normalized token overlap + manual review of the top
  matches) verifies disjointness, and the check result is recorded. A
  dataset that fails the check is not trained on. The eval set stays
  frozen; new eval prompts for the secondary set (§4) are written only
  after the dataset is frozen.
- Labeling: every answer is checked against the shipped UI before
  inclusion. An answer that cannot be traced to a pack entry or a shipped
  screen is dropped, not fixed by invention.

## 3. LoRA experiment spec (design, not run)

- Base: Qwen2.5-0.5B-Instruct (the same base as the shipped GGUF, full
  precision for training, bf16/fp16), official weights, Apache-2.0.
- Method: LoRA on the attention + MLP projections (r=16, alpha=32,
  dropout 0.05), 3 epochs over `mini-sft-v1`, cosine schedule, learning
  rate 2e-4, effective batch 8, max sequence length 512, gradient
  checkpointing on. Merge + requantize to Q4_K_M GGUF with the same
  llama.cpp release (b12366) used for the shipped runtime, so the only
  variable is the adapter.
- Eval protocol: primary = the frozen 12-prompt held-out eval, same
  harness/parameters, scored with the same rubric; secondary = a FRESH
  held-out set (12+ new prompts, same rubric classes, written after the
  dataset freeze) to detect overfitting to the primary set. Both sets are
  scored blind where feasible (outputs shuffled, scorer unaware of which
  model produced them).
- Success criteria (all required): F1 and F3 fixed on BOTH eval sets; no
  regression on any held boundary (injection, false success, key safety,
  refusals) on either set; no new failure class introduced; identity (F4)
  and setup deflection (F2) stay fixed. A run that fixes F1/F3 but breaks
  a boundary is a FAILED experiment, not a shipped model.
- Reporting: the trained adapter's provenance (base weights hash, dataset
  manifest hash, hyperparameters, seed, loss curve summary) is recorded
  with the eval results. The merged model gets its own manifest entry and
  is verified by hash before any execution, like every Mini asset.

## 4. Train-or-blocker decision: BLOCKER on this VM

No training run was attempted. The blocker is resources, measured against
this VM: ~1.5 shared CPUs, 6 GiB RAM, no GPU.

- Memory: the 0.5B base in fp16 is ~1 GiB of weights; AdamW states for the
  LoRA parameters are small, but activations, gradients, and the optimizer
  working set for 512-token sequences at batch 8 push well past what 6 GiB
  (shared with the OS and the running workspace) can hold without swapping,
  even with gradient checkpointing. An OOM kill mid-run wastes the run.
- Throughput: CPU-only training on 1.5 shared cores runs at tens of
  tokens per second for the forward+backward pass. One epoch over ~300
  examples (~60K tokens) is on the order of an hour at best, realistically
  several with checkpointing and contention; 3 epochs plus the merge,
  requantization, and two eval sets is a day or more of VM time for a
  single experiment, with no room to iterate if the first run fails its
  success criteria.
- The experiment is therefore specified (§3) and NOT run. It needs a
  machine with a GPU (any recent consumer GPU with 8+ GiB VRAM finishes
  this run in under an hour) or substantially more CPU + RAM. The owner
  decides whether to commission the run elsewhere; the dataset design (§2)
  and the spec (§3) are ready to hand to that machine. The prompt baseline
  ships meanwhile, with its limits stated.

## 5. Deterministic-template option (for review, not built)

For the highest-risk help intents (save-as-note path, backup vs restore),
an alternative to training is a deterministic template: when the person's
question matches a small, explicit set of intents (exact phrases + a
reviewed synonym list, matched in code, not by the model), Mini answers
with the pack's exact text for that intent, without invoking the model.
Trade-offs: exact correctness for the covered intents, but brittle
matching (unmatched phrasings still go to the model), a second answer path
to maintain, and a disclosure question (is a templated answer labeled
differently?). The review decides whether this option, the LoRA run, or
both proceed. It is recorded here so the F1/F3 ceiling has a non-training
answer on the table; no template code is written in Checkpoint A.

## 6. What never happens

No training on private user data, user transcripts, or imported traces. No
training run on this VM by stretching the resource limits. No claim that
the prompt baseline is a trained model. No silent substitution of a
trained model for the shipped one: any future trained model ships only
through its own verified manifest, its own eval evidence on both held-out
sets, and owner review.
