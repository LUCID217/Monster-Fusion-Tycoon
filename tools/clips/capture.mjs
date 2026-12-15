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
// moment drives the real UI. The moment is filmed on a stepped clock (clock.js, port of
// Orbit Rush job 005; README "Capture method"): the page's time is virtual, each step moves
// it 1/60 s and one lossless PNG is taken per step (Page.captureScreenshot, real device
// pixels). Filming speed only changes how long a capture takes, never how smooth it is.
// The kit never films in real time (Eugene, 14 Dec). Fails if the page logs any error.
//
// Output in <dir>: frames/NNNNN.png and capture.json
//   { method: 'stepped', stepped, msPerFrame, repeats, viewport, frames:[{ f, t, h }], segments:[{ a, b, label }], hookT, midT, payoffT, shows }
// Times are seconds on the virtual clock: frame k is at k / 60.
// ============================================================================

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { playwright, rngFrom, args, isMain, CONFIG, HERE } from './lib.mjs';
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
  stepHz: 60,                             // the stepped clock: one step and one picture per 1/60 s of game time
  stepHangMs: 45_000,                     // watchdog: one step and its picture never take longer than this in real time
  maxSteps: 60 * 240,                     // watchdog: a capture never runs longer than this in game time
  sparseEvery: 10,                        // a long wait the cut never shows (the fusion timer): one picture per this many steps
};

/** Test takes of the tool only (see quietBehind): never for a clip to post. */
export const TEST_KEEP_PAGE_TEXT = process.env.CLIP_TEST_KEEP_PAGE_TEXT === '1';

/** A wall-clock wait as steps of the stepped clock (pure): ms / 16.67, at least one. */
export const stepsFor = (ms, hz = CAPTURE.stepHz) => Math.max(1, Math.round(ms * hz / 1000));

/** Repeated pictures (pure): frames whose hash is the same as the frame before, one step apart. */
export function countRepeats(frames, hz = CAPTURE.stepHz) {
  return frames.filter((f, i) => i > 0 && f.h && f.h === frames[i - 1].h && f.t - frames[i - 1].t < 1.5 / hz).length;
}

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

export async function newContext(browser, save, { clock = false, clockShiftMs = 0 } = {}) {
  const ctx = await browser.newContext({
    viewport: CAPTURE.viewport,
    hasTouch: true,
    isMobile: true,
    serviceWorkers: 'block', // the capture is a visitor: no worker cache between runs
  });
  // The page then reports a device pixel ratio of 1, and the game would pick its 128 px
  // creature pictures; a phone reports 2-3 and gets the 256 px ones, so report what a phone does.
  if (clock && clockShiftMs) await ctx.addInitScript(ms => { window.__clipClockShift = ms; }, clockShiftMs); // (a keeper trained over some days starts where its days ended)
  if (clock) await ctx.addInitScript({ path: join(HERE, 'clock.js') }); // first: the stepped clock, before the save seed and the game
  await ctx.addInitScript(dpr => { try { Object.defineProperty(window, 'devicePixelRatio', { get: () => dpr, configurable: true }); } catch { /* keep the browser's own */ } }, CONFIG.capture.reportDevicePixelRatio);
  if (save) {
    // Seed the save once per context (a reload keeps what the game saved since).
    await ctx.addInitScript(([key, text]) => {
      try {
        const next = sessionStorage.getItem('__clipNext');
        if (next) { localStorage.setItem(key, next); sessionStorage.removeItem('__clipNext'); }
        else if (!sessionStorage.getItem('__clipSeeded')) { localStorage.setItem(key, text); sessionStorage.setItem('__clipSeeded', '1'); }
      } catch { /* storage blocked: the game starts fresh and the capture fails its checks */ }
    }, [CAPTURE.saveKey, save]);
  }
  return ctx;
}

/** Open the game, collect errors, wait for the tab bar. */
export async function openGame(ctx) {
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
  await click(page, `#tabs .tab[data-tab="${name}"]`);
  await wait(page, 500);
  await page.evaluate(() => window.scrollTo(0, 0));
}

// --- One way to wait, tap and tell the time: stepped while filming, Playwright's own otherwise ---------
// While a page is being filmed (page.__film, set by captureMoment) its clock is frozen: nothing
// moves unless we step, so every wait is "step and grab", and taps go straight to the mouse
// (Playwright's own click waits on page timers that no longer run). Building the keeper save
// stays in real time and uses Playwright as before.

/** Seconds: the virtual clock while filming (the time of the next picture), the wall clock otherwise. */
const now = page => (page.__film ? page.__film.now() : Date.now() / 1000);

/** Wait ms of game time. */
const wait = (page, ms) => (page.__film ? page.__film.steps(stepsFor(ms)) : page.waitForTimeout(ms));

/** Wait until fn(arg) is true in the page, at most timeoutMs of game time. Returns false when it never was (soft) or throws. */
async function until(page, fn, arg, { timeoutMs = 10_000, what = 'the page', soft = false, sparse = false } = {}) {
  if (!page.__film) {
    const ok = await page.waitForFunction(fn, arg, { polling: 'raf', timeout: timeoutMs }).then(() => true, e => { if (soft) return false; throw e; });
    return ok;
  }
  for (let k = stepsFor(timeoutMs); ; k--) {
    if (await page.evaluate(fn, arg)) return true;
    if (k <= 0) break;
    await page.__film.steps(1, { sparse });
  }
  if (soft) return false;
  throw new Error(`stepped clock: ${what} did not happen within ${stepsFor(timeoutMs)} steps (${timeoutMs / 1000} s of game time)`);
}

/** Tap the i-th match of a selector, with a real mouse press on its centre. */
async function click(page, sel, i = 0) {
  if (!page.__film) return i ? page.locator(sel).nth(i).click() : page.click(sel);
  const p = await page.evaluate(([q, k]) => {
    const n = document.querySelectorAll(q)[k];
    if (!n) return null;
    let b = n.getBoundingClientRect();
    // (also when a fixed bar covers its centre: a press there would land on the bar, as the third Fuse press did on 15 Dec)
    const hit = () => { const e = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return !!e && (e === n || n.contains(e) || e.contains(n)); };
    if (b.top < 0 || b.bottom > innerHeight || !hit()) { n.scrollIntoView({ block: 'center', behavior: 'instant' }); b = n.getBoundingClientRect(); }
    return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
  }, [sel, i]);
  if (!p) throw new Error(`nothing to tap at ${sel}${i ? ` [${i}]` : ''}`);
  await page.mouse.click(p.x, p.y);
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
  if (!best) {
    // CLIP_TEST_KEEP_PAGE_TEXT=1: a test take of the tool itself (never a clip to post): film on with the page's text
    // around the egg. The no-show boxes are still recorded, so verify.mjs fails the clip for it.
    if (TEST_KEEP_PAGE_TEXT) { console.log('TEST TAKE: no place on the Shop page leaves the egg clear of the game\'s text; filming anyway (the self-check will fail this clip)'); return; }
    throw new Error('no place on the Shop page leaves the egg clear of the game\'s text (the Shop layout changed, or a long name wraps)');
  }
  await page.evaluate(y => window.scrollTo(0, y), best.s);
  await wait(page, 150);
}

/**
 * Wait until a creature picture in `sel` is on screen; returns when. The game marks the box
 * "shown" when it puts the picture in, but the file can still be decoding (the loading block
 * shows meanwhile), so also wait for the picture's own file to decode and two frames to paint.
 */
async function artShown(page, sel) {
  await until(page, q => {
    const n = document.querySelector(q);
    return !!n && n.dataset.artState === 'shown' && !!n.querySelector('img, svg, canvas');
  }, sel, { timeoutMs: 15_000, soft: true });
  // The file's decode is real work outside the page's clock: wait for it in real time (3 s at most), then two painted frames.
  await page.evaluate(async q => {
    const n = document.querySelector(q);
    const pic = n?.querySelector('image[data-art], img');
    const url = pic ? (pic.getAttribute('href') || pic.getAttribute('src')) : null;
    const real = ms => (window.__clock ? window.__clock.realWait(ms) : new Promise(r => setTimeout(r, ms)));
    if (url) { const im = new Image(); im.src = url; await Promise.race([im.decode().catch(() => null), real(3000)]); }
    if (!window.__clock?.frozen()) await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  }, sel).catch(() => null);
  if (page.__film) await page.__film.steps(2);
  return now(page);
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
  await click(page, sel);
  await until(page, () => !!document.querySelector('#hatch:not(.hidden) #hatch-egg'), null, { timeoutMs: 20_000, what: 'the egg card opening' });
  const shownAt = now(page);
  onShown?.(shownAt);
  await wait(page, 450);
  const eggBox = measure ? await boxOf(page, '#hatch-egg') : null;
  if (measure) await quietBehind(page, eggBox);
  const noShow = measure ? noShowAt(await pageText(page)) : null;
  const taps = [];
  for (let i = 0; i < 3; i++) {
    if (!(await page.$('#hatch-egg:not(.hidden)'))) break;
    if (measure && i === 2) noShow.push(...noShowAt(await pageText(page)).filter(b => !noShow.some(o => o.x === b.x && o.y === b.y && o.w === b.w && o.h === b.h))); // (the page redraws on income ticks)
    const t = now(page);
    if (page.__film) await click(page, '#hatch-egg:not(.hidden)');
    else await page.click('#hatch-egg:not(.hidden)', { force: true }); // the egg wobbles while tapped, so it is never "stable"
    taps.push((t + now(page)) / 2);
    await wait(page, tapGapMs);
  }
  await until(page, () => !!document.querySelector('#hatch-result:not(.hidden)'), null, { timeoutMs: 10_000, what: 'the hatch result' });
  const revealAt = now(page);
  const artAt = measure ? await artShown(page, HATCH_ART) : revealAt;
  await wait(page, holdMs);
  const info = await page.evaluate(() => {
    const r = document.querySelector('#hatch-result');
    return { name: r.querySelector('h2')?.textContent.trim(), meta: r.querySelector('.dim')?.textContent.trim(), isNew: !!r.querySelector('.gold') };
  });
  const boxes = measure ? { egg: eggBox, art: await boxOf(page, HATCH_ART), card: await boxOf(page, '.hatch-card'), showcase: await boxOf(page, '#hatch-art .show-card') } : null;
  const ui = measure ? { text: await boxesOf(page, ['.hatch-card h2', '.hatch-card .dim', '.hatch-card .sc-name', '.hatch-card .sc-meta']), buttons: await boxesOf(page, ['#hatch-done']) } : null;
  const doneAt = now(page);
  await click(page, '#hatch-done');
  await wait(page, 250);
  return { ...info, rarity: rarityOf(info.meta), egg: egg || 'mystery', shownAt, taps, revealAt, artAt, doneAt, boxes, ui, noShow };
}

const rarityOf = meta => (/·\s*([a-z]+)/i.exec(meta || '') || [])[1] || null;


// --- Keeper save -------------------------------------------------------------------
/**
 * Build a keeper save by playing the live game: a new game (read its version from the
 * live page), Cinder's tour marked done, a full purse, then eggs hatched through the Shop.
 * eggs (keepers.mjs): the eggs to hatch, in order (an element, or null for a mystery egg), instead of a seeded mix.
 */
export async function prepareSave(browser, rng, moment = 'hatch', { eggs = null } = {}) {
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
  const n = eggs ? eggs.length : rng.int(...(CAPTURE.prepEggs[moment] || CAPTURE.prepEggs.hatch));
  for (let i = 0; i < n; i++) {
    const egg = eggs ? eggs[i] : rng.next() < 0.35 ? null : rng.pick(elements);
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
      const h = await hatchOne(page, egg, { tapGapMs: CONFIG.capture.tapGapMs, holdMs: last ? CAPTURE.holdRevealMs : 1200, measure: true });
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
  async fusion(page, rng, rec, pick = null) {
    await tab(page, 'den');
    const fusions = [], rounds = pick ? pick.rounds.length : CAPTURE.fusionRounds;
    if (pick) rec.planned = { shape: pick.shape ?? null };
    for (let round = 0; round < rounds; round++) {
      const cards = await page.$$('#den-roster .creature-card');
      if (cards.length < 2) throw new Error('fewer than two creatures in the den');
      const names = await page.$$eval('#den-roster .creature-card .cname', ns => ns.map(n => n.textContent.trim()));
      // Later rounds fuse the newborn (newest first in the roster) with a seeded partner.
      let i = round === 0 ? rng.int(0, cards.length - 1) : 0;
      let j = rng.int(0, cards.length - 2); if (j >= i) j++;
      // A planned clip names its parents by their place in the roster (scout.mjs), the newborn always being first.
      const want = pick?.rounds[round];
      if (want) {
        [i, j] = want.at;
        if (names[i] !== want.parents[0] || names[j] !== want.parents[1]) throw new Error(`fusion ${round + 1}: the den shows ${names[i]} + ${names[j]}, planned ${want.parents.join(' + ')}`);
      }
      await click(page, '#den-roster .creature-card', i); // the den re-renders on ticks: look the card up fresh
      await wait(page, 350);
      await click(page, '#den-roster .creature-card', j);
      await until(page, () => !!document.querySelector('#btn-fuse'), null, { timeoutMs: 5000, what: 'the Fuse button' });
      // Both parents and the Fuse button in view, the parents below the clip's hook band:
      // the den stage CONFIG.fusion.stageTopCss from the top of the screen.
      await page.evaluate(off => {
        const st = document.querySelector('.den-stage');
        const top = st ? st.getBoundingClientRect().top + window.scrollY - off : 0;
        window.scrollTo(0, Math.max(0, top));
        // A long odds panel pushes the Fuse button under the tab bar: scroll on until it is clear (before the boxes are measured).
        const fuse = document.querySelector('#btn-fuse').getBoundingClientRect(), bar = document.querySelector('#tabs')?.getBoundingClientRect();
        if (bar && fuse.bottom > bar.top - 8) window.scrollBy(0, fuse.bottom - bar.top + 8);
      }, CONFIG.fusion.stageTopCss);
      await wait(page, 900);
      const preview = await page.$eval('.den-preview', n => n.innerText.replace(/\s+/g, ' ').trim()).catch(() => null);
      const boxes = { parents: await boxOf(page, '.den-stage'), a: await boxOf(page, '#den-a'), b: await boxOf(page, '#den-b'), fuse: await boxOf(page, '#btn-fuse'), preview: await boxOf(page, '.den-preview') };
      const pairAt = now(page);
      await wait(page, CONFIG.fusion.oddsWaitMs);
      const heldTo = now(page);
      if (pick?.beforePress) await pick.beforePress(); // the parents and the odds on screen, a beat before the press
      const t = now(page);
      await click(page, '#btn-fuse');
      const fuseAt = (t + now(page)) / 2;
      await wait(page, 100);
      // The press starts the fusion: the last reveal goes and the timer comes. If not, the press missed the button.
      if (!(await until(page, () => !!document.querySelector('.fusion-progress') || !document.querySelector('#reveal-art'), null, { timeoutMs: 800, soft: true }))) throw new Error(`fusion ${round + 1}: the Fuse press did not start a fusion`);
      await page.evaluate(() => window.scrollTo(0, 0));
      await wait(page, 900);
      const progressAt = now(page);
      boxes.progress = await boxOf(page, '.fusion-progress');
      // The fusion timer: game time still passes step by step, but the cut never shows it, so only one picture in CAPTURE.sparseEvery is kept.
      await until(page, () => !!document.querySelector('#reveal-art'), null, { timeoutMs: 120_000, what: 'the fusion reveal', sparse: true });
      const revealAt = now(page);
      await page.evaluate(() => window.scrollTo(0, 0));
      const isNew = await page.evaluate(() => /New species discovered/.test(document.body.innerText));
      const artAt = await artShown(page, '#reveal-art');
      await wait(page, round === rounds - 1 ? CAPTURE.holdRevealMs + (pick ? 2600 : 600) : 2000);
      boxes.art = await boxOf(page, '#reveal-art');
      if (!(boxes.art?.w > 0)) throw new Error(`fusion ${round + 1}: the reveal's picture is not on screen`);
      boxes.reveal = await page.evaluate(() => { const b = document.querySelector('#reveal-art')?.closest('.section')?.getBoundingClientRect(); return b ? { x: b.left, y: b.top, w: b.width, h: b.height } : null; });
      const child = await page.evaluate(() => {
        const sec = document.querySelector('#reveal-art')?.closest('.section');
        return { name: sec?.querySelector('h2')?.textContent.trim(), meta: sec?.querySelectorAll('.dim')[1]?.textContent.trim() };
      });
      const endAt = now(page);
      // The roll is the game's own: scout.mjs only knew it beforehand (the child's seed is sealed by its parents).
      if (want && (child.name !== want.child.name || rarityOf(child.meta) !== want.child.rarity)) throw new Error(`fusion ${round + 1}: the game made ${child.name} (${rarityOf(child.meta)}), the scout said ${want.child.name} (${want.child.rarity})`);
      const label = `fusion ${round + 1}`;
      rec.segments.push({ a: pairAt, b: endAt, label });
      const rarity = rarityOf(child.meta);
      rec.events.push({ label, pairAt, ...(pick?.beforePress ? { heldTo } : {}), fuseAt, progressAt, revealAt, artAt, endAt, boxes, name: child.name, rarity, isNew });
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
    await until(page, () => !!document.querySelector('#dex-book'), null, { what: 'the Dex book' });
    const order = rng.shuffle(await page.$$eval('.dex-tab', bs => bs.map(b => b.dataset.el)));
    const pages = [];
    const go = async el => {
      await click(page, `.dex-tab[data-el="${el}"]`);
      await wait(page, 300);
      await page.evaluate(() => window.scrollTo(0, 0)); // the "N / 375 species" counter stays in shot
      await wait(page, 150);
    };
    const counts = await page.$$eval('.dex-tab', bs => bs.map(b => ({ el: b.dataset.el, n: parseInt((b.querySelector('.num')?.textContent || '0').split('/')[0], 10) })));
    counts.sort((x, y) => y.n - x.n);
    const first = counts[0].el;
    await go(first);
    const t0 = now(page);
    rec.hookT = t0 + 0.5;
    await wait(page, 1200);
    pages.push({ element: first, page: 'Base' });
    const book = await boxOf(page, '#dex-book');
    for (let k = 0; k < 2; k++) {               // turn to the hybrid pages: silhouettes to discover
      const t = now(page);
      await click(page, '#dex-next');
      rec.events.push({ label: `turn ${k + 1}`, kind: 'turn', at: (t + now(page)) / 2, boxes: { book } });
      await wait(page, 1400);
      pages.push({ element: first, page: await page.evaluate(() => document.querySelector('#dex-page-title')?.textContent ?? null) });
    }
    const opened = [];
    for (const el of order.filter(e => e !== first).slice(0, 3)) {
      if (opened.length >= 3) break;
      await go(el);
      await wait(page, 500);
      await click(page, '.dex-dot[data-page="0"]');
      await wait(page, 900);
      pages.push({ element: el, page: 'Base' });
      const FOUND = '.dex-page[data-page="0"] .dex-cell.found';
      const nFound = await page.locator(FOUND).count();
      if (!nFound) continue;
      const t = now(page);
      await click(page, FOUND, rng.int(0, nFound - 1));
      const tapAt = (t + now(page)) / 2;
      await until(page, () => !!document.querySelector('#sp-close'), null, { timeoutMs: 5000, what: 'the species card' });
      const openAt = now(page);
      // The live species window shows the species' stages side by side (baby, kid, teen): its pictures are those.
      const artAt = await artShown(page, '#modal .stage-art, #modal .art-big');
      await wait(page, CAPTURE.holdRevealMs);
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
      const endAt = now(page);
      rec.events.push({ label: `species ${opened.length + 1}`, kind: 'species', tapAt, openAt, artAt, endAt, boxes, name: info.name, rarity: info.rarity, isNew: false });
      opened.push(info);
      rec.payoffT = artAt + 1.0;
      await click(page, '#sp-close'); await wait(page, 400);
    }
    if (!opened.length) throw new Error('the Dex capture opened no species');
    rec.segments.push({ a: t0, b: now(page), label: 'dex' });
    const dexCount = await page.evaluate(() => {
      const t = document.querySelector('#tab-collection .section')?.innerText || '';
      const m = /(\d+)\s*\/\s*(\d+) species/.exec(t);
      return m ? `${m[1]}/${m[2]}` : null;
    });
    rec.shows = { pages, opened, dexCount };
    rec.angle = 'calm';
  },

  // --- Scene moments (calm week, 15 Dec) -----------------------------------------------------------------------
  // These record rec.scenes: what each shot shows, in the clip's order (recipes.mjs scenes()). Boxes in CSS px.
  // hold: a planned still; without it the screen itself moves. art: the creature's picture in the shot.

  /**
   * Sparring: pick a fighter, play a real bout to the end (the keeper's own taps: the energy bar on basic turns,
   * the glowing answer on a wind-up, the big move when it is ready). Both fighters, an exchange, the last blow, the win.
   */
  async sparring(page, rng, rec, pick) {
    await tab(page, 'ring');
    const n = await page.locator('#ring-roster .creature-card').count();
    const i = pick?.at ?? rng.int(0, n - 1);
    const name = await page.$$eval('#ring-roster .creature-card .cname', (ns, k) => ns[k].textContent.trim(), i);
    if (pick?.name && pick.name !== name) throw new Error(`the ring shows ${name} at ${i}, planned ${pick.name}`);
    await click(page, '#ring-roster .creature-card', i);
    await wait(page, 300);
    await click(page, '#btn-spar');
    await until(page, () => !!document.querySelector('#fight .fighter.you .fart'), null, { what: 'the fight' });
    await artShown(page, '.fighter.you .fart'); await artShown(page, '.fighter.foe .fart');
    const you = await boxOf(page, '.fighter.you .fart'), foe = await boxOf(page, '.fighter.foe .fart');
    const ringBox = async () => {
      const f = await boxOf(page, '.fighter.foe'), y = await boxOf(page, '.fighter.you');
      return { x: f.x - 5, y: f.y - 5, w: f.w + 10, h: y.y + y.h - f.y + 10 };
    };
    const t0 = now(page), ring = await ringBox();
    await wait(page, 450);             // (the first action comes 750 ms after the fight opens)
    const rival = await page.$eval('.fighter.foe .fname b', x => x.textContent.trim());
    const look = () => page.evaluate(() => {
      const f = document.querySelector('#fight'), btns = [...f.querySelectorAll('#specials button')];
      const box = n => { const b = n.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; };
      const ready = b => b && !b.disabled && !b.classList.contains('queued');
      const queued = btns.some(b => !b.dataset.basic && b.classList.contains('queued'));
      const answer = btns.find(b => b.classList.contains('answer') && ready(b)), bar = f.querySelector('#tap-energy');
      return { end: f.querySelector('#fight-result')?.className ?? null, queued, tap: queued ? null : answer ? box(answer) : ready(btns[3]) ? box(btns[3]) : null, bar: bar && !queued ? box(bar) : null,
        log: [...f.querySelectorAll('#fight-log .ev')].map(x => x.textContent), n: f.querySelectorAll('.fl-counter').length, crit: !!f.querySelector('.fl-crit'), dmg: Math.max(0, ...[...f.querySelectorAll('.fighter.foe .fl-dmg')].map(x => parseInt(x.textContent.replace(/\D/g, ''), 10) || 0)) };
    });
    const marks = [];
    let end = null, sinceTap = 0, last = '';
    for (let k = 0; k < 60 * 45; k++) {
      const s = await look();
      if (s.end) { end = { at: now(page), won: /\bwin\b/.test(s.end) }; break; }
      const t = now(page);
      const key = s.log.slice(0, 4).join('|');
      if (key !== last) { last = key; marks.push({ t, line: s.log[0], counter: s.n > 0, crit: s.crit, dmg: s.dmg }); }
      if (++sinceTap >= 12) {          // a tap about five times a second, like a thumb
        if (s.tap) { await page.mouse.click(s.tap.x, s.tap.y); sinceTap = 0; }
        else if (s.bar) { await page.mouse.click(s.bar.x, s.bar.y); sinceTap = 0; }
      }
      await page.__film.steps(1);
    }
    if (!end) throw new Error('the fight never ended');
    if (!end.won) throw new FightLost(`${name} lost to ${rival}; filming another bout`);
    await wait(page, 3200);
    const winBox = await boxOf(page, '#fight-result');   // (the window moves when the win banner opens)
    rec.bout = { t0, end: end.at, you: { name, art: you }, foe: { name: rival, art: foe }, ring, winBox, marks };
    rec.hookT = t0; rec.payoffT = end.at + 1;
    rec.shows = { bout: { you: name, rival, seconds: +(end.at - t0).toFixed(1), won: true } };
    rec.angle = 'calm';
  },

  /** Growing up: one creature's window at each age (the keeper saves of keepers.mjs --train), its card tilted slowly, then its three ages in the Dex. */
  async growup(page, rng, rec, pick) {
    rec.ages = [];
    for (const [k, age] of ['baby', 'kid', 'teen'].entries()) {
      if (k) await page.__reseed(pick.saves[age]);
      await page.evaluate(() => window.scrollTo(0, 0));
      await tab(page, 'menagerie');
      const i = await page.evaluate(n => [...document.querySelectorAll('.creature-card')].findIndex(c => c.querySelector('.cname')?.textContent.trim() === n.name && new RegExp(`Lv ${n.level}\\b`).test(c.textContent)), { name: pick.name, level: pick.levels[age] });
      if (i < 0) throw new Error(`${pick.name} Lv ${pick.levels[age]} is not in the Menagerie`);
      await click(page, '.creature-card', i);
      await until(page, () => !!document.querySelector('#modal .show-card .sc-art'), null, { what: 'the creature window' });
      await artShown(page, '#modal .show-card .sc-art');
      await wait(page, 300);
      const shot = await tiltShot(page, 3.4);
      rec.ages.push({ age, level: pick.levels[age], ...shot });
      await page.keyboard.press('Escape'); await wait(page, 300);
    }
    await tab(page, 'collection');
    await click(page, `.dex-tab[data-el="${pick.element}"]`); await wait(page, 400);
    await click(page, `.dex-cell.found[data-key="${pick.key}"]`);
    await until(page, () => !!document.querySelector('#stage-cards .stage-art'), null, { what: 'the species window' });
    await artShown(page, '#stage-cards .stage-card:last-child .stage-art');
    await wait(page, 500);
    const a = now(page);
    await wait(page, 2600);
    rec.three = { a, b: now(page), box: await boxOf(page, '#stage-cards'), cards: await page.$$eval('#stage-cards .stage-card', ns => ns.map(n => { const b = n.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; })) };
    rec.hookT = rec.ages[0].a; rec.payoffT = rec.ages[2].a + 1;
    rec.shows = { grown: { name: pick.name, rarity: pick.rarity, levels: pick.levels, fights: pick.fights } };
    rec.angle = 'calm';
  },

  /** A new Dex entry filling in: the parents picked, the "?" on the Dex page, the fusion, the same place filled. */
  async dexfill(page, rng, rec, pick) {
    const cellAt = async (found) => {
      await tab(page, 'collection');
      await click(page, `.dex-tab[data-el="${pick.element}"]`); await wait(page, 400);
      await click(page, `.dex-dot[data-page="${pick.page}"]`); await wait(page, 700);
      const count = await page.evaluate(() => document.querySelector('#tab-collection .section .num').textContent.trim());
      await page.evaluate(() => window.scrollTo(0, 0)); await wait(page, 300);   // (a tap on the page dots scrolled the count away)
      const head = await dexTop(page);
      const headShot = now(page); await wait(page, 2000); const headEnd = now(page);
      // (the empty place is found by its label, the filled one by its key)
      const sel = found ? `.dex-cell[data-key="${pick.key}"]` : `.dex-page[data-page="${pick.page}"] .dex-cell[title="${pick.emptyTitle}"]`;
      await page.evaluate(q => document.querySelector(q).scrollIntoView({ block: 'center', behavior: 'instant' }), sel);
      await wait(page, 900);
      const box = await boxOf(page, sel);
      const a = now(page); await wait(page, 2600);
      return { count, head, headA: headShot, headB: headEnd, a, b: now(page), box };
    };
    const before = { };
    await this.fusion(page, rng, rec, { rounds: pick.rounds, shape: 'dexfill', beforePress: async () => {
      Object.assign(before, await cellAt(false));
      await tab(page, 'den');
    } });
    const e = rec.events[0];
    rec.fill = { before, after: await cellAt(true) };
    rec.payoffT = e.artAt + 1;
    rec.shows = { ...rec.shows, dexCount: `${before.count} → ${rec.fill.after.count} / 375`, filled: pick.key };
    rec.angle = 'calm';
  },

  /** The Dex, calmly: one creature's card, then slowly down a nearly full page, the counter, and a second page. */
  async dexpan(page, rng, rec, pick) {
    await tab(page, 'menagerie');
    const i = await page.evaluate(n => [...document.querySelectorAll('.creature-card')].findIndex(c => c.querySelector('.cname')?.textContent.trim() === n), pick.name);
    if (i < 0) throw new Error(`${pick.name} is not in the Menagerie`);
    await click(page, '.creature-card', i);
    await until(page, () => !!document.querySelector('#modal .show-card .sc-art'), null, { what: 'the creature window' });
    await artShown(page, '#modal .show-card .sc-art');
    await wait(page, 300);
    rec.card = { name: pick.name, rarity: pick.rarity, ...(await tiltShot(page, 3)) };
    await page.keyboard.press('Escape'); await wait(page, 300);
    rec.pages = [];
    for (const el of pick.elements) {
      await tab(page, 'collection');
      await click(page, `.dex-tab[data-el="${el}"]`); await wait(page, 600);
      const headA = now(page); await wait(page, 2200);
      const head = await dexTop(page), headB = now(page);
      await page.evaluate(() => { const g = document.querySelector('.dex-page[data-page="0"] .dex-grid'), b = g.getBoundingClientRect(); window.scrollTo(0, window.scrollY + b.top - 70); });
      await wait(page, 1500);          // (the pictures of the cells come in as they scroll into view)
      const a = now(page); await wait(page, 4200);
      const grid = await boxOf(page, '.dex-page[data-page="0"] .dex-grid');
      const n = await page.locator('.dex-page[data-page="0"] .dex-cell.found').count();
      rec.pages.push({ el, head, headA, headB, a, b: now(page), grid, found: n });
    }
    const dexCount = await page.evaluate(() => document.querySelector('#tab-collection .section .num').textContent.trim());
    rec.hookT = rec.card.a; rec.payoffT = rec.card.a + 1;
    rec.shows = { opened: rec.card.name, pages: rec.pages.map(p => `${p.el} ${p.found}/25`), dexCount: `${dexCount}/375` };
    rec.angle = 'calm';
  },
};

/** The top of the Dex as one box: the count, the element tabs and as much of the page as shows above the tab bar. */
async function dexTop(page) {
  const h = await boxOf(page, '#tab-collection .section'), bar = await boxOf(page, '#tabs');
  return { ...h, h: bar.y - 22 - h.y };
}

/** A bout the keeper lost: make.mjs films another (never shown as a win). */
export class FightLost extends Error {}

/** The open creature window's card, tilted slowly by a pointer going round it (the game's own tilt), `sec` long. */
async function tiltShot(page, sec) {
  const card = await boxOf(page, '#modal .show-card'), art = await boxOf(page, '#modal .show-card .sc-art');
  const head = await boxOf(page, '#modal .show-card .sc-head'), win = await boxOf(page, '#modal .show-card .sc-window');
  const at = k => { const u = 2 * Math.PI * k / (60 * 3.2) - Math.PI / 2; return [card.x + card.w * (0.5 + 0.42 * Math.cos(u)), card.y + card.h * (0.42 + 0.3 * Math.sin(u))]; };
  const round = { k: 0, go: async () => { const [x, y] = at(round.k++); await page.mouse.move(x, y); } };
  await page.__film.steps(30, { each: round.go });      // the card leans in before the shot starts
  const a = now(page);
  await page.__film.steps(Math.round(sec * CAPTURE.stepHz), { each: round.go });
  return { a, b: now(page), card, art, head, win };
}

export const MOMENT_NAMES = Object.keys(MOMENTS);

// --- Recording -------------------------------------------------------------------------
/**
 * Record one moment from a keeper save into outDir. Returns the capture record.
 */
export async function captureMoment(browser, { moment, save, rng, outDir, pick = null, clockShiftMs = 0 }) {
  if (!MOMENTS[moment]) throw new Error(`unknown moment "${moment}" (one of ${MOMENT_NAMES.join(', ')})`);
  const framesDir = join(outDir, 'frames');
  mkdirSync(framesDir, { recursive: true });
  const ctx = await newContext(browser, save, { clock: true, clockShiftMs });
  const { page, errors } = await openGame(ctx);   // (the clock still runs in real time here)
  if (await page.$('#tut-skip')) throw new Error('Cinder\'s tutorial opened on the keeper save');
  await assertNoDevKit(page);
  await page.waitForTimeout(400);

  // From here the page's time only moves when we step it: one step, one lossless picture.
  const cdp = await ctx.newCDPSession(page);
  const frames = [];
  const sparse = [];
  let writing = Promise.resolve(), steps = 0;
  if (!(await page.evaluate(() => !!window.__clock))) throw new Error('the stepped clock is not in the page');
  await page.evaluate(() => { window.__clock.freeze(); });
  const hang = (p, what) => {
    let timer;
    return Promise.race([p, new Promise((_, no) => { timer = setTimeout(() => no(new Error(`stepped clock: ${what} took over ${CAPTURE.stepHangMs / 1000} s at step ${steps} (the page is stuck)`)), CAPTURE.stepHangMs); })]).finally(() => clearTimeout(timer));
  };
  const realT0 = Date.now();
  page.__film = {
    now: () => steps / CAPTURE.stepHz,           // the time of the next picture
    async steps(n, { sparse: thin = false, each = null } = {}) {
      for (let k = 0; k < n; k++) {
        if (each) await each(k, n);              // (a pointer moved a little before each step: a card tilting under a finger)
        if (steps >= CAPTURE.maxSteps) throw new Error(`stepped clock: over ${CAPTURE.maxSteps} steps (${CAPTURE.maxSteps / CAPTURE.stepHz} s of game time); the capture is stuck`);
        const t = steps / CAPTURE.stepHz;
        await hang(page.evaluate(() => window.__clock.step()), 'a step');
        steps++;
        if (thin && steps % CAPTURE.sparseEvery) { if (!sparse.length || sparse[sparse.length - 1].b < t - 1e-9) sparse.push({ a: t, b: t + 1 / CAPTURE.stepHz }); else sparse[sparse.length - 1].b = t + 1 / CAPTURE.stepHz; continue; }
        const shot = await hang(cdp.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true }), 'a picture');
        const buf = Buffer.from(shot.data, 'base64');
        const f = `${String(frames.length).padStart(5, '0')}.png`;
        // hash of the lossless picture: two steps in a row with the same hash are a repeated frame
        frames.push({ f, t, h: createHash('sha1').update(buf).digest('hex').slice(0, 16) });
        writing = writing.then(() => writeFile(join(framesDir, f), buf));
      }
    },
  };
  // Another keeper save, mid-film (growup: the same creature some levels on): the page loads again, then the clock freezes as before.
  page.__reseed = async text => {
    await page.evaluate(([k, t]) => { window.onbeforeunload = null; sessionStorage.setItem('__clipNext', t); void k; }, [CAPTURE.saveKey, text]);
    await page.goto('about:blank');
    await page.goto(CAPTURE.url, { waitUntil: 'load' });
    await page.waitForSelector('#tabs .tab', { timeout: 30_000 });
    await page.waitForTimeout(1200);
    await page.evaluate(() => { document.querySelector('#help-close')?.click(); window.__clock.freeze(); });
    await page.__film.steps(stepsFor(300));
  };
  await page.__film.steps(stepsFor(300));

  const rec = { segments: [], events: [], hookT: null, midT: null, payoffT: null, shows: {}, angle: 'calm' };
  await MOMENTS[moment](page, rng, rec, pick);
  await page.__film.steps(stepsFor(CAPTURE.tailMs));
  const endT = now(page);
  const filmMs = Date.now() - realT0;
  await writing;
  delete page.__film;
  await assertNoDevKit(page);
  assertClean(page, errors, `the ${moment} capture`);
  await ctx.close();

  if (frames.length < 10) throw new Error(`only ${frames.length} frames were captured`);
  const size = pngSize(join(framesDir, frames[0].f));
  const want = { w: Math.round(CAPTURE.viewport.width * CAPTURE.deviceScaleFactor), h: Math.round(CAPTURE.viewport.height * CAPTURE.deviceScaleFactor) };
  if (size.w !== want.w || size.h !== want.h) throw new Error(`the pictures are ${size.w}×${size.h}, not the real device pixels ${want.w}×${want.h}`);
  const out = {
    method: 'stepped',
    stepped: true,
    stepHz: CAPTURE.stepHz,
    msPerFrame: Math.round(filmMs / Math.max(1, steps)),   // filming time per step (real time); says nothing about smoothness
    filmSec: +(filmMs / 1000).toFixed(1),
    steps,
    repeats: countRepeats(frames),                          // two lossless pictures in a row with the same hash (the game drew nothing new)
    ...(sparse.length ? { sparse: sparse.map(x => ({ a: +x.a.toFixed(4), b: +x.b.toFixed(4) })) } : {}),
    frameFormat: 'png',
    frameSize: size,
    url: CAPTURE.url,
    viewport: { ...CAPTURE.viewport, deviceScaleFactor: CAPTURE.deviceScaleFactor },
    moment,
    clockSkew: 0,
    frames,
    endT,
    segments: rec.segments,
    // Brief 087: every timed thing (taps, presses, reveals, page turns) on the frame clock, with its boxes (CSS px).
    events: rec.events,
    hookT: rec.hookT, midT: rec.midT, payoffT: rec.payoffT,
    angle: rec.angle,
    shows: rec.shows,
    // Scene moments and planned fusions: what recipes.mjs lays out.
    ...Object.fromEntries(['planned', 'bout', 'ages', 'three', 'fill', 'card', 'pages'].filter(k => rec[k]).map(k => [k, rec[k]])),
    ...(pick ? { pick: { ...pick, saves: undefined } } : {}),
  };
  writeFileSync(join(outDir, 'capture.json'), JSON.stringify(out, null, 1));
  return out;
}

/** Width and height of a PNG file (its IHDR). */
function pngSize(file) {
  const b = readFileSync(file);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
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
    console.log(`${moment}: ${rec.frames.length} frames (stepped, ${rec.msPerFrame} ms a frame to film, ${rec.repeats} repeated), ${rec.segments.length} segments → ${outDir}`);
    console.log(JSON.stringify(rec.shows));
  } finally { await browser.close(); }
}
