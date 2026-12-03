"""Brief 019: outline thin-bit trim check on approved art, and the wombat's code-drawn whiskers.

  <ComfyUI venv python> tools/art/brief_019.py trimdiff   re-outline every approved creature into
                                                          output/monster-fusion/brief019/retrim/ (approved art untouched)
  <ComfyUI venv python> tools/art/brief_019.py wombat     clean the wombat raw, outline, draw whiskers, sheet

OpenCV is not installed in ComfyUI's venv (and adding it is a new dependency), so the inpaint is a
numpy/scipy onion-peel fill followed by a diffusion smooth, which suits strokes a few px wide.
"""
import hashlib, json, math, os, shutil, sys

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import binary_dilation, convolve, median_filter

sys.path.insert(0, os.path.dirname(__file__))
from outline import add_outline, trim_thin, TRIM_PX, TRIM_KEEP_PX  # noqa: E402
from v2_contact_sheet import checker, PLUM  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
FINAL = os.path.join(ROOT, '_final_art', 'creatures')
PROV = os.path.join(ROOT, '_final_art', '_provisional')
SHEETS = os.path.join(PROV, '_REVIEW_SHEETS')
OUT = os.path.join(ROOT, 'output', 'monster-fusion', 'brief019')
CFG = json.load(open(os.path.join(ROOT, 'configs', 'mft_style_v2.json'), encoding='utf8'))['outline']
PX, COLOUR = CFG['px'], CFG['colour']
THRESHOLD = 0.002  # brief: report creatures where more than 0.2% of alpha pixels change

WOMBAT = 'beast_tender_stone_teen'
NOSE = (192, 526)            # centre of the nose pad in the 1024 image (measured on the raw)
CHEEK = (226, 474, 425, 540)  # x0, y0, x1, y1: the near-side whisker area right of the nose
NOSE_CLEAR = 44              # px around the nose centre left untouched by the stroke mask
WHISKERS = {'count_per_side': 3, 'width_px': 4, 'colour': COLOUR, 'root_dx': 44, 'root_dy': [-9, 0, 9],
            'lengths_px': [90, 110, 90], 'angles_deg': [15, 0, -15], 'tip_droop': 0.10,
            'mirror_axis_x': NOSE[0], 'supersample': 4,
            'note': 'drawn after the outline as an overlay; mirrored about a vertical axis through the nose pad; '
                    'angles from horizontal, fanning outward; quadratic curve with the tip drooping by '
                    'tip_droop x length'}


def sha256(p):
    return hashlib.sha256(open(p, 'rb').read()).hexdigest()


def rel(p):
    return os.path.relpath(p, ROOT).replace(os.sep, '/')


def fit(im, box):
    bb = im.getbbox()
    im = (im.crop(bb) if bb else im).copy()
    im.thumbnail((box, box))
    return im


def cell(sheet, im, x, y, size, box=None):
    bg = checker(size, size, 12 if size > 100 else 8)
    f = fit(im, size - 8) if box is None else im.resize((size, size), Image.LANCZOS)
    bg.paste(f, ((size - f.width) // 2, (size - f.height) // 2), f)
    sheet.paste(bg, (x, y))


# ---------- 1. trim diff ----------

def trimdiff():
    out_dir = os.path.join(OUT, 'retrim')
    rows, report = [], []
    for body in sorted(os.listdir(FINAL)):
        d = os.path.join(FINAL, body)
        if not os.path.isdir(d):
            continue
        for f in sorted(os.listdir(d)):
            if not f.endswith('_raw.png'):
                continue
            code = f[:-8]
            old = Image.open(os.path.join(d, code + '.png')).convert('RGBA')
            new = add_outline(Image.open(os.path.join(d, f)), PX, COLOUR, TRIM_PX)
            os.makedirs(os.path.join(out_dir, body), exist_ok=True)
            new.save(os.path.join(out_dir, body, code + '.png'))
            a0, a1 = np.asarray(old)[..., 3].astype(int), np.asarray(new)[..., 3].astype(int)
            changed = np.abs(a0 - a1) > 8
            frac = changed.sum() / max(1, (a0 > 0).sum())
            report.append({'code': code, 'body': body, 'changed_px': int(changed.sum()), 'fraction': round(float(frac), 5)})
            if frac > THRESHOLD:
                rows.append((code, old, new, changed))
    report.sort(key=lambda r: -r['fraction'])
    json.dump({'threshold': THRESHOLD, 'trim_px': TRIM_PX, 'trim_keep_px': TRIM_KEEP_PX, 'creatures': report},
              open(os.path.join(out_dir, 'report.json'), 'w', encoding='utf8'), indent=1)
    print(f'{len(report)} approved creatures re-outlined; {len(rows)} over {THRESHOLD:.1%}')
    for r in report[:12]:
        print(f"  {r['code']}: {r['fraction']:.3%} ({r['changed_px']} px)")
    diff_sheet(rows)


def diff_sheet(rows):
    C, H = 300, 26
    W = 8 + 3 * (C + 8)
    sheet = Image.new('RGB', (W, 34 + max(1, len(rows)) * (H + C + 10)), PLUM)
    d = ImageDraw.Draw(sheet)
    d.text((8, 10), f'Outline trim (brief 019): approved creatures with > {THRESHOLD:.1%} alpha change. '
                    'BEFORE | AFTER | changed pixels (red)', fill='white')
    if not rows:
        d.text((8, 40), 'none', fill='white')
    y = 34
    for code, old, new, changed in rows:
        frac = changed.sum() / max(1, (np.asarray(old)[..., 3] > 0).sum())
        d.text((8, y + 6), f'{code}   {frac:.2%} of alpha pixels changed', fill='white')
        bb = old.getbbox()
        ov = old.copy()
        red = np.zeros((*changed.shape, 4), np.uint8)
        red[changed] = (255, 40, 40, 255)
        ov.alpha_composite(Image.fromarray(red, 'RGBA'))
        for i, im in enumerate((old, new, ov)):
            cell(sheet, im.crop(bb), 8 + i * (C + 8), y + H, C)
        y += H + C + 10
    os.makedirs(SHEETS, exist_ok=True)
    sheet.save(os.path.join(SHEETS, 'outline_trim_diff.png'))
    print('sheet:', rel(os.path.join(SHEETS, 'outline_trim_diff.png')))


# ---------- 2. wombat ----------

def stroke_mask(arr):
    """Thin dark strokes in the cheek box: much darker than the local median, figure only."""
    rgb = arr[..., :3].astype(np.float32)
    lum = rgb @ np.array([0.299, 0.587, 0.114], np.float32)
    med = median_filter(lum, size=11)
    dark = (med - lum) > 22
    box = np.zeros(dark.shape, bool)
    x0, y0, x1, y1 = CHEEK
    box[y0:y1, x0:x1] = True
    yy, xx = np.mgrid[:dark.shape[0], :dark.shape[1]]
    box &= (xx - NOSE[0]) ** 2 + (yy - NOSE[1]) ** 2 > NOSE_CLEAR ** 2
    m = dark & box & (arr[..., 3] > 200)
    return binary_dilation(m, iterations=2) & box & (arr[..., 3] > 200)


def inpaint(arr, mask):
    """Onion-peel fill from the edge of the hole inward, then diffusion smoothing inside the hole."""
    rgb = arr[..., :3].astype(np.float32)
    known = ~mask
    k = np.ones((3, 3), np.float32)
    k[1, 1] = 0
    todo = mask.copy()
    while todo.any():
        w = convolve(known.astype(np.float32), k, mode='constant')
        s = np.stack([convolve(rgb[..., c] * known, k, mode='constant') for c in range(3)], -1)
        ring = todo & (w > 0)
        if not ring.any():
            break
        rgb[ring] = s[ring] / w[ring][:, None]
        known |= ring
        todo &= ~ring
    for _ in range(40):
        s = np.stack([convolve(rgb[..., c], k, mode='nearest') for c in range(3)], -1) / 8.0
        rgb[mask] = s[mask]
    out = arr.copy()
    out[..., :3] = np.clip(np.round(rgb), 0, 255).astype(np.uint8)
    return out


def bezier(p0, p1, p2, n=40):
    t = np.linspace(0, 1, n)[:, None]
    return (1 - t) ** 2 * np.array(p0) + 2 * (1 - t) * t * np.array(p1) + t ** 2 * np.array(p2)


def whisker_paths():
    w = WHISKERS
    paths = []
    for side in (-1, 1):  # -1 far side (left of the nose), +1 near side (across the cheek)
        for L, ang, dy in zip(w['lengths_px'], w['angles_deg'], w['root_dy']):
            root = (NOSE[0] + side * w['root_dx'], NOSE[1] + dy)
            a = math.radians(ang)
            tip = (root[0] + side * L * math.cos(a), root[1] - L * math.sin(a) + w['tip_droop'] * L)
            ctrl = (root[0] + side * 0.55 * L * math.cos(a), root[1] - 0.55 * L * math.sin(a))
            paths.append(bezier(root, ctrl, tip))
    return paths


def draw_whiskers(im):
    w, s = WHISKERS, WHISKERS['supersample']
    layer = Image.new('RGBA', (im.width * s, im.height * s), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    col = tuple(int(w['colour'].lstrip('#')[i:i + 2], 16) for i in (0, 2, 4)) + (255,)
    r = w['width_px'] * s / 2
    for p in whisker_paths():
        pts = [tuple(q * s) for q in p]
        d.line(pts, fill=col, width=int(w['width_px'] * s), joint='curve')
        for q in (pts[0], pts[-1]):
            d.ellipse([q[0] - r, q[1] - r, q[0] + r, q[1] + r], fill=col)
    out = im.copy()
    out.alpha_composite(layer.resize(im.size, Image.LANCZOS))
    return out


def wombat():
    import overnight_015 as ov
    dst_dir = os.path.join(PROV, 'creatures', 'beast')
    raw_p, png_p = os.path.join(dst_dir, WOMBAT + '_raw.png'), os.path.join(dst_dir, WOMBAT + '.png')
    run = os.path.join(OUT, 'wombat')
    os.makedirs(run, exist_ok=True)
    src_raw = os.path.join(run, 'source_style_raw.png')
    src_png = os.path.join(run, 'source_style_outlined.png')
    if not os.path.isfile(src_raw):  # first run: keep the brief 018 style result as the source
        shutil.copyfile(raw_p, src_raw)
        shutil.copyfile(png_p, src_png)
    trimmed, removed = trim_thin(Image.open(src_raw))
    arr = np.asarray(trimmed).copy()
    mask = stroke_mask(arr)
    clean = Image.fromarray(inpaint(arr, mask), 'RGBA')
    outlined = add_outline(clean, PX, COLOUR, TRIM_PX)
    final = draw_whiskers(outlined)
    Image.fromarray((mask * 255).astype(np.uint8)).save(os.path.join(run, 'inpaint_mask.png'))
    clean.save(os.path.join(run, 'clean_raw.png'))
    final.save(os.path.join(run, 'final.png'))
    if '--dry' in sys.argv:
        sheet(src_png, clean, mask, final)
        return
    clean.save(raw_p)
    final.save(png_p)
    manifest = {'brief': '019 wombat whiskers', 'code': WOMBAT, 'date': '2026-12-04',
                'source': {'raw': rel(src_raw), 'raw_sha256': sha256(src_raw),
                           'style_run': 'output/monster-fusion/brief015/runs/beast_tender_stone_teen_r02_style'},
                'steps': ['outline.trim_thin (far-side whiskers outside the silhouette)',
                          'inpaint near-side whisker strokes (numpy/scipy onion-peel + diffusion; OpenCV not installed)',
                          f'outline {PX}px {COLOUR}', 'code-drawn whiskers overlay'],
                'trim': {'trim_px': TRIM_PX, 'trim_keep_px': TRIM_KEEP_PX, 'removed_px': int(removed.sum())},
                'inpaint': {'cheek_box_xyxy': CHEEK, 'nose_centre': NOSE, 'nose_clear_px': NOSE_CLEAR,
                            'rule': 'luminance more than 22 below an 11px median, figure only, dilated 2px',
                            'mask_px': int(mask.sum()), 'mask_file': rel(os.path.join(run, 'inpaint_mask.png'))},
                'whiskers': WHISKERS,
                'outputs': {'raw': rel(raw_p), 'raw_sha256': sha256(raw_p), 'png': rel(png_p), 'png_sha256': sha256(png_p)}}
    json.dump(manifest, open(os.path.join(run, 'manifest.json'), 'w', encoding='utf8'), indent=1)
    st = ov.load_state()
    rec = st['creatures'][WOMBAT]
    if not any(h.get('brief') == '019' for h in rec.get('history', [])):
        rec.setdefault('history', []).append({'brief': '019', 'what': 'whiskers removed and redrawn in code',
                                              'manifest': rel(os.path.join(run, 'manifest.json'))})
        rec['flags'] = ['r02 style + code whiskers (brief 019): awaiting approval']
        ov.save_state(st)
        ov.write_index(st)
    sheet(src_png, clean, mask, final)


def sheet(old_png, clean, mask, final):
    BIG, MID, H = 460, 300, 26
    W = 8 + MID + 8 + MID + 8 + BIG + 8 + 64 + 8
    sh = Image.new('RGB', (W, 40 + H + BIG + 40), PLUM)
    d = ImageDraw.Draw(sh)
    d.text((8, 10), f'{WOMBAT} (wombat): brief 019 code-drawn whiskers (provisional, not approved)', fill='white')
    y = 40
    x = 8
    cell(sh, Image.open(old_png).convert('RGBA'), x, y + H, MID)
    d.text((x, y + 6), 'OLD (brief 018)', fill='white')
    x += MID + 8
    ov = clean.copy()
    red = np.zeros((*mask.shape, 4), np.uint8)
    red[mask] = (255, 40, 40, 200)
    ov.alpha_composite(Image.fromarray(red, 'RGBA'))
    head = (100, 400, 460, 640)  # zoom on the muzzle so the mask is visible
    cell(sh, ov.crop(head), x, y + H, MID)
    d.text((x, y + 6), 'cleaned raw + inpaint mask (red), muzzle zoom', fill='white')
    cell(sh, clean, x, y + H + MID + 4, 120)
    x += MID + 8
    cell(sh, final, x, y + H, BIG)
    d.text((x, y + 6), 'NEW: trimmed, inpainted, outlined, whiskers', fill='#FFD23F')
    x += BIG + 8
    cell(sh, final, x, y + H, 64)
    d.text((x, y + 6), '64px', fill='white')
    out = os.path.join(SHEETS, 'beast_wombat_whiskers.png')
    sh.save(out)
    print('sheet:', rel(out))


if __name__ == '__main__':
    {'trimdiff': trimdiff, 'wombat': wombat}[sys.argv[1]]()
