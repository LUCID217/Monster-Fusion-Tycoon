"""Approved-style concept batch on a local ComfyUI: every element x type x seed, resumable.

Each type runs on its approved style (approvals 2026-12-02): Beast/Avian/Crawler/Construct on v1,
Wyrm on v1.2-G (concept art only). The runner refuses a type whose style config doesn't approve it.
Prompts, weights, references and workflow come from the frozen configs through comfy_style_v1.py's
own functions; this script chooses only seeds, elements, types and the mode.

  python tools/art/comfy_concept_batch.py --out "<Claude outputs>/mft-concepts-2026-12-02" [--dry-run]

Layout: <out>/<element>/<type>/<type>_<element>_s<seed>.png, a manifest.json in each <element>/<type>/
folder and one for the whole batch at <out>/manifest.json (every prompt, negative, seed, style, config
and image hash, so any image can be regenerated exactly). The batch manifest is rewritten after every
image: a rerun skips images already done (file present, hash matches) and retries failed ones.
A failed image is logged (manifest 'failures' + batch.log) and the batch carries on.
Ends by writing <out>/summary.md (counts, failures, runtime). Standard library only.
"""
from comfy_url import comfy_url  # noqa: E402
import argparse, copy, json, os, sys, time, urllib.parse, urllib.request

sys.path.insert(0, os.path.dirname(__file__))
import comfy_style_v1 as cs  # noqa: E402

STYLE_FOR_TYPE = {'beast': 'v1', 'avian': 'v1', 'crawler': 'v1', 'construct': 'v1', 'wyrm': 'v1_2_g'}
ELEMENTS = ['ember', 'stone', 'frost', 'tide', 'grove']
TYPES = ['beast', 'avian', 'crawler', 'construct', 'wyrm']
# Fixed seed list, recorded in every manifest. 1111/2222/3333 match the earlier style tests.
SEEDS = [1111, 2222, 3333, 4444, 5555, 6666, 7777, 8888, 9999, 10101]
SECONDS_PER_IMAGE = 19  # measured: v1.2-G sprite runs on this machine, 2026-12-02 (18-21 s each)
IMAGE_TIMEOUT = 600


def approved_for(cfg, typ):
    a = cfg.get('approved')
    return bool(a) and typ in a.get('scope', {}).get('types', [typ])


def queue_and_wait(api, wf, timeout):
    """Like comfy_style_v1.queue_and_wait, plus a deadline so a stuck job can't stall the batch."""
    req = urllib.request.Request(api + '/prompt', json.dumps({'prompt': wf, 'client_id': 'mft-concept-batch'}).encode(),
                                 {'Content-Type': 'application/json'})
    pid = json.load(urllib.request.urlopen(req, timeout=60))['prompt_id']
    deadline = time.time() + timeout
    while time.time() < deadline:
        h = json.load(urllib.request.urlopen(f'{api}/history/{pid}', timeout=60))
        if pid in h:
            if h[pid].get('status', {}).get('status_str') == 'error':
                raise RuntimeError(json.dumps(h[pid]['status'])[:1000])
            imgs = [i for o in h[pid]['outputs'].values() for i in o.get('images', [])]
            if imgs:
                return imgs[0]
            if h[pid].get('status', {}).get('completed'):
                raise RuntimeError('job finished with no image output')
        time.sleep(2)
    urllib.request.urlopen(urllib.request.Request(api + '/interrupt', b'', method='POST'), timeout=30).read()
    raise TimeoutError(f'no image after {timeout}s (job interrupted)')


def write_json(path, data):
    tmp = path + '.tmp'
    with open(tmp, 'w', encoding='utf8') as f:
        json.dump(data, f, indent=1, ensure_ascii=False)
    os.replace(tmp, path)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--out', required=True)
    ap.add_argument('--mode', default='sprite', choices=['sprite', 'concept'])
    ap.add_argument('--api', default=comfy_url())
    ap.add_argument('--dry-run', action='store_true', help='list the jobs and the runtime estimate, generate nothing')
    a = ap.parse_args()

    styles = {}
    for typ in TYPES:
        s = STYLE_FOR_TYPE[typ]
        if s not in styles:
            styles[s] = cs.load_frozen(s)  # exits if the workflow or any reference changed
        if not approved_for(styles[s][1], typ):
            sys.exit(f'{typ}: style {s} is not approved for this type')

    jobs = [(el, typ, seed) for el in ELEMENTS for typ in TYPES for seed in SEEDS]
    os.makedirs(a.out, exist_ok=True)
    mpath, log_path = os.path.join(a.out, 'manifest.json'), os.path.join(a.out, 'batch.log')
    m = json.load(open(mpath, encoding='utf8')) if os.path.exists(mpath) else {
        'batch': os.path.basename(os.path.normpath(a.out)), 'mode': a.mode, 'elements': ELEMENTS, 'types': TYPES,
        'seeds': SEEDS, 'style_for_type': STYLE_FOR_TYPE, 'runs': [], 'images': {}, 'failures': {}}
    if m['mode'] != a.mode or m['seeds'] != SEEDS:
        sys.exit('This folder holds a batch with a different mode or seed list; use a new --out.')
    m['styles'] = {s: {'config': os.path.relpath(c, cs.ROOT).replace(os.sep, '/'), 'config_sha256': cs.sha256(c),
                       'style': cfg['style'], 'workflow_sha256': cfg['workflow']['sha256']}
                   for s, (c, cfg, _) in styles.items()}

    def done(el, typ, seed):
        e = m['images'].get(f'{typ}_{el}_s{seed}')
        p = e and os.path.join(a.out, e['path'])
        return bool(e) and os.path.exists(p) and cs.sha256(p) == e['sha256']

    todo = [j for j in jobs if not done(*j)]
    est = len(todo) * SECONDS_PER_IMAGE
    print(f'{len(jobs)} images, {len(jobs) - len(todo)} already done, {len(todo)} to run. '
          f'Estimate ~{est / 60:.0f} min at ~{SECONDS_PER_IMAGE}s each (+ ~1 min model load).', flush=True)
    if a.dry_run:
        return

    for c, cfg, _ in styles.values():
        extra = [r for k, v in cfg.get('type_references', {}).items() if k != 'about' for r in v]
        for ref in cfg['references'] + extra:
            cs.upload_ref(a.api, os.path.join(cs.ROOT, ref['repo_path']), ref['file'])

    run = {'started': time.strftime('%Y-%m-%dT%H:%M:%S'), 'to_run': len(todo), 'ok': 0, 'failed': 0}
    m['runs'].append(run)
    t0 = time.time()
    log = open(log_path, 'a', encoding='utf8')
    say = lambda s: (print(s, flush=True), log.write(s + '\n'), log.flush())
    say(f"--- run started {run['started']}: {len(todo)} to run")
    for i, (el, typ, seed) in enumerate(todo, 1):
        s = STYLE_FOR_TYPE[typ]
        config, cfg, frozen_wf = styles[s]
        name = f'{typ}_{el}_s{seed}'
        t = time.time()
        try:
            pos, neg = cs.prompts(cfg, typ, el, a.mode)
            wf = copy.deepcopy(frozen_wf)  # only prompts, seed and filename prefix change (+ the style's per-type IP-Adapter)
            wf['6']['inputs']['text'], wf['7']['inputs']['text'] = pos, neg
            wf['3']['inputs']['seed'] = seed
            cs.apply_type_refs(wf, cfg, typ)
            cs.apply_type_ipadapter(wf, cfg, typ)
            wf['9']['inputs']['filename_prefix'] = f"monster-fusion/{m['batch']}/{el}/{typ}/{name}"
            img = queue_and_wait(a.api, wf, IMAGE_TIMEOUT)
            q = urllib.parse.urlencode({'filename': img['filename'], 'subfolder': img['subfolder'], 'type': img['type']})
            rel = f'{el}/{typ}/{name}.png'
            dst = os.path.join(a.out, *rel.split('/'))
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            data = urllib.request.urlopen(f'{a.api}/view?{q}', timeout=120).read()
            with open(dst + '.tmp', 'wb') as f:
                f.write(data)
            os.replace(dst + '.tmp', dst)
            m['images'][name] = {'path': rel, 'type': typ, 'element': el, 'seed': seed, 'style': cfg['style'],
                                 'style_key': s, 'config_sha256': m['styles'][s]['config_sha256'],
                                 'workflow_sha256': cfg['workflow']['sha256'], 'mode': a.mode,
                                 'positive': pos, 'negative': neg,
                                 'ipadapter_refs': [r['file'] for r in cs.type_refs(cfg, typ)],
                                 'ipadapter_override': cfg.get('type_ipadapter', {}).get(typ),
                                 'comfy_output': f"{img['subfolder']}/{img['filename']}",
                                 'sha256': cs.sha256(dst), 'seconds': round(time.time() - t, 1),
                                 'made': time.strftime('%Y-%m-%dT%H:%M:%S')}
            m['failures'].pop(name, None)
            run['ok'] += 1
            say(f'[{i}/{len(todo)}] {name} ({s}): {time.time() - t:.0f}s')
        except Exception as ex:  # skip and log; the batch carries on
            m['failures'][name] = {'element': el, 'type': typ, 'seed': seed, 'style_key': s,
                                   'error': f'{type(ex).__name__}: {ex}'[:1000], 'at': time.strftime('%Y-%m-%dT%H:%M:%S')}
            run['failed'] += 1
            say(f'[{i}/{len(todo)}] {name} ({s}): FAILED {type(ex).__name__}: {str(ex)[:200]}')
        run['seconds'] = round(time.time() - t0)
        write_json(mpath, m)

    run['finished'] = time.strftime('%Y-%m-%dT%H:%M:%S')
    write_json(mpath, m)
    for el in ELEMENTS:  # per-folder manifests: same records, just that element x type
        for typ in TYPES:
            d = os.path.join(a.out, el, typ)
            os.makedirs(d, exist_ok=True)
            recs = [dict(v, file=os.path.basename(v['path'])) for v in m['images'].values()
                    if v['element'] == el and v['type'] == typ]
            write_json(os.path.join(d, 'manifest.json'), {
                'batch': m['batch'], 'element': el, 'type': typ, 'mode': m['mode'], 'seeds': SEEDS,
                'style': m['styles'][STYLE_FOR_TYPE[typ]], 'images': sorted(recs, key=lambda r: r['seed']),
                'failures': [v for v in m['failures'].values() if v['element'] == el and v['type'] == typ]})
    write_summary(a.out, m, jobs)
    say(f"--- run finished {run['finished']}: {run['ok']} ok, {run['failed']} failed, {run['seconds'] / 60:.1f} min")


def write_summary(out, m, jobs):
    ok = sum(1 for el, typ, s in jobs if f'{typ}_{el}_s{s}' in m['images'])
    secs = [v['seconds'] for v in m['images'].values()]
    lines = [f"# {m['batch']}: summary", '',
             f"- Mode: {m['mode']}. Seeds: {', '.join(map(str, m['seeds']))}.",
             f"- Styles: " + '; '.join(f"{t} = {m['styles'][s]['style']}" for t, s in m['style_for_type'].items()) + '.',
             f'- Images: {ok}/{len(jobs)} made, {len(m["failures"])} failed.',
             f"- Runtime: {sum(r.get('seconds', 0) for r in m['runs']) / 60:.1f} min over {len(m['runs'])} run(s); "
             f"{(sum(secs) / len(secs) if secs else 0):.1f}s per image on average.", '',
             '| element | ' + ' | '.join(m['types']) + ' |', '|---|' + '---|' * len(m['types'])]
    for el in m['elements']:
        lines.append(f'| {el} | ' + ' | '.join(
            str(sum(1 for s in m['seeds'] if f'{t}_{el}_s{s}' in m['images'])) + f"/{len(m['seeds'])}"
            for t in m['types']) + ' |')
    lines += ['', '## Failures', ''] + ([f"- {k}: {v['error']}" for k, v in sorted(m['failures'].items())] or ['None.'])
    with open(os.path.join(out, 'summary.md'), 'w', encoding='utf8') as f:
        f.write('\n'.join(lines) + '\n')


if __name__ == '__main__':
    main()
