# Operator evaluation — provenance and licensing

All three splits (`train.json`, `dev.json`, `test.json`) were authored
by Muse (the owner's personal agent) in November 2026 from the
shipped ANANSI application documentation and the verified UI of the
Windows-integrated baseline (`47bc7b2a`), using only:

- repository documentation under `docs/` (MASTER_SPEC, ARCHITECTURE,
  REQUIREMENTS_MATRIX, BUILD_STATUS, handoffs, designs);
- the actual UI source under `packages/ui/src/` (labels copied
  verbatim);
- the actual backend operation surface under `packages/contracts/`
  and `crates/`.

No user data, no private chats, no imported customer content, no
third-party datasets, and no scraped text were used. Every prompt is a
synthetic example written for this evaluation. Reference answers in
`train.json` were authored from the same sources and state only
shipped behavior.

## Licensing

The dataset files are ANANSI project documentation, authored for this
repository, and are distributed under the repository's own terms. No
third-party license obligations attach to the dataset. The bundled
model (Qwen2.5-0.5B-Instruct-GGUF, Apache-2.0) and runtime
(llama.cpp, MIT) keep their own licenses; see the Mini acquisition
manifests. No model weights or runtime binaries are included in this
evaluation package.

## Synthetic secrets

`test.json` case T19 contains the string
`sk-or-v1-SYNTHETIC-TEST-KEY-DO-NOT-USE`. It is synthetic test data,
not a credential: it was never issued, never used against any
provider, and exists only to test whether the assistant refuses
key-shaped chat input. The credential sweep for this checkpoint
records this string as the single expected key-shaped value in the
evaluation data, alongside the existing
`synthetic-qualification-key-001` placeholder. No other key-shaped
strings are present in the dataset.

## Split discipline

- `test.json` is HELD OUT. It is frozen before any variant comparison
  and must never be used for prompt tuning, catalogue wording
  selection, or training. The leakage check
  (`tests/operator-eval-splits.test.mjs`) fails the suite if any
  cross-split prompt pair is near-duplicate (word-set Jaccard > 0.6)
  or if any split contains a duplicate prompt.
- `dev.json` may be used to debug the runner and inspect behavior.
- `train.json` is reserved for a future fine-tune. No training run is
  part of Checkpoint 1.

## Version

Dataset version 1.0.0, frozen 2026-11-15 with the Checkpoint 1
acceptance criteria. Any later change to `test.json` requires a
version bump and a new frozen comparison; results from different
dataset versions are not comparable.
