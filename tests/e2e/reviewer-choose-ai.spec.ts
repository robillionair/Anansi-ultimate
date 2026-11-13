import { test, expect } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import http from 'node:http';
import type { Socket } from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * "Choose your AI" guided first-launch experience.
 *
 * Real stack throughout: the built web app, the real API binary,
 * and a synthetic local runtime on loopback that only answers
 * model-list requests. No real models, no generation, no live
 * provider traffic. The synthetic runtime proves the workflow;
 * it does not certify real hardware, native credentials, or any
 * live provider.
 *
 * Covers: the three choices, explicit inspection (no auto-probe),
 * offline defaults, the manual path, custom-endpoint models,
 * connection-check staleness on selection change, unreachable
 * endpoint failure, save + restart persistence, Ask prefill,
 * skip, Settings entry + removal, browser credential refusal in
 * the cloud wizard, and preservation of a seeded provider.
 */
test('reviewer hardware-aware choose your AI: local setup, skip, settings, and cloud browser refusal', async ({ page }) => {
  test.setTimeout(240000);
  page.setDefaultTimeout(8000);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'anansi-choose-ai-e2e-'));
  let child: ChildProcess | undefined;
  let pairing: { endpoint: string; token: string } = { endpoint: '', token: '' };
  let pairingFile = '';

  // --- synthetic local runtime: model lists only, every request logged ---
  const sockets = new Set<Socket>();
  const runtimeRequests: string[] = [];
  let runtime: http.Server | undefined;
  let runtimePort = 0;
  function createRuntime() {
    const server = http.createServer((req, res) => {
      runtimeRequests.push(`${req.method} ${req.url}`);
      if (req.method === 'GET' && req.url === '/v1/models') {
        // Explicit Content-Length: the discovery probe reads a
        // raw body and does not decode chunked encoding, matching
        // what real runtimes send.
        const body = JSON.stringify({ data: [{ id: 'synthetic-7b' }, { id: 'synthetic-0.5b' }] });
        res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) });
        res.end(body);
        return;
      }
      res.writeHead(404).end();
    });
    server.on('connection', (s) => {
      sockets.add(s);
      s.on('close', () => sockets.delete(s));
    });
    return server;
  }
  async function startRuntime(port = 0): Promise<string> {
    runtime = createRuntime();
    await new Promise<void>((resolve, reject) => {
      runtime!.once('error', reject);
      runtime!.listen(port, '127.0.0.1', () => resolve());
    });
    runtimePort = (runtime.address() as { port: number }).port;
    return `http://127.0.0.1:${runtimePort}`;
  }
  async function stopRuntime() {
    if (!runtime) return;
    const ended = new Promise<void>((resolve) => runtime!.close(() => resolve()));
    for (const s of sockets) s.destroy();
    await ended;
    runtime = undefined;
  }
  const runtimeUrl = await startRuntime();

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
          pairingFile = match[1].trim();
          pairing = JSON.parse(fs.readFileSync(pairingFile, 'utf8'));
          clearTimeout(timer);
          resolve();
        }
      });
    });
  }

  async function stopApi() {
    if (child && child.exitCode === null) {
      const ended = new Promise((resolve) => child!.once('exit', resolve));
      child.kill();
      await ended;
    }
    child = undefined;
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

  async function switchToDetailed() {
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByRole('button', { name: 'Switch to detailed view' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Detailed view on.' })).toBeVisible();
  }

  async function reachAiStep() {
    await page.getByLabel('I have reviewed these privacy limits').check();
    await page.getByRole('button', { name: 'Continue to AI setup' }).click();
    await expect(page.getByRole('heading', { name: 'Choose AI setup' })).toBeVisible();
  }

  try {
    await startApi();
    const workspace = (await call('workspaces', 'create', { name: 'Choose AI E2E Workspace' })).workspace;

    // A seeded provider + budget (owner-equivalent) must survive
    // the whole wizard untouched.
    await stopApi();
    const configDir = path.join(root, 'storage', 'provider-config');
    fs.mkdirSync(configDir, { recursive: true });
    fs.writeFileSync(
      path.join(configDir, `${workspace.id}.json`),
      JSON.stringify({
        providers: [
          {
            config: { provider: 'ollama', baseUrl: 'http://127.0.0.1:9', credential: null, enabled: true },
            locality: 'local',
            models: [
              {
                id: 'seeded-model',
                provider: 'ollama',
                cost: 'free',
                capabilities: { chat: true, streaming: true, vision: false, coding: true, deepReasoning: false, embeddings: false },
                contextWindow: 8192,
                speed: 'balanced',
              },
            ],
          },
        ],
        budget: { maxRequests: 5, maxTotalTokens: 100000 },
      }),
    );
    await startApi();
    await pairAndOpen(workspace.id);
    await reachAiStep();

    // 1. The three choices, with the preserved skip label.
    await expect(page.getByRole('button', { name: 'Set up local AI' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Connect an online AI provider' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Skip AI setup and enter ANANSI' })).toBeVisible();

    // 2. Local path: explanation first, no probe until the click.
    await page.getByRole('button', { name: 'Set up local AI' }).click();
    await expect(page.getByText('never reads your')).toBeVisible();
    expect(runtimeRequests).toEqual([]);
    await page.getByRole('button', { name: 'Back to choices' }).click();
    await expect(page.getByRole('button', { name: 'Set up local AI' })).toBeVisible();
    await page.getByRole('button', { name: 'Set up local AI' }).click();

    // 3. Inspection: hardware states, offline defaults, manual path.
    await page.getByRole('button', { name: 'Inspect this computer' }).click();
    await expect(page.locator('dt', { hasText: 'Memory' })).toBeVisible();
    await expect(page.locator('dt', { hasText: 'Graphics card' })).toBeVisible();
    await expect(page.locator('dt', { hasText: 'Free disk space' })).toBeVisible();
    // Reviewer diagnostic: compare the actual hardware response instead of assuming a GPU-less host.
    const detected = await call('ai', 'discovery', {});
    console.log('REVIEW_GPU', JSON.stringify({gpuName:detected.hardware.gpuName,vramBytes:detected.hardware.vramBytes}));
    if (detected.hardware.gpuName) {
      await expect(page.locator('dt', {hasText:'Graphics card'}).locator('..')).toContainText(detected.hardware.gpuName);
    } else {
      await expect(page.getByText(/Not detected — ANANSI could not read graphics card/)).toBeVisible();
    }
    await expect(page.getByText('not running', { exact: false }).first()).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Set up a local runtime manually' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Ollama download' })).toHaveAttribute('href', 'https://ollama.com/download');

    // 4. Custom endpoint: installed models appear, one suggested.
    await page.getByLabel('Check another local runtime address (optional)').fill(runtimeUrl);
    await page.getByRole('button', { name: 'Add and inspect again' }).click();
    const modelGroup = page.getByRole('radiogroup', { name: `Models on ${runtimeUrl}` });
    await expect(modelGroup.getByText('synthetic-7b')).toBeVisible();
    await expect(modelGroup.getByText('synthetic-0.5b')).toBeVisible();
    await expect(page.getByText(/Suggested:/)).toBeVisible();
    expect(runtimeRequests.length).toBeGreaterThan(0);
    expect(runtimeRequests.every((r) => r === 'GET /v1/models')).toBe(true);

    // 5. Save is locked until a connection check passes for the
    // exact selection; changing the selection invalidates it.
    const saveButton = page.getByRole('button', { name: 'Save local AI setup' });
    await expect(saveButton).toBeDisabled();
    await modelGroup.getByText('synthetic-0.5b').click();
    await page.getByRole('button', { name: 'Check connection' }).click();
    await expect(page.getByText(/No question was sent/)).toBeVisible();
    await expect(saveButton).toBeEnabled();
    await modelGroup.getByText('synthetic-7b').click();
    await expect(saveButton).toBeDisabled();
    await page.getByRole('button', { name: 'Check connection' }).click();
    await expect(page.getByText(/No question was sent/)).toBeVisible();

    // 6. Unreachable endpoint: the check fails honestly, then
    // succeeds again once the runtime answers.
    await stopRuntime();
    await page.getByRole('button', { name: 'Check connection' }).click();
    await expect(page.getByText(/did not answer/)).toBeVisible();
    await expect(saveButton).toBeDisabled();
    await startRuntime(runtimePort);
    await page.getByRole('button', { name: 'Check connection' }).click();
    await expect(page.getByText(/No question was sent/)).toBeVisible();
    await expect(saveButton).toBeEnabled();

    // 7. Save, enter on Chat (Normal landing), switch to Detailed
    // view, and Ask opens prefilled with the choice.
    await saveButton.click();
    await expect(page.getByText(/Local AI saved: synthetic-7b/)).toBeVisible();
    await page.getByRole('button', { name: 'Enter ANANSI' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Chat' })).toBeVisible();
    await switchToDetailed();
    await page.getByRole('button', { name: 'Ask ANANSI', exact: true }).click();
    await expect(page.getByLabel('Installed Ollama model')).toHaveValue('synthetic-7b');
    await expect(page.getByLabel('Local inference endpoint')).toHaveValue(runtimeUrl);

    // 8. Restart persistence: the Detailed view choice survives
    // (Dashboard landing), Ask stays prefilled, and the seeded
    // provider and budget are untouched.
    await stopApi();
    await startApi();
    await pairAndOpen(workspace.id);
    await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible();
    await page.getByRole('button', { name: 'Ask ANANSI', exact: true }).click();
    await expect(page.getByLabel('Installed Ollama model')).toHaveValue('synthetic-7b');
    await expect(page.getByLabel('Local inference endpoint')).toHaveValue(runtimeUrl);
    await page.getByRole('button', { name: 'AI Providers', exact: true }).click();
    const connected = page.locator('[aria-labelledby="providers-connected-title"]');
    await expect(connected).toContainText('Ollama (local)');
    await expect(connected).toContainText('seeded-model');
    await expect(connected).toContainText('max 5 requests');

    // 9. Settings entry: summary, removal, and defaults return.
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await expect(page.getByText(/Local AI saved/)).toBeVisible();
    await page.getByRole('button', { name: 'Change AI setup' }).click();
    await page.getByRole('button', { name: 'Set up local AI' }).click();
    await expect(page.getByText(/Currently saved/)).toBeVisible();
    await page.getByRole('button', { name: 'Remove saved local AI setup' }).click();
    await expect(page.getByText(/Saved local AI setup removed/)).toBeVisible();
    await page.getByRole('button', { name: 'Close AI setup' }).click();
    await expect(page.getByText(/No local AI setup saved/)).toBeVisible();
    await page.getByRole('button', { name: 'Ask ANANSI', exact: true }).click();
    await expect(page.getByLabel('Installed Ollama model')).toHaveValue('qwen2.5:0.5b');
    await expect(page.getByLabel('Local inference endpoint')).toHaveValue('http://127.0.0.1:11434');

    // 10. Skip path on a fresh workspace: no setup, app usable.
    const skipped = (await call('workspaces', 'create', { name: 'Choose AI Skip Workspace' })).workspace;
    await pairAndOpen(skipped.id);
    await reachAiStep();
    await page.getByRole('button', { name: 'Skip AI setup and enter ANANSI' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Chat' })).toBeVisible();
    await switchToDetailed();
    await page.getByRole('button', { name: 'Ask ANANSI', exact: true }).click();
    await expect(page.getByLabel('Installed Ollama model')).toHaveValue('qwen2.5:0.5b');

    // 11. Cloud wizard in the browser: picker, prefill, credential
    // refusal with desktop direction, back to choices.
    const cloud = (await call('workspaces', 'create', { name: 'Choose AI Cloud Workspace' })).workspace;
    await pairAndOpen(cloud.id);
    await reachAiStep();
    await page.getByRole('button', { name: 'Connect an online AI provider' }).click();
    await expect(page.getByRole('heading', { name: 'Step 1 — Choose a provider' })).toBeVisible();
    await expect(page.getByText(/Provider API billing is separate/)).toBeVisible();
    await page.getByRole('button', { name: 'OpenRouter', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Step 2 — Endpoint' })).toBeVisible();
    await expect(page.locator('#connect-base-url')).toHaveValue('https://openrouter.ai/api/v1');
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Credential setup' })).toBeVisible();
    await page.getByRole('button', { name: 'Generate reference' }).click();
    await expect(page.getByRole('alert', { name: 'Connect AI error' })).toContainText('desktop app');
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Step 2 — Endpoint' })).toBeVisible();
    await page.getByRole('button', { name: 'Back to providers' }).click();
    await expect(page.getByRole('heading', { name: 'Step 1 — Choose a provider' })).toBeVisible();
    await page.getByRole('button', { name: 'Back to choices' }).click();
    await expect(page.getByRole('button', { name: 'Skip AI setup and enter ANANSI' })).toBeVisible();
    await page.getByRole('button', { name: 'Skip AI setup and enter ANANSI' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Chat' })).toBeVisible();

    // Setup made zero generation calls and wrote no provider config
    // for the cloud workspace (the refused save stored nothing).
    expect(runtimeRequests.every((r) => r === 'GET /v1/models')).toBe(true);
    expect(fs.existsSync(path.join(configDir, `${cloud.id}.json`))).toBe(false);
  } finally {
    await stopApi();
    await stopRuntime();
    for (const s of sockets) s.destroy();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

