# sub-pixel camera: f/ (1440x2560 captures) -> z/ (1080x1920)
import sys,json,os
from multiprocessing import Pool
from PIL import Image
def one(a):
    k,i,z,cy=a; w=1440/z; h=2560/z; x=720-w/2; y=min(2560-h,max(0,cy*4-h/2))
    Image.open(f'takes/{k}/f/{int(i):04d}.png').convert('RGB').resize((1080,1920),Image.LANCZOS,box=(x,y,x+w,y+h)).save(f'takes/{k}/z/{int(i):04d}.png',compress_level=1)
if __name__=='__main__':
    jobs=[]
    for k in sys.argv[1:]:
        os.makedirs(f'takes/{k}/z',exist_ok=True); jobs+=[(k,i,*c) for i,c in json.load(open(f'takes/{k}/take.json'))['cam'].items()]
    with Pool(6) as p: p.map(one,jobs,chunksize=8)
    print(len(jobs))
