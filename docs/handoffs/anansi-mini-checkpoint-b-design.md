# ANANSI Mini — Checkpoint B design: guided stronger local models (DESIGN ONLY)

Status: detailed design, delivered with Checkpoint A for review. NOT IMPLEMENTED.
No code in the Checkpoint A delivery installs a runtime, downloads a model, or
executes an installer. Implementation starts only after owner review of this
design and a separate commission. The assignment names Ollama/model provisioning
as the approved direction; this design follows it and records the alternative.

## 1. Goal and non-goals

Goal: a person who has Mini working offline can choose a stronger local model
through guided steps — install a local runtime if none is present, download one
recommended model, verify it answers — without accounts, keys, the command line,
or any silent download. Mini keeps working throughout; provisioning never blocks
it and never replaces it silently.

Non-goals: cloud providers (Checkpoint C); automatic installation of any kind
(the Choose-AI record stands: automatic installation is a separate approved
design, and this design requires an explicit approval for every install step);
model downloads in the background, on entering a screen, or from a probe result;
any change to Mini assets, the workspace, or saved data; any network access
beyond the single disclosed download source per step.

## 2. User journey

Entry points: the Choose AI wizard local path (when no suitable model is
installed), Settings AI setup, and the Chat knowledge-mode empty state. All
three open the same guided flow; the flow is a sequence of disclosed steps, not
a single button:

1. Inspect: fresh hardware profile + installed runtimes/models, using the
   existing read-only discovery probes (ADR-0028). Nothing is installed.
2. Recommend: one conservative suggestion from the existing
   ModelRecommendation + FitLevel machinery (see §4). The person can pick a
   different listed model instead; the list shows size, quantization, and fit.
3. Approve runtime (only if no runtime is installed): an approval card for the
   runtime install (§3).
4. Install runtime, with progress and cancel.
5. Approve model: an approval card for the model download (§3).
6. Download model, with progress (bytes + percent) and cancel; partial files
   are removed on cancel or failure.
7. Verify: connectivity check + probe generation through the same guard that
   gates Choose-AI saves today. Only then is the choice saved as the local AI
   choice (the existing tri-state updateSettings path). Ask prefills from it.
8. Done: the flow reports what was installed, where, and how big, and offers
   removal (§6). Mini remains available; the person can switch back at any time
   through the existing local choice.

At every step the person can leave the flow; leaving cancels nothing that is
already complete and installs nothing further. A failed step leaves the previous
state intact and says so in plain language.

## 3. Consent model: the Install approval (new class)

Probes are read-only (ADR-0028) and never install. Installation needs a NEW
approval class, distinct from probe results, from Ask approvals, and from MCP
authorization cards. Each install step gets its own card, and no card bundles
two steps:

- Runtime card discloses: component name + version, source URL, download size,
  install location, what will run afterwards (a local server on loopback only),
  and that no account or key is needed.
- Model card discloses: model tag, parameter size, quantization, license,
  download size, storage location, and the fit level on this machine with the
  plain-language meaning of that fit.
- Both cards state that the step can be cancelled, that cancelling removes
  partial files, and that nothing is uploaded anywhere.

The approval is a click on the card for that exact step. Entering the flow,
viewing a recommendation, or approving one step never approves the next. The
approved parameters (URL, version/tag, expected hash) are bound to the step;
the implementation must refuse to substitute a different artifact.

## 4. Reuse: discovery, recommendations, fit levels

The flow reuses the existing machinery, unchanged in meaning:

- HardwareProfile (architecture, CPU cores, total/available RAM, free storage)
  from the existing inspection path. Free-storage preflight: the download is
  refused before starting when free storage is below the model size plus a
  margin the review sets; the refusal names the numbers.
- DiscoveredRuntime + probe_runtime for the installed-runtimes inventory.
- ModelRecommendation + FitLevel {Recommended, Comfortable, Tight,
  Insufficient} for the suggestion. The standing rules carry over: an
  Insufficient model is never auto-suggested; a Tight model is offered only with
  a warning the person explicitly acknowledges; fit explanations never claim
  headroom on insufficient, tight, or unknown fits. A saved choice is still
  honored even when a later inspection disagrees — the flow warns, it does not
  override.
- The Choose-AI save gating (connectivity-only check + probe-generation guard)
  gates the final save. The manual path with official links stays available for
  people who prefer to install the runtime themselves.

## 5. Provisioning protocol

Runtime (Ollama, Windows desktop first):

- The installer is a pinned, hash-verified package downloaded from the official
  source named on the approval card. Curl-pipe-shell and unpinned install
  scripts are forbidden: the bytes are verified (SHA-256) before any execution,
  exactly as Mini's manifest verification gates the engine.
- Installation runs with the person's explicit consent from the card, installs
  for the current user, and must not add firewall exceptions, remote access, or
  startup behavior beyond what the card disclosed. The review must confirm the
  exact Ollama service behavior on Windows (user service vs per-launch process)
  before implementation; the design requires loopback-only serving either way.
- Linux uses the same pinned-package rule; the official install script may be
  used only if its pinned contents are reviewed and hashed, never fetched live.

Model:

- The download goes through the runtime's loopback API (`POST /api/pull` with
  streaming progress for Ollama), never through a shell. Progress events are
  surfaced as bytes + percent; cancel aborts the pull and the implementation
  removes the partial blob.
- Before the model is offered as ready, its digest is checked against the
  value the runtime reports for the pulled tag, and the probe-generation guard
  runs one short generation. A digest mismatch or a failed probe means the
  model is NOT saved as the choice; the partial or corrupt artifact is removed
  or clearly quarantined, never presented as installed.

Alternative recorded for review: a GGUF sidecar for stronger models, reusing
Mini's manifest + llama-server supervision with a larger model file. It avoids
a second runtime but duplicates provisioning machinery and needs its own
download/verify/launch design. The assignment approves Ollama provisioning, so
Ollama is the designed path; the sidecar stays a documented alternative.

## 6. Failure, cleanup, and removal

- Any failure (download error, hash mismatch, probe failure, disk full) stops
  the flow at that step, removes partial artifacts, reports the failure in
  plain language with the step named, and leaves Mini and any previous local
  choice untouched. Retry re-runs from the failed step with a fresh approval.
- Settings shows installed local models with sizes and a Remove action per
  model, plus runtime removal where the platform supports it cleanly. Removal
  never touches the workspace, Mini assets, or saved choices except to clear a
  choice that named the removed model — and that clearing is disclosed before
  it happens.
- No telemetry, no usage reporting, no phoning home from the provisioning
  path. The only network requests are the disclosed downloads.

## 7. Threat boundaries (TB-B)

- TB-B1: No download or install without the step's own approval card (§3).
- TB-B2: No execution of downloaded bytes before hash/digest verification.
- TB-B3: No shell execution of model or installer text; provisioning uses
  fixed API calls and pinned packages only.
- TB-B4: No network beyond the disclosed source; no credentials anywhere in
  the flow; no keys in prompts, transcripts, notes, or logs.
- TB-B5: No silent state change: a failed or cancelled step leaves the prior
  state intact and says so.
- TB-B6: The runtime serves loopback only; no firewall or remote-access change
  without a separate disclosed approval (not designed here).
- TB-B7: Probes stay read-only; a probe result never triggers installation.

## 8. Acceptance criteria — Checkpoint B (design acceptance, AC-B)

- AC-B1: The flow starts only from an entry point the person chose, and Mini
  answers throughout provisioning.
- AC-B2: Each install step requires its own approval card disclosing exactly
  the §3 fields; approving one step never approves another.
- AC-B3: No download or install happens on entering the flow, on viewing a
  recommendation, or from any probe result.
- AC-B4: The runtime installer is hash-verified before execution; a mismatch
  aborts with no execution and no partial install presented as ready.
- AC-B5: The model download shows progress and cancel; cancel and failure
  remove partial artifacts; a digest mismatch or failed probe means the model
  is not saved as the choice.
- AC-B6: Fit rules hold: Insufficient never suggested, Tight only with an
  acknowledged warning, no headroom claim on insufficient/tight/unknown fits;
  saved choices are honored with a warning, never overridden.
- AC-B7: The choice is saved only after the connectivity check + probe
  generation pass; Ask prefills from the saved choice.
- AC-B8: Free-storage preflight refuses the download before starting when
  space is insufficient, naming the numbers.
- AC-B9: Removal of a model or runtime leaves the workspace, Mini assets, and
  other choices intact, with any choice-clearing disclosed first.
- AC-B10: No credentials, no telemetry, no network beyond the disclosed
  download source; the full flow is verifiable on Windows with a real runtime
  and a real model, and on Linux with the pinned-package rule.

## 9. Open questions for review

1. Ollama service behavior on Windows: user service or per-launch process?
   The design requires loopback-only either way; the review confirms the exact
   behavior and the uninstall story.
2. Free-storage margin for the preflight (§4): the review sets the number.
3. Model catalog: the review confirms the recommended-model list (tags,
   sizes, licenses) and whether the catalog is bundled or fetched from a
   pinned source. A fetched catalog needs its own hash/pin rule.
4. Sidecar alternative (§5): the review confirms Ollama stays the path, or
   directs the sidecar design instead. Either way, one path is implemented,
   not both at once.

## 10. What review must decide before implementation

Approve this design (including the §9 answers), confirm the Install approval
class and its card contents, and commission implementation as its own bounded
slice with its own acceptance criteria committed first. Until then, no
provisioning code is written, and the Checkpoint A delivery contains none.
