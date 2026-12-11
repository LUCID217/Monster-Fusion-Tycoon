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
//   --moments a,b,c  the moment cycle (default hatch,fusion,dex).
//   --moments a,b,c  a fixed moment cycle instead of the week's mix (config.json mix).
// Brief 087 (the attention cut): 7-10 s; frame 0 is gameplay already moving, cropped to the
// action; the hook line from frame 0; the first reveal by 1.5 s; the creature at least 55% of
// the width at each reveal; attention beats (a visual change with its own sound) at least
// once in 0-2, 2-5 and 5-9 s; 1.3x on taps and reveals; the best reveal last; the 2C logo only
// on the end card (the last 1.5 s). The week's mix is about 60% hatch, 30% fusion, 10% Dex.
// The text-free master is <id>/_master-no-text.mp4 (not a clip to watch or post).
// Also writes <id>/strip.jpg (frames at 0, 1, 2, 5 and 8 s of the EN file) and _upload/
// (the language files to post, flat).
// Files from an earlier run of the same week are never deleted: they are moved to
// _replaced/<date-time>/ with a REPLACED.md note before anything new is written.
// Without ffmpeg and ffprobe on PATH it stops before doing anything (unless --capture-only).
// ============================================================================

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { CLIP, CONFIG, ROOT, playwright, rngFrom, args, run, weekMix } from './lib.mjs';
import { preflight } from './preflight.mjs';
import { CAPTURE, MOMENT_NAMES, prepareSave, captureMoment, launchCaptureBrowser } from './capture.mjs';
import { planClip, frameAt, cutMaster } from './cut.mjs';
import { FitError } from './recipes.mjs';
import { renderOverlays, loadStrings } from './overlays.mjs';
import { burnAll } from './burn.mjs';
import { verifyWeek, checkPlan } from './verify.mjs';

/** The contact strip times (brief 087): 0, 1, 2, 5 and 8 s, the last ones clamped to the clip. */
const STRIP_AT = [0, 1, 2, 5, 8];

const a = args();
const week = a.week;
if (!week || !/^\d{4}-W\d{2}$/.test(week)) { console.log('usage: node tools/clips/make.mjs --week 2026-W51 --count 14 --seed 1'); process.exit(1); }
const count = Number(a.count ?? 6);
const seed = String(a.seed ?? 1);
const captureOnly = !!a['capture-only'];
const reuse = !!a.reuse;
const plan = a.moments ? String(a.moments).split(',').map(s => s.trim()) : null;
for (const m of plan || []) if (!MOMENT_NAMES.includes(m)) { console.log(`unknown moment ${m}`); process.exit(1); }
const moments = plan ? Array.from({ length: count }, (_, i) => plan[i % plan.length]) : weekMix(count, CONFIG.mix);

// 1. Preflight: stop before anything if ffmpeg is missing (brief 060 step 2).
const pf = preflight();
pf.lines.forEach(l => console.log(l));
if (!pf.ok && !captureOnly) {
  console.log('\nPREFLIGHT: FAIL. ffmpeg and ffprobe must be on PATH. Nothing was captured.'
    + '\nInstall is Eugene\'s call; --capture-only runs the parts that need no ffmpeg.');
  process.exit(2);
}
const ffmpeg = pf.ok && !captureOnly;

const weekDir = join(ROOT, 'output', 'clips', week);
mkdirSync(weekDir, { recursive: true });
const rel = p => relative(weekDir, p).replace(/\\/g, '/');
const replaced = captureOnly ? null : setAsideOld(weekDir);
if (replaced) console.log(`earlier files moved to ${rel(replaced.dir)} (${replaced.count} files; nothing deleted)`);
const started = Date.now();
const browser = await playwright().chromium.launch();        // overlays, drawing frames, the sheet
const capBrowser = await launchCaptureBrowser();             // captures only (real device pixels)
const clips = [];
let liveVersion = null;
let overlays = null;

try {
  // 2. Overlays, one set per language (they don't depend on the clip).
  const ovDir = join(weekDir, '_overlays');
  overlays = await renderOverlays(ovDir, browser);
  const boxes = JSON.parse(readFileSync(join(ovDir, 'boxes.json'), 'utf8'));
  console.log(`overlays: ${CLIP.langs.join(', ')}`);
  console.log(`moments: ${moments.join(', ')}`);

  // 3. Each clip: capture (or reuse), plan (captured again if it can't be cut to the shape), cut, burn, cover.
  for (let n = 1; n <= count; n++) {
    const moment = moments[n - 1];
    const id = `mft-${week}-${String(n).padStart(2, '0')}-${moment}`;
    const dir = join(weekDir, id);
    const rawDir = join(dir, 'raw');
    mkdirSync(dir, { recursive: true });
    const t0 = Date.now();
    let cap = null, cut = null;
    if (reuse && existsSync(join(rawDir, 'capture.json'))) {
      cap = JSON.parse(readFileSync(join(rawDir, 'capture.json'), 'utf8'));
      cut = planClip(cap);
      console.log(`${id}: reusing raw capture`);
    } else {
      // A live site can hiccup, and a capture can't always be cut to the shape (a fusion whose
      // best reveal is its first): capture again from a fresh keeper save, up to 4 times.
      for (let attempt = 1; ; attempt++) {
        const rng = rngFrom(`${seed}:${week}:${n}:${attempt}`);
        try {
          const prep = await prepareSave(capBrowser, rng, moment);
          liveVersion = prep.liveVersion;
          cap = await captureMoment(capBrowser, { moment, save: prep.save, rng, outDir: rawDir });
          cap.keeper = { creatures: prep.creatures, species: prep.discovered, schema: prep.liveVersion };
          writeFileSync(join(rawDir, 'capture.json'), JSON.stringify(cap, null, 1));
          cut = planClip(cap);
          const bad = checkPlan(cut, boxes.EN.pill);
          if (bad.length) throw new FitError(bad.join('; '));
          break;
        } catch (e) {
          console.log(`${id}: attempt ${attempt} ${e instanceof FitError ? 'does not fit the shape' : 'failed'}: ${e.message.split('\n')[0]}`);
          if (attempt >= 4) throw e;
        }
      }
    }
    const captureSec = (Date.now() - t0) / 1000;
    const cover = join(dir, 'cover.jpg');
    const best = cut.reveals[cut.reveals.length - 1];
    copyFileSync(join(rawDir, 'frames', cap.frames[frameAt(cap.frames, cut.pieces.find(p => p.group === best.label && p.hold)?.a ?? cap.payoffT)].f), cover); // the best reveal, full size, straight from the capture
    const files = { master: null, langs: {} };
    const t1 = Date.now();
    let strip = null;
    if (ffmpeg) {
      const master = join(dir, CLIP.masterName);
      await cutMaster(rawDir, master, browser, cap);
      files.master = rel(master);
      for (const [lang, f] of Object.entries(burnAll(master, overlays, id, { moment, pops: cut.pops }))) files.langs[lang] = rel(f);
      strip = stripOf(join(dir, `${id}_EN.mp4`), join(dir, 'strip.jpg'), cut.total);
    }
    const sounds = {};
    for (const c of cut.cues) sounds[c.sfx] = (sounds[c.sfx] || 0) + 1;
    clips.push({
      id, moment, angle: cap.angle, shows: cap.shows, keeper: cap.keeper || null,
      durationSec: +cut.total.toFixed(2), pieces: cut.pieces.map(p => `${p.label} ${p.speed}x ${(p.out1 - p.out0).toFixed(2)} s`),
      hookSec: [0, CLIP.hook.holdSec], pillFromSec: CLIP.pillFromSec, endCardFromSec: +cut.endCardFrom.toFixed(2),
      firstRevealSec: cut.reveals[0]?.t ?? null, reveals: cut.reveals.map(r => ({ t: r.t, name: r.name, rarity: r.rarity, isNew: r.isNew, widthShare: r.share, pop: r.pop?.kind ?? null })),
      best: { name: best.name, rarity: best.rarity, isNew: best.isNew },
      beats: cut.beats.map(b => ({ t: +b.t.toFixed(2), visual: b.visual, sound: b.sfx.map(x => x[0]).join(' + ') })),
      maxSpeed: cut.maxSpeed, holdBeforeEndSec: cut.holdBeforeEnd,
      sounds, captureSec: +captureSec.toFixed(1), encodeSec: +((Date.now() - t1) / 1000).toFixed(1),
      cover: rel(cover), strip: strip ? rel(strip) : null, files,
    });
    console.log(`${id}: ${cut.total.toFixed(1)} s, first reveal ${cut.reveals[0].t.toFixed(2)} s, ${cut.beats.length} beats, best ${best.name} (${best.rarity}${best.isNew ? ', new' : ''}), capture ${captureSec.toFixed(0)} s${ffmpeg ? `, ${Object.keys(files.langs).length} language files` : ' (no ffmpeg: not cut)'}`);
  }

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
  source: CAPTURE.url, liveSaveSchema: liveVersion, captureMethod: `cdp-screencast at ${CAPTURE.viewport.width}x${CAPTURE.viewport.height} CSS px, device scale ${CAPTURE.deviceScaleFactor}`,
  mix: plan ? `fixed cycle ${plan.join(',')}` : CONFIG.mix, moments,
  shape: { minSec: CLIP.minSec, maxSec: CLIP.maxSec, hook: CLIP.hook, firstRevealBySec: CLIP.firstRevealBySec, zoom: CLIP.zoom, speed: CLIP.speed, pillFromSec: CLIP.pillFromSec, endCardSec: CLIP.endCardSec, beats: CLIP.beats },
  brand: { logo: 'tools/clips/brand/logo_2C.png (end card only)', watermark: 'tools/clips/brand/watermark_ets.png', madeBy: 'node tools/brand/make_logo.mjs --clip-assets tools/clips/brand' },
  audio: { ...CLIP.audio, source: 'tools/clips/sfx/synth.mjs (generated by our own code, no samples)' },
  replaced: replaced ? rel(replaced.dir) : null,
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

/**
 * Move an earlier run's outputs (MP4s, covers, strips, sheet, hand-off, manifest, overlays, the
 * upload set) to _replaced/<date-time>/, keeping the folder layout, and leave a REPLACED.md note
 * there. The raw captures stay where they are (--reuse cuts them again). Returns null when there
 * was nothing to move.
 */
function setAsideOld(dir) {
  const moves = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === '_replaced') continue;
    if (!e.isDirectory()) { if (['handoff.md', 'manifest.json', 'sheet.jpg'].includes(e.name)) moves.push(e.name); continue; }
    if (e.name === '_overlays' || e.name === '_upload') { moves.push(e.name); continue; }
    for (const f of readdirSync(join(dir, e.name))) if (/\.(mp4|jpg)$/.test(f)) moves.push(join(e.name, f));
  }
  if (!moves.length) return null;
  let old = null;
  try { old = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')); } catch { /* no manifest: the note says less */ }
  const stamp = new Date().toISOString().replace(/:/g, '').replace(/\..+$/, '');
  const dest = join(dir, '_replaced', stamp);
  for (const m of moves) { mkdirSync(join(dest, m, '..'), { recursive: true }); renameSync(join(dir, m), join(dest, m)); }
  const lengths = old?.clips?.map(c => `- ${c.id}: ${c.durationSec} s`).join('\n') || '- (no manifest)';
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

function handoff(list) {
  const strings = loadStrings();
  const drafts = CLIP.langs.filter(l => strings.langs[l].draft);
  const done = list.length && list[0].files.master ? CLIP.langs.map(l => (strings.langs[l].draft ? `${l} (draft strings)` : l)).join(', ') : 'none yet (not cut: ffmpeg missing)';
  const head = `# Clips ${week}: hand-off (ets-creative)

Made by \`node tools/clips/make.mjs --week ${week} --count ${count} --seed ${seed}\` on ${new Date().toISOString().slice(0, 10)}.
Source: the live game (${CAPTURE.url}), a throwaway browser per clip, real taps on the real UI, captured at ${CAPTURE.viewport.width}×${CAPTURE.viewport.height} CSS px in real device pixels (×${CAPTURE.deviceScaleFactor}).
Nothing here has been posted or scheduled. Every sound is synthesised by our own code (tools/clips/sfx/): no music, no samples, no licence question.

**Shape (brief 087, the attention cut):** gameplay already moving at frame 0, cropped to the action; the hook line from frame 0 for ${CLIP.hook.holdSec} s; the first reveal by ${CLIP.firstRevealBySec} s; the creature at least ${CLIP.zoom.minShare * 100}% of the width at every reveal; a beat (a visual change with its own sound) at least once in 0-2, 2-5 and 5-9 s; taps, cracks and reveal animations at ${CLIP.speed.action}x (sounds stay on their events, never pitched up; the fusion timer and the odds are never sped up, the timer is cut); the best reveal last; the 2C logo only on the end card (the last ${CLIP.endCardSec} s).
**Rarity pops are the game's own:** a pop only for uncommon and above or a new species, with the rarity and new-species flag read from the game's reveal card.
**${drafts.join(' and ')} strings (hook lines, pops, CTA) are drafts, not native-checked.**

**Watch and post the language files (\`<id>_<LANG>.mp4\`).** \`_upload/\` has this week's ${CONFIG.upload.langs.join(', ')} files, flat. Each clip folder also has \`_master-no-text.mp4\` (the source for the language files: don't post it) and \`strip.jpg\` (the EN file at ${STRIP_AT.join(', ')} s).

| id | game | type | source | languages done | file paths | hook or angle | real-gameplay check | CTA pill and end card present | anything unchecked |
|---|---|---|---|---|---|---|---|---|---|
`;
  const rows = list.map(c => {
    const paths = c.files.master
      ? [...CLIP.langs.map(l => `\`${c.files.langs[l]}\``), `\`${c.cover}\``, `\`${c.strip}\``, `(source, not for posting: \`${c.files.master}\`)`].join('<br>')
      : `\`${c.cover}\` (MP4s not made yet)`;
    const hook = `"${strings.langs.EN.hook[c.moment]}"`;
    const shown = c.reveals.map(r => `${r.name} (${r.rarity}${r.isNew ? ', new species' : ''})`).join(' → ');
    const unchecked = [`${drafts.join(' and ')} strings not native-checked`, 'not watched on a phone yet'];
    if (!c.files.master) unchecked.push('MP4s not cut (ffmpeg missing)');
    return `| ${c.id} | Monster Fusion Tycoon | ${c.moment} (${c.durationSec} s) | live site, scripted capture | ${done} | ${paths} | ${hook}; ${c.angle}. Reveals: ${shown}; ends on the best | yes: real game, real taps; cuts drop waits (the fusion timer, still screens); taps and reveals at ${c.maxSpeed}x at most; eggs or species reordered so the best is last, each one real; keeper save built by hatching eggs in the game with a topped-up purse | ${c.files.master ? `yes, burnt in (hook 0-${CLIP.hook.holdSec} s, watermark, pill from ${c.pillFromSec} s, end card with the 2C logo from ${c.endCardFromSec} s)` : 'overlays rendered, not burnt in yet'} | ${unchecked.join('; ')} |`;
  });
  const beatLists = list.map(c => `### ${c.id} (${c.durationSec} s)

${c.strip ? `![contact strip: 0, 1, 2, 5, 8 s](${c.strip})\n\n` : ''}| time | visual | sound |
|---|---|---|
${c.beats.map(b => `| ${b.t.toFixed(2)} s | ${b.visual} | ${b.sound} |`).join('\n')}
`).join('\n');
  return head + rows.join('\n') + `\n\n## Beat lists and contact strips\n\nEvery beat is a visual change with a new sound on a real event in the capture. punch: a punch-in on a tap or press; rotate: a ${CLIP.beats.rotate.deg}° kick on a crack; whip: a slide between eggs, rounds or pages; flash: a ${CLIP.beats.flash.frames}-frame white flash on a reveal (with the rarity ring and pop when it earns one); endcard: the end card.\n\n${beatLists}`;
}
