s=open('film.mjs',encoding='utf8').read()
# P5: individuals of the same two species whose live roll is legendary (seed +600)
s=s.replace("seed: 8501","seed: 9101").replace("seed: 8502","seed: 9102")
s=s.replace("  if (mode === 'scan') {","""  if (mode === 'probe') {
    const key = pickArg; const cdp = await ctx.newCDPSession(page);
    const shot = async (name, clip) => { const t = Date.now(); const r = await cdp.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true, ...(clip ? { clip } : {}) });
      await writeFile(join(HERE, 'stills', name + '.png'), Buffer.from(r.data, 'base64')); console.log(name, Date.now() - t, 'ms'); };
    await setPair(key); await sleep(600); await pickTwo(sleep); await sleep(1500);
    console.log(JSON.stringify(await ev(() => ({ dpr: devicePixelRatio, y: scrollY, r: Object.fromEntries(['.den-stage', '#den-a', '#den-b', '#den-a .den-mon', '#den-b .den-mon', '.den-core', '.den-result', '#btn-fuse', '#tabs'].map(q => { const b = document.querySelector(q)?.getBoundingClientRect(); return [q, b && [b.x, b.y, b.width, b.height].map(Math.round)]; })) }))));
    await shot(key + '-chamber'); await shot(key + '-chamber2');
    await shot(key + '-A', { x: 0, y: 60, width: 180, height: 160, scale: 2 });
    await shot(key + '-chamber3');
    const f = await fuseBox(); await page.mouse.click(f.x, f.y); await sleep(1000); await shot(key + '-helix');
    const child = await resolveNow(); await sleep(150); await shot(key + '-card0'); await sleep(1500); await shot(key + '-card'); console.log(JSON.stringify(child), await cardText());
    console.log(JSON.stringify(await ev(() => ['.fr-card', '.fr-pic', '.fr-card h2', '.fr-ok'].map(q => { const b = document.querySelector('#fusion-reveal ' + q).getBoundingClientRect(); return [q, b.x, b.y, b.width, b.height].join(' '); }))));
  } else if (mode === 'scan') {""",1)
open('film.mjs','w',encoding='utf8').write(s)
