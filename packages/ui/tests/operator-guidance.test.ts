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
  // Checkpoint 2 (AC-C2-1): the exact setup phrases open the
  // guided OpenRouter flow. The previous expectation pinned
  // 'set up openrouter' to null; the matcher contract changed
  // deliberately with the setup flow, and the phrases stay exact.
  assert.deepEqual(matchGuidanceRequest('set up openrouter'), { kind: 'setup' });
  assert.equal(matchGuidanceRequest('save this answer'), null);
});

test('guidance matcher: setup phrases open the OpenRouter flow, exactly', () => {
  assert.deepEqual(matchGuidanceRequest('Help me set up OpenRouter.'), { kind: 'setup' });
  assert.deepEqual(matchGuidanceRequest('Set up OpenRouter'), { kind: 'setup' });
  assert.deepEqual(matchGuidanceRequest('Set up OpenRouter using free models'), { kind: 'setup' });
  assert.equal(matchGuidanceRequest('set up a provider'), null);
  assert.equal(matchGuidanceRequest('set up AI'), null);
  assert.equal(matchGuidanceRequest('set up openrouter please'), null);
  assert.equal(matchGuidanceRequest('help me set up open router'), null);
});

test('describeSetup is mode-aware for cloud chat', () => {
  assert.equal(
    describeSetup('cloud', null, null, { provider: 'openrouter', model: 'model-x', displayName: 'OpenRouter' }),
    'Using OpenRouter / model-x — your messages go to OpenRouter for this answer.',
  );
  assert.equal(
    describeSetup('cloud', null, null, null),
    'No cloud model is chosen for Cloud chat yet. Set up OpenRouter to choose one.',
  );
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

test('describeSetup is mode-aware: help answers name Mini, knowledge answers name the configured model', () => {
  // OP-W01 CORRECTION (2026-11-15): the previous expectations encoded
  // a faulty priority — any saved/detected knowledge model beat Mini
  // in every mode, so with ANANSI help selected the guidance answer
  // named a model that was not answering. The assertions below
  // replace that priority deliberately: the selected mode decides
  // the answerer, and the knowledge model is described only as
  // configured for My knowledge answers when help is selected.
  const saved = { endpoint: 'http://127.0.0.1:11434', model: 'qwen3:8b', source: 'saved' as const };
  const detected = { endpoint: 'http://127.0.0.1:11434', model: 'qwen3:8b', source: 'detected' as const };
  assert.equal(
    describeSetup('help', saved, { state: 'ready' }),
    'ANANSI Mini answers help questions here — on this computer, offline. qwen3:8b is saved for My knowledge answers; it is not answering here.',
  );
  assert.equal(
    describeSetup('help', detected, { state: 'not-started' }),
    'ANANSI Mini answers help questions here — on this computer, offline. qwen3:8b was detected as an installed model for My knowledge answers; it is not answering here.',
  );
  assert.equal(
    describeSetup('help', null, { state: 'ready' }),
    'ANANSI Mini answers help questions here — on this computer, offline.',
  );
  assert.equal(
    describeSetup('help', saved, { state: 'unavailable', reason: 'ANANSI Mini is not installed on this computer.' }),
    'ANANSI Mini is unavailable: ANANSI Mini is not installed on this computer. Guidance answers like this one need no model. qwen3:8b is saved for My knowledge answers; it is not answering here.',
  );
  assert.equal(
    describeSetup('help', null, { state: 'unavailable', reason: 'ANANSI Mini is not installed on this computer.' }),
    'ANANSI Mini is unavailable: ANANSI Mini is not installed on this computer. Guidance answers like this one need no model. No model is set up for My knowledge answers yet.',
  );
  assert.equal(describeSetup('help', saved, null), 'Your AI setup is still loading. Try again in a moment.');
  assert.equal(
    describeSetup('knowledge', saved, { state: 'ready' }),
    'Using qwen3:8b — on this computer.',
  );
  assert.equal(
    describeSetup('knowledge', detected, { state: 'ready' }),
    'Using qwen3:8b — on this computer (detected installed model).',
  );
  assert.equal(
    describeSetup('knowledge', null, { state: 'ready' }),
    'No model is set up for My knowledge answers yet.',
  );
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
