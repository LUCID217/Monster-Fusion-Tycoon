"""Shared review actions for the per-body review briefs (021 onward; 017-020 did the same for Beast).

- approve(codes): provisional -> _final_art/creatures/<body>/, tick brief 009 with an "Approved:" line,
  add INDEX rows, rebuild gallery.png. Idempotent.
- repick(code, seed, cfg, st): the r01 style_pass exactly as written on another saved design seed;
  stays provisional. Records the replaced pick in state.json history and the style manifest.
- design_only(code, revision, cfg, wf): a prompt file's design pass (its seeds), no pick, no style.
- fix_sheet(...): re-picks (new large next to old) + design-only rows, with 64px previews.

Run with ComfyUI's venv Python. Never edits prompt files.
"""
import json, os, re, shutil, subprocess, sys

sys.path.insert(0, os.path.dirname(__file__))
import overnight_015 as ov  # noqa: E402
from comfy_style_v1 import ROOT  # noqa: E402

TODAY = '2026-12-04'
SHEETS = os.path.join(ROOT, '_final_art', '_provisional', '_REVIEW_SHEETS')
FINAL = os.path.join(ROOT, '_final_art', 'creatures')
BRIEF009 = os.path.join(ROOT, '_briefs', '009-creature-redesign.md')
FINAL_INDEX = os.path.join(FINAL, 'INDEX.md')


def rel(p):
    return os.path.relpath(p, ROOT).replace(os.sep, '/')


def prompt_path(code, revision='r01'):
    return os.path.join(ov.PROMPTS, ov.body_of(code), code, f'{code}_{revision}.json')


def prov(code, suffix='.png'):
    return os.path.join(ov.PROV, 'creatures', ov.body_of(code), code + suffix)


def _revision_of(rec):
    m = re.search(r'_(r\d+)\.json$', rec.get('prompt_file', ''))
    return m.group(1) if m else 'r01'


def approve(codes, note=''):
    st = ov.load_state()
    lines = open(BRIEF009, encoding='utf8').read().split('\n')
    idx = open(FINAL_INDEX, encoding='utf8').read().rstrip('\n').split('\n')
    have = {m.group(1) for l in idx for m in [re.match(r'\| `([a-z_]+)`', l)] if m}
    ticked = []
    for code in codes:
        body = ov.body_of(code)
        os.makedirs(os.path.join(FINAL, body), exist_ok=True)
        for suffix in ('.png', '_raw.png'):
            shutil.copyfile(prov(code, suffix), os.path.join(FINAL, body, code + suffix))
        rec = st['creatures'][code]
        rev = _revision_of(rec)
        pf = json.load(open(prompt_path(code, rev), encoding='utf8'))
        sp = pf['style_pass']
        seed, d = rec['pick'], float(sp['denoise'])
        i = next(n for n, l in enumerate(lines) if f'`{code}`**' in l)
        m = re.match(r'- \[( |x)\] \*\*(\d+)\. `[a-z_]+`\*\* (.*)$', lines[i])
        if m.group(1) == ' ':
            lines[i] = lines[i].replace('- [ ]', '- [x]', 1)
            lines.insert(i + 1, f'    - Approved: {TODAY} · design {rev} seed {seed} · style {rev} seed {sp["seed"]} '
                                f'denoise {d:.2f}{note} · _final_art/creatures/{body}/{code}.png')
            ticked.append(int(m.group(2)))
        if code not in have:
            idx.append(f'| `{code}` | {m.group(3)} | {TODAY} | `{rel(prompt_path(code, rev))}` (design and style {rev}) | '
                       f'{seed} ({rev}) | {sp["seed"]}, {d:.2f} ({rev} style) | `_final_art/creatures/{body}/{code}.png` |')
            have.add(code)
    open(BRIEF009, 'w', encoding='utf8', newline='\n').write('\n'.join(lines))
    open(FINAL_INDEX, 'w', encoding='utf8', newline='\n').write('\n'.join(idx) + '\n')
    subprocess.run([sys.executable, os.path.join(ROOT, 'tools', 'art', 'build_final_gallery.py')], check=True)
    total = sum(1 for l in lines if l.startswith('- [x] **'))
    print(f'approved {len(codes)}; newly ticked items {sorted(ticked)}; brief 009 ticks in total: {total}')
    return total


def repick(code, seed, cfg, st, brief):
    if st['creatures'][code]['pick'] == seed:
        return
    path = prompt_path(code, 'r01')
    raw = open(path, 'rb').read()
    pf = json.loads(raw.decode('utf8'))
    refs, ip_inputs = ov.resolve_refs(cfg, pf, [])
    run = os.path.join(ov.RUNS, f'{code}_r01')
    rec = {'seed': seed, 'run': run, 'raw': os.path.join(run, f'{code}_r01_s{seed}_raw.png')}
    out = os.path.join(ov.RUNS, f'{code}_r01_style_s{seed}')
    ov.log(f'{code}: re-pick seed {seed} (brief {brief})')
    png, png_raw = ov.style(cfg, path, raw, pf, refs, ip_inputs, rec, out)
    old = st['creatures'][code]
    mpath = os.path.join(out, 'manifest.json')
    m = json.load(open(mpath, encoding='utf8'))
    m['brief'] = f'{brief} review re-pick'
    m['style_pass']['picked_by'] = f"Eugene (brief {brief} re-pick; replaces autopick seed {old['pick']})"
    json.dump(m, open(mpath, 'w', encoding='utf8'), indent=1, ensure_ascii=False)
    old_m = json.load(open(os.path.join(ROOT, old['style_run'], 'manifest.json'), encoding='utf8'))
    old_png = os.path.join(ROOT, old['style_run'], old_m['images'][0]['file'])
    shutil.copyfile(png_raw, prov(code, '_raw.png'))
    shutil.copyfile(png, prov(code))
    new_s = next((s for s in old.get('seeds', []) if s['seed'] == seed), {})
    old.setdefault('history', []).append({'brief': brief, 'replaced_pick': old['pick'], 'replaced_score': old.get('score'),
                                          'replaced_style_run': old['style_run'], 'replaced_png': rel(old_png), 'date': TODAY})
    old.update(pick=seed, pick_reason=f'Eugene re-pick (brief {brief})', style_run=rel(out),
               score=new_s.get('score', old.get('score')), clip=new_s.get('clip', old.get('clip')),
               flags=[f'Eugene re-pick (brief {brief})'])
    ov.save_state(st)


def design_only(code, revision, cfg, wf, brief):
    path = prompt_path(code, revision)
    raw = open(path, 'rb').read()
    pf = json.loads(raw.decode('utf8'))
    if pf.get('status') != 'ready':
        raise ValueError(f'{rel(path)} is not ready')
    refs, ip_inputs = ov.resolve_refs(cfg, pf, [])
    ov.log(f'{code} {revision}: design pass only (brief {brief})')
    out = ov.design(cfg, wf, path, raw, pf, refs, ip_inputs, [int(s) for s in pf['seeds']],
                    os.path.join(ov.RUNS, f'{code}_{revision}'), 'design')
    mpath = os.path.join(out, 'manifest.json')
    m = json.load(open(mpath, encoding='utf8'))
    m['brief'] = f'{brief} (design pass only; chat picks the seed)'
    json.dump(m, open(mpath, 'w', encoding='utf8'), indent=1, ensure_ascii=False)
    return out


def fix_sheet(repicks, designs, title, out_name, brief):
    """repicks: [(code, new seed)]; designs: [(code, revision)]."""
    from PIL import Image, ImageDraw
    from v2_contact_sheet import PLUM
    st = ov.load_state()
    BIG, SM, S64, H = 300, 200, 64, 26
    W = max(8 + 2 * (BIG + 12) + 2 * (SM + 6) + 12 + S64 + 8, 8 + 4 * (SM + 6) + 12 + S64 + 8)
    height = 36 + len(repicks) * (H + BIG + 30) + len(designs) * (H + SM + 30)
    sheet = Image.new('RGB', (W, height), PLUM)
    d = ImageDraw.Draw(sheet)
    d.text((8, 10), title, fill='white')
    y = 36
    for code, seed in repicks:
        h = [x for x in st['creatures'][code]['history'] if x.get('brief') == brief][-1]
        d.text((8, y + 6), f"{code}   NEW seed {seed} (Eugene)   |   OLD auto seed {h['replaced_pick']}", fill='white')
        new = Image.open(prov(code)).convert('RGBA')
        ov._cell(sheet, new, 8, y + H, BIG)
        d.text((8, y + H + BIG + 6), 'NEW', fill='#FFD23F')
        ov._cell(sheet, Image.open(os.path.join(ROOT, h['replaced_png'])).convert('RGBA'), 8 + BIG + 12, y + H, BIG)
        d.text((8 + BIG + 12, y + H + BIG + 6), 'OLD (rejected)', fill='white')
        x = 8 + 2 * (BIG + 12)
        for s in (seed, h['replaced_pick']):
            ov._cell(sheet, Image.open(os.path.join(ov.RUNS, f'{code}_r01', f'{code}_r01_s{s}.png')).convert('RGBA'), x, y + H, SM)
            d.text((x, y + H + SM + 6), f'design {s}', fill='white')
            x += SM + 6
        ov._cell(sheet, new, x + 6, y + H, S64)
        d.text((x + 6, y + H + S64 + 4), '64px', fill='white')
        y += H + BIG + 30
    for code, rev in designs:
        run = os.path.join(ov.RUNS, f'{code}_{rev}')
        m = json.load(open(os.path.join(run, 'manifest.json'), encoding='utf8'))
        d.text((8, y + 6), f'{code} {rev}: design pass, {len(m["images"])} seeds, not picked or styled (64px of each under it)',
               fill='white')
        x = 8
        for img in m['images']:
            im = Image.open(os.path.join(run, img['file'])).convert('RGBA')
            ov._cell(sheet, im, x, y + H, SM)
            d.text((x, y + H + SM + 6), f"seed {img['seed']}", fill='white')
            x += SM + 6
        for j, img in enumerate(m['images']):  # 64px previews stacked in a 2x2 block at the row end
            im = Image.open(os.path.join(run, img['file'])).convert('RGBA')
            ov._cell(sheet, im, x + 6 + (j % 2) * (S64 + 4), y + H + (j // 2) * (S64 + 4), S64)
        y += H + SM + 30
    os.makedirs(SHEETS, exist_ok=True)
    out = os.path.join(SHEETS, out_name)
    sheet.save(out)
    print('sheet:', rel(out))
    return out
