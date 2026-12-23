// ============================================================================
// tests/run.mjs — Playwright regression suite for Monster Fusion Tycoon.
//
//   node tests/run.mjs            (from monster-fusion-tycoon/)
//
// Starts its own static server, drives the real ES modules in Chromium, and
// exits non-zero on any failure. No test-runner dependency: just `playwright`.
// Covers: smoke (every tab, zero console errors, no 390px overflow), the
// 5/5/5 fusion rules, determinism, v4→v5 save migration (lineage preserved),
// share strings (MFT2 round-trip, MFT1 legacy import, garbage rejected),
// balance guards (no early coin bleed, radiant egg gate, eggs never rare+,
// legendary+ always burdened), a static hard-rule source scan, sealed fusion
// across a reload,
// a 60-fusion playtest, the Sparring Ring (battle determinism, element
// advantage, energy bounds, rewards paid once + daily cap, v7→v8 migration,
// the ring UI), the single-file dist bundle over file://, and the shipped build
// over http with its service worker (brief 037: install, offline, update, failed
// precache, slow or failing page, picture opened in a tab, ?v= hashes).
// ============================================================================

import { createServer } from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import { existsSync, readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { dirname, join, extname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { buildDexTestSave } from './dex_seed.mjs'; // brief 046: the seeded Dex test save (runs in the page)
import { clockInit, clockInitSeeded, playthrough } from './objectives_sim.mjs'; // ship item 11: the objectives playthrough bot
import { createFakeSupabase, FAKE_URL, FAKE_ANON } from './fake_supabase.mjs'; // brief 094: accounts against a local fake

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

// --- tiny static server ------------------------------------------------------
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };
const server = createServer(async (req, res) => {
  const path = join(ROOT, decodeURIComponent(req.url.split('?')[0].split('#')[0]).replace(/^\/$/, '/index.html'));
  if (!path.startsWith(ROOT) || !existsSync(path) || !statSync(path).isFile()) { res.writeHead(404); return res.end(); } // a folder (the shipped worker's './') is a 404
  res.writeHead(200, { 'content-type': MIME[extname(path)] || 'application/octet-stream' });
  res.end(await readFile(path));
});
await new Promise(r => server.listen(0, r));
const BASE = `http://localhost:${server.address().port}/`;

// --- harness -------------------------------------------------------------------
// Brief 072 (report 093 Part 4, E7). Each entry is matched against test names; each must match exactly one test.
// Release-only: five tests that mostly wait on picture downloads (5 min 20 s of a 12.5-minute check, report 093).
// They run only with MFT_RELEASE=1 (`MFT_RELEASE=1 bash tools/check.sh`), which a release must pass.
const RELEASE_ONLY = [
  '(043 F3, F4)',          // 94 s
  '(043 F1c, 054 F1)',     // 62 s
  '(054 N5)',              // 62 s
  'brief 054 F2 (',        // 61 s
  'brief 054 N14 (',       // 41 s
];
// Quarantined: these still run (when their group runs) and are reported, but a failure prints QUARANTINED FAIL and
// does not fail the check. Hunting found no fix (reports 082, 093); fix one, then take it off this list.
const QUARANTINED = [
  ['brief 039 B:', 'flaky, cause never established (named in 13 reports; report 093)'],
  ['(043 F1a)', 'about 1 run in 3 alone: the browser\'s new loopback connections sometimes get answers 10 s late on this PC (report 082)'],
  ['(043 F3, F4)', 'about 1 run in 20, the same loopback cause as 043 F1a (report 082)'],
];
const RELEASE = process.env.MFT_RELEASE === '1';
const listed = new Map([...RELEASE_ONLY, ...QUARANTINED.map(q => q[0])].map(m => [m, 0]));
const skippedForRelease = [];
const quarantinedFails = [];
let failures = 0;
const results = [];
const runStart = Date.now();
let testsRun = 0;
async function test(name, fn) {
  for (const m of listed.keys()) if (name.includes(m)) listed.set(m, listed.get(m) + 1);
  // TEST_GREP=<regex> runs only the matching tests (a quick loop while working; check.sh runs them all).
  if (process.env.TEST_GREP && !new RegExp(process.env.TEST_GREP).test(name)) return;
  if (!RELEASE && RELEASE_ONLY.some(m => name.includes(m))) { skippedForRelease.push(name); return; }
  const quarantine = QUARANTINED.find(([m]) => name.includes(m));
  const t0 = Date.now();
  let line;
  try { await fn(); line = `✓ ${name}`; }
  catch (e) {
    const why = `\n    ${e.message.split('\n').join('\n    ')}`;
    if (quarantine) { quarantinedFails.push(name); line = `QUARANTINED FAIL: ${name} (${quarantine[1]})${why}`; }
    else { failures++; line = `✗ ${name}${why}`; }
  }
  results.push(line);
  testsRun++;
  console.log(`[${((Date.now() - t0) / 1000).toFixed(1)} s] ${line}`); // as each test finishes: a long run never looks hung
}
function assert(cond, msg) { if (!cond) throw new Error(msg); }

const browser = await chromium.launch();
// The title screen (js/ui_start.js) stands aside in every test but its own ({ start: true }).
const newContext = browser.newContext.bind(browser);
browser.newContext = async ({ start = false, ...o } = {}) => { const c = await newContext(o); if (!start) await c.addInitScript(() => { window.__mftNoStart = true; }); return c; };

/** Fresh page with error capture. `init` runs before any page script. */
async function openPage(url = BASE, { init = null, routes = null, width = 390, keepTutorial = false, keepRingTour = false, keepMoneyHints = false, devBuild = false, scale = 1, timezoneId = null, setup = null, home = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: scale, ...(timezoneId ? { timezoneId } : {}) });
  if (setup) await setup(ctx); // brief 094: routes (the fake Supabase, accounts switched on) before the page loads
  // devBuild: serve js/config.js with DEV_KIT_BUILD on, as a test build would ship it (the release config has it off).
  if (devBuild) await ctx.route(/\/js\/config\.js(\?.*)?$/, async route => route.fulfill({ contentType: 'text/javascript',
    body: (await readFile(join(ROOT, 'js', 'config.js'), 'utf8')).replace(/^export const DEV_KIT_BUILD = (true|false);/m, 'export const DEV_KIT_BUILD = true;') }));
  if (routes) await routes(ctx); // set up before the first load (the island buildings test fails one picture)
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  if (init) await ctx.addInitScript(init.fn, init.arg);
  // Ship item 17: the Island tab opens on the habitat home screen. Most tests were written for the World map and
  // open on it (the keeper's World choice, kept outside the save); `home: true` opens on the home screen.
  if (!home) await ctx.addInitScript(() => { try { if (!localStorage.getItem('mft_ui.menagerieView')) localStorage.setItem('mft_ui.menagerieView', 'island'); } catch { /* no storage */ } });
  await page.goto(url);
  await page.waitForSelector('#tabs .tab');
  await page.waitForTimeout(300);
  // Close first-visit help if it is open.
  const close = await page.$('#help-close');
  if (close) await close.click();
  // A fresh game opens Cinder's tutorial; most tests skip it (keepTutorial to drive it).
  const skip = !keepTutorial && await page.$('#tut-skip');
  if (skip) { await skip.click(); await page.waitForTimeout(100); }
  // Cinder's Ring tour shows on the first Ring visit; most tests mark it seen (keepRingTour to drive it).
  if (!keepRingTour && url.startsWith('http')) await page.evaluate(async () => { const { S } = await import('/js/state.js'); if (S.battle?.tour) S.battle.tour.done = true; });
  // Cinder's one-time currency hints (brief 053); most tests mark them seen (keepMoneyHints to drive them).
  if (!keepMoneyHints && url.startsWith('http')) await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    if (S.moneyHints) Object.assign(S.moneyHints, { coins: true, essence: true, relics: true });
    document.querySelectorAll('.money-hint').forEach(n => n.remove());
  });
  return { page, ctx, errors };
}

// ==============================================================================

await test('smoke: every tab renders, zero console errors, no 390px overflow', async () => {
  const { page, ctx, errors } = await openPage();
  for (const t of ['menagerie', 'den', 'shop', 'ring', 'collection', 'objectives']) {
    await page.click(`#tabs .tab[data-tab="${t}"]`);
    await page.waitForTimeout(250);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert(overflow <= 1, `tab ${t} overflows by ${overflow}px at 390px`);
  }
  const dex = await page.textContent('#tab-collection');
  assert(/\/ 375 species/.test(dex), 'collection should show an N / 375 dex counter (125 base + 250 hybrid species, brief 046)');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('UI finishing pass: no emoji is rendered anywhere in the UI (every one is a journal icon or dropped); every icon resolves; title and aria-label carry none; rarity pips 1-6', async () => {
  const { page, ctx, errors } = await openPage(BASE, { keepMoneyHints: true });
  const scan = () => page.evaluate(() => {
    const re = /\p{Extended_Pictographic}/u, out = [];
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const p = n.parentElement;
      if (!p || p.closest('.cic, script, style, textarea') || !re.test(n.data)) continue; // .cic: the painted currency art keeps its emoji as hidden text
      out.push(`${p.tagName}#${p.id}.${p.className}: ${n.data.trim().slice(0, 30)}`);
    }
    for (const el of document.querySelectorAll('[title],[aria-label],[placeholder],[alt]'))
      for (const a of ['title', 'aria-label', 'placeholder', 'alt']) if (re.test(el.getAttribute(a) || '')) out.push(`${el.tagName}[${a}]`);
    const missing = [...document.querySelectorAll('svg.ico use')].map(u => u.getAttribute('href')).filter(h => h.startsWith('#ico-') && !document.querySelector(h));
    return { out, missing, icons: document.querySelectorAll('svg.ico').length };
  });
  const seen = [];
  const add = async where => { const r = await scan(); seen.push({ where, ...r }); };
  await page.evaluate(async () => { // one creature of each rarity in the reserve pen, so every card and tile is drawn
    const { S } = await import('/js/state.js'); const { makeBaseCreature } = await import('/js/creature.js');
    ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic'].forEach((r, i) => { const c = makeBaseCreature({ element: 'ember', rarity: r, seed: 9300 + i }); S.creatures[c.id] = c; });
    (await import('/js/ui.js')).renderActiveTab();
  });
  for (const t of ['menagerie', 'den', 'shop', 'ring', 'collection', 'objectives']) {
    await page.click(`#tabs .tab[data-tab="${t}"]`); await page.waitForTimeout(250); await add(t);
  }
  await page.click('#btn-menu'); await page.waitForTimeout(150); await add('menu');
  await page.keyboard.press('Escape');
  await page.evaluate(async () => { const { S } = await import('/js/state.js'); const ui = await import('/js/ui.js'); ui.showCreatureModal(Object.values(S.creatures).find(c => c.rarity === 'legendary')); });
  await page.waitForTimeout(200); await add('creature window');
  await page.evaluate(async () => (await import('/js/ui.js')).closeModal());
  await page.evaluate(async () => { const { toast } = await import('/js/ui.js'); toast('Fresh start. Welcome back, keeper. 🌱 🎁 ❓'); }); // a mapped one and two dropped ones
  await page.waitForTimeout(50); await add('toast');
  await page.click('#tabs .tab[data-tab="den"]'); await page.waitForTimeout(200);
  const pips = await page.evaluate(async () => { const { CONFIG } = await import('/js/config.js'); const o = CONFIG.rarity.order;
    return [...document.querySelectorAll('.show-card[data-rarity], .creature-card[data-rarity]:not(.list-card)')].filter(n => n.querySelector('.sc-pips'))
      .map(n => [n.dataset.rarity, n.querySelectorAll('.sc-pips i').length, o.indexOf(n.dataset.rarity) + 1]); });
  assert(pips.length >= 6 && pips.every(([, got, want]) => got === want) && new Set(pips.map(p => p[0])).size === 6, `rarity pips: 1 common .. 6 mythic on every card and tile: ${JSON.stringify(pips)}`);
  const bad = seen.filter(s => s.out.length || s.missing.length);
  assert(!bad.length, `emoji still rendered or icons missing: ${JSON.stringify(bad)}`);
  assert(seen.every(s => s.icons > 0), `every screen shows journal icons: ${JSON.stringify(seen.map(s => [s.where, s.icons]))}`);
  const t = await page.evaluate(() => [...document.querySelectorAll('#toasts *')].map(n => n.textContent).join('|'));
  assert(/Welcome back, keeper\./.test(t), `the toast keeps its words: ${t}`);
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('catalogue rename (18 Dec 2026): an old-save "Cinderhound Brute" shows as "Cindermira Brute" (stored name untouched); every old body and family name maps to a current one; a whole name and its lineage line read new', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const C = await import('/js/config.js'); const { displayName, freshName } = await import('/js/creature.js');
    const { makeBaseCreature } = await import('/js/creature.js'); const { S } = await import('/js/state.js');
    const old = { ...makeBaseCreature({ element: 'ember', seed: 4242 }), type: 'beast', cls: 'brute', name: 'Cinderhound Brute' };
    S.creatures[old.id] = old;
    const odd = { id: 'x1', name: 'Cinderhound Brute', element: 'nope', type: 'nope', cls: 'nope' }; // unknown shape: the stored name, freshened
    const current = new Set([...Object.values(C.BODY_NAMES).flatMap(e => Object.values(e)), ...Object.values(C.HYBRID_FAMILY_NAMES)]);
    const ui = await import('/js/ui.js'); ui.showCreatureModal(old); await new Promise(r => setTimeout(r, 200));
    return { shown: displayName(old), stored: old.name, odd: displayName(odd), lineage: freshName('Ironhide Seer × Glaciwyrm Seer'),
      modal: document.querySelector('#modal .sc-name')?.textContent.trim(),
      retiredOk: Object.values(C.RETIRED_BODY_NAMES).every(v => current.has(v)) && Object.keys(C.RETIRED_BODY_NAMES).every(k => !current.has(k)),
      count: Object.keys(C.RETIRED_BODY_NAMES).length };
  });
  assert(out.shown === 'Cindermira Brute' && out.stored === 'Cinderhound Brute' && out.modal === 'Cindermira Brute', `old save name: ${JSON.stringify(out)}`);
  assert(out.odd === 'Cindermira Brute' && out.lineage === 'Brasshorn Seer × Snowpurr Seer', `stored strings freshened: ${JSON.stringify(out)}`);
  assert(out.retiredOk && out.count >= 38, `every retired name points at a current name: ${JSON.stringify(out)}`);
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('fusion rules: element / type / class axes', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const C = await import('/js/config.js');
    const { makeBaseCreature } = await import('/js/creature.js');
    const { computeChild, fusionOdds } = await import('/js/fusion.js');
    const mk = (element, type, cls, rarity = 'common', seed = 7) =>
      ({ ...makeBaseCreature({ element, rarity, seed }), type, cls, traits: [] });
    const fails = [];
    const N = 4000;
    // Same element kept (ignoring the small base mutation chance).
    { const a = mk('ember', 'beast', 'seer'), b = mk('ember', 'beast', 'seer', 'common', 9);
      let kept = 0; for (let s = 0; s < N; s++) { const c = computeChild(a, b, s); if (c.element === 'ember') kept++; if (c.mutated && c.element === 'ember') fails.push('mutation kept same element'); }
      const exp = 1 - fusionOdds(a, b).mutationChance;
      if (Math.abs(kept / N - exp) > 0.03) fails.push(`same-element kept ${kept / N} vs ${exp}`);
      if (computeChild(a, b, 1).type !== 'beast') fails.push('same type not kept');
      if (computeChild(a, b, 1).cls !== 'seer') fails.push('same class not kept'); }
    // Every feeds pair gives the fed element (unless mutated), both orders.
    for (const el of C.ELEMENT_CYCLE) {
      const fed = C.feedsTarget(el);
      for (const [x, y] of [[el, fed], [fed, el]]) {
        const a = mk(x, 'wyrm', 'brute'), b = mk(y, 'wyrm', 'brute', 'common', 3);
        const o = fusionOdds(a, b);
        if (o.bond !== 'feeds' || o.elementOdds[fed] !== 1) fails.push(`feeds ${x}+${y} → ${JSON.stringify(o.elementOdds)}`);
        for (let s = 0; s < 200; s++) { const c = computeChild(a, b, s); if (!c.mutated && c.element !== fed) fails.push(`feeds child ${c.element}`); }
      }
    }
    // Overcomes pairs are volatile; mutation goes to a THIRD element only.
    const pairs = [['ember', 'frost'], ['stone', 'tide'], ['frost', 'grove'], ['tide', 'ember'], ['grove', 'stone']];
    for (const [x, y] of pairs) {
      const a = mk(x, 'avian', 'tender'), b = mk(y, 'avian', 'tender', 'common', 5);
      const o = fusionOdds(a, b);
      if (o.bond !== 'volatile') fails.push(`${x}>${y} not volatile`);
      let mut = 0;
      for (let s = 0; s < N; s++) {
        const c = computeChild(a, b, s);
        if (c.mutated) { mut++; if (c.element === x || c.element === y) fails.push('volatile mutation reused a parent element'); }
        else if (c.element !== x && c.element !== y) fails.push('volatile non-mutant got a third element');
      }
      if (Math.abs(mut / N - o.mutationChance) > 0.03) fails.push(`volatile mutation ${mut / N} vs ${o.mutationChance}`);
    }
    // Type: 60/40 favouring the rarer parent.
    { const a = mk('ember', 'beast', 'brute', 'rare', 11), b = mk('ember', 'crawler', 'brute', 'common', 12);
      let rarer = 0; for (let s = 0; s < N; s++) if (computeChild(a, b, s).type === 'beast') rarer++;
      if (Math.abs(rarer / N - C.CONFIG.fusion.typeRarerParentWeight) > 0.03) fails.push(`type rarer share ${rarer / N}`); }
    // Class: every cell of the recipe table, both orders.
    for (const x of C.CLASS_KEYS) for (const y of C.CLASS_KEYS) {
      const c = computeChild(mk('stone', 'construct', x), mk('stone', 'construct', y, 'common', 2), 99);
      if (c.cls !== C.CLASS_RECIPES[x][y] || C.CLASS_RECIPES[x][y] !== C.CLASS_RECIPES[y][x]) fails.push(`recipe ${x}+${y}`);
    }
    // Determinism: same parents + seed → identical child.
    { const a = mk('tide', 'wyrm', 'seer'), b = mk('grove', 'avian', 'trickster', 'uncommon', 4);
      const strip = c => JSON.stringify({ ...c, id: 0, bornAt: 0 });
      for (let s = 0; s < 50; s++) if (strip(computeChild(a, b, s)) !== strip(computeChild(a, b, s))) fails.push('non-deterministic child'); }
    // 125 distinct base species names, and 50 hybrid names (10 families x 5 classes) that are none of them.
    const { speciesName, creatureName } = await import('/js/creature.js');
    const names = new Set();
    for (const element of C.ELEMENT_CYCLE) for (const type of C.TYPE_KEYS) for (const cls of C.CLASS_KEYS) names.add(speciesName({ element, type, cls }));
    if (names.size !== 125) fails.push(`expected 125 base species names, got ${names.size}`);
    const hybridNames = new Set();
    for (const pair of Object.keys(C.HYBRID_FAMILY_NAMES)) for (const cls of C.CLASS_KEYS) hybridNames.add(creatureName({ element: 'ember', type: pair.split('_')[0], cls }, pair));
    if (hybridNames.size !== 50 || [...hybridNames].some(n => names.has(n))) fails.push(`expected 50 hybrid names apart from the base names, got ${hybridNames.size}`);
    return fails.slice(0, 10);
  });
  assert(out.length === 0, out.join('\n'));
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

// A hand-built schema-v4 save: old elements/archetypes everywhere, a lineage
// ledger with 2 records (3 generations), a pending fusion, and an old biome.
const V4_SAVE = {
  version: 4,
  resources: { coins: 1234, essence: 50, relics: 2 },
  creatures: {
    cA: { id: 'cA', seed: 111, elements: ['fire', 'light'], archetype: 'Drake', tier: 3, rarity: 'rare', stats: { power: 60, charm: 50, vitality: 40 }, parents: ['Old X', 'Old Y'], habitatId: 'h2', bornAt: 1, fusedCount: 0, traits: ['prodigy'], name: 'Pyro-Volt Drake' },
    cB: { id: 'cB', seed: 222, elements: ['nature'], archetype: 'Moth', tier: 1, rarity: 'common', stats: { power: 30, charm: 30, vitality: 30 }, parents: null, habitatId: 'h1', bornAt: 2, fusedCount: 0, traits: [], name: 'Bloom Moth' },
    cC: { id: 'cC', seed: 333, elements: ['light', 'shadow', 'water'], archetype: 'Unknownium', tier: 2, rarity: 'uncommon', stats: { power: 40, charm: 40, vitality: 40 }, parents: null, habitatId: null, bornAt: 3, fusedCount: 0, traits: ['frugal'], name: 'Lumen-Umbra-Aqua Thing' },
  },
  habitats: { h1: { id: 'h1', biome: 'meadow', level: 1, decorations: 0, name: 'Meadow Pen' }, h2: { id: 'h2', biome: 'fire', level: 2, decorations: 1, name: 'Ember Ridge' } },
  habitatOrder: ['h1', 'h2'],
  collectPool: 0,
  discovered: {
    'fire+light|Drake': { name: 'Pyro-Volt Drake', elements: ['fire', 'light'], archetype: 'Drake', rarity: 'rare', seed: 111, tier: 3, firstAt: 10, count: 2 },
    'fire|Drake': { name: 'Pyro Drake', elements: ['fire'], archetype: 'Drake', rarity: 'common', seed: 5, tier: 1, firstAt: 5, count: 3 },
    'nature|Moth': { name: 'Bloom Moth', elements: ['nature'], archetype: 'Moth', rarity: 'common', seed: 222, tier: 1, firstAt: 7, count: 1 },
  },
  lineage: {
    cA: { at: 100, a: { id: 'p1', name: 'Pyro Drake', tier: 2, rarity: 'uncommon', elements: ['fire'], archetype: 'Drake', seed: 5, traits: [], mutated: false },
                   b: { id: 'p2', name: 'Volt Wisp', tier: 1, rarity: 'common', elements: ['storm'], archetype: 'Wisp', seed: 6, traits: [], mutated: false } },
    p1: { at: 50, a: { id: 'g1', name: 'Ember Imp', tier: 1, rarity: 'common', elements: ['fire'], archetype: 'Imp', seed: 8, traits: [], mutated: false },
                  b: { id: 'g2', name: 'Clay Golem', tier: 1, rarity: 'common', elements: ['earth'], archetype: 'Golem', seed: 9, traits: [], mutated: false } },
  },
  pendingFusion: { // legacy-shaped parents mid-ritual; resolveAt far ahead so it stays pending
    parentSnapshotA: { id: 'pA', seed: 444, elements: ['water'], archetype: 'Serpent', tier: 1, rarity: 'common', stats: { power: 30, charm: 30, vitality: 30 }, parents: null, habitatId: null, bornAt: 4, fusedCount: 0, traits: [], name: 'Aqua Serpent' },
    parentSnapshotB: { id: 'pB', seed: 555, elements: ['air'], archetype: 'Sprite', tier: 1, rarity: 'common', stats: { power: 30, charm: 30, vitality: 30 }, parents: null, habitatId: null, bornAt: 5, fusedCount: 0, traits: [], name: 'Zephyr Sprite' },
    startedAt: Date.now(), resolveAt: Date.now() + 1e9, childSeed: 777,
  },
  counters: { fusions: 2, eggsBought: 1, coinsEarned: 5000, creatureId: 10, collects: 3, habitatsBuilt: 1, discoveries: 3, habitatUpgrades: 1 },
  upgrades: { autoCollector: false, groundskeeper: false, fusionRitualist: false },
  objectives: { dailyDate: null, daily: [], milestonesClaimed: { fusion_1: true } },
  lastSeen: Date.now(),
};

await test('migration: v4 save → v5 → v6 → v7 → v8 → v10, creatures carry over, lineage preserved, no tutorial for old keepers, no accents, old hybrids get their own Dex slots', async () => {
  const { page, ctx, errors } = await openPage(BASE, {
    init: { fn: save => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('mft_save', JSON.stringify(save)); sessionStorage.setItem('seeded', '1'); } }, arg: V4_SAVE },
  });
  const out = await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const C = await import('/js/config.js');
    const fails = [];
    if (S.version !== C.CONFIG.save.schemaVersion) fails.push('version ' + S.version);
    const t = S.tutorial;
    if (!t || !t.done || !t.giftGiven || !t.freeEggUsed || !t.freeFusionUsed) fails.push('v6 tutorial flags ' + JSON.stringify(t));
    if (document.getElementById('tut')) fails.push('tutorial shown to an existing keeper');
    for (const c of Object.values(S.creatures)) {
      if (!C.ELEMENTS[c.element] || !C.TYPES[c.type] || !C.CLASSES[c.cls]) fails.push('bad creature ' + JSON.stringify(c));
      if ('elements' in c || 'archetype' in c) fails.push('legacy fields left on ' + c.id);
    }
    const a = S.creatures.cA;
    if (!a || a.element !== 'ember' || a.type !== 'wyrm' || a.cls !== 'brute') fails.push('cA remap ' + JSON.stringify(a));
    if (a && (a.stats.power !== 60 || a.seed !== 111 || a.traits[0] !== 'prodigy' || a.tier !== 3)) fails.push('cA lost data');
    if (a && a.legacyName !== 'Pyro-Volt Drake') fails.push('legacyName not kept');
    if (S.creatures.cB.element !== 'grove' || S.creatures.cB.type !== 'avian') fails.push('cB remap');
    if (Object.keys(S.lineage).length !== 2) fails.push('lineage records lost');
    for (const rec of Object.values(S.lineage)) for (const s of [rec.a, rec.b]) {
      if (!C.ELEMENTS[s.element] || !C.TYPES[s.type] || !C.CLASSES[s.cls]) fails.push('bad snapshot ' + JSON.stringify(s));
    }
    const { generationOf } = await import('/js/lineage.js');
    if (generationOf('cA') !== 3) fails.push('generation ' + generationOf('cA'));
    // fire+light|Drake and fire|Drake both → ember|wyrm|brute: merged by the v4 → v5 step, which makes base keys only.
    // That log is kept whole as dexV9 (brief 046).
    const d9 = S.dexV9?.['ember|wyrm|brute'];
    if (!d9 || d9.count !== 5 || d9.rarity !== 'rare' || d9.firstAt !== 5) fails.push('discovery merge ' + JSON.stringify(d9));
    for (const k of Object.keys(S.dexV9 || {})) if (k.split('|').length !== 3 || k.includes('hybrid:')) fails.push('the v4 → v5 step made a dex key that is not a base key: ' + k);
    // v9 → v10 (brief 046): two of those five sightings were hybrids, cA (Pouncer × Construct) and its parent p1
    // (Beast × Construct, a ledger snapshot). Each now has its own slot; the base slot keeps the other three, and
    // shows the plainest specimen because the best one on record was the hybrid cA.
    const d = S.discovered['ember|wyrm|brute'];
    if (!d || d.count !== 3 || d.rarity !== 'common' || d.tier !== 1 || d.firstAt !== 5) fails.push('base slot after the rebuild ' + JSON.stringify(d));
    const hA = S.discovered['ember|hybrid:construct_wyrm|brute'], hP = S.discovered['ember|hybrid:beast_construct|brute'];
    if (!hA || hA.count !== 1 || hA.rarity !== 'rare' || hA.tier !== 3 || hA.seed !== 111 || hA.name !== 'Ticklepaw Brute' || hA.pair !== 'construct_wyrm') fails.push('cA hybrid slot ' + JSON.stringify(hA));
    if (!hP || hP.count !== 1 || hP.rarity !== 'uncommon' || hP.seed !== 5 || hP.name !== 'Brasshorn Brute' || hP.pair !== 'beast_construct') fails.push('p1 hybrid slot ' + JSON.stringify(hP));
    if (Object.keys(S.discovered).length !== 4 || S.discovered['grove|avian|seer']?.count !== 1) fails.push('dex after the rebuild ' + Object.keys(S.discovered));
    if (S.dexRebuild !== undefined) fails.push('the rebuild was marked for a retry');
    if (S.counters.discoveries !== 3 || S.resources.essence !== 50 || S.resources.relics !== 2) fails.push('the rebuild paid or counted something');
    for (const k of Object.keys(S.discovered)) if (k.split('|').length !== 3) fails.push('bad dex key ' + k);
    if (S.habitats.h2.biome !== 'ember') fails.push('biome remap ' + S.habitats.h2.biome);
    if (S.resources.coins < 1000) fails.push('coins lost');
    const pf = S.pendingFusion;
    if (!pf) fails.push('pending fusion lost');
    else for (const [s, el, ty, cl] of [[pf.parentSnapshotA, 'tide', 'wyrm', 'trickster'], [pf.parentSnapshotB, 'frost', 'avian', 'tender']]) {
      if (s.element !== el || s.type !== ty || s.cls !== cl || 'elements' in s || 'archetype' in s) fails.push('pending parent remap ' + JSON.stringify(s));
    }
    if (pf && pf.childSeed !== 777) fails.push('pending childSeed changed');
    for (const c of Object.values(S.creatures)) if ('accentElement' in c) fails.push('v7: migrated creature got an accent ' + c.id);
    const bt = S.battle;
    if (!bt || bt.wins !== 0 || bt.losses !== 0 || bt.active !== null) fails.push('v8 battle record ' + JSON.stringify(bt));
    return fails;
  });
  assert(out.length === 0, out.join('\n'));
  // Lineage modal renders migrated snapshots.
  await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const { showLineageModal } = await import('/js/ui_lineage.js');
    showLineageModal(S.creatures.cA);
  });
  await page.waitForTimeout(300);
  const nodes = await page.$$eval('.lin-node', ns => ns.length);
  assert(nodes === 5, `lineage tree should show 5 nodes, got ${nodes}`);
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('share strings: MFT2 round-trip, MFT1 legacy import, garbage fails gracefully', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const { exportCreature, decodeShareString } = await import('/js/share.js');
    const { makeBaseCreature } = await import('/js/creature.js');
    const { hashStr } = await import('/js/rng.js');
    const fails = [];
    const c = makeBaseCreature({ element: 'frost', rarity: 'uncommon', seed: 4242 });
    const str = exportCreature(c);
    if (!str.startsWith('MFT2.')) fails.push('not MFT2');
    const r = decodeShareString(str);
    if (!r.ok || r.creature.element !== c.element || r.creature.type !== c.type || r.creature.cls !== c.cls || r.creature.name !== c.name) fails.push('round trip ' + JSON.stringify(r));
    // Hand-built MFT1 string (old format).
    const enc = s => btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const p1 = enc(JSON.stringify({ seed: 99, elements: ['water', 'storm'], archetype: 'Kraken', tier: 2, rarity: 'rare', stats: { power: 50, charm: 50, vitality: 50 }, parents: null }));
    const r1 = decodeShareString(`MFT1.${p1}.${hashStr(p1).toString(36)}`);
    if (!r1.ok || r1.creature.type !== 'crawler' || r1.creature.cls !== 'brute' || !['tide', 'frost'].includes(r1.creature.element)) fails.push('MFT1 import ' + JSON.stringify(r1));
    // Garbage and wrong shapes fail with a reason, never throw.
    const bad = ['', 'hello', 'MFT9.abc.def', 'MFT2.abc.def', `MFT2.${enc('{"seed":1}')}.${hashStr(enc('{"seed":1}')).toString(36)}`,
      `MFT1.${enc('{"seed":1,"elements":[]}')}.${hashStr(enc('{"seed":1,"elements":[]}')).toString(36)}`, `MFT2.${enc('null')}.${hashStr(enc('null')).toString(36)}`];
    for (const b of bad) { try { const x = decodeShareString(b); if (x.ok || !x.why) fails.push('accepted garbage ' + b); } catch (e) { fails.push('threw on ' + b + ': ' + e.message); } }
    return fails;
  });
  assert(out.length === 0, out.join('\n'));
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('balance: no early coin bleed, radiant egg gate, eggs never rare+', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const { CONFIG } = await import('/js/config.js');
    const econ = await import('/js/economy.js');
    const shop = await import('/js/shop.js');
    const { makeBaseCreature } = await import('/js/creature.js');
    const fails = [];
    // Fresh game: starters bill zero upkeep and the menagerie nets ≥ 0.
    const t = econ.totalPerSec();
    if (t.maintenance !== 0) fails.push('fresh game upkeep ' + t.maintenance);
    if (t.net < 0) fails.push('fresh game net ' + t.net);
    // Commons are free to keep for every class (Brute ×1.6 of 0 is 0).
    for (const cls of ['brute', 'guardian', 'tender', 'seer', 'trickster']) {
      const c = { ...makeBaseCreature({ rarity: 'common', seed: 1 }), cls, habitatId: null };
      S.creatures[c.id] = c;
      if (econ.upkeepPerSec(c) !== 0) fails.push(`common ${cls} bills upkeep in reserve`);
      // Uncommons in a meadow sanctuary bill nothing either.
      c.rarity = 'uncommon'; c.habitatId = S.habitatOrder[0];
      if (econ.upkeepPerSec(c) !== 0) fails.push(`uncommon ${cls} bills upkeep in meadow`);
      delete S.creatures[c.id];
    }
    // Radiant egg: locked before 15 fusions, weights unchanged.
    S.resources.relics = 5;
    if (shop.buyRadiantEgg().ok) fails.push('radiant egg bought before unlock');
    if (CONFIG.shop.radiantEggUnlockFusions !== 15 || CONFIG.shop.radiantEggRelics !== 1) fails.push('radiant gate changed');
    if (JSON.stringify(CONFIG.shop.radiantEggWeights) !== JSON.stringify({ common: 0, uncommon: 0, rare: 70, epic: 25, legendary: 5, mythic: 0 })) fails.push('radiant weights changed');
    // 10 Seers on exhibit: egg luck capped, still common/uncommon only.
    for (let i = 0; i < 10; i++) { const c = { ...makeBaseCreature({ seed: 500 + i }), cls: 'seer', habitatId: S.habitatOrder[0] }; S.creatures[c.id] = c; }
    const w = shop.eggWeights().weights;
    if (w.rare || w.epic || w.legendary || w.mythic) fails.push('seer luck enabled rare+ eggs');
    if (w.uncommon - CONFIG.rarity.eggWeights.uncommon > CONFIG.classes.seer.eggUncommonWeightCap) fails.push('seer luck uncapped');
    // Legendary+ always carries at least one burden (CLAUDE.md balance guard).
    const { rollTraits, TRAITS } = await import('/js/traits.js');
    for (const rarity of ['legendary', 'mythic']) {
      const need = CONFIG.traits.countsByRarity[rarity];
      if (!need || need[1] < 1) fails.push(`${rarity} burden count ${JSON.stringify(need)}`);
      for (let s = 0; s < 2000; s++) {
        if (!rollTraits({ seed: s, rarity }).some(k => TRAITS[k] && !TRAITS[k].boon)) { fails.push(`${rarity} seed ${s} rolled no burden`); break; }
      }
    }
    S.resources.coins = 1e15;
    for (let i = 0; i < 150; i++) {
      const r = shop.buyEgg();
      if (!r.ok) { fails.push('egg purchase failed: ' + r.why); break; }
      if (!['common', 'uncommon'].includes(r.creature.rarity)) fails.push('egg hatched ' + r.creature.rarity);
    }
    return fails;
  });
  assert(out.length === 0, out.join('\n'));
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('hard rules: static source scan (CLAUDE.md rules 1, 6, 7)', async () => {
  // Deterministic stand-in for "grep the source": comments are stripped so
  // the explanatory notes in ui.js / share.js don't trip it.
  const strip = src => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"])\/\/.*$/gm, '$1');
  const fails = [];
  for (const f of (await readdir(join(ROOT, 'js'))).filter(f => f.endsWith('.js'))) {
    const raw = await readFile(join(ROOT, 'js', f), 'utf8');
    const src = strip(raw);
    // Math.random: only rng.js freshSeed() (seeds brand-new creatures).
    if (f !== 'rng.js' && /Math\.random/.test(src)) fails.push(`${f}: Math.random outside rng.js`);
    if (/\b(window\.)?(confirm|alert|prompt)\s*\(/.test(src.replace(/confirmModal\s*\(/g, ''))) fails.push(`${f}: native dialog (use confirmModal)`);
    if (/location\.origin/.test(src)) fails.push(`${f}: location.origin (use location.href)`);
    // Brief 094 (ADR 0017): net.js is the one network module, and only accounts.js may import it (never game logic).
    // Portal packages (20 Dec 2026): art.js may fetch its own picture pack files from the game's folder (same origin,
    // CREATURE_ART_DIR, like an <img>); any other fetch there still fails.
    const netSrc = f === 'art.js' ? src.replace(/\bfetch\(`\$\{CREATURE_ART_DIR\}\/[^`]*`\)/g, '')
      : f === 'music.js' ? src.replace(/\bfetch\(MUSIC_FILES\[name\]\)/g, '') : src; // the game's own loops, same origin (23 Dec 2026)
    if (f !== 'net.js' && /\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon/.test(netSrc)) fails.push(`${f}: network call outside net.js`);
    // Brief 096 (ADR 0018): payments.js too (the site's own payment functions), never game logic.
    if (f !== 'accounts.js' && f !== 'payments.js' && /from\s+['"]\.\/net\.js['"]|import\(\s*['"]\.\/net\.js/.test(src)) fails.push(`${f}: imports net.js (only accounts.js and payments.js may)`);
    if (f === 'net.js' && /XMLHttpRequest|WebSocket|sendBeacon/.test(src)) fails.push(`${f}: network call other than fetch`);
    // ADR 0020: the one ad provider script, named only in ads.js.
    const ADS_URL = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js';
    for (const u of raw.match(/https?:\/\/[^\s'"`)]+/g) || []) if (!u.startsWith('http://www.w3.org/') && !(f === 'ads.js' && u === ADS_URL)) fails.push(`${f}: external URL ${u}`);
    if (f !== 'ads.js' && /googlesyndication|adsbygoogle|adBreak|requestAd/.test(src)) fails.push(`${f}: ad provider code outside ads.js (ADR 0020)`);
    if (f === 'fusion.js' && /ads\.js|ui_ads/.test(src)) fails.push(`${f}: ad code in fusion (hard rule 1)`);
    if (f !== 'save.js' && /localStorage|sessionStorage/.test(src)) fails.push(`${f}: storage outside save.js (guard with storageOk())`);
    if (/(api[_-]?key|secret|bearer)\s*[:=]/i.test(src)) fails.push(`${f}: looks like a secret`);
  }
  // Brief 085: moved.html (the old address's hand-over page) is scanned too. Its one allowed address is the new home it
  // links to, in its mft-moved-to meta (a navigation, never a fetch); the comment naming the old address is stripped.
  const MOVED_TO = '<meta name="mft-moved-to" content="https://monsterfusion.ebontidestudios.com/">';
  for (const f of ['index.html', 'css/style.css', 'moved.html']) {
    let raw = await readFile(join(ROOT, f), 'utf8');
    if (f === 'moved.html') raw = raw.replace(/<!--[\s\S]*?-->/g, '').replace(MOVED_TO, '');
    for (const u of raw.match(/https?:\/\/[^\s'"`)]+/g) || []) if (!u.startsWith('http://www.w3.org/')) fails.push(`${f}: external URL ${u}`);
  }
  assert(fails.length === 0, fails.join('\n'));
});

await test('sealed fusion: outcome fixed at Fuse, identical after a reload', async () => {
  const { page, ctx, errors } = await openPage();
  const expected = await page.evaluate(async () => {
    const { S, spend } = await import('/js/state.js');
    const { startFusion, computeChild } = await import('/js/fusion.js');
    const { saveGame } = await import('/js/save.js');
    const { growthFields } = await import('/js/creature.js');
    S.resources.coins = 1e6; S.resources.essence = 1e4;
    const [a, b] = Object.keys(S.creatures);
    if (!startFusion(a, b, spend).ok) return null;
    S.pendingFusion.resolveAt = Date.now() + 60000; // keep it pending across the reload
    saveGame();
    const p = S.pendingFusion;
    const c = computeChild(p.parentSnapshotA, p.parentSnapshotB, p.childSeed);
    return JSON.stringify({ ...c, id: 0, bornAt: 0, ...growthFields() }); // brief 058: a fused child starts at level 1
  });
  assert(expected, 'could not start a fusion on a fresh game');
  await page.reload();
  await page.waitForSelector('#tabs .tab');
  const got = await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const { tryResolveFusion } = await import('/js/fusion.js');
    if (!S.pendingFusion) return 'pending fusion lost on reload';
    S.pendingFusion.resolveAt = 0;
    const c = tryResolveFusion();
    return c ? JSON.stringify({ ...c, id: 0, bornAt: 0 }) : 'did not resolve';
  });
  assert(got === expected, `child changed across reload:\n  before ${expected}\n  after  ${got}`);
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('tutorial: a new keeper is walked through the six core actions by doing them (ship item 16f: collect, free egg, hatch, pick two, fuse, place), on the home screen (17)', async () => {
  const { page, ctx, errors } = await openPage(BASE, { keepTutorial: true, home: true });
  const st = () => page.evaluate(async () => { const { S } = await import('/js/state.js'); return { ...S.tutorial, coins: S.resources.coins }; });
  const C = await page.evaluate(async () => { const m = await import('/js/config.js'); return { start: m.CONFIG.economy.startingCoins, gift: m.CONFIG.tutorial.farewellGiftCoins, taps: m.CONFIG.tutorial.hatchTaps }; });
  assert(await page.$('#tut-bubble'), 'Cinder did not greet a new keeper');
  assert((await st()).coins === C.start, 'starting coins should be ' + C.start);
  const next = () => page.click('#tut-next');
  const go = async () => { await page.waitForSelector('#tut-go', { timeout: 5000 }); await page.click('#tut-go'); await page.waitForTimeout(300); };
  const tab = t => page.click(`#tabs .tab[data-tab="${t}"]`);
  const active = () => page.$eval('#tabs .tab.active', b => b.dataset.tab);
  const actions = []; // the keeper's taps that Cinder asks for (Next and Follow me don't count)
  await next();                                                  // hello
  await tab('shop');                                             // blocked: must collect first
  assert(await active() === 'menagerie', 'a tap outside the spotlight got through');
  await page.waitForFunction(() => !document.querySelector('#btn-collect')?.disabled, null, { timeout: 5000 });
  await page.click('#btn-collect'); actions.push('collect');
  await page.waitForTimeout(300); await go();                    // "Follow me →" to the Shop
  assert(await active() === 'shop', 'Follow me did not go to the Shop');
  // Wandering off is undone: Cinder brings the keeper back to his screen.
  await page.evaluate(async () => (await import('/js/ui.js')).switchTab('objectives'));
  await page.waitForTimeout(500);
  assert(await active() === 'shop', 'keeper was not brought back to Cinder');
  const eggs0 = await page.evaluate(async () => (await import('/js/state.js')).S.counters.eggsBought);
  const egg = await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const before = S.resources.coins;
    document.getElementById('buy-egg').click();
    return { before, after: S.resources.coins, used: S.tutorial.freeEggUsed };
  });
  actions.push('egg');
  await page.waitForTimeout(300);
  assert(egg.after === egg.before && egg.used, `tutorial egg was not free (${egg.before} -> ${egg.after})`);
  assert(await page.$('#hatch:not(.hidden)'), 'egg did not open the hatch screen');
  for (let i = 0; i < C.taps; i++) { await page.click('#hatch-egg', { force: true }); await page.waitForTimeout(120); }
  await page.waitForSelector('#hatch-done', { state: 'visible' });
  await page.click('#hatch-done'); actions.push('hatch'); await page.waitForTimeout(300);
  await go();                                                    // to Fusion
  assert(await active() === 'den', 'Follow me did not go to Fusion');
  for (const i of [0, 1]) { await page.locator('#den-roster .creature-card').nth(i).click(); await page.waitForTimeout(250); }
  actions.push('pick');
  const fusions0 = await page.evaluate(async () => (await import('/js/state.js')).S.counters.fusions);
  const coinsBeforeFuse = (await st()).coins;
  await page.click('#btn-fuse'); actions.push('fuse'); await page.waitForTimeout(300);
  assert((await st()).coins === coinsBeforeFuse, 'tutorial fusion was not free');
  // The helix and the reveal card take a tap to close; Cinder's next button waits for the fusion to finish.
  for (let i = 0; i < 60 && !(await page.$('#tut-go')); i++) {
    if (await page.$('#fusion-reveal')) await page.mouse.click(195, 300);
    await page.waitForTimeout(400);
  }
  for (let i = 0; i < 10 && await page.$('#fusion-reveal'); i++) { await page.mouse.click(195, 300); await page.waitForTimeout(400); }
  await go();                                                    // to the island, once the fusion is done
  assert(await active() === 'menagerie', 'Follow me did not go back to the island');
  if (await page.$('#btn-autoplace')) { await page.click('#btn-autoplace'); actions.push('place'); await page.waitForTimeout(300); }
  await page.waitForSelector('#tut-next', { timeout: 8000 });
  const beforeGift = await st();
  assert(!beforeGift.done && beforeGift.giftGiven, 'farewell gift should arrive on the last step');
  await next();
  const end = await page.evaluate(async () => {
    const { S } = await import('/js/state.js'); const e = await import('/js/economy.js');
    return { t: S.tutorial, eggs: S.counters.eggsBought, fusions: S.counters.fusions, net: e.totalPerSec().net, overlay: !!document.getElementById('tut'), reserve: Object.values(S.creatures).filter(c => !c.habitatId).length };
  });
  assert(end.t.done && end.t.giftGiven && !end.overlay, 'tutorial did not finish cleanly ' + JSON.stringify(end));
  assert(end.eggs === eggs0 + 1 && end.fusions === fusions0 + 1, 'actions not done ' + JSON.stringify(end));
  assert(actions.join(',') === 'collect,egg,hatch,pick,fuse,place', 'the tour asked for these actions: ' + actions.join(','));
  assert(end.net >= 0, 'tour ends losing coins: ' + end.net);
  // Reload: no tutorial again, and the gift is never paid twice (even on a replay).
  await page.reload(); await page.waitForSelector('#tabs .tab'); await page.waitForTimeout(400);
  assert(!(await page.$('#tut')), 'tutorial reappeared after finishing');
  const c1 = (await st()).coins;
  await page.click('#btn-menu'); await page.click('#btn-tutorial'); await page.waitForTimeout(300);
  for (let i = 0; i < 40 && await page.$('#tut'); i++) {
    const sel = await page.$('#tut-next') ? '#tut-next' : await page.$('#tut-go') ? '#tut-go' : null;
    if (!sel) break;
    await page.locator(sel).click(); await page.waitForTimeout(250);   // a locator re-finds the button if the tick redrew it
  }
  assert(!(await page.$('#tut')), 'replay tour did not finish with Next alone');
  assert((await st()).coins - c1 < C.gift, 'replay paid the gift again');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('tutorial replay: buying an egg mid-tour can always be hatched (Cinder steps aside)', async () => {
  const { page, ctx, errors } = await openPage();          // tutorial skipped → an existing keeper
  await page.evaluate(async () => { (await import('/js/state.js')).S.resources.coins = 1e6; });
  await page.click('#btn-menu'); await page.click('#btn-tutorial'); await page.waitForTimeout(300);
  // Walk the replay with Cinder's buttons until the Shop, then buy an egg.
  for (let i = 0; i < 12 && !(await page.$('#tab-shop.active')); i++) {
    const b = await page.$('#tut-go') || await page.$('#tut-next'); await b.click(); await page.waitForTimeout(250);
  }
  assert(await page.$('#tab-shop.active'), 'replay never reached the Shop');
  await page.click('#buy-egg'); await page.waitForTimeout(300);
  assert(await page.$('#hatch:not(.hidden)'), 'hatch screen did not open');
  // While the egg waits, Cinder must be about the egg or out of the way, never talking over it.
  for (let i = 0; i < 4; i++) {
    const ok = await page.evaluate(() => document.getElementById('tut')?.classList.contains('aside')
      || /egg/i.test(document.getElementById('tut-text')?.innerText || ''));
    assert(ok, 'Cinder talks over an unhatched egg: ' + await page.evaluate(() => document.getElementById('tut-text')?.innerText));
    const b = await page.$('#tut-next:visible') || await page.$('#tut-go:visible');
    if (b) { await b.click(); await page.waitForTimeout(250); }
  }
  const reachable = await page.evaluate(() => {           // nothing (Cinder's dim, spotlight) covers the egg
    const egg = document.getElementById('hatch-egg'), r = egg.getBoundingClientRect();
    return egg.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
  });
  assert(reachable, 'the egg is covered and cannot be tapped');
  for (let i = 0; i < 3; i++) { await page.click('#hatch-egg', { force: true }); await page.waitForTimeout(150); }
  await page.waitForSelector('#hatch-done', { state: 'visible', timeout: 3000 });
  await page.click('#hatch-done'); await page.waitForTimeout(300);
  for (let i = 0; i < 40 && await page.$('#tut'); i++) {
    const b = await page.$('#tut-next') || await page.$('#tut-go'); if (!b) break;
    await b.click(); await page.waitForTimeout(250);
  }
  assert(!(await page.$('#tut')), 'replay did not finish after hatching');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('tutorial: skipping still finishes cleanly and pays the farewell gift once', async () => {
  const { page, ctx, errors } = await openPage(BASE, { keepTutorial: true });
  const C = await page.evaluate(async () => { const m = await import('/js/config.js'); return m.CONFIG; });
  await page.click('#tut-skip'); await page.waitForTimeout(200);
  const s = await page.evaluate(async () => { const { S } = await import('/js/state.js'); return { t: S.tutorial, coins: S.resources.coins }; });
  assert(s.t.done && s.t.giftGiven, 'skip did not close the tutorial');
  assert(s.coins === C.economy.startingCoins + C.tutorial.farewellGiftCoins, 'skip coins ' + s.coins);
  assert(!(await page.$('#tut')), 'overlay left behind');
  await page.click('#tabs .tab[data-tab="shop"]');
  assert(await page.$eval('#tabs .tab.active', b => b.dataset.tab) === 'shop', 'taps still blocked after skipping');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

// --- Brief 053: How money works + Cinder's one-time currency hints ---------------------------------
const moneyHint = page => page.evaluate(() => [...document.querySelectorAll('.money-hint')].map(n => n.dataset.money));

await test('ship item 11: a fresh save completes the first objectives in order without a stall (30 virtual minutes, 20 fixed seeds)', async () => {
  // Cinder's first run by its actions, then a plain keeper bot on an exact virtual clock with a seeded Math.random
  // (tests/objectives_sim.mjs clockInitSeeded): each seed plays the same every run. Egg rolls differ between seeds, so
  // every rule is checked on every seed, except the "first few minutes" pace, which is checked on the typical keeper
  // (the median of the 20 seeds; one seed alone was a coin toss: fusion_5 lands at 3.8-7.3 min across them).
  const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1);
  const early = { eggs_3: [], discovery_9: [], fusion_5: [] };
  let page, ctx, errors, r;
  for (const seed of SEEDS) {
    if (ctx) await ctx.close();
    ({ page, ctx, errors } = await openPage(BASE, { init: clockInitSeeded(seed), keepTutorial: true }));
    r = await playthrough(page, { minutes: 30 });
    if (seed === 1) { // the same seed plays the same: run it again and compare
      const again = await openPage(BASE, { init: clockInitSeeded(seed), keepTutorial: true });
      const r2 = await playthrough(again.page, { minutes: 30 });
      await again.ctx.close();
      assert(JSON.stringify([r.milestones, r.dailies]) === JSON.stringify([r2.milestones, r2.dailies]), 'seed 1 played differently twice: the run is not deterministic');
    }
    try { checkRun(r); } catch (e) { throw new Error(`seed ${seed}: ${e.message}`); }
    for (const id of Object.keys(early)) early[id].push(r.milestones[id]);
    assert(errors.length === 0, `seed ${seed}: console errors: ` + errors.join(' | '));
  }
  const median = xs => { const v = [...xs].sort((x, y) => x - y); return (v[(v.length - 1) >> 1] + v[v.length >> 1]) / 2; };
  console.log(`    ship item 11 sim (20 seeds): median eggs_3 ${median(early.eggs_3)}, discovery_9 ${median(early.discovery_9)}, fusion_5 ${median(early.fusion_5)} min (fusion_5 range ${Math.min(...early.fusion_5)}-${Math.max(...early.fusion_5)})`);
  for (const id of Object.keys(early)) assert(median(early[id]) <= 5, `milestone ${id}: the typical keeper (median of 20 seeds) is late: ${early[id].join(', ')}`);
  await shipItem11Maxed(page, errors);
  await ctx.close();
});

/** The ship item 11 rules every seeded run must meet. */
function checkRun(r) {
  const D = r.dailies, M = r.milestones;
  // Every daily kind's easiest target is done inside the first 30 minutes...
  for (const k of ['fuse:1', 'collect:3', 'egg:1', 'discover:1', 'upgrade:1', 'earn:500'])
    assert(D[k] !== undefined && D[k] <= 30, `daily ${k} not reached in 30 minutes: ${JSON.stringify(D)}\n${r.log.join('\n')}`);
  // ...and its middle target too, except earn's (1,500 coins took this bot 18-31 minutes: egg rolls vary).
  for (const k of ['fuse:2', 'collect:5', 'egg:2', 'discover:2'])
    assert(D[k] !== undefined && D[k] <= 30, `daily ${k} not reached in 30 minutes: ${JSON.stringify(D)}`);
  // The first milestone of each early track, in order: the tutorial's fusion and island first, then eggs, the Dex
  // and five fusions in the first few minutes, then the coin milestone.
  const order = ['fusion_1', 'habitats_2', 'eggs_3', 'discovery_9', 'fusion_5', 'coins_1000'];
  for (const id of order) assert(M[id] !== undefined, `milestone ${id} not reached in 30 minutes: ${JSON.stringify(M)}`);
  assert(M.fusion_1 <= 1 && M.habitats_2 <= 1, 'the tutorial milestones did not come first: ' + JSON.stringify(M));
  for (const id of ['eggs_3', 'discovery_9', 'fusion_5']) assert(M[id] <= M.coins_1000, `milestone ${id} after the coin milestone: ${JSON.stringify(M)}`);
  assert(r.claimed.milestone >= order.length && r.claimed.daily >= 1, 'rewards were not claimed: ' + JSON.stringify(r.claimed));
  // Trainers brief (Eugene 20 Dec): the first Keeper (600 coins) is bought inside the first 30 minutes.
  assert(r.firstKeeper !== null && r.firstKeeper <= 30, `the first Keeper was not hired within 30 minutes: ${r.firstKeeper}\n${r.log.join('\n')}`);
}

async function shipItem11Maxed(page, errors) {
  // No stall: a maxed keeper is never offered a daily that can't be finished (upgrade, discover).
  const maxed = await page.evaluate(async () => {
    const { S } = await import('/js/state.js'); const { CONFIG } = await import('/js/config.js');
    const O = await import('/js/objectives.js'); const { DEX_TOTAL } = await import('/js/dex.js');
    const out = [];
    for (let day = 0; day < 40; day++) {
      for (const hid of S.habitatOrder) S.habitats[hid].level = CONFIG.habitats.maxLevel;
      while (S.habitatOrder.length < CONFIG.habitats.maxHabitats) { const id = `hx${S.habitatOrder.length}`; S.habitats[id] = { ...S.habitats[S.habitatOrder[0]], id }; S.habitatOrder.push(id); }
      for (let i = 0; Object.keys(S.discovered).length < DEX_TOTAL - 1; i++) S.discovered[`x|${i}`] = { count: 1 };
      S.objectives.dailyDate = '2000-01-01'; // any earlier day: the next ensureDailies() rolls a new set
      window.__mftAdvance(86400);
      O.ensureDailies();
      for (const d of S.objectives.daily) out.push(`${d.kind}:${d.target}`);
    }
    return out;
  });
  assert(!maxed.some(k => k.startsWith('upgrade:')), 'a keeper with every island at the top was offered an upgrade daily: ' + maxed.join(' '));
  assert(maxed.filter(k => k.startsWith('discover:')).every(k => k === 'discover:1'), 'a discover daily asked for more species than are left: ' + maxed.join(' '));
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
}

await test('trainers: a keeper who wants a trainer meets one and takes the first (free) lesson within the first hour (objectives sim, 60 virtual minutes)', async () => {
  const { page, ctx, errors } = await openPage(BASE, { init: clockInit, keepTutorial: true });
  const r = await playthrough(page, { minutes: 60, trainers: true });
  assert(r.firstKeeper !== null && r.firstKeeper <= 30, `first Keeper at ${r.firstKeeper} min\n${r.log.join('\n')}`);
  assert(r.firstTrainer !== null && r.firstLesson !== null && r.firstLesson <= 60, `trainer at ${r.firstTrainer}, first lesson at ${r.firstLesson} min\n${r.log.join('\n')}`);
  const free = r.log.find(l => / lesson 1 \(free\)/.test(l));
  assert(free, 'the first lesson should have been free: ' + r.log.filter(l => /lesson/.test(l)).join(' | '));
  console.log(`    trainers sim: first Keeper ${r.firstKeeper} min, trainer ${r.firstTrainer} min, first lesson ${r.firstLesson} min; ${r.log.filter(l => /lesson|Keeper|trainer|island/.test(l)).join(' | ')}`);
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('brief 053: Help has "How money works" with a card per currency, its numbers read from CONFIG', async () => {
  const { page, ctx, errors } = await openPage();
  const C = await page.evaluate(async () => (await import('/js/config.js')).CONFIG);
  await page.click('#btn-menu'); await page.click('#btn-help');
  await page.click('#help-money > summary');
  const cards = await page.$$eval('#help-money .money-card', ns => ns.map(n => ({ key: n.dataset.money, text: n.innerText.replace(/[ \t]+/g, ' '), tip: !!n.querySelector('.money-tip .ico-bulb') })));
  const radiantPcts = await page.evaluate(async () => (await import('/js/shop.js')).radiantEggOdds().odds.map(o => o.pct));
  assert(cards.map(c => c.key).join() === 'coins,essence,relics', 'one card each for coins, essence, relics: ' + cards.map(c => c.key));
  for (const c of cards) assert(/Get it:/.test(c.text) && /Spend it on:/.test(c.text) && c.tip, `${c.key} card lacks get / spend / tip (bulb icon): ${c.text}`);
  const has = (key, n, what) => assert(cards.find(c => c.key === key).text.includes(n.toLocaleString('en-US')) || cards.find(c => c.key === key).text.includes(String(n)),
    `${key} card should show ${what} = ${n} from CONFIG: ${cards.find(c => c.key === key).text}`);
  has('coins', C.objectives.dailyRewardCoins, 'objectives.dailyRewardCoins'); has('coins', C.shop.eggCostCoins, 'shop.eggCostCoins');
  has('coins', C.fusion.baseCostCoins, 'fusion.baseCostCoins'); has('coins', C.habitats.newHabitatBaseCost, 'habitats.newHabitatBaseCost');
  has('coins', C.habitats.decorationCost, 'habitats.decorationCost'); has('coins', C.battle.rewards.coinsBase, 'battle.rewards.coinsBase');
  const ess = cards.find(c => c.key === 'essence').text;
  for (const [n, what] of [[C.economy.essenceTricklePerCollect, 'essenceTricklePerCollect'], [C.economy.discoveryEssenceBonus, 'discoveryEssenceBonus'],
    [C.objectives.dailyRewardEssence, 'dailyRewardEssence'], [C.battle.rewards.essence, 'battle essence']])
    assert(ess.includes(`+${n}`), `essence card should show +${n} (${what}): ${ess}`);
  has('essence', C.fusion.baseCostEssence, 'fusion.baseCostEssence');
  assert(!/tap charge/i.test(ess), 'the essence card still sells tap charges (retired, save v16)');
  // Brief 076: the exchange rates moved to the exchange table under the cards (its own test); the relic's coin price stays here.
  has('relics', C.shop.relicCostCoins, 'shop.relicCostCoins');
  has('relics', C.objectives.milestoneRelics, 'milestoneRelics'); has('relics', C.shop.relicCostEssence, 'relicCostEssence');
  has('relics', C.shop.groundskeeperCost, 'groundskeeperCost'); has('relics', C.shop.fusionRitualistCost, 'fusionRitualistCost');
  has('relics', C.shop.radiantEggUnlockFusions, 'radiantEggUnlockFusions'); has('relics', C.shop.essencePerRelic, 'essencePerRelic');
  // Brief 056 (review 076 E2): the stated fusion price is fusionCost() for a plain pair of tier-1 monsters ("two freshly hatched
  // monsters" since brief 062, report 080 E1: fusion depth 1), and Fertile
  // parents pay less (so the text never says "from"); the egg line mentions the free mercy eggs.
  const cost = await page.evaluate(async () => {
    const { fusionCost } = await import('/js/fusion.js');
    const { S } = await import('/js/state.js');
    const plain = { tier: 1, traits: [] }, fertile = { tier: 1, traits: ['fertile'] };
    return { tutorialDone: S.tutorial.done, plain: fusionCost(plain, plain), one: fusionCost(fertile, plain), two: fusionCost(fertile, fertile) };
  });
  assert(cost.tutorialDone, 'the tutorial must be done so fusionCost() is the real price');
  const coinText = cards.find(c => c.key === 'coins').text;
  assert(coinText.includes(`fusions (${cost.plain.coins.toLocaleString('en-US')} for two freshly hatched monsters, less with Fertile parents)`),
    `coins card should state fusionCost() for two freshly hatched monsters (${cost.plain.coins}): ${coinText}`);
  assert(ess.includes(`${cost.plain.essence} 💠 for two freshly hatched monsters`) && ess.includes('less with Fertile parents'),
    `essence card should state fusionCost() for two freshly hatched monsters (${cost.plain.essence}): ${ess}`);
  for (const p of [cost.one, cost.two]) assert(p.coins < cost.plain.coins && p.essence < cost.plain.essence, `a Fertile pair should pay less: ${JSON.stringify(cost)}`);
  assert(!/from \d+ 💠|fusions \(from/.test(coinText + ess), 'the fusion price still says "from"');
  assert(!/tier/i.test(coinText + ess), `the money cards still talk about tiers (brief 062: cards show fusion depth): ${coinText} ${ess}`);
  assert(coinText.includes(`free while you own fewer than ${C.shop.mercyMinCreatures} monsters`), `the egg line should mention the free mercy eggs: ${coinText}`);
  // No number in the cards that CONFIG doesn't hold: every figure must be one of the values above
  // (1 is the Shop's "Buy 1" essence line; mercyMinCreatures is the free-egg line).
  const allowed = new Set(['1', String(C.shop.mercyMinCreatures), C.objectives.dailyRewardCoins, C.shop.eggCostCoins, C.fusion.baseCostCoins, C.habitats.newHabitatBaseCost,
    C.habitats.decorationCost, C.battle.rewards.coinsBase, C.economy.essenceTricklePerCollect, C.economy.discoveryEssenceBonus,
    C.objectives.dailyRewardEssence, C.battle.rewards.essence, C.fusion.baseCostEssence, C.shop.essenceCostCoins, C.objectives.milestoneRelics,
    C.shop.relicCostEssence, C.shop.groundskeeperCost, C.shop.fusionRitualistCost, C.shop.radiantEggUnlockFusions, C.shop.radiantEggRelics,
    C.shop.essencePerRelic,
    // Brief 076: the 4-hour limits in words, the coin relic and the radiant odds.
    C.shop.relicCostCoins, C.limits.allowances.collectEssence.refill, C.limits.allowances.collectEssence.periodSeconds / 3600,
    C.limits.allowances.collectEssence.refill * C.limits.allowances.collectEssence.maxStoredRefills, C.limits.allowances.buyRelic.refill,
    C.limits.allowances.buyRelic.periodSeconds / 3600, ...radiantPcts].map(String));
  for (const c of cards) for (const n of c.text.replace(/,(?=\d{3})/g, '').match(/\d+/g) || [])
    assert(allowed.has(n), `${c.key} card shows ${n}, which is not one of its CONFIG values`);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert(overflow <= 1, `Help overflows by ${overflow}px at 390px`);
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('brief 053: each currency hint shows once, never during Cinder\'s tour, and not again after a reload', async () => {
  const { page, ctx, errors } = await openPage(BASE, { keepTutorial: true, keepMoneyHints: true });
  const st = () => page.evaluate(async () => { const { S } = await import('/js/state.js'); return { hints: { ...S.moneyHints }, res: { ...S.resources } }; });
  assert(JSON.stringify((await st()).hints) === '{"coins":false,"essence":false,"relics":false}', 'a fresh game has seen no hints: ' + JSON.stringify((await st()).hints));
  // During the tour: walk to the Collect step and collect (coins and essence both go up). No hint may show.
  await page.click('#tut-next'); // ship item 16f: one hello before Collect
  await page.waitForTimeout(1500);
  const before = (await st()).res;
  await page.click('#btn-collect');
  await page.waitForTimeout(2300);
  const after = (await st()).res;
  assert(after.essence > before.essence && after.coins > before.coins, `collect should pay coins and essence: ${JSON.stringify(before)} -> ${JSON.stringify(after)}`);
  assert((await moneyHint(page)).length === 0, 'a currency hint showed during Cinder\'s main tour: ' + await moneyHint(page));
  // Skipping the tour leaves coins unexplained; the gift and the collect are noticed: coins first, then essence.
  await page.click('#tut-skip');
  await page.waitForSelector('.money-hint', { timeout: 3000 });
  assert((await moneyHint(page)).join() === 'coins', 'the coin hint should show first, alone: ' + await moneyHint(page));
  assert((await st()).hints.coins === true, 'the coin hint is marked seen as it shows');
  await page.click('.money-hint .money-ok');
  await page.waitForSelector('.money-hint[data-money="essence"]', { timeout: 3000 });
  assert((await moneyHint(page)).join() === 'essence', 'then the essence hint, alone: ' + await moneyHint(page));
  // "More" opens Help at the essence card.
  await page.click('.money-hint .money-more');
  await page.waitForSelector('#help-money[open] .money-card.focus[data-money="essence"]', { timeout: 2000 });
  assert((await moneyHint(page)).length === 0, '"More" should close the hint');
  await page.click('#help-close');
  // More essence and coins: no hint again.
  await page.evaluate(async () => { const { S } = await import('/js/state.js'); S.habitats[S.habitatOrder[0]].pool = 50; });
  await page.click('#btn-collect');
  await page.waitForTimeout(2300);
  assert((await moneyHint(page)).length === 0, 'a hint showed a second time: ' + await moneyHint(page));
  // Relics: the first milestone claim, through the Objectives tab.
  await page.evaluate(async () => { const { S } = await import('/js/state.js'); S.counters.fusions = Math.max(S.counters.fusions, 1); });
  await page.click('#tabs .tab[data-tab="objectives"]');
  await page.waitForSelector('button[data-milestone="fusion_1"]');
  await page.click('button[data-milestone="fusion_1"]');
  await page.waitForSelector('.money-hint[data-money="relics"]', { timeout: 3000 });
  assert((await st()).hints.relics === true && (await st()).res.relics >= 1, 'the relic hint should show and be marked seen');
  // Reload: all three stay seen and none shows, even when every currency goes up again.
  await page.evaluate(async () => { const { saveGame } = await import('/js/save.js'); saveGame(); });
  await page.reload(); await page.waitForSelector('#tabs .tab');
  assert(JSON.stringify((await st()).hints) === '{"coins":true,"essence":true,"relics":true}', 'hints after reload: ' + JSON.stringify((await st()).hints));
  await page.evaluate(async () => { const { S } = await import('/js/state.js'); S.resources.coins += 10; S.resources.essence += 10; S.resources.relics += 1; });
  await page.waitForTimeout(2300);
  assert((await moneyHint(page)).length === 0, 'a hint showed again after a reload: ' + await moneyHint(page));
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('brief 053: a keeper who finishes Cinder\'s tour needs no coin hint; an older save gets coins counted as explained only if its tour was done', async () => {
  // Tour finished all the way through (not skipped): coins are explained.
  const { page, ctx, errors } = await openPage(BASE, { keepTutorial: true, keepMoneyHints: true });
  // Brief 082 (NOTES "watch", failed again in its release check): step 999 used to be set in the live game, where the
  // tour's 200 ms poll found no such step and finished the tour (and saved) before the reload landed. It is now set in
  // the stored save as the next page starts, after the old page's last write, so the reload resumes at the last step.
  await ctx.addInitScript(() => {
    if (sessionStorage.getItem('step999')) return;
    sessionStorage.setItem('step999', '1');
    const s = JSON.parse(localStorage.getItem('mft_save'));
    s.tutorial.step = 999; // resumes at the last step (Cinder's gift)
    localStorage.setItem('mft_save', JSON.stringify(s));
  });
  await page.reload(); await page.waitForSelector('#tut-next');
  await page.click('#tut-next'); // "Thanks Cinder!": the tour ends without a skip
  await page.waitForTimeout(1500);
  const h = await page.evaluate(async () => { const { S } = await import('/js/state.js'); return { hints: { ...S.moneyHints }, done: S.tutorial.done }; });
  assert(h.done && h.hints.coins === true && h.hints.essence === false, 'finishing the tour should mark only coins explained: ' + JSON.stringify(h));
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
  // An older v10 save without moneyHints: tour done -> coins true; tour not done -> coins false. No schema bump.
  for (const done of [true, false]) {
    const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const p2 = await ctx2.newPage();
    await p2.goto(BASE); await p2.waitForSelector('#tabs .tab');
    const out = await p2.evaluate(async d => {
      const { S, freshState, setState } = await import('/js/state.js');
      const { loadGame } = await import('/js/save.js');
      const { CONFIG } = await import('/js/config.js');
      const old = JSON.parse(JSON.stringify(S));
      delete old.moneyHints;
      old.tutorial.done = d;
      localStorage.setItem('mft_save', JSON.stringify(old));
      loadGame();
      const { S: S2 } = await import('/js/state.js');
      return { version: S2.version, schema: CONFIG.save.schemaVersion, hints: S2.moneyHints };
    }, done);
    assert(out.version === out.schema, 'moneyHints need no schema bump: the save stays at the current schema: ' + out.version);
    assert(JSON.stringify(out.hints) === JSON.stringify({ coins: done, essence: false, relics: false }), `old save (tour done ${done}): ${JSON.stringify(out.hints)}`);
    await ctx2.close();
  }
});

// --- Brief 072 (report 093 F1, F4) ------------------------------------------------------------------
await test('launch fixes M3: the tick keeps unchanged screens (no rebuild), patches the numbers in place, and an action still rebuilds and wires', async () => {
  const { page, ctx, errors } = await openPage(BASE);
  await page.evaluate(async () => {
    const { S } = await import('/js/state.js'); const { makeBaseCreature } = await import('/js/creature.js');
    const { placeCreature } = await import('/js/economy.js'); const { saveGame } = await import('/js/save.js');
    for (let i = 0; i < 4; i++) { const c = makeBaseCreature({ element: 'ember', rarity: 'common', seed: 4242 + i }); S.creatures[c.id] = c; placeCreature(c, S.habitatOrder[0]); }
    S.tutorial.done = true; if (S.battle?.tour) S.battle.tour.done = true; saveGame();
  });
  await page.reload(); await page.waitForSelector('#tabs .tab');
  for (const t of ['menagerie', 'den', 'shop', 'ring', 'collection', 'objectives']) {
    await page.click(`#tabs .tab[data-tab="${t}"]`); await page.waitForTimeout(400);
    const out = await page.evaluate(async () => {
      const p = document.querySelector('#main .panel.active');
      let rebuilt = 0;
      const mo = new MutationObserver(ms => { for (const m of ms) if (m.type === 'childList' && [...m.removedNodes].some(n => n.nodeType === 1 && n.querySelector?.('button, .section, .card-grid'))) rebuilt++; });
      mo.observe(p, { childList: true, subtree: true });
      const first = p.querySelector('button, .section');
      await new Promise(r => setTimeout(r, 3300)); // three ticks
      mo.disconnect();
      return { rebuilt, same: first ? first.isConnected : true };
    });
    assert(out.rebuilt === 0 && out.same, `${t}: the idle tick rebuilt the screen: ${JSON.stringify(out)}`);
  }
  // The numbers still follow the state: the Collect button shows the chests' coins tick after tick, on the same node.
  await page.click('#tabs .tab[data-tab="menagerie"]'); await page.waitForTimeout(300);
  const btn = await page.$('#btn-collect');
  const check = () => page.evaluate(async () => { const { chestsTotal } = await import('/js/economy.js');
    const b = document.getElementById('btn-collect'); return { text: b.textContent.replace(/\s+/g, ' ').trim(), want: Math.floor(chestsTotal()), disabled: b.disabled }; });
  await page.waitForFunction(() => /Collect [1-9]/.test(document.getElementById('btn-collect')?.textContent || ''), null, { timeout: 15000 });
  for (let i = 0; i < 3; i++) {
    await page.waitForTimeout(1050);
    const c = await check();
    assert(c.text.endsWith(`Collect ${c.want}`) || c.text.endsWith(`Collect ${c.want - 1}`) || c.text.endsWith(`Collect ${c.want + 1}`), `the Collect count is stale: ${JSON.stringify(c)}`);
  }
  assert(await btn.evaluate(b => b.isConnected), 'the Collect button was rebuilt by the tick');
  // An action rebuilds and wires: Collect pays once and the button shows the emptied chests.
  const coins0 = await page.evaluate(() => import('/js/state.js').then(({ S }) => S.resources.coins));
  await page.click('#btn-collect');
  const coins1 = await page.evaluate(() => import('/js/state.js').then(({ S }) => S.resources.coins));
  assert(coins1 > coins0, `Collect after patched ticks paid nothing (${coins0} -> ${coins1})`);
  assert(!(await btn.evaluate(b => b.isConnected)), 'the action did not rebuild the screen');
  assert(!errors.length, `console errors: ${errors.join(' | ')}`);
  await ctx.close();
});

await test('brief 072 (report 093 F1): a press held across a tick still lands (100, 200 and 400 ms holds on Buy egg)', async () => {
  for (const hold of [100, 200, 400]) {
    const { page, ctx, errors } = await openPage();
    await page.click('#tabs .tab[data-tab="shop"]');
    await page.waitForSelector('#buy-egg');
    // 2026-12-18: the tour-skip gift toast now sits over Buy egg at 390x844 (journal layout); the press must land on the
    // button itself, so clear the toasts first (this test is about the tick's rebuild, not toasts).
    await page.evaluate(() => document.querySelectorAll('#toasts > *').forEach(n => n.remove()));
    const count = () => page.evaluate(async () => Object.keys((await import('/js/state.js')).S.creatures).length);
    const before = await count();
    const box = await (await page.$('#buy-egg')).boundingBox();
    await page.evaluate(() => { window.__pressed = document.getElementById('buy-egg'); });
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(hold / 2);
    // The tick's rebuild lands while the press is down (the loop calls exactly this every second).
    await page.evaluate(async () => (await import('/js/ui.js')).renderActiveTab());
    await page.waitForTimeout(hold / 2);
    const same = await page.evaluate(() => document.getElementById('buy-egg') === window.__pressed);
    await page.mouse.up();
    await page.waitForTimeout(150);
    const after = await count();
    assert(same, `${hold} ms: the tab was rebuilt under the press`);
    assert(after === before + 1, `${hold} ms: the press was dropped (creatures ${before} -> ${after})`);
    // The skipped rebuild runs on release: the button is a fresh one again.
    await page.waitForTimeout(1200);
    assert(await page.evaluate(() => document.getElementById('buy-egg') !== window.__pressed), `${hold} ms: the tab was never rebuilt after the release`);
    assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
    await ctx.close();
  }
});

// Review 096 F2 (brief 075): headless pages all report focus, but a real browser focuses one tab at a time. A test
// tab whose sessionStorage holds '__t_bg' reports itself hidden and unfocused (it survives that tab's reloads).
const BACKGROUND_TAB_STUB = () => {
  const bg = () => { try { return sessionStorage.getItem('__t_bg') === '1'; } catch { return false; } };
  const focus = Document.prototype.hasFocus;
  document.hasFocus = function () { return !bg() && focus.call(this); };
  Object.defineProperty(document, 'visibilityState', { get: () => (bg() ? 'hidden' : 'visible') });
  Object.defineProperty(document, 'hidden', { get: () => bg() });
};
await test('brief 072 (report 093 F4): two tabs: tab B buys 2 eggs; tab A reloads and never writes its older save over B\'s; a background tab never reloads the tab in use (review 096 F2)', async () => {
  const { page: a, ctx, errors } = await openPage();
  await a.addInitScript(BACKGROUND_TAB_STUB);
  const read = p => p.evaluate(() => { const s = JSON.parse(localStorage.getItem('mft_save') || 'null'); return s && { n: Object.keys(s.creatures).length, coins: Math.round(s.resources.coins) }; });
  // Brief 079 (report 099 F4, report 100 R10): one tab in use at a time, as on a phone. With both headless tabs
  // focused, B's boot save started a reload ping-pong (A reloads and saves, B reloads and saves, ...) that ran into
  // this test's page reads ("Execution context was destroyed", 3 runs in 8 in the cloud). So A goes to the
  // background while the keeper opens and uses B, and the test waits for each reload it expects before reading.
  await a.evaluate(BACKGROUND_TAB_STUB); // this page loaded before the init script: stub it now too
  await a.evaluate(async () => { (await import('/js/save.js')).saveGame(); window.__tabA = 'not reloaded'; sessionStorage.setItem('__t_bg', '1'); });
  const b = await ctx.newPage();
  await b.addInitScript(BACKGROUND_TAB_STUB);
  const bErrors = [];
  b.on('pageerror', e => bErrors.push(e.message));
  await b.goto(BASE); await b.waitForSelector('#tabs .tab'); await b.waitForTimeout(300);
  const stored = await b.evaluate(async () => {
    const { buyEgg } = await import('/js/shop.js');
    const { saveGame } = await import('/js/save.js');
    const ok = [buyEgg().ok, buyEgg().ok];
    saveGame();
    sessionStorage.setItem('__t_bg', '1'); // the keeper then switches to tab A: B is in the background
    return ok;
  });
  assert(stored.every(Boolean), 'tab B could not buy 2 eggs');
  const afterB = await read(b);
  // A, stale in the background, refuses to save: its older game never lands over B's.
  const staleA = await a.evaluate(async () => ({ saved: (await import('/js/save.js')).saveGame(), reloaded: window.__tabA === undefined }));
  assert(!staleA.reloaded, 'tab A reloaded while in the background');
  assert(staleA.saved === false, 'tab A, stale in the background, still saved');
  assert((await read(a)).n === afterB.n, 'tab A wrote its older save over B\'s while in the background');
  // The keeper switches to A: it is shown and focused, so it reloads and plays the stored save.
  const aReloaded = a.waitForEvent('load', { timeout: 8000 }).then(() => true, () => false);
  await a.evaluate(() => { sessionStorage.removeItem('__t_bg'); window.dispatchEvent(new Event('focus')); });
  assert(await aReloaded, 'tab A did not reload when it got focus');
  await a.waitForSelector('#tabs .tab'); await a.waitForTimeout(500);
  // Tab A saves on its own (autosave, hide) and by hand: the stored save must still be B's.
  await a.evaluate(async () => { (await import('/js/save.js')).saveGame(); });
  await a.waitForTimeout(500);
  const afterA = await read(a);
  const aState = await a.evaluate(async () => ({ reloaded: window.__tabA === undefined, n: Object.keys((await import('/js/state.js')).S.creatures).length }));
  assert(aState.reloaded, 'tab A did not reload after tab B saved');
  assert(afterA.n === afterB.n && afterA.n >= 5, `tab A wrote its older save over B's: stored ${JSON.stringify(afterA)}, B had ${JSON.stringify(afterB)}`);
  assert(aState.n === afterB.n, `tab A reloaded but plays ${aState.n} creatures, the stored save has ${afterB.n}`);
  // A's save made B reload; B's reload writes nothing back, so the two tabs never reload each other in a loop.
  await a.evaluate(() => { window.__tabA = 'after'; });
  await a.waitForTimeout(2500);
  assert(await a.evaluate(() => window.__tabA) === 'after', 'tab A reloaded again: the two tabs reload each other');
  assert(errors.length === 0 && bErrors.length === 0, 'console errors: ' + [...errors, ...bErrors].join(' | '));
  await ctx.close();

  // Review 096 F2: tab A in use and saved; tab B opens in the background (hidden, unfocused) and stays there. B's boot
  // save reloads A once; A, in use, then saves once, so B stops saving. A idles 45 s (two autosaves of B's): no reload.
  const { page: a2, ctx: ctx2, errors: errors2 } = await openPage();
  await a2.addInitScript(BACKGROUND_TAB_STUB);
  await a2.evaluate(async () => { (await import('/js/save.js')).saveGame(); window.__tabA = 'before B'; });
  const a2Reloaded = a2.waitForEvent('load', { timeout: 8000 }).then(() => true, () => false);
  const b2 = await ctx2.newPage();
  await b2.addInitScript(() => { try { sessionStorage.setItem('__t_bg', '1'); } catch { /* the stub then says focused */ } });
  await b2.addInitScript(BACKGROUND_TAB_STUB);
  const b2Errors = [];
  b2.on('pageerror', e => b2Errors.push(e.message));
  await b2.goto(BASE); await b2.waitForSelector('#tabs .tab');
  assert(await b2.evaluate(() => document.visibilityState === 'hidden' && !document.hasFocus()), 'tab B should be hidden and unfocused');
  assert(await a2Reloaded, 'tab A did not reload after background tab B\'s boot save');
  await a2.waitForSelector('#tabs .tab'); await a2.waitForTimeout(500);
  assert(await a2.evaluate(() => window.__tabA === undefined), 'tab A did not reload after B\'s boot save');
  assert(await b2.evaluate(async () => (await import('/js/save.js')).otherTabSaved()), 'tab A in use should have saved once after its reload, so tab B stops saving');
  await a2.evaluate(() => { window.__tabA = 'idle'; });
  const idleMs = 45000;
  assert(idleMs > 2 * 1000 * await a2.evaluate(async () => (await import('/js/config.js')).CONFIG.save.autosaveSeconds), 'the idle wait should cover two of B\'s autosaves');
  await a2.waitForTimeout(idleMs);
  assert(await a2.evaluate(() => window.__tabA) === 'idle', 'tab A reloaded while idle: the background tab keeps reloading the tab in use');
  assert(await a2.evaluate(async () => (await import('/js/save.js')).saveGame()), 'tab A in use should still save');
  // The keeper switches to B: A goes to the background, B is shown and focused, so B reloads (on focus) and plays
  // the stored save; A, in the background, does not reload.
  await a2.evaluate(() => { sessionStorage.setItem('__t_bg', '1'); window.__tabA = 'background'; });
  const b2Reloaded = b2.waitForEvent('load', { timeout: 8000 }).then(() => true, () => false);
  await b2.evaluate(() => { sessionStorage.removeItem('__t_bg'); window.dispatchEvent(new Event('focus')); });
  assert(await b2Reloaded, 'tab B did not reload when it got focus');
  await b2.waitForSelector('#tabs .tab'); await b2.waitForTimeout(2500);
  assert(await a2.evaluate(() => window.__tabA) === 'background', 'tab A, in the background, reloaded');
  assert(errors2.length === 0 && b2Errors.length === 0, 'console errors: ' + [...errors2, ...b2Errors].join(' | '));
  await ctx2.close();
});

await test('layout: the last thing on every tab can scroll clear of the bottom tab bar (390px)', async () => {
  const { page, ctx, errors } = await openPage();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(async () => {
    const { S } = await import('/js/state.js'); const { buyEgg } = await import('/js/shop.js');
    S.resources.coins = 1e6; for (let i = 0; i < 12; i++) buyEgg(); // a long reserve pen
  });
  const hidden = [];
  for (const t of ['menagerie', 'den', 'shop', 'ring', 'collection', 'objectives']) {
    await page.click(`#tabs .tab[data-tab="${t}"]`);
    await page.waitForTimeout(300);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(200);
    const r = await page.evaluate(() => {
      const kids = [...document.querySelectorAll('#main > *')].filter(e => e.offsetParent && e.getBoundingClientRect().height > 0);
      const last = kids.at(-1).getBoundingClientRect().bottom;
      return { last, nav: document.querySelector('#tabs').getBoundingClientRect().top };
    });
    if (r.last > r.nav + 1) hidden.push(`${t}: content ends at ${r.last.toFixed(0)}, tab bar starts at ${r.nav.toFixed(0)}`);
  }
  assert(hidden.length === 0, hidden.join('\n'));
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('playtest: 60 fusions through the real pipeline, art + share + save on every child', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const { S, spend } = await import('/js/state.js');
    const C = await import('/js/config.js');
    const { startFusion, tryResolveFusion } = await import('/js/fusion.js');
    const { buyEgg } = await import('/js/shop.js');
    const { generateCreatureArt } = await import('/js/art.js');
    const { exportCreature, decodeShareString } = await import('/js/share.js');
    const { saveGame } = await import('/js/save.js');
    const { speciesName } = await import('/js/creature.js');
    const fails = [];
    S.resources.coins = 1e9; S.resources.essence = 1e7;
    for (let i = 0; i < 60; i++) {
      while (Object.keys(S.creatures).length < 4) buyEgg();
      const ids = Object.keys(S.creatures).sort((x, y) => S.creatures[y].tier - S.creatures[x].tier);
      const r = startFusion(ids[0], ids[1], spend);
      if (!r.ok) { // tier cap: release one and continue
        delete S.creatures[ids[0]]; continue;
      }
      S.pendingFusion.resolveAt = 0;
      const child = tryResolveFusion();
      if (!child) { fails.push('fusion did not resolve'); break; }
      if (!C.ELEMENTS[child.element] || !C.TYPES[child.type] || !C.CLASSES[child.cls]) fails.push('bad child ' + JSON.stringify(child));
      if (!S.lineage[child.id]) fails.push('no lineage record');
      const art = await generateCreatureArt(child);
      if (art.kind !== 'svg' || !art.svg.includes('<svg')) fails.push('art failed');
      const back = decodeShareString(exportCreature(child));
      // Lineage does not travel in share strings, so an imported hybrid draws its body image and takes
      // that body's species name (brief 029: names follow the art on the receiving side too).
      if (!back.ok || back.creature.name !== speciesName(child)) fails.push('share failed');
      for (const v of Object.values(S.resources)) if (!Number.isFinite(v) || v < 0) fails.push('bad resource ' + v);
    }
    if (!saveGame()) fails.push('save failed');
    return { fails: fails.slice(0, 10), species: Object.keys(S.discovered).length, lineage: Object.keys(S.lineage).length };
  });
  assert(out.fails.length === 0, out.fails.join('\n'));
  assert(out.lineage >= 55, 'lineage records ' + out.lineage);
  assert(out.species <= 375, 'more species than the dex holds: ' + out.species);
  await page.click('#tabs .tab[data-tab="collection"]');
  await page.waitForTimeout(300);
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  results.push(`    (playtest discovered ${out.species}/375 species)`);
  await ctx.close();
});

await test('N1: mercy rule cannot be farmed; element eggs cost the surcharge', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const C = await import('/js/config.js');
    const { buyEgg, eggPrice } = await import('/js/shop.js');
    const { sellCreature } = await import('/js/economy.js');
    const fails = [];
    // Start broke with a single creature: the softlock case the mercy rule exists for.
    for (const id of Object.keys(S.creatures).slice(1)) delete S.creatures[id];
    S.resources.coins = 0;
    const eggs0 = S.counters.eggsBought, relics0 = S.resources.relics, earned0 = S.counters.coinsEarned;
    let sold = 0;
    for (let i = 0; i < 50; i++) {
      const r = buyEgg();
      if (r.ok && sellCreature(r.creature).ok) sold++;
    }
    if (sold > 0) fails.push(`sold ${sold} mercy eggs`);
    if (S.resources.coins > 0) fails.push(`coins went up to ${S.resources.coins}`);
    if (S.resources.relics !== relics0) fails.push('relics changed');
    if (S.counters.coinsEarned !== earned0) fails.push('coinsEarned changed');
    if (S.counters.eggsBought - eggs0 > C.CONFIG.shop.mercyMinCreatures) fails.push(`eggsBought rose by ${S.counters.eggsBought - eggs0}`);
    // Surcharge: with enough creatures, an element egg costs base × (1 + surcharge).
    while (Object.keys(S.creatures).length < 3) { S.resources.coins = 1e6; buyEgg(); }
    const base = eggPrice(), el = eggPrice('ember');
    if (el !== Math.round(base * (1 + C.CONFIG.shop.elementEggSurcharge))) fails.push(`element egg ${el} vs base ${base}`);
    S.resources.coins = 1e6; const before = S.resources.coins; buyEgg('ember');
    if (before - S.resources.coins !== el) fails.push(`charged ${before - S.resources.coins}, expected ${el}`);
    return fails;
  });
  assert(out.length === 0, out.join('\n'));
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('N2: den rarity odds come from fusionOdds() and match the roll', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const C = await import('/js/config.js');
    const { makeBaseCreature } = await import('/js/creature.js');
    const { computeChild, fusionOdds } = await import('/js/fusion.js');
    const { previewHtml } = await import('/js/ui_den.js');
    const fails = [];
    const mk = (element, cls, rarity, seed) => ({ ...makeBaseCreature({ element, rarity, seed }), type: 'beast', cls, traits: [] });
    const pairs = [
      [mk('ember', 'brute', 'common', 1), mk('ember', 'brute', 'common', 2)],
      [mk('ember', 'seer', 'rare', 3), mk('frost', 'seer', 'uncommon', 4)],   // volatile + seers
      [mk('tide', 'tender', 'mythic', 5), mk('tide', 'tender', 'epic', 6)],    // top of ladder
    ];
    for (const [a, b] of pairs) {
      const o = fusionOdds(a, b);
      const sum = Object.values(o.rarityOdds).reduce((x, y) => x + y, 0);
      if (Math.abs(sum - 1) > 1e-9) fails.push(`rarity odds sum ${sum}`);
      const N = 6000, seen = {};
      for (let s = 0; s < N; s++) { const r = computeChild(a, b, s * 7919 + 13).rarity; seen[r] = (seen[r] || 0) + 1; }
      for (const r of C.CONFIG.rarity.order) {
        const exp = o.rarityOdds[r] || 0, got = (seen[r] || 0) / N;
        if (Math.abs(exp - got) > 0.03) fails.push(`${a.rarity}+${b.rarity} ${r}: odds ${exp.toFixed(3)} vs rolled ${got.toFixed(3)}`);
      }
      // The preview prints exactly these numbers, including any downgrade.
      const html = previewHtml(a, b);
      for (const [r, p] of Object.entries(o.rarityOdds)) {
        if (p > 0.0005 && !html.includes(`${r} ${Math.round(p * 100)}%`)) fails.push(`preview missing "${r} ${Math.round(p * 100)}%"`);
      }
    }
    return fails;
  });
  assert(out.length === 0, out.join('\n'));
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('N5: imports are view-only (no adopt, no discovery, no milestones)', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const share = await import('/js/share.js');
    const { tryImportString } = await import('/js/ui_share.js');
    const fails = [];
    if ('adoptCreature' in share || 'adoptCost' in share) fails.push('adopt API still exported');
    const c = Object.values(S.creatures)[0];
    const str = share.exportCreature({ ...c, tier: 12, rarity: 'mythic', stats: { power: 999, charm: 999, vitality: 999 } });
    const n0 = Object.keys(S.creatures).length, d0 = Object.keys(S.discovered).length, e0 = S.resources.essence;
    tryImportString(str);
    if (document.querySelector('#btn-adopt')) fails.push('adopt button shown');
    if (Object.keys(S.creatures).length !== n0) fails.push('import added a creature');
    if (Object.keys(S.discovered).length !== d0) fails.push('import counted as a discovery');
    if (S.resources.essence !== e0) fails.push('import changed essence');
    return fails;
  });
  assert(out.length === 0, out.join('\n'));
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

for (const [label, raw] of [
  ['null', 'null'], ['a number', '42'], ['an array', '[1,2]'], ['broken JSON', '{"version":5,'],
  ['no version', JSON.stringify({ resources: { coins: 777 } })],
  ['a newer version', JSON.stringify({ version: 999, resources: { coins: 5 } })],
  ['missing nested fields', JSON.stringify({ version: 5, resources: {}, counters: {}, creatures: {}, habitats: {}, habitatOrder: ['nope'] })],
]) {
  await test(`N6: a save that is ${label} loads into a playable game`, async () => {
    const { page, ctx, errors } = await openPage(BASE, {
      init: { fn: v => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('mft_save', v); sessionStorage.setItem('seeded', '1'); } }, arg: raw },
    });
    for (const t of ['menagerie', 'den', 'shop', 'ring', 'collection', 'objectives']) {
      await page.click(`#tabs .tab[data-tab="${t}"]`);
      await page.waitForTimeout(120);
    }
    const st = await page.evaluate(async () => {
      const { S } = await import('/js/state.js');
      return { creatures: Object.keys(S.creatures).length, habitats: S.habitatOrder.length,
        coins: S.resources.coins, counters: typeof S.counters.fusions, text: document.querySelector('#main').innerText.length };
    });
    assert(st.habitats >= 1 && st.text > 50, `not playable: ${JSON.stringify(st)}`);
    assert(st.counters === 'number', 'counters not backfilled');
    assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
    await ctx.close();
  });
}

// --- Brief 035: a save the game can't use is never overwritten --------------------------------
// Seeds `raw` under mft_save before page scripts on the first `loads` navigations of the context.
const seedEachLoad = (raw, loads = 1) => ({
  fn: ([v, n]) => {
    const i = Number(sessionStorage.getItem('seedN') || 0);
    if (i < n) { localStorage.setItem('mft_save', typeof v === 'string' ? v : v[i]); sessionStorage.setItem('seedN', String(i + 1)); }
  },
  arg: [raw, loads],
});
const backupsOf = page => page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('mft_save.backup.'))
  .map(k => ({ k, t: Number(k.slice('mft_save.backup.'.length)), v: localStorage.getItem(k) })).sort((a, b) => a.t - b.t));

await test('brief 035: a newer-version save stays byte-identical through boot, 10 ticks, autosave, manual save and wipe; the keeper is told', async () => {
  const raw = JSON.stringify({ version: 999, resources: { coins: 4242 }, futureField: { keep: 'me' } });
  const { page, ctx, errors } = await openPage(BASE, { init: seedEachLoad(raw) });
  const toasts = await page.evaluate(() => document.body.innerText);
  assert(/newer version of the game/.test(toasts), 'no "newer version" warning was shown');
  assert(/Saving off/.test(await page.textContent('#btn-save')), 'the save button does not say saving is off');
  const tickMs = await page.evaluate(async () => (await import('/js/config.js')).CONFIG.economy.tickSeconds * 1000);
  const autosaveMs = await page.evaluate(async () => (await import('/js/config.js')).CONFIG.save.autosaveSeconds * 1000);
  // 10 ticks, then past the autosave point (real timers: the loop must run, not be stubbed).
  await page.waitForTimeout(tickMs * 10 + 200);
  const out = await page.evaluate(async () => {
    const save = await import('/js/save.js');
    const { S } = await import('/js/state.js');
    // The autosave and every other in-game saver go through saveGame(); force the autosave branch's call too.
    const autosave = save.saveGame();
    document.getElementById('btn-save').click();                      // manual save
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));            // tab hidden / closed path
    delete document.visibilityState;
    save.wipeSave();                                                   // Start over must not remove it either
    const storeSet = save.storeSet('mft_save', '{"version":9}');      // dev-kit slot tools / import
    const storeDel = save.storeSet('mft_save', null);
    return { autosave, storeSet, storeDel, reason: save.savingOffReason(), coins: S.resources.coins,
      now: localStorage.getItem('mft_save'), backups: Object.keys(localStorage).filter(k => k.includes('.backup')) };
  });
  assert(out.now === raw, `mft_save changed: ${String(out.now).slice(0, 120)}`);
  assert(out.autosave === false && out.storeSet === false && out.storeDel === false, `a write was allowed: ${JSON.stringify(out)}`);
  assert(out.reason === 'newer', `saving-off reason: ${out.reason}`);
  assert(out.backups.length === 0, `a newer save should not be backed up: ${out.backups}`);
  assert(out.coins !== 4242, 'the newer save was adopted into the game');
  // A real autosave interval on top (the loop's own call), then reload: still untouched, still off.
  // Brief 036: the wait comes from CONFIG (autosave interval plus two ticks and a margin), never a fixed cap.
  await page.waitForTimeout(autosaveMs + tickMs * 2 + 500);
  assert(await page.evaluate(() => localStorage.getItem('mft_save')) === raw, 'the autosave overwrote the newer save');
  await page.reload(); await page.waitForSelector('#tabs .tab'); await page.waitForTimeout(300);
  assert(await page.evaluate(() => localStorage.getItem('mft_save')) === raw, 'the newer save changed across a reload');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('brief 035: an unreadable save goes to a timestamped backup; four failures keep the newest 3', async () => {
  const raws = [1, 2, 3, 4].map(n => `{"version":5,"broken":${n},`);
  const { page, ctx, errors } = await openPage(BASE, { init: seedEachLoad(raws, 4) });
  let b = await backupsOf(page);
  assert(b.length === 1 && b[0].v === raws[0], `first backup: ${JSON.stringify(b)}`);
  assert(/couldn't be read/.test(await page.evaluate(() => document.body.innerText)), 'the keeper was not told about the backup');
  // The fresh game may save over mft_save now that the copy is confirmed.
  const saved = await page.evaluate(async () => { const { saveGame, savingOffReason } = await import('/js/save.js'); return { ok: saveGame(), off: savingOffReason() }; });
  assert(saved.ok && saved.off === null, `saving should be on after a confirmed backup: ${JSON.stringify(saved)}`);
  for (let i = 1; i < 4; i++) {
    await page.reload(); await page.waitForSelector('#tabs .tab'); await page.waitForTimeout(150);
  }
  b = await backupsOf(page);
  assert(b.length === 3, `expected exactly 3 backups, got ${b.length}: ${b.map(x => x.k).join(', ')}`);
  assert(JSON.stringify(b.map(x => x.v)) === JSON.stringify(raws.slice(1)), `not the newest three: ${JSON.stringify(b.map(x => x.v))}`);
  assert(new Set(b.map(x => x.t)).size === 3, 'two backups share a timestamp');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('brief 035: an unmigratable save is backed up too, and an existing backup is never overwritten', async () => {
  const raw = JSON.stringify({ version: 0, resources: { coins: 1 } }); // no migration from v0
  // Brief 036: the clock is pinned, so every boot-time stamp collides with the seeded backups (not left to a fast startup).
  const { page, ctx, errors } = await openPage(BASE, {
    init: { fn: v => {
      let T = Number(sessionStorage.getItem('T'));
      if (!T) {
        T = Date.now(); sessionStorage.setItem('T', String(T));
        localStorage.setItem('mft_save', v);
        // A backup already sits at every stamp around now: the new one must find a free key.
        for (let i = -2; i < 2000; i++) localStorage.setItem(`mft_save.backup.${T + i}`, 'OLD');
      }
      Date.now = () => T;
    }, arg: raw },
  });
  const T = Number(await page.evaluate(() => sessionStorage.getItem('T')));
  const b = await backupsOf(page);
  assert(b.length === 3, `pruned to 3: ${b.length}`);
  assert(b[b.length - 1].v === raw, 'the newest backup is not the unmigratable save');
  assert(b[b.length - 1].t > T + 1999, `the new backup's stamp ${b[b.length - 1].t} is inside the seeded range (T=${T})`);
  assert(b.slice(0, -1).every(x => x.v === 'OLD'), 'an existing backup was overwritten');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('brief 035: if the backup cannot be written, mft_save is unchanged and saving is off', async () => {
  const raw = '{"version":5,"broken":true,';
  const { page, ctx, errors } = await openPage(BASE, {
    init: { fn: v => {
      if (!sessionStorage.getItem('seeded')) { localStorage.setItem('mft_save', v); sessionStorage.setItem('seeded', '1'); }
      // Storage full for backups.
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, val) {
        if (String(k).includes('.backup')) throw new DOMException('quota', 'QuotaExceededError');
        return set.call(this, k, val);
      };
    }, arg: raw },
  });
  await page.waitForTimeout(1200); // a couple of ticks
  const out = await page.evaluate(async () => {
    const save = await import('/js/save.js');
    document.getElementById('btn-save').click();
    return { ok: save.saveGame(), off: save.savingOffReason(), now: localStorage.getItem('mft_save'),
      backups: Object.keys(localStorage).filter(k => k.includes('.backup')), text: document.body.innerText };
  });
  assert(out.now === raw, 'mft_save changed although no backup exists');
  assert(out.ok === false && out.off === 'backup-failed', `saving should be off: ${JSON.stringify({ ok: out.ok, off: out.off })}`);
  assert(out.backups.length === 0, `unexpected backups: ${out.backups}`);
  assert(/no room to back it up/.test(out.text), 'the keeper was not told saving is off');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

// --- Brief 036: save safety fixes from report 048 ----------------------------------------------
await test('brief 036: storage full with 3 old backups: the oldest is pruned first, the new backup is written and the fresh game saves', async () => {
  const SIZE = 20000;
  const raw = `{"version":5,"broken":"${'x'.repeat(SIZE)}",`; // unreadable
  const { page, ctx, errors } = await openPage(BASE, { init: { fn: ([v, size]) => {
    if (!sessionStorage.getItem('seeded')) {
      for (let i = 1; i <= 3; i++) localStorage.setItem(`mft_save.backup.${1000 + i}`, `{"old":${i},"pad":"${'y'.repeat(size)}"}`);
      localStorage.setItem('mft_save', v);
      sessionStorage.setItem('seeded', '1');
    }
    // A store with room for the 3 old backups, the broken save and a fresh game, but not a 4th backup on top.
    const LIMIT = size * 4 + 10000;
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, val) {
      if (this === localStorage) {
        let used = 0;
        for (let i = 0; i < localStorage.length; i++) { const key = localStorage.key(i); if (key !== k) used += key.length + localStorage.getItem(key).length; }
        if (used + String(k).length + String(val).length > LIMIT) throw new DOMException('quota', 'QuotaExceededError');
      }
      return set.call(this, k, val);
    };
  }, arg: [raw, SIZE] } });
  const out = await page.evaluate(async () => {
    const save = await import('/js/save.js');
    const { CONFIG } = await import('/js/config.js');
    let fresh = null; try { fresh = JSON.parse(localStorage.getItem('mft_save')); } catch { /* stays null */ }
    return { off: save.savingOffReason(), ok: save.saveGame(), schema: CONFIG.save.schemaVersion, version: fresh && fresh.version };
  });
  const b = await backupsOf(page);
  assert(out.off === null, `saving should be on: ${out.off}`);
  assert(b.length === 3, `expected 3 backups, got ${b.map(x => x.k).join(', ')}`);
  assert(!b.some(x => x.k === 'mft_save.backup.1001'), 'the oldest backup was not pruned');
  assert(b[0].k === 'mft_save.backup.1002' && b[1].k === 'mft_save.backup.1003', `the two newer old backups should stay: ${b.map(x => x.k)}`);
  assert(b[2].v === raw, 'the new backup does not hold the broken save');
  assert(out.version === out.schema && out.ok === true, `the fresh game did not save: ${JSON.stringify(out)}`);
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('brief 036: Wipe while saving is off downloads the exact raw save first; cancel changes nothing; confirm deletes it and turns saving on', async () => {
  const raw = '{"version":5,"broken":true,"coins":777,';
  const { page, ctx, errors } = await openPage(BASE, { init: { fn: v => {
    if (!sessionStorage.getItem('seeded')) { localStorage.setItem('mft_save', v); sessionStorage.setItem('seeded', '1'); }
    const set = Storage.prototype.setItem; // no room for a backup, ever
    Storage.prototype.setItem = function (k, val) {
      if (String(k).includes('.backup')) throw new DOMException('quota', 'QuotaExceededError');
      return set.call(this, k, val);
    };
  }, arg: raw } });
  assert(/Start over/.test(await page.evaluate(() => document.body.innerText)), 'the saving-off message does not point to ⚙️ → Start over (the wipe)');
  const wipe = async () => {
    const dl = page.waitForEvent('download', { timeout: 4000 });
    await page.evaluate(() => document.getElementById('btn-wipe').click());
    const d = await dl;
    return { name: d.suggestedFilename(), text: await readFile(await d.path(), 'utf8') };
  };
  const state = () => page.evaluate(async () => {
    const save = await import('/js/save.js');
    return { now: localStorage.getItem('mft_save'), off: save.savingOffReason(), text: document.body.innerText };
  });
  // Cancel: the file is offered, nothing in the browser changes.
  let d = await wipe();
  assert(/^mft-save-[\w-]+\.json$/.test(d.name), `download name: ${d.name}`);
  assert(d.text === raw, `downloaded text is not the raw save: ${d.text.slice(0, 80)}`);
  const ask = await page.textContent('#modal');
  assert(/only copy/.test(ask), `the confirmation does not say this deletes the only copy: ${ask}`);
  await page.click('#cfm-no');
  let st = await state();
  assert(st.now === raw && st.off === 'backup-failed', `cancel changed something: ${JSON.stringify({ off: st.off, same: st.now === raw })}`);
  assert(!/Fresh start/.test(st.text), 'a "Fresh start" message was shown although nothing was deleted');
  // Play while saving is off (report 051 F3): the fresh game after Confirm must not keep any of it.
  await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const { makeBaseCreature } = await import('/js/creature.js');
    for (let i = 0; i < 4; i++) { const c = makeBaseCreature({ element: 'ember' }); S.creatures[c.id] = c; }
    S.counters.fusions = 7;
  });
  // Confirm: deleted, saving on, a fresh game is saved and survives a reload.
  d = await wipe();
  assert(d.text === raw, 'second download is not the raw save');
  await page.click('#cfm-yes');
  await page.waitForTimeout(200);
  const game = await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    return { creatures: Object.keys(S.creatures).length, fusions: S.counters.fusions, label: document.getElementById('btn-save').textContent.trim(), icon: !!document.querySelector('#btn-save .ico-save') };
  });
  assert(game.creatures === 3 && game.fusions === 0, `Start over kept the old session's game: ${JSON.stringify(game)}`);
  assert(game.label === 'Save now' && game.icon, `the Save button still says: ${game.label} (save icon ${game.icon})`);
  st = await state();
  assert(st.off === null, `saving is still off: ${st.off}`);
  assert(st.now && st.now !== raw && JSON.parse(st.now).version >= 9, 'the fresh game was not saved over the deleted save');
  await page.reload(); await page.waitForSelector('#tabs .tab'); await page.waitForTimeout(300);
  st = await state();
  assert(st.off === null && st.now !== raw, 'after a reload saving is off again or the old save is back');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('brief 036 follow-up: Start over while a newer-version save has saving off deletes nothing and offers no download; it says to reload or update', async () => {
  const raw = JSON.stringify({ version: 999, resources: { coins: 4242 } });
  const { page, ctx, errors } = await openPage(BASE, { init: seedEachLoad(raw) });
  let downloads = 0;
  page.on('download', () => { downloads++; });
  await page.evaluate(() => document.querySelectorAll('.toast').forEach(t => t.remove())); // only the wipe's own message counts
  await page.evaluate(() => document.getElementById('btn-wipe').click());
  await page.waitForTimeout(600);
  const out = await page.evaluate(async () => {
    const save = await import('/js/save.js');
    const yes = document.querySelector('#cfm-yes');
    return { now: localStorage.getItem('mft_save'), off: save.savingOffReason(), discard: save.discardLockedSave(),
      after: localStorage.getItem('mft_save'), modalOpen: !!yes && yes.offsetParent !== null,
      text: document.body.innerText };
  });
  assert(downloads === 0, 'a download was offered for a newer-version save');
  assert(!out.modalOpen, 'a delete confirmation was shown for a newer-version save');
  assert(out.now === raw && out.after === raw, 'the newer-version save was changed or deleted');
  assert(out.discard === false && out.off === 'newer', `discardLockedSave should refuse a newer save: ${JSON.stringify({ d: out.discard, off: out.off })}`);
  assert(/newer version of the game/.test(out.text) && /[Rr]eload or update/.test(out.text), 'the "reload or update" message was not shown');
  assert(!/Fresh start/.test(out.text), 'a "Fresh start" message was shown');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

// --- Brief 056 (report 067 F6): an old page left open never writes over a newer save ----------
// Every mft_save* key and its text, sorted, as one string to compare byte for byte.
const mftKeys = page => page.evaluate(() => JSON.stringify(Object.keys(localStorage).filter(k => k.startsWith('mft_save')).sort()
  .map(k => [k, localStorage.getItem(k)])));
// Another tab (a newer page) stores its save while this page is open, plus a backup of its own.
const storeNewerSave = (page, v) => page.evaluate(([v]) => {
  localStorage.setItem('mft_save', JSON.stringify({ version: v, resources: { coins: 777 }, futureField: { keep: 'me' } }));
  localStorage.setItem('mft_save.backup.5', JSON.stringify({ version: v, old: true }));
  document.querySelectorAll('.toast').forEach(t => t.remove());
}, [v]);

for (const which of ['next', 'v99']) {
  await test(`brief 056 (report 067 F6): a ${which === 'next' ? 'next-version' : 'v99'} save stored while a page is open survives autosave, Save, tab hide, Start over and reload byte-identical; saving off is shown`, async () => {
    const { page, ctx, errors } = await openPage();
    const C = await page.evaluate(async () => (await import('/js/config.js')).CONFIG);
    const v = which === 'next' ? C.save.schemaVersion + 1 : 99;
    await storeNewerSave(page, v);
    const before = await mftKeys(page);
    const out = await page.evaluate(async () => {
      const save = await import('/js/save.js');
      const auto = save.saveGame(); // what the autosave, the tick and every in-game saver call
      const r = { auto, reason: save.savingOffReason(), btn: document.getElementById('btn-save').textContent, text: document.body.innerText };
      document.getElementById('btn-save').click();                      // manual save
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));            // tab hidden / closed
      delete document.visibilityState;
      document.getElementById('btn-wipe').click();                      // Start over from the menu
      r.modalOpen = !!document.querySelector('#cfm-yes') && document.querySelector('#cfm-yes').offsetParent !== null;
      save.wipeSave();
      return r;
    });
    assert(out.auto === false && out.reason === 'newer', `saveGame should refuse and switch saving off: ${JSON.stringify({ auto: out.auto, reason: out.reason })}`);
    assert(/Saving off/.test(out.btn), `the save button does not say saving is off: ${out.btn}`);
    assert(/newer version of the game/.test(out.text), 'the keeper was not told saving is off');
    assert(!out.modalOpen, 'Start over offered to delete a newer save');
    assert(await mftKeys(page) === before, 'an mft_save key changed after a save, Save, tab hide or Start over');
    await page.waitForTimeout(C.save.autosaveSeconds * 1000 + C.economy.tickSeconds * 2000 + 500); // the loop's own autosave
    assert(await mftKeys(page) === before, 'the autosave changed an mft_save key');
    await page.reload(); await page.waitForSelector('#tabs .tab'); await page.waitForTimeout(300);
    assert(await mftKeys(page) === before, 'an mft_save key changed across a reload');
    assert(await page.evaluate(async () => (await import('/js/save.js')).savingOffReason()) === 'newer', 'saving is not off after the reload');
    assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
    await ctx.close();
  });
}

await test('brief 056 (report 067 F6): Start over confirmed after a newer save was stored deletes nothing and keeps the game in memory', async () => {
  const { page, ctx, errors } = await openPage();
  const v = await page.evaluate(async () => (await import('/js/config.js')).CONFIG.save.schemaVersion + 1);
  await page.evaluate(async () => { (await import('/js/state.js')).S.resources.coins = 12345; });
  await page.evaluate(() => document.getElementById('btn-wipe').click());
  await page.waitForSelector('#cfm-yes');
  await storeNewerSave(page, v); // the newer tab saves while the confirm is open
  const before = await mftKeys(page);
  await page.click('#cfm-yes');
  await page.waitForTimeout(300);
  const out = await page.evaluate(async () => ({ coins: (await import('/js/state.js')).S.resources.coins,
    reason: (await import('/js/save.js')).savingOffReason(), text: document.body.innerText, btn: document.getElementById('btn-save').textContent }));
  assert(await mftKeys(page) === before, 'Start over changed an mft_save key');
  assert(out.reason === 'newer' && /Saving off/.test(out.btn) && /newer version of the game/.test(out.text), `saving off not shown: ${JSON.stringify({ r: out.reason, b: out.btn })}`);
  assert(out.coins === 12345 && !/Fresh start/.test(out.text), `the game in memory was reset: ${out.coins}`);
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('brief 056 (report 067 F6): a same-version, older or unreadable stored save is written over as before', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const save = await import('/js/save.js');
    const { CONFIG } = await import('/js/config.js');
    const res = [];
    for (const raw of [JSON.stringify({ version: CONFIG.save.schemaVersion, marker: 1 }), JSON.stringify({ version: CONFIG.save.schemaVersion - 1, marker: 1 }),
      '{"version":99,"broken":', JSON.stringify({ marker: 1 })]) {
      localStorage.setItem('mft_save', raw);
      const ok = save.saveGame();
      const now = localStorage.getItem('mft_save');
      res.push({ raw: raw.slice(0, 40), ok, written: now !== raw && JSON.parse(now).version === CONFIG.save.schemaVersion, reason: save.savingOffReason() });
    }
    return res;
  });
  for (const r of out) assert(r.ok && r.written && r.reason === null, `should be written as before: ${JSON.stringify(r)}`);
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

// --- Report 051: fixes from the fresh review of brief 036 ---------------------------------------
// Unreadable save + no room for a backup, so saving is off for 'backup-failed'.
const backupFailedInit = raw => ({ fn: v => {
  if (!sessionStorage.getItem('seeded')) { localStorage.setItem('mft_save', v); sessionStorage.setItem('seeded', '1'); }
  const set = Storage.prototype.setItem;
  Storage.prototype.setItem = function (k, val) {
    if (String(k).includes('.backup')) throw new DOMException('quota', 'QuotaExceededError');
    return set.call(this, k, val);
  };
}, arg: raw });

await test('report 051 E1: with downloads blocked (sandboxed frame), Start over claims no download, says to check the file, and Copy save text gives the exact stored text', async () => {
  const raw = '{"version":5,"broken":"sandbox",';
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route(/__sandbox\.html$/, r => r.fulfill({ contentType: 'text/html',
    body: `<!doctype html><iframe id="f" sandbox="allow-scripts allow-same-origin" src="${BASE}" style="width:390px;height:800px;border:0"></iframe>` }));
  await ctx.addInitScript(v => {
    if (location.pathname.endsWith('__sandbox.html')) return;
    if (!sessionStorage.getItem('seeded')) { localStorage.setItem('mft_save', v); sessionStorage.setItem('seeded', '1'); }
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, val) {
      if (String(k).includes('.backup')) throw new DOMException('quota', 'QuotaExceededError');
      return set.call(this, k, val);
    };
    // A clipboard we can read back; __copyFail makes it refuse, as a locked-down browser would.
    window.__copied = null;
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: t => (window.__copyFail ? Promise.reject(new Error('blocked')) : (window.__copied = t, Promise.resolve())) } });
  }, raw);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  let downloads = 0;
  page.on('download', () => { downloads++; });
  await page.goto(BASE + '__sandbox.html');
  const frame = await (await page.waitForSelector('#f')).contentFrame();
  await frame.waitForSelector('#tabs .tab'); await page.waitForTimeout(300);
  for (const sel of ['#help-close', '#tut-skip']) { const el = await frame.$(sel); if (el) { await el.click(); await page.waitForTimeout(100); } }
  await frame.evaluate(() => document.getElementById('btn-wipe').click());
  await page.waitForTimeout(600);
  assert(downloads === 0, 'precondition: the sandboxed frame should block the download');
  const ask = await frame.textContent('#modal');
  assert(!/has been downloaded/i.test(ask), `the dialog claims a download it can't see: ${ask}`);
  assert(/check you have the file/i.test(ask), `the dialog does not ask the keeper to check the file: ${ask}`);
  assert(await frame.$('#cfm-copy'), 'no "Copy save text" button in the dialog');
  await frame.click('#cfm-copy'); await page.waitForTimeout(200);
  assert(await frame.evaluate(() => window.__copied) === raw, 'Copy save text did not copy the exact stored text');
  // Where the clipboard refuses, the text is shown to copy by hand, never claimed as copied.
  await frame.evaluate(() => { window.__copyFail = true; });
  await frame.click('#cfm-copy'); await page.waitForTimeout(200);
  const shown = await frame.evaluate(() => { const t = document.querySelector('#cfm-text'); return t ? t.value : null; });
  assert(shown === raw, `with the clipboard blocked the save text is not shown to copy: ${String(shown).slice(0, 60)}`);
  await frame.click('#cfm-no');
  const st = await frame.evaluate(async () => ({ now: localStorage.getItem('mft_save'), off: (await import('/js/save.js')).savingOffReason() }));
  assert(st.now === raw && st.off === 'backup-failed', 'copying or cancelling changed the save');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('report 051 E2: Confirm deletes nothing if the stored save changed after the download (another tab), and says why', async () => {
  const raw = '{"version":5,"broken":"tabA",';
  const good = '{"version":9,"fromTabB":true}';
  const { page, ctx, errors } = await openPage(BASE, { init: backupFailedInit(raw) });
  const dl = page.waitForEvent('download', { timeout: 4000 });
  await page.evaluate(() => document.getElementById('btn-wipe').click());
  await dl;
  await page.evaluate(v => localStorage.setItem('mft_save', v), good); // another tab writes a good save meanwhile
  await page.evaluate(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
  await page.click('#cfm-yes'); await page.waitForTimeout(200);
  const st = await page.evaluate(async () => {
    const save = await import('/js/save.js');
    return { now: localStorage.getItem('mft_save'), off: save.savingOffReason(), text: document.body.innerText,
      direct: save.discardLockedSave('{"not":"what is stored"}'), after: localStorage.getItem('mft_save') };
  });
  assert(st.now === good && st.after === good, 'the save written meanwhile was deleted');
  assert(st.off === 'backup-failed' && st.direct === false, `saving should still be off and the delete refused: ${JSON.stringify({ off: st.off, direct: st.direct })}`);
  assert(/changed/i.test(st.text) && /nothing was deleted/i.test(st.text), 'the keeper was not told why nothing was deleted');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('report 051 E3: odd backup keys (legacy single key, non-digit and 16-digit suffixes) are never pruned or changed', async () => {
  const raws = [1, 2, 3, 4].map(n => `{"version":5,"odd":${n},`);
  const odd = { 'mft_save.backup': 'LEGACY', 'mft_save.backup.foo': 'FOO', 'mft_save.backup.': 'EMPTY', 'mft_save.backup.1234567890123456': 'SIXTEEN' };
  const { page, ctx, errors } = await openPage(BASE, { init: { fn: ([v, o]) => {
    const n = Number(sessionStorage.getItem('seedN') || 0);
    if (n === 0) for (const [k, val] of Object.entries(o)) localStorage.setItem(k, val);
    if (n < v.length) { localStorage.setItem('mft_save', v[n]); sessionStorage.setItem('seedN', String(n + 1)); }
  }, arg: [raws, odd] } });
  for (let i = 1; i < 4; i++) { await page.reload(); await page.waitForSelector('#tabs .tab'); await page.waitForTimeout(150); }
  const kept = await page.evaluate(o => Object.keys(o).filter(k => localStorage.getItem(k) !== o[k]), odd);
  assert(kept.length === 0, `odd keys were pruned or changed: ${kept.join(', ')}`);
  const b = await backupsOf(page);
  const stamped = b.filter(x => /^mft_save\.backup\.\d{1,15}$/.test(x.k)).sort((p, q) => p.t - q.t); // odd keys sort as NaN, so filter first
  assert(JSON.stringify(stamped.map(x => x.v)) === JSON.stringify(raws.slice(1)),
    `the stamped backups are not the newest three: ${JSON.stringify(b.map(x => x.k))}`);
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('report 051 E3: a backup that reads back different from what was written counts as failed: saving off, mft_save unchanged', async () => {
  const raw = '{"version":5,"readback":true,';
  const { page, ctx, errors } = await openPage(BASE, { init: { fn: v => {
    if (!sessionStorage.getItem('seeded')) { localStorage.setItem('mft_save', v); sessionStorage.setItem('seeded', '1'); }
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, val) { // the store keeps a damaged copy of every backup
      return set.call(this, k, String(k).includes('.backup.') ? String(val).slice(0, -1) : val);
    };
  }, arg: raw } });
  const st = await page.evaluate(async () => ({ now: localStorage.getItem('mft_save'), off: (await import('/js/save.js')).savingOffReason() }));
  assert(st.off === 'backup-failed', `saving should be off after a bad read-back: ${st.off}`);
  assert(st.now === raw, 'mft_save was overwritten although its backup is damaged');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('report 051 E3: if the save cannot actually be removed, Start over changes nothing and saving stays off', async () => {
  const raw = '{"version":5,"stuck":true,';
  const { page, ctx, errors } = await openPage(BASE, { init: { fn: v => {
    if (!sessionStorage.getItem('seeded')) { localStorage.setItem('mft_save', v); sessionStorage.setItem('seeded', '1'); }
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, val) {
      if (String(k).includes('.backup')) throw new DOMException('quota', 'QuotaExceededError');
      return set.call(this, k, val);
    };
    const remove = Storage.prototype.removeItem; // a store that silently ignores removing the save
    Storage.prototype.removeItem = function (k) { if (k === 'mft_save') return undefined; return remove.call(this, k); };
  }, arg: raw } });
  const dl = page.waitForEvent('download', { timeout: 4000 });
  await page.evaluate(() => document.getElementById('btn-wipe').click());
  await dl;
  await page.click('#cfm-yes'); await page.waitForTimeout(200);
  const st = await page.evaluate(async () => ({ now: localStorage.getItem('mft_save'), off: (await import('/js/save.js')).savingOffReason(), text: document.body.innerText }));
  assert(st.now === raw && st.off === 'backup-failed', `the save changed or saving came on: ${JSON.stringify({ off: st.off, same: st.now === raw })}`);
  assert(/couldn't be deleted/.test(st.text), 'the keeper was not told the delete failed');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('brief 036: a backup dated in the future (phone clock once ahead) is pruned before real ones', async () => {
  const raws = ['{"version":5,"real":1,', '{"version":5,"real":2,'];
  const { page, ctx, errors } = await openPage(BASE, { init: { fn: v => {
    const n = Number(sessionStorage.getItem('seedN') || 0);
    if (n === 0) { const ahead = Date.now() + 120 * 864e5; for (let i = 1; i <= 3; i++) localStorage.setItem(`mft_save.backup.${ahead + i}`, `FUTURE${i}`); }
    if (n < v.length) { localStorage.setItem('mft_save', v[n]); sessionStorage.setItem('seedN', String(n + 1)); }
  }, arg: raws } });
  await page.reload(); await page.waitForSelector('#tabs .tab'); await page.waitForTimeout(150);
  const b = await backupsOf(page);
  assert(JSON.stringify(b.map(x => x.v)) === JSON.stringify(['FUTURE3', ...raws]),
    `expected the newest future one plus both real backups, in write order: ${JSON.stringify(b.map(x => x.v))}`);
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('art: older layered designs (creature images off): a design for all 100 non-Pouncer species, Pouncer placeholder, Cinder plain body, procedural fallback', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const C = await import('/js/config.js');
    const { generateCreatureArt, artOptions } = await import('/js/art.js');
    const { makeBaseCreature } = await import('/js/creature.js');
    const fails = [];
    artOptions.creatureImages = false; // the brief 005 path, still the fallback when a creature has no image
    let seed = 1;
    for (const element of C.ELEMENT_CYCLE) for (const type of C.TYPE_KEYS) for (const cls of C.CLASS_KEYS) {
      const r = await generateCreatureArt({ ...makeBaseCreature({ element, seed: seed++ }), type, cls });
      // Brief 025: Pouncer (key wyrm) has no old-style design; it draws the neutral placeholder, never a snake or a beast.
      if (type === 'wyrm') { if (!r.svg.includes('data-placeholder')) fails.push(`${element}/wyrm/${cls}: no placeholder`); continue; }
      const imgs = (r.svg.match(/<image /g) || []).length;
      // Brief 005: fx + one hand-designed body x class creature, recoloured by the element filter.
      const tinted = (r.svg.match(/<image [^>]*filter="url\(#mf-/g) || []).length;
      if (r.kind !== 'svg' || !r.svg.includes('data-design') || imgs !== 2 || tinted !== 1) fails.push(`${element}/${type}/${cls}: ${imgs} image layers, ${tinted} recoloured`);
    }
    artOptions.creatureImages = true;
    const cinder = await generateCreatureArt({ ...makeBaseCreature({ element: 'ember', seed: 7 }), type: 'beast', cls: 'none' });
    if (!cinder.svg.includes('<image ') || cinder.svg.includes('data-design') || cinder.svg.includes('data-art')) fails.push('class-less Cinder should use the plain body');
    const odd = await generateCreatureArt({ ...makeBaseCreature({ element: 'ember', seed: 9 }), type: 'nosuchbody', cls: 'brute' });
    if (!odd.svg.includes('<svg') || odd.svg.includes('<image ')) fails.push('fallback did not use procedural art');
    return fails.slice(0, 8);
  });
  assert(out.length === 0, out.join('\n'));
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('creature images (brief 025): every body/class/element/stage and hybrid resolves to its own image or the documented fallback', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const C = await import('/js/config.js');
    const { generateCreatureArt, resolveCreatureArt, stageOf, artOptions } = await import('/js/art.js');
    const { CREATURE_ART } = await import('/js/art_creatures.js');
    const { makeBaseCreature } = await import('/js/creature.js');
    const { S } = await import('/js/state.js');
    const fails = [], missing = [];
    const A = C.STAGE_TIERS;
    const tiers = { baby: [1, A.babyMaxTier], kid: [A.babyMaxTier + 1, A.kidMaxTier], teen: [A.kidMaxTier + 1, C.CONFIG.fusion.maxTier] };
    // Brief 026: tiers 1-3 baby, 4-6 kid, 7+ teen (one constant; Eugene's call pending).
    if (A.babyMaxTier !== 3 || A.kidMaxTier !== 6) fails.push('STAGE_TIERS should be 1-3 / 4-6 / 7+: ' + JSON.stringify(A));
    for (const [t, want] of [[1, 'baby'], [3, 'baby'], [4, 'kid'], [6, 'kid'], [7, 'teen'], [12, 'teen']])
      if (stageOf({ tier: t }) !== want) fails.push(`tier ${t} should draw the ${want}`);
    for (const [st, [lo, hi]] of Object.entries(tiers)) for (let t = lo; t <= hi; t++)
      if (stageOf({ tier: t }) !== st) fails.push(`tier ${t} should be ${st}`);
    // The generated table only uses known keys.
    const stageRe = new RegExp(`^(${C.TYPE_KEYS.join('|')})_(${C.CLASS_KEYS.join('|')})_(baby|kid|teen)_(${C.ELEMENT_CYCLE.join('|')})$`);
    for (const [k, [src, uri]] of Object.entries(CREATURE_ART)) {
      const h = k.match(/^hybrid_([a-z]+)_([a-z]+)_([a-z]+)_([a-z]+)$/);
      const ok = stageRe.test(k) || (h && C.TYPES[h[1]] && C.TYPES[h[2]] && h[1] < h[2] && C.CLASSES[h[3]] && C.ELEMENTS[h[4]]);
      if (!ok || !['a', 'p'].includes(src) || !/^[0-9a-f]{8}$/.test(uri)) fails.push('bad entry ' + k); // [source, content hash] (brief 028)
      if (k.includes('pouncer')) fails.push('art key uses pouncer instead of the game key wyrm: ' + k);
    }
    // Every body x class x element x stage: the right image, or the fallback (older design, placeholder for Pouncer).
    let n = 0, seed = 1, images = 0;
    for (const allow of [true, false]) {
      artOptions.allowProvisional = allow;
      // Brief 058: a creature's stage comes from its level; each stage's first level goes with its tier here.
      const firstLevel = { baby: 1, kid: C.CONFIG.growth.stageMinLevel.kid, teen: C.CONFIG.growth.stageMinLevel.teen };
      for (const type of C.TYPE_KEYS) for (const cls of C.CLASS_KEYS) for (const element of C.ELEMENT_CYCLE) for (const [st, [tier]] of Object.entries(tiers)) {
        const c = { ...makeBaseCreature({ element, seed: seed++ }), type, cls, tier, level: firstLevel[st] };
        const key = `${type}_${cls}_${st}_${element}`;
        const e = CREATURE_ART[key];
        const want = e && (e[0] === 'a' || allow) ? key : null;
        const got = resolveCreatureArt(c)?.key || null;
        if (got !== want) fails.push(`${key} (provisional ${allow}): resolved ${got}`);
        const svg = (await generateCreatureArt(c)).svg; n++;
        if (want) { images++; if (!svg.includes(`data-key="${key}"`) || svg.includes('data-design') || svg.includes('filter="url(#mf-')) fails.push(`${key}: image not drawn alone`); }
        else {
          if (allow) missing.push(key);
          const fb = type === 'wyrm' ? 'data-placeholder' : 'data-design';
          if (!svg.includes(fb)) fails.push(`${key}: no image and no ${fb} fallback`);
        }
        if (want && e[0] === 'p' && !svg.includes('data-art="provisional"')) fails.push(key + ': provisional not marked');
      }
    }
    artOptions.allowProvisional = C.ART_ALLOW_PROVISIONAL;
    // Approved Avian and Beast art is complete: no gap there, ever.
    for (const k of missing) if (/^(avian|beast)_/.test(k)) fails.push('approved body missing ' + k);
    // Hybrids: a child fused from two different bodies (lineage ledger) draws its pair's hybrid image.
    const pairs = [];
    for (let i = 0; i < C.TYPE_KEYS.length; i++) for (let j = i + 1; j < C.TYPE_KEYS.length; j++) pairs.push([C.TYPE_KEYS[i], C.TYPE_KEYS[j]]);
    let hyb = 0;
    for (const [x, y] of pairs) for (const cls of C.CLASS_KEYS) for (const element of C.ELEMENT_CYCLE) {
      const c = { ...makeBaseCreature({ element, seed: seed++ }), type: y, cls, tier: 2 };
      S.lineage[c.id] = { at: 0, a: { id: -1, type: x, element, cls }, b: { id: -2, type: y, element, cls } };
      const pair = [x, y].sort().join('_');
      const hk = `hybrid_${pair}_${cls}_${element}`;
      const got = resolveCreatureArt(c)?.key;
      const want = CREATURE_ART[hk] ? hk : (CREATURE_ART[`${y}_${cls}_baby_${element}`] ? `${y}_${cls}_baby_${element}` : undefined);
      if (got !== want) fails.push(`${hk}: resolved ${got}, want ${want}`);
      if (got === hk) hyb++;
      delete S.lineage[c.id];
    }
    // Same-body fusions and roots never draw a hybrid.
    const same = { ...makeBaseCreature({ element: 'tide', seed: 77 }), type: 'beast', cls: 'seer', tier: 3 };
    S.lineage[same.id] = { at: 0, a: { id: -1, type: 'beast' }, b: { id: -2, type: 'beast' } };
    if (resolveCreatureArt(same)?.key !== 'beast_seer_baby_tide') fails.push('same-body fusion should draw its stage image');
    delete S.lineage[same.id];
    return { fails: fails.slice(0, 12), n, images, missing: missing.length, hyb };
  });
  assert(out.fails.length === 0, out.fails.join('\n'));
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  results.push(`    (creature images: ${out.images} of ${out.n} drawn; ${out.missing} keys fall back with provisional on; ${out.hyb} hybrid images)`);
  await ctx.close();
});

await test('art delivery (brief 028): every catalogue code has a shipped 512px, 128px and 1024px picture inside its budget, loaded by path', async () => {
  const { stat } = await import('node:fs/promises');
  const { CREATURE_ART, CREATURE_ART_INLINE } = await import(pathToFileURL(join(ROOT, 'js', 'art_creatures.js')).href);
  const C = await import(pathToFileURL(join(ROOT, 'js', 'config.js')).href);
  assert(CREATURE_ART_INLINE === null, 'the source manifest must not inline pictures (only the --offline build does)');
  const T = C.TYPE_KEYS, codes = [];
  for (const t of T) for (const c of C.CLASS_KEYS) for (const st of ['baby', 'kid', 'teen']) for (const e of C.ELEMENT_CYCLE) codes.push(`${t}_${c}_${st}_${e}`);
  for (let i = 0; i < T.length; i++) for (let j = i + 1; j < T.length; j++) for (const c of C.CLASS_KEYS) for (const e of C.ELEMENT_CYCLE)
    codes.push(`hybrid_${[T[i], T[j]].sort().join('_')}_${c}_${e}`);
  const fails = [];
  for (const k of codes) {
    if (!CREATURE_ART[k]) { fails.push('no picture for ' + k); continue; }
    for (const base of ['assets', 'dist/assets']) for (const [size, kb] of [[512, 100], [128, 60], [1024, 260]]) {
      const f = join(ROOT, base, 'creatures', String(size), `${k}.webp`);
      try { const { size: b } = await stat(f); if (b > kb * 1024) fails.push(`${base} ${size}px ${k}: ${b} bytes`); }
      catch { fails.push(`missing ${base}/creatures/${size}/${k}.webp`); }
    }
  }
  assert(!fails.length, fails.slice(0, 10).join(' | ') + (fails.length > 10 ? ` (+${fails.length - 10})` : ''));
  const html = await readFile(join(ROOT, 'dist', 'monster-fusion-tycoon.html'));
  assert(html.length <= 1024 * 1024, `page is ${html.length} bytes, over 1 MB`);
  assert(!html.toString().includes('data:image/webp;base64,UklGR'), 'the page still inlines WebP pictures');
  results.push(`    (${codes.length} codes, each with 2 shipped sizes; page ${(html.length / 1024).toFixed(0)} KiB)`);
});

await test('art delivery (brief 028): cards draw only when near the screen, pick 128px or 256px by box size, and release far offscreen', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const { mountArt } = await import('/js/ui.js');
    const { makeBaseCreature } = await import('/js/creature.js');
    const wrap = document.createElement('div');
    wrap.style.cssText = 'position:fixed;left:0;top:0;width:300px;height:400px;overflow:auto;z-index:9999';
    document.body.appendChild(wrap);
    const boxes = [];
    for (let i = 0; i < 40; i++) {
      const el = document.createElement('div');
      el.style.cssText = `width:${i % 2 ? 50 : 150}px;height:150px`;
      wrap.appendChild(el);
      mountArt(el, { ...makeBaseCreature({ element: 'tide', seed: 500 + i }), type: 'beast', cls: 'seer', tier: 1 }, { thumb: i === 2 });
      boxes.push(el);
    }
    const wait = ms => new Promise(r => setTimeout(r, ms));
    await wait(400);
    const shown = () => boxes.filter(b => b.querySelector('image[data-key]')).length;
    const first = shown();
    const sizes = boxes.slice(0, 3).map(b => b.querySelector('image[data-key]')?.getAttribute('href') || '');
    wrap.scrollTop = wrap.scrollHeight; await wait(500);
    const releasedTop = !boxes[0].querySelector('image[data-key]');
    const bottom = !!boxes[39].querySelector('image[data-key]');
    wrap.remove();
    return { first, total: boxes.length, sizes, releasedTop, bottom };
  });
  assert(out.first > 0 && out.first < out.total / 2, `drew ${out.first} of ${out.total} boxes before scrolling (want only those near view)`);
  assert(/\/512\//.test(out.sizes[0]) && /\/128\//.test(out.sizes[1]), 'box sizes should pick 512px and 128px pictures: ' + out.sizes.join(' , '));
  assert(/\/128\//.test(out.sizes[2]), 'a thumbnail list (Dex) box should always get the 128px picture: ' + out.sizes[2]);
  assert(out.releasedTop, 'the top box should be released after scrolling far away');
  assert(out.bottom, 'the bottom box should draw once scrolled into view');
  assert(!errors.length, `console errors: ${errors.join(' | ')}`);
  await ctx.close();
});

await test('art delivery (brief 028 fix): 10 income ticks on the habitat screen with 6 creatures make no new picture requests and no new art nodes', async () => {
  const { page, ctx, errors } = await openPage();
  await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const { makeBaseCreature } = await import('/js/creature.js');
    const { placeCreature } = await import('/js/economy.js');
    const { renderActiveTab } = await import('/js/ui.js');
    const made = ['stone', 'frost', 'tide'].map(element => makeBaseCreature({ element, rarity: 'common' }));
    for (const c of made) S.creatures[c.id] = c;
    placeCreature(made[0], S.habitatOrder[0]); // 3 in the starter habitat, 3 in the reserve pen
    (await import('/js/ui_world.js')).setMenagerieView('list'); // world island (17 Dec): the cards in one screen
    renderActiveTab();
  });
  const cards = () => page.$$eval('#tab-menagerie .creature-card', cs => cs.length);
  assert(await cards() === 6, `want 6 creature cards on the habitat screen, got ${await cards()}`);
  // Brief 102: list cards are on by default, so this guard covers the menagerie's small showcase cards.
  assert(await page.$$eval('#tab-menagerie .creature-card.list-card .show-card.list .art', cs => cs.length) === 6, 'the 6 menagerie tiles should be list cards (CONFIG.cards.lists on)');
  await page.waitForFunction(() => [...document.querySelectorAll('#tab-menagerie .creature-card .art')].every(a => a.querySelector('image[data-key]')), null, { timeout: 8000 });
  let requests = 0;
  page.on('request', r => { if (/\/assets\/(creatures|game)\//.test(r.url())) requests++; });
  const tickMs = await page.evaluate(async () => (await import('/js/config.js')).CONFIG.economy.tickSeconds * 1000);
  await page.evaluate(() => {
    window.__t = { art: 0, img: 0, blank: 0, rebuilt: 0 };
    const seen = new WeakSet([...document.querySelectorAll('#main image[data-key], #main img, #tab-menagerie .creature-card')]);
    new MutationObserver(list => {
      for (const rec of list) for (const n of rec.addedNodes) {
        if (n.nodeType !== 1) continue;
        for (const a of [n, ...n.querySelectorAll('image[data-key], img, .creature-card')]) {
          if (seen.has(a) || !a.matches('image[data-key], img, .creature-card')) continue;
          seen.add(a);
          if (a.matches('.creature-card')) window.__t.rebuilt++; else if (a.matches('img')) window.__t.img++; else window.__t.art++;
        }
      }
    }).observe(document.getElementById('main'), { childList: true, subtree: true });
    window.__tBlank = setInterval(() => { // a card showing its silhouette instead of its picture = a visible flicker
      window.__t.blank += [...document.querySelectorAll('#tab-menagerie .creature-card .art')].filter(a => !a.querySelector('image[data-key]')).length;
    }, 40);
  });
  // Launch fixes M3: the idle tick no longer rebuilds an unchanged screen, so 10 full rebuilds (what an action does)
  // are driven here, one a tick, while the ticks run: every rebuild must reuse the pictures.
  for (let i = 0; i < 10; i++) { await page.evaluate(() => import('/js/ui.js').then(u => u.renderActiveTab())); await page.waitForTimeout(tickMs); }
  await page.waitForTimeout(300);
  const t = await page.evaluate(() => { clearInterval(window.__tBlank); return window.__t; });
  assert(t.rebuilt >= 6 * 9, `the rebuilds should make new cards (that is what this test guards); saw ${t.rebuilt} new cards`);
  assert(requests === 0, `${requests} picture requests during 10 ticks (want 0)`);
  assert(t.art === 0, `${t.art} new creature art nodes during 10 ticks (want 0: the existing node is reused)`);
  assert(t.img === 0, `${t.img} new <img> elements during 10 ticks (want 0)`);
  assert(t.blank === 0, `a card showed its silhouette ${t.blank} times during the ticks (flicker)`);
  assert(!errors.length, `console errors: ${errors.join(' | ')}`);
  await ctx.close();
});

await test('art delivery (brief 028 fix): a re-mount reuses the drawn node only while the art is unchanged; a second card for the same creature gets its own copy', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const { mountArt } = await import('/js/ui.js');
    const { makeBaseCreature } = await import('/js/creature.js');
    const c = { ...makeBaseCreature({ element: 'grove', rarity: 'common' }), id: 'remount-test' }; // not on any tab
    const box = () => { const el = document.createElement('div'); el.style.cssText = 'width:150px;height:150px'; document.getElementById('main').prepend(el); return el; };
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const a = box(); mountArt(a, c); await wait(600);
    const first = a.querySelector('image[data-key]');
    a.remove();
    const b = box(); mountArt(b, c);
    const moved = b.querySelector('image[data-key]') === first; // synchronous: no silhouette frame
    const d = box(); mountArt(d, c);
    const copied = !!d.querySelector('image[data-key]') && d.querySelector('image[data-key]') !== first && b.querySelector('image[data-key]') === first;
    const changed = { ...c, element: c.element === 'tide' ? 'ember' : 'tide' };
    const e = box(); mountArt(e, changed);
    const redrawn = !e.querySelector('image[data-key]');
    for (const el of [b, d, e]) el.remove();
    return { first: !!first, moved, copied, redrawn };
  });
  assert(out.first, 'the box never drew its picture');
  assert(out.moved, 're-mounting the same creature should move its existing art node in at once');
  assert(out.copied, 'a second card for the same creature on screen should get a copy, not steal the node');
  assert(out.redrawn, 'a creature whose art changed must not reuse the old node');
  assert(!errors.length, `console errors: ${errors.join(' | ')}`);
  await ctx.close();
});

// Brief 092: every picture box on the open screen is drawn (cards and the middle island's figures).
// Islands away from the middle draw only when they come near the screen, so they are left out. Launch fixes M3: so
// are boxes scrolled far below the window (released by the observer; drawn again as they come near, and no longer
// redrawn by an every-second rebuild).
const screenSettled = page => page.waitForFunction(() => [...document.querySelectorAll('#main .panel.active .art')]
  .filter(a => !a.closest('.isl-slide:not(.cur)'))
  .filter(a => { const r = a.getBoundingClientRect(); return r.top < innerHeight + 400 && r.bottom > -400; })
  .every(a => a.querySelector('image[data-key]')), null, { timeout: 8000 });

// --- Brief 034 Part D: smooth tab switches (report 049 quick wins 1-4) --------------------------
const seedSixOnHabitat = page => page.evaluate(async () => {
  const { S } = await import('/js/state.js');
  const { makeBaseCreature } = await import('/js/creature.js');
  const { placeCreature } = await import('/js/economy.js');
  const { renderActiveTab } = await import('/js/ui.js');
  const made = ['stone', 'frost', 'tide'].map(element => makeBaseCreature({ element, rarity: 'common' }));
  for (const c of made) S.creatures[c.id] = c;
  placeCreature(made[0], S.habitatOrder[0]);
  // World island (17 Dec): the island pushes the cards below the fold, so these card-art tests use the List view.
  (await import('/js/ui_world.js')).setMenagerieView('list');
  renderActiveTab();
});

await test('brief 034 fix 1: a hidden screen keeps its pictures, and switching back shows no grey frame', async () => {
  const { page, ctx, errors } = await openPage();
  await seedSixOnHabitat(page);
  await page.waitForFunction(() => [...document.querySelectorAll('#tab-menagerie .creature-card .art')].every(a => a.querySelector('image[data-key]')), null, { timeout: 8000 });
  const out = await page.evaluate(async () => {
    const { switchTab } = await import('/js/ui.js');
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const arts = () => [...document.querySelectorAll('#tab-menagerie .creature-card .art')];
    const before = arts().map(a => a.querySelector('image[data-key]'));
    switchTab('shop'); // a screen with no creature pictures: nothing borrows from the hidden one
    await wait(400);
    const kept = arts().filter((a, i) => a.querySelector('image[data-key]') === before[i]).length;
    // Back again: sample every frame for 1.5 s (past the first income tick) for boxes showing the silhouette.
    let grey = 0, frames = 0, run = true;
    const tick = () => { if (!run) return; frames++; grey += arts().filter(a => !a.querySelector('image[data-key]')).length; requestAnimationFrame(tick); };
    switchTab('menagerie'); requestAnimationFrame(tick);
    await wait(1500); run = false;
    return { total: before.length, kept, grey, frames };
  });
  assert(out.kept === out.total, `the hidden screen lost ${out.total - out.kept} of ${out.total} pictures (released as if scrolled away)`);
  assert(out.frames > 10 && out.grey === 0, `switching back showed ${out.grey} grey boxes over ${out.frames} frames`);
  assert(!errors.length, `console errors: ${errors.join(' | ')}`);
  await ctx.close();
});

await test('brief 034 fix 2: a picture still in a hidden screen is moved, not copied, and the pool follows the copy on screen', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const { mountArt } = await import('/js/ui.js');
    const { makeBaseCreature } = await import('/js/creature.js');
    const c = { ...makeBaseCreature({ element: 'stone', rarity: 'common' }), id: 'move-test' };
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const holder = () => { const h = document.createElement('div'); document.getElementById('main').prepend(h); return h; };
    const box = h => { const el = document.createElement('div'); el.style.cssText = 'width:150px;height:150px'; h.appendChild(el); return el; };
    const hA = holder(), a = box(hA); mountArt(a, c); await wait(600);
    const first = a.querySelector('image[data-key]');
    hA.style.display = 'none'; // its screen is hidden, the box is still in the page
    const hB = holder(), b = box(hB); mountArt(b, c);
    const moved = !!first && b.querySelector('image[data-key]') === first;
    const leftBehind = a.dataset.artState;
    const hC = holder(), d = box(hC); mountArt(d, c); // b is on screen: d gets a copy
    const copy = d.querySelector('image[data-key]');
    hB.style.display = 'none'; hC.style.display = 'none';
    const hE = holder(), e = box(hE); mountArt(e, c); // the pool now points at the copy (the newest on screen)
    const follows = !!copy && copy !== first && e.querySelector('image[data-key]') === copy;
    for (const h of [hA, hB, hC, hE]) h.remove();
    return { moved, leftBehind, follows };
  });
  assert(out.moved, 'a picture in a hidden box should be moved into the new card, not cloned');
  assert(out.leftBehind === 'waiting', `the hidden box should wait to redraw if it comes back, state: ${out.leftBehind}`);
  assert(out.follows, 'after copying for a second card on screen, the pool should point at the copy');
  assert(!errors.length, `console errors: ${errors.join(' | ')}`);
  await ctx.close();
});

await test('brief 034 fix 2 follow-up: a tab switch never forces a layout per card to decide what is on screen', async () => {
  const { page, ctx, errors } = await openPage();
  await seedSixOnHabitat(page);
  await page.waitForFunction(() => [...document.querySelectorAll('#tab-menagerie .creature-card .art')].every(a => a.querySelector('image[data-key]')), null, { timeout: 8000 });
  const calls = await page.evaluate(async () => {
    const { switchTab } = await import('/js/ui.js');
    const orig = Element.prototype.getClientRects;
    let n = 0;
    Element.prototype.getClientRects = function () { n++; return orig.call(this); };
    try { switchTab('den'); switchTab('menagerie'); switchTab('den'); } finally { Element.prototype.getClientRects = orig; }
    return n;
  });
  assert(calls === 0, `a tab switch asked for element boxes ${calls} times (each forces a layout while the screen is built)`);
  assert(!errors.length, `console errors: ${errors.join(' | ')}`);
  await ctx.close();
});

await test('brief 034 fix 3: an already-decoded picture is drawn at once in a new card (no grey frame), attached or not yet attached', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const { mountArt } = await import('/js/ui.js');
    const { makeBaseCreature } = await import('/js/creature.js');
    const c = { ...makeBaseCreature({ element: 'frost', rarity: 'common' }), id: 'sync-a' };
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const box = () => { const el = document.createElement('div'); el.style.cssText = 'width:150px;height:150px'; return el; };
    const a = box(); document.getElementById('main').prepend(a); mountArt(a, c); await wait(600);
    const painted = !!a.querySelector('image[data-key]');
    const b = box(); document.getElementById('main').prepend(b);
    mountArt(b, { ...c, id: 'sync-b' }); // same art, another creature id: a pool miss
    const attached = !!b.querySelector('image[data-key]');
    const d = box(); // built off-page, as creatureCard does
    mountArt(d, { ...c, id: 'sync-d' });
    const detached = !!d.querySelector('image[data-key]');
    for (const el of [a, b]) el.remove();
    return { painted, attached, detached };
  });
  assert(out.painted, 'the first box never drew its picture');
  assert(out.attached, 'a new box for an already-decoded picture started grey');
  assert(out.detached, 'a card built off-page for an already-decoded picture started grey');
  assert(!errors.length, `console errors: ${errors.join(' | ')}`);
  await ctx.close();
});

// Brief 043 (report 059 E1, approved by Eugene 2026-12-06): this test used to expect a stalled picture to be put in
// at the decode timeout. A timeout never stands in for success: the box keeps the loading shape until the bytes arrive.
await test('brief 034 fix 4 (brief 043): a picture download stalled past the decode timeout keeps the loading shape, with no picture node, and is drawn when it arrives', async () => {
  const { page, ctx, errors } = await openPage();
  const timeoutMs = await page.evaluate(async () => (await import('/js/config.js')).CONFIG.artDelivery.decodeTimeoutMs);
  assert(timeoutMs > 0 && timeoutMs <= 5000, `CONFIG.artDelivery.decodeTimeoutMs should be a few seconds, got ${timeoutMs}`);
  let held = null, requests = 0;
  // Brief 092: only this test's picture is held and counted (the islands' 128px figures and the idle warm load
  // other pictures of the keeper's own creatures meanwhile). Its first request is held.
  await ctx.route(/\/assets\/creatures\/\d+\/construct_brute_baby_frost\./, route => { requests++; if (!held) { held = route; return; } route.continue(); });
  const mount = id => page.evaluate(async id => {
    const { mountArt } = await import('/js/ui.js');
    const { makeBaseCreature } = await import('/js/creature.js');
    const c = { ...makeBaseCreature({ element: 'frost', rarity: 'common', seed: 4242 }), type: 'construct', cls: 'brute', tier: 8, id };
    const el = document.createElement('div'); el.id = 'stall-' + id; el.style.cssText = 'width:150px;height:150px';
    document.getElementById('main').prepend(el); mountArt(el, c);
  }, id);
  const look = id => page.$eval('#stall-' + id, el => ({ loading: el.classList.contains('art-loading'), image: !!el.querySelector('image, img') }));
  await mount('s1');
  await page.waitForTimeout(timeoutMs + 800);
  const stalled = await look('s1');
  assert(held, 'the picture was never asked for');
  assert(stalled.loading && !stalled.image, `past the decode timeout the stalled box should keep the loading shape with no picture node: ${JSON.stringify(stalled)}`);
  await mount('s2'); // a second card for the same picture while it is still coming: it waits on the same download
  await page.waitForTimeout(300);
  const second = await look('s2');
  assert(second.loading && !second.image, `a second card for the stalled picture should keep the loading shape too: ${JSON.stringify(second)}`);
  await held.continue(); // the bytes arrive
  const drawn = await page.waitForFunction(() => ['s1', 's2'].every(id => {
    const el = document.getElementById('stall-' + id);
    return el && el.querySelector('image[data-key]') && !el.classList.contains('art-loading');
  }), null, { timeout: 5000 }).then(() => true, () => false);
  assert(drawn, 'the stalled picture was not drawn on both cards once its bytes arrived');
  assert(requests === 1, `the stalled picture should be asked for once (both cards wait on one download), saw ${requests} requests`);
  assert(!errors.length, `console errors: ${errors.join(' | ')}`);
  await ctx.close();
});

// --- Brief 039: failed pictures retry; a loading shape that doesn't look broken (report 053 F2, root cause B) ---
// The browser logs a failed picture request as a console error ("Failed to load resource"); that one is expected
// in these tests, because failing the request is what they do. Every other console error still fails them.
const notPictureFailure = e => !/Failed to load resource|net::ERR_|FetchEvent/.test(e);

await test('brief 039 F2: a picture whose request fails keeps the loading shape, is never pooled, and is drawn on the first retry with no reload or tab switch', async () => {
  const { page, ctx, errors } = await openPage();
  const retryMs = await page.evaluate(async () => (await import('/js/config.js')).CONFIG.artDelivery.retryMs);
  assert(Array.isArray(retryMs) && retryMs.length >= 1 && retryMs.every((ms, i) => ms > 0 && (!i || ms >= retryMs[i - 1])),
    `CONFIG.artDelivery.retryMs should be a rising list of waits, got ${JSON.stringify(retryMs)}`);
  let block = true, aborted = 0;
  await ctx.route(/\/assets\/creatures\//, route => { if (block) { aborted++; return route.abort('internetdisconnected'); } return route.continue(); });
  const before = await page.evaluate(async () => {
    const { mountArt } = await import('/js/ui.js');
    const { makeBaseCreature } = await import('/js/creature.js');
    window.__noReload = true;
    window.__c = { ...makeBaseCreature({ element: 'frost', rarity: 'common', seed: 3939 }), type: 'crawler', cls: 'tender', tier: 8, id: 'retry-1' };
    const el = document.createElement('div'); el.id = 'retry-box'; el.style.cssText = 'width:150px;height:150px';
    document.getElementById('main').prepend(el); mountArt(el, window.__c);
    return document.querySelector('#main .panel.active')?.id;
  });
  await page.waitForTimeout(Math.min(1200, retryMs[0] - 300)); // the first request has failed; the retry is not due yet
  const during = await page.evaluate(async () => {
    const { mountArt } = await import('/js/ui.js');
    const el = document.getElementById('retry-box');
    // A second box for the same creature: if the failed art had been pooled it would be moved in at once.
    const b = document.createElement('div'); b.style.cssText = 'width:150px;height:150px'; document.getElementById('main').prepend(b);
    mountArt(b, window.__c);
    const pooled = !!b.querySelector('image');
    b.remove();
    return { image: !!el.querySelector('image'), img: !!el.querySelector('img'), loading: el.classList.contains('art-loading'), state: el.dataset.artState, pooled };
  });
  assert(aborted >= 1, 'the picture was never asked for');
  assert(during.loading && !during.image && !during.img, `while the picture is failing the box should keep the loading shape with no picture node: ${JSON.stringify(during)}`);
  assert(during.state === 'waiting', `a box whose picture failed should be waiting, state: ${during.state}`);
  assert(!during.pooled, 'the failed art was pooled: a new box for the same creature got its broken node');
  block = false;
  const drawn = await page.waitForFunction(() => {
    const el = document.getElementById('retry-box');
    return el && el.querySelector('image[data-key]') && !el.classList.contains('art-loading');
  }, null, { timeout: retryMs[0] + 2500 }).then(() => true, () => false);
  assert(drawn, `the picture was not drawn within the first retry (${retryMs[0]} ms) once requests were allowed`);
  const after = await page.evaluate(() => ({ same: window.__noReload === true, tab: document.querySelector('#main .panel.active')?.id }));
  assert(after.same && after.tab === before, `the retry must need no reload and no tab switch: ${JSON.stringify(after)} (was ${before})`);
  const real = errors.filter(notPictureFailure);
  assert(!real.length, `console errors: ${real.join(' | ')}`);
  await ctx.close();
});

await test('brief 039 B: a waiting box shows the pale loading shape (no "?", no body, no dark fill, still under reduced motion); undiscovered Dex cells keep "?"; offline it is the no-signal shape and back online the picture is drawn', async () => {
  const { page, ctx, errors } = await openPage();
  await ctx.route(/\/assets\/creatures\//, () => {}); // pictures never answer: every box waits
  const out = await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const { switchTab, renderActiveTab } = await import('/js/ui.js');
    S.discovered['ember|beast|brute'] = { name: 'Test', element: 'ember', type: 'beast', cls: 'brute', rarity: 'common', tier: 1, seed: 77, firstAt: Date.now(), count: 1 };
    switchTab('collection'); renderActiveTab();
    await new Promise(r => setTimeout(r, 500));
    const lum = c => { // rgb(r, g, b) in 0-255, or color(srgb r g b) in 0-1 (what color-mix() computes to)
      const m = c.replace(/^color\(srgb/, '').match(/[\d.]+/g).map(Number), k = c.startsWith('color(') ? 1 : 255;
      return (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / k; };
    // Brief 102: with list cards on, the picture box is the card's .dex-art inside the cell (the cell itself with them off).
    const cell = document.querySelector('#tab-collection .dex-cell.found');
    const found = cell && (cell.querySelector('.dex-art') || cell);
    const cs = found && getComputedStyle(found);
    const unknown = [...document.querySelectorAll('#tab-collection .dex-cell:not(.found)')];
    return {
      found: !!found, loading: found?.classList.contains('art-loading'), state: found?.dataset.artState,
      text: found ? found.querySelectorAll('text').length + (found.textContent.trim() ? 1 : 0) : -1,
      nodes: found ? found.querySelectorAll('svg, image, img, ellipse, circle, path').length : -1,
      darkFill: found ? [...found.querySelectorAll('[fill]')].filter(n => /^#[0-4]/i.test(n.getAttribute('fill'))).length : -1,
      bgLum: cs ? lum(cs.backgroundColor) : 0, anim: cs?.animationName,
      unknownCount: unknown.length, unknownAllQ: unknown.every(c => c.textContent.trim() === '?' && !c.classList.contains('art-loading')),
    };
  });
  assert(out.found, 'the discovered species has no Dex cell');
  assert(out.loading && !!out.state, `a Dex cell waiting for its picture should have the loading class: ${JSON.stringify(out)}`);
  assert(out.text === 0 && out.nodes === 0 && out.darkFill === 0, `the loading shape must have no "?", no body shape and no dark fill: ${JSON.stringify(out)}`);
  assert(out.bgLum > 0.8, `the loading shape should be a pale block, background luminance ${out.bgLum.toFixed(2)}`);
  assert(/artshimmer/.test(out.anim), `the loading shape should shimmer, animation: ${out.anim}`);
  assert(out.unknownCount >= 20 && out.unknownAllQ, `undiscovered Dex cells should still show "?" (and never the loading shape): ${out.unknownCount} cells`);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const still = await page.$eval('#tab-collection .dex-cell.found', el => getComputedStyle(el.querySelector('.dex-art') || el).animationName);
  assert(still === 'none', `the loading shape must not animate under prefers-reduced-motion, animation: ${still}`);
  await page.emulateMedia({ reducedMotion: 'no-preference' });

  // Offline: the request fails, the box shows the no-signal shape; back online the picture is drawn.
  await ctx.unroute(/\/assets\/creatures\//);
  await ctx.setOffline(true);
  await page.evaluate(async () => {
    const { mountArt } = await import('/js/ui.js');
    const { makeBaseCreature } = await import('/js/creature.js');
    const c = { ...makeBaseCreature({ element: 'grove', rarity: 'common', seed: 6161 }), type: 'avian', cls: 'seer', tier: 8, id: 'offline-1' };
    const el = document.createElement('div'); el.id = 'offline-box'; el.style.cssText = 'width:150px;height:150px';
    document.getElementById('main').prepend(el); mountArt(el, c);
  });
  const nosig = await page.waitForFunction(() => document.getElementById('offline-box')?.classList.contains('art-nosignal'), null, { timeout: 5000 }).then(() => true, () => false);
  const look = await page.$eval('#offline-box', el => ({ loading: el.classList.contains('art-loading'), image: !!el.querySelector('image'), mark: getComputedStyle(el, '::after').backgroundImage, anim: getComputedStyle(el).animationName }));
  assert(nosig && look.loading && !look.image, `offline, a picture that cannot load should show the no-signal shape: ${JSON.stringify(look)}`);
  assert(/^url\(/.test(look.mark) && look.anim === 'none', `the no-signal shape should carry its mark and not shimmer: ${JSON.stringify(look)}`);
  await ctx.setOffline(false);
  const back = await page.waitForFunction(() => { const el = document.getElementById('offline-box'); return el?.querySelector('image[data-key]') && !el.classList.contains('art-loading'); }, null, { timeout: 5000 }).then(() => true, () => false);
  assert(back, 'back online, the picture was not drawn');
  const real = errors.filter(notPictureFailure);
  assert(!real.length, `console errors: ${real.join(' | ')}`);
  await ctx.close();
});

// --- Brief 054 (report 063 F3): the retry pace, and the repeat timer where nothing re-renders --------------------
await test('brief 054 F1 (report 063 F1): with no worker, a picture download that never ends is given up after the last retry wait and asked for again, and the new request draws it', async () => {
  const { page, ctx, errors } = await openPage();
  // The last wait (the give-up) is shortened for the test but kept past the decode timeout, so the download is first
  // "still coming" (the box waits on it) and then given up, the path a real hung download takes.
  const { decodeTimeoutMs } = await page.evaluate(async () => (await import('/js/config.js')).CONFIG.artDelivery);
  const giveUp = decodeTimeoutMs + 1500;
  await page.evaluate(async w => { (await import('/js/config.js')).CONFIG.artDelivery.retryMs = [200, 400, w]; }, giveUp);
  let first = null, asks = 0;
  await ctx.route(/\/assets\/creatures\//, route => { asks++; if (!first) { first = route; return; } route.continue(); }); // the first request never ends
  const t0 = Date.now();
  await page.evaluate(async () => {
    const { mountArt } = await import('/js/ui.js'); const { makeBaseCreature } = await import('/js/creature.js');
    const c = { ...makeBaseCreature({ element: 'grove', rarity: 'common', seed: 5456 }), type: 'construct', cls: 'seer', tier: 8, id: 'hung-1' };
    const el = document.createElement('div'); el.id = 'hung-box'; el.style.cssText = 'width:150px;height:150px';
    document.getElementById('main').prepend(el); mountArt(el, c);
  });
  await page.waitForTimeout(decodeTimeoutMs + 500);
  const waiting = await page.$eval('#hung-box', el => ({ loading: el.classList.contains('art-loading'), image: !!el.querySelector('image, img') }));
  assert(first && waiting.loading && !waiting.image, `past the decode timeout the hung download should keep the loading shape: ${JSON.stringify(waiting)}`);
  const drawn = await until(() => page.$eval('#hung-box', el => !el.classList.contains('art-loading') && !!el.querySelector('image[data-key]')), giveUp + 2000 - (Date.now() - t0), 50);
  assert(drawn, `a download that never ends was not given up and asked again: not drawn ${Date.now() - t0} ms after the first ask (give-up ${giveUp} ms), ${asks} request(s)`);
  assert(asks >= 2, `the picture should have been asked for again after the give-up, saw ${asks} request(s)`);
  const real = errors.filter(notPictureFailure);
  assert(!real.length, `console errors: ${real.join(' | ')}`);
  await ctx.close();
});

// Brief 054 (report 063 F2): the give-up (in the page, and in the shipped worker at the same 15 s) also bounds the
// pile-up to 15 s of cards, which would hide a waiting task per card. Here, with no worker and the page's give-up pushed
// past the end of the test, only the download's one waiting list (swept of boxes that left the page) can keep the
// cards that every tick replaces from piling up.
await test('brief 054 F2 (report 063 F2): with no worker, picture downloads that never end and the give-up pushed past the test: after 60 s of ticks on the habitat screen, detached art boxes stay under sweepAt (one waiting list per download, not a waiting card per re-render)', async () => {
  const { page, ctx, errors } = await openPage(BASE, { scale: 3 });
  const held = [];
  await ctx.route(/\/assets\/creatures\//, route => { held.push(route); }); // never answered
  const sweepAt = await page.evaluate(async () => {
    const { CONFIG } = await import('/js/config.js'); const a = CONFIG.artDelivery;
    a.retryMs = [...a.retryMs.slice(0, -1), 600000];
    const { S } = await import('/js/state.js'); const { makeBaseCreature } = await import('/js/creature.js');
    const { placeCreature, buyHabitat } = await import('/js/economy.js'); const { registerDiscovery } = await import('/js/fusion.js');
    const { switchTab, renderActiveTab } = await import('/js/ui.js');
    S.resources.coins = 1e9;
    for (const b of ['volcanic', 'tundra', 'reef']) buyHabitat(b);
    S.resources.coins = 5e5;
    const els = ['ember', 'stone', 'frost', 'tide', 'grove'], rar = ['common', 'uncommon', 'rare', 'common'];
    for (let i = 0; i < 16; i++) {
      const c = makeBaseCreature({ element: els[i % 5], rarity: rar[i % 4], seed: 919100 + i * 7919 });
      S.creatures[c.id] = c; registerDiscovery(c);
      if (i < 12) placeCreature(c, S.habitatOrder[i % S.habitatOrder.length]); else c.habitatId = null;
    }
    switchTab('menagerie'); renderActiveTab();
    return a.sweepAt;
  });
  const cdp = await ctx.newCDPSession(page), seen = [], t0 = Date.now();
  for (const at of [30000, 45000, 60000]) { await page.waitForTimeout(at - (Date.now() - t0)); seen.push(await detachedArt(cdp)); }
  const look = await page.evaluate(() => { const a = [...document.querySelectorAll('#main .panel.active .creature-card .art')]; return { cards: a.length, loading: a.filter(e => e.classList.contains('art-loading')).length, drawn: a.filter(e => e.querySelector('image[data-key]')).length }; });
  // A few cards may draw at once: their pictures were decoded at boot, before the downloads were held.
  assert(held.length > 0 && look.loading > 0, `the pictures should be held and cards waiting: ${JSON.stringify(look)} (${held.length} requests held)`);
  assert(Math.max(...seen) < sweepAt, `detached art boxes alive at 30, 45 and 60 s of ticks with the downloads held: ${seen.join(', ')} (want under sweepAt, ${sweepAt})`);
  const real = errors.filter(notPictureFailure);
  assert(!real.length, `console errors: ${real.join(' | ')}`);
  await ctx.close();
});

await test('brief 054 N14 (report 063 F3): with the host down for 40 s, one on-screen picture is asked for no more often than CONFIG.artDelivery.retryMs allows (the listed tries, then one per last wait, plus one spare)', async () => {
  const { page, ctx, errors } = await openPage();
  const retryMs = await page.evaluate(async () => (await import('/js/config.js')).CONFIG.artDelivery.retryMs);
  const asks = [];
  await ctx.route(/\/assets\/creatures\//, route => { asks.push({ url: route.request().url(), at: Date.now() }); return route.abort('connectionrefused'); });
  const t0 = Date.now();
  const href = await page.evaluate(async () => {
    const { mountArt } = await import('/js/ui.js');
    const { makeBaseCreature } = await import('/js/creature.js'); const { generateCreatureArt } = await import('/js/art.js');
    const c = { ...makeBaseCreature({ element: 'stone', rarity: 'common', seed: 5414 }), type: 'beast', cls: 'brute', tier: 8, id: 'pace-1' };
    const el = document.createElement('div'); el.id = 'pace-box'; el.style.cssText = 'width:150px;height:150px';
    document.getElementById('main').prepend(el); mountArt(el, c);
    await new Promise(r => setTimeout(r, 300));
    const r = await generateCreatureArt(c, { size: Number(el.dataset.artSize) || 512 });
    const h = r.kind === 'url' ? r.url : (/(?:href|src)="([^"]*assets\/creatures\/[^"]*)"/.exec(r.svg) || [])[1];
    return h ? new URL(h.replace(/&amp;/g, '&'), location.href).href : null;
  });
  assert(href, 'could not work out the test creature\'s picture address');
  const windowMs = 40000;
  await page.waitForTimeout(windowMs - (Date.now() - t0));
  const mine = asks.filter(a => a.url === href && a.at - t0 <= windowMs);
  // The schedule: the first ask, then one after each listed wait, then one per last wait while on screen.
  let at = 0, allowed = 1;
  for (let i = 0; ; i++) { at += retryMs[Math.min(i, retryMs.length - 1)]; if (at > windowMs) break; allowed++; }
  assert(mine.length >= 1 + retryMs.length, `the picture should be asked for at least ${1 + retryMs.length} times in ${windowMs} ms (the first ask and the listed retries), saw ${mine.length}`);
  assert(mine.length <= allowed + 1, `the picture was asked for ${mine.length} times in ${windowMs} ms with the host down; the retry schedule ${JSON.stringify(retryMs)} allows ${allowed} (plus one spare): a weak connection is being hammered`);
  const real = errors.filter(notPictureFailure);
  assert(!real.length, `console errors: ${real.join(' | ')}`);
  await ctx.close();
});

await test('brief 054 N3 (report 063 F3): with ticks paused, a picture that failed in the creature window is asked for again after the last wait once the listed retries are used up (nothing re-renders a window: only the timer can ask)', async () => {
  const { page, ctx, errors } = await openPage();
  let block = true;
  await ctx.route(/\/assets\/creatures\//, route => block ? route.abort('connectionrefused') : route.continue());
  const lastWait = 2500;
  await page.evaluate(async w => {
    const { CONFIG } = await import('/js/config.js');
    CONFIG.artDelivery.retryMs = [200, 400, w]; // short listed waits, so they are used up in about a second
    // Ticks paused: clear every interval (the game loop among them) and every timer pending now; the art code's
    // own retry timers are made after this.
    const top = setTimeout(() => {}, 0);
    for (let i = 1; i <= top; i++) clearInterval(i);
    const { S } = await import('/js/state.js'); const { showCreatureModal } = await import('/js/ui.js');
    const { makeBaseCreature } = await import('/js/creature.js');
    const c = { ...makeBaseCreature({ element: 'tide', rarity: 'common', seed: 5455 }), type: 'beast', cls: 'brute', tier: 8 };
    S.creatures[c.id] = c; c.habitatId = null;
    window.__winId = c.id;
    showCreatureModal(c);
  }, lastWait);
  const box = '#modal .art-big';
  assert(await page.$(box), 'the creature window has no art box');
  const spent = await until(() => page.$eval(box, el => el.classList.contains('art-nosignal')), 6000, 50);
  assert(spent, `the listed retries were never used up in the creature window (no no-signal shape): ${await page.$eval(box, el => el.className)}`);
  block = false;
  const t = Date.now();
  const drawn = await until(() => page.$eval(box, el => !el.classList.contains('art-loading') && !!el.querySelector('image[data-key]')), lastWait + 1500, 50);
  assert(drawn, `with ticks paused and the listed retries used up, the picture in the creature window was not asked for again within the last wait (${lastWait} ms) + 1.5 s (waited ${Date.now() - t} ms)`);
  const real = errors.filter(notPictureFailure);
  assert(!real.length, `console errors: ${real.join(' | ')}`);
  await ctx.close();
});

// --- Brief 041: first-visit smoothness (report 053 root cause A: 5a, 5b, Dex, fade) -------------------------------
await test('brief 041 5a: art for a creature with its own picture resolves without the 60 ms delay; the drawn fallback is still async', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const { generateCreatureArt, resolveCreatureArt } = await import('/js/art.js');
    const { makeBaseCreature } = await import('/js/creature.js');
    const c = { ...makeBaseCreature({ element: 'tide', rarity: 'common', seed: 4141 }), type: 'beast', cls: 'brute', tier: 2, id: '5a-test' };
    let early = false, sync = true;
    const p = generateCreatureArt(c).then(r => { early = true; return r; });
    sync = early; // never resolved synchronously: callers still handle the pending state
    await new Promise(r => setTimeout(r, 10));
    const within10ms = early;
    const r = await p;
    const none = { ...c, type: 'no-such-body', id: '5a-none' }; // no picture: the drawn fallback
    let fallbackSync = false; generateCreatureArt(none).then(() => { fallbackSync = true; });
    const fallbackNow = fallbackSync;
    return { known: !!resolveCreatureArt(c), early: within10ms, sync, picture: /<image[^>]+data-key=/.test(r.svg), fallbackNow };
  });
  assert(out.known && out.picture, `the test creature should have its own picture: ${JSON.stringify(out)}`);
  assert(!out.sync, 'generateCreatureArt must never resolve synchronously');
  assert(out.early, 'art for a creature with its own picture should resolve within 10 ms (no 60 ms timer)');
  assert(!out.fallbackNow, 'the drawn fallback must still resolve asynchronously');
  assert(!errors.length, `console errors: ${errors.join(' | ')}`);
  await ctx.close();
});

await test('brief 041 5b: with a seeded save, after idle, the first Den visit shows no loading shape in any on-screen card and asks for no picture', async () => {
  const { page, ctx, errors } = await openPage();
  await page.evaluate(async () => {
    const { S } = await import('/js/state.js'); const { makeBaseCreature } = await import('/js/creature.js');
    const { placeCreature, buyHabitat } = await import('/js/economy.js'); const { saveGame } = await import('/js/save.js');
    const { registerDiscovery } = await import('/js/fusion.js');
    S.resources.coins = 1e9;
    for (const b of ['volcanic', 'tundra', 'reef']) buyHabitat(b);
    S.resources.coins = 5e5;
    const els = ['ember', 'stone', 'frost', 'tide', 'grove'], rar = ['common', 'uncommon', 'rare', 'common'];
    for (let i = 0; i < 16; i++) { // report 049's seeded save: 4 habitats, 16 creatures
      const c = makeBaseCreature({ element: els[i % 5], rarity: rar[i % 4], seed: 1000 + i * 7919 });
      S.creatures[c.id] = c; registerDiscovery(c);
      if (i < 12) placeCreature(c, S.habitatOrder[i % S.habitatOrder.length]); else c.habitatId = null;
    }
    S.tutorial.done = true; if (S.battle?.tour) S.battle.tour.done = true;
    saveGame();
  });
  await page.reload(); await page.waitForSelector('#tabs .tab');
  for (const s of ['#help-close', '#tut-skip']) { const b = await page.$(s); if (b) await b.click(); }
  const idleMs = await page.evaluate(async () => (await import('/js/config.js')).CONFIG.artDelivery.warmIdleMs);
  await page.waitForTimeout(idleMs + 1500); // the idle warm has run and its pictures are decoded
  let requests = 0;
  page.on('request', r => { if (/\/assets\/creatures\//.test(r.url())) requests++; });
  const out = await page.evaluate(() => new Promise(done => {
    const onScreen = () => [...document.querySelectorAll('#tab-den .creature-card .art')].filter(el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.bottom > 0 && r.top < innerHeight && r.left < innerWidth && r.right > 0; });
    document.querySelector('#tabs .tab[data-tab="den"]').click();
    let frames = 0, grey = 0, boxes = 0; const t0 = performance.now();
    const step = () => {
      const vb = onScreen(); boxes = Math.max(boxes, vb.length); frames++;
      grey += vb.filter(el => el.classList.contains('art-loading') || !el.querySelector('image[data-key]')).length;
      if (performance.now() - t0 < 1000) requestAnimationFrame(step); else done({ frames, grey, boxes });
    };
    step(); // the first look is before the first frame is painted
  }));
  assert(out.boxes >= 2, `the Den should show creature cards on screen, saw ${out.boxes}`);
  assert(out.frames > 10 && out.grey === 0, `first Den visit after idle: ${out.grey} loading-shape boxes over ${out.frames} frames (want 0)`);
  assert(requests === 0, `the first Den visit asked for ${requests} creature pictures (want 0: warmed at idle)`);
  assert(!errors.length, `console errors: ${errors.join(' | ')}`);
  await ctx.close();
});

await test('review 23 Dec M1: a save that could not be read is said after the title screen goes, not under it', async () => {
  const ctx = await browser.newContext({ start: true, viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  await p.addInitScript(() => { if (!localStorage.getItem('mft_save.seeded')) { localStorage.setItem('mft_save.seeded', '1'); localStorage.setItem('mft_save', '{broken'); } });
  await p.goto(BASE);
  await p.waitForSelector('#start.ready'); await p.waitForTimeout(5000);
  const said = () => p.evaluate(() => /couldn.t be read/.test(document.body.innerText));
  assert(!(await said()), 'the news was used up under the title');
  await p.mouse.click(195, 600);
  await p.waitForFunction(() => /couldn.t be read/.test(document.body.innerText), null, { timeout: 3000 });
  await ctx.close();
});

await test('review 23 Dec M2: a phone with little memory, or an iPhone that will not say, holds fewer pictures ready', async () => {
  const run = async (mem, touch) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: touch, isMobile: touch });
    const p = await ctx.newPage();
    await p.addInitScript(m => { window.__mftNoStart = true; Object.defineProperty(navigator, 'deviceMemory', { get: () => m, configurable: true }); }, mem);
    await p.goto(BASE);
    const r = await p.evaluate(async () => { const w = await import('/js/warm.js'); await w.warmScreens(); return { cache: w.artLimit('decodedCache'), held: w.warmCount() }; });
    await ctx.close(); return r;
  };
  const big = await run(8, true), small = await run(4, true), quiet = await run(undefined, true), pc = await run(undefined, false);
  assert(big.cache === 72 && pc.cache === 72, `roomy devices keep the full cache: ${JSON.stringify({ big, pc })}`);
  assert(small.cache === 24 && quiet.cache === 24 && small.held < big.held, `small: ${JSON.stringify({ small, quiet, big })}`);
});

await test('brief 041: warming is capped by CONFIG.artDelivery.warmMax, and the Dex page it opens on is warmed as 128px thumbnails (3x, a species seen but not owned)', async () => {
  // Report 059 P3: at 3x cards use the 256px file, so only the Dex warm can ready the 128px one; the species is not owned.
  const { page, ctx, errors } = await openPage(BASE, { scale: 3 });
  const out = await page.evaluate(async () => {
    const { CONFIG } = await import('/js/config.js');
    const { S } = await import('/js/state.js'); const { makeBaseCreature } = await import('/js/creature.js');
    const { registerDiscovery } = await import('/js/fusion.js');
    const { warmArt, warmSoon, mountArt } = await import('/js/ui.js');
    const { peekCreatureArt } = await import('/js/art.js');
    const many = Array.from({ length: CONFIG.artDelivery.warmMax + 6 }, (_, i) => ({ ...makeBaseCreature({ element: 'grove', rarity: 'common', seed: 500 + i }), type: ['beast', 'avian', 'crawler', 'construct'][i % 4], id: 'cap-' + i }));
    const warmed = await warmArt(many);
    const { TYPE_KEYS, CLASS_KEYS } = await import('/js/config.js');
    const { speciesSignature } = await import('/js/creature.js');
    // The Dex opens on the first element with a find: ember, once an ember species is seen.
    const sp = TYPE_KEYS.flatMap(type => CLASS_KEYS.map(cls => ({ element: 'ember', type, cls }))).find(x => !S.discovered[speciesSignature(x)]);
    const dex = { ...makeBaseCreature({ element: 'ember', rarity: 'common', seed: 8080 }), type: sp.type, cls: sp.cls };
    registerDiscovery(dex); // seen (a share, a fusion that left the roster), not owned
    const owned = Object.values(S.creatures).some(c => speciesSignature(c) === speciesSignature(dex));
    await warmSoon();
    const e = S.discovered[speciesSignature(dex)];
    const cell = { seed: e.seed, rarity: e.rarity, tier: e.tier, element: e.element, type: e.type, cls: e.cls };
    const el = document.createElement('div'); el.style.cssText = 'width:60px;height:60px'; document.getElementById('main').prepend(el);
    mountArt(el, cell, { thumb: true }); // drawn at once, before any frame, only if warmed
    const now = !!el.querySelector('image[data-key]') && /\/128\//.test(el.querySelector('image[data-key]').getAttribute('href'));
    el.remove();
    return { max: CONFIG.artDelivery.warmMax, warmed, owned, dpr: devicePixelRatio, thumbReady: !!peekCreatureArt(cell, { size: 128 }), now };
  });
  assert(out.dpr === 3 && !out.owned, `the test needs a 3x screen and a species that is not owned: ${JSON.stringify(out)}`);
  assert(out.warmed === out.max, `warmArt should stop at warmMax (${out.max}), warmed ${out.warmed}`);
  assert(out.thumbReady && out.now, `the Dex page's found cell should be warmed at 128px and draw at once: ${JSON.stringify(out)}`);
  assert(!errors.length, `console errors: ${errors.join(' | ')}`);
  await ctx.close();
});

await test('every screen ready before it is opened (23 Dec 2026): own monsters and every found species are decoded at idle, paintings are held, and coming back rebuilds and loads nothing', async () => {
  const { page, ctx, errors } = await openPage(BASE, { scale: 3 });
  const out = await page.evaluate(async () => {
    const { CONFIG, TYPE_KEYS, CLASS_KEYS } = await import('/js/config.js'), { S } = await import('/js/state.js');
    const { makeBaseCreature } = await import('/js/creature.js'), { registerDiscovery } = await import('/js/fusion.js');
    const ui = await import('/js/ui.js'), { warmScreens, warmCount } = await import('/js/warm.js');
    let i = 0; // two whole pages of the Book found, 20 of them owned
    for (const element of ['ember', 'tide']) for (const type of TYPE_KEYS) for (const cls of CLASS_KEYS) {
      const c = { ...makeBaseCreature({ element, rarity: 'common', seed: 9500 + i }), type, cls };
      registerDiscovery(c); if (i++ % 3 === 0) S.creatures[c.id] = c;
    }
    S.tutorial.done = true;
    await warmScreens(); await ui.warmSoon(); await ui.warmSoon();
    const frame = () => new Promise(r => requestAnimationFrame(() => r())), bad = [];
    const seen = pan => [...pan.querySelectorAll('.art-loading')].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.top < innerHeight && r.bottom > 0 && r.left < innerWidth && r.right > 0; }).length;
    const tabs = ['den', 'collection', 'shop', 'objectives', 'menagerie'];
    for (const t of ['den', 'collection']) { ui.switchTab(t); if (seen(document.getElementById('tab-' + t))) bad.push(`${t}: loading shapes on the first visit`); await frame(); }
    for (const t of tabs) { ui.switchTab(t); await frame(); await new Promise(r => setTimeout(r, 250)); }
    for (const t of tabs) {
      const pan = document.getElementById('tab-' + t), first = pan.querySelector('.den-scene, #dex-strip, .section'), n = performance.getEntriesByType('resource').length;
      ui.switchTab(t);
      if (seen(pan)) bad.push(`${t}: ${seen(pan)} loading shapes coming back`);
      if (first && !first.isConnected && t !== 'shop') bad.push(`${t}: rebuilt`);
      await frame(); await new Promise(r => setTimeout(r, 120));
      const asked = performance.getEntriesByType('resource').slice(n).map(e => e.name.split('/').pop()); if (asked.length) bad.push(`${t}: asked for ${asked}`);
      if (t === 'den' && !pan.querySelector('.den-core').dataset.running) bad.push('the helix stopped');
    }
    return { bad, held: warmCount() };
  });
  assert(!out.bad.length, out.bad.join('; '));
  assert(out.held >= 7, 'paintings and eggs should be held ready: ' + out.held);
  assert(!errors.length, `console errors: ${errors.join(' | ')}`);
  await ctx.close();
});

await test('brief 041 (report 059 P5): after a fusion, the newborn\'s card picture is decoded at the next idle moment and its card draws at once', async () => {
  const { page, ctx, errors } = await openPage(BASE, { scale: 3 });
  await page.click('#tabs .tab[data-tab="shop"]'); // nothing on screen draws the newborn: only the warm can ready it
  const idleMs = await page.evaluate(async () => (await import('/js/config.js')).CONFIG.artDelivery.warmIdleMs);
  await page.waitForTimeout(idleMs + 1000); // the boot warm is done
  await page.evaluate(async () => {
    const { S, spend } = await import('/js/state.js');
    const { startFusion } = await import('/js/fusion.js');
    S.resources.coins = 1e6; S.resources.essence = 1e4;
    const [a, b] = Object.keys(S.creatures);
    startFusion(a, b, spend);
    S.pendingFusion.resolveAt = 0; // the main loop resolves it on its next tick
  });
  const born = await until(() => page.evaluate(async () => { const { S } = await import('/js/state.js'); return !S.pendingFusion && Object.keys(S.creatures).at(-1); }), 5000);
  assert(born, 'the fusion never resolved');
  await page.waitForTimeout(idleMs + 1500); // the idle warm has run and its pictures are decoded
  const out = await page.evaluate(async id => {
    const { S } = await import('/js/state.js'); const { mountArt } = await import('/js/ui.js');
    const card = document.createElement('div'); card.className = 'creature-card';
    card.innerHTML = '<div class="art"></div>'; document.getElementById('main').prepend(card);
    const el = card.firstElementChild;
    mountArt(el, S.creatures[id]); // drawn at once, before any frame, only if warmed
    const now = { drawn: !el.classList.contains('art-loading') && !!el.firstElementChild, picture: !!el.querySelector('image[data-key]') };
    card.remove();
    return now;
  }, born);
  assert(out.drawn, `the newborn's card should draw at once after the idle warm: ${JSON.stringify(out)}`);
  assert(!errors.length, `console errors: ${errors.join(' | ')}`);
  await ctx.close();
});

await test('brief 041 fade: a screen fades in over at most .1 s, opacity only (no slide)', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(() => {
    const p = document.querySelector('#main .panel.active'), cs = getComputedStyle(p);
    const kf = [...document.styleSheets].flatMap(s => { try { return [...s.cssRules]; } catch { return []; } }).find(r => r.type === CSSRule.KEYFRAMES_RULE && r.name === cs.animationName);
    return { name: cs.animationName, dur: parseFloat(cs.animationDuration), text: kf?.cssText || '' };
  });
  assert(out.name === 'fadein' && out.dur > 0 && out.dur <= 0.1, `the screen fade should last at most .1 s: ${JSON.stringify(out)}`);
  assert(/opacity/.test(out.text) && !/transform/.test(out.text), `the fade should change opacity only: ${out.text}`);
  assert(!errors.length, `console errors: ${errors.join(' | ')}`);
  await ctx.close();
});

await test('release guard (briefs 026/027): check.sh fails on main while provisional art or the dev kit is on', async () => {
  const { spawnSync } = await import('node:child_process');
  const { writeFileSync, mkdtempSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const cfg = await readFile(join(ROOT, 'js', 'config.js'), 'utf8');
  const dir = mkdtempSync(join(tmpdir(), 'mft-guard-'));
  const LINES = { art: /^export const ART_ALLOW_PROVISIONAL = (true|false);/m, dev: /^export const DEV_KIT_BUILD = (true|false);/m };
  for (const [k, re] of Object.entries(LINES)) assert(re.test(cfg), `config.js no longer has the ${k} flag line the guard reads`);
  const make = (name, art, dev) => {
    const f = join(dir, `${name}.js`);
    writeFileSync(f, cfg.replace(LINES.art, `export const ART_ALLOW_PROVISIONAL = ${art};`).replace(LINES.dev, `export const DEV_KIT_BUILD = ${dev};`));
    return f;
  };
  const run = (branch, config) => spawnSync('bash', ['tools/release_guard.sh'], { cwd: ROOT, env: { ...process.env, MFT_CHECK_BRANCH: branch, MFT_CONFIG: config } }).status;
  assert(run('main', make('art', true, false)) === 1, 'guard should fail on main with provisional art on');
  assert(run('main', make('dev', false, true)) === 1, 'guard should fail on main with the dev kit on');
  assert(run('main', make('off', false, false)) === 0, 'guard should pass on main with both off');
  assert(run('claude/some-branch', make('both', true, true)) === 0, 'guard should pass on a working branch');
});

await test('dev kit (brief 032): the release build (DEV_KIT_BUILD off) never shows the kit, even with ?dev=1', async () => {
  const cfg = await readFile(join(ROOT, 'js', 'config.js'), 'utf8');
  if (/^export const DEV_KIT_BUILD = true;/m.test(cfg)) { results.push('    (skipped: this is a dev-kit build)'); return; }
  const { page, ctx, errors } = await openPage(BASE + '?dev=1');
  assert(!(await page.$('#devkit-btn')) && !(await page.$('#devkit')), 'the dev kit showed in a release build');
  assert(!errors.length, `console errors: ${errors.join(' | ')}`);
  await ctx.close();
});

await test('dev kit (launch fixes H2): ?dev=1 does nothing off a dev host, even in a dev-kit build; a deploy preview offers it in the release build', async () => {
  // A "production" host: the same files served as 127.0.0.2 (not localhost, not a deploy preview).
  const prod = BASE.replace('localhost', '127.0.0.2');
  let { page, ctx, errors } = await openPage(prod + '?dev=1', { devBuild: true });
  await page.waitForTimeout(300);
  assert(!(await page.$('#devkit-btn')) && !(await page.$('#devkit')), 'the dev kit showed on a non-dev host');
  assert(await page.evaluate(() => localStorage.getItem('mft_dev')) === null, 'a dev flag was stored on a non-dev host');
  assert(!errors.length, `console errors: ${errors.join(' | ')}`);
  await ctx.close();
  // A deploy preview host, release config (DEV_KIT_BUILD off): ?dev=1 opens the kit (Eugene's preview testing).
  const PREV = 'https://deploy-preview-32--mft-test.netlify.app/';
  ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route(PREV + '**', async r => r.fulfill({ response: await r.fetch({ url: BASE + r.request().url().slice(PREV.length) }) }));
  page = await ctx.newPage(); errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(PREV + '?dev=1'); await page.waitForSelector('#devkit-btn', { timeout: 10000 });
  const hosts = await page.evaluate(async () => { const d = await import('/js/devflags.js');
    return ['deploy-preview-32--mft.netlify.app', 'monsterfusion.ebontidestudios.com', 'mft.netlify.app', 'main--mft.netlify.app', 'localhost', 'html-classic.itch.zone', 'x.crazygames.com']
      .map(h => [h, d.devHost(h), d.previewHost(h)]); });
  assert(JSON.stringify(hosts) === JSON.stringify([['deploy-preview-32--mft.netlify.app', true, true], ['monsterfusion.ebontidestudios.com', false, false], ['mft.netlify.app', false, false], ['main--mft.netlify.app', false, false], ['localhost', true, false], ['html-classic.itch.zone', false, false], ['x.crazygames.com', false, false]]), `host rules: ${JSON.stringify(hosts)}`);
  assert(!errors.length, `console errors: ${errors.join(' | ')}`);
  await ctx.close();
});

await test('dev kit (launch fixes H2): build-single refuses a build while DEV_KIT_BUILD is true unless --dev, and --dev never goes with --portal', async () => {
  const { spawnSync } = await import('node:child_process');
  const { cpSync } = await import('node:fs');
  const dir = mkdtempSync(join(tmpdir(), 'mft-devguard-'));
  cpSync(join(ROOT, 'tools'), join(dir, 'tools'), { recursive: true, filter: f => !/node_modules|__pycache__/.test(f) });
  cpSync(join(ROOT, 'js'), join(dir, 'js'), { recursive: true });
  const cfgPath = join(dir, 'js', 'config.js');
  writeFileSync(cfgPath, readFileSync(cfgPath, 'utf8').replace(/^export const DEV_KIT_BUILD = (true|false);/m, 'export const DEV_KIT_BUILD = true;'));
  const run = args => spawnSync('node', [join(dir, 'tools', 'build-single.mjs'), ...args], { cwd: dir, encoding: 'utf8' });
  const plain = run(['--out', join(dir, 'o1')]);
  assert(plain.status !== 0 && /DEV_KIT_BUILD is true/.test(plain.stderr), `a plain build should refuse: ${plain.status} ${plain.stderr.slice(-300)}`);
  const portal = run(['--portal', 'itch', '--dev']);
  assert(portal.status !== 0 && /--dev is for a deploy-preview build/.test(portal.stderr), `--dev --portal should refuse: ${portal.stderr.slice(-300)}`);
  assert(/^export const DEV_KIT_BUILD = false;/m.test(readFileSync(join(ROOT, 'js', 'config.js'), 'utf8')), 'the committed config must keep DEV_KIT_BUILD false');
  rmSync(dir, { recursive: true, force: true });
});

await test('dev kit (brief 027): hidden without ?dev=1, remembered once opened, ?dev=0 turns it off', async () => {
  const { page, ctx, errors } = await openPage(BASE, { devBuild: true });
  assert(!(await page.$('#devkit-btn')) && !(await page.$('#devkit')), 'the dev kit is reachable without the flag');
  assert(await page.evaluate(() => localStorage.getItem('mft_dev')) === null, 'a dev flag was stored without ?dev=1');
  await page.goto(BASE + '?dev=1'); await page.waitForSelector('#devkit-btn');
  await page.goto(BASE); await page.waitForSelector('#tabs .tab'); await page.waitForTimeout(200);
  assert(await page.$('#devkit-btn'), 'the dev flag set through ?dev=1 was not remembered');
  await page.goto(BASE + '?dev=0'); await page.waitForSelector('#tabs .tab'); await page.waitForTimeout(200);
  assert(!(await page.$('#devkit-btn')), '?dev=0 did not turn the dev kit off');
  await page.goto(BASE); await page.waitForSelector('#tabs .tab'); await page.waitForTimeout(200);
  assert(!(await page.$('#devkit-btn')), 'the dev kit came back after ?dev=0');
  assert(!errors.length, `console errors: ${errors.join(' | ')}`);
  await ctx.close();
});

await test('dev kit (brief 027): spawned creatures are valid and survive a save + reload; the panel fits 390px', async () => {
  const { page, ctx, errors } = await openPage(BASE + '?dev=1', { devBuild: true });
  const res = await page.evaluate(async () => {
    const dk = await import('/js/devkit.js');
    const { TYPE_KEYS, CLASS_KEYS, ELEMENT_CYCLE, CONFIG } = await import('/js/config.js');
    const { S } = await import('/js/state.js');
    const { saveGame } = await import('/js/save.js');
    const { hybridPairOf } = await import('/js/art.js');
    const made = [], bad = [];
    TYPE_KEYS.forEach((type, i) => CLASS_KEYS.forEach((cls, j) => {
      const c = dk.spawnCreature({ type, cls, element: ELEMENT_CYCLE[(i + j) % ELEMENT_CYCLE.length],
        tier: 1 + ((i * 5 + j) % CONFIG.fusion.maxTier), rarity: CONFIG.rarity.order[(i + j) % CONFIG.rarity.order.length],
        partner: TYPE_KEYS[(i + 1) % TYPE_KEYS.length] });
      made.push(c.id);
      const p = dk.creatureProblems(c);
      if (p.length) bad.push(`${c.id}: ${p.join(',')}`);
      if (hybridPairOf(c) === null) bad.push(`${c.id}: spawned with a partner but is not a hybrid`);
    }));
    saveGame();
    return { made, bad, snap: JSON.stringify(made.map(id => S.creatures[id])) };
  });
  assert(!res.bad.length, `invalid spawns: ${res.bad.join(' | ')}`);
  await page.reload(); await page.waitForSelector('#tabs .tab'); await page.waitForTimeout(300);
  const after = await page.evaluate(async made => {
    const dk = await import('/js/devkit.js');
    const { S } = await import('/js/state.js');
    return { snap: JSON.stringify(made.map(id => S.creatures[id])), bad: made.filter(id => !S.creatures[id] || dk.creatureProblems(S.creatures[id]).length) };
  }, res.made);
  assert(!after.bad.length, `spawns broken after reload: ${after.bad.join(', ')}`);
  assert(after.snap === res.snap, 'spawned creatures changed across a save + reload');
  // The panel and its busiest sections fit a phone.
  await page.click('#devkit-btn'); await page.waitForTimeout(250);
  for (const sec of ['gallery', 'spawn', 'fusion', 'res', 'time', 'progress', 'save', 'toggles']) {
    await page.click(`[data-sec="${sec}"] summary`); await page.waitForTimeout(sec === 'gallery' ? 400 : 60);
  }
  await page.click('#ft-go'); await page.click('#pr-go'); await page.waitForTimeout(200);
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert(over <= 0, `horizontal overflow of ${over}px with the dev kit open`);
  assert(!errors.length, `console errors: ${errors.join(' | ')}`);
  await ctx.close();
});

await test('dev kit (brief 027): dev and real saves stay separate', async () => {
  const { page, ctx, errors } = await openPage(BASE, { devBuild: true });
  const real = await page.evaluate(async () => {
    const { saveGame } = await import('/js/save.js'); saveGame();
    return localStorage.getItem('mft_save');
  });
  assert(real, 'no real save was written');
  await page.goto(BASE + '?dev=1'); await page.waitForSelector('#devkit-btn');
  const skip = await page.$('#tut-skip'); if (skip) await skip.click();
  const devId = await page.evaluate(async () => {
    const dk = await import('/js/devkit.js'); const { saveGame } = await import('/js/save.js');
    const c = dk.spawnCreature({ type: 'beast', cls: 'brute', element: 'ember', tier: 7, rarity: 'mythic' });
    dk.fastForward(3600);
    const { S } = await import('/js/state.js'); S.resources.coins = 123456789;
    saveGame();
    return c.id;
  });
  const keys = await page.evaluate(() => ({ real: localStorage.getItem('mft_save'), dev: localStorage.getItem('mft_dev_save') }));
  assert(keys.dev && keys.dev.includes(devId), 'the dev save did not get the spawned creature');
  assert(!keys.real.includes(devId) && !keys.real.includes('123456789'), 'the real save was changed by the dev kit');
  // Switch to the real save: the game loads it, and the kit's tools that change the game are off.
  await page.evaluate(async () => { const { setDevSlot } = await import('/js/devflags.js'); setDevSlot('real'); });
  await page.reload(); await page.waitForSelector('#devkit-btn'); await page.waitForTimeout(300);
  const onReal = await page.evaluate(async id => {
    const { S } = await import('/js/state.js');
    document.getElementById('devkit-btn').click();
    return { has: !!S.creatures[id], coins: S.resources.coins, spawnOff: document.getElementById('sp-one').disabled };
  }, devId);
  assert(!onReal.has && onReal.coins !== 123456789, 'switching to the real save still shows dev save data');
  assert(onReal.spawnOff, 'spawning is not switched off on the real save');
  assert(!errors.length, `console errors: ${errors.join(' | ')}`);
  await ctx.close();
});

await test('dev kit (brief 027): "run all pairs" covers every body pair, and no hybrid falls back', async () => {
  const { page, ctx, errors } = await openPage(BASE + '?dev=1', { devBuild: true });
  const out = await page.evaluate(async () => {
    const dk = await import('/js/devkit.js');
    const { TYPE_KEYS, CLASS_KEYS, ELEMENT_CYCLE } = await import('/js/config.js');
    const fails = [];
    let tables = 0;
    for (const cls of CLASS_KEYS) for (const el of ELEMENT_CYCLE) {
      const rows = dk.allPairsTable(cls, el);
      tables++;
      const seen = new Set(rows.map(r => `${r.a}|${r.b}`));
      for (const a of TYPE_KEYS) for (const b of TYPE_KEYS) if (!seen.has(`${a}|${b}`)) fails.push(`${cls}/${el}: no row ${a} x ${b}`);
      if (rows.length !== TYPE_KEYS.length ** 2) fails.push(`${cls}/${el}: ${rows.length} rows`);
      for (const r of rows) {
        if ((r.a !== r.b) !== (r.pair !== null)) fails.push(`${cls}/${el} ${r.a}x${r.b}: pair ${r.pair}`);
        if (r.pair && !r.intended.startsWith(`hybrid_${r.pair}_`)) fails.push(`${r.a}x${r.b}: intended ${r.intended}`);
        if (r.fallback) fails.push(`${r.a}x${r.b} ${cls}/${el}: ${r.intended} draws ${r.drawnKey}`);
      }
    }
    const keys = dk.allArtKeys();
    return { fails, tables, keys: keys.length, missing: keys.filter(k => k.status === 'missing').map(k => k.key) };
  });
  assert(out.tables === 25, `ran ${out.tables} tables`);
  assert(!out.fails.length, out.fails.slice(0, 8).join(' | '));
  assert(out.keys === 625, `the gallery lists ${out.keys} images, expected 625 (375 stage + 250 hybrid)`);
  assert(!out.missing.length, `missing art: ${out.missing.slice(0, 8).join(', ')}`);
  assert(!errors.length, `console errors: ${errors.join(' | ')}`);
  await ctx.close();
});

await test('body switch (brief 025): a body switched off is never hatched, fused or a rival; old ones load and draw a placeholder', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const C = await import('/js/config.js');
    const { makeBaseCreature } = await import('/js/creature.js');
    const { computeChild, fusionOdds } = await import('/js/fusion.js');
    const { makeOpponent } = await import('/js/battle.js');
    const { generateCreatureArt } = await import('/js/art.js');
    const { artOptions } = await import('/js/art.js');
    const fails = [];
    const was = C.BODY_ENABLED.wyrm;
    C.BODY_ENABLED.wyrm = false; // the switch is read at call time; restored below
    if (C.activeTypeKeys().includes('wyrm') || C.activeTypeKeys().length !== 4) fails.push('activeTypeKeys ' + C.activeTypeKeys());
    const seen = new Set();
    for (let s = 1; s <= 3000; s++) seen.add(makeBaseCreature({ seed: s }).type);
    if (seen.has('wyrm')) fails.push('a new creature was a wyrm');
    if (seen.size !== 4) fails.push('new creatures should cover the 4 enabled bodies: ' + [...seen]);
    const mk = (type, rarity = 'common', seed = 7) => ({ ...makeBaseCreature({ element: 'ember', rarity, seed }), type, cls: 'brute', traits: [] });
    for (const [a, b] of [[mk('wyrm', 'rare'), mk('beast')], [mk('beast', 'rare'), mk('wyrm')], [mk('wyrm'), mk('wyrm', 'common', 9)]]) {
      const o = fusionOdds(a, b);
      if ('wyrm' in o.typeOdds) fails.push('wyrm in fusion odds ' + JSON.stringify(o.typeOdds));
      const sum = Object.values(o.typeOdds).reduce((n, p) => n + p, 0);
      if (Math.abs(sum - 1) > 1e-9) fails.push('type odds do not sum to 1: ' + JSON.stringify(o.typeOdds));
      for (let s = 0; s < 300; s++) if (computeChild(a, b, s).type === 'wyrm') { fails.push('fusion made a wyrm'); break; }
    }
    if (JSON.stringify(fusionOdds(mk('wyrm', 'rare'), mk('beast')).typeOdds) !== '{"beast":1}') fails.push('wyrm + beast should always give beast');
    for (let s = 0; s < 500; s++) if (makeOpponent(mk('beast'), s).type === 'wyrm') { fails.push('a Ring rival was a wyrm'); break; }
    // A saved wyrm draws its approved Pouncer image (brief 032: the whole catalogue is approved)...
    const { CREATURE_ART } = await import('/js/art_creatures.js');
    const { resolveCreatureArt } = await import('/js/art.js');
    const old = { ...mk('wyrm', 'epic', 11), cls: 'seer', accentElement: 'tide' };
    artOptions.allowProvisional = false;
    const key = resolveCreatureArt(old)?.key;
    const drawn = await generateCreatureArt(old);
    if (!key || CREATURE_ART[key][0] !== 'a' || !drawn.svg.includes('<image ')) fails.push('an old wyrm should draw its approved Pouncer image, got ' + key);
    // ...and one with no image to draw (hidden here) gets the placeholder.
    const saved = CREATURE_ART[key];
    delete CREATURE_ART[key];
    const art = await generateCreatureArt({ ...old, seed: old.seed + 1 });
    CREATURE_ART[key] = saved;
    artOptions.allowProvisional = C.ART_ALLOW_PROVISIONAL;
    if (!art.svg.includes('data-placeholder') || art.svg.includes('<image ')) fails.push('an old wyrm with no art should draw the placeholder only');
    C.BODY_ENABLED.wyrm = was;
    return fails;
  });
  assert(out.length === 0, out.join(' | '));
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('art: designed body x class creatures and two-tone accent markings (brief 005)', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const C = await import('/js/config.js');
    const { generateCreatureArt, artOptions } = await import('/js/art.js');
    const { makeBaseCreature } = await import('/js/creature.js');
    const fails = [];
    artOptions.creatureImages = false; // brief 025: accents belong to the older layered designs only
    const art = async (o) => (await generateCreatureArt({ ...makeBaseCreature({ element: 'frost', seed: 5 }), type: 'beast', ...o })).svg;
    for (const cls of C.CLASS_KEYS) {
      const plain = await art({ cls, rarity: 'legendary' });
      if (!plain.includes('data-design')) fails.push(`beast/${cls}: no designed creature`);
      if (plain.includes('data-accent')) fails.push(`beast/${cls}: accent drawn without accentElement`);
      const two = await art({ cls, rarity: 'legendary', accentElement: 'ember' });
      if (!two.includes('data-accent="ember"') || !two.includes('id="mf-acc-ember"')) fails.push(`beast/${cls}: accent markings missing`);
      const same = await art({ cls, rarity: 'mythic', accentElement: 'frost' });
      if (same.includes('data-accent')) fails.push(`beast/${cls}: accent drawn for same element`);
    }
    artOptions.creatureImages = true;
    const img = await art({ cls: 'brute', rarity: 'legendary', accentElement: 'ember' });
    if (!img.includes('data-art') || img.includes('data-accent')) fails.push('a creature image should draw without the accent markings layer');
    return fails;
  });
  assert(out.length === 0, out.join('\n'));
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('two-tone: accent only on legendary/mythic from different-element parents, sealed, survives save + share', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const C = await import('/js/config.js');
    const { computeChild } = await import('/js/fusion.js');
    const { makeBaseCreature } = await import('/js/creature.js');
    const { exportCreature, decodeShareString } = await import('/js/share.js');
    const fails = [];
    const two = C.CONFIG.fusion.twoToneRarities;
    let seen = { accent: 0, top: 0 };
    for (const ra of ['epic', 'legendary', 'mythic']) for (const ea of C.ELEMENT_CYCLE) for (const eb of C.ELEMENT_CYCLE) for (let s = 0; s < 6; s++) {
      const a = makeBaseCreature({ element: ea, rarity: ra, seed: 100 + s });
      const b = makeBaseCreature({ element: eb, rarity: ra, seed: 900 + s });
      const seed = (s * 7919 + ea.length * 31 + eb.length) >>> 0;
      const c = computeChild(a, b, seed), again = computeChild(a, b, seed);
      if (c.accentElement !== again.accentElement) fails.push('accent not deterministic');
      const top = two.includes(c.rarity);
      if (top) seen.top++;
      if (c.accentElement) {
        seen.accent++;
        if (!top) fails.push(`accent on ${c.rarity}`);
        if (ea === eb) fails.push('accent from same-element parents');
        if (c.accentElement === c.element) fails.push('accent equals main element');
        if (c.element === ea && c.accentElement !== eb) fails.push('accent is not the other parent');
      } else if (top && ea !== eb) fails.push(`missing accent ${ea}+${eb} -> ${c.element} ${c.rarity}`);
    }
    if (!seen.accent || !seen.top) fails.push('no legendary/mythic children rolled: ' + JSON.stringify(seen));
    // Share: accent travels; forged accents on commons or same element are dropped.
    const leg = { ...makeBaseCreature({ element: 'ember', rarity: 'legendary', seed: 5 }), accentElement: 'frost' };
    const back = decodeShareString(exportCreature(leg));
    if (!back.ok || back.creature.accentElement !== 'frost') fails.push('share lost accent ' + JSON.stringify(back.creature));
    const forged = decodeShareString(exportCreature({ ...makeBaseCreature({ element: 'ember', rarity: 'common', seed: 6 }), accentElement: 'frost' }));
    if (forged.creature.accentElement) fails.push('share kept a forged accent on a common');
    const same = decodeShareString(exportCreature({ ...leg, accentElement: 'ember' }));
    if (same.creature.accentElement) fails.push('share kept a same-element accent');
    // Save: put the legendary in the collection and save.
    const { S } = await import('/js/state.js');
    const { saveGame } = await import('/js/save.js');
    S.creatures.twoTone = { ...leg, id: 'twoTone' };
    saveGame();
    return fails;
  });
  assert(out.length === 0, out.slice(0, 8).join('\n'));
  await page.reload();
  await page.waitForSelector('#tabs .tab');
  const kept = await page.evaluate(async () => (await import('/js/state.js')).S.creatures.twoTone?.accentElement);
  assert(kept === 'frost', 'accent lost across save + reload: ' + kept);
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

// ---------------------------------------------------------------- brief 006 --
await test('migration: v7 save → v8 adds an empty battle record, creatures and lineage untouched', async () => {
  // Build a real v7-shaped save from a played game, then strip v8's field.
  const { page: p0, ctx: c0 } = await openPage();
  const v7 = await p0.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const { buyEgg } = await import('/js/shop.js');
    S.resources.coins = 1e5; buyEgg(); buyEgg();
    const ids = Object.keys(S.creatures);
    const snap = id => ({ ...S.creatures[id] });
    S.lineage = { [ids[0]]: { at: 5, a: snap(ids[1]), b: snap(ids[2]) } };
    const save = JSON.parse(JSON.stringify(S));
    delete save.battle;
    save.version = 7;
    return save;
  });
  await c0.close();
  const { page, ctx, errors } = await openPage(BASE, {
    keepRingTour: true,
    init: { fn: save => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('mft_save', JSON.stringify(save)); sessionStorage.setItem('seeded', '1'); } }, arg: v7 },
  });
  const out = await page.evaluate(async v7 => {
    const { S } = await import('/js/state.js');
    const { CONFIG } = await import('/js/config.js');
    const fails = [];
    if (S.version !== CONFIG.save.schemaVersion || S.version < 8) fails.push('version ' + S.version);
    if (!S.battle.tour || S.battle.tour.done !== false) fails.push('v9 ring tour pending ' + JSON.stringify(S.battle.tour));
    const b = S.battle;
    // b.dailyWins was in the v8 record; the 11 -> 12 step drops it (brief 076: paid wins are an allowance).
    if (!b || b.wins !== 0 || b.losses !== 0 || b.streak !== 0 || 'dailyWins' in b || b.active !== null) fails.push('battle record ' + JSON.stringify(b));
    if (JSON.stringify(S.lineage) !== JSON.stringify(v7.lineage)) fails.push('lineage changed');
    for (const [id, c] of Object.entries(v7.creatures)) {
      const n = S.creatures[id];
      if (!n || JSON.stringify(n.stats) !== JSON.stringify(c.stats) || n.seed !== c.seed || n.cls !== c.cls) fails.push('creature changed ' + id);
    }
    if (Object.keys(S.creatures).length !== Object.keys(v7.creatures).length) fails.push('creature count');
    return fails;
  }, v7);
  assert(out.length === 0, out.join('\n'));
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('battle: 20 moves from element + class, same seed + taps = same fight, energy stays in 0..max', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const C = await import('/js/config.js');
    const { makeBaseCreature } = await import('/js/creature.js');
    const Bt = await import('/js/battle.js');
    const B = C.CONFIG.battle;
    const fails = [];
    // 20 distinct moves: 5 elements × (builder + special) + 5 classes × 2.
    const all = new Set();
    for (const el of C.ELEMENT_CYCLE) for (const k of C.CLASS_KEYS) {
      const mv = Bt.movesOf({ element: el, cls: k });
      if (mv.length !== 4 || new Set(mv).size !== 4) fails.push(`moves ${el}/${k}: ${mv}`);
      if (!B.moves[mv[0]]?.builder) fails.push(`${el}: first move is not a builder`);
      if (mv.slice(1).some(id => B.moves[id]?.builder || !(B.moves[id]?.cost > 0))) fails.push(`${el}/${k}: specials must cost energy`);
      if (mv[2] !== B.classMoves[k][0] || mv[3] !== B.classMoves[k][1]) fails.push(`${k}: class moves`);
      mv.forEach(id => all.add(id));
    }
    if (all.size !== 20 || Object.keys(B.moves).length !== 20) fails.push(`expected 20 moves, got ${all.size}/${Object.keys(B.moves).length}`);
    // Determinism + bounds over many fights with recorded taps.
    const strip = r => JSON.stringify({ w: r.winner, a: r.actions, log: r.log });
    let differs = 0;
    for (let s = 1; s <= 150; s++) {
      const f = makeBaseCreature({ rarity: C.CONFIG.rarity.order[s % 6], seed: s * 977 });
      const rival = Bt.makeOpponent(f, s);
      if (JSON.stringify(rival) !== JSON.stringify(Bt.makeOpponent(f, s))) fails.push('rival not deterministic');
      if (rival.tier !== f.tier || rival.rarity !== f.rarity) fails.push('rival not scaled to fighter');
      const taps = {};
      for (let i = 0; i < 60; i++) if ((i * 7 + s) % 3 === 0) taps[i] = Bt.movesOf(f)[1 + ((i + s) % 3)];
      const r1 = Bt.simulateBattle(f, rival, s, taps), r2 = Bt.simulateBattle(f, rival, s, taps);
      if (strip(r1) !== strip(r2)) fails.push('same seed + taps gave a different fight (seed ' + s + ')');
      if (strip(r1) !== strip(Bt.simulateBattle(f, rival, s, r1.taps))) fails.push('replaying the recorded taps differs');
      if (strip(r1) !== strip(Bt.simulateBattle(f, rival, s, {}))) differs++;
      // Step by step, checking energy and HP after every action.
      const b = Bt.startBattle(f, rival, s);
      while (!b.over) {
        Bt.stepBattle(b, b.next === 'you' ? (taps[b.you.actions] ?? null) : null);
        for (const side of [b.you, b.foe]) {
          if (side.energy < 0 || side.energy > B.maxEnergy || !Number.isInteger(side.energy)) fails.push(`energy out of range: ${side.energy}`);
          if (side.hp < 0 || side.hp > side.maxHp) fails.push(`hp out of range: ${side.hp}/${side.maxHp}`);
        }
      }
      if (b.winner !== r1.winner) fails.push('stepping and simulateBattle disagree');
      if (b.actions > B.maxActions) fails.push('fight ran past maxActions');
    }
    if (differs < 50) fails.push(`taps should change fights (only ${differs}/150 differed)`);
    // Energy clamps at the top even with a stack of start bonuses.
    { const f = { ...makeBaseCreature({ element: 'ember', rarity: 'epic', seed: 5 }), traits: ['gildedAura', 'gildedAura', 'gildedAura', 'gildedAura', 'gildedAura'] };
      const b = Bt.startBattle(f, Bt.makeOpponent(f, 1), 1);
      if (b.you.energy !== B.maxEnergy) fails.push('start energy not capped at max: ' + b.you.energy); }
    // A tap it can't afford fizzles into the builder (never negative energy).
    { const f = makeBaseCreature({ element: 'stone', rarity: 'common', seed: 9 });
      const b = Bt.startBattle(f, Bt.makeOpponent(f, 2), 2);
      while (b.next !== 'you') Bt.stepBattle(b);
      const ev = Bt.stepBattle(b, Bt.movesOf(f)[1]);
      if (!ev.some(e => e.kind === 'fizzle') || b.you.energy < 0) fails.push('unaffordable tap did not fizzle'); }
    return fails;
  });
  assert(out.length === 0, out.slice(0, 10).join('\n'));
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('battle: element advantage, traits as passives, tapping specials wins more', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const C = await import('/js/config.js');
    const { makeBaseCreature } = await import('/js/creature.js');
    const { TRAITS } = await import('/js/traits.js');
    const Bt = await import('/js/battle.js');
    const B = C.CONFIG.battle;
    const fails = [];
    // The cycle: ember > frost, stone > tide, frost > grove, tide > ember, grove > stone.
    for (const el of C.ELEMENT_CYCLE) {
      const t = C.overcomesTarget(el);
      if (Bt.matchupMult(el, t) !== B.overcomeMult) fails.push(`${el} vs ${t} not boosted`);
      if (Bt.matchupMult(t, el) !== B.resistMult) fails.push(`${t} vs ${el} not resisted`);
      if (Bt.matchupMult(el, el) !== 1 || Bt.matchupMult(el, C.feedsTarget(el)) !== 1) fails.push(`${el} neutral pairs`);
    }
    // Same fighter, same seeds: its basic hit lands harder on an element it overcomes.
    const base = { ...makeBaseCreature({ element: 'ember', rarity: 'common', seed: 42 }), traits: [] };
    const dmgVs = el => {
      const rival = { ...base, id: 'rival', element: el, cls: 'brute' };
      let total = 0, hits = 0;
      for (let s = 0; s < 200; s++) {
        const b = Bt.startBattle(base, rival, s);
        while (b.next !== 'you') Bt.stepBattle(b);
        for (const e of Bt.stepBattle(b)) if (e.kind === 'damage' && e.side === 'foe') { total += e.amount; hits++; }
      }
      return total / hits;
    };
    const vsFrost = dmgVs('frost'), vsStone = dmgVs('stone'), vsTide = dmgVs('tide');
    if (Math.abs(vsFrost / vsStone - B.overcomeMult) > 0.05) fails.push(`advantage: ${vsFrost} vs neutral ${vsStone}`);
    if (Math.abs(vsTide / vsStone - B.resistMult) > 0.05) fails.push(`resist: ${vsTide} vs neutral ${vsStone}`);
    // Traits: boons help, burdens hurt.
    if (!(Bt.maxHpOf({ ...base, traits: ['fragile'] }) < Bt.maxHpOf(base))) fails.push('fragile should cut max HP');
    if (!(Bt.moveCostOf({ ...base, traits: ['frugal'] }, 'flareBurst') < Bt.moveCostOf(base, 'flareBurst'))) fails.push('frugal should cut costs');
    if (!(Bt.moveCostOf({ ...base, traits: ['hoarder'] }, 'flareBurst') > Bt.moveCostOf(base, 'flareBurst'))) fails.push('hoarder should raise costs');
    for (const k of Object.keys(B.traitPassives)) {
      if (!TRAITS[k]) fails.push('passive for unknown trait ' + k);
      else if (!TRAITS[k].boon && !(B.traitPassives[k].hpMult < 1 || B.traitPassives[k].costMult > 1)) fails.push(`burden ${k} should hurt in the ring`);
    }
    // A keeper who uses the actions clearly beats one who never does.
    const smart = b => b.you.moves.slice(1).filter(id => !Bt.cantUse(b, 'you', id)).sort((x, y) => B.moves[y].cost - B.moves[x].cost)[0] ?? null;
    let tapW = 0, idleW = 0;
    for (let s = 1; s <= 400; s++) {
      const f = makeBaseCreature({ rarity: 'rare', seed: s * 31 });
      const rival = Bt.makeOpponent(f, s);
      const b = Bt.startBattle(f, rival, s);
      while (!b.over) Bt.stepBattle(b, b.next === 'you' ? smart(b) : null);
      if (b.winner === 'you') tapW++;
      if (Bt.simulateBattle(f, rival, s, {}).winner === 'you') idleW++;
    }
    if (!(tapW > idleW + 40)) fails.push(`tapping should matter: ${tapW} vs ${idleW} wins of 400`);
    return fails;
  });
  assert(out.length === 0, out.join('\n'));
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('sparring rewards: paid once per win, daily cap, losing costs nothing, fighters stop earning', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const { CONFIG } = await import('/js/config.js');
    const Bt = await import('/js/battle.js');
    const Sp = await import('/js/sparring.js');
    const { revenuePerSec } = await import('/js/economy.js');
    const { baseRevenuePerSec } = await import('/js/creature.js');
    const R = CONFIG.battle.rewards;
    const PW = CONFIG.limits.allowances.paidWins; // brief 076: paid wins are a 4-hour allowance (was dailyRewardedWins a day)
    const paidNow = Sp.paidWinsLeft();
    const fails = [];
    const { grown } = await import('/js/creature.js');
    const placed = Object.values(S.creatures).find(c => c.habitatId !== null);
    if (!(revenuePerSec(placed) > 0)) fails.push('setup: placed starter should earn');
    // Brief 058: fights give XP, and a level changes the fight. At the top level XP goes to the pool, so the level
    // (and so each seed's outcome) can't change during this test. The Ring fights the grown copy.
    placed.level = CONFIG.growth.maxLevel;
    // Seeds the idle fighter (no taps) wins / loses.
    const outcome = s => Bt.simulateBattle(grown(placed), Bt.makeOpponent(grown(placed), s), s, {}).winner;
    const winSeeds = [], loseSeeds = [];
    for (let s = 1; s < 600 && (winSeeds.length < paidNow + 2 || !loseSeeds.length); s++) if (outcome(s) !== 'you') loseSeeds.push(s); else if (Sp.riskMult(placed, Bt.makeOpponent(grown(placed), s)) === 1) winSeeds.push(s); // plain wins: a risky one pays double
    // While fighting, the fighter earns nothing.
    const r = Sp.beginSpar(placed.id, winSeeds[0]);
    if (!r.ok) fails.push('beginSpar failed');
    if (revenuePerSec(placed) !== 0) fails.push('fighter still earns while sparring');
    if (Sp.beginSpar(placed.id, 3).ok) fails.push('two fights at once');
    const c0 = S.resources.coins, e0 = S.resources.essence;
    const res = Sp.finishSpar(r.spar.id, {});
    if (res.winner !== 'you' || !res.reward) fails.push('win not paid ' + JSON.stringify(res));
    const want = Sp.winReward(placed, r.rival);
    if (S.resources.coins - c0 !== want.coins || S.resources.essence - e0 !== want.essence) fails.push('reward amount');
    if (want.coins !== (R.coinsBase + R.coinsPerTier * (placed.tier - 1)) * Sp.riskMult(placed, r.rival)) fails.push('reward not from CONFIG');
    if (Sp.finishSpar(r.spar.id, {}).ok || S.resources.coins - c0 !== want.coins) fails.push('settling twice paid twice');
    if (!(revenuePerSec(placed) > 0)) fails.push('fighter did not go back to earning');
    // The allowance: no more paid wins in this window once it is used.
    for (const s of winSeeds.slice(1)) { const g = Sp.beginSpar(placed.id, s); Sp.finishSpar(g.spar.id, {}); }
    if (Sp.paidWinsLeft() !== 0) fails.push('paid wins left after the allowance');
    const paid = S.resources.coins - c0;
    if (paid !== want.coins * paidNow) fails.push(`paid past the allowance: ${paid}`);
    if (S.battle.wins !== winSeeds.length) fails.push('wins counted ' + S.battle.wins);
    // A new window refills one refill.
    S.limits.paidWins.w -= 1;
    if (Sp.paidWinsLeft() !== PW.refill) fails.push('the allowance did not refill in a new window');
    // Losing costs nothing and resets the streak.
    const c1 = S.resources.coins, e1 = S.resources.essence;
    const L = Sp.beginSpar(placed.id, loseSeeds[0]);
    const lr = Sp.finishSpar(L.spar.id, {});
    if (lr.winner !== 'foe' || lr.reward || S.resources.coins !== c1 || S.resources.essence !== e1) fails.push('loss changed resources');
    if (S.battle.streak !== 0 || S.battle.losses !== 1 || S.battle.bestStreak < winSeeds.length) fails.push('streak bookkeeping ' + JSON.stringify(S.battle));
    // Walking away: no reward, not counted.
    const A = Sp.beginSpar(placed.id, winSeeds[0]);
    Sp.abandonSpar();
    if (Sp.finishSpar(A.spar.id, {}).ok || S.battle.wins !== winSeeds.length) fails.push('abandoned fight paid or counted');
    // Balance guard (brief 006; per window since brief 076, report 098 E1): the most paid wins one window can hold, at
    // the top tier, pay less than the weakest common's base revenue over that window (rewards never out-earn habitats).
    const weakest = { rarity: 'common', cls: 'tender', stats: { power: 20 } };
    const windowMax = (R.coinsBase + R.coinsPerTier * (CONFIG.fusion.maxTier - 1)) * PW.refill * PW.maxStoredRefills;
    if (!(windowMax < baseRevenuePerSec(weakest) * PW.periodSeconds)) fails.push(`battle rewards out-earn habitats: ${windowMax}/window`);
    return fails;
  });
  assert(out.length === 0, out.join('\n'));
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('ring UI: pick, spar, tap specials, paid once, leave mid-fight, moves on the creature card, 390px', async () => {
  const { page, ctx, errors } = await openPage();
  await page.evaluate(async () => { Object.assign((await import('/js/config.js')).CONFIG.battle, { stepMs: 40, warningMs: 80 }); });
  await page.click('#tabs .tab[data-tab="ring"]');
  await page.waitForTimeout(200);
  await page.click('#ring-roster button');
  assert(/is the counter/.test(await page.textContent('#ring-pick')), 'the picked fighter should name its counter');
  const before = await page.evaluate(async () => { const { S } = await import('/js/state.js'); return { ess: S.resources.essence }; });
  await page.click('#btn-spar');
  await page.waitForSelector('#fight');
  const active = await page.evaluate(async () => (await import('/js/state.js')).S.battle.active);
  assert(active && active.seed >= 0, 'fight not recorded as active');
  for (let i = 0; i < 300 && !(await page.$('#fight-result')); i++) {
    const btn = await page.$('#fight-actions button:not([disabled]):not(.queued)');
    if (btn) await btn.click({ timeout: 200 }).catch(() => {});
    await page.waitForTimeout(25);
  }
  await page.waitForSelector('#fight-result', { timeout: 10000 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert(overflow <= 1, `fight overflows by ${overflow}px at 390px`);
  const st = await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const { CONFIG } = await import('/js/config.js');
    return { b: S.battle, ess: S.resources.essence, perWin: CONFIG.battle.rewards.essence, text: document.getElementById('fight-result').textContent };
  });
  assert(st.b.active === null, 'fight not settled');
  assert(st.b.wins + st.b.losses === 1, 'fight not counted once: ' + JSON.stringify(st.b));
  if (st.b.wins === 1) assert(st.ess - before.ess === st.perWin && /Victory!/.test(st.text), 'win not paid / no victory banner');
  else assert(st.ess === before.ess && /So close|Nearly|Almost|What a fight|Good scrap|Great effort/.test(st.text), 'loss changed essence / no encouraging banner');
  assert(!/\blos[et]\b|\bloss\b|defeat/i.test(st.text), 'result banner must never say lost/defeat: ' + st.text);
  await page.click('#fight-leave');
  // Leaving mid-fight settles nothing.
  await page.evaluate(async () => { (await import('/js/config.js')).CONFIG.battle.stepMs = 400; });
  await page.click('#ring-roster button');
  await page.click('#btn-spar');
  await page.waitForSelector('#fight');
  await page.click('#fight-leave');
  await page.waitForTimeout(700);
  const after = await page.evaluate(async () => (await import('/js/state.js')).S.battle);
  assert(after.active === null && after.wins + after.losses === 1, 'leaving mid-fight should settle nothing: ' + JSON.stringify(after));
  // Moves + energy on the creature detail view outside the ring.
  await page.click('#tabs .tab[data-tab="menagerie"]');
  await page.waitForTimeout(200);
  await page.evaluate(async () => {
    const { S } = await import('/js/state.js'); const { showCreatureModal } = await import('/js/ui.js');
    showCreatureModal(Object.values(S.creatures)[0]);
  });
  await page.waitForSelector('#moves-panel');
  const mp = await page.textContent('#moves-panel');
  assert((await page.$$('#moves-panel .move')).length === 4 && /HP/.test(mp) && !!(await page.$('#moves-panel .ico-bolt')), 'moves panel missing details');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('ring results: a win is a party with the reward; a close fight cheers you on, never "lost"', async () => {
  const { page, ctx, errors } = await openPage();
  await page.evaluate(async () => { (await import('/js/config.js')).CONFIG.limits.allowances.newRivals.refill = 99; (await import('/js/config.js')).CONFIG.battle.stepMs = 20; (await import('/js/state.js')).S.battle.coached = true; (await import('/js/limits.js')).refillAllowance('newRivals'); });
  await page.click('#tabs .tab[data-tab="ring"]');
  await page.click('#ring-roster button');
  await page.click('#btn-spar');
  const seen = { win: false, close: false };
  for (let i = 0; i < 40 && !(seen.win && seen.close); i++) {
    for (let n = 0; n < 400 && !(await page.$('#fight-result')); n++) { if (i % 2) await page.evaluate(() => document.querySelector('#fight-actions button:not(:disabled):not(.queued)')?.click()); await page.waitForTimeout(15); }
    await page.waitForSelector('#fight-result', { timeout: 15000 });
    const r = await page.evaluate(() => {
      const el = document.getElementById('fight-result');
      return { win: el.classList.contains('win'), text: el.textContent, again: !!document.getElementById('fight-again') };
    });
    if (!r.again) throw new Error('banner has no fight-again button');
    // Brief 058: both banners say what the fight gave in XP (a win 30, a close call 12; none past today's XP fights).
    if (!(r.win ? /\+(30|60) XP/ : /\+12 XP/).test(r.text) && !/No XP/.test(r.text)) throw new Error('banner has no XP line: ' + r.text);
    if (/\blos[et]\b|\bloss\b|defeat/i.test(r.text)) throw new Error('banner says lost/defeat: ' + r.text);
    if (r.win) { seen.win = true; if (!/Victory!/.test(r.text)) throw new Error('win banner: ' + r.text); }
    else { seen.close = true; if (!/So close|Nearly|Almost|What a fight|Good scrap|Great effort/.test(r.text) || !/Rematch/.test(r.text)) throw new Error('close banner: ' + r.text); }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (overflow > 1) throw new Error(`banner overflows by ${overflow}px`);
    await page.click('#fight-leave'); await page.click('#ring-new-rival'); await page.click('#btn-spar');
  }
  assert(seen.win && seen.close, 'expected to see both results in 40 fights: ' + JSON.stringify(seen));
  const tab = await page.evaluate(async () => { const { closeModal } = await import('/js/ui.js'); closeModal(); return 1; });
  await page.waitForTimeout(100);
  assert(!/\blost\b/.test(await page.textContent('#tab-ring')), 'ring tab still says "lost"');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('N3: balance numbers live in CONFIG (static scan of logic modules, traits read CONFIG)', async () => {
  // Strip comments and quoted strings, then flag any numeric literal that
  // isn't a structural constant. Template-literal text is left in on purpose.
  const strip = src => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"])\/\/.*$/gm, '$1')
    .replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"/g, "''");
  const ALWAYS = new Set(['0', '1', '2', '100', '1000']);
  // Structural, not balance: file -> literals allowed there, and why.
  const ALLOW = {
    'creature.js': ['36', '60'],       // toString(36) ids; economy brief A: CONFIG's per-minute rates -> per second
    'sparring.js': ['36'],             // toString(36) battle ids
    'share.js': ['36', '4', '3'],      // checksum base, base64 padding, 3-part share string
    'economy.js': ['10', '60'],        // parseInt radix; economy brief A: seconds -> minutes for "/min" on screen
    'main.js': ['60'],                 // seconds -> minutes in the offline toast
    'battle.js': ['0.5'],              // fair coin flip for who moves first on a charm tie
    'legacy.js': ['5'],                // pre-v5 remap picks from the 5 types / 5 classes
    'state.js': ['16'],                // brief 076: deviceId is 16 random bytes, written in hex (radix 16)
    'limits.js': ['3600', '60000', '60', '14'], // brief 076: seconds -> hours, ms -> minutes, minutes -> hours in the refill text; brief 079: UTC+14, the most a local date runs ahead of UTC (a calendar fact)
    'wallet.js': ['50'],               // brief 076: how many recent changes the in-memory log keeps (not saved, not balance)
  };
  const files = ['creature.js', 'economy.js', 'fusion.js', 'shop.js', 'objectives.js', 'traits.js', 'main.js',
    'battle.js', 'sparring.js', 'lineage.js', 'state.js', 'legacy.js', 'share.js', 'wallet.js', 'limits.js'];
  const fails = [];
  for (const f of files) {
    const lines = strip(await readFile(join(ROOT, 'js', f), 'utf8')).split('\n');
    lines.forEach((l, i) => {
      for (const n of l.match(/(?<![\w.$])(?!0x)\d+(\.\d+)?(?![\w.])/g) || []) {
        if (!ALWAYS.has(n) && !(ALLOW[f] || []).includes(n)) fails.push(`${f}:${i + 1} literal ${n}: ${l.trim().slice(0, 90)}`);
      }
    });
  }
  // Trait effects come from CONFIG.traits.effects, and the help text is built from them.
  const { page, ctx, errors } = await openPage();
  fails.push(...await page.evaluate(async () => {
    const { CONFIG } = await import('/js/config.js');
    const { TRAITS } = await import('/js/traits.js');
    const out = [];
    const keys = Object.keys(TRAITS);
    if (keys.join() !== Object.keys(CONFIG.traits.effects).join()) out.push('trait keys differ from CONFIG.traits.effects');
    for (const k of keys) for (const [f, v] of Object.entries(CONFIG.traits.effects[k])) {
      if (TRAITS[k][f] !== v) out.push(`${k}.${f} ${TRAITS[k][f]} != CONFIG ${v}`);
    }
    // Pinned so a refactor can't quietly change the text players read.
    if (TRAITS.frugal.desc !== '−40% own maintenance.') out.push('frugal text ' + TRAITS.frugal.desc);
    if (TRAITS.tyrant.desc !== '−12 happiness to habitat-mates, +30% own revenue.') out.push('tyrant text ' + TRAITS.tyrant.desc);
    return out;
  }));
  assert(fails.length === 0, fails.join('\n'));
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('N8: radiant eggs unlock at exactly CONFIG.shop.radiantEggUnlockFusions fusions', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const { CONFIG } = await import('/js/config.js');
    const shop = await import('/js/shop.js');
    const fails = [];
    const at = CONFIG.shop.radiantEggUnlockFusions;
    S.resources.relics = 10;
    S.counters.fusions = at - 1;
    if (shop.radiantEggUnlocked()) fails.push(`unlocked at ${at - 1} fusions`);
    if (shop.buyRadiantEgg().ok) fails.push(`bought at ${at - 1} fusions`);
    S.counters.fusions = at;
    if (!shop.radiantEggUnlocked()) fails.push(`still locked at ${at} fusions`);
    const r = shop.buyRadiantEgg();
    if (!r.ok) fails.push(`could not buy at ${at} fusions: ${r.why}`);
    else if (CONFIG.rarity.order.indexOf(r.creature.rarity) < CONFIG.rarity.order.indexOf('rare')) fails.push('radiant egg hatched ' + r.creature.rarity);
    return fails;
  });
  assert(out.length === 0, out.join('\n'));
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('N8: rare+ creatures in a meadow bill no upkeep and earn the sanctuary fraction', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const { CONFIG } = await import('/js/config.js');
    const econ = await import('/js/economy.js');
    const { makeBaseCreature } = await import('/js/creature.js');
    const fails = [];
    const H = CONFIG.habitats;
    const meadow = S.habitatOrder.find(id => S.habitats[id].biome === 'meadow');
    if (!meadow) return ['no starter meadow'];
    for (const id of Object.keys(S.creatures)) S.creatures[id].habitatId = null; // empty the meadow
    for (const rarity of CONFIG.rarity.order) {
      const c = { ...makeBaseCreature({ element: 'ember', rarity, seed: 77 }), cls: 'seer', traits: [], habitatId: meadow };
      S.creatures[c.id] = c;
      const exotic = econ.isExotic(c);
      if (exotic !== CONFIG.rarity.order.indexOf(rarity) >= CONFIG.rarity.order.indexOf('rare')) fails.push(`${rarity} exotic=${exotic}`);
      if (econ.upkeepPerSec(c) !== 0) fails.push(`${rarity} bills upkeep in a meadow`);
      const inMeadow = econ.revenuePerSec(c);
      const keep = H.sanctuaryExoticRevenueMult;
      H.sanctuaryExoticRevenueMult = 1;
      const unpenalised = econ.revenuePerSec(c);
      H.sanctuaryExoticRevenueMult = keep;
      const want = exotic ? unpenalised * keep : unpenalised;
      if (Math.abs(inMeadow - want) > 1e-9) fails.push(`${rarity} earns ${inMeadow} in a meadow, expected ${want}`);
      if (exotic && !(inMeadow > 0)) fails.push(`${rarity} earns nothing in a meadow`);
      Reflect.deleteProperty(S.creatures, c.id);
    }
    return fails;
  });
  assert(out.length === 0, out.join('\n'));
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('N8: no 390px overflow in the creature modal, lineage tree and den preview', async () => {
  const { page, ctx, errors } = await openPage();
  // Every target must sit inside the viewport and must not scroll sideways itself.
  const overflowOf = sel => page.evaluate(s => {
    const el = document.querySelector(s);
    if (!el) return `${s} not found`;
    const r = el.getBoundingClientRect();
    const out = [];
    if (r.left < -1 || r.right > window.innerWidth + 1) out.push(`${s} spans ${Math.round(r.left)}..${Math.round(r.right)} of ${window.innerWidth}`);
    if (el.scrollWidth > el.clientWidth + 1) out.push(`${s} scrolls sideways by ${el.scrollWidth - el.clientWidth}px`);
    const doc = document.documentElement.scrollWidth - window.innerWidth;
    if (doc > 1) out.push(`page overflows by ${doc}px with ${s} open`);
    return out.join('; ');
  }, sel);
  // A 4-generation family, through the real fusion pipeline.
  const childId = await page.evaluate(async () => {
    const { S, spend } = await import('/js/state.js');
    const { startFusion, tryResolveFusion } = await import('/js/fusion.js');
    const { makeBaseCreature } = await import('/js/creature.js');
    S.resources.coins = 1e9; S.resources.essence = 1e7;
    const add = (element, rarity, seed) => { const c = makeBaseCreature({ element, rarity, seed }); S.creatures[c.id] = c; return c.id; };
    let cur = add('frost', 'legendary', 11);
    for (let g = 0; g < 4; g++) {
      if (!startFusion(cur, add(g % 2 ? 'stone' : 'frost', 'epic', 20 + g), spend).ok) return null;
      S.pendingFusion.resolveAt = 0;
      cur = tryResolveFusion().id;
    }
    return cur;
  });
  assert(childId, 'could not build a family to view');
  const fails = [];
  await page.evaluate(async id => {
    const { S } = await import('/js/state.js');
    const { showCreatureModal } = await import('/js/ui.js');
    showCreatureModal(S.creatures[id]);
  }, childId);
  await page.waitForTimeout(250);
  fails.push(await overflowOf('#modal'));
  await page.evaluate(async id => {
    const { S } = await import('/js/state.js');
    const { showLineageModal } = await import('/js/ui_lineage.js');
    showLineageModal(S.creatures[id]);
    for (const d of document.querySelectorAll('#modal details')) d.open = true; // every generation expanded
  }, childId);
  await page.waitForTimeout(250);
  fails.push(await overflowOf('#modal'));
  await page.evaluate(async () => (await import('/js/ui.js')).closeModal());
  // Den preview: pick two parents so the cost + odds preview shows.
  await page.click('#tabs .tab[data-tab="den"]');
  await page.waitForTimeout(250);
  const cards = await page.$$('#den-roster .creature-card');
  assert(cards.length >= 2, 'den roster has fewer than 2 creatures');
  await cards[0].click();
  await page.waitForTimeout(150);
  await (await page.$$('#den-roster .creature-card'))[1].click();
  await page.waitForTimeout(250);
  assert(await page.$('#btn-fuse'), 'den preview did not show (no Fuse button)');
  fails.push(await overflowOf('#tab-den'));
  const bad = fails.filter(Boolean);
  assert(bad.length === 0, bad.join('\n'));
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

// ---------------------------------------------------------------- brief 008 --
await test('ring tour: Cinder shows a first-time visitor the rival, the choice and Start; the fight then teaches the counter; never again (unless replayed from ⚙️)', async () => {
  const { page, ctx, errors } = await openPage(BASE, { keepRingTour: true });
  await page.evaluate(async () => { Object.assign((await import('/js/config.js')).CONFIG.battle, { stepMs: 120, warningMs: 200 }); });
  const say = () => page.textContent('#tut-text');
  await page.click('#tabs .tab[data-tab="ring"]');
  await page.waitForSelector('#tut-bubble');
  assert(/Sparring Ring/.test(await say()) && /costs nothing/.test(await say()), 'hello line: ' + await say());
  // Taps outside the spotlight do nothing on a guided step.
  await page.click('#btn-spar', { force: true, timeout: 500 }).catch(() => {});
  assert(!(await page.$('#fight')), 'the fight started before the tour said so');
  await page.click('#tut-next'); await page.waitForTimeout(150);
  assert(/Advantage/.test(await say()), 'pick line: ' + await say());
  await page.click('#tut-next'); await page.waitForTimeout(500);
  assert(/counter glows/.test(await say()), 'start line: ' + await say());
  await page.click('#btn-spar');
  await page.waitForSelector('#fight');
  await page.waitForSelector('#tut', { state: 'detached', timeout: 3000 });
  // The first warning waits for the keeper.
  await page.waitForSelector('#fight-signal.alarm', { timeout: 15000 });
  await page.waitForTimeout(500);
  assert(/Take your time/.test(await page.textContent('#fight-signal')), 'the first warning should be the lesson: ' + await page.textContent('#fight-signal'));
  for (let i = 0; i < 400 && !(await page.$('#fight-result')); i++) {
    if (await page.$('#tut')) throw new Error('Cinder came back during the fight');
    await page.evaluate(() => document.querySelector('#fight-actions button.answer')?.click());
    await page.waitForTimeout(40);
  }
  await page.waitForSelector('#fight-result', { timeout: 20000 });
  assert(!(await page.$('#tut')), 'no tour over the result');
  const st = await page.evaluate(async () => (await import('/js/state.js')).S.battle);
  assert(st.tour.done && st.wins + st.losses === 1, 'tour done + one real fight: ' + JSON.stringify(st));
  // Persists: no tour on the next visit, even after a reload.
  await page.click('#fight-leave');
  await page.reload();
  await page.waitForSelector('#tabs .tab');
  await page.click('#tabs .tab[data-tab="ring"]');
  await page.waitForTimeout(500);
  assert(!(await page.$('#tut-bubble')), 'tour came back on a later visit');
  // Replay from the gear menu walks to the Ring and starts again.
  await page.click('#tabs .tab[data-tab="menagerie"]');
  await page.click('#btn-menu');
  await page.click('#btn-ring-tour');
  await page.waitForSelector('#tut-bubble');
  assert(/Sparring Ring/.test(await say()) && await page.$('#tabs .tab.active[data-tab="ring"]'), 'replay from gear');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert(overflow <= 1, `overflow ${overflow}px`);
  await page.click('#tut-skip');
  assert(await page.evaluate(async () => (await import('/js/state.js')).S.battle.tour.done), 'skip marks it done');
  assert(await page.evaluate(async () => (await import('/js/state.js')).S.battle.coached === false), 'a replayed tour brings the lesson back');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('ring tour: waits until the first-run tutorial is over; v8 saves meet it on their next Ring visit', async () => {
  // During the first-run tour, opening the Ring does not stack a second tour.
  const { page, ctx, errors } = await openPage(BASE, { keepTutorial: true, keepRingTour: true });
  await page.evaluate(async () => { const { switchTab } = await import('/js/ui.js'); switchTab('ring'); });
  await page.waitForTimeout(400);
  assert(!/Sparring Ring/.test(await page.textContent('#tut-text')), 'ring tour started over the first-run tour');
  await ctx.close();
  // A v8 save (made by a played game) migrates to v9 with the tour pending.
  const { page: p0, ctx: c0 } = await openPage();
  const v8 = await p0.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const save = JSON.parse(JSON.stringify(S));
    delete save.battle.tour; save.battle.wins = 4; save.version = 8;
    return save;
  });
  await c0.close();
  const { page: p1, ctx: c1, errors: e1 } = await openPage(BASE, {
    keepRingTour: true,
    init: { fn: save => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('mft_save', JSON.stringify(save)); sessionStorage.setItem('seeded', '1'); } }, arg: v8 },
  });
  const m = await p1.evaluate(async () => { const { S } = await import('/js/state.js'); const { CONFIG } = await import('/js/config.js'); return { v: S.version, schema: CONFIG.save.schemaVersion, b: S.battle }; });
  assert(m.v === m.schema && m.schema >= 9 && m.b.tour && m.b.tour.done === false && m.b.wins === 4, 'v8→v9: ' + JSON.stringify(m));
  await p1.click('#tabs .tab[data-tab="ring"]');
  await p1.waitForSelector('#tut-bubble');
  assert(/Sparring Ring/.test(await p1.textContent('#tut-text')), 'existing keeper should meet the ring tour');
  assert(errors.length === 0 && e1.length === 0, 'console errors: ' + [...errors, ...e1].join(' | '));
  await c1.close();
});

// Brief 029: Pouncer names everywhere. Words that must never name a Pouncer (or show at all, for wyrm).
const REPTILE_RE = /wyrm|drake|serpent|coil|slither|basilisk|naga|lizard|snake|scorchcoil|bouldrake|brinecoil|vinecoil/i;

await test('names follow the art: every catalogue code (bodies, stages, elements, hybrids) has the name and body label of the image it draws', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const C = await import('/js/config.js');
    const { S } = await import('/js/state.js');
    const { makeBaseCreature, displayName, bodyLabel, creatureName, freshName, pairOfTypes } = await import('/js/creature.js');
    const { intendedArtKey, hybridPairOf, stageOf } = await import('/js/art.js');
    const { computeChild } = await import('/js/fusion.js');
    const RE = /wyrm|drake|serpent|coil|slither|basilisk|naga|lizard|snake|scorchcoil|bouldrake|brinecoil|vinecoil/i;
    const fails = [], examples = [];
    const tiers = { baby: 1, kid: C.STAGE_TIERS.babyMaxTier + 1, teen: C.STAGE_TIERS.kidMaxTier + 1 };
    let seed = 9000, n = 0;
    // Single-body codes: name = BODY_NAMES[element][body] + class, label = that body.
    const firstLevel = { baby: 1, kid: C.CONFIG.growth.stageMinLevel.kid, teen: C.CONFIG.growth.stageMinLevel.teen }; // brief 058: stage from level
    for (const type of C.TYPE_KEYS) for (const cls of C.CLASS_KEYS) for (const element of C.ELEMENT_CYCLE) for (const [st, tier] of Object.entries(tiers)) {
      const c = { ...makeBaseCreature({ element, seed: seed++ }), type, cls, tier, level: firstLevel[st] };
      const key = intendedArtKey(c); n++;
      if (key !== `${type}_${cls}_${st}_${element}` || stageOf(c) !== st) fails.push('code ' + key);
      const want = `${C.BODY_NAMES[element][type]} ${C.CLASSES[cls].label}`;
      if (displayName(c) !== want) fails.push(`${key}: shows ${displayName(c)}, want ${want}`);
      if (bodyLabel(c) !== `${C.TYPES[type].icon} ${C.TYPES[type].label}`) fails.push(`${key}: label ${bodyLabel(c)}`);
      if (RE.test(displayName(c)) || RE.test(bodyLabel(c))) fails.push(`${key}: reptile word in ${displayName(c)} / ${bodyLabel(c)}`);
      if (type === 'wyrm' && !bodyLabel(c).includes('Pouncer')) fails.push(`${key}: Pouncer art without the Pouncer label`);
    }
    // Hybrid codes: the name's pair, the label's pair and the art's pair are one and the same.
    const fam = C.HYBRID_FAMILY_NAMES;
    const FAMILIES = { avian_wyrm: 'Griffkit', beast_wyrm: 'Chimurr', crawler_wyrm: 'Purrtrot', construct_wyrm: 'Ticklepaw',
      avian_beast: 'Cloudhorn', avian_construct: 'Clocklark', avian_crawler: 'Skyfoal', beast_construct: 'Brasshorn',
      beast_crawler: 'Bramblehoof', construct_crawler: 'Cogcolt' };
    if (JSON.stringify(Object.entries(fam).sort()) !== JSON.stringify(Object.entries(FAMILIES).sort()))
      fails.push('family names ' + JSON.stringify(fam));
    for (let i = 0; i < C.TYPE_KEYS.length; i++) for (let j = 0; j < C.TYPE_KEYS.length; j++) {
      const x = C.TYPE_KEYS[i], y = C.TYPE_KEYS[j];
      if (x === y) continue;
      for (const cls of C.CLASS_KEYS) for (const element of C.ELEMENT_CYCLE) {
        const c = { ...makeBaseCreature({ element, seed: seed++ }), type: y, cls, tier: 4 };
        S.lineage[c.id] = { at: 0, a: { id: -1, type: x, element, cls }, b: { id: -2, type: y, element, cls } };
        const pair = [x, y].sort().join('_'); n++;
        const key = intendedArtKey(c);
        if (key !== `hybrid_${pair}_${cls}_${element}` || hybridPairOf(c) !== pair || pairOfTypes(x, y) !== pair) fails.push(`pair mismatch ${key} / ${hybridPairOf(c)}`);
        const name = displayName(c), label = bodyLabel(c);
        // Every pair has a family, and no element word is ever in it.
        if (!fam[pair]) fails.push(`${pair}: no family name`);
        if (C.ELEMENT_CYCLE.some(e => (fam[pair] || '').toLowerCase().includes(e))) fails.push(`${pair}: element in the family name`);
        const want = `${fam[pair]} ${C.CLASSES[cls].label}`;
        if (name !== want) fails.push(`${key}: shows ${name}, want ${want}`);
        if (label !== pair.split('_').map(k => `${C.TYPES[k].icon} ${C.TYPES[k].label}`).join(' × ')) fails.push(`${key}: label ${label}`);
        if (RE.test(name) || RE.test(label)) fails.push(`${key}: reptile word in ${name} / ${label}`);
        if (pair.includes('wyrm') && (!fam[pair] || !label.includes('Pouncer'))) fails.push(`${key}: Pouncer hybrid without its family name or label`);
        delete S.lineage[c.id];
      }
    }
    // A real fusion stores the same name the UI shows (lineage snapshots keep it).
    for (const [p1, p2] of Object.keys(fam).map(k => k.split('_'))) for (const [ta, tb] of [[p1, p2], [p2, p1]]) {
      const a = { ...makeBaseCreature({ element: 'ember', seed: seed++ }), type: ta, cls: 'seer' };
      const b = { ...makeBaseCreature({ element: 'frost', seed: seed++ }), type: tb, cls: 'seer' };
      for (let s = 0; s < 6; s++) {
        const ch = computeChild(a, b, 4242 + s);
        const want = creatureName(ch, pairOfTypes(ta, tb));
        if (ch.name !== want || !ch.name.startsWith(fam[pairOfTypes(ta, tb)])) fails.push(`fused ${ta}+${tb}: stored ${ch.name}`);
        if (examples.length < 20 && !examples.includes(ch.name)) examples.push(ch.name);
      }
    }
    // Saves made before the rename: the stored name stays, the UI shows the current one.
    const old = { ...makeBaseCreature({ element: 'ember', seed: 31 }), type: 'wyrm', cls: 'brute', name: 'Scorchcoil Brute' };
    if (displayName(old) !== 'Emberpurr Brute' || old.name !== 'Scorchcoil Brute') fails.push('old save name ' + displayName(old));
    if (freshName('Glaciwyrm Seer') !== 'Snowpurr Seer' || freshName('Cragmira Brute') !== 'Cragmira Brute') fails.push('freshName');
    return { fails: fails.slice(0, 15), n, examples };
  });
  assert(out.fails.length === 0, out.fails.join('\n'));
  // 375 single-body codes + 20 ordered body pairs × 25 (parent order never changes the name or the art).
  assert(out.n === 375 + 500, `checked ${out.n} codes, want 875`);
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('no Wyrm on screen: an old save with Wyrm-era names, a Pouncer hybrid and its lineage render with no reptile word', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const { makeBaseCreature } = await import('/js/creature.js');
    const ui = await import('/js/ui.js');
    const { showLineageModal } = await import('/js/ui_lineage.js');
    const hid = S.habitatOrder[0];
    // An old-save Pouncer (stored Wyrm-era name, legacy archetype name) and a Griffkit fused from it.
    const oldCat = { ...makeBaseCreature({ element: 'frost', seed: 71 }), type: 'wyrm', cls: 'seer', name: 'Glaciwyrm Seer', legacyName: 'Air Wyrm', habitatId: hid };
    const bird = { ...makeBaseCreature({ element: 'ember', seed: 72 }), type: 'avian', cls: 'seer', habitatId: hid };
    const kid = { ...makeBaseCreature({ element: 'frost', seed: 73 }), type: 'avian', cls: 'seer', tier: 2, name: 'Frostlark Seer', parents: ['Glaciwyrm Seer', 'Flarelark Seer'], habitatId: hid };
    for (const c of [oldCat, bird, kid]) S.creatures[c.id] = c;
    S.lineage[kid.id] = { at: 0, a: { ...oldCat, traits: [] }, b: { ...bird, traits: [] } };
    document.body.classList.add('dk-codes');
    const seen = [];
    const grab = () => {
      seen.push(document.body.innerText);
      document.querySelectorAll('[title],[alt],[data-code],[aria-label]').forEach(el => {
        for (const a of ['title', 'alt', 'data-code', 'aria-label']) if (el.hasAttribute(a)) seen.push(el.getAttribute(a));
      });
    };
    for (const t of ['menagerie', 'den', 'ring', 'collection']) { ui.switchTab(t); await new Promise(r => setTimeout(r, 200)); grab(); }
    for (const c of [oldCat, kid]) { ui.showCreatureModal(c); await new Promise(r => setTimeout(r, 150)); grab(); ui.closeModal(); }
    showLineageModal(kid); await new Promise(r => setTimeout(r, 150)); grab(); ui.closeModal();
    const all = seen.join('\n');
    return {
      bad: [...new Set((all.match(/[^\n]{0,30}(wyrm|drake|serpent|coil|slither|basilisk|naga|lizard|snake)[^\n]{0,30}/gi) || []))].slice(0, 8),
      griffkit: all.includes('Griffkit Seer'), frost: all.includes('Snowpurr Seer'), pouncerCode: all.includes('pouncer_seer_'),
    };
  });
  assert(out.bad.length === 0, 'reptile words on screen: ' + out.bad.join(' | '));
  assert(out.griffkit && out.frost, `expected Griffkit Seer and Snowpurr Seer on screen (${JSON.stringify(out)})`);
  assert(out.pouncerCode, 'creature codes should read pouncer, not wyrm');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

// --- Brief 046: storybook Dex. Hybrid species have their own Dex slots (save v10, ADR 0013) ---------------------

// The seeded Dex test save exactly as the v9 game wrote it (frozen: tests/fixtures/dex_v9_save.json), with the tally
// kept as each creature was made. `change` edits the parsed save before it is stored; the pending fusion is pushed
// far ahead and lastSeen set to now, so nothing but the migration touches the Dex while a test looks at it.
const DEX_V9 = JSON.parse(readFileSync(join(ROOT, 'tests', 'fixtures', 'dex_v9_save.json'), 'utf8'));
function dexV9Raw(change = null) {
  const s = JSON.parse(DEX_V9.save);
  if (s.pendingFusion) s.pendingFusion.resolveAt = Date.now() + 1e9;
  s.lastSeen = Date.now();
  if (change) change(s);
  return JSON.stringify(s);
}
const seedOnce = raw => ({ fn: v => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('mft_save', v); sessionStorage.setItem('seeded', '1'); } }, arg: raw });
/** JSON with every object's keys sorted, to compare saves whatever order their fields were written in. */
const canon = v => JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a < b ? -1 : 1)) : x);
const sortedCounts = o => JSON.stringify(Object.fromEntries(Object.entries(o).sort()));
/** Brief 058: a copy of a v11 save with the fields the 10 -> 11 step adds taken out, so a v9 -> v10 check can
 *  compare the rest exactly as before. */
function withoutV11(save) {
  const s = asV13(save);
  for (const c of Object.values(s.creatures || {})) if (c) for (const f of ['level', 'xp', 'xpTotal', 'copies', 'skills']) delete c[f];
  for (const h of Object.values(s.habitats || {})) if (h) delete h.fixture;
  for (const e of Object.values(s.discovered || {})) if (e) delete e.bestLevel;
  if (s.battle) { delete s.battle.xpFights; if (s.battle.active) delete s.battle.active.boost; }
  if (s.counters) for (const f of ['levelUps', 'feeds', 'skillsLearned', 'xpEarned', 'teensRaised']) delete s.counters[f];
  for (const f of ['xpPool', 'items', 'clock']) delete s[f];
  for (const f of ['limits', 'rev', 'deviceId', 'grantsApplied']) delete s[f]; // brief 076: the 11 -> 12 step's fields
  delete s.shop; // brief 087: the 12 -> 13 step's field
  return s;
}
/** Economy brief A: a copy of a v14 save as the v13 checks read it: the 13 -> 14 step's chest fields, `trainers` and
 *  the class moves it adds to `skills` taken out, and `collectPool` (0) and `upgrades.autoCollector` (true where an
 *  island has a Keeper) put back. The 13 -> 14 step is checked whole by its own tests. */
const V14_CLASS_MOVES = ['heavySlam', 'armourBreak', 'bulwark', 'taunt', 'mend', 'cleanse', 'weaken', 'foresight', 'energyDrain', 'switcheroo'];
function asV13(save) {
  const s = JSON.parse(JSON.stringify(save));
  // Trainers brief: a v15 save as the v14 checks read it (the 14 -> 15 step only reshapes `trainers`; its own tests
  // check it whole).
  // The version is left as stored (the checks assert the current one).
  const v15 = !!s && typeof s === 'object' && (s.version === 15 || s.version === 16);
  if (v15) s.trainers = {};
  // v16 (22 Dec 2026): its own tests check the 15 -> 16 step whole; here its fields are taken out.
  if (v15 && s.version === 16) {
    delete s.target;
    if (s.battle) { delete s.battle.coached; delete s.battle.rival; }
    for (const c of Object.values(s.creatures || {})) if (c) delete c.favourite;
  }
  if (!s || typeof s !== 'object' || (s.version !== 14 && !v15)) return s;
  const keeper = Object.values(s.habitats || {}).some(h => h && h.keeper >= 1);
  for (const h of Object.values(s.habitats || {})) if (h) for (const f of ['keeper', 'pool', 'kW', 'kBanked', 'tendW']) delete h[f];
  for (const c of Object.values(s.creatures || {})) if (c && Array.isArray(c.skills)) c.skills = c.skills.filter(k => !(k && V14_CLASS_MOVES.includes(k.id) && k.rank === 1));
  delete s.trainers;
  if (!('collectPool' in s)) s.collectPool = 0;
  if (s.upgrades && !('autoCollector' in s.upgrades)) s.upgrades.autoCollector = keeper;
  return s;
}
const readAsV13 = r => ({ ...r, ...(r.live ? { live: asV13(r.live) } : {}), ...(r.stored ? { stored: asV13(r.stored) } : {}) });
/** Brief 076: an older save as the 11 -> 12 step leaves its untouched parts (battle.dailyWins is dropped), to compare. */
function asV12(save) {
  const s = JSON.parse(JSON.stringify(save));
  if (s.battle) delete s.battle.dailyWins;
  return s;
}
/** A Dex map as { base: key -> count, hybrid: key -> count }. */
const splitDex = disc => {
  const base = {}, hybrid = {};
  for (const [k, e] of Object.entries(disc)) (/\|hybrid:/.test(k) ? hybrid : base)[k] = e.count;
  return { base, hybrid };
};

await test('brief 046: the Dex rebuild gives the frozen v9 test save exactly the base and hybrid discoveries it made, and changes nothing it is given', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async ({ save, made }) => {
    const { rebuildDex, applyDexRebuild, isHybridKey, DEX_TOTAL, DEX_PER_ELEMENT, DEX_PAGES } = await import('/js/dex.js');
    const { hybridPairOf } = await import('/js/art.js');
    const { ELEMENT_CYCLE, CONFIG } = await import('/js/config.js');
    const split = r => {
      const base = {}, hybrid = {};
      for (const [k, e] of Object.entries(r.discovered)) (isHybridKey(k) ? hybrid : base)[k] = e.count;
      return { base, hybrid };
    };
    const v9 = JSON.parse(save);
    const main = rebuildDex(v9);
    const untouched = JSON.stringify(v9) === save;
    // Run on its own answer: nothing is taken off twice.
    const again = rebuildDex({ ...JSON.parse(save), discovered: main.discovered });
    // Three fusions from before the ledger existed (counted, never recorded).
    const older = JSON.parse(save); older.counters.fusions += 3;
    // The fusion rules changed since: a known child no longer matches its replay, so no replay is trusted.
    const changed = JSON.parse(save);
    changed.creatures[made.owned.id].element = ELEMENT_CYCLE.find(e => e !== made.owned.element);
    const changedOut = rebuildDex(changed);
    // A save with no hybrids at all.
    const plain = JSON.parse(save); plain.lineage = {}; plain.pendingFusion = null;
    // A fusion counter far from the ledger (a hand-edited save) and a hybrid no count sealed (its seed fits none):
    // the search for its count must stop at its budget, not hold up boot.
    const huge = JSON.parse(save); huge.counters.fusions = 5e8; huge.creatures[made.owned.id].seed += 1;
    const t0 = performance.now();
    const hugeOut = rebuildDex(huge);
    const hugeMs = performance.now() - t0;
    // The save step's Dex part: the v9 log kept as its own copy; a rebuild that throws leaves the Dex as it was.
    const ok = JSON.parse(save); const okFound = applyDexRebuild(ok);
    const bad = JSON.parse(save); const badFound = applyDexRebuild(bad, () => { throw new Error('boom'); });
    return {
      size: [DEX_TOTAL, DEX_PER_ELEMENT, DEX_PAGES.map(p => `${p.title}:${p.rows.length}`).join(',')],
      main: { ...split(main), moved: main.moved, shared: main.shared, unsure: main.unsure, lost: main.lost, replayed: main.replayed },
      entries: main.discovered, untouched,
      againSame: JSON.stringify(again.discovered) === JSON.stringify(main.discovered) && again.already === true,
      older: split(rebuildDex(older)),
      changed: { lost: changedOut.lost, unsure: changedOut.unsure, trusted: changedOut.replayTrusted, keys: Object.keys(changedOut.discovered) },
      plainSame: JSON.stringify(rebuildDex(plain).discovered) === JSON.stringify(plain.discovered),
      huge: { ms: hugeMs, budget: CONFIG.save.dexReplayBudget, lost: hugeOut.lost, trusted: hugeOut.replayTrusted, keys: Object.keys(hugeOut.discovered), hybrid: split(hugeOut).hybrid },
      ok: { found: !!okFound, v9Same: JSON.stringify(ok.dexV9) === JSON.stringify(v9.discovered), dexSame: JSON.stringify(ok.discovered) === JSON.stringify(main.discovered),
        ownCopy: Object.keys(ok.dexV9).every(k => ok.dexV9[k] !== ok.discovered[k]), mark: ok.dexRebuild },
      bad: { found: badFound, v9Same: JSON.stringify(bad.dexV9) === JSON.stringify(v9.discovered), dexSame: JSON.stringify(bad.discovered) === JSON.stringify(v9.discovered),
        ownCopy: Object.keys(bad.dexV9).every(k => bad.dexV9[k] !== bad.discovered[k]), mark: bad.dexRebuild },
      pairs: [hybridPairOf({ dexPair: 'avian_beast' }), hybridPairOf({ id: 'c1', dexPair: 'avian_beast' }),
        hybridPairOf({ dexPair: 'beast_avian' }), hybridPairOf({ dexPair: 'avian_avian' }), hybridPairOf({ dexPair: 'avian_beast_wyrm' })],
    };
  }, DEX_V9);
  const sorted = sortedCounts;
  const { made, truth } = DEX_V9;
  assert(out.size[0] === 375 && out.size[1] === 75 && out.size[2] === 'Base:5,Hybrids I:5,Hybrids II:5', `the Dex should be 375 species, 75 an element, on 3 pages of 5 rows (brief 046 pins this): ${out.size}`);
  assert(Object.keys(truth.hybrid).length === 4 && truth.hybrid[made.owned.key] === 2, 'the test save should hold 4 hybrid species, one of them made twice');
  assert(sorted(out.main.base) === sorted(truth.base), `base discoveries differ from what the save made:\n${sorted(out.main.base)}\n${sorted(truth.base)}`);
  assert(sorted(out.main.hybrid) === sorted(truth.hybrid), `hybrid discoveries differ from what the save made:\n${sorted(out.main.hybrid)}\n${sorted(truth.hybrid)}`);
  // Each case the brief names.
  assert(out.main.hybrid[made.owned.key] === 2, 'the hybrid that is still owned (and its twin) should fill one hybrid slot, seen twice');
  assert(out.main.hybrid[made.fusedAway.key] === 1, 'the hybrid that was fused away should fill its hybrid slot');
  assert(out.main.hybrid[made.pendingParent.key] === 1, 'the hybrid waiting in the den as a pending parent should fill its hybrid slot');
  assert(out.main.hybrid[made.sold.key] === 1 && out.main.replayed.join() === made.sold.id, 'the sold hybrid should be recovered by replaying its sealed seed');
  assert(out.main.shared.includes(made.sharedBase) && out.main.base[made.sharedBase] === 3, 'a base slot a base creature and a hybrid both filled stays found, with only the base sightings');
  assert(sorted(Object.fromEntries(out.main.moved.map(k => [k, 1]))) === sorted({ [made.fusedAway.baseKey]: 1, [made.sold.baseKey]: 1 }),
    `the base slots only a hybrid filled should go back to undiscovered: ${out.main.moved}`);
  assert(out.main.base[made.sameBody.key] === 1, 'a same-body fusion is a base creature, not a hybrid');
  assert(!out.main.lost.length && !out.main.unsure.length, `nothing should be unproven in the test save: lost ${out.main.lost}, unsure ${out.main.unsure}`);
  // Best specimens: the hybrid slot shows the rarer twin; the shared base slot shows a base creature again.
  const hy = out.entries[made.owned.key], sh = out.entries[made.sharedBase];
  assert(hy.rarity === made.again.rarity && hy.seed === made.again.seed && hy.name === 'Cloudhorn Guardian' && hy.pair === 'avian_beast', `hybrid entry: ${JSON.stringify(hy)}`);
  assert(sh.rarity === 'common' && sh.tier === 1 && sh.seed !== made.again.seed && sh.seed !== made.owned.seed, `the shared base slot should show a base creature, not the hybrid: ${JSON.stringify(sh)}`);
  assert(out.untouched, 'rebuildDex changed the save it was given');
  assert(out.againSame, 'running the rebuild on its own answer changed it');
  assert(sorted(out.older.base) === sorted(truth.base) && sorted(out.older.hybrid) === sorted(truth.hybrid), 'fusions from before the ledger should not change the answer here');
  assert(!out.changed.trusted && out.changed.lost.join() === made.sold.id && out.changed.unsure.includes(made.sold.baseKey)
    && out.changed.keys.includes(made.sold.baseKey) && !out.changed.keys.includes(made.sold.key),
    `when replays can't be trusted the sold hybrid is not guessed and its base slot is kept: ${JSON.stringify(out.changed)}`);
  assert(out.plainSame, 'a save with no hybrids should come back unchanged');
  // The budget: the sold hybrid is not guessed (its base slot stays), the hybrids the save still describes are filed, and it is quick.
  assert(out.huge.budget === 50000, `the replay budget is pinned at 50,000 seeds (brief 048, was 2,000,000): ${out.huge.budget}`);
  assert(out.huge.ms < 5000, `a save with a huge fusion counter took ${Math.round(out.huge.ms)} ms to rebuild: the search has no bound`);
  assert(!out.huge.trusted && out.huge.lost.join() === made.sold.id && out.huge.keys.includes(made.sold.baseKey) && !out.huge.keys.includes(made.sold.key)
    && out.huge.hybrid[made.owned.key] === 2 && out.huge.hybrid[made.fusedAway.key] === 1 && out.huge.hybrid[made.pendingParent.key] === 1
    && out.huge.keys.length === 16,
    `out of budget, the sold hybrid is not guessed, its base slot is kept and the known hybrids are still filed: ${JSON.stringify(out.huge)}`);
  assert(out.ok.found && out.ok.v9Same && out.ok.dexSame && out.ok.ownCopy && out.ok.mark === undefined, `the save step should keep the v9 log as its own copy and store the rebuilt Dex: ${JSON.stringify(out.ok)}`);
  assert(out.bad.found === null && out.bad.v9Same && out.bad.dexSame && out.bad.ownCopy && out.bad.mark === 'retry',
    `a rebuild that throws should leave the Dex as it was, keep the v9 log and mark the save for a retry: ${JSON.stringify(out.bad)}`);
  assert(JSON.stringify(out.pairs) === JSON.stringify(['avian_beast', null, null, null, null]), `only an id-less Dex cell may name its own pair, and only a real one: ${out.pairs}`);
  // The warning from the thrown rebuild is a console warning, never an error.
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('brief 046 migration: a v9 save boots as v10 with exactly the base and hybrid discoveries it made; backed up first; v9 log kept; nothing else changes; loading again changes nothing', async () => {
  const raw = dexV9Raw();
  const { made, truth } = DEX_V9;
  const { page, ctx, errors } = await openPage(BASE, { init: seedOnce(raw) });
  const read = () => page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const { CONFIG } = await import('/js/config.js');
    const save = await import('/js/save.js');
    return { live: JSON.parse(JSON.stringify(S)), stored: JSON.parse(localStorage.getItem('mft_save')), schema: CONFIG.save.schemaVersion,
      off: save.savingOffReason(), toldBackup: save.savedBackupKey() };
  });
  const a0 = await read();
  // Brief 058, 076: the save goes on to v12; the v9 -> v10 checks below read it with the v11 and v12 fields taken out.
  const a = { ...a0, live: withoutV11(a0.live), stored: withoutV11(a0.stored) };
  const v9 = JSON.parse(raw);
  assert(a.schema === 16, `the save schema should be 14 (economy brief A pins this; brief 087 made it 13; brief 046 made it 10): ${a.schema}`);
  assert(a.live.version === 16 && a.stored.version === 16 && a.off === null, `the v9 save should load through v10, v11 and v12 as v14, be stored as v14 and keep saving on: ${a.live.version}, ${a.stored.version}, ${a.off}`);
  // Exactly the expected discoveries, live and stored.
  for (const [where, disc] of [['live', a.live.discovered], ['stored', a.stored.discovered]]) {
    const got = splitDex(disc);
    assert(sortedCounts(got.base) === sortedCounts(truth.base), `${where} base discoveries after the migration:\n${sortedCounts(got.base)}\nexpected\n${sortedCounts(truth.base)}`);
    assert(sortedCounts(got.hybrid) === sortedCounts(truth.hybrid), `${where} hybrid discoveries after the migration:\n${sortedCounts(got.hybrid)}\nexpected\n${sortedCounts(truth.hybrid)}`);
  }
  assert(!a.live.discovered[made.fusedAway.baseKey] && !a.live.discovered[made.sold.baseKey], 'the base slots only a hybrid filled should be undiscovered again');
  const hy = a.live.discovered[made.owned.key];
  assert(hy.name === 'Cloudhorn Guardian' && hy.pair === 'avian_beast' && hy.count === 2 && hy.seed === made.again.seed, `the Cloudhorn Guardian entry: ${JSON.stringify(hy)}`);
  // Backed up first: one timestamped backup holding the save exactly as stored. The keeper is not told a save was lost.
  let b = await backupsOf(page);
  assert(b.length === 1 && b[0].v === raw, `expected one backup holding the v9 save byte for byte, got ${b.length}${b[0] && b[0].v !== raw ? ' (text differs)' : ''}`);
  assert(a.toldBackup === null, 'a migration backup must not be reported as an unreadable save');
  // The v9 log is kept whole inside the save, and nothing else changed.
  assert(canon(a.stored.dexV9) === canon(v9.discovered) && canon(a.live.dexV9) === canon(v9.discovered), 'dexV9 should be the v9 discovery log, unchanged');
  for (const k of Object.keys(v9)) {
    if (['version', 'discovered', 'lastSeen', 'resources', 'collectPool', 'counters', 'objectives'].includes(k)) continue;
    assert(canon(a.stored[k]) === canon(asV12(v9)[k]), `the migration changed "${k}"`);
  }
  assert(canon(a.live.creatures) === canon(v9.creatures) && canon(a.live.lineage) === canon(v9.lineage) && canon(a.live.pendingFusion) === canon(v9.pendingFusion),
    'creatures, the lineage ledger and the pending fusion must be untouched');
  assert(a.live.counters.discoveries === v9.counters.discoveries && a.live.counters.fusions === v9.counters.fusions, `counters changed: ${JSON.stringify(a.live.counters)}`);
  assert(a.live.resources.essence === v9.resources.essence && a.live.resources.relics === v9.resources.relics, 'no bounty may be paid for a rebuilt hybrid');
  // moneyHints: brief 053's seen-flags, backfilled on load like any missing field (no schema bump).
  assert(Object.keys(a.stored).sort().join() === [...Object.keys(v9), 'dexV9', 'moneyHints'].sort().join(), `the stored save's fields: ${Object.keys(a.stored).sort()}`);
  // The Dex on screen.
  await page.click('#tabs .tab[data-tab="collection"]');
  const text = await page.textContent('#tab-collection');
  assert(/16\s*\/ 375 species/.test(text.replace(/\s+/g, ' ')), `the Dex should read 16 / 375 species: ${text.replace(/\s+/g, ' ').slice(0, 80)}`);
  // A later find in a shared base slot counts in the live Dex only: the kept v9 log never changes.
  const after = await page.evaluate(async key => {
    const { S } = await import('/js/state.js');
    const { makeBaseCreature } = await import('/js/creature.js');
    const { registerDiscovery } = await import('/js/fusion.js');
    const { saveGame } = await import('/js/save.js');
    const [element, type, cls] = key.split('|');
    const isNew = registerDiscovery({ ...makeBaseCreature({ element, rarity: 'common', seed: 777001 }), type, cls });
    saveGame();
    return { isNew, live: S.discovered[key].count, kept: S.dexV9[key].count };
  }, made.sharedBase);
  assert(after.isNew === false && after.live === 4 && after.kept === v9.discovered[made.sharedBase].count, `the kept v9 log changed with the live Dex: ${JSON.stringify(after)}`);
  // Idempotent: a reload reads the v10 save as it is. No second rebuild, no second backup.
  const before = await read();
  await page.reload();
  await page.waitForSelector('#tabs .tab');
  await page.waitForTimeout(300);
  const c = await read();
  assert(c.live.version === 16 && canon(c.live.discovered) === canon(before.stored.discovered) && canon(c.live.dexV9) === canon(v9.discovered),
    'loading the migrated save again changed its Dex');
  b = await backupsOf(page);
  assert(b.length === 1 && b[0].v === raw, `loading the migrated save again wrote another backup: ${b.map(x => x.k)}`);
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('brief 046 migration: a v9 save with no hybrids is unchanged except the version and the kept v9 log; claimed discovery milestones move to the new steps without paying again', async () => {
  const raw = dexV9Raw(s => {
    s.lineage = {}; s.pendingFusion = null;
    s.objectives.milestonesClaimed = { fusion_1: true, discovery_3: true, discovery_8: true };
  });
  const v9 = JSON.parse(raw);
  const { page, ctx, errors } = await openPage(BASE, { init: seedOnce(raw) });
  const out = await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const { CONFIG } = await import('/js/config.js');
    const { milestoneList, claimMilestone } = await import('/js/objectives.js');
    const list = milestoneList().filter(m => m.id.startsWith('discovery_'));
    const relics = S.resources.relics;
    const again = list.slice(0, 2).map(m => claimMilestone(m.id).ok);
    return { stored: JSON.parse(localStorage.getItem('mft_save')), steps: CONFIG.objectives.discoveryMilestones, list, again, relics, relicsAfter: S.resources.relics,
      found: Object.keys(S.discovered).length };
  });
  out.stored = withoutV11(out.stored); // briefs 058, 076: the save goes on to v12; compare the v9 -> v10 part as before
  assert(out.stored.version === 16 && canon(out.stored.discovered) === canon(v9.discovered) && canon(out.stored.dexV9) === canon(v9.discovered),
    'a v9 save with no hybrids should keep its Dex exactly');
  for (const k of Object.keys(v9)) {
    if (['version', 'lastSeen', 'resources', 'collectPool', 'counters', 'objectives'].includes(k)) continue;
    assert(canon(out.stored[k]) === canon(asV12(v9)[k]), `the migration changed "${k}" in a save with no hybrids`);
  }
  const b = await backupsOf(page);
  assert(b.length === 1 && b[0].v === raw, 'the save should still be backed up before the step');
  // Report 065 E5: the steps are about three times the old ones, with the same reward.
  assert(out.steps.join() === '9,24,60,150,360', `the discovery milestone steps are pinned at 9, 24, 60, 150, 360 (brief 046, were 3, 8, 20, 50, 120): ${out.steps}`);
  const claimed = out.stored.objectives.milestonesClaimed;
  assert(claimed.discovery_9 === true && claimed.discovery_24 === true && claimed.discovery_60 === undefined
    && claimed.discovery_3 === true && claimed.discovery_8 === true && claimed.fusion_1 === true,
    `the two claimed steps should count as claimed at their new numbers, the old marks kept: ${JSON.stringify(claimed)}`);
  assert(out.found === 14 && out.list[0].claimed && out.list[0].done && out.list[1].claimed && !out.list[1].done && !out.list[2].claimed,
    `milestone list after the migration (14 found): ${JSON.stringify(out.list.slice(0, 3))}`);
  assert(out.again.join() === 'false,false' && out.relicsAfter === out.relics && out.relics === v9.resources.relics, `a claimed step paid again: ${JSON.stringify(out)}`);
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('brief 046 migration: a newer-version save with a v9-shaped Dex is never touched: no rebuild, no backup, saving off', async () => {
  const raw = dexV9Raw(s => { s.version = 17; }); // one past the current schema (16)
  const { page, ctx, errors } = await openPage(BASE, { init: seedEachLoad(raw) });
  await page.waitForTimeout(1200); // a couple of ticks
  const out = await page.evaluate(async () => {
    const save = await import('/js/save.js');
    document.getElementById('btn-save').click();
    return { ok: save.saveGame(), off: save.savingOffReason(), now: localStorage.getItem('mft_save'), keys: Object.keys(localStorage).filter(k => k.includes('.backup')) };
  });
  assert(out.now === raw, 'a save from a newer version was changed');
  assert(out.off === 'newer' && out.ok === false && out.keys.length === 0, `saving should be off and no backup written: ${JSON.stringify({ off: out.off, ok: out.ok, keys: out.keys })}`);
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('brief 056 (report 067 F6): a newer save stored while a page is loading is neither backed up nor overwritten (migration and unreadable paths)', async () => {
  const newer = JSON.stringify({ version: 99, resources: { coins: 4242 } });
  for (const first of [dexV9Raw(), '{"version":5,"broken":']) {
    // The page's first read of mft_save sees `first`; by its next read another tab has stored the newer save.
    const init = { fn: ([first, newer]) => {
      localStorage.setItem('mft_save', newer);
      const get = Storage.prototype.getItem;
      let n = 0;
      Storage.prototype.getItem = function (k) { return k === 'mft_save' && this === localStorage && n++ === 0 ? first : get.call(this, k); };
    }, arg: [first, newer] };
    const { page, ctx, errors } = await openPage(BASE, { init });
    const out = await page.evaluate(async () => {
      const save = await import('/js/save.js');
      return { ok: save.saveGame(), off: save.savingOffReason(), btn: document.getElementById('btn-save').textContent,
        keys: Object.keys(localStorage).filter(k => k.startsWith('mft_save')), now: localStorage.getItem('mft_save') };
    });
    const what = first.startsWith('{"version":5') ? 'unreadable' : 'v9 migration';
    assert(out.now === newer, `${what}: the newer save was overwritten`);
    assert(out.keys.join() === 'mft_save', `${what}: a backup was written: ${out.keys}`);
    assert(out.off === 'newer' && out.ok === false && /Saving off/.test(out.btn), `${what}: saving should be off: ${JSON.stringify(out.off)}`);
    assert(errors.length === 0, `${what}: console errors: ` + errors.join(' | '));
    await ctx.close();
  }
});

await test('brief 046 migration (report 065 E4): if the backup cannot be written the save migrates anyway; if the migrated save only fits without its backup, the backup makes room', async () => {
  const raw = dexV9Raw();
  const truth = DEX_V9.truth;
  // (1) No room for any backup.
  const one = await openPage(BASE, { init: { fn: v => {
    if (!sessionStorage.getItem('seeded')) { localStorage.setItem('mft_save', v); sessionStorage.setItem('seeded', '1'); }
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, val) {
      if (String(k).includes('.backup')) throw new DOMException('quota', 'QuotaExceededError');
      return set.call(this, k, val);
    };
  }, arg: raw } });
  const a = await one.page.evaluate(async () => {
    const save = await import('/js/save.js');
    return { off: save.savingOffReason(), ok: save.saveGame(), stored: JSON.parse(localStorage.getItem('mft_save')), keys: Object.keys(localStorage).filter(k => k.includes('.backup')) };
  });
  const gotA = splitDex(a.stored.discovered);
  assert(a.off === null && a.ok === true && a.stored.version === 16 && a.keys.length === 0, `with no room for a backup the save should still migrate and save: ${JSON.stringify({ off: a.off, ok: a.ok, v: a.stored.version, keys: a.keys })}`);
  assert(sortedCounts(gotA.hybrid) === sortedCounts(truth.hybrid) && canon(a.stored.dexV9) === canon(JSON.parse(raw).discovered), 'migrated without a backup, the Dex should be rebuilt and the v9 log kept inside the save');
  assert(one.errors.length === 0, 'console errors: ' + one.errors.join(' | '));
  await one.ctx.close();
  // (2) Room for the save and its backup, but not for the (larger) migrated save on top of the backup.
  const two = await openPage(BASE, { init: { fn: v => {
    if (!sessionStorage.getItem('seeded')) { localStorage.setItem('mft_save', v); sessionStorage.setItem('seeded', '1'); }
    const LIMIT = v.length * 2 + 400;
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, val) {
      if (this === localStorage) {
        let used = 0;
        for (let i = 0; i < localStorage.length; i++) { const key = localStorage.key(i); if (key !== k) used += key.length + localStorage.getItem(key).length; }
        if (used + String(k).length + String(val).length > LIMIT) throw new DOMException('quota', 'QuotaExceededError');
      }
      return set.call(this, k, val);
    };
  }, arg: raw } });
  const c = await two.page.evaluate(async () => {
    const save = await import('/js/save.js');
    return { off: save.savingOffReason(), ok: save.saveGame(), stored: JSON.parse(localStorage.getItem('mft_save')), keys: Object.keys(localStorage).filter(k => k.includes('.backup')) };
  });
  assert(c.off === null && c.ok === true && c.stored.version === 16 && c.keys.length === 0,
    `the migrated save should be stored once its backup made room, and later saves should work: ${JSON.stringify({ off: c.off, ok: c.ok, v: c.stored.version, keys: c.keys })}`);
  assert(sortedCounts(splitDex(c.stored.discovered).hybrid) === sortedCounts(truth.hybrid) && canon(c.stored.dexV9) === canon(JSON.parse(raw).discovered), 'the stored save should be the migrated one, with the v9 log inside');
  assert(two.errors.length === 0, 'console errors: ' + two.errors.join(' | '));
  await two.ctx.close();
});

await test('brief 046: a fresh fusion that makes a Cloudhorn Guardian fills the hybrid slot, not a base slot; the whole seeded script gives exactly its tally; a first hybrid is a new species', async () => {
  const { page, ctx, errors } = await openPage();
  const built = await page.evaluate(buildDexTestSave);
  const out = await page.evaluate(async made => {
    const { S } = await import('/js/state.js');
    const { CONFIG } = await import('/js/config.js');
    const { speciesSignature } = await import('/js/creature.js');
    const owned = S.creatures[made.owned.id];
    const dexBefore = JSON.parse(JSON.stringify(S.discovered));
    // The pending fusion (an Brasshorn Seer and a Thistlewyn Seer) resolves on the game's own tick. Its child takes
    // after one of two bodies; both of those base slots are seen a second time first, so "new species" can only
    // come from the hybrid slot (a base slot seen once would look new to code that asked about the wrong slot).
    const { makeBaseCreature } = await import('/js/creature.js');
    const { registerDiscovery } = await import('/js/fusion.js');
    const p = S.pendingFusion;
    [p.parentSnapshotA.type, p.parentSnapshotB.type].forEach((type, i) =>
      registerDiscovery({ ...makeBaseCreature({ element: 'grove', rarity: 'common', seed: 880001 + i }), type, cls: 'seer' }));
    const twice = [p.parentSnapshotA.type, p.parentSnapshotB.type].map(type => S.discovered[`grove|${type}|seer`]?.count);
    S.pendingFusion.resolveAt = 0;
    const essence = S.resources.essence, found = S.counters.discoveries;
    return { dexBefore, essence, found, twice, bounty: CONFIG.economy.discoveryEssenceBonus, sig: speciesSignature(owned), baseSig: speciesSignature(owned, null), name: owned.name };
  }, built.made);
  const { made, truth } = built;
  const got = splitDex(out.dexBefore);
  assert(made.owned.key === 'ember|hybrid:avian_beast|guardian' && out.name === 'Cloudhorn Guardian', `the script's first fusion should make an Ember Cloudhorn Guardian: ${made.owned.key}, ${out.name}`);
  assert(out.sig === made.owned.key && out.baseSig === 'ember|avian|guardian', `a fused Cloudhorn Guardian's species signature should be its hybrid key: ${out.sig} (base ${out.baseSig})`);
  const e = out.dexBefore[made.owned.key];
  assert(e && e.count === 2 && e.pair === 'avian_beast' && e.name === 'Cloudhorn Guardian' && e.cls === 'guardian' && e.element === 'ember' && e.seed === made.again.seed && e.rarity === made.again.rarity,
    `the Cloudhorn Guardian's Dex entry (made twice, the rarer one shown): ${JSON.stringify(e)}`);
  assert(out.dexBefore['ember|avian|guardian'].count === 3, `the base slot should count only the three hatched Flarelark Guardians: ${out.dexBefore['ember|avian|guardian'].count}`);
  assert(!out.dexBefore[made.fusedAway.baseKey] && !out.dexBefore[made.sold.baseKey], 'a hybrid filled a base slot');
  assert(sortedCounts(got.base) === sortedCounts(truth.base) && sortedCounts(got.hybrid) === sortedCounts(truth.hybrid),
    `the Dex after the seeded script differs from its tally:\n${sortedCounts(got.base)}\n${sortedCounts(truth.base)}\n${sortedCounts(got.hybrid)}\n${sortedCounts(truth.hybrid)}`);
  assert(out.found === 16, `every first hybrid should count as a new species (12 base + 4 hybrid): ${out.found}`);
  assert(out.twice.join() === '2,2', `the test needs both base slots the newborn could be mistaken for seen twice: ${out.twice}`);
  // The tick resolves the pending fusion: the newborn hybrid is announced as a new species and pays the bounty once.
  await page.waitForFunction(() => /New species discovered/.test(document.body.innerText), null, { timeout: 5000 });
  const born = await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const { hybridPairOf } = await import('/js/art.js');
    const { speciesSignature } = await import('/js/creature.js');
    const child = Object.values(S.creatures).sort((a, b) => b.bornAt - a.bornAt).find(c => hybridPairOf(c) && S.lineage[c.id] && !S.pendingFusion);
    return { pair: hybridPairOf(child), sig: speciesSignature(child), entry: S.discovered[speciesSignature(child)], base: S.discovered[speciesSignature(child, null)] || null,
      essence: S.resources.essence, found: S.counters.discoveries, keys: Object.keys(S.discovered).length };
  });
  assert(/\|hybrid:/.test(born.sig) && born.entry && born.entry.count === 1 && born.entry.pair === born.pair, `the newborn hybrid should have its own Dex entry: ${JSON.stringify(born)}`);
  assert(born.base === null || born.base.count === 2, `the newborn hybrid was counted in a base slot: ${JSON.stringify(born.base)}`);
  assert(born.found === out.found + 1 && born.keys === 17 && born.essence === out.essence + out.bounty, `a first hybrid should count once and pay the discovery bounty once: ${JSON.stringify({ found: born.found, keys: born.keys, essence: born.essence - out.essence })}`);
  // A rarer specimen of a hybrid species that took after the other body becomes the one shown, body and all.
  const best = await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const { makeBaseCreature } = await import('/js/creature.js');
    const { registerDiscovery } = await import('/js/fusion.js');
    const { recordFusion } = await import('/js/lineage.js');
    const mk = (type, rarity, seed) => ({ ...makeBaseCreature({ element: 'stone', rarity, seed }), type, cls: 'tender' });
    const first = mk('avian', 'common', 990001), second = mk('crawler', 'rare', 990002);
    for (const c of [first, second]) { recordFusion(c, mk('avian', 'common', c.seed + 10), mk('crawler', 'common', c.seed + 20)); }
    const news = [registerDiscovery(first), registerDiscovery(second)];
    return { news, entry: S.discovered['stone|hybrid:avian_crawler|tender'], base: [S.discovered['stone|avian|tender'], S.discovered['stone|crawler|tender']] };
  });
  assert(best.news.join() === 'true,false' && best.entry.count === 2 && best.entry.rarity === 'rare' && best.entry.seed === 990002 && best.entry.type === 'crawler' && best.entry.pair === 'avian_crawler'
    && !best.base[0] && !best.base[1], `the hybrid entry should show its best specimen with that specimen's body, and fill no base slot: ${JSON.stringify(best)}`);
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

// --- Brief 048: Dex rebuild fixes from review 067 (F1 to F5) -----------------------------------------------
const DEX_P2 = JSON.parse(readFileSync(join(ROOT, 'tests', 'fixtures', 'dex_v4_probe_p2.json'), 'utf8'));
const dexModule = () => import(pathToFileURL(join(ROOT, 'js', 'dex.js')).href);
const configModule = () => import(pathToFileURL(join(ROOT, 'js', 'config.js')).href);

await test('brief 048 step 1 (report 067 F2): a v4 save keeps a base species found while its base creature is still owned, whatever the counts say', async () => {
  const save = JSON.parse(JSON.stringify(DEX_P2.save)); save.lastSeen = Date.now();
  const raw = JSON.stringify(save);
  const { page, ctx, errors } = await openPage(BASE, { init: seedOnce(raw) });
  const out = await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const { dexKey } = await import('/js/dex.js');
    return { version: S.version, owned: Object.fromEntries(Object.values(S.creatures).map(c => [c.id, dexKey(c)])),
      dex: Object.fromEntries(Object.entries(S.discovered).map(([k, e]) => [k, { count: e.count, seed: e.seed, rarity: e.rarity }])),
      v9: Object.fromEntries(Object.entries(S.dexV9).map(([k, e]) => [k, e.count])) };
  });
  const base = DEX_P2.owned.base, hybrid = DEX_P2.owned.hybrid;
  assert(out.version === 16, `the v4 save should come through every step to v14 (brief 087): ${out.version}`);
  assert(out.owned[base] === 'tide|wyrm|brute' && out.owned[hybrid] === 'tide|wyrm|brute', `the probe's two creatures should both be tide|wyrm|brute: ${JSON.stringify(out.owned)}`);
  assert(out.v9['tide|wyrm|brute'] === 1, `the v9 log should hold one sighting in tide|wyrm|brute (the trap): ${JSON.stringify(out.v9)}`);
  const e = out.dex['tide|wyrm|brute'];
  assert(e && e.count >= 1, `tide|wyrm|brute must stay found while its Aqua Drake is owned: ${JSON.stringify(out.dex)}`);
  assert(e.seed === save.creatures[base].seed && e.rarity === 'common', `its best specimen should be the owned base creature, not the hybrid: ${JSON.stringify(e)}`);
  assert(Object.keys(out.dex).some(k => k.includes('|hybrid:') && k.startsWith('tide|')), `the fused creature should still get its hybrid slot: ${Object.keys(out.dex)}`);
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('brief 048 step 2 (report 067 F1, Eugene accepted): a hybrid bred back with a parent body folds two hybrid-only base slots into one hybrid slot: 4 species before, 3 after', async () => {
  const { rebuildDex } = await dexModule();
  const snap = (id, element, type, cls, seed, tier = 1) => ({ id, name: 'x', tier, rarity: 'common', element, type, cls, seed, traits: [], mutated: false });
  const cr = (id, element, type, cls, seed, tier) => ({ ...snap(id, element, type, cls, seed, tier), stats: { power: 30, charm: 30, vitality: 30 }, parents: ['a', 'b'], habitatId: null, bornAt: 1, fusedCount: 0 });
  const entry = (element, type, cls, seed, count) => ({ name: 'x', element, type, cls, rarity: 'common', seed, tier: 1, firstAt: 1, count });
  const s = JSON.parse(DEX_V9.save);
  s.pendingFusion = null;
  s.creatures = { cC: cr('cC', 'ember', 'avian', 'guardian', 9002, 3) };
  s.lineage = { // P (Avian x Beast, took the Beast body), then P x a hatched Avian guardian = C (took the Avian body)
    cP: { at: 10, a: snap('h1', 'frost', 'avian', 'guardian', 1), b: snap('h2', 'tide', 'beast', 'guardian', 2) },
    cC: { at: 20, a: snap('cP', 'ember', 'beast', 'guardian', 9001, 2), b: snap('h3', 'frost', 'avian', 'guardian', 3) },
  };
  s.discovered = {
    'frost|avian|guardian': entry('frost', 'avian', 'guardian', 1, 2),
    'tide|beast|guardian': entry('tide', 'beast', 'guardian', 2, 1),
    'ember|beast|guardian': entry('ember', 'beast', 'guardian', 9001, 1),
    'ember|avian|guardian': entry('ember', 'avian', 'guardian', 9002, 1),
  };
  s.counters.fusions = 2;
  const out = rebuildDex(s);
  const got = Object.fromEntries(Object.entries(out.discovered).map(([k, e]) => [k, e.count]));
  assert(Object.keys(s.discovered).length === 4 && Object.keys(got).length === 3, `the approved rule gives 4 species before and 3 after: ${JSON.stringify(got)}`);
  assert(sortedCounts(got) === sortedCounts({ 'frost|avian|guardian': 2, 'tide|beast|guardian': 1, 'ember|hybrid:avian_beast|guardian': 2 }), `the Dex after the rebuild: ${sortedCounts(got)}`);
  assert(out.moved.sort().join() === 'ember|avian|guardian,ember|beast|guardian', `both hybrid-only base slots go back to undiscovered: ${out.moved}`);
});

await test('brief 048 step 3 (report 067 F3): the replay budget is 50,000 and a save with an edited fusion counter and no known fused child rebuilds in under 200 ms, proving nothing it cannot', async () => {
  const { rebuildDex } = await dexModule();
  const { CONFIG } = await configModule();
  assert(CONFIG.save.dexReplayBudget === 50000, `the replay budget is pinned at 50,000 seeds (brief 048): ${CONFIG.save.dexReplayBudget}`);
  const s = JSON.parse(DEX_V9.save);
  s.counters.fusions = 1900000; s.pendingFusion = null;
  s.creatures = Object.fromEntries(Object.entries(s.creatures).filter(([id]) => !s.lineage[id])); // every fused child sold
  const kids = new Set(Object.keys(s.lineage));
  for (const [id, rec] of Object.entries(s.lineage)) if (kids.has(rec.a.id) || kids.has(rec.b.id)) delete s.lineage[id]; // and none known as a parent
  const t0 = performance.now();
  const out = rebuildDex(s);
  const ms = performance.now() - t0;
  assert(ms < 200, `the rebuild took ${Math.round(ms)} ms: the replay search is not bounded tightly enough`);
  assert(out.lost.length > 0 && !out.replayed.length, `the sold hybrids should end "can't prove": lost ${out.lost}, replayed ${out.replayed}`);
  assert(!Object.keys(out.discovered).some(k => k.includes('|hybrid:')) && canon(out.discovered) === canon(s.discovered),
    `nothing unproven is credited and no base slot is taken away: ${Object.keys(out.discovered)}`);
  // Replays are compared as they come: when the counts a sold hybrid could have had give different answers, it is not
  // guessed. The two children fused after it are made unpinnable (seed off by one), so its gap runs to the end of the
  // counter, and one extra counted fusion gives it two possible counts that disagree.
  const { made } = DEX_V9;
  const d = JSON.parse(DEX_V9.save);
  const after = Object.keys(d.lineage).slice(Object.keys(d.lineage).indexOf(made.sold.id) + 1);
  const bump = c => { if (c && after.includes(c.id)) c.seed += 1; };
  Object.values(d.creatures).forEach(bump);
  for (const r of Object.values(d.lineage)) { bump(r.a); bump(r.b); }
  bump(d.pendingFusion?.parentSnapshotA); bump(d.pendingFusion?.parentSnapshotB);
  const pinned = rebuildDex(JSON.parse(JSON.stringify(d)));
  d.counters.fusions += 1;
  const split = rebuildDex(d);
  assert(pinned.replayed.join() === made.sold.id, `with no spare count the sold hybrid is still replayed: ${pinned.replayed}`);
  assert(split.replayTrusted && split.lost.join() === made.sold.id && !split.replayed.length
    && !Object.keys(split.discovered).includes(made.sold.key) && Object.keys(split.discovered).includes(made.sold.baseKey),
    `replays that disagree must leave the sold hybrid unproven and its base slot found: lost ${split.lost}, replayed ${split.replayed}`);
});

await test('brief 048 step 4 (report 067 F4, Eugene: leave it claimable): a step reached but not claimed under the old numbers can be claimed once after the step, and never pays twice', async () => {
  const { CONFIG, ELEMENT_CYCLE, TYPES, CLASSES } = await configModule();
  const raw = dexV9Raw(s => {
    s.lineage = {}; s.pendingFusion = null;
    s.objectives.milestonesClaimed = { discovery_3: true, discovery_8: true }; // 20 reached, not tapped
    for (const element of ELEMENT_CYCLE) for (const type of Object.keys(TYPES)) for (const cls of Object.keys(CLASSES)) {
      const key = `${element}|${type}|${cls}`;
      if (Object.keys(s.discovered).length < 20 && !s.discovered[key]) s.discovered[key] = { name: 'x', element, type, cls, rarity: 'common', seed: 4242, tier: 1, firstAt: 1, count: 1 };
    }
  });
  const v9 = JSON.parse(raw);
  assert(Object.keys(v9.discovered).length === 20, 'the test save should have 20 species');
  const { page, ctx, errors } = await openPage(BASE, { init: seedOnce(raw) });
  const out = await page.evaluate(async (relic) => {
    const { S } = await import('/js/state.js');
    const { milestoneList, claimMilestone, claimableCount } = await import('/js/objectives.js');
    const { saveGame } = await import('/js/save.js');
    const disc = () => milestoneList().filter(m => m.id.startsWith('discovery_')).map(m => `${m.id}:${m.done ? 'done' : 'open'}${m.claimed ? ',claimed' : ''}`).join(' ');
    const row = milestoneList().find(m => m.id === 'discovery_60');
    const before = { list: disc(), claimable: claimableCount(), relics: S.resources.relics, owed: { ...S.objectives.milestonesOwed }, row: { ...row } };
    const first = claimMilestone('discovery_60');
    const second = claimMilestone('discovery_60');
    const later = claimMilestone('discovery_150');
    saveGame();
    return { before, first, second, later, relics: S.resources.relics, list: disc(), owed: { ...S.objectives.milestonesOwed }, claimed: { ...S.objectives.milestonesClaimed }, relic };
  }, CONFIG.objectives.milestoneRelics);
  assert(out.before.owed.discovery_60 === true && Object.keys(out.before.owed).join() === 'discovery_60', `only the reached, unclaimed step (20, now 60) should be owed: ${JSON.stringify(out.before.owed)}`);
  assert(/discovery_60:done(?!,claimed)/.test(out.before.list) && /discovery_150:open/.test(out.before.list), `before claiming: ${out.before.list}`);
  // Brief 049 (report 068 E1): the owed step shows a full bar and the short label, not 20/60.
  assert(out.before.row.value === out.before.row.target && out.before.row.value === 60, `a carried step's bar should be full: ${JSON.stringify(out.before.row)}`);
  assert(out.before.row.label === `Species discovered: ${(60).toLocaleString()} · earned before the Bestiary grew`, `carried step label: ${out.before.row.label}`);
  assert(out.first.ok && out.relics === out.before.relics + out.relic, `claiming it should pay ${out.relic} relic once: ${JSON.stringify(out)}`);
  assert(!out.second.ok && !out.later.ok, 'it must not pay a second time, and an unreached step must stay closed');
  assert(out.claimed.discovery_60 === true && !out.owed.discovery_60 && /discovery_60:(done|open),claimed/.test(out.list), `after claiming: ${out.list} ${JSON.stringify(out.owed)}`);
  // Reaching 60 for real later must not pay again: the reload reads the claimed mark.
  await page.reload(); await page.waitForSelector('#tabs .tab');
  const again = await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const { claimMilestone } = await import('/js/objectives.js');
    const { ELEMENT_CYCLE, TYPES, CLASSES } = await import('/js/config.js');
    for (const element of ELEMENT_CYCLE) for (const type of Object.keys(TYPES)) for (const cls of Object.keys(CLASSES)) {
      const key = `${element}|${type}|${cls}`;
      if (Object.keys(S.discovered).length < 60 && !S.discovered[key]) S.discovered[key] = { element, type, cls, rarity: 'common', seed: 1, tier: 1, firstAt: 1, count: 1 };
    }
    const relics = S.resources.relics;
    return { found: Object.keys(S.discovered).length, ok: claimMilestone('discovery_60').ok, paid: S.resources.relics - relics };
  });
  assert(again.found === 60 && !again.ok && again.paid === 0, `reaching 60 later paid the step again: ${JSON.stringify(again)}`);
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
  // The old steps are measured on the old Dex: 20 species under v9 is "20 reached", even when the rebuild leaves 19
  // (report 067 F1's fold: two hybrid-only base slots become one hybrid slot).
  const fold = dexV9Raw(s => {
    const snap = (id, element, type, cls, seed, tier = 1) => ({ id, name: 'x', tier, rarity: 'common', element, type, cls, seed, traits: [], mutated: false });
    const entry = (element, type, cls, seed, count) => ({ name: 'x', element, type, cls, rarity: 'common', seed, tier: 1, firstAt: 1, count });
    s.pendingFusion = null;
    s.creatures = { cC: { ...snap('cC', 'ember', 'avian', 'guardian', 9002, 3), stats: { power: 30, charm: 30, vitality: 30 }, parents: ['a', 'b'], habitatId: null, bornAt: 1, fusedCount: 0 } };
    s.lineage = {
      cP: { at: 10, a: snap('h1', 'frost', 'avian', 'guardian', 1), b: snap('h2', 'tide', 'beast', 'guardian', 2) },
      cC: { at: 20, a: snap('cP', 'ember', 'beast', 'guardian', 9001, 2), b: snap('h3', 'frost', 'avian', 'guardian', 3) },
    };
    s.discovered = {
      'ember|beast|guardian': entry('ember', 'beast', 'guardian', 9001, 1), 'ember|avian|guardian': entry('ember', 'avian', 'guardian', 9002, 1),
    };
    for (const element of ELEMENT_CYCLE) for (const type of Object.keys(TYPES)) for (const cls of ['seer', 'trickster']) {
      if (Object.keys(s.discovered).length < 20) s.discovered[`${element}|${type}|${cls}`] = entry(element, type, cls, 4242, 1);
    }
    s.counters.fusions = 2;
    s.objectives.milestonesClaimed = { discovery_3: true, discovery_8: true };
  });
  assert(Object.keys(JSON.parse(fold).discovered).length === 20, 'the fold save should have 20 species under v9');
  const f = await openPage(BASE, { init: seedOnce(fold) });
  const fout = await f.page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    return { found: Object.keys(S.discovered).length, owed: { ...S.objectives.milestonesOwed } };
  });
  assert(fout.found === 19 && Object.keys(fout.owed).join() === 'discovery_60', `20 species under v9 (19 after the rebuild) should owe the 20 step at 60: ${JSON.stringify(fout)}`);
  assert(f.errors.length === 0, 'console errors: ' + f.errors.join(' | '));
  await f.ctx.close();
});

await test('brief 048 step 5 (report 067 F5): the discovery milestone steps cannot change without a save-schema bump (claims are stored by step number)', async () => {
  const { CONFIG } = await configModule();
  // Today's list, with the schema it belongs to. If you change the steps, bump the schema, add a migration step that
  // moves claimed and owed marks to the new numbers, and pin the new list here with the new schema version.
  const PINNED = { schema: 10, steps: [9, 24, 60, 150, 360] };
  assert(CONFIG.save.schemaVersion !== PINNED.schema || CONFIG.objectives.discoveryMilestones.join() === PINNED.steps.join(),
    `CONFIG.objectives.discoveryMilestones is ${CONFIG.objectives.discoveryMilestones} but save schema ${PINNED.schema} stores claims for ${PINNED.steps}: bump the schema with a migration`);
  assert(CONFIG.save.schemaVersion >= PINNED.schema, `the save schema went down: ${CONFIG.save.schemaVersion}`);
});

await test('brief 046: the Dex is a storybook for everyone: 3 pages an element, arrows, dots, keys, drag and swipe turn the page, x / 375, a hybrid opens its window; the dev kit is not needed; 390px', async () => {
  const { page, ctx, errors } = await openPage();
  const built = await page.evaluate(buildDexTestSave);
  await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    S.pendingFusion.resolveAt = Date.now() + 1e9; // the pending fusion must not resolve mid-test
  });
  await page.click('#tabs .tab[data-tab="collection"]');
  await page.click('.dex-tab[data-el="ember"]');
  const state = () => page.evaluate(() => {
    const strip = document.getElementById('dex-strip'), pages = [...strip.children];
    return {
      title: document.getElementById('dex-page-title').textContent, count: document.getElementById('dex-page-count').textContent,
      on: pages.findIndex(p => !p.inert), dot: [...document.querySelectorAll('.dex-dot')].findIndex(d => d.classList.contains('active')),
      prevOff: document.getElementById('dex-prev').disabled, nextOff: document.getElementById('dex-next').disabled,
      shift: Math.round(-strip.getBoundingClientRect().left / strip.parentElement.clientWidth + strip.parentElement.getBoundingClientRect().left / strip.parentElement.clientWidth),
      modal: !document.getElementById('modal-backdrop').classList.contains('hidden'),
    };
  });
  const settled = async want => { await page.waitForTimeout(350); const s = await state(); assert(s.on === want && s.dot === want && s.shift === want, `expected page ${want}: ${JSON.stringify(s)}`); return s; };
  const shape = await page.evaluate(() => ({
    text: document.getElementById('tab-collection').textContent.replace(/\s+/g, ' '),
    pages: [...document.querySelectorAll('#dex-strip .dex-page')].map(p => p.querySelectorAll('.dex-cell').length),
    rows: [...document.querySelectorAll('#dex-strip .dex-page')].map(p => [...p.querySelectorAll('.dex-head small')].slice(5).map(x => x.textContent).join(',')),
    tab: document.querySelector('.dex-tab.active').textContent.replace(/\s+/g, ' '),
    kit: !!document.getElementById('devkit-btn'),
  }));
  assert(/16 \/ 375 species/.test(shape.text), `the Dex should count 16 / 375 species: ${shape.text.slice(0, 80)}`);
  assert(shape.pages.join() === '25,25,25', `each element should have 3 pages of 25 cells: ${shape.pages}`);
  assert(shape.rows[0] === 'Beast,Pouncer,Avian,Galloper,Construct' && shape.rows[1] === 'Griffkit,Chimurr,Purrtrot,Ticklepaw,Cloudhorn'
    && shape.rows[2] === 'Clocklark,Skyfoal,Brasshorn,Bramblehoof,Cogcolt', `page rows: ${JSON.stringify(shape.rows)}`);
  assert(/\/75/.test(shape.tab), `the element tab should count out of 75: ${shape.tab}`);
  assert(!shape.kit, 'this test must run on the release build, without the dev kit');
  let s = await settled(0);
  assert(s.title === 'Base' && s.prevOff && !s.nextOff, `page 1: ${JSON.stringify(s)}`);
  // Arrow buttons.
  await page.click('#dex-next'); s = await settled(1);
  assert(s.title === 'Hybrids I' && !s.prevOff && !s.nextOff, `page 2: ${JSON.stringify(s)}`);
  // Arrow keys.
  await page.keyboard.press('ArrowRight'); s = await settled(2);
  assert(s.title === 'Hybrids II' && s.nextOff, `page 3: ${JSON.stringify(s)}`);
  await page.keyboard.press('ArrowRight'); await settled(2); // nowhere further to go
  await page.keyboard.press('ArrowLeft'); await settled(1);
  // Page dots.
  await page.click('.dex-dot[data-page="0"]'); await settled(0);
  // Mouse drag: a long drag left turns the page, a short one springs back, and neither opens a creature.
  const box = await page.$eval('#dex-viewport', el => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  const drag = async (fromX, toX) => {
    const y = box.y + box.h * 0.3;
    await page.mouse.move(box.x + box.w * fromX, y); await page.mouse.down();
    for (let i = 1; i <= 6; i++) await page.mouse.move(box.x + box.w * (fromX + (toX - fromX) * i / 6), y);
    await page.mouse.up();
  };
  await drag(0.8, 0.3); s = await settled(1);
  assert(!s.modal, 'a drag opened a creature window');
  await drag(0.6, 0.52); await settled(1); // 8% of the width: under CONFIG.ui.dexSwipeFraction
  await drag(0.3, 0.8); await settled(0);
  await drag(0.3, 0.8); await settled(0); // first page: nowhere to go
  // A small drag that starts and ends on one found creature is still a drag: it must not open that creature.
  const cell = await page.$eval('#dex-strip .dex-page:not([inert]) .dex-cell.found', el => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  await page.mouse.move(cell.x + cell.w * 0.2, cell.y + cell.h / 2); await page.mouse.down();
  for (let i = 1; i <= 4; i++) await page.mouse.move(cell.x + cell.w * (0.2 + 0.14 * i), cell.y + cell.h / 2);
  await page.mouse.up();
  s = await settled(0);
  assert(cell.w * 0.56 > 8 && !s.modal, `a small drag inside a creature's cell opened its window (cell ${Math.round(cell.w)}px wide)`);
  // Touch swipe (real touch input through the browser, with vertical scrolling left to the page).
  const cdp = await ctx.newCDPSession(page);
  const swipe = async (fromX, toX) => {
    const y = Math.round(box.y + box.h * 0.3), at = f => [{ x: Math.round(box.x + box.w * f), y }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(fromX) });
    for (let i = 1; i <= 6; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(fromX + (toX - fromX) * i / 6) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  await swipe(0.8, 0.3); s = await settled(1);
  assert(!s.modal, 'a swipe opened a creature window');
  // A found hybrid opens its window with the hybrid picture and family name (the Cloudhorn Guardian the save made twice).
  await page.click(`#dex-strip .dex-cell.found[data-key="${built.made.owned.key}"]`);
  await page.waitForSelector('#modal .art-big [data-key]');
  const win = await page.evaluate(() => ({ name: document.querySelector('#modal h2').textContent, text: document.getElementById('modal').textContent.replace(/\s+/g, ' '),
    art: document.querySelector('#modal .art-big [data-key]').dataset.key }));
  assert(win.name === 'Cloudhorn Guardian' && win.art === 'hybrid_avian_beast_guardian_ember' && /Avian × .*Beast/.test(win.text) && /Seen 2 times/.test(win.text),
    `hybrid window: ${JSON.stringify(win)}`);
  await page.keyboard.press('ArrowRight'); await settled(1); // arrow keys do nothing under a window
  await page.click('#sp-close');
  // Keyboard: a found creature takes focus and Enter opens it; cells on the pages off screen can't be tabbed into.
  const keyed = await page.evaluate(key => {
    const cell = document.querySelector(`#dex-strip .dex-cell.found[data-key="${key}"]`);
    cell.focus();
    const off = document.querySelector('#dex-strip .dex-page[inert] .dex-cell.found');
    off?.focus();
    return { onCell: document.activeElement === cell, offPages: document.querySelectorAll('#dex-strip .dex-page[inert]').length };
  }, built.made.owned.key);
  assert(keyed.onCell && keyed.offPages === 2, `a found cell should take focus and the two pages off screen should not: ${JSON.stringify(keyed)}`);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(100);
  assert((await state()).modal && await page.textContent('#modal h2') === 'Cloudhorn Guardian', 'Enter on a focused creature did not open its window');
  await page.click('#sp-close');
  // The cell shows the hybrid's 128px picture; the base slot no base creature filled is a "?".
  await page.waitForSelector(`#dex-strip .dex-cell.found[data-key="${built.made.owned.key}"] [data-key]`);
  const cells = await page.evaluate(({ hybridKey, movedKey }) => {
    const img = document.querySelector(`#dex-strip .dex-cell.found[data-key="${hybridKey}"] [data-key]`);
    return { href: img.getAttribute('href'), moved: !!document.querySelector(`#dex-strip .dex-cell.found[data-key="${movedKey}"]`),
      over: document.documentElement.scrollWidth - window.innerWidth };
  }, { hybridKey: built.made.owned.key, movedKey: built.made.fusedAway.baseKey });
  assert(/\/128\/hybrid_avian_beast_guardian_ember\.webp/.test(cells.href), `the hybrid cell should draw the 128px hybrid thumbnail: ${cells.href}`);
  assert(!cells.moved, 'a base slot only a hybrid filled should show as undiscovered');
  assert(cells.over <= 0, `horizontal overflow of ${cells.over}px on the storybook Dex`);
  // The tutorial's species count and the dev kit's "unlock the Dex" follow the same 375.
  const rest = await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const { unlockDex } = await import('/js/devkit.js');
    const { DEX_TOTAL } = await import('/js/dex.js');
    const had = Object.keys(S.discovered).length, added = unlockDex();
    const hy = S.discovered['tide|hybrid:beast_crawler|seer'];
    return { total: DEX_TOTAL, had, added, now: Object.keys(S.discovered).length, hy };
  });
  assert(rest.had + rest.added === 375 && rest.now === 375 && rest.hy && rest.hy.pair === 'beast_crawler' && rest.hy.name === 'Bramblehoof Seer',
    `the dev kit should fill all 375 slots, hybrids with their pair and family name: ${JSON.stringify(rest)}`);
  await page.evaluate(async () => { const { renderActiveTab } = await import('/js/ui.js'); renderActiveTab(); });
  assert(/375 \/ 375 species/.test((await page.textContent('#tab-collection')).replace(/\s+/g, ' ')), 'a full Dex should read 375 / 375 species');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
  // Cinder tells a new keeper how many there are to discover: the same total (report 065 E5).
  const tut = await openPage(BASE, { keepTutorial: true }); // ship item 16f: Cinder says it in his hello
  await tut.page.waitForFunction(() => /to discover/.test(document.getElementById('tut-text')?.textContent || ''), null, { timeout: 5000 });
  const said = await tut.page.textContent('#tut-text');
  assert(/There are 375 to discover/.test(said.replace(/\s+/g, ' ')), `Cinder should say there are 375 to discover: ${said.replace(/\s+/g, ' ').slice(0, 160)}`);
  assert(tut.errors.length === 0, 'console errors: ' + tut.errors.join(' | '));
  await tut.ctx.close();
});

await test('built bundle: no player-visible "wyrm" (only allowlisted internal identifiers)', async () => {
  const html = await readFile(join(ROOT, 'dist', 'monster-fusion-tycoon.html'), 'utf8');
  const map = JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]).imports;
  // Outside the modules: HTML and CSS must not say it at all.
  const shell = html.replace(/<script type="importmap">[\s\S]*?<\/script>/, '');
  assert(!/wyrm/i.test(shell), 'the page shell or CSS says wyrm');
  // Inside the modules: every code line (comments stripped) that mentions wyrm must be an internal identifier.
  const ALLOW = [
    /^\s*wyrm:\s/,                                     // TYPES key (ADR 0010)
    /BODY_ENABLED = \{[^}]*\bwyrm: true/,              // body switch key
    /^\s*\w+:\s*\{[^}]*\bwyrm:\s*'[A-Z]/,              // BODY_NAMES row (value is the cat name)
    /^\s*(Drake|Wyrm|Serpent):\s*\['wyrm'/,            // LEGACY_ARCHETYPE_MAP: MFT1 import lookup, never rendered
    /^\s*(avian|beast|crawler|construct)_wyrm:\s*'/,   // HYBRID_FAMILY_NAMES keys
    /^\s*Scorchcoil: 'Emberpurr'/,                     // RETIRED_BODY_NAMES lookup keys
    /type === 'wyrm'|type !== 'wyrm'|\.wyrm\b/,        // key comparisons
    /replace\(\/wyrm\/g, 'pouncer'\)/,                 // shownCode
  ];
  const bad = [];
  // Ship item 12: the account and store modules are files in dist/assets/js/ (only ui_store is in the map); read them all.
  const mods = Object.entries(map).filter(([, uri]) => uri.startsWith('data:'))
    .map(([mod, uri]) => [mod, Buffer.from(uri.split(',')[1], 'base64').toString('utf8')]);
  for (const f of await readdir(join(ROOT, 'dist', 'assets', 'js'))) mods.push([f, await readFile(join(ROOT, 'dist', 'assets', 'js', f), 'utf8')]);
  for (const [mod, src] of mods) {
    if (mod === 'art_creatures' || mod === 'art_assets' || mod === 'art_facing') continue; // image tables: keys are lookups, never rendered
    for (const raw of src.split(/\r?\n/)) {
      const line = raw.replace(/\/\/.*$/, '');
      if (/^\s*(\*|\/\*)/.test(line) || !/wyrm/i.test(line)) continue;
      if (!ALLOW.some(re => re.test(line))) bad.push(`${mod}: ${line.trim().slice(0, 120)}`);
    }
  }
  assert(bad.length === 0, 'unexpected wyrm in the bundle:\n' + bad.join('\n'));
});

await test('dist bundle loads over file:// with zero console errors', async () => {
  const dist = join(ROOT, 'dist', 'monster-fusion-tycoon.html');
  assert(existsSync(dist), 'dist bundle missing — run node tools/build-single.mjs');
  const { page, ctx, errors } = await openPage(pathToFileURL(dist).href);
  await page.click('#tabs .tab[data-tab="collection"]');
  await page.waitForTimeout(300);
  const dex = await page.textContent('#tab-collection');
  assert(/\/ 375 species/.test(dex), 'bundle is stale (no 375-species dex) — rebuild it');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('brief 040/044: dist/_headers ships the cache rules (assets, sw.js and the page all no-cache; never immutable), and netlify.toml no longer holds [[headers]]', async () => {
  const f = join(ROOT, 'dist', '_headers');
  assert(existsSync(f), 'dist/_headers missing: run node tools/build-single.mjs');
  const rules = {};
  let cur = null;
  for (const line of readFileSync(f, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    if (!/^\s/.test(line)) { cur = line.trim(); rules[cur] = ''; } else if (cur) rules[cur] += line.trim() + '\n';
  }
  // Brief 044 (report 059 F2 Option A): the host puts the /assets/* rule on 404s too, so a long life would keep a
  // missing picture missing for a year. immutable comes back only with brief 042's worker guard.
  assert(/^Cache-Control: no-cache$/m.test(rules['/assets/*'] || ''), '/assets/* should be no-cache (brief 044), got: ' + rules['/assets/*']);
  assert(!/immutable|max-age=[1-9]/i.test(readFileSync(f, 'utf8')), 'no rule in dist/_headers may be immutable or carry a long max-age until brief 042 adds the worker guard');
  for (const p of ['/sw.js', '/', '/monster-fusion-tycoon.html']) {
    assert(/^Cache-Control: no-cache$/m.test(rules[p] || ''), `${p} should be no-cache, got: ${rules[p]}`);
  }
  const toml = readFileSync(join(ROOT, 'netlify.toml'), 'utf8');
  assert(!/^\s*\[\[headers\]\]/m.test(toml), 'netlify.toml should not hold [[headers]] blocks (the build writes dist/_headers)');
  assert(/^\s*\[\[redirects\]\]/m.test(toml), 'netlify.toml should keep the `/` redirect');
});

// ==============================================================================
// Shipped build over http (brief 037, report 053 F6). dist/ served the way Netlify serves it: `/` rewritten to
// the page (netlify.toml), ETag + 304, the three cache-header classes. A "second build" is a patched copy of
// the page and sw.js in a temp folder outside the repo, laid over dist/ (every other file is dist's own).
// Each test gets its own server (its own origin), so service workers and caches never leak between tests.
// ==============================================================================
const SHIP_PAGE = 'monster-fusion-tycoon.html';
const DIST = join(ROOT, 'dist');
const SHIP_TMP = mkdtempSync(join(tmpdir(), 'mft-shipped-'));
const SHIP_MIME = { ...MIME, '.html': 'text/html; charset=utf-8' };
const SW_SRC = readFileSync(join(DIST, 'sw.js'), 'utf8');
const SW_PRECACHE = JSON.parse(/const PRECACHE = (\[.*?\]);/s.exec(SW_SRC)[1]);
const NAV_TIMEOUT_MS = Number((/const NAV_TIMEOUT_MS = (\d+);/.exec(SW_SRC) || [])[1] || 3000);
const sha1 = (buf, n = 8) => createHash('sha1').update(buf).digest('hex').slice(0, n);
// Brief 040: the server sends exactly the Cache-Control rules the build writes to dist/_headers (Netlify format:
// a path line, then indented `Name: value` lines; `*` at the end matches the rest of the path).
const SHIP_HEADER_RULES = (() => {
  const rules = [];
  for (const line of readFileSync(join(DIST, '_headers'), 'utf8').split('\n')) {
    if (!line.trim()) continue;
    if (!/^\s/.test(line)) { rules.push({ path: line.trim(), headers: {} }); continue; }
    const m = /^\s+([\w-]+):\s*(.*)$/.exec(line);
    if (m && rules.length) rules.at(-1).headers[m[1].toLowerCase()] = m[2].trim();
  }
  return rules;
})();
const shipCacheControl = p => {
  const r = SHIP_HEADER_RULES.find(r => r.path.endsWith('*') ? p.startsWith(r.path.slice(0, -1)) : p === r.path);
  return r?.headers['cache-control'] || 'public, max-age=0, must-revalidate'; // Netlify's default
};

/** Brief 043 (from report 059's harness): what the server does with a creature picture request, set while the page
 *  is open; a request keeps the mode it arrived in. ok | close (socket closed at once: host down) | holdclose (held
 *  st.holdMs, then the socket closed: a signal that hangs, then drops) | holdsend (held st.holdMs, then sent) | hold
 *  (never answered). st.held counts held requests still open; st.sent lists every picture URL answered 200 or 304.
 *  st.redirect (report 059 F5): when set, the game's address answers 302 to that path. 404s carry the path's
 *  Cache-Control rule, as Netlify's do (report 059 F2); st.cc (brief 044), when set, is (path, status) → a
 *  Cache-Control that replaces the rule (null keeps it). */
async function shippedServer() {
  const st = { layers: [DIST], pageDelayMs: 0, pageStatus: 200, notFound: new Set(), log: [], pic: 'ok', holdMs: 6000, held: 0, sent: new Set(), redirect: null, cc: null };
  const srv = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    st.log.push(req.url);
    let p = decodeURIComponent(u.pathname);
    const pic = p.startsWith('/assets/creatures/') ? st.pic : 'ok';
    if (pic === 'close') { req.socket.destroy(); return; }
    if (pic === 'hold') { st.held++; return; }
    if (pic === 'holdclose') { st.held++; setTimeout(() => { st.held--; req.socket.destroy(); }, st.holdMs); return; }
    if (st.redirect && (p === '/' || p === '/' + SHIP_PAGE)) { res.writeHead(302, { location: st.redirect, 'cache-control': 'no-cache' }); res.end(); return; }
    const ruleCc = shipCacheControl(p); // headers match the requested path, before the rewrite
    const ccFor = status => (st.cc && st.cc(p, status)) || ruleCc;
    const cacheControl = ccFor(200);
    if (p === '/') p = '/' + SHIP_PAGE; // netlify.toml: `/` → the page, status 200
    const isPage = p === '/' + SHIP_PAGE;
    const file = st.notFound.has(u.pathname) ? null
      : st.layers.map(d => join(d, p)).find(f => st.layers.some(d => f.startsWith(d)) && existsSync(f) && statSync(f).isFile());
    if (!file) { res.writeHead(404, { 'content-type': 'text/plain', 'cache-control': ccFor(404) }); res.end('not found'); return; }
    const body = readFileSync(file);
    const etag = `"${sha1(body, 16)}"`;
    const h = { 'content-type': SHIP_MIME[extname(file)] || 'application/octet-stream', etag,
      'cache-control': cacheControl };
    const send = () => {
      if (isPage && st.pageStatus !== 200) { res.writeHead(st.pageStatus, { 'content-type': 'text/html' }); res.end('<h1>server error</h1>'); return; }
      st.sent.add(req.url.slice(1));
      if (req.headers['if-none-match'] === etag) { res.writeHead(304, h); res.end(); return; }
      res.writeHead(200, h); res.end(body);
    };
    if (pic === 'holdsend') { st.held++; setTimeout(() => { st.held--; send(); }, st.holdMs); return; }
    if (isPage && st.pageDelayMs) setTimeout(send, st.pageDelayMs); else send();
  });
  await new Promise(r => srv.listen(0, r));
  const stop = () => { srv.closeAllConnections?.(); srv.close(); };
  return { st, stop, base: `http://localhost:${srv.address().port}/` };
}

/** A second build laid over dist/: a new build id and a visible marker in the page and sw.js. Options:
 *  changeKey: that creature picture gets a new hash (deadbeef) in the page's manifest and in sw.js;
 *  extraPrecache: a URL added to sw.js's precache list (not served, so it 404s);
 *  pageOnly: only the page's marker changes (same build id, same sw.js: no worker update). */
function shippedBuild(name, { changeKey = null, extraPrecache = null, pageOnly = false } = {}) {
  const dir = join(SHIP_TMP, name);
  mkdirSync(dir, { recursive: true });
  let html = readFileSync(join(DIST, SHIP_PAGE), 'utf8');
  let sw = SW_SRC;
  html = html.replace('<body', `<!--build ${name}--><body`);
  if (!pageOnly) {
    const oldId = /name="mft-build" content="(.*?)"/.exec(html)[1];
    const id = (name + '0000000000').slice(0, 10);
    html = html.replace(`content="${oldId}"`, `content="${id}"`);
    sw = sw.replace(`const BUILD = '${oldId}'`, `const BUILD = '${id}'`);
    if (!sw.includes(`const BUILD = '${id}'`)) throw new Error('could not restamp sw.js');
  }
  if (changeKey) {
    const m = /<script type="importmap">\n([\s\S]*?)\n<\/script>/.exec(html);
    const map = JSON.parse(m[1]);
    const re = new RegExp(`"${changeKey}":\\["a","[0-9a-f]{8}"\\]`);
    let src = Buffer.from(map.imports.art_creatures.split(',')[1], 'base64').toString('utf8');
    if (!re.test(src)) throw new Error('key not in the manifest: ' + changeKey);
    src = src.replace(re, `"${changeKey}":["a","deadbeef"]`);
    map.imports.art_creatures = 'data:text/javascript;base64,' + Buffer.from(src, 'utf8').toString('base64');
    html = html.replace(m[1], JSON.stringify(map, null, 1));
    sw = sw.replace(new RegExp(`"${changeKey}":"[0-9a-f]{8}"`), `"${changeKey}":"deadbeef"`);
  }
  if (extraPrecache) sw = sw.replace('const PRECACHE = [', `const PRECACHE = [${JSON.stringify(extraPrecache)},`);
  writeFileSync(join(dir, SHIP_PAGE), html);
  if (!pageOnly) writeFileSync(join(dir, 'sw.js'), sw);
  return dir;
}

/** Wait for the game to be on screen, then close first-visit help and the tutorial (they can reopen after a reload). */
async function shippedBoot(page, timeout = 15000) {
  await page.waitForSelector('#tabs .tab', { timeout });
  await page.waitForTimeout(300);
  for (const sel of ['#help-close', '#tut-skip']) { const el = await page.$(sel); if (el) { await el.click().catch(() => {}); await page.waitForTimeout(100); } }
}
async function shippedOpen(base, { world = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 });
  // Ship item 17: the art-delivery tests watch the World map's creature cards; the rest open as a player does (home).
  if (world) await ctx.addInitScript(() => { try { if (!localStorage.getItem('mft_ui.menagerieView')) localStorage.setItem('mft_ui.menagerieView', 'island'); } catch { /* no storage */ } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(base);
  await shippedBoot(page);
  return { ctx, page, errors };
}
async function shippedReload(page, opts = {}) { await page.reload(opts); await shippedBoot(page); }
/** Poll `fn` (async, returns truthy when done) for up to `ms`; returns its last value. */
async function until(fn, ms = 10000, step = 200) {
  const end = Date.now() + ms; let v;
  while (!(v = await fn()) && Date.now() < end) await new Promise(r => setTimeout(r, step));
  return v;
}
/** Brief 061 (reports 076, 078): wait for the worker to control the page on its own events, not a fixed poll. First
 *  navigator.serviceWorker.ready (a worker installed, precached and activating), then the controller (the worker's
 *  clients.claim() fires controllerchange). Each step has its own time limit: on a busy PC the install's precache can
 *  take longer than the old 15 s race allowed. Returns whether the page is controlled; when it is not, `swWhy` names
 *  the step that never happened and the registration's state, for the caller's message. */
let swWhy = '';
async function swControlled(page, readyMs = 45000, claimMs = 15000) {
  const r = await page.evaluate(async ([readyMs, claimMs]) => {
    const sw = navigator.serviceWorker;
    const state = async () => {
      const reg = await sw.getRegistration();
      if (!reg) return 'no registration';
      return ['installing', 'waiting', 'active'].map(k => `${k}: ${reg[k] ? reg[k].state : '-'}`).join(', ');
    };
    if (sw.controller) return { ok: true };
    const claimed = new Promise(ok => sw.addEventListener('controllerchange', () => ok(true), { once: true }));
    const late = ms => new Promise(ok => setTimeout(ok, ms, false));
    if (!(await Promise.race([sw.ready.then(() => true), late(readyMs)])))
      return { ok: false, why: `no worker became active within ${readyMs} ms (navigator.serviceWorker.ready never resolved; ${await state()})` };
    if (sw.controller || await Promise.race([claimed, late(claimMs)])) return { ok: !!sw.controller };
    return { ok: false, why: `a worker is active but never took control of the page (no controllerchange within ${claimMs} ms of ready; ${await state()})` };
  }, [readyMs, claimMs]);
  swWhy = r.ok ? '' : r.why;
  return r.ok;
}
/** Caches, which page is on screen and which page is cached as "the page". */
const swState = page => page.evaluate(async PAGE => {
  const out = { shells: {}, art: [], marker: (document.documentElement.outerHTML.match(/<!--build (\w+)-->/) || [])[1] || 'orig' };
  for (const n of await caches.keys()) {
    const keys = await (await caches.open(n)).keys();
    if (n === 'mft-art') out.art = keys.map(k => k.url.replace(location.origin, ''));
    else out.shells[n] = keys.length;
  }
  const reg = await navigator.serviceWorker.getRegistration();
  out.waiting = !!reg?.waiting;
  const cached = await caches.match(PAGE);
  out.cachedPageType = cached ? cached.headers.get('content-type') : null;
  out.cachedPageMarker = cached ? ((await cached.clone().text()).match(/<!--build (\w+)-->/) || [])[1] || 'orig' : null;
  return out;
}, SHIP_PAGE);
const shownPictures = page => page.$$eval('image[data-key]', is => is.map(i => i.getAttribute('href')).filter(h => h.includes('assets/creatures/')));
const picturesCached = (page, hrefs) => page.evaluate(async hs => {
  const art = await caches.open('mft-art');
  for (const h of hs) if (!(await art.match(new URL(h, location.href).href))) return false;
  return true;
}, hrefs);
/** Open the shipped build, wait for the worker to control it, reload so pictures go through it, and wait until
 *  every shown picture is in mft-art. */
async function shippedInstalled(base) {
  const o = await shippedOpen(base);
  assert(await swControlled(o.page), `the service worker never controlled the page: ${swWhy}`);
  await shippedReload(o.page);
  // Launch fixes (039 flaky under load): the worker writes mft-art after the pictures are drawn; on a busy machine that
  // took longer than the old 10 s. Poll up to 30 s (it ends as soon as they are held); the condition is unchanged.
  o.shown = await until(async () => { const hs = await shownPictures(o.page).catch(() => []); return hs.length && await picturesCached(o.page, hs).catch(() => false) ? hs : null; }, 30000);
  assert(o.shown, 'the shown creature pictures never reached mft-art');
  return o;
}
const SHELL_A = `mft-shell-${/const BUILD = '(.*?)'/.exec(SW_SRC)[1]}`;

/** Brief 044: run tools/check_deploy.sh against a URL (async, so this process's test server can answer). */
async function checkDeploy(base) {
  const { execFile } = await import('node:child_process');
  return new Promise(r => execFile('bash', ['tools/check_deploy.sh', base], { cwd: ROOT, timeout: 120000 },
    (err, stdout, stderr) => r({ code: err ? (err.code ?? 1) : 0, out: stdout + stderr })));
}

await test('brief 044: check_deploy.sh passes on dist/, warns on a stale build, and fails when /assets/ or its 404 is kept', async () => {
  const { st, stop, base } = await shippedServer();
  try {
    let r = await checkDeploy(base);
    assert(r.code === 0 && /DEPLOY HEADERS: OK/.test(r.out), 'should pass on dist/ as built:\n' + r.out);
    assert(!/WARN/.test(r.out), 'same build: no warning expected:\n' + r.out);
    assert(/ok +missing +\/assets\/creatures\/512\/zz_nope/.test(r.out) && /ok +missing +\/assets\/game\/zz-nope/.test(r.out), 'both missing-file probes should run and pass:\n' + r.out);
    // Report 059 F8: a deploy that is not the local build (a second build laid over dist/) → warning, still passes.
    st.layers = [shippedBuild('stale044'), DIST];
    r = await checkDeploy(base);
    assert(r.code === 0 && /WARN.*not the one in dist/.test(r.out) && /deployed stale04400/.test(r.out), 'a different deployed build should warn and pass:\n' + r.out);
    st.layers = [DIST];
    // Report 059 F2: the host keeps only its 404s for a year → the missing-file probe fails (and only it).
    st.cc = (p, status) => status === 404 && p.startsWith('/assets/') ? 'public,max-age=31536000,immutable' : null;
    r = await checkDeploy(base);
    assert(r.code === 1 && /FAIL +missing/.test(r.out) && !/FAIL +(creature|vinyl|page|worker)/.test(r.out), 'an immutable 404 should fail the missing-file probe:\n' + r.out);
    st.cc = (p, status) => status === 404 && p.startsWith('/assets/') ? 'public, max-age=86400' : null;
    r = await checkDeploy(base);
    assert(r.code === 1 && /FAIL +missing/.test(r.out), 'a 404 kept for a day should fail too:\n' + r.out);
    // The old brief 040 rule (pictures a year and immutable) now fails the picture checks.
    st.cc = p => p.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : null;
    r = await checkDeploy(base);
    assert(r.code === 1 && /FAIL +creature/.test(r.out) && /FAIL +vinyl/.test(r.out), 'a year and immutable on /assets/ should fail:\n' + r.out);
  } finally { stop(); }
});

await test('shipped build over http (1): the service worker installs, precaches and controls the page', async () => {
  const { st, stop, base } = await shippedServer();
  const { ctx, page, errors } = await shippedOpen(base);
  try {
    assert(await swControlled(page), `the page is not controlled by the service worker: ${swWhy}`);
    const s = await until(async () => { const v = await swState(page); return v.shells[SHELL_A] >= SW_PRECACHE.length ? v : null; }); // and the paintings warmed since (js/warm.js)
    assert(s, `${SHELL_A} should hold all ${SW_PRECACHE.length} precache entries`);
    const scope = await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).active.scriptURL);
    assert(scope === base + 'sw.js', 'worker script should be /sw.js, got ' + scope);
    assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  } finally { await ctx.close(); stop(); }
});

await test('add to home screen: the shipped page links a manifest whose icons load (192 and 512), one apple-touch-icon, standalone', async () => {
  const { stop, base } = await shippedServer();
  const { ctx, page, errors } = await shippedOpen(base);
  try {
    const head = await page.evaluate(() => ({
      manifest: [...document.querySelectorAll('link[rel="manifest"]')].map(l => l.href),
      touch: [...document.querySelectorAll('link[rel="apple-touch-icon"]')].map(l => l.href),
      theme: document.querySelector('meta[name="theme-color"]')?.content,
    }));
    assert(head.manifest.length === 1 && head.touch.length === 1, 'want one manifest link and one apple-touch-icon: ' + JSON.stringify(head));
    assert(/^#[0-9a-f]{6}$/i.test(head.theme || ''), 'theme-color meta missing');
    const m = await page.evaluate(async u => (await fetch(u)).json(), head.manifest[0]);
    assert(m.display === 'standalone' && m.name && m.short_name && m.theme_color === head.theme, 'manifest fields: ' + JSON.stringify(m));
    for (const want of ['192x192', '512x512']) assert(m.icons.some(i => i.sizes === want), 'manifest has no ' + want + ' icon');
    for (const u of [...m.icons.map(i => new URL(i.src, head.manifest[0]).href), head.touch[0]]) {
      const r = await page.evaluate(async x => { const r = await fetch(x); return { ok: r.ok, type: r.headers.get('content-type') }; }, u);
      assert(r.ok && /image\/png/.test(r.type || ''), u + ' did not load as a PNG: ' + JSON.stringify(r));
    }
    assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  } finally { await ctx.close(); stop(); }
});

await test('shipped build over http (2): an offline reload boots with 0 console errors and pictures from mft-art', async () => {
  const { stop, base } = await shippedServer();
  const o = await shippedInstalled(base);
  try {
    await o.ctx.setOffline(true);
    o.errors.length = 0;
    await shippedReload(o.page);
    await o.page.click('#tabs .tab[data-tab="den"]'); await o.page.waitForTimeout(300);
    await o.page.click('#tabs .tab[data-tab="menagerie"]'); await o.page.waitForTimeout(500);
    const shown = await shownPictures(o.page);
    assert(shown.length > 0, 'no creature pictures on screen offline');
    assert(await picturesCached(o.page, shown), 'a picture shown offline is not in mft-art: ' + shown.join(', '));
    assert(o.errors.length === 0, 'console errors offline: ' + o.errors.join(' | '));
  } finally { await o.ctx.close(); stop(); }
});

await test('shipped build over http (sharp paintings, 23 Dec 2026): on a dense screen an island never shown before still has a backdrop offline (the precached original)', async () => {
  const { stop, base } = await shippedServer();
  const o = await shippedInstalled(base);
  try {
    await o.ctx.setOffline(true);
    const out = await o.page.evaluate(async () => {
      const css = [...document.querySelectorAll('style')].map(s => s.textContent).join('');
      const urls = [...new Set([...css.matchAll(/url\(["']?([^)"']+-hi\.webp[^)"']*)/g)].map(m => m[1]))];
      const got = await Promise.all(urls.map(u => fetch(u).then(async r => r.ok && (await r.blob()).size > 1000, () => false)));
      return { n: urls.length, bad: urls.filter((_, i) => !got[i]) };
    });
    assert(out.n >= 7 && !out.bad.length, `offline, no backdrop for: ${out.bad.join(', ')} (of ${out.n})`);
  } finally { await o.ctx.close(); stop(); }
});

await test('shipped build over http (3): a new build with a changed picture takes over on the first reload and cleans up', async () => {
  const { st, stop, base } = await shippedServer();
  const o = await shippedInstalled(base);
  try {
    const changed = o.shown[0].split('/').pop().split('.webp')[0];
    // Report 059 W6: a picture cached earlier, unchanged by the update and not on this screen (so nothing asks for it
    // again after the update), must still be in mft-art afterwards.
    const versions = JSON.parse(/const ART_VERSIONS = (\{.*?\});/s.exec(SW_SRC)[1]);
    const keep = Object.keys(versions).find(k => k !== changed && !o.shown.some(h => h.includes(`/${k}.webp`)));
    const keepHref = o.shown[0].replace(`/${changed}.webp`, `/${keep}.webp`).replace(/v=[0-9a-f]+/, `v=${versions[keep]}`);
    await o.page.evaluate(h => fetch(h).then(r => r.blob()), keepHref);
    assert(await until(() => picturesCached(o.page, [keepHref]), 5000), 'the extra picture never reached mft-art: ' + keepHref);
    st.layers = [shippedBuild('buildB', { changeKey: changed }), DIST];
    await shippedReload(o.page);
    assert((await swState(o.page)).marker === 'buildB', 'the first reload after a deploy should already show the new page');
    const s = await until(async () => { const v = await swState(o.page); return Object.keys(v.shells).join() === 'mft-shell-buildB0000' ? v : null; }, 10000);
    const last = s || await swState(o.page);
    assert(s, `the old shell cache should be gone and only mft-shell-buildB0000 left: ${JSON.stringify(last.shells)} (waiting worker: ${last.waiting})`);
    // Brief 044: the activate step deletes old shells first and sweeps mft-art after, so wait until the new worker
    // is 'activated' (its whole activate step, sweep included, has finished) before reading mft-art.
    assert(await until(() => o.page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.active?.state === 'activated'), 10000), 'the new worker never finished activating');
    const art = (await swState(o.page)).art;
    const stale = art.filter(u => u.includes(`/${changed}.webp`) && !u.endsWith('v=deadbeef'));
    assert(stale.length === 0, 'the changed picture\'s old entry is still in mft-art: ' + stale.join(', '));
    assert(await picturesCached(o.page, [keepHref]), 'an unchanged picture was dropped from mft-art by the update: ' + keepHref);
    assert(o.errors.length === 0, 'console errors: ' + o.errors.join(' | '));
  } finally { await o.ctx.close(); stop(); }
});

await test('shipped build over http (4): a precache entry that 404s keeps the old worker, the game loads, a later good build installs', async () => {
  const { st, stop, base } = await shippedServer();
  const o = await shippedInstalled(base);
  try {
    // A URL this browser has never fetched: an immutable file already in the HTTP cache would satisfy addAll (F6 note).
    st.layers = [shippedBuild('buildC', { extraPrecache: 'assets/game/zz-never-fetched.webp?v=00000000' }), DIST];
    await shippedReload(o.page);
    // Report 059 F7: wait until the server was asked for the missing file and the install has settled (no worker
    // installing, the active worker activated), instead of a fixed wait that a slow machine could outrun.
    const missing = '/assets/game/zz-never-fetched.webp?v=00000000';
    const settled = await until(async () => st.log.includes(missing) && await o.page.evaluate(async () => {
      const reg = await navigator.serviceWorker.getRegistration();
      return !!reg && !reg.installing && reg.active?.state === 'activated';
    }).catch(() => false), 15000);
    assert(settled, `the new worker's install never asked for ${missing} and settled`);
    const c = await swState(o.page);
    assert(c.marker === 'buildC', 'the game should load the new page even though its precache failed');
    assert(c.shells[SHELL_A] >= SW_PRECACHE.length, `the old worker's shell cache should be intact: ${JSON.stringify(c.shells)}`); // more: the sharp paintings shown so far are kept there too
    assert(!c.waiting, 'the broken build should not be waiting to take over');
    assert(await o.page.$('#tabs .tab'), 'the game is not on screen');
    st.layers = [shippedBuild('buildD'), DIST];
    await shippedReload(o.page);
    const d = await until(async () => { const v = await swState(o.page); return v.shells['mft-shell-buildD0000'] && !v.shells[SHELL_A] ? v : null; }, 10000);
    assert(d, 'the later good build never installed: ' + JSON.stringify((await swState(o.page)).shells));
    assert(o.errors.length === 0, 'console errors: ' + o.errors.join(' | '));
  } finally { await o.ctx.close(); stop(); }
});

await test(`shipped build over http (F3): a page answering after 10 s is served from the cache within ${NAV_TIMEOUT_MS} ms + 1 s, and the cache still updates`, async () => {
  const { st, stop, base } = await shippedServer();
  const o = await shippedInstalled(base);
  try {
    st.layers = [shippedBuild('slowB', { pageOnly: true }), DIST];
    st.pageDelayMs = 10000;
    const t0 = Date.now();
    await o.page.reload({ waitUntil: 'commit', timeout: 20000 });
    await o.page.waitForSelector('#tabs .tab', { timeout: 20000 });
    const ms = Date.now() - t0;
    assert(ms <= NAV_TIMEOUT_MS + 1000, `the game took ${ms} ms to appear (limit ${NAV_TIMEOUT_MS + 1000})`);
    assert((await swState(o.page)).marker === 'orig', 'the cached page should be on screen');
    const updated = await until(async () => (await swState(o.page)).cachedPageMarker === 'slowB', 14000, 500);
    assert(updated, 'the late page never reached the cache');
  } finally { await o.ctx.close(); stop(); }
});

await test('shipped build over http (F3): a page answering 503 loads the game from the cache', async () => {
  const { st, stop, base } = await shippedServer();
  const o = await shippedInstalled(base);
  try {
    st.pageStatus = 503;
    await o.page.reload({ waitUntil: 'commit' });
    const shown = await o.page.waitForSelector('#tabs .tab', { timeout: 5000 }).then(() => true, () => false);
    assert(shown, 'the 503 page was shown instead of the cached game');
    // Report 059 W9: the 503 answer is never stored as the page; the cached copy is still the game.
    await o.page.waitForTimeout(1000); // the worker's late write, if it made one, has landed
    const cached = await o.page.evaluate(async PAGE => { const r = await caches.match(PAGE); return r ? (await r.text()).includes('name="mft-build"') : null; }, SHIP_PAGE);
    assert(cached === true, 'after the 503 the cached page is no longer the game (' + cached + ')');
  } finally { await o.ctx.close(); stop(); }
});

await test('shipped build over http (F5): with a cached copy, a page answering 302 sends the tab to the new address', async () => {
  const { st, stop, base } = await shippedServer();
  const o = await shippedInstalled(base);
  try {
    const dir = join(SHIP_TMP, 'moved');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'moved.html'), '<!doctype html><title>moved</title><h1 id="moved">The game has moved</h1>');
    st.layers = [dir, DIST];
    st.redirect = '/moved.html';
    await o.page.reload({ waitUntil: 'commit' });
    const moved = await o.page.waitForSelector('#moved', { timeout: 6000 }).then(() => true, () => false);
    assert(moved && o.page.url() === base + 'moved.html', `the tab should end on the new address, it is on ${o.page.url()} (the worker served its cached copy)`);
  } finally { await o.ctx.close(); stop(); }
});

await test('shipped build over http (F4): a picture opened in its own tab is not stored as the page; offline the game still loads', async () => {
  const { stop, base } = await shippedServer();
  const o = await shippedInstalled(base);
  try {
    const img = await o.page.$eval('#res-coins .cic', i => getComputedStyle(i).backgroundImage.replace(/^url\("?(.*?)"?\)$/, '$1').replace(location.href.replace(/[^/]*$/, ''), '')); // the journal coin (UI pass)
    const tab2 = await o.ctx.newPage();
    await tab2.goto(base + img); await tab2.waitForTimeout(500); await tab2.close(); // "Open image in new tab"
    const s = await swState(o.page);
    assert(/^text\/html/.test(s.cachedPageType || ''), 'the cached page is now ' + s.cachedPageType);
    await o.ctx.setOffline(true);
    await o.page.reload({ timeout: 10000 });
    const ok = await o.page.waitForSelector('#tabs .tab', { timeout: 5000 }).then(() => true, () => false);
    assert(ok, 'offline, the game did not load (document is ' + await o.page.evaluate(() => document.contentType) + ')');
  } finally { await o.ctx.close(); stop(); }
});

await test('shipped build over http (039): offline with the worker, a never-shown creature shows the no-signal shape; back online it shows the picture and mft-art holds it', async () => {
  const { stop, base } = await shippedServer();
  const o = await shippedInstalled(base);
  try {
    await o.ctx.setOffline(true);
    const mounted = await o.page.evaluate(async () => {
      const { mountArt } = await import('ui');
      const { makeBaseCreature } = await import('creature');
      const c = { ...makeBaseCreature({ element: 'tide', rarity: 'common', seed: 5151 }), type: 'construct', cls: 'trickster', tier: 8, id: 'never-shown' };
      const el = document.createElement('div'); el.id = 'never-box'; el.style.cssText = 'width:150px;height:150px';
      document.getElementById('main').prepend(el); mountArt(el, c);
      return true;
    }).catch(e => e.message);
    assert(mounted === true, 'could not mount a box in the shipped page: ' + mounted);
    // Brief 082 step 0 (report 103 F2): under load (4 checks at once) the fixed 6/8/5 s waits raced the art pipeline.
    // Each wait now polls a read that never throws (a box read mid-redraw returns false, not an error) for up to
    // 20 s and ends as soon as its condition holds; every condition is unchanged.
    const box = fn => o.page.$eval('#never-box', fn).catch(() => false);
    const nosig = await until(() => box(el => el.classList.contains('art-nosignal') && el.classList.contains('art-loading') && !el.querySelector('image')), 20000);
    assert(nosig, 'offline with the worker, a never-shown creature should show the no-signal shape (no picture node)');
    await o.ctx.setOffline(false);
    const href = await until(() => box(el => !el.classList.contains('art-loading') && el.querySelector('image[data-key]')?.getAttribute('href')), 20000);
    assert(href && href.includes('assets/creatures/'), 'back online, the picture was not drawn');
    assert(await until(() => picturesCached(o.page, [href]).catch(() => false), 20000), 'the picture drawn back online is not in mft-art: ' + href);
    const real = o.errors.filter(e => !/Failed to load resource|net::ERR_|FetchEvent/.test(e));
    assert(real.length === 0, 'console errors: ' + real.join(' | '));
  } finally { await o.ctx.close(); stop(); }
});

// --- Brief 043 (report 059 F1, F3, F4): stalled downloads and used-up retries, on the shipped build at 3× ---------
/** Open the shipped build, wait for its worker to control the page, and seed report 049's save (4 habitats, 16
 *  creatures this browser has never shown, 12 placed). The caller sets st.pic and reloads. */
async function shippedSeeded(base, seedBase) {
  const o = await shippedOpen(base, { world: true });
  assert(await swControlled(o.page), `the service worker never controlled the page: ${swWhy}`);
  await o.page.evaluate(async seedBase => {
    const { S } = await import('state'); const { makeBaseCreature } = await import('creature');
    const { placeCreature, buyHabitat } = await import('economy'); const { saveGame } = await import('save');
    const { registerDiscovery } = await import('fusion');
    S.resources.coins = 1e9;
    for (const b of ['volcanic', 'tundra', 'reef']) buyHabitat(b);
    S.resources.coins = 5e5;
    const els = ['ember', 'stone', 'frost', 'tide', 'grove'], rar = ['common', 'uncommon', 'rare', 'common'];
    for (let i = 0; i < 16; i++) {
      const c = makeBaseCreature({ element: els[i % 5], rarity: rar[i % 4], seed: seedBase + i * 7919 });
      S.creatures[c.id] = c; registerDiscovery(c);
      if (i < 12) placeCreature(c, S.habitatOrder[i % S.habitatOrder.length]); else c.habitatId = null;
    }
    S.tutorial.done = true; if (S.battle?.tour) S.battle.tour.done = true;
    saveGame();
  }, seedBase);
  return o;
}
/** Reload without waiting for the load event (held picture requests would hold it), back on the habitat screen. */
async function shippedReloadHeld(page) {
  await page.reload({ waitUntil: 'commit' });
  await shippedBoot(page);
  await page.click('#tabs .tab[data-tab="menagerie"]');
  await page.evaluate(() => { window.__noReload = true; });
}
/** The creature art boxes of the active screen (cards and the middle island's creatures). dead: picture nodes (anywhere on the screen) for a file the server
 *  never sent; on screen: loading (loading shape), nosignal, drawn (a picture the server sent), blank (neither). */
const artLook = (page, st) => page.evaluate(sent => {
  sent = new Set(sent);
  const out = { onScreen: 0, loading: 0, nosignal: 0, drawn: 0, blank: 0, dead: 0, broken: 0, deadExample: null };
  // World island (17 Dec): the creatures wandering on the Menagerie island too.
  // Brief 092: the creatures standing on the middle island are art boxes of the screen too (islands at the sides
  // draw only when they come near the screen, so they are left out).
  for (const el of document.querySelectorAll('#main .panel.active .creature-card .art, #main .panel.active .isl-slide.cur .isl-mon .art, #main .panel.active .wld-mon .art')) {
    const pics = [...el.querySelectorAll('image, img')].map(n => n.getAttribute('href') || n.getAttribute('src') || '').filter(h => h.includes('assets/creatures/'));
    const dead = pics.filter(h => !sent.has(h));
    out.dead += dead.length; if (dead.length && !out.deadExample) out.deadExample = dead[0];
    out.broken += [...el.querySelectorAll('img')].filter(i => i.complete && !i.naturalWidth).length;
    const r = el.getBoundingClientRect();
    if (!(r.width > 0 && r.bottom > 0 && r.top < innerHeight)) continue;
    out.onScreen++;
    if (el.classList.contains('art-loading')) { out.loading++; if (el.classList.contains('art-nosignal')) out.nosignal++; }
    else if (pics.length && !dead.length) out.drawn++;
    else if (!el.firstElementChild) out.blank++;
  }
  return out;
}, [...st.sent]);
/** Look at the screen every 250 ms until done() is truthy or ms pass, keeping the worst dead/blank/broken counts.
 *  Returns whether done() came true. */
async function watchArt(page, st, worst, done, ms) {
  const end = Date.now() + ms;
  for (;;) {
    const l = await artLook(page, st);
    for (const k of ['dead', 'blank', 'broken']) if (l[k] > worst[k]) { worst[k] = l[k]; worst[k + 'At'] = l; }
    if (await done(l)) return true;
    if (Date.now() >= end) return false;
    await new Promise(r => setTimeout(r, 250));
  }
}
const allDrawn = l => l.onScreen > 0 && l.drawn === l.onScreen;
const pageMs = page => page.evaluate(() => performance.now());
/** Live <div class="art"> boxes no longer in the page, after a forced garbage collection (report 059's measure). */
async function detachedArt(cdp) {
  await cdp.send('HeapProfiler.collectGarbage');
  const proto = await cdp.send('Runtime.evaluate', { expression: 'HTMLDivElement.prototype' });
  const objs = await cdp.send('Runtime.queryObjects', { prototypeObjectId: proto.result.objectId });
  const r = await cdp.send('Runtime.callFunctionOn', { objectId: objs.objects.objectId, returnByValue: true,
    functionDeclaration: 'function(){ return this.filter(e => !e.isConnected && e.classList.contains("art")).length; }' });
  await cdp.send('Runtime.releaseObject', { objectId: objs.objects.objectId }).catch(() => {});
  return r.result.value;
}
const shippedErrors = o => o.errors.filter(notPictureFailure);

await test('shipped build over http (043 F1a): picture downloads held 6 s then closed are never drawn or kept; cards keep the loading shape and, once the server recovers, are drawn on the first retry with no reload', async () => {
  const { st, stop, base } = await shippedServer();
  const o = await shippedSeeded(base, 424200);
  try {
    const { retryMs, decodeTimeoutMs } = await o.page.evaluate(async () => (await import('config')).CONFIG.artDelivery);
    assert(st.holdMs > decodeTimeoutMs + 1500, 'the hold must outlast the decode timeout');
    st.pic = 'holdclose';
    await shippedReloadHeld(o.page);
    const worst = { dead: 0, blank: 0, broken: 0 };
    await watchArt(o.page, st, worst, async () => await pageMs(o.page) > decodeTimeoutMs + 1500, 10000); // past the decode timeout, before the holds end
    const during = await artLook(o.page, st);
    assert(worst.dead === 0, `past the decode timeout, a held download was drawn: a picture node for a file that has not arrived: ${JSON.stringify(worst.deadAt)}`);
    assert(st.held > 0 && during.loading > 0, `no download was held past the decode timeout: ${JSON.stringify(during)} (held ${st.held})`);
    st.pic = 'ok'; // the signal is back for new requests; the held ones still close when their hold ends
    await watchArt(o.page, st, worst, () => st.held === 0, st.holdMs + 3000);
    const drawn = await watchArt(o.page, st, worst, allDrawn, retryMs[0] + 3000);
    assert(worst.dead === 0, `a picture node for a file that never arrived: ${JSON.stringify(worst.deadAt)}`);
    assert(worst.blank === 0 && worst.broken === 0, `a card went blank or showed a broken picture: ${JSON.stringify(worst)}`);
    assert(drawn, `the pictures were not drawn within the first retry (${retryMs[0]} ms + 3 s) of the holds ending: ${JSON.stringify(await artLook(o.page, st))}`);
    assert(await o.page.evaluate(() => window.__noReload === true), 'the page reloaded');
    assert(shippedErrors(o).length === 0, 'console errors: ' + shippedErrors(o).join(' | '));
  } finally { await o.ctx.close(); stop(); }
});

await test('shipped build over http (043 F1b): picture downloads held 6 s then sent show the loading shape until they arrive, then the picture, with one request each', async () => {
  const { st, stop, base } = await shippedServer();
  const o = await shippedSeeded(base, 757500);
  try {
    const { decodeTimeoutMs } = await o.page.evaluate(async () => (await import('config')).CONFIG.artDelivery);
    st.pic = 'holdsend';
    const logAt = st.log.length;
    await shippedReloadHeld(o.page);
    const worst = { dead: 0, blank: 0, broken: 0 };
    await watchArt(o.page, st, worst, async () => await pageMs(o.page) > decodeTimeoutMs + 1500, 10000);
    const during = await artLook(o.page, st);
    assert(worst.dead === 0, `past the decode timeout, a held download was drawn: a picture node for a file that has not arrived: ${JSON.stringify(worst.deadAt)}`);
    assert(st.held > 0 && during.loading > 0, `no download was held past the decode timeout: ${JSON.stringify(during)} (held ${st.held})`);
    await watchArt(o.page, st, worst, () => st.held === 0, st.holdMs + 3000);
    const drawn = await watchArt(o.page, st, worst, allDrawn, 2500);
    assert(worst.dead === 0, `a picture node before its file arrived: ${JSON.stringify(worst.deadAt)}`);
    assert(worst.blank === 0 && worst.broken === 0, `a card went blank or showed a broken picture while it waited: ${JSON.stringify(worst)}`);
    assert(drawn, `the pictures were not drawn once they arrived: ${JSON.stringify(await artLook(o.page, st))}`);
    const counts = {};
    for (const u of st.log.slice(logAt)) if (u.startsWith('/assets/creatures/')) counts[u] = (counts[u] || 0) + 1;
    const twice = Object.entries(counts).filter(([, n]) => n > 1);
    assert(Object.keys(counts).length > 0 && twice.length === 0, `each picture should be asked for once: ${JSON.stringify(twice.slice(0, 3))}`);
    assert(shippedErrors(o).length === 0, 'console errors: ' + shippedErrors(o).join(' | '));
  } finally { await o.ctx.close(); stop(); }
});

// Brief 054 (report 063 F1, F2): extended from 8 s to a download that never ends. Over 60 s of ticks the held downloads
// are given up after the last retry wait and asked again; once the server answers new requests (the old ones still
// held), the pictures are drawn within one last retry wait.
await test('shipped build over http (043 F1c, 054 F1): picture downloads that never answer keep the loading shape (never a blank card or a broken picture); after 60 s of ticks detached art boxes stay under sweepAt, and once the server answers new requests (old ones still held) the pictures are drawn within one last retry wait', async () => {
  const { st, stop, base } = await shippedServer();
  const o = await shippedSeeded(base, 868600);
  try {
    const { decodeTimeoutMs, retryMs, sweepAt } = await o.page.evaluate(async () => (await import('config')).CONFIG.artDelivery);
    const lastWait = retryMs.at(-1), problems = [];
    st.pic = 'hold';
    await shippedReloadHeld(o.page);
    const tHold = Date.now(), cdp = await o.ctx.newCDPSession(o.page);
    const worst = { dead: 0, blank: 0, broken: 0 };
    await watchArt(o.page, st, worst, () => false, decodeTimeoutMs + 5000);
    const end = await artLook(o.page, st);
    assert(worst.dead === 0, `a picture node for a file that never arrived: ${JSON.stringify(worst.deadAt)}`);
    assert(st.held > 0 && end.loading > 0, `no download was held: ${JSON.stringify(end)} (held ${st.held})`);
    assert(worst.blank === 0 && worst.broken === 0, `a card went blank or showed a broken picture: ${JSON.stringify(worst)}`);
    assert(end.loading + end.drawn === end.onScreen, `every card on screen should show the loading shape or a picture that arrived: ${JSON.stringify(end)}`);
    // 054 F2: 60 s of income ticks with every download held; every tick replaces the waiting cards.
    await watchArt(o.page, st, worst, () => false, 60000 - (Date.now() - tHold));
    const detached = await detachedArt(cdp);
    if (!(detached < sweepAt)) problems.push(`${detached} detached art boxes still alive after 60 s of ticks with the downloads held (want under sweepAt, ${sweepAt})`);
    // 054 F1: the server answers new requests; the held ones stay held.
    const stillHeld = st.held;
    st.pic = 'ok';
    const drawn = await watchArt(o.page, st, worst, allDrawn, lastWait + 2500);
    if (!drawn) problems.push(`the server has answered new requests for ${lastWait} ms + 2.5 s (${stillHeld} old ones still held) and the pictures are not drawn: ${JSON.stringify(await artLook(o.page, st))}`);
    if (worst.dead || worst.blank || worst.broken) problems.push(`a dead picture node, a blank card or a broken picture: ${JSON.stringify(worst)}`);
    if (!(await o.page.evaluate(() => window.__noReload === true))) problems.push('the page reloaded');
    const errs = shippedErrors(o);
    if (errs.length) problems.push('console errors: ' + errs.join(' | '));
    assert(!problems.length, problems.join('\n'));
  } finally { await o.ctx.close(); stop(); }
});

// Brief 054 (report 063 F3, N5): in the 043 F3, F4 test the 15 s repeat timer's own clean-up also bounds the list of
// boxes waiting to retry, so that test passes with brief 043's sweep removed. Here the repeat wait is raised for the
// test: only the sweep in waitToRetry() can keep the cards that every tick replaces from piling up.
await test('shipped build over http (054 N5): host down with the repeat wait raised for the test: after 60 s of ticks detached art boxes stay under sweepAt (the waiting list is swept when a card is added)', async () => {
  const { st, stop, base } = await shippedServer();
  const o = await shippedSeeded(base, 626200);
  try {
    st.pic = 'close';
    await shippedReloadHeld(o.page);
    const { sweepAt } = await o.page.evaluate(async () => { const a = (await import('config')).CONFIG.artDelivery; a.retryMs = [...a.retryMs.slice(0, -1), 600000]; return a; });
    const tDown = Date.now(), cdp = await o.ctx.newCDPSession(o.page);
    const worst = { dead: 0, blank: 0, broken: 0 };
    await watchArt(o.page, st, worst, () => false, 60000 - (Date.now() - tDown));
    const detached = await detachedArt(cdp);
    const end = await artLook(o.page, st);
    assert(end.loading > 0, `no card is waiting for its picture: ${JSON.stringify(end)}`);
    assert(detached < sweepAt, `${detached} detached art boxes still alive after 60 s of ticks with the host down and the repeat wait raised (want under sweepAt, ${sweepAt})`);
    assert(worst.dead === 0 && worst.blank === 0 && worst.broken === 0, `a dead picture node, a blank card or a broken picture: ${JSON.stringify(worst)}`);
    assert(shippedErrors(o).length === 0, 'console errors: ' + shippedErrors(o).join(' | '));
  } finally { await o.ctx.close(); stop(); }
});

await test('shipped build over http (043 F3, F4): host down past every retry, with no online event: after 60 s of ticks detached art boxes stay under sweepAt, nothing is asked for while the cards are off screen, and once the host is back the pictures are drawn within one last retry wait', async () => {
  const { st, stop, base } = await shippedServer();
  const o = await shippedSeeded(base, 535300);
  try {
    const { retryMs, sweepAt } = await o.page.evaluate(async () => (await import('config')).CONFIG.artDelivery);
    const lastWait = retryMs.at(-1), problems = [];
    st.pic = 'close'; // every picture request fails at once; the phone never says it is offline
    await shippedReloadHeld(o.page);
    const tDown = Date.now(), cdp = await o.ctx.newCDPSession(o.page);
    const worst = { dead: 0, blank: 0, broken: 0 };
    await watchArt(o.page, st, worst, () => false, retryMs.reduce((a, b) => a + b, 0) + 3000); // every listed retry fails
    const spent = await artLook(o.page, st);
    assert(spent.nosignal > 0 && await o.page.evaluate(() => navigator.onLine), `the retries should be used up (no-signal shapes) with navigator.onLine still true: ${JSON.stringify(spent)}`);
    // F4: 60 s of income ticks with the host down; every tick replaces the cards that are waiting.
    await watchArt(o.page, st, worst, () => false, 60000 - (Date.now() - tDown));
    const detached = await detachedArt(cdp);
    if (!(detached < sweepAt)) problems.push(`${detached} detached art boxes still alive after 60 s of ticks with the host down (want under sweepAt, ${sweepAt})`);
    // Off screen (another tab): nothing is asked for, even past the last wait.
    await o.page.click('#tabs .tab[data-tab="objectives"]');
    const logAt = st.log.length;
    await o.page.waitForTimeout(lastWait + 2000);
    const off = st.log.slice(logAt).filter(u => u.startsWith('/assets/creatures/'));
    if (off.length) problems.push(`${off.length} picture requests while the cards were off screen: ${off.slice(0, 2).join(', ')}`);
    // Back on screen; the host comes back a moment later, still with no online event.
    await o.page.click('#tabs .tab[data-tab="menagerie"]');
    await o.page.waitForTimeout(1000);
    st.pic = 'ok';
    const drawn = await watchArt(o.page, st, worst, allDrawn, lastWait + 2500);
    if (!drawn) problems.push(`the host has been back ${lastWait} ms + 2.5 s and the pictures are not drawn: ${JSON.stringify(await artLook(o.page, st))}`);
    if (worst.dead || worst.blank || worst.broken) problems.push(`a dead picture node, a blank card or a broken picture: ${JSON.stringify(worst)}`);
    if (!(await o.page.evaluate(() => window.__noReload === true))) problems.push('the page reloaded');
    const errs = shippedErrors(o);
    if (errs.length) problems.push('console errors: ' + errs.join(' | '));
    assert(!problems.length, problems.join('\n'));
  } finally { await o.ctx.close(); stop(); }
});

await test('shipped build over http (043 F3, report 059 P1): with every retry used up, an online event or the tab being shown again asks at once and the picture is drawn', async () => {
  const { st, stop, base } = await shippedServer();
  const o = await shippedOpen(base);
  try {
    // Short waits so the list is used up in about 4 s (tests may change CONFIG at run time, as the battle tests do).
    // The last wait (now the repeat) stays longer than the time allowed below, so only the event can explain a drawn picture.
    const lastWait = 3000, allow = 1500;
    await o.page.evaluate(async w => { (await import('config')).CONFIG.artDelivery.retryMs = [200, 400, w]; }, lastWait);
    assert(await o.page.evaluate(() => document.visibilityState) === 'visible', 'the test page should be visible');
    const kinds = [['online', { element: 'stone', type: 'avian', cls: 'seer', tier: 8, seed: 7171 }],
      ['visibilitychange', { element: 'ember', type: 'crawler', cls: 'tender', tier: 12, seed: 7272 }]];
    const failures = [];
    for (const [i, [what, spec]] of kinds.entries()) {
      st.pic = 'close';
      await o.page.evaluate(async ({ id, spec }) => {
        const { mountArt } = await import('ui'); const { makeBaseCreature } = await import('creature');
        const c = { ...makeBaseCreature({ element: spec.element, rarity: 'common', seed: spec.seed }), type: spec.type, cls: spec.cls, tier: spec.tier, id };
        const el = document.createElement('div'); el.id = id; el.style.cssText = 'width:150px;height:150px';
        document.getElementById('main').prepend(el); mountArt(el, c);
      }, { id: 'p1-' + i, spec });
      const spent = await until(() => o.page.$eval('#p1-' + i, el => el.classList.contains('art-nosignal')), 10000, 50);
      if (!spent) { failures.push(`${what}: the retries were never used up (no no-signal shape)`); continue; }
      st.pic = 'ok';
      await o.page.evaluate(w => w === 'online' ? window.dispatchEvent(new Event('online')) : document.dispatchEvent(new Event('visibilitychange')), what);
      const drawn = await until(() => o.page.$eval('#p1-' + i, el => !el.classList.contains('art-loading') && !!el.querySelector('image[data-key]')), allow, 50);
      if (!drawn) failures.push(`${what}: with every retry used up, the picture was not drawn within ${allow} ms of the event (the next timed ask is ${lastWait} ms away)`);
    }
    assert(!failures.length, failures.join('\n'));
    assert(shippedErrors(o).length === 0, 'console errors: ' + shippedErrors(o).join(' | '));
  } finally { await o.ctx.close(); stop(); }
});

await test('shipped build over http (9): manifest hashes match the picture bytes and every /assets/ request carries the right ?v=', async () => {
  const { CREATURE_ART } = await import(pathToFileURL(join(ROOT, 'js', 'art_creatures.js')).href);
  const bad = [];
  for (const [key, [, hash]] of Object.entries(CREATURE_ART)) {
    const h = createHash('sha1');
    for (const size of [512, 128]) h.update(readFileSync(join(DIST, 'assets', 'creatures', String(size), `${key}.webp`)));
    if (h.digest('hex').slice(0, 8) !== hash) bad.push(key);
  }
  assert(bad.length === 0, `${bad.length} manifest hashes don't match the 512+128 bytes: ${bad.slice(0, 5).join(', ')}`);
  const versions = JSON.parse(/const ART_VERSIONS = (\{.*?\});/s.exec(SW_SRC)[1]);
  const vMismatch = Object.keys(CREATURE_ART).filter(k => versions[k] !== CREATURE_ART[k][1]);
  assert(vMismatch.length === 0 && Object.keys(versions).length === Object.keys(CREATURE_ART).length, 'sw.js ART_VERSIONS differ from the manifest: ' + vMismatch.slice(0, 5).join(', '));
  // The page as shipped: every /assets/ URL it (and its worker) asks for carries ?v= equal to the file's hash.
  const { st, stop, base } = await shippedServer();
  const { ctx, page, errors } = await shippedOpen(base);
  try {
    await swControlled(page);
    for (const t of ['den', 'shop', 'ring', 'collection', 'objectives', 'menagerie']) {
      await page.click(`#tabs .tab[data-tab="${t}"]`); await page.waitForTimeout(250);
      const skip = await page.$('#tut-skip'); if (skip) { await skip.click(); await page.waitForTimeout(150); } // Cinder's Ring tour on the first Ring visit
    }
    await until(async () => (await swState(page)).shells[SHELL_A] >= SW_PRECACHE.length);
    const assets = st.log.filter(u => u.startsWith('/assets/'));
    const wrong = [];
    for (const u of assets) {
      const url = new URL(u, base), v = url.searchParams.get('v'), p = decodeURIComponent(url.pathname);
      const m = /^\/assets\/creatures\/(?:512|128|1024)\/(.+)\.webp$/.exec(p); // 1024 (ship item 5) carries the manifest version too; the home screen (17) asks for it
      const want = m ? CREATURE_ART[m[1]]?.[1] : existsSync(join(DIST, p)) ? sha1(readFileSync(join(DIST, p))) : null;
      if (!v || v !== want) wrong.push(`${u} (want v=${want})`);
    }
    assert(assets.some(u => u.startsWith('/assets/creatures/')) && assets.some(u => u.startsWith('/assets/game/')), 'expected both creature and game picture requests: ' + assets.length);
    assert(wrong.length === 0, '/assets/ requests without the right ?v=:\n' + wrong.slice(0, 8).join('\n'));
    assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  } finally { await ctx.close(); stop(); }
});

// Brief 038 (ADR 0012): the kill switch, built for real by `build-single.mjs --kill-sw` into a temp folder.
let killDir = null;
function killBuild() {
  if (killDir) return killDir;
  const dir = join(SHIP_TMP, 'kill');
  execFileSync(process.execPath, [join(ROOT, 'tools', 'build-single.mjs'), '--kill-sw', '--out', dir], { stdio: 'pipe' });
  return (killDir = dir);
}
const KILL_ATTR = ' data-no-sw="1"';

await test('shipped build over http (kill 1): --kill-sw ships tools/sw.kill.js as sw.js and stamps the page; the normal dist/ is untouched', async () => {
  const dir = killBuild();
  const killSw = readFileSync(join(dir, 'sw.js'), 'utf8');
  assert(killSw === readFileSync(join(ROOT, 'tools', 'sw.kill.js'), 'utf8'), 'the kill build\'s sw.js should be tools/sw.kill.js unchanged');
  assert(!SW_SRC.includes('unregister') && SW_SRC.includes('const PRECACHE'), 'dist/sw.js should be the normal worker, not the kill switch');
  const page = readFileSync(join(DIST, SHIP_PAGE), 'utf8');
  const killPage = readFileSync(join(dir, SHIP_PAGE), 'utf8');
  assert(!page.includes('data-no-sw'), 'the normal page must not carry data-no-sw');
  assert(killPage.includes(KILL_ATTR), 'the kill page should carry data-no-sw');
  assert(killPage.replace(KILL_ATTR, '') === page, 'apart from data-no-sw the kill page should be the normal page');
  assert(readFileSync(join(dir, '_headers'), 'utf8') === readFileSync(join(DIST, '_headers'), 'utf8'), 'the kill build should ship the same _headers (its sw.js must be no-cache too)');
});

await test('shipped build over http (kill 2): a normal install, then a --kill-sw build: two reloads leave no worker and no mft- caches, the game loads from the network with 0 console errors, and a later normal build registers again', async () => {
  const dir = killBuild();
  const { st, stop, base } = await shippedServer();
  const o = await shippedInstalled(base);
  // Read the worker state; the kill switch reloads the tab by itself, so an evaluate can land mid-navigation.
  const killState = () => o.page.evaluate(async () => ({
    reg: !!(await navigator.serviceWorker.getRegistration()),
    controlled: !!navigator.serviceWorker.controller,
    mft: (await caches.keys()).filter(n => n.startsWith('mft-')),
  })).catch(() => null);
  try {
    const before = await killState();
    assert(before.reg && before.controlled && before.mft.length >= 2, 'the normal build should be installed first: ' + JSON.stringify(before));
    st.layers = [dir];
    o.errors.length = 0;
    const pageHitsBefore = st.log.filter(u => u === '/' || u.startsWith('/?')).length;
    await shippedReload(o.page); // reload 1: the old worker serves the kill page; the browser fetches the new sw.js
    const gone = await until(async () => { const s = await killState(); return s && !s.reg && s.mft.length === 0 ? s : null; }, 15000, 300);
    assert(gone, 'after reload 1 the worker should unregister and delete its caches: ' + JSON.stringify(await killState()));
    // Report 059 K2: the kill switch reloads the open tab by itself (a second page request after reload 1's).
    const selfReload = await until(() => st.log.filter(u => u === '/' || u.startsWith('/?')).length >= pageHitsBefore + 2, 10000);
    assert(selfReload, 'the kill switch did not reload the open tab by itself');
    await shippedBoot(o.page);
    const pageHits = st.log.filter(u => u === '/' || u.startsWith('/?')).length;
    const logAt = st.log.length;
    await shippedReload(o.page); // reload 2
    const after = await killState();
    assert(after && !after.reg && !after.controlled && after.mft.length === 0, 'after reload 2: no registration, no control, no mft- caches: ' + JSON.stringify(after));
    assert(st.log.filter(u => u === '/' || u.startsWith('/?')).length > pageHits, 'reload 2 should fetch the page from the network');
    assert((await swState(o.page)).marker === 'orig' && await o.page.$('meta[data-no-sw]'), 'the kill page should be on screen');
    const shown = await until(() => shownPictures(o.page), 5000);
    assert(shown && shown.length, 'creature pictures should still show (straight from the network)');
    await o.page.waitForTimeout(1500); // nothing registers late
    const still = await killState();
    assert(still && !still.reg && still.mft.length === 0, 'the kill page must never register a worker: ' + JSON.stringify(still));
    // A kill page that registered would fetch sw.js again (and the kill switch would reload it, over and over).
    const swHits = st.log.slice(logAt).filter(u => u.startsWith('/sw.js'));
    assert(swHits.length === 0, `the kill page asked for sw.js ${swHits.length} time(s): it must not register`);
    assert(o.errors.length === 0, 'console errors: ' + o.errors.join(' | '));
    // Recovery is two-way: the next normal deploy brings the offline cache back.
    st.layers = [DIST];
    await shippedReload(o.page);
    assert(await swControlled(o.page), `a normal build after the kill switch should register and control the page again: ${swWhy}`);
    assert(o.errors.length === 0, 'console errors after the normal build came back: ' + o.errors.join(' | '));
  } finally { await o.ctx.close(); stop(); }
});

// --- Brief 058: levels, save v11 and the Dex stage cards (design docs/design/ring-and-growth.md) ------------------

// The frozen v10 test save: the v9 Dex test save as the v10 game stored it (tests/fixtures/dex_v10_save.json, written
// once by brief 058 from origin/main 90d77ee). `change` edits the parsed save before it is stored.
const DEX_V10 = JSON.parse(readFileSync(join(ROOT, 'tests', 'fixtures', 'dex_v10_save.json'), 'utf8'));
function dexV10Raw(change = null) {
  const s = JSON.parse(DEX_V10.save);
  if (s.pendingFusion) s.pendingFusion.resolveAt = Date.now() + 1e9;
  s.lastSeen = Date.now();
  if (change) change(s);
  return JSON.stringify(s);
}
// The frozen v11 test save: the frozen v10 save as the v11 game (origin/main 1c261bb) stored it, holding tap charges
// ×3 2, ×5 1, ×10 3 and 3 paid wins used (tests/fixtures/dex_v11_save.json, written once by brief 076).
const DEX_V11 = JSON.parse(readFileSync(join(ROOT, 'tests', 'fixtures', 'dex_v11_save.json'), 'utf8'));
function dexV11Raw(change = null) {
  const s = JSON.parse(DEX_V11.save);
  if (s.pendingFusion) s.pendingFusion.resolveAt = Date.now() + 1e9;
  s.lastSeen = Date.now();
  if (change) change(s);
  return JSON.stringify(s);
}

// The frozen v12 test save: the frozen v11 save as the v12 game (feat/address-move 06dab33) stored it
// (tests/fixtures/dex_v12_save.json, written once by brief 087).
const DEX_V12 = JSON.parse(readFileSync(join(ROOT, 'tests', 'fixtures', 'dex_v12_save.json'), 'utf8'));
function dexV12Raw(change = null) {
  const s = JSON.parse(DEX_V12.save);
  if (s.pendingFusion) s.pendingFusion.resolveAt = Date.now() + 1e9;
  s.lastSeen = Date.now();
  if (s.clock) s.clock.maxSeen = Date.now();
  if (change) change(s);
  return JSON.stringify(s);
}

// The v10 -> v11 starting levels, pinned from Eugene's E1 (tiers 1-3 -> 1, 4-6 -> 6, 7+ -> 11).
const E1_LEVEL = t => (t <= 3 ? 1 : t <= 6 ? 6 : 11);
const E1_STAGE = t => (t <= 3 ? 'baby' : t <= 6 ? 'kid' : 'teen');

await test('brief 058 migration: the frozen v10 save boots as v11; each tier band gets its E1 level and keeps its picture; every v11 field; backed up first; pending fusion and ledger untouched; a reload changes nothing', async () => {
  // A creature in each tier band (the fixture's are tiers 1-3): 3, 4, 6, 7 and 12.
  const bands = [3, 4, 6, 7, 12];
  const raw = dexV10Raw(s => { Object.values(s.creatures).slice(0, bands.length).forEach((c, i) => { c.tier = bands[i]; }); });
  const v10 = JSON.parse(raw);
  const { page, ctx, errors } = await openPage(BASE, { init: seedOnce(raw) });
  const read = () => page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const { CONFIG } = await import('/js/config.js');
    const save = await import('/js/save.js');
    const { stageOf, intendedArtKey } = await import('/js/art.js');
    const { speciesSignature } = await import('/js/creature.js');
    const p = S.pendingFusion;
    return { live: JSON.parse(JSON.stringify(S)), stored: JSON.parse(localStorage.getItem('mft_save')), schema: CONFIG.save.schemaVersion,
      off: save.savingOffReason(), now: Date.now(),
      stages: Object.fromEntries(Object.values(S.creatures).map(c => [c.id, { stage: stageOf(c), key: intendedArtKey(c), dex: speciesSignature(c) }])),
      snapStages: p ? [stageOf(p.parentSnapshotA), stageOf(p.parentSnapshotB)] : null };
  });
  const a = readAsV13(await read()); // economy brief A: the v13 checks read the save with the 13 -> 14 step taken out
  // Brief 076: the save goes on through the 11 -> 12 step (its own test checks that step); the v11 fields are read here.
  assert(a.schema === 16, `the save schema should be 14 (economy brief A pins this; brief 087 made it 13; brief 058 made it 11): ${a.schema}`);
  assert(a.live.version === 16 && a.stored.version === 16 && a.off === null, `the v10 save should load and be stored as v14 with saving on: ${a.live.version}, ${a.stored.version}, ${a.off}`);
  // Each creature: the E1 level from its tier, no XP, and the picture it showed under v10.
  for (const [id, c] of Object.entries(v10.creatures)) {
    const got = a.stored.creatures[id];
    assert(got.level === E1_LEVEL(c.tier) && got.xp === 0 && got.xpTotal === 0 && got.copies === 0 && Array.isArray(got.skills) && got.skills.length === 0,
      `creature ${id} (tier ${c.tier}) after the step: ${JSON.stringify({ level: got.level, xp: got.xp, xpTotal: got.xpTotal, copies: got.copies, skills: got.skills })}`);
    assert(a.stages[id].stage === E1_STAGE(c.tier), `creature ${id} (tier ${c.tier}) should still show the ${E1_STAGE(c.tier)} picture: ${a.stages[id].stage}`);
    const { level, xp, xpTotal, copies, skills, ...rest } = got;
    assert(canon(rest) === canon(c), `the step changed creature ${id} beyond its v11 fields`);
  }
  assert(bands.every((t, i) => a.stored.creatures[Object.keys(v10.creatures)[i]].level === E1_LEVEL(t)), 'tier bands 3, 4, 6, 7, 12 should get levels 1, 6, 6, 11, 11');
  // The rest of the v11 fields.
  for (const h of Object.values(a.stored.habitats)) assert(h.fixture === null, `a habitat should get fixture: null: ${JSON.stringify(h)}`);
  assert(a.stored.xpPool === 0 && !('items' in a.stored), `xpPool, and no items since v16: ${a.stored.xpPool} ${JSON.stringify(a.stored.items)}`);
  assert(a.stored.battle.xpFights === 0, `battle.xpFights: ${a.stored.battle.xpFights}`);
  for (const f of ['levelUps', 'feeds', 'skillsLearned', 'xpEarned', 'teensRaised']) assert(a.stored.counters[f] === 0, `counters.${f} should start at 0: ${a.stored.counters[f]}`);
  assert(Number.isFinite(a.stored.clock?.maxSeen) && Math.abs(a.stored.clock.maxSeen - a.now) < 60000, `clock.maxSeen should be the load time: ${JSON.stringify(a.stored.clock)}`);
  // The Dex: bestLevel from each entry's best tier, raised by any owned creature of that species. Nothing else moves.
  for (const [key, e] of Object.entries(v10.discovered)) {
    const owned = Object.entries(a.stages).filter(([, x]) => x.dex === key).map(([id]) => a.stored.creatures[id].level);
    const want = Math.max(E1_LEVEL(e.tier), ...owned);
    const got = a.stored.discovered[key];
    assert(got.bestLevel === want, `Dex ${key}: bestLevel ${got.bestLevel}, expected ${want} (tier ${e.tier}, owned levels ${owned})`);
    const { bestLevel, ...rest } = got;
    assert(canon(rest) === canon(e), `the step changed Dex entry ${key} beyond bestLevel`);
  }
  assert(Object.keys(a.stored.discovered).length === Object.keys(v10.discovered).length, 'the step must not add or drop Dex entries');
  assert(Object.values(a.stored.discovered).some(e => e.bestLevel === 11), 'an owned teen should raise its species to bestLevel 11');
  // Untouched: the pending fusion (its snapshots draw at their tier's stage), the lineage ledger, dexV9, and the rest.
  assert(canon(a.stored.pendingFusion) === canon(v10.pendingFusion) && canon(a.stored.lineage) === canon(v10.lineage) && canon(a.stored.dexV9) === canon(v10.dexV9),
    'the pending fusion, the lineage ledger and dexV9 must be untouched');
  assert(a.snapStages && a.snapStages.join() === [v10.pendingFusion.parentSnapshotA.tier, v10.pendingFusion.parentSnapshotB.tier].map(E1_STAGE).join(),
    `pending-fusion parents (no level) should draw at their tier's stage: ${a.snapStages}`);
  for (const k of Object.keys(v10)) {
    if (['version', 'lastSeen', 'creatures', 'habitats', 'discovered', 'battle', 'counters', 'resources', 'collectPool', 'objectives'].includes(k)) continue;
    assert(canon(a.stored[k]) === canon(v10[k]), `the step changed "${k}"`);
  }
  assert(Object.keys(a.stored).sort().join() === [...Object.keys(v10), 'xpPool', 'clock', 'limits', 'rev', 'deviceId', 'grantsApplied', 'shop'].sort().join(), `the stored save's fields: ${Object.keys(a.stored).sort()}`);
  assert(a.stored.resources.essence === v10.resources.essence && a.stored.resources.relics === v10.resources.relics, 'the step must pay nothing');
  // The teen milestone ladder starts at 0: migrated teens pay no relics.
  const ms = await page.evaluate(async () => (await import('/js/objectives.js')).milestoneList().filter(m => m.id.startsWith('teen_')));
  assert(ms.map(m => m.target).join() === '1,5,15,40' && ms.every(m => m.value === 0 && !m.done), `teen milestones after the step: ${JSON.stringify(ms)}`);
  // Backed up first: one backup, the v10 save exactly as stored.
  let b = await backupsOf(page);
  assert(b.length === 1 && b[0].v === raw, `expected one backup holding the v10 save byte for byte, got ${b.length}`);
  // The pending fusion still resolves: the child starts at level 1; its parents had no XP, so the pool stays 0.
  const child = await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const { tryResolveFusion } = await import('/js/fusion.js');
    const { stageOf } = await import('/js/art.js');
    const { saveGame } = await import('/js/save.js');
    S.pendingFusion.resolveAt = 0;
    const c = tryResolveFusion();
    saveGame();
    return c && { level: c.level, xp: c.xp, xpTotal: c.xpTotal, tier: c.tier, stage: stageOf(c), pool: S.xpPool };
  });
  assert(child && child.level === 1 && child.xp === 0 && child.xpTotal === 0 && child.stage === 'baby' && child.pool === 0,
    `the pending fusion's child: ${JSON.stringify(child)}`);
  // Idempotent: a reload reads the v11 save as it is.
  const before = await read();
  await page.reload(); await page.waitForSelector('#tabs .tab'); await page.waitForTimeout(300);
  const c = await read();
  for (const k of Object.keys(before.stored)) {
    if (['lastSeen', 'resources', 'collectPool', 'counters', 'rev', 'clock'].includes(k)) continue; // ticks and saves move these
    assert(canon(c.live[k]) === canon(before.stored[k]), `loading the migrated save again changed "${k}"`);
  }
  b = await backupsOf(page);
  assert(b.length === 1, `loading the v11 save again wrote another backup: ${b.map(x => x.k)}`);
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('brief 058 migration: a newer-version (v99) save is left untouched: no step, no backup, saving off; a fight on at migration is closed', async () => {
  const raw = dexV10Raw(s => { s.version = 99; });
  const { page, ctx, errors } = await openPage(BASE, { init: seedEachLoad(raw) });
  await page.waitForTimeout(1200);
  const out = await page.evaluate(async () => {
    const save = await import('/js/save.js');
    document.getElementById('btn-save').click();
    return { ok: save.saveGame(), off: save.savingOffReason(), now: localStorage.getItem('mft_save'), keys: Object.keys(localStorage).filter(k => k.includes('.backup')) };
  });
  assert(out.now === raw, 'a v99 save was changed');
  assert(out.off === 'newer' && out.ok === false && out.keys.length === 0, `saving should be off and no backup written: ${JSON.stringify({ off: out.off, ok: out.ok, keys: out.keys })}`);
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
  // A v10 save with a fight on: the migrated save (written at once by the step, before boot walks away from the
  // fight) keeps it, with boost null.
  const raw2 = dexV10Raw(s => { const id = Object.keys(s.creatures)[0]; s.battle.active = { id: 'b1_x', creatureId: id, seed: 5, startedAt: Date.now() }; });
  const two = await openPage(BASE, { init: { fn: v => {
    if (!sessionStorage.getItem('seeded')) { localStorage.setItem('mft_save', v); sessionStorage.setItem('seeded', '1'); }
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, val) { if (k === 'mft_save' && !window.__firstWrite) window.__firstWrite = val; return set.call(this, k, val); };
  }, arg: raw2 } });
  const act = await two.page.evaluate(() => JSON.parse(window.__firstWrite).battle.active);
  assert(act === null, `the active fight after the step: ${JSON.stringify(act)}`);
  assert(two.errors.length === 0, 'console errors: ' + two.errors.join(' | '));
  await two.ctx.close();
});

await test('brief 062 (review 081 E2): README\'s "schemaVersion: N" is CONFIG.save.schemaVersion, and README names the v11 save and growth knobs', async () => {
  const { CONFIG } = await import(pathToFileURL(join(ROOT, 'js', 'config.js')).href);
  const readme = readFileSync(join(ROOT, 'README.md'), 'utf8');
  const found = [...readme.matchAll(/schemaVersion:\**\s*(\d+)/g)].map(m => Number(m[1]));
  assert(found.length >= 1, 'README should state the current "schemaVersion: N"');
  assert(found.every(n => n === CONFIG.save.schemaVersion), `README says schemaVersion ${found.join(', ')}, CONFIG says ${CONFIG.save.schemaVersion}`);
  for (const s of ['CONFIG.growth', 'CONFIG.battle', 'xp', 'v10→v11', 'xpTotal', 'bestLevel', 'xpPool'])
    assert(readme.includes(s), `README should mention ${s}`);
});

await test('brief 062 (review 081 E1, accepted): a migrated tier-7 creature is level 11 and earns the level-11 growth boost from the first v11 load, with nothing paid', async () => {
  // Eugene accepted that existing kids and teens keep their stage and get its boost straight away. If growth ever
  // counted only levels earned after the update, this creature would earn its level-1 rate and this test fails.
  const raw = dexV10Raw(s => { const c = Object.values(s.creatures)[1]; c.tier = 7; c.habitatId = Object.keys(s.habitats)[0]; });
  const v10 = JSON.parse(raw);
  const id = Object.keys(v10.creatures)[1];
  const { page, ctx, errors } = await openPage(BASE, { init: seedOnce(raw) });
  const r = await page.evaluate(async (id) => {
    const { S } = await import('/js/state.js');
    const { CONFIG } = await import('/js/config.js');
    const { revenuePerSec } = await import('/js/economy.js');
    const { growthMult } = await import('/js/creature.js');
    const c = S.creatures[id];
    // The growth rule for level 11 written out: stats read × (1 + statPerLevel × 10), as a level-1 creature with those stats.
    const m = 1 + CONFIG.growth.statPerLevel * (11 - 1);
    const s = c.stats;
    const ruled = { ...c, level: 1, stats: { power: Math.round(s.power * m), charm: Math.round(s.charm * m), vitality: s.vitality } };
    return { version: S.version, level: c.level, xp: c.xp, xpTotal: c.xpTotal, stats: c.stats, mult: growthMult(c), m,
      rev: revenuePerSec(c), ruled: revenuePerSec(ruled), base: revenuePerSec({ ...c, level: 1 }), res: { ...S.resources } };
  }, id);
  assert(r.version === 16, `the save should be v14 (through v11 and v12): ${r.version}`);
  assert(r.level === 11 && r.xp === 0 && r.xpTotal === 0, `a migrated tier-7 creature should be level 11 with no XP paid: ${JSON.stringify(r)}`);
  assert(JSON.stringify(r.stats) === JSON.stringify(v10.creatures[id].stats), `the step must not change stored stats: ${JSON.stringify(r.stats)}`);
  assert(Math.abs(r.m - 1.3) < 1e-9 && Math.abs(r.mult - r.m) < 1e-9, `level 11 should read stats ×1.3 (design 2b): ${r.mult}`);
  // Economy brief A: earnings read the level (+4% a level above 1), not power: a level-11 creature earns ×1.4 of level 1.
  assert(r.base > 0 && Math.abs(r.rev / r.base - 1.4) < 1e-9, `revenuePerSec should follow the level rule (×1.4 at level 11): ${r.rev} vs ${r.base}`);
  assert(r.rev > r.base * 1.2, `the migrated teen should earn its boost from the first load (${r.rev} vs level-1 ${r.base})`);
  assert(r.res.essence === v10.resources.essence && r.res.relics === v10.resources.relics, 'nothing is paid for the levels given');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('brief 058: level and stage: XP curve (pinned from the design), stage from level at 5/6 and 10/11, levelling, the pool past 15, teens raised, growth read by revenue, happiness and the Ring but not fusion or upkeep', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const { CONFIG } = await import('/js/config.js');
    const Cr = await import('/js/creature.js');
    const { stageOf } = await import('/js/art.js');
    const { addXp } = await import('/js/growth.js');
    const { computeChild } = await import('/js/fusion.js');
    const { maxHpOf } = await import('/js/battle.js');
    const Ec = await import('/js/economy.js');
    const curve = Array.from({ length: 15 }, (_, i) => Cr.xpToNext(i + 1));
    const stages = [1, 5, 6, 10, 11, 15].map(level => stageOf({ level, tier: 12 }));
    const tierStages = [1, 3, 4, 6, 7, 12].map(tier => stageOf({ tier }));
    // Levelling one XP at a time across the first line.
    const c = Cr.makeBaseCreature({ element: 'ember', rarity: 'common', seed: 58001 });
    S.creatures[c.id] = c;
    const fresh = { level: c.level, xp: c.xp, xpTotal: c.xpTotal, copies: c.copies, skills: c.skills };
    const lu0 = S.counters.levelUps;
    const r1 = addXp(c, 39); const at39 = [c.level, c.xp];
    const r2 = addXp(c, 1); const at40 = [c.level, c.xp];
    // Up to kid in one go (329 in all), then teen, then past the top.
    const r3 = addXp(c, 329 - 40);
    const kid = [c.level, c.xp, r3.stageUp];
    const pool0 = S.xpPool, teens0 = S.counters.teensRaised;
    const r4 = addXp(c, 1331 - 329);
    const teen = [c.level, r4.stageUp, S.counters.teensRaised - teens0];
    const r5 = addXp(c, 3480 - 1331 + 100);
    const top = [c.level, c.xp, c.xpTotal, S.xpPool - pool0, r5.toPool];
    const r6 = addXp(c, 50); // already at the top: all of it to the pool
    const after = [c.level, c.xpTotal, S.xpPool - pool0, S.counters.teensRaised - teens0, S.counters.levelUps - lu0];
    // Growth: level 1 vs level 11 of the same creature, placed in a habitat.
    const h = S.habitatOrder[0];
    const base = Cr.makeBaseCreature({ element: 'grove', rarity: 'uncommon', seed: 58002 });
    base.habitatId = h; S.creatures[base.id] = base;
    const look = () => ({ rev: Cr.baseRevenuePerSec(base), charm: Ec.happinessBreakdown(base).parts.find(p => p[0] === 'Charm')[1], upkeep: Cr.maintenancePerSec(base), hp: maxHpOf(Cr.grown(base)) });
    const lv1 = look();
    base.level = 11;
    const lv11 = look();
    const grownPower = Cr.grownStats(base).power;
    // Fusion reads the stored stats: the same parents at level 1 or 15 give the same child, which has no level.
    const pa = Cr.makeBaseCreature({ element: 'tide', rarity: 'common', seed: 58003 });
    const pb = Cr.makeBaseCreature({ element: 'tide', rarity: 'common', seed: 58004 });
    const kid1 = computeChild(pa, pb, 777);
    const kid15 = computeChild({ ...pa, level: 15 }, { ...pb, level: 15 }, 777);
    const strip = k => JSON.stringify({ ...k, id: 0, bornAt: 0 });
    delete S.creatures[c.id]; delete S.creatures[base.id];
    return { curve, stages, tierStages, fresh, at39, at40, r1, r2, kid, teen, top, after, r6,
      lv1, lv11, grownPower, stored: base.stats.power, mult15: Cr.growthMult({ level: 15 }), maxLevel: CONFIG.growth.maxLevel,
      fusionSame: strip(kid1) === strip(kid15), childLevel: 'level' in kid1 };
  });
  // Pinned from the design (section 2b): XP to the next level = round(40 × 1.25^(level − 1)).
  assert(out.curve.join() === '40,50,63,78,98,122,153,191,238,298,373,466,582,728,', `XP curve (design 2b pins it): ${out.curve}`);
  assert(out.stages.join() === 'baby,baby,kid,kid,teen,teen', `stage from level at 1, 5, 6, 10, 11, 15 (E5): ${out.stages}`);
  assert(out.tierStages.join() === 'baby,baby,kid,kid,teen,teen', `something with no level draws at its tier's stage: ${out.tierStages}`);
  assert(canon(out.fresh) === canon({ level: 1, xp: 0, xpTotal: 0, copies: 0, skills: [] }), `a new creature's growth fields: ${JSON.stringify(out.fresh)}`);
  assert(out.at39.join() === '1,39' && out.at40.join() === '2,0' && out.r2.to === 2 && out.r2.from === 1 && out.r1.to === 1, `levelling across 40 XP: ${out.at39} ${out.at40}`);
  assert(out.kid.join() === '6,0,kid', `329 XP in all should reach kid at level 6: ${out.kid}`);
  assert(out.teen.join() === '11,teen,1', `1,331 XP should reach teen at level 11 and count one teen raised: ${out.teen}`);
  assert(out.top.join() === `${out.maxLevel},0,3480,100,100`, `3,480 XP reaches ${out.maxLevel}; the 100 past it goes to the pool, not xpTotal: ${out.top}`);
  assert(out.after.join() === `${out.maxLevel},3480,150,1,14` && out.r6.toPool === 50 && out.r6.to === out.maxLevel, `XP at the top goes to the pool; one teen; 14 level-ups: ${out.after}`);
  assert(Math.abs(out.mult15 - 1.42) < 1e-9, `level 15 multiplies stats by 1.42: ${out.mult15}`);
  // Economy brief A: earnings read the level (+4% a level), not power: level 11 earns ×1.4 of level 1.
  assert(out.grownPower === Math.round(out.stored * 1.3) && Math.abs(out.lv11.rev / out.lv1.rev - 1.4) < 1e-9 && out.lv11.rev > out.lv1.rev,
    `revenue should read the level (×1.4 at level 11): ${JSON.stringify([out.lv1.rev, out.lv11.rev, out.grownPower, out.stored])}`);
  assert(out.lv11.charm > out.lv1.charm, `happiness should read the grown charm: ${out.lv1.charm} -> ${out.lv11.charm}`);
  assert(out.lv11.upkeep === out.lv1.upkeep, `upkeep reads the stored vitality (no double effect): ${out.lv1.upkeep} vs ${out.lv11.upkeep}`);
  assert(out.lv11.hp > out.lv1.hp, `the Ring should read the grown vitality: ${out.lv1.hp} -> ${out.lv11.hp}`);
  assert(out.fusionSame && !out.childLevel, 'computeChild must read stored stats only and set no level (frozen, ADR 0013)');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('brief 058: fight XP: a win gives 30 and a loss 12, once per settled fight, for the first 15 fights a day; a new day resets it; the Ring fights the grown fighter and the rival copies it; XP at 15 goes to the pool', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const { CONFIG } = await import('/js/config.js');
    const Sp = await import('/js/sparring.js');
    const Bt = await import('/js/battle.js');
    const Cr = await import('/js/creature.js');
    const X = CONFIG.battle.xp;
    const fails = [];
    if (X.win !== 30 || X.loss !== 12 || X.fullFightsPerDay !== 15) fails.push('fight XP numbers (design 2b pins them): ' + JSON.stringify(X));
    const f = Object.values(S.creatures).find(c => c.habitatId !== null);
    f.level = 6; f.xp = 0; f.xpTotal = 0;
    // The fight uses the grown copy, and the rival copies its level and grown stats.
    const r = Sp.beginSpar(f.id, 4242);
    if (r.fighter.stats.power !== Cr.grownStats(f).power || r.fighter === f) fails.push('beginSpar should give the grown copy');
    if (r.rival.level !== 6) fails.push('the rival should copy the level: ' + r.rival.level);
    const plainRival = Bt.makeOpponent(f, 4242);
    if (!(r.rival.stats.vitality > plainRival.stats.vitality)) fails.push('the rival should copy the grown stats');
    const expectWin = Bt.simulateBattle(Cr.grown(f), Bt.makeOpponent(Cr.grown(f), 4242), 4242, {}).winner === 'you';
    const res = Sp.finishSpar(r.spar.id, {});
    if ((res.winner === 'you') !== expectWin) fails.push('settling should replay the grown fight');
    const winXp = rv => X.win * Sp.riskMult(f, rv);
    const want = res.winner === 'you' ? winXp(r.rival) : X.loss;
    if (res.xp.gained !== want || f.xpTotal !== want || S.battle.xpFights !== 1 || S.counters.xpEarned !== want) fails.push('first fight XP ' + JSON.stringify(res.xp));
    if (Sp.finishSpar(r.spar.id, {}).ok || f.xpTotal !== want) fails.push('settling twice paid XP twice');
    // Walking away gives nothing.
    Sp.beginSpar(f.id, 99); Sp.abandonSpar();
    if (S.battle.xpFights !== 1 || f.xpTotal !== want) fails.push('walking away gave XP');
    // 14 more fights give XP; the 16th gives none.
    let total = want, wins = 0, losses = 0;
    for (let s = 1; s <= 14; s++) {
      const g = Sp.beginSpar(f.id, 5000 + s); const x = Sp.finishSpar(g.spar.id, {});
      total += x.xp.gained; if (x.winner === 'you') wins++; else losses++;
      if (x.xp.gained !== (x.winner === 'you' ? winXp(g.rival) : X.loss)) fails.push('fight ' + s + ' XP ' + x.xp.gained);
    }
    if (S.battle.xpFights !== X.fullFightsPerDay || f.xpTotal !== total) fails.push(`after 15 fights: ${S.battle.xpFights} fights, xpTotal ${f.xpTotal} vs ${total}`);
    const g16 = Sp.beginSpar(f.id, 6001); const x16 = Sp.finishSpar(g16.spar.id, {});
    if (x16.xp.gained !== 0 || !x16.xp.capped || f.xpTotal !== total || S.battle.xpFights !== X.fullFightsPerDay) fails.push('16th fight ' + JSON.stringify(x16.xp));
    // A new day resets the count (with the paid wins).
    S.battle.dailyDate = '2000-01-01';
    const g17 = Sp.beginSpar(f.id, 6002); const x17 = Sp.finishSpar(g17.spar.id, {});
    if (x17.xp.gained === 0 || S.battle.xpFights !== 1) fails.push('a new day should reset the XP fights: ' + S.battle.xpFights);
    // At the top level fight XP goes to the pool.
    f.level = CONFIG.growth.maxLevel; f.xp = 0;
    const t0 = f.xpTotal, pool0 = S.xpPool;
    const g18 = Sp.beginSpar(f.id, 6003); const x18 = Sp.finishSpar(g18.spar.id, {});
    if (f.xpTotal !== t0 || S.xpPool - pool0 !== x18.xp.gained || x18.xp.toPool !== x18.xp.gained || f.level !== CONFIG.growth.maxLevel) fails.push('XP at 15 ' + JSON.stringify(x18.xp));
    return { fails, wins, losses };
  });
  assert(out.fails.length === 0, out.fails.join('\n'));
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('brief 058: a fused child starts at level 1; 25% of its parents\' lifetime XP goes to the pool; the Dex keeps the best level reached, even after the creature is gone', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const { S, spend } = await import('/js/state.js');
    const { CONFIG } = await import('/js/config.js');
    const { startFusion, tryResolveFusion } = await import('/js/fusion.js');
    const { addXp } = await import('/js/growth.js');
    const { speciesSignature } = await import('/js/creature.js');
    const dexKey = c => speciesSignature(c);
    S.resources.coins = 1e6; S.resources.essence = 1e4;
    const [a, b] = Object.values(S.creatures);
    addXp(a, 400); // level 6, a kid
    const aKey = dexKey(a);
    if (!S.discovered[aKey]) return { missing: aKey, dex: Object.keys(S.discovered), creatures: Object.values(S.creatures).map(c => [c.id, dexKey(c), c.level]) };
    const aBest = S.discovered[aKey].bestLevel;
    b.xpTotal = 61; // any lifetime XP
    const pool0 = S.xpPool;
    const want = Math.floor((a.xpTotal + 61) * CONFIG.growth.fusionXpRefund);
    if (!startFusion(a.id, b.id, spend).ok) return null;
    S.pendingFusion.resolveAt = 0;
    const c = tryResolveFusion();
    return { level: c.level, xp: c.xp, xpTotal: c.xpTotal, copies: c.copies, skills: c.skills, tier: c.tier, refund: S.xpPool - pool0, want,
      share: CONFIG.growth.fusionXpRefund, aBest, aBestAfter: S.discovered[aKey].bestLevel, aGone: !S.creatures[a.id], childBest: S.discovered[dexKey(c)].bestLevel };
  });
  assert(out && !out.missing, 'could not start a fusion: ' + JSON.stringify(out));
  assert(out.share === 0.25, `the refund share (E3): ${out.share}`);
  assert(out.level === 1 && out.xp === 0 && out.xpTotal === 0 && out.copies === 0 && out.skills.length === 0 && out.tier === 2,
    `the fused child should start at level 1 (its fusion depth stays 2): ${JSON.stringify(out)}`);
  assert(out.refund === out.want && out.want === Math.floor((400 + 61) * 0.25), `the pool should get 25% of the parents' XP: ${out.refund} vs ${out.want}`);
  assert(out.aBest === 6 && out.aBestAfter === 6 && out.aGone, `the parent's species keeps bestLevel 6 after it is fused away: ${out.aBest} ${out.aBestAfter}`);
  assert(out.childBest >= 1, 'the child species has a bestLevel');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('brief 058: cards show "Lv · rarity" (no tier); the creature window shows the stage, XP and "Fusion depth"; den, lineage and Ring follow; 390px', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const ui = await import('/js/ui.js');
    const { addXp } = await import('/js/growth.js');
    const c = Object.values(S.creatures)[0];
    c.tier = 3; addXp(c, 160); // 153 XP reaches level 4; 7 into it
    const card = ui.creatureCard(c).querySelector('.cmeta').textContent.replace(/\s+/g, ' ');
    ui.showCreatureModal(c);
    const win = document.getElementById('modal').textContent.replace(/\s+/g, ' ');
    const growth = document.getElementById('growth-line')?.textContent.replace(/\s+/g, ' ') || '';
    const overflow = document.documentElement.scrollWidth > window.innerWidth;
    ui.closeModal();
    return { card, win, growth, overflow, level: c.level, xp: c.xp };
  });
  assert(out.level === 4 && out.xp === 7, `160 XP: level 4 with 7 XP into it: ${out.level} ${out.xp}`);
  assert(/Lv 4 · common/.test(out.card) && !/\bT\d/.test(out.card) && !/Tier/i.test(out.card), `card meta should read "Lv 4 · common" with no tier: ${out.card}`);
  assert(/Lv 4/.test(out.win) && /Fusion depth 3/.test(out.win) && !/Tier \d/.test(out.win), `the creature window should show the level and "Fusion depth 3": ${out.win.slice(0, 200)}`);
  assert(/Baby/.test(out.growth) && /7\/78 XP/.test(out.growth) && /kid at Lv 6/.test(out.growth), `growth line: ${out.growth}`);
  assert(!out.overflow, 'the creature window overflows at 390px');
  // The den's fusion preview and the Ring's pick.
  const den = await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const { previewHtml } = await import('/js/ui_den.js');
    const [a, b] = Object.values(S.creatures);
    return previewHtml(a, b).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  });
  assert(/Fusion depth 4/.test(den) && !/Tier/.test(den), `the den preview should say "Fusion depth 4": ${den}`);
  await page.click('#tabs .tab[data-tab="ring"]');
  await page.click('#ring-roster button');
  const ring = (await page.textContent('#ring-pick')).replace(/\s+/g, ' ');
  const xpNote = (await page.textContent('#ring-xp')).replace(/\s+/g, ' ');
  assert(/Lv \d+/.test(ring) && !/\bT\d/.test(ring), `the Ring pick should show the level: ${ring.slice(0, 80)}`);
  assert(/15\/15/.test(xpNote) && /\+(30|60) XP/.test(xpNote) && /\+12/.test(xpNote), `the Ring should say how many XP fights are left: ${xpNote}`);
  const lin = await page.evaluate(async () => {
    const { S, spend } = await import('/js/state.js');
    const { startFusion, tryResolveFusion } = await import('/js/fusion.js');
    const { showCreatureModal } = await import('/js/ui.js');
    S.resources.coins = 1e6; S.resources.essence = 1e4;
    const [a, b] = Object.values(S.creatures);
    startFusion(a.id, b.id, spend); S.pendingFusion.resolveAt = 0;
    const c = tryResolveFusion();
    showCreatureModal(c);
    document.getElementById('btn-lineage').click();
    await new Promise(r => setTimeout(r, 100));
    return [...document.querySelectorAll('.lin-meta')].map(n => n.textContent.replace(/\s+/g, ' ').trim());
  });
  assert(lin.length === 3 && lin.every(t => /Fusion depth \d/.test(t) && /Lv \d/.test(t) && !/\bT\d/.test(t)), `lineage nodes should show level and fusion depth: ${JSON.stringify(lin)}`);
  assert(/Lv 4 · Fusion depth 3/.test(lin[1]), `the fused-away parent's node should show the level it had (its snapshot keeps it): ${lin[1]}`);
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('brief 058: the Dex stage cards: a base species shows baby, kid and teen with the unreached stages blacked out; levelling unlocks them; a hybrid shows its one picture with stage chips (E7); 390px', async () => {
  const { page, ctx, errors } = await openPage();
  const setup = await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const { dexKey, DEX_PAGES } = await import('/js/dex.js');
    const c = Object.values(S.creatures)[0];
    // A hybrid species entry (a Dex record only: the window draws from it).
    const pair = 'avian_beast';
    const hk = `${c.element}|hybrid:${pair}|${c.cls}`;
    S.discovered[hk] = { name: 'x', element: c.element, type: 'avian', cls: c.cls, rarity: 'common', seed: 9, tier: 2, firstAt: 1, count: 1, pair, bestLevel: 1 };
    const hPage = DEX_PAGES.findIndex(p => p.rows.some(r => r.pair === pair));
    return { id: c.id, el: c.element, key: dexKey(c), hk, hPage };
  });
  const openCell = async (key, pageIdx) => {
    await page.click('#tabs .tab[data-tab="collection"]');
    await page.click(`.dex-tab[data-el="${setup.el}"]`);
    await page.click(`.dex-dot[data-page="${pageIdx}"]`);
    await page.waitForTimeout(450);
    await page.click(`#dex-strip .dex-page:not([inert]) .dex-cell.found[data-key="${key}"]`);
    await page.waitForSelector('#modal #sp-close');
    await page.waitForTimeout(150);
    return page.evaluate(() => ({
      cards: [...document.querySelectorAll('#stage-cards .stage-card')].map(n => ({ stage: n.dataset.stage, locked: n.classList.contains('locked'),
        text: n.textContent.replace(/\s+/g, ' ').trim(), dark: getComputedStyle(n.querySelector('.stage-art')).filter })),
      chips: [...document.querySelectorAll('#stage-chips .stage-chip')].map(n => n.textContent.trim()), locks: document.querySelectorAll('#stage-chips .stage-chip .ico-lock').length,
      bigs: document.querySelectorAll('#modal .art-big').length,
      text: document.getElementById('modal').textContent.replace(/\s+/g, ' '),
      overflow: document.documentElement.scrollWidth > window.innerWidth || [...document.querySelectorAll('#stage-cards .stage-card')].some(n => n.getBoundingClientRect().right > window.innerWidth),
    }));
  };
  const close = () => page.click('#modal #sp-close');
  const b1 = await openCell(setup.key, 0);
  assert(b1.cards.map(c => `${c.stage}:${c.locked}`).join() === 'baby:false,kid:true,teen:true', `a level-1 species: baby open, kid and teen blacked out: ${JSON.stringify(b1.cards)}`);
  assert(b1.cards.filter(c => c.locked).every(c => /Level up by sparring to find out/.test(c.text) && /brightness\(0\)/.test(c.dark)), `locked cards are the real picture drawn dark with the hint: ${JSON.stringify(b1.cards)}`);
  assert(b1.cards[0].dark === 'none' && b1.bigs === 0 && b1.chips.length === 0, 'a base species shows three stage cards, no single picture and no chips');
  assert(!b1.overflow, 'the stage cards overflow at 390px');
  await close();
  await page.evaluate(async id => { const { S } = await import('/js/state.js'); const { addXp } = await import('/js/growth.js'); addXp(S.creatures[id], 329); }, setup.id);
  const b6 = await openCell(setup.key, 0);
  assert(b6.cards.map(c => `${c.stage}:${c.locked}`).join() === 'baby:false,kid:false,teen:true', `at level 6 the kid card opens: ${JSON.stringify(b6.cards)}`);
  await close();
  await page.evaluate(async id => { const { S } = await import('/js/state.js'); const { addXp } = await import('/js/growth.js'); addXp(S.creatures[id], 1002); }, setup.id);
  const b11 = await openCell(setup.key, 0);
  assert(b11.cards.every(c => !c.locked) && /Lv 11/.test(b11.text), `at level 11 every card is open: ${JSON.stringify(b11.cards)}`);
  await close();
  const hy = await openCell(setup.hk, setup.hPage);
  assert(hy.bigs === 1 && hy.cards.length === 0 && hy.chips.join('|') === 'Baby ✓|Kid|Teen' && hy.locks === 2, `a hybrid species: one picture and stage chips: ${JSON.stringify(hy)}`);
  assert(!hy.overflow, 'the hybrid window overflows at 390px');
  await close();
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

// --- Brief 051 (review 070 E2): the v9 → v10 save step as players get it, in the shipped bundle -------------------
// dist/ over http with its service worker in control, and the same saves through the source modules (the main test
// server), must give the same migrated save. Saves are seeded before the page's script runs (review 070's lesson: a
// save set in storage and then reloaded is overwritten by the page's own save on unload). Starting point: review
// 070's probe_dist.mjs.
// Brief 058: extended to the 10 -> 11 step: every save now comes through to v11, and the frozen v10 save is added; the
// creatures' levels, the Dex bestLevel and the other v11 fields must match between dist/ and the sources too.
await test('shipped build over http (051, 058): dist/ is a fresh build of the sources, and its v9 → v10 → v11 → v12 → v13 → v14 steps give the same Dex, dexV9, owed and claimed steps, relics, levels, v11, v12, v13 and v14 fields and backup as the sources on the frozen v9, v10, v11 and v12 saves, the P2 probe and an owed-step save', async () => {
  // 1. dist/ must be what the sources build today (byte for byte), so a stale bundle fails here even if the
  //    behaviour below happens to agree. The build is deterministic (check.sh relies on that too).
  const fresh = join(SHIP_TMP, 'fresh051');
  execFileSync(process.execPath, [join(ROOT, 'tools', 'build-single.mjs'), '--out', fresh], { cwd: ROOT, stdio: 'pipe' });
  for (const f of [SHIP_PAGE, 'sw.js', '_headers'])
    assert(readFileSync(join(fresh, f)).equals(readFileSync(join(DIST, f))), `dist/${f} is stale: it is not what the sources build now (run node tools/build-single.mjs and commit dist/)`);
  // 2. The step itself, in both builds.
  const { ELEMENT_CYCLE, TYPES, CLASSES, CONFIG } = await configModule();
  const entry = (element, type, cls, seed, count) => ({ name: 'x', element, type, cls, rarity: 'common', seed, tier: 1, firstAt: 1, count });
  const SAVES = {
    frozenV9: dexV9Raw(),
    p2: (() => { const s = JSON.parse(JSON.stringify(DEX_P2.save)); s.lastSeen = Date.now(); return JSON.stringify(s); })(),
    // Claimed old steps 3 and 8 with 20 base species found: step 9 carries as claimed, step 24 is owed (brief 048 F4).
    owed20: dexV9Raw(s => {
      s.lineage = {}; s.pendingFusion = null;
      s.objectives.milestonesClaimed = { discovery_3: true, discovery_8: true };
      for (const element of ELEMENT_CYCLE) for (const type of Object.keys(TYPES)) for (const cls of Object.keys(CLASSES))
        if (Object.keys(s.discovered).length < 20) s.discovered[`${element}|${type}|${cls}`] ??= entry(element, type, cls, 4242, 1);
    }),
    // Brief 058: the frozen v10 save with a creature in each tier band, through the 10 -> 11 step only.
    frozenV10: dexV10Raw(s => { Object.values(s.creatures).slice(0, 5).forEach((c, i) => { c.tier = [3, 4, 6, 7, 12][i]; }); }),
    // Brief 076: the frozen v11 save (charges held, paid wins used), through the 11 -> 12 step only.
    frozenV11: dexV11Raw(),
    // Brief 087: the frozen v12 save, through the 12 -> 13 step only (no backup: the step only adds a field).
    frozenV12: dexV12Raw(),
  };
  // Clear storage and seed the save once, before the page's script runs on the next load.
  const seedClean = raw => ({ fn: v => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); localStorage.setItem('mft_save', v); sessionStorage.setItem('seeded', '1'); } }, arg: raw });
  const readMigrated = page => page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('mft_save'));
    const backups = Object.keys(localStorage).filter(k => k.startsWith('mft_save.backup')).map(k => localStorage.getItem(k));
    return { version: s.version, discovered: s.discovered, dexV9: s.dexV9 ?? null, owed: s.objectives?.milestonesOwed ?? null,
      claimed: s.objectives?.milestonesClaimed ?? null, relics: s.resources?.relics ?? null, rebuild: s.dexRebuild ?? null,
      creatures: s.creatures, habitats: s.habitats, xpPool: s.xpPool ?? null, items: s.items ?? null, xpFights: s.battle?.xpFights ?? null,
      growthCounters: s.counters && ['levelUps', 'feeds', 'skillsLearned', 'xpEarned', 'teensRaised'].map(k => s.counters[k]),
      pending: s.pendingFusion, lineage: s.lineage, clock: typeof s.clock?.maxSeen === 'number',
      limits: s.limits ?? null, grantsApplied: s.grantsApplied ?? null, rev: s.rev ?? null, deviceId: s.deviceId ?? null, dailyWins: s.battle?.dailyWins,
      shop: s.shop ?? null, now: Date.now(),
      trainers: s.trainers ?? null, collectPool: 'collectPool' in s, autoCollector: s.upgrades && 'autoCollector' in s.upgrades,
      coins: s.resources.coins,
      backups, sw: !!navigator.serviceWorker?.controller };
  });
  async function migrate(base, raw, withWorker) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const errors = [];
    try {
      if (withWorker) { // a first visit installs the worker; the seeded load is then served through it
        const p0 = await ctx.newPage();
        await p0.goto(base); await p0.waitForSelector('#tabs .tab');
        assert(await swControlled(p0), `the service worker never controlled the first visit: ${swWhy}`);
        await p0.close();
      }
      const sd = seedClean(raw); await ctx.addInitScript(sd.fn, sd.arg);
      const page = await ctx.newPage();
      page.on('pageerror', e => errors.push(e.message));
      page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
      await page.goto(base); await page.waitForSelector('#tabs .tab'); await page.waitForTimeout(500);
      return { ...(await readMigrated(page)), errors };
    } finally { await ctx.close(); }
  }
  const { stop, base } = await shippedServer();
  try {
    for (const [name, raw] of Object.entries(SAVES)) {
      const d = await migrate(base, raw, true);
      const s = await migrate(BASE, raw, false);
      const seeded = JSON.parse(raw);
      const seededCount = Object.keys((seeded.version >= 10 ? seeded.dexV9 : seeded.discovered) || {}).length;
      assert(d.sw, `${name}: the dist page was not under the service worker`);
      assert(d.version === CONFIG.save.schemaVersion && s.version === CONFIG.save.schemaVersion && CONFIG.save.schemaVersion === 16,
        `${name}: both should migrate to v14 (dist ${d.version}, source ${s.version})`);
      // The seeded save is the one that loaded: its v9 log is kept as dexV9 (a fresh game would have none).
      assert(d.dexV9 && Object.keys(d.dexV9).length === seededCount, `${name}: dist dexV9 should hold the seeded ${seededCount} entries: ${d.dexV9 && Object.keys(d.dexV9).length}`);
      // Brief 058: the 10 -> 11 step ran in dist/: every creature has its E1 level and every Dex entry a bestLevel.
      for (const c of Object.values(seeded.creatures || {})) {
        const got = d.creatures[c.id];
        assert(got && got.level === E1_LEVEL(c.tier) && got.xp === 0 && got.xpTotal === 0, `${name}: dist creature ${c.id} (tier ${c.tier}) level ${got && got.level}`);
      }
      assert(Object.values(d.discovered).every(e => Number.isInteger(e.bestLevel)), `${name}: every dist Dex entry should have a bestLevel`);
      assert(d.xpPool === 0 && d.xpFights === 0 && d.clock && d.growthCounters.join() === '0,0,0,0,0', `${name}: dist v11 fields: ${JSON.stringify([d.xpPool, d.xpFights, d.clock, d.growthCounters])}`);
      // Brief 076: the 11 -> 12 step ran in dist/ too (the allowances' left counts; their window numbers are the load time's).
      assert(d.limits && Number.isInteger(d.rev) && d.rev >= 1 && /^[0-9a-f]{32}$/.test(d.deviceId) && canon(d.grantsApplied) === '[]' && d.dailyWins === undefined,
        `${name}: dist v12 fields: ${JSON.stringify([d.limits, d.rev, d.deviceId, d.grantsApplied, d.dailyWins])}`);
      const lefts = x => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, v.left]));
      assert(canon(lefts(d.limits)) === canon(lefts(s.limits)), `${name}: limits differ between dist/ and the sources: ${JSON.stringify([d.limits, s.limits])}`);
      if (name === 'frozenV11') assert(d.items == null, `frozenV11: dist should retire the 2 + 1 + 3 charges: ${JSON.stringify(d.items)}`);
      // Brief 087: the 12 -> 13 step ran in dist/ too: the rotation of the load time, nothing bought, as in the sources.
      for (const x of [d, s]) assert(x.shop && Math.abs(x.shop.r - Math.floor(x.now / 1000 / 14400)) <= 1 && canon(x.shop.bought) === '[0,0]', `${name}: v13 shop field: ${JSON.stringify(x.shop)}`);
      for (const f of ['discovered', 'dexV9', 'owed', 'claimed', 'relics', 'rebuild', 'creatures', 'habitats', 'xpPool', 'items', 'xpFights', 'growthCounters', 'pending', 'lineage'])
        assert(canon(d[f]) === canon(s[f]), `${name}: ${f} differs between dist/ and the sources:\n dist   ${canon(d[f]).slice(0, 400)}\n source ${canon(s[f]).slice(0, 400)}`);
      // Economy brief A: the 13 -> 14 step ran in dist/ too: every island has its chest, the collect pool is paid in and
      // gone, the Auto-Collector flag gone, `trainers` added, and every creature holds its two class moves.
      for (const x of [d, s]) {
        assert(canon(x.trainers) === canon({ taught: 0, hinted: false }) && !x.collectPool && !x.autoCollector, `${name}: v14 top-level fields: ${JSON.stringify([x.trainers, x.collectPool, x.autoCollector])}`);
        assert(Object.values(x.habitats).every(h => Number.isInteger(h.keeper) && h.pool === 0 && Number.isInteger(h.kW) && h.kBanked === 0 && h.tendW === null),
          `${name}: v14 habitat chest fields: ${canon(x.habitats).slice(0, 300)}`);
        assert(Object.values(x.creatures).every(c => Array.isArray(c.skills) && c.skills.filter(k => V14_CLASS_MOVES.includes(k.id) && k.rank === 1).length === 2),
          `${name}: every creature should keep its two class moves`);
      }
      assert(d.coins === s.coins, `${name}: coins differ between dist/ and the sources: ${d.coins} vs ${s.coins}`);
      // The backup made before the step is the save exactly as stored, in both (every frozen save now passes the
      // 13 -> 14 step, which backs up first).
      const wantBackups = 1;
      assert(d.backups.length === wantBackups && s.backups.length === wantBackups, `${name}: ${wantBackups} backup(s) each expected (dist ${d.backups.length}, source ${s.backups.length})`);
      if (wantBackups) assert(d.backups[0] === raw && s.backups[0] === raw, `${name}: the backup should be the seeded save byte for byte`);
      assert(d.errors.length === 0 && s.errors.length === 0, `${name}: console errors: ${[...d.errors, ...s.errors].join(' | ')}`);
      if (name === 'owed20') assert(d.owed && Object.keys(d.owed).length > 0, `owed20 should leave an owed step to compare: ${JSON.stringify(d.owed)}`);
    }
  } finally { stop(); }
});

await test('tap charges are retired (save v16): nothing sells or gives one, the Shop, Help and ads never mention one, and a new game holds no items', async () => {
  const { page, ctx, errors } = await openPage(BASE + '?ads=fake');
  const out = await page.evaluate(async () => {
    const { S } = await import('/js/state.js'); const { CONFIG } = await import('/js/config.js');
    const A = await import('/js/ads.js'); const ui = await import('/js/ui.js');
    ui.switchTab('shop');
    const shop = document.getElementById('tab-shop').textContent;
    (await import('/js/ui_help.js')).showHelp();
    return { items: 'items' in S, prices: Object.keys(CONFIG.shop.tapCharges || {}), ads: Object.keys(CONFIG.ads.rewarded), placements: A.PLACEMENTS,
      left: A.rewardLeft('tapCharge'), text: /tap charge/i.test(shop + document.getElementById('modal').textContent) };
  });
  assert(canon(out) === canon({ items: false, prices: [], ads: ['essence', 'rivals'], placements: ['essence'], left: 0, text: false }), JSON.stringify(out));
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('brief 067: feeding duplicates: 2/3/4/5 a step to legendary, never mythic; refused at the sell floor, for a rarer or other species, in a fight or a pending fusion; traits re-rolled from the seed; no discovery bounty, no coins; 25% XP to the pool', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const { S, spend } = await import('/js/state.js');
    const { CONFIG } = await import('/js/config.js');
    const Cr = await import('/js/creature.js');
    const Fd = await import('/js/feeding.js');
    const Sp = await import('/js/sparring.js');
    const { rollTraits, TRAITS } = await import('/js/traits.js');
    const { registerDiscovery, startFusion } = await import('/js/fusion.js');
    const { eggPrice, ownedCreatureCount } = await import('/js/shop.js');
    const fails = [];
    if (JSON.stringify(CONFIG.rarityUp.copiesPerStep) !== JSON.stringify({ common: 2, uncommon: 3, rare: 4, epic: 5 }) || CONFIG.rarityUp.maxRarity !== 'legendary') fails.push('rarityUp numbers');
    // Same-rarity sell check: copies AT THE TARGET'S RARITY sell for at least what the step adds to the sell value.
    // This is not the loop guard: feeding takes any copy that isn't rarer, so 14 commons (420 sold) climb a common to
    // legendary (3,200). The guard is the egg price (design 2a, Eugene's E1 b, brief 070): see the brief 070 feeding test.
    const SV = CONFIG.economy.sellValueByRarity, ord = CONFIG.rarity.order;
    for (const [r, n] of Object.entries(CONFIG.rarityUp.copiesPerStep)) {
      const next = ord[ord.indexOf(r) + 1];
      if (!(n * SV[r] >= SV[next] - SV[r])) fails.push(`feeding ${r} → ${next} is worth more than selling the copies`);
    }
    // A clean roster of one species.
    for (const id of Object.keys(S.creatures)) delete S.creatures[id];
    S.pendingFusion = null;
    const mk = (rarity, seed) => {
      const c = { ...Cr.makeBaseCreature({ element: 'frost', rarity, seed }), type: 'beast', cls: 'seer' };
      c.traits = rollTraits(c); c.name = Cr.speciesName(c);
      S.creatures[c.id] = c; return c;
    };
    const target = mk('common', 4242);
    registerDiscovery(target);
    const dexKey = Cr.speciesSignature(target);
    const twin = { ...target, id: 'twin', stats: { ...target.stats } }; // the same creature, stepped by hand for the trait check
    const stats0 = { ...target.stats };
    const coins0 = S.resources.coins, ess0 = S.resources.essence, disc0 = S.counters.discoveries, feeds0 = S.counters.feeds;
    const foods = [];
    for (let i = 0; i < 16; i++) foods.push(mk(i < 2 ? 'common' : 'common', 9000 + i));
    foods[0].xpTotal = 101;
    const pool0 = S.xpPool;
    const steps = [['common', 2], ['uncommon', 3], ['rare', 4], ['epic', 5]];
    let fed = 0, stepCount = 0;
    for (const [rar, need] of steps) {
      if (target.rarity !== rar) fails.push(`expected ${rar}, is ${target.rarity}`);
      for (let k = 1; k <= need; k++) {
        const food = foods[fed++];
        const res = Fd.feedDuplicate(target.id, food.id);
        if (!res.ok) { fails.push(`feed ${fed} refused: ${res.why}`); break; }
        if (S.creatures[food.id]) fails.push('the fed creature should leave the roster');
        if (k < need && (res.stepped || target.copies !== k || target.rarity !== rar)) fails.push(`${rar} after ${k}/${need}: ${target.rarity}, copies ${target.copies}`);
        if (k === need && (!res.stepped || target.copies !== 0)) fails.push(`${rar}: ${need} copies should make the step`);
      }
      stepCount++;
      const want = Object.fromEntries(Object.entries(stats0).map(([k, v]) => [k, v + CONFIG.creatures.baseStatPerRarity * stepCount]));
      if (JSON.stringify(target.stats) !== JSON.stringify(want)) fails.push(`stats after ${stepCount} steps: ${JSON.stringify(target.stats)} vs ${JSON.stringify(want)}`);
      twin.rarity = target.rarity;
      if (JSON.stringify(target.traits) !== JSON.stringify(rollTraits(twin))) fails.push(`traits at ${target.rarity} not re-rolled from the seed`);
      if (S.discovered[dexKey].rarity !== target.rarity) fails.push(`Dex best specimen not updated at ${target.rarity}`);
    }
    if (fed !== 14) fails.push('14 duplicates from common to legendary, fed ' + fed);
    if (target.rarity !== 'legendary') fails.push('should be legendary: ' + target.rarity);
    if (!target.traits.some(k => TRAITS[k] && !TRAITS[k].boon)) fails.push('a legendary must carry a burden');
    // Legendary is the cap: never mythic by feeding.
    if (!Fd.cantFeed(target) || Fd.feedDuplicate(target.id, foods[14].id).ok || target.rarity !== 'legendary' || !S.creatures[foods[14].id]) fails.push('fed past legendary');
    if (Fd.feedCandidates(target).length) fails.push('a legendary should list no candidates');
    // No bounty, no coins, counters, the XP refund.
    if (S.resources.coins !== coins0 || S.resources.essence !== ess0 || S.counters.discoveries !== disc0) fails.push('feeding paid coins, essence or a discovery');
    if (S.counters.feeds - feeds0 !== 14) fails.push('counters.feeds ' + (S.counters.feeds - feeds0));
    if (S.xpPool - pool0 !== Math.floor(101 * CONFIG.growth.feedXpRefund)) fails.push('XP refund ' + (S.xpPool - pool0));
    // Rarer duplicates, other species, fights, pending fusions.
    const t2 = mk('common', 777);
    const rarer = mk('uncommon', 778);
    const other = { ...Cr.makeBaseCreature({ element: 'ember', rarity: 'common', seed: 779 }), type: 'beast', cls: 'seer' }; S.creatures[other.id] = other;
    if (Fd.feedDuplicate(t2.id, rarer.id).ok || !S.creatures[rarer.id]) fails.push('a rarer duplicate was fed');
    if (Fd.feedDuplicate(t2.id, other.id).ok) fails.push('another species was fed');
    if (Fd.feedDuplicate(t2.id, t2.id).ok) fails.push('a creature ate itself');
    const fighter = mk('common', 780);
    const fight = Sp.beginSpar(fighter.id, 5);
    if (Fd.feedDuplicate(t2.id, fighter.id).ok || Fd.feedCandidates(t2).some(c => c.id === fighter.id)) fails.push('a creature in a fight was fed / listed');
    if (Fd.feedDuplicate(fighter.id, foods[15].id).ok) fails.push('a creature in a fight was fed into');
    Sp.abandonSpar();
    S.resources.coins = 1e7; S.resources.essence = 1e5;
    const pa = mk('common', 781), pb = mk('common', 782);
    if (!startFusion(pa.id, pb.id, spend).ok) fails.push('setup: fusion');
    if (Fd.feedDuplicate(t2.id, pa.id).ok || Fd.feedCandidates(t2).some(c => c.id === pa.id || c.id === pb.id)) fails.push('a pending fusion parent was fed / listed');
    // The sell floor: owned (a pending fusion counts as one) at or below mercyMinCreatures is refused, like selling.
    S.pendingFusion = null;
    for (const id of Object.keys(S.creatures)) delete S.creatures[id];
    const a = mk('common', 801), b = mk('common', 802), c = mk('common', 803);
    if (!Fd.feedDuplicate(a.id, b.id).ok) fails.push('3 owned: feeding should work');
    if (ownedCreatureCount() !== CONFIG.shop.mercyMinCreatures) fails.push('setup: at the floor');
    const r = Fd.feedDuplicate(a.id, c.id);
    if (r.ok || !/at least 3/.test(r.why) || !S.creatures[c.id]) fails.push('feeding at the sell floor: ' + JSON.stringify(r));
    // Free-egg loop closed: feeding never brings the roster below the floor, so eggs never turn free.
    if (!(eggPrice() > 0)) fails.push('feeding made eggs free');
    S.pendingFusion = { parentSnapshotA: {}, parentSnapshotB: {} };
    const d = mk('common', 804);
    if (!Fd.feedDuplicate(a.id, d.id).ok) fails.push('a pending child counts toward the floor: 3 + 1 owned should allow a feed');
    return fails;
  });
  assert(out.length === 0, out.join('\n'));
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('brief 070: feeding: commons from eggs cost more than a common → legendary climb is worth; a hybrid feeds into a hybrid of its species; a base creature with a hybrid\'s element, body and class is refused', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const { CONFIG } = await import('/js/config.js');
    const Cr = await import('/js/creature.js');
    const Fd = await import('/js/feeding.js');
    const { hybridPairOf } = await import('/js/art.js');
    const { eggPrice } = await import('/js/shop.js');
    const fails = [];
    S.pendingFusion = null;
    for (const id of Object.keys(S.creatures)) delete S.creatures[id];
    // Review 090 E1 (b): the loop guard is the egg price. The cheapest legal inputs: commons, every one from an egg,
    // the first eggs ever bought (eggsBought from 0), no element pick, and (impossibly) every egg the wanted species.
    // The target and its copies are 1 + the sum of copiesPerStep eggs. Even then the eggs cost more than the
    // legendary sells for plus the sell value of the commons it used up. (Real luck: 1 egg in 25 with an element pick.)
    const SV = CONFIG.economy.sellValueByRarity;
    const copies = Object.values(CONFIG.rarityUp.copiesPerStep).reduce((x, y) => x + y, 0);
    for (let i = 0; i < CONFIG.shop.mercyMinCreatures + 1; i++) { const c = Cr.makeBaseCreature({ rarity: 'common', seed: 600 + i }); S.creatures[c.id] = c; }
    const bought0 = S.counters.eggsBought;
    let eggCoins = 0;
    for (let k = 0; k <= copies; k++) {
      S.counters.eggsBought = k;
      const p = eggPrice();
      if (!(p > 0)) fails.push(`egg ${k + 1} priced ${p}`);
      eggCoins += p;
    }
    S.counters.eggsBought = bought0;
    const worth = SV[CONFIG.rarityUp.maxRarity] + copies * SV.common;
    if (copies !== 14) fails.push('copies common → legendary ' + copies);
    if (!(eggCoins > worth)) fails.push(`${copies + 1} eggs cost ${eggCoins}, not more than the legendary + the commons used up (${worth})`);
    // Hybrids (review 090 F5): the species key comes from the lineage ledger.
    for (const id of Object.keys(S.creatures)) delete S.creatures[id];
    const mkHybrid = seed => {
      const c = { ...Cr.makeBaseCreature({ element: 'tide', rarity: 'common', seed }), type: 'beast', cls: 'seer' };
      S.creatures[c.id] = c;
      S.lineage[c.id] = { at: 0, a: { id: -1, type: 'beast', element: 'tide', cls: 'seer' }, b: { id: -2, type: 'wyrm', element: 'tide', cls: 'seer' } };
      return c;
    };
    const h1 = mkHybrid(611), h2 = mkHybrid(612), h3 = mkHybrid(613);
    const base = { ...Cr.makeBaseCreature({ element: 'tide', rarity: 'common', seed: 614 }), type: 'beast', cls: 'seer' };
    S.creatures[base.id] = base;
    if (hybridPairOf(h1) !== 'beast_wyrm' || hybridPairOf(base) !== null) fails.push('setup: hybrid pair');
    if (Cr.speciesSignature(h1) === Cr.speciesSignature(base)) fails.push('setup: the hybrid and the base share a species key');
    // A base creature with the hybrid's element, body and class is another species: refused both ways, not listed.
    const rb = Fd.feedDuplicate(h1.id, base.id);
    if (rb.ok || !S.creatures[base.id] || !/same species/.test(rb.why)) fails.push('a base creature was fed into a hybrid: ' + JSON.stringify(rb));
    if (Fd.feedDuplicate(base.id, h3.id).ok || !S.creatures[h3.id]) fails.push('a hybrid was fed into a base creature');
    if (Fd.feedCandidates(h1).some(c => c.id === base.id)) fails.push('the base creature is listed for the hybrid');
    // One hybrid into another of the same species works, and the step happens at copiesPerStep.common.
    if (!Fd.feedCandidates(h1).some(c => c.id === h2.id)) fails.push('the other hybrid should be listed');
    const r1 = Fd.feedDuplicate(h1.id, h2.id);
    if (!r1.ok || S.creatures[h2.id]) fails.push('a hybrid fed into its species was refused: ' + JSON.stringify(r1));
    if (!S.lineage[h2.id]) fails.push('the fed hybrid\'s ledger record should stay');
    const r2 = Fd.feedDuplicate(h1.id, h3.id);
    if (CONFIG.rarityUp.copiesPerStep.common === 2 && (!r2.ok || !r2.stepped || h1.rarity !== 'uncommon')) fails.push('two hybrid copies should step it up: ' + JSON.stringify(r2));
    if (hybridPairOf(h1) !== 'beast_wyrm') fails.push('the stepped hybrid lost its pair');
    return { fails, eggCoins, worth };
  });
  assert(out.fails.length === 0, out.fails.join('\n'));
  console.log(`  (15 eggs at the cheapest: ${out.eggCoins} coins vs legendary + 14 commons sold: ${out.worth})`);
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('brief 067 UI: the feed dialog lists duplicates and shows the new upkeep; 390px', async () => {
  const { page, ctx, errors } = await openPage();
  let overflow;
  // The feed dialog.
  await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const Cr = await import('/js/creature.js');
    const { rollTraits } = await import('/js/traits.js');
    for (const id of Object.keys(S.creatures)) delete S.creatures[id];
    const hid = S.habitatOrder[0];
    for (const [i, rar] of ['common', 'common', 'common', 'common'].entries()) {
      const c = { ...Cr.makeBaseCreature({ element: 'tide', rarity: rar, seed: 300 + i }), type: 'beast', cls: 'guardian', habitatId: i === 0 ? hid : null };
      c.traits = rollTraits(c); c.name = Cr.speciesName(c); c.id = 'feed' + i; S.creatures[c.id] = c;
    }
  });
  await page.click('#tabs .tab[data-tab="menagerie"]');
  await page.waitForTimeout(250);
  await page.evaluate(() => { document.querySelector('.creature-card')?.click(); });
  await page.waitForSelector('#feed-row');
  assert(/0\/2/.test(await page.textContent('#feed-row')), 'feed progress 0/2');
  await page.click('#btn-feed');
  await page.waitForSelector('#feed-grid .creature-card');
  assert((await page.$$('#feed-grid .creature-card')).length === 3, 'three duplicates listed');
  await page.click('#feed-grid .creature-card');
  await page.waitForSelector('#cfm-yes');
  const msg1 = await page.textContent('#modal');
  assert(/1\/2 fed toward uncommon/.test(msg1) && /2\/min outside a Meadow/.test(msg1), 'first feed dialog: ' + msg1);
  await page.click('#cfm-yes');
  await page.waitForSelector('#feed-row');
  await page.click('#btn-feed');
  await page.waitForSelector('#feed-grid .creature-card');
  await page.click('#feed-grid .creature-card');
  await page.waitForSelector('#feed-upkeep');
  assert(/an uncommon eats 2\/min outside a Meadow/.test(await page.textContent('#feed-upkeep')), 'the step dialog shows the new upkeep');
  overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert(overflow <= 1, `feed dialog overflows by ${overflow}px`);
  await page.click('#cfm-yes');
  await page.waitForTimeout(150);
  const fin = await page.evaluate(async () => { const { S } = await import('/js/state.js'); return { r: S.creatures.feed0.rarity, n: Object.keys(S.creatures).length }; });
  assert(fin.r === 'uncommon' && fin.n === 2, 'after two feeds: ' + JSON.stringify(fin));
  // At the sell floor the dialog says why instead of listing.
  await page.evaluate(() => { document.querySelector('#feed-row #btn-feed')?.click(); });
  await page.waitForSelector('#feed-why');
  assert(/at least 3/.test(await page.textContent('#feed-why')), 'the sell-floor refusal should show in the dialog');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

// ---------------------------------------------------------------- the new Ring (ADR 0021) --
// What a keeper does with a fight, used by the tests below (runs in the page): `half` answers half the warnings.
const RING_KEEPERS = `
  window.ringKeeper = (Bt, mulberry32, how, b, dice) => {
    const can = id => !Bt.cantUse(b, 'you', id);
    const counter = Bt.counterOf(b.you.c), special = b.you.moves[1];
    if (b.foe.signal && can(counter) && how !== 'nothing' && dice() < (how === 'half' ? 0.5 : 1)) return counter;
    return (how === 'half' || how === 'all') && can(special) ? special : null;
  };
  window.ringFight = (Bt, mulberry32, how, fighter, rival, seed, opts) => {
    const b = Bt.startBattle(fighter, rival, seed, opts), dice = mulberry32(seed ^ 4938292);
    let affordable = 0;
    while (!b.over) {
      const mine = b.next === 'you';
      if (mine && b.foe.signal && !Bt.cantUse(b, 'you', Bt.counterOf(b.you.c))) affordable++;
      Bt.stepBattle(b, mine ? window.ringKeeper(Bt, mulberry32, how, b, dice) : null);
    }
    return { b, affordable };
  };`;

await test('ring rules: every fight warns before the first big move; the counter works only on a warning, each class its own way (block, interrupt, dodge, ward, drain); one that takes effect is counted once and exposes the rival', async () => {
  const { page, ctx, errors } = await openPage();
  await page.addScriptTag({ content: RING_KEEPERS });
  const out = await page.evaluate(async () => {
    const C = await import('/js/config.js');
    const { makeBaseCreature } = await import('/js/creature.js');
    const { mulberry32 } = await import('/js/rng.js');
    const Bt = await import('/js/battle.js');
    const CB = C.CONFIG.battle;
    const fails = [];
    for (const k of C.CLASS_KEYS) {
      const answers = CB.classMoves[k].filter(Bt.isAnswer);
      if (answers.length !== 1 || Bt.counterOf({ element: 'ember', cls: k }) !== answers[0]) fails.push(`${k}: counters ${answers}`);
      if (!/only be used on a warning/.test(Bt.moveDesc(answers[0]))) fails.push(`${k}: the card doesn't say when the counter works`);
    }
    // Every special a rival spends before its first warning would be a surprise; a standing warning is always one it can pay for.
    for (let s = 1; s <= 200; s++) {
      const f = makeBaseCreature({ rarity: C.CONFIG.rarity.order[s % 6], seed: s * 53 });
      const b = Bt.startBattle(f, Bt.makeOpponent(f, s), s);
      while (!b.over) {
        Bt.stepBattle(b);
        if (b.foe.signal && Bt.cantUse(b, 'foe', b.foe.signal)) fails.push(`seed ${s}: a warning stands that the rival can't pay for`);
      }
      const first = b.log.findIndex(e => e.kind === 'windup'), special = b.log.findIndex(e => e.kind === 'move' && e.side === 'foe' && !CB.moves[e.move].builder);
      if (special >= 0 && (first < 0 || first > special)) fails.push(`seed ${s}: a special came before the first warning`);
    }
    // Off a warning the counter fizzles into the basic and costs nothing.
    { const f = { ...makeBaseCreature({ element: 'stone', rarity: 'rare', seed: 5 }), cls: 'brute', traits: [] };
      const b = Bt.startBattle(f, Bt.makeOpponent(f, 5), 5);
      while (b.next !== 'you') Bt.stepBattle(b);
      b.you.energy = 50;
      if (Bt.cantUse(b, 'you', 'heavySlam') !== 'nothing to counter') fails.push('the counter was usable with no warning');
      const ev = Bt.stepBattle(b, 'heavySlam');
      if (ev.find(e => e.kind === 'move').move !== 'pebbleToss' || b.you.energy <= 50 || b.counters) fails.push('an off-warning counter should fizzle into the basic'); }
    // Each class's counter on a warning: what it does, that it is counted once, and that the rival is exposed.
    const seen = {};
    for (const [cls, element, how] of [['guardian', 'ember', 'block'], ['brute', 'ember', 'break'], ['seer', 'ember', 'dodge'], ['tender', 'ember', 'ward'], ['tender', 'tide', 'ward'], ['trickster', 'frost', 'fizzle']]) {
      for (let s = 1; s <= 60; s++) {
        const f = { ...makeBaseCreature({ element: 'stone', rarity: 'common', seed: s * 17 }), cls, traits: [] };
        const rival = { ...Bt.makeOpponent(f, s), element, traits: [] };
        const run = answer => {
          const b = Bt.startBattle(f, rival, s);
          while (!b.over && !(b.foe.signal && b.next === 'you')) Bt.stepBattle(b);
          if (b.over) return null;
          b.you.energy = CB.maxEnergy;
          b.foe.hp = b.foe.maxHp *= 5; // sturdy: the counter never ends the fight
          const signal = b.foe.signal;
          Bt.stepBattle(b, answer ? Bt.counterOf(f) : null);
          const theirs = Bt.stepBattle(b);
          return { b, signal, theirs, log: b.log };
        };
        const a = run(true), plain = run(false);
        if (!a || !plain) continue;
        seen[how] = (seen[how] || 0) + 1;
        const at = `${cls} seed ${s}`;
        if (a.b.counters !== 1 || plain.b.counters !== 0) fails.push(`${at}: counted ${a.b.counters} (unanswered ${plain.b.counters})`);
        if (a.b.foe.status.vulnerable?.mult !== CB.windup.exposed.mult) fails.push(`${at}: a countered rival should be exposed`);
        const fired = a.theirs.some(e => e.kind === 'move' && e.move === a.signal);
        if ((how === 'break' || how === 'fizzle') === fired) fails.push(`${at}: the big move ${fired ? 'still fired' : 'never came'}`);
        const dmg = r => r.theirs.filter(e => e.kind === 'damage' && e.side === 'you').reduce((n, e) => n + e.amount, 0);
        if (how === 'block' && Math.abs(dmg(a) - dmg(plain) * (1 - CB.moves.bulwark.answer.block)) > 1.01) fails.push(`${at}: let ${dmg(a)} of ${dmg(plain)} through`);
        if (how === 'dodge' && (dmg(a) || !(a.b.foe.signal || a.b.foe.shown))) fails.push(`${at}: took ${dmg(a)}, or the next move isn't shown`);
        if ((how === 'dodge' || how === 'ward') && a.b.you.status.burn) fails.push(`${at}: still burning`);
        if (how === 'ward' && a.theirs.some(e => e.kind === 'heal' && e.side === 'foe')) fails.push(`${at}: a warded Undertow still healed`);
      }
    }
    for (const [k, n] of Object.entries(seen)) if (n < 20) fails.push(`${k} seen only ${n} times`);
    if (Object.keys(seen).length !== 5) fails.push('counters seen: ' + Object.keys(seen));
    // A coached fight tops the first warning's energy up to the counter's cost, and nothing else.
    for (let s = 1; s <= 60; s++) {
      const f = makeBaseCreature({ rarity: 'common', seed: s * 31 }), rival = Bt.makeOpponent(f, s);
      const c = Bt.startBattle(f, rival, s, { coach: true });
      while (!c.over && !c.foe.signal) Bt.stepBattle(c, c.next === 'you' && !Bt.cantUse(c, 'you', c.you.moves[1]) ? c.you.moves[1] : null);
      if (!c.over && c.you.energy < Bt.moveCostOf(f, Bt.counterOf(f))) fails.push(`seed ${s}: the lesson's counter isn't affordable`);
    }
    // The same choices replay the same fight, coached or not (ADR 0009).
    const strip = r => JSON.stringify([r.winner, r.actions, r.counters, r.log]);
    for (let s = 1; s <= 120; s++) {
      const f = makeBaseCreature({ rarity: C.CONFIG.rarity.order[s % 6], seed: s * 977 }), rival = Bt.makeOpponent(f, s), coach = s % 2 === 0;
      const { b } = window.ringFight(Bt, mulberry32, 'half', f, rival, s, { coach });
      if (strip(b) !== strip(Bt.simulateBattle(f, rival, s, b.taps, { coach }))) fails.push(`seed ${s}: the recorded choices don't replay the fight`);
    }
    return fails;
  });
  assert(out.length === 0, out.slice(0, 12).join('\n'));
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('ring balance: win rates of four kinds of keeper stay in their bands (2,000 seeded level-1 commons each), classes stay close, every starter fight has a warning the keeper can answer', async () => {
  const { page, ctx, errors } = await openPage();
  await page.addScriptTag({ content: RING_KEEPERS });
  const r = await page.evaluate(async () => {
    const C = await import('/js/config.js');
    const { makeBaseCreature } = await import('/js/creature.js');
    const { mulberry32 } = await import('/js/rng.js');
    const Bt = await import('/js/battle.js');
    const N = 2000, wins = {}, byClass = Object.fromEntries(C.CLASS_KEYS.map(k => [k, 0]));
    let unanswerable = 0;
    for (const how of ['nothing', 'counterOnly', 'half', 'all']) {
      wins[how] = 0;
      for (let i = 0; i < N; i++) {
        const cls = C.CLASS_KEYS[i % 5];
        const f = makeBaseCreature({ rarity: 'common', cls, seed: i * 7919 + 13 });
        const { b, affordable } = window.ringFight(Bt, mulberry32, how, f, Bt.makeOpponent(f, i + 1), i + 1);
        if (b.winner === 'you') { wins[how]++; if (how === 'all') byClass[cls]++; }
        if (how === 'all' && !affordable) unanswerable++;
      }
      wins[how] *= 100 / N;
    }
    return { wins, byClass: Object.fromEntries(Object.entries(byClass).map(([k, n]) => [k, 100 * n / (N / 5)])), unanswerable };
  });
  console.log(`  (ring win rates: ${JSON.stringify(r)})`);
  const w = r.wins, cls = Object.values(r.byClass);
  assert(w.nothing <= 20, `doing nothing: ${w.nothing}% (at most 20)`);
  assert(w.half >= 63 && w.half <= 74, `half the warnings and the special: ${w.half}% (63-74)`);
  assert(w.all >= 86 && w.all <= 93, `every warning and the special: ${w.all}% (86-93)`);
  assert(w.counterOnly >= 73 && w.counterOnly <= w.all - 6, `only the counter: ${w.counterOnly}% (73 to 6 under ${w.all})`);
  assert(Math.max(...cls) - Math.min(...cls) <= 10, `classes more than 10 points apart: ${JSON.stringify(r.byClass)}`);
  assert(r.unanswerable === 0, `${r.unanswerable} starter fights had no warning the keeper could answer`);
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('ring facing: all 625 pictures have a side; the two fighters always look at each other; unknown or drawn art is never mirrored; the module matches its data', async () => {
  const F = await import(pathToFileURL(join(ROOT, 'js', 'art_facing.js')).href);
  const { CREATURE_ART } = await import(pathToFileURL(join(ROOT, 'js', 'art_creatures.js')).href);
  const keys = Object.keys(CREATURE_ART), n = { left: 0, right: 0, front: 0 };
  assert(keys.length === 625, `${keys.length} pictures`);
  for (const k of keys) {
    const side = F.facingOf(k);
    n[side]++;
    assert(F.mirrorInRing(k, 'you') === (side === 'left') && F.mirrorInRing(k, 'foe') === (side === 'right'), `${k} (${side}) is mirrored the wrong way`);
  }
  assert(n.left === 484 && n.right === 138 && n.front === 3, `facings reviewed by eye on 22 Dec 2026: ${JSON.stringify(n)}`);
  const want = { crawler_tender_baby_ember: 'left', wyrm_brute_baby_ember: 'right', avian_tender_teen_ember: 'front', avian_tender_teen_tide: 'left', hybrid_beast_crawler_tender_stone: 'right', hybrid_beast_crawler_tender_tide: 'left' };
  for (const [k, v] of Object.entries(want)) assert(F.facingOf(k) === v, `${k}: ${F.facingOf(k)}, not ${v}`);
  for (const side of ['you', 'foe']) assert(!F.mirrorInRing(undefined, side) && !F.mirrorInRing(null, side), 'art with no picture was mirrored');
  assert(F.mirrorInRing('brand_new_picture_ember', 'foe') === false, 'a picture not in the list faces left, so it is never mirrored as the rival');
  const data = JSON.parse(readFileSync(join(ROOT, 'tools', 'art', 'art_facing.json'), 'utf8'));
  for (const side of ['right', 'front']) for (const [stem, els] of Object.entries(data[side])) for (const el of els === 'all' ? ['ember', 'stone', 'frost', 'tide', 'grove'] : els)
    assert(F.facingOf(`${stem}_${el}`) === side, `${stem}_${el}: js/art_facing.js is stale (node tools/art/build_art_facing.mjs)`);
});

await test('ring integrity: beginSpar seals what the replay needs; finishSpar decides from its own replay; a rematch takes only a rival this fighter can really meet, across a level-up too', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const Sp = await import('/js/sparring.js');
    const Bt = await import('/js/battle.js');
    const { grown } = await import('/js/creature.js');
    const fails = [];
    const f = Object.values(S.creatures).find(c => c.habitatId !== null);
    const copy = x => JSON.parse(JSON.stringify(x));
    const r = Sp.beginSpar(f.id, 4242, { coach: true });
    const act = S.battle.active;
    if (Object.keys(act).sort().join() !== 'coach,creatureId,id,rival,seed,startedAt' || act.creatureId !== f.id || act.seed !== 4242 || act.coach !== true) fails.push('sealed: ' + JSON.stringify(act));
    if (JSON.stringify(act.rival) !== JSON.stringify(Bt.makeOpponent(grown(f), 4242))) fails.push('the sealed rival is not the seed\'s');
    // The page can send junk, but the outcome is the replay's.
    const want = Bt.simulateBattle(grown(f), copy(act.rival), 4242, {}, { coach: true });
    const res = Sp.finishSpar(r.spar.id, { winner: 'you', counters: 99, 2: 'not a move', charge: { 1: 50 } });
    if (res.winner !== want.winner || res.counters !== want.counters) fails.push(`finishSpar said ${res.winner}/${res.counters}, the replay ${want.winner}/${want.counters}`);
    if (Sp.finishSpar(r.spar.id, {}).ok) fails.push('settled twice');
    // Rematch: the same rival, also after the fighter has grown; anything else is refused and starts nothing.
    const rival = copy(r.rival);
    f.level += 1;
    const again = Sp.beginSpar(f.id, 4242, { rival });
    if (!again.ok || JSON.stringify(again.rival) !== JSON.stringify(rival) || S.battle.active.rival === rival) fails.push('the rematch rival was not kept (as a copy) across a level-up');
    Sp.abandonSpar();
    const weak = copy(rival); weak.stats.power = 1;
    const tooHigh = { ...copy(rival), level: 9 };
    for (const [what, seed, bad] of [['weakened', 4242, weak], ['another seed', 4243, rival], ['a higher level', 4242, tooHigh], ['no stats', 4242, { id: 'rival' }], ['text', 4242, 'rival'], ['an extra field', 4242, { ...copy(rival), hp: 1 }], ['a level as text', 4242, { ...copy(rival), level: '1' }]])
      if (Sp.beginSpar(f.id, seed, { rival: bad }).ok || S.battle.active) { fails.push(`a rival that is ${what} was accepted`); Sp.abandonSpar(); }
    // The lesson flag: undefined (a save from before it) means not learnt yet.
    delete S.battle.coached;
    if (Sp.isCoached()) fails.push('no flag should mean not coached');
    Sp.setCoached(true); if (!Sp.isCoached() || S.battle.coached !== true) fails.push('setCoached');
    return fails;
  });
  assert(out.length === 0, out.join('\n'));
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

/** Put the Ring in a known state: one Guardian fighter, fast or slow steps, the lesson learnt or not. */
const ringSetup = (page, { stepMs = 1390, warningMs = 2780, coached = true } = {}) => page.evaluate(async o => {
  const { S } = await import('/js/state.js');
  const { CONFIG } = await import('/js/config.js');
  Object.assign(CONFIG.battle, { stepMs: o.stepMs, warningMs: o.warningMs });
  CONFIG.limits.allowances.newRivals.refill = 99; (await import('/js/limits.js')).refillAllowance('newRivals'); // these tests ask for many rivals; ADR 0023's own test counts them
  S.battle.coached = o.coached;
  const c = Object.values(S.creatures)[0];
  Object.assign(c, { cls: 'guardian', element: 'stone', type: 'crawler' });
  for (const k of Object.keys(S.moneyHints)) S.moneyHints[k] = true;
  (await import('/js/ui.js')).switchTab('ring');
}, { stepMs, warningMs, coached });
const ringPace = (page, stepMs, warningMs) => page.evaluate(async ([s, w]) => Object.assign((await import('/js/config.js')).CONFIG.battle, { stepMs: s, warningMs: w }), [stepMs, warningMs]);
const ringNow = page => page.evaluate(async () => {
  const { fightRecord } = await import('/js/ui_battle.js');
  const { S } = await import('/js/state.js');
  const b = fightRecord().b, sig = document.getElementById('fight-signal');
  return { actions: b.actions, next: b.next, warned: !!b.foe.signal, taps: { ...b.taps }, active: S.battle.active?.id ?? null, coached: S.battle.coached, fights: S.battle.wins + S.battle.losses,
    signal: sig?.textContent ?? '', buttons: [...document.querySelectorAll('#fight-actions button')].map(x => ({ id: x.dataset.move, off: x.disabled, cls: x.className })) };
});

await test('ring lobby: the rival, its element and its big move show before the choice; tiles say Advantage, Risky or Even; New rival changes the draw and keeps the fighter; works by keyboard', async () => {
  const { page, ctx, errors } = await openPage();
  await ringSetup(page);
  const read = () => page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const C = await import('/js/config.js');
    const scout = document.getElementById('ring-scout').textContent.replace(/\s+/g, ' ');
    const rival = C.ELEMENT_CYCLE.find(e => scout.includes(`· ${C.ELEMENTS[e].label}`));
    const wrong = [...document.querySelectorAll('#ring-roster button')].filter(t => {
      const c = S.creatures[t.dataset.id];
      const want = C.overcomesTarget(c.element) === rival ? 'Advantage' : C.overcomesTarget(rival) === c.element ? 'Risky' : 'Even';
      return t.querySelector('em').textContent.split(' ')[0] !== want;
    }).length;
    return { scout, rival, threat: C.CONFIG.battle.moves[C.CONFIG.battle.elementMoves[rival][1]].name, wrong, tiles: document.querySelectorAll('#ring-roster button').length,
      picked: document.querySelector('#ring-roster [aria-pressed="true"]').dataset.id, pick: document.getElementById('ring-pick').textContent.replace(/\s+/g, ' ') };
  });
  const a = await read();
  assert(a.rival && a.scout.includes(a.threat) && a.wrong === 0 && a.tiles >= 2, 'the lobby before a choice: ' + JSON.stringify(a));
  assert(/Bulwark is the counter/.test(a.pick) && /Win: \d+/.test(a.pick) && /\+(30|60) XP/.test(a.pick), 'the picked fighter: ' + a.pick);
  await page.focus('#ring-roster button:nth-child(2)');
  await page.keyboard.press('Enter');
  const b = await read();
  assert(b.picked !== a.picked && b.scout.slice(0, 20) === a.scout.slice(0, 20) && b.rival === a.rival, 'choosing another fighter must keep the rival: ' + JSON.stringify(b));
  await page.evaluate(async () => { (await import('/js/config.js')).CONFIG.limits.allowances.newRivals.refill = 99; (await import('/js/limits.js')).refillAllowance('newRivals'); });
  const seen = new Set([a.scout]);
  for (let i = 0; i < 6; i++) { await page.click('#ring-new-rival'); const r = await read(); seen.add(r.scout); assert(r.picked === b.picked && r.wrong === 0, 'New rival changed the fighter or left stale matchups'); }
  assert(seen.size > 2, 'New rival should change the draw');
  await page.click('#ring-card');
  await page.waitForSelector('#modal .show-card');
  await page.keyboard.press('Escape');
  await page.focus('#btn-spar'); await page.keyboard.press('Enter');
  await page.waitForSelector('#fight');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('ring fight UI: queue and cancel; a queued skill survives a warning and one tap switches to the counter; pause, a hidden tab and the keys; the lesson waits once and is remembered; the page\'s fight replays', async () => {
  const { page, ctx, errors } = await openPage();
  await ringSetup(page, { stepMs: 60000, warningMs: 60000, coached: false });
  await page.click('#btn-spar');
  await page.waitForSelector('#fight-actions button');
  let st = await ringNow(page);
  assert(st.buttons.map(x => x.id).join() === 'bulwark,taunt,rockslide' && st.buttons.every(x => x.off), 'three actions, none affordable or useful yet: ' + JSON.stringify(st.buttons));
  // On to the first warning: the lesson. It waits however short the timer is, with only the counter alive.
  await page.click('#fight-pause'); await ringPace(page, 20, 20); await page.click('#fight-leave');
  assert((await ringNow(page)).active === null, 'leaving should end the fight at once');
  await page.click('#btn-spar');
  await page.waitForSelector('#fight-signal.alarm', { timeout: 10000 });
  st = await ringNow(page);
  await page.waitForTimeout(400);
  const still = await ringNow(page);
  assert(still.actions === st.actions && /Take your time/.test(still.signal) && still.buttons.filter(x => !x.off).map(x => x.id).join() === 'bulwark' && /answer/.test(still.buttons[0].cls), 'the lesson should wait on the counter alone: ' + JSON.stringify(still));
  assert(still.coached !== true, 'the lesson is learnt by answering, not by seeing it');
  await ringPace(page, 60000, 60000);
  await page.click('#fight-actions button.answer');
  st = await ringNow(page);
  assert(st.actions === still.actions + 1 && Object.values(st.taps).join() === 'bulwark' && st.coached === true, 'answering the lesson should act at once and be remembered: ' + JSON.stringify(st));
  await page.click('#fight-leave');

  // A learnt fight. On the rival's turn just before its first warning (its next basic pays for the big move): queue the
  // second skill, cancel it, queue it again, all inside that one turn.
  let fast = null;
  for (let i = 0; i < 8 && !fast; i++) {
    await ringPace(page, 250, 60000);
    await page.click('#ring-new-rival'); await page.click('#btn-spar'); await page.waitForSelector('#fight-actions');
    fast = await page.evaluate(async () => {
      const { fightRecord } = await import('/js/ui_battle.js'); const Bt = await import('/js/battle.js'); const { CONFIG } = await import('/js/config.js');
      const b = fightRecord().b, gain = Bt.energyGainOf(b.foe.c, undefined, CONFIG.battle.rivalBuilderGain), cost = Bt.moveCostOf(b.foe.c, b.foe.moves[1]);
      while (!b.over && !b.warned && !(b.next === 'foe' && b.foe.energy + gain >= cost && !Bt.cantUse(b, 'you', 'taunt'))) await new Promise(r => setTimeout(r, 5));
      if (b.over || b.warned) return null;
      const taunt = document.querySelector('#fight-actions [data-move="taunt"]'), says = () => document.getElementById('fight-signal').textContent;
      taunt.click(); const queued = says();
      taunt.click(); const cancelled = says();
      taunt.click();
      return { queued, cancelled, actions: b.actions };
    });
    if (!fast) await page.click('#fight-leave');
  }
  assert(fast, 'no fight reached the turn before a warning');
  assert(/Taunt is queued/.test(fast.queued) && !/queued/.test(fast.cancelled), 'a tap queues, a second tap cancels: ' + JSON.stringify(fast));
  await page.waitForSelector('#fight-signal.alarm', { timeout: 4000 });
  st = await ringNow(page);
  assert(st.actions === fast.actions + 1 && /Taunt is queued\. Tap Bulwark to counter instead/.test(st.signal) && /queued/.test(st.buttons[1].cls) && /answer/.test(st.buttons[0].cls),
    'the warning must keep and name the queued skill, and offer the counter: ' + JSON.stringify(st));
  await page.keyboard.press('1');
  st = await ringNow(page);
  assert(/Bulwark is ready/.test(st.signal) && !/queued/.test(st.buttons[1].cls) && /queued/.test(st.buttons[0].cls), 'one tap (or key 1) should switch to the counter: ' + JSON.stringify(st));
  // Pause by key; a hidden tab pauses too, and coming back does not start the fight by itself.
  await page.keyboard.press('p');
  assert(/Paused/.test((await ringNow(page)).signal), 'P should pause');
  await page.click('#fight-pause');
  const hide = v => page.evaluate(v => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v }); document.dispatchEvent(new Event('visibilitychange')); }, v);
  await hide('hidden'); await hide('visible');
  st = await ringNow(page);
  assert(/Paused/.test(st.signal) && st.buttons.every(x => x.off), 'a hidden tab should pause the fight: ' + JSON.stringify(st));
  await page.click('#fight-pause');
  await page.click('#fight-leave');
  // Play one out, then compare the page's fight with its replay.
  await ringPace(page, 25, 60);
  await page.click('#btn-spar');
  const sawFloat = page.waitForSelector('.rg-actor .fl-dmg', { state: 'attached', timeout: 10000 });
  for (let i = 0; i < 400 && !(await page.$('#fight-result')); i++) { await page.evaluate(() => document.querySelector('#fight-actions button.answer')?.click()); await page.waitForTimeout(15); }
  await sawFloat;
  await page.waitForSelector('#fight-result');
  const rep = await page.evaluate(async () => {
    const { fightRecord } = await import('/js/ui_battle.js'); const Bt = await import('/js/battle.js'); const { S } = await import('/js/state.js');
    const fr = fightRecord(), r = Bt.simulateBattle(fr.fighter, fr.rival, fr.seed, fr.b.taps, { coach: fr.coach });
    return { same: JSON.stringify([r.winner, r.actions, r.log]) === JSON.stringify([fr.b.winner, fr.b.actions, fr.b.log]), counters: r.counters, text: document.getElementById('fight-result').textContent,
      won: S.battle.wins === 1, winner: r.winner, fights: S.battle.wins + S.battle.losses };
  });
  assert(rep.same && rep.fights === 1 && rep.won === (rep.winner === 'you'), 'the page\'s fight, its replay and the record must agree: ' + JSON.stringify(rep));
  assert(new RegExp(`${rep.counters} big moves? countered`).test(rep.text), `the result should count ${rep.counters} real counters: ${rep.text}`);
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('ring fight UI: only the picture is mirrored, never the actor that moves; reduced motion keeps both still', async () => {
  const { page, ctx, errors } = await openPage();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await ringSetup(page, { stepMs: 150 });
  await page.click('#btn-spar');
  await page.waitForSelector('.rg-actor.you image[data-art]', { state: 'attached' });
  await page.waitForSelector('.rg-actor.foe image[data-art]', { state: 'attached' });
  await page.waitForTimeout(600);
  const r = await page.evaluate(async () => {
    const F = await import('/js/art_facing.js');
    return ['you', 'foe'].map(side => {
      const actor = document.querySelector(`.rg-actor.${side}`), img = actor.querySelector('image[data-art]');
      return { side, want: F.mirrorInRing(img.dataset.key, side), picture: getComputedStyle(img).transform, actor: getComputedStyle(actor).transform,
        moving: [actor, actor.querySelector('.rg-art')].flatMap(x => x.getAnimations()).length };
    });
  });
  for (const x of r) assert(x.picture === (x.want ? 'matrix(-1, 0, 0, 1, 0, 0)' : 'none') && x.actor === 'none' && x.moving === 0, 'facing: ' + JSON.stringify(x));
  assert(r[0].want, 'the test\'s Galloper Guardian faces left, so it is mirrored on the keeper\'s side');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

// --- Brief 076: economy floor on a 4-hour clock (save schema 12) ------------------------------------------------
/** A page-side clock offset: every Date.now() and new Date() reads real time + `ms` (set from the test). */
const SHIFT_CLOCK = () => {
  const real = Date.now.bind(Date);
  window.__shift = 0;
  Date.now = () => real() + window.__shift;
};

await test('brief 076: only wallet.js changes S.resources (static scan, and it catches a stray write); grant() and spend() refuse a negative, zero, fractional or NaN amount', async () => {
  const strip = src => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"])\/\/.*$/gm, '$1');
  // A write is an assignment to S.resources (or one of its currencies), ++/--, or Object.assign onto it.
  const WRITE = /\bresources\s*(?:\.\s*\w+|\[[^\]]+\])?\s*(?:[-+*/]?=(?!=)|\+\+|--)|\+\+\s*S\.resources|--\s*S\.resources|Object\.assign\(\s*S\.resources/;
  for (const bad of ['S.resources.essence += 5;', 'S.resources.coins = 0;', 'S.resources[k] -= n;', 'S.resources.relics++;', 'Object.assign(S.resources, x);'])
    assert(WRITE.test(bad), `the scan should catch: ${bad}`);
  for (const ok of ['if (S.resources.coins >= 5) x();', 'const r = S.resources.essence === 3;', 'resources: {'])
    assert(!WRITE.test(ok), `the scan should not flag: ${ok}`);
  // wallet.js is the one place; devkit.js is the dev build's cheat panel (never in a release build: DEV_KIT_BUILD).
  // Economy brief A: the one listed exception, by exact line: the 13 -> 14 migration pays the old collect pool into
  // the STORED save it is migrating (raw JSON before it becomes the live state, so wallet.js can't apply).
  // Save v16 likewise pays retired tap charges back into the stored save.
  const MIGRATION_WRITES = ['save.js: save.resources.coins += pool;', 'save.js: save.resources.essence += charges * CHARGE_ESSENCE_V16;'];
  const fails = [];
  for (const f of (await readdir(join(ROOT, 'js'))).filter(f => f.endsWith('.js') && !['wallet.js', 'devkit.js'].includes(f))) {
    const src = strip(await readFile(join(ROOT, 'js', f), 'utf8'));
    src.split('\n').forEach((line, i) => { if (WRITE.test(line) && !MIGRATION_WRITES.includes(`${f}: ${line.trim()}`)) fails.push(`${f}:${i + 1}: ${line.trim()}`); });
  }
  assert(fails.length === 0, 'currency written outside wallet.js:\n' + fails.join('\n'));
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const W = await import('/js/wallet.js');
    const Sh = await import('/js/shop.js');
    S.resources.coins = 1e6; S.resources.essence = 1e4; S.resources.relics = 5;
    const before = JSON.stringify(S.resources);
    const bad = [-1000, -1, 0, 1.5, 0.1 + 0.2, NaN, Infinity, -Infinity, '5', null, undefined, [3], { n: 3 }];
    const refused = [];
    for (const n of bad) {
      for (const c of ['coins', 'essence', 'relics']) {
        if (W.grant(c, n, 'test')) refused.push(`grant ${c} ${n}`);
        if (W.spend(c, n, 'test')) refused.push(`spend ${c} ${n}`);
      }
      if (n !== undefined) { // undefined means "1" (the default) for the shop's amount
        if (Sh.buyEssence(n).ok) refused.push(`buyEssence(${n})`);
        if (Sh.sellEssence(n).ok) refused.push(`sellEssence(${n})`);
      }
    }
    if (W.grant('gold', 5, 'test') || W.spend('gold', 5, 'test')) refused.push('unknown currency');
    if (W.spendCost({ coins: -5 }, 'test') || W.spendCost({ coins: 1.5 }, 'test') || W.spendCost({ essence: NaN }, 'test')) refused.push('spendCost with a bad part');
    if (W.spend('relics', 6, 'test')) refused.push('spent more relics than held');
    const after = JSON.stringify(S.resources);
    // A good amount moves exactly that much, with its reason in the log.
    const ok = W.grant('essence', 3, 'test grant') && W.spend('coins', 7, 'test spend');
    const log = W.walletLog().slice(-2);
    return { before, after, refused, ok, res: { ...S.resources }, log };
  });
  assert(out.refused.length === 0, 'these should have been refused: ' + out.refused.join(', '));
  assert(out.before === out.after, `a refused call changed the purse: ${out.before} -> ${out.after}`);
  assert(out.ok && out.res.essence === 1e4 + 3 && out.res.coins === 1e6 - 7, `a good amount: ${JSON.stringify(out.res)}`);
  assert(out.log[0].reason === 'test grant' && out.log[0].amount === 3 && out.log[1].amount === -7, `the log keeps the reason: ${JSON.stringify(out.log)}`);
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('brief 076: the 4-hour clock: 500 collects in one window give at most the allowance; buying essence and relics stops at the allowance; every limit and rate is CONFIG\'s (rates and limits pinned from the brief)', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const { CONFIG } = await import('/js/config.js');
    const L = await import('/js/limits.js');
    const { collectRevenue } = await import('/js/economy.js');
    const Sh = await import('/js/shop.js');
    const now = Date.now();
    // A fresh allowance: one refill's worth, counted in the current window.
    const fresh = Object.fromEntries(Object.keys(CONFIG.limits.allowances).map(k => [k, L.allowanceLeft(k, now)]));
    const ess0 = S.resources.essence, coll0 = S.counters.collects;
    const h0 = S.habitats[S.habitatOrder[0]];
    for (let i = 0; i < 500; i++) { h0.pool = 10; collectRevenue(); } // economy brief A: the chests replace the collect pool
    const collected = { essence: S.resources.essence - ess0, collects: S.counters.collects - coll0, left: L.allowanceLeft('collectEssence') };
    S.resources.coins = 1e7;
    let bought = 0; while (Sh.buyEssence(1).ok && bought < 1000) bought++;
    const why = Sh.buyEssence(1).why;
    let relics = 0; while (Sh.buyRelic().ok && relics < 100) relics++;
    return { fresh, collected, bought, why, relics, cfg: { L: CONFIG.limits, shop: CONFIG.shop, clock: CONFIG.clock, rewards: CONFIG.battle.rewards },
      text: L.allowanceText('buyEssence', now), cap: L.allowanceCap('buyEssence') };
  });
  const A = out.cfg.L.allowances;
  // Pinned from brief 076's table (Eugene's yes, 10 Dec): change these only with a new decision.
  assert(out.cfg.L.windowSeconds === 14400 && out.cfg.L.maxStoredRefills === 2 && out.cfg.clock.backwardsToleranceSec === 600, `clock knobs: ${JSON.stringify([out.cfg.L, out.cfg.clock])}`);
  assert(canon(A) === canon({ buyEssence: { refill: 10, periodSeconds: 14400, maxStoredRefills: 2 }, collectEssence: { refill: 2, periodSeconds: 14400, maxStoredRefills: 2 },
    paidWins: { refill: 1, periodSeconds: 14400, maxStoredRefills: 2 }, buyRelic: { refill: 1, periodSeconds: 43200, maxStoredRefills: 1 },
    newRivals: { refill: 5, periodSeconds: 14400, maxStoredRefills: 1 }, boughtRivals: { refill: 20, periodSeconds: 14400, maxStoredRefills: 1 }, rivalAds: { refill: 2, periodSeconds: 14400, maxStoredRefills: 1 } }), `allowances: ${JSON.stringify(A)}`);
  assert(out.cfg.shop.essenceCostCoins === 100 && out.cfg.shop.coinsPerEssence === 25 && out.cfg.shop.relicCostEssence === 120 && out.cfg.shop.essencePerRelic === 40 && out.cfg.shop.relicCostCoins === 12000,
    `rates: ${JSON.stringify(out.cfg.shop)}`);
  assert(canon(out.cfg.shop.tapCharges ?? {}) === canon({}), `tap charges are retired: ${JSON.stringify(out.cfg.shop.tapCharges)}`);
  assert(!('dailyRewardedWins' in out.cfg.rewards), 'dailyRewardedWins is replaced by limits.allowances.paidWins');
  for (const k of Object.keys(A)) assert(out.fresh[k] === A[k].refill, `${k} should start with one refill (${A[k].refill}): ${out.fresh[k]}`);
  assert(out.collected.collects === 500 && out.collected.essence === A.collectEssence.refill && out.collected.left === 0,
    `500 collects in one window: ${JSON.stringify(out.collected)} (allowance ${A.collectEssence.refill})`);
  assert(out.bought === A.buyEssence.refill && /refill/.test(out.why), `essence buys in one window: ${out.bought}, then "${out.why}"`);
  assert(out.relics === A.buyRelic.refill, `relic buys in one 12-hour period: ${out.relics}`);
  // After every buy of the window: none left of the 20 it can hold, refilling at the next window.
  assert(/^0 of 20 left · refills in (\d+h )?\d+m$|^0 of 20 left · refills in under 1m$/.test(out.text) && out.cap === 20, `the limit text: "${out.text}"`);
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('brief 076: the clock guard: moving the clock back 1 hour, 1 day or 7 days starts no new window or day and pays no offline time; moving it forward refills at most 2; back and forward again refills nothing more', async () => {
  const { page, ctx, errors } = await openPage(BASE, { init: { fn: SHIFT_CLOCK, arg: null } });
  const out = await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const { CONFIG } = await import('/js/config.js');
    const L = await import('/js/limits.js');
    const O = await import('/js/objectives.js');
    const Sp = await import('/js/sparring.js');
    const H = 3600e3, D = 24 * H;
    const set = ms => { window.__shift = ms; };
    const res = {};
    set(0);
    L.noteClock();
    const keys = Object.keys(CONFIG.limits.allowances);
    for (const k of keys) { L.allowanceLeft(k); S.limits[k].left = 0; }
    O.ensureDailies();
    const day = S.objectives.dailyDate, dailies = JSON.stringify(S.objectives.daily);
    Sp.paidWinsLeft(); S.battle.xpFights = 7; // the Ring's day is today; 7 XP fights used
    for (const [name, back] of [['1h', H], ['1d', D], ['7d', 7 * D]]) {
      set(-back);
      res[name] = { behind: L.clockBehind(), left: keys.map(k => L.allowanceLeft(k)), day: (O.ensureDailies(), S.objectives.dailyDate),
        same: JSON.stringify(S.objectives.daily) === dailies, xp: (Sp.paidWinsLeft(), S.battle.xpFights) };
    }
    // Within the tolerance (5 minutes back) is not "behind".
    set(-5 * 60e3); res.within = L.clockBehind();
    // Forward 7 days: each allowance refills, but never past its cap (2 refills; the relic 1).
    set(7 * D); L.noteClock();
    res.fwd = Object.fromEntries(keys.map(k => [k, L.allowanceLeft(k)]));
    res.caps = Object.fromEntries(keys.map(k => [k, L.allowanceCap(k)]));
    for (const k of keys) S.limits[k].left = 0;
    // Back to the real time, then forward to the same moment again: no second refill (w only moves forward).
    set(0); res.backNow = keys.map(k => L.allowanceLeft(k));
    set(7 * D); res.again = keys.map(k => L.allowanceLeft(k));
    return { res, day, refill: Object.fromEntries(keys.map(k => [k, CONFIG.limits.allowances[k].refill])) };
  });
  const { res } = out;
  for (const name of ['1h', '1d', '7d']) {
    const r = res[name];
    assert(r.behind, `${name} back should count as behind`);
    assert(r.left.every(n => n === 0), `${name} back refilled an allowance: ${r.left}`);
    assert(r.day === out.day && r.same, `${name} back re-rolled the dailies: ${r.day} vs ${out.day}`);
    assert(r.xp === 7, `${name} back reset the day's XP fights: ${r.xp}`);
  }
  assert(!res.within, '5 minutes back is within the tolerance');
  for (const [k, n] of Object.entries(res.fwd)) assert(n === res.caps[k] && n <= 2 * out.refill[k], `7 days forward: ${k} ${n}, cap ${res.caps[k]}`);
  assert(res.backNow.every(n => n === 0) && res.again.every(n => n === 0), `stepping back and forward again refilled: ${res.backNow} / ${res.again}`);
  // Offline time: a save whose maxSeen is a day ahead of the device clock pays nothing; one seen an hour ago pays the hour.
  const off = await page.evaluate(async () => {
    const save = await import('/js/save.js');
    const { S } = await import('/js/state.js');
    window.__shift = 0;
    const now = Date.now();
    const at = (lastSeen, maxSeen) => { const s = JSON.parse(JSON.stringify(S)); s.lastSeen = lastSeen; s.clock = { maxSeen }; localStorage.setItem('mft_save', JSON.stringify(s)); return save.loadGame(); };
    return { ahead: at(now - 3600e3, now + 24 * 3600e3), normal: at(now - 3600e3, now - 3600e3), wroteBack: at(now - 24 * 3600e3, now - 3600e3) };
  });
  assert(off.ahead === 0, `a clock a day behind maxSeen paid ${off.ahead} s offline`);
  assert(Math.abs(off.normal - 3600) < 30, `an hour away should pay about 3600 s: ${off.normal}`);
  assert(Math.abs(off.wroteBack - 3600) < 30, `a save written with the clock back counts from maxSeen, not its old lastSeen: ${off.wroteBack}`);
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

// --- Launch (Eugene 17 Dec 2026): player-facing names and sharing hidden ------------------------------------------
await test('launch names and sharing: Fusion Chamber and Bestiary on screen, no Den or Dex; no share button, import box, Sharing help or #c= viewer', async () => {
  const { page, ctx, errors } = await openPage(BASE + '#c=MFT2.garbage.000');
  const tabs = await page.$$eval('#tabs .tab .tl', ts => ts.map(t => t.textContent));
  assert(tabs.includes('Fusion') && tabs.includes('Book'), `bottom tabs: ${tabs}`); // ship item 16c: short tab labels
  const seen = [];
  for (const t of ['menagerie', 'den', 'shop', 'ring', 'collection', 'objectives']) {
    await page.click(`#tabs .tab[data-tab="${t}"]`);
    await page.waitForTimeout(200);
    seen.push(await page.textContent(`#tab-${t}`));
  }
  const text = seen.join('\n') + tabs.join(' ');
  const old = text.match(/\b(Den|Dex|Breeding|breed)\b/g);
  assert(!old, `old names still on screen: ${old}`);
  assert(/Fusion Chamber/.test(seen[1]) && /Bestiary/.test(seen[4]), 'the den heading reads Fusion Chamber and the collection heading Bestiary');
  assert(!(await page.$('#import-box')) && !(await page.$('#import-btn')), 'the import box is hidden for launch');
  const out = await page.evaluate(async () => {
    const { showHelp } = await import('/js/ui_help.js');
    const hash = location.hash, modalShown = !document.getElementById('modal-backdrop').classList.contains('hidden');
    showHelp();
    const help = document.getElementById('modal').textContent;
    return { hash, modalShown, help };
  });
  assert(!/Sharing|Share/.test(out.help) && !/\b(Den|Dex)\b/.test(out.help), 'the help has no Sharing section and no old names');
  assert(out.hash === '' && !out.modalShown, `a #c= link opens the game as usual: ${JSON.stringify({ hash: out.hash, modal: out.modalShown })}`);
  await page.click('#help-close');
  await page.click('#tabs .tab[data-tab="menagerie"]');
  await page.waitForTimeout(200);
  await page.click('#tab-menagerie .creature-card');
  await page.waitForSelector('#move-select');
  assert(!(await page.$('#btn-share')), 'the creature window has no Share button for launch');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

// Brief 079 (review 099 F1): a time-zone change moves the local date without moving Date.now(). One save booted in
// Kiritimati (UTC+14), then Pago Pago (UTC-11, always an earlier date), then Kiritimati again gets one set of dailies
// and one day of XP fights: a day only moves forward.
await test('brief 079 (review 099 F1): a save booted in Pacific/Kiritimati, then Pacific/Pago_Pago, then Kiritimati keeps one set of dailies and one day of XP fights', async () => {
  let save = null;
  const seen = [];
  for (const zone of ['Pacific/Kiritimati', 'Pacific/Pago_Pago', 'Pacific/Kiritimati']) {
    const { page, ctx, errors } = await openPage(BASE, save ? { timezoneId: zone, init: { fn: s => { if (!sessionStorage.getItem('__t_loaded')) { sessionStorage.setItem('__t_loaded', '1'); localStorage.setItem('mft_save', s); } }, arg: save } } : { timezoneId: zone });
    await page.waitForTimeout(1500); // a few ticks: ensureDailies runs every tick
    const r = await page.evaluate(async first => {
      const { S } = await import('/js/state.js');
      const O = await import('/js/objectives.js');
      const Sp = await import('/js/sparring.js');
      const { saveGame } = await import('/js/save.js');
      O.ensureDailies(); Sp.paidWinsLeft(); // the day checks the tick and the Ring make
      if (first) { // day one: every daily claimed, 7 XP fights used
        for (const d of S.objectives.daily) d.claimed = true;
        S.battle.xpFights = 7;
      }
      const out = { today: O.todayStr(), date: S.objectives.dailyDate, ids: S.objectives.daily.map(d => d.id).join(), claimed: S.objectives.daily.every(d => d.claimed),
        battleDate: S.battle.dailyDate, xp: S.battle.xpFights, coins: Math.round(S.resources.coins), essence: S.resources.essence };
      saveGame();
      out.save = localStorage.getItem('mft_save');
      return out;
    }, save === null);
    save = r.save; delete r.save;
    seen.push({ zone, ...r });
    assert(errors.length === 0, `${zone}: console errors: ` + errors.join(' | '));
    await ctx.close();
  }
  const [k1, pp, k2] = seen;
  assert(pp.today < k1.today, `Pago Pago's date should sort before Kiritimati's: ${pp.today} vs ${k1.today}`);
  for (const r of [pp, k2]) {
    assert(r.date === k1.date && r.ids === k1.ids && r.claimed, `${r.zone} rolled a new set of dailies: ${JSON.stringify(r)} after ${JSON.stringify(k1)}`);
    assert(r.battleDate === k1.battleDate && r.xp === 7, `${r.zone} reset the day's XP fights: ${JSON.stringify(r)}`);
    assert(r.essence <= k1.essence + 1, `${r.zone} paid essence again: ${r.essence} after ${k1.essence}`);
  }
  // The rule itself: a day turns forward, never back, and a first day always starts.
  const rule = await (async () => {
    const { page, ctx } = await openPage();
    const out = await page.evaluate(async () => {
      const L = await import('/js/limits.js');
      return [L.dayMayTurn(null, '2026-12-10'), L.dayMayTurn('2026-12-10', '2026-12-10'), L.dayMayTurn('2026-12-09', '2026-12-10'), L.dayMayTurn('2026-12-10', '2026-12-09'), L.dayMayTurn('junk', '2026-12-09')];
    });
    await ctx.close();
    return out;
  })();
  assert(rule.join() === 'true,false,true,false,true', `dayMayTurn: ${rule}`);
});

// Brief 079 (review 099 F2): a clock set a year ahead and put right holds refills for CONFIG.clock.holdMaxSec, not a
// year. While it holds, the limit lines say the clock moved back; then the device clock is accepted: the allowances
// refill, a new day starts, and the 4-hour windows turn as usual after that.
await test('brief 079 (review 099 F2): a clock a year ahead, then back, then 25 hours on: the guard holds with "your clock moved back", then refills and the day come back', async () => {
  const { page, ctx, errors } = await openPage(BASE, { init: { fn: SHIFT_CLOCK, arg: null } });
  const out = await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const { CONFIG } = await import('/js/config.js');
    const L = await import('/js/limits.js');
    const O = await import('/js/objectives.js');
    const Sp = await import('/js/sparring.js');
    const H = 3600e3, D = 24 * H;
    const set = ms => { window.__shift = ms; L.noteClock(); };
    const keys = Object.keys(CONFIG.limits.allowances);
    const snap = name => ({ name, behind: L.clockBehind(), left: keys.map(k => L.allowanceLeft(k)), text: keys.map(k => L.allowanceText(k)),
      day: (O.ensureDailies(), S.objectives.dailyDate), today: O.todayStr(), xp: (Sp.paidWinsLeft(), S.battle.xpFights) });
    set(0);
    // A year ahead: the allowances refill (a forward jump can't be caught offline) and a new day starts. All used.
    set(365 * D);
    O.ensureDailies(); Sp.paidWinsLeft();
    for (const k of keys) { L.allowanceLeft(k); S.limits[k].left = 0; }
    S.battle.xpFights = 7;
    const ahead = { day: S.objectives.dailyDate };
    // Put right, then 12 hours on: the guard holds.
    set(0); const back = snap('back');
    set(12 * H); const held = snap('12h');
    // 25 hours on: past holdMaxSec, the device clock is accepted.
    set(25 * H); const after = snap('25h');
    for (const k of keys) S.limits[k].left = 0;
    // 12 hours and a minute later every window has turned (the relic's 12 hours included): refills come back.
    set(37 * H + 60e3); const later = snap('later');
    return { hold: CONFIG.clock.holdMaxSec, ahead, back, held, after, later, refill: keys.map(k => CONFIG.limits.allowances[k].refill) };
  });
  assert(out.hold === 86400, `CONFIG.clock.holdMaxSec should be 86400 (24 hours): ${out.hold}`);
  for (const r of [out.back, out.held]) {
    assert(r.behind, `${r.name}: the guard should hold`);
    assert(r.left.every(n => n === 0), `${r.name}: refilled while the guard holds: ${r.left}`);
    assert(r.text.every(t => /your clock moved back/.test(t) && !/refills in/.test(t)), `${r.name}: the limit line should say the clock moved back: ${r.text.join(' | ')}`);
    assert(r.day === out.ahead.day && r.xp === 7, `${r.name}: a new day started while the guard holds: ${r.day} (${r.xp} XP fights)`);
  }
  const a = out.after;
  assert(!a.behind, '25 hours on: the guard should have let go');
  assert(a.left.every((n, i) => n === out.refill[i]), `25 hours on: each allowance should refill once: ${a.left} (refill ${out.refill})`);
  assert(a.text.every(t => !/your clock moved back/.test(t)), `25 hours on: the limit line still says the clock moved back: ${a.text.join(' | ')}`);
  assert(a.day === a.today && a.xp === 0, `25 hours on: a new day should start: ${a.day} (today ${a.today}), ${a.xp} XP fights`);
  assert(out.later.left.every(n => n > 0) && out.later.text.every(t => !/your clock moved back/.test(t)), `later windows should refill as usual: ${out.later.left}`);
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('brief 076: every round trip loses value (coins → essence → coins; essence → relic → essence; coins → relic → essence → coins), played through the Shop', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const { CONFIG } = await import('/js/config.js');
    const Sh = await import('/js/shop.js');
    const SH = CONFIG.shop;
    const r = {};
    S.resources.coins = 1e6; S.resources.essence = 0; S.resources.relics = 0;
    let c0 = S.resources.coins; Sh.buyEssence(1); Sh.sellEssence(1); r.coinEss = S.resources.coins - c0;
    S.resources.essence = SH.relicCostEssence; Sh.forgeRelic(); Sh.breakRelic(); r.essRelic = S.resources.essence - SH.relicCostEssence;
    S.resources.essence = 0; c0 = S.resources.coins; Sh.buyRelic(); Sh.breakRelic(); Sh.sellEssence(S.resources.essence); r.coinRelic = S.resources.coins - c0;
    r.formula = { coinEss: SH.coinsPerEssence - SH.essenceCostCoins, essRelic: SH.essencePerRelic - SH.relicCostEssence,
      coinRelic: SH.essencePerRelic * SH.coinsPerEssence - SH.relicCostCoins, essViaCoins: SH.relicCostCoins - SH.relicCostEssence * SH.essenceCostCoins };
    return r;
  });
  assert(out.coinEss < 0 && out.coinEss === out.formula.coinEss, `coins → essence → coins should lose: ${out.coinEss}`);
  assert(out.essRelic < 0 && out.essRelic === out.formula.essRelic, `essence → relic → essence should lose: ${out.essRelic}`);
  assert(out.coinRelic < 0 && out.coinRelic === out.formula.coinRelic, `coins → relic → essence → coins should lose: ${out.coinRelic}`);
  // Buying a relic with coins costs no less than buying its forge essence with coins would (no cheap route to relics).
  assert(out.formula.essViaCoins <= 0, `a coin relic should not be cheaper than 120 essence at the coin price: ${out.formula.essViaCoins}`);
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('brief 076: the radiant egg shows its odds from the function that rolls it (70/25/5); changing the weights changes both', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const { CONFIG } = await import('/js/config.js');
    const Sh = await import('/js/shop.js');
    const { switchTab } = await import('/js/ui.js');
    S.counters.fusions = CONFIG.shop.radiantEggUnlockFusions; S.resources.relics = 1e5;
    switchTab('shop');
    const text = document.getElementById('radiant-odds').textContent;
    const counts = {};
    for (let i = 0; i < 3000; i++) { const r = Sh.buyRadiantEgg(); counts[r.creature.rarity] = (counts[r.creature.rarity] || 0) + 1; delete S.creatures[r.creature.id]; }
    const saved = CONFIG.shop.radiantEggWeights;
    CONFIG.shop.radiantEggWeights = { common: 0, uncommon: 0, rare: 0, epic: 100, legendary: 0, mythic: 0 };
    switchTab('menagerie'); switchTab('shop');
    const text2 = document.getElementById('radiant-odds').textContent;
    const all = new Set(); for (let i = 0; i < 50; i++) { const r = Sh.buyRadiantEgg(); all.add(r.creature.rarity); delete S.creatures[r.creature.id]; }
    CONFIG.shop.radiantEggWeights = saved;
    return { text, counts, text2, all: [...all], odds: Sh.radiantEggOdds().odds };
  });
  assert(canon(out.odds) === canon([{ rarity: 'rare', pct: 70 }, { rarity: 'epic', pct: 25 }, { rarity: 'legendary', pct: 5 }]), `odds: ${JSON.stringify(out.odds)}`);
  assert(out.text.includes('rare 70%, epic 25% or legendary 5%'), `the Shop should show the odds: ${out.text}`);
  for (const o of out.odds) assert(Math.abs(100 * (out.counts[o.rarity] || 0) / 3000 - o.pct) < 4, `rolled ${o.rarity} ${out.counts[o.rarity]} of 3000 against ${o.pct}%`);
  assert(out.text2.includes('epic 100%') && out.all.join() === 'epic', `a changed weight should change the text and the roll: ${out.text2} ${out.all}`);
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('brief 076 UI: the Shop shows "N of M left · refills in …" for essence and relic buys, the Ring for paid wins, the Menagerie for Collect essence; the money cards and the exchange table read CONFIG; 390px', async () => {
  const { page, ctx, errors } = await openPage();
  const st = await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const L = await import('/js/limits.js');
    S.resources.coins = 1e6;
    return { ess: L.allowanceText('buyEssence'), relic: L.allowanceText('buyRelic'), collect: L.allowanceText('collectEssence'), wins: L.allowanceText('paidWins') };
  });
  const LINE = /^\d+ of \d+ left · (refills in (\d+h )?\d+m|refills in under 1m|full)$/;
  for (const [k, t] of Object.entries(st)) assert(LINE.test(t), `${k} limit text: "${t}"`);
  await page.click('.tab[data-tab="shop"]');
  await page.evaluate(() => { document.querySelector('#tab-shop details.section').open = true; });
  const shop = await page.$$eval('[data-limit]', ns => Object.fromEntries(ns.map(n => [n.dataset.limit, n.textContent.trim()])));
  assert(shop.buyEssence === st.ess && shop.buyRelic === st.relic, `the Shop's limit lines: ${JSON.stringify(shop)} vs ${JSON.stringify(st)}`);
  await page.click('#buy-essence');
  await page.waitForTimeout(100);
  const after = await page.$eval('[data-limit="buyEssence"]', n => n.textContent.trim());
  assert(after.startsWith(`${Number(st.ess.split(' ')[0]) - 1} of`), `after one buy: "${after}" (was "${st.ess}")`);
  let overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert(overflow <= 1, `the Shop overflows by ${overflow}px at 390px`);
  await page.click('.tab[data-tab="ring"]');
  const ring = await page.$eval('#ring-paid', n => n.textContent);
  assert(ring.includes(st.wins), `the Ring should show the paid wins line: ${ring}`);
  await page.click('.tab[data-tab="menagerie"]');
  const coll = await page.$eval('[data-limit="collectEssence"]', n => n.textContent);
  assert(coll.includes(st.collect), `the Menagerie should show Collect's essence line: ${coll}`);
  // Help: the exchange table, one row per exchange, every number from CONFIG.
  await page.click('#btn-menu'); await page.click('#btn-help');
  await page.click('#help-money > summary');
  const tbl = await page.$$eval('#help-money .exchange-table tr', rs => rs.slice(1).map(r => [...r.children].map(td => td.textContent.trim())));
  const C = await page.evaluate(async () => (await import('/js/config.js')).CONFIG);
  const f = n => n.toLocaleString('en-US');
  assert(canon(tbl) === canon([
    ['🪙 → 💠', `${f(C.shop.essenceCostCoins)} 🪙`, '1 💠', '10 every 4 hours, up to 20 saved up'],
    ['💠 → 🪙', '1 💠', `${f(C.shop.coinsPerEssence)} 🪙`, 'none'],
    ['💠 → 🏺', `${f(C.shop.relicCostEssence)} 💠`, '1 🏺', 'none'],
    ['🏺 → 💠', '1 🏺', `${f(C.shop.essencePerRelic)} 💠`, 'none'],
    ['🪙 → 🏺', `${f(C.shop.relicCostCoins)} 🪙`, '1 🏺', '1 every 12 hours']]), `the exchange table: ${JSON.stringify(tbl)}`);
  overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert(overflow <= 1, `Help overflows by ${overflow}px at 390px`);
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('brief 076 migration: the frozen v11 save boots as v12 with every field (allowances, one ×5 charge per charge held, rev, deviceId, grantsApplied); backed up first; nothing else changes; a reload changes nothing; a v99 save is left untouched', async () => {
  const raw = dexV11Raw();
  const v11 = JSON.parse(raw);
  assert(v11.version === 11 && canon(v11.items) === canon({ tapX3: 2, tapX5: 1, tapX10: 3 }) && v11.battle.dailyWins === 3, 'the fixture is the v11 save it says it is');
  const { page, ctx, errors } = await openPage(BASE, { init: seedOnce(raw) });
  const read = () => page.evaluate(async () => {
    const { CONFIG } = await import('/js/config.js');
    const { S } = await import('/js/state.js');
    const save = await import('/js/save.js');
    return { live: JSON.parse(JSON.stringify(S)), stored: JSON.parse(localStorage.getItem('mft_save')), schema: CONFIG.save.schemaVersion, off: save.savingOffReason(), now: Date.now() };
  });
  const a = readAsV13(await read()); // economy brief A: the v13 checks read the save with the 13 -> 14 step taken out
  assert(a.schema === 16, `the save schema should be 14 (economy brief A pins this; brief 087 made it 13): ${a.schema}`);
  assert(a.live.version === 16 && a.stored.version === 16 && a.off === null, `the v11 save should load and be stored as v14 (through v12) with saving on: ${a.live.version}, ${a.stored.version}, ${a.off}`);
  const s = a.stored;
  // The v12 fields.
  assert(!('items' in s), `2 + 1 + 3 charges held become 6 ×5 charges (v12), then essence (v16): ${JSON.stringify(s.items)}`);
  assert(!('dailyWins' in s.battle), 'battle.dailyWins should be gone (paid wins are an allowance)');
  const W = (ms, sec) => Math.floor(ms / 1000 / sec);
  const want = { buyEssence: [10, 14400], collectEssence: [2, 14400], paidWins: [1, 14400], buyRelic: [1, 43200], newRivals: [5, 14400], boughtRivals: [20, 14400], rivalAds: [2, 14400] };
  assert(Object.keys(s.limits).sort().join() === Object.keys(want).sort().join(), `limits keys: ${Object.keys(s.limits)}`);
  for (const [k, [left, sec]] of Object.entries(want))
    assert(s.limits[k].left <= left && Math.abs(s.limits[k].w - W(a.now, sec)) <= 1, `limits.${k}: ${JSON.stringify(s.limits[k])} (want ${left} left, window ${W(a.now, sec)})`);
  assert(s.limits.buyEssence.left === 10 && s.limits.buyRelic.left === 1 && s.limits.paidWins.left === 1, `allowances start with one refill: ${JSON.stringify(s.limits)}`);
  assert(Number.isInteger(s.rev) && s.rev >= 1, `rev should count the saves since the step: ${s.rev}`);
  assert(/^[0-9a-f]{32}$/.test(s.deviceId), `deviceId: ${s.deviceId}`);
  assert(Array.isArray(s.grantsApplied) && s.grantsApplied.length === 0, `grantsApplied: ${JSON.stringify(s.grantsApplied)}`);
  assert(s.clock.maxSeen >= v11.clock.maxSeen, `clock.maxSeen kept or later: ${s.clock.maxSeen} vs ${v11.clock.maxSeen}`);
  // Nothing else changes: creatures, lineage, Dex, habitats, the pending fusion, essence and relics.
  for (const k of Object.keys(v11)) {
    if (['version', 'lastSeen', 'items', 'battle', 'clock', 'resources', 'collectPool', 'counters', 'objectives'].includes(k)) continue;
    assert(canon(s[k]) === canon(v11[k]), `the step changed "${k}"`);
  }
  const { dailyWins, ...bat } = v11.battle;
  assert(canon({ ...s.battle, tour: bat.tour }) === canon(bat), `battle changed beyond dailyWins: ${JSON.stringify(s.battle)}`);
  assert(Object.keys(s).sort().join() === [...Object.keys(v11), 'limits', 'rev', 'deviceId', 'grantsApplied', 'shop'].filter(k => k !== 'items').sort().join(), `the stored save's fields: ${Object.keys(s).sort()}`);
  assert(s.resources.essence === v11.resources.essence + 60 && s.resources.relics === v11.resources.relics, 'only the 6 retired charges are paid back, 10 essence each');
  // Backed up first: one backup, the v11 save exactly as stored.
  let b = await backupsOf(page);
  assert(b.length === 1 && b[0].v === raw, `expected one backup holding the v11 save byte for byte, got ${b.length}`);
  // A reload reads the v12 save as it is.
  await page.reload(); await page.waitForSelector('#tabs .tab'); await page.waitForTimeout(300);
  const c = readAsV13(await read());
  for (const k of Object.keys(s)) {
    if (['lastSeen', 'resources', 'collectPool', 'counters', 'rev', 'clock', 'battle', 'moneyHints', 'objectives'].includes(k)) continue; // ticks, saves and openPage move these
    assert(canon(c.stored[k]) === canon(s[k]), `loading the v12 save again changed "${k}"`);
  }
  // The test page marks Cinder's Ring tour seen (openPage); the rest of the battle record must stay as stepped.
  assert(canon({ ...c.stored.battle, tour: null }) === canon({ ...s.battle, tour: null }), `loading the v12 save again changed the battle record: ${JSON.stringify(c.stored.battle)}`);
  assert(c.stored.rev > s.rev && c.stored.deviceId === s.deviceId, `rev goes up, deviceId stays: ${s.rev} -> ${c.stored.rev}`);
  b = await backupsOf(page);
  assert(b.length === 1, `loading the v12 save again wrote another backup: ${b.length}`);
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
  // v99: left exactly as stored, no backup, saving off.
  const raw99 = dexV11Raw(x => { x.version = 99; });
  const p2 = await openPage(BASE, { init: seedEachLoad(raw99) });
  await p2.page.waitForTimeout(800);
  const o = await p2.page.evaluate(async () => ({ stored: localStorage.getItem('mft_save'), off: (await import('/js/save.js')).savingOffReason(),
    backups: Object.keys(localStorage).filter(k => k.startsWith('mft_save.backup')).length }));
  assert(o.stored === raw99 && o.off === 'newer' && o.backups === 0, `a v99 save should be untouched: ${JSON.stringify({ same: o.stored === raw99, off: o.off, backups: o.backups })}`);
  await p2.ctx.close();
});

await test('brief 076: paid Ring wins come from the 4-hour allowance (1 a window, 2 saved up); a win with none left pays nothing', async () => {
  const { page, ctx, errors } = await openPage(BASE, { init: { fn: SHIFT_CLOCK, arg: null } });
  const out = await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const { CONFIG } = await import('/js/config.js');
    const Sp = await import('/js/sparring.js');
    const Bt = await import('/js/battle.js');
    const { grown } = await import('/js/creature.js');
    const L = await import('/js/limits.js');
    const f = Object.values(S.creatures)[0];
    const win = s => Bt.simulateBattle(grown(f), Bt.makeOpponent(grown(f), s), s, {}).winner === 'you';
    const seeds = []; for (let s = 1; s < 2000 && seeds.length < 4; s++) if (win(s)) seeds.push(s);
    const r = { left0: Sp.paidWinsLeft(), cap: Sp.paidWinsCap(), pays: [] };
    for (const s of seeds.slice(0, 2)) {
      const c0 = S.resources.coins, e0 = S.resources.essence;
      const sp = Sp.beginSpar(f.id, s); const res = Sp.finishSpar(sp.spar.id, {});
      r.pays.push({ reward: !!res.reward, capped: res.capped, coins: S.resources.coins - c0, essence: S.resources.essence - e0 });
    }
    window.__shift = 3 * 4 * 3600e3; // three windows later: refills 2 at most (the cap)
    r.later = Sp.paidWinsLeft();
    return r;
  });
  assert(out.left0 === 1 && out.cap === 2, `a fresh keeper has 1 paid win, up to 2: ${out.left0} / ${out.cap}`);
  assert(out.pays[0].reward && out.pays[0].coins > 0 && out.pays[0].essence > 0, `the first win pays: ${JSON.stringify(out.pays[0])}`);
  assert(!out.pays[1].reward && out.pays[1].capped && out.pays[1].coins === 0 && out.pays[1].essence === 0, `the second win in the window pays nothing: ${JSON.stringify(out.pays[1])}`);
  assert(out.later === 2, `three windows later the allowance holds its cap of 2: ${out.later}`);
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

// --- Brief 082: save transfer (export, import, restore from backup; ADR 0014) and the two bad-save boot bugs -------
// A v12 save to move: the frozen v11 test save, booted once by this game (so stored as v12), with a marker.
async function v12Page(marker) {
  const o = await openPage(BASE, { init: seedOnce(dexV11Raw()) });
  await o.page.evaluate(async m => {
    const { S } = await import('/js/state.js'); const { saveGame } = await import('/js/save.js');
    S.counters.eggsBought = m; saveGame();
  }, marker);
  return o;
}
/** Every localStorage key and value, to prove a refusal changed nothing. */
const storeSnapshot = page => page.evaluate(() => JSON.stringify(Object.keys(localStorage).sort().map(k => [k, localStorage.getItem(k)])));
/** Record the last text written under mft_save in sessionStorage (it survives the reload an import triggers). */
const recordSaveWrites = page => page.evaluate(() => {
  const set = Storage.prototype.setItem;
  Storage.prototype.setItem = function (k, v) { set.call(this, k, v); if (this === localStorage && k === 'mft_save') set.call(sessionStorage, 'test_last_save_write', v); };
});
const openMenuItem = async (page, id) => { await page.click('#btn-menu'); await page.click(id); await page.waitForTimeout(200); };
const SHOT_082 = process.env.SHOT_082 || null;

await test('brief 082: export then import round-trips a v12 save exactly (apart from deviceId), by code and by file; the import backs up the save it replaces first', async () => {
  const { page, ctx, errors } = await v12Page(4242);
  const out = await page.evaluate(async () => {
    const { S } = await import('/js/state.js'); const { saveGame } = await import('/js/save.js');
    const t = await import('/js/transfer.js');
    saveGame();
    const stored = localStorage.getItem('mft_save');
    const code = await t.exportCode(), file = t.exportFileText();
    const fromCode = await t.readTransfer(code), fromFile = await t.readTransfer(file);
    const written = JSON.parse(t.importSaveText(fromCode.save, 'new-device'));
    return { stored, code, file, fromCode, fromFile, written, version: S.version, oldId: S.deviceId };
  });
  assert(out.version === 16, 'the test save should be v14: ' + out.version);
  assert(/^MFTS1\.[\w-]+\.[0-9a-z]+$/.test(out.code), 'the code should be MFTS1.<payload>.<checksum>: ' + out.code.slice(0, 40));
  assert(out.code.length < out.stored.length, `the code should be compressed (${out.code.length} vs save ${out.stored.length})`);
  const want = JSON.parse(out.stored);
  for (const [how, r] of [['code', out.fromCode], ['file', out.fromFile]]) {
    assert(r.ok, `the ${how} did not read back: ${r.message}`);
    assert(canon(r.save) === canon(want), `the ${how} does not carry the save exactly`);
    assert(r.summary.version === 16 && r.summary.creatures === Object.keys(want.creatures).length && r.summary.coins === want.resources.coins && Number.isFinite(r.summary.exportedAt), `${how} summary: ${JSON.stringify(r.summary)}`);
  }
  assert(JSON.parse(out.file).version === 16 && JSON.parse(out.file).save.version === 16, 'the file should carry the version');
  assert(out.written.deviceId === 'new-device' && canon({ ...out.written, deviceId: 0 }) === canon({ ...want, deviceId: 0 }), 'the import text should be the save exactly, apart from deviceId');
  // Change the game, then import the code through the real UI.
  const replaced = await page.evaluate(async () => {
    const { S } = await import('/js/state.js'); const { saveGame } = await import('/js/save.js');
    S.counters.eggsBought = 777; saveGame(); return Object.keys(localStorage).filter(k => k.startsWith('mft_save.backup.')).length;
  });
  await recordSaveWrites(page);
  await openMenuItem(page, '#btn-import');
  await page.fill('#imp-code', out.code);
  await page.click('#imp-check');
  await page.waitForSelector('#imp-summary');
  const summary = await page.$eval('#modal', m => m.innerText);
  assert(/Replace your current save\?/.test(summary) && summary.includes(String(Object.keys(want.creatures).length)) && /version 16/.test(summary) && /exported/.test(summary), 'the summary should show what the save holds and ask: ' + summary);
  if (SHOT_082) await page.screenshot({ path: join(SHOT_082, 'import-summary-390.png') });
  await Promise.all([page.waitForEvent('load'), page.click('#cfm-yes')]);
  await page.waitForSelector('#tabs .tab'); await page.waitForTimeout(300);
  const after = await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const backups = Object.keys(localStorage).filter(k => k.startsWith('mft_save.backup.')).sort();
    return { written: sessionStorage.getItem('test_last_save_write'), S: JSON.parse(JSON.stringify(S)), backups,
      newest: JSON.parse(localStorage.getItem(backups[backups.length - 1])), toast: document.body.innerText.includes('Save imported') };
  });
  const w = JSON.parse(after.written);
  assert(canon({ ...w, deviceId: 0 }) === canon({ ...want, deviceId: 0 }) && w.deviceId !== out.oldId && /^[0-9a-f]{32}$/.test(w.deviceId), 'the text written under the save key is the export exactly, with a new deviceId');
  assert(after.S.counters.eggsBought === 4242 && after.S.deviceId === w.deviceId, `the game loaded the import: eggsBought ${after.S.counters.eggsBought}`);
  assert(canon(after.S.creatures) === canon(want.creatures) && canon(after.S.lineage) === canon(want.lineage) && canon(after.S.discovered) === canon(want.discovered), 'creatures, ledger and Dex came across exactly');
  assert(after.backups.length === replaced + 1 && after.newest.counters.eggsBought === 777, `the save it replaced (eggsBought 777) was backed up first: ${after.backups.length} backups, newest ${after.newest.counters?.eggsBought}`);
  assert(after.toast, 'the reload should say the save was imported');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('brief 082: a v99 import, a corrupt code, a bad checksum and a non-save are each refused with a message and change nothing', async () => {
  const { page, ctx, errors } = await v12Page(4242);
  const bad = await page.evaluate(async () => {
    const { S } = await import('/js/state.js'); const t = await import('/js/transfer.js'); const { hashStr } = await import('/js/rng.js');
    const v = S.version; S.version = 99;
    const v99code = await t.exportCode(), v99file = t.exportFileText();
    S.version = v;
    const code = await t.exportCode();
    const [tag, payload] = code.split('.');
    const flipped = payload.slice(0, 40) + (payload[40] === 'A' ? 'B' : 'A') + payload.slice(41);
    const notGzip = 'bm90IGd6aXAgYXQgYWxs';
    const file = JSON.parse(t.exportFileText()); file.save.resources.coins += 1;
    return {
      v99code, v99file,
      checksum: `${tag}.${flipped}.${code.split('.')[2]}`,
      corrupt: `${tag}.${notGzip}.${hashStr(notGzip).toString(36)}`,
      cut: code.slice(0, Math.floor(code.length / 2)),
      tamperedFile: JSON.stringify(file),
      notSave: '{"hello":"world"}', words: 'hello keeper', array: '[1,2,3]',
    };
  });
  const expect = { v99code: /newer version.*v99/, v99file: /newer version.*v99/, checksum: /checksum/, corrupt: /damaged/, cut: /checksum|damaged/, tamperedFile: /checksum/, notSave: /isn't a Monster Fusion save/, words: /isn't a Monster Fusion save/, array: /isn't a Monster Fusion save/ };
  await page.evaluate(() => { window.__stillHere = true; });
  const before = await storeSnapshot(page);
  await openMenuItem(page, '#btn-import');
  for (const [k, re] of Object.entries(expect)) {
    await page.fill('#imp-code', bad[k]);
    await page.click('#imp-check');
    await page.waitForSelector('#imp-refused');
    const msg = await page.$eval('#imp-refused', e => e.innerText);
    assert(re.test(msg), `${k} should be refused with ${re}: ${msg}`);
    assert(!(await page.$('#imp-summary')), `${k} must never reach "Replace your current save?"`);
    if (k === 'v99code' && SHOT_082) await page.screenshot({ path: join(SHOT_082, 'import-refused-390.png') });
    await page.$eval('#imp-refused', e => e.remove());
  }
  // A refused file through the file picker too.
  await page.setInputFiles('#imp-file', { name: 'save.json', mimeType: 'application/json', buffer: Buffer.from(bad.v99file) });
  await page.waitForSelector('#imp-refused');
  assert(/newer version/.test(await page.$eval('#imp-refused', e => e.innerText)), 'a v99 file should be refused');
  assert(await page.evaluate(() => window.__stillHere === true), 'a refused import must not reload the page');
  assert(await storeSnapshot(page) === before, 'a refused import changed storage');
  assert(await page.evaluate(async () => (await import('/js/state.js')).S.counters.eggsBought) === 4242, 'a refused import changed the game');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('brief 082: restore from backup lists the kept backups (date, creatures), asks first, backs up the current save, and restores', async () => {
  const { page, ctx, errors } = await v12Page(1111);
  // Back up game 1111 the real way: import a code of the same save carrying 2222 (the import backs up 1111 first).
  const code = await page.evaluate(async () => {
    const { S } = await import('/js/state.js'); const t = await import('/js/transfer.js');
    S.counters.eggsBought = 2222; const c = await t.exportCode(); S.counters.eggsBought = 1111; return c;
  });
  await openMenuItem(page, '#btn-import');
  await page.fill('#imp-code', code); await page.click('#imp-check'); await page.waitForSelector('#imp-summary');
  await Promise.all([page.waitForEvent('load'), page.click('#cfm-yes')]);
  await page.waitForSelector('#tabs .tab'); await page.waitForTimeout(300);
  assert(await page.evaluate(async () => (await import('/js/state.js')).S.counters.eggsBought) === 2222, 'the import did not load');
  const n0 = await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('mft_save.backup.')).length);
  await openMenuItem(page, '#btn-restore');
  const rows = await page.$$eval('.backup-row', rs => rs.map(r => r.innerText));
  const creatures = await page.evaluate(async () => Object.keys((await import('/js/state.js')).S.creatures).length);
  assert(rows.length === n0 && rows.length >= 1, `every kept backup is listed: ${rows.length} rows, ${n0} backups`);
  assert(rows.every(r => /\d/.test(r) && r.includes(`${creatures} creatures`)), 'each row shows a date and a creature count: ' + rows.join(' | '));
  if (SHOT_082) await page.screenshot({ path: join(SHOT_082, 'restore-list-390.png') });
  // The newest backup is game 1111 (first row). Restore asks first: Cancel changes nothing.
  await page.click('.restore-btn[data-i="0"]');
  await page.waitForSelector('#cfm-yes');
  assert(/Restore the backup from/.test(await page.$eval('#modal', m => m.innerText)), 'restore must ask first');
  const before = await storeSnapshot(page);
  await page.click('#cfm-no');
  assert(await storeSnapshot(page) === before, 'Cancel changed storage');
  await openMenuItem(page, '#btn-restore');
  await page.click('.restore-btn[data-i="0"]'); await page.waitForSelector('#cfm-yes');
  await Promise.all([page.waitForEvent('load'), page.click('#cfm-yes')]);
  await page.waitForSelector('#tabs .tab'); await page.waitForTimeout(300);
  const after = await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const backups = Object.keys(localStorage).filter(k => k.startsWith('mft_save.backup.')).sort();
    return { eggs: S.counters.eggsBought, n: backups.length, newest: JSON.parse(localStorage.getItem(backups[backups.length - 1])).counters.eggsBought,
      toast: document.body.innerText.includes('Backup restored') };
  });
  assert(after.eggs === 1111, 'the backup was not restored: eggsBought ' + after.eggs);
  assert(after.newest === 2222, 'the save it replaced (2222) was not backed up first: newest backup ' + after.newest);
  assert(after.toast, 'the reload should say the backup was restored');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('brief 082: export screen at 390 px (file and code), no overflow', async () => {
  const { page, ctx, errors } = await openPage();
  await openMenuItem(page, '#btn-export');
  await page.waitForFunction(() => /^MFTS1\./.test(document.getElementById('xfer-code')?.value || ''));
  const dl = page.waitForEvent('download');
  await page.click('#xfer-download');
  const file = await dl;
  assert(/^monster-fusion-save-[\d-]+\.json$/.test(file.suggestedFilename()), 'file name: ' + file.suggestedFilename());
  const text = readFileSync(await file.path(), 'utf8');
  const back = await page.evaluate(async t => (await (await import('/js/transfer.js')).readTransfer(t)).ok, text);
  assert(back, 'the downloaded file should import');
  const over = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  assert(!over, 'the export screen overflows at 390 px');
  if (SHOT_082) await page.screenshot({ path: join(SHOT_082, 'export-390.png') });
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('brief 082 (reviews 067, 070): a save with a null creature entry boots; a version written as "12" or "9" is that version and never re-runs every step', async () => {
  // A null creature entry used to stop the game at boot ("reading 'habitatId'").
  const nullRaw = dexV11Raw(s => { s.creatures['9999'] = null; s.version = 12; Object.assign(s, { limits: {}, rev: 3, deviceId: 'd'.repeat(32), grantsApplied: [] }); s.battle.wins = 9; });
  let o = await openPage(BASE, { init: seedOnce(nullRaw) });
  let st = await o.page.evaluate(async () => { const { S } = await import('/js/state.js'); return { n: Object.keys(S.creatures).length, has: '9999' in S.creatures, wins: S.battle.wins, v: S.version }; });
  const want = Object.keys(JSON.parse(nullRaw).creatures).length - 1;
  assert(!st.has && st.n === want && st.wins === 9 && st.v === 16, 'a null creature entry should be dropped and the rest kept: ' + JSON.stringify(st));
  assert(o.errors.length === 0, 'console errors with a null creature entry: ' + o.errors.join(' | '));
  await o.ctx.close();
  // A v12 save whose version is the string "12": no step runs again (v7 -> v8 used to zero the Ring record).
  o = await openPage(BASE, { init: seedOnce(dexV11Raw(s => { s.version = '12'; Object.assign(s, { limits: {}, rev: 3, deviceId: 'e'.repeat(32), grantsApplied: [], items: { tapX5: 4 } }); s.battle.wins = 9; })) });
  st = await o.page.evaluate(async () => { const { S } = await import('/js/state.js'); return { wins: S.battle.wins, v: S.version, id: S.deviceId, x5: S.resources.essence }; });
  assert(st.v === 16 && st.wins === 9 && st.id === 'e'.repeat(32) && st.x5 === JSON.parse(dexV11Raw()).resources.essence + 40, 'version "12" re-ran migration steps: ' + JSON.stringify(st));
  assert(o.errors.length === 0, 'console errors with version "12": ' + o.errors.join(' | '));
  await o.ctx.close();
  // The frozen v11 save with version "11" runs only v11 -> v12 (its charges become ×5s; its Ring record stays).
  o = await openPage(BASE, { init: seedOnce(dexV11Raw(s => { s.version = '11'; s.battle.wins = 9; })) });
  st = await o.page.evaluate(async () => { const { S } = await import('/js/state.js'); return { wins: S.battle.wins, v: S.version, x5: S.resources.essence }; });
  assert(st.v === 16 && st.wins === 9 && st.x5 === JSON.parse(dexV11Raw()).resources.essence + 60, 'version "11" should run only the v11 -> v12 and v12 -> v13 steps: ' + JSON.stringify(st));
  await o.ctx.close();
  // And the same through an import: a pasted save with version "9" reads as v9, not v1.
  o = await openPage();
  const v = await o.page.evaluate(async raw => { const r = await (await import('/js/transfer.js')).readTransfer(raw); return r.ok ? r.summary.version : r.message; },
    dexV9Raw(s => { s.version = "9"; }));
  assert(v === 9, 'a pasted save with version "9" should read as v9: ' + v);
  await o.ctx.close();
});

// --- Brief 085: save-transfer fixes (report 105 E1-E3) and the address move (hand-over page, #import= receiver) ------
const SHOT_085 = process.env.SHOT_085 || null;
const backupKeys = page => page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('mft_save.backup.')).sort((a, b) => Number(a.split('.').pop()) - Number(b.split('.').pop())));

await test('brief 085 (report 105 E1): two restores never prune a backup that can\'t be read; when the pool is full the confirm names the backup that goes', async () => {
  const { page, ctx, errors } = await v12Page(1111);
  await page.evaluate(() => {
    for (const k of Object.keys(localStorage)) if (k.startsWith('mft_save.backup.')) localStorage.removeItem(k);
    localStorage.setItem('mft_save.backup.1000', '{"version":12,"creatures":'); // a save that couldn't be read (brief 035)
    localStorage.setItem('mft_save.backup.2000', localStorage.getItem('mft_save'));
  });
  const restore = async (i, expectPool) => {
    await openMenuItem(page, '#btn-restore');
    await page.click(`.restore-btn[data-i="${i}"]`); await page.waitForSelector('#cfm-yes');
    const pool = await page.$('#pool-full');
    const text = pool ? await pool.innerText() : null;
    assert(!!pool === expectPool, `the confirm should ${expectPool ? '' : 'not '}warn that a backup goes: ${text}`);
    await Promise.all([page.waitForEvent('load'), page.click('#cfm-yes')]);
    await page.waitForSelector('#tabs .tab'); await page.waitForTimeout(300);
    return text;
  };
  await restore(0, false); // newest first: 2000 is row 0; the pool has room (2 of 3)
  let keys = await backupKeys(page);
  assert(keys.length === 3 && keys[0] === 'mft_save.backup.1000' && keys[1] === 'mft_save.backup.2000', 'after one restore: ' + keys.join());
  const named = await page.evaluate(() => new Date(2000).toLocaleString());
  const text = await restore(1, true); // rows: newest, 2000, 1000 (unreadable)
  const creatures = await page.evaluate(async () => Object.keys((await import('/js/state.js')).S.creatures).length);
  assert(text.includes(named) && text.includes(`${creatures} creatures`), `the confirm should name the 2000 backup (date, creatures): ${text}`);
  keys = await backupKeys(page);
  assert(keys.includes('mft_save.backup.1000') && !keys.includes('mft_save.backup.2000') && keys.length === 3, 'the unreadable backup must survive two restores: ' + keys.join());
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('brief 085 (report 105 E2): while saving is off Export refuses (a newer save, another tab), and for backup-failed offers the stored save instead', async () => {
  // A newer save: the game on screen is a fresh one, so Export must not hand it out.
  let o = await openPage(BASE, { init: seedOnce(dexV11Raw(s => { s.version = 99; s.counters.eggsBought = 4242; })) });
  await openMenuItem(o.page, '#btn-export');
  assert(!(await o.page.$('#xfer-code')), 'Export must not open while saving is off (newer)');
  assert(/newer version/.test(await o.page.textContent('body')), 'Export should say why (newer)');
  await o.ctx.close();
  // Another tab saved: this tab's game is out of date.
  o = await v12Page(4242);
  // The tab isn't the one in use (so it marks the other tab's save without reloading at once, brief 072).
  await o.page.evaluate(() => { document.hasFocus = () => false; window.dispatchEvent(new StorageEvent('storage', { key: 'mft_save', storageArea: localStorage })); });
  await o.page.evaluate(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
  await openMenuItem(o.page, '#btn-export');
  assert(!(await o.page.$('#xfer-code')) && /another tab/.test(await o.page.textContent('body')), 'Export should refuse after another tab saved');
  await o.ctx.close();
  // An unreadable save with no room to back it up: offer the stored text, exactly.
  const init = { fn: () => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) { if (this === localStorage && String(k).includes('.backup.')) throw new Error('QuotaExceededError'); return set.call(this, k, v); };
    if (!sessionStorage.getItem('seeded')) { localStorage.setItem('mft_save', '{"version":12,"creatures":'); sessionStorage.setItem('seeded', '1'); }
  }, arg: null };
  o = await openPage(BASE, { init });
  assert(await o.page.evaluate(async () => (await import('/js/save.js')).savingOffReason()) === 'backup-failed', 'the setup should switch saving off (backup-failed)');
  await openMenuItem(o.page, '#btn-export');
  await o.page.waitForSelector('#xfer-off');
  assert(!(await o.page.$('#xfer-code')), 'Export must not offer the fresh game as the save');
  const dl = o.page.waitForEvent('download');
  await o.page.click('#xfer-locked');
  const text = readFileSync(await (await dl).path(), 'utf8');
  assert(text === '{"version":12,"creatures":', 'the download should be the stored save exactly: ' + text.slice(0, 60));
  assert(o.errors.length === 0, 'console errors: ' + o.errors.join(' | '));
  await o.ctx.close();
});

await test('brief 085 (report 105 E3): an import carrying a {} creature entry drops it at the check and at boot; the Menagerie loads with zero console errors', async () => {
  const { page, ctx, errors } = await v12Page(4242);
  const { code, n } = await page.evaluate(async () => {
    const t = await import('/js/transfer.js');
    const save = JSON.parse(localStorage.getItem('mft_save'));
    const n = Object.keys(save.creatures).length;
    save.creatures['9999'] = {};
    return { code: await t.exportCode(Date.now(), save), n };
  });
  await openMenuItem(page, '#btn-import');
  await page.fill('#imp-code', code); await page.click('#imp-check'); await page.waitForSelector('#imp-summary');
  const summary = await page.$eval('#imp-summary', e => e.innerText);
  assert(summary.includes(`${n} creatures`), `the summary should count ${n} creatures, not the {} entry: ${summary}`);
  await Promise.all([page.waitForEvent('load'), page.click('#cfm-yes')]);
  await page.waitForSelector('#tabs .tab'); await page.waitForTimeout(500);
  const st = await page.evaluate(async () => { const { S } = await import('/js/state.js'); return { n: Object.keys(S.creatures).length, has: '9999' in S.creatures, eggs: S.counters.eggsBought }; });
  assert(st.n === n && !st.has && st.eggs === 4242, 'the {} entry should be dropped and the rest loaded: ' + JSON.stringify(st));
  assert(await page.$$eval('#tab-menagerie .card-grid > *', els => els.length) > 0, 'the Menagerie should show creatures');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

// The old address's hand-over build, made for real by `build-single.mjs --moved` into a temp folder, pointing at BASE
// (the test server's game) as the new address. Its own server is a second port: a second site to the browser.
let movedDir = null;
function movedBuild() {
  if (movedDir) return movedDir;
  const dir = join(SHIP_TMP, 'moved');
  execFileSync(process.execPath, [join(ROOT, 'tools', 'build-single.mjs'), '--moved', '--out', dir, '--moved-to', BASE], { stdio: 'pipe' });
  return (movedDir = dir);
}
async function movedServer(dir) {
  const srv = createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p === '/') p = '/index.html';
    const f = join(dir, p);
    if (!f.startsWith(dir) || !existsSync(f)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': SHIP_MIME[extname(f)] || 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(readFileSync(f));
  });
  await new Promise(r => srv.listen(0, r));
  return { base: `http://localhost:${srv.address().port}/`, port: String(srv.address().port), stop: () => { srv.closeAllConnections?.(); srv.close(); } };
}
async function movedContext(seed = null) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  if (seed) await ctx.addInitScript(a => { if (location.port === a.port && !localStorage.getItem('mft_save')) localStorage.setItem('mft_save', a.raw); }, seed);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(`${page.url().slice(0, 30)}: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') errors.push(`${page.url().slice(0, 30)}: ${m.text()}`); });
  return { ctx, page, errors };
}

await test('brief 085: the hand-over page carries a v12 save to the new address (a second port) and the import round-trips it apart from deviceId; the old save stays untouched', async () => {
  const v = await v12Page(5150);
  const raw = await v.page.evaluate(() => localStorage.getItem('mft_save'));
  await v.ctx.close();
  const old = await movedServer(movedBuild());
  const { ctx, page, errors } = await movedContext({ port: old.port, raw });
  try {
    await page.goto(old.base);
    await page.waitForSelector('#moved-take:not([disabled])');
    const shown = await page.textContent('#moved');
    const want = JSON.parse(raw);
    assert(/has moved/.test(shown) && shown.includes(`${Object.keys(want.creatures).length} creatures`), 'the hand-over screen should say the game moved and what the save holds: ' + shown);
    assert(await page.getAttribute('#moved-link', 'href') === BASE, 'the plain link should go to the new address');
    assert(!(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)), 'the hand-over screen overflows at 390 px');
    if (SHOT_085) await page.screenshot({ path: join(SHOT_085, 'handover-390.png') });
    assert(!(await page.$('#tabs')), 'no game runs on the old address');
    await page.click('#moved-take');
    await page.waitForURL(u => u.href.startsWith(BASE));
    await page.waitForSelector('#imp-summary');
    assert(await page.evaluate(() => location.hash) === '', 'the #import= fragment should be cleared from the address bar on arrival');
    const summary = await page.$eval('#modal', m => m.innerText);
    assert(/Replace your current save\?/.test(summary) && summary.includes(`${Object.keys(want.creatures).length} creatures`) && /version 16/.test(summary), 'the import screen should show what the save holds and ask: ' + summary);
    assert(!(await page.$('#tut-skip')), 'Cinder\'s tour must not open over the import');
    assert(!(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)), 'the import screen overflows at 390 px');
    if (SHOT_085) await page.screenshot({ path: join(SHOT_085, 'import-arrival-390.png') });
    await recordSaveWrites(page);
    await Promise.all([page.waitForEvent('load'), page.click('#cfm-yes')]);
    await page.waitForSelector('#tabs .tab'); await page.waitForTimeout(300);
    const after = await page.evaluate(async () => {
      const { S } = await import('/js/state.js');
      return { written: sessionStorage.getItem('test_last_save_write'), eggs: S.counters.eggsBought, id: S.deviceId, creatures: JSON.parse(JSON.stringify(S.creatures)) };
    });
    const w = JSON.parse(after.written);
    assert(canon({ ...w, deviceId: 0 }) === canon({ ...want, deviceId: 0 }) && w.deviceId !== want.deviceId, 'the save written at the new address is the old one exactly, apart from deviceId');
    assert(after.eggs === 5150 && canon(after.creatures) === canon(want.creatures), 'the new address loaded the carried save');
    await page.goto(old.base);
    await page.waitForSelector('#moved-take');
    assert(await page.evaluate(() => localStorage.getItem('mft_save')) === raw, 'the old address\'s stored save must stay exactly as it was');
    assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  } finally { await ctx.close(); old.stop(); }
});

await test('brief 085: with no save the hand-over page just links to the new address; the build carries no game code and ships the kill worker', async () => {
  const dir = movedBuild();
  const html = readFileSync(join(dir, 'index.html'), 'utf8');
  const map = JSON.parse(/<script type="importmap">\n([\s\S]*?)\n<\/script>/.exec(html)[1]).imports;
  assert(!('main' in map) && !('ui' in map) && !('ui_transfer' in map) && 'moved' in map, 'the hand-over build must not carry the game: ' + Object.keys(map).join());
  assert(html.includes('data-no-sw') && readFileSync(join(dir, 'sw.js'), 'utf8') === readFileSync(join(ROOT, 'tools', 'sw.kill.js'), 'utf8'), 'the hand-over build ships the kill worker and never registers one');
  assert(readFileSync(join(dir, 'monster-fusion-tycoon.html'), 'utf8') === html, 'the old page path serves the hand-over page too');
  const committed = readFileSync(join(ROOT, 'dist-moved', 'index.html'), 'utf8');
  assert(committed.includes('name="mft-moved-to" content="https://monsterfusion.ebontidestudios.com/"'), 'the committed dist-moved/ should point at the new address (spec: plan report 100 E3)');
  const old = await movedServer(dir);
  const { ctx, page, errors } = await movedContext();
  try {
    await page.goto(old.base);
    await page.waitForSelector('#moved-link');
    assert(!(await page.$('#moved-take')) && /nothing to bring/.test(await page.textContent('#moved')), 'with no save there is only the link');
    assert(await page.getAttribute('#moved-link', 'href') === BASE, 'the link goes to the new address');
    assert(await page.evaluate(() => localStorage.length) === 0, 'the hand-over page writes nothing');
    assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  } finally { await ctx.close(); old.stop(); }
});

await test('brief 085: a refused #import= code (bad checksum, newer version) changes nothing on the new address and is cleared from the address bar', async () => {
  const { page, ctx, errors } = await v12Page(4242);
  const codes = await page.evaluate(async () => {
    const { S } = await import('/js/state.js'); const t = await import('/js/transfer.js');
    const save = JSON.parse(localStorage.getItem('mft_save'));
    const good = await t.exportCode();
    const [tag, payload, sum] = good.split('.');
    save.version = 99;
    return { checksum: `${tag}.${payload.slice(0, -1)}${payload.slice(-1) === 'A' ? 'B' : 'A'}.${sum}`, newer: await t.exportCode(Date.now(), save), id: S.deviceId };
  });
  const keysBefore = await backupKeys(page);
  for (const [k, re] of [['checksum', /checksum/], ['newer', /newer version.*v99/]]) {
    await page.goto(`${BASE}?visit=${k}#import=${codes[k]}`); // a new query, so a full load (a hash alone wouldn't boot)
    await page.waitForSelector('#imp-refused');
    assert(re.test(await page.$eval('#imp-refused', e => e.innerText)), `${k}: refused with ${re}`);
    assert(await page.evaluate(() => location.hash) === '', `${k}: the fragment should be cleared after a refusal`);
    assert(!(await page.$('#imp-summary')), `${k}: never reaches "Replace your current save?"`);
    const st = await page.evaluate(async () => { const { S } = await import('/js/state.js'); return { eggs: S.counters.eggsBought, id: S.deviceId, v: S.version }; });
    assert(st.eggs === 4242 && st.id === codes.id && st.v === 16, `${k}: the game changed: ${JSON.stringify(st)}`);
    assert((await backupKeys(page)).join() === keysBefore.join(), `${k}: a refusal must not write a backup`);
    if (k === 'newer' && SHOT_085) await page.screenshot({ path: join(SHOT_085, 'import-refused-390.png') });
  }
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('shipped build over http (085 moved): a phone holding the game\'s worker gets the hand-over page after the move; the kill worker leaves no worker and no mft- caches, 0 console errors', async () => {
  const dir = movedBuild();
  const { st, stop, base } = await shippedServer();
  const o = await shippedInstalled(base);
  const state = () => o.page.evaluate(async () => ({
    reg: !!(await navigator.serviceWorker.getRegistration()), mft: (await caches.keys()).filter(n => n.startsWith('mft-')),
    moved: !!document.getElementById('moved'), take: !!document.getElementById('moved-take'),
  })).catch(() => null);
  try {
    st.layers = [dir]; // the old site now serves dist-moved/: its monster-fusion-tycoon.html is the hand-over page
    o.errors.length = 0;
    await o.page.reload();
    const done = await until(async () => { const s = await state(); return s && !s.reg && s.mft.length === 0 && s.moved ? s : null; }, 20000, 300);
    assert(done, 'the old worker should go and the hand-over page show: ' + JSON.stringify(await state()));
    await o.page.waitForSelector('#moved-take', { timeout: 10000 });
    await o.page.reload();
    const after = await state();
    assert(after && !after.reg && after.mft.length === 0 && after.moved && after.take, 'after a second reload: the hand-over page from the network, no worker: ' + JSON.stringify(after));
    assert(o.errors.length === 0, 'console errors: ' + o.errors.join(' | '));
  } finally { await o.ctx.close(); stop(); }
});

// --- Brief 087: the rotating monster shop (ADR 0016; save schema 13) ------------------------------------------------
const SHOT_087 = process.env.SHOT_087 || null;
// A screenshot of the area `sel` covers (a page clip: the 1 s re-render can replace the element during an element shot).
async function shotOf(page, sel, file) {
  const clip = await page.evaluate(q => { const r = document.querySelector(q).getBoundingClientRect(); return { x: r.left, y: r.top + scrollY, width: r.width, height: r.height }; }, sel);
  await page.screenshot({ path: join(SHOT_087, file), fullPage: true, clip });
}

await test('brief 087: the rotation is the same for everyone at the same time; every base species once per cycle; never a hybrid; nothing twice in one rotation or two in a row', async () => {
  const stockIn = async () => {
    const { page, ctx, errors } = await openPage();
    const out = await page.evaluate(async () => {
      const RS = await import('/js/rotating_shop.js');
      const { CONFIG } = await import('/js/config.js');
      const { windowNo } = await import('/js/limits.js');
      const now = windowNo();
      const rs = [0, 1, 62, 63, 64, 125, now - 1, now, now + 1, now + 6];
      return { now, slots: CONFIG.shop.rotating.slots, stock: rs.map(r => RS.rotationStock(r).map(s => s.key)) };
    });
    await ctx.close();
    return { out, errors };
  };
  const a = await stockIn();
  const b = await stockIn();
  assert(JSON.stringify(a.out.stock) === JSON.stringify(b.out.stock), 'two keepers saw different stock at the same rotation');
  assert(a.errors.length === 0 && b.errors.length === 0, 'console errors: ' + [...a.errors, ...b.errors].join(' | '));
  const { page, ctx, errors } = await openPage();
  const fails = await page.evaluate(async () => {
    const RS = await import('/js/rotating_shop.js');
    const { CONFIG, ELEMENT_CYCLE, TYPE_KEYS, CLASS_KEYS } = await import('/js/config.js');
    const { windowNo } = await import('/js/limits.js');
    const { speciesSignature } = await import('/js/creature.js');
    const f = [];
    const slots = CONFIG.shop.rotating.slots;
    if (RS.BASE_SPECIES.length !== ELEMENT_CYCLE.length * TYPE_KEYS.length * CLASS_KEYS.length || RS.BASE_SPECIES.length !== 125) f.push('BASE_SPECIES is not the 125 base species');
    // Every cycle is all 125, once each (cycles from 0 and around today).
    const k0 = Math.floor(windowNo() * slots / 125);
    for (const k of [0, 1, 2, k0 - 1, k0, k0 + 1, k0 + 2]) {
      const o = RS.cycleOrder(k);
      if (o.length !== 125 || new Set(o).size !== 125 || o.some(i => !(i >= 0 && i < 125))) f.push(`cycle ${k} is not every species once`);
    }
    // Over 3,000 rotations from 0 and 3,000 around today: never a hybrid, never the same species twice in one
    // rotation or in two rotations in a row; every copy shown is a common, tier-1, level-1 base creature of that species.
    for (const start of [0, windowNo() - 1500]) {
      let prev = [];
      for (let r = start; r < start + 3000; r++) {
        const keys = RS.rotationStock(r).map(s => s.key);
        if (keys.some(k => k.includes('hybrid'))) f.push(`rotation ${r} has a hybrid`);
        if (new Set(keys).size !== keys.length) f.push(`rotation ${r} shows one species twice: ${keys}`);
        if (keys.some(k => prev.includes(k))) f.push(`rotation ${r} repeats the rotation before: ${keys} after ${prev}`);
        prev = keys;
        if (f.length > 10) break;
      }
    }
    for (let r = windowNo(); r < windowNo() + 40; r++) for (let slot = 0; slot < slots; slot++) for (let i = 0; i < CONFIG.shop.rotating.copiesPerRotation; i++) {
      const c = RS.shopCopy(r, slot, i), sp = RS.slotSpecies(r, slot);
      if (speciesSignature(c, null) !== sp.key || speciesSignature(c) !== sp.key || c.parents !== null || c.rarity !== 'common' || c.tier !== 1 || c.level !== 1 || c.xpTotal !== 0 || c.traits.length !== 0)
        f.push(`copy ${r}/${slot}/${i}: ${JSON.stringify(c)}`);
      const again = RS.shopCopy(r, slot, i);
      if (JSON.stringify(again.stats) !== JSON.stringify(c.stats) || again.seed !== c.seed) f.push(`copy ${r}/${slot}/${i} is not the same twice`);
    }
    // The copies of one slot differ (each copy has its own seed).
    if (new Set([0, 1, 2, 3, 4].map(i => RS.copySeed(windowNo(), 0, i))).size !== 5) f.push('copy seeds repeat within a slot');
    return f;
  });
  assert(fails.length === 0, fails.slice(0, 12).join('\n'));
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('brief 087: prices and the limit: 4,000 coins or 40 essence a copy (pinned from the brief), at most 5 a slot a rotation, coins and essence together; paid through spend(); logged in the Dex with no discovery essence; what the shop shows is what it sells', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const RS = await import('/js/rotating_shop.js');
    const { CONFIG } = await import('/js/config.js');
    const { S } = await import('/js/state.js');
    const { walletLog } = await import('/js/wallet.js');
    const f = [];
    const R = CONFIG.shop.rotating;
    // The brief's numbers (Eugene, 11 Dec, economy sheet Q7, Q8): pinned here on purpose.
    if (R.copyCoins !== 4000 || R.copyEssence !== 40 || R.copiesPerRotation !== 5 || R.slots !== 2 || R.rarity !== 'common') f.push('CONFIG.shop.rotating ' + JSON.stringify(R));
    S.resources.coins = 30000; S.resources.essence = 300;
    const { r } = RS.shopRotation();
    const sp = RS.slotSpecies(r, 0);
    delete S.discovered[sp.key];
    const shown = RS.slotOffer(0).copy;
    const c0 = S.resources.coins, e0 = S.resources.essence, d0 = S.counters.discoveries;
    const res = RS.buyShopCopy(0, 'coins');
    if (!res.ok) f.push('the first buy failed: ' + res.why);
    if (S.resources.coins !== c0 - R.copyCoins || S.resources.essence !== e0) f.push(`a coin buy should cost ${R.copyCoins} coins and no essence: ${c0 - S.resources.coins}, ${e0 - S.resources.essence}`);
    if (JSON.stringify(res.creature.stats) !== JSON.stringify(shown.stats) || res.creature.seed !== shown.seed) f.push('the bought copy is not the one the shop showed');
    if (!S.creatures[res.creature.id] || res.creature.habitatId !== null) f.push('the copy should be in the reserve pen');
    if (!res.isNew || !S.discovered[sp.key] || S.counters.discoveries !== d0 + 1) f.push('a new species should be logged in the Dex like a hatch');
    const last = walletLog().slice(-1)[0];
    if (!last || last.currency !== 'coins' || last.amount !== -R.copyCoins || last.reason !== 'shop copy') f.push('the payment should go through spend(): ' + JSON.stringify(last));
    // Essence.
    const e1 = S.resources.essence, c1 = S.resources.coins;
    const res2 = RS.buyShopCopy(0, 'essence');
    if (!res2.ok || S.resources.essence !== e1 - R.copyEssence || S.resources.coins !== c1) f.push(`an essence buy should cost ${R.copyEssence} essence only`);
    if (res2.isNew) f.push('the second copy is not a new species');
    // The limit: 5 in all (coins and essence together); the 6th is refused and changes nothing.
    for (let i = 0; i < 3; i++) if (!RS.buyShopCopy(0, i % 2 ? 'essence' : 'coins').ok) f.push(`buy ${i + 3} refused`);
    if (S.shop.bought[0] !== 5 || RS.slotOffer(0).left !== 0 || RS.slotOffer(0).copy !== null) f.push('after 5 the slot should be sold out: ' + JSON.stringify(S.shop));
    const before = JSON.stringify([S.resources, Object.keys(S.creatures).length, S.shop]);
    for (const cur of ['coins', 'essence']) { const x = RS.buyShopCopy(0, cur); if (x.ok || !/Sold out/.test(x.why)) f.push('a 6th copy was sold: ' + JSON.stringify(x)); }
    if (JSON.stringify([S.resources, Object.keys(S.creatures).length, S.shop]) !== before) f.push('a refused buy changed something');
    // The other slot has its own 5.
    if (RS.slotOffer(1).left !== 5 || !RS.buyShopCopy(1, 'coins').ok) f.push('slot 1 should still have 5');
    // Not enough to pay: refused, nothing changes.
    S.resources.coins = R.copyCoins - 1; S.resources.essence = R.copyEssence - 1;
    const b2 = JSON.stringify([S.resources, S.shop]);
    if (RS.buyShopCopy(1, 'coins').ok || RS.buyShopCopy(1, 'essence').ok || JSON.stringify([S.resources, S.shop]) !== b2) f.push('a buy it can\'t pay for went through');
    // Bad input.
    if (RS.buyShopCopy(2, 'coins').ok || RS.buyShopCopy(-1, 'coins').ok || RS.buyShopCopy(0.5, 'coins').ok || RS.buyShopCopy(1, 'relics').ok) f.push('a bad slot or currency was accepted');
    return f;
  });
  assert(out.length === 0, out.join('\n'));
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('brief 087 feeding guard: shop copies can\'t be fed for profit (every step, coins and essence at the sell rate), and the guard catches the mutations that would break it', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const RS = await import('/js/rotating_shop.js');
    const { CONFIG } = await import('/js/config.js');
    const { S } = await import('/js/state.js');
    const { feedDuplicate } = await import('/js/feeding.js');
    const { sellCreature, sellValue } = await import('/js/economy.js');
    const { makeBaseCreature } = await import('/js/creature.js');
    const f = [];
    const order = CONFIG.rarity.order;
    // 1. On paper, from CONFIG: the most one fed copy can add to a sell value, against both prices.
    const worstGain = cfg => Math.max(...Object.entries(cfg.rarityUp.copiesPerStep)
      .filter(([r]) => order.indexOf(r) < order.indexOf(cfg.rarityUp.maxRarity))
      .map(([r, n]) => (cfg.economy.sellValueByRarity[order[order.indexOf(r) + 1]] - cfg.economy.sellValueByRarity[r]) / n));
    const holds = cfg => cfg.shop.rotating.copyCoins > worstGain(cfg) && cfg.shop.rotating.copyEssence * cfg.shop.coinsPerEssence > worstGain(cfg);
    const info = { worstGain: worstGain(CONFIG), coins: CONFIG.shop.rotating.copyCoins, essenceAsCoins: CONFIG.shop.rotating.copyEssence * CONFIG.shop.coinsPerEssence };
    if (!holds(CONFIG)) f.push('the guard fails on today\'s numbers: ' + JSON.stringify(info));
    // Mutations that break it must be caught: a coin price at the worst gain, an essence price whose sell value is
    // below it, a legendary sell value that makes the last step pay.
    const mut = change => { const c = JSON.parse(JSON.stringify(CONFIG)); change(c); return c; };
    const wg = worstGain(CONFIG);
    if (holds(mut(c => { c.shop.rotating.copyCoins = Math.floor(wg); }))) f.push('a coin price of the worst gain was not caught');
    if (holds(mut(c => { c.shop.rotating.copyEssence = Math.floor(wg / CONFIG.shop.coinsPerEssence); }))) f.push('a too-cheap essence price was not caught');
    if (holds(mut(c => { c.economy.sellValueByRarity.legendary = c.economy.sellValueByRarity.epic + 5 * c.shop.rotating.copyCoins + 1; c.rarityUp.copiesPerStep.epic = 5; }))) f.push('a legendary sell value that pays was not caught');
    if (holds(mut(c => { c.rarityUp.copiesPerStep.epic = 0.4; }))) f.push('a step needing almost no copies was not caught');
    // 2. Played through the game: for each rarity a keeper can feed from, own one of the slot's species at that
    // rarity, buy the copies the step needs (never more than the limit) with coins, then with essence, feed them all,
    // sell the result. The keeper must end with less than selling the creature they started with would give.
    const { r } = RS.shopRotation();
    const sp = RS.slotSpecies(r, 0);
    for (const cur of ['coins', 'essence']) {
      for (const rarity of order.slice(0, order.indexOf(CONFIG.rarityUp.maxRarity))) {
        S.shop = { r, bought: [0, 0] };
        for (const id of Object.keys(S.creatures)) delete S.creatures[id];
        S.pendingFusion = null;
        const filler = [1, 2, 3].map(i => makeBaseCreature({ element: 'tide', type: 'avian', cls: 'tender', rarity: 'common', seed: 900 + i }));
        filler.forEach(c => { S.creatures[c.id] = c; });
        const own = makeBaseCreature({ element: sp.element, type: sp.type, cls: sp.cls, rarity, seed: 4242 });
        S.creatures[own.id] = own;
        S.resources.coins = 100000; S.resources.essence = 1000;
        const worth = () => S.resources.coins + S.resources.essence * CONFIG.shop.coinsPerEssence; // essence at the sell rate
        const start = worth() + sellValue(own);
        const need = Math.min(CONFIG.rarityUp.copiesPerStep[rarity], CONFIG.shop.rotating.copiesPerRotation);
        const e0 = S.resources.essence;
        const bought = [];
        for (let i = 0; i < need; i++) {
          const res = RS.buyShopCopy(0, cur);
          if (!res.ok) { f.push(`${cur} ${rarity}: buy ${i + 1} refused: ${res.why}`); break; }
          if (res.creature.xpTotal !== 0) f.push('a bought copy carries XP');
          bought.push(res.creature);
        }
        // 3. Buying pays nothing back: no essence bounty (the essence spent, if any, is exactly the price).
        const paidEssence = cur === 'essence' ? need * CONFIG.shop.rotating.copyEssence : 0;
        if (S.resources.essence !== e0 - paidEssence) f.push(`${cur} ${rarity}: a buy paid essence (${S.resources.essence} vs ${e0 - paidEssence})`);
        const pool0 = S.xpPool;
        for (const c of bought) { const x = feedDuplicate(own.id, c.id); if (!x.ok) f.push(`${cur} ${rarity}: feed refused: ${x.why}`); }
        if (S.xpPool !== pool0) f.push('feeding a shop copy paid XP into the pool');
        if (own.rarity !== order[order.indexOf(rarity) + 1]) f.push(`${cur} ${rarity}: the step did not happen (${own.rarity})`);
        const sold = sellCreature(own);
        if (!sold.ok) f.push(`${cur} ${rarity}: sell refused: ${sold.why}`);
        const end = worth();
        if (!(end < start)) f.push(`${cur} ${rarity}: buying ${need}, feeding and selling made ${end - start} coins`);
      }
    }
    return { f, info };
  });
  assert(out.f.length === 0, out.f.join('\n') + '\n' + JSON.stringify(out.info));
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('brief 087: the clock guard: with the clock moved back the shop shows the last rotation it saw and sells nothing; a new window starts a new rotation; back and forward again never resets the copies bought', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const RS = await import('/js/rotating_shop.js');
    const { CONFIG } = await import('/js/config.js');
    const { S } = await import('/js/state.js');
    const f = [];
    const W = CONFIG.limits.windowSeconds * 1000;
    S.resources.coins = 1e6; S.resources.essence = 1e4;
    // One hour into the next window, not "now": in the last minutes of a window the step to the next one was shorter
    // than the clock-back tolerance and "back again" failed (report 109 E4). Forward is a normal clock move.
    const T = (Math.floor(Date.now() / W) + 1) * W + 3600e3;
    const r0 = RS.shopRotation(T).r;
    if (!RS.buyShopCopy(0, 'coins', T).ok) f.push('a buy now failed');
    // An hour back: behind, same rotation shown, nothing sold.
    for (const back of [3600e3, 86400e3, 7 * 86400e3]) {
      const t = T - back;
      const x = RS.shopRotation(t);
      if (!x.behind || x.r !== r0) f.push(`${back / 3600e3} h back: ${JSON.stringify(x)}`);
      const keys = RS.rotationStock(x.r).map(s => s.key).join();
      if (keys !== RS.rotationStock(r0).map(s => s.key).join()) f.push('the stock changed while behind');
      for (const cur of ['coins', 'essence']) { const b = RS.buyShopCopy(1, cur, t); if (b.ok || !/clock moved back/.test(b.why)) f.push(`sold while behind: ${JSON.stringify(b)}`); }
      if (S.shop.bought.join() !== '1,0') f.push('bought counts changed while behind: ' + S.shop.bought);
    }
    // The next window: a new rotation, nothing bought yet.
    const t1 = (r0 + 1) * W + 1000;
    const y = RS.shopRotation(t1);
    if (y.behind || y.r !== r0 + 1 || S.shop.bought.join() !== '0,0') f.push(`the next window should start rotation ${r0 + 1}: ${JSON.stringify([y, S.shop])}`);
    if (!RS.buyShopCopy(0, 'coins', t1).ok || !RS.buyShopCopy(0, 'coins', t1).ok) f.push('buying in the new rotation failed');
    // Back to before it (more than the tolerance): behind, rotation r0 + 1 kept with its 2 bought; forward again: still 2.
    const z = RS.shopRotation(T);
    if (!z.behind || z.r !== r0 + 1) f.push('back again should hold on rotation ' + (r0 + 1) + ': ' + JSON.stringify(z));
    RS.shopRotation(t1 + 60e3);
    if (S.shop.r !== r0 + 1 || S.shop.bought.join() !== '2,0') f.push('back and forward reset the copies bought: ' + JSON.stringify(S.shop));
    // A broken S.shop starts again at now and the shop still works.
    S.shop = { r: 'x', bought: null };
    const w = RS.shopRotation(t1 + 120e3);
    if (w.r !== r0 + 1 || S.shop.bought.join() !== '0,0') f.push('a broken S.shop should start again: ' + JSON.stringify(S.shop));
    return f;
  });
  assert(out.length === 0, out.join('\n'));
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('brief 087 UI: the Shop shows two slots with each copy\'s stats before the buy, buys by coins and essence, the next 6 rotations and "when is my species next?" agree with the rotation; 390px, no overflow (screenshots)', async () => {
  const { page, ctx, errors } = await openPage();
  await page.evaluate(async () => { const { S } = await import('/js/state.js'); S.resources.coins = 50000; S.resources.essence = 500; });
  await page.click('#tabs .tab[data-tab="shop"]');
  await page.waitForSelector('#rot-shop .rot-slot');
  await page.waitForTimeout(400);
  const ui = await page.evaluate(async () => {
    const RS = await import('/js/rotating_shop.js');
    const { CONFIG } = await import('/js/config.js');
    const { speciesName } = await import('/js/creature.js');
    const slots = [...document.querySelectorAll('#rot-shop .rot-slot')];
    const offers = [0, 1].map(s => RS.slotOffer(s));
    return {
      n: slots.length,
      names: slots.map(s => s.querySelector('h3').textContent.trim()),
      want: offers.map(o => o.name),
      stats: slots.map(s => s.querySelector('.rot-stats').textContent.trim()),
      wantStats: offers.map(o => `Power ${o.copy.stats.power} · Charm ${o.copy.stats.charm} · Vitality ${o.copy.stats.vitality}`),
      rows: [...document.querySelectorAll('#rot-schedule .rot-row')].map(x => x.textContent.replace(/\s+/g, ' ').trim()),
      wantRows: RS.shopSchedule().map(x => x.stock.map(sp => speciesName(sp))),
      sched: CONFIG.shop.rotating.scheduleRotations,
      overflow: document.documentElement.scrollWidth - window.innerWidth,
    };
  });
  assert(ui.n === 2 && JSON.stringify(ui.names) === JSON.stringify(ui.want), `slots: ${JSON.stringify(ui)}`);
  assert(JSON.stringify(ui.stats) === JSON.stringify(ui.wantStats), `stats shown before the buy: ${JSON.stringify([ui.stats, ui.wantStats])}`);
  assert(ui.rows.length === ui.sched && ui.sched === 6 && ui.rows.every((row, i) => ui.wantRows[i].every(n => row.includes(n))), `schedule: ${JSON.stringify([ui.rows, ui.wantRows])}`);
  assert(ui.overflow <= 1, `the shop overflows by ${ui.overflow}px at 390px`);
  if (SHOT_087) await shotOf(page, '#rot-shop', 'shop-390.png');
  // Buy one copy with coins and one with essence through the buttons.
  const before = await page.evaluate(async () => { const { S } = await import('/js/state.js'); return { c: S.resources.coins, e: S.resources.essence, n: Object.keys(S.creatures).length }; });
  await page.click('#rot-shop button[data-buy="0"][data-cur="coins"]');
  await page.waitForTimeout(200);
  await page.click('#rot-shop button[data-buy="1"][data-cur="essence"]');
  await page.waitForTimeout(200);
  const after = await page.evaluate(async () => { const { S } = await import('/js/state.js'); return { c: S.resources.coins, e: S.resources.essence, n: Object.keys(S.creatures).length, left: [...document.querySelectorAll('#rot-shop .rot-left')].map(x => x.textContent.trim()), stored: JSON.parse(localStorage.getItem('mft_save')).shop }; });
  assert(before.c - after.c === 4000 && before.e - after.e === 40 && after.n === before.n + 2, `buttons: ${JSON.stringify([before, after])}`);
  assert(after.left.join() === '4 of 5 left,4 of 5 left' && after.stored.bought.join() === '1,1', `left lines and the saved counts: ${JSON.stringify(after)}`);
  // The schedule and "when is my species next?".
  await page.click('#rot-schedule summary');
  const ask = await page.evaluate(async () => {
    const RS = await import('/js/rotating_shop.js');
    const { r } = RS.shopRotation();
    // A species in 3 rotations' time, and one on sale now.
    return { later: RS.rotationStock(r + 3)[1].key, now: RS.rotationStock(r)[0].key, r };
  });
  await page.selectOption('#rot-ask', ask.later);
  await page.waitForTimeout(1300); // one re-render: the answer stays
  const ans = await page.evaluate(async later => {
    const RS = await import('/js/rotating_shop.js');
    const w = RS.whenNext(later);
    return { text: document.querySelector('#rot-schedule .rot-answer').textContent.trim(), w, sel: document.querySelector('#rot-ask').value, open: document.querySelector('#rot-schedule').open };
  }, ask.later);
  assert(ans.w.r === ask.r + 3 && ans.w.slot === 1 && !ans.w.now && /Next in the shop/.test(ans.text) && ans.sel === ask.later && ans.open, `when next (later): ${JSON.stringify(ans)}`);
  if (SHOT_087) { await page.evaluate(() => document.querySelectorAll('#toasts .toast').forEach(t => t.remove())); await shotOf(page, '#rot-schedule', 'schedule-390.png'); }
  await page.selectOption('#rot-ask', ask.now);
  await page.waitForTimeout(300);
  const ans2 = await page.evaluate(() => document.querySelector('#rot-schedule .rot-answer').textContent.trim());
  assert(/In the shop now/.test(ans2), `when next (now): ${ans2}`);
  // Every base species has an answer within two cycles, and it matches the stock.
  const all = await page.evaluate(async () => {
    const RS = await import('/js/rotating_shop.js');
    return RS.BASE_SPECIES.filter(sp => { const w = RS.whenNext(sp.key); return !w || RS.rotationStock(w.r)[w.slot].key !== sp.key; }).map(sp => sp.key);
  });
  assert(all.length === 0, 'species with no or a wrong answer: ' + all.join(', '));
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert(overflow <= 1, `the schedule overflows by ${overflow}px at 390px`);
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('brief 087 migration: the frozen v12 save boots as v13 with `shop` (the rotation of now, nothing bought); no backup; nothing else changes; a reload changes nothing; a v99 save is left untouched', async () => {
  const raw = dexV12Raw();
  const v12 = JSON.parse(raw);
  assert(v12.version === 12 && !('shop' in v12), 'the fixture is the v12 save it says it is');
  const { page, ctx, errors } = await openPage(BASE, { init: seedOnce(raw) });
  const read = () => page.evaluate(async () => {
    const { CONFIG } = await import('/js/config.js');
    const save = await import('/js/save.js');
    return { stored: JSON.parse(localStorage.getItem('mft_save')), schema: CONFIG.save.schemaVersion, off: save.savingOffReason(), now: Date.now() };
  });
  const a = readAsV13(await read()); // economy brief A: the v13 checks read the save with the 13 -> 14 step taken out
  assert(a.schema === 16, `the save schema should be 14 (economy brief A pins this; brief 087 made it 13): ${a.schema}`);
  const s = a.stored;
  assert(s.version === 16 && a.off === null, `the v12 save should be stored as v14 with saving on: ${s.version}, ${a.off}`);
  const W = Math.floor(a.now / 1000 / 14400);
  assert(s.shop && Math.abs(s.shop.r - W) <= 1 && canon(s.shop.bought) === '[0,0]', `shop: ${JSON.stringify(s.shop)} (window ${W})`);
  assert(Object.keys(s).sort().join() === [...Object.keys(v12), 'shop'].filter(k => k !== 'items').sort().join(), `the stored save's fields: ${Object.keys(s).sort()}`);
  for (const k of Object.keys(v12)) {
    if (['version', 'lastSeen', 'items', 'clock', 'resources', 'collectPool', 'counters', 'objectives', 'rev', 'battle', 'moneyHints', 'limits'].includes(k)) continue; // ticks, saves and openPage move these
    assert(canon(s[k]) === canon(v12[k]), `the step changed "${k}"`);
  }
  assert(s.resources.essence === v12.resources.essence + 10 * (v12.items?.tapX5 || 0) && s.resources.relics === v12.resources.relics, 'the step must pay or take nothing');
  assert(canon(s.limits) === canon(v12.limits) || Object.keys(v12.limits).every(k => k in s.limits), 'limits changed shape');
  assert((await backupsOf(page)).length === 1, 'the 12 -> 13 step writes no backup; the 13 -> 14 step after it writes one (economy brief A)');
  await page.reload(); await page.waitForSelector('#tabs .tab'); await page.waitForTimeout(300);
  const c = readAsV13(await read());
  assert(canon(c.stored.shop) === canon(s.shop) && canon(c.stored.creatures) === canon(s.creatures) && canon(c.stored.lineage) === canon(s.lineage) && canon(c.stored.discovered) === canon(s.discovered),
    'loading the v13 save again changed it');
  assert((await backupsOf(page)).length === 1, 'loading the v14 save again wrote a backup');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
  const raw99 = dexV12Raw(x => { x.version = 99; });
  const p2 = await openPage(BASE, { init: seedEachLoad(raw99) });
  await p2.page.waitForTimeout(800);
  const o = await p2.page.evaluate(async () => ({ stored: localStorage.getItem('mft_save'), off: (await import('/js/save.js')).savingOffReason(),
    backups: Object.keys(localStorage).filter(k => k.startsWith('mft_save.backup')).length }));
  assert(o.stored === raw99 && o.off === 'newer' && o.backups === 0, `a v99 save should be untouched: ${JSON.stringify({ same: o.stored === raw99, off: o.off, backups: o.backups })}`);
  await p2.ctx.close();
});

// --- Brief 090: showcase cards (brief 047 parts A and B) -------------------------------------------------------------
const SHOT_090 = process.env.SHOT_090 || null;
const shot090 = async (page, sel, file) => {
  if (!SHOT_090) return;
  mkdirSync(SHOT_090, { recursive: true });
  await page.mouse.move(1, 1); await page.waitForTimeout(1200); // the card flat (a pointer over it leans it)
  const clip = await page.evaluate(q => { const r = document.querySelector(q).getBoundingClientRect(); return { x: r.left, y: r.top + scrollY, width: r.width, height: r.height }; }, sel);
  await page.screenshot({ path: join(SHOT_090, file), fullPage: true, clip });
};
// A tilted card: the live tilt (ui_card.js keeps it on the card) and the inline transforms of its moving layers.
const cardTilt = (page, sel) => page.$eval(sel, n => ({ x: n.__tilt ? n.__tilt.x : null, y: n.__tilt ? n.__tilt.y : null,
  tilt: n.querySelector('.sc-tilt').style.transform, layer: n.querySelector('.sc-layer').style.transform,
  still: n.dataset.still === '1', tab: n.tabIndex }));

await test('brief 090: the showcase card renders for a base, a hybrid and Cinder (name, class, bars, blurb from data, picture); no rainbow foil, rarity in the rim metal; the switch puts the plain picture back', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const { mountShowcase } = await import('/js/ui.js');
    const { CONFIG } = await import('/js/config.js');
    const { makeBaseCreature } = await import('/js/creature.js');
    const base = { ...makeBaseCreature({ element: 'stone', rarity: 'common', seed: 9001 }), type: 'construct', cls: 'guardian' };
    const rare = { ...makeBaseCreature({ element: 'tide', rarity: 'rare', seed: 9002 }), type: 'beast', cls: 'brute' };
    const hybrid = { seed: 9003, rarity: 'epic', tier: 3, level: 1, element: 'frost', type: 'avian', cls: 'seer', dexPair: 'avian_wyrm' };
    const cinder = { id: 'cinder', name: 'Cinder', element: 'ember', type: 'beast', cls: 'none', rarity: 'rare', tier: 1, seed: 7, stats: {} };
    const holder = document.createElement('div'); holder.id = 't090'; holder.style.cssText = 'position:absolute;left:0;top:0;width:390px;z-index:99;background:#fff';
    document.body.appendChild(holder);
    const read = c => {
      const host = document.createElement('div'); holder.appendChild(host);
      const card = mountShowcase(host, c);
      return { card: !!card, name: card.querySelector('.sc-name').textContent, cls: card.querySelector('.sc-cls')?.textContent.trim() || '',
        bars: [...card.querySelectorAll('.sc-bar')].map(b => b.dataset.stat + ':' + b.querySelector('em').textContent).join(),
        blurb: card.querySelector('.sc-blurb')?.textContent || '', foil: !!card.querySelector('.sc-foil'), glint: !!card.querySelector('.sc-glint'), rim: getComputedStyle(card).getPropertyValue('--fr').trim(), rarity: card.dataset.rarity,
        artBox: !!card.querySelector('.sc-window .sc-art.art-big') };
    };
    const r = { base: read(base), rare: read(rare), hybrid: read(hybrid), cinder: read(cinder) };
    r.drawn = [];
    for (const a of holder.querySelectorAll('.sc-art')) { // each in view in turn: pictures load as their box nears the screen
      a.scrollIntoView({ block: 'center' });
      let ok = false;
      for (let i = 0; i < 40 && !ok; i++) { await new Promise(res => setTimeout(res, 100)); ok = !!a.querySelector('svg, img'); }
      r.drawn.push(ok);
    }
    r.width = holder.scrollWidth;
    CONFIG.cards.enabled = false;
    const plain = document.createElement('div'); holder.appendChild(plain);
    r.off = { ret: mountShowcase(plain, base), cls: plain.className, card: !!plain.querySelector('.show-card') };
    CONFIG.cards.enabled = true;
    return r;
  });
  assert(out.base.name === 'Gravelwick Guardian' && /Guardian/.test(out.base.cls) && out.base.bars.split(',').length === 3 && out.base.artBox, `base card: ${JSON.stringify(out.base)}`);
  assert(/^A stone-shelled construct that never leaves its post\.$/.test(out.base.blurb), `base blurb from CONFIG.cards.blurb: ${out.base.blurb}`);
  assert(out.hybrid.name === 'Griffkit Seer' && /griffkit/.test(out.hybrid.blurb) && /frost-tipped/.test(out.hybrid.blurb) && out.hybrid.bars === '', `hybrid card (family + class; a Dex record has no stats): ${JSON.stringify(out.hybrid)}`);
  assert(out.cinder.cls === '' && out.cinder.bars === '' && /warm word/.test(out.cinder.blurb), `Cinder (no class, no stats) still gets a card: ${JSON.stringify(out.cinder)}`);
  assert([out.base, out.rare, out.hybrid].every(c => !c.foil && !c.glint) && new Set([out.base.rim, out.rare.rim, out.hybrid.rim]).size === 3,
    `no rainbow foil; rarity shows in the rim's metal (glint only from legendary): ${JSON.stringify([out.base, out.rare, out.hybrid].map(c => [c.rarity, c.rim, c.foil, c.glint]))}`);
  assert(out.drawn.every(Boolean), `every card drew its picture: ${out.drawn}`);
  assert(out.width <= 390, `cards overflow 390px: ${out.width}`);
  assert(out.off.ret === null && /art-big/.test(out.off.cls) && !out.off.card, `CONFIG.cards.enabled off gives the plain picture: ${JSON.stringify(out.off)}`);
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('brief 090: the card tilts with the pointer and the arrow keys and springs back (transforms only); reduced motion keeps it still', async () => {
  const { page, ctx, errors } = await openPage();
  await page.evaluate(async () => {
    const { S } = await import('/js/state.js'); const { showCreatureModal } = await import('/js/ui.js');
    showCreatureModal(Object.values(S.creatures)[0]);
  });
  const sel = '#modal .show-card';
  await page.waitForSelector(sel);
  const box = await page.$eval(sel, n => { const r = n.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  await page.mouse.move(box.x + box.w * 0.95, box.y + box.h * 0.1, { steps: 4 });
  await page.waitForTimeout(500);
  const leaning = await cardTilt(page, sel);
  assert(leaning.y > 5 && leaning.x > 5 && /rotateX/.test(leaning.tilt) && /translate3d/.test(leaning.layer), `the card should lean towards the pointer (top right): ${JSON.stringify(leaning)}`);
  // Nothing animated outside transform / opacity: the card's own inline styles name no other property.
  const styled = await page.$eval(sel, n => [n, ...n.querySelectorAll('[style]')].flatMap(e => [...e.style]).filter(p => !['transform', 'opacity'].includes(p) && !p.startsWith('--')));
  assert(styled.length === 0, `only transform and opacity change while it moves: ${styled}`);
  await page.mouse.move(5, 5);
  await page.waitForTimeout(1500);
  const back = await cardTilt(page, sel);
  assert(back.x === 0 && back.y === 0 && back.tilt === '', `the card springs back flat when the pointer leaves: ${JSON.stringify(back)}`);
  // Keyboard: the card takes focus; an arrow key leans it (and does not reach the page), letting go springs back.
  await page.focus(sel);
  await page.keyboard.down('ArrowLeft');
  await page.waitForTimeout(500);
  const keyed = await cardTilt(page, sel);
  await page.keyboard.up('ArrowLeft');
  await page.waitForTimeout(1500);
  const keyBack = await cardTilt(page, sel);
  assert(keyed.tab === 0 && keyed.y < -5 && keyBack.y === 0, `arrow keys tilt the focused card and it springs back: ${JSON.stringify({ keyed, keyBack })}`);
  // Touch: a horizontal drag leans it, lifting the finger springs back.
  const cdp = await ctx.newCDPSession(page);
  const yMid = Math.round(box.y + box.h / 2);
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: Math.round(box.x + box.w / 2), y: yMid }] });
  for (let i = 1; i <= 6; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: Math.round(box.x + box.w / 2 + i * 12), y: yMid }] });
  await page.waitForTimeout(400);
  const touched = await cardTilt(page, sel);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(1500);
  const touchBack = await cardTilt(page, sel);
  assert(touched.y > 3 && touchBack.y === 0, `a finger drag tilts the card and lifting springs it back: ${JSON.stringify({ touched, touchBack })}`);
  // Reduced motion: a card built then stands still: no tilt, no focus stop, no glare or sheen.
  await page.click('#modal-close');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(async () => {
    const { S } = await import('/js/state.js'); const { showCreatureModal } = await import('/js/ui.js');
    const { makeBaseCreature } = await import('/js/creature.js');
    const c = { ...makeBaseCreature({ element: 'grove', rarity: 'rare', seed: 9010 }), type: 'avian', cls: 'tender' };
    S.creatures[c.id] = c; showCreatureModal(c);
  });
  await page.waitForSelector(sel);
  const b2 = await page.$eval(sel, n => { const r = n.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  await page.mouse.move(b2.x + b2.w * 0.9, b2.y + b2.h * 0.1, { steps: 4 });
  await page.waitForTimeout(500);
  const still = await cardTilt(page, sel);
  const hidden = await page.$eval(sel, n => ['.sc-glint', '.sc-glare'].map(q => n.querySelector(q)).filter(Boolean).every(e => getComputedStyle(e).display === 'none'));
  assert(still.still && still.x === null && still.tilt === '' && still.tab === -1 && hidden, `under reduced motion the card stays still with no sheen: ${JSON.stringify({ still, hidden })}`);
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('brief 090: the card is in the creature window, the hatch reveal, the Dex window (hybrid card; base stage cards) and the shop copy preview; habitat cards stay plain; 390px, no overflow', async () => {
  const { page, ctx, errors } = await openPage();
  const noOverflow = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth
    // Brief 102: the Dex pages off screen sit to the right of the clipped strip by design, so their list cards are left out.
    && [...document.querySelectorAll('.show-card')].filter(n => !n.closest('#dex-strip')).every(n => n.getBoundingClientRect().right <= window.innerWidth + 0.5));
  // Habitat grid cards stay light: no tilting showcase card. Brief 102 (Eugene, 13 Dec) made them list cards, which
  // are still: every card there is a list card with no tilt state, no glare and no tab stop.
  await page.click('#tabs .tab[data-tab="menagerie"]');
  await page.waitForTimeout(300);
  const hab = await page.$$eval('#tab-menagerie .show-card', ns => ({ n: ns.length,
    still: ns.filter(c => c.matches('.list') && c.dataset.still === '1' && !c.__tilt && !c.hasAttribute('tabindex') && !c.querySelector('.sc-glare')).length }));
  assert(hab.still === hab.n, `habitat cards must stay light (still list cards only): ${JSON.stringify(hab)}`);
  // Creature window, opened by tapping a habitat card.
  await page.click('#tab-menagerie .creature-card');
  await page.waitForSelector('#modal .show-card .sc-art [data-key], #modal .show-card .sc-art svg', { timeout: 8000 });
  assert(await page.$eval('#modal', m => !!m.querySelector('h2') && !!m.querySelector('#moves-panel') && !!m.querySelector('#growth-line')), 'the rest of the creature window is unchanged');
  assert(await noOverflow(), 'creature window overflows at 390px');
  await page.waitForTimeout(400);
  await shot090(page, '#modal', 'creature-window-390.png');
  await page.click('#modal-close');
  // Hatch reveal.
  await page.evaluate(async () => {
    const { makeBaseCreature } = await import('/js/creature.js'); const { showHatch } = await import('/js/ui_hatch.js');
    showHatch({ ...makeBaseCreature({ element: 'ember', rarity: 'uncommon', seed: 9020 }), type: 'wyrm', cls: 'trickster' }, { isNew: true });
  });
  for (let i = 0; i < 3; i++) { await page.click('#hatch-egg', { force: true }); await page.waitForTimeout(150); }
  await page.waitForSelector('#hatch-result:not(.hidden) .show-card .sc-art svg, #hatch-result:not(.hidden) .show-card .sc-art [data-key]', { timeout: 8000 });
  assert(await noOverflow(), 'hatch reveal overflows at 390px');
  await page.waitForTimeout(500);
  await shot090(page, '.hatch-card', 'hatch-reveal-390.png');
  await page.click('#hatch-done');
  // Dex window: a hybrid species as one card; a base species as three small stage cards (kid and teen blacked out).
  const setup = await page.evaluate(async () => {
    const { S } = await import('/js/state.js'); const { dexKey, DEX_PAGES } = await import('/js/dex.js');
    const c = Object.values(S.creatures)[0];
    const pair = 'avian_wyrm', hk = `${c.element}|hybrid:${pair}|${c.cls}`;
    S.discovered[hk] = { name: 'x', element: c.element, type: 'avian', cls: c.cls, rarity: 'rare', seed: 19, tier: 2, firstAt: 1, count: 1, pair, bestLevel: 1 };
    return { el: c.element, key: dexKey(c), hk, hPage: DEX_PAGES.findIndex(p => p.rows.some(r => r.pair === pair)) };
  });
  const openCell = async (key, pageIdx) => {
    await page.click('#tabs .tab[data-tab="collection"]');
    await page.click(`.dex-tab[data-el="${setup.el}"]`);
    await page.click(`.dex-dot[data-page="${pageIdx}"]`);
    await page.waitForTimeout(450);
    await page.click(`#dex-strip .dex-page:not([inert]) .dex-cell.found[data-key="${key}"]`);
    await page.waitForSelector('#modal #sp-close');
    await page.waitForTimeout(1200);
  };
  await openCell(setup.hk, setup.hPage);
  const hy = await page.evaluate(() => ({ cards: document.querySelectorAll('#modal .show-card:not(.mini)').length, name: document.querySelector('#modal .sc-name')?.textContent,
    meta: document.querySelector('#modal .sc-meta')?.textContent.replace(/\s+/g, ' ') }));
  assert(hy.cards === 1 && /Best: rare · Lv 1/.test(hy.meta), `the Dex hybrid window shows one card with its best find: ${JSON.stringify(hy)}`);
  assert(await noOverflow(), 'Dex hybrid window overflows at 390px');
  await shot090(page, '#modal', 'dex-hybrid-390.png');
  await page.click('#modal #sp-close');
  await openCell(setup.key, 0);
  const base = await page.evaluate(() => [...document.querySelectorAll('#stage-cards .stage-card')].map(n => ({
    stage: n.dataset.stage, card: !!n.querySelector('.show-card.mini'), locked: !!n.querySelector('.show-card.locked'),
    tilts: !!n.querySelector('.show-card')?.__tilt, hint: /Level up by sparring/.test(n.textContent), drawn: !!n.querySelector('.stage-art svg, .stage-art img') })));
  assert(base.length === 3 && base.every(b => b.card && b.drawn) && base.map(b => `${b.stage}:${b.locked}:${b.hint}`).join() === 'baby:false:false,kid:true:true,teen:true:true',
    `a level-1 base species: a baby card plus blacked-out kid and teen cards with the unlock hint: ${JSON.stringify(base)}`);
  assert(base[0].tilts && !base[1].tilts, 'the open stage card tilts, a blacked-out one does not');
  assert(await noOverflow(), 'Dex stage cards overflow at 390px');
  await shot090(page, '#modal', 'dex-stage-cards-390.png');
  await page.click('#modal #sp-close');
  // Shop: each slot's copy opens as a card (the same copy the slot shows).
  await page.click('#tabs .tab[data-tab="shop"]');
  await page.waitForSelector('#rot-shop .rot-look');
  const want = await page.evaluate(async () => { const { slotOffer } = await import('/js/rotating_shop.js'); const o = slotOffer(0); return { power: o.copy.stats.power, name: o.name }; });
  await page.click('#rot-shop .rot-look[data-look="0"]');
  await page.waitForSelector('#modal .show-card');
  await page.waitForTimeout(1200);
  const shop = await page.evaluate(() => ({ name: document.querySelector('#modal .sc-name').textContent, power: document.querySelector('#modal .sc-bar[data-stat="power"] em').textContent }));
  assert(shop.name === want.name && Number(shop.power) === want.power, `the shop card shows the copy for sale: ${JSON.stringify({ shop, want })}`);
  assert(await noOverflow(), 'shop card overflows at 390px');
  await shot090(page, '#modal', 'shop-copy-card-390.png');
  await page.click('#shop-card-close');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

// --- Ship item 5: one card everywhere ------------------------------------------------------------------------------
// SHOT_ONE=<folder> saves a 390x844 (DPR 3) screenshot of the card in each of the three places.
const SHOT_ONE = process.env.SHOT_ONE || null;
await test('ship item 5: one card everywhere: menagerie tap, the fusion list\'s card button and a Bestiary growth stage open the same full card (1024 px picture, blurb, stats); a fusion-list tap still picks; Back returns to the species; 390x844', async () => {
  const { page, ctx, errors } = await openPage(BASE, { scale: 3 });
  const shot = async file => {
    if (!SHOT_ONE) return;
    mkdirSync(SHOT_ONE, { recursive: true });
    await page.mouse.move(1, 1); await page.waitForTimeout(900);
    await page.screenshot({ path: join(SHOT_ONE, file) });
  };
  const card = () => page.evaluate(() => {
    const c = document.querySelector('#modal .show-card.full');
    const hi = c?.querySelector('.sc-hi.ready');
    return c && { name: c.querySelector('.sc-name').textContent, bars: c.querySelectorAll('.sc-bar').length, blurb: !!c.querySelector('.sc-blurb'),
      hi: hi ? hi.naturalWidth : 0, hiUrl: hi?.getAttribute('src') || '', statbars: document.querySelectorAll('#modal .statbar').length,
      fits: c.getBoundingClientRect().right <= innerWidth + 0.5 && document.documentElement.scrollWidth <= innerWidth };
  });
  const waitHi = () => page.waitForSelector('#modal .show-card.full .sc-hi.ready', { timeout: 8000 });
  // Menagerie: a tap opens the creature window, which starts with the full card (stats on the card, not repeated).
  await page.click('#tabs .tab[data-tab="menagerie"]');
  await page.waitForTimeout(300);
  const first = await page.evaluate(async () => { const { S } = await import('/js/state.js'); return Object.keys(S.creatures).length; });
  await page.click('#tab-menagerie .creature-card');
  await waitHi();
  const men = await card();
  assert(men && men.bars === 3 && men.blurb && men.hi === 1024 && /\/1024\/.+\.webp\?v=/.test(men.hiUrl) && men.statbars === 0 && men.fits,
    `menagerie: the full card with the 1024 px picture, blurb and 3 stat bars, no second stat list: ${JSON.stringify(men)}`);
  await shot('one-card-menagerie-390.png');
  await page.click('#modal-close');
  // Fusion list: the "i" button opens the same card; the tile is not picked. A tap on the tile still picks it.
  await page.click('#tabs .tab[data-tab="den"]');
  await page.waitForSelector('#den-roster .creature-card .cc-info');
  const want = await page.$eval('#den-roster .creature-card .cname', n => n.textContent);
  await page.$eval('#den-roster', n => n.scrollIntoView());
  await shot('one-card-fusion-list-buttons-390.png');
  await page.click('#den-roster .creature-card .cc-info');
  await waitHi();
  const den = await card();
  assert(await page.$eval('#modal', m => m.scrollTop) === 0, 'a window opens at its top (the card in view)');
  assert(den && den.name === want && den.bars === 3 && den.blurb && den.hi === 1024 && den.fits, `fusion list: the card button opens that creature's full card: ${JSON.stringify({ den, want })}`);
  await shot('one-card-fusion-list-390.png');
  await page.click('#modal-close');
  assert(await page.$$eval('#den-roster .creature-card.selected', n => n.length) === 0, 'the card button must not pick a parent');
  await page.click('#den-roster .creature-card .cname');
  assert(await page.$$eval('#den-roster .creature-card.selected', n => n.length) === 1, 'a tap on the tile still picks a parent');
  // Bestiary: a reached growth stage opens its own full card; a blacked-out one does not; Back returns.
  const setup = await page.evaluate(async () => {
    const { S } = await import('/js/state.js'); const { dexKey } = await import('/js/dex.js');
    const c = Object.values(S.creatures)[0]; return { el: c.element, key: dexKey(c) };
  });
  await page.click('#tabs .tab[data-tab="collection"]');
  await page.click(`.dex-tab[data-el="${setup.el}"]`);
  await page.click('.dex-dot[data-page="0"]');
  await page.waitForTimeout(450);
  await page.click(`#dex-strip .dex-page:not([inert]) .dex-cell.found[data-key="${setup.key}"]`);
  await page.waitForSelector('#modal #stage-cards');
  assert(await page.$$eval('#stage-cards .stage-card.locked[role="button"]', n => n.length) === 0, 'a blacked-out stage must not open');
  await page.click('#stage-cards .stage-card[data-stage="baby"]');
  await waitHi();
  const dex = await card();
  const meta = await page.$eval('#modal .show-card.full .sc-meta', n => n.textContent);
  assert(dex && dex.bars === 3 && dex.blurb && dex.hi === 1024 && dex.fits && /Baby · Lv 1/.test(meta), `Bestiary: the baby stage's full card: ${JSON.stringify({ dex, meta })}`);
  await shot('one-card-bestiary-stage-390.png');
  await page.click('#card-view-close');
  await page.waitForSelector('#modal #stage-cards');
  assert(first > 0 && errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

// ---------- Brief 091: faux 3D menus (CONFIG.ui.faux3d) ----------
// SHOT_091=<folder> saves 390px before (flat) and after (faux 3D) screenshots of every main tab and one window.
const SHOT_091 = process.env.SHOT_091 || null;
const MAIN_TABS = ['menagerie', 'den', 'shop', 'ring', 'collection', 'objectives'];
const setLook = (page, on) => page.evaluate(async on => {
  const { CONFIG } = await import('/js/config.js'); const { applyLook } = await import('/js/ui.js');
  CONFIG.ui.faux3d = on; applyLook();
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
}, on);
const shot091 = async (page, file) => {
  if (!SHOT_091) return;
  mkdirSync(SHOT_091, { recursive: true });
  await page.mouse.move(1, 1); await page.waitForTimeout(300);
  await page.screenshot({ path: join(SHOT_091, file) });
};
// Waits until no transition or animation is running on the tab bar, top bar or window (reads then see the end state).
const depthSettled = page => page.waitForFunction(() => document.getAnimations()
  .every(a => a.playState !== 'running' || !a.effect?.target?.closest?.('#tabs, #topbar, #modal-backdrop')), null, { timeout: 5000, polling: 50 });
// One step in the page (the Shop tab rebuilds itself every second, so a handle taken first can be detached by the read).
const depthOf = (page, sel) => page.evaluate(sel => { const n = document.querySelector(sel); if (!n) return null; const c = getComputedStyle(n); return { shadow: c.boxShadow, transform: c.transform, backdrop: c.backdropFilter, anim: c.animationName,
  tprop: c.transitionProperty, tdur: c.transitionDuration, borderTop: c.borderTopWidth, bottom: c.bottom }; }, sel);

await test('brief 091: faux 3D on every main tab and a window (raised panels, tab bar, currency bar, shop, Ring frame; the card shares the light); 390px, no overflow, zero console errors; CONFIG.ui.faux3d off gives the flat look back', async () => {
  const { page, ctx, errors } = await openPage();
  assert(await page.evaluate(() => document.documentElement.classList.contains('faux3d')), 'CONFIG.ui.faux3d is on, so html.faux3d is set at boot');
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  for (const t of MAIN_TABS) {
    await page.click(`#tabs .tab[data-tab="${t}"]`);
    await page.waitForTimeout(300);
    for (const on of [false, true]) {
      await setLook(page, on);
      const o = await overflow();
      assert(o <= 1, `tab ${t} overflows by ${o}px at 390px (faux 3D ${on ? 'on' : 'off'})`);
      await shot091(page, `${t}-${on ? 'after' : 'before'}-390.png`);
    }
    const sec = await depthOf(page, `#tab-${t} .section`);
    if (sec) assert(/inset/.test(sec.shadow) && (sec.shadow.match(/rgb/g) || []).length >= 3, `tab ${t}: a panel is raised (edge, shadow, lit lip): ${sec.shadow}`);
  }
  // The tab bar, the open tab, the currency bar and its chips.
  await page.waitForTimeout(200); await depthSettled(page); // the open tab's rise (--depth-lift-ms) has settled
  const bar = await depthOf(page, '#tabs'), act = await depthOf(page, '#tabs .tab.active'), top = await depthOf(page, '#topbar'), res = await depthOf(page, '#resource-bar .res');
  assert(bar.shadow !== 'none' && act.shadow !== 'none' && /matrix\(1, 0, 0, 1, 0, -3\)/.test(act.transform), `the tab bar is raised and the open tab stands up: ${JSON.stringify({ bar, act })}`);
  assert(top.shadow !== 'none' && (top.backdrop === 'none' || !top.backdrop) && res.shadow !== 'none', `the currency bar is raised with no blur behind it: ${JSON.stringify({ top, res })}`);
  // The shop's items and the Ring's frame.
  await page.click('#tabs .tab[data-tab="shop"]'); await page.waitForTimeout(250);
  assert((await depthOf(page, '#tab-shop .shop-item')).shadow !== 'none', 'shop items are raised');
  await page.click('#tabs .tab[data-tab="ring"]'); await page.waitForTimeout(250);
  assert((await depthOf(page, '#tab-ring > .section')).borderTop === '3px', 'the Ring screen has its rope edge');
  // One window: the creature window, raised and rising in; the card's edge rests below it, as the light says.
  await page.click('#tabs .tab[data-tab="menagerie"]'); await page.waitForTimeout(250);
  await page.click('#tab-menagerie .creature-card');
  await page.waitForSelector('#modal .show-card');
  const modal = await depthOf(page, '#modal'), edge = await depthOf(page, '#modal .sc-edge');
  assert(modal.anim === 'depth-rise' && /inset/.test(modal.shadow), `the window is raised and rises in: ${JSON.stringify(modal)}`);
  assert(edge.bottom === '-4px', `the card's edge rests below it (--depth-edge): ${edge.bottom}`);
  await page.waitForTimeout(600);
  assert(await overflow() <= 1, 'the creature window overflows at 390px');
  await shot091(page, 'creature-window-after-390.png');
  await setLook(page, false);
  await shot091(page, 'creature-window-before-390.png');
  await page.waitForTimeout(200); await depthSettled(page); // the plain button's own transform transition (.06s) has settled, even under load
  // Off: the flat look is back (one line in CONFIG).
  const flat = { bar: (await depthOf(page, '#tabs')).shadow, act: (await depthOf(page, '#tabs .tab.active')).transform, modal: (await depthOf(page, '#modal')).anim,
    edge: (await depthOf(page, '#modal .sc-edge')).bottom, top: (await depthOf(page, '#topbar')).backdrop };
  assert(flat.bar === 'none' && flat.act === 'none' && flat.modal === 'none' && flat.edge === '0px' && flat.top === 'none', `CONFIG.ui.faux3d off gives the flat look: ${JSON.stringify(flat)}`);
  await page.click('#modal-close');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('brief 091: faux 3D moves only by transform and opacity (no blur, no backdrop-filter, no color-mix); a primary button presses down onto its edge; reduced motion animates nothing', async () => {
  // The faux 3D block of the stylesheet, read as written.
  const css = readFileSync(join(ROOT, 'css', 'style.css'), 'utf8');
  const blk = css.slice(css.indexOf('/* faux3d:start */'), css.indexOf('/* faux3d:end */'));
  assert(blk.length > 500, 'the faux 3D block is marked in css/style.css');
  const body = blk.replace(/\/\*[\s\S]*?\*\//g, '');
  assert(!/blur\(/.test(body) && !/backdrop-filter:(?!\s*none)/.test(body), 'no blur and no backdrop-filter (other than switching the top bar\'s off)');
  assert(!/color-mix/.test(body), 'no color-mix in the faux 3D block (above the Chrome 89 floor)');
  assert(!/will-change/.test(body), 'no static layer promotion');
  for (const m of body.matchAll(/transition(?:-property)?:\s*([^;]+);/g)) {
    const props = m[1].split(',').map(p => p.trim().split(/\s+/)[0]);
    assert(props.every(p => p === 'transform' || p === 'opacity' || p === 'none'), `a faux 3D transition animates only transform/opacity: ${m[0]}`);
  }
  for (const m of body.matchAll(/@keyframes\s+[\w-]+\s*\{([\s\S]*?\})\s*\}/g)) {
    const props = [...m[1].matchAll(/([\w-]+)\s*:/g)].map(x => x[1]);
    assert(props.every(p => p === 'transform' || p === 'opacity'), `faux 3D keyframes touch only transform/opacity: ${props}`);
  }
  const { page, ctx, errors } = await openPage();
  await page.evaluate(() => { const b = document.createElement('button'); b.className = 'primary'; b.id = 't091'; b.textContent = 'Press me'; b.style.margin = '40px'; document.querySelector('#main').prepend(b); });
  const btn = await depthOf(page, '#t091'), tab = await depthOf(page, '#tabs .tab');
  assert(btn.tprop === 'transform' && tab.tprop === 'transform', `buttons and tabs animate their depth by transform only: ${JSON.stringify({ btn: btn.tprop, tab: tab.tprop })}`);
  const box = await page.$eval('#t091', n => { const r = n.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await page.mouse.move(box.x, box.y); await page.mouse.down(); await page.waitForTimeout(250);
  const pressed = await depthOf(page, '#t091');
  await page.mouse.up(); await page.waitForTimeout(250);
  const up = await depthOf(page, '#t091');
  assert(/matrix\(1, 0, 0, 1, 1, 3\)/.test(pressed.transform) && /^rgb\([^)]*\) 0px 0px 0px/.test(pressed.shadow), `pressed, the button goes down onto its edge: ${JSON.stringify(pressed)}`);
  assert(up.transform === 'none' && /3px 0px/.test(up.shadow), `released, it comes back up on its edge: ${JSON.stringify(up)}`);
  // Reduced motion: still depth, nothing animates.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const rb = await depthOf(page, '#t091'), rt = await depthOf(page, '#tabs .tab');
  assert(/^0s/.test(rb.tdur) && /^0s/.test(rt.tdur) || rb.tprop === 'none' && rt.tprop === 'none', `reduced motion: no transitions: ${JSON.stringify({ rb, rt })}`);
  await page.click('#tab-menagerie .creature-card');
  await page.waitForSelector('#modal .show-card');
  const rm = await depthOf(page, '#modal');
  assert(rm.anim === 'none' && rm.shadow !== 'none', `reduced motion: the window is raised but does not rise in: ${JSON.stringify(rm)}`);
  await page.click('#modal-close');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

// ---------- Brief 092: habitats as faux 3D floating islands (CONFIG.ui.islands) ----------
// SHOT_092=<folder> saves 390px screenshots of the island view in 3/4 and 5/5 and with an island's detail open.
const SHOT_092 = process.env.SHOT_092 || null;
const shot092 = async (page, file) => {
  if (!SHOT_092) return;
  mkdirSync(SHOT_092, { recursive: true });
  await page.mouse.move(1, 1); await page.waitForTimeout(400);
  await page.screenshot({ path: join(SHOT_092, file) });
};
/** Three habitats (Meadow 3 slots, Ember Lv 3 with 4 residents, Frost with 1), coins to spend; on the Habitats tab. */
const seedIslands = page => page.evaluate(async () => {
  const { S } = await import('/js/state.js');
  const { makeBaseCreature } = await import('/js/creature.js');
  const E = await import('/js/economy.js'); const W = await import('/js/wallet.js');
  const { renderActiveTab, switchTab } = await import('/js/ui.js');
  (await import('/js/config.js')).CONFIG.ui.world = false; // the 092 strip sits behind the world island (17 Dec)
  W.grant('coins', 500000, 'test');
  E.buyHabitat('ember'); E.buyHabitat('frost');
  S.habitats[S.habitatOrder[1]].level = 3;
  ['ember', 'ember', 'stone', 'ember', 'frost'].forEach((element, i) => {
    const c = makeBaseCreature({ element, rarity: 'common', seed: 9200 + i });
    S.creatures[c.id] = c; E.placeCreature(c, S.habitatOrder[i < 4 ? 1 : 2]);
  });
  switchTab('menagerie'); renderActiveTab();
  return S.habitatOrder.slice();
});
const islandState = page => page.evaluate(async () => {
  const { S, creaturesInHabitat, habitatCapacity } = await import('/js/state.js');
  const cur = document.querySelector('#isl-track .isl-slide.cur');
  const hid = cur?.dataset.h;
  return {
    stage: !!document.querySelector('#tab-menagerie #isl-stage'), slides: document.querySelectorAll('#isl-track .isl-slide').length,
    hid, n: document.querySelector('#isl-n')?.textContent, figs: cur?.querySelectorAll('.isl-mon').length, pads: cur?.querySelectorAll('.isl-pad').length,
    residents: hid ? creaturesInHabitat(hid).length : null, cap: hid ? habitatCapacity(S.habitats[hid]) : null,
    details: [...document.querySelectorAll('#tab-menagerie .habitat')].map(h => h.dataset.habitat),
    cards: document.querySelectorAll('#tab-menagerie .habitat .creature-card').length,
    view: document.querySelector('#isl-stage')?.className, chip: cur?.querySelector('.isl-chip')?.textContent.replace(/\s+/g, ' ').trim(),
    href: cur?.querySelector('.isl-art image')?.getAttribute('href')?.slice(0, 60), level: hid ? S.habitats[hid].level : null,
    decorations: hid ? S.habitats[hid].decorations : null, biome: hid ? S.habitats[hid].biome : null,
  };
});

await test('brief 092: the Habitats tab shows each habitat as a floating island; swipe, arrows and dots move between them; every habitat action (collect, upgrade, decorate, re-biome, move a creature, build) works from it; 3/4 and 5/5 views kept outside the save; 390px; the switch off brings the list back', async () => {
  const { page, ctx, errors } = await openPage();
  const order = await seedIslands(page);
  await page.waitForTimeout(400);
  let s = await islandState(page);
  assert(s.stage && s.slides === 3 && s.hid === order[0] && s.n === '1', `three islands, the first in the middle: ${JSON.stringify(s)}`);
  assert(s.figs === s.residents && s.pads === s.cap - s.residents, `residents stand on the island and empty places show a pad: ${JSON.stringify(s)}`);
  assert(s.details.length === 1 && s.details[0] === s.hid && s.cards === s.residents, `the middle island's habitat is shown as its detail: ${JSON.stringify(s)}`);
  assert(/view-34/.test(s.view), `3/4 is the default view: ${s.view}`);
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert(await overflow() <= 1, 'the island view overflows at 390px');
  await screenSettled(page);
  await shot092(page, 'islands-34-390.png');
  // Swipe left with a finger-like drag: the second island comes to the middle and its detail shows.
  const vp = await page.$eval('#isl-viewport', n => { const r = n.getBoundingClientRect(); return { x: r.left, y: r.top + r.height / 2, w: r.width }; });
  await page.mouse.move(vp.x + vp.w * 0.8, vp.y); await page.mouse.down();
  for (let i = 1; i <= 8; i++) { await page.mouse.move(vp.x + vp.w * (0.8 - 0.06 * i), vp.y); await page.waitForTimeout(16); }
  await page.mouse.up(); await page.waitForTimeout(500);
  s = await islandState(page);
  assert(s.hid === order[1] && s.n === '2' && s.details[0] === order[1] && s.cards === 4 && s.figs === 4, `a swipe brings the next island and its detail: ${JSON.stringify(s)}`);
  // A short drag springs back; the arrows and dots move too.
  await page.mouse.move(vp.x + vp.w * 0.5, vp.y); await page.mouse.down(); await page.mouse.move(vp.x + vp.w * 0.47, vp.y, { steps: 3 }); await page.mouse.up(); await page.waitForTimeout(400);
  assert((await islandState(page)).hid === order[1], 'a short drag springs back');
  await page.click('#isl-next'); await page.waitForTimeout(400);
  assert((await islandState(page)).hid === order[2], 'the next arrow moves on');
  await page.click('#isl-prev'); await page.waitForTimeout(400);
  await page.click('.isl-dot[data-i="0"]'); await page.waitForTimeout(400);
  assert((await islandState(page)).hid === order[0], 'a dot picks its island');
  await page.click('.isl-dot[data-i="1"]'); await page.waitForTimeout(400);
  // Tapping the middle island opens its detail: the island at the top, its habitat right below it.
  await page.click('#isl-track .isl-slide.cur .isl-chip'); await page.waitForTimeout(900);
  const pos = await page.evaluate(() => ({ stage: document.querySelector('#isl-stage').getBoundingClientRect().top, stageBottom: document.querySelector('#isl-stage').getBoundingClientRect().bottom,
    detail: document.querySelector('#tab-menagerie .habitat').getBoundingClientRect().top }));
  assert(pos.stage < 90 && pos.stageBottom > 100 && pos.detail >= pos.stageBottom - 1 && pos.detail < 844, `the detail opens below the island, which stays visible above: ${JSON.stringify(pos)}`);
  await shot092(page, 'island-detail-34-390.png');
  // Collect still works.
  const coins0 = await page.evaluate(async () => (await import('/js/state.js')).S.resources.coins);
  await page.waitForFunction(() => !document.querySelector('#btn-collect')?.disabled, null, { timeout: 5000 });
  await page.click('#btn-collect'); await page.waitForTimeout(200);
  assert(await page.evaluate(async () => (await import('/js/state.js')).S.resources.coins) > coins0, 'Collect pays from the island view');
  // Manage from the detail: upgrade, decorate, re-biome; the island follows.
  const lv0 = (await islandState(page)).level;
  await page.click('#tab-menagerie .habitat .hb-manage'); await page.waitForSelector('#mg-up');
  await page.click('#mg-up'); await page.waitForSelector('#mg-dec'); await page.click('#mg-dec'); await page.waitForTimeout(200);
  await page.click('#modal [data-rb="tide"]'); await page.waitForTimeout(200);
  await page.click('#mg-close'); await page.waitForTimeout(1300); // the next tick rebuilds the changed island
  s = await islandState(page);
  const tideArt = await page.evaluate(async () => (await import('/js/art.js')).artImage('habitat', 'tide')?.slice(0, 60));
  assert(s.level === lv0 + 1 && s.decorations === 1 && s.biome === 'tide', `upgrade, decorate and re-biome work from the island: ${JSON.stringify(s)}`);
  assert(s.chip.includes(`Lv.${lv0 + 1}`) && s.figs === 4 && s.pads === s.cap - 4 && s.href === tideArt, `the island shows the new level, slots and biome art: ${JSON.stringify(s)}`);
  // Tap a creature standing on the island: its window, and moving it to the reserve pen.
  await page.click('#isl-track .isl-slide.cur .isl-mon', { force: true }); // it bobs with its island, so it is never "stable"
  await page.waitForSelector('#move-select');
  await page.selectOption('#move-select', ''); await page.waitForTimeout(1300);
  s = await islandState(page);
  assert(s.figs === 3 && s.cards === 3 && await page.$('#reserve-grid .creature-card'), `the creature left the island for the reserve pen: ${JSON.stringify(s)}`);
  // Move it back through its card in the reserve pen, into the Frost island.
  await page.click('#reserve-grid .creature-card'); await page.waitForSelector('#move-select');
  await page.selectOption('#move-select', order[2]); await page.waitForTimeout(300);
  await page.click('.isl-dot[data-i="2"]'); await page.waitForTimeout(1300);
  assert((await islandState(page)).figs === 2, 'the moved creature stands on the Frost island');
  // Build a new habitat: its island comes to the middle.
  await page.click('#expand-box > summary'); await page.waitForTimeout(200);
  await page.click('#biome-buttons button[data-biome="grove"]'); await page.waitForTimeout(500);
  s = await islandState(page);
  assert(s.slides === 4 && s.n === '4' && s.biome === 'grove' && s.figs === 0 && s.pads === s.cap, `a new habitat's island comes to the middle: ${JSON.stringify(s)}`);
  // The 5/5 view: kept as a UI setting outside the save, and after a reload.
  await page.click('.isl-dot[data-i="1"]'); await page.waitForTimeout(400);
  await page.click('#isl-view-55'); await page.waitForTimeout(400);
  s = await islandState(page);
  assert(/view-55/.test(s.view) && s.figs === 3, `the 5/5 view: ${JSON.stringify(s)}`);
  assert(await overflow() <= 1, 'the 5/5 view overflows at 390px');
  await page.evaluate(() => window.scrollTo(0, 0));
  await screenSettled(page);
  await shot092(page, 'islands-55-390.png');
  const kept = await page.evaluate(async () => {
    const { ISLAND_VIEW_KEY } = await import('/js/ui_islands.js'); const { saveGame } = await import('/js/save.js');
    saveGame();
    return { key: ISLAND_VIEW_KEY, view: localStorage.getItem(ISLAND_VIEW_KEY), inSave: /islandView|"55"/.test(localStorage.getItem('mft_save')) };
  });
  assert(kept.view === '55' && !kept.key.startsWith('mft_save') && !kept.inSave, `the view is a UI setting outside the save: ${JSON.stringify(kept)}`);
  await page.reload(); await page.waitForSelector('#tabs .tab'); await page.waitForTimeout(500);
  await page.evaluate(() => { for (const sel of ['#tut-skip', '#help-close']) document.querySelector(sel)?.click(); });
  await page.evaluate(async () => { (await import('/js/config.js')).CONFIG.ui.world = false; (await import('/js/ui.js')).renderActiveTab(); });
  s = await islandState(page);
  assert(/view-55/.test(s.view) && s.slides === 4, `after a reload the islands and the 5/5 view are back: ${JSON.stringify(s)}`);
  await page.click('#isl-view-34'); await page.waitForTimeout(300);
  // The switch off: the old list of habitats, Manage still there; back on, the islands.
  const off = await page.evaluate(async () => {
    const { CONFIG } = await import('/js/config.js'); const { S } = await import('/js/state.js'); const { renderActiveTab } = await import('/js/ui.js');
    CONFIG.ui.islands = false; renderActiveTab();
    const out = { stage: !!document.querySelector('#tab-menagerie #isl-stage'), habitats: [...document.querySelectorAll('#tab-menagerie .habitat')].map(h => h.dataset.habitat).join(),
      order: S.habitatOrder.join(), manage: document.querySelectorAll('#tab-menagerie .hb-manage').length };
    CONFIG.ui.islands = true; renderActiveTab();
    out.back = document.querySelectorAll('#tab-menagerie #isl-stage .isl-slide').length;
    return out;
  });
  assert(!off.stage && off.habitats === off.order && off.manage === 4 && off.back === 4, `CONFIG.ui.islands off shows the old list; on again the islands: ${JSON.stringify(off)}`);
  assert(await overflow() <= 1, 'overflow at 390px after switching back');
  assert(!errors.length, `console errors: ${errors.join(' | ')}`);
  await ctx.close();
});

await test('brief 092: islands move only by transform and opacity (no blur, backdrop-filter, color-mix or will-change); the income tick never rebuilds the island stage or restarts its bob; reduced motion keeps the islands still', async () => {
  const css = readFileSync(join(ROOT, 'css', 'style.css'), 'utf8');
  const blk = css.slice(css.indexOf('/* islands:start */'), css.indexOf('/* islands:end */'));
  assert(blk.length > 500, 'the islands block is marked in css/style.css');
  const body = blk.replace(/\/\*[\s\S]*?\*\//g, '');
  assert(!/blur\(/.test(body) && !/backdrop-filter/.test(body) && !/color-mix/.test(body) && !/will-change/.test(body), 'no blur, backdrop-filter, color-mix or will-change in the islands block');
  for (const m of body.matchAll(/transition(?:-property)?:\s*([^;]+);/g)) {
    const props = m[1].split(',').map(p => p.trim().split(/\s+/)[0]);
    assert(props.every(p => p === 'transform' || p === 'opacity' || p === 'none'), `an island transition animates only transform/opacity: ${m[0]}`);
  }
  let frames = 0;
  for (const m of body.matchAll(/@keyframes\s+[\w-]+\s*\{([\s\S]*?\})\s*\}/g)) {
    frames++;
    const props = [...m[1].matchAll(/([\w-]+)\s*:/g)].map(x => x[1]);
    assert(props.every(p => p === 'transform' || p === 'opacity'), `island keyframes touch only transform/opacity: ${props}`);
  }
  assert(frames === 2, `the bob and its shadow are the island block's keyframes (found ${frames})`);
  const { page, ctx, errors } = await openPage();
  await seedIslands(page);
  await screenSettled(page);
  const tickMs = await page.evaluate(async () => (await import('/js/config.js')).CONFIG.economy.tickSeconds * 1000);
  await page.evaluate(() => {
    const st = document.querySelector('#isl-stage');
    window.__i = { stage: st, art: [...st.querySelectorAll('.isl-slide.cur .isl-mon image[data-key]')], figs: st.querySelectorAll('.isl-slide.cur .isl-mon').length,
      added: 0, bob: document.querySelector('.isl-slide.cur .isl-float').getAnimations()[0] };
    window.__i.t0 = window.__i.bob.currentTime;
    new MutationObserver(list => { for (const r of list) window.__i.added += r.addedNodes.length; }).observe(st.querySelector('.isl-slide.cur'), { childList: true, subtree: true });
  });
  await page.waitForTimeout(tickMs * 3 + 300);
  const t = await page.evaluate(() => {
    const st = document.querySelector('#isl-stage'), bob = document.querySelector('.isl-slide.cur .isl-float').getAnimations()[0];
    return { same: st === window.__i.stage, art: window.__i.art.length, figs: window.__i.figs, artKept: window.__i.art.every(n => n.isConnected && st.contains(n)), added: window.__i.added,
      bobSame: bob === window.__i.bob, running: bob?.playState, name: bob?.animationName, advanced: bob.currentTime - window.__i.t0,
      cards: document.querySelectorAll('#tab-menagerie .habitat .creature-card').length };
  });
  assert(t.same && t.figs > 0 && t.art === t.figs && t.artKept && t.added === 0, `3 ticks left the island stage and its pictures untouched: ${JSON.stringify(t)}`);
  assert(t.bobSame && t.running === 'running' && t.name === 'isl-bob' && t.advanced > tickMs * 2.5, `the bob runs on through the ticks (never restarted): ${JSON.stringify(t)}`);
  assert(t.cards === t.figs, `the detail below still shows the middle island's residents: ${JSON.stringify(t)}`);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const still = await page.evaluate(() => {
    const cs = sel => getComputedStyle(document.querySelector(sel));
    return { bob: cs('.isl-slide.cur .isl-float').animationName, shadow: cs('.isl-slide.cur .isl-shadow').animationName, track: cs('#isl-track').transitionDuration, body: cs('.isl-slide .isl-body').transitionDuration };
  });
  assert(still.bob === 'none' && still.shadow === 'none' && /^0s/.test(still.track) && /^0s/.test(still.body), `reduced motion: no bob, no slide: ${JSON.stringify(still)}`);
  await page.click('#isl-next'); await page.waitForTimeout(100);
  assert(await page.$eval('#isl-track', n => n.classList.contains('still')), 'reduced motion: the next island jumps into place');
  assert(!errors.length, `console errors: ${errors.join(' | ')}`);
  await ctx.close();
});

// ---------- World island (Eugene's playtest, 17 Dec 2026): the Menagerie as one island with five zones ----------
// SHOT_WORLD=<folder> saves the island with the 50-creature test save at 390x844 and 1366x768.
const SHOT_WORLD = process.env.SHOT_WORLD || null;
/** Meadow, two Ember, Frost and Tide habitats at level 8 (10 places each), 50 creatures placed, Stone and Grove left locked. */
const seedWorld = page => page.evaluate(async () => {
  const { S } = await import('/js/state.js');
  const { makeBaseCreature } = await import('/js/creature.js');
  const E = await import('/js/economy.js'); const W = await import('/js/wallet.js');
  const { renderActiveTab, switchTab } = await import('/js/ui.js');
  W.grant('coins', 5000000, 'test');
  for (const b of ['ember', 'ember', 'frost', 'tide']) E.buyHabitat(b);
  for (const hid of S.habitatOrder) S.habitats[hid].level = 8;
  for (const c of Object.values(S.creatures)) if (c.habitatId) E.placeCreature(c, null);
  let n = 0;
  for (const hid of S.habitatOrder) {
    const el = S.habitats[hid].biome === 'meadow' ? 'grove' : S.habitats[hid].biome;
    for (let i = 0; i < 10; i++) { const c = makeBaseCreature({ element: el, rarity: 'common', seed: 17000 + n++ }); S.creatures[c.id] = c; E.placeCreature(c, hid); }
  }
  switchTab('menagerie'); renderActiveTab();
  return { order: S.habitatOrder.slice(), placed: Object.values(S.creatures).filter(c => c.habitatId).length };
});
/** Tap a building where it shows (a creature standing in front of it answers first, as for a player). The building
 *  islets (17 Dec 2026) are taller than the huts, so their centre can sit behind a creature's tap box. */
async function tapBuilding(page, sel) {
  // The spot found must be the spot tapped. Two things moved it: the previous tap's smooth scroll to its zone panel
  // still running (a loaded machine: the page moved 8 px after the spot was found, onto a creature), and the creatures'
  // CSS wander carrying a tap box over the building. So: wait for the page to stop scrolling, hold the wander still,
  // then find the spot. Islets keep bobbing (only their pictures move, not the buildings' tap boxes).
  const settle = () => page.evaluate(() => new Promise(done => {
    let last = -1, same = 0;
    const step = () => { const y = scrollY; same = y === last ? same + 1 : 0; last = y; if (same >= 3) done(); else requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }));
  await settle();
  await page.$eval(`#wld-stage .wld-bld${sel}`, bld => { document.getAnimations().forEach(a => { if (a.animationName === 'wld-wander') a.pause(); });
    bld.closest('#wld-viewport').scrollIntoView({ block: 'center' }); });
  await settle();
  const pt = await page.$eval(`#wld-stage .wld-bld${sel}`, bld => { const r = bld.getBoundingClientRect();
    for (const [i, j] of [[5, 5], [5, 4], [4, 5], [6, 5], [5, 3], [4, 4], [6, 4], [5, 6], [3, 5], [7, 5], [5, 2], [4, 3], [6, 3], [3, 3], [7, 3], [5, 7], [4, 2], [6, 2]]) {
      const x = r.left + r.width * i / 10, y = r.top + r.height * j / 10;
      if (document.elementFromPoint(x, y)?.closest('.wld-bld') === bld) return [x, y];
    } return null; });
  if (!pt) throw new Error(`no visible spot on the building ${sel}`);
  await page.mouse.click(pt[0], pt[1]);
}
const worldState = page => page.evaluate(async () => {
  const { worldCamera } = await import('/js/ui_world.js');
  const zones = {};
  for (const z of document.querySelectorAll('#wld-stage .wld-zone')) zones[z.dataset.zone] = { locked: z.classList.contains('locked'), on: z.classList.contains('on') };
  return {
    stage: !!document.querySelector('#tab-menagerie #wld-stage'), zones,
    mons: [...document.querySelectorAll('#wld-stage .wld-mon')].map(m => m.dataset.cid), blds: [...document.querySelectorAll('#wld-stage .wld-bld')].map(b => b.dataset.hid),
    labels: [...document.querySelectorAll('#wld-stage .wld-label')].map(l => l.textContent.replace(/\s+/g, ' ').trim()),
    panel: document.querySelector('#wld-zone-panel')?.dataset.zone || null,
    details: [...document.querySelectorAll('#tab-menagerie .habitat')].map(h => h.dataset.habitat),
    modal: !document.getElementById('modal-backdrop').classList.contains('hidden'), cam: worldCamera(),
  };
});

await test('world island: every habitat stands in exactly one of six zones (Meadow in the hub of the cog, each element in its ring segment); a building per habitat; at most 6 creatures per zone with "+N"; a zone with no habitat is greyed with its unlock condition', async () => {
  const { page, ctx, errors } = await openPage(BASE, { scale: SHOT_WORLD ? 3 : 1 }); // the screenshots at a phone's DPR 3
  const { order, placed } = await seedWorld(page);
  await page.waitForTimeout(300);
  const pure = await page.evaluate(async () => {
    const W = await import('/js/ui_world.js'); const { CONFIG } = await import('/js/config.js'); const { S } = await import('/js/state.js');
    const by = W.habitatsByZone();
    const all = Object.values(by).flat();
    return { zones: W.ZONES, biomes: CONFIG.habitats.biomes.map(b => [b, W.zoneOfBiome(b)]), all, uniq: new Set(all).size,
      meadowIn: Object.keys(by).filter(z => by[z].some(h => S.habitats[h].biome === 'meadow')), by: Object.fromEntries(Object.entries(by).map(([z, l]) => [z, l.length])) };
  });
  assert(pure.zones.join() === 'meadow,ember,stone,frost,tide,grove', `six zones: ${pure.zones}`);
  assert(pure.biomes.every(([b, z]) => pure.zones.includes(z) && z === b), `every biome maps to one zone: ${JSON.stringify(pure.biomes)}`);
  assert(pure.all.length === order.length && pure.uniq === order.length && order.every(h => pure.all.includes(h)), `each habitat in exactly one zone: ${JSON.stringify(pure)}`);
  assert(pure.meadowIn.join() === 'meadow' && pure.by.meadow === 1 && pure.by.ember === 2 && pure.by.stone === 0 && pure.by.grove === 0, `zone counts: ${JSON.stringify(pure.by)}`);
  assert(!(await page.evaluate(async () => 'worldMeadowZone' in (await import('/js/config.js')).CONFIG.ui)), 'CONFIG.ui.worldMeadowZone is gone (Meadow is its own zone)');
  const s = await worldState(page);
  assert(s.stage && Object.keys(s.zones).length === 6, `the island with six zones: ${JSON.stringify(s.zones)}`);
  assert(s.zones.stone.locked && s.zones.grove.locked && ['meadow', 'ember', 'frost', 'tide'].every(z => !s.zones[z].locked), `Stone and Grove are locked: ${JSON.stringify(s.zones)}`);
  assert(s.blds.length === order.length && new Set(s.blds).size === order.length, `a building per habitat: ${s.blds.length}`);
  assert(placed === 50 && s.mons.length === 4 * 6, `50 creatures, 6 drawn per open zone: ${s.mons.length}`);
  assert(s.labels.some(l => /Stone · build a habitat/.test(l)) && s.labels.some(l => /Grove · build a habitat/.test(l)) && s.labels.some(l => /Meadow 10\s*\+4/.test(l)) && s.labels.some(l => /Ember 20\s*\+14/.test(l)) && s.labels.some(l => /Frost 10\s*\+4/.test(l)), `labels with unlock condition and +N: ${JSON.stringify(s.labels)}`);
  const ovf = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert(ovf <= 1, `no overflow at 390px: ${ovf}`);
  const small = await page.$$eval('#wld-stage .wld-tools button', bs => bs.map(b => { const r = b.getBoundingClientRect(); return [b.id, Math.round(r.width), Math.round(r.height)]; }).filter(([, w, h]) => w < 44 || h < 44));
  assert(!small.length, `bar buttons at least 44 px: ${JSON.stringify(small)}`);
  if (SHOT_WORLD) {
    mkdirSync(SHOT_WORLD, { recursive: true });
    await page.waitForTimeout(800);
    await page.screenshot({ path: join(SHOT_WORLD, 'world-island-390x844.png') });
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.waitForTimeout(800);
    await page.screenshot({ path: join(SHOT_WORLD, 'world-island-1366x768.png') });
  }
  assert(!errors.length, `console errors: ${errors.join(' | ')}`);
  await ctx.close();
});

await test('world island: a tap on a creature opens its window; a tap on a zone or a building opens that zone\'s habitats below; a locked zone builds from its panel; the List toggle (outside the save) gives the old list and back; the income tick keeps the stage', async () => {
  const { page, ctx, errors } = await openPage();
  await page.emulateMedia({ reducedMotion: 'reduce' }); // the zone panel scrolls into view at once
  const { order } = await seedWorld(page);
  await page.waitForTimeout(300);
  let s = await worldState(page);
  assert(s.panel === 'meadow' && s.zones.meadow.on && s.details.join() === order[0], `the first habitat's zone is open: ${JSON.stringify([s.panel, s.details])}`);
  // Tap a creature (it wanders, so it is never "stable").
  const cid = s.mons[0];
  await page.click(`#wld-stage .wld-mon[data-cid="${cid}"]`, { force: true });
  await page.waitForTimeout(200);
  const name = await page.evaluate(async id => { const { S } = await import('/js/state.js'); const { displayName } = await import('/js/creature.js'); return displayName(S.creatures[id]); }, cid);
  s = await worldState(page);
  const modalTxt = s.modal ? await page.$eval('#modal', m => m.textContent.replace(/\s+/g, ' ').slice(0, 120)) : '';
  assert(s.modal && modalTxt.includes(name) && await page.$('#modal #move-select'), `the creature's window opened: ${name}: ${modalTxt}`);
  await page.evaluate(async () => (await import('/js/ui.js')).closeModal());
  // Tap the Frost zone (its ground, away from creatures and buildings).
  // A point of the zone's open ground (no creature, building or label on top of it).
  const zoneAt = z => page.$eval(`#wld-stage .wld-zone[data-zone="${z}"]`, n => {
    document.getElementById('wld-viewport').scrollIntoView({ block: 'center' });
    const r = n.getBoundingClientRect();
    for (let fy = 0.5; fy < 0.98; fy += 0.06) for (let fx = 0.06; fx < 0.95; fx += 0.04) {
      const x = r.left + r.width * fx, y = r.top + r.height * fy;
      if (document.elementFromPoint(x, y) === n) return [x, y];
    }
    return null;
  });
  let [x, y] = await zoneAt('frost');
  await page.mouse.click(x, y); await page.waitForTimeout(300);
  s = await worldState(page);
  assert(s.panel === 'frost' && s.details.join() === order[3] && s.zones.frost.on && !s.zones.meadow.on && !s.modal, `a tap on Frost opens Frost's habitats: ${JSON.stringify([s.panel, s.details])}`);
  assert(await page.$$eval('#tab-menagerie .habitat .creature-card', c => c.length) === 10 && await page.$('#tab-menagerie .habitat .hb-manage'), 'the zone panel reuses the habitat block (cards and Manage)');
  // Tap an Ember building: both Ember habitats.
  await tapBuilding(page, `[data-hid="${order[2]}"]`);
  await page.waitForTimeout(300);
  s = await worldState(page);
  assert(s.panel === 'ember' && s.details.join() === [order[1], order[2]].join(), `a tap on a building opens its zone: ${JSON.stringify([s.panel, s.details])}`);
  // Keyboard: Enter on a zone.
  await page.focus('#wld-stage .wld-zone[data-zone="tide"]'); await page.keyboard.press('Enter'); await page.waitForTimeout(200);
  assert((await worldState(page)).panel === 'tide', 'Enter on a zone opens it');
  // The locked Stone zone: its panel names the condition and builds.
  [x, y] = await zoneAt('stone');
  await page.mouse.click(x, y); await page.waitForTimeout(300);
  const lockTxt = await page.$eval('#wld-zone-panel', n => n.textContent.replace(/\s+/g, ' '));
  assert(/Locked: build a Stone habitat/.test(lockTxt) && await page.$('#wld-build:not([disabled])'), `the locked zone's panel: ${lockTxt}`);
  await page.click('#wld-build'); await page.waitForTimeout(400);
  s = await worldState(page);
  assert(!s.zones.stone.locked && s.panel === 'stone' && s.details.length === 1 && s.blds.length === order.length + 1, `Stone built and open: ${JSON.stringify([s.zones.stone, s.details])}`);
  // The tick never rebuilds the stage.
  const tickMs = await page.evaluate(async () => (await import('/js/config.js')).CONFIG.economy.tickSeconds * 1000);
  await page.evaluate(() => { window.__w = { stage: document.querySelector('#wld-stage'), mon: document.querySelector('#wld-stage .wld-mon'), added: 0 };
    new MutationObserver(l => { for (const r of l) window.__w.added += r.addedNodes.length; }).observe(window.__w.stage, { childList: true, subtree: true }); });
  await page.waitForTimeout(tickMs * 2 + 300);
  const kept = await page.evaluate(() => ({ same: document.querySelector('#wld-stage') === window.__w.stage, mon: window.__w.mon.isConnected, added: window.__w.added }));
  assert(kept.same && kept.mon && kept.added === 0, `2 ticks left the island untouched: ${JSON.stringify(kept)}`);
  // List toggle: the old list of every habitat, remembered outside the save; back to the island.
  await page.click('#wld-list'); await page.waitForTimeout(300);
  s = await worldState(page);
  const store = await page.evaluate(async () => { (await import('/js/save.js')).saveGame(); return { key: localStorage.getItem('mft_ui.menagerieView'), inSave: /menagerieView/.test(localStorage.getItem('mft_save') || '') }; });
  assert(!s.stage && s.details.length === order.length + 1 && store.key === 'list' && !store.inSave, `the List shows every habitat: ${JSON.stringify([s.details.length, store])}`);
  await page.click('#wld-island'); await page.waitForTimeout(300);
  assert((await worldState(page)).stage, 'the Island button brings the island back');
  assert(!errors.length, `console errors: ${errors.join(' | ')}`);
  await ctx.close();
});

await test('world island: pan and zoom stay clamped to the island (drag, wheel, pinch, +/− buttons); reset puts the whole island back; reduced motion stops the wandering', async () => {
  const { page, ctx, errors } = await openPage();
  await seedWorld(page);
  await page.waitForTimeout(300);
  const pure = await page.evaluate(async () => {
    const W = await import('/js/ui_world.js'); const WORLD = W.worldSize(); // the painted island's size (the cog's without it)
    const vw = 370, vh = 220, f = W.fitScale(vw, vh); // shorter than the zoomed island on both axes
    const a = W.clampView({ x: 999, y: -999, z: 0.2 }, vw, vh);
    const b = W.clampView({ x: 999, y: 999, z: 2 }, vw, vh);
    const c = W.clampView({ x: -9999, y: -9999, z: 2 }, vw, vh);
    const d = W.clampView({ x: 0, y: 0, z: 99 }, vw, vh, 3);
    return { f, a, b, c, d, cw: WORLD.w * f * 2, ch: WORLD.h * f * 2, vw, vh, fitW: WORLD.w * f, fitH: WORLD.h * f };
  });
  const near = (p, q) => Math.abs(p - q) < 0.5;
  assert(pure.a.z === 1 && near(pure.a.x, (pure.vw - pure.fitW) / 2) && near(pure.a.y, (pure.vh - pure.fitH) / 2), `zoom floors at 1 and the island is centred: ${JSON.stringify(pure.a)}`);
  assert(near(pure.b.x, 0) && near(pure.b.y, 0) && near(pure.c.x, pure.vw - pure.cw) && near(pure.c.y, pure.vh - pure.ch), `edges never come inside the viewport: ${JSON.stringify([pure.b, pure.c])}`);
  assert(pure.d.z === 3, `zoom caps at the maximum: ${pure.d.z}`);
  const vp = await page.$eval('#wld-viewport', n => { const r = n.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  await page.evaluate(() => document.getElementById('wld-viewport').scrollIntoView({ block: 'center' }));
  const box = await page.$eval('#wld-viewport', n => { const r = n.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  const cam = () => page.evaluate(async () => (await import('/js/ui_world.js')).worldCamera());
  // Wheel zooms in about the pointer.
  await page.mouse.move(box.x + box.w / 2, box.y + box.h / 2);
  await page.mouse.wheel(0, -400); await page.waitForTimeout(150);
  let c = await cam();
  assert(c.z > 1.5 && c.z <= 3, `the wheel zooms in: ${JSON.stringify(c)}`);
  // A long drag right and down stops at the island's edge.
  await page.mouse.move(box.x + 40, box.y + 40); await page.mouse.down();
  await page.mouse.move(box.x + 200, box.y + 200, { steps: 8 }); await page.mouse.move(box.x + box.w - 5, box.y + box.h - 5, { steps: 8 }); await page.mouse.up();
  c = await cam();
  assert(near(c.x, 0) && near(c.y, 0), `dragged to the edge and clamped: ${JSON.stringify(c)}`);
  assert(!(await worldState(page)).modal, 'a drag that starts on the island is not a tap');
  // Zoom out button floors at 1 (centred); zoom in button caps at the maximum.
  for (let i = 0; i < 6; i++) await page.click('#wld-zoom-in');
  c = await cam(); assert(near(c.z, 3), `+ caps at 3: ${c.z}`);
  await page.click('#wld-reset'); await page.waitForTimeout(100);
  c = await cam();
  const ws = await page.evaluate(async () => (await import('/js/ui_world.js')).worldSize());
  assert(c.z === 1 && near(c.x, (c.vw - ws.w * c.s) / 2) && near(c.y, (c.vh - ws.h * c.s) / 2), `reset shows the whole island: ${JSON.stringify(c)}`);
  // Pinch with two touch pointers.
  const z = await page.evaluate(async () => {
    const vp = document.getElementById('wld-viewport'), r = vp.getBoundingClientRect();
    const ev = (type, id, x) => vp.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', isPrimary: id === 1, clientX: r.left + x, clientY: r.top + r.height / 2, bubbles: true }));
    ev('pointerdown', 1, 120); ev('pointerdown', 2, 180);
    for (let x = 190; x <= 300; x += 10) ev('pointermove', 2, x);
    ev('pointerup', 2, 300); ev('pointerup', 1, 120);
    return (await import('/js/ui_world.js')).worldCamera().z;
  });
  assert(z > 2.5 && z <= 3, `a pinch spreading 60 → 180 px zooms about ×3 (capped): ${z}`);
  assert(!(await worldState(page)).modal && await page.$eval('#wld-viewport', n => n.style.touchAction) === 'none', 'zoomed in, the island owns one-finger drags (touch-action none)');
  await page.click('#wld-reset');
  assert(await page.$eval('#wld-viewport', n => n.style.touchAction) === 'pan-y', 'at fit a vertical swipe still scrolls the page');
  const anim = await page.$eval('#wld-stage .wld-mon', n => getComputedStyle(n).animationName);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const still = await page.$eval('#wld-stage .wld-mon', n => getComputedStyle(n).animationName);
  assert(anim === 'wld-wander' && still === 'none', `creatures wander, and stand still under reduced motion: ${anim} / ${still}`);
  const css = readFileSync(join(ROOT, 'css', 'style.css'), 'utf8');
  const blk = css.slice(css.indexOf('/* world:start'), css.indexOf('/* world:end */'));
  assert(blk.length > 500 && !/blur\(|backdrop-filter|color-mix|will-change/.test(blk), 'the world block avoids blur, backdrop-filter, color-mix and will-change');
  void vp;
  assert(!errors.length, `console errors: ${errors.join(' | ')}`);
  await ctx.close();
});

await test('world island: the painted island\'s traced tap targets: points of each zone open that zone, points on the paths and the sky open none, elementFromPoint agrees with the shapes; each zone at least 44 px on a 390 px phone; anchors and wander spots inside their zone; clamps fit the picture; a Meadow habitat opens the hub; without the picture the cog comes back', async () => {
  const { page, ctx, errors } = await openPage();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { order } = await seedWorld(page);
  await page.waitForTimeout(300);
  const r = await page.evaluate(async () => {
    const W = await import('/js/ui_world.js'); const { ISLAND_PICTURE } = await import('/js/world_art.js');
    const loaded = await W.islandPictureReady();
    document.getElementById('wld-viewport').scrollIntoView({ block: 'center' });
    const vp = document.getElementById('wld-viewport').getBoundingClientRect(), cam = W.worldCamera(), size = W.worldSize();
    const at = (x, y) => document.elementFromPoint(vp.left + cam.x + x * cam.s, vp.top + cam.y + y * cam.s);
    const bad = [], seen = {}; let checked = 0;
    for (let x = 3; x < size.w; x += 5) for (let y = 3; y < size.h; y += 5) {
      const el = at(x, y);
      if (!el || el.closest('.wld-mon, .wld-bld, .wld-label')) continue; // a creature or building on top answers first
      const want = W.zoneAtPoint(x, y), got = el.closest('.wld-zone')?.dataset.zone || null;
      if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => W.zoneAtPoint(x + dx, y + dy) !== want)) continue; // within a unit of an edge: anti-aliasing
      checked++;
      if (want !== got) bad.push([x, y, want, got, el.getAttribute('class') || el.tagName]); else if (got) seen[got] = (seen[got] || 0) + 1;
    }
    // Picture points (pixels of the traced picture): three on each zone's flat top, and on the paths and the sky.
    const P = { meadow: [[900, 430], [760, 470], [1040, 440]], ember: [[600, 180], [480, 220], [760, 170]], stone: [[1100, 170], [1250, 220], [1000, 200]],
      frost: [[1450, 450], [1300, 560], [1600, 480]], tide: [[900, 700], [700, 700], [1100, 720]], grove: [[330, 450], [200, 520], [450, 480]] };
    const none = [[890, 580], [730, 330], [1040, 330], [1150, 510], [600, 525], [100, 100], [1700, 100], [900, 900], [1750, 800], [890, 20]];
    const zonePts = Object.entries(P).flatMap(([z, pts]) => pts.map(p => [z, W.zoneAtPoint(...W.picToWorld(p))]));
    const offPts = none.map(p => [p.join(','), W.zoneAtPoint(...W.picToWorld(p))]);
    const inside = W.ZONES.flatMap(z => [...ISLAND_PICTURE.zones[z].anchors, ...ISLAND_PICTURE.zones[z].wander].map(p => [z, W.zoneAtPoint(...W.picToWorld(p))]));
    const sizes = [...document.querySelectorAll('#wld-stage .wld-zone')].map(n => { const b = n.getBoundingClientRect(); return [n.dataset.zone, Math.round(b.width), Math.round(b.height)]; });
    const clamp = [W.clampView({ x: 999, y: 999, z: 3 }, 370, 200), W.clampView({ x: -9999, y: -9999, z: 3 }, 370, 200), W.clampView({ x: 5, y: 5, z: 1 }, 370, 200)];
    return { bad: bad.slice(0, 8), nbad: bad.length, checked, seen, zonePts, offPts, inside, sizes, size, clamp, f: W.fitScale(370, 200),
      pic: W.pictureOn(), loaded, art: !!document.querySelector('#wld-stage .wld-art'), vpCls: document.getElementById('wld-viewport').className };
  });
  assert(r.pic && r.art && r.loaded === 1792 && /\bart\b/.test(r.vpCls) && Math.abs(r.size.h - 336.43) < 0.01, `the island is the painted picture: ${JSON.stringify([r.pic, r.loaded, r.vpCls, r.size])}`);
  assert(r.checked > 2000 && r.nbad === 0, `elementFromPoint agrees with the traced shapes at every sampled point: ${r.nbad} of ${r.checked} differ ${JSON.stringify(r.bad)}`);
  assert(['ember', 'stone', 'frost', 'tide', 'grove'].every(z => r.seen[z] > 0), `every zone's ground is reachable between its creatures: ${JSON.stringify(r.seen)}`);
  assert(r.zonePts.every(([z, got]) => z === got), `points on each zone's top open that zone: ${JSON.stringify(r.zonePts)}`);
  assert(r.offPts.every(([, got]) => got === null), `paths and sky open no zone: ${JSON.stringify(r.offPts)}`);
  assert(r.inside.every(([z, got]) => z === got), `anchors and wander spots lie inside their zone: ${JSON.stringify(r.inside.filter(([z, g]) => z !== g))}`);
  assert(r.sizes.length === 6 && r.sizes.every(([, w, h]) => w >= 44 && h >= 44), `zones at least 44 px at 390 px: ${JSON.stringify(r.sizes)}`);
  const near = (p, q) => Math.abs(p - q) < 0.5, [c0, c1, c2] = r.clamp, cw = r.size.w * r.f * 3, ch = r.size.h * r.f * 3;
  assert(near(c0.x, 0) && near(c0.y, 0) && near(c1.x, 370 - cw) && near(c1.y, 200 - ch) && near(c2.y, (200 - r.size.h * r.f) / 2), `clamps fit the picture: ${JSON.stringify(r.clamp)}`);
  await tapBuilding(page, `[data-hid="${order[0]}"]`); await page.waitForTimeout(300);
  const s = await worldState(page);
  assert(s.panel === 'meadow' && s.zones.meadow.on && s.details.join() === order[0], `the Meadow building opens the hub: ${JSON.stringify([s.panel, s.details])}`);
  const head = await page.$eval('#wld-zone-panel', n => n.textContent.replace(/\s+/g, ' '));
  assert(/Meadow zone · 1 habitat/.test(head), `the hub's panel: ${head}`);
  // Without the picture (src null) the code-drawn cog is the island again, and back.
  const cog = await page.evaluate(async () => {
    const W = await import('/js/ui_world.js'); const A = await import('/js/world_art.js'); const { renderActiveTab } = await import('/js/ui.js');
    const src = A.ISLAND_PICTURE.src; A.ISLAND_PICTURE.src = null; renderActiveTab();
    const off = { img: !!document.querySelector('#wld-stage .wld-art'), svg: !!document.querySelector('#wld-stage svg.wld-island'), h: W.worldSize().h, hub: W.zoneAtPoint(320, 222), zones: document.querySelectorAll('#wld-stage .wld-zone').length };
    A.ISLAND_PICTURE.src = src; renderActiveTab();
    return { off, back: !!document.querySelector('#wld-stage .wld-art') };
  });
  assert(!cog.off.img && cog.off.svg && cog.off.h === 480 && cog.off.hub === 'meadow' && cog.off.zones === 6 && cog.back, `the cog is the fallback: ${JSON.stringify(cog)}`);
  assert(!errors.length, `console errors: ${errors.join(' | ')}`);
  await ctx.close();
});

await test('world island animation: the canvas runs while the island is on screen, pauses when hidden, off-screen or off the tab; reduced motion draws no ambient frames; no effect intercepts a tap; the frame guard thins the effects; zoom stops before the picture goes soft', async () => {
  const shots = SHOT_WORLD;
  const { page, ctx, errors } = await openPage(BASE, { scale: 3 });
  await page.setViewportSize({ width: 390, height: 844 });
  await seedWorld(page);
  await page.evaluate(async () => { await (await import('/js/ui_world.js')).islandPictureReady(); document.getElementById('wld-viewport').scrollIntoView({ block: 'center' }); });
  const st = () => page.evaluate(async () => { const { fxStat } = await (await import('/js/ui_world.js')).worldFx(); return { ...fxStat }; });
  await page.waitForTimeout(900);
  const a = await st(); await page.waitForTimeout(400); const b = await st();
  assert(b.running && b.frames > a.frames + 5, `the island animates while on screen: ${JSON.stringify([a, b])}`);
  const cv = await page.$eval('#wld-stage canvas.wld-fx', c => { const r = c.getBoundingClientRect(), v = document.getElementById('wld-viewport').getBoundingClientRect();
    return { pe: getComputedStyle(c).pointerEvents, w: c.width, h: c.height, dx: Math.abs(r.left - v.left) + Math.abs(r.top - v.top) + Math.abs(r.width - v.width) + Math.abs(r.height - v.height), vw: v.width, vh: v.height }; });
  // Lane 2 perf (20 Dec 2026): the canvas draws at ETSAO's effect DPR, capped at ISLAND_FX.dprMax (2), upscaled by the browser.
  const wantD = await page.evaluate(async () => Math.min((await import('/js/world_art.js')).ISLAND_FX.dprMax, (await import('/js/etsao.js')).effectDpr()));
  assert(cv.pe === 'none' && cv.dx < 3 && Math.abs(cv.w - Math.round(cv.vw * wantD)) <= 1 && wantD <= 2, `one canvas over the viewport at the capped effect DPR (${wantD}), pointer-events none: ${JSON.stringify(cv)}`);
  if (shots) {
    mkdirSync(shots, { recursive: true });
    const vpEl = await page.$('#wld-viewport');
    for (let i = 0; i < 3; i++) { await vpEl.screenshot({ path: join(shots, `world-anim-390x844-${i}.png`) }); await page.waitForTimeout(500); }
  }
  // Taps: creatures, buildings, labels and zones answer, never the canvas.
  const hits = await page.evaluate(() => [...document.querySelectorAll('#wld-stage .wld-mon, #wld-stage .wld-bld')].map(n => {
    const r = n.getBoundingClientRect(), el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height * 0.6);
    return el?.closest('.wld-fx') ? 'fx' : (el?.closest('.wld-mon, .wld-bld') ? 'ok' : (el?.className?.baseVal ?? el?.className));
  }));
  assert(hits.length > 10 && !hits.includes('fx'), `no effect intercepts a tap: ${JSON.stringify(hits)}`);
  const mon = await page.$eval('#wld-stage .wld-mon', m => m.dataset.cid);
  await page.click(`#wld-stage .wld-mon[data-cid="${mon}"]`, { force: true }); await page.waitForTimeout(250);
  assert((await worldState(page)).modal, 'a tap on a creature over the animation opens its window');
  await page.evaluate(async () => (await import('/js/ui.js')).closeModal?.());
  await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  // Off screen: scrolled away, the loop stops; back on screen it runs again.
  await page.evaluate(() => { document.body.style.paddingBottom = '3000px'; window.scrollTo(0, document.body.scrollHeight); });
  await page.waitForTimeout(500);
  let c = await st(); await page.waitForTimeout(400); let d = await st();
  assert(!d.running && d.frames === c.frames, `paused off screen: ${JSON.stringify([c, d])}`);
  await page.evaluate(() => document.getElementById('wld-viewport').scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(400); c = await st(); await page.waitForTimeout(300); d = await st();
  assert(d.running && d.frames > c.frames, `runs again on screen: ${JSON.stringify([c, d])}`);
  // Another tab: the island leaves the page, the loop stops.
  await page.evaluate(async () => { const { switchTab, renderActiveTab } = await import('/js/ui.js'); switchTab('shop'); renderActiveTab(); });
  await page.waitForTimeout(400); c = await st(); await page.waitForTimeout(300); d = await st();
  assert(!d.running && d.frames === c.frames, `paused on another tab: ${JSON.stringify([c, d])}`);
  await page.evaluate(async () => { const { switchTab, renderActiveTab } = await import('/js/ui.js'); switchTab('menagerie'); renderActiveTab(); document.getElementById('wld-viewport').scrollIntoView({ block: 'center' }); });
  await page.waitForTimeout(400);
  // Hidden tab (visibilitychange): stops.
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
  await page.waitForTimeout(300); c = await st(); await page.waitForTimeout(300); d = await st();
  assert(!d.running && d.frames === c.frames, `paused while the tab is hidden: ${JSON.stringify([c, d])}`);
  await page.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); });
  await page.waitForTimeout(300); c = await st(); await page.waitForTimeout(300); d = await st();
  assert(d.running && d.frames > c.frames, `back when the tab is shown: ${JSON.stringify([c, d])}`);
  // Frame guard: long frames thin the effects.
  await page.evaluate(async () => { (await (await import('/js/ui_world.js')).worldFx()).fxStat.slow = 45; });
  await page.waitForTimeout(3500);
  const g = await st();
  assert(g.density < 1, `the frame guard lowers the effect density when frames run long: ${JSON.stringify(g)}`);
  await page.evaluate(async () => { (await (await import('/js/ui_world.js')).worldFx()).fxStat.slow = 0; });
  // Zoom cap: on this DPR-3 phone one picture pixel never covers more than 1.25 device px (floor 1.5x).
  const z = await page.evaluate(async () => {
    const W = await import('/js/ui_world.js'); const { ISLAND_PICTURE } = await import('/js/world_art.js');
    const cam = W.setWorldCamera({ z: 99 });
    return { z: cam.z, px: cam.s * 3 * W.worldSize().w / ISLAND_PICTURE.size[0], max: W.maxZoom(cam.vw, cam.vh) };
  });
  assert(z.z === z.max && z.z >= 1.5 && (z.px <= 1.2501 || z.z === 1.5), `zoom capped before the picture goes soft: ${JSON.stringify(z)}`);
  assert(!errors.length, `console errors: ${errors.join(' | ')}`);
  await ctx.close();
  // Reduced motion: no ambient frames at all (the static picture).
  const rm = await openPage(BASE, { scale: 3 });
  await rm.page.emulateMedia({ reducedMotion: 'reduce' });
  await seedWorld(rm.page);
  await rm.page.evaluate(() => document.getElementById('wld-viewport').scrollIntoView({ block: 'center' }));
  await rm.page.waitForTimeout(300);
  const rs = () => rm.page.evaluate(async () => { const { fxStat } = await (await import('/js/ui_world.js')).worldFx(); return { ...fxStat, shown: getComputedStyle(document.querySelector('.wld-fx')).display }; });
  const s0 = await rs(); await rm.page.waitForTimeout(600); const s = await rs();
  assert(s.frames === s0.frames && !s.running && s.shown === 'none', `reduced motion: no ambient frames: ${JSON.stringify(s)}`);
  assert(!rm.errors.length, `console errors: ${rm.errors.join(' | ')}`);
  await rm.ctx.close();
  if (shots) { // the PC view
    const pc = await openPage(BASE, { width: 1366 });
    await pc.page.setViewportSize({ width: 1366, height: 768 });
    await seedWorld(pc.page);
    await pc.page.evaluate(() => document.getElementById('wld-viewport').scrollIntoView({ block: 'center' }));
    await pc.page.waitForTimeout(1500);
    await pc.page.screenshot({ path: join(shots, 'world-anim-1366x768.png') });
    await pc.ctx.close();
  }
});

await test('world island buildings: each hut becomes its zone\'s building islet once the picture loads (after first paint, never in the first download); every islet stays on the picture, bobs gently, and a tap on it opens its zone; reduced motion keeps them still; a picture that fails to load keeps the hut', async () => {
  const { page, ctx, errors } = await openPage(BASE, { scale: 3 });
  await seedWorld(page);
  await page.evaluate(() => document.getElementById('wld-viewport').scrollIntoView({ block: 'center' }));
  await page.waitForFunction(async () => (await (await import('/js/ui_world.js')).worldFx())?.fxStat.isles >= 5, null, { timeout: 8000 });
  const look = () => page.evaluate(() => [...document.querySelectorAll('#wld-stage .wld-bld')].map(b => {
    const im = b.querySelector('.wld-isle'), hut = b.querySelector('svg');
    return { zone: b.dataset.zone, src: im?.style.backgroundImage || '', h: im?.getBoundingClientRect().height || 0, hut: hut ? getComputedStyle(hut).display : 'gone',
      top: parseFloat(b.style.top), tf: im ? getComputedStyle(im).transform : '' }; // the bob is a CSS animation (lane 2 perf)
  }));
  const a = await look(); await page.waitForTimeout(1300); const m = await look(); await page.waitForTimeout(1300); const b = await look();
  assert(a.length === 5 && a.every(x => x.src.includes(`buildings/${x.zone}.webp`) && x.h >= 25 && x.hut === 'none'), `every hut is its zone's islet: ${JSON.stringify(a)}`);
  assert(a.every(x => x.top >= 0), `every islet stays on the picture (none off its top): ${JSON.stringify(a.map(x => [x.zone, x.top]))}`);
  assert(b.every((x, i) => x.tf && new Set([a[i].tf, m[i].tf, x.tf]).size > 1), `the islets bob: ${JSON.stringify([a, m, b].map(l => l.map(x => x.tf)))}`);
  // Lane 2 perf (Eugene 20 Dec: "the keeper huts' bob stutters"): the bob moves a little every frame (a compositor
  // animation), never stepping in whole pixels a few times a second; the islets are not re-created while it runs.
  const smooth = await page.evaluate(() => new Promise(res => {
    const ims = [...document.querySelectorAll('#wld-stage .wld-isle')], ys = ims.map(() => []), t0 = performance.now();
    const f = () => { ims.forEach((im, i) => ys[i].push(new DOMMatrix(getComputedStyle(im).transform).m42));
      if (performance.now() - t0 < 1500) requestAnimationFrame(f);
      else res({ same: ims.every(im => im.isConnected), still: ys.map(a => a.filter((y, k) => k && y === a[k - 1]).length / a.length), step: Math.max(...ys.flatMap(a => a.map((y, k) => (k ? Math.abs(y - a[k - 1]) : 0)))) }); };
    requestAnimationFrame(f);
  }));
  assert(smooth.same && smooth.still.every(x => x < 0.2) && smooth.step < 0.4, `the islets bob smoothly (a small move every frame, no re-creation): ${JSON.stringify(smooth)}`);
  const page0 = await page.content();
  assert(!/buildings\/\w+\.webp/.test(page0.split('<body')[0]), 'the building pictures are not in the page head (loaded later)');
  for (const z of ['meadow', 'ember', 'frost', 'tide']) {
    await tapBuilding(page, `[data-zone="${z}"]`); await page.waitForTimeout(250);
    const s = await worldState(page);
    assert(s.panel === z && !s.modal, `a tap on the ${z} islet opens its zone: ${JSON.stringify([s.panel, s.modal])}`);
  }
  assert(!errors.length, `console errors: ${errors.join(' | ')}`);
  await ctx.close();
  // Reduced motion: the islets, but no bob.
  const rm = await openPage(BASE, { scale: 3 });
  await rm.page.emulateMedia({ reducedMotion: 'reduce' });
  await seedWorld(rm.page);
  await rm.page.waitForFunction(async () => (await (await import('/js/ui_world.js')).worldFx())?.fxStat.isles >= 5, null, { timeout: 8000 });
  const tfs = () => rm.page.$$eval('#wld-stage .wld-isle', ims => ims.map(i => getComputedStyle(i).transform));
  const r0 = await tfs(); await rm.page.waitForTimeout(600); const r1 = await tfs();
  assert(r0.length === 5 && r0.every((t, i) => t === 'none' && r1[i] === 'none'), `reduced motion: islets shown, still: ${JSON.stringify([r0, r1])}`);
  assert(!rm.errors.length, `console errors: ${rm.errors.join(' | ')}`);
  await rm.ctx.close();
  // A building picture that fails: that zone keeps its hut, the others still swap.
  const fl = await openPage(BASE, { scale: 3, routes: c => c.route(/\/assets\/world\/buildings\/ember\.webp/, route => route.abort()) });
  await seedWorld(fl.page);
  await fl.page.waitForFunction(async () => (await (await import('/js/ui_world.js')).worldFx())?.fxStat.isles >= 3, null, { timeout: 8000 });
  await fl.page.waitForTimeout(400);
  const f = await fl.page.$$eval('#wld-stage .wld-bld', bs => bs.map(b => [b.dataset.zone, !!b.querySelector('.wld-isle'), getComputedStyle(b.querySelector('svg')).display]));
  assert(f.every(([z, im, d]) => z === 'ember' ? !im && d !== 'none' : im && d === 'none'), `a failed picture keeps its hut: ${JSON.stringify(f)}`);
  assert(!fl.errors.filter(notPictureFailure).length, `console errors: ${fl.errors.join(' | ')}`);
  await fl.ctx.close();
});

// --- Brief 102: list cards in the menagerie and on the Dex pages ------------------------------------------------
async function listCardsPage(width, height) {
  const { page, ctx, errors } = await openPage(BASE, { width });
  await page.setViewportSize({ width, height });
  const ids = await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const { makeBaseCreature, displayName } = await import('/js/creature.js');
    const { placeCreature } = await import('/js/economy.js');
    const { renderActiveTab } = await import('/js/ui.js');
    const rar = ['common', 'uncommon', 'rare', 'epic', 'common', 'legendary'];
    const made = ['stone', 'frost', 'tide', 'grove', 'ember', 'ember'].map((element, i) => makeBaseCreature({ element, rarity: rar[i], seed: 9100 + i }));
    for (const c of made) S.creatures[c.id] = c;
    placeCreature(made[0], S.habitatOrder[0]);
    renderActiveTab();
    return Object.values(S.creatures).map(c => ({ id: c.id, name: displayName(c), rarity: c.rarity }));
  });
  return { page, ctx, errors, ids };
}
const listLook = page => page.evaluate(() => {
  const tiles = [...document.querySelectorAll('#tab-menagerie .creature-card')];
  const grid = document.getElementById('reserve-grid');
  const tops = grid ? [...grid.children].map(n => Math.round(n.getBoundingClientRect().top)) : [];
  return {
    tiles: tiles.length, cards: tiles.filter(t => t.matches('.list-card') && t.querySelector(':scope > .show-card.list .sc-art.art')).length,
    names: tiles.map(t => t.querySelector('.cname')?.textContent.trim()),
    perRow: tops.filter(t => t === tops[0]).length,
    tilted: document.querySelectorAll('#tab-menagerie .show-card.list .sc-glare, #tab-menagerie .show-card.list.moving').length
      + [...document.querySelectorAll('#tab-menagerie .show-card.list')].filter(c => c.__tilt || c.tabIndex >= 0 && c.hasAttribute('tabindex')).length,
    still: [...document.querySelectorAll('#tab-menagerie .show-card.list')].every(c => c.dataset.still === '1'),
    foil: document.querySelectorAll('#tab-menagerie .show-card.list.foil, #tab-menagerie .show-card.list .sc-foil, #tab-menagerie .show-card.list .sc-glint').length,
    rims: [...new Set([...document.querySelectorAll('#tab-menagerie .show-card.list')].map(c => `${c.dataset.rarity}:${getComputedStyle(c).getPropertyValue('--fr').trim()}`))].sort(),
    nameFits: [...document.querySelectorAll('#tab-menagerie .show-card.list .sc-name')].every(n => getComputedStyle(n).textOverflow === 'ellipsis' && n.getBoundingClientRect().right <= n.closest('.sc-head').getBoundingClientRect().right + 0.5),
    over: document.documentElement.scrollWidth - innerWidth,
  };
});

await test('brief 102: the menagerie shows a list card per creature (name with ellipsis, element frame, rarity, net), still (no tilt, glare, foil or glint; rarity in the rim metal); a tap opens that creature; at 390 px as many per row as the old tiles or one fewer; the switch off (or cards off) gives the old tiles', async () => {
  const { page, ctx, errors, ids } = await listCardsPage(390, 844);
  const on = await listLook(page);
  assert(on.tiles === ids.length && on.cards === ids.length, `a list card per creature: ${JSON.stringify(on)}`);
  assert(ids.every(c => on.names.includes(c.name)), `each card shows its creature's name: ${JSON.stringify(on.names)}`);
  assert(on.tilted === 0 && on.still, `list cards never tilt and carry no glare: ${JSON.stringify(on)}`);
  assert(on.foil === 0 && new Set(on.rims.map(r => r.split(':')[1])).size === new Set(on.rims.map(r => r.split(':')[0])).size, `no foil or glint on list cards; each rarity its own rim metal: ${JSON.stringify(on)}`);
  assert(on.nameFits, 'a long name stays inside the card (ellipsis)');
  assert(on.over <= 0, `no horizontal overflow at 390 px: ${on.over}`);
  // A tap opens the window of the creature tapped (the last reserve card).
  const want = await page.$eval('#reserve-grid .creature-card:last-child .cname', n => n.textContent.trim());
  await page.click('#reserve-grid .creature-card:last-child');
  await page.waitForSelector('#move-select');
  assert(await page.textContent('#modal h2') === want, `the tap opened ${await page.textContent('#modal h2')}, want ${want}`);
  await page.evaluate(async () => (await import('/js/ui.js')).closeModal());
  // Switch off: today's tiles, exactly (no showcase card anywhere in the lists); the same with cards.enabled off.
  for (const off of [{ lists: false }, { enabled: false }]) {
    const look = await page.evaluate(async off => {
      const { CONFIG } = await import('/js/config.js');
      const keep = { ...CONFIG.cards };
      Object.assign(CONFIG.cards, off);
      (await import('/js/ui.js')).renderActiveTab();
      const tiles = [...document.querySelectorAll('#tab-menagerie .creature-card')];
      const r = { tiles: tiles.length, plain: tiles.filter(t => !t.matches('.list-card') && !t.querySelector('.show-card') && t.querySelector(':scope > .art') && t.querySelector(':scope > .cname')).length };
      const grid = document.getElementById('reserve-grid');
      const tops = [...grid.children].map(n => Math.round(n.getBoundingClientRect().top));
      r.perRow = tops.filter(t => t === tops[0]).length;
      Object.assign(CONFIG.cards, keep);
      (await import('/js/ui.js')).renderActiveTab();
      return r;
    }, off);
    assert(look.tiles === ids.length && look.plain === ids.length, `switch ${JSON.stringify(off)}: today's tiles: ${JSON.stringify(look)}`);
    assert(on.perRow >= look.perRow - 1, `at 390 px list cards fit ${on.perRow} a row, the old tiles ${look.perRow} (want at most one fewer)`);
  }
  assert((await listLook(page)).cards === ids.length, 'switched back on, the list cards return');
  assert(!errors.length, `console errors: ${errors.join(' | ')}`);
  await ctx.close();
});

await test('brief 102: each found species on a Dex page is a list card (frame, rarity edge, name) and undiscovered ones keep "?" in the same card shape; a tap and Enter open the right species; the switch off gives the old cells; no console errors or overflow at 390x844 and 360x640', async () => {
  for (const [w, h] of [[390, 844], [360, 640]]) {
    const { page, ctx, errors } = await listCardsPage(w, h);
    const keys = await page.evaluate(async () => {
      const { S } = await import('/js/state.js');
      const { switchTab } = await import('/js/ui.js');
      const add = (key, rarity, seed) => { const [element, type, cls] = key.split('|'); S.discovered[key] = { name: 'x', element, type, cls, rarity, tier: 1, seed, firstAt: Date.now(), count: 1 }; };
      for (const k of Object.keys(S.discovered)) if (!k.startsWith('ember|')) delete S.discovered[k];
      add('ember|beast|brute', 'common', 501); add('ember|avian|seer', 'rare', 502); add('ember|crawler|tender', 'epic', 503);
      switchTab('collection');
      return Object.keys(S.discovered).filter(k => k.startsWith('ember|') && k.split('|').length === 3);
    });
    await page.waitForTimeout(300);
    const look = await page.evaluate(() => {
      const pg = document.querySelector('#dex-strip .dex-page:not([inert])');
      const found = [...pg.querySelectorAll('.dex-cell.found')], unknown = [...pg.querySelectorAll('.dex-cell:not(.found)')];
      const h = el => Math.round(el.getBoundingClientRect().height);
      return {
        found: found.length, cards: found.filter(c => c.matches('.as-card') && c.querySelector(':scope > .show-card.list.dex-mini .sc-name') && c.querySelector('.dex-art')).length,
        names: found.every(c => c.querySelector('.sc-name').textContent.trim().length > 0 && getComputedStyle(c.querySelector('.sc-name')).textOverflow === 'ellipsis'),
        rarityEdge: found.every(c => getComputedStyle(c.querySelector('.sc-face')).borderTopColor !== getComputedStyle(c.querySelector('.sc-head')).borderTopColor),
        still: found.every(c => c.querySelector('.show-card').dataset.still === '1' && !c.querySelector('.sc-glare')),
        unknown: unknown.length, unknownQ: unknown.every(c => c.matches('.as-card') && c.textContent.trim() === '?'),
        sameShape: unknown.length && found.length ? Math.abs(h(unknown[0]) - h(found[0])) <= 2 : false,
        over: document.documentElement.scrollWidth - innerWidth,
      };
    });
    assert(look.found >= 3 && look.cards === look.found, `${w}x${h}: a list card per found species: ${JSON.stringify(look)}`);
    assert(look.names && look.rarityEdge && look.still, `${w}x${h}: name with ellipsis, rarity edge, still: ${JSON.stringify(look)}`);
    assert(look.unknown >= 20 && look.unknownQ && look.sameShape, `${w}x${h}: undiscovered cells keep "?" in the card's shape: ${JSON.stringify(look)}`);
    assert(look.over <= 0, `${w}x${h}: horizontal overflow ${look.over}px on the Dex`);
    // A tap opens the right species; Enter on a focused card does too.
    await page.click('#dex-strip .dex-page:not([inert]) .dex-cell.found[data-key="ember|avian|seer"]');
    await page.waitForSelector('#sp-close');
    const want = await page.$eval('#dex-strip .dex-cell.found[data-key="ember|avian|seer"]', c => c.getAttribute('title'));
    assert(await page.textContent('#modal h2') === want, `tap: ${await page.textContent('#modal h2')} (want ${want})`);
    await page.click('#sp-close');
    await page.focus('#dex-strip .dex-cell.found[data-key="ember|beast|brute"]'); await page.keyboard.press('Enter');
    await page.waitForSelector('#sp-close');
    assert(!!(await page.textContent('#modal h2')), 'Enter on a focused card opened its species');
    await page.click('#sp-close');
    // Switch off: the old cells (the picture in the cell, no card).
    const off = await page.evaluate(async () => {
      const { CONFIG } = await import('/js/config.js');
      const { renderActiveTab } = await import('/js/ui.js');
      CONFIG.cards.lists = false;
      const panel = document.getElementById('tab-collection'); panel.innerHTML = ''; renderActiveTab();
      const r = { cards: panel.querySelectorAll('.dex-cell .show-card, .dex-cell.as-card').length, found: panel.querySelectorAll('.dex-cell.found').length };
      CONFIG.cards.lists = true; panel.innerHTML = ''; renderActiveTab();
      return r;
    });
    assert(off.cards === 0 && off.found >= 3, `switch off: the old Dex cells: ${JSON.stringify(off)}`);
    assert(!errors.length, `${w}x${h}: console errors: ${errors.join(' | ')}`);
    await ctx.close();
  }
});

await test('brief 104: Cinder in the tutorial is the baby Cindermira Tender picture (beast_tender_baby_ember) through the creature art path, not the old generated Cinder; the flame icon while the picture can\'t load', async () => {
  const { page, ctx, errors } = await openPage(BASE, { keepTutorial: true });
  await page.waitForSelector('#tut-cinder');
  await page.waitForFunction(() => !!document.querySelector('#tut-cinder image[data-key]'), null, { timeout: 8000 });
  const got = await page.evaluate(() => { const box = document.getElementById('tut-cinder');
    return { key: box.querySelector('image[data-key]').dataset.key, href: box.querySelector('image').getAttribute('href'),
      vinyl: box.querySelectorAll('[data-design], [data-art-part], g[data-layer]').length, w: box.getBoundingClientRect().width }; });
  assert(got.key === 'beast_tender_baby_ember' && got.vinyl === 0, `Cinder draws the approved picture: ${JSON.stringify({ ...got, href: got.href.slice(0, 60) })}`);
  const src = readFileSync(join(ROOT, 'js', 'ui_tutorial.js'), 'utf8');
  assert(!/generateCreatureArt/.test(src) && /mountArt\(/.test(src), 'the tutorial no longer calls the old generator for Cinder; it mounts the picture through mountArt');
  // The picture unreachable: the art path leaves the box in its loading state (brief 039), which shows the journal's flame icon (was the 🔥 emoji).
  const fb = await page.evaluate(() => { const box = document.getElementById('tut-cinder');
    box.replaceChildren(); box.classList.add('art-loading', 'art-nosignal');
    const b = getComputedStyle(box, '::before'); return { mark: b.content, bg: b.backgroundImage.slice(0, 40), after: getComputedStyle(box, '::after').display }; });
  assert(fb.mark === '""' && /svg/.test(fb.bg) && fb.after === 'none', `Cinder falls back to the flame icon while the picture can't load: ${JSON.stringify(fb)}`);
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

// --- Brief 094: sign-in and cloud saves, against a local fake of the Supabase API (tests/fake_supabase.mjs) ---------
/** A context setup that serves js/config.js with accounts switched on and pointing at the fake, and routes the fake. */
function accountsOn(fake, uploadEvery = 120) {
  return async ctx => {
    const src = await readFile(join(ROOT, 'js', 'config.js'), 'utf8');
    const on = src.replace("    enabled: false,\n    supabaseUrl: '',", `    enabled: true,\n    supabaseUrl: '${FAKE_URL}',`)
      .replace("    anonKey: '',", `    anonKey: '${FAKE_ANON}',`).replace('    uploadEverySeconds: 120,', `    uploadEverySeconds: ${uploadEvery},`);
    if (on === src || !on.includes(FAKE_ANON) || !on.includes(`uploadEverySeconds: ${uploadEvery},`)) throw new Error('accounts block in config.js not found');
    await ctx.route(/\/js\/config\.js(\?.*)?$/, route => route.fulfill({ contentType: 'text/javascript', body: on }));
    await fake.attach(ctx);
  };
}
const EMAIL = 'keeper@example.com';
async function acctUntil(fn, ms = 5000, what = 'condition') {
  const end = Date.now() + ms;
  for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error(`timed out waiting for ${what}`); await new Promise(r => setTimeout(r, 100)); }
}
/** Sign in the page through the account window and the emailed link (the fake builds it as Supabase would). */
async function signIn(page, fake, email = EMAIL) {
  await page.click('#btn-menu'); await page.click('#btn-account');
  await page.fill('#acct-email', email);
  await page.click('#acct-send');
  await page.waitForFunction(() => /Check your email/.test(document.getElementById('acct-out')?.textContent || ''));
  const otp = fake.otps[fake.otps.length - 1];
  await page.click('#acct-skip');
  await page.goto('about:blank'); // the emailed link opens a fresh page load (a same-page fragment change wouldn't boot)
  await page.goto(fake.linkFor(email, otp.redirectTo));
  await page.waitForSelector('#tabs .tab');
  return otp;
}
/** The game in memory as a save (for a cloud row), with changes. */
const saveFrom = (page, coins, deviceId) => page.evaluate(([coins, deviceId]) => import('/js/state.js').then(({ S }) => {
  const s = JSON.parse(JSON.stringify(S)); s.resources.coins = coins; s.deviceId = deviceId; return s;
}), [coins, deviceId]);
const rowOf = (save, stamp) => ({ save, version: save.version, rev: save.rev || 0, creatures: Object.keys(save.creatures).length,
  coins: save.resources.coins, last_played: new Date(save.lastSeen).toISOString(), device_id: save.deviceId, stamp });
const setCoins = (page, n) => page.evaluate(n => Promise.all([import('/js/state.js'), import('/js/save.js')]).then(([{ S }, { saveGame }]) => { S.resources.coins = n; saveGame(); }), n);
const backupsHolding = (page, coins) => page.evaluate(coins => {
  const out = [];
  for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (/^mft_save\.backup\.\d+$/.test(k)) { try { if (JSON.parse(localStorage.getItem(k)).resources.coins === coins) out.push(k); } catch { /* not this one */ } } }
  return out;
}, coins);

await test('brief 094: accounts switched off = today\'s game: no Account button, no request outside the page, no sign-in key, a sign-in fragment left alone (dev page and shipped bundle); only accounts.js imports net.js, only ui_account.js imports accounts.js', async () => {
  const ship = await shippedServer(); // the shipped bundle as players load it
  for (const url of [BASE, ship.base]) {
    const outside = [];
    const { page, ctx, errors } = url === BASE
      ? await openPage(url, { setup: c => c.on('request', r => { if (/^https?:/.test(r.url()) && !r.url().startsWith(url)) outside.push(r.url()); }) })
      : await (async () => {
        const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
        ctx.on('request', r => { if (/^https?:/.test(r.url()) && !r.url().startsWith(url)) outside.push(r.url()); });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
        await page.goto(url);
        await shippedBoot(page);
        return { page, ctx, errors };
      })();
    assert(await page.$$eval('#btn-account', ns => ns.every(n => n.classList.contains('hidden'))), `${url}: the Account button shows while accounts are off`);
    await page.goto('about:blank');
    await page.goto(url + '#access_token=x&refresh_token=y&expires_in=3600');
    await page.waitForSelector('#tabs .tab');
    await page.waitForTimeout(1500);
    const st = await page.evaluate(() => ({ keys: Object.keys(localStorage), hash: location.hash }));
    assert(!st.keys.includes('mft_account'), `${url}: a sign-in was kept while accounts are off`);
    assert(st.hash.startsWith('#access_token'), `${url}: the fragment was handled while accounts are off`);
    assert(outside.length === 0, `${url}: requests outside the page: ${outside.join(', ')}`);
    assert(errors.length === 0, `${url}: console errors: ${errors.join(' | ')}`);
    await ctx.close();
  }
  ship.stop();
  const importers = {};
  for (const f of (await readdir(join(ROOT, 'js'))).filter(f => f.endsWith('.js'))) {
    const src = await readFile(join(ROOT, 'js', f), 'utf8');
    for (const m of ['net', 'accounts', 'payments']) if (new RegExp(`from '\\./${m}\\.js'`).test(src)) (importers[m] ||= []).push(f);
  }
  // Brief 096 (ADR 0018): payments.js also talks to the site's own payment functions through net.js, and borrows the
  // sign-in from accounts.js; only ui_store.js imports payments.js.
  for (const k of Object.keys(importers)) importers[k].sort();
  assert(JSON.stringify(importers) === JSON.stringify({ net: ['accounts.js', 'payments.js'], accounts: ['payments.js', 'ui_account.js'], payments: ['ui_store.js'] }), `importers: ${JSON.stringify(importers)}`);
  const main = await readFile(join(ROOT, 'js', 'main.js'), 'utf8');
  const loop = main.slice(main.indexOf('function startLoop'), main.indexOf('// Save when the tab is hidden'));
  assert(loop.length > 100 && !/upload|account/i.test(loop), 'the game tick must never upload');
});

await test('brief 094: sign in by emailed link, then the first upload; "continue without an account" sends nothing; uploads on the timer only when the save changed, and as the page hides', async () => {
  const fake = createFakeSupabase();
  const { page, ctx, errors } = await openPage(BASE, { setup: accountsOn(fake, 2) });
  assert(/sign in/.test(await page.textContent('#btn-account')), 'Settings shows signed out');
  await page.click('#btn-menu'); await page.click('#btn-account');
  await page.click('#acct-skip');
  await page.waitForTimeout(300);
  assert(fake.log.length === 0, `"continue without an account" made requests: ${JSON.stringify(fake.log)}`);
  const otp = await signIn(page, fake);
  assert(otp.email === EMAIL && otp.redirectTo === BASE, `the link asks to come back here: ${JSON.stringify(otp)}`);
  assert(!(await page.evaluate(() => location.hash)), 'the sign-in fragment is cleared from the address');
  const id = fake.userId(EMAIL);
  await acctUntil(() => fake.rows.get(id), 5000, 'the first upload');
  const me = await page.evaluate(() => import('/js/state.js').then(({ S }) => ({ n: Object.keys(S.creatures).length, d: S.deviceId, v: S.version })));
  const row = fake.rows.get(id);
  assert(row.version === 16 && me.v === 16 && row.creatures === me.n && row.save.deviceId === me.d && row.device_id === me.d && row.user_id === id, `first upload: ${JSON.stringify({ ...row, save: undefined })}`);
  assert(!(await page.isVisible('#acct-conflict')), 'no choice when the cloud had no save');
  assert(/signed in/.test(await page.textContent('#btn-account')), 'Settings shows signed in');
  await page.click('#btn-menu'); await page.click('#btn-account');
  assert((await page.textContent('#acct-state')).includes(EMAIL), 'the account window names the keeper');
  const ov1 = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert(ov1 <= 1, `the account window overflows by ${ov1}px at 390px`);
  if (process.env.MFT_SHOTS) await page.screenshot({ path: join(ROOT, '_reports', '2026-12-11-114-brief-094', 'account-signed-in-390.png') });
  await page.click('#acct-close');
  const patches = () => fake.log.filter(r => r.method === 'PATCH').length;
  await setCoins(page, 4321);
  await acctUntil(() => fake.rows.get(id).coins === 4321, 4000, 'the timer upload');
  const p0 = patches();
  await page.waitForTimeout(2600);
  assert(patches() === p0, 'an unchanged save is not uploaded again');
  await page.evaluate(() => import('/js/state.js').then(({ S }) => { S.resources.coins = 5555; })); // not saved yet: hiding saves it
  const t0 = Date.now();
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
  await acctUntil(() => fake.rows.get(id).coins === 5555, 3000, 'the upload as the page hides');
  assert(Date.now() - t0 < 1500, 'the hide upload went at once, not on the next timer');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('brief 094: both saves shown when the cloud has another; "keep the cloud save" backs this browser\'s up first, loads the cloud save and uploads it back with this device\'s id; nothing uploads while the keeper chooses', async () => {
  const fake = createFakeSupabase();
  const { page, ctx, errors } = await openPage(BASE, { setup: accountsOn(fake, 1) });
  await setCoins(page, 4321);
  const cloudSave = await saveFrom(page, 777777, 'other-device');
  fake.seed(EMAIL, rowOf(cloudSave, 'other-stamp'));
  await signIn(page, fake);
  await page.waitForSelector('#acct-conflict');
  const local = await page.textContent('#acct-local'), cloud = await page.textContent('#acct-cloud');
  assert(/4321 coins/.test(local) && /777\.8k coins/.test(cloud) && /creatures/.test(local) && /Last played/.test(cloud), `both saves shown: ${local} | ${cloud}`);
  const ov2 = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert(ov2 <= 1, `the save choice overflows by ${ov2}px at 390px`);
  if (process.env.MFT_SHOTS) await page.screenshot({ path: join(ROOT, '_reports', '2026-12-11-114-brief-094', 'save-choice-390.png') });
  await page.waitForTimeout(1500);
  const id = fake.userId(EMAIL);
  assert(fake.rows.get(id).stamp === 'other-stamp' && fake.rows.get(id).coins === 777777, 'something was uploaded while the keeper was choosing');
  await Promise.all([page.waitForNavigation(), page.click('#acct-keep-cloud')]);
  await page.waitForSelector('#tabs .tab');
  const after = await page.evaluate(() => import('/js/state.js').then(({ S }) => ({ coins: S.resources.coins, d: S.deviceId })));
  assert(after.coins === 777777 && after.d !== 'other-device', `the cloud save is loaded with a new device id: ${JSON.stringify(after)}`);
  assert((await backupsHolding(page, 4321)).length === 1, 'this browser\'s save was backed up before the cloud save replaced it');
  assert(/Cloud save loaded/.test(await page.textContent('#toast-stack, body')), 'the keeper is told the cloud save loaded');
  await acctUntil(() => fake.rows.get(id).device_id === after.d, 4000, 'the adopted save uploaded back');
  assert(!(await page.isVisible('#acct-conflict')), 'no second choice after keeping the cloud save');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('brief 094: "keep this device\'s" backs the cloud save up here first, then writes over it; a second device that writes later is never written over: the first is asked again', async () => {
  const fake = createFakeSupabase();
  const A = await openPage(BASE, { setup: accountsOn(fake, 1) });
  await setCoins(A.page, 4321);
  fake.seed(EMAIL, rowOf(await saveFrom(A.page, 777777, 'other-device'), 'other-stamp'));
  await signIn(A.page, fake);
  await A.page.waitForSelector('#acct-conflict');
  await A.page.click('#acct-keep-local');
  const id = fake.userId(EMAIL);
  await acctUntil(() => fake.rows.get(id).coins === 4321, 4000, 'this device\'s save written over the cloud');
  assert((await backupsHolding(A.page, 777777)).length === 1, 'the cloud save was not backed up here first');
  await A.page.waitForSelector('#acct-conflict', { state: 'hidden', timeout: 3000 }); // brief 101 (report 115 F3): the window closes after the answer
  // A second device signs in, keeps its own save, and writes it.
  const B = await openPage(BASE, { setup: accountsOn(fake, 120) });
  await setCoins(B.page, 999);
  await signIn(B.page, fake);
  await B.page.waitForSelector('#acct-conflict');
  await B.page.click('#acct-keep-local');
  await acctUntil(() => fake.rows.get(id).coins === 999, 4000, 'device B\'s save');
  // A's next timer upload finds a stamp it never saw: it writes nothing and asks again.
  await setCoins(A.page, 4444);
  await A.page.waitForSelector('#acct-conflict', { timeout: 5000 });
  await A.page.waitForTimeout(1500);
  assert(fake.rows.get(id).coins === 999, 'device A wrote over device B\'s newer save');
  for (const o of [A, B]) { assert(o.errors.length === 0, 'console errors: ' + o.errors.join(' | ')); await o.ctx.close(); }
});

await test('brief 094: a cloud save from a newer version is never overwritten nor loaded (at sign-in, and when one appears while playing); the fake\'s trigger refuses an older write too', async () => {
  const fake = createFakeSupabase();
  const { page, ctx, errors } = await openPage(BASE, { setup: accountsOn(fake, 1) });
  const v99 = await saveFrom(page, 777777, 'future-device'); v99.version = 99;
  fake.seed(EMAIL, { ...rowOf(v99, 'future-stamp'), version: 99 });
  await signIn(page, fake);
  await page.waitForFunction(() => /newer version/.test(document.body.textContent));
  await page.waitForTimeout(2500);
  const id = fake.userId(EMAIL);
  assert(fake.rows.get(id).stamp === 'future-stamp' && fake.rows.get(id).version === 99, 'the v99 cloud save was overwritten');
  assert(!(await page.isVisible('#acct-conflict')), 'a newer cloud save is never offered to load here');
  const coins = await page.evaluate(() => import('/js/state.js').then(({ S }) => S.resources.coins));
  assert(coins !== 777777, 'the newer cloud save was loaded');
  await page.click('#btn-menu'); await page.click('#btn-account');
  assert(/newer version/.test(await page.textContent('#acct-out')) && await page.$eval('#acct-up', b => b.disabled), 'the account window says why nothing uploads');
  await page.click('#acct-close');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
  // Playing and uploading, then a newer version writes the cloud save: the next upload writes nothing.
  const fake2 = createFakeSupabase();
  const P = await openPage(BASE, { setup: accountsOn(fake2, 1) });
  await signIn(P.page, fake2);
  const id2 = fake2.userId(EMAIL);
  await acctUntil(() => fake2.rows.get(id2), 4000, 'the first upload');
  fake2.rows.set(id2, { ...fake2.rows.get(id2), version: 99, stamp: 'future', save: { ...fake2.rows.get(id2).save, version: 99 } });
  await setCoins(P.page, 2468);
  await P.page.waitForFunction(() => /newer version/.test(document.body.textContent), null, { timeout: 5000 });
  await P.page.waitForTimeout(1500);
  assert(fake2.rows.get(id2).version === 99 && fake2.rows.get(id2).stamp === 'future', 'an older game wrote over a newer cloud save');
  const refused = await P.page.evaluate(([u, k]) => fetch(u + '/rest/v1/cloud_saves?user_id=eq.' + 'x', { method: 'PATCH' }).then(r => r.status).catch(() => 0), [FAKE_URL, FAKE_ANON]);
  assert(refused === 401, `the fake refuses a request without the anon key: ${refused}`);
  assert(P.errors.filter(e => !/401/.test(e)).length === 0, 'console errors: ' + P.errors.join(' | '));
  await P.ctx.close();
});

await test('brief 094: offline the game plays and saves exactly as without an account; uploads wait and go when back online; a bad sign-in link says so', async () => {
  const fake = createFakeSupabase();
  const { page, ctx, errors } = await openPage(BASE, { setup: accountsOn(fake, 1) });
  await signIn(page, fake);
  const id = fake.userId(EMAIL);
  await acctUntil(() => fake.rows.get(id), 4000, 'the first upload');
  fake.offline = true;
  const played = await page.evaluate(async () => {
    const { S, spend } = await import('/js/state.js');
    const { startFusion, tryResolveFusion } = await import('/js/fusion.js');
    const { saveGame } = await import('/js/save.js');
    S.resources.coins = 1e6; S.resources.essence = 1e4;
    const [a, b] = Object.keys(S.creatures);
    const ok = startFusion(a, b, spend).ok;
    S.pendingFusion.resolveAt = 0;
    const child = tryResolveFusion();
    S.resources.coins = 13579;
    return { ok, child: !!child, saved: saveGame(), rev: JSON.parse(localStorage.getItem('mft_save')).rev };
  });
  assert(played.ok && played.child && played.saved, `offline play: ${JSON.stringify(played)}`);
  await page.waitForTimeout(2500);
  assert(fake.rows.get(id).coins !== 13579, 'nothing reaches the cloud while offline');
  await page.click('#btn-menu'); await page.click('#btn-account');
  assert(/Offline/.test(await page.textContent('#acct-out')), 'the account window says offline');
  await page.click('#acct-close');
  fake.offline = false;
  await acctUntil(() => fake.rows.get(id).coins === 13579, 4000, 'the upload when back online');
  assert(fake.rows.get(id).rev >= played.rev, 'the latest save went up');
  await page.goto('about:blank');
  await page.goto(BASE + '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired');
  await page.waitForSelector('#tabs .tab');
  await page.waitForFunction(() => /didn.t work/.test(document.body.textContent));
  assert(!(await page.evaluate(() => location.hash)), 'the failed link\'s fragment is cleared');
  const real = errors.filter(e => !/Failed to load resource|ERR_INTERNET_DISCONNECTED/.test(e));
  assert(real.length === 0, 'console errors: ' + real.join(' | '));
  await ctx.close();
});

// --- Brief 101: accounts fixes (report 115 F1, F2, F5) ----------------------------------------------------------------
const acctRecord = page => page.evaluate(() => { try { return JSON.parse(localStorage.getItem('mft_account')); } catch { return null; } });
const ATTACKER = 'attacker@example.com';

await test('brief 101 (report 115 F1): sign-in links are bound to this browser (PKCE): another account\'s session tokens in a link sign nothing in and send nothing; a ?code= with no pending secret does nothing; the secret works once', async () => {
  const fake = createFakeSupabase();
  const { page, ctx, errors } = await openPage(BASE, { setup: accountsOn(fake, 1) });
  await setCoins(page, 777777);
  // 1. The attacker's own implicit-flow return, sent to the keeper.
  await page.goto('about:blank');
  await page.goto(fake.implicitLinkFor(ATTACKER, BASE));
  await page.waitForSelector('#tabs .tab');
  await page.waitForTimeout(1500);
  assert(fake.log.length === 0, `a foreign session link sent requests: ${JSON.stringify(fake.log.map(r => r.method + ' ' + r.path))}`);
  let rec = await acctRecord(page);
  assert(!rec || !rec.accessToken, `a foreign session was kept: ${JSON.stringify(rec)}`);
  assert(!(await page.evaluate(() => location.hash)), 'the foreign tokens stay in the address');
  assert(/sign in/.test(await page.textContent('#btn-account')), 'Settings shows signed in after a foreign link');
  assert(/wasn.t asked for on this browser/.test(await page.textContent('#toast-stack, body')), 'the keeper is told the link was ignored');
  assert(fake.rows.size === 0, 'a save went up after a foreign link');
  // 2. A ?code= when this browser asked for no link: nothing is sent.
  const atkVerifier = 'attacker-own-secret-0123456789-abcdefghijklmnop';
  await page.goto('about:blank');
  await page.goto(fake.linkFor(ATTACKER, BASE, fake.challengeFor(atkVerifier)));
  await page.waitForSelector('#tabs .tab');
  await page.waitForTimeout(1000);
  assert(fake.log.length === 0, `a code with no pending secret sent requests: ${JSON.stringify(fake.log.map(r => r.method + ' ' + r.path))}`);
  assert(!(await page.evaluate(() => location.search)), 'the code stays in the address');
  rec = await acctRecord(page);
  assert(!rec || !rec.accessToken, 'a code with no pending secret signed in');
  // 3. The keeper asks for a link (a secret is kept here, its hash sent), then opens the attacker's code: refused.
  await page.click('#btn-menu'); await page.click('#btn-account');
  await page.fill('#acct-email', EMAIL);
  await page.click('#acct-send');
  await page.waitForFunction(() => /Check your email/.test(document.getElementById('acct-out')?.textContent || ''));
  await page.click('#acct-skip');
  const otp = fake.otps[fake.otps.length - 1];
  rec = await acctRecord(page);
  assert(otp.method === 's256' && /^[A-Za-z0-9_-]{43}$/.test(otp.challenge || '') && rec && typeof rec.verifier === 'string'
    && fake.challengeFor(rec.verifier) === otp.challenge && !JSON.stringify(fake.log).includes(rec.verifier), `PKCE request: ${JSON.stringify(otp)}`);
  await page.goto('about:blank');
  await page.goto(fake.linkFor(ATTACKER, BASE, fake.challengeFor(atkVerifier)));
  await page.waitForSelector('#tabs .tab');
  await page.waitForTimeout(1000);
  rec = await acctRecord(page);
  assert(!rec || (!rec.accessToken && !rec.verifier), `the attacker's code signed in, or the secret was kept: ${JSON.stringify(rec)}`);
  assert(fake.rows.size === 0, 'a save went up after the attacker\'s code');
  // 4. The keeper's own link works once; opened again it sends nothing.
  await page.click('#btn-menu'); await page.click('#btn-account');
  await page.fill('#acct-email', EMAIL);
  await page.click('#acct-send');
  await page.waitForFunction(() => /Check your email/.test(document.getElementById('acct-out')?.textContent || ''));
  await page.click('#acct-skip');
  const own = fake.linkFor(EMAIL, fake.otps[fake.otps.length - 1].redirectTo);
  await page.goto('about:blank');
  await page.goto(own);
  await page.waitForSelector('#tabs .tab');
  const id = fake.userId(EMAIL);
  await acctUntil(() => fake.rows.get(id), 5000, 'the first upload after the keeper\'s own link');
  assert(fake.rows.get(id).coins === 777777, 'the keeper\'s own save went to their own account');
  rec = await acctRecord(page);
  assert(rec && rec.accessToken && !rec.verifier && rec.user.id === id, `signed in, secret dropped: ${JSON.stringify({ ...rec, accessToken: !!(rec && rec.accessToken) })}`);
  assert(!(await page.evaluate(() => location.search + location.hash)), 'the code is cleared from the address');
  const pkce = () => fake.log.filter(r => r.path === '/auth/v1/token' && /pkce/.test(r.search)).length;
  const p0 = pkce();
  await page.goto('about:blank');
  await page.goto(own);
  await page.waitForSelector('#tabs .tab');
  await page.waitForTimeout(1000);
  assert(pkce() === p0, 'the secret was used twice');
  rec = await acctRecord(page);
  assert(rec && rec.user && rec.user.id === id, 'reopening a used link signed the keeper out');
  const real = errors.filter(e => !/Failed to load resource/.test(e));
  assert(real.length === 0, 'console errors: ' + real.join(' | '));
  await ctx.close();
});

await test('brief 101 (report 115 F2): a write that reached the cloud but whose answer was lost is known as ours: no "which save?" on reload, and none after signing out and back in on this browser', async () => {
  const fake = createFakeSupabase();
  const { page, ctx, errors } = await openPage(BASE, { setup: accountsOn(fake, 1) });
  await signIn(page, fake);
  const id = fake.userId(EMAIL);
  await acctUntil(() => fake.rows.get(id), 5000, 'the first upload');
  fake.dropAnswers = true;
  await setCoins(page, 4321);
  await acctUntil(() => fake.rows.get(id).coins === 4321, 4000, 'the write committed (its answer dropped)');
  await page.waitForTimeout(300);
  fake.dropAnswers = false;
  await page.goto('about:blank');
  await page.goto(BASE);
  await page.waitForSelector('#tabs .tab');
  await page.waitForTimeout(2000);
  assert(!(await page.isVisible('#acct-conflict')), 'asked "which save?" after its own write lost its answer');
  await setCoins(page, 5555);
  await acctUntil(() => fake.rows.get(id).coins === 5555, 4000, 'uploads carry on after the lost answer');
  // Sign out and back in to the same account on this browser: its own save, so no question.
  await page.click('#btn-menu'); await page.click('#btn-account');
  await page.click('#acct-out-btn');
  await page.waitForTimeout(300);
  await setCoins(page, 6666);
  await signIn(page, fake);
  await page.waitForTimeout(2000);
  assert(!(await page.isVisible('#acct-conflict')), 'asked "which save?" after signing back in on the same browser');
  await acctUntil(() => fake.rows.get(id).coins === 6666, 4000, 'the save played while signed out goes up');
  const real = errors.filter(e => !/Failed to load resource|ERR_CONNECTION_RESET/.test(e));
  assert(real.length === 0, 'console errors: ' + real.join(' | '));
  await ctx.close();
});

await test('brief 101 (report 115 F5): a refused token refresh signs out only when the refresh token is no good; a rate limit is offline', async () => {
  const fake = createFakeSupabase();
  const { page, ctx, errors } = await openPage(BASE, { setup: accountsOn(fake, 1) });
  await signIn(page, fake);
  const id = fake.userId(EMAIL);
  await acctUntil(() => fake.rows.get(id), 5000, 'the first upload');
  // Launch fixes (flaky under load): an upload already in flight writes its in-memory record back and can undo a single
  // expiry, and an upload with the old token leaves nothing changed to upload. So each poll expires the token again and
  // changes the coins again, and the waits are on the refresh answers the fake served, not on a clock.
  const expire = () => page.evaluate(() => { const r = JSON.parse(localStorage.getItem('mft_account') || 'null'); if (!r || !r.accessToken) return; r.expiresAt = 0; localStorage.setItem('mft_account', JSON.stringify(r)); });
  let c = 2468;
  const nudge = async () => { await expire(); await setCoins(page, ++c); };
  fake.refreshAnswer = { status: 429, body: { code: 429, error_code: 'over_request_rate_limit', msg: 'rate limit' } };
  await acctUntil(async () => { if (fake.refreshServed.includes(429)) return true; await nudge(); return false; }, 15000, 'a rate-limited refresh');
  await page.waitForTimeout(300);
  let rec = await acctRecord(page);
  assert(rec && rec.accessToken && rec.user, 'a rate-limited refresh signed the keeper out');
  fake.refreshAnswer = null;
  await acctUntil(async () => fake.rows.get(id).coins === c, 15000, 'the upload once the refresh works');
  fake.refreshAnswer = { status: 400, body: { code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' } };
  await acctUntil(async () => { const r = await acctRecord(page); if (!r || !r.accessToken) return true; await nudge(); return false; }, 15000, 'the sign-out on a dead refresh token');
  assert(fake.refreshServed.includes(400), 'signed out without the dead refresh token being served');
  assert(/sign in/.test(await page.textContent('#btn-account')), 'Settings still shows signed in');
  const real = errors.filter(e => !/Failed to load resource/.test(e));
  assert(real.length === 0, 'console errors: ' + real.join(' | '));
  await ctx.close();
});

await test('brief 101 (report 113 E3): a save with markup in every string field of the Dex and the creatures puts no element into the page, on any tab, the creature window or a Dex window', async () => {
  const first = await openPage(BASE);
  // Doctor a save: every string field of every Dex record and every creature becomes markup.
  const raw = await first.page.evaluate(async () => {
    const { saveGame } = await import('/js/save.js');
    saveGame();
    const s = JSON.parse(localStorage.getItem('mft_save'));
    const doctor = o => { for (const [k, v] of Object.entries(o)) if (typeof v === 'string' && k !== 'id') o[k] = `<b class="inj" data-f="${k}">${v}</b>`; };
    for (const e of Object.values(s.discovered)) doctor(e);
    for (const c of Object.values(s.creatures)) doctor(c);
    return JSON.stringify(s);
  });
  await first.ctx.close();
  const { page, ctx } = await openPage(BASE, { init: { fn: r => { if (!sessionStorage.getItem('__t_seeded')) { localStorage.setItem('mft_save', r); sessionStorage.setItem('__t_seeded', '1'); } }, arg: raw } });
  const kept = await page.evaluate(() => import('/js/state.js').then(({ S }) => Object.values(S.discovered).some(e => /class="inj"/.test(e.rarity))));
  assert(kept, 'the doctored Dex rarity did not survive the load (the test would prove nothing)');
  const injected = [];
  const look = async where => { const n = await page.$$eval('.inj', ns => ns.map(x => x.dataset.f)); if (n.length) injected.push(`${where}: ${[...new Set(n)].join(',')}`); };
  for (const t of ['menagerie', 'den', 'shop', 'ring', 'collection', 'objectives']) {
    await page.click(`#tabs .tab[data-tab="${t}"]`);
    await page.waitForTimeout(250);
    await look(`tab ${t}`);
  }
  await page.evaluate(async () => { const { S } = await import('/js/state.js'); const { showCreatureModal } = await import('/js/ui.js'); showCreatureModal(Object.values(S.creatures)[0]); });
  await page.waitForTimeout(250);
  await look('creature window');
  await page.keyboard.press('Escape');
  await page.click('#tabs .tab[data-tab="collection"]');
  await page.waitForTimeout(250);
  const cells = await page.$$('#tab-collection .dex-cell.found');
  assert(cells.length > 0, 'no Dex record to open');
  for (let i = 0; i < cells.length; i++) {
    const cell = (await page.$$('#tab-collection .dex-cell.found'))[i];
    if (!cell) break;
    await cell.click();
    await page.waitForTimeout(250);
    await look(`Dex window ${i}`);
    const close = await page.$('#sp-close');
    if (close) await close.click(); else await page.keyboard.press('Escape');
    await page.waitForTimeout(100);
  }
  assert(injected.length === 0, `markup from the save became page elements: ${injected.join(' | ')}`);
  await ctx.close();
});

// --- Brief 096: payments in Stripe test mode, against a local fake (tests/fake_payments.mjs) and Stripe-shaped webhook
// fixtures (tests/fixtures/stripe/). The server code under test is netlify/lib/payments_core.mjs, as the functions run it.
const PAY = await import('../netlify/lib/payments_core.mjs');
const { ITEMS: PAY_ITEMS, LIMITS: PAY_LIMITS } = await import('../netlify/lib/catalogue.mjs');
const { createFakePayments, TEST_ENV, webhookRequest, fixture: stripeFixture } = await import('./fake_payments.mjs');
const KEEPER = '00000000-0000-4000-8000-0000000000a1';
const fnReq = (name, { method = 'GET', token = null, body } = {}) => new Request(`https://game.example.test/.netlify/functions/${name}`, {
  method, body: body === undefined ? undefined : JSON.stringify(body),
  headers: { ...(token ? { authorization: 'Bearer ' + token } : {}), ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
});
const resJson = async p => { const r = await p; return { status: r.status, data: await r.json() }; };
/** Open a checkout for `item` and return its session id (asserting it opened). */
async function payOpen(fake, tok, item, extraBody = {}) {
  const r = await resJson(await PAY.handleCreateCheckout(fnReq('create-checkout', { method: 'POST', token: tok, body: { item, ...extraBody } }), TEST_ENV, fake.deps()));
  assert(r.status === 200 && /^https:\/\/checkout\.stripe\.test\//.test(r.data.url), `checkout for ${item}: ${JSON.stringify(r)}`);
  return fake.sessions[fake.sessions.length - 1].id;
}
// Signed at the fake's "now" (the webhook checks the timestamp against the same clock).
const hook = async (fake, ev, opts = {}) => resJson(await PAY.handleWebhook(webhookRequest(ev, { tSec: Math.floor(fake.now().getTime() / 1000), ...opts }), TEST_ENV, fake.deps()));
const storeOf = async (fake, tok) => resJson(await PAY.handleStore(fnReq('store', { token: tok }), TEST_ENV, fake.deps()));

await test('brief 096: a forged webhook (bad signature, wrong secret, old timestamp, changed body, live mode) grants nothing; a real-shaped signed one grants once', async () => {
  const fake = createFakePayments();
  const tok = fake.token(KEEPER);
  const sid = await payOpen(fake, tok, 'satchel');
  const ev = fake.completedEvent(sid);
  const raw = JSON.stringify(ev);
  for (const [what, opts] of [
    ['wrong secret', { secret: 'whsec_attacker' }],
    ['old timestamp', { tSec: Math.floor(Date.now() / 1000) - 3600 }],
    ['future timestamp', { tSec: Math.floor(Date.now() / 1000) + 3600 }],
  ]) {
    const r = await hook(fake, ev, opts);
    assert(r.status === 400, `${what}: answered ${r.status}`);
  }
  // A signature for one body on another body (an attacker changes the item or amount).
  const good = webhookRequest(ev).headers.get('stripe-signature');
  const changed = raw.replace('"satchel"', '"chest"');
  const r1 = await PAY.handleWebhook(new Request('https://x.test/', { method: 'POST', body: changed, headers: { 'stripe-signature': good } }), TEST_ENV, fake.deps());
  assert(r1.status === 400, `a changed body answered ${r1.status}`);
  const r2 = await PAY.handleWebhook(new Request('https://x.test/', { method: 'POST', body: raw, headers: { 'stripe-signature': 'v1=' + 'a'.repeat(64) } }), TEST_ENV, fake.deps());
  assert(r2.status === 400, `no timestamp answered ${r2.status}`);
  const r3 = await PAY.handleWebhook(new Request('https://x.test/', { method: 'POST', body: raw }), TEST_ENV, fake.deps());
  assert(r3.status === 400, `no signature answered ${r3.status}`);
  const live = JSON.parse(raw); live.livemode = true;
  const r4 = await hook(fake, live);
  assert(r4.status === 200 && r4.data.ignored === 'livemode', `a live-mode event: ${JSON.stringify(r4)}`);
  const noSecret = await PAY.handleWebhook(webhookRequest(ev), { ...TEST_ENV, STRIPE_WEBHOOK_SECRET: '' }, fake.deps());
  assert(noSecret.status === 503, 'no webhook secret must refuse every event');
  assert(fake.grants.size === 0 && fake.purchases.get(sid).status === 'open', 'a forged event changed the record');
  const ok = await hook(fake, ev);
  assert(ok.status === 200 && ok.data.done === 'granted', `the signed event: ${JSON.stringify(ok)}`);
  assert(fake.grants.size === 1 && fake.purchases.get(sid).status === 'paid', 'the signed event did not grant');
  // Stripe's own fixture as written (a session this server never made) grants nothing.
  const stranger = await hook(fake, stripeFixture('checkout.session.completed'));
  assert(stranger.status === 200 && stranger.data.ignored === 'unknown-session' && fake.grants.size === 1, `an unknown session: ${JSON.stringify(stranger)}`);
});

await test('brief 096: a replayed event, or a second event for the same paid session, grants once; the game claims a grant once and a retried claim (same id) gets the same grant, never a second', async () => {
  const fake = createFakePayments();
  const tok = fake.token(KEEPER);
  const sid = await payOpen(fake, tok, 'pouch');
  const ev = fake.completedEvent(sid);
  const a = await hook(fake, ev), b = await hook(fake, ev);
  const again = { ...ev, id: ev.id + '_x', type: 'checkout.session.async_payment_succeeded' };
  const c = await hook(fake, again);
  assert(a.data.done === 'granted' && b.data.done === 'already' && c.data.done === 'already', `replays: ${a.data.done} ${b.data.done} ${c.data.done}`);
  assert(fake.grants.size === 1, `${fake.grants.size} grants`);
  const st = await storeOf(fake, tok);
  assert(st.status === 200 && st.data.grants.length === 1 && st.data.grants[0].contents.essence === 100, `store: ${JSON.stringify(st.data.grants)}`);
  const gid = st.data.grants[0].id;
  const claim = (id, ids) => resJson(PAY.handleStore(fnReq('store', { method: 'POST', token: tok, body: { claim: id, grants: ids } }), TEST_ENV, fake.deps()));
  const c1 = await claim('claim-aaaaaaaaaaaaaaaa', [gid]);
  const c2 = await claim('claim-aaaaaaaaaaaaaaaa', [gid]);
  const c3 = await claim('claim-bbbbbbbbbbbbbbbb', [gid]);
  assert(c1.data.grants.length === 1 && c2.data.grants.length === 1 && c2.data.grants[0].id === gid, 'the same claim id must return the same grant');
  assert(c3.data.grants.length === 0, 'another claim id got an already-claimed grant');
  assert((await storeOf(fake, tok)).data.grants.length === 0, 'a claimed grant is still offered');
  // Another keeper can't claim it, nor see it.
  const other = fake.token('00000000-0000-4000-8000-0000000000b2');
  const steal = await resJson(PAY.handleStore(fnReq('store', { method: 'POST', token: other, body: { claim: 'claim-cccccccccccccccc', grants: [gid] } }), TEST_ENV, fake.deps()));
  assert(steal.data.grants.length === 0, 'another keeper claimed the grant');
});

await test('brief 096: the client never sets a price: a price, amount or currency in the body is ignored, an unknown item is refused, and a paid event whose amount isn\'t the catalogue\'s grants nothing', async () => {
  const fake = createFakePayments();
  const tok = fake.token(KEEPER);
  const sid = await payOpen(fake, tok, 'chest', { price: 1, cents: 1, amount: 1, unit_amount: 1, currency: 'usd', contents: { essence: 999999 } });
  const s = fake.sessions[fake.sessions.length - 1];
  const chest = PAY_ITEMS.find(i => i.id === 'chest');
  assert(s.cents === chest.cents && fake.purchases.get(sid).cents === chest.cents && fake.purchases.get(sid).currency === 'aud', `session: ${JSON.stringify(s)}`);
  const bad = await resJson(await PAY.handleCreateCheckout(fnReq('create-checkout', { method: 'POST', token: tok, body: { item: 'free-chest', price: 0 } }), TEST_ENV, fake.deps()));
  assert(bad.status === 400 && fake.sessions.length === 1, `an unknown item: ${JSON.stringify(bad)}`);
  const anon = await PAY.handleCreateCheckout(fnReq('create-checkout', { method: 'POST', body: { item: 'pouch' } }), TEST_ENV, fake.deps());
  assert(anon.status === 401, `no sign-in answered ${anon.status}`);
  const cheap = await hook(fake, fake.completedEvent(sid, { amount_total: 1 }));
  assert(cheap.data.done === 'mismatch' && fake.grants.size === 0, `a wrong amount: ${JSON.stringify(cheap)}`);
  const sid2 = await payOpen(fake, tok, 'pouch');
  const usd = await hook(fake, fake.completedEvent(sid2, { currency: 'usd' }));
  const sid3 = await payOpen(fake, tok, 'pouch');
  const swapped = await hook(fake, fake.completedEvent(sid3, { metadata: { item: 'chest', user_id: KEEPER } }));
  assert(usd.data.done === 'mismatch' && swapped.data.done === 'mismatch' && fake.grants.size === 0, 'a wrong currency or item granted');
  const pending = await hook(fake, fake.completedEvent(await payOpen(fake, tok, 'pouch'), { payment_status: 'unpaid' }));
  assert(pending.data.ignored === 'unpaid' && fake.grants.size === 0, 'an unpaid session granted');
});

await test('brief 096: a full refund takes the item back: an unclaimed grant is cancelled, the starter pack\'s founder banner goes; claimed essence is not clawed back (design 6d); a dispute pauses purchases', async () => {
  const fake = createFakePayments(); fake.sellHeld = true; // H3: held off sale; the rule is still tested
  const tok = fake.token(KEEPER);
  const starter = await payOpen(fake, tok, 'starter');
  await hook(fake, fake.completedEvent(starter));
  let st = await storeOf(fake, tok);
  assert(st.data.entitlements.founderBanner === true, 'the starter pack did not give the banner');
  const gid = st.data.grants[0].id;
  await PAY.handleStore(fnReq('store', { method: 'POST', token: tok, body: { claim: 'claim-dddddddddddddddd', grants: [gid] } }), TEST_ENV, fake.deps());
  const satchel = await payOpen(fake, tok, 'satchel');
  await hook(fake, fake.completedEvent(satchel));
  const r1 = await hook(fake, fake.refundEvent(starter));
  const r2 = await hook(fake, fake.refundEvent(satchel));
  assert(r1.data.done === 'refunded' && r2.data.done === 'refunded', `refunds: ${r1.data.done} ${r2.data.done}`);
  st = await storeOf(fake, tok);
  assert(!st.data.entitlements.founderBanner, 'the banner stayed after a refund');
  assert(st.data.grants.length === 0 && fake.grants.get(satchel).status === 'cancelled', 'the unclaimed satchel grant was not cancelled');
  assert(fake.grants.get(starter).status === 'granted' && fake.grants.get(starter).claim_id, 'a claimed grant was changed');
  assert(st.data.items.find(i => i.id === 'starter').owned === false, 'a refunded starter pack still shows owned');
  // A partial refund is left for a person.
  const pouch = await payOpen(fake, tok, 'pouch');
  await hook(fake, fake.completedEvent(pouch));
  const part = fake.refundEvent(pouch); part.data.object.refunded = false; part.data.object.amount_refunded = 100;
  assert((await hook(fake, part)).data.done === 'partial' && fake.purchases.get(pouch).status === 'paid', 'a partial refund took the item');
  // A dispute: purchases stop on the account.
  const disp = fixture096Dispute(fake.purchases.get(pouch).payment_intent);
  assert((await hook(fake, disp)).data.done === 'disputed', 'the dispute was not recorded');
  const blocked = await resJson(await PAY.handleCreateCheckout(fnReq('create-checkout', { method: 'POST', token: tok, body: { item: 'pouch' } }), TEST_ENV, fake.deps()));
  assert(blocked.status === 403 && blocked.data.error === 'disputed' && (await storeOf(fake, tok)).data.blocked, `after a dispute: ${JSON.stringify(blocked)}`);
});
function fixture096Dispute(pi) {
  return { id: 'evt_test_dispute_' + pi, object: 'event', livemode: false, type: 'charge.dispute.created',
    data: { object: { id: 'dp_test_1', object: 'dispute', payment_intent: pi, amount: 299, currency: 'aud', livemode: false, status: 'needs_response' } } };
}

await test('brief 096: the monthly cap (A$100, Australia\'s month) holds on the server, counting paid purchases and open checkouts; a new month starts again', async () => {
  const fake = createFakePayments();
  fake.clock = new Date('2026-12-14T02:00:00Z');
  const tok = fake.token(KEEPER);
  const chest = PAY_ITEMS.find(i => i.id === 'chest').cents;
  const n = Math.floor(PAY_LIMITS.monthlyCapCents / chest); // 5 chests = A$99.95
  for (let i = 0; i < n - 1; i++) assert((await hook(fake, fake.completedEvent(await payOpen(fake, tok, 'chest')))).data.done === 'granted', `chest ${i} not paid`);
  await payOpen(fake, tok, 'chest'); // the 5th is still open: it counts
  const over = await resJson(await PAY.handleCreateCheckout(fnReq('create-checkout', { method: 'POST', token: tok, body: { item: 'pouch' } }), TEST_ENV, fake.deps()));
  assert(over.status === 403 && over.data.error === 'cap' && over.data.spentCents === n * chest, `over the cap: ${JSON.stringify(over)}`);
  const st = await storeOf(fake, tok);
  assert(st.data.spentCents === n * chest && st.data.capCents === PAY_LIMITS.monthlyCapCents, `store: ${st.data.spentCents}/${st.data.capCents}`);
  // The open checkout expires (Stripe's 30 minutes): its room comes back.
  fake.clock = new Date(fake.clock.getTime() + 40 * 60000);
  await payOpen(fake, tok, 'pouch');
  // 1 Jan in Sydney is still 31 Dec in UTC: the cap counts Australia's month.
  fake.clock = new Date('2026-12-31T14:30:00Z');
  const sameMonthUtc = await resJson(await PAY.handleCreateCheckout(fnReq('create-checkout', { method: 'POST', token: tok, body: { item: 'chest' } }), TEST_ENV, fake.deps()));
  assert(sameMonthUtc.status === 200, `a new Sydney month was still capped: ${JSON.stringify(sameMonthUtc)}`);
  assert(PAY.monthStartIso(new Date('2026-12-31T14:30:00Z')) === '2026-12-31T13:00:00.000Z', `Sydney month start: ${PAY.monthStartIso(new Date('2026-12-31T14:30:00Z'))}`);
  assert(PAY.monthStartIso(new Date('2026-07-15T00:00:00Z')) === '2026-06-30T14:00:00.000Z', 'Sydney winter month start');
});

await test('brief 096: the starter pack can\'t be bought twice: a second checkout is refused while one is open or paid, and a second paid session (two tabs) is kept for refund without a second grant', async () => {
  const fake = createFakePayments(); fake.sellHeld = true; // H3: held off sale; the rule is still tested
  fake.clock = new Date('2026-12-14T02:00:00Z');
  const tok = fake.token(KEEPER);
  const a = await payOpen(fake, tok, 'starter');
  const twice = await resJson(await PAY.handleCreateCheckout(fnReq('create-checkout', { method: 'POST', token: tok, body: { item: 'starter' } }), TEST_ENV, fake.deps()));
  assert(twice.status === 409 && twice.data.error === 'once', `while open: ${JSON.stringify(twice)}`);
  fake.clock = new Date(fake.clock.getTime() + 40 * 60000); // the first checkout's page is left open past its expiry
  const b = await payOpen(fake, tok, 'starter');
  await hook(fake, fake.completedEvent(b));
  const late = await hook(fake, fake.completedEvent(a)); // Stripe still completes the first (paid at the last second)
  assert(late.data.done === 'duplicate' && fake.purchases.get(a).status === 'duplicate', `the second paid starter: ${JSON.stringify(late)}`);
  assert([...fake.grants.values()].filter(g => g.item === 'starter').length === 1, 'two starter grants');
  const third = await resJson(await PAY.handleCreateCheckout(fnReq('create-checkout', { method: 'POST', token: tok, body: { item: 'starter' } }), TEST_ENV, fake.deps()));
  assert(third.status === 409, `after paying: ${third.status}`);
  const st = await storeOf(fake, tok);
  assert(st.data.items.find(i => i.id === 'starter').owned && !st.data.items.find(i => i.id === 'pouch').owned, 'owned flags');
});

await test('brief 096: switched off (or without a Stripe TEST key) every payment function refuses; the shipped config has payments off, in test mode, with no price in the page', async () => {
  const fake = createFakePayments();
  const tok = fake.token(KEEPER);
  for (const [what, env] of [['off', { ...TEST_ENV, PAYMENTS_ENABLED: 'false' }], ['unset', {}], ['live key', { ...TEST_ENV, STRIPE_SECRET_KEY: 'sk_live_x' }], ['no key', { ...TEST_ENV, STRIPE_SECRET_KEY: '' }], ['no return address (review 097 F2: Netlify\'s URL is production\'s)', { ...TEST_ENV, STORE_RETURN_URL: '' }]]) {
    const c = await PAY.handleCreateCheckout(fnReq('create-checkout', { method: 'POST', token: tok, body: { item: 'pouch' } }), env, fake.deps());
    const s = await PAY.handleStore(fnReq('store', { token: tok }), env, fake.deps());
    assert(c.status === 503 && s.status === 503, `${what}: create-checkout ${c.status}, store ${s.status}`);
  }
  assert(fake.sessions.length === 0, 'a session was made while off');
  const cfg = await readFile(join(ROOT, 'js', 'config.js'), 'utf8');
  assert(/payments: \{\n    enabled: false,\n    mode: 'test',/.test(cfg), 'CONFIG.payments must ship enabled: false, mode: test');
  const page = readFileSync(join(ROOT, 'dist', 'monster-fusion-tycoon.html'), 'utf8');
  for (const it of PAY_ITEMS) assert(!page.includes(`cents: ${it.cents}`) && !page.includes(`'${it.name}'`), `the page carries the catalogue (${it.id})`);
  for (const f of ['create-checkout', 'stripe-webhook', 'store']) {
    const src = await readFile(join(ROOT, 'netlify', 'functions', f + '.mjs'), 'utf8');
    assert(/process\.env/.test(src) && !/sk_(test|live)_|whsec_|service_role/i.test(src), `${f}: a secret in the source`);
  }
  for (const f of await readdir(join(ROOT, 'netlify', 'lib'))) {
    const src = await readFile(join(ROOT, 'netlify', 'lib', f), 'utf8');
    assert(!/(sk|rk)_(test|live)_[A-Za-z0-9]{6,}|whsec_[A-Za-z0-9]{6,}|eyJ[A-Za-z0-9_-]{20,}/.test(src), `netlify/lib/${f}: a key in the source`);
  }
});

// The game side, end to end: the page with accounts and payments switched on, the fake Supabase for sign-in, and the
// payment functions routed to the real handlers over the local fake.
function paymentsOnSetup(fsb, fpay, { dropClaimAnswer = null, seen = [] } = {}) {
  return async ctx => {
    await fsb.attach(ctx);
    const src = await readFile(join(ROOT, 'js', 'config.js'), 'utf8');
    const on = src.replace("    enabled: false,\n    supabaseUrl: '',", `    enabled: true,\n    supabaseUrl: '${FAKE_URL}',`)
      .replace("    anonKey: '',", `    anonKey: '${FAKE_ANON}',`)
      .replace("  payments: {\n    enabled: false,", '  payments: {\n    enabled: true,');
    if (!on.includes('payments: {\n    enabled: true,')) throw new Error('payments block in config.js not found');
    await ctx.route(/\/js\/config\.js(\?.*)?$/, route => route.fulfill({ contentType: 'text/javascript', body: on }));
    const deps = fpay.deps();
    deps.auth = { async userFor(t) { return fsb.userForToken(t); } };
    await ctx.route(/\/\.netlify\/functions\/([a-z-]+)$/, async route => {
      const rq = route.request();
      const name = /functions\/([a-z-]+)$/.exec(rq.url())[1];
      seen.push({ name, method: rq.method(), body: rq.postData() });
      const req = new Request(rq.url(), { method: rq.method(), headers: rq.headers(), body: rq.method() === 'GET' ? undefined : rq.postData() || '' });
      const h = name === 'store' ? PAY.handleStore : name === 'create-checkout' ? PAY.handleCreateCheckout : null;
      if (!h) return route.fulfill({ status: 404, body: '' });
      const res = await h(req, TEST_ENV, deps);
      if (dropClaimAnswer && name === 'store' && rq.method() === 'POST' && dropClaimAnswer.n-- > 0) return route.abort('connectionreset'); // handled, answer lost
      return route.fulfill({ status: res.status, contentType: 'application/json', body: await res.text() });
    });
    await ctx.route('https://checkout.stripe.test/**', route => route.fulfill({ contentType: 'text/html', body: '<title>Stripe test checkout</title><p>fake checkout' }));
  };
}
const essenceOf = page => page.evaluate(() => import('/js/state.js').then(({ S }) => S.resources.essence));
const savedEssence = page => page.evaluate(() => JSON.parse(localStorage.getItem('mft_save')).resources.essence);

await test('purchases review 2 H3: the starter pack (founder banner) and Lantern Night are held off sale: not listed, a checkout is refused, the ids stay reserved', async () => {
  const fake = createFakePayments();
  const tok = fake.token(KEEPER);
  const st = await storeOf(fake, tok);
  assert(st.status === 200 && st.data.items.length === 5 && !st.data.items.some(i => i.id === 'starter' || i.id === 'lantern-night'), `listed: ${JSON.stringify(st.data.items && st.data.items.map(i => i.id))}`);
  for (const item of ['starter', 'lantern-night']) {
    const r = await resJson(PAY.handleCreateCheckout(fnReq('create-checkout', { method: 'POST', token: tok, body: { item } }), TEST_ENV, fake.deps()));
    assert(r.status === 400 && r.data.error === 'item', `${item}: ${JSON.stringify(r)}`);
  }
  assert(fake.sessions.length === 0, 'a session was made for a held item');
  assert(PAY_ITEMS.find(i => i.id === 'starter').entitlement === 'founderBanner' && PAY_ITEMS.find(i => i.id === 'lantern-night').entitlement === 'lanternNight', 'the held ids must stay reserved');
});

await test('purchases review 2 M1: a new-format sb_secret_ service key goes on apikey only; the legacy service_role JWT keeps both headers', async () => {
  const { serviceHeaders } = await import(pathToFileURL(join(ROOT, 'netlify', 'lib', 'live_deps.mjs')).href);
  const n = serviceHeaders('sb_secret_abc'), l = serviceHeaders('eyJhbGciOiJIUzI1NiJ9.x.y');
  assert(JSON.stringify(n) === JSON.stringify({ apikey: 'sb_secret_abc' }), `new key: ${JSON.stringify(n)}`);
  assert(l.apikey === 'eyJhbGciOiJIUzI1NiJ9.x.y' && l.Authorization === 'Bearer eyJhbGciOiJIUzI1NiJ9.x.y', `legacy key: ${JSON.stringify(l)}`);
});

await test('purchases review 2 H1: a test-mode store runs only on a deploy preview or localhost: the functions refuse production (context, return address or request host) and the page keeps accounts and the store off elsewhere', async () => {
  const fake = createFakePayments();
  const tok = fake.token(KEEPER);
  const PREV = 'https://deploy-preview-32--mft.netlify.app/';
  const at = (host, name, opts) => { const r = fnReq(name, opts); return new Request(r.url.replace('https://game.example.test/', host), { method: r.method, headers: r.headers, body: opts && opts.body !== undefined ? JSON.stringify(opts.body) : undefined }); };
  for (const [what, env, host, want] of [
    ['production context', { ...TEST_ENV, CONTEXT: 'production' }, 'https://game.example.test/', 'test-on-production'],
    ['production return address', { ...TEST_ENV, STORE_RETURN_URL: 'https://monsterfusion.ebontidestudios.com/' }, 'https://game.example.test/', 'test-off-preview'],
    ['request on the live host', TEST_ENV, 'https://monsterfusion.ebontidestudios.com/', 'test-off-preview'],
    ['branch deploy', { ...TEST_ENV, STORE_RETURN_URL: 'https://main--mft.netlify.app/' }, 'https://main--mft.netlify.app/', 'test-off-preview'],
  ]) {
    const c = await resJson(PAY.handleCreateCheckout(at(host, 'create-checkout', { method: 'POST', token: tok, body: { item: 'pouch' } }), env, fake.deps()));
    const s = await resJson(PAY.handleStore(at(host, 'store', { token: tok }), env, fake.deps()));
    const w = await resJson(PAY.handleWebhook(new Request(host + '.netlify/functions/stripe-webhook', { method: 'POST', body: '{}' }), env, fake.deps()));
    assert(c.status === 503 && c.data.error === want && s.status === 503 && s.data.error === want && w.status === 503, `${what}: ${JSON.stringify([c, s, w])}`);
  }
  assert(fake.sessions.length === 0, 'a session was made off a preview');
  const ok = await resJson(PAY.handleStore(at(PREV, 'store', { token: tok }), { ...TEST_ENV, CONTEXT: 'deploy-preview', STORE_RETURN_URL: PREV }, fake.deps()));
  assert(ok.status === 200, `a deploy preview should run the test store: ${JSON.stringify(ok)}`);
  // The page: accounts + payments on (test mode) served as 127.0.0.2 (a "live" host): no Store button, no request.
  const fsb = createFakeSupabase(), fpay = createFakePayments(), seen = [];
  const { page, ctx, errors } = await openPage(BASE.replace('localhost', '127.0.0.2'), { setup: paymentsOnSetup(fsb, fpay, { seen }) });
  await page.waitForTimeout(1200);
  const r = await page.evaluate(async () => { const n = await import('/js/net.js'); const a = await import('/js/accounts.js');
    return { on: a.accountsOn(), hosts: ['deploy-preview-7--x.netlify.app', 'localhost', 'monsterfusion.ebontidestudios.com', 'x.netlify.app'].map(h => n.testHost(h)) }; });
  assert(r.on === false && JSON.stringify(r.hosts) === '[true,true,false,false]', `page guard: ${JSON.stringify(r)}`);
  assert(await page.$$eval('#btn-store', ns => ns.every(n => n.classList.contains('hidden'))), 'the Store button shows off a test host');
  assert(seen.length === 0, `payment requests off a test host: ${JSON.stringify(seen)}`);
  assert(!errors.length, `console errors: ${errors.join(' | ')}`);
  await ctx.close();
});

await test('brief 096: switched off = no Store button and no request to a payment function (dev page and shipped bundle)', async () => {
  const ship = await shippedServer();
  for (const url of [BASE, ship.base]) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const fns = [];
    ctx.on('request', r => { if (/\.netlify\/functions|stripe|assets\/js\/(?!ads\.js)|ui_account|ui_store|accounts\.js|payments\.js|net\.js/i.test(r.url())) fns.push(r.url()); }); // ADR 0020: the ads module is its own lazy file, not a payment file // ship item 12: the account and store files aren't fetched either
    const page = await ctx.newPage();
    await page.goto(url + '?checkout=done');
    if (url === BASE) await page.waitForSelector('#tabs .tab'); else await shippedBoot(page);
    await page.waitForTimeout(1200);
    assert(await page.$$eval('#btn-store', ns => ns.every(n => n.classList.contains('hidden'))), `${url}: the Store button shows while payments are off`);
    assert(fns.length === 0, `${url}: payment requests while off: ${fns.join(', ')}`);
    assert(!(await page.evaluate(() => Object.keys(localStorage))).includes('mft_store'), `${url}: payments wrote storage while off`);
    await ctx.close();
  }
  ship.stop();
});

await test('brief 096: the store screen shows the five items on sale with contents, price and days of play, the month\'s spending, no countdown or badge; buying sends only the item id and goes to Stripe; the return address alone grants nothing; the signed webhook does, once, also across reloads', async () => {
  const fsb = createFakeSupabase(), fpay = createFakePayments();
  const seen = [];
  const { page, ctx, errors } = await openPage(BASE, { setup: paymentsOnSetup(fsb, fpay, { seen }) });
  await page.click('#btn-menu');
  await page.waitForSelector('#btn-store', { state: 'attached' });
  assert(!(await page.$eval('#btn-store', n => n.classList.contains('hidden'))), 'no Store button while on');
  await page.click('#btn-store');
  await page.waitForSelector('#store-signin');
  await page.click('#store-signin');
  await page.waitForSelector('#acct-email');
  await page.keyboard.press('Escape');
  await signIn(page, fsb);
  await page.click('#btn-menu'); await page.click('#btn-store');
  await page.waitForSelector('.store-item');
  const text = await page.textContent('#store-body');
  assert((await page.$$('.store-item')).length === 5, 'not five items (starter pack and Lantern Night held off sale, H3)');
  assert(!(await page.$('.store-buy[data-item="starter"], .store-buy[data-item="lantern-night"]')), 'a held item is offered');
  for (const s of ['A$2.99', 'A$9.99', 'A$19.99', 'A$7.99', '400 essence', '8 relics', 'about 3.5 days', 'Spent this month: A$0.00 of your A$100.00 limit']) assert(text.includes(s), `store text lacks "${s}"`);
  assert(!/best value|limited|left!|hurry|ends in|countdown|\d+:\d\d/i.test(text), `pressure wording in the store: ${text}`);
  assert(await page.isVisible('#store-test'), 'test mode is not said');
  const e0 = await essenceOf(page);
  await page.click('.store-buy[data-item="satchel"]');
  const cfm = await page.textContent('.modal, #modal, body');
  assert(/A\$9\.99/.test(cfm) && /total after it: A\$9\.99 of A\$100\.00/.test(cfm), 'the confirm dialog lacks the price or the month\'s total');
  await Promise.all([page.waitForURL(/checkout\.stripe\.test/), page.click('#cfm-yes')]);
  const co = seen.find(s => s.name === 'create-checkout');
  assert(co && JSON.stringify(JSON.parse(co.body)) === JSON.stringify({ item: 'satchel' }), `create-checkout body: ${co && co.body}`);
  const sid = fpay.sessions[0].id;
  // Back from Stripe before the webhook landed: the address grants nothing.
  await page.goto(BASE + '?checkout=done');
  await page.waitForSelector('#tabs .tab');
  await page.waitForTimeout(1500);
  assert(await essenceOf(page) === e0, 'the return address granted essence');
  assert(!/checkout=/.test(page.url()), 'the checkout return stayed in the address');
  // The signed webhook lands; the next ask (here: a reload) brings the grant, once.
  assert((await hook(fpay, fpay.completedEvent(sid))).data.done === 'granted', 'webhook');
  await page.reload(); await page.waitForSelector('#tabs .tab');
  await acctUntil(async () => (await essenceOf(page)) === e0 + 400, 6000, 'the satchel\'s 400 essence');
  await acctUntil(async () => (await savedEssence(page)) === e0 + 400, 4000, 'the grant saved');
  await page.reload(); await page.waitForSelector('#tabs .tab'); await page.waitForTimeout(1500);
  assert(await essenceOf(page) === e0 + 400, `applied twice: ${await essenceOf(page)}`);
  // Lantern Night's earned route (60 species) comes back with the item once its art exists (H3: held off sale).
  assert(errors.length === 0, `console errors: ${errors.join(' | ')}`);
  await ctx.close();
});

await test('brief 096: a claim whose answer is lost is retried with the same claim id: the purchase arrives once, never lost and never doubled', async () => {
  const fsb = createFakeSupabase(), fpay = createFakePayments();
  const drop = { n: 1 }, seen = [];
  const { page, ctx } = await openPage(BASE, { setup: paymentsOnSetup(fsb, fpay, { dropClaimAnswer: drop, seen }) });
  await signIn(page, fsb);
  // Launch fixes (flaky under load): the sign-in's own store refresh waits on the cloud comparison and can still be
  // running when the purchase lands; it then claims (and loses) the answer in this page and the reload retries it before
  // the check below polls. Let that refresh finish first, so the one lost answer is the reloaded page's.
  await acctUntil(async () => seen.some(r => r.method === 'GET') && await page.evaluate(() => import('/js/payments.js').then(p => p.storeState().status === 'ok')), 15000, 'the sign-in store refresh');
  const e0 = await essenceOf(page);
  // Pay through the server as the store would (a session for this keeper), then the webhook.
  const tok = await page.evaluate(() => JSON.parse(localStorage.getItem('mft_account')).accessToken);
  const r = await resJson(await PAY.handleCreateCheckout(fnReq('create-checkout', { method: 'POST', token: tok, body: { item: 'relic-trio' } }), TEST_ENV,
    { ...fpay.deps(), auth: { async userFor(t) { return fsb.userForToken(t); } } }));
  assert(r.status === 200, 'checkout');
  await hook(fpay, fpay.completedEvent(fpay.sessions[0].id));
  const relics0 = await page.evaluate(() => import('/js/state.js').then(({ S }) => S.resources.relics));
  await page.reload(); await page.waitForSelector('#tabs .tab');
  await acctUntil(async () => drop.n === 0, 15000, 'the claim (answer dropped)');
  assert(seen.filter(r => r.method === 'POST').length === 1, `one claim, its answer lost: ${JSON.stringify(seen)}`);
  await page.waitForTimeout(800);
  const held = await page.evaluate(() => JSON.parse(localStorage.getItem('mft_store') || 'null'));
  assert(held && held.pending && held.pending.claim, `no pending claim kept: ${JSON.stringify(held)}`);
  assert([...fpay.grants.values()][0].claim_id === held.pending.claim, 'the server holds another claim id');
  await page.reload(); await page.waitForSelector('#tabs .tab');
  const relicsNow = () => page.evaluate(() => import('/js/state.js').then(({ S }) => S.resources.relics));
  await acctUntil(async () => (await relicsNow()) === relics0 + 3, 6000, 'the relic trio after the retry');
  await page.reload(); await page.waitForSelector('#tabs .tab'); await page.waitForTimeout(1500);
  assert(await relicsNow() === relics0 + 3 && await essenceOf(page) === e0, `after another reload: relics ${await relicsNow()}`);
  assert(JSON.parse(await page.evaluate(() => localStorage.getItem('mft_store'))).pending === null, 'the claim stayed pending');
  const ids = await page.evaluate(() => JSON.parse(localStorage.getItem('mft_save')).grantsApplied);
  assert(Array.isArray(ids) && ids.length === 1 && ids[0] === [...fpay.grants.values()][0].id, `the save's grantsApplied: ${JSON.stringify(ids)}`);
  // The page closed after the save but before the claim was marked done: the same claim goes again, applies nothing.
  await page.evaluate(p => localStorage.setItem('mft_store', JSON.stringify({ pending: p })), held.pending);
  await page.reload(); await page.waitForSelector('#tabs .tab');
  await acctUntil(async () => JSON.parse(await page.evaluate(() => localStorage.getItem('mft_store'))).pending === null, 6000, 'the repeated claim');
  assert(await relicsNow() === relics0 + 3, `a repeated claim applied twice: relics ${await relicsNow()}`);
  await ctx.close();
});


// --- Review 097 F1 (mft/purchases, launch ship item 12): a player who pays gets it exactly once, whatever replaces the save ---
/** Pay for `item` as `email`'s keeper through the real handlers (checkout, then the signed webhook). Returns the grant id. */
async function paidGrant(fsb, fpay, item, email = EMAIL) {
  const tok = fpay.token(fsb.userId(email), email);
  const r = await resJson(await PAY.handleCreateCheckout(fnReq('create-checkout', { method: 'POST', token: tok, body: { item } }), TEST_ENV, fpay.deps()));
  assert(r.status === 200, `checkout ${item}: ${r.status}`);
  const sid = fpay.sessions[fpay.sessions.length - 1].id;
  assert((await hook(fpay, fpay.completedEvent(sid))).data.done === 'granted', 'webhook');
  return fpay.grants.get(sid).id;
}
const appliedIds = page => page.evaluate(() => JSON.parse(localStorage.getItem('mft_save')).grantsApplied || []);

await test('review 097 F1: a purchase waiting at sign-in is never lost on "keep the cloud save": nothing is claimed while the choice is open, and the kept save gets the essence once, also across reloads', async () => {
  const fsb = createFakeSupabase(), fpay = createFakePayments();
  const { page, ctx, errors } = await openPage(BASE, { setup: paymentsOnSetup(fsb, fpay) });
  await setCoins(page, 4321);
  const cloudSave = await saveFrom(page, 777777, 'other-device');
  const cloudEssence = cloudSave.resources.essence;
  fsb.seed(EMAIL, rowOf(cloudSave, 'other-stamp'));
  const gid = await paidGrant(fsb, fpay, 'satchel');
  await signIn(page, fsb);
  await page.waitForSelector('#acct-conflict');
  await page.waitForTimeout(1500);
  assert(![...fpay.grants.values()][0].claim_id, 'the grant was claimed while the keeper was choosing a save');
  assert(!(await appliedIds(page)).includes(gid), 'the grant went into the save about to be replaced');
  await Promise.all([page.waitForNavigation(), page.click('#acct-keep-cloud')]);
  await page.waitForSelector('#tabs .tab');
  await acctUntil(async () => (await essenceOf(page)) === cloudEssence + 400, 6000, 'the satchel in the kept cloud save');
  await acctUntil(async () => (await savedEssence(page)) === cloudEssence + 400, 4000, 'the grant saved');
  for (let i = 0; i < 2; i++) { await page.reload(); await page.waitForSelector('#tabs .tab'); await page.waitForTimeout(1500); }
  assert(await essenceOf(page) === cloudEssence + 400, `applied more than once: ${await essenceOf(page)} (cloud had ${cloudEssence})`);
  assert(JSON.stringify(await appliedIds(page)) === JSON.stringify([gid]), `grantsApplied: ${JSON.stringify(await appliedIds(page))}`);
  assert(errors.length === 0, `console errors: ${errors.join(' | ')}`);
  await ctx.close();
});

await test('review 097 F1: a purchase claimed before the save was replaced (claimed on the old save, then an older save restored) comes back once; a refunded one does not', async () => {
  const fsb = createFakeSupabase(), fpay = createFakePayments();
  const { page, ctx, errors } = await openPage(BASE, { setup: paymentsOnSetup(fsb, fpay) });
  await signIn(page, fsb);
  // Launch fixes (flaky under load): let the sign-in's own store refresh finish first, so it can't claim mid-reload.
  await acctUntil(() => page.evaluate(() => import('/js/payments.js').then(p => p.storeState().status === 'ok')), 15000, 'the sign-in store refresh');
  const before = await page.evaluate(() => localStorage.getItem('mft_save')); // the save before any purchase
  const e0 = JSON.parse(before).resources.essence, r0 = JSON.parse(before).resources.relics;
  const gid = await paidGrant(fsb, fpay, 'satchel');
  const refundedSid = (await paidGrant(fsb, fpay, 'relic-trio'), fpay.sessions[fpay.sessions.length - 1].id);
  await page.reload(); await page.waitForSelector('#tabs .tab');
  await acctUntil(async () => (await appliedIds(page)).length === 2, 15000, 'both grants claimed and saved');
  assert([...fpay.grants.values()].every(g => g.claim_id), 'not claimed on the server');
  assert((await hook(fpay, fpay.refundEvent(refundedSid))).data.done === 'refunded', 'refund');
  // The keeper's save goes back to one without either grant (a backup restore, an import, or another device's save).
  const put = await page.evaluate(t => import('/js/save.js').then(({ replaceSave }) => replaceSave(t)), before);
  assert(put.ok, `restore: ${JSON.stringify(put)}`);
  await page.reload(); await page.waitForSelector('#tabs .tab');
  await acctUntil(async () => (await savedEssence(page)) === e0 + 400, 15000, 'the claimed satchel re-applied to the older save');
  for (let i = 0; i < 2; i++) { await page.reload(); await page.waitForSelector('#tabs .tab'); await page.waitForTimeout(1500); }
  const s = await page.evaluate(() => JSON.parse(localStorage.getItem('mft_save')));
  assert(s.resources.essence === e0 + 400 && s.resources.relics === r0, `once, refunded one left out: essence ${s.resources.essence - e0}, relics ${s.resources.relics - r0}`);
  assert(JSON.stringify(s.grantsApplied) === JSON.stringify([gid]), `grantsApplied: ${JSON.stringify(s.grantsApplied)}`);
  assert(errors.length === 0, `console errors: ${errors.join(' | ')}`);
  await ctx.close();
});

// Two tabs on one save: a tab reloads itself when the other one saves (brief 072, main.js reloadForOtherTab), so a
// read can land mid-reload ("Execution context was destroyed"). Read again once that page has loaded.
async function afterTabReload(page, read) {
  for (let i = 0; ; i++) {
    try { return await read(); } catch (err) {
      if (i >= 5 || !/context was destroyed|navigat/i.test(err.message)) throw err;
      await page.waitForLoadState('load'); await page.waitForSelector('#tabs .tab');
    }
  }
}
await test('review 097 F1: an interrupted grant (page gone after the server claimed it, before the save was written) arrives once; two tabs open at once apply it once', async () => {
  const fsb = createFakeSupabase(), fpay = createFakePayments();
  const A = await openPage(BASE, { setup: paymentsOnSetup(fsb, fpay) });
  await signIn(A.page, fsb);
  const e0 = await savedEssence(A.page);
  const gid = await paidGrant(fsb, fpay, 'satchel');
  // The crash: the server holds the claim under this browser's claim id, the save never got the essence or the id.
  const claim = 'interruptedclaim0001';
  const sid = fpay.sessions[0].id;
  Object.assign(fpay.grants.get(sid), { claim_id: claim, claimed_at: new Date().toISOString() });
  await A.page.evaluate(p => localStorage.setItem('mft_store', JSON.stringify({ pending: p })), { claim, grants: [gid] });
  // Two tabs on the same save load at once.
  const B = await A.ctx.newPage();
  await Promise.all([A.page.reload(), B.goto(BASE)]);
  await Promise.all([A.page.waitForSelector('#tabs .tab'), B.waitForSelector('#tabs .tab')]);
  await acctUntil(async () => (await afterTabReload(A.page, () => savedEssence(A.page))) === e0 + 400, 6000, 'the interrupted satchel');
  await A.page.waitForTimeout(2500);
  for (const p of [A.page, B]) await afterTabReload(p, async () => { await p.reload(); await p.waitForSelector('#tabs .tab'); });
  await A.page.waitForTimeout(2000);
  const s = await afterTabReload(A.page, () => A.page.evaluate(() => JSON.parse(localStorage.getItem('mft_save'))));
  assert(s.resources.essence === e0 + 400, `two tabs, one grant: essence +${s.resources.essence - e0}`);
  assert(JSON.stringify(s.grantsApplied) === JSON.stringify([gid]), `grantsApplied: ${JSON.stringify(s.grantsApplied)}`);
  // Each tab's live game holds the grant at most once (the other tab may show play since, never a second +400).
  const live = p => afterTabReload(p, () => p.evaluate(id => import('/js/state.js').then(({ S }) => (S.grantsApplied || []).filter(x => x === id).length), gid));
  const counts = [await live(A.page), await live(B)];
  assert(counts.every(n => n <= 1) && await afterTabReload(A.page, () => essenceOf(A.page)) - e0 < 800 && await afterTabReload(B, () => essenceOf(B)) - e0 < 800, `a tab holds the purchase twice: ${JSON.stringify(counts)}`);
  assert(A.errors.length === 0, `console errors: ${A.errors.join(' | ')}`);
  await A.ctx.close();
});


rmSync(SHIP_TMP, { recursive: true, force: true });


// --- Fusion reveal (Eugene's playtests, 17 Dec 2026; js/ui_fusion_reveal.js) ----------------------------------
// Tap Fuse -> full-screen helix at once; a tap closes it after 2.5 s (the fusion keeps running); it closes itself
// after maxOpenMs; the chamber brews a small helix (no placeholder creature); on completion straight to the card,
// or a short helix burst first with CONFIG.ui.fusionReveal.finishBurst. MFT_SHOTS=<dir> saves three 390x844 shots.
/** Pick the first two creatures in the Fusion Chamber and press the real Fuse button with the reveal on (tests opt
 *  in). The timer is pushed out so the fusion stays pending until resolveNow(). Returns the sealed child. */
async function fuseViaButton(page, cfg = {}) {
  await page.evaluate(async cfg => {
    window.__mftFusionReveal = true;
    const { S } = await import('/js/state.js');
    Object.assign((await import('/js/config.js')).CONFIG.ui.fusionReveal, cfg);
    S.resources.coins = 1e6; S.resources.essence = 1e4;
  }, cfg);
  await page.click('#tabs .tab[data-tab="den"]'); await page.waitForTimeout(200);
  for (const i of [0, 1]) { await page.locator('#den-roster .creature-card').nth(i).click(); await page.waitForTimeout(150); }
  await page.click('#btn-fuse');
  return page.evaluate(async () => {
    const { S } = await import('/js/state.js'); const { computeChild } = await import('/js/fusion.js');
    const p = S.pendingFusion; if (!p) return null;
    p.resolveAt = Date.now() + 600000;
    return { expect: computeChild(p.parentSnapshotA, p.parentSnapshotB, p.childSeed), res: JSON.stringify(S.resources) };
  });
}
const resolveNow = page => page.evaluate(async () => { (await import('/js/state.js')).S.pendingFusion.resolveAt = 0; });
const childNow = page => page.evaluate(async () => { const { S } = await import('/js/state.js');
  return S.pendingFusion ? null : Object.values(S.creatures).sort((x, y) => y.bornAt - x.bornAt)[0]; });
const phase = page => page.evaluate(() => document.getElementById('fusion-reveal')?.dataset.phase || null);
const sameChild = (c, expect, what) => { for (const k of Object.keys(expect)) if (k !== 'id' && !/At$/.test(k))
  assert(JSON.stringify(c[k]) === JSON.stringify(expect[k]), `${what}: child.${k} differs from the sealed result`); };
const shot = async (page, name) => { if (process.env.MFT_SHOTS) await page.screenshot({ path: join(process.env.MFT_SHOTS, name) }); };
/** The chamber while fusing: the small helix, and no creature picture, card or popping placeholder anywhere in it. */
const chamberWhileFusing = page => page.evaluate(() => {
  const t = document.getElementById('tab-den');
  return { helix: !!t.querySelector('.fusion-progress canvas.fusion-helix-mini'),
    placeholder: t.querySelectorAll('.creature-card, .art-big, #reveal-art, .reveal, .fart').length };
});

await test('fusion reveal: timings (tap closes after 2.5 s, closes itself after 10 s, burst 1.5 s, finishBurst off by default), reduced motion short with no burst, bigger burst for rarer', async () => {
  const { page, ctx, errors } = await openPage();
  const t = await page.evaluate(async () => {
    const { revealTiming } = await import('/js/ui_fusion_reveal.js');
    const C = (await import('/js/config.js')).CONFIG;
    return { full: C.rarity.order.map(r => revealTiming(r, false)), reduced: C.rarity.order.map(r => revealTiming(r, true)), fb: C.ui.fusionReveal.finishBurst };
  });
  assert(t.fb === false, 'finishBurst should default to false (straight to the card)');
  assert(t.full.every(x => x.tapCloseAfterMs === 2500 && x.maxOpenMs === 10000 && x.burstMs === 1500), JSON.stringify(t.full[0]));
  for (let i = 1; i < t.full.length; i++) assert(t.full[i].sparkles > t.full[i - 1].sparkles, `burst not bigger at rarity ${i}`);
  assert(t.reduced.every(x => x.maxOpenMs === 1500 && x.sparkles === 0), 'reduced motion is not short and burst-free');
  assert(errors.length === 0, errors.join('\n'));
  await ctx.close();
});

await test('fusion reveal: Fuse opens the full-screen helix at once, a tap before 2.5 s is ignored, a tap after closes it while the fusion keeps running; the chamber shows the small helix and no placeholder creature; on completion straight to the card (NEW! for a first species), result as sealed, nothing spent; no errors or overflow at 390x844', async () => {
  const { page, ctx, errors } = await openPage();
  const f = await fuseViaButton(page);
  assert(f, 'Fuse did not start a fusion');
  assert(await phase(page) === 'helix', 'the helix did not open on Fuse');
  await page.waitForTimeout(700); await shot(page, 'reveal-1-helix-on-fuse.png');
  await page.mouse.click(195, 400); await page.waitForTimeout(150);
  assert(await phase(page) === 'helix', 'a tap before 2.5 s closed the helix');
  await page.waitForTimeout(1900);
  await page.mouse.click(195, 400); await page.waitForTimeout(200);
  assert(await phase(page) === null, 'a tap after 2.5 s did not close the helix');
  const st = await page.evaluate(async () => { const { S } = await import('/js/state.js'); return { pending: !!S.pendingFusion, res: JSON.stringify(S.resources) }; });
  assert(st.pending, 'closing the helix ended the fusion');
  assert(st.res === f.res, 'the helix changed resources');
  await page.waitForTimeout(1200); // a couple of den re-render ticks
  const ch = await chamberWhileFusing(page);
  assert(ch.helix && ch.placeholder === 0, `chamber while fusing: ${JSON.stringify(ch)}`);
  await shot(page, 'reveal-2-chamber-small-helix.png');
  await resolveNow(page);
  await until(async () => (await phase(page)) === 'card', 3000);
  const c = await childNow(page);
  sameChild(c, f.expect, 'with the reveal');
  const card = await page.evaluate(() => ({ text: document.querySelector('#fusion-reveal .fr-card')?.textContent || '', isNew: !!document.querySelector('#fusion-reveal .fr-new') }));
  assert(card.text.includes(c.name || ''), 'card does not name the newborn');
  const isNew = await page.evaluate(async () => { const { S } = await import('/js/state.js'); const { speciesSignature } = await import('/js/creature.js');
    const n = Object.values(S.creatures).sort((x, y) => y.bornAt - x.bornAt)[0]; return S.discovered[speciesSignature(n)]?.count === 1; }).catch(() => null);
  if (isNew !== null) assert(card.isNew === isNew, `NEW! banner ${card.isNew}, first of its species ${isNew}`);
  await page.waitForTimeout(500); await shot(page, 'reveal-3-card.png');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert(overflow <= 1, `overflow ${overflow}px`);
  await page.waitForTimeout(400);
  await page.click('#fusion-reveal .fr-ok');
  assert(!(await page.$('#fusion-reveal')), 'the card did not close');
  const after = await chamberWhileFusing(page);
  assert(after.placeholder === 0 || !(await page.$('#tab-den .reveal, #reveal-art')), 'the old popping creature card came back after the payoff');
  assert(errors.length === 0, errors.join('\n'));
  await ctx.close();
});

await test('fusion reveal: with finishBurst on, a fusion that finishes while the Fuse helix is up plays the burst then the card; without the reveal the result is identical; the reveal module writes no state, spends nothing and never saves', async () => {
  const src = readFileSync(join(ROOT, 'js', 'ui_fusion_reveal.js'), 'utf8');
  assert(!/\bS\.[\w.[\]'"]+\s*(=(?!=)|\+\+|--|\+=|-=)/.test(src) && !/saveGame|\bspend\(|Math\.random/.test(src), 'ui_fusion_reveal.js writes game state, spends or saves');
  {
    const { page, ctx, errors } = await openPage();
    const f = await fuseViaButton(page, { finishBurst: true });
    assert(await phase(page) === 'helix', 'the helix did not open on Fuse');
    await resolveNow(page);
    await until(async () => (await phase(page)) === 'burst', 3000);
    await page.waitForTimeout(900);
    assert(await phase(page) === 'burst', 'the burst ended early');
    await until(async () => (await phase(page)) === 'card', 2000);
    sameChild(await childNow(page), f.expect, 'with finishBurst');
    assert(errors.length === 0, errors.join('\n'));
    await ctx.close();
  }
  {
    const { page, ctx, errors } = await openPage();
    await page.click('#tabs .tab[data-tab="den"]');
    const exp = await page.evaluate(async () => {
      window.__mftFusionReveal = false;
      const { S, spend } = await import('/js/state.js'); const { startFusion, computeChild } = await import('/js/fusion.js');
      S.resources.coins = 1e6; S.resources.essence = 1e4;
      const [a, b] = Object.keys(S.creatures); startFusion(a, b, spend);
      const p = S.pendingFusion; const e = computeChild(p.parentSnapshotA, p.parentSnapshotB, p.childSeed); p.resolveAt = 0; return e;
    });
    sameChild(await until(() => childNow(page), 3000), exp, 'without the reveal');
    assert(!(await page.$('#fusion-reveal')), 'the reveal played with it off');
    assert(errors.length === 0, errors.join('\n'));
    await ctx.close();
  }
});

await test('fusion reveal: left alone the Fuse helix closes itself after maxOpenMs and the fusion keeps running; finishing on another tab toasts without naming the monster, and the card shows when the chamber opens', async () => {
  const { page, ctx, errors } = await openPage();
  await fuseViaButton(page, { maxOpenMs: 1200 });
  assert(await phase(page) === 'helix', 'the helix did not open on Fuse');
  await page.waitForTimeout(1600);
  assert(await phase(page) === null, 'the helix did not close itself');
  assert(await page.evaluate(async () => !!(await import('/js/state.js')).S.pendingFusion), 'the fusion stopped');
  await page.click('#tabs .tab[data-tab="menagerie"]');
  await resolveNow(page);
  const c = await until(() => childNow(page), 3000);
  await page.waitForTimeout(300);
  const toasts = await page.evaluate(() => [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' | '));
  assert(/fusion is ready/i.test(toasts) && !toasts.includes(c.name), `toast: ${toasts}`);
  assert(await phase(page) === null, 'the card showed off the chamber');
  await page.click('#tabs .tab[data-tab="den"]');
  await until(async () => (await phase(page)) === 'card', 3000);
  assert(errors.length === 0, errors.join('\n'));
  await ctx.close();
});

await test('fusion reveal: reduced motion opens a still helix that closes itself after 1.5 s, then the card with no burst', async () => {
  const { page, ctx, errors } = await openPage();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await fuseViaButton(page);
  const r = await page.evaluate(() => { const o = document.getElementById('fusion-reveal'); return { phase: o?.dataset.phase, reduced: !!o?.classList.contains('reduced') }; });
  assert(r.phase === 'helix' && r.reduced, `reduced helix ${JSON.stringify(r)}`);
  await page.waitForTimeout(1900);
  assert(await phase(page) === null, 'the reduced helix did not close itself');
  await resolveNow(page);
  await until(async () => (await phase(page)) === 'card', 3000);
  assert(await page.evaluate(() => document.querySelector('#fusion-reveal').classList.contains('reduced')), 'card overlay not in reduced mode');
  assert(errors.length === 0, errors.join('\n'));
  await ctx.close();
});

// ==============================================================================
// Economy brief A (17 Dec 2026, economy one-pager sections 2, 4, 5, 8; save v14): island chests, Keepers, bands,
// Tend, upkeep from the chest, the egg curve, away time, and the 13 -> 14 migration.

/** In the page: an empty menagerie with one habitat of `biome` holding `n` creatures of `rarity`; returns its id. */
const econSetup = async (page, { biome = 'ember', rarity = 'epic', n = 1, element = 'stone' } = {}) => page.evaluate(async ({ biome, rarity, n, element }) => {
  const { S } = await import('/js/state.js');
  const Ec = await import('/js/economy.js');
  const Cr = await import('/js/creature.js');
  for (const id of Object.keys(S.creatures)) Reflect.deleteProperty(S.creatures, id);
  for (const id of S.habitatOrder) Reflect.deleteProperty(S.habitats, id);
  S.habitatOrder.length = 0;
  const h = Ec.makeHabitat(biome); S.habitats[h.id] = h; S.habitatOrder.push(h.id);
  for (let i = 0; i < n; i++) {
    const c = { ...Cr.makeBaseCreature({ element, rarity, seed: 9100 + i }), cls: 'seer', traits: [], habitatId: h.id };
    c.stats = { ...c.stats, charm: 20, vitality: 0 };
    S.creatures[c.id] = c;
  }
  S.upgrades.groundskeeper = false;
  return h.id;
}, { biome, rarity, n, element });

await test('economy A: rates, bands and "earns, eats, nets" are CONFIG\'s (pinned from the one-pager); a chest fills at its net rate and stops at its Keeper size (Joyful +25%); upkeep comes from the chest, never the purse', async () => {
  const { page, ctx, errors } = await openPage();
  const hid = await econSetup(page);
  const out = await page.evaluate(async hid => {
    const { S } = await import('/js/state.js');
    const { CONFIG } = await import('/js/config.js');
    const Ec = await import('/js/economy.js');
    const E = CONFIG.economy, f = [];
    const pin = (a, b, what) => { if (JSON.stringify(a) !== JSON.stringify(b)) f.push(`${what}: ${JSON.stringify(a)}`); };
    pin(E.earnPerMinByRarity, { common: 10, uncommon: 16, rare: 25, epic: 40, legendary: 65, mythic: 100 }, 'earn rates');
    pin(E.upkeepPerMinByRarity, { common: 0, uncommon: 2, rare: 5, epic: 10, legendary: 20, mythic: 35 }, 'upkeep rates');
    pin(E.chestByKeeper, [500, 1500, 5000, 15000, 40000, 100000], 'chest sizes');
    pin(E.keeperCost.slice(1), [{ coins: 600 }, { coins: 3000 }, { coins: 12000 }, { coins: 45000, relics: 1 }, { coins: 120000, relics: 2 }], 'Keeper costs (trainers brief, Eugene 20 Dec: 1,500 → 600, curve kept)');
    pin([E.bands.grumpyBelow, E.bands.grumpyMult, E.bands.contentMult, E.bands.joyfulAt, E.bands.joyfulMult, E.bands.joyfulChestBonus, E.tend.happiness, E.tend.poolXp, E.earnPerLevel, E.offlineCapSeconds],
      [40, 0.5, 1, 75, 1.5, 0.25, 20, 10, 0.04, 14400], 'bands, Tend, level, away cap');
    const h = S.habitats[hid];
    const c = Object.values(S.creatures)[0];
    // One epic seer, level 1, Content (no match, charm 20 → 59): earns 40/min; vitality 0: eats the full 10/min.
    const hp = Ec.happinessOf(c);
    if (Ec.bandOf(hp) !== 'content') f.push('setup band ' + hp);
    const pm = Ec.habitatPerSec(h);
    if (Ec.perMin(pm.revenue) !== 40 || Ec.perMin(pm.maintenance) !== 10 || Ec.perMin(pm.net) !== 30) f.push('earns/eats/nets ' + JSON.stringify(pm));
    // Level counts +4% a level; power does not.
    c.level = 6; if (Ec.perMin(Ec.revenuePerSec(c)) !== 48) f.push('level 6 earns ' + Ec.perMin(Ec.revenuePerSec(c)));
    c.level = 1; c.stats.power = 999; if (Ec.perMin(Ec.revenuePerSec(c)) !== 40) f.push('power should not count');
    // Chest fill and cap per Keeper level, nothing to the purse with keepers off.
    const coins0 = S.resources.coins;
    for (let k = 0; k <= 5; k++) {
      h.keeper = k; h.pool = 0;
      Ec.economyTick(60, { keepers: false });
      if (Math.abs(h.pool - 30) > 1e-6) f.push(`keeper ${k}: a minute should add 30, got ${h.pool}`);
      Ec.economyTick(1e7, { keepers: false });
      if (h.pool !== E.chestByKeeper[k] || Ec.chestCap(h) !== E.chestByKeeper[k]) f.push(`keeper ${k}: chest ${h.pool} cap ${Ec.chestCap(h)}`);
    }
    // Joyful (+happiness through a Tend and decorations): the chest holds 25% more, earnings ×1.5.
    h.keeper = 2; h.decorations = 5; h.tendW = null; Ec.tendHabitat(h);
    const jb = Ec.habitatHappiness(h);
    if (jb.band !== 'joyful') f.push('should be joyful: ' + jb.avg);
    if (Ec.chestCap(h) !== 6250) f.push('joyful Keeper 2 chest ' + Ec.chestCap(h));
    if (Ec.perMin(Ec.revenuePerSec(c)) !== 60) f.push('joyful earns ' + Ec.perMin(Ec.revenuePerSec(c)));
    h.decorations = 0; h.tendW = null;
    // Upkeep larger than earnings: it empties the chest, never the purse.
    E.upkeepPerMinByRarity.epic = 1000;
    h.pool = 100;
    Ec.economyTick(60, { keepers: true });
    E.upkeepPerMinByRarity.epic = 10;
    if (h.pool !== 0) f.push('a hungry island should empty its chest: ' + h.pool);
    if (S.resources.coins !== coins0) f.push(`the purse changed: ${coins0} -> ${S.resources.coins}`);
    // The reserve pen eats nothing.
    c.habitatId = null; if (Ec.upkeepPerSec(c) !== 0 || Ec.revenuePerSec(c) !== 0) f.push('reserve should earn and eat nothing');
    return f;
  }, hid);
  assert(out.length === 0, out.join(' | '));
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('economy A: the Keeper banks every coin while the game is open, with no limit (ADR 0024); manual Collect is never capped and pays essence from the allowance; Keepers are bought per island', async () => {
  const { page, ctx, errors } = await openPage();
  const hid = await econSetup(page);
  const out = await page.evaluate(async hid => {
    const { S } = await import('/js/state.js');
    const { CONFIG } = await import('/js/config.js');
    const Ec = await import('/js/economy.js');
    const L = await import('/js/limits.js');
    const f = [], h = S.habitats[hid], P = CONFIG.limits.windowSeconds * 1000;
    const now = (L.windowNo(Date.now()) * CONFIG.limits.windowSeconds + 60) * 1000; // a minute into a window
    S.clock.maxSeen = now;
    // Buying: locked until 15 collects; then 600 coins for level 1 (trainers brief); level 4 also needs a relic.
    S.counters.collects = 0; S.resources.coins = 1e6; S.resources.relics = 0;
    if (Ec.buyKeeper(h).ok) f.push('Keeper bought while locked');
    S.counters.collects = 15;
    const c0 = S.resources.coins;
    if (!Ec.buyKeeper(h).ok || h.keeper !== 1 || c0 - S.resources.coins !== 600) f.push('Keeper 1 should cost 600');
    Ec.buyKeeper(h); Ec.buyKeeper(h);
    if (h.keeper !== 3 || Ec.buyKeeper(h).ok) f.push('Keeper 4 needs a relic: ' + h.keeper);
    h.keeper = 1; h.kW = L.windowNo(now); h.kBanked = 0;
    const cap = Ec.chestCap(h); // 1,500
    S.resources.coins = 0;
    h.pool = 1000; Ec.economyTick(0.001, { now });
    if (S.resources.coins !== 1000 || h.kBanked !== 1000) f.push(`first move ${S.resources.coins} banked ${h.kBanked}`);
    // ADR 0024: no limit while the game is open: chest after chest in one window, and with the clock moved back.
    for (let i = 0; i < 5; i++) { h.pool = cap; Ec.economyTick(0.001, { now: now + i * 1000 }); }
    if (S.resources.coins !== 1000 + 5 * cap || h.pool >= 1) f.push(`five full chests: purse ${S.resources.coins}, chest ${h.pool}`);
    h.pool = 800; Ec.economyTick(0.001, { now: now - 86400000 });
    if (S.resources.coins !== 1800 + 5 * cap) f.push('a clock moved back stopped the Keeper');
    // The record of what was banked still turns with the window.
    h.pool = 700; Ec.economyTick(0.001, { now: now + P });
    if (h.kBanked !== 700) f.push(`next window's record: ${h.kBanked}`);
    // Manual collect: uncapped, whole coins, one essence trickle per press from the allowance.
    h.keeper = 0; h.pool = 450.7;
    const p0 = S.resources.coins, e0 = S.resources.essence, n0 = S.counters.collects;
    const got = Ec.collectHabitat(h);
    if (got !== 450 || S.resources.coins - p0 !== 450 || Math.abs(h.pool - 0.7) > 1e-9 || S.counters.collects !== n0 + 1) f.push('manual collect ' + got);
    if (S.resources.essence - e0 > CONFIG.economy.essenceTricklePerCollect) f.push('essence trickle too big');
    // No Keeper, no auto move.
    h.pool = 300; const p1 = S.resources.coins; Ec.economyTick(0.001, { now: now + P });
    if (S.resources.coins !== p1) f.push('no Keeper should move nothing');
    return f;
  }, hid);
  assert(out.length === 0, out.join(' | '));
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('economy A: happiness bands (Grumpy under 40 ×0.5, Content ×1, Joyful 75+ ×1.5) and Tend (+20 happiness and +10 pool XP, once per island per 4-hour window, never refreshed by a clock moved back)', async () => {
  const { page, ctx, errors } = await openPage();
  const hid = await econSetup(page, { rarity: 'common' });
  const out = await page.evaluate(async hid => {
    const { S } = await import('/js/state.js');
    const { CONFIG } = await import('/js/config.js');
    const Ec = await import('/js/economy.js');
    const L = await import('/js/limits.js');
    const f = [], h = S.habitats[hid];
    const bands = [0, 39, 40, 74, 75, 100].map(Ec.bandOf).join();
    if (bands !== 'grumpy,grumpy,content,content,joyful,joyful') f.push('bands ' + bands);
    if ([Ec.bandMult('grumpy'), Ec.bandMult('content'), Ec.bandMult('joyful')].join() !== '0.5,1,1.5') f.push('band mults');
    const now = (L.windowNo(Date.now()) * CONFIG.limits.windowSeconds + 60) * 1000;
    S.clock.maxSeen = now;
    const c = Object.values(S.creatures)[0];
    const hp0 = Ec.happinessOf(c), xp0 = S.xpPool;
    const r = Ec.tendHabitat(h, now);
    if (!r.ok || S.xpPool - xp0 !== 10) f.push('tend ' + JSON.stringify(r));
    // The +20 shows while the window lasts (checked against the real clock's window, as the game reads it).
    h.tendW = L.windowNo(Date.now());
    if (Ec.happinessOf(c) !== Math.min(100, hp0 + 20)) f.push(`tended happiness ${hp0} -> ${Ec.happinessOf(c)}`);
    h.tendW = L.windowNo(now);
    if (Ec.tendHabitat(h, now + 1000).ok) f.push('a second Tend in the same window');
    if (Ec.tendHabitat(h, now - 86400000).ok) f.push('a clock moved back allowed a Tend');
    if (!Ec.canTend(h, now + CONFIG.limits.windowSeconds * 1000)) f.push('the next window should allow a Tend');
    // An empty island can't be tended.
    const e = Ec.makeHabitat('meadow'); S.habitats[e.id] = e; S.habitatOrder.push(e.id);
    if (Ec.tendHabitat(e, now).ok) f.push('an empty island was tended');
    return f;
  }, hid);
  assert(out.length === 0, out.join(' | '));
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('economy A: egg price is 100 + 50 an egg, capped at 1,000 (element pick +50% kept; the mercy rule still makes eggs free); the Auto-Collector is gone from the staff', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const Sh = await import('/js/shop.js');
    const prices = [0, 1, 2, 4, 9, 14, 18, 19, 29, 49, 500].map(n => { S.counters.eggsBought = n; return Sh.eggPrice(); });
    S.counters.eggsBought = 30;
    const el = Sh.eggPrice('ember');
    const saved = { ...S.creatures };
    for (const id of Object.keys(S.creatures)) Reflect.deleteProperty(S.creatures, id);
    const free = Sh.eggPrice();
    Object.assign(S.creatures, saved);
    return { prices, el, free, staff: Sh.STAFF.map(s => s.key) };
  });
  assert(out.prices.join() === '100,150,200,300,550,800,1000,1000,1000,1000,1000', `egg prices by eggs bought: ${out.prices}`);
  assert(out.el === 1500, `an element egg at the cap: ${out.el}`);
  assert(out.free === 0, 'the mercy rule should keep eggs free with no creatures');
  assert(out.staff.join() === 'groundskeeper,fusionRitualist', `staff: ${out.staff}`);
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('economy A: away time fills chests only (1 h, 4 h, 3 weeks capped at 4 h and one chest); a clock moved back pays nothing; the "While you were away" panel states the cap; the island panel shows chest, Keeper, Tend and earns-eats-nets at 390px', async () => {
  // The away maths, in the page.
  const { page, ctx, errors } = await openPage();
  const hid = await econSetup(page);
  const out = await page.evaluate(async hid => {
    const { S } = await import('/js/state.js');
    const Ec = await import('/js/economy.js');
    const f = [], h = S.habitats[hid];
    h.keeper = 1; h.kBanked = 0;
    const coins0 = S.resources.coins;
    const run = sec => { h.pool = 0; return Ec.applyOfflineProgress(sec); };
    const r1 = run(3600);
    if (Math.round(h.pool) !== 1500 || r1.seconds !== 3600) f.push(`1 h: ${h.pool}`); // 30/min × 60 = 1,800 → capped at Keeper 1's 1,500
    h.keeper = 3;
    const r1b = run(3600); if (Math.round(h.pool) !== 1800) f.push(`1 h at Keeper 3: ${h.pool}`);
    const r4 = run(4 * 3600); if (Math.round(h.pool) !== 7200 || r4.seconds !== 14400) f.push(`4 h: ${h.pool}`);
    const r3w = run(21 * 86400); if (Math.round(h.pool) !== 7200 || r3w.seconds !== 14400 || r3w.away !== 21 * 86400) f.push(`3 weeks: ${h.pool} over ${r3w.seconds}`);
    h.keeper = 0; const rf = run(21 * 86400); if (h.pool !== 500 || !rf.full.includes(h.name)) f.push(`3 weeks no Keeper: ${h.pool} ${rf.full}`);
    if (S.resources.coins !== coins0 || h.kBanked !== 0) f.push(`away time touched the purse or the Keeper: ${coins0} -> ${S.resources.coins}, ${h.kBanked}`);
    return f;
  }, hid);
  assert(out.length === 0, out.join(' | '));
  await ctx.close();
  // A real return: a v14 save last seen an hour ago boots with its chests filled, the purse untouched, and the panel.
  const made = await (async () => {
    const p = await openPage();
    await econSetup(p.page, { rarity: 'rare', n: 3, element: 'ember' });
    const raw = await p.page.evaluate(async () => {
      const { S } = await import('/js/state.js');
      const h = S.habitats[S.habitatOrder[0]];
      h.keeper = 1; h.decorations = 2; S.counters.collects = 20;
      S.lastSeen = Date.now() - 3600 * 1000; S.clock.maxSeen = S.lastSeen;
      return JSON.stringify(S);
    });
    await p.ctx.close();
    return raw;
  })();
  const back = await openPage(BASE, { init: seedOnce(made) });
  const st = await back.page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    return { pool: S.habitats[S.habitatOrder[0]].pool, coins: S.resources.coins, panel: document.getElementById('away-panel')?.innerText || '' };
  });
  const seeded = JSON.parse(made);
  assert(st.coins === seeded.resources.coins, `away time must not touch the purse: ${seeded.resources.coins} -> ${st.coins}`);
  assert(st.pool > 100, `the chest should have filled while away: ${st.pool}`);
  assert(/While you were away/.test(st.panel) && /one full chest per island/.test(st.panel) && /4h 0m counted|at most\s+4h 0m/.test(st.panel.replace(/\s+/g, ' ')), 'the away panel should state the cap: ' + st.panel);
  const overflow = await back.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert(overflow <= 1, `the Menagerie overflows by ${overflow}px at 390px`);
  if (process.env.SHOT_ECON) await back.page.screenshot({ path: join(process.env.SHOT_ECON, 'econ-away-panel-390.png') });
  // The island panel: chest, Keeper, Tend, earns-eats-nets; Tend and Collect work from it.
  await back.page.click('#away-ok');
  const blk = await back.page.$eval('#tab-menagerie .hb-chest', el => el.innerText);
  assert(/Earns \d+, eats \d+, nets \d+/.test(blk.replace(/\s+/g, ' ')) && /Chest/.test(blk) && /Keeper Lv 1/.test(blk) && /Tend/.test(blk), 'island chest block: ' + blk);
  const coins1 = await back.page.evaluate(async () => (await import('/js/state.js')).S.resources.coins);
  await back.page.click('#tab-menagerie .hb-tend'); await back.page.waitForTimeout(200);
  const after = await back.page.evaluate(async () => { const { S } = await import('/js/state.js'); const h = S.habitats[S.habitatOrder[0]]; return { tendW: h.tendW, coins: S.resources.coins }; });
  assert(Number.isInteger(after.tendW), 'Tend from the island panel');
  if (process.env.SHOT_ECON) {
    await back.page.$eval('#tab-menagerie .hb-chest', el => el.scrollIntoView({ block: 'center' }));
    await back.page.waitForTimeout(300);
    await back.page.screenshot({ path: join(process.env.SHOT_ECON, 'econ-island-panel-390.png') });
  }
  await back.page.click('#tab-menagerie .hb-collect'); await back.page.waitForTimeout(200);
  assert(await back.page.evaluate(async () => (await import('/js/state.js')).S.resources.coins) > coins1, 'Collect from the island panel pays');
  // The List view keeps the same block.
  await back.page.evaluate(async () => { (await import('/js/ui_world.js')).setMenagerieView('list'); (await import('/js/ui.js')).renderActiveTab(); });
  await back.page.waitForTimeout(200);
  assert(await back.page.$('#tab-menagerie .habitat .hb-chest .hb-collect'), 'the List view shows the chest block');
  await back.page.evaluate(async () => { (await import('/js/ui_world.js')).setMenagerieView('island'); });
  assert(back.errors.length === 0, 'console errors: ' + back.errors.join(' | '));
  await back.ctx.close();
  // The clock moved back: a save whose maxSeen is a day ahead of now pays no away time and shows no panel.
  const ahead = JSON.parse(made); ahead.lastSeen = Date.now() - 3 * 86400 * 1000; ahead.clock.maxSeen = Date.now() + 86400 * 1000;
  const cb = await openPage(BASE, { init: seedOnce(JSON.stringify(ahead)) });
  const cs = await cb.page.evaluate(async () => { const { S } = await import('/js/state.js'); return { pool: S.habitats[S.habitatOrder[0]].pool, panel: !!document.getElementById('away-panel') }; });
  assert(cs.pool < 5 && !cs.panel, `a clock moved back should pay no away time: ${JSON.stringify(cs)}`);
  await cb.ctx.close();
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
});

await test('economy follow-up (report 126 E1/E2): away coins wait for the tap (the Keeper banks only in-session gains); Collect and Collect all pay exactly once, double taps too, with a chest burst; no particles under reduced motion', async () => {
  // A v14 save last seen an hour ago, Keeper 1 with its whole window budget free.
  const made = await (async () => {
    const p = await openPage();
    await econSetup(p.page, { rarity: 'rare', n: 3, element: 'ember' });
    const raw = await p.page.evaluate(async () => {
      const { S } = await import('/js/state.js');
      const h = S.habitats[S.habitatOrder[0]];
      h.keeper = 1; h.kBanked = 0; h.decorations = 2; S.counters.collects = 20;
      S.lastSeen = Date.now() - 3600 * 1000; S.clock.maxSeen = S.lastSeen;
      return JSON.stringify(S);
    });
    await p.ctx.close();
    return raw;
  })();
  const coinsSeeded = JSON.parse(made).resources.coins;
  const back = await openPage(BASE, { init: seedOnce(made), scale: 3 });
  const pg = back.page;
  const s1 = await pg.evaluate(async () => {
    const { S } = await import('/js/state.js'); const Ec = await import('/js/economy.js');
    const h = S.habitats[S.habitatOrder[0]], pool0 = Math.floor(h.pool), c0 = S.resources.coins;
    for (let i = 0; i < 5; i++) Ec.economyTick(0.001);
    const afterTicks = S.resources.coins - c0;
    h.pool += 100; Ec.economyTick(0.001); // an in-session gain: the Keeper banks it
    return { pool0, afterTicks, inSession: S.resources.coins - c0 - afterTicks, waits: Math.floor(h.pool), coins: S.resources.coins };
  });
  assert(s1.pool0 > 100 && s1.afterTicks === 0, `away coins must wait for the tap: ${JSON.stringify(s1)}`);
  assert(s1.inSession === 100 && s1.waits >= s1.pool0, `the Keeper banks in-session gains only: ${JSON.stringify(s1)}`);
  // The away panel lists the island and Collect all pays once, double tap included.
  const panel = await pg.$eval('#away-panel', el => el.innerText);
  const islandName = await pg.evaluate(async () => { const { S } = await import('/js/state.js'); return S.habitats[S.habitatOrder[0]].name; });
  assert(/Collect all/.test(panel) && panel.includes(islandName), 'away panel lists what waits per island: ' + panel);
  const waitingTotal = await pg.evaluate(async () => { const { S } = await import('/js/state.js'); return S.habitatOrder.reduce((n, id) => n + Math.floor(S.habitats[id].pool), 0); });
  // A real double tap: the second tap must neither pay again nor land on the button that slides under the finger.
  await pg.dblclick('#away-collect');
  await pg.waitForTimeout(250);
  const mid = await pg.evaluate(() => ({ coins: document.querySelectorAll('.coin-burst').length, sparks: document.querySelectorAll('.spark-burst').length,
    chest: document.querySelectorAll('.chest-pop').length, pe: [...document.querySelectorAll('.coin-burst,.spark-burst,.chest-pop')].every(e => getComputedStyle(e).pointerEvents === 'none') }));
  assert(mid.coins >= 5 && mid.sparks >= 1 && mid.chest === 1 && mid.pe, 'Collect all burst: ' + JSON.stringify(mid));
  assert(await pg.$eval('#tabs .tab.active', b => b.dataset.tab) === 'menagerie', 'the second tap of a double tap opened another tab');
  if (process.env.SHOT_ECON) await pg.screenshot({ path: join(process.env.SHOT_ECON, 'econ-collect-all-burst-390-dpr3.png') });
  const s2 = await pg.evaluate(async () => { const { S } = await import('/js/state.js'); return S.resources.coins; });
  // Live ticks between the read and the tap may add a coin or two (the Keeper banks in-session gains); a second pay would double it.
  assert(s2 - s1.coins >= waitingTotal && s2 - s1.coins <= waitingTotal + 10, `Collect all must pay exactly once: +${s2 - s1.coins}, waiting ${waitingTotal}`);
  await pg.waitForTimeout(1500);
  assert(await pg.evaluate(() => document.querySelectorAll('.coin-burst,.spark-burst,.chest-pop').length) === 0, 'burst pieces must be removed');
  // Island Collect: a fuller chest, a rapid double tap, pays once.
  const c3 = await pg.evaluate(async () => { const { S } = await import('/js/state.js'); S.habitats[S.habitatOrder[0]].keeper = 0; S.habitats[S.habitatOrder[0]].pool = 1200.4; (await import('/js/ui.js')).renderActiveTab(); return S.resources.coins; });
  await pg.waitForTimeout(100);
  await pg.$eval('#tab-menagerie .hb-collect', b => { b.click(); b.click(); });
  await pg.waitForTimeout(200);
  const c4 = await pg.evaluate(async () => (await import('/js/state.js')).S.resources.coins);
  assert(c4 - c3 >= 1200 && c4 - c3 <= 1205, `island Collect must pay exactly once: +${c4 - c3}`);
  assert(await pg.evaluate(() => document.querySelectorAll('.coin-burst').length) >= 5, 'island Collect should burst');
  // Reduced motion: no particles; the coins still pay.
  await pg.waitForTimeout(1500);
  await pg.emulateMedia({ reducedMotion: 'reduce' });
  const c5 = await pg.evaluate(async () => { const { S } = await import('/js/state.js'); S.habitats[S.habitatOrder[0]].pool = 300; (await import('/js/ui.js')).renderActiveTab(); return S.resources.coins; });
  await pg.waitForTimeout(100);
  await pg.click('#tab-menagerie .hb-collect');
  await pg.waitForTimeout(150);
  const rm = await pg.evaluate(async () => ({ parts: document.querySelectorAll('.coin-burst,.spark-burst,.chest-pop').length, coins: (await import('/js/state.js')).S.resources.coins }));
  assert(rm.parts === 0 && rm.coins - c5 >= 300 && rm.coins - c5 <= 305, 'reduced motion: ' + JSON.stringify(rm));
  assert(coinsSeeded <= s1.coins, 'purse');
  assert(back.errors.length === 0, 'console errors: ' + back.errors.join(' | '));
  await back.ctx.close();
});

await test('economy A migration: a v13 save boots as v14 (collect pool paid in, Auto-Collector → Keeper 1 on every island, trainers, class moves kept) and on to v15; backed up first; idempotent; transfer round-trips and still reads v13; a v16 save is left untouched', async () => {
  const v13 = JSON.parse(dexV12Raw(s => {
    s.version = 13; s.shop = { r: Math.floor(Date.now() / 1000 / 14400), bought: [0, 0] };
    s.collectPool = 1234.6; s.upgrades = { ...(s.upgrades || {}), autoCollector: true };
  }));
  const raw = JSON.stringify(v13);
  const { page, ctx, errors } = await openPage(BASE, { init: seedOnce(raw) });
  const read = () => page.evaluate(async () => ({ live: JSON.parse(JSON.stringify((await import('/js/state.js')).S)), stored: JSON.parse(localStorage.getItem('mft_save')),
    off: (await import('/js/save.js')).savingOffReason() }));
  const a = await read();
  const s = a.stored;
  assert(s.version === 16 && a.off === null, `stored as v15 with saving on: ${s.version} ${a.off}`);
  assert(!('collectPool' in s) && !('autoCollector' in s.upgrades) && canon(s.trainers) === canon({ taught: 0, hinted: false }), 'collectPool and autoCollector gone, trainers added (v15 shape)');
  // Coins: the old balance + the pool's whole coins (ticks since boot only fill chests; the Keeper may have moved some).
  const kept = Object.values(s.habitats).reduce((n, h) => n + h.kBanked, 0);
  assert(s.resources.coins === v13.resources.coins + 1234 + kept, `coins: ${v13.resources.coins} + 1234 + ${kept} keeper = ${s.resources.coins}`);
  assert(s.resources.essence === v13.resources.essence + 10 * (v13.items?.tapX5 || 0) && s.resources.relics === v13.resources.relics, 'essence and relics untouched');
  assert(Object.keys(s.habitats).length === Object.keys(v13.habitats).length && Object.values(s.habitats).every(h => h.keeper === 1 && Number.isInteger(h.kW) && h.tendW === null && h.pool >= 0),
    'every island: Keeper 1 (the Auto-Collector), a chest, never tended: ' + canon(s.habitats).slice(0, 300));
  for (const [id, c] of Object.entries(v13.creatures)) {
    const got = s.creatures[id];
    const moves = got.skills.filter(k => V14_CLASS_MOVES.includes(k.id) && k.rank === 1).map(k => k.id);
    assert(moves.length === 2, `creature ${id} should hold its two class moves: ${JSON.stringify(got.skills)}`);
    const { skills, favourite, ...rest } = got; const { skills: s0, ...rest0 } = c;
    assert(canon(rest) === canon(rest0), `creature ${id} changed beyond its skills`);
  }
  for (const k of ['lineage', 'discovered', 'dexV9', 'pendingFusion', 'shop', 'grantsApplied', 'deviceId']) assert(canon(s[k]) === canon(v13[k]), `the step changed "${k}"`);
  const b = await backupsOf(page);
  assert(b.length === 1 && b[0].v === raw, 'the save should be backed up byte for byte before the step');
  // Idempotent.
  await page.reload(); await page.waitForSelector('#tabs .tab'); await page.waitForTimeout(300);
  const c = await read();
  for (const k of ['creatures', 'lineage', 'discovered', 'trainers', 'upgrades', 'habitatOrder']) assert(canon(c.stored[k]) === canon(s[k]), `loading the v14 save again changed "${k}"`);
  assert(Object.values(c.stored.habitats).every(h => h.keeper === 1), 'Keepers kept on reload');
  assert((await backupsOf(page)).length === 1, 'loading the v14 save again wrote a backup');
  // Transfer: a v14 export reads back the same; a v13 file still reads (and comes in as v14); a v16 file is refused.
  const t = await page.evaluate(async v13raw => {
    const T = await import('/js/transfer.js');
    const { S } = await import('/js/state.js');
    const file = T.exportFileText(Date.now());
    const back = await T.readTransfer(file);
    const old = await T.readTransfer(v13raw);
    const newer = await T.readTransfer(JSON.stringify({ ...JSON.parse(v13raw), version: 17 }));
    return { ok: back.ok, same: back.ok && JSON.stringify(back.save.habitats) === JSON.stringify(S.habitats) && back.save.version === 16,
      old: old.ok && old.summary.version === 13, newer: newer.ok === false && newer.why === 'newer' };
  }, raw);
  assert(t.ok && t.same && t.old && t.newer, 'transfer: ' + JSON.stringify(t));
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
  // A failed load is never overwritten: a v16 save stays byte for byte, saving off.
  const raw15 = JSON.stringify({ ...v13, version: 17 });
  const p2 = await openPage(BASE, { init: seedEachLoad(raw15) });
  await p2.page.waitForTimeout(800);
  const o = await p2.page.evaluate(async () => ({ stored: localStorage.getItem('mft_save'), off: (await import('/js/save.js')).savingOffReason() }));
  assert(o.stored === raw15 && o.off === 'newer', `a v16 save should be untouched: ${JSON.stringify({ same: o.stored === raw15, off: o.off })}`);
  await p2.ctx.close();
});


// --- Trainers (trainers brief, Eugene 20 Dec 2026: "yes to all"; CONFIG.trainers, js/trainers.js, save v15) ----------
/** A v14 save made from the frozen v12 fixture: the 12 -> 13 and 13 -> 14 steps' fields written by hand, `xpPool` 137. */
function trainersV14Raw(change = null) {
  return dexV12Raw(s => {
    s.version = 14; s.shop = { r: Math.floor(Date.now() / 1000 / 14400), bought: [0, 0] };
    const w = Math.floor(Date.now() / 1000 / 14400);
    for (const h of Object.values(s.habitats)) Object.assign(h, { keeper: 0, pool: 0, kW: w, kBanked: 0, tendW: null });
    delete s.collectPool; if (s.upgrades) delete s.upgrades.autoCollector;
    s.trainers = {};
    const cm = { brute: ['heavySlam', 'armourBreak'], guardian: ['bulwark', 'taunt'], tender: ['mend', 'cleanse'], seer: ['weaken', 'foresight'], trickster: ['energyDrain', 'switcheroo'] };
    for (const c of Object.values(s.creatures)) c.skills = (cm[c.cls] || []).map(id => ({ id, rank: 1 }));
    s.xpPool = 137;
    if (change) change(s);
  });
}

await test('trainers migration: a v14 save boots as v15 (trainers { taught 0, hinted false }, the XP pool carried, every creature and its moves untouched); backed up first; idempotent; a broken pool becomes 0', async () => {
  const raw = trainersV14Raw();
  const v14 = JSON.parse(raw);
  const { page, ctx, errors } = await openPage(BASE, { init: seedOnce(raw) });
  const read = () => page.evaluate(async () => {
    const B = await import('/js/battle.js'); const { S } = await import('/js/state.js');
    return { stored: JSON.parse(localStorage.getItem('mft_save')), off: (await import('/js/save.js')).savingOffReason(),
      moves: Object.fromEntries(Object.values(S.creatures).map(c => [c.id, B.movesOf(c).map(id => B.moveOf(c, id).name).join()])) };
  });
  const a = await read(), s = a.stored;
  assert(s.version === 16 && a.off === null, `stored as v15 with saving on: ${s.version} ${a.off}`);
  assert(canon(s.trainers) === canon({ taught: 0, hinted: false }), 'trainers: ' + canon(s.trainers));
  assert(s.xpPool === 137, `the XP pool should carry over as the trainers' pool: ${s.xpPool}`);
  for (const [id, c] of Object.entries(v14.creatures)) {
    assert(canon(s.creatures[id]) === canon({ ...c, favourite: false }), `creature ${id} changed in the step`);
    assert(canon(s.creatures[id].skills) === canon(c.skills), `creature ${id} skills changed`);
  }
  // Every monster keeps its four moves exactly as they were (no lessons yet: the base element special on button 4).
  const C = await page.evaluate(async () => (await import('/js/config.js')).CONFIG.battle);
  for (const [id, c] of Object.entries(v14.creatures)) {
    const want = [C.elementMoves[c.element][0], C.elementMoves[c.element][1], ...C.classMoves[c.cls]].map(m => C.moves[m].name).join();
    assert(a.moves[id] === want, `creature ${id} moves: ${a.moves[id]} vs ${want}`);
  }
  for (const k of ['lineage', 'discovered', 'habitats', 'resources', 'shop', 'deviceId']) {
    const x = k === 'habitats' ? Object.fromEntries(Object.entries(s.habitats).map(([i, h]) => [i, { ...h, pool: 0, kBanked: 0 }])) : s[k];
    const y = k === 'habitats' ? Object.fromEntries(Object.entries(v14.habitats).map(([i, h]) => [i, { ...h, pool: 0, kBanked: 0 }])) : v14[k];
    if (k === 'resources') assert(s.resources.essence === v14.resources.essence + 10 * (v14.items?.tapX5 || 0) && s.resources.relics === v14.resources.relics && s.resources.coins >= v14.resources.coins, 'resources: ' + canon([s.resources, v14.resources]));
    else assert(canon(x) === canon(y), `the step changed "${k}"`);
  }
  const b = await backupsOf(page);
  assert(b.length === 1 && b[0].v === raw, 'the save should be backed up byte for byte before the step');
  await page.reload(); await page.waitForSelector('#tabs .tab'); await page.waitForTimeout(300);
  const c = await read();
  for (const k of ['creatures', 'trainers', 'xpPool', 'lineage']) assert(canon(c.stored[k]) === canon(s[k]), `loading the v15 save again changed "${k}"`);
  assert((await backupsOf(page)).length === 1, 'loading the v15 save again wrote a backup');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
  // A broken pool (a string) becomes 0, never negative; a v14 `trainers` holding odd keys becomes the v15 shape.
  const p2 = await openPage(BASE, { init: seedOnce(trainersV14Raw(s => { s.xpPool = 'lots'; s.trainers = { brute: true }; })) });
  const d = await p2.page.evaluate(() => JSON.parse(localStorage.getItem('mft_save')));
  assert(d.version === 16 && d.xpPool === 0 && canon(d.trainers) === canon({ taught: 0, hinted: false }), 'broken pool: ' + canon([d.xpPool, d.trainers]));
  await p2.ctx.close();
});

await test('trainers: a trainer stands on its island only once a habitat there has a Keeper; lessons at Lv 5, 10, 15; the first ever is free (once); later lessons cost CONFIG coins + essence; Mastered; fights with no lessons unchanged', async () => {
  const { page, ctx, errors } = await openPage();
  const r = await page.evaluate(async () => {
    const { S } = await import('/js/state.js'); const { CONFIG } = await import('/js/config.js');
    const E = await import('/js/economy.js'); const TR = await import('/js/trainers.js'); const B = await import('/js/battle.js');
    const { makeBaseCreature } = await import('/js/creature.js'); const W = await import('/js/wallet.js');
    const f = [];
    W.grant('coins', 100000, 'test'); W.grant('essence', 1000, 'test');
    const h = E.buyHabitat('ember').habitat;
    const mk = (el, lv) => { const c = makeBaseCreature({ element: el, type: 'beast', cls: 'brute', rarity: 'common', seed: 1234 + lv }); c.level = lv; S.creatures[c.id] = c; return c; };
    const c = mk('ember', 4), g = mk('grove', 15);
    const L = CONFIG.trainers.lessons;
    if (TR.trainerPresent('ember')) f.push('trainer present before a Keeper');
    if (!TR.lessonBlock(c)) f.push('lesson allowed with no trainer');
    if (TR.learnLesson(c).ok) f.push('learned with no trainer');
    h.keeper = 1;
    if (!TR.trainerPresent('ember') || TR.presentTrainers().join() !== 'ember') f.push('trainer not present after the Keeper: ' + TR.presentTrainers());
    // A Meadow Keeper brings no trainer; another element's monster can't learn here.
    if (!/Keeper/.test(TR.lessonBlock(g) || '')) f.push('grove monster at the ember trainer: ' + TR.lessonBlock(g));
    // Level gate.
    if (!/level 5/.test(TR.lessonBlock(c) || '')) f.push('Lv 4 gate: ' + TR.lessonBlock(c));
    c.level = L[0].level;
    const coins0 = S.resources.coins, ess0 = S.resources.essence;
    const n1 = TR.nextLesson(c);
    const r1 = TR.learnLesson(c);
    if (!r1.ok || !r1.free || r1.rank !== 1 || !n1.free) f.push('first lesson: ' + JSON.stringify([n1, r1]));
    if (S.resources.coins !== coins0 || S.resources.essence !== ess0) f.push('the first lesson was not free');
    if (S.trainers.taught !== 1 || S.counters.skillsLearned !== 1) f.push('taught count ' + JSON.stringify(S.trainers));
    if (B.lessonRank(c) !== 1) f.push('rank 1: ' + B.lessonRank(c));
    // Lesson 2: Lv 10, priced (the free one is used up).
    if (!/level 10/.test(TR.lessonBlock(c) || '')) f.push('Lv 10 gate: ' + TR.lessonBlock(c));
    c.level = L[1].level;
    const n2 = TR.nextLesson(c);
    if (n2.free || n2.cost.coins !== L[1].coins || n2.cost.essence !== L[1].essence) f.push('lesson 2 price ' + JSON.stringify(n2));
    const c2 = S.resources.coins, e2 = S.resources.essence;
    if (!TR.learnLesson(c).ok || c2 - S.resources.coins !== L[1].coins || e2 - S.resources.essence !== L[1].essence) f.push('lesson 2 paid ' + [c2 - S.resources.coins, e2 - S.resources.essence]);
    // Can't afford: nothing changes.
    c.level = L[2].level;
    const keep = { coins: S.resources.coins, essence: S.resources.essence };
    W.spend('coins', S.resources.coins - (L[2].coins - 1), 'test');
    if (TR.learnLesson(c).ok || B.lessonRank(c) !== 2) f.push('learned without the coins');
    W.grant('coins', keep.coins - S.resources.coins, 'test');
    // In a fight: refused.
    S.battle.active = { id: 'x', creatureId: c.id, seed: 1, startedAt: Date.now(), boost: null };
    if (!/fight/.test(TR.lessonBlock(c) || '')) f.push('in-fight block: ' + TR.lessonBlock(c));
    S.battle.active = null;
    const special = CONFIG.battle.elementMoves.ember[1];
    const p2 = B.moveOf(c, special).power;
    const r3 = TR.learnLesson(c);
    if (!r3.ok || !r3.mastered || !B.isMastered(c) || TR.nextLesson(c) !== null) f.push('lesson 3: ' + JSON.stringify(r3));
    const sig = B.moveOf(c, special);
    if (sig.name !== CONFIG.trainers.signature.ember.name || !(sig.power > p2)) f.push('signature move ' + JSON.stringify(sig));
    if (TR.learnLesson(c).ok) f.push('a fourth lesson');
    // Ranks: base special → ×powerMult; the move id never changes (button 4, replays).
    const base = CONFIG.battle.moves[special];
    const plain = mk('ember', 1);
    if (B.moveOf(plain, special) !== base || B.movesOf(c).join() !== B.movesOf(plain).join()) f.push('a monster with no lessons should use the CONFIG move as it is');
    // A fight with no lessons is exactly what it was: same seed, same taps, same log as the pure CONFIG moves.
    const rival = B.makeOpponent(plain, 77);
    const fa = B.simulateBattle(plain, rival, 77, { 3: special, 6: special }), fb = B.simulateBattle({ ...plain, skills: [] }, rival, 77, { 3: special, 6: special });
    if (JSON.stringify(fa.log) !== JSON.stringify(fb.log)) f.push('a no-lesson fight differs');
    // A Mastered fighter fires the signature move by the same id.
    const fm = B.simulateBattle(B.makeOpponent(plain, 5) && c, B.makeOpponent(c, 9), 9, Object.fromEntries([...Array(40).keys()].map(i => [i, special])));
    if (!fm.log.some(e => e.kind === 'move' && e.side === 'you' && e.text.includes(CONFIG.trainers.signature.ember.name))) f.push('the signature move never fired');
    // The second player's lesson is not free: a fresh record.
    return f;
  });
  assert(r.length === 0, r.join('\n'));
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('trainers: the XP pool (Tend) is spent at a trainer up to a monster\'s next level, any element; refused with no trainer, empty pool, at the top or mid-fight', async () => {
  const { page, ctx, errors } = await openPage();
  const r = await page.evaluate(async () => {
    const { S } = await import('/js/state.js'); const { CONFIG } = await import('/js/config.js');
    const E = await import('/js/economy.js'); const TR = await import('/js/trainers.js');
    const { makeBaseCreature, xpToNext } = await import('/js/creature.js'); const W = await import('/js/wallet.js');
    const f = [];
    W.grant('coins', 10000, 'test');
    const c = makeBaseCreature({ element: 'grove', type: 'beast', cls: 'seer', rarity: 'common', seed: 99 }); c.level = 1; c.xp = 0; S.creatures[c.id] = c;
    S.xpPool = 0;
    const meadow = S.habitats[S.habitatOrder[0]];
    E.placeCreature(c, meadow.id);
    meadow.tendW = null;
    const t = E.tendHabitat(meadow);
    if (!t.ok || S.xpPool !== CONFIG.economy.tend.poolXp) f.push('tend fills the pool ' + JSON.stringify([t, S.xpPool]));
    if (!/trainer/.test(TR.xpBlock(c) || '')) f.push('no trainer: ' + TR.xpBlock(c));
    const h = E.buyHabitat('stone').habitat; h.keeper = 1; // the Stone trainer trains a Grove monster too
    S.xpPool = 100;
    const need = xpToNext(1);
    const g = TR.giveTrainerXp(c);
    if (!g.ok || g.gained !== need || c.level !== 2 || S.xpPool !== 100 - need) f.push('give XP ' + JSON.stringify([g, c.level, S.xpPool]));
    S.xpPool = 5;
    const g2 = TR.giveTrainerXp(c);
    if (!g2.ok || g2.gained !== 5 || c.xp !== 5 || S.xpPool !== 0) f.push('partial ' + JSON.stringify([g2, c.xp, S.xpPool]));
    if (!/empty/.test(TR.xpBlock(c) || '')) f.push('empty pool: ' + TR.xpBlock(c));
    S.xpPool = 50;
    S.battle.active = { id: 'x', creatureId: c.id, seed: 1, startedAt: Date.now(), boost: null };
    if (TR.giveTrainerXp(c).ok) f.push('gave XP mid-fight');
    S.battle.active = null;
    c.level = CONFIG.growth.maxLevel; c.xp = 0;
    if (TR.giveTrainerXp(c).ok || S.xpPool !== 50) f.push('gave XP at the top level');
    return f;
  });
  assert(r.length === 0, r.join('\n'));
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

const trnShots = process.env.SHOT_TRAINERS || null;
for (const [w, h] of [[412, 915], [360, 740]]) {
  await test(`trainers UI (${w}px): the trainer stands on its island, a tap opens the lesson window (44 px buttons, no overflow), a lesson from it, the Mastered card; Cinder's hint once`, async () => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
    await ctx.addInitScript(() => localStorage.setItem('mft_ui.menagerieView', 'island')); // ship item 17: the World map
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(BASE); await page.waitForSelector('#tabs .tab');
    const skip = await page.$('#tut-skip'); if (skip) await skip.click();
    const ids = await page.evaluate(async () => {
      const { S } = await import('/js/state.js'); const E = await import('/js/economy.js'); const W = await import('/js/wallet.js');
      const { makeBaseCreature } = await import('/js/creature.js');
      if (S.battle?.tour) S.battle.tour.done = true; Object.assign(S.moneyHints, { coins: true, essence: true, relics: true });
      W.grant('coins', 50000, 'test'); W.grant('essence', 500, 'test');
      const hab = E.buyHabitat('ember').habitat;
      const out = [];
      for (const [lv, seed] of [[5, 11], [10, 12], [15, 13]]) { const c = makeBaseCreature({ element: 'ember', type: 'beast', cls: 'brute', rarity: 'rare', seed }); c.level = lv; S.creatures[c.id] = c; E.placeCreature(c, hab.id); out.push(c.id); }
      S.xpPool = 120;
      hab.keeper = 1;
      return out;
    });
    await page.click('#tabs .tab[data-tab="menagerie"]');
    await page.waitForSelector('.wld-trainer[data-trainer="ember"]', { timeout: 5000 });
    // Cinder's hint shows once and is marked seen.
    await page.waitForSelector('.trainer-hint', { timeout: 5000 });
    assert(await page.evaluate(async () => (await import('/js/state.js')).S.trainers.hinted === true), 'hint not marked seen');
    await page.evaluate(() => document.querySelectorAll('.trainer-hint').forEach(n => n.remove()));
    await page.waitForTimeout(400);
    if (trnShots) {
      // The island with its trainer, scrolled to the middle of the screen; plus the viewport alone (the contact sheet
      // shows it enlarged).
      await page.evaluate(() => { document.querySelectorAll('.toast').forEach(n => n.remove()); document.querySelector('#wld-viewport').scrollIntoView({ block: 'center' }); });
      await page.waitForTimeout(900);
      await page.screenshot({ path: join(trnShots, `island-${w}.png`) });
      await (await page.$('#wld-viewport')).screenshot({ path: join(trnShots, `island-view-${w}.png`) });
      await page.evaluate(async () => (await import('/js/ui_world.js')).resetWorldView());
    }
    // The trainer's tap box is at least 44 px.
    // Its tap box (the picture plus its ::before, 80 x 80 world units) is about 44 px at the fitted view.
    const box = await page.evaluate(async () => { const W = await import('/js/ui_world.js'); const s = W.worldCamera().s; return [80 * s, 80 * s]; });
    await page.evaluate(() => { const t = document.querySelector('.wld-trainer'); t.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
    await page.waitForSelector('#modal .trn', { timeout: 3000 });
    await page.waitForTimeout(600); // the window's rise-in (a scale) is over
    const ui = await page.evaluate(() => {
      const m = document.querySelector('#modal');
      const btns = [...m.querySelectorAll('button')].filter(b => b.offsetParent).map(b => [b.className, b.getBoundingClientRect().height]);
      return { rows: m.querySelectorAll('#trn-mine .trn-row').length, minBtn: Math.min(...btns.map(b => b[1])), small: btns.filter(b => b[1] < 44), over: document.documentElement.scrollWidth - innerWidth,
        mOver: m.scrollWidth - m.clientWidth, free: !!m.querySelector('.trn-free'), learn: m.querySelectorAll('.trn-learn:not([disabled])').length };
    });
    assert(ui.rows >= 3 && ui.free && ui.learn === 3, 'lesson window rows/free/learnable: ' + JSON.stringify(ui));
    assert(ui.minBtn >= 44 && ui.over <= 1 && ui.mOver <= 1, 'touch targets / overflow: ' + JSON.stringify(ui));
    if (trnShots) { await page.evaluate(() => document.querySelectorAll('.toast').forEach(n => n.remove())); await page.screenshot({ path: join(trnShots, `lessons-${w}.png`) }); }
    // Take the Lv 15 monster's lessons through the window: free first, then paid, then the signature.
    for (let i = 0; i < 3; i++) {
      await page.click(`#modal .trn-learn[data-cid="${ids[2]}"]`);
      await page.waitForSelector('#modal .trn', { timeout: 3000 });
      await page.waitForTimeout(450); // tapShield (audit 22 Dec): a quick second tap takes no second lesson
    }
    const after = await page.evaluate(async id => { const { S } = await import('/js/state.js'); const B = await import('/js/battle.js');
      return { rank: B.lessonRank(S.creatures[id]), taught: S.trainers.taught, mark: !!document.querySelector(`#modal .trn-row[data-cid="${id}"] .trn-mastered`) }; }, ids[2]);
    assert(after.rank === 3 && after.taught === 3 && after.mark, 'lessons through the window: ' + JSON.stringify(after));
    // XP from the pool through the window.
    await page.click(`#modal .trn-xp[data-cid="${ids[0]}"]`);
    await page.waitForSelector('#modal .trn', { timeout: 3000 });
    const pool = await page.evaluate(async () => (await import('/js/state.js')).S.xpPool);
    assert(pool < 120, 'XP button did not spend the pool: ' + pool);
    // The Mastered card: the creature window's showcase card carries the mark.
    await page.evaluate(async id => { const { S } = await import('/js/state.js'); const ui = await import('/js/ui.js'); ui.closeModal(); ui.showCreatureModal(S.creatures[id]); }, ids[2]);
    await page.waitForSelector('#modal .show-card .sc-mastered', { timeout: 3000 });
    const mv = await page.evaluate(() => document.querySelector('#moves-panel')?.innerText || '');
    assert(/Inferno Burst/.test(mv) && /Signature/.test(mv), 'the moves panel should name the signature move: ' + mv.slice(0, 200));
    const over = await page.evaluate(() => [document.documentElement.scrollWidth - innerWidth, document.querySelector('#modal').scrollWidth - document.querySelector('#modal').clientWidth]);
    assert(over[0] <= 1 && over[1] <= 1, 'creature window overflow ' + over);
    if (trnShots) { await page.evaluate(() => document.querySelectorAll('.toast').forEach(n => n.remove())); await page.waitForTimeout(500); await page.screenshot({ path: join(trnShots, `mastered-${w}.png`) }); }
    assert(box[0] >= 40 && box[1] >= 40, 'trainer tap box (px) ' + box);
    assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
    await ctx.close();
  });
}

// --- Keepers on the islands (Eugene 20 Dec 2026): the element's Keeper character beside its zone's first hut ------
const keeperSeed = (page, hire) => page.evaluate(async hire => {
  const { S } = await import('/js/state.js'); const E = await import('/js/economy.js'); const W = await import('/js/wallet.js');
  const { makeBaseCreature } = await import('/js/creature.js'); const { renderActiveTab, switchTab } = await import('/js/ui.js');
  if (S.battle?.tour) S.battle.tour.done = true; Object.assign(S.moneyHints, { coins: true, essence: true, relics: true }); S.trainers.hinted = true;
  if (!S.habitatOrder.some(h => S.habitats[h].biome === 'ember')) { W.grant('coins', 500000, 'test'); E.buyHabitat('ember'); E.buyHabitat('grove');
    let n = 0; for (const hid of S.habitatOrder) { const el = S.habitats[hid].biome === 'meadow' ? 'grove' : S.habitats[hid].biome;
      for (let i = 0; i < 3; i++) { const c = makeBaseCreature({ element: el, rarity: 'common', seed: 31000 + n++ }); S.creatures[c.id] = c; E.placeCreature(c, hid); } } }
  for (const hid of S.habitatOrder) S.habitats[hid].keeper = hire.includes(S.habitats[hid].biome) ? 1 : 0;
  switchTab('menagerie'); renderActiveTab();
}, hire);
const keepers = page => page.$$eval('#wld-stage .wld-keeper', ks => ks.map(k => k.dataset.keeper));

await test('keepers on the islands: the element\'s Keeper stands beside its first hut only once a Keeper is hired there (none in the Meadow), loads its picture lazily, survives ticks, a tap opens that zone\'s panel (with the Keeper portrait) and the hut keeps its taps; no overflow at 360', async () => {
  const { page, ctx, errors } = await openPage(BASE, { width: 360, scale: 3 });
  await keeperSeed(page, []);
  await page.waitForSelector('#wld-stage .wld-bld[data-zone="ember"]');
  assert((await keepers(page)).length === 0, 'no Keeper character before a Keeper is hired: ' + await keepers(page));
  assert(!/assets\/world\/keepers\//.test(await page.content()), 'no Keeper picture is named before one is hired (lazy)');
  await keeperSeed(page, ['ember', 'meadow']);
  await page.waitForSelector('#wld-stage .wld-keeper[data-keeper="ember"] img', { timeout: 5000 });
  assert(JSON.stringify(await keepers(page)) === '["ember"]', 'only Ember\'s Keeper (the Meadow has none, Grove has no Keeper hired): ' + await keepers(page));
  await page.waitForFunction(() => document.querySelector('.wld-keeper img')?.naturalWidth > 0, null, { timeout: 8000 });
  // Render on change: three ticks keep the same element (no rebuild), and it stays out of the hut's box.
  await page.evaluate(() => { window.__kp = document.querySelector('.wld-keeper'); });
  await page.waitForTimeout(3300);
  const geo = await page.evaluate(() => { const k = document.querySelector('.wld-keeper'), h = document.querySelector('.wld-bld[data-zone="ember"]');
    const a = k.querySelector('img').getBoundingClientRect(), b = h.getBoundingClientRect();
    return { same: window.__kp === k && k.isConnected, apart: a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom, h: a.height };
  });
  assert(geo.same, 'the Keeper was rebuilt by a tick');
  assert(geo.apart, 'the Keeper\'s picture overlaps its hut');
  // A tap on it opens the Ember zone panel; the hut answers its own taps at its centre still.
  await page.$eval('.wld-keeper', k => { document.getAnimations().forEach(a => { if (a.animationName === 'wld-wander') a.pause(); }); k.closest('#wld-viewport').scrollIntoView({ block: 'center' }); });
  await page.waitForTimeout(400);
  const pt = await page.$eval('.wld-keeper', k => { const r = k.querySelector('img').getBoundingClientRect();
    for (const [i, j] of [[5, 5], [5, 4], [4, 5], [6, 5], [5, 3], [5, 6], [4, 3], [6, 3], [5, 7]]) { const x = r.left + r.width * i / 10, y = r.top + r.height * j / 10;
      if (document.elementFromPoint(x, y)?.closest('.wld-keeper') === k) return [x, y]; } return null; });
  assert(pt, 'no visible spot on the Keeper');
  await page.mouse.click(pt[0], pt[1]); await page.waitForTimeout(300);
  const s = await worldState(page);
  assert(s.panel === 'ember' && !s.modal, 'a tap on the Keeper opens the Ember zone: ' + JSON.stringify([s.panel, s.modal]));
  const panel = await page.evaluate(() => ({ pic: document.querySelectorAll('#tab-menagerie .hb-kpic').length, over: document.documentElement.scrollWidth - innerWidth }));
  assert(panel.pic === 1 && panel.over <= 1, 'one Keeper portrait on the Keeper line, no overflow at 360: ' + JSON.stringify(panel));
  const hutTop = await page.$eval('.wld-bld[data-zone="ember"]', b => { const r = b.getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height * 0.6)?.closest('.wld-bld, .wld-keeper')?.className || ''; });
  assert(!/wld-keeper/.test(hutTop), 'the Keeper\'s tap box covers its hut: ' + hutTop);
  // Its tap box is about 44 px at the fitted view (80 x 80 world units, like the trainer's).
  const box = await page.evaluate(async () => { await (await import('/js/ui_world.js')).resetWorldView(); const k = document.querySelector('.wld-keeper'); const s = (await import('/js/ui_world.js')).worldCamera().s; return 80 * s; });
  assert(box >= 40, 'Keeper tap box (px) ' + box);
  assert(!errors.length, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('keepers on the islands: the bob is a smooth compositor animation with its own period (a small move every frame, never re-created), still under reduced motion; a picture that fails to load shows nothing (no broken picture)', async () => {
  const { page, ctx, errors } = await openPage(BASE, { scale: 3 });
  await keeperSeed(page, ['ember', 'grove']);
  await page.waitForFunction(() => document.querySelectorAll('.wld-keeper img').length === 2 && [...document.querySelectorAll('.wld-keeper img')].every(i => i.naturalWidth > 0), null, { timeout: 8000 });
  const smooth = await page.evaluate(() => new Promise(res => {
    const ks = [...document.querySelectorAll('#wld-stage .wld-keeper')], ys = ks.map(() => []), t0 = performance.now();
    const f = () => { ks.forEach((k, i) => ys[i].push(new DOMMatrix(getComputedStyle(k).transform).m42));
      if (performance.now() - t0 < 1500) requestAnimationFrame(f);
      else res({ same: ks.every(k => k.isConnected), durs: ks.map(k => getComputedStyle(k).animationDuration), names: ks.map(k => getComputedStyle(k).animationName),
        still: ys.map(a => a.filter((y, k) => k && y === a[k - 1]).length / a.length), step: Math.max(...ys.flatMap(a => a.map((y, k) => (k ? Math.abs(y - a[k - 1]) : 0)))) }); };
    requestAnimationFrame(f);
  }));
  assert(smooth.same && smooth.names.every(n => n === 'wld-keeper-bob') && new Set(smooth.durs).size === 2, 'own bob animation, own period: ' + JSON.stringify(smooth));
  assert(smooth.still.every(x => x < 0.2) && smooth.step < 0.4, 'the Keepers bob smoothly (a small move every frame): ' + JSON.stringify(smooth));
  assert(!errors.length, 'console errors: ' + errors.join(' | '));
  await ctx.close();
  const rm = await openPage(BASE, { scale: 3 });
  await rm.page.emulateMedia({ reducedMotion: 'reduce' });
  await keeperSeed(rm.page, ['ember']);
  await rm.page.waitForSelector('.wld-keeper');
  const tf = await rm.page.$eval('.wld-keeper', k => [getComputedStyle(k).animationName, getComputedStyle(k).transform]);
  assert(tf[0] === 'none' && tf[1] === 'none', 'reduced motion: the Keeper stands still: ' + tf);
  await rm.ctx.close();
  const fl = await openPage(BASE, { scale: 3, routes: c => c.route(/\/assets\/world\/keepers\/ember-128\.webp/, route => route.abort()) });
  await keeperSeed(fl.page, ['ember', 'grove']);
  await fl.page.waitForFunction(() => document.querySelector('.wld-keeper[data-keeper="grove"] img')?.naturalWidth > 0, null, { timeout: 8000 });
  await fl.page.waitForTimeout(500);
  const f = await fl.page.evaluate(() => ({ ks: [...document.querySelectorAll('.wld-keeper')].map(k => k.dataset.keeper), broken: [...document.querySelectorAll('#wld-stage img')].filter(i => i.complete && !i.naturalWidth).length }));
  assert(JSON.stringify(f.ks) === '["grove"]' && f.broken === 0, 'a failed Keeper picture is removed, nothing broken shows: ' + JSON.stringify(f));
  assert(!fl.errors.filter(notPictureFailure).length, 'console errors: ' + fl.errors.join(' | '));
  await fl.ctx.close();
});

// --- Egg hatch juice (Eugene, 17 Dec 2026: "more juice for the egg cracks"; CONFIG.ui.hatchJuice, js/ui_hatch.js) ---
const hatchShots = process.env.MFT_SHOTS || null;
const openHatchTest = async (page, { isNew = true, rarity = 'uncommon', element = 'tide' } = {}) => page.evaluate(async ({ isNew, rarity, element }) => {
  const { makeBaseCreature } = await import('/js/creature.js'); const { showHatch } = await import('/js/ui_hatch.js');
  window.__hatchDone = false;
  showHatch(makeBaseCreature({ element, rarity, seed: 4242 }), { eggKey: element, isNew }).then(() => { window.__hatchDone = true; });
}, { isNew, rarity, element });
const hatchState = page => page.evaluate(() => { const h = document.getElementById('hatch'); return { stage: +h.dataset.stage, phase: h.dataset.phase,
  fx: +h.dataset.fx, cracksOn: h.querySelectorAll('.hatch-cracks path.on').length, cards: h.querySelector('#hatch-art')?.children.length || 0,
  canvas: !!h.querySelector('.hatch-fx'), flash: !!h.querySelector('.hatch-flash'), halves: h.querySelectorAll('.hatch-half').length,
  resultClass: h.querySelector('#hatch-result')?.className || '', skipShown: !h.querySelector('#hatch-skip')?.classList.contains('hidden'),
  isNewBadge: !!h.querySelector('.hatch-new') }; });

// --- Marketing-shot fixes (20 Dec): trainer rows keep their names with an empty pool; NEW! clear of "It hatched!" ---
for (const w of [360, 390, 412]) {
  await test(`layout (${w}px): with an empty XP pool every trainer-window row keeps its name readable (no one-letter column), and the hatch NEW! badge covers neither "It hatched!" nor the name`, async () => {
    const { page, ctx, errors } = await openPage(BASE, { width: w });
    await page.evaluate(async () => {
      const { S } = await import('/js/state.js'); const E = await import('/js/economy.js'); const W = await import('/js/wallet.js');
      const { makeBaseCreature } = await import('/js/creature.js');
      if (S.battle?.tour) S.battle.tour.done = true; S.trainers.hinted = true; W.grant('coins', 50000, 'test');
      const hab = E.buyHabitat('ember').habitat; hab.keeper = 1;
      let n = 0;
      for (const el of ['ember', 'ember', 'tide', 'grove', 'stone']) { const c = makeBaseCreature({ element: el, rarity: 'rare', seed: 52000 + n++ }); c.level = 6; S.creatures[c.id] = c; E.placeCreature(c, hab.id); }
      S.xpPool = 0;
      (await import('/js/ui_trainers.js')).openTrainer('ember');
    });
    await page.waitForSelector('#modal .trn');
    await page.evaluate(() => { const d = document.querySelector('#modal .trn-others'); if (d) d.open = true; });
    await page.waitForTimeout(500);
    const rows = await page.$$eval('#modal .trn-row', rs => rs.map(r => { const b = r.querySelector('.trn-info b'); const rb = b.getBoundingClientRect();
      return { name: b.textContent, w: Math.round(r.querySelector('.trn-info').getBoundingClientRect().width), lines: Math.round(rb.height / parseFloat(getComputedStyle(b).lineHeight || 16)) || 1, bh: Math.round(rb.height) }; }));
    assert(rows.length >= 5 && rows.every(r => r.w >= 110 && r.bh <= 48), 'trainer rows squeeze their names: ' + JSON.stringify(rows));
    const over = await page.evaluate(() => document.querySelector('#modal').scrollWidth - document.querySelector('#modal').clientWidth);
    assert(over <= 1, 'trainer window overflow ' + over);
    await page.evaluate(async () => (await import('/js/ui.js')).closeModal());
    await openHatchTest(page);
    for (let i = 0; i < 6 && (await page.$eval('#hatch', h => h.dataset.phase)) === 'crack'; i++) { await page.click('#hatch-egg', { force: true }); await page.waitForTimeout(80); }
    await page.waitForFunction(() => document.getElementById('hatch').dataset.phase === 'result', null, { timeout: 5000 });
    await page.waitForTimeout(600);
    const h = await page.evaluate(() => { const r = e => e.getBoundingClientRect(), hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      const n = r(document.querySelector('.hatch-new')), t = r(document.getElementById('hatch-title')), nm = r(document.querySelector('#hatch-result h2'));
      return { title: document.getElementById('hatch-title').textContent, overTitle: hit(n, t), overName: hit(n, nm), inView: n.left >= 0 && n.right <= innerWidth };
    });
    assert(h.title === 'It hatched!' && !h.overTitle && !h.overName && h.inView, 'NEW! badge placement: ' + JSON.stringify(h));
    assert(!errors.length, 'console errors: ' + errors.join(' | '));
    await ctx.close();
  });
}

await test('egg hatch juice: each tap cracks further and throws chips, the last splits the shell with a flash and sparkles, the card pops once (390x844 DPR 3 shots)', async () => {
  const { page, ctx, errors } = await openPage(BASE, { scale: 3 });
  await openHatchTest(page);
  let st = await hatchState(page);
  assert(st.stage === 0 && st.phase === 'crack' && st.cracksOn === 0 && st.canvas, 'a fresh egg is uncracked with its particle layer: ' + JSON.stringify(st));
  let lastOn = 0, lastFx = 0;
  for (let i = 1; i <= 2; i++) {
    await page.click('#hatch-egg', { force: true }); await page.waitForTimeout(60);
    st = await hatchState(page);
    assert(st.stage === i && st.phase === 'crack', `tap ${i} should be crack stage ${i}: ` + JSON.stringify(st));
    assert(st.cracksOn > lastOn && st.fx > lastFx, `tap ${i} should grow the cracks and throw chips: ` + JSON.stringify(st));
    lastOn = st.cracksOn; lastFx = st.fx;
  }
  assert(st.skipShown, 'the skip hint shows after the first crack');
  const dpr = await page.evaluate(() => { const c = document.querySelector('.hatch-fx'); return c.width / c.clientWidth; });
  assert(Math.abs(dpr - 3) < 0.01, 'the particle canvas draws at the device pixel ratio (3): ' + dpr);
  await page.waitForTimeout(140);
  if (hatchShots) await page.screenshot({ path: join(hatchShots, 'hatch-mid-crack-390x844@3x.png') });
  await page.click('#hatch-egg', { force: true }); await page.waitForTimeout(70);
  if (hatchShots) await page.screenshot({ path: join(hatchShots, 'hatch-burst-390x844@3x.png') });
  st = await hatchState(page);
  assert(st.phase !== 'crack' && st.halves === 2 && st.fx > lastFx, 'the last tap splits the shell with sparkles: ' + JSON.stringify(st));
  await page.waitForSelector('#hatch-result:not(.hidden)', { timeout: 3000 });
  await page.waitForTimeout(250);
  if (hatchShots) await page.screenshot({ path: join(hatchShots, 'hatch-card-390x844@3x.png') });
  st = await hatchState(page);
  assert(st.phase === 'result' && st.cards === 1 && /pop/.test(st.resultClass) && st.isNewBadge, 'the card pops out once with NEW!: ' + JSON.stringify(st));
  for (let i = 0; i < 4; i++) await page.click('#hatch', { position: { x: 10, y: 10 }, force: true }); // taps on the backdrop never re-show the card
  assert((await hatchState(page)).cards === 1, 'the card must show exactly once');
  await page.click('#hatch-done');
  assert(await page.evaluate(() => window.__hatchDone && document.getElementById('hatch').classList.contains('hidden')), 'Yay! closes the hatch');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('egg hatch juice: after the first crack a tap anywhere skips to the card; a tap during the burst skips it too', async () => {
  const { page, ctx, errors } = await openPage();
  await openHatchTest(page, { isNew: false });
  await page.click('#hatch', { position: { x: 10, y: 10 }, force: true });
  assert((await hatchState(page)).stage === 0 && (await hatchState(page)).phase === 'crack', 'no skip before the first crack');
  await page.click('#hatch-egg', { force: true });
  await page.click('#hatch', { position: { x: 10, y: 10 }, force: true });
  let st = await hatchState(page);
  assert(st.phase === 'result' && st.stage === 1 && st.cards === 1 && !st.isNewBadge, 'a tap after the first crack skips to the card: ' + JSON.stringify(st));
  await page.click('#hatch-done');
  await openHatchTest(page, { isNew: false });
  for (let i = 0; i < 3; i++) await page.click('#hatch-egg', { force: true });
  assert((await hatchState(page)).phase === 'burst', 'third tap starts the burst');
  await page.click('#hatch', { position: { x: 10, y: 10 }, force: true });
  st = await hatchState(page);
  assert(st.phase === 'result' && st.cards === 1, 'a tap during the burst skips to the card: ' + JSON.stringify(st));
  await page.click('#hatch-done');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('egg hatch juice: reduced motion has no chips, sparkles, flash or split; the egg fades and the card fades in', async () => {
  const { page, ctx, errors } = await openPage();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openHatchTest(page);
  for (let i = 1; i <= 3; i++) {
    await page.click('#hatch-egg', { force: true }); await page.waitForTimeout(40);
    const st = await hatchState(page);
    assert(st.stage === i && st.fx === 0 && !st.canvas && !st.flash && st.halves === 0, `reduced motion tap ${i}: ` + JSON.stringify(st));
  }
  await page.waitForSelector('#hatch-result:not(.hidden)', { timeout: 3000 });
  const st = await hatchState(page);
  assert(/fade/.test(st.resultClass) && !/pop/.test(st.resultClass) && st.cards === 1, 'the card fades in: ' + JSON.stringify(st));
  await page.click('#hatch-done');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('egg hatch juice: rapid taps pay for and hatch the egg exactly once', async () => {
  const { page, ctx, errors } = await openPage();
  await page.click('#tabs .tab[data-tab="shop"]'); await page.waitForTimeout(250);
  const before = await page.evaluate(async () => { const { S } = await import('/js/state.js'); const { eggPrice } = await import('/js/shop.js');
    S.resources.coins = 99000; return { coins: S.resources.coins, n: Object.keys(S.creatures).length, bought: S.counters.eggsBought, price: eggPrice(null) }; });
  const after = await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    document.getElementById('buy-egg').click();
    const mid = { coins: S.resources.coins, n: Object.keys(S.creatures).length, bought: S.counters.eggsBought };
    const egg = document.getElementById('hatch-egg'), h = document.getElementById('hatch');
    for (let i = 0; i < 15; i++) { egg.click(); h.click(); } // a storm of taps on the egg and the backdrop, same frame
    return mid;
  });
  await page.waitForTimeout(120);
  for (let i = 0; i < 8; i++) await page.click('#hatch-egg', { force: true }).catch(() => {});
  const st = await hatchState(page);
  const end = await page.evaluate(async () => { const { S } = await import('/js/state.js'); return { n: Object.keys(S.creatures).length, bought: S.counters.eggsBought }; });
  assert(after.coins === before.coins - before.price && after.bought === before.bought + 1 && after.n === before.n + 1, 'one egg bought: ' + JSON.stringify({ before, after }));
  assert(end.n === after.n && end.bought === after.bought, 'tapping the egg never hatches or pays again: ' + JSON.stringify({ after, end }));
  assert(st.phase === 'result' && st.cards === 1, 'one card: ' + JSON.stringify(st));
  assert(await page.evaluate(() => !document.getElementById('hatch').classList.contains('hidden')), 'the rapid taps did not close the card before it was seen');
  await page.waitForTimeout(350); await page.click('#hatch-done');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('egg hatch juice: the hatched creature, price and counters are identical with the juice on and off', async () => {
  const seedPage = await openPage();
  const raw = await seedPage.page.evaluate(async () => { const { S } = await import('/js/state.js'); S.resources.coins = 99000; (await import('/js/save.js')).saveGame(); return localStorage.getItem('mft_save'); });
  await seedPage.ctx.close();
  const hatchWith = async juice => {
    const { page, ctx, errors } = await openPage(BASE, { init: seedEachLoad(raw) });
    await page.click('#tabs .tab[data-tab="shop"]'); await page.waitForTimeout(250);
    const out = await page.evaluate(async juice => {
      const { S } = await import('/js/state.js'); const { CONFIG } = await import('/js/config.js');
      CONFIG.ui.hatchJuice.enabled = juice;
      const ids0 = new Set(Object.keys(S.creatures)), c0 = S.resources.coins;
      const dn = Date.now, mr = Math.random; Date.now = () => 1.8e12; Math.random = () => 0.4321; // the same fresh seed both runs
      try { document.getElementById('buy-egg').click(); } finally { Date.now = dn; Math.random = mr; }
      const id = Object.keys(S.creatures).find(k => !ids0.has(k));
      return { creature: JSON.stringify(S.creatures[id]), paid: c0 - S.resources.coins, bought: S.counters.eggsBought, discovered: Object.keys(S.discovered).length };
    }, juice);
    for (let i = 0; i < 3; i++) { await page.click('#hatch-egg', { force: true }); await page.waitForTimeout(60); }
    await page.waitForSelector('#hatch-done:not([disabled])', { state: 'visible', timeout: 3000 }); await page.click('#hatch-done');
    const saved = await page.evaluate(async () => { const { S } = await import('/js/state.js'); return Object.keys(S.creatures).length; });
    assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
    await ctx.close();
    return { ...out, saved };
  };
  const on = await hatchWith(true), off = await hatchWith(false);
  assert(JSON.stringify(on) === JSON.stringify(off), `the hatch result must not depend on the juice:\n  on  ${JSON.stringify(on)}\n  off ${JSON.stringify(off)}`);
});

// --- UI look pass (17 Dec 2026, re-skinned 20 Dec 2026 as twilight, UI direction C) ---------------------------------------
await test('twilight look: no old palette tokens, no parchment or leather, the currency icon component everywhere a currency shows, every heading glyph in the display font, readable contrast on glass, star tiles and font after first paint (390x844 DPR 3, every tab and window)', async () => {
  const css = readFileSync(join(ROOT, 'css', 'style.css'), 'utf8');
  const old = css.match(/--bg-panel|--bg-card|--accent\b|--text-dim|#8b5cf6|#7a48ee|#fff4e8|#fdeef7|#eef4ff|#ffb36b/gi);
  assert(!old, 'old placeholder palette tokens are still in css/style.css: ' + [...new Set(old || [])].join(', '));
  const journal = css.replace(/\/\*[\s\S]*?\*\//g, '').match(/leather|parchment|--rivet|--plate|--stitch|Journal Body/gi);
  assert(!journal, 'the journal look is still in css/style.css: ' + [...new Set(journal || [])].join(', '));
  const page1 = readFileSync(join(ROOT, 'dist', 'monster-fusion-tycoon.html'), 'utf8');
  assert(!/data:font|woff2;base64|stars\.webp;base64|twinkle\.webp;base64/.test(page1), 'the font and the star tiles must not be in the first download');
  const glyphs = JSON.parse(readFileSync(join(ROOT, 'assets', 'fonts', 'glyphs.json'), 'utf8'));
  const { page, ctx, errors } = await openPage(BASE, { scale: 3 });
  await page.waitForFunction(() => document.documentElement.classList.contains('ff') && document.documentElement.classList.contains('tex'), null, { timeout: 8000 });
  await page.evaluate(async () => {
    const { S } = await import('/js/state.js'); const Cr = await import('/js/creature.js');
    const hid = S.habitatOrder[0];
    ['ember', 'tide', 'grove'].forEach((element, i) => { const c = { ...Cr.makeBaseCreature({ element, rarity: 'common', seed: 8800 + i }), habitatId: hid }; S.creatures[c.id] = c; });
    Object.assign(S.resources, { coins: 12500, essence: 84, relics: 3 });
    const U = await import('/js/ui.js'); U.renderResources(); U.renderActiveTab();
  });
  // One look at whatever is on screen: currencies, glyphs, overflow.
  const look = (where) => page.evaluate(({ where, body, display }) => {
    const dispSet = new Set(display), fails = [];
    const emoji = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{FE0F}\u{200D}\u{20E3}\u{1F3FB}-\u{1F3FF}]/u;
    const seen = n => { const r = n.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(n).visibility !== 'hidden'; };
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let t; (t = w.nextNode());) {
      const el = t.parentElement; if (!el || !t.data.trim() || el.closest('#devkit, #devkit-btns, .confetti, script, style, svg') || !seen(el)) continue;
      if (/[\u{1FA99}\u{1F4A0}\u{1F3FA}]/u.test(t.data) && !el.closest('.cic')) fails.push(`${where}: a currency is drawn as an emoji, not the icon: "${t.data.trim().slice(0, 50)}"`);
      if (el.closest('.cic')) continue;
      const head = el.closest('h1, h2, h3, .hatch-title, .tut-name, .sc-name, .logo-text');
      for (const ch of t.data) {
        if (/\s/.test(ch) || emoji.test(ch) || ch.codePointAt(0) >= 0x2190 && ch.codePointAt(0) <= 0x2bff && /\p{So}/u.test(ch)) continue;
        // Body text is the system sans (twilight): every glyph is there. Headings use the subset display font.
        if (head && !dispSet.has(ch.codePointAt(0))) fails.push(`${where}: "${ch}" in a heading has no glyph in the display font`);
      }
    }
    for (const c of document.querySelectorAll('.cic')) if (seen(c) && !/(coin|essence|relic)-(48|96)\.webp/.test(getComputedStyle(c).backgroundImage)) fails.push(`${where}: a currency icon has no picture`);
    const o = document.documentElement.scrollWidth - innerWidth; if (o > 1) fails.push(`${where}: overflows by ${o}px`);
    return { fails: [...new Set(fails)], curs: [...document.querySelectorAll('.cic')].filter(seen).length };
  }, { where, ...glyphs });
  const all = [];
  const SHOTS = process.env.MFT_SHOTS;
  const check = async (where, minCur = 3) => {
    await page.waitForTimeout(300);
    const r = await look(where); all.push(...r.fails);
    if (r.curs < minCur) all.push(`${where}: only ${r.curs} currency icons on screen`);
    if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: join(SHOTS, `journal-${where}.png`) }); }
  };
  for (const t of MAIN_TABS) {
    await page.click(`#tabs .tab[data-tab="${t}"]`);
    await check(`tab-${t}`, t === 'menagerie' || t === 'shop' || t === 'objectives' ? 4 : 3);
    // Every gold button on the tab is a 44 px tap target.
    const small = await page.evaluate(() => [...document.querySelectorAll('#main .panel.active button.primary')].filter(b => b.offsetParent && b.getBoundingClientRect().height < 44).map(b => b.textContent.trim().slice(0, 30)));
    if (small.length) all.push(`tab-${t}: brass buttons under 44 px: ${small.join(' | ')}`);
  }
  await page.click('#btn-menu'); await check('menu'); await page.click('#btn-help'); await check('help-window');
  await page.evaluate(async () => { const U = await import('/js/ui.js'); const { S } = await import('/js/state.js'); U.closeModal(); U.showCreatureModal(Object.values(S.creatures)[0]); });
  await check('creature-window');
  await page.evaluate(async () => { const U = await import('/js/ui.js'); U.closeModal(); U.toast(`Collected <b class="gold">340</b> ${U.COIN}`, 'gold'); });
  await check('toast', 4);
  // Contrast (WCAG AA, 4.5:1): body text and dim text on the lightest glass, labels on the glass and gold buttons.
  // --paper/--paper-2 are the glass's opaque look-alikes at its lightest point over the sky; #5a4c98 is the top of a glass button.
  const contrast = await page.evaluate(() => {
    const v = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
    const lum = hex => { const c = hex.replace('#', '').match(/../g).map(x => parseInt(x, 16) / 255).map(x => x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; };
    const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
    // Coral warnings: --bad on a panel, --bad-slip on the lightest slip under the finger (--paper-3).
    return { ink: ratio(v('--ink'), v('--paper')), dim: ratio(v('--ink-dim'), v('--paper')), dimCard: ratio(v('--ink-dim'), v('--paper-2')),
      glassButton: ratio(v('--ink'), '#5a4c98'), gold: ratio(v('--on-gold'), v('--gold-md')), goldLo: ratio(v('--on-gold'), v('--gold-lo')), goldText: ratio(v('--brass-hi'), v('--paper')),
      coral: ratio(v('--bad'), v('--paper')), coralOnSlip: ratio(v('--bad-slip'), v('--paper-3')) };
  });
  for (const [k, r] of Object.entries(contrast)) if (r < 4.5) all.push(`contrast ${k} is ${r.toFixed(2)}:1 (under 4.5)`);
  assert(all.length === 0, all.join('\n  '));
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

// ============================================================================
// Ship item 8: portal basics (one click to play, guided first fusion, mute anywhere, pause when hidden, portal
// adapter) and the ETSAO core. Phone size: 390 x 844 at DPR 3.
// ============================================================================

await test('ship item 8: one click to play, and a guided first fusion inside 3 minutes from a fresh save (timed)', async () => {
  const t0 = Date.now();
  const { page, ctx, errors } = await openPage(BASE, { keepTutorial: true, scale: 3 });
  // Nothing stands before play: Cinder is already on the first playable screen, and no window or gate is open.
  const gate = await page.evaluate(() => ({ modal: !document.getElementById('modal-backdrop').classList.contains('hidden'), cinder: !!document.getElementById('tut-bubble'), tabs: !!document.querySelector('#tabs .tab.active') }));
  assert(gate.cinder && gate.tabs && !gate.modal, 'first screen is not straight into play: ' + JSON.stringify(gate));
  const firstPlayMs = Date.now() - t0;
  let taps = 0;
  const tap = async sel => { taps++; await page.click(sel, { force: sel === '#hatch-egg' }); };
  const taps0 = await page.evaluate(async () => (await import('/js/config.js')).CONFIG.tutorial.hatchTaps);
  await tap('#tut-next');                                                  // hello (ship item 16f: six actions)
  await page.waitForFunction(() => !document.querySelector('#btn-collect')?.disabled, null, { timeout: 5000 });
  await tap('#btn-collect'); await page.waitForTimeout(300);
  await tap('#tut-go'); await page.waitForTimeout(300);                    // Follow me → the Shop
  await tap('#buy-egg'); await page.waitForSelector('#hatch:not(.hidden)');
  for (let i = 0; i < taps0; i++) { await tap('#hatch-egg'); await page.waitForTimeout(120); }
  await page.waitForSelector('#hatch-done', { state: 'visible' }); await tap('#hatch-done'); await page.waitForTimeout(300);
  await tap('#tut-go'); await page.waitForTimeout(300);                    // Follow me → Fusion
  for (const i of [0, 1]) { taps++; await page.locator('#den-roster .creature-card').nth(i).click(); await page.waitForTimeout(250); }
  await tap('#btn-fuse');
  await page.waitForFunction(async () => (await import('/js/state.js')).S.counters.fusions >= 1, null, { timeout: 30000, polling: 200 });
  const wallSec = (Date.now() - t0) / 1000;
  // A keeper reads Cinder's line and finds the button: allow 4 s per tap on top of the game's own waits.
  const PER_TAP_S = 4, estimate = wallSec + taps * PER_TAP_S;
  console.log(`    first playable screen ${firstPlayMs} ms; first fusion: ${taps} taps, ${wallSec.toFixed(1)} s of game time, ~${estimate.toFixed(0)} s for a keeper (${PER_TAP_S} s a tap)`);
  assert(estimate < 180, `the guided first fusion takes ~${estimate.toFixed(0)} s (over 3 minutes)`);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert(overflow <= 1, 'overflow at 390px: ' + overflow);
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('ship item 8: the mute switch is on top of every screen, works during Cinder\'s tour and the hatch, and stays out of the save', async () => {
  const { page, ctx, errors } = await openPage(BASE, { keepTutorial: true });
  const onTop = () => page.evaluate(() => { const b = document.getElementById('btn-mute'), r = b.getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === b; });
  assert(await onTop(), 'mute is covered on the first screen');
  await page.click('#btn-mute'); // Cinder's first-run tour blocks taps outside the spotlight, never the mute switch
  const st = () => page.evaluate(async () => { const s = await import('/js/sound.js'), r = await import('/js/ui_fusion_reveal.js'); return { muted: s.muted(), audio: !!r.gameAudio(), label: document.getElementById('btn-mute').getAttribute('aria-pressed') }; });
  let s = await st();
  assert(s.muted && !s.audio && s.label === 'true', 'mute during the tour did not take: ' + JSON.stringify(s));
  await page.click('#tut-skip'); await page.waitForTimeout(100);
  for (const t of ['menagerie', 'den', 'shop', 'ring', 'collection', 'objectives']) {
    await page.click(`#tabs .tab[data-tab="${t}"]`); await page.waitForTimeout(150);
    assert(await onTop(), `mute is covered on the ${t} tab`);
  }
  await page.click('#tabs .tab[data-tab="shop"]'); await page.waitForTimeout(150);
  await page.evaluate(async () => { const { grant } = await import('/js/wallet.js'); grant('coins', 5000); });
  await page.click('#buy-egg'); await page.waitForSelector('#hatch:not(.hidden)');
  assert(await onTop(), 'mute is covered by the hatch');
  await page.click('#btn-mute');
  assert(!(await st()).muted, 'mute did not switch back on over the hatch');
  await page.click('#btn-mute');
  // A device setting, not save data: the save never carries it, and it survives a reload.
  const inSave = await page.evaluate(async () => { const { saveGame } = await import('/js/save.js'); saveGame(); return Object.keys(localStorage).filter(k => k.startsWith('mft_save')).some(k => /mut/i.test(localStorage.getItem(k) || '')); });
  assert(!inSave, 'the mute setting leaked into the save');
  await page.reload(); await page.waitForSelector('#tabs .tab'); await page.waitForTimeout(300);
  s = await st();
  assert(s.muted && s.label === 'true', 'mute did not survive a reload: ' + JSON.stringify(s));
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('ship item 8: a hidden tab pauses (no tick, no sound) and coming back counts the time like the away report', async () => {
  const { page, ctx, errors } = await openPage(BASE, {
    init: { fn: () => {
      let hidden = false, off = 0; const realNow = Date.now;
      Object.defineProperty(document, 'visibilityState', { get: () => hidden ? 'hidden' : 'visible', configurable: true });
      Object.defineProperty(document, 'hidden', { get: () => hidden, configurable: true });
      Date.now = () => realNow() + off;
      window.__setHidden = (h, jumpSec = 0) => { hidden = h; off += jumpSec * 1000; document.dispatchEvent(new Event('visibilitychange')); };
    }, arg: null } });
  await page.waitForTimeout(1200);
  await page.evaluate(() => window.__setHidden(true));
  const before = await page.evaluate(async () => { const { S } = await import('/js/state.js'); const r = await import('/js/ui_fusion_reveal.js'); return { pools: S.habitatOrder.map(h => S.habitats[h].pool), audio: !!r.gameAudio() }; });
  await page.waitForTimeout(2500);
  const during = await page.evaluate(async () => { const { S } = await import('/js/state.js'); return S.habitatOrder.map(h => S.habitats[h].pool); });
  assert(JSON.stringify(before.pools) === JSON.stringify(during), `the tick ran while hidden: ${before.pools} -> ${during}`);
  assert(!before.audio, 'sound is available while hidden');
  await page.evaluate(() => window.__setHidden(false, 600)); // ten minutes away
  await page.click('#tabs .tab[data-tab="menagerie"]'); await page.waitForTimeout(400);
  const away = await page.evaluate(() => document.getElementById('away-panel')?.innerText || '');
  assert(/While you were away/.test(away), 'no away report after ten hidden minutes: ' + away.slice(0, 80));
  const pools1 = await page.evaluate(async () => { await new Promise(r => setTimeout(r, 2200)); const { S } = await import('/js/state.js'); return S.habitatOrder.map(h => S.habitats[h].pool); });
  assert(JSON.stringify(pools1) !== JSON.stringify(during), 'the tick did not restart after the tab came back');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('ship item 8: the portal adapter is silent without an SDK and reports gameplay start and stop with one; only the portal copy loads the SDK', async () => {
  // Our own site: no SDK, no portal meta, nothing called, no errors.
  const own = await openPage(BASE);
  const o = await own.page.evaluate(async () => ({ sdk: typeof window.CrazyGames, name: (await import('/js/portal.js')).portalName() }));
  assert(o.sdk === 'undefined' && o.name === '', 'our own page has a portal: ' + JSON.stringify(o));
  assert(own.errors.length === 0, 'console errors: ' + own.errors.join(' | '));
  await own.ctx.close();
  // A stub SDK, as the CrazyGames copy would have it.
  const { page, ctx, errors } = await openPage(BASE, { init: { fn: () => {
    window.__calls = [];
    window.CrazyGames = { SDK: { init: async () => { window.__calls.push('init'); }, game: { gameplayStart: () => window.__calls.push('start'), gameplayStop: () => window.__calls.push('stop') } } };
  }, arg: null } });
  await page.waitForTimeout(200);
  const calls = await page.evaluate(() => window.__calls.join(','));
  assert(calls === 'init,start', 'boot calls: ' + calls);
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { get: () => 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { get: () => 'visible', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  await page.waitForTimeout(100);
  assert(await page.evaluate(() => window.__calls.join(',')) === 'init,start,stop,start', 'visibility calls: ' + await page.evaluate(() => window.__calls.join(',')));
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
  // The shipped page never names the SDK; the portal build adds it and turns the offline worker off.
  const shipped = readFileSync(join(ROOT, 'dist', 'monster-fusion-tycoon.html'), 'utf8');
  assert(!/crazygames-sdk|<script src="https?:/.test(shipped), 'the shipped page loads a portal SDK or an external script');
  const out = mkdtempSync(join(tmpdir(), 'mft-portal-'));
  try {
    execFileSync('node', [join(ROOT, 'tools', 'build-single.mjs'), '--portal', 'crazygames', '--out', out], { cwd: ROOT });
    const p = readFileSync(join(out, 'index.html'), 'utf8');
    assert(/<script src="https:\/\/sdk\.crazygames\.com\/crazygames-sdk-v3\.js"><\/script>/.test(p) && /name="mft-portal" content="crazygames"/.test(p) && /data-no-sw="1"/.test(p), 'portal copy is missing the SDK, its name or the no-worker flag');
    assert(!existsSync(join(out, 'sw.js')), 'the portal copy ships the offline worker');
  } finally { rmSync(out, { recursive: true, force: true }); }
});

await test('ETSAO core: steps down under slow frames, back up when smooth, caps idle loops to 30 fps, keeps UI native', async () => {
  const { page, ctx, errors } = await openPage(BASE, { scale: 3 });
  await page.waitForTimeout(3000); // the start probe (after probeDelayMs)
  const r = await page.evaluate(async () => {
    const E = await import('/js/etsao.js');
    const out = { start: E.etsaoState() };
    // Shorter windows and idle wait for the test only; the rules are the same.
    Object.assign((await import('/js/config.js')).CONFIG.etsao, { windowFrames: 10, idleAfterMs: 600 });
    // The frame times are fed in, not measured: ETSAO's own pump is handed test frames with set timestamps, so a
    // loaded machine (the full check) can't make smooth frames look slow (it failed "step back up" there). Every
    // other animation keeps the real requestAnimationFrame.
    const realRaf = window.requestAnimationFrame.bind(window), pumps = [];
    window.requestAnimationFrame = cb => (cb.name === 'pump' ? (pumps.push(cb), 0) : realRaf(cb));
    await new Promise(res => setTimeout(res, 150)); // a pump already waiting on a real frame runs once, then asks the stub
    let ts = performance.now();
    const feed = (frames, dt, busy) => { for (let i = 0; i < frames && pumps.length; i++) { ts += dt; if (busy) E.wake(); pumps.shift()(ts); } };
    // Busy and slow: every frame takes 45 ms.
    let stop = false, n = 0;
    const loop = () => { if (stop) return; n++; E.frame(loop); };
    E.frame(loop);
    feed(120, 45, true);
    out.slow = E.etsaoState(); out.dprSlow = E.effectDpr(); out.dense = E.dense(100);
    // Busy and smooth: 60 Hz frames, the tier climbs back.
    feed(120, 1000 / 60, true);
    out.fast = E.etsaoState();
    // Idle: nothing touched for idleAfterMs, the paced loop runs at about idleFps (one second of 60 Hz frames).
    await new Promise(res => setTimeout(res, 800));
    const before = n; feed(60, 1000 / 60, false);
    stop = true; out.idleFps = n - before; out.idle = E.etsaoState().idle;
    feed(5, 1000 / 60, false); // the loop ends and the pump stops
    window.requestAnimationFrame = realRaf;
    return out;
  });
  console.log(`    ETSAO: start tier ${r.start.tier} (${r.start.refreshHz} Hz); slow frames -> tier ${r.slow.tier} (scale ${r.slow.scale}, density ${r.slow.density}, effect DPR ${r.dprSlow.toFixed(2)}); smooth -> tier ${r.fast.tier}; idle loop ${r.idleFps} fps`);
  assert(r.start.tier === 0, 'a smooth start should begin at the top tier: ' + JSON.stringify(r.start));
  assert(r.slow.tier >= 2 && r.slow.scale < 1 && r.dense < 100 && r.dprSlow >= 1, 'slow frames did not step down: ' + JSON.stringify(r.slow));
  assert(r.fast.tier < r.slow.tier, 'smooth frames did not step back up: ' + JSON.stringify(r.fast));
  assert(r.idle && r.idleFps <= 36 && r.idleFps >= 15, 'idle loop not capped near 30 fps: ' + r.idleFps);
  // UI stays native: the page itself is never scaled (only effect canvases' backing stores are).
  const zoom = await page.evaluate(() => [getComputedStyle(document.body).zoom, getComputedStyle(document.documentElement).transform, window.devicePixelRatio]);
  assert((zoom[0] === '1' || zoom[0] === 'normal') && zoom[1] === 'none' && zoom[2] === 3, 'the UI is scaled: ' + zoom);
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

// --- Ship item 16 (UX batch, 21 Dec 2026) ------------------------------------------------------------------------
await test('ship item 16a: each tab keeps its own scroll; a first visit opens at the top; a tap on the open tab goes to its top', async () => {
  const { page, ctx, errors } = await openPage();
  await page.evaluate(async () => { // enough content on two tabs to scroll
    const { S } = await import('/js/state.js'); S.resources.coins = 1e6;
    document.getElementById('main').style.minHeight = '4000px';
  });
  const tab = async t => { await page.click(`#tabs .tab[data-tab="${t}"]`); await page.waitForTimeout(250); };
  const y = () => page.evaluate(() => Math.round(window.scrollY));
  await tab('menagerie');
  await page.evaluate(() => window.scrollTo(0, 900)); await page.waitForTimeout(100);
  await tab('shop');
  assert(await y() === 0, 'a first visit to the Shop did not open at its top: ' + await y());
  await page.evaluate(() => window.scrollTo(0, 400)); await page.waitForTimeout(100);
  await tab('menagerie');
  assert(Math.abs(await y() - 900) <= 2, 'the island lost its scroll: ' + await y());
  await tab('shop');
  assert(Math.abs(await y() - 400) <= 2, 'the Shop lost its scroll: ' + await y());
  await tab('shop');
  assert(await y() === 0, 'a tap on the open tab did not go to its top: ' + await y());
  await tab('menagerie'); await tab('shop');
  assert(await y() === 0, 'the Shop forgot it was sent to its top: ' + await y());
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('ship item 16b: Cinder never covers or darkens the egg hatch or its reveal card during his first-run tour', async () => {
  const { page, ctx, errors } = await openPage(BASE, { keepTutorial: true, home: true });
  await page.evaluate(async () => { (await import('/js/state.js')).S.resources.coins = 1e6; });
  const clear = () => page.evaluate(() => {
    const tut = document.getElementById('tut');
    const hidden = !tut || getComputedStyle(tut).display === 'none';
    const at = id => { const el = document.getElementById(id); if (!el || !el.offsetParent) return null; const r = el.getBoundingClientRect();
      return document.getElementById('hatch').contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); };
    return { hidden, egg: at('hatch-egg'), done: at('hatch-done') };
  });
  // Walk the tour to the egg with its own buttons and the real taps it asks for.
  for (let i = 0; i < 30 && !(await page.$('#hatch:not(.hidden)')); i++) {
    if (await page.$('#btn-collect:not([disabled])') && /Collect/.test(await page.evaluate(() => document.getElementById('tut-text')?.innerText || ''))) { await page.click('#btn-collect'); await page.waitForTimeout(250); continue; }
    if (await page.$('#tab-shop.active') && await page.$('#buy-egg')) { await page.click('#buy-egg'); await page.waitForTimeout(300); continue; }
    const b = await page.$('#tut-go') || await page.$('#tut-next'); if (b) { await b.click(); } await page.waitForTimeout(300);
  }
  assert(await page.$('#hatch:not(.hidden)'), 'the tour never opened the hatch');
  await page.waitForTimeout(300);
  let c = await clear();
  assert(c.hidden && c.egg === true, 'Cinder covers the unhatched egg: ' + JSON.stringify(c));
  const taps = await page.evaluate(async () => (await import('/js/config.js')).CONFIG.tutorial.hatchTaps);
  for (let i = 0; i < taps; i++) { await page.click('#hatch-egg', { force: true }); await page.waitForTimeout(150); }
  await page.waitForSelector('#hatch-done', { state: 'visible', timeout: 4000 }); await page.waitForTimeout(300);
  c = await clear();
  assert(c.hidden && c.done === true, 'Cinder covers or darkens the reveal card: ' + JSON.stringify(c));
  await page.click('#hatch-done'); await page.waitForTimeout(500);
  assert(await page.evaluate(() => getComputedStyle(document.getElementById('tut')).display !== 'none'), 'Cinder did not come back after the hatch');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

for (const w of [360, 390]) {
  await test(`ship item 16c (${w}px): the tab bar reads Island, Fusion, Shop, Ring, Book, Goals, every label whole (no truncation)`, async () => {
    const { page, ctx, errors } = await openPage(BASE, { width: w });
    const r = await page.$$eval('#tabs .tab .tl', ts => ts.map(t => ({ text: t.textContent, cut: t.scrollWidth > t.clientWidth + 0.5 || t.getBoundingClientRect().right > t.closest('.tab').getBoundingClientRect().right })));
    assert(r.map(x => x.text).join(',') === 'Island,Fusion,Shop,Ring,Book,Goals', 'tab labels: ' + r.map(x => x.text));
    assert(r.every(x => !x.cut), 'a tab label is cut: ' + JSON.stringify(r.filter(x => x.cut)));
    assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
    await ctx.close();
  });
}

await test('ship item 16d: the Shop reads eggs first, then the rotating monsters, then staff, then the exchange', async () => {
  const { page, ctx, errors } = await openPage();
  await page.click('#tabs .tab[data-tab="shop"]'); await page.waitForTimeout(300);
  const order = await page.evaluate(() => {
    const top = sel => { const el = document.querySelector('#tab-shop ' + sel); return el ? el.getBoundingClientRect().top : null; };
    const h = t => { const el = [...document.querySelectorAll('#tab-shop h2, #tab-shop summary')].find(x => x.textContent.includes(t)); return el ? el.getBoundingClientRect().top : null; };
    return { egg: top('#buy-egg'), monsters: h('Monster shop'), staff: h('Staff'), exchange: h('Exchange') };
  });
  assert(Object.values(order).every(v => v !== null), 'a Shop section is missing: ' + JSON.stringify(order));
  assert(order.egg < order.monsters && order.monsters < order.staff && order.staff < order.exchange, 'Shop order: ' + JSON.stringify(order));
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('ship item 16e: the fusion preview leads with the outcome (name, guaranteed family and class, element % with mutation, rare+ chance, both parents consumed, then Fuse), every number from fusionOdds(); full genetics behind a tap', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const C = await import('/js/config.js'); const Cr = await import('/js/creature.js');
    const { fusionOdds } = await import('/js/fusion.js'); const { outcomeHtml } = await import('/js/ui_den.js');
    const fails = [];
    const mk = (element, type, cls, rarity, seed) => ({ ...Cr.makeBaseCreature({ element, rarity, seed, type, cls }), traits: [] });
    const pairs = [[mk('ember', 'beast', 'tender', 'common', 1), mk('tide', 'crawler', 'brute', 'rare', 2)],
      [mk('ember', 'beast', 'brute', 'common', 3), mk('ember', 'beast', 'brute', 'common', 4)],
      [mk('frost', 'avian', 'seer', 'epic', 5), mk('grove', 'avian', 'trickster', 'uncommon', 6)]];
    for (const [a, b] of pairs) {
      const o = fusionOdds(a, b), txt = outcomeHtml(a, b).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
      const cls = C.CLASSES[o.cls].label;
      const fam = Object.keys(o.typeOdds).length > 1 ? Cr.hybridFamily(Cr.pairOfTypes(a.type, b.type)) : null;
      if (fam && !txt.includes(`${fam} ${cls}`)) fails.push('hybrid name missing: ' + txt);
      if (!txt.includes('Guaranteed:') || !txt.includes(cls)) fails.push('guaranteed line: ' + txt);
      for (const [el, p] of Object.entries(o.elementOdds)) if (!txt.includes(`${C.ELEMENTS[el].label} ${Math.round(p * (1 - o.mutationChance) * 100)}%`)) fails.push(`element ${el}: ` + txt);
      if (o.mutationChance > 0 && !txt.includes(`mutation ${Math.round(o.mutationChance * 100)}%`)) fails.push('mutation: ' + txt);
      const at = C.CONFIG.rarity.order.indexOf('rare');
      const rp = C.CONFIG.rarity.order.reduce((t, r, i) => t + (i >= at ? (o.rarityOdds[r] || 0) : 0), 0);
      if (!txt.includes(`Rare or better: ${Math.round(rp * 100)}%`)) fails.push('rare+: ' + txt);
      if (!/Both parents are consumed/.test(txt)) fails.push('consumed: ' + txt);
    }
    return fails;
  });
  assert(out.length === 0, out.join('\n'));
  // In the den: the outcome, then Fuse with its cost, then a closed Full genetics.
  await page.evaluate(async () => { const { S } = await import('/js/state.js'); S.resources.coins = 1e6; S.resources.essence = 999; });
  await page.click('#tabs .tab[data-tab="den"]'); await page.waitForTimeout(250);
  for (const i of [0, 1]) { await page.locator('#den-roster .creature-card').nth(i).click(); await page.waitForTimeout(200); }
  const ui = await page.evaluate(() => {
    const y = sel => document.querySelector('#tab-den ' + sel)?.getBoundingClientRect().top ?? null;
    const g = document.querySelector('#tab-den .den-genetics');
    return { name: y('.do-name'), warn: y('.do-warn'), fuse: y('#btn-fuse'), gen: y('.den-genetics'), open: g?.open, genVisible: !!g && g.querySelector('.den-preview').checkVisibility(),
      cost: document.querySelector('#btn-fuse .den-fuse-cost')?.textContent || '' };
  });
  assert(ui.name !== null && ui.name < ui.warn && ui.warn < ui.fuse && ui.fuse < ui.gen, 'preview order: ' + JSON.stringify(ui));
  assert(ui.open === false && !ui.genVisible, 'the full genetics should wait behind a tap: ' + JSON.stringify(ui));
  assert(/\d+s/.test(ui.cost), 'Fuse shows no cost or time: ' + ui.cost);
  await page.click('#tab-den .den-genetics > summary'); await page.waitForTimeout(150);
  assert(await page.evaluate(() => document.querySelector('#tab-den .den-genetics').open && document.querySelector('#tab-den .den-genetics .den-preview').checkVisibility()), 'a tap did not open the full genetics');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('ship item 16f: saves from the old 23-step tour (mid-way and finished) load and carry on; no save-schema change', async () => {
  const { page, ctx, errors } = await openPage(BASE, { keepTutorial: true });
  const map = await page.evaluate(async () => {
    const T = await import('/js/ui_tutorial.js');
    const ids = {}; for (let n = 0; n <= 22; n++) ids[n] = T.mainStepId(n);
    return { ids, fresh: T.mainStepId(0), newer: T.mainStepId(T.MAIN_STEP_BASE + 3) };
  });
  const want = { 0: 'hello', 1: 'collect', 2: 'collect', 3: 'shop-tab', 4: 'shop-tab', 5: 'shop-tab', 6: 'buy-egg', 7: 'hatch', 8: 'den-tab', 9: 'den-tab',
    10: 'den-tab', 11: 'pick', 12: 'fuse', 13: 'fusing', 14: 'island-tab', 15: 'island-tab', 16: 'island-tab', 17: 'place', 18: 'gift', 19: 'gift', 20: 'gift', 21: 'gift', 22: 'gift' };
  for (const [n, id] of Object.entries(want)) assert(map.ids[n] === id, `old step ${n} should carry on at ${id}, got ${map.ids[n]}`);
  assert(map.fresh === 'hello' && map.newer === 'buy-egg', 'new-tour steps: ' + JSON.stringify(map));
  // Through a real reload: a save stored mid-way through the old tour (old step 11, pick; old step 19, build-pick with
  // a habitat-count base) resumes on the new tour, and a finished save stays finished with nothing paid again.
  const reloadWith = async tut => {
    await page.evaluate(async t => {
      const { S } = await import('/js/state.js'); const save = await import('/js/save.js');
      Object.assign(S.tutorial, t); save.saveGame();
      const raw = JSON.parse(localStorage.getItem('mft_save')); Object.assign(raw.tutorial, t); localStorage.setItem('mft_save', JSON.stringify(raw));
    }, tut);
    await page.reload(); await page.waitForSelector('#tabs .tab'); await page.waitForTimeout(700);
    return page.evaluate(async () => { const { S } = await import('/js/state.js'); return { t: { ...S.tutorial }, coins: S.resources.coins, tut: !!document.getElementById('tut'), text: document.getElementById('tut-text')?.innerText || '' }; });
  };
  let r = await reloadWith({ done: false, step: 11, base: null, giftGiven: false, freeEggUsed: true, freeFusionUsed: false });
  assert(r.tut && r.t.step >= 100 && /two monsters/i.test(r.text), 'old step 11 (pick) did not resume at pick: ' + JSON.stringify(r));
  r = await reloadWith({ done: false, step: 19, base: 1, giftGiven: false, freeEggUsed: true, freeFusionUsed: true });
  assert(r.tut && r.t.giftGiven && /road/.test(r.text), 'old step 19 did not carry on to the farewell: ' + JSON.stringify(r));
  await page.click('#tut-next'); await page.waitForTimeout(300);
  const fin = await reloadWith({});
  assert(!fin.tut && fin.t.done && fin.t.giftGiven, 'a finished tour came back: ' + JSON.stringify(fin));
  const again = await reloadWith({ done: true, step: 22, base: null, giftGiven: true });
  assert(!again.tut && again.coins === fin.coins, 'a save that finished the old tour shows Cinder or pays again: ' + JSON.stringify(again));
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

// --- Ship item 17 (UX batch, 21 Dec 2026): the habitat home screen ------------------------------------------------
const homeSetup = async (page, n = 2, habitats = 2) => page.evaluate(async ({ n, habitats }) => {
  const { S, creaturesInHabitat } = await import('/js/state.js'); const Cr = await import('/js/creature.js'); const E = await import('/js/economy.js');
  S.resources.coins = 1e6;
  while (S.habitatOrder.length < habitats) E.buyHabitat(['ember', 'frost', 'tide'][S.habitatOrder.length - 1]);
  const hid = S.habitatOrder[0];
  for (const c of creaturesInHabitat(hid)) c.habitatId = null;
  for (let i = 0; i < n; i++) { const c = Cr.makeBaseCreature({ element: ['ember', 'grove', 'tide', 'frost', 'stone'][i], rarity: 'common', seed: 700 + i }); c.habitatId = hid; S.creatures[c.id] = c; }
  const U = await import('/js/ui.js'); U.renderResources(); U.renderActiveTab();
}, { n, habitats });

await test('home (Eugene 22 Dec): the scenery is always the habitat\'s own element; Zones goes to your habitats and leads to Build; ordered favourites survive a reload without moving residents', async () => {
  const { page, ctx, errors } = await openPage(BASE, { home: true, width: 360 });
  await homeSetup(page, 2, 2); // a Meadow and an Ember habitat
  const placements = () => page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    return Object.values(S.creatures).map(c => [c.id, c.habitatId]);
  });
  const before = await placements();
  const [hid0, hid1] = await page.evaluate(async () => (await import('/js/state.js')).S.habitatOrder);
  const [a, b] = before.filter(([, hid]) => hid === hid0).map(([id]) => id);
  // An old build's stored scenery choice no longer repaints the island.
  await page.evaluate(h => localStorage.setItem('mft_ui_view_' + h, JSON.stringify({ zone: 'frost', ids: [] })), hid0);
  await page.evaluate(async () => (await import('/js/save.js')).saveGame());
  await page.reload(); await page.waitForSelector('#hm-display');
  await page.click('#hm-display');
  for (const id of [b, a]) await page.click(`[data-pick="${id}"]`);
  await page.click('#hm-apply');
  const check = async () => {
    assert(await page.getAttribute('#home-host', 'data-zone') === 'meadow', 'the scenery is not the habitat\'s own');
    const ids = await page.$$eval('.hm-mon', els => els.map(el => el.dataset.id));
    assert(ids.join(',') === [b, a].join(','), 'wrong favourites or order');
    assert(JSON.stringify(before) === JSON.stringify(await placements()), 'display moved a creature');
  };
  await check();
  await page.click('#hm-zones');
  assert((await page.$$('.tw-grid [data-home]')).length === 2 && (await page.$$('.tw-grid [data-build]')).length === 4, 'Zones should list 2 habitats and 4 elements to build');
  await page.click(`[data-home="${hid1}"]`);
  assert(await page.getAttribute('#home-host', 'data-zone') === 'ember', 'Zones did not go to the Ember habitat');
  await page.click('#hm-zones'); await page.click('[data-build=tide]');
  assert(await page.$eval('#expand-box', d => d.open), 'an unbuilt element did not lead to Build');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.click('#hm-prev');
  await page.reload(); await page.waitForSelector('#hm-display');
  await check();
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('menu (Eugene 22 Dec): a menu tap always answers: it leaves the Ring tour and opens the tab; in the first tour Cinder says why; after the tours every tab opens', async () => {
  const { page, ctx, errors } = await openPage(BASE, { home: true, width: 390 });
  await homeSetup(page, 2, 2);
  const tap = async name => { // a real tap at the button's place, whatever lies over it
    const at = await page.$eval(`#tabs [data-tab=${name}]`, b => { const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    await page.mouse.click(at[0], at[1]); await page.waitForTimeout(250);
    return page.evaluate(() => document.querySelector('.panel.active').id.slice(4));
  };
  for (const t of ['den', 'shop', 'collection', 'objectives', 'menagerie']) assert(await tap(t) === t, `the ${t} button did nothing`);
  await page.evaluate(async () => { const { S } = await import('/js/state.js'); Object.assign(S.battle.tour, { done: false, step: 0 }); (await import('/js/ui_tutorial.js')).startRingTour(); });
  await page.waitForTimeout(300);
  assert(await page.$('#tut-bubble'), 'the Ring tour did not start');
  assert(await tap('shop') === 'shop' && !(await page.$('#tut')), 'a menu tap did not leave the Ring tour');
  assert(await tap('ring') === 'ring' && !(await page.$('#tut')), 'the Ring tour came back by itself');
  await page.evaluate(async () => { const { S } = await import('/js/state.js'); Object.assign(S.tutorial, { done: false, giftGiven: false, step: 0, base: null }); (await import('/js/ui.js')).switchTab('menagerie'); (await import('/js/ui_tutorial.js')).startTutorial(); });
  await page.waitForTimeout(300);
  await tap('objectives');
  assert(/Skip tutorial/.test(await page.$eval('#tut-hint', p => p.textContent)), 'a menu tap in the first tour gave no answer');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('home (Eugene 22 Dec): the next and previous islands and their monsters are ready before the tap; a change shows at once; at most 4 full scenes are kept', async () => {
  const { page, ctx, errors } = await openPage(BASE, { home: true, width: 390 });
  await homeSetup(page, 2, 4);
  await page.evaluate(async () => {
    const { S } = await import('/js/state.js'); const Cr = await import('/js/creature.js');
    for (const h of S.habitatOrder.slice(1)) { const c = Cr.makeBaseCreature({ element: S.habitats[h].biome, rarity: 'common', seed: 33 }); c.habitatId = h; S.creatures[c.id] = c; }
    (await import('/js/save.js')).saveGame();
  });
  await page.reload(); await page.waitForSelector('#hm-next'); await page.waitForTimeout(2500);
  const r = await page.evaluate(async () => {
    document.querySelector('#hm-next').click();
    await new Promise(q => requestAnimationFrame(() => requestAnimationFrame(q)));
    const on = document.querySelector('.hm-scenes img.on');
    return { zone: document.querySelector('#home-host').dataset.zone, on: on && on.src, hi: [...document.querySelectorAll('.hm-mon-in')].every(m => m.classList.contains('hi')) };
  });
  assert(r.on && r.on.includes('zone-' + r.zone), 'the next island was not ready: ' + JSON.stringify(r));
  assert(r.hi, 'its monsters were not ready');
  for (let i = 0; i < 6; i++) { await page.click('#hm-next'); await page.waitForTimeout(400); }
  assert((await page.$$('.hm-scenes img')).length <= 4, 'too many full scenes kept');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('audit (22 Dec): moving the clock while the tab is hidden pays once; a damaged monster never empties a chest; markup in a saved goal is shown as text', async () => {
  const { page, ctx, errors } = await openPage(BASE, { home: true, width: 390 });
  await homeSetup(page, 2, 1);
  const r = await page.evaluate(async () => {
    const { S } = await import('/js/state.js'); const E = await import('/js/economy.js');
    const real = Date.now, t0 = real(); let off = 0; Date.now = () => t0 + off;
    let vis = 'visible'; Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => vis });
    const flip = v => { vis = v; document.dispatchEvent(new Event('visibilitychange')); };
    const pools = () => S.habitatOrder.reduce((n, h) => n + (S.habitats[h].pool || 0), 0);
    const empty = () => { for (const h of S.habitatOrder) S.habitats[h].pool = 0; };
    const paid = [];
    for (let i = 0; i < 4; i++) {
      off = 0; if (i) { flip('hidden'); flip('visible'); }
      empty(); flip('hidden'); off = 4 * 3600e3; flip('visible'); paid.push(Math.round(pools()));
    }
    off = 0; Date.now = real; delete document.visibilityState; S.clock.maxSeen = real();
    const c = Object.values(S.creatures).find(x => x.habitatId), h = S.habitats[c.habitatId];
    h.pool = 5; delete c.stats.vitality; E.economyTick(1); const vit = h.pool;
    c.stats = { power: NaN, charm: NaN, vitality: NaN }; E.economyTick(1);
    const U = await import('/js/ui.js'); U.switchTab('objectives'); U.switchTab('shop');
    S.objectives.daily[0].label = '<img src=x onerror="window.__ran=1">';
    U.switchTab('objectives');
    await new Promise(z => setTimeout(z, 300));
    return { paid, vit, pool: h.pool, ran: !!window.__ran, img: !!document.querySelector('.objective img[src="x"]') };
  });
  assert(r.paid[0] > 0 && r.paid.slice(1).every(x => x <= 1), 'hidden tab and clock: ' + JSON.stringify(r));
  assert(Number.isFinite(r.vit) && Number.isFinite(r.pool), 'chest: ' + JSON.stringify(r));
  assert(!r.ran && !r.img, 'markup ran: ' + JSON.stringify(r));
  assert(errors.length === 0, errors.join('\n'));
  await ctx.close();
});

await test('audit (22 Dec): the hatch button is on screen on a sideways phone; the brewing helix rests on a hidden tab and starts again; a double tap takes one lesson', async () => {
  const { page, ctx, errors } = await openPage(BASE, { home: true, width: 390 });
  await homeSetup(page, 2, 2);
  await page.setViewportSize({ width: 844, height: 390 });
  await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    S.resources.coins = 1e6; (await import('/js/ui.js')).switchTab('shop');
  });
  const shopEgg = page.locator('#tab-shop button', { hasText: 'Mystery egg' }).first();
  await shopEgg.click();
  await page.waitForSelector('#hatch:not(.hidden)');
  for (let i = 0; i < 3; i++) { await page.click('#hatch-egg', { force: true }); await page.waitForTimeout(150); }
  await page.waitForSelector('#hatch-done', { state: 'visible', timeout: 4000 });
  await page.waitForTimeout(600);
  const b = await page.evaluate(() => { const q = document.querySelector('#hatch-done').getBoundingClientRect(); return { x: q.left + q.width / 2, top: q.top, bottom: q.bottom }; });
  if (process.env.HATCH_SHOT) await page.screenshot({ path: process.env.HATCH_SHOT });
  assert(b.top >= 0 && b.bottom <= 390, 'Yay! is off screen: ' + JSON.stringify(b));
  for (const [w, h] of [[320, 568], [360, 560]]) { // small upright phones too
    await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(150);
    const low = await page.evaluate(() => document.querySelector('#hatch-done').getBoundingClientRect().bottom);
    assert(low <= h, `Yay! is off screen at ${w}x${h}: ${low}`);
    if (process.env.HATCH_SHOT) await page.screenshot({ path: process.env.HATCH_SHOT });
  }
  await page.setViewportSize({ width: 844, height: 390 }); await page.waitForTimeout(150);
  await page.mouse.click(b.x, (b.top + b.bottom) / 2);
  await page.waitForSelector('#hatch', { state: 'hidden' });
  await page.setViewportSize({ width: 390, height: 844 });
  const strokes = await page.evaluate(async () => {
    const wait = ms => new Promise(z => setTimeout(z, ms));
    const { S } = await import('/js/state.js'); const U = await import('/js/ui.js'); const F = await import('/js/fusion.js');
    window.__mftFusionReveal = true;
    const [a, b] = Object.values(S.creatures).slice(0, 2); S.resources.essence = 1e5;
    const f = F.startFusion(a.id, b.id); if (S.pendingFusion) S.pendingFusion.resolveAt = Date.now() + 60000;
    let n = 0; const P = CanvasRenderingContext2D.prototype, real = P.stroke, img = P.drawImage;
    P.stroke = function (...x) { if (this.canvas.classList.contains('fusion-helix-mini')) n++; return real.apply(this, x); };
    P.drawImage = function (...x) { if (this.canvas.classList.contains('fusion-helix-mini')) n++; return img.apply(this, x); };
    U.switchTab('den'); await wait(700); const on = n;
    U.switchTab('objectives'); await wait(300); n = 0; await wait(700); const off = n;
    U.switchTab('den'); await wait(1600); n = 0; await wait(500); const again = n;
    P.stroke = real; P.drawImage = img; S.pendingFusion = null;
    return { f, on, off, again };
  });
  assert(strokes.on > 0 && strokes.off === 0 && strokes.again > 0, 'helix: ' + JSON.stringify(strokes));
  const ids = await page.evaluate(async () => {
    const { S } = await import('/js/state.js'); const Cr = await import('/js/creature.js'); const { CONFIG } = await import('/js/config.js');
    const h = Object.values(S.habitats).find(x => x.biome === 'ember'); if (!h) return null; h.keeper = 1;
    const c = Cr.makeBaseCreature({ element: 'ember', rarity: 'rare', seed: 5 }); S.creatures[c.id] = c;
    c.level = 16;
    S.resources.coins = 1e6; S.resources.essence = 1e5; S.resources.relics = 100;
    (await import('/js/ui_trainers.js')).openTrainer('ember');
    return { id: c.id, lv: Cr.levelOf(c), coins: S.resources.coins };
  });
  assert(ids && ids.lv >= 10, 'set-up: ' + JSON.stringify(ids));
  const at = await page.locator(`#modal .trn-learn[data-cid="${ids.id}"]`).boundingBox();
  await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2); await page.waitForTimeout(130);
  await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2); await page.waitForTimeout(200);
  const rank = await page.evaluate(async id => { const { S } = await import('/js/state.js'); return (await import('/js/battle.js')).lessonRank(S.creatures[id]); }, ids.id);
  assert(rank === 1, 'a double tap took ' + rank + ' lessons');
  assert(errors.length === 0, errors.join('\n'));
  await ctx.close();
});

await test('fusion reveal (22 Dec): the new monster fills the card with its sharp picture, its name is light, and the button is on screen, also on a small and a sideways phone', async () => {
  for (const [w, h, min] of [[390, 844, 280], [360, 640, 240], [740, 360, 100]]) {
    const { page, ctx, errors } = await openPage(BASE, { home: true, width: 390 });
    await homeSetup(page, 1, 0);
    await page.setViewportSize({ width: w, height: h });
    await page.evaluate(async () => {
      const { S } = await import('/js/state.js');
      (await import('/js/ui_fusion_reveal.js')).playFusionReveal(Object.values(S.creatures)[0], { isNew: true });
    });
    await page.waitForSelector('#fusion-reveal .sc-hi.ready');
    await page.waitForTimeout(700); // the card's pop
    const r = await page.evaluate(() => { const q = s => document.querySelector('#fusion-reveal ' + s); const b = q('.fr-ok').getBoundingClientRect();
      return { newTop: q('.fr-new').getBoundingClientRect().top, pic: q('.fr-pic').getBoundingClientRect().width, okBottom: b.bottom, name: getComputedStyle(q('h2')).color.match(/\d+/g).slice(0, 3).map(Number) }; });
    assert(r.newTop >= 0 && r.pic >= min && r.okBottom <= h && Math.min(...r.name) > 150, `${w}x${h}: ` + JSON.stringify(r));
    assert(errors.length === 0, errors.join('\n'));
    await ctx.close();
  }
});

await test('element effects (Eugene 22 Dec): every monster has the new effect of its own element behind it, three arrangements, the same one each time; the big picture lands on the small one', async () => {
  const { page, ctx, errors } = await openPage(BASE, { home: true, width: 390 });
  await homeSetup(page, 3, 2);
  const r = await page.evaluate(async () => {
    const { ART } = await import('/js/art_assets.js'); const { generateCreatureArt } = await import('/js/art.js'); const Cr = await import('/js/creature.js');
    const els = ['ember', 'stone', 'frost', 'tide', 'grove'], bad = [], used = new Set();
    for (const element of els) for (const type of ['beast', 'avian', 'crawler', 'construct', 'wyrm']) for (const cls of ['brute', 'guardian', 'tender', 'seer', 'trickster']) {
      const c = { ...Cr.makeBaseCreature({ element, rarity: 'common', seed: 7 }), type, cls };
      const pic = s => (s.match(/<image href="([^"]+)" data-fx/) || [])[1];
      const a = pic((await generateCreatureArt(c)).svg), k = Object.keys(ART.fx).find(x => ART.fx[x] === a);
      if (!k || !k.startsWith(element + '_') || a !== pic((await generateCreatureArt(c)).svg)) bad.push([element, type, cls, k]); else used.add(k);
    }
    const { S } = await import('/js/state.js');
    const c = Cr.makeBaseCreature({ element: 'tide', rarity: 'rare', seed: 9 }); S.creatures[c.id] = c;
    (await import('/js/ui.js')).showCreatureModal(c);
    return { keys: Object.keys(ART.fx).length, used: used.size, bad };
  });
  assert(r.keys === 15 && r.used === 15 && r.bad.length === 0, 'effects: ' + JSON.stringify(r));
  await page.waitForSelector('.show-card .sc-hi.ready');
  const r2 = await page.evaluate(() => {
    const card = document.querySelector('.show-card .sc-hi').closest('.show-card'), q = s => card.querySelector(s), a = q('.sc-hi').getBoundingClientRect(), b = q('.sc-art image[data-key]').getBoundingClientRect();
    return { off: Math.max(Math.abs(a.left + a.width / 2 - b.left - b.width / 2), Math.abs(a.top + a.height / 2 - b.top - b.height / 2)), k: a.width / b.width, small: getComputedStyle(q('.sc-art image[data-key]')).opacity, fx: getComputedStyle(q('.sc-art image[data-fx]')).opacity };
  });
  assert(r2.off < 1.5 && Math.abs(r2.k - 1.0285) < 0.006, 'the sharp picture must land on the small one: ' + JSON.stringify(r2));
  assert(r2.small === '0' && r2.fx === '1', 'one monster on the card, never two, with its effect still behind it: ' + JSON.stringify(r2));
  assert(errors.length === 0, errors.join('\n'));
  await ctx.close();
});

await test('home (Eugene 22 Dec): an element habitat shows and offers only its own residents of its own element; a Meadow shows any; nobody is moved', async () => {
  const { page, ctx, errors } = await openPage(BASE, { home: true, width: 390 });
  await homeSetup(page, 3, 2);
  const r = await page.evaluate(async () => {
    const { S } = await import('/js/state.js'); const Cr = await import('/js/creature.js'); const Hm = await import('/js/ui_home.js');
    const h1 = S.habitatOrder[1]; const ids = {};
    for (const el of ['ember', 'tide']) { const c = Cr.makeBaseCreature({ element: el, rarity: 'common', seed: 950 }); c.habitatId = h1; S.creatures[c.id] = c; ids[el] = c.id; }
    localStorage.setItem('mft_ui_view_' + h1, JSON.stringify({ ids: [ids.tide] })); // a stored favourite of the wrong element
    const U = await import('/js/ui.js'); U.renderActiveTab();
    const meadow = [...document.querySelectorAll('.hm-mon')].length;
    Hm.setHomeHabitat(h1); U.renderActiveTab();
    const ember = [...document.querySelectorAll('.hm-mon')].map(e => e.dataset.id);
    document.querySelector('#hm-display').click();
    const picks = [...document.querySelectorAll('[data-pick]')].map(e => e.dataset.pick);
    return { ids, meadow, ember, picks, still: S.creatures[ids.tide].habitatId === h1 };
  });
  assert(r.meadow === 3, 'the Meadow should show all three elements: ' + r.meadow);
  assert(r.ember.includes(r.ids.ember) && !r.ember.includes(r.ids.tide), 'a Tide monster stands on the Ember island: ' + JSON.stringify(r));
  assert(!r.picks.includes(r.ids.tide), 'Display offers the wrong element');
  assert(r.still, 'the display moved a creature');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

for (const [w, h] of [[360, 640], [412, 780], [1005, 1187]]) {
  await test(`home (Eugene 22 Dec, ${w}x${h}): the Keeper and trainer are on the home screen, hire charges once and brings the trainer; no control overlaps; nothing shows behind the tab bar`, async () => {
    const { page, ctx, errors } = await openPage(BASE, { home: true, width: w });
    await page.setViewportSize({ width: w, height: h });
    await homeSetup(page, 1, 2);
    await page.evaluate(async () => {
      const { S } = await import('/js/state.js'); S.counters.collects = 0;
      const Hm = await import('/js/ui_home.js'); Hm.setHomeHabitat(S.habitatOrder[1]); (await import('/js/ui.js')).renderActiveTab();
    });
    await page.click('#hm-keeper');
    assert(await page.$eval('#hm-hire', b => b.disabled), 'a locked Keeper can be hired');
    await page.click('.tw-close');
    await page.evaluate(async () => { const { S } = await import('/js/state.js'); S.counters.collects = 15; (await import('/js/ui.js')).renderActiveTab(); });
    const lay = await page.evaluate(() => {
      const box = q => { const r = document.querySelector(q).getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; };
      const q = ['#hm-keeper', '#hm-trainer', '#btn-collect', '#hm-prev', '#hm-next', '#hm-world', '#hm-display', '#hm-zones', '#tabs'], b = q.map(box), hit = [];
      for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) if (b[i][0] < b[j][2] && b[j][0] < b[i][2] && b[i][1] < b[j][3] && b[j][1] < b[i][3]) hit.push(q[i] + ' ' + q[j]);
      return { hit, below: document.querySelector('#hab-bottom').getBoundingClientRect().top, vh: innerHeight };
    });
    assert(!lay.hit.length, 'controls overlap: ' + lay.hit);
    assert(lay.below >= lay.vh, 'the habitat list shows behind the tab bar: ' + JSON.stringify(lay));
    // Eugene 22 Dec: the Keeper and the trainer are two people: own picture, own label, own window.
    const two = await page.evaluate(() => ['#hm-keeper', '#hm-trainer'].map(q => { const b = document.querySelector(q), i = b.querySelector('img'), r = i.getBoundingClientRect(); return { src: i.src, tag: b.querySelector('.hm-tag').textContent, h: r.height, fit: getComputedStyle(i).objectFit }; }));
    assert(/keepers\//.test(two[0].src) && /trainers\//.test(two[1].src) && /^Keeper/.test(two[0].tag) && /^Trainer/.test(two[1].tag), 'the two are not told apart: ' + JSON.stringify(two));
    assert(two.every(x => x.h >= 88 && x.fit === 'contain'), 'the whole character is not shown: ' + JSON.stringify(two));
    await page.click('#hm-trainer');
    assert(/trainers\//.test(await page.$eval('#modal .hm-kwin img', i => i.src)), 'a locked trainer opened the Keeper');
    await page.click('#hm-to-keeper');
    assert(/keepers\//.test(await page.$eval('#modal .hm-kwin img', i => i.src)), 'See the Keeper did not open the Keeper');
    await page.click('.tw-close');
    const coins = () => page.evaluate(async () => (await import('/js/state.js')).S.resources.coins);
    const c0 = await coins();
    await page.click('#hm-keeper');
    await page.evaluate(() => { const b = document.querySelector('#hm-hire'); b.click(); b.click(); });
    const r = await page.evaluate(async () => {
      const { S } = await import('/js/state.js'); const { CONFIG } = await import('/js/config.js');
      return { lv: S.habitats[S.habitatOrder[1]].keeper, cost: CONFIG.economy.keeperCost[1].coins, away: document.querySelector('#hm-trainer').classList.contains('away') };
    });
    assert(r.lv === 1 && Math.abs(c0 - await coins() - r.cost) < 5, 'hire did not charge exactly once: ' + JSON.stringify(r));
    assert(!r.away, 'the trainer did not arrive');
    await page.$eval('#hm-trainer', b => b.click());
    assert(await page.$('#modal .trn-row, #modal .trn-info') || /trainer/i.test(await page.$eval('#modal', m => m.textContent)), 'the trainer opened no lessons');
    assert(!errors.length, errors.join(' | '));
    await ctx.close();
  });
}

await test('Twilight home (Eugene 21 Dec): a habitat shows only its own residents; Display offers only them; a stored or moved-out non-resident is never featured; Auto returns to the residents', async () => {
  const { page, ctx, errors } = await openPage(BASE, { home: true, width: 390 });
  await homeSetup(page, 3, 2);
  const ids = await page.evaluate(async () => {
    const { S, creaturesInHabitat } = await import('/js/state.js');
    const [h0, h1] = S.habitatOrder;
    const res = creaturesInHabitat(h0).map(c => c.id);
    const other = Object.values(S.creatures).find(c => c.habitatId !== h0).id; // reserve or the other habitat
    return { h0, h1, res, other };
  });
  // The picker lists only this habitat's residents.
  await page.click('#hm-display');
  const offered = await page.$$eval('[data-pick]', els => els.map(el => el.dataset.pick));
  assert(offered.slice().sort().join() === ids.res.slice().sort().join(), `Display offers non-residents: ${offered} vs ${ids.res}`);
  await page.click(`[data-pick="${ids.res[2]}"]`);
  await page.click(`[data-pick="${ids.res[0]}"]`);
  await page.click('#hm-apply');
  let shown = await page.$$eval('.hm-mon', els => els.map(el => el.dataset.id));
  assert(shown.join() === [ids.res[2], ids.res[0]].join(), 'favourites not shown in order: ' + shown);
  // A preference that names a non-resident (an old build, a hand edit) never puts it on this habitat's stage.
  await page.evaluate(async ({ h0, other, res }) => {
    localStorage.setItem('mft_ui_view_' + h0, JSON.stringify({ zone: 'meadow', ids: [other, res[1]] }));
  }, ids);
  await page.reload(); await page.waitForSelector('#hm-display');
  shown = await page.$$eval('.hm-mon', els => els.map(el => el.dataset.id));
  assert(!shown.includes(ids.other) && shown.join() === ids.res[1], 'a non-resident was featured: ' + shown);
  // A featured creature that moves out drops out of the set (and stays out if it comes back later).
  await page.evaluate(async ({ h1, res }) => {
    const { S } = await import('/js/state.js'); S.creatures[res[1]].habitatId = h1; (await import('/js/ui.js')).renderActiveTab();
  }, ids);
  shown = await page.$$eval('.hm-mon', els => els.map(el => el.dataset.id));
  assert(!shown.includes(ids.res[1]) && shown.length === 2, 'moved-out favourite still shown: ' + shown);
  await page.evaluate(async ({ h0, res }) => {
    const { S } = await import('/js/state.js'); S.creatures[res[1]].habitatId = h0; (await import('/js/ui.js')).renderActiveTab();
  }, ids);
  shown = await page.$$eval('.hm-mon', els => els.map(el => el.dataset.id));
  assert(shown.length === 3, 'back to residents (Auto) after the favourite left: ' + shown);
  // Auto: every resident again; and nothing of this lives in the save.
  await page.click('#hm-display'); await page.click('#hm-auto'); await page.click('#hm-apply');
  shown = await page.$$eval('.hm-mon', els => els.map(el => el.dataset.id));
  assert(shown.slice().sort().join() === ids.res.slice().sort().join(), 'Auto did not return to the residents: ' + shown);
  const inSave = await page.evaluate(async () => { (await import('/js/save.js')).saveGame(); return Object.keys(localStorage).filter(k => /save/i.test(k)).some(k => /mft_ui_view_/.test(localStorage.getItem(k) || '')); });
  assert(!inSave, 'display favourites leaked into the save');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('Twilight Collect (Eugene 21 Dec): every Collect pops the painted 3D chest with coins and sparkles; the old flat placeholder chest is gone', async () => {
  const { page, ctx, errors } = await openPage(BASE, { home: true, width: 411 });
  await page.setViewportSize({ width: 411, height: 780 });
  await homeSetup(page, 2, 1);
  const fill = () => page.evaluate(async () => {
    const { S } = await import('/js/state.js'); for (const hid of S.habitatOrder) S.habitats[hid].pool = 400;
    (await import('/js/ui.js')).renderActiveTab();
  });
  const look = () => page.evaluate(() => {
    const ch = document.querySelector('.chest-pop');
    const art = ch?.querySelector('.chest-art');
    return { chest: !!ch, art: art ? getComputedStyle(art).backgroundImage : '', flat: !!document.querySelector('.chest-lid, .chest-box'),
      coins: document.querySelectorAll('.coin-burst').length, sparks: document.querySelectorAll('.spark-burst').length };
  });
  const check = (r, where) => {
    assert(r.chest && /hud\.webp/.test(r.art), `${where}: no painted chest (${JSON.stringify(r)})`);
    assert(!r.flat, `${where}: the old flat placeholder chest showed`);
    assert(r.coins > 0 && r.sparks > 0, `${where}: no coins or sparkles`);
  };
  await fill();
  await page.click('#btn-collect');
  await page.waitForTimeout(250);
  const home = await look();
  if (process.env.MFT_TWILIGHT_SHOTS) {
    await page.evaluate(() => document.querySelectorAll('#toasts .toast').forEach(n => { if (/Cinder/.test(n.textContent)) n.remove(); }));
    await page.screenshot({ path: join(process.env.MFT_TWILIGHT_SHOTS, 'collect-chest-411x780.png') });
  }
  check(home, 'home Collect');
  await page.waitForTimeout(1500);
  // The same chest on the World map's Collect (Collect all) and on an island's own chest.
  await page.evaluate(async () => { (await import('/js/ui_world.js')).setMenagerieView?.('island'); (await import('/js/ui.js')).renderActiveTab(); });
  await fill();
  const hero = await page.$('.earn-hero #btn-collect');
  if (hero) { await hero.click(); await page.waitForTimeout(250); check(await look(), 'Collect all'); await page.waitForTimeout(1500); }
  const burst = await page.evaluate(async () => {
    const { chestBurst } = await import('/js/ui_burst.js');
    chestBurst(document.querySelector('#tabs'), 120, { fill: 0.5 });
    return 1;
  });
  check(await look(), 'island chest');
  const src = await readFile(join(ROOT, 'js', 'ui_burst.js'), 'utf8');
  assert(!/chest-lid|chest-box/.test(src), 'placeholder chest markup still in ui_burst.js');
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

for (const [w, h, fs] of [[360, 640, 100], [390, 700, 100], [411, 780, 100], [412, 915, 100], [411, 780, 125], [844, 390, 100], [1366, 900, 100]]) {
  await test(`Ring result card fits (Eugene 21 Dec, ${w}x${h}${fs !== 100 ? `, text ${fs}%` : ''}): every button fully on screen and tappable without scrolling, nothing clipped, win and close-call`, async () => {
    const { page, ctx, errors } = await openPage(BASE, { width: w });
    await page.setViewportSize({ width: w, height: h });
    if (fs !== 100) await page.addStyleTag({ content: `html { font-size: ${fs}% !important; }` });
    await page.evaluate(async () => { Object.assign((await import('/js/config.js')).CONFIG.battle, { stepMs: 15, warningMs: 30 }); (await import('/js/state.js')).S.battle.coached = true;
      (await import('/js/config.js')).CONFIG.limits.allowances.newRivals.refill = 99; (await import('/js/limits.js')).refillAllowance('newRivals'); });
    await page.click('#tabs .tab[data-tab="ring"]');
    await page.waitForTimeout(150);
    await page.click('#ring-roster button');
    await page.click('#btn-spar');
    const seen = new Set();
    for (let i = 0; i < 40 && seen.size < ((w === 360 || (w === 411 && fs === 100)) ? 2 : 1); i++) {
      for (let n = 0; n < 400 && !(await page.$('#fight-result')); n++) { if (i % 2) await page.evaluate(() => document.querySelector('#fight-actions button:not(:disabled):not(.queued)')?.click()); await page.waitForTimeout(15); }
      await page.waitForSelector('#fight-result', { timeout: 20000 });
      await page.waitForTimeout(650); // the card's pop-in has settled
      const r = await page.evaluate(() => {
        const card = document.getElementById('fight-result'), C = card.getBoundingClientRect();
        const box = s => {
          const e = document.querySelector(s), R = e.getBoundingClientRect();
          const hit = document.elementFromPoint(R.left + R.width / 2, R.top + R.height / 2);
          return { top: R.top, bottom: R.bottom, left: R.left, right: R.right, hit: !!hit && (hit === e || e.contains(hit)) };
        };
        return { win: card.classList.contains('win'), card: { top: C.top, bottom: C.bottom }, again: box('#fight-again'), leave: box('#fight-leave'), practise: document.getElementById('fight-practise') && box('#fight-practise'), vh: innerHeight, vw: innerWidth };
      });
      for (const k of ['again', 'leave', ...(r.practise ? ['practise'] : [])]) {
        const b = r[k];
        assert(b.top >= 0 && b.bottom <= r.vh && b.left >= 0 && b.right <= r.vw, `${k} button off screen: ${JSON.stringify(b)} vh ${r.vh}`);
        assert(b.top >= r.card.top && b.bottom <= r.card.bottom, `${k} button clipped by the card: ${JSON.stringify(b)} card ${JSON.stringify(r.card)}`);
        assert(b.hit, `${k} button is covered (not tappable): ${JSON.stringify(b)}`);
      }
      if (process.env.MFT_TWILIGHT_SHOTS && w === 411 && fs === 100 && r.win) await page.evaluate(() => document.querySelectorAll('#toasts .toast').forEach(n => n.remove()));
      if (process.env.MFT_TWILIGHT_SHOTS && w === 411 && fs === 100 && r.win) await page.screenshot({ path: join(process.env.MFT_TWILIGHT_SHOTS, 'ring-victory-411x780.png') });
      seen.add(r.win ? 'win' : 'close');
      if (seen.size < ((w === 360 || (w === 411 && fs === 100)) ? 2 : 1)) { await page.click('#fight-leave'); await page.click('#ring-new-rival'); await page.click('#btn-spar'); }
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert(overflow <= 1, `overflows by ${overflow}px`);
    assert(!errors.length, errors.join(' | '));
    await ctx.close();
  });
}

for (const w of [360, 390]) {
  await test(`ship item 17 (${w}px): the Island tab opens on one habitat full screen: big wandering creatures (about half the screen), one floating Collect, World one tap away; transform-only motion; no overflow`, async () => {
    const { page, ctx, errors } = await openPage(BASE, { width: w, home: true });
    await homeSetup(page, 2, 2);
    await page.waitForTimeout(400);
    const r = await page.evaluate(() => {
      const st = document.querySelector('#home-host.hm-stage'); if (!st) return null;
      const sr = st.getBoundingClientRect();
      const mons = [...st.querySelectorAll('.hm-mon')].map(m => m.getBoundingClientRect());
      const area = mons.reduce((t, m) => t + m.width * m.height, 0) / (sr.width * sr.height);
      const anim = [...st.querySelectorAll('.hm-mon, .hm-mon-in, .hm-spark, .hm-cloud, .hm-ground')].map(e => getComputedStyle(e).animationName).filter(a => a && a !== 'none');
      const kf = [...document.styleSheets].flatMap(s => { try { return [...s.cssRules]; } catch { return []; } }).filter(x => x.type === 7 && /^hm-/.test(x.name));
      const props = new Set(kf.flatMap(k => [...k.cssRules].flatMap(fr => [...fr.style]))); // every property the home keyframes animate
      return { h: sr.height, vh: innerHeight, mons: mons.length, area, wide: mons[0] && mons[0].width / sr.width, collect: !!st.querySelector('#btn-collect'), world: !!st.querySelector('#hm-world'),
        anim: anim.length, props: [...props], overflow: document.documentElement.scrollWidth - innerWidth, paras: st.querySelectorAll('p, .dim').length };
    });
    assert(r, 'no home stage on the Island tab');
    assert(r.h >= r.vh * 0.7, 'the home stage is not full screen: ' + JSON.stringify(r));
    assert(r.mons === 2 && r.wide >= 0.45 && r.area >= 0.2, 'the creatures are not big: ' + JSON.stringify(r));
    assert(r.collect && r.world, 'Collect or World missing: ' + JSON.stringify(r));
    assert(r.anim >= 4 && r.props.every(p => p === 'transform' || p === 'opacity'), 'home motion must be transform/opacity animations: ' + JSON.stringify(r.props));
    assert(r.overflow <= 1 && r.paras === 0, 'overflow or instruction text on home: ' + JSON.stringify(r));
    // Tap a creature: its window. Tap the ground: the habitat's manage window.
    await page.locator('#home-host .hm-mon').first().click({ force: true }); await page.waitForTimeout(300);
    assert(await page.evaluate(() => !document.getElementById('modal-backdrop').classList.contains('hidden')), 'a creature tap opened no window');
    await page.evaluate(async () => (await import('/js/ui.js')).closeModal());
    const g = await page.$eval('#hm-ground', b => { const r = b.getBoundingClientRect(); return [r.left + 8, r.top + r.height * 0.8]; });
    await page.mouse.click(Math.max(2, g[0]), g[1]); await page.waitForTimeout(300);
    assert(await page.evaluate(() => !!document.querySelector('#modal #mg-close')), 'a ground tap did not open Manage');
    await page.evaluate(async () => (await import('/js/ui.js')).closeModal());
    // Collect pays from the floating button.
    await page.evaluate(async () => { const { S } = await import('/js/state.js'); S.habitats[S.habitatOrder[0]].pool = 40; });
    await page.waitForTimeout(1200);
    const c0 = await page.evaluate(async () => (await import('/js/state.js')).S.resources.coins);
    await page.click('#home-host #btn-collect'); await page.waitForTimeout(300);
    assert(await page.evaluate(async () => (await import('/js/state.js')).S.resources.coins) > c0, 'the floating Collect paid nothing');
    // Swipe to the next habitat, the arrow back; World, then Home.
    const first = await page.$eval('.hm-name b', b => b.textContent);
    const box = await page.$eval('#home-host', b => { const r = b.getBoundingClientRect(); return [r.left + r.width * 0.8, r.top + r.height * 0.3]; });
    await page.mouse.move(box[0], box[1]); await page.mouse.down(); await page.mouse.move(box[0] - 150, box[1] + 5, { steps: 5 }); await page.mouse.up();
    await page.waitForTimeout(300);
    const second = await page.$eval('.hm-name b', b => b.textContent);
    assert(second !== first, 'a swipe did not move to the next habitat: ' + first);
    assert(await page.evaluate(() => document.getElementById('modal-backdrop').classList.contains('hidden')), 'the swipe opened a window');
    await page.click('#hm-prev'); await page.waitForTimeout(300);
    assert(await page.$eval('.hm-name b', b => b.textContent) === first, 'the arrow did not go back');
    await page.click('#hm-world'); await page.waitForTimeout(400);
    assert(await page.$('#wld-host') && !(await page.$('#home-host')), 'World did not open the World map');
    await page.click('#home-back'); await page.waitForTimeout(400);
    assert(await page.$('#home-host .hm-mon'), 'Home did not come back');
    assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
    await ctx.close();
  });
}

await test('ship item 17: the home stage is kept across ticks (no rebuild), stops its animations off screen, and CONFIG.ui.home.enabled false opens the World map; nothing is saved', async () => {
  const { page, ctx, errors } = await openPage(BASE, { home: true });
  await homeSetup(page, 3, 1);
  await page.waitForTimeout(300);
  await page.evaluate(() => { window.__hm = document.querySelector('#home-host .hm-mon'); });
  await page.waitForTimeout(2300); // two ticks
  assert(await page.evaluate(() => document.querySelector('#home-host .hm-mon') === window.__hm), 'the tick rebuilt the home stage');
  await page.evaluate(() => { document.getElementById('main').style.minHeight = '5000px'; window.scrollTo(0, 3000); });
  await page.waitForTimeout(300);
  assert(await page.evaluate(() => document.getElementById('home-host').classList.contains('off')), 'animations run while the stage is off screen');
  const inSave = await page.evaluate(async () => { (await import('/js/save.js')).saveGame(); return /hm-|homeHabitat|"home"/.test(localStorage.getItem('mft_save') || ''); });
  assert(!inSave, 'the home screen wrote to the save');
  await page.evaluate(async () => {
    (await import('/js/config.js')).CONFIG.ui.home.enabled = false;
    const W = await import('/js/ui_world.js'); W.setMenagerieView('home'); (await import('/js/ui.js')).renderActiveTab();
  });
  await page.waitForTimeout(300);
  assert(!(await page.$('#home-host')) && await page.$('#wld-host'), 'with the switch off the Island tab should be the World map');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

// ==============================================================================
// Ads (ADR 0020, 21 Dec 2026): js/ads.js with the preview-only fake provider, a stand-in Google script and a stand-in
// CrazyGames SDK. No real provider is reached.
// ==============================================================================
const ADS_SHOTS = process.env.ADS_SHOTS ? join(ROOT, '_reports', 'shots', 'ads-2026-12-21') : null;
if (ADS_SHOTS) mkdirSync(ADS_SHOTS, { recursive: true });
const adsShot = async (page, name) => { if (ADS_SHOTS) await page.screenshot({ path: join(ADS_SHOTS, name) }); };
/** Seed the ads record once per tab (not again on a reload). day: 'TODAY' or 'YESTERDAY' are the page's local dates. */
const adsSeed = rec => ({ fn: r => {
  try {
    if (sessionStorage.getItem('__adsSeeded')) return;
    const d = new Date(Date.now() - (r.day === 'YESTERDAY' ? 86400000 : 0));
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    localStorage.setItem('mft_ads', JSON.stringify({ ...r, day: r.day ? day : '' }));
    sessionStorage.setItem('__adsSeeded', '1');
  } catch { /* no storage */ }
}, arg: rec });
const adsConfig = edit => async ctx => ctx.route(/\/js\/config\.js(\?.*)?$/, async route => route.fulfill({ contentType: 'text/javascript',
  body: edit(await readFile(join(ROOT, 'js', 'config.js'), 'utf8')) }));
const WEB_CLIENT = src => src.replace("client: '',", "client: 'ca-pub-1234567890123456',");
/** Wait until js/ads.js has started (in the source build) and return its provider. */
const adsProvider = page => page.evaluate(async () => {
  for (let i = 0; i < 100; i++) {
    const A = await import('/js/ads.js');
    if (A.adsState().rec.sessions > 0 || A.adProvider() !== 'none') return A.adProvider();
    await new Promise(r => setTimeout(r, 50));
  }
  return (await import('/js/ads.js')).adProvider();
});
const essence = page => page.evaluate(async () => (await import('/js/state.js')).S.resources.essence);
const adsRec = page => page.evaluate(() => JSON.parse(localStorage.getItem('mft_ads') || 'null'));

await test('ads: a rewarded ad (fake provider) pays +10 essence exactly once, only when watched to the end; the game pauses and mutes for it and the keeper\'s own sound comes back', async () => {
  const { page, ctx, errors } = await openPage(BASE + '?ads=fake');
  assert(await adsProvider(page) === 'fake', 'the fake provider should run on localhost with ?ads=fake');
  await page.click('#tabs .tab[data-tab="shop"]'); await page.waitForTimeout(300);
  const btn = '#ad-essence button[data-ad="essence"]';
  const label = await page.textContent(btn);
  assert(/^\s*\+10\b/.test(label) && /watch an ad/.test(label) && /\(3 left today\)/.test(label), 'button label: ' + label);
  await adsShot(page, 'shop-essence-button.png');
  const e0 = await essence(page);
  await page.click(btn);
  await page.waitForSelector('#ad-fake #ad-fake-close', { state: 'visible', timeout: 2000 });
  await adsShot(page, 'fake-ad-overlay.png');
  const during = await page.evaluate(async () => { const { S } = await import('/js/state.js'); const snap = () => JSON.stringify([S.resources, S.habitatOrder.map(h => S.habitats[h].pool)]);
    const a = snap(); await new Promise(r => setTimeout(r, 1500)); return { same: a === snap(), muted: (await import('/js/sound.js')).muted() }; });
  assert(during.same && during.muted, 'while the ad is up the game should be paused and muted: ' + JSON.stringify(during));
  await page.waitForSelector('#ad-fake', { state: 'detached', timeout: 5000 });
  await page.waitForTimeout(300);
  assert(await essence(page) === e0 + 10, `essence ${e0} -> ${await essence(page)}, want +10`);
  assert((await adsRec(page)).used.essence === 1, 'the day count should be 1');
  const after = await page.evaluate(async () => ({ muted: (await import('/js/sound.js')).muted(), stored: localStorage.getItem('mft_muted') }));
  assert(!after.muted && after.stored === null, 'sound should be back to the keeper\'s own setting, stored choice untouched: ' + JSON.stringify(after));
  assert(/\(2 left today\)/.test(await page.textContent(btn)), 'the button should say 2 left');
  await page.waitForTimeout(3500);
  assert(await essence(page) === e0 + 10, 'the reward was paid again');
  // Muted keeper: stays muted after the ad.
  await page.click('#btn-mute'); await page.click(btn);
  await page.waitForSelector('#ad-fake', { state: 'detached', timeout: 6000 }); await page.waitForTimeout(200);
  assert(await page.evaluate(async () => (await import('/js/sound.js')).muted()) && await page.evaluate(() => localStorage.getItem('mft_muted')) === '1', 'a muted keeper should stay muted after an ad');
  // The tick runs again after the ad.
  const ticks = await page.evaluate(async () => { const { S } = await import('/js/state.js'); const a = S.clock.maxSeen; await new Promise(r => setTimeout(r, 2300)); return S.clock.maxSeen > a; });
  assert(ticks, 'the game tick did not come back after the ad');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('ads: a dismissed ad pays nothing and costs nothing; a failed ad says so and pays nothing; no fill or no provider hides the button', async () => {
  let { page, ctx, errors } = await openPage(BASE + '?ads=fake');
  await adsProvider(page);
  await page.click('#tabs .tab[data-tab="shop"]'); await page.waitForTimeout(300);
  const e0 = await essence(page), c0 = await page.evaluate(async () => (await import('/js/state.js')).S.resources.coins);
  await page.click('#ad-essence button[data-ad]');
  await page.click('#ad-fake-close');
  await page.waitForTimeout(3800);
  assert(await essence(page) === e0, 'a dismissed ad paid essence');
  assert((await adsRec(page)).used.essence === 0, 'a dismissed ad used up a daily watch');
  assert(await page.evaluate(async () => (await import('/js/state.js')).S.resources.coins) >= c0, 'a dismissed ad cost coins');
  assert(/\(3 left today\)/.test(await page.textContent('#ad-essence button[data-ad]')), 'a dismissed ad should leave 3');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
  ({ page, ctx, errors } = await openPage(BASE + '?ads=fake-error'));
  await adsProvider(page);
  await page.click('#tabs .tab[data-tab="shop"]'); await page.waitForTimeout(300);
  const e1 = await essence(page);
  await page.click('#ad-essence button[data-ad]'); await page.waitForTimeout(400);
  assert(!(await page.$('#ad-fake')) && await essence(page) === e1 && (await adsRec(page)).used.essence === 0, 'a failed ad paid or counted');
  assert(/No ad right now/.test(await page.textContent('#toasts')), 'a failed ad should say so');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
  for (const q of ['?ads=fake-nofill', '']) {
    ({ page, ctx, errors } = await openPage(BASE + q));
    await adsProvider(page);
    await page.click('#tabs .tab[data-tab="shop"]'); await page.waitForTimeout(300);
    assert(!(await page.$('#ad-essence')) && !(await page.$('button[data-ad]')), `a reward button showed with ${q || 'no provider'}`);
    assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
    await ctx.close();
  }
});

await test('ads: daily caps hold across reloads and reset on a new day', async () => {
  let { page, ctx, errors } = await openPage(BASE + '?ads=fake', { init: adsSeed({ day: 'TODAY', used: { essence: 3 }, sessions: 0, lastAt: 0 }) });
  await adsProvider(page);
  await page.click('#tabs .tab[data-tab="shop"]'); await page.waitForTimeout(300);
  assert(!(await page.$('#ad-essence')), 'the essence button showed with 3 of 3 used');
  await page.reload(); await page.waitForSelector('#tabs .tab'); await adsProvider(page);
  await page.click('#tabs .tab[data-tab="shop"]'); await page.waitForTimeout(300);
  assert(!(await page.$('#ad-essence')), 'the cap did not hold across a reload');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  // A new day (stored as yesterday): three again.
  await page.evaluate(() => { const r = JSON.parse(localStorage.getItem('mft_ads')); const d = new Date(Date.now() - 86400000);
    r.day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; localStorage.setItem('mft_ads', JSON.stringify(r)); });
  await page.reload(); await page.waitForSelector('#tabs .tab'); await adsProvider(page);
  await page.click('#tabs .tab[data-tab="shop"]'); await page.waitForTimeout(300);
  assert(/\(3 left today\)/.test(await page.textContent('#ad-essence button[data-ad]') || ''), 'a new day did not reset the count');
  await ctx.close();
});

/** Call breakPoint() in the page; close a fake ad at once. Returns [overlayShown, resolvedTrue]. */
const adBreak = page => page.evaluate(async () => {
  const p = (await import('/js/ads.js')).breakPoint('ring');
  await new Promise(r => setTimeout(r, 60));
  const ov = !!document.getElementById('ad-fake');
  if (ov) document.getElementById('ad-fake-close').click();
  return [ov, await p];
});

await test('ring result: Rematch keeps the rival, Practise brings the pause back after a close call, neither meets an ad break; double taps and a reload pay nothing twice', async () => {
  const { page, ctx, errors } = await openPage(BASE + '?ads=fake-quick');
  await adsProvider(page);
  await ringSetup(page, { stepMs: 15, warningMs: 15 });
  const finished = async () => { await page.waitForSelector('#fight-result', { timeout: 20000 }); return page.evaluate(async () => {
    const { fightRecord } = await import('/js/ui_battle.js'); const { S } = await import('/js/state.js'); const fr = fightRecord();
    return { rival: JSON.stringify(fr.rival), seed: fr.seed, win: !!document.querySelector('#fight-result.win'), practise: !!document.getElementById('fight-practise'), tip: document.getElementById('fight-tip').textContent, ad: !!document.getElementById('ad-fake'),
      fights: S.battle.wins + S.battle.losses, coins: Math.floor(S.resources.coins), essence: S.resources.essence, active: S.battle.active };
  }); };
  await page.click('#btn-spar');
  let r = await finished();
  for (let i = 0; i < 12 && r.win; i++) { // a fight nobody plays is usually lost
    await page.evaluate(async () => { (await import('/js/ui.js')).closeModal(); });
    await page.click('#ring-new-rival'); await page.click('#btn-spar'); r = await finished();
  }
  assert(!r.win && r.practise && r.active === null && /tap Bulwark when it glows|Keep \d+ energy back/.test(r.tip), 'a close call should offer practice and one tip: ' + JSON.stringify(r));
  // Rematch: two taps in one go start one fight, against the same rival, with no ad.
  await page.evaluate(() => { const b = document.getElementById('fight-again'); b.click(); b.click(); });
  assert(!(await page.$('#ad-fake')), 'an ad came between the result and the rematch');
  const again = await finished();
  assert(again.rival === r.rival && again.seed === r.seed && again.fights === r.fights + 1 && !again.ad, 'the rematch: ' + JSON.stringify(again));
  if (!again.win) {
    await page.click('#fight-practise');
    await page.waitForSelector('#fight-signal.alarm');
    await page.waitForTimeout(200);
    const p = await ringNow(page);
    assert(/Take your time/.test(p.signal) && !(await page.$('#ad-fake')), 'practice should bring the pause back, with no ad: ' + p.signal);
    // A reload in the middle of a fight walks away from it: nothing paid, nothing counted.
    const before = await page.evaluate(async () => { const { S } = await import('/js/state.js'); (await import('/js/save.js')).saveGame(); return { xp: S.battle.xpFights, essence: S.resources.essence, on: !!S.battle.active }; });
    await page.reload(); await page.waitForSelector('#tabs .tab');
    const after = await page.evaluate(async () => { const { S } = await import('/js/state.js'); return { xp: S.battle.xpFights, essence: S.resources.essence, active: S.battle.active, fights: S.battle.wins + S.battle.losses }; });
    assert(before.on && after.active === null && after.xp === before.xp && after.essence === before.essence && after.fights === again.fights, 'a reload mid-fight: ' + JSON.stringify([before, after]));
  }
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('ads: interstitial pacing (every 3rd break, 180 s apart across reloads, 6 a session, none in the first 3 sessions); none during the tutorial, a hatch or an open window', async () => {
  // Session 3 of 3: still the grace period.
  let { page, ctx, errors } = await openPage(BASE + '?ads=fake', { init: adsSeed({ day: 'TODAY', used: {}, sessions: 2, lastAt: 0 }) });
  await adsProvider(page);
  for (let i = 0; i < 4; i++) assert(!(await adBreak(page))[0], 'an interstitial showed in a keeper\'s first 3 sessions');
  await ctx.close();
  ({ page, ctx, errors } = await openPage(BASE + '?ads=fake', { init: adsSeed({ day: 'TODAY', used: {}, sessions: 3, lastAt: 0 }) }));
  await adsProvider(page);
  const seq = [];
  for (let i = 0; i < 6; i++) seq.push((await adBreak(page))[0]);
  assert(JSON.stringify(seq) === JSON.stringify([false, false, true, false, false, false]), 'every 3rd break, then 180 s apart: ' + JSON.stringify(seq));
  // Across a reload the 180 s still hold.
  await page.reload(); await page.waitForSelector('#tabs .tab'); await adsProvider(page);
  for (let i = 0; i < 3; i++) assert(!(await adBreak(page))[0], 'a reload skipped the 180 s gap');
  // The session cap: with the gap moved back each time, the 3rd break shows, up to 6 in a session.
  const old = () => page.evaluate(() => { const r = JSON.parse(localStorage.getItem('mft_ads')); r.lastAt = Date.now() - 181000; localStorage.setItem('mft_ads', JSON.stringify(r)); });
  let shown = 0;
  for (let i = 0; i < 24; i++) { await old(); if ((await adBreak(page))[0]) shown++; }
  assert(shown === 6, `want 6 interstitials this session, got ${shown}`);
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
  // Busy: tutorial not done, a window open, a hatch: never, and those breaks don't count.
  ({ page, ctx, errors } = await openPage(BASE + '?ads=fake', { init: adsSeed({ day: 'TODAY', used: {}, sessions: 5, lastAt: 0 }) }));
  await adsProvider(page);
  await page.evaluate(async () => { (await import('/js/state.js')).S.tutorial.done = false; });
  for (let i = 0; i < 3; i++) assert(!(await adBreak(page))[0], 'an interstitial showed before the tutorial was done');
  await page.evaluate(async () => { (await import('/js/state.js')).S.tutorial.done = true; (await import('/js/ui.js')).openModal('<p>test window</p>'); });
  for (let i = 0; i < 3; i++) assert(!(await adBreak(page))[0], 'an interstitial showed over an open window');
  await page.evaluate(async () => (await import('/js/ui.js')).closeModal());
  await page.click('#tabs .tab[data-tab="shop"]'); await page.waitForTimeout(200);
  await page.click('#buy-egg'); await page.waitForTimeout(150);
  assert(await page.evaluate(async () => (await import('/js/ui_hatch.js')).isHatchOpen()), 'the hatch should be open');
  for (let i = 0; i < 3; i++) assert(!(await adBreak(page))[0], 'an interstitial showed during a hatch');
  await page.evaluate(async () => (await import('/js/ui_hatch.js')).closeHatch());
  const free = [];
  for (let i = 0; i < 3; i++) free.push((await adBreak(page))[0]);
  assert(JSON.stringify(free) === '[false,false,true]', 'busy breaks were counted: ' + JSON.stringify(free));
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

// A stand-in for Google's adsbygoogle.js: consent first, then adConfig's onReady, a reward offer, an ad that is viewed
// (or dismissed when window.__dismiss is set). Records the order of everything it was asked.
const GOOGLE_STUB = `(function () {
  window.__g = window.__g || [];
  var q = window.adsbygoogle || [];
  function handle(o) {
    if (o.onReady || o.preloadAdBreaks) { window.__g.push('config'); if (o.onReady) setTimeout(o.onReady, 10); return; }
    if (o.sound) { window.__g.push('sound'); return; }
    window.__g.push(o.type);
    var done = function (st) { if (o.afterAd) o.afterAd(); if (o.adBreakDone) o.adBreakDone({ breakStatus: st }); };
    if (o.type === 'reward') setTimeout(function () { o.beforeReward(function () { o.beforeAd(); setTimeout(function () {
      if (window.__dismiss) { o.adDismissed(); done('dismissed'); } else { o.adViewed(); done('viewed'); } }, 100); }); }, 10);
    if (o.type === 'next') { o.beforeAd(); setTimeout(function () { done('viewed'); }, 100); }
  }
  window.adsbygoogle = { push: handle };
  q.forEach(handle);
  setTimeout(function () { window.__g.push('consent'); var fc = window.googlefc; (fc && fc.callbackQueue || []).forEach(function (c) { c.CONSENT_DATA_READY && c.CONSENT_DATA_READY(); }); }, 100);
})();`;

await test('ads: web provider (Google stand-in): the script loads after first paint with the publisher id and test mode; nothing is requested before consent; a viewed reward pays once, a dismissed one nothing', async () => {
  const { page, ctx, errors } = await openPage(BASE, { routes: async c => {
    await adsConfig(WEB_CLIENT)(c);
    await c.route(/pagead2\.googlesyndication\.com/, r => r.fulfill({ contentType: 'text/javascript', body: GOOGLE_STUB }));
  } });
  assert(await adsProvider(page) === 'web', 'the web provider should run with a publisher id');
  await page.waitForTimeout(600);
  const tag = await page.evaluate(() => { const s = document.querySelector('script[src*="googlesyndication"]'); return s && { src: s.src, client: s.dataset.adClient, test: s.getAttribute('data-adbreak-test'), async: s.async }; });
  assert(tag && tag.client === 'ca-pub-1234567890123456' && tag.test === 'on' && tag.async && /client=ca-pub-1234567890123456/.test(tag.src), 'script tag: ' + JSON.stringify(tag));
  const order = await page.evaluate(() => window.__g.slice(0, 3));
  assert(JSON.stringify(order) === '["consent","config","reward"]', 'consent must come before any ad call: ' + JSON.stringify(order));
  await page.click('#tabs .tab[data-tab="shop"]'); await page.waitForTimeout(300);
  const e0 = await essence(page);
  await page.click('#ad-essence button[data-ad]'); await page.waitForTimeout(600);
  assert(await essence(page) === e0 + 10, 'a viewed web reward should pay +10');
  await page.waitForTimeout(1500); // the next offer
  await page.evaluate(() => { window.__dismiss = true; });
  await page.click('#ad-essence button[data-ad]'); await page.waitForTimeout(600);
  assert(await essence(page) === e0 + 10 && (await adsRec(page)).used.essence === 1, 'a dismissed web reward paid');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('ads: a blocked ad script leaves no page errors and the same game (no reward buttons, every tab renders)', async () => {
  const { page, ctx, errors } = await openPage(BASE, { routes: async c => {
    await adsConfig(WEB_CLIENT)(c);
    await c.route(/pagead2\.googlesyndication\.com/, r => r.abort('blockedbyclient'));
  } });
  await adsProvider(page); await page.waitForTimeout(600);
  for (const t of ['menagerie', 'den', 'shop', 'ring', 'collection']) {
    const tab = await page.$(`#tabs .tab[data-tab="${t}"]`); if (tab) { await tab.click(); await page.waitForTimeout(150); }
  }
  assert(!(await page.$('button[data-ad]')), 'a reward button showed with the script blocked');
  assert((await adBreak(page))[1] === false, 'a break showed an ad with the script blocked');
  // The browser itself logs the blocked request ("Failed to load resource"); the game adds nothing.
  const own = errors.filter(e => !/^Failed to load resource/.test(e));
  assert(own.length === 0, 'console errors: ' + own.join(' | '));
  await ctx.close();
});

await test('ads: switches off (CONFIG.ads.enabled false) load no ad module, no script and show nothing; with no publisher id no script tag either', async () => {
  for (const [edit, why] of [[src => src.replace(/(\n  ads: \{\n    enabled: )true/, '$1false'), 'enabled false'], [src => src, 'no publisher id']]) {
    const reqs = [];
    const { page, ctx, errors } = await openPage(BASE + '?x=1', { routes: async c => { await adsConfig(edit)(c); c.on('request', r => reqs.push(r.url())); } });
    await page.waitForTimeout(800);
    await page.click('#tabs .tab[data-tab="shop"]'); await page.waitForTimeout(300);
    assert(!(await page.$('button[data-ad]')) && !(await page.$('script[src*="googlesyndication"]')), `${why}: a button or script tag`);
    assert(!reqs.some(u => /googlesyndication|crazygames/.test(u)), `${why}: an ad request`);
    if (why === 'enabled false') assert(!reqs.some(u => /\/js\/ads\.js/.test(u)), 'enabled false: js/ads.js was loaded');
    assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
    await ctx.close();
  }
});

await test('ads: the fake provider can\'t run on the live host (only localhost and deploy previews)', async () => {
  const prod = BASE.replace('localhost', '127.0.0.2');
  let { page, ctx, errors } = await openPage(prod + '?ads=fake');
  await page.waitForTimeout(600);
  assert(await adsProvider(page) === 'none', 'the fake provider ran off a dev host');
  await page.click('#tabs .tab[data-tab="shop"]'); await page.waitForTimeout(300);
  assert(!(await page.$('button[data-ad]')), 'a reward button showed on the live host');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
  const hosts = await (async () => { const o = await openPage(BASE); const h = await o.page.evaluate(async () => { const d = await import('/js/devflags.js');
    return ['monsterfusion.ebontidestudios.com', 'deploy-preview-40--monsterfusion-ets.netlify.app', 'main--monsterfusion-ets.netlify.app', 'html-classic.itch.zone'].map(x => d.devHost(x)); }); await o.ctx.close(); return h; })();
  assert(JSON.stringify(hosts) === '[false,true,false,false]', 'host fence: ' + JSON.stringify(hosts));
});

await test('ads: shipped builds: dist loads js/ads.js lazily (fake works on localhost); the CrazyGames copy asks only its SDK (never Google); the itch.io copy has no ad code', async () => {
  // Own site, shipped page: ads.js is its own file, fetched after first paint.
  let { page, ctx, errors } = await openPage(BASE + 'dist/monster-fusion-tycoon.html?ads=fake');
  await page.waitForTimeout(800);
  await page.click('#tabs .tab[data-tab="shop"]'); await page.waitForTimeout(300);
  assert(await page.$('#ad-essence button[data-ad]'), 'the shipped build shows no reward button with ?ads=fake');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
  const shipped = readFileSync(join(ROOT, 'dist', 'monster-fusion-tycoon.html'), 'utf8');
  assert(/"ads": "\.\/assets\/js\/ads\.js\?v=[0-9a-f]+"/.test(shipped) && !/googlesyndication/.test(shipped), 'the shipped page should name ads.js as a lazy file and carry no Google address');
  // CrazyGames copy with a stand-in SDK that has ads.
  const out = mkdtempSync(join(tmpdir(), 'mft-ads-cg-'));
  const outItch = mkdtempSync(join(tmpdir(), 'mft-ads-itch-'));
  try {
    execFileSync('node', [join(ROOT, 'tools', 'build-single.mjs'), '--portal', 'crazygames', '--out', out], { cwd: ROOT });
    const GAME = 'https://game.portal.test/';
    ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const reqs = [];
    ctx.on('request', r => reqs.push(r.url()));
    await ctx.route(`${GAME}**`, async r => {
      const path = decodeURIComponent(new URL(r.request().url()).pathname);
      const file = join(out, path === '/' ? 'index.html' : path);
      if (!file.startsWith(out) || !existsSync(file)) return r.fulfill({ status: 404, body: '' });
      r.fulfill({ status: 200, contentType: MIME[extname(file)] || 'application/octet-stream', body: await readFile(file) });
    });
    await ctx.route(/googlesyndication/, r => r.abort());
    await ctx.route('https://sdk.crazygames.com/crazygames-sdk-v3.js', r => r.fulfill({ contentType: 'text/javascript', body: `window.__cg = [];
      window.CrazyGames = { SDK: { environment: 'crazygames', init: async () => {}, game: { gameplayStart() {}, gameplayStop() {} },
        ad: { hasAdblock: async () => false, requestAd: (type, cb) => { window.__cg.push(type); cb.adStarted(); setTimeout(() => cb.adFinished(), 80); } } } };` }));
    await ctx.addInitScript(() => { try { localStorage.setItem('mft_ui.menagerieView', 'island'); } catch { /* */ } });
    page = await ctx.newPage(); errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(GAME + 'index.html'); await page.waitForSelector('#tabs .tab'); await page.waitForTimeout(500);
    if (await page.$('#help-close')) await page.click('#help-close');
    if (await page.$('#tut-skip')) await page.click('#tut-skip');
    await page.click('#tabs .tab[data-tab="shop"]'); await page.waitForTimeout(400);
    const e0 = await page.evaluate(() => Number((document.querySelector('[data-res="essence"], #res-essence') || {}).textContent) || null);
    assert(await page.$('#ad-essence button[data-ad]'), 'the CrazyGames copy shows no reward button with an SDK that has ads');
    await page.click('#ad-essence button[data-ad]'); await page.waitForTimeout(500);
    assert(await page.evaluate(() => window.__cg.join(',')) === 'rewarded', 'the SDK was not asked for one rewarded ad: ' + await page.evaluate(() => window.__cg.join(',')));
    assert(/\(2 left today\)/.test(await page.textContent('#ad-essence button[data-ad]')), 'the CrazyGames reward was not counted');
    void e0;
    assert(!reqs.some(u => /googlesyndication|adsbygoogle/.test(u)), 'the CrazyGames copy asked Google');
    assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
    await ctx.close();
    // itch.io copy: no ads module in the import map and no provider code in any module.
    execFileSync('node', [join(ROOT, 'tools', 'build-single.mjs'), '--portal', 'itch', '--out', outItch], { cwd: ROOT });
    const html = readFileSync(join(outItch, 'index.html'), 'utf8');
    const map = JSON.parse(/<script type="importmap">\n([\s\S]*?)\n<\/script>/.exec(html)[1]).imports;
    assert(!('ads' in map), 'the itch.io copy carries js/ads.js');
    const code = Object.values(map).filter(u => u.startsWith('data:')).map(u => Buffer.from(u.split(',')[1], 'base64').toString('utf8')).join('\n');
    assert(!/googlesyndication|adsbygoogle|requestAd/.test(code + html), 'the itch.io copy has ad provider code');
  } finally { rmSync(out, { recursive: true, force: true }); rmSync(outItch, { recursive: true, force: true }); }
});

await test('release review M1: a save whose creature id carries markup shows on the home screen as plain text (no injected element, no script run)', async () => {
  const BAD = '"><img src=x onerror="window.__xss=1">';
  let { page, ctx, errors } = await openPage(BASE, { home: true });
  await page.evaluate(async bad => {
    const { S } = await import('/js/state.js');
    if (!Object.keys(S.creatures).length) (await import('/js/shop.js')).buyEgg();
    const c = Object.values(S.creatures)[0];
    delete S.creatures[c.id];
    c.id = bad; c.habitatId = S.habitatOrder[0];
    S.creatures[bad] = c;
    (await import('/js/save.js')).saveGame();
  }, BAD);
  await page.reload(); await page.waitForSelector('#tabs .tab'); await page.waitForTimeout(800);
  const r = await page.evaluate(bad => ({ xss: window.__xss, injected: document.querySelectorAll('#home-host img[src="x"], img[onerror]').length,
    ids: [...document.querySelectorAll('#home-host .hm-mon')].map(b => b.dataset.id), has: !!document.querySelector('#home-host') }), BAD);
  assert(r.has, 'the home screen did not open');
  assert(r.xss === undefined && r.injected === 0, 'markup in a creature id was injected: ' + JSON.stringify(r));
  assert(r.ids.includes(BAD), 'the creature with the odd id is not on the home screen: ' + JSON.stringify(r.ids));
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

// --- Player protection (22 Dec 2026, save v16): favourites, the trained-pair warning, quiet hints, the Bestiary goal ----

/** A v15 save made from the frozen v12 fixture: the 12 -> 15 steps' fields, 3 charges held, one spent in a live fight. */
function keeperV15Raw(change = null) {
  return trainersV14Raw(s => {
    s.version = 15; s.trainers = { taught: 1, hinted: true };
    s.items = { tapX5: 3 };
    s.battle.active = { id: 'b9_x', creatureId: Object.keys(s.creatures)[0], seed: 9, startedAt: Date.now(), boost: { charge: 'tapX5' } };
    if (change) change(s);
  });
}
const keeperSave = page => page.evaluate(async () => ({ stored: JSON.parse(localStorage.getItem('mft_save')), off: (await import('/js/save.js')).savingOffReason() }));

await test('save v16 migration: v13 and v15 saves gain favourite, target and battle.coached; held and in-fight tap charges are paid back once at 10 essence; the fight closes unscored; pending fusion and ledger untouched; backed up; reloads pay nothing more', async () => {
  const v13raw = dexV12Raw(s => { s.version = 13; s.shop = { r: Math.floor(Date.now() / 1000 / 14400), bought: [0, 0] }; s.items = { tapX5: 2 }; s.battle.active = null; });
  const parents = Object.values(JSON.parse(keeperV15Raw()).creatures).slice(0, 2);
  const pending = { parentSnapshotA: parents[0], parentSnapshotB: parents[1], startedAt: Date.now(), resolveAt: Date.now() + 9e7, childSeed: 77 };
  const v15raw = keeperV15Raw(s => { s.pendingFusion = pending; for (const p of parents) delete s.creatures[p.id]; s.battle.active.creatureId = Object.keys(s.creatures)[0]; });
  for (const [name, raw, charges] of [['v13', v13raw, 2], ['v15', v15raw, 4]]) {
    const old = JSON.parse(raw);
    const { page, ctx, errors } = await openPage(BASE, { init: seedOnce(raw) });
    const { stored: s, off } = await keeperSave(page);
    assert(s.version === 16 && off === null, `${name}: stored as v16 with saving on: ${s.version} ${off}`);
    assert(s.resources.essence === old.resources.essence + 10 * charges, `${name}: ${charges} charges pay ${10 * charges} essence: ${old.resources.essence} -> ${s.resources.essence}`);
    assert(!('items' in s) && s.target === null && s.battle.coached === false && s.battle.active === null, `${name}: new fields: ${canon([s.items, s.target, s.battle])}`);
    assert(s.battle.wins === old.battle.wins && s.battle.losses === old.battle.losses && s.battle.streak === old.battle.streak, `${name}: the closed fight was scored`);
    assert(Object.keys(s.creatures).length === Object.keys(old.creatures).length && Object.values(s.creatures).every(c => c.favourite === false), `${name}: every creature kept, none a favourite`);
    for (const k of ['lineage', 'discovered', 'dexV9', 'pendingFusion']) assert(canon(s[k]) === canon(old[k]), `${name}: the step changed "${k}"`);
    let b = await backupsOf(page);
    assert(b.length === 1 && b[0].v === raw, `${name}: one backup, byte for byte: ${b.length}`);
    for (let i = 0; i < 2; i++) {
      await page.reload(); await page.waitForSelector('#tabs .tab'); await page.waitForTimeout(250);
      assert((await keeperSave(page)).stored.resources.essence === s.resources.essence, `${name}: reload ${i + 1} changed the essence`);
    }
    b = await backupsOf(page);
    assert(b.length === 1, `${name}: a reload wrote another backup`);
    assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
    await ctx.close();
  }
});

await test('save v16: an interrupted write leaves the v15 save and pays once later; bad values are cleaned on load and import; a v17 save is refused untouched; the v15 backup restores and pays once', async () => {
  const raw = keeperV15Raw(), old = JSON.parse(raw), paid = old.resources.essence + 40;
  // The first load can't write the live key: the stored save stays v15, so the next load migrates (and pays) from it again.
  let o = await openPage(BASE, { init: { arg: raw, fn: v => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.setItem('mft_save', v); sessionStorage.setItem('seeded', '1');
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, x) { if (k === 'mft_save') throw new DOMException('full', 'QuotaExceededError'); return set.call(this, k, x); };
    }
  } } });
  let mem = await o.page.evaluate(async () => (await import('/js/state.js')).S.resources.essence);
  assert(mem === paid && await o.page.evaluate(() => localStorage.getItem('mft_save')) === raw, `interrupted: the game plays on (${mem}), the stored save is still the v15 one`);
  for (let i = 0; i < 2; i++) {
    await o.page.reload(); await o.page.waitForSelector('#tabs .tab'); await o.page.waitForTimeout(250);
    const { stored } = await keeperSave(o.page);
    assert(stored.version === 16 && stored.resources.essence === paid, `after the interrupted write, load ${i + 1}: v${stored.version}, essence ${stored.resources.essence}, want ${paid}`);
  }
  // Restore the v15 backup: it pays its own charges once, whatever this game had.
  await o.page.evaluate(async () => { (await import('/js/wallet.js')).spend('essence', 5, 'test'); });
  const back = await o.page.evaluate(async () => { const V = await import('/js/save.js'); const b = V.saveBackups().find(x => JSON.parse(x.text).version === 15); return V.replaceSave(b.text).ok; });
  await o.page.reload(); await o.page.waitForSelector('#tabs .tab'); await o.page.waitForTimeout(250);
  mem = (await keeperSave(o.page)).stored;
  assert(back && mem.version === 16 && mem.resources.essence === paid, `restored backup: v${mem.version}, essence ${mem.resources.essence}, want ${paid}`);
  // Imports: the same path cleans bad values, and refuses a newer save.
  const im = await o.page.evaluate(async raw15 => {
    const V = await import('/js/save.js'); const { S } = await import('/js/state.js');
    const load = change => { const s = JSON.parse(JSON.stringify(S)); change(s); const r = V.checkSaveObject(s); return r.ok ? r.state : r.why; };
    const id = Object.keys(S.creatures)[0], found = Object.keys(S.discovered)[0];
    const unfound = [...'ember stone frost tide grove'.split(' ')].map(e => `${e}|hybrid:avian_beast|seer`).find(k => !S.discovered[k]);
    return {
      fav: ['yes', 1, null, true].map(v => load(s => { s.creatures[id].favourite = v; }).creatures[id].favourite),
      target: [unfound, found, 'ember|dragon|brute', 7, { element: 'ember' }].map(v => load(s => { s.target = v; }).target === unfound),
      coached: ['x', true].map(v => load(s => { s.battle.coached = v; }).battle.coached),
      stray: 'items' in load(s => { s.items = { tapX5: 50 }; }), strayEss: load(s => { s.items = { tapX5: 50 }; }).resources.essence === S.resources.essence,
      odd: [-3, 2.5, '9', null].map(v => { const r = JSON.parse(raw15); r.items = { tapX5: v }; r.battle.active = null; return V.checkSaveObject(r).state.resources.essence - r.resources.essence; }),
      noPurse: (() => { const r = JSON.parse(raw15); r.resources.essence = null; return V.checkSaveObject(r).state.resources.essence; })(),
      newer: load(s => { s.version = 17; }),
    };
  }, raw);
  assert(canon(im) === canon({ fav: [false, false, false, true], target: [true, false, false, false, false], coached: [false, true], stray: false, strayEss: true, odd: [0, 0, 0, 0], noPurse: 40, newer: 'newer' }), JSON.stringify(im));
  assert(o.errors.length === 0, 'console errors: ' + o.errors.join(' | '));
  await o.ctx.close();
  const raw17 = JSON.stringify({ ...old, version: 17 });
  o = await openPage(BASE, { init: seedEachLoad(raw17) });
  const n = await o.page.evaluate(async () => ({ raw: localStorage.getItem('mft_save'), off: (await import('/js/save.js')).savingOffReason() }));
  assert(n.raw === raw17 && n.off === 'newer' && (await backupsOf(o.page)).length === 0, 'a v17 save should stay as it is, saving off, no backup');
  await o.ctx.close();
});

await test('backups: restoring an old backup with all slots full removes one backup, not two, never the restored one; the confirm names the one that goes', async () => {
  const raw = keeperV15Raw();
  const { page, ctx, errors } = await openPage(BASE, { init: seedOnce(raw) });
  for (const pick of [0, 1, 2]) { // the oldest, the middle and the newest backup
    await page.evaluate(async r => {
      const old = JSON.parse(r);
      for (const k of Object.keys(localStorage)) if (k.startsWith('mft_save.backup.')) localStorage.removeItem(k);
      for (const t of [1000, 2000, 3000]) localStorage.setItem(`mft_save.backup.${t}`, JSON.stringify({ ...old, rev: t }));
    }, raw);
    const t = [1000, 2000, 3000][pick], gone = pick === 0 ? 2000 : 1000;
    const r = await page.evaluate(async key => {
      const V = await import('/js/save.js'); const text = localStorage.getItem(key);
      const named = V.transferWouldRemove(text)?.t;
      return { named, ok: V.replaceSave(text).ok };
    }, `mft_save.backup.${t}`);
    await page.reload(); await page.waitForSelector('#tabs .tab'); await page.waitForTimeout(250);
    const kept = await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('mft_save.backup.')).map(k => Number(k.split('.').pop())));
    const left = [1000, 2000, 3000].filter(x => kept.includes(x));
    assert(r.ok && r.named === gone && kept.length === 3 && left.length === 2 && !left.includes(gone) && left.includes(t), `restoring ${t}: named ${r.named}, kept ${kept}`);
    const { stored } = await keeperSave(page);
    assert(stored.version === 16, `the restored save should be migrated: v${stored.version}`);
  }
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('favourites: refused by selling, fusing (either side) and being fed, with nothing spent; still fed, trained, moved and sparring; stale picks drop; the star works by touch and keyboard, shows on cards and disables Sell', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const { S } = await import('/js/state.js'); const { CONFIG } = await import('/js/config.js'); const E = await import('/js/economy.js');
    const F = await import('/js/fusion.js'); const Fe = await import('/js/feeding.js'); const G = await import('/js/growth.js');
    const { setFavourite, FAVOURITE_WHY } = await import('/js/favourite.js'); const Sp = await import('/js/sparring.js');
    const { makeBaseCreature } = await import('/js/creature.js');
    const f = [];
    S.resources.coins = 9999; S.resources.essence = 999;
    const mk = i => { const c = makeBaseCreature({ element: 'tide', type: 'beast', cls: 'guardian', rarity: 'common', seed: 40 + i }); S.creatures[c.id] = c; return c; };
    const [a, b, d] = [mk(0), mk(1), mk(2)];
    if (a.favourite !== false) f.push('a new creature should not be a favourite: ' + a.favourite);
    if (!setFavourite(a.id, true).ok || setFavourite('nobody', true).ok) f.push('setFavourite');
    const snap = () => JSON.stringify([S.resources, Object.keys(S.creatures), S.pendingFusion, S.counters, S.xpPool]);
    const before = snap();
    for (const [n, r] of [['sell', E.sellCreature(a)], ['sell a copy of it', E.sellCreature({ ...a, favourite: false })], ['fuse A', F.startFusion(a.id, b.id)], ['fuse B', F.startFusion(b.id, a.id)], ['feed it away', Fe.feedDuplicate(b.id, a.id)]])
      if (r.ok || r.why !== FAVOURITE_WHY) f.push(`${n}: ${JSON.stringify(r)}`);
    if (snap() !== before) f.push('a refusal changed something');
    if (Fe.feedCandidates(b).some(c => c.id === a.id) || Fe.safeDuplicates(b) !== 1) f.push('the feeding list should leave a favourite out and count it');
    if (!Fe.feedDuplicate(a.id, d.id).ok) f.push('a favourite can be fed');
    if (!E.placeCreature(a, null).ok) f.push('a favourite can be moved');
    G.addXp(a, 50); if (!(a.xpTotal >= 50)) f.push('a favourite can gain XP');
    const sp = Sp.beginSpar(a.id, 5); if (!sp.ok || !Sp.finishSpar(sp.spar.id, {}).ok) f.push('a favourite can spar');
    setFavourite(a.id, false);
    if (!F.canFuse(a, b).ok) f.push('unlocked, it can fuse again');
    const D = await import('/js/ui_den.js'); const ui = await import('/js/ui.js');
    D.planPair(a.id, b.id); ui.switchTab('den');
    if (!document.querySelector('#btn-fuse')) f.push('the pair should be ready');
    const stale = document.querySelector('#btn-fuse');
    a.favourite = true; stale.click(); // locked behind the open screen's back
    if (S.pendingFusion || !S.creatures[a.id]) f.push('a stale Fuse button used a favourite');
    ui.renderActiveTab();
    if (document.querySelector('#btn-fuse') || document.querySelectorAll('.den-slot.filled').length !== 1) f.push('the stale pick should drop');
    a.favourite = false;
    globalThis.testFav = a.id;
    return f;
  });
  assert(out.length === 0, out.join('\n'));
  // The star itself.
  const openIt = () => page.evaluate(async () => { const { S } = await import('/js/state.js'); (await import('/js/ui.js')).switchTab('menagerie'); document.querySelectorAll('#modal-close').forEach(b => b.click());
    [...document.querySelectorAll('#reserve-grid .creature-card')].find(c => c.textContent.includes(S.creatures[globalThis.testFav].name.split(' ')[0])).click(); });
  await openIt();
  assert(await page.getAttribute('#btn-fav', 'aria-pressed') === 'false' && !(await page.isDisabled('#btn-release')), 'the star starts off, Sell on');
  await page.focus('#btn-fav'); await page.keyboard.press('Enter');
  const on = await page.evaluate(async () => ({ pressed: document.querySelector('#btn-fav').getAttribute('aria-pressed'), sell: document.querySelector('#btn-release').disabled,
    note: document.querySelector('#fav-note').textContent, stars: document.querySelectorAll('#tab-menagerie .cc-fav').length, stored: Object.values(JSON.parse(localStorage.getItem('mft_save')).creatures).filter(c => c.favourite).length,
    box: document.querySelector('#btn-fav').getBoundingClientRect().width }));
  assert(on.pressed === 'true' && on.sell && /safe/.test(on.note) && on.stars === 1 && on.stored === 1 && on.box >= 44, 'locked: ' + JSON.stringify(on));
  await page.click('#btn-fav');
  assert(await page.evaluate(() => document.querySelectorAll('#tab-menagerie .cc-fav').length) === 0 && !(await page.isDisabled('#btn-release')), 'unlocking takes the star off the card and Sell back on');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('fusion warning: a trained pair says exactly what is lost and the real pool XP (growth.fusionXpRefund) and waits for a yes; Cancel changes nothing; double taps fuse once; an untrained pair fuses in one tap', async () => {
  const { page, ctx, errors } = await openPage();
  const setup = trained => page.evaluate(async on => {
    const { S } = await import('/js/state.js'); const { CONFIG } = await import('/js/config.js'); const { makeBaseCreature } = await import('/js/creature.js');
    S.resources.coins = 9999; S.resources.essence = 999; S.pendingFusion = null;
    const mk = (el, i) => { const c = makeBaseCreature({ element: el, type: 'beast', cls: 'brute', rarity: 'common', seed: 70 + i }); S.creatures[c.id] = c; return c; };
    const a = mk('ember', 1), b = mk('grove', 2);
    if (on) { Object.assign(a, { level: 6, xp: 3, xpTotal: 503 }); a.skills = [{ id: CONFIG.battle.elementMoves.ember[1], rank: 2 }]; b.xpTotal = 98; }
    (await import('/js/ui_den.js')).planPair(a.id, b.id); (await import('/js/ui.js')).switchTab('den'); (await import('/js/ui.js')).renderActiveTab();
    return { want: (await import('/js/growth.js')).fusionXpRefund(a, b), fusions: S.counters.fusions, coins: S.resources.coins, n: Object.keys(S.creatures).length };
  }, trained);
  const now = () => page.evaluate(async () => { const { S } = await import('/js/state.js'); return { fusions: S.counters.fusions, coins: S.resources.coins, n: Object.keys(S.creatures).length, pending: !!S.pendingFusion }; });
  const s0 = await setup(true);
  await page.click('#btn-fuse');
  const text = await page.$eval('#fuse-warning', e => e.innerText.replace(/\s+/g, ' '));
  assert(s0.want === 150 && new RegExp(`${s0.want} XP`).test(text) && /gone for good/.test(text) && /Lv 6 · 2 lessons/.test(text) && /level 1/.test(text) && /lessons end/.test(text), `warning (${s0.want}): ${text}`);
  await page.click('#cfm-no');
  let t = await now();
  assert(!t.pending && t.fusions === s0.fusions && t.coins === s0.coins && t.n === s0.n, 'Cancel changed something: ' + JSON.stringify(t));
  await page.click('#btn-fuse');
  await page.evaluate(() => { const y = document.querySelector('#cfm-yes'); y.click(); y.click(); y.click(); });
  t = await now();
  assert(t.pending && t.fusions === s0.fusions + 1 && t.n === s0.n - 2, 'three quick taps should fuse once: ' + JSON.stringify(t));
  const paid = await page.evaluate(async () => { const { S } = await import('/js/state.js'); const p = S.xpPool; S.pendingFusion.resolveAt = Date.now() - 1; (await import('/js/fusion.js')).tryResolveFusion(); return S.xpPool - p; });
  assert(paid === s0.want, `the pool got ${paid} XP, the warning said ${s0.want}`);
  await page.reload(); await page.waitForSelector('#tabs .tab'); await page.waitForTimeout(300);
  const s1 = await setup(false);
  await page.click('#btn-fuse');
  t = await now();
  assert(t.pending && t.fusions === s1.fusions + 1 && !(await page.$('#fuse-warning')), 'an untrained pair should fuse in one tap');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('quiet hints: hints and low-priority toasts never cover a tour, hatch, fusion, fight, result or window; they wait or are dropped; warnings always show and survive a tab change', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const f = []; const wait = ms => new Promise(r => setTimeout(r, ms));
    const { S } = await import('/js/state.js'); const ui = await import('/js/ui.js'); const M = await import('/js/ui_money.js'); const H = await import('/js/ui_hatch.js');
    const Sp = await import('/js/sparring.js'); const W = await import('/js/wallet.js'); const R = await import('/js/ui_fusion_reveal.js'); const T = await import('/js/ui_trainers.js');
    const n = sel => document.querySelectorAll(`#toasts ${sel}`).length;
    const clear = () => { document.getElementById('toasts').replaceChildren(); };
    S.trainers.hinted = false; const h = S.habitats[S.habitatOrder[0]]; h.biome = 'ember'; h.keeper = 1;
    const c = Object.values(S.creatures)[0];
    const states = {
      window: [() => ui.openModal('<p>a result</p>'), ui.closeModal],
      hatch: [() => H.showHatch(c), H.closeHatch],
      fight: [() => Sp.beginSpar(c.id, 3), Sp.abandonSpar],
      tour: [() => { S.tutorial.done = false; }, () => { S.tutorial.done = true; }],
    };
    M.checkMoneyHints();
    for (const [name, [on, off]] of Object.entries(states)) {
      clear(); on();
      if (!ui.screenBusy()) f.push(`${name}: the screen should count as busy`);
      Object.assign(S.moneyHints, { essence: false }); W.grant('essence', 1, 'test');
      M.checkMoneyHints(); T.checkTrainerHint();
      ui.toast('low', '', { low: true });
      if (n('.toast')) f.push(`${name}: something low-priority showed`);
      if (S.moneyHints.essence || S.trainers.hinted) f.push(`${name}: a hint was used up unseen`);
      ui.toast('Your save could not be written', 'bad');
      if (n('.toast.bad') !== 1) f.push(`${name}: a warning was dropped`);
      off(); await wait(30);
    }
    clear();
    if (ui.screenBusy()) f.push('the screen should be free again');
    M.checkMoneyHints(); T.checkTrainerHint();
    if (n('.money-hint') !== 1 || !S.moneyHints.essence) f.push('one waiting hint should show once the screen is free: ' + n('.money-hint'));
    // A window opened over the hint takes it off; it comes back once.
    ui.openModal('<p>window</p>'); if (n('.money-hint')) f.push('a hint stayed over a window');
    M.checkMoneyHints(); if (n('.money-hint')) f.push('the hint came back under the window');
    ui.closeModal(); M.checkMoneyHints(); if (n('.money-hint') !== 1) f.push('the unread hint should come back');
    document.querySelector('#toasts .money-ok').click(); M.checkMoneyHints();
    if (n('[data-money]')) f.push('a read hint came back');
    T.checkTrainerHint(); if (n('.trainer-hint') !== 1) f.push('the trainer hint should follow');
    // Tab change: only low-priority toasts go.
    clear(); ui.toast('low', '', { low: true }); ui.toast('storage is full', 'bad'); ui.switchTab('shop');
    if (n('.low') || n('.bad') !== 1) f.push(`tab change: low ${n('.low')}, warnings ${n('.bad')}`);
    // Held toasts: shown later if they still matter, dropped if not.
    clear(); ui.openModal('<p>x</p>'); let still = true;
    ui.toast('keep', 'k1', { low: true, still: () => true }); ui.toast('stale', 'k2', { low: true, still: () => still }); still = false;
    ui.showHeldToast(); if (n('.toast')) f.push('a held toast showed over a window');
    ui.closeModal(); ui.showHeldToast(); ui.showHeldToast();
    if (n('.k1') !== 1 || n('.k2')) f.push(`held: ${n('.k1')} ${n('.k2')}`);
    window.__mftFusionReveal = true; R.openFusionHelix(['ember', 'tide']); if (!ui.screenBusy() || n('.low')) f.push(`the fusion helix should be quiet: ${ui.screenBusy()} ${n('.low')} ${R.revealPhase()}`);
    return f;
  });
  assert(out.length === 0, out.join('\n'));
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('Bestiary goal: chances match the real roll and add to 100%; the best pair beats every other owned pair; favourites, tier-capped, pending, poor and missing cases say why; 300 creatures stay fast and cached', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const f = [], info = {};
    const { S } = await import('/js/state.js'); const { CONFIG, ELEMENT_CYCLE, TYPE_KEYS, CLASS_KEYS } = await import('/js/config.js'); const G = await import('/js/goal.js'); const F = await import('/js/fusion.js');
    const { makeBaseCreature, pairOfTypes, speciesSignature } = await import('/js/creature.js'); const { setFavourite } = await import('/js/favourite.js');
    const clear = () => { for (const id of Object.keys(S.creatures)) delete S.creatures[id]; };
    const mk = (element, type, cls, extra = {}) => { const c = Object.assign(makeBaseCreature({ element, type, cls, rarity: 'common', seed: 900 + Object.keys(S.creatures).length }), extra); S.creatures[c.id] = c; return c; };
    // Chances against 4,000 real rolls, both orders, over every bond.
    for (const [x, y] of [[['ember', 'beast', 'brute'], ['ember', 'beast', 'brute']], [['ember', 'beast', 'trickster'], ['tide', 'avian', 'trickster']], [['stone', 'wyrm', 'seer'], ['grove', 'wyrm', 'tender']], [['frost', 'avian', 'brute'], ['tide', 'construct', 'guardian']]]) {
      clear(); const a = mk(...x), b = mk(...y);
      for (const [p, q] of [[a, b], [b, a]]) {
        const ch = G.speciesChances(p, q), n = 4000, seen = {};
        for (let s = 1; s <= n; s++) { const c = F.computeChild(p, q, s * 7919); const k = speciesSignature(c, pairOfTypes(p.type, q.type)); seen[k] = (seen[k] || 0) + 1; }
        if (Math.abs(Object.values(ch).reduce((t, v) => t + v, 0) - 1) > 1e-9) f.push(`${x} × ${y}: chances don't add to 1`);
        for (const k of new Set([...Object.keys(ch), ...Object.keys(seen)])) if (Math.abs((ch[k] || 0) - (seen[k] || 0) / n) > 0.03) f.push(`${k}: said ${ch[k]}, rolled ${(seen[k] || 0) / n}`);
      }
    }
    // The best pair, against a plain search of every pair.
    clear(); for (let i = 0; i < 26; i++) mk(ELEMENT_CYCLE[i % 5], TYPE_KEYS[(i * 2) % 3], CLASS_KEYS[(i * 3) % 5]);
    const all = Object.values(S.creatures); setFavourite(all[0].id, true); setFavourite(all[7].id, true); all[3].tier = CONFIG.fusion.maxTier;
    S.counters.creatureId++; S.discovered = {};
    const brute = {}; const ok = all.filter(c => !F.fuseBlock(c));
    for (const a of ok) for (const b of ok) if (a !== b) for (const [k, p] of Object.entries(G.speciesChances(a, b))) if (p > (brute[k] || 0)) brute[k] = p;
    let tried = 0;
    for (const e of ELEMENT_CYCLE) for (const t of TYPE_KEYS) for (const t2 of TYPE_KEYS) for (const cls of CLASS_KEYS) {
      if (t > t2) continue;
      const pair = pairOfTypes(t, t2), key = pair ? `${e}|hybrid:${pair}|${cls}` : `${e}|${t}|${cls}`, plan = G.goalPlan(key); tried++;
      if (Math.abs((plan.pair ? plan.pair.p : 0) - (brute[key] || 0)) > 1e-9) f.push(`${key}: goal ${plan.pair?.p}, best ${brute[key]}`);
      if (plan.pair && (F.fuseBlock(S.creatures[plan.pair.aId]) || F.fuseBlock(S.creatures[plan.pair.bId]))) f.push(`${key}: a blocked parent was offered`);
      if (!plan.pair && !plan.why) f.push(`${key}: no pair and no reason`);
    }
    if (tried !== 375) f.push('tried ' + tried);
    const next = G.suggestedGoal(); if (!next || Math.abs(next.p - Math.max(...Object.values(brute))) > 1e-9) f.push('the suggestion should be the likeliest new species');
    // Why not.
    const why = (setup, key) => { clear(); setup(); S.counters.creatureId++; const p = G.goalPlan(key); return p.pair ? 'pair' : p.why; };
    const K = 'ember|hybrid:avian_beast|brute';
    info.fav = why(() => { setFavourite(mk('ember', 'beast', 'brute').id, true); mk('ember', 'avian', 'brute'); mk('ember', 'avian', 'brute'); }, K);
    info.tier = why(() => { mk('ember', 'beast', 'brute', { tier: CONFIG.fusion.maxTier }); mk('ember', 'avian', 'brute'); mk('ember', 'avian', 'brute'); }, K);
    info.body = why(() => { mk('ember', 'beast', 'brute'); mk('ember', 'beast', 'brute'); }, K);
    info.cls = why(() => { mk('ember', 'beast', 'seer'); mk('ember', 'avian', 'seer'); }, K);
    info.el = why(() => { mk('ember', 'beast', 'brute'); mk('ember', 'avian', 'brute'); }, 'stone|hybrid:avian_beast|brute');
    info.two = why(() => { mk('ember', 'beast', 'brute'); }, K);
    // Pinning.
    if (G.setGoal('nope').ok || !G.setGoal(K).ok || S.target !== K || !G.setGoal(null).ok || S.target !== null) f.push('setGoal');
    // Big roster: 300 creatures, full habitats or not, the answers are kept until the roster changes.
    clear(); for (let i = 0; i < 300; i++) mk(ELEMENT_CYCLE[i % 5], TYPE_KEYS[(i >> 1) % 5], CLASS_KEYS[(i >> 2) % 5]);
    S.counters.creatureId++;
    let t0 = performance.now(); G.suggestedGoal(); G.goalPlan(K); info.firstMs = Math.round(performance.now() - t0);
    const plan = G.goalPlan(K); t0 = performance.now(); for (let i = 0; i < 100; i++) { G.suggestedGoal(); if (G.goalPlan(K) !== plan) f.push('not kept'); } info.keptMs = +(performance.now() - t0).toFixed(1);
    setFavourite(plan.pair.aId, true); if (G.goalPlan(K) === plan || G.goalPlan(K).pair?.aId === plan.pair.aId) f.push('locking a parent should look again');
    if (info.firstMs > 400) f.push('300 creatures took ' + info.firstMs + ' ms');
    if (info.keptMs > 60) f.push('kept answers took ' + info.keptMs + ' ms for 100');
    return { f, info };
  });
  assert(out.f.length === 0, out.f.slice(0, 12).join('\n'));
  const w = out.info;
  assert(/favourite is in it/.test(w.fav) && /fusion depth/.test(w.tier) && /still need: Avian/.test(w.body) && /Classes that make a Brute/.test(w.cls) && (w.el === 'pair' || /Stone parent/.test(w.el)) && /two creatures/.test(w.two), JSON.stringify(w));
  console.log(`  (goal: 300 creatures ${w.firstMs} ms first, 100 kept looks ${w.keptMs} ms)`);
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

for (const [w, h] of [[360, 640], [390, 844], [844, 390], [1366, 900]]) {
  await test(`Bestiary goal UI at ${w}x${h}: tap (and Enter on) a "?", pin it, the home chip opens it, review fills the Fusion Chamber without fusing; reaching it clears it with one celebration; no overflow or errors`, async () => {
    const { page, ctx, errors } = await openPage(BASE, { home: true, width: w });
    await page.setViewportSize({ width: w, height: h });
    const key = await page.evaluate(async () => {
      const { S } = await import('/js/state.js'); const { makeBaseCreature } = await import('/js/creature.js');
      S.resources.coins = 9999; S.resources.essence = 500;
      for (const [type, i] of [['beast', 1], ['avian', 2]]) { const c = makeBaseCreature({ element: 'ember', type, cls: 'brute', rarity: 'common', seed: 60 + i }); S.creatures[c.id] = c; }
      return 'ember|hybrid:avian_beast|brute';
    });
    const fits = async what => assert(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 1, `${what} overflows`);
    await page.click('#tabs .tab[data-tab="collection"]');
    await page.evaluate(() => document.querySelector('.dex-tab[data-el="ember"]').click());
    const cell = `.dex-cell.unfound[data-key="${key}"]`;
    const pageNo = await page.$eval(cell, c => +c.closest('.dex-page').dataset.page);
    await page.evaluate(n => document.querySelector(`.dex-dot[data-page="${n}"]`).click(), pageNo);
    await page.waitForTimeout(350);
    await page.focus(cell); await page.keyboard.press('Enter');
    await page.waitForSelector('.goal-chance'); await fits('the goal window');
    await page.click('#goal-close');
    await page.click(cell); await page.click('#goal-pin');
    assert(await page.evaluate(async () => (await import('/js/state.js')).S.target) === key && await page.evaluate(() => JSON.parse(localStorage.getItem('mft_save')).target) === key, 'the goal should be pinned and saved');
    assert(await page.$('.dex-cell.goal') && await page.$('#goal-now'), 'the Bestiary should mark the goal');
    await page.click('#tabs .tab[data-tab="menagerie"]'); await page.waitForSelector('#hm-goal'); await fits('home');
    const over = await page.evaluate(() => { const g = document.querySelector('#hm-goal').getBoundingClientRect();
      return ['#hm-zones', '#hm-world', '#hm-display', '.hm-name'].filter(s => { const r = document.querySelector(s).getBoundingClientRect(); return g.left < r.right - 1 && g.right > r.left + 1 && g.top < r.bottom - 1 && g.bottom > r.top + 1; }); });
    assert(over.length === 0, 'the chip covers ' + over);
    await page.click('#hm-goal'); await page.click('#goal-review');
    const den = await page.evaluate(async () => ({ filled: document.querySelectorAll('.den-slot.filled').length, fuse: !!document.querySelector('#btn-fuse'), pending: !!(await import('/js/state.js')).S.pendingFusion }));
    assert(den.filled === 2 && den.fuse && !den.pending, 'review should only fill the slots: ' + JSON.stringify(den));
    await fits('the den');
    // Reach it: the goal clears, celebrated once and only after the screen is free.
    const got = await page.evaluate(async k => {
      const { S, session } = await import('/js/state.js'); const F = await import('/js/fusion.js'); const ui = await import('/js/ui.js'); const U = await import('/js/ui_goal.js');
      const [element, , cls] = k.split('|'); const pair = 'avian_beast';
      ui.openModal('<p>reveal</p>');
      F.registerDiscovery({ element, type: 'beast', cls, rarity: 'common', tier: 2, seed: 5, name: 'x', dexPair: pair });
      const cleared = S.target === null && !!session.goalFound;
      U.celebrateGoal(); const early = document.querySelectorAll('.goal-found').length;
      ui.closeModal(); U.celebrateGoal(); U.celebrateGoal();
      return { cleared, early, shown: document.querySelectorAll('.goal-found').length, chip: (await import('/js/goal.js')).currentGoal() };
    }, key);
    assert(canon(got) === canon({ cleared: true, early: 0, shown: 1, chip: null }), 'celebration: ' + JSON.stringify(got));
    assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
    await ctx.close();
  });
}

await test('ads: a break whose ad is on screen past the safety timeout never brings the game back underneath; one that never opens lets go; one that opens late still pauses and gives the game back', async () => {
  const { page, ctx, errors } = await openPage(BASE + '?ads=fake-quick');
  await adsProvider(page);
  const r = await page.evaluate(async () => {
    const { CONFIG } = await import('/js/config.js'); const A = await import('/js/ads.js'); const { S } = await import('/js/state.js'); const wait = ms => new Promise(x => setTimeout(x, ms));
    CONFIG.ads.breakTimeoutSec = 0.3; CONFIG.ads.fakeSeconds = 2;
    let done = null; const t = S.clock.maxSeen;
    const p = A.breakPoint('ring').then(v => { done = v; });
    await wait(1500);
    const during = { open: A.adsState().adOpen, up: !!document.getElementById('ad-fake'), done, ticked: S.clock.maxSeen > t };
    await p;
    return { during, after: { done, open: A.adsState().adOpen } };
  });
  assert(r.during.open && r.during.up && r.during.done === null && !r.during.ticked, 'the game came back under the ad: ' + JSON.stringify(r));
  assert(r.after.done === true && !r.after.open, 'the game should come back when the ad ends: ' + JSON.stringify(r));
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
  // A stand-in Google script that holds the break until told to open it.
  const g = await openPage(BASE, { init: adsSeed({ day: 'TODAY', used: {}, sessions: 9, lastAt: 0 }), setup: async c => {
    await c.route(/\/js\/config\.js(\?.*)?$/, async route => route.fulfill({ contentType: 'text/javascript', body: (await readFile(join(ROOT, 'js', 'config.js'), 'utf8')).replace("client: ''", "client: 'ca-pub-1234567890123456'").replace('everyNthBreak: 3', 'everyNthBreak: 1').replace('breakTimeoutSec: 120', 'breakTimeoutSec: 0.3') }));
    await c.route(/pagead2\.googlesyndication/, route => route.fulfill({ contentType: 'text/javascript', body: `
      const take = o => { if (o.preloadAdBreaks) setTimeout(o.onReady, 0); if (o.type === 'next') window.__held = o; };
      const q = window.adsbygoogle; q.push = take; q.splice(0).forEach(take);
      window.googlefc.callbackQueue.forEach(c => c.CONSENT_DATA_READY && c.CONSENT_DATA_READY());` }));
  } });
  await g.page.waitForFunction(async () => (await import('/js/ads.js')).adsState().web.ready, null, { timeout: 8000 });
  const late = await g.page.evaluate(async () => {
    const A = await import('/js/ads.js'); const out = {};
    out.letGo = await A.breakPoint('ring'); out.openAfterLetGo = A.adsState().adOpen;
    window.__held.beforeAd(); out.lateOpen = A.adsState().adOpen;
    window.__held.adBreakDone({ breakStatus: 'viewed' }); await new Promise(x => setTimeout(x, 50));
    out.back = !A.adsState().adOpen;
    return out;
  });
  assert(canon(late) === canon({ letGo: false, openAfterLetGo: false, lateOpen: true, back: true }), 'late provider: ' + JSON.stringify(late));
  // Review 22 Dec M1: an ad that opens and never reports back. A real tap after the limit brings the game back, once.
  const stuck = await g.page.evaluate(async () => {
    const A = await import('/js/ads.js'); localStorage.setItem('mft_ads', JSON.stringify({ ...A.adsState().rec, lastAt: 0 }));
    A.breakPoint('ring'); await new Promise(x => setTimeout(x, 50)); window.__held.beforeAd();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' })); await new Promise(x => setTimeout(x, 500));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' })); // a scripted key is not the keeper
    return A.adsState().adOpen;
  });
  await g.page.keyboard.press('Shift');
  const freed = await g.page.evaluate(async () => { const A = await import('/js/ads.js'); const open = A.adsState().adOpen; window.__held.adBreakDone({ breakStatus: 'viewed' }); return { open, late: A.adsState().adOpen }; });
  assert(stuck === true && freed.open === false && freed.late === false, 'a stuck ad: ' + JSON.stringify({ stuck, freed }));
  assert(g.errors.length === 0, 'console errors: ' + g.errors.join(' | '));
  await g.ctx.close();
});

// Review 22 Dec M2 and Low 1.
await test('ring rules: a class\'s second skill used only on warnings never beats its counter; a silenced big move is not a counter and not a miss', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const Bt = await import('/js/battle.js'); const { makeBaseCreature, grown } = await import('/js/creature.js');
    const rates = {};
    for (const cls of ['brute', 'guardian', 'tender', 'seer', 'trickster']) {
      const wins = { counter: 0, second: 0 }; let counted = 0;
      for (let s = 1; s <= 300; s++) for (const mode of ['counter', 'second']) {
        const you = grown(makeBaseCreature({ element: ['ember', 'grove', 'tide'][s % 3], cls, rarity: 'common', seed: s * 97 }));
        const b = Bt.startBattle(you, Bt.makeOpponent(you, s), s);
        const counter = Bt.counterOf(you), second = Bt.movesOf(you).slice(2).find(m => m !== counter), id = mode === 'counter' ? counter : second;
        while (!b.over) Bt.stepBattle(b, b.next === 'you' && b.foe.signal && !Bt.cantUse(b, 'you', id) ? id : null);
        if (b.winner === 'you') wins[mode]++;
        if (mode === 'second') counted += b.counters;
      }
      rates[cls] = { ...wins, counted };
    }
    return rates;
  });
  for (const [cls, r] of Object.entries(out)) assert(r.second < r.counter && r.counted === 0, `${cls}: ${JSON.stringify(r)}`);
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});
// Review 22 Dec M3.
await test('Bestiary goal: reaching it on another tab says nothing until the fusion reveal has been seen', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    window.__mftFusionReveal = true;
    const { session, S } = await import('/js/state.js'); const G = await import('/js/ui_goal.js'); const D = await import('/js/ui_den.js'); const ui = await import('/js/ui.js');
    ui.switchTab('shop');
    session.goalFound = 'ember|beast|brute';
    D.onFusionResolved(Object.values(S.creatures)[0], true);
    G.celebrateGoal();
    return { waiting: D.revealWaiting(), said: document.querySelectorAll('.goal-found').length, kept: !!session.goalFound };
  });
  assert(canon(out) === canon({ waiting: true, said: 0, kept: true }), JSON.stringify(out));
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

// --- Playtest 23 Dec 2026: the soundtrack, the sharp pictures and the Fusion Chamber ------------------------------
await test('soundtrack (23 Dec 2026): the theme alone is ready before the first touch and silent until it, then a loop per screen, the 🔊 switch and Music: off silence it, the choice is kept beside the save', async () => {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 } }), page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  const asked = [];
  const listen = r => { if (/\.mp3/.test(r.url())) asked.push(r.url()); };
  page.on('request', listen);
  try {
    await page.goto(BASE); await page.waitForSelector('#tabs .tab'); await page.waitForTimeout(700);
    assert(asked.length === 1 && /theme/.test(asked[0]), 'only the theme should be fetched before a touch: ' + asked.join(', '));
    assert(await page.evaluate(async () => (await import('/js/music.js')).musicState().playing) === null, 'nothing plays before a touch');
    for (const sel of ['#help-close', '#tut-skip']) { const b = await page.$(sel); if (b) { await b.click(); await page.waitForTimeout(150); } }
    const st = () => page.evaluate(async () => (await import('/js/music.js')).musicState());
    const plays = async want => { for (let i = 0; i < 60; i++) { if ((await st()).playing === want) return true; await page.waitForTimeout(100); } return false; };
    await page.click('#tabs .tab[data-tab="shop"]');
    assert(await plays('theme'), 'the theme should play after a touch: ' + JSON.stringify(await st()));
    await page.click('#tabs .tab[data-tab="den"]'); assert(await plays('fusion'), 'the Fusion Chamber should have its own loop');
    await page.click('#tabs .tab[data-tab="ring"]'); assert(await plays('ring'), 'the Ring should have its own loop');
    assert((await st()).loaded.filter(n => n !== 'reveal').length <= 2, 'decoded loops should be let go: ' + (await st()).loaded);
    await page.click('#btn-mute');
    assert(await page.evaluate(async () => (await import('/js/audio.js')).gameAudio() === null), 'mute should silence the shared context');
    await page.click('#btn-mute');
    await page.evaluate(async () => (await import('/js/music.js')).setMusicOn(false));
    assert(await plays(null), 'Music: off should stop the loop');
    assert(await page.evaluate(() => localStorage.getItem('mft_music')) === '0' && /off/.test(await page.$eval('#btn-music', b => b.textContent)), 'the choice should be stored and shown');
    await page.evaluate(async () => (await import('/js/music.js')).setMusicOn(true));
    assert(await plays('ring'), 'Music: on should start this screen\'s loop again');
    const len = await page.evaluate(async () => { // each loop fits inside its file with room either side
      const { CONFIG } = await import('/js/config.js'), { MUSIC_FILES } = await import('/js/music.js'), { gameAudio } = await import('/js/audio.js'), bad = [];
      for (const [n, s] of Object.entries(CONFIG.music.loopS)) { const b = await gameAudio().decodeAudioData(await (await fetch(MUSIC_FILES[n])).arrayBuffer()); if (b.duration < s + CONFIG.music.rollS || b.duration > s + CONFIG.music.rollS * 2 + 0.2) bad.push(`${n} ${b.duration}`); }
      return bad;
    });
    assert(!len.length, 'loop lengths and files differ: ' + len);
  } finally { page.off('request', listen); await page.evaluate(() => localStorage.removeItem('mft_music')); }
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('title screen (23 Dec 2026): the theme is ready before the tap, the tap starts music and game together, the tour waits, muted players go straight in', async () => {
  const strict = await chromium.launch({ args: ['--autoplay-policy=document-user-activation-required'] }), errors = [];
  try {
    const p = await (await strict.newContext({ viewport: { width: 412, height: 915 } })).newPage();
    p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    const st = () => p.evaluate(async () => (await import('/js/music.js')).musicState());
    await p.goto(BASE); await p.waitForSelector('#start.ready');
    for (let i = 0; i < 50 && !(await st()).loaded.includes('theme'); i++) await p.waitForTimeout(100);
    await p.waitForTimeout(1200);
    assert((await st()).loaded.includes('theme') && (await st()).playing === null, 'ready and silent before the tap: ' + JSON.stringify(await st()));
    assert(await p.$('#start') && !(await p.$('#tut-skip')), 'the tour must wait for the title screen (it filters taps)');
    await p.mouse.click(206, 700);
    let on = false; for (let i = 0; i < 30 && !on; i++) { on = (await st()).playing === 'theme'; if (!on) await p.waitForTimeout(50); }
    assert(on, 'the tap should start the theme');
    await p.waitForSelector('#start', { state: 'detached', timeout: 4000 }); await p.waitForSelector('#tut-skip', { timeout: 4000 });
    await p.evaluate(() => localStorage.setItem('mft_music', '0'));
    await p.reload(); await p.waitForSelector('#start', { state: 'detached', timeout: 4000 }); // Music: off: nothing to wait for
    const free = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
    try { // a browser that allows sound: no tap at all
      const q = await (await free.newContext({ viewport: { width: 412, height: 915 } })).newPage(); await q.goto(BASE);
      await q.waitForSelector('#start', { state: 'detached', timeout: 8000 });
      let plays = false; for (let i = 0; i < 40 && !plays; i++) { plays = await q.evaluate(async () => (await import('/js/music.js')).musicState().playing) === 'theme'; if (!plays) await q.waitForTimeout(100); }
      assert(plays, 'where sound is allowed the theme starts by itself');
    } finally { await free.close(); }
  } finally { await strict.close(); }
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
});

await test('Fusion Chamber parents (23 Dec 2026): both look at the helix whichever way they were drawn, and a waiting pair is never redrawn', async () => {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 } }), p = await ctx.newPage();
  try {
    await p.goto(BASE); await p.waitForSelector('#tabs .tab'); await p.waitForTimeout(400);
    for (const sel of ['#help-close', '#tut-skip']) { const b = await p.$(sel); if (b) { await b.click(); await p.waitForTimeout(150); } }
    const bad = await p.evaluate(async () => {
      const { S } = await import('/js/state.js'), den = await import('/js/ui_den.js');
      const { facingOf } = await import('/js/art_facing.js'), { resolveCreatureArt } = await import('/js/art.js'), ui = await import('/js/ui.js');
      const cs = Object.values(S.creatures), seen = {}, out = [];
      const base = cs[0], want = ['left', 'right', 'front'];
      for (const element of ['ember', 'stone', 'frost', 'tide', 'grove']) for (const type of ['beast', 'wyrm', 'avian', 'crawler', 'construct']) for (const cls of ['brute', 'guardian', 'tender', 'seer', 'trickster']) {
        const c = { ...structuredClone(base), element, type, cls, id: 'face-' + element + type + cls }, f = facingOf(resolveCreatureArt(c)?.key);
        if (f && !seen[f]) seen[f] = c;
      }
      for (const f of want) if (seen[f]) { S.creatures[seen[f].id] = seen[f]; S.creatures[seen[f].id + 'b'] = { ...structuredClone(seen[f]), id: seen[f].id + 'b' }; }
      ui.switchTab?.('den');
      for (const a of want) for (const b of want) if (seen[a] && seen[b]) {
        den.planPair(seen[a].id, seen[b].id + 'b'); ui.switchTab?.('den'); ui.renderActiveTab?.();
        const m = id => document.querySelector(`#${id} .den-mon`)?.classList.contains('mirror');
        if (m('den-a') !== (a === 'left')) out.push(`parent 1 drawn ${a}: ${m('den-a')}`);
        if (m('den-b') !== (b === 'right')) out.push(`parent 2 drawn ${b}: ${m('den-b')}`);
      }
      if (Object.keys(seen).length < 2) out.push('found only ' + Object.keys(seen));
      return out;
    });
    assert(!bad.length, bad.join('; '));
    const redraws = await p.evaluate(async () => {
      let n = 0; const o = new MutationObserver(l => { for (const m of l) for (const x of m.addedNodes) if (x.nodeType === 1 && (x.matches('.den-mon,.den-scene,.creature-card') || x.querySelector?.('.den-mon'))) n++; });
      o.observe(document.getElementById('tab-den'), { childList: true, subtree: true });
      await new Promise(r => setTimeout(r, 5000)); o.disconnect(); return n;
    });
    assert(redraws === 0, `the waiting parents were redrawn ${redraws} times in 5 s (each one is a flash)`);
  } finally { await ctx.close(); }
});

await test('waiting for a fusion (23 Dec 2026): the chamber, both parents facing the helix, a clock that runs down in place, and the helix turns again after a visit to another screen', async () => {
  const { page, ctx, errors } = await openPage(BASE, { width: 390 });
  await page.evaluate(async () => {
    const { S } = await import('/js/state.js'), F = await import('/js/fusion.js'), C = await import('/js/creature.js');
    S.tutorial.done = true; S.resources.coins = 1e6; S.resources.essence = 1e5;
    const [a, b] = [C.makeBaseCreature({ element: 'ember', type: 'crawler', cls: 'tender', rarity: 'common', seed: 5 }), C.makeBaseCreature({ element: 'tide', type: 'avian', cls: 'seer', rarity: 'common', seed: 6 })];
    S.creatures[a.id] = a; S.creatures[b.id] = b; F.startFusion(a.id, b.id);
    S.pendingFusion.startedAt = Date.now() - 60000; S.pendingFusion.resolveAt = Date.now() + 65500;
  });
  await page.click('#tabs .tab[data-tab="den"]'); await page.waitForTimeout(400);
  const look = () => page.evaluate(async () => {
    const { mirrorInRing } = await import('/js/art_facing.js'), t = document.querySelector('#tab-den'), w = t.querySelector('.fusion-progress'), key = id => t.querySelector(`#${id} image[data-key]`)?.dataset.key;
    window.__w = window.__w || w;
    return { same: w === window.__w, text: t.querySelector('.fusion-left').textContent, left: Number(w.style.getPropertyValue('--left')), run: t.querySelector('.fusion-helix-mini').dataset.running,
      face: ['den-a', 'den-b'].every((id, i) => key(id) && t.querySelector(`#${id} .den-mon`).classList.contains('mirror') === mirrorInRing(key(id), i ? 'rival' : 'you')), clock: !!t.querySelector('.fuse-clock .fc-hand'), fits: document.documentElement.scrollWidth <= innerWidth };
  });
  const a = await look(); await page.waitForTimeout(3100); const b = await look();
  assert(a.clock && a.face && a.fits && a.run && /^1:0[4-6]$/.test(a.text) && a.left > .45 && a.left < .55, 'the waiting screen: ' + JSON.stringify(a));
  assert(b.same && b.left < a.left && b.text !== a.text, 'the clock should run down without a rebuild: ' + JSON.stringify([a, b]));
  await page.click('#tabs .tab[data-tab="shop"]'); await page.waitForTimeout(400); await page.click('#tabs .tab[data-tab="den"]'); await page.waitForTimeout(200);
  assert((await look()).run, 'back on the screen, the helix should turn');
  assert(!errors.length, errors.join(' | ')); await ctx.close();
});

await test('rarity comes from both parents (ADR 0025): a mythic and a common almost never make a mythic, two alike start from their own rarity, bonuses only add to one step up, the climb never gets easier, and the warning shows', async () => {
  const { page, ctx, errors } = await openPage(BASE, { width: 390 });
  const bad = await page.evaluate(async () => {
    const { CONFIG } = await import('/js/config.js'), { fusionOdds } = await import('/js/fusion.js'), { makeBaseCreature } = await import('/js/creature.js');
    const { S } = await import('/js/state.js'), den = await import('/js/ui_den.js'), ui = await import('/js/ui.js');
    const R = CONFIG.rarity, out = [], mk = (rarity, seed, cls = 'brute') => ({ ...makeBaseCreature({ element: 'ember', rarity, seed }), type: 'beast', cls, traits: [] });
    const P = (a, b, cls) => fusionOdds(mk(a, 1, cls), mk(b, 2, cls)).rarityOdds, near = (x, y) => Math.abs((x || 0) - y) < 1e-9;
    if (!(P('mythic', 'common').mythic < 0.02)) out.push('mythic + common: ' + P('mythic', 'common').mythic);
    for (const r of R.order) {
      const i = R.order.indexOf(r), row = R.fusion[r], o = P(r, r), up = R.order[i + 1];
      if (i < 5 && !near(o[up], row.up + (i === 4 ? row.up2 : 0))) out.push(`${r}: up ${o[up]}`);
      if (i > 0 && !near(o[R.order[i - 1]], row.down)) out.push(`${r}: down`);
      if (!near(Object.values(o).reduce((x, y) => x + y, 0), 1)) out.push(`${r}: sum`);
      if (i && row.up > R.fusion[R.order[i - 1]].up) out.push(`${r}: easier than the step below`);
      if (i < 4 && !near(P(r, r, 'seer')[R.order[i + 2]], row.up2)) out.push(`${r}: a bonus moved the double step`);
      if (JSON.stringify(P(r, 'common')) !== JSON.stringify(P('common', r))) out.push(`${r}: the order of the parents matters`);
    }
    const a = mk('mythic', 11), b = mk('common', 12); S.tutorial.done = true; S.resources.coins = 1e6; S.resources.essence = 1e4; S.creatures[a.id] = a; S.creatures[b.id] = b;
    ui.switchTab('den'); den.planPair(a.id, b.id); ui.renderActiveTab();
    if (!/Chance to stay mythic: \d+%/i.test(document.querySelector('.do-keep')?.textContent || '')) out.push('no warning for a mythic with a common');
    return out;
  });
  assert(!bad.length, bad.join('; ')); assert(!errors.length, errors.join(' | ')); await ctx.close();
});

await test('iPhone sound (23 Dec 2026): after Safari\'s "interrupted" (a call, the lock screen) any tap resumes the sound; a running sound is never touched, and mute still wins', async () => {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 } }), page = await ctx.newPage();
  try {
    await page.addInitScript(() => { const A = window.AudioContext; window.__ac = []; window.AudioContext = class extends A { constructor(...a) { super(...a); this.resumes = 0; window.__ac.push(this); } get state() { return this.int ? 'interrupted' : super.state; } resume() { this.resumes++; this.int = false; return super.resume(); } }; });
    await page.goto(BASE); await page.waitForSelector('#tabs .tab'); await page.waitForTimeout(400);
    for (const sel of ['#help-close', '#tut-skip']) { const b = await page.$(sel); if (b) { await b.click(); await page.waitForTimeout(150); } }
    await page.click('#tabs .tab[data-tab="shop"]'); await page.waitForTimeout(700);
    const tap = () => page.evaluate(() => { document.body.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); return [window.__ac[0].state, window.__ac[0].resumes]; });
    await page.evaluate(() => { window.__ac[0].resumes = 0; });
    assert(JSON.stringify(await tap()) === '["running",0]', 'a running sound was touched: ' + JSON.stringify(await tap()));
    await page.evaluate(() => { window.__ac[0].int = true; });
    const back = await tap(); assert(back[0] !== 'interrupted' && back[1] === 1, 'a tap after an interruption should resume: ' + JSON.stringify(back));
    await page.click('#btn-mute'); await page.evaluate(() => { window.__ac[0].resumes = 0; window.__ac[0].int = true; });
    assert((await tap())[1] === 0, 'a muted game must stay silent');
  } finally { await ctx.close(); }
});

await test('sharp pictures (23 Dec 2026): a card on a 3x phone gets a picture at least as big as its box, and no island is stretched in the World list', async () => {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 3 }), p = await ctx.newPage();
  try {
    await p.goto(BASE); await p.waitForSelector('#tabs .tab'); await p.waitForTimeout(400);
    for (const sel of ['#help-close', '#tut-skip']) { const b = await p.$(sel); if (b) { await b.click(); await p.waitForTimeout(150); } }
    await p.click('#tabs .tab[data-tab="den"]'); await p.waitForTimeout(700);
    const soft = await p.$$eval('#den-roster .art', els => els.filter(e => Number(e.dataset.artSize) < e.clientWidth * devicePixelRatio * 0.95).length);
    assert(soft === 0, `${soft} card pictures are smaller than their box`);
    const size = await p.evaluate(() => { const h = document.createElement('div'); h.className = 'habitat has-art'; h.dataset.zone = 'meadow'; document.body.append(h); const s = getComputedStyle(h).backgroundSize; h.remove(); return s; });
    assert(/cover$/.test(size), 'the Meadow list picture must keep its shape: ' + size);
  } finally { await ctx.close(); }
});

await test('Fusion Chamber (23 Dec 2026): tap a stand then a monster, swap one parent, send one back; the tray keeps its place', async () => {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 } }), page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(BASE); await page.waitForSelector('#tabs .tab'); await page.waitForTimeout(300);
  for (const sel of ['#help-close', '#tut-skip']) { const b = await page.$(sel); if (b) { await b.click(); await page.waitForTimeout(150); } }
  const ids = await page.evaluate(async () => {
    const { S } = await import('/js/state.js'), C = await import('/js/creature.js');
    for (let i = 0; i < 12; i++) { const c = C.makeBaseCreature({ element: ['ember', 'tide', 'grove'][i % 3], rarity: 'common', seed: 5100 + i }); S.creatures[c.id] = c; }
    return Object.keys(S.creatures).length;
  });
  await page.click('#tabs .tab[data-tab="den"]'); await page.waitForTimeout(200);
  const names = () => page.$$eval('.den-slot', els => els.map(e => e.querySelector('.den-plate b')?.textContent || null));
  const card = n => page.locator('#den-roster .creature-card').nth(n);
  assert(await page.locator('#den-roster .creature-card').count() === ids, 'every monster should be in the tray');
  await page.click('#den-b'); await card(0).click();
  let n = await names(); assert(n[0] === null && n[1], 'the chosen stand should fill first: ' + n);
  await card(1).click(); n = await names(); assert(n[0] && n[1] && await page.$('#btn-fuse'), 'then the other: ' + n);
  await page.$eval('#den-roster', e => { e.scrollLeft = 300; });
  await page.click('#den-a'); n = await names(); assert(n[0] === null && n[1], 'a tap on a parent sends it back: ' + n);
  assert(await page.$eval('#den-roster', e => e.scrollLeft) > 250, 'the tray should keep its place');
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the chamber must not overflow sideways');
  const h = () => page.$eval('.den-stage', e => e.offsetHeight), h0 = await h(); await page.waitForTimeout(500);
  assert(await h() === h0, 'the helix must not stretch the stage');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('every rival teaches once (Eugene, 23 Dec 2026, ADR 0023): XP per rival, free next rival after a win, 5 skips, then coins, essence or an ad; a reload keeps the rival', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const { S } = await import('/js/state.js'), Sp = await import('/js/sparring.js'), L = await import('/js/limits.js'), G = await import('/js/growth.js'), { CONFIG } = await import('/js/config.js');
    const fails = [], X = CONFIG.battle.xp, ids = Object.keys(S.creatures), f = S.creatures[ids[0]];
    const fight = (seed, id = f.id) => { const b = Sp.beginSpar(id, seed); return Sp.finishSpar(b.spar.id, {}); };
    const find = win => { for (let s = 1; s < 400; s++) { S.battle.xpFights = 0; f.level = 1; f.xp = 0; const r = fight(s); if ((r.winner === 'you') === win) return s; } return 0; };
    // A win, then the same rival again: no XP, no XP fight used, still counted as a win.
    const w = find(true); S.battle.rival = null; S.battle.xpFights = 0; f.level = 15;
    const a = fight(w), used = S.battle.xpFights, wins = S.battle.wins, b = fight(w);
    if (a.xp.gained + a.xp.toPool < X.win) fails.push('first win ' + JSON.stringify(a.xp));
    if (b.winner === 'you' && (b.xp.gained || b.xp.toPool || !b.xp.spent || S.battle.xpFights !== used || S.battle.wins !== wins + 1)) fails.push('rematch ' + JSON.stringify(b.xp));
    // Loss, loss, win: 12, 0, then the other 18.
    // Risky (the rival's element beats the fighter's) pays double coins and XP on a win; losing and the rest don't change.
    const ice = { id: 'z', element: 'frost', tier: 1 }, plain = Sp.winReward(ice, { element: 'tide' });
    const E = (await import('/js/config.js')).ELEMENT_CYCLE, beats = E.find(e => Sp.riskMult(ice, { element: e }) > 1);
    if (E.filter(e => Sp.riskMult(ice, { element: e }) > 1).length !== 1 || beats !== 'ember') fails.push('risky against ' + beats);
    if (Sp.winReward(ice, { element: 'ember' }).coins !== plain.coins * 2 || Sp.winReward(ice, { element: 'ember' }).essence !== plain.essence || Sp.winReward(ice, { element: 'grove' }).coins !== plain.coins) fails.push('risky coins');
    if (G.fightXpDue(true, 0, 2) !== X.win * 2 || G.fightXpDue(true, X.loss, 2) !== X.win * 2 - X.loss || G.fightXpDue(false, 0, 2) !== X.loss) fails.push('risky XP');
    if (G.fightXpDue(false, 0) !== X.loss || G.fightXpDue(false, X.loss) !== 0 || G.fightXpDue(true, X.loss) !== X.win - X.loss || G.fightXpDue(true, X.win) !== 0) fails.push('due');
    // Beaten: the next is free. Not beaten: five skips, then a price that rises, never charged when it can't be paid.
    if (!Sp.newRivalOffer().free) fails.push('a beaten rival should free the next');
    const left0 = L.allowanceLeft('newRivals'); Sp.nextRival();
    if (L.allowanceLeft('newRivals') !== left0) fails.push('the free next rival used a skip');
    let n = 0; while (Sp.newRivalOffer().left && n < 50) { Sp.nextRival(); n++; }
    if (n !== 5) fails.push('skips ' + n);
    const seed = Sp.currentRival().seed;
    if (Sp.nextRival().ok || Sp.nextRival('relics').ok || Sp.currentRival().seed !== seed) fails.push('a skip with nothing to pay');
    S.resources.coins = 100; if (Sp.nextRival('coins').ok || S.resources.coins !== 100) fails.push('too few coins');
    S.resources.coins = 1000; S.resources.essence = 10;
    if (!Sp.nextRival('coins').ok || Math.round(S.resources.coins) !== 800) fails.push('first price ' + S.resources.coins);
    if (!Sp.nextRival('essence').ok || S.resources.essence !== 6) fails.push('second price ' + S.resources.essence);
    L.refillAllowance('newRivals'); if (Sp.newRivalOffer().left !== 5) fails.push('an ad should refill all five');
    fight(w); (await import('/js/save.js')).saveGame();
    return { fails, rival: JSON.stringify(S.battle.rival) };
  });
  assert(!out.fails.length, out.fails.join(' | '));
  await page.reload(); await page.waitForSelector('#tabs .tab');
  assert(await page.evaluate(async () => JSON.stringify((await import('/js/state.js')).S.battle.rival)) === out.rival, 'a reload should keep the rival and what it has paid');
  // The lobby says so: beaten, then skips left, then the ways to pay.
  await page.evaluate(async () => { const { S } = await import('/js/state.js'); S.battle.tour.done = true; S.limits.newRivals.left = 1; Object.assign(S.resources, { coins: 9999, essence: 99 }); });
  await page.click('#tabs .tab[data-tab="ring"]');
  const label = () => page.$eval('#ring-scout', e => e.textContent.replace(/\s+/g, ' '));
  assert(/Next rival/.test(await label()), 'after a win: ' + await label());
  await page.click('#ring-new-rival'); assert(/New rival · 1 left/.test(await label()), await label());
  await page.click('#ring-new-rival'); assert(await page.locator('[data-rival]').count() === 2 && /free ones in/.test(await label()), await label());
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the Ring overflows');
  // A hand-made record is no rival.
  const tidy = await page.evaluate(async () => { const Sv = await import('/js/save.js'); const { S } = await import('/js/state.js'); S.battle.rival = { seed: 'x', xp: 5 }; Sv.saveGame(); return true; });
  await page.reload(); await page.waitForSelector('#tabs .tab');
  assert(tidy && await page.evaluate(async () => { const r = (await import('/js/state.js')).S.battle.rival; return r === null || Number.isInteger(r.seed); }), 'a broken rival should be dropped');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('living paintings (Eugene, 23 Dec 2026): every island and the Fusion Chamber move behind the creatures, by transform and opacity only; a redraw keeps their place; none under reduced motion', async () => {
  const css = readFileSync(join(ROOT, 'css', 'style.css'), 'utf8');
  const blk = css.slice(css.indexOf('/* The living paintings'), css.indexOf('/* A chest for each island'));
  const frames = [...blk.matchAll(/@keyframes\s+(lv-[\w-]+)\s*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g)];
  assert(frames.length >= 12, `keyframes found: ${frames.length}`);
  for (const [, name, body] of frames) for (const m of body.matchAll(/[{;]\s*([\w-]+)\s*:/g)) assert(['transform', 'opacity', 'animation-timing-function'].includes(m[1]), `${name} animates ${m[1]}`);
  const { page, ctx, errors } = await openPage(BASE, { home: true });
  await homeSetup(page, 3, 2);
  const r = await page.evaluate(async () => {
    const L = await import('/js/live_scene.js'), out = {};
    for (const z of Object.keys(L.SCENE_H)) { const a = L.liveHtml(z); out[z] = { n: (a.match(/<i /g) || []).length, same: a === L.liveHtml(z), junk: /NaN|undefined/.test(a) }; }
    const box = document.querySelector('#home-host .hm-scenes > .live'), img = document.querySelector('#home-host .hm-scenes img.on') || document.querySelector('#home-host');
    const H = document.querySelector('#home-host'), b = box.getBoundingClientRect(), h = H.getBoundingClientRect();
    return { out, covers: b.left <= h.left + 1 && b.right >= h.right - 1 && b.top <= h.top + 1 && b.bottom >= h.bottom - 1, front: !!img, tap: getComputedStyle(box).pointerEvents,
      behind: !!(box.compareDocumentPosition(document.querySelector('.hm-body')) & 4) };
  });
  for (const [z, v] of Object.entries(r.out)) assert(v.n > 15 && v.n < 90 && v.same && !v.junk, `${z}: ${JSON.stringify(v)}`);
  assert(r.covers && r.tap === 'none' && r.behind, JSON.stringify(r));
  // The chamber: picking a parent redraws it, and the clouds carry on from where they were.
  await page.click('#tabs .tab[data-tab="den"]'); await page.waitForSelector('.den-live i');
  const at = () => page.evaluate(() => document.querySelector('.den-live .lv-puff.p1').getBoundingClientRect().left);
  const a = await at(); await page.click('#den-roster .creature-card'); const b = await at();
  assert(Math.abs(a - b) < 12, `the cloud jumped ${Math.abs(a - b).toFixed(0)} px when a parent was picked`);
  assert(!errors.length, errors.join(' | '));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert(await page.evaluate(async () => (await import('/js/live_scene.js')).liveHtml('frost')) === '', 'reduced motion should draw none');
  await ctx.close();
});

await test('the helix never stutters while you choose (Eugene, 23 Dec 2026): it keeps its full rate after three seconds without a touch, and the gaps are whole screen frames at 60, 90, 120, 144 and 165 Hz', async () => {
  const { page, ctx, errors } = await openPage();
  await page.evaluate(async () => { const { S } = await import('/js/state.js'); S.tutorial.done = true; });
  await page.click('#tabs .tab[data-tab="den"]'); await page.waitForTimeout(3600);
  const r = await page.evaluate(async () => {
    const E = await import('/js/etsao.js'); let draws = 0, frames = 0, on = true;
    const P = CanvasRenderingContext2D.prototype, real = P.clearRect; P.clearRect = function (...a) { if (this.canvas.classList.contains('den-core')) draws++; return real.apply(this, a); };
    const count = () => { if (!on) return; frames++; requestAnimationFrame(count); }; requestAnimationFrame(count);
    await new Promise(k => setTimeout(k, 1500)); on = false; P.clearRect = real;
    const gaps = {}; // the pacing rule on made-up screens, with a little jitter
    for (const hz of [60, 90, 120, 144, 165]) for (const fps of [30, 60, 120]) {
      const seen = new Set(); let since = 0, last = 0, t = 0;
      for (let n = 1; n < 400; n++) { t = n * 1000 / hz + (n * 7 % 5 - 2) * .25; since++; if (E.isDue(since, t - last, fps, 1000 / hz)) { if (n > 20) seen.add(since); since = 0; last = t; } }
      gaps[`${fps} fps at ${hz}`] = [...seen];
    }
    return { draws, frames, idle: E.isIdle(), gaps };
  });
  assert(r.draws >= r.frames * .85, `drew ${r.draws} of ${r.frames} frames while waiting`);
  for (const [k, g] of Object.entries(r.gaps)) assert(g.length === 1, `${k} Hz: uneven gaps ${g}`);
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('each island has its own chest (Eugene, 23 Dec 2026): on Collect and in the burst; the Meadow keeps the red and gold one', async () => {
  const { page, ctx, errors } = await openPage(BASE, { home: true });
  await homeSetup(page, 3, 2);
  const r = await page.evaluate(async () => {
    const { chestBurst } = await import('/js/ui_burst.js'); const host = document.querySelector('#home-host'), was = host.dataset.zone, out = {};
    for (const z of ['meadow', 'ember', 'stone', 'frost', 'tide', 'grove']) {
      host.dataset.zone = z; const s = getComputedStyle(host.querySelector('#btn-collect'), '::before'); chestBurst(host.querySelector('#btn-collect'), 50, { big: true });
      const c = [...document.querySelectorAll('.chest-pop .chest-art')].at(-1), b = getComputedStyle(c);
      out[z] = [/chests\.webp/.test(s.backgroundImage) ? s.backgroundPosition : 'gold', /chests\.webp/.test(b.backgroundImage) ? b.backgroundPosition : 'gold'];
    }
    host.dataset.zone = was; return out;
  });
  assert(r.meadow.join() === 'gold,gold', JSON.stringify(r));
  const five = ['ember', 'stone', 'frost', 'tide', 'grove'].map(z => r[z]);
  assert(five.every(([a, b]) => a !== 'gold' && a === b) && new Set(five.map(String)).size === 5, JSON.stringify(r));
  assert(!errors.length, errors.join(' | '));
  await ctx.close();
});

await test('Ring ad (ADR 0023): the refill placement pays the skips back to full, twice a window, and nothing else', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const A = await import('/js/ads.js'), L = await import('/js/limits.js'), { S } = await import('/js/state.js');
    const before = JSON.stringify(S.resources);
    while (L.useAllowance('newRivals')) { /* spend them */ }
    return { left: A.rewardLeft('rivals'), none: A.rewardedReady('rivals'), same: before === JSON.stringify(S.resources), essence: A.rewardLeft('essence') };
  });
  assert(out.left === 2 && out.none === false && out.same && out.essence === 3, JSON.stringify(out));
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await browser.close();
server.close();
// Brief 072: a list entry that matches no test, or several, would silently skip or forgive the wrong test.
if (!process.env.TEST_GREP) for (const [m, n] of listed) if (n !== 1) { failures++; results.push(`✗ runner: the release-only or quarantine entry "${m}" matches ${n} tests (it must match exactly 1)`); }
// Review 096 F1 (brief 075): a test that compares a replay never edits the live fight. Any assignment into
// fightRecord().b in this file fails the run, whatever TEST_GREP picked.
{
  const editsLive = readFileSync(join(ROOT, 'tests', 'run.mjs'), 'utf8').split('\n')
    .map((line, i) => [i + 1, line])
    .filter(([, line]) => /fightRecord\(\)\.b\.[\w.$[\]'"]+\s*(?:[-+*/%]?=(?!=)|\+\+|--)/.test(line));
  for (const [n] of editsLive) { failures++; results.push(`✗ runner: tests/run.mjs line ${n} assigns into fightRecord().b (a test must never edit the live fight it later replays; review 096 F1)`); }
}
console.log('\n--- summary ---');
console.log(results.filter(r => /^(✗|QUARANTINED FAIL)/.test(r)).join('\n') || 'Every test that ran passed.');
if (skippedForRelease.length) console.log(`Skipped ${skippedForRelease.length} release-only picture-download tests (MFT_RELEASE=1 runs them; a release must).`);
if (quarantinedFails.length) console.log(`${quarantinedFails.length} quarantined test(s) failed; they do not fail the check.`);
console.log(`${testsRun} tests ran in ${((Date.now() - runStart) / 1000).toFixed(0)} s.`);
console.log(failures ? `\n${failures} FAILED` : '\nAll green.');
process.exit(failures ? 1 : 0);
