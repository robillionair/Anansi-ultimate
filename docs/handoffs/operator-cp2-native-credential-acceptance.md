# Native provider credential qualification — acceptance, 2026-11-17

Source: eca896da23089e617581f792e6ffa3e3ce4068fa. Isolated uninstalled native candidate, fresh E: storage and WebView2 UDF, no owner install changes, no real keys, no provider traffic.

Observe actual Windows CredUI from the guided setup. Human operates the credential dialog (computer-use skill prohibits automating authentication dialogs). First Cancel: native error surfaces, no key stored, same reference reused on retry. Second prompt: human enters only the named synthetic test value; status confirms OS-store presence without exposing the value. Abandon setup and confirm guarded removal, no provider configuration, no reference duplication, no synthetic key in app storage, and absence survives native restart. No test credential env hooks. Keep full setup/list/generation with a live provider held; this is prompt/store/cancel qualification only.

Build and hash current-source native candidate, own its process/lease/port, preserve installed binary/registry, record exact observed results and any manual hold. Build entrypoint errors are reported separately from runtime failures.
