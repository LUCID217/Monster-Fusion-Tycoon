// The game's own WebAudio calls, written down on the stepped clock instead of played; sound.mjs plays them back into a file.
(() => {
  const nodes = []; let nid = 0;
  const now = () => performance.now() / 1000;
  const param = v => { const p = { value: v, ev: [] }; for (const [k, n] of [['setValueAtTime', 'set'], ['exponentialRampToValueAtTime', 'exp'], ['linearRampToValueAtTime', 'lin'], ['setTargetAtTime', 'target']]) p[k] = (...a) => { p.ev.push([n, ...a]); return p; }; p.cancelScheduledValues = () => p; return p; };
  const node = (kind, x = {}) => { const n = { id: ++nid, kind, get context() { return window.__audioCtx; }, out: [], connect(o) { n.out.push(o?.id ?? null); return o; }, disconnect() {}, addEventListener() {}, ...x }; nodes.push(n); return n; };
  const src = n => { n.start = t => { n.t0 = Math.max(t || 0, now()); }; n.stop = t => { n.t1 = t ?? now(); }; return n; };
  class Fake {
    constructor() { this.sampleRate = 48000; this.state = 'running'; this.destination = node('dest'); window.__audioCtx = this; }
    get currentTime() { return now(); } resume() { return Promise.resolve(); } suspend() { return Promise.resolve(); } close() { return Promise.resolve(); } addEventListener() {}
    createOscillator() { return src(node('osc', { type: 'sine', frequency: param(440), detune: param(0) })); }
    createGain() { return node('gain', { gain: param(1) }); }
    createBiquadFilter() { return node('filter', { type: 'lowpass', frequency: param(350), Q: param(1), gain: param(0) }); }
    createDynamicsCompressor() { return node('comp', { threshold: param(-24), ratio: param(12), attack: param(.003), release: param(.25), knee: param(30) }); }
    createStereoPanner() { return node('pan', { pan: param(0) }); }
    createBuffer(ch, len, sr) { const d = Array.from({ length: ch }, () => new Float32Array(len)); return { numberOfChannels: ch, length: len, sampleRate: sr, duration: len / sr, getChannelData: i => d[i], pcm: d }; }
    createBufferSource() { return src(node('buffer', { buffer: null, playbackRate: param(1) })); }
    decodeAudioData(ab, ok) { const b = { bytes: ab.byteLength, duration: ab.byteLength < 200000 ? 3.6 : 60 }; ok?.(b); return Promise.resolve(b); }
  }
  window.AudioContext = window.webkitAudioContext = Fake;
  const pr = p => p && { value: p.value, ev: p.ev };
  window.__audioDump = () => nodes.map(n => ({ id: n.id, kind: n.kind, out: n.out, type: n.type, t0: n.t0, t1: n.t1, p: Object.fromEntries(['frequency', 'detune', 'gain', 'Q', 'threshold', 'ratio', 'attack', 'release', 'knee', 'pan', 'playbackRate'].filter(k => n[k]).map(k => [k, pr(n[k])])), bytes: n.buffer?.bytes, pcm: n.buffer?.pcm && [...n.buffer.pcm[0]].map(v => +v.toFixed(4)), sr: n.buffer?.sampleRate }));
})();
