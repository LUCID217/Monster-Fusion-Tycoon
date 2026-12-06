// Report 065 (brief 046 Part A step 1): build the seeded Dex test save through the real game, run the
// proposed rebuild (js/dex.js rebuildDex) on it, and print what it could and could not prove.
// Also runs three harder variants of the same save. Nothing is written to any real save: the page's
// storage is a throwaway browser context.
// Run from the repo root:  NODE_PATH=$(npm root -g) node _reports/2026-12-06-065-storybook-dex-part-a/data_check.mjs
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDexTestSave } from '../../tests/dex_seed.mjs';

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
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
await page.goto(`http://localhost:${server.address().port}/`);
await page.waitForSelector('#tabs .tab');

const built = await page.evaluate(buildDexTestSave);
const out = await page.evaluate(async ({ save, made }) => {
  const { rebuildDex, isHybridKey } = await import('/js/dex.js');
  const counts = r => Object.fromEntries(Object.entries(r.discovered).map(([k, e]) => [k, e.count]));
  const summary = r => ({
    base: Object.fromEntries(Object.entries(counts(r)).filter(([k]) => !isHybridKey(k))),
    hybrid: Object.fromEntries(Object.entries(counts(r)).filter(([k]) => isHybridKey(k))),
    moved: r.moved, shared: r.shared, unsure: r.unsure, lost: r.lost, replayed: r.replayed, replayTrusted: r.replayTrusted,
  });
  const v9 = JSON.parse(save);
  const before = Object.fromEntries(Object.entries(v9.discovered).map(([k, e]) => [k, { count: e.count, name: e.name, rarity: e.rarity, tier: e.tier }]));
  const main = rebuildDex(v9);
  // Variant A: three fusions from before the ledger existed (counted, never recorded).
  const a = JSON.parse(save); a.counters.fusions += 3;
  // Variant B: the fusion rules changed since (stand-in: the owned hybrid's element is not what a replay gives).
  const b = JSON.parse(save);
  b.creatures[made.owned.id].element = ['ember', 'stone', 'frost', 'tide', 'grove'].find(e => e !== made.owned.element);
  // Variant C: run it twice (on its own output's map): nothing is taken off a second time.
  const c = JSON.parse(save); c.discovered = main.discovered;
  // Variant D: the same save after a JSON round trip (as loaded from storage).
  return { before, main: summary(main), entries: main.discovered, preLedger: summary(rebuildDex(a)), rulesChanged: summary(rebuildDex(b)),
    twice: JSON.stringify(rebuildDex(c).discovered) === JSON.stringify(main.discovered),
    ledger: Object.entries(v9.lineage).map(([id, r]) => ({ child: id, a: `${r.a.element}|${r.a.type}|${r.a.cls}`, b: `${r.b.element}|${r.b.type}|${r.b.cls}` })),
    owned: Object.values(v9.creatures).length, fusions: v9.counters.fusions, pending: !!v9.pendingFusion };
}, built);

const sorted = o => JSON.stringify(Object.fromEntries(Object.entries(o).sort()));
const result = {
  made: built.made, truth: built.truth, ...out,
  matchesTruth: sorted(out.main.base) === sorted(built.truth.base) && sorted(out.main.hybrid) === sorted(built.truth.hybrid),
  preLedgerMatchesTruth: sorted(out.preLedger.base) === sorted(built.truth.base) && sorted(out.preLedger.hybrid) === sorted(built.truth.hybrid),
};
writeFileSync(join(HERE, 'data_check_out.json'), JSON.stringify(result, null, 2) + '\n');
writeFileSync(join(HERE, 'dex_test_save_v9.json'), built.save + '\n');
console.log(JSON.stringify({ ...result, entries: undefined }, null, 2));
await browser.close(); server.close();
