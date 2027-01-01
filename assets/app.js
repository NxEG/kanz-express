/* Kanz Express — client app: filters, instant search, drawer, compare, favorites */
(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const fmt = n => new Intl.NumberFormat('en-US').format(n);
  const money = n => new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(n);
  // AliExpress search feeds report review counts as a floor ("10K+") or a stale count, and their
  // sold counter differs from the product page's own counter. Word them as estimates, never exact.
  const revText = p => { const r = Number(p.reviews || 0); return r && r % 100 === 0 ? `أكثر من ${fmt(r)}` : '—'; };
  const ESC = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));


  // one retry per image, then the placeholder: a deploy can 404 an image for a few seconds
  window.imgFallback = function (img) {
    const tries = Number(img.dataset.tries || 0);
    if (tries < 2) {
      img.dataset.tries = String(tries + 1);
      const base = (img.getAttribute('src') || '').split('?')[0];
      setTimeout(() => { img.src = base + '?r=' + Date.now(); }, 800 * (tries + 1));
    } else {
      img.src = 'assets/placeholder.svg';
    }
  };

  const norm = s => String(s || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x0660))
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const state = {
    data: null,
    q: '',
    cats: new Set(),
    type: 'all',
    priceMin: 0,
    priceMax: 0,
    minScore: 0,
    sort: 'score',
    free: false,
    choice: false,
    favOnly: false,
    favs: new Set(JSON.parse(localStorage.getItem('kanz:favs') || '[]')),
    compare: [],
  };

  const saveFavs = () => localStorage.setItem('kanz:favs', JSON.stringify([...state.favs]));

  const SCORE_COLOR = v => (v >= 70 ? 'var(--accent)' : v >= 60 ? 'var(--teal)' : 'var(--muted)');

  const ring = (v, size = 52) => {
    const r = (size - 7) / 2, c = 2 * Math.PI * r, off = c * (1 - v / 100);
    return `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" aria-hidden="true">
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="#e9e4d9" stroke-width="4"/>
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${SCORE_COLOR(v)}" stroke-width="4"
        stroke-dasharray="${c}" stroke-dashoffset="${off}" stroke-linecap="round"/>
    </svg>`;
  };

  const catName = id => (state.data.categories.find(c => c.id === id) || {}).name || id;

  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove('on'), 2200);
  }

  /* ---------------- filtering ---------------- */
  function matches(p) {
    if (state.cats.size && !state.cats.has(p.cat)) return false;
    if (state.type !== 'all' && p.type !== state.type) return false;
    if (p.price < state.priceMin || p.price > state.priceMax) return false;
    if (p.scores.total < state.minScore) return false;
    if (state.free && !p.freeShip) return false;
    if (state.choice && !p.choice) return false;
    if (state.favOnly && !state.favs.has(p.id)) return false;
    if (state.q) {
      const hay = norm([p.titleAr, p.titleEn, p.hook, p.desc, p.sellIdea, catName(p.cat), ...(p.tags || [])].join(' '));
      const words = norm(state.q).split(' ').filter(Boolean);
      if (!words.every(w => hay.includes(w))) return false;
    }
    return true;
  }

  function sorted(list) {
    const s = [...list];
    switch (state.sort) {
      case 'sold': return s.sort((a, b) => b.sold - a.sold);
      case 'priceAsc': return s.sort((a, b) => a.price - b.price);
      case 'priceDesc': return s.sort((a, b) => b.price - a.price);
      case 'new': return s.sort((a, b) => String(b.verifiedAt).localeCompare(String(a.verifiedAt)));
      default: return s.sort((a, b) => b.scores.total - a.scores.total);
    }
  }

  /* ---------------- rendering ---------------- */
  function cardHTML(p) {
    const inCmp = state.compare.includes(p.id);
    return `<article class="card" data-id="${p.id}">
      <div class="card-media">
        <img src="${ESC(p.cardImage || p.image)}" alt="${ESC(p.titleAr)}" loading="lazy" decoding="async" onerror="imgFallback(this)">
        <div class="badges">
          ${p.disc >= 50 ? `<span class="badge deal">خصم ${fmt(p.disc)}%</span>` : ''}
          ${p.choice ? '<span class="badge choice">Choice</span>' : ''}
          ${p.freeShip ? '<span class="badge">شحن مجاني</span>' : ''}
        </div>
        <div class="score" title="سكور الفرصة ${p.scores.total}/100">${ring(p.scores.total)}<b>${fmt(p.scores.total)}</b></div>
        <button class="fav ${state.favs.has(p.id) ? 'on' : ''}" data-fav="${p.id}" aria-label="حفظ في المفضلة" aria-pressed="${state.favs.has(p.id)}">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="${state.favs.has(p.id) ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.8 5.6a5.2 5.2 0 0 0-7.4 0L12 7l-1.4-1.4a5.2 5.2 0 0 0-7.4 7.4L12 21l8.8-8a5.2 5.2 0 0 0 0-7.4z"/></svg>
        </button>
      </div>
      <div class="card-body">
        <div class="card-top"><span class="cat-tag">${ESC(catName(p.cat))}</span><span>•</span><span>${ESC(p.hook).slice(0, 46)}</span></div>
        <h3>${ESC(p.titleAr)}</h3>
        <div class="why-line">${ESC((p.why && p.why[0]) || p.desc)}</div>
        <div class="price-row">
          <span class="price">${money(p.price)}<small>جنيه</small></span>
          ${p.listPrice ? `<span class="price-old">${money(p.listPrice)}</span>` : ''}
        </div>
        <div class="metrics">
          <span>مبيعات <b>${fmt(p.sold)}</b> <small>(بحث)</small></span>
          <span>تقييم <b>${p.rating || '—'}</b></span>
          <span>بيع مقترح <b dir="ltr">${money(p.sellEstimate.low)}–${money(p.sellEstimate.high)}</b></span>
        </div>
        <div class="card-actions">
          <button class="btn btn-line" data-open="${p.id}">التفاصيل والسبب</button>
          <button class="btn btn-line" data-cmp="${p.id}" aria-pressed="${inCmp}" title="أضف للمقارنة">${inCmp ? '✓' : '⇄'}</button>
          <a class="btn btn-primary" href="${ESC(p.url)}" target="_blank" rel="noopener nofollow">المنتج</a>
        </div>
      </div>
    </article>`;
  }

  function render() {
    const list = sorted(state.data.products.filter(matches));
    $('#cards').innerHTML = list.length
      ? list.map(cardHTML).join('')
      : `<div class="empty"><b>مفيش منتج مطابق للفلتر ده</b><span>جرّب تشيل فلتر أو توسّع نطاق السعر.</span></div>`;
    $('#countPill').textContent = `${fmt(list.length)} من ${fmt(state.data.products.length)} منتج`;

    const af = $('#activeFilters');
    const chips = [];
    if (state.q) chips.push(`بحث: ${state.q}`);
    state.cats.forEach(c => chips.push(catName(c)));
    if (state.type !== 'all') chips.push({ viral: 'فيروسي', value: 'قيمة', innovative: 'مبتكر' }[state.type]);
    if (state.minScore) chips.push(`سكور ${state.minScore}+`);
    if (state.free) chips.push('شحن مجاني');
    if (state.choice) chips.push('Choice');
    if (state.favOnly) chips.push('المفضلة');
    af.innerHTML = chips.map(t => `<span class="af">${ESC(t)}<button data-clear="1" aria-label="إزالة">×</button></span>`).join('');
  }

  function renderCategories() {
    const total = state.data.products.length;
    $('#catList').innerHTML = `<button class="cat ${state.cats.size === 0 ? 'on' : ''}" data-cat="">
        <span class="cat-emoji">🏷️</span><span>كل الفئات</span><span class="cat-n">${fmt(total)}</span></button>` +
      state.data.categories.filter(c => c.count).map(c => `<button class="cat ${state.cats.has(c.id) ? 'on' : ''}" data-cat="${c.id}" title="${ESC(c.desc)}">
        <span class="cat-emoji">${c.emoji}</span><span>${ESC(c.name)}</span><span class="cat-n">${fmt(c.count)}</span></button>`).join('');
  }

  function renderStats() {
    const ps = state.data.products;
    $('#stProducts').textContent = fmt(ps.length);
    $('#stPool').textContent = fmt(state.data.meta.poolSize);
    $('#stScore').textContent = fmt(Math.round(ps.reduce((s, p) => s + p.scores.total, 0) / ps.length));
    $('#stCats').textContent = fmt(state.data.categories.filter(c => c.count).length);
    const d = new Date(state.data.meta.updatedAt);
    $('#footUpdated').textContent = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { dateStyle: 'full', timeStyle: 'short', timeZone: 'Africa/Cairo' }).format(d);
    $('#heroDate').textContent = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Cairo' }).format(d);
  }

  /* ---------------- drawer ---------------- */
  function bar(label, v, hi) {
    return `<div class="bar"><span>${label}</span><span class="track"><span class="fill ${hi ? 'hi' : ''}" style="width:${v}%"></span></span><b>${v}</b></div>`;
  }

  function openProduct(id) {
    const p = state.data.products.find(x => x.id === id);
    if (!p) return;
    const d = $('#drawer');
    d.innerHTML = `
      <div class="drawer-h">
        <button class="icon-btn" data-close-drawer aria-label="إغلاق">✕</button>
        <span class="grow">${ESC(catName(p.cat))} • سكور ${fmt(p.scores.total)}/100</span>
        <button class="icon-btn" data-copy="${ESC(p.url)}" title="انسخ رابط المنتج">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>
        </button>
      </div>
      <div class="drawer-b">
        <div class="gallery">
          <div class="main"><img id="mainImg" src="${ESC(p.gallery[0] || p.image)}" alt="${ESC(p.titleAr)}" onerror="imgFallback(this)"></div>
          <div class="thumbs">${p.gallery.slice(0, 4).map((g, i) => `<button class="${i === 0 ? 'on' : ''}" data-thumb="${ESC(g)}"><img src="${ESC(g)}" alt="" loading="lazy" onerror="imgFallback(this)"></button>`).join('')}</div>
        </div>

        <h2 class="d-title">${ESC(p.titleAr)}</h2>
        <div class="d-en">${ESC(p.titleEn)}</div>

        <div class="d-price">
          <span class="big">${money(p.price)} <small style="font-size:13px;font-weight:600;color:var(--muted)">جنيه</small></span>
          ${p.listPrice ? `<span class="price-old">${money(p.listPrice)} جنيه</span><span class="badge deal">خصم ${fmt(p.disc)}%</span>` : ''}
          <span style="font-size:12px;color:var(--muted)">${p.verifiedAt ? `وقت الرصد: ${new Intl.DateTimeFormat('ar-EG-u-nu-latn', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Africa/Cairo' }).format(new Date(p.verifiedAt))}` : ''}</span>
        </div>

        <div class="section"><h4>المنتج في سطر</h4><p>${ESC(p.desc)}</p></div>

        <div class="section">
          <h4>ليه اخترناه</h4>
          <ul class="bullets">${p.why.map(w => `<li><span class="b-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="m20 6-11 11-5-5"/></svg></span><span>${ESC(w)}</span></li>`).join('')}</ul>
        </div>

        <div class="section">
          <h4>الأرقام اللي بنى عليها القرار</h4>
          <div class="bars">
            ${bar('الطلب', p.scores.demand, p.scores.demand >= 70)}
            ${bar('القيمة', p.scores.value)}
            ${bar('الهامش', p.scores.margin, p.scores.margin >= 75)}
            ${bar('الفيروسية', p.scores.viral, p.scores.viral >= 60)}
            ${bar('الابتكار', p.scores.innovation)}
          </div>
          <p class="note">الطلب محسوب من عدد المبيعات والتقييم وعدد المراجعات. عدّاد المبيعات وعدد المراجعات هنا جايين من نتائج بحث علي إكسبريس (بيتعرضوا كحد أدنى زي «10K+»)، فبيتكتبوا كتقدير مش كرقم دقيق. القيمة والهامش والفيروسية والابتكار تقديرات خبير مبنية على السعر وخصمه ومتوسط الفئة وطبيعة المنتج — مش قياس مباشر.</p>
        </div>

        <div class="section">
          <h4>أساس السعر</h4>
          <table class="cmp">
            <thead><tr><th>المرجع</th><th>السعر</th><th>ملاحظة</th></tr></thead>
            <tbody>
              <tr><td>سعر علي إكسبريس وقت الرصد</td><td class="num">${money(p.price)} ج</td><td>السعر الحالي للعرض</td></tr>
              ${p.listPrice ? `<tr><td>السعر قبل الخصم</td><td class="num">${money(p.listPrice)} ج</td><td>خصم ${fmt(p.disc)}%</td></tr>` : ''}
              ${(p.comparables || []).map(c => `<tr><td>${ESC(c.title).slice(0, 52)}…</td><td class="num">${money(c.price)} ج</td><td>${fmt(c.sold)} مبيعة (بحث) • <a href="${ESC(c.url)}" target="_blank" rel="noopener nofollow">رابط</a></td></tr>`).join('')}
              ${p.retail ? `<tr><td>${ESC(p.retail.label)}</td><td class="num">${money(p.retail.price)} ج</td><td><a href="${ESC(p.retail.url)}" target="_blank" rel="noopener nofollow">مثال منافس</a></td></tr>` : ''}
              <tr><td><b>سعر بيع مقترح (تقدير)</b></td><td class="num" dir="ltr"><b>${money(p.sellEstimate.low)}–${money(p.sellEstimate.high)}</b> ج</td><td>هامش ${Math.round((p.sellEstimate.low / p.price - 1) * 100)}%–${Math.round((p.sellEstimate.high / p.price - 1) * 100)}%</td></tr>
            </tbody>
          </table>
          <p class="note">سعر البيع المقترح تقدير خبير مش سعر مؤكد؛ بيتحسب من سعر التوريد ومتوسط السوق المصري ووجود مثال منافس. مش شامل الشحن أو رسوم الدفع.</p>
        </div>

        <div class="section"><h4>خطة البيع</h4><p>${ESC(p.sellIdea)}</p></div>
        <div class="section"><h4>فكرة الفيديو</h4><p>${ESC(p.videoIdea)}</p></div>

        <div class="section">
          <h4>المخاطر</h4>
          ${(p.risks || []).map(r => `<div class="risk">⚠️ <span>${ESC(r)}</span></div>`).join('') || '<p class="note">لا مخاطر مسجلة.</p>'}
        </div>

        <div class="section"><h4>فلتر الحلال</h4><p class="note">${ESC(p.halal)}</p></div>

        <div class="d-actions">
          <a class="btn btn-primary" href="${ESC(p.url)}" target="_blank" rel="noopener nofollow">افتح المنتج على علي إكسبريس</a>
          <button class="btn btn-line" data-cmp="${p.id}">${state.compare.includes(p.id) ? 'شيله من المقارنة' : 'أضف للمقارنة'}</button>
          <button class="btn btn-line" data-fav="${p.id}">${state.favs.has(p.id) ? '★ في المفضلة' : '☆ احفظه'}</button>
        </div>
      </div>`;
    d.classList.add('on');
    $('#scrim').classList.add('on');
    d.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    history.replaceState(null, '', `#/p/${id}`);
  }

  function closeDrawer() {
    $('#drawer').classList.remove('on');
    $('#scrim').classList.remove('on');
    $('#drawer').setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    if (location.hash.startsWith('#/p/')) history.replaceState(null, '', location.pathname + location.search);
  }

  /* ---------------- compare ---------------- */
  function renderCompare() {
    const items = state.compare.map(id => state.data.products.find(p => p.id === id)).filter(Boolean);
    $('#cmpbar').classList.toggle('on', items.length > 0);
    $('#cmpItems').innerHTML = items.map(p => `<span class="cmp-item"><img src="${ESC(p.image)}" alt=""><span>${ESC(p.titleAr)}</span><button data-cmp="${p.id}" aria-label="إزالة">×</button></span>`).join('');
    $('#cmpOpen').disabled = items.length < 2;
    $('#cmpOpen').style.opacity = items.length < 2 ? .55 : 1;
  }

  function openCompare() {
    const items = state.compare.map(id => state.data.products.find(p => p.id === id)).filter(Boolean);
    if (items.length < 2) return;
    const rows = [
      ['الصورة', p => `<img src="${ESC(p.image)}" alt="">`],
      ['السعر على علي إكسبريس', p => `<b>${money(p.price)} ج</b>`],
      ['سعر بيع مقترح', p => `<span dir="ltr">${money(p.sellEstimate.low)}–${money(p.sellEstimate.high)}</span> ج`],
      ['السكور', p => `${fmt(p.scores.total)}/100`],
      ['المبيعات', p => `${fmt(p.sold)} (عدّاد البحث)`],
      ['التقييم', p => { const t = revText(p); return t === '—' ? `${p.rating} (العدد غير موثّق)` : `${p.rating} (${t} تقييم)`; }],
      ['الفئة', p => ESC(catName(p.cat))],
      ['ليه اخترناه', p => ESC((p.why || [])[0] || '')],
      ['خطة البيع', p => ESC(p.sellIdea)],
      ['المخاطر', p => ESC((p.risks || [])[0] || '—')],
      ['الرابط', p => `<a href="${ESC(p.url)}" target="_blank" rel="noopener nofollow">افتح</a>`],
    ];
    $('#modalBody').innerHTML = `<div style="overflow:auto"><table class="cmp-table">
      <thead><tr><th></th>${items.map(p => `<th>${ESC(p.titleAr)}</th>`).join('')}</tr></thead>
      <tbody>${rows.map(([label, fn]) => `<tr><th>${label}</th>${items.map(p => `<td>${fn(p)}</td>`).join('')}</tr>`).join('')}</tbody>
    </table></div>`;
    $('#modal').classList.add('on');
  }

  /* ---------------- method ---------------- */
  function openMethod() {
    $('#methodBody').innerHTML = `
      <div class="section"><h4>1) الغربلة الأولى (آلي)</h4>
        <p>بناخد نتائج البحث الأعلى مبيعًا على علي إكسبريس في ${fmt(state.data.categories.length)} فئة، ونستبعد الإعلانات المدفوعة، وقطع الغيار، والبيع بالجملة، وأي منتج تحت 500 مبيعة أو تقييمه أقل من 4.5★ أو سعره خارج نطاق 100–4,000 جنيه.</p></div>
      <div class="section"><h4>2) فلتر الحلال والمخاطر</h4>
        <p>استبعاد آلي لأي منتج فيه كحول أو تبغ أو فيب أو قمار أو محتوى غير لائق أو رموز أديان أخرى أو أسلحة، ثم مراجعة يدوية للعنوان والصور قبل النشر.</p></div>
      <div class="section"><h4>3) السكور (100 نقطة)</h4>
        <p>الطلب 32% (مبيعات + تقييم + عدد المراجعات) — القيمة 20% (الخصم مقابل متوسط الفئة) — الهامش 22% (نطاق السعر المناسب للدروبشيبنج) — الفيروسية 13% — الابتكار 13%. الرقم النهائي معروض على كل كارت.</p></div>
      <div class="section"><h4>4) المراجعة اليدوية</h4>
        <p>بعد السكور، بنراجع كل منتج بعين خبير: هل فيه سبب شراء واضح؟ هل ينفع فيديو قصير يوصّله؟ هل فيه منافس ببيعه أغلى في السوق المصري؟ هل فيه خطر شحن أو جودة يخسّر العميل؟</p></div>
      <div class="section"><h4>5) اللي مكتوب ومين قاله</h4>
        <p><b>مُقاس (من علي إكسبريس):</b> السعر، الخصم، التقييم، الشحن المجاني، Choice، صور المنتج. و<b>حد أدنى/تقديري:</b> عدّاد المبيعات وعدد المراجعات، لأن نتائج البحث بتعرضهم بصيغة «10K+».</p>
        <p><b>تقدير خبير:</b> سعر البيع المقترح، درجات الفيروسية والابتكار والهامش، وفكرة الفيديو وخطة البيع.</p></div>
      <div class="section"><h4>6) التحديث</h4>
        <p>الصفحة بتتحدّث يوميًا: منتجات جديدة بتدخل، وأي منتج سعره اتغيّر أو اختفى بيتم تحديثه أو استبعاده. تاريخ آخر تحديث تحت في الفوتر.</p></div>`;
    $('#methodModal').classList.add('on');
  }

  /* ---------------- events ---------------- */
  function bind() {
    const setPrice = () => {
      let a = +$('#priceMin').value, b = +$('#priceMax').value;
      if (a > b) [a, b] = [b, a];
      const min = state.bounds.min, max = state.bounds.max;
      state.priceMin = Math.round(min + (max - min) * a / 100);
      state.priceMax = Math.round(min + (max - min) * b / 100);
      $('#priceOut').innerHTML = `<span dir="ltr">${money(state.priceMin)} – ${money(state.priceMax)}</span>`;
      const fill = $('#priceFill');
      fill.style.insetInlineStart = a + '%';
      fill.style.width = (b - a) + '%';
      render();
    };
    $('#priceMin').addEventListener('input', setPrice);
    $('#priceMax').addEventListener('input', setPrice);
    $('#scoreMin').addEventListener('input', e => {
      state.minScore = +e.target.value;
      $('#scoreOut').textContent = state.minScore;
      render();
    });
    $('#sort').addEventListener('change', e => { state.sort = e.target.value; render(); });

    let t;
    $('#q').addEventListener('input', e => {
      clearTimeout(t);
      t = setTimeout(() => { state.q = e.target.value.trim(); render(); }, 120);
    });

    document.addEventListener('keydown', e => {
      if (e.key === '/' && document.activeElement !== $('#q')) { e.preventDefault(); $('#q').focus(); }
      if (e.key === 'Escape') { closeDrawer(); $('#modal').classList.remove('on'); $('#methodModal').classList.remove('on'); }
    });

    document.addEventListener('click', e => {
      const t = e.target.closest('[data-cat],[data-open],[data-cmp],[data-fav],[data-thumb],[data-close-drawer],[data-copy],[data-type],[data-clear],[data-open-method]');
      if (!t) return;

      if (t.dataset.cat !== undefined && t.classList.contains('cat')) {
        const c = t.dataset.cat;
        if (!c) state.cats.clear();
        else state.cats.has(c) ? state.cats.delete(c) : state.cats.add(c);
        renderCategories(); render();
      }
      if (t.dataset.type) {
        state.type = t.dataset.type;
        $$('#typeChips .chip').forEach(b => b.classList.toggle('on', b.dataset.type === state.type));
        render();
      }
      if (t.dataset.clear) {
        state.q = ''; $('#q').value = ''; state.cats.clear(); state.type = 'all';
        state.minScore = 0; $('#scoreMin').value = 0; $('#scoreOut').textContent = '0';
        state.free = false; state.choice = false; state.favOnly = false;
        ['swFree', 'swChoice', 'swFav'].forEach(id => { $('#' + id).classList.remove('on'); $('#' + id).setAttribute('aria-pressed', 'false'); });
        $('#priceMin').value = 0; $('#priceMax').value = 100;
        $$('#typeChips .chip').forEach(b => b.classList.toggle('on', b.dataset.type === 'all'));
        setPrice(); renderCategories(); render();
      }
      if (t.dataset.open) openProduct(t.dataset.open);
      if (t.dataset.closeDrawer !== undefined) closeDrawer();
      if (t.dataset.copy) { navigator.clipboard?.writeText(t.dataset.copy); toast('تم نسخ الرابط'); }
      if (t.dataset.thumb) {
        $('#mainImg').src = t.dataset.thumb;
        $$('.thumbs button').forEach(b => b.classList.toggle('on', b === t));
      }
      if (t.dataset.fav) {
        const id = t.dataset.fav;
        state.favs.has(id) ? state.favs.delete(id) : state.favs.add(id);
        saveFavs(); render(); renderCompare();
        if ($('#drawer').classList.contains('on')) openProduct(id);
        toast(state.favs.has(id) ? 'اتحفظ في المفضلة' : 'اتشال من المفضلة');
      }
      if (t.dataset.cmp) {
        const id = t.dataset.cmp;
        if (state.compare.includes(id)) state.compare = state.compare.filter(x => x !== id);
        else if (state.compare.length >= 3) toast('المقارنة بحد أقصى 3 منتجات');
        else state.compare.push(id);
        renderCompare(); render();
      }
      if (t.hasAttribute('data-open-method')) openMethod();
    });

    ['swFree', 'swChoice', 'swFav'].forEach(id => {
      $('#' + id).addEventListener('click', e => {
        const b = e.currentTarget;
        const on = !b.classList.contains('on');
        b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
        if (id === 'swFree') state.free = on;
        if (id === 'swChoice') state.choice = on;
        if (id === 'swFav') state.favOnly = on;
        render();
      });
    });

    $('#clearCats').addEventListener('click', () => { state.cats.clear(); renderCategories(); render(); });
    $('#resetPrice').addEventListener('click', () => { $('#priceMin').value = 0; $('#priceMax').value = 100; setPrice(); });
    $('#favBtn').addEventListener('click', () => {
      state.favOnly = !state.favOnly;
      $('#swFav').classList.toggle('on', state.favOnly);
      $('#swFav').setAttribute('aria-pressed', String(state.favOnly));
      render();
      if (state.favOnly) document.getElementById('grid').scrollIntoView({ behavior: 'smooth' });
    });
    $('#ctaExplore').addEventListener('click', () => setTimeout(() => document.getElementById('grid').scrollIntoView({ behavior: 'smooth' }), 10));
    $('#scrim').addEventListener('click', closeDrawer);
    $('#cmpOpen').addEventListener('click', openCompare);
    $('#cmpClear').addEventListener('click', () => { state.compare = []; renderCompare(); render(); });
    $('#modalClose').addEventListener('click', () => $('#modal').classList.remove('on'));
    $('#methodClose').addEventListener('click', () => $('#methodModal').classList.remove('on'));
    $('#modal').addEventListener('click', e => { if (e.target.id === 'modal') $('#modal').classList.remove('on'); });
    $('#methodModal').addEventListener('click', e => { if (e.target.id === 'methodModal') $('#methodModal').classList.remove('on'); });
  }

  /* ---------------- boot ---------------- */
  async function boot() {
    const res = await fetch('data/products.json', { cache: 'no-store' });
    state.data = await res.json();
    const prices = state.data.products.map(p => p.price);
    state.bounds = { min: Math.floor(Math.min(...prices) / 10) * 10, max: Math.ceil(Math.max(...prices) / 10) * 10 };
    state.priceMin = state.bounds.min;
    state.priceMax = state.bounds.max;
    $('#priceOut').innerHTML = `<span dir="ltr">${money(state.priceMin)} – ${money(state.priceMax)}</span>`;
    $('#priceFill').style.insetInlineStart = '0%';
    $('#priceFill').style.width = '100%';

    renderStats();
    renderCategories();
    render();
    renderCompare();
    bind();

    const upd = () => {
      const n = state.favs.size;
      $('#favCount').textContent = n;
      $('#favCount').hidden = n === 0;
    };
    upd();
    document.addEventListener('click', e => { if (e.target.closest('[data-fav]')) setTimeout(upd, 0); });

    const route = () => {
      const m = location.hash.match(/^#\/p\/(\w+)/);
      if (m) openProduct(m[1]);
      else if (location.hash === '#method') openMethod();
    };
    route();
    window.addEventListener('hashchange', route);
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
