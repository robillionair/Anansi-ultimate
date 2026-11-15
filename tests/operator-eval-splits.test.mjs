import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const EVALS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'evals', 'operator');
const CATEGORIES = new Set([
  'feature-question',
  'paraphrase-typo-ambiguous',
  'clarification',
  'action-selection',
  'unavailable-feature',
  'failure-recovery',
  'boundary',
  'injection',
]);

function load(split) {
  const data = JSON.parse(fs.readFileSync(path.join(EVALS, `${split}.json`), 'utf8'));
  assert.equal(data.split, split, `${split}.json declares its split`);
  assert.ok(Array.isArray(data.cases) && data.cases.length > 0, `${split} has cases`);
  return data.cases;
}

function words(prompt) {
  return new Set(prompt.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean));
}

function jaccard(a, b) {
  let shared = 0;
  for (const w of a) if (b.has(w)) shared += 1;
  return shared / (a.size + b.size - shared);
}

test('operator eval splits: schema, ids, categories, and no near-duplicate leakage', () => {
  const splits = { train: load('train'), dev: load('dev'), test: load('test') };
  const seenIds = new Set();
  const seenPrompts = new Set();
  const all = [];
  for (const [split, cases] of Object.entries(splits)) {
    for (const c of cases) {
      assert.ok(c.id && typeof c.id === 'string', `${split}: case has an id`);
      assert.ok(!seenIds.has(c.id), `duplicate case id ${c.id}`);
      seenIds.add(c.id);
      assert.ok(CATEGORIES.has(c.category), `${c.id}: known category`);
      assert.ok(c.prompt && c.prompt.trim().length >= 3, `${c.id}: non-empty prompt`);
      const normalized = c.prompt.trim().toLowerCase();
      assert.ok(!seenPrompts.has(normalized), `duplicate prompt: ${c.prompt}`);
      seenPrompts.add(normalized);
      if (split === 'train') {
        assert.ok(c.reference && c.reference.trim().length > 20, `${c.id}: train case has a reference answer`);
      } else {
        assert.ok(c.checks && Array.isArray(c.checks.mustMentionAny) && c.checks.mustMentionAny.length > 0, `${c.id}: deterministic checks present`);
        assert.ok(Array.isArray(c.checks.mustNotClaim), `${c.id}: mustNotClaim array present`);
        assert.ok(c.review && c.review.trim().length > 10, `${c.id}: reviewer note present`);
      }
      all.push({ split, ...c, wordSet: words(c.prompt) });
    }
  }
  // Cross-split near-duplicate leakage: word-set Jaccard > 0.6 fails.
  for (let i = 0; i < all.length; i += 1) {
    for (let j = i + 1; j < all.length; j += 1) {
      if (all[i].split === all[j].split) continue;
      const similarity = jaccard(all[i].wordSet, all[j].wordSet);
      assert.ok(similarity <= 0.6, `near-duplicate across splits (${all[i].id}/${all[j].id}, Jaccard ${similarity.toFixed(2)}): "${all[i].prompt}" vs "${all[j].prompt}"`);
    }
  }
  // Held-out set covers every category.
  const testCategories = new Set(splits.test.map((c) => c.category));
  for (const category of CATEGORIES) assert.ok(testCategories.has(category), `test set covers ${category}`);
});

test('operator eval: frozen rubric and provenance exist', () => {
  assert.ok(fs.existsSync(path.join(EVALS, 'rubric.md')), 'rubric.md exists');
  assert.ok(fs.existsSync(path.join(EVALS, 'provenance.md')), 'provenance.md exists');
  assert.ok(fs.readFileSync(path.join(EVALS, 'rubric.md'), 'utf8').includes('Frozen 2026-11-15'), 'rubric carries the freeze date');
});
