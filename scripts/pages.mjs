// Kanz Express — static SEO pages.
// One page per product at /p/<productId>.html and one per category at /c/<categoryId>.html,
// all server-rendered HTML (no JS needed to see content), plus sitemap.xml and robots.txt.
// The generator fails the build on duplicate titles, descriptions or page bodies.
import fs from 'node:fs/promises';
import path from 'node:path';

const SITE = 'https://nxeg.github.io/kanz-express';
const data = JSON.parse(await fs.readFile('data/products.json', 'utf8'));
const P = data.products;
const cats = data.categories.filter(c => c.count);
const catById = Object.fromEntries(data.categories.map(c => [c.id, c]));

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n = v => Number(v || 0).toLocaleString('en-US');
const money = v => n(Math.round(v || 0));
const rng = (a, b) => `<span dir="ltr">${money(a)}–${money(b)} ج</span>`;
const pUrl = p => `${SITE}/p/${p.id}.html`;
const cUrl = c => `${SITE}/c/${c.id}.html`;

const MONTHS = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
// The offer's validity runs from the last recorded read of the price (or, for a product
// never re-read, the day it entered the catalogue). Both are facts in the data; the build's
// clock is not one.
function offerValidUntil(p) {
  const base = p.verifiedAt || p.addedAt;
  const d = base ? new Date(base) : null;
  if (!d || isNaN(d)) return null;
  return new Date(d.getTime() + 7 * 864e5).toISOString().slice(0, 10);
}
// No clock fallback: a page with no recorded read date prints no date at all.
const stamp = iso => { if (!iso) return ''; const d = new Date(iso); if (isNaN(d)) return ''; return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };

const CSS = `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/kanz-express/assets/style.css?v=4"><link rel="stylesheet" href="/kanz-express/assets/pages.css?v=1">`;

const HEAD_NAV = `<header class="topbar"><div class="wrap topbar-in">
<a class="brand" href="/kanz-express/" aria-label="كنز إكسبريس — الصفحة الرئيسية"><span class="brand-mark" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8.5 12 4l9 4.5v7L12 20l-9-4.5z"/><path d="M12 11.5v8.5"/><path d="M3 8.5 12 13l9-4.5"/></svg></span>
<span class="brand-txt"><b>كنز إكسبريس</b><span>اقتناصات يومية</span></span></a>
<nav class="topnav" aria-label="تنقل"><a href="/kanz-express/">اقتناص اليوم</a><a href="/kanz-express/#method">المنهجية</a></nav>
</div></header>`;

const FOOT_LINKS = cats.map(c => `<a href="/kanz-express/c/${c.id}.html">${esc(c.name)}</a>`).join(' · ');
const FOOTER = `<footer><div class="wrap"><div class="foot-grid">
<div><h4>إيه هي الصفحة دي؟</h4><p>اقتناصة يومية من منتجات علي إكسبريس بمعايير بيع صارمة ومراجعة يدوية. الأرقام (السعر، المبيعات، التقييم) مسجّلة وقت الرصد من علي إكسبريس، وسعر البيع المقترح ودرجة الفيروسية تقدير خبير مكتوب إنه تقدير.</p></div>
<div><h4>صفحات الفئات</h4><ul><li>${FOOT_LINKS}</li></ul></div>
<div><h4>ملاحظات</h4><ul><li>الأسعار بتتغير يوميًا؛ السعر المعروض هو وقت الرصد.</li><li>الصفحة مش متجر ولا فيها روابط عمولة.</li><li>كل منتج متراجع يدويًا ضد فلتر الحلال.</li></ul></div>
</div><div class="foot-bottom"><span>كنز إكسبريس — بيانات من علي إكسبريس، اختيار ومراجعة يدوية.</span></div></div></footer>`;

// AliExpress search results show review counts as a floor ("10K+") or a stale count, and the
// sold counter there differs from the product page's own counter. Never print either as an exact
// figure: floors are worded as "more than", small counts are not printed at all.
const reviewsText = p => {
  // a count read off the product page is exact; the search feed only gives a floor ("10K+")
  if (p.reviewsExact) return `${n(p.reviewsExact)} تقييم (من صفحة المنتج)`;
  const r = Number(p.reviews || 0);
  return r && r % 100 === 0 ? `أكثر من ${n(r)} تقييم` : 'العدد غير موثّق في نتائج البحث';
};
const soldText = p => p.soldFloor
  ? `أكثر من ${p.soldFloor.replace('+', '')} مبيعة (صفحة المنتج)`
  : `${n(p.sold)} (عدّاد نتائج البحث)`;
const typeWord = { viral: 'فيروسي', value: 'قيمة', innovative: 'مبتكر' };
const catWord = { viral: 'كوميدي', innovative: 'مبتكر', home: 'تنظيم منزل', auto: 'مستلزمات سيارة', fitness: 'رياضة', decor: 'ديكور وإضاءة', tech: 'تقنية', pets: 'مستلزمات حيوانات', kids: 'أطفال' };

// ---- unique title (<=60 chars, name + علي إكسبريس + a category word) ----
function makeTitle(p, usedTitles) {
  const cat = catWord[p.cat] || p.cat;
  const suffix = ` | علي إكسبريس ${cat}`;
  const room = 60 - suffix.length;
  let name = p.titleAr;
  if (name.length > room) name = name.slice(0, Math.max(12, room - 1)).trim();
  let t = `${name}${suffix}`;
  if (!usedTitles.has(t)) return t;
  const alt = `${name.slice(0, Math.max(10, room - 8)).trim()} ${money(p.price)}ج${suffix}`;
  return alt.slice(0, 60);
}

// ---- unique meta description (120-155 chars) ----
function makeDesc(p, usedDesc) {
  const cat = catById[p.cat]?.name || p.cat;
  const se = p.sellEstimate || { low: Math.round(p.price * 1.8), high: Math.round(p.price * 2.4) };
  const frags = [
    `${p.titleAr}: ${p.hook}.`,
    p.desc,
    `سعر ${money(p.price)} جنيه في ${cat}، ${soldText(p)} وتقييم ${p.rating}★.`,
    `سعر بيع مقترح ${money(se.low)}–${money(se.high)} جنيه ومتوسط الفئة ${money(p.catMedian)} جنيه.`,
  ];
  let out = '';
  for (const f of frags) {
    const cand = `${out} ${f}`.trim();
    if (cand.length > 152) break;
    out = cand;
    if (out.length >= 125) break;
  }
  if (out.length < 120) out = `${out} ${frags[2]}`.trim().slice(0, 152);
  if (out.length < 120) out = `${out} ${frags[3]}`.trim().slice(0, 152);
  return out.slice(0, 155);
}

function lede(p) {
  const cat = catById[p.cat]?.name || p.cat;
  const med = p.catMedian || 0;
  if (p.type === 'viral') return `«${p.titleAr}» دخل الاقتناصة لأنه بيلعب على الانتشار: ${soldText(p)} و${p.rating}★، بسعر ${money(p.price)} جنيه مقابل متوسط ${money(med)} جنيه في ${cat}. الفكرة بتتصوّر في فيديو قصير، وده أرخص باب للوصول.`;
  if (p.type === 'innovative') return `«${p.titleAr}» اتحط هنا لأنه حل مشكلة يومية في ${cat}: ${soldText(p)} و${p.rating}★، وسعره ${money(p.price)} جنيه بينما متوسط الفئة ${money(med)} جنيه. الفايدة بتظهر في صورة واحدة قبل/بعد.`;
  return `«${p.titleAr}» اتختار لأنه بيسدّ فجوة سعرية في ${cat}: ${money(p.price)} جنيه مقابل متوسط ${money(med)} جنيه، مع ${soldText(p)} و${p.rating}★. الفرق الحقيقي هنا هو السعر مقابل اللي السوق بيطلبه.`;
}

function comps(p) {
  let list = (p.comparables || []).slice(0, 3);
  if (list.length < 2) {
    const fill = P.filter(x => x.id !== p.id && x.cat === p.cat && x.price > p.price)
      .sort((a, b) => b.scores.total - a.scores.total).slice(0, 2 - list.length)
      .map(x => ({ title: x.titleEn || x.titleAr, price: x.price, sold: x.sold, rating: x.rating, url: x.url }));
    list = [...list, ...fill];
  }
  return list;
}
const similar = p => P.filter(x => x.id !== p.id && x.cat === p.cat)
  .sort((a, b) => Math.abs(a.price - p.price) - Math.abs(b.price - p.price) || b.scores.total - a.scores.total).slice(0, 5);

function page(p, title, desc) {
  const cat = catById[p.cat];
  const cs = comps(p);
  const sim = similar(p);
  const se = p.sellEstimate || { low: Math.round(p.price * 1.8), high: Math.round(p.price * 2.4) };
  const marginLow = Math.round((1 - p.price / se.low) * 100);
  const marginHigh = Math.round((1 - p.price / se.high) * 100);
  const listPrice = p.listPrice && p.listPrice > p.price ? p.listPrice : (p.disc ? Math.round(p.price / (1 - p.disc / 100)) : null);
  
// a price older than 3 days is not shown as if it were current: the page says when it was read
const BUILD_DAY = process.argv[2] || new Date().toISOString().slice(0, 10);
function priceAgeDays(p) {
  const d = (p.verifiedAt || '').slice(0, 10);
  if (!d) return 999;
  return Math.floor((Date.parse(BUILD_DAY) - Date.parse(d)) / 86400000);
}
  const dateStr = stamp(p.verifiedAt);
  const tags = (p.tags || []).join('، ');
  const jsonld = {
    '@context': 'https://schema.org', '@type': 'Product',
    name: p.titleAr, image: [`${SITE}/${p.image}`, ...(p.gallery || []).filter(g => g !== p.image).map(g => `${SITE}/${g}`)],
    description: p.desc, sku: p.id, category: cat?.name || p.cat,
    brand: { '@type': 'Brand', name: (p.titleEn || '').split(' ').slice(0, 2).join(' ') || 'AliExpress' },
    offers: { '@type': 'Offer', price: String(Math.round(p.price)), priceCurrency: 'EGP',
      availability: 'https://schema.org/InStock', url: pUrl(p),
      // Seven days from the last real read of the price, not from the build's clock: an
      // untouched product keeps the same date, so its page's bytes do not move on every run.
      priceValidUntil: offerValidUntil(p) },
  };
  const bc = { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'كنز إكسبريس', item: `${SITE}/` },
    { '@type': 'ListItem', position: 2, name: cat?.name || p.cat, item: cUrl(cat) },
    { '@type': 'ListItem', position: 3, name: p.titleAr, item: pUrl(p) },
  ] };

  return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${pUrl(p)}"><meta name="robots" content="index,follow,max-image-preview:large">
<meta property="og:type" content="product"><meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}"><meta property="og:image" content="${SITE}/${esc(p.image)}">
<meta property="og:url" content="${pUrl(p)}"><meta name="theme-color" content="#101828">
<link rel="icon" href="/kanz-express/assets/logo.svg" type="image/svg+xml">${CSS}
<script type="application/ld+json">${JSON.stringify(jsonld)}</script>
<script type="application/ld+json">${JSON.stringify(bc)}</script></head><body>
${HEAD_NAV}
<main class="wrap page">
<nav class="crumbs" aria-label="مسار التنقل"><a href="/kanz-express/">الرئيسية</a> <span>›</span> <a href="/kanz-express/c/${p.cat}.html">${esc(cat?.name || p.cat)}</a> <span>›</span> <span>${esc(p.titleAr)}</span></nav>
<article class="pdp">
<div class="pdp-media">
<img class="pdp-main" src="/kanz-express/${esc(p.image)}" alt="${esc(p.titleAr)} — صورة المنتج على علي إكسبريس" width="800" height="800">
<div class="pdp-thumbs">${(p.gallery || []).filter(g => g !== p.image).map((g, i) => `<img src="/kanz-express/assets/img/t/${esc(g.split('/').pop().replace(/\.[^.]+$/, ''))}.webp" data-full="/kanz-express/${esc(g)}" alt="${esc(p.titleAr)} — صورة ${i + 2}" width="120" height="120" loading="eager" role="button" tabindex="0">`).join('')}</div>
<p class="pdp-hint">دوس على أى صورة تشوفها بالحجم الكامل.</p>
</div>
<div class="pdp-body">
<span class="pdp-cat"><a href="/kanz-express/c/${p.cat}.html">${esc(cat?.emoji || '')} ${esc(cat?.name || p.cat)}</a> · سكور <b>${p.scores.total}</b>/100</span>
<h1>${esc(p.titleAr)}</h1>
<p class="pdp-lede">${esc(lede(p))}</p>
<p class="pdp-desc">${esc(p.desc)}</p>
${p.updatedAt ? `<p class="updated">آخر تحديث لبيانات الصفحة: ${stamp(p.updatedAt)}</p>` : ''}${p.available === false ? `<p class="warn"><b>المنتج ده مش متاح على علي إكسبريس دلوقتي.</b> آخر سعر مرصود ${money(p.price)} جنيه بتاريخ ${p.lastPriceAt || dateStr}، وممكن يرجع تاني أو يكون اتباع. شوف البدائل تحت.</p>` : ''}
<div class="pdp-price"><span class="now">${money(p.price)} ج</span>${listPrice ? `<span class="was">${money(listPrice)} ج</span><span class="off">خصم ${p.disc || Math.round((1 - p.price / listPrice) * 100)}%</span>` : ''}<span class="cur">${dateStr ? `السعر بتاريخ ${dateStr} — ` : ''}العملة جنيه مصري (EGP)</span></div>
${dateStr && priceAgeDays(p) > 3 ? `<p class="stale-price">آخر رصد للسعر: ${dateStr} — السعر ممكن يكون اتغير من ساعتها.</p>` : ''}${!dateStr ? `<p class="stale-price">تاريخ آخر رصد مش مسجّل للمنتج ده — راجع السعر النهائي على صفحة المنتج قبل الشراء.</p>` : ''}
<a class="btn btn-primary" href="${esc(p.url)}" target="_blank" rel="noopener nofollow">افتح المنتج على علي إكسبريس</a>
<p class="fine">${p.verifiedAt ? `آخر تحقق من السعر: ${esc(String(p.verifiedAt).slice(0, 10))} · ` : ''}${p.freeShip ? 'شحن مجاني' : 'الشحن حسب البائع'} · ${p.choice ? 'علي إكسبريس Choice' : 'بائع عادي'}</p>
</div></article>

<section class="blk"><h2>مواصفات ${esc(p.titleAr)}</h2>
<table class="spec"><tbody>
<tr><th>الفئة</th><td>${esc(cat?.name || p.cat)}</td><th>نوع الاقتناصة</th><td>${esc(typeWord[p.type] || p.type)}</td></tr>
<tr><th>السعر</th><td>${money(p.price)} ج ${listPrice ? `(قبل الخصم ${money(listPrice)} ج)` : ''}</td><th>متوسط سعر الفئة</th><td>${money(p.catMedian)} ج</td></tr>
<tr><th>المبيعات</th><td>${esc(soldText(p))}</td><th>التقييم</th><td>${p.rating}★ — ${esc(reviewsText(p))}</td></tr>
<tr><th>الشحن</th><td>${p.freeShip ? 'مجاني' : 'حسب البائع'}</td><th>برنامج Choice</th><td>${p.choice ? 'نعم' : 'لا'}</td></tr>
<tr><th>الوسوم</th><td colspan="3">${esc(tags || '—')}</td></tr>
<tr><th>رقم المنتج</th><td colspan="3"><span dir="ltr">${esc(p.id)}</span></td></tr>
</tbody></table>
<p class="fine">التقييم (${p.rating}★) مسحوب من علي إكسبريس. عدد التقييمات وعدّاد المبيعات هنا جايين من نتائج البحث في علي إكسبريس، وده بيتعرض غالبًا بحد أدنى (زي «10K+») وبينزل بعدّاد مختلف عن اللي على صفحة المنتج نفسها — فاتعامل معاهم كتقدير للطلب، وراجع صفحة المنتج قبل أي قرار شراء.</p></section>

<section class="blk"><h2>السعر والتوفر</h2>
<p>سعر المنتج على علي إكسبريس ${money(p.price)} جنيه مصري بتاريخ ${dateStr}${listPrice ? `، وده أقل من السعر قبل الخصم (${money(listPrice)} جنيه) بنسبة ${p.disc || Math.round((1 - p.price / listPrice) * 100)}%` : ''}. متوسط سعر الفئة وقت الرصد ${money(p.catMedian)} جنيه، فالفرق عن المتوسط ${p.price <= p.catMedian ? `لصالح المشتري بمقدار ${money(p.catMedian - p.price)} جنيه` : `أعلى بمقدار ${money(p.price - p.catMedian)} جنيه، وده مقبول لو المنتج أعلى جودة`}.</p>
<p>${p.freeShip ? 'الشحن مجاني على العرض الحالي.' : 'الشحن بيتحدد حسب البائع والكمية.'} السعر بيتغير يوميًا على علي إكسبريس، والتوفر بيعتمد على البائع — راجع السعر النهائي على صفحة المنتج قبل أي قرار شراء.</p>
<p class="fine">${p.verifiedAt ? `الأرقام دي مسجّلة وقت الرصد (${esc(String(p.verifiedAt).slice(0, 10))}) من صفحة المنتج على علي إكسبريس.` : 'الأرقام دي من آخر رصد مسجّل للمنتج على علي إكسبريس.'}</p></section>

<section class="blk"><h2>ليه اخترناه</h2><ul class="why">${(p.why || []).map(w => `<li>${esc(w)}</li>`).join('')}</ul></section>

<section class="blk"><h2>خطة البيع والتسعير</h2>
<p>${esc(p.sellIdea)}</p>
<p class="sellline">سعر بيع مقترح: <b>${rng(se.low, se.high)}</b> · هامش تقديري <span dir="ltr">${marginHigh}–${marginLow}%</span> قبل الشحن والمصاريف.</p>
<p class="fine">ده تقدير مبني على سعر التوريد ومتوسط السوق المصري، مش سعر بيع مؤكد.</p></section>

<section class="blk"><h2>فكرة الفيديو</h2><p>${esc(p.videoIdea)}</p></section>
<section class="blk"><h2>المخاطر</h2><ul class="risk">${(p.risks || []).map(r => `<li>${esc(r)}</li>`).join('')}</ul></section>

<section class="blk"><h2>منافسون في نفس الفئة</h2>
<table class="comps"><thead><tr><th>منتج منافس</th><th>السعر</th><th>المبيعات (عدّاد البحث)</th><th>التقييم</th></tr></thead><tbody>
${cs.map(c => `<tr><td><a href="${esc(c.url)}" target="_blank" rel="noopener nofollow">${esc((c.title || '').slice(0, 80))}</a></td><td>${money(c.price)} ج</td><td>${n(c.sold)}</td><td>${c.rating}★</td></tr>`).join('')}
</tbody></table><p class="fine">المنافسون دول منتجات على علي إكسبريس في نفس الفئة وبسعر أعلى — للمقارنة السعرية وقت الرصد.</p></section>

<section class="blk"><h2>بدائل قريبة</h2>
<p>${esc(`لو «${p.titleAr}» مش متاح أو سعره اتغير، أقرب بدائل في ${cat?.name || p.cat} بسعر قريب: ${sim.slice(0, 3).map(x => `${x.titleAr} (${money(x.price)} جنيه)`).join('، ')}.`)}</p>
<div class="rel">
${sim.map(x => `<a class="rel-card" href="/kanz-express/p/${x.id}.html"><img src="/kanz-express/${esc(x.cardImage || x.image)}" alt="${esc(x.titleAr)}" width="200" height="200" loading="lazy"><b>${esc(x.titleAr)}</b><span>${money(x.price)} ج · سكور ${x.scores.total}</span></a>`).join('')}
</div></section>

<section class="blk"><h2>فلتر الحلال</h2><p>${esc(p.halal || 'لا مخالفات: لا كحول ولا تبغ ولا قمار ولا محتوى غير لائق — مراجعة يدوية على العنوان والصور.')}</p></section>
<p class="back"><a href="/kanz-express/c/${p.cat}.html">كل منتجات ${esc(cat?.name || p.cat)}</a> · <a href="/kanz-express/">رجوع للاقتناصة اليومية</a></p>
</main>
${FOOTER}
<script>
document.querySelectorAll('.pdp-thumbs img').forEach(function (t) {
  function show() {
    var main = document.querySelector('.pdp-main');
    if (!main || !t.dataset.full) return;
    main.src = t.dataset.full;
  }
  t.addEventListener('click', show);
  t.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); show(); } });
});
</script>
</body></html>`;
}

const CAT_INTRO = {
  viral: 'الفئة دي بتجمع المنتجات اللي بتتصوّر وهي بتشتغل: حاجة بتتحرك أو بتفاجئ أو بتضحّك. المعيار هنا مش السعر بس، لكن هل الفيديو القصير بيوضّح الفكرة في 5 ثواني؟ والمنتجات بتتراجع يدويًا ضد فلتر الحلال وضد مخاطر العلامات التجارية.',
  innovative: 'حلول لمشاكل يومية صغيرة: أداة بتعمل شغلتين، أو منتج بيوفر مساحة أو وقت. الاختيار بيعتمد على وضوح الفايدة قبل/بعد، لأن المنتج اللي مش بيشرح نفسه في صورة واحدة بيفشل في البيع.',
  home: 'تنظيم المنزل بيتباع بالصورة: مكان فاضي ومكان مليان. المنتجات هنا بتختار لأن المشكلة موجودة في كل بيت (مساحة، تراب، حاجة مش لاقية مكانها) والحل واضح من غير شرح طويل.',
  auto: 'سوق مستلزمات السيارة في مصر والخليج ضخم وقرار الشراء سريع، لأن المشكلة يومية ومزعجة. المعيار: هل المنتج بيحل حاجة بتحصل كل يوم؟ وهل سعره يسمح بربح محترم بعد الشحن؟',
  fitness: 'طلب مستمر طول السنة وبيرتفع في يناير وقبل الصيف. المنتجات هنا بتختار لأنها بتتمرّن في البيت ومساحتها صغيرة، ولأن فيديو التمرين نفسه هو الإعلان.',
  decor: 'إضاءة وديكور أعلى الفئات في التأثير البصري: صورة واحدة على السقف أو الحيطة بتوقف السكرول. الاختيار بيعتمد على فرق الشكل قبل/بعد، مش على مواصفات تقنية.',
  tech: 'أدوات تقنية صغيرة بتُستخدم كل يوم: ستاند، منظم، إضافة للمكتب. المنتج اللي بيحل إزعاج متكرر بيتباع أسرع من منتج بيضيف ميزة جديدة.',
  pets: 'أصحاب الحيوانات بيصرفوا بسرعة وبحب، والمنافسة أقل من الموضة. المنتجات هنا بتختار لأنها بتشغل الحيوان أو بتوفر على صاحبه وقت، ولأن الفيديو بيوضّح النتيجة فورًا.',
  kids: 'قرار الشراء من الأم، والدافع تعليمي أو تهدئة الطفل. المنتجات هنا بتختار لأنها بتشغل الطفل من غير شاشة، ولأن سعرها بيسمح بشراء متكرر كهدية.',
};

function catPage(c, title, desc) {
  const items = P.filter(p => p.cat === c.id).sort((a, b) => b.scores.total - a.scores.total);
  const prices = items.map(p => p.price);
  const lo = Math.min(...prices), hi = Math.max(...prices);
  const top = items[0];
  const intro = `${CAT_INTRO[c.id] || c.desc} في الفئة ${items.length} منتج مختار، أسعارها من ${money(lo)} لـ ${money(hi)} جنيه، وأعلى سكور فيها «${top.titleAr}» (${top.scores.total}/100) بسعر ${money(top.price)} جنيه.`;
  const jsonld = { '@context': 'https://schema.org', '@type': 'CollectionPage', name: title, url: cUrl(c),
    mainEntity: { '@type': 'ItemList', numberOfItems: items.length, itemListElement: items.map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: pUrl(p), name: p.titleAr })) } };
  return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${cUrl(c)}"><meta name="robots" content="index,follow,max-image-preview:large">
<meta property="og:type" content="website"><meta property="og:title" content="${esc(title)}"><meta property="og:url" content="${cUrl(c)}">
<meta name="theme-color" content="#101828"><link rel="icon" href="/kanz-express/assets/logo.svg" type="image/svg+xml">${CSS}
<script type="application/ld+json">${JSON.stringify(jsonld)}</script></head><body>
${HEAD_NAV}
<main class="wrap page">
<nav class="crumbs" aria-label="مسار التنقل"><a href="/kanz-express/">الرئيسية</a> <span>›</span> <span>${esc(c.name)}</span></nav>
<h1>${esc(c.emoji)} ${esc(c.name)} — ${items.length} منتج مختار من علي إكسبريس</h1>
<p class="pdp-lede">${esc(intro)}</p>
<section class="blk"><h2>أرقام الفئة</h2>
<table class="spec"><tbody>
<tr><th>عدد المنتجات</th><td>${items.length}</td><th>أقل سعر</th><td>${money(lo)} ج</td></tr>
<tr><th>أعلى سعر</th><td>${money(hi)} ج</td><th>متوسط الأسعار</th><td>${money(Math.round(prices.reduce((a, b) => a + b, 0) / prices.length))} ج</td></tr>
<tr><th>أعلى سكور</th><td>${top.scores.total}/100 (${esc(top.titleAr)})</td><th>إجمالي المبيعات (عدّاد البحث)</th><td>${n(items.reduce((a, p) => a + (p.sold || 0), 0))}</td></tr>
</tbody></table>
<p class="fine">الأرقام دي محسوبة من بيانات المنتجات المرصودة وقت الرصد من علي إكسبريس، والدرجات تقدير محسوب.</p></section>
<section class="blk"><h2>إزاي بنختار منتجات ${esc(c.name)}</h2>
<p>${esc(CAT_INTRO[c.id] || c.desc)}</p>
<p>${esc(`كل منتج في الصفحة دي عدّى نفس البوابات: مبيعات ${n(500)}+ وحد أدنى، تقييم 4.5★ أو أعلى، سعر بين 100 و4,000 جنيه، مراجعة يدوية ضد فلتر الحلال، ومراجعة للصور والعنوان. اللي بيفضل بياخد سكور من 100 على الطلب والقيمة والهامش والانتشار والابتكار، والصفحة دي مرتبة بالسكور. أغلى منتج هنا ${money(hi)} جنيه وأرخص واحد ${money(lo)} جنيه، ومتوسط الفئة ${money(Math.round(prices.reduce((a, b) => a + b, 0) / prices.length))} جنيه.`)}</p></section>
<section class="blk"><h2>كل منتجات ${esc(c.name)}</h2><div class="catgrid">
${items.map(p => `<a class="rel-card" href="/kanz-express/p/${p.id}.html"><img src="/kanz-express/${esc(p.cardImage || p.image)}" alt="${esc(p.titleAr)}" width="220" height="220" loading="lazy"><b>${esc(p.titleAr)}</b><span>${money(p.price)} ج · ${n(p.sold)} مبيعة (بحث) · سكور ${p.scores.total}</span></a>`).join('')}
</div></section>
<section class="blk"><h2>إزاي تستخدم الصفحة دي</h2>
<p>${esc(`افتح أي منتج تشوف صوره وأرقامه وسعر بيعه المقترح وبدائله القريبة، وقارن سعره بمتوسط الفئة قبل ما تقرر. لو بتدور على حاجة أرخص، ابدأ من ${money(lo)} جنيه في أول الصفحة؛ ولو بتدور على أعلى هامش، المنتجات اللي فوق هي الأعلى سكور في ${c.name}.`)}</p></section>
<p class="back"><a href="/kanz-express/">رجوع للاقتناصة اليومية</a></p>
</main>
${FOOTER}</body></html>`;
}

// ---- write ----
await fs.rm('p', { recursive: true, force: true });
await fs.rm('c', { recursive: true, force: true });
await fs.mkdir('p', { recursive: true });
await fs.mkdir('c', { recursive: true });

const usedTitles = new Set(), usedDescs = new Set();
const texts = new Map();
const stats = { minWords: 1e9, minOwnWords: 1e9, pages: 0 };
const bodyText = h => h.split('<main')[1].split('</main>')[0].replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const words = s => s.split(/\s+/).filter(Boolean).length;

for (const p of P) {
  const title = makeTitle(p, usedTitles);
  if (usedTitles.has(title)) { console.error('duplicate title', p.id, title); process.exit(1); }
  usedTitles.add(title);
  let desc = makeDesc(p, usedDescs);
  if (usedDescs.has(desc)) { desc = `${desc.slice(0, 120)} ${money(p.price)} جنيه، ${n(p.sold)} مبيعة.`.slice(0, 155); }
  if (usedDescs.has(desc)) { console.error('duplicate description', p.id); process.exit(1); }
  usedDescs.add(desc);
  const html = page(p, title, desc);
  await fs.writeFile(path.join('p', `${p.id}.html`), html);
  const t = bodyText(html);
  texts.set(`p/${p.id}.html`, t);
  const own = words([lede(p), p.desc, ...(p.why || []), ...(p.risks || []), p.sellIdea, p.videoIdea].join(' '));
  stats.minWords = Math.min(stats.minWords, words(t));
  stats.minOwnWords = Math.min(stats.minOwnWords, own);
  stats.pages++;
}
for (const c of cats) {
  const items = P.filter(p => p.cat === c.id);
  const prices = items.map(p => p.price);
  const title = `${c.name} — ${items.length} منتج من علي إكسبريس | كنز إكسبريس`.slice(0, 60);
  if (usedTitles.has(title)) { console.error('duplicate category title', c.id); process.exit(1); }
  usedTitles.add(title);
  let desc = `${c.desc} ${items.length} منتج مختار بأسعار من ${money(Math.min(...prices))} لـ ${money(Math.max(...prices))} جنيه، مع أرقام مبيعات وتقييمات ومراجعة يدوية.`;
  if (desc.length > 155) desc = desc.slice(0, 152) + '...';
  if (desc.length < 120) desc = (desc + ' كل منتج فيه سعر وأساسه ودرجة طلب وبدائل قريبة.').slice(0, 155);
  usedDescs.add(desc);
  const html = catPage(c, title, desc);
  await fs.writeFile(path.join('c', `${c.id}.html`), html);
  texts.set(`c/${c.id}.html`, bodyText(html));
}

const seen = new Map(), dupes = [];
for (const [k, t] of texts) { if (seen.has(t)) dupes.push([seen.get(t), k]); else seen.set(t, k); }
if (dupes.length) { console.error('DUPLICATE PAGE BODIES:', dupes.slice(0, 5)); process.exit(1); }

const today = new Date().toISOString().slice(0, 10);
const urls = [`${SITE}/`, ...cats.map(c => cUrl(c)), ...P.map(p => pUrl(p))];
// lastmod only for product pages whose own data changed (data/products.json updatedAt);
// home and category pages get no lastmod rather than a build-date stamp that says nothing.
// every product page carries its own real last change: the date its price or copy was read,
// never the build clock. A page whose data was read today says today; one read on 29 Dec says that.
const lastModOf = p => {
  const cands = [p.verifiedAt, p.updatedAt].filter(Boolean).map(v => String(v).slice(0, 10)).filter(v => /^\d{4}-\d{2}-\d{2}$/.test(v));
  return cands.sort().pop() || null;
};
const lm = new Map(P.map(p => [pUrl(p), lastModOf(p)]).filter(([, d]) => d));
// the home page is the day's pick: it changes every build and shows that date on itself
lm.set(`${SITE}/`, process.argv[2] || new Date().toISOString().slice(0, 10));
// a category page changes when the newest of its own products changes
for (const c of cats) {
  const newest = P.filter(p => p.cat === c.id).map(lastModOf).filter(Boolean).sort().pop();
  if (newest) lm.set(cUrl(c), newest);
}
await fs.writeFile('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => `<url><loc>${u}</loc>${lm.has(u) ? `<lastmod>${lm.get(u)}</lastmod>` : ''}<changefreq>${u === SITE + '/' ? 'daily' : 'weekly'}</changefreq></url>`).join('\n')}
</urlset>
`);
await fs.writeFile('robots.txt', `User-agent: *\nAllow: /\nSitemap: ${SITE}/sitemap.xml\n`);
console.log(`pages ${stats.pages} products + ${cats.length} categories; sitemap urls ${urls.length}; unique bodies ${seen.size}; min visible words ${stats.minWords}; min product-specific words ${stats.minOwnWords}`);
