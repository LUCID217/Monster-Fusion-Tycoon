import re,sys
s=open(sys.argv[1]+'/film.mjs',encoding='utf8').read()
s=s.replace("'wt-film-0902'","'wt-film-live'").replace("// mft-fusion-01 (job 261222-0950). Serves the worktree output/wt-film-0902 (902fe10)","// mft-fusion-02 (job 261225-1200). Serves the worktree output/wt-film-live (18f4e07)")
s=s.replace("'.jpg': 'image/jpeg' }","'.jpg': 'image/jpeg', '.mp3': 'audio/mpeg' }")
# new game: compressor + decoded music in the recorder; the title screen's own test switch
s=s.replace("createStereoPanner() {","""createDynamicsCompressor() { return node('comp', { threshold: param(-24), ratio: param(12), attack: param(.003), release: param(.25), knee: param(30) }); }
      decodeAudioData(ab) { return Promise.resolve({ bytes: ab.byteLength, duration: ab.byteLength < 200000 ? 3.6 : 60 }); }
      createStereoPanner() {""")
s=s.replace("hasBuffer: !!n.buffer }));","hasBuffer: !!n.buffer, bytes: n.buffer?.bytes, comp: n.threshold && { threshold: n.threshold.value, ratio: n.ratio.value, attack: n.attack.value, release: n.release.value } }));")
s=s.replace("window.__mftFusionReveal = true;","window.__mftFusionReveal = true;",1)
s=s.replace("if (STEPPED) {\n  await ctx.addInitScript({ content","await ctx.addInitScript(() => { window.__mftNoStart = true; });\nif (STEPPED) {\n  await ctx.addInitScript({ content",1)
open(sys.argv[2]+'/film.mjs','w',encoding='utf8').write(s)
