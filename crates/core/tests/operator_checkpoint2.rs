//! Operator Checkpoint 2: conversational OpenRouter setup and
//! approval-bound Cloud Chat, driven through the actual application
//! entry point (`Core::ai_command`) against synthetic loopback
//! OpenRouter-shaped servers. No live provider, no real credential,
//! no paid call: the credential is the native-prompt test hook value
//! resolved through the keyring mock, and every server is a local
//! `TcpListener` with hit counters.
//!
//! Recurring assertions: refused requests produce **zero** provider
//! traffic; a bound stream serves the exact approved target and a
//! replacement target receives zero requests; failed saves preserve
//! the previous configuration; restart retains config, credential
//! presence, and the Cloud Chat target while verification stays
//! session-scoped.

use anansi_core::{CommandError, Core, ErrorCode};
use serde_json::{Value, json};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpListener;
use std::sync::Arc;
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::time::{Duration, Instant};

/// The fake key the native-prompt test hook supplies. It is a
/// synthetic value that exists only inside this test process.
const FAKE_KEY: &str = "sk-or-fake-test-key-0000";

// ---------------------------------------------------------------------------
// Fake OpenRouter-shaped server: scripted GET /v1/models, SSE streaming
// chat completions, JSON unary completions. Records every request.

struct Script {
    status: u16,
    headers: Vec<(String, String)>,
    body: String,
}

struct FakeOpenRouter {
    base_url: String,
    hits: Arc<AtomicUsize>,
    requests: Arc<Mutex<Vec<(String, String)>>>,
    authorizations: Arc<Mutex<Vec<String>>>,
    models_seen: Arc<Mutex<Vec<String>>>,
    script: Arc<Mutex<Script>>,
    release: Arc<AtomicBool>,
}

impl FakeOpenRouter {
    fn set_script(&self, status: u16, headers: Vec<(String, String)>, body: &str) {
        *self.script.lock().unwrap() = Script {
            status,
            headers,
            body: body.to_string(),
        };
    }
    fn hits(&self) -> usize {
        self.hits.load(Ordering::SeqCst)
    }
    fn models_seen(&self) -> Vec<String> {
        self.models_seen.lock().unwrap().clone()
    }
}

fn start_fake_openrouter() -> FakeOpenRouter {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let port = listener.local_addr().unwrap().port();
    let hits = Arc::new(AtomicUsize::new(0));
    let requests = Arc::new(Mutex::new(Vec::new()));
    let authorizations = Arc::new(Mutex::new(Vec::new()));
    let models_seen = Arc::new(Mutex::new(Vec::new()));
    let script = Arc::new(Mutex::new(Script {
        status: 200,
        headers: vec![],
        body: r#"{"data":[]}"#.to_string(),
    }));
    let release = Arc::new(AtomicBool::new(false));
    let thread_state = (
        hits.clone(),
        requests.clone(),
        authorizations.clone(),
        models_seen.clone(),
        script.clone(),
        release.clone(),
    );
    std::thread::spawn(move || {
        for stream in listener.incoming() {
            let Ok(mut stream) = stream else { continue };
            let (hits, requests, authorizations, models_seen, script, release) =
                thread_state.clone();
            std::thread::spawn(move || {
                hits.fetch_add(1, Ordering::SeqCst);
                let _ = stream.set_read_timeout(Some(Duration::from_secs(15)));
                let mut reader = BufReader::new(stream.try_clone().unwrap());
                let mut request_line = String::new();
                if reader.read_line(&mut request_line).unwrap_or(0) == 0 {
                    return;
                }
                let mut parts = request_line.split_whitespace();
                let method = parts.next().unwrap_or("").to_string();
                let path = parts.next().unwrap_or("").to_string();
                requests.lock().unwrap().push((method.clone(), path.clone()));
                let mut content_length = 0usize;
                loop {
                    let mut line = String::new();
                    if reader.read_line(&mut line).unwrap_or(0) == 0 {
                        return;
                    }
                    if let Some((key, value)) = line.split_once(':') {
                        match key.trim().to_ascii_lowercase().as_str() {
                            "content-length" => {
                                content_length = value.trim().parse().unwrap_or(0);
                            }
                            "authorization" => {
                                authorizations.lock().unwrap().push(value.trim().to_string());
                            }
                            _ => {}
                        }
                    }
                    if line == "\r\n" {
                        break;
                    }
                }
                let mut body = vec![0u8; content_length];
                if content_length > 0 && reader.read_exact(&mut body).is_err() {
                    return;
                }
                let body_text = String::from_utf8_lossy(&body).to_string();
                if let Some(model) = requested_model(&body_text) {
                    models_seen.lock().unwrap().push(model);
                }
                if method == "GET" && path.ends_with("/models") {
                    let script = script.lock().unwrap();
                    let mut response = format!(
                        "HTTP/1.1 {} X\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n",
                        script.status,
                        script.body.len()
                    );
                    for (k, v) in &script.headers {
                        response.push_str(&format!("{k}: {v}\r\n"));
                    }
                    response.push_str("\r\n");
                    response.push_str(&script.body);
                    let _ = stream.write_all(response.as_bytes());
                    return;
                }
                if method == "POST" && path.ends_with("/chat/completions") {
                    if body_text.contains("\"stream\":true") {
                        let _ = stream.write_all(
                            b"HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n",
                        );
                        let mut send = |data: &str| {
                            let _ = stream
                                .write_all(format!("{:x}\r\n", data.len()).as_bytes());
                            let _ = stream.write_all(data.as_bytes());
                            let _ = stream.write_all(b"\r\n");
                            let _ = stream.flush();
                        };
                        send("data: {\"choices\":[{\"delta\":{\"content\":\"hello \"}}]}\n\n");
                        if body_text.contains("hold") {
                            let gate_start = Instant::now();
                            while !release.load(Ordering::SeqCst)
                                && gate_start.elapsed() < Duration::from_secs(30)
                            {
                                std::thread::sleep(Duration::from_millis(5));
                            }
                        }
                        send("data: {\"choices\":[{\"delta\":{\"content\":\"world\"}}]}\n\n");
                        send("data: {\"choices\":[{\"delta\":{},\"finish_reason\":\"stop\"}]}\n\n");
                        send("data: [DONE]\n\n");
                        let _ = stream.write_all(b"0\r\n\r\n");
                        return;
                    }
                    let reply = "{\"id\":\"x\",\"choices\":[{\"message\":{\"role\":\"assistant\",\"content\":\"authed reply\"},\"finish_reason\":\"stop\"}],\"usage\":{\"prompt_tokens\":4,\"completion_tokens\":2}}";
                    let response = format!(
                        "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                        reply.len(),
                        reply
                    );
                    let _ = stream.write_all(response.as_bytes());
                    return;
                }
                let _ = stream.write_all(
                    b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
                );
            });
        }
    });
    FakeOpenRouter {
        base_url: format!("http://127.0.0.1:{port}/api/v1"),
        hits,
        requests,
        authorizations,
        models_seen,
        script,
        release,
    }
}

fn requested_model(body: &str) -> Option<String> {
    let key = "\"model\":\"";
    let start = body.find(key)? + key.len();
    let end = body[start..].find('"')? + start;
    Some(body[start..end].to_string())
}

// ---------------------------------------------------------------------------
// Helpers

fn create_workspace(core: &Core, name: &str) -> String {
    let details = core
        .workspace_command("create", json!({ "contractVersion": 1, "name": name }))
        .unwrap();
    details["workspace"]["id"].as_str().unwrap().to_string()
}

fn core() -> (tempfile::TempDir, Core, String) {
    let dir = tempfile::tempdir().unwrap();
    let core = Core::with_storage_root(dir.path().to_path_buf());
    let ws = create_workspace(&core, "main");
    (dir, core, ws)
}

fn stamped(session_id: &str, mut body: Value) -> Value {
    body["callerContext"] = json!({ "session": session_id });
    body
}

/// Serializes the tests that drive the native-prompt test hook:
/// the hook reads process-global environment.
fn credential_prompt_lock() -> std::sync::MutexGuard<'static, ()> {
    static LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());
    LOCK.lock().unwrap_or_else(|p| p.into_inner())
}

fn credential_env_once() {
    static ONCE: std::sync::Once = std::sync::Once::new();
    ONCE.call_once(|| {
        keyring::set_default_credential_builder(keyring::mock::default_credential_builder());
        // SAFETY: set once, inside Once::call_once, before any
        // credential prompt can read it; the value is constant
        // for the whole test process.
        unsafe {
            std::env::set_var("ANANSI_PROVIDER_TEST_CREDENTIAL", FAKE_KEY);
        }
    });
}

/// Mint a reference and store the fake key through the native-prompt
/// test hook. Returns the reference.
fn store_credential(core: &Core, ws: &str, provider: &str) -> String {
    let reference = core
        .ai_command(
            "providers-credential-reference",
            json!({ "workspaceId": ws, "provider": provider }),
        )
        .unwrap()["reference"]
        .as_str()
        .unwrap()
        .to_string();
    let set = core
        .ai_command(
            "providers-credential-set",
            json!({ "workspaceId": ws, "provider": provider, "reference": reference }),
        )
        .unwrap();
    assert_eq!(set["stored"], true);
    reference
}

fn provider_entry(
    provider: &str,
    base_url: &str,
    reference: Option<&str>,
    model: &str,
    cost: &str,
) -> Value {
    json!({
        "config": {
            "provider": provider, "baseUrl": base_url,
            "credential": reference.map(|r| json!({ "provider": provider, "reference": r })),
            "enabled": true, "customEndpoint": true
        },
        // Loopback endpoints derive locality "local" even for
        // cloud-catalog providers; the approval binding compares
        // locality against the catalog, not this field.
        "locality": "local",
        "models": [{
            "id": model, "provider": provider,
            "capabilities": { "chat": true, "streaming": true, "vision": false,
                              "coding": true, "deepReasoning": false, "embeddings": false },
            "contextWindow": 8192, "cost": cost, "speed": "balanced"
        }]
    })
}

fn configure(core: &Core, ws: &str, config: Value) -> Result<Value, CommandError> {
    core.ai_command(
        "providers-configure",
        json!({ "workspaceId": ws, "config": config }),
    )
}

fn configure_add(core: &Core, ws: &str, provider: Value) -> Result<Value, CommandError> {
    core.ai_command(
        "providers-configure-add",
        json!({ "workspaceId": ws, "provider": provider }),
    )
}

fn provider_status(core: &Core, ws: &str) -> Value {
    core.ai_command("providers-status", json!({ "workspaceId": ws }))
        .unwrap()
}

fn status_entry<'a>(status: &'a Value, provider: &str) -> &'a Value {
    status["providers"]
        .as_array()
        .unwrap()
        .iter()
        .find(|p| p["provider"] == provider)
        .unwrap_or_else(|| panic!("provider {provider} missing from status: {status}"))
}

fn models_list(
    core: &Core,
    session: Option<&str>,
    ws: &str,
    provider: &str,
    base_url: Option<&str>,
    reference: Option<&str>,
) -> Result<Value, CommandError> {
    let mut body = json!({ "workspaceId": ws, "provider": provider });
    if let Some(url) = base_url {
        body["baseUrl"] = json!(url);
    }
    if let Some(reference) = reference {
        body["credentialReference"] = json!(reference);
    }
    if let Some(s) = session {
        body = stamped(s, body);
    }
    core.ai_command("providers-models-list", body)
}

fn cloud_target_set(
    core: &Core,
    session: Option<&str>,
    ws: &str,
    target: Value,
) -> Result<Value, CommandError> {
    let mut body = json!({ "workspaceId": ws, "target": target });
    if let Some(s) = session {
        body = stamped(s, body);
    }
    core.ai_command("providers-cloud-target-set", body)
}

fn chat_request(model: &str, text: &str) -> Value {
    json!({
        "model": model,
        "messages": [{
            "role": "user",
            "segments": [{ "text": text, "privacy": "standard" }]
        }]
    })
}

fn stream_start(core: &Core, ws: &str, extra: Value) -> Result<Value, CommandError> {
    let mut body = json!({
        "workspaceId": ws,
        "request": chat_request("model-a", "stream please"),
        "mode": "auto",
    });
    if let (Some(dst), Some(src)) = (body.as_object_mut(), extra.as_object()) {
        for (k, v) in src {
            dst.insert(k.clone(), v.clone());
        }
    }
    core.ai_command("providers-stream-start", stamped("s1", body))
}

fn poll(
    core: &Core,
    ws: &str,
    run_id: &str,
    capability: &str,
) -> Result<Value, CommandError> {
    core.ai_command(
        "providers-stream-poll",
        stamped(
            "s1",
            json!({ "workspaceId": ws, "runId": run_id, "capability": capability }),
        ),
    )
}

/// Poll until the stream reports done, collecting every event.
/// Fails the test on timeout (10s) so a hung stream cannot hang
/// the suite.
fn poll_until_done(core: &Core, ws: &str, run_id: &str, capability: &str) -> Vec<Value> {
    let deadline = Instant::now() + Duration::from_secs(10);
    let mut events = Vec::new();
    loop {
        let page = poll(core, ws, run_id, capability).unwrap();
        events.extend(page["events"].as_array().unwrap().iter().cloned());
        if page["done"].as_bool().unwrap() {
            return events;
        }
        assert!(
            Instant::now() < deadline,
            "stream {run_id} did not finish within 10s"
        );
        std::thread::sleep(Duration::from_millis(25));
    }
}

const MODELS_BODY: &str = r#"{"data":[
  {"id":"vendor/free-model:free","pricing":{"prompt":"0","completion":"0"}},
  {"id":"vendor/paid-model","pricing":{"prompt":"0.0000006","completion":"0.0000018"}},
  {"id":"vendor/free-named-paid:free","pricing":{"prompt":"0.000001","completion":"0.000002"}},
  {"id":"vendor/unnamed-free","pricing":{"prompt":"0.00","completion":"0.000"}},
  {"id":"vendor/no-pricing"},
  {"id":"vendor/numeric-pricing","pricing":{"prompt":0,"completion":0}},
  {"id":"vendor/malformed-pricing","pricing":{"prompt":"free","completion":"0"}}
]}"#;

// ---------------------------------------------------------------------------
// Models list

#[test]
fn models_list_pricing_comes_from_the_response_not_the_name() {
    let _lock = credential_prompt_lock();
    credential_env_once();
    let (_dir, core, ws) = core();
    let fake = start_fake_openrouter();
    fake.set_script(200, vec![], MODELS_BODY);
    let reference = store_credential(&core, &ws, "openrouter");

    let out = models_list(
        &core,
        None,
        &ws,
        "openrouter",
        Some(&fake.base_url),
        Some(&reference),
    )
    .unwrap();
    assert_eq!(out["provider"], "openrouter");
    assert_eq!(out["endpoint"], fake.base_url);
    let models = out["models"].as_array().unwrap();
    assert_eq!(models.len(), 7, "every listed id is returned: {models:?}");
    let by_id = |id: &str| {
        models
            .iter()
            .find(|m| m["id"] == id)
            .unwrap_or_else(|| panic!("model {id} missing"))
    };
    // Exact-zero pricing is free, whatever the name says.
    assert_eq!(by_id("vendor/free-model:free")["isFree"], true);
    assert_eq!(by_id("vendor/free-model:free")["pricingKnown"], true);
    assert_eq!(by_id("vendor/unnamed-free")["isFree"], true);
    // A ":free" name proves nothing when pricing is nonzero.
    assert_eq!(by_id("vendor/free-named-paid:free")["pricingKnown"], true);
    assert_eq!(by_id("vendor/free-named-paid:free")["isFree"], false);
    // Paid pricing is reported verbatim.
    assert_eq!(by_id("vendor/paid-model")["promptPrice"], "0.0000006");
    assert_eq!(by_id("vendor/paid-model")["completionPrice"], "0.0000018");
    assert_eq!(by_id("vendor/paid-model")["isFree"], false);
    // Missing, numeric, and malformed pricing are all unknown —
    // and unknown is never free.
    for id in [
        "vendor/no-pricing",
        "vendor/numeric-pricing",
        "vendor/malformed-pricing",
    ] {
        assert_eq!(by_id(id)["pricingKnown"], false, "{id}");
        assert_eq!(by_id(id)["isFree"], false, "{id}");
    }
    // One GET to the models path, bearing the stored credential.
    assert_eq!(fake.hits(), 1);
    assert_eq!(
        fake.requests.lock().unwrap().as_slice(),
        [("GET".to_string(), "/api/v1/models".to_string())]
    );
    assert_eq!(
        fake.authorizations.lock().unwrap().as_slice(),
        [format!("Bearer {FAKE_KEY}")]
    );
}

#[test]
fn models_list_failure_modes_are_actionable() {
    let _lock = credential_prompt_lock();
    credential_env_once();
    let (_dir, core, ws) = core();
    let fake = start_fake_openrouter();
    let reference = store_credential(&core, &ws, "openrouter");
    let list = |core: &Core| {
        models_list(
            core,
            None,
            &ws,
            "openrouter",
            Some(&fake.base_url),
            Some(&reference),
        )
    };

    // 401: the credential was refused.
    fake.set_script(401, vec![], r#"{"error":{"message":"bad key"}}"#);
    let err = list(&core).unwrap_err();
    assert_eq!(err.code, ErrorCode::Unauthorized);
    assert!(err.message.contains("refused the stored credential"), "{}", err.message);
    assert!(!err.message.contains(FAKE_KEY), "no secret in the error");

    // 429 with Retry-After: the wait is named.
    fake.set_script(
        429,
        vec![("Retry-After".to_string(), "7".to_string())],
        r#"{"error":{"message":"slow down"}}"#,
    );
    let err = list(&core).unwrap_err();
    assert!(err.message.contains("7 seconds"), "{}", err.message);

    // Empty list: success with zero models, not an error.
    fake.set_script(200, vec![], r#"{"data":[]}"#);
    let out = list(&core).unwrap();
    assert_eq!(out["models"].as_array().unwrap().len(), 0);

    // Malformed JSON and a missing data array are unreadable-list
    // errors, not crashes.
    for body in ["not json", r#"{"models":[]}"#] {
        fake.set_script(200, vec![], body);
        let err = list(&core).unwrap_err();
        assert!(
            err.message.contains("could not read"),
            "body {body:?}: {}",
            err.message
        );
    }
}

#[test]
fn models_list_unreachable_endpoint_is_reported() {
    let _lock = credential_prompt_lock();
    credential_env_once();
    let (_dir, core, ws) = core();
    // Bind a port, then drop the listener: nothing answers there.
    let port = TcpListener::bind("127.0.0.1:0")
        .unwrap()
        .local_addr()
        .unwrap()
        .port();
    let reference = store_credential(&core, &ws, "openrouter");
    let err = models_list(
        &core,
        None,
        &ws,
        "openrouter",
        Some(&format!("http://127.0.0.1:{port}/api/v1")),
        Some(&reference),
    )
    .unwrap_err();
    assert!(err.message.contains("could not be reached"), "{}", err.message);
}

#[test]
fn models_list_requires_owner_authorization_and_a_credential() {
    let _lock = credential_prompt_lock();
    credential_env_once();
    let (_dir, core, ws) = core();
    let fake = start_fake_openrouter();
    fake.set_script(200, vec![], MODELS_BODY);
    let reference = store_credential(&core, &ws, "openrouter");

    // A browser session cannot trigger a credentialed list call,
    // and the refusal produces zero provider traffic.
    let err = models_list(
        &core,
        Some("browser-1"),
        &ws,
        "openrouter",
        Some(&fake.base_url),
        Some(&reference),
    )
    .unwrap_err();
    assert_eq!(err.code, ErrorCode::Forbidden);
    assert_eq!(fake.hits(), 0);

    // OpenRouter requires a key: no reference, no call.
    let err = models_list(&core, None, &ws, "openrouter", Some(&fake.base_url), None)
        .unwrap_err();
    assert_eq!(err.code, ErrorCode::Unauthorized);
    assert_eq!(fake.hits(), 0);

    // Unknown providers and non-OpenAI-compatible catalog kinds
    // are refused before any endpoint is built.
    let err = models_list(&core, None, &ws, "no-such-provider", None, None).unwrap_err();
    assert_eq!(err.code, ErrorCode::InvalidRequest);
    let err = models_list(&core, None, &ws, "ollama", Some(&fake.base_url), None).unwrap_err();
    assert_eq!(err.code, ErrorCode::InvalidRequest);
    assert_eq!(fake.hits(), 0);

    // Endpoint policy: plain http to a non-loopback host is
    // refused without a request.
    let err = models_list(
        &core,
        None,
        &ws,
        "openrouter",
        Some("http://example.invalid/api/v1"),
        Some(&reference),
    )
    .unwrap_err();
    assert_eq!(err.code, ErrorCode::InvalidRequest);
    assert_eq!(fake.hits(), 0);
}

// ---------------------------------------------------------------------------
// Cloud Chat target

#[test]
fn cloud_target_set_clear_and_validation() {
    let _lock = credential_prompt_lock();
    credential_env_once();
    let (_dir, core, ws) = core();
    let fake = start_fake_openrouter();
    let reference = store_credential(&core, &ws, "openrouter");

    // Nothing configured: setting is refused, and nothing is saved.
    let err = cloud_target_set(
        &core,
        None,
        &ws,
        json!({ "provider": "openrouter", "model": "model-a" }),
    )
    .unwrap_err();
    assert_eq!(err.code, ErrorCode::InvalidRequest);
    assert_eq!(provider_status(&core, &ws)["cloudChatTarget"], Value::Null);

    configure_add(
        &core,
        &ws,
        provider_entry("openrouter", &fake.base_url, Some(&reference), "model-a", "free"),
    )
    .unwrap();

    // A browser session cannot choose the Chat target.
    let err = cloud_target_set(
        &core,
        Some("browser-1"),
        &ws,
        json!({ "provider": "openrouter", "model": "model-a" }),
    )
    .unwrap_err();
    assert_eq!(err.code, ErrorCode::Forbidden);

    // Setting works and is reported by status.
    let set = cloud_target_set(
        &core,
        None,
        &ws,
        json!({ "provider": "openrouter", "model": "model-a" }),
    )
    .unwrap();
    assert_eq!(set["target"]["model"], "model-a");
    assert_eq!(
        provider_status(&core, &ws)["cloudChatTarget"],
        json!({ "provider": "openrouter", "model": "model-a" })
    );

    // An unconfigured model is refused and the previous target
    // survives intact.
    let err = cloud_target_set(
        &core,
        None,
        &ws,
        json!({ "provider": "openrouter", "model": "model-z" }),
    )
    .unwrap_err();
    assert_eq!(err.code, ErrorCode::InvalidRequest);
    assert_eq!(
        provider_status(&core, &ws)["cloudChatTarget"]["model"],
        "model-a"
    );

    // Clearing is always allowed.
    cloud_target_set(&core, None, &ws, Value::Null).unwrap();
    assert_eq!(provider_status(&core, &ws)["cloudChatTarget"], Value::Null);
}

#[test]
fn cloud_target_config_and_credential_survive_restart() {
    let _lock = credential_prompt_lock();
    credential_env_once();
    let (dir, core, ws) = core();
    let fake = start_fake_openrouter();
    fake.set_script(200, vec![], MODELS_BODY);
    let reference = store_credential(&core, &ws, "openrouter");
    configure_add(
        &core,
        &ws,
        provider_entry("openrouter", &fake.base_url, Some(&reference), "model-a", "free"),
    )
    .unwrap();
    cloud_target_set(
        &core,
        None,
        &ws,
        json!({ "provider": "openrouter", "model": "model-a" }),
    )
    .unwrap();

    // The sidecar holds the target and no secret.
    let sidecar = dir
        .path()
        .join("provider-config")
        .join(format!("{ws}.cloud-target.json"));
    assert!(sidecar.exists(), "cloud-target sidecar missing");
    let text = std::fs::read_to_string(&sidecar).unwrap();
    assert!(text.contains("model-a"));
    assert!(!text.contains(FAKE_KEY), "sidecar must never hold a secret");
    assert!(!text.contains(&reference), "sidecar holds no credential reference");

    // Restart: a fresh Core over the same storage root.
    drop(core);
    let core2 = Core::with_storage_root(dir.path().to_path_buf());
    let status = provider_status(&core2, &ws);
    assert_eq!(
        status["cloudChatTarget"],
        json!({ "provider": "openrouter", "model": "model-a" })
    );
    let entry = status_entry(&status, "openrouter");
    assert_eq!(entry["credentialStored"], true);
    assert_eq!(entry["connectionVerified"], false, "verification is session-scoped");
    assert_eq!(entry["baseUrl"], fake.base_url);

    // The stored credential still resolves after restart: a fresh
    // models list succeeds through the new Core.
    let out = models_list(
        &core2,
        None,
        &ws,
        "openrouter",
        Some(&fake.base_url),
        Some(&reference),
    )
    .unwrap();
    assert_eq!(out["models"].as_array().unwrap().len(), 7);
}

#[test]
fn failed_configure_add_preserves_the_previous_configuration() {
    let _lock = credential_prompt_lock();
    credential_env_once();
    let (_dir, core, ws) = core();
    let fake = start_fake_openrouter();
    let reference = store_credential(&core, &ws, "openrouter");
    configure_add(
        &core,
        &ws,
        provider_entry("openrouter", &fake.base_url, Some(&reference), "model-a", "free"),
    )
    .unwrap();
    cloud_target_set(
        &core,
        None,
        &ws,
        json!({ "provider": "openrouter", "model": "model-a" }),
    )
    .unwrap();

    // A replacement entry with a non-loopback plain-http endpoint
    // is refused by endpoint policy.
    let err = configure_add(
        &core,
        &ws,
        provider_entry(
            "openrouter",
            "http://example.invalid/api/v1",
            Some(&reference),
            "model-a",
            "free",
        ),
    )
    .unwrap_err();
    assert_eq!(err.code, ErrorCode::InvalidRequest);

    // The previous configuration and target are exactly as before.
    let status = provider_status(&core, &ws);
    assert_eq!(status["providers"].as_array().unwrap().len(), 1);
    assert_eq!(status_entry(&status, "openrouter")["baseUrl"], fake.base_url);
    assert_eq!(
        status["cloudChatTarget"],
        json!({ "provider": "openrouter", "model": "model-a" })
    );
}

// ---------------------------------------------------------------------------
// Approval-bound stream-start

fn two_provider_config(
    approved: &FakeOpenRouter,
    replacement: &FakeOpenRouter,
    reference: &str,
) -> Value {
    json!({
        "providers": [
            provider_entry("openrouter", &approved.base_url, Some(reference), "model-a", "free"),
            provider_entry("openai", &replacement.base_url, Some(reference), "model-b", "free"),
        ]
    })
}

fn approved_target(endpoint: &str) -> Value {
    json!({
        "provider": "openrouter", "model": "model-a",
        "endpoint": endpoint, "locality": "cloud", "cost": "free"
    })
}

#[test]
fn stream_start_bound_target_serves_the_exact_model_and_nothing_else() {
    let _lock = credential_prompt_lock();
    credential_env_once();
    let (_dir, core, ws) = core();
    let approved = start_fake_openrouter();
    let replacement = start_fake_openrouter();
    let reference = store_credential(&core, &ws, "openrouter");
    configure(
        &core,
        &ws,
        two_provider_config(&approved, &replacement, &reference),
    )
    .unwrap();

    let started = stream_start(
        &core,
        &ws,
        json!({
            "mode": "chooseModel",
            "chosen": ["openrouter", "model-a"],
            "expectedTarget": approved_target(&approved.base_url),
            "zeroCostLock": true,
        }),
    )
    .unwrap();
    let run_id = started["runId"].as_str().unwrap().to_string();
    let capability = started["capability"].as_str().unwrap().to_string();
    let events = poll_until_done(&core, &ws, &run_id, &capability);
    let text: String = events
        .iter()
        .filter(|e| e["kind"] == "token")
        .filter_map(|e| e["text"].as_str())
        .collect();
    assert_eq!(text, "hello world");
    assert!(
        events.iter().any(|e| e["kind"] == "completed"),
        "stream completes: {events:?}"
    );
    assert_eq!(approved.models_seen(), vec!["model-a".to_string()]);
    assert_eq!(
        replacement.hits(),
        0,
        "the replacement target received zero requests"
    );
    // The completed bound stream verifies exactly the connection
    // that served it.
    let status = provider_status(&core, &ws);
    assert_eq!(
        status_entry(&status, "openrouter")["connectionVerified"],
        true
    );
    assert_eq!(
        status_entry(&status, "openai")["connectionVerified"],
        false
    );
}

#[test]
fn stream_start_binding_refusals_happen_before_traffic() {
    let _lock = credential_prompt_lock();
    credential_env_once();
    let (_dir, core, ws) = core();
    let approved = start_fake_openrouter();
    let replacement = start_fake_openrouter();
    let reference = store_credential(&core, &ws, "openrouter");
    configure(
        &core,
        &ws,
        two_provider_config(&approved, &replacement, &reference),
    )
    .unwrap();
    let target = approved_target(&approved.base_url);

    // Automatic routing can never serve an approval-bound target.
    let err = stream_start(&core, &ws, json!({ "expectedTarget": target })).unwrap_err();
    assert_eq!(err.code, ErrorCode::InvalidRequest);

    // A chosen pair that differs from the approved target.
    let err = stream_start(
        &core,
        &ws,
        json!({
            "mode": "chooseModel",
            "chosen": ["openai", "model-b"],
            "expectedTarget": target,
        }),
    )
    .unwrap_err();
    assert_eq!(err.code, ErrorCode::InvalidRequest);

    // A stale endpoint: the approval named the replacement's URL.
    let mut stale = target.clone();
    stale["endpoint"] = json!(replacement.base_url);
    let err = stream_start(
        &core,
        &ws,
        json!({
            "mode": "chooseModel",
            "chosen": ["openrouter", "model-a"],
            "expectedTarget": stale,
        }),
    )
    .unwrap_err();
    assert_eq!(err.code, ErrorCode::InvalidRequest);

    // Cost and locality must match the live configuration too.
    for (key, value) in [("cost", "paid"), ("locality", "local")] {
        let mut changed = target.clone();
        changed[key] = json!(value);
        let err = stream_start(
            &core,
            &ws,
            json!({
                "mode": "chooseModel",
                "chosen": ["openrouter", "model-a"],
                "expectedTarget": changed,
            }),
        )
        .unwrap_err();
        assert_eq!(err.code, ErrorCode::InvalidRequest, "{key}={value}");
    }

    // The configuration changed after approval: the approved
    // model is gone, so the old binding refuses.
    configure(
        &core,
        &ws,
        json!({ "providers": [provider_entry("openrouter", &approved.base_url, Some(&reference), "model-new", "free")] }),
    )
    .unwrap();
    let err = stream_start(
        &core,
        &ws,
        json!({
            "mode": "chooseModel",
            "chosen": ["openrouter", "model-a"],
            "expectedTarget": target,
        }),
    )
    .unwrap_err();
    assert_eq!(err.code, ErrorCode::InvalidRequest);

    assert_eq!(approved.hits(), 0, "no refusal may reach the provider");
    assert_eq!(replacement.hits(), 0);
    assert!(approved.models_seen().is_empty());
}

#[test]
fn cancelled_bound_stream_records_no_verification() {
    let _lock = credential_prompt_lock();
    credential_env_once();
    let (_dir, core, ws) = core();
    let fake = start_fake_openrouter();
    let reference = store_credential(&core, &ws, "openrouter");
    configure(
        &core,
        &ws,
        json!({ "providers": [provider_entry("openrouter", &fake.base_url, Some(&reference), "model-a", "free")] }),
    )
    .unwrap();

    let mut body = json!({
        "workspaceId": ws,
        "request": chat_request("model-a", "hold this stream"),
        "mode": "chooseModel",
        "chosen": ["openrouter", "model-a"],
        "expectedTarget": approved_target(&fake.base_url),
        "zeroCostLock": true,
    });
    body = stamped("s1", body);
    let started = core.ai_command("providers-stream-start", body).unwrap();
    let run_id = started["runId"].as_str().unwrap().to_string();
    let capability = started["capability"].as_str().unwrap().to_string();

    // Wait until the first token proves the stream is live, then
    // cancel: the cancellation must win over the held stream.
    let deadline = Instant::now() + Duration::from_secs(10);
    loop {
        let page = poll(&core, &ws, &run_id, &capability).unwrap();
        if page["events"]
            .as_array()
            .unwrap()
            .iter()
            .any(|e| e["kind"] == "token")
        {
            break;
        }
        assert!(Instant::now() < deadline, "no token arrived before cancel");
        std::thread::sleep(Duration::from_millis(25));
    }
    core.ai_command(
        "providers-stream-cancel",
        stamped(
            "s1",
            json!({ "workspaceId": ws, "runId": run_id, "capability": capability }),
        ),
    )
    .unwrap();
    let events = poll_until_done(&core, &ws, &run_id, &capability);
    assert!(
        events.iter().any(|e| e["kind"] == "error" && e["code"] == "Cancelled"),
        "cancel surfaces as a Cancelled error: {events:?}"
    );
    assert!(
        !events.iter().any(|e| e["kind"] == "completed"),
        "a cancelled stream never completes: {events:?}"
    );
    fake.release.store(true, Ordering::SeqCst);
    assert_eq!(
        status_entry(&provider_status(&core, &ws), "openrouter")["connectionVerified"],
        false,
        "a cancelled stream must not verify the connection"
    );
}
