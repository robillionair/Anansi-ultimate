# Normal-mode Windows installer build — 2026-11-13

Build PASS. Automated native verification PASS on rerun plus the separate Normal-mode native UI workflow. This is not clean-machine installation or production approval.

## Frozen source and build

Clean source `7b1b2f81949f4b73877d283fda194b4f5be2c130`, application runtime `9c9d9824dc387fc96754fd555172d66780f5de69`. Unchanged preflight PASS: 9.27 GiB RAM free, toolchains present, no target processes or occupied application-test lease. Criteria recorded before building at `E:/Anansi/qualification/normal-mode-7b1b2f819/BUILD-CRITERIA.md`. Fresh isolated cargo cache, temp and artifacts on E:. No demo flag or TAURI_CONFIG override.

Existing build-verify pipeline: web exit 0 (20.30s), release API exit 0 (283.17s), desktop standalone exit 0 (382.33s), NSIS installer exit 0 (76.81s); total 767.16s. Offline verification PASS, 7/7 artifact hashes and sizes. installer-checksums PASS; source and clean state agree across both manifests, as do installer/standalone/expected normalized NSIS payload identities. Authenticode status: NotSigned.

## Delivered identities

Folder: `E:/Anansi/deliveries/ANANSI-Normal-Mode-2026-11-13`.

- Installer: `ANANSI Ultimate_0.1.0_x64-setup.exe`, 10,579,623 bytes.
- Installer SHA-256: `023b473ca6eb5b6686949b964f06c6dd2d909870828a9cc2186fbcaa2e5ddcbc`.
- Standalone app SHA-256: `031570bdc6f3ccbc909f99bda1d7b71ac2b6246910faf55e77dae616b860a53e`.
- Expected normalized NSIS payload SHA-256: `5f79b02875c7841651cf45b0f29c93d68f6cbe069455031048c1c36e81d8bce0`. This is the pinned Tauri bundle-marker transformation, not a new installed-payload readback.
- packaging.json, verified-identity.json, SHA256SUMS and START-HERE.txt accompany the installer. The delivered copy was hash-verified against the build artifact. Version 0.1.0 alone is not its identity.

## Native evidence and retained failure

Original unmodified native-candidate-acceptance harness first passed readiness, shell denial, workspace/memory/search, real artifact id/readback, cross-workspace refusal and completed backup, then failed reconnecting CDP after restart (ECONNREFUSED on 19323). That log is retained as native-ipc-attempt1.log. No application defect or root cause was established; the failure is not erased or claimed fixed.

One unmodified rerun against the same binary with fresh synthetic storage/UDF passed all 7 checks, including memory and exact artifact persistence after restart. Separately, the external native-normal-ui driver passed actual native onboarding, pre-workspace Connection details/Back, shared Choose-AI skip path, exact five-entry Normal navigation, saving a note, and reopening the same workspace/note after process restart. Its shutdown waits for its own CDP endpoint to disappear before relaunch. Both native screenshots were captured; the Chat screenshot was visually inspected. No real inference or credentials were used. The harness synthetic vault provider is not production credential-store evidence.

Qualification root: `E:/Anansi/qualification/normal-mode-7b1b2f819`; native logs, driver, screenshots, manifests and preflight are retained there. Owned candidate processes exited, ports 19323/19324 were confirmed free, shared lease released. Existing installed application and owner data were not replaced or migrated.

## Limits

The installer has been built and integrity-verified, not installed/uninstalled in this phase. Clean-VM/SmartScreen/upgrade, installed-workflow adaptation, native fresh restore, actual credential-store/provider/model observations and standing product gates remain open. The old installer evidence does not transfer automatically. Signing/reputation is not claimed; Windows/browser warnings remain possible. Chat stays local-model-only and session-only; no model weights, OAuth enablement, generated-code execution, public release or Git push is part of this delivery.
