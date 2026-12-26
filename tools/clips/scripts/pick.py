import json,os
from PIL import Image,ImageDraw,ImageFont
H=os.path.dirname(os.path.abspath(__file__)); W=H+'/../../wt-film-live/assets/creatures/512/'
OUT='C:/Users/eugen/Documents/Claude/_manager/shots/mft-fusion-batch/pick.jpg'
R=json.load(open(H+'/results.json'))['chains']
ORDER=['kitten','griffin','phoenix','pegasus','armour','crystal']
TITLE={'phoenix':'PHOENIX','griffin':'GRIFFIN LION','kitten':'TINY ENDING','pegasus':'FLOWER PEGASUS','armour':'ARMOUR','crystal':'CRYSTAL WINGS'}
F=lambda s:ImageFont.truetype('C:/Windows/Fonts/arialbd.ttf',s)
RC={'rare':(90,170,255),'epic':(190,120,255),'legendary':(255,190,60)}
P,C,GAP=220,330,40; SW=P*2+C+40; ROW=C+100
im=Image.new('RGB',(SW*3+GAP*2+40,ROW*6+20),(28,30,56)); d=ImageDraw.Draw(im)
def pic(k,x,y,s):
    a=Image.open(W+k+'.webp').convert('RGBA').resize((s,s),Image.LANCZOS); im.paste(a,(x,y),a)
def text(x,y,t,size,fill=(255,255,255)):
    f=F(size); d.text((x-d.textlength(t,font=f)/2,y),t,font=f,fill=fill)
for i,n in enumerate(ORDER):
    y=20+i*ROW
    d.rectangle([10,y-8,im.width-10,y+ROW-16],fill=(44,47,82) if i%2 else (56,59,98))
    d.text((24,y),f'{i+1}. {TITLE[n]}',font=F(30),fill=(255,225,140))
    for j,r in enumerate(R[f'chain-{n}.json']):
        x=20+j*(SW+GAP); top=y+40
        pic(r['a']['art'],x,top+60,P); text(x+P//2,top+60+P,r['a']['name'],19)
        d.text((x+P-6,top+140),'+',font=F(44),fill=(255,225,140))
        pic(r['b']['art'],x+P+20,top+60,P); text(x+P+20+P//2,top+60+P,r['b']['name'],19)
        d.text((x+2*P+20,top+140),'=',font=F(36),fill=(255,225,140))
        cx=x+2*P+44; c=r['child']; pic(c['art'],cx,top-20,C)
        text(cx+C//2,top+C-18,c['name'],26); text(cx+C//2,top+C+12,f"{c['rarity'].upper()}  {round(r['rarityOdds']*100)}%",21,RC[c['rarity']])
os.makedirs(os.path.dirname(OUT),exist_ok=True); im.save(OUT,quality=88); print(OUT,im.size)
