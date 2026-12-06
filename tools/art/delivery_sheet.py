"""Brief 028: eye check that the new game-size pictures look the same at game size.

  <ComfyUI venv python> tools/art/delivery_sheet.py [out.png]

For a spread of creatures, each row shows: the old inline picture (160px q72, from main's js/art_creatures.js)
drawn at 150px | the new 256px file at 150px | the new 128px file at 75px | the 1024px master at 150px.
On the same checkerboard, at 1x. Default output: output/monster-fusion/brief028/delivery_sheet.png.
"""
import base64, io, json, os, re, subprocess, sys

from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(__file__))
from v2_contact_sheet import checker, PLUM  # noqa: E402
import build_creature_art as bca  # noqa: E402

ROOT = bca.ROOT
CODES = ['beast_brute_baby_ember', 'avian_seer_teen_frost', 'wyrm_trickster_kid_grove', 'crawler_tender_teen_tide',
         'construct_guardian_baby_stone', 'hybrid_avian_wyrm_seer_ember', 'beast_tender_teen_stone',
         'crawler_brute_teen_stone', 'hybrid_crawler_wyrm_trickster_frost', 'avian_guardian_kid_tide',
         'wyrm_brute_teen_ember', 'construct_trickster_teen_grove']
CELL = 170


def old_pack():
    src = subprocess.run(['git', 'show', 'origin/main:js/art_creatures.js'], cwd=ROOT, capture_output=True,
                         text=True, encoding='utf8').stdout
    return json.loads(re.search(r'export const CREATURE_ART = (\{.*\});', src, re.S).group(1))


def master_for(key):
    for _tag, folder in bca.sources():
        for f in os.listdir(folder):
            if f.endswith('.png') and not f.endswith('_raw.png') and bca.game_key(f[:-4]) == key:
                return os.path.join(folder, f)
    return None


def fit(im, px):
    im = im.convert('RGBA')
    im.thumbnail((px, px), Image.LANCZOS)
    return im


def main(out):
    old = old_pack()
    heads = ['before: inline 160px q72 @150', 'new 256px file @150', 'new 128px file @75', 'master 1024px @150']
    sheet = Image.new('RGB', (CELL * 4 + 200, 30 + CELL * len(CODES)), PLUM)
    d = ImageDraw.Draw(sheet)
    for i, h in enumerate(heads):
        d.text((200 + i * CELL + 4, 8), h, fill='white')
    for r, key in enumerate(CODES):
        y = 30 + r * CELL
        d.text((6, y + 70), key, fill='white')
        ims = []
        e = old.get(key)
        ims.append((fit(Image.open(io.BytesIO(base64.b64decode(e[1].split(',', 1)[1]))), 150) if e else None))
        ims.append(fit(Image.open(os.path.join(ROOT, 'assets', 'creatures', '256', key + '.webp')), 150))
        ims.append(fit(Image.open(os.path.join(ROOT, 'assets', 'creatures', '128', key + '.webp')), 75))
        m = master_for(key)
        ims.append(fit(Image.open(m), 150) if m else None)
        for c, im in enumerate(ims):
            bg = checker(CELL - 10, CELL - 10)
            if im is not None:
                bg.paste(im, ((bg.width - im.width) // 2, (bg.height - im.height) // 2), im)
            sheet.paste(bg, (200 + c * CELL + 5, y + 5))
    os.makedirs(os.path.dirname(out), exist_ok=True)
    sheet.save(out)
    print(out, sheet.size)


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'output', 'monster-fusion', 'brief028', 'delivery_sheet.png'))
