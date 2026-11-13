import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { initSyntheticAnansiCatalog, verifyAnansiCatalogContract } from '../scripts/windows-release/launch-acceptance.mjs';
import { suggestInstalledChoice, suggestionExplanation } from '../packages/ui/src/LocalAiSetup.tsx';

// Independent review probes. Execute with node --import tsx --test.
// Synthetic data only; no runtime, inference, or credential access.
test('CA-W01: release catalog guard admits the new schema with local-AI columns', () => {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'anansi-choose-ai-review-'));
  const catalog=path.join(root,'workspaces.sqlite3');
  initSyntheticAnansiCatalog(catalog,{userVersion:11});
  assert.equal(verifyAnansiCatalogContract(catalog).ok,true,'previous schema control');
  const db=new DatabaseSync(catalog);
  try {
    db.exec(fs.readFileSync(new URL('../crates/core/migrations/0012_local_ai.sql',import.meta.url),'utf8'));
    db.exec('PRAGMA user_version=12');
  } finally { db.close(); }
  const result=verifyAnansiCatalogContract(catalog);
  assert.equal(result.ok,true,result.reason);
});

function insufficientScan() {
  const GiB=1024**3;
  return {
    hardware:{totalRamBytes:8*GiB,availableRamBytes:2*GiB,freeStorageBytes:50*GiB},
    runtimes:[{endpoint:'http://127.0.0.1:11434',status:'available',models:['qwen2.5:14b-instruct-q4_K_M']}],
    recommendations:[{modelTag:'qwen2.5:14b-instruct-q4_K_M',minimumRamBytes:14*GiB,fitLevel:'insufficient'}],
  };
}
test('CA-W02: known-insufficient installed model is not automatically recommended', () => {
  assert.equal(suggestInstalledChoice(insufficientScan()),null);
});
test('CA-W02: insufficient-memory explanation does not claim headroom', () => {
  const scan=insufficientScan();
  assert.doesNotMatch(suggestionExplanation(scan,{endpoint:scan.runtimes[0].endpoint,model:'qwen2.5:14b-instruct-q4_K_M'}),/leaving headroom/i);
});

test('CA-W01: release guard also admits the delivered schema 13 with ui_mode', () => {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'anansi-normal-schema13-review-'));
  const catalog=path.join(root,'workspaces.sqlite3');
  initSyntheticAnansiCatalog(catalog,{userVersion:11});
  assert.equal(verifyAnansiCatalogContract(catalog).ok,true);
  const db=new DatabaseSync(catalog);
  try {
    for(const file of ['0012_local_ai.sql','0013_ui_mode.sql']) {
      db.exec(fs.readFileSync(new URL('../crates/core/migrations/'+file,import.meta.url),'utf8'));
    }
    db.exec('PRAGMA user_version=13');
  } finally { db.close(); }
  const result=verifyAnansiCatalogContract(catalog);
  assert.equal(result.ok,true,result.reason);
});
