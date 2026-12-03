"""Run the MFT style v2 CANDIDATE (brief 009, one monster at a time) on a local ComfyUI.

v2 is v1's model, workflow, IP-Adapter and sampler settings. It is NOT approved: see
configs/mft_style_v2.json.

  python tools/art/comfy_style_v2.py --prompt-file _prompts/avian/avian_brute_baby/avian_brute_baby_r03.json

--prompt-file (brief 010) is the way to run. The file must have status "ready". Its
`positive` and `negative` go to nodes 6 and 7 verbatim, with the file's seeds and IP-Adapter
refs/weight. Output: output/monster-fusion/brief009/<code>_<revision>/. Nothing on this path
builds, edits or adds to prompt text.

  python tools/art/comfy_style_v2.py --monster avian_brute_baby --out <dir>   (DEPRECATED)

The runner refuses to start if the workflow or any reference image has changed (sha256 check).
Writes each image plus manifest.json (prompt, negative, seeds and hashes) to the output folder.
Standard library only; needs ComfyUI running with the models named in the config.
"""
from comfy_url import comfy_url  # noqa: E402
import argparse, copy, hashlib, json, os, re, sys, time, urllib.parse, urllib.request

sys.path.insert(0, os.path.dirname(__file__))
from comfy_style_v1 import ROOT, sha256, upload_ref, queue_and_wait  # noqa: E402

CONFIG = os.path.join(ROOT, 'configs', 'mft_style_v2.json')
PROMPT_OUT = os.path.join(ROOT, 'output', 'monster-fusion', 'brief009')


def all_refs(cfg):
    return cfg['references'] + [r for v in cfg['type_references'].values() for r in v]


def load():
    cfg = json.load(open(CONFIG, encoding='utf8'))
    wf_path = os.path.join(ROOT, cfg['workflow']['path'])
    if sha256(wf_path) != cfg['workflow']['sha256']:
        sys.exit(f'Workflow changed: {wf_path}. v2 uses v1\'s workflow unchanged.')
    for ref in all_refs(cfg):
        if sha256(os.path.join(ROOT, ref['repo_path'])) != ref['sha256']:
            sys.exit(f"Reference changed: {ref['repo_path']}.")
    return cfg, json.load(open(wf_path, encoding='utf8'))


def prompts(cfg, mon, element):
    """DEPRECATED template path, used by --monster only. --prompt-file never calls this."""
    bodies = [cfg['bodies'][b] for b in mon['bodies']]
    pos = cfg['prompt']['positive_template'].format(
        subject=mon['subject'], body_phrase=', '.join(b['phrase'] for b in bodies),
        colour_phrase=cfg['colours'][element])
    neg = cfg['prompt']['negative_template'].format(
        type_negative_extra=', '.join(b['negative_extra'] for b in bodies))
    return pos, neg


def set_refs(wf, cfg, refs):
    """Feed IP-Adapter node 27 a batch of just these references (new nodes 70+)."""
    prep, last = cfg['ref_prep'], None
    for i, ref in enumerate(refs):
        wf[str(70 + i)] = {'class_type': 'LoadImage', 'inputs': {'image': ref['file']}}
        wf[str(80 + i)] = {'class_type': 'PrepImageForClipVision',
                           'inputs': {'image': [str(70 + i), 0], 'interpolation': prep['interpolation'],
                                      'crop_position': prep['crop_position'], 'sharpening': prep['sharpening']}}
        if last is None:
            last = [str(80 + i), 0]
        else:
            wf[str(90 + i)] = {'class_type': 'ImageBatch', 'inputs': {'image1': last, 'image2': [str(80 + i), 0]}}
            last = [str(90 + i), 0]
    wf['27']['inputs']['image'] = last


def load_outline(cfg):
    """Brief 011 outline settings, or None when off. Pillow/numpy/scipy are only needed when on."""
    o = cfg.get('outline') or {}
    if not o.get('enabled'):
        return None
    global add_outline, Image
    try:
        from outline import add_outline  # noqa: F401
        from PIL import Image  # noqa: F401
    except ImportError as e:
        sys.exit(f'The outline step is on but {e.name} is missing: run this with ComfyUI\'s venv Python.')
    return o


def generate(api, frozen_wf, cfg, refs, pos, neg, jobs, out, manifest, ip_inputs=None, init_name=None):
    """Queue one image per job (seed, denoise, file name). pos/neg go into nodes 6/7 untouched.
    With init_name (img2img), node 100 loads that uploaded image and node 3 gets the job's denoise."""
    outline_cfg = load_outline(cfg)
    if outline_cfg:  # brief 020: a prompt file's optional "outline": {"trim_px": N} overrides the config
        override = (manifest.get('prompt_file_contents') or {}).get('outline') or {}
        outline_cfg = dict(outline_cfg, trim_px=int(override.get('trim_px', outline_cfg.get('trim_px', 0))),
                           trim_source='prompt file' if 'trim_px' in override else 'config')
    manifest['outline'] = ({'enabled': True, 'px': outline_cfg['px'], 'colour': outline_cfg['colour'],
                            'trim_px': outline_cfg['trim_px'], 'trim_source': outline_cfg['trim_source'],
                            'trim_keep_px': outline_cfg.get('trim_keep_px', 2),
                            'method': 'tools/art/outline.py: thin-bit trim (opening), disc dilation of the alpha, anti-aliased edge, '
                                      'figure on top unchanged; <name>_raw.png is the cut-out without it'}
                           if outline_cfg else {'enabled': False})
    os.makedirs(out, exist_ok=True)
    for ref in refs:
        src = os.path.join(ROOT, ref['repo_path'])
        if ref.get('greyscale'):
            # Brief 009 teens: the ref goes to the IP-Adapter as greyscale on white (alpha kept for the
            # composite), so the kid's Ember colours don't leak into other elements.
            name = os.path.splitext(ref['file'])[0] + '_grey.png'
            prepared = os.path.join(out, name)
            greyscale_on_white(src, prepared)
            ref['file'] = name
            manifest.setdefault('ipadapter_greyscale_refs', []).append(
                {'source': ref['repo_path'], 'source_sha256': ref['sha256'], 'prepared': name,
                 'prepared_sha256': sha256(prepared),
                 'method': 'luminance greyscale, alpha kept, composited on #FFFFFF'})
            src = prepared
        upload_ref(api, src, ref['file'])
    for seed, denoise, name in jobs:
        wf = copy.deepcopy(frozen_wf)
        if init_name:
            wf['100']['inputs']['image'] = init_name
            wf['3']['inputs']['denoise'] = denoise
        wf['6']['inputs']['text'], wf['7']['inputs']['text'] = pos, neg
        wf['3']['inputs']['seed'] = seed
        if ip_inputs:
            wf['27']['inputs'].update(ip_inputs)
        set_refs(wf, cfg, refs)
        wf['9']['inputs']['filename_prefix'] = f'monster-fusion/style-v2/{name}'
        t = time.time()
        img = queue_and_wait(api, wf)
        q = urllib.parse.urlencode({'filename': img['filename'], 'subfolder': img['subfolder'], 'type': img['type']})
        dst = os.path.join(out, name + '.png')
        data = urllib.request.urlopen(f'{api}/view?{q}', timeout=120).read()
        entry = {'file': name + '.png', 'seed': seed, 'denoise': denoise if init_name else 1.0, 'comfy_output': f"{img['subfolder']}/{img['filename']}"}
        if outline_cfg:
            raw = os.path.join(out, name + '_raw.png')
            with open(raw, 'wb') as f:
                f.write(data)
            add_outline(Image.open(raw), outline_cfg['px'], outline_cfg['colour'],
                        outline_cfg['trim_px'], outline_cfg.get('trim_keep_px', 2)).save(dst)
            entry.update(raw_file=name + '_raw.png', raw_sha256=sha256(raw))
        else:
            with open(dst, 'wb') as f:
                f.write(data)
        entry['sha256'] = sha256(dst)
        manifest['images'].append(entry)
        print(f'{name}: {time.time() - t:.0f}s', flush=True)
    manifest['finished'] = time.strftime('%Y-%m-%dT%H:%M:%S')
    with open(os.path.join(out, 'manifest.json'), 'w', encoding='utf8') as f:
        json.dump(manifest, f, indent=1, ensure_ascii=False)
    print(os.path.join(out, 'manifest.json'))


def read_prompt_file(path, cfg, statuses=('ready',)):
    """Load and check a _prompts/ file. Returns (raw bytes, parsed file, refs, node-27 overrides)."""
    raw = open(path, 'rb').read()
    pf = json.loads(raw.decode('utf8'))
    if pf.get('status') not in statuses:
        sys.exit(f"Refusing to run {path}: status is {pf.get('status')!r}, not {' or '.join(map(repr, statuses))}.")
    for key in ('code', 'revision', 'positive', 'negative', 'seeds', 'ipadapter'):
        if key not in pf:
            sys.exit(f'Prompt file is missing {key!r}: {path}')
    if not isinstance(pf['positive'], str) or not isinstance(pf['negative'], str):
        sys.exit('positive and negative must be plain strings.')
    if not pf['seeds']:
        sys.exit('The prompt file lists no seeds.')

    # References: only ones the config knows, so their sha256 was checked in load().
    known = {r['repo_path']: r for r in all_refs(cfg)}
    refs = []
    for rp in pf['ipadapter'].get('refs', []):
        if rp in known:
            refs.append(known[rp])  # config reference: its sha256 was checked in load()
        elif rp.replace(os.sep, '/').startswith('_final_art/') and os.path.isfile(os.path.join(ROOT, rp)):
            # An approved final image as the reference (e.g. a kid from its baby). Hashed and recorded.
            refs.append({'repo_path': rp, 'file': os.path.basename(rp),
                         'sha256': sha256(os.path.join(ROOT, rp)), 'source': '_final_art'})
        else:
            sys.exit(f'Unknown IP-Adapter reference {rp}: use a config reference (with its sha256) '
                     'or an approved image under _final_art/.')
    if not refs:
        sys.exit('The prompt file lists no IP-Adapter refs.')

    # Weight / weight type come from the file; set on node 27 only where they differ.
    ip_inputs = {k: pf['ipadapter'][k] for k in ('weight', 'weight_type')
                 if k in pf['ipadapter'] and pf['ipadapter'][k] != cfg['ipadapter'][k]}
    # ipadapter.greyscale: the refs go in as greyscale on white (copies, so config entries stay as they are).
    grey = bool(pf['ipadapter'].get('greyscale'))
    refs = [dict(r, greyscale=grey) for r in refs]
    return raw, pf, refs, ip_inputs


def base_manifest(cfg, path, raw, pf, refs, ip_inputs):
    ip = pf['ipadapter']
    return {'style': cfg['style'], 'status': cfg['status'], 'config_sha256': sha256(CONFIG),
            'workflow_sha256': cfg['workflow']['sha256'],
            'code': pf['code'], 'revision': pf['revision'], 'monster': pf['code'],
            'prompt_file': os.path.relpath(path, ROOT).replace(os.sep, '/'),
            'prompt_file_sha256': hashlib.sha256(raw).hexdigest(),
            'prompt_file_contents': pf,
            'positive': pf['positive'], 'negative': pf['negative'],
            'seeds': [int(s) for s in pf['seeds']],
            'ipadapter_refs': [r['repo_path'] for r in refs],
            'ipadapter_greyscale': bool(pf['ipadapter'].get('greyscale')),
            'ipadapter_ref_details': [{'path': r['repo_path'], 'sha256': r['sha256'],
                                       'source': r.get('source', 'config')} for r in refs],
            'ipadapter_weight': ip.get('weight', cfg['ipadapter']['weight']),
            'ipadapter_weight_type': ip.get('weight_type', cfg['ipadapter']['weight_type']),
            'ipadapter_overrides': {k: {'config': cfg['ipadapter'][k], 'prompt_file': v}
                                    for k, v in ip_inputs.items()},
            'started': time.strftime('%Y-%m-%dT%H:%M:%S'), 'images': []}


ELEMENTS = ('ember', 'stone', 'frost', 'tide', 'grove')


def file_element(pf):
    """For file names: the file's `element`, else the element in its code (avian_brute_stone_teen),
    else ember (babies, kids and Construct teens are drawn in Ember)."""
    if pf.get('element'):
        return pf['element']
    return next((e for e in ELEMENTS if e in pf['code'].split('_')), 'ember')


def check_out(out):
    if os.path.exists(os.path.join(out, 'manifest.json')):
        sys.exit(f'{out} already has a run. A revision runs once; write a new revision instead.')


def run_style_pass(a, cfg, path, pick=None):
    """Brief 013: the file's style_pass block, img2img from the design pass's cut-out for `pick`.

    A `style_only` file has no design pass of its own: `style_pass.init_from` names the revision and
    seed of an earlier design pass. `style_pass.denoise` may be a list: one result per value."""
    path = os.path.abspath(path)
    # The file may already be 'reviewed' (Eugene picked from the design sheet).
    raw, pf, refs, ip_inputs = read_prompt_file(path, cfg, ('ready', 'reviewed'))
    sp = pf.get('style_pass')
    if not sp:
        sys.exit(f'{path} has no style_pass block.')
    for key in ('positive', 'negative', 'denoise', 'seed'):
        if key not in sp:
            sys.exit(f'style_pass is missing {key!r}.')
    init_from = sp.get('init_from') or {}
    if pf.get('style_only') and not init_from:
        sys.exit('A style_only file needs style_pass.init_from (revision and seed).')
    if init_from:
        if pick is not None and pick != int(init_from['seed']):
            sys.exit(f"--pick {pick} disagrees with style_pass.init_from seed {init_from['seed']}.")
        pick = int(init_from['seed'])
    if pick is None:
        sys.exit('--style-pass needs --pick <seed> (or a style_pass.init_from in the file).')
    design_rev = init_from.get('revision', pf['revision'])
    design = os.path.join(PROMPT_OUT, f"{pf['code']}_{design_rev}")
    if not os.path.isfile(os.path.join(design, 'manifest.json')):
        sys.exit(f'No design pass at {design}: run the {design_rev} file without --style-pass first.')
    dm = json.load(open(os.path.join(design, 'manifest.json'), encoding='utf8'))
    info = next((i for i in dm['images'] if i['seed'] == pick), None)
    if info is None:
        sys.exit(f"Seed {pick} is not in the design pass ({[i['seed'] for i in dm['images']]}).")
    init_path = os.path.join(design, info.get('raw_file', info['file']))  # never the outlined version
    out = os.path.abspath(a.out) if a.out else os.path.join(PROMPT_OUT, f"{pf['code']}_{pf['revision']}_style")
    check_out(out)
    os.makedirs(out, exist_ok=True)
    init_name = f"{pf['code']}_{pf['revision']}_style_init_s{pick}.png"
    prepared = os.path.join(out, init_name)
    prepare_init(init_path, prepared)
    upload_ref(a.api, prepared, init_name)
    wf_i2i = load_img2img_workflow(cfg)
    manifest = base_manifest(cfg, path, raw, pf, refs, ip_inputs)
    seed = int(sp['seed'])
    dens = [float(d) for d in (sp['denoise'] if isinstance(sp['denoise'], list) else [sp['denoise']])]
    if not dens or any(not 0 < d <= 1 for d in dens):
        sys.exit(f"style_pass denoise must be a number or list in (0, 1]: {sp['denoise']!r}")
    manifest.update({'pass': 'style', 'positive': sp['positive'], 'negative': sp['negative'], 'seeds': [seed],
                     'workflow': cfg['workflow_img2img']['path'],
                     'workflow_sha256': cfg['workflow_img2img']['sha256'],
                     'style_pass': {'pick': pick, 'design_run': os.path.relpath(design, ROOT).replace(os.sep, '/'),
                                    'design_file': info['file'], 'seed': seed, 'denoise': dens,
                                    'style_only': bool(pf.get('style_only')), 'init_from': init_from or None},
                     'img2img': {'init_image_spec': f'design pass seed {pick}',
                                 'init_image': os.path.relpath(init_path, ROOT).replace(os.sep, '/'),
                                 'init_image_sha256': sha256(init_path), 'resolved_by': 'style pass --pick',
                                 'prepared_init': init_name, 'prepared_init_sha256': sha256(prepared),
                                 'prepared': 'composited onto #FFFFFF, resized to 1024x1024 (LANCZOS)',
                                 'denoise': dens}})
    element = file_element(pf)
    jobs = [(seed, d, f"{pf['code']}_{element}_from{pick}_s{seed}_d{round(d * 100)}") for d in dens]
    generate(a.api, wf_i2i, cfg, refs, sp['positive'], sp['negative'], jobs, out, manifest, ip_inputs, init_name)
    return out


def run_prompt_file(a, cfg, frozen_wf, path=None, out=None):
    """Brief 010: run a _prompts/ file exactly as written (the design pass)."""
    path = os.path.abspath(path or a.prompt_file)
    raw, pf, refs, ip_inputs = read_prompt_file(path, cfg)
    out = out or (os.path.abspath(a.out) if a.out else os.path.join(PROMPT_OUT, f"{pf['code']}_{pf['revision']}"))
    check_out(out)
    manifest = base_manifest(cfg, path, raw, pf, refs, ip_inputs)
    manifest['pass'] = 'design'
    if ip_inputs:
        print(f'IP-Adapter differs from the config, set on node 27: {ip_inputs}', flush=True)
    if 'img2img' not in pf:
        jobs = [(s, None, f"{pf['code']}_{pf['revision']}_s{s}") for s in manifest['seeds']]
        generate(a.api, frozen_wf, cfg, refs, pf['positive'], pf['negative'], jobs, out, manifest, ip_inputs)
        return out
    # Brief 012: img2img from an init image, every seed at every denoise.
    wf_i2i = load_img2img_workflow(cfg)
    init_path, how = resolve_init_image(pf['img2img']['init_image'])
    den = pf['img2img'].get('denoise')
    denoises = [float(d) for d in (den if isinstance(den, list) else [den])]
    if not denoises or any(not 0 < d <= 1 for d in denoises):
        sys.exit(f'img2img denoise must be a number or list of numbers in (0, 1]: {den!r}')
    os.makedirs(out, exist_ok=True)
    init_name = f"{pf['code']}_{pf['revision']}_init.png"
    prepared = os.path.join(out, init_name)
    prepare_init(init_path, prepared)
    upload_ref(a.api, prepared, init_name)
    element = file_element(pf)
    manifest.update(workflow=cfg['workflow_img2img']['path'], workflow_sha256=cfg['workflow_img2img']['sha256'],
                    img2img={'init_image_spec': pf['img2img']['init_image'],
                             'init_image': os.path.relpath(init_path, ROOT).replace(os.sep, '/'),
                             'init_image_sha256': sha256(init_path), 'resolved_by': how,
                             'prepared_init': init_name, 'prepared_init_sha256': sha256(prepared),
                             'prepared': 'composited onto #FFFFFF, resized to 1024x1024 (LANCZOS)',
                             'denoise': denoises})
    jobs = [(s, d, f"{pf['code']}_{element}_s{s}_d{round(d * 100)}") for d in denoises for s in manifest['seeds']]
    generate(a.api, wf_i2i, cfg, refs, pf['positive'], pf['negative'], jobs, out, manifest, ip_inputs, init_name)
    return out


def make_sheet(runs, out=None):
    import v2_contact_sheet
    sys.argv = ['v2_contact_sheet.py', *runs] + (['--out', out] if out else [])
    v2_contact_sheet.main()


def run_batch(a, cfg, frozen_wf):
    """Brief 013: several design passes, then one contact sheet (one row per monster)."""
    files = [os.path.abspath(f) for f in a.batch]
    targets = []
    for f in files:  # check them all before spending GPU time on any
        _, pf, _, _ = read_prompt_file(f, cfg)
        if pf.get('style_only'):
            sys.exit(f'{f} is style_only: run it with --prompt-file, not --batch.')
        targets.append(os.path.join(PROMPT_OUT, f"{pf['code']}_{pf['revision']}"))
        check_out(targets[-1])
    outs = [run_prompt_file(a, cfg, frozen_wf, path=f, out=t) for f, t in zip(files, targets)]
    names = [os.path.basename(o) for o in outs]
    sheet = a.out or os.path.join(PROMPT_OUT, f"batch_{time.strftime('%Y%m%d-%H%M')}_{names[0]}_to_{names[-1]}.png")
    make_sheet(outs, sheet)


def load_img2img_workflow(cfg):
    w = cfg.get('workflow_img2img')
    if not w:
        sys.exit('configs/mft_style_v2.json has no workflow_img2img.')
    path = os.path.join(ROOT, w['path'])
    if sha256(path) != w['sha256']:
        sys.exit(f'img2img workflow changed: {path}.')
    return json.load(open(path, encoding='utf8'))


def resolve_init_image(spec):
    """An image path, or a run folder plus 'seed NNNN' (the run's un-outlined cut-out for that seed)."""
    direct = os.path.join(ROOT, spec)
    if os.path.isfile(direct):
        return direct, 'path'
    m_dir = re.match(r'\s*(\S+)', spec)
    if m_dir and os.path.isfile(os.path.join(ROOT, m_dir.group(1))):
        # A path followed by a note, e.g. "_final_art/.../x_raw.png (composited on white)".
        return os.path.join(ROOT, m_dir.group(1)), 'path (first word of the spec)'
    m_seed = re.search(r'seed\s+(\d+)', spec)
    run = os.path.join(ROOT, m_dir.group(1)) if m_dir else ''
    if not (m_seed and os.path.isfile(os.path.join(run, 'manifest.json'))):
        sys.exit(f'Cannot work out the init image from {spec!r}: give a file path, or a run folder and "seed NNNN".')
    seed = int(m_seed.group(1))
    m = json.load(open(os.path.join(run, 'manifest.json'), encoding='utf8'))
    info = next((i for i in m['images'] if i['seed'] == seed), None)
    if info is None:
        sys.exit(f'Run {m_dir.group(1)} has no seed {seed}.')
    fn = info.get('raw_file', info['file'])  # never the outlined version
    return os.path.join(run, fn), f'run folder + seed {seed}: {fn} (no code outline)'


def greyscale_on_white(src, dst):
    try:
        from PIL import Image as PILImage
    except ImportError:
        sys.exit("Greyscale refs need Pillow: run this with ComfyUI's venv Python.")
    im = PILImage.open(src).convert('RGBA')
    grey = PILImage.merge('RGBA', (*[im.convert('L')] * 3, im.getchannel('A')))
    bg = PILImage.new('RGBA', im.size, (255, 255, 255, 255))
    bg.alpha_composite(grey)
    bg.convert('RGB').save(dst)


def prepare_init(src, dst):
    """Composite onto plain white and resize to 1024x1024, the size the workflow samples at."""
    try:
        from PIL import Image as PILImage
    except ImportError:
        sys.exit("img2img needs Pillow: run this with ComfyUI's venv Python.")
    im = PILImage.open(src).convert('RGBA')
    bg = PILImage.new('RGBA', im.size, (255, 255, 255, 255))
    bg.alpha_composite(im)
    bg = bg.convert('RGB')
    if bg.size != (1024, 1024):
        bg = bg.resize((1024, 1024), PILImage.LANCZOS)
    bg.save(dst)


def run_monster(a, cfg, frozen_wf):
    print('WARNING: --monster is deprecated (brief 010). Prompts now come only from _prompts/ files; '
          'use --prompt-file.', file=sys.stderr, flush=True)
    if not a.out:
        sys.exit('--monster needs --out.')
    mons = json.load(open(os.path.join(ROOT, cfg['monsters_file']), encoding='utf8'))['monsters']
    if a.monster not in mons:
        sys.exit(f'Unknown monster: {a.monster}')
    mon = mons[a.monster]
    element = a.element or mon['element']
    seeds = [int(s) for s in a.seeds.split(',')] if a.seeds else cfg['default_seeds']
    refs = [r for b in mon['bodies'] for r in cfg['type_references'][b]]
    pos, neg = prompts(cfg, mon, element)
    manifest = {'style': cfg['style'], 'status': cfg['status'], 'config_sha256': sha256(CONFIG),
                'workflow_sha256': cfg['workflow']['sha256'], 'monster': a.monster, 'title': mon['title'],
                'element': element, 'positive': pos, 'negative': neg,
                'ipadapter_refs': [r['file'] for r in refs],
                'started': time.strftime('%Y-%m-%dT%H:%M:%S'), 'images': []}
    jobs = [(s, None, f'{a.monster}_{element}_s{s}') for s in seeds]
    generate(a.api, frozen_wf, cfg, refs, pos, neg, jobs, os.path.abspath(a.out), manifest)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    src = ap.add_mutually_exclusive_group(required=True)
    src.add_argument('--prompt-file', help='a _prompts/<body>/<code>/<code>_rNN.json file with status "ready"')
    src.add_argument('--batch', nargs='+', metavar='FILE', help='several prompt files: design passes + one batch sheet')
    src.add_argument('--monster', help='DEPRECATED: template-built prompt for a code from the brief')
    ap.add_argument('--style-pass', action='store_true', help="with --prompt-file: run the file's style_pass block")
    ap.add_argument('--pick', type=int, help='with --style-pass: the design-pass seed Eugene picked')
    ap.add_argument('--element', help='--monster only: override the colour')
    ap.add_argument('--seeds', help='--monster only: comma list (default 1111..6666)')
    ap.add_argument('--out', help='output folder (--prompt-file default: output/monster-fusion/brief009/<code>_<revision>)')
    ap.add_argument('--api', default=comfy_url())
    a = ap.parse_args()
    if a.prompt_file and (a.element or a.seeds):
        sys.exit('--element and --seeds do not apply to --prompt-file: the file sets the seeds.')

    cfg, frozen_wf = load()
    style_only = bool(a.prompt_file) and json.load(open(a.prompt_file, encoding='utf8')).get('style_only')
    if a.style_pass or style_only:
        if not a.prompt_file:
            sys.exit('--style-pass needs --prompt-file.')
        make_sheet([run_style_pass(a, cfg, a.prompt_file, a.pick)])
    elif a.batch:
        if a.out and not a.out.endswith('.png'):
            sys.exit('With --batch, --out is the batch sheet path (.png).')
        run_batch(a, cfg, frozen_wf)
    elif a.prompt_file:
        run_prompt_file(a, cfg, frozen_wf)
    else:
        run_monster(a, cfg, frozen_wf)


if __name__ == '__main__':
    main()
