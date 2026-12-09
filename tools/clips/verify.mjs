// ============================================================================
// tools/clips/verify.mjs: self-check of a week's clips (briefs 060, 063, 066).
//
//   node tools/clips/verify.mjs --week 2026-W50
//
// Every master and language file must be 1080×1920, 30 fps, h264, yuv420p, with
// the length from config.json (8-12 s, brief 063) and an audio track at about -14 LUFS
// that does not clip (true peak at or under the ceiling); every clip must have all 5
// language files. In each language file (brief 066): the logo on screen at 0.5 s and just
// before its fade-out (1.8 s) and gone after it (2.4 s); the pill not yet there just before
// pillFromSec (2.2 s) and on screen mid-clip; the watermark on screen mid-clip; the end
// card's logo and pill in the last second. "On screen" is measured against the text-free
// master (_master-no-text.mp4) in the overlay's own box (_overlays/boxes.json): PSNR under
// 30 dB there means the overlay is drawn, over 38 dB means it is not.
// Any failure exits non-zero.
// ============================================================================

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CLIP, ROOT, args, probe, run, isMain } from './lib.mjs';
import { endCardFrom } from './burn.mjs';

/** Problems with one file's probe ([] when it passes). */
export function checkProbe(p) {
  const bad = [];
  if (p.width !== CLIP.width || p.height !== CLIP.height) bad.push(`size ${p.width}×${p.height}`);
  if (Math.abs(p.fps - CLIP.fps) > 0.01) bad.push(`${p.fps.toFixed(2)} fps`);
  if (p.codec !== 'h264') bad.push(`codec ${p.codec}`);
  if (p.pixFmt !== 'yuv420p') bad.push(`pixel format ${p.pixFmt}`);
  if (!(p.duration >= CLIP.minSec - 0.05 && p.duration <= CLIP.maxSec + 0.05)) bad.push(`${p.duration.toFixed(2)} s long`);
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
export function psnrAt(fileA, fileB, t, box) {
  const even = v => Math.max(2, v - (v % 2));
  const crop = `crop=${even(box.w)}:${even(box.h)}:${box.x}:${box.y}`;
  const r = run('ffmpeg', ['-hide_banner', '-nostats', '-ss', t.toFixed(3), '-i', fileA, '-ss', t.toFixed(3), '-i', fileB,
    '-filter_complex', `[0:v]${crop}[a];[1:v]${crop}[b];[a][b]psnr`, '-frames:v', '1', '-f', 'null', '-']);
  const m = /average:(inf|[\d.]+)/.exec(r.stderr);
  if (!r.ok || !m) throw new Error(`psnr failed on ${fileA} at ${t}s`);
  return m[1] === 'inf' ? Infinity : Number(m[1]);
}

/**
 * The logo's box without the band the watermark shares with it, so "logo gone" is not
 * fooled by the watermark that replaces it (brief 066).
 */
export function logoOnlyBox(logo, wm) {
  const top = Math.max(logo.y, wm.y + wm.h + 8);
  return { x: logo.x, y: top, w: logo.w, h: logo.y + logo.h - top };
}

/** The overlay probes for one language file: [name, time, box, wantDrawn] (pure, so selftest can check them). */
export function overlayProbes(duration, boxes) {
  const L = CLIP.logo, endFrom = endCardFrom(duration);
  const s = t => `${t.toFixed(1)} s`;
  const logoSeen = [0.5, L.fadeOutFromSec - 0.1], logoGone = L.goneBySec + 0.2, pillNotYet = CLIP.pillFromSec - 0.1;
  return [
    ...logoSeen.map(t => [`logo at ${s(t)}`, t, boxes.logo, true]),
    [`logo gone at ${s(logoGone)}`, logoGone, logoOnlyBox(boxes.logo, boxes.watermark), false],
    [`pill not yet at ${s(pillNotYet)}`, pillNotYet, boxes.pill, false],
    ['pill mid-clip', (CLIP.pillFromSec + endFrom) / 2, boxes.pill, true],
    ['watermark mid-clip', (L.goneBySec + endFrom) / 2, boxes.watermark, true],
    ['end card logo in the last second', duration - 0.4, boxes.endLogo, true],
    ['end card pill in the last second', duration - 0.4, boxes.endBio, true],
  ];
}

/** Overlay checks for one language file against its master: [] when the logo, pill, watermark and end card are where they belong. */
export function checkOverlays(file, master, duration, boxes) {
  const bad = [];
  const DRAWN = 30, CLEAN = 38;
  const probes = overlayProbes(duration, boxes).map(([name, t, box, drawn]) => [name, t, box, drawn ? p => p < DRAWN : p => p > CLEAN]);
  for (const [name, t, box, ok] of probes) {
    let p;
    try { p = psnrAt(file, master, t, box); } catch (e) { bad.push(e.message); continue; }
    if (!ok(p)) bad.push(`${name}: PSNR ${p === Infinity ? 'inf' : p.toFixed(1)} dB`);
  }
  return bad;
}

/** Check a week folder. Returns { ok, lines[] }. */
export function verifyWeek(weekDir) {
  const lines = [];
  let ok = true;
  const mf = join(weekDir, 'manifest.json');
  if (!existsSync(mf)) return { ok: false, lines: [`no manifest.json in ${weekDir}`] };
  const manifest = JSON.parse(readFileSync(mf, 'utf8'));
  if (!manifest.clips?.length) return { ok: false, lines: ['manifest.json lists no clips'] };
  const bf = join(weekDir, '_overlays', 'boxes.json');
  if (!existsSync(bf)) return { ok: false, lines: [`no _overlays/boxes.json in ${weekDir}`] };
  const boxes = JSON.parse(readFileSync(bf, 'utf8'));
  for (const clip of manifest.clips) {
    const master = join(weekDir, clip.id, CLIP.masterName);
    const files = [[null, master], ...CLIP.langs.map(l => [l, join(weekDir, clip.id, `${clip.id}_${l}.mp4`)])];
    for (const [lang, f] of files) {
      if (!existsSync(f)) { ok = false; lines.push(`FAIL ${f}: missing`); continue; }
      let bad, p = null, loud = null;
      try {
        p = probe(f);
        bad = checkProbe(p);
        if (p.hasAudio) { loud = loudness(f); bad.push(...checkLoudness(loud)); }
        if (lang && existsSync(master)) bad.push(...checkOverlays(f, master, p.duration, boxes[lang]));
      } catch (e) { bad = [e.message]; }
      const info = p ? ` (${p.duration.toFixed(2)} s${loud ? `, ${loud.lufs.toFixed(1)} LUFS, peak ${loud.truePeak.toFixed(1)} dBTP` : ''})` : '';
      if (bad.length) { ok = false; lines.push(`FAIL ${f}${info}: ${bad.join(', ')}`); }
      else lines.push(`ok   ${f}${info}`);
    }
    if (!existsSync(join(weekDir, clip.id, 'cover.jpg'))) { ok = false; lines.push(`FAIL ${clip.id}: no cover.jpg`); }
  }
  for (const f of ['handoff.md', 'sheet.jpg']) if (!existsSync(join(weekDir, f))) { ok = false; lines.push(`FAIL ${f}: missing`); }
  return { ok, lines };
}

if (isMain(import.meta.url)) {
  const a = args();
  if (!a.week) { console.log('usage: node tools/clips/verify.mjs --week 2026-W50'); process.exit(1); }
  const { ok, lines } = verifyWeek(join(ROOT, 'output', 'clips', a.week));
  lines.forEach(l => console.log(l));
  console.log(ok ? 'SELF-CHECK: OK' : 'SELF-CHECK: FAIL');
  process.exit(ok ? 0 : 1);
}
