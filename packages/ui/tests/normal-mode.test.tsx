import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import type { AiDiscoveryResponse, ModelRecommendation } from '@anansi/contracts';
import { Chat, followUpContext, resolveChatAi, type ChatMessage } from '../src/Chat';
import { AnswerView } from '../src/AnswerView';
import { Knowledge } from '../src/Knowledge';
import { CREATE_TASKS, Create } from '../src/Create';
import { McpView } from '../src/Mcp.tsx';
import { Workspace } from '../src/Workspace';

const GB = 1024 * 1024 * 1024;

function rec(
  modelTag: string,
  fitLevel: ModelRecommendation['fitLevel'],
  minimumRamBytes: number,
): ModelRecommendation {
  return {
    description: `Synthetic ${modelTag}.`,
    fitLevel,
    minimumRamBytes,
    modelTag,
    parameterSize: '7B',
    quantization: 'Q4_K_M',
  };
}

function scan(overrides: Partial<AiDiscoveryResponse> = {}): AiDiscoveryResponse {
  return {
    contractVersion: 1,
    downloadConsentRequired: true,
    hardware: {
      architecture: 'x64',
      availableRamBytes: 24 * GB,
      freeStorageBytes: 200 * GB,
      gpuName: 'Synthetic GPU',
      logicalCpuCores: 8,
      totalRamBytes: 32 * GB,
      vramBytes: 12 * GB,
    },
    recommendations: [rec('qwen2.5:7b', 'recommended', 8 * GB)],
    runtimes: [
      {
        endpoint: 'http://127.0.0.1:11434',
        kind: 'ollama',
        models: ['qwen2.5:7b', 'qwen2.5:0.5b'],
        status: 'available',
        version: '0.1.0',
      },
    ],
    ...overrides,
  };
}

test('chat resolution prefers the saved choice over a detected installed model', () => {
  assert.deepEqual(resolveChatAi({ endpoint: 'http://127.0.0.1:1234/v1', model: 'saved-model:1b' }, scan()), {
    endpoint: 'http://127.0.0.1:1234/v1',
    model: 'saved-model:1b',
    source: 'saved',
  });
});

test('chat resolution uses a detected installed model and never a hardcoded default', () => {
  assert.deepEqual(resolveChatAi(null, scan()), {
    endpoint: 'http://127.0.0.1:11434',
    model: 'qwen2.5:7b',
    source: 'detected',
  });
  assert.equal(resolveChatAi(null, scan({ runtimes: [] })), null);
  assert.equal(resolveChatAi(null, null), null);
});

test('chat resolution never auto-detects a known-insufficient model; an explicit saved choice still wins', () => {
  const insufficientOnly = scan({
    recommendations: [rec('qwen2.5:14b', 'insufficient', 14 * GB)],
    runtimes: [
      { endpoint: 'http://127.0.0.1:11434', kind: 'ollama', models: ['qwen2.5:14b'], status: 'available', version: '0.1.0' },
    ],
  });
  assert.equal(resolveChatAi(null, insufficientOnly), null);
  assert.deepEqual(
    resolveChatAi({ endpoint: 'http://127.0.0.1:11434', model: 'qwen2.5:14b' }, insufficientOnly),
    { endpoint: 'http://127.0.0.1:11434', model: 'qwen2.5:14b', source: 'saved' },
  );
});

function message(overrides: Partial<ChatMessage>): ChatMessage {
  return {
    id: 1,
    kind: 'knowledge',
    question: 'Synthetic question?',
    state: 'done',
    partial: '',
    result: null,
    miniResult: null,
    cloudResult: null,
    error: '',
    context: [],
    savedNote: false,
    ...overrides,
  };
}

function answered(answer: string): any {
  return { status: 'answered', answer, citations: [], manifest: null };
}

function miniAnswered(answer: string): any {
  return { contractVersion: 1, answer, model: 'ANANSI Mini', catalogueVersion: 1 };
}

test('follow-up context keeps only the last three completed answers', () => {
  const messages = [
    message({ id: 1, question: 'First?', result: answered('First answer.') }),
    message({ id: 2, question: 'Second?', result: answered('Second answer.') }),
    message({ id: 3, question: 'Third?', result: answered('Third answer.') }),
    message({ id: 4, question: 'Fourth?', result: answered('Fourth answer.') }),
    message({ id: 5, question: 'Stopped?', state: 'stopped', result: null }),
    message({ id: 6, question: 'Failed?', state: 'failed', error: 'Synthetic failure.' }),
    message({ id: 7, question: 'Empty?', result: { status: 'insufficientEvidence', answer: '', citations: [] } as any }),
    message({ id: 8, question: 'Offline?', result: { status: 'offline', answer: '', citations: [] } as any }),
  ];
  assert.deepEqual(followUpContext(messages), [
    { question: 'Second?', answer: 'Second answer.' },
    { question: 'Third?', answer: 'Third answer.' },
    { question: 'Fourth?', answer: 'Fourth answer.' },
  ]);
  assert.deepEqual(followUpContext([]), []);
  assert.deepEqual(followUpContext([message({ id: 9, state: 'stopped' })]), []);
});

test('follow-up context keeps modes separate', () => {
  const messages = [
    message({ id: 1, kind: 'help', question: 'Help?', miniResult: miniAnswered('Help answer.') }),
    message({ id: 2, kind: 'knowledge', question: 'Saved?', result: answered('Saved answer.') }),
    message({ id: 3, kind: 'help', question: 'More help?', miniResult: miniAnswered('More help.') }),
    message({ id: 4, kind: 'help', question: 'Stopped help?', state: 'stopped', miniResult: null }),
  ];
  assert.deepEqual(followUpContext(messages, 'help'), [
    { question: 'Help?', answer: 'Help answer.' },
    { question: 'More help?', answer: 'More help.' },
  ]);
  assert.deepEqual(followUpContext(messages, 'knowledge'), [
    { question: 'Saved?', answer: 'Saved answer.' },
  ]);
  // A help message without a completed Mini answer contributes nothing.
  assert.deepEqual(followUpContext([message({ id: 5, kind: 'help', miniResult: null })], 'help'), []);
});

test('chat renders the mode control, the composer, the persistence policy, and no raw endpoint fields', () => {
  const html = renderToStaticMarkup(
    <Chat client={{} as any} workspaceId="ws1" onNavigate={() => {}} />,
  );
  assert.ok(html.includes('ANANSI help'));
  assert.ok(html.includes('My knowledge'));
  assert.ok(html.includes('How conversations are kept'));
  assert.ok(html.includes('Start a new conversation (discards this one)'));
  assert.match(html, /Ask ANANSI Mini for help/);
  assert.ok(html.includes('Checking ANANSI Mini'));
  assert.doesNotMatch(html, /Local inference endpoint|Installed Ollama model|127\.0\.0\.1|11434/);
});

test('answer view renders one answer with citations and a per-answer disclosure toggle', () => {
  const result: any = {
    status: 'answered',
    answer: 'Synthetic grounded answer.',
    citations: [{ title: 'Synthetic note', kind: 'note', memoryId: 'mem1', snippet: 'Synthetic snippet.' }],
    manifest: {
      characterCount: 42,
      compiledPrompt: 'Synthetic compiled prompt.',
      endpoint: 'http://127.0.0.1:11434',
      estimatedTokens: 11,
      modelTag: 'qwen2.5:7b',
      routingReason: 'Synthetic routing.',
      runtimeKind: 'ollama',
      sourceMemories: [{ title: 'Synthetic note' }],
    },
  };
  const html = renderToStaticMarkup(<AnswerView result={result} manifestId="compiled-prompt-7" />);
  assert.ok(html.includes('Synthetic grounded answer.'));
  assert.ok(html.includes('Synthetic note'));
  // The compiled-prompt block renders only after the per-answer toggle opens;
  // the toggle itself is present in the static render.
  assert.ok(html.includes('View What ANANSI Sent (Disclosure)'));
  assert.ok(html.includes('Generated from workspace evidence'));
});

test('my knowledge explains grounding, sealed exclusion, and that chat creates no knowledge', () => {
  const html = renderToStaticMarkup(
    <Knowledge client={{} as any} workspaceId="ws1" workspaceName="Synthetic" onNavigate={() => {}} />,
  );
  assert.ok(html.includes('Documents'));
  assert.ok(html.includes('Notes'));
  assert.ok(html.includes('Memories'));
  assert.ok(html.includes('Chat does not automatically create knowledge'));
  assert.ok(html.includes('Sealed'));
});

test('create hub lists four plain-language tasks with advanced names as secondary labels', () => {
  assert.deepEqual(
    CREATE_TASKS.map((t) => t.id),
    ['ideas', 'collider', 'swarm', 'forge'],
  );
  const html = renderToStaticMarkup(
    <Create client={{} as any} workspaceId="ws1" onNavigate={() => {}} onOpenProject={() => {}} />,
  );
  assert.ok(html.includes('Develop an idea'));
  assert.ok(html.includes('Combine ideas'));
  assert.ok(html.includes('Explore customer reactions'));
  assert.ok(html.includes('Prepare a prototype'));
  assert.ok(html.includes('LEXI-COLLIDER'));
  assert.ok(html.includes('SwarmTank'));
  assert.ok(html.includes('Product Forge'));
  assert.ok(html.includes('Code is never run here'));
});

test('app connections view explains its purpose and keeps the approval-per-call rule', () => {
  const html = renderToStaticMarkup(
    <McpView servers={[]} probes={{}} busyId={null} onProbe={() => {}} onRemove={() => {}} />,
  );
  assert.ok(html.includes('App connections'));
  assert.ok(html.includes('MCP protocol'));
  assert.ok(html.includes('Nothing is invoked automatically'));
  assert.ok(html.includes('remote servers are never called'));
});

test('header offers Connection details before any workspace exists, and Normal nav stays six entries', () => {
  const html = renderToStaticMarkup(
    <Workspace client={null} native={false} connection={<section>stub connection</section>} connected={false} busy={false} />,
  );
  assert.ok(html.includes('Connection details'));
  assert.ok(html.includes('connection-button'));
  const nav = html.slice(html.indexOf('<nav aria-label="Main navigation">'), html.indexOf('</nav>'));
  assert.equal((nav.match(/<button/g) ?? []).length, 6);
  assert.ok(!nav.includes('>Connection<'));
  assert.ok(nav.includes('Decisions'));
  for (const label of ['Chat', 'My knowledge', 'Create', 'Projects', 'Settings']) assert.ok(nav.includes(`>${label}<`));
});

test('header offers Connection details once paired, before workspace setup completes', () => {
  const html = renderToStaticMarkup(
    <Workspace client={{} as any} native={false} connection={<section>stub connection</section>} connected={true} busy={false} />,
  );
  assert.ok(html.includes('Connection details'));
  assert.ok(html.includes('Choose your starting point'));
});
