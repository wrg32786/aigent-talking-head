# pass 1: person mask (MediaPipe selfie segmenter, same as effects/vendor fx.py Tracker), face track (YuNet), clean plate
import os, sys, math, numpy as np, cv2
import mediapipe as mp
from mediapipe.tasks.python import vision
from mediapipe.tasks.python.core.base_options import BaseOptions
# usage: python prep.py <video 1080x1920> <work dir>   writes masks.npy, faces.npy, plate.png there
ROOT=os.path.abspath(os.path.join(os.path.dirname(__file__),'..','..'))
M=os.path.join(ROOT,'effects','vendor','claude-video-effects','models')
SRC,WORK=sys.argv[1],sys.argv[2]
W,H=540,960
seg=vision.ImageSegmenter.create_from_options(vision.ImageSegmenterOptions(base_options=BaseOptions(model_asset_path=M+'/selfie_segmenter.tflite'),running_mode=vision.RunningMode.VIDEO,output_confidence_masks=True,output_category_mask=False))
fd=cv2.FaceDetectorYN.create(M+'/yunet.onnx','',(W,H),0.6,0.3,20)
def guided(I,p,r=8,eps=2e-3):
    box=lambda x: cv2.boxFilter(x,-1,(2*r+1,2*r+1))
    mI,mp_=box(I),box(p); a=(box(I*p)-mI*mp_)/(box(I*I)-mI*mI+eps); b=mp_-a*mI
    return np.clip(box(a)*I+box(b),0,1)
cap=cv2.VideoCapture(SRC); N=int(cap.get(cv2.CAP_PROP_FRAME_COUNT)); FPS=cap.get(cv2.CAP_PROP_FPS) or 25
masks=np.zeros((N,H,W),np.uint8); faces=[]; prev=None
for i in range(N):
    ok,bgr=cap.read()
    if not ok: N=i; break
    sm=cv2.resize(bgr,(W,H),interpolation=cv2.INTER_AREA); rgb=cv2.cvtColor(sm,cv2.COLOR_BGR2RGB)
    r=seg.segment_for_video(mp.Image(image_format=mp.ImageFormat.SRGB,data=np.ascontiguousarray(rgb)),int(i*1000/FPS)).confidence_masks
    m=r[-1].numpy_view().astype(np.float32).reshape(r[-1].numpy_view().shape[:2]); m=cv2.resize(m,(W,H))
    m=guided(cv2.cvtColor(rgb,cv2.COLOR_RGB2GRAY).astype(np.float32)/255,m); m=np.clip((m-0.5)*1.6+0.5,0,1)
    if prev is not None: m=0.65*m+0.35*prev
    prev=m; masks[i]=(m*255).astype(np.uint8)
    _,f=fd.detect(sm)
    faces.append(None if f is None or not len(f) else (lambda r:(2*(r[0]+r[2]/2),2*(r[1]+r[3]/2),2*r[2]))(max(f,key=lambda r:r[2]*r[3]*r[-1])))
try:   # the job's own cutout (kit/mask.py, video or best on the cloud GPU) where it can be trusted (matte_src.py); else the selfie matte above
    sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); import json, matte_src
    B,P=os.environ.get('SPOKEN_FX_BUILD'),os.environ.get('SPOKEN_FX_PLAN')
    if B and P and os.path.exists(os.path.join(B,'cut.json')):
        got,notes=matte_src.take(SRC,B,json.load(open(P,encoding='utf-8')),W,H)
        for k,m in got.items():
            if k<N: masks[k]=m
        print(f'spoken fx: the person matte on {len(got)} frames is the cutout'+(' (selfie elsewhere: '+'; '.join(notes)+')' if notes else ''),flush=True)
except Exception as e: print(f'note: the person matte stays the selfie segmenter ({str(e)[:200]})',flush=True)
np.save(os.path.join(WORK,'masks.npy'),masks[:N]); del masks; cap.release()
arr=np.array([f if f is not None else (np.nan,)*3 for f in faces],float)
for k in range(3):
    c=arr[:,k]; g=~np.isnan(c); c[~g]=np.interp(np.where(~g)[0],np.where(g)[0],c[g])
a=1-math.exp(-1/(FPS*0.18))
for i in range(1,len(arr)): arr[i]=arr[i-1]+a*(arr[i]-arr[i-1])
for i in range(len(arr)-2,-1,-1): arr[i]=arr[i+1]+a*(arr[i]-arr[i+1])
np.save(os.path.join(WORK,'faces.npy'),arr)
# clean plate: plate.py (a supplied empty-room picture, else temporal median with the never-empty part filled by LaMa, else cv2 inpaint)
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); import plate
plate.build(SRC,np.load(os.path.join(WORK,'masks.npy'),mmap_mode='r'),WORK); print('frames',N)
