// ============================================================================
// test-portals.mjs: plays the two portal packages (out/crazygames, out/itch from tools/build-portals.sh) the way the
// portals show them: the game in a sandboxed iframe on another site's page. Run by build-portals.sh (or alone after it).
// At 412x915 (phone) and 1366x768 (laptop), for each package: it loads, the first hatch works through Cinder's
// tour, the save is still there after a reload, mute works (and CrazyGames' own muteAudio wins while it is on), a
// hidden tab pauses (no coins counted, gameplayStop sent on CrazyGames), zero console errors, and no request leaves
// the package (the CrazyGames copy may also ask for its SDK, which is stubbed here: no network in the test).
// Needs the `playwright` package and Chromium, like tests/run.mjs.
// ============================================================================
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SDK_URL = 'https://sdk.crazygames.com/crazygames-sdk-v3.js';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.bin': 'application/octet-stream', '.css': 'text/css', '.json': 'application/json' };

// The SDK stand-in: records calls in the game frame, and lets the test flip CrazyGames' muteAudio setting.
const SDK_STUB = `window.__cg = [];
(function () {
  const listeners = [];
  const settings = { muteAudio: false, disableChat: false };
  window.__cgSetMute = on => { settings.muteAudio = on; listeners.forEach(f => f({ ...settings })); };
  window.CrazyGames = { SDK: { init: async () => { window.__cg.push('init'); }, game: {
    settings, addSettingsChangeListener: f => listeners.push(f), removeSettingsChangeListener: () => {},
    gameplayStart: () => window.__cg.push('start'), gameplayStop: () => window.__cg.push('stop'),
    loadingStart: () => {}, loadingStop: () => {}, happytime: () => {} },
    environment: 'crazygames',
    // Ads (ADR 0020): an ad that starts, then finishes; records the type and the game's mute switch while it plays.
    ad: { hasAdblock: async () => false, requestAd: (type, cb) => { window.__cgAds.push(type); cb.adStarted();
      setTimeout(() => { window.__cgAdMuted.push(document.getElementById('btn-mute')?.getAttribute('aria-pressed')); cb.adFinished(); }, 120); } } } };
  window.__cgAds = []; window.__cgAdMuted = [];
})();`;

let failures = 0;
const ok = (cond, msg) => { if (!cond) throw new Error(msg); };

async function run(browser, copy, dir, size) {
  const name = copy.replace('-basic', ''), ads = copy === 'crazygames'; // crazygames-basic: the SDK, but no ads
  // The portal's page lives on another site than the game's files, with the iframe sandbox both portals allow. Both
  // sites are served from the package by Playwright (Chrome blocks a loopback page inside another loopback origin).
  const GAME = 'https://game.portal.test/';
  const game = `${GAME}index.html`;
  const host = 'https://www.portal.test/game';
  const ctx = await browser.newContext({ viewport: size });
  await ctx.addInitScript(() => { window.__mftNoStart = true; }); // straight past the title screen
  await ctx.route(`${GAME}**`, async r => {
    const path = decodeURIComponent(new URL(r.request().url()).pathname);
    const file = normalize(join(dir, path === '/' ? 'index.html' : path));
    if (!file.startsWith(dir) || !existsSync(file)) return r.fulfill({ status: 403, body: '' }); // itch.io answers a missing file with 403
    r.fulfill({ status: 200, contentType: TYPES[extname(file)] || 'application/octet-stream', body: await readFile(file) });
  });
  const errors = [], outside = [];
  await ctx.route(SDK_URL, r => (name === 'crazygames' ? r.fulfill({ contentType: 'text/javascript', body: SDK_STUB }) : r.abort()));
  await ctx.route(host, r => r.fulfill({ contentType: 'text/html', body: `<!doctype html><html><body style="margin:0;background:#222">
    <iframe id="game" src="${game}" style="border:0;width:100vw;height:100vh" allow="autoplay; fullscreen; gamepad"
      sandbox="allow-scripts allow-same-origin allow-popups allow-forms allow-pointer-lock allow-downloads"></iframe></body></html>` }));
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('request', r => {
    const u = r.url();
    if (/^(data|blob):/.test(u) || u.startsWith(GAME) || u === host) return;
    if (name === 'crazygames' && u === SDK_URL) return;
    outside.push(u);
  });
  const boot = async () => {
    await page.goto(host);
    const f = await (await page.waitForSelector('#game')).contentFrame();
    await f.waitForSelector('#tabs .tab', { timeout: 20000 });
    await f.waitForTimeout(400);
    return f;
  };
  let f = await boot();
  // Nothing a portal must not show: no Store, no sign-in, no install prompt, no link off the site.
  const offsite = await f.evaluate(() => [...document.querySelectorAll('a[href]')].map(a => a.href).filter(h => !h.startsWith(location.href.replace(/[^/]*$/, '')) && !h.startsWith('blob:') && !h.startsWith('data:')));
  ok(offsite.length === 0, 'links off the site: ' + offsite.join(' '));
  ok(!(await f.$('#btn-store, #menu-store, [data-store]')), 'a Store entry is showing');
  ok(!(await f.$('link[rel="manifest"]')), 'Add to Home Screen manifest still linked');
  // Accounts, the Store and the dev kit are forced off in a portal copy whatever js/config.js says.
  const sw = await f.evaluate(async () => { const m = await import('config'); return [m.CONFIG.accounts.enabled, m.CONFIG.payments.enabled, m.DEV_KIT_BUILD]; });
  ok(sw.every(v => v === false), 'accounts, payments or the dev kit on in a portal copy: ' + sw);
  // Cinder's six-action first run on the habitat home screen (ship items 16f, 17): collect, free egg, hatch, pick two,
  // fuse (the guided first fusion), place. The same taps a new keeper makes.
  const taps = await f.evaluate(async () => (await import('config')).CONFIG.tutorial.hatchTaps);
  const go = async () => { await f.waitForSelector('#tut-go', { timeout: 8000 }); await f.click('#tut-go'); await f.waitForTimeout(300); };
  await f.click('#tut-next');
  await f.waitForFunction(() => !document.querySelector('#btn-collect')?.disabled, null, { timeout: 8000 });
  await f.click('#btn-collect'); await f.waitForTimeout(300);
  await go(); // to the Shop
  await f.click('#buy-egg'); await f.waitForSelector('#hatch:not(.hidden)');
  for (let i = 0; i < taps; i++) { await f.click('#hatch-egg', { force: true }); await f.waitForTimeout(150); }
  await f.waitForSelector('#hatch-done', { state: 'visible', timeout: 8000 }); await f.click('#hatch-done'); await f.waitForTimeout(300);
  await go(); // to Fusion
  for (const i of [0, 1]) { await f.locator('#den-roster .creature-card').nth(i).click(); await f.waitForTimeout(250); }
  const fusions0 = await f.evaluate(async () => (await import('state')).S.counters.fusions);
  await f.click('#btn-fuse'); await f.waitForTimeout(300);
  // The helix and the reveal card take a tap to close; Cinder's button waits for the fusion to finish.
  const closeReveal = async () => {
    const ok = await f.$('.fr-ok');
    if (ok && await ok.isVisible()) { await ok.click({ force: true }); return; }
    if (await f.$('#fusion-reveal')) await f.click('#fusion-reveal', { force: true, position: { x: 20, y: 20 } }).catch(() => {});
  };
  for (let i = 0; i < 60 && !(await f.$('#tut-go')); i++) { await closeReveal(); await f.waitForTimeout(400); }
  for (let i = 0; i < 10 && await f.$('#fusion-reveal'); i++) { await closeReveal(); await f.waitForTimeout(400); }
  await go(); // back to the island
  // Either the button to tap, or (nobody left to place) Cinder's last step: looking once, 0.3 s in, missed a late button (28 Dec 2026).
  await f.waitForSelector('#btn-autoplace, #tut-next', { timeout: 8000 });
  if (await f.$('#btn-autoplace')) { await f.click('#btn-autoplace'); await f.waitForTimeout(300); }
  await f.waitForSelector('#tut-next', { timeout: 8000 }); await f.click('#tut-next'); await f.waitForTimeout(300);
  const tour = await f.evaluate(async () => { const { S } = await import('state'); return { done: S.tutorial.done, fusions: S.counters.fusions, overlay: !!document.getElementById('tut') }; });
  ok(tour.done && !tour.overlay && tour.fusions === fusions0 + 1, 'the first run (guided fusion) did not finish: ' + JSON.stringify(tour));
  // The full card's 1024 px picture comes out of its pack (portal copies only): open the new creature's card.
  const hatched = await f.evaluate(async () => Object.keys((await import('state')).S.creatures).length);
  ok(hatched >= 1, 'no creature after the hatch: ' + hatched);
  const hi = await f.evaluate(async () => {
    const { S } = await import('state');
    const { creatureHiSrc, PORTAL_ART } = await import('art');
    const url = await creatureHiSrc(Object.values(S.creatures).at(-1));
    if (!url) return { packs: !!PORTAL_ART?.hi, w: 0 };
    const img = new Image(); img.src = url; await img.decode(); URL.revokeObjectURL(url);
    return { packs: !!PORTAL_ART?.hi, w: img.naturalWidth };
  });
  ok(hi.packs && hi.w === 1024, 'the 1024 px picture did not come out of its pack: ' + JSON.stringify(hi));
  // Save persists across a reload (localStorage inside the portal's iframe).
  await f.evaluate(async () => (await import('save')).saveGame());
  const before = await f.evaluate(async () => { const { S } = await import('state'); return { n: Object.keys(S.creatures).length, eggs: S.counters.eggsBought, tut: S.tutorial.done }; });
  f = await boot();
  const after = await f.evaluate(async () => { const { S } = await import('state'); return { n: Object.keys(S.creatures).length, eggs: S.counters.eggsBought, tut: S.tutorial.done }; });
  ok(after.n === before.n && after.eggs === before.eggs && after.eggs >= 1, `save lost on reload: ${JSON.stringify(before)} -> ${JSON.stringify(after)}`);
  // Mute: the game's switch survives a reload; CrazyGames' muteAudio wins while on and gives the keeper's choice back.
  const muteState = () => f.evaluate(async () => (await import('sound')).muted());
  await f.click('#btn-mute');
  ok(await muteState() === true, 'mute switch did not mute');
  await f.click('#btn-mute');
  ok(await muteState() === false, 'mute switch did not unmute');
  if (name === 'crazygames') {
    await f.evaluate(() => window.__cgSetMute(true));
    ok(await muteState() === true, 'CrazyGames muteAudio did not mute');
    await f.evaluate(() => window.__cgSetMute(false));
    ok(await muteState() === false, 'the keeper\'s sound did not come back after CrazyGames unmuted');
    ok(await f.evaluate(() => localStorage.getItem('mft_muted')) === null, 'CrazyGames\' mute was stored as the keeper\'s choice');
  }
  // A hidden tab pauses: no coins counted while hidden, and CrazyGames hears gameplayStop then gameplayStart.
  await f.evaluate(() => { Object.defineProperty(document, 'visibilityState', { get: () => 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  const ticks0 = await f.evaluate(async () => (await import('state')).S.resources.coins);
  await f.waitForTimeout(2500);
  const ticks1 = await f.evaluate(async () => (await import('state')).S.resources.coins);
  await f.evaluate(() => { Object.defineProperty(document, 'visibilityState', { get: () => 'visible', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  await f.waitForTimeout(300);
  ok(ticks1 === ticks0, `coins moved while hidden: ${ticks0} -> ${ticks1}`);
  if (name === 'crazygames') {
    const calls = await f.evaluate(() => window.__cg.join(','));
    ok(calls === 'init,start,stop,start', 'CrazyGames calls: ' + calls);
  }
  // Ads (ADR 0020). CrazyGames: a rewarded ad through the SDK pays +10 essence once; a midgame ad is requested at a
  // natural break (after the grace sessions); the game mutes while it plays and gets the keeper's sound back.
  // itch.io: no ad code, no reward buttons.
  await f.click('#tabs .tab[data-tab="shop"]'); await f.waitForTimeout(400);
  if (ads) {
    const e0 = await f.evaluate(async () => (await import('state')).S.resources.essence);
    ok(await f.$('#ad-essence button[data-ad="essence"]'), 'no rewarded button in the CrazyGames copy');
    await f.click('#ad-essence button[data-ad="essence"]'); await f.waitForTimeout(600);
    const e1 = await f.evaluate(async () => (await import('state')).S.resources.essence);
    ok(e1 === e0 + 10, `the rewarded ad paid ${e1 - e0} essence, want 10`);
    await f.evaluate(() => { const r = JSON.parse(localStorage.getItem('mft_ads') || '{}'); r.sessions = 3; localStorage.setItem('mft_ads', JSON.stringify(r)); });
    f = await boot(); // session 4: past the grace sessions
    await f.waitForTimeout(400);
    const shown = await f.evaluate(async () => (await import('ads')).breakPoint('ring'));
    const ads = await f.evaluate(() => ({ types: window.__cgAds.join(','), muted: window.__cgAdMuted.join(','), calls: window.__cg.join(',') }));
    ok(shown && ads.types === 'midgame', 'the midgame ad was not requested at a break: ' + JSON.stringify(ads));
    ok(ads.muted === 'true' && await muteState() === false, 'the game was not muted during the ad, or the sound did not come back: ' + JSON.stringify(ads));
    ok(/stop,start$/.test(ads.calls), 'gameplayStop/Start not sent around the ad: ' + ads.calls);
  } else {
    ok(!(await f.$('button[data-ad]')), `a reward button in the ${copy} copy`);
    ok(await f.evaluate(() => import('ads').then(() => 'loaded', () => 'absent')) === 'absent', `the ${copy} copy carries the ads module`);
    await f.click('#tabs .tab[data-tab="ring"]'); await f.waitForTimeout(300);
    ok(!(await f.$('button[data-ad]')), `a reward button in the Ring of the ${copy} copy`);
    ok(await f.evaluate(async () => (await import('ui_ads')).breakPoint('ring')) === false, 'a break showed an ad');
    if (name === 'crazygames') ok(await f.evaluate(() => window.__cgAds.length) === 0, 'the Basic Launch copy asked for an ad');
  }
  const overflow = await f.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  ok(overflow <= 1, 'sideways overflow: ' + overflow);
  ok(errors.length === 0, 'console errors: ' + errors.join(' | '));
  ok(outside.length === 0, 'requests outside the package: ' + [...new Set(outside)].join(' '));
  await ctx.close();
}

// The SDK arriving late or never, and ads switched off (22 Dec 2026). CrazyGames copy only, phone size.
const DISABLED_STUB = SDK_STUB + `;window.CrazyGames.SDK.ad.requestAd = (type, cb) => { window.__cgAds.push(type); cb.adError({ code: 'adsDisabled', message: 'Basic Launch' }); };`;
async function sdkCase(browser, dir, { delay = 0, body = SDK_STUB, noThumbs = false, check }) {
  const GAME = 'https://game.portal.test/';
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 } });
  const timers = [];
  try {
    await ctx.route(`${GAME}**`, async r => {
      const path = decodeURIComponent(new URL(r.request().url()).pathname);
      const file = normalize(join(dir, path));
      if (noThumbs && path.includes('/thumbs/')) return r.fulfill({ status: 403, body: '' });
      if (!file.startsWith(dir) || !existsSync(file)) return r.fulfill({ status: 403, body: '' });
      r.fulfill({ status: 200, contentType: TYPES[extname(file)] || 'application/octet-stream', body: await readFile(file) });
    });
    await ctx.route(SDK_URL, r => {
      const send = () => r.fulfill({ contentType: 'text/javascript', body }).catch(() => {});
      if (delay === Infinity) return; // never answers
      if (delay) timers.push(setTimeout(send, delay)); else return send();
    });
    const page = await ctx.newPage(), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    const t0 = Date.now();
    await page.goto(`${GAME}index.html`, { waitUntil: 'commit' });
    await page.waitForSelector('#tabs .tab', { timeout: 5000 }); // playable within 5 s whatever the SDK does
    const playable = Date.now() - t0;
    await page.waitForSelector('#tut-skip'); await page.click('#tut-skip');
    await page.click('#tabs .tab[data-tab="shop"]'); await page.waitForSelector('#buy-egg');
    await check(page, playable);
    const odd = errors.filter(e => !(noThumbs && /status of 403/.test(e)));
    ok(odd.length === 0, 'console errors: ' + odd.join(' | '));
  } finally { timers.forEach(clearTimeout); await ctx.close(); }
}
const REWARD = '#ad-essence button[data-ad="essence"]';
// Review 22 Dec 2026: the home screen's ready-ahead monsters also work where big pictures come out of packs.
async function homeAhead(page) {
  await page.evaluate(async () => {
    const { S } = await import('state'), E = await import('economy'), Cr = await import('creature');
    S.resources.coins = 1e6;
    for (const b of ['ember', 'frost']) E.buyHabitat(b);
    for (const h of S.habitatOrder.slice(1)) { const c = Cr.makeBaseCreature({ element: S.habitats[h].biome, rarity: 'common', seed: 33 }); c.habitatId = h; S.creatures[c.id] = c; }
    (await import('save')).saveGame();
  });
  await page.reload({ waitUntil: 'commit' }); await page.waitForSelector('#hm-next'); await page.waitForTimeout(3500);
  const hops = await page.evaluate(async () => {
    const out = [], make = URL.createObjectURL; let made = 0;
    URL.createObjectURL = b => { made++; return make.call(URL, b); };
    for (let i = 0; i < 6; i++) {
      document.querySelector('#hm-next').click();
      await new Promise(q => requestAnimationFrame(() => requestAnimationFrame(q)));
      const m = [...document.querySelectorAll('.hm-mon-in')];
      out.push(!!document.querySelector('.hm-scenes img.on') && m.length > 0 && m.every(x => x.classList.contains('hi')));
      await new Promise(q => setTimeout(q, 300));
    }
    return { out, made };
  });
  ok(hops.out.every(Boolean), 'an island or its monsters were not ready at the tap: ' + JSON.stringify(hops));
  ok(hops.made === 0, `kept pictures were read out of their packs again: ${hops.made}`);
}
const essence = page => page.evaluate(async () => (await import('state')).S.resources.essence);
// Packed thumbnails (27 Dec 2026): the 128 px pictures come out of packs, the same bytes as our own site's files, with no
// request for a single thumbnail; a pack that can't be read leaves the 512 px file to stand in.
async function drawThumbs(page) {
  return page.evaluate(async () => {
    const { makeBaseCreature } = await import('creature'), { mountArt } = await import('ui'), { resolveCreatureArt } = await import('art');
    const box = document.createElement('div'); box.style.cssText = 'position:fixed;inset:0;z-index:999;display:flex;flex-wrap:wrap;background:#fff'; document.body.append(box);
    const out = [];
    for (const element of ['ember', 'frost', 'tide']) for (const type of ['beast', 'avian', 'wyrm']) {
      const c = makeBaseCreature({ element, type, cls: 'seer', rarity: 'common', seed: 9 }), el = document.createElement('div');
      el.style.cssText = 'width:96px;height:96px'; box.append(el); mountArt(el, c, { thumb: true }); out.push([el, c]);
    }
    for (let i = 0; i < 80 && !out.every(([el]) => el.querySelector('image[data-key]')); i++) await new Promise(q => setTimeout(q, 100));
    const res = [];
    for (const [el, c] of out) {
      const href = el.querySelector('image[data-key]')?.getAttribute('href') || '', img = new Image(); img.src = href; await img.decode().catch(() => {});
      const bytes = href ? new Uint8Array(await (await fetch(href)).arrayBuffer()) : [];
      let h = 0; for (const b of bytes) h = (h * 31 + b) | 0;
      res.push({ key: resolveCreatureArt(c).key, blob: href.startsWith('blob:'), w: img.naturalWidth, n: bytes.length, h });
    }
    box.remove();
    return res;
  });
}
const SDK_CASES = [
  ['thumbnails come out of their packs unchanged', { check: async page => {
    const r = await drawThumbs(page);
    for (const t of r) {
      const file = await readFile(join(ROOT, 'assets', 'creatures', '128', `${t.key}.webp`));
      let h = 0; for (const b of file) h = (h * 31 + b) | 0;
      ok(t.blob && t.w === 128 && t.n === file.length && t.h === h, 'not the packed thumbnail: ' + JSON.stringify(t));
    }
  } }],
  ['CrazyGames rules: every screen at 800x450 has no text under 11 px and no sideways scroll; page text is not selectable', { check: async page => {
    await page.setViewportSize({ width: 800, height: 450 });
    const small = [];
    // A fresh game has nothing to claim, so the tabs show no number: put one on, or its size is never looked at (28 Dec 2026).
    await page.evaluate(() => { const b = document.createElement('span'); b.className = 'badge'; b.id = 'badge-probe'; b.textContent = '3'; document.querySelector('#tabs .tab').append(b); });
    const badge = await page.$eval('#badge-probe', b => { const px = parseFloat(getComputedStyle(b).fontSize), seen = b.getClientRects().length > 0; b.remove(); return { px, seen }; });
    ok(badge.seen && badge.px >= 11, 'the number on a tab is under 11 px: ' + JSON.stringify(badge));
    for (const tab of ['menagerie', 'den', 'shop', 'ring', 'collection', 'objectives']) {
      await page.evaluate(t => document.querySelector(`#tabs .tab[data-tab="${t}"]`).click(), tab); await page.waitForTimeout(500);
      small.push(...await page.evaluate(t => {
        const out = [], walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let n = walk.nextNode(); n; n = walk.nextNode()) {
          const e = n.parentElement, px = parseFloat(getComputedStyle(e).fontSize);
          if (n.data.trim() && !/^(SCRIPT|STYLE)$/.test(e.tagName) && e.getClientRects().length && px > 0 && px < 11) out.push(`${t}: "${n.data.trim().slice(0, 20)}" ${px}px`); // 0 px: an icon's emoji kept for screen readers
        }
        if (document.documentElement.scrollWidth > innerWidth + 1) out.push(`${t}: sideways scroll`);
        return out;
      }, tab));
    }
    ok(small.length === 0, small.slice(0, 5).join(' | '));
    ok(await page.evaluate(() => getComputedStyle(document.body).userSelect) === 'none', 'page text can be selected');
  } }],
  ['a thumbnail pack that fails: the 512 px picture stands in', { noThumbs: true, check: async page => {
    const r = await drawThumbs(page);
    ok(r.every(t => !t.blob && t.w === 512), 'no stand-in: ' + JSON.stringify(r));
  } }],
  ['home screen: islands and monsters ready before the tap', { check: homeAhead }],
  ['SDK script never answers: playable, no reward button', { delay: Infinity, check: async page => {
    await page.waitForTimeout(1500);
    ok(!(await page.$('button[data-ad]')), 'a reward button with no SDK');
    ok(await page.evaluate(async () => (await import('ads')).breakPoint('ring')) === false, 'a break showed an ad with no SDK');
  } }],
  ['SDK script arrives after 10 s: gameplayStart sent, rewarded ad pays', { delay: 10000, check: async (page, playable) => {
    ok(playable < 5000 && !(await page.$(REWARD)) && await page.evaluate(() => !window.CrazyGames), 'the SDK was already there');
    await page.waitForSelector(REWARD, { timeout: 15000 });
    ok(await page.evaluate(() => window.__cg.join(',')) === 'init,start', 'late SDK calls: ' + await page.evaluate(() => window.__cg.join(',')));
    const e0 = await essence(page);
    await page.click(REWARD); await page.waitForTimeout(600);
    ok(await essence(page) === e0 + 10, 'the late SDK\'s rewarded ad did not pay 10');
    ok(await page.evaluate(() => window.__cg.join(',')) === 'init,start,stop,start', 'calls around the ad: ' + await page.evaluate(() => window.__cg.join(',')));
  } }],
  ['adsDisabled on a rewarded tap: nothing paid, buttons gone for the session', { body: DISABLED_STUB, check: async page => {
    await page.waitForSelector(REWARD);
    const e0 = await essence(page);
    await page.click(REWARD); await page.waitForTimeout(400);
    // Past the ordinary 60 s no-fill wait the buttons must still be gone, and nothing more is asked.
    const r = await page.evaluate(async () => { const a = await import('ads'), dn = Date.now; Date.now = () => dn() + 3600e3;
      try { return [a.rewardedReady('essence'), a.rewardedReady('rivals'), await a.breakPoint('ring')]; } finally { Date.now = dn; } });
    ok(r.every(v => v === false), 'ads still offered after adsDisabled: ' + r);
    ok(!(await page.$('button[data-ad]')) && await essence(page) === e0, 'a button is left, or something was paid');
    ok(await page.evaluate(() => window.__cgAds.join(',')) === 'rewarded', 'asked again after adsDisabled');
  } }],
  ['adsDisabled on a midgame break: the reward buttons go before any tap', { body: DISABLED_STUB, check: async page => {
    await page.waitForSelector(REWARD);
    await page.evaluate(async () => { const { CONFIG } = await import('config'); CONFIG.ads.interstitial.graceSessions = 0; await (await import('ads')).breakPoint('ring'); });
    ok(await page.evaluate(() => window.__cgAds.join(',')) === 'midgame', 'no midgame request was made');
    ok(!(await page.$('button[data-ad]')), 'a reward button is left after adsDisabled');
  } }],
];

const browser = await chromium.launch();
for (const name of ['crazygames-basic', 'crazygames', 'itch']) {
  const dir = join(ROOT, 'out', name);
  if (!existsSync(join(dir, 'index.html'))) { console.error(`✗ ${name}: out/${name}/index.html missing (run bash tools/build-portals.sh)`); failures++; continue; }
  for (const size of [{ width: 412, height: 915 }, { width: 1366, height: 768 }]) {
    const label = `${name} ${size.width}x${size.height}`;
    const t0 = Date.now();
    try { await run(browser, name, dir, size); console.log(`✓ ${label} (${((Date.now() - t0) / 1000).toFixed(1)} s)`); }
    catch (e) { failures++; console.log(`✗ ${label}: ${e.message.split('\n')[0]}`); }
  }
}
for (const [label, spec] of SDK_CASES) {
  const dir = join(ROOT, 'out', 'crazygames');
  if (!existsSync(join(dir, 'index.html'))) break; // already counted above
  try { await sdkCase(browser, dir, spec); console.log(`✓ crazygames, ${label}`); }
  catch (e) { failures++; console.log(`✗ crazygames, ${label}: ${e.message.split('\n')[0]}`); }
}
await browser.close();
if (failures) { console.error(`${failures} portal test(s) failed`); process.exit(1); }
console.log('portal packages: every test passed');
