// Report 066 (brief 046 Part B): the release build (no dev kit) loading the frozen v9 test save. It migrates to v10
// on boot; the pictures show the Dex it then has. Storage is a throwaway browser context.
// Run from the repo root:  NODE_PATH=$(npm root -g) node _reports/2026-12-06-066-storybook-dex-part-b/screens.mjs
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp' };
const server = createServer(async (req, res) => {
  const path = join(ROOT, decodeURIComponent(req.url.split('?')[0]).replace(/^\/$/, '/index.html'));
  if (!path.startsWith(ROOT) || !existsSync(path)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': MIME[extname(path)] || 'application/octet-stream' });
  res.end(await readFile(path));
});
await new Promise(r => server.listen(0, r));
const fixture = JSON.parse(readFileSync(join(ROOT, 'tests', 'fixtures', 'dex_v9_save.json'), 'utf8'));
const v9 = JSON.parse(fixture.save);
v9.pendingFusion.resolveAt = Date.now() + 1e9; v9.lastSeen = Date.now(); v9.battle.tour.done = true;
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
await ctx.addInitScript(raw => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('mft_save', raw); sessionStorage.setItem('seeded', '1'); } }, JSON.stringify(v9));
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(`http://localhost:${server.address().port}/`);
await page.waitForSelector('#tabs .tab');
await page.waitForTimeout(400);
await (await page.$('#help-close'))?.click();
await page.click('#tabs .tab[data-tab="collection"]');
await page.click('.dex-tab[data-el="ember"]');
const settle = async () => { await page.waitForTimeout(900); await page.evaluate(() => document.querySelectorAll('.toast').forEach(t => t.remove())); };
await settle();
await page.screenshot({ path: join(HERE, 'dex-after-migration-page-1.png') });
await page.click('#dex-next'); await settle();
await page.screenshot({ path: join(HERE, 'dex-after-migration-page-2.png') });
const info = await page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('mft_save'));
  return { version: s.version, found: Object.keys(s.discovered).length, hybrids: Object.keys(s.discovered).filter(k => k.includes('hybrid:')),
    v9: Object.keys(s.dexV9).length, backups: Object.keys(localStorage).filter(k => k.includes('.backup.')).length,
    header: document.querySelector('#tab-collection .section').textContent.replace(/\s+/g, ' ').trim(), devkit: !!document.getElementById('devkit-btn') };
});
console.log(JSON.stringify({ ...info, errors }, null, 1));
await browser.close(); server.close();
