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
// Without ffmpeg and ffprobe on PATH it stops before doing anything (unless --capture-only).
// ============================================================================

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { CLIP, ROOT, playwright, rngFrom, args } from './lib.mjs';
import { preflight } from './preflight.mjs';
import { CAPTURE, MOMENT_NAMES, prepareSave, captureMoment } from './capture.mjs';
import { planCut, frameAt, cutMaster } from './cut.mjs';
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
    const plan = planCut(cap);
    const pick = t => join(rawDir, 'frames', cap.frames[frameAt(cap.frames, t ?? cap.frames[cap.frames.length - 1].t)].f);
    const cover = join(dir, 'cover.jpg');
    copyFileSync(pick(cap.payoffT), cover); // the payoff frame, full size, straight from the capture
    const files = { master: null, langs: {} };
    const t1 = Date.now();
    if (ffmpeg) {
      const master = join(dir, 'master.mp4');
      cutMaster(rawDir, master);
      files.master = rel(master);
      for (const [lang, f] of Object.entries(burnAll(master, overlays, id))) files.langs[lang] = rel(f);
    }
    clips.push({
      id, moment, angle: cap.angle, shows: cap.shows, keeper: cap.keeper || null,
      durationSec: +plan.total.toFixed(2), segments: plan.segments.map(s => s.label),
      captureSec: +captureSec.toFixed(1), encodeSec: +((Date.now() - t1) / 1000).toFixed(1),
      cover: rel(cover), files,
      frames: { hook: pick(cap.hookT), mid: pick(cap.midT), payoff: pick(cap.payoffT), last: join(rawDir, 'frames', plan.entries[plan.entries.length - 1].f) },
    });
    console.log(`${id}: ${plan.total.toFixed(1)} s planned, capture ${captureSec.toFixed(0)} s${ffmpeg ? `, ${Object.keys(files.langs).length} language files` : ' (no ffmpeg: not cut)'}`);
  }

  // 4. Contact sheet: one row per clip (hook, mid, payoff, end card in EN).
  await contactSheet(browser, clips, overlays.EN.end, join(weekDir, 'sheet.jpg'));
} finally {
  await browser.close();
}

// 5. Hand-off table and manifest.
writeFileSync(join(weekDir, 'handoff.md'), handoff(clips));
const manifest = {
  week, seed, count, created: new Date().toISOString(),
  source: CAPTURE.url, liveSaveSchema: liveVersion, captureMethod: 'cdp-screencast',
  cut: ffmpeg, runSec: +((Date.now() - started) / 1000).toFixed(1),
  clips: clips.map(({ frames, ...c }) => c),
};
writeFileSync(join(weekDir, 'manifest.json'), JSON.stringify(manifest, null, 1));
console.log(`batch: ${clips.length} clips in ${(manifest.runSec / 60).toFixed(1)} min, ${mb(weekDir)} MB → ${weekDir}`);

// 6. Self-check.
if (ffmpeg) {
  const v = verifyWeek(weekDir);
  v.lines.filter(l => !l.startsWith('ok')).forEach(l => console.log(l));
  console.log(v.ok ? 'SELF-CHECK: OK' : 'SELF-CHECK: FAIL');
  process.exit(v.ok ? 0 : 1);
} else {
  console.log('SELF-CHECK: SKIPPED (no MP4s without ffmpeg)');
  process.exit(captureOnly && pf.ok ? 0 : 3);
}

// --- helpers ------------------------------------------------------------------------------

function mb(dir) {
  let n = 0;
  const walk = d => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) walk(p); else n += statSync(p).size; } };
  walk(dir);
  return (n / 1024 / 1024).toFixed(1);
}

async function contactSheet(browser, list, endPng, out) {
  const cw = 270, ch = 480, label = 230;
  const page = await browser.newPage({ viewport: { width: label + cw * 4, height: Math.max(1, list.length) * (ch + 8) }, deviceScaleFactor: 1 });
  const url = f => 'data:image/' + (f.endsWith('.png') ? 'png' : 'jpeg') + ';base64,' + readFileSync(f).toString('base64');
  const esc = s => String(s ?? '').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const cell = (src, over) => `<div style="position:relative;width:${cw}px;height:${ch}px">
    <img src="${url(src)}" style="position:absolute;inset:0;width:${cw}px;height:${ch}px">
    ${over ? `<img src="${url(over)}" style="position:absolute;inset:0;width:${cw}px;height:${ch}px">` : ''}</div>`;
  const rows = list.map(c => `<div style="display:flex;margin-bottom:8px">
    <div style="width:${label - 16}px;padding:8px;font:13px/1.35 Segoe UI,Arial;color:#2A2238">
      <b>${esc(c.id)}</b><br>${esc(c.moment)} · ${esc(c.angle)} · ${c.durationSec} s<br><br>
      <span style="color:#6b5a7a">payoff:</span> ${esc(c.shows?.payoff?.name)} ${c.shows?.payoff?.rarity ? `(${esc(c.shows.payoff.rarity)})` : ''}
      <br><br><span style="color:#6b5a7a">hook · mid · payoff · end card (EN)</span></div>
    ${cell(c.frames.hook)}${cell(c.frames.mid)}${cell(c.frames.payoff)}${cell(c.frames.last, endPng)}</div>`).join('');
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
Nothing here has been posted or scheduled.

| id | game | type | source | languages done | file paths | hook or angle | real-gameplay check | CTA pill and end card present | anything unchecked |
|---|---|---|---|---|---|---|---|---|---|
`;
  const rows = list.map(c => {
    const paths = c.files.master
      ? [`\`${c.files.master}\``, ...CLIP.langs.map(l => `\`${c.files.langs[l]}\``), `\`${c.cover}\``].join('<br>')
      : `\`${c.cover}\` (MP4s not made yet)`;
    const hook = { hatch: 'egg wobble then crack, a run of hatches', fusion: 'two parents side by side with the odds, fuse, fuse the newborn again', dex: 'the storybook Dex: filled page, silhouettes, a species opened' }[c.moment];
    const shown = c.moment === 'fusion' ? c.shows.fusions.map(f => `${f.parents.join(' + ')} → ${f.child.name} (${f.child.rarity})`).join('; ')
      : c.moment === 'hatch' ? c.shows.eggs.map(e => `${e.name} (${e.rarity})`).join(', ')
        : `${c.shows.dexCount} species; opened ${(c.shows.opened || []).map(o => o.name).join(', ')}`;
    const unchecked = [`${drafts.join(' and ')} strings not native-checked`, 'not watched on a phone yet'];
    if (!c.files.master) unchecked.push('MP4s not cut (ffmpeg missing)');
    return `| ${c.id} | Monster Fusion Tycoon | ${c.moment} (${c.durationSec} s) | live site, scripted capture | ${done} | ${paths} | ${hook}; ${c.angle}. Shows: ${shown} | yes: real game, real taps; cuts only drop waits (loading, the fusion timer); no speed change; keeper save built by hatching eggs in the game with a topped-up purse | ${c.files.master ? 'yes, burnt in (pill from 3 s, end card last 2 s)' : 'overlays rendered, not burnt in yet'} | ${unchecked.join('; ')} |`;
  });
  return head + rows.join('\n') + '\n';
}
