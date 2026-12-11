"""Brief 089: one sheet per store item. Each row starts with an existing Grok icon for comparison.
Row 1: the 4 design seeds. Rows 2-3: style results at denoise 0.55 and 0.65 (column = design seed).
Each image also gets a 48px copy in its corner area (the in-game size check)."""
import json, os, sys
from PIL import Image, ImageDraw
ROOT = r'C:\Users\eugen\Documents\Claude\Monster Fusion Tycoon'
OUT = os.path.join(ROOT, 'output', 'monster-fusion', 'brief089')
C, S, P, H = 256, 48, 10, 24
def checker(w, h, s=12):
    im = Image.new('RGB', (w, h), '#ffffff'); d = ImageDraw.Draw(im)
    for y in range(0, h, s):
        for x in range(0, w, s):
            if (x // s + y // s) % 2: d.rectangle([x, y, x+s-1, y+s-1], fill='#e4e4ec')
    return im
def fit(p, n):
    im = Image.open(p).convert('RGBA'); im.thumbnail((n, n), Image.LANCZOS); return im
def cell(sheet, d, p, x, y, lab):
    d.text((x+4, y+4), lab, fill='white')
    bg = checker(C, C); sheet.paste(bg, (x, y+H))
    if p and os.path.isfile(p):
        im = fit(p, C); sheet.paste(im, (x+(C-im.width)//2, y+H+(C-im.height)//2), im)
        sm = fit(p, S); sheet.paste(checker(S, S, 6), (x, y+H+C+4)); sheet.paste(sm, (x+(S-sm.width)//2, y+H+C+4+(S-sm.height)//2), sm)
        d.text((x+S+6, y+H+C+20), '48px', fill='#bbb')
    else:
        d.text((x+8, y+H+C//2), 'MISSING / FAILED', fill='#ff6060')
ROW = H + C + S + 12
for code, grok in [('store_essence_pouch', 'icon_essence'), ('store_founder_banner', 'icon_relic'),
                   ('store_lantern_night', 'icon_essence'), ('store_relic', 'icon_relic')]:
    dm = json.load(open(os.path.join(OUT, f'{code}_t01', 'manifest.json'), encoding='utf8'))
    seeds = [i['seed'] for i in dm['images']]
    W = P + (C+P)*(1+len(seeds)); sheet = Image.new('RGB', (W, 40 + 3*ROW + P), '#2A2238'); d = ImageDraw.Draw(sheet)
    d.text((P, 12), f'{code} t01 (brief 089 style test, provisional; no IP-Adapter). Left column: existing Grok {grok}.png', fill='white')
    gp = os.path.join(ROOT, 'assets', 'icons', grok + '.png')
    for r, title in enumerate(['design', 'style d0.55', 'style d0.65']):
        y = 40 + r*ROW
        cell(sheet, d, gp, P, y, f'Grok {grok}')
        for i, s in enumerate(seeds):
            x = P + (C+P)*(i+1)
            if r == 0:
                info = dm['images'][i]; p = os.path.join(OUT, f'{code}_t01', info['file']); lab = f'design seed {s}'
            else:
                den = (55, 65)[r-1]; sd = os.path.join(OUT, f'{code}_t01_style_s{s}'); p = None
                mp = os.path.join(sd, 'manifest.json')
                if os.path.isfile(mp):
                    sm = json.load(open(mp, encoding='utf8'))
                    hit = [im for im in sm['images'] if f'_d{den}' in im['file']]
                    p = os.path.join(sd, hit[0]['file']) if hit else None
                lab = f'from seed {s}, denoise 0.{den}'
            cell(sheet, d, p, x, y, lab)
    dst = os.path.join(OUT, f'{code}_style_sheet.png'); sheet.save(dst); print(dst)
