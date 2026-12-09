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
// Brief 063: clips are 8-12 s (config.json): the hook, straight into the action,
// the payoff, then the end card; with sound effects made by sfx/synth.mjs.
// Brief 066: the hook is the 2C logo (0 to ~2.2 s), the studio watermark runs from the
// logo's fade-out to the end card, the pill starts after the logo, the end card carries the
// 2C logo; the text-free master is <id>/_master-no-text.mp4 (not a clip to watch or post).
// Files from an earlier run of the same week are never deleted: they are moved to
// _replaced/<date-time>/ with a REPLACED.md note before anything new is written.
// Without ffmpeg and ffprobe on PATH it stops before doing anything (unless --capture-only).
// ============================================================================

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { CLIP, ROOT, playwright, rngFrom, args } from './lib.mjs';
import { preflight } from './preflight.mjs';
import { CAPTURE, MOMENT_NAMES, prepareSave, captureMoment } from './capture.mjs';
import { planCut, frameAt, cutMaster, withPicture } from './cut.mjs';
import { renderOverlays, loadStrings } from './overlays.mjs';
import { burnAll } from './burn.mjs';
import { verifyWeek } from './verify.mjs';

const a = args();
const week = a.week;
if (!week || !/^\d{4}-W\d{2}$/.test(week)) { console.log('usage: node tools/clips/make.mjs --week 2026-W50 --count 6 --seed 1'); process.exit(1); }
const count = Number(a.count ?? 6);
const seed = String(a.seed ?? 1);
const captureOnly = !!a['capture-only'];
const reuse = !!a.reuse;
const cycle = String(a.moments || 'hatch,fusion,dex').split(',').map(s => s.trim());
for (const m of cycle) if (!MOMENT_NAMES.includes(m)) { console.log(`unknown moment ${m}`); process.exit(1); }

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
const { chromium } = playwright();
const browser = await chromium.launch();
const clips = [];
let liveVersion = null;

try {
  // 2. Overlays, one set per language (they don't depend on the clip).
  const ovDir = join(weekDir, '_overlays');
  const overlays = await renderOverlays(ovDir, browser);
  console.log(`overlays: ${CLIP.langs.join(', ')}`);

  // 3. Each clip: capture (or reuse), plan, cut, burn, cover.
  for (let n = 1; n <= count; n++) {
    const moment = cycle[(n - 1) % cycle.length];
    const id = `mft-${week}-${String(n).padStart(2, '0')}-${moment}`;
    const dir = join(weekDir, id);
    const rawDir = join(dir, 'raw');
    mkdirSync(dir, { recursive: true });
    const t0 = Date.now();
    let cap;
    if (reuse && existsSync(join(rawDir, 'capture.json'))) {
      cap = JSON.parse(readFileSync(join(rawDir, 'capture.json'), 'utf8'));
      console.log(`${id}: reusing raw capture`);
    } else {
      // A live site can hiccup: one retry, from a fresh keeper save.
      for (let attempt = 1; ; attempt++) {
        const rng = rngFrom(`${seed}:${week}:${n}:${attempt}`);
        try {
          const prep = await prepareSave(browser, rng, moment);
          liveVersion = prep.liveVersion;
          cap = await captureMoment(browser, { moment, save: prep.save, rng, outDir: rawDir });
          cap.keeper = { creatures: prep.creatures, species: prep.discovered, schema: prep.liveVersion };
          writeFileSync(join(rawDir, 'capture.json'), JSON.stringify(cap, null, 1));
          break;
        } catch (e) {
          console.log(`${id}: capture attempt ${attempt} failed: ${e.message.split('\n')[0]}`);
          if (attempt >= 2) throw e;
        }
      }
    }
    const captureSec = (Date.now() - t0) / 1000;
    if (ffmpeg) cap = withPicture(cap, rawDir); // brief 066: hatch payoff hold from the picture appearing
    const plan = planCut(cap);
    const pick = t => join(rawDir, 'frames', cap.frames[frameAt(cap.frames, t ?? cap.frames[cap.frames.length - 1].t)].f);
    const cover = join(dir, 'cover.jpg');
    copyFileSync(pick(cap.payoffT), cover); // the payoff frame, full size, straight from the capture
    const files = { master: null, langs: {} };
    const t1 = Date.now();
    if (ffmpeg) {
      const master = join(dir, CLIP.masterName);
      cutMaster(rawDir, master, cap);
      files.master = rel(master);
      for (const [lang, f] of Object.entries(burnAll(master, overlays, id))) files.langs[lang] = rel(f);
    }
    const sounds = {};
    for (const c of plan.cues) sounds[c.sfx] = (sounds[c.sfx] || 0) + 1;
    clips.push({
      id, moment, angle: cap.angle, shows: cap.shows, keeper: cap.keeper || null,
      durationSec: +plan.total.toFixed(2), segments: plan.segments.map(s => s.label),
      logoSec: [0, CLIP.logo.goneBySec], watermarkFromSec: CLIP.logo.fadeOutFromSec, pillFromSec: CLIP.pillFromSec, endCardFromSec: +plan.endCardFrom.toFixed(2),
      ...(moment === 'hatch' ? { pictureLateSec: plan.pictureLateSec } : {}),
      sounds, cues: plan.cues,
      captureSec: +captureSec.toFixed(1), encodeSec: +((Date.now() - t1) / 1000).toFixed(1),
      cover: rel(cover), files,
      // The sheet shows the clip as cut: 0.5 s (under the logo), the middle, the payoff, the end card.
      frames: { hook: atOut(plan, rawDir, 0.5), mid: atOut(plan, rawDir, plan.endCardFrom / 2), payoff: atOut(plan, rawDir, plan.endCardFrom - 0.3), last: join(rawDir, 'frames', plan.entries[plan.entries.length - 1].f) },
    });
    console.log(`${id}: ${plan.total.toFixed(1)} s planned, capture ${captureSec.toFixed(0)} s${ffmpeg ? `, ${Object.keys(files.langs).length} language files` : ' (no ffmpeg: not cut)'}`);
  }

  // 4. Contact sheet: one row per clip (logo hook, mid, payoff, end card in EN).
  await contactSheet(browser, clips, overlays.EN, join(weekDir, 'sheet.jpg'));
} finally {
  await browser.close();
}

// 5. Hand-off table and manifest.
writeFileSync(join(weekDir, 'handoff.md'), handoff(clips));
const manifest = {
  week, seed, count, created: new Date().toISOString(),
  source: CAPTURE.url, liveSaveSchema: liveVersion, captureMethod: 'cdp-screencast',
  shape: { minSec: CLIP.minSec, maxSec: CLIP.maxSec, logo: CLIP.logo, watermark: CLIP.watermark, pillFromSec: CLIP.pillFromSec, endCardSec: CLIP.endCardSec },
  brand: { logo: 'tools/clips/brand/logo_2C.png', watermark: 'tools/clips/brand/watermark_ets.png', madeBy: 'node tools/brand/make_logo.mjs --clip-assets tools/clips/brand' },
  audio: { ...CLIP.audio, source: 'tools/clips/sfx/synth.mjs (generated by our own code, no samples)' },
  replaced: replaced ? rel(replaced.dir) : null,
  cut: ffmpeg, runSec: +((Date.now() - started) / 1000).toFixed(1),
  clips: clips.map(({ frames, ...c }) => c),
};
writeFileSync(join(weekDir, 'manifest.json'), JSON.stringify(manifest, null, 1));
console.log(`batch: ${clips.length} clips in ${(manifest.runSec / 60).toFixed(1)} min, ${mb(weekDir)} MB → ${weekDir}`);

// 6. Self-check.
if (ffmpeg) {
  const v = verifyWeek(weekDir);
  v.lines.filter(l => !l.startsWith('ok')).forEach(l => console.log(l));
  for (const c of clips) console.log(`${c.id}: ${c.durationSec} s · ${c.segments.join(' / ')} · sounds ${Object.entries(c.sounds).map(([k, n]) => `${k}×${n}`).join(', ')}`);
  console.log(`checked ${v.lines.filter(l => /\.mp4/.test(l)).length} files`);
  console.log(v.ok ? 'SELF-CHECK: OK' : 'SELF-CHECK: FAIL');
  process.exit(v.ok ? 0 : 1);
} else {
  console.log('SELF-CHECK: SKIPPED (no MP4s without ffmpeg)');
  process.exit(captureOnly && pf.ok ? 0 : 3);
}

// --- helpers ------------------------------------------------------------------------------

/**
 * Move an earlier run's outputs (MP4s, covers, sheet, hand-off, manifest, overlays) to
 * _replaced/<date-time>/, keeping the folder layout, and leave a REPLACED.md note there.
 * The raw captures stay where they are (--reuse cuts them again). Returns null when there
 * was nothing to move.
 */
function setAsideOld(dir) {
  const moves = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === '_replaced') continue;
    if (!e.isDirectory()) { if (['handoff.md', 'manifest.json', 'sheet.jpg'].includes(e.name)) moves.push(e.name); continue; }
    if (e.name === '_overlays') { moves.push(e.name); continue; }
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

These files were made on ${old?.created?.slice(0, 10) ?? 'an earlier run'} and were **replaced** by a new cut of the same week (make.mjs; brief 066: 2C logo hook, studio watermark, logo end card).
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

/** The frame on screen at time t of the cut clip. */
function atOut(plan, rawDir, t) {
  let acc = 0;
  for (const e of plan.entries) { acc += e.dur; if (acc > t) return join(rawDir, 'frames', e.f); }
  return join(rawDir, 'frames', plan.entries[plan.entries.length - 1].f);
}

async function contactSheet(browser, list, ov, out) {
  const cw = 270, ch = 480, label = 230;
  const page = await browser.newPage({ viewport: { width: label + cw * 4, height: Math.max(1, list.length) * (ch + 8) }, deviceScaleFactor: 1 });
  const url = f => 'data:image/' + (f.endsWith('.png') ? 'png' : 'jpeg') + ';base64,' + readFileSync(f).toString('base64');
  const esc = s => String(s ?? '').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const cell = (src, ...over) => `<div style="position:relative;width:${cw}px;height:${ch}px">
    <img src="${url(src)}" style="position:absolute;inset:0;width:${cw}px;height:${ch}px">
    ${over.map(o => `<img src="${url(o)}" style="position:absolute;inset:0;width:${cw}px;height:${ch}px">`).join('')}</div>`;
  const rows = list.map(c => `<div style="display:flex;margin-bottom:8px">
    <div style="width:${label - 16}px;padding:8px;font:13px/1.35 Segoe UI,Arial;color:#2A2238">
      <b>${esc(c.id)}</b><br>${esc(c.moment)} · ${esc(c.angle)} · ${c.durationSec} s<br><br>
      <span style="color:#6b5a7a">payoff:</span> ${esc(c.shows?.payoff?.name)} ${c.shows?.payoff?.rarity ? `(${esc(c.shows.payoff.rarity)})` : ''}
      <br><br><span style="color:#6b5a7a">logo hook 0.5 s · mid · payoff · end card (EN)</span></div>
    ${cell(c.frames.hook, ov.logo)}${cell(c.frames.mid, ov.watermark, ov.pill)}${cell(c.frames.payoff, ov.watermark, ov.pill)}${cell(c.frames.last, ov.end)}</div>`).join('');
  await page.setContent(`<body style="margin:0;background:#f4eef8">${rows}</body>`);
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
Source: the live game (${CAPTURE.url}), a throwaway browser per clip, real taps on the real UI.
Nothing here has been posted or scheduled. Every sound is synthesised by our own code (tools/clips/sfx/): no music, no samples, no licence question.

**Watch and post the language files (\`<id>_<LANG>.mp4\`).** Each clip folder also has \`_master-no-text.mp4\`: the cut with no logo, pill, watermark or end card, kept only as the source for the language files. Don't watch it as the finished clip and don't post it.

| id | game | type | source | languages done | file paths | hook or angle | real-gameplay check | CTA pill and end card present | anything unchecked |
|---|---|---|---|---|---|---|---|---|---|
`;
  const rows = list.map(c => {
    const paths = c.files.master
      ? [...CLIP.langs.map(l => `\`${c.files.langs[l]}\``), `\`${c.cover}\``, `(source, not for posting: \`${c.files.master}\`)`].join('<br>')
      : `\`${c.cover}\` (MP4s not made yet)`;
    const hook = { hatch: '2C logo over the first egg being tapped, crack and reveal, then a later egg held on its reveal', fusion: '2C logo over two creatures being picked, Fuse, the reveal; the newborn fused again, held on its reveal', dex: '2C logo over the Dex page turning to silhouettes, then species opened' }[c.moment];
    const shown = c.moment === 'fusion' ? c.shows.fusions.map(f => `${f.parents.join(' + ')} → ${f.child.name} (${f.child.rarity})`).join('; ')
      : c.moment === 'hatch' ? c.shows.eggs.map(e => `${e.name} (${e.rarity})`).join(', ')
        : `${c.shows.dexCount} species; opened ${(c.shows.opened || []).map(o => o.name).join(', ')}`;
    const unchecked = [`${drafts.join(' and ')} strings not native-checked`, 'not watched on a phone yet'];
    if (!c.files.master) unchecked.push('MP4s not cut (ffmpeg missing)');
    return `| ${c.id} | Monster Fusion Tycoon | ${c.moment} (${c.durationSec} s) | live site, scripted capture | ${done} | ${paths} | ${hook}; ${c.angle}. Shows: ${shown} | yes: real game, real taps; cuts only drop waits (loading, the fusion timer, still screens); no speed change; keeper save built by hatching eggs in the game with a topped-up purse | ${c.files.master ? `yes, burnt in (2C logo 0-${c.logoSec[1]} s, studio watermark from ${c.watermarkFromSec} s, pill from ${c.pillFromSec} s, 2C logo end card from ${c.endCardFromSec} s); sound: ${Object.keys(c.sounds).join(', ')}` : 'overlays rendered, not burnt in yet'} | ${unchecked.join('; ')} |`;
  });
  return head + rows.join('\n') + '\n';
}
