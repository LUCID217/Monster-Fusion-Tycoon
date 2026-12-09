// ============================================================================
// tools/clips/selftest.mjs: checks the pipeline's pure parts without a browser or ffmpeg.
//   node tools/clips/selftest.mjs
// The cut plan (8-12 s, no speed change, still stretches cut, payoff hold, sound cues),
// the ffconcat list, the burn arguments (brief 066: logo, watermark, pill, end card), the
// overlay probes, the hatch picture rule, the probe and loudness checks and the synthesised
// sounds. Exits non-zero on any failure.
// ============================================================================

import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { planCut, concatList, frameAt, pictureAppeared } from './cut.mjs';
import { burnArgs, endCardFrom } from './burn.mjs';
import { checkProbe, checkLoudness, overlayProbes, logoOnlyBox } from './verify.mjs';
import { SOUNDS, mixCues } from './sfx/synth.mjs';
import { activity, idleIn } from './recipes.mjs';
import { CLIP, HERE, rngFrom } from './lib.mjs';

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
// 8. Burn (brief 066): the 2C logo 0 to ~2.2 s, the watermark from the logo's fade-out to
// the end card, the pill after the logo, the end card the last ~2 s, sound copied.
{
  const argv = burnArgs({ master: 'm.mp4', logo: 'l.png', pill: 'p.png', watermark: 'w.png', end: 'e.png', out: 'o.mp4', duration: 10 });
  const fc = argv[argv.indexOf('-filter_complex') + 1];
  const L = CLIP.logo, f = v => v.toFixed(3);
  const endFrom = f(10 - CLIP.endCardSec);
  check('inputs: master, logo, pill, watermark, end card', ['m.mp4', 'l.png', 'p.png', 'w.png', 'e.png'].every((x, i) => argv.filter(y => y === '-i').length === 5 && argv[argv.indexOf(x) - 1] === '-i'));
  check('logo fades in from 0', fc.includes(`[1:v]format=rgba,fade=t=in:st=0:d=${f(L.fadeInSec)}`), fc);
  check('logo fades out from its hold end', fc.includes(`fade=t=out:st=${f(L.fadeOutFromSec)}:d=${f(L.fadeOutSec)}`), fc);
  check('logo gone by goneBySec', fc.includes(`[0:v][lg]overlay=0:0:enable='lt(t,${f(L.goneBySec)})'`), fc);
  check('watermark from the logo fade-out to the end card', fc.includes(`[3:v]format=rgba,fade=t=in:st=${f(L.fadeOutFromSec)}`) && fc.includes(`[v0][wm]overlay=0:0:enable='between(t,${f(L.fadeOutFromSec)},${endFrom})'`), fc);
  check('pill from pillFromSec to the end card', fc.includes(`[v1][2:v]overlay=0:0:enable='between(t,${f(CLIP.pillFromSec)},${endFrom})'`), fc);
  check('end card timed to the end', fc.includes(`[v2][4:v]overlay=0:0:enable='gte(t,${endFrom})'`), fc);
  check('end card start shared with verify', near(endCardFrom(10), 10 - CLIP.endCardSec));
  check('sound kept and copied', argv.includes('0:a:0') && argv.join(' ').includes('-c:a copy'));
  check('same video encode as the master', argv.join(' ').includes(CLIP.encodeVideo.join(' ')));
}
// 8b. Logo timing (brief 066): readable for long enough, gone before the pill.
{
  const L = CLIP.logo;
  check('config: logo fully on screen and still from 0.15 s to 1.9 s', L.fadeInSec <= 0.15 && L.fadeOutFromSec >= 1.9, JSON.stringify(L));
  check('config: logo faded out before goneBySec ≤ 2.2 s', L.fadeOutFromSec + L.fadeOutSec <= L.goneBySec + 1e-9 && L.goneBySec <= 2.2);
  check('config: pill starts after the logo has gone', CLIP.pillFromSec > L.goneBySec);
  check('config: watermark about 60% opacity, about 28% of the width', near(CLIP.watermark.opacity, 0.6, 0.11) && near(CLIP.watermark.widthShare, 0.28, 0.05));
  const b = L.box;
  check('config: logo about 80% of the width, top of the frame, clear of the right-hand strip', b.w >= 0.75 * CLIP.width && b.x + b.w <= CLIP.width - 140 && b.y < CLIP.height / 3);
  check('config: end card 2 s', near(CLIP.endCardSec, 2));
  for (const name of ['logo_2C.png', 'watermark_ets.png']) {
    const file = join(HERE, 'brand', name);
    check(`brand/${name} committed and under 400 KB`, existsSync(file) && statSync(file).size < 400 * 1024);
  }
}
// 8c. Overlay probes (brief 066): what verify.mjs looks for, and when.
{
  const boxes = { logo: { x: 68, y: 109, w: 864, h: 693 }, watermark: { x: 389, y: 138, w: 302, h: 87 }, pill: { x: 200, y: 1400, w: 540, h: 120 }, endLogo: { x: 100, y: 330, w: 800, h: 640 }, endBio: { x: 120, y: 1030, w: 750, h: 140 } };
  const pr = overlayProbes(10, boxes);
  const at = name => pr.find(x => x[0].startsWith(name));
  check('probe: logo at 0.5 s', at('logo at 0.5')?.[3] === true);
  check('probe: logo at 1.8 s', at('logo at 1.8')?.[3] === true);
  check('probe: logo gone at 2.4 s', near(at('logo gone')?.[1], 2.4) && at('logo gone')[3] === false);
  check('probe: pill not before 2.2 s', at('pill not yet')?.[1] <= 2.2 && at('pill not yet')[1] > CLIP.logo.fadeOutFromSec && at('pill not yet')[3] === false);
  check('probe: pill and watermark mid-clip', at('pill mid')?.[3] === true && at('watermark mid')?.[3] === true && at('watermark mid')[1] > 2.4 && at('watermark mid')[1] < 8);
  check('probe: end card logo and pill in the last second', at('end card logo')?.[1] > 9 && at('end card pill')?.[1] > 9);
  const lo = logoOnlyBox(boxes.logo, boxes.watermark);
  check('logo-gone box stays below the watermark', lo.y >= boxes.watermark.y + boxes.watermark.h && lo.y + lo.h === boxes.logo.y + boxes.logo.h && lo.h > 300);
}
// 8d. Hatch picture (brief 066): the payoff hold starts when the creature picture has appeared.
{
  const inks = [40, 38, 30, 12, 2, 1, 1, 0.5, 6, 18, 33, 41, 45, 46].map((ink, i) => ({ t: 200 + i * 0.05, ink }));
  check('picture: first frame back to 70% after the blank card', near(pictureAppeared(inks), 200 + 10 * 0.05));
  check('picture: the egg before the blank does not count', pictureAppeared(inks) > 200 + 7 * 0.05);
  check('picture: no picture at all, no change', pictureAppeared(inks.map(x => ({ ...x, ink: 0.5 }))) === null);
  const cap = hatchCap(4);
  const p0 = planCut(cap);
  const last = cap.segments[3], reveal = last.b - 2.4 - 0.48 + 0.28; // recipes.mjs's estimate (HATCH waits)
  const late = reveal + 0.4;
  const p1 = planCut({ ...cap, pictureAt: late });
  const pay0 = p0.segments[p0.segments.length - 1], pay1 = p1.segments[p1.segments.length - 1];
  check('picture late: the payoff hold is counted from the picture', pay1.b - late >= 1.2 - 1e-6 && pay1.b > pay0.b, `${pay1.b - late}`);
  check('picture late: reported', near(p1.pictureLateSec, 0.4, 1e-3) && p0.pictureLateSec === 0);
  check('picture late: still 8-12 s', p1.total >= CLIP.minSec - 1e-6 && p1.total <= CLIP.maxSec + 1e-6, `${p1.total}`);
  const pEarly = planCut({ ...cap, pictureAt: reveal - 0.2 });
  check('picture before the reveal estimate: the hold is unchanged', near(pEarly.segments.at(-1).b, pay0.b));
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
  check('config: pill after the logo, end card leaves room', CLIP.pillFromSec >= CLIP.logo.goneBySec && CLIP.endCardSec >= 1.5 && CLIP.endCardSec <= 2);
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
