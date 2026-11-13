import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { initSyntheticAnansiCatalog, verifyAnansiCatalogContract } from '../../scripts/windows-release/launch-acceptance.mjs';

// Release-guard version/column matrix (CA-W01). Standalone:
// node --test tests/windows-release/catalog-contract-versions.test.mjs
// Synthetic catalogs only; the actual migration files are applied,
// never hand-written schema. The independent reviewer probes in
// tests/reviewer-choose-ai-acceptance.test.mjs remain authoritative
// for the admit-12/admit-13 cases; this file adds the refusal side.

function catalogWith(migrations, userVersion) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'anansi-catalog-contract-'));
  const catalog = path.join(root, 'workspaces.sqlite3');
  initSyntheticAnansiCatalog(catalog, { userVersion: 11 });
  const db = new DatabaseSync(catalog);
  try {
    for (const file of migrations) {
      db.exec(fs.readFileSync(new URL('../../crates/core/migrations/' + file, import.meta.url), 'utf8'));
    }
    db.exec(`PRAGMA user_version=${userVersion}`);
  } finally {
    db.close();
  }
  return { root, catalog };
}

test('v11 control is admitted', () => {
  const { root, catalog } = catalogWith([], 11);
  try {
    assert.equal(verifyAnansiCatalogContract(catalog).ok, true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('v12 with the actual 0012 migration is admitted', () => {
  const { root, catalog } = catalogWith(['0012_local_ai.sql'], 12);
  try {
    assert.equal(verifyAnansiCatalogContract(catalog).ok, true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('v13 with the actual 0012+0013 migrations is admitted', () => {
  const { root, catalog } = catalogWith(['0012_local_ai.sql', '0013_ui_mode.sql'], 13);
  try {
    assert.equal(verifyAnansiCatalogContract(catalog).ok, true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('unsupported version 14 is refused', () => {
  const { root, catalog } = catalogWith(['0012_local_ai.sql', '0013_ui_mode.sql'], 14);
  try {
    const result = verifyAnansiCatalogContract(catalog);
    assert.equal(result.ok, false);
    assert.match(result.reason, /unsupported schema version/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('version 13 without the ui_mode column is refused as malformed', () => {
  const { root, catalog } = catalogWith(['0012_local_ai.sql'], 13);
  try {
    const result = verifyAnansiCatalogContract(catalog);
    assert.equal(result.ok, false);
    assert.match(result.reason, /ui_mode/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('version 12 without the local-AI columns is refused as malformed', () => {
  const { root, catalog } = catalogWith([], 12);
  try {
    const result = verifyAnansiCatalogContract(catalog);
    assert.equal(result.ok, false);
    assert.match(result.reason, /local_ai_endpoint/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
