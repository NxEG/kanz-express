// pick the products whose price is oldest, so every page gets re-checked on a rolling cycle
import fs from 'node:fs/promises';

const N = Number(process.argv[2] || 27);
const d = JSON.parse(await fs.readFile('data/products.json', 'utf8'));
const rows = d.products
  .map(p => ({ id: p.id, url: `https://www.aliexpress.com/item/${p.id}.html`, price: p.price, verifiedAt: (p.verifiedAt || '').slice(0, 10), titleAr: p.titleAr }))
  .sort((a, b) => String(a.verifiedAt).localeCompare(String(b.verifiedAt)));
const pick = rows.slice(0, N);
console.log(JSON.stringify(pick, null, 0));
