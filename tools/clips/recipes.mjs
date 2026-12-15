// ============================================================================
// tools/clips/recipes.mjs: what each moment's 7-10 s clip keeps, how fast, where the
// camera looks, and where its beats and sounds go (briefs 063, 087, 098).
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
//   - a counter, timer or the odds are never sped up (brief 098: they are not shown at all).
// Brief 098: every reveal starts as its creature settles and holds at least a second sharp; a
// fusion opens on its two parents (tiles); a Dex clip opens on a settled species card.
// ============================================================================

import { CLIP, CONFIG, rarityRank } from './lib.mjs';

const H = CONFIG.hatch, F = CONFIG.fusion, D = CONFIG.dex, R = CONFIG.reveal, UI = CONFIG.gameUi;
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

/**
 * The frames that show something new (pure). A stepped capture has a picture for every 1/60 s
 * whether or not the game drew anything, each with the hash of its pixels: a frame with the same
 * hash as the one before is the same picture. What is left reads like the old screencast (a frame
 * only when the screen changed), which is what activity() looks at. Frames without hashes: all kept.
 */
export const changedFrames = frames => frames.filter((f, i) => !i || !f.h || f.h !== frames[i - 1].h);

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
  if (rank >= rarityRank('legendary')) return { kind: 'legendary', isNew: !!r.isNew, size: 'big' };
  if (rank === rarityRank('epic')) return { kind: 'epic', isNew: !!r.isNew, size: 'big' };
  if (rank === rarityRank('rare')) return { kind: 'rare', isNew: !!r.isNew, size: 'big' };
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

/** A reveal's start on the capture clock: just before the creature has settled (brief 098). */
const shownAt = e => { if (!e.settledAt) throw new Error(`${e.label}: no settledAt (run settle.mjs on the capture)`); return e.settledAt - R.leadSec; };

/**
 * Where an egg's footage ends. Weekly: at the reveal, held on the last frame with the egg in it (the
 * wait is short at 1.3x and sits under the flash). Calm profile (no flash, 1x): when the egg has
 * gone, so no frame is frozen: the cut goes straight from the burst to the settled creature.
 */
const eggEnd = e => (CLIP.calm ? Math.min(e.revealAt, e.eggGoneAt ?? e.revealAt) : e.revealAt);

/**
 * A reveal and its hold (brief 098): the tail of the game's own pop-in at ACTION speed (under the
 * flash), then still at HOLD speed, `outSec` on the clip. Past the footage it stays on the last
 * real frame (srcMax): the game's screen is still by then.
 */
function revealPieces(e, outSec, piece, flex = 0) {
  const a = shownAt(e), end = (e.doneAt ?? e.endAt) - 0.05;
  return [
    { ...piece, a, b: a + R.leadSec, speed: ACTION },
    { ...piece, a: a + R.leadSec, b: a + R.leadSec + (outSec - R.leadSec / ACTION) * HOLD, speed: HOLD, hold: true, srcMax: end, flex },
  ];
}

/** The game's own text and buttons on a reveal (CSS px): recorded with the capture, else config.gameUi. */
const uiOf = (e, moment) => ({ text: e.ui?.text ?? UI[moment].text, buttons: e.ui?.buttons ?? UI[moment].buttons });

const sumOut = pieces => pieces.reduce((n, p) => n + (p.b - p.a) / p.speed, 0);

/** Clip length these pieces give (end card included). */
export const totalOf = pieces => sumOut(pieces) + CLIP.endCardSec;

/** Stretch the flexible pieces (mid holds, odds) toward the target length, within each piece's footage. */
function stretch(pieces, target = CLIP.targetSec) {
  let short = target - totalOf(pieces);
  for (const p of pieces) {
    if (short <= 1e-3 || !p.flex) continue;
    const add = Math.min(short, p.flex, (p.flexMax ?? Infinity) / p.speed);
    if (add > 0) { if (p.flexBack) p.a -= add * p.speed; else p.b += add * p.speed; short -= add; }
  }
  return pieces;
}

export const RECIPES = {
  /**
   * Hatch: 3 eggs (brief 098). The first starts mid-tap (one frame before its first tap), the best
   * egg (rarity, then new species) is last; the others keep their order. Taps and cracks at 1.3x;
   * each creature held, settled, at 1x.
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
        const at = shownAt(e);
        // The first egg starts mid-tap (just after its first tap lands); later eggs a frame or two before theirs.
        const from = k === 0 ? tp[0] + H.firstAfterTapSec : tp[startTap] - H.leadSec;
        pieces.push({ group: e.label, label: e.label, anchor: union(e.boxes.egg, e.boxes.art), mode: 'creature', art: e.boxes.art, egg: e.boxes.egg, ...(e.noShow ? { noShow: e.noShow } : {}), a: from, b: eggEnd(e), srcMax: (e.eggGoneAt ?? e.revealAt) - 0.005, speed: ACTION });
        pieces.push(...revealPieces(e, last ? R.holdLastSec : R.holdMidSec, { group: e.label, label: `${e.label} reveal`, anchor: e.boxes.art, mode: 'reveal', share: CLIP.zoom.revealShare.hatch, ...(e.boxes.showcase ? { revealY: CLIP.zoom.revealYCard } : {}), art: e.boxes.art }, last ? 0 : R.holdMidFlexSec));
        tp.forEach((t, i) => {
          if (t < from - H.firstAfterTapSec - 1e-6) return;
          t = Math.max(t, from);
          if (i === 0) beats.push({ t, visual: 'punch', sfx: [['tap', 0.9]] });
          else beats.push({ t, visual: 'rotate', dir: i === 1 ? 1 : -1, sfx: [['tap', 0.7], ['crack', i === 2 ? 1 : 0.6]] });
        });
        beats.push({ t: at, riser: true, sfx: [] }); // the riser ends on the reveal (placed on the clip's clock)
        beats.push(...revealBeats(at, e));
        reveals.push({ t: at, settledAt: e.settledAt, box: e.boxes.art, ui: uiOf(e, 'hatch'), rarity: e.rarity, isNew: !!e.isNew, name: e.name, label: e.label });
      });
      return { pieces, beats, reveals };
    };
    // Pick the egg count and where the later eggs start (tap 1 or tap 2) nearest the target length, inside the limits.
    let pick = null;
    for (let n = H.eggs[1]; n >= H.eggs[0]; n--) {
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
   * Fusion (brief 098): each round opens on its two parents, zoomed (tiles: two crops of the den's
   * own cards), the Fuse press, and a whip to the reveal. The odds panel and the "Fusion in
   * progress" screen are never on screen. Ends on the best reveal: rounds after it are dropped.
   */
  fusion(cap, act) {
    const rounds = (cap.events || []).filter(e => /^fusion \d+$/.test(e.label) && e.boxes?.art);
    if (rounds.length < 2 && !cap.planned) throw new Error('fusion capture needs at least two timed fusions');
    const planned = cap.planned ? F.planned[rounds.length] : null;
    let bestI = 0;
    rounds.forEach((r, i) => { if (revealScore(r) >= revealScore(rounds[bestI])) bestI = i; });
    // Calm profile (1x, each reveal's own pop-in shown): at most F.calmRounds rounds, ending on the best.
    const keep = rounds.slice(CLIP.calm ? Math.max(0, bestI + 1 - (F.calmRounds ?? 3)) : 0, bestI + 1);
    if (planned && bestI !== rounds.length - 1) throw new FitError('a planned fusion clip must end on its best reveal');
    if (bestI < 1 && !planned) throw new FitError(`fusion: the best reveal is the first fusion (${rounds[0].rarity}); a clip ending on it is too short`);
    const pieces = [], beats = [], reveals = [], panels = [];
    keep.forEach((r, k) => {
      const last = k === keep.length - 1, at = shownAt(r), c = F.cardCrop, press = r.fuseAt, tiles = k || planned?.last?.alone ? F.tilesLater : F.tiles; // (later: higher, clear of the pill)
      // The parents stay up until the screen's first change after the press.
      const gone = act.onsets.find(o => o > press - 0.05 && o < press + 0.5) ?? press + 0.05;
      const T = { before: k ? F.beforeLaterSec : F.beforeSec, after: k ? F.afterLaterSec : F.afterSec, hold: last ? R.holdLastSec : R.holdMidSec, close: 0, ...planned?.[last ? 'last' : 'mid'] };
      const before = T.before, after = T.after;
      const cardTile = (b, to) => ({ from: { x: b.x + c.x, y: b.y + c.y, w: c.w, h: c.h }, to: { ...to, h: to.w * c.h / c.w } });
      // A single fusion (planned): each parent on its own first, then the two together.
      if (T.alone) [r.boxes.a, r.boxes.b].forEach((b, i) => pieces.push({ group: `${r.label} parent ${i + 1}`, label: `${r.label} parent ${i + 1}`, a: r.pairAt, b: r.pairAt + T.alone, srcMax: press - 0.1, speed: HOLD, mode: 'parents', push: F.push, hold: true, anchor: b, tiles: [cardTile(b, F.tileAlone)] }));
      // (calm profile: the two cards are a planned hold, like a settled creature: the den is still until the press)
      pieces.push({ group: `${r.label} parents`, label: `${r.label} parents`, a: press - before, b: press + after, speed: HOLD, srcMax: Math.min(press, gone - 0.01), mode: 'parents', push: F.push, ...(CLIP.calm ? { hold: true } : {}),
        anchor: union(r.boxes.a, r.boxes.b),
        tiles: [r.boxes.a, r.boxes.b].map((b, i) => cardTile(b, tiles[i])),
        flex: planned && !planned.stretch ? 0 : k ? F.flexSec : 0, flexMax: Math.max(0, press - before - r.pairAt), flexBack: true });
      beats.push({ t: press, visual: 'punch', sfx: [['tap', 1], ['rise', 0.6]] });
      const piece = { group: r.label, label: `${r.label} reveal`, anchor: r.boxes.art, mode: 'reveal', share: CLIP.zoom.revealShare.fusion, art: r.boxes.art, ...maskOf(r, cap) };
      // Weekly: the whip lands on the settled creature. Calm: a plain cut to the game's own pop-in at 1x, real
      // motion, every frame new: its last run-in (popAt, settle.mjs: the live den can play the fade-in up to three
      // times over, blank between), to just before it settles.
      if (CLIP.calm) pieces.push({ ...piece, label: `${r.label} pop-in`, popIn: true, a: Math.min(r.popAt ?? Math.max(r.revealAt, r.artAt), at - 0.1), b: at, speed: HOLD });
      else pieces.push({ ...piece, a: at - F.whipInSec, b: at, srcMin: at, speed: HOLD });   // the whip lands on it
      pieces.push(...revealPieces(r, T.hold, piece, last || (planned && !planned.stretch) ? 0 : R.holdMidFlexSec));
      if (T.close) pieces.push(closeUp(r, at + T.hold, T.close));
      beats.push({ t: at, riser: true, sfx: [] });
      beats.push(...revealBeats(at, r));
      reveals.push({ t: at, settledAt: r.settledAt, box: r.boxes.art, ui: uiOf(r, 'fusion'), rarity: r.rarity, isNew: !!r.isNew, name: r.name, label: r.label });
    });
    // When and where the stat panel and the progress screen are up in the game (the self-check looks for them).
    // The stat panel starts just under the parent cards and runs past the Fuse button, wherever the page is scrolled.
    for (const r of rounds) {
      const cards = union(r.boxes.a, r.boxes.b), top = cards.y + cards.h + UI.fusion.statPanelGap;
      panels.push({ a: r.pairAt - 0.95, b: r.progressAt, box: { x: 0, y: top, w: CONFIG.capture.viewport.width, h: r.boxes.fuse.y + r.boxes.fuse.h - top } }, { a: r.fuseAt + 0.1, b: r.revealAt, box: r.boxes.progress });
    }
    if (!planned || planned.stretch) stretch(pieces, F.targetSec ?? CLIP.targetSec);
    if (totalOf(pieces) < CLIP.minSec) throw new FitError(`fusion: ${totalOf(pieces).toFixed(2)} s at most, under ${CLIP.minSec} s`);
    return { pieces, beats, reveals, panels, ...(planned ? { limits: planned.limits } : {}) };
  },

  /**
   * Dex (brief 098): frame 0 is a settled species card, zoomed on its first stage; then a page
   * turning, a species, the second turn (the silhouettes still to find) and the best species last.
   * Turns and taps at 1.3x; each species held at 1x.
   */
  dex(cap, act) {
    const turns = (cap.events || []).filter(e => e.kind === 'turn');
    const species = (cap.events || []).filter(e => e.kind === 'species' && e.boxes?.art);
    if (!turns.length || species.length < 2) throw new Error('dex capture needs a page turn and two opened species');
    let best = species[0];
    for (const s of species) if (revealScore(s) >= revealScore(best)) best = s;
    let order = [...species.filter(s => s !== best), best];
    const build = () => {
      const pieces = [], beats = [], reveals = [];
      const turnPiece = tn => {
        const t = snap(act, tn.at, 0.06, 0.12);
        pieces.push({ group: tn.label, label: tn.label, a: t - 0.03, b: t + D.turnSec, speed: ACTION, anchor: tn.boxes.book, mode: 'action', flex: D.turnFlexSec, flexMax: 0.9 });
        beats.push({ t, visual: 'whip', sfx: [['flip', 1], ['whoosh', 0.5]] });
      };
      order.forEach((s, k) => {
        const last = k === order.length - 1, b = s.boxes.art;
        const reveal = { settledAt: s.settledAt, ui: uiOf(s, 'dex'), rarity: s.rarity, isNew: false, name: s.name, label: s.label };
        if (k === 0) {
          // The opener: already settled (no flash, no blur), its first stage filling the frame.
          const art = { x: b.x, y: b.y, w: b.h, h: b.h }, a = s.settledAt + 0.02;
          pieces.push({ group: s.label, label: `${s.label} reveal`, anchor: art, art, mode: 'reveal', share: CLIP.zoom.dexFirstShare, a, b: a + R.holdMidSec, speed: HOLD, hold: true, srcMax: s.endAt - 0.05, flex: R.holdMidFlexSec, push: F.push });
          beats.push({ t: a + 0.1, visual: 'punch', punchScale: 1.06, sfx: [['pop', 0.7], [chimeFor(s.rarity), 1]] });
          reveals.push({ ...reveal, t: a, box: art, opener: true });
        } else {
          const tap = snap(act, s.tapAt, 0.06, 0.12), at = shownAt(s);
          const piece = { group: s.label, label: `${s.label} reveal`, anchor: b, art: b, mode: 'creature' };
          pieces.push({ ...piece, label: s.label, a: tap - D.speciesLeadSec, b: tap + 0.02, speed: ACTION });
          pieces.push(...revealPieces(s, last ? R.holdLastSec : R.holdMidSec, piece, last ? 0 : R.holdMidFlexSec));
          beats.push({ t: tap, visual: 'punch', sfx: [['tap', 0.9]] });
          beats.push({ t: at, riser: true, sfx: [] });
          beats.push(...revealBeats(at, s));
          reveals.push({ ...reveal, t: at, box: b });
        }
        if (turns[k] && !last) turnPiece(turns[k]);
      });
      return { pieces, beats, reveals };
    };
    let r = build();
    // Too long: drop the first species (never the best).
    while (totalOf(r.pieces) > CLIP.maxSec - 0.05 && order.length > 2) { order = order.slice(1); r = build(); }
    stretch(r.pieces);
    return r;
  },

  // --- Scene moments (calm week, 15 Dec): the capture says what each shot shows; plain cuts between them --------
  // piece.view: the crop itself (CSS px); piece.viewTo: where a slow camera move ends. clipArt: the creature in clip px.

  /** Sparring: each fighter big, one exchange, then the last blow and the win, all real time. */
  sparring(cap) {
    const b = cap.bout, P = CONFIG.sparring, pieces = [], beats = [];
    const face = (box, to) => { const f = { x: box.x - 8, y: box.y - 6, w: 100, h: 96 }; return { from: f, to: { ...to, h: to.w * f.h / f.w } }; };
    const mine = face(b.you.art, P.tile), theirs = face(b.foe.art, P.tile);
    const arena = [{ from: b.ring, to: fitTile(b.ring, P.arena) }];
    const look = (label, art, t, sec) => ({ group: label, label, a: b.t0, b: b.t0 + sec, srcMax: b.t0 + 0.4, speed: HOLD, hold: true, mode: 'tiles', anchor: art, tiles: [t], push: F.push, clipArt: inTile(art, t) });
    pieces.push(look('the fighter', b.you.art, mine, P.youSec), look('the rival', b.foe.art, theirs, P.rivalSec));
    beats.push({ t: b.t0 + 0.05, visual: 'punch', sfx: [['pop', 0.7], ['rise', 0.6]] });
    // The exchange: an answered wind-up if there was one, else the hardest hit, clear of the finish.
    const from = b.t0 + 0.5 + P.leadSec, to = b.end - P.finishSec - P.tailSec;
    const inside = b.marks.filter(m => m.t >= from && m.t <= to);
    const mineFirst = m => (m.line?.startsWith(b.you.name) ? 1 : 0);
    const best = [...inside].sort((x, y) => (Number(!!y.counter) - Number(!!x.counter)) || (mineFirst(y) - mineFirst(x)) || (y.dmg - x.dmg))[0];
    if (!best) throw new FitError(`sparring: the bout was over in ${(b.end - b.t0).toFixed(1)} s, too short for an exchange and the finish`);
    const shot = { mode: 'tiles', anchor: b.ring, tiles: arena, push: P.push, speed: HOLD };
    pieces.push({ ...shot, group: 'exchange', label: 'an exchange', a: best.t - P.leadSec, b: best.t + P.tailSec });
    beats.push({ t: best.t, visual: 'punch', sfx: [['tap', 1], ['thump', 0.6]] });
    pieces.push({ ...shot, group: 'finish', label: 'the last blow and the win', a: b.end - P.finishSec, b: b.end });
    const win = { from: b.winBox }; win.to = fitTile(win.from, P.arena);
    pieces.push({ ...shot, tiles: [win], anchor: b.winBox, group: 'finish', label: 'the win', a: b.end, b: b.end + P.winSec });
    beats.push({ t: b.end, visual: 'punch', sfx: [['thump', 1], ['chimeRare', 1], ['sparkle', 1]] });
    const reveals = [{ t: b.t0, settledAt: b.t0, label: 'the fighter', name: b.you.name, rarity: cap.pick?.rarity ?? 'common', isNew: false, opener: true, clipBox: pieces[0].clipArt, ui: { text: [], buttons: [] } }];
    return { pieces, beats, reveals, scenes: true, limits: CONFIG.scenes.limits, frame0: { what: 'the fighter', boxes: [mine.to] } };
  },

  /** Growing up: the same creature at each age, its card tilting, then the three ages side by side. */
  growup(cap) {
    const G = CONFIG.growup, pieces = [], beats = [], reveals = [];
    cap.ages.forEach((s, k) => {
      const t = cardTile(s), label = s.age, clipArt = inTile(s.art, t);
      pieces.push({ group: label, label, a: s.a, b: s.a + G.ageSec[k], speed: HOLD, mode: 'tiles', anchor: s.card, tiles: [t], push: F.push, clipArt });
      beats.push({ t: s.a + 0.02, visual: 'punch', sfx: k ? [['pop', 0.8], [chimeFor(['common', 'uncommon', 'rare'][k]), 1], ['sparkle', 0.8]] : [['pop', 0.7], ['chimeCommon', 0.8]] });
      reveals.push({ t: s.a, settledAt: s.a, label, name: `${cap.pick.name} (${s.age}, Lv ${s.level})`, rarity: cap.pick.rarity, isNew: false, opener: true, clipBox: clipArt, ui: { text: [], buttons: [] } });
    });
    const three = { from: grow(cap.three.box, 4), to: null }; three.to = fitTile(three.from, G.three);
    pieces.push({ group: 'three ages', label: 'the three ages', a: cap.three.a, b: cap.three.a + G.threeSec, speed: HOLD, hold: true, mode: 'tiles', anchor: cap.three.box, tiles: [three], push: F.push });
    return { pieces, beats, reveals, scenes: true, limits: CONFIG.scenes.limits };
  },

  /** A new Dex entry: the parents, the "?" in the Dex, the fusion, the same place filled, the count. */
  dexfill(cap) {
    const D2 = CONFIG.dexfill, r = cap.events[0], f = cap.fill, c = F.cardCrop, at = shownAt(r), pieces = [], beats = [];
    const tiles = [r.boxes.a, r.boxes.b].map((b, i) => ({ from: { x: b.x + c.x, y: b.y + c.y, w: c.w, h: c.h }, to: { ...F.tiles[i], y: F.tiles[i].y + D2.tilesDown, h: F.tiles[i].w * c.h / c.w } })); // (lower: the Dex hook line sits on a solid band)
    const still = { speed: HOLD, hold: true, push: F.push };
    pieces.push({ ...still, group: 'parents', label: 'the two parents', a: r.pairAt, b: r.pairAt + D2.parentsSec, srcMax: r.heldTo - 0.05, mode: 'tiles', anchor: union(r.boxes.a, r.boxes.b), tiles });
    beats.push({ t: r.pairAt + 0.05, visual: 'punch', sfx: [['pop', 0.7], ['rise', 0.6]] });
    const cell = b => { const w = D2.cellViewCss, h = w * CLIP.height / CLIP.width, V = CONFIG.capture.viewport; return { x: Math.min(V.width - w, Math.max(0, b.x + b.w / 2 - w / 2)), y: Math.min(V.height - h, Math.max(0, b.y + b.h / 2 - 0.5 * h)), w, h }; };
    const entry = (s, label, sec) => ({ ...still, group: label, label, a: s.a, b: s.a + sec, srcMax: s.b - 0.05, mode: 'view', anchor: s.box, view: cell(s.box), push: D2.push });
    pieces.push(entry(f.before, 'the empty entry', D2.emptySec));
    const piece = { group: r.label, label: `${r.label} reveal`, anchor: r.boxes.art, mode: 'reveal', share: CLIP.zoom.revealShare.fusion, art: r.boxes.art, ...maskOf(r, cap) };
    pieces.push({ ...piece, label: `${r.label} pop-in`, popIn: true, a: Math.min(r.popAt ?? r.artAt, at - 0.1), b: at, speed: HOLD });
    pieces.push(...revealPieces(r, D2.revealSec, piece));
    beats.push({ t: at, riser: true, sfx: [] }, ...revealBeats(at, r));
    pieces.push(entry(f.after, 'the entry filled in', D2.filledSec));
    beats.push({ t: f.after.a + 0.02, visual: 'punch', sfx: [['flip', 1], ['chimeUncommon', 0.9], ['sparkle', 0.8]] });
    const head = { from: grow(f.after.head, -3) }; head.to = fitTile(head.from, D2.counter);
    pieces.push({ ...still, group: 'the count', label: 'the count', a: f.after.headA, b: f.after.headA + D2.countSec, srcMax: f.after.headB - 0.05, mode: 'tiles', anchor: f.after.head, tiles: [head] });
    const reveals = [{ t: at, settledAt: r.settledAt, box: r.boxes.art, ui: uiOf(r, 'fusion'), rarity: r.rarity, isNew: !!r.isNew, name: r.name, label: r.label }];
    return { pieces, beats, reveals, scenes: true, limits: CONFIG.scenes.limits, frame0: { what: 'two parents', share: F.artCss * F.tiles[0].w / c.w / CLIP.width, boxes: tiles.map(t => t.to) } };
  },

  /** The Dex, calmly: a creature's card, slowly across a nearly full page, the count, a second page. */
  dexpan(cap) {
    const P = CONFIG.dexpan, s = cap.card, t = cardTile(s), pieces = [], beats = [], clipArt = inTile(s.art, t);
    pieces.push({ group: 'card', label: 'a creature card', a: s.a, b: s.a + P.cardSec, speed: HOLD, mode: 'tiles', anchor: s.card, tiles: [t], push: F.push, clipArt });
    beats.push({ t: s.a + 0.02, visual: 'punch', sfx: [['pop', 0.7], ['chimeCommon', 0.8]] });
    cap.pages.forEach((g, k) => {
      const w = P.viewCss, h = w * CLIP.height / CLIP.width, top = g.grid.y - 8, low = Math.max(top, g.grid.y + g.grid.h + 8 - h), right = g.grid.x + g.grid.w + 4 - w;
      const A = { x: g.grid.x - 4, y: top, w, h }, B = { x: right, y: low, w, h };
      const pan = k % 2 ? { view: { ...A, x: B.x }, viewTo: { ...B, x: A.x } } : { view: A, viewTo: B };
      if (k) pieces.push(count(cap.pages[0]));
      pieces.push({ group: `page ${k + 1}`, label: `across the ${g.el} page`, a: g.a, b: g.a + P.panSec[k], srcMax: g.b - 0.05, speed: HOLD, mode: 'view', anchor: g.grid, ...pan });
      beats.push({ t: g.a + 0.02, visual: 'punch', punchScale: 1.0001, sfx: [['flip', 1], ['whoosh', 0.4]] });
    });
    function count(g) { const head = { from: grow(g.head, -3) }; head.to = fitTile(head.from, P.counter); return { group: 'the count', label: 'the count', a: g.headA, b: g.headA + P.countSec, srcMax: g.headB - 0.05, speed: HOLD, hold: true, mode: 'tiles', anchor: g.head, tiles: [head], push: F.push }; }
    return { pieces, beats, reveals: [{ t: s.a, settledAt: s.a, label: 'card', name: s.name, rarity: s.rarity, isNew: false, opener: true, clipBox: clipArt, ui: { text: [], buttons: [] } }], scenes: true, limits: CONFIG.scenes.limits };
  },
};

/** The largest tile for a source box inside a clip box ({ x, y, w, h }), centred (pure). */
export function fitTile(from, into) {
  const k = Math.min(into.w / from.w, into.h / from.h), w = from.w * k, h = from.h * k;
  return { x: into.x + (into.w - w) / 2, y: into.y + (into.h - h) / 2, w, h };
}
/** A CSS box as it lands in a tile, in clip px (pure). */
export function inTile(box, { from, to }) { const k = to.w / from.w; return { x: to.x + (box.x - from.x) * k, y: to.y + (box.y - from.y) * k, w: box.w * k, h: box.h * k }; }
const grow = (b, d) => ({ x: b.x - d, y: b.y - d, w: b.w + 2 * d, h: b.h + 2 * d });

/** A creature card's name and picture as a tile: its stat bars, under the picture, are never in the frame. */
function cardTile(s) {
  const y = s.head.y - 4, from = { x: s.card.x + 7, y, w: s.card.w - 14, h: s.win.y + s.win.h + 5 - y };
  return { from, to: fitTile(from, CONFIG.scenes.card) };
}

/** A planned fusion's last look: the newborn's picture and name, cut out of its own reveal card. */
function closeUp(r, from, sec) {
  const b = r.boxes.art, name = uiOf(r, 'fusion').text[1] ?? { y: b.y + b.h + 8, h: 24 };
  const src = { x: b.x - 22, y: b.y - 4, w: b.w + 44, h: Math.max(b.h + 40, name.y + name.h + 4 - b.y) };
  return { group: `${r.label} close`, label: `${r.label} close-up`, a: from, b: from + sec, srcMin: r.settledAt, srcMax: r.endAt - 0.05, speed: HOLD, hold: true, mode: 'tiles', anchor: b, push: F.push, tiles: [{ from: src, to: fitTile(src, F.closeUp) }] };
}

/** The den's next heading starts under the reveal card and was cut off mid-word: a planned clip shows plain page there instead. */
const maskOf = (r, cap) => (cap.pick && r.boxes.reveal ? { maskFrom: r.boxes.reveal.y + r.boxes.reveal.h + 5 } : {});

/** A capture the recipe cannot cut to the brief's shape; make.mjs captures again. */
export class FitError extends Error {}

/** The recipe for a capture, checked: every piece inside the footage, real speed limits kept. */
export function recipeFor(cap) {
  const fn = RECIPES[cap.moment];
  if (!fn) throw new Error(`no clip recipe for moment "${cap.moment}"`);
  const act = activity(changedFrames(cap.frames));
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
