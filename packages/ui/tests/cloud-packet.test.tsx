import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { DecisionsView } from '../src/Decisions.tsx';
import { DEMO_DECISIONS } from '../src/decisions.ts';
import {
  DEMO_FAKE_SECRET,
  DEMO_PACKET_BLOCKED,
  DEMO_PACKET_CLEAN,
  DEMO_PROPOSAL,
  inspectPacket,
  previewPacket,
  redactText,
  verifyProposal,
  type CloudPacket,
} from '../src/cloud-packet.ts';

const NOW = new Date('2027-01-01T21:00:00.000Z');

function packetWith(content: string, extra: Partial<CloudPacket> = {}): CloudPacket {
  return {
    ...DEMO_PACKET_CLEAN,
    id: 'packet-test',
    items: [
      { id: 'i1', label: 'Notes', content, classification: 'standard', included: true },
    ],
    ...extra,
  };
}

test('clean packet passes and may be sent; preview splits leaves/stays', () => {
  const verdict = inspectPacket(DEMO_PACKET_CLEAN, NOW);
  assert.equal(verdict.status, 'clear');
  assert.equal(verdict.canSend, true);
  assert.deepEqual(verdict.findings, []);
  const preview = previewPacket(DEMO_PACKET_CLEAN);
  assert.deepEqual(preview.leaves.map((i) => i.label), ['Release notes draft', 'Question for the model']);
  assert.deepEqual(preview.stays.map((i) => i.label), ['Private journal entry', 'Sealed record']);
  assert.match(preview.destination, /Synthetic/);
  assert.ok(preview.purpose.length > 0 && preview.expiresAt.length > 0);
});

test('injected secret is caught, blocked red, and never echoed', () => {
  const verdict = inspectPacket(DEMO_PACKET_BLOCKED, NOW);
  assert.equal(verdict.status, 'blocked');
  assert.equal(verdict.canSend, false);
  assert.ok(verdict.findings.some((f) => f.id.startsWith('api-key-shape') && f.severity === 'blocked'));
  assert.match(verdict.plain, /must not be sent/);
  const serialised = JSON.stringify({ verdict, preview: previewPacket(DEMO_PACKET_BLOCKED) });
  assert.ok(!serialised.includes(DEMO_FAKE_SECRET), 'raw secret must not appear in findings/preview');
  assert.match(previewPacket(DEMO_PACKET_BLOCKED).leaves[0].redactedContent, /\[redacted: api key\]/);
});

test('secret assignment and bearer token shapes are blocked', () => {
  for (const content of ['password = hunter2demo', 'Authorization: Bearer abcdefghijklmnop']) {
    const verdict = inspectPacket(packetWith(content), NOW);
    assert.equal(verdict.status, 'blocked', content);
    assert.equal(verdict.canSend, false, content);
  }
});

test('PII patterns are amber and never send until removed', () => {
  const cases = [
    'Contact demo.person@example.invalid for details',
    'IBAN EE38 2200 2210 2014 5685',
    'Call +372 5555 0100 tomorrow',
  ];
  for (const content of cases) {
    const verdict = inspectPacket(packetWith(content), NOW);
    assert.equal(verdict.status, 'amber', content);
    assert.equal(verdict.canSend, false, content);
    assert.match(verdict.plain, /Held/);
  }
  assert.equal(redactText('mail demo.person@example.invalid'), 'mail [redacted: email address]');
});

test('policy blocks: private/sealed included, expired, missing destination/purpose, empty', () => {
  const priv = packetWith('ordinary text', {
    items: [{ id: 'i1', label: 'Journal', content: 'ordinary text', classification: 'private', included: true }],
  });
  assert.equal(inspectPacket(priv, NOW).status, 'blocked');
  const sealed = packetWith('ordinary text', {
    items: [{ id: 'i1', label: 'Vault', content: 'ordinary text', classification: 'sealed', included: true }],
  });
  assert.equal(inspectPacket(sealed, NOW).status, 'blocked');
  assert.equal(inspectPacket(packetWith('ok', { expiresAt: '2026-12-31T00:00:00.000Z' }), NOW).status, 'blocked');
  assert.equal(inspectPacket(packetWith('ok', { destination: '' }), NOW).canSend, false);
  assert.equal(inspectPacket(packetWith('ok', { purpose: ' ' }), NOW).canSend, false);
  assert.equal(inspectPacket(packetWith('ok', { items: [] }), NOW).canSend, false);
});

test('proposal-only return: clean proposal verified locally, nothing executed', () => {
  const verdict = verifyProposal(DEMO_PROPOSAL, DEMO_PACKET_CLEAN);
  assert.equal(verdict.status, 'pass');
  assert.match(verdict.plain, /nothing has run/);
  assert.ok(verdict.checks.some((c) => c.id === 'proposal-not-executed' && c.pass));
});

test('dirty proposal is amber: unbacked claim, already-executed, wrong packet', () => {
  const unbacked = {
    ...DEMO_PROPOSAL,
    workItem: { ...DEMO_PROPOSAL.workItem, claims: [{ text: 'Trust me', evidenceIds: [] }] },
  };
  assert.equal(verifyProposal(unbacked, DEMO_PACKET_CLEAN).status, 'amber');
  const executed = {
    ...DEMO_PROPOSAL,
    workItem: { ...DEMO_PROPOSAL.workItem, status: 'done' as const },
  };
  const v = verifyProposal(executed, DEMO_PACKET_CLEAN);
  assert.equal(v.status, 'amber');
  assert.ok(v.checks.some((c) => c.id === 'proposal-not-executed' && !c.pass));
  const wrongPacket = { ...DEMO_PROPOSAL, packetId: 'packet-other' };
  assert.equal(verifyProposal(wrongPacket, DEMO_PACKET_CLEAN).status, 'amber');
});

test('packet card renders preview in Simple; blocked card disables approve', () => {
  const clean = DEMO_DECISIONS.find((c) => c.id === 'demo-cloud-packet');
  assert.ok(clean?.packet);
  const html = renderToStaticMarkup(
    <DecisionsView cards={[clean!]} level="simple" onLevelChange={() => {}} onNavigate={() => {}} />,
  );
  assert.match(html, /What would leave/);
  assert.match(html, /What stays on this computer/);
  assert.match(html, /Synthetic demo provider/);
  assert.match(html, /nothing secret or personal found/);
  assert.match(html, /Demo/);

  const blocked = DEMO_DECISIONS.find((c) => c.id === 'demo-cloud-packet-blocked');
  const blockedHtml = renderToStaticMarkup(
    <DecisionsView cards={[blocked!]} level="detailed" onLevelChange={() => {}} onNavigate={() => {}} />,
  );
  assert.match(blockedHtml, /must not be sent/);
  assert.match(blockedHtml, /disabled=""/);
  assert.match(blockedHtml, /Blocked by the local checker/);
  assert.ok(!blockedHtml.includes(DEMO_FAKE_SECRET), 'raw fake secret must not render');
});

test('proposal card renders as proposal with local verdict', () => {
  const card = DEMO_DECISIONS.find((c) => c.id === 'demo-cloud-proposal');
  const html = renderToStaticMarkup(
    <DecisionsView cards={[card!]} level="simple" onLevelChange={() => {}} onNavigate={() => {}} />,
  );
  assert.match(html, /proposal/);
  assert.match(html, /nothing has run/);
});
