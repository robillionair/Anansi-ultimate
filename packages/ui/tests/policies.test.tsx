import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { DecisionsView } from '../src/Decisions.tsx';
import { DEMO_DECISIONS } from '../src/decisions.ts';
import {
  DEFAULT_POLICIES,
  DEMO_AUDIT_POOL,
  DEMO_AUDIT_RATE,
  DEMO_AUDIT_SEED,
  DEMO_HEALTH_RECORDS,
  aggregateHealth,
  auditSample,
  batchApprove,
  routeWork,
  type WorkTypePolicy,
} from '../src/policies.ts';

const autonomous: WorkTypePolicy = { workType: 'memory', label: 'Remembering things', mode: 'autonomous' };

test('defaults are conservative: nothing high-impact defaults to autonomous', () => {
  for (const policy of DEFAULT_POLICIES) {
    if (policy.workType !== 'memory') assert.equal(policy.mode, 'approval-required', policy.workType);
  }
  assert.equal(DEFAULT_POLICIES.length, 5);
});

test('blast-radius routing overrides policy', () => {
  assert.equal(routeWork(autonomous, 'high', 'pass').route, 'approval-required');
  assert.match(routeWork(autonomous, 'high', 'pass').reason, /always asks first/);
  assert.equal(routeWork(autonomous, 'medium', 'pass').route, 'supervised');
  assert.equal(routeWork(autonomous, 'low', 'pass').route, 'autonomous');
  assert.equal(routeWork(autonomous, 'low', 'none').route, 'supervised');
});

test('amber verdict never routes autonomous', () => {
  assert.equal(routeWork(autonomous, 'low', 'amber').route, 'approval-required');
  assert.equal(routeWork(autonomous, 'medium', 'amber').route, 'approval-required');
});

test('batch approval: only low-risk passes; high blast radius is blocked', () => {
  const result = batchApprove([
    { id: 'low-pass', blast: 'low', verdict: 'pass' },
    { id: 'high-pass', blast: 'high', verdict: 'pass' },
    { id: 'medium-pass', blast: 'medium', verdict: 'pass' },
    { id: 'low-amber', blast: 'low', verdict: 'amber' },
    { id: 'low-unchecked', blast: 'low', verdict: 'none' },
  ]);
  assert.deepEqual(result.eligible, ['low-pass']);
  assert.deepEqual(
    result.blocked.map((b) => b.id),
    ['high-pass', 'medium-pass', 'low-amber', 'low-unchecked'],
  );
  assert.match(result.blocked[0].reason, /never batch-approved/);
});

test('audit sampling is deterministic seeded and reproducible', () => {
  const first = auditSample(DEMO_AUDIT_POOL, DEMO_AUDIT_RATE, DEMO_AUDIT_SEED);
  const second = auditSample(DEMO_AUDIT_POOL, DEMO_AUDIT_RATE, DEMO_AUDIT_SEED);
  assert.deepEqual(first, second);
  assert.equal(first.length, 5); // 25% of 20
  assert.ok(first.every((id) => DEMO_AUDIT_POOL.includes(id)));
  assert.equal(new Set(first).size, first.length);
  const otherSeed = auditSample(DEMO_AUDIT_POOL, DEMO_AUDIT_RATE, 'another-seed');
  assert.notDeepEqual(otherSeed, first);
});

test('audit sampling rate bounds: 0 none, 1 all, positive rate at least one', () => {
  assert.deepEqual(auditSample(DEMO_AUDIT_POOL, 0, DEMO_AUDIT_SEED), []);
  assert.deepEqual(auditSample(DEMO_AUDIT_POOL, 1, DEMO_AUDIT_SEED), DEMO_AUDIT_POOL);
  assert.equal(auditSample(['only'], 0.01, DEMO_AUDIT_SEED).length, 1);
  assert.deepEqual(auditSample([], 0.5, DEMO_AUDIT_SEED), []);
});

test('aggregate health counts by verdict/mode and decision time', () => {
  const health = aggregateHealth(DEMO_HEALTH_RECORDS);
  assert.equal(health.total, 8);
  assert.deepEqual(health.byVerdict, { pass: 6, amber: 2 });
  assert.deepEqual(health.byMode, { autonomous: 2, supervised: 3, 'approval-required': 3 });
  assert.equal(health.medianDecisionSeconds, 25);
  assert.equal(health.averageDecisionSeconds, 32.1);
  assert.equal(aggregateHealth([]).total, 0);
});

test('policy editor renders plain language in Simple, health only in Detailed', () => {
  const card = DEMO_DECISIONS[0];
  const simple = renderToStaticMarkup(
    <DecisionsView cards={[card]} level="simple" onLevelChange={() => {}} onNavigate={() => {}} />,
  );
  assert.match(simple, /How ANANSI should handle work/);
  assert.match(simple, /Ask me first/);
  assert.match(simple, /Handle on its own/);
  assert.match(simple, /Approve all low-risk waiting/);
  assert.match(simple, /random sample/);
  assert.doesNotMatch(simple, /Aggregate health|Audit sample \(seeded/);

  const detailed = renderToStaticMarkup(
    <DecisionsView cards={[card]} level="detailed" onLevelChange={() => {}} onNavigate={() => {}} />,
  );
  assert.match(detailed, /Health \(synthetic demo data\)/);
  assert.match(detailed, /checker passed 6 · flagged 2/);
  assert.match(detailed, /Audit sample \(seeded, reproducible\): 5 of 20/);
  assert.match(detailed, /High blast radius always asks first/);
});
