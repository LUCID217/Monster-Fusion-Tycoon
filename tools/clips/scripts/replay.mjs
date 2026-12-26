// Replays chain-*.json in the local game copy (output/wt-film-live), headless, through startFusion/tryResolveFusion.
// node replay.mjs seek   -> picks parent seeds whose real roll is the wanted one, writes them into the chain files
// node replay.mjs check  -> replays every chain twice in fresh browser contexts, compares, writes results.json
// Needs NODE_PATH with playwright.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile, writeFile, readdir } from 'node:fs/promises';
import { existsSync, statSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, '..', '..', 'wt-film-live'), FUSIONS = 20;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  const p = join(ROOT, decodeURIComponent(req.url.split('?')[0]).replace(/^\/$/, '/index.html'));
  if (!p.startsWith(ROOT) || !existsSync(p) || !statSync(p).isFile()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': MIME[extname(p)] || 'application/octet-stream' }); res.end(await readFile(p));
});
await new Promise(r => server.listen(0, r));
const browser = await chromium.launch();
const errors = [];
async function game() {
  const ctx = await browser.newContext(); const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(e.message));
  await ctx.addInitScript(() => { window.__mftNoStart = true; });
  await page.goto(`http://localhost:${server.address().port}/`); await page.waitForSelector('#tabs .tab');
  return { ctx, page };
}
const files = (await readdir(HERE)).filter(f => /^chain-.*\.json$/.test(f)).sort();
const mode = process.argv[2];
const { ctx, page } = await game();
if (mode === 'seek') {
  for (const f of files) {
    const chain = JSON.parse(await readFile(join(HERE, f), 'utf8'));
    const found = await page.evaluate(async ({ chain, FUSIONS }) => {
      const { S } = await import('/js/state.js'); const Cr = await import('/js/creature.js'); const F = await import('/js/fusion.js');
      S.counters.fusions = FUSIONS; const out = {};
      for (const [k, P] of Object.entries(chain)) {
        for (let d = 0; d < 400; d++) {
          const sa = P.a.seed + d * 7919, sb = P.b.seed + d * 7919;
          const a = Cr.makeBaseCreature({ ...P.a, rarity: P.rarity, seed: sa }), b = Cr.makeBaseCreature({ ...P.b, rarity: P.rarity, seed: sb });
          const c = F.computeChild(a, b, F.childSeedFor(a, b));
          if (c.rarity === P.want.rarity && c.element === P.want.element && c.cls === P.want.cls && !c.mutated) { out[k] = [sa, sb]; break; }
        }
      }
      return out;
    }, { chain, FUSIONS });
    for (const k of Object.keys(chain)) { if (!found[k]) throw new Error(f + ' ' + k + ' no roll found'); [chain[k].a.seed, chain[k].b.seed] = found[k]; }
    await writeFile(join(HERE, f), JSON.stringify(chain, null, 1)); console.log(f, 'ok');
  }
} else {
  const run = async () => {
    const g = await game(); const all = {};
    for (const f of files) {
      const chain = JSON.parse(await readFile(join(HERE, f), 'utf8'));
      all[f] = await g.page.evaluate(async ({ chain, FUSIONS }) => {
        const { S } = await import('/js/state.js'); const Cr = await import('/js/creature.js'); const F = await import('/js/fusion.js'); const Art = await import('/js/art.js');
        const rows = [];
        for (const [k, P] of Object.entries(chain)) {
          S.pendingFusion = null; S.counters.fusions = FUSIONS;
          const a = Cr.makeBaseCreature({ ...P.a, rarity: P.rarity }), b = Cr.makeBaseCreature({ ...P.b, rarity: P.rarity });
          S.creatures[a.id] = a; S.creatures[b.id] = b;
          const odds = F.fusionOdds(a, b), el = F.childElementOdds(a, b, odds);
          const ok = F.startFusion(a.id, b.id, () => true); if (!ok.ok) throw new Error(ok.why);
          S.pendingFusion.resolveAt = Date.now() - 1;
          const c = F.tryResolveFusion();
          const who = x => ({ name: Cr.displayName(x), element: x.element, art: Art.resolveCreatureArt(x)?.key });
          rows.push({ step: k, a: who(a), b: who(b), parentRarity: P.rarity,
            child: { ...who(c), rarity: c.rarity, seed: c.seed, stats: c.stats, traits: (c.traits || []).map(t => t.id || t), mutated: c.mutated },
            rarityOdds: odds.rarityOdds[c.rarity], elementOdds: el[c.element] });
        }
        return rows;
      }, { chain, FUSIONS });
    }
    await g.ctx.close(); return all;
  };
  const one = await run(), two = await run(), same = JSON.stringify(one) === JSON.stringify(two);
  await writeFile(join(HERE, 'results.json'), JSON.stringify({ same, chains: one }, null, 1));
  console.log('two replays identical:', same);
  for (const [f, rows] of Object.entries(one)) for (const r of rows) console.log(f, r.step, `${r.a.name} + ${r.b.name} -> ${r.child.name} ${r.child.rarity} ${Math.round(r.rarityOdds * 100)}% el ${Math.round(r.elementOdds * 100)}% ${r.child.art}`);
  const names = Object.values(one).flat().flatMap(r => [r.a.name, r.b.name, r.child.name]);
  const sample2 = ['Thistlewyn Seer', 'Flarelark Guardian', 'Gravelwick Guardian', 'Tidepurr Trickster', 'Snowpurr Guardian', 'Quartzwyn Tender', 'Skyfoal Tender', 'Ticklepaw Brute', 'Purrtrot Trickster'];
  console.log('repeated:', JSON.stringify(names.filter((n, i) => names.indexOf(n) !== i)), 'from sample 2:', JSON.stringify(names.filter(n => sample2.includes(n))));
}
console.log('errors:', JSON.stringify(errors.slice(0, 3)));
await browser.close(); server.close();
