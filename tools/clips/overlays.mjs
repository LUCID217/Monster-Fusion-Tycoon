// ============================================================================
// tools/clips/overlays.mjs: the logo hook, the CTA pill, the studio watermark and the end
// card as transparent PNGs, one set per language, from strings.json (briefs 060, 066).
// Drawn by overlay.html in Chromium, so á, ã, ñ and the rest come out clean.
//
//   node tools/clips/overlays.mjs [--out <dir>]
//     → <dir>/<LANG>_logo.png, <LANG>_pill.png, <LANG>_watermark.png, <LANG>_end.png
//       and boxes.json (where each one draws, for the self-check)
// The logo and the watermark (brief 066: tools/clips/brand/) are the same in every
// language but drawn per language so every file has its own set.
// ============================================================================

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { HERE, CLIP, playwright, args, isMain } from './lib.mjs';

export const KINDS = ['logo', 'pill', 'watermark', 'end'];

/** Where the logo and the watermark go, from config.json (brief 066). */
export const LAYOUT = { logoBox: CLIP.logo.box, watermark: CLIP.watermark };

/** A drawn rectangle as whole pixels. */
const rect = b => ({ x: Math.floor(b.left), y: Math.floor(b.top), w: Math.ceil(b.right - b.left), h: Math.ceil(b.bottom - b.top) });

export function loadStrings() {
  const s = JSON.parse(readFileSync(join(HERE, 'strings.json'), 'utf8'));
  for (const lang of CLIP.langs) {
    const row = s.langs[lang];
    if (!row || !row.pill || !row.bio || !row.sub) throw new Error(`strings.json: ${lang} is missing pill, bio or sub`);
  }
  return s;
}

/**
 * Render every language's overlays into outDir. Returns { [lang]: { logo, pill, watermark, end } } (file paths).
 * Also writes boxes.json: { [lang]: { [kind]: { x, y, w, h }, endLogo, endBio } }, the drawn area of each
 * (an image's drawn area is the picture itself, not its empty margin).
 * Pass a launched browser to reuse it.
 */
export async function renderOverlays(outDir, browser = null) {
  mkdirSync(outDir, { recursive: true });
  const strings = loadStrings();
  const own = !browser;
  if (own) browser = await playwright().chromium.launch();
  const page = await browser.newPage({ viewport: { width: CLIP.width, height: CLIP.height }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(pathToFileURL(join(HERE, 'overlay.html')).href);
  const out = {}, boxes = {};
  for (const lang of CLIP.langs) {
    boxes[lang] = {};
    const t = { ...strings.langs[lang], game: strings.game, studio: strings.studio };
    out[lang] = {};
    for (const kind of KINDS) {
      await page.evaluate(([k, text, layout]) => window.drawOverlay(k, text, layout), [kind, t, LAYOUT]);
      // Nothing may cross the safe zones (bottom 320 px, right 140 px).
      const parts = await page.evaluate(() => {
        // object-fit: contain draws the picture smaller than its element: measure what is drawn.
        const drawn = n => {
          const b = n.getBoundingClientRect();
          if (n.tagName !== 'IMG' || !n.naturalWidth) return { left: b.left, top: b.top, right: b.right, bottom: b.bottom };
          const k = Math.min(b.width / n.naturalWidth, b.height / n.naturalHeight), w = n.naturalWidth * k, h = n.naturalHeight * k;
          const left = b.left + (b.width - w) / 2, top = b.top + (b.height - h) / 2;
          return { left, top, right: left + w, bottom: top + h };
        };
        const each = {};
        document.querySelectorAll('.pill, .bio, .sub, img').forEach(n => { each[n.className] = drawn(n); });
        return each;
      });
      const all = Object.values(parts);
      const box = { left: Math.min(...all.map(b => b.left)), top: Math.min(...all.map(b => b.top)), right: Math.max(...all.map(b => b.right)), bottom: Math.max(...all.map(b => b.bottom)) };
      if (box.right > CLIP.width - 140 || box.bottom > CLIP.height - 320) {
        throw new Error(`${lang} ${kind}: reaches ${Math.round(box.right)}×${Math.round(box.bottom)}, into the platform button zone`);
      }
      boxes[lang][kind] = rect(box);
      if (kind === 'end') { boxes[lang].endLogo = rect(parts['end-logo']); boxes[lang].endBio = rect(parts.bio); }
      const file = join(outDir, `${lang}_${kind}.png`);
      await page.screenshot({ path: file, omitBackground: true });
      out[lang][kind] = file;
    }
  }
  await page.close();
  writeFileSync(join(outDir, 'boxes.json'), JSON.stringify(boxes, null, 1));
  if (own) await browser.close();
  if (errors.length) throw new Error('overlay.html errors: ' + errors.join(' | '));
  return out;
}

if (isMain(import.meta.url)) {
  const a = args();
  const dir = a.out || join('output', 'clips', '_overlays');
  const out = await renderOverlays(dir);
  console.log(`overlays for ${Object.keys(out).join(', ')} → ${dir}`);
}
