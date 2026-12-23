// ============================================================================
// live_scene.js — the paintings come alive (Eugene, 23 Dec 2026): clouds drift, the far island bobs, windows flicker, and each
// island does its own thing (lava runs and drips, snow falls and icicles drip, stone sheds dust and pebbles, water falls, leaves
// drift). Behind the creatures, in the home screen, the Fusion Chamber and the wide backdrop on a computer.
// Cheap on purpose: small layers moved by CSS transform and opacity only, so the compositor runs them and no script does
// per frame. Fewer on a slow device (ETSAO's density), none under reduced motion, paused off screen.
// Every number below is % of the painting's width, measured on the paintings (the zones are 200 tall, the meadow 177.6).
// ============================================================================
import { CONFIG } from './config.js';
import { dense } from './etsao.js';

const L = () => CONFIG.ui.live;
const still = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
/** The painting's height in % of its width. */
export const SCENE_H = { meadow: 177.6, ember: 200, stone: 200, frost: 200, tide: 200, grove: 200, fusion: 200 };

let seed = 1;
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const between = (a, b) => a + rnd() * (b - a);
const n1 = v => +v.toFixed(2);
/** One moving bit. x, y: its centre; w, h: its size; d: seconds; the rest are CSS variables. It starts part-way through. */
const bit = (cls, x, y, w, h, d, vars = '') =>
  `<i class="lv ${cls}" style="--x:${n1(x - w / 2)};--y:${n1(y - h / 2)};--w:${n1(w)};--h:${n1(h)};--d:${n1(d)}s;--t:-${n1(rnd() * d)}s;${vars}"></i>`;
const many = (n, f) => Array.from({ length: dense(n) }, (_, i) => f(i)).join('');
const glow = (x, y, w, h, c, d = between(3, 5)) => bit('lv-glow', x, y, w, h, d, `--c:${c}`);

/** The sky every painting shares: two banks that sway, loose clouds that cross, the far island. `from`: where the open sky
 *  starts (the Grove's tree and the Tide's palm stand in front of the left side, so nothing drifts over them). */
function sky(from = -32) {
  const cross = (cls, y, w, h, d, back) => bit(`lv-puff ${cls}`, 0, y, w, h, d, back ? `--from:112;--to:${from}` : `--from:${from};--to:112`);
  return `<i class="lv-castle"><i class="lv-castle-sky"></i><i class="lv-castle-isle"></i></i>
    ${from > 40 ? '' : '<i class="lv lv-bank left"></i>'}<i class="lv lv-bank right"></i>
    ${cross('p1', 46, 27, 20.7, from > 0 ? 90 : 150)}${cross('p3', 58, 25, 6.9, from > 0 ? 70 : 105)}${cross('p2', 65, 23, 21.5, from > 0 ? 120 : 190, true)}`;
}
/** Light in the hut's two windows. */
const hut = (x, y) => glow(x, y, 9, 11, '#ffc04d', 2.9) + glow(x + 6, y - .4, 7, 10, '#ffb43a', 3.7);
/** Bright streaks sliding down a fall between x0 and x1, from y0 to y1. */
const fall = (cls, n, x0, x1, y0, y1, w, d) => many(n, () => {
  const h = between(5, 11);
  return bit(`lv-run ${cls}`, between(x0, x1), y0 + h / 2, w * between(.7, 1.3), h, d * between(.8, 1.25), `--go:${n1(y1 - y0 - h)}`);
});
/** Drops that let go of an edge at each [x, y] and fall. */
const drips = (cls, at, w, go, d) => at.map(([x, y]) => bit(`lv-drip ${cls}`, x, y, w, w * 1.5, between(d * .8, d * 1.4), `--go:${go}`)).join('');
/** Glints on still water in an ellipse. */
const ripples = (n, cx, cy, rx, ry) => many(n, () => { const a = rnd() * 6.283, r = Math.sqrt(rnd()); return bit('lv-glint', cx + Math.cos(a) * r * rx, cy + Math.sin(a) * r * ry, between(3, 6), .55, between(2.2, 4.5)); });

const ZONE = {
  meadow: () => ripples(6, 47, 117, 9, 5) + hut(75, 114) + glow(35, 131, 9, 11, '#5ff5ff') + glow(52.4, 143.5, 9, 12, '#5ff5ff')
    + many(8, () => bit('lv-fly', between(6, 94), between(84, 120), 1.5, 1.5, between(6, 11), `--dx:${n1(between(-9, 9))};--dy:${n1(between(-8, 3))}`))
    + many(5, () => bit('lv-leaf petal', between(-5, 80), between(70, 100), 1.9, 1.5, between(11, 17), `--dx:${n1(between(14, 34))};--dy:${n1(between(24, 44))}`)),
  ember: () => glow(45, 120.5, 34, 9, '#ffb02e', 3.4) + glow(32.5, 141, 11, 13, '#ff4a1c') + glow(64.5, 139, 11, 13, '#ff4a1c') + glow(54, 154, 11, 14, '#ff5a1c') + glow(18, 111, 22, 16, '#ff5136', 4.2) + hut(75.5, 115.5)
    + fall('lava', 7, 24, 29.5, 124, 148, 1.3, 2.6) + fall('lava', 4, 72, 73.6, 125, 146, 1, 2.3)
    + drips('lava', [[26, 147], [28.8, 149], [73.4, 145], [7.6, 129], [15, 137], [92, 126], [83.5, 137], [36, 147], [46, 159]], 1.3, 30, 3.2)
    + many(9, () => bit('lv-ember', between(12, 88), between(92, 122), .95, .95, between(4.5, 8), `--dx:${n1(between(-7, 7))};--dy:${n1(between(-46, -24))}`)),
  stone: () => ripples(6, 45, 120, 10, 4.5) + hut(75.5, 115.5) + glow(18, 110, 18, 18, '#ffd75a', 4) + glow(31, 140.5, 9, 14, '#ffc52e') + glow(70.5, 137, 11, 15, '#ffc52e') + glow(54, 154, 9, 12, '#ffc52e')
    + [[13, 125], [24, 137], [40, 147], [62, 146], [78, 134], [90, 122], [47, 158]].map(([x, y]) => bit('lv-dust', x, y + 2, 10, 7, between(5, 9))
      + bit('lv-pebble', x + between(-1, 1), y, 1.2, 1, between(5, 9), '--go:38') + bit('lv-pebble', x + between(-2, 2), y, .8, .7, between(5, 9), '--go:34')).join('')
    + many(8, () => bit('lv-mote', between(4, 96), between(80, 116), .7, .7, between(9, 15), `--dx:${n1(between(9, 24))};--dy:${n1(between(-10, 4))}`)),
  frost: () => ripples(6, 47, 119, 11, 5) + hut(75.5, 115.5) + glow(18, 111, 20, 16, '#7fe9ff', 4) + glow(32.5, 141, 9, 13, '#6ff0ff') + glow(65, 137, 9, 13, '#6ff0ff') + glow(54, 154, 9, 12, '#6ff0ff')
    + [[14, 128, 138], [22.5, 128, 145], [36, 130, 150], [47, 130, 142], [57, 131, 141], [72.5, 126, 145], [83, 126, 138], [91, 122, 132]].map(([x, a, b]) => fall('ice', 2, x - 1.6, x + 1.6, a - 4, b, 1, 4.6)).join('')
    + drips('ice', [[14.4, 138], [22.8, 146], [36.6, 153], [73, 146], [83.4, 140], [91.4, 132], [47.5, 163]], 1.1, 30, 3.8)
    + many(26, i => { const s = i % 4 ? between(.7, 1.1) : between(1.4, 1.9); return bit('lv-snow', between(-6, 100), 62, s, s, between(9, 16) / (s > 1.3 ? 1.25 : 1), `--dx:${n1(between(-6, 12))};--go:112`); }),
  tide: () => ripples(7, 47, 119, 11, 5) + hut(75.5, 115.5) + glow(33, 143, 10, 13, '#5ff5ff') + glow(72.5, 136, 10, 13, '#5ff5ff') + glow(54, 154, 9, 12, '#5ff5ff')
    + fall('water', 13, 43.5, 51.5, 128, 157, .9, 1.7) + [[45, 158], [49.5, 159]].map(([x, y]) => bit('lv-dust mist', x, y, 14, 8, between(3.4, 4.6))).join('')
    + drips('water', [[44, 157], [47, 159], [50.5, 157]], 1, 24, 2.2)
    + many(6, () => bit('lv-mote', between(4, 96), between(78, 112), .8, .8, between(9, 14), `--dx:${n1(between(8, 20))};--dy:${n1(between(-12, 2))}`)),
  grove: () => ripples(6, 47, 119, 11, 5) + hut(75.5, 115.5) + glow(32, 141.5, 9, 12, '#5ff5ff') + glow(65, 139, 9, 11, '#ff6ab0') + glow(54.5, 154, 10, 13, '#5ff5ff') + glow(13, 97, 13, 12, '#ffd36b', 4.6)
    + many(9, i => bit(`lv-leaf ${i % 3 ? '' : 'petal'}`, between(-6, 78), between(56, 96), 2.3, 1.7, between(9, 15), `--dx:${n1(between(16, 38))};--dy:${n1(between(36, 66))}`))
    + many(7, () => bit('lv-fly', between(5, 95), between(84, 122), 1.5, 1.5, between(6, 11), `--dx:${n1(between(-9, 9))};--dy:${n1(between(-8, 3))}`)),
  fusion: () => ripples(6, 47, 119, 11, 4) + hut(75.5, 115.5) + glow(33, 140, 9, 14, '#5ff5ff') + glow(67, 140, 9, 14, '#5ff5ff') + glow(49.5, 137, 9, 14, '#5ff5ff', 3.4) + glow(54, 154, 7, 10, '#5ff5ff')
    + glow(49.5, 99, 62, 15, '#5ff0e6', 4.4) + many(10, () => bit('lv-ember rune', between(20, 80), between(92, 106), .9, .9, between(5, 9), `--dx:${n1(between(-5, 5))};--dy:${n1(between(-34, -16))}`)),
};

const made = new Map();
const OPEN_FROM = { grove: 50, tide: 34 };

/** The moving bits for one painting, or '' (reduced motion, switched off). Same scene, same layout every time. */
export function liveHtml(scene, { fx = true } = {}) {
  if (!L().enabled || still() || !ZONE[scene]) return '';
  // Made once a visit: the device's speed (dense()) sets how many bits there are, and a screen that redrew every time that
  // changed made the Fusion Chamber's monsters flash (Eugene, 23 Dec 2026).
  const key = scene + fx;
  if (!made.has(key)) {
    seed = 7 + scene.length * 131 + scene.charCodeAt(0);
    made.set(key, sky(OPEN_FROM[scene]) + (fx ? ZONE[scene]() : ''));
  }
  return made.get(key);
}

/** Put a scene drawn again back where it was: the layout is the same every time, so its age is all a redraw loses. */
export function keepTime(box) { box?.style.setProperty('--age', `${(-performance.now() / 1000).toFixed(2)}s`); }

/** Lay `box` (in a parent of W x H px) exactly over a painting drawn with object-fit / background-size: cover. py: its vertical position, 0-1. */
export function coverBox(box, scene, W, H, py = .5) {
  const k = SCENE_H[scene] / 100, w = Math.max(W, H / k), h = w * k;
  box.style.cssText = `left:${n1((W - w) / 2)}px;top:${n1((H - h) * py)}px;width:${n1(w)}px;height:${n1(h)}px;--u:${(w / 100).toFixed(4)}px`;
  keepTime(box);
}

// --- the wide backdrop behind the game on a computer --------------------------------------------------------
let back = null;
/** The page's own backdrop (the meadow, dimmed): its sky lives too where there is room beside the game. */
export function startBackdrop() {
  if (typeof document === 'undefined') return;
  const place = () => {
    const wide = innerWidth >= L().backdropFromPx && !!liveHtml('meadow');
    if (!wide) { back?.remove(); back = null; return; }
    if (!back) {
      back = document.createElement('div'); back.id = 'live-back'; back.setAttribute('aria-hidden', 'true');
      back.innerHTML = `<div class="live">${liveHtml('meadow')}</div>`;
      document.body.prepend(back);
    }
    coverBox(back.firstElementChild, 'meadow', innerWidth, innerHeight, .27);
  };
  place();
  addEventListener('resize', place);
}
