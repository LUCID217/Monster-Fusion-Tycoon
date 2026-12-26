# Everything the hour left behind, in one file. python3 results.py <film root> <status>
import json,os,sys,glob,time
R,S=sys.argv[1:3]; rd=lambda f:open(os.path.join(R,f)).read().strip() if os.path.exists(os.path.join(R,f)) else ''
def js(f):
    try: return json.load(open(f))
    except Exception: return None
m=[l.split() for l in rd('state/marks').splitlines()]; now=int(time.time())-int(os.environ.get('FILM_T0',time.time()))
g=js(os.path.join(R,'state/gpu.json')) or {}; pick=g.get('pick') or {}
tk=[js(f) for f in sorted(glob.glob(R+'/work/takes/*/take.json'))]; pt=[js(f) for f in sorted(glob.glob(R+'/parts/*.json'))]
json.dump({'status':S,'why':rd('state/why'),'software_rehearsal':g.get('software'),'minutes':round(now/60,1),
 'step_seconds':{n:(int(m[i+1][1]) if i+1<len(m) else now)-int(s) for i,(n,s) in enumerate(m)},'machine':rd('state/machine').splitlines(),'gpu':{k:pick.get(k) for k in('way','renderer','driver','browser')},
 'takes_ok':sum(bool(t and t.get('ok')) for t in tk),'parts_ok':sum(bool(p and p['ok']) for p in pt),'failed_takes':rd('state/fails').splitlines(),'failed_parts':rd('state/part-fails').splitlines(),'skipped':rd('state/skipped').splitlines(),
 'takes':[{k:t.get(k) for k in('take','ok','reason','seconds','pictures','ms_per_picture','repeats','same_as_overnight','log','end','renderer')} for t in tk if t],'parts':pt},open(R+'/results.json','w'),indent=1)
