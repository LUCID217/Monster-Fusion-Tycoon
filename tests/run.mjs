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
// a 60-fusion playtest, and the single-file dist bundle over file://.
// ============================================================================

import { createServer } from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, extname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

// --- tiny static server ------------------------------------------------------
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };
const server = createServer(async (req, res) => {
  const path = join(ROOT, decodeURIComponent(req.url.split('?')[0].split('#')[0]).replace(/^\/$/, '/index.html'));
  if (!path.startsWith(ROOT) || !existsSync(path)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': MIME[extname(path)] || 'application/octet-stream' });
  res.end(await readFile(path));
});
await new Promise(r => server.listen(0, r));
const BASE = `http://localhost:${server.address().port}/`;

// --- harness -------------------------------------------------------------------
let failures = 0;
const results = [];
async function test(name, fn) {
  try { await fn(); results.push(`✓ ${name}`); }
  catch (e) { failures++; results.push(`✗ ${name}\n    ${e.message.split('\n').join('\n    ')}`); }
}
function assert(cond, msg) { if (!cond) throw new Error(msg); }

const browser = await chromium.launch();

/** Fresh page with error capture. `init` runs before any page script. */
async function openPage(url = BASE, { init = null, width = 390 } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: 844 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  if (init) await ctx.addInitScript(init.fn, init.arg);
  await page.goto(url);
  await page.waitForSelector('#tabs .tab');
  await page.waitForTimeout(300);
  // Close first-visit help if it is open.
  const close = await page.$('#help-close');
  if (close) await close.click();
  return { page, ctx, errors };
}

// ==============================================================================

await test('smoke: every tab renders, zero console errors, no 390px overflow', async () => {
  const { page, ctx, errors } = await openPage();
  for (const t of ['menagerie', 'den', 'shop', 'collection', 'objectives']) {
    await page.click(`#tabs .tab[data-tab="${t}"]`);
    await page.waitForTimeout(250);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert(overflow <= 1, `tab ${t} overflows by ${overflow}px at 390px`);
  }
  const dex = await page.textContent('#tab-collection');
  assert(/\/ 125 species/.test(dex), 'collection should show an N / 125 dex counter');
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
    // 125 distinct species names.
    const { speciesName } = await import('/js/creature.js');
    const names = new Set();
    for (const element of C.ELEMENT_CYCLE) for (const type of C.TYPE_KEYS) for (const cls of C.CLASS_KEYS) names.add(speciesName({ element, type, cls }));
    if (names.size !== 125) fails.push(`expected 125 species names, got ${names.size}`);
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

await test('migration: v4 save → v5, creatures carry over, lineage preserved', async () => {
  const { page, ctx, errors } = await openPage(BASE, {
    init: { fn: save => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('mft_save', JSON.stringify(save)); sessionStorage.setItem('seeded', '1'); } }, arg: V4_SAVE },
  });
  const out = await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const C = await import('/js/config.js');
    const fails = [];
    if (S.version !== 5) fails.push('version ' + S.version);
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
    // fire+light|Drake and fire|Drake both → ember|wyrm|brute: merged.
    const d = S.discovered['ember|wyrm|brute'];
    if (!d || d.count !== 5 || d.rarity !== 'rare' || d.firstAt !== 5) fails.push('discovery merge ' + JSON.stringify(d));
    for (const k of Object.keys(S.discovered)) if (k.split('|').length !== 3) fails.push('bad dex key ' + k);
    if (S.habitats.h2.biome !== 'ember') fails.push('biome remap ' + S.habitats.h2.biome);
    if (S.resources.coins < 1000) fails.push('coins lost');
    const pf = S.pendingFusion;
    if (!pf) fails.push('pending fusion lost');
    else for (const [s, el, ty, cl] of [[pf.parentSnapshotA, 'tide', 'wyrm', 'trickster'], [pf.parentSnapshotB, 'frost', 'avian', 'tender']]) {
      if (s.element !== el || s.type !== ty || s.cls !== cl || 'elements' in s || 'archetype' in s) fails.push('pending parent remap ' + JSON.stringify(s));
    }
    if (pf && pf.childSeed !== 777) fails.push('pending childSeed changed');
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
    if (/\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon/.test(src)) fails.push(`${f}: network call`);
    for (const u of raw.match(/https?:\/\/[^\s'"`)]+/g) || []) if (!u.startsWith('http://www.w3.org/')) fails.push(`${f}: external URL ${u}`);
    if (f !== 'save.js' && /localStorage|sessionStorage/.test(src)) fails.push(`${f}: storage outside save.js (guard with storageOk())`);
    if (/(api[_-]?key|secret|bearer)\s*[:=]/i.test(src)) fails.push(`${f}: looks like a secret`);
  }
  for (const f of ['index.html', 'css/style.css']) {
    const raw = await readFile(join(ROOT, f), 'utf8');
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
    S.resources.coins = 1e6; S.resources.essence = 1e4;
    const [a, b] = Object.keys(S.creatures);
    if (!startFusion(a, b, spend).ok) return null;
    S.pendingFusion.resolveAt = Date.now() + 60000; // keep it pending across the reload
    saveGame();
    const p = S.pendingFusion;
    const c = computeChild(p.parentSnapshotA, p.parentSnapshotB, p.childSeed);
    return JSON.stringify({ ...c, id: 0, bornAt: 0 });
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
      if (!back.ok || back.creature.name !== child.name) fails.push('share failed');
      for (const v of Object.values(S.resources)) if (!Number.isFinite(v) || v < 0) fails.push('bad resource ' + v);
    }
    if (!saveGame()) fails.push('save failed');
    return { fails: fails.slice(0, 10), species: Object.keys(S.discovered).length, lineage: Object.keys(S.lineage).length };
  });
  assert(out.fails.length === 0, out.fails.join('\n'));
  assert(out.lineage >= 55, 'lineage records ' + out.lineage);
  assert(out.species <= 125, 'more species than the dex holds: ' + out.species);
  await page.click('#tabs .tab[data-tab="collection"]');
  await page.waitForTimeout(300);
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  results.push(`    (playtest discovered ${out.species}/125 species)`);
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

await test('share link: a first-time visitor sees the shared creature, not the welcome', async () => {
  const first = await openPage();
  const str = await first.page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const { exportCreature } = await import('/js/share.js');
    return exportCreature(Object.values(S.creatures)[0]);
  });
  await first.ctx.close();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(BASE + '#c=' + str);
  await page.waitForSelector('#tabs .tab');
  await page.waitForTimeout(400);
  const modal = await page.evaluate(() => ({
    open: !document.getElementById('modal-backdrop').classList.contains('hidden'),
    text: document.getElementById('modal').innerText,
  }));
  assert(modal.open, 'no modal open after opening a share link');
  assert(modal.text.includes("friend's creature"), 'share link showed something else: ' + modal.text.slice(0, 80));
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
    for (const t of ['menagerie', 'den', 'shop', 'collection', 'objectives']) {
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

await test('art: vinyl layers for all 125 species, procedural fallback if a part is missing', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const C = await import('/js/config.js');
    const { generateCreatureArt } = await import('/js/art.js');
    const { makeBaseCreature } = await import('/js/creature.js');
    const fails = [];
    let seed = 1;
    for (const element of C.ELEMENT_CYCLE) for (const type of C.TYPE_KEYS) for (const cls of C.CLASS_KEYS) {
      const r = await generateCreatureArt({ ...makeBaseCreature({ element, seed: seed++ }), type, cls });
      const imgs = (r.svg.match(/<image /g) || []).length;
      if (r.kind !== 'svg' || imgs < 4) fails.push(`${element}/${type}/${cls}: ${imgs} image layers`);
    }
    const odd = await generateCreatureArt({ ...makeBaseCreature({ element: 'ember', seed: 9 }), type: 'nosuchbody', cls: 'brute' });
    if (!odd.svg.includes('<svg') || odd.svg.includes('<image ')) fails.push('fallback did not use procedural art');
    return fails.slice(0, 8);
  });
  assert(out.length === 0, out.join('\n'));
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('N6: a newer-version save is never overwritten; corrupt saves keep a backup', async () => {
  const newer = JSON.stringify({ version: 999, resources: { coins: 123456 } });
  {
    const { page, ctx, errors } = await openPage(BASE, {
      init: { fn: v => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('mft_save', v); sessionStorage.setItem('seeded', '1'); } }, arg: newer },
    });
    const kept = await page.evaluate(async () => {
      const { saveGame } = await import('/js/save.js');
      saveGame();
      return localStorage.getItem('mft_save');
    });
    assert(kept === newer, 'newer-version save was overwritten');
    assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
    await ctx.close();
  }
  {
    const { page, ctx, errors } = await openPage(BASE, {
      init: { fn: () => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('mft_save', '{broken'); sessionStorage.setItem('seeded', '1'); } } },
    });
    const backups = await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('mft_save.backup.')).map(k => localStorage.getItem(k)));
    assert(backups.includes('{broken'), 'corrupt save was not backed up');
    assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
    await ctx.close();
  }
});

await test('N1 UI: Sell is disabled with the reason when only 2 creatures are owned', async () => {
  const { page, ctx, errors } = await openPage();
  const out = await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    for (const id of Object.keys(S.creatures).slice(2)) delete S.creatures[id];
    const { switchTab } = await import('/js/ui.js');
    switchTab('menagerie');
    return Object.keys(S.creatures).length;
  });
  assert(out === 2, 'setup failed');
  await page.locator('#tab-menagerie .creature-card').first().click();
  await page.waitForTimeout(200);
  const btn = await page.$('#btn-release');
  assert(btn && await btn.isDisabled(), 'Sell button should be disabled at 2 creatures');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await test('dist bundle loads over file:// with zero console errors', async () => {
  const dist = join(ROOT, 'dist', 'monster-fusion-tycoon.html');
  assert(existsSync(dist), 'dist bundle missing — run node tools/build-single.mjs');
  const { page, ctx, errors } = await openPage(pathToFileURL(dist).href);
  await page.click('#tabs .tab[data-tab="collection"]');
  await page.waitForTimeout(300);
  const dex = await page.textContent('#tab-collection');
  assert(/\/ 125 species/.test(dex), 'bundle is stale (no 125-species dex) — rebuild it');
  assert(errors.length === 0, 'console errors: ' + errors.join(' | '));
  await ctx.close();
});

await browser.close();
server.close();
console.log(results.join('\n'));
console.log(failures ? `\n${failures} FAILED` : '\nAll green.');
process.exit(failures ? 1 : 0);
