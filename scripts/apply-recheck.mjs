// apply re-checked prices from a browser pass (one JSON object per line: {id, price, noLonger, title, checkedAt})
// into data/curation.json as priceOverride / priceOverrideAt, and record availability.
import fs from 'node:fs/promises';

const src = process.argv[2] || '/tmp/recheck.jsonl';
const checkedAt = process.argv[3] || new Date().toISOString().slice(0, 10);
const lines = (await fs.readFile(src, 'utf8')).split('\n').filter(l => l.trim());
const curation = JSON.parse(await fs.readFile('data/curation.json', 'utf8'));
const products = JSON.parse(await fs.readFile('data/products.json', 'utf8'));
const byId = new Map(products.products.map(p => [p.id, p]));

let changed = 0, same = 0, gone = 0, skipped = 0;
const bigJumps = [];
const deltas = [];
for (const line of lines) {
  let r;
  try { r = JSON.parse(line); } catch { skipped++; continue; }
  const c = curation.products[r.id];
  const p = byId.get(r.id);
  if (!c || !p) { skipped++; continue; }
  if (r.noLonger) {
    c.available = false;
    c.recheckedAt = r.checkedAt || checkedAt;
    gone++;
    continue;
  }
  if (r.price == null || !(r.price > 0)) { skipped++; continue; }
  c.available = true;
  c.recheckedAt = r.checkedAt || checkedAt;
  const before = p.price;
  c.priceOverride = r.price;
  c.priceOverrideAt = r.checkedAt || checkedAt;
  // a jump this big can be a flash promo or another variant on the same page, so it must be
  // read again inside 24h before it stays on the page for a week
  const jump = before > 0 ? Math.abs(r.price - before) / before : 0;
  if (jump > 0.4) {
    const next = new Date(Date.parse(checkedAt) + 86400000).toISOString().slice(0, 10);
    c.recheckConfirmBy = next;
    p.recheckConfirmBy = next;
    bigJumps.push(`${r.id} ${before} -> ${r.price}`);
  } else if (c.recheckConfirmBy) {
    delete c.recheckConfirmBy;
    delete p.recheckConfirmBy;
  }
  if (Math.abs(before - r.price) >= 1) {
    changed++;
    deltas.push(`${r.id} ${before} -> ${r.price}`);
  } else same++;
}
// the catalog is what the site renders, so apply there too (daily.mjs respects a fresh priceOverride)
for (const line of lines) {
  let r; try { r = JSON.parse(line); } catch { continue; }
  const p = byId.get(r.id);
  if (!p) continue;
  if (r.noLonger) {
    p.available = false;
    p.lastPriceAt = (p.verifiedAt || '').slice(0, 10) || null;   // when the price was actually last read
    p.verifiedAt = new Date((r.checkedAt || checkedAt) + 'T12:00:00Z').toISOString();
    p.recheckedAt = r.checkedAt || checkedAt;
    continue;
  }
  if (r.price == null || !(r.price > 0)) continue;
  p.available = true;
  p.price = Math.round(r.price);
  p.verifiedAt = new Date((r.checkedAt || checkedAt) + 'T12:00:00Z').toISOString();
  p.recheckedAt = r.checkedAt || checkedAt;
}
await fs.writeFile('data/curation.json', JSON.stringify(curation, null, 1));
await fs.writeFile('data/products.json', JSON.stringify(products, null, 1));
console.log(`recheck applied: ${lines.length} checked · ${changed} price changed · ${same} same · ${gone} no longer available · ${skipped} skipped`);
if (deltas.length) console.log(deltas.slice(0, 15).join('\n'));
if (bigJumps.length) console.log(`needs a second read within 24h (${bigJumps.length}): ${bigJumps.join(' · ')}`);
