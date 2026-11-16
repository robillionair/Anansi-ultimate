pub mod auth;
pub mod pairing;
use anansi_core::{
    CommandError, Core, ErrorCode,
    vault::{service::AdapterVaultState, session::Transport},
};
use axum::{
    Json, Router,
    body::Body,
    extract::{DefaultBodyLimit, Path, State},
    http::{Request, StatusCode},
    middleware::{self},
    response::{IntoResponse, Response},
    routing::post,
};
use std::{
    collections::HashMap,
    sync::{Arc, Mutex, OnceLock},
};

static VAULT_STATES: OnceLock<Mutex<HashMap<(usize, String), AdapterVaultState>>> = OnceLock::new();

fn vault_registry() -> &'static Mutex<HashMap<(usize, String), AdapterVaultState>> {
    VAULT_STATES.get_or_init(|| Mutex::new(HashMap::new()))
}

pub struct ApiState {
    pub core: Core,
    pub token: String,
    pub host: String,
    pub origin: String,
}

impl Drop for ApiState {
    fn drop(&mut self) {
        if let Ok(mut guard) = vault_registry().lock() {
            let ptr = self as *const Self as usize;
            guard.remove(&(ptr, self.token.clone()));
        }
    }
}

pub fn router(state: Arc<ApiState>) -> Router {
    Router::new()
        .route("/v1/readiness", post(readiness))
        .route("/v1/workspaces/{operation}", post(workspace))
        .route("/v1/memories/{operation}", post(memory))
        .route("/v1/relationships/{operation}", post(relationship))
        .route("/v1/jobs/{operation}", post(job))
        .route("/v1/mcp/{operation}", post(mcp))
        .route("/v1/ai/{operation}", post(ai))
        .route("/v1/artifacts/{operation}", post(artifact))
        .route("/v1/vault/{operation}", post(vault))
        .fallback(|| async {
            error(
                StatusCode::NOT_FOUND,
                ErrorCode::NotFound,
                "Command not found.",
            )
        })
        .layer(DefaultBodyLimit::max(1024))
        .layer(middleware::from_fn_with_state(
            state.clone(),
            auth::boundary,
        ))
        .with_state(state)
}
pub fn command_path(path: &str) -> bool {
    matches!(
        path,
        "/v1/memories/create"
            | "/v1/jobs/export"
            | "/v1/jobs/list"
            | "/v1/jobs/control"
            | "/v1/jobs/artifact"
            | "/v1/jobs/backup"
            | "/v1/jobs/preview"
            | "/v1/jobs/restore"
            | "/v1/jobs/schedule"
            | "/v1/jobs/schedule-read"
            | "/v1/mcp/servers-list"
            | "/v1/mcp/servers-register"
            | "/v1/mcp/servers-remove"
            | "/v1/mcp/servers-probe"
            | "/v1/mcp/tools-call"
            | "/v1/mcp/resources-list"
            | "/v1/mcp/resources-read"
            | "/v1/mcp/prompts-list"
            | "/v1/mcp/prompts-get"
            | "/v1/jobs/upload-begin"
            | "/v1/jobs/upload-part"
            | "/v1/jobs/ingest-begin"
            | "/v1/jobs/ingest-part"
            | "/v1/memories/read"
            | "/v1/memories/revise"
            | "/v1/memories/list"
            | "/v1/relationships/create"
            | "/v1/relationships/delete"
            | "/v1/relationships/restore"
            | "/v1/relationships/list"
            | "/v1/readiness"
            | "/v1/workspaces/list"
            | "/v1/workspaces/create"
            | "/v1/workspaces/open"
            | "/v1/workspaces/settings"
            | "/v1/ai/discovery"
            | "/v1/ai/ask"
            | "/v1/ai/ask-start"
            | "/v1/ai/ask-poll"
            | "/v1/ai/ask-cancel"
            | "/v1/ai/ask-forget"
            | "/v1/ai/mini-status"
            | "/v1/ai/mini-start"
            | "/v1/ai/mini-poll"
            | "/v1/ai/mini-cancel"
            | "/v1/ai/mini-forget"
            | "/v1/ai/operator-explain"
            | "/v1/ai/providers-catalog"
            | "/v1/ai/providers-configure"
            | "/v1/ai/providers-configure-add"
            | "/v1/ai/providers-authorize"
            | "/v1/ai/providers-dispatch"
            | "/v1/ai/providers-stream-start"
            | "/v1/ai/providers-stream-poll"
            | "/v1/ai/providers-stream-cancel"
            | "/v1/ai/providers-usage"
            | "/v1/ai/providers-credential-reference"
            | "/v1/ai/providers-credential-set"
            | "/v1/ai/providers-credential-remove"
            | "/v1/ai/providers-credential-status"
            | "/v1/ai/providers-status"
            | "/v1/ai/providers-models-list"
            | "/v1/ai/providers-cloud-target-set"
            | "/v1/ai/providers-session-access"
            | "/v1/ai/chatgpt-signin-start"
            | "/v1/ai/chatgpt-signin-status"
            | "/v1/ai/chatgpt-signin-refresh"
            | "/v1/ai/chatgpt-signin-disconnect"
            | "/v1/ai/ideas-generate-start"
            | "/v1/ai/ideas-generate-poll"
            | "/v1/ai/ideas-generate-cancel"
            | "/v1/ai/ideas-save"
            | "/v1/ai/collider-start"
            | "/v1/ai/collider-poll"
            | "/v1/ai/collider-cancel"
            | "/v1/ai/collider-save"
            | "/v1/ai/collider-fetch-url"
            | "/v1/ai/collider-transfer"
            | "/v1/ai/swarmtank-personas"
            | "/v1/ai/swarmtank-evaluate"
            | "/v1/ai/swarmtank-report"
            | "/v1/ai/swarmtank-transfer-to-forge"
            | "/v1/ai/swarmtank-scenario"
            | "/v1/ai/swarmtank-territories"
            | "/v1/ai/swarmtank-market"
            | "/v1/ai/swarmtank-markets"
            | "/v1/ai/swarmtank-ai-estimate"
            | "/v1/ai/swarmtank-ai-start"
            | "/v1/ai/swarmtank-ai-poll"
            | "/v1/ai/swarmtank-ai-cancel"
            | "/v1/ai/swarmtank-ai-branch"
            | "/v1/ai/somnia-evaluate"
            | "/v1/ai/somnia-save-evaluation"
            | "/v1/ai/somnia-compaction-prepare"
            | "/v1/ai/somnia-compaction-resolve-target"
            | "/v1/ai/somnia-compaction-start"
            | "/v1/ai/somnia-compaction-poll"
            | "/v1/ai/somnia-compaction-cancel"
            | "/v1/ai/somnia-compaction-save"
            | "/v1/ai/opportunities-generate-start"
            | "/v1/ai/opportunities-generate-poll"
            | "/v1/ai/opportunities-generate-cancel"
            | "/v1/ai/opportunities-save"
            | "/v1/ai/forge-spec-start"
            | "/v1/ai/forge-spec-poll"
            | "/v1/ai/forge-spec-cancel"
            | "/v1/ai/forge-spec-save"
            | "/v1/ai/forge-spec-approve"
            | "/v1/ai/forge-spec-approval-status"
            | "/v1/ai/forge-build-start"
            | "/v1/ai/forge-build-poll"
            | "/v1/ai/forge-build-cancel"
            | "/v1/ai/forge-build-save"
            | "/v1/ai/forge-revise-start"
            | "/v1/ai/forge-revise-poll"
            | "/v1/ai/forge-revise-cancel"
            | "/v1/ai/forge-revise-save"
            | "/v1/ai/forge-deliverable-draft-start"
            | "/v1/ai/forge-deliverable-draft-poll"
            | "/v1/ai/forge-deliverable-draft-cancel"
            | "/v1/ai/forge-deliverable-save"
            | "/v1/ai/forge-review-save"
            | "/v1/artifacts/register"
            | "/v1/artifacts/revise"
            | "/v1/artifacts/list"
            | "/v1/artifacts/versions"
            | "/v1/artifacts/read"
            | "/v1/artifacts/evaluations-save"
            | "/v1/artifacts/evaluations-standard-rubric"
            | "/v1/artifacts/forge-export"
            | "/v1/artifacts/forge-deliverable-export"
            | "/v1/ai/providers-grant-session"
            | "/v1/ai/providers-revoke-session"
            | "/v1/ai/hybrid-search"
            | "/v1/ai/context"
            | "/v1/ai/index-embeddings"
            | "/v1/vault/setup"
            | "/v1/vault/seal"
            | "/v1/vault/unlock"
            | "/v1/vault/read"
            | "/v1/vault/lock"
            | "/v1/vault/rotate"
            | "/v1/vault/backup"
            | "/v1/vault/export"
            | "/v1/vault/preview"
            | "/v1/vault/restore"
    )
}

async fn job(
    Path(operation): Path<String>,
    State(state): State<Arc<ApiState>>,
    request: Request<Body>,
) -> Response {
    let input = match axum::body::to_bytes(request.into_body(), 384 * 1024).await {
        Ok(bytes) => match serde_json::from_slice(&bytes) {
            Ok(value) => value,
            Err(_) => {
                return error(
                    StatusCode::BAD_REQUEST,
                    ErrorCode::InvalidRequest,
                    "Use a supported job request.",
                );
            }
        },
        Err(_) => {
            return error(
                StatusCode::BAD_REQUEST,
                ErrorCode::InvalidRequest,
                "Job request exceeds its limit.",
            );
        }
    };
    match tokio::task::spawn_blocking(move || state.core.job_command(&operation, input)).await {
        Ok(Ok(value)) => Json(value).into_response(),
        Ok(Err(e)) => {
            let status = match e.code {
                ErrorCode::NotFound | ErrorCode::WorkspaceNotFound => StatusCode::NOT_FOUND,
                ErrorCode::RevisionConflict | ErrorCode::ContentIntegrity => StatusCode::CONFLICT,
                ErrorCode::StorageUnavailable => StatusCode::SERVICE_UNAVAILABLE,
                ErrorCode::VaultUnavailable | ErrorCode::Forbidden => StatusCode::FORBIDDEN,
                ErrorCode::Unauthorized => StatusCode::UNAUTHORIZED,
                _ => StatusCode::BAD_REQUEST,
            };
            (status, Json(e)).into_response()
        }
        Err(_) => (
            StatusCode::SERVICE_UNAVAILABLE,
            Json(anansi_core::storage::unavailable()),
        )
            .into_response(),
    }
}
async fn mcp(
    Path(operation): Path<String>,
    State(state): State<Arc<ApiState>>,
    request: Request<Body>,
) -> Response {
    let input = match axum::body::to_bytes(request.into_body(), 384 * 1024).await {
        Ok(bytes) => match serde_json::from_slice(&bytes) {
            Ok(value) => value,
            Err(_) => {
                return error(
                    StatusCode::BAD_REQUEST,
                    ErrorCode::InvalidRequest,
                    "Use a supported MCP request.",
                );
            }
        },
        Err(_) => {
            return error(
                StatusCode::BAD_REQUEST,
                ErrorCode::InvalidRequest,
                "MCP request exceeds its limit.",
            );
        }
    };
    match tokio::task::spawn_blocking(move || state.core.mcp_command(&operation, input)).await {
        Ok(Ok(value)) => Json(value).into_response(),
        Ok(Err(e)) => {
            let status = match e.code {
                ErrorCode::NotFound | ErrorCode::WorkspaceNotFound => StatusCode::NOT_FOUND,
                ErrorCode::RevisionConflict | ErrorCode::ContentIntegrity => StatusCode::CONFLICT,
                ErrorCode::StorageUnavailable => StatusCode::SERVICE_UNAVAILABLE,
                ErrorCode::VaultUnavailable | ErrorCode::Forbidden => StatusCode::FORBIDDEN,
                ErrorCode::Unauthorized => StatusCode::UNAUTHORIZED,
                _ => StatusCode::BAD_REQUEST,
            };
            (status, Json(e)).into_response()
        }
        Err(_) => (
            StatusCode::SERVICE_UNAVAILABLE,
            Json(anansi_core::storage::unavailable()),
        )
            .into_response(),
    }
}
async fn workspace(
    Path(operation): Path<String>,
    State(state): State<Arc<ApiState>>,
    request: Request<Body>,
) -> Response {
    let bytes = match axum::body::to_bytes(request.into_body(), 1024).await {
        Ok(bytes) => bytes,
        Err(_) => {
            return error(
                StatusCode::BAD_REQUEST,
                ErrorCode::InvalidRequest,
                "Use the supported workspace request.",
            );
        }
    };
    let input = match serde_json::from_slice(&bytes) {
        Ok(input) => input,
        Err(_) => {
            return error(
                StatusCode::BAD_REQUEST,
                ErrorCode::InvalidRequest,
                "Use the supported workspace request.",
            );
        }
    };
    match tokio::task::spawn_blocking(move || state.core.workspace_command(&operation, input)).await
    {
        Ok(Ok(value)) => Json(value).into_response(),
        Ok(Err(error)) => {
            let status = match error.code {
                ErrorCode::WorkspaceNotFound | ErrorCode::NotFound => StatusCode::NOT_FOUND,
                ErrorCode::WorkspaceExists
                | ErrorCode::UnsupportedSchema
                | ErrorCode::CorruptStorage => StatusCode::CONFLICT,
                ErrorCode::StorageUnavailable => StatusCode::SERVICE_UNAVAILABLE,
                _ => StatusCode::BAD_REQUEST,
            };
            (status, Json(error)).into_response()
        }
        Err(_) => (
            StatusCode::SERVICE_UNAVAILABLE,
            Json(anansi_core::storage::unavailable()),
        )
            .into_response(),
    }
}
pub fn error(status: StatusCode, code: ErrorCode, message: &str) -> Response {
    (status, Json(CommandError::new(code, message))).into_response()
}
async fn memory(
    Path(operation): Path<String>,
    State(state): State<Arc<ApiState>>,
    request: Request<Body>,
) -> Response {
    let bytes = match axum::body::to_bytes(request.into_body(), 320 * 1024).await {
        Ok(v) => v,
        Err(_) => {
            return error(
                StatusCode::BAD_REQUEST,
                ErrorCode::InvalidMemory,
                "Memory request exceeds its limit.",
            );
        }
    };
    let input = match serde_json::from_slice(&bytes) {
        Ok(v) => v,
        Err(_) => {
            return error(
                StatusCode::BAD_REQUEST,
                ErrorCode::InvalidMemory,
                "Use the supported memory request.",
            );
        }
    };
    match tokio::task::spawn_blocking(move || state.core.memory_command(&operation, input)).await {
        Ok(Ok(value)) => Json(value).into_response(),
        Ok(Err(e)) => {
            let status = match e.code {
                ErrorCode::MemoryNotFound => StatusCode::NOT_FOUND,
                ErrorCode::RevisionConflict
                | ErrorCode::ContentIntegrity
                | ErrorCode::UnsupportedSchema => StatusCode::CONFLICT,
                ErrorCode::StorageUnavailable => StatusCode::SERVICE_UNAVAILABLE,
                ErrorCode::VaultUnavailable => StatusCode::FORBIDDEN,
                _ => StatusCode::BAD_REQUEST,
            };
            (status, Json(e)).into_response()
        }
        Err(_) => (
            StatusCode::SERVICE_UNAVAILABLE,
            Json(anansi_core::storage::unavailable()),
        )
            .into_response(),
    }
}
async fn readiness(State(state): State<Arc<ApiState>>, request: Request<Body>) -> Response {
    let bytes = match axum::body::to_bytes(request.into_body(), 1024).await {
        Ok(b) => b,
        Err(_) => {
            return error(
                StatusCode::BAD_REQUEST,
                ErrorCode::InvalidRequest,
                "Use the supported readiness request.",
            );
        }
    };
    let input = match serde_json::from_slice(&bytes) {
        Ok(v) => v,
        Err(_) => {
            return error(
                StatusCode::BAD_REQUEST,
                ErrorCode::InvalidRequest,
                "Use the supported readiness request.",
            );
        }
    };
    match state.core.readiness(input) {
        Ok(mut value) => {
            value.api_version = Some(env!("CARGO_PKG_VERSION").into());
            Json(value).into_response()
        }
        Err(e) => (StatusCode::BAD_REQUEST, Json(e)).into_response(),
    }
}
async fn relationship(
    Path(operation): Path<String>,
    State(state): State<Arc<ApiState>>,
    request: Request<Body>,
) -> Response {
    let bytes = match axum::body::to_bytes(request.into_body(), 64 * 1024).await {
        Ok(v) => v,
        Err(_) => {
            return error(
                StatusCode::BAD_REQUEST,
                ErrorCode::InvalidRequest,
                "Relationship request exceeds its limit.",
            );
        }
    };
    let input = match serde_json::from_slice(&bytes) {
        Ok(v) => v,
        Err(_) => {
            return error(
                StatusCode::BAD_REQUEST,
                ErrorCode::InvalidRequest,
                "Use the supported relationship request.",
            );
        }
    };
    match tokio::task::spawn_blocking(move || state.core.relationship_command(&operation, input))
        .await
    {
        Ok(Ok(value)) => Json(value).into_response(),
        Ok(Err(e)) => {
            let status = match e.code {
                ErrorCode::NotFound => StatusCode::NOT_FOUND,
                ErrorCode::RevisionConflict
                | ErrorCode::ContentIntegrity
                | ErrorCode::UnsupportedSchema => StatusCode::CONFLICT,
                ErrorCode::VaultUnavailable => StatusCode::FORBIDDEN,
                ErrorCode::StorageUnavailable => StatusCode::SERVICE_UNAVAILABLE,
                _ => StatusCode::BAD_REQUEST,
            };
            (status, Json(e)).into_response()
        }
        Err(_) => (
            StatusCode::SERVICE_UNAVAILABLE,
            Json(anansi_core::storage::unavailable()),
        )
            .into_response(),
    }
}

async fn ai(
    Path(operation): Path<String>,
    State(state): State<Arc<ApiState>>,
    request: Request<Body>,
) -> Response {
    let bytes = match axum::body::to_bytes(request.into_body(), 64 * 1024).await {
        Ok(v) => v,
        Err(_) => {
            return error(
                StatusCode::BAD_REQUEST,
                ErrorCode::InvalidRequest,
                "AI request exceeds its limit.",
            );
        }
    };
    let input: serde_json::Value = match serde_json::from_slice(&bytes) {
        Ok(v) => v,
        Err(_) => {
            return error(
                StatusCode::BAD_REQUEST,
                ErrorCode::InvalidRequest,
                "Use the supported AI request.",
            );
        }
    };
    let mut input = input;
    if operation.starts_with("providers-") {
        // The session scope is derived from the authenticated token
        // and OVERWRITES any client-supplied value: `callerContext`
        // is a server stamp, never client input. The token itself
        // never leaves this process; only its fingerprint travels.
        let session = anansi_core::provider_dispatch::fingerprint(&state.token);
        if let Some(obj) = input.as_object_mut() {
            obj.insert(
                "callerContext".to_string(),
                serde_json::json!({ "session": session }),
            );
        }
    }
    match tokio::task::spawn_blocking(move || state.core.ai_command(&operation, input)).await {
        Ok(Ok(value)) => Json(value).into_response(),
        Ok(Err(e)) => {
            let status = match e.code {
                ErrorCode::NotFound => StatusCode::NOT_FOUND,
                ErrorCode::RevisionConflict | ErrorCode::ContentIntegrity => StatusCode::CONFLICT,
                ErrorCode::VaultUnavailable | ErrorCode::Forbidden => StatusCode::FORBIDDEN,
                ErrorCode::Unauthorized => StatusCode::UNAUTHORIZED,
                ErrorCode::UnsupportedContract => StatusCode::BAD_REQUEST,
                ErrorCode::StorageUnavailable => StatusCode::SERVICE_UNAVAILABLE,
                _ => StatusCode::BAD_REQUEST,
            };
            (status, Json(e)).into_response()
        }
        Err(_) => (
            StatusCode::SERVICE_UNAVAILABLE,
            Json(anansi_core::storage::unavailable()),
        )
            .into_response(),
    }
}

fn adapter_vault_state(state: &Arc<ApiState>) -> Result<AdapterVaultState, CommandError> {
    let key = (Arc::as_ptr(state) as usize, state.token.clone());
    let mut guard = vault_registry()
        .lock()
        .map_err(|_| anansi_core::storage::unavailable())?;
    if let Some(existing) = guard.get(&key) {
        return Ok(existing.clone());
    }
    let root = state.core.storage_root()?;
    let created = AdapterVaultState::for_storage_root(root)?;
    guard.insert(key, created.clone());
    Ok(created)
}

async fn vault(
    Path(operation): Path<String>,
    State(state): State<Arc<ApiState>>,
    request: Request<Body>,
) -> Response {
    let bytes = match axum::body::to_bytes(request.into_body(), 4 * 1024).await {
        Ok(v) => v,
        Err(_) => {
            return error(
                StatusCode::BAD_REQUEST,
                ErrorCode::InvalidRequest,
                "Vault request exceeds its limit.",
            );
        }
    };
    let input = match serde_json::from_slice(&bytes) {
        Ok(v) => v,
        Err(_) => {
            return error(
                StatusCode::BAD_REQUEST,
                ErrorCode::InvalidRequest,
                "Use the supported vault request.",
            );
        }
    };
    match tokio::task::spawn_blocking(move || {
        let vault_state = adapter_vault_state(&state)?;
        let caller_id = format!("browser:{}", state.origin);
        vault_state.execute(
            Transport::Browser,
            &caller_id,
            Some(&state.origin),
            &operation,
            input,
        )
    })
    .await
    {
        Ok(Ok(value)) => Json(value).into_response(),
        Ok(Err(e)) => {
            let status = match e.code {
                ErrorCode::NotFound | ErrorCode::WorkspaceNotFound => StatusCode::NOT_FOUND,
                ErrorCode::Unauthorized => StatusCode::UNAUTHORIZED,
                ErrorCode::Forbidden | ErrorCode::VaultUnavailable => StatusCode::FORBIDDEN,
                ErrorCode::RevisionConflict
                | ErrorCode::ContentIntegrity
                | ErrorCode::UnsupportedSchema => StatusCode::CONFLICT,
                ErrorCode::StorageUnavailable => StatusCode::SERVICE_UNAVAILABLE,
                _ => StatusCode::BAD_REQUEST,
            };
            (status, Json(e)).into_response()
        }
        Err(_) => (
            StatusCode::SERVICE_UNAVAILABLE,
            Json(anansi_core::storage::unavailable()),
        )
            .into_response(),
    }
}

async fn artifact(
    Path(operation): Path<String>,
    State(state): State<Arc<ApiState>>,
    request: Request<Body>,
) -> Response {
    let bytes = match axum::body::to_bytes(request.into_body(), 320 * 1024).await {
        Ok(v) => v,
        Err(_) => {
            return error(
                StatusCode::BAD_REQUEST,
                ErrorCode::InvalidRequest,
                "Artifact request exceeds its limit.",
            );
        }
    };
    let input = match serde_json::from_slice(&bytes) {
        Ok(v) => v,
        Err(_) => {
            return error(
                StatusCode::BAD_REQUEST,
                ErrorCode::InvalidRequest,
                "Use the supported artifact request.",
            );
        }
    };
    match tokio::task::spawn_blocking(move || state.core.artifacts_command(&operation, input)).await
    {
        Ok(Ok(value)) => Json(value).into_response(),
        Ok(Err(e)) => {
            let status = match e.code {
                ErrorCode::NotFound | ErrorCode::MemoryNotFound => StatusCode::NOT_FOUND,
                ErrorCode::RevisionConflict
                | ErrorCode::ContentIntegrity
                | ErrorCode::UnsupportedSchema => StatusCode::CONFLICT,
                ErrorCode::StorageUnavailable => StatusCode::SERVICE_UNAVAILABLE,
                ErrorCode::VaultUnavailable => StatusCode::FORBIDDEN,
                ErrorCode::Forbidden => StatusCode::FORBIDDEN,
                ErrorCode::Unauthorized => StatusCode::UNAUTHORIZED,
                _ => StatusCode::BAD_REQUEST,
            };
            (status, Json(e)).into_response()
        }
        Err(_) => (
            StatusCode::SERVICE_UNAVAILABLE,
            Json(anansi_core::storage::unavailable()),
        )
            .into_response(),
    }
}
