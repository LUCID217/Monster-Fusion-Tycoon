// ============================================================================
// tools/clips/burn.mjs: master + overlay PNGs → one MP4 per language (brief 060 step 6).
//
//   node tools/clips/burn.mjs --master <id>/master.mp4 --overlays <dir> --id <id>
//
// Brief 063: the title ("Monster Fusion Tycoon" in the end card's logo style) for the
// first CLIP.titleSec (~1 s) over the moving footage, fading in and out; the pill from
// CLIP.pillFromSec (~1.5 s) until the end card; the end card for the last CLIP.endCardSec
// (~1.8 s). Same video encode as the master; the master's sound is copied as it is.
// ============================================================================

import { join, dirname } from 'node:path';
import { CLIP, args, run, probe, isMain } from './lib.mjs';

/** The ffmpeg arguments for one language file (pure, so it can be checked without ffmpeg). */
export function burnArgs({ master, title, pill, end, out, duration }) {
  const endFrom = Math.max(CLIP.pillFromSec + 0.5, duration - CLIP.endCardSec).toFixed(3);
  const tIn = CLIP.titleFadeSec, tOut = CLIP.titleSec - CLIP.titleFadeSec;
  const filter = [
    `[1:v]format=rgba,fade=t=in:st=0:d=${tIn}:alpha=1,fade=t=out:st=${tOut.toFixed(3)}:d=${tIn}:alpha=1[ti]`,
    `[0:v][ti]overlay=0:0:enable='lt(t,${CLIP.titleSec})'[v0]`,
    `[v0][2:v]overlay=0:0:enable='between(t,${CLIP.pillFromSec},${endFrom})'[v1]`,
    `[v1][3:v]overlay=0:0:enable='gte(t,${endFrom})',format=yuv420p[v]`,
  ].join(';');
  return ['-y', '-hide_banner', '-loglevel', 'error',
    '-i', master,
    '-framerate', String(CLIP.fps), '-loop', '1', '-i', title,
    '-framerate', String(CLIP.fps), '-loop', '1', '-i', pill,
    '-framerate', String(CLIP.fps), '-loop', '1', '-i', end,
    '-filter_complex', filter,
    '-map', '[v]', '-map', '0:a:0', '-t', duration.toFixed(3),
    ...CLIP.encodeVideo, '-c:a', 'copy', out];
}

/** Burn every language. overlays: { [lang]: { title, pill, end } }. Returns { [lang]: file }. */
export function burnAll(master, overlays, id) {
  const { duration } = probe(master);
  const out = {};
  for (const lang of CLIP.langs) {
    const file = join(dirname(master), `${id}_${lang}.mp4`);
    const r = run('ffmpeg', burnArgs({ master, ...overlays[lang], out: file, duration }));
    if (!r.ok) throw new Error(`ffmpeg burn failed for ${id} ${lang}:\n${r.stderr.trim()}`);
    out[lang] = file;
  }
  return out;
}

if (isMain(import.meta.url)) {
  const a = args();
  if (!a.master || !a.overlays || !a.id) { console.log('usage: node tools/clips/burn.mjs --master <id>/master.mp4 --overlays <dir> --id <id>'); process.exit(1); }
  const ov = Object.fromEntries(CLIP.langs.map(l => [l, { title: join(a.overlays, `${l}_title.png`), pill: join(a.overlays, `${l}_pill.png`), end: join(a.overlays, `${l}_end.png`) }]));
  const files = burnAll(a.master, ov, a.id);
  console.log(Object.values(files).join('\n'));
}
