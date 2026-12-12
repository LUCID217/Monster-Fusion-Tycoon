// ============================================================================
// tools/clips/selftest.mjs: checks the pipeline's pure parts without a browser or ffmpeg.
//   node tools/clips/selftest.mjs
// Briefs 087, 098: the clip plan for each moment (7-10 s, first reveal by 1.5 s, the creature at
// least 55% of the width, beats in every window, no gap over 3 s, flashes, at most 1.3x, the
// best reveal last, the pill clear of the creature), the honest pops, the week's mix, the
// burn arguments (hook from 0, the logo only on the end card), the overlay probes, the
// strings, the probe and loudness checks and the synthesised sounds. Exits non-zero on any failure.
// ============================================================================

import { CLIP, CONFIG, weekMix, hookKeys } from './lib.mjs';
import { planClip, cropFor, eggCrop, frameAt } from './cut.mjs';
import { popFor, chimeFor, revealScore, activity, idleIn, union } from './recipes.mjs';
import { burnArgs, endCardFrom, popKind } from './burn.mjs';
import { letterTracks, match, musicFilter } from './music.mjs';
import { settleIndex } from './settle.mjs';
import { checkProbe, checkLoudness, checkPlan, overlayProbes, boxUnder } from './verify.mjs';
import { SOUNDS, mixCues, RISER_SEC } from './sfx/synth.mjs';
import { loadStrings, KINDS, POPS, POP_STEPS, HOOK_POOLS } from './overlays.mjs';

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
    events.push({ label: `egg ${i + 1}`, taps, revealAt, artAt, settledAt: artAt + 0.3, doneAt, boxes: { egg: EGG, art: ART, card: { x: 20, y: 170, w: 350, h: 353 } }, name: `Egg${i + 1}`, rarity, isNew });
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
    events.push({ label: `fusion ${i + 1}`, pairAt, fuseAt, progressAt, revealAt, artAt, settledAt: artAt + 1, endAt, name: `Kid${i + 1}`, rarity, isNew,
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
    events.push({ label: `species ${i + 1}`, kind: 'species', tapAt: t, openAt: t + 0.02, artAt: t + 0.25, settledAt: t + 0.7, endAt: t + 2.7, boxes: { art: { x: 46, y: 247, w: 298, h: 91 } }, name: `Sp${i + 1}`, rarity, isNew: false });
    t += 4.5;
  });
  return { moment: 'dex', frames: framesFor(100, t + 3), endT: t + 3, segments: [{ a: 100.5, b: t, label: 'dex' }], events, payoffT: t - 2 };
}

// One language's overlay boxes: the pill, and the pops as overlay.html draws them (growing down from their top).
const POP_BOXES = Object.fromEntries(POPS.flatMap(p => POP_STEPS.map((s, i) => [`pop_${p}_${i}`, { x: 540 - 275 * s, y: CLIP.pop.top.hatch, w: 550 * s, h: (/_new/.test(p) ? 122 : 74) * s }])));
const PILL = { pill: { x: 330, y: 1460, w: 280, h: 124 }, ...POP_BOXES };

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
  check(`${name}: passes the plan checks`, !bad.length, bad.join('; '));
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
  check('fusion: no timer and no odds piece', !plan.pieces.some(p => /timer|odds/.test(p.label)));
  check('fusion: frame 0 is the two parents, at least 70% of the width, each at least 40%', plan.frames[0].tiles?.length === 2 && plan.frame0.pairShare >= 0.7 && plan.frame0.share >= 0.4);
  check('fusion: the Fuse press is a beat on the parents, then a whip by 1.5 s', plan.beats[0].visual === 'punch' && plan.beats.some(b => b.visual === 'whip' && b.t < 1.5));
  const panel = { ...plan, panels: [{ a: 0, b: 1e9, box: { x: 0, y: 0, w: 390, h: 693 } }] };
  check('checkPlan finds the stat panel on screen', checkPlan(panel, PILL).some(b => /stat panel/.test(b)));
  const d = planClip(dexCap(['common', 'uncommon', 'common']));
  check('dex: frame 0 is a settled card, sharp, at least 55% of the width', d.frames[0].srcT >= d.reveals[0].settledAt && !d.frames[0].flash && !d.frames[0].blur && d.frame0.cardShare >= 0.55);
  const h = planClip(hatchCap([['common', true], ['uncommon', true], ['common', false], ['common', true], ['common', false]]));
  check('hatch: three eggs', h.reveals.length === 3);
  check('hatch: every reveal sharp for 1 s, the last for 1.2 s', h.reveals.every((r, i) => r.sharpSec >= (i === 2 ? 1.2 : 1)), h.reveals.map(r => r.sharpSec).join(', '));
  check('hatch: a hold past the footage stays on the last real frame', h.frames.every(f => !f.revealed || f.srcT <= h.pieces.find(p => p.label === f.piece).srcMax + 1e-6 || !h.pieces.find(p => p.label === f.piece).srcMax));
  const brief = { ...h, reveals: h.reveals.map((r, i) => (i ? r : { ...r, sharpSec: 0.6 })) };
  check('checkPlan finds a reveal that is too quick', checkPlan(brief, PILL).some(b => /sharp for 0\.60/.test(b)));
  check('checkPlan finds a pill over a game button', checkPlan(h, { ...PILL, pill: { x: 330, y: 1640, w: 280, h: 120 } }).some(b => /game button/.test(b)));
  const low = Object.fromEntries(Object.entries(POP_BOXES).map(([k, b]) => [k, { ...b, y: 1300 }]));
  check('checkPlan finds a pop over the game\'s text', checkPlan(h, { ...PILL, ...low }).some(b => /game's text/.test(b)));
  check('checkPlan finds a hook line over the game\'s text', checkPlan(h, { ...PILL, hook_hatch_1: { x: 100, y: 300, w: 880, h: 300 } }, 'hatch.1').some(b => /the hook line overlaps/.test(b)));
  check('checkPlan finds a small subject on frame 0', checkPlan({ ...h, frame0: { what: 'egg', share: 0.3 } }, PILL).some(b => /frame 0: egg 30%/.test(b)));
  check('hatch: frame 0 is mid-tap (the first tap\'s punch is on frame 0)', h.beats[0].visual === 'punch' && h.beats[0].t === 0);
  check('hatch: a rotation kick on each crack', h.beats.filter(b => b.visual === 'rotate').length >= 4);
  check('hatch: a pop never runs into the next egg', h.pops.every(p => !h.beats.some(b => b.visual === 'whip' && b.t > p.t && b.t < p.until - 1e-6)));
  check('hatch: a whip between eggs', h.beats.filter(b => b.visual === 'whip').length === h.reveals.length - 1);
  const f0 = h.frames[0], fr = h.frames[Math.round(h.reveals[0].t * 30)];
  check('hatch: frame 0 is cropped to the egg (zoomed in)', f0.crop.w < CONFIG.capture.viewport.width * 0.7);
  check('hatch: the reveal frame flashes and punches in', fr.flash > 0 && fr.scale > 1);
  const bad = checkPlan(h, { ...PILL, pill: { x: 200, y: 600, w: 600, h: 120 } });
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

// --- No game text in the egg frames (brief 100) -----------------------------------------------------
{
  // The Shop's lines around the egg card, as measured on the live game. Where W52 was captured (page not moved):
  const odds = { x: 23, y: 499.5, w: 332, h: 34, what: 'Radiant odds: rare 70%' };
  const before = [{ x: 23, y: 182, w: 71, h: 24, what: 'Eggs' }, { x: 34, y: 117, w: 100, h: 20, what: 'Coming up' }, { x: 96, y: 482, w: 244, h: 6, what: 'Radiant egg unlocks' }, odds];
  // ... and with the page scrolled to the gap between two sections:
  const after = [{ x: 136, y: 15, w: 43, h: 18, what: '249.9k' }, { x: 23, y: 101, w: 250, h: 17, what: 'Copies' }, { x: 23, y: 524, w: 71, h: 24, what: 'Eggs' }, { x: 23, y: 550, w: 311, h: 17, what: 'Hatch instantly' }];
  const egg = { x: 107.5, y: 264.7, w: 175, h: 175 };
  const capWith = noShow => { const c = hatchCap([['common', true], ['uncommon', true], ['common', false]]); c.events.forEach(e => { e.boxes.egg = egg; e.noShow = noShow; }); return c; };
  const isText = b => /game's text is in the egg frames/.test(b);
  // The old framing on purpose: planned without the boxes, then checked with them.
  const old = planClip(capWith(undefined));
  const oldBad = checkPlan({ ...old, pieces: old.pieces.map(p => (p.egg ? { ...p, noShow: before } : p)) }, PILL).filter(isText);
  check('no-show: the old framing fails over the odds line', oldBad.length === 3 && /Radiant odds/.test(oldBad[0]), oldBad.join('; '));
  if (oldBad.length) console.log(`    (old framing: ${oldBad[0]})`);
  const now = planClip(capWith(after));
  const nowBad = checkPlan(now, PILL);
  check('no-show: the new framing passes', !nowBad.length, nowBad.join('; '));
  check('no-show: the egg is at least 40% of the width', now.pieces.filter(p => p.noShow).every(p => p.egg.w / p.crop.w >= 0.4) && now.pieces.some(p => p.noShow));
  check('no-show: with text right against the egg card there is no crop, and the check fails', eggCrop(egg, before) === null && checkPlan(planClip(capWith(before)), PILL).some(isText));
  check('no-show: the reveals keep their framing', now.pieces.filter(p => p.mode === 'reveal').every((p, i) => p.crop.y === old.pieces.filter(q => q.mode === 'reveal')[i].crop.y));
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
check('rare, epic and legendary get their own pops, with the new line when new', popFor({ rarity: 'rare' })?.kind === 'rare' && popFor({ rarity: 'epic', isNew: true })?.kind === 'epic' && popFor({ rarity: 'epic', isNew: true }).isNew && popFor({ rarity: 'legendary' })?.kind === 'legendary' && popFor({ rarity: 'mythic' })?.kind === 'legendary');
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

// --- Hook pools and music (brief 098) ---------------------------------------------------------------
{
  const wk = weekMix(14, CONFIG.mix).map(moment => ({ moment, eggs: moment === 'hatch' ? 3 : null }));
  const keys = hookKeys(wk, HOOK_POOLS, () => true).map(x => x.key);
  const n = k => keys.filter(x => x === k).length;
  check('hooks: never the same line on neighbours', keys.every((k, i) => !i || k !== keys[i - 1]));
  check('hooks: the hatch lines spread evenly (2 or 3 each)', [1, 2, 3, 4].every(i => [2, 3].includes(n(`hatch.${i}`))), keys.join(' '));
  const short = hookKeys(wk, HOOK_POOLS, k => k !== 'fusion.2');
  check('hooks: a line that does not fit is skipped and noted', !short.some(x => x.key === 'fusion.2') && short.some(x => x.skipped.includes('fusion.2')));
  check('hooks: "3 EGGS" only on 3-egg clips', !hookKeys(wk.map(w => ({ ...w, eggs: 4 })), HOOK_POOLS, () => true).some(x => x.key === 'hatch.4'));
  check('music: a-, b-, c- names give the letters', letterTracks(['c-x.mp3', 'a-y.mp3', 'LICENCE.md']).tracks.map(t => t.letter).join('') === 'ac' && letterTracks(['a-y.mp3']).named);
  check('music: other names are lettered in order, and flagged', letterTracks(['z.mp3', 'm.mp3']).tracks[0].letter === 'a' && !letterTracks(['z.mp3', 'm.mp3']).named);
  const y = Float32Array.from({ length: 8000 }, (_, i) => Math.sin(i * i / 9000)), x = y.map(v => v * 0.5);
  const other = Float32Array.from({ length: 8000 }, (_, i) => Math.sin(i * 0.9));
  check('music: a track is found at its level, another is not', match(x, y, 20).r > 0.99 && Math.abs(match(x, y, 20).gainDb + 6.02) < 0.1 && match(x, other, 20).r < 0.5);
  check('music: the bed is never sped up', !/atempo|asetrate/.test(musicFilter({ start: 0, gainDb: -12 }, 5, 9, 7.5)));
  check('settle: the last change counts, not the first quiet stretch', settleIndex([40, 0.2, 43, 20, 0.4, 0]) === 4);
}

// --- Burn: hook from 0, logo only on the end card, pops ------------------------------------------
{
  const ov = Object.fromEntries(KINDS.map(k => [k, `${k}.png`]));
  const argv = burnArgs({ master: 'm.mp4', ov, moment: 'hatch', hookKey: 'hatch.2', pops: [{ t: 1.2, kind: 'uncommon', isNew: true }], out: 'o.mp4', duration: 8.6 });
  const fc = argv[argv.indexOf('-filter_complex') + 1];
  const end = endCardFrom(8.6);
  check('burn: the hook from frame 0 to its hold', argv.includes('hook_hatch_2.png') && fc.includes(`lt(t,${CLIP.hook.holdSec.toFixed(3)})`));
  check('burn: the end card (with the logo) only from the end card on', fc.includes(`gte(t,${end.toFixed(3)})`) && !argv.some(x => /logo/.test(x)));
  check('burn: the pop lands in three steps', ['pop_uncommon_new_0.png', 'pop_uncommon_new_1.png', 'pop_uncommon_new_2.png'].every(f => argv.includes(f)));
  check('burn: with no track the sound is copied, not re-encoded', argv.join(' ').includes('-c:a copy'));
  const bed = burnArgs({ master: 'm.mp4', ov, moment: 'hatch', hookKey: 'hatch.1', music: { file: 'a.mp3', start: 0.2, gainDb: -15 }, out: 'o.mp4', duration: 8.6 });
  const bf = bed[bed.indexOf('-filter_complex') + 1];
  check('burn: the music is mixed under the master\'s sound, from frame 0, faded over the end card', bed.includes('a.mp3') && bf.includes('[5:a]atrim=start=0.200') && bf.includes('afade=t=in:st=0:d=0.100') && bf.includes(`afade=t=out:st=${end.toFixed(3)}`) && bed.includes('[a]') && !/atempo|asetrate/.test(bf));
  check('burn: end card is the last 1.5 s', Math.abs(8.6 - end - CLIP.endCardSec) < 1e-6);
}

// --- Overlay probes -----------------------------------------------------------------------------
{
  const boxes = { hook_hatch_1: { x: 60, y: 150, w: 880, h: 200 }, pill: { x: 330, y: 1480, w: 280, h: 110 }, endLogo: { x: 160, y: 500, w: 760, h: 520 }, endBio: { x: 300, y: 1100, w: 400, h: 120 } };
  const p = overlayProbes(8.6, boxes, 'hatch.1');
  check('probes: the hook drawn at 0.3 s', p.some(([n, t, , d]) => /hook/.test(n) && t === 0.3 && d));
  check('probes: no title logo in the first 1.5 s', p.filter(([n, t, , d]) => /no title logo/.test(n) && t < 1.5 && !d).length === 2);
  check('probes: the logo-early box sits below the hook band and the pop', p.filter(([n]) => /no title logo/.test(n)).every(([, , b]) => b.y >= CLIP.pop.top.hatch + 180));
  check('probes: the end card in the last second', p.filter(([n, t, , d]) => /end card/.test(n) && t > 8.6 - 1 && d).length === 2);
}

// --- Strings ------------------------------------------------------------------------------------
{
  const s = loadStrings();
  check('strings: every language has the hook lines and the pops', CLIP.langs.every(l => ['hatch', 'fusion', 'dex'].every(m => HOOK_POOLS[m].every(n => s.langs[l].hook[m][n])) && ['uncommon', 'rare', 'epic', 'new'].every(k => s.langs[l].pop[k])));
  check('strings: EN hook lines as the brief wrote them', s.langs.EN.hook.hatch[1] === 'WHAT HATCHES FROM YOURS?' && s.langs.EN.hook.hatch[4] === '3 EGGS. WHICH IS CUTEST?' && s.langs.EN.hook.fusion[1] === 'GUESS WHAT THESE TWO MAKE' && s.langs.EN.hook.dex[1] === '375 TO FIND. HOW MANY CAN YOU GET?');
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
