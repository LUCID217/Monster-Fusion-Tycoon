"""One part from its takes: the camera move, then a clean film (no words, no card) and a 100 ms movement sheet.
  python3 build_part.py --part mft-hook-01-icepegasus --takes DIR --out DIR [--width 1080] [--crf 12]
Exit 0 ok, 1 failed the check, 2 pictures missing."""
import argparse,json,os,subprocess,sys,math
import numpy as np
from PIL import Image,ImageDraw,ImageFilter
p=argparse.ArgumentParser(); p.add_argument('--part',required=True); p.add_argument('--takes',required=True); p.add_argument('--out',required=True); p.add_argument('--width',type=int,default=1080); p.add_argument('--crf',default='12'); a=p.parse_args()
HERE=os.path.dirname(os.path.abspath(__file__))
plan=json.loads(subprocess.check_output(['node','--input-type=module','-e',f"import('{HERE}/plan.mjs').then(m=>console.log(JSON.stringify(m.parts.find(p=>p.id==='{a.part}')))) "]))
AR=plan.get('ar',16/9); W=a.width if AR>=1 else round(a.width*8/9)*2; H=round(W*AR/2)*2; K=W/1080
fr=lambda t:int(math.floor(t*60+.5))
def rect(cam,vw,vh):
    x0=min(c[1]-c[3]/2 for c in cam);x1=max(c[1]+c[3]/2 for c in cam);y0=min(c[2]-c[3]*AR/2 for c in cam);y1=max(c[2]+c[3]*AR/2 for c in cam)
    x0=max(0,math.floor(x0));y0=max(0,math.floor(y0));x1=min(vw,math.ceil(x1));y1=min(vh,math.ceil(y1)); return [x0,y0,x1-x0,y1-y0]
def cam_at(c,t):
    k=0
    while k<len(c)-2 and c[k+1][0]<=t: k+=1
    q,r=c[k],c[k+1]; u=min(1,max(0,(t-q[0])/(r[0]-q[0]))); e=u*u*(3-2*u) if r[0]-q[0]<.7 else u   # short moves ease, long pushes stay even
    return [q[i]+(r[i]-q[i])*e for i in (1,2,3)]
SH={}
def shade(px):      # solid to px, then a soft edge
    if px not in SH:
        m=np.zeros((H,1),np.float32); y=np.arange(H)[:,None]; m=np.clip(1-(y-px)/(46*K),0,1); m=m*m*(3-2*m); SH[px]=m[...,None]
    return SH[px]
NAVY=np.array([20,38,84],np.float32)
plus=Image.new('RGBA',(300,300)); d=ImageDraw.Draw(plus); d.ellipse((20,20,280,280),fill=(96,54,20,255)); d.ellipse((32,32,268,268),fill=(255,214,102,255)); d.rounded_rectangle((132,76,168,224),16,fill=(96,54,20,255)); d.rounded_rectangle((76,132,224,168),16,fill=(96,54,20,255)); plus=plus.resize((round(150*K),)*2,Image.LANCZOS)
os.makedirs(a.out,exist_ok=True); f=os.path.join(a.out,a.part+'.mp4')
enc=subprocess.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r','60','-i','-','-vf','scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv420p','-c:v','libx264','-preset','medium','-crf',a.crf,'-profile:v','high','-g','30','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-color_range','tv','-movflags','+faststart',f],stdin=subprocess.PIPE)
prev=None; mv=[]; li=[]; n=0; same=0; seen=[]
def piece(s):
    T=json.load(open(os.path.join(a.takes,s['take'],'take.json')))
    if not T.get('ok'): print('take not ok',s['take']); sys.exit(2)
    vw,vh=T['view']; A,B=fr(s['a']),fr(s['b']); R=None if s.get('split') else rect(s['cam'],vw,vh)
    hit=[q for q in T['shots'] if q['a']<=A and q['b']>=B-12 and (q['rect']=='split' if R is None else q['rect']!='split' and q['rect'][0]<=R[0]+1 and q['rect'][1]<=R[1]+1 and q['rect'][0]+q['rect'][2]>=R[0]+R[2]-1 and q['rect'][1]+q['rect'][3]>=R[1]+R[3]-1)]
    if not hit: print('not filmed:',a.part,s['take'],s['a'],s['b']); sys.exit(2)
    if R: R=hit[0]['rect']
    F0=A-hit[0]['a']; last=hit[0]['b']-hit[0]['a']-1      # a piece may hold its last picture for up to 12 more while it slides away
    D=os.path.join(a.takes,s['take'],'shots',hit[0]['key']); ext=T['ext']
    for i in range(B-A):
        t=i/60; L=(B-A-i)/60
        if R is None:      # two parents: rush in and lunge (hook), or a calm slow push (pivot)
            rush=s['split']=='rush'; o3=lambda v:1-(1-min(1,max(0,v)))**3
            inn=(1-o3(t/.36)) if rush else (1-o3(t/.45))*.55; go=max(0,1-L/.18)**2
            z=1.0+.30*inn+.10*t+.24*go; im=Image.new('RGB',(W,H)); hh=H//2
            for j,q in enumerate('ab'):
                src=Image.open(f'{D}/{min(i+F0,last):04d}{q}.{ext}').convert('RGB'); w=src.width*152/190/z; h=w*hh/W; sx=(1 if j==0 else -1)*(22*inn-7*go)*src.width/190
                x=min(src.width-w,max(0,(src.width-w)/2+sx)); y=min(src.height-h,max(0,(src.height-h)/2))
                im.paste(src.resize((W,hh),Image.LANCZOS,box=(x,y,x+w,y+h)),(0,j*hh))
            dd=ImageDraw.Draw(im); dd.rectangle((0,hh-round(5*K),W,hh+round(5*K)),fill=(255,214,102)); pp=plus
            if go>0: q=round(plus.width*(1+.5*go)); pp=plus.resize((q,q),Image.LANCZOS)
            im.paste(pp,((W-pp.width)//2,hh-pp.height//2),pp); x=np.asarray(im)
        else:
            cx,cy,cw=cam_at(s['cam'],t); src=Image.open(f'{D}/{min(i+F0,last):04d}.{ext}').convert('RGB'); k=src.width/R[2]; cw=min(cw,R[2],R[3]/AR); ch=cw*AR
            bx=min(R[2]-cw,max(0,cx-cw/2-R[0]))*k; by=min(R[3]-ch,max(0,cy-ch/2-R[1]))*k
            top=by/k+R[1]; x=np.asarray(src.resize((W,H),Image.LANCZOS,box=(bx,by,min(src.width,bx+cw*k),min(src.height,by+ch*k))))
            if s.get('shade'): m=shade(round(((s['shade']+4)-top)/ch*H)); x=(x*(1-m)+NAVY*m+.5).astype(np.uint8)
        yield x
def joined():
    segs=plan['segs']; old=None; nf=lambda s:fr(s['b'])-fr(s['a']); jn=lambda s:round(s['in']['d']*60) if s.get('in') else 0
    global seen; n0=0
    for k,s in enumerate(segs):
        d=jn(s); keep=jn(segs[k+1]) if k+1<len(segs) else 0; g=piece(s); seen.append(n0); L=nf(s); tail=[]
        for i,x in enumerate(g):
            if i<d:      # shared frames: the old picture slides out to the left as the new one pushes in, or melts into it
                u=(i+.5)/d; e=u*u*u*(u*(6*u-15)+10); o=old[i]
                if s['in'].get('soft'): es=lambda v:1-(1-min(1,v)**1.7)**2.7; e=es(u); du=es(u+1/d)-e
                if s['in']['type']=='slide':
                    q=round(e*W); x=np.concatenate([o,x],1)[:,q:q+W]
                    v=min(W//14,round((du if s['in'].get('soft') else 30*u*u*(1-u)*(1-u)/d)*W*.5))      # a little motion blur, as a real pan has
                    if v>3:
                        c=np.cumsum(np.pad(x,((0,0),(v//2+1,v-v//2-1),(0,0)),'edge').astype(np.uint32),1); x=((c[:,v:]-c[:,:-v])//v).astype(np.uint8); x=np.pad(x,((0,0),(0,W-x.shape[1]),(0,0)),'edge') if x.shape[1]<W else x[:,:W]
                else: x=(o*(1-e)+x*e+.5).astype(np.uint8)
            if i>=L-keep: tail.append(x)
            else: yield x; n0+=1
        old=tail
for x in joined():
    g=np.asarray(Image.fromarray(x).resize((135,240) if AR>=1 else (240,135),Image.BOX).convert('L'),np.float32)
    if prev is not None: mv.append(float(np.abs(g-prev).mean())); same+=mv[-1]==0
    else: mv.append(0.)
    prev=g; li.append(float(g.mean())); enc.stdin.write(x.tobytes()); n+=1
enc.stdin.close(); enc.wait()
sl=lambda v:[round(sum(v[i:i+6])/len(v[i:i+6]),1) for i in range(0,len(v),6)]
S=sl(mv); fails=[]; quiet=0; worst=0
for q in S[1:]: quiet=quiet+1 if q<.3 else 0; worst=max(worst,quiet)
if worst>4: fails.append(f'{worst*100} ms with almost no movement')
if 'hook' in a.part and max(S[1:5])<2: fails.append('no hit in the first 0.5 s')
json.dump({'id':a.part,'seconds':round(n/60,3),'frames':n,'same_as_before':same,'cuts_s':[round(q/60,2) for q in seen],'move_100ms':S,'light_100ms':sl(li),'ok':not fails,'fails':fails},open(os.path.join(a.out,a.part+'.json'),'w'))
print(a.part,'OK' if not fails else 'CHECK: '+'; '.join(fails),n,'frames',' '.join('#' if q>=3 else '-' if q>=1 else '.' for q in S).replace(' ','')); sys.exit(1 if fails else 0)
