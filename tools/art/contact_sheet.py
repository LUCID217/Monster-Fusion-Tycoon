import glob, os
from PIL import Image, ImageDraw
OUT='assets'
def checker(w,h,s=12):
    im=Image.new('RGB',(w,h),'#ffffff'); d=ImageDraw.Draw(im)
    for y in range(0,h,s):
        for x in range(0,w,s):
            if (x//s+y//s)%2: d.rectangle([x,y,x+s-1,y+s-1],fill='#d9d9e3')
    return im
groups=[('bodies',5),('fx',5),('gear',10),('eggs',7),('icons',8),('habitats',6)]
cell=170; cols=10; label_h=18
rows=[]
for g,_ in groups:
    files=sorted(glob.glob(f'{OUT}/{g}/*'))
    per=cols if g!='habitats' else 5
    for i in range(0,len(files),per): rows.append((g,files[i:i+per]))
W=cols*cell; H=sum((cell if g!='habitats' else int(cell*2*9/16)+0)+label_h for g,_ in rows)+10
sheet=Image.new('RGB',(W,H),'#2A2238'); d=ImageDraw.Draw(sheet); y=0
for g,files in rows:
    cw = cell if g!='habitats' else cell*2; ch = cell if g!='habitats' else int(cell*2*9/16)
    for i,f in enumerate(files):
        x=i*cw; bg=checker(cw-4,ch-4); im=Image.open(f).convert('RGBA'); im.thumbnail((cw-8,ch-8))
        bg.paste(im,((cw-4-im.width)//2,(ch-4-im.height)//2),im); sheet.paste(bg,(x+2,y+2))
        d.text((x+4,y+ch+2),os.path.basename(f),fill='white')
    y+=ch+label_h
sheet.save('assets/_contact_sheet.png'); print(sheet.size)
