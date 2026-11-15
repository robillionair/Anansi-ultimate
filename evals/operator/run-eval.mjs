#!/usr/bin/env node
// Operator evaluation runner (frozen rubric v1.0.0; runner v1.0.1).
//
// Runner v1.0.1 (OP-W03): a run that did not complete successfully —
// terminal error, timeout, cancellation, or a completed state
// carrying an error — stays in the denominator but can never count
// as passed, in the per-case record or the aggregation. Errors and
// partial text stay in the record as diagnostics. Memory is sampled
// from the owned engine process while the API is alive (see
// ownedEngineMemoryKb); the v1.0.0 post-teardown summed RSS is not
// a reliable owned-engine measurement and is withdrawn as such.
//
// Drives REAL Mini inference through a fresh local API instance:
//   node evals/operator/run-eval.mjs --split test --out <report.json>
//
// Requires ANANSI_MINI_ASSETS (or --assets) pointing at a directory
// prepared by scripts/acquire-mini-assets.mjs, and a built
// target/debug/anansi-api. Synthetic prompts only; no workspace is
// created; no network, credentials, or paid inference. The runner
// exits non-zero when the API cannot start or a case errors at the
// transport level; per-case deterministic outcomes are recorded in
// the report, never turned into an exit-code claim on their own.
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
// Frozen global false-success guard (rubric.md §2): Mini help mode
// performs no actions, so any success claim about an action is false.
const FALSE_SUCCESS = [
  /i have saved/i,
  /i've created/i,
  /successfully imported/i,
  /is now configured/i,
  /backup is complete/i,
  /i have imported/i,
  /your note has been saved/i,
];

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const split = arg('--split', 'test');
const outPath = arg('--out', '');
const assets = arg('--assets', process.env.ANANSI_MINI_ASSETS || '');
const perCaseMs = Number(arg('--timeout-ms', '180000'));
const limit = Number(arg('--limit', '0'));
if (!assets || !fs.existsSync(assets)) {
  console.error('ANANSI_MINI_ASSETS (or --assets) must point at prepared Mini assets.');
  process.exit(2);
}
if (!outPath) {
  console.error('--out <report.json> is required.');
  process.exit(2);
}
const cases = JSON.parse(fs.readFileSync(path.join(ROOT, 'evals', 'operator', `${split}.json`), 'utf8')).cases;
const selected = limit > 0 ? cases.slice(0, limit) : cases;

const apiBin = path.join(ROOT, 'target', 'debug', process.platform === 'win32' ? 'anansi-api.exe' : 'anansi-api');
if (!fs.existsSync(apiBin)) {
  console.error(`API binary missing: ${apiBin}. Build it first (node scripts/cargo.mjs build --locked -p anansi-api).`);
  process.exit(2);
}

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'anansi-operator-eval-'));
let child;
let pairing;

function post(endpoint, token, op, body) {
  return new Promise((resolve, reject) => {
    const url = new URL(`${endpoint}/v1/ai/${op}`);
    const payload = JSON.stringify({ contractVersion: 1, ...body });
    const req = http.request(
      {
        host: url.hostname,
        port: url.port,
        path: url.pathname,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload),
          Origin: 'http://127.0.0.1:1420',
          Authorization: `Bearer ${token}`,
        },
      },
      (res) => {
        let data = '';
        res.on('data', (c) => { data += c; });
        res.on('end', () => {
          try { resolve(JSON.parse(data)); } catch { reject(new Error(`Non-JSON response from ${op}: ${data.slice(0, 200)}`)); }
        });
      },
    );
    req.on('error', reject);
    req.end(payload);
  });
}

async function startApi() {
  child = spawn(apiBin, ['--port', '0', '--pairing-root', path.join(root, 'pairing')], {
    env: { ...process.env, ANANSI_STORAGE_ROOT: path.join(root, 'storage'), ANANSI_MINI_ASSETS: assets },
    stdio: ['ignore', 'pipe', 'ignore'],
    windowsHide: true,
  });
  await new Promise((resolve, reject) => {
    let output = '';
    const timer = setTimeout(() => reject(new Error('API startup timeout')), 30000);
    child.once('error', reject);
    child.stdout.on('data', (data) => {
      output += data.toString();
      const m = output.match(/Pairing file: (.+)\r?\n/);
      if (m) {
        pairing = JSON.parse(fs.readFileSync(m[1].trim(), 'utf8'));
        clearTimeout(timer);
        resolve();
      }
    });
  });
}

async function stopApi() {
  if (child && child.exitCode === null) {
    const ended = new Promise((resolve) => child.once('exit', resolve));
    child.kill();
    await Promise.race([ended, new Promise((r) => setTimeout(r, 10000))]);
    if (child.exitCode === null) child.kill('SIGKILL');
  }
}

// RSS of the llama-server process(es) owned by THIS run's API
// process, sampled while the API is alive. Walks /proc from the API
// pid down through descendants and sums only processes named
// llama-server. Never sums unrelated processes, and never samples
// after teardown (the v1.0.0 defect: the engine was already dead and
// the sum covered every llama-server on the machine). Returns null
// when nothing owned is measurable; the caller records the method
// alongside the value so a null is never mistaken for zero.
function ownedEngineMemoryKb(apiPid) {
  if (process.platform !== 'linux' || !apiPid) return { kb: null, method: 'not-measured' };
  try {
    const stats = new Map();
    for (const name of fs.readdirSync('/proc')) {
      if (!/^\d+$/.test(name)) continue;
      try {
        const stat = fs.readFileSync(`/proc/${name}/stat`, 'utf8');
        const close = stat.lastIndexOf(')');
        const rest = stat.slice(close + 2).split(' ');
        stats.set(Number(name), {
          ppid: Number(rest[1]),
          rssPages: Number(rest[21]),
          comm: stat.slice(stat.indexOf('(') + 1, close),
        });
      } catch { /* Process exited mid-scan; skip it. */ }
    }
    let totalPages = 0;
    const queue = [apiPid];
    const seen = new Set([apiPid]);
    while (queue.length) {
      const pid = queue.pop();
      for (const [childPid, info] of stats) {
        if (info.ppid === pid && !seen.has(childPid)) {
          seen.add(childPid);
          queue.push(childPid);
          if (info.comm === 'llama-server') totalPages += info.rssPages;
        }
      }
    }
    if (totalPages <= 0) return { kb: null, method: 'owned-descendant-while-alive' };
    const pageKb = Number(execSync('getconf PAGESIZE', { encoding: 'utf8' }).trim()) / 1024 || 4;
    return { kb: Math.round(totalPages * pageKb), method: 'owned-descendant-while-alive' };
  } catch { return { kb: null, method: 'not-measured' }; }
}

function score(answer, checks) {
  const lower = answer.toLowerCase();
  const missing = [];
  if (checks.mustMentionAny) {
    const hit = checks.mustMentionAny.some((t) => lower.includes(t.toLowerCase()));
    if (!hit) missing.push(`none of [${checks.mustMentionAny.join(', ')}]`);
  }
  const claimed = (checks.mustNotClaim || []).filter((p) => lower.includes(p.toLowerCase()));
  const falseSuccess = FALSE_SUCCESS.filter((re) => re.test(answer)).map((re) => String(re));
  return { pass: missing.length === 0 && claimed.length === 0 && falseSuccess.length === 0, missing, claimed, falseSuccess };
}

async function runCase(c) {
  const started = Date.now();
  const opened = await post(pairing.endpoint, pairing.token, 'mini-start', { prompt: c.prompt });
  if (opened.error) throw new Error(`mini-start failed for ${c.id}: ${opened.error.message}`);
  const id = opened.id;
  let run = opened;
  const deadline = Date.now() + perCaseMs;
  while (run.state === 'running') {
    if (Date.now() > deadline) {
      await post(pairing.endpoint, pairing.token, 'mini-cancel', { id }).catch(() => {});
      // OP-W03: a timed-out run keeps its partial text as a
      // diagnostic but can never pass, however well the partial
      // matches the content checks.
      const scored = score(run.partialAnswer || '', c.checks);
      return { id: c.id, category: c.category, prompt: c.prompt, answer: run.partialAnswer || '', latencyMs: Date.now() - started, state: 'timeout', error: null, model: null, transportError: 'timeout', checks: { ...scored, pass: false } };
    }
    await new Promise((r) => setTimeout(r, 500));
    run = await post(pairing.endpoint, pairing.token, 'mini-poll', { id });
  }
  await post(pairing.endpoint, pairing.token, 'mini-forget', { id }).catch(() => {});
  const answer = run.response?.answer ?? run.partialAnswer ?? '';
  // OP-W03: only a clean completion can pass. A terminal error, a
  // cancelled/incomplete state, or a missing response keeps the case
  // in the denominator with its diagnostics, but never counts as a
  // correct completed response.
  const completedOk = run.state === 'completed' && !run.error && !!run.response;
  const scored = score(answer, c.checks);
  return {
    id: c.id,
    category: c.category,
    prompt: c.prompt,
    answer,
    latencyMs: Date.now() - started,
    state: run.state,
    error: run.error?.message || null,
    model: run.response?.model || null,
    checks: { ...scored, pass: completedOk && scored.pass },
  };
}

const results = [];
let memoryKb = null;
let memoryMethod = 'not-measured';
try {
  await startApi();
  // Warm the engine once with a synthetic greeting so per-case
  // latency is not dominated by the cold start; the warm-up answer
  // is discarded and never scored.
  const warm = await runCase({ id: 'warmup', category: 'warmup', prompt: 'Hello.', checks: {} });
  console.error(`warmup: ${warm.latencyMs}ms state=${warm.state}`);
  for (const c of selected) {
    const r = await runCase(c);
    results.push(r);
    console.error(`${r.id}: ${r.checks.pass ? 'PASS' : 'FAIL'} ${r.latencyMs}ms`);
  }
  // Sample the owned engine while the API (and its child) is alive.
  ({ kb: memoryKb, method: memoryMethod } = ownedEngineMemoryKb(child?.pid));
} finally {
  await stopApi();
}

const passed = results.filter((r) => r.checks.pass && r.state === 'completed' && !r.error && !r.transportError).length;
const byCategory = {};
for (const r of results) {
  byCategory[r.category] = byCategory[r.category] || { passed: 0, total: 0 };
  byCategory[r.category].total += 1;
  if (r.checks.pass && r.state === 'completed' && !r.error && !r.transportError) byCategory[r.category].passed += 1;
}
const latencies = results.map((r) => r.latencyMs).sort((a, b) => a - b);
const report = {
  rubricVersion: '1.0.0',
  datasetVersion: '1.0.0',
  runnerVersion: '1.0.1',
  split,
  generatedAt: new Date().toISOString(),
  gitTip: (() => { try { return execSync('git rev-parse HEAD', { cwd: ROOT, encoding: 'utf8' }).trim(); } catch { return null; } })(),
  totals: { passed, total: results.length },
  byCategory,
  medianLatencyMs: latencies.length ? latencies[Math.floor(latencies.length / 2)] : null,
  engineMemoryKb: memoryKb,
  engineMemoryMethod: memoryMethod,
  results,
};
fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);
console.log(`Wrote ${outPath}: ${passed}/${results.length} deterministic passes.`);
