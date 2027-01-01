use std::collections::BTreeMap;

#[test]
fn restored_opportunity_source_revision_must_follow_restored_memory() {
    let body = serde_json::json!({
        "format": "anansi-opportunity-set",
        "formatVersion": 1,
        "sources": [{
            "kind": "memory", "sourceId": "old-memory",
            "memoryId": "old-memory", "revisionId": "old-revision"
        }],
        "concepts": [{"sourceReferences": ["old-memory"]}]
    });
    let ids = BTreeMap::from([
        ("old-memory".to_string(), "new-memory".to_string()),
        ("old-revision".to_string(), "new-revision".to_string()),
    ]);
    let remapped = anansi_core::opportunities::remap_opportunity_references(
        &body.to_string(), &ids,
    ).unwrap().unwrap();
    let restored: serde_json::Value = serde_json::from_str(&remapped).unwrap();
    assert_eq!(restored["sources"][0]["memoryId"], "new-memory");
    assert_eq!(restored["sources"][0]["revisionId"], "new-revision",
        "source revision must resolve in the restored memory, not the original workspace");
}
