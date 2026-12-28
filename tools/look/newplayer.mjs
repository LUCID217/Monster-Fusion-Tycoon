// A new player's walk, from the title through the first fusion and home again, then Cinder's Ring tour: every step of both tours shot
// as it stands. Taps are real taps on what Cinder points at.   node tools/look/newplayer.mjs <out-dir> <day|night> [390x844@2] [repo root]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const [OUT, MODE = 'day', SIZE = '390x844@2', ROOTARG] = process.argv.slice(2);
const ROOT = resolve(ROOTARG || join(dirname(fileURLToPath(import.meta.url)), '..', '..'));
const [, W, H, K] = /(\d+)x(\d+)@([\d.]+)/.exec(SIZE).map(Number);
mkdirSync(OUT, { recursive: true });
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const server = createServer(async (req, res) => {
  const path = join(ROOT, decodeURIComponent(req.url.split('?')[0]).replace(/^\/$/, '/index.html'));
  if (!path.startsWith(ROOT) || !existsSync(path)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': MIME[extname(path)] || 'application/octet-stream' }); res.end(await readFile(path));
});
await new Promise(r => server.listen(0, r));
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: K, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
const page = await ctx.newPage(), errs = [];
page.on('pageerror', e => errs.push(e.message)); page.on('console', m => m.type() === 'error' && !/403|ERR_/.test(m.text()) && errs.push(m.text()));
await page.addInitScript(mode => {
  window.__mftFusionReveal = true;
  let s = 12345; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  Math.random = r; crypto.getRandomValues = a => { for (let i = 0; i < a.length; i++) a[i] = Math.floor(r() * 4294967296); return a; };
  if (mode === 'night') try { localStorage.setItem('mft_mode', 'night'); } catch {}
}, MODE);
let n = 0;
const shot = async (name, wait = 900) => { await page.waitForTimeout(wait); const f = `${String(++n).padStart(2, '0')}-${name}`; await page.screenshot({ path: join(OUT, `${f}.png`) }); console.log(f, '|', (await page.evaluate(() => document.querySelector('#tut:not(.aside) #tut-text')?.textContent || '')).replace(/\s+/g, ' ').trim()); };
const says = t => page.waitForFunction(t => document.querySelector('#tut-text')?.textContent.includes(t), t, { timeout: 20000 });
await page.goto(`http://localhost:${server.address().port}/`);
await page.waitForSelector('#start.ready'); await shot('title', 1200);
await page.tap('#start'); await says('Hi, keeper'); await shot('hello', 1600);
await page.tap('#tut-next'); await says('Tap Collect'); await shot('collect');
await page.tap('#btn-collect'); await says('first egg'); await shot('to-the-shop');
await page.tap('#tut-go'); await says('Mystery egg'); await shot('buy-egg', 1200);
await page.tap('#buy-egg'); await page.waitForSelector('#hatch:not(.hidden)'); await shot('egg');
for (let i = 0; i < 3; i++) { await page.tap('#hatch-egg', { force: true }); await page.waitForTimeout(450); }
await shot('hatched', 2200);
await page.tap('#hatch-done'); await says('fun part'); await shot('to-the-chamber');
await page.tap('#tut-go'); await says('two monsters'); await shot('pick', 1300);
await page.tap('#den-roster .creature-card >> nth=0'); await shot('one-picked', 700);
await page.tap('#den-roster .creature-card:not(.selected) >> nth=0'); await page.waitForSelector('#btn-fuse'); await shot('fuse', 1000);
await page.tap('#btn-fuse'); await shot('fusing', 1200);
await page.waitForSelector('#fusion-reveal .fr-card', { timeout: 30000 }); await shot('new-monster', 2600);
await page.tap('#fusion-reveal .fr-ok'); await says('Reserve pen'); await shot('to-the-island');
await page.tap('#tut-go'); await says('Auto-place'); await shot('place', 1400);
await page.tap('#btn-autoplace'); await says('natural'); await shot('gift', 1000);
await page.tap('#tut-next'); await shot('island-of-your-own', 2500);
await page.evaluate(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
await page.tap('#tabs .tab[data-tab=ring]'); await says('wild rival'); await shot('ring-1-rival', 1300);
await page.tap('#tut-next'); await says('Advantage'); await shot('ring-2-pick', 1100);
await page.tap('#tut-next'); await says('Start sparring'); await shot('ring-3-start', 1100);
await page.tap('#btn-spar'); await page.waitForSelector('#fight'); await shot('ring-4-fight', 2500);
await page.waitForFunction(() => !!document.querySelector('#fight .answer, #fight-signal.alarm'), null, { timeout: 60000 }); await shot('ring-5-lesson', 900);
console.log(MODE, SIZE, 'errors:', [...new Set(errs)].join(' | ') || 'none');
await browser.close(); server.close();
