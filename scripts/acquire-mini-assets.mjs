// Acquire the pinned ANANSI Mini assets (model + inference runtime) and
// write the verified manifest the engine checks before ANY execution.
//
// Pinned identities only: no fallback mirrors, no "latest", no partial
// manifests. Every download is hash-verified against the constants below;
// any mismatch deletes the download and fails loudly. Assets stay OUT of
// Git: this script writes to an explicit --out directory (development) or
// to the packaging staging area (the Windows integrator's build).
//
// Usage:
//   node scripts/acquire-mini-assets.mjs --out <dir> [--platform linux-x64|win-x64]
// Requires a system `tar` (Windows 10 1803+ ships tar.exe, which also
// extracts .zip archives).
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const MODEL = {
  id: 'Qwen/Qwen2.5-0.5B-Instruct-GGUF',
  revision: '9217f5db79a29953eb74d5343926648285ec7e67',
  file: 'qwen2.5-0.5b-instruct-q4_k_m.gguf',
  sha256: '74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db',
  bytes: 491400032,
  license: 'Apache-2.0',
  url: 'https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/9217f5db79a29953eb74d5343926648285ec7e67/qwen2.5-0.5b-instruct-q4_k_m.gguf',
  licenseUrl: 'https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/9217f5db79a29953eb74d5343926648285ec7e67/LICENSE',
  licenseSha256: '832dd9e00a68dd83b3c3fb9f5588dad7dcf337a0db50f7d9483f310cd292e92e',
};

export const RUNTIME = {
  name: 'llama.cpp',
  build: 'b12366',
  // Short hash as self-reported by the binary (--version). The archive
  // SHA-256 below is the binding pin, not this identifier.
  commit: '31953bcf7',
  license: 'MIT',
  licenseUrl: 'https://raw.githubusercontent.com/ggerganov/llama.cpp/b12366/LICENSE',
  licenseSha256: '94f29bbed6a22c35b992c5c6ebf0e7c92f13b836b90f36f461c9cf2f0f1d010d',
  platforms: {
    'linux-x64': {
      archive: 'llama-b12366-bin-ubuntu-x64.tar.gz',
      url: 'https://github.com/ggerganov/llama.cpp/releases/download/b12366/llama-b12366-bin-ubuntu-x64.tar.gz',
      sha256: '60c318605a52ad7b15640cae72d6cb6b84b9737d4322be84f4a8e4bde699c1d7',
      bytes: 23332283,
      serverBinary: 'llama-server',
      stripComponents: 1,
    },
    'win-x64': {
      archive: 'llama-b12366-bin-win-cpu-x64.zip',
      url: 'https://github.com/ggerganov/llama.cpp/releases/download/b12366/llama-b12366-bin-win-cpu-x64.zip',
      sha256: 'b6b83e46546c04af52a700ea09638201493448cf52de207b2efefc1cecab625e',
      bytes: 25116739,
      serverBinary: 'llama-server.exe',
      stripComponents: 0,
    },
  },
};

// Extract a pinned runtime archive. Windows tar.exe (libarchive) extracts
// .zip archives; GNU tar does not, so .zip archives use `unzip` off
// Windows. Any extraction failure is loud: a partial runtime must never
// be mistaken for a verified one.
export function extractArchive(archivePath, destDir, stripComponents) {
  const isZip = archivePath.endsWith('.zip');
  if (isZip && process.platform !== 'win32') {
    const extracted = spawnSync('unzip', ['-q', archivePath, '-d', destDir], { encoding: 'utf8' });
    if (extracted.status !== 0) {
      throw new Error(`unzip extraction failed: ${(extracted.stderr || extracted.stdout || '').trim()} (install unzip to stage Windows runtime archives on this host)`);
    }
    return;
  }
  const tarArgs = ['-xf', archivePath, '-C', destDir];
  if (stripComponents > 0) tarArgs.push(`--strip-components=${stripComponents}`);
  const extracted = spawnSync('tar', tarArgs, { encoding: 'utf8' });
  if (extracted.status !== 0) {
    throw new Error(`tar extraction failed: ${(extracted.stderr || extracted.stdout || '').trim()}`);
  }
}

export function sha256File(file) {
  const hash = createHash('sha256');
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.alloc(65536);
    let read = 0;
    while ((read = fs.readSync(fd, buf, 0, buf.length, null)) > 0) {
      hash.update(buf.subarray(0, read));
    }
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest('hex');
}

function verifyFile(file, expectedSha256, expectedBytes, label) {
  const stat = fs.statSync(file);
  if (stat.size !== expectedBytes) {
    throw new Error(`${label}: size mismatch (expected ${expectedBytes}, got ${stat.size})`);
  }
  const actual = sha256File(file);
  if (actual !== expectedSha256) {
    throw new Error(`${label}: SHA-256 mismatch (expected ${expectedSha256}, got ${actual})`);
  }
}

function download(url, dest, redirects = 5) {
  return new Promise((resolve, reject) => {
    const request = https.get(url, { headers: { 'User-Agent': 'ANANSI-Mini-Acquisition/1.0' } }, (response) => {
      if ([301, 302, 303, 307, 308].includes(response.statusCode)) {
        if (redirects <= 0) return reject(new Error(`too many redirects downloading ${url}`));
        const location = response.headers.location;
        if (!location) return reject(new Error(`redirect without location downloading ${url}`));
        response.resume();
        // Locations may be relative (Hugging Face uses /api/resolve-cache).
        return resolve(download(new URL(location, url).toString(), dest, redirects - 1));
      }
      if (response.statusCode !== 200) {
        response.resume();
        return reject(new Error(`HTTP ${response.statusCode} downloading ${url}`));
      }
      const out = fs.createWriteStream(dest);
      response.pipe(out);
      out.on('finish', () => out.close(resolve));
      out.on('error', reject);
    });
    request.on('error', reject);
    request.setTimeout(10 * 60 * 1000, () => request.destroy(new Error(`timeout downloading ${url}`)));
  });
}

async function acquire(url, dest, expectedSha256, expectedBytes, label) {
  if (fs.existsSync(dest)) {
    try {
      verifyFile(dest, expectedSha256, expectedBytes, label);
      console.log(`reuse verified ${label} (${expectedBytes} bytes)`);
      return;
    } catch (error) {
      console.log(`${label} on disk failed verification (${error.message}); re-downloading`);
      fs.rmSync(dest, { force: true });
    }
  }
  console.log(`download ${label} ...`);
  await download(url, dest);
  try {
    verifyFile(dest, expectedSha256, expectedBytes, label);
  } catch (error) {
    fs.rmSync(dest, { force: true });
    throw error;
  }
  console.log(`verified ${label} (${expectedBytes} bytes)`);
}

// The runtime files the engine loads: the server binary plus every shared
// library. Other tools in the archive (llama-cli, benchmarks, ...) are NOT
// shipped: fewer executables, smaller package, same server behavior.
export function selectRuntimeFiles(entries, serverBinary) {
  return entries.filter((name) => {
    if (name === serverBinary) return true;
    if (/\.so(\.|$)/.test(name)) return true;
    if (/\.dll$/i.test(name)) return true;
    return false;
  });
}

function listFilesRecursive(dir, base = dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...listFilesRecursive(full, base));
      continue;
    }
    // Follow symlinks: the runtime archives ship versioned libraries as
    // symlinks (libllama-common.so.1 -> libllama-common.so.1.0.0) and the
    // loader needs the link names present. A broken link is a packaging
    // defect, not something to skip silently.
    let stat;
    try {
      stat = fs.statSync(full);
    } catch {
      throw new Error(`runtime archive contains an unreadable entry: ${path.relative(base, full)}`);
    }
    if (stat.isFile()) out.push(path.relative(base, full));
  }
  return out;
}

export function buildManifest(outDir, runtimeFiles, serverBinary) {
  const files = runtimeFiles
    .map((file) => ({
      file,
      sha256: sha256File(path.join(outDir, file)),
      bytes: fs.statSync(path.join(outDir, file)).size,
    }))
    .sort((a, b) => a.file.localeCompare(b.file));
  return {
    version: 1,
    model: {
      id: MODEL.id,
      revision: MODEL.revision,
      file: MODEL.file,
      sha256: MODEL.sha256,
      bytes: MODEL.bytes,
      license: MODEL.license,
    },
    runtime: {
      name: RUNTIME.name,
      build: RUNTIME.build,
      commit: RUNTIME.commit,
      license: RUNTIME.license,
      serverBinary,
      files,
    },
  };
}

async function main(argv) {
  const args = argv.slice(2);
  const outIndex = args.indexOf('--out');
  if (outIndex < 0 || !args[outIndex + 1]) {
    throw new Error('usage: node scripts/acquire-mini-assets.mjs --out <dir> [--platform linux-x64|win-x64]');
  }
  const outDir = path.resolve(args[outIndex + 1]);
  const platformIndex = args.indexOf('--platform');
  const platform = platformIndex >= 0
    ? args[platformIndex + 1]
    : (process.platform === 'win32' ? 'win-x64' : process.platform === 'linux' ? 'linux-x64' : null);
  const spec = RUNTIME.platforms[platform];
  if (!spec) throw new Error(`unsupported platform: ${platform ?? process.platform} (use --platform linux-x64|win-x64)`);
  fs.mkdirSync(outDir, { recursive: true });
  fs.mkdirSync(path.join(outDir, 'notices'), { recursive: true });

  // 1. Model (skip the download only when the file on disk verifies).
  await acquire(MODEL.url, path.join(outDir, MODEL.file), MODEL.sha256, MODEL.bytes, `model ${MODEL.file}`);

  // 2. Runtime archive, verified before extraction.
  const archivePath = path.join(outDir, spec.archive);
  await acquire(spec.url, archivePath, spec.sha256, spec.bytes, `runtime ${spec.archive}`);

  // 3. Extract to a scratch directory and copy only the runtime files.
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'anansi-mini-runtime-'));
  let shipped = [];
  try {
    extractArchive(archivePath, scratch, spec.stripComponents);
    const entries = listFilesRecursive(scratch).map((rel) => rel.split(path.sep).join('/'));
    const selected = selectRuntimeFiles(entries, spec.serverBinary);
    if (!selected.includes(spec.serverBinary)) {
      throw new Error(`runtime archive does not contain ${spec.serverBinary}`);
    }
    for (const rel of selected) {
      const base = path.basename(rel);
      fs.copyFileSync(path.join(scratch, rel), path.join(outDir, base));
      shipped.push(base);
    }
    if (process.platform !== 'win32') {
      fs.chmodSync(path.join(outDir, spec.serverBinary), 0o755);
    }
    // Windows-only third-party notice, shipped inside the runtime archive.
    const openmp = entries.find((e) => path.basename(e) === 'LICENSE-LLVM-OpenMP');
    if (openmp) {
      fs.copyFileSync(path.join(scratch, openmp), path.join(outDir, 'notices', 'LICENSE-LLVM-OpenMP'));
    }
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }

  // 4. License texts, pinned by hash.
  const modelLicense = path.join(outDir, 'notices', 'LICENSE-model-Apache-2.0');
  const runtimeLicense = path.join(outDir, 'notices', 'LICENSE-llama.cpp-MIT');
  await acquire(MODEL.licenseUrl, modelLicense, MODEL.licenseSha256, 11343, 'model LICENSE');
  await acquire(RUNTIME.licenseUrl, runtimeLicense, RUNTIME.licenseSha256, 1078, 'runtime LICENSE');

  // 5. Manifest last: it is written only after every file verified, and
  // it lists exactly the files shipped by this run (never stale files
  // from an earlier runtime version in the same directory).
  const runtimeFiles = [...shipped].sort();
  const manifest = buildManifest(outDir, runtimeFiles, spec.serverBinary);
  fs.writeFileSync(path.join(outDir, 'mini-assets.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  fs.writeFileSync(path.join(outDir, 'notices', 'NOTICE.md'), [
    '# ANANSI Mini third-party notices',
    '',
    `Model: ${MODEL.id} (revision ${MODEL.revision}), Apache License 2.0 — see LICENSE-model-Apache-2.0.`,
    `Runtime: ${RUNTIME.name} build ${RUNTIME.build} (commit ${RUNTIME.commit}), MIT License — see LICENSE-llama.cpp-MIT.`,
    'Windows runtime builds additionally include LLVM OpenMP (libomp) — see LICENSE-LLVM-OpenMP when present.',
    'These components are redistributed under their own licenses. ANANSI Mini runs entirely on this computer.',
    '',
  ].join('\n'));
  console.log(`mini assets ready in ${outDir}`);
  console.log(`model: ${MODEL.file} (${MODEL.bytes} bytes)`);
  console.log(`runtime: ${runtimeFiles.length} files, manifest mini-assets.json written`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv).catch((error) => {
    console.error(`acquire-mini-assets: ${error.message}`);
    process.exitCode = 1;
  });
}
