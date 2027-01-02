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
//       assets/creatures/{512,128}/  creature pictures (from tools/art/build_creature_art.py), loaded on demand
//       sw.js                        offline cache, versioned by the build id
//   node tools/build-single.mjs --offline  → dist-offline/monster-fusion-tycoon-offline.html
//       everything inlined in one file (as before brief 028), for emailing or archiving. Not committed.
//   node tools/build-single.mjs --kill-sw  → dist/ as above, but dist/sw.js is tools/sw.kill.js (it deletes the
//       game's caches and unregisters itself) and the page is stamped data-no-sw so it never registers a worker.
//       Recovery from a broken worker only (brief 038, ADR 0012): deploying it needs Eugene's approval.
//       check.sh rebuilds dist/ normally, and fails if a kill build was committed.
//   node tools/build-single.mjs --moved  → dist-moved/ (brief 085): the OLD address's site after the address move.
//       index.html and monster-fusion-tycoon.html are the hand-over page (moved.html + js/moved.js and only the modules
//       it imports; no game code runs), sw.js is tools/sw.kill.js (ADR 0012: a phone holding the old worker drops it
//       and loads the hand-over page from the network), _headers keeps everything no-cache and _redirects sends any
//       other path to the hand-over page. The new address is moved.html's mft-moved-to meta; --moved-to <url>
//       stamps another one (the tests use a second port). Committed; check.sh rebuilds it with dist/.
//   --out <dir> writes the build to <dir> instead of dist/ (the tests build the kill switch into a temp folder).
// The output runs from file:// or any static host (the service worker only on http(s)).
// Source of truth stays the multi-file project; rebuild after changes.
// ============================================================================

import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync, rmSync, statSync } from 'node:fs';
import { stripComments } from './strip-comments.mjs';
import { dirname, join, basename, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const OFFLINE = process.argv.includes('--offline');
const KILL_SW = process.argv.includes('--kill-sw');
const MOVED = process.argv.includes('--moved');
// Ship item 8: a portal copy. `--portal crazygames` adds the CrazyGames SDK script (the only place it is ever loaded;
// our own site never has it) and `--portal itch` adds nothing but the portal name; both go to dist-portal/<name>/
// (not committed; zip that folder for the portal) and never register the offline worker (the portal hosts the page).
const PORTAL = process.argv.includes('--portal') ? process.argv[process.argv.indexOf('--portal') + 1] : null;
const PORTAL_SDK = { crazygames: 'https://sdk.crazygames.com/crazygames-sdk-v3.js', itch: null };
// Portal packages (20 Dec 2026, tools/build-portals.sh): the portals cap the file count (itch.io 1,000 files,
// CrazyGames 1,500). A portal copy packs the 1024 px card tier into a few files (js/art.js PORTAL_ART); CrazyGames'
// copy packs the 128 px thumbnails too (27 Dec 2026), and itch.io's
// copy leaves out the 128 px thumbnails (the 512 px pictures stand in). It also leaves out what a portal must not
// have or can't use: the Add to Home Screen manifest and icons, the offline worker, Netlify's _headers, the lazy
// account and Store modules (main.js never opens them on a portal), and the second copy of the page.
const PORTAL_THUMBS = { crazygames: true, itch: false };
// The studio line at the foot of the Menu (2 Jan 2027). itch.io allows links, so its copy opens the studio's home page
// with ?ref=itch for the visit counter. CrazyGames' terms want written consent before a game sends players elsewhere,
// so that copy carries the name only. `--studio-link` makes it a link (?ref=crazygames) once they have agreed in writing.
const PORTAL_LINK = { crazygames: process.argv.includes('--studio-link'), itch: true };
if (PORTAL !== null && !(PORTAL in PORTAL_SDK)) throw new Error('--portal needs crazygames or itch');
// `--portal crazygames --no-ads` (22 Dec 2026): the Basic Launch upload. CrazyGames runs no ads then and refuses reward
// buttons that do nothing, so this copy has no ads module and no reward buttons; the SDK's gameplay events stay.
// ADR 0027: `--studio --out <ets-site>/play/monster-fusion-tycoon` is the copy players get, a folder of the studio site.
// The page is index.html, so the folder's own address opens it, and it asks the game's old address for a save
// (js/ui_transfer.js askOldHome). ets-site's netlify.toml holds the cache rules. ets-site's tools/add-build.sh runs this.
const STUDIO = process.argv.includes('--studio');
const OLD_HOME = 'https://monsterfusion.ebontidestudios.com/';
if (STUDIO && !process.argv.includes('--out')) throw new Error('--studio needs --out <ets-site>/play/monster-fusion-tycoon');
if (STUDIO && (PORTAL || OFFLINE || KILL_SW || MOVED)) throw new Error('--studio is its own build');
const NO_ADS = process.argv.includes('--no-ads');
if (process.argv.includes('--studio-link') && PORTAL !== 'crazygames') throw new Error('--studio-link is for --portal crazygames only');
if (NO_ADS && PORTAL !== 'crazygames') throw new Error('--no-ads is for --portal crazygames only');
if (PORTAL && (OFFLINE || KILL_SW || MOVED)) throw new Error('--portal is its own build');
const OUT_ARG = process.argv.includes('--out') ? process.argv[process.argv.indexOf('--out') + 1] : null;
const MOVED_TO_ARG = process.argv.includes('--moved-to') ? process.argv[process.argv.indexOf('--moved-to') + 1] : null;
if (KILL_SW && OFFLINE) throw new Error('--kill-sw is for the served build (dist/); the --offline file never registers a worker');
if (MOVED && (KILL_SW || OFFLINE)) throw new Error('--moved is its own build (dist-moved/); it already ships the kill worker');
if (process.argv.includes('--moved-to') && (!MOVED || !/^https?:\/\//.test(MOVED_TO_ARG || ''))) throw new Error('--moved-to needs --moved and an http(s) address');
if (process.argv.includes('--out') && !OUT_ARG) throw new Error('--out needs a folder');
const SIZES = [512, 128];
const sha = (data, n = 8) => createHash('sha1').update(data).digest('hex').slice(0, n);

// Rewrite relative module specifiers to bare names the import map can serve.
const bareify = src => src
  .replace(/from '\.\/([\w-]+)\.js'/g, "from '$1'")
  .replace(/import\('\.\/([\w-]+)\.js'\)/g, "import('$1')")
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

const outDir = OUT_ARG ? resolve(OUT_ARG) : join(root, OFFLINE ? 'dist-offline' : MOVED ? 'dist-moved' : PORTAL ? join('dist-portal', PORTAL) : 'dist');
const sources = {};
for (const f of readdirSync(join(root, 'js')).filter(f => f.endsWith('.js'))) {
  sources[basename(f, '.js')] = readFileSync(join(root, 'js', f), 'utf8');
}
delete sources.moved; // the hand-over page's module is never part of the game build
// Launch fixes H2 (2026-12-20): no build ships the dev kit switched on by accident. js/config.js keeps
// DEV_KIT_BUILD false; while it is true every build refuses unless --dev is given. --dev bakes DEV_KIT_BUILD
// on into this build only (a preview-only branch; never --portal). Even then the kit runs only on localhost and
// deploy-preview hosts (js/devflags.js), so ?dev=1 does nothing on the live site or a portal.
const DEV = process.argv.includes('--dev');
const DEV_LINE = /^export const DEV_KIT_BUILD = (true|false);/m;
if (!DEV_LINE.test(sources.config)) throw new Error('js/config.js has no DEV_KIT_BUILD line');
if (DEV && (PORTAL || MOVED || OFFLINE)) throw new Error('--dev is for a deploy-preview build of dist/ only');
if (!DEV && /^export const DEV_KIT_BUILD = true;/m.test(sources.config)) {
  throw new Error('DEV_KIT_BUILD is true in js/config.js: set it to false (release), or pass --dev for a preview-only build');
}
if (DEV) sources.config = sources.config.replace(DEV_LINE, 'export const DEV_KIT_BUILD = true;');

if (MOVED) {
  await buildMoved();
  process.exit(0);
}

/** Brief 085: the old address's hand-over build (see the header). Only the modules moved.js reaches are embedded. */
async function buildMoved() {
  const all = { ...sources, moved: readFileSync(join(root, 'js', 'moved.js'), 'utf8') };
  const need = new Set(), todo = ['moved'];
  while (todo.length) {
    const name = todo.pop();
    if (need.has(name)) continue;
    if (!(name in all)) throw new Error(`moved.js reaches a module that isn't in js/: ${name}`);
    need.add(name);
    for (const m of all[name].matchAll(/(?:from|import) '\.\/([\w-]+)\.js'/g)) todo.push(m[1]);
  }
  // The vinyl library's pictures are never shown here: art_assets keeps its shape with no pictures in it.
  if (need.has('art_assets')) all.art_assets = '// BUILT by tools/build-single.mjs --moved: the hand-over page shows no pictures.\nexport const ART = {};\n';
  const imports = {};
  for (const name of [...need].sort()) imports[name] = 'data:text/javascript;base64,' + Buffer.from(bareify(all[name]), 'utf8').toString('base64');
  // This tiny hand-over build has no asset directory.
  const css = readFileSync(join(root, 'css', 'style.css'), 'utf8').split('/* Twilight • painted islands')[0];
  let html = readFileSync(join(root, 'moved.html'), 'utf8')
    .replace('<link rel="stylesheet" href="css/style.css">', `<style>\n${css}\n</style>`);
  const META = /<meta name="mft-moved-to" content="([^"]*)">/;
  if (!META.test(html) || !/^https:\/\//.test(META.exec(html)[1])) throw new Error('moved.html needs <meta name="mft-moved-to" content="https://…">');
  if (MOVED_TO_ARG) html = html.replace(META, `<meta name="mft-moved-to" content="${MOVED_TO_ARG.replace(/"/g, '&quot;')}">`);
  const to = META.exec(html)[1];
  const buildId = createHash('sha1').update(JSON.stringify(imports)).update(css).update(html).digest('hex').slice(0, 10);
  html = html.replace('<script src="tools/moved-forward.js"></script>', () => `<script>\n${readFileSync(join(root, 'tools', 'moved-forward.js'), 'utf8')}</script>`);
  html = html.replace('<meta charset="utf-8">', `<meta charset="utf-8">\n<meta name="mft-build" content="${buildId}" data-no-sw="1" data-moved="1">`)
    .replace('<script type="module" src="js/moved.js"></script>',
      `<script type="importmap">\n${JSON.stringify({ imports }, null, 1)}\n</script>\n<script type="module">import 'moved';</script>`);
  if (!html.includes("import 'moved'") || !html.includes('data-no-sw') || !html.includes('on(location.hash)')) throw new Error('moved.html is missing its stylesheet, script or meta lines');
  if (existsSync(outDir)) prune(outDir, new Set());
  put(join(outDir, 'index.html'), html);
  put(join(outDir, 'monster-fusion-tycoon.html'), html); // the old worker's page path and old bookmarks
  put(join(outDir, 'save.html'), readFileSync(join(root, 'tools', 'moved-save.html'))); // ADR 0027: the hidden frame's page
  put(join(outDir, 'sw.js'), readFileSync(join(root, 'tools', 'sw.kill.js'))); // ADR 0012, same /sw.js URL
  put(join(outDir, '_headers'), '/*\n  Cache-Control: no-cache\n');
  put(join(outDir, '_redirects'), '/*  /index.html  200\n'); // any other old path (a picture, ?dev=1 on a path) gets the page
  console.log(`wrote ${outDir} (hand-over page, build ${buildId}, ${(Buffer.byteLength(html) / 1024).toFixed(0)} KiB, ${need.size} modules; moved to ${to}; sw.js is the kill worker)`);
}

// --- Pictures ------------------------------------------------------------------
const { CREATURE_ART } = await import(pathToFileURL(join(root, 'js', 'art_creatures.js')).href);
const { CONFIG } = await import(pathToFileURL(join(root, 'js', 'config.js')).href); // brief 054: the worker's picture give-up
const gameFiles = []; // dist-relative paths of the vinyl library (precached by the service worker)
if (OFFLINE) {
  // Inline every creature picture (512px) so the one file needs nothing else.
  const inline = {};
  for (const key of Object.keys(CREATURE_ART)) {
    inline[key] = 'data:image/webp;base64,' + readFileSync(join(root, 'assets', 'creatures', '512', `${key}.webp`)).toString('base64');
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
  // Creature pictures: copied from assets/creatures/ (generated by tools/art/build_creature_art.py). Ship item 5: plus
  // the full-size card's 1024 px tier (tools/art/build_creature_art_hi.py), loaded on demand, never precached.
  for (const size of PORTAL ? [512] : [...SIZES, 1024]) {
    const want = new Set(Object.keys(CREATURE_ART).map(k => `${k}.webp`));
    for (const f of want) put(join(outDir, 'assets', 'creatures', String(size), f), readFileSync(join(root, 'assets', 'creatures', String(size), f)));
    prune(join(outDir, 'assets', 'creatures', String(size)), want);
  }
  if (PORTAL) {
    // One pack per element and body (base species) or element and body pair (hybrids): 75 packs of 5 to 15 pictures.
    const packOf = k => { const t = k.split('_'); return t[0] === 'hybrid' ? `${t.at(-1)}-${t[1]}-${t[2]}` : `${t.at(-1)}-${t[0]}`; };
    const groups = new Map();
    for (const k of Object.keys(CREATURE_ART).sort()) { const g = packOf(k); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(k); }
    const pack = (size, dir) => {
      const packs = [], at = {}, keepPacks = new Set();
      for (const [g, keys] of groups) {
        const parts = []; let off = 0;
        for (const k of keys) {
          const b = readFileSync(join(root, 'assets', 'creatures', size, `${k}.webp`));
          at[k] = [packs.length, off, b.length]; off += b.length; parts.push(b);
        }
        const bytes = Buffer.concat(parts);
        put(join(outDir, 'assets', 'creatures', dir, `${g}.bin`), bytes);
        keepPacks.add(`${g}.bin`);
        packs.push(`${dir}/${g}.bin?v=${sha(bytes)}`);
      }
      prune(join(outDir, 'assets', 'creatures', dir), keepPacks);
      return { packs, at };
    };
    const hi = pack('1024', 'packs'), thumbs = PORTAL_THUMBS[PORTAL] ? pack('128', 'thumbs') : null;
    for (const size of [128, 1024]) rmSync(join(outDir, 'assets', 'creatures', String(size)), { recursive: true, force: true });
    const marker = 'export const PORTAL_ART = null;';
    if (!sources.art.includes(marker)) throw new Error('art.js has no PORTAL_ART line');
    sources.art = sources.art.replace(marker, `export const PORTAL_ART = ${JSON.stringify({ thumbs, hi })};`);
  }
  // The painted Menagerie island (js/world_art.js ISLAND_PICTURE, 17 Dec 2026): assets/world/ ships as plain files with
  // a content hash (?v=) like the vinyl library, precached by the worker after the page loads (so it works offline; the
  // page's own first download is unchanged). The one-file offline build leaves it out and the island falls back to the
  // code-drawn cog.
  const worldDir = join(root, 'assets', 'world'), worldKeep = new Set();
  // The island buildings (assets/world/buildings/, tools/art/cut_buildings.py, 17 Dec 2026): named only in island-fx.js
  // (so the first download is unchanged); each gets its ?v= hash written into that file before it is hashed itself.
  const bldDir = join(worldDir, 'buildings'), bldKeep = new Set(), bldPath = {};
  if (existsSync(bldDir)) for (const f of readdirSync(bldDir)) {
    if (!/\.webp$/.test(f)) continue;
    const bytes = readFileSync(join(bldDir, f));
    put(join(outDir, 'assets', 'world', 'buildings', f), bytes);
    bldKeep.add(f); bldPath[f] = `buildings/${f}?v=${sha(bytes)}`; gameFiles.push(`assets/world/${bldPath[f]}`);
  }
  if (existsSync(join(outDir, 'assets', 'world', 'buildings'))) prune(join(outDir, 'assets', 'world', 'buildings'), bldKeep);
  // The trainers and the Keepers (assets/world/trainers/ and keepers/, tools/art/cut_trainers.py, 20 Dec 2026): named
  // in js/world_art.js TRAINER_ART and KEEPER_ART, loaded only when drawn (lazy), precached after the page loads.
  for (const sub of ['trainers', 'keepers']) {
    const trnDir = join(worldDir, sub), trnKeep = new Set();
    if (existsSync(trnDir)) for (const f of readdirSync(trnDir)) {
      if (!/\.webp$/.test(f)) continue;
      const bytes = readFileSync(join(trnDir, f));
      put(join(outDir, 'assets', 'world', sub, f), bytes);
      trnKeep.add(f);
      const from = `'assets/world/${sub}/${f}'`, path = `assets/world/${sub}/${f}?v=${sha(bytes)}`;
      if (sources.world_art.includes(from)) { sources.world_art = sources.world_art.split(from).join(`'${path}'`); gameFiles.push(path); }
    }
    if (existsSync(join(outDir, 'assets', 'world', sub))) prune(join(outDir, 'assets', 'world', sub), trnKeep);
  }
  if (existsSync(worldDir)) for (const f of readdirSync(worldDir)) {
    if (!/\.(webp|png|js)$/.test(f)) continue; // js: the island animation (assets/world/island-fx.js), loaded later
    let bytes = readFileSync(join(worldDir, f));
    if (f === 'island-fx.js') { let s = bytes.toString('utf8'); for (const [b, p] of Object.entries(bldPath)) s = s.split(`'buildings/${b}'`).join(`'${p}'`); bytes = Buffer.from(s, 'utf8'); }
    const path = `assets/world/${f}?v=${sha(bytes)}`;
    put(join(outDir, 'assets', 'world', f), bytes);
    worldKeep.add(f);
    if (sources.world_art.includes(`'assets/world/${f}'`)) { sources.world_art = sources.world_art.split(`'assets/world/${f}'`).join(`'${path}'`); if (!existsSync(join(worldDir, `day-${f}`))) gameFiles.push(path); }
  }
  if (existsSync(join(outDir, 'assets', 'world'))) prune(join(outDir, 'assets', 'world'), worldKeep);
}

// Ship the UI artwork and typefaces as hashed files for the service worker.
// A standalone offline copy embeds the painted scenes, icons and both fonts.
const uiUrls = {};
for (const sub of ['ui', 'fonts']) {
  const dir = join(root, 'assets', sub), keep = new Set();
  if (!existsSync(dir)) continue;
  for (const f of readdirSync(dir)) {
    if (!/\.(webp|woff2)$/.test(f)) continue;
    const bytes = readFileSync(join(dir, f));
    if (OFFLINE) {
      const inline = sub === 'ui' ? /^(coin|essence|relic)-|^(coin|hud|(day-)?meadow|(day-)?zone-[a-z-]+)\.webp$/.test(f) : /^(Fraunces|Nunito)\.woff2$/.test(f);
      if (inline) uiUrls[`../assets/${sub}/${f}`] = `data:${sub === 'ui' ? 'image/webp' : 'font/woff2'};base64,${bytes.toString('base64')}`;
      continue;
    }
    const path = `assets/${sub}/${f}?v=${sha(bytes)}`;
    put(join(outDir, 'assets', sub, f), bytes);
    keep.add(f);
    uiUrls[`../assets/${sub}/${f}`] = path;
    // Night mode's paintings (a picture with a day- twin) load when a player switches to it (27 of them; the worker keeps what is shown).
    const nightOnly = existsSync(join(dir, `day-${f}`));
    if (!f.endsWith('-hi.webp') && !nightOnly) gameFiles.push(path); // the sharp paintings load on the screens that need them, never precached
  }
  if (!OFFLINE) prune(join(outDir, 'assets', sub), keep);
}

// The soundtrack (js/music.js MUSIC_FILES): plain files with a content hash, fetched after the first touch and never
// precached. The one-file offline build has no music.
{
  const dir = join(root, 'assets', 'music'), keep = new Set();
  if (OFFLINE) sources.music = sources.music.replace(/export const MUSIC_FILES = \{[^}]*\};/, 'export const MUSIC_FILES = null;');
  else {
    for (const f of readdirSync(dir).filter(f => f.endsWith('.mp3'))) {
      const bytes = readFileSync(join(dir, f)), from = `'assets/music/${f}'`;
      if (!sources.music.includes(from)) throw new Error(`js/music.js does not name ${f}`);
      sources.music = sources.music.replace(from, `'assets/music/${f}?v=${sha(bytes)}'`);
      put(join(outDir, 'assets', 'music', f), bytes);
      keep.add(f);
    }
    prune(join(outDir, 'assets', 'music'), keep);
    // Generated folders from before the 512 px tier (23 Dec 2026).
    rmSync(join(outDir, 'assets', 'creatures', '256'), { recursive: true, force: true });
  }
}

// Accounts and the store (briefs 094, 096; ship item 12): main.js imports these only when CONFIG.accounts is on, so
// the served build keeps them out of the page as plain files with a content hash (assets/js/), named in the import
// map; switched off they are never fetched and the first download is the launch size. Same origin, no worker
// precache (they need the network anyway). The one-file offline build still inlines them.
// Dependency order: each file names the ones before it by a relative, hashed address (./net.js?v=…), so only main.js's
// entry (ui_store) needs an import-map line; game modules they import stay bare names served from the map.
const LAZY_ORDER = ['net', 'accounts', 'payments', 'ui_account', 'ui_store'];
const LAZY = new Set(LAZY_ORDER);
const imports = {};
// Ship item 8: the bundled modules drop their comments (tools/strip-comments.mjs; the sources keep them), which keeps
// the first download well inside its 1 MB budget.
const lazyKeep = new Set(), lazyUrl = {};
if (PORTAL) {
  // Portal packages (20 Dec 2026): a portal copy never has accounts, the Store or the dev kit, whatever js/config.js
  // says (CrazyGames: no outside payments unless invited; no test tools in front of players). Each switch must be found
  // exactly once, so a reshaped config stops the build instead of slipping through.
  const force = [
    [/^export const DEV_KIT_BUILD = (true|false);/m, 'export const DEV_KIT_BUILD = false;'],
    [/(\n  accounts: \{\n    enabled: )(true|false),/, '$1false,'],
    [/(\n  payments: \{\n    enabled: )(true|false),/, '$1false,'],
  ];
  if (NO_ADS) force.push([/(\n  ads: \{\n    enabled: )(true|false),/, '$1false,']);
  for (const [re, to] of force) {
    if ((sources.config.match(new RegExp(re.source, re.flags + 'g')) || []).length !== 1) throw new Error(`--portal: js/config.js switch not found once: ${re}`);
    sources.config = sources.config.replace(re, to);
  }
}
for (const name of LAZY_ORDER) if (!(name in sources)) throw new Error(`the lazy module ${name} is not in js/`);
// Ads (ADR 0020): js/ads.js, the only provider code. Our own site loads it lazily after first paint as its own hashed
// file (like the Store); the CrazyGames copy carries it inside the page (portals cap the file count); the itch.io copy
// has no ad code at all (ui_ads.js never imports it there).
const ADS_FILE = !OFFLINE && !PORTAL;
if (!('ads' in sources)) throw new Error('js/ads.js is missing');
for (const [name, src] of Object.entries(sources)) {
  if (!OFFLINE && LAZY.has(name)) continue;
  if (name === 'ads' && (ADS_FILE || PORTAL === 'itch' || NO_ADS)) continue;
  imports[name] = 'data:text/javascript;base64,' + Buffer.from(stripComments(bareify(src)), 'utf8').toString('base64');
}
if (!OFFLINE && !PORTAL) {
  for (const name of LAZY_ORDER) {
    const code = bareify(sources[name].replace(/(from |import |import\()'\.\/([\w-]+)\.js'/g, (m, kw, dep) => {
      if (!LAZY.has(dep)) return m;
      if (!lazyUrl[dep]) throw new Error(`${name} imports ${dep}, which comes later in LAZY_ORDER`);
      return `${kw}'./${lazyUrl[dep]}'`;
    }));
    const bytes = Buffer.from(code, 'utf8');
    put(join(outDir, 'assets', 'js', `${name}.js`), bytes);
    lazyKeep.add(`${name}.js`);
    lazyUrl[name] = `${name}.js?v=${sha(bytes)}`;
  }
  imports.ui_store = `./assets/js/${lazyUrl.ui_store}`;
  const adsBytes = Buffer.from(stripComments(bareify(sources.ads)), 'utf8');
  put(join(outDir, 'assets', 'js', 'ads.js'), adsBytes);
  lazyKeep.add('ads.js');
  imports.ads = `./assets/js/ads.js?v=${sha(adsBytes)}`;
  for (const name of Object.keys(sources)) if (!LAZY.has(name) && /'(net|accounts|payments|ui_account)'/.test(bareify(sources[name]))) throw new Error(`${name} imports a lazy module other than ui_store`);
  prune(join(outDir, 'assets', 'js'), lazyKeep);
}

let css = readFileSync(join(root, 'css', 'style.css'), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\n/gm, ''); // comments stay in the source, as with the modules
for (const [from, to] of Object.entries(uiUrls)) css = css.split(`url(${from})`).join(`url(${to})`);
// CrazyGames' technical rules (27 Dec 2026): a long press or drag never selects the page's text. Boxes with text to copy still can.
if (PORTAL) css += '\nbody { -webkit-user-select: none; user-select: none; }\ninput, textarea, pre, code { -webkit-user-select: text; user-select: text; }\n';
// CrazyGames' 11 px minimum (28 Dec 2026): the number on a tab was 10.56 px.
if (PORTAL) css += '.tab .badge { font-size: 11px; }\n';
if (PORTAL) css += '#studio-line { padding: 11px 12px; color: var(--ink); font-size: 14px; font-weight: 600; text-decoration: none; }\na#studio-line { text-decoration: underline; }\n';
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
<meta name="mft-build" content="${buildId}"${OFFLINE ? ' data-offline-file="1"' : ''}${KILL_SW || PORTAL ? ' data-no-sw="1"' : ''}>`
  + (PORTAL ? `\n<meta name="mft-portal" content="${PORTAL}">` + (PORTAL_SDK[PORTAL] ? `\n<script async data-portal-sdk src="${PORTAL_SDK[PORTAL]}"></script>` : '') : ''));
html = html.replace(
  '<script type="module" src="js/main.js"></script>',
  `<script type="importmap">\n${JSON.stringify({ imports }, null, 1)}\n</script>\n` +
  `<script type="module">import 'main';</script>`,
);

// Add to Home Screen (light install): the manifest and its icons ship as plain files next to the page. The one-file
// offline build has nowhere to fetch them from, so it drops those two links (no 404 in the console).
const APP_FILES = ['manifest.webmanifest', 'assets/app/icon-192.png', 'assets/app/icon-512.png', 'assets/app/apple-touch-icon.png'];
if (OFFLINE || PORTAL) html = html.replace(/<link rel="manifest"[^>]*>\n/, '').replace(/<link rel="apple-touch-icon"[^>]*>\n/, '');
const page = OFFLINE ? 'monster-fusion-tycoon-offline.html' : STUDIO ? 'index.html' : 'monster-fusion-tycoon.html';
if (STUDIO) html = html.replace('<meta charset="utf-8">', `<meta charset="utf-8">\n<meta name="mft-old-home" content="${OLD_HOME}">`);
if (PORTAL) {
  const wipe = /(<button id="btn-wipe"[^\n]*<\/button>)/;
  if (!wipe.test(html)) throw new Error('index.html has no Start over button to put the studio line under');
  html = html.replace(wipe, `$1\n        ` + (PORTAL_LINK[PORTAL]
    ? `<a id="studio-line" role="menuitem" href="https://ebontidestudios.com/?ref=${PORTAL}" target="_blank" rel="noopener">More from Ebon Tide Studios</a>`
    : '<span id="studio-line">Made by Ebon Tide Studios</span>'));
}
put(join(outDir, PORTAL ? 'index.html' : page), html); // a portal opens index.html

if (KILL_SW) {
  // Brief 038 (ADR 0012): the kill switch, copied unchanged. Same URL as the normal worker, so phones pick it up.
  put(join(outDir, 'sw.js'), readFileSync(join(root, 'tools', 'sw.kill.js')));
} else if (!OFFLINE && !PORTAL) {
  // Service worker (brief 028): the page and the vinyl library are precached; creature pictures are cached
  // the first time they're shown. ART_VERSIONS lets a new build drop pictures that changed.
  const versions = Object.fromEntries(Object.entries(CREATURE_ART).map(([k, v]) => [k, v[1]]));
  const sw = readFileSync(join(root, 'tools', 'sw.template.js'), 'utf8')
    .replace('__BUILD__', buildId)
    .replace('__PAGE__', STUDIO ? './' : page) // the studio copy is only ever opened as its folder
    .replace('__PRECACHE__', JSON.stringify(STUDIO ? ['./', ...gameFiles] : ['./', page, ...gameFiles]))
    .replace('__ART_VERSIONS__', JSON.stringify(versions))
    .replace('__PICTURE_GIVE_UP_MS__', String(CONFIG.artDelivery.retryMs.at(-1))); // brief 054: the page's give-up
  put(join(outDir, 'sw.js'), sw);
}

if (!OFFLINE && !PORTAL) {
  // Brief 040 (report 053 F1): the cache headers ship in the publish folder, where Netlify applies them at
  // deploy time whatever its build settings are ([[headers]] in netlify.toml were not applied on the preview).
  // Pictures carry a content hash (?v=...), so they keep a year; the worker and the page are always checked.
  // The kill build writes the same file: its sw.js must never be cached either (ADR 0012).
  if (!STUDIO) put(join(outDir, '_headers'), HEADERS);
  for (const f of APP_FILES) put(join(outDir, f), readFileSync(join(root, f)));
}

const kb = n => (n / 1024).toFixed(0);
console.log(`wrote ${join(outDir, page)} (build ${buildId}, ${kb(Buffer.byteLength(html))} KiB, ${Object.keys(imports).length} modules)`
  + (OFFLINE ? ' [full offline file]' : `, ${gameFiles.length} game pictures, ${Object.keys(CREATURE_ART).length} creatures x ${SIZES.length} sizes, sw.js`)
  + (KILL_SW ? ' [KILL SWITCH: sw.js unregisters the worker; recovery only, ADR 0012]' : ''));
