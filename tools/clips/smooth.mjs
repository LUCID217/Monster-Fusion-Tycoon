// ============================================================================
// tools/clips/smooth.mjs: smoothness check (port of Orbit Rush job 005).
//
//   node tools/clips/smooth.mjs <one mp4, or a folder of them> [--cut <raw/cut.json>] [--capture <raw/capture.json>]
//                               [--end-card 1.5] [--min 58] [--diff 40]
//
// Decodes every frame of each clip and compares it with the one before: a frame is new when
// some pixel's brightness moved by --diff (default 40 of 255) or more. (Plain frame hashes
// don't work on an mp4: the encoder keeps refining a still picture, so repeats never hash the
// same.) Counts new frames per second.
//
// Monster Fusion Tycoon holds each settled creature still on purpose, so the clip's planned
// holds (cut.json holds, from cut.mjs) are listed apart from play, as is the end card (a still).
// The rule: every second of play has at least --min new frames in 60 (for a second that is
// only partly play: at most 60 - min of its play frames repeat), and the frame count is
// duration x fps. A second can read low with no stall in it when the game's own screen is
// still (an egg sitting between two taps): the exact count is the capture's `repeats` (hashes
// of the lossless source frames, capture.json), printed per kind with --capture.
// Exits non-zero when a second of play is below --min.
// ============================================================================
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/** What a frame at clip time t is (pure): 'end card', 'hold' (inside a planned hold) or 'play'. */
export function kindAt(t, holds, endCardFrom) {
  if (t >= endCardFrom - 1e-6) return 'end card';
  return holds.some(h => t >= h.a - 1e-6 && t < h.b - 1e-6) ? 'hold' : 'play';
}

/**
 * Per-second smoothness (pure). isNew[k]: frame k differs from frame k - 1 (frame 0 is new).
 * Returns { rows: [{ second, frames, distinct, kind, play, playDistinct, ok }], low: [rows below min], worstPlay }.
 * kind: 'play', 'hold', 'end card', or a mix such as 'play + hold' for a second that has both.
 */
export function perSecond(isNew, fps, holds, endCardFrom, min = 58) {
  const rows = [];
  isNew.forEach((fresh, k) => {
    const s = Math.floor(k / fps + 1e-9);
    const r = rows[s] || (rows[s] = { second: s, frames: 0, distinct: 0, kinds: {}, play: 0, playDistinct: 0 });
    const kind = kindAt(k / fps, holds, endCardFrom);
    r.frames++; r.kinds[kind] = (r.kinds[kind] || 0) + 1;
    if (fresh) r.distinct++;
    if (kind === 'play') { r.play++; if (fresh) r.playDistinct++; }
  });
  const allowed = fps - min * fps / 60;      // repeats a full second of play may have
  for (const r of rows) {
    r.kind = ['play', 'hold', 'end card'].filter(k => r.kinds[k]).join(' + ');
    r.ok = r.play - r.playDistinct <= allowed + 1e-9;
    delete r.kinds;
  }
  const withPlay = rows.filter(r => r.play > 0);
  return { rows, low: rows.filter(r => !r.ok), worstPlay: withPlay.length ? Math.min(...withPlay.map(r => r.playDistinct / r.play)) : 1 };
}

/**
 * The capture's repeated pictures by where the clip uses them (pure): a repeat is a source frame
 * with the same hash as the one before. frames: the capture's [{ f, h }]; used: the plan's output
 * frames as [{ src, kind }]. Returns { all, play, hold } (all: the whole capture, cut or not).
 */
export function sourceRepeats(frames, used) {
  const rep = new Set(frames.filter((f, i) => i > 0 && f.h && f.h === frames[i - 1].h).map(f => f.f));
  const of = kind => new Set(used.filter(u => u.kind === kind && rep.has(u.src)).map(u => u.src)).size;
  return { all: rep.size, play: of('play'), hold: of('hold') };
}

const isMain = !!process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === path.resolve(fileURLToPath(import.meta.url)).toLowerCase();
if (isMain) {
  const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
  const target = process.argv[2];
  if (!target) { console.log('usage: node tools/clips/smooth.mjs <mp4 or folder> [--cut raw/cut.json] [--capture raw/capture.json] [--end-card 1.5] [--min 58] [--diff 40]'); process.exit(1); }
  const min = +arg('--min', 58), diff = +arg('--diff', 40);
  const cut = arg('--cut', null) ? JSON.parse(fs.readFileSync(arg('--cut'), 'utf8')) : null;
  const cap = arg('--capture', null) ? JSON.parse(fs.readFileSync(arg('--capture'), 'utf8')) : null;
  const holds = cut?.holds ?? [];
  const files = fs.statSync(target).isDirectory() ? fs.readdirSync(target).filter(f => f.endsWith('.mp4')).sort().map(f => path.join(target, f)) : [target];
  let bad = 0;
  for (const f of files) {
    const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-count_frames', '-show_entries', 'stream=nb_read_frames,r_frame_rate,width,height,profile,pix_fmt:format=duration,bit_rate,size', '-of', 'json', f], { encoding: 'utf8' }));
    const st = probe.streams[0], [a, b] = st.r_frame_rate.split('/').map(Number), fps = a / (b || 1), dur = +probe.format.duration, n = +st.nb_read_frames;
    const endFrom = cut ? cut.endCardFrom : dur - +arg('--end-card', 1.5);
    const out = execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-map', '0:v:0', '-vf', 'tblend=all_mode=difference,signalstats,metadata=print:key=lavfi.signalstats.YMAX:file=-', '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 1 << 28 });
    // tblend gives one value per frame after the first; frame 0 always counts as new
    const isNew = [true, ...[...out.matchAll(/YMAX=(\d+)/g)].map(m => +m[1] >= diff)];
    const { rows, low, worstPlay } = perSecond(isNew, fps, holds, endFrom, min);
    const framesOK = n === Math.round(dur * fps) && isNew.length === n;
    if (low.length || !framesOK) bad++;
    console.log(`${path.basename(f)}: ${st.width}x${st.height} ${st.profile} ${st.pix_fmt} ${fps} fps, ${dur.toFixed(2)} s, ${(probe.format.bit_rate / 1e6).toFixed(2)} Mb/s, ${(probe.format.size / 1e6).toFixed(1)} MB, frames ${n} (duration x fps = ${Math.round(dur * fps)}${framesOK ? '' : ' MISMATCH'})`);
    console.log(`  planned holds${cut ? '' : ' (no --cut: none known)'}: ${holds.map(h => `${h.a.toFixed(2)}-${h.b.toFixed(2)} s ${h.label}`).join(', ') || 'none'} · end card from ${endFrom.toFixed(2)} s`);
    console.log('  second | distinct/' + fps + ' | kind | play frames new');
    for (const r of rows) console.log(`  ${String(r.second).padStart(6)} | ${String(r.distinct).padStart(2)}/${r.frames} | ${r.kind} | ${r.play ? `${r.playDistinct}/${r.play}` : '-'}${r.ok ? '' : `  BELOW ${min}`}`);
    console.log(`  play: worst second ${(worstPlay * 100).toFixed(0)}% new${low.length ? ` · BELOW ${min}/60: ${low.map(r => `second ${r.second} (${r.playDistinct}/${r.play})`).join(', ')}` : ` · no second of play below ${min}/60`}`);
    if (cap) {
      const all = cap.frames.filter((x, i) => i > 0 && x.h && x.h === cap.frames[i - 1].h).length;
      console.log(`  source (lossless, ${cap.method}): ${cap.frames.length} frames, ${all} repeated in the whole capture (waits between eggs and held reveals included)${cut?.sourceRepeats ? `; of the frames the clip shows: ${cut.sourceRepeats.play} repeated in play, ${cut.sourceRepeats.hold} in the planned holds` : ''}`);
    }
  }
  console.log(bad ? `SMOOTH CHECK: FAILED (${bad} file(s))` : `SMOOTH CHECK: OK (${files.length} file(s))`);
  process.exit(bad ? 1 : 0);
}
