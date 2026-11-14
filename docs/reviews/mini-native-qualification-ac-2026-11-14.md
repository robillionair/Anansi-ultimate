# Mini packaging repair — Windows integration acceptance

Reviewed delivery runtime 0737d2802beb3c2cd2bf8be2305e8c6ff9e4d6f7. Review-only plan before any integration correction.

1. Verify incoming ZIP, all manifest hashes, bundle tip and ancestry; retain unchanged reviewer probes.
2. Require packaging probe, shared-pin drift and focused packaging tests green; real acquired model/runtime must pass backend validation and packaging. Missing assets and replacement runtime plus rewritten manifest must refuse before execution.
3. Compile the real Windows desktop/Tauri hook. If a narrow Windows-only compilation issue is reproduced, record the original failure, correct only that integration issue, and rebuild; do not introduce features or change trust checks.
4. Using a separate candidate data root/UDF, exact binary hash, shared application-test lease and bundled resource resolution without an override, obtain a real local Mini response; prove normal window close and abrupt parent termination remove the owned sidecar. No keys, paid calls or owner files.
5. Native missing/tampered override fixtures must report unavailable and refuse starting a sidecar. Never execute replacement bytes. These fixture checks do not constitute installed-NSIS acceptance.
6. Preserve all failures and actual observed counts. Record remaining installer/native/browser gates separately; a source/test pass is not a whole-product certification. Keep the existing installer/preview untouched. No B/C work.
