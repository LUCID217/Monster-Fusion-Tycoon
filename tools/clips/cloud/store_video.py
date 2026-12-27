"""A CrazyGames preview video: the static cover first, then real play. Silent, no address, no button, no card, 20 s at most.
  python3 store_video.py --part mft-store-land --parts DIR --cover cover.png --out FILE.mp4 [--rough]
Portrait is 2:3 (1080x1620), as their page asks; its picture is made from the 800x1200 cover."""
import argparse,json,subprocess,os
p=argparse.ArgumentParser()
for k in('part','parts','cover','out'): p.add_argument('--'+k,required=True)
p.add_argument('--rough',action='store_true'); a=p.parse_args(); W,H=(1920,1080) if 'land' in a.part else (1080,1620)
if a.rough: W,H=W//2,H//2
n=json.load(open(f'{a.parts}/{a.part}.json'))['frames']; tmp=a.out+'.part.mp4'; C,X=.7,.35      # the cover, then a melt into play
subprocess.run(['ffmpeg','-v','error','-y','-loop','1','-framerate','60','-t',str(C),'-i',a.cover,'-i',f'{a.parts}/{a.part}.mp4','-filter_complex',
 f'[0:v]scale={W}:{H}:flags=lanczos,setsar=1,format=yuv444p,fps=60[c];[1:v]scale={W}:{H}:flags=lanczos,setsar=1,format=yuv444p,fps=60[v];[c][v]xfade=transition=fade:duration={X}:offset={C-X},format=yuv420p[o]',
 '-map','[o]','-an','-c:v','libx264','-preset','slow','-crf','23' if a.rough else '17','-profile:v','high','-movflags','+faststart',tmp],check=True)
s=float(subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',tmp])); mb=os.path.getsize(tmp)/1e6
assert s<=20 and mb<=50,(s,mb); os.replace(tmp,a.out); print(a.out,round(s,2),'s',round(mb,1),'MB',f'{W}x{H}')
