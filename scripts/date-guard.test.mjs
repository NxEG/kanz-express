// Permanent regression test for the future-date guard.
// node scripts/date-guard.test.mjs
import assert from 'node:assert';
import { clampFutureDates } from './date-guard.mjs';

const DAY = '2026-12-26';

// 1. a future lastmod is pulled back to the build day and reported
{
  const p = { id: 'x', updatedAt: '2027-01-05', price: 590 };
  const w = clampFutureDates(p, DAY);
  assert.equal(p.updatedAt, DAY, 'future lastmod clamped');
  assert.equal(w.length, 1, 'one warning');
  assert.match(w[0], /updatedAt/);
}

// 2. nested fields are covered too (curation priceOverrideAt, product meta)
{
  const obj = { products: [{ id: 'a', priceOverrideAt: '2027-03-01T00:00:00Z' }], meta: { builtAt: '2026-12-26T10:00:00Z' } };
  const w = clampFutureDates(obj, DAY);
  assert.equal(obj.products[0].priceOverrideAt, DAY + 'T00:00:00Z', 'nested future date clamped, time kept');
  assert.equal(obj.meta.builtAt, '2026-12-26T10:00:00Z', 'today is left alone');
  assert.equal(w.length, 1);
}

// 3. a clean object produces no warnings and is untouched
{
  const p = { id: 'b', addedAt: '2026-12-20', updatedAt: '2026-12-26', titleAr: 'منتج' };
  const w = clampFutureDates(p, DAY);
  assert.deepEqual(w, [], 'no warnings on clean data');
  assert.deepEqual(p, { id: 'b', addedAt: '2026-12-20', updatedAt: '2026-12-26', titleAr: 'منتج' });
}

console.log('date-guard: 3/3 passed');
