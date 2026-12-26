// real-time check, untouched page: does the chest go away after Collect?
import { createRequire } from 'node:module'; import { createServer } from 'node:http'; import { readFile } from 'node:fs/promises'; import { existsSync, statSync } from 'node:fs'; import { join, extname, dirname } from 'node:path'; import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright'); const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, '..', '..', 'wt-film-live');
const M = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const s = createServer(async (q, r) => { const p = join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/, '/index.html')); if (!existsSync(p) || !statSync(p).isFile()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': M[extname(p)] || 'application/octet-stream' }); r.end(await readFile(p)); });
await new Promise(r => s.listen(0, r)); const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 360, height: 640 } });
await page.addInitScript(() => { window.__mftNoStart = true; }); await page.goto(`http://localhost:${s.address().port}/`); await page.waitForSelector('#tabs .tab'); await page.waitForTimeout(1500);
await page.click('#tut-skip').catch(() => {}); await page.waitForTimeout(500);
await page.evaluate(async () => { const { S } = await import('/js/state.js'); for (const id of S.habitatOrder) S.habitats[id].pool = 900; (await import('/js/ui.js')).renderActiveTab(); });
await page.click('#btn-collect'); for (const t of [200, 800, 1000, 1500, 2500]) { await page.waitForTimeout(t); console.log(t, await page.evaluate(() => [document.querySelectorAll('.chest-pop').length, document.querySelectorAll('.coin-burst').length])); }
await b.close(); s.close();
