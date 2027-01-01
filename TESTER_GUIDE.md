# ANANSI Ultimate — Windows Pilot Candidate Tester Guide

**Build Candidate**: Commit `3bf51af856e65adf2000f631dcea8390dedc3b5b`  
**Delivery**: `anansi-windows-pilot-candidate-2026-11-06`  
**Platform**: Windows 10 / 11 (64-bit)  
**Binary**: `E:\Anansi\previews\windows-pilot-candidate\ANANSI-Pilot-3bf51af85.exe`  
**Binary SHA-256**: `7250ac9364cdbb6debea9812dfb88189bedc50566fc3a5a6b51213b4a9db6d88`  
**Scope**: TXT and Markdown Ingestion Pilot (PDF ingestion deferred to M13 Slice 2)

---

## 1. Quick Start

### Desktop Shortcut
Double-click the **`ANANSI Pilot Candidate`** shortcut on your Desktop.

### Manual / Command Line Launch
Run the launcher script:
```cmd
"E:\Anansi\previews\windows-pilot-candidate\Start ANANSI Pilot Candidate.cmd"
```
The application runs strictly local-first with isolated data stored under `E:\Anansi\previews\windows-pilot-candidate\data`.

---

## 2. In-Scope Pilot Workflows

### Workflow A: Text & Markdown Document Ingestion
1. Open the application.
2. Select or create a Workspace.
3. In the sidebar, navigate to **KNOWLEDGE** -> **Documents**.
4. Click **Import Document** and select a `.txt` or `.md` file (maximum size: 64 KiB).
5. Verify the upload progress and completion status.
6. Click on the document title to view content:
   - Text files render with monospace formatting and full provenance (SHA-256, byte length, imported timestamp).
   - Markdown files render rich formatting inertly (script tags and external resource execution are strictly blocked).

### Workflow B: Search & Knowledge Retrieval
1. In the sidebar, navigate to **KNOWLEDGE** -> **Search**.
2. Query terms contained in your imported text or markdown file.
3. Verify that the document appears in search results with excerpt highlighting.

### Workflow C: Ask ANANSI Citations
1. In the sidebar, navigate to **HOME** -> **Ask ANANSI**.
2. Submit a question regarding the contents of the imported document.
3. Verify that Ask cites the imported document as an evidence source.
4. Test an out-of-scope question to verify that missing evidence is honestly reported rather than hallucinated.

### Workflow D: Restart Persistence
1. Close the application window.
2. Re-open via the **`ANANSI Pilot Candidate`** shortcut.
3. Verify that your workspace, imported documents, and search index survive restart without loss.

### Workflow E: Backup & Restore
1. In the sidebar, navigate to **SYSTEM** -> **Backups**.
2. Trigger a backup for the active workspace.
3. Verify the generated USTAR backup archive.

---

## 3. Deliberately Out-of-Scope / Expected Refusals
- **PDF Files**: Selecting a `.pdf` file will display an unsupported format error. PDF parsing is currently under implementation by Muse in M13 Slice 2.
- **Oversized Files (>64 KiB)**: Files exceeding 64 KiB are refused at validation.
- **Invalid UTF-8**: Non-UTF8 binary files are refused.
- **Shell / External Process Execution**: Arbitrary process spawning is strictly rejected by capability boundaries.

---

## 4. Explicit Open Verification Checks
- **Disposable VM Installer Verification**: NSIS silent and interactive installer testing requires an isolated disposable Windows Sandbox / VM to avoid mutating host registry.
- **Production Code Signing**: Binary is unsigned in local pilot candidate stage.
- **Live Provider Secrets**: Live cloud LLM inference tests remain manual and require user-supplied credentials.
