import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { MiniSetup } from '../src/MiniSetup.tsx';
import {
  defaultPermissions,
  explainVerdict,
  policyAllows,
  recommendTier,
  setPermission,
} from '../src/mini-gatekeeper.ts';

const GB = 1024 ** 3;

test('tier recommendation is deterministic by RAM/CPU', () => {
  assert.equal(recommendTier({ totalRamBytes: 8 * GB, logicalCpuCores: 4 }).tier, 'mini');
  assert.equal(recommendTier({ totalRamBytes: 16 * GB, logicalCpuCores: 8 }).tier, 'bigger');
  assert.equal(recommendTier({ totalRamBytes: 32 * GB, logicalCpuCores: 8 }).tier, 'ultimate');
  assert.equal(recommendTier({ totalRamBytes: 16 * GB, logicalCpuCores: 2 }).tier, 'mini');
});

test('too-small and unknown hardware degrade gracefully', () => {
  const small = recommendTier({ totalRamBytes: 2 * GB, logicalCpuCores: 2 });
  assert.equal(small.tier, 'too-small');
  assert.match(small.plain, /still works/);
  assert.equal(recommendTier({ totalRamBytes: 0, logicalCpuCores: 0 }).tier, 'unknown');
});

test('permissions default deny and are revocable', () => {
  let grants = defaultPermissions();
  assert.ok(grants.every((g) => g.state === 'denied'));
  assert.equal(policyAllows(grants, 'files', 'low').allowed, false);
  grants = setPermission(grants, 'files', 'granted');
  assert.equal(policyAllows(grants, 'files', 'low').allowed, true);
  grants = setPermission(grants, 'files', 'denied');
  assert.equal(policyAllows(grants, 'files', 'low').allowed, false);
});

test('high blast always asks, permission or not', () => {
  const grants = setPermission(defaultPermissions(), 'computer', 'granted');
  const result = policyAllows(grants, 'computer', 'high');
  assert.equal(result.allowed, false);
  assert.match(result.reason, /always ask/);
});

test('Mini explains, policy decides: amber cannot be waved through', () => {
  const text = explainVerdict({ status: 'amber', plain: '1 thing did not pass.' });
  assert.match(text, /cannot wave this through/);
  assert.match(explainVerdict({ status: 'pass', plain: 'all checks passed.' }), /rules decided/);
});

test('setup conversation renders greeting, tier, demo label', () => {
  const html = renderToStaticMarkup(<MiniSetup />);
  assert.match(html, /Hi, I&#x27;m Mini|Hi, I'm Mini/);
  assert.match(html, /Demo hardware/);
  assert.match(html, /Nothing is downloaded/);
});
