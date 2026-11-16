# Operator C1 Windows fixture integration acceptance

Before test-only edits: unchanged reviewer probes pass 3/3, focused suite 5/7. Tamper fixture hardlinks mini-assets.json and rewrites the same inode, contaminating the source manifest. Empty-state fixture sees the host's installed Ollama model.

Acceptance: never hardlink mutable manifest; verify source manifest stays byte-identical after tampering; control default discovery for the two no-model scenarios while passing explicit custom endpoints to the real backend; retain every existing behavior assertion and timeout, unchanged reviewer files, and production source. Restore only the ignored local asset manifest to the pinned model metadata after verifying actual model SHA. Final focused suite must pass with genuine local Mini inference.
