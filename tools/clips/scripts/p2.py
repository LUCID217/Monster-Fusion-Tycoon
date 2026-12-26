s=open('film.mjs',encoding='utf8').read()
s=s.replace("#toasts { visibility:hidden !important; }","#toasts, #btn-mute { visibility:hidden !important; }")
s=s.replace("start(t) { this.t0 = t; }","start(t) { this.t0 = t ?? performance.now() / 1000; }")
a=s.index("    const summary = [];"); b=s.index("    console.log(JSON.stringify({ summary, errors }")
new=r'''    const summary = [];
    // Camera: every shot is a crop of the real page, rendered sharp by the browser (clip + scale). preArg = frames of parents per pair.
    const cdp = await ctx.newCDPSession(page);
    const pre = (process.argv[6] || '48,36,36').split(',').map(Number), hold = (process.argv[7] || '102,96,114').split(',').map(Number);
    const cap = async (file, x, y, w, h, scale) => { const r = await cdp.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true, clip: { x, y, width: w, height: h, scale } }); await writeFile(file, Buffer.from(r.data, 'base64')); };
    const out3 = t => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
    for (let k = 0; k < keys.length; k++) {
      const key = keys[k], T = join(HERE, 'takes', key); for (const d of ['a', 'b', 'f']) await mkdir(join(T, d), { recursive: true });
      await setPair(key); await idle(600); await pickTwo(idle); await idle(1200);
      await ev(() => window.__clock.realWait(1500));
      const M = await ev(() => ['#den-a .den-mon', '#den-b .den-mon'].map(q => { const b = document.querySelector(q).getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; }));
      const vt = [], n3 = i => String(i).padStart(4, '0');
      const full = async (i, z, cy = 320) => { const w = 360 / z, h = 640 / z; await cap(join(T, 'f', n3(i) + '.png'), 180 - w / 2, Math.min(640 - h, Math.max(0, cy - h / 2)), w, h, 3 * z); };
      let fi = 0;
      for (let i = 0; i < pre[k]; i++) {
        vt.push(await step());
        // both parents rush in, keep creeping, then lunge at each other just before Fuse
        const t = i / 60, left = (pre[k] - i) / 60, inn = 1 - out3(t / 0.4), go = Math.pow(Math.max(0, 1 - left / 0.2), 2);
        const z = 1 + 0.28 * inn + 0.10 * t + 0.25 * go;
        for (const [j, d] of [[0, 'a'], [1, 'b']]) {
          const w = 152 / z, h = w * 8 / 9, dir = j ? -1 : 1, dy = j ? -1 : 1;
          await cap(join(T, d, n3(i) + '.png'), Math.max(0, Math.min(360 - w, M[j][0] + dir * (22 * inn - 6 * go) - w / 2)), M[j][1] - h / 2 + dy * 8 * (z - 1), w, h, 1080 / w);
        }
        fi++;
      }
      const f = await fuseBox(); const tapF = fi; await page.mouse.click(f.x, f.y);
      const helixFrames = Math.round(helix[k] * 60 / 1000);
      for (let i = 0; i < helixFrames; i++) { vt.push(await step()); await full(fi++, 1.02 + 0.16 * i / helixFrames, 330); }
      const child = await resolveNow(), cardF = fi;
      for (let i = 0; i < hold[k]; i++) { vt.push(await step()); await full(fi++, 1 + 0.08 * i / hold[k], 320); }
      const pic = await ev(() => [...document.querySelectorAll('#fusion-reveal .fr-pic image, #fusion-reveal .fr-pic img')].map(n => n.getAttribute('href') || n.getAttribute('src')));
      const card = await cardText(), audio = await ev(() => window.__audioDump());
      await writeFile(join(T, 'take.json'), JSON.stringify({ key, pair: PAIRS[key], frames: fi, tapF, cardF, vt, child, card, pic, audio }, null, 1));
      summary.push({ key, frames: fi, tapF, cardF, child, card, pic });
      await closeCard(idle);
    }
'''
s=s[:a]+new+s[b:]
open('film.mjs','w',encoding='utf8').write(s)
