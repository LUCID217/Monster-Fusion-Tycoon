"""Put a clip together from clean parts: hook + pivot + run, then our words, address line and poster card (cta.py). Needs no card or rented machine.
  python3 assemble.py --recipe mft-c01 --parts DIR --cta /path/cta.py --music GAME/assets/music/theme.mp3 --out DIR [--lang en] [--words "..."] [--preview]
  or --hook ID --pivot ID --run ID --name NAME --words "..."
--preview: small and marked PREVIEW, from rehearsal parts."""
import argparse,json,os,subprocess,sys,wave,tempfile
import numpy as np
p=argparse.ArgumentParser()
for k in('recipe','parts','cta','music','out','hook','pivot','run','name','words'): p.add_argument('--'+k)
p.add_argument('--lang',default='en'); p.add_argument('--card',type=float,default=1.9); p.add_argument('--preview',action='store_true'); a=p.parse_args()
HERE=os.path.dirname(os.path.abspath(__file__)); r=next((q for q in json.load(open(HERE+'/parts.json'))['recipes'] if q['id']==a.recipe),{})
ids=[getattr(a,k) or r.get(k) for k in('hook','pivot','run')]; name=a.name or a.recipe; words=a.words or r.get('words'); os.makedirs(a.out,exist_ok=True)
t=tempfile.mkdtemp(); sh=lambda *c:subprocess.run(c,check=True)
frames=[json.load(open(f'{a.parts}/{i}.json'))['frames'] for i in ids]; play=sum(frames)
inp=sum([['-i',f'{a.parts}/{i}.mp4'] for i in ids],[])
sh('ffmpeg','-v','error','-y',*inp,'-filter_complex',''.join(f'[{i}:v]' for i in range(3))+'concat=n=3:v=1,scale=1080:1920:flags=lanczos:in_color_matrix=bt709:out_color_matrix=bt709[v]','-map','[v]','-c:v','libx264','-preset','veryfast','-crf','8','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',t+'/clean.mp4')
SR=48000; tot=round((play/60+a.card)*SR); fx=np.zeros((tot,2),np.float32); at=0
for i,f in zip(ids,frames):
    w=wave.open(f'{a.parts}/{i}.wav'); x=np.frombuffer(w.readframes(w.getnframes()),np.int16).reshape(-1,2)/32768.; o=round(at/60*SR); x=x[:tot-o]; fx[o:o+len(x)]+=x; at+=f
m=np.frombuffer(subprocess.check_output(['ffmpeg','-v','error','-ss','0.25','-i',a.music,'-f','s16le','-ac','2','-ar',str(SR),'-']),np.int16).reshape(-1,2)[:tot]/32768.; m=np.pad(m,((0,tot-len(m)),(0,0)))
B=SR//50; e=np.sqrt((fx[:tot//B*B].reshape(-1,B,2)**2).mean((1,2))); g=np.empty(len(e)); v=.5
for k,q in enumerate(e): want=.2 if q>.02 else .5; v+=(want-v)*(.5 if want<v else .06); g[k]=v       # the music steps back under the game's own sounds
mix=fx+m*np.repeat(np.append(g,g[-1]),B)[:tot,None]; n=round(.25*SR); mix[-n:]*=np.linspace(1,0,n)[:,None]; mix/=max(1e-6,np.abs(mix).max())/.9
w=wave.open(t+'/mix.wav','wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((mix*32767).astype(np.int16).tobytes()); w.close()
sh('ffmpeg','-v','error','-y','-i',t+'/mix.wav','-af','loudnorm=I=-14:TP=-1.5:LRA=11','-ar','48000',t+'/loud.wav')
final=f'{a.out}/{name}_{a.lang}.mp4'; full=t+'/full.mp4' if a.preview else final
sh('python3',a.cta,'--game','monster-fusion-tycoon','--lang',a.lang,'--clean',t+'/clean.mp4','--play',str(play),'--sound',t+'/loud.wav','--hook-text',words,'--card',str(a.card),'--out',full)
if a.preview:
    final=f'{a.out}/{name}_PREVIEW.mp4'; font=os.path.join(os.path.dirname(a.cta),'Inter-Bold.otf')
    sh('ffmpeg','-v','error','-y','-i',full,'-vf',f"scale=540:-2,drawtext=fontfile={font}:text='ROUGH PREVIEW, not for posting':fontsize=20:fontcolor=white@.9:box=1:boxcolor=black@.55:boxborderw=6:x=(w-tw)/2:y=h-46",'-c:v','libx264','-crf','20','-pix_fmt','yuv420p','-c:a','aac','-movflags','+faststart',final)
print(final,play,'frames of play,',round(play/60+a.card,2),'s')
