import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CATALOGUE_PATH = path.join(ROOT, 'crates', 'core', 'src', 'operator_catalogue.json');

function readTree(dir, exts) {
  let out = '';
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out += readTree(full, exts);
    else if (exts.some((e) => entry.name.endsWith(e))) out += `\n${fs.readFileSync(full, 'utf8')}`;
  }
  return out;
}

test('operator catalogue: schema, statuses, sources, and version pin', () => {
  const catalogue = JSON.parse(fs.readFileSync(CATALOGUE_PATH, 'utf8'));
  assert.equal(typeof catalogue.version, 'number');
  assert.ok(Number.isInteger(catalogue.version) && catalogue.version >= 1, 'version is a positive integer');
  assert.ok(Array.isArray(catalogue.entries) && catalogue.entries.length >= 20, 'catalogue covers the feature surface');
  // The compiled Rust constant must match the catalogue version.
  const operatorRs = fs.readFileSync(path.join(ROOT, 'crates', 'core', 'src', 'operator.rs'), 'utf8');
  const match = operatorRs.match(/OPERATOR_CATALOGUE_VERSION:\s*u8\s*=\s*(\d+)/);
  assert.ok(match, 'Rust version constant exists');
  assert.equal(Number(match[1]), catalogue.version, 'Rust constant matches catalogue version');
  const ids = new Set();
  for (const entry of catalogue.entries) {
    assert.ok(entry.id && !ids.has(entry.id), `unique id: ${entry.id}`);
    ids.add(entry.id);
    assert.ok(entry.title && entry.title.trim(), `${entry.id}: title`);
    assert.ok(['implemented', 'setup-required', 'deferred'].includes(entry.status), `${entry.id}: status`);
    assert.ok(Array.isArray(entry.editions), `${entry.id}: editions array`);
    for (const edition of entry.editions) assert.ok(['desktop', 'browser'].includes(edition), `${entry.id}: edition ${edition}`);
    if (entry.status === 'deferred') assert.equal(entry.editions.length, 0, `${entry.id}: deferred entries list no edition`);
    else assert.ok(entry.editions.length >= 1, `${entry.id}: available in at least one edition`);
    assert.ok(entry.purpose && entry.purpose.length > 30, `${entry.id}: purpose`);
    assert.ok(Array.isArray(entry.labels), `${entry.id}: labels array`);
    assert.ok(entry.prerequisites && entry.prerequisites.length > 10, `${entry.id}: prerequisites`);
    assert.ok(Array.isArray(entry.operations), `${entry.id}: operations array`);
    assert.ok(entry.boundaries && entry.boundaries.privacy && entry.boundaries.cost && entry.boundaries.execution, `${entry.id}: boundaries`);
    assert.ok(entry.results && entry.results.length > 10, `${entry.id}: results`);
    assert.ok(entry.failures && entry.failures.length > 10, `${entry.id}: failures`);
    assert.ok(Array.isArray(entry.keywords) && entry.keywords.length >= 2, `${entry.id}: keywords`);
    assert.ok(Array.isArray(entry.sources) && entry.sources.length >= 1, `${entry.id}: sources`);
    for (const source of entry.sources) {
      assert.ok(fs.existsSync(path.join(ROOT, source)), `${entry.id}: source exists: ${source}`);
    }
    for (const op of entry.operations) {
      assert.ok(op.op && typeof op.op === 'string', `${entry.id}: operation name`);
      assert.ok(Array.isArray(op.args), `${entry.id}/${op.op}: args array`);
      assert.ok(['none', 'workspace', 'native-only'].includes(op.permission), `${entry.id}/${op.op}: permission`);
      assert.ok(['none', 'explicit-click', 'approval-card', 'paid-authorization'].includes(op.approval), `${entry.id}/${op.op}: approval`);
    }
  }
  // Deferred features are explicit: the catalogue must name the known
  // unavailable areas rather than omitting them.
  for (const id of ['big-brain', 'chatgpt-signin', 'code-execution', 'computer-scan', 'team-workspaces', 'ai-matrix']) {
    assert.ok(ids.has(id), `deferred entry present: ${id}`);
  }
});

test('operator catalogue: every operation exists in the contracts client surface', () => {
  const catalogue = JSON.parse(fs.readFileSync(CATALOGUE_PATH, 'utf8'));
  const client = fs.readFileSync(path.join(ROOT, 'packages', 'contracts', 'src', 'client.ts'), 'utf8');
  const vaultUi = fs.readFileSync(path.join(ROOT, 'packages', 'ui', 'src', 'Vault.tsx'), 'utf8');
  for (const entry of catalogue.entries) {
    for (const op of entry.operations) {
      if (op.op.startsWith('vault/')) {
        const command = op.op.slice('vault/'.length);
        assert.ok(vaultUi.includes(`callVault('${command}'`), `${entry.id}: vault command ${command} is used by the Vault UI`);
      } else {
        assert.ok(client.includes(`call('${op.op}'`), `${entry.id}: operation ${op.op} exists in the contracts client`);
      }
    }
  }
});

test('operator catalogue: every UI label appears verbatim in UI source', () => {
  const catalogue = JSON.parse(fs.readFileSync(CATALOGUE_PATH, 'utf8'));
  const ui = readTree(path.join(ROOT, 'packages', 'ui', 'src'), ['.tsx', '.ts']);
  for (const entry of catalogue.entries) {
    for (const label of entry.labels) {
      assert.ok(ui.includes(label), `${entry.id}: label appears verbatim in UI source: "${label}"`);
    }
  }
});
