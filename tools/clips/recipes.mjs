// ============================================================================
// tools/clips/recipes.mjs: what each moment's 8-12 s clip keeps, and where its
// sounds go (brief 063).
//
// A recipe reads a capture (capture.json) and returns
//   windows: [{ a, b, label, collapse, optional, payoff }]   stretches of real footage, in order
//   events:  [{ t, sfx, gain }]                              sounds on the capture clock
// cut.mjs turns the windows into the clip (hard cuts, real speed) and maps the events
// onto the clip's own timeline.
//
// Event times come from two places:
//   1. what capture.mjs recorded (segments, hookT, midT, payoffT) and the fixed waits its
//      scripts use (tap gap 480 ms, hold 1.2 / 2.4 s, Dex page waits), and
//   2. the screencast itself: Chromium sends a frame only when the screen changes, so a
//      frame that ends a still stretch is the moment something happened. Estimated
//      times are snapped to the nearest such "onset".
// If capture.mjs's moment scripts change their waits, change the offsets here too.
// ============================================================================

import { CLIP } from './lib.mjs';

// Fixed waits in capture.mjs's moment scripts (seconds).
export const HATCH = { tapGap: 0.5, revealAfterTap: 0.28, holdMid: 1.2, holdLast: 2.4, waitAfterTap: 0.48 };
const DEX = { openToCardGap: 5.4 };

/**
 * Still stretches and onsets in the frame stream.
 * Active: any two frames closer than gapSec apart (motion). Idle: everything else.
 * Onset: the first frame of an active run.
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

const seg = (cap, label) => {
  const s = cap.segments.find(x => x.label === label);
  if (!s) throw new Error(`capture has no "${label}" segment`);
  return s;
};

export const RECIPES = {
  /**
   * Hatch: the first egg tapped open, one egg from the middle (dropped if the clip runs
   * long), then the last egg, held on its reveal (the payoff).
   * Brief 066: the egg fades out and the creature's picture fades in after the card says
   * "It hatched!", so the hold is counted from cap.pictureAt (the first frame where the
   * picture has appeared, measured by cut.mjs's withPicture) when that is later.
   */
  hatch(cap, act) {
    const eggs = cap.segments.filter(s => /^egg \d+$/.test(s.label));
    if (eggs.length < 2) throw new Error('hatch capture needs at least two eggs');
    const timeline = eggs.map((s, i) => {
      const last = i === eggs.length - 1;
      // segment b = reveal seen + hold; the reveal was seen one tap gap after the third tap.
      const tap3 = s.b - (last ? HATCH.holdLast : HATCH.holdMid) - HATCH.waitAfterTap;
      const taps = [tap3 - 2 * HATCH.tapGap, tap3 - HATCH.tapGap, tap3];
      return { s, last, taps, reveal: tap3 + HATCH.revealAfterTap };
    });
    const first = timeline[0], lastEgg = timeline[timeline.length - 1];
    const mid = timeline.length > 2 ? timeline[Math.floor((timeline.length - 1) / 2)] : null;
    const pic = Number.isFinite(cap.pictureAt) && cap.pictureAt > lastEgg.reveal && cap.pictureAt < lastEgg.s.b ? cap.pictureAt : null;
    const hold = pic ?? lastEgg.reveal;
    const windows = [
      { a: first.s.a, b: first.reveal + 0.65, label: first.s.label, collapse: true },
      ...(mid ? [{ a: mid.s.a + 0.2, b: mid.reveal + 0.55, label: mid.s.label, collapse: true, optional: true }] : []),
      { a: lastEgg.s.a, b: Math.min(lastEgg.s.b, hold + 1.9), minB: Math.min(lastEgg.s.b, hold + 1.2), maxB: lastEgg.s.b, label: lastEgg.s.label, payoff: true },
    ];
    const events = [];
    for (const e of timeline) {
      e.taps.forEach((t, k) => {
        events.push({ t, sfx: 'tap', gain: 0.8 });
        if (k < 2) events.push({ t: t + 0.01, sfx: 'crack', gain: 0.45 });
      });
      events.push({ t: e.taps[2] + 0.01, sfx: 'crack', gain: 0.9 });
      events.push({ t: e.reveal, sfx: 'pop', gain: 1 });
      events.push({ t: e.reveal + 0.04, sfx: 'sparkle', gain: e.last ? 1 : 0.75 });
    }
    return { windows, events, payoffT: Math.min(lastEgg.s.b, hold + 0.8), pictureLateSec: pic === null ? 0 : +(pic - lastEgg.reveal).toFixed(3) };
  },

  /**
   * Fusion: two creatures tapped, the odds, Fuse, a short look at the bar (the timer is
   * cut, not sped up), the reveal; then the newborn fused again, held on its reveal.
   * The first round is dropped if the clip runs long.
   */
  fusion(cap, act) {
    const rounds = [1, 2].map(r => {
      const pair = seg(cap, `pair ${r}`), fuse = seg(cap, `fuse ${r}`), rev = seg(cap, `reveal ${r}`);
      const pairAt = pair.a;                                            // both creatures picked
      const fuseAt = snap(act, fuse.a - 0.1 + 0.02, 0.1, 0.35);         // Fuse pressed
      const revealAt = snap(act, rev.a + 1.4, 0.45, 0.1);              // #reveal-art seen (polling can be late)
      // The creature taps: the last two screen changes in the second before pairAt.
      const taps = onsetsIn(act, pairAt - 1.0, pairAt - 0.05).slice(-2);
      return { pair, fuse, rev, pairAt, fuseAt, revealAt, taps };
    });
    const [r1, r2] = rounds;
    const pairWin = (r, extra) => ({ a: (r.taps[0] ?? r.pairAt - 0.5) - 0.25, b: r.pairAt + 0.7, label: `pair ${r === r1 ? 1 : 2}`, collapse: true, ...extra });
    const fuseWin = (r, extra) => ({ a: r.fuseAt - 0.3, b: r.fuseAt + 0.7, label: `fuse ${r === r1 ? 1 : 2}`, collapse: true, ...extra });
    const windows = [
      pairWin(r1, { optional: true }), fuseWin(r1, { optional: true }),
      { a: r1.revealAt - 0.2, b: r1.revealAt + 1.3, label: 'reveal 1', collapse: true, optional: true },
      pairWin(r2), fuseWin(r2),
      { a: r2.revealAt - 0.2, b: r2.revealAt + 2.4, minB: r2.revealAt + 1.6, maxB: r2.rev.b, label: 'reveal 2', payoff: true },
    ];
    const events = [];
    for (const r of rounds) {
      for (const t of r.taps) events.push({ t, sfx: 'tap', gain: 0.7 });
      events.push({ t: r.fuseAt, sfx: 'tap', gain: 1 }, { t: r.fuseAt + 0.03, sfx: 'rise', gain: 0.55 });
      events.push({ t: r.revealAt - 0.2, sfx: 'rise', gain: 0.6 });
      events.push({ t: r.revealAt, sfx: 'pop', gain: 1 }, { t: r.revealAt + 0.04, sfx: 'sparkle', gain: r === r2 ? 1 : 0.8 });
    }
    return { windows, events, payoffT: r2.revealAt + 2.2 };
  },

  /**
   * Dex: the fullest element's page turned twice (filled page, then silhouettes to find),
   * one species opened on the next element (dropped if the clip runs long), then the
   * last element's species opened and held (the payoff).
   */
  dex(cap, act) {
    const s = seg(cap, 'dex');
    const turn2 = snap(act, cap.midT - 0.7, 0.3, 0.3);
    const turn1 = snap(act, turn2 - 1.45, 0.35, 0.35);
    const open2 = snap(act, cap.payoffT - 1.2 - 0.1, 0.35, 0.25);     // the species card appearing
    const open1 = snap(act, open2 - DEX.openToCardGap, 0.45, 0.45);
    const dot2 = snap(act, open2 - 1.3, 0.35, 0.35);                  // the page dot, then the species tapped
    const windows = [
      { a: Math.max(s.a, turn1 - 0.3), b: turn2 + 0.9, label: 'pages', collapse: true },
      { a: open1 - 0.35, b: open1 + 1.3, label: 'species 1', collapse: true, optional: true },
      { a: dot2 - 0.25, b: Math.min(s.b, open2 + 2.2), minB: open2 + 1.4, maxB: s.b, label: 'species 2', payoff: true, collapseBefore: open2 },
    ];
    const events = [
      { t: turn1, sfx: 'flip', gain: 0.9 }, { t: turn2, sfx: 'flip', gain: 0.9 },
      { t: open1 - 0.03, sfx: 'tap', gain: 0.7 }, { t: open1, sfx: 'sparkle', gain: 0.75 },
      { t: dot2 - 0.04, sfx: 'tap', gain: 0.6 },
      { t: open2 - 0.03, sfx: 'tap', gain: 0.8 }, { t: open2, sfx: 'pop', gain: 0.7 }, { t: open2 + 0.03, sfx: 'sparkle', gain: 1 },
    ];
    return { windows, events, payoffT: open2 + 1.2 };
  },
};

/** The recipe for a capture, checked: windows inside the footage and in order. */
export function recipeFor(cap) {
  const fn = RECIPES[cap.moment];
  if (!fn) throw new Error(`no clip recipe for moment "${cap.moment}"`);
  const act = activity(cap.frames);
  const r = fn(cap, act);
  const first = cap.frames[0].t, last = cap.endT ?? cap.frames[cap.frames.length - 1].t;
  for (const w of r.windows) {
    w.a = Math.max(first, w.a); w.b = Math.min(last, w.b);
    if (w.maxB !== undefined) w.maxB = Math.min(last, w.maxB);
    if (!(w.b - w.a > 0.2)) throw new Error(`${cap.moment}: window "${w.label}" is empty`);
  }
  for (let i = 1; i < r.windows.length; i++) {
    if (r.windows[i].a < r.windows[i - 1].b - 1e-6) r.windows[i].a = r.windows[i - 1].b; // never show footage twice
  }
  return { ...r, act };
}
