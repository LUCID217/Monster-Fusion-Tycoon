s=open('film.mjs',encoding='utf8').read()
s=s.replace("const full = async (i, z, cy = 320) => { const w = 360 / z, h = 640 / z; await cap(join(T, 'f', n3(i) + '.png'), 180 - w / 2, Math.min(640 - h, Math.max(0, cy - h / 2)), w, h, 3 * z); };",
"const cam = {}; const full = async (i, z, cy = 320) => { cam[i] = [z, cy]; await cap(join(T, 'f', n3(i) + '.png'), 0, 0, 360, 640, 4); }; // zoomed in cam.py (sub-pixel)")
s=s.replace("frames: fi, tapF, cardF, vt, child, card, pic, audio","frames: fi, tapF, cardF, vt, cam, child, card, pic, audio")
s=s.replace("const n = { id: ++nid, kind, out: []","const n = { id: ++nid, kind, get context() { return window.__audioCtx; }, out: []")
open('film.mjs','w',encoding='utf8').write(s)
