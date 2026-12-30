// Record every rejected product with the rule and the exact word that rejected it.
// One line per rejection in data/rejections.jsonl: date, id, category, rule, keyword, title.
// Nothing is ever rejected silently: the automated screen writes here, and manual rejections
// are appended with --manual "<reason>".
import fs from 'node:fs/promises';

const day = process.argv[2] || new Date().toISOString().slice(0, 10);
const manualIdx = process.argv.indexOf('--manual');
const LOG = 'data/rejections.jsonl';

const src = await fs.readFile('scripts/select.mjs', 'utf8');
const grab = (name) => {
  const m = src.match(new RegExp(`const ${name} = (\\[[\\s\\S]*?\\]);`));
  return eval(m[1]);
};
const HALAL_BLOCK = grab('HALAL_BLOCK');
const LOT_BLOCK = grab('LOT_BLOCK').map(r => new RegExp(r.source, r.flags));
const PART_BLOCK = grab('PART_BLOCK').map(r => new RegExp(r.source, r.flags));
const COMMODITY_BLOCK = grab('COMMODITY_BLOCK').map(r => new RegExp(r.source, r.flags));

let existing = [];
try { existing = (await fs.readFile(LOG, 'utf8')).split('\n').filter(Boolean).map(l => JSON.parse(l)); } catch {}
const key = r => `${r.date}|${r.id}|${r.rule}|${r.keyword}`;
const seen = new Set(existing.map(key));
const add = [];
const push = (r) => { const k = key(r); if (!seen.has(k)) { seen.add(k); add.push(r); } };

if (manualIdx > -1) {
  const reason = process.argv[manualIdx + 1] || 'manual';
  for (const id of process.argv.slice(manualIdx + 2)) {
    const p = JSON.parse(await fs.readFile('data/products.json', 'utf8')).products.find(x => x.id === id);
    push({ date: day, id, category: p ? p.cat : null, rule: 'manual', keyword: reason, title: p ? (p.titleEn || p.titleAr) : null });
  }
} else {
  let raw;
  try { raw = JSON.parse(await fs.readFile(`data/raw/${day}.json`, 'utf8')); } catch { console.error(`no harvest for ${day}`); process.exit(0); }
  // the harvest does not always carry an English title; the search title is English anyway, so fall back to it
  const items = raw.items.map(p => ({ ...p, titleEn: p.titleEn || p.title || '' })).filter(p => p.titleEn && Number(p.price) > 0 && !p.ad);
  for (const p of items) {
    const t = (p.titleEn + ' ' + (p.title || '')).toLowerCase();
    const h = HALAL_BLOCK.find(w => t.includes(w));
    if (h) { push({ date: day, id: p.id, category: p.cat, rule: 'halal', keyword: h, title: p.titleEn }); continue; }
    const l = LOT_BLOCK.find(r => r.test(p.titleEn));
    if (l) { push({ date: day, id: p.id, category: p.cat, rule: 'lot', keyword: String(l), title: p.titleEn }); continue; }
    const pa = PART_BLOCK.find(r => r.test(p.titleEn));
    if (pa) { push({ date: day, id: p.id, category: p.cat, rule: 'part', keyword: String(pa), title: p.titleEn }); continue; }
    const c = COMMODITY_BLOCK.find(r => r.test(p.titleEn));
    if (c) { push({ date: day, id: p.id, category: p.cat, rule: 'commodity', keyword: String(c), title: p.titleEn }); }
  }
}

if (!add.length) { console.log(`rejections ${day}: 0 new (${existing.length} on file)`); process.exit(0); }
await fs.mkdir('data', { recursive: true });
await fs.appendFile(LOG, add.map(r => JSON.stringify(r)).join('\n') + '\n');
const byRule = {};
const byKeyword = {};
for (const r of add) {
  byRule[r.rule] = (byRule[r.rule] || 0) + 1;
  byKeyword[r.keyword] = (byKeyword[r.keyword] || 0) + 1;
}
console.log(`rejections ${day}: ${add.length} new (${existing.length} already on file)`);
console.log('by rule:', byRule);
console.log('top words:', Object.entries(byKeyword).sort((a, b) => b[1] - a[1]).slice(0, 8));
