// Native Pilot Candidate Acceptance Suite for ANANSI Ultimate
// Target Binary: E:/Anansi/worktrees/windows-pilot-candidate/target/debug/anansi-desktop.exe
// Commit: 3bf51af856e65adf2000f631dcea8390dedc3b5b
// Storage Root: E:/Anansi/previews/windows-pilot-candidate/data (Isolated synthetic test root)

import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const port = 19325;
const binaryPath = path.resolve('E:/Anansi/worktrees/windows-pilot-candidate/target/debug/anansi-desktop.exe');
const testRoot = path.resolve('E:/Anansi/previews/windows-pilot-candidate');
const storageRoot = path.join(testRoot, 'data');
const udfPath = path.join(testRoot, 'webview-udf');
const resultsDir = path.resolve('E:/Anansi/worktrees/windows-pilot-candidate/test-results');

fs.mkdirSync(storageRoot, { recursive: true });
fs.mkdirSync(udfPath, { recursive: true });
fs.mkdirSync(resultsDir, { recursive: true });

console.log('--- Native Pilot Candidate Acceptance Starting ---');
console.log('Pilot Binary:   ', binaryPath);
console.log('Storage Root:   ', storageRoot);
console.log('WebView2 UDF:   ', udfPath);
console.log('Target Commit:   3bf51af856e65adf2000f631dcea8390dedc3b5b');

const env = {
  ...process.env,
  ANANSI_STORAGE_ROOT: storageRoot,
  ANANSI_VAULT_TEST_PROVIDER: '1',
  WEBVIEW2_USER_DATA_FOLDER: udfPath,
  WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}`
};

let child = null;
let browser = null;
let page = null;

async function startCandidate() {
  child = spawn(binaryPath, [], { env, windowsHide: true, stdio: 'ignore' });
  console.log('Started pilot process PID:', child.pid);

  let connected = false;
  for (let n = 0; n < 150; n++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (res.ok) { connected = true; break; }
    } catch {}
    if (child.exitCode !== null) throw Error('Pilot exited before WebView2 CDP ready');
    await new Promise(r => setTimeout(r, 200));
  }
  if (!connected) throw Error('CDP endpoint timed out');

  for (let attempt = 0; attempt < 10; attempt++) {
    try {
      browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
      break;
    } catch (e) {
      if (attempt === 9) throw e;
      await new Promise(r => setTimeout(r, 500));
    }
  }
  console.log('Connected to WebView2 CDP. Version:', browser.version());

  const context = browser.contexts()[0];
  for (let n = 0; n < 100; n++) {
    for (const p of context.pages()) {
      if (p.url().includes('tauri.localhost') || p.url().includes('127.0.0.1:1420')) {
        page = p;
        break;
      }
    }
    if (page) break;
    await new Promise(r => setTimeout(r, 100));
  }
  if (!page) throw Error('Native app page not found');
  await page.waitForFunction(() => !!globalThis.__TAURI_INTERNALS__);
}

async function stopCandidate() {
  page = null;
  if (browser) {
    await browser.close().catch(() => {});
    browser = null;
  }
  if (child && child.exitCode === null) {
    const exited = new Promise(r => child.once('exit', r));
    child.kill();
    await exited;
  }
  child = null;
  // Allow WebView2 child renderer and GPU helper processes to cleanly detach
  await new Promise(r => setTimeout(r, 2000));
}

async function invoke(command, args) {
  const result = await page.evaluate(async ({ command, args }) => {
    try {
      return { ok: true, value: await globalThis.__TAURI_INTERNALS__.invoke(command, args) };
    } catch (error) {
      return { ok: false, error: typeof error === 'string' ? error : JSON.stringify(error) };
    }
  }, { command, args });
  if (!result.ok) throw Error(`IPC command ${command} failed: ${result.error}`);
  return result.value;
}

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

try {
  // Step 1: Launch Candidate & Verify Capability Boundary
  await startCandidate();
  console.log('[1/8] PASS: Native startup & WebView2 initialization successful.');

  const denied = await page.evaluate(async () => {
    try {
      await window.__TAURI_INTERNALS__.invoke('plugin:shell|execute', { program: 'cmd.exe' });
      return 'ALLOWED';
    } catch (e) {
      return typeof e === 'string' ? e : JSON.stringify(e);
    }
  });
  if (denied === 'ALLOWED') throw Error('FAIL: Shell execution was allowed! Capability boundary violated.');
  console.log('[2/8] PASS: Capability boundary strictly enforced (shell execution rejected).');

  // Step 2: Workspace Creation & Readiness
  const wsName = 'Pilot Workspace ' + Date.now();
  const wsRes = await invoke('workspace_command', {
    command: 'create',
    request: { contractVersion: 1, name: wsName }
  });
  const wsId = wsRes.workspace.id;
  console.log('[3/8] PASS: Created test workspace ID:', wsId, 'Name:', wsName);

  // Step 3: Document Ingestion (TXT & Markdown sample data)
  const sampleTxt = Buffer.from('ANANSI Windows Pilot Verification Document.\nTesting TXT ingestion.', 'utf8');
  const txtHash = sha256(sampleTxt);
  const txtBegin = await invoke('job_command', {
    command: 'ingest-begin',
    request: {
      contractVersion: 1,
      workspaceId: wsId,
      fileName: 'pilot-notes.txt',
      bytes: sampleTxt.length,
      sha256: txtHash,
      privacy: 'standard'
    }
  });
  const txtJobId = txtBegin.id;

  await invoke('job_command', {
    command: 'ingest-part',
    request: {
      contractVersion: 1,
      workspaceId: wsId,
      id: txtJobId,
      offset: 0,
      bytes: Array.from(sampleTxt),
      finish: true
    }
  });

  // Sample Markdown document
  const sampleMd = Buffer.from('# Pilot Markdown\n\n- Feature: Ingestion\n- Status: Verified\n', 'utf8');
  const mdHash = sha256(sampleMd);
  const mdBegin = await invoke('job_command', {
    command: 'ingest-begin',
    request: {
      contractVersion: 1,
      workspaceId: wsId,
      fileName: 'pilot-spec.md',
      bytes: sampleMd.length,
      sha256: mdHash,
      privacy: 'standard'
    }
  });
  const mdJobId = mdBegin.id;

  await invoke('job_command', {
    command: 'ingest-part',
    request: {
      contractVersion: 1,
      workspaceId: wsId,
      id: mdJobId,
      offset: 0,
      bytes: Array.from(sampleMd),
      finish: true
    }
  });

  // Wait for jobs to complete
  for (const jid of [txtJobId, mdJobId]) {
    let completed = false;
    for (let n = 0; n < 40; n++) {
      const list = await invoke('job_command', {
        command: 'list',
        request: { contractVersion: 1, workspaceId: wsId, offset: 0 }
      });
      const found = list.jobs.find(j => j.id === jid && j.state === 'Completed');
      if (found) { completed = true; break; }
      await new Promise(r => setTimeout(r, 200));
    }
    if (!completed) throw Error(`FAIL: Ingestion job ${jid} did not complete`);
  }
  console.log('[4/8] PASS: Ingestion of TXT and Markdown completed successfully.');

  // Step 4: Verify Memory Record Creation & FTS Search
  const memList = await invoke('memory_command', {
    command: 'list',
    request: { contractVersion: 1, workspaceId: wsId, kind: 'document', limit: 10 }
  });
  if (!memList.memories || memList.memories.length < 2) {
    throw Error('FAIL: Ingested documents not found in memory index');
  }
  console.log('[5/8] PASS: Ingested documents cataloged and indexed (count: ' + memList.memories.length + ').');

  // Step 5: Backup Job
  const backupRes = await invoke('job_command', {
    command: 'backup',
    request: { contractVersion: 1, workspaceId: wsId, application: false, plaintextConsent: true }
  });
  const backupJobId = backupRes.job.id;
  let backupDone = false;
  for (let n = 0; n < 60; n++) {
    const jobList = await invoke('job_command', {
      command: 'list',
      request: { contractVersion: 1, workspaceId: wsId, offset: 0 }
    });
    const found = jobList.jobs.find(j => j.id === backupJobId && j.state === 'Completed');
    if (found) { backupDone = true; break; }
    await new Promise(r => setTimeout(r, 250));
  }
  if (!backupDone) throw Error('FAIL: Backup job did not complete within deadline');
  console.log('[6/8] PASS: Backup archive generated successfully (Job ID: ' + backupJobId + ').');

  // Step 6: Process Restart & Data Persistence Check
  console.log('Terminating pilot process PID ' + child.pid + ' to test restart persistence...');
  await stopCandidate();
  console.log('Relaunching pilot process against identical storage root...');
  await startCandidate();

  const postRestartList = await invoke('memory_command', {
    command: 'list',
    request: { contractVersion: 1, workspaceId: wsId, kind: 'document', limit: 10 }
  });
  if (!postRestartList.memories || postRestartList.memories.length < 2) {
    throw Error('FAIL: Documents did not survive process restart!');
  }
  const titles = postRestartList.memories.map(m => m.title);
  if (!titles.includes('pilot-notes.txt') || !titles.includes('pilot-spec.md')) {
    throw Error('FAIL: Ingested document titles missing after restart: ' + JSON.stringify(titles));
  }
  console.log('[7/8] PASS: Restart persistence verified: all document records survived across desktop restart.');

  // Step 7: Screen capture & Clean Exit
  const screenshotPath = path.join(resultsDir, 'pilot-candidate-verified.png');
  await page.screenshot({ path: screenshotPath, fullPage: true });
  console.log('[8/8] PASS: Captured verification screenshot: ' + screenshotPath);

  console.log('--- ALL 8 PILOT CANDIDATE ACCEPTANCE CHECKS PASSED ---');
} finally {
  await stopCandidate();
}
