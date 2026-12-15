// ============================================================================
// tools/clips/verify.mjs: self-check of a week's clips (briefs 060, 063, 066, 087, 098).
//
//   node tools/clips/verify.mjs --week 2026-W51
//
// Every master and language file: 1080×1920, 30 fps, h264, yuv420p, 7-10 s (config.json),
// audio at about -14 LUFS and not clipping; all 5 languages present.
// Brief 087, from the clip's plan (planClip on raw/capture.json, the same pure plan the cut
// drew, checked against raw/cut.json):
//   - the first reveal on screen at or before firstRevealBySec (1.5 s);
//   - the creature picture at least zoom.minShare (55%) of the frame width at each reveal;
//   - the pill never overlaps the creature picture (every frame the picture is on screen
//     while the pill is, punch, kick and whip included);
//   - a beat (a visual change with its own sound) in each beats.windows window, and no gap
//     over beats.maxGapSec; flashes at most beats.flash.maxPerSec in any second, counted on
//     the clip's own clock (after the speed-up); no piece faster than speed.max (1.3x);
//   - no hold over holdBeforeEndMaxSec between the last reveal and the end card.
// From the pictures, per language (PSNR against the text-free master, inside the overlay's
// own box from _overlays/boxes.json: under 30 dB drawn, over 38 dB not drawn):
//   - the hook line at 0.3 s and 2.0 s; no title logo in the first 1.5 s (the end card's
//     logo box, below the hook band, clean at 0.5 s and 1.2 s);
//   - the pill mid-clip; the end card's logo and "link in bio" in the last second.
// Brief 098: every reveal sharp and settled for reveal.minSharpSec (the last minSharpLastSec), from
//   the plan and from the master's own pixels; the pop over no game text and the pill over no game
//   button (frame by frame); frame 0 a sharp creature or egg at least frame0.minShare wide; no fusion
//   frame with the stat panel or the progress bar; each hook line fits its box at full size and differs
//   from the clip before (the Dex line has no pool and may shrink); the manifest's music track found
//   under every language file, at its level (or the missing-tracks flag set).
// Brief 100: no egg-tap frame shows the game's odds, price or unlock lines, headings or counters (the
//   no-show boxes in capture.json); a capture from before brief 100 has none, and its line says so.
// Profile calm-hd (CLIP_PROFILE=calm-hd, config.json profiles): the same checks on the profile's own numbers
// (60 fps, 10-16 s, its beat windows, everything at 1x, no flash at all, EN only). smooth.mjs checks its smoothness.
// Any failure exits non-zero.
// ============================================================================

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CLIP, ROOT, args, probe, run, isMain } from './lib.mjs';
import { endCardFrom, popKind, popShift } from './burn.mjs';
import { POP_STEPS } from './overlays.mjs';
import { identifyMusic, listMusic } from './music.mjs';
import { planClip } from './cut.mjs';

/** Problems with one file's probe ([] when it passes). */
export function checkProbe(p) {
  const bad = [];
  if (p.width !== CLIP.width || p.height !== CLIP.height) bad.push(`size ${p.width}×${p.height}`);
  if (Math.abs(p.fps - CLIP.fps) > 0.01) bad.push(`${p.fps.toFixed(2)} fps`);
  if (p.codec !== 'h264') bad.push(`codec ${p.codec}`);
  if (p.pixFmt !== 'yuv420p') bad.push(`pixel format ${p.pixFmt}`);
  if (!(p.duration >= CLIP.minSec - 0.05 && p.duration <= CLIP.maxSec + 0.05)) bad.push(`${p.duration.toFixed(2)} s long (want ${CLIP.minSec}-${CLIP.maxSec})`);
  if (!p.hasAudio) bad.push('no audio stream');
  return bad;
}

/** Integrated loudness (LUFS) and true peak (dBTP) of a file's audio, from ffmpeg's ebur128. */
export function loudness(file) {
  const r = run('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-map', '0:a:0', '-af', 'ebur128=peak=true', '-f', 'null', '-']);
  const sum = r.stderr.slice(r.stderr.lastIndexOf('Summary:'));
  const i = /I:\s*(-?[\d.]+|-inf)\s*LUFS/.exec(sum), tp = /Peak:\s*(-?[\d.]+|-inf)\s*dBFS/.exec(sum);
  if (!r.ok || !i || !tp) throw new Error(`loudness measure failed on ${file}`);
  const num = x => (x === '-inf' ? -Infinity : Number(x));
  return { lufs: num(i[1]), truePeak: num(tp[1]) };
}

/** Problems with a loudness reading ([] when it passes). */
export function checkLoudness({ lufs, truePeak }) {
  const bad = [];
  const { lufs: target, lufsTolerance, truePeakDb } = CLIP.audio;
  if (!(Math.abs(lufs - target) <= lufsTolerance)) bad.push(`loudness ${lufs.toFixed(1)} LUFS (want ${target} ± ${lufsTolerance})`);
  if (!(truePeak <= truePeakDb + 0.5)) bad.push(`true peak ${truePeak.toFixed(1)} dBTP (clipping risk, ceiling ${truePeakDb})`);
  return bad;
}

/** PSNR (dB) between two files at time t, inside box { x, y, w, h }. Infinity when identical. */
export function psnrAt(fileA, fileB, t, box, tB = t) {
  const even = v => Math.max(2, Math.floor(v) - (Math.floor(v) % 2));
  const crop = `crop=${even(box.w)}:${even(box.h)}:${Math.max(0, Math.floor(box.x))}:${Math.max(0, Math.floor(box.y))}`;
  const r = run('ffmpeg', ['-hide_banner', '-nostats', '-ss', t.toFixed(3), '-i', fileA, '-ss', tB.toFixed(3), '-i', fileB,
    '-filter_complex', `[0:v]trim=end_frame=1,${crop}[a];[1:v]trim=end_frame=1,${crop}[b];[a][b]psnr`, '-frames:v', '1', '-f', 'null', '-']);
  const m = /average:(inf|[\d.]+)/.exec(r.stderr);
  if (!r.ok || !m) throw new Error(`psnr failed on ${fileA} at ${t}s`);
  return m[1] === 'inf' ? Infinity : Number(m[1]);
}

const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** A box after a frame's punch scale, rotation (its bounding box) and whip slide, about the frame centre. */
export function boxUnder(box, f) {
  const W = CLIP.width, H = CLIP.height, r = Math.abs(f.rot || 0) * Math.PI / 180;
  const cx = W / 2 + (box.x + box.w / 2 - W / 2) * f.scale + (f.dx || 0) * W, cy = H / 2 + (box.y + box.h / 2 - H / 2) * f.scale;
  const w0 = box.w * f.scale, h0 = box.h * f.scale;
  const w = w0 * Math.cos(r) + h0 * Math.sin(r), h = w0 * Math.sin(r) + h0 * Math.cos(r);
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}

/**
 * The plan-level checks of brief 087 for one clip ([] when it passes). Pure: plan from planClip,
 * boxes: one language's overlay boxes (pill, pop_*; clip px).
 */
export function checkPlan(plan, boxes, hookKey = null) {
  const bad = [], pill = boxes.pill;
  const B = CLIP.beats, fps = CLIP.fps;
  if (!(plan.total >= CLIP.minSec - 1e-6 && plan.total <= CLIP.maxSec + 1e-6)) bad.push(`planned ${plan.total.toFixed(2)} s`);
  if (!plan.reveals.length) bad.push('no reveal');
  else if (plan.reveals[0].t > (plan.limits?.firstRevealBySec ?? CLIP.firstRevealBySec) + 1e-6) bad.push(`first reveal at ${plan.reveals[0].t.toFixed(2)} s (want ≤ ${plan.limits?.firstRevealBySec ?? CLIP.firstRevealBySec} s)`);
  for (const r of plan.reveals) if (r.share < CLIP.zoom.minShare) bad.push(`${r.label}: creature ${(r.share * 100).toFixed(0)}% of the width at its reveal (want ≥ ${CLIP.zoom.minShare * 100}%)`);
  // The pill against the creature picture, frame by frame.
  let hits = 0;
  plan.frames.forEach((f, i) => {
    const t = i / fps;
    if (!f.revealed || !f.art || t < CLIP.pillFromSec || t >= plan.endCardFrom) return;
    if (overlap(boxUnder(f.art, f), pill)) hits++;
  });
  plan.frames.forEach((f, i) => { if (f.tiles && i / fps >= CLIP.pillFromSec && !f.dx && f.tiles.some(x => overlap(boxUnder(x.to, f), pill))) hits++; });
  if (hits) bad.push(`the pill overlaps the creature on ${hits} frame(s)`);
  // Brief 098: every reveal sharp and settled long enough (the last one longer).
  plan.reveals.forEach((r, i) => {
    const want = i === plan.reveals.length - 1 ? CLIP.reveal.minSharpLastSec : CLIP.reveal.minSharpSec;
    if (!(r.sharpSec >= want - 1e-3)) bad.push(`${r.label}: sharp for ${(r.sharpSec ?? 0).toFixed(2)} s (want ≥ ${want} s)`);
  });
  // The pill never over the game's own buttons, the pop never over the game's own text, frame by frame.
  const pillHits = new Set(), popHits = new Set();
  plan.frames.forEach((f, i) => {
    const t = i / fps, r = f.revealed && plan.reveals.find(x => x.label === f.revealed);
    if (!r || t >= plan.endCardFrom) return;
    if (t >= CLIP.pillFromSec && r.buttons.some(b => overlap(boxUnder(b, f), pill))) pillHits.add(r.label);
    const p = plan.pops.find(x => x.label === r.label && t >= x.t - 1e-6 && t < x.until);
    if (!p) return;
    const box = boxes[popKind(p, Math.min(POP_STEPS.length - 1, Math.round((t - p.t) * fps)))];
    if (r.text.some(b => overlap(boxUnder(b, f), { ...box, y: box.y + popShift(plan.moment) }))) popHits.add(r.label);
  });
  for (const l of pillHits) bad.push(`${l}: the pill overlaps a game button`);
  for (const l of popHits) bad.push(`${l}: the pop overlaps the game's text`);
  // The hook line never over the game's own text on a reveal (punches aside: a frame or two, under the flash).
  const hook = hookKey && boxes[`hook_${hookKey.replace('.', '_')}`];
  if (hook && plan.moment !== 'dex') { // (a Dex hook's band is solid: it hides the page's heading)
    const hits = new Set();
    plan.frames.forEach((f, i) => {
      // (calm profile: the reveal's pop-in is on screen before it settles, with the same text around it)
      const r = i / fps < CLIP.hook.holdSec && (f.revealed || f.popIn) && f.scale === 1 && plan.reveals.find(x => x.label === (f.revealed || f.popIn));
      if (r && r.text.some(b => overlap(boxUnder(b, f), hook))) hits.add(r.label);
    });
    for (const l of hits) bad.push(`${l}: the hook line overlaps the game's text`);
  }
  // Brief 100: an egg being tapped never shares the frame with the game's odds, price or unlock lines, headings or
  // counters (boxes recorded with the capture, CSS px). The crop is the widest a frame shows: punches and kicks only
  // zoom in, a whip slides over plain colour. Reveals keep their own framing and are not checked here.
  for (const p of plan.pieces) {
    if (!p.noShow) continue;
    const frames = plan.frames.filter(f => f.piece === p.label);
    const seen = p.noShow.filter(b => frames.some(f => overlap(f.crop, b)));
    if (seen.length) bad.push(`${p.label}: the game's text is in the egg frames (${[...new Set(seen.map(b => b.what))].slice(0, 4).map(w => `"${w}"`).join(', ')})`);
    if (!(p.egg.w / p.crop.w >= CLIP.zoom.egg.minShare)) bad.push(`${p.label}: the egg is ${Math.round(p.egg.w / p.crop.w * 100)}% of the width (want ≥ ${CLIP.zoom.egg.minShare * 100}%)`);
  }
  // Frame 0: a sharp creature or egg, big.
  const f0 = plan.frames[0], z = plan.frame0, F0 = CLIP.frame0, pct = v => `${(v * 100).toFixed(0)}%`;
  if (f0.blur || f0.dx || f0.flash) bad.push('frame 0 is blurred or flashed');
  if (z.settledAt && f0.srcT < z.settledAt - 1e-6) bad.push('frame 0: the creature has not settled');
  if (!(z.share >= F0.minShare)) bad.push(`frame 0: ${z.what} ${pct(z.share)} of the width (want ≥ ${pct(F0.minShare)})`);
  if (z.pairShare !== undefined && !(z.pairShare >= F0.pairShare)) bad.push(`frame 0: the pair fills ${pct(z.pairShare)} of the width`);
  if (z.cardShare !== undefined && !(z.cardShare >= F0.cardShare)) bad.push(`frame 0: the first card fills ${pct(z.cardShare)} of the width`);
  // No fusion frame shows the stat panel or the progress screen (source boxes, CSS px).
  if (plan.moment === 'fusion') {
    if (!['two parents', 'the first parent'].includes(z.what) || !plan.panels.length) bad.push('a fusion clip must open on its two parents');
    const shows = f => (f.tiles ? [f.backdrop, ...f.tiles.map(x => x.from)] : [f.crop]);
    const n = plan.frames.filter(f => shows(f).some(c => plan.panels.some(p => f.srcT >= p.a && f.srcT < p.b && overlap(c, p.box)))).length;
    if (n) bad.push(`the stat panel or the progress bar is on screen on ${n} frame(s)`);
  }
  // Beats: each a visual change with a sound; in every window; no long gap.
  const beats = plan.beats;
  for (const b of beats) {
    if (!B.allowed.includes(b.visual)) bad.push(`beat at ${b.t.toFixed(2)} s: visual "${b.visual}" not allowed`);
    if (!b.sfx?.some(([, g]) => g > 0) || !plan.cues.some(c => Math.abs(c.t - b.t) < 0.002)) bad.push(`beat at ${b.t.toFixed(2)} s has no sound`);
  }
  for (const [a, z] of B.windows) {
    if (a >= plan.total) continue;
    if (!beats.some(b => b.t >= a - 1e-6 && b.t < Math.min(z, plan.total))) bad.push(`no beat in ${a}-${z} s`);
  }
  const ts = [0, ...beats.map(b => b.t), plan.total];
  for (let i = 1; i < ts.length; i++) if (ts[i] - ts[i - 1] > B.maxGapSec + 1e-6) bad.push(`${(ts[i] - ts[i - 1]).toFixed(2)} s without a beat from ${ts[i - 1].toFixed(2)} s`);
  // Flashes per second (sliding one-second window), on the clip's clock.
  for (const t of plan.flashes) {
    const n = plan.flashes.filter(u => u >= t && u < t + 1).length;
    if (n > B.flash.maxPerSec) { bad.push(`${n} flashes in the second from ${t.toFixed(2)} s (max ${B.flash.maxPerSec})`); break; }
  }
  if (plan.maxSpeed > CLIP.speed.max + 1e-9) bad.push(`a piece plays at ${plan.maxSpeed}x (max ${CLIP.speed.max}x)`);
  if (plan.holdBeforeEnd !== null && plan.holdBeforeEnd > (plan.limits?.holdBeforeEndMaxSec ?? CLIP.holdBeforeEndMaxSec) + 1e-6) bad.push(`held ${plan.holdBeforeEnd.toFixed(2)} s on the last reveal before the end card (max ${plan.limits?.holdBeforeEndMaxSec ?? CLIP.holdBeforeEndMaxSec} s)`);
  return bad;
}

/** The overlay probes for one language file: [name, time, box, wantDrawn] (pure, so selftest can check them). */
export function overlayProbes(duration, boxes, hookKey) {
  const endFrom = endCardFrom(duration);
  const hook = boxes[`hook_${hookKey.replace('.', '_')}`];
  const logo = boxes.endLogo;
  // Below the hook band and under where a pop could be: only the end card's logo could draw here early.
  const top = Math.max(logo.y, CLIP.pop.top.hatch + 190), bottom = logo.y + logo.h;
  const logoEarly = { x: logo.x, y: top, w: logo.w, h: Math.max(2, bottom - top) };
  return [
    ['hook line at 0.3 s', 0.3, hook, true],
    ['hook line at 2.0 s', Math.min(2.0, CLIP.hook.holdSec - CLIP.hook.fadeOutSec - 0.05), hook, true],
    ['no title logo at 0.5 s', 0.5, logoEarly, false],
    ['no title logo at 1.2 s', 1.2, logoEarly, false],
    ['pill mid-clip', (CLIP.pillFromSec + endFrom) / 2, boxes.pill, true],
    ['end card logo in the last second', duration - 0.4, boxes.endLogo, true],
    ['end card "link in bio" in the last second', duration - 0.4, boxes.endBio, true],
  ];
}

/** Overlay checks for one language file against its master. */
export function checkOverlays(file, master, duration, boxes, hookKey) {
  const bad = [];
  const DRAWN = 30, CLEAN = 38;
  for (const [name, t, box, drawn] of overlayProbes(duration, boxes, hookKey)) {
    let p;
    try { p = psnrAt(file, master, t, box); } catch (e) { bad.push(e.message); continue; }
    if (drawn ? !(p < DRAWN) : !(p > CLEAN)) bad.push(`${name}: PSNR ${p === Infinity ? 'inf' : p.toFixed(1)} dB`);
  }
  return bad;
}

/** Brief 098: the clip's own track is under this language file, at its planned level ([] when it passes). */
export function checkMusic(file, master, duration, clip, manifest, tracks) {
  if (!manifest.music?.tracks?.length) return manifest.music?.missing ? [] : ['no music, and the manifest does not say the tracks are missing'];
  if (!clip.music) return ['no music track in the manifest'];
  const found = identifyMusic(file, master, tracks, duration, clip.music.makeupDb)[0];
  if (!found || found.r < 0.7) return [`no music found (best match ${found?.letter} ${found?.r.toFixed(2)})`];
  if (found.letter !== clip.music.letter) return [`music is track ${found.letter}, the manifest says ${clip.music.letter}`];
  if (Math.abs(found.gainDb - clip.music.gainDb) > 1.5) return [`music at ${found.gainDb.toFixed(1)} dB, planned ${clip.music.gainDb} dB`];
  return [];
}

/**
 * Brief 098, from the picture: each creature really is settled while it is held. Two moments of the
 * master, at the start and the end of the sharp stretch, must match inside the picture.
 */
export function checkStill(master, plan) {
  const bad = [];
  for (const r of plan.reveals) {
    if (r.opener) continue; // (a card that is meant to move, or a slow push in)
    if (plan.moment === 'dex' && r === plan.reveals[0]) continue; // the opener pushes in slowly
    const idx = plan.frames.map((f, i) => (f.revealed === r.label && !f.blur && !f.flash && Math.abs(f.scale - 1) < 1e-3 && i < Math.round(plan.endCardFrom * CLIP.fps) ? i : -1)).filter(i => i >= 0);
    const a = idx[0] + Math.round(8 * CLIP.fps / 30), b = idx[idx.length - 1]; // (the rarity ring has faded 8 frames of 1/30 s on)
    const p = psnrAt(master, master, (a - 0.5) / CLIP.fps, r.box, (b - 0.5) / CLIP.fps);
    if (!(p > 30)) bad.push(`${r.label}: the held creature still changes (PSNR ${p.toFixed(1)} dB)`);
  }
  return bad;
}

/** Check a week folder. Returns { ok, lines[] }. */
export function verifyWeek(weekDir) {
  const lines = [];
  let ok = true;
  const fail = l => { ok = false; lines.push(l); };
  const mf = join(weekDir, 'manifest.json');
  if (!existsSync(mf)) return { ok: false, lines: [`no manifest.json in ${weekDir}`] };
  const manifest = JSON.parse(readFileSync(mf, 'utf8'));
  if (!manifest.clips?.length) return { ok: false, lines: ['manifest.json lists no clips'] };
  const bf = join(weekDir, '_overlays', 'boxes.json');
  if (!existsSync(bf)) return { ok: false, lines: [`no _overlays/boxes.json in ${weekDir}`] };
  const boxes = JSON.parse(readFileSync(bf, 'utf8'));
  const music = listMusic();
  manifest.clips.forEach((clip, i) => {
    if (i && clip.hookKey === manifest.clips[i - 1].hookKey) fail(`FAIL ${clip.id}: same hook line as the clip before it (${clip.hookKey})`);
    if (clip.hookKey === 'hatch.4' && clip.reveals.length !== 3) fail(`FAIL ${clip.id}: a "3 EGGS" line on ${clip.reveals.length} eggs`);
    if (!clip.hookKey.startsWith('dex')) for (const l of CLIP.langs) if (!boxes[l].hookFits?.[clip.hookKey]) fail(`FAIL ${clip.id} ${l}: hook line ${clip.hookKey} does not fit its box at ${CLIP.hook.fontPx} px`);
  });
  for (const clip of manifest.clips) {
    const dir = join(weekDir, clip.id);
    const master = join(dir, CLIP.masterName);
    // The plan, rebuilt from the capture (pure), and checked against what the cut wrote.
    try {
      const plan = planClip(JSON.parse(readFileSync(join(dir, 'raw', 'capture.json'), 'utf8')));
      const cut = JSON.parse(readFileSync(join(dir, 'raw', 'cut.json'), 'utf8'));
      const bad = [];
      if (Math.abs(cut.total - plan.total) > 1e-6 || cut.frames !== plan.frames.length) bad.push('raw/cut.json does not match the plan (cut again)');
      for (const lang of CLIP.langs) bad.push(...checkPlan(plan, boxes[lang], clip.hookKey).map(b => `${lang}: ${b}`));
      if (existsSync(master)) bad.push(...checkStill(master, plan));
      const uniq = [...new Set(bad.map(b => b.replace(/^[A-Z-]+: /, '')))];
      if (uniq.length) fail(`FAIL ${clip.id} plan: ${uniq.join('; ')}`);
      else lines.push(`ok   ${clip.id} plan: ${plan.total.toFixed(2)} s, first reveal ${plan.reveals[0].t.toFixed(2)} s, creature ${Math.round(Math.min(...plan.reveals.map(r => r.share)) * 100)}%+, sharp ${plan.reveals.map(r => r.sharpSec.toFixed(2)).join(' / ')} s, frame 0 ${plan.frame0.what} ${Math.round(plan.frame0.share * 100)}%, ${plan.beats.length} beats, ${plan.flashes.length} flashes, max ${plan.maxSpeed}x${plan.moment !== 'hatch' ? '' : plan.pieces.some(p => p.noShow) ? ', egg frames clear of game text' : ', egg frames NOT checked for game text (captured before brief 100)'}`);
    } catch (e) { fail(`FAIL ${clip.id} plan: ${e.message.split('\n')[0]}`); }
    const files = [[null, master], ...CLIP.langs.map(l => [l, join(dir, `${clip.id}_${l}.mp4`)])];
    for (const [lang, f] of files) {
      if (!existsSync(f)) { fail(`FAIL ${f}: missing`); continue; }
      let bad, p = null, loud = null;
      try {
        p = probe(f);
        bad = checkProbe(p);
        if (p.hasAudio) { loud = loudness(f); bad.push(...checkLoudness(loud)); }
        if (lang && existsSync(master)) bad.push(...checkOverlays(f, master, p.duration, boxes[lang], clip.hookKey), ...checkMusic(f, master, p.duration, clip, manifest, music.tracks));
      } catch (e) { bad = [e.message]; }
      const info = p ? ` (${p.duration.toFixed(2)} s${loud ? `, ${loud.lufs.toFixed(1)} LUFS, peak ${loud.truePeak.toFixed(1)} dBTP` : ''})` : '';
      if (bad.length) fail(`FAIL ${f}${info}: ${bad.join(', ')}`);
      else lines.push(`ok   ${f}${info}`);
    }
    if (!existsSync(join(dir, 'cover.jpg'))) fail(`FAIL ${clip.id}: no cover.jpg`);
  }
  for (const f of ['handoff.md', 'sheet.jpg']) if (!existsSync(join(weekDir, f))) fail(`FAIL ${f}: missing`);
  return { ok, lines };
}

if (isMain(import.meta.url)) {
  const a = args();
  if (!a.week) { console.log('usage: node tools/clips/verify.mjs --week 2026-W51'); process.exit(1); }
  const { ok, lines } = verifyWeek(join(ROOT, 'output', 'clips', a.week));
  lines.forEach(l => console.log(l));
  console.log(`checked ${lines.filter(l => /\.mp4/.test(l)).length} files`);
  console.log(ok ? 'SELF-CHECK: OK' : 'SELF-CHECK: FAIL');
  process.exit(ok ? 0 : 1);
}
