import { test, expect } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * Normal-mode journey (Checkpoint 1, AC-U1..U12): the simple
 * interface end to end over synthetic data only — fresh start,
 * Choose AI with a fake loopback runtime, grounded chat with a
 * real follow-up context, Stop/Retry, Save as note, document
 * import found in My knowledge, a guided Create task, restart
 * with the session-only conversation policy, and mode
 * preservation. The model is a loopback fake speaking the
 * Ollama /api/generate NDJSON contract plus model-list
 * endpoints; it records every generation prompt so the test can
 * prove the follow-up context reached the model. No real model,
 * no network, no credentials.
 */
test('normal journey: choose AI, grounded chat, knowledge, create, restart', async ({ page }) => {
  test.setTimeout(300000);
  page.setDefaultTimeout(8000);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'anansi-normal-journey-'));
  let child: ChildProcess | undefined;
  let pairing: { endpoint: string; token: string } = { endpoint: '', token: '' };
  let pairingFile = '';

  // --- fake runtime: model lists + generation, every prompt recorded ---
  let fakeMode: 'answer' | 'hold' = 'answer';
  const gate: { release: (() => void) | null } = { release: null };
  let fakeHits = 0;
  const generationPrompts: string[] = [];
  const modelListHits: string[] = [];
  const fake = http.createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/v1/models') {
      modelListHits.push('GET /v1/models');
      const body = JSON.stringify({ data: [{ id: 'fake-chat:test' }] });
      res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) });
      res.end(body);
      return;
    }
    if (req.method === 'GET' && req.url === '/api/tags') {
      modelListHits.push('GET /api/tags');
      const body = JSON.stringify({ models: [{ name: 'fake-chat:test' }] });
      res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) });
      res.end(body);
      return;
    }
    if (req.method !== 'POST' || req.url !== '/api/generate') {
      res.writeHead(404).end();
      return;
    }
    fakeHits += 1;
    res.on('error', () => {});
    let body = '';
    req.on('data', (c) => {
      body += c;
    });
    req.on('end', async () => {
      try {
        generationPrompts.push(String(JSON.parse(body).prompt ?? ''));
      } catch {
        generationPrompts.push(body);
      }
      if (fakeMode === 'hold') {
        await new Promise<void>((resolve) => {
          gate.release = resolve;
        });
      }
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
        // Mini assets are deliberately absent in this spec: the journey
        // must show the truthful unavailable state, never a ready
        // promise, and must not depend on the ambient ANANSI_MINI_ASSETS.
        env: {
          ...process.env,
          ANANSI_STORAGE_ROOT: path.join(root, 'storage'),
          ANANSI_MINI_ASSETS: path.join(root, 'mini-absent'),
        },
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

  // Host-independent discovery fixture (journey follow-up): the
  // first inspection — no custom endpoints — is answered with an
  // empty scan, so the manual-setup empty state is asserted against
  // a controlled fixture instead of whatever runtimes the host
  // happens to have installed (a host with Ollama models shows
  // "Installed models" instead, which failed this spec on Windows
  // without any product change). Any inspection naming an explicit
  // address — the fake runtime below, and the later connection
  // check — passes through to the real backend and the real,
  // unchanged detector.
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

    // 1. Fresh start: onboarding, workspace creation, privacy review.
    await pairAndOpen();
    await expect(page.getByRole('group', { name: 'What would you like to do?' })).toBeVisible();
    await page.getByRole('radio', { name: /Explore ANANSI/ }).check();
    await page.getByRole('button', { name: 'Continue to workspace' }).click();
    await page.getByLabel('New workspace name').fill('Normal Journey');
    await page.getByRole('button', { name: 'Create workspace' }).click();
    await expect(page.getByRole('heading', { name: 'Review your privacy' })).toBeVisible();
    await page.getByLabel('I have reviewed these privacy limits').check();
    await page.getByRole('button', { name: 'Continue to AI setup' }).click();
    await expect(page.getByRole('heading', { name: 'Choose AI setup' })).toBeVisible();

    // 2. Choose AI: the fake runtime's installed model is detected
    // and saved — no hardcoded default anywhere on the path.
    await page.getByRole('button', { name: 'Set up local AI' }).click();
    await page.getByRole('button', { name: 'Inspect this computer' }).click();
    await expect(page.getByRole('heading', { name: 'Set up a local runtime manually' })).toBeVisible();
    await page.getByLabel('Check another local runtime address (optional)').fill(fakeUrl);
    await page.getByRole('button', { name: 'Add and inspect again' }).click();
    const modelGroup = page.getByRole('radiogroup', { name: `Models on ${fakeUrl}` });
    await expect(modelGroup.getByText('fake-chat:test')).toBeVisible();
    await modelGroup.getByText('fake-chat:test').click();
    await page.getByRole('button', { name: 'Check connection' }).click();
    await expect(page.getByText(/No question was sent/)).toBeVisible();
    const saveButton = page.getByRole('button', { name: 'Save local AI setup' });
    await expect(saveButton).toBeEnabled();
    await saveButton.click();
    await expect(page.getByText(/Local AI saved: fake-chat:test/)).toBeVisible();
    await page.getByRole('button', { name: 'Enter ANANSI' }).click();

    // 3. Normal mode is the default landing: Chat, with exactly the
    // five simple navigation entries and no Advanced tools listed.
    await expect(page.getByRole('heading', { level: 1, name: 'Chat' })).toBeVisible();
    const nav = page.getByRole('navigation', { name: 'Main navigation' });
    await expect(nav.getByRole('button', { name: 'Chat', exact: true })).toBeVisible();
    await expect(nav.getByRole('button', { name: 'My knowledge', exact: true })).toBeVisible();
    await expect(nav.getByRole('button', { name: 'Create', exact: true })).toBeVisible();
    await expect(nav.getByRole('button', { name: 'Projects', exact: true })).toBeVisible();
    await expect(nav.getByRole('button', { name: 'Settings', exact: true })).toBeVisible();
    await expect(nav.getByRole('button', { name: 'Ask ANANSI' })).toHaveCount(0);
    await expect(nav.getByRole('button', { name: 'Dashboard' })).toHaveCount(0);
    await expect(nav.getByRole('button', { name: 'Ideas & Product Forge' })).toHaveCount(0);
    // Chat defaults to ANANSI help; the knowledge assertions below
    // switch to My knowledge mode first. Mini assets are absent in this
    // spec, so help mode must show the truthful unavailable state —
    // never the ready line. OP-W02 REPLACES the old disabled-composer
    // expectation here: the composer stays enabled so read-only
    // guidance works, while the zero-inference guarantee is
    // preserved — the guidance answer comes from the built-in guide,
    // and a general question is refused by the backend before any
    // spawn (no generation call reaches the fake runtime).
    await expect(page.getByRole('radio', { name: 'ANANSI help', exact: true })).toBeChecked();
    await expect(page.locator('.chat-empty').getByText('ANANSI Mini is not installed on this computer.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Check again' })).toBeVisible();
    await expect(page.getByLabel('Your message')).toBeEnabled();
    await page.getByLabel('Your message').fill('What does Backups do?');
    await page.getByRole('button', { name: 'Send' }).click();
    await expect(page.getByRole('region', { name: 'ANANSI guidance answer' })).toContainText('Backups');
    await page.getByLabel('Your message').fill('Say hello.');
    await page.getByRole('button', { name: 'Send' }).click();
    await expect(page.locator('.chat-turn').last().getByRole('alert')).toContainText('ANANSI Mini is not installed on this computer.');
    expect(fakeHits).toBe(0);
    await page.getByRole('radio', { name: 'My knowledge', exact: true }).check();
    await expect(page.getByText('Using fake-chat:test — on this computer')).toBeVisible();
    await expect(page.getByText('qwen2.5:0.5b')).toHaveCount(0);

    // 4. No evidence yet: an honest insufficient-evidence answer and
    // no generation call at all.
    await page.getByLabel('Your message').fill('What does the quokka charter store records in?');
    await page.getByRole('button', { name: 'Send' }).click();
    await expect(page.locator('.status-banner.status-insufficientEvidence')).toBeVisible();
    expect(fakeHits).toBe(0);

    // 5. Add a document through My knowledge, then find it there.
    await page.getByRole('button', { name: 'My knowledge', exact: true }).click();
    await expect(page.getByText('No documents yet.')).toBeVisible();
    await page.getByRole('button', { name: 'Add a document' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Documents' })).toBeVisible();
    const txt = path.join(root, 'charter.txt');
    fs.writeFileSync(txt, '# Charter\nThe quokka charter stores records in SQLite with FTS5 for local-first search.\n');
    await page.locator('#document-file').setInputFiles(txt);
    await page.getByRole('button', { name: 'Import document', exact: true }).click();
    await expect(page.getByRole('button', { name: 'charter.txt' })).toBeVisible();
    await page.getByRole('button', { name: 'My knowledge', exact: true }).click();
    await expect(page.getByText('charter.txt')).toBeVisible();

    // 6. Leaving Chat discarded the earlier turn (session-only
    // policy). Grounded question: the fake answers, cited.
    await page.getByRole('button', { name: 'Chat', exact: true }).click();
    await expect(page.locator('.chat-turn')).toHaveCount(0);
    await expect(page.locator('.chat-empty').getByText('ANANSI Mini is not installed on this computer.')).toBeVisible();
    await page.getByRole('radio', { name: 'My knowledge', exact: true }).check();
    await page.getByLabel('Your message').fill('What does the quokka charter store records in?');
    await page.getByRole('button', { name: 'Send' }).click();
    const firstTurn = page.locator('.chat-turn').nth(0);
    await expect(firstTurn.locator('.status-banner.status-answered')).toBeVisible();
    await expect(firstTurn.locator('.answer-text')).toContainText('SQLite with FTS5');
    await expect(firstTurn.locator('.citation-title').first()).toContainText('charter.txt');
    expect(fakeHits).toBe(1);
    expect(generationPrompts[0]).not.toContain('Earlier in this conversation');

    // 7. Follow-up: the previous turn reaches the model as bounded
    // conversation context (not evidence), and citations still come
    // from evidence only.
    await page.getByLabel('Your message').fill('Why does the quokka charter use SQLite with FTS5 for local-first search?');
    await page.getByRole('button', { name: 'Send' }).click();
    const secondTurn = page.locator('.chat-turn').nth(1);
    await expect(secondTurn.locator('.status-banner.status-answered')).toBeVisible();
    await expect(secondTurn.locator('.citation-title').first()).toContainText('charter.txt');
    expect(fakeHits).toBe(2);
    expect(generationPrompts[1]).toContain('Earlier in this conversation (not evidence; do not cite):');
    expect(generationPrompts[1]).toContain('What does the quokka charter store records in?');
    expect(generationPrompts[1]).toContain('SQLite with FTS5');

    // 8. Stop a held generation: the stopped attempt stays visible,
    // nothing late appears after release, and Retry answers.
    fakeMode = 'hold';
    await page.getByLabel('Your message').fill('What else does the charter say?');
    await page.getByRole('button', { name: 'Send' }).click();
    await expect(page.getByRole('button', { name: 'Stop' })).toBeVisible();
    // Wait until the fake is actually holding a generation
    // request, so Stop cancels in-flight inference rather than
    // racing retrieval (which can cancel before any generation
    // request arrives). Polls the gate the fake arms; no sleep.
    await expect.poll(() => gate.release !== null).toBe(true);
    await page.getByRole('button', { name: 'Stop' }).click();
    const thirdTurn = page.locator('.chat-turn').nth(2);
    await expect(thirdTurn).toContainText('Answer stopped before it finished. Nothing from the partial answer was kept.');
    expect(fakeHits).toBe(3);
    gate.release?.();
    await page.waitForTimeout(500);
    await expect(thirdTurn.locator('.status-banner.status-answered')).toHaveCount(0);
    fakeMode = 'answer';
    await thirdTurn.getByRole('button', { name: 'Retry' }).click();
    const retryTurn = page.locator('.chat-turn').nth(3);
    await expect(retryTurn.locator('.status-banner.status-answered')).toBeVisible();
    await expect(retryTurn.locator('.answer-text')).toContainText('SQLite with FTS5');
    expect(fakeHits).toBe(4);

    // 9. Save as note: the answer becomes a note in My knowledge.
    await firstTurn.getByRole('button', { name: 'Save as note' }).click();
    await expect(page.getByText('Saved to My knowledge as a note.')).toBeVisible();
    await expect(firstTurn.getByRole('button', { name: 'Saved to My knowledge' })).toBeDisabled();
    await page.getByRole('button', { name: 'My knowledge', exact: true }).click();
    await expect(page.getByText('What does the quokka charter store records in?')).toBeVisible();

    // 10. Create: plain-language task, provider prerequisite
    // explained, explicit project creation, landing on the Ideas
    // section with the project open. No provider work runs.
    await page.getByRole('button', { name: 'Create', exact: true }).click();
    await expect(page.getByRole('button', { name: /Develop an idea/ })).toBeVisible();
    await page.getByRole('button', { name: /Develop an idea/ }).click();
    await expect(page.getByText('This task needs a connected AI provider.')).toBeVisible();
    await expect(page.getByText('No projects yet. Create one to continue.')).toBeVisible();
    await page.getByLabel('Or create a project').fill('Quokka Chat Project');
    await page.getByRole('button', { name: 'Create project and continue' }).click();
    await expect(page.getByRole('heading', { name: 'Your projects', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /Quokka Chat Project/ }).first()).toBeVisible();
    await expect(page.locator('#project-ideas-heading')).toBeVisible();
    expect(fakeHits).toBe(4);

    // 11. Restart: the conversation is gone (session-only policy),
    // the saved note, the document, the project, the AI choice, and
    // Normal mode all survive.
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByRole('button', { name: 'Manage workspace' }).click();
    const workspaceId = await page.locator('.workspace-id code').innerText();
    await stopApi();
    await startApi();
    await pairAndOpen(workspaceId);
    await expect(page.getByRole('heading', { level: 1, name: 'Chat' })).toBeVisible();
    await expect(page.locator('.chat-turn')).toHaveCount(0);
    await expect(page.locator('.chat-empty').getByText('ANANSI Mini is not installed on this computer.')).toBeVisible();
    await page.getByRole('radio', { name: 'My knowledge', exact: true }).check();
    await expect(page.getByText('Using fake-chat:test — on this computer')).toBeVisible();
    await expect(nav.getByRole('button', { name: 'Ask ANANSI' })).toHaveCount(0);
    await page.getByRole('button', { name: 'My knowledge', exact: true }).click();
    await expect(page.getByText('What does the quokka charter store records in?')).toBeVisible();
    await expect(page.getByText('charter.txt')).toBeVisible();
    await page.getByRole('button', { name: 'Projects', exact: true }).click();
    await expect(page.getByRole('button', { name: /Quokka Chat Project/ }).first()).toBeVisible();

    expect(external).toBe(0);
    expect(modelListHits.length).toBeGreaterThan(0);
    await page.screenshot({ path: 'test-results/browser-normal-journey.png', fullPage: true });
  } finally {
    gate.release?.();
    fake.close();
    await stopApi();
    fs.rmSync(root, { recursive: true, force: true });
  }
});
