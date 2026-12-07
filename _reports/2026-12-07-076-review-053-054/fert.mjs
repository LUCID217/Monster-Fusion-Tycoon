const root = process.argv[2];
const { fusionCost } = await import(root + '/js/fusion.js');
const { S } = await import(root + '/js/state.js');
const { CONFIG } = await import(root + '/js/config.js');
S.tutorial.done = true; S.tutorial.freeFusionUsed = true;
const mk = traits => ({ id: Math.random(), tier: 1, traits, element: 'ember' });
for (const [label, a, b] of [['plain', [], []], ['one fertile', ['fertile'], []], ['two fertile', ['fertile'], ['fertile']]])
  console.log(label, JSON.stringify(fusionCost(mk(a), mk(b))), 'Help says from', CONFIG.fusion.baseCostCoins, '/', CONFIG.fusion.baseCostEssence);
