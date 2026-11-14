import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { checkPackaging } from '../scripts/check-mini-packaging.mjs';

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

// Fixture pins: small files, same shapes as the real constants. The CLI
// path always uses the real pins; these exercise the comparison logic.
function fixturePins(modelBytes, serverBytes) {
  return {
    model: {
      id: 'Fixture/Model',
      revision: 'fixture-rev',
      file: 'model.gguf',
      sha256: sha256(modelBytes),
      bytes: modelBytes.length,
      license: 'Apache-2.0',
    },
    runtime: {
      name: 'fixture-runtime',
      build: 'b0',
      commit: 'fixture',
      license: 'MIT',
      platforms: { 'win-x64': { serverBinary: 'server.exe' } },
    },
    serverBytes,
  };
}

function writeFixture(dir, { model, runtime, serverBytes }, mutate) {
  fs.mkdirSync(path.join(dir, 'notices'), { recursive: true });
  const modelBytes = Buffer.from('fixture model');
  const manifest = {
    version: 1,
    // Copy: mutations in a test must not leak into the pins object.
    model: { ...model },
    runtime: {
      name: runtime.name,
      build: runtime.build,
      commit: runtime.commit,
      license: runtime.license,
      serverBinary: 'server.exe',
      files: [{ file: 'server.exe', sha256: sha256(serverBytes), bytes: serverBytes.length }],
    },
  };
  fs.writeFileSync(path.join(dir, 'model.gguf'), modelBytes);
  fs.writeFileSync(path.join(dir, 'server.exe'), serverBytes);
  for (const notice of ['NOTICE.md', 'LICENSE-model-Apache-2.0', 'LICENSE-llama.cpp-MIT', 'LICENSE-LLVM-OpenMP']) {
    fs.writeFileSync(path.join(dir, 'notices', notice), 'notice');
  }
  if (mutate) mutate(dir, manifest, modelBytes);
  fs.writeFileSync(path.join(dir, 'mini-assets.json'), JSON.stringify(manifest));
  return [
    'mini-assets/mini-assets.json',
    'mini-assets/model.gguf',
    'mini-assets/server.exe',
    'mini-assets/notices/NOTICE.md',
    'mini-assets/notices/LICENSE-model-Apache-2.0',
    'mini-assets/notices/LICENSE-llama.cpp-MIT',
    'mini-assets/notices/LICENSE-LLVM-OpenMP',
  ];
}

function withTempDir(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'anansi-mini-packaging-'));
  try {
    return fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('packaging check passes a complete staged set', () => {
  withTempDir((dir) => {
    const pins = fixturePins(Buffer.from('fixture model'), Buffer.from('fixture server'));
    const resources = writeFixture(dir, pins);
    const { ok, failures } = checkPackaging({ stagingDir: dir, resources, model: pins.model, runtime: pins.runtime });
    assert.equal(ok, true, failures.join('; '));
  });
});

test('packaging check fails on a missing staged file', () => {
  withTempDir((dir) => {
    const pins = fixturePins(Buffer.from('fixture model'), Buffer.from('fixture server'));
    const resources = writeFixture(dir, pins);
    fs.rmSync(path.join(dir, 'server.exe'));
    const { ok, failures } = checkPackaging({ stagingDir: dir, resources, model: pins.model, runtime: pins.runtime });
    assert.equal(ok, false);
    assert.match(failures.join(' '), /missing/);
  });
});

test('packaging check fails on tampered staged bytes', () => {
  withTempDir((dir) => {
    const pins = fixturePins(Buffer.from('fixture model'), Buffer.from('fixture server'));
    const resources = writeFixture(dir, pins);
    fs.writeFileSync(path.join(dir, 'model.gguf'), 'fixture modeX');
    const { ok, failures } = checkPackaging({ stagingDir: dir, resources, model: pins.model, runtime: pins.runtime });
    assert.equal(ok, false);
    assert.match(failures.join(' '), /SHA-256 mismatch/);
  });
});

test('packaging check fails when the manifest claims an unpinned model', () => {
  withTempDir((dir) => {
    const pins = fixturePins(Buffer.from('fixture model'), Buffer.from('fixture server'));
    const resources = writeFixture(dir, pins, (_d, manifest) => {
      manifest.model.revision = 'someone-elses-revision';
    });
    const { ok } = checkPackaging({ stagingDir: dir, resources, model: pins.model, runtime: pins.runtime });
    assert.equal(ok, false);
  });
});

test('packaging check fails on a resource list that omits a pinned asset', () => {
  withTempDir((dir) => {
    const pins = fixturePins(Buffer.from('fixture model'), Buffer.from('fixture server'));
    const resources = writeFixture(dir, pins).filter((r) => r !== 'mini-assets/server.exe');
    const { ok, failures } = checkPackaging({ stagingDir: dir, resources, model: pins.model, runtime: pins.runtime });
    assert.equal(ok, false);
    assert.match(failures.join(' '), /not listed/);
  });
});

test('packaging check fails on an extra file in the staging directory', () => {
  withTempDir((dir) => {
    const pins = fixturePins(Buffer.from('fixture model'), Buffer.from('fixture server'));
    const resources = writeFixture(dir, pins);
    fs.writeFileSync(path.join(dir, 'stale-old-server.exe'), 'stale');
    const { ok, failures } = checkPackaging({ stagingDir: dir, resources, model: pins.model, runtime: pins.runtime });
    assert.equal(ok, false);
    assert.match(failures.join(' '), /unexpected file/);
  });
});

test('packaging check fails when the staging directory holds no manifest', () => {
  withTempDir((dir) => {
    const pins = fixturePins(Buffer.from('fixture model'), Buffer.from('fixture server'));
    const { ok, failures } = checkPackaging({ stagingDir: dir, resources: ['mini-assets/mini-assets.json'], model: pins.model, runtime: pins.runtime });
    assert.equal(ok, false);
    assert.match(failures.join(' '), /manifest is missing/);
  });
});
