import json,os
H=os.path.dirname(os.path.abspath(__file__))
def m(s):
    el,ty,cl=s.split(); return {'element':el,'type':ty,'cls':cl}
# step = (parent A, parent B, wanted child element, wanted child class)
C={
 'griffin':[('frost construct guardian','tide crawler seer','tide','tender'),('tide wyrm tender','grove beast seer','grove','brute'),('ember avian trickster','tide wyrm guardian','tide','brute')],
 'phoenix':[('frost avian guardian','tide beast brute','tide','seer'),('grove construct tender','ember crawler brute','ember','guardian'),('grove avian guardian','ember construct brute','ember','seer')],
 'kitten':[('ember crawler guardian','stone wyrm trickster','stone','brute'),('grove beast brute','ember construct seer','ember','trickster'),('grove avian tender','ember wyrm tender','ember','tender')],
 'crystal':[('grove construct guardian','ember beast seer','ember','tender'),('stone avian guardian','frost crawler trickster','frost','brute'),('ember avian seer','stone beast brute','stone','trickster')],
 'armour':[('frost beast seer','tide wyrm seer','tide','seer'),('ember wyrm brute','stone construct tender','stone','guardian'),('stone beast tender','frost construct brute','frost','guardian')],
 'pegasus':[('stone avian trickster','frost construct seer','frost','guardian'),('frost avian seer','tide beast tender','tide','brute'),('tide avian seer','grove crawler brute','grove','trickster')],
}
RAR=[('rare','rare'),('rare','epic'),('epic','legendary')]
for n,(name,steps) in enumerate(C.items()):
    out={}
    for i,(a,b,el,cl) in enumerate(steps):
        seed=20000+n*1000+i*100
        out[f'S{i+1}']={'rarity':RAR[i][0],'want':{'rarity':RAR[i][1],'element':el,'cls':cl},'a':{**m(a),'seed':seed+1},'b':{**m(b),'seed':seed+2}}
    json.dump(out,open(f'{H}/chain-{name}.json','w'),indent=1)
