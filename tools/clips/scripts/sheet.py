from PIL import Image,ImageDraw,ImageFont
import shutil
OUT='C:/Users/eugen/Documents/Claude/_manager/shots/mft-showcase/'
R=[('eggs','1 Egg cracks','10.6 s',[(47,'Fire egg splits'),(233,'Radiant egg splits'),(256,'Legendary, 5% chance')]),
('ring','2 Sparring','24.5 s',[(492,'Big move interrupted'),(617,'8 HP left, rival heals 69'),(672,'Victory')]),
('bookgap','3a Book: the last gap','8.6 s',[(20,'24 of 25, one ?'),(120,'It hatches'),(154,'25 of 25')]),
('bookturn','3b Book: pages','8.6 s',[(26,'Page turning'),(122,'Frost page'),(138,'Tide page')]),
('home','4 Home','9.6 s',[(43,'Chest bursts, 30.1k'),(110,'Ember island'),(217,'Tide island')]),
('world','5 World map','8.4 s',[(78,'Grove and Ember'),(132,'Stone and Frost'),(168,'Meadow and Tide')]),
('mythic','6a Extra: mythic fusion','5.4 s',[(15,'Two legendaries'),(50,'Helix'),(105,'Mythic, 59% chance')]),
('grow','6b Extra: growing up','5.8 s',[(75,'Baby'),(110,'Kid'),(150,'Teen')])]
w,h=360,640; L=230; f=lambda s:ImageFont.truetype('C:/Windows/Fonts/segoeuib.ttf',s)
S=Image.new('RGB',(L+3*(w+12),len(R)*(h+62)+10),(18,20,40)); D=ImageDraw.Draw(S)
for r,(s,t,n,st) in enumerate(R):
    y=r*(h+62)+10; words=t.split(' '); lines=[]; cur=''
    for x in words:
        if D.textlength((cur+' '+x).strip(),f(28))>L-24: lines.append(cur); cur=x
        else: cur=(cur+' '+x).strip()
    lines.append(cur)
    for i,x in enumerate(lines): D.text((12,y+20+i*36),x,font=f(28),fill='#ffd477')
    D.text((12,y+28+len(lines)*36),f'{s}\nruns {n}',font=f(20),fill='#c9d3ff')
    for k,(fr,c) in enumerate(st):
        im=Image.open(f'runs/{s}-b/still-{fr:04d}.png').convert('RGB'); assert im.size==(1080,1920),(s,im.size)
        name=f'{r+1}-{s}-{k+1}_{fr/30:.2f}s.png'; shutil.copy(f'runs/{s}-b/still-{fr:04d}.png',OUT+name)
        x=L+k*(w+12); S.paste(im.resize((w,h),Image.LANCZOS),(x,y)); D.text((x+4,y+h+6),f'{fr/30:.2f} s  {c}',font=f(20),fill='white')
S.save(OUT+'pick.jpg',quality=88); print(S.size)
for a in (0,4):
    S.crop((0,a*(h+62),S.width,(a+4)*(h+62)+10)).resize((S.width*2//3,(4*(h+62)+10)*2//3)).save(f'runs/_p{a}.jpg',quality=85)
