"""Contact sheet of every cover and screenshot, labelled, max 2400 px wide. Run from the repo root."""
import glob, os
from PIL import Image, ImageDraw, ImageFont
D = '_marketing/portal-2026-12'
font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 20)
def group(paths, h):
    return [(os.path.relpath(p, D), Image.open(p).convert('RGB')) for p in paths], h
rows = []
covers = sorted(glob.glob(f'{D}/covers/*.jpg'))
rows.append(group([p for p in covers if p.endswith('-A.jpg')], 300))
rows.append(group([p for p in covers if p.endswith('-B.jpg')], 300))
shots = sorted(glob.glob(f'{D}/screenshots/*.jpg'))
rows.append(group([p for p in shots if 'portrait' in p], 420))
rows.append(group([p for p in shots if 'landscape' in p], 230))
W = 2400; pad = 16; lab = 30
lines = []  # wrap each group into lines that fit W
for items, h in rows:
    cur, x = [], pad
    for name, im in items:
        w = int(im.width * h / im.height)
        if cur and x + w + pad > W: lines.append((cur, h)); cur, x = [], pad
        cur.append((name, im.resize((w, h), Image.LANCZOS))); x += w + pad
    if cur: lines.append((cur, h))
H = pad + sum(h + lab + pad for _, h in lines)
sheet = Image.new('RGB', (W, H), (22, 14, 44)); d = ImageDraw.Draw(sheet); y = pad
for items, h in lines:
    x = pad
    for name, im in items:
        sheet.paste(im, (x, y))
        lab_txt = os.path.basename(name).rsplit('.', 1)[0].replace('crazygames-', 'CG ').replace('itch-', 'itch ').replace('portrait-', 'P ').replace('landscape-', 'L ')
        f = font
        for px in (20, 17, 14, 12):
            f = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', px)
            if d.textlength(lab_txt, font=f) <= im.width: break
        d.text((x, y + h + 4), lab_txt, font=f, fill=(255, 220, 150)); x += im.width + pad
    y += h + lab + pad
sheet.save(f'{D}/sheet.jpg', quality=88)
print(sheet.size)
