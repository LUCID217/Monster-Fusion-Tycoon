"""Brief 018: finish Beast. Approve the 2 re-picks, style the wombat r02 on seed 3333 (provisional),
sheet it, rebuild INDEX/gallery.

  <ComfyUI venv python> tools/art/brief_018.py

ComfyUI address: COMFY_URL env, else configs/mft_style_v2.json comfy_url. Prompt files are never edited.
"""
import json, os, shutil, sys

sys.path.insert(0, os.path.dirname(__file__))
import brief_017 as b17  # noqa: E402
import overnight_015 as ov  # noqa: E402
import comfy_style_v2 as v2  # noqa: E402

WOMBAT, SEED = 'beast_tender_stone_teen', 3333


def wombat_style():
    st = ov.load_state()
    cfg, _ = v2.load()
    v2.load_outline(cfg)
    ov.wait_for_comfy(max_min=2)
    path = os.path.join(ov.PROMPTS, 'beast', WOMBAT, f'{WOMBAT}_r02.json')
    raw = open(path, 'rb').read()
    pf = json.loads(raw.decode('utf8'))
    refs, ip_inputs = ov.resolve_refs(cfg, pf, [])
    run = os.path.join(ov.RUNS, f'{WOMBAT}_r02')
    rec = {'seed': SEED, 'run': run, 'raw': os.path.join(run, f'{WOMBAT}_r02_s{SEED}_raw.png')}
    out = os.path.join(ov.RUNS, f'{WOMBAT}_r02_style')
    ov.log(f'{WOMBAT} r02: style pass on seed {SEED} (brief 018)')
    png, png_raw = ov.style(cfg, path, raw, pf, refs, ip_inputs, rec, out)
    mpath = os.path.join(out, 'manifest.json')
    m = json.load(open(mpath, encoding='utf8'))
    m['brief'] = '018 Beast finish'
    m['style_pass']['picked_by'] = 'Eugene + chat (r02 review, brief 018)'
    json.dump(m, open(mpath, 'w', encoding='utf8'), indent=1, ensure_ascii=False)
    old = st['creatures'][WOMBAT]
    old.setdefault('history', []).append({'brief': '018', 'replaced_prompt_file': old['prompt_file'],
                                          'replaced_pick': old['pick'], 'replaced_score': old.get('score'),
                                          'replaced_style_run': old['style_run'], 'date': b17.TODAY})
    old.update(prompt_file=b17.rel(path), pick=SEED, pick_reason='Eugene + chat pick (r02, brief 018)',
               style_run=b17.rel(out), design_runs=[b17.rel(run)], denoise=pf['style_pass']['denoise'],
               score=0.0, clip=0.0, flags=['r02 style, chat pick (brief 018): awaiting approval'],
               seeds=[{'seed': i['seed'], 'eligible': True, 'clip': 0.0, 'orange': 0.0, 'score': 0.0, 'checks': {},
                       'file': b17.rel(os.path.join(run, i['file']))} for i in json.load(
                           open(os.path.join(run, 'manifest.json'), encoding='utf8'))['images']])
    shutil.copyfile(png_raw, os.path.join(b17.PROV_BEAST, WOMBAT + '_raw.png'))
    shutil.copyfile(png, os.path.join(b17.PROV_BEAST, WOMBAT + '.png'))
    ov.save_state(st)
    ov.write_index(st)


def sheet():
    from PIL import Image, ImageDraw
    from v2_contact_sheet import PLUM
    BIG, SM, S64, H = 420, 260, 64, 26
    W = 8 + BIG + 12 + SM + 12 + S64 + 8
    sh = Image.new('RGB', (W, 40 + H + BIG + 30), PLUM)
    d = ImageDraw.Draw(sh)
    d.text((8, 10), f'{WOMBAT} (wombat) r02: style pass on design seed {SEED}, denoise 0.70 (provisional, not approved)',
           fill='white')
    y = 40
    final = Image.open(os.path.join(b17.PROV_BEAST, WOMBAT + '.png')).convert('RGBA')
    design = Image.open(os.path.join(ov.RUNS, f'{WOMBAT}_r02', f'{WOMBAT}_r02_s{SEED}.png')).convert('RGBA')
    ov._cell(sh, final, 8, y + H, BIG)
    d.text((8, y + 6), 'STYLED + outline', fill='#FFD23F')
    x = 8 + BIG + 12
    ov._cell(sh, design, x, y + H, SM)
    d.text((x, y + 6), f'design seed {SEED}', fill='white')
    x += SM + 12
    ov._cell(sh, final, x, y + H, S64)
    d.text((x, y + 6), '64px', fill='white')
    out = os.path.join(b17.SHEETS, 'beast_wombat_style.png')
    sh.save(out)
    ov.overview_sheet('beast', ov.body_codes('beast'), os.path.join(b17.SHEETS, '00_beast_overview.png'))
    print('sheet:', b17.rel(out))


if __name__ == '__main__':
    b17.NOT_APPROVED = {WOMBAT}  # step 1 + 3: the 2 re-picks (idempotent: already-ticked rows are skipped)
    b17.approve()
    wombat_style()
    sheet()
