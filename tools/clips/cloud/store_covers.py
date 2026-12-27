"""CrazyGames covers for Monster Fusion Tycoon: approved game art only (the Fusion Chamber painting, three creatures, the element effects).
Same story as the clip: bird + tiger cub = griffin. Title only, no other words. python3 covers.py <game folder> <out folder>"""
import sys,io,math
import numpy as np
from PIL import Image,ImageDraw,ImageFilter,ImageFont,ImageEnhance
from fontTools.ttLib import TTFont
G,O=sys.argv[1:3]; A=G+'/assets/'
f=TTFont(A+'fonts/Fraunces.woff2'); f.flavor=None; b=io.BytesIO(); f.save(b); FB=b.getvalue()
def font(px):
    q=ImageFont.truetype(io.BytesIO(FB),px)
    try: ax=q.get_variation_axes(); q.set_variation_by_axes([{'Weight':900,'Optical Size':72,'Softness':100,'Wonky':0}.get((a['name'].decode() if isinstance(a['name'],bytes) else a['name']),a['default']) for a in ax])
    except Exception: pass
    return q
def cr(n,flip=False):
    im=Image.open(A+f'creatures/1024/{n}.webp').convert('RGBA'); al=im.getchannel('A').point(lambda v:0 if v<40 else v); im.putalpha(al); im=im.crop(al.point(lambda v:255 if v>8 else 0).getbbox()); return im.transpose(Image.FLIP_LEFT_RIGHT) if flip else im
def title(w,lines):
    S=300; F=[font(int(S*(1 if i==0 or len(lines)==3 else .86))) for i in range(len(lines))]; B=[q.getbbox(t) for q,t in zip(F,lines)]; W=max(b[2]-b[0] for b in B)+160; H=sum(b[3]-b[1] for b in B)+160+46*(len(lines)-1)
    m=Image.new('L',(W,H)); d=ImageDraw.Draw(m); y=80; ys=[]
    for q,t,b in zip(F,lines,B): d.text(((W-(b[2]-b[0]))/2-b[0],y-b[1]),t,font=q,fill=255); ys.append((y,b[3]-b[1])); y+=b[3]-b[1]+46
    a=np.asarray(m,np.float32)/255; yy=np.arange(H)[:,None]*np.ones((1,W)); gold=np.zeros((H,W,3),np.float32); st=[(0,(255,252,222)),(.45,(255,217,92)),(1,(255,140,34))]
    for y0,h in ys:
        t=np.clip((yy-y0)/h,0,1); s=(yy>=y0-30)
        for (p,c),(q,e) in zip(st,st[1:]): k=(t>=p)&(t<=q)&s; u=((t-p)/(q-p))[...,None]; v=np.array(c)+(np.array(e)-np.array(c))*u; gold[k]=v[k]
    ol=m.filter(ImageFilter.MaxFilter(33)).filter(ImageFilter.GaussianBlur(2)); low=Image.new('L',m.size); low.paste(ol,(0,14)); im=Image.new('RGBA',m.size)
    sh=Image.new('RGBA',m.size,(10,8,50,0)); sh.putalpha(low.filter(ImageFilter.GaussianBlur(22)).point(lambda v:int(v*.75))); im.alpha_composite(sh)
    for ma,c in((low,(24,14,74)),(ol,(66,34,140))): q=Image.new('RGBA',m.size,c+(0,)); q.putalpha(ma); im.alpha_composite(q)
    face=Image.fromarray(np.dstack([gold,a*255]).astype(np.uint8),'RGBA'); im.alpha_composite(face); im=im.crop(im.getchannel('A').point(lambda v:255 if v>5 else 0).getbbox()); return im.resize((w,round(im.height*w/im.width)),Image.LANCZOS)
def put(im,c,cx,bot,h,glow,g=.5):
    w=round(c.width*h/c.height); c=c.resize((w,round(h)),Image.LANCZOS); x,y=round(cx-w/2),round(bot-h)
    s=Image.new('RGBA',im.size); ImageDraw.Draw(s).ellipse((cx-w*.4,bot-h*.07,cx+w*.4,bot+h*.03),fill=(20,10,50,150)); im.alpha_composite(s.filter(ImageFilter.GaussianBlur(h*.02)))
    m=Image.new('L',im.size); m.paste(c.getchannel('A'),(x,y)); q=Image.new('RGBA',im.size,glow+(0,)); q.putalpha(m.resize((im.width//4,im.height//4)).filter(ImageFilter.GaussianBlur(h*.012)).resize(im.size).point(lambda v:int(v*g))); im.alpha_composite(q)
    l=Image.new('RGBA',im.size); l.paste(c,(x,y)); im.alpha_composite(l)
def fx(im,n,cx,cy,s,rot=0,al=1):
    q=Image.open(A+f'fx/{n}.png').convert('RGBA'); q=q.crop(q.getbbox()); q=q.rotate(rot,expand=True); k=s/max(q.size); q=q.resize((round(q.width*k),round(q.height*k)),Image.LANCZOS)
    if al<1: q.putalpha(q.getchannel('A').point(lambda v:int(v*al)))
    l=Image.new('RGBA',im.size); l.paste(q,(round(cx-q.width/2),round(cy-q.height/2))); im.alpha_composite(l)
def light(im,cx,cy,r,c,s):
    y,x=np.ogrid[:im.height,:im.width]; a=np.clip(1-np.sqrt((x-cx)**2+(y-cy)**2)/r,0,1)**2*s; return Image.fromarray(np.clip(np.asarray(im.convert('RGB'),np.float32)+a[...,None]*np.array(c),0,255).astype(np.uint8)).convert('RGBA')
BIRD=cr('avian_trickster_baby_ember'); CUB=cr('wyrm_guardian_baby_tide'); GR=cr('hybrid_avian_wyrm_brute_tide'); BG=Image.open(A+'ui/zone-fusion-hi.webp').convert('RGB')
def cover(W,H,box,g,l,r,t,lines,name):
    im=BG.crop(box).resize((W,H),Image.LANCZOS); im=ImageEnhance.Color(im).enhance(1.08).convert('RGBA')
    im=light(im,g[0]*W,(g[1]-g[2]*.5)*H,.62*max(W*.8,H*.7),(120,95,60),.95)
    U=g[2]*H
    fx(im,'fx_tide_1',g[0]*W,g[1]*H-U*.56,U*1.32,0,.9)
    put(im,GR,g[0]*W,g[1]*H,U,(255,236,190),.75)
    for c,q,gl,fxn,sg in((BIRD,l,(255,120,40),'ember',-1),(CUB,r,(70,220,255),'tide',1)):
        h=q[2]*H; fx(im,f'fx_{fxn}_1',q[0]*W,q[1]*H-h*.56,h*1.42,0); put(im,c,q[0]*W,q[1]*H,h,gl,.7)
    y,x=np.ogrid[:H,:W]; ti=title(round(t[0]*W),lines); ty=round(t[1]*H-ti.height/2)
    a=np.clip(1-np.abs(np.arange(H)-(ty+ti.height/2))/(ti.height*.95),0,1)**1.3*.42; q=np.asarray(im.convert('RGB'),np.float32); q=q*(1-a[:,None,None])+np.array([16,14,66])*a[:,None,None]; im=Image.fromarray(q.astype(np.uint8)).convert('RGBA')
    im.alpha_composite(ti,(round((W-ti.width)/2),ty)); im.convert('RGB').save(f'{O}/{name}.png'); im.convert('RGB').save(f'{O}/{name}.jpg',quality=94,subsampling=0)
cover(1920,1080,(0,850,1620,1761),(.5,.80,.76),(.17,.80,.42),(.83,.80,.42),(.60,.86),['Monster Fusion','Tycoon'],'mft-cover-1920x1080')
cover(800,1200,(0,215,1620,2645),(.5,.665,.47),(.21,.785,.235),(.79,.785,.235),(.95,.885),['Monster Fusion','Tycoon'],'mft-cover-800x1200')
cover(800,800,(60,760,1560,2260),(.5,.70,.62),(.175,.75,.30),(.825,.75,.30),(.86,.845),['Monster Fusion','Tycoon'],'mft-cover-800x800')
