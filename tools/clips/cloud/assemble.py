"""Put a clip together from clean parts: hook + pivot + run, then our words, address line and poster card (cta.py). Needs no card or rented machine.
  python3 assemble.py --recipe mft-c01 --parts DIR --cta /path/cta.py --music GAME/assets/music/theme.mp3 --out DIR [--lang en] [--words "..."] [--preview]
  or --story mft-s01 (one finished story part)
  or --hook ID --pivot ID --run ID --name NAME --words "..."
--preview: small and marked PREVIEW, from rehearsal parts."""
import argparse,json,os,subprocess,sys,wave,tempfile
import numpy as np
p=argparse.ArgumentParser()
for k in('story','recipe','parts','cta','music','out','hook','pivot','run','name','words'): p.add_argument('--'+k)
p.add_argument('--lang',default='en'); p.add_argument('--card',type=float); p.add_argument('--preview',action='store_true'); a=p.parse_args()
HERE=os.path.dirname(os.path.abspath(__file__)); PJ=json.load(open(HERE+'/parts.json')); r=next((q for q in PJ['recipes']+PJ['stories'] if q['id']==(a.story or a.recipe)),{})
ids=[r['part']] if a.story else [getattr(a,k) or r.get(k) for k in('hook','pivot','run')]; name=a.name or a.story or a.recipe; a.card=a.card or r.get('card',1.9)
BEAT=60/108; MUSIC=r.get('music_from',16.92); words=a.words or r.get('words'); os.makedirs(a.out,exist_ok=True)      # one beat; where in the main theme the clip starts: the full band comes in two beats later
t=tempfile.mkdtemp(); sh=lambda *c:subprocess.run(c,check=True)
frames=[json.load(open(f'{a.parts}/{i}.json'))['frames'] for i in ids]; play=sum(frames)
inp=sum([['-i',f'{a.parts}/{i}.mp4'] for i in ids],[])
sh('ffmpeg','-v','error','-y',*inp,'-filter_complex',''.join(f'[{i}:v]' for i in range(len(ids)))+f'concat=n={len(ids)}:v=1,scale=1080:1920:flags=lanczos:in_color_matrix=bt709:out_color_matrix=bt709[v]','-map','[v]','-c:v','libx264','-preset','veryfast','-crf','8','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',t+'/clean.mp4')
SR=48000; tot=round((play/60+a.card)*SR); fan=[]; fx=np.zeros((tot,2),np.float32); at=0
for i,f in zip(ids,frames):
    w=wave.open(f'{a.parts}/{i}.wav'); x=np.frombuffer(w.readframes(w.getnframes()),np.int16).reshape(-1,2)/32768.; o=round(at/60*SR); x=x[:tot-o]; fx[o:o+len(x)]+=x; fan+=[at/60+float(q) for q in open(f'{a.parts}/{i}.fanfare.txt').read().split()]; at+=f
if fan:      # once, whole, at half its game level (.75), on the last payoff
    x=np.frombuffer(subprocess.check_output(['ffmpeg','-v','error','-i',os.path.join(os.path.dirname(a.music),'reveal.mp3'),'-f','s16le','-ac','2','-ar',str(SR),'-']),np.int16).reshape(-1,2)/32768.*.375; o=round(fan[-1]*SR); x=x[:tot-o]; fx[o:o+len(x)]+=x
m=np.frombuffer(subprocess.check_output(['ffmpeg','-v','error','-ss',str(MUSIC),'-i',a.music,'-f','s16le','-ac','2','-ar',str(SR),'-']),np.int16).reshape(-1,2)[:tot]/32768.; m=np.pad(m,((0,tot-len(m)),(0,0)))
B=SR//100; MG=1.0     # rule for this game: one track all the way, the main theme; the game's own sounds sit on top, never above its peak
env=lambda x:np.sqrt((x[:len(x)//B*B].reshape(-1,B,2)**2).mean((1,2)))
em=env(m); ef=env(fx); pk=np.percentile(em,99.5); fg=min(1.,.9*pk/max(1e-6,ef.max())); fx*=fg; ef*=fg
v=1.; g=np.empty(len(ef)); hold=0
for k,q in enumerate(ef):
    hold=25 if q>.35*pk else max(0,hold-1); want=.5 if hold else 1.; v+=(want-v)*(.18 if want<v else .03); g[k]=v       # the theme steps back to half at most, and eases back
mix=fx+m*np.interp(np.arange(tot)/B,np.arange(len(g)),g)[:,None]; print('game sounds x%.2f, their peak %.0f%% of the music peak'%(fg,100*ef.max()/pk))
n=round(.25*SR); mix[-n:]*=np.linspace(1,0,n)[:,None]; mix/=max(1e-6,np.abs(mix).max())/.9
w=wave.open(t+'/mix.wav','wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((mix*32767).astype(np.int16).tobytes()); w.close()
e=subprocess.run(['ffmpeg','-hide_banner','-i',t+'/mix.wav','-af','loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json','-f','null','-'],capture_output=True,text=True).stderr; q=json.loads(e[e.rindex('{'):])
gain=min(-14-float(q['input_i']),-1.2-float(q['input_tp'])); sh('ffmpeg','-v','error','-y','-i',t+'/mix.wav','-af',f'volume={gain}dB','-ar','48000',t+'/loud.wav'); sh('cp',t+'/loud.wav',f'{a.out}/{name}.wav')      # one steady gain: nothing pumps; sh('cp',t+'/loud.wav',f'{a.out}/{name}.wav')
final=f'{a.out}/{name}_{a.lang}.mp4'; full=t+'/full.mp4' if a.preview else final
sh('python3',a.cta,'--game','monster-fusion-tycoon','--lang',a.lang,'--clean',t+'/clean.mp4','--play',str(play),'--sound',t+'/loud.wav','--hook-text',words,'--card',str(a.card),'--from','99','--out',full)     # the address is on the poster card only, so nothing covers a face or moves
if a.preview:
    final=f'{a.out}/{name}_PREVIEW.mp4'; font=os.path.join(os.path.dirname(a.cta),'Inter-Bold.otf')
    sh('ffmpeg','-v','error','-y','-i',full,'-vf',f"scale=540:-2,drawtext=fontfile={font}:text='ROUGH PREVIEW, not for posting':fontsize=20:fontcolor=white@.9:box=1:boxcolor=black@.55:boxborderw=6:x=(w-tw)/2:y=h-46",'-c:v','libx264','-crf','20','-pix_fmt','yuv420p','-c:a','aac','-movflags','+faststart',final)
print(final,play,'frames of play,',round(play/60+a.card,2),'s')
