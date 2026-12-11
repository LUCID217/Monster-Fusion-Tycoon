// ============================================================================
// tools/clips/burn.mjs: master + overlay PNGs → one MP4 per language (briefs 060, 063, 066, 087).
//
// Brief 087 (timings in config.json): the hook line from frame 0 for hook.holdSec, fading out
// over hook.fadeOutSec; the studio watermark from frame 0 to the end card; the pill from
// pillFromSec to the end card; each rarity pop at its reveal, landing big and settling over
// three frames, held pop.textSec at most and never past its creature's last frame; the end card (with the 2C logo, the only place the
// logo shows) for the last endCardSec. Same video encode as the master; its sound is copied.
// ============================================================================

import { join, dirname } from 'node:path';
import { CLIP, args, run, probe, isMain } from './lib.mjs';
import { POP_STEPS } from './overlays.mjs';

/** When the end card starts in a clip of this length. */
export const endCardFrom = duration => Math.round((duration - CLIP.endCardSec) * CLIP.fps) / CLIP.fps;

/** The overlay file for a pop ({ kind, isNew }) at a step. */
export const popKind = (pop, step) => `pop_${pop.kind}${pop.isNew && pop.kind !== 'new' ? '_new' : ''}_${step}`;

/**
 * The ffmpeg arguments for one language file (pure, so it can be checked without ffmpeg).
 * ov: { [kind]: file } for this language; moment picks the hook; pops: [{ t, kind, isNew }].
 */
export function burnArgs({ master, ov, moment, pops = [], out, duration }) {
  const Hk = CLIP.hook, f = v => Number(v).toFixed(3);
  const endFrom = f(endCardFrom(duration));
  const frame = 1 / CLIP.fps;
  const inputs = [ov[`hook_${moment}`], ov.watermark, ov.pill, ov.end];
  const filter = [
    `[1:v]format=rgba,fade=t=out:st=${f(Hk.holdSec - Hk.fadeOutSec)}:d=${f(Hk.fadeOutSec)}:alpha=1[hk]`,
    `[0:v][hk]overlay=0:0:enable='lt(t,${f(Hk.holdSec)})'[v0]`,
    `[v0][2:v]overlay=0:0:enable='lt(t,${endFrom})'[v1]`,
    `[v1][3:v]overlay=0:0:enable='between(t,${f(CLIP.pillFromSec)},${endFrom})'[v2]`,
  ];
  let last = 'v2', n = 0;
  for (const p of pops) {
    POP_STEPS.forEach((_, step) => {
      const idx = inputs.push(ov[popKind(p, step)]); // input index = position in inputs (master is 0)
      const a = p.t + step * frame, b = step === POP_STEPS.length - 1 ? Math.min(p.until ?? p.t + CLIP.beats.pop.textSec, Number(endFrom)) - frame : p.t + (step + 1) * frame - 1e-3;
      const lbl = `p${n++}`;
      const src = step === POP_STEPS.length - 1 ? `[${idx}:v]format=rgba,fade=t=out:st=${f(b - 0.15)}:d=0.150:alpha=1[s${lbl}];[${last}][s${lbl}]` : `[${last}][${idx}:v]`;
      filter.push(`${src}overlay=0:0:enable='between(t,${f(a)},${f(b)})'[${lbl}]`);
      last = lbl;
    });
  }
  filter.push(`[${last}][4:v]overlay=0:0:enable='gte(t,${endFrom})',format=yuv420p[v]`);
  const still = file => ['-framerate', String(CLIP.fps), '-loop', '1', '-i', file];
  return ['-y', '-hide_banner', '-loglevel', 'error',
    '-i', master, ...inputs.flatMap(still),
    '-filter_complex', filter.join(';'),
    '-map', '[v]', '-map', '0:a:0', '-t', duration.toFixed(3),
    ...CLIP.encodeVideo, '-c:a', 'copy', out];
}

/** Burn every language. overlays: { [lang]: { [kind]: file } }. Returns { [lang]: file }. */
export function burnAll(master, overlays, id, { moment, pops }) {
  const { duration } = probe(master);
  const out = {};
  for (const lang of CLIP.langs) {
    const file = join(dirname(master), `${id}_${lang}.mp4`);
    const r = run('ffmpeg', burnArgs({ master, ov: overlays[lang], moment, pops, out: file, duration }));
    if (!r.ok) throw new Error(`ffmpeg burn failed for ${id} ${lang}:\n${r.stderr.trim()}`);
    out[lang] = file;
  }
  return out;
}

if (isMain(import.meta.url)) {
  const a = args();
  if (!a.master || !a.overlays || !a.id || !a.moment) { console.log('usage: node tools/clips/burn.mjs --master <id>/_master-no-text.mp4 --overlays <dir> --id <id> --moment hatch|fusion|dex [--pops <cut.json>]'); process.exit(1); }
  const { readFileSync, readdirSync } = await import('node:fs');
  const ov = Object.fromEntries(CLIP.langs.map(l => [l, Object.fromEntries(readdirSync(a.overlays).filter(n => n.startsWith(`${l}_`) && n.endsWith('.png')).map(n => [n.slice(l.length + 1, -4), join(a.overlays, n)]))]));
  const pops = a.pops ? JSON.parse(readFileSync(a.pops, 'utf8')).pops : [];
  const files = burnAll(a.master, ov, a.id, { moment: a.moment, pops });
  console.log(Object.values(files).join('\n'));
}
