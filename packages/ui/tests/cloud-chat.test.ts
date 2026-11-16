import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildExpectedTarget,
  cloudRequestMessages,
  costClassFor,
  resolveCloudTarget,
  visibleModels,
  type CloudTarget,
} from '../src/cloudChat';
import type { ProviderCatalogEntry, ProviderModelEntry, ProviderStatusResponse } from '@anansi/contracts';

function model(overrides: Partial<ProviderModelEntry> & { id: string }): ProviderModelEntry {
  return { promptPrice: null, completionPrice: null, pricingKnown: false, isFree: false, ...overrides };
}

test('visibleModels: free-only shows exactly the free models', () => {
  const models = [
    model({ id: 'free-one', promptPrice: '0', completionPrice: '0', pricingKnown: true, isFree: true }),
    model({ id: 'cheap:free', promptPrice: '0.0000006', completionPrice: '0.0000012', pricingKnown: true, isFree: false }),
    model({ id: 'unknown-one' }),
    model({ id: 'paid-one', promptPrice: '0.001', completionPrice: '0.002', pricingKnown: true, isFree: false }),
  ];
  const free = visibleModels(models, 'free');
  assert.deepEqual(
    free.visible.map((m) => m.id),
    ['free-one'],
  );
  assert.equal(free.hiddenUnknown, 1);
  const paid = visibleModels(models, 'paid');
  assert.equal(paid.visible.length, 4);
  assert.equal(paid.hiddenUnknown, 0);
});

test('costClassFor derives from pricing, never the name', () => {
  assert.equal(costClassFor(model({ id: 'x:free', promptPrice: '0.001', completionPrice: '0.001', pricingKnown: true })), 'paid');
  assert.equal(costClassFor(model({ id: 'plain', promptPrice: '0', completionPrice: '0', pricingKnown: true, isFree: true })), 'free');
  assert.equal(costClassFor(model({ id: 'mystery' })), 'unknown');
});

function status(overrides: Partial<ProviderStatusResponse> = {}): ProviderStatusResponse {
  return {
    contractVersion: 1,
    providers: [
      {
        provider: 'openrouter',
        displayName: 'OpenRouter',
        baseUrlHost: 'openrouter.ai',
        baseUrl: 'https://openrouter.ai/api/v1',
        locality: 'Cloud',
        enabled: true,
        models: [{ id: 'model-x', cost: 'free' }],
        credentialReference: 'openrouter-abc',
        credentialStored: true,
        connectionVerified: false,
      },
    ],
    orphanedCredentials: [],
    budget: {},
    cloudChatTarget: { provider: 'openrouter', model: 'model-x' },
    ...overrides,
  };
}

const catalog: ProviderCatalogEntry[] = [
  { id: 'openrouter', displayName: 'OpenRouter', locality: 'Cloud', baseUrl: 'https://openrouter.ai/api/v1', status: 'Ready' },
];

test('resolveCloudTarget validates against live status', () => {
  const { target, reason } = resolveCloudTarget(status(), catalog);
  assert.equal(reason, '');
  assert.deepEqual(target, {
    provider: 'openrouter',
    model: 'model-x',
    displayName: 'OpenRouter',
    endpoint: 'https://openrouter.ai/api/v1',
    locality: 'cloud',
    cost: 'free',
  });
  assert.equal(resolveCloudTarget(status({ cloudChatTarget: null }), catalog).target, null);
  assert.equal(resolveCloudTarget(status({ cloudChatTarget: { provider: 'openrouter', model: 'gone' } }), catalog).target, null);
  assert.equal(
    resolveCloudTarget(status({ providers: [] }), catalog).reason,
    'The saved Cloud Chat provider is no longer configured.',
  );
  const disabled = status();
  disabled.providers[0].enabled = false;
  assert.equal(resolveCloudTarget(disabled, catalog).target, null);
  const noCred = status();
  noCred.providers[0].credentialStored = false;
  assert.equal(resolveCloudTarget(noCred, catalog).target, null);
});

test('buildExpectedTarget carries the validated binding', () => {
  const target: CloudTarget = {
    provider: 'openrouter',
    model: 'model-x',
    displayName: 'OpenRouter',
    endpoint: 'https://openrouter.ai/api/v1',
    locality: 'cloud',
    cost: 'paid',
  };
  assert.deepEqual(buildExpectedTarget(target), {
    provider: 'openrouter',
    model: 'model-x',
    endpoint: 'https://openrouter.ai/api/v1',
    locality: 'cloud',
    cost: 'paid',
  });
});

test('cloudRequestMessages bounds and trims context', () => {
  const messages = cloudRequestMessages('follow up?', [
    { question: 'first?', answer: 'a'.repeat(5000) },
    { question: 'second?', answer: 'short' },
  ]);
  assert.equal(messages.length, 5);
  assert.equal(messages[0].role, 'user');
  assert.equal(messages[1].segments[0].text.length, 2000);
  assert.equal(messages[1].segments[0].privacy, 'standard');
  assert.equal(messages[4].segments[0].text, 'follow up?');
  assert.equal(cloudRequestMessages('hello', []).length, 1);
});
