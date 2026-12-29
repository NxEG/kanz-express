# Card thumbnails: the grid only needs ~480px, so the page does not pull 10+ MB of full images.
import json, os
from PIL import Image
d = json.load(open('data/products.json'))
os.makedirs('assets/img/t', exist_ok=True)
made = 0
for p in d['products']:
    # every gallery image gets a small webp: the product page shows them as 120px thumbs,
    # and a full-size image there leaves a blank square while it loads
    for src in [p.get('image'), *(p.get('gallery') or [])]:
        if not src or not src.startswith('assets/img/'):
            continue
        out = 'assets/img/t/' + os.path.basename(src).rsplit('.', 1)[0] + '.webp'
        if not os.path.exists(out):
            try:
                im = Image.open(src).convert('RGB')
                im.thumbnail((520, 520), Image.LANCZOS)
                im.save(out, 'WEBP', quality=78, method=4)
                made += 1
            except Exception as e:
                print('thumb failed', src, str(e)[:60])
    src = p.get('image')
    if src and src.startswith('assets/img/'):
        p['cardImage'] = 'assets/img/t/' + os.path.basename(src).rsplit('.', 1)[0] + '.webp'
json.dump(d, open('data/products.json', 'w'), ensure_ascii=False, indent=1)
print('thumbs made', made, 'total', len(os.listdir('assets/img/t')))
