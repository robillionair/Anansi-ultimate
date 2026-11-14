// Stage the pinned Windows Mini assets for Tauri packaging.
//
// Acquires (or reuses, after hash verification) the win-x64 model +
// runtime set into apps/desktop/src-tauri/mini-assets/ and then runs the
// fail-closed packaging check. The staging directory is gitignored: assets
// never enter Git. Run this before `tauri build` on the packaging host;
// the desktop `preinstaller` script re-runs the check on every installer
// build so a missing or tampered staging area fails the build loudly.
//
// Usage:
//   node scripts/stage-mini-assets.mjs [--out <dir>]
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..');
const DEFAULT_OUT = path.join(REPO_ROOT, 'apps', 'desktop', 'src-tauri', 'mini-assets');

function run(script, args) {
  const result = spawnSync(process.execPath, [script, ...args], { stdio: 'inherit' });
  if (result.status !== 0) {
    throw new Error(`${path.basename(script)} failed with exit code ${result.status}`);
  }
}

function main(argv) {
  const args = argv.slice(2);
  const outIndex = args.indexOf('--out');
  const outDir = path.resolve(outIndex >= 0 && args[outIndex + 1] ? args[outIndex + 1] : DEFAULT_OUT);
  run(path.join(HERE, 'acquire-mini-assets.mjs'), ['--out', outDir, '--platform', 'win-x64']);
  run(path.join(HERE, 'check-mini-packaging.mjs'), ['--staging', outDir]);
  console.log(`mini assets staged and verified in ${outDir}`);
}

try {
  main(process.argv);
} catch (error) {
  console.error(`stage-mini-assets: ${error.message}`);
  process.exitCode = 1;
}
