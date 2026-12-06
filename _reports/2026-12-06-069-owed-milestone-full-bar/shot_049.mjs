// Brief 049: screenshot of an owed (carried) discovery step in the milestone list at 390px.
// Run from the repo root: NODE_PATH=<global node_modules> node _reports/2026-12-06-069-owed-milestone-full-bar/shot_049.mjs
// Seeds the same v9 save as the brief 048 step 4 test (20 species, steps 3 and 8 claimed, 20 not tapped).
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  const path = join(ROOT, decodeURIComponent(req.url.split('?')[0]).replace(/^\/$/, '/index.html'));
  if (!path.startsWith(ROOT) || !existsSync(path)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': MIME[extname(path)] || 'application/octet-stream' });
  res.end(await readFile(path));
});
await new Promise(r => server.listen(0, r));
const BASE = `http://localhost:${server.address().port}/`;

const { ELEMENT_CYCLE, TYPES, CLASSES } = await import(new URL('../../js/config.js', import.meta.url));
const s = JSON.parse(JSON.parse(readFileSync(join(ROOT, 'tests', 'fixtures', 'dex_v9_save.json'), 'utf8')).save);
if (s.pendingFusion) s.pendingFusion = null;
s.lastSeen = Date.now(); s.lineage = {};
s.objectives.milestonesClaimed = { discovery_3: true, discovery_8: true };
for (const element of ELEMENT_CYCLE) for (const type of Object.keys(TYPES)) for (const cls of Object.keys(CLASSES)) {
  const key = `${element}|${type}|${cls}`;
  if (Object.keys(s.discovered).length < 20 && !s.discovered[key]) s.discovered[key] = { name: 'x', element, type, cls, rarity: 'common', seed: 4242, tier: 1, firstAt: 1, count: 1 };
}

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const errors = [];
await ctx.addInitScript(v => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('mft_save', v); sessionStorage.setItem('seeded', '1'); } }, JSON.stringify(s));
const page = await ctx.newPage();
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(BASE);
await page.waitForSelector('#tabs .tab');
await page.waitForTimeout(400);
for (const sel of ['#help-close', '#tut-skip']) { const b = await page.$(sel); if (b) await b.click(); }
await page.click('#tabs .tab[data-tab="objectives"]');
await page.waitForTimeout(400);
const row = await page.evaluate(() => {
  const btn = document.querySelector('[data-milestone="discovery_60"]');
  const el = btn && btn.closest('.objective');
  if (el) el.scrollIntoView({ block: 'center' });
  return el ? el.innerText.replace(/\s+/g, ' ') : null;
});
const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
await page.waitForTimeout(200);
await page.screenshot({ path: join(HERE, 'owed-step-390.png') });
console.log(JSON.stringify({ row, overflow, errors }));
await browser.close(); server.close();
