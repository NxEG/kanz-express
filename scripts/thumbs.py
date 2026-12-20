# Card thumbnails: the grid only needs ~480px, so the page does not pull 10+ MB of full images.
import json, os
from PIL import Image
d = json.load(open('data/products.json'))
os.makedirs('assets/img/t', exist_ok=True)
made = 0
for p in d['products']:
    src = p.get('image')
    if not src or not src.startswith('assets/img/'):
        continue
    out = 'assets/img/t/' + os.path.basename(src).rsplit('.', 1)[0] + '.webp'
    if not os.path.exists(out):
        im = Image.open(src).convert('RGB')
        im.thumbnail((520, 520), Image.LANCZOS)
        im.save(out, 'WEBP', quality=78, method=4)
        made += 1
    p['cardImage'] = out
json.dump(d, open('data/products.json', 'w'), ensure_ascii=False, indent=1)
print('thumbs made', made, 'total', len(os.listdir('assets/img/t')))
