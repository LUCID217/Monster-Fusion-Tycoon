// ============================================================================
// tools/clips/overlays.mjs: the CTA pill and end card as transparent PNGs, one set
// per language, from strings.json (brief 060 step 5). Drawn by overlay.html in Chromium,
// so á, ã, ñ and the rest come out clean.
//
//   node tools/clips/overlays.mjs [--out <dir>]     → <dir>/<LANG>_title.png, <LANG>_pill.png, <LANG>_end.png
//                                                     and boxes.json (where each one draws, for the self-check)
// The title (brief 063) is the game's name in the end card's logo style; it is the same
// in every language but drawn per language so every file has its own set.
// ============================================================================

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { HERE, CLIP, playwright, args, isMain } from './lib.mjs';

export function loadStrings() {
  const s = JSON.parse(readFileSync(join(HERE, 'strings.json'), 'utf8'));
  for (const lang of CLIP.langs) {
    const row = s.langs[lang];
    if (!row || !row.pill || !row.bio || !row.sub) throw new Error(`strings.json: ${lang} is missing pill, bio or sub`);
  }
  return s;
}

/**
 * Render every language's overlays into outDir. Returns { [lang]: { title, pill, end } } (file paths).
 * Also writes boxes.json: { [lang]: { [kind]: { x, y, w, h } } }, the drawn area of each.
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
    for (const kind of ['title', 'pill', 'end']) {
      await page.evaluate(([k, text]) => window.drawOverlay(k, text), [kind, t]);
      // Nothing may cross the safe zones (bottom 320 px, right 140 px).
      const box = await page.evaluate(() => {
        let r = { left: 1e9, top: 1e9, right: 0, bottom: 0 };
        document.querySelectorAll('.pill, .name, .bio, .sub, .studio').forEach(n => {
          const b = n.getBoundingClientRect();
          r = { left: Math.min(r.left, b.left), top: Math.min(r.top, b.top), right: Math.max(r.right, b.right), bottom: Math.max(r.bottom, b.bottom) };
        });
        return r;
      });
      if (box.right > CLIP.width - 140 || box.bottom > CLIP.height - 320) {
        throw new Error(`${lang} ${kind}: text reaches ${Math.round(box.right)}×${Math.round(box.bottom)}, into the platform button zone`);
      }
      boxes[lang][kind] = { x: Math.floor(box.left), y: Math.floor(box.top), w: Math.ceil(box.right - box.left), h: Math.ceil(box.bottom - box.top) };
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
