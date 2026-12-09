// Brief 071 (report 092): a rough model of what a free player earns, from the formulas in js/economy.js and
// js/creature.js and the numbers in js/config.js (read live, nothing changed). Run from the repo root:
//   node _reports/2026-12-09-092-brief-071/econ_model.mjs
// Assumptions are written next to each stage. It is a model, not a measurement of real play.
import { readFileSync } from 'node:fs';

const src = readFileSync('js/config.js', 'utf8');
const { CONFIG } = await import('data:text/javascript,' + encodeURIComponent(src));
const E = CONFIG.economy, H = CONFIG.habitats, R = CONFIG.rarity.order;

// One creature's net coins/s. power/charm/vitality = average egg roll (35) + 8 per rarity step, × 6% per tier above 1
// (fusion statTierBonus, rough), × the level multiplier at read time.
function net(c, hab) {
  const step = R.indexOf(c.rarity);
  const base = (CONFIG.creatures.baseStatMin + CONFIG.creatures.baseStatRange / 2 + step * CONFIG.creatures.baseStatPerRarity)
    * (1 + CONFIG.fusion.statTierBonus * (c.tier - 1));
  const lv = 1 + CONFIG.growth.statPerLevel * (c.level - 1);
  const power = base * lv, charm = base * lv, vit = base;
  const sanct = H.sanctuaryBiomes.includes(hab.biome);
  const fill = hab.residents / (H.baseCapacity + H.capacityPerLevel * (hab.level - 1));
  const crowd = Math.round(E.happinessCrowdPenalty * Math.max(0, (fill - E.happinessCrowdStartsAt) / (1 - E.happinessCrowdStartsAt)));
  const match = hab.biome === c.element ? E.happinessElementMatch : 0;
  const happy = Math.min(100, E.happinessBase + match + Math.round(charm * E.happinessCharmFactor) + hab.decorations * E.happinessDecorPer - crowd);
  const exotic = step >= R.indexOf(H.exoticMinRarity);
  const rev = happy < E.unhappyThreshold ? 0 : E.rarityRevenuePerSec[c.rarity] * power / 100
    * Math.pow(happy / 100, E.happinessRevenueCurve) * (H.baseQualityMult + (hab.level - 1) * H.qualityPerLevel)
    * (hab.themed ? 1 + H.themedExhibitBonus : 1) * (sanct && exotic ? H.sanctuaryExoticRevenueMult : 1);
  const upkeep = sanct ? 0 : E.rarityMaintenancePerSec[c.rarity] * (1 - E.vitalityMaintDiscount * Math.min(vit, 100) / 100);
  return rev - upkeep;
}

// Rosters (no class or trait effects: they roughly cancel across a roster).
const cr = (rarity, element, tier, level) => ({ rarity, element, tier, level });
const stages = {
  'Day 1': {
    note: 'Meadow pen at level 2 (4 slots), 4 commons, no decorations; 2 sessions (45 min active in all), 2 returns a day',
    habitats: [{ biome: 'meadow', level: 2, decorations: 0, themed: false, creatures: [cr('common', 'ember', 1, 3), cr('common', 'grove', 1, 2), cr('uncommon', 'tide', 2, 1), cr('common', 'tide', 1, 1)] }],
    activeH: 0.75, returns: 2, collectsPerDay: 8, ringWins: 3, ringTier: 1, dailiesDone: 2, newSpecies: 6,
  },
  'Week 1': {
    note: 'Meadow L3 + Ember L2 + Tide L2, 2 decorations each elemental; 9 creatures (commons in the Meadow, uncommon/rare in matching biomes), levels 4-8; 3 sessions (60 min active), 3 returns',
    habitats: [
      { biome: 'meadow', level: 3, decorations: 1, themed: false, creatures: [cr('common', 'grove', 1, 6), cr('uncommon', 'stone', 2, 5), cr('common', 'frost', 1, 4)] },
      { biome: 'ember', level: 2, decorations: 2, themed: true, creatures: [cr('rare', 'ember', 3, 8), cr('uncommon', 'ember', 2, 6), cr('uncommon', 'ember', 2, 5)] },
      { biome: 'tide', level: 2, decorations: 2, themed: true, creatures: [cr('rare', 'tide', 3, 7), cr('uncommon', 'tide', 2, 5), cr('uncommon', 'tide', 3, 4)] },
    ],
    activeH: 1, returns: 3, collectsPerDay: 12, ringWins: 5, ringTier: 3, dailiesDone: 3, newSpecies: 3,
  },
  'Month 1': {
    note: '6 habitats (Meadow + the 5 elements) at level 4-5, 3-4 decorations, themed; 22 creatures: one epic and 2 rares per elemental habitat, one legendary, levels 8-12; Auto-Collector; 3 sessions (60 min active), 3 returns',
    habitats: [
      { biome: 'meadow', level: 4, decorations: 3, themed: false, creatures: [cr('uncommon', 'grove', 2, 9), cr('uncommon', 'stone', 3, 8), cr('common', 'frost', 1, 8), cr('uncommon', 'tide', 2, 8)] },
      ...['ember', 'stone', 'frost', 'tide', 'grove'].map((el, i) => ({
        biome: el, level: i < 2 ? 5 : 4, decorations: 4, themed: true,
        creatures: [cr(i === 0 ? 'legendary' : 'epic', el, 6, 12), cr('rare', el, 4, 10), cr('rare', el, 4, 9), cr('uncommon', el, 3, 8)].slice(0, i < 3 ? 4 : 3),
      })),
    ],
    activeH: 1, returns: 3, collectsPerDay: 6, ringWins: 5, ringTier: 6, dailiesDone: 3, newSpecies: 1,
  },
};

console.log('stage | creatures | net coins/s | coins per active hour | coins/day from the roster | Ring coins/day | dailies coins/day | essence/day');
for (const [name, s] of Object.entries(stages)) {
  let perSec = 0, n = 0;
  for (const h of s.habitats) {
    h.residents = h.creatures.length;
    for (const c of h.creatures) { perSec += net(c, h); n++; }
  }
  const perHour = perSec * 3600;
  // A return pays at most the collect pool (1 hour of revenue), however long the absence (economy.js:312-317, 333-343).
  // Upkeep isn't capped the same way: it drains for the whole simulated absence (up to 2 h), so the model takes the
  // pool as 1 h of the net (close enough while upkeep is small against revenue).
  const roster = perHour * (s.activeH + s.returns * Math.min(1, E.collectCapSeconds / 3600));
  const ring = s.ringWins * (CONFIG.battle.rewards.coinsBase + CONFIG.battle.rewards.coinsPerTier * (s.ringTier - 1));
  const dailies = s.dailiesDone * CONFIG.objectives.dailyRewardCoins;
  const essence = s.collectsPerDay * E.essenceTricklePerCollect + s.ringWins * CONFIG.battle.rewards.essence
    + s.dailiesDone * CONFIG.objectives.dailyRewardEssence + s.newSpecies * E.discoveryEssenceBonus;
  console.log(`${name} | ${n} | ${perSec.toFixed(2)} | ${Math.round(perHour)} | ${Math.round(roster)} | ${ring} | ${dailies} | ${essence}`);
  console.log(`   ${s.note}`);
}

// The feeding guard for a shop copy: the most a single fed copy can add to a sell value (design store-and-ads 4).
const SV = E.sellValueByRarity, cps = CONFIG.rarityUp.copiesPerStep;
let worst = 0, at = '';
for (const r of Object.keys(cps)) {
  const gain = (SV[R[R.indexOf(r) + 1]] - SV[r]) / cps[r];
  console.log(`feed step ${r} -> ${R[R.indexOf(r) + 1]}: +${SV[R[R.indexOf(r) + 1]] - SV[r]} sell value over ${cps[r]} copies = ${gain.toFixed(1)} a copy`);
  if (gain > worst) { worst = gain; at = r; }
}
console.log(`guard: a shop copy must cost more than ${worst} coins (step from ${at}), and its essence price × ${CONFIG.shop.coinsPerEssence} must too`);

// Lifetime relics a free player can get from milestones (objectives.js:97-104): every ladder step pays 1.
const O = CONFIG.objectives;
const ladders = ['fusionMilestones', 'discoveryMilestones', 'coinMilestones', 'eggMilestones', 'habitatMilestones', 'teenMilestones'];
console.log('lifetime milestone relics:', ladders.reduce((s, k) => s + O[k].length, 0) * O.milestoneRelics);
