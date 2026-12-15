// ============================================================================
// tools/clips/make.mjs: the one command (brief 060 step 7).
//
//   node tools/clips/make.mjs --week 2026-W50 --count 6 --seed 1
//
// capture → cut → overlays → burn → cover, contact sheet, hand-off table,
// manifest → self-check, into output/clips/<week>/ (gitignored).
//
// Options:
//   --capture-only   no ffmpeg needed: capture, overlays, cover.jpg, sheet.jpg, handoff.md
//                    and manifest.json (planned lengths); no MP4s, no self-check.
//   --reuse          use a clip's existing raw/capture.json instead of capturing again
//                    (cut a batch captured earlier with --capture-only).
//   --only 01,03     make only these clips of the week again (brief 100; same --week, --count and
//                    --seed as the week was made with). The other clips' files are not touched;
//                    the overlays, hand-off, sheet, manifest and _upload/ are rebuilt for the whole
//                    week. A clip that can't be made is dropped from the week, and said so.
//   --moments a,b,c  a fixed moment cycle instead of the week's mix (config.json mix).
//   --tries 2        captures per clip before giving up (default 4).
//   --plan plan.json a planned week (calm week, 15 Dec): { clips: [{ moment, hook, keeper, pick, clockDays }] } says, per
//                    clip, the moment, the hook line key, the keeper save (keepers.mjs) and what to film (scout.mjs).
//                    --count is then the plan's length. A clip that can't be made is dropped, and said so.
//   --resume         with --jobs: only the clips that are not finished yet (their raw/clip.json is missing); the rest stay.
//   --jobs 4         film and cut this many clips at once, each in its own process (--worker <n>, used by this file only).
// CLIP_PROFILE=calm-hd (run-calm-hd.sh): the calm HD shape (config.json profiles): 1080p60, CRF 15, 1x, no
// flash, kick or whip, EN only; --week is then a plain name (calm-hd). Every capture is stepped (capture.mjs).
// Brief 087 (the attention cut): 7-10 s; frame 0 is gameplay already moving, cropped to the
// action; the hook line from frame 0; the first reveal by 1.5 s; the creature at least 55% of
// the width at each reveal; attention beats (a visual change with its own sound) at least
// once in 0-2, 2-5 and 5-9 s; 1.3x on taps and reveals; the best reveal last; the 2C logo only
// on the end card (the last 1.5 s). The week's mix is about 60% hatch, 30% fusion, 10% Dex.
// Brief 098: 3-egg hatch clips, reveals held a second or more, fusions opening on their parents,
// a hook line per clip from a pool, and a music track per clip (tools/clips/music/, rotated);
// _music-test/ has clip 01 and the first fusion clip under every track (to listen to, not to post).
// clean.mjs frees the raw frames once the self-check passes.
// The text-free master is <id>/_master-no-text.mp4 (not a clip to watch or post).
// Also writes <id>/strip.jpg (frames at 0, 1, 2, 5 and 8 s of the EN file) and _upload/
// (the language files to post, flat).
// Files from an earlier run of the same week are never deleted: they are moved to
// _replaced/<date-time>/ with a REPLACED.md note before anything new is written.
// Without ffmpeg and ffprobe on PATH it stops before doing anything (unless --capture-only).
// ============================================================================

import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { CLIP, CONFIG, ROOT, playwright, rngFrom, args, run, weekMix, hookKeys } from './lib.mjs';
import { preflight } from './preflight.mjs';
import { CAPTURE, MOMENT_NAMES, TEST_KEEP_PAGE_TEXT, prepareSave, captureMoment, launchCaptureBrowser } from './capture.mjs';
import { planClip, frameAt, cutMaster } from './cut.mjs';
import { FitError } from './recipes.mjs';
import { settleCapture } from './settle.mjs';
import { listMusic } from './music.mjs';
import { renderOverlays, loadStrings, HOOK_POOLS, KINDS } from './overlays.mjs';
import { burnAll } from './burn.mjs';
import { verifyWeek, checkPlan } from './verify.mjs';

/** The contact strip times (brief 087): 0, 1, 2, 5 and 8 s, the last ones clamped to the clip. */
const STRIP_AT = [0, 1, 2, 5, 8];

const a = args();
const week = a.week;
if (!week || !(CLIP.profile ? /^[a-z0-9-]+$/ : /^\d{4}-W\d{2}$/).test(week)) { console.log('usage: node tools/clips/make.mjs --week 2026-W51 --count 14 --seed 1'); process.exit(1); }
const planFile = a.plan ? resolve(String(a.plan)) : null;
const wk = planFile ? JSON.parse(readFileSync(planFile, 'utf8')).clips : null;
const worker = a.worker ? Number(a.worker) : null, jobs = Math.max(1, Number(a.jobs ?? 1)), resume = !!a.resume;
const count = wk ? wk.length : Number(a.count ?? 6);
const seed = String(a.seed ?? 1);
const captureOnly = !!a['capture-only'];
const reuse = !!a.reuse;
const tries = Math.max(1, Number(a.tries ?? 4));   // captures per clip before giving up (--tries)
const only = a.only ? new Set(String(a.only).split(',').map(Number)) : null;
if (only && (captureOnly || ![...only].every(n => Number.isInteger(n) && n >= 1 && n <= count))) { console.log(`--only wants clip numbers from 1 to --count (${count}), and can't go with --capture-only`); process.exit(1); }
const plan = a.moments ? String(a.moments).split(',').map(s => s.trim()) : null;
for (const m of wk ? wk.map(c => c.moment) : plan || []) if (!MOMENT_NAMES.includes(m)) { console.log(`unknown moment ${m}`); process.exit(1); }
const moments = wk ? wk.map(c => c.moment) : plan ? Array.from({ length: count }, (_, i) => plan[i % plan.length]) : weekMix(count, CONFIG.mix);

// 1. Preflight: stop before anything if ffmpeg is missing (brief 060 step 2).
const pf = preflight();
pf.lines.forEach(l => console.log(l));
if (!pf.ok && !captureOnly) {
  console.log('\nPREFLIGHT: FAIL. ffmpeg and ffprobe must be on PATH. Nothing was captured.'
    + '\nInstall is Eugene\'s call; --capture-only runs the parts that need no ffmpeg.');
  process.exit(2);
}
const ffmpeg = pf.ok && !captureOnly;

const music = listMusic();
console.log(music.tracks.length ? `music: ${music.tracks.map(t => `${t.letter} = ${t.name}`).join(', ')}${music.licence ? '' : ' (no LICENCE.md)'}` : 'music: no tracks, clips are made without');

const weekDir = join(ROOT, 'output', 'clips', week);
mkdirSync(weekDir, { recursive: true });
const rel = p => relative(weekDir, p).replace(/\\/g, '/');
const clipId = n => `${week.startsWith('mft-') ? '' : 'mft-'}${week}-${String(n).padStart(2, '0')}-${moments[n - 1].replace(/^dex.*/, 'dex')}`;
// --only: the week as it stands, for the clips that stay.
const kept = only ? keptWeek() : null;
const replaced = captureOnly || worker || resume ? null : setAsideOld(weekDir, only && new Set([...only].map(clipId)));
if (replaced) console.log(`earlier files moved to ${rel(replaced.dir)} (${replaced.count} files; nothing deleted)`);
const started = Date.now();
const browser = await playwright().chromium.launch();        // overlays, drawing frames, the sheet
const capBrowser = await launchCaptureBrowser();             // captures only (real device pixels)
const clips = [], dropped = [];
let liveVersion = null;
let overlays = null;

try {
  // 2. Overlays, one set per language (they don't depend on the clip).
  const ovDir = join(weekDir, '_overlays');
  if (worker) overlays = Object.fromEntries(CLIP.langs.map(l => [l, Object.fromEntries(KINDS.map(k => [k, join(ovDir, `${l}_${k}.png`)]))]));
  else overlays = await renderOverlays(ovDir, browser);
  const boxes = JSON.parse(readFileSync(join(ovDir, 'boxes.json'), 'utf8'));
  console.log(`overlays: ${CLIP.langs.join(', ')}`);
  console.log(`moments: ${moments.join(', ')}`);

  // The hook line of each clip: its moment's pool in turn (brief 098).
  const fits = key => CLIP.langs.every(l => boxes[l].hookFits[key]);
  const hooks = wk ? wk.map(c => ({ key: c.hook, skipped: [] })) : hookKeys(moments.map(m => ({ moment: m, eggs: m === 'hatch' ? CONFIG.hatch.eggs[1] : null })), HOOK_POOLS, fits);

  // 3. Each clip: capture (or reuse), plan (captured again if it can't be cut to the shape), cut, burn, cover.
  if (wk) for (const { hook } of wk) if (!hook.startsWith('dex') && !fits(hook)) throw new Error(`the plan's hook line ${hook} does not fit its box in every language: pick another`);
  const spec = n => wk?.[n - 1] ?? {};
  if (jobs > 1 && !worker) await runWorkers();
  for (let n = 1; n <= count; n++) {
    if (worker && n !== worker) continue;
    const moment = moments[n - 1];
    const id = clipId(n);
    if (only && !only.has(n)) { if (kept.clips[id]) clips.push({ ...kept.clips[id], game: kept.boxes[id] }); continue; }
    const dir = join(weekDir, id);
    if (jobs > 1 && !worker) {
      const f = join(dir, 'raw', 'clip.json');
      if (existsSync(f)) clips.push(JSON.parse(readFileSync(f, 'utf8'))); else { dropped.push(id); console.log(`${id}: DROPPED, it could not be made`); }
      continue;
    }
    const rawDir = join(dir, 'raw');
    mkdirSync(dir, { recursive: true });
    const t0 = Date.now();
    let cap = null, cut = null;
    if (reuse && existsSync(join(rawDir, 'capture.json')) && existsSync(join(rawDir, 'frames'))) {
      cap = settleCapture(rawDir);
      liveVersion = cap.keeper?.schema ?? liveVersion;
      cut = planClip(cap);
      console.log(`${id}: reusing raw capture`);
    } else {
      // A live site can hiccup, and a capture can't always be cut to the shape (a fusion whose
      // best reveal is its first): capture again from a fresh keeper save, up to 4 times.
      for (let attempt = 1; ; attempt++) {
        const rng = rngFrom(`${seed}:${week}:${n}:${attempt}`);
        try {
          const prep = spec(n).keeper ? keeperOf(spec(n).keeper) : await prepareSave(capBrowser, rng, moment);
          liveVersion = prep.liveVersion;
          cap = await captureMoment(capBrowser, { moment, save: prep.save, rng, outDir: rawDir, pick: pickOf(spec(n)), clockShiftMs: (spec(n).clockDays ?? 0) * 86400e3 });
          cap.keeper = { creatures: prep.creatures, species: prep.discovered, schema: prep.liveVersion };
          writeFileSync(join(rawDir, 'capture.json'), JSON.stringify(cap, null, 1));
          if (pf.ok) cap = settleCapture(rawDir, cap);
          cut = planClip(cap);
          // (a test take of the tool keeps the page's text in the egg frames: the self-check at the end still fails it)
          const bad = [...new Set(CLIP.langs.flatMap(l => checkPlan(cut, boxes[l], hooks[n - 1].key)))].filter(b => !(TEST_KEEP_PAGE_TEXT && /game's text is in the egg frames|the egg is \d+% of the width/.test(b)));
          if (bad.length) throw new FitError(bad.join('; '));
          break;
        } catch (e) {
          console.log(`${id}: attempt ${attempt} ${e instanceof FitError ? 'does not fit the shape' : 'failed'}: ${e.message.split('\n')[0]}`);
          if (attempt < tries) continue;
          if (!only && !wk) throw e;
          cut = null; break;
        }
      }
      if (!cut) { dropped.push(id); console.log(`${id}: DROPPED, it could not be made`); continue; }
    }
    const captureSec = (Date.now() - t0) / 1000;
    const cover = join(dir, 'cover.jpg');
    const best = cut.reveals[cut.reveals.length - 1];
    const coverSrc = join(rawDir, 'frames', cap.frames[frameAt(cap.frames, cut.pieces.find(p => p.group === best.label && p.hold)?.a ?? cap.payoffT)].f); // the best reveal, full size, straight from the capture
    if (/\.png$/.test(coverSrc) && pf.ok) { const r = run('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-i', coverSrc, '-q:v', '2', cover]); if (!r.ok) throw new Error(`cover failed for ${id}: ${r.stderr.trim()}`); }
    else copyFileSync(coverSrc, cover);
    const files = { master: null, langs: {} };
    const t1 = Date.now();
    const { key: hookKey, skipped: hookSkipped } = hooks[n - 1];
    const track = music.tracks.length ? music.tracks[(n - 1) % music.tracks.length] : null;
    let strip = null, bed = null;
    if (ffmpeg) {
      const master = join(dir, CLIP.masterName);
      await cutMaster(rawDir, master, browser, cap);
      files.master = rel(master);
      const burnt = burnAll(master, overlays, id, { moment, hookKey, pops: cut.pops, reveals: cut.reveals, track });
      bed = burnt.music;
      for (const [lang, f] of Object.entries(burnt.files)) files.langs[lang] = rel(f);
      // The listening test (brief 098): clip 01 and the first fusion clip, EN, under every track.
      if (music.tracks.length && !CLIP.profile && (n === 1 || (moment === 'fusion' && !moments.slice(0, n - 1).includes('fusion')))) {
        const testDir = join(weekDir, '_music-test');
        mkdirSync(testDir, { recursive: true });
        for (const tr of music.tracks) burnAll(master, overlays, id, { moment, hookKey, pops: cut.pops, reveals: cut.reveals, track: tr, langs: ['EN'], name: l => join(testDir, `${id}_${l}_music-${tr.letter}.mp4`) });
      }
      strip = stripOf(join(dir, `${id}_EN.mp4`), join(dir, 'strip.jpg'), cut.total);
    }
    const sounds = {};
    for (const c of cut.cues) sounds[c.sfx] = (sounds[c.sfx] || 0) + 1;
    clips.push({
      id, moment, hookKey, hookSkipped, music: bed ? { letter: bed.letter, name: bed.name, gainDb: bed.gainDb, makeupDb: bed.makeupDb, stingLufs: bed.stingLufs } : null, angle: cap.angle, shows: cap.shows, keeper: cap.keeper || null,
      durationSec: +cut.total.toFixed(2), pieces: cut.pieces.map(p => `${p.label} ${p.speed}x ${(p.out1 - p.out0).toFixed(2)} s`),
      hookSec: [0, CLIP.hook.holdSec], pillFromSec: CLIP.pillFromSec, endCardFromSec: +cut.endCardFrom.toFixed(2),
      firstRevealSec: cut.reveals[0]?.t ?? null, reveals: cut.reveals.map(r => ({ t: r.t, name: r.name, rarity: r.rarity, isNew: r.isNew, widthShare: r.share, pop: r.pop?.kind ?? null, sharpSec: r.sharpSec, holdSec: r.holdSec })),
      best: { name: best.name, rarity: best.rarity, isNew: best.isNew },
      beats: cut.beats.map(b => ({ t: +b.t.toFixed(2), visual: b.visual, sound: b.sfx.map(x => x[0]).join(' + ') })),
      frame0: cut.frame0, maxSpeed: cut.maxSpeed, holdBeforeEndSec: cut.holdBeforeEnd,
      capture: { method: cap.method ?? 'cdp-screencast', stepped: !!cap.stepped, msPerFrame: cap.msPerFrame ?? null, filmSec: cap.filmSec ?? null, frames: cap.frames.length, repeats: cap.repeats ?? null }, holds: cut.holds,
      sounds, captureSec: +captureSec.toFixed(1), encodeSec: +((Date.now() - t1) / 1000).toFixed(1),
      game: { frame0: cut.frame0, reveals: cut.reveals.map(r => ({ label: r.label, creature: r.box, text: r.text, buttons: r.buttons })) },
      cover: rel(cover), strip: strip ? rel(strip) : null, files,
    });
    console.log(`${id}: ${cut.total.toFixed(1)} s, first reveal ${cut.reveals[0].t.toFixed(2)} s, sharp ${cut.reveals.map(r => r.sharpSec.toFixed(2)).join(' / ')} s, hook ${hookKey}, music ${track?.letter ?? 'none'}, ${cut.beats.length} beats, best ${best.name} (${best.rarity}${best.isNew ? ', new' : ''}), capture ${captureSec.toFixed(0)} s${ffmpeg ? `, ${Object.keys(files.langs).length} language files` : ' (no ffmpeg: not cut)'}`);
  }

  if (worker) {
    if (clips[0]) writeFileSync(join(weekDir, clips[0].id, 'raw', 'clip.json'), JSON.stringify(clips[0], null, 1));
    await browser.close(); await capBrowser.close();
    process.exit(clips[0] ? 0 : 1);
  }

  // The game's own text, buttons and frame-0 subject per clip (clip px), beside the overlay boxes.
  boxes.clips = Object.fromEntries(clips.map(c => [c.id, c.game]));
  writeFileSync(join(ovDir, 'boxes.json'), JSON.stringify(boxes, null, 1));
  for (const c of clips) delete c.game;

  // 4. Contact sheet: one row per clip, the EN file at 0, 1, 2, 5 and 8 s.
  if (ffmpeg) await contactSheet(browser, clips, join(weekDir, 'sheet.jpg'));
} finally {
  await browser.close();
  await capBrowser.close();
}

// 5. The upload set: this week's language files to post, flat (config.json upload.langs).
if (ffmpeg) {
  const up = join(weekDir, '_upload');
  mkdirSync(up, { recursive: true });
  for (const c of clips) for (const l of CONFIG.upload.langs) copyFileSync(join(weekDir, c.files.langs[l]), join(up, `${c.id}_${l}.mp4`));
}

// 6. Hand-off table and manifest.
writeFileSync(join(weekDir, 'handoff.md'), handoff(clips));
const manifest = {
  week, seed, count, created: new Date().toISOString(),
  source: CAPTURE.url, liveSaveSchema: liveVersion, captureMethod: `stepped clock (one lossless PNG per 1/60 s of game time) at ${CAPTURE.viewport.width}x${CAPTURE.viewport.height} CSS px, device scale ${CAPTURE.deviceScaleFactor}`, profile: CLIP.profile ?? 'weekly', fps: CLIP.fps, encode: CONFIG.encode,
  mix: wk ? 'planned' : plan ? `fixed cycle ${plan.join(',')}` : CONFIG.mix, moments,
  shape: { minSec: CLIP.minSec, maxSec: CLIP.maxSec, hook: CLIP.hook, firstRevealBySec: CLIP.firstRevealBySec, zoom: CLIP.zoom, speed: CLIP.speed, pillFromSec: CLIP.pillFromSec, endCardSec: CLIP.endCardSec, beats: CLIP.beats },
  brand: { logo: 'tools/clips/brand/logo_2C.png (end card only)', watermark: 'tools/clips/brand/watermark_ets.png', madeBy: 'node tools/brand/make_logo.mjs --clip-assets tools/clips/brand' },
  audio: { ...CLIP.audio, source: 'tools/clips/sfx/synth.mjs (generated by our own code, no samples)' },
  music: { tracks: music.tracks.map(({ letter, name }) => ({ letter, name })), namedByEugene: music.named, licenceFile: music.licence, missing: music.tracks.length < 3 || !music.licence, rotation: 'clip order' },
  replaced: replaced ? rel(replaced.dir) : null, ...(only ? { remade: [...only].map(clipId).filter(id => !dropped.includes(id)), firstMade: kept.manifest.firstMade ?? kept.manifest.created } : {}), ...(dropped.length ? { dropped } : {}),
  cut: ffmpeg, runSec: +((Date.now() - started) / 1000).toFixed(1),
  clips,
};
writeFileSync(join(weekDir, 'manifest.json'), JSON.stringify(manifest, null, 1));
console.log(`batch: ${clips.length} clips in ${(manifest.runSec / 60).toFixed(1)} min, ${mb(weekDir)} MB → ${weekDir}`);

// 7. Self-check.
if (ffmpeg) {
  const v = verifyWeek(weekDir);
  v.lines.filter(l => !l.startsWith('ok')).forEach(l => console.log(l));
  for (const c of clips) console.log(`${c.id}: ${c.durationSec} s · first reveal ${c.firstRevealSec} s · beats ${c.beats.map(b => `${b.t} ${b.visual}`).join(', ')}`);
  console.log(`checked ${v.lines.filter(l => /\.mp4/.test(l)).length} files`);
  console.log(v.ok ? 'SELF-CHECK: OK' : 'SELF-CHECK: FAIL');
  process.exit(v.ok ? 0 : 1);
} else {
  console.log('SELF-CHECK: SKIPPED (no MP4s without ffmpeg)');
  process.exit(captureOnly && pf.ok ? 0 : 3);
}

// --- helpers ------------------------------------------------------------------------------

/** A planned clip's keeper save (a file beside the plan), as prepareSave() returns one. */
function keeperOf(file) {
  const text = readFileSync(join(dirname(planFile), file), 'utf8'), s = JSON.parse(text);
  return { save: text, liveVersion: s.version, creatures: Object.keys(s.creatures).length, discovered: Object.keys(s.discovered).length };
}
/** What to film, with any save files it names read in (growup: one per age). */
function pickOf({ pick = null }) {
  return pick?.saves ? { ...pick, saves: Object.fromEntries(Object.entries(pick.saves).map(([k, f]) => [k, readFileSync(join(dirname(planFile), f), 'utf8')])) } : pick;
}
/** --jobs: every clip in its own process, `jobs` at a time; each leaves raw/clip.json (its manifest row). */
async function runWorkers() {
  const todo = Array.from({ length: count }, (_, i) => i + 1).filter(n => !only || only.has(n)).filter(n => !resume || !existsSync(join(weekDir, clipId(n), 'raw', 'clip.json')));
  const argv = ['--week', week, '--seed', seed, '--tries', String(tries), ...(wk ? ['--plan', planFile] : ['--count', String(count), ...(plan ? ['--moments', plan.join(',')] : [])])];
  const one = n => new Promise(done => {
    const f = join(weekDir, clipId(n), 'raw', 'clip.json');
    if (existsSync(f)) renameSync(f, `${f}.old`);
    const p = spawn(process.execPath, [fileURLToPath(import.meta.url), ...argv, '--worker', String(n), ...(reuse ? ['--reuse'] : [])], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    const say = b => String(b).split('\n').filter(l => l.includes(clipId(n)) || /Error/.test(l)).forEach(l => console.log(l.trimEnd()));
    p.stdout.on('data', say); p.stderr.on('data', say); p.on('close', done);
  });
  await Promise.all(Array.from({ length: jobs }, async () => { while (todo.length) await one(todo.shift()); }));
}

/** --only: the week's manifest and game boxes, refused when the week was made with other settings. */
function keptWeek() {
  const read = f => JSON.parse(readFileSync(join(weekDir, f), 'utf8'));
  if (!existsSync(join(weekDir, 'manifest.json'))) { console.log(`--only: no manifest.json in ${weekDir}; make the whole week first`); process.exit(1); }
  const m = read('manifest.json');
  if (String(m.seed) !== seed || m.count !== count || m.moments.join() !== moments.join()) { console.log(`--only: the week was made with --count ${m.count} --seed ${m.seed}; use the same`); process.exit(1); }
  return { manifest: m, clips: Object.fromEntries(m.clips.map(c => [c.id, c])), boxes: read(join('_overlays', 'boxes.json')).clips ?? {} };
}

/**
 * Move an earlier run's outputs (MP4s, covers, strips, sheet, hand-off, manifest, overlays, the
 * upload set) to _replaced/<date-time>/, keeping the folder layout, and leave a REPLACED.md note
 * there. The raw captures stay where they are (--reuse cuts them again). Returns null when there
 * was nothing to move. ids (--only): just these clips' files (with the capture.json and cut.json
 * they came from) and the whole-week pages; overlays are drawn again in place.
 */
function setAsideOld(dir, ids = null) {
  const moves = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === '_replaced') continue;
    if (!e.isDirectory()) { if (['handoff.md', 'manifest.json', 'sheet.jpg'].includes(e.name)) moves.push(e.name); continue; }
    if (ids) {
      if (['_upload', '_music-test'].includes(e.name)) for (const f of readdirSync(join(dir, e.name))) if ([...ids].some(id => f.startsWith(`${id}_`))) moves.push(join(e.name, f));
      if (!ids.has(e.name)) continue;
      for (const f of ['capture.json', 'cut.json']) if (existsSync(join(dir, e.name, 'raw', f))) moves.push(join(e.name, 'raw', f));
    } else if (['_overlays', '_upload', '_music-test'].includes(e.name)) { moves.push(e.name); continue; }
    for (const f of readdirSync(join(dir, e.name))) if (/\.(mp4|jpg)$/.test(f)) moves.push(join(e.name, f));
  }
  if (!moves.length) return null;
  let old = null;
  try { old = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')); } catch { /* no manifest: the note says less */ }
  const stamp = new Date().toISOString().replace(/:/g, '').replace(/\..+$/, '');
  const dest = join(dir, '_replaced', stamp);
  for (const m of moves) { mkdirSync(join(dest, m, '..'), { recursive: true }); renameSync(join(dir, m), join(dest, m)); }
  const lengths = old?.clips?.filter(c => !ids || ids.has(c.id)).map(c => `- ${c.id}: ${c.durationSec} s`).join('\n') || '- (no manifest)';
  writeFileSync(join(dest, 'REPLACED.md'), `# Replaced ${stamp}

These files were made on ${old?.created?.slice(0, 10) ?? 'an earlier run'} and were **replaced** by a new cut of the same week (make.mjs).
They are kept, not deleted. Do not post them.

${lengths}
`);
  return { dir: dest, count: moves.length };
}

function mb(dir) {
  let n = 0;
  const walk = d => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) walk(p); else n += statSync(p).size; } };
  walk(dir);
  return (n / 1024 / 1024).toFixed(1);
}

/** A strip of the file's frames at STRIP_AT (each 270 px wide), from one ffmpeg run. */
function stripOf(file, out, total) {
  const at = STRIP_AT.map(t => Math.min(t, total - 0.05));
  const sel = at.map(t => `eq(n\\,${Math.round(t * CLIP.fps)})`).join('+');
  const r = run('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-i', file, '-vf', `select='${sel}',scale=270:-1,tile=${at.length}x1`, '-frames:v', '1', '-fps_mode', 'passthrough', '-q:v', '3', out]);
  if (!r.ok) throw new Error(`contact strip failed for ${file}: ${r.stderr.trim()}`);
  return out;
}

async function contactSheet(browser, list, out) {
  const label = 250, w = 270 * STRIP_AT.length, h = 480;
  const page = await browser.newPage({ viewport: { width: label + w, height: Math.max(1, list.length) * (h + 8) + 30 }, deviceScaleFactor: 1 });
  const url = f => 'data:image/jpeg;base64,' + readFileSync(join(weekDir, f)).toString('base64');
  const esc = s => String(s ?? '').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const rows = list.filter(c => c.strip).map(c => `<div style="display:flex;margin-bottom:8px">
    <div style="width:${label - 16}px;padding:8px;font:13px/1.35 Segoe UI,Arial;color:#2A2238">
      <b>${esc(c.id)}</b><br>${esc(c.moment)} · ${c.durationSec} s<br>first reveal ${c.firstRevealSec} s<br><br>
      <span style="color:#6b5a7a">ends on:</span> ${esc(c.best.name)} (${esc(c.best.rarity)}${c.best.isNew ? ', new species' : ''})<br><br>
      <span style="color:#6b5a7a">${c.beats.length} beats</span></div>
    <img src="${url(c.strip)}" style="width:${w}px;height:${h}px"></div>`).join('');
  await page.setContent(`<body style="margin:0;background:#f4eef8"><div style="font:bold 14px Segoe UI,Arial;color:#2A2238;padding:6px 8px">EN files at ${STRIP_AT.join(', ')} s</div>${rows}</body>`);
  await page.waitForTimeout(200);
  await page.screenshot({ path: out, type: 'jpeg', quality: 85, fullPage: true });
  await page.close();
}

/** What the hand-off says about the music (brief 098 step 9). */
function musicNote() {
  const n = music.tracks.length;
  if (!n) return '**music: only 0 track(s) supplied**, so there is no music under these clips.';
  return `Music bed, about ${CLIP.music.belowStingDb} dB under the reveal sting, rotated in clip order: ${music.tracks.map(t => `${t.letter} = ${t.name}`).join('; ')}.${n < 3 ? ` **music: only ${n} track(s) supplied.**` : ''}${music.named ? '' : ' The files have no a-/b-/c- names, so the letters follow the file names in order.'}${music.licence ? '' : ' **No LICENCE.md beside the tracks: the licence, author and page of each track are not recorded yet.**'}`;
}

/** Which hook lines were skipped because they don't fit in every language (brief 098 step 10). */
function hookNote(list) {
  const skipped = [...new Set(list.flatMap(c => (c.hookSkipped ?? []).filter(k => k !== c.hookKey)))];
  return skipped.length ? `**Hook lines skipped** (too long for the hook box at full size in at least one language, so the next line in the pool was used): ${skipped.map(k => `hook.${k}`).join(', ')}.` : 'Every hook line in the pools fits its box in every language.';
}

/** What a planned clip shows, in words. */
function plannedRow(c, shown) {
  const s = c.shows;
  if (s.bout) return `${s.bout.you} beats ${s.bout.rival} in a ${s.bout.seconds} s bout: an exchange, the last blow and the win`;
  if (s.grown) return `${s.grown.name} (${s.grown.rarity}) at Lv ${Object.values(s.grown.levels).join(', ')}: baby, kid, teen; trained in ${s.grown.fights.replace(/^\S+: /, '')}`;
  if (s.pages) return `${s.opened}'s card, then across the ${s.pages.join(' and ')} pages; count ${s.dexCount}`;
  const made = (s.fusions ?? []).map(f => `${f.parents.join(' + ')} → ${f.child.name} (${f.child.rarity}${f.child.isNew ? ', new species' : ''})`).join('; ');
  return `${made || shown}${s.dexCount ? `; the Dex count goes ${s.dexCount}` : ''}`;
}

function handoff(list) {
  const strings = loadStrings();
  const drafts = CLIP.langs.filter(l => strings.langs[l].draft);
  const done = list.length && list[0].files.master ? CLIP.langs.map(l => (strings.langs[l].draft ? `${l} (draft strings)` : l)).join(', ') : 'none yet (not cut: ffmpeg missing)';
  const table = `
| id | game | type | hook key | music | reveal holds (sharp s) | source | languages done | file paths | hook or angle | real-gameplay check | CTA pill and end card present | anything unchecked |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
`;
  const head = wk ? `# Clips ${week}: hand-off (ets-creative)

Made by \`bash tools/clips/run-calm-week.sh ${week} <plan.json>\` on ${new Date().toISOString().slice(0, 10)}, profile ${CLIP.profile ?? 'weekly'}, languages ${CLIP.langs.join(', ')}.
Source: the live game (${CAPTURE.url}), a throwaway browser per clip, real taps on the real UI, filmed on a stepped clock (one lossless picture per 1/60 s of game time).
Nothing here has been posted or scheduled. Every sound effect is synthesised by our own code (tools/clips/sfx/). ${musicNote()}

**Shape (calm-hd):** about 11-12 s at ${CLIP.fps} fps, everything at 1x, plain cuts, a slow push-in, no flash, whip, kick or speed ramp; a creature big and sharp at frame 0; the hook line for ${CLIP.hook.holdSec} s; the pill from ${CLIP.pillFromSec} s; the 2C logo on the end card only (the last ${CLIP.endCardSec} s). The den's reveal plays its fade-in three times in the live game: only the last one is shown.
**What was chosen, and what was not changed:** the parents were picked beforehand for what they really make (a fusion is sealed by its parents, and the capture stops if the game makes anything else), so the week has more high rarities than a player would see in a row. The keeper saves were built by playing: eggs hatched with a topped-up purse, and the growing-up creatures raised to Lv 11 by real sparring wins with the page's clock moved on over days. The bouts shown are ones that were won.
**One thing is covered up:** under a fusion's reveal card the page is drawn plain, so the den's next heading is not cut off mid-word.
**Rarity pops are the game's own** rarity and new-species flag. Where a language has no line for a rarity yet (LEGENDARY! is EN only), its file shows the new-species line alone.
**There are no hook lines yet for sparring or growing up**, so those clips borrow a line from the Dex and hatch pools.

**Watch and post the language files (\`<id>_<LANG>.mp4\`).** Each clip folder also has \`_master-no-text.mp4\` (the source: don't post it), \`cover.jpg\` and \`strip.jpg\` (the EN file at ${STRIP_AT.join(', ')} s). \`_check/\` has full-size stills of every shot.
${table}` : `# Clips ${week}: hand-off (ets-creative)

Made by \`node tools/clips/make.mjs --week ${week} --count ${count} --seed ${seed}${only ? ` --only ${a.only}` : ''}\` on ${new Date().toISOString().slice(0, 10)}${only ? ` (the other clips on ${(kept.manifest.firstMade ?? kept.manifest.created).slice(0, 10)})` : ''}.
Source: the live game (${CAPTURE.url}), a throwaway browser per clip, real taps on the real UI, captured at ${CAPTURE.viewport.width}×${CAPTURE.viewport.height} CSS px in real device pixels (×${CAPTURE.deviceScaleFactor}).
Nothing here has been posted or scheduled. Every sound effect is synthesised by our own code (tools/clips/sfx/). ${musicNote()}

**Shape (brief 087, the attention cut):** gameplay already moving at frame 0, cropped to the action; the hook line from frame 0 for ${CLIP.hook.holdSec} s; the first reveal by ${CLIP.firstRevealBySec} s; the creature at least ${Math.round(CLIP.zoom.minShare * 100)}% of the width at every reveal; a beat (a visual change with its own sound) at least once in 0-2, 2-5 and 5-9 s; taps, cracks and reveal animations at ${CLIP.speed.action}x (sounds stay on their events, never pitched up; the fusion timer and the odds are not shown); the best reveal last; the 2C logo only on the end card (the last ${CLIP.endCardSec} s).
**Brief 098:** hatch clips have 3 eggs; every reveal holds at least ${CLIP.reveal.minSharpSec} s sharp (the last at least ${CLIP.reveal.minSharpLastSec} s); a hold longer than the footage stays on the game's last, still frame; fusion clips open on the two parents and never show the odds panel or the progress bar; the Dex clip opens on a settled card.
${hookNote(list)}
**Rarity pops are the game's own:** a pop only for uncommon and above or a new species, with the rarity and new-species flag read from the game's reveal card.
**${drafts.join(' and ')} strings (hook lines, pops, CTA) are drafts, not native-checked.**

**Watch and post the language files (\`<id>_<LANG>.mp4\`).** \`_upload/\` has this week's ${CONFIG.upload.langs.join(', ')} files, flat. Each clip folder also has \`_master-no-text.mp4\` (the source for the language files: don't post it) and \`strip.jpg\` (the EN file at ${STRIP_AT.join(', ')} s).

| id | game | type | hook key | music | reveal holds (sharp s) | source | languages done | file paths | hook or angle | real-gameplay check | CTA pill and end card present | anything unchecked |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
`;
  const rows = list.map(c => {
    const paths = c.files.master
      ? [...CLIP.langs.map(l => `\`${c.files.langs[l]}\``), `\`${c.cover}\``, `\`${c.strip}\``, `(source, not for posting: \`${c.files.master}\`)`].join('<br>')
      : `\`${c.cover}\` (MP4s not made yet)`;
    const hook = `"${strings.langs.EN.hook[c.hookKey.split('.')[0]][c.hookKey.split('.')[1]]}"`;
    const shown = c.reveals.map(r => `${r.name} (${r.rarity}${r.isNew ? ', new species' : ''})`).join(' → ');
    const unchecked = [...(drafts.length ? [`${drafts.join(' and ')} strings not native-checked`] : []), 'not watched on a phone yet'];
    if (wk) {
      const row = plannedRow(c, shown);
      if (c.reveals.some(r => r.pop === 'legendary')) unchecked.push(`no LEGENDARY! line yet in ${CLIP.langs.filter(l => !strings.langs[l].pop.legendary).join(', ')}`);
      if (!c.hookKey.startsWith(c.moment.slice(0, 3))) unchecked.push('borrowed hook line');
      return `| ${c.id} | Monster Fusion Tycoon | ${c.moment} (${c.durationSec} s) | ${c.hookKey} | ${c.music?.letter ?? 'none'} | ${c.reveals.map(r => r.sharpSec.toFixed(2)).join(' / ')} | live site, scripted capture | ${done} | ${paths} | ${hook}; calm. ${row} | yes: real game, real taps, 1x; cuts drop the waits | yes, burnt in (hook 0-${CLIP.hook.holdSec} s, watermark, pill from ${c.pillFromSec} s, end card from ${c.endCardFromSec} s) | ${unchecked.join('; ')} |`;
    }
    for (const r of c.reveals) if (r.pop === 'legendary') unchecked.push(`no LEGENDARY! line yet in ${CLIP.langs.filter(l => !strings.langs[l].pop.legendary).join(', ')}: those files show the new-species line alone`);
    if (!c.files.master) unchecked.push('MP4s not cut (ffmpeg missing)');
    return `| ${c.id} | Monster Fusion Tycoon | ${c.moment} (${c.durationSec} s) | ${c.hookKey} | ${c.music?.letter ?? 'none'} | ${c.reveals.map(r => r.sharpSec.toFixed(2)).join(' / ')} | live site, scripted capture | ${done} | ${paths} | ${hook}; ${c.angle}. Reveals: ${shown}; ends on the best | yes: real game, real taps; cuts drop waits (the fusion timer, still screens); ${c.moment === 'fusion' ? 'the parents are two zoomed crops of their own den cards; ' : ''} taps and reveals at ${c.maxSpeed}x at most; eggs or species reordered so the best is last, each one real; keeper save built by hatching eggs in the game with a topped-up purse | ${c.files.master ? `yes, burnt in (hook 0-${CLIP.hook.holdSec} s, watermark, pill from ${c.pillFromSec} s, end card with the 2C logo from ${c.endCardFromSec} s)` : 'overlays rendered, not burnt in yet'} | ${unchecked.join('; ')} |`;
  });
  const beatLists = list.map(c => `### ${c.id} (${c.durationSec} s)

Hook ${c.hookKey} · music ${c.music?.letter ?? 'none'} · reveals: ${c.reveals.map(r => `${r.name} at ${r.t.toFixed(2)} s, sharp for ${r.sharpSec.toFixed(2)} s`).join('; ')}

${c.strip ? `![contact strip: 0, 1, 2, 5, 8 s](${c.strip})\n\n` : ''}| time | visual | sound |
|---|---|---|
${c.beats.map(b => `| ${b.t.toFixed(2)} s | ${b.visual} | ${b.sound} |`).join('\n')}
`).join('\n');
  return head + rows.join('\n') + `\n\n## Beat lists and contact strips\n\n${CLIP.calm ? 'Every beat is a visual change with its own sound: punch, a small punch-in; cut, a plain cut; reveal, the punch-in with the rarity ring and pop; endcard, the end card.' : `Every beat is a visual change with a new sound on a real event in the capture. punch: a punch-in on a tap or press; rotate: a ${CLIP.beats.rotate.deg}° kick on a crack; whip: a slide between eggs, rounds or pages; flash: a ${CLIP.beats.flash.frames}-frame white flash on a reveal (with the rarity ring and pop when it earns one); endcard: the end card.`}\n\n${beatLists}`;
}
