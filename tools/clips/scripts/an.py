"""activity per 100 ms (3 frames), grid, a/b compare. python an.py scene [everyN]"""
import sys,os,json
from PIL import Image,ImageChops,ImageStat,ImageDraw
s=sys.argv[1]; ev=int(sys.argv[2]) if len(sys.argv)>2 else 9
def fr(r):
    d=f'runs/{s}-{r}/f'; return [d+'/'+x for x in sorted(os.listdir(d))][:json.load(open(f'runs/{s}-{r}/meta.json'))['frames']] if os.path.exists(f'runs/{s}-{r}/meta.json') else []
def g(p): return Image.open(p).convert('L').resize((135,240),Image.BOX)
def mad(a,b): return ImageStat.Stat(ImageChops.difference(a,b)).mean[0]
def act(G):
    d=[0]+[mad(G[i],G[i-1]) for i in range(1,len(G))]; return d,[sum(d[i:i+3])/len(d[i:i+3]) for i in range(0,len(d),3)]
A=fr('a'); G=[g(p) for p in A]; d,sl=act(G)
json.dump({'slices':[round(v,2) for v in sl]},open(f'runs/{s}-act.json','w')); print(s,'strip',''.join('.' if v<1 else '-' if v<3 else '#' for v in sl))
top=sorted(range(len(sl)),key=lambda i:-sl[i])[:8]; print('peaks',[(round(i/10,1),round(sl[i],1)) for i in sorted(top)])
B=fr('b')
if B:
    H=[g(p) for p in B]; m=[mad(x,y) for x,y in zip(G,H)]; print('a/b frames',len(A),len(B),'mean',round(sum(m)/len(m),3),'max',round(max(m),3),'at',m.index(max(m))/30, 'frames>0.5:',sum(x>.5 for x in m))
if ev:
    P=A[::ev]; c=10; w,h=180,320; S=Image.new('RGB',(c*w,-(-len(P)//c)*(h+14)))
    D=ImageDraw.Draw(S)
    for i,p in enumerate(P):
        x,y=i%c*w,i//c*(h+14); S.paste(Image.open(p).resize((w,h)),(x,y+14)); D.text((x+3,y+1),f'{i*ev/30:.2f}s f{i*ev}',fill='white')
    S.save(f'runs/{s}-grid.jpg',quality=80)
