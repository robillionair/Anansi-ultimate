# ANANSI Windows Verification Review: M13 PDF Text Ingestion

**Date**: November 6, 2026  
**Host**: Windows 11 Pro 64-bit  
**Reviewer**: Codex (Windows Readiness & Integration Owner)  
**Package**: `C:\Users\robin\Downloads\anansi-m13-pdf-integration-2026-11-06.zip`  
**Package SHA-256**: `c61195edadfc6746deb2ecb27086b57b4170824d83c0505891f76eaf4fbc84ae`  
**Bundle SHA-256**: `04797404ef2f5ba50a1810c18139f82e1573b96f5a568fdb8ec9258cddbc0b72`  
**Baseline**: `3bf51af856e65adf2000f631dcea8390dedc3b5b` (Merged Windows pilot candidate)  
**Review Tip**: `79a332bb149393d7f2d3cc40cde60f846fb25a57`  
**Worktree**: `E:\Anansi\worktrees\review-m13-pdf-integration`  
**Verdict**: **ACCEPT / QUALIFIED (PASS)**

---

## 1. Executive Summary

The M13 PDF Integration delivery from Muse (`79a332bb1`) was independently verified in a clean worktree on Windows.

- **Offline Bundle Verification**: **PASS**. Bundle SHA-256 matched the manifest and verified cleanly against baseline `3bf51af85`.
- **Contracts, Types & Documentation**: **PASS**. TypeScript typecheck (0 errors), contracts drift check (0 drift), docs validator (312 PASS).
- **Core Unit & Regression Tests**: **PASS**.
  - Rust workspace lib: **296 passed, 0 failed** (anansi-core 231, anansi-providers 60, anansi-api 4, anansi-desktop 1).
  - Focused PDF tests: **30 passed, 0 failed** (extractor limits, bombs, streams, CMaps, filters, and ingestion lifecycle).
  - UI unit tests: **321 passed, 0 failed**.
- **Browser E2E Suites (under shared test lease)**: **PASS**.
  - `documents-pdf.spec.ts`: **5/5 passed** (1.4m).
  - `documents-ingestion.spec.ts` (TXT/Markdown): **9/9 passed** (1.8m).
  - `ask_anansi.spec.ts`: **1/1 passed** (11.6s).
- **Multipart PDF >64 KiB with API Restart**: **PASS**. A 70,966-byte valid PDF was chunked, interrupted by killing the API child mid-upload, resumed after restart, and completed cleanly.
- **Native Desktop File Picker Qualification**: **PASS**. Exercised on `anansi-desktop.exe` with valid PDF, Unicode filename (`文档-räksmörgås-2026.pdf`), and Cancel action.

---

## 2. Test Execution & Evidence Record

| Test Suite / Probe | Command | Scope | Result | Execution Time |
|---|---|---|---|---|
| **TypeScript Typecheck** | `npm run typecheck` | Whole repository | **0 errors** | 8.2s |
| **Contracts Check** | `node scripts/contracts.mjs --check` | Schemas & client | **0 drift** | 5.8m |
| **Docs Validator** | `node scripts/validate-docs.mjs` | Markdown & requirements | **312 PASS** | 5.1s |
| **UI Unit Tests** | `npm run test:ui` | Frontend components | **321/321 passed** | 16.2s |
| **Rust Workspace Lib** | `cargo test --workspace --locked --lib` | Core, providers, API, desktop | **296 passed, 0 failed** | 1m 50s |
| **Focused Rust PDF** | `cargo test -p anansi-core --lib pdf` | Extractor & limits | **30/30 passed** | 9.3s |
| **PDF Browser Suite** | `playwright test tests/e2e/documents-pdf.spec.ts` | 5 PDF browser scenarios | **5/5 passed** | 1.4m |
| **TXT/MD Browser Suite** | `playwright test tests/e2e/documents-ingestion.spec.ts` | 9 TXT/MD scenarios | **9/9 passed** | 1.8m |
| **Ask Anansi Suite** | `playwright test tests/e2e/ask_anansi.spec.ts` | Citations & offline | **1/1 passed** | 11.6s |
| **Multipart Restart Probe** | `playwright test tests/e2e/documents-pdf-restart.spec.ts` | 70 KiB chunked + restart | **1/1 passed** | 11.3s |
| **Native File Picker** | `node scripts/desktop-pdf-picker-qualification.mjs` | Desktop runtime picker | **4/4 passed** | 22.4s |

---

## 3. Specific Qualification Behaviors

### 3.1. Multipart PDF Above 64 KiB After Controlled API Restart
- **Probe**: `tests/e2e/documents-pdf-restart.spec.ts`
- **Payload**: `multipart-large.pdf` (70,966 bytes, > 64 KiB text-layer PDF).
- **Execution**:
  1. `jobs: ingest-begin` with `bytes: 70966`, `fileName: "multipart-large.pdf"`, format `"pdf"` -> HTTP 200.
  2. First chunk uploaded (offset 0, 32,768 bytes, `finish: false`) -> HTTP 200.
  3. API killed via `session.restartApi()` and respawned against identical storage.
  4. Second chunk uploaded (offset 32,768, 32,768 bytes, `finish: false`) -> HTTP 200.
  5. Final chunk uploaded (offset 65,536, 5,430 bytes, `finish: true`) -> HTTP 200.
  6. Ingestion job polled to `Completed` with `progress: 100`.
  7. Published memory record verified: `document.mediaType = "application/pdf"`, `document.pages.length = 2`, extracted text preserved and searchable.

### 3.2. Page Navigation & Inert Plain-Text Rendering
- In `tests/e2e/documents-pdf.spec.ts` (Test 1):
  - Page 1 renders `Harbor Ledger` in `<pre>` with "Page 1 of 3".
  - "Next page" advances to Page 2 (`aurora storage annex`) and Page 3 (`lighthouse keeper`).
  - Next button is disabled on last page; "Previous page" navigates backward.
  - "View source" toggle is absent (plain text, never passed to Markdown renderer).
  - Provenance confirms `application/pdf`, 3 pages, and per-page character counts.

### 3.3. Page-Aware Search
- In `tests/e2e/documents-pdf.spec.ts` (Test 2):
  - Query `"aurora"` locates `normal-3page.pdf` labeled with **Page 2**.
  - Query `"lighthouse"` locates `normal-3page.pdf` labeled with **Page 3**.
  - Query `"bramblewick"` locates `normal-3page.pdf` labeled with **Page 1**.

### 3.4. Page-Aware Ask ANANSI Citations
- In `tests/e2e/documents-pdf.spec.ts` (Test 3):
  - Offline closed-port path executed with query: *"What is in the aurora storage annex?"*.
  - Citation correctly attributed to `normal-3page.pdf` with section metadata: **`Page 2 (line 1)`**.

### 3.5. Fresh Restore Preserving Provenance
- In `tests/e2e/documents-pdf.spec.ts` (Test 4):
  - Workspace with imported PDF exported to backup archive.
  - Backup restored into fresh landing workspace via `jobs: restore`.
  - Restored record verified: `mediaType = "application/pdf"`, `rawHash` matches original binary fixture SHA-256, `pages` array has 3 elements with page numbers `[1, 2, 3]`, full body text intact and searchable.

### 3.6. Refused PDFs Publish No Document
- In `tests/e2e/documents-pdf.spec.ts` (Test 5):
  - Encrypted (`encrypted-user.pdf`) -> Failed (`password-protected`).
  - Scanned/image-only (`scanned-image.pdf`) -> Failed (`no readable text`).
  - Decompression bomb (`decompression-bomb.pdf`) -> Failed (`decode budget`).
  - Malformed truncated (`malformed-truncated.pdf`) -> Failed (`could not be parsed`).
  - Result: Exactly 0 documents published in workspace.

---

## 4. Native Desktop File Picker Qualification

Evaluated separately on `anansi-desktop.exe` in the Windows WebView2 runtime:

| Test Case | Method | Observed Behavior | Status |
|---|---|---|---|
| **Cancel Picker** | Native dialog Cancel (0 files selected) | `pick(undefined)` returned cleanly. UI remained idle and stable; no alert, no error, and no empty review card created. | **PASS** |
| **Valid PDF** | Native dialog file pick (`normal-3page.pdf`) | "Ready to import normal-3page.pdf" appeared with format note "PDF — text extracted on the server during import". Import completed, title listed, 3 pages readable with Next/Previous navigation. | **PASS** |
| **Unicode Filename** | Native dialog file pick (`文档-räksmörgås-2026.pdf`) | File accepted, review card and button displayed exact Unicode string `文档-räksmörgås-2026.pdf`. Import completed and document opened cleanly. | **PASS** |

*Browser injection results (via Playwright `page.locator().setInputFiles()`) and native desktop runtime results are recorded distinctly and both verified.*

---

## 5. Pre-Existing Backup Spec Analysis (`backups.spec.ts`)

- **Finding**: `tests/e2e/backups.spec.ts` fails on line 75 with a 20-minute timeout inside `scripts/backup-workflow.mjs` line 45 (`button(page, 'Workspace')`).
- **Root Cause**: Commit `1523016e9` (HOME Dashboard Slice 1, 2026-11-03) replaced the top-level `"Workspace"` navigation button with `"Dashboard"`. The UI no longer contains a button with accessible name `"Workspace"`.
- **Independence from PDF Ingestion**:
  - `3bf51af8` (baseline before PDF) exhibits the identical failure.
  - PDF document backup and fresh restore is verified independently by `tests/e2e/documents-pdf.spec.ts` (Test 4), which passed in 26.5s.
  - The broad backup spec was excluded from the qualification battery to avoid an unnecessary 20-minute timeout on a pre-existing locator mismatch.

---

## 6. Verdict & Next Steps

Commit `79a332bb149393d7f2d3cc40cde60f846fb25a57` is **qualified and accepted on Windows**.

- Ingestion foundation now cleanly supports **TXT, Markdown, and text-layer PDF**.
- OCR remains explicitly deferred to a future milestone slice.
- Ready for integration and consolidation into global status tracking.
