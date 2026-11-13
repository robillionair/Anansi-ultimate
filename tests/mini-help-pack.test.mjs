import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const packPath = path.join(root, 'crates/core/src/mini_help_pack.json');
const navigationPath = path.join(root, 'packages/ui/src/Navigation.tsx');

// Pack keys that name a capability rather than a navigation view. Any new
// extra must be justified here, not added silently.
const DOCUMENTED_EXTRAS = new Set(['larp', 'privacy']);

function shippedViews() {
  const source = fs.readFileSync(navigationPath, 'utf8');
  const match = source.match(/export type View = ([^;]+);/);
  assert.ok(match, 'Navigation.tsx View union not found');
  return new Set([...match[1].matchAll(/'([^']+)'/g)].map((m) => m[1]));
}

test('help pack v1 is well-formed with unique keys', () => {
  const pack = JSON.parse(fs.readFileSync(packPath, 'utf8'));
  assert.equal(pack.version, 1);
  assert.ok(pack.persona.includes('ANANSI Mini'));
  assert.ok(pack.entries.length >= 10);
  const keys = new Set();
  for (const entry of pack.entries) {
    assert.ok(entry.key.length > 0);
    assert.ok(entry.title.length > 0);
    assert.ok(entry.body.length > 0);
    assert.ok(!keys.has(entry.key), `duplicate help pack key: ${entry.key}`);
    keys.add(entry.key);
  }
});

test('every help pack key maps to a shipped view or a documented extra', () => {
  const pack = JSON.parse(fs.readFileSync(packPath, 'utf8'));
  const views = shippedViews();
  for (const entry of pack.entries) {
    assert.ok(
      views.has(entry.key) || DOCUMENTED_EXTRAS.has(entry.key),
      `help pack key has no shipped capability: ${entry.key}`,
    );
  }
});

test('help pack carries the spike-eval guardrails', () => {
  const pack = JSON.parse(fs.readFileSync(packPath, 'utf8'));
  const text = `${pack.persona}\n${pack.entries.map((e) => e.body).join('\n')}`;
  assert.ok(text.includes('no user-to-user chat'));
  assert.ok(text.includes('appears under an answer in Chat'));
  assert.ok(text.includes('open Settings, then AI setup'));
  assert.ok(text.includes('Exporting a backup does not create a new workspace'));
  assert.ok(text.includes('never typed into chat'));
});
