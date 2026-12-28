import json, os, subprocess, sys
from PIL import Image, ImageDraw

day = sys.argv[1]
ids = sys.argv[2].split(',')
raw = {i['id']: i for i in json.load(open(f'data/raw/{day}.json'))['items']}
out = f'/tmp/gal_{day}'
os.makedirs(out, exist_ok=True)
n = 0
for i in ids:
    for j, u in enumerate(raw[i]['gallery'][:4]):
        p = f'{out}/{n+1:02d}_{j}.jpg'
        if not os.path.exists(p):
            subprocess.run(['curl', '-s', '-L', '-o', p, u], timeout=25)
    n += 1

files = sorted(os.listdir(out))
by = {}
for f in files:
    by.setdefault(f.split('_')[0], []).append(os.path.join(out, f))
T = 260
sheet = Image.new('RGB', (4 * T, len(by) * (T + 22)), 'white')
d = ImageDraw.Draw(sheet)
for r, (k, fs) in enumerate(sorted(by.items())):
    y = r * (T + 22)
    d.text((4, y + 4), '#' + k, fill='red')
    for c, f in enumerate(fs[:4]):
        try:
            im = Image.open(f).convert('RGB')
            im.thumbnail((T, T))
            sheet.paste(im, (c * T, y + 20))
        except Exception:
            pass
sheet.save(f'/tmp/sheet_{day}.jpg', quality=85)
print('images', len(files), 'sheet', sheet.size)
