import { test, expect } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * Normal-mode empty states and access paths (Checkpoint 1,
 * AC-U1..U3, U5, U10, U14): no local model, Decide later,
 * mode switching that preserves workspace data, the
 * Choose-project path, a narrow window without horizontal
 * overflow, keyboard-only sending, and reduced motion. The
 * model is a loopback fake speaking the Ollama /api/generate
 * NDJSON contract; no real model, no network, no credentials.
 */
test('normal empty states: no AI, mode switching, narrow window, keyboard, reduced motion', async ({ page }) => {
  test.setTimeout(240000);
  page.setDefaultTimeout(8000);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'anansi-normal-empty-'));
  let child: ChildProcess | undefined;
  let pairing: { endpoint: string; token: string } = { endpoint: '', token: '' };

  const fake = http.createServer((req, res) => {
    if (req.method !== 'POST' || req.url !== '/api/generate') {
      res.writeHead(404).end();
      return;
    }
    res.on('error', () => {});
    req.on('data', () => {});
    req.on('end', () => {
      res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
      res.write(
        JSON.stringify({ model: 'fake-chat:test', response: 'The quokka charter stores records in SQLite with FTS5. ', done: false }) + '\n',
      );
      res.write(JSON.stringify({ model: 'fake-chat:test', response: '', done: true, eval_count: 4 }) + '\n');
      res.end();
    });
  });
  await new Promise<void>((r) => fake.listen(0, '127.0.0.1', r));
  const fakeUrl = `http://127.0.0.1:${(fake.address() as { port: number }).port}`;

  async function startApi() {
    child = spawn(
      path.resolve('target/debug/anansi-api' + (process.platform === 'win32' ? '.exe' : '')),
      ['--port', '0', '--pairing-root', path.join(root, 'pairing')],
      {
        windowsHide: true,
        env: { ...process.env, ANANSI_STORAGE_ROOT: path.join(root, 'storage') },
        stdio: ['ignore', 'pipe', 'ignore'],
      },
    );
    await new Promise<void>((resolve, reject) => {
      let output = '';
      const timer = setTimeout(() => reject(Error('API startup timeout')), 20000);
      child!.once('error', reject);
      child!.stdout!.on('data', (data) => {
        output += data.toString();
        const match = output.match(/Pairing file: (.+)\r?\n/);
        if (match) {
          pairing = JSON.parse(fs.readFileSync(match[1].trim(), 'utf8'));
          clearTimeout(timer);
          resolve();
        }
      });
    });
  }

  async function call(group: string, operation: string, input: Record<string, unknown>) {
    const response = await fetch(pairing.endpoint + '/v1/' + group + '/' + operation, {
      method: 'POST',
      headers: {
        Origin: 'http://127.0.0.1:1420',
        Authorization: `Bearer ${pairing.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ contractVersion: 1, ...input }),
    });
    expect(response.ok).toBe(true);
    return response.json();
  }

  async function pairAndOpen(workspaceId: string) {
    await page.goto('/');
    await page.getByLabel('Local API address').fill(pairing.endpoint);
    await page.getByLabel('Session token').fill(pairing.token);
    await page.getByRole('button', { name: 'Connect to core' }).click();
    await expect(page.getByRole('button', { name: 'Refresh workspaces' })).toBeEnabled();
    await page.getByLabel('Existing workspace').selectOption(workspaceId);
    await page.getByRole('button', { name: 'Open workspace', exact: true }).click();
  }

  // This no-model scenario is independent of host-installed runtimes.
  await page.route('**/v1/ai/discovery', async (route) => {
    let custom: unknown;
    try {
      custom = JSON.parse(route.request().postData() ?? '{}').customEndpoints;
    } catch {
      custom = undefined;
    }
    if (Array.isArray(custom) && custom.length > 0) {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        contractVersion: 1,
        downloadConsentRequired: false,
        hardware: {
          architecture: 'x86_64',
          availableRamBytes: 4294967296,
          freeStorageBytes: 21474836480,
          gpuName: null,
          logicalCpuCores: 4,
          totalRamBytes: 8589934592,
          vramBytes: null,
        },
        recommendations: [],
        runtimes: [],
      }),
    });
  });


  try {
    await startApi();

    // Workspace A: no AI setup, reduced motion on. Chat must say
    // so plainly, offer setup, and never name a default model.
    const plain = (await call('workspaces', 'create', { name: 'Normal Empty States' })).workspace;
    await call('workspaces', 'settings', { id: plain.id, reducedMotion: true, onboardingComplete: true });
    await call('memories', 'create', {
      workspaceId: plain.id,
      kind: 'note',
      draft: { title: 'Kept note', body: 'This note must survive every view switch.' },
    });
    await pairAndOpen(plain.id);
    await expect(page.getByRole('heading', { level: 1, name: 'Chat' })).toBeVisible();
    await expect(page.locator('html[data-reduced-motion="true"]')).toHaveCount(1);
    await page.getByRole('radio', { name: 'My knowledge', exact: true }).check();
    await expect(page.getByText('Chat needs a local AI model to answer from your knowledge.')).toBeVisible();
    await expect(page.getByText('qwen2.5')).toHaveCount(0);
    await expect(page.getByLabel('Your message')).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Send' })).toBeDisabled();
    await page.getByRole('button', { name: 'Decide later' }).click();
    await expect(page.getByText('Chat needs a local AI model to answer from your knowledge.')).toHaveCount(0);
    await expect(page.getByText('Chat needs a local AI model.')).toBeVisible();

    // Mode switching preserves the workspace and its data: the
    // kept note is visible in both views of the same workspace.
    await page.getByRole('button', { name: 'My knowledge', exact: true }).click();
    await expect(page.getByText('Kept note')).toBeVisible();
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await expect(page.getByText('Current view: Simple.')).toBeVisible();
    await page.getByRole('button', { name: 'Switch to detailed view' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Detailed view on.' })).toBeVisible();
    const nav = page.getByRole('navigation', { name: 'Main navigation' });
    await expect(nav.getByRole('button', { name: 'Dashboard', exact: true })).toBeVisible();
    await expect(nav.getByRole('button', { name: 'Ask ANANSI', exact: true })).toBeVisible();
    await expect(nav.getByRole('button', { name: 'App connections (MCP)', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Notes', exact: true }).click();
    await expect(page.getByText('Kept note')).toBeVisible();
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await expect(page.getByText('Current view: Detailed.')).toBeVisible();
    await page.getByRole('button', { name: 'Switch to simple view' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Simple view on.' })).toBeVisible();
    await expect(nav.getByRole('button', { name: 'Dashboard' })).toHaveCount(0);
    await expect(nav.getByRole('button', { name: 'Ask ANANSI' })).toHaveCount(0);
    await page.getByRole('button', { name: 'My knowledge', exact: true }).click();
    await expect(page.getByText('Kept note')).toBeVisible();

    // Narrow window: Chat lays out without horizontal overflow.
    await page.getByRole('button', { name: 'Chat', exact: true }).click();
    await page.setViewportSize({ width: 700, height: 800 });
    await expect
      .poll(async () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
      .toBe(true);
    await page.setViewportSize({ width: 1280, height: 720 });

    // Workspace B: a saved local choice plus a seeded project.
    // Keyboard-only sending (Enter sends, Shift+Enter breaks the
    // line) and the Choose-project path.
    const keyed = (await call('workspaces', 'create', { name: 'Normal Keyboard States' })).workspace;
    await call('workspaces', 'settings', {
      id: keyed.id,
      reducedMotion: true,
      onboardingComplete: true,
      localAi: { endpoint: fakeUrl, model: 'fake-chat:test' },
    });
    await call('memories', 'create', {
      workspaceId: keyed.id,
      kind: 'note',
      draft: {
        title: 'Quokka Charter',
        body: 'The quokka charter stores records in SQLite with FTS5 for local-first search.',
      },
    });
    await call('memories', 'create', {
      workspaceId: keyed.id,
      kind: 'project',
      draft: { title: 'Quokka Choice Project', body: 'Synthetic project for the Choose-project path.' },
    });
    await pairAndOpen(keyed.id);
    await expect(page.getByRole('heading', { level: 1, name: 'Chat' })).toBeVisible();
    await page.getByRole('radio', { name: 'My knowledge', exact: true }).check();
    await expect(page.getByText('Using fake-chat:test — on this computer')).toBeVisible();
    const composer = page.getByLabel('Your message');
    await composer.focus();
    await page.keyboard.type('What does the quokka charter');
    await page.keyboard.press('Shift+Enter');
    await page.keyboard.type('store records in?');
    await expect(composer).toHaveValue('What does the quokka charter\nstore records in?');
    await page.keyboard.press('Enter');
    await expect(page.locator('.status-banner.status-answered')).toBeVisible();
    await expect(page.locator('.answer-text')).toContainText('SQLite with FTS5');
    await expect(page.locator('.citation-title').first()).toContainText('Quokka Charter');

    // Choose project: the button stays disabled until a project
    // is chosen, then lands on the Collider section.
    await page.getByRole('button', { name: 'Create', exact: true }).click();
    await page.getByRole('button', { name: /Combine ideas/ }).click();
    await expect(page.getByRole('radio', { name: 'Quokka Choice Project' })).toBeVisible();
    const cont = page.getByRole('button', { name: 'Continue with this project' });
    await expect(cont).toBeDisabled();
    await page.getByRole('radio', { name: 'Quokka Choice Project' }).check();
    await expect(cont).toBeEnabled();
    await cont.click();
    await expect(page.getByRole('heading', { name: 'Your projects', exact: true })).toBeVisible();
    await expect(page.locator('#project-collider-heading')).toBeVisible();

    await page.screenshot({ path: 'test-results/browser-normal-empty-states.png', fullPage: true });
  } finally {
    fake.close();
    if (child && child.exitCode === null) {
      const ended = new Promise((resolve) => child!.once('exit', resolve));
      child.kill();
      await ended;
    }
    fs.rmSync(root, { recursive: true, force: true });
  }
});
