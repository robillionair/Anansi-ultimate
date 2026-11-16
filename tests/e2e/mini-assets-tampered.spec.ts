import { test, expect } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * MA-W01 at the UI level: replacement model bytes with a rewritten
 * adjacent manifest (self-consistent hashes, genuine provenance labels)
 * must be refused by the compiled approved release — Chat shows the
 * truthful unavailable state and general inference refuses, so the
 * replacement bytes are never executed. Requires ANANSI_MINI_ASSETS
 * pointing at real acquired assets (the tampered set is built from
 * hardlinks plus a garbage model file); skips without it.
 */
test('mini tampered assets: rewritten manifest is refused, chat stays unavailable', async ({ page }) => {
  test.setTimeout(180000);
  page.setDefaultTimeout(8000);
  const source = process.env.ANANSI_MINI_ASSETS;
  test.skip(!source, 'ANANSI_MINI_ASSETS is not set; run scripts/acquire-mini-assets.mjs first.');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'anansi-mini-tamper-'));
  const tampered = path.join(root, 'tampered-assets');
  fs.mkdirSync(tampered, { recursive: true });

  // Build the tampered set: every source file hardlinked (copy fallback
  // across devices), except the model file, which is replaced by garbage
  // bytes with the manifest rewritten to match them.
  const sourceManifest = fs.readFileSync(path.join(source!, 'mini-assets.json'), 'utf8');
  const manifest = JSON.parse(sourceManifest);
  const linkOrCopy = (from: string, to: string) => {
    try {
      fs.linkSync(from, to);
    } catch {
      fs.copyFileSync(from, to);
    }
  };
  const linkTree = (fromDir: string, toDir: string) => {
    for (const entry of fs.readdirSync(fromDir, { withFileTypes: true })) {
      const from = path.join(fromDir, entry.name);
      const to = path.join(toDir, entry.name);
      if (entry.isDirectory()) {
        fs.mkdirSync(to, { recursive: true });
        linkTree(from, to);
      } else if (entry.name !== manifest.model.file && entry.name !== 'mini-assets.json') {
        linkOrCopy(from, to);
      }
    }
  };
  linkTree(source!, tampered);
  const garbage = Buffer.from('unapproved replacement model bytes -- never executed');
  fs.writeFileSync(path.join(tampered, manifest.model.file), garbage);
  manifest.model.sha256 = createHash('sha256').update(garbage).digest('hex');
  manifest.model.bytes = garbage.length;
  fs.writeFileSync(path.join(tampered, 'mini-assets.json'), JSON.stringify(manifest, null, 2));
  // The mutable fixture manifest must never share the source inode.
  expect(fs.readFileSync(path.join(source!, 'mini-assets.json'), 'utf8')).toBe(sourceManifest);

  let child: ChildProcess | undefined;
  let pairing: { endpoint: string; token: string } = { endpoint: '', token: '' };
  let pairingFile = '';

  async function startApi() {
    child = spawn(
      path.resolve('target/debug/anansi-api' + (process.platform === 'win32' ? '.exe' : '')),
      ['--port', '0', '--pairing-root', path.join(root, 'pairing')],
      {
        windowsHide: true,
        env: {
          ...process.env,
          ANANSI_STORAGE_ROOT: path.join(root, 'storage'),
          ANANSI_MINI_ASSETS: tampered,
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

  async function call(group: string, operation: string, input: Record<string, unknown>) {
    const response = await fetch(pairing.endpoint + '/v1/' + group + '/' + operation, {
      method: 'POST',
      headers: {
        Origin: 'http://127.0.0.1:1420',
        Authorization: 'Bearer ' + pairing.token,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ contractVersion: 1, ...input }),
    });
    expect(response.ok).toBe(true);
    return response.json();
  }

  try {
    await startApi();

    // 1. The backend reports unavailable with the approved-release
    // reason before any UI is involved.
    const status = await call('ai', 'mini-status', {});
    expect(status.state).toBe('unavailable');
    expect(status.reason).toContain('does not match the approved release');

    // 2. Fresh onboarding, skip AI setup, land on Chat.
    await page.goto('/');
    await page.getByLabel('Local API address').fill(pairing.endpoint);
    await page.getByLabel('Session token').fill(pairing.token);
    await page.getByRole('button', { name: 'Connect to core' }).click();
    await expect(page.getByRole('button', { name: 'Refresh workspaces' })).toBeEnabled();
    await expect(page.getByRole('group', { name: 'What would you like to do?' })).toBeVisible();
    await page.getByRole('radio', { name: /Explore ANANSI/ }).check();
    await page.getByRole('button', { name: 'Continue to workspace' }).click();
    await page.getByLabel('New workspace name').fill('Mini Tamper');
    await page.getByRole('button', { name: 'Create workspace' }).click();
    await expect(page.getByRole('heading', { name: 'Review your privacy' })).toBeVisible();
    await page.getByLabel('I have reviewed these privacy limits').check();
    await page.getByRole('button', { name: 'Continue to AI setup' }).click();
    await expect(page.getByRole('heading', { name: 'Choose AI setup' })).toBeVisible();
    await page.getByRole('button', { name: 'Skip AI setup and enter ANANSI' }).click();

    // 3. Help mode shows the refusal. OP-W02 REPLACES the old
    // disabled-composer expectation here: the composer stays enabled
    // so read-only guidance works, while the tamper protection is
    // preserved — the backend refuses the start before any spawn on
    // the replacement bytes, so no message can start the engine and
    // no streaming answer ever appears.
    await expect(page.getByRole('heading', { level: 1, name: 'Chat' })).toBeVisible();
    await expect(page.getByRole('radio', { name: 'ANANSI help', exact: true })).toBeChecked();
    await expect(page.locator('.chat-empty').getByText('Mini model does not match the approved release.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Check again' })).toBeVisible();
    await expect(page.getByLabel('Your message')).toBeEnabled();
    await page.getByLabel('Your message').fill('What does Backups do?');
    await page.getByRole('button', { name: 'Send' }).click();
    await expect(page.getByRole('region', { name: 'ANANSI guidance answer' })).toContainText('Backups');
    await page.getByLabel('Your message').fill('Say hello.');
    await page.getByRole('button', { name: 'Send' }).click();
    await expect(page.locator('.chat-turn').last().getByRole('alert')).toContainText('does not match the approved release');
    await expect(page.getByLabel('Streaming answer')).toHaveCount(0);
    await expect(page.getByText('ANANSI Mini is ready. Send a message to start it')).toHaveCount(0);
  } finally {
    await stopApi();
    fs.rmSync(root, { recursive: true, force: true });
  }
});
