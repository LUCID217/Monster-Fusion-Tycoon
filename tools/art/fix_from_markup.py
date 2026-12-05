"""Brief 030: markup-to-fix. Eugene circles what's wrong in red; chat writes a fix file; ComfyUI repaints only that area.

  <ComfyUI venv python> tools/art/fix_from_markup.py _fixes/<code>_fNN.json            repaint, outputs + sheet
  <ComfyUI venv python> tools/art/fix_from_markup.py _fixes/<code>_fNN.json --dry-run  mask only, no ComfyUI
  <ComfyUI venv python> tools/art/fix_from_markup.py --apply <code> <fNN> <seed>        use an option

Fix file (`_fixes/<code>_fNN.json`, written by chat; code never edits it):
  code, fix ("fNN"), status ("ready", or "test" for a code self-test), markup_image (in _fixes/markup/),
  prompt, negative, denoise (0.75), grow_px (24), seeds ([2222, 3333, 4444, 8888]), notes
Mask: strong red strokes (pure red works best) -> each closed loop filled (an open stroke uses its convex hull)
-> lined up with the clean image (same picture scaled, or a crop found by template match; low confidence
stops with an error) -> grown by grow_px and feathered.
Repaint: workflows/mft_style_v2_inpaint_api.json = the v2 img2img style pass plus a latent noise mask (same
checkpoint, sampler, IP-Adapter refs and weights as the creature's prompt file; sha256 pinned below). The
source is the creature's current _raw.png. Every pixel outside the feathered mask is kept exactly, then the
usual 14px outline is drawn.
Outputs: _final_art/_provisional/fixes/<code>_<fNN>_<seed>.png (+ _raw.png, + <code>_<fNN>.json manifest),
sheet _final_art/_provisional/_REVIEW_SHEETS/fix_<code>_<fNN>.png.
--apply copies the option over the creature's final image (or its provisional one if it has no final), keeps
the old files as <code>_prev_<date>.png, redoes its colour swaps if it has any, and logs it in _fixes/LOG.md.
It never touches another creature. Afterwards rebuild the game art: tools/art/build_creature_art.py.
"""
import argparse, copy, datetime, hashlib, json, os, re, shutil, sys, time, urllib.parse, urllib.request

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage, signal

sys.path.insert(0, os.path.dirname(__file__))
import comfy_style_v2 as v2  # noqa: E402
from comfy_style_v1 import ROOT, sha256, upload_ref, queue_and_wait  # noqa: E402
from outline import add_outline  # noqa: E402

FINAL = os.environ.get('MFT_ART_ROOT') or os.path.join(ROOT, '_final_art')  # MFT_ART_ROOT: tests only
PROV = os.path.join(FINAL, '_provisional')
FIX_OUT = os.path.join(PROV, 'fixes')
SHEETS = os.path.join(PROV, '_REVIEW_SHEETS')
FIXES = os.path.join(ROOT, '_fixes')
LOG = os.path.join(os.environ['MFT_ART_ROOT'], 'LOG.md') if os.environ.get('MFT_ART_ROOT') else os.path.join(FIXES, 'LOG.md')
STATE = os.path.join(ROOT, 'output', 'monster-fusion', 'brief015', 'state.json')
WORKFLOW = 'workflows/mft_style_v2_inpaint_api.json'
WORKFLOW_SHA256 = '0a3a9e1050dab2ba84af0a29ef69d06e4dfe67afe1c1ea62e919e909b14c47b0'
DEFAULTS = {'denoise': 0.75, 'grow_px': 24, 'seeds': [2222, 3333, 4444, 8888], 'notes': ''}
SIZE = 1024
MIN_CONFIDENCE = 0.8  # normalised correlation with the clean image (right creature ~0.97-1.0, a different one ~0.5)
BODIES = ('avian', 'beast', 'pouncer', 'crawler', 'construct')
TODAY = datetime.date.today().isoformat()


def rel(p):
    return os.path.relpath(p, ROOT).replace(os.sep, '/')


def body_of(code):
    b = code.split('_')[0]
    if b == 'hybrid' or b in BODIES:
        return b
    sys.exit(f'{code}: not a creature code')


def creature_files(code):
    """(outlined png, raw png, 'final'|'provisional') of the creature's current image."""
    body = body_of(code)
    for where, base in (('final', FINAL), ('provisional', PROV)):
        d = os.path.join(base, 'creatures', body)
        png, raw = os.path.join(d, code + '.png'), os.path.join(d, code + '_raw.png')
        if os.path.isfile(png) and os.path.isfile(raw):
            return png, raw, where
    sys.exit(f'{code}: no image in _final_art/creatures/ or _final_art/_provisional/creatures/')


def load_fix(path):
    fx = json.load(open(path, encoding='utf8'))
    for k in ('code', 'fix', 'markup_image', 'prompt', 'negative'):
        if k not in fx:
            sys.exit(f'{path}: missing {k!r}')
    if fx.get('status') not in ('ready', 'test'):
        sys.exit(f'{path}: status is {fx.get("status")!r}, not "ready"')
    if not re.fullmatch(r'f\d\d', fx['fix']):
        sys.exit(f'{path}: fix must look like "f01"')
    for k, v in DEFAULTS.items():
        fx.setdefault(k, v)
    return fx


# --- mask --------------------------------------------------------------------------------------------------
def red_strokes(rgb):
    """Strong red pixels, tolerant of anti-aliasing and JPEG-ish edges."""
    r, g, b = (rgb[..., i].astype(np.int16) for i in range(3))
    core = (r > 180) & (g < 80) & (b < 80)
    soft = (r > 150) & (r - g > 90) & (r - b > 90)
    return core | (soft & ndimage.binary_dilation(core, iterations=2))


def on_white(path):
    im = Image.open(path).convert('RGBA')
    bg = Image.new('RGBA', im.size, (255, 255, 255, 255))
    bg.alpha_composite(im)
    return bg.convert('RGB')


def grey(im):
    return np.asarray(im.convert('L'), dtype=np.float32) / 255.0


def ncc(a, b, valid):
    a, b = a[valid], b[valid]
    a, b = a - a.mean(), b - b.mean()
    d = np.sqrt((a * a).sum() * (b * b).sum())
    return float((a * b).sum() / d) if d else 0.0


def align(markup_rgb, strokes, candidates):
    """Map markup pixels onto the 1024 source. Returns (scale, dx, dy, confidence, which source).
    markup coords * scale + (dx, dy) = source coords."""
    mh, mw = strokes.shape
    best = None
    for name, src in candidates:
        sw_, sh_ = src.size
        # 1) the whole picture, maybe resized
        if abs(mw / mh - sw_ / sh_) < 0.01:
            s = sw_ / mw
            small = (256, 256)
            mg = grey(Image.fromarray(markup_rgb).resize(small, Image.BILINEAR))
            sg = grey(src.resize(small, Image.BILINEAR))
            valid = ~ndimage.binary_dilation(np.asarray(Image.fromarray(strokes).resize(small)), iterations=2)
            c = ncc(mg, sg, valid)
            if best is None or c > best[3]:
                best = (s, 0.0, 0.0, c, name)
        # 2) a crop: multi-scale template match at working size
        W = 256
        k = W / sw_
        sg = grey(src.resize((W, W), Image.BILINEAR))
        for frac in np.linspace(0.2, 1.0, 17):  # markup width as a fraction of the source width
            tw = max(16, int(round(W * frac)))
            th = max(16, int(round(tw * mh / mw)))
            if tw > W or th > W:
                continue
            tm = grey(Image.fromarray(markup_rgb).resize((tw, th), Image.BILINEAR))
            tv = ~ndimage.binary_dilation(np.asarray(Image.fromarray(strokes).resize((tw, th))), iterations=1)
            tmz = np.where(tv, tm - tm[tv].mean(), 0.0)
            n = tv.sum()
            ones = tv.astype(np.float32)
            num = signal.fftconvolve(sg, tmz[::-1, ::-1], mode='valid')
            s1 = signal.fftconvolve(sg, ones[::-1, ::-1], mode='valid')
            s2 = signal.fftconvolve(sg * sg, ones[::-1, ::-1], mode='valid')
            var = s2 - s1 * s1 / n
            flat = var < n * 1e-3  # near-blank windows (white background): no reliable match there
            score = np.where(flat, -1.0, num / np.sqrt(np.maximum(var, 1e-9) * max((tmz * tmz).sum(), 1e-9)))
            y, x = np.unravel_index(np.argmax(score), score.shape)
            c = float(score[y, x])
            if best is None or c > best[3] + 1e-6:
                s = (tw / k) / mw
                best = (s, x / k, y / k, c, name + f' (crop at {frac:.2f} width)')
    return best


def fill_loops(strokes):
    """Fill each closed red loop; an open stroke becomes its convex hull."""
    closed = ndimage.binary_closing(strokes, structure=np.ones((5, 5)), iterations=2)
    lab, n = ndimage.label(closed)
    out = np.zeros_like(strokes)
    how = []
    for i in range(1, n + 1):
        comp = lab == i
        if comp.sum() < 30:
            continue
        filled = ndimage.binary_fill_holes(comp)
        if filled.sum() > comp.sum() * 1.3:
            out |= filled
            how.append('closed loop, filled')
        else:
            ys, xs = np.nonzero(comp)
            pts = np.stack([xs, ys], 1)
            from scipy.spatial import ConvexHull
            hull = pts[ConvexHull(pts).vertices] if len(pts) >= 3 else pts
            im = Image.new('L', (strokes.shape[1], strokes.shape[0]), 0)
            ImageDraw.Draw(im).polygon([tuple(map(int, p)) for p in hull], fill=255)
            out |= np.asarray(im) > 0
            how.append('open stroke, convex hull')
    return out, how


def make_mask(fx, raw_path, png_path):
    mpath = os.path.join(ROOT, fx['markup_image'])
    if not os.path.isfile(mpath):
        sys.exit(f'markup image not found: {fx["markup_image"]}')
    mk = Image.open(mpath).convert('RGB')
    rgb = np.asarray(mk)
    strokes = red_strokes(rgb)
    if strokes.sum() < 50:
        sys.exit('No red circle found in the markup (use pure red, #FF0000, a few pixels thick).')
    cands = {'outlined image': on_white(png_path), 'raw cut-out': on_white(raw_path)}
    s, dx, dy, conf, which = align(rgb, strokes, list(cands.items()))
    if conf < MIN_CONFIDENCE:
        sys.exit(f'Could not line the markup up with {fx["code"]} (confidence {conf:.2f} < {MIN_CONFIDENCE}). '
                 'Is it the right creature? Send the whole image, uncropped, if you can.')
    # A red pixel is a stroke only if the clean image isn't red there too (red-orange creatures).
    src = cands[which.split(' (')[0]]
    mh, mw = strokes.shape
    box = (dx, dy, dx + mw * s, dy + mh * s)
    src_here = np.asarray(src.crop(tuple(int(round(v)) for v in box)).resize((mw, mh), Image.BILINEAR), dtype=np.int16)
    drawn = np.abs(rgb.astype(np.int16) - src_here).sum(-1) > 90
    strokes = strokes & ndimage.binary_dilation(drawn, iterations=1)
    if strokes.sum() < 50:
        sys.exit('No red circle found that differs from the clean image (draw it in pure red, #FF0000).')
    region, how = fill_loops(strokes)
    # markup coords -> source coords
    reg = Image.fromarray((region * 255).astype(np.uint8)).resize((max(1, round(mw * s)), max(1, round(mh * s))), Image.NEAREST)
    canvas = Image.new('L', (SIZE, SIZE), 0)
    canvas.paste(reg, (int(round(dx)), int(round(dy))))
    hard = np.asarray(canvas) > 127
    if not hard.any():
        sys.exit('The circled area falls outside the image after alignment.')
    grown = ndimage.binary_dilation(hard, structure=disc(int(fx['grow_px'])))
    feather = np.asarray(Image.fromarray((grown * 255).astype(np.uint8)).filter(
        ImageFilter.GaussianBlur(max(1, int(fx['grow_px']) / 2))), dtype=np.float32) / 255.0
    feather = np.maximum(feather, hard.astype(np.float32))
    info = {'markup': rel(mpath), 'markup_sha256': sha256(mpath), 'aligned_to': which, 'confidence': round(conf, 3),
            'scale': round(s, 4), 'offset': [round(dx, 1), round(dy, 1)], 'regions': how,
            'circled_px': int(hard.sum()), 'mask_px': int((feather > 0).sum()), 'grow_px': int(fx['grow_px'])}
    return hard, feather, info


def disc(r):
    y, x = np.ogrid[-r:r + 1, -r:r + 1]
    return x * x + y * y <= r * r


def overlay(png_path, feather):
    base = on_white(png_path).convert('RGBA')
    red = Image.new('RGBA', base.size, (255, 0, 0, 0))
    red.putalpha(Image.fromarray((feather * 150).astype(np.uint8)))
    base.alpha_composite(red)
    return base


# --- prompt-file settings (refs) ---------------------------------------------------------------------------
def creature_prompt_file(code):
    st = json.load(open(STATE, encoding='utf8')) if os.path.isfile(STATE) else {'creatures': {}}
    pf = st['creatures'].get(code, {}).get('prompt_file')
    if not pf:
        index = open(os.path.join(ROOT, '_final_art', 'creatures', 'INDEX.md'), encoding='utf8').read()
        row = re.search(r'^\| `%s` \|.*$' % re.escape(code), index, re.M)
        m = row and re.search(r'`(_prompts/[^`]+\.json)`', row.group(0))
        pf = m and m.group(1)
    if not pf or not os.path.isfile(os.path.join(ROOT, pf)):
        sys.exit(f'{code}: cannot find its prompt file (run state or _final_art/creatures/INDEX.md)')
    return pf


def refs_for(cfg, code):
    import overnight_015 as ov
    pfp = creature_prompt_file(code)
    pf = json.load(open(os.path.join(ROOT, pfp), encoding='utf8'))
    refs, ip_inputs = ov.resolve_refs(cfg, pf, [])
    return pfp, refs, ip_inputs, pf.get('outline') or {}


# --- run -----------------------------------------------------------------------------------------------------
def load_workflow():
    p = os.path.join(ROOT, WORKFLOW)
    if sha256(p) != WORKFLOW_SHA256:
        sys.exit(f'{WORKFLOW} changed (sha256). It is pinned in tools/art/fix_from_markup.py.')
    return json.load(open(p, encoding='utf8'))


def composite(orig_raw, gen_raw, feather):
    """Inside the feathered mask the repaint, outside the original, pixel for pixel."""
    o = np.asarray(orig_raw.convert('RGBA').resize((SIZE, SIZE), Image.LANCZOS), dtype=np.float32)
    g = np.asarray(gen_raw.convert('RGBA').resize((SIZE, SIZE), Image.LANCZOS), dtype=np.float32)
    m = feather[..., None]
    out = o * (1 - m) + g * m
    out[feather <= 0] = o[feather <= 0]
    return Image.fromarray(np.clip(out + 0.5, 0, 255).astype(np.uint8), 'RGBA')


def run(fx, fix_path, dry):
    code = fx['code']
    png, raw, where = creature_files(code)
    hard, feather, info = make_mask(fx, raw, png)
    os.makedirs(FIX_OUT, exist_ok=True)
    stem = f'{code}_{fx["fix"]}'
    mask_png = os.path.join(FIX_OUT, stem + '_mask.png')
    overlay(png, feather).convert('RGB').save(mask_png)
    print(json.dumps(info, indent=1))
    print(f'mask preview: {rel(mask_png)}')
    if dry:
        print('dry run: nothing generated')
        return
    cfg, _ = v2.load()
    outline_cfg = v2.load_outline(cfg)
    wf0 = load_workflow()
    pfp, refs, ip_inputs, outline_override = refs_for(cfg, code)
    api = v2.comfy_url()
    for ref in refs:
        src = os.path.join(ROOT, ref['repo_path'])
        if ref.get('greyscale'):
            name = os.path.splitext(ref['file'])[0] + '_grey.png'
            prepared = os.path.join(FIX_OUT, name)
            v2.greyscale_on_white(src, prepared)
            ref['file'], src = name, prepared
        upload_ref(api, src, ref['file'])
    init_name, mask_name = f'{stem}_init.png', f'{stem}_latentmask.png'
    init_path, lmask_path = os.path.join(FIX_OUT, init_name), os.path.join(FIX_OUT, mask_name)
    v2.prepare_init(raw, init_path)
    Image.fromarray(((feather > 0) * 255).astype(np.uint8)).convert('RGB').save(lmask_path)  # same edge as the blend
    upload_ref(api, init_path, init_name)
    upload_ref(api, lmask_path, mask_name)
    trim = int(outline_override.get('trim_px', outline_cfg.get('trim_px', 0)))
    manifest = {'tool': 'tools/art/fix_from_markup.py (brief 030)', 'code': code, 'fix': fx['fix'],
                'fix_file': rel(fix_path), 'fix_file_sha256': sha256(fix_path), 'fix_file_contents': fx,
                'source': rel(raw), 'source_sha256': sha256(raw), 'source_was': where,
                'workflow': WORKFLOW, 'workflow_sha256': WORKFLOW_SHA256, 'config_sha256': sha256(v2.CONFIG),
                'style_settings_from': pfp, 'ipadapter_refs': [r['repo_path'] for r in refs],
                'ipadapter_overrides': ip_inputs, 'mask': info, 'denoise': fx['denoise'],
                'outline': {'px': outline_cfg['px'], 'colour': outline_cfg['colour'], 'trim_px': trim},
                'started': time.strftime('%Y-%m-%dT%H:%M:%S'), 'images': []}
    orig = Image.open(raw)
    for seed in fx['seeds']:
        wf = copy.deepcopy(wf0)
        wf['100']['inputs']['image'] = init_name
        wf['102']['inputs']['image'] = mask_name
        wf['3']['inputs']['denoise'] = float(fx['denoise'])
        wf['3']['inputs']['seed'] = int(seed)
        wf['6']['inputs']['text'], wf['7']['inputs']['text'] = fx['prompt'], fx['negative']
        if ip_inputs:
            wf['27']['inputs'].update(ip_inputs)
        v2.set_refs(wf, cfg, refs)
        wf['9']['inputs']['filename_prefix'] = f'monster-fusion/fix/{stem}_{seed}'
        t = time.time()
        img = queue_and_wait(api, wf)
        q = urllib.parse.urlencode({'filename': img['filename'], 'subfolder': img['subfolder'], 'type': img['type']})
        gen_path = os.path.join(FIX_OUT, f'{stem}_{seed}_gen.png')
        with open(gen_path, 'wb') as f:
            f.write(urllib.request.urlopen(f'{api}/view?{q}', timeout=120).read())
        out_raw = composite(orig, Image.open(gen_path), feather)
        raw_out = os.path.join(FIX_OUT, f'{stem}_{seed}_raw.png')
        png_out = os.path.join(FIX_OUT, f'{stem}_{seed}.png')
        out_raw.save(raw_out)
        add_outline(out_raw, outline_cfg['px'], outline_cfg['colour'], trim, outline_cfg.get('trim_keep_px', 2)).save(png_out)
        manifest['images'].append({'seed': seed, 'file': rel(png_out), 'raw_file': rel(raw_out), 'sha256': sha256(png_out),
                                   'generated_full_frame': rel(gen_path), 'seconds': round(time.time() - t)})
        print(f'{stem} seed {seed}: {time.time() - t:.0f}s')
    manifest['finished'] = time.strftime('%Y-%m-%dT%H:%M:%S')
    json.dump(manifest, open(os.path.join(FIX_OUT, stem + '.json'), 'w', encoding='utf8'), indent=1, ensure_ascii=False)
    sheet(code, fx, png, os.path.join(ROOT, fx['markup_image']), mask_png,
          [(m['seed'], os.path.join(ROOT, m['file'])) for m in manifest['images']])


def sheet(code, fx, png, markup, mask_png, options):
    from v2_contact_sheet import checker, PLUM
    big, small, pad = 300, 64, 10
    W = pad + 4 * (big + pad)
    H = 30 + (big + 30) * 2 + small + 40
    s = Image.new('RGB', (W, H), PLUM)
    d = ImageDraw.Draw(s)
    d.text((pad, 8), f'Fix {code} {fx["fix"]}: repaint inside the red circle only. Provisional; pick a seed, then --apply.', fill='white')

    def cell(im, x, y, size, label=None):
        im = im.convert('RGBA')
        bb = im.getbbox()
        im = im.crop(bb) if bb else im
        im.thumbnail((size - 8, size - 8), Image.LANCZOS)
        bg = checker(size, size, 12 if size > 100 else 8)
        bg.paste(im, ((size - im.width) // 2, (size - im.height) // 2), im)
        s.paste(bg, (x, y))
        if label:
            d.text((x + 2, y + size + 4), label, fill='white')

    y = 30
    for i, (im, lab) in enumerate([(Image.open(png), 'original'), (Image.open(markup), 'markup'), (Image.open(mask_png), 'mask (grown + feathered)')]):
        cell(im, pad + i * (big + pad), y, big, lab)
    y += big + 30
    for i, (seed, p) in enumerate(options[:4]):
        cell(Image.open(p), pad + i * (big + pad), y, big, f'seed {seed}')
    y += big + 30
    for i, (seed, p) in enumerate(options[:4]):
        cell(Image.open(p), pad + i * (big + pad) + (big - small) // 2, y, small)
    os.makedirs(SHEETS, exist_ok=True)
    out = os.path.join(SHEETS, f'fix_{code}_{fx["fix"]}.png')
    s.save(out)
    print(f'sheet: {rel(out)}')


# --- apply ---------------------------------------------------------------------------------------------------
def backup(path):
    """<name>.png -> <name>_prev_<date>.png (and _2, _3 ... if today's backup exists)."""
    stem, ext = os.path.splitext(path)
    raw = stem.endswith('_raw')
    base = stem[:-4] if raw else stem
    n, dst = 1, None
    while True:
        tag = f'_prev_{TODAY}' + ('' if n == 1 else f'_{n}')
        dst = base + tag + ('_raw' if raw else '') + ext
        if not os.path.exists(dst):
            break
        n += 1
    shutil.copyfile(path, dst)
    return dst


def swap_names(code):
    import colour_swap
    pattern = code.replace('_ember_teen', '_{element}_teen') if code.endswith('_ember_teen') else code + '_{element}'
    return pattern, [pattern.format(element=e) for e in colour_swap.OTHERS]


def apply(code, fix, seed):
    import colour_swap
    stem = f'{code}_{fix}'
    src_png, src_raw = os.path.join(FIX_OUT, f'{stem}_{seed}.png'), os.path.join(FIX_OUT, f'{stem}_{seed}_raw.png')
    if not (os.path.isfile(src_png) and os.path.isfile(src_raw)):
        sys.exit(f'No option {stem} seed {seed} in {rel(FIX_OUT)}')
    png, raw, where = creature_files(code)
    for p, want in ((png, code + '.png'), (raw, code + '_raw.png')):  # safety: only this creature's files
        if os.path.basename(p) != want:
            sys.exit(f'refusing to touch {p}')
    backups = [rel(backup(png)), rel(backup(raw))]
    shutil.copyfile(src_png, png)
    shutil.copyfile(src_raw, raw)
    swaps_done = []
    body = body_of(code)
    pattern, names = swap_names(code)
    for base in (FINAL, PROV):
        d = os.path.join(base, 'swaps', body)
        have = [n for n in names if os.path.isfile(os.path.join(d, n + '.png'))]
        if not have:
            continue
        for n in have:
            for suf in ('.png', '_raw.png'):
                f = os.path.join(d, n + suf)
                if os.path.isfile(f):
                    backups.append(rel(backup(f)))
        colour_swap.swap_file(raw, d, pattern)
        swaps_done.append(f'{rel(d)}: {len(have)}')
    os.makedirs(FIXES, exist_ok=True)
    new = not os.path.isfile(LOG)
    with open(LOG, 'a', encoding='utf8', newline='\n') as f:
        if new:
            f.write('# Fix log\n\nEvery fix applied with `tools/art/fix_from_markup.py --apply` (brief 030), newest last.\n\n'
                    '| date | creature | fix | seed | replaced | swaps redone | backups |\n|---|---|---|---|---|---|---|\n')
        f.write(f'| {TODAY} | `{code}` | {fix} | {seed} | {where}: `{rel(png)}` | {"; ".join(swaps_done) or "none"} | '
                f'{", ".join(f"`{b}`" for b in backups)} |\n')
    print(f'applied {stem} seed {seed} to {rel(png)} ({where}); swaps: {swaps_done or "none"}; logged in {rel(LOG)}')
    print('Next: rebuild the game art (tools/art/build_creature_art.py), then tools/check.sh.')


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('fix_file', nargs='?')
    ap.add_argument('--dry-run', action='store_true', help='make and show the mask only')
    ap.add_argument('--apply', nargs=3, metavar=('CODE', 'FIX', 'SEED'))
    a = ap.parse_args()
    if a.apply:
        return apply(a.apply[0], a.apply[1], int(a.apply[2]))
    if not a.fix_file:
        ap.error('give a fix file, or --apply CODE FIX SEED')
    path = os.path.join(ROOT, a.fix_file) if not os.path.isabs(a.fix_file) else a.fix_file
    run(load_fix(path), path, a.dry_run)


if __name__ == '__main__':
    main()
