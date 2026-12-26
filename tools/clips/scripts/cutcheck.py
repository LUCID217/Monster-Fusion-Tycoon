"""adds up every cut list from the real captured frames: length, strip, stretches under 1.0 longer than 0.8 s"""
import json
from PIL import Image,ImageChops,ImageStat
g=lambda p:Image.open(p).convert('L').resize((135,240),Image.BOX)
for n,segs in json.load(open('cuts.json')).items():
    fr=[]; t=0; marks=[]
    for s,a,b in segs:
        N=json.load(open(f'runs/{s}-a/meta.json'))['frames']; i,j=round(a*30),round(b*30); assert j<=N,(s,b,N)
        marks.append(f'{t:.1f} {s} {a}-{b}'); t+=(j-i)/30; fr+=[f'runs/{s}-a/f/{k:04d}.jpg' for k in range(i,j)]
    G=[g(p) for p in fr]; d=[0]+[ImageStat.Stat(ImageChops.difference(G[i],G[i-1])).mean[0] for i in range(1,len(G))]
    sl=[sum(d[i:i+3])/len(d[i:i+3]) for i in range(0,len(d),3)]; run=0; dead=[]
    for i,v in enumerate(sl+[9]):
        if v<1: run+=1
        else:
            if run>8: dead.append(f'{(i-run)/10:.1f}-{i/10:.1f}')
            run=0
    print(f'{n}: {len(fr)} frames = {len(fr)/30:.1f} s | still >0.8 s: {dead or "none"}\n  '+''.join('.' if v<1 else '-' if v<3 else '#' for v in sl)+'\n  '+' | '.join(marks))
    if n=='showcase':
        S=Image.new('RGB',(150*15,267*2))
        for k in range(30): S.paste(Image.open(fr[min(len(fr)-1,k*15)]).resize((150,267)),(k%15*150,k//15*267))
        S.save('runs/_show.jpg',quality=85)
