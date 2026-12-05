"""Run an MFT style (v1 by default, or --style v1_1) on a local ComfyUI. Style v1 is frozen: see
configs/mft_style_v1.json. v1_1 is a candidate (greyscale references, otherwise v1), not approved.

The only things a run may choose are the mode, seeds, elements and types. Prompts, negatives,
weights, sampler settings and references come from the frozen config and workflow, and the
runner refuses to start if either file or any reference image has changed (sha256 check).

  python tools/art/comfy_style_v1.py --mode sprite --elements frost --types all --seeds 2222 --out <dir>

Modes: sprite  = v1 prompts + single-figure negatives (game sprites)
       concept = v1 prompts exactly as approved (multi-view concept sheets allowed)
Writes each image plus manifest.json (every prompt, negative, seed and hash) to --out.
Standard library only; needs ComfyUI running with the models named in the config.
"""
from comfy_url import comfy_url  # noqa: E402
import argparse, copy, hashlib, json, os, sys, time, urllib.parse, urllib.request, uuid

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
STYLES = {'v1': 'mft_style_v1.json',        # frozen, approved
          'v1_1': 'mft_style_v1_1.json',    # candidate: greyscale references, otherwise identical to v1
          'v1_wyrm_a': 'mft_style_v1_wyrm_a.json',  # candidate: v1 + Chinese-dragon Wyrm, S-curve
          'v1_wyrm_b': 'mft_style_v1_wyrm_b.json',  # candidate: v1 + Chinese-dragon Wyrm, coiled
          'v1_wyrm_c': 'mft_style_v1_wyrm_c.json',  # candidate: A without "four legs" in the Wyrm negatives
          'v1_wyrm_d': 'mft_style_v1_wyrm_d.json',  # candidate: A with the body phrase first, weighted 1.3
          'v1_wyrm_e': 'mft_style_v1_wyrm_e.json',  # candidate: D with the body phrase weighted 1.5
          'v1_2_e': 'mft_style_v1_2_e.json',  # candidate v1.2-E: Wyrm IP-Adapter ref = Wyrm master alone
          'v1_2_f': 'mft_style_v1_2_f.json',  # candidate v1.2-F: Wyrm IP-Adapter ref = master + v1 Wyrm ref
          'v1_2_g': 'mft_style_v1_2_g.json'}  # candidate v1.2-G: F + strong style and composition (Wyrm only)


def apply_type_ipadapter(wf, cfg, typ):
    """If this type has its own IP-Adapter settings, swap node 27 for them (same model, refs and wiring)."""
    o = cfg.get('type_ipadapter', {}).get(typ)
    if not o:
        return
    old = wf['27']['inputs']
    inputs = {'model': old['model'], 'ipadapter': old['ipadapter'], 'clip_vision': old['clip_vision']}
    if o['class_type'] == 'IPAdapterStyleComposition':
        inputs.update(image_style=old['image'], image_composition=old['image'])
    inputs.update({k: v for k, v in o.items() if k != 'class_type'})
    wf['27'] = {'class_type': o['class_type'], 'inputs': inputs}


def type_refs(cfg, typ):
    """References for one type: a per-type override (candidates only) or the style's shared set."""
    return cfg.get('type_references', {}).get(typ, cfg['references'])


def apply_type_refs(wf, cfg, typ):
    """If this type has its own references, feed node 27 a batch of just those (new nodes 70+)."""
    if typ not in cfg.get('type_references', {}):
        return
    prep, last = cfg['ref_prep'], None
    for i, ref in enumerate(type_refs(cfg, typ)):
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


def sha256(path):
    with open(path, 'rb') as f:
        return hashlib.sha256(f.read()).hexdigest()


def load_frozen(style):
    """Load a style's config + workflow, checking the fingerprints of that version's files."""
    config = os.path.join(ROOT, 'configs', STYLES[style])
    cfg = json.load(open(config, encoding='utf8'))
    wf_path = os.path.join(ROOT, cfg['workflow']['path'])
    if sha256(wf_path) != cfg['workflow']['sha256']:
        sys.exit(f"Workflow changed: {wf_path}. {cfg['style']} is locked; changes need Eugene's approval and a new style version.")
    extra = [r for k, v in cfg.get('type_references', {}).items() if k != 'about' for r in v]
    for ref in cfg['references'] + extra:
        if sha256(os.path.join(ROOT, ref['repo_path'])) != ref['sha256']:
            sys.exit(f"Reference changed: {ref['repo_path']}. {cfg['style']} is locked.")
    return config, cfg, json.load(open(wf_path, encoding='utf8'))


def prompts(cfg, typ, element, mode):
    t, e = cfg['types'][typ], cfg['elements'][element]
    pos = cfg['prompt']['positive_template'].format(
        element_adjective=e['adjective'], type_description=t['description'], element_phrase=e['phrase'])
    neg = cfg['prompt']['negative_template'].format(
        type_negative_extra=t['negative_extra'], mode_negative_extra=cfg['modes'][mode]['negative_extra'])
    return pos, neg


def upload_ref(api, path, name):
    """Put a reference into ComfyUI's input folder under its frozen name."""
    boundary = uuid.uuid4().hex
    data = open(path, 'rb').read()
    body = (f'--{boundary}\r\nContent-Disposition: form-data; name="overwrite"\r\n\r\ntrue\r\n'
            f'--{boundary}\r\nContent-Disposition: form-data; name="image"; filename="{name}"\r\n'
            f'Content-Type: image/png\r\n\r\n').encode() + data + f'\r\n--{boundary}--\r\n'.encode()
    req = urllib.request.Request(api + '/upload/image', body, {'Content-Type': f'multipart/form-data; boundary={boundary}'})
    urllib.request.urlopen(req, timeout=60).read()


def queue_and_wait(api, wf):
    req = urllib.request.Request(api + '/prompt', json.dumps({'prompt': wf, 'client_id': 'mft-style-v1'}).encode(),
                                 {'Content-Type': 'application/json'})
    pid = json.load(urllib.request.urlopen(req, timeout=60))['prompt_id']
    while True:
        h = json.load(urllib.request.urlopen(f'{api}/history/{pid}', timeout=60))
        if pid in h:
            if h[pid].get('status', {}).get('status_str') == 'error':
                raise RuntimeError(json.dumps(h[pid]['status'])[:1000])
            imgs = [i for o in h[pid]['outputs'].values() for i in o.get('images', [])]
            if imgs:
                return imgs[0]
        time.sleep(2)


def main():
    pre = argparse.ArgumentParser(add_help=False)
    pre.add_argument('--style', default='v1', choices=sorted(STYLES))
    style = pre.parse_known_args()[0].style
    config, cfg, frozen_wf = load_frozen(style)
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter, parents=[pre])
    ap.add_argument('--mode', required=True, choices=sorted(cfg['modes']))
    ap.add_argument('--elements', default='all', help=f"comma list or all: {','.join(cfg['elements'])}")
    ap.add_argument('--types', default='all', help=f"comma list or all: {','.join(cfg['types'])}")
    ap.add_argument('--seeds', default=str(cfg['sampler']['default_seed']), help='comma list of integer seeds')
    ap.add_argument('--out', required=True, help='folder for the images and manifest.json')
    ap.add_argument('--api', default=comfy_url())
    a = ap.parse_args()

    pick = lambda s, allv: list(allv) if s == 'all' else s.split(',')
    elements, types = pick(a.elements, cfg['elements']), pick(a.types, cfg['types'])
    seeds = [int(s) for s in a.seeds.split(',')]
    for v, allv in [(elements, cfg['elements']), (types, cfg['types'])]:
        bad = [x for x in v if x not in allv]
        if bad:
            sys.exit(f'Unknown: {bad}')

    extra = [r for k, v in cfg.get('type_references', {}).items() if k != 'about' for r in v]
    for ref in cfg['references'] + extra:
        upload_ref(a.api, os.path.join(ROOT, ref['repo_path']), ref['file'])

    os.makedirs(a.out, exist_ok=True)
    manifest = {'style': cfg['style'], 'config_sha256': sha256(config), 'workflow_sha256': cfg['workflow']['sha256'],
                'mode': a.mode, 'started': time.strftime('%Y-%m-%dT%H:%M:%S'), 'images': []}
    for typ in types:
        for el in elements:
            for seed in seeds:
                pos, neg = prompts(cfg, typ, el, a.mode)
                wf = copy.deepcopy(frozen_wf)  # only these four inputs ever change
                wf['6']['inputs']['text'], wf['7']['inputs']['text'] = pos, neg
                wf['3']['inputs']['seed'] = seed
                apply_type_refs(wf, cfg, typ)  # no-op unless the style has per-type references
                apply_type_ipadapter(wf, cfg, typ)  # no-op unless the style has per-type IP-Adapter settings
                name = f'{typ}_{el}_s{seed}'
                wf['9']['inputs']['filename_prefix'] = f'monster-fusion/style-{style}-{a.mode}/{name}'
                t = time.time()
                img = queue_and_wait(a.api, wf)
                q = urllib.parse.urlencode({'filename': img['filename'], 'subfolder': img['subfolder'], 'type': img['type']})
                dst = os.path.join(a.out, name + '.png')
                with open(dst, 'wb') as f:
                    f.write(urllib.request.urlopen(f'{a.api}/view?{q}', timeout=120).read())
                manifest['images'].append({'file': name + '.png', 'type': typ, 'element': el, 'seed': seed,
                                           'comfy_output': f"{img['subfolder']}/{img['filename']}",
                                           'positive': pos, 'negative': neg, 'sha256': sha256(dst),
                                           'ipadapter_refs': [r['file'] for r in type_refs(cfg, typ)]})
                print(f'{name}: {time.time() - t:.0f}s', flush=True)
    with open(os.path.join(a.out, 'manifest.json'), 'w', encoding='utf8') as f:
        json.dump(manifest, f, indent=1)


if __name__ == '__main__':
    main()
