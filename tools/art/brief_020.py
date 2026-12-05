"""Brief 020: approve the wombat (Beast complete). The outline-trim switch lives in outline.py /
comfy_style_v2.py; this script only does the approval.

  <ComfyUI venv python> tools/art/brief_020.py
"""
import json, os, re, shutil, subprocess, sys

sys.path.insert(0, os.path.dirname(__file__))
from brief_017 import BRIEF009, FINAL_INDEX, FINAL_BEAST, PROV_BEAST, ROOT, TODAY, rel  # noqa: E402

CODE = 'beast_tender_stone_teen'
PF = f'_prompts/beast/{CODE}/{CODE}_r02.json'
WHISKER_MANIFEST = os.path.join(ROOT, 'output', 'monster-fusion', 'brief019', 'wombat', 'manifest.json')


def main():
    for suffix in ('.png', '_raw.png'):
        shutil.copyfile(os.path.join(PROV_BEAST, CODE + suffix), os.path.join(FINAL_BEAST, CODE + suffix))
    m = json.load(open(WHISKER_MANIFEST, encoding='utf8'))
    pf = json.load(open(os.path.join(ROOT, PF), encoding='utf8'))
    sp = pf['style_pass']
    side = {'code': CODE, 'brief': '019 (approved in brief 020)',
            'note': f'{CODE}_raw.png has no whiskers: they are drawn after the outline. To rebuild {CODE}.png: '
                    'add_outline(raw, px, colour, trim_px) from tools/art/outline.py, then draw these whiskers '
                    '(tools/art/brief_019.py draw_whiskers). The raw is already trimmed and inpainted.',
            'outline': {'px': 14, 'colour': '#2A2238', 'trim_px': m['trim']['trim_px'], 'trim_keep_px': m['trim']['trim_keep_px']},
            'whiskers': m['whiskers'], 'nose_centre': m['inpaint']['nose_centre'],
            'inpaint': m['inpaint'], 'source_manifest': rel(WHISKER_MANIFEST)}
    json.dump(side, open(os.path.join(FINAL_BEAST, CODE + '_whiskers.json'), 'w', encoding='utf8'), indent=1)

    lines = open(BRIEF009, encoding='utf8').read().split('\n')
    i = next(n for n, l in enumerate(lines) if f'`{CODE}`**' in l)
    title = re.match(r'- \[( |x)\] \*\*\d+\. `[a-z_]+`\*\* (.*)$', lines[i]).group(2)
    if lines[i].startswith('- [ ]'):
        lines[i] = lines[i].replace('- [ ]', '- [x]', 1)
        lines.insert(i + 1, f'    - Approved: {TODAY} · design r02 seed 3333 · style r02 seed {sp["seed"]} denoise '
                            f'{float(sp["denoise"]):.2f} · whiskers code-drawn after the outline (brief 019, settings in '
                            f'{CODE}_whiskers.json) · _final_art/creatures/beast/{CODE}.png')
        open(BRIEF009, 'w', encoding='utf8', newline='\n').write('\n'.join(lines))
    idx = open(FINAL_INDEX, encoding='utf8').read().rstrip('\n').split('\n')
    if not any(l.startswith(f'| `{CODE}`') for l in idx):
        idx.append(f'| `{CODE}` | {title} | {TODAY} | `{PF}` (design and style r02; whiskers brief 019) | 3333 (r02) | '
                   f'{sp["seed"]}, {float(sp["denoise"]):.2f} (r02 style) + code whiskers | `_final_art/creatures/beast/{CODE}.png` |')
        open(FINAL_INDEX, 'w', encoding='utf8', newline='\n').write('\n'.join(idx) + '\n')
    subprocess.run([sys.executable, os.path.join(ROOT, 'tools', 'art', 'build_final_gallery.py')], check=True)
    beast = sum(1 for l in lines if l.startswith('- [x]') and '`beast_' in l)
    print(f'beast ticked {beast}/35; brief 009 ticked {sum(1 for l in lines if l.startswith("- [x] **"))}')


if __name__ == '__main__':
    main()
