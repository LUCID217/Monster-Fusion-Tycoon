// ============================================================================
// tools/clips/capture.mjs: record real gameplay from the LIVE game (brief 060 step 3).
//
//   node tools/clips/capture.mjs --moment hatch|fusion|dex --seed 1 --out <dir>
//
// Every capture runs in a fresh, throwaway browser context (no profile), so no
// real save is ever read or written. A keeper save is first built by playing:
// a new game on the live site, tutorial marked done and the purse topped up,
// then eggs bought and hatched through the real Shop. The recording context
// starts from that save (seeded before load with addInitScript), and a scripted
// moment drives the real UI. Frames come from CDP Page.startScreencast (JPEG),
// see README "Capture method". Fails if the page logs any error.
//
// Output in <dir>: frames/NNNNN.jpg and capture.json
//   { method, viewport, frames:[{ f, t }], segments:[{ a, b, label }], hookT, midT, payoffT, shows }
// Times are seconds on the screencast clock (frame metadata.timestamp).
// ============================================================================

import { mkdirSync, writeFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { playwright, rngFrom, args, isMain } from './lib.mjs';

// --- Config: the one place the target and the device live ----------------------
export const CAPTURE = {
  url: 'https://monster-fusion-0125bf.netlify.app/?notrack=1',
  saveKey: 'mft_save',
  viewport: { width: 432, height: 768 },  // CSS px
  deviceScaleFactor: 2.5,                 // 432×768 × 2.5 = 1080×1920
  jpegQuality: 92,                        // screencast frames (brief: ≥ 90)
  purse: { coins: 250_000, essence: 1_500 },   // enough for the eggs and fusions, not a silly number on screen
  prepEggs: { hatch: [14, 22], fusion: [14, 22], dex: [34, 44] }, // eggs hatched while building the keeper save (seeded); a fuller Dex for Dex clips
  hatchEggs: [4, 5],                      // eggs in a hatch clip
  holdRevealMs: 2400,                     // hold on a reveal (~2 s, brief step 3)
  tailMs: 3000,                           // keep recording after the payoff (room for the cut)
};

/** The element eggs the live Shop offers (read from the page, never assumed). */
const eggKeys = page => page.$$eval('#element-eggs button[data-el]', bs => bs.map(b => b.dataset.el));

// --- Browser context -------------------------------------------------------------
async function newContext(browser, save) {
  const ctx = await browser.newContext({
    viewport: CAPTURE.viewport,
    deviceScaleFactor: CAPTURE.deviceScaleFactor,
    hasTouch: true,
    isMobile: true,
    serviceWorkers: 'block', // the capture is a visitor: no worker cache between runs
  });
  if (save) {
    // Seed the save once per context (a reload keeps what the game saved since).
    await ctx.addInitScript(([key, text]) => {
      try {
        if (!sessionStorage.getItem('__clipSeeded')) { localStorage.setItem(key, text); sessionStorage.setItem('__clipSeeded', '1'); }
      } catch { /* storage blocked: the game starts fresh and the capture fails its checks */ }
    }, [CAPTURE.saveKey, save]);
  }
  return ctx;
}

/** Open the game, collect errors, wait for the tab bar. */
async function openGame(ctx) {
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  await page.goto(CAPTURE.url, { waitUntil: 'load' });
  await page.waitForSelector('#tabs .tab', { timeout: 30_000 });
  await page.waitForTimeout(800);
  const help = await page.$('#help-close');
  if (help) await help.click();
  return { page, errors };
}

function assertClean(page, errors, where) {
  if (errors.length) throw new Error(`the live game logged errors during ${where}:\n  ${errors.join('\n  ')}`);
}

async function assertNoDevKit(page) {
  const found = await page.evaluate(() => !!document.querySelector('#devkit, .devkit, [data-devkit]'));
  if (found) throw new Error('the dev kit is on screen; captures must show the game as players see it');
}

async function tab(page, name) {
  await page.click(`#tabs .tab[data-tab="${name}"]`);
  await page.waitForTimeout(500);
  await page.evaluate(() => window.scrollTo(0, 0));
}

/** Buy one egg in the Shop and hatch it with real taps. Returns what came out and when. */
async function hatchOne(page, egg, { tapGapMs = 420, holdMs = 300, onShown } = {}) {
  const sel = egg ? `#element-eggs button[data-el="${egg}"]` : '#buy-egg';
  // The Shop re-renders on every income tick, so find the button fresh each time.
  await page.evaluate(q => document.querySelector(q)?.scrollIntoView({ block: 'center' }), sel);
  await page.click(sel);
  await page.waitForSelector('#hatch:not(.hidden) #hatch-egg', { timeout: 20_000 });
  const shownAt = now();
  onShown?.(shownAt);
  await page.waitForTimeout(450);
  for (let i = 0; i < 3; i++) {
    const btn = await page.$('#hatch-egg:not(.hidden)');
    if (!btn) break;
    await btn.click({ force: true }); // the egg wobbles while tapped, so it is never "stable"
    await page.waitForTimeout(tapGapMs);
  }
  await page.waitForSelector('#hatch-result:not(.hidden)', { timeout: 10_000 });
  const revealAt = now();
  await page.waitForTimeout(holdMs);
  const info = await page.evaluate(() => {
    const r = document.querySelector('#hatch-result');
    return { name: r.querySelector('h2')?.textContent.trim(), meta: r.querySelector('.dim')?.textContent.trim() };
  });
  const doneAt = now();
  await page.click('#hatch-done');
  await page.waitForTimeout(250);
  return { ...info, rarity: rarityOf(info.meta), egg: egg || 'mystery', shownAt, revealAt, doneAt };
}

const rarityOf = meta => (/·\s*([a-z]+)/i.exec(meta || '') || [])[1] || null;

// Wall clock in seconds; the screencast's metadata.timestamp is on the same clock (checked in capture.json: clockSkew).
const now = () => Date.now() / 1000;

// --- Keeper save -------------------------------------------------------------------
/**
 * Build a keeper save by playing the live game: a new game (read its version from the
 * live page), Cinder's tour marked done, a full purse, then eggs hatched through the Shop.
 */
export async function prepareSave(browser, rng, moment = 'hatch') {
  // 1. A new game on the live site writes a fresh save: its version is the live schema.
  let ctx = await newContext(browser, null);
  let { page, errors } = await openGame(ctx);
  await page.waitForTimeout(500);
  const fresh = await page.evaluate(k => localStorage.getItem(k), CAPTURE.saveKey);
  assertClean(page, errors, 'the new game');
  await ctx.close();
  if (!fresh) throw new Error('the live game wrote no save on a new game');
  const s = JSON.parse(fresh);
  const liveVersion = s.version;
  if (!Number.isInteger(liveVersion)) throw new Error(`the live save has no version (${s.version})`);

  // 2. A keeper past the tutorial, with coins and essence to spend. Only fields the new game
  //    itself wrote are changed, so the save stays valid for the live schema.
  s.resources.coins = CAPTURE.purse.coins;
  s.resources.essence = CAPTURE.purse.essence;
  if (s.tutorial) Object.assign(s.tutorial, { done: true, giftGiven: true, freeEggUsed: true, freeFusionUsed: true });
  if (s.battle?.tour) s.battle.tour.done = true;
  if (s.moneyHints) for (const k of Object.keys(s.moneyHints)) s.moneyHints[k] = true;

  // 3. Hatch eggs through the real Shop, so every creature and Dex entry is the game's own.
  ctx = await newContext(browser, JSON.stringify(s));
  ({ page, errors } = await openGame(ctx));
  if (await page.$('#tut-skip')) throw new Error('Cinder\'s tutorial opened on the keeper save; the save shape changed');
  await tab(page, 'shop');
  const elements = await eggKeys(page);
  const n = rng.int(...(CAPTURE.prepEggs[moment] || CAPTURE.prepEggs.hatch));
  for (let i = 0; i < n; i++) {
    const egg = rng.next() < 0.35 ? null : rng.pick(elements);
    await hatchOne(page, egg, { tapGapMs: 120, holdMs: 50 });
  }
  await page.waitForTimeout(600);
  const out = await page.evaluate(k => localStorage.getItem(k), CAPTURE.saveKey);
  assertClean(page, errors, 'building the keeper save');
  await ctx.close();
  const kept = JSON.parse(out);
  if (kept.version !== liveVersion) throw new Error(`save version moved from ${liveVersion} to ${kept.version} while building it`);
  return { save: out, liveVersion, creatures: Object.keys(kept.creatures).length, discovered: Object.keys(kept.discovered).length };
}

// --- Moments --------------------------------------------------------------------------
// Each takes (page, rng, rec) and pushes segments onto rec.segments ({ a, b, label } in seconds),
// sets rec.hookT / rec.midT / rec.payoffT and fills rec.shows with what the clip shows.

const MOMENTS = {
  /** Hatch: tap eggs open one after another; the last reveal is held ~2 s. */
  async hatch(page, rng, rec) {
    await tab(page, 'shop');
    const elements = await eggKeys(page);
    const n = rng.int(...CAPTURE.hatchEggs);
    const eggs = [];
    for (let i = 0; i < n; i++) {
      const last = i === n - 1;
      const egg = rng.next() < 0.3 ? null : rng.pick(elements);
      const h = await hatchOne(page, egg, { tapGapMs: 480, holdMs: last ? CAPTURE.holdRevealMs : 1200 });
      // Each egg: from the egg on screen (the wobble is the hook) to the reveal held.
      rec.segments.push({ a: h.shownAt - 0.05, b: h.doneAt, label: `egg ${i + 1}` });
      if (i === 0) rec.hookT = h.shownAt + 0.6;
      if (i === Math.floor(n / 2)) rec.midT = h.shownAt + 0.9;
      if (last) rec.payoffT = h.revealAt + 0.8;
      eggs.push({ egg: h.egg, name: h.name, rarity: h.rarity });
    }
    rec.shows = { eggs, payoff: eggs[eggs.length - 1] };
    rec.angle = 'high-energy';
  },

  /** Fusion: two parents side by side, the odds preview, Fuse, the reveal; then fuse the newborn once more. */
  async fusion(page, rng, rec) {
    await tab(page, 'den');
    const fusions = [];
    for (let round = 0; round < 2; round++) {
      const cards = await page.$$('#den-roster .creature-card');
      if (cards.length < 2) throw new Error('fewer than two creatures in the den');
      const names = await page.$$eval('#den-roster .creature-card .cname', ns => ns.map(n => n.textContent.trim()));
      // Round 2 fuses the newborn (newest first in the roster) with a seeded partner.
      let i = round === 0 ? rng.int(0, cards.length - 1) : 0;
      let j = rng.int(0, cards.length - 2); if (j >= i) j++;
      await page.locator('#den-roster .creature-card').nth(i).click(); // the den re-renders on ticks: look the card up fresh
      await page.waitForTimeout(350);
      await page.locator('#den-roster .creature-card').nth(j).click();
      await page.waitForSelector('#btn-fuse', { timeout: 5000 });
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(150);
      const pairAt = now();
      // Bring the odds preview and the Fuse button into view under the two parents.
      await page.evaluate(() => document.querySelector('#btn-fuse')?.scrollIntoView({ block: 'end', behavior: 'smooth' }));
      await page.waitForTimeout(2600);
      const preview = await page.$eval('.den-preview', n => n.innerText.replace(/\s+/g, ' ').trim()).catch(() => null);
      const fuseAt = now();
      await page.click('#btn-fuse');
      await page.waitForTimeout(100);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(2200);
      const progressSeen = now();
      await page.waitForSelector('#reveal-art', { timeout: 120_000 });
      const revealAt = now();
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(round === 1 ? CAPTURE.holdRevealMs + 600 : 2000);
      const child = await page.evaluate(() => {
        const sec = document.querySelector('#reveal-art')?.closest('.section');
        return { name: sec?.querySelector('h2')?.textContent.trim(), meta: sec?.querySelectorAll('.dim')[1]?.textContent.trim() };
      });
      const endAt = now();
      rec.segments.push({ a: pairAt, b: fuseAt + 0.1, label: `pair ${round + 1}` });
      rec.segments.push({ a: fuseAt + 0.1, b: progressSeen, label: `fuse ${round + 1}` });
      rec.segments.push({ a: revealAt - 1.4, b: endAt, label: `reveal ${round + 1}` }); // the bar filling, then the reveal (a cut, not a speed-up)
      if (round === 0) { rec.hookT = pairAt + 0.3; rec.midT = revealAt + 0.6; }
      else rec.payoffT = revealAt + 2.2; // after the reveal's pops, so the cover isn't caught mid-flash
      fusions.push({ parents: [names[i], names[j]], preview, child: { name: child.name, rarity: rarityOf(child.meta) } });
    }
    rec.shows = { fusions, payoff: fusions[1].child };
    rec.angle = 'high-energy';
  },

  /** Dex: the storybook Dex, filled pages and silhouettes, then one species opened. */
  async dex(page, rng, rec) {
    await tab(page, 'collection');
    await page.waitForSelector('#dex-book');
    const order = rng.shuffle(await page.$$eval('.dex-tab', bs => bs.map(b => b.dataset.el)));
    const pages = [];
    const go = async el => {
      await page.click(`.dex-tab[data-el="${el}"]`);
      await page.waitForTimeout(300);
      await page.evaluate(() => window.scrollTo(0, 0)); // the "N / 375 species" counter stays in shot
      await page.waitForTimeout(150);
    };
    // Open on the element with the most entries found: the strongest first frame.
    const counts = await page.$$eval('.dex-tab', bs => bs.map(b => ({ el: b.dataset.el, n: parseInt((b.querySelector('.num')?.textContent || '0').split('/')[0], 10) })));
    counts.sort((x, y) => y.n - x.n);
    const first = counts[0].el;
    await go(first);
    const t0 = now();
    rec.hookT = t0 + 0.5;
    await page.waitForTimeout(2300);
    pages.push({ element: first, page: 'Base' });
    for (let k = 0; k < 2; k++) {               // turn to the hybrid pages: silhouettes to discover
      await page.click('#dex-next');
      await page.waitForTimeout(1400);
      pages.push({ element: first, page: await page.textContent('#dex-page-title') });
    }
    rec.midT = now() - 0.7;
    // Two more elements: back to the base page (the book keeps its page across elements),
    // then open one found species (seeded). The second one opened is the payoff.
    const opened = [];
    for (const el of order.filter(e => e !== first).slice(0, 2)) {
      await go(el);
      await page.waitForTimeout(700);
      await page.click('.dex-dot[data-page="0"]');
      await page.waitForTimeout(1200);
      pages.push({ element: el, page: 'Base' });
      const found = page.locator('.dex-page[data-page="0"] .dex-cell.found');
      const nFound = await found.count();
      if (!nFound) continue;
      await found.nth(rng.int(0, nFound - 1)).click();
      await page.waitForSelector('#sp-close', { timeout: 5000 });
      const openAt = now();
      await page.waitForTimeout(CAPTURE.holdRevealMs + (opened.length ? 600 : 0));
      opened.push(await page.evaluate(() => {
        const box = document.querySelector('#sp-close').closest('div').parentElement;
        return { name: box?.querySelector('h2')?.textContent.trim(), rarity: box?.querySelector('.rarity-tag')?.textContent.trim() };
      }));
      rec.payoffT = openAt + 1.2;
      if (opened.length < 2) { await page.click('#sp-close'); await page.waitForTimeout(400); }
    }
    if (!opened.length) rec.payoffT = now() - 0.5;
    rec.segments.push({ a: t0, b: now(), label: 'dex' });
    const dexCount = await page.evaluate(() => {
      const t = document.querySelector('#tab-collection .section')?.innerText || '';
      const m = /(\d+)\s*\/\s*(\d+) species/.exec(t);
      return m ? `${m[1]}/${m[2]}` : null;
    });
    rec.shows = { pages, opened, payoff: opened[opened.length - 1] || null, dexCount };
    rec.angle = 'calm';
  },
};

export const MOMENT_NAMES = Object.keys(MOMENTS);

// --- Recording -------------------------------------------------------------------------
/**
 * Record one moment from a keeper save into outDir. Returns the capture record.
 */
export async function captureMoment(browser, { moment, save, rng, outDir }) {
  if (!MOMENTS[moment]) throw new Error(`unknown moment "${moment}" (one of ${MOMENT_NAMES.join(', ')})`);
  const framesDir = join(outDir, 'frames');
  mkdirSync(framesDir, { recursive: true });
  const ctx = await newContext(browser, save);
  const { page, errors } = await openGame(ctx);
  if (await page.$('#tut-skip')) throw new Error('Cinder\'s tutorial opened on the keeper save');
  await assertNoDevKit(page);
  await page.waitForTimeout(400);

  const cdp = await ctx.newCDPSession(page);
  const frames = [];
  const writes = [];
  let skew = null;
  cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    const f = `${String(frames.length).padStart(5, '0')}.jpg`;
    const t = metadata.timestamp ?? now();
    if (skew === null) skew = now() - t;
    frames.push({ f, t });
    writes.push(writeFile(join(framesDir, f), Buffer.from(data, 'base64')));
    cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', {
    format: 'jpeg', quality: CAPTURE.jpegQuality,
    maxWidth: Math.round(CAPTURE.viewport.width * CAPTURE.deviceScaleFactor),
    maxHeight: Math.round(CAPTURE.viewport.height * CAPTURE.deviceScaleFactor),
    everyNthFrame: 1,
  });
  await page.waitForTimeout(300);

  const rec = { segments: [], hookT: null, midT: null, payoffT: null, shows: {}, angle: 'calm' };
  await MOMENTS[moment](page, rng, rec);
  await page.waitForTimeout(CAPTURE.tailMs);
  const endT = now();
  await cdp.send('Page.stopScreencast').catch(() => {});
  await Promise.all(writes);
  await assertNoDevKit(page);
  assertClean(page, errors, `the ${moment} capture`);
  await ctx.close();

  if (frames.length < 10) throw new Error(`only ${frames.length} frames were captured`);
  // Marks were taken on the wall clock; move them onto the frame clock if the two differ.
  const d = skew || 0;
  const onFrameClock = t => (t == null ? null : t - d);
  const out = {
    method: 'cdp-screencast',
    url: CAPTURE.url,
    viewport: { ...CAPTURE.viewport, deviceScaleFactor: CAPTURE.deviceScaleFactor },
    jpegQuality: CAPTURE.jpegQuality,
    moment,
    clockSkew: d,
    frames,
    endT: onFrameClock(endT),
    segments: rec.segments.map(s => ({ ...s, a: onFrameClock(s.a), b: onFrameClock(s.b) })),
    hookT: onFrameClock(rec.hookT), midT: onFrameClock(rec.midT), payoffT: onFrameClock(rec.payoffT),
    angle: rec.angle,
    shows: rec.shows,
  };
  writeFileSync(join(outDir, 'capture.json'), JSON.stringify(out, null, 1));
  return out;
}

// --- CLI: one capture, for working on a single moment ---------------------------------------
if (isMain(import.meta.url)) {
  const a = args();
  const moment = a.moment || 'hatch';
  const outDir = a.out || join('output', 'clips', '_capture', moment);
  const rng = rngFrom(`${a.seed ?? 1}:${moment}`);
  const { chromium } = playwright();
  const browser = await chromium.launch();
  try {
    const t = Date.now();
    const prep = await prepareSave(browser, rng, moment);
    console.log(`keeper save: schema ${prep.liveVersion}, ${prep.creatures} creatures, ${prep.discovered} species (${((Date.now() - t) / 1000).toFixed(1)} s)`);
    const rec = await captureMoment(browser, { moment, save: prep.save, rng, outDir });
    console.log(`${moment}: ${rec.frames.length} frames, ${rec.segments.length} segments → ${outDir}`);
    console.log(JSON.stringify(rec.shows));
  } finally { await browser.close(); }
}
