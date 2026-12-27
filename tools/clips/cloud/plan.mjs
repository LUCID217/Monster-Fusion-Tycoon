// parts.json -> flat pieces: every part as a list of { take, a, b, cam | split, shade }, and what each take has to film.
import { readFileSync } from 'node:fs';
export const P = JSON.parse(readFileSync(new URL('./parts.json', import.meta.url)));
const use = l => l.flatMap(([take, t]) => P.templates[t].map(s => ({ take, ...s })));
/** Seconds a part lasts, joins counted once. */
export const starts = segs => { let at = 0; return segs.map(s => { at -= s.in ? Math.round(s.in.d * 60) / 60 : 0; const r = at; at += (Math.round(s.b * 60) - Math.round(s.a * 60)) / 60; return r; }); };
export const parts = [...P.parts, ...(P.store || [])].map(p => ({ id: p.id, ...(p.ar ? { ar: p.ar } : {}), segs: [...(p.use ? use(p.use) : []), ...(p.segs || []), ...(p.then ? use(p.then) : [])].map(s => p.ar ? { ...s, ar: p.ar } : s) }));
export const FPS = 60, fr = t => Math.round(t * FPS);
/** The page rectangle a camera move needs, so the browser draws it once, sharp, and the move itself is made afterwards. */
export function rectOf(cam, [W, H], ar = 16 / 9) {      // ar: height over width of the finished picture
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const [, x, y, w] of cam) { const h = w * ar; x0 = Math.min(x0, x - w / 2); x1 = Math.max(x1, x + w / 2); y0 = Math.min(y0, y - h / 2); y1 = Math.max(y1, y + h / 2); }
  x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(W, Math.ceil(x1)); y1 = Math.min(H, Math.ceil(y1));
  return [x0, y0, x1 - x0, y1 - y0];
}
/** Shots of one take: same frames and same rectangle are filmed once. key = first frame, last frame, rect. */
export function shotsOf(take, view, only) {
  const m = new Map();
  for (const p of parts) if (!only || only.includes(p.id)) for (const s of p.segs) if (s.take === take) {
    const r = s.split ? 'split' : rectOf(s.cam, view, s.ar), key = shotKey(s, view);
    if (!m.has(key)) m.set(key, { key, a: fr(s.a), b: fr(s.b), rect: r, px: s.split ? null : Math.round(Math.min(...s.cam.map(c => c[3]))), base: s.ar < 1 ? 1920 : 1080 });
  }
  // a piece that lies inside another (same frames, same place, as sharp) is cut from it instead of being filmed again
  const l = [...m.values()], inside = (p, q) => p !== q && p.rect !== 'split' && q.rect !== 'split' && q.a <= p.a && q.b >= p.b && q.rect[0] <= p.rect[0] && q.rect[1] <= p.rect[1] && q.rect[0] + q.rect[2] >= p.rect[0] + p.rect[2] && q.rect[1] + q.rect[3] >= p.rect[1] + p.rect[3] && q.px <= p.px * 1.05;
  return l.filter(p => !l.some(q => inside(p, q)));
}
export const shotKey = (s, view) => `${fr(s.a)}-${fr(s.b)}-${s.split ? 'split' : rectOf(s.cam, view, s.ar).join('_')}`;
export const takes = [...new Set(parts.flatMap(p => p.segs.map(s => s.take)))];
