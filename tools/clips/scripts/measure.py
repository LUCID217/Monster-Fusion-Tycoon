# live-build helix/card activity from the uncropped captures (same measure as beatcheck: 135x240 grey, 100 ms slices)
import subprocess,json
for k in ['P3','P2','P5']:
    t=json.load(open(f'takes/{k}/take.json')); p=t['tapF']
    r=subprocess.run(['ffmpeg','-v','error','-framerate','60','-start_number',str(p),'-i',f'takes/{k}/f/%04d.png','-vf','scale=135:240:flags=area,format=gray','-f','rawvideo','-'],capture_output=True,check=True).stdout
    n=135*240; f=[r[i:i+n] for i in range(0,len(r),n)]; d=[0]+[sum(abs(a-b) for a,b in zip(f[i],f[i-1]))/n for i in range(1,len(f))]
    for nm,s,e in [('helix',1,t['cardF']-p),('card',t['cardF']-p,len(d))]:
        sl=[sum(d[i:i+6])/len(d[i:i+6]) for i in range(s,e,6)]
        print(k,nm,''.join('.' if v<1 else '-' if v<3 else '#' for v in sl),[round(v,1) for v in sl])
