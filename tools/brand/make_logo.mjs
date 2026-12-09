// ============================================================================
// tools/brand/make_logo.mjs: Monster Fusion Tycoon logo options from our own fire and ice
// creatures (brief 065). PROVISIONAL until Eugene picks one.
//
//   node tools/brand/make_logo.mjs [--week 2026-W50] [--out output/brand]
//   node tools/brand/make_logo.mjs --clip-assets tools/clips/brand
//       (brief 066) only the two files the clip tool uses, committed in tools/clips/brand/:
//       logo_2C.png (Eugene's pick, 2026-12-09) 900 px wide, and watermark_ets.png
//       (report 087 E3 option c: white on a soft dark rounded pill). No clip frames, no sheet.
//
// Writes, into --out (git-ignored):
//   logo_1A.png … logo_1C.png   pair 1: Teen Ember Pouncer Brute (lion) + Teen Frost Avian Guardian (penguin)
//   logo_2A.png … logo_2C.png   pair 2: Teen Ember Beast Seer (sun bear) + Teen Frost Avian Tender (ptarmigan)
//                               A stacked, B banner, C compact; transparent PNGs
//   watermark_ets.png           the studio medallion + "Ebon Tide Studios", white with a soft shadow
//   logo-options.jpg            every option over real 1080×1920 clip frames at its top-third size,
//                               at phone size, plus a 64 px copy of each and the watermark at 40%
//   _frames/                    the clip frames the sheet uses (pulled from the week's master.mp4 by ffmpeg)
//
// Everything is drawn in code on a canvas in Chromium (tools/brand/draw.js): the creatures are
// the approved masters in _final_art/ (read only), and the burst, the wordmark and the studio
// line are paths and gradients. No image model. Fonts are the system's own, the same as the
// clip overlay (tools/clips/overlay.html): Arial Black for the wordmark, Segoe UI for the studio line.
// Deterministic: re-running gives byte-identical files on the same machine.
// Needs: the `playwright` package (NODE_PATH = `npm root -g`, as for the tests) and ffmpeg on PATH.
// ============================================================================

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');

const arg = (name, def) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : def; };
const WEEK = arg('week', '2026-W50');
const OUT = join(ROOT, arg('out', 'output/brand'));
const CLIP_ASSETS = arg('clip-assets', null);
// Eugene picked 2C (2026-12-09, brief 066). 900 px wide: wider than the clip ever shows it (864 px),
// and under the brief's ~400 KB per file (1000 px came to 449 KB even after recompression).
const CLIP_LOGO = { pair: 2, layout: 'C', width: 900 };
const CLIPS = join(ROOT, 'output', 'clips', WEEK);

// The studio medallion (from the studio site, as given in brief 065).
const MEDALLION_SVG = '<svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="18.5" fill="none" stroke="#c49a45" stroke-width="1.5"/><circle cx="20" cy="20" r="15.6" fill="none" stroke="#7d5f27" stroke-width=".8"/><path d="M20 11 L21 19 L29 20 L21 21 L20 29 L19 21 L11 20 L19 19Z" transform="rotate(45 20 20)" fill="#7d5f27"/><path d="M20 5.5 L22.3 17.7 L34.5 20 L22.3 22.3 L20 34.5 L17.7 22.3 L5.5 20 L17.7 17.7Z" fill="#e8c97c"/><circle cx="20" cy="20" r="2.2" fill="#070809"/><path d="M8.6 28.6c2.6-1.8 5.1-1.8 7.6 0s5.1 1.8 7.6 0 5.1-1.8 7.6 0" stroke="#5ff2b8" stroke-width="1.3" fill="none" stroke-linecap="round"/></svg>';

// The two pairs. Mirroring: both creatures must face the centre. The lion master already faces
// right (head right, tail left), so on the left it faces the centre unmirrored; the ptarmigan
// faces left, so on the right it faces the centre unmirrored; the penguin and the sun bear face
// the front. So nothing is mirrored; flip a flag here if a layout ever swaps the sides.
const CREATURES = join(ROOT, '_final_art', 'creatures');
const PAIRS = [
  { id: 1, label: 'Pair 1: Teen Ember Pouncer Brute (lion) + Teen Frost Avian Guardian (emperor penguin)',
    fire: 'pouncer/pouncer_brute_ember_teen.png', ice: 'avian/avian_guardian_frost_teen.png',
    fireMirror: false, iceMirror: false, pal: 'bold', seed: 6501 },
  { id: 2, label: 'Pair 2: Teen Ember Beast Seer (sun bear) + Teen Frost Avian Tender (ptarmigan), the soft pair',
    fire: 'beast/beast_seer_ember_teen.png', ice: 'avian/avian_tender_frost_teen.png',
    fireMirror: false, iceMirror: false, pal: 'soft', seed: 6502 },
];
const LAYOUTS = [['A', 'stacked'], ['B', 'banner'], ['C', 'compact']];

// Real frames from the week's clips, at the moment each one holds its payoff (the hatch reveal,
// the fusion reveal, the Dex card), so the sheet shows whether a logo would cover it.
const FRAMES = [
  { key: 'hatch', clip: `mft-${WEEK}-01-hatch`, t: 7.8 },
  { key: 'fusion', clip: `mft-${WEEK}-02-fusion`, t: 8.7 },
  { key: 'dex', clip: `mft-${WEEK}-03-dex`, t: 6.8 },
];

const dataUrl = (path, mime = 'image/png') => `data:${mime};base64,${readFileSync(path).toString('base64')}`;
const fromDataUrl = s => Buffer.from(s.slice(s.indexOf(',') + 1), 'base64');

function extractFrames() {
  const dir = join(OUT, '_frames');
  mkdirSync(dir, { recursive: true });
  const out = {};
  for (const f of FRAMES) {
    // The text-free master was renamed in brief 066; older weeks still have master.mp4.
    const named = join(CLIPS, f.clip, '_master-no-text.mp4');
    const src = existsSync(named) ? named : join(CLIPS, f.clip, 'master.mp4');
    if (!existsSync(src)) throw new Error(`missing clip ${src}: make the week's clips first (tools/clips on tools/clip-pipeline)`);
    const dst = join(dir, `${f.key}.png`);
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(f.t), '-i', src, '-frames:v', '1', '-map_metadata', '-1', '-bitexact', dst]);
    out[f.key] = dataUrl(dst);
  }
  return out;
}

/** Brief 066: the 2C logo (about 1000 px wide) and the pill watermark, for tools/clips. */
async function clipAssets(page, dir) {
  mkdirSync(dir, { recursive: true });
  const p = PAIRS.find(x => x.id === CLIP_LOGO.pair);
  const pair = { fire: dataUrl(join(CREATURES, p.fire)), ice: dataUrl(join(CREATURES, p.ice)), fireMirror: p.fireMirror, iceMirror: p.iceMirror, pal: p.pal, seed: p.seed };
  const logo = await page.evaluate(async ({ pair, k, width }) => {
    const L = window.MFTLogo;
    const fireImg = await L.loadImg(pair.fire), iceImg = await L.loadImg(pair.ice);
    const big = L.layout(k, { ...pair, fireImg, iceImg }, 2);
    // Scale down in halving steps so the outlines stay smooth.
    let c = big;
    while (c.width / 2 > width) { const h = L.canvas(c.width / 2, c.height / 2), g = h.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, h.width, h.height); c = h; }
    const out = L.canvas(width, Math.round(c.height * width / c.width)), g = out.getContext('2d');
    g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, out.width, out.height);
    return out.toDataURL('image/png');
  }, { pair, k: CLIP_LOGO.layout, width: CLIP_LOGO.width });
  const wm = await page.evaluate(() => window.MFTLogo.watermark(96, { pill: true }).toDataURL('image/png'));
  const files = [[`logo_${CLIP_LOGO.pair}${CLIP_LOGO.layout}.png`, logo], ['watermark_ets.png', wm]];
  for (const [name, png] of files) {
    const tmp = join(dir, `_${name}`);
    writeFileSync(tmp, fromDataUrl(png));
    // Lossless recompression (Chromium's PNG encoder is fast, not small); same pixels, smaller file.
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', tmp, '-compression_level', '100', '-pred', 'mixed', '-map_metadata', '-1', '-bitexact', join(dir, name)]);
    rmSync(tmp);
  }
  return files.map(([n]) => n);
}

async function main() {
  if (CLIP_ASSETS) {
    const { chromium } = require('playwright');
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({ viewport: { width: 800, height: 600 }, deviceScaleFactor: 1 });
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>');
      await page.addScriptTag({ path: join(HERE, 'draw.js') });
      if (!await page.evaluate(svg => window.MFTLogo.init(svg), MEDALLION_SVG)) throw new Error('Arial Black is not available to Chromium');
      const dir = join(ROOT, CLIP_ASSETS);
      const names = await clipAssets(page, dir);
      if (errors.length) throw new Error('page errors: ' + errors.join(' | '));
      console.log(`wrote ${names.join(', ')} to ${dir}`);
    } finally { await browser.close(); }
    return;
  }
  mkdirSync(OUT, { recursive: true });
  const frames = extractFrames();
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 800, height: 600 }, deviceScaleFactor: 1 });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>');
    await page.addScriptTag({ path: join(HERE, 'draw.js') });
    const fontOk = await page.evaluate(svg => window.MFTLogo.init(svg), MEDALLION_SVG);
    if (!fontOk) throw new Error('Arial Black is not available to Chromium: the wordmark needs it (same font as tools/clips/overlay.html)');

    const written = [];
    const write = (name, buf) => { writeFileSync(join(OUT, name), buf); written.push(name); };

    // Logos: drawn at 2 px per layout unit, so a logo is about 1,800 to 2,800 px wide: sharp
    // when scaled down to the clip's top third (880 px wide) or to a store banner.
    for (const p of PAIRS) {
      const pair = { fire: dataUrl(join(CREATURES, p.fire)), ice: dataUrl(join(CREATURES, p.ice)), fireMirror: p.fireMirror, iceMirror: p.iceMirror, pal: p.pal, seed: p.seed };
      for (const [k] of LAYOUTS) {
        const png = await page.evaluate(async ({ pair, k }) => {
          const L = window.MFTLogo;
          const fireImg = await L.loadImg(pair.fire), iceImg = await L.loadImg(pair.ice);
          return L.layout(k, { ...pair, fireImg, iceImg }, 2).toDataURL('image/png');
        }, { pair, k });
        write(`logo_${p.id}${k}.png`, fromDataUrl(png));
      }
    }
    write('watermark_ets.png', fromDataUrl(await page.evaluate(() => window.MFTLogo.watermark(96).toDataURL('image/png'))));

    // The check sheet.
    const logos = {};
    for (const p of PAIRS) for (const [k] of LAYOUTS) logos[`${p.id}${k}`] = dataUrl(join(OUT, `logo_${p.id}${k}.png`));
    const sheet = await page.evaluate(async ({ frames, logos, pairs, layouts, watermark, week }) => {
      const L = window.MFTLogo;
      const img = {};
      for (const [k, v] of Object.entries(frames)) img[k] = await L.loadImg(v);
      for (const [k, v] of Object.entries(logos)) img[k] = await L.loadImg(v);
      const wm = await L.loadImg(watermark);

      // Clip geometry (tools/clips/overlay.html): 1080×1920, nothing in the right 140 px or the
      // bottom 320 px (platform buttons). The logo's place is the top third (0 to 640 px),
      // inside x 60 to 940, below the game's coin bar, and ending by y 506 so it stays above the
      // hatch pop-up (its top edge is at about y 525 in the W50 hatch frame).
      const CW = 1080, CH = 1920, THIRD = 640, BOX = { x: 60, y: 96, w: 880, h: 410 };
      const PHONE = 390 / 1080; // a 1080-wide clip shown full width on a 390-pt-wide phone
      const TW = Math.round(CW * PHONE), TH = Math.round(CH * PHONE);

      /** A full-size clip frame with the logo placed in the top third, shrunk to phone size. */
      const framed = (frame, logo, wmAlpha = 0) => {
        const c = L.canvas(CW, CH), g = c.getContext('2d');
        g.drawImage(frame, 0, 0, CW, CH);
        if (logo) L.fitInto(g, logo, BOX.x, BOX.y, BOX.w, BOX.h);
        if (wmAlpha) { const h = 72, w = wm.width * h / wm.height; g.globalAlpha = wmAlpha; g.drawImage(wm, 36, CH - 320 - h - 12, w, h); g.globalAlpha = 1; }
        // Guides: the top third and the right-hand button strip.
        g.setLineDash([18, 12]); g.lineWidth = 4; g.strokeStyle = 'rgba(236,72,153,.9)';
        g.beginPath(); g.moveTo(0, THIRD); g.lineTo(CW, THIRD); g.stroke();
        g.strokeStyle = 'rgba(236,72,153,.55)';
        g.beginPath(); g.moveTo(CW - 140, 0); g.lineTo(CW - 140, CH - 320); g.lineTo(0, CH - 320); g.stroke();
        g.setLineDash([]);
        const t = L.canvas(TW, TH), tg = t.getContext('2d');
        tg.imageSmoothingQuality = 'high'; tg.drawImage(c, 0, 0, TW, TH);
        return t;
      };

      const M = 40, GAP = 14, CELL = TW * 2 + GAP, COLGAP = 40;
      const SW = M * 2 + CELL * 3 + COLGAP * 2;
      const ROWH = 40 + 54 + TH + 16 + 92;
      const SH = 120 + ROWH * 2 + 60 + 54 + TH + M;
      const s = L.canvas(SW, SH), g = s.getContext('2d');
      g.fillStyle = '#F4F1F8'; g.fillRect(0, 0, SW, SH);
      g.fillStyle = L.PLUM; g.textBaseline = 'alphabetic';
      g.font = '700 40px "Segoe UI", Arial, sans-serif';
      g.fillText(`Monster Fusion Tycoon logo options (brief 065, PROVISIONAL): over real ${week} clip frames at phone size`, M, 62);
      g.font = '400 24px "Segoe UI", Arial, sans-serif';
      g.fillText('Each option on the hatch reveal (left) and the fusion reveal (right). Pink dashes: the top third (640 px) and the platform button strips. Under each: the logo 64 px tall on light and dark.', M, 100);

      let y = 120;
      for (const p of pairs) {
        layouts.forEach(([k, name], i) => {
          const x = M + i * (CELL + COLGAP);
          const id = `${p.id}${k}`, logo = img[id];
          g.fillStyle = L.PLUM;
          if (i === 0) { g.font = '600 26px "Segoe UI", Arial, sans-serif'; g.fillText(p.label, M, y + 32); }
          g.font = '700 32px "Segoe UI", Arial, sans-serif';
          g.fillText(`${id}  ${name}`, x, y + 40 + 38);
          g.drawImage(framed(img.hatch, logo), x, y + 40 + 54);
          g.drawImage(framed(img.fusion, logo), x + TW + GAP, y + 40 + 54);
          // 64 px copies on light and dark.
          const ty = y + 40 + 54 + TH + 16, tw = (CELL - GAP) / 2;
          g.fillStyle = '#FFFFFF'; g.fillRect(x, ty, tw, 92);
          g.fillStyle = '#1E1828'; g.fillRect(x + tw + GAP, ty, tw, 92);
          const h = 64, w = logo.width * h / logo.height;
          g.drawImage(logo, x + (tw - w) / 2, ty + 14, w, h);
          g.drawImage(logo, x + tw + GAP + (tw - w) / 2, ty + 14, w, h);
        });
        y += ROWH;
      }
      // Watermark row: at 40% on a real frame (bottom left, above the button strip), and on its own.
      y += 20;
      g.fillStyle = L.PLUM; g.font = '700 32px "Segoe UI", Arial, sans-serif';
      g.fillText('Studio watermark (watermark_ets.png): at 40% on the Dex frame, and full strength on dark and light', M, y + 38);
      g.drawImage(framed(img.dex, null, 0.4), M, y + 54);
      g.drawImage(framed(img.hatch, null, 0.4), M + TW + GAP, y + 54);
      const wx = M + CELL + COLGAP, ww = SW - wx - M;
      g.fillStyle = '#1E1828'; g.fillRect(wx, y + 54, ww, TH / 2 - 8);
      g.fillStyle = '#C9C2D6'; g.fillRect(wx, y + 54 + TH / 2 + 8, ww, TH / 2 - 8);
      for (const [yy, a] of [[y + 54, 1], [y + 54 + TH / 2 + 8, 1]]) {
        const h = 96, w = wm.width * h / wm.height;
        g.globalAlpha = a; g.drawImage(wm, wx + (ww - w) / 2, yy + (TH / 2 - 8 - h) / 2, w, h); g.globalAlpha = 1;
      }
      return s.toDataURL('image/jpeg', 0.9);
    }, { frames, logos, pairs: PAIRS.map(p => ({ id: p.id, label: p.label })), layouts: LAYOUTS, watermark: dataUrl(join(OUT, 'watermark_ets.png')), week: WEEK });
    write('logo-options.jpg', fromDataUrl(sheet));

    if (errors.length) throw new Error('page errors:\n' + errors.join('\n'));
    console.log(`wrote ${written.length} files to ${OUT}:\n  ${written.join('\n  ')}`);
  } finally {
    await browser.close();
  }
}

main().catch(e => { console.error(e.stack || e.message); process.exit(1); });
