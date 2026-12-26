/* Monster Fusion Tycoon clip tool: the stepped clock (port of Orbit Rush job 005).
   Runs in the recording page before any game script. Nothing the game ships is changed:
   this only replaces the browser's clocks in the throwaway recording context.

   The page's time is virtual. requestAnimationFrame, performance.now, Date.now, new Date(),
   setTimeout and setInterval all follow one clock that moves exactly 1/60 s per step. Until
   the recorder calls __clock.freeze() the clock steps itself in real time (so the page boots
   normally); after that it only moves when the recorder calls __clock.step(), and the
   recorder grabs one picture per step. Every output frame is then a new game frame, however
   slow the capture is.

   CSS animations and transitions (the egg's wobble, a creature popping in, toasts) are paused
   and moved by the same step.

   Sound: the live game has none (no Audio or AudioContext), so nothing is rendered here; the
   clip's sounds are the kit's own (sfx/), placed on events timed on this clock. */
(() => {
  if (window.__clock) return;
  const STEP = 1000 / 60;
  const RealDate = Date;
  const real = {
    raf: window.requestAnimationFrame.bind(window),
    now: performance.now.bind(performance),
    setTimeout: window.setTimeout.bind(window),
    dateNow: RealDate.now.bind(RealDate),
  };
  const EPOCH = 1798113600000;             // fixed start, the instant the overnight replays used
  let n = 0, vt = 0;                       // step count, virtual ms since page start
  let frozen = false;
  let rafQ = [], rafId = 0;
  const timers = new Map(); let timerId = 0;
  const vnow = () => Math.round(EPOCH + vt);

  performance.now = () => vt;
  // Date: now() and a bare new Date() read the virtual clock; everything else is the real Date.
  function VDate(...a) {
    if (!new.target) return new RealDate(vnow()).toString();
    return Reflect.construct(RealDate, a.length ? a : [vnow()], new.target);
  }
  VDate.prototype = RealDate.prototype;
  VDate.now = vnow; VDate.parse = RealDate.parse; VDate.UTC = RealDate.UTC;
  try { RealDate.prototype.constructor = VDate; } catch (e) { /* keep the real one */ }
  window.Date = VDate;

  window.requestAnimationFrame = cb => { rafQ.push({ id: ++rafId, cb }); return rafId; };
  window.cancelAnimationFrame = id => { rafQ = rafQ.filter(r => r.id !== id); };
  const addTimer = (cb, ms, every, args) => {
    if (typeof cb !== 'function') return 0;
    const id = ++timerId;
    timers.set(id, { cb, at: vt + Math.max(0, +ms || 0), every: every ? Math.max(1, +ms || 0) : 0, args, seq: id });
    return id;
  };
  window.setTimeout = (cb, ms, ...args) => addTimer(cb, ms, false, args);
  window.setInterval = (cb, ms, ...args) => addTimer(cb, ms, true, args);
  window.clearTimeout = window.clearInterval = id => { timers.delete(id); };

  const guard = fn => { try { fn(); } catch (e) { real.setTimeout(() => { throw e; }, 0); } };
  function runTimers() {
    for (let loops = 0; loops < 10000; loops++) {
      let due = null;
      for (const [id, t] of timers) if (t.at <= vt && (!due || t.at < due[1].at || (t.at === due[1].at && t.seq < due[1].seq))) due = [id, t];
      if (!due) return;
      const [id, t] = due;
      if (t.every) t.at += t.every; else timers.delete(id);
      guard(() => t.cb(...t.args));
    }
  }
  function runRaf() {
    const q = rafQ; rafQ = [];
    for (const r of q) guard(() => r.cb(vt));
  }

  /* ── CSS animations and transitions follow the same clock ── */
  const anims = new WeakMap(), done = new WeakSet();
  function stepAnims(dt) {
    if (!document.getAnimations) return;
    for (const a of document.getAnimations()) {
      if (done.has(a)) continue;
      try {
        let cur = anims.get(a);
        // first seen this step: it was started by this step's callbacks (or a tap just before it), so it shows its time 0 now
        if (cur === undefined) { a.pause(); a.currentTime = 0; anims.set(a, 0); continue; }
        cur += dt;
        const end = a.effect ? a.effect.getComputedTiming().endTime : Infinity;
        if (Number.isFinite(end) && cur >= end) { done.add(a); a.finish(); }
        else { a.currentTime = cur; anims.set(a, cur); }
      } catch (e) { done.add(a); }
    }
  }

  function tick() { n++; vt = n * STEP; }
  async function step() {
    tick();
    runTimers();
    runRaf();
    stepAnims(STEP);
    await new Promise(r => real.raf(() => r()));     // let the frame paint before the grab
    return vt;
  }

  // live mode (before freeze): the same clock, stepped by the browser in real time
  const realStart = real.now();
  (function live() {
    if (frozen) return;
    let k = 0;
    while (vt + STEP <= real.now() - realStart && k++ < 6) { tick(); runTimers(); runRaf(); }
    real.raf(live);
  })();

  window.__clock = {
    step,
    freeze() { frozen = true; if (document.getAnimations) for (const a of document.getAnimations()) { try { a.pause(); anims.set(a, +a.currentTime || 0); } catch (e) {} } return vt; },
    // put the clock at a fixed instant; waiting timers move with it
    mark(ms) { const d = ms - vt; for (const t of timers.values()) t.at += d; vt = ms; n = Math.round(ms / STEP); return vt; },
    // pause animations a tap has just started, at their first instant
    hold() { if (document.getAnimations) for (const a of document.getAnimations()) if (!done.has(a) && anims.get(a) === undefined) { try { a.pause(); a.currentTime = 0; anims.set(a, 0); } catch (e) {} } },
    realFrame: () => new Promise(r => real.raf(() => r())),
    now: () => vt, steps: () => n, STEP, epoch: EPOCH, frozen: () => frozen,
    // a real-time wait (a picture file decoding): the virtual clock does not move
    realWait: ms => new Promise(r => real.setTimeout(r, ms)),
  };
})();
