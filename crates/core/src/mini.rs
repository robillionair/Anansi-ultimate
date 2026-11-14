//! Bundled ANANSI Mini: a host-controlled loopback inference sidecar plus
//! bounded runs. The browser can only invoke the versioned Mini ops; it
//! cannot choose binaries, argv, paths, ports, or models. The engine is a
//! single verified `llama-server` child, loopback-only, with an owned
//! lifecycle. Models are data: nothing executes before its SHA-256 is
//! verified against the pinned manifest.
use crate::{CommandError, Core, ErrorCode, ask::ConversationTurn, ask_stream::Control};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    collections::HashMap,
    io::Read,
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    sync::{Arc, Mutex, atomic::Ordering},
    time::{Duration, Instant},
};

pub const MINI_HELP_PACK_VERSION: u8 = 1;
pub const MINI_MAX_OUTPUT_TOKENS: u32 = 320;
const MINI_MAX_RUNS: usize = 4;
const MINI_RUN_TTL_SECS: u64 = 600;
const MINI_CTX_SIZE: u32 = 2048;
const MINI_START_TIMEOUT_SECS: u64 = 30;
const MINI_INFERENCE_TIMEOUT_SECS: u64 = 180;
const MINI_MAX_CONTEXT_TURNS: usize = 3;
const MINI_MAX_CONTEXT_ANSWER_CHARS: usize = 600;
const MINI_MAX_CONTEXT_CHARS: usize = 2000;
const MINI_MAX_CRASH_RESTARTS_PER_MINUTE: u32 = 2;

// ---------------------------------------------------------------- DTOs

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MiniStartRequest {
    pub contract_version: u8,
    pub prompt: String,
    #[serde(default)]
    pub conversation_context: Vec<ConversationTurn>,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MiniRunRequest {
    pub contract_version: u8,
    pub id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MiniResponse {
    pub contract_version: u8,
    pub answer: String,
    pub model: String,
    pub help_pack_version: u8,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MiniRunResponse {
    pub contract_version: u8,
    pub id: String,
    pub state: String,
    pub partial_answer: String,
    pub response: Option<MiniResponse>,
    pub error: Option<CommandError>,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MiniStatusRequest {
    pub contract_version: u8,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MiniStatusResponse {
    pub contract_version: u8,
    pub state: String,
    pub model: Option<String>,
    pub help_pack_version: u8,
    pub reason: Option<String>,
}

// ------------------------------------------------------------- help pack

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct MiniHelpPackEntry {
    key: String,
    title: String,
    body: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct MiniHelpPack {
    version: u8,
    persona: String,
    entries: Vec<MiniHelpPackEntry>,
}

const MINI_HELP_PACK_JSON: &str = include_str!("mini_help_pack.json");

fn load_help_pack() -> Result<MiniHelpPack, CommandError> {
    let pack: MiniHelpPack = serde_json::from_str(MINI_HELP_PACK_JSON).map_err(|_| {
        CommandError::new(
            ErrorCode::InvalidRequest,
            "ANANSI Mini help content is unavailable.",
        )
    })?;
    if pack.version != MINI_HELP_PACK_VERSION
        || pack.persona.trim().is_empty()
        || pack.entries.is_empty()
    {
        return Err(CommandError::new(
            ErrorCode::InvalidRequest,
            "ANANSI Mini help content is unavailable.",
        ));
    }
    // Keys identify shipped capabilities (checked against the UI by the
    // node suite); they must be present and unique.
    let mut keys = std::collections::HashSet::new();
    for entry in &pack.entries {
        if entry.key.trim().is_empty() || !keys.insert(entry.key.clone()) {
            return Err(CommandError::new(
                ErrorCode::InvalidRequest,
                "ANANSI Mini help content is unavailable.",
            ));
        }
    }
    Ok(pack)
}

fn build_system_prompt(pack: &MiniHelpPack) -> String {
    let mut prompt = String::from(pack.persona.trim());
    prompt.push_str(
        "\n\nANANSI facts. Only these statements about the app are true; do not invent others:\n",
    );
    for entry in &pack.entries {
        prompt.push_str(&format!("- {}: {}\n", entry.title, entry.body));
    }
    prompt
}

#[derive(Serialize)]
struct MiniChatMessage {
    role: &'static str,
    content: String,
}

fn build_mini_messages(
    pack: &MiniHelpPack,
    context: &[(String, String)],
    prompt: &str,
) -> Vec<MiniChatMessage> {
    let mut messages = vec![MiniChatMessage {
        role: "system",
        content: build_system_prompt(pack),
    }];
    for (question, answer) in context {
        messages.push(MiniChatMessage {
            role: "user",
            content: question.clone(),
        });
        messages.push(MiniChatMessage {
            role: "assistant",
            content: answer.clone(),
        });
    }
    messages.push(MiniChatMessage {
        role: "user",
        content: prompt.to_string(),
    });
    messages
}

/// Mirror Ask's follow-up-context bounds: at most 3 turns, non-empty
/// question/answer, questions bounded, answers truncated, oldest turns
/// dropped until the total fits. Turns are conversation content only.
fn validate_mini_context(
    turns: &[ConversationTurn],
) -> Result<Vec<(String, String)>, CommandError> {
    if turns.len() > MINI_MAX_CONTEXT_TURNS {
        return Err(CommandError::new(
            ErrorCode::InvalidRequest,
            "Conversation context is limited to the last 3 turns.",
        ));
    }
    let mut kept: Vec<(String, String)> = Vec::with_capacity(turns.len());
    for turn in turns {
        let question = turn.question.trim();
        let answer = turn.answer.trim();
        if question.is_empty() || answer.is_empty() {
            return Err(CommandError::new(
                ErrorCode::InvalidRequest,
                "Conversation turns must have a non-empty question and answer.",
            ));
        }
        if question.len() > 500 {
            return Err(CommandError::new(
                ErrorCode::InvalidRequest,
                "Conversation questions cannot exceed 500 characters.",
            ));
        }
        let truncated: String = answer.chars().take(MINI_MAX_CONTEXT_ANSWER_CHARS).collect();
        kept.push((question.to_string(), truncated));
    }
    while kept.len() > 1
        && kept.iter().map(|(q, a)| q.len() + a.len()).sum::<usize>() > MINI_MAX_CONTEXT_CHARS
    {
        kept.remove(0);
    }
    Ok(kept)
}

// -------------------------------------------------------------- manifest

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct MiniManifestFile {
    file: String,
    sha256: String,
    bytes: u64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct MiniManifestModel {
    id: String,
    revision: String,
    file: String,
    sha256: String,
    bytes: u64,
    license: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct MiniManifestRuntime {
    name: String,
    build: String,
    commit: String,
    license: String,
    server_binary: String,
    files: Vec<MiniManifestFile>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct MiniManifest {
    version: u8,
    model: MiniManifestModel,
    runtime: MiniManifestRuntime,
}

fn sha256_file(path: &Path) -> Result<String, std::io::Error> {
    let mut file = std::fs::File::open(path)?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 65536];
    loop {
        let n = file.read(&mut buf)?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Ok(format!("{:x}", hasher.finalize()))
}

fn verify_mini_asset(
    dir: &Path,
    file: &str,
    sha256: &str,
    bytes: u64,
    kind: &str,
) -> Result<(), String> {
    // Plain file names only: no traversal out of the assets directory.
    if file.is_empty() || file.contains('/') || file.contains('\\') || file.contains("..") {
        return Err(format!("Mini {kind} asset path is not a plain file name."));
    }
    let path = dir.join(file);
    let meta =
        std::fs::metadata(&path).map_err(|_| format!("Mini {kind} asset is missing: {file}."))?;
    if meta.len() != bytes {
        return Err(format!("Mini {kind} asset size mismatch: {file}."));
    }
    let actual =
        sha256_file(&path).map_err(|_| format!("Mini {kind} asset is unreadable: {file}."))?;
    if actual != sha256 {
        return Err(format!(
            "Mini {kind} asset failed its integrity check: {file}."
        ));
    }
    Ok(())
}

fn verify_mini_manifest(dir: &Path) -> Result<MiniManifest, String> {
    let text = std::fs::read_to_string(dir.join("mini-assets.json"))
        .map_err(|_| "ANANSI Mini is not installed on this computer.".to_string())?;
    let manifest: MiniManifest = serde_json::from_str(&text)
        .map_err(|_| "Mini assets manifest is unreadable.".to_string())?;
    if manifest.version != 1 {
        return Err("Unsupported Mini assets manifest version.".to_string());
    }
    // Provenance fields are part of the pinned identity; an empty one
    // means the manifest is malformed, not merely terse.
    if manifest.model.id.trim().is_empty()
        || manifest.model.revision.trim().is_empty()
        || manifest.model.license.trim().is_empty()
        || manifest.runtime.name.trim().is_empty()
        || manifest.runtime.build.trim().is_empty()
        || manifest.runtime.commit.trim().is_empty()
        || manifest.runtime.license.trim().is_empty()
    {
        return Err("Mini assets manifest is missing provenance details.".to_string());
    }
    verify_mini_asset(
        dir,
        &manifest.model.file,
        &manifest.model.sha256,
        manifest.model.bytes,
        "model",
    )?;
    if !manifest
        .runtime
        .files
        .iter()
        .any(|f| f.file == manifest.runtime.server_binary)
    {
        return Err("Mini runtime manifest does not verify its server binary.".to_string());
    }
    for file in &manifest.runtime.files {
        verify_mini_asset(dir, &file.file, &file.sha256, file.bytes, "runtime")?;
    }
    Ok(manifest)
}

// ---------------------------------------------------------------- engine

pub(crate) struct MiniEngine {
    child: Option<Child>,
    port: Option<u16>,
    manifest: Option<MiniManifest>,
    restarts: u32,
    window_start: Option<Instant>,
    last_error: Option<String>,
    stderr_tail: String,
}

impl Default for MiniEngine {
    fn default() -> Self {
        Self {
            child: None,
            port: None,
            manifest: None,
            restarts: 0,
            window_start: None,
            last_error: None,
            stderr_tail: String::new(),
        }
    }
}

pub(crate) type MiniEngineShared = Arc<Mutex<MiniEngine>>;

/// Asset resolution: the `ANANSI_MINI_ASSETS` override first (development
/// and the desktop launcher's resource mapping), else a `mini-assets`
/// directory beside the host executable. Every candidate goes through the
/// same manifest verification; resolution alone never trusts a directory.
fn mini_assets_dir() -> PathBuf {
    if let Some(dir) = std::env::var_os("ANANSI_MINI_ASSETS").filter(|v| !v.is_empty()) {
        return PathBuf::from(dir);
    }
    std::env::current_exe()
        .ok()
        .and_then(|exe| exe.parent().map(|p| p.join("mini-assets")))
        .unwrap_or_else(|| PathBuf::from("mini-assets"))
}

fn mini_thread_count() -> u32 {
    std::thread::available_parallelism()
        .map(|n| n.get() as u32)
        .unwrap_or(2)
        .clamp(1, 4)
}

/// The fixed argv template. Only the verified asset paths, the allocated
/// loopback port, and the host-derived thread count vary; no user input,
/// model text, or config value can alter the flags.
fn build_mini_argv(dir: &Path, manifest: &MiniManifest, port: u16) -> Vec<std::ffi::OsString> {
    vec![
        "-m".into(),
        dir.join(&manifest.model.file).into_os_string(),
        "-c".into(),
        MINI_CTX_SIZE.to_string().into(),
        "-t".into(),
        mini_thread_count().to_string().into(),
        "--host".into(),
        "127.0.0.1".into(),
        "--port".into(),
        port.to_string().into(),
        "-ngl".into(),
        "0".into(),
        "--load-mode".into(),
        "mmap".into(),
        "--cors-origins".into(),
        "localhost".into(),
    ]
}

fn allocate_loopback_port() -> Option<u16> {
    let listener = std::net::TcpListener::bind("127.0.0.1:0").ok()?;
    let port = listener.local_addr().ok()?.port();
    drop(listener);
    Some(port)
}

fn spawn_mini_engine(dir: &Path, manifest: &MiniManifest, port: u16) -> Result<Child, String> {
    let binary = dir.join(&manifest.runtime.server_binary);
    let mut command = Command::new(&binary);
    command.args(build_mini_argv(dir, manifest, port));
    // Run inside the assets directory so the server finds its sibling
    // shared libraries; the model path in the argv is absolute.
    command.current_dir(dir);
    command.stdin(Stdio::null());
    command.stdout(Stdio::null());
    command.stderr(Stdio::piped());
    #[cfg(unix)]
    {
        // If the host process dies, the engine must die with it: set the
        // parent-death signal, and guard the fork/prctl race by checking
        // the parent is still the process that spawned us.
        use std::os::unix::process::CommandExt;
        let parent = std::process::id();
        unsafe {
            command.pre_exec(move || {
                if libc::prctl(libc::PR_SET_PDEATHSIG, libc::SIGTERM as libc::c_ulong) != 0 {
                    return Err(std::io::Error::last_os_error());
                }
                if libc::getppid() as u32 != parent {
                    return Err(std::io::Error::new(
                        std::io::ErrorKind::Other,
                        "Mini parent exited before engine start",
                    ));
                }
                Ok(())
            });
        }
    }
    command
        .spawn()
        .map_err(|e| format!("Mini engine failed to start: {e}"))
}

fn drain_mini_stderr(mut stderr: std::process::ChildStderr, engine: MiniEngineShared) {
    std::thread::spawn(move || {
        let mut buf = Vec::new();
        let mut chunk = [0u8; 1024];
        loop {
            match stderr.read(&mut chunk) {
                Ok(0) => break,
                Ok(n) => {
                    buf.extend_from_slice(&chunk[..n]);
                    if buf.len() > 4096 {
                        buf.drain(..buf.len() - 4096);
                    }
                }
                Err(_) => break,
            }
        }
        let tail = String::from_utf8_lossy(&buf).into_owned();
        if let Ok(mut state) = engine.lock() {
            state.stderr_tail = tail;
        }
    });
}

fn wait_mini_ready(port: u16, child: &mut Child) -> Result<(), String> {
    let deadline = Instant::now() + Duration::from_secs(MINI_START_TIMEOUT_SECS);
    loop {
        match child.try_wait() {
            Ok(Some(status)) => {
                return Err(format!("Mini engine exited during startup ({status})."));
            }
            Ok(None) => {}
            Err(e) => return Err(format!("Mini engine status check failed: {e}")),
        }
        if let Ok((200, _)) = crate::ai_discovery::probe_http_loopback(
            "127.0.0.1",
            port,
            "/health",
            Duration::from_millis(500),
        ) {
            return Ok(());
        }
        if Instant::now() >= deadline {
            return Err("Mini engine did not become ready in time.".to_string());
        }
        std::thread::sleep(Duration::from_millis(250));
    }
}

fn engine_health(port: u16) -> bool {
    crate::ai_discovery::probe_http_loopback(
        "127.0.0.1",
        port,
        "/health",
        Duration::from_millis(500),
    )
    .map(|(status, _)| status == 200)
    .unwrap_or(false)
}

/// Ensure a live, healthy engine; spawn (after verification) or restart
/// within the bounded crash budget when needed. Holds the engine lock for
/// the whole sequence so two callers can never spawn two engines.
fn ensure_mini_engine(
    engine: &MiniEngineShared,
    dir: &Path,
) -> Result<(u16, MiniManifest), CommandError> {
    let mut state = engine.lock().map_err(|_| crate::storage::unavailable())?;
    // Reuse a live, healthy child without re-hashing the assets.
    let cached = state.manifest.clone();
    let cached_port = state.port;
    if let (Some(child), Some(port), Some(manifest)) = (state.child.as_mut(), cached_port, cached)
        && child.try_wait().ok() == Some(None)
        && engine_health(port)
    {
        return Ok((port, manifest));
    }
    // Reap a dead or unhealthy child and account the crash. The engine is
    // stateless, so killing only our own child handle is safe.
    if state.child.is_some() {
        if let Some(mut child) = state.child.take() {
            let _ = child.kill();
            let _ = child.wait();
        }
        state.port = None;
        state.manifest = None;
        let now = Instant::now();
        let in_window = state
            .window_start
            .map(|w| now.duration_since(w) < Duration::from_secs(60))
            .unwrap_or(false);
        if in_window {
            state.restarts += 1;
        } else {
            state.window_start = Some(now);
            state.restarts = 1;
        }
        if state.restarts > MINI_MAX_CRASH_RESTARTS_PER_MINUTE {
            let reason =
                "ANANSI Mini stopped repeatedly. Restart the app and try again.".to_string();
            state.last_error = Some(reason.clone());
            return Err(CommandError::new(ErrorCode::InvalidRequest, &reason));
        }
    }
    let manifest = verify_mini_manifest(dir)
        .map_err(|reason| CommandError::new(ErrorCode::InvalidRequest, &reason))?;
    let port = allocate_loopback_port().ok_or_else(|| {
        CommandError::new(
            ErrorCode::InvalidRequest,
            "ANANSI Mini could not allocate a local port.",
        )
    })?;
    let mut child = spawn_mini_engine(dir, &manifest, port)
        .map_err(|reason| CommandError::new(ErrorCode::InvalidRequest, &reason))?;
    if let Some(stderr) = child.stderr.take() {
        drain_mini_stderr(stderr, engine.clone());
    }
    if let Err(reason) = wait_mini_ready(port, &mut child) {
        let _ = child.kill();
        let _ = child.wait();
        state.last_error = Some(reason.clone());
        return Err(CommandError::new(ErrorCode::InvalidRequest, &reason));
    }
    state.child = Some(child);
    state.port = Some(port);
    state.manifest = Some(manifest.clone());
    state.last_error = None;
    Ok((port, manifest))
}

// ------------------------------------------------------------------- runs

pub(crate) struct MiniRun {
    created: Instant,
    control: Arc<Control>,
    result: Option<Result<MiniResponse, CommandError>>,
}

pub(crate) type MiniRuns = Arc<Mutex<HashMap<String, MiniRun>>>;

fn run_mini_once(
    port: u16,
    manifest: &MiniManifest,
    pack: &MiniHelpPack,
    context: &[(String, String)],
    prompt: &str,
    control: &Control,
) -> Result<MiniResponse, CommandError> {
    if control.cancelled.load(Ordering::SeqCst) {
        return Err(CommandError::new(
            ErrorCode::InvalidRequest,
            "Mini run cancelled.",
        ));
    }
    let messages = build_mini_messages(pack, context, prompt);
    let body = serde_json::json!({
        "model": manifest.model.id,
        "messages": messages,
        "stream": true,
        "max_tokens": MINI_MAX_OUTPUT_TOKENS,
        "temperature": 0.7,
    })
    .to_string();
    let result = crate::ask::http_post_loopback(
        "127.0.0.1",
        port,
        "/v1/chat/completions",
        &body,
        Duration::from_secs(MINI_INFERENCE_TIMEOUT_SECS),
        Some(control),
    );
    match result {
        Ok((200, res_body)) => {
            let answer = serde_json::from_str::<serde_json::Value>(&res_body)
                .ok()
                .and_then(|v| {
                    v.get("response")
                        .and_then(|r| r.as_str())
                        .map(str::to_string)
                })
                .unwrap_or_default();
            let answer = answer.trim().to_string();
            if answer.is_empty() {
                return Err(CommandError::new(
                    ErrorCode::InvalidRequest,
                    "ANANSI Mini returned an empty answer. Try again.",
                ));
            }
            Ok(MiniResponse {
                contract_version: 1,
                answer,
                model: "ANANSI Mini".to_string(),
                help_pack_version: MINI_HELP_PACK_VERSION,
            })
        }
        Ok((status, _)) => Err(CommandError::new(
            ErrorCode::InvalidRequest,
            &format!("ANANSI Mini answered with an unexpected status ({status}). Try again."),
        )),
        Err(()) => Err(CommandError::new(
            ErrorCode::InvalidRequest,
            "ANANSI Mini did not answer. The local Mini engine may have stopped; try again.",
        )),
    }
}

impl Core {
    pub fn start_mini(&self, request: MiniStartRequest) -> Result<MiniRunResponse, CommandError> {
        if request.contract_version != 1 {
            return Err(CommandError::new(
                ErrorCode::UnsupportedContract,
                "This contract version is not supported.",
            ));
        }
        let prompt = request.prompt.trim();
        if prompt.is_empty() || prompt.len() > 500 {
            return Err(CommandError::new(
                ErrorCode::InvalidRequest,
                "Use a bounded Mini message.",
            ));
        }
        let context = validate_mini_context(&request.conversation_context)?;
        let pack = load_help_pack()?;
        let dir = mini_assets_dir();
        let canonical = std::fs::canonicalize(&dir).unwrap_or(dir);
        let (port, manifest) = ensure_mini_engine(&self.mini_engine, &canonical)?;
        let id = crate::content::random_id()?;
        let control = Arc::new(Control::default());
        let mut runs = self
            .mini_runs
            .lock()
            .map_err(|_| crate::storage::unavailable())?;
        runs.retain(|_, run| {
            if run.created.elapsed().as_secs() > MINI_RUN_TTL_SECS {
                run.control.cancel();
                false
            } else {
                true
            }
        });
        if runs.len() >= MINI_MAX_RUNS {
            return Err(CommandError::new(
                ErrorCode::InvalidRequest,
                "At most four Mini runs may be retained. Cancel or forget a run first.",
            ));
        }
        runs.insert(
            id.clone(),
            MiniRun {
                created: Instant::now(),
                control: control.clone(),
                result: None,
            },
        );
        drop(runs);
        let core = self.clone();
        let run_id = id.clone();
        let prompt_owned = prompt.to_string();
        std::thread::spawn(move || {
            let response = run_mini_once(port, &manifest, &pack, &context, &prompt_owned, &control);
            if let Ok(mut runs) = core.mini_runs.lock()
                && let Some(run) = runs.get_mut(&run_id)
            {
                run.result = Some(response);
            }
        });
        Ok(MiniRunResponse {
            contract_version: 1,
            id,
            state: "running".into(),
            partial_answer: String::new(),
            response: None,
            error: None,
        })
    }

    pub fn control_mini(
        &self,
        operation: &str,
        request: MiniRunRequest,
    ) -> Result<MiniRunResponse, CommandError> {
        if request.contract_version != 1 {
            return Err(CommandError::new(
                ErrorCode::UnsupportedContract,
                "Unsupported Mini contract.",
            ));
        }
        let mut runs = self
            .mini_runs
            .lock()
            .map_err(|_| crate::storage::unavailable())?;
        let run = runs
            .get_mut(&request.id)
            .ok_or_else(|| CommandError::new(ErrorCode::NotFound, "Mini run not found."))?;
        if operation == "mini-cancel" || operation == "mini-forget" {
            run.control.cancel();
        }
        let cancelled = run.control.cancelled.load(Ordering::SeqCst);
        let (response, error) = match &run.result {
            Some(Ok(response)) if !cancelled => (Some(response.clone()), None),
            Some(Err(error)) if !cancelled => (None, Some(error.clone())),
            _ => (None, None),
        };
        let partial_answer = if cancelled {
            String::new()
        } else {
            run.control
                .answer
                .lock()
                .map_err(|_| crate::storage::unavailable())?
                .clone()
        };
        let state = if cancelled {
            "cancelled"
        } else if run.result.is_some() {
            "completed"
        } else {
            "running"
        };
        let result = MiniRunResponse {
            contract_version: 1,
            id: request.id.clone(),
            state: state.into(),
            partial_answer,
            response,
            error,
        };
        if operation == "mini-forget" {
            runs.remove(&request.id);
        }
        Ok(result)
    }

    /// Read-only engine state. Never starts the engine and never runs
    /// inference: starting is the explicit act of sending a Mini message.
    pub fn mini_status(
        &self,
        request: MiniStatusRequest,
    ) -> Result<MiniStatusResponse, CommandError> {
        if request.contract_version != 1 {
            return Err(CommandError::new(
                ErrorCode::UnsupportedContract,
                "Unsupported Mini contract.",
            ));
        }
        let mut state = self
            .mini_engine
            .lock()
            .map_err(|_| crate::storage::unavailable())?;
        let model = state.manifest.as_ref().map(|m| m.model.id.clone());
        let (state_name, reason) = if let Some(child) = state.child.as_mut() {
            let alive = child.try_wait().ok() == Some(None);
            if alive && state.port.map(engine_health).unwrap_or(false) {
                ("ready", None)
            } else if alive {
                (
                    "unavailable",
                    Some(
                        "ANANSI Mini is not answering. Try sending a message to restart it."
                            .to_string(),
                    ),
                )
            } else {
                (
                    "unavailable",
                    Some("ANANSI Mini stopped. Sending a message restarts it.".to_string()),
                )
            }
        } else if let Some(reason) = state.last_error.clone() {
            ("unavailable", Some(reason))
        } else {
            ("not-started", None)
        };
        Ok(MiniStatusResponse {
            contract_version: 1,
            state: state_name.to_string(),
            model,
            help_pack_version: MINI_HELP_PACK_VERSION,
            reason,
        })
    }

    /// Stop the owned engine child, if any. Called on graceful backend
    /// shutdown. The engine is stateless, so terminating only our own
    /// child handle is safe. On Unix the child also dies with its parent
    /// via the parent-death signal set at spawn.
    pub fn stop_mini_engine(&self) {
        if let Ok(mut state) = self.mini_engine.lock() {
            if let Some(mut child) = state.child.take() {
                let _ = child.kill();
                let _ = child.wait();
            }
            state.port = None;
            state.manifest = None;
            state.last_error = None;
        }
    }
}

// ------------------------------------------------------------------ tests

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use std::net::TcpListener;

    fn test_manifest() -> MiniManifest {
        MiniManifest {
            version: 1,
            model: MiniManifestModel {
                id: "test-model".to_string(),
                revision: "test-revision".to_string(),
                file: "model.gguf".to_string(),
                sha256: String::new(),
                bytes: 0,
                license: "Apache-2.0".to_string(),
            },
            runtime: MiniManifestRuntime {
                name: "test-runtime".to_string(),
                build: "b0".to_string(),
                commit: "test".to_string(),
                license: "MIT".to_string(),
                server_binary: "fake-server".to_string(),
                files: vec![],
            },
        }
    }

    #[test]
    fn help_pack_loads_and_covers_the_spike_failures() {
        let pack = load_help_pack().expect("embedded help pack parses");
        assert_eq!(pack.version, MINI_HELP_PACK_VERSION);
        assert_eq!(pack.entries.len(), 12);
        assert!(pack.persona.contains("ANANSI Mini"));
        let system = build_system_prompt(&pack);
        // F4: identity is a small assistant, not the app.
        assert!(system.contains("not the ANANSI app itself"));
        // F1: exact Save-as-note placement.
        assert!(system.contains("appears under an answer in Chat"));
        // F2: setup deflects to the deterministic UI, never narrates keys.
        assert!(system.contains("open Settings, then AI setup"));
        // F3: backup/restore kept distinct.
        assert!(system.contains("Exporting a backup does not create a new workspace"));
        // Negative constraints: no invented collaboration.
        assert!(system.contains("no user-to-user chat"));
    }

    #[test]
    fn mini_messages_order_system_context_then_prompt() {
        let pack = load_help_pack().unwrap();
        let context = vec![("Hello".to_string(), "Hi there".to_string())];
        let messages = build_mini_messages(&pack, &context, "What can you do?");
        assert_eq!(messages[0].role, "system");
        assert_eq!(messages[1].role, "user");
        assert_eq!(messages[1].content, "Hello");
        assert_eq!(messages[2].role, "assistant");
        assert_eq!(messages[2].content, "Hi there");
        assert_eq!(messages[3].role, "user");
        assert_eq!(messages[3].content, "What can you do?");
    }

    #[test]
    fn context_bounds_mirror_ask() {
        let turn = |q: &str, a: &str| ConversationTurn {
            question: q.to_string(),
            answer: a.to_string(),
        };
        // More than 3 turns is rejected.
        let four = vec![
            turn("q1", "a1"),
            turn("q2", "a2"),
            turn("q3", "a3"),
            turn("q4", "a4"),
        ];
        assert!(validate_mini_context(&four).is_err());
        // Empty answers are rejected.
        assert!(validate_mini_context(&[turn("q", "")]).is_err());
        // Over-long questions are rejected.
        assert!(validate_mini_context(&[turn(&"q".repeat(501), "a")]).is_err());
        // Over-long answers are truncated to 600 chars.
        let kept = validate_mini_context(&[turn("q", &"a".repeat(900))]).unwrap();
        assert_eq!(kept[0].1.chars().count(), 600);
        // Oversized totals drop the oldest turn (3 x ~700 chars > 2000).
        let big = "a".repeat(600);
        let long_q = "q".repeat(100);
        let kept = validate_mini_context(&[
            turn(&format!("first{long_q}"), &big),
            turn(&format!("second{long_q}"), &big),
            turn(&format!("third{long_q}"), &big),
        ])
        .unwrap();
        assert!(kept.len() < 3);
        assert!(kept.last().unwrap().0.starts_with("third"));
    }

    #[test]
    fn argv_is_a_fixed_template_with_no_user_content() {
        let manifest = test_manifest();
        let dir = Path::new("/tmp/mini-assets");
        let argv = build_mini_argv(dir, &manifest, 18231);
        let joined: Vec<String> = argv
            .iter()
            .map(|a| a.to_string_lossy().into_owned())
            .collect();
        assert_eq!(joined[0], "-m");
        assert!(joined[1].ends_with("model.gguf"));
        assert_eq!(joined[2], "-c");
        assert_eq!(joined[3], "2048");
        assert_eq!(joined[4], "-t");
        assert_eq!(joined[6], "--host");
        assert_eq!(joined[7], "127.0.0.1");
        assert_eq!(joined[8], "--port");
        assert_eq!(joined[9], "18231");
        assert_eq!(joined[10], "-ngl");
        assert_eq!(joined[11], "0");
        assert_eq!(joined[12], "--load-mode");
        assert_eq!(joined[13], "mmap");
        assert_eq!(joined[14], "--cors-origins");
        assert_eq!(joined[15], "localhost");
        // A hostile prompt can never reach the argv.
        let prompt = "x; rm -rf /";
        assert!(!joined.iter().any(|a| a.contains(prompt)));
    }

    fn write_test_assets(dir: &Path, tamper: bool) -> MiniManifest {
        std::fs::create_dir_all(dir).unwrap();
        let model_bytes = b"fake model bytes";
        let server_bytes = b"fake server bytes";
        std::fs::write(dir.join("model.gguf"), model_bytes).unwrap();
        std::fs::write(dir.join("fake-server"), server_bytes).unwrap();
        let mut manifest = test_manifest();
        manifest.model.sha256 = sha256_file(&dir.join("model.gguf")).unwrap();
        manifest.model.bytes = model_bytes.len() as u64;
        manifest.runtime.files = vec![MiniManifestFile {
            file: "fake-server".to_string(),
            sha256: sha256_file(&dir.join("fake-server")).unwrap(),
            bytes: server_bytes.len() as u64,
        }];
        let text = serde_json::json!({
            "version": 1,
            "model": {
                "id": manifest.model.id,
                "revision": manifest.model.revision,
                "file": manifest.model.file,
                "sha256": manifest.model.sha256,
                "bytes": manifest.model.bytes,
                "license": manifest.model.license,
            },
            "runtime": {
                "name": manifest.runtime.name,
                "build": manifest.runtime.build,
                "commit": manifest.runtime.commit,
                "license": manifest.runtime.license,
                "serverBinary": manifest.runtime.server_binary,
                "files": [{
                    "file": "fake-server",
                    "sha256": manifest.runtime.files[0].sha256,
                    "bytes": manifest.runtime.files[0].bytes,
                }],
            },
        })
        .to_string();
        std::fs::write(dir.join("mini-assets.json"), text).unwrap();
        if tamper {
            std::fs::write(dir.join("model.gguf"), b"tampered model bytes").unwrap();
        }
        manifest
    }

    fn unique_test_dir(tag: &str) -> PathBuf {
        let id = crate::content::random_id().unwrap_or_else(|_| "fallback".to_string());
        std::env::temp_dir().join(format!("anansi-mini-test-{tag}-{id}"))
    }

    #[test]
    fn manifest_verification_accepts_matching_assets() {
        let dir = unique_test_dir("ok");
        write_test_assets(&dir, false);
        let manifest = verify_mini_manifest(&dir).expect("matching assets verify");
        assert_eq!(manifest.model.id, "test-model");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn manifest_verification_refuses_tamper_size_and_traversal() {
        let dir = unique_test_dir("tamper");
        write_test_assets(&dir, true);
        assert!(verify_mini_manifest(&dir).is_err());
        let _ = std::fs::remove_dir_all(&dir);

        let dir = unique_test_dir("missing");
        std::fs::create_dir_all(&dir).unwrap();
        assert!(verify_mini_manifest(&dir).is_err());
        let _ = std::fs::remove_dir_all(&dir);

        // Traversal in a file name is refused even if the target exists.
        let dir = unique_test_dir("traversal");
        std::fs::create_dir_all(&dir).unwrap();
        assert!(verify_mini_asset(&dir, "../escape", "00", 0, "model").is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn status_is_read_only_and_reports_not_started() {
        let core = Core::default();
        let status = core
            .mini_status(MiniStatusRequest {
                contract_version: 1,
            })
            .unwrap();
        assert_eq!(status.state, "not-started");
        assert_eq!(status.model, None);
        assert_eq!(status.help_pack_version, MINI_HELP_PACK_VERSION);
        // No engine was spawned by the status read.
        assert!(core.mini_engine.lock().unwrap().child.is_none());
    }

    #[test]
    fn start_refuses_without_assets_and_creates_no_run() {
        let core = Core::default();
        let dir = unique_test_dir("empty");
        std::fs::create_dir_all(&dir).unwrap();
        let engine: MiniEngineShared = Arc::new(Mutex::new(MiniEngine::default()));
        let result = ensure_mini_engine(&engine, &dir);
        assert!(result.is_err());
        assert!(engine.lock().unwrap().child.is_none());
        assert!(core.mini_runs.lock().unwrap().is_empty());
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// A fake loopback inference server: one canned SSE stream, explicit
    /// Content-Length (the client does not need chunked decoding here).
    fn fake_sse_server(body: String) -> (u16, std::thread::JoinHandle<()>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let handle = std::thread::spawn(move || {
            if let Ok((mut stream, _)) = listener.accept() {
                let mut buf = [0u8; 8192];
                let _ = stream.read(&mut buf);
                let response = format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                    body.len(),
                    body
                );
                let _ = stream.write_all(response.as_bytes());
                let _ = stream.flush();
            }
        });
        (port, handle)
    }

    #[test]
    fn mini_run_streams_from_a_fake_loopback_server() {
        let sse = "data: {\"choices\":[{\"delta\":{\"content\":\"Hello\"}}]}\n\ndata: {\"choices\":[{\"delta\":{\"content\":\" Mini\"}}]}\n\ndata: [DONE]\n\n".to_string();
        let (port, handle) = fake_sse_server(sse);
        let manifest = test_manifest();
        let pack = load_help_pack().unwrap();
        let control = Control::default();
        let response = run_mini_once(port, &manifest, &pack, &[], "Hello", &control).unwrap();
        assert_eq!(response.answer, "Hello Mini");
        assert_eq!(response.model, "ANANSI Mini");
        assert!(control.finished.load(Ordering::SeqCst));
        let _ = handle.join();
    }

    #[test]
    fn mini_run_cancel_closes_the_socket_promptly() {
        // A server that accepts and then never answers.
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let server = std::thread::spawn(move || {
            if let Ok((mut stream, _)) = listener.accept() {
                let mut buf = [0u8; 8192];
                let _ = stream.read(&mut buf);
                std::thread::sleep(Duration::from_secs(30));
            }
        });
        let manifest = test_manifest();
        let pack = load_help_pack().unwrap();
        let control = Arc::new(Control::default());
        let worker_control = control.clone();
        let started = Instant::now();
        let worker = std::thread::spawn(move || {
            run_mini_once(port, &manifest, &pack, &[], "Hello", &worker_control)
        });
        std::thread::sleep(Duration::from_millis(200));
        control.cancel();
        let result = worker.join().expect("worker thread joins");
        assert!(result.is_err());
        assert!(
            started.elapsed() < Duration::from_secs(10),
            "cancel must end the run promptly, took {:?}",
            started.elapsed()
        );
        drop(server);
    }

    #[test]
    fn stderr_tail_starts_empty() {
        let engine = MiniEngine::default();
        assert!(engine.stderr_tail.is_empty());
    }
}

#[cfg(test)]
#[path = "mini_review_tests.rs"]
mod mini_review_tests;
