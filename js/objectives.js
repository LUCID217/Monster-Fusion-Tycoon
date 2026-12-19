// ============================================================================
// objectives.js — daily objectives + lifetime milestones.
// Dailies roll deterministically from the date; milestones read the lifetime
// counters in S.counters. Rewards come from CONFIG.objectives.
// ============================================================================

import { CONFIG } from './config.js';
import { S } from './state.js';
import { grant } from './wallet.js';
import { dayMayTurn } from './limits.js';
import { mulberry32, hashStr } from './rng.js';
import { DEX_TOTAL } from './dex.js';

const O = CONFIG.objectives;

// The pool of daily objective templates. `measure` reads live state; dailies
// store the counter baseline at roll time so progress counts from today.
// Target lists come from CONFIG.objectives.dailyTargets.
const DAILY_POOL = [
  { kind: 'fuse',     label: n => `Perform ${n} fusion${n > 1 ? 's' : ''}`,        targets: O.dailyTargets.fuse, counter: 'fusions' },
  { kind: 'collect',  label: n => `Collect your island chests ${n} times`,         targets: O.dailyTargets.collect, counter: 'collects' },
  { kind: 'egg',      label: n => `Hatch ${n} shop egg${n > 1 ? 's' : ''}`,         targets: O.dailyTargets.egg, counter: 'eggsBought' },
  { kind: 'earn',     label: n => `Earn ${n.toLocaleString()} coins`,               targets: O.dailyTargets.earn, counter: 'coinsEarned' },
  { kind: 'discover', label: n => `Discover ${n} new species`,                      targets: O.dailyTargets.discover, counter: 'discoveries', room: dexRoom },
  { kind: 'upgrade',  label: n => `Upgrade habitats ${n} time${n > 1 ? 's' : ''}`,  targets: O.dailyTargets.upgrade, counter: 'habitatUpgrades', room: upgradeRoom },
];

// Ship item 11 (objectives check): a daily never asks for more than the game has left to give. A keeper with every
// species found, or every island built and at the top level, is never offered a daily that can't be finished.
function dexRoom() { return Math.max(0, DEX_TOTAL - Object.keys(S.discovered || {}).length); }
function upgradeRoom() {
  const H = CONFIG.habitats;
  const owned = S.habitatOrder.reduce((n, hid) => n + Math.max(0, H.maxLevel - (S.habitats[hid]?.level || H.maxLevel)), 0);
  return owned + Math.max(0, H.maxHabitats - S.habitatOrder.length) * (H.maxLevel - 1);
}

export function todayStr() {
  const d = new Date(Date.now()); // read through Date.now(), like every clock read the guard compares (brief 076)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Roll (or keep) today's dailies. Call every tick — cheap when date matches. */
export function ensureDailies() {
  const today = todayStr();
  // Brief 076 (report 093 F3): a clock moved back past maxSeen starts no new day; today's dailies stay.
  // Brief 079 (review 099 F1): nor does a time-zone change to an earlier local date. A day only moves forward.
  if (!dayMayTurn(S.objectives.dailyDate, today)) return;
  const rng = mulberry32(hashStr('daily' + today));
  // Pick dailyCount distinct templates for today.
  const pool = DAILY_POOL.filter(tpl => !tpl.room || tpl.room() > 0);
  const picked = [];
  while (picked.length < Math.min(O.dailyCount, pool.length)) {
    picked.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
  }
  S.objectives.dailyDate = today;
  S.objectives.daily = picked.map((tpl, i) => {
    const rolled = tpl.targets[Math.floor(rng() * tpl.targets.length)];
    const target = tpl.room ? Math.min(rolled, tpl.room()) : rolled; // never more than is left (see dexRoom)
    return {
      id: `${today}_${i}`,
      kind: tpl.kind,
      label: tpl.label(target),
      target,
      baseline: S.counters[tpl.counter],   // progress counts from today only
      counter: tpl.counter,
      claimed: false,
    };
  });
}

export function dailyProgress(d) {
  return Math.min(d.target, Math.max(0, S.counters[d.counter] - d.baseline));
}

export function claimDaily(d) {
  if (d.claimed || dailyProgress(d) < d.target) return { ok: false, why: 'Not complete yet.' };
  d.claimed = true;
  grant('essence', O.dailyRewardEssence, 'daily objective');
  grant('coins', O.dailyRewardCoins, 'daily objective');
  return { ok: true, essence: O.dailyRewardEssence, coins: O.dailyRewardCoins };
}

// --- Milestones (lifetime; each step pays relics — the premium material) -----

export function milestoneList() {
  const defs = [
    { key: 'fusion', label: 'Total fusions', value: S.counters.fusions, steps: O.fusionMilestones },
    { key: 'discovery', label: 'Species discovered', value: Object.keys(S.discovered).length, steps: O.discoveryMilestones },
    { key: 'coins', label: 'Lifetime coins earned', value: Math.floor(S.counters.coinsEarned), steps: O.coinMilestones },
    { key: 'eggs', label: 'Eggs hatched', value: S.counters.eggsBought, steps: O.eggMilestones },
    { key: 'habitats', label: 'Habitats built', value: S.counters.habitatsBuilt, steps: O.habitatMilestones },
    // Brief 058: levelled up into teen. Starts at 0 after the v11 step, so teens given by the migration pay nothing.
    { key: 'teen', label: 'Creatures raised to teen', value: S.counters.teensRaised, steps: O.teenMilestones },
    // Trainers brief: step 1 points the keeper at a trainer's first (free) lesson.
    { key: 'lessons', label: 'Trainer lessons taken', value: S.counters.skillsLearned || 0, steps: O.lessonMilestones || [] },
  ];
  // Steps reached under the old discovery numbers but not claimed then (brief 048): claimable now, once.
  const owed = S.objectives.milestonesOwed || {};
  const list = [];
  for (const def of defs) {
    for (const step of def.steps) {
      const id = `${def.key}_${step}`;
      const carried = !!owed[id] && def.value < step;
      list.push({
        // A carried step shows a full bar (brief 049): it was earned, only the numbers moved.
        id, label: `${def.label}: ${step.toLocaleString()}${carried ? ' · earned before the Bestiary grew' : ''}`,
        value: carried ? step : Math.min(def.value, step), target: step,
        done: def.value >= step || carried,
        claimed: !!S.objectives.milestonesClaimed[id],
      });
    }
  }
  return list;
}

export function claimMilestone(id) {
  const m = milestoneList().find(x => x.id === id);
  if (!m || !m.done || m.claimed) return { ok: false, why: 'Not ready.' };
  S.objectives.milestonesClaimed[id] = true;
  if (S.objectives.milestonesOwed) delete S.objectives.milestonesOwed[id];
  grant('relics', O.milestoneRelics, `milestone ${id}`);
  return { ok: true, relics: O.milestoneRelics };
}

/** Count of claimable things — drives the tab badge. */
export function claimableCount() {
  ensureDailies();
  let n = S.objectives.daily.filter(d => !d.claimed && dailyProgress(d) >= d.target).length;
  n += milestoneList().filter(m => m.done && !m.claimed).length;
  return n;
}
