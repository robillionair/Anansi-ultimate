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

// Fixture pins: small files, same shapes as the generated pins. The CLI
// path always uses the generated pins; these exercise the comparison
// logic. The approved set has TWO runtime files so omitted, duplicate,
// and extra entries are distinct from a merely empty manifest list.
function fixturePins(modelBytes, serverBytes, helperBytes = Buffer.from('fixture helper')) {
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
      platforms: {
        'win-x64': {
          serverBinary: 'server.exe',
          files: [
            { file: 'helper.dll', sha256: sha256(helperBytes), bytes: helperBytes.length },
            { file: 'server.exe', sha256: sha256(serverBytes), bytes: serverBytes.length },
          ],
        },
      },
    },
    serverBytes,
    helperBytes,
  };
}

function writeFixture(dir, { model, runtime, serverBytes, helperBytes }, mutate) {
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
      files: runtime.platforms['win-x64'].files.map((f) => ({ ...f })),
    },
  };
  fs.writeFileSync(path.join(dir, 'model.gguf'), modelBytes);
  fs.writeFileSync(path.join(dir, 'server.exe'), serverBytes);
  fs.writeFileSync(path.join(dir, 'helper.dll'), helperBytes);
  for (const notice of ['NOTICE.md', 'LICENSE-model-Apache-2.0', 'LICENSE-llama.cpp-MIT', 'LICENSE-LLVM-OpenMP']) {
    fs.writeFileSync(path.join(dir, 'notices', notice), 'notice');
  }
  if (mutate) mutate(dir, manifest, modelBytes);
  fs.writeFileSync(path.join(dir, 'mini-assets.json'), JSON.stringify(manifest));
  return [
    'mini-assets/mini-assets.json',
    'mini-assets/model.gguf',
    'mini-assets/helper.dll',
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

test('packaging check fails on an altered runtime hash in the manifest claims', () => {
  withTempDir((dir) => {
    const pins = fixturePins(Buffer.from('fixture model'), Buffer.from('fixture server'));
    const resources = writeFixture(dir, pins, (_d, manifest) => {
      // Disk bytes still match the approved pins; only the manifest's
      // claim is altered. The claims must equal the approved pins.
      manifest.runtime.files[0].sha256 = sha256(Buffer.from('someone elses bytes'));
    });
    const { ok, failures } = checkPackaging({ stagingDir: dir, resources, model: pins.model, runtime: pins.runtime });
    assert.equal(ok, false);
    assert.match(failures.join(' '), /do not match the approved release/);
  });
});

test('packaging check fails on an omitted runtime dependency in the manifest', () => {
  withTempDir((dir) => {
    const pins = fixturePins(Buffer.from('fixture model'), Buffer.from('fixture server'));
    const resources = writeFixture(dir, pins, (_d, manifest) => {
      manifest.runtime.files = manifest.runtime.files.filter((f) => f.file !== 'helper.dll');
    });
    const { ok, failures } = checkPackaging({ stagingDir: dir, resources, model: pins.model, runtime: pins.runtime });
    assert.equal(ok, false);
    assert.match(failures.join(' '), /do not match the approved release/);
  });
});

test('packaging check fails on a duplicate runtime entry masking an omission', () => {
  withTempDir((dir) => {
    const pins = fixturePins(Buffer.from('fixture model'), Buffer.from('fixture server'));
    const resources = writeFixture(dir, pins, (_d, manifest) => {
      // Same entry count as the approved set, but server.exe twice and
      // helper.dll omitted: the duplicate must not mask the omission.
      const server = manifest.runtime.files.find((f) => f.file === 'server.exe');
      manifest.runtime.files = [{ ...server }, { ...server }];
    });
    const { ok, failures } = checkPackaging({ stagingDir: dir, resources, model: pins.model, runtime: pins.runtime });
    assert.equal(ok, false);
    assert.match(failures.join(' '), /do not match the approved release/);
  });
});

test('packaging check fails on an extra runtime entry even when fully self-consistent', () => {
  withTempDir((dir) => {
    const pins = fixturePins(Buffer.from('fixture model'), Buffer.from('fixture server'));
    const evilBytes = Buffer.from('unapproved extra runtime');
    const resources = writeFixture(dir, pins, (d, manifest) => {
      manifest.runtime.files.push({ file: 'evil.dll', sha256: sha256(evilBytes), bytes: evilBytes.length });
      fs.writeFileSync(path.join(d, 'evil.dll'), evilBytes);
    });
    resources.push('mini-assets/evil.dll');
    const { ok, failures } = checkPackaging({ stagingDir: dir, resources, model: pins.model, runtime: pins.runtime });
    assert.equal(ok, false);
    assert.match(failures.join(' '), /do not match the approved release/);
  });
});
