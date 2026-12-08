// ============================================================================
// tools/clips/compare_capture.mjs: which way of recording keeps the picture?
// (brief 060 step 3: try Playwright recordVideo at 1080×1920 first; compare a
// frame against page.screenshot at the same moment; switch to CDP screencast if blocky.)
//
//   node tools/clips/compare_capture.mjs [--out <dir>]
//
// Records the same Dex page turn twice on the live game, once with recordVideo and
// once with Page.startScreencast, and scores a still frame from each against a
// page.screenshot of the same screen (PSNR in dB, higher is closer; above ~38 dB
// is visually the same). Also saves a motion frame from each (mid page turn) and
// side-by-side crops to compare.png for a human look.
// ============================================================================

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { playwright, args, ROOT } from './lib.mjs';
import { CAPTURE } from './capture.mjs';

const a = args();
const OUT = a.out || join(ROOT, 'output', 'clips', '_compare');
mkdirSync(OUT, { recursive: true });
const { chromium } = playwright();
const browser = await chromium.launch();
const W = Math.round(CAPTURE.viewport.width * CAPTURE.deviceScaleFactor);
const H = Math.round(CAPTURE.viewport.height * CAPTURE.deviceScaleFactor);

async function open(extra = {}) {
  const ctx = await browser.newContext({ viewport: CAPTURE.viewport, deviceScaleFactor: CAPTURE.deviceScaleFactor,
    hasTouch: true, isMobile: true, serviceWorkers: 'block', ...extra });
  const page = await ctx.newPage();
  await page.goto(CAPTURE.url);
  await page.waitForSelector('#tabs .tab');
  const skip = await page.$('#tut-skip'); if (skip) await skip.click();
  await page.click('#tabs .tab[data-tab="collection"]');
  await page.waitForSelector('#dex-book');
  await page.waitForTimeout(1500);
  return { ctx, page };
}

// 1. recordVideo
const vdir = join(OUT, 'video'); mkdirSync(vdir, { recursive: true });
let { ctx, page } = await open({ recordVideo: { dir: vdir, size: { width: W, height: H } } });
// Times are counted back from the end of the video (it starts before the page loads, at an unknown moment).
const vClick = Date.now();
await page.click('#dex-next');
await page.waitForTimeout(1500);
const vShot = Date.now();
writeFileSync(join(OUT, 'shot_video.png'), await page.screenshot());
await page.waitForTimeout(1200);
const vEnd = Date.now();
const videoPath = await page.video().path();
await ctx.close();
const backMotion = (vEnd - vClick) / 1000 - 0.15; // seconds before the end: mid page turn
const backStill = (vEnd - vShot) / 1000 - 0.2;    // seconds before the end: the screenshot's screen

// 2. screencast
({ ctx, page } = await open());
const cdp = await ctx.newCDPSession(page);
const frames = [];
cdp.on('Page.screencastFrame', ({ data, sessionId }) => { frames.push({ at: Date.now(), data }); cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {}); });
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: CAPTURE.jpegQuality, maxWidth: W, maxHeight: H, everyNthFrame: 1 });
await page.waitForTimeout(300);
const c0 = Date.now();
await page.click('#dex-next');
await page.waitForTimeout(1500);
writeFileSync(join(OUT, 'shot_cast.png'), await page.screenshot());
await page.waitForTimeout(500);
await cdp.send('Page.stopScreencast');
await ctx.close();
const lastCast = frames[frames.length - 1];
const motionCast = frames.find(f => f.at >= c0 + 150) || lastCast;

// 3. Score in a browser page (decode the webm with <video>, compare pixels on a canvas).
const judge = await browser.newPage({ viewport: { width: 400, height: 300 } });
const b64 = p => readFileSync(p).toString('base64');
const result = await judge.evaluate(async ({ video, backStill, backMotion, shotV, shotC, castStill, castMotion, W, H }) => {
  const img = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
  const pixels = el => { const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); g.drawImage(el, 0, 0, W, H); return { c, d: g.getImageData(0, 0, W, H).data }; };
  const psnr = (x, y) => { let s = 0, n = 0; for (let i = 0; i < x.length; i += 4) for (let k = 0; k < 3; k++) { const e = x[i + k] - y[i + k]; s += e * e; n++; } const mse = s / n; return mse === 0 ? 99 : 10 * Math.log10(255 * 255 / mse); };
  const v = document.createElement('video'); v.muted = true; v.src = 'data:video/webm;base64,' + video;
  await new Promise(r => { v.onloadeddata = r; v.onerror = r; });
  // A webm from recordVideo may report Infinity until it has been seeked past its end once.
  if (!isFinite(v.duration)) await new Promise(r => { v.ondurationchange = () => isFinite(v.duration) && r(); v.currentTime = 1e6; });
  const seek = t => new Promise(r => { v.onseeked = r; v.currentTime = Math.max(0, t); });
  await seek(v.duration - backStill); const vStill = pixels(v);
  await seek(v.duration - backMotion); const vMotion = pixels(v);
  // How much of the frame is the page? Count pixels that match the bottom-right corner (the padding colour).
  const pad = vStill.d.slice((W * H - 1) * 4, (W * H - 1) * 4 + 3);
  let padded = 0;
  for (let i = 0; i < vStill.d.length; i += 4) if (Math.abs(vStill.d[i] - pad[0]) + Math.abs(vStill.d[i + 1] - pad[1]) + Math.abs(vStill.d[i + 2] - pad[2]) < 6) padded++;
  const sV = pixels(await img('data:image/png;base64,' + shotV));
  const sC = pixels(await img('data:image/png;base64,' + shotC));
  const cS = pixels(await img('data:image/jpeg;base64,' + castStill));
  const cM = pixels(await img('data:image/jpeg;base64,' + castMotion));
  // Side by side crops (the dex grid): video still | screencast still | video motion | screencast motion.
  const out = document.createElement('canvas'); out.width = 4 * 540; out.height = 700; const g = out.getContext('2d');
  [vStill.c, cS.c, vMotion.c, cM.c].forEach((c, i) => g.drawImage(c, 0, 520, 540, 700, i * 540, 0, 540, 700));
  return {
    videoDuration: v.duration,
    videoSize: `${v.videoWidth}x${v.videoHeight}`,
    videoPaddedShare: +(padded / (W * H)).toFixed(3),
    psnrVideo: +psnr(vStill.d, sV.d).toFixed(2),
    psnrCast: +psnr(cS.d, sC.d).toFixed(2),
    compare: out.toDataURL('image/png').split(',')[1],
  };
}, { video: b64(videoPath), backStill, backMotion, shotV: b64(join(OUT, 'shot_video.png')), shotC: b64(join(OUT, 'shot_cast.png')),
  castStill: lastCast.data, castMotion: motionCast.data, W, H });
writeFileSync(join(OUT, 'compare.png'), Buffer.from(result.compare, 'base64'));
await browser.close();
const verdict = result.psnrCast > result.psnrVideo ? 'cdp-screencast' : 'recordVideo';
const report = {
  recordVideo: { psnrDb: result.psnrVideo, size: result.videoSize, paddedShare: result.videoPaddedShare,
    file: videoPath, kb: Math.round(readFileSync(videoPath).length / 1024) },
  screencast: { psnrDb: result.psnrCast, jpegQuality: CAPTURE.jpegQuality, frames: frames.length },
  verdict,
  note: 'PSNR of a still frame against page.screenshot of the same screen. compare.png: video still | screencast still | video mid-turn | screencast mid-turn.',
};
writeFileSync(join(OUT, 'compare.json'), JSON.stringify(report, null, 1));
console.log(JSON.stringify(report, null, 1));
