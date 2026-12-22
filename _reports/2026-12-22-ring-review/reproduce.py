"""Rebuild the approved offline experiment from the pinned release bundle.

Python 3.9+, Git and (with --test) Node 20+. Writes only in a new folder in out/.
No requests to service providers. Never applies the review diff to js/ or dist/.
"""
import argparse
import base64
from hashlib import sha256
import json
from pathlib import Path
import re
import shutil
import subprocess
import tempfile

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
DIST = ROOT / 'dist'
BASE_HASH = '0d84dc63b155f7cc6186b791d6ff015bb24eeb92289e92b8af653e5741a14d9c'
GAME_HASH = '9985ea334a58671e03c63f337b0a46957578bcef300f92acca5a0a1a50bd4817'
MAP = '<script type="importmap">'
ORDER = json.loads((HERE / 'order.json').read_text(encoding='utf8'))
CSP = ("default-src 'none'; script-src 'unsafe-inline' data: blob:; img-src data: blob:; "
       "style-src 'unsafe-inline'; font-src data:; media-src data: blob:; connect-src 'none'; "
       "form-action 'none'; base-uri 'none'")


def encode(data):
    return base64.b64encode(data).decode('ascii')


def read(path):
    return path.read_text(encoding='utf8')


def image(path):
    mime = 'image/webp' if path.suffix == '.webp' else 'font/woff2'
    return 'data:' + mime + ';base64,' + encode(path.read_bytes())


def inline(text):
    def replace(match):
        path = DIST / match[1]
        # The offline draw path uses the finished art. Unused legacy layer URLs stay inert.
        if path.name.startswith(("body-", "marks-", "design-")):
            return match[0]
        return image(path) if path.is_file() else match[0]
    return re.sub(r'(assets/[\w/.-]+\.(?:webp|woff2))\?v=[\w-]+', replace, text)


def emit_modules(source, dest):
    dest.mkdir()
    for f in source.glob('*.js'):
        # Same local-only imports used by the two simulation runs.
        body = re.sub(r"from '([a-z_]+)'", r"from './\1.mjs'", read(f))
        (dest / (f.stem + '.mjs')).write_bytes(body.encode())


def build(folder):
    text = read(DIST / 'monster-fusion-tycoon.html')
    if sha256(text.encode()).hexdigest() != BASE_HASH:
        raise SystemExit('Wrong input bundle. Check out the review branch based on 60e88ac.')
    page, rest = text.split(MAP, 1)
    modules = json.loads(rest.split('</script>', 1)[0])['imports']
    baseline, sandbox = folder / 'release', folder / 'review'
    baseline.mkdir()
    for name, uri in modules.items():
        if uri.startswith('data:'):
            (baseline / (name + '.js')).write_bytes(base64.b64decode(uri.split(',', 1)[1]))
    shutil.copytree(baseline, sandbox)
    # Apply only to the temporary comment-stripped modules from the HTML import map.
    subprocess.run(['git', 'apply', '--no-index', '--whitespace=nowarn', '-'],
                   cwd=sandbox, input=read(HERE / 'changes.diff').encode(), check=True)
    # Restore one end-of-line space from the reviewed Help template for byte parity.
    help_file = sandbox / 'ui_help.js'
    suffix = "allowanceRefillText('paidWins')}."
    help_file.write_bytes(read(help_file).replace(suffix + '\n', suffix + ' \n').encode())
    for f in (HERE / 'overlay').glob('*.js'):
        (sandbox / f.name).write_bytes(read(f).encode())
    if {p.stem for p in sandbox.glob('*.js')} != set(ORDER['modules']):
        raise SystemExit('Unexpected module list')
    page = re.sub(r'<link rel="(?:manifest|apple-touch-icon)"[^>]*>', '', page)
    page = page.replace('<meta name="mft-build"',
                        f'<meta http-equiv="Content-Security-Policy" content="{CSP}">'
                        '<meta data-no-sw="1" name="mft-build"')
    page = page.replace('Monster Fusion Tycoon</title>', 'MFT · Sandbox</title>')
    page = page.replace('<button id="btn-help"',
                        '<button id="btn-log" role="menuitem">Sandbox · Playtest log</button><button id="btn-help"')
    page = inline(page.replace('</head>', '<style>' + read(HERE / 'overlay/ring.css') + '</style></head>'))
    sprites = {name: image(DIST / 'assets/creatures/256' / (name + '.webp')) for name in ORDER['sprites']}
    imports = {}
    for name in ORDER['modules']:
        body = inline(read(sandbox / (name + '.js'))).replace(
            'CREATURE_ART_INLINE = null', 'CREATURE_ART_INLINE = globalThis.mftArt')
        imports[name] = 'data:text/javascript;base64,' + encode(body.encode())
    page += '<script>globalThis.mftArt=' + json.dumps(sprites) + '</script>'
    page += MAP + json.dumps(dict(imports=imports)) + '</script>'
    page += '<script type="module">import "main"</script></body></html>'
    digest = sha256(page.encode()).hexdigest()
    if digest != GAME_HASH:
        raise SystemExit('Output differs from the reviewed build: ' + digest)
    game = folder / 'MFT_Sandbox.html'
    game.write_bytes(page.encode())
    print('Verified', digest, game, flush=True)
    emit_modules(baseline, folder / 'release-node')
    emit_modules(sandbox, folder / 'review-node')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--test', action='store_true', help='also replay the seeded encounters and check sprite directions')
    args = parser.parse_args()
    (ROOT / 'out').mkdir(exist_ok=True)
    work = Path(tempfile.mkdtemp(prefix='ring-review-', dir=ROOT / 'out')).resolve()
    build(work)
    if args.test:
        subprocess.run(['node', str(HERE / 'verify.mjs'), str(work)], check=True)
