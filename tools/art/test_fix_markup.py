"""Brief 030 self-test for tools/art/fix_from_markup.py: the script draws its own red circle.

  <ComfyUI venv python> tools/art/test_fix_markup.py prepare   markups + the test fix file (status "test")
  <ComfyUI venv python> tools/art/test_fix_markup.py dry       dry-run masks: whole image, cropped+scaled, open stroke
  <ComfyUI venv python> tools/art/test_fix_markup.py apply <seed> <sandbox dir>   --apply in a copy, never the real art

The test creature is hybrid_pouncer_crawler_trickster (V1_KNOWN_ISSUES: "no scorpion tail"). The fix file's prompt
and negative are copied verbatim from that creature's own prompt file style_pass: code writes no prompt text.
"""
import json, os, shutil, subprocess, sys

from PIL import Image, ImageDraw

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
CODE, FIX = 'hybrid_pouncer_crawler_trickster', 'f00'
PROMPT_FILE = f'_prompts/hybrid/{CODE}/{CODE}_r02.json'
SRC = os.path.join(ROOT, '_final_art', 'creatures', 'hybrid', f'{CODE}.png')
MARKUP = os.path.join(ROOT, '_fixes', 'markup')
ELLIPSE = (15, 290, 315, 710)  # around the tail, with room above for a curled scorpion tail
PY = sys.executable
TOOL = os.path.join(ROOT, 'tools', 'art', 'fix_from_markup.py')


def on_white(im):
    bg = Image.new('RGBA', im.size, (255, 255, 255, 255))
    bg.alpha_composite(im.convert('RGBA'))
    return bg.convert('RGB')


def prepare():
    os.makedirs(MARKUP, exist_ok=True)
    im = on_white(Image.open(SRC))
    full = im.copy()
    ImageDraw.Draw(full).ellipse(ELLIPSE, outline=(255, 0, 0), width=8)
    full.save(os.path.join(MARKUP, f'{CODE}_{FIX}.png'))
    # Eugene might crop and his editor might resize: a crop of the left 60%, scaled to 70%.
    crop = full.crop((0, 150, 620, 900))
    crop.resize((int(crop.width * 0.7), int(crop.height * 0.7)), Image.LANCZOS).save(os.path.join(MARKUP, f'{CODE}_{FIX}_crop.png'))
    # An unclosed loop: only three quarters of the ellipse.
    arc = im.copy()
    ImageDraw.Draw(arc).arc(ELLIPSE, start=20, end=290, fill=(255, 0, 0), width=8)
    arc.save(os.path.join(MARKUP, f'{CODE}_{FIX}_open.png'))
    pf = json.load(open(os.path.join(ROOT, PROMPT_FILE), encoding='utf8'))
    fix = {'code': CODE, 'fix': FIX, 'status': 'test', 'author': 'code self-test (brief 030)',
           'markup_image': f'_fixes/markup/{CODE}_{FIX}.png',
           'prompt': pf['style_pass']['positive'], 'negative': pf['style_pass']['negative'],
           'prompt_source': f'{PROMPT_FILE} style_pass, copied verbatim (no new wording)',
           'denoise': 0.75, 'grow_px': 24, 'seeds': [2222, 3333, 4444, 8888],
           'notes': 'Self-test of the markup loop on the known issue "no scorpion tail". Not a real fix request.'}
    for name, markup in (('', fix['markup_image']), ('_crop', f'_fixes/markup/{CODE}_{FIX}_crop.png'),
                         ('_open', f'_fixes/markup/{CODE}_{FIX}_open.png')):
        f = dict(fix, markup_image=markup)
        path = os.path.join(ROOT, '_fixes', 'test', f'{CODE}_{FIX}{name}.json') if name else os.path.join(ROOT, '_fixes', f'{CODE}_{FIX}.json')
        os.makedirs(os.path.dirname(path), exist_ok=True)
        json.dump(f, open(path, 'w', encoding='utf8', newline='\n'), indent=1, ensure_ascii=False)
        print('wrote', os.path.relpath(path, ROOT))


def dry():
    for f in (f'_fixes/{CODE}_{FIX}.json', f'_fixes/test/{CODE}_{FIX}_crop.json', f'_fixes/test/{CODE}_{FIX}_open.json'):
        print(f'--- {f}')
        r = subprocess.run([PY, TOOL, f, '--dry-run'], cwd=ROOT, capture_output=True, text=True)
        print(r.stdout + r.stderr)
        mask = os.path.join(ROOT, '_final_art', '_provisional', 'fixes', f'{CODE}_{FIX}_mask.png')
        suffix = os.path.basename(f)[len(CODE) + 4:-5]
        if suffix and os.path.isfile(mask):
            shutil.copyfile(mask, mask.replace('_mask.png', '_mask' + suffix + '.png'))


def apply(seed, sandbox):
    """Copy this creature (final image + swaps) and its fix options into a sandbox and --apply there."""
    if os.path.exists(sandbox):
        sys.exit(f'{sandbox} exists: give a new folder')
    real = os.path.join(ROOT, '_final_art')
    for sub, names in (('creatures/hybrid', [CODE]), ('swaps/hybrid', [f'{CODE}_{e}' for e in ('stone', 'frost', 'tide', 'grove')])):
        os.makedirs(os.path.join(sandbox, sub))
        for n in names:
            for s in ('.png', '_raw.png'):
                shutil.copyfile(os.path.join(real, sub, n + s), os.path.join(sandbox, sub, n + s))
    os.makedirs(os.path.join(sandbox, '_provisional', 'fixes'))
    for s in ('.png', '_raw.png'):
        shutil.copyfile(os.path.join(real, '_provisional', 'fixes', f'{CODE}_{FIX}_{seed}{s}'),
                        os.path.join(sandbox, '_provisional', 'fixes', f'{CODE}_{FIX}_{seed}{s}'))
    r = subprocess.run([PY, TOOL, '--apply', CODE, FIX, str(seed)], cwd=ROOT, capture_output=True, text=True,
                       env=dict(os.environ, MFT_ART_ROOT=sandbox))
    print(r.stdout + r.stderr)
    for d, _, files in os.walk(sandbox):
        for f in sorted(files):
            print(os.path.relpath(os.path.join(d, f), sandbox))


if __name__ == '__main__':
    cmd = sys.argv[1]
    if cmd == 'prepare':
        prepare()
    elif cmd == 'dry':
        dry()
    elif cmd == 'apply':
        apply(int(sys.argv[2]), sys.argv[3])
