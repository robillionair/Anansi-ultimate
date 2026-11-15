import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CAPABILITY_TERMS, describeSetup, formatExplainAnswer, matchGuidanceRequest } from '../src/operatorGuidance';

test('guidance matcher: exact model questions', () => {
  assert.deepEqual(matchGuidanceRequest('Which model am I using?'), { kind: 'model' });
  assert.deepEqual(matchGuidanceRequest('what model am i using'), { kind: 'model' });
  assert.deepEqual(matchGuidanceRequest('  Which AI am I using?  '), { kind: 'model' });
  assert.equal(matchGuidanceRequest('which model should I use?'), null);
  assert.equal(matchGuidanceRequest('which model am I using for this project?'), null);
});

test('guidance matcher: navigation by exact label', () => {
  assert.deepEqual(matchGuidanceRequest('Open Documents'), { kind: 'navigate', view: 'documents' });
  assert.deepEqual(matchGuidanceRequest('go to my knowledge'), { kind: 'navigate', view: 'knowledge' });
  assert.deepEqual(matchGuidanceRequest('Show me App connections (MCP)'), { kind: 'navigate', view: 'mcp' });
  assert.deepEqual(matchGuidanceRequest('take me to jobs and export'), { kind: 'navigate', view: 'jobs' });
  assert.equal(matchGuidanceRequest('open the teleport screen'), null);
  assert.equal(matchGuidanceRequest('open'), null);
});

test('guidance matcher: explain questions yield a query', () => {
  assert.deepEqual(matchGuidanceRequest('What does SwarmTank do?'), { kind: 'explain', query: 'swarmtank' });
  assert.deepEqual(matchGuidanceRequest('What is SOMNIA?'), { kind: 'explain', query: 'somnia' });
  assert.deepEqual(matchGuidanceRequest('Explain Product Forge'), { kind: 'explain', query: 'product forge' });
  assert.deepEqual(matchGuidanceRequest('Tell me about backups'), { kind: 'explain', query: 'backups' });
  assert.deepEqual(matchGuidanceRequest('How does LEXI-COLLIDER work?'), { kind: 'explain', query: 'lexi-collider' });
  assert.deepEqual(matchGuidanceRequest('What is ChatGPT sign-in?'), { kind: 'explain', query: 'chatgpt sign-in' });
  assert.equal(matchGuidanceRequest('help'), null);
  assert.equal(matchGuidanceRequest('set up openrouter'), null);
  assert.equal(matchGuidanceRequest('save this answer'), null);
});

test('guidance matcher: explain without a capability term falls through to Mini', () => {
  // The mini-chat E2E long-answer question: an explain prefix with no
  // capability name is a streaming Mini request, not guidance.
  assert.equal(
    matchGuidanceRequest('Explain in great detail, with many examples, how ANANSI keeps data private.'),
    null,
  );
  assert.equal(matchGuidanceRequest('What does ANANSI do?'), null);
  assert.equal(matchGuidanceRequest('Explain how the app works'), null);
  assert.equal(matchGuidanceRequest('Tell me about privacy'), null);
});

test('guidance terms cover every catalogue entry', () => {
  const catalogue = JSON.parse(
    readFileSync(new URL('../../../crates/core/src/operator_catalogue.json', import.meta.url), 'utf8'),
  ) as { entries: { id: string; title: string }[] };
  const words = (text: string): string => ` ${text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim()} `;
  for (const entry of catalogue.entries) {
    const haystack = words(`${entry.id} ${entry.title}`);
    assert.ok(
      CAPABILITY_TERMS.some((term) => haystack.includes(` ${term} `)),
      `no guidance term covers catalogue entry ${entry.id}`,
    );
  }
});

test('describeSetup mirrors the Chat header wording', () => {
  assert.equal(
    describeSetup({ endpoint: 'http://127.0.0.1:11434', model: 'qwen3:8b', source: 'saved' }, 'ready'),
    'Using qwen3:8b — on this computer.',
  );
  assert.equal(
    describeSetup({ endpoint: 'http://127.0.0.1:11434', model: 'qwen3:8b', source: 'detected' }, 'ready'),
    'Using qwen3:8b — on this computer (detected installed model).',
  );
  assert.equal(describeSetup(null, 'ready'), 'Using ANANSI Mini — on this computer, offline.');
  assert.equal(describeSetup(null, 'not-started'), 'Using ANANSI Mini — on this computer, offline.');
  assert.equal(describeSetup(null, 'unavailable'), 'ANANSI Mini is unavailable, and no other model is set up.');
});

test('formatExplainAnswer carries purpose, prerequisites, results, and status', () => {
  const deferred = formatExplainAnswer({
    id: 'code-execution',
    title: 'Running generated code',
    status: 'deferred',
    view: null,
    purpose: 'Building, testing, previewing, or deploying generated code.',
    labels: [],
    prerequisites: 'Not available.',
    results: 'None.',
  });
  assert.match(deferred, /Running generated code/);
  assert.match(deferred, /Prerequisites: Not available/);
  assert.match(deferred, /not implemented in this version/);
  const implemented = formatExplainAnswer({
    id: 'documents',
    title: 'Documents',
    status: 'implemented',
    view: 'documents',
    purpose: 'Import files.',
    labels: ['Documents'],
    prerequisites: 'A workspace must be open.',
    results: 'A document record.',
  });
  assert.doesNotMatch(implemented, /Status:/);
});
