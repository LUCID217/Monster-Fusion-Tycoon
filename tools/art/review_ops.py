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


def repick(code, seed, cfg, st, brief, revision='r01'):
    """The `revision` file's style_pass exactly as written on its saved design seed `seed`; provisional."""
    old = st['creatures'][code]
    if old['pick'] == seed and _revision_of(old) == revision:
        return
    import autopick
    path = prompt_path(code, revision)
    raw = open(path, 'rb').read()
    pf = json.loads(raw.decode('utf8'))
    refs, ip_inputs = ov.resolve_refs(cfg, pf, []) if pf['ipadapter'].get('refs') else ([], {})
    run = os.path.join(ov.RUNS, f'{code}_{revision}')
    rec = {'seed': seed, 'run': run, 'raw': os.path.join(run, f'{code}_{revision}_s{seed}_raw.png')}
    out = os.path.join(ov.RUNS, f'{code}_{revision}_style_s{seed}')
    ov.log(f'{code}: {revision} style pass on seed {seed} (brief {brief})')
    png, png_raw = ov.style(cfg, path, raw, pf, refs, ip_inputs, rec, out)
    mpath = os.path.join(out, 'manifest.json')
    m = json.load(open(mpath, encoding='utf8'))
    m['brief'] = f'{brief} review pick'
    m['style_pass']['picked_by'] = (f"Eugene/chat (brief {brief}; replaces {_revision_of(old)} seed {old['pick']})")
    json.dump(m, open(mpath, 'w', encoding='utf8'), indent=1, ensure_ascii=False)
    old_m = json.load(open(os.path.join(ROOT, old['style_run'], 'manifest.json'), encoding='utf8'))
    old_png = os.path.join(ROOT, old['style_run'], old_m['images'][0]['file'])
    old_rev = _revision_of(old)
    old_design = os.path.join(ROOT, old['design_runs'][0], f"{code}_{old_rev}_s{old['pick']}.png")
    shutil.copyfile(png_raw, prov(code, '_raw.png'))
    shutil.copyfile(png, prov(code))
    if revision == 'r01':
        seeds = old.get('seeds', [])
    else:
        scored = autopick.score_runs([run], pf['positive'], v2_element(pf))
        seeds = [_seed_rec(r) for r in scored]
    new_s = next((x for x in seeds if x['seed'] == seed), {})
    old.setdefault('history', []).append({'brief': brief, 'replaced_prompt_file': old.get('prompt_file'),
                                          'replaced_pick': old['pick'], 'replaced_score': old.get('score'),
                                          'replaced_style_run': old['style_run'], 'replaced_png': rel(old_png),
                                          'replaced_design_png': rel(old_design), 'date': TODAY})
    old.update(prompt_file=rel(path), pick=seed, pick_reason=f'Eugene/chat pick (brief {brief})', style_run=rel(out),
               design_runs=[rel(run)], seeds=seeds, denoise=pf['style_pass']['denoise'],
               score=new_s.get('score', 0.0), clip=new_s.get('clip', 0.0),
               flags=[f'{"re-pick" if revision == "r01" else revision + " pick"} (brief {brief})'])
    ov.save_state(st)


def v2_element(pf):
    import comfy_style_v2 as v2
    return v2.file_element(pf)


def _seed_rec(r):
    out = {k: r[k] for k in ('seed', 'eligible', 'clip', 'orange', 'score', 'checks') if k in r}
    out['file'] = rel(r['file'])
    if 'p_legless' in r:
        out['p_legless'] = r['p_legless']
    return out


# ---------- leg check (brief 022) ----------

LEG_TEXTS = ('a legless snake', 'a lizard with four legs')
LEG_PASS = 0.6


def leg_probs(images):
    """CLIP softmax over LEG_TEXTS for each RGBA image; returns P(legless) per image."""
    import torch
    import autopick
    model, proc = autopick.clip_model()
    inp = proc(text=list(LEG_TEXTS), images=[autopick.on_white(i) for i in images], return_tensors='pt', padding=True)
    probs = torch.softmax(model(**inp).logits_per_image, dim=-1)
    return [round(float(p[0]), 4) for p in probs]


def auto_creature(code, revision, cfg, wf, st, brief, leg_check=False):
    """Design pass -> auto-pick (hard checks + CLIP; with leg_check, only seeds with P(legless) >= 0.6
    count, else the best is taken and flagged LEGS?) -> style pass -> provisional. Replaces the old pick."""
    import autopick
    from PIL import Image
    path = prompt_path(code, revision)
    raw = open(path, 'rb').read()
    pf = json.loads(raw.decode('utf8'))
    if pf.get('status') != 'ready':
        raise ValueError(f'{rel(path)} is not ready')
    refs, ip_inputs = ov.resolve_refs(cfg, pf, [])
    element = v2_element(pf)
    ov.log(f'{code} {revision}: auto-pick{" with leg check" if leg_check else ""} (brief {brief})')
    runs = [ov.design(cfg, wf, path, raw, pf, refs, ip_inputs, [int(s) for s in pf['seeds']],
                      os.path.join(ov.RUNS, f'{code}_{revision}'), 'design')]
    flags = []
    scored = autopick.score_runs(runs, pf['positive'], element)
    if not any(r['eligible'] for r in scored):
        flags.append('fallback seeds used (no file seed passed the hard checks)')
        runs.append(ov.design(cfg, wf, path, raw, pf, refs, ip_inputs, autopick.FALLBACK_SEEDS,
                              os.path.join(ov.RUNS, f'{code}_{revision}_fallback'), 'fallback'))
        scored = autopick.score_runs(runs, pf['positive'], element)
    if leg_check:
        for r, p in zip(scored, leg_probs([Image.open(r['raw']).convert('RGBA') for r in scored])):
            r['p_legless'] = p
        passing = [r for r in scored if r['eligible'] and r['p_legless'] >= LEG_PASS]
        if passing:
            best = max(passing, key=lambda r: r['score'])
            why = f'highest score among {len(passing)} eligible seeds with P(legless) >= {LEG_PASS}'
        else:
            best, why = autopick.pick(scored)
            why = f'LEGS?: no seed reached P(legless) {LEG_PASS}; ' + why
            flags.append('LEGS?')
    else:
        best, why = autopick.pick(scored)
    if not best['eligible']:
        flags.append('no eligible seed: best score taken anyway')
    ov.log(f"  pick seed {best['seed']} (score {best['score']:.2f}"
           f"{', P(legless) %.2f' % best['p_legless'] if leg_check else ''}; {why})")
    out = os.path.join(ov.RUNS, f'{code}_{revision}_style')
    png, png_raw = ov.style(cfg, path, raw, pf, refs, ip_inputs, best, out)
    mpath = os.path.join(out, 'manifest.json')
    m = json.load(open(mpath, encoding='utf8'))
    m['brief'] = f'{brief} auto-pick'
    m['style_pass']['picked_by'] = f'autopick (brief {brief})'
    if leg_check:
        m['leg_check'] = {'texts': LEG_TEXTS, 'pass_at': LEG_PASS, 'model': autopick.CLIP_MODEL,
                          'per_seed': {str(r['seed']): r['p_legless'] for r in scored},
                          'pick': best['seed'], 'flag': 'LEGS?' if 'LEGS?' in flags else None}
    json.dump(m, open(mpath, 'w', encoding='utf8'), indent=1, ensure_ascii=False)
    old = st['creatures'].get(code, {})
    hist = old.get('history', [])
    if old.get('pick') is not None:
        hist = hist + [{'brief': brief, 'replaced_prompt_file': old.get('prompt_file'), 'replaced_pick': old['pick'],
                        'replaced_score': old.get('score'), 'replaced_style_run': old.get('style_run'), 'date': TODAY}]
    st['creatures'][code] = {'code': code, 'body': ov.body_of(code), 'status': 'done', 'flags': flags,
                             'prompt_file': rel(path), 'pick': best['seed'], 'pick_reason': why,
                             'score': best['score'], 'clip': best['clip'],
                             'seeds': [_seed_rec(r) for r in scored], 'design_runs': [rel(r) for r in runs],
                             'style_run': rel(out), 'denoise': pf['style_pass']['denoise'], 'history': hist,
                             'started': TODAY}
    shutil.copyfile(png_raw, prov(code, '_raw.png'))
    shutil.copyfile(png, prov(code))
    ov.save_state(st)


def rerun_auto(code, cfg, wf, st, brief):
    """Rerun an overnight creature (e.g. a hybrid whose parent changed) with the overnight runner:
    the old run folders are renamed *_pre<brief>, the provisional PNGs replaced."""
    old = st['creatures'].get(code, {})
    if any(h.get('brief') == brief for h in old.get('history', [])) and os.path.isfile(prov(code)):
        return
    rev = _revision_of(old)
    for dname in (f'{code}_{rev}', f'{code}_{rev}_style', f'{code}_{rev}_fallback'):
        src = os.path.join(ov.RUNS, dname)
        if os.path.isdir(src):
            dst = f'{src}_pre{brief}'
            if os.path.isdir(dst):
                shutil.rmtree(src)  # a resumed run: the pre-brief copy is already kept
            else:
                os.rename(src, dst)
    for suffix in ('.png', '_raw.png'):
        if os.path.isfile(prov(code, suffix)):
            os.remove(prov(code, suffix))
    ov.creature(code, cfg, wf, st)
    rec = st['creatures'][code]
    rec['history'] = old.get('history', []) + [{'brief': brief, 'why': 'a parent changed',
                                                'replaced_pick': old.get('pick'), 'replaced_score': old.get('score'),
                                                'replaced_runs': [r + f'_pre{brief}' for r in old.get('design_runs', [])],
                                                'date': TODAY}]
    ov.save_state(st)


def _no_ipadapter(wf, cfg, refs):
    """Stand-in for comfy_style_v2.set_refs when a prompt file has refs: []: the KSampler takes the
    checkpoint's model directly and the IP-Adapter nodes are dropped (in-memory copy only)."""
    wf['3']['inputs']['model'] = ['4', 0]
    for k in ['27', '20', '21'] + [str(n) for n in (40, 41, 42, 43, 44, 50, 51, 52, 53, 54, 60, 61, 62, 63)]:
        wf.pop(k, None)


def design_only(code, revision, cfg, wf, brief, statuses=('ready',)):
    """statuses: the prompt-file statuses this run accepts (brief 023 species tests are 'test')."""
    path = prompt_path(code, revision)
    raw = open(path, 'rb').read()
    pf = json.loads(raw.decode('utf8'))
    if pf.get('status') not in statuses:
        raise ValueError(f'{rel(path)} has status {pf.get("status")!r}, not {" or ".join(statuses)}')
    no_ref = not pf['ipadapter'].get('refs')
    ov.log(f'{code} {revision}: design pass only{" (no IP-Adapter)" if no_ref else ""} (brief {brief})')
    if no_ref:
        import comfy_style_v2 as v2
        keep = v2.set_refs
        v2.set_refs = _no_ipadapter
        try:
            out = ov.design(cfg, wf, path, raw, pf, [], {}, [int(s) for s in pf['seeds']],
                            os.path.join(ov.RUNS, f'{code}_{revision}'), 'design')
        finally:
            v2.set_refs = keep
    else:
        refs, ip_inputs = ov.resolve_refs(cfg, pf, [])
        out = ov.design(cfg, wf, path, raw, pf, refs, ip_inputs, [int(s) for s in pf['seeds']],
                        os.path.join(ov.RUNS, f'{code}_{revision}'), 'design')
    mpath = os.path.join(out, 'manifest.json')
    m = json.load(open(mpath, encoding='utf8'))
    m['brief'] = f'{brief} (design pass only; chat picks the seed)'
    if no_ref:
        m['ipadapter_bypassed'] = ('prompt file lists refs: []; IP-Adapter node 27 (and its loaders/ref nodes) '
                                   'removed from the in-memory workflow, KSampler model = checkpoint 4.0; '
                                   'the workflow file is unchanged')
    json.dump(m, open(mpath, 'w', encoding='utf8'), indent=1, ensure_ascii=False)
    return out


def fix_sheet(repicks, designs, title, out_name, brief):
    """repicks: [(code, new seed)]; designs: [(code, revision)]."""
    return sheet([('repick', c, brief) for c, _ in repicks] + [('design', c, r) for c, r in designs], title, out_name)


def sheet(sections, title, out_name):
    """sections: ('repick', code, brief) | ('auto', code) | ('design', code, revision). One row each."""
    from PIL import Image, ImageDraw
    from v2_contact_sheet import PLUM
    st = ov.load_state()
    BIG, SM, S64, H = 300, 200, 64, 26
    W = 8 + 2 * (BIG + 12) + 2 * (SM + 6) + 12 + S64 + 8
    hts = {'repick': H + BIG + 30, 'auto': H + BIG + 30, 'design': H + SM + 30}
    sh = Image.new('RGB', (W, 36 + sum(hts[s[0]] for s in sections)), PLUM)
    d = ImageDraw.Draw(sh)
    d.text((8, 10), title, fill='white')
    y = 36
    img = lambda p: Image.open(os.path.join(ROOT, p) if not os.path.isabs(p) else p).convert('RGBA')
    for sec in sections:
        kind, code = sec[0], sec[1]
        if kind == 'repick':
            rec = st['creatures'][code]
            h = [x for x in rec['history'] if x.get('brief') == sec[2]][-1]
            rev = _revision_of(rec)
            d.text((8, y + 6), f"{code}   NEW {rev} seed {rec['pick']}   |   OLD {_revision_of({'prompt_file': h.get('replaced_prompt_file') or ''})} "
                               f"seed {h['replaced_pick']}", fill='white')
            new = img(prov(code))
            ov._cell(sh, new, 8, y + H, BIG)
            d.text((8, y + H + BIG + 6), 'NEW (styled, provisional)', fill='#FFD23F')
            ov._cell(sh, img(h['replaced_png']), 8 + BIG + 12, y + H, BIG)
            d.text((8 + BIG + 12, y + H + BIG + 6), 'OLD (rejected)', fill='white')
            x = 8 + 2 * (BIG + 12)
            old_design = h.get('replaced_design_png') or rel(os.path.join(ov.RUNS, f'{code}_r01', f"{code}_r01_s{h['replaced_pick']}.png"))
            for label, p in ((f"design {rev} {rec['pick']}", os.path.join(ROOT, rec['design_runs'][0], f"{code}_{rev}_s{rec['pick']}.png")),
                             (f"old design {h['replaced_pick']}", old_design)):
                ov._cell(sh, img(p), x, y + H, SM)
                d.text((x, y + H + SM + 6), label, fill='white')
                x += SM + 6
            ov._cell(sh, new, x + 6, y + H, S64)
            d.text((x + 6, y + H + S64 + 4), '64px', fill='white')
        elif kind == 'auto':
            rec = st['creatures'][code]
            flag = ('   FLAG: ' + '; '.join(rec['flags'])) if rec['flags'] else ''
            d.text((8, y + 6), f"{code} {_revision_of(rec)}   AUTO seed {rec['pick']}   score {rec['score']:.2f}{flag}",
                   fill='#FF8080' if {'LEGS?', 'BEETLE?'} & set(rec['flags']) else 'white')
            new = img(prov(code))
            ov._cell(sh, new, 8, y + H, BIG)
            x = 8 + BIG + 12
            for sd in rec['seeds']:
                if sd['seed'] == rec['pick']:
                    d.rectangle([x - 4, y + H - 4, x + 140 + 3, y + H + 140 + 3], fill='#FFD23F')
                ov._cell(sh, img(sd['file']), x, y + H, 140)
                lab = f"{sd['seed']} {sd['score']:.1f}{'' if sd['eligible'] else ' FAIL'}"
                d.text((x, y + H + 146), lab, fill='white')
                if 'p_legless' in sd:
                    d.text((x, y + H + 160), f"P(legless) {sd['p_legless']:.2f}",
                           fill='#9BE39B' if sd['p_legless'] >= LEG_PASS else '#FF8080')
                sp = sd.get('checks', {}).get('species')
                if sp:  # brief 031 species check
                    d.text((x, y + H + 160), f"P(beetle) {sp['p_beetle']:.2f}", fill='#9BE39B' if sp['pass'] else '#FF8080')
                x += 146
            ov._cell(sh, new, x + 6, y + H, S64)
            d.text((x + 6, y + H + S64 + 4), '64px', fill='white')
        else:
            rev = sec[2]
            run = os.path.join(ov.RUNS, f'{code}_{rev}')
            m = json.load(open(os.path.join(run, 'manifest.json'), encoding='utf8'))
            nb = '  (NO IP-Adapter)' if m.get('ipadapter_bypassed') else ''
            d.text((8, y + 6), f'{code} {rev}: design pass, {len(m["images"])} seeds, not picked or styled{nb}', fill='white')
            x = 8
            for im_ in m['images']:
                ov._cell(sh, img(os.path.join(run, im_['file'])), x, y + H, SM)
                d.text((x, y + H + SM + 6), f"seed {im_['seed']}", fill='white')
                x += SM + 6
            for j, im_ in enumerate(m['images']):
                ov._cell(sh, img(os.path.join(run, im_['file'])), x + 6 + (j % 2) * (S64 + 4), y + H + (j // 2) * (S64 + 4), S64)
        y += hts[kind]
    os.makedirs(SHEETS, exist_ok=True)
    out = os.path.join(SHEETS, out_name)
    sh.save(out)
    print('sheet:', rel(out))
    return out
