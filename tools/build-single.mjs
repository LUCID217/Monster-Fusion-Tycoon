// ============================================================================
// build-single.mjs — build the shipped game into dist/.
//
// No bundler, no transforms of the code itself: each js/*.js module is
// embedded as a base64 data: URL and wired up with an import map, so real
// ES-module scoping is preserved (no name collisions, no refactoring).
// Relative specifiers ('./x.js') are rewritten to bare names ('x') because
// data: modules can't resolve relative URLs — the import map resolves them.
//
// Brief 028 (ADR 0011): pictures are no longer inlined in the default build.
//   node tools/build-single.mjs            → dist/ (what Netlify serves):
//       monster-fusion-tycoon.html   the code, CSS and image tables (budget: 1 MB, check.sh)
//       assets/game/*                the vinyl library (eggs, habitats, FX, icons, parts), from js/art_assets.js
//       assets/creatures/{256,128}/  creature pictures (from tools/art/build_creature_art.py), loaded on demand
//       sw.js                        offline cache, versioned by the build id
//   node tools/build-single.mjs --offline  → dist-offline/monster-fusion-tycoon-offline.html
//       everything inlined in one file (as before brief 028), for emailing or archiving. Not committed.
//   node tools/build-single.mjs --kill-sw  → dist/ as above, but dist/sw.js is tools/sw.kill.js (it deletes the
//       game's caches and unregisters itself) and the page is stamped data-no-sw so it never registers a worker.
//       Recovery from a broken worker only (brief 038, ADR 0012): deploying it needs Eugene's approval.
//       check.sh rebuilds dist/ normally, and fails if a kill build was committed.
//   --out <dir> writes the build to <dir> instead of dist/ (the tests build the kill switch into a temp folder).
// The output runs from file:// or any static host (the service worker only on http(s)).
// Source of truth stays the multi-file project; rebuild after changes.
// ============================================================================

import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync, rmSync, statSync } from 'node:fs';
import { dirname, join, basename, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const OFFLINE = process.argv.includes('--offline');
const KILL_SW = process.argv.includes('--kill-sw');
const OUT_ARG = process.argv.includes('--out') ? process.argv[process.argv.indexOf('--out') + 1] : null;
if (KILL_SW && OFFLINE) throw new Error('--kill-sw is for the served build (dist/); the --offline file never registers a worker');
if (process.argv.includes('--out') && !OUT_ARG) throw new Error('--out needs a folder');
const SIZES = [256, 128];
const sha = (data, n = 8) => createHash('sha1').update(data).digest('hex').slice(0, n);

// Rewrite relative module specifiers to bare names the import map can serve.
const bareify = src => src
  .replace(/from '\.\/([\w-]+)\.js'/g, "from '$1'")
  .replace(/import '\.\/([\w-]+)\.js'/g, "import '$1'");

/** Write a file only when its bytes change (keeps git and mtimes quiet). */
function put(path, data) {
  mkdirSync(dirname(path), { recursive: true });
  if (existsSync(path) && readFileSync(path).equals(Buffer.from(data))) return;
  writeFileSync(path, data);
}

/** Delete files in `dir` that are not in `keep` (generated folders only). */
function prune(dir, keep) {
  if (!existsSync(dir)) return;
  for (const f of readdirSync(dir)) if (statSync(join(dir, f)).isFile() && !keep.has(f)) rmSync(join(dir, f));
}

/** dist/_headers (Netlify format: a path line, then indented `Name: value` lines). tools/check_deploy.sh
 *  checks the live result; the shipped-build tests serve dist/ with exactly these rules.
 *  /assets/* is no-cache, not a year and immutable (brief 044, report 059 F2 Option A): Netlify puts this rule on
 *  its 404 answers too, so a browser would keep a missing picture missing for a year. The worker's own picture
 *  cache keeps repeat visits fast. immutable stays off until brief 042 adds hashed file names and the worker guard
 *  (ask once more with cache: 'no-store' when a picture answer is not OK); ADR 0011. */
const HEADERS = `/assets/*
  Cache-Control: no-cache
/sw.js
  Cache-Control: no-cache
/
  Cache-Control: no-cache
/monster-fusion-tycoon.html
  Cache-Control: no-cache
`;

const outDir = OUT_ARG ? resolve(OUT_ARG) : join(root, OFFLINE ? 'dist-offline' : 'dist');
const sources = {};
for (const f of readdirSync(join(root, 'js')).filter(f => f.endsWith('.js'))) {
  sources[basename(f, '.js')] = readFileSync(join(root, 'js', f), 'utf8');
}

// --- Pictures ------------------------------------------------------------------
const { CREATURE_ART } = await import(pathToFileURL(join(root, 'js', 'art_creatures.js')).href);
const { CONFIG } = await import(pathToFileURL(join(root, 'js', 'config.js')).href); // brief 054: the worker's picture give-up
const gameFiles = []; // dist-relative paths of the vinyl library (precached by the service worker)
if (OFFLINE) {
  // Inline every creature picture (256px) so the one file needs nothing else.
  const inline = {};
  for (const key of Object.keys(CREATURE_ART)) {
    inline[key] = 'data:image/webp;base64,' + readFileSync(join(root, 'assets', 'creatures', '256', `${key}.webp`)).toString('base64');
  }
  const marker = 'export const CREATURE_ART_INLINE = null;';
  if (!sources.art_creatures.includes(marker)) throw new Error('art_creatures.js has no CREATURE_ART_INLINE line');
  sources.art_creatures = sources.art_creatures.replace(marker, `export const CREATURE_ART_INLINE = ${JSON.stringify(inline)};`);
} else {
  // Vinyl library: each data URI becomes a file; the module keeps the same shape with paths instead.
  const { ART } = await import(pathToFileURL(join(root, 'js', 'art_assets.js')).href);
  const out = {}, keep = new Set();
  for (const [group, entries] of Object.entries(ART)) {
    out[group] = {};
    for (const [key, uri] of Object.entries(entries)) {
      const m = /^data:image\/([a-z]+)(?:\+xml)?;base64,(.*)$/s.exec(uri);
      if (!m) { out[group][key] = uri; continue; }
      const bytes = Buffer.from(m[2], 'base64');
      const name = `${group}-${key}.${m[1]}`;
      put(join(outDir, 'assets', 'game', name), bytes);
      keep.add(name);
      const path = `assets/game/${name}?v=${sha(bytes)}`;
      out[group][key] = path;
      gameFiles.push(path);
    }
  }
  prune(join(outDir, 'assets', 'game'), keep);
  sources.art_assets = '// BUILT by tools/build-single.mjs from js/art_assets.js: the pictures are files in assets/game/.\n'
    + `export const ART = ${JSON.stringify(out, null, 1)};\n`;
  // Creature pictures: copied from assets/creatures/ (generated by tools/art/build_creature_art.py).
  for (const size of SIZES) {
    const want = new Set(Object.keys(CREATURE_ART).map(k => `${k}.webp`));
    for (const f of want) put(join(outDir, 'assets', 'creatures', String(size), f), readFileSync(join(root, 'assets', 'creatures', String(size), f)));
    prune(join(outDir, 'assets', 'creatures', String(size)), want);
  }
}

const imports = {};
for (const [name, src] of Object.entries(sources)) {
  imports[name] = 'data:text/javascript;base64,' + Buffer.from(bareify(src), 'utf8').toString('base64');
}

const css = readFileSync(join(root, 'css', 'style.css'), 'utf8');
let html = readFileSync(join(root, 'index.html'), 'utf8');

html = html.replace(
  '<link rel="stylesheet" href="css/style.css">',
  `<style>\n${css}\n</style>`,
);
// Build id (brief 027): a hash of everything bundled, so a bug note names the exact build. It comes
// from the sources only (never git or the clock), so the same sources always build the same file.
// Picture paths carry content hashes, so a changed picture changes the build id too.
const buildId = createHash('sha1').update(JSON.stringify(imports)).update(css).update(html).digest('hex').slice(0, 10);
html = html.replace('<meta charset="utf-8">', `<meta charset="utf-8">
<meta name="mft-build" content="${buildId}"${OFFLINE ? ' data-offline-file="1"' : ''}${KILL_SW ? ' data-no-sw="1"' : ''}>`);
html = html.replace(
  '<script type="module" src="js/main.js"></script>',
  `<script type="importmap">\n${JSON.stringify({ imports }, null, 1)}\n</script>\n` +
  `<script type="module">import 'main';</script>`,
);

const page = OFFLINE ? 'monster-fusion-tycoon-offline.html' : 'monster-fusion-tycoon.html';
put(join(outDir, page), html);

if (KILL_SW) {
  // Brief 038 (ADR 0012): the kill switch, copied unchanged. Same URL as the normal worker, so phones pick it up.
  put(join(outDir, 'sw.js'), readFileSync(join(root, 'tools', 'sw.kill.js')));
} else if (!OFFLINE) {
  // Service worker (brief 028): the page and the vinyl library are precached; creature pictures are cached
  // the first time they're shown. ART_VERSIONS lets a new build drop pictures that changed.
  const versions = Object.fromEntries(Object.entries(CREATURE_ART).map(([k, v]) => [k, v[1]]));
  const sw = readFileSync(join(root, 'tools', 'sw.template.js'), 'utf8')
    .replace('__BUILD__', buildId)
    .replace('__PAGE__', page)
    .replace('__PRECACHE__', JSON.stringify(['./', page, ...gameFiles]))
    .replace('__ART_VERSIONS__', JSON.stringify(versions))
    .replace('__PICTURE_GIVE_UP_MS__', String(CONFIG.artDelivery.retryMs.at(-1))); // brief 054: the page's give-up
  put(join(outDir, 'sw.js'), sw);
}

if (!OFFLINE) {
  // Brief 040 (report 053 F1): the cache headers ship in the publish folder, where Netlify applies them at
  // deploy time whatever its build settings are ([[headers]] in netlify.toml were not applied on the preview).
  // Pictures carry a content hash (?v=...), so they keep a year; the worker and the page are always checked.
  // The kill build writes the same file: its sw.js must never be cached either (ADR 0012).
  put(join(outDir, '_headers'), HEADERS);
}

const kb = n => (n / 1024).toFixed(0);
console.log(`wrote ${join(outDir, page)} (build ${buildId}, ${kb(Buffer.byteLength(html))} KiB, ${Object.keys(imports).length} modules)`
  + (OFFLINE ? ' [full offline file]' : `, ${gameFiles.length} game pictures, ${Object.keys(CREATURE_ART).length} creatures x ${SIZES.length} sizes, sw.js`)
  + (KILL_SW ? ' [KILL SWITCH: sw.js unregisters the worker; recovery only, ADR 0012]' : ''));
