const ids = ["1005012655500884","1005012176962892","1005012986586899","1005009806903216","1005006966251590","1005009719286119","1005006956233010","1005006966504080","1005007413274233","1005006995257180","1005008319999957","1005007805404956","1005008248123260"];
const out = [];
for (const id of ids) {
  try {
    const r = await fetch('https://www.aliexpress.com/item/' + id + '.html', { credentials: 'include' });
    const h = await r.text();
    const g = (re) => { const m = h.match(re); return m ? m[1] : null; };
    out.push({
      id, status: r.status, bytes: h.length,
      rating: g(/"averageStar":"?([\d.]+)/),
      reviews: g(/"totalValidNum":(\d+)/),
      trade: g(/"tradeCount":(\d+)/),
      fmt: g(/"formatTradeCount":"([^"]+)"/),
      orders: g(/"orders":"?([\d,]+)/),
      title: g(/"subject":"([^"]{5,80})"/)
    });
  } catch (e) { out.push({ id, error: String(e).slice(0, 80) }); }
  await new Promise(r => setTimeout(r, 700));
}
return out;
