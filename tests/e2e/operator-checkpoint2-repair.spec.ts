import { test, expect } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import http from 'node:http';
import type { Socket } from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * Operator Checkpoint 2 repair (C2-W01..W03): synchronized
 * lifecycle/ownership tests for the setup flow. Each scenario
 * gates one synthetic backend response, abandons the flow
 * while it is pending, releases the response, and asserts the
 * exact ownership outcome: late success, late failure,
 * cancellation, and unmounting.
 *
 * Same harness shape as the reviewer probe spec (real built
 * web app, real API binary for workspace scaffolding, mocked
 * provider ops at the route level). Every mocked payload is
 * contract-valid — including the poll `disclosure` the
 * `ProviderPollResponse` contract requires — so a live run
 * genuinely survives to the close in the active-run cases.
 * Synthetic only: no live provider, no real credential, and
 * the loopback fake must never be called.
 */
const SCENARIOS = [
  'save-cancel-failure',
  'save-cancel-success',
  'credential-cancel-failure',
  'test-pending-permit',
  'test-pending-start',
  'test-active-cloud-chat',
  'fetch-unmount',
] as const;

for (const scenario of SCENARIOS) test(`repair CP2 lifecycle: ${scenario}`, async ({ page }) => {
  test.setTimeout(240000);
  page.setDefaultTimeout(8000);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'anansi-operator-cp2-repair-e2e-'));
  let child: ChildProcess | undefined;
  let pairing: { endpoint: string; token: string } = { endpoint: '', token: '' };
  let pairingFile = '';
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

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

  async function startApi() {
    child = spawn(
      path.resolve('target/debug/anansi-api' + (process.platform === 'win32' ? '.exe' : '')),
      ['--port', '0', '--pairing-root', path.join(root, 'pairing')],
      {
        windowsHide: true,
        env: { ...process.env, ANANSI_STORAGE_ROOT: path.join(root, 'storage'), ANANSI_MINI_ASSETS: path.join(root, 'missing-mini-assets') },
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

  const setup = page.locator('section[aria-label="Set up OpenRouter"]');
  const paid = scenario === 'test-pending-permit';
  const modelId = paid ? 'review/paid' : 'review/free';
  const disclosure = { attempts: [], costClass: paid ? 'paid' : 'free', endpointHost: 'openrouter.ai', estimatedInputTokens: 10, local: false, messageCount: 1, model: modelId, provider: 'openrouter', redactionCount: 0, routingMode: 'chooseModel', routingReason: 'review', segmentCount: 1 };

  let gateRelease!: () => void;
  const gate = new Promise<void>((r) => { gateRelease = r; });
  let entered = false, removed = 0, targetSets = 0, cancels = 0, polls = 0, starts = 0;
  const gatedOp =
    scenario === 'save-cancel-failure' || scenario === 'save-cancel-success' ? 'providers-configure-add'
    : scenario === 'credential-cancel-failure' ? 'providers-credential-set'
    : scenario === 'test-pending-permit' ? 'providers-authorize'
    : scenario === 'test-pending-start' ? 'providers-stream-start'
    : scenario === 'fetch-unmount' ? 'providers-models-list'
    : null;
  const failGated = scenario === 'save-cancel-failure' || scenario === 'credential-cancel-failure';

  await page.route('**/v1/ai/providers-*', async (route) => {
    const op = new URL(route.request().url()).pathname.split('/').pop();
    if (op === gatedOp) {
      entered = true;
      await gate;
      if (failGated) {
        await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ contractVersion: 1, code: 'INVALID_REQUEST', message: 'synthetic gated failure' }) });
        return;
      }
    }
    let value: unknown;
    if (op === 'providers-credential-reference') value = { contractVersion: 1, provider: 'openrouter', reference: 'review-synthetic-reference' };
    else if (op === 'providers-credential-set') value = { contractVersion: 1, stored: true };
    else if (op === 'providers-credential-remove') { removed++; value = { contractVersion: 1, removed: true }; }
    else if (op === 'providers-models-list') value = { contractVersion: 1, provider: 'openrouter', endpoint: 'https://openrouter.ai/api/v1', models: paid ? [{ id: 'review/paid', promptPrice: '1.5', completionPrice: '3', pricingKnown: true, isFree: false }] : [{ id: 'review/free', promptPrice: '0', completionPrice: '0', pricingKnown: true, isFree: true }] };
    else if (op === 'providers-configure-add') value = { contractVersion: 1, providers: ['openrouter'], added: 'openrouter', updated: false };
    else if (op === 'providers-cloud-target-set') { targetSets++; value = { contractVersion: 1, target: { provider: 'openrouter', model: modelId } }; }
    else if (op === 'providers-authorize') value = { contractVersion: 1, permitId: 'review-permit', expiresAtMs: 9999999999999 };
    else if (op === 'providers-stream-start') { starts++; value = { contractVersion: 1, runId: 'review-run', capability: 'review-capability', disclosure }; }
    else if (op === 'providers-stream-poll') { polls++; value = { contractVersion: 1, events: [], done: false, disclosure }; }
    else if (op === 'providers-stream-cancel') { cancels++; value = { contractVersion: 1, cancelled: true }; }
    else { await route.continue(); return; }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(value) });
  });

  async function openSetupThroughCredential() {
    await page.getByLabel('Your message').fill('Help me set up OpenRouter');
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await setup.getByRole('button', { name: 'Continue', exact: true }).click();
    if (paid) await setup.getByRole('radio', { name: 'Paid models allowed' }).check();
    await setup.getByRole('button', { name: 'Continue', exact: true }).click();
    await setup.getByRole('button', { name: 'Enter API key', exact: true }).click();
  }

  async function openSetupThroughSave() {
    await openSetupThroughCredential();
    await expect(setup).toContainText('Key stored in your operating system');
    await setup.getByRole('button', { name: 'Continue', exact: true }).click();
    await setup.getByRole('radio', { name: new RegExp(modelId.replace('/', '\\/')) }).check();
    await setup.getByRole('button', { name: 'Continue', exact: true }).click();
    await setup.getByRole('button', { name: 'Save this configuration' }).click();
  }

  async function renderingBoundary() {
    await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  }

  try {
    await startApi();
    const workspace = (await call('workspaces', 'create', { name: 'CP2 repair lifecycle' })).workspace;
    await call('workspaces', 'settings', { id: workspace.id, reducedMotion: true, onboardingComplete: true, uiMode: 'normal' });
    await pairAndOpenChat(workspace.id);

    if (scenario === 'save-cancel-failure' || scenario === 'save-cancel-success') {
      await openSetupThroughSave();
      await expect.poll(() => entered).toBe(true);
      await setup.getByRole('button', { name: 'Cancel', exact: true }).click();
      const completedSave = page.waitForResponse((r) => r.url().endsWith('/providers-configure-add'));
      gateRelease();
      await (await completedSave).finished();
      await renderingBoundary();
      if (scenario === 'save-cancel-failure') {
        await expect.poll(() => removed, { timeout: 3000, message: 'late save failure must clean up the unadopted draft key' }).toBe(1);
      } else {
        expect(removed, 'cancelled setup must not delete a credential adopted by the saved configuration').toBe(0);
      }
      expect(targetSets, 'cancelled setup must not issue a new target mutation').toBe(0);
    } else if (scenario === 'credential-cancel-failure') {
      await openSetupThroughCredential();
      await expect.poll(() => entered).toBe(true);
      await setup.getByRole('button', { name: 'Cancel', exact: true }).click();
      const completedSet = page.waitForResponse((r) => r.url().endsWith('/providers-credential-set'));
      gateRelease();
      await (await completedSet).finished();
      await renderingBoundary();
      expect(removed, 'late credential failure stores nothing, so nothing is removed').toBe(0);
    } else if (scenario === 'test-pending-permit') {
      await openSetupThroughSave();
      await setup.getByRole('button', { name: 'Send test message', exact: true }).click();
      await expect.poll(() => entered).toBe(true);
      await setup.getByRole('button', { name: 'Back to chat', exact: true }).click();
      const completedAuth = page.waitForResponse((r) => r.url().endsWith('/providers-authorize'));
      gateRelease();
      await (await completedAuth).finished();
      await renderingBoundary();
      expect(starts, 'a permit completing after abandonment must not start a stream').toBe(0);
      expect(cancels, 'no run started, so nothing is cancelled').toBe(0);
    } else if (scenario === 'test-pending-start') {
      await openSetupThroughSave();
      await setup.getByRole('button', { name: 'Send test message', exact: true }).click();
      await expect.poll(() => entered).toBe(true);
      await setup.getByRole('button', { name: 'Back to chat', exact: true }).click();
      gateRelease();
      await expect.poll(() => cancels, { timeout: 3000, message: 'a stream starting after abandonment must be cancelled' }).toBe(1);
      await renderingBoundary();
      expect(polls, 'the late-started run must never be polled').toBe(0);
    } else if (scenario === 'test-active-cloud-chat') {
      await openSetupThroughSave();
      await setup.getByRole('button', { name: 'Send test message', exact: true }).click();
      await expect.poll(() => polls).toBeGreaterThan(0);
      await setup.getByRole('button', { name: 'Start Cloud chat', exact: true }).click();
      await expect.poll(() => cancels, { timeout: 3000, message: 'leaving saved setup via Start Cloud chat must cancel its active test stream' }).toBe(1);
    } else {
      // fetch-unmount
      await openSetupThroughCredential();
      await expect(setup).toContainText('Key stored in your operating system');
      await setup.getByRole('button', { name: 'Continue', exact: true }).click();
      await expect.poll(() => entered).toBe(true);
      await setup.getByRole('button', { name: 'Cancel', exact: true }).click();
      const completedList = page.waitForResponse((r) => r.url().endsWith('/providers-models-list'));
      gateRelease();
      await (await completedList).finished();
      await renderingBoundary();
      expect(removed, 'cancelling during fetch removes the stored draft key').toBe(1);
      expect(targetSets, 'no target mutation after abandonment').toBe(0);
      expect(starts, 'no stream after abandonment').toBe(0);
    }
    expect(fakeHits, 'setup must never call the provider').toBe(0);
    expect(pageErrors, 'no page errors').toEqual([]);
    await expect(page.locator('ol[aria-label="Conversation"] li')).toHaveCount(0);
  } finally {
    gateRelease();
    await stopApi();
    for (const s of sockets) s.destroy();
    fake.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
});
