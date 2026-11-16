import { test, expect } from '@playwright/test';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * ANANSI Mini over the REAL bundled engine (Checkpoint A, AC-A1..A6):
 * fresh empty workspace, no AI setup, no saved notes — Mini answers a
 * greeting offline, streams, stops and retries honestly, saves a note
 * labeled by provenance, stays separate from My knowledge mode, and
 * survives an API restart with a fresh engine. Requires ANANSI_MINI_ASSETS
 * pointing at a directory prepared by scripts/acquire-mini-assets.mjs;
 * the test skips (never fake-passes) without it. Model wording is never
 * asserted: temperature is non-zero, so the spec proves engine behavior
 * and UI honesty, while content correctness is measured by the held-out
 * eval. No network, no credentials, no fake runtime.
 */
test('mini chat: real engine answers offline, stops, retries, saves, restarts', async ({ page }) => {
  test.setTimeout(300000);
  page.setDefaultTimeout(8000);
  test.skip(
    !process.env.ANANSI_MINI_ASSETS,
    'ANANSI_MINI_ASSETS is not set; run scripts/acquire-mini-assets.mjs first.',
  );
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'anansi-mini-chat-'));
  let child: ChildProcess | undefined;
  let pairing: { endpoint: string; token: string } = { endpoint: '', token: '' };
  let pairingFile = '';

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

  async function pairAndOpen(workspaceId?: string) {
    await page.goto('/');
    await page.getByLabel('Local API address').fill(pairing.endpoint);
    await page.getByLabel('Session token').fill(pairing.token);
    await page.getByRole('button', { name: 'Connect to core' }).click();
    await expect(page.getByRole('button', { name: 'Refresh workspaces' })).toBeEnabled();
    if (workspaceId) {
      await page.getByLabel('Existing workspace').selectOption(workspaceId);
      await page.getByRole('button', { name: 'Open workspace', exact: true }).click();
    }
  }

  let external = 0;
  page.on('request', (request) => {
    if (!['127.0.0.1', 'localhost', 'tauri.localhost'].includes(new URL(request.url()).hostname)) {
      external += 1;
    }
  });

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

    // 1. Fresh start with NO AI setup: onboarding, workspace, privacy,
    // then skip AI setup entirely. Mini must work anyway.
    await pairAndOpen();
    await expect(page.getByRole('group', { name: 'What would you like to do?' })).toBeVisible();
    await page.getByRole('radio', { name: /Explore ANANSI/ }).check();
    await page.getByRole('button', { name: 'Continue to workspace' }).click();
    await page.getByLabel('New workspace name').fill('Mini Chat');
    await page.getByRole('button', { name: 'Create workspace' }).click();
    await expect(page.getByRole('heading', { name: 'Review your privacy' })).toBeVisible();
    await page.getByLabel('I have reviewed these privacy limits').check();
    await page.getByRole('button', { name: 'Continue to AI setup' }).click();
    await expect(page.getByRole('heading', { name: 'Choose AI setup' })).toBeVisible();
    await page.getByRole('button', { name: 'Skip AI setup and enter ANANSI' }).click();

    // 2. Chat lands in ANANSI help mode by default, Mini ready to start.
    await expect(page.getByRole('heading', { level: 1, name: 'Chat' })).toBeVisible();
    await expect(page.getByRole('radio', { name: 'ANANSI help', exact: true })).toBeChecked();
    await expect(page.getByText('ANANSI Mini is ready. Send a message to start it')).toBeVisible();

    // 3. A greeting is answered by the real engine: non-empty answer,
    // labeled as Mini, no citations, no grounded-answer chrome.
    await page.getByLabel('Your message').fill('Hello, what can you help me with?');
    await page.getByRole('button', { name: 'Send' }).click();
    const firstTurn = page.locator('.chat-turn').nth(0);
    await expect(firstTurn.locator('.chat-mini-answer')).toBeVisible({ timeout: 60000 });
    const answerText = await firstTurn.locator('.chat-mini-answer p').first().innerText();
    expect(answerText.trim().length).toBeGreaterThan(20);
    await expect(firstTurn.locator('.chat-mini-answer')).toContainText('never your saved knowledge');
    await expect(firstTurn.locator('.citations-box')).toHaveCount(0);
    await expect(firstTurn.locator('.status-banner')).toHaveCount(0);

    // 4. Stop a long generation mid-stream, then Retry to completion.
    const longQuestion = 'Explain in great detail, with many examples, how ANANSI keeps data private.';
    await page.getByLabel('Your message').fill(longQuestion);
    await page.getByRole('button', { name: 'Send' }).click();
    const stopTurn = page.locator('.chat-turn').nth(1);
    await expect(stopTurn.locator('section[aria-label="Streaming answer"]')).toBeVisible();
    // Wait for real streamed content beyond the heading + waiting line
    // before stopping, so Stop cancels in-flight inference.
    await expect
      .poll(async () => (await stopTurn.innerText()).length - longQuestion.length, { timeout: 30000 })
      .toBeGreaterThan(120);
    await page.getByRole('button', { name: 'Stop' }).click();
    await expect(stopTurn).toContainText('Answer stopped before it finished. Nothing from the partial answer was kept.');
    await stopTurn.getByRole('button', { name: 'Retry' }).click();
    const retryTurn = page.locator('.chat-turn').nth(2);
    await expect(retryTurn.locator('.chat-mini-answer')).toBeVisible({ timeout: 60000 });

    // 5. A follow-up completes (bounded context path), then Save as note
    // stores the Mini answer labeled by provenance.
    await page.getByLabel('Your message').fill('And what is My knowledge for?');
    await page.getByRole('button', { name: 'Send' }).click();
    const followTurn = page.locator('.chat-turn').nth(3);
    await expect(followTurn.locator('.chat-mini-answer')).toBeVisible({ timeout: 60000 });
    await firstTurn.getByRole('button', { name: 'Save as note' }).click();
    await expect(page.getByText('Saved to My knowledge as a note.')).toBeVisible();
    await expect(firstTurn.getByRole('button', { name: 'Saved to My knowledge' })).toBeDisabled();
    const workspaceId = (await call('workspaces', 'list', {})).workspaces[0].id as string;
    const listed = await call('memories', 'list', { workspaceId, kind: 'note' });
    const noteId = listed.memories[0].id as string;
    const read = await call('memories', 'read', { workspaceId, id: noteId });
    expect(read.body as string).toContain('From ANANSI Mini (help answer, not workspace evidence)');

    // 6. My knowledge mode stays separate: with no AI set up it shows
    // the setup empty state and disables the composer; help still works.
    await page.getByRole('radio', { name: 'My knowledge', exact: true }).check();
    await expect(page.getByText('Chat needs a local AI model to answer from your knowledge.')).toBeVisible();
    await expect(page.getByLabel('Your message')).toBeDisabled();
    await page.getByRole('radio', { name: 'ANANSI help', exact: true }).check();
    await expect(page.getByLabel('Your message')).toBeEnabled();

    // 7. Restart: the conversation is gone (session-only), and Mini
    // answers again through a fresh engine owned by the new API.
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByRole('button', { name: 'Manage workspace' }).click();
    const reopenId = await page.locator('.workspace-id code').innerText();
    await stopApi();
    // The engine is owned by the API process: on Unix it must die with
    // its parent (parent-death signal), never linger as an orphan.
    // Windows teardown is the integrator's job-object item, so the
    // orphan check runs only where the mechanism exists.
    if (process.platform !== 'win32') {
      await expect
        .poll(() => spawnSync('pgrep', ['-f', 'llama-server -m'], { encoding: 'utf8' }).status, { timeout: 10000 })
        .toBe(1);
    }
    await startApi();
    await pairAndOpen(reopenId);
    await expect(page.getByRole('heading', { level: 1, name: 'Chat' })).toBeVisible();
    await expect(page.locator('.chat-turn')).toHaveCount(0);
    // The restarted backend verifies the assets before reporting
    // not-started; wait for the ready line (as in step 2) before
    // filling, so the fill never races the integrity check.
    await expect(page.getByText('ANANSI Mini is ready. Send a message to start it')).toBeVisible();
    await page.getByLabel('Your message').fill('Hello again.');
    await page.getByRole('button', { name: 'Send' }).click();
    const restartedTurn = page.locator('.chat-turn').nth(0);
    await expect(restartedTurn.locator('.chat-mini-answer')).toBeVisible({ timeout: 90000 });

    expect(external).toBe(0);
  } finally {
    if (child && child.exitCode === null) {
      const ended = new Promise((resolve) => child!.once('exit', resolve));
      child.kill();
      await ended;
    }
    fs.rmSync(root, { recursive: true, force: true });
  }
});
