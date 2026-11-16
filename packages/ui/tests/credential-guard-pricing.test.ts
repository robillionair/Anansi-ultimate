import test from 'node:test';
import assert from 'node:assert/strict';
import { containsKeyShapedText } from '../src/credentialGuard';
import { formatPricePerMillion, pricingLabel } from '../src/pricing';

test('credential guard: provider key shapes trigger', () => {
  assert.equal(containsKeyShapedText('sk-or-v1-1234567890abcdef1234567890abcdef'), true);
  assert.equal(containsKeyShapedText('my key is sk-1234567890abcdefghij'), true);
  assert.equal(containsKeyShapedText('sk-ant-1234567890abcdefghij'), true);
  assert.equal(containsKeyShapedText('AIzaSyD1234567890abcdefghijklmnop'), true);
  assert.equal(containsKeyShapedText('xai-1234567890abcdefghij'), true);
  assert.equal(containsKeyShapedText('hf_1234567890abcdefghij'), true);
  // Key pasted with surrounding prose still triggers.
  assert.equal(
    containsKeyShapedText('here is the key: sk-or-v1-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa please use it'),
    true,
  );
});

test('credential guard: ordinary text does not trigger', () => {
  assert.equal(containsKeyShapedText('hello, how are you?'), false);
  assert.equal(containsKeyShapedText('I like to ski and skate'), false);
  assert.equal(containsKeyShapedText('the task-antelope ran away'), false);
  assert.equal(containsKeyShapedText('ask-ant-1234567890abcdefghij about it'), false);
  assert.equal(containsKeyShapedText('123e4567-e89b-12d3-a456-426614174000'), false);
  assert.equal(containsKeyShapedText('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'), false);
  // A short prefix with no key tail is not a key.
  assert.equal(containsKeyShapedText('sk-abc'), false);
  assert.equal(containsKeyShapedText('the sk- prefix means nothing here'), false);
  assert.equal(containsKeyShapedText('AIza'), false);
});

test('pricing: per-million formatting is exact string arithmetic', () => {
  assert.equal(formatPricePerMillion('0'), '$0.00');
  assert.equal(formatPricePerMillion('0.0'), '$0.00');
  assert.equal(formatPricePerMillion('0.0000006'), '$0.60');
  assert.equal(formatPricePerMillion('0.0000012'), '$1.20');
  assert.equal(formatPricePerMillion('0.001'), '$1,000.00');
  assert.equal(formatPricePerMillion('12.5'), '$12,500,000.00');
  assert.equal(formatPricePerMillion('0.000000999'), '$1.00');
  assert.equal(formatPricePerMillion('.5'), '$500,000.00');
});

test('pricing: invalid inputs stay unknown', () => {
  assert.equal(formatPricePerMillion(''), null);
  assert.equal(formatPricePerMillion('1e-7'), null);
  assert.equal(formatPricePerMillion('-0.5'), null);
  assert.equal(formatPricePerMillion(' 0.5'), null);
  assert.equal(formatPricePerMillion('0.5 '), null);
  assert.equal(formatPricePerMillion('free'), null);
  assert.equal(formatPricePerMillion('.'), null);
});

test('pricing: model labels', () => {
  assert.equal(pricingLabel({ promptPrice: '0', completionPrice: '0', pricingKnown: true, isFree: true }), 'Free');
  assert.equal(
    pricingLabel({ promptPrice: '0.0000006', completionPrice: '0.0000012', pricingKnown: true, isFree: false }),
    '$0.60 input / $1.20 output per million tokens',
  );
  assert.equal(pricingLabel({ promptPrice: null, completionPrice: null, pricingKnown: false, isFree: false }), 'Pricing unknown');
  assert.equal(pricingLabel({ promptPrice: '0', completionPrice: null, pricingKnown: false, isFree: false }), 'Pricing unknown');
});
