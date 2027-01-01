// Desktop Native File Picker & PDF Qualification Suite
// Target Binary: E:/Anansi/worktrees/review-m13-pdf-integration/target/debug/anansi-desktop.exe
// Target Commit: 79a332bb149393d7f2d3cc40cde60f846fb25a57

import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const port = 19326;
const binaryPath = path.resolve('E:/Anansi/worktrees/review-m13-pdf-integration/target/debug/anansi-desktop.exe');
const testRoot = path.resolve('E:/Anansi/previews/pdf-review');
const storageRoot = path.join(testRoot, 'data');
const udfPath = path.join(testRoot, 'webview-udf');
const resultsDir = path.resolve('E:/Anansi/worktrees/review-m13-pdf-integration/test-results');

fs.mkdirSync(storageRoot, { recursive: true });
fs.mkdirSync(udfPath, { recursive: true });
fs.mkdirSync(resultsDir, { recursive: true });

console.log('--- Desktop Native PDF Picker Qualification Starting ---');
console.log('Binary Path: ', binaryPath);
console.log('Storage Root:', storageRoot);
console.log('WebView2 UDF:', udfPath);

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

async function startApp() {
  child = spawn(binaryPath, [], { env, windowsHide: true, stdio: 'ignore' });
  console.log('Started desktop process PID:', child.pid);

  let connected = false;
  for (let n = 0; n < 150; n++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (res.ok) { connected = true; break; }
    } catch {}
    if (child.exitCode !== null) throw Error('Desktop exited before WebView2 CDP ready');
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

async function stopApp() {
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
  await new Promise(r => setTimeout(r, 1000));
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

try {
  await startApp();
  console.log('[1/4] Desktop launch & CDP connection verified.');

  // Create test workspace via IPC and complete onboarding
  const wsName = 'Desktop PDF Workspace ' + Date.now();
  const wsRes = await invoke('workspace_command', {
    command: 'create',
    request: { contractVersion: 1, name: wsName }
  });
  const wsId = wsRes.workspace.id;

  await invoke('workspace_command', {
    command: 'settings',
    request: {
      contractVersion: 1,
      id: wsId,
      reducedMotion: false,
      onboardingComplete: true
    }
  });
  console.log('Created and onboarded test workspace ID:', wsId);

  // Navigate UI into workspace
  const continueBtn = page.getByRole('button', { name: 'Continue to workspace' });
  if (await continueBtn.isVisible()) {
    await continueBtn.click();
  }
  await page.getByRole('button', { name: 'Refresh workspaces' }).click();
  await page.getByLabel('Existing workspace').selectOption(wsId);
  await page.getByRole('button', { name: 'Open workspace', exact: true }).click();

  // Wait for Documents nav button to be enabled
  const docsNav = page.getByRole('button', { name: 'Documents', exact: true });
  await docsNav.waitFor({ state: 'visible', timeout: 15000 });
  await docsNav.click();
  await page.waitForSelector('h2#documents-title');
  console.log('[2/4] Navigated to Documents view with workspace active.');

  // Check 1: Cancel Picker
  console.log('Testing File Picker: Cancel action...');
  await page.locator('#document-file').setInputFiles([]);
  const reviewSection = await page.$('section[aria-label="Review import"]');
  if (reviewSection !== null) throw Error('FAIL: Cancel action unexpectedly created a pending review import');
  console.log('PASS: Cancel handled cleanly without state corruption.');

  // Check 2: Valid PDF pick & import
  console.log('Testing File Picker: Valid PDF (normal-3page.pdf)...');
  const validFixture = path.resolve('tests/fixtures/pdf/normal-3page.pdf');
  await page.locator('#document-file').setInputFiles(validFixture);

  // Wait for review notice
  await page.waitForSelector('text=Ready to import normal-3page.pdf');
  await page.waitForSelector('text=PDF — text extracted on the server during import');

  // Trigger import
  await page.getByRole('button', { name: 'Import document', exact: true }).click();
  await page.waitForSelector('text=/Document imported/');
  await page.waitForSelector('button:has-text("normal-3page.pdf")');
  console.log('PASS: Valid PDF imported successfully.');

  // View PDF and verify page navigation
  await page.getByRole('button', { name: 'normal-3page.pdf' }).click();
  await page.waitForSelector('text=Page 1 of 3');
  const page1Text = await page.locator('.documents pre').innerText();
  if (!page1Text.includes('Harbor Ledger')) throw Error('FAIL: Page 1 text missing Harbor Ledger');

  await page.getByRole('button', { name: 'Next page' }).click();
  await page.waitForSelector('text=Page 2 of 3');
  const page2Text = await page.locator('.documents pre').innerText();
  if (!page2Text.includes('aurora storage annex')) throw Error('FAIL: Page 2 text missing aurora storage annex');

  await page.getByRole('button', { name: 'Next page' }).click();
  await page.waitForSelector('text=Page 3 of 3');
  const page3Text = await page.locator('.documents pre').innerText();
  if (!page3Text.includes('lighthouse keeper')) throw Error('FAIL: Page 3 text missing lighthouse keeper');

  // Check 3: Unicode Filename PDF pick & import
  console.log('Testing File Picker: Unicode filename PDF (文档-räksmörgås-2026.pdf)...');
  const unicodeFixture = path.resolve('tests/fixtures/pdf/文档-räksmörgås-2026.pdf');
  await page.locator('#document-file').setInputFiles(unicodeFixture);

  await page.waitForSelector('text=Ready to import 文档-räksmörgås-2026.pdf');
  await page.getByRole('button', { name: 'Import document', exact: true }).click();
  await page.waitForSelector('text=/Document imported/');
  await page.waitForSelector('button:has-text("文档-räksmörgås-2026.pdf")');
  console.log('PASS: Unicode filename PDF imported successfully with title preserved.');

  // Open the Unicode document
  await page.getByRole('button', { name: '文档-räksmörgås-2026.pdf' }).click();
  await page.waitForSelector('text=Page 1 of 3');
  console.log('[3/4] Verified PDF reader, page navigation, and Unicode filename handling in desktop runtime.');

  // Screenshot capture
  const shotPath = path.join(resultsDir, 'desktop-pdf-picker-verified.png');
  await page.screenshot({ path: shotPath, fullPage: true });
  console.log('[4/4] Verification screenshot captured:', shotPath);

  console.log('--- ALL DESKTOP PDF PICKER QUALIFICATION CHECKS PASSED ---');
} finally {
  await stopApp();
}
