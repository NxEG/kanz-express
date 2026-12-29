import json, re

sc = json.load(open('/tmp/scored.json'))
cat = json.load(open('data/products.json'))['products']
have = {p['id'] for p in cat}
have_titles = {re.sub(r'[^a-z]', '', (p.get('titleEn') or '').lower())[:40] for p in cat}
BADW = ['christmas', 'santa', 'tesla', 'apple', 'iphone', 'samsung', 'xiaomi', 'logitech', 'essager', 'jbl',
        'anker', 'baseus', 'ugreen', 'casio', 'nike', 'adidas', 'gopro', 'dyson', 'philips', 'bosch',
        'huawei', 'lenovo', 'asus', 'razer', 'realme', 'honor', 'canon', 'nikon', 'makita', 'dewalt',
        'bucaro', 'starmap']
seen = set()
out = []
for p in sc:
    if p['id'] in have:
        continue
    t = p['titleEn'].lower()
    if any(w in t for w in BADW):
        continue
    k = re.sub(r'[^a-z]', '', t)[:40]
    if k in have_titles or k in seen:
        continue
    seen.add(k)
    out.append(p)
json.dump([p['id'] for p in out], open('/tmp/cands.json', 'w'))
bycat = {}
for p in out:
    bycat.setdefault(p['cat'], []).append(p)
print(len(out), 'candidates')
for c, arr in bycat.items():
    print('==', c)
    for p in arr[:5]:
        print('%3d | %6.0f | sold %6d | %s | %s' % (p['scores']['total'], p['price'], p['sold'], p['id'], p['titleEn'][:70]))
