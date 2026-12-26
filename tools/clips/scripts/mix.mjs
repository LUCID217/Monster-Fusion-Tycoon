// The game's own logged sounds (tones, bus, limiter, fanfare) + its theme, with the game's own levels and ducking, on the clip's timeline.
import { createRequire } from 'node:module'; import { readFileSync, writeFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const MUS = '../../wt-film-live/assets/music/', b64 = f => readFileSync(MUS + f).toString('base64');
let at = 0; const segs = []; for (const k of ['P3', 'P2', 'P5']) { const t = JSON.parse(readFileSync(`takes/${k}/take.json`)); segs.push({ at, dur: t.frames / 60, card: at + t.cardF / 60, t0: t.vt[0] / 1000, nodes: t.audio }); at += t.frames / 60; }
const total = at + 78 / 60;
const br = await chromium.launch(), page = await br.newPage();
const r = await page.evaluate(async ({ segs, total, theme, reveal }) => {
  const SR = 48000, c = new OfflineAudioContext(2, Math.round(total * SR), SR), dec = s => c.decodeAudioData(Uint8Array.from(atob(s), x => x.charCodeAt(0)).buffer);
  const th = await dec(theme), rv = await dec(reveal), log = [];
  const bus = c.createGain(), k = c.createDynamicsCompressor(); bus.gain.value = 2; k.threshold.value = -10; k.ratio.value = 8; k.attack.value = .003; k.release.value = .12; bus.connect(k).connect(c.destination);
  const s = c.createBufferSource(), g = c.createGain(); s.buffer = th; g.gain.setValueAtTime(.5, 0);
  for (const q of segs) { g.gain.setTargetAtTime(.125, q.card, .08); const next = segs.find(z => z.at > q.at); const up = next ? Math.min(q.card + rv.duration * .8, next.at + .1) : q.card + rv.duration * .8; g.gain.setTargetAtTime(.5, up, .3); }
  g.gain.setTargetAtTime(0, total - .22, .06); s.connect(g).connect(c.destination); s.start(0, .25);
  for (const q of segs) { const by = new Map(q.nodes.map(n => [n.id, n])), off = q.at - q.t0, end = q.at + q.dur; let osc = 0, fan = 0;
    for (const n of q.nodes) { if (n.t0 == null || n.t0 < q.t0 - .02 || n.t0 >= q.t0 + q.dur) continue; const t = Math.max(0, n.t0 + off);
      if (n.kind === 'osc') { const gn = by.get(n.out[0]); const o = c.createOscillator(), gg = c.createGain(); o.type = n.type; o.frequency.value = n.freq.value;
        for (const [m, x, y] of gn.gain.ev) gg.gain[m === 'set' ? 'setValueAtTime' : 'exponentialRampToValueAtTime'](x, Math.max(0, y + off)); o.connect(gg).connect(bus); o.start(t); o.stop(n.t1 + off); osc++; }
      if (n.kind === 'buffer' && n.bytes < 200000) { const b = c.createBufferSource(), gg = c.createGain(); b.buffer = rv; gg.gain.setValueAtTime(.75, 0); if (end < total - 2) gg.gain.setTargetAtTime(0, end, .15); b.connect(gg).connect(c.destination); b.start(t); fan++; log.push('fanfare ' + t.toFixed(2)); } }
    log.push(`seg ${q.at.toFixed(2)} tones ${osc} fanfare ${fan}`); }
  const o = await c.startRendering(), L = o.getChannelData(0), R = o.getChannelData(1); let pk = 0; for (let i = 0; i < L.length; i++) pk = Math.max(pk, Math.abs(L[i]), Math.abs(R[i]));
  const G = .8 / pk, p = new Int16Array(L.length * 2); for (let i = 0; i < L.length; i++) { p[2 * i] = L[i] * G * 32767; p[2 * i + 1] = R[i] * G * 32767; }
  const u = new Uint8Array(p.buffer); let str = ''; for (let i = 0; i < u.length; i += 32768) str += String.fromCharCode(...u.subarray(i, i + 32768)); return { log, pk, G, pcm: btoa(str) };
}, { segs, total, theme: b64('theme.mp3'), reveal: b64('reveal.mp3') });
writeFileSync('mix.raw', Buffer.from(r.pcm, 'base64')); console.log(r.log.join('\n'), 'peak', r.pk.toFixed(2), 'gain', r.G.toFixed(2), 'total', total); await br.close();
