use crate::{CommandError, Core, ErrorCode, ReadinessRequest, settings::WorkspaceSettings};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize, de::DeserializeOwned};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Workspace {
    pub id: String,
    pub name: String,
}
#[derive(Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WorkspaceDetails {
    pub contract_version: u8,
    pub schema_version: u32,
    pub workspace: Workspace,
    pub settings: WorkspaceSettings,
}
#[derive(Debug, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WorkspaceList {
    pub contract_version: u8,
    pub workspaces: Vec<Workspace>,
}
#[derive(Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CreateWorkspaceRequest {
    pub contract_version: u8,
    pub name: String,
}
#[derive(Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct OpenWorkspaceRequest {
    pub contract_version: u8,
    pub id: String,
}
#[derive(Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct UpdateSettingsRequest {
    pub contract_version: u8,
    pub id: String,
    pub reduced_motion: bool,
    pub intent: Option<crate::settings::Intent>,
    pub onboarding_complete: Option<bool>,
    /// Local-AI choice for the Ask local-runtime path.
    /// Absent = unchanged; explicit null = clear; an
    /// object = set. The handler distinguishes absent
    /// from null via the raw request value, because
    /// serde collapses both to `None` here.
    #[serde(default)]
    pub local_ai: Option<crate::settings::LocalAiChoice>,
    /// Interface mode preference: `"normal"` or
    /// `"advanced"`. Same tri-state discipline as
    /// `local_ai`: absent = unchanged, null = clear
    /// (back to Normal), a string = set.
    #[serde(default)]
    pub ui_mode: Option<String>,
}
fn input<T: DeserializeOwned>(value: serde_json::Value) -> Result<T, CommandError> {
    if value
        .get("contractVersion")
        .and_then(serde_json::Value::as_u64)
        .is_some_and(|version| version != 1)
    {
        return Err(CommandError::new(
            ErrorCode::UnsupportedContract,
            "This contract version is not supported.",
        ));
    }
    serde_json::from_value(value).map_err(|_| {
        CommandError::new(
            ErrorCode::InvalidRequest,
            "Use the supported workspace request.",
        )
    })
}
pub(crate) fn validate_name(name: &str) -> Result<(), CommandError> {
    let reserved = [
        "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8",
        "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
    ];
    if name.is_empty()
        || name.len() > 64
        || name.trim() != name
        || !name.starts_with(|c: char| c.is_ascii_alphanumeric())
        || !name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, ' ' | '_' | '-'))
        || reserved.contains(&name.to_ascii_uppercase().as_str())
    {
        return Err(CommandError::new(
            ErrorCode::InvalidWorkspace,
            "Use 1–64 letters, numbers, spaces, underscores or hyphens; start with a letter or number.",
        ));
    }
    Ok(())
}
pub(crate) fn validate_id(id: &str) -> Result<(), CommandError> {
    if id.len() != 32
        || !id
            .bytes()
            .all(|c| c.is_ascii_digit() || (b'a'..=b'f').contains(&c))
    {
        return Err(CommandError::new(
            ErrorCode::InvalidWorkspace,
            "Choose a workspace from the local list.",
        ));
    }
    Ok(())
}
/// Validate a saved local-AI choice before any write.
/// The endpoint must satisfy the same loopback rule Ask
/// enforces (shared helper from `ai_discovery`); the
/// model tag must be a short printable label. A choice
/// is never a credential and never authorizes traffic.
pub(crate) fn validate_local_ai(
    choice: &crate::settings::LocalAiChoice,
) -> Result<(), CommandError> {
    if crate::ai_discovery::parse_loopback_url(&choice.endpoint).is_none() {
        return Err(CommandError::new(
            ErrorCode::InvalidRequest,
            "Inference endpoint must be a valid loopback address (127.0.0.1 or localhost).",
        ));
    }
    let model = &choice.model;
    if model.is_empty()
        || model.len() > 128
        || model.trim() != model
        || model.chars().any(|c| c.is_control())
    {
        return Err(CommandError::new(
            ErrorCode::InvalidRequest,
            "Use a model name of 1–128 characters without leading or trailing spaces.",
        ));
    }
    Ok(())
}
/// Validate an interface-mode value before any write.
/// Only the two known modes may be stored; anything
/// else is rejected rather than stored and failed
/// closed later.
pub(crate) fn validate_ui_mode(mode: &str) -> Result<(), CommandError> {
    if mode != "normal" && mode != "advanced" {
        return Err(CommandError::new(
            ErrorCode::InvalidRequest,
            "Interface mode must be \"normal\" or \"advanced\".",
        ));
    }
    Ok(())
}
impl Core {
    pub fn workspace_command(
        &self,
        command: &str,
        value: serde_json::Value,
    ) -> Result<serde_json::Value, CommandError> {
        // Validate requests before accessing storage; neither names nor IDs become paths.
        match command {
            "list" => {
                let _: ReadinessRequest = input(value)?;
                serde_json::to_value(WorkspaceList {
                    contract_version: 1,
                    workspaces: self.storage()?.list()?,
                })
                .map_err(|_| crate::storage::unavailable())
            }
            "create" => {
                let request: CreateWorkspaceRequest = input(value)?;
                validate_name(&request.name)?;
                serde_json::to_value(self.storage()?.create(&request.name)?)
                    .map_err(|_| crate::storage::unavailable())
            }
            "open" => {
                let request: OpenWorkspaceRequest = input(value)?;
                validate_id(&request.id)?;
                serde_json::to_value(self.storage()?.open(&request.id)?)
                    .map_err(|_| crate::storage::unavailable())
            }
            "settings" => {
                let request: UpdateSettingsRequest = input(value.clone())?;
                validate_id(&request.id)?;
                // Tri-state local-AI update: the field's
                // presence in the raw request separates
                // "unchanged" (absent) from "clear" (null).
                let local_ai = value.get("localAi").map(|_| request.local_ai.clone());
                if let Some(Some(choice)) = &local_ai {
                    validate_local_ai(choice)?;
                }
                // Tri-state interface-mode update, same
                // discipline as the local-AI choice.
                let ui_mode = value.get("uiMode").map(|_| request.ui_mode.clone());
                if let Some(Some(mode)) = &ui_mode {
                    validate_ui_mode(mode)?;
                }
                serde_json::to_value(self.storage()?.update_preferences(
                    &request.id,
                    request.reduced_motion,
                    request.intent,
                    request.onboarding_complete,
                    local_ai,
                    ui_mode,
                )?)
                .map_err(|_| crate::storage::unavailable())
            }
            _ => Err(CommandError::new(ErrorCode::NotFound, "Command not found.")),
        }
    }
}
