#!/usr/bin/env python3
"""The element effects behind every monster (Eugene, 22 Dec 2026): his Grok effect catalogues (18 Dec, 5 x 5 grids per
element) replace the old flat ones. Three arrangements per element, so a page of cards is not one picture repeated.

Reads  _final_art/fx/cells/<element>_<sheet>_<nn>.png   the pieces picked from the catalogues
Writes assets/fx/fx_<element>_<1..3>.png  (640 px, clear background); then run tools/art/build_game_art.py
The big pieces sit up and to the sides and the middle stays open: the monster stands there.
"""
import math, os, random
from PIL import Image, ImageChops, ImageDraw, ImageFilter

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
S = 640
GLOW = {'ember': (255, 140, 40), 'stone': (168, 110, 255), 'frost': (130, 215, 255), 'tide': (40, 190, 235), 'grove': (150, 225, 80)}
# per element: three sets of (two big, three middle, five small) pieces
SETS = {
    'ember': [(['a_01', 'a_22'], ['a_20', 'b_10', 'a_08'], ['a_23', 'a_08', 'a_23']),
              (['a_22', 'b_10'], ['a_08', 'a_02', 'a_01'], ['a_23', 'a_20', 'a_08']),
              (['a_20', 'a_01'], ['a_23', 'a_22', 'a_08'], ['b_10', 'a_08', 'a_23'])],
    'stone': [(['a_01', 'a_22'], ['a_08', 'b_04', 'a_14'], ['a_08', 'a_22', 'a_08']),
              (['b_04', 'a_14'], ['a_01', 'a_08', 'b_13'], ['a_22', 'a_08', 'a_14']),
              (['b_01', 'a_08'], ['a_22', 'a_01', 'b_04'], ['a_14', 'a_22', 'a_08'])],
    'frost': [(['b_01', 'a_02'], ['a_17', 'b_20', 'a_07'], ['a_01', 'a_07', 'b_01']),
              (['a_16', 'a_17'], ['b_01', 'a_07', 'b_07'], ['b_01', 'a_01', 'a_07']),
              (['b_20', 'b_01'], ['a_01', 'a_16', 'a_17'], ['a_07', 'b_01', 'b_07'])],
    'tide': [(['a_21', 'b_22'], ['a_06', 'a_04', 'a_02'], ['a_21', 'a_04', 'a_21']),
             (['b_03', 'a_21'], ['a_02', 'a_06', 'a_04'], ['a_21', 'b_22', 'a_04']),
             (['a_06', 'a_02'], ['a_21', 'b_22', 'b_05'], ['a_04', 'a_21', 'a_06'])],
    'grove': [(['a_09', 'a_24'], ['b_21', 'b_11', 'a_22'], ['b_11', 'b_21', 'b_11']),
              (['a_22', 'b_21'], ['a_24', 'a_22', 'b_11'], ['a_09', 'b_11', 'b_21']),
              (['a_22', 'a_24'], ['a_09', 'a_24', 'b_21'], ['b_11', 'a_09', 'b_11'])],
}
PUDDLE = {'grove_a_09': .9, 'tide_a_21': .84, 'tide_a_02': .93, 'tide_b_22': .93, 'tide_b_03': .95, 'tide_b_05': .9}  # keep this much from the top: a pale floor spot is below

def cell(name):
    im = Image.open(os.path.join(ROOT, '_final_art', 'fx', 'cells', name + '.png')).convert('RGBA')
    if name in PUDDLE: im = im.crop((0, 0, im.width, round(im.height * PUDDLE[name])))
    # the cutter left a thin white rim: fade near-white, half-clear pixels
    r, g, b, a = im.split()
    lo = ImageChops.darker(ImageChops.darker(r, g), b)
    rim = Image.eval(lo, lambda v: 255 if v < 225 else max(0, round(255 - (v - 225) * 8.5)))
    edge = a.filter(ImageFilter.MinFilter(9))  # deep inside a piece white is a highlight: kept
    a = ImageChops.multiply(a, ImageChops.lighter(rim, edge))
    im.putalpha(a)
    return im.crop(im.getbbox())

def compose(el, v):
    big, mid, small = SETS[el][v]
    rnd = random.Random(f'{el}{v}')
    base = Image.new('RGBA', (S, S), GLOW[el] + (0,))
    m = Image.new('L', (S, S), 0)
    ImageDraw.Draw(m).ellipse((S * .2, S * .2, S * .8, S * .8), fill=130)
    base.putalpha(m.filter(ImageFilter.GaussianBlur(44)))
    flip = -1 if v == 1 else 1
    # angle (0 = up, clockwise), distance from the middle, size
    spots = [(-48, .335, .37), (52, .335, .34)], [(0, .385, .23), (-98, .375, .25), (100, .375, .25)], [(-24, .43, .13), (28, .44, .12), (-130, .43, .16)]
    for names, where in zip((small, mid, big), (spots[2], spots[1], spots[0])):
        for n, (ang, dist, size) in zip(names, where):
            p = cell(f'{el}_{n}')
            k = size * S / max(p.size)
            p = p.resize((max(1, round(p.width * k)), max(1, round(p.height * k))), Image.LANCZOS)
            p = p.rotate(rnd.uniform(-14, 14), expand=True, resample=Image.BICUBIC)
            a = math.radians(ang * flip + rnd.uniform(-6, 6))
            x, y = S / 2 + math.sin(a) * dist * S, S / 2 - math.cos(a) * dist * S
            x = min(S - p.width / 2, max(p.width / 2, x)); y = min(S - p.height / 2, max(p.height / 2, y))
            base.alpha_composite(p, (max(0, round(x - p.width / 2)), max(0, round(y - p.height / 2))))
    return base

if __name__ == '__main__':
    for el in SETS:
        for v in range(3):
            compose(el, v).save(os.path.join(ROOT, 'assets', 'fx', f'fx_{el}_{v + 1}.png'))
    print('15 element effects written')
