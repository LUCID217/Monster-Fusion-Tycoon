"""Run the MFT style v2 CANDIDATE (brief 009, one monster at a time) on a local ComfyUI.

v2 is v1's model, workflow, IP-Adapter and sampler settings with a per-monster subject
(configs/mft_style_v2_monsters.json, from the brief's Prompt lines), the multi-tone colour
wording and one fixed neutral pose. It is NOT approved: see configs/mft_style_v2.json.

  python tools/art/comfy_style_v2.py --monster avian_brute_baby --out <dir>
  python tools/art/comfy_style_v2.py --monster avian_brute_baby --seeds 7001,7002 --out <dir>

A run may choose only the monster, seeds and (for a re-colour test) the element. The runner
refuses to start if the workflow or any reference image has changed (sha256 check).
Writes each image plus manifest.json (every prompt, negative, seed and hash) to --out.
Standard library only; needs ComfyUI running with the models named in the config.
"""
import argparse, copy, json, os, sys, time, urllib.parse, urllib.request

sys.path.insert(0, os.path.dirname(__file__))
from comfy_style_v1 import ROOT, sha256, upload_ref, queue_and_wait  # noqa: E402

CONFIG = os.path.join(ROOT, 'configs', 'mft_style_v2.json')


def load():
    cfg = json.load(open(CONFIG, encoding='utf8'))
    wf_path = os.path.join(ROOT, cfg['workflow']['path'])
    if sha256(wf_path) != cfg['workflow']['sha256']:
        sys.exit(f'Workflow changed: {wf_path}. v2 uses v1\'s workflow unchanged.')
    refs = cfg['references'] + [r for v in cfg['type_references'].values() for r in v]
    for ref in refs:
        if sha256(os.path.join(ROOT, ref['repo_path'])) != ref['sha256']:
            sys.exit(f"Reference changed: {ref['repo_path']}.")
    mons = json.load(open(os.path.join(ROOT, cfg['monsters_file']), encoding='utf8'))['monsters']
    return cfg, json.load(open(wf_path, encoding='utf8')), mons


def prompts(cfg, mon, element):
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


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--monster', required=True, help='a code from the brief, e.g. avian_brute_baby')
    ap.add_argument('--element', help='override the colour (default: the monster\'s own; babies/kids/hybrids are Ember)')
    ap.add_argument('--seeds', help='comma list (default 1111..6666)')
    ap.add_argument('--out', required=True)
    ap.add_argument('--api', default='http://127.0.0.1:8188')
    a = ap.parse_args()

    cfg, frozen_wf, mons = load()
    if a.monster not in mons:
        sys.exit(f'Unknown monster: {a.monster}')
    mon = mons[a.monster]
    element = a.element or mon['element']
    seeds = [int(s) for s in a.seeds.split(',')] if a.seeds else cfg['default_seeds']
    refs = [r for b in mon['bodies'] for r in cfg['type_references'][b]]
    for ref in refs:
        upload_ref(a.api, os.path.join(ROOT, ref['repo_path']), ref['file'])

    os.makedirs(a.out, exist_ok=True)
    pos, neg = prompts(cfg, mon, element)
    manifest = {'style': cfg['style'], 'status': cfg['status'], 'config_sha256': sha256(CONFIG),
                'workflow_sha256': cfg['workflow']['sha256'], 'monster': a.monster, 'title': mon['title'],
                'element': element, 'positive': pos, 'negative': neg,
                'ipadapter_refs': [r['file'] for r in refs],
                'started': time.strftime('%Y-%m-%dT%H:%M:%S'), 'images': []}
    for seed in seeds:
        wf = copy.deepcopy(frozen_wf)
        wf['6']['inputs']['text'], wf['7']['inputs']['text'] = pos, neg
        wf['3']['inputs']['seed'] = seed
        set_refs(wf, cfg, refs)
        name = f'{a.monster}_{element}_s{seed}'
        wf['9']['inputs']['filename_prefix'] = f'monster-fusion/style-v2/{name}'
        t = time.time()
        img = queue_and_wait(a.api, wf)
        q = urllib.parse.urlencode({'filename': img['filename'], 'subfolder': img['subfolder'], 'type': img['type']})
        dst = os.path.join(a.out, name + '.png')
        with open(dst, 'wb') as f:
            f.write(urllib.request.urlopen(f'{a.api}/view?{q}', timeout=120).read())
        manifest['images'].append({'file': name + '.png', 'seed': seed, 'sha256': sha256(dst),
                                   'comfy_output': f"{img['subfolder']}/{img['filename']}"})
        print(f'{name}: {time.time() - t:.0f}s', flush=True)
    with open(os.path.join(a.out, 'manifest.json'), 'w', encoding='utf8') as f:
        json.dump(manifest, f, indent=1)


if __name__ == '__main__':
    main()
