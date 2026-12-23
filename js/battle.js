// ============================================================================
// battle.js: the Sparring Ring simulation (brief 006; rules of ADR 0021). Pure: no DOM, no S, no Math.random,
// no async. Two creatures + a seed + the keeper's choices + whether the fight is coached in, an event log and a
// winner out. Same inputs = same fight (ADR 0009).
//
//   const b = startBattle(fighter, rival, seed, { coach });
//   while (!b.over) stepBattle(b, moveIdOrNull);          // one action per call
//   // or, in one go: simulateBattle(fighter, rival, seed, taps, { coach })
//
// `taps` maps the fighter's action index (0, 1, 2 ...) to the special the keeper chose for that action, e.g.
// { 3: 'flareBurst' }. Every other action is the basic, which charges energy on its own. Rival choices come from
// the seed. The rival picks each move one action ahead (foe.plan). When that move is its element special, its big
// move, it warns first ('windup' event, foe.signal) and the warned hit lands CONFIG.battle.windup.powerMult harder.
// Each class has one counter, the move with an `answer` in CONFIG.battle.moves: usable only against a warning, it
// blocks, breaks, dodges, wards or drains the big move and leaves the rival exposed. The rival's first special of a
// fight is always warned, so every fight teaches the counter; in a coached fight that first warning also tops the
// fighter's energy up to the counter's cost.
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
// id from start to finish (replays), so a fight with no lessons is exactly what it always was; a rank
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
  if (line) bits.push(`counter: ${line}`,
    'can only be used on a warning');
  return bits.join(', ');
}

/** One or two words for a move's button, from its CONFIG entry. */
export function moveTag(id, c = null) {
  const m = c ? moveOf(c, id) : B.moves[id];
  if (!m) return '';
  const pct = share => `${Math.round(share * 100)}%`;
  if (m.answer?.block) return `Block ${pct(m.answer.block)}`;
  if (m.answer?.breaks) return 'Interrupt';
  if (m.answer?.reveal) return 'Dodge';
  if (m.answer?.ward) return 'Heal & ward';
  if (m.answer?.fizzle) return 'Drain';
  if (m.healPct) return `Heal ${pct(m.healPct)}`;
  if (m.lifesteal) return 'Hit & heal';
  const effects = { taunted: 'Silence', vulnerable: 'Expose', weakened: 'Weaken', swap: 'Swap', burn: 'Burn', chill: 'Slow', thorns: 'Reflect' };
  const key = Object.keys(effects).find(k => m[k]);
  return key ? effects[key] : 'Big hit';
}

/** What a move does as an answer to a signalled big move from its CONFIG answer, or ''. */
export function answerText(id) {
  const a = B.moves[id]?.answer;
  if (!a) return '';
  if (a.block) return `blocks ${Math.round(a.block * 100)}% of the big move`;
  if (a.breaks) return 'hits first and interrupts the big move';
  if (a.reveal) return `dodges the big move and shows the rival's next ${a.reveal} moves`;
  if (a.ward) return 'heals and stops the big move\'s after-effect';
  if (a.fizzle) return 'drains the rival so the big move fizzles';
  return '';
}

/** Is move `id` a counter: the class move that beats a warned big move? */
export function isAnswer(id) { return !!B.moves[id]?.answer; }

/** A creature's counter: the one of its two class moves that has an answer in CONFIG. */
export function counterOf(c) { return movesOf(c).find(isAnswer); }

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
 *  builders give CONFIG.battle.rivalBuilderGain. */
export function energyGainOf(c, builderId = movesOf(c)[0], base = B.moves[builderId].gain) {
  const charmMult = Math.min(B.energyGainCap, 1 + c.stats.charm / B.energyCharmRef);
  return Math.round(base * charmMult * battlePassives(c).energyMult);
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

/** New battle. `fighter` is the keeper's creature, `rival` the AI's; `coach` = the first warning is a lesson. */
export function startBattle(fighter, rival, seed, { coach = false } = {}) {
  const rng = mulberry32(seed >>> 0);
  const you = makeSide(fighter, 'you');
  const foe = makeSide(rival, 'foe');
  const first = fighter.stats.charm > rival.stats.charm ? 'you'
    : fighter.stats.charm < rival.stats.charm ? 'foe'
    : rng() < 0.5 ? 'you' : 'foe';
  const b = { seed: seed >>> 0, rng, you, foe, next: first, actions: 0, over: false, winner: null, log: [], taps: {},
    coach: !!coach, warned: false, counters: 0 }; // counters: big moves the keeper really stopped, softened or dodged
  planRival(b, b.log); // a warning at once only if the rival can already afford its big move
  return b;
}

/** The rival picks its next move now. Its element special, its big move, is warned one action ahead; a revealed plan
 *  (Seer foresight) is shown whatever it is. Only moves it can afford are picked. Until its first warning a rival
 *  keeps to basics and saves up for the big move, so every fight has a warning early on. */
function planRival(b, events) {
  const f = b.foe, o = b.you;
  const big = f.moves[1];
  if (b.warned) f.plan = chooseRivalMove(b, f, o);
  else if (cantUse(b, 'foe', big)) f.plan = f.moves[0];
  else {
    f.plan = big;
    b.warned = true;
    if (b.coach) o.energy = Math.max(o.energy, moveCostOf(o.c, counterOf(o.c)));
  }
  f.signal = f.plan === big ? big : null;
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
function cancelSignal(b, f, events, how, text) {
  f.plan = f.moves[0];
  f.signal = null;
  f.shown = null;
  events.push({ kind: 'counter', side: f.side, how, text });
  exposeRival(b, f, events);
}

/** The one place a counter is counted: it took effect. The rival is left exposed: it takes windup.exposed.mult damage
 *  for windup.exposed.turns of its actions. */
function exposeRival(b, f, events) {
  b.counters++;
  f.status.vulnerable = { ...B.windup.exposed };
  events.push({ kind: 'status', side: f.side, text: `${displayName(f.c)} is left exposed!` });
}

/** Why `side` can't use special `id` right now (null = it can). */
export function cantUse(b, side, id) {
  const f = b[side];
  const m = B.moves[id];
  if (!m || !f.moves.includes(id)) return 'not its move';
  if (m.builder) return null;
  if (side === 'you' && m.answer && !b.foe.signal) return 'nothing to counter';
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
function hit(b, atk, def, m, events, signalled = false) {
  const variance = 1 + (b.rng() * 2 - 1) * B.damageVariance;
  const crit = b.rng() < critChanceOf(atk.c);
  if (!m.power) return 0;
  if (!m.builder && def.status.foresight) {
    delete def.status.foresight;
    events.push({ kind: 'dodge', side: def.side, text: `${displayName(def.c)} saw it coming and dodged!` });
    if (signalled) exposeRival(b, atk, events);
    return -1;
  }
  const matchup = matchupMult(atk.c.element, def.c.element);
  let dmg = m.power * (1 + atk.c.stats.power / B.damagePowerRef) * variance * matchup
    * (crit ? B.critMult : 1) * atk.passives.damageMult
    * (atk.status.weakened?.mult ?? 1) * (def.status.vulnerable?.mult ?? 1)
    * (signalled ? B.windup.powerMult : 1);
  if (signalled && def.status.braced) {
    const block = def.status.braced.block;
    delete def.status.braced;
    const saved = Math.round(dmg * block);
    events.push({ kind: 'counter', side: def.side, how: 'block', amount: saved, text: `${displayName(def.c)} braces and blocks ${saved} damage!` });
    dmg *= 1 - block;
    exposeRival(b, atk, events);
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
 * Advance one action. `tap` is the special the keeper chose (read only on the fighter's turn; one it can't use
 * fizzles into the basic). Returns this action's events (also appended to b.log).
 */
export function stepBattle(b, tap = null) {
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
      id = tap && !cantUse(b, 'you', tap) && !B.moves[tap].builder ? tap : f.moves[0];
      if (tap && id !== tap) events.push({ kind: 'fizzle', side: 'you', text: `${B.moves[tap]?.name || 'That move'} fizzles (${cantUse(b, 'you', tap)}).` });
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
    if (warded) { events.push({ kind: 'counter', side: o.side, how: 'ward', text: `${displayName(o.c)}'s cleanse wards off the after-effect!` }); exposeRival(b, f, events); }

    const dealtRaw = hit(b, f, o, m, events, signalled);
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
      const h = Math.min(f.maxHp - f.hp, Math.round(f.maxHp * m.healPct));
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
  if (a?.reveal) o.reveal = a.reveal;
  if (!a || !o.signal) return; // only the class's counter beats a warning (ADR 0021): a silence stops the move, without the exposed rival or the count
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
    cancelSignal(b, o, events, 'break', `${displayName(f.c)} breaks the wind-up! ${sm.name} is lost.`);
    return;
  }
  const why = cantUse(b, o.side, o.signal);
  if (why) cancelSignal(b, o, events, 'fizzle', `${displayName(o.c)}'s ${sm.name} fizzles (${why})!`);
}

/** Run a whole fight. taps: { fighterActionIndex: moveId }. */
export function simulateBattle(fighter, rival, seed, taps = {}, { coach = false } = {}) {
  const b = startBattle(fighter, rival, seed, { coach });
  while (!b.over) stepBattle(b, b.next === 'you' ? (taps?.[b.you.actions] ?? null) : null);
  return { winner: b.winner, actions: b.actions, log: b.log, you: b.you, foe: b.foe, taps: b.taps, counters: b.counters };
}
