// Fail-closed check for the bundled ANANSI Mini assets.
//
// Verifies the packaging staging area (apps/desktop/src-tauri/mini-assets)
// against BOTH the tauri.conf.json resources list and the pinned release
// identity, and exits non-zero on any mismatch, missing file, or extra
// file. A build that cannot prove its bundled assets must not proceed:
// the desktop `preinstaller` script runs this check before `tauri build`.
//
// The check hashes every staged file, including the model. It is a
// packaging-time check, not a per-launch check; the engine re-verifies
// the installed assets against the compiled approved release at runtime.
//
// Usage:
//   node scripts/check-mini-packaging.mjs [--staging <dir>] [--tauri-conf <path>]
// Defaults resolve to the repo's staging directory and tauri.conf.json.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MODEL, RUNTIME, sha256File } from './acquire-mini-assets.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_STAGING = path.join(REPO_ROOT, 'apps', 'desktop', 'src-tauri', 'mini-assets');
const DEFAULT_CONF = path.join(REPO_ROOT, 'apps', 'desktop', 'src-tauri', 'tauri.conf.json');
const WINDOWS = RUNTIME.platforms['win-x64'];
const NOTICE_FILES = [
  'NOTICE.md',
  'LICENSE-model-Apache-2.0',
  'LICENSE-llama.cpp-MIT',
  'LICENSE-LLVM-OpenMP',
];

// Pure verification core. The expected pins default to the real release
// constants; tests pass fixture pins to exercise the comparison logic.
// The CLI path below always uses the real constants.
export function checkPackaging({ stagingDir, resources, model = MODEL, runtime = RUNTIME }) {
  const failures = [];
  const fail = (message) => failures.push(message);
  const windows = runtime.platforms['win-x64'];

  const miniResources = resources.filter((r) => r.startsWith('mini-assets/'));
  if (miniResources.length === 0) {
    fail('tauri.conf.json lists no mini-assets resources; the bundle would ship without Mini');
  }

  const manifestPath = path.join(stagingDir, 'mini-assets.json');
  if (!fs.existsSync(manifestPath)) {
    fail(`staged manifest is missing: ${manifestPath} (run scripts/stage-mini-assets.mjs)`);
    return { ok: false, failures };
  }
  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch {
    fail('staged manifest is not valid JSON');
    return { ok: false, failures };
  }
  if (manifest.version !== 1) fail(`unsupported staged manifest version: ${manifest.version}`);

  // Pinned release identity: the staged manifest must claim exactly the
  // approved model and runtime. (Byte verification below proves the
  // files match the claims.)
  const m = manifest.model ?? {};
  if (m.id !== model.id || m.revision !== model.revision || m.file !== model.file
    || m.sha256 !== model.sha256 || m.bytes !== model.bytes || m.license !== model.license) {
    fail('staged manifest model does not match the pinned release');
  }
  const r = manifest.runtime ?? {};
  if (r.name !== runtime.name || r.build !== runtime.build || r.commit !== runtime.commit
    || r.license !== runtime.license || r.serverBinary !== windows.serverBinary) {
    fail('staged manifest runtime does not match the pinned release');
  }

  // Every staged file must hash-match the manifest, including the model.
  const verifyStaged = (file, sha256, bytes, label) => {
    const full = path.join(stagingDir, file);
    if (!fs.existsSync(full)) {
      fail(`staged file is missing: ${file}`);
      return;
    }
    const stat = fs.statSync(full);
    if (stat.size !== bytes) {
      fail(`${label} size mismatch: ${file} (expected ${bytes}, got ${stat.size})`);
      return;
    }
    const actual = sha256File(full);
    if (actual !== sha256) fail(`${label} SHA-256 mismatch: ${file}`);
  };
  if (m.file && m.sha256 && typeof m.bytes === 'number') {
    verifyStaged(m.file, m.sha256, m.bytes, 'model');
  }
  const runtimeFiles = Array.isArray(r.files) ? r.files : [];
  if (runtimeFiles.length === 0) fail('staged manifest lists no runtime files');
  for (const f of runtimeFiles) verifyStaged(f.file, f.sha256, f.bytes, 'runtime');

  // The resources list and the manifest must agree exactly: every
  // manifest file must be bundled, and no unlisted asset may be bundled.
  const expectedResources = new Set([
    'mini-assets/mini-assets.json',
    `mini-assets/${model.file}`,
    ...runtimeFiles.map((f) => `mini-assets/${f.file}`),
    ...NOTICE_FILES.map((n) => `mini-assets/notices/${n}`),
  ]);
  for (const resource of miniResources) {
    if (!expectedResources.has(resource)) fail(`bundled resource is not a pinned Mini asset: ${resource}`);
  }
  for (const expected of expectedResources) {
    if (!miniResources.includes(expected)) fail(`pinned Mini asset is not listed as a bundled resource: ${expected}`);
  }

  // License notices must be present in the staged set.
  for (const notice of NOTICE_FILES) {
    if (!fs.existsSync(path.join(stagingDir, 'notices', notice))) {
      fail(`staged license notice is missing: notices/${notice}`);
    }
  }

  // No extra files in the staging root (stale files from an earlier
  // runtime version must never ride along silently).
  const stagedRoot = new Set(fs.readdirSync(stagingDir).filter((e) => {
    return fs.statSync(path.join(stagingDir, e)).isFile();
  }));
  const allowedRoot = new Set(['mini-assets.json', model.file, ...runtimeFiles.map((f) => f.file), windows.archive]);
  for (const entry of stagedRoot) {
    if (!allowedRoot.has(entry)) fail(`unexpected file in the staging directory: ${entry}`);
  }

  return { ok: failures.length === 0, failures };
}

function main(argv) {
  const args = argv.slice(2);
  const at = (flag, fallback) => {
    const i = args.indexOf(flag);
    return i >= 0 && args[i + 1] ? path.resolve(args[i + 1]) : fallback;
  };
  const stagingDir = at('--staging', DEFAULT_STAGING);
  const confPath = at('--tauri-conf', DEFAULT_CONF);
  const conf = JSON.parse(fs.readFileSync(confPath, 'utf8'));
  const resources = conf?.bundle?.resources ?? [];
  const { ok, failures } = checkPackaging({ stagingDir, resources });
  if (!ok) {
    for (const failure of failures) console.error(`check-mini-packaging: ${failure}`);
    console.error(`check-mini-packaging: FAILED (${failures.length} problem${failures.length === 1 ? '' : 's'})`);
    process.exitCode = 1;
    return;
  }
  console.log(`check-mini-packaging: OK (${resources.filter((r) => r.startsWith('mini-assets/')).length} Mini resources, staged assets verified)`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main(process.argv);
  } catch (error) {
    console.error(`check-mini-packaging: ${error.message}`);
    process.exitCode = 1;
  }
}
