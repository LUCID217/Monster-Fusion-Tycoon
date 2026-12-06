import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
const root = process.argv[2];
const { CREATURE_ART } = await import(pathToFileURL(join(root, 'js/art_creatures.js')).href);
let bad = 0, distDiff = 0;
for (const [k, [, h]] of Object.entries(CREATURE_ART)) {
  const hh = createHash('sha1');
  for (const s of [256, 128]) {
    const src = readFileSync(join(root, 'assets/creatures', String(s), k + '.webp'));
    hh.update(src);
    const d = join(root, 'dist/assets/creatures', String(s), k + '.webp');
    if (!existsSync(d) || !readFileSync(d).equals(src)) distDiff++;
  }
  if (hh.digest('hex').slice(0, 8) !== h) bad++;
}
console.log('creature keys', Object.keys(CREATURE_ART).length, 'manifest hash mismatches', bad, 'dist copies differing', distDiff);
// sw.js
const sw = readFileSync(join(root, 'dist/sw.js'), 'utf8');
const pre = JSON.parse(/const PRECACHE = (\[.*?\]);/s.exec(sw)[1]);
const versions = JSON.parse(/const ART_VERSIONS = (\{.*?\});/s.exec(sw)[1]);
console.log('BUILD', /const BUILD = '(.*?)'/.exec(sw)[1], 'precache entries', pre.length, 'art versions', Object.keys(versions).length);
let missing = 0, nov = 0, badv = 0;
for (const p of pre) {
  if (p === './' ) continue;
  const [path, q] = p.split('?');
  if (!existsSync(join(root, 'dist', path))) { missing++; console.log('MISSING', p); continue; }
  if (path.startsWith('assets/')) {
    if (!q) { nov++; console.log('NO ?v', p); }
    else if (q !== 'v=' + createHash('sha1').update(readFileSync(join(root, 'dist', path))).digest('hex').slice(0, 8)) { badv++; console.log('BAD v', p); }
  }
}
console.log('precache missing', missing, 'no-v', nov, 'bad-v', badv);
const vm = Object.entries(versions).filter(([k, v]) => CREATURE_ART[k]?.[1] !== v).length;
console.log('sw ART_VERSIONS vs manifest mismatches', vm);
// page: decode modules and look for assets/ refs without ?v
const html = readFileSync(join(root, 'dist/monster-fusion-tycoon.html'), 'utf8');
const meta = /name="mft-build" content="(.*?)"/.exec(html)[1];
console.log('page build', meta);
const im = JSON.parse(/<script type="importmap">\n([\s\S]*?)\n<\/script>/.exec(html)[1]).imports;
const refs = new Map();
const scan = (name, text) => { for (const m of text.matchAll(/assets\/[A-Za-z0-9_\-\/.${}]*[^\s"'`)<>]*/g)) { const r = m[0]; if (!/\?v=/.test(r)) refs.set(name + ': ' + r.slice(0, 90), 1); } };
for (const [n, uri] of Object.entries(im)) scan(n, Buffer.from(uri.split(',')[1], 'base64').toString('utf8'));
scan('html+css', html.replace(/<script type="importmap">[\s\S]*?<\/script>/, ''));
console.log('assets/ refs without ?v in the built page:'); for (const k of refs.keys()) console.log('  ', k);
// dist files not covered: every file in dist/assets/game referenced?
const game = readdirSync(join(root, 'dist/assets/game'));
const preset = new Set(pre.map(p => p.split('?')[0]));
console.log('game files', game.length, 'not precached', game.filter(f => !preset.has('assets/game/' + f)));
console.log('other dist top-level', readdirSync(join(root, 'dist')), readdirSync(join(root, 'dist/assets')));
