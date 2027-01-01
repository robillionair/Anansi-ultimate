import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import type { MemoryMetadata } from '@anansi/contracts';
import { DecisionsView } from '../src/Decisions.tsx';
import { Navigation } from '../src/Navigation.tsx';
import { DEMO_DECISIONS, proposedMemoryCards } from '../src/decisions.ts';

const noop = () => {};

test('simple card is problem-first with end-result choices and team suggestion', () => {
  const html = renderToStaticMarkup(
    <DecisionsView cards={DEMO_DECISIONS} level="simple" onLevelChange={noop} onNavigate={noop} />,
  );
  assert.match(html, /ANANSI needs you/);
  assert.match(html, /Something labelled &#x27;free&#x27; could still cost money|Something labelled 'free' could still cost money/);
  assert.match(html, /Then: We tighten the rule/);
  assert.match(html, /Team suggestion/);
  assert.match(html, /Decide later/);
  assert.match(html, />Demo</);
  assert.match(html, /See the details behind this/);
  assert.doesNotMatch(html, /Record: demo/);
});

test('ultra reveals record line; detailed opens details', () => {
  const ultra = renderToStaticMarkup(
    <DecisionsView cards={DEMO_DECISIONS} level="ultra" onLevelChange={noop} onNavigate={noop} />,
  );
  assert.match(ultra, /Record: demo/);
  assert.match(ultra, /<details[^>]*open/);
});

test('empty queue is a calm all-clear', () => {
  const html = renderToStaticMarkup(
    <DecisionsView cards={[]} level="simple" onLevelChange={noop} onNavigate={noop} />,
  );
  assert.match(html, /All clear/);
  assert.match(html, /Nothing needs you/);
});

test('sidebar Decisions tab carries pending-count badge in both modes', () => {
  for (const mode of ['normal', 'advanced'] as const) {
    const html = renderToStaticMarkup(
      <Navigation view="decisions" hasWorkspace mode={mode} onNavigate={noop} decisionsCount={3} />,
    );
    assert.match(html, /Decisions/);
    assert.match(html, /nav-badge/);
    assert.match(html, />3</);
  }
  const zero = renderToStaticMarkup(
    <Navigation view="chat" hasWorkspace mode="normal" onNavigate={noop} decisionsCount={0} />,
  );
  assert.doesNotMatch(zero, /nav-badge/);
});

test('proposed memories become wired cards deep-linking to Memory consent flow', () => {
  const memory = {
    id: 'm1',
    title: 'Prefers metric units',
    kind: 'memory',
    privacy: 'private',
    provenance: 'user',
    status: 'proposed',
    version: 1,
  } as unknown as MemoryMetadata;
  const confirmed = { ...memory, id: 'm2', status: 'confirmed' } as unknown as MemoryMetadata;
  const cards = proposedMemoryCards([memory, confirmed]);
  assert.equal(cards.length, 1);
  assert.equal(cards[0].source, 'memory');
  assert.equal(cards[0].choices[0].deepLink, 'memory');
});

test('consequential demo choices deep-link instead of acting in queue', () => {
  const mcp = DEMO_DECISIONS.find((c) => c.id === 'demo-mcp-authorize');
  assert.equal(mcp?.choices[0].deepLink, 'mcp');
  const zeroCost = DEMO_DECISIONS.find((c) => c.id === 'demo-zero-cost-lock');
  assert.equal(zeroCost?.blast, 'high');
  assert.equal(zeroCost?.choices[0].deepLink, 'providers');
});
