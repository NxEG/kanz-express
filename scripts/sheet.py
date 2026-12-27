from PIL import Image, ImageDraw
import os, glob
files = sorted(glob.glob('/tmp/gal2/*.jpg'))
by = {}
for f in files:
    by.setdefault(os.path.basename(f).split('_')[0], []).append(f)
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
sheet.save('/tmp/gal_sheet2.jpg', quality=85)
print(sheet.size)
