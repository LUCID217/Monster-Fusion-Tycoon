// Review 057 probe: the brief 056 guard in the SHIPPED bundle (dist/ over http, service worker in control).
// Usage: NODE_PATH=<global node_modules> node probe057.cjs <repo root>
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = process.argv[2];
const DIST = path.join(ROOT, 'dist');
const PAGE = 'monster-fusion-tycoon.html';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json' };

const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/') p = '/' + PAGE;
  const f = path.join(DIST, p);
  if (!f.startsWith(DIST) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-cache' });
  res.end(fs.readFileSync(f));
});

const out = [];
const log = (ok, msg) => { out.push(`${ok ? 'PASS' : 'FAIL'} ${msg}`); console.log(`${ok ? 'PASS' : 'FAIL'} ${msg}`); };
const keys = page => page.evaluate(() => { const o = {}; for (const k of Object.keys(localStorage).sort()) if (k.startsWith('mft_save')) o[k] = localStorage.getItem(k); return o; });
const controlled = page => page.evaluate(async () => {
  await Promise.race([navigator.serviceWorker.ready, new Promise(r => setTimeout(r, 15000))]);
  for (let i = 0; i < 100 && !navigator.serviceWorker.controller; i++) await new Promise(r => setTimeout(r, 100));
  return !!navigator.serviceWorker.controller;
});

const skipTour = async page => { await page.evaluate(() => document.getElementById('tut-skip')?.click()); await page.waitForTimeout(300);
  const left = await page.evaluate(() => !!document.getElementById('tut-skip')); if (left) throw new Error('tutorial still running'); };
(async () => {
  await new Promise(r => srv.listen(0, r));
  const base = `http://localhost:${srv.address().port}/`;
  const browser = await chromium.launch();
  let fails = 0;
  const check = (ok, msg) => { if (!ok) fails++; log(ok, msg); };
  try {
    // ---- Case 1: a v11 save stored by another tab while this page is open ----
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const A = await ctx.newPage();
    const errors = [];
    A.on('pageerror', e => errors.push(e.message));
    await A.goto(base); await A.waitForSelector('#tabs .tab');
    check(await controlled(A), 'first visit: service worker installed');
    await A.reload(); await A.waitForSelector('#tabs .tab'); await skipTour(A);
    check(await A.evaluate(() => !!navigator.serviceWorker.controller), 'page A is under the service worker');
    await A.evaluate(() => document.getElementById('btn-save').click()); await A.evaluate(() => document.querySelectorAll('#toasts .toast').forEach(t => t.remove()));
    const build = await A.evaluate(() => document.querySelector('meta[name=mft-build]').content);
    out.push(`build ${build}`);
    // Page A has saved its own v10 game.
    const own = JSON.parse(await A.evaluate(() => localStorage.getItem('mft_save')));
    check(own.version === 10, `page A saved its v10 game (version ${own.version})`);
    // Tab B (same address) stores a v11 save and a backup, as the next release would.
    const B = await ctx.newPage();
    await B.goto(base + 'sw.js'); // same origin, no game script: only writes storage
    await B.evaluate(() => {
      const s = JSON.parse(localStorage.getItem('mft_save'));
      s.version = 11; s.levelsMarker = 'v11-from-tab-B'; s.resources.coins = 123456;
      localStorage.setItem('mft_save', JSON.stringify(s));
      localStorage.setItem('mft_save.backup.1', '{"version":10,"planted":true}');
    });
    const before = await keys(A);
    // Every writer on page A: Save button, autosave (20 s), tab hide, Start over confirmed.
    await A.evaluate(() => document.getElementById('btn-save').click());
    await A.waitForTimeout(500);
    const label = await A.evaluate(() => document.getElementById('btn-save').textContent);
    const toasts = await A.evaluate(() => [...document.querySelectorAll('#toasts .toast')].map(t => t.textContent));
    check(/Saving off/.test(label), `Save button label after the refused save: "${label}"`);
    check(toasts.filter(t => /newer version/.test(t)).length === 1, `exactly one "newer version" message (${toasts.length} toasts: ${JSON.stringify(toasts)})`);
    check(JSON.stringify(await keys(A)) === JSON.stringify(before), 'Save button: every mft_save* key byte-identical');
    await A.waitForTimeout(22000);
    check(JSON.stringify(await keys(A)) === JSON.stringify(before), 'autosave after 22 s: every key byte-identical');
    await A.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
    check(JSON.stringify(await keys(A)) === JSON.stringify(before), 'tab hide: every key byte-identical');
    await A.evaluate(() => document.getElementById('btn-wipe').click());
    const gotConfirm = await A.evaluate(() => !!document.getElementById('cfm-yes'));
    check(!gotConfirm, 'Start over after the lock: no wipe dialog (the newer-save message instead)');
    if (gotConfirm) await A.evaluate(() => document.getElementById('cfm-yes').click());
    check(JSON.stringify(await keys(A)) === JSON.stringify(before), 'Start over: every key byte-identical');
    // Reload page A (still under the worker): boot meets the v11 save.
    await A.evaluate(() => Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true }));
    await A.reload(); await A.waitForSelector('#tabs .tab'); await A.waitForTimeout(1500);
    check(await A.evaluate(() => !!navigator.serviceWorker.controller), 'reloaded page A is under the service worker');
    check(JSON.stringify(await keys(A)) === JSON.stringify(before), 'reload: every key byte-identical');
    check(/Saving off/.test(await A.evaluate(() => document.getElementById('btn-save').textContent)), 'reload: saving off shown');
    check(errors.length === 0, `no page errors (${JSON.stringify(errors)})`);
    await ctx.close();

    // ---- Case 2: Start over dialog opened BEFORE the v11 save arrives ----
    const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const C = await ctx2.newPage();
    await C.goto(base); await C.waitForSelector('#tabs .tab'); await controlled(C);
    await C.reload(); await C.waitForSelector('#tabs .tab'); await skipTour(C);
    await C.evaluate(() => document.getElementById('btn-wipe').click());
    check(await C.evaluate(() => !!document.getElementById('cfm-yes')), 'case 2: wipe dialog open');
    await C.evaluate(() => { const s = JSON.parse(localStorage.getItem('mft_save')); s.version = 11; s.levelsMarker = 'x'; localStorage.setItem('mft_save', JSON.stringify(s)); });
    const before2 = await keys(C);
    const creaturesBefore = await C.evaluate(() => document.querySelectorAll('[data-creature-id], .creature-card').length);
    await C.evaluate(() => document.getElementById('cfm-yes').click());
    await C.waitForTimeout(500);
    check(JSON.stringify(await keys(C)) === JSON.stringify(before2), 'case 2: confirmed Start over deleted nothing');
    check(/Saving off/.test(await C.evaluate(() => document.getElementById('btn-save').textContent)), 'case 2: saving off shown');
    out.push(`case 2 creature nodes before ${creaturesBefore}, after ${await C.evaluate(() => document.querySelectorAll('[data-creature-id], .creature-card').length)}`);
    await ctx2.close();

    // ---- Case 3: same-version save stored by another tab is written over as before ----
    const ctx3 = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const D = await ctx3.newPage();
    await D.goto(base); await D.waitForSelector('#tabs .tab'); await controlled(D);
    await D.reload(); await D.waitForSelector('#tabs .tab'); await skipTour(D);
    await D.evaluate(() => { const s = JSON.parse(localStorage.getItem('mft_save')); s.otherTab = true; localStorage.setItem('mft_save', JSON.stringify(s)); });
    await D.evaluate(() => document.getElementById('btn-save').click());
    const s3 = JSON.parse(await D.evaluate(() => localStorage.getItem('mft_save')));
    check(s3.version === 10 && !s3.otherTab, 'case 3: a same-version stored save is written over (saving stays on)');
    check(!/Saving off/.test(await D.evaluate(() => document.getElementById('btn-save').textContent)), 'case 3: saving not switched off');
    await ctx3.close();
  } finally {
    await browser.close(); srv.close();
  }
  out.push(fails ? `PROBE: ${fails} FAILED` : 'PROBE: ALL PASS');
  fs.writeFileSync(path.join(__dirname, 'probe057.out.txt'), out.join('\n') + '\n');
  console.log(fails ? `PROBE: ${fails} FAILED` : 'PROBE: ALL PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
