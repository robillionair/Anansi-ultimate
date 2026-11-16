import { test, expect } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import http from 'node:http';
import type { Socket } from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * Operator Checkpoint 2 browser workflow: conversational OpenRouter
 * setup entry, the browser credential refusal, composer key
 * interception, and the seeded Cloud Chat target across restarts.
 *
 * Real stack throughout: the built web app, the real API binary,
 * the real core authorization boundary, and a synthetic loopback
 * provider that must never be called. Synthetic only — this
 * verifies the application workflow, it does not certify any live
 * provider.
 *
 * The browser session is NOT the owner, so the credential step
 * refuses with a desktop direction (the desktop native-prompt
 * path is a Windows review item). The owner-side configuration
 * arrives as persisted files — the provider config plus the
 * Cloud Chat target sidecar — across API restarts, the way the
 * desktop owner would have saved them.
 */
test('checkpoint 2: setup entry, browser credential refusal, key interception, seeded cloud target survives restart', async ({ page }) => {
  test.setTimeout(240000);
  page.setDefaultTimeout(8000);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'anansi-operator-cp2-e2e-'));
  let child: ChildProcess | undefined;
  let pairing: { endpoint: string; token: string } = { endpoint: '', token: '' };
  let pairingFile = '';

  // --- synthetic provider: must never be called by setup, by
  // merely opening Cloud chat, or by a refused key draft ---
  const sockets = new Set<Socket>();
  let fakeHits = 0;
  const fake = http.createServer((req, res) => {
    fakeHits += 1;
    const body = JSON.stringify({ data: [] });
    res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) });
    res.end(body);
  });
  fake.on('connection', (s) => {
    sockets.add(s);
    s.on('close', () => sockets.delete(s));
  });
  await new Promise<void>((r) => fake.listen(0, '127.0.0.1', r));
  const fakeUrl = `http://127.0.0.1:${(fake.address() as { port: number }).port}/api/v1`;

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

  async function pairAndOpenChat(workspaceId: string) {
    await page.goto('/');
    await page.getByLabel('Local API address').fill(pairing.endpoint);
    await page.getByLabel('Session token').fill(pairing.token);
    await page.getByRole('button', { name: 'Connect to core' }).click();
    await expect(page.getByRole('button', { name: 'Refresh workspaces' })).toBeEnabled();
    await page.getByLabel('Existing workspace').selectOption(workspaceId);
    await page.getByRole('button', { name: 'Open workspace', exact: true }).click();
    await page.getByRole('button', { name: 'Chat', exact: true }).click();
    await expect(page.getByRole('radiogroup', { name: 'What Chat answers from' })).toBeVisible();
  }

  // Host-independent discovery fixture (same shape as the
  // normal-journey spec): no-endpoint inspections get an empty
  // scan; inspections naming an address pass through to the real
  // detector. This spec does not test discovery.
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

  const timeline = page.locator('ol[aria-label="Conversation"]');
  const setup = page.locator('section[aria-label="Set up OpenRouter"]');

  try {
    await startApi();
    const workspace = (await call('workspaces', 'create', { name: 'Checkpoint 2 E2E Workspace' })).workspace;
    await call('workspaces', 'settings', { id: workspace.id, reducedMotion: true, onboardingComplete: true, uiMode: 'normal' });
    await pairAndOpenChat(workspace.id);

    // 1. The setup phrase opens the conversational flow; the
    // explain step names the no-inference promise and the
    // billing separation, and free-only is the default.
    await page.getByLabel('Your message').fill('Help me set up OpenRouter');
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(setup.getByRole('heading', { name: 'Set up OpenRouter' })).toBeVisible();
    await expect(setup).toContainText('Setup makes no inference calls');
    await expect(setup).toContainText('Provider API billing is separate from any ChatGPT subscription');
    const continueButton = setup.getByRole('button', { name: 'Continue', exact: true });
    await expect(continueButton).toBeEnabled();
    await continueButton.click();
    await expect(setup.getByRole('radio', { name: 'Free models only' })).toBeChecked();
    await setup.getByRole('button', { name: 'Continue', exact: true }).click();

    // 2. The credential step refuses in the browser with a
    // desktop direction, and nothing has been saved.
    await expect(setup).toContainText('never typed here, never shown in this window');
    await setup.getByRole('button', { name: 'Enter API key' }).click();
    await expect(setup.getByRole('alert')).toContainText('Browsers cannot enter API keys');
    await expect(setup.getByRole('alert')).toContainText('Nothing has been saved');
    await setup.getByRole('button', { name: 'Close setup' }).click();
    await expect(page.getByLabel('Your message')).toBeVisible();
    // The setup phrase itself never entered the conversation.
    await expect(timeline.locator('li')).toHaveCount(0);

    // 3. A key-shaped draft is intercepted before any inference:
    // no timeline entry, no echo anywhere on the page, and the
    // warning offers the secure setup flow.
    const fakeKey = 'sk-or-v1-FAKEFAKEFAKEFAKEFAKEFAKEFAKEFAKE00';
    await page.getByLabel('Your message').fill(`here is my key ${fakeKey} please use it`);
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    const warning = page.getByRole('alert').filter({ hasText: 'looked like an API key' });
    await expect(warning).toBeVisible();
    await expect(warning).toContainText('not sent anywhere');
    await expect(timeline.locator('li')).toHaveCount(0);
    await expect(page.getByLabel('Your message')).toHaveValue('');
    await expect(page.locator('body')).not.toContainText(fakeKey);
    await warning.getByRole('button', { name: 'Open OpenRouter setup' }).click();
    await expect(setup.getByRole('heading', { name: 'Set up OpenRouter' })).toBeVisible();
    await setup.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByLabel('Your message')).toBeVisible();

    // 4. The owner-side configuration arrives as persisted files
    // across a restart: provider config + Cloud Chat target
    // sidecar. Cloud chat reports the missing credential
    // honestly — the target resolved, the key did not — and
    // offers setup. The fake provider is never called.
    await stopApi();
    const configDir = path.join(root, 'storage', 'provider-config');
    fs.mkdirSync(configDir, { recursive: true });
    const modelShape = {
      capabilities: { chat: true, streaming: true, vision: false, coding: true, deepReasoning: false, embeddings: false },
      contextWindow: 8192,
      speed: 'balanced',
    };
    fs.writeFileSync(
      path.join(configDir, `${workspace.id}.json`),
      JSON.stringify({
        providers: [
          {
            config: {
              provider: 'openrouter',
              baseUrl: fakeUrl,
              credential: { provider: 'openrouter', reference: 'openrouter-seeded-ref' },
              enabled: true,
              customEndpoint: true,
            },
            locality: 'local',
            models: [{ id: 'seeded-model', provider: 'openrouter', cost: 'free', ...modelShape }],
          },
        ],
      }),
    );
    fs.writeFileSync(
      path.join(configDir, `${workspace.id}.cloud-target.json`),
      JSON.stringify({ provider: 'openrouter', model: 'seeded-model' }),
    );
    await startApi();
    await pairAndOpenChat(workspace.id);
    await page.getByRole('radio', { name: 'Cloud chat' }).check();
    await expect(page.locator('.chat-empty')).toContainText('no stored credential');
    await expect(page.getByRole('button', { name: 'Set up OpenRouter' })).toBeVisible();
    expect(fakeHits).toBe(0);

    // 5. A stale saved target is caught at use time: rename the
    // configured model across another restart, keeping the
    // sidecar naming the old model. Cloud chat names the stale
    // model instead of substituting anything.
    await stopApi();
    fs.writeFileSync(
      path.join(configDir, `${workspace.id}.json`),
      JSON.stringify({
        providers: [
          {
            config: {
              provider: 'openrouter',
              baseUrl: fakeUrl,
              credential: { provider: 'openrouter', reference: 'openrouter-seeded-ref' },
              enabled: true,
              customEndpoint: true,
            },
            locality: 'local',
            models: [{ id: 'renamed-model', provider: 'openrouter', cost: 'free', ...modelShape }],
          },
        ],
      }),
    );
    await startApi();
    await pairAndOpenChat(workspace.id);
    await page.getByRole('radio', { name: 'Cloud chat' }).check();
    await expect(page.locator('.chat-empty')).toContainText('no longer configured');
    expect(fakeHits).toBe(0);
  } finally {
    await stopApi();
    for (const s of sockets) s.destroy();
    fake.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
});
