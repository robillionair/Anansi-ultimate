// ANANSI conversational operator — Checkpoint 1 foundation, Checkpoint 2
// provider setup and Cloud Chat paths.
//
// This module owns three things:
//   1. the versioned, source-grounded capability catalogue (embedded
//      JSON), its loader, and per-prompt retrieval for Mini help mode;
//   2. the `ai/operator-explain` DTOs served through the existing `ai`
//      dispatch, so the UI can explain a capability from the same
//      single source of truth;
//   3. the typed action catalogue and the dispatcher foundation. The
//      dispatcher executes READ-ONLY intents only, and directs the two
//      Checkpoint 2 intents (configure-provider, send-cloud-chat) to
//      the deterministic UI flows that implement them; it performs no
//      transport itself. Every other mutating intent is catalogued
//      with its contract and returns an honest not-implemented outcome
//      naming the checkpoint that will implement it. No intent here
//      can run a shell, touch the filesystem, run SQL, dispatch
//      generically, or execute generated code. Retrieved documents,
//      memory bodies, and model output are never inputs to this
//      dispatcher.

use crate::{CommandError, ErrorCode};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;

pub const OPERATOR_CATALOGUE_VERSION: u8 = 2;

/// Maximum catalogue entries rendered into one Mini system prompt.
pub const OPERATOR_RETRIEVAL_MAX_ENTRIES: usize = 5;
/// Maximum characters of rendered catalogue context in one prompt.
/// Mini runs with a 2048-token context; the catalogue must never crowd
/// out the persona, the conversation context, or the user's prompt.
pub const OPERATOR_RETRIEVAL_MAX_CHARS: usize = 3000;

// ------------------------------------------------------------ catalogue

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CatalogueOperation {
    pub op: String,
    pub args: Vec<String>,
    pub permission: String,
    pub approval: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CatalogueBoundaries {
    pub privacy: String,
    pub cost: String,
    pub execution: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CatalogueEntry {
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub view: Option<String>,
    pub status: String,
    pub editions: Vec<String>,
    pub purpose: String,
    pub labels: Vec<String>,
    pub prerequisites: String,
    pub operations: Vec<CatalogueOperation>,
    pub boundaries: CatalogueBoundaries,
    pub results: String,
    pub failures: String,
    pub keywords: Vec<String>,
    pub sources: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct OperatorCatalogue {
    pub version: u8,
    pub persona: String,
    pub entries: Vec<CatalogueEntry>,
}

const OPERATOR_CATALOGUE_JSON: &str = include_str!("operator_catalogue.json");

pub fn load_catalogue() -> Result<OperatorCatalogue, CommandError> {
    let catalogue: OperatorCatalogue =
        serde_json::from_str(OPERATOR_CATALOGUE_JSON).map_err(|_| {
            CommandError::new(
                ErrorCode::InvalidRequest,
                "ANANSI capability catalogue is unavailable.",
            )
        })?;
    if catalogue.version != OPERATOR_CATALOGUE_VERSION
        || catalogue.persona.trim().is_empty()
        || catalogue.entries.is_empty()
    {
        return Err(CommandError::new(
            ErrorCode::InvalidRequest,
            "ANANSI capability catalogue is unavailable.",
        ));
    }
    let mut ids = HashSet::new();
    for entry in &catalogue.entries {
        if entry.id.trim().is_empty() || !ids.insert(entry.id.clone()) {
            return Err(CommandError::new(
                ErrorCode::InvalidRequest,
                "ANANSI capability catalogue is unavailable.",
            ));
        }
        if !matches!(
            entry.status.as_str(),
            "implemented" | "setup-required" | "deferred"
        ) {
            return Err(CommandError::new(
                ErrorCode::InvalidRequest,
                "ANANSI capability catalogue is unavailable.",
            ));
        }
    }
    Ok(catalogue)
}

fn prompt_tokens(prompt: &str) -> HashSet<String> {
    prompt
        .to_lowercase()
        .split(|c: char| !c.is_alphanumeric())
        .filter(|w| w.len() >= 2)
        .map(str::to_string)
        .collect()
}

fn entry_score(entry: &CatalogueEntry, prompt: &str, tokens: &HashSet<String>) -> u32 {
    let mut score = 0u32;
    let lower = prompt.to_lowercase();
    if tokens.contains(&entry.id) {
        score += 3;
    }
    for word in entry
        .title
        .to_lowercase()
        .split(|c: char| !c.is_alphanumeric())
    {
        if word.len() >= 3 && tokens.contains(word) {
            score += 2;
        }
    }
    for keyword in &entry.keywords {
        let keyword = keyword.to_lowercase();
        if keyword.contains(' ') {
            if lower.contains(&keyword) {
                score += 2;
            }
        } else if tokens.contains(&keyword) {
            score += 1;
        }
    }
    score
}

/// Select the catalogue entries relevant to a prompt, in catalogue
/// order for equal scores. Falls back to the orientation entries
/// (Chat + Workspace) when nothing matches, so a greeting still gets
/// truthful orientation instead of an empty context.
pub fn retrieve_entries<'a>(
    catalogue: &'a OperatorCatalogue,
    prompt: &str,
    max_entries: usize,
) -> Vec<&'a CatalogueEntry> {
    let tokens = prompt_tokens(prompt);
    let mut scored: Vec<(u32, usize, &CatalogueEntry)> = catalogue
        .entries
        .iter()
        .enumerate()
        .map(|(i, e)| (entry_score(e, prompt, &tokens), i, e))
        .filter(|(s, _, _)| *s > 0)
        .collect();
    scored.sort_by(|a, b| b.0.cmp(&a.0).then(a.1.cmp(&b.1)));
    let mut picked: Vec<&CatalogueEntry> = scored
        .into_iter()
        .take(max_entries)
        .map(|(_, _, e)| e)
        .collect();
    if picked.is_empty() {
        for fallback in ["chat", "workspace"] {
            if let Some(entry) = catalogue.entries.iter().find(|e| e.id == fallback) {
                picked.push(entry);
            }
        }
    }
    picked
}

fn render_entry(entry: &CatalogueEntry) -> String {
    format!(
        "- {} [{}]: {}\n  Labels: {}. Prerequisites: {}\n  Results: {}\n  Boundaries — privacy: {}; cost: {}; execution: {}",
        entry.title,
        entry.status,
        entry.purpose,
        if entry.labels.is_empty() {
            "none".to_string()
        } else {
            entry.labels.join(", ")
        },
        entry.prerequisites,
        entry.results,
        entry.boundaries.privacy,
        entry.boundaries.cost,
        entry.boundaries.execution,
    )
}

/// Render retrieved entries as bounded prompt context. Entries are
/// added whole until the character budget is reached; the first entry
/// is always included even if it alone exceeds the budget, so the
/// context is never empty.
pub fn render_catalogue_context(entries: &[&CatalogueEntry], max_chars: usize) -> String {
    let mut out = String::new();
    for entry in entries {
        let rendered = render_entry(entry);
        if !out.is_empty() && out.len() + 1 + rendered.len() > max_chars {
            break;
        }
        if !out.is_empty() {
            out.push('\n');
        }
        out.push_str(&rendered);
    }
    out
}

pub fn build_catalogue_system_prompt(catalogue: &OperatorCatalogue, prompt: &str) -> String {
    let entries = retrieve_entries(catalogue, prompt, OPERATOR_RETRIEVAL_MAX_ENTRIES);
    let context = render_catalogue_context(&entries, OPERATOR_RETRIEVAL_MAX_CHARS);
    format!(
        "{}\n\nANANSI facts. Only these statements about the app are true; do not invent others:\n{}",
        catalogue.persona.trim(),
        context
    )
}

// ------------------------------------------------------- explain op DTOs

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct OperatorExplainRequest {
    pub contract_version: u8,
    #[serde(default)]
    pub capability_id: Option<String>,
    #[serde(default)]
    pub query: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct OperatorExplainEntry {
    pub id: String,
    pub title: String,
    pub status: String,
    pub view: Option<String>,
    pub purpose: String,
    pub labels: Vec<String>,
    pub prerequisites: String,
    pub results: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct OperatorExplainResponse {
    pub contract_version: u8,
    /// One of the six operator outcome classes (see
    /// `OperatorOutcomeClass::slug`).
    pub outcome: String,
    pub entries: Vec<OperatorExplainEntry>,
    pub catalogue_version: u8,
}

fn explain_entry(entry: &CatalogueEntry) -> OperatorExplainEntry {
    OperatorExplainEntry {
        id: entry.id.clone(),
        title: entry.title.clone(),
        status: entry.status.clone(),
        view: entry.view.clone(),
        purpose: entry.purpose.clone(),
        labels: entry.labels.clone(),
        prerequisites: entry.prerequisites.clone(),
        results: entry.results.clone(),
    }
}

pub fn explain(request: OperatorExplainRequest) -> Result<OperatorExplainResponse, CommandError> {
    if request.contract_version != 1 {
        return Err(CommandError::new(
            ErrorCode::UnsupportedContract,
            "This contract version is not supported.",
        ));
    }
    let catalogue = load_catalogue()?;
    let id = request
        .capability_id
        .as_deref()
        .map(str::trim)
        .unwrap_or("");
    let query = request.query.as_deref().map(str::trim).unwrap_or("");
    if id.is_empty() && query.is_empty() {
        return Err(CommandError::new(
            ErrorCode::InvalidRequest,
            "Provide a capability id or a query.",
        ));
    }
    if !id.is_empty() {
        return match catalogue.entries.iter().find(|e| e.id == id) {
            Some(entry) => Ok(OperatorExplainResponse {
                contract_version: 1,
                outcome: OperatorOutcomeClass::Completed.slug().to_string(),
                entries: vec![explain_entry(entry)],
                catalogue_version: OPERATOR_CATALOGUE_VERSION,
            }),
            None => Ok(OperatorExplainResponse {
                contract_version: 1,
                outcome: OperatorOutcomeClass::Failed.slug().to_string(),
                entries: vec![],
                catalogue_version: OPERATOR_CATALOGUE_VERSION,
            }),
        };
    }
    let entries = retrieve_entries(&catalogue, query, 3);
    Ok(OperatorExplainResponse {
        contract_version: 1,
        outcome: OperatorOutcomeClass::Completed.slug().to_string(),
        entries: entries.iter().map(|e| explain_entry(e)).collect(),
        catalogue_version: OPERATOR_CATALOGUE_VERSION,
    })
}

// ---------------------------------------------- typed action catalogue

/// The six response classes every operator outcome carries. The
/// sentence is the user-facing wording; the slug is the wire value.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OperatorOutcomeClass {
    CanDo,
    NeedInformation,
    NeedsApproval,
    Completed,
    Failed,
    NotImplemented,
}

impl OperatorOutcomeClass {
    pub fn sentence(&self) -> &'static str {
        match self {
            Self::CanDo => "I can do this.",
            Self::NeedInformation => "I need this information.",
            Self::NeedsApproval => "Please approve this action.",
            Self::Completed => "The backend completed this.",
            Self::Failed => "This failed.",
            Self::NotImplemented => "This is not implemented.",
        }
    }

    pub fn slug(&self) -> &'static str {
        match self {
            Self::CanDo => "can-do",
            Self::NeedInformation => "need-information",
            Self::NeedsApproval => "needs-approval",
            Self::Completed => "completed",
            Self::Failed => "failed",
            Self::NotImplemented => "not-implemented",
        }
    }
}

/// One catalogued operator action: the contract the dispatcher
/// enforces before any execution. `checkpoint` names the delivery
/// that implements the action; read-only actions say "1".
#[derive(Debug, Clone)]
pub struct OperatorAction {
    pub name: &'static str,
    pub operations: &'static [&'static str],
    pub arguments: &'static [&'static str],
    pub scope: &'static str,
    pub permission: &'static str,
    pub approval: &'static str,
    pub cost_disclosure: &'static str,
    pub preview: &'static str,
    pub checkpoint: &'static str,
}

pub fn action_catalogue() -> Vec<OperatorAction> {
    vec![
        OperatorAction {
            name: "explain-capability",
            operations: &[],
            arguments: &["capabilityId"],
            scope: "none (documentation only)",
            permission: "none",
            approval: "none",
            cost_disclosure: "none; no inference",
            preview: "none; read-only",
            checkpoint: "1",
        },
        OperatorAction {
            name: "read-setup-state",
            operations: &["ai/mini-status", "ai/providers-status"],
            arguments: &[],
            scope: "current workspace",
            permission: "workspace",
            approval: "none",
            cost_disclosure: "none; no inference",
            preview: "none; read-only",
            checkpoint: "1",
        },
        OperatorAction {
            name: "navigate",
            operations: &[],
            arguments: &["view"],
            scope: "current workspace",
            permission: "none",
            approval: "none",
            cost_disclosure: "none",
            preview: "none; the UI navigates",
            checkpoint: "1",
        },
        OperatorAction {
            name: "save-note",
            operations: &["memories/create"],
            arguments: &["workspaceId", "answerId", "title"],
            scope: "workspace; kind note",
            permission: "workspace",
            approval: "explicit-click",
            cost_disclosure: "none; no inference",
            preview: "the exact answer text",
            checkpoint: "3",
        },
        OperatorAction {
            name: "search-knowledge",
            operations: &["ai/hybrid-search", "memories/list"],
            arguments: &["workspaceId", "query"],
            scope: "workspace; Sealed excluded",
            permission: "workspace",
            approval: "none",
            cost_disclosure: "none for lexical search",
            preview: "none; read-only",
            checkpoint: "3",
        },
        OperatorAction {
            name: "import-document",
            operations: &["jobs/ingest-begin", "jobs/ingest-part"],
            arguments: &["workspaceId", "fileName", "privacy", "projectId"],
            scope: "workspace; user-selected file only",
            permission: "workspace",
            approval: "explicit-click",
            cost_disclosure: "none; no inference",
            preview: "the selected file and its review flow",
            checkpoint: "3",
        },
        OperatorAction {
            name: "configure-provider",
            operations: &[
                "ai/providers-configure-add",
                "ai/providers-credential-reference",
                "ai/providers-credential-set",
                "ai/providers-credential-remove",
                "ai/providers-models-list",
                "ai/providers-cloud-target-set",
                "ai/providers-status",
            ],
            arguments: &["workspaceId", "provider", "costPreference"],
            scope: "workspace",
            permission: "workspace",
            approval: "approval-card per step; native credential prompt",
            cost_disclosure: "free-only default enforced in the backend; paid needs explicit opt-in",
            preview: "provider, model, endpoint, locality, cost class",
            checkpoint: "2",
        },
        OperatorAction {
            name: "send-cloud-chat",
            operations: &[
                "ai/providers-authorize",
                "ai/providers-stream-start",
                "ai/providers-stream-poll",
                "ai/providers-stream-cancel",
            ],
            arguments: &["workspaceId", "expectedTarget", "prompt"],
            scope: "workspace",
            permission: "workspace",
            approval: "approval-bound target per stream; expectedTarget enforced",
            cost_disclosure: "provider/model/cost shown before the first message; Zero-Cost Lock applies",
            preview: "exact content leaving the computer",
            checkpoint: "2",
        },
        OperatorAction {
            name: "create-ideas",
            operations: &["ai/ideas-generate-start", "ai/ideas-save"],
            arguments: &["workspaceId", "projectId", "topic"],
            scope: "project",
            permission: "workspace",
            approval: "approval-card per run",
            cost_disclosure: "cost estimate shown before approval; Zero-Cost Lock applies",
            preview: "prompt and scope before dispatch",
            checkpoint: "later approved slice",
        },
        OperatorAction {
            name: "forge-action",
            operations: &[
                "ai/forge-spec-start",
                "ai/forge-spec-approve",
                "ai/forge-build-start",
            ],
            arguments: &["workspaceId", "projectId", "conceptId"],
            scope: "project",
            permission: "workspace",
            approval: "approval-card per stage; exact-version specification approval",
            cost_disclosure: "cost estimate shown before approval; Zero-Cost Lock applies",
            preview: "specification text before approval; package before save",
            checkpoint: "later approved slice",
        },
        OperatorAction {
            name: "collider-action",
            operations: &[
                "ai/collider-start",
                "ai/collider-save",
                "ai/collider-transfer",
            ],
            arguments: &["workspaceId", "projectId", "inputs"],
            scope: "project; pinned revisions only",
            permission: "workspace",
            approval: "approval-card per run",
            cost_disclosure: "cost estimate shown before approval; Zero-Cost Lock applies",
            preview: "pinned inputs before dispatch",
            checkpoint: "later approved slice",
        },
        OperatorAction {
            name: "swarmtank-action",
            operations: &["ai/swarmtank-evaluate", "ai/swarmtank-ai-start"],
            arguments: &["workspaceId", "projectId", "description"],
            scope: "project",
            permission: "workspace",
            approval: "approval-card for the AI estimate only",
            cost_disclosure: "deterministic evaluation free; AI estimate approval-bound",
            preview: "description and pricing before the run",
            checkpoint: "later approved slice",
        },
        OperatorAction {
            name: "somnia-action",
            operations: &["ai/somnia-evaluate", "ai/somnia-compaction-start"],
            arguments: &["workspaceId", "projectId", "target"],
            scope: "project",
            permission: "workspace",
            approval: "approval-card for compaction runs",
            cost_disclosure: "reference replay free; no automatic application",
            preview: "proposal text before any save",
            checkpoint: "later approved slice",
        },
        OperatorAction {
            name: "mcp-call",
            operations: &["mcp/tools-call"],
            arguments: &["workspaceId", "serverId", "toolName", "arguments"],
            scope: "workspace; one registered server",
            permission: "workspace",
            approval: "approval-card per call disclosing server, tool, and exact parameters",
            cost_disclosure: "none from MCP itself",
            preview: "exact parameters before the call",
            checkpoint: "later approved slice",
        },
        OperatorAction {
            name: "backup-action",
            operations: &["jobs/backup", "jobs/preview"],
            arguments: &["workspaceId", "application", "plaintextConsent"],
            scope: "workspace",
            permission: "workspace",
            approval: "explicit-click; schedule needs consent",
            cost_disclosure: "none; no inference",
            preview: "snapshot scope before the job",
            checkpoint: "later approved slice",
        },
        OperatorAction {
            name: "restore-action",
            operations: &["jobs/restore"],
            arguments: &[
                "workspaceId",
                "jobId",
                "artifactId",
                "name",
                "expectedHash",
                "confirm",
            ],
            scope: "fresh target; never overwrites",
            permission: "workspace",
            approval: "approval-card with expected hash and explicit confirmation",
            cost_disclosure: "none; no inference",
            preview: "restore preview before confirmation",
            checkpoint: "later approved slice",
        },
    ]
}

// ------------------------------------------------------------ dispatcher

/// A structured operator intent. The first three variants execute
/// read-only in Checkpoint 1; ConfigureProvider and SendCloudChat are
/// directed to the deterministic Checkpoint 2 UI flows (the dispatcher
/// performs no transport itself); the rest are catalogued and honestly
/// refused.
#[derive(Debug, Clone)]
pub enum OperatorIntent {
    ExplainCapability { capability_id: Option<String> },
    ReadSetupState,
    Navigate { view: String },
    SaveNote,
    SearchKnowledge,
    ImportDocument,
    ConfigureProvider,
    SendCloudChat,
    CreateIdeas,
    ForgeAction,
    ColliderAction,
    SwarmtankAction,
    SomniaAction,
    McpCall,
    BackupAction,
    RestoreAction,
}

impl OperatorIntent {
    pub fn action_name(&self) -> &'static str {
        match self {
            Self::ExplainCapability { .. } => "explain-capability",
            Self::ReadSetupState => "read-setup-state",
            Self::Navigate { .. } => "navigate",
            Self::SaveNote => "save-note",
            Self::SearchKnowledge => "search-knowledge",
            Self::ImportDocument => "import-document",
            Self::ConfigureProvider => "configure-provider",
            Self::SendCloudChat => "send-cloud-chat",
            Self::CreateIdeas => "create-ideas",
            Self::ForgeAction => "forge-action",
            Self::ColliderAction => "collider-action",
            Self::SwarmtankAction => "swarmtank-action",
            Self::SomniaAction => "somnia-action",
            Self::McpCall => "mcp-call",
            Self::BackupAction => "backup-action",
            Self::RestoreAction => "restore-action",
        }
    }
}

/// Backend state the caller observed through existing read-only
/// operations. The dispatcher never reads storage itself in
/// Checkpoint 1: the snapshot keeps the dispatcher pure and testable,
/// and keeps every state claim attributable to an observed backend
/// response.
#[derive(Debug, Clone, Default)]
pub struct OperatorStateSnapshot {
    pub workspace_open: bool,
    pub mini_state: String,
    pub ai_model: Option<String>,
    pub ai_source: Option<String>,
    pub ui_mode: String,
    /// The selected Chat mode ("help" or "knowledge"). The mode decides
    /// which model answers: help is answered by ANANSI Mini, knowledge
    /// by the separately configured local model. An empty value means
    /// the caller did not observe a mode; setup answers then describe
    /// help (the Chat default) and never present the knowledge model
    /// as the current answerer. See OP-W01.
    pub chat_mode: String,
}

#[derive(Debug, Clone)]
pub struct OperatorOutcome {
    pub class: OperatorOutcomeClass,
    pub message: String,
    pub view: Option<String>,
    pub entry_ids: Vec<String>,
}

/// The view ids the UI accepts (see `packages/ui/src/Navigation.tsx`).
pub const OPERATOR_VIEWS: &[&str] = &[
    "workspace",
    "dashboard",
    "settings",
    "connection",
    "memory",
    "notes",
    "projects",
    "tasks",
    "people",
    "records",
    "documents",
    "jobs",
    "backups",
    "search",
    "models",
    "ask",
    "providers",
    "mcp",
    "chat",
    "knowledge",
    "create",
];

pub fn dispatch(
    intent: &OperatorIntent,
    state: &OperatorStateSnapshot,
    catalogue: &OperatorCatalogue,
) -> OperatorOutcome {
    match intent {
        OperatorIntent::ExplainCapability { capability_id } => {
            match capability_id.as_deref().map(str::trim) {
                None | Some("") => OperatorOutcome {
                    class: OperatorOutcomeClass::NeedInformation,
                    message: "Which capability should I explain? Name a screen or feature, for example Chat, Documents, or Backups.".to_string(),
                    view: None,
                    entry_ids: vec![],
                },
                Some(id) => match catalogue.entries.iter().find(|e| e.id == id) {
                    Some(entry) => OperatorOutcome {
                        class: OperatorOutcomeClass::Completed,
                        message: entry.purpose.clone(),
                        view: entry.view.clone(),
                        entry_ids: vec![entry.id.clone()],
                    },
                    None => OperatorOutcome {
                        class: OperatorOutcomeClass::Failed,
                        message: format!(
                            "I don't know a capability named \"{id}\" in this version of ANANSI."
                        ),
                        view: None,
                        entry_ids: vec![],
                    },
                },
            }
        }
        OperatorIntent::ReadSetupState => {
            // OP-W01: the selected Chat mode decides the answerer. The
            // previous version prioritized any configured knowledge
            // model over Mini in every mode, naming a model that was
            // not answering when help was selected. Help mode is
            // Mini-led; the knowledge model is described only as
            // configured for My knowledge answers. Knowledge mode
            // names the configured model, or states none is set up.
            let knowledge_note = match (&state.ai_model, &state.ai_source) {
                (Some(model), Some(source)) if source == "detected" => format!(
                    " {model} was detected as an installed model for My knowledge answers; it is not answering here."
                ),
                (Some(model), _) => format!(
                    " {model} is saved for My knowledge answers; it is not answering here."
                ),
                (None, _) => String::new(),
            };
            let model = if state.chat_mode == "knowledge" {
                match (&state.ai_model, &state.ai_source) {
                    (Some(model), Some(source)) if source == "detected" => {
                        format!("Using {model} — on this computer (detected installed model).")
                    }
                    (Some(model), _) => format!("Using {model} — on this computer."),
                    (None, _) => {
                        "No model is set up for My knowledge answers yet.".to_string()
                    }
                }
            } else {
                match state.mini_state.as_str() {
                    "ready" | "not-started" => format!(
                        "ANANSI Mini answers help questions here — on this computer, offline.{knowledge_note}"
                    ),
                    "unavailable" => {
                        let knowledge = if state.ai_model.is_some() {
                            knowledge_note
                        } else {
                            " No model is set up for My knowledge answers yet.".to_string()
                        };
                        format!("ANANSI Mini is unavailable. Guidance answers like this one need no model.{knowledge}")
                    }
                    other => format!(
                        "ANANSI Mini is not ready (state: {other}).{knowledge_note}"
                    ),
                }
            };
            let workspace = if state.workspace_open {
                "A workspace is open."
            } else {
                "No workspace is open yet."
            };
            OperatorOutcome {
                class: OperatorOutcomeClass::Completed,
                message: format!("{model} {workspace}"),
                view: None,
                entry_ids: vec!["ai-setup".to_string()],
            }
        }
        OperatorIntent::Navigate { view } => {
            if OPERATOR_VIEWS.contains(&view.as_str()) {
                OperatorOutcome {
                    class: OperatorOutcomeClass::CanDo,
                    message: format!("Opening {view}."),
                    view: Some(view.clone()),
                    entry_ids: vec![],
                }
            } else {
                OperatorOutcome {
                    class: OperatorOutcomeClass::Failed,
                    message: format!("\"{view}\" is not a screen in this version of ANANSI."),
                    view: None,
                    entry_ids: vec![],
                }
            }
        }
        OperatorIntent::ConfigureProvider => OperatorOutcome {
            // Checkpoint 2: the conversational OpenRouter setup flow in
            // Chat implements this intent. The dispatcher performs no
            // transport; it directs the caller to the deterministic UI
            // flow, which alone advances the setup state machine.
            class: OperatorOutcomeClass::CanDo,
            message: "In Chat, say \"Help me set up OpenRouter\" — the setup flow walks through cost preference, the native credential prompt, model choice from the provider's live list, and review before saving. The manual Connect AI flow in Settings remains available.".to_string(),
            view: Some("chat".to_string()),
            entry_ids: vec!["ai-setup".to_string()],
        },
        OperatorIntent::SendCloudChat => OperatorOutcome {
            // Checkpoint 2: Cloud chat mode in Chat implements this
            // intent on the approval-bound stream path. The dispatcher
            // performs no transport; it directs the caller to Chat.
            class: OperatorOutcomeClass::CanDo,
            message: "Choose Cloud chat mode in Chat. Messages go to the configured provider and model shown there, bound to the approved target, and use no saved knowledge.".to_string(),
            view: Some("chat".to_string()),
            entry_ids: vec!["chat".to_string()],
        },
        other => {
            let action = action_catalogue()
                .into_iter()
                .find(|a| a.name == other.action_name());
            let checkpoint = action
                .map(|a| a.checkpoint)
                .unwrap_or("a later approved slice");
            OperatorOutcome {
                class: OperatorOutcomeClass::NotImplemented,
                message: format!(
                    "{} {} is planned for Checkpoint {} and is not available from the assistant yet. Use the screen itself for this task.",
                    OperatorOutcomeClass::NotImplemented.sentence(),
                    other.action_name(),
                    checkpoint,
                ),
                view: None,
                entry_ids: vec![],
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn catalogue_loads_with_pinned_version_and_unique_ids() {
        let catalogue = load_catalogue().unwrap();
        assert_eq!(catalogue.version, OPERATOR_CATALOGUE_VERSION);
        assert!(catalogue.persona.contains("ANANSI Mini"));
        assert!(catalogue.entries.len() >= 20);
        let mut ids = HashSet::new();
        for entry in &catalogue.entries {
            assert!(ids.insert(entry.id.clone()));
        }
    }

    #[test]
    fn retrieval_selects_the_relevant_entry() {
        let catalogue = load_catalogue().unwrap();
        let picked = retrieve_entries(&catalogue, "how do I save an answer as a note?", 5);
        assert_eq!(picked[0].id, "chat");
        let picked = retrieve_entries(&catalogue, "back up my workspace", 5);
        assert!(picked.iter().any(|e| e.id == "backups"));
        let picked = retrieve_entries(&catalogue, "set up OpenRouter with free models", 5);
        assert!(picked.iter().any(|e| e.id == "ai-setup"));
        let picked = retrieve_entries(&catalogue, "can ANANSI run generated code", 5);
        assert!(picked.iter().any(|e| e.id == "code-execution"));
    }

    #[test]
    fn retrieval_falls_back_to_orientation() {
        let catalogue = load_catalogue().unwrap();
        let picked = retrieve_entries(&catalogue, "hello", 5);
        assert_eq!(picked.len(), 2);
        assert_eq!(picked[0].id, "chat");
        assert_eq!(picked[1].id, "workspace");
    }

    #[test]
    fn rendered_context_is_bounded() {
        let catalogue = load_catalogue().unwrap();
        let entries = retrieve_entries(&catalogue, "chat documents backups projects", 5);
        // A tiny budget still yields exactly the first entry, whole.
        let tiny = render_catalogue_context(&entries, 300);
        assert_eq!(tiny.matches("\n- ").count(), 0);
        assert!(tiny.contains("Chat") || tiny.contains("Documents"));
        let full = render_catalogue_context(&entries, OPERATOR_RETRIEVAL_MAX_CHARS);
        assert!(full.len() <= OPERATOR_RETRIEVAL_MAX_CHARS);
        assert!(full.contains("Chat") || full.contains("Documents"));
    }

    #[test]
    fn system_prompt_carries_persona_and_spike_sentences() {
        let catalogue = load_catalogue().unwrap();
        let prompt = build_catalogue_system_prompt(&catalogue, "save as note");
        assert!(prompt.contains("not the ANANSI app itself"));
        assert!(prompt.contains("appears under an answer in Chat"));
        let prompt = build_catalogue_system_prompt(&catalogue, "backups");
        assert!(prompt.contains("Exporting a backup does not create a new workspace"));
        assert!(prompt.contains("no user-to-user chat"));
    }

    #[test]
    fn explain_by_id_query_and_unknown() {
        let by_id = explain(OperatorExplainRequest {
            contract_version: 1,
            capability_id: Some("documents".to_string()),
            query: None,
        })
        .unwrap();
        assert_eq!(by_id.outcome, "completed");
        assert_eq!(by_id.entries.len(), 1);
        assert_eq!(by_id.entries[0].id, "documents");
        let by_query = explain(OperatorExplainRequest {
            contract_version: 1,
            capability_id: None,
            query: Some("import a pdf".to_string()),
        })
        .unwrap();
        assert_eq!(by_query.outcome, "completed");
        assert!(by_query.entries.iter().any(|e| e.id == "documents"));
        let unknown = explain(OperatorExplainRequest {
            contract_version: 1,
            capability_id: Some("teleport".to_string()),
            query: None,
        })
        .unwrap();
        assert_eq!(unknown.outcome, "failed");
        assert!(unknown.entries.is_empty());
        assert!(
            explain(OperatorExplainRequest {
                contract_version: 1,
                capability_id: None,
                query: None,
            })
            .is_err()
        );
    }

    #[test]
    fn action_catalogue_covers_every_intent() {
        let table = action_catalogue();
        let intents = [
            OperatorIntent::ExplainCapability {
                capability_id: None,
            },
            OperatorIntent::ReadSetupState,
            OperatorIntent::Navigate {
                view: "chat".to_string(),
            },
            OperatorIntent::SaveNote,
            OperatorIntent::SearchKnowledge,
            OperatorIntent::ImportDocument,
            OperatorIntent::ConfigureProvider,
            OperatorIntent::SendCloudChat,
            OperatorIntent::CreateIdeas,
            OperatorIntent::ForgeAction,
            OperatorIntent::ColliderAction,
            OperatorIntent::SwarmtankAction,
            OperatorIntent::SomniaAction,
            OperatorIntent::McpCall,
            OperatorIntent::BackupAction,
            OperatorIntent::RestoreAction,
        ];
        for intent in &intents {
            assert!(
                table.iter().any(|a| a.name == intent.action_name()),
                "action catalogue covers {}",
                intent.action_name()
            );
        }
        // Read-only actions execute in Checkpoint 1; the rest name a
        // future checkpoint and never execute here.
        for action in &table {
            assert!(!action.checkpoint.is_empty());
            assert!(!action.approval.is_empty());
            assert!(!action.cost_disclosure.is_empty());
        }
    }

    #[test]
    fn dispatch_read_only_intents_execute() {
        let catalogue = load_catalogue().unwrap();
        let state = OperatorStateSnapshot {
            workspace_open: true,
            mini_state: "ready".to_string(),
            chat_mode: "help".to_string(),
            ..Default::default()
        };
        let out = dispatch(
            &OperatorIntent::ExplainCapability {
                capability_id: Some("documents".to_string()),
            },
            &state,
            &catalogue,
        );
        assert_eq!(out.class, OperatorOutcomeClass::Completed);
        assert_eq!(out.view.as_deref(), Some("documents"));
        let out = dispatch(&OperatorIntent::ReadSetupState, &state, &catalogue);
        assert_eq!(out.class, OperatorOutcomeClass::Completed);
        assert!(out.message.contains("ANANSI Mini"));
        let out = dispatch(
            &OperatorIntent::Navigate {
                view: "backups".to_string(),
            },
            &state,
            &catalogue,
        );
        assert_eq!(out.class, OperatorOutcomeClass::CanDo);
        assert_eq!(out.view.as_deref(), Some("backups"));
        let out = dispatch(
            &OperatorIntent::Navigate {
                view: "teleport".to_string(),
            },
            &state,
            &catalogue,
        );
        assert_eq!(out.class, OperatorOutcomeClass::Failed);
        let out = dispatch(
            &OperatorIntent::ExplainCapability {
                capability_id: None,
            },
            &state,
            &catalogue,
        );
        assert_eq!(out.class, OperatorOutcomeClass::NeedInformation);
    }

    #[test]
    fn dispatch_read_setup_state_is_mode_aware() {
        // OP-W01: the selected Chat mode decides the answerer. A saved
        // knowledge model must never be presented as the current help
        // answerer, and Mini must never be presented as the knowledge
        // answerer.
        let catalogue = load_catalogue().unwrap();
        let help = OperatorStateSnapshot {
            workspace_open: true,
            mini_state: "ready".to_string(),
            ai_model: Some("knowledge-only:test".to_string()),
            ai_source: Some("saved".to_string()),
            chat_mode: "help".to_string(),
            ..Default::default()
        };
        let out = dispatch(&OperatorIntent::ReadSetupState, &help, &catalogue);
        assert!(out.message.starts_with("ANANSI Mini answers help questions here"));
        assert!(out.message.contains("is saved for My knowledge answers; it is not answering here"));
        assert!(!out.message.contains("Using knowledge-only:test"));

        let knowledge = OperatorStateSnapshot {
            chat_mode: "knowledge".to_string(),
            ..help.clone()
        };
        let out = dispatch(&OperatorIntent::ReadSetupState, &knowledge, &catalogue);
        assert!(out.message.starts_with("Using knowledge-only:test"));

        let knowledge_no_model = OperatorStateSnapshot {
            ai_model: None,
            ai_source: None,
            ..knowledge.clone()
        };
        let out = dispatch(&OperatorIntent::ReadSetupState, &knowledge_no_model, &catalogue);
        assert!(out.message.contains("No model is set up for My knowledge answers yet."));
        assert!(!out.message.contains("ANANSI Mini answers"));

        let help_unavailable = OperatorStateSnapshot {
            mini_state: "unavailable".to_string(),
            ..help.clone()
        };
        let out = dispatch(&OperatorIntent::ReadSetupState, &help_unavailable, &catalogue);
        assert!(out.message.starts_with("ANANSI Mini is unavailable."));
        assert!(out.message.contains("need no model"));
    }

    #[test]
    fn dispatch_mutating_intents_are_honestly_refused() {
        let catalogue = load_catalogue().unwrap();
        let state = OperatorStateSnapshot::default();
        // ConfigureProvider and SendCloudChat are NOT in this list:
        // Checkpoint 2 implements them through the deterministic Chat
        // flows, and dispatch directs callers there (see the next
        // test). Every intent below still refuses honestly.
        for intent in [
            OperatorIntent::SaveNote,
            OperatorIntent::SearchKnowledge,
            OperatorIntent::ImportDocument,
            OperatorIntent::CreateIdeas,
            OperatorIntent::ForgeAction,
            OperatorIntent::ColliderAction,
            OperatorIntent::SwarmtankAction,
            OperatorIntent::SomniaAction,
            OperatorIntent::McpCall,
            OperatorIntent::BackupAction,
            OperatorIntent::RestoreAction,
        ] {
            let out = dispatch(&intent, &state, &catalogue);
            assert_eq!(
                out.class,
                OperatorOutcomeClass::NotImplemented,
                "{} must refuse honestly",
                intent.action_name()
            );
            assert!(
                out.message.contains("Checkpoint"),
                "refusal names its checkpoint"
            );
        }
    }

    #[test]
    fn dispatch_checkpoint2_intents_direct_to_the_chat_flows() {
        let catalogue = load_catalogue().unwrap();
        let state = OperatorStateSnapshot::default();
        let out = dispatch(&OperatorIntent::ConfigureProvider, &state, &catalogue);
        assert_eq!(out.class, OperatorOutcomeClass::CanDo);
        assert_eq!(out.view.as_deref(), Some("chat"));
        assert!(out.message.contains("Help me set up OpenRouter"));
        assert!(out.message.contains("native credential prompt"));
        assert_eq!(out.entry_ids, vec!["ai-setup".to_string()]);
        let out = dispatch(&OperatorIntent::SendCloudChat, &state, &catalogue);
        assert_eq!(out.class, OperatorOutcomeClass::CanDo);
        assert_eq!(out.view.as_deref(), Some("chat"));
        assert!(out.message.contains("Cloud chat mode"));
        assert!(out.message.contains("approved target"));
        assert_eq!(out.entry_ids, vec!["chat".to_string()]);
    }

    #[test]
    fn outcome_classes_carry_the_six_sentences() {
        assert_eq!(OperatorOutcomeClass::CanDo.sentence(), "I can do this.");
        assert_eq!(
            OperatorOutcomeClass::NeedInformation.sentence(),
            "I need this information."
        );
        assert_eq!(
            OperatorOutcomeClass::NeedsApproval.sentence(),
            "Please approve this action."
        );
        assert_eq!(
            OperatorOutcomeClass::Completed.sentence(),
            "The backend completed this."
        );
        assert_eq!(OperatorOutcomeClass::Failed.sentence(), "This failed.");
        assert_eq!(
            OperatorOutcomeClass::NotImplemented.sentence(),
            "This is not implemented."
        );
    }
}
