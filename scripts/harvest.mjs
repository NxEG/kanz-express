// Kanz Express — daily harvest from AliExpress search results (public HTML -> embedded itemList JSON)
import fs from 'node:fs/promises';
import path from 'node:path';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export const QUERIES = [
  { q: 'funny gag gift', cat: 'viral' },
  { q: 'novelty prank toy', cat: 'viral' },
  { q: 'kitchen gadget', cat: 'innovative' },
  { q: 'home organization storage', cat: 'home' },
  { q: 'phone accessories gadget', cat: 'tech' },
  { q: 'pet supplies dog cat', cat: 'pets' },
  { q: 'car accessories interior', cat: 'auto' },
  { q: 'home fitness equipment', cat: 'fitness' },
  { q: 'led decor light', cat: 'decor' },
  { q: 'kids educational toy', cat: 'kids' },
  { q: 'cleaning tool brush', cat: 'home' },
  { q: 'desk organizer office', cat: 'office' },
  { q: 'camping outdoor gear', cat: 'outdoor' },
  { q: 'cable organizer', cat: 'tech' },
  { q: 'beauty tool massager', cat: 'care' },
];

const STATE_FILE = 'data/queries-state.json';

async function readState() {
  try { return JSON.parse(await fs.readFile(STATE_FILE, 'utf8')); } catch { return {}; }
}

function extractItems(html) {
  const i = html.indexOf('"itemList":{"content":[');
  if (i < 0) return null;
  const start = html.indexOf('[', i);
  let depth = 0, inStr = false, esc = false;
  for (let p = start; p < html.length; p++) {
    const c = html[p];
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === '[' || c === '{') depth++;
    else if (c === ']' || c === '}') {
      depth--;
      if (depth === 0) {
        try { return JSON.parse(html.slice(start, p + 1)); } catch { return null; }
      }
    }
  }
  return null;
}

function img(u) {
  if (!u) return '';
  if (u.startsWith('//')) return 'https:' + u;
  return u.replace(/^http:/, 'https:');
}

function norm(it, cat, q, seenAt) {
  const price = it?.prices?.salePrice?.minPrice;
  const origRaw = it?.trace?.utLogMap?.originPriceAmount ? Number(it.trace.utLogMap.originPriceAmount) / 100 : null;
  const title = it?.title?.displayTitle || it?.title?.seoTitle || '';
  const pid = String(it?.productId || '');
  if (!pid || !title || !(price > 0)) return null;
  const sp = (it.sellingPoints || []).map(s => (s.materials || []).map(m => m.value).join(' ')).join(' ');
  const gallery = [it?.image?.imgUrl, ...(it.images || []).map(x => x.imgUrl)].map(img).filter(Boolean);
  let store = '';
  try { store = JSON.parse(it?.trace?.custom?.p4pExtendParam || '{}').store_name || ''; } catch {}
  return {
    id: pid,
    title,
    price: Number(price),
    listPrice: origRaw && origRaw > price ? origRaw : null,
    discount: it?.prices?.salePrice?.discount ?? null,
    currency: it?.prices?.salePrice?.currencyCode || 'USD',
    rating: it?.evaluation?.starRating ?? null,
    reviews: it?.evaluation?.evalNumber ?? null,
    sold: it?.trade?.realTradeCount ?? 0,
    isChoice: /choice_atm/i.test(sp) || it?.trace?.utLogMap?.isChoice === true,
    freeShip: /free shipping/i.test(sp),
    fastDelivery: /fastest delivery/i.test(sp),
    store,
    image: img(it?.image?.imgUrl),
    gallery: [...new Set(gallery)].slice(0, 4),
    url: `https://www.aliexpress.com/item/${pid}.html`,
    ad: it?.productType === 'ad',
    cat,
    query: q,
    seenAt,
  };
}

async function fetchQuery(q, cat, page) {
  const slug = q.trim().replace(/\s+/g, '-');
  const url = `https://www.aliexpress.com/w/wholesale-${encodeURIComponent(slug)}.html?SortType=total_tranpro_desc&page=${page}`;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, {
        headers: {
          'user-agent': UA,
          accept: 'text/html,application/xhtml+xml',
          'accept-language': 'en-US,en;q=0.9',
          cookie: 'aep_usuc_f=site=glo&c_tp=EGP&region=EG&b_locale=en_US',
        },
      });
      const html = await res.text();
      const items = extractItems(html);
      if (items && items.length) return { url, items };
      process.stderr.write(`[harvest] ${q} p${page} attempt ${attempt}: no items (status ${res.status}, ${html.length} bytes)\n`);
    } catch (e) {
      process.stderr.write(`[harvest] ${q} p${page} attempt ${attempt} error ${e.message}\n`);
    }
    await new Promise(r => setTimeout(r, 1200 * attempt));
  }
  return { url, items: [] };
}

async function main() {
  const day = process.argv[2] || new Date().toISOString().slice(0, 10);
  const pages = Number(process.argv[3] || 1);
  const retryOnly = process.argv.includes('--retry-only');
  const seenAt = new Date().toISOString();

  const state = await readState();
  // queries that failed before go first, one at a time, so a rate limit does not eat them again
  const failing = QUERIES.filter(x => (state[x.q]?.failCount || 0) > 0);
  const healthy = QUERIES.filter(x => !(state[x.q]?.failCount || 0));
  const queue = retryOnly ? failing : [...failing, ...healthy];

  const out = new Map();
  const perQuery = new Map(); // q -> raw items seen
  let done = 0;

  const take = async (job) => {
    const { items } = await fetchQuery(job.q, job.cat, job.page);
    perQuery.set(job.q, (perQuery.get(job.q) || 0) + items.length);
    for (const it of items) {
      const n = norm(it, job.cat, job.q, seenAt);
      if (!n) continue;
      const prev = out.get(n.id);
      if (prev) {
        prev.hits = (prev.hits || 1) + 1;
        if (!prev.gallery.length) prev.gallery = n.gallery;
      } else out.set(n.id, { ...n, hits: 1 });
    }
    done++;
    process.stdout.write(`[harvest] ${done} ${job.q} p${job.page}: ${items.length} raw\n`);
  };

  // 1. retries of previously failing queries, sequential with a pause
  for (const { q, cat } of queue.slice(0, failing.length)) {
    for (let page = 1; page <= pages; page++) await take({ q, cat, page });
    await new Promise(r => setTimeout(r, 2000));
  }

  // 2. the rest, a few at a time
  const jobs = [];
  for (const { q, cat } of queue.slice(retryOnly ? 0 : failing.length)) {
    for (let page = 1; page <= pages; page++) jobs.push({ q, cat, page });
  }
  // a burst of parallel requests gets the tail of the list blocked; two at a time with a pause
  // keeps every query in the run instead of losing the last five every day
  const CONC = 2;
  const worker = async () => {
    while (jobs.length) {
      await take(jobs.shift());
      await new Promise(r => setTimeout(r, 900));
    }
  };
  await Promise.all(Array.from({ length: CONC }, worker));

  // 3. record which queries failed, and for how many days running
  // a retry run is labelled "<date>-retry" in argv; the failure count must be in DAYS, so a retry
  // on the same calendar date must not count as a second day (that would fake a 3-day block after 2 runs)
  const today = day.slice(0, 10);
  const failedNow = [];
  const attempted = new Set([...perQuery.keys()]);
  for (const { q } of QUERIES) {
    // a query this run never tried is not a failure: only record what was actually attempted
    if (!attempted.has(q)) {
      const s = state[q] || { failCount: 0, days: [] };
      if (s.failCount) failedNow.push({ q, days: s.failCount });
      continue;
    }
    const ok = (perQuery.get(q) || 0) > 0;
    const s = state[q] || { failCount: 0, days: [] };
    if (ok) {
      state[q] = { failCount: 0, days: [] };
    } else {
      const days = [...new Set([...(s.days || []), today])];
      state[q] = { failCount: days.length, days };
      failedNow.push({ q, days: days.length });
    }
  }
  await fs.mkdir('data', { recursive: true });
  await fs.writeFile(STATE_FILE, JSON.stringify(state, null, 1));

  const items = [...out.values()];
  await fs.mkdir('data/raw', { recursive: true });
  await fs.writeFile(path.join('data/raw', `${day}.json`), JSON.stringify({ day, harvestedAt: seenAt, count: items.length, items, coverage: { queries: QUERIES.length, ok: QUERIES.length - failedNow.length, failed: failedNow } }, null, 1));

  const covered = QUERIES.length - failedNow.length;
  console.log(`[harvest] ${items.length} unique products -> data/raw/${day}.json`);
  console.log(`[harvest] coverage ${covered}/${QUERIES.length} queries` + (failedNow.length ? ` — uncovered: ${failedNow.map(f => `${f.q} (${f.days}d)`).join(', ')}` : ''));
  const blocked = failedNow.filter(f => f.days >= 3);
  if (blocked.length) console.log(`[harvest] BLOCKED CATEGORIES (3+ days): ${blocked.map(b => `${b.q} (${b.days}d)`).join(', ')}`);
}

if (process.argv[1] && (process.argv[1].endsWith('harvest.mjs') || process.argv[1].endsWith('harvest2.mjs'))) main();
