//! Independent review probes: validation only; never execute a sidecar.
use super::*;

#[test]
fn review_mini_rejects_replacement_bytes_even_with_rewritten_manifest_hashes() {
    let dir = std::env::temp_dir().join(format!("anansi-mini-review-{}", crate::content::random_id().unwrap()));
    std::fs::create_dir_all(&dir).unwrap();
    let model = "qwen2.5-0.5b-instruct-q4_k_m.gguf";
    let server = if cfg!(windows) { "llama-server.exe" } else { "llama-server" };
    std::fs::write(dir.join(model), b"unapproved replacement model").unwrap();
    std::fs::write(dir.join(server), b"unapproved replacement executable -- not executed").unwrap();
    let manifest = serde_json::json!({
        "version":1,
        "model":{
            "id":"Qwen/Qwen2.5-0.5B-Instruct-GGUF",
            "revision":"9217f5db79a29953eb74d5343926648285ec7e67",
            "file":model,"sha256":sha256_file(&dir.join(model)).unwrap(),
            "bytes":std::fs::metadata(dir.join(model)).unwrap().len(),"license":"Apache-2.0"
        },
        "runtime":{
            "name":"llama.cpp","build":"b12366","commit":"31953bcf7","license":"MIT",
            "serverBinary":server,
            "files":[{"file":server,"sha256":sha256_file(&dir.join(server)).unwrap(),"bytes":std::fs::metadata(dir.join(server)).unwrap().len()}]
        }
    });
    std::fs::write(dir.join("mini-assets.json"),serde_json::to_vec(&manifest).unwrap()).unwrap();
    let result=verify_mini_manifest(&dir);
    std::fs::remove_dir_all(&dir).unwrap();
    assert!(result.is_err(),"replacement model/runtime bytes were accepted after updating the adjacent manifest's own hashes; approved release identity was not enforced");
}

#[test]
fn review_mini_missing_assets_are_reported_unavailable_before_send() {
    let dir=mini_assets_dir();
    assert!(!dir.join("mini-assets.json").exists(),"run this probe with ANANSI_MINI_ASSETS pointing at an absent isolated directory");
    let core=Core::default();
    let status=core.mini_status(MiniStatusRequest{contract_version:1}).unwrap();
    assert_eq!(status.state,"unavailable","no asset manifest exists, but Chat treats this cold state as ready");
    assert!(core.mini_engine.lock().unwrap().child.is_none());
}
