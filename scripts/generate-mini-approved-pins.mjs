// Generate the approved-release pins for ANANSI Mini from the pinned
// release archives, for BOTH consumers of the trust root:
//
//   - crates/core/src/mini_approved.rs (compiled into the engine), and
//   - scripts/mini-approved-pins.mjs (packaging-time checks).
//
// Both files are emitted in one run from the same verified in-memory
// data, so the packaging check and the backend can never drift apart:
// an edited mini-assets.json can approve replacement bytes in neither.
//
// The generator never trusts its inputs: every archive and the model
// file are hash+size verified against the acquisition script's pinned
// constants before extraction, and the Linux pin set is cross-checked
// against a reference manifest produced by a real acquisition run.
// Regenerate (never hand-edit) when the approved release changes; the
// generated files record their provenance.
//
// Usage:
//   node scripts/generate-mini-approved-pins.mjs --archives <dir> --reference <mini-assets.json> --out <mini_approved.rs> --js-out <mini-approved-pins.mjs>
//
// The archives directory must contain the pinned model file and both
// pinned runtime archives (same names as the acquisition script uses).
// No network access: all inputs are local files.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MODEL, RUNTIME, buildManifest, extractArchive, selectRuntimeFiles, sha256File } from './acquire-mini-assets.mjs';

function fail(message) {
  throw new Error(`generate-mini-approved-pins: ${message}`);
}

function verifyFile(file, expectedSha256, expectedBytes, label) {
  const stat = fs.statSync(file);
  if (stat.size !== expectedBytes) fail(`${label}: size mismatch (expected ${expectedBytes}, got ${stat.size})`);
  const actual = sha256File(file);
  if (actual !== expectedSha256) fail(`${label}: SHA-256 mismatch (expected ${expectedSha256}, got ${actual})`);
}

function listFilesRecursive(dir, base = dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...listFilesRecursive(full, base));
      continue;
    }
    let stat;
    try {
      stat = fs.statSync(full);
    } catch {
      fail(`runtime archive contains an unreadable entry: ${path.relative(base, full)}`);
    }
    if (stat.isFile()) out.push(path.relative(base, full));
  }
  return out;
}

// Extract one pinned archive and return the manifest the acquisition
// script would write for it (same selection, same flat layout, same
// manifest builder), without downloading or writing assets anywhere.
function manifestForPlatform(archivesDir, platform) {
  const spec = RUNTIME.platforms[platform];
  const archivePath = path.join(archivesDir, spec.archive);
  verifyFile(archivePath, spec.sha256, spec.bytes, `runtime ${spec.archive}`);
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'anansi-mini-pins-'));
  const flat = fs.mkdtempSync(path.join(os.tmpdir(), 'anansi-mini-pins-flat-'));
  try {
    extractArchive(archivePath, scratch, spec.stripComponents);
    const entries = listFilesRecursive(scratch).map((rel) => rel.split(path.sep).join('/'));
    const selected = selectRuntimeFiles(entries, spec.serverBinary);
    if (!selected.includes(spec.serverBinary)) fail(`runtime archive does not contain ${spec.serverBinary}`);
    const shipped = [];
    for (const rel of selected) {
      const base = path.basename(rel);
      fs.copyFileSync(path.join(scratch, rel), path.join(flat, base));
      shipped.push(base);
    }
    return buildManifest(flat, [...shipped].sort(), spec.serverBinary);
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
    fs.rmSync(flat, { recursive: true, force: true });
  }
}

function rustStr(value) {
  return JSON.stringify(value);
}

function emitFileSet(name, files) {
  const lines = files.map(
    (f) => `    ApprovedFile {\n        file: ${rustStr(f.file)},\n        sha256: ${rustStr(f.sha256)},\n        bytes: ${f.bytes},\n    },`,
  );
  return `pub const ${name}: &[ApprovedFile] = &[\n${lines.join('\n')}\n];`;
}

function main(argv) {
  const args = argv.slice(2);
  const at = (flag) => {
    const i = args.indexOf(flag);
    if (i < 0 || !args[i + 1]) fail(`usage: --archives <dir> --reference <mini-assets.json> --out <mini_approved.rs> --js-out <mini-approved-pins.mjs>`);
    return args[i + 1];
  };
  const archivesDir = path.resolve(at('--archives'));
  const referencePath = path.resolve(at('--reference'));
  const outPath = path.resolve(at('--out'));
  const jsOutPath = path.resolve(at('--js-out'));

  // 1. The model file itself must verify against the pinned identity.
  verifyFile(path.join(archivesDir, MODEL.file), MODEL.sha256, MODEL.bytes, `model ${MODEL.file}`);

  // 2. One manifest per platform, from the pinned archives.
  const linux = manifestForPlatform(archivesDir, 'linux-x64');
  const windows = manifestForPlatform(archivesDir, 'win-x64');

  // 3. Cross-check: the Linux set must equal a real acquisition run's
  // reference manifest exactly (same files, hashes, sizes, and claims).
  const reference = JSON.parse(fs.readFileSync(referencePath, 'utf8'));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  if (!same(linux, reference)) {
    fail('Linux pin set does not match the reference manifest; refusing to emit pins');
  }
  if (linux.model.sha256 !== MODEL.sha256 || windows.model.sha256 !== MODEL.sha256) {
    fail('model pin drifted from the acquisition constants');
  }

  // 4. Emit the compiled trust root.
  const header = [
    '//! Approved ANANSI Mini release identity, compiled into the engine.',
    '//!',
    '//! GENERATED by scripts/generate-mini-approved-pins.mjs — do not hand-edit.',
    '//! Regenerate from the pinned release archives when the approved release',
    '//! changes, and review the diff: every hash here is a trust decision.',
    '//!',
    `//! Model: ${MODEL.id} rev ${MODEL.revision} (${MODEL.license}).`,
    `//! Runtime: ${RUNTIME.name} ${RUNTIME.build} (${RUNTIME.commit}, ${RUNTIME.license}).`,
    `//! Model SHA-256: ${MODEL.sha256}.`,
    `//! Linux archive SHA-256: ${RUNTIME.platforms['linux-x64'].sha256}.`,
    `//! Windows archive SHA-256: ${RUNTIME.platforms['win-x64'].sha256}.`,
    '',
    '/// One approved runtime file: exact name, SHA-256, and byte count.',
    'pub struct ApprovedFile {',
    '    pub file: &\'static str,',
    '    pub sha256: &\'static str,',
    '    pub bytes: u64,',
    '}',
    '',
    `pub const APPROVED_MODEL_ID: &str = ${rustStr(MODEL.id)};`,
    `pub const APPROVED_MODEL_REVISION: &str = ${rustStr(MODEL.revision)};`,
    `pub const APPROVED_MODEL_FILE: &str = ${rustStr(MODEL.file)};`,
    `pub const APPROVED_MODEL_SHA256: &str =`,
    `    ${rustStr(MODEL.sha256)};`,
    `pub const APPROVED_MODEL_BYTES: u64 = ${MODEL.bytes};`,
    `pub const APPROVED_MODEL_LICENSE: &str = ${rustStr(MODEL.license)};`,
    '',
    `pub const APPROVED_RUNTIME_NAME: &str = ${rustStr(RUNTIME.name)};`,
    `pub const APPROVED_RUNTIME_BUILD: &str = ${rustStr(RUNTIME.build)};`,
    `pub const APPROVED_RUNTIME_COMMIT: &str = ${rustStr(RUNTIME.commit)};`,
    `pub const APPROVED_RUNTIME_LICENSE: &str = ${rustStr(RUNTIME.license)};`,
    '',
    emitFileSet('APPROVED_RUNTIME_FILES_LINUX', linux.runtime.files),
    '',
    emitFileSet('APPROVED_RUNTIME_FILES_WINDOWS', windows.runtime.files),
    '',
    '/// The approved runtime file set for this host platform.',
    'pub fn approved_runtime_files() -> &\'static [ApprovedFile] {',
    '    if cfg!(windows) {',
    '        APPROVED_RUNTIME_FILES_WINDOWS',
    '    } else {',
    '        APPROVED_RUNTIME_FILES_LINUX',
    '    }',
    '}',
    '',
    '/// The approved server binary name for this host platform.',
    'pub fn approved_server_binary() -> &\'static str {',
    '    if cfg!(windows) {',
    `        ${rustStr(RUNTIME.platforms['win-x64'].serverBinary)}`,
    '    } else {',
    `        ${rustStr(RUNTIME.platforms['linux-x64'].serverBinary)}`,
    '    }',
    '}',
    '',
  ].join('\n');
  fs.writeFileSync(outPath, header);
  console.log(`approved pins written to ${outPath}`);

  // 5. Emit the JS trust root from the SAME verified data: the packaging
  // check's defaults. Same model identity, same per-platform file sets
  // (same order: buildManifest sorts by file name). The drift test
  // (tests/mini-approved-pins-drift.test.mjs) fails if the two
  // generated files ever disagree.
  const jsPins = {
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
      platforms: {
        'linux-x64': {
          serverBinary: RUNTIME.platforms['linux-x64'].serverBinary,
          archive: RUNTIME.platforms['linux-x64'].archive,
          files: linux.runtime.files,
        },
        'win-x64': {
          serverBinary: RUNTIME.platforms['win-x64'].serverBinary,
          archive: RUNTIME.platforms['win-x64'].archive,
          files: windows.runtime.files,
        },
      },
    },
  };
  const jsHeader = [
    '// Approved ANANSI Mini release identity for packaging-time checks.',
    '//',
    '// GENERATED by scripts/generate-mini-approved-pins.mjs — do not hand-edit.',
    '// Emitted in the same run, from the same verified archives, as',
    '// crates/core/src/mini_approved.rs. Regenerate (never hand-edit)',
    '// when the approved release changes, and review the diff: every',
    '// hash here is a trust decision.',
    '//',
    `// Model: ${MODEL.id} rev ${MODEL.revision} (${MODEL.license}).`,
    `// Runtime: ${RUNTIME.name} ${RUNTIME.build} (${RUNTIME.commit}, ${RUNTIME.license}).`,
    '',
    `export const APPROVED_MODEL = ${JSON.stringify(jsPins.model, null, 2)};`,
    '',
    `export const APPROVED_RUNTIME = ${JSON.stringify(jsPins.runtime, null, 2)};`,
    '',
  ].join('\n');
  fs.writeFileSync(jsOutPath, jsHeader);
  console.log(`approved JS pins written to ${jsOutPath}`);
  console.log(`linux runtime files: ${linux.runtime.files.length}; windows runtime files: ${windows.runtime.files.length}`);
}

main(process.argv);
