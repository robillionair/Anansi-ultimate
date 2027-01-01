import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { DecisionsView } from '../src/Decisions.tsx';
import { DEMO_DECISIONS, memoryDecisionCard } from '../src/decisions.ts';
import { verifyWorkItem, type WorkItem } from '../src/work-items.ts';
import type { MemoryMetadata } from '@anansi/contracts';

const clean: WorkItem = {
  id: 'wi-clean',
  outcome: 'Ship the thing',
  workflow: 'code-delivery',
  blast: 'medium',
  permissions: ['edit UI'],
  budget: { limit: 0, spent: 0, unit: 'EUR' },
  status: 'awaiting-decision',
  claims: [{ text: 'Tests pass', evidenceIds: ['ev1'] }],
  evidence: [{ id: 'ev1', label: 'Tests', ref: '10/10' }],
  artifact: { name: 'tip', declaredHash: 'abc123', actualHash: 'abc123' },
  tests: { passed: 10, total: 10, label: 'UI' },
  scope: { declaredFiles: ['a.ts'], changedFiles: ['a.ts'] },
};

test('clean work item passes every verifier check', () => {
  const v = verifyWorkItem(clean);
  assert.equal(v.status, 'pass');
  assert.ok(v.checks.every((c) => c.pass));
});

test('injected errors are caught and flagged amber, never clean', () => {
  const cases: Array<[string, WorkItem, string]> = [
    ['wrong hash', { ...clean, artifact: { name: 'tip', declaredHash: 'deadbeef', actualHash: 'abc123' } }, 'artifact-hash'],
    ['claim without evidence', { ...clean, claims: [{ text: 'Trust me', evidenceIds: [] }] }, 'claims-evidence'],
    ['claim with missing evidence id', { ...clean, claims: [{ text: 'Trust me', evidenceIds: ['nope'] }] }, 'claims-evidence'],
    ['failing tests', { ...clean, tests: { passed: 9, total: 10, label: 'UI' } }, 'tests'],
    ['no test evidence', { ...clean, tests: { passed: 0, total: 0, label: 'UI' } }, 'tests'],
    ['scope creep', { ...clean, scope: { declaredFiles: ['a.ts'], changedFiles: ['a.ts', 'secret.ts'] } }, 'scope'],
    ['over budget', { ...clean, budget: { limit: 0, spent: 5, unit: 'EUR' } }, 'budget'],
  ];
  for (const [name, item, checkId] of cases) {
    const v = verifyWorkItem(item);
    assert.equal(v.status, 'amber', name);
    assert.ok(v.checks.some((c) => c.id === checkId && !c.pass), name);
    assert.match(v.plain, /did not pass/, name);
  }
});

test('memory card without provenance flags amber; with provenance passes', () => {
  const base = {
    id: 'm1', title: 'T', kind: 'memory', privacy: 'private',
    status: 'proposed', version: 1,
  } as unknown as MemoryMetadata;
  const missing = memoryDecisionCard({ ...base, provenance: '' } as MemoryMetadata);
  assert.equal(verifyWorkItem(missing.workItem!).status, 'amber');
  const present = memoryDecisionCard({ ...base, provenance: 'user' } as MemoryMetadata);
  assert.equal(verifyWorkItem(present.workItem!).status, 'pass');
});

test('injected-error demo card renders flagged in Simple view', () => {
  const card = DEMO_DECISIONS.find((c) => c.id === 'demo-injected-error');
  assert.ok(card?.workItem);
  assert.equal(verifyWorkItem(card!.workItem!).status, 'amber');
  const html = renderToStaticMarkup(
    <DecisionsView cards={[card!]} level="simple" onLevelChange={() => {}} onNavigate={() => {}} />,
  );
  assert.match(html, /did not pass/);
  assert.match(html, /artifact hash matches/);
  assert.doesNotMatch(html, /all \d+ checks passed/);
});

test('detailed view lists verifier checks with pass/fail marks', () => {
  const card = DEMO_DECISIONS.find((c) => c.id === 'demo-checkpoint2-rerun');
  const html = renderToStaticMarkup(
    <DecisionsView cards={[card!]} level="detailed" onLevelChange={() => {}} onNavigate={() => {}} />,
  );
  assert.match(html, /Verifier checks/);
  assert.match(html, /Artifact hash matches/);
  assert.match(html, /checks passed/);
});
