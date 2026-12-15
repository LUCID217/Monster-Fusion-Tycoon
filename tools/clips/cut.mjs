// ============================================================================
// tools/clips/cut.mjs: one text-free master per capture (briefs 060, 063, 087, 098).
//
//   node tools/clips/cut.mjs --raw <id>/raw --out <id>/_master-no-text.mp4
//
// Brief 087 (the attention cut): the moment's recipe (recipes.mjs) picks pieces of real
// footage in order, each at its speed (1.3x for taps, cracks and reveal animations; 1x for
// holds, the fusion timer and the odds). planClip() lays them end to end, frames each piece
// on its action (the creature fills about 62% of the width at each reveal), and puts the
// attention beats on the clip's own clock: a punch-in on taps and presses, a rotation kick
// on cracks, a whip between eggs or rounds, a white flash and a rarity pop on each reveal,
// the end card. Every beat has its own sound (sfx/synth.mjs, made by our own code), kept on
// its real event after the speed-up and never pitched up.
// render.mjs draws each output frame (crop, zoom, kicks, flash, ring) in Chromium; ffmpeg
// encodes them with the sound mix normalised to about -14 LUFS.
// H.264 High, yuv420p (limited range), 30 fps, 1080×1920, -preset veryfast -crf 20, +faststart, AAC stereo 48 kHz.
// Profile calm-hd (CLIP_PROFILE, config.json profiles): 60 fps, CRF 15 -preset slow, everything at 1x, and the
// calm beats: a reveal is a small punch-in with its ring (no white flash), a crack is a small punch-in (no
// rotation kick), a change of egg is a plain cut (no whip). The drawn frames are lossless PNGs.
// The capture is stepped (one picture per 1/60 s of game time), so at 60 fps and 1x every output frame of a
// piece is its own source frame. plan.holds lists the planned holds (for smooth.mjs).
// ============================================================================

import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CLIP, CONFIG, args, run, isMain } from './lib.mjs';
import { recipeFor, popFor } from './recipes.mjs';
import { settleCapture } from './settle.mjs';
import { mixCues, writeWav, RISER_SEC } from './sfx/synth.mjs';
import { kindAt, sourceRepeats } from './smooth.mjs';

const VW = CONFIG.capture.viewport.width, VH = CONFIG.capture.viewport.height;
const ASPECT = CLIP.height / CLIP.width;

/** Index of the frame on screen at time t (the last frame that arrived at or before t). */
export function frameAt(frames, t) {
  let lo = 0, hi = frames.length - 1;
  if (t <= frames[0].t) return 0;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (frames[mid].t <= t) lo = mid; else hi = mid - 1; }
  return lo;
}

/**
 * The crop for a piece, in the capture's CSS px ({ x, y, w, h }, 9:16), pure.
 * creature: the picture fills CONFIG.zoom.creatureShare of the width, the anchor's centre at
 *           CONFIG.zoom.creatureY of the height (clear of the hook band and the pill);
 * reveal:   the same on the settled picture itself: piece.share of the width, centred at CONFIG.zoom.revealY (brief 098);
 * action:   the anchor fills CONFIG.zoom.actionShare of the width or height, centred.
 * A piece with no-show boxes (an egg being tapped, brief 100) is framed clear of them: eggCrop.
 * Kept inside the screen when it fits.
 */
export function cropFor(piece, zoom = CLIP.zoom) {
  const A = piece.anchor;
  if (piece.view) return piece.view;
  if (piece.noShow) { const c = eggCrop(piece.egg, piece.noShow, zoom); if (c) return c; } // (none: the old framing, which the self-check then fails)
  let w;
  if (piece.mode === 'creature') w = piece.art.w / zoom.creatureShare;
  else if (piece.mode === 'reveal') w = piece.art.w / piece.share;
  else w = Math.max(A.w / zoom.actionShare, (A.h / zoom.actionShare) / ASPECT);
  w = Math.min(w, VW, VH / ASPECT);
  const h = w * ASPECT;
  const cx = A.x + A.w / 2, cy = A.y + A.h / 2;
  let x = cx - w / 2;
  let y = piece.mode === 'creature' ? cy - zoom.creatureY * h : piece.mode === 'reveal' ? cy - (piece.revealY ?? zoom.revealY) * h : cy - h / 2;
  x = Math.min(Math.max(0, x), VW - w);
  y = Math.min(Math.max(0, y), VH - h);
  return { x: +x.toFixed(2), y: +y.toFixed(2), w: +w.toFixed(2), h: +h.toFixed(2) };
}

const meets = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/**
 * Brief 100: the crop for an egg being tapped: the widest one that keeps clear of every no-show
 * box (CSS px), with the egg inside CONFIG.zoom.egg's limits. Null when there is none. Pure.
 */
export function eggCrop(egg, noShow, zoom = CLIP.zoom) {
  const E = zoom.egg, m = E.marginCss, cy = egg.y + egg.h / 2;
  for (let w = Math.min(VW, VH / ASPECT, egg.w / E.startShare); w >= egg.w / E.maxShare; w -= 1) {
    const h = w * ASPECT, x = Math.min(Math.max(0, egg.x + egg.w / 2 - w / 2), VW - w);
    const lo = Math.max(0, egg.y + egg.h - E.bottomShare * h), hi = Math.min(VH - h, egg.y - E.topShare * h);
    const want = cy - E.centreShare * h;
    let best = null;
    for (let y = lo; y <= hi + 1e-9; y += 0.5) {
      if (best !== null && Math.abs(y - want) >= Math.abs(best - want)) continue;
      if (!noShow.some(b => meets({ x: x - m, y: y - m, w: w + 2 * m, h: h + 2 * m }, b))) best = y;
    }
    if (best !== null) return { x: +x.toFixed(2), y: +best.toFixed(2), w: +w.toFixed(2), h: +h.toFixed(2) };
  }
  return null;
}

/** A box (CSS px) in clip pixels under a crop. */
export function toClip(box, crop) {
  const k = CLIP.width / crop.w;
  return { x: (box.x - crop.x) * k, y: (box.y - crop.y) * k, w: box.w * k, h: box.h * k };
}

/** The visual of one output frame: punch scale, rotation, whip slide and blur, flash, ring (pure). */
function beatState(t, beats, fps = CLIP.fps) {
  const B = CLIP.beats;
  const s = { scale: 1, rot: 0, dx: 0, blur: 0, flash: 0, ring: null };
  for (const b of beats) {
    const k = Math.round((t - b.t) * fps); // frames since the beat
    const reveal = b.visual === 'flash' || b.visual === 'reveal';
    if (b.visual === 'punch' || b.visual === 'tap' || reveal) {
      const n = B.punch.frames, peak = b.punchScale ?? B.punch.scale;
      if (k >= 0 && k < n) { const amp = k < 2 ? [0.65, 1][k] : (1 - (k - 1) / (n - 1)) ** 1.5; s.scale *= 1 + (peak - 1) * amp; }
    }
    if (b.visual === 'flash' && k >= 0 && k < B.flash.frames) s.flash = Math.max(s.flash, B.flash.opacity * (k === 0 ? 1 : 0.45));
    if (b.visual === 'rotate') {
      const n = B.rotate.frames;
      if (k >= 0 && k < n) s.rot += (b.dir || 1) * B.rotate.deg * Math.sin(Math.PI * (k + 1) / (n + 1));
    }
    if (b.visual === 'whip') {
      const half = B.whip.frames / 2;
      if (k >= -half && k < 0) { const u = (k + half + 1) / half; s.dx = -0.38 * u * u; s.blur = B.whip.blurPx * u; }
      else if (k >= 0 && k < half) { const u = 1 - k / half; s.dx = 0.38 * u * u; s.blur = B.whip.blurPx * u; }
    }
    if (reveal && b.pop && k >= 0 && k < B.pop.frames) {
      const u = k / (B.pop.frames - 1);
      s.ring = { color: b.ringColor, u, from: B.pop.ringFrom, to: B.pop.ringTo, box: b.artBox };
    }
  }
  // A rotation needs a little more zoom so the corners stay filled.
  if (s.rot) { const r = Math.abs(s.rot) * Math.PI / 180; s.scale *= Math.cos(r) + ASPECT * Math.sin(r); }
  return s;
}

/** Calm profile: what each beat looks like instead (no flash, no rotation kick, no whip). */
export const CALM_VISUAL = { flash: 'reveal', rotate: 'tap', whip: 'cut' };
const visualOf = v => (CLIP.calm ? CALM_VISUAL[v] ?? v : v);
const isReveal = b => b.visual === 'flash' || b.visual === 'reveal';

/** The planned holds of a plan or a cut.json (pure): [{ a, b, label }] on the clip's clock, each a settled reveal held still on purpose. */
export const holdWindows = plan => plan.pieces.filter(p => p.hold).map(p => ({ a: +p.out0.toFixed(4), b: +p.out1.toFixed(4), label: p.label }));

/**
 * Plan the clip (brief 087). Pure (no ffmpeg, no browser), so it can be tested.
 * Returns { pieces, total, endCardFrom, frames: [{ src, crop, ...beatState }], beats, cues,
 *           reveals: [{ t, share, box, rarity, isNew, pop }], pops, flashes, maxSpeed }.
 * Times on the clip's own clock unless they say capture clock.
 */
export function planClip(cap, { fps = CLIP.fps } = {}) {
  const frames = cap.frames;
  if (!frames?.length) throw new Error('capture has no frames');
  const recipe = recipeFor(cap);
  // 1. Pieces end to end, each with its crop.
  let out = 0;
  const pieces = recipe.pieces.map(p => {
    const q = { ...p, out0: out, crop: cropFor(p) };
    out += (p.b - p.a) / p.speed;
    q.out1 = out;
    return q;
  });
  const body = Math.round(out * fps) / fps;
  const total = Math.round((body + CLIP.endCardSec) * fps) / fps;
  const endCardFrom = +(total - CLIP.endCardSec).toFixed(4);
  const toOut = t => {
    for (const p of pieces) if (t >= p.a - 1e-6 && t <= p.b + 1e-6) return p.out0 + (t - p.a) / p.speed;
    return null;
  };
  const pieceAtOut = t => pieces.find(p => t >= p.out0 - 1e-9 && t < p.out1) ?? pieces[pieces.length - 1];

  // 2. Beats on the clip's clock: the recipe's (dropped if their footage was cut), a whip at
  //    every change of group, and the end card.
  const beats = [];
  const cues = [];
  for (const b of recipe.beats) {
    const t = toOut(b.t);
    if (t === null || t >= endCardFrom - 0.05) continue;
    if (b.riser) { cues.push({ t: +Math.max(0, t - RISER_SEC).toFixed(3), sfx: 'riser', gain: t - RISER_SEC < 0 ? 0 : 0.8 }); continue; }
    const p = pieceAtOut(Math.min(t + 1e-4, body - 1e-4));
    const beat = { ...b, t: +t.toFixed(4), visual: visualOf(b.visual) };
    if (b.visual === 'flash') {
      beat.punchScale = CLIP.calm ? CLIP.beats.punch.scale : { big: CLIP.beats.punch.scale, small: 1.1, none: 1.06 }[b.level] ?? 1.06;
      beat.artBox = p.art ? toClip(p.art, p.crop) : null;
      beat.ringColor = b.pop ? (b.pop.kind === 'new' ? '#FFD23F' : CLIP.rarity.colors[b.rarity] || '#FFD23F') : null;
    }
    beats.push(beat);
  }
  for (let i = 1; i < pieces.length; i++) {
    // (not where the footage already has a whip, such as a Dex page turn, within 0.1 s)
    if (pieces[i].group !== pieces[i - 1].group && !beats.some(b => (b.visual === 'whip' || b.visual === 'cut') && Math.abs(b.t - pieces[i].out0) < 0.1)) beats.push({ t: +pieces[i].out0.toFixed(4), visual: visualOf('whip'), sfx: [['whoosh', CLIP.calm ? 0.5 : 0.9]] });
  }
  beats.push({ t: endCardFrom, visual: 'endcard', sfx: [['chime', 1]] });
  beats.sort((x, y) => x.t - y.t);
  for (const b of beats) for (const [sfx, gain] of b.sfx) if (gain > 0) cues.push({ t: +b.t.toFixed(3), sfx, gain });
  cues.sort((x, y) => x.t - y.t);

  // 3. Every output frame: the source frame, the crop and the beat state. The end card sits on the last gameplay frame.
  const outFrames = [];
  const nBody = Math.round(body * fps), nAll = Math.round(total * fps);
  for (let i = 0; i < nAll; i++) {
    const t = Math.min(i, nBody - 1) / fps;
    const p = pieceAtOut(t + 1e-6);
    // (a hold past its footage stays on the last real frame: srcMax)
    const tc = Math.max(p.srcMin ?? -Infinity, Math.min(p.srcMax ?? Infinity, p.a + (t - p.out0) * p.speed));
    const st = i < nBody ? beatState(i / fps, beats, fps) : { scale: 1, rot: 0, dx: 0, blur: 0, flash: 0, ring: null };
    const si = frameAt(frames, tc + 1e-6); // (a stepped capture's frames sit exactly on the 1/60 s grid: never fall a hair short of one)
    if (p.push && i < nBody) st.scale *= 1 + p.push * (t - p.out0) / (p.out1 - p.out0); // a slow push in
    const u = p.viewTo ? (t - p.out0) / (p.out1 - p.out0) : 0, A = p.view, Z = p.viewTo;   // a slow, even camera move
    const crop = p.viewTo ? { x: A.x + (Z.x - A.x) * u, y: A.y + (Z.y - A.y) * u, w: A.w + (Z.w - A.w) * u, h: A.h + (Z.h - A.h) * u } : p.crop;
    outFrames.push({ src: frames[si].f, srcT: frames[si].t, crop, ...(p.maskFrom ? { maskFrom: p.maskFrom } : {}), ...(p.tiles ? { tiles: p.tiles, backdrop: p.anchor } : {}), ...st, pushed: p.push ?? 0, art: p.clipArt ?? (p.art ? toClip(p.art, p.crop) : null), revealed: null, ...(p.popIn ? { popIn: p.group } : {}), piece: p.label });
  }

  // 4. Reveals: when each picture is on screen and how wide it is in the clip.
  const reveals = recipe.reveals.map(r => {
    const t = toOut(r.t);
    if (t === null) return null;
    const p = pieceAtOut(t + 1e-4);
    const box = r.clipBox ?? toClip(r.box, p.crop);
    return { t: +t.toFixed(3), share: +(box.w / CLIP.width).toFixed(3), box, rarity: r.rarity, isNew: r.isNew, name: r.name, label: r.label, ...(r.opener ? { opener: true } : {}), pop: r.opener ? null : popFor(r), settledAt: r.settledAt,
      text: r.ui.text.map(b => toClip(b, p.crop)), buttons: r.ui.buttons.map(b => toClip(b, p.crop)) };
  }).filter(Boolean);
  // The picture counts as on screen from its reveal to the end of its group.
  for (const r of reveals) {
    const groupEnd = Math.max(...pieces.filter(p => p.group === r.label).map(p => p.out1));
    for (let i = 0; i < outFrames.length; i++) if (i / fps >= r.t - 1e-6 && i / fps < Math.min(groupEnd, endCardFrom)) outFrames[i].revealed = r.label;
  }
  // Brief 098: how long each creature is sharp: the longest run of frames with its settled picture and no kick, blur or flash.
  for (const r of reveals) {
    let n = 0, best = 0;
    for (const f of outFrames.slice(0, Math.round(endCardFrom * fps))) {
      const still = f.revealed === r.label && f.srcT >= r.settledAt - 1e-6 && Math.abs(f.scale - 1) <= f.pushed + 1e-3 && !f.rot && !f.dx && !f.blur && !f.flash;
      n = still ? n + 1 : 0; best = Math.max(best, n);
    }
    r.sharpSec = +(best / fps).toFixed(3);
    r.holdSec = +(outFrames.filter((f, i) => f.revealed === r.label && i / fps < endCardFrom).length / fps).toFixed(3);
  }
  // Frame 0's subject (brief 098): the egg, the two parents, or the opening Dex card.
  const p0 = pieces[0], egg = p0.egg ? toClip(p0.egg, p0.crop) : null;
  const frame0 = recipe.frame0 ? { share: reveals[0]?.share, ...recipe.frame0, share: +(recipe.frame0.share ?? reveals[0]?.share).toFixed(3) }
    : recipe.scenes ? { what: 'a creature card', share: reveals[0]?.share ?? 0, boxes: p0.tiles.map(x => x.to) }
    : p0.tiles?.length === 1 ? { what: 'the first parent', share: +(CONFIG.fusion.artCss * p0.tiles[0].to.w / p0.tiles[0].from.w / CLIP.width).toFixed(3), boxes: p0.tiles.map(x => x.to) }
    : p0.tiles
    ? { what: 'two parents', share: +(CONFIG.fusion.artCss * p0.tiles[0].to.w / p0.tiles[0].from.w / CLIP.width).toFixed(3), pairShare: +((Math.max(...p0.tiles.map(x => x.to.x + x.to.w)) - Math.min(...p0.tiles.map(x => x.to.x))) / CLIP.width).toFixed(3), boxes: p0.tiles.map(x => x.to) }
    : egg ? { what: 'egg', share: +(egg.w / CLIP.width).toFixed(3), boxes: [egg] }
      : { what: 'species card', share: reveals[0]?.share ?? 0, cardShare: reveals[0]?.share ?? 0, settledAt: reveals[0]?.settledAt, boxes: [reveals[0]?.box] };
  // A pop stays at most beats.pop.textSec, and never past its own creature (the next cut).
  const pops = beats.filter(b => isReveal(b) && b.pop).map(b => {
    const p = pieceAtOut(b.t + 1e-4);
    const groupEnd = Math.max(...pieces.filter(q => q.group === p.group).map(q => q.out1));
    return { t: b.t, until: +Math.min(b.t + CLIP.beats.pop.textSec, groupEnd, endCardFrom).toFixed(4), kind: b.pop.kind, isNew: b.pop.isNew, label: p.group };
  });
  const flashes = beats.filter(b => b.visual === 'flash').map(b => b.t);
  const plan = {
    moment: cap.moment, fps, pieces, body, total, endCardFrom, frames: outFrames, beats, cues, reveals, pops, flashes, frame0, panels: recipe.panels ?? [], limits: { firstRevealBySec: CLIP.firstRevealBySec, holdBeforeEndMaxSec: CLIP.holdBeforeEndMaxSec, ...recipe.limits },
    maxSpeed: Math.max(...pieces.map(p => p.speed)),
    holdBeforeEnd: reveals.length ? +(endCardFrom - reveals[reveals.length - 1].t).toFixed(3) : null,
  };
  plan.holds = holdWindows(plan);
  // Repeated source pictures (same hash as the one before) the clip shows, in play and in its planned holds.
  plan.sourceRepeats = sourceRepeats(frames, outFrames.map((f, i) => ({ src: f.src, kind: kindAt(i / fps, plan.holds, endCardFrom) })));
  return plan;
}

/** Two-pass loudness normalisation settings for ffmpeg's loudnorm (pass 1 measures); the limiter catches a peak it lets through. */
export function loudnormFilter(wav) {
  const { lufs, truePeakDb } = CLIP.audio;
  const base = `loudnorm=I=${lufs}:TP=${truePeakDb}:LRA=11`;
  const r = run('ffmpeg', ['-hide_banner', '-nostats', '-i', wav, '-af', `${base}:print_format=json`, '-f', 'null', '-']);
  const m = /\{[\s\S]*?\}/.exec(r.stderr.slice(r.stderr.lastIndexOf('[Parsed_loudnorm')));
  if (!r.ok || !m) throw new Error(`loudnorm measure failed on ${wav}:\n${r.stderr.trim().slice(-600)}`);
  const j = JSON.parse(m[0]);
  return `${base}:measured_I=${j.input_i}:measured_TP=${j.input_tp}:measured_LRA=${j.input_lra}:measured_thresh=${j.input_thresh}:offset=${j.target_offset}:linear=true,alimiter=limit=0.75:level=0:latency=1,aresample=${CLIP.audio.sampleRate}`;
}

/** The plan as written to cut.json (no per-frame list, which is long). */
export const planSummary = plan => ({ ...plan, frames: plan.frames.length, pieces: plan.pieces.map(({ anchor, art, egg, tiles, ...p }) => p) });

/**
 * Cut rawDir (frames/ + capture.json) into outFile: plan, draw the frames (render.mjs, in
 * the given browser), mix the sounds, encode. Returns the plan.
 */
export async function cutMaster(rawDir, outFile, browser, cap = null) {
  const { renderFrames } = await import('./render.mjs');
  cap = settleCapture(rawDir, cap);
  const plan = planClip(cap);
  const outDir = join(rawDir, 'out');
  rmSync(outDir, { recursive: true, force: true }); // drawn frames are a by-product of this cut, redrawn every time
  mkdirSync(outDir, { recursive: true });
  await renderFrames(browser, join(rawDir, 'frames'), plan.frames, outDir);
  const wav = join(rawDir, 'sfx-mix.wav');
  writeWav(wav, mixCues(plan.cues, plan.total, CLIP.audio.sampleRate), CLIP.audio.sampleRate);
  writeFileSync(join(rawDir, 'cut.json'), JSON.stringify(planSummary(plan), null, 1));
  const r = run('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error',
    '-framerate', String(CLIP.fps), '-i', join(outDir, `%05d.${CLIP.drawnFrames}`),
    '-i', wav,
    '-vf', `scale=${CLIP.width}:${CLIP.height}:in_range=pc:out_range=tv,setsar=1,format=yuv420p`,
    '-af', loudnormFilter(wav),
    '-map', '0:v:0', '-map', '1:a:0', '-t', plan.total.toFixed(3),
    ...CLIP.encode, outFile]);
  if (!r.ok) throw new Error(`ffmpeg cut failed for ${rawDir}:\n${r.stderr.trim()}`);
  if (readdirSync(outDir).length !== plan.frames.length) throw new Error(`${rawDir}: drew ${readdirSync(outDir).length} frames, planned ${plan.frames.length}`);
  return plan;
}

if (isMain(import.meta.url)) {
  const a = args();
  if (!a.raw || !a.out) { console.log('usage: node tools/clips/cut.mjs --raw <id>/raw --out <id>/_master-no-text.mp4'); process.exit(1); }
  const { playwright } = await import('./lib.mjs');
  const browser = await playwright().chromium.launch();
  try {
    const plan = await cutMaster(a.raw, a.out, browser);
    console.log(`${a.out}: ${plan.total.toFixed(2)} s (${plan.pieces.length} pieces, ${plan.beats.length} beats, end card from ${plan.endCardFrom.toFixed(2)} s)`);
  } finally { await browser.close(); }
}
