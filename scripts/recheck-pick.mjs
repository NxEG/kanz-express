// pick the products whose price is oldest, so every page gets re-checked on a rolling cycle
import fs from 'node:fs/promises';

const N = Number(process.argv[2] || 27);
const today = new Date().toISOString().slice(0, 10);
const d = JSON.parse(await fs.readFile('data/products.json', 'utf8'));
const rows = d.products
  .map(p => ({ id: p.id, url: `https://www.aliexpress.com/item/${p.id}.html`, price: p.price, verifiedAt: (p.verifiedAt || '').slice(0, 10), titleAr: p.titleAr, recheckConfirmBy: p.recheckConfirmBy || null }))
  .map(p => ({ ...p, due: p.recheckConfirmBy || '' }))
  .sort((a, b) => {
    // a price that jumped >40% gets a confirmation read before the ordinary oldest-first cycle
    const at = a.due && a.due <= today ? 0 : 1, bt = b.due && b.due <= today ? 0 : 1;
    if (at !== bt) return at - bt;
    return String(a.verifiedAt).localeCompare(String(b.verifiedAt));
  });
const pick = rows.slice(0, N);
console.log(JSON.stringify(pick, null, 0));
