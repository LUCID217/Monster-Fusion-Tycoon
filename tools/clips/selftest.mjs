// ============================================================================
// tools/clips/selftest.mjs: checks the pipeline's pure parts without a browser or ffmpeg.
//   node tools/clips/selftest.mjs
// The cut plan (8-12 s, no speed change, still stretches cut, payoff hold, sound cues),
// the ffconcat list, the burn arguments, the probe and loudness checks and the synthesised sounds. Exits non-zero on any failure.
// ============================================================================

import { planCut, concatList, frameAt } from './cut.mjs';
import { burnArgs } from './burn.mjs';
import { checkProbe, checkLoudness } from './verify.mjs';
import { SOUNDS, mixCues } from './sfx/synth.mjs';
import { activity, idleIn } from './recipes.mjs';
import { CLIP, rngFrom } from './lib.mjs';

let failed = 0;
const check = (name, cond, detail = '') => { if (!cond) { failed++; console.log(`✗ ${name} ${detail}`); } else console.log(`✓ ${name}`); };
const near = (x, y, eps = 1e-6) => Math.abs(x - y) < eps;

// Synthetic captures. Screencast frames come only when the screen changes: dense (30 fps)
// while something moves, nothing while it is still.
const dense = (out, a, b) => { for (let t = a; t < b; t += 1 / 30) out.push(t); };
const toFrames = ts => ts.sort((x, y) => x - y).map((t, i) => ({ f: `${String(i).padStart(5, '0')}.jpg`, t }));

// Hatch: eggs of ~3.2 s (tap, tap, tap, reveal, hold 1.2 s), the last held 2.4 s.
function hatchCap(nEggs) {
  const ts = [], segments = [];
  let t = 100;
  for (let i = 0; i < nEggs; i++) {
    const last = i === nEggs - 1, hold = last ? 2.4 : 1.2;
    const shown = t + 0.05, tap3 = shown + 0.45 + 1.0, reveal = tap3 + 0.48;
    dense(ts, t, tap3 + 0.6);                          // the egg wobbles, bursts, the creature pops in
    ts.push(tap3 + 1.6, tap3 + 2.6);                   // then still (a heartbeat frame or two)
    segments.push({ a: t, b: reveal + hold, label: `egg ${i + 1}` });
    t = reveal + hold + 0.25;
  }
  return { moment: 'hatch', frames: toFrames(ts), endT: t + 3, segments, hookT: 100.6, midT: 105, payoffT: segments[nEggs - 1].b - 1.6 };
}
// Dex: page turns at 102.3 and 103.75, species opened at 107.6 and 113.0, long still stretches between.
function dexCap() {
  const ts = [100];
  for (const at of [102.3, 103.75, 105.2, 106.35, 107.6, 110.0, 110.4, 111.6, 113.0]) dense(ts, at, at + 0.25);
  for (let t = 100.5; t < 118; t += 1) ts.push(t);     // 1 Hz heartbeat frames while still
  return { moment: 'dex', frames: toFrames(ts), endT: 118, segments: [{ a: 100, b: 116, label: 'dex' }], hookT: 100.5, midT: 104.45, payoffT: 114.2 };
}
const sumIv = p => p.intervals.reduce((n, i) => n + (i.b - i.a), 0);

// 1. Shape: 8-12 s, end card last, real time kept, sounds on the cut.
for (const [name, c] of [['hatch ×4', hatchCap(4)], ['hatch ×5', hatchCap(5)], ['hatch ×2', hatchCap(2)], ['dex', dexCap()]]) {
  const p = planCut(c);
  check(`${name}: total in ${CLIP.minSec}-${CLIP.maxSec} s`, p.total >= CLIP.minSec - 1e-6 && p.total <= CLIP.maxSec + 1e-6, `total ${p.total}`);
  check(`${name}: total is whole frames`, near(p.total * 30, Math.round(p.total * 30), 1e-6));
  check(`${name}: end card is the last ${CLIP.endCardSec} s`, near(p.endCardFrom, p.total - CLIP.endCardSec, 1 / 30 + 1e-6));
  check(`${name}: no speed change (frames add up to the footage kept)`, near(p.body, sumIv(p), 1e-3), `body ${p.body} kept ${sumIv(p)}`);
  check(`${name}: footage kept in order, never twice`, p.intervals.every((iv, i) => i === 0 || iv.a >= p.intervals[i - 1].b - 1e-6));
  check(`${name}: whoosh under the title at 0 s`, p.cues[0].sfx === 'whoosh' && p.cues[0].t === 0);
  check(`${name}: chime on the end card`, p.cues.some(q => q.sfx === 'chime' && near(q.t, p.endCardFrom, 1e-3)));
  check(`${name}: every cue inside the clip`, p.cues.every(q => q.t >= 0 && q.t < p.total));
  check(`${name}: the payoff is the last window`, p.segments[p.segments.length - 1].payoff === true);
  check(`${name}: a reveal sparkle before the end card`, p.cues.some(q => q.sfx === 'sparkle' && q.t < p.endCardFrom));
}
// 2. Hatch: the first egg opens the clip (moving, never a still), taps, crack and pop are there.
{
  const p = planCut(hatchCap(4));
  check('hatch: opens on the first egg', p.segments[0].label === 'egg 1');
  check('hatch: last egg is the payoff', p.segments[p.segments.length - 1].label === 'egg 4');
  for (const sfx of ['tap', 'crack', 'pop']) check(`hatch: ${sfx} sounds`, p.cues.some(q => q.sfx === sfx));
  check('hatch: three taps before the first pop', p.cues.filter(q => q.sfx === 'tap' && q.t < p.cues.find(x => x.sfx === 'pop').t).length === 3);
}
// 3. Dex: still stretches are cut down to idle.keepSec; the payoff hold is not.
{
  const c = dexCap(), p = planCut(c);
  const act = activity(c.frames);
  const stills = p.intervals.filter(i => i.label !== 'species 2').flatMap(iv => idleIn(act, iv.a, iv.b)).map(x => x.b - x.a);
  check('dex: no still stretch over keepSec outside the payoff', stills.length > 0 && stills.every(g => g <= CLIP.idle.keepSec + 1e-3), JSON.stringify(stills));
  const uncut = planCut(c, { keepSec: 100 });
  check('dex: cutting still stretches makes the clip shorter', p.body < uncut.body - 0.5, `${p.body} vs ${uncut.body}`);
  const pay = p.intervals[p.intervals.length - 1];
  check('dex: the payoff hold is kept whole (≥ 1.4 s after the card opens)', pay.b - 113.0 >= 1.4 - 1e-6, `${pay.b - 113}`);
  check('dex: page flips heard', p.cues.filter(q => q.sfx === 'flip').length === 2);
}
// 4. Too long: optional windows go before the limit is broken.
{
  const p = planCut(hatchCap(5), { maxSec: 9 });
  check('long: optional middle egg dropped', !p.segments.some(s => s.optional), p.segments.map(s => s.label).join());
  check('long: within the tighter limit', p.total <= 9 + 1e-6, `total ${p.total}`);
}
// 5. Too short: the payoff is held longer (footage first, then a frozen frame).
{
  const p = planCut(hatchCap(2), { minSec: 11 });
  check('short: lengthened to the minimum', near(p.total, 11, 1 / 30 + 1e-6), `total ${p.total}`);
}
// 6. frameAt picks the frame on screen (frames every 1/30 s from 100 s, none from 110 to 113).
const frames = [];
for (let t = 100; t < 140; t += 1 / 30) if (t < 110 || t >= 113) frames.push({ f: `${String(frames.length).padStart(5, '0')}.jpg`, t });
check('frameAt before the first frame', frameAt(frames, 50) === 0);
check('frameAt in the still patch', frames[frameAt(frames, 111)].t < 110);
// 7. ffconcat list: quotes paths with spaces, repeats the last file.
{
  const list = concatList('C:/Some Folder/raw/frames', [{ f: '00001.jpg', dur: 0.5 }, { f: '00002.jpg', dur: 2.5 }]);
  const lines = list.trim().split('\n');
  check('ffconcat header', lines[0] === 'ffconcat version 1.0');
  check('path with a space is quoted', lines[1].startsWith("file '") && lines[1].includes('Some Folder'));
  check('last file repeated', lines[lines.length - 1] === lines[lines.length - 3]);
}
// 8. Burn: title for the first ~1 s, pill from ~1.5 s to the end card, end card last ~1.8 s, sound copied.
{
  const argv = burnArgs({ master: 'm.mp4', title: 't.png', pill: 'p.png', end: 'e.png', out: 'o.mp4', duration: 10 });
  const fc = argv[argv.indexOf('-filter_complex') + 1];
  const endFrom = (10 - CLIP.endCardSec).toFixed(3);
  check('title only in the first second', fc.includes(`enable='lt(t,${CLIP.titleSec})'`), fc);
  check('title fades in and out', fc.includes('fade=t=in:st=0') && fc.includes('fade=t=out'), fc);
  check('pill timed to the end card', fc.includes(`between(t,${CLIP.pillFromSec},${endFrom})`), fc);
  check('end card timed to the end', fc.includes(`gte(t,${endFrom})`), fc);
  check('sound kept and copied', argv.includes('0:a:0') && argv.join(' ').includes('-c:a copy'));
  check('same video encode as the master', argv.join(' ').includes(CLIP.encodeVideo.join(' ')));
}
// 9. Probe and loudness checks; the config's limits.
{
  const good = { width: 1080, height: 1920, fps: 30, codec: 'h264', pixFmt: 'yuv420p', duration: 10, hasAudio: true };
  check('good file passes', checkProbe(good).length === 0);
  check('no audio fails', checkProbe({ ...good, hasAudio: false }).length === 1);
  check('13 s fails', checkProbe({ ...good, duration: 13 }).length === 1);
  check('7 s fails', checkProbe({ ...good, duration: 7 }).length === 1);
  check('720p fails', checkProbe({ ...good, width: 720, height: 1280 }).length === 1);
  check('-14 LUFS, -2 dBTP passes', checkLoudness({ lufs: -14.2, truePeak: -2 }).length === 0);
  check('-20 LUFS fails', checkLoudness({ lufs: -20, truePeak: -8 }).length === 1);
  check('clipping fails', checkLoudness({ lufs: -14, truePeak: 0.3 }).length === 1);
  check('config: 8-12 s', CLIP.minSec === 8 && CLIP.maxSec === 12);
  check('config: pill after the title, end card leaves room', CLIP.pillFromSec >= CLIP.titleSec && CLIP.endCardSec >= 1.5 && CLIP.endCardSec <= 2);
}
// 9b. Sounds: made by our code, the same every time, never silent, never clipping.
{
  for (const name of Object.keys(SOUNDS)) {
    const a1 = SOUNDS[name](48000), a2 = SOUNDS[name](48000);
    let peak = 0, same = a1.L.length === a2.L.length, bad = false;
    for (let i = 0; i < a1.L.length; i++) {
      peak = Math.max(peak, Math.abs(a1.L[i]), Math.abs(a1.R[i]));
      if (a1.L[i] !== a2.L[i] || a1.R[i] !== a2.R[i]) same = false;
      if (!Number.isFinite(a1.L[i]) || !Number.isFinite(a1.R[i])) bad = true;
    }
    check(`sound ${name}: same every time, finite, peak 0.5-1`, same && !bad && peak > 0.5 && peak <= 1.0001, `peak ${peak}`);
  }
  const p = planCut(hatchCap(4));
  const mix = mixCues(p.cues, p.total);
  let peak = 0;
  for (let i = 0; i < mix.L.length; i++) peak = Math.max(peak, Math.abs(mix.L[i]), Math.abs(mix.R[i]));
  check('mix: as long as the clip, peak ≤ 0.9 before loudnorm', mix.L.length === Math.round(p.total * 48000) && peak <= 0.9 + 1e-6 && peak > 0.1, `peak ${peak}`);
}
// 10. The seeded RNG repeats.
{
  const x = rngFrom('1:2026-W50:3:1'), y = rngFrom('1:2026-W50:3:1'), z = rngFrom('2:2026-W50:3:1');
  const sx = [x.next(), x.next(), x.next()].join(), sy = [y.next(), y.next(), y.next()].join(), sz = [z.next(), z.next(), z.next()].join();
  check('same seed, same picks', sx === sy);
  check('another seed, other picks', sx !== sz);
}

console.log(failed ? `SELFTEST: ${failed} FAILED` : 'SELFTEST: OK');
process.exit(failed ? 1 : 0);
