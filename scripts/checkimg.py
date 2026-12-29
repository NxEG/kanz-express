import json, os
from PIL import Image

d = json.load(open('data/products.json'))
bad = []
missing = 0
checked = 0
for p in d['products']:
    for g in p.get('gallery') or []:
        if not isinstance(g, str) or not g.startswith('assets/img/'):
            continue
        checked += 1
        if not os.path.exists(g):
            missing += 1
            bad.append((p['id'], g, 'missing'))
            continue
        try:
            im = Image.open(g)
            im.verify()
        except Exception as e:
            bad.append((p['id'], g, 'broken:' + str(e)[:40]))
print('checked', checked, 'missing', missing, 'bad', len(bad))
for b in bad[:10]:
    print(b)
ids = sorted({b[0] for b in bad})
print('products affected', len(ids), ids[:10])
json.dump(ids, open('/tmp/bad_img_products.json', 'w'))
