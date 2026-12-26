import sys
p=sys.argv[1]+'/film.mjs'
s=open(p,encoding='utf8').read()
s=s.replace("  if (mode === 'stills') {","""  if (mode === 'scan') {
    // What the live game gives for each pair: the replayed pair first, then other individuals of the same two species.
    const r = await ev(async ({ PAIRS, FUSIONS }) => {
      const { S } = await import('/js/state.js'); const Cr = await import('/js/creature.js'); const F = await import('/js/fusion.js');
      S.counters.fusions = FUSIONS; const out = {};
      const one = (P, rar, ds) => { const a = Cr.makeBaseCreature({ ...P.a, rarity: rar, seed: P.a.seed + ds }), b = Cr.makeBaseCreature({ ...P.b, rarity: rar, seed: P.b.seed + ds });
        const c = F.computeChild(a, b, F.childSeedFor(a, b)); return { ds, name: c.name, rarity: c.rarity, element: c.element, odds: F.fusionOdds(a, b).rarityOdds }; };
      for (const [k, P] of Object.entries(PAIRS)) { out[k] = { replay: one(P, P.rarity, 0) };
        for (const rar of ['uncommon', 'rare', 'epic']) { const seen = {}; for (let d = 1; d <= 40; d++) { const c = one(P, rar, d * 100); const id = c.rarity + ' ' + c.name; (seen[id] ||= []).push(d * 100); }
          out[k][rar] = Object.fromEntries(Object.entries(seen).map(([a, b]) => [a, b.length + ': ' + b.slice(0, 3).join(',')])); } }
      return out;
    }, { PAIRS, FUSIONS });
    console.log(JSON.stringify(r, null, 1));
  } else if (mode === 'stills') {""",1)
open(p,'w',encoding='utf8').write(s)
