// ============================================================================
// CONFIG — THE tuning file.
// Every balance knob in the game lives here, grouped the way a designer tunes:
//   FUSION / ECONOMY / RARITY / HABITATS / SHOP / OBJECTIVES / SAVE.
// Nothing below should require hunting through code to rebalance.
// ============================================================================

export const CONFIG = {

  // --------------------------------------------------------------------------
  // FUSION — costs, timing, inheritance variance, mutation
  // --------------------------------------------------------------------------
  fusion: {
    // Two-tone (brief 005): children of these rarities from different-element parents carry
    // the other parent's element as an accent colour (markings layer in art.js).
    twoToneRarities: ['legendary', 'mythic'],
    baseCostCoins: 50,          // coin cost of a tier-1 fusion...
    costCoinsPerTier: 60,       // ...+ this per (combined parent tier)
    baseCostEssence: 5,         // essence cost of a tier-1 fusion...
    costEssencePerTier: 4,      // ...+ this per (combined parent tier)
    baseTimeSec: 6,             // fusion resolve time at tier 1 (kept short: it's drama, not a wall)
    timePerTierSec: 4,          // + seconds per combined parent tier
    maxTimeSec: 90,             // hard cap so deep fusions never feel punitive

    statVariance: 0.25,         // stats inherit parent avg ±25% (uniform)
    statTierBonus: 0.06,        // +6% flat stat growth per child tier (fusion should trend upward)
    statCap: 999,               // absolute stat ceiling
    maxTier: 12,                // creatures at this tier can no longer be fused (endgame trophies)

    // --- 5/5/5 axis rules (schema v5). Each axis resolves independently. ---
    // ELEMENT: same → kept. "Feeds" pair (A feeds B, next on the cycle) →
    // child takes the FED element + a stat bonus. "Overcomes" pair (two steps
    // apart) → volatile: dice between the parents, with a chance to mutate
    // into a third element. On the 5-cycle every distinct pair is one or the
    // other, so `otherPairWeights` is only a fallback for unknown elements.
    feedStatBonus: 0.08,         // ×1.08 to all child stats on a feeds pairing
    volatileOvercomerWeight: 0.5,// overcomes pair: chance the child keeps the OVERCOMING parent's element
    volatileMutationChance: 0.20,// overcomes pair: chance to mutate into one of the other 3 elements
    volatileStatBonus: 0.10,     // ×1.10 to all child stats on a volatile pairing
    volatileUpgradeBonus: 0.05,  // + rarity upgradeChance on a volatile pairing (replaces old element-diversity bonus)
    baseMutationChance: 0.04,    // any pairing: small chance the element mutates anyway (keeps surprises alive)
    otherPairWeights: [0.5, 0.5],// fallback weighted dice [parentA, parentB]
    // TYPE: same → kept. Otherwise 60/40 in favour of the RARER parent
    // (higher rarity; tie → higher tier; full tie → coin flip).
    typeRarerParentWeight: 0.60,
    typeTieWeight: 0.5,         // full tie on rarity AND tier: parent A's type gets this share (0.5 = coin flip)
    // CLASS: resolved by the learnable recipe table CLASS_RECIPES below.
  },

  // --------------------------------------------------------------------------
  // ECONOMY — passive revenue, maintenance, happiness, offline progress
  // --------------------------------------------------------------------------
  economy: {
    tickSeconds: 1,             // simulation granularity
    // ---- Economy v14 (brief A, economy one-pager sections 2, 4, 5; Eugene 17 Dec "on a trial basis"). ----
    // Every number below is a tuning knob: change it here and nothing else needs touching.
    // Earnings per monster per MINUTE = earnPerMinByRarity × happiness band × (1 + earnPerLevel × (level − 1))
    //   × class × traits (× themed exhibit, × the Meadow's exotic cut). Power and habitat quality no longer count.
    earnPerMinByRarity: {       // base coins per minute by rarity (common to mythic is ×10, was ×110)
      common: 10, uncommon: 16, rare: 25, epic: 40, legendary: 65, mythic: 100,
    },
    earnPerLevel: 0.04,         // +4% earnings for each level above 1
    // Upkeep per monster per MINUTE: the island's food bill, taken from that island's chest, NEVER from the purse.
    // Meadow (sanctuary) residents and monsters in the reserve pen eat nothing. Vitality, class and traits still scale it.
    upkeepPerMinByRarity: {
      common: 0, uncommon: 2, rare: 5, epic: 10, legendary: 20, mythic: 35,
    },
    // Happiness bands: three readable steps replace the old curve and the "earns nothing below 25" rule.
    bands: {
      grumpyBelow: 40,          // happiness under this is Grumpy...
      grumpyMult: 0.5,          // ...and earns ×0.5
      contentMult: 1.0,         // 40..74 is Content: ×1
      joyfulAt: 75,             // happiness at or above this is Joyful...
      joyfulMult: 1.5,          // ...and earns ×1.5
      joyfulChestBonus: 0.25,   // a Joyful island's chest holds +25% (island happiness = its residents' average)
    },
    // Tend: one free tap per island per 4-hour window (CONFIG.limits.windowSeconds).
    tend: {
      happiness: 20,            // + happiness to every resident of the island until the window ends
      poolXp: 10,               // + XP to the trainers' XP pool (S.xpPool) per Tend; spent at a trainer (CONFIG.trainers)
    },
    // Chests and Keepers (per island). chestByKeeper[level] = the coins a chest holds; a chest fills at the island's
    // net rate and stops when full. The Keeper (level 1+) moves coins from the chest to the purse while the game is
    // open, with no limit (ADR 0024). Away time fills chests only, so a better Keeper is worth a bigger chest while you are away.
    chestByKeeper: [500, 1500, 5000, 15000, 40000, 100000], // Keeper level 0 (none, tap only) .. 5
    // Trainers brief (Eugene 20 Dec): Keeper 1 was 1,500 and the ship item 11 bot never had it spare in 2 hours;
    // at 600 it is hired ~10 minutes in. The rest stays a curve (×5, ×4, ×3.75, ×2.7; was 1,500/6,000/20,000/60,000/150,000).
    keeperCost: [               // the price of reaching each Keeper level (index = level); [0] is unused
      null,
      { coins: 600 },
      { coins: 3000 },
      { coins: 12000 },
      { coins: 45000, relics: 1 },
      { coins: 120000, relics: 2 },
    ],
    keeperUnlock: { counter: 'collects', at: 15 }, // the first Keeper is for hire after this many manual collects
    offlineCapSeconds: 14400,   // away time counted up to 4 hours (each chest's size is the real cap)
    vitalityMaintDiscount: 0.5, // at vitality 100, maintenance is reduced by up to 50%

    // Happiness drivers (recomputed continuously, 0..100):
    happinessBase: 55,
    happinessElementMatch: 25,  // habitat biome matches the creature's element
    happinessCrowdPenalty: 14,  // full habitat: up to -14 scaled by fill (a squeeze, not a death trap)
    happinessCrowdStartsAt: 0.5, // crowding starts biting above this fill (0..1), reaching the full penalty at 100%
    happinessCharmFactor: 0.2,  // + charm * this
    happinessDecorPer: 4,       // + per decoration in the habitat (see habitats.maxDecorations)

    offlineMinSeconds: 5,       // shorter absences than this aren't reported as offline progress
    maxTickGapSeconds: 5,       // one live tick simulates at most this much time (a slept tab catches up via offline progress, not here)
    startingCoins: 500,         // Cinder greets new keepers with this (was 250)
    startingEssence: 20,
    startingRelics: 0,
    essenceTricklePerCollect: 1, // essence each manual collect, while CONFIG.limits.allowances.collectEssence lasts (brief 076, report 093 F2)

    // Selling/retiring creatures (also the anti-softlock valve — you can
    // always liquidate a money-losing monster):
    sellValueByRarity: {
      common: 30, uncommon: 90, rare: 300, epic: 1000, legendary: 3200, mythic: 10000,
    },
    sellValuePerTier: 25,       // + coins per tier above 1
    discoveryEssenceBonus: 5,   // essence granted whenever a NEW species is logged
  },

  // --------------------------------------------------------------------------
  // CREATURES — base (egg/starter) stat rolls and the cosmetic variant odds
  // --------------------------------------------------------------------------
  creatures: {
    baseStatMin: 20,            // each base stat = min + roll × range + rarity step × perRarity
    baseStatRange: 30,          // ...so a common rolls 20..50
    baseStatPerRarity: 8,       // ...+8 per rarity step above common
  },

  // --------------------------------------------------------------------------
  // TRAITS — how many passive traits each rarity carries: [boons, burdens].
  // Burden counts are the "power tax": legendary+ creatures are net-NEGATIVE
  // if parked carelessly. `effects` holds every trait's numbers; traits.js
  // keeps the names/icons/biomes and builds the help text from these values.
  // --------------------------------------------------------------------------
  traits: {
    countsByRarity: {
      common: [0, 0], uncommon: [1, 0], rare: [1, 0],
      epic: [2, 1], legendary: [2, 1], mythic: [3, 2],
    },
    effects: {
      // Boons
      prodigy:    { ownRevenueMult: 1.5 },          // +50% own revenue
      frugal:     { ownMaintMult: 0.6 },            // −40% own maintenance
      gildedAura: { habitatRevenueMult: 1.25 },     // +25% revenue to habitat-mates
      muse:       { habitatHappiness: 15 },         // +15 happiness to habitat-mates
      prismHeart: { fusionUpgradeBonus: 0.15 },     // +15% rarity-upgrade chance as a parent
      fertile:    { fusionCostMult: 0.7 },          // −30% fusion cost as a parent
      nightbloom: { ownRevenueMult: 1.6 },          // ×1.6 own revenue (Grove habitat only)
      sunborn:    { ownHappiness: 20 },             // +20 happiness (Ember habitat only)
      tidebound:  { ownMaintMult: 0.5 },            // −50% own upkeep (Tide habitat only)
      // Burdens
      ravenous:   { ownMaintMult: 1.8 },            // ×1.8 own maintenance
      tyrant:     { habitatHappiness: -12, ownRevenueMult: 1.3 }, // sours mates, earns more itself
      fragile:    { ownRevenueMult: 0.75 },         // −25% own revenue
      hoarder:    { habitatRevenueMult: 0.85 },     // −15% revenue from habitat-mates
    },
  },

  // --------------------------------------------------------------------------
  // CLASSES — gear + tycoon role. Every creature has exactly one class.
  // Numbers here are the whole effect; economy.js / fusion.js / shop.js read
  // them through small helpers and never hard-code class behaviour.
  // --------------------------------------------------------------------------
  classes: {
    brute:     { revenueMult: 1.30, maintMult: 1.60 },  // earns big, eats big
    guardian:  { habitatHappiness: 6 },                 // +happiness to EVERY resident of its habitat (itself included)
    tender:    { ownMaintMult: 0.60, habitatMaintMult: 0.90 }, // −40% own upkeep, −10% upkeep for habitat-mates
    seer:      { fusionUpgradeBonus: 0.04,              // + rarity upgradeChance per Seer parent
                 eggUncommonWeightPer: 5,               // + uncommon weight on base eggs per Seer ON EXHIBIT...
                 eggUncommonWeightCap: 15 },            // ...capped. Eggs stay common/uncommon only — never an upkeep bomb.
    trickster: { fusionMutationBonus: 0.08 },           // + element mutation chance per Trickster parent
  },

  // --------------------------------------------------------------------------
  // RARITY — odds, spikes, colors
  // --------------------------------------------------------------------------
  rarity: {
    order: ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic'],
    // Fusion child rarity (ADR 0025, Eugene 23 Dec 2026: "people expect the grind"). It starts from the MIDDLE of the two
    // parents (half-way between two steps: a coin flip), then rolls that start's row: the chance to go up 1, up 2, or down 1.
    // Bonuses (Seers, clashing elements, Prism Heart) add to "up 1".
    fusion: {
      common:    { up: 0.35, up2: 0.05, down: 0 },
      uncommon:  { up: 0.28, up2: 0.04, down: 0.05 },
      rare:      { up: 0.26, up2: 0.03, down: 0.05 },
      epic:      { up: 0.24, up2: 0.02, down: 0.05 },
      legendary: { up: 0.20, up2: 0,    down: 0.05 },
      mythic:    { up: 0,    up2: 0,    down: 0.05 },
    },
    // (v5: the old per-element diversity bonus is gone — creatures carry one
    //  element now. See fusion.volatileUpgradeBonus + classes.seer instead.)
    colors: {                   // UI accent per rarity (borders, glows, log entries)
      common: '#8a94a3', uncommon: '#2fa86a', rare: '#2f7fd6',
      epic: '#9a4fe0', legendary: '#e3920f', mythic: '#e83e68',
    },
    eggWeights: {               // rarity odds when buying a base egg from the shop.
      // Commons/uncommons ONLY: eggs are raw material — FUSION is the rarity
      // engine. A new player must never be handed an upkeep bomb by the shop.
      common: 75, uncommon: 25, rare: 0, epic: 0, legendary: 0, mythic: 0,
    },
  },

  // --------------------------------------------------------------------------
  // HABITATS — biomes, capacity, upgrade & expansion costs
  // --------------------------------------------------------------------------
  habitats: {
    baseCapacity: 3,            // creature slots at level 1
    capacityPerLevel: 1,        // + slots per upgrade level
    maxLevel: 8,
    baseQualityMult: 1.0,       // revenue multiplier at level 1...
    qualityPerLevel: 0.15,      // ...+15% per level
    upgradeBaseCost: 200,       // coins for level 1→2...
    upgradeCostGrowth: 1.9,     // ...×1.9 each further level (exponential wall)
    newHabitatBaseCost: 400,    // coins for your 2nd habitat...
    newHabitatCostGrowth: 2.2,  // ...×2.2 each additional habitat
    maxHabitats: 10,
    maxDecorations: 5,          // decoration slots per habitat
    decorationCost: 120,        // coins per decoration (each adds economy.happinessDecorPer happiness)
    themedExhibitBonus: 0.25,   // +25% habitat revenue when 2+ residents all share an element
    rebiomeCostPerLevel: 150,   // coins per habitat level to convert its biome (keeps upgrades)

    // SANCTUARIES — the safe sandbox at the heart of the on-ramp.
    // Creatures housed in these biomes bill ZERO upkeep, so a new player can
    // buy eggs and fuse freely without ever going broke. The trade-off:
    // exotic creatures (rare+) only earn a fraction there — serious income
    // means moving them to elemental habitats and accepting the upkeep bill.
    sanctuaryBiomes: ['meadow'],
    sanctuaryExoticRevenueMult: 0.5, // rare+ earn this fraction inside a sanctuary
    exoticMinRarity: 'rare',    // "exotic" = this rarity and above (the ones with real upkeep)
    // Biomes a habitat can be built as. 'meadow' is neutral (no element match bonus).
    biomes: ['meadow', 'ember', 'stone', 'frost', 'tide', 'grove'],
  },

  // --------------------------------------------------------------------------
  // SHOP — eggs, resource exchange rates, staff/automation
  // --------------------------------------------------------------------------
  shop: {
    eggCostCoins: 100,          // a base (tier-1, random element) creature egg
    eggCostStep: 50,            // economy v14: +50 coins per egg ever bought...
    eggCostCap: 1000,           // ...up to this price (10× the first egg); the element pick adds its surcharge on top
    elementEggSurcharge: 0.5,   // choosing the egg's element costs +50% on top of the egg price
    // Mercy rule: below this many creatures (a pending fusion's child counts
    // as one) eggs are free so the game can't softlock. Selling is refused
    // at or below the same count, which closes the free-egg → sell farm.
    mercyMinCreatures: 2,
    // Exchange rates (brief 076, Eugene 10 Dec: "100 coins to buy 1 essence"; "a relic is worth 120 essence").
    // Each currency has one job: coins run the menagerie, essence is time and fusions, relics are rare.
    // Every round trip loses value (tests: "every round trip loses value"). How many a keeper may buy is in
    // CONFIG.limits.allowances (buyEssence, buyRelic); selling, forging and breaking have no limit.
    coinsPerEssence: 25,        // sell 1 essence for this many coins (was 15)
    essenceCostCoins: 100,      // buy 1 essence for this many coins (was 25; 4× the sell price, so the loop loses)
    essencePerRelic: 40,        // break 1 relic into this much essence (a third of its forge price)
    relicCostEssence: 120,      // forge 1 relic from this much essence: the anchor every other price is set from
    relicCostCoins: 12000,      // buy 1 relic with coins (brief 076): 1 per 12 hours (CONFIG.limits.allowances.buyRelic)
    // Radiant egg — a relic sink that guarantees a high-rarity base creature.
    // GATED: locked until the player has fused enough to understand upkeep —
    // early milestone relics must not buy a money-pit on day one.
    radiantEggRelics: 1,
    radiantEggUnlockFusions: 15,
    radiantEggWeights: { common: 0, uncommon: 0, rare: 70, epic: 25, legendary: 5, mythic: 0 },
    // Staff / automation (one-time purchases):
    groundskeeperCost: 3,       // relics: +10 happiness to ALL creatures, forever
    groundskeeperHappiness: 10,
    fusionRitualistCost: 5,     // relics: fusion timers run 2x faster
    fusionRitualistSpeed: 2,
    // Staff unlock gates: hire becomes available once the lifetime counter reaches `at`.
    staffUnlocks: {
      groundskeeper:   { counter: 'discoveries', at: 8 },
      fusionRitualist: { counter: 'fusions', at: 10 },
    },
    // Rotating monster shop (brief 087, design store-and-ads section 4, ADR 0016; Eugene 11 Dec, economy sheet Q7, Q8).
    // Each 4-hour window (CONFIG.limits.windowSeconds, the same rotation number as windowNo()) shows `slots` base
    // species from a seeded shuffle of all 125, each once per cycle; never a hybrid. A copy is `rarity`, tier 1,
    // level 1, seeded from (rotation, slot, copy), and costs copyCoins OR copyEssence; at most copiesPerRotation per
    // slot per rotation, coins and essence together. Feeding guard: copyCoins and copyEssence × coinsPerEssence stay
    // above the most one fed copy can add to a sell value (test "shop copies can't be fed for profit").
    rotating: {
      slots: 2,
      rarity: 'common',
      copyCoins: 4000,
      copyEssence: 40,
      copiesPerRotation: 5,
      scheduleRotations: 6,     // rotations the schedule lists after the current one (24 hours)
    },
  },

  // --------------------------------------------------------------------------
  // OBJECTIVES — dailies + milestone rewards
  // --------------------------------------------------------------------------
  objectives: {
    dailyCount: 3,              // dailies offered per day
    dailyRewardEssence: 10,
    dailyRewardCoins: 200,
    // Possible targets per daily kind (one is picked per day, date-seeded).
    // Keep each list's length: the daily roll indexes into it.
    // earn was 500/2000/8000: 8000 took a new keeper ~90 minutes of play (ship item 11 playthrough, 2026-12-20).
    dailyTargets: {
      fuse: [1, 2, 3], collect: [3, 5, 10], egg: [1, 2, 3],
      earn: [500, 1500, 4000], discover: [1, 2, 3], upgrade: [1, 2, 3],
    },
    // Milestone thresholds → each step pays milestoneRelics
    fusionMilestones: [1, 5, 15, 40, 100, 250],
    discoveryMilestones: [9, 24, 60, 150, 360],  // brief 046: ×3 for the 375-species Dex (were 3, 8, 20, 50, 120)
    coinMilestones: [1000, 10000, 100000, 1000000],
    eggMilestones: [3, 10, 25, 60],
    habitatMilestones: [2, 4, 7, 10],
    teenMilestones: [1, 5, 15, 40],            // brief 058: creatures raised to teen by levelling (migrated teens don't count)
    lessonMilestones: [1, 5, 15],              // trainers brief: trainer lessons taken (counters.skillsLearned); step 1 points at the first lesson
    milestoneRelics: 1,
  },

  // --------------------------------------------------------------------------
  // BATTLE — the Sparring Ring (brief 006): 1v1 auto-battles vs seeded AI
  // opponents. Basic (builder) moves fire on their own; the keeper chooses
  // the specials. Everything is simulated from a seed + the keeper's choices
  // (battle.js), so a replay with the same taps gives the same fight.
  // --------------------------------------------------------------------------
  battle: {
    hpBase: 100,                // max HP = hpBase + vitality × hpPerVitality
    hpPerVitality: 2,
    damagePowerRef: 50,         // damage = move power × (1 + power / this): scales with stats
    damageVariance: 0.10,       // ±10% per hit (seeded)
    maxEnergy: 100,             // energy runs 0..this, never outside it
    startEnergy: 10,
    energyCharmRef: 200,        // builder energy gain × (1 + charm / this)...
    energyGainCap: 2,           // ...capped at ×2
    critBase: 0.05,             // crit chance = critBase + charm × critPerCharm, capped at critMax
    critPerCharm: 0.0005,
    critMax: 0.30,
    critMult: 1.5,
    overcomeMult: 1.2,          // attacker's element overcomes the defender's (ember > frost …): bonus damage
    resistMult: 0.85,           // defender's element overcomes the attacker's: reduced damage
    maxActions: 80,             // fight stops after this many actions; higher HP share wins (tie → rival)
    opponentStatMult: 0.77,     // rivals copy the fighter's stats × this...
    opponentStatVariance: 0.10, // ...±10% per stat (seeded)
    aiSpecialChance: 0.6,       // rival fires a useful special it can afford with this chance per action
    healBelowHp: 0.6,           // rival only heals below this HP share
    stepMs: 1390,               // UI pacing: one action every this many ms (not balance)
    warningMs: 2780,            // UI pacing: on a warning, how long the keeper has to answer before the fighter acts
    closeCallHp: 0.35,          // UI: a fight ending with the rival at or below this HP share gets a "So close!" banner
    rewards: {                  // paid once per WIN, while a paid win is left (CONFIG.limits.allowances.paidWins)
      coinsBase: 25,            // coins per win at tier 1...
      coinsPerTier: 10,         // ...+ this per tier above 1
      essence: 3,               // essence per win
    },                          // losing costs nothing; with no paid win left, sparring is just for fun
    rivalBuilderGain: 25,       // energy a rival's builder gives (before charm and chill); the fighter's: moves.<builder>.gain
    // Counters (ADR 0021): the rival picks each move one action ahead and warns before its element special. The class
    // move with an `answer` (below, in moves) can be used only on a warning and beats the warned move: block (part of
    // the hit), breaks (lands first: the move is lost, and this share of its cost with it), reveal (foresight dodges it
    // and shows the rival's next moves), ward (no after-effect), fizzle (drain takes the energy it needs).
    windup: {
      chance: 0.75,             // when the rival can pay for its big move, it picks (and warns of) it with this chance
      powerMult: 1.2,           // a warned big move hits this much harder than the same move unwarned
      exposed: { mult: 1.65, turns: 3 }, // a countered rival takes this much more damage for this many of its actions
    },
    xp: {                       // brief 058 (design ring-and-growth 2b): XP a settled fight gives the fighter
      win: 30,
      loss: 12,                 // taking part counts; walking away gives nothing
      fullFightsPerDay: 15,     // fights a day (all creatures together) that give XP; after that, fights are for fun
    },                          // One rival never pays a fighter more than one win's XP (Eugene, 23 Dec 2026; ADR 0023)
    // A win against a rival whose element beats the fighter's pays more coins and XP (Eugene, 23 Dec 2026). Simulated win
    // rates, level 1 to 12: Advantage 95-99%, Even 65-94%, Risky 14-71%. Losing still pays the plain `xp.loss`.
    riskyWinMult: 2,
    // New rivals (ADR 0023): beating a rival brings the next one free. Skipping one uses CONFIG.limits.allowances.newRivals;
    // with none left a skip costs coins or essence, each one dearer than the last until the 4-hour window turns.
    newRival: { coins: 200, essence: 2 }, // price of the first bought skip; the nth costs n times this
    // Traits as battle passives. Boons help, burdens hurt (biome traits stay habitat-only).
    traitPassives: {
      prodigy:    { damageMult: 1.10, desc: '+10% damage' },
      frugal:     { costMult: 0.85,   desc: 'specials cost 15% less energy' },
      gildedAura: { startEnergy: 25,  desc: 'starts with 25 energy' },
      muse:       { energyMult: 1.15, desc: '+15% energy gain' },
      prismHeart: { critBonus: 0.08,  desc: '+8% crit chance' },
      fertile:    { regenPct: 0.02,   desc: 'heals 2% max HP each action' },
      ravenous:   { hpMult: 0.90,     desc: '−10% max HP' },
      tyrant:     { damageMult: 1.15, hpMult: 0.90, desc: '+15% damage, −10% max HP' },
      fragile:    { hpMult: 0.80,     desc: '−20% max HP' },
      hoarder:    { costMult: 1.15,   desc: 'specials cost 15% more energy' },
    },
    // The 20 moves: every creature has 4 = its element's builder + special,
    // and its class's two specials. `power` 0 = no damage. Status effects
    // (burn, chill, thorns, vulnerable, taunted, weakened, foresight) last
    // `turns` of the affected creature's own actions.
    elementMoves: {
      ember: ['cinderSnap', 'flareBurst'],
      stone: ['pebbleToss', 'rockslide'],
      frost: ['frostNip', 'hailstorm'],
      tide:  ['sprayJab', 'undertow'],
      grove: ['thornLash', 'brambleWall'],
    },
    classMoves: {
      brute:     ['heavySlam', 'armourBreak'],
      guardian:  ['bulwark', 'taunt'],
      tender:    ['mend', 'cleanse'],
      seer:      ['weaken', 'foresight'],
      trickster: ['energyDrain', 'switcheroo'],
    },
    moves: {
      // Element builders: fire automatically, build energy (the fighter's gain; a rival's is rivalBuilderGain).
      cinderSnap:  { name: 'Cinder Snap',  icon: '🔥', builder: true, power: 9, gain: 15 },
      pebbleToss:  { name: 'Pebble Toss',  icon: '🪨', builder: true, power: 9, gain: 15 },
      frostNip:    { name: 'Frost Nip',    icon: '❄️', builder: true, power: 9, gain: 15 },
      sprayJab:    { name: 'Spray Jab',    icon: '💧', builder: true, power: 9, gain: 15 },
      thornLash:   { name: 'Thorn Lash',   icon: '🌿', builder: true, power: 9, gain: 15 },
      // Element specials: the keeper chooses when; they spend most of the bar, so one now may mean no counter later.
      flareBurst:  { name: 'Flare Burst',  icon: '💥', cost: 75, power: 29, burn: { dmg: 5, turns: 3 } },
      rockslide:   { name: 'Rockslide',    icon: '⛰️', cost: 90, power: 44 },
      hailstorm:   { name: 'Hailstorm',    icon: '🌨️', cost: 75, power: 27, chill: { mult: 0.5, turns: 3 } },
      undertow:    { name: 'Undertow',     icon: '🌊', cost: 75, power: 29, lifesteal: 0.5 },
      brambleWall: { name: 'Bramble Wall', icon: '🌵', cost: 68, power: 20, thorns: { reflect: 0.4, turns: 3 } },
      // Class specials.
      heavySlam:   { name: 'Heavy Slam',   icon: '🪓', cost: 40, power: 22, answer: { breaks: 1 } },
      armourBreak: { name: 'Armour Break', icon: '🔨', cost: 30, power: 18, vulnerable: { mult: 1.3, turns: 3 } },
      bulwark:     { name: 'Bulwark',      icon: '🛡️', cost: 35, power: 0, shieldPct: 0.28, answer: { block: 0.8 } },
      taunt:       { name: 'Taunt',        icon: '📣', cost: 25, power: 9, taunted: { turns: 2 } },
      mend:        { name: 'Mend',         icon: '💚', cost: 36, power: 0, healPct: 0.30 },
      cleanse:     { name: 'Cleanse',      icon: '🫧', cost: 25, power: 8, healPct: 0.35, cleanse: true, answer: { ward: true } },
      weaken:      { name: 'Weaken',       icon: '🌀', cost: 25, power: 15, weakened: { mult: 0.7, turns: 3 } },
      foresight:   { name: 'Foresight',    icon: '👁️', cost: 25, power: 0, foresight: { turns: 4 }, answer: { reveal: 2 } },
      energyDrain: { name: 'Energy Drain', icon: '🔋', cost: 35, power: 6, drain: 35, answer: { fizzle: true } },
      switcheroo:  { name: 'Switcheroo',   icon: '🔀', cost: 25, power: 15, swap: true },
    },
  },

  // --------------------------------------------------------------------------
  // TRAINERS (Eugene, 20 Dec 2026): one trainer per element island (no Meadow trainer). A trainer stands on its island
  // once any habitat there has a Keeper (economy.keeper >= 1). It teaches a monster of its element three lessons on
  // its element special (the Ring's third action), each at a level: the special stays usable from the start as it always was
  // (nobody loses a move); lessons make it stronger, and the third turns it into the element's signature move.
  // A monster with all three is Mastered. The player's first lesson ever is free. The trainers' XP pool (S.xpPool:
  // Tend, fusion and feeding refunds) is spent at any trainer on any monster, one level at a time.
  // Names are placeholders for Eugene (report 2026-12-20-trainers E1).
  // --------------------------------------------------------------------------
  trainers: {
    elements: ['ember', 'stone', 'frost', 'tide', 'grove'],
    names: { ember: 'Rin', stone: 'Flint', frost: 'Mira', tide: 'Coral', grove: 'Moss' },
    titles: { ember: 'Ember trainer', stone: 'Stone trainer', frost: 'Frost trainer', tide: 'Tide trainer', grove: 'Grove trainer' },
    greetings: {
      ember: 'Fire answers a steady heart. Show me what your monster can burn!',
      stone: 'Slow and solid. Every great rockslide starts with one pebble.',
      frost: 'Breathe out, stay calm, and let the cold do the work.',
      tide: 'Go with the current, then pull it back twice as hard.',
      grove: 'Roots first, thorns later. Let us grow something strong.',
    },
    // lessons[i] is lesson i+1: the monster level it needs, its price, and what it does to the element special.
    // Ranks 1-2 scale the special's power (and cost); rank 3 swaps in the signature move below.
    lessons: [
      { level: 5,  coins: 400,  essence: 10, powerMult: 1.15, costMult: 1 },
      { level: 10, coins: 1500, essence: 30, powerMult: 1.3,  costMult: 0.9 },
      { level: 15, coins: 5000, essence: 80, signature: true },
    ],
    firstLessonFree: true,      // the player's first lesson ever costs nothing (S.trainers.taught === 0)
    // Signature moves: the element special after lesson 3 (same action, same move id in a fight's replay).
    // Each is about ×1.45 the base power at ~×0.85 the cost, with a stronger after-effect.
    signature: {
      ember: { name: 'Inferno Burst', icon: '🔥', cost: 64, power: 42, burn: { dmg: 8, turns: 3 } },
      stone: { name: 'Landslide',     icon: '⛰️', cost: 77, power: 64 },
      frost: { name: 'Blizzard',      icon: '❄️', cost: 64, power: 39, chill: { mult: 0.4, turns: 4 } },
      tide:  { name: 'Riptide',       icon: '🌀', cost: 64, power: 42, lifesteal: 0.7 },
      grove: { name: 'Thorn Citadel', icon: '🌳', cost: 58, power: 29, thorns: { reflect: 0.55, turns: 4 } },
    },
    lessonLabels: ['Trained', 'Empowered', 'Signature'], // what each rank is called on the move line
    masteredLabel: 'Mastered',
  },

  // --------------------------------------------------------------------------
  // GROWTH — creature levels (brief 058, design docs/design/ring-and-growth.md 2b). Levels come from XP,
  // mostly from sparring; the level sets the growth stage and multiplies stats where they are read
  // (revenue, happiness, the Ring). Fusion reads the stored stats, so growth never compounds.
  // --------------------------------------------------------------------------
  growth: {
    maxLevel: 15,
    stageMinLevel: { kid: 6, teen: 11 },  // baby 1-5, kid 6-10, teen 11-15 (Eugene, E5)
    xpBase: 40,                 // XP from level 1 to 2
    xpGrowth: 1.25,             // × per level: XP to the next level = round(xpBase × xpGrowth^(level − 1))
    statPerLevel: 0.03,         // stats read × (1 + statPerLevel × (level − 1)): ×1.42 at level 15
    fusionXpRefund: 0.25,       // share of the two parents' lifetime XP (xpTotal) paid into the XP pool (E3)
    feedXpRefund: 0.25,         // brief 067: share of a fed duplicate's lifetime XP (xpTotal) paid into the XP pool
  },

  // --------------------------------------------------------------------------
  // RARITY UP — feeding duplicates (brief 067, design ring-and-growth 2a, Eugene's E2 A). A creature of the same
  // species (speciesSignature), not rarer than the target, is fed in and used up; after copiesPerStep[rarity]
  // of them the target moves one rarity step up: each stored stat + creatures.baseStatPerRarity, traits re-rolled
  // from its seed at the new rarity. Feeding stops at maxRarity: mythic stays a fusion-only prize. Refused at or
  // below shop.mercyMinCreatures owned, exactly like selling.
  // --------------------------------------------------------------------------
  rarityUp: {
    copiesPerStep: { common: 2, uncommon: 3, rare: 4, epic: 5 },
    maxRarity: 'legendary',
  },

  // --------------------------------------------------------------------------
  // LIMITS — the 4-hour clock (brief 076, Eugene 10 Dec: "gate all this stuff at 3 or 4 hours giving players multiple
  // reasons to come back each day"). Window number w = floor(UTC seconds / windowSeconds), the same rotation the
  // shop will use (design store-and-ads 4a). Each allowance refills by `refill` at every new window of its period
  // and holds at most `refill` × maxStoredRefills, so a keeper who skips a window keeps one window's worth.
  // Daily objectives, the daily reward and battle.xp.fullFightsPerDay stay daily (local date).
  // --------------------------------------------------------------------------
  limits: {
    windowSeconds: 14400,       // 4 hours: the window every allowance below but buyRelic counts in
    maxStoredRefills: 2,        // an allowance on the 4-hour window holds at most this many refills
    // Each allowance: `refill` added at each new period, `periodSeconds` long, holding `maxStoredRefills` refills.
    allowances: {
      buyEssence:     { refill: 10, periodSeconds: 14400, maxStoredRefills: 2 }, // coins → essence per window (holds 20)
      collectEssence: { refill: 2,  periodSeconds: 14400, maxStoredRefills: 2 }, // Collect's essence, 1 a press (holds 4)
      paidWins:       { refill: 1,  periodSeconds: 14400, maxStoredRefills: 2 }, // Ring wins that pay (holds 2; was 5 a day)
      newRivals:      { refill: 5,  periodSeconds: 14400, maxStoredRefills: 1 }, // free skips of a rival you haven't beaten
      boughtRivals:   { refill: 20, periodSeconds: 14400, maxStoredRefills: 1 }, // skips bought this window (sets the price)
      rivalAds:       { refill: 2,  periodSeconds: 14400, maxStoredRefills: 1 }, // ads that refill newRivals
      buyRelic:       { refill: 1,  periodSeconds: 43200, maxStoredRefills: 1 }, // coins → relic: 1 per 12 hours, holds 1
    },
  },
  // CLOCK — the moved-clock guard (report 093 F3, design ring-and-growth section 4). S.clock.maxSeen is the latest
  // time the game has seen. A device clock more than backwardsToleranceSec behind it starts no new window or day
  // and pays no offline time. A forward jump can't be caught offline (login will settle it).
  // Brief 079 (review 099 F2): the guard holds for at most holdMaxSec of the device clock from when the game first
  // sees it behind; then the device clock is accepted (maxSeen and every stored window or day come back to now).
  clock: {
    backwardsToleranceSec: 600,
    holdMaxSec: 86400,          // 24 hours
  },

  // --------------------------------------------------------------------------
  // SAVE — persistence
  // --------------------------------------------------------------------------
  save: {
    key: 'mft_save',            // localStorage key
    schemaVersion: 16,         // bump + add a migration in save.js when shape changes
                                // v2: creatures gained `traits` (rolled from seed)
                                // v3: counters gained discoveries/habitatUpgrades
                                // v4: lineage ledger (childId -> parent snapshots)
                                // v5: 5/5/5 restructure — elements[]+archetype → element/type/cls
                                // v6: `tutorial` progress (Cinder's guided first run)
                                // v7: optional creature `accentElement` (two-tone, brief 005)
                                // v8: `battle` record (Sparring Ring: wins, streak, daily paid wins)
                                // v9: `battle.tour` (Cinder's Ring tour progress)
                                // v10: hybrid species have their own Dex keys ('element|hybrid:<pair>|cls');
                                //      `dexV9` keeps the v9 discovery log (brief 046, ADR 0013)
                                // v11: creature level, xp, xpTotal, copies, skills; habitat fixture; xpPool, items,
                                //      clock; battle.xpFights; Dex bestLevel; growth counters (brief 058)
                                // v12: `limits` (4-hour allowances), items as one ×5 charge, `rev`, `deviceId`,
                                //      `grantsApplied`; battle.dailyWins gone (brief 076)
                                // v13: `shop` (the rotating shop's rotation number and copies bought per slot, brief 087)
                                // v14: per-habitat chest { keeper, pool, kW, kBanked, tendW }; `collectPool` paid into
                                //      the purse and gone; upgrades.autoCollector → Keeper 1 everywhere; `trainers`;
                                //      creature.skills hold the class moves (economy brief A)
                                // v15: `trainers` = { taught, hinted } (lessons taken, Cinder's trainer hint shown);
                                //      xpPool carried as the trainers' pool; lessons live in creature.skills as
                                //      { id: <element special>, rank: 1..3 } (trainers brief, 20 Dec 2026)
                                // v16: creature.favourite; `target` (Bestiary goal, a Dex key or null); battle.coached;
                                //      tap charges paid back as essence and `items` gone (22 Dec 2026)
    autosaveSeconds: 20,
    maxBackups: 3,              // brief 035: unreadable saves kept as <key>.backup.<stamp>; the last this many written stay (036)
    dexReplayBudget: 50000,     // brief 048 (was 2,000,000; report 067 F3): seeds the v9 → v10 Dex rebuild may try while replaying sold hybrids (bounds boot time)
  },

  // Accounts and store (ADR 0017, 0018); more knobs in net.js.
  accounts: {
    enabled: false,
    supabaseUrl: '',
    anonKey: '',                // the PUBLIC anon key only
    uploadEverySeconds: 120,
  },
  payments: {
    enabled: false,
    mode: 'test',
    essencePerFreeDay: 115,
    relicsPerFreeDay: 1,
    themeEarnedAtSpecies: 60,
  },

  // Ads (ADR 0020, design store-and-ads section 5; Eugene 21 Dec 2026). js/ads.js is the only code that talks to an ad
  // provider; js/ui_ads.js loads it after first paint. Counters live under `storageKey`, beside the save, never in it.
  ads: {
    enabled: true,              // master switch: false = js/ads.js never loads, no script tag, no ad calls
    storageKey: 'mft_ads',      // daily reward counts, sessions seen, last interstitial time (no save change)
    web: {                      // Google H5 Games Ads (Ad Placement API) on our own site
      enabled: true,
      client: '',               // AdSense publisher id ("ca-pub-…"): Eugene enters it; agents never do. Empty = web ads off
      test: true,               // data-adbreak-test="on": Google's test ads. false only after AdSense approves the site
      consentWaitSec: 8,        // no Google consent message by then: test mode goes on, live mode requests no ads
      retrySec: [30, 60, 120, 300], // a reward offer that came back empty is asked for again after each wait (last repeats)
    },
    crazygames: {
      noFillWaitSec: 60,        // after an ad that didn't fill, reward buttons hide this long
    },
    rewarded: {                 // fixed rewards only: never eggs, fusion rolls, radiant eggs or relics from an ad
      essence: { amount: 10, perDay: 3 },
      rivals: { allowance: 'rivalAds', refills: 'newRivals' }, // watch an ad: the free skips back to full (ADR 0023)
    },
    interstitial: {
      everyNthBreak: 3,         // at most every 3rd natural break (a closed Ring result or fusion reveal)
      minGapSec: 180,           // never within this long of the last one (kept across reloads)
      maxPerSession: 6,
      graceSessions: 3,         // none in a keeper's first 3 sessions (page loads with ads on)
    },
    fakeSeconds: 3,             // the preview-only fake ad (?ads=fake on localhost or a deploy preview)
    breakTimeoutSec: 120,       // a break whose ad never opens lets go after this; an ad on screen is always waited for
  },

  // --------------------------------------------------------------------------
  // UI — presentation timings (not balance)
  // --------------------------------------------------------------------------
  // --------------------------------------------------------------------------
  // TUTORIAL — Cinder's guided first run (new keepers only)
  // --------------------------------------------------------------------------
  tutorial: {
    farewellGiftCoins: 800,     // Cinder's "almost forgot!" parting gift (once per save)
    freeFusionSec: 5,           // the tutorial fusion is free and this quick
    hatchTaps: 3,               // taps to crack an egg open (every egg, not just the tutorial)
    firstRunStep: 200,          // S.tutorial.step of a new game's first step (ADR 0028); never change it: saves hold it
  },

  ui: {
    // Night mode (js/mode.js): a device setting beside the save, like the mute switch. Unset = Golden Dusk, for everybody.
    mode: { key: 'mft_mode', fadeMs: 1400 },
    // Launch (Eugene 17 Dec 2026): the creature share string is hidden for launch: no Share button, no "Import a
    // friend's creature" box, no Sharing help section, and a #c=… share link is ignored. The code stays (share.js,
    // ui_share.js). Presentation, not balance. `true` brings every entry point back.
    sharing: false,
    // Faux 3D menus (brief 091, docs/design/faux-3d.md): raised panels, windows, tab bar, currency bar, shop and Ring
    // frame, and primary buttons that press down. Presentation, not balance. `false` puts the flat look back everywhere.
    faux3d: true,
    // The Sparring Ring's fight screen (ADR 0021): motion and sound only, never balance (that is CONFIG.battle).
    ring: {
      resumeMinMs: 300,         // after a pause the next action never lands sooner than this
      lungePct: 26, lungeScale: 1.07, lungeMs: 420,           // the attacker leans toward its rival
      flinchPct: 8, flinchMs: 320, flinchDelayMs: 140,        // the one that's hit is knocked back
      floatMs: 1100, floatStaggerMs: 90, floatTopPct: 6, floatRowPct: 18, floatRows: 3, // damage and heal numbers
      confetti: 14,
      sounds: {                 // notes in Hz, through the game's one audio context (mute and hidden tab included)
        hit:     { notes: [185, 92], gapS: 0.035, lenS: 0.16, peak: 0.05, type: 'triangle' },
        warning: { notes: [518, 395], gapS: 0.09, lenS: 0.23, peak: 0.06, type: 'sine' },
        skill:   { notes: [330, 660, 880], gapS: 0.07, lenS: 0.23, peak: 0.05, type: 'sine' },
        counter: { notes: [660, 880, 1320], gapS: 0.08, lenS: 0.28, peak: 0.06, type: 'sine' },
        win:     { notes: [392, 494, 587, 784], gapS: 0.1, lenS: 0.35, peak: 0.06, type: 'sine' },
        close:   { notes: [392, 440, 494], gapS: 0.12, lenS: 0.3, peak: 0.045, type: 'sine' },
      },
    },
    // Menu sounds (js/music.js sfx()): short, soft, all inside the theme's key so they never clash with it. Picking the
    // parents plays the theme's hook a piece at a time: Mon-ster (first parent), FU- (second), -sion (Fuse).
    sfx: {
      tap:     { notes: [784], gapS: 0, lenS: 0.09, peak: 0.028, type: 'triangle' },
      tab:     { notes: [523, 784], gapS: 0.045, lenS: 0.12, peak: 0.032, type: 'triangle' },
      confirm: { notes: [659, 988], gapS: 0.06, lenS: 0.18, peak: 0.038, type: 'sine' },
      back:    { notes: [659, 494], gapS: 0.05, lenS: 0.12, peak: 0.026, type: 'triangle' },
      open:    { notes: [392, 587, 784], gapS: 0.035, lenS: 0.16, peak: 0.022, type: 'sine' },
      bad:     { notes: [262, 220], gapS: 0.09, lenS: 0.2, peak: 0.045, type: 'triangle' },
      good:    { notes: [784, 988, 1175], gapS: 0.07, lenS: 0.3, peak: 0.032, type: 'sine' },
      parentA: { notes: [523.3, 659.3], gapS: 0.16, lenS: 0.42, peak: 0.055, type: 'sine' },
      parentB: { notes: [880], gapS: 0, lenS: 0.8, peak: 0.06, type: 'sine' },
      unpick:  { notes: [659, 523], gapS: 0.07, lenS: 0.16, peak: 0.03, type: 'sine' },
      fuse:    { notes: [784, 1568, 2349], gapS: 0.05, lenS: 1.1, peak: 0.055, type: 'sine' },
    },
    // Habitat islands (brief 092): the Habitats tab shows each habitat as a faux 3D floating island (swipe between
    // them, tap one for its detail). Presentation, not balance. `false` brings back the old list of habitats.
    islands: true,
    // World island (Eugene's playtest, 17 Dec 2026): the Menagerie is one floating island shaped like a cog: the Meadow
    // zone is the hub in the centre, the five element zones are ring segments around it
    // (js/ui_world.js, art map js/world_art.js, ISLAND_ART.md). Presentation, not balance. A small "List" toggle
    // keeps the old list of habitats; `false` brings back the brief 092 island strip.
    world: true,
    // Habitat home screen (ship item 17, Eugene 20 Dec 2026: "bring the monsters to the foreground"; js/ui_home.js):
    // the Island tab opens on one habitat full screen, its residents big and wandering on their zone's piece of the
    // painted island; the multi-zone island above is the World map, one button away. Presentation, not balance.
    // `enabled: false` (one line) opens the Island tab on the World map again.
    home: {
      enabled: true,
      maxCreatures: 5,          // residents drawn on the home screen (the rarest first)
      creatureWidth: { 1: 0.62, 2: 0.48, 3: 0.40, 4: 0.37, 5: 0.33 }, // a creature's picture, as a share of the screen width, by how many stand there
      wander: 0.045,             // how far a creature strolls, as a share of the screen width
      wanderSec: [7, 12],       // one stroll takes this many seconds (each creature its own)
      sparkles: 18,             // ambient sparkles at ETSAO's full density
      swipePx: 48,              // a sideways drag this long moves to the next habitat
    },
    worldMaxIconsPerZone: 6,    // creatures drawn per zone; the rest show as "+N" (60 fps with 50 creatures)
    worldMaxZoom: 3,            // pinch / wheel zoom limit (1 = the whole island fits)
    worldTapSlopPx: 8,          // a press that moves less than this is a tap, not a pan
    worldWanderMs: 5200,        // one wander loop of a creature on the island (none under prefers-reduced-motion)
    islandViewDefault: '34',   // '34' (3/4, from above at an angle) or '55' (straight on); the keeper's toggle wins
    islandBobMs: 3600,          // one idle bob up or down (none under prefers-reduced-motion)
    islandBobPx: 5,             // how far an island bobs
    islandTurnMs: 280,          // the slide to the next island
    islandSwipeFraction: 0.18,  // a swipe past this share of an island's width moves to the next; less springs back
    islandTapSlopPx: 8,         // a press that moves less than this is a tap, not a swipe
    islandEdgeDrag: 0.3,        // how far the first and last island follow a swipe that has nowhere to go
    // The living paintings (js/live_scene.js, Eugene 23 Dec 2026): drifting clouds and each island's own effects. Not balance.
    // The title screen (js/ui_start.js): the first tap starts the music and the game together, where a browser needs one.
    start: { enabled: true, fadeMs: 600 },
    live: { enabled: true, backdropFromPx: 900 }, // the backdrop beside the game moves from this window width
    // Fusion reveal (Eugene's playtest, 17 Dec 2026; js/ui_fusion_reveal.js): a glowing double helix in the parents'
    // colours, then the newborn's card with a ding and sparkles. Presentation only: the child is already made and
    // saved before it plays. `enabled: false` brings back the plain reveal card.
    fusionReveal: {
      enabled: true,
      // Tap Fuse: a full-screen helix opens at once; the fusion's timer, odds, result and cost are untouched.
      tapCloseAfterMs: 1000,    // taps are ignored this long, then a tap closes the helix (the fusion keeps running)
      maxOpenMs: 10000,         // left alone it closes itself after this long, or turns into the card if the fusion finishes first
      // On completion. false: straight to the card (ding, sparkles, NEW!). true: a short full-screen helix burst, then the card.
      // To compare: set finishBurst: true here, then `node tools/build-single.mjs && node tools/build-single.mjs --moved`.
      finishBurst: false,
      burstMs: 1500,            // length of that burst
      reducedMs: 1500,          // prefers-reduced-motion: the Fuse helix closes itself after this (still, no flash, no burst)
      cardMinMs: 800,           // the card stays at least this long before a tap closes it
      sparkles: [24, 36, 56, 80, 110, 150], // burst size by rarity, common .. mythic
      sound: true,              // synthesised ding + glitter (WebAudio, no asset); the 🔊 switch (js/sound.js) mutes it all
      volume: 0.08,             // gentle
    },
    // Chest burst (report 126 E2): tapping Collect pops the island's chest open and coins fly to the purse.
    // Presentation only. Coins = min + perDecade × log10(amount), capped (maxBig for Collect all); none under reduced motion.
    // Sparkles = coins × sparkleRatio. Sound: a chest pop and a shower of coin chinks (more chinks for more coins), at
    // volume × (1 + volumePerDecade × log10(amount)), capped at volumeMax; follows fusionReveal.sound.
    coinBurst: { min: 5, perDecade: 3, max: 16, maxBig: 28, spreadPx: 64, durationMs: 750, staggerMs: 22, sparkleRatio: 0.8, tapShieldMs: 350, tapShieldPx: 40,
      volume: 0.05, volumePerDecade: 0.12, volumeMax: 0.08, chinksMin: 5, chinksMax: 16 },
    // Egg hatch juice (Eugene, 17 Dec 2026: "more juice for the egg cracks"; js/ui_hatch.js). Each tap wobbles the egg,
    // grows its cracks and throws shell chips with a crack sound rising in pitch; the last tap splits the shell along
    // its crack with a soft flash, element sparkles and the card popping out with a ding (NEW! for a first species).
    // Presentation only: the creature is bought and saved before the egg shows. Reduced motion: no chips, sparkles,
    // flash or split, a plain fade. `enabled: false` brings back the plain crack-and-reveal.
    hatchJuice: {
      enabled: true,
      chipsPerTap: [5, 8, 11],  // shell chips thrown by tap 1, 2, 3 (later taps reuse the last)
      burstMs: 420,             // shell split + flash before the card shows (a tap skips it)
      flashMs: 320,             // the soft white flash
      sparkles: [34, 46, 64, 86, 110, 140], // burst size by rarity, common .. mythic
      doneLockMs: 300,          // the card's button ignores taps this long, so a rapid tap cannot close it unseen
      crackHz: [520, 640, 790, 960], // pitch of the crack sound for tap 1, 2, 3 … (rises)
      volume: 0.06,             // gentle; follows fusionReveal.sound
    },
    brokeWarnEveryMs: 60000,    // the "treasury is empty" toast shows at most once per this long
    lowToastWaitMs: 60000,      // a held low-priority toast is dropped if the screen stays busy this long
    moneyHintAfterTourMs: 12000, // …and waits this long after a tour: the new monster at home comes first
    moneyHintMs: 15000,         // brief 053: Cinder's one-time currency hint stays this long unless tapped away
    // Storybook Dex (brief 046): turning a page by swipe or drag.
    dexSwipeFraction: 0.18,     // a drag past this share of the page's width turns the page; less springs back
    dexTapSlopPx: 8,            // a press that moves less than this is a tap, not a drag
    dexEdgeDrag: 0.3,           // how far the first and last page follow a drag that has nowhere to go (share of the drag)
    dexTurnMs: 220,             // length of the page-turn slide (none under prefers-reduced-motion)
  },

  // SHOWCASE CARDS (briefs 047, 090): the creature as a collectible card with a faux 3D tilt. Presentation, not balance.
  // `enabled: false` puts the plain picture back everywhere (creature window, hatch reveal, Dex window, shop preview).
  cards: {
    enabled: true,
    lists: true,                // brief 102: the menagerie grid and the Dex pages show small, still cards (off, or with enabled off: the old tiles)
    maxTiltDeg: 12,             // the most the card leans towards the finger, pointer or arrow key, each way
    parallaxPx: 9,              // how far the creature layer slides against the frame at full tilt
    edgePx: 5,                  // how far the card's thin edge peeks out at full tilt
    shadowPx: 12,               // how far the shadow slides at full tilt
    perspectivePx: 700,         // the viewing distance of the tilt (smaller: a stronger 3D look)
    glareTravelPct: 25,         // how far the glare sweeps across the card at full tilt (share of the card)
    glareMax: 0.4,              // the glare's opacity at full tilt (none when flat)
    spring: 0.16,               // pull towards the target per 1/60 s step (springs back on release)
    damping: 0.72,              // velocity kept per 1/60 s step (below 1: settles; lower settles sooner)
    glintFrom: 'legendary',     // this rarity and above get a slow warm glint across the open card (no rainbow foil, 18 Dec 2026)
    // Blurbs from data (brief 047 part A 4): "A <element word> <body or family> <class phrase>."
    blurb: {
      element: { ember: 'ember-hearted', stone: 'stone-shelled', frost: 'frost-tipped', tide: 'tide-born', grove: 'moss-wrapped' },
      body: {                   // one key a line: `wyrm` is the Pouncer's internal key (ADR 0010); the word shown is the value
        beast: 'beast',
        wyrm: 'pouncer',
        avian: 'flier',
        crawler: 'galloper',
        construct: 'construct',
      },
      cls: {
        brute: 'that hits first and naps later',
        guardian: 'that never leaves its post',
        tender: 'that keeps the whole habitat calm and fed',
        seer: 'that can spot a rare egg from across the island',
        trickster: 'that never looks the same way twice',
        none: 'with a warm word for every new keeper',
      },
    },
  },

  // ETSAO core (performance standard, 17 Dec 2026; js/etsao.js). Frame times are measured on start (probeMs) and while
  // effects play (from probeDelayMs after boot); every windowFrames frames the 90th-percentile frame time steps the tier
  // down (stepDownWindows windows in a row slower than stepDownAt x budget) or, after stepUpWindows calm windows
  // (under stepUpAt x budget), back up. A tier sets the effect canvases' render scale (upscaled to full size; UI
  // stays native), the particle density and the paced frame rate.
  // Idle capping: loops paced by ETSAO run at idleFps once nothing was touched for idleAfterMs. highRefresh lets a
  // 90/120 Hz screen run effects above 60 at the top tier. Presentation only: no save, no network.
  etsao: {
    enabled: true,
    probeDelayMs: 1500, probeMs: 1200, windowFrames: 30, stepDownAt: 1.5, stepDownWindows: 2, stepUpAt: 1.15, stepUpWindows: 4,
    idleAfterMs: 3000, idleFps: 30, highRefresh: true,
    tiers: [
      { scale: 1, density: 1, fps: 120 },
      { scale: 0.8, density: 0.75, fps: 60 },
      { scale: 0.6, density: 0.5, fps: 60 },
      { scale: 0.5, density: 0.35, fps: 30 },
    ],
  },
  // Portal basics (ship item 8). The CrazyGames SDK is never part of our own site: only the portal copy built with
  // `node tools/build-single.mjs --portal crazygames` (into dist-portal/, not committed) loads it. js/portal.js
  // does nothing when the SDK is absent. muteKey: the mute switch is a device setting kept beside the save, not in it.
  portal: { muteKey: 'mft_muted' },
  // SOUNDTRACK (js/music.js; loops made by tools/music/make_music.py, which prints each loop's length). Not balance.
  music: {
    key: 'mft_music',           // device setting beside the save: '0' = music off (the 🔊 switch silences everything)
    volume: 0.5,                // under the game's own sounds
    firstFadeS: 0.35,           // the first loop of a visit comes in almost at once
    fadeS: 1.4,                 // crossfade when the screen changes the loop
    rollS: 0.25,                // make_music.py ROLL
    loopS: { theme: 88.88889, fusion: 45.71429, ring: 28.23529 },
    duck: 0.25, fanfareVolume: 0.75, // the fanfare plays over the loop dipped to this share
    keepLoops: 2,               // decoded loops kept in memory (the theme is about 34 MB decoded)
  },
  // ART DELIVERY (brief 028): creature pictures are files loaded when their box nears the screen. Not balance.
  artDelivery: {
    thumbMaxDevicePx: 128,      // boxes up to this many device pixels wide get the 128px thumbnail, else 512px
    rootMargin: '300px',        // start loading this far before a box scrolls into view; release beyond it
    sweepAt: 300,               // forget boxes that left the page once this many are being watched
    nodePool: 80,               // drawn art nodes kept for reuse when a tab re-renders (one per creature card)
    decodedCache: 72,           // decoded 512px pictures kept in memory by URL, so a re-mount is instant
    decodedThumbs: 400,         // the same for 128px ones (the whole Book is 375; about 64 KB each)
    // A phone with little memory (or one that won't say, such as an iPhone) holds fewer pictures ready, so the browser has no
    // reason to reload the tab; a screen may show the loading shape for a moment instead (review 23 Dec M2).
    lowMemoryGb: 4, low: { decodedCache: 24, decodedThumbs: 160, warmMax: 16 },
    decodeTimeoutMs: 3000,      // brief 043: warming stops waiting on a picture download stalled this long; a card keeps the loading shape until its bytes arrive
    retryMs: [2000, 5000, 15000], // brief 039/043: a picture that failed to load is asked for again after each wait, then at the last wait while on screen; at once when back online or the tab is shown again
    warmMax: 48,                // brief 041: at idle, decode the pictures of up to this many of the keeper's own creatures (newest first)
    warmIdleMs: 1000,           // brief 041: the longest wait for an idle moment before warming (and the wait where there is no idle callback)
  },

  // --------------------------------------------------------------------------
  // DEV KIT (brief 027): testing tools, only with ?dev=1 and only in a DEV_KIT_BUILD. Not balance.
  // --------------------------------------------------------------------------
  devkit: {
    saveKey: 'mft_dev_save',    // the dev save slot; the real save stays under save.key
    flagKey: 'mft_dev',         // localStorage: '1' once ?dev=1 was opened (?dev=0 clears it)
    slotKey: 'mft_dev_slot',    // localStorage: 'dev' (default) or 'real' while the kit is on
    fastForwardSec: [3600, 86400], // the "+1 hour" and "+1 day" buttons
    addCoins: [1000, 100000],   // "+" buttons per currency
    addEssence: [50, 1000],
    addRelics: [5, 50],
  },

};

// STAGE_TIERS (brief 026): which growth-stage picture a creature shows by fusion tier, for something that has
// no level: a lineage snapshot or pending-fusion parent from before save v11, or an imported creature (brief 058).
// Every creature in the keeper's own roster has a level and shows the stage its level gives (CONFIG.growth).
// The v10 -> v11 save step keeps its own frozen copy of these bands (save.js), so this can change safely.
export const STAGE_TIERS = {
  babyMaxTier: 3,               // tiers 1-3 draw the baby
  kidMaxTier: 6,                // tiers 4-6 draw the kid; 7 and up the teen
};

// TEST BUILD ONLY (brief 025): also show provisional (not yet approved) creature art, and the
// "TEST ART" badge. Turn off before a real release: then only approved art is drawn.
export const ART_ALLOW_PROVISIONAL = false;

// TEST BUILD ONLY (brief 027): the dev kit can be opened with ?dev=1. Turn off before a real release:
// then the kit never loads, even with the flag. tools/release_guard.sh fails on main while it is true.
export const DEV_KIT_BUILD = false; // OFF: build-single.mjs refuses a build while true unless --dev. Deploy previews offer the kit with ?dev=1 anyway (devflags.js); the live site never does

// ----------------------------------------------------------------------------
// ELEMENTS — the 5-element cycle (identity data, not balance).
//   Ember → Stone → Frost → Tide → Grove → Ember
//   FEEDS:     each element feeds the NEXT one   (ember feeds stone, …)
//   OVERCOMES: each element overcomes the one TWO steps ahead
//              (ember > frost, stone > tide, frost > grove, tide > ember, grove > stone)
// `palette` is the 3–4 colour flat/2-tone set the layered art uses:
//   [base, shade, accent, highlight].
// ----------------------------------------------------------------------------
export const ELEMENT_CYCLE = ['ember', 'stone', 'frost', 'tide', 'grove'];

export const ELEMENTS = {
  ember: { icon: '🔥', label: 'Ember', color: '#e8603c', dark: '#7a2812', palette: ['#e8603c', '#a83a1e', '#ffc04d', '#ffe3b0'] },
  stone: { icon: '⛰️', label: 'Stone', color: '#a08a6a', dark: '#4d3f2a', palette: ['#a08a6a', '#6b5a42', '#d9c9a3', '#f0e6cf'] },
  frost: { icon: '❄️', label: 'Frost', color: '#8fd0e8', dark: '#2f6a80', palette: ['#8fd0e8', '#4f93b0', '#e8f8ff', '#ffffff'] },
  tide:  { icon: '🌊', label: 'Tide',  color: '#3c8fe8', dark: '#123f7a', palette: ['#3c8fe8', '#1f5aa8', '#5fe0d0', '#c8f2ff'] },
  grove: { icon: '🌿', label: 'Grove', color: '#57b452', dark: '#1f5a1c', palette: ['#57b452', '#2f7a2b', '#e8d05c', '#d6f5c0'] },
};

/** The element that `el` feeds (next on the cycle). */
export function feedsTarget(el) {
  const i = ELEMENT_CYCLE.indexOf(el);
  return i < 0 ? null : ELEMENT_CYCLE[(i + 1) % 5];
}
/** The element that `el` overcomes (two steps ahead). */
export function overcomesTarget(el) {
  const i = ELEMENT_CYCLE.indexOf(el);
  return i < 0 ? null : ELEMENT_CYCLE[(i + 2) % 5];
}

// ----------------------------------------------------------------------------
// CREATURE TYPES — body bases (art silhouettes + naming).
// ----------------------------------------------------------------------------
export const TYPES = {
  beast:     { icon: '🐾', label: 'Beast' },
  wyrm:      { icon: '🐈', label: 'Pouncer' },  // key stays 'wyrm' (saved data); shown as Pouncer, ADR 0010
  avian:     { icon: '🪶', label: 'Avian' },
  crawler:   { icon: '🐎', label: 'Galloper' },  // key stays 'crawler' (saved data); shown as Galloper (18 Dec 2026)
  construct: { icon: '🗿', label: 'Construct' },
};
export const TYPE_KEYS = Object.keys(TYPES);

// BODY SWITCH (brief 025). A disabled body is never made new: not hatched, not bought, not a
// fusion result, not a Ring rival. Creatures of it already in a save still load and play, and
// draw a neutral placeholder until the body has art. The key, dex slots and saves are untouched.
// Pouncer ('wyrm', ADR 0010) was off until its art was wired in; on again since brief 025 part D
// (every Pouncer stage has an image, provisional for now).
export const BODY_ENABLED = { beast: true, wyrm: true, avian: true, crawler: true, construct: true };
/** The body keys new creatures may have, in TYPES order. Read at call time, so the switch is live. */
export const activeTypeKeys = () => TYPE_KEYS.filter(k => BODY_ENABLED[k] !== false);

// ----------------------------------------------------------------------------
// CLASSES — gear set + tycoon role (numbers live in CONFIG.classes).
// ----------------------------------------------------------------------------
export const CLASSES = {
  brute:     { icon: '🪓', label: 'Brute',     role: 'High earnings, high upkeep' },
  guardian:  { icon: '🛡️', label: 'Guardian',  role: 'Raises habitat happiness' },
  tender:    { icon: '🧺', label: 'Tender',    role: 'Lowers upkeep' },
  seer:      { icon: '🔮', label: 'Seer',      role: 'Better egg and rare-find luck' },
  trickster: { icon: '🎭', label: 'Trickster', role: 'Higher mutation chance' },
};
export const CLASS_KEYS = Object.keys(CLASSES);

// ----------------------------------------------------------------------------
// CLASS RECIPES — the learnable 5×5 table. Symmetric (parent order never
// matters) and balanced: same class breeds true, and every class is the
// result of exactly two mixed pairings. Rule of thumb for players, with the
// classes in ring order Brute → Guardian → Tender → Seer → Trickster:
//   • neighbours make the class OPPOSITE them on the ring
//   • one-apart pairs make the class BETWEEN them
// Tune freely — fusion.js only ever reads this table.
// ----------------------------------------------------------------------------
export const CLASS_RECIPES = {
  brute:     { brute: 'brute',     guardian: 'seer',      tender: 'guardian',  seer: 'trickster', trickster: 'tender' },
  guardian:  { brute: 'seer',      guardian: 'guardian',  tender: 'trickster', seer: 'tender',    trickster: 'brute' },
  tender:    { brute: 'guardian',  guardian: 'trickster', tender: 'tender',    seer: 'brute',     trickster: 'seer' },
  seer:      { brute: 'trickster', guardian: 'tender',    tender: 'brute',     seer: 'seer',      trickster: 'guardian' },
  trickster: { brute: 'tender',    guardian: 'brute',     tender: 'seer',      seer: 'guardian',  trickster: 'trickster' },
};

// ----------------------------------------------------------------------------
// SPECIES NAMES — 25 body names (element × type); the class is the title.
// 25 × 5 classes = the 125 base species, e.g. "Cindermira Brute".
// ----------------------------------------------------------------------------
export const BODY_NAMES = {   // renamed 18 Dec 2026 (Eugene): the old names live on in RETIRED_BODY_NAMES
  ember: { beast: 'Cindermira', wyrm: 'Emberpurr', avian: 'Flarelark', crawler: 'Cinderwyn', construct: 'Sparkwick' },
  stone: { beast: 'Cragmira', wyrm: 'Pebblepurr', avian: 'Crystlark', crawler: 'Quartzwyn', construct: 'Gravelwick' },
  frost: { beast: 'Rimemira', wyrm: 'Snowpurr', avian: 'Frostlark', crawler: 'Flurrywyn', construct: 'Icewick' },
  tide:  { beast: 'Reefmira', wyrm: 'Tidepurr', avian: 'Reeflark', crawler: 'Surfwyn', construct: 'Bubblewick' },
  grove: { beast: 'Mossmira', wyrm: 'Bloompurr', avian: 'Leaflark', crawler: 'Thistlewyn', construct: 'Twigwick' },
};

// HYBRID FAMILY NAMES (brief 029). A creature fused from two different bodies draws the pair's
// hybrid image (art.js hybridPairOf, read from the lineage ledger); for these pairs its name
// follows that art: "<family> <class>", e.g. "Griffkit Seer". Keys are the sorted game body keys
// ('wyrm' = Pouncer, ADR 0010). Every one of the 10 pairs has a family; no element in the name.
export const HYBRID_FAMILY_NAMES = {   // renamed 18 Dec 2026 (Eugene); key ORDER is the Dex page order (dex.js HYBRID_PAIRS): keep it
  avian_wyrm: 'Griffkit',
  beast_wyrm: 'Chimurr',
  crawler_wyrm: 'Purrtrot',
  construct_wyrm: 'Ticklepaw',
  avian_beast: 'Cloudhorn',
  avian_construct: 'Clocklark',
  avian_crawler: 'Skyfoal',
  beast_construct: 'Brasshorn',
  beast_crawler: 'Bramblehoof',
  construct_crawler: 'Cogcolt',
};

// Old body and family names (the Wyrm era before brief 024, and everything before the 18 Dec 2026
// rename). Creatures and lineage records keep the name they were made with (saved data, append-only ledger), so the UI swaps these at render time.
// Lookup keys only: never shown.
export const RETIRED_BODY_NAMES = {
  // Wyrm era (before brief 024), pointed at today's names:
  Scorchcoil: 'Emberpurr', Bouldrake: 'Pebblepurr', Glaciwyrm: 'Snowpurr', Brinecoil: 'Tidepurr', Vinecoil: 'Bloompurr',
  // Before the 18 Dec 2026 rename (body and hybrid family names):
  Cinderhound: 'Cindermira', Emberclaw: 'Emberpurr', Flarewing: 'Flarelark', Ashmite: 'Cinderwyn', Kilnheart: 'Sparkwick',
  Cragmaw: 'Cragmira', Pebblepaw: 'Pebblepurr', Slatebeak: 'Crystlark', Gravelback: 'Quartzwyn', Pillarborn: 'Gravelwick',
  Rimefang: 'Rimemira', Frostwhisker: 'Snowpurr', Sleetwing: 'Frostlark', Icetick: 'Flurrywyn', Shardsentry: 'Icewick',
  Surfmane: 'Reefmira', Tidepounce: 'Tidepurr', Spraywing: 'Reeflark', Reefcrab: 'Surfwyn', Coralforge: 'Bubblewick',
  Mossback: 'Mossmira', Fernprowl: 'Bloompurr', Leafwing: 'Leaflark', Thornmite: 'Thistlewyn', Barkwarden: 'Twigwick',
  Carapurr: 'Purrtrot', Cogwhisker: 'Ticklepaw', Skyhoof: 'Cloudhorn', Cogwing: 'Clocklark', Chitterwing: 'Skyfoal',
  Ironhide: 'Brasshorn', Manticor: 'Bramblehoof', Boltbug: 'Cogcolt',
};

// ----------------------------------------------------------------------------
// LEGACY (schema ≤4 / MFT1 share strings) → 5/5/5 remap. Used by the v4→v5
// save migration AND by share-string import (see legacy.js), so both agree.
// ----------------------------------------------------------------------------
export const LEGACY_ELEMENT_MAP = {
  fire: 'ember', light: 'ember',     // heat and sunfire
  earth: 'stone', shadow: 'stone',   // deep rock, caves
  air: 'frost', storm: 'frost',      // high cold skies
  water: 'tide',
  nature: 'grove',
};
export const LEGACY_ARCHETYPE_MAP = {
  // archetype: [type, class]
  Drake:    ['wyrm', 'brute'],
  Wyrm:     ['wyrm', 'seer'],
  Serpent:  ['wyrm', 'trickster'],
  Fang:     ['beast', 'brute'],
  Stag:     ['beast', 'guardian'],
  Imp:      ['beast', 'trickster'],
  Moth:     ['avian', 'seer'],
  Sprite:   ['avian', 'tender'],
  Kraken:   ['crawler', 'brute'],
  Basilisk: ['crawler', 'guardian'],
  Golem:    ['construct', 'guardian'],
  Wisp:     ['construct', 'tender'],
};
