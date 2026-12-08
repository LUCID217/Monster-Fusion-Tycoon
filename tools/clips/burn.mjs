// ============================================================================
// tools/clips/burn.mjs: master + overlay PNGs → one MP4 per language (brief 060 step 6).
//
//   node tools/clips/burn.mjs --master <id>/master.mp4 --overlays <dir> --id <id>
//
// The pill shows from CLIP.pillFromSec (~3 s) until the end card; the end card covers
// the last CLIP.endCardSec (~2 s). Same encode settings as the master.
// ============================================================================

import { join, dirname } from 'node:path';
import { CLIP, args, run, probe, isMain } from './lib.mjs';

/** The ffmpeg arguments for one language file (pure, so it can be checked without ffmpeg). */
export function burnArgs({ master, pill, end, out, duration }) {
  const endFrom = Math.max(CLIP.pillFromSec + 0.5, duration - CLIP.endCardSec).toFixed(3);
  const filter = [
    `[0:v][1:v]overlay=0:0:enable='between(t,${CLIP.pillFromSec},${endFrom})'[v1]`,
    `[v1][2:v]overlay=0:0:enable='gte(t,${endFrom})',format=yuv420p[v]`,
  ].join(';');
  return ['-y', '-hide_banner', '-loglevel', 'error',
    '-i', master,
    '-framerate', String(CLIP.fps), '-loop', '1', '-i', pill,
    '-framerate', String(CLIP.fps), '-loop', '1', '-i', end,
    '-filter_complex', filter,
    '-map', '[v]', '-map', '0:a:0', '-t', duration.toFixed(3),
    ...CLIP.encode, out];
}

/** Burn every language. overlays: { [lang]: { pill, end } }. Returns { [lang]: file }. */
export function burnAll(master, overlays, id) {
  const { duration } = probe(master);
  const out = {};
  for (const lang of CLIP.langs) {
    const file = join(dirname(master), `${id}_${lang}.mp4`);
    const r = run('ffmpeg', burnArgs({ master, pill: overlays[lang].pill, end: overlays[lang].end, out: file, duration }));
    if (!r.ok) throw new Error(`ffmpeg burn failed for ${id} ${lang}:\n${r.stderr.trim()}`);
    out[lang] = file;
  }
  return out;
}

if (isMain(import.meta.url)) {
  const a = args();
  if (!a.master || !a.overlays || !a.id) { console.log('usage: node tools/clips/burn.mjs --master <id>/master.mp4 --overlays <dir> --id <id>'); process.exit(1); }
  const ov = Object.fromEntries(CLIP.langs.map(l => [l, { pill: join(a.overlays, `${l}_pill.png`), end: join(a.overlays, `${l}_end.png`) }]));
  const files = burnAll(a.master, ov, a.id);
  console.log(Object.values(files).join('\n'));
}
