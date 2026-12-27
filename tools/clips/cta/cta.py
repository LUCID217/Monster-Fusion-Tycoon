"""Puts our call to action on a finished clip: a small steady line in play, then a moving poster end card.
Everything sits inside Instagram's clear area (y 269-1248, x 65-1015 of 1080x1920). The play picture is not touched otherwise.

  python3 cta.py --game orbit-rush --lang es --clean CLEAN.mp4 --play 489 --sound S.wav --out OUT.mp4
     [--hook-src FINAL.mp4 --hook-frames 110]   take the opening pictures (hook already burnt in) from this file
     [--hook-text "Play free in your browser."] or draw the hook line in the Orbit Rush style
     [--from 2.0] [--card 1.9]                  when the line appears; end card length (s)
     [--line-y "0:374"]                         centre of the line, "second:y,second:y" (change it only on a cut)
     [--still 2.5,9.5]                          write PNGs of those seconds instead of encoding
CLEAN has no words on it; --play is how many of its pictures are play. A new game: add a line to GAMES and art/<game>/.
ID and FIL words are not yet checked by a native speaker."""
import argparse,math,os,subprocess,numpy as np
from PIL import Image,ImageDraw,ImageFont,ImageFilter
W,H=1080,1920; HERE=os.path.dirname(os.path.abspath(__file__)); fp=lambda n:os.path.join(HERE,n); AB,IB,IX=fp('ArchivoBlack-Regular.ttf'),fp('Inter-Black.otf'),fp('Inter-Bold.otf')
GAMES={'orbit-rush':dict(name='ORBIT RUSH',address='ebontidestudios.com/orbit',shade=.42),              # /orbit needs ets-site PR 31 live
       'monster-fusion-tycoon':dict(name='MONSTER FUSION',address='monsterfusion.ebontidestudios.com',shade=.5)}  # works today
WORDS={'en':('PLAY FREE','in your browser','From Ebon Tide Studios','link in profile'),'es':('JUEGA GRATIS','en tu navegador','De Ebon Tide Studios','enlace en el perfil'),
       'pt-BR':('JOGUE GRÁTIS','no navegador','Da Ebon Tide Studios','link no perfil'),'id':('MAIN GRATIS','di browser','Dari Ebon Tide Studios','link di profil'),'fil':('LARUIN NANG LIBRE','sa browser','Mula sa Ebon Tide Studios','link sa profile')}
HANDLE='@ebontidestudios'
p=argparse.ArgumentParser(); p.add_argument('--game',required=True,choices=GAMES); p.add_argument('--lang',required=True,choices=WORDS); p.add_argument('--clean',required=True); p.add_argument('--play',type=int,required=True)
p.add_argument('--sound'); p.add_argument('--out'); p.add_argument('--hook-src'); p.add_argument('--hook-frames',type=int,default=110); p.add_argument('--hook-text'); p.add_argument('--from',dest='start',type=float,default=2.0)
p.add_argument('--card',type=float,default=1.9); p.add_argument('--line-y',default='0:374'); p.add_argument('--still'); a=p.parse_args()
G=GAMES[a.game]; T=WORDS[a.lang]; CTA=round(a.card*60); FROM=round(a.start*60); LY=[(float(x.split(':')[0]),float(x.split(':')[1])) for x in a.line_y.split(',')]
def reader(f): return subprocess.Popen(['ffmpeg','-v','error','-i',f,'-vf','scale=in_color_matrix=bt709:in_range=tv:out_range=pc:flags=accurate_rnd+full_chroma_int,format=rgb24','-fps_mode','passthrough','-f','rawvideo','-'],stdout=subprocess.PIPE)
def rd(s): return np.frombuffer(s.stdout.read(W*H*3),np.uint8).reshape(H,W,3)
F=ImageFont.truetype
def fit(f,s,t,w):
    while F(f,s).getlength(t)>w: s-=1
    return F(f,s)
def pill(l1,s1,l2,s2,h,pad=44,maxw=860):      # yellow button, two lines, drawn once at 2x
    k=2; f1=fit(IB,s1*k,l1,(maxw-2*pad)*k); f2=fit(IX,s2*k,l2,(maxw-2*pad)*k); w=int(max(f1.getlength(l1),f2.getlength(l2)))+2*pad*k; hh=h*k; m=30*k
    im=Image.new('RGBA',(w+2*m,hh+2*m+8*k)); sh=Image.new('L',im.size); ImageDraw.Draw(sh).rounded_rectangle((m,m+14*k,m+w,m+hh+14*k),34*k,fill=120)
    im.paste((0,0,0,255),(0,0),sh.filter(ImageFilter.GaussianBlur(14*k))); d=ImageDraw.Draw(im); d.rounded_rectangle((m,m+8*k,m+w,m+hh+8*k),34*k,fill=(201,106,0,255))
    t=np.linspace(0,1,hh+1)[:,None,None]; g=((1-t)*np.array([255,232,107])+t*np.array([255,176,31])).astype(np.uint8); mk=Image.new('L',(w+1,hh+1)); ImageDraw.Draw(mk).rounded_rectangle((0,0,w,hh),34*k,fill=255)
    im.paste(Image.fromarray(g).resize((w+1,hh+1)),(m,m),mk); d.text((m+w/2,m+hh*.34),l1,font=f1,fill=(90,42,0),anchor='mm'); d.text((m+w/2,m+hh*.75),l2,font=f2,fill=(90,42,0),anchor='mm'); return im.resize((im.width//k,im.height//k),Image.LANCZOS)
def put(im,o,cx,cy,s=1,al=1):
    if s!=1: o=o.resize((max(1,round(o.width*s)),max(1,round(o.height*s))),Image.LANCZOS)
    if al<1: o=o.copy(); o.putalpha(o.getchannel('A').point(lambda v:int(v*al)))
    im.paste(o,(round(cx-o.width/2),round(cy-o.height/2)),o)
def feather(o,b):
    m=Image.new('L',o.size); ImageDraw.Draw(m).rounded_rectangle((b,b,o.width-b,o.height-b),b*2,fill=255); o=o.convert('RGBA'); o.putalpha(m.filter(ImageFilter.GaussianBlur(b/2))); return o
LINE=pill(f"{G['name']} · {T[0]}",42,G['address'],38,112); BTN=pill(T[0],68,T[1],40,146,64)
art=lambda n:Image.open(os.path.join(HERE,'art',a.game,n))
# the parts of the poster that don't move: name, address, who it is from
TX=Image.new('RGBA',(W,H)); d=ImageDraw.Draw(TX); tx=lambda x,y,t,f,c,an='mm',sw=5:d.text((x,y),t,font=f,fill=c,stroke_width=sw,stroke_fill=(10,6,30),anchor=an)
tx(540,1052,G['address'],fit(IB,60,G['address'],820),(255,232,107))
f1,f2=F(IX,42),fit(IX,34,f'{HANDLE} · {T[3]}',650); l2=f'{HANDLE} · {T[3]}'; wd=118+22+max(f1.getlength(T[2]),f2.getlength(l2)); x0=540-wd/2
lg=Image.open(fp('art/studio-logo.png')).resize((472,472),Image.LANCZOS).crop((46,46,426,426)); m=Image.new('L',lg.size); ImageDraw.Draw(m).ellipse((4,4,375,375),fill=255); lg=lg.convert('RGBA'); lg.putalpha(m); ImageDraw.Draw(lg).ellipse((4,4,375,375),outline=(217,176,111,255),width=10)
lg=lg.resize((118,118),Image.LANCZOS); TX.paste(lg,(round(x0),1118),lg); tx(x0+140,1155,T[2],f1,'white','lm',4); tx(x0+140,1204,l2,f2,(220,214,232),'lm',4)
if a.game=='orbit-rush':
    tx(540,350,G['name'],fit(AB,124,G['name'],900),(255,215,90),sw=6); pl=[art(f'planet-{i}.png') for i in range(5)]; sh=[art(f'shooter-{i}.png') for i in range(5)]
    def draw_art(im,j,al):
        for i,o in enumerate(pl): r=j*2*math.pi/150+i*2*math.pi/5-math.pi/2; put(im,o,540+172*math.cos(r),620+155*math.sin(r),(1+.07*math.sin(j/6+i))*.7,al)
        for i,o in enumerate(sh): r=-j*2*math.pi/75+i*2*math.pi/5; put(im,o,540+72*math.cos(r),620+66*math.sin(r),.66,al)
else:
    logo=feather(art('logo.png'),30); sc=[feather(art(f'scene-{j:02d}.jpg'),30) for j in range(70)]
    def draw_art(im,j,al): k=j%138; put(im,logo,540,418,1,al); put(im,sc[k if k<70 else 138-k],540,752,.92,al)      # forward then back: the bob never stops
def card(last,bg,j):
    al=min(1,(j+1)/8); s=1+.06*j/CTA; w,h=W/s/4,H/s/4; x,y=(270-w)/2,(480-h)/2; im=Image.blend(last,bg.resize((W,H),Image.BILINEAR,box=(x,y,x+w,y+h)),al)
    draw_art(im,j,al); put(im,TX,540,960,1,al); put(im,BTN,540,934,1+.035*math.sin(j/60*2*math.pi*1.25),al); return im
if a.hook_text:
    s=min(80,int(80*1000/F(AB,80).getlength(a.hook_text))); HK=Image.new('RGBA',(W,160)); ImageDraw.Draw(HK).text((540,40+(80-s)//2),a.hook_text,font=F(AB,s),fill='white',stroke_width=6,stroke_fill=(20,10,42),anchor='ma')
def play(n,arr):
    im=Image.fromarray(arr); t=n/60
    if a.hook_text and t<1.55: put(im,HK,540,370,1,1-(1-(n+1)/6)**2 if n<6 else min(1,max(0,1-(t-1.3)/.25)))
    if n>=FROM: put(im,LINE,540,[y for s,y in LY if s<=t+1e-6][-1],1,min(1,(n-FROM+1)/9))
    return im
want={round(float(t)*60) for t in a.still.split(',')} if a.still else None
if want is None: enc=subprocess.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s','1080x1920','-r','60','-i','-','-i',a.sound,'-vf','scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv420p',
    '-c:v','libx264','-preset','slow','-crf','15','-profile:v','high','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-color_range','tv','-c:a','aac','-b:a','192k','-movflags','+faststart','-shortest',a.out],stdin=subprocess.PIPE)
def out(n,f):
    if want is None: enc.stdin.write(f().tobytes())
    elif n in want: f().save(f'st-{a.game}-{a.lang}-{n:04d}.png')
c=reader(a.clean); h=reader(a.hook_src) if a.hook_src else None
for n in range(a.play):
    x=rd(c)
    if h and n<a.hook_frames: x=rd(h)
    out(n,lambda:play(n,x))
last=Image.fromarray(x); bg=last.crop((0,0,W,1400)).resize((270,480),Image.BICUBIC,reducing_gap=2).filter(ImageFilter.GaussianBlur(8)).point(lambda v:int(v*G['shade']))
for j in range(CTA): out(a.play+j,lambda:card(last,bg,j))
if want is None: enc.stdin.close(); print('encode exit',enc.wait())
