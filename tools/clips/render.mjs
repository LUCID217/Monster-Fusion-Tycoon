// ============================================================================
// tools/clips/render.mjs: draws a clip's output frames (briefs 087, 098).
//
// For each planned frame (cut.mjs planClip): the source screencast frame, cropped to the
// action, zoomed to 1080×1920, with the beat state on top: punch-in scale, rotation kick,
// whip slide and blur, the white flash and the rarity ring. Drawn on a canvas in Chromium
// (the frames are served to the page from disk through a route, so the canvas is never
// tainted), written as JPEGs for ffmpeg (lossless PNGs in the calm-hd profile). Only real footage is drawn: nothing is invented
// on top of it but the camera moves, the flash and the ring.
// ============================================================================

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CLIP } from './lib.mjs';

const HOST = 'http://clip-render.local';

const PAGE = `<!doctype html><html><body style="margin:0;background:#000">
<canvas id="c" width="${CLIP.width}" height="${CLIP.height}"></canvas>
<script>
const c = document.getElementById('c'), g = c.getContext('2d');
const cache = new Map();
async function img(name) {
  if (!cache.has(name)) {
    if (cache.size > 6) cache.delete(cache.keys().next().value);
    cache.set(name, fetch('/f/' + name).then(r => r.blob()).then(b => createImageBitmap(b)));
  }
  return cache.get(name);
}
window.draw = async (f, sx) => {
  const W = ${CLIP.width}, H = ${CLIP.height};
  const im = await img(f.src);
  g.save();
  g.fillStyle = '#2A2238';
  g.fillRect(0, 0, W, H);
  g.filter = f.blur > 0.5 ? 'blur(' + f.blur.toFixed(1) + 'px)' : 'none';
  g.translate(W / 2 + f.dx * W, H / 2);
  g.rotate(f.rot * Math.PI / 180);
  g.scale(f.scale, f.scale);
  g.imageSmoothingQuality = 'high';
  const k = sx; // source pixels per CSS px
  if (f.tiles) {
    // Brief 098: a fusion's two parents, each a crop of its own card in the den, over a soft blur of the same cards.
    const b = f.backdrop;
    g.save(); g.filter = 'blur(70px)';
    g.drawImage(im, b.x * k, b.y * k, b.w * k, b.h * k, -W / 2 - 160, -H / 2 - 160, W + 320, H + 320);
    g.restore();
    g.fillStyle = 'rgba(88, 60, 150, .42)'; g.fillRect(-W, -H, 2 * W, 2 * H);
    for (const { from: s, to: d } of f.tiles) {
      const x = d.x - W / 2, y = d.y - H / 2;
      g.save();
      g.fillStyle = '#fff'; g.shadowColor = 'rgba(30, 18, 50, .5)'; g.shadowBlur = 40; g.shadowOffsetY = 14;
      g.beginPath(); g.roundRect(x - 10, y - 10, d.w + 20, d.h + 20, 58); g.fill();
      g.shadowColor = 'transparent';
      g.beginPath(); g.roundRect(x, y, d.w, d.h, 48); g.clip();
      g.drawImage(im, s.x * k, s.y * k, s.w * k, s.h * k, x, y, d.w, d.h);
      g.restore();
    }
  } else {
    g.drawImage(im, f.crop.x * k, f.crop.y * k, f.crop.w * k, f.crop.h * k, -W / 2, -H / 2, W, H);
    const my = f.maskFrom ? (f.maskFrom - f.crop.y) * W / f.crop.w - H / 2 : H;
    if (my < H / 2) {
      // Calm week: under the reveal card the page is drawn plain (its own colour, read beside the card), so no heading is cut off mid-word.
      const s = new OffscreenCanvas(1, 1).getContext('2d'); s.drawImage(im, 4 * k, (f.maskFrom + 2) * k, 1, 1, 0, 0, 1, 1);
      const [r, gr, b2] = s.getImageData(0, 0, 1, 1).data, fade = g.createLinearGradient(0, my, 0, my + 24);
      fade.addColorStop(0, 'rgba(' + r + ',' + gr + ',' + b2 + ',0)'); fade.addColorStop(1, 'rgb(' + r + ',' + gr + ',' + b2 + ')');
      g.fillStyle = fade; g.fillRect(-W / 2 - 4, my, W + 8, H / 2 - my + 4);
    }
  }
  g.restore();
  if (f.ring && f.ring.box) {
    const b = f.ring.box, u = f.ring.u;
    const cx = W / 2 + (b.x + b.w / 2 - W / 2) * f.scale, cy = H / 2 + (b.y + b.h / 2 - H / 2) * f.scale;
    const r = (b.w / 2) * f.scale * (f.ring.from + (f.ring.to - f.ring.from) * (1 - (1 - u) ** 2));
    g.save();
    g.globalAlpha = Math.max(0, 1 - u) * 0.9;
    g.lineWidth = 26 * (1 - u) + 6;
    g.strokeStyle = f.ring.color;
    g.shadowColor = f.ring.color; g.shadowBlur = 30;
    g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke();
    g.globalAlpha = Math.max(0, 1 - u * 1.3) * 0.6;
    g.lineWidth = 8;
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6 + 0.26, r0 = r * 1.08, r1 = r * (1.2 + 0.25 * u);
      g.beginPath(); g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); g.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); g.stroke();
    }
    g.restore();
  }
  if (f.flash > 0) { g.fillStyle = 'rgba(255,255,255,' + f.flash.toFixed(3) + ')'; g.fillRect(0, 0, W, H); }
  return ${JSON.stringify(CLIP.drawnFrames)} === 'png' ? c.toDataURL('image/png').slice(22) : c.toDataURL('image/jpeg', 0.93).slice(23);
};
</script></body></html>`;

/** Draw every planned frame into outDir as 00000.jpg, 00001.jpg, ... */
export async function renderFrames(browser, framesDir, planFrames, outDir) {
  const page = await browser.newPage({ viewport: { width: CLIP.width, height: CLIP.height }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route(`${HOST}/**`, route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: PAGE });
    if (url.pathname.startsWith('/f/')) return route.fulfill({ contentType: /\.png$/.test(url.pathname) ? 'image/png' : 'image/jpeg', body: readFileSync(join(framesDir, decodeURIComponent(url.pathname.slice(3)))) });
    return route.fulfill({ status: 404, body: '' });
  });
  await page.goto(`${HOST}/`);
  // Source pixels per CSS px, read from a frame (the capture's real device scale).
  const first = planFrames[0].src;
  const sx = await page.evaluate(async n => (await (await fetch('/f/' + n)).blob().then(b => createImageBitmap(b))).width, first) / (await import('./lib.mjs')).CONFIG.capture.viewport.width;
  for (let i = 0; i < planFrames.length; i++) {
    const b64 = await page.evaluate(([f, k]) => window.draw(f, k), [planFrames[i], sx]);
    writeFileSync(join(outDir, `${String(i).padStart(5, '0')}.${CLIP.drawnFrames}`), Buffer.from(b64, 'base64'));
  }
  await page.close();
  if (errors.length) throw new Error('render errors: ' + errors.join(' | '));
}
