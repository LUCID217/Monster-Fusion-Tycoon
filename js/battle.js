// ============================================================================
// battle.js — the Sparring Ring simulation (brief 006). Pure: no DOM, no S,
// no Math.random, no async. Two creatures + a seed + the keeper's taps + the
// fight's sealed boost in, an event log and a winner out. Same seed + same taps
// + same boost = same fight (ADR 0009).
//
//   const b = startBattle(fighter, rival, seed, boost);
//   while (!b.over) stepBattle(b, tapOrNull, barTaps);   // one action per call
//   // or, in one go: simulateBattle(fighter, rival, seed, taps, boost)
//
// `taps` maps the fighter's action index (0, 1, 2 …) to the special move id
// the keeper tapped for that action, and `taps.charge` maps it to how many
// times the keeper tapped the energy bar for it (brief 067), e.g.
// { 3: 'flareBurst', charge: { 4: 4, 5: 2 } }. Bar taps count only on basic
// turns (brief 069): the move is chosen from the energy before the taps; if the
// builder fires (a queued special that fizzles included) the counted taps add
// their energy and are recorded, and if a special fires they are ignored and
// nothing goes into `taps.charge` for that action. `boost` is what was sealed in
// S.battle.active.boost when the fight began ({ charge: 'tapX5' } or null): the
// tap multiplier comes only from there. Rival choices come from the seed.
// Counter-moves (brief 073, Eugene's E8): the rival picks each move one action
// ahead (foe.plan). When that move is its element special, its big move, it
// signals it ('windup' event, foe.signal) and the signalled hit lands
// CONFIG.battle.windup.powerMult harder. Each class move with an `answer` in
// CONFIG.battle.moves beats it when used in between (block, break, dodge,
// ward, fizzle). A rival only signals a move it can afford.
// All numbers live in CONFIG.battle.
// ============================================================================

import { CONFIG, ELEMENT_CYCLE, activeTypeKeys, CLASS_KEYS, overcomesTarget } from './config.js';
import { mulberry32, pick } from './rng.js';
import { rollTraits } from './traits.js';
import { speciesName, displayName } from './creature.js';

const B = CONFIG.battle;
const DEBUFFS = ['burn', 'chill', 'vulnerable', 'taunted', 'weakened'];
const TIMED = ['burn', 'chill', 'thorns', 'vulnerable', 'taunted', 'weakened', 'foresight'];

// --- Moves -------------------------------------------------------------------

/** A creature's 4 move ids: [element builder, element special, class special ×2]. */
export function movesOf(c) {
  const [builder, special] = B.elementMoves[c.element] || B.elementMoves.ember;
  return [builder, special, ...(B.classMoves[c.cls] || B.classMoves.brute)];
}

/** Move definition (CONFIG.battle.moves) with its id. */
export function moveInfo(id) {
  const m = B.moves[id];
  return m ? { id, ...m } : null;
}

// --- Trainer lessons (trainers brief, 20 Dec 2026; CONFIG.trainers) ----------
// A lesson is kept in creature.skills as { id: <its element special>, rank: 1..3 }. The special is the same move
// id from start to finish (button 4, replays), so a fight with no lessons is exactly what it always was; a rank
// scales it (1-2) or swaps in the element's signature move (3). Rivals carry no lessons.

/** Lessons a creature has taken on its element special: 0..CONFIG.trainers.lessons.length. Pure (reads c only). */
export function lessonRank(c) {
  const special = (B.elementMoves[c?.element] || [])[1];
  if (!special || !Array.isArray(c.skills)) return 0;
  const k = c.skills.find(x => x && x.id === special);
  const r = k && Number.isInteger(k.rank) ? k.rank : 0;
  return Math.max(0, Math.min(CONFIG.trainers.lessons.length, r));
}

/** True once a creature has taken every lesson (its card shows "Mastered"). */
export function isMastered(c) { return lessonRank(c) >= CONFIG.trainers.lessons.length; }

/** The move `id` as creature `c` uses it: its element special shaped by its lessons, anything else as in CONFIG. */
export function moveOf(c, id) {
  const m = B.moves[id];
  if (!m || m.builder || !c) return m;
  const rank = lessonRank(c);
  if (!rank || (B.elementMoves[c.element] || [])[1] !== id) return m;
  const T = CONFIG.trainers;
  const L = T.lessons[rank - 1];
  if (L.signature && T.signature[c.element]) return { ...T.signature[c.element], lesson: rank };
  return { ...m, power: Math.round(m.power * (L.powerMult ?? 1)), cost: Math.round(m.cost * (L.costMult ?? 1)), lesson: rank };
}

/** moveInfo() for creature `c` (its lessons applied). */
export function moveInfoFor(c, id) {
  const m = moveOf(c, id);
  return m ? { id, ...m } : null;
}

/** Plain-English one-liner for a move, built from its CONFIG numbers. */
export function moveDesc(id, c = null) {
  const m = c ? moveOf(c, id) : B.moves[id];
  if (!m) return '';
  const bits = [];
  if (m.power) bits.push(`${m.power} power`);
  if (m.builder) bits.push(`+${m.gain} energy`);
  if (m.burn) bits.push(`burns ${m.burn.dmg}/turn for ${m.burn.turns}`);
  if (m.chill) bits.push(m.chill.mult === 0.5 ? `halves rival energy gain for ${m.chill.turns}` : `cuts rival energy gain to ${Math.round(m.chill.mult * 100)}% for ${m.chill.turns}`); // launch L3: from the move's own number
  if (m.lifesteal) bits.push(`heals ${Math.round(m.lifesteal * 100)}% of damage dealt`);
  if (m.thorns) bits.push(`reflects ${Math.round(m.thorns.reflect * 100)}% of hits for ${m.thorns.turns}`);
  if (m.vulnerable) bits.push(`rival takes +${Math.round((m.vulnerable.mult - 1) * 100)}% damage for ${m.vulnerable.turns}`);
  if (m.shieldPct) bits.push(`shield of ${Math.round(m.shieldPct * 100)}% max HP`);
  if (m.taunted) bits.push(`rival can't use specials for ${m.taunted.turns}`);
  if (m.healPct) bits.push(`heals ${Math.round(m.healPct * 100)}% max HP`);
  if (m.cleanse) bits.push('clears burn, chill and other debuffs');
  if (m.weakened) bits.push(`rival deals −${Math.round((1 - m.weakened.mult) * 100)}% damage for ${m.weakened.turns}`);
  if (m.foresight) bits.push(`dodges the rival's next special (${m.foresight.turns} turns)`);
  if (m.drain) bits.push(`steals ${m.drain} energy`);
  if (m.swap) bits.push('swaps your debuffs for the rival\'s buffs');
  const line = answerText(id);
  if (line) bits.push(`answer to a wind-up: ${line}, ×${B.windup.timedBonus} power and healing`,
    'used with no wind-up, it fires the rival up');
  return bits.join(', ');
}

/** What a move does as an answer to a signalled big move (brief 073), from its CONFIG answer, or ''. */
export function answerText(id) {
  const a = B.moves[id]?.answer;
  if (!a) return '';
  if (a.block) return `blocks ${Math.round(a.block * 100)}% of the hit`;
  if (a.breaks) return 'breaks it if it lands first';
  if (a.reveal) return `dodges it and shows the rival's next ${a.reveal} moves`;
  if (a.ward) return 'stops the effect it would leave';
  if (a.fizzle) return 'steals the energy it needs, so it fizzles';
  return '';
}

/** Does move `id` answer a signalled big move? (The button that glows while the rival winds up.) */
export function isAnswer(id) { return !!B.moves[id]?.answer; }

// --- Fighter stats (shown on cards outside the ring too) ---------------------

/** Combined trait passives for a creature: multipliers + flat bonuses. */
export function battlePassives(c) {
  const p = { damageMult: 1, costMult: 1, energyMult: 1, hpMult: 1, critBonus: 0, startEnergy: 0, regenPct: 0, list: [] };
  for (const key of c.traits || []) {
    const t = B.traitPassives[key];
    if (!t) continue;
    p.damageMult *= t.damageMult ?? 1;
    p.costMult *= t.costMult ?? 1;
    p.energyMult *= t.energyMult ?? 1;
    p.hpMult *= t.hpMult ?? 1;
    p.critBonus += t.critBonus ?? 0;
    p.startEnergy += t.startEnergy ?? 0;
    p.regenPct += t.regenPct ?? 0;
    p.list.push({ key, desc: t.desc });
  }
  return p;
}

export function maxHpOf(c) {
  return Math.max(1, Math.round((B.hpBase + c.stats.vitality * B.hpPerVitality) * battlePassives(c).hpMult));
}

/** Energy a builder move adds (before chill). `base` is the move's gain for the keeper's fighter; a rival's
 *  builders give CONFIG.battle.rivalBuilderGain (brief 067: the fighter tops up by tapping, the rival can't). */
export function energyGainOf(c, builderId = movesOf(c)[0], base = B.moves[builderId].gain) {
  const charmMult = Math.min(B.energyGainCap, 1 + c.stats.charm / B.energyCharmRef);
  return Math.round(base * charmMult * battlePassives(c).energyMult);
}

// --- Tap to fill (brief 067, design ring-and-growth 4) ------------------------

/** The tap multiplier a fight's sealed boost gives: its charge's CONFIG.battle.tap.multipliers entry, 1 with none. */
export function tapMultOf(boost) {
  const mults = CONFIG.battle.tap.multipliers;
  return boost && Object.prototype.hasOwnProperty.call(mults, boost.charge) ? mults[boost.charge] : 1;
}

/** Energy the keeper's `n`th tap on the bar in one action adds (n from 1), with multiplier `mult`: 0 once the tap
 *  doesn't count (past CONFIG.battle.tap.perActionCap taps, or past energyCapPerAction energy). */
export function tapGain(n, mult) {
  const T = CONFIG.battle.tap;
  if (!(n >= 1) || n > T.perActionCap) return 0;
  return Math.max(0, Math.min(T.energy * mult, T.energyCapPerAction - T.energy * mult * (n - 1)));
}

/** The taps of one action that count, and the energy they add together: min(counted × energy × mult, the cap). */
export function tapEnergy(taps, mult) {
  const T = CONFIG.battle.tap;
  const counted = Math.max(0, Math.min(T.perActionCap, Math.floor(Number(taps) || 0)));
  return { counted, energy: Math.min(counted * T.energy * mult, T.energyCapPerAction) };
}

/** Energy a special costs this creature (after Frugal / Hoarder). */
export function moveCostOf(c, id) {
  const m = moveOf(c, id);
  return m?.cost ? Math.round(m.cost * battlePassives(c).costMult) : 0;
}

export function critChanceOf(c) {
  return Math.min(B.critMax, B.critBase + c.stats.charm * B.critPerCharm + battlePassives(c).critBonus);
}

/** Damage multiplier from the element cycle: overcomes → bonus, overcome → resisted. */
export function matchupMult(atkElement, defElement) {
  if (overcomesTarget(atkElement) === defElement) return B.overcomeMult;
  if (overcomesTarget(defElement) === atkElement) return B.resistMult;
  return 1;
}

// --- Rivals ------------------------------------------------------------------

/**
 * A seeded AI rival scaled to the keeper's fighter: same rarity and tier,
 * stats copied × opponentStatMult ± variance, random species. Plain data.
 */
export function makeOpponent(fighter, seed) {
  const rng = mulberry32((seed ^ 0xb47713) >>> 0);
  const stat = v => Math.max(1, Math.min(CONFIG.fusion.statCap,
    Math.round(v * B.opponentStatMult * (1 + (rng() * 2 - 1) * B.opponentStatVariance))));
  const rival = {
    id: 'rival',
    seed: (seed ^ 0x51a7) >>> 0,
    element: pick(rng, ELEMENT_CYCLE),
    type: pick(rng, activeTypeKeys()),
    cls: pick(rng, CLASS_KEYS),
    tier: fighter.tier,
    rarity: fighter.rarity,
    level: fighter.level,       // brief 058: same level (so the same stage); its stats copy the fighter's grown ones
    stats: { power: stat(fighter.stats.power), charm: stat(fighter.stats.charm), vitality: stat(fighter.stats.vitality) },
    habitatId: null,
  };
  rival.traits = rollTraits(rival);
  rival.name = speciesName(rival);
  return rival;
}

// --- Simulation --------------------------------------------------------------

function makeSide(c, side) {
  const p = battlePassives(c);
  const maxHp = maxHpOf(c);
  return {
    side, c, maxHp, hp: maxHp,
    energy: clampEnergy(B.startEnergy + p.startEnergy),
    shield: 0, status: {}, actions: 0, passives: p, moves: movesOf(c),
    plan: null, signal: null, shown: null, reveal: 0, // the rival's next move, signalled or revealed (brief 073)
  };
}

function clampEnergy(e) { return Math.max(0, Math.min(B.maxEnergy, Math.round(e))); }

/** New battle. `fighter` is the keeper's creature, `rival` the AI's, `boost` the fight's sealed boost (or null). */
export function startBattle(fighter, rival, seed, boost = null) {
  const rng = mulberry32(seed >>> 0);
  const you = makeSide(fighter, 'you');
  const foe = makeSide(rival, 'foe');
  const first = fighter.stats.charm > rival.stats.charm ? 'you'
    : fighter.stats.charm < rival.stats.charm ? 'foe'
    : rng() < 0.5 ? 'you' : 'foe';
  const b = { seed: seed >>> 0, rng, you, foe, next: first, actions: 0, over: false, winner: null, log: [],
    taps: { charge: {} }, tapMult: tapMultOf(boost) };
  planRival(b, []); // with the start energy: a signal only if the rival can already afford its big move
  return b;
}

/** The rival picks its next move now (brief 073). Its element special, its big move, is signalled one action
 *  ahead; a revealed plan (Seer foresight) is shown whatever it is. Only moves it can afford are picked. */
function planRival(b, events) {
  const f = b.foe, o = b.you;
  f.plan = chooseRivalMove(b, f, o);
  f.signal = f.plan === f.moves[1] ? f.plan : null;
  f.shown = null;
  if (f.signal) {
    const m = B.moves[f.signal];
    events.push({ kind: 'windup', side: 'foe', move: f.signal, text: `${displayName(f.c)} is winding up ${m.icon} ${m.name}!` });
  } else if (f.reveal > 0) {
    f.reveal--;
    f.shown = f.plan;
    const m = B.moves[f.plan];
    events.push({ kind: 'intent', side: 'foe', move: f.plan, text: `👁️ Next: ${m.icon} ${m.name}.` });
  }
}

/** The rival's signal is called off (its move broken, or it can no longer pay for it): it uses its basic. */
function cancelSignal(f, events, how, text) {
  f.plan = f.moves[0];
  f.signal = null;
  f.shown = null;
  events.push({ kind: 'counter', side: f.side, how, text });
  exposeRival(f, events);
}

/** A countered rival is left exposed: it takes windup.exposed.mult damage for windup.exposed.turns of its actions. */
function exposeRival(f, events) {
  f.status.vulnerable = { ...B.windup.exposed };
  events.push({ kind: 'status', side: f.side, text: `${displayName(f.c)} is left exposed!` });
}

/** Why `side` can't use special `id` right now (null = it can). */
export function cantUse(b, side, id) {
  const f = b[side];
  const m = B.moves[id];
  if (!m || !f.moves.includes(id)) return 'not its move';
  if (m.builder) return null;
  if (f.status.taunted) return 'taunted';
  if (f.energy < moveCostOf(f.c, id)) return 'not enough energy';
  return null;
}

/** Would this special do anything useful now? (Rival AI only.) */
function useful(b, f, o, id) {
  const m = B.moves[id];
  if (m.healPct && !m.cleanse && f.hp / f.maxHp >= B.healBelowHp) return false;
  if (m.cleanse && !DEBUFFS.some(k => f.status[k]) && f.hp / f.maxHp >= B.healBelowHp) return false;
  if (m.shieldPct && f.shield > 0) return false;
  if (m.foresight && f.status.foresight) return false;
  if (m.drain && o.energy <= 0) return false;
  if (m.swap && !DEBUFFS.some(k => f.status[k]) && !o.status.thorns && !o.status.foresight && !o.shield) return false;
  return true;
}

function chooseRivalMove(b, f, o) {
  const specials = f.moves.slice(1).filter(id => !cantUse(b, f.side, id) && useful(b, f, o, id));
  // Brief 073: the big move (its element special), when it can pay for it, comes first with windup.chance.
  if (specials.includes(f.moves[1]) && b.rng() < B.windup.chance) return f.moves[1];
  if (specials.length && b.rng() < B.aiSpecialChance) return pick(b.rng, specials);
  return f.moves[0];
}

/** One move's hit. `signalled` = the rival's signalled big move landing (brief 073). Returns the damage dealt,
 *  or -1 when the hit was dodged (nothing lands: no damage and no effect on the defender). */
function hit(b, atk, def, m, events, signalled = false, bonus = 1) {
  const variance = 1 + (b.rng() * 2 - 1) * B.damageVariance;
  const crit = b.rng() < critChanceOf(atk.c);
  if (!m.power) return 0;
  if (!m.builder && def.status.foresight) {
    delete def.status.foresight;
    events.push({ kind: 'dodge', side: def.side, text: `${displayName(def.c)} saw it coming and dodged!` });
    if (signalled) exposeRival(atk, events);
    return -1;
  }
  const matchup = matchupMult(atk.c.element, def.c.element);
  let dmg = m.power * (1 + atk.c.stats.power / B.damagePowerRef) * variance * matchup
    * (crit ? B.critMult : 1) * atk.passives.damageMult
    * (atk.status.weakened?.mult ?? 1) * (def.status.vulnerable?.mult ?? 1)
    * (signalled ? B.windup.powerMult : 1) * bonus;
  if (signalled && def.status.braced) {
    const block = def.status.braced.block;
    delete def.status.braced;
    events.push({ kind: 'counter', side: def.side, how: 'block', text: `${displayName(def.c)} braces and blocks ${Math.round(block * 100)}%!` });
    dmg *= 1 - block;
    exposeRival(atk, events);
  }
  dmg = Math.max(1, Math.round(dmg));
  let toHp = dmg;
  if (def.shield > 0) {
    const absorbed = Math.min(def.shield, toHp);
    def.shield -= absorbed; toHp -= absorbed;
    if (absorbed) events.push({ kind: 'shield', side: def.side, amount: absorbed, text: `${displayName(def.c)}'s shield soaks ${absorbed}.` });
  }
  def.hp = Math.max(0, def.hp - toHp);
  events.push({ kind: 'damage', side: def.side, amount: dmg, hp: toHp, crit, matchup, text:
    `${dmg} damage to ${displayName(def.c)}${crit ? ', critical!' : ''}${matchup > 1 ? ' (super effective)' : matchup < 1 ? ' (resisted)' : ''}.` });
  if (def.status.thorns && dmg > 0) {
    const back = Math.max(1, Math.round(dmg * def.status.thorns.reflect));
    atk.hp = Math.max(0, atk.hp - back);
    events.push({ kind: 'damage', side: atk.side, amount: back, text: `Thorns prick ${displayName(atk.c)} for ${back}.` });
  }
  return dmg;
}

/**
 * Advance one action. `tap` is the special the keeper tapped (used only when
 * it's the fighter's turn and the move is usable; otherwise the builder fires).
 * `barTaps` is how many times the keeper tapped the energy bar for this action
 * (fighter's turn only). They count on basic turns only (brief 069): the move is
 * decided from the energy before the taps; if it's the builder (a fizzled special
 * included) the counted taps add their energy before the move and go into
 * b.taps.charge, and if a special fires they add nothing and aren't recorded.
 * Returns this action's events (also appended to b.log).
 */
export function stepBattle(b, tap = null, barTaps = 0) {
  if (b.over) return [];
  const f = b[b.next];
  const o = b[b.next === 'you' ? 'foe' : 'you'];
  const events = [];
  const fresh = new Set(); // self-buffs applied this action don't tick down until the next one
  let signalled = false;   // the rival's signalled big move fires this action

  // Start of turn: burn, regen.
  if (f.status.burn) {
    const d = Math.min(f.hp, f.status.burn.dmg);
    f.hp -= d;
    events.push({ kind: 'damage', side: f.side, amount: d, text: `${displayName(f.c)} burns for ${d}.` });
  }
  if (f.passives.regenPct && f.hp > 0) {
    const h = Math.min(f.maxHp - f.hp, Math.round(f.maxHp * f.passives.regenPct));
    if (h > 0) { f.hp += h; events.push({ kind: 'heal', side: f.side, amount: h, text: `${displayName(f.c)} regrows ${h} HP.` }); }
  }

  if (f.hp > 0) {
    let id;
    if (f.side === 'you') {
      if (tap && f.moves.includes(tap)) b.taps[f.actions] = tap;
      // The move is decided from the energy before this action's bar taps (brief 069: taps never pay for a special).
      id = tap && !cantUse(b, 'you', tap) && !B.moves[tap].builder ? tap : f.moves[0];
      if (tap && id !== tap) events.push({ kind: 'fizzle', side: 'you', text: `${B.moves[tap]?.name || 'That move'} fizzles (${cantUse(b, 'you', tap)}).` });
      if (B.moves[id].builder) { // a basic turn: the bar taps count
        const filled = tapEnergy(barTaps, b.tapMult);
        if (filled.counted) {
          b.taps.charge[f.actions] = filled.counted;
          f.energy = clampEnergy(f.energy + filled.energy);
        }
      }
    } else {
      // The move it planned last action (brief 073); one it can no longer use (taunted, drained) fizzles.
      id = f.plan ?? f.moves[0];
      if (cantUse(b, f.side, id)) {
        events.push({ kind: 'fizzle', side: f.side, text: `${B.moves[id].name} fizzles (${cantUse(b, f.side, id)}).` });
        id = f.moves[0];
      }
      signalled = id === f.signal;
      f.plan = f.signal = f.shown = null;
    }
    const m = moveOf(f.c, id); // trainer lessons shape the fighter's element special (rivals have none)
    events.push({ kind: 'move', side: f.side, move: id, text: `${displayName(f.c)}: ${m.icon} ${m.name}` });
    if (!m.builder) f.energy = clampEnergy(f.energy - moveCostOf(f.c, id));
    // Tender's cleanse answer: the signalled move leaves no effect (statuses, lifesteal, its own buffs).
    const warded = signalled && !!o.status.ward;
    if (warded) { events.push({ kind: 'counter', side: o.side, how: 'ward', text: `${displayName(o.c)}'s cleanse wards off the after-effect!` }); exposeRival(f, events); }

    // The keeper's answer move on the signal: its hit or heal is windup.timedBonus bigger.
    const answering = f.side === 'you' && !!m.answer;
    const bonus = answering && o.signal ? B.windup.timedBonus : 1;
    if (bonus !== 1 && (m.power || m.healPct)) events.push({ kind: 'counter', side: f.side, how: 'timed', text: `Perfect timing! ${m.name} is ×${bonus}.` });
    // Off the signal the rival is fired up: it gains windup.firedUp of the move's cost as energy (after the move's effects).
    const firedUp = answering && !o.signal ? Math.round(moveCostOf(f.c, id) * B.windup.firedUp) : 0;
    const dealtRaw = hit(b, f, o, m, events, signalled, bonus);
    const dodged = dealtRaw < 0;
    const dealt = Math.max(0, dealtRaw);
    const effects = !warded;
    if (m.builder) {
      const base = f.side === 'you' ? m.gain : CONFIG.battle.rivalBuilderGain;
      const gain = Math.round(energyGainOf(f.c, id, base) * (f.status.chill?.mult ?? 1));
      f.energy = clampEnergy(f.energy + gain);
    }
    if (m.lifesteal && dealt && effects) {
      const h = Math.min(f.maxHp - f.hp, Math.round(dealt * m.lifesteal));
      if (h > 0) { f.hp += h; events.push({ kind: 'heal', side: f.side, amount: h, text: `${displayName(f.c)} drinks back ${h} HP.` }); }
    }
    if (m.healPct) {
      const h = Math.min(f.maxHp - f.hp, Math.round(f.maxHp * m.healPct * bonus));
      f.hp += h;
      events.push({ kind: 'heal', side: f.side, amount: h, text: `${displayName(f.c)} heals ${h} HP.` });
    }
    if (m.cleanse) {
      for (const k of DEBUFFS) delete f.status[k];
      events.push({ kind: 'status', side: f.side, text: `${displayName(f.c)} is cleansed.` });
    }
    if (m.shieldPct) {
      f.shield = Math.round(f.maxHp * m.shieldPct);
      events.push({ kind: 'status', side: f.side, text: `${displayName(f.c)} raises a ${f.shield} shield.` });
    }
    if (m.thorns && effects) { f.status.thorns = { ...m.thorns }; fresh.add('thorns'); events.push({ kind: 'status', side: f.side, text: `${displayName(f.c)} grows thorns.` }); }
    if (m.foresight) { f.status.foresight = { ...m.foresight }; fresh.add('foresight'); events.push({ kind: 'status', side: f.side, text: `${displayName(f.c)} foresees the next big hit.` }); }
    if (o.hp > 0 && effects && !dodged) {
      for (const k of ['burn', 'chill', 'vulnerable', 'taunted', 'weakened']) {
        if (m[k]) { o.status[k] = { ...m[k] }; events.push({ kind: 'status', side: o.side, text: `${displayName(o.c)} is ${k === 'taunted' ? 'taunted' : k === 'vulnerable' ? 'exposed' : k}.` }); }
      }
      if (m.drain) {
        // Trickster's answer: during a signal it steals at least what the signalled move needs.
        const need = o.signal && m.answer?.fizzle ? o.energy - moveCostOf(o.c, o.signal) + 1 : 0;
        const took = Math.min(o.energy, Math.max(m.drain, need));
        o.energy = clampEnergy(o.energy - took);
        f.energy = clampEnergy(f.energy + took);
        events.push({ kind: 'status', side: o.side, text: `${displayName(f.c)} drains ${took} energy.` });
      }
      if (m.swap) {
        const mine = {}, theirs = {};
        for (const k of DEBUFFS) if (f.status[k]) { theirs[k] = f.status[k]; delete f.status[k]; }
        for (const k of ['thorns', 'foresight']) if (o.status[k]) { mine[k] = o.status[k]; delete o.status[k]; }
        Object.assign(o.status, theirs); Object.assign(f.status, mine);
        for (const k of Object.keys(mine)) fresh.add(k);
        if (o.shield) { f.shield += o.shield; o.shield = 0; }
        events.push({ kind: 'status', side: f.side, text: `${displayName(f.c)} swaps fortunes!` });
      }
    }
    if (firedUp && o.hp > 0) {
      o.energy = clampEnergy(o.energy + firedUp);
      events.push({ kind: 'status', side: o.side, text: `No wind-up to answer: ${displayName(o.c)} is fired up (+${firedUp} energy)!` });
    }
    if (f.side === 'you' && o.hp > 0) answerSignal(b, f, o, m, dealt, dodged, events);
  }

  // End of turn: tick the actor's timed statuses.
  for (const k of TIMED) {
    if (f.status[k] && !fresh.has(k) && --f.status[k].turns <= 0) delete f.status[k];
  }
  // A brace or ward lasts until the rival's next action is over.
  if (f.side === 'foe') { delete o.status.braced; delete o.status.ward; }
  f.actions++;
  b.actions++;
  b.next = o.side;
  if (f.side === 'foe' && f.hp > 0 && o.hp > 0) planRival(b, events);

  if (b.you.hp <= 0 || b.foe.hp <= 0) {
    b.over = true;
    b.winner = b.foe.hp <= 0 && b.you.hp > 0 ? 'you' : 'foe'; // a double knock-out goes to the rival
  } else if (b.actions >= B.maxActions) {
    b.over = true;
    b.winner = b.you.hp / b.you.maxHp > b.foe.hp / b.foe.maxHp ? 'you' : 'foe';
    events.push({ kind: 'timeout', text: 'Time! The fight goes to the judges.' });
  }
  if (b.over) events.push({ kind: 'end', winner: b.winner, text: b.winner === 'you' ? `${displayName(b.you.c)} wins!` : `${displayName(b.foe.c)} wins.` });
  b.log.push(...events);
  return events;
}

/** The keeper's move `m` against the rival's signal (brief 073): what its CONFIG answer does. Foresight reveals the
 *  rival's next moves whenever it is used. A signal the rival can no longer pay for (drained, taunted) is called off. */
function answerSignal(b, f, o, m, dealt, dodged, events) {
  const a = m.answer;
  if (a?.reveal) {
    o.reveal = a.reveal;
    if (o.plan && !o.signal) { o.reveal--; o.shown = o.plan; const pm = B.moves[o.plan];
      events.push({ kind: 'intent', side: 'foe', move: o.plan, text: `👁️ Next: ${pm.icon} ${pm.name}.` }); }
  }
  if (!o.signal) return;
  const sm = B.moves[o.signal];
  if (a?.block) {
    f.status.braced = { block: a.block };
    events.push({ kind: 'status', side: f.side, text: `${displayName(f.c)} braces for ${sm.name}.` });
  }
  if (a?.ward) {
    f.status.ward = {};
    events.push({ kind: 'status', side: f.side, text: `${displayName(f.c)} is warded against ${sm.name}.` });
  }
  if (a?.breaks && dealt > 0 && !dodged) {
    o.energy = clampEnergy(o.energy - Math.round(moveCostOf(o.c, o.signal) * a.breaks));
    cancelSignal(o, events, 'break', `${displayName(f.c)} breaks the wind-up! ${sm.name} is lost.`);
    return;
  }
  const why = cantUse(b, o.side, o.signal);
  if (why) cancelSignal(o, events, 'fizzle', `${displayName(o.c)}'s ${sm.name} fizzles (${why})!`);
}

/** Run a whole fight. taps: { fighterActionIndex: moveId, charge: { fighterActionIndex: barTaps } }; boost: the
 *  fight's sealed boost (S.battle.active.boost), the only source of the tap multiplier. */
export function simulateBattle(fighter, rival, seed, taps = {}, boost = null) {
  const b = startBattle(fighter, rival, seed, boost);
  const charge = taps && typeof taps.charge === 'object' && taps.charge ? taps.charge : {};
  while (!b.over) {
    const i = b.you.actions;
    stepBattle(b, b.next === 'you' ? (taps[i] ?? null) : null, b.next === 'you' ? (charge[i] ?? 0) : 0);
  }
  return { winner: b.winner, actions: b.actions, log: b.log, you: b.you, foe: b.foe, taps: b.taps };
}
