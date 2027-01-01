// Kanz Express — build data/products.json from the scored pool + hand-written curation
import fs from 'node:fs/promises';
import { clampFutureDates } from './date-guard.mjs';

const DAY = process.argv[2] || new Date().toISOString().slice(0, 10);
const STOP = new Set(['for', 'with', 'and', 'the', 'set', 'pcs', 'pc', 'new', 'practical', 'creative', 'multifunctional', 'multi', 'functional']);

const tokens = s => new Set(String(s).toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').split(/[\s-]+/).filter(w => w.length > 3 && !STOP.has(w)));

function overlap(a, b) {
  const A = tokens(a), B = tokens(b);
  let n = 0;
  for (const t of A) if (B.has(t)) n++;
  return n;
}

const round = (n, step = 10) => Math.round(n / step) * step;

async function main() {
  const curation = JSON.parse(await fs.readFile('data/curation.json', 'utf8'));
  const curationDates = clampFutureDates(curation, DAY);
  if (curationDates.length) console.warn(`[date-guard] curation: ${curationDates.length} future date(s) clamped: ${curationDates.join('; ')}`);
  const scored = JSON.parse(await fs.readFile(process.argv[3] || '/tmp/scored2.json', 'utf8'));
  const pool = Array.isArray(scored) ? scored : Object.values(scored);
  const byId = new Map(pool.map(p => [p.id, p]));
  const raw = JSON.parse(await fs.readFile('data/raw/all.json', 'utf8'));
  const rawById = new Map(raw.items.map(p => [p.id, p]));

  let prev = {};
  try { const cur = JSON.parse(await fs.readFile('data/products.json', 'utf8')); prev = Object.fromEntries(cur.products.map(x => [x.id, x])); } catch {}
  // lastmod honesty: a page only carries a modified date when its own data really changed.
  // data/lastmod.json records changes a human made outside the daily diff (e.g. a corrected price).
  let lastmodSeed = {};
  try { lastmodSeed = JSON.parse(await fs.readFile('data/lastmod.json', 'utf8')); } catch {}
  const CHANGED_KEYS = ['price', 'listPrice', 'disc', 'titleAr', 'desc', 'hook', 'sellIdea', 'videoIdea', 'cat', 'tags', 'risks', 'sellEstimate', 'statsVerified'];
  const products = [];
  for (const [id, c] of Object.entries(curation.products)) {
    const p = byId.get(id) || rawById.get(id);
    if (!p) { console.error('missing raw for', id); continue; }
    // a human-verified price beats the harvest feed: the search listing often shows another variant's price
    // a verified price expires: after 7 days the harvest feed takes over again and the page
    // must not keep showing an old number as if it were current
    if (c.priceOverride) {
      const age = c.priceOverrideAt ? (Date.parse(DAY) - Date.parse(c.priceOverrideAt)) / 86400000 : 999;
      if (age <= 7) p.price = c.priceOverride;
      else console.warn(`priceOverride expired for ${id} (set ${c.priceOverrideAt}, ${Math.round(age)}d old) - using harvest price ${p.price}`);
    }
    const titleEn = p.titleEn && /[a-z]/i.test(p.titleEn) ? p.titleEn : (rawById.get(id)?.titleEn || p.title || '');
    // comparables: same category, different product, token overlap, higher price
    const comps = pool
      .filter(q => q.id !== id && q.cat === p.cat && q.price > p.price * 1.05)
      .map(q => ({ q, ov: overlap(titleEn, q.titleEn || q.title) }))
      .filter(x => x.ov >= 1)
      .sort((a, b) => b.ov - a.ov || b.q.sold - a.q.sold)
      .slice(0, 2)
      .map(x => ({
        title: (x.q.titleEn || x.q.title || '').slice(0, 90),
        price: Math.round(x.q.price),
        sold: x.q.sold,
        rating: x.q.rating,
        url: `https://www.aliexpress.com/item/${x.q.id}.html`,
      }));

    // a curated image wins: some products are picked from the older pool and are not in today's feed
    const gallery = [c.image, p.img, ...(p.gallery || []).filter(u => u && u !== p.img)].filter(Boolean).filter((u, i, a) => a.indexOf(u) === i).slice(0, 4);
    products.push({
      id,
      cat: c.cat || p.cat,
      catMedian: Math.round(p.catMedian || 0),
      // verified on the AliExpress product page (exact review count, rating, sold floor)
      statsVerified: c.stats || null,
      ratingVerified: c.stats?.rating ?? null,
      reviewsExact: c.stats?.reviews ?? null,
      soldFloor: c.stats?.soldFloor ?? null,
      type: c.type || 'value',
      titleAr: c.titleAr,
      titleEn: titleEn.slice(0, 220),
      hook: c.hook,
      desc: c.desc,
      why: c.why,
      sellIdea: c.sellIdea,
      videoIdea: c.videoIdea,
      risks: c.risks || [],
      tags: c.tags || [],
      price: Math.round(p.price),
      listPrice: p.price > 0 && p.disc > 0 ? Math.round(p.price / (1 - p.disc / 100)) : null,
      disc: p.disc || 0,
      currency: 'EGP',
      sold: p.sold,
      rating: p.rating,
      reviews: p.reviews,
      freeShip: !!p.freeShip,
      choice: !!p.isChoice,
      image: gallery[0],
      gallery,
      url: `https://www.aliexpress.com/item/${id}.html`,
      addedAt: prev[id]?.addedAt || DAY,
      // a re-check (browser read of the product page) is the newest verification there is.
      // No re-check and no earlier read means no date: the page says nothing rather than
      // stamping the build's own clock as if a human had read the product that day.
      verifiedAt: c.recheckedAt ? new Date(c.recheckedAt).toISOString() : (prev[id]?.verifiedAt || null),
      available: c.available !== false,
      recheckedAt: c.recheckedAt || null,
      scores: p.scores,
      comparables: comps,
      retail: c.retail || null,
      sellEstimate: (() => {
        let e = c.sellEstimate || { low: round(p.price * 1.8), high: round(p.price * 2.4) };
        const floor = round(p.price * 1.6);
        if (e.low < floor) e = { low: floor, high: Math.max(e.high, round(floor * 1.35)) };
        return e;
      })(),
      halal: 'لا مخالفات: لا كحول ولا تبغ ولا قمار ولا محتوى غير لائق — مراجعة يدوية على العنوان والصور.',
    });
  }

  // attach an honest updatedAt: only when this build changed the page's own data, or a
  // human-recorded change exists in data/lastmod.json. No change -> no date at all.
  for (const prod of products) {
    const old = prev[prod.id];
    const changed = !!old && CHANGED_KEYS.some(k => JSON.stringify(old[k] ?? null) !== JSON.stringify(prod[k] ?? null));
    // the newest real change wins: today's data change, a human-recorded change, or the previous one
    const stamp = [changed ? DAY : null, lastmodSeed[prod.id], old?.updatedAt]
      .filter(Boolean).sort().pop() || null;
    // a page cannot have changed after this build: never publish a future date
    const safe = stamp && stamp > DAY ? DAY : stamp;
    if (safe) prod.updatedAt = safe; else delete prod.updatedAt;
  }
  // every product must belong to a real category page, otherwise pages.mjs dies later
  const known = new Set(curation.categories.map(c => c.id));
  const orphans = products.filter(p => !known.has(p.cat));
  if (orphans.length) {
    console.error(`[build] FAIL: ${orphans.length} product(s) in an unknown category: ${[...new Set(orphans.map(p => p.cat))].join(', ')} - add the category to data/curation.json first`);
    process.exit(1);
  }
  products.sort((a, b) => b.scores.total - a.scores.total);
  const cats = curation.categories.map(c => ({ ...c, count: products.filter(p => p.cat === c.id).length }));
  const days = [...new Set(products.map(p => p.addedAt))].sort().reverse();

  const out = {
    meta: {
      site: 'كنز إكسبريس',
      // the newest real read in the catalogue, never the build's clock: the footer's
      // "last updated" must move when the data moves and stay put otherwise
      updatedAt: products.map(x => x.verifiedAt).filter(Boolean).sort().pop() || null,
      day: DAY,
      currency: 'EGP',
      source: 'AliExpress',
      poolSize: raw.items.length,
      qualified: pool.length,
      methodVersion: '1.0',
    },
    categories: cats,
    days,
    products,
  };
  await fs.mkdir('data', { recursive: true });
  // last line of defence: no published field may carry a date after the build day
  const dateWarnings = clampFutureDates(out, DAY);
  if (dateWarnings.length) {
    console.warn(`[date-guard] ${dateWarnings.length} future date(s) clamped:`);
    for (const w of dateWarnings) console.warn('  ' + w);
  }
  await fs.writeFile('data/products.json', JSON.stringify(out, null, 1));
  console.log(`built ${products.length} products, ${cats.filter(c => c.count).length} categories, ${(JSON.stringify(out).length / 1024).toFixed(1)} KB, future-date warnings ${dateWarnings.length}`);
  for (const p of products.slice(0, 3)) console.log(p.scores.total, p.price, p.comparables.length, p.titleAr);
}

main();
