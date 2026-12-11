// ============================================================================
// tools/clips/recipes.mjs: what each moment's 7-10 s clip keeps, how fast, where the
// camera looks, and where its beats and sounds go (briefs 063, 087).
//
// A recipe reads a capture (capture.json: frames, segments and the timed events with their
// boxes) and returns, in the clip's order:
//   pieces:  [{ a, b, speed, anchor, mode, group, label, flex }]  real footage on the capture clock
//   reveals: [{ t, box, rarity, isNew, label }]                    the creature pictures appearing
//   beats:   [{ t, visual, sfx: [[name, gain]], level }]            on the capture clock
// cut.mjs lays the pieces end to end (speed: 1.3x for taps, cracks and reveal animations,
// 1x for holds, timers and odds), maps beats and sounds onto the clip's own clock, adds a
// whip between groups and the end card, and draws the zoom, punch, kicks and flashes.
//
// Brief 087 rules carried here:
//   - frame 0 is gameplay already moving (hatch: mid-tap on the first egg; fusion: the Fuse
//     press with both parents in frame; Dex: a page turning), never a menu or a still;
//   - the gameplay ends on the best reveal (highest rarity, then a new species), with no
//     hold over CONFIG.holdBeforeEndMaxSec before the end card;
//   - a counter, timer or the odds are never sped up (the fusion timer is cut; its look and
//     the odds play at 1x).
// ============================================================================

import { CLIP, CONFIG, rarityRank } from './lib.mjs';

const H = CONFIG.hatch, F = CONFIG.fusion, D = CONFIG.dex;
const ACTION = CLIP.speed.action, HOLD = CLIP.speed.hold;

/**
 * Still stretches and onsets in the frame stream.
 * Active: any two frames closer than gapSec apart (motion). Onset: the first frame of an active run.
 */
export function activity(frames, gapSec = CLIP.idle.gapSec) {
  const active = [];
  for (let i = 1; i < frames.length; i++) {
    if (frames[i].t - frames[i - 1].t < gapSec) {
      const last = active[active.length - 1];
      if (last && frames[i - 1].t - last.b < 1e-9) last.b = frames[i].t;
      else active.push({ a: frames[i - 1].t, b: frames[i].t });
    }
  }
  return { active, onsets: active.map(r => r.a) };
}

/** Idle stretches inside [a, b]: the gaps between active runs (a small tail after motion counts as active). */
export function idleIn(act, a, b, settle = 0.1) {
  const out = [];
  let cursor = a;
  for (const r of act.active) {
    if (r.b + settle <= cursor) continue;
    if (r.a >= b) break;
    if (r.a > cursor) out.push({ a: cursor, b: Math.min(r.a, b) });
    cursor = Math.max(cursor, r.b + settle);
  }
  if (cursor < b) out.push({ a: cursor, b });
  return out.filter(s => s.b - s.a > 1e-6);
}

/** Snap t to the nearest onset within [t - before, t + after]; t itself when none is near. */
export function snap(act, t, before = 0.3, after = 0.3) {
  let best = null;
  for (const o of act.onsets) {
    if (o < t - before || o > t + after) continue;
    if (best === null || Math.abs(o - t) < Math.abs(best - t)) best = o;
  }
  return best ?? t;
}

/** Onsets in [a, b], in order. */
export const onsetsIn = (act, a, b) => act.onsets.filter(o => o >= a && o <= b);

/** The smallest box holding all the given boxes (nulls skipped). */
export function union(...boxes) {
  const bs = boxes.filter(Boolean);
  if (!bs.length) return null;
  const x = Math.min(...bs.map(b => b.x)), y = Math.min(...bs.map(b => b.y));
  return { x, y, w: Math.max(...bs.map(b => b.x + b.w)) - x, h: Math.max(...bs.map(b => b.y + b.h)) - y };
}

/** Better reveal: higher rarity, then a new species, then (a tie) the later one. */
export const revealScore = r => rarityRank(r.rarity) * 2 + (r.isNew ? 1 : 0);

/** The pop a reveal earns (honest-creative rule): null for a common that is not a new species. */
export function popFor(r) {
  const rank = rarityRank(r.rarity);
  if (rank >= rarityRank('rare')) return { kind: 'rare', isNew: !!r.isNew, size: 'big' };
  if (rank === rarityRank('uncommon')) return { kind: 'uncommon', isNew: !!r.isNew, size: 'big' };
  if (r.isNew) return { kind: 'new', isNew: true, size: 'small' };
  return null;
}

/** The chime for a rarity: common < uncommon < rare (rare and above share the top one). */
export const chimeFor = rarity => (rarityRank(rarity) >= rarityRank('rare') ? 'chimeRare' : rarityRank(rarity) === rarityRank('uncommon') ? 'chimeUncommon' : 'chimeCommon');

/** The beats of a reveal at t (capture clock): flash, punch (sized by the pop), thump, chime, sparkle; and its pop. */
function revealBeats(t, r) {
  const pop = popFor(r);
  return [{ t, visual: 'flash', pop, rarity: r.rarity, sfx: [['thump', 1], ['pop', 0.7], [chimeFor(r.rarity), 1], ['sparkle', pop ? 1 : 0.7]], level: pop ? pop.size : 'none' }];
}

/** A hold after a reveal: the reveal animation at ACTION speed, then still at HOLD speed, `outSec` long on the clip. */
function holdPieces(artAt, endAt, outSec, base, { flex = 0 } = {}) {
  const act = Math.min(base.afterArtActionSec, outSec * ACTION, Math.max(0, endAt - artAt));
  const pieces = [{ ...base.piece, a: artAt, b: artAt + act, speed: ACTION }];
  const rest = Math.max(0, outSec - act / ACTION);
  if (rest > 1e-3) pieces.push({ ...base.piece, a: artAt + act, b: Math.min(endAt, artAt + act + rest * HOLD), speed: HOLD, hold: true, flex, flexMax: Math.max(0, endAt - (artAt + act + rest * HOLD)) });
  return pieces;
}

const sumOut = pieces => pieces.reduce((n, p) => n + (p.b - p.a) / p.speed, 0);

/** Clip length these pieces give (end card included). */
export const totalOf = pieces => sumOut(pieces) + CLIP.endCardSec;

/** Stretch the flexible pieces (mid holds, odds) toward the target length, within each piece's footage. */
function stretch(pieces, target = CLIP.targetSec) {
  let short = target - totalOf(pieces);
  for (const p of pieces) {
    if (short <= 1e-3 || !p.flex) continue;
    const add = Math.min(short, p.flex, (p.flexMax ?? Infinity) / p.speed);
    if (add > 0) { p.b += add * p.speed; short -= add; }
  }
  return pieces;
}

export const RECIPES = {
  /**
   * Hatch: 3-4 eggs. The first starts mid-tap (one frame before its first tap), the best egg
   * (rarity, then new species) is last; the others keep their order. Taps, cracks and the reveal
   * at 1.3x; each creature held a moment at 1x, the last up to holdLastSec.
   */
  hatch(cap, act) {
    const eggs = (cap.events || []).filter(e => /^egg \d+$/.test(e.label) && e.taps?.length === 3 && e.boxes?.art);
    if (eggs.length < 3) throw new Error('hatch capture needs at least three timed eggs');
    const taps = e => e.taps.map(t => snap(act, t, 0.06, 0.12));
    let best = eggs[0];
    for (const e of eggs) if (revealScore(e) >= revealScore(best)) best = e; // ties: the later one
    const others = eggs.filter(e => e !== best);
    const build = (n, startTap) => {
      const keep = [...others.slice(0, n - 1), best];
      const pieces = [], beats = [], reveals = [];
      keep.forEach((e, k) => {
        const last = k === keep.length - 1;
        const tp = taps(e);
        const anchor = union(e.boxes.egg, e.boxes.art);
        const base = { afterArtActionSec: H.afterArtActionSec, piece: { group: e.label, label: e.label, anchor, mode: 'creature', art: e.boxes.art } };
        // The first egg starts mid-tap (just after its first tap lands); later eggs a frame or two before theirs.
        const from = k === 0 ? tp[0] + H.firstAfterTapSec : tp[startTap] - H.leadSec;
        pieces.push({ ...base.piece, a: from, b: e.artAt, speed: ACTION });
        pieces.push(...holdPieces(e.artAt, e.doneAt, last ? H.holdLastSec : H.holdMidSec, base, { flex: last ? 0 : 0.5 }));
        tp.forEach((t, i) => {
          if (t < from - H.firstAfterTapSec - 1e-6) return;
          t = Math.max(t, from);
          if (i === 0) beats.push({ t, visual: 'punch', sfx: [['tap', 0.9]] });
          else beats.push({ t, visual: 'rotate', dir: i === 1 ? 1 : -1, sfx: [['tap', 0.7], ['crack', i === 2 ? 1 : 0.6]] });
        });
        beats.push({ t: e.artAt, riser: true, sfx: [] }); // the riser ends on the reveal (placed on the clip's clock)
        beats.push(...revealBeats(e.artAt, e));
        reveals.push({ t: e.artAt, box: e.boxes.art, rarity: e.rarity, isNew: !!e.isNew, name: e.name, label: e.label });
      });
      return { pieces, beats, reveals };
    };
    // Pick the egg count and where the later eggs start (tap 1 or tap 2) nearest the target length, inside the limits.
    let pick = null;
    for (const n of [H.eggs[1], H.eggs[0]]) {
      if (n - 1 > others.length) continue;
      for (const st of [0, 1]) {
        const r = build(n, st);
        const tot = totalOf(r.pieces);
        if (tot > CLIP.maxSec - 0.05) continue;
        const score = Math.abs(CLIP.targetSec - tot);
        if (!pick || score < pick.score) pick = { ...r, score };
      }
    }
    if (!pick) throw new Error('hatch: no egg choice fits the length');
    stretch(pick.pieces);
    return { pieces: pick.pieces, beats: pick.beats, reveals: pick.reveals };
  },

  /**
   * Fusion: from the Fuse press (both parents in frame), a look at the timer at 1x (cut, never
   * sped up), the reveal; later rounds also show both parents and the odds at 1x before the
   * press. The gameplay ends on the best reveal: rounds after it are dropped.
   */
  fusion(cap, act) {
    const rounds = (cap.events || []).filter(e => /^fusion \d+$/.test(e.label) && e.boxes?.art);
    if (rounds.length < 2) throw new Error('fusion capture needs at least two timed fusions');
    let bestI = 0;
    rounds.forEach((r, i) => { if (revealScore(r) >= revealScore(rounds[bestI])) bestI = i; });
    const keep = rounds.slice(0, bestI + 1);
    if (keep.length < 2) throw new FitError(`fusion: the best reveal is the first fusion (${rounds[0].rarity}); a clip ending on it is too short`);
    const pieces = [], beats = [], reveals = [];
    keep.forEach((r, k) => {
      const last = k === keep.length - 1;
      const g = r.label;
      const press = snap(act, r.fuseAt, 0.06, 0.12);
      const stage = union(r.boxes.a, r.boxes.b, r.boxes.fuse);
      if (k > 0) pieces.push({ group: g, label: `${g} odds`, a: Math.max(r.pairAt, press - F.leadSec - F.oddsSec), b: press - F.leadSec, speed: HOLD, anchor: union(stage, r.boxes.preview), mode: 'action', flex: 0.9, flexMax: Math.max(0, press - F.leadSec - F.oddsSec - r.pairAt), flexBack: true });
      pieces.push({ group: g, label: `${g} press`, a: press - F.leadSec, b: press + F.pressSec, speed: ACTION, anchor: stage, mode: 'action' });
      beats.push({ t: press, visual: 'punch', sfx: [['tap', 1], ['rise', 0.6]] });
      // The timer: a short look at 1x (its numbers are never rushed), then cut to the reveal.
      pieces.push({ group: g, label: `${g} timer`, a: r.progressAt, b: r.progressAt + F.timerSec, speed: HOLD, anchor: r.boxes.progress, mode: 'action', cutIn: true, flex: k > 0 ? F.timerFlexSec : 0, flexMax: Math.max(0, r.revealAt - 0.3 - (r.progressAt + F.timerSec)) });
      const base = { afterArtActionSec: F.afterArtActionSec, piece: { group: g, label: `${g} reveal`, anchor: r.boxes.art, mode: 'creature', art: r.boxes.art } };
      pieces.push({ ...base.piece, a: r.artAt - F.revealLeadSec, b: r.artAt, speed: ACTION, cutIn: true });
      pieces.push(...holdPieces(r.artAt, r.endAt, last ? F.holdLastSec : F.holdMidSec, base, { flex: last ? 0 : 0.4 }));
      beats.push({ t: r.artAt, riser: true, sfx: [] });
      beats.push(...revealBeats(r.artAt, r));
      reveals.push({ t: r.artAt, box: r.boxes.art, rarity: r.rarity, isNew: !!r.isNew, name: r.name, label: g });
    });
    // Odds pieces stretch backwards (earlier footage of the same parents), holds forwards.
    let short = CLIP.targetSec - totalOf(pieces);
    for (const p of pieces) {
      if (short <= 1e-3 || !p.flex) continue;
      const add = Math.min(short, p.flex, (p.flexMax ?? Infinity) / p.speed);
      if (add <= 0) continue;
      if (p.flexBack) p.a -= add * p.speed; else p.b += add * p.speed;
      short -= add;
    }
    if (totalOf(pieces) < CLIP.minSec) throw new FitError(`fusion: ${totalOf(pieces).toFixed(2)} s at most, under ${CLIP.minSec} s`);
    return { pieces, beats, reveals };
  },

  /**
   * Dex: the fullest element's page turning (twice: the silhouettes still to find), then the
   * species opened, best last. Turns and taps at 1.3x; each species held at 1x.
   */
  dex(cap, act) {
    const turns = (cap.events || []).filter(e => e.kind === 'turn');
    const species = (cap.events || []).filter(e => e.kind === 'species' && e.boxes?.art);
    if (!turns.length || species.length < 2) throw new Error('dex capture needs a page turn and two opened species');
    let best = species[0];
    for (const s of species) if (revealScore(s) >= revealScore(best)) best = s;
    const order = [...species.filter(s => s !== best), best];
    const pieces = [], beats = [], reveals = [];
    // A page turn first (frame 0 already moving), then the species with the second turn (the
    // silhouettes still to find) between the first two; the best species last. Each piece is real.
    const turnPiece = tn => {
      const t = snap(act, tn.at, 0.06, 0.12);
      pieces.push({ group: tn.label, label: tn.label, a: t - 0.03, b: t + D.turnSec, speed: ACTION, anchor: tn.boxes.book, mode: 'action', flex: D.turnFlexSec, flexMax: 0.9 });
      beats.push({ t, visual: 'whip', sfx: [['flip', 1], ['whoosh', 0.5]] });
    };
    const speciesPiece = (s, last) => {
      const tap = snap(act, s.tapAt, 0.06, 0.12);
      const base = { afterArtActionSec: D.afterArtActionSec, piece: { group: s.label, label: s.label, anchor: s.boxes.art, mode: 'creature', art: s.boxes.art } };
      pieces.push({ ...base.piece, a: tap - D.speciesLeadSec, b: s.artAt, speed: ACTION });
      pieces.push(...holdPieces(s.artAt, s.endAt, last ? D.holdLastSec : D.holdMidSec, base, { flex: last ? 0 : D.holdFlexSec }));
      beats.push({ t: tap, visual: 'punch', sfx: [['tap', 0.9]] });
      beats.push({ t: s.artAt, riser: true, sfx: [] });
      beats.push(...revealBeats(s.artAt, s));
      reveals.push({ t: s.artAt, box: s.boxes.art, rarity: s.rarity, isNew: false, name: s.name, label: s.label });
    };
    turnPiece(turns[0]);
    order.forEach((s, k) => {
      speciesPiece(s, k === order.length - 1);
      if (k === 0 && turns[1]) turnPiece(turns[1]);
    });
    while (totalOf(pieces) > CLIP.maxSec - 0.05 && order.length > 2) {
      // Too long: drop the first species (never the best).
      const drop = order.shift();
      for (let i = pieces.length - 1; i >= 0; i--) if (pieces[i].group === drop.label) pieces.splice(i, 1);
      for (let i = reveals.length - 1; i >= 0; i--) if (reveals[i].label === drop.label) reveals.splice(i, 1);
      for (let i = beats.length - 1; i >= 0; i--) if (Math.abs(beats[i].t - drop.artAt) < 1e-6 || Math.abs(beats[i].t - snap(act, drop.tapAt, 0.06, 0.12)) < 1e-6) beats.splice(i, 1);
    }
    stretch(pieces);
    return { pieces, beats, reveals };
  },
};

/** A capture the recipe cannot cut to the brief's shape; make.mjs captures again. */
export class FitError extends Error {}

/** The recipe for a capture, checked: every piece inside the footage, real speed limits kept. */
export function recipeFor(cap) {
  const fn = RECIPES[cap.moment];
  if (!fn) throw new Error(`no clip recipe for moment "${cap.moment}"`);
  const act = activity(cap.frames);
  const r = fn(cap, act);
  const first = cap.frames[0].t, last = cap.endT ?? cap.frames[cap.frames.length - 1].t;
  for (const p of r.pieces) {
    p.a = Math.max(first, p.a); p.b = Math.min(last, p.b);
    if (!(p.b - p.a > 0.02)) throw new Error(`${cap.moment}: piece "${p.label}" is empty`);
    if (p.speed > CLIP.speed.max + 1e-9) throw new Error(`${cap.moment}: piece "${p.label}" at ${p.speed}x, over ${CLIP.speed.max}x`);
    if (!p.anchor) throw new Error(`${cap.moment}: piece "${p.label}" has no box to frame`);
  }
  return { ...r, act };
}
