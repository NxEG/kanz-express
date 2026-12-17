// Download product images into assets/img/ and point products.json at the local copies.
// AliExpress image CDN refuses hotlinked requests from some referrers, so local copies are the reliable route.
import fs from 'node:fs/promises';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const d = JSON.parse(await fs.readFile('data/products.json', 'utf8'));
await fs.mkdir('assets/img', { recursive: true });
let ok = 0, fail = 0;
for (const p of d.products) {
  const local = [];
  for (const [i, url] of (p.gallery || []).entries()) {
    const ext = (url.match(/\.(jpg|jpeg|png|webp)$/i) || [, 'jpg'])[1].toLowerCase().replace('jpeg', 'jpg');
    const file = `assets/img/${p.id}-${i + 1}.${ext}`;
    // reuse an already-downloaded copy (any extension) instead of fetching again
    const existing = (await fs.readdir('assets/img')).find(f => f.startsWith(`${p.id}-${i + 1}.`));
    if (existing) { local.push(`assets/img/${existing}`); continue; }
    try {
      const r = await fetch(url, { headers: { 'user-agent': UA, referer: 'https://www.aliexpress.com/', accept: 'image/*' } });
      if (!r.ok) throw new Error('status ' + r.status);
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length < 800) throw new Error('too small');
      await fs.writeFile(file, buf);
      local.push(file); ok++;
    } catch (e) {
      fail++;
      console.error('img fail', p.id, i, e.message);
    }
  }
  if (local.length) { p.gallery = local; p.image = local[0]; }
}
d.meta.imagesLocalizedAt = new Date().toISOString();
await fs.writeFile('data/products.json', JSON.stringify(d, null, 1));
console.log(`images ok=${ok} fail=${fail}`);
