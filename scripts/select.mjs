// Kanz Express — selection engine: gates + scoring from a raw harvest
import fs from 'node:fs/promises';

const HALAL_BLOCK = [
  'sex', 'sexy', 'adult', 'porn', 'bdsm', 'lingerie', 'thong', 'vibrator', 'dildo',
  'alcohol', 'wine', 'beer', 'whisky', 'vodka', 'liquor', 'cigar', 'cigarette', 'vape', 'e-cig',
  'tobacco', 'hookah', 'shisha', 'casino', 'poker', 'gambling', 'dice game', 'tarot', 'ouija',
  'pork', 'bacon', 'cross necklace', 'crucifix', 'buddha', 'idol', 'statue of', 'jesus',
  'knife', 'dagger', 'sword', 'taser', 'pepper spray', 'airsoft', 'gun', 'rifle',
  'counterfeit', 'replica', 'fake', 'copy brand', 'used', 'refurbished', 'second hand',
];
const LOT_BLOCK = [/\b\d+\s*-\s*\d+\s*pcs?\b/i, /\b\d{2,}\s*pcs?\b/i, /\bset of\s*\d+/i, /wholesale lot/i, /حزمة/, /بالجملة/];
const PART_BLOCK = [/spare part/i, /replacement part/i, /قطعة غيار/];
const COMMODITY_BLOCK = [/screen protector/i, /tempered glass/i, /data cable/i, /usb cable/i, /charging cable/i, /wall charger/i, /car charger/i, /power adapter/i, /phone case/i, /case for iphone/i, /silicon case/i, /watch band/i, /strap for/i, /led strip/i, /light strip/i, /cable organizer box/i, /screen film/i];
const VIRAL_WORDS = ['funny', 'gag', 'prank', 'joke', 'magic', 'glow', 'novelty', 'squishy', 'plush', 'cute', 'meme', 'trick', 'surprise'];
const INNOV_WORDS = ['2 in 1', '2-in-1', 'multifunction', 'multi-function', 'automatic', 'smart', 'portable', 'foldable', 'upgrade', '2026', 'new', 'electric', 'wireless', 'magnetic', 'self', 'creative', 'mini'];

// harvest rows can carry localized numbers ("40K+", "20 ألف") — normalize before any math
function num(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (v == null || v === '') return 0;
  const t = String(v);
  let n = parseFloat(t.replace(/[\u0660-\u0669]/g, d => String(d.charCodeAt(0) - 0x0660)).replace(/[^0-9.]/g, '')) || 0;
  if (/k\s*\+?$/i.test(t)) n *= 1000;
  if (/[\u0623\u0627]\u0644\u0641/.test(t)) n *= 1000;
  if (/\u0645\u0644\u064a\u0648\u0646/.test(t)) n *= 1000000;
  return Math.round(n);
}
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const log10 = Math.log10;

function halalOk(p) {
  const t = (p.titleEn + ' ' + p.title).toLowerCase();
  if (HALAL_BLOCK.some(w => t.includes(w))) return false;
  if (LOT_BLOCK.some(r => r.test(p.titleEn))) return false;
  if (PART_BLOCK.some(r => r.test(p.titleEn))) return false;
  if (COMMODITY_BLOCK.some(r => r.test(p.titleEn))) return false;
  return true;
}

function median(a) {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function scoreAll(raw) {
  const items = raw.items
    .map(p => ({ ...p, price: num(p.price), sold: num(p.sold), reviews: num(p.reviews), rating: num(p.rating) }))
    .filter(p => p.titleEn && p.price > 0 && !p.ad);
  const byCat = {};
  for (const p of items) (byCat[p.cat] ||= []).push(p);
  const catMedian = {};
  for (const [c, arr] of Object.entries(byCat)) catMedian[c] = median(arr.map(p => p.price));

  const out = [];
  for (const p of items) {
    if (!halalOk(p)) continue;
    if (p.sold < 500) continue;
    if ((p.rating || 0) < 4.5) continue;
    if (p.price < 100 || p.price > 4000) continue;

    const t = p.titleEn.toLowerCase();
    const soldScore = clamp((log10(Math.max(p.sold, 1)) - log10(500)) / (log10(100000) - log10(500)));
    const ratingScore = clamp((p.rating - 4.5) / 0.5);
    const reviewScore = clamp(log10(Math.max(p.reviews, 1)) / log10(5000));
    const demand = clamp(0.62 * soldScore + 0.24 * ratingScore + 0.14 * reviewScore);

    const med = catMedian[p.cat] || p.price;
    const cheapness = clamp((med - p.price) / med);            // below category median is good for sourcing
    const discScore = clamp((p.disc || 0) / 60);
    const value = clamp(0.6 * discScore + 0.4 * cheapness);

    const band = p.price >= 400 && p.price <= 1500 ? 1
      : p.price > 1500 && p.price <= 3000 ? 0.62
      : p.price > 3000 ? 0.3
      : p.price >= 200 ? 0.78 : 0.5;
    const margin = clamp(band * (0.75 + 0.25 * clamp(cheapness + 0.3)));

    const viralHits = VIRAL_WORDS.filter(w => t.includes(w)).length + (p.cat === 'viral' ? 2 : 0);
    const viral = clamp(viralHits / 3);
    const innovHits = INNOV_WORDS.filter(w => t.includes(w)).length;
    const innovation = clamp(innovHits / 2);

    const total = Math.round(100 * (0.32 * demand + 0.20 * value + 0.22 * margin + 0.13 * viral + 0.13 * innovation));
    out.push({
      ...p,
      catMedian: Math.round(med),
      scores: {
        demand: Math.round(demand * 100),
        value: Math.round(value * 100),
        margin: Math.round(margin * 100),
        viral: Math.round(viral * 100),
        innovation: Math.round(innovation * 100),
        total,
      },
    });
  }
  return out.sort((a, b) => b.scores.total - a.scores.total);
}

async function main() {
  const rawFile = process.argv[2];
  const raw = JSON.parse(await fs.readFile(rawFile, 'utf8'));
  let map = {};
  if (process.argv[3]) {
    const en = JSON.parse(await fs.readFile(process.argv[3], 'utf8'));
    if (en.content) map = JSON.parse(en.content).result.map;
    else if (en.result) map = en.result.map;
  }
  const items = raw.items.map(p => ({ ...p, titleEn: p.titleEn || map[p.id]?.en || '' }));
  const scored = scoreAll({ items });
  await fs.writeFile('/tmp/scored.json', JSON.stringify(scored, null, 1));
  const byCat = {};
  for (const p of scored) (byCat[p.cat] ||= []).push(p);
  console.log('pool', items.length, 'qualified', scored.length);
  for (const [c, arr] of Object.entries(byCat)) {
    console.log(`\n== ${c} (${arr.length}) median=${arr[0].catMedian}`);
    for (const p of arr.slice(0, 8)) {
      console.log(`${p.scores.total} | ${p.price}EGP | sold ${p.sold} | ${p.rating}★ | -${p.disc || 0}% | ${p.id} | ${p.titleEn.slice(0, 78)}`);
    }
  }
}

if (process.argv[1] && process.argv[1].endsWith('select.mjs')) main();
