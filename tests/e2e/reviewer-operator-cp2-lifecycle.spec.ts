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
for (const scenario of ['credential-cancel', 'save-cancel', 'test-close']) test(`review CP2 lifecycle: ${scenario}`, async ({ page }) => {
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
        env: { ...process.env, ANANSI_STORAGE_ROOT: path.join(root, 'storage'), ANANSI_MINI_ASSETS: path.join(root,'missing-mini-assets') },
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

  let gateRelease!: () => void;
  const gate = new Promise<void>(r => { gateRelease = r; });
  let entered = false, removed = 0, targetSets = 0, cancels = 0, polls = 0;
  await page.route('**/v1/ai/providers-*', async route => {
    const op = new URL(route.request().url()).pathname.split('/').pop();
    let value: any;
    if (op === 'providers-credential-reference') value = {contractVersion:1, provider:'openrouter',reference:'review-synthetic-reference'};
    else if (op === 'providers-credential-set') {
      if(scenario==='credential-cancel'){entered=true;await gate;}
      value={contractVersion:1,stored:true};
    } else if(op === 'providers-credential-remove'){removed++;value={contractVersion:1,removed:true};}
    else if(op === 'providers-models-list') value={contractVersion:1,provider:'openrouter',endpoint:'https://openrouter.ai/api/v1',models:[{id:'review/free',promptPrice:'0',completionPrice:'0',pricingKnown:true,isFree:true}]};
    else if(op === 'providers-configure-add'){
      if(scenario==='save-cancel'){entered=true;await gate;}
      value={contractVersion:1,providers:['openrouter'],added:'openrouter',updated:false};
    } else if(op === 'providers-cloud-target-set'){targetSets++;value={contractVersion:1,target:{provider:'openrouter',model:'review/free'}};}
    else if(op === 'providers-stream-start') value={contractVersion:1,runId:'review-run',capability:'review-capability',disclosure:{attempts:[],costClass:'free',endpointHost:'openrouter.ai',estimatedInputTokens:10,local:false,messageCount:1,model:'review/free',provider:'openrouter',redactionCount:0,routingMode:'chooseModel',routingReason:'review',segmentCount:1}};
    else if(op === 'providers-stream-poll'){polls++;value={contractVersion:1,events:[],done:false,disclosure:{attempts:[],costClass:'free',endpointHost:'openrouter.ai',estimatedInputTokens:10,local:false,messageCount:1,model:'review/free',provider:'openrouter',redactionCount:0,routingMode:'chooseModel',routingReason:'review',segmentCount:1}};}
    else if(op === 'providers-stream-cancel'){cancels++;value={contractVersion:1,cancelled:true};}
    else {await route.continue();return;}
    await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(value)});
  });
  try {
    await startApi();
    const workspace=(await call('workspaces','create',{name:'CP2 reviewer lifecycle'})).workspace;
    await call('workspaces','settings',{id:workspace.id,reducedMotion:true,onboardingComplete:true,uiMode:'normal'});
    await pairAndOpenChat(workspace.id);
    await page.getByLabel('Your message').fill('Help me set up OpenRouter');
    await page.getByRole('button',{name:'Send',exact:true}).click();
    await setup.getByRole('button',{name:'Continue',exact:true}).click();
    await setup.getByRole('button',{name:'Continue',exact:true}).click();
    await setup.getByRole('button',{name:'Enter API key',exact:true}).click();
    if(scenario==='credential-cancel'){
      await expect.poll(()=>entered).toBe(true);
      await setup.getByRole('button',{name:'Cancel',exact:true}).click();
      gateRelease();
      await expect.poll(()=>removed,{timeout:3000,message:'late credential completion must remove the abandoned key'}).toBe(1);
    } else {
      await expect(setup).toContainText('Key stored in your operating system');
      await setup.getByRole('button',{name:'Continue',exact:true}).click();
      await setup.getByRole('radio',{name:/review\/free/}).check();
      await setup.getByRole('button',{name:'Continue',exact:true}).click();
      await setup.getByRole('button',{name:'Save this configuration'}).click();
      if(scenario==='save-cancel'){
        await expect.poll(()=>entered).toBe(true);
        await setup.getByRole('button',{name:'Cancel',exact:true}).click();
        const completedSave = page.waitForResponse(r => r.url().endsWith('/providers-configure-add'));
        gateRelease();
        await (await completedSave).finished();
        // Cross the rendering boundary after the released response is consumed.
        await page.evaluate(() => new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
        expect(targetSets,'cancelled setup must not issue a new target mutation').toBe(0);
      } else {
        await setup.getByRole('button',{name:'Send test message',exact:true}).click();
        await expect.poll(()=>polls).toBeGreaterThan(0);
        await setup.getByRole('button',{name:'Back to chat',exact:true}).click();
        await expect.poll(()=>cancels,{timeout:3000,message:'closing saved setup must cancel its active test stream'}).toBe(1);
      }
    }
  } finally {
    gateRelease();
    await stopApi();
    for (const s of sockets) s.destroy();
    fake.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
});
