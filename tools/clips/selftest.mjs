// ============================================================================
// tools/clips/selftest.mjs: checks the pipeline's pure parts without a browser or ffmpeg.
//   node tools/clips/selftest.mjs
// Brief 087: the clip plan for each moment (7-10 s, first reveal by 1.5 s, the creature at
// least 55% of the width, beats in every window, no gap over 3 s, flashes, at most 1.3x, the
// best reveal last, the pill clear of the creature), the honest pops, the week's mix, the
// burn arguments (hook from 0, the logo only on the end card), the overlay probes, the
// strings, the probe and loudness checks and the synthesised sounds. Exits non-zero on any failure.
// ============================================================================

import { CLIP, CONFIG, weekMix } from './lib.mjs';
import { planClip, cropFor, frameAt } from './cut.mjs';
import { popFor, chimeFor, revealScore, activity, idleIn, union } from './recipes.mjs';
import { burnArgs, endCardFrom, popKind } from './burn.mjs';
import { checkProbe, checkLoudness, checkPlan, overlayProbes, boxUnder } from './verify.mjs';
import { SOUNDS, mixCues, RISER_SEC } from './sfx/synth.mjs';
import { loadStrings, KINDS } from './overlays.mjs';

let failed = 0;
const check = (name, cond, detail = '') => { if (!cond) { failed++; console.log(`✗ ${name} ${detail}`); } else console.log(`✓ ${name}`); };

// Synthetic captures: frames every 1/30 s (the screencast while things move), events as capture.mjs records them.
const framesFor = (a, b) => { const out = []; for (let t = a, i = 0; t < b; t += 1 / 30, i++) out.push({ f: `${String(i).padStart(5, '0')}.jpg`, t: +t.toFixed(4) }); return out; };
const EGG = { x: 107.5, y: 264.5, w: 175, h: 175 }, ART = { x: 120, y: 225, w: 150, h: 150 };

function hatchCap(rarities) {
  let t = 100;
  const events = [], segments = [];
  rarities.forEach(([rarity, isNew], i) => {
    const shown = t, taps = [t + 0.5, t + 1.0, t + 1.5], revealAt = t + 1.78, artAt = t + 1.8, doneAt = artAt + (i === rarities.length - 1 ? 2.4 : 1.2);
    events.push({ label: `egg ${i + 1}`, taps, revealAt, artAt, doneAt, boxes: { egg: EGG, art: ART, card: { x: 20, y: 170, w: 350, h: 353 } }, name: `Egg${i + 1}`, rarity, isNew });
    segments.push({ a: shown - 0.05, b: doneAt, label: `egg ${i + 1}` });
    t = doneAt + 0.5;
  });
  return { moment: 'hatch', frames: framesFor(99, t + 3), endT: t + 3, segments, events, payoffT: t - 1 };
}

function fusionCap(rarities) {
  let t = 100;
  const events = [], segments = [];
  rarities.forEach(([rarity, isNew], i) => {
    const pairAt = t, fuseAt = t + 2.2, progressAt = fuseAt + 1.0, revealAt = progressAt + 3, artAt = revealAt + 0.3, endAt = artAt + 2.4;
    events.push({ label: `fusion ${i + 1}`, pairAt, fuseAt, progressAt, revealAt, artAt, endAt, name: `Kid${i + 1}`, rarity, isNew,
      boxes: { a: { x: 23, y: 190, w: 150, h: 180 }, b: { x: 217, y: 190, w: 150, h: 180 }, fuse: { x: 130, y: 625, w: 129, h: 48 }, preview: { x: 23, y: 400, w: 344, h: 200 }, progress: { x: 10, y: 10, w: 370, h: 140 }, art: { x: 135, y: 98, w: 120, h: 120 } } });
    segments.push({ a: pairAt, b: endAt, label: `fusion ${i + 1}` });
    t = endAt + 1.5;
  });
  return { moment: 'fusion', frames: framesFor(97, t + 3), endT: t + 3, segments, events, payoffT: t - 2 };
}

function dexCap(rarities) {
  const book = { x: 10, y: 216, w: 370, h: 460 };
  const events = [{ label: 'turn 1', kind: 'turn', at: 101, boxes: { book } }, { label: 'turn 2', kind: 'turn', at: 102.4, boxes: { book } }];
  let t = 104;
  rarities.forEach((rarity, i) => {
    events.push({ label: `species ${i + 1}`, kind: 'species', tapAt: t, openAt: t + 0.02, artAt: t + 0.25, endAt: t + 2.7, boxes: { art: { x: 46, y: 247, w: 298, h: 91 } }, name: `Sp${i + 1}`, rarity, isNew: false });
    t += 4.5;
  });
  return { moment: 'dex', frames: framesFor(100, t + 3), endT: t + 3, segments: [{ a: 100.5, b: t, label: 'dex' }], events, payoffT: t - 2 };
}

const PILL = { x: 330, y: 1470, w: 280, h: 120 };

// --- The plan for each moment -----------------------------------------------------------------
const cases = [
  ['hatch, best in the middle', hatchCap([['common', true], ['uncommon', true], ['common', false], ['common', true], ['common', false]]), 'Egg2'],
  ['hatch, all common', hatchCap([['common', false], ['common', false], ['common', false], ['common', false], ['common', false]]), 'Egg5'],
  ['fusion, best last', fusionCap([['uncommon', true], ['rare', true], ['rare', true]]), 'Kid3'],
  ['fusion, best second', fusionCap([['common', false], ['rare', true], ['uncommon', false]]), 'Kid2'],
  ['dex', dexCap(['common', 'uncommon', 'common']), 'Sp2'],
];
for (const [name, cap, bestName] of cases) {
  const plan = planClip(cap);
  const bad = checkPlan(plan, PILL);
  check(`${name}: passes the brief 087 plan checks`, !bad.length, bad.join('; '));
  check(`${name}: ${plan.total.toFixed(2)} s, inside ${CLIP.minSec}-${CLIP.maxSec} s`, plan.total >= CLIP.minSec && plan.total <= CLIP.maxSec);
  check(`${name}: first reveal ${plan.reveals[0].t.toFixed(2)} s ≤ ${CLIP.firstRevealBySec} s`, plan.reveals[0].t <= CLIP.firstRevealBySec);
  check(`${name}: ends on the best reveal (${bestName})`, plan.reveals[plan.reveals.length - 1].name === bestName, plan.reveals.map(r => r.name).join(','));
  check(`${name}: hold before the end card ${plan.holdBeforeEnd} s ≤ ${CLIP.holdBeforeEndMaxSec} s`, plan.holdBeforeEnd <= CLIP.holdBeforeEndMaxSec + 1e-6);
  check(`${name}: no piece faster than ${CLIP.speed.max}x`, plan.pieces.every(p => p.speed <= CLIP.speed.max));
  check(`${name}: the end card is the last ${CLIP.endCardSec} s`, Math.abs(plan.total - plan.endCardFrom - CLIP.endCardSec) < 1e-3);
  check(`${name}: one drawn frame per 1/30 s`, plan.frames.length === Math.round(plan.total * CLIP.fps));
  check(`${name}: every beat has a sound on its frame`, plan.beats.every(b => plan.cues.some(c => Math.abs(c.t - b.t) < 0.002)));
  check(`${name}: a riser ends on each reveal`, plan.reveals.every(r => plan.cues.some(c => c.sfx === 'riser' && Math.abs(c.t + RISER_SEC - r.t) < 0.01) || r.t < RISER_SEC));
  check(`${name}: the end card frames hold the last gameplay frame, still`, plan.frames.slice(-5).every(f => f.src === plan.frames[plan.frames.length - 1].src && f.scale === 1 && f.flash === 0));
}
{
  // Speed and timers: the fusion timer and odds play at 1x; taps and reveals at the action speed.
  const plan = planClip(fusionCap([['uncommon', true], ['rare', true], ['rare', true]]));
  check('fusion: the timer and the odds are never sped up', plan.pieces.filter(p => /timer|odds/.test(p.label)).every(p => p.speed === 1));
  check('fusion: the press and the reveal at the action speed', plan.pieces.filter(p => /press/.test(p.label)).every(p => p.speed === CLIP.speed.action));
  check('fusion: the first frame is the Fuse press (both parents framed)', plan.pieces[0].label === 'fusion 1 press' && plan.beats[0].visual === 'punch' && plan.beats[0].t < 0.2);
  const h = planClip(hatchCap([['common', true], ['uncommon', true], ['common', false], ['common', true], ['common', false]]));
  check('hatch: frame 0 is mid-tap (the first tap\'s punch is on frame 0)', h.beats[0].visual === 'punch' && h.beats[0].t === 0);
  check('hatch: a rotation kick on each crack', h.beats.filter(b => b.visual === 'rotate').length >= 4);
  check('hatch: a pop never runs into the next egg', h.pops.every(p => !h.beats.some(b => b.visual === 'whip' && b.t > p.t && b.t < p.until - 1e-6)));
  check('hatch: a whip between eggs', h.beats.filter(b => b.visual === 'whip').length === h.reveals.length - 1);
  const f0 = h.frames[0], fr = h.frames[Math.round(h.reveals[0].t * 30)];
  check('hatch: frame 0 is cropped to the egg (zoomed in)', f0.crop.w < CONFIG.capture.viewport.width * 0.7);
  check('hatch: the reveal frame flashes and punches in', fr.flash > 0 && fr.scale > 1);
  const bad = checkPlan(h, { x: 200, y: 600, w: 600, h: 120 });
  check('checkPlan finds a pill over the creature', bad.some(b => /pill overlaps/.test(b)));
  const slow = { ...h, reveals: [{ ...h.reveals[0], t: 1.6 }, ...h.reveals.slice(1)] };
  check('checkPlan finds a late first reveal', checkPlan(slow, PILL).some(b => /first reveal/.test(b)));
  const fast = { ...h, maxSpeed: 1.5 };
  check('checkPlan finds a piece over 1.3x', checkPlan(fast, PILL).some(b => /1\.5x/.test(b)));
  const flashy = { ...h, flashes: [1, 1.2, 1.4, 1.6] };
  check('checkPlan finds 4 flashes in a second', checkPlan(flashy, PILL).some(b => /flashes/.test(b)));
  const gap = { ...h, beats: h.beats.filter(b => b.t < 2 || b.t > 5.5) };
  check('checkPlan finds a gap over 3 s', checkPlan(gap, PILL).some(b => /without a beat/.test(b)));
  const small = { ...h, reveals: h.reveals.map((r, i) => (i ? r : { ...r, share: 0.5 })) };
  check('checkPlan finds a creature under 55% of the width', checkPlan(small, PILL).some(b => /of the width/.test(b)));
}

// --- Crops --------------------------------------------------------------------------------------
{
  const c = cropFor({ mode: 'creature', anchor: union(EGG, ART), art: ART });
  check('creature crop: 9:16, inside the screen', Math.abs(c.h / c.w - 16 / 9) < 1e-3 && c.x >= 0 && c.y >= 0 && c.x + c.w <= 390 + 1e-6 && c.y + c.h <= 693 + 1e-6);
  check('creature crop: the picture is creatureShare of the width', Math.abs(ART.w / c.w - CLIP.zoom.creatureShare) < 1e-3);
  const a = cropFor({ mode: 'action', anchor: { x: 5, y: 190, w: 380, h: 480 } });
  check('action crop: a wide anchor gets the whole screen', a.w > 389 && a.x < 0.5);
  const b = boxUnder({ x: 100, y: 100, w: 100, h: 100 }, { scale: 1, rot: 3, dx: 0 });
  check('boxUnder: a rotated box gets a bigger bounding box', b.w > 100 && b.h > 100);
}

// --- Honest pops, chimes, best reveal ---------------------------------------------------------------
check('a common that is not new gets no pop', popFor({ rarity: 'common', isNew: false }) === null);
check('a common new species gets the new-species pop', popFor({ rarity: 'common', isNew: true })?.kind === 'new');
check('uncommon gets the uncommon pop, big', popFor({ rarity: 'uncommon', isNew: false })?.kind === 'uncommon' && popFor({ rarity: 'uncommon' }).size === 'big');
check('rare and above get the rare pop, with the new line when new', popFor({ rarity: 'epic', isNew: true })?.kind === 'rare' && popFor({ rarity: 'epic', isNew: true }).isNew);
check('chimes rise with rarity', chimeFor('common') === 'chimeCommon' && chimeFor('uncommon') === 'chimeUncommon' && chimeFor('legendary') === 'chimeRare');
check('best reveal: rarity first, then a new species', revealScore({ rarity: 'uncommon', isNew: false }) > revealScore({ rarity: 'common', isNew: true }) && revealScore({ rarity: 'common', isNew: true }) > revealScore({ rarity: 'common', isNew: false }));
check('pop overlay names', popKind({ kind: 'rare', isNew: true }, 2) === 'pop_rare_new_2' && popKind({ kind: 'new', isNew: true }, 0) === 'pop_new_0');

// --- The week's mix -------------------------------------------------------------------------------
{
  const m = weekMix(14, CONFIG.mix);
  const n = k => m.filter(x => x === k).length;
  check(`week mix for 14: ${n('hatch')} hatch, ${n('fusion')} fusion, ${n('dex')} dex (about 60/30/10)`, n('hatch') === 9 && n('fusion') === 4 && n('dex') === 1);
  check('week mix: never three of a kind in a row', !m.some((x, i) => i > 1 && x === m[i - 1] && x === m[i - 2]));
  check('week mix: 10 clips', weekMix(10, CONFIG.mix).length === 10);
}

// --- Burn: hook from 0, logo only on the end card, pops ------------------------------------------
{
  const ov = Object.fromEntries(KINDS.map(k => [k, `${k}.png`]));
  const argv = burnArgs({ master: 'm.mp4', ov, moment: 'hatch', pops: [{ t: 1.2, kind: 'uncommon', isNew: true }], out: 'o.mp4', duration: 8.6 });
  const fc = argv[argv.indexOf('-filter_complex') + 1];
  const end = endCardFrom(8.6);
  check('burn: the hook from frame 0 to its hold', argv.includes('hook_hatch.png') && fc.includes(`lt(t,${CLIP.hook.holdSec.toFixed(3)})`));
  check('burn: the end card (with the logo) only from the end card on', fc.includes(`gte(t,${end.toFixed(3)})`) && !argv.some(x => /logo/.test(x)));
  check('burn: the pop lands in three steps', ['pop_uncommon_new_0.png', 'pop_uncommon_new_1.png', 'pop_uncommon_new_2.png'].every(f => argv.includes(f)));
  check('burn: the sound is copied, not re-encoded', argv.join(' ').includes('-c:a copy'));
  check('burn: end card is the last 1.5 s', Math.abs(8.6 - end - CLIP.endCardSec) < 1e-6);
}

// --- Overlay probes -----------------------------------------------------------------------------
{
  const boxes = { hook_hatch: { x: 60, y: 150, w: 880, h: 200 }, pill: { x: 330, y: 1480, w: 280, h: 110 }, endLogo: { x: 160, y: 500, w: 760, h: 520 }, endBio: { x: 300, y: 1100, w: 400, h: 120 } };
  const p = overlayProbes(8.6, boxes, 'hatch');
  check('probes: the hook drawn at 0.3 s', p.some(([n, t, , d]) => /hook/.test(n) && t === 0.3 && d));
  check('probes: no title logo in the first 1.5 s', p.filter(([n, t, , d]) => /no title logo/.test(n) && t < 1.5 && !d).length === 2);
  check('probes: the logo-early box sits below the hook band and above the pop', p.filter(([n]) => /no title logo/.test(n)).every(([, , b]) => b.y >= 540 && b.y + b.h <= CLIP.pop.top));
  check('probes: the end card in the last second', p.filter(([n, t, , d]) => /end card/.test(n) && t > 8.6 - 1 && d).length === 2);
}

// --- Strings ------------------------------------------------------------------------------------
{
  const s = loadStrings();
  check('strings: every language has the hook lines and the pops', CLIP.langs.every(l => ['hatch', 'fusion', 'dex'].every(m => s.langs[l].hook[m]) && ['uncommon', 'rare', 'new'].every(k => s.langs[l].pop[k])));
  check('strings: EN hook lines as the brief wrote them', s.langs.EN.hook.hatch === 'WHAT HATCHES FROM YOURS?' && s.langs.EN.hook.fusion === 'GUESS WHAT THESE TWO MAKE' && s.langs.EN.hook.dex === '375 TO FIND. HOW MANY CAN YOU GET?');
  check('strings: ID and FIL still marked draft', s.langs.ID.draft === true && s.langs.FIL.draft === true);
}

// --- Probe and loudness checks, helpers -------------------------------------------------------------
const good = { width: 1080, height: 1920, fps: 30, codec: 'h264', pixFmt: 'yuv420p', duration: 8.6, hasAudio: true };
check('probe: a good file passes', checkProbe(good).length === 0);
check('probe: 6.5 s fails (brief 087: 7-10 s)', checkProbe({ ...good, duration: 6.5 }).length === 1);
check('probe: 10.5 s fails', checkProbe({ ...good, duration: 10.5 }).length === 1);
check('loudness: -14 LUFS, -2 dBTP passes', checkLoudness({ lufs: -14, truePeak: -2 }).length === 0);
check('loudness: -20 LUFS fails', checkLoudness({ lufs: -20, truePeak: -2 }).length === 1);
check('loudness: a clipping peak fails', checkLoudness({ lufs: -14, truePeak: 0.5 }).length === 1);
check('frameAt: the frame on screen at t', frameAt([{ t: 0 }, { t: 1 }, { t: 2 }], 1.5) === 1);
{
  const act = activity([{ t: 0 }, { t: 0.03 }, { t: 0.06 }, { t: 1 }, { t: 1.03 }]);
  check('activity: two runs of motion', act.active.length === 2);
  check('idleIn: one still stretch between them', idleIn(act, 0, 1.03).length === 1);
}

// --- Sounds -------------------------------------------------------------------------------------
for (const name of ['riser', 'thump', 'chimeCommon', 'chimeUncommon', 'chimeRare', 'whoosh', 'tap', 'crack', 'pop', 'sparkle', 'flip', 'chime', 'rise']) {
  check(`sound "${name}" is made by our code`, !!SOUNDS[name]);
}
{
  const s = SOUNDS.chimeRare(48000), u = SOUNDS.chimeUncommon(48000), c = SOUNDS.chimeCommon(48000);
  check('chimes: rare longer than uncommon longer than common', s.L.length > u.L.length && u.L.length > c.L.length);
  const mix = mixCues([{ t: 0.1, sfx: 'thump', gain: 1 }, { t: 0.1, sfx: 'chimeRare', gain: 1 }, { t: 0.6, sfx: 'riser', gain: 1 }], 2, 48000);
  let peak = 0; for (const v of mix.L) peak = Math.max(peak, Math.abs(v));
  check('mix: under 0.9 peak before loudness', peak <= 0.9 + 1e-6 && peak > 0.1);
}

console.log(failed ? `\nSELFTEST: ${failed} FAILED` : '\nSELFTEST: OK');
process.exit(failed ? 1 : 0);
