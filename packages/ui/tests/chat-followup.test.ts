import test from 'node:test';
import assert from 'node:assert/strict';
import { followUpContext, type ChatMessage } from '../src/Chat';

function message(overrides: Partial<ChatMessage>): ChatMessage {
  return {
    id: 1,
    kind: 'help',
    question: 'q',
    state: 'done',
    partial: '',
    result: null,
    miniResult: null,
    error: '',
    context: [],
    savedNote: false,
    ...overrides,
  };
}

const guidanceResult = {
  contractVersion: 1 as const,
  answer: 'Backups keep a copy of your workspace.',
  model: 'ANANSI guidance',
  catalogueVersion: 1,
};

test('follow-up context includes deterministic guidance answers in help mode', () => {
  const messages = [
    message({ id: 1, question: 'What does Backups do?', miniResult: guidanceResult, deterministic: true }),
    message({
      id: 2,
      question: 'What is SwarmTank?',
      miniResult: { ...guidanceResult, answer: 'SwarmTank explores customer reactions.' },
    }),
  ];
  assert.deepEqual(followUpContext(messages, 'help'), [
    { question: 'What does Backups do?', answer: 'Backups keep a copy of your workspace.' },
    { question: 'What is SwarmTank?', answer: 'SwarmTank explores customer reactions.' },
  ]);
});

test('follow-up context excludes other modes and unfinished turns', () => {
  const messages = [
    message({ id: 1, kind: 'knowledge', question: 'notes?', result: null, miniResult: guidanceResult }),
    message({ id: 2, question: 'stopped?', state: 'stopped', miniResult: guidanceResult, deterministic: true }),
    message({ id: 3, question: 'failed?', state: 'failed', miniResult: guidanceResult }),
    message({ id: 4, question: 'done?', miniResult: guidanceResult, deterministic: true }),
  ];
  assert.deepEqual(followUpContext(messages, 'help'), [
    { question: 'done?', answer: 'Backups keep a copy of your workspace.' },
  ]);
});
