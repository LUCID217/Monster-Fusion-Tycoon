// ============================================================================
// tools/clips/burn.mjs: master + overlay PNGs → one MP4 per language (briefs 060, 063, 066).
//
//   node tools/clips/burn.mjs --master <id>/_master-no-text.mp4 --overlays <dir> --id <id>
//
// Brief 066 (timings in config.json): the 2C logo over the moving footage from 0, fading in
// over logo.fadeInSec, still until logo.fadeOutFromSec, fading out over logo.fadeOutSec and
// gone by logo.goneBySec; the studio watermark fades in as the logo fades out and stays until
// the end card; the pill from pillFromSec (after the logo) until the end card; the end card
// for the last endCardSec. Same video encode as the master; the master's sound is copied as it is.
// ============================================================================

import { join, dirname } from 'node:path';
import { CLIP, args, run, probe, isMain } from './lib.mjs';

/** When the end card starts in a clip of this length. */
export const endCardFrom = duration => Math.max(CLIP.pillFromSec + 0.5, duration - CLIP.endCardSec);

/** The ffmpeg arguments for one language file (pure, so it can be checked without ffmpeg). */
export function burnArgs({ master, logo, pill, watermark, end, out, duration }) {
  const L = CLIP.logo, W = CLIP.watermark;
  const endFrom = endCardFrom(duration).toFixed(3);
  const f = v => Number(v).toFixed(3);
  const filter = [
    `[1:v]format=rgba,fade=t=in:st=0:d=${f(L.fadeInSec)}:alpha=1,fade=t=out:st=${f(L.fadeOutFromSec)}:d=${f(L.fadeOutSec)}:alpha=1[lg]`,
    `[3:v]format=rgba,fade=t=in:st=${f(L.fadeOutFromSec)}:d=${f(W.fadeInSec)}:alpha=1[wm]`,
    `[0:v][lg]overlay=0:0:enable='lt(t,${f(L.goneBySec)})'[v0]`,
    `[v0][wm]overlay=0:0:enable='between(t,${f(L.fadeOutFromSec)},${endFrom})'[v1]`,
    `[v1][2:v]overlay=0:0:enable='between(t,${f(CLIP.pillFromSec)},${endFrom})'[v2]`,
    `[v2][4:v]overlay=0:0:enable='gte(t,${endFrom})',format=yuv420p[v]`,
  ].join(';');
  const still = file => ['-framerate', String(CLIP.fps), '-loop', '1', '-i', file];
  return ['-y', '-hide_banner', '-loglevel', 'error',
    '-i', master, ...still(logo), ...still(pill), ...still(watermark), ...still(end),
    '-filter_complex', filter,
    '-map', '[v]', '-map', '0:a:0', '-t', duration.toFixed(3),
    ...CLIP.encodeVideo, '-c:a', 'copy', out];
}

/** Burn every language. overlays: { [lang]: { logo, pill, watermark, end } }. Returns { [lang]: file }. */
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
  if (!a.master || !a.overlays || !a.id) { console.log('usage: node tools/clips/burn.mjs --master <id>/_master-no-text.mp4 --overlays <dir> --id <id>'); process.exit(1); }
  const ov = Object.fromEntries(CLIP.langs.map(l => [l, Object.fromEntries(['logo', 'pill', 'watermark', 'end'].map(k => [k, join(a.overlays, `${l}_${k}.png`)]))]));
  const files = burnAll(a.master, ov, a.id);
  console.log(Object.values(files).join('\n'));
}
