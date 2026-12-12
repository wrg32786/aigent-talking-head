# Spoken effects pass (chat-first Studio): draw the effects placed in a plan (jobs/<job>/spoken-fx.json) on a reel.
#   python kit/spoken_fx/run.py --in reel-vN.mp4 --plan spoken-fx.json --out reel-fx-vN.mp4 --work build/spoken-fx [--jobs 2] [--still t,t,... --still-out dir]
# Needs the effects venv (mediapipe, opencv): prep.py makes the person mask, face track and clean plate once per input.
import os, sys, json, argparse, subprocess, hashlib
HERE=os.path.dirname(os.path.abspath(__file__))
ap=argparse.ArgumentParser()
ap.add_argument('--in',dest='src',required=True); ap.add_argument('--plan',required=True); ap.add_argument('--out')
ap.add_argument('--work',required=True); ap.add_argument('--jobs',type=int,default=2)
ap.add_argument('--still'); ap.add_argument('--still-out')
a=ap.parse_args()
os.makedirs(a.work,exist_ok=True)
def sh(cmd,env=None):
    r=subprocess.run(cmd,env=env)
    if r.returncode:
        why=f'killed by signal {-r.returncode}'+(' (the computer most likely ran out of memory)' if r.returncode==-9 else '') if r.returncode<0 else f'exit {r.returncode}'
        sys.exit(f'failed ({why}): {os.path.basename(str(cmd[1])) if len(cmd)>1 else cmd[0]}: {" ".join(map(str,cmd))[:200]}')
def probe(p):
    o=subprocess.run(['ffprobe','-v','error','-select_streams','v:0','-show_entries','stream=width,height,r_frame_rate,nb_frames','-of','json',p],capture_output=True,text=True).stdout
    return json.loads(o)['streams'][0]
plan=json.load(open(a.plan,encoding='utf-8'))
if not (plan.get('effects') or plan.get('intro') or plan.get('cta')): sys.exit('the plan has no effects')
# the picture the effects draw on: 1080x1920 (a reel already is)
st=os.stat(a.src); key=hashlib.sha1(f'{os.path.abspath(a.src)}|{st.st_size}|{st.st_mtime}'.encode()).hexdigest()[:12]
src=a.src; v=probe(a.src)
if (int(v['width']),int(v['height']))!=(1080,1920):
    src=os.path.join(a.work,f'src-{key}.mp4')
    if not os.path.exists(src): sh(['ffmpeg','-v','error','-y','-i',a.src,'-vf','scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920','-c:v','libx264','-crf','16','-color_range','tv','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-an',src])
work=os.path.join(a.work,key); os.makedirs(work,exist_ok=True)
os.environ.setdefault('SPOKEN_FX_PLAN',os.path.abspath(a.plan)); os.environ.setdefault('SPOKEN_FX_BUILD',os.path.dirname(os.path.abspath(a.work))); sys.path.insert(0,HERE)   # prep.py (a child process) reads the plan folder for plate-user.*
if not all(os.path.exists(os.path.join(work,f)) for f in ('masks.npy','faces.npy','plate.png','mask.v2')):   # mask.v2: masks made since the cutout could stand in (matte_src.py)
    print('spoken fx: person mask and clean plate (once per reel)',flush=True)
    sh([sys.executable,os.path.join(HERE,'prep.py'),src,work]); open(os.path.join(work,'plate.v2'),'w',encoding='utf-8').write('2\n'); open(os.path.join(work,'mask.v2'),'w',encoding='utf-8').write('2\n')
# the plate is made again when it was made by an older plate.py (no plate.v2 marker), or when the supplied empty-room picture or clip
# is not the one it was made from (plate.src names it: a new upload, a changed file, or one added after the plate was built)
_pv=os.path.join(work,'plate.v2'); import importlib; _P=importlib.import_module('plate')
if not os.path.exists(_pv) or _P.plate_source(work)!=(_P.read_plate_source(work) or 'take'):
    sh([sys.executable,os.path.join(HERE,'plate.py'),src,work]); open(_pv,'w',encoding='utf-8').write('2\n')
env={**os.environ,'SPOKEN_FX_WORK':work,'SPOKEN_FX_SRC':src,'SPOKEN_FX_PLAN':os.path.abspath(a.plan)}
if a.still:
    os.makedirs(a.still_out,exist_ok=True)
    code=f"import sys; sys.path.insert(0,{HERE!r}); import effects as E\nfor t in {[float(x) for x in a.still.split(',')]!r}: E.still(t, {a.still_out!r}+f'/still-{{t:05.2f}}.png')"
    sh([sys.executable,'-c',code],env); sys.exit(0)
fps_n,fps_d=map(int,v['r_frame_rate'].split('/')); fps=fps_n/fps_d
n=int(v.get('nb_frames') or 0) or int(float(subprocess.run(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',a.src],capture_output=True,text=True).stdout)*fps)
# chunks split where no effect is on screen (Dust away and Paper rip keep state from their first frame)
busy=[(float(x['start']),float(x['end'])+0.35) for x in plan.get('effects') or []]
cuts=[]
for j in range(1,max(1,a.jobs)):
    want=n*j//a.jobs
    for d in range(0,n):
        for f in (want-d,want+d):
            if 0<f<n and not any(s<=f/fps<e for s,e in busy): cuts.append(f); break
        else: continue
        break
bounds=[0]+sorted(set(cuts))+[n]
parts=[]; procs=[]
for k in range(len(bounds)-1):
    p=os.path.join(work,f'part{k}.mp4'); parts.append(p)
    code=f"import sys; sys.path.insert(0,{HERE!r}); import effects as E; E.render({bounds[k]},{bounds[k+1]},{p!r})"
    procs.append(subprocess.Popen([sys.executable,'-c',code],env=env))
if any(pr.wait() for pr in procs): sys.exit('spoken fx: a render part failed')
lst=os.path.join(work,'parts.txt'); open(lst,'w',encoding='utf-8').write(''.join(f"file '{p}'\n" for p in parts))
sh(['ffmpeg','-v','error','-y','-f','concat','-safe','0','-i',lst,'-i',a.src,'-map','0:v','-map','1:a?','-c:v','copy','-c:a','aac','-b:a','192k','-shortest','-movflags','+faststart',a.out])
print('spoken fx:',len(plan.get('effects') or []),'effects ->',a.out,flush=True)
