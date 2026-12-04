"""Brief 023: Pouncer (cats) first test run. Design passes only: no picks, no style pass.

  <ComfyUI venv python> tools/art/brief_023.py gpu      30 design passes (needs ComfyUI); resumable
  <ComfyUI venv python> tools/art/brief_023.py sheets   the two review sheets

- 5 babies: _prompts/pouncer/pouncer_<class>_baby/..._r01.json (Beast body ref, style transfer 0.3).
- 25 species tests: _prompts/pouncer/pouncer_<class>_<element>_teen/..._t01.json (status "test",
  refs: [] so the IP-Adapter is bypassed in memory, as in brief 022).
Prompt files are run as written; never edited here.
"""
import json, os, re, sys

sys.path.insert(0, os.path.dirname(__file__))
import overnight_015 as ov  # noqa: E402
import comfy_style_v2 as v2  # noqa: E402
import review_ops as ro  # noqa: E402

BRIEF = '023'
CLASSES = ['brute', 'guardian', 'tender', 'seer', 'trickster']
ELEMENTS = ['ember', 'stone', 'frost', 'tide', 'grove']
BABIES = [(f'pouncer_{c}_baby', 'r01') for c in CLASSES]
TESTS = [(f'pouncer_{c}_{e}_teen', 't01') for c in CLASSES for e in ELEMENTS]


def species():
    """code -> species name, from brief 009 Part 3 (e.g. 'Baby Pouncer Brute: lion cub' -> 'lion cub')."""
    names = {}
    for ln in open(ro.BRIEF009, encoding='utf8'):
        m = re.match(r'- \[[ x]\] \*\*\d+\. `(pouncer_[a-z_]+)`\*\* [^:]+: (.+)$', ln.strip())
        if m:
            names[m.group(1)] = m.group(2)
    return names


def gpu():
    ov.wait_for_comfy(max_min=2)
    cfg, wf = v2.load()
    v2.load_outline(cfg)
    ov.log(f'=== brief {BRIEF} (Pouncer test run: design passes only) ===')
    failed = []
    for code, rev in BABIES + TESTS:
        if os.path.isfile(os.path.join(ov.RUNS, f'{code}_{rev}', 'manifest.json')):
            continue
        try:
            ro.design_only(code, rev, cfg, wf, BRIEF, statuses=('ready', 'test'))
        except Exception as e:  # keep going; the report lists failures
            ov.log(f'{code} {rev}: FAILED {e}')
            failed.append(code)
    ov.log(f'=== brief {BRIEF} GPU done, {len(failed)} failed: {failed} ===')
    sheets()


def _sheet(rows, title, out_name, groups=None):
    """rows: [(code, rev)]. One row per code: label, 4 seeds, then a 64px preview of each seed."""
    from PIL import Image, ImageDraw
    from v2_contact_sheet import PLUM
    names = species()
    CELL, S64, H, GH = 230, 64, 24, 28
    W = 8 + 4 * (CELL + 6) + 10 + 4 * (S64 + 4) + 8
    n_groups = len(groups) if groups else 0
    row_h = H + CELL + 22
    sh = Image.new('RGB', (W, 36 + n_groups * GH + len(rows) * row_h), PLUM)
    d = ImageDraw.Draw(sh)
    d.text((8, 10), title, fill='white')
    y = 36
    for i, (code, rev) in enumerate(rows):
        if groups and i % (len(rows) // n_groups) == 0:
            d.text((8, y + 8), groups[i // (len(rows) // n_groups)].upper(), fill='#FFD23F')
            y += GH
        run = os.path.join(ov.RUNS, f'{code}_{rev}')
        mpath = os.path.join(run, 'manifest.json')
        label = f'{names.get(code, "?")}   ({code} {rev})'
        if not os.path.isfile(mpath):
            d.text((8, y + 6), label + '   MISSING: run failed', fill='#FF8080')
            y += row_h
            continue
        m = json.load(open(mpath, encoding='utf8'))
        nb = '   no IP-Adapter' if m.get('ipadapter_bypassed') else ''
        d.text((8, y + 6), label + nb, fill='white')
        x = 8
        for im_ in m['images']:
            ov._cell(sh, Image.open(os.path.join(run, im_['file'])).convert('RGBA'), x, y + H, CELL)
            d.text((x, y + H + CELL + 4), f"seed {im_['seed']}", fill='white')
            x += CELL + 6
        x += 4
        for im_ in m['images']:
            ov._cell(sh, Image.open(os.path.join(run, im_['file'])).convert('RGBA'), x, y + H + (CELL - S64) // 2, S64)
            x += S64 + 4
        d.text((x - 4 * (S64 + 4), y + H + (CELL + S64) // 2 + 4), '64px', fill='white')
        y += row_h
    os.makedirs(ro.SHEETS, exist_ok=True)
    out = os.path.join(ro.SHEETS, out_name)
    sh.save(out)
    print('sheet:', ro.rel(out))
    return out


def sheets():
    _sheet(BABIES, 'Brief 023 Pouncer babies test: r01 design pass (Beast ref, style transfer 0.3), 4 seeds, '
                   'no picks, no style', 'pouncer_babies_test.png')
    _sheet(TESTS, 'Brief 023 Pouncer species test: t01 design pass, NO IP-Adapter, 4 seeds, no picks, no style',
           'pouncer_species_test.png', groups=CLASSES)


if __name__ == '__main__':
    {'gpu': gpu, 'sheets': sheets}[sys.argv[1]]()
