// A take's written-down sounds -> one wav per part, on the part's own timeline (game sounds only; music goes on when a clip is put together).
//   node sound.mjs --takes <dir of takes> --www <game> --out <dir> [--only part,part]
import { createRequire } from 'node:module'; import { readFileSync, writeFileSync, mkdirSync, statSync, readdirSync, existsSync } from 'node:fs'; import { join } from 'node:path';
import { parts, starts } from './plan.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; }, TK = arg('takes'), OUT = arg('out'), only = arg('only')?.split(',');
mkdirSync(OUT, { recursive: true });
const MUS = join(arg('www'), 'assets/music'), files = Object.fromEntries(readdirSync(MUS).filter(f => statSync(join(MUS, f)).size < 200000).map(f => [statSync(join(MUS, f)).size, readFileSync(join(MUS, f)).toString('base64')]));
const br = await chromium.launch(), page = await br.newPage(); let bad = 0;
for (const p of parts) { if (only && !only.includes(p.id)) continue; if (!p.segs.every(s => existsSync(join(TK, s.take, 'audio.json')))) continue;
  const st = starts(p.segs); let at = 0; const segs = p.segs.map((s, i) => { at = st[i]; const a = JSON.parse(readFileSync(join(TK, s.take, 'audio.json'))), prev = p.segs[i - 1], next = p.segs[i + 1];
    const r = { at, a: s.a, b: s.b, t0: a.t0, nodes: a.nodes, on: !(prev && prev.take === s.take && Math.abs(prev.b - s.a) < .02), run: 0 }; at += s.b - s.a; r.joined = !!(next && next.take === s.take && Math.abs(s.b - next.a) < .02); return r; });
  // pieces that follow straight on in the same take are one piece of sound
  const m = []; for (const s of segs) { const l = m[m.length - 1]; if (!s.on && l) { l.b = s.b; } else m.push({ ...s }); }
  const r = await page.evaluate(async ({ m, total, files }) => {
    const SR = 48000, c = new OfflineAudioContext(2, Math.round(total * SR), SR), dec = {}; let n = 0;
    for (const [k, v] of Object.entries(files)) dec[k] = await c.decodeAudioData(Uint8Array.from(atob(v), x => x.charCodeAt(0)).buffer);
    for (const s of m) { const len = s.b - s.a, off = s.at - s.a - s.t0, gate = c.createGain(); gate.gain.setValueAtTime(1, 0); gate.gain.setValueAtTime(1, Math.max(0, s.at + len - .03)); gate.gain.linearRampToValueAtTime(0, s.at + len); gate.connect(c.destination);
      const by = new Map(), at = t => Math.max(0, t + off);
      const quiet = new Set(), half = c.createGain(); half.gain.value = .5; half.connect(gate);   // the fanfare 6 dB down, so it never drowns the theme
      const music = new Set(s.nodes.filter(x => x.kind === 'buffer' && x.bytes >= 200000).map(x => x.id));
      for (const x of s.nodes) { let q; if (x.kind === 'dest') q = gate; else if (x.kind === 'osc') { q = c.createOscillator(); q.type = x.type; } else if (x.kind === 'gain') q = c.createGain(); else if (x.kind === 'filter') { q = c.createBiquadFilter(); q.type = x.type; } else if (x.kind === 'comp') q = c.createDynamicsCompressor(); else if (x.kind === 'pan') q = c.createStereoPanner(); else if (x.kind === 'buffer') { q = c.createBufferSource(); if (x.pcm) { const b = c.createBuffer(1, x.pcm.length, x.sr); b.getChannelData(0).set(x.pcm); q.buffer = b; } else if (dec[x.bytes]) { q.buffer = dec[x.bytes]; quiet.add(x.id); } }
        for (const [k, v] of Object.entries(x.p || {})) if (q[k]?.setValueAtTime) { q[k].value = v.value; for (const [e, y, t, z] of v.ev) try { if (e === 'set') q[k].setValueAtTime(y, at(t)); else if (e === 'exp') q[k].exponentialRampToValueAtTime(Math.max(1e-5, y), at(t)); else if (e === 'lin') q[k].linearRampToValueAtTime(y, at(t)); else q[k].setTargetAtTime(y, at(t), z); } catch {} }
        by.set(x.id, q); }
      for (const x of s.nodes) for (const o of x.out) if (by.get(o) && by.get(x.id) && x.kind !== 'dest') by.get(x.id).connect(by.get(o) === gate && s.nodes.some(y => quiet.has(y.id) && (y.id === x.id || y.out.includes(x.id))) ? half : by.get(o));
      for (const x of s.nodes) if (x.t0 != null && !music.has(x.id)) { const t = x.t0 + off - s.at; if (t < -.02 || t >= len) continue; const q = by.get(x.id); q.start(Math.max(0, x.t0 + off)); if (x.t1) q.stop(Math.max(0, x.t1 + off)); n++; } }
    const o = await c.startRendering(), L = o.getChannelData(0), R = o.getChannelData(1), p = new Int16Array(L.length * 2); let pk = 0;
    for (let i = 0; i < L.length; i++) { pk = Math.max(pk, Math.abs(L[i]), Math.abs(R[i])); p[2 * i] = Math.max(-1, Math.min(1, L[i])) * 32767; p[2 * i + 1] = Math.max(-1, Math.min(1, R[i])) * 32767; }
    const u = new Uint8Array(p.buffer); let str = ''; for (let i = 0; i < u.length; i += 32768) str += String.fromCharCode(...u.subarray(i, i + 32768)); return { n, pk, pcm: btoa(str) };
  }, { m, total: at, files });
  const d = Buffer.from(r.pcm, 'base64'), h = Buffer.alloc(44); h.write('RIFF', 0); h.writeUInt32LE(36 + d.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(48000, 24); h.writeUInt32LE(192000, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(d.length, 40);
  writeFileSync(join(OUT, p.id + '.wav'), Buffer.concat([h, d])); console.log(p.id, r.n, 'sounds, peak', r.pk.toFixed(2)); if (!r.n) bad++; }
await br.close(); console.log('parts with no game sound:', bad);
