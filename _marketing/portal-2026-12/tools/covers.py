"""Portal covers for Monster Fusion Tycoon (20 Dec 2026). Marketing only.
Run from the repo root: python3 _marketing/portal-2026-12/tools/covers.py
Needs Pillow, numpy, fontTools + brotli (to read the game's display font, Alegreya SC ExtraBold, from its woff2)."""
import io, os, random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageChops
from fontTools.ttLib import TTFont

ROOT = os.getcwd()
OUT = os.path.join(ROOT, '_marketing/portal-2026-12/covers')
CR = os.path.join(ROOT, 'assets/creatures/1024')
os.makedirs(OUT, exist_ok=True)

_f = TTFont(os.path.join(ROOT, 'assets/fonts/journal-display.woff2')); _f.flavor = None
_buf = io.BytesIO(); _f.save(_buf); FONT_BYTES = _buf.getvalue()
def font(px): return ImageFont.truetype(io.BytesIO(FONT_BYTES), px)

def creature(name, flip=False):
    im = Image.open(os.path.join(CR, name + '.webp')).convert('RGBA')
    a = im.getchannel('A').point(lambda v: 0 if v < 40 else v)  # drop the faint matte haze around the cut-out
    im.putalpha(a)
    im = im.crop(a.point(lambda v: 255 if v > 8 else 0).getbbox())
    return im.transpose(Image.FLIP_LEFT_RIGHT) if flip else im

# --- background pieces -------------------------------------------------------------------------------------------
def twilight(W, H):
    y = np.linspace(0, 1, H)[:, None]; x = np.linspace(0, 1, W)[None, :]
    top = np.array([16, 10, 46]); mid = np.array([44, 22, 92]); bot = np.array([78, 34, 112])
    t = y * np.ones_like(x)
    c = np.where(t[..., None] < .6, top + (mid - top) * (t[..., None] / .6), mid + (bot - mid) * ((t[..., None] - .6) / .4))
    vig = 1 - .45 * (((x - .5) * 1.6) ** 2 + ((y - .45) * 1.3) ** 2)
    return Image.fromarray(np.clip(c * vig[..., None], 0, 255).astype(np.uint8), 'RGB')

def stars(img, n, seed=7):
    r = random.Random(seed); W, H = img.size
    lay = Image.new('RGBA', img.size, (0, 0, 0, 0)); d = ImageDraw.Draw(lay)
    for _ in range(n):
        x, y = r.random() * W, r.random() * H * .85; s = r.choice([.6, .8, 1, 1, 1.4, 2.2]) * max(W, H) / 1400
        a = int(120 + 135 * r.random()); col = r.choice([(255, 246, 220), (220, 225, 255), (255, 214, 150)])
        d.ellipse([x - s, y - s, x + s, y + s], fill=col + (a,))
    glow = lay.filter(ImageFilter.GaussianBlur(max(W, H) / 500))
    img.alpha_composite(glow); img.alpha_composite(lay)

def add_light(img, cx, cy, rad, col, strength=1.0, power=2.0):
    W, H = img.size
    y, x = np.ogrid[:H, :W]
    d = np.sqrt((x - cx) ** 2 + (y - cy) ** 2) / rad
    a = np.clip(1 - d, 0, 1) ** power * strength
    base = np.asarray(img.convert('RGB')).astype(np.float32)
    out = base + a[..., None] * np.array(col, np.float32)  # additive (screen-ish)
    res = Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), 'RGB').convert('RGBA')
    res.putalpha(img.getchannel('A')); return res

def sparks(img, cx, cy, spread, n, cols, seed=3):
    r = random.Random(seed); lay = Image.new('RGBA', img.size, (0, 0, 0, 0)); d = ImageDraw.Draw(lay)
    for _ in range(n):
        ang = r.random() * 6.283; dist = spread * r.random() ** .7
        x = cx + np.cos(ang) * dist * 1.3; y = cy + np.sin(ang) * dist * .8
        s = spread * (.003 + .008 * r.random() ** 2); col = r.choice(cols)
        d.ellipse([x - s, y - s, x + s, y + s], fill=col + (int(170 + 85 * r.random()),))
    img.alpha_composite(lay.filter(ImageFilter.GaussianBlur(spread * .01))); img.alpha_composite(lay)

# --- placing creatures -----------------------------------------------------------------------------------------
def place(img, cr, cx, bottom, h, rim=(170, 120, 255), shadow=True):
    w = int(cr.width * h / cr.height); c = cr.resize((w, int(h)), Image.LANCZOS)
    x, y = int(cx - w / 2), int(bottom - h)
    if shadow:
        sh = Image.new('RGBA', img.size, (0, 0, 0, 0)); ImageDraw.Draw(sh).ellipse([cx - w * .38, bottom - h * .05, cx + w * .38, bottom + h * .05], fill=(8, 4, 24, 170))
        img.alpha_composite(sh.filter(ImageFilter.GaussianBlur(h * .03)))
    m = int(h * .12); a = Image.new('L', (w + 2 * m, c.height + 2 * m), 0); a.paste(c.getchannel('A'), (m, m))
    glow = Image.new('RGBA', a.size, rim + (0,)); glow.putalpha(a.filter(ImageFilter.GaussianBlur(h * .035)).point(lambda v: int(v * .85)))
    img.paste(Image.alpha_composite(img.crop((x - m, y - m, x - m + a.width, y - m + a.height)), glow), (x - m, y - m))
    img.paste(Image.alpha_composite(img.crop((x, y, x + c.width, y + c.height)), c), (x, y))

# --- wordmark ----------------------------------------------------------------------------------------------------
def wordmark(width):
    """MONSTER FUSION / TYCOON in the game's display font: gold face with a bevel, plum outline, violet glow,
    'by Ebon Tide Studios' under it. Placeholder until a proper logo exists."""
    S = 2400; f1 = font(300); f2 = font(250); f3 = font(92)
    l1, l2, l3 = 'MONSTER FUSION', 'TYCOON', 'by Ebon Tide Studios'
    def tw(t, f): b = f.getbbox(t); return b[2] - b[0], b[3] - b[1], b
    w1, h1, b1 = tw(l1, f1); w2, h2, b2 = tw(l2, f2); w3, h3, b3 = tw(l3, f3)
    M = 90; Wc = max(w1, w2) + 2 * M; Hc = h1 + h2 + h3 + 2 * M + 60 + 70
    mask = Image.new('L', (Wc, Hc), 0); d = ImageDraw.Draw(mask)
    y1 = M; y2 = y1 + h1 + 50
    d.text(((Wc - w1) / 2 - b1[0], y1 - b1[1]), l1, font=f1, fill=255)
    d.text(((Wc - w2) / 2 - b2[0], y2 - b2[1]), l2, font=f2, fill=255)
    ol = mask.filter(ImageFilter.MaxFilter(25)).filter(ImageFilter.GaussianBlur(1.5))   # plum outline
    rimm = ol.filter(ImageFilter.MaxFilter(11)).filter(ImageFilter.GaussianBlur(1.5))     # thin outer gold rim
    m = np.asarray(mask).astype(np.float32) / 255
    # bevel from the blurred face's slope, lit from the top-left
    bl = np.asarray(mask.filter(ImageFilter.GaussianBlur(9))).astype(np.float32) / 255
    gy, gx = np.gradient(bl); shade = np.clip(-(gx * .6 + gy * 1.0) * 9, -1, 1)
    yy = np.arange(Hc, dtype=np.float32)[:, None] * np.ones((1, Wc))
    # per-line vertical gold gradient
    def band(y0, h):
        t = np.clip((yy - y0) / h, 0, 1)
        stops = [(0, (255, 248, 210)), (.42, (255, 211, 96)), (.55, (232, 158, 40)), (1, (150, 82, 18))]
        out = np.zeros((Hc, Wc, 3), np.float32)
        for (ta, ca), (tb, cb) in zip(stops, stops[1:]):
            sel = (t >= ta) & (t <= tb); k = ((t - ta) / (tb - ta))[..., None]
            out[sel] = (np.array(ca) + (np.array(cb) - np.array(ca)) * k)[sel]
        return out
    gold = np.where((yy < y2 - 20)[..., None], band(y1, h1), band(y2, h2))
    face = np.clip(gold + shade[..., None] * np.where(shade[..., None] > 0, 110, 90), 0, 255)
    # inner top sheen
    plum = np.array([58, 26, 110], np.float32); rimc = np.array([255, 205, 110], np.float32)
    rgb = np.zeros((Hc, Wc, 3), np.float32)
    ra = np.asarray(rimm).astype(np.float32) / 255; oa = np.asarray(ol).astype(np.float32) / 255
    rgb = rimc * ra[..., None]
    rgb = rgb * (1 - oa[..., None]) + plum * oa[..., None]
    rgb = rgb * (1 - m[..., None]) + face * m[..., None]
    alpha = np.clip(ra, 0, 1)
    word = Image.fromarray(np.dstack([rgb, alpha * 255]).astype(np.uint8), 'RGBA')
    # violet glow + drop shadow behind
    g = Image.new('RGBA', word.size, (150, 80, 255, 0)); g.putalpha(rimm.filter(ImageFilter.GaussianBlur(40)).point(lambda v: int(v * .9)))
    sh = Image.new('RGBA', word.size, (10, 4, 30, 0)); sh.putalpha(rimm.filter(ImageFilter.GaussianBlur(14)).point(lambda v: int(v * .8)))
    canvas = Image.new('RGBA', word.size, (0, 0, 0, 0)); canvas.alpha_composite(g); canvas.alpha_composite(sh, (0, 14)); canvas.alpha_composite(word)
    # byline: small cream caps with gold rule either side
    d = ImageDraw.Draw(canvas); y3 = y2 + h2 + 70
    x3 = (Wc - w3) / 2
    d.text((x3 - b3[0], y3 - b3[1]), l3, font=f3, fill=(255, 236, 196, 255), stroke_width=6, stroke_fill=(30, 18, 50, 230))
    for sgn in (-1, 1):
        xa = Wc / 2 + sgn * (w3 / 2 + 40); xb = xa + sgn * 220
        d.line([xa, y3 + h3 / 2, xb, y3 + h3 / 2], fill=(240, 190, 90, 255), width=7)
    canvas = canvas.crop(canvas.getchannel('A').point(lambda a: 255 if a > 6 else 0).getbbox())
    return canvas.resize((width, int(canvas.height * width / canvas.width)), Image.LANCZOS)

# --- covers --------------------------------------------------------------------------------------------------------
TRIO = dict(left=('beast_trickster_teen_ember', True), right=('beast_trickster_teen_frost', False), mid=('wyrm_brute_teen_stone', False))
ROW = ['beast_trickster_teen_tide', 'avian_trickster_teen_ember', 'wyrm_brute_teen_stone', 'beast_trickster_teen_frost', 'beast_trickster_teen_grove']

def cover_a(W, H):
    img = twilight(W, H).convert('RGBA'); stars(img, int(W * H / 5000), seed=W + H)
    portrait = H > W * 1.1; square = not portrait and W < H * 1.5
    U = min(W, H)
    if portrait:   cx, cy, ch, sx, wm_w, wm_y = W / 2, H * .36, H * .34, W * .24, W * .92, H * .70
    elif square:   cx, cy, ch, sx, wm_w, wm_y = W / 2, H * .50, H * .36, W * .29, W * .80, H * .66
    else:          cx, cy, ch, sx, wm_w, wm_y = W / 2, H * .44, H * .44, W * .27, W * .56, H * .66
    # the fusion glow between them
    img = add_light(img, cx, cy - ch * .25, U * .55, (120, 50, 190), .9, 1.6)
    img = add_light(img, cx - sx * .5, cy - ch * .1, U * .30, (220, 90, 20), .7, 2)
    img = add_light(img, cx + sx * .5, cy - ch * .1, U * .30, (40, 150, 230), .7, 2)
    img = add_light(img, cx, cy - ch * .3, U * .22, (255, 225, 255), 1.0, 2.2)
    mid = creature(*TRIO['mid']); left = creature(*TRIO['left']); right = creature(*TRIO['right'])
    place(img, mid, cx, cy + ch * .25, ch * (1.15 if portrait else 1.05), rim=(200, 140, 255))
    sparks(img, cx, cy - ch * .2, U * .35, 90, [(255, 210, 140), (190, 235, 255), (235, 190, 255), (255, 255, 255)], seed=W)
    fk = .80 if portrait else .95
    place(img, left, cx - sx, cy + ch * (.80 if portrait else .62), ch * fk, rim=(255, 140, 60))
    place(img, right, cx + sx, cy + ch * (.80 if portrait else .62), ch * fk, rim=(120, 200, 255))
    # darken the band under the wordmark a little so it reads at thumbnail size
    wm = wordmark(int(wm_w))
    y = int(min(wm_y, H - wm.height - H * .05))
    if not portrait and not square: y = int(H - wm.height - H * .06)
    img = shade_band(img, y - wm.height * .2, y + wm.height * 1.2)
    img.alpha_composite(wm, (int((W - wm.width) / 2), y))
    return img.convert('RGB')

def shade_band(img, y0, y1, a=150):
    W, H = img.size; yy = np.arange(H)[:, None]
    mid = (y0 + y1) / 2; half = (y1 - y0) / 2 + 1
    t = np.clip(1 - np.abs(yy - mid) / half, 0, 1) ** .8 * a
    lay = np.zeros((H, W, 4), np.uint8); lay[..., 0] = 14; lay[..., 1] = 6; lay[..., 2] = 34; lay[..., 3] = (t * np.ones((1, W))).astype(np.uint8)
    img.alpha_composite(Image.fromarray(lay, 'RGBA')); return img

def cover_b(W, H):
    isl = Image.open(os.path.join(ROOT, 'assets/world/island-r1.webp')).convert('RGB')
    portrait = H > W * 1.1; square = not portrait and W < H * 1.5
    # cover-fit the island art; portrait and square crops keep the middle island
    s = max(W / isl.width, H * (.78 if portrait else 1.0) / isl.height)
    bg = isl.resize((int(isl.width * s), int(isl.height * s)), Image.LANCZOS)
    img = twilight(W, H).convert('RGBA'); stars(img, int(W * H / 6000), seed=W * 3)
    oy = 0 if not portrait else int(H * .08)
    img.paste(bg, (int((W - bg.width) / 2), oy))
    if portrait:  # fade the island art's lower edge into the dusk
        fade = np.clip((np.arange(H) - (oy + bg.height * .8)) / (bg.height * .2), 0, 1)[:, None] * np.ones((1, W))
        top = np.clip(1 - (np.arange(H) - oy) / (H * .05), 0, 1)[:, None] * np.ones((1, W)) * (np.arange(H)[:, None] >= 0)
        lay = twilight(W, H).convert('RGBA'); lay.putalpha(Image.fromarray((np.maximum(fade, top * (oy > 0)) * 255).astype(np.uint8)))
        img.alpha_composite(lay)
    # dusk grade: a touch darker and more violet so the creatures and the wordmark pop
    grade = Image.new('RGBA', (W, H), (40, 16, 90, 70)); img.alpha_composite(grade)
    U = min(W, H)
    names = ROW if not (square or portrait) else ROW[1:4] if square else ROW[:4]
    n = len(names)
    if portrait:  wm_w, wm_y, row_b, ch = W * .90, H * .05, H * .96, H * .31
    elif square:  wm_w, wm_y, row_b, ch = W * .80, H * .04, H * .97, H * .40
    else:         wm_w, wm_y, row_b, ch = W * .50, H * .04, H * .98, H * .40
    img = shade_band(img, row_b - ch * .7, H + ch * .4, 170)
    if portrait:
        names = [ROW[1], ROW[2], ROW[3]]; n = 3
    if False:
        # two rows: back pair and front pair
        xs = [W * .30, W * .70]; place(img, creature(names[0]), xs[0], row_b - ch * .55, ch * .85, rim=(120, 220, 255)); place(img, creature(names[2]), xs[1], row_b - ch * .55, ch * .85, rim=(200, 140, 255))
        place(img, creature(names[1], True), W * .25, row_b, ch, rim=(255, 150, 70)); place(img, creature(names[3]), W * .74, row_b, ch, rim=(140, 210, 255))
    else:
        rims = {'tide': (90, 220, 255), 'ember': (255, 150, 70), 'stone': (200, 140, 255), 'frost': (150, 210, 255), 'grove': (150, 240, 120)}
        for i, nm in enumerate(names):
            x = W * (.5 + (i - (n - 1) / 2) * (.84 / n) * (1.0 if n > 3 else 1.15))
            big = 1.0 if i == n // 2 else .88
            place(img, creature(nm, flip=(i < n // 2 and 'tide' not in nm)), x, row_b - (0 if i == n // 2 else ch * .02), ch * big, rim=rims[nm.rsplit('_', 1)[1]])
    wm = wordmark(int(wm_w))
    img = shade_band(img, wm_y - wm.height * .5, wm_y + wm.height * 1.35, 205)
    img.alpha_composite(wm, (int((W - wm.width) / 2), int(wm_y)))
    return img.convert('RGB')

SIZES = [('crazygames-1920x1080', 1920, 1080), ('crazygames-800x1200', 800, 1200), ('crazygames-800x800', 800, 800), ('itch-630x500', 630, 500)]
if __name__ == '__main__':
    import sys
    only = sys.argv[1] if len(sys.argv) > 1 else ''
    for name, W, H in SIZES:
        if only and only not in name: continue
        for v, fn in (('A', cover_a), ('B', cover_b)):
            im = fn(W, H)
            im.save(os.path.join(OUT, f'{name}-{v}.png'), optimize=True)
            im.save(os.path.join(OUT, f'{name}-{v}.jpg'), quality=92, subsampling=0)
            print('wrote', name, v)
