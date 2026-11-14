# Bundled Mini Windows installer — 2026-11-14

PASS: clean-source release build, offline artifact integrity, actual extracted NSIS payload identity, native Chat workflow and packaged-engine lifecycle/refusal checks. HELD: actual install/uninstall/upgrade/shortcut/registration acceptance, because the host already has an owner installation. This is an unsigned development candidate, not whole-product or production approval.

## Build and identity

Source: 7e8dc89d1e651045e41ad38cd75361af48b6abfd, clean, from reviewed baseline 81eae8c02 with application correction 337521956 preserved. Acceptance criteria were committed before the build. Unchanged preflight passed with 8.37 GiB RAM free and 53.12 GiB free on E:, no running target processes and no occupied test lease. Fresh release cache and all temporary/build/model/test outputs are under E:/Anansi.

Existing build-verify pipeline: web exit 0 (10.40s), API exit 0 (301.49s), desktop exit 0 (399.68s), NSIS exit 0 (300.08s), total 1016.98s. Offline manifest verification passes all 7 artifact hashes and byte lengths. Packaging and release manifests agree on source and clean state. No configuration override or embedded CDP debug flag.

Delivered folder: E:/Anansi/deliveries/ANANSI-Mini-2026-11-14.

- Installer: ANANSI Ultimate_0.1.0_x64-setup.exe; 501,116,509 bytes (about 501 MB / 478 MiB).
- Installer SHA-256: 6c2802f045f9d49996e5c5a7535033d0c08bc31ac08731557dbb5d39f7e7f2d0.
- Unbundled application SHA-256: 6c58fb0bec983825d644f151699885c3519988f71626a998bbfe22318d5691df.
- Actual extracted NSIS application SHA-256: 64addd81ec6540d3dff2702c44cec925dccb8cc0e9b75b9271c4733655e42b9c, exactly matching the expected pinned-toolchain bundle-marker transformation. This is actual readback, not expectation alone.
- Configuration SHA-256: 2aa50ffa34d1ca32174f2901097a83bc3a27a9b128a280d7345ea9b65b326540.
- Authenticode: NotSigned. Version 0.1.0 alone is not sufficient identity.

## Actual installer payload

The setup executable was opened as an archive, never executed. Extraction yielded 44 files, 571,944,931 uncompressed bytes. The approved model and all 30 Windows runtime files match their independent pins; manifest and four required notices are present and all 36 Mini resources are accounted for. No asset override is needed: Mini resolves beside the extracted application.

Portable 7-Zip was obtained from the [official download page](https://www.7-zip.org/download.html), with both downloads verified against the official ip7z/7zip release asset SHA-256 metadata, then extracted without installing 7-Zip. Tool provenance and hashes are retained in mini-installer-extraction-tools.json. This verification tool is not shipped as an application dependency.

## Native UI workflow — PASS

The native driver ran the actual extracted application hash above, fresh synthetic storage and WebView2 profile, shared lease, port 19326, and no ANANSI_MINI_ASSETS override. It passed on its first invocation:

- Onboarding creates a workspace, records reviewed privacy, skips provider setup and lands on default ANANSI help mode with Mini available.
- Real local Mini answers through the actual Chat Send control; the reply is visibly labelled Mini and has no workspace citations. No API key or provider was configured.
- Real in-flight Stop discards the partial answer; Retry completes.
- Save as note persists the actual answer with Mini provenance, confirmed via native scoped readback.
- After process restart and reopening the workspace, session conversation is empty, the saved note is byte-identical, and Mini answers again through Chat.
- Observed external WebView requests after attaching the observer: zero. This is not a packet-capture or physical network-disconnection claim.

Both native screenshots were inspected as rendered images: readable white Chat, real replies and explicit local/help provenance. Raw log: mini-installer-native-ui.log. Driver: qualification/mini-installer-7e8dc89d1/native-mini-ui.mjs. Screenshots: native-mini-chat.png and native-mini-restarted.png.

## Native packaged-engine lifecycle — PASS

A separate fresh-root invocation of scripts/reviewer-mini-native.mjs against the same actual extracted payload, on port 19327, passed all four scenarios: default-resource-path real inference and normal close; real inference and forced parent termination with owned engine gone; missing assets refused with zero engine children; runtime replaced in a copy of the extracted assets with its adjacent hashes rewritten, refused before execution with zero engine children. Replacement fixture bytes were never executed. No retries or weakened assertions were required. Log: mini-installer-lifecycle.log.

After qualification, target applications/sidecars are gone, ports 19326/19327 are free and the shared lease is released. Owner uninstall/remembered-location key fingerprints match before and after. The setup executable and any uninstaller were not executed; no owner shortcuts, registration or data were replaced by the qualification.

## Delivery and limits

The installer delivery copy was SHA-256 verified. START-HERE.txt, packaging.json, checksum sidecars and evidence accompany it. Shared log copies redact the user-profile path prefix; raw local evidence is retained. Build artifacts and full raw evidence remain at E:/Anansi/qualification/mini-installer-7e8dc89d1 and E:/Anansi/evidence.

Mini is bundled, so basic help chat needs no Ollama or API key. Existing WebView2 is required, or internet for the embedded Microsoft bootstrapper to install it. Larger-model automatic provisioning and cloud Chat remain Checkpoints B/C, not features of this installer. Chat remains session-only unless explicitly saved as a note. Personality is help-pack/prompt conditioning, not fine-tuning; content-quality limitations from the prior evaluation remain.

Actual installation/uninstallation/upgrade, customer clean-machine behavior, signing/reputation and standing security/product gates remain open. Existing host registration prevents the guarded install verifier from running safely, and no Windows Sandbox command was available. No guard was bypassed and no whole-checkpoint/production approval is invented. The owner installation and running-preview paths were left untouched. No cloud inference, credentials, pushes or public release.
