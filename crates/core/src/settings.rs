use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WorkspaceSettings {
    pub reduced_motion: bool,
    pub intent: Intent,
    pub onboarding_complete: bool,
    /// Saved local-AI choice for the Ask local-runtime path
    /// (schema 12). `None` means unset: Ask uses its
    /// built-in defaults. Never a credential or secret.
    #[serde(default)]
    pub local_ai_endpoint: Option<String>,
    #[serde(default)]
    pub local_ai_model: Option<String>,
    /// Interface mode for this workspace (schema 13):
    /// `"normal"` (default) or `"advanced"`. `None`
    /// means unset and behaves as Normal. Any other
    /// stored value fails closed to Normal in the UI;
    /// the backend only ever writes the two values
    /// (or NULL on clear).
    #[serde(default)]
    pub ui_mode: Option<String>,
}

/// A local-AI choice as submitted by the guided setup:
/// a loopback runtime endpoint plus an installed model
/// tag. Both fields travel together; a choice is set or
/// cleared as one unit.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct LocalAiChoice {
    pub endpoint: String,
    pub model: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum Intent {
    SecondMemory,
    InventProduct,
    BuildApplication,
    ConnectAi,
    Explore,
}
impl Intent {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::SecondMemory => "second_memory",
            Self::InventProduct => "invent_product",
            Self::BuildApplication => "build_application",
            Self::ConnectAi => "connect_ai",
            Self::Explore => "explore",
        }
    }
}
