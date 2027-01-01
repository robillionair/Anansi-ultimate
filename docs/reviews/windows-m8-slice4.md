# M8 Slice 4 — Windows acceptance review (2026-10-30)

Incoming: `0b6ba0e8723edb9a223db63a00a69565d7d77b7c`, preserved from the verified bundle. Review branch: `codex/review-m8-slice4`. Owner data/previews remain untouched; builds and synthetic temporary data stay on E:. No cloud calls or generated execution.

## Acceptance defined before probes

1. Incoming collider/transfer/Forge restore/backup suites pass on Windows with unchanged assertions.
2. Selecting an old generation-time revision does not bypass the source's current Sealed/archive/project-eligibility state before a new dispatch. Genuine earlier eligible revisions remain usable while the current source is eligible.
3. Selecting a supported structured artifact whose body changes during identity remapping remains recoverable: original source snapshot bytes/hash retain provenance, restored references have explicit consistent semantics, and a second backup/fresh restore succeeds. Invalid originals refuse before publication.
4. Existing/new browser project-picker workflows preserve explicit review, exact versions, no inference on selection, and fresh restore. No native acceptance/promotion is inferred from browser results.
5. Relevant strict Clippy, formatting, contracts, UI and documentation checks pass. Scope all outcomes; no full-workspace green claim from focused checks.

Review in progress. Findings and command evidence follow after execution.
