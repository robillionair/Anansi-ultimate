# Operator Checkpoint 1 — Windows review acceptance

Runtime a79c09c8df0003659abe408c770464478dcdd406, baseline 47bc7b2a. Review only: preserve all delivered product code and existing probes; add independent test/evidence files.

Verify package hashes, exact tip/ancestry and protected-file preservation. Run Windows library/UI/node/static checks. Independently test that Chat identifies the model actually answering in its current mode when a different knowledge model is saved; read-only guidance remains usable without Mini inference availability; and failed/timeout evaluation runs never count as correct answers. Use synthetic local API/HTTP fixtures, no keys/cloud calls or owner data. Keep the frozen original evaluation unchanged and do not re-score its published totals under altered rules. Record actually observed results and unresolved model boundary/injection limits. Do not promote or replace the working installer.
