// Kanz Express — SEO gate for the generated static pages. Runs before every commit.
import fs from 'node:fs/promises';

const SITE = 'https://nxeg.github.io/kanz-express';
const data = JSON.parse(await fs.readFile('data/products.json', 'utf8'));
const P = data.products;
const cats = data.categories.filter(c => c.count);
const fail = [];
const note = [];

const read = f => fs.readFile(f, 'utf8');
const files = [...P.map(p => `p/${p.id}.html`), ...cats.map(c => `c/${c.id}.html`)];
const html = {};
for (const f of files) { try { html[f] = await read(f); } catch { fail.push(`missing file ${f}`); } }

const titles = new Map(), descs = new Map(), bodies = new Map();
for (const [f, h] of Object.entries(html)) {
  const title = (h.match(/<title>([\s\S]*?)<\/title>/) || [, ''])[1].trim();
  const desc = (h.match(/<meta name="description" content="([\s\S]*?)"/) || [, ''])[1];
  if (!title) fail.push(`${f}: no title`);
  if (title.length > 60) fail.push(`${f}: title ${title.length} chars`);
  if (titles.has(title)) fail.push(`${f}: duplicate title with ${titles.get(title)}`); else titles.set(title, f);
  if (desc.length < 120 || desc.length > 155) fail.push(`${f}: description ${desc.length} chars`);
  if (descs.has(desc)) fail.push(`${f}: duplicate description with ${descs.get(desc)}`); else descs.set(desc, f);

  const h1 = (h.match(/<h1[\s>]/g) || []).length;
  if (h1 !== 1) fail.push(`${f}: ${h1} h1 tags`);
  const h2 = (h.match(/<h2[\s>]/g) || []).length;
  if (h2 < 3) fail.push(`${f}: only ${h2} h2`);

  const canon = (h.match(/<link rel="canonical" href="([^"]+)"/g) || []);
  if (canon.length !== 1) fail.push(`${f}: ${canon.length} canonical tags`);
  else {
    const cu = canon[0].match(/href="([^"]+)"/)[1];
    const expect = `${SITE}/${f}`;
    if (cu !== expect) fail.push(`${f}: canonical ${cu} != ${expect}`);
  }
  if (!/lang="ar"/.test(h) || !/dir="rtl"/.test(h)) fail.push(`${f}: lang/dir`);

  // every img needs alt; cover image must not be lazy
  for (const m of h.matchAll(/<img\b[^>]*>/g)) {
    if (!/\balt="[^"]+"/.test(m[0])) fail.push(`${f}: img without alt`);
    if (!/\bwidth="\d+"/.test(m[0]) || !/\bheight="\d+"/.test(m[0])) fail.push(`${f}: img without width/height`);
  }
  const cover = h.match(/<img class="pdp-main"[^>]*>/);
  if (cover && /loading="lazy"/.test(cover[0])) fail.push(`${f}: cover image is lazy`);

  // JSON-LD must parse and the offer price must equal the visible price
  const blocks = [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => m[1]);
  if (!blocks.length) fail.push(`${f}: no JSON-LD`);
  let product = null;
  for (const b of blocks) {
    let j; try { j = JSON.parse(b); } catch { fail.push(`${f}: JSON-LD does not parse`); continue; }
    if (j['@type'] === 'Product') product = j;
    if (j['@type'] === 'BreadcrumbList' && (j.itemListElement || []).length < 3) fail.push(`${f}: breadcrumb too short`);
  }
  if (/aggregateRating/.test(h)) fail.push(`${f}: aggregateRating present (source counts are not exact)`);
  if (f.startsWith('p/')) {
    if (!product) fail.push(`${f}: no Product JSON-LD`);
    else {
      for (const k of ['name', 'image', 'description', 'sku', 'brand', 'offers']) if (!product[k]) fail.push(`${f}: JSON-LD missing ${k}`);
      const off = product.offers || {};
      for (const k of ['price', 'priceCurrency', 'availability', 'url', 'priceValidUntil']) if (!off[k]) fail.push(`${f}: offer missing ${k}`);
      if (off.priceCurrency !== 'EGP') fail.push(`${f}: currency ${off.priceCurrency}`);
      const p = P.find(x => `p/${x.id}.html` === f);
      const visible = h.match(/<span class="now">([\d,]+) ج<\/span>/);
      const visNum = visible ? Number(visible[1].replace(/,/g, '')) : null;
      if (visNum !== null && Number(off.price) !== visNum) fail.push(`${f}: JSON-LD price ${off.price} != visible ${visNum}`);
      if (product.name !== p.titleAr) fail.push(`${f}: JSON-LD name mismatch`);
      if (!/السعر بتاريخ \d{1,2} [\u0600-\u06FF]+ \d{4}/.test(h)) fail.push(`${f}: no price date`);
    }
  }

  // visible body fingerprint
  const body = h.split('<main')[1].split('</main>')[0].replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  if (bodies.has(body)) fail.push(`${f}: duplicate body with ${bodies.get(body)}`); else bodies.set(body, f);
  if (body.split(/\s+/).length < 250) fail.push(`${f}: only ${body.split(/\s+/).length} visible words`);
}

// orphan check: crawl from the home page through the links the HTML actually contains
const home = await read('index.html');
const reach = new Set();
const queue = [['index.html', home]];
const seenPages = new Set(['index.html']);
const localTarget = (from, href) => {
  if (/^(https?:|mailto:|#)/.test(href)) return null;
  let p = href.split('#')[0].split('?')[0];
  if (!p) return null;
  let abs = false;
  if (p.startsWith('/kanz-express/')) { p = p.slice('/kanz-express/'.length); abs = true; }
  else if (p.startsWith('/')) { p = p.slice(1); abs = true; }
  const base = from.includes('/') ? from.split('/').slice(0, -1).join('/') + '/' : '';
  const full = abs ? p : base + p;
  return full.replace(/\/$/, '/index.html');
};
while (queue.length) {
  const [f, h] = queue.pop();
  for (const m of h.matchAll(/href="([^"]+)"/g)) {
    const t = localTarget(f, m[1]);
    if (!t) continue;
    reach.add(t);
    if (!seenPages.has(t) && html[t] !== undefined) { seenPages.add(t); queue.push([t, html[t]]); }
  }
}
for (const f of files) if (!reach.has(f)) fail.push(`${f}: orphan (not linked from anywhere crawlable)`);

// no page may show an old price as if it were current: older than 3 days needs the explicit line
const BUILD_DAY = process.env.BUILD_DAY || new Date().toISOString().slice(0, 10);
const stalePages = [];
for (const p of P) {
  const d = (p.verifiedAt || '').slice(0, 10);
  const age = d ? Math.floor((Date.parse(BUILD_DAY) - Date.parse(d)) / 86400000) : 999;
  if (age <= 3) continue;
  const h = html[`p/${p.id}.html`] || '';
  if (!h.includes('stale-price')) fail.push(`p/${p.id}.html: price ${d} is ${age} days old and the page does not say so (missing stale-price line)`);
  else stalePages.push(p.id);
}
note.push(`stale-price line on ${stalePages.length} page(s)`);

// every category page must be linked straight from the home page's HTML, not only reachable through other pages
const homeHrefs = [...home.matchAll(/href="([^"]+)"/g)].map(m => m[1]);
for (const c of cats) {
  if (!homeHrefs.some(h => localTarget('index.html', h) === `c/${c.id}.html`)) fail.push(`c/${c.id}.html: not linked from the home page HTML`);
}

// sitemap coverage
const sm = await read('sitemap.xml');
const locs = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
for (const f of files) if (!locs.includes(`${SITE}/${f}`)) fail.push(`${f}: not in sitemap`);
if (!locs.includes(`${SITE}/`)) fail.push('sitemap missing home');
const robots = await read('robots.txt');
if (!robots.includes('Sitemap:')) fail.push('robots.txt has no sitemap');

note.push(`pages ${files.length} (${P.length} products + ${cats.length} categories), sitemap ${locs.length} urls`);
if (fail.length) { console.error('SEO GATE FAILED:\n' + fail.slice(0, 40).join('\n')); process.exit(1); }
console.log('SEO PASS — ' + note.join('; '));
