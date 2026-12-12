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
import { playwright, rngFrom, args, isMain, CONFIG } from './lib.mjs';
import { eggCrop } from './cut.mjs';

// --- Config: the one place the target and the device live ----------------------
// Brief 087: the phone layout, the device scale and the JPEG quality come from config.json
// (capture): the 390-wide layout at about 2x the clip's own pixel density, so a ~2x crop
// around the action stays sharp at 1080 wide.
export const CAPTURE = {
  url: 'https://monster-fusion-0125bf.netlify.app/?notrack=1',
  saveKey: 'mft_save',
  viewport: { ...CONFIG.capture.viewport },        // CSS px
  deviceScaleFactor: CONFIG.capture.deviceScaleFactor,
  jpegQuality: CONFIG.capture.jpegQuality,
  purse: { coins: 250_000, essence: 1_500 },   // enough for the eggs and fusions, not a silly number on screen
  prepEggs: { hatch: [14, 22], fusion: [14, 22], dex: [34, 44] }, // eggs hatched while building the keeper save (seeded); a fuller Dex for Dex clips
  hatchEggs: [5, 5],                      // eggs tapped in a hatch capture (the cut keeps 3-4, best last)
  fusionRounds: 3,                        // fusions in a fusion capture (each newborn fused again)
  holdRevealMs: 2400,                     // hold on a reveal (~2 s, brief step 3)
  tailMs: 3000,                           // keep recording after the payoff (room for the cut)
};

/** The hatched creature's picture: inside the showcase card (game brief 090), or the plain picture when the game's cards are off. */
const HATCH_ART = '#hatch-art .sc-art, #hatch-art:not(:has(.sc-art))';

/** The element eggs the live Shop offers (read from the page, never assumed). */
const eggKeys = page => page.$$eval('#element-eggs button[data-el]', bs => bs.map(b => b.dataset.el));

// --- Browser context -------------------------------------------------------------
/**
 * Brief 087: the browser the captures run in. Headless Chromium's screencast sends frames at
 * the page's CSS size whatever deviceScaleFactor the context emulates (W50 was 432x768
 * upscaled 2.5x: that is why it was soft). --force-device-scale-factor makes the frames real
 * device pixels (390 x 5.54 = 2160 wide) on the same 390-wide layout. Use this browser only
 * for captures: overlays and sheets are drawn in an ordinary one.
 */
export function launchCaptureBrowser() {
  return playwright().chromium.launch({ args: [`--force-device-scale-factor=${CAPTURE.deviceScaleFactor}`] });
}

async function newContext(browser, save) {
  const ctx = await browser.newContext({
    viewport: CAPTURE.viewport,
    hasTouch: true,
    isMobile: true,
    serviceWorkers: 'block', // the capture is a visitor: no worker cache between runs
  });
  // The page then reports a device pixel ratio of 1, and the game would pick its 128 px
  // creature pictures; a phone reports 2-3 and gets the 256 px ones, so report what a phone does.
  await ctx.addInitScript(dpr => { try { Object.defineProperty(window, 'devicePixelRatio', { get: () => dpr, configurable: true }); } catch { /* keep the browser's own */ } }, CONFIG.capture.reportDevicePixelRatio);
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

/** A box on screen in CSS px (viewport coordinates), or null. */
const boxOf = (page, sel) => page.evaluate(q => {
  const n = document.querySelector(q);
  if (!n) return null;
  const b = n.getBoundingClientRect();
  return { x: +b.left.toFixed(1), y: +b.top.toFixed(1), w: +b.width.toFixed(1), h: +b.height.toFixed(1) };
}, sel);

/** The boxes (CSS px) of every visible match of the selectors: the game's text and buttons on a reveal (brief 098). */
const boxesOf = (page, sels) => page.evaluate(qs => qs.flatMap(q => [...document.querySelectorAll(q)]).map(n => {
  const g = document.createRange(); g.selectNodeContents(n);
  const b = n.tagName === 'BUTTON' ? n.getBoundingClientRect() : g.getBoundingClientRect();
  return { x: +b.left.toFixed(1), y: +b.top.toFixed(1), w: +b.width.toFixed(1), h: +b.height.toFixed(1) };
}).filter(b => b.w > 0 && b.h > 0), sels);

/**
 * Brief 100: the game's text and counters around the egg card, which the egg-tap frames must never
 * show: every line of the Shop page (headings, odds, prices, unlock lines), the currency counters and
 * the tab bar. Boxes in CSS px for the page scrolled to `scroll` (default: where it is), without the
 * part the egg card hides; what: the text.
 */
const NO_SHOW = { page: ['#tab-shop'], fixed: ['#topbar', '#tabs'] };
const pageText = page => page.evaluate(({ page: ps, fixed }) => {
  const lines = (sel, dy) => [...document.querySelectorAll(sel)].flatMap(root => {
    const out = [], walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n; (n = walk.nextNode());) {
      if (!n.data.trim() || !n.parentElement.checkVisibility()) continue;
      const g = document.createRange(); g.selectNodeContents(n);
      for (const b of g.getClientRects()) if (b.width > 1) out.push({ x: b.left, y: b.top + dy, w: b.width, h: b.height, what: n.data.trim().replace(/\s+/g, ' ').slice(0, 40) });
    }
    return out;
  });
  const c = document.querySelector('.hatch-card').getBoundingClientRect();
  return { scroll: scrollY, max: document.documentElement.scrollHeight - innerHeight, card: { x: c.left, y: c.top, w: c.width, h: c.height }, page: ps.flatMap(s => lines(s, scrollY)), fixed: fixed.flatMap(s => lines(s, 0)) };
}, NO_SHOW);

/** The no-show boxes left on screen for a page text reading at a scroll position (pure). */
export function noShowAt(t, scroll = t.scroll) {
  const r = v => +v.toFixed(1), c = t.card, out = [];
  for (const b of [...t.page.map(p => ({ ...p, y: p.y - scroll })), ...t.fixed]) {
    if (b.y + b.h <= 0 || b.y >= CAPTURE.viewport.height) continue;
    const right = b.x + b.w, low = b.y + b.h, cr = c.x + c.w, cl = c.y + c.h;
    if (b.x >= cr || right <= c.x || b.y >= cl || low <= c.y) { out.push(b); continue; }
    const y0 = Math.max(b.y, c.y), y1 = Math.min(low, cl);
    if (b.y < c.y) out.push({ ...b, h: c.y - b.y });
    if (low > cl) out.push({ ...b, y: cl, h: low - cl });
    if (b.x < c.x) out.push({ ...b, y: y0, h: y1 - y0, w: c.x - b.x });
    if (right > cr) out.push({ ...b, x: cr, y: y0, h: y1 - y0, w: right - cr });
  }
  return out.map(b => ({ x: r(b.x), y: r(b.y), w: r(b.w), h: r(b.h), what: b.what }));
}

/** Scroll the Shop page behind the egg card to where the egg can be framed widest with no page text around it. */
async function quietBehind(page, egg) {
  const t = await pageText(page);
  let best = null;
  for (let s = 0; s <= t.max; s += 2) {
    const c = eggCrop(egg, noShowAt(t, s));
    if (c && (!best || c.w > best.w + 1e-6 || (c.w > best.w - 1e-6 && Math.abs(s - t.scroll) < Math.abs(best.s - t.scroll)))) best = { s, w: c.w };
  }
  if (!best) throw new Error('no place on the Shop page leaves the egg clear of the game\'s text (the Shop layout changed, or a long name wraps)');
  await page.evaluate(y => window.scrollTo(0, y), best.s);
  await page.waitForTimeout(150);
}

/**
 * Wait until a creature picture in `sel` is on screen; returns when. The game marks the box
 * "shown" when it puts the picture in, but the file can still be decoding (the loading block
 * shows meanwhile), so also wait for the picture's own file to decode and two frames to paint.
 */
async function artShown(page, sel) {
  await page.waitForFunction(q => {
    const n = document.querySelector(q);
    return !!n && n.dataset.artState === 'shown' && !!n.querySelector('img, svg, canvas');
  }, sel, { polling: 'raf', timeout: 15_000 }).catch(() => null);
  await page.evaluate(async q => {
    const n = document.querySelector(q);
    const pic = n?.querySelector('image[data-art], img');
    const url = pic ? (pic.getAttribute('href') || pic.getAttribute('src')) : null;
    if (url) { const im = new Image(); im.src = url; await Promise.race([im.decode().catch(() => null), new Promise(r => setTimeout(r, 3000))]); }
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  }, sel).catch(() => null);
  return now();
}

/**
 * Buy one egg in the Shop and hatch it with real taps. Returns what came out and when
 * (brief 087: each tap, the card opening and the picture appearing, and the boxes of the
 * egg, the card and the picture, so the cut can zoom on the action).
 */
async function hatchOne(page, egg, { tapGapMs = 420, holdMs = 300, onShown, measure = false } = {}) {
  const sel = egg ? `#element-eggs button[data-el="${egg}"]` : '#buy-egg';
  // The Shop re-renders on every income tick, so find the button fresh each time.
  await page.evaluate(q => document.querySelector(q)?.scrollIntoView({ block: 'center' }), sel);
  await page.click(sel);
  await page.waitForSelector('#hatch:not(.hidden) #hatch-egg', { timeout: 20_000 });
  const shownAt = now();
  onShown?.(shownAt);
  await page.waitForTimeout(450);
  const eggBox = measure ? await boxOf(page, '#hatch-egg') : null;
  if (measure) await quietBehind(page, eggBox);
  const noShow = measure ? noShowAt(await pageText(page)) : null;
  const taps = [];
  for (let i = 0; i < 3; i++) {
    const btn = await page.$('#hatch-egg:not(.hidden)');
    if (!btn) break;
    if (measure && i === 2) noShow.push(...noShowAt(await pageText(page)).filter(b => !noShow.some(o => o.x === b.x && o.y === b.y && o.w === b.w && o.h === b.h))); // (the page redraws on income ticks)
    const t = now();
    await btn.click({ force: true }); // the egg wobbles while tapped, so it is never "stable"
    taps.push((t + now()) / 2);
    await page.waitForTimeout(tapGapMs);
  }
  await page.waitForSelector('#hatch-result:not(.hidden)', { timeout: 10_000 });
  const revealAt = now();
  const artAt = measure ? await artShown(page, HATCH_ART) : revealAt;
  await page.waitForTimeout(holdMs);
  const info = await page.evaluate(() => {
    const r = document.querySelector('#hatch-result');
    return { name: r.querySelector('h2')?.textContent.trim(), meta: r.querySelector('.dim')?.textContent.trim(), isNew: !!r.querySelector('.gold') };
  });
  const boxes = measure ? { egg: eggBox, art: await boxOf(page, HATCH_ART), card: await boxOf(page, '.hatch-card'), showcase: await boxOf(page, '#hatch-art .show-card') } : null;
  const ui = measure ? { text: await boxesOf(page, ['.hatch-card h2', '.hatch-card .dim', '.hatch-card .sc-name', '.hatch-card .sc-meta']), buttons: await boxesOf(page, ['#hatch-done']) } : null;
  const doneAt = now();
  await page.click('#hatch-done');
  await page.waitForTimeout(250);
  return { ...info, rarity: rarityOf(info.meta), egg: egg || 'mystery', shownAt, taps, revealAt, artAt, doneAt, boxes, ui, noShow };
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
  /**
   * Hatch: tap eggs open one after another (brief 087: every tap, the card and the picture
   * are timed and boxed; the cut keeps 3-4 eggs and ends on the best one).
   */
  async hatch(page, rng, rec) {
    await tab(page, 'shop');
    const elements = await eggKeys(page);
    const n = rng.int(...CAPTURE.hatchEggs);
    const eggs = [];
    for (let i = 0; i < n; i++) {
      const last = i === n - 1;
      const egg = rng.next() < 0.3 ? null : rng.pick(elements);
      const h = await hatchOne(page, egg, { tapGapMs: 480, holdMs: last ? CAPTURE.holdRevealMs : 1200, measure: true });
      rec.segments.push({ a: h.shownAt - 0.05, b: h.doneAt, label: `egg ${i + 1}` });
      rec.events.push({ label: `egg ${i + 1}`, taps: h.taps, revealAt: h.revealAt, artAt: h.artAt, doneAt: h.doneAt, boxes: h.boxes, ...(h.ui ? { ui: h.ui } : {}), ...(h.noShow ? { noShow: h.noShow } : {}),
        name: h.name, rarity: h.rarity, isNew: h.isNew });
      if (i === 0) rec.hookT = h.taps[0];
      if (last) rec.payoffT = h.artAt + 0.6;
      eggs.push({ egg: h.egg, name: h.name, rarity: h.rarity, isNew: h.isNew });
    }
    rec.shows = { eggs };
    rec.angle = 'high-energy';
  },

  /**
   * Fusion: two parents in the den, Fuse pressed with both in frame, the timer (cut, never
   * sped up), the reveal; then the newborn fused again (brief 087: the press, the reveal and
   * the boxes of the parents, the Fuse button and the picture are recorded).
   */
  async fusion(page, rng, rec) {
    await tab(page, 'den');
    const fusions = [];
    for (let round = 0; round < CAPTURE.fusionRounds; round++) {
      const cards = await page.$$('#den-roster .creature-card');
      if (cards.length < 2) throw new Error('fewer than two creatures in the den');
      const names = await page.$$eval('#den-roster .creature-card .cname', ns => ns.map(n => n.textContent.trim()));
      // Later rounds fuse the newborn (newest first in the roster) with a seeded partner.
      let i = round === 0 ? rng.int(0, cards.length - 1) : 0;
      let j = rng.int(0, cards.length - 2); if (j >= i) j++;
      await page.locator('#den-roster .creature-card').nth(i).click(); // the den re-renders on ticks: look the card up fresh
      await page.waitForTimeout(350);
      await page.locator('#den-roster .creature-card').nth(j).click();
      await page.waitForSelector('#btn-fuse', { timeout: 5000 });
      // Both parents and the Fuse button in view, the parents below the clip's hook band:
      // the den stage CONFIG.fusion.stageTopCss from the top of the screen.
      await page.evaluate(off => {
        const st = document.querySelector('.den-stage');
        const top = st ? st.getBoundingClientRect().top + window.scrollY - off : 0;
        window.scrollTo(0, Math.max(0, top));
      }, CONFIG.fusion.stageTopCss);
      await page.waitForTimeout(900);
      const preview = await page.$eval('.den-preview', n => n.innerText.replace(/\s+/g, ' ').trim()).catch(() => null);
      const boxes = { parents: await boxOf(page, '.den-stage'), a: await boxOf(page, '#den-a'), b: await boxOf(page, '#den-b'), fuse: await boxOf(page, '#btn-fuse'), preview: await boxOf(page, '.den-preview') };
      const pairAt = now();
      await page.waitForTimeout(CONFIG.fusion.oddsWaitMs); // the parents and the odds on screen, a beat before the press
      const t = now();
      await page.click('#btn-fuse');
      const fuseAt = (t + now()) / 2;
      await page.waitForTimeout(100);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(900);
      const progressAt = now();
      boxes.progress = await boxOf(page, '.fusion-progress');
      await page.waitForSelector('#reveal-art', { timeout: 120_000 });
      const revealAt = now();
      await page.evaluate(() => window.scrollTo(0, 0));
      const isNew = await page.evaluate(() => /New species discovered/.test(document.body.innerText));
      const artAt = await artShown(page, '#reveal-art');
      await page.waitForTimeout(round === CAPTURE.fusionRounds - 1 ? CAPTURE.holdRevealMs + 600 : 2000);
      boxes.art = await boxOf(page, '#reveal-art');
      boxes.reveal = await page.evaluate(() => { const b = document.querySelector('#reveal-art')?.closest('.section')?.getBoundingClientRect(); return b ? { x: b.left, y: b.top, w: b.width, h: b.height } : null; });
      const child = await page.evaluate(() => {
        const sec = document.querySelector('#reveal-art')?.closest('.section');
        return { name: sec?.querySelector('h2')?.textContent.trim(), meta: sec?.querySelectorAll('.dim')[1]?.textContent.trim() };
      });
      const endAt = now();
      const label = `fusion ${round + 1}`;
      rec.segments.push({ a: pairAt, b: endAt, label });
      const rarity = rarityOf(child.meta);
      rec.events.push({ label, pairAt, fuseAt, progressAt, revealAt, artAt, endAt, boxes, name: child.name, rarity, isNew });
      if (round === 0) rec.hookT = fuseAt;
      rec.payoffT = artAt + 1.0;
      fusions.push({ parents: [names[i], names[j]], preview, child: { name: child.name, rarity, isNew } });
    }
    rec.shows = { fusions };
    rec.angle = 'high-energy';
  },

  /**
   * Dex: the storybook Dex on its fullest element, its pages turned to the silhouettes, then
   * species opened on other elements (brief 087: each turn and each species card timed and
   * boxed).
   */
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
    const counts = await page.$$eval('.dex-tab', bs => bs.map(b => ({ el: b.dataset.el, n: parseInt((b.querySelector('.num')?.textContent || '0').split('/')[0], 10) })));
    counts.sort((x, y) => y.n - x.n);
    const first = counts[0].el;
    await go(first);
    const t0 = now();
    rec.hookT = t0 + 0.5;
    await page.waitForTimeout(1200);
    pages.push({ element: first, page: 'Base' });
    const book = await boxOf(page, '#dex-book');
    for (let k = 0; k < 2; k++) {               // turn to the hybrid pages: silhouettes to discover
      const t = now();
      await page.click('#dex-next');
      rec.events.push({ label: `turn ${k + 1}`, kind: 'turn', at: (t + now()) / 2, boxes: { book } });
      await page.waitForTimeout(1400);
      pages.push({ element: first, page: await page.textContent('#dex-page-title') });
    }
    const opened = [];
    for (const el of order.filter(e => e !== first).slice(0, 3)) {
      if (opened.length >= 3) break;
      await go(el);
      await page.waitForTimeout(500);
      await page.click('.dex-dot[data-page="0"]');
      await page.waitForTimeout(900);
      pages.push({ element: el, page: 'Base' });
      const found = page.locator('.dex-page[data-page="0"] .dex-cell.found');
      const nFound = await found.count();
      if (!nFound) continue;
      const t = now();
      await found.nth(rng.int(0, nFound - 1)).click();
      const tapAt = (t + now()) / 2;
      await page.waitForSelector('#sp-close', { timeout: 5000 });
      const openAt = now();
      // The live species window shows the species' stages side by side (baby, kid, teen): its pictures are those.
      const artAt = await artShown(page, '#modal .stage-art, #modal .art-big');
      await page.waitForTimeout(CAPTURE.holdRevealMs);
      const info = await page.evaluate(() => {
        const box = document.querySelector('#sp-close').closest('div').parentElement;
        return { name: box?.querySelector('h2')?.textContent.trim(), rarity: box?.querySelector('.rarity-tag')?.textContent.trim() };
      });
      const boxes = { art: await page.evaluate(() => {
        const ns = [...document.querySelectorAll('#modal .stage-art, #modal .art-big')].map(n => n.getBoundingClientRect()).filter(b => b.width > 0);
        if (!ns.length) return null;
        const x = Math.min(...ns.map(b => b.left)), y = Math.min(...ns.map(b => b.top));
        return { x, y, w: Math.max(...ns.map(b => b.right)) - x, h: Math.max(...ns.map(b => b.bottom)) - y };
      }), card: await boxOf(page, '#modal') };
      const endAt = now();
      rec.events.push({ label: `species ${opened.length + 1}`, kind: 'species', tapAt, openAt, artAt, endAt, boxes, name: info.name, rarity: info.rarity, isNew: false });
      opened.push(info);
      rec.payoffT = artAt + 1.0;
      await page.click('#sp-close'); await page.waitForTimeout(400);
    }
    if (!opened.length) throw new Error('the Dex capture opened no species');
    rec.segments.push({ a: t0, b: now(), label: 'dex' });
    const dexCount = await page.evaluate(() => {
      const t = document.querySelector('#tab-collection .section')?.innerText || '';
      const m = /(\d+)\s*\/\s*(\d+) species/.exec(t);
      return m ? `${m[1]}/${m[2]}` : null;
    });
    rec.shows = { pages, opened, dexCount };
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
    maxWidth: Math.ceil(CAPTURE.viewport.width * CAPTURE.deviceScaleFactor),
    maxHeight: Math.ceil(CAPTURE.viewport.height * CAPTURE.deviceScaleFactor),
    everyNthFrame: 1,
  });
  await page.waitForTimeout(300);

  const rec = { segments: [], events: [], hookT: null, midT: null, payoffT: null, shows: {}, angle: 'calm' };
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
    // Brief 087: every timed thing (taps, presses, reveals, page turns) on the frame clock, with its boxes (CSS px).
    events: rec.events.map(e => Object.fromEntries(Object.entries(e).map(([k, v]) =>
      [k, typeof v === 'number' && /At$|^at$/.test(k) ? onFrameClock(v) : (k === 'taps' ? v.map(onFrameClock) : v)]))),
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
  const browser = await launchCaptureBrowser();
  try {
    const t = Date.now();
    const prep = await prepareSave(browser, rng, moment);
    console.log(`keeper save: schema ${prep.liveVersion}, ${prep.creatures} creatures, ${prep.discovered} species (${((Date.now() - t) / 1000).toFixed(1)} s)`);
    const rec = await captureMoment(browser, { moment, save: prep.save, rng, outDir });
    console.log(`${moment}: ${rec.frames.length} frames, ${rec.segments.length} segments → ${outDir}`);
    console.log(JSON.stringify(rec.shows));
  } finally { await browser.close(); }
}
