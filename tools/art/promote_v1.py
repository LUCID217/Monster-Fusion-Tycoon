"""Brief 032: promote the whole provisional catalogue to final (v1, approved by Eugene 2026-12-05).

  <ComfyUI venv python> tools/art/promote_v1.py          copy, INDEX rows, brief 009 ticks (idempotent)
  <ComfyUI venv python> tools/art/promote_v1.py --check  count only, change nothing

1. Creatures: _final_art/_provisional/creatures/<body>/<code>.png + <code>_raw.png -> _final_art/creatures/<body>/
   for Pouncer, Crawler, Construct and the hybrids. Beast is already final: its old provisional duplicates are
   ignored, and so is Avian (never provisional). Archived folders and *_pre0xx files are skipped.
2. Swaps: every _final_art/_provisional/swaps/<body>/ pair -> _final_art/swaps/<body>/.
3. _final_art/creatures/INDEX.md gets a row per promoted creature (from the brief 015 run state).
4. brief 009: every unticked item is ticked with the v1 approval line.
Afterwards rebuild gallery.png (build_final_gallery.py) and the art pack (build_creature_art.py).
"""
import json, os, re, shutil, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
FINAL = os.path.join(ROOT, '_final_art')
PROV = os.path.join(FINAL, '_provisional')
STATE = os.path.join(ROOT, 'output', 'monster-fusion', 'brief015', 'state.json')
INDEX = os.path.join(FINAL, 'creatures', 'INDEX.md')
BRIEF009 = os.path.join(ROOT, '_briefs', '009-creature-redesign.md')
PROMOTE_BODIES = ('pouncer', 'crawler', 'construct', 'hybrid')
DATE = '2026-12-05'
TICK_LINE = f'    - Approved (v1, {DATE}, Eugene): provisional set accepted; fixes via brief 030 markup'
SKIP = re.compile(r'_pre0\d\d|archive', re.I)
ITEM = re.compile(r'^- \[( |x)\] \*\*(\d+)\. `([a-z_]+)`\*\* (.*)$')


def pairs(folder):
    """<code> for every <code>.png that has a <code>_raw.png beside it."""
    if not os.path.isdir(folder):
        return []
    names = set(os.listdir(folder))
    return sorted(n[:-4] for n in names if n.endswith('.png') and not n.endswith('_raw.png')
                  and not SKIP.search(n) and n[:-4] + '_raw.png' in names)


def copy_pairs(src, dst, codes, dry):
    new = 0
    for c in codes:
        for suf in ('.png', '_raw.png'):
            s, d = os.path.join(src, c + suf), os.path.join(dst, c + suf)
            if os.path.isfile(d) and open(s, 'rb').read() == open(d, 'rb').read():
                continue
            new += 1
            if not dry:
                os.makedirs(dst, exist_ok=True)
                shutil.copyfile(s, d)
    return new


def titles():
    out = {}
    for line in open(BRIEF009, encoding='utf8'):
        m = ITEM.match(line.rstrip('\n'))
        if m:
            out[m.group(3)] = m.group(4)
    return out


def rel(p):
    return os.path.relpath(p, ROOT).replace('\\', '/')


def index_row(code, body, rec, title):
    pf = rec['prompt_file']
    rev = re.search(r'_(r\d\d)\.json$', pf).group(1)
    seed, den = 1111, rec.get('denoise')
    m = os.path.join(ROOT, rec['style_run'], 'manifest.json')
    if os.path.isfile(m):
        sp = json.load(open(m, encoding='utf8')).get('style_pass', {})
        seed, den = sp.get('seed', seed), sp.get('denoise', den)
    note = '; '.join(f for f in rec.get('flags', []) if f)
    how = f'v1 {DATE} (auto-pick brief 015{", " + note if note else ""})'
    return (f'| `{code}` | {title} | {how} | `{pf}` (design and style {rev}) | {rec["pick"]} ({rev}) | '
            f'{seed}, {den:.2f} ({rev} style) | `_final_art/creatures/{body}/{code}.png` |')


def update_index(promoted, st, dry):
    text = open(INDEX, encoding='utf8').read()
    have = set(re.findall(r'^\| `([a-z_]+)` \|', text, re.M))
    t = titles()
    rows = [index_row(c, b, st['creatures'][c], t.get(c, c)) for b, c in promoted if c not in have]
    if rows and not dry:
        open(INDEX, 'w', encoding='utf8').write(text.rstrip('\n') + '\n' + '\n'.join(rows) + '\n')
    return len(rows)


def tick_009(dry):
    lines = open(BRIEF009, encoding='utf8').read().split('\n')
    out, n = [], 0
    for line in lines:
        m = ITEM.match(line)
        if m and m.group(1) == ' ':
            out.append(line.replace('- [ ]', '- [x]', 1))
            out.append(TICK_LINE)
            n += 1
        else:
            out.append(line)
    if n and not dry:
        open(BRIEF009, 'w', encoding='utf8').write('\n'.join(out))
    ticked = sum(1 for l in out if ITEM.match(l) and ITEM.match(l).group(1) == 'x')
    return n, ticked, sum(1 for l in out if ITEM.match(l))


def main(dry):
    st = json.load(open(STATE, encoding='utf8'))
    promoted, files = [], 0
    for body in PROMOTE_BODIES:
        codes = pairs(os.path.join(PROV, 'creatures', body))
        missing = [c for c in codes if c not in st['creatures']]
        if missing:
            raise SystemExit(f'{body}: not in the run state: {missing}')
        files += copy_pairs(os.path.join(PROV, 'creatures', body), os.path.join(FINAL, 'creatures', body), codes, dry)
        promoted += [(body, c) for c in codes]
    swaps, sfiles = 0, 0
    for body in sorted(os.listdir(os.path.join(PROV, 'swaps'))):
        codes = pairs(os.path.join(PROV, 'swaps', body))
        sfiles += copy_pairs(os.path.join(PROV, 'swaps', body), os.path.join(FINAL, 'swaps', body), codes, dry)
        swaps += len(codes)
        print(f'swaps/{body}: {len(codes)}')
    rows = update_index(promoted, st, dry)
    new_ticks, ticked, items = tick_009(dry)
    by_body = {b: sum(1 for x, _ in promoted if x == b) for b in PROMOTE_BODIES}
    print(f'creatures promoted: {len(promoted)} {by_body} ({files} files copied)')
    print(f'swaps promoted: {swaps} ({sfiles} files copied)')
    print(f'INDEX rows added: {rows}')
    print(f'brief 009: {new_ticks} newly ticked, {ticked}/{items} ticked')
    print('(dry run: nothing written)' if dry else 'done')


if __name__ == '__main__':
    main('--check' in sys.argv)
