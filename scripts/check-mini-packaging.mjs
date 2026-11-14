// Fail-closed check for the bundled ANANSI Mini assets.
//
// Verifies the packaging staging area (apps/desktop/src-tauri/mini-assets)
// against BOTH the tauri.conf.json resources list and the approved release
// identity, and exits non-zero on any mismatch, missing file, or extra
// file. A build that cannot prove its bundled assets must not proceed:
// the desktop `preinstaller` script runs this check before `tauri build`.
//
// The approved identity comes from the GENERATED pins module
// (scripts/mini-approved-pins.mjs), emitted in the same run from the same
// verified archives as the engine's compiled trust root. The staged
// manifest's claims are NEVER trusted: the check compares them against
// the approved pins (exact file membership, hashes, and sizes) and
// verifies staged bytes against the approved hashes. A replacement
// runtime with rewritten adjacent hashes is refused here, exactly as the
// backend refuses it at launch.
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
import { sha256File } from './acquire-mini-assets.mjs';
import { APPROVED_MODEL, APPROVED_RUNTIME } from './mini-approved-pins.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_STAGING = path.join(REPO_ROOT, 'apps', 'desktop', 'src-tauri', 'mini-assets');
const DEFAULT_CONF = path.join(REPO_ROOT, 'apps', 'desktop', 'src-tauri', 'tauri.conf.json');
const NOTICE_FILES = [
  'NOTICE.md',
  'LICENSE-model-Apache-2.0',
  'LICENSE-llama.cpp-MIT',
  'LICENSE-LLVM-OpenMP',
];

// Pure verification core. The expected pins default to the generated
// approved release; tests pass fixture pins to exercise the comparison
// logic. The CLI path below always uses the generated pins: fixture pins
// are test inputs only, never a CLI or production override.
export function checkPackaging({ stagingDir, resources, model = APPROVED_MODEL, runtime = APPROVED_RUNTIME }) {
  const failures = [];
  const fail = (message) => failures.push(message);
  const windows = runtime.platforms?.['win-x64'] ?? {};
  // The approved win-x64 file set is the sole authority for membership,
  // hashes, and sizes. An empty approved set fails closed: the check
  // must never approve a runtime it cannot name file by file.
  const approvedFiles = Array.isArray(windows.files) ? windows.files : [];
  if (approvedFiles.length === 0) {
    fail('no approved runtime files for win-x64; refusing to verify the staged set');
    return { ok: false, failures };
  }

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
  // approved model and runtime, including the complete approved runtime
  // file set. The manifest's claims are compared, never trusted.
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
  const runtimeFiles = Array.isArray(r.files) ? r.files : [];
  if (runtimeFiles.length === 0) fail('staged manifest lists no runtime files');
  // Exact-set equality against the approved pins: same files, same
  // hashes, same sizes, no duplicates, no extras, no omissions. Any
  // difference means the manifest describes a runtime the approved
  // release does not authorize, however self-consistent it looks.
  const approvedByName = new Map(approvedFiles.map((f) => [f.file, f]));
  const seen = new Set();
  let claimsMatch = runtimeFiles.length === approvedFiles.length;
  if (claimsMatch) {
    for (const f of runtimeFiles) {
      if (seen.has(f.file)) {
        claimsMatch = false;
        break;
      }
      seen.add(f.file);
      const approved = approvedByName.get(f.file);
      if (!approved || approved.sha256 !== f.sha256 || approved.bytes !== f.bytes) {
        claimsMatch = false;
        break;
      }
    }
  }
  if (!claimsMatch) fail('staged manifest runtime files do not match the approved release');

  // Every staged file must hash-match the APPROVED pins, including the
  // model. Manifest hashes are never used as the expected values.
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
  verifyStaged(model.file, model.sha256, model.bytes, 'model');
  for (const f of approvedFiles) verifyStaged(f.file, f.sha256, f.bytes, 'runtime');

  // The resources list and the APPROVED set must agree exactly: every
  // approved file must be bundled, and no unlisted asset may be bundled.
  const expectedResources = new Set([
    'mini-assets/mini-assets.json',
    `mini-assets/${model.file}`,
    ...approvedFiles.map((f) => `mini-assets/${f.file}`),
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
  const allowedRoot = new Set(['mini-assets.json', model.file, ...approvedFiles.map((f) => f.file)]);
  // The runtime archive itself may sit beside the extracted set (the
  // staging script keeps it); it is never executed or bundled.
  if (windows.archive) allowedRoot.add(windows.archive);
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
