// Daily run: refresh prices for curated products from today's harvest, and queue new candidates.
import fs from 'node:fs/promises';
import { scoreAll } from './select.mjs';

const day = process.argv[2] || new Date().toISOString().slice(0, 10);
const read = async (f, d = null) => { try { return JSON.parse(await fs.readFile(f, 'utf8')); } catch { return d; } };

const raw = await read(`data/raw/${day}.json`);
const catalog = await read('data/products.json');
if (!catalog) { console.error('no catalog'); process.exit(1); }

if (!raw || !raw.items || !raw.items.length) {
  console.log('harvest empty (source blocked or no data) — catalog kept as is');
  process.exit(0);
}

const CUR = catalog.meta.currency || 'EGP';
const sameCur = raw.items.filter(i => (i.currency || i.cur || '') === CUR);
const offCur = raw.items.length - sameCur.length;
if (offCur > 0) console.log(`skipped ${offCur} rows whose currency is not ${CUR} (runner geo shows another currency)`);
if (!sameCur.length) {
  console.log(`no ${CUR}-priced rows in this harvest — catalog kept as is, no price refresh, no candidates`);
  process.exit(0);
}
const byId = new Map(sameCur.map(i => [i.id, i]));
let refreshed = 0, missing = [], suspicious = [];
const now = new Date().toISOString();

// A datacenter runner sometimes gets prices with a flat surcharge baked in (shipping/VAT):
// on 2026-12-22 every matched product came back about +267 EGP. Real item prices do not all
// move by the same amount on the same day, so a systematic offset means the feed is not comparable.
const deltas = catalog.products
  .map(p => { const h = byId.get(p.id); return h ? Math.round(h.price) - p.price : null; })
  .filter(v => v !== null);
if (deltas.length >= 5) {
  const sorted = [...deltas].sort((a, b) => a - b);
  const medDelta = sorted[Math.floor(sorted.length / 2)];
  if (Math.abs(medDelta) > 80) {
    console.log(`harvest prices carry a systematic offset (median ${medDelta} EGP over ${deltas.length} matches) - price refresh skipped, catalog kept`);
    catalog.meta.lastRefreshSkipped = now;
    await fs.writeFile('data/products.json', JSON.stringify(catalog, null, 1));
    process.exit(0);
  }
}
// a price read off the product page by a person/agent beats a search-listing price:
// honour curation.priceOverride for 7 days instead of overwriting it with the harvest number
let overrides = {};
try { overrides = JSON.parse(await fs.readFile('data/curation.json', 'utf8')).products || {}; } catch {}
for (const p of catalog.products) {
  const ov = overrides[p.id];
  if (ov && ov.priceOverride && ov.priceOverrideAt) {
    const age = (Date.parse(now) - Date.parse(ov.priceOverrideAt)) / 86400000;
    if (age <= 7) { p.price = Math.round(ov.priceOverride); p.verifiedAt = new Date(ov.priceOverrideAt + 'T12:00:00Z').toISOString(); p.available = ov.available !== false; continue; }
  }
  const hit = byId.get(p.id);
  if (!hit) { missing.push(p.id); continue; }
  const changed = Math.round(hit.price) !== p.price;
  // a listing's cheapest variant can move far in a day; a 3x jump is a variant/currency
  // artifact, not a real price, so keep the verified price and flag it for a human look
  if (p.price && Math.abs(Math.round(hit.price) - p.price) > Math.max(80, p.price * 0.4)) {
    suspicious.push(`${p.id} ${p.price} -> ${Math.round(hit.price)}`);
    continue;
  }
  p.price = Math.round(hit.price);
  // never let a price rise leave a sell recommendation below cost
  const floor = Math.round(p.price * 1.6);
  if (p.sellEstimate && p.sellEstimate.low < floor) {
    p.sellEstimate = { low: floor, high: Math.max(p.sellEstimate.high, Math.round(floor * 1.35)) };
  }
  p.sold = hit.sold;
  p.rating = hit.rating;
  p.reviews = hit.reviews;
  p.freeShip = !!hit.freeShip;
  p.verifiedAt = now;
  if (changed) { p.priceChangedAt = now; refreshed++; }
}
catalog.meta.updatedAt = now;
catalog.meta.day = day;
catalog.meta.poolSize = Math.max(catalog.meta.poolSize || 0, raw.items.length);
await fs.writeFile('data/products.json', JSON.stringify(catalog, null, 1));

// candidate queue for the human/agent editor: qualified products not yet curated
const curated = new Set(catalog.products.map(p => p.id));
const en = await read(`data/raw/${day}-en.json`, {});
const items = sameCur.map(i => ({ ...i, titleEn: en[i.id]?.en || i.titleEn || i.title }));
const scored = scoreAll({ items }).filter(p => !curated.has(p.id));
const cands = scored.slice(0, 60).map(p => ({
  id: p.id, cat: p.cat, price: Math.round(p.price), sold: p.sold, rating: p.rating,
  reviews: p.reviews, discount: p.disc, score: p.scores.total, title: p.titleEn || p.title,
  url: `https://www.aliexpress.com/item/${p.id}.html`,
}));
await fs.writeFile('data/candidates.json', JSON.stringify({ day, generatedAt: now, currency: CUR, count: cands.length, candidates: cands }, null, 1));
if (suspicious.length) console.log(`skipped ${suspicious.length} suspicious price jumps: ${suspicious.slice(0, 6).join(' | ')}`);
console.log(`refreshed ${catalog.products.length - missing.length}/${catalog.products.length} products (${refreshed} price changes), ${missing.length} not seen today; ${cands.length} new candidates queued`);
