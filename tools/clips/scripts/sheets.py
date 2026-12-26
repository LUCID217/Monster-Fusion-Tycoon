# contact sheets of all baby art: one sheet per element; base rows then hybrid rows
import os,re,sys
from PIL import Image,ImageDraw
W=os.path.join(os.path.dirname(__file__),'..','..','wt-film-live')
keys=re.findall(r'"([a-z]+(?:_[a-z]+)+)":\[',open(W+'/js/art_creatures.js',encoding='utf8').read())
for el in ['ember','stone','frost','tide','grove']:
    for kind,cond in (('base',0),('hyb',1)):
        ks=sorted(k for k in keys if k.endswith('_'+el) and (k.startswith('hybrid_') if kind=='hyb' else '_baby_' in k))
        C=5;S=200;R=(len(ks)+C-1)//C
        im=Image.new('RGB',(C*S,R*(S+14)),(60,60,90));d=ImageDraw.Draw(im)
        for i,k in enumerate(ks):
            x,y=(i%C)*S,(i//C)*(S+14)
            a=Image.open(f'{W}/assets/creatures/512/{k}.webp').convert('RGBA').resize((S,S))
            im.paste(a,(x,y),a);d.text((x+4,y+S+1),k.replace('_baby_'+el,'').replace('hybrid_','').replace('_'+el,''),fill='white')
        im.save(os.path.join(os.path.dirname(__file__),f'sheet_{kind}_{el}.jpg'),quality=82);print(el,kind,len(ks))
