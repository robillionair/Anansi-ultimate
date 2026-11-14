import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APPROVED_MODEL, APPROVED_RUNTIME } from '../scripts/mini-approved-pins.mjs';

// Drift guard: the packaging check's JS pins and the engine's compiled
// Rust pins are emitted in one generator run from the same verified
// archives. This test fails if either generated file is hand-edited out
// of step. It parses the GENERATED Rust file, whose format is fixed by
// scripts/generate-mini-approved-pins.mjs; it is not production logic.
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rust = fs.readFileSync(path.join(REPO_ROOT, 'crates', 'core', 'src', 'mini_approved.rs'), 'utf8');

function rustStr(name) {
  const match = rust.match(new RegExp(`${name}: &str =\\s*"([^"]+)"`));
  assert.ok(match, `missing Rust const ${name}`);
  return match[1];
}

function rustU64(name) {
  const match = rust.match(new RegExp(`${name}: u64 = (\\d+)`));
  assert.ok(match, `missing Rust const ${name}`);
  return Number(match[1]);
}

function rustFileSet(name) {
  const start = rust.indexOf(`pub const ${name}`);
  assert.ok(start >= 0, `missing Rust const ${name}`);
  const end = rust.indexOf('];', start);
  const block = rust.slice(start, end);
  const files = [];
  const entry = /file: "([^"]+)",\s*sha256: "([^"]+)",\s*bytes: (\d+)/g;
  let m;
  while ((m = entry.exec(block)) !== null) {
    files.push({ file: m[1], sha256: m[2], bytes: Number(m[3]) });
  }
  assert.ok(files.length > 0, `empty Rust file set ${name}`);
  return files;
}

test('approved pins: JS packaging pins match the compiled Rust pins exactly', () => {
  assert.equal(rustStr('APPROVED_MODEL_ID'), APPROVED_MODEL.id);
  assert.equal(rustStr('APPROVED_MODEL_REVISION'), APPROVED_MODEL.revision);
  assert.equal(rustStr('APPROVED_MODEL_FILE'), APPROVED_MODEL.file);
  assert.equal(rustStr('APPROVED_MODEL_SHA256'), APPROVED_MODEL.sha256);
  assert.equal(rustU64('APPROVED_MODEL_BYTES'), APPROVED_MODEL.bytes);
  assert.equal(rustStr('APPROVED_MODEL_LICENSE'), APPROVED_MODEL.license);
  assert.equal(rustStr('APPROVED_RUNTIME_NAME'), APPROVED_RUNTIME.name);
  assert.equal(rustStr('APPROVED_RUNTIME_BUILD'), APPROVED_RUNTIME.build);
  assert.equal(rustStr('APPROVED_RUNTIME_COMMIT'), APPROVED_RUNTIME.commit);
  assert.equal(rustStr('APPROVED_RUNTIME_LICENSE'), APPROVED_RUNTIME.license);
  assert.deepEqual(rustFileSet('APPROVED_RUNTIME_FILES_LINUX'), APPROVED_RUNTIME.platforms['linux-x64'].files);
  assert.deepEqual(rustFileSet('APPROVED_RUNTIME_FILES_WINDOWS'), APPROVED_RUNTIME.platforms['win-x64'].files);
});

test('approved pins: server binaries match the file sets on both platforms', () => {
  const fn = rust.match(/fn approved_server_binary[\s\S]*?if cfg!\(windows\) \{\s*"([^"]+)"\s*\} else \{\s*"([^"]+)"\s*\}/);
  assert.ok(fn, 'approved_server_binary shape changed; update the drift test with the generator');
  assert.equal(fn[1], APPROVED_RUNTIME.platforms['win-x64'].serverBinary);
  assert.equal(fn[2], APPROVED_RUNTIME.platforms['linux-x64'].serverBinary);
  for (const platform of ['linux-x64', 'win-x64']) {
    const set = APPROVED_RUNTIME.platforms[platform];
    assert.ok(set.files.some((f) => f.file === set.serverBinary), `${platform} file set omits its server binary`);
  }
});
