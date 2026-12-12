// ============================================================================
// tools/clips/burn.mjs: master + overlay PNGs → one MP4 per language (briefs 060, 063, 066, 087, 098).
//
// Brief 087 (timings in config.json): the hook line from frame 0 for hook.holdSec, fading out
// over hook.fadeOutSec; the studio watermark from frame 0 to the end card; the pill from
// pillFromSec to the end card; each rarity pop at its reveal, landing big and settling over
// three frames, held pop.textSec at most and never past its creature's last frame; the end card (with the 2C logo, the only place the
// logo shows) for the last endCardSec. Same video encode as the master.
// Brief 098: the clip's music track is mixed under the master's sound here (music.mjs), so the
// music can change without cutting again; with no track the master's sound is copied.
// ============================================================================

import { join, dirname } from 'node:path';
import { CLIP, run, probe } from './lib.mjs';
import { POP_STEPS } from './overlays.mjs';
import { musicFilter, planMusic } from './music.mjs';

/** When the end card starts in a clip of this length. */
export const endCardFrom = duration => Math.round((duration - CLIP.endCardSec) * CLIP.fps) / CLIP.fps;

/** The overlay file for a pop ({ kind, isNew }) at a step. */
export const popKind = (pop, step) => `pop_${pop.kind}${pop.isNew && pop.kind !== 'new' ? '_new' : ''}_${step}`;

/** The pops are drawn at the hatch height; other moments shift them (config.json pop.top). */
export const popShift = moment => CLIP.pop.top[moment] - CLIP.pop.top.hatch;

/**
 * The ffmpeg arguments for one language file (pure, so it can be checked without ffmpeg).
 * ov: { [kind]: file } for this language; hookKey ('hatch.2') picks the hook; pops: [{ t, kind, isNew }];
 * music: a planMusic() plan, mixed under the master's sound (null: the master's sound is copied).
 */
export function burnArgs({ master, ov, moment, hookKey, pops = [], music = null, out, duration }) {
  const Hk = CLIP.hook, f = v => Number(v).toFixed(3);
  const endFrom = f(endCardFrom(duration));
  const frame = 1 / CLIP.fps;
  const inputs = [ov[`hook_${hookKey.replace('.', '_')}`], ov.watermark, ov.pill, ov.end];
  const filter = [
    `[1:v]format=rgba,fade=t=out:st=${f(Hk.holdSec - Hk.fadeOutSec)}:d=${f(Hk.fadeOutSec)}:alpha=1[hk]`,
    `[0:v][hk]overlay=0:0:enable='lt(t,${f(Hk.holdSec)})'[v0]`,
    `[v0][2:v]overlay=0:0:enable='lt(t,${endFrom})'[v1]`,
    `[v1][3:v]overlay=0:0:enable='between(t,${f(CLIP.pillFromSec)},${endFrom})'[v2]`,
  ];
  const popDy = popShift(moment);
  let last = 'v2', n = 0;
  for (const p of pops) {
    POP_STEPS.forEach((_, step) => {
      const idx = inputs.push(ov[popKind(p, step)]); // input index = position in inputs (master is 0)
      const a = p.t + step * frame, b = step === POP_STEPS.length - 1 ? Math.min(p.until ?? p.t + CLIP.beats.pop.textSec, Number(endFrom)) - frame : p.t + (step + 1) * frame - 1e-3;
      const lbl = `p${n++}`;
      const src = step === POP_STEPS.length - 1 ? `[${idx}:v]format=rgba,fade=t=out:st=${f(b - 0.15)}:d=0.150:alpha=1[s${lbl}];[${last}][s${lbl}]` : `[${last}][${idx}:v]`;
      filter.push(`${src}overlay=0:${popDy}:enable='between(t,${f(a)},${f(b)})'[${lbl}]`);
      last = lbl;
    });
  }
  filter.push(`[${last}][4:v]overlay=0:0:enable='gte(t,${endFrom})',format=yuv420p[v]`);
  const still = file => ['-framerate', String(CLIP.fps), '-loop', '1', '-i', file];
  if (music) filter.push(musicFilter(music, inputs.length + 1, duration, Number(endFrom)));
  return ['-y', '-hide_banner', '-loglevel', 'error',
    '-i', master, ...inputs.flatMap(still), ...(music ? ['-i', music.file] : []),
    '-filter_complex', filter.join(';'),
    '-map', '[v]', '-map', music ? '[a]' : '0:a:0', '-t', duration.toFixed(3),
    ...CLIP.encodeVideo, ...(music ? CLIP.encodeAudio : ['-c:a', 'copy']), out];
}

/**
 * Burn every language. overlays: { [lang]: { [kind]: file } }; track: the clip's music track (or
 * null). Returns { files: { [lang]: file }, music }. langs and name(lang): for the listening test.
 */
export function burnAll(master, overlays, id, { moment, hookKey, pops, reveals = [], track = null, langs = CLIP.langs, name = l => join(dirname(master), `${id}_${l}.mp4`) }) {
  const { duration } = probe(master);
  const music = track ? planMusic(track, master, duration, reveals) : null;
  const files = {};
  for (const lang of langs) {
    const file = name(lang);
    const r = run('ffmpeg', burnArgs({ master, ov: overlays[lang], moment, hookKey, pops, music, out: file, duration }));
    if (!r.ok) throw new Error(`ffmpeg burn failed for ${id} ${lang}:\n${r.stderr.trim()}`);
    files[lang] = file;
  }
  return { files, music };
}
