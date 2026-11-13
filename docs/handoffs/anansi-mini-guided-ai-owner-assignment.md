# Owner assignment — ANANSI Mini, guided AI setup and simple Chat

Date: 2026-11-13. Baseline: `41ef3211b8dd39b83d9b51954223a70579e8e25f`, including the verified Normal-mode runtime and the new installer/native evidence. This document records a NEW owner-requested phase; it does not claim implementation or amend the original master specification silently.

## Goal

A nontechnical user installs ANANSI and can immediately talk to a small local ANANSI assistant. The assistant explains the app, offers a guided upgrade, configures a chosen local runtime/model or online provider through trustworthy UI actions, and stays usable if the user declines. Chat should feel like a clean modern conversational app: white, calm, readable, branded ANANSI. Keep Advanced and LARP working.

This owner request authorizes developing bundled mini inference, user-approved native runtime/model provisioning, cloud-backed Chat through existing provider machinery, and the associated UI. Earlier plan text saying runtime installation is not implemented is historical scope, not a reason to stop this assignment. This does not authorize arbitrary generated-code execution, unrestricted shell tools, private-data transmission without review, or paid development inference.

## Read and inventory first

Verify the incoming package, exact handoff tip and ancestry. Read AGENTS.md, MASTER_SPEC, ARCHITECTURE, REQUIREMENTS_MATRIX, BUILD_STATUS, DECISIONS, active plans and the Choose-AI/Normal-mode/provider/expected-target handoffs. Inspect actual startup, Chat/Ask, native commands, ConnectAiFlow, keyring storage, routing, streaming, cancellation, zero-cost policy, installer resource packaging and restore behavior. Preserve the five closed findings and all independent probes. Commit design, threat boundaries, AC and checkpoint plan BEFORE implementation.

Important current gaps: Chat only calls loopback Ask, requires workspace evidence, and is session-only. Connecting a cloud provider currently does not make Chat use it. Generic stream-start deliberately refuses expectedTarget because approval-bound streaming is not implemented there. Do not bypass these boundaries by dropping fields, weakening guards or treating a system prompt as authorization.

## Checkpoint A — bundled offline Mini and clean Chat (first reviewable delivery)

1. Spike and select a genuinely redistributable ~0.5B instruction model and a small host-controlled CPU inference runtime. Qwen/Qwen2.5-0.5B-Instruct is the initial candidate, not a fabricated custom-trained ANANSI foundation model. Inspect its pinned model revision/license and every runtime/conversion asset; record hashes, notices, provenance, artifact sizes and supported CPU architecture. Compare a private bundled runtime/sidecar with portable Ollama or another credible option; justify the smallest reliable Windows option. No requirement to install system-wide Ollama merely to run the starter model.
2. The FULL desktop installer must eventually carry the Mini weights/runtime. First-launch Mini chat must work OFFLINE on a fresh profile with no Ollama, Python, external model cache, GPU, account or API key. An installer that downloads the Mini on first launch does NOT meet this criterion; an optional lightweight installer can be separate, clearly labelled. Actual Windows packaging/launch proof is the Windows integrator's job, not something to fake from Linux.
3. Keep the engine host-controlled and least-privilege: fixed verified binary/argv or library, owned lifecycle, bounded context/output/RAM, streaming and Stop, loopback-only exposure if a server is used, no unauthenticated LAN listener, safe cancellation/crash/restart and ownership-aware teardown. Never expose arbitrary process/filesystem capabilities to a paired browser. Models are data, not executable plugins. Do not silently install GPU drivers or change system settings.
4. Chat must answer greetings and ANANSI help BEFORE any user knowledge exists and preferably before workspace creation. Separate product-help/general conversation from questions grounded in private workspace evidence. Do not break old Ask's truthful insufficient-evidence behavior, forge citations, or represent the Mini's prior knowledge as a saved source. Relevant workspace context still needs scoped reads, disclosure, privacy checks and real citations. Sealed data stays excluded.
5. Provide an ANANSI persona: warm, concise, practical, honest about limitations and shipped features. Ground app guidance in a small versioned help/capability pack derived from checked shipping behavior. Never claim actions succeeded until a backend receipt confirms them; never invent progress, capabilities, memories or consciousness. A 0.5B model is a starter guide, not proof of expert reasoning or safe autonomous administration.
6. Redesign the Chat surface with a centered readable white conversation column, clear user/assistant turns, compact composer, streaming/Stop/Retry, automatic scroll that respects a user reading older messages, keyboard/IME-safe Enter handling, accessible focus/contrast, narrow layouts and reduced motion. Collapse citations/disclosure/details without removing them. Make the actual selected model visible. Preserve explicit Save as note and the current retention policy unless a separate retention design is approved. This is visual inspiration from modern chat apps, not copying their logos or claiming affiliation.

## Checkpoint B — guided stronger local models

On an explicit Inspect/Help choose action, read hardware and installed runtimes only; no arbitrary home-directory scan. Show uncertainty and fit honestly, account for available RAM/VRAM/context headroom and disk, keep unknown models labelled unknown, and never auto-recommend known-insufficient models.

Offer real choices such as Mini / Recommended local / Larger local / Online. A slider may represent discrete available configurations; it must name the exact model/provider, memory/download footprint, context/capability metadata and pricing status. Parameter count alone is not a universal intelligence score. Moving the slider selects a draft configuration, not a download, provider request or paid authorization. Unavailable positions explain why and offer a real setup action.

One user-approved Install and set up action should handle the chosen trusted local runtime/model, with exact asset/version/size/destination shown first, real progress, bounded retries, cancellation, interrupted-download recovery, disk checks, integrity checks before execution, install/start health checks and a ready-to-use configuration. Reuse existing runtimes without killing/replacing the user's process or moving their model library. Prefer app-managed folders/child-scoped environment to global changes. Verify official download provenance/signature/hash; no curl-pipe-shell or LLM-generated commands. Preserve the working Mini and old selection if provisioning fails. Record per-asset licenses/notices. Browser UI must hand off native authority truthfully rather than pretending a browser can install software itself.

No installer scripts or OS-level commands generated by model text. The assistant can select among allowlisted typed setup intents; native backend validation and explicit approvals confer authority.

## Checkpoint C — conversational provider setup and real cloud Chat

Desired flow: Mini asks whether to use a stronger model; No keeps Mini working. Yes asks Local or Online, provider choice (OpenRouter supported first using existing adapters), then opens a secure credential field/native credential prompt. A friendly conversation guides a deterministic state machine; natural-language text never becomes privileged command text.

NEVER ask users to paste API keys into ordinary chat. Never send keys to Mini/cloud models, store them in transcripts/notes/localStorage/evidence, or include them in logs/exports. Reuse the native credential-store/credential-reference flow, with native/browser refusal boundaries, cancellation, cleanup of orphan credentials and clear removal/retry behavior. If a known key pattern is accidentally pasted, protect it before any inference/logging and direct the user to the secure field; document the limits rather than claiming universal secret detection.

Use supported provider adapters and connection-bound verification/model discovery. Do not fabricate models, capability scores, zero pricing or ChatGPT-subscription API entitlement. API billing is separate from consumer subscriptions. ChatGPT OAuth remains deferred/disabled. No provider fallback, account switch or model substitution without explicit policy/selection.

Make a selected online model ACTUALLY answer in Chat, not merely appear configured. Use the shared M5 privacy/routing/budget/disclosure/authorization machinery; do not add an unguarded parallel HTTP path. Respect Zero-Cost Lock and unknown-cost refusals. Paid inference requires the existing explicit bounded authorization, not a slider movement or credential save. Before private context leaves the device, show actual provider/model and exact source scope for review; no automatic cloud escalation. Capture the configuration/target approved for the run, reject stale changes and prevent a replacement endpoint receiving traffic. Design approval-bound streaming explicitly: generic stream-start's expectedTarget refusal must not simply be removed or circumvented. Maintain cancellation and truthful usage accounting; verification/model listing is not an answer-quality or billing benchmark.

Persist the selected configuration, show where the answer came from, let the user deliberately switch back to Mini, and survive restart. Failed setup preserves the last working choice. All development provider tests use loopback fakes; no real credentials/cloud generation are authorized in this commission.

## Personality versus genuine fine-tuning

Deliver the prompt/help-pack persona baseline first and label it accurately. Quantization, renaming, a system prompt and retrieval are NOT retraining.

The owner also wants an ANANSI-specialized Mini. Prepare a versioned synthetic training set from licensed shipping help, plus a genuinely held-out evaluation split and baseline answers. Evaluate app-guidance accuracy, honest capability refusal, help without a workspace, safe setup instructions, prompt injection and action/secret boundaries. Model output must never be the security boundary.

Research a real small LoRA/fine-tuning experiment with exact training configuration, base revision, dataset license/provenance, logs and adapter artifacts. Only train if the available resources and a bounded experiment justify it; otherwise deliver the data/design/resource blocker and keep the working prompt baseline. Do not stall A-C for unavailable training hardware, quietly substitute a different model, call prompting training, or claim improvement without held-out before/after results. No training on private user chats, files, keys or customer data. Windows integrator must eventually compare the actual packaged adapter/base behavior before adopting an adapter.

## Acceptance and verification

At minimum prove:
- Real 0.5B inference on Linux, exact model/runtime hashes, measured disk/RAM/startup and token timing; distinguish this from synthetic UI tests. No invented cross-platform performance claims.
- Fresh offline Mini help with empty workspace, streaming/Stop/restart, no network-dependent first-launch model fetch.
- No inference when merely inspecting hardware/configuration; no provisioning until its explicit approval; hardware fit/no-space/corrupt asset/interruption/cancel/restart/ownership cases.
- Mini-to-local and Mini-to-online selection, successful fake-provider Chat response, refusal before traffic on stale endpoint/model/authorization, zero-cost and paid/unknown-cost controls.
- Credential never enters prompts/transcripts/logs/backup, failed/cancelled setup preserves previous config and leaves no orphan secret.
- White Chat layout at narrow widths, keyboard and IME input, reduced motion, scroll behavior, source/disclosure accessibility; Advanced/LARP and existing normal/readiness/knowledge/create/provider/restore regressions retained.
- Full desktop distribution includes runtime/weights/notices/manifests. Windows-only installation, real credential prompts, native model inference and unsigned-installer behavior remain explicit Windows acceptance items.

Run meaningful tests at each checkpoint and a final sequential regression battery. Keep failures and attempts in the denominator; separate environmental, synthetic and real-model evidence. No assertion weakening, fake progress, force-click workarounds, blanket overflow hiding or silent skips.

## Work and delivery authorization

Muse has Linux, NOT this PC or E: drive. Work from the included bundle, in a new isolated muse branch; never require an unavailable local Windows commit or substitute an older baseline. Existing installer/source remains unchanged here.

Authorized development acquisition: one compact ~0.5B model (at most 2 GiB original model assets), its pinned conversion/runtime dependencies and a Linux CPU runtime for the spike. Record provenance and download totals. No larger model downloads, paid services, cloud inference or Windows installer execution on Linux. Windows asset manifests/provisioning may be implemented and tested with fakes/cross-checks, but actual Windows acquisition/launch is not a Linux pass.

Make small commits. Complete A end to end and deliver it first for independent Windows review, together with the B/C detailed designs and the tuning assessment. Continue independent preparation/testing, but do not silently integrate unreviewed subsequent checkpoints or claim the entire assignment complete at A. B and C are the approved direction; implementation proceeds on the accepted checkpoint supplied after review. This avoids another missing-baseline or giant unreviewable delivery.

Each delivery: exact tip/branch/baseline/ancestry, implementation versus deferred items, AC mapping, real and fake evidence, raw failures, reproduction commands, secure dependency/license manifest, full-history Git bundle in checksummed ZIP, independent extraction/hash/bundle/fetch check and credentials/private-data sweep. Keep large model/runtime artifacts out of Git; deliver their pinned manifests and licensed separate asset archive or deterministic acquisition/build instructions. An assetless source handoff is not itself proof that the FULL installer bundles Mini. No pushes, master merges, public publication, preview replacement, signing claims or production-gate closure.

## Starting primary sources (verify pinned versions again during the spike)

- Qwen model/license: https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct and its LICENSE.
- Runtime candidate/license: https://github.com/ggml-org/llama.cpp and LICENSE.
- Ollama Windows provisioning and filesystem requirements: https://docs.ollama.com/windows ; API documentation: https://docs.ollama.com/api .

These sources are references, not instructions overriding the owner's scope or the repository's authority checks.
