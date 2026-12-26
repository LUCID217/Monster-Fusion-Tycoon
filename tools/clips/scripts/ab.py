import sys
from PIL import Image,ImageChops
F=lambda s,r,f:f'runs/{s}-{r}/f/{f:04d}.jpg'
L=[x.split(':') for x in sys.argv[1:]]; w=250; h=444; S=Image.new('RGB',(w*3*len(L),h)); k=0
for s,f in L:
    a,b=Image.open(F(s,'a',int(f))),Image.open(F(s,'b',int(f))); d=ImageChops.difference(a,b).point(lambda v:min(255,v*3))
    for i in (a,b,d): S.paste(i.resize((w,h)),(k*w,0)); k+=1
S.save('runs/_ab.jpg',quality=85)
