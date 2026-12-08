// ============================================================================
// tools/clips/verify.mjs: self-check of a week's clips (brief 060 step 8).
//
//   node tools/clips/verify.mjs --week 2026-W50
//
// Every master and language file must be 1080×1920, 30 fps, h264, yuv420p,
// 15-30 s long, with an audio stream; every clip must have all 5 language files.
// Any failure exits non-zero.
// ============================================================================

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CLIP, ROOT, args, probe, isMain } from './lib.mjs';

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

/** Check a week folder. Returns { ok, lines[] }. */
export function verifyWeek(weekDir) {
  const lines = [];
  let ok = true;
  const mf = join(weekDir, 'manifest.json');
  if (!existsSync(mf)) return { ok: false, lines: [`no manifest.json in ${weekDir}`] };
  const manifest = JSON.parse(readFileSync(mf, 'utf8'));
  if (!manifest.clips?.length) return { ok: false, lines: ['manifest.json lists no clips'] };
  for (const clip of manifest.clips) {
    const files = [join(weekDir, clip.id, 'master.mp4'), ...CLIP.langs.map(l => join(weekDir, clip.id, `${clip.id}_${l}.mp4`))];
    for (const f of files) {
      if (!existsSync(f)) { ok = false; lines.push(`FAIL ${f}: missing`); continue; }
      let bad;
      try { bad = checkProbe(probe(f)); } catch (e) { bad = [e.message]; }
      if (bad.length) { ok = false; lines.push(`FAIL ${f}: ${bad.join(', ')}`); }
      else lines.push(`ok   ${f}`);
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
