"""Brief 017: Beast review fixes. Approve 32, two re-picks (+ the 4 Trickster hybrids that use one
as a parent ref), the wombat r02 design pass, and the review sheets.

  <ComfyUI venv python> tools/art/brief_017.py approve     step 1 (CPU only)
  <ComfyUI venv python> tools/art/brief_017.py gpu         steps 2-3 (needs ComfyUI), then sheets
  <ComfyUI venv python> tools/art/brief_017.py sheets      step 4 only

Set COMFY_API if ComfyUI is not on http://127.0.0.1:8189. Prompt files are never edited.
"""
import json, os, re, shutil, subprocess, sys, time

sys.path.insert(0, os.path.dirname(__file__))
import overnight_015 as ov  # noqa: E402
import comfy_style_v2 as v2  # noqa: E402
from comfy_style_v1 import ROOT, sha256  # noqa: E402

ov.API = os.environ.get('COMFY_API', 'http://127.0.0.1:8189')
TODAY = '2026-12-04'
SHEETS = os.path.join(ROOT, '_final_art', '_provisional', '_REVIEW_SHEETS')
PROV_BEAST = os.path.join(ov.PROV, 'creatures', 'beast')
FINAL_BEAST = os.path.join(ROOT, '_final_art', 'creatures', 'beast')
BRIEF009 = os.path.join(ROOT, '_briefs', '009-creature-redesign.md')
FINAL_INDEX = os.path.join(ROOT, '_final_art', 'creatures', 'INDEX.md')

NOT_APPROVED = {'beast_brute_grove_teen', 'beast_tender_stone_teen', 'beast_trickster_ember_teen'}
REPICKS = {'beast_trickster_ember_teen': 3333, 'beast_brute_grove_teen': 4444}
HYBRIDS = ['hybrid_avian_beast_trickster', 'hybrid_wyrm_beast_trickster',
           'hybrid_beast_construct_trickster', 'hybrid_beast_crawler_trickster']
WOMBAT = 'beast_tender_stone_teen'


def rel(p):
    return os.path.relpath(p, ROOT).replace(os.sep, '/')


def r01(code):
    return os.path.join(ov.PROMPTS, 'beast', code, f'{code}_r01.json')


# ---------- step 1: approve ----------

def approve():
    st = ov.load_state()
    lines = open(BRIEF009, encoding='utf8').read().split('\n')
    rows, ticked = [], 0
    os.makedirs(FINAL_BEAST, exist_ok=True)
    for code in ov.body_codes('beast'):
        if code in NOT_APPROVED:
            continue
        for suffix in ('.png', '_raw.png'):
            shutil.copyfile(os.path.join(PROV_BEAST, code + suffix), os.path.join(FINAL_BEAST, code + suffix))
        rec = st['creatures'][code]
        pf = json.load(open(r01(code), encoding='utf8'))
        sp = pf['style_pass']
        seed, d = rec['pick'], float(sp['denoise'])
        i = next(n for n, l in enumerate(lines) if f'`{code}`**' in l)
        m = re.match(r'- \[( |x)\] \*\*(\d+)\. `[a-z_]+`\*\* (.*)$', lines[i])
        title = m.group(3)
        if m.group(1) == ' ':
            lines[i] = lines[i].replace('- [ ]', '- [x]', 1)
            lines.insert(i + 1, f'    - Approved: {TODAY} · design r01 seed {seed} · style r01 seed {sp["seed"]} '
                                f'denoise {d:.2f} · _final_art/creatures/beast/{code}.png')
            ticked += 1
        rows.append(f'| `{code}` | {title} | {TODAY} | `{rel(r01(code))}` (design and style r01) | {seed} (r01) | '
                    f'{sp["seed"]}, {d:.2f} (r01 style) | `_final_art/creatures/beast/{code}.png` |')
    open(BRIEF009, 'w', encoding='utf8', newline='\n').write('\n'.join(lines))
    idx = open(FINAL_INDEX, encoding='utf8').read().rstrip('\n').split('\n')
    have = {re.match(r'\| `([a-z_]+)`', l).group(1) for l in idx if re.match(r'\| `[a-z_]+`', l)}
    idx += [r for r in rows if re.match(r'\| `([a-z_]+)`', r).group(1) not in have]
    open(FINAL_INDEX, 'w', encoding='utf8', newline='\n').write('\n'.join(idx) + '\n')
    subprocess.run([sys.executable, os.path.join(ROOT, 'tools', 'art', 'build_final_gallery.py')], check=True)
    total = sum(1 for l in lines if l.startswith('- [x] **'))
    print(f'approved {len(rows)} beast creatures; ticked {ticked} now; brief 009 ticks in total: {total}')


# ---------- steps 2-3: GPU ----------

def repick(code, seed, cfg, st):
    path = r01(code)
    raw = open(path, 'rb').read()
    pf = json.loads(raw.decode('utf8'))
    refs, ip_inputs = ov.resolve_refs(cfg, pf, [])
    run = os.path.join(ov.RUNS, f'{code}_r01')
    rec = {'seed': seed, 'run': run, 'raw': os.path.join(run, f'{code}_r01_s{seed}_raw.png')}
    out = os.path.join(ov.RUNS, f'{code}_r01_style_s{seed}')
    ov.log(f'{code}: re-pick seed {seed} (brief 017)')
    png, png_raw = ov.style(cfg, path, raw, pf, refs, ip_inputs, rec, out)
    mpath = os.path.join(out, 'manifest.json')
    m = json.load(open(mpath, encoding='utf8'))
    old = st['creatures'][code]
    m['brief'] = '017 Beast review re-pick'
    m['style_pass']['picked_by'] = f"Eugene (brief 017 re-pick; replaces autopick seed {old['pick']})"
    json.dump(m, open(mpath, 'w', encoding='utf8'), indent=1, ensure_ascii=False)
    old_png = os.path.join(ov.ROOT, old['style_run'], json.load(
        open(os.path.join(ROOT, old['style_run'], 'manifest.json'), encoding='utf8'))['images'][0]['file'])
    shutil.copyfile(png_raw, os.path.join(PROV_BEAST, code + '_raw.png'))
    shutil.copyfile(png, os.path.join(PROV_BEAST, code + '.png'))
    old.setdefault('history', []).append({'brief': '017', 'replaced_pick': old['pick'], 'replaced_style_run': old['style_run'],
                                          'replaced_png': rel(old_png), 'date': TODAY})
    old.update(pick=seed, pick_reason='Eugene re-pick (brief 017)', style_run=rel(out))
    ov.save_state(st)


def rerun_hybrid(code, cfg, wf, st):
    old = st['creatures'].get(code, {})
    for d in (f'{code}_r01', f'{code}_r01_style'):
        src = os.path.join(ov.RUNS, d)
        if os.path.isdir(src):
            dst = src + '_pre017'
            if os.path.isdir(dst):
                shutil.rmtree(src)  # a resumed run: the pre-017 copy is already kept
            else:
                os.rename(src, dst)
    for suffix in ('.png', '_raw.png'):
        p = os.path.join(ov.PROV, 'creatures', 'hybrid', code + suffix)
        if os.path.isfile(p):
            os.remove(p)
    ov.creature(code, cfg, wf, st)
    rec = st['creatures'][code]
    hist = old.get('history', [])
    if old.get('pick') is not None and not any(h.get('brief') == '017' for h in hist):
        hist = hist + [{'brief': '017', 'why': 'parent beast_trickster_ember_teen re-picked',
                        'replaced_pick': old['pick'], 'replaced_score': old.get('score'),
                        'replaced_runs': [r + '_pre017' for r in old.get('design_runs', [])], 'date': TODAY}]
    rec['history'] = hist
    ov.save_state(st)


def wombat(cfg, wf):
    path = os.path.join(ov.PROMPTS, 'beast', WOMBAT, f'{WOMBAT}_r02.json')
    raw = open(path, 'rb').read()
    pf = json.loads(raw.decode('utf8'))
    assert pf['status'] == 'ready', 'r02 is not ready'
    refs, ip_inputs = ov.resolve_refs(cfg, pf, [])
    ov.log(f'{WOMBAT} r02: design pass only (brief 017)')
    out = ov.design(cfg, wf, path, raw, pf, refs, ip_inputs, [int(s) for s in pf['seeds']],
                    os.path.join(ov.RUNS, f'{WOMBAT}_r02'), 'design')
    mpath = os.path.join(out, 'manifest.json')
    m = json.load(open(mpath, encoding='utf8'))
    m['brief'] = '017 Beast review (design pass only; chat picks the seed)'
    json.dump(m, open(mpath, 'w', encoding='utf8'), indent=1, ensure_ascii=False)


def gpu():
    ov.wait_for_comfy(max_min=2)
    st = ov.load_state()
    cfg, wf = v2.load()
    v2.load_outline(cfg)
    ov.log('=== brief 017 (Beast review fixes) ===')
    for code, seed in REPICKS.items():
        if st['creatures'][code]['pick'] != seed:
            repick(code, seed, cfg, st)
    for code in HYBRIDS:
        if not any(h.get('brief') == '017' for h in st['creatures'].get(code, {}).get('history', [])) \
                or not os.path.isfile(os.path.join(ov.PROV, 'creatures', 'hybrid', code + '.png')):
            rerun_hybrid(code, cfg, wf, st)
    wombat(cfg, wf)
    ov.write_index(st)
    sheets()
    ov.log('=== brief 017 GPU steps done ===')


# ---------- step 4: sheets ----------

def fixes_sheet(st):
    from PIL import Image, ImageDraw
    from v2_contact_sheet import PLUM
    BIG, SM, H = 320, 180, 26
    W = 8 + 2 * (BIG + 12) + 4 * (SM + 6) + 8
    rows_h = 40 + 2 * (H + BIG + 30) + H + (SM + 60) + 30
    sheet = Image.new('RGB', (W, rows_h), PLUM)
    d = ImageDraw.Draw(sheet)
    d.text((8, 10), 'Brief 017 Beast fixes: re-picks (NEW left, OLD right) and wombat r02 design seeds (chat picks)',
           fill='white')
    y = 40
    for code, seed in REPICKS.items():
        h = st['creatures'][code]['history'][-1]
        d.text((8, y + 6), f"{code}   NEW seed {seed} (Eugene)   |   OLD auto seed {h['replaced_pick']}", fill='white')
        new = Image.open(os.path.join(PROV_BEAST, code + '.png')).convert('RGBA')
        old = Image.open(os.path.join(ROOT, h['replaced_png'])).convert('RGBA')
        ov._cell(sheet, new, 8, y + H, BIG)
        d.text((8, y + H + BIG + 6), 'NEW', fill='#FFD23F')
        ov._cell(sheet, old, 8 + BIG + 12, y + H, BIG)
        d.text((8 + BIG + 12, y + H + BIG + 6), 'OLD (rejected)', fill='white')
        x = 8 + 2 * (BIG + 12)
        for s in (seed, h['replaced_pick']):
            ds = Image.open(os.path.join(ov.RUNS, f'{code}_r01', f'{code}_r01_s{s}.png')).convert('RGBA')
            ov._cell(sheet, ds, x, y + H, SM)
            d.text((x, y + H + SM + 6), f'design {s}', fill='white')
            x += SM + 6
        y += H + BIG + 30
    run = os.path.join(ov.RUNS, f'{WOMBAT}_r02')
    d.text((8, y + 6), f'{WOMBAT} r02 (wombat): design pass, 4 seeds, not styled', fill='white')
    m = json.load(open(os.path.join(run, 'manifest.json'), encoding='utf8'))
    x = 8
    for img in m['images']:
        im = Image.open(os.path.join(run, img['file'])).convert('RGBA')
        ov._cell(sheet, im, x, y + H, SM + 60)
        d.text((x, y + H + SM + 66), f"seed {img['seed']}", fill='white')
        x += SM + 66
    out = os.path.join(SHEETS, 'beast_fixes.png')
    sheet.save(out)
    return out


def sheets():
    st = ov.load_state()
    made = [fixes_sheet(st)]
    for pair in ('avian_beast', 'wyrm_beast', 'beast_construct', 'beast_crawler'):
        codes = [c for c in ov.hybrid_codes() if c.startswith(f'hybrid_{pair}_')]
        out = os.path.join(SHEETS, f'hybrid_{pair}.png')
        ov.review_sheet(codes, st, f'hybrid {pair} (Trickster rerun in brief 017)', out)
        made.append(out)
    ov.overview_sheet('beast', ov.body_codes('beast'), os.path.join(SHEETS, '00_beast_overview.png'))
    ov.overview_sheet('hybrid', ov.hybrid_codes(), os.path.join(SHEETS, '00_hybrid_overview.png'))
    made += [os.path.join(SHEETS, '00_beast_overview.png'), os.path.join(SHEETS, '00_hybrid_overview.png')]
    for p in made:
        print('sheet:', rel(p))


if __name__ == '__main__':
    {'approve': approve, 'gpu': gpu, 'sheets': sheets}[sys.argv[1]]()
