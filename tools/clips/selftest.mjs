// ============================================================================
// tools/clips/selftest.mjs: checks the pipeline's pure parts without a browser or ffmpeg.
//   node tools/clips/selftest.mjs
// The cut plan (lengths, no speed change, payoff hold), the ffconcat list, the burn
// arguments and the probe check. Exits non-zero on any failure.
// ============================================================================

import { planCut, concatList, frameAt } from './cut.mjs';
import { burnArgs } from './burn.mjs';
import { checkProbe } from './verify.mjs';
import { CLIP, rngFrom } from './lib.mjs';

let failed = 0;
const check = (name, cond, detail = '') => { if (!cond) { failed++; console.log(`✗ ${name} ${detail}`); } else console.log(`✓ ${name}`); };
const near = (x, y, eps = 1e-6) => Math.abs(x - y) < eps;

// Synthetic capture: a frame every 1/30 s from t=100 for 40 s, with a still patch (no frames) from 110 to 113.
const frames = [];
for (let t = 100; t < 140; t += 1 / 30) if (t < 110 || t >= 113) frames.push({ f: `${String(frames.length).padStart(5, '0')}.jpg`, t });
const cap = (segments, endT = 140) => ({ frames, endT, segments });

// 1. Real time is kept: every segment's frames add up to its length (no speed-up).
{
  const p = planCut(cap([{ a: 101, b: 106, label: 'x' }, { a: 120, b: 131, label: 'y' }]));
  check('body equals the segments\' length', near(p.body, 16, 1e-3), `body ${p.body}`);
  check('end card adds ~2 s', near(p.tail, CLIP.endCardSec), `tail ${p.tail}`);
  check('total in 15-30 s', p.total >= 15 && p.total <= 30, `total ${p.total}`);
  check('total is whole frames', near(p.total * 30, Math.round(p.total * 30), 1e-6));
  check('end card starts 2 s before the end', near(p.endCardFrom, p.total - 2, 1e-6));
}
// 2. A still patch (no new frames) holds the last frame for its real length.
{
  const p = planCut(cap([{ a: 109.5, b: 113.5, label: 'still' }, { a: 120, b: 130, label: 'y' }]));
  const held = p.entries.find(e => e.dur > 2.5 && e.dur < 4);
  check('still patch held as one frame', !!held, JSON.stringify(p.entries.slice(10, 20)));
}
// 3. Too short: the payoff is held longer from real footage first.
{
  const p = planCut(cap([{ a: 101, b: 104, label: 'x' }, { a: 120, b: 125, label: 'payoff' }]));
  check('short clip lengthened to 15 s', near(p.total, 15, 1 / 30 + 1e-6), `total ${p.total}`);
  check('lengthened from footage, not a freeze', near(p.tail, CLIP.endCardSec), `tail ${p.tail}`);
  check('the payoff segment grew', p.segments[1].b > 125);
}
// 4. Too short with no footage left: the last frame is frozen longer.
{
  const p = planCut(cap([{ a: 101, b: 104, label: 'x' }, { a: 135, b: 139, label: 'payoff' }], 140));
  check('no footage: tail freeze makes up 15 s', near(p.total, 15, 1 / 30 + 1e-6) && p.tail > CLIP.endCardSec, `total ${p.total} tail ${p.tail}`);
}
// 5. Too long: middle segments go, the hook and the payoff stay.
{
  const segs = [];
  for (let k = 0; k < 6; k++) segs.push({ a: 100 + k * 6, b: 105.5 + k * 6, label: `s${k}` });
  const p = planCut(cap(segs));
  check('long clip cut to ≤ 30 s', p.total <= 30, `total ${p.total}`);
  check('hook kept', p.segments[0].label === 's0');
  check('payoff kept', p.segments[p.segments.length - 1].label === 's5');
}
// 6. frameAt picks the frame on screen.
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
// 8. Burn: pill from 3 s, end card for the last 2 s, audio mapped, same encode.
{
  const argv = burnArgs({ master: 'm.mp4', pill: 'p.png', end: 'e.png', out: 'o.mp4', duration: 20 });
  const fc = argv[argv.indexOf('-filter_complex') + 1];
  check('pill timed 3 s → end card', fc.includes("between(t,3,18.000)"), fc);
  check('end card timed last 2 s', fc.includes("gte(t,18.000)"), fc);
  check('audio kept', argv.includes('0:a:0'));
  check('same encode as the master', argv.join(' ').includes(CLIP.encode.join(' ')));
}
// 9. Probe check.
{
  const good = { width: 1080, height: 1920, fps: 30, codec: 'h264', pixFmt: 'yuv420p', duration: 20, hasAudio: true };
  check('good file passes', checkProbe(good).length === 0);
  check('no audio fails', checkProbe({ ...good, hasAudio: false }).length === 1);
  check('31 s fails', checkProbe({ ...good, duration: 31 }).length === 1);
  check('720p fails', checkProbe({ ...good, width: 720, height: 1280 }).length === 1);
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
