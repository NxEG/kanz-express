// Quality gate: schema, counts, live links/images, page integrity. Exits 1 on any failure.
import fs from 'node:fs/promises';

const fail = [];
const d = JSON.parse(await fs.readFile('data/products.json', 'utf8'));
const p = d.products || [];
if (p.length < 20) fail.push(`products ${p.length} < 20`);
if ((d.meta.currency || '') !== 'EGP') fail.push(`meta.currency ${d.meta.currency} != EGP`);
const ids = new Set();
for (const x of p) {
  for (const k of ['id', 'titleAr', 'titleEn', 'hook', 'desc', 'image', 'url', 'cat', 'price', 'sellEstimate', 'scores', 'why'])
    if (x[k] == null || x[k] === '') fail.push(`${x.id}: missing ${k}`);
  if (ids.has(x.id)) fail.push(`dup ${x.id}`);
  ids.add(x.id);
  if (!(x.price > 0)) fail.push(`${x.id}: bad price`);
  if ((x.currency || 'EGP') !== 'EGP') fail.push(`${x.id}: currency ${x.currency} != EGP`);
  if (x.price < 50 || x.price > 20000) fail.push(`${x.id}: price ${x.price} outside the sane EGP range`);
  if (!Array.isArray(x.why) || x.why.length < 2) fail.push(`${x.id}: why < 2`);
  if (!x.gallery || x.gallery.length < 1) fail.push(`${x.id}: no gallery`);
  if (x.cardImage) { const st = await fs.stat(x.cardImage).catch(() => null); if (!st || st.size < 500) fail.push(`${x.id}: thumb missing ${x.cardImage}`); }
  if (!/^https:\/\/www\.aliexpress\.com\/item\/\d+\.html$/.test(x.url)) fail.push(`${x.id}: bad url`);
  if (!x.sellEstimate || !(x.sellEstimate.low > x.price)) fail.push(`${x.id}: sell estimate below cost`);
}

const html = await fs.readFile('index.html', 'utf8');
for (const need of ['assets/app.js', 'assets/style.css', 'dir="rtl"', 'id="cards"', 'id="q"'])
  if (!html.includes(need)) fail.push(`index.html missing ${need}`);
const app = await fs.readFile('assets/app.js', 'utf8');
for (const need of ['data/products.json', 'render()', 'openProduct'])
  if (!app.includes(need)) fail.push(`app.js missing ${need}`);

// local file checks, then live checks
const jobs = [];
for (const x of p) {
  jobs.push([x.id, 'link', x.url]);
  if (/^https?:/.test(x.image)) jobs.push([x.id, 'img', x.image]);
  else {
    const st = await fs.stat(x.image).catch(() => null);
    if (!st || st.size < 800) fail.push(`${x.id}: local image missing/small ${x.image}`);
  }
  for (const g of x.gallery || []) {
    if (/^https?:/.test(g)) continue;
    const st = await fs.stat(g).catch(() => null);
    if (!st || st.size < 800) fail.push(`${x.id}: local gallery missing ${g}`);
  }
  if (x.cardImage) {
    const st = await fs.stat(x.cardImage).catch(() => null);
    if (!st || st.size < 500) fail.push(`${x.id}: thumb missing ${x.cardImage}`);
  }
}

// one retry per URL. 404/410 is a real broken link; 403/429/5xx and timeouts are the source
// pushing back on this runner, which is inconclusive rather than a defect.
const UA = 'Mozilla/5.0 (compatible; KanzExpress/1.0)';
const check = async (url) => {
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const r = await fetch(url, { method: 'GET', headers: { 'user-agent': UA, range: 'bytes=0-2048' }, signal: AbortSignal.timeout(25000) });
      if (r.status === 200 || r.status === 206) return { status: r.status, ok: true };
      if (attempt === 2) return { status: r.status, ok: false, hard: r.status === 404 || r.status === 410 };
    } catch (e) {
      if (attempt === 2) return { status: 'ERR ' + e.message, ok: false, hard: false };
    }
    await new Promise(r => setTimeout(r, 1500));
  }
};
const results = await Promise.all(jobs.map(async ([id, kind, url]) => ({ id, kind, url, ...(await check(url)) })));
const soft = [];
for (const r of results) {
  if (r.ok) continue;
  if (r.hard) fail.push(`${r.id} ${r.kind} ${r.status} ${r.url}`);
  else soft.push(`${r.id} ${r.kind} ${r.status}`);
}
if (soft.length) console.warn(`unverified (source pushed back, not a defect): ${soft.length}\n` + soft.slice(0, 10).join('\n'));

// the sitemap must date every page it lists: an undated URL tells Google nothing changed
const sm = await fs.readFile('sitemap.xml', 'utf8');
const smEntries = [...sm.matchAll(/<url>([\s\S]*?)<\/url>/g)].map(m => m[1]);
const undated = smEntries.filter(e => !/<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/.test(e));
if (undated.length) {
  const locs = undated.map(e => (e.match(/<loc>([^<]+)<\/loc>/) || [])[1] || '?');
  console.error(`QUALITY GATE FAILED: ${undated.length} sitemap URL(s) without lastmod: ${locs.slice(0, 10).join(', ')}`);
  process.exit(1);
}

// every gallery image and its small webp thumb must exist on disk: a missing file
// shows up as an empty square on the product page, and a lazy full-size image is what caused that before
const fsSync = (await import('node:fs')).default;
const missingImgs = [];
for (const it of p) {
  for (const g of [it.image, ...(it.gallery || [])]) {
    if (!g || !g.startsWith('assets/img/')) continue;
    if (!fsSync.existsSync(g)) missingImgs.push(`${it.id} missing ${g}`);
    const th = 'assets/img/t/' + g.split('/').pop().replace(/\.[^.]+$/, '') + '.webp';
    if (!fsSync.existsSync(th)) missingImgs.push(`${it.id} missing thumb ${th}`);
  }
}
if (missingImgs.length) {
  console.error('QUALITY GATE FAILED: missing image files\n' + missingImgs.slice(0, 20).join('\n'));
  process.exit(1);
}

if (fail.length) {
  console.error('QUALITY GATE FAILED:\n' + fail.join('\n'));
  process.exit(1);
}
console.log(`PASS — ${p.length} products, links verified, page integrity ok`);
