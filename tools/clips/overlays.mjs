// ============================================================================
// tools/clips/overlays.mjs: the hook lines, the rarity pops, the CTA pill, the studio
// watermark and the end card as transparent PNGs, one set per language, from strings.json
// (briefs 060, 066, 087, 098). Drawn by overlay.html in Chromium, so á, ã, ñ and the rest come out clean.
//
//   node tools/clips/overlays.mjs [--out <dir>]
//     → <dir>/<LANG>_hook_<moment>_<n>.png (one per pool line), <LANG>_pop_<kind>[_new]_<step>.png, <LANG>_pill.png,
//       <LANG>_watermark.png, <LANG>_end.png and boxes.json (where each draws, for the self-check)
// Brief 087: the 2C logo is only on the end card. A pop is drawn at POP_STEPS scales, so
// burn.mjs can make it pop in (big for a frame, then settling).
// ============================================================================

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { HERE, CLIP, playwright, args, isMain } from './lib.mjs';

export const MOMENTS = ['hatch', 'fusion', 'dex'];
/** The pops a reveal can earn (recipes.mjs popFor): the rarity line, with or without the new-species line. */
export const POPS = ['uncommon', 'rare', 'epic', 'legendary', 'new', 'uncommon_new', 'rare_new', 'epic_new', 'legendary_new'];
/** A pop's scales, frame by frame as it lands (the last one holds). */
export const POP_STEPS = [1.45, 1.18, 1.0];
const STRINGS = JSON.parse(readFileSync(join(HERE, 'strings.json'), 'utf8'));
/** Each moment's pool of hook lines, by number (brief 098): { hatch: ['1', '2', ...], ... }. */
export const HOOK_POOLS = Object.fromEntries(MOMENTS.map(m => [m, Object.keys(STRINGS.langs.EN.hook[m])]));
export const KINDS = [...MOMENTS.flatMap(m => HOOK_POOLS[m].map(n => `hook_${m}_${n}`)), ...POPS.flatMap(p => POP_STEPS.map((_, i) => `pop_${p}_${i}`)), 'pill', 'watermark', 'end'];

/** Where the hook, the pop and the watermark go, from config.json (brief 087). */
export const LAYOUT = { hook: CLIP.hook, pop: CLIP.pop, watermark: CLIP.watermark };

/** A drawn rectangle as whole pixels. */
const rect = b => ({ x: Math.floor(b.left), y: Math.floor(b.top), w: Math.ceil(b.right - b.left), h: Math.ceil(b.bottom - b.top) });

export function loadStrings() {
  const s = JSON.parse(readFileSync(join(HERE, 'strings.json'), 'utf8'));
  for (const lang of CLIP.langs) {
    const row = s.langs[lang];
    if (!row || !row.pill || !row.bio || !row.sub) throw new Error(`strings.json: ${lang} is missing pill, bio or sub`);
    for (const m of MOMENTS) for (const n of HOOK_POOLS[m]) if (!row.hook?.[m]?.[n]) throw new Error(`strings.json: ${lang} is missing hook.${m}.${n}`);
    for (const k of ['uncommon', 'rare', 'epic', 'new']) if (!row.pop?.[k]) throw new Error(`strings.json: ${lang} is missing pop.${k}`);
  }
  return s;
}

/** The text a kind draws with (pure). */
export function textFor(kind, row, strings) {
  const t = { ...row, game: strings.game, studio: strings.studio };
  const m = /^hook_([a-z]+)_(\d+)$/.exec(kind);
  if (m) return { ...t, hook: row.hook[m[1]][m[2]], draw: 'hook', solidBand: m[1] === 'dex' };
  const p = /^pop_(uncommon|rare|epic|legendary|new)(_new)?_(\d)$/.exec(kind);
  if (p) {
    // A rarity with no line in this language yet (legendary: EN only): the new-species line alone, never an English word.
    if (!row.pop[p[1]] && p[2]) return { ...t, draw: 'pop', popText: row.pop.new, popNew: null, popColor: '#FFD23F', popScale: POP_STEPS[Number(p[3])] };
    const k = p[1], color = k === 'new' ? '#FFD23F' : CLIP.rarity.colors[k];
    return { ...t, draw: 'pop', popText: row.pop[k] ?? strings.langs.EN.pop[k], // legendary: EN only for now (the hand-off flags it)
      popNew: p[2] ? row.pop.new : null, popColor: color, popScale: POP_STEPS[Number(p[3])] };
  }
  return { ...t, draw: kind };
}

/**
 * Render every language's overlays into outDir. Returns { [lang]: { [kind]: file } }.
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
    out[lang] = {};
    for (const kind of KINDS) {
      const t = textFor(kind, strings.langs[lang], strings);
      const fit = await page.evaluate(([k, text, layout]) => window.drawOverlay(k, text, layout), [t.draw, t, LAYOUT]);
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
        document.querySelectorAll('.pill, .bio, .sub, img, .hook, .pop').forEach(n => { each[n.className] = drawn(n); });
        return each;
      });
      const all = Object.values(parts);
      const box = { left: Math.min(...all.map(b => b.left)), top: Math.min(...all.map(b => b.top)), right: Math.max(...all.map(b => b.right)), bottom: Math.max(...all.map(b => b.bottom)) };
      // The hook's dark band is a backdrop, not a drawn box: only the text counts for the safe zones.
      if (box.right > CLIP.width - 140 || box.bottom > CLIP.height - 320) {
        throw new Error(`${lang} ${kind}: reaches ${Math.round(box.right)}×${Math.round(box.bottom)}, into the platform button zone`);
      }
      boxes[lang][kind] = rect(box);
      if (t.draw === 'hook') (boxes[lang].hookFits ??= {})[kind.slice(5).replace('_', '.')] = fit.hookPx >= CLIP.hook.fontPx; // at the full font size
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
