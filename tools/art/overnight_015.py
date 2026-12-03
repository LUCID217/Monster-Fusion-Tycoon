"""Brief 015: the overnight auto-pick chain. Unattended and resumable.

  <ComfyUI venv python> tools/art/overnight_015.py            run (or resume) the whole chain
  <ComfyUI venv python> tools/art/overnight_015.py --only beast_brute_baby   one creature (test)
  <ComfyUI venv python> tools/art/overnight_015.py --no-commit --no-check     skip git / check.sh

Order: Avian colour swaps (CPU) -> beast -> wyrm -> crawler -> construct (babies, kids, teens)
-> 50 hybrids -> colour swaps of every provisional baby/kid and the 5 Construct Ember teens ->
review sheets -> report -> tools/check.sh. A commit after each body and after hybrids (no push).

Per creature: design pass (the prompt file's text and seeds, sent verbatim) -> tools/art/autopick.py
-> fallback seeds 1212/3434/5656/7878 if no seed passes the hard checks -> the file's style_pass on
the pick -> code outline -> _final_art/_provisional/creatures/<body>/<code>.png + _raw.png.

Resumable: a creature whose provisional PNG exists is skipped; a design or style run folder with a
manifest.json is reused; a half-written run folder (no manifest) is cleared and run again.
Problems are logged to output/monster-fusion/brief015/run.log and the chain carries on.
Prompt files are never edited. Nothing goes to _final_art/creatures/ and brief 009 is not ticked.
"""
import argparse, glob, json, os, shutil, subprocess, sys, time, traceback, urllib.request

sys.path.insert(0, os.path.dirname(__file__))
import comfy_style_v2 as v2  # noqa: E402
from comfy_style_v1 import ROOT, sha256, upload_ref  # noqa: E402
from comfy_url import comfy_url  # noqa: E402

BASE = os.path.join(ROOT, 'output', 'monster-fusion', 'brief015')
RUNS = os.path.join(BASE, 'runs')
SHEETS = os.path.join(BASE, 'sheets')
LOG = os.path.join(BASE, 'run.log')
STATE = os.path.join(BASE, 'state.json')
PROV = os.path.join(ROOT, '_final_art', '_provisional')
PROMPTS = os.path.join(ROOT, '_prompts')
API = comfy_url()  # COMFY_URL env, else configs/mft_style_v2.json comfy_url

BODIES = ['beast', 'wyrm', 'crawler', 'construct']
CLASSES = ['brute', 'guardian', 'tender', 'seer', 'trickster']
ELEMENTS = ['ember', 'stone', 'frost', 'tide', 'grove']
WYRM_MASTER = 'assets/_reference/wyrm_master/wyrm_master_v1_clean.png'
WYRM_FALLBACK = 'assets/_reference/style_v1/mft_ref_v1_wyrm.png'

v2.PROMPT_OUT = RUNS  # comfy_style_v2 helpers write under brief015/runs


# ---------- logging and state ----------

def log(msg):
    os.makedirs(BASE, exist_ok=True)
    line = f"{time.strftime('%Y-%m-%d %H:%M:%S')} {msg}"
    print(line, flush=True)
    with open(LOG, 'a', encoding='utf8') as f:
        f.write(line + '\n')


def load_state():
    if os.path.isfile(STATE):
        return json.load(open(STATE, encoding='utf8'))
    return {'started': time.strftime('%Y-%m-%dT%H:%M:%S'), 'creatures': {}, 'sessions': []}


def save_state(st):
    os.makedirs(BASE, exist_ok=True)
    tmp = STATE + '.tmp'
    with open(tmp, 'w', encoding='utf8') as f:
        json.dump(st, f, indent=1, ensure_ascii=False)
    os.replace(tmp, STATE)


# ---------- ComfyUI ----------

def comfy_up():
    try:
        urllib.request.urlopen(API + '/system_stats', timeout=10).read()
        return True
    except Exception:
        return False


def wait_for_comfy(max_min=60):
    """Wait for ComfyUI (e.g. after the laptop wakes). Exit the chain if it never comes back."""
    if comfy_up():
        return
    log(f'ComfyUI is not answering at {API}; waiting up to {max_min} min')
    for _ in range(max_min * 2):
        time.sleep(30)
        if comfy_up():
            log('ComfyUI is back')
            return
    log('ComfyUI did not come back: stopping. Start ComfyUI and re-run the chain to resume.')
    sys.exit(2)


# ---------- prompt files and refs ----------

def body_codes(body):
    if body == 'construct':
        teens = [f'construct_{c}_ember_teen' for c in CLASSES]
    else:
        teens = [f'{body}_{c}_{e}_teen' for c in CLASSES for e in ELEMENTS]
    return [f'{body}_{c}_baby' for c in CLASSES] + [f'{body}_{c}_kid' for c in CLASSES] + teens


def hybrid_codes():
    return sorted(os.listdir(os.path.join(PROMPTS, 'hybrid')))


def body_of(code):
    return 'hybrid' if code.startswith('hybrid_') else code.split('_')[0]


def prompt_file(code):
    """The newest ready revision of a code's prompt file."""
    files = sorted(glob.glob(os.path.join(PROMPTS, body_of(code), code, f'{code}_r*.json')))
    ready = [f for f in files if json.load(open(f, encoding='utf8')).get('status') == 'ready']
    if not ready:
        raise FileNotFoundError(f'no ready prompt file for {code}')
    return ready[-1]


def resolve_refs(cfg, pf, flags):
    """IP-Adapter refs exactly as the file lists them. Config refs (sha256 checked at load), images
    under _final_art/ (hashed), or another file under assets/_reference/ (hashed and recorded)."""
    known = {r['repo_path']: r for r in v2.all_refs(cfg)}
    grey = bool(pf['ipadapter'].get('greyscale'))
    refs = []
    for rp in pf['ipadapter'].get('refs', []):
        full = os.path.join(ROOT, rp)
        if rp in known:
            refs.append(dict(known[rp], greyscale=grey))
        elif rp.startswith('_final_art/'):
            if not os.path.isfile(full):
                raise FileNotFoundError(f'missing ref {rp} (its parent stage did not finish)')
            refs.append({'repo_path': rp, 'file': os.path.basename(rp), 'sha256': sha256(full),
                         'source': '_final_art', 'greyscale': grey})
        elif rp.startswith('assets/_reference/'):
            if not os.path.isfile(full) and rp == WYRM_MASTER:
                flags.append(f'wyrm master missing: used {WYRM_FALLBACK}')
                rp, full = WYRM_FALLBACK, os.path.join(ROOT, WYRM_FALLBACK)
                if rp in known:
                    refs.append(dict(known[rp], greyscale=grey))
                    continue
            if not os.path.isfile(full):
                raise FileNotFoundError(f'missing ref {rp}')
            refs.append({'repo_path': rp, 'file': os.path.basename(rp), 'sha256': sha256(full),
                         'source': 'assets/_reference (not in the v2 config; hashed here)', 'greyscale': grey})
        else:
            raise ValueError(f'unknown IP-Adapter ref {rp}')
    if not refs:
        raise ValueError('the prompt file lists no refs')
    ip_inputs = {k: pf['ipadapter'][k] for k in ('weight', 'weight_type')
                 if k in pf['ipadapter'] and pf['ipadapter'][k] != cfg['ipadapter'][k]}
    return refs, ip_inputs


def manifest_for(cfg, path, raw, pf, refs, ip_inputs):
    m = v2.base_manifest(cfg, path, raw, pf, refs, ip_inputs)
    m['brief'] = '015 overnight auto-pick'
    return m


def fresh_dir(out):
    """True when `out` already holds a finished run. A half-written folder is cleared."""
    if os.path.isfile(os.path.join(out, 'manifest.json')):
        return True
    if os.path.isdir(out):
        shutil.rmtree(out)
    return False


# ---------- one creature ----------

def design(cfg, wf, path, raw, pf, refs, ip_inputs, seeds, out, tag):
    if fresh_dir(out):
        log(f"  {tag}: reusing {os.path.relpath(out, ROOT)}")
        return out
    m = manifest_for(cfg, path, raw, pf, refs, ip_inputs)
    m['pass'] = 'design'
    m['seeds'] = list(seeds)
    if tag == 'fallback':
        m['fallback_seeds'] = 'brief 015: no file seed passed the hard checks'
    jobs = [(s, None, f"{pf['code']}_{pf['revision']}_s{s}") for s in seeds]
    t = time.time()
    v2.generate(API, wf, cfg, [dict(r) for r in refs], pf['positive'], pf['negative'], jobs, out, m, ip_inputs)
    log(f"  {tag}: {len(seeds)} images in {time.time() - t:.0f}s")
    return out


def style(cfg, path, raw, pf, refs, ip_inputs, rec, out):
    sp = pf['style_pass']
    if not fresh_dir(out):
        os.makedirs(out, exist_ok=True)
        init_name = f"{pf['code']}_{pf['revision']}_style_init_s{rec['seed']}.png"
        prepared = os.path.join(out, init_name)
        v2.prepare_init(rec['raw'], prepared)
        upload_ref(API, prepared, init_name)
        wf_i2i = v2.load_img2img_workflow(cfg)
        m = manifest_for(cfg, path, raw, pf, refs, ip_inputs)
        dens = sp['denoise'] if isinstance(sp['denoise'], list) else [sp['denoise']]
        d = float(dens[0])
        seed = int(sp['seed'])
        m.update({'pass': 'style', 'positive': sp['positive'], 'negative': sp['negative'], 'seeds': [seed],
                  'workflow': cfg['workflow_img2img']['path'], 'workflow_sha256': cfg['workflow_img2img']['sha256'],
                  'style_pass': {'pick': rec['seed'], 'picked_by': 'autopick (brief 015)',
                                 'design_run': os.path.relpath(rec['run'], ROOT).replace(os.sep, '/'),
                                 'seed': seed, 'denoise': d},
                  'img2img': {'init_image': os.path.relpath(rec['raw'], ROOT).replace(os.sep, '/'),
                              'init_image_sha256': sha256(rec['raw']), 'prepared_init': init_name,
                              'prepared': 'composited onto #FFFFFF, resized to 1024x1024 (LANCZOS)', 'denoise': d}})
        name = f"{pf['code']}_{v2.file_element(pf)}_from{rec['seed']}_s{seed}_d{round(d * 100)}"
        t = time.time()
        v2.generate(API, wf_i2i, cfg, [dict(r) for r in refs], sp['positive'], sp['negative'],
                    [(seed, d, name)], out, m, ip_inputs, init_name)
        log(f"  style: seed {seed} denoise {d} in {time.time() - t:.0f}s")
    m = json.load(open(os.path.join(out, 'manifest.json'), encoding='utf8'))
    img = m['images'][0]
    return os.path.join(out, img['file']), os.path.join(out, img['raw_file'])


def creature(code, cfg, wf, st):
    """Run one creature end to end. Records everything in state; never raises."""
    import autopick
    body = body_of(code)
    dst_dir = os.path.join(PROV, 'creatures', body)
    dst, dst_raw = os.path.join(dst_dir, code + '.png'), os.path.join(dst_dir, code + '_raw.png')
    if os.path.isfile(dst) and os.path.isfile(dst_raw):
        return
    rec = {'code': code, 'body': body, 'flags': [], 'status': 'running', 'started': time.strftime('%Y-%m-%dT%H:%M:%S')}
    st['creatures'][code] = rec
    t0 = time.time()
    log(f'{code}: start')
    try:
        wait_for_comfy()
        path = prompt_file(code)
        raw = open(path, 'rb').read()
        pf = json.loads(raw.decode('utf8'))
        rec['prompt_file'] = os.path.relpath(path, ROOT).replace(os.sep, '/')
        refs, ip_inputs = resolve_refs(cfg, pf, rec['flags'])
        element = v2.file_element(pf)
        runs = [design(cfg, wf, path, raw, pf, refs, ip_inputs, [int(s) for s in pf['seeds']],
                       os.path.join(RUNS, f"{code}_{pf['revision']}"), 'design')]
        scored = autopick.score_runs(runs, pf['positive'], element)
        if not any(r['eligible'] for r in scored):
            rec['flags'].append('fallback seeds used (no file seed passed the hard checks)')
            log(f'  no eligible seed: running fallback seeds {autopick.FALLBACK_SEEDS}')
            runs.append(design(cfg, wf, path, raw, pf, refs, ip_inputs, autopick.FALLBACK_SEEDS,
                               os.path.join(RUNS, f"{code}_{pf['revision']}_fallback"), 'fallback'))
            scored = autopick.score_runs(runs, pf['positive'], element)
        best, why = autopick.pick(scored)
        if not best['eligible']:
            rec['flags'].append('no eligible seed: best score taken anyway')
        rec.update(pick=best['seed'], pick_reason=why, score=best['score'], clip=best['clip'],
                   seeds=[{k: r[k] for k in ('seed', 'eligible', 'clip', 'orange', 'score', 'checks')} |
                          {'file': os.path.relpath(r['file'], ROOT).replace(os.sep, '/')} for r in scored],
                   design_runs=[os.path.relpath(r, ROOT).replace(os.sep, '/') for r in runs])
        log(f"  pick seed {best['seed']} (score {best['score']:.2f}; {why})")
        out_png, out_raw = style(cfg, path, raw, pf, refs, ip_inputs, best,
                                 os.path.join(RUNS, f"{code}_{pf['revision']}_style"))
        os.makedirs(dst_dir, exist_ok=True)
        shutil.copyfile(out_raw, dst_raw)
        shutil.copyfile(out_png, dst)  # outlined last: its presence marks the creature done
        rec.update(status='done', style_run=os.path.relpath(os.path.dirname(out_png), ROOT).replace(os.sep, '/'),
                   denoise=pf['style_pass']['denoise'])
    except SystemExit as e:
        if e.code in (2, 3):
            raise
        rec['status'] = 'failed'
        rec['flags'].append(f'file error: {e}')
        log(f'  FAILED: {e}')
    except Exception as e:
        rec['status'] = 'failed'
        rec['flags'].append(f'error: {type(e).__name__}: {e}')
        log(f'  FAILED: {type(e).__name__}: {e}')
        with open(LOG, 'a', encoding='utf8') as f:
            f.write(traceback.format_exc())
    rec['seconds'] = round(time.time() - t0)
    save_state(st)
    write_index(st)
    guard_failures(rec)


MAX_FAILS_IN_A_ROW = 3
_fails = []


def guard_failures(rec):
    """Stop the chain when several creatures in a row fail for a reason other than a missing parent
    ref: that is a broken setup (scoring, ComfyUI), and racing on would only waste the night."""
    if rec['status'] != 'failed':
        _fails.clear()
        return
    if any('missing ref' in f for f in rec['flags']):
        return
    _fails.append(rec['code'])
    if len(_fails) >= MAX_FAILS_IN_A_ROW:
        log(f'STOPPING: {len(_fails)} creatures failed in a row ({", ".join(_fails)}). Fix the cause in the '
            'traceback above, then run tools/art/run_015.cmd again to resume.')
        sys.exit(3)


# ---------- index, swaps, sheets, report ----------

def write_index(st):
    rows = ['# Provisional creatures (brief 015 overnight auto-pick)', '',
            'Auto-picked, NOT approved. Eugene reviews these; only his approval moves a creature to '
            '`_final_art/creatures/` and ticks brief 009.', '',
            '| code | pick seed | score | flags | file |', '|---|---|---|---|---|']
    for code, r in st['creatures'].items():
        if r.get('status') != 'done':
            continue
        f = f"creatures/{r['body']}/{code}.png"
        rows.append(f"| `{code}` | {r.get('pick')} | {r.get('score', 0):.2f} | {'; '.join(r['flags']) or ''} | `{f}` |")
    os.makedirs(PROV, exist_ok=True)
    with open(os.path.join(PROV, 'INDEX.md'), 'w', encoding='utf8') as f:
        f.write('\n'.join(rows) + '\n')


def swaps(sources, st, label):
    """sources: list of (body, code, raw path). Writes element swaps and a strip sheet per body."""
    import colour_swap
    from PIL import Image
    done = st.setdefault('swaps', {})
    by_body = {}
    for body, code, raw in sources:
        out_dir = os.path.join(PROV, 'swaps', body)
        if code.endswith('_ember_teen'):
            pattern = code.replace('_ember_teen', '_{element}_teen')
        else:
            pattern = code + '_{element}'
        names = [pattern.format(element=e) for e in colour_swap.OTHERS]
        if not all(os.path.isfile(os.path.join(out_dir, n + '.png')) for n in names):
            try:
                colour_swap.swap_file(raw, out_dir, pattern)
            except Exception as e:
                log(f'  swap FAILED {code}: {e}')
                done[code] = {'status': 'failed', 'error': str(e)}
                continue
        left = {n: round(colour_swap.orange_fraction(Image.open(os.path.join(out_dir, n + '.png'))), 4) for n in names}
        done[code] = {'status': 'done', 'outputs': names, 'orange_left': left}
        by_body.setdefault(body, []).append((code, raw.replace('_raw.png', '.png'),
                                             [os.path.join(out_dir, n + '.png') for n in names]))
    save_state(st)
    for body, rows in by_body.items():
        swap_sheet(body, rows, os.path.join(SHEETS, f'{body}_colour_swaps.png'))
        log(f'{label}: {body} swaps sheet done ({len(rows)} creatures)')


def _fit(im, box):
    bbox = im.getbbox()
    im = (im.crop(bbox) if bbox else im).copy()
    im.thumbnail((box, box))
    return im


def _cell(sheet, im, x, y, size):
    from v2_contact_sheet import checker
    bg = checker(size, size, 12 if size > 100 else 8)
    f = _fit(im, size - 8)
    bg.paste(f, ((size - f.width) // 2, (size - f.height) // 2), f)
    sheet.paste(bg, (x, y))


def swap_sheet(body, rows, out):
    from PIL import Image, ImageDraw
    from v2_contact_sheet import PLUM
    C, S, H = 200, 64, 24
    W = 5 * (C + 8) + 8
    sheet = Image.new('RGB', (W, 30 + len(rows) * (H + C + S + 16)), PLUM)
    d = ImageDraw.Draw(sheet)
    d.text((8, 8), f'{body}: colour swaps (Ember, Stone, Frost, Tide, Grove), provisional', fill='white')
    y = 30
    for code, ember, others in rows:
        d.text((8, y + 4), code, fill='white')
        for i, p in enumerate([ember] + others):
            im = Image.open(p).convert('RGBA')
            x = 8 + i * (C + 8)
            _cell(sheet, im, x, y + H, C)
            _cell(sheet, im, x + (C - S) // 2, y + H + C + 6, S)
        y += H + C + S + 16
    os.makedirs(os.path.dirname(out), exist_ok=True)
    sheet.save(out)


def review_sheet(codes, st, title, out):
    """Each row: style result large (code + AUTO seed N), the design seeds small with the pick
    outlined, and the 64px version."""
    from PIL import Image, ImageDraw
    from v2_contact_sheet import PLUM
    rows = [st['creatures'][c] for c in codes if st['creatures'].get(c, {}).get('status') == 'done']
    if not rows:
        return
    BIG, SM, S64, H = 300, 140, 64, 26
    nseeds = max(len(r['seeds']) for r in rows)
    W = 8 + BIG + 12 + nseeds * (SM + 6) + 12 + S64 + 12
    row_h = H + BIG + 26
    sheet = Image.new('RGB', (max(W, 700), 34 + len(rows) * row_h), PLUM)
    d = ImageDraw.Draw(sheet)
    d.text((8, 10), title + ' (auto-picked, provisional: needs Eugene)', fill='white')
    y = 34
    for r in rows:
        flag = ('  FLAG: ' + '; '.join(r['flags'])) if r['flags'] else ''
        d.text((8, y + 6), f"{r['code']}   AUTO seed {r['pick']}   score {r['score']:.2f}{flag}", fill='white')
        final = Image.open(os.path.join(PROV, 'creatures', r['body'], r['code'] + '.png')).convert('RGBA')
        _cell(sheet, final, 8, y + H, BIG)
        x = 8 + BIG + 12
        for s in r['seeds']:
            im = Image.open(os.path.join(ROOT, s['file'])).convert('RGBA')
            if s['seed'] == r['pick']:
                d.rectangle([x - 4, y + H - 4, x + SM + 3, y + H + SM + 3], fill='#FFD23F')
            _cell(sheet, im, x, y + H, SM)
            ok = 'ok' if s['eligible'] else 'FAIL'
            d.text((x, y + H + SM + 6), f"{s['seed']} {s['score']:.1f} {ok}", fill='white')
            x += SM + 6
        _cell(sheet, final, x + 6, y + H, S64)
        d.text((x + 6, y + H + S64 + 4), '64px', fill='white')
        y += row_h
    os.makedirs(os.path.dirname(out), exist_ok=True)
    sheet.save(out)


def overview_sheet(body, codes, out):
    """Every provisional creature of a body, 256px and 64px, 7 per row (as the Avian gallery)."""
    from PIL import Image, ImageDraw
    from v2_contact_sheet import PLUM
    files = [(c, os.path.join(PROV, 'creatures', body, c + '.png')) for c in codes]
    files = [(c, f) for c, f in files if os.path.isfile(f)]
    if not files:
        return
    CELL, S64, PER = 256, 64, 7
    row_h = CELL + 20 + S64 + 14
    nrows = (len(files) + PER - 1) // PER
    sheet = Image.new('RGB', (PER * (CELL + 8) + 8, 34 + nrows * row_h), PLUM)
    d = ImageDraw.Draw(sheet)
    d.text((8, 10), f'{body.capitalize()}: {len(files)} provisional creatures (auto-picked, needs Eugene)', fill='white')
    for i, (c, f) in enumerate(files):
        x, y = 8 + (i % PER) * (CELL + 8), 34 + (i // PER) * row_h
        im = Image.open(f).convert('RGBA')
        _cell(sheet, im, x, y, CELL)
        d.text((x + 2, y + CELL + 4), c, fill='white')
        _cell(sheet, im, x + (CELL - S64) // 2, y + CELL + 20, S64)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    sheet.save(out)


def sheets_for_body(body, st):
    codes = body_codes(body)
    review_sheet([c for c in codes if c.endswith('_baby')], st, f'{body} babies', os.path.join(SHEETS, f'{body}_babies.png'))
    review_sheet([c for c in codes if c.endswith('_kid')], st, f'{body} kids', os.path.join(SHEETS, f'{body}_kids.png'))
    for c in CLASSES:
        teens = [x for x in codes if x.startswith(f'{body}_{c}_') and x.endswith('_teen')]
        review_sheet(teens, st, f'{body} {c} teens', os.path.join(SHEETS, f'{body}_{c}_teens.png'))
    overview_sheet(body, codes, os.path.join(SHEETS, f'{body}_overview.png'))


def sheets_for_hybrids(st):
    codes = hybrid_codes()
    pairs = sorted({'_'.join(c.split('_')[1:3]) for c in codes})
    for p in pairs:
        review_sheet([c for c in codes if c.startswith(f'hybrid_{p}_')], st, f'hybrid {p}',
                     os.path.join(SHEETS, f'hybrid_{p}.png'))
    overview_sheet('hybrid', codes, os.path.join(SHEETS, 'hybrid_overview.png'))


GIT_NAME, GIT_EMAIL = 'LUCID217', '130810923+LUCID217@users.noreply.github.com'  # as the branch's earlier commits


def git_commit(msg, paths):
    try:
        subprocess.run(['git', 'add', '--', *paths], cwd=ROOT, check=True, capture_output=True, text=True)
        if subprocess.run(['git', 'diff', '--cached', '--quiet'], cwd=ROOT).returncode == 0:
            log(f'commit skipped (nothing new): {msg}')
            return
        body = msg + '\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n'
        who = ['-c', f'user.name={GIT_NAME}', '-c', f'user.email={GIT_EMAIL}']
        r = subprocess.run(['git', *who, 'commit', '-q', '-m', body], cwd=ROOT, capture_output=True, text=True)
        log(f'commit: {msg}' if r.returncode == 0 else f'commit FAILED: {r.stderr.strip()[:300]}')
    except Exception as e:
        log(f'commit FAILED: {e}')


def run_check(st):
    env = dict(os.environ)
    npm_root = os.path.join(os.environ.get('APPDATA', ''), 'npm', 'node_modules')
    if os.path.isdir(npm_root):
        env['NODE_PATH'] = npm_root
    results = []
    for attempt in (1, 2):
        try:
            r = subprocess.run(['bash', 'tools/check.sh'], cwd=ROOT, capture_output=True, text=True, env=env, timeout=1800)
            tail = (r.stdout + r.stderr).strip().splitlines()[-15:]
            results.append({'attempt': attempt, 'ok': r.returncode == 0, 'tail': tail})
            log(f"check.sh attempt {attempt}: {'OK' if r.returncode == 0 else 'FAILED'}")
            if r.returncode == 0:
                break
        except Exception as e:
            results.append({'attempt': attempt, 'ok': False, 'tail': [str(e)]})
            log(f'check.sh attempt {attempt}: ERROR {e}')
    st['check'] = results
    save_state(st)


def write_report(st, total_seconds):
    cr = st['creatures']
    done = [r for r in cr.values() if r.get('status') == 'done']
    failed = [r for r in cr.values() if r.get('status') == 'failed']
    flagged = [r for r in cr.values() if r.get('flags')]
    expected = sum(len(body_codes(b)) for b in BODIES) + len(hybrid_codes())
    sw = st.get('swaps', {})
    L = ['# 015: Overnight auto-pick run', '',
         f"**Run:** started {st['started']}, finished {time.strftime('%Y-%m-%dT%H:%M:%S')}. "
         f"Total runtime (all sessions): {total_seconds / 3600:.1f} h.", '',
         '## Counts',
         f'- Creatures: {len(done)} done, {len(failed)} failed, {len(flagged)} flagged, of {expected} prompt files.',
         f"- Colour swaps: {sum(1 for v in sw.values() if v.get('status') == 'done')} creatures swapped "
         f"(x4 elements), {sum(1 for v in sw.values() if v.get('status') == 'failed')} failed.",
         '- Everything is provisional: `_final_art/_provisional/` (INDEX.md lists each pick). Nothing moved to '
         '`_final_art/creatures/` and nothing ticked in brief 009.',
         '- Review sheets: `output/monster-fusion/brief015/sheets/`.', '',
         '## Flags']
    if flagged:
        for r in sorted(flagged, key=lambda r: r['code']):
            L.append(f"- `{r['code']}`: {'; '.join(r['flags'])}")
    else:
        L.append('- None.')
    orange = [(n, v) for s in sw.values() for n, v in s.get('orange_left', {}).items() if v > 0.01]
    if orange:
        L += ['', '## Colour swaps with orange left (over 1% of the figure)']
        L += [f'- `{n}`: {v:.1%}' for n, v in sorted(orange)]
    L += ['', '## Lowest 10 scores (the likeliest bad picks)', '', '| code | pick | score | CLIP |', '|---|---|---|---|']
    for r in sorted(done, key=lambda r: r['score'])[:10]:
        L.append(f"| `{r['code']}` | {r['pick']} | {r['score']:.2f} | {r['clip']:.2f} |")
    L += ['', '## check.sh']
    for c in st.get('check', []):
        L.append(f"- Attempt {c['attempt']}: {'OK' if c['ok'] else 'FAILED'}")
        if not c['ok']:
            L += ['  ```'] + ['  ' + t for t in c['tail']] + ['  ```']
    if not st.get('check'):
        L.append('- Not run.')
    L += ['', '## Notes',
          '- Scoring: CLIP ViT-B-32 (openai/clip-vit-base-patch32 via transformers, on the CPU) between the image on '
          'white and the file\'s `positive`; non-Ember files lose 40 points x the orange fraction. Hard checks: '
          'single figure 85%, no alpha within 8px of an edge, area 12-75%.',
          f'- The Wyrm babies use `{WYRM_MASTER}` as their prompt files ask. It is not in the v2 config, so the '
          'runner hashes it and records it in each manifest.',
          '- Every seed is kept in `output/monster-fusion/brief015/runs/`. A re-pick needs only a style pass and '
          'the stages after it.',
          '', '## Needs Eugene',
          '- Review the sheets. Each reject reruns only its own branch.']
    os.makedirs(os.path.join(ROOT, '_reports'), exist_ok=True)
    with open(os.path.join(ROOT, '_reports', '015-overnight.md'), 'w', encoding='utf8') as f:
        f.write('\n'.join(L) + '\n')
    log('report: _reports/015-overnight.md')


# ---------- main ----------

LOCK = os.path.join(BASE, 'chain.pid')


def pid_alive(pid):
    """Windows-safe check (os.kill(pid, 0) would terminate the process on Windows)."""
    if os.name != 'nt':
        try:
            os.kill(pid, 0)
            return True
        except OSError:
            return False
    import ctypes
    k = ctypes.windll.kernel32
    h = k.OpenProcess(0x1000, False, pid)  # PROCESS_QUERY_LIMITED_INFORMATION
    if not h:
        return False
    code = ctypes.c_ulong()
    k.GetExitCodeProcess(h, ctypes.byref(code))
    k.CloseHandle(h)
    return code.value == 259  # STILL_ACTIVE


def take_lock():
    """One chain at a time: a second start exits if the first is still running."""
    os.makedirs(BASE, exist_ok=True)
    if os.path.isfile(LOCK):
        try:
            pid = int(open(LOCK).read().strip())
        except ValueError:
            pid = 0
        if pid and pid != os.getpid() and pid_alive(pid):
            log(f'another chain is already running (pid {pid}); this start exits')
            sys.exit(0)
    with open(LOCK, 'w') as f:
        f.write(str(os.getpid()))

def avian_swaps(st):
    src = os.path.join(ROOT, '_final_art', 'creatures', 'avian')
    items = [('avian', f'avian_{c}_{s}', os.path.join(src, f'avian_{c}_{s}_raw.png'))
             for s in ('baby', 'kid') for c in CLASSES]
    swaps([i for i in items if os.path.isfile(i[2])], st, 'avian swaps')


def provisional_swaps(st):
    items = []
    for body in BODIES:
        d = os.path.join(PROV, 'creatures', body)
        codes = [f'{body}_{c}_{s}' for s in ('baby', 'kid') for c in CLASSES]
        if body == 'construct':
            codes += [f'construct_{c}_ember_teen' for c in CLASSES]
        items += [(body, c, os.path.join(d, c + '_raw.png')) for c in codes if os.path.isfile(os.path.join(d, c + '_raw.png'))]
    swaps(items, st, 'provisional swaps')


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--only', nargs='+', help='run just these codes (a test), no swaps/sheets/report')
    ap.add_argument('--no-commit', action='store_true')
    ap.add_argument('--no-check', action='store_true')
    a = ap.parse_args()

    take_lock()
    st = load_state()
    t_session = time.time()
    st['sessions'].append({'started': time.strftime('%Y-%m-%dT%H:%M:%S'), 'pid': os.getpid()})
    save_state(st)
    log(f"=== brief 015 chain {'(test: ' + ' '.join(a.only) + ')' if a.only else ''} pid {os.getpid()} ===")
    wait_for_comfy()
    cfg, wf = v2.load()
    v2.load_outline(cfg)
    import autopick
    autopick.clip_model()  # fail now, not after every design pass, if the scorer can't load
    log('CLIP scorer loaded')

    def end_session():
        st['sessions'][-1]['seconds'] = round(time.time() - t_session)
        save_state(st)

    if a.only:
        for code in a.only:
            creature(code, cfg, wf, st)
        end_session()
        return

    avian_swaps(st)
    for body in BODIES:
        log(f'--- {body} ---')
        for code in body_codes(body):
            creature(code, cfg, wf, st)
        sheets_for_body(body, st)
        if not a.no_commit:
            git_commit(f'Brief 015: {body} provisional creatures (auto-picked, needs review)',
                       ['_final_art/_provisional', 'tools/art'])
    log('--- hybrids ---')
    for code in hybrid_codes():
        creature(code, cfg, wf, st)
    sheets_for_hybrids(st)
    if not a.no_commit:
        git_commit('Brief 015: hybrid provisional creatures (auto-picked, needs review)', ['_final_art/_provisional'])
    log('--- colour swaps ---')
    provisional_swaps(st)
    end_session()
    total = sum(s.get('seconds', 0) for s in st['sessions'])
    if not a.no_check:
        run_check(st)
    write_report(st, total)
    if not a.no_commit:
        git_commit('Brief 015: colour swaps, report', ['_final_art/_provisional', '_reports/015-overnight.md'])
    log('=== chain finished ===')


if __name__ == '__main__':
    main()
