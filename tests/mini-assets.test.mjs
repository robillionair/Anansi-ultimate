import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import {
  MODEL,
  RUNTIME,
  buildManifest,
  selectRuntimeFiles,
  sha256File,
} from '../scripts/acquire-mini-assets.mjs';

test('mini pins are complete and revision-locked', () => {
  assert.match(MODEL.sha256, /^[0-9a-f]{64}$/);
  assert.ok(MODEL.bytes > 0);
  assert.ok(MODEL.url.includes(MODEL.revision));
  assert.ok(MODEL.url.startsWith('https://'));
  assert.match(MODEL.licenseSha256, /^[0-9a-f]{64}$/);
  assert.match(RUNTIME.licenseSha256, /^[0-9a-f]{64}$/);
  for (const [platform, spec] of Object.entries(RUNTIME.platforms)) {
    assert.match(spec.sha256, /^[0-9a-f]{64}$/, platform);
    assert.ok(spec.bytes > 0, platform);
    assert.ok(spec.url.includes(RUNTIME.build), platform);
    assert.ok(spec.url.startsWith('https://'), platform);
    assert.ok(spec.serverBinary.length > 0, platform);
  }
  assert.deepEqual(Object.keys(RUNTIME.platforms).sort(), ['linux-x64', 'win-x64']);
});

test('runtime selection ships the server and its libraries only', () => {
  const entries = [
    'llama-server',
    'libllama.so.1',
    'libggml-base.so.1.0.0',
    'llama-cli',
    'llama-bench',
    'llama-tokenize',
    'LICENSE',
    'README.md',
  ];
  assert.deepEqual(
    selectRuntimeFiles(entries, 'llama-server').sort(),
    ['libggml-base.so.1.0.0', 'libllama.so.1', 'llama-server'].sort(),
  );
  const windows = [
    'llama-server.exe',
    'llama-server-impl.dll',
    'ggml-base.dll',
    'libomp.dll',
    'llama-cli.exe',
    'LICENSE-LLVM-OpenMP',
  ];
  assert.deepEqual(
    selectRuntimeFiles(windows, 'llama-server.exe').sort(),
    ['ggml-base.dll', 'libomp.dll', 'llama-server-impl.dll', 'llama-server.exe'].sort(),
  );
});

test('sha256File matches the hash of known content', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'anansi-mini-hash-'));
  try {
    const file = path.join(dir, 'sample.bin');
    fs.writeFileSync(file, Buffer.from('mini-bytes'));
    const expected = createHash('sha256').update(Buffer.from('mini-bytes')).digest('hex');
    assert.equal(sha256File(file), expected);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('buildManifest writes the exact schema the engine verifies', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'anansi-mini-manifest-'));
  try {
    fs.writeFileSync(path.join(dir, 'llama-server'), 'server-bytes');
    fs.writeFileSync(path.join(dir, 'libllama.so.1'), 'lib-bytes');
    const manifest = buildManifest(dir, ['libllama.so.1', 'llama-server'], 'llama-server');
    assert.equal(manifest.version, 1);
    assert.equal(manifest.model.id, MODEL.id);
    assert.equal(manifest.model.revision, MODEL.revision);
    assert.equal(manifest.model.file, MODEL.file);
    assert.equal(manifest.model.sha256, MODEL.sha256);
    assert.equal(manifest.model.bytes, MODEL.bytes);
    assert.equal(manifest.runtime.name, RUNTIME.name);
    assert.equal(manifest.runtime.build, RUNTIME.build);
    assert.equal(manifest.runtime.serverBinary, 'llama-server');
    assert.deepEqual(manifest.runtime.files.map((f) => f.file), ['libllama.so.1', 'llama-server']);
    for (const entry of manifest.runtime.files) {
      assert.match(entry.sha256, /^[0-9a-f]{64}$/);
      assert.equal(entry.sha256, sha256File(path.join(dir, entry.file)));
      assert.equal(entry.bytes, fs.statSync(path.join(dir, entry.file)).size);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
