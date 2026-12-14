# Clean plate (the room without the person) for the spoken effects. Used by prep.py; can be rerun alone:
#   python plate.py <video 1080x1920> <work dir>     (needs masks.npy there; writes plate.png)
# (a supplied picture or clip is lined up with the take by align_plate: scale, tilt and shift, exposure, and the edges it does not reach)
# Order: a plate the person supplies (<work>/plate-user.png or env SPOKEN_FX_PLATE, a photo of the empty room/chair)
#        else the temporal plate (each pixel from the frames where the person is not on it), with the part they never
#        leave filled by LaMa (effects/models/lama_fp32.onnx, Carve/LaMa-ONNX, Apache-2.0), else by cv2 inpaint.
import os, sys, numpy as np, cv2
ROOT=os.path.abspath(os.path.join(os.path.dirname(__file__),'..','..'))
LAMA=os.path.join(ROOT,'effects','models','lama_fp32.onnx')
W,H=1080,1920

PLATE_EXT=('.png','.jpg','.jpeg','.webp','.mp4','.mov','.m4v','.webm','.mkv')
def user_plate_files(work):
    """a supplied empty-room picture or clip, newest first: SPOKEN_FX_PLATE, the job folder's plate-user.<ext> (next to the plan), the work folder's plate-user.png"""
    c=[os.environ.get('SPOKEN_FX_PLATE'),os.path.join(work,'plate-user.png')]
    d=os.path.dirname(os.path.abspath(os.environ.get('SPOKEN_FX_PLAN',''))) if os.environ.get('SPOKEN_FX_PLAN') else None
    if d: c+=[os.path.join(d,'plate-user'+e) for e in PLATE_EXT]
    return [p for p in c if p and os.path.exists(p)]
def plate_source(work):
    """what the plate in <work> should be made from: the supplied picture or clip (path, size, time) or the take alone"""
    f=user_plate_files(work)
    return 'user|%s|%d|%d'%(os.path.abspath(f[0]),os.path.getsize(f[0]),int(os.path.getmtime(f[0]))) if f else 'take'
def read_plate_source(work):
    try: return open(os.path.join(work,'plate.src'),encoding='utf-8').read().strip()
    except OSError: return None
def _cover(im):
    s=max(W/im.shape[1],H/im.shape[0]); im=cv2.resize(im,(max(W,round(im.shape[1]*s)),max(H,round(im.shape[0]*s))),interpolation=cv2.INTER_AREA if s<1 else cv2.INTER_CUBIC)
    y=(im.shape[0]-H)//2; x=(im.shape[1]-W)//2; return im[y:y+H,x:x+W]
def _sdr_copy(p):
    """an iPhone HDR clip (HLG or PQ) is tone-mapped to plain SDR first, or its colours do not match the take; returns the path to read"""
    import subprocess,tempfile,shutil
    if not shutil.which('ffprobe') or not shutil.which('ffmpeg'): return p
    try: tr=subprocess.run(['ffprobe','-v','error','-select_streams','v:0','-show_entries','stream=color_transfer','-of','csv=p=0',p],capture_output=True,text=True,timeout=30).stdout.strip()
    except Exception: return p
    if tr not in ('arib-std-b67','smpte2084'): return p
    out=os.path.join(tempfile.mkdtemp(prefix='plate-sdr-'),'sdr.mp4')
    vf=('zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p')
    r=subprocess.run(['ffmpeg','-v','error','-y','-i',p,'-vf',vf,'-an','-c:v','libx264','-crf','14',out],capture_output=True,text=True)
    if r.returncode!=0 or not os.path.exists(out):   # no zscale in this ffmpeg: a plain range squeeze is closer than leaving HDR as it is
        r=subprocess.run(['ffmpeg','-v','error','-y','-i',p,'-vf','colorspace=all=bt709:iall=bt2020:fast=1,format=yuv420p','-an','-c:v','libx264','-crf','14',out],capture_output=True,text=True)
    if r.returncode==0 and os.path.exists(out): print(f'plate: {os.path.basename(p)} is {"HLG" if tr=="arib-std-b67" else "PQ"} HDR, tone-mapped to SDR',flush=True); return out
    return p
def _upright(cap,b):
    """OpenCV turns an iPhone clip upright by itself; if this build does not, turn a sideways frame by the clip's rotation tag"""
    if b.shape[1]>b.shape[0]:
        rot=int(cap.get(cv2.CAP_PROP_ORIENTATION_META) or 0)
        if rot==90: b=cv2.rotate(b,cv2.ROTATE_90_CLOCKWISE)
        elif rot==270: b=cv2.rotate(b,cv2.ROTATE_90_COUNTERCLOCKWISE)
        elif rot==180: b=cv2.rotate(b,cv2.ROTATE_180)
    return b
def _frames(p,n):
    """up to n frames spread over the clip, upright, at their own size"""
    p=_sdr_copy(p); cap=cv2.VideoCapture(p)
    try: cap.set(cv2.CAP_PROP_ORIENTATION_AUTO,1)
    except Exception: pass
    allf=[]
    while True:
        ok,b=cap.read()
        if not ok: break
        allf.append(_upright(cap,b))
    if not allf: return []
    return [allf[int(k)] for k in sorted(set(np.linspace(0,len(allf)-1,min(n,len(allf))).round().astype(int)))]
def clip_plate(p,n=30):
    """the clean plate from a short video of the empty room: the per-pixel median of n frames spread over the clip (a tripod clip: the same camera spot as the take)"""
    raw=_frames(p,n); fr=[_cover(b) for b in raw]
    if not fr: return None
    st=np.stack(fr); sp=float(np.mean(np.abs(st.astype(np.int16)-np.median(st,axis=0).astype(np.int16))))
    print(f'plate: from the clip {os.path.basename(p)} ({len(fr)} frames, median; frame-to-frame change {sp:.1f}{" - the camera or something in the room moved" if sp>12 else ""})',flush=True)
    return np.median(st,axis=0).astype(np.uint8)
def user_plate(work):
    for p in user_plate_files(work):
        if p.lower().endswith(('.mp4','.mov','.m4v','.webm','.mkv')):
            r=clip_plate(p)
            if r is not None: return r
            print('plate: cannot read',p,flush=True); continue
        im=cv2.imread(p)
        if im is None: print('plate: cannot read',p,flush=True); continue
        return _cover(im)
    return None

def align_plate(user,ref,hole):
    """Line the supplied empty-room picture up with the take. A phone clip is rarely from the exact camera spot: it can be
    nearer, tilted or shifted. Match the room (SIFT points, ignoring the part where the person was) to the take's own plate
    ref, warp the supplied picture onto it with a homography, even out the exposure and colour on the overlap, and take the rest
    of the frame (what the supplied picture does not reach, like the top edge) from ref. Returns (plate, report) or (None, why)."""
    sift=cv2.SIFT_create(4000)
    g1=cv2.cvtColor(user,cv2.COLOR_BGR2GRAY); g2=cv2.cvtColor(ref,cv2.COLOR_BGR2GRAY)
    ok_ref=(hole==0).astype(np.uint8)*255
    k1,d1=sift.detectAndCompute(g1,None); k2,d2=sift.detectAndCompute(g2,ok_ref)
    if d1 is None or d2 is None or len(k1)<20 or len(k2)<20: return None,'too few features to match the room'
    mt=cv2.BFMatcher().knnMatch(d1,d2,k=2); good=[m for m,n in (x for x in mt if len(x)==2) if m.distance<0.75*n.distance]
    if len(good)<25: return None,f'only {len(good)} matching points between your picture and the take'
    a=np.float32([k1[m.queryIdx].pt for m in good]); b=np.float32([k2[m.trainIdx].pt for m in good])
    M,inl=cv2.findHomography(a,b,cv2.RANSAC,3.0)
    if M is None or int(inl.sum())<25: return None,'could not line the picture up with the take'
    # a homography that folds or blows the picture up is a bad match, not a camera move
    c=np.float32([[0,0],[W,0],[W,H],[0,H]]).reshape(-1,1,2); q=cv2.perspectiveTransform(c,M).reshape(-1,2)
    area=0.5*abs(np.dot(q[:,0],np.roll(q[:,1],1))-np.dot(q[:,1],np.roll(q[:,0],1)))
    if not (0.25*W*H<area<4*W*H) or not cv2.isContourConvex(q.astype(np.float32)): return None,'the match came out distorted'
    wp=cv2.warpPerspective(user,M,(W,H),flags=cv2.INTER_CUBIC)
    cov=(cv2.warpPerspective(np.full((H,W),255,np.uint8),M,(W,H))>250).astype(np.uint8)
    cov=cv2.erode(cov,np.ones((31,31),np.uint8))
    use=(cov>0)&(hole==0)
    err0=float(np.mean(np.abs(user.astype(np.int16)-ref.astype(np.int16))[hole==0]))
    # exposure and colour: a straight line per channel through matching percentiles of the overlap
    out=wp.astype(np.float32)
    if use.sum()>5000:
        qs=np.linspace(2,98,25)
        for ch in range(3):
            u=np.percentile(wp[...,ch][use],qs); r=np.percentile(ref[...,ch][use],qs)
            gain,off=np.polyfit(u,r,1); gain=float(np.clip(gain,0.5,2.0)); off=float(np.clip(off,-80,80)); out[...,ch]=wp[...,ch]*gain+off
    out=np.clip(out,0,255)
    alpha=cv2.GaussianBlur(cov.astype(np.float32),(0,0),14)[...,None]
    res=(out*alpha+ref.astype(np.float32)*(1-alpha)).astype(np.uint8)
    err1=float(np.mean(np.abs(res.astype(np.int16)-ref.astype(np.int16))[use]))
    sh=q.mean(0)-np.float32([W/2,H/2]); sc=float(np.sqrt(area/(W*H)))
    return res,{'inliers':int(inl.sum()),'matches':len(good),'shift':[round(float(sh[0])),round(float(sh[1]))],'scale':round(sc,3),'covered':round(float(cov.mean()),3),'diffBefore':round(err0,1),'diffAfter':round(err1,1)}

def room_frames(S,K):
    """the sampled frames whose room (the pixels most samples show empty) is the take's room. A frame of another picture (a full B-roll
    cutaway, the end card) has no person in it, so all of it would count as room: take 1 (12-11) showed its end card inside his silhouette
    on the gone frames (258d297c). Compared on 1/8-size copies; a frame whose room differs by more than max(18, 3x the median) is left out"""
    if len(S)<4: return S,K
    sm=np.stack([cv2.resize(f,(W//8,H//8),interpolation=cv2.INTER_AREA) for f in S]).astype(np.int16)
    km=np.stack([cv2.resize(k.astype(np.uint8),(W//8,H//8),interpolation=cv2.INTER_NEAREST) for k in K]).astype(bool)
    room=km.mean(0)>0.8
    if room.sum()<50: return S,K
    d=np.abs(sm[:,room]-np.median(sm[:,room],axis=0)).mean(axis=(1,2)); keep=d<=max(18.0,3*float(np.median(d)))
    if keep.sum()<4: return S,K
    if (~keep).any(): print(f'plate: {int((~keep).sum())} of {len(S)} sampled frames show another picture (a cutaway or a card), left out',flush=True)
    return S[keep],K[keep]

def temporal(src,masks,every=0.36):
    # per-pixel median of the sampled frames where the person is clearly not on that pixel; hole = never seen empty
    cap=cv2.VideoCapture(src); fps=cap.get(cv2.CAP_PROP_FPS) or 25; step=max(1,int(round(fps*every))); S=[]; K=[]
    for i in range(len(masks)):
        ok=cap.grab()
        if not ok: break
        if i%step: continue
        ok,bgr=cap.retrieve()
        if bgr.shape[:2]!=(H,W): bgr=cv2.resize(bgr,(W,H))
        m=cv2.dilate(np.asarray(masks[i]),np.ones((9,9),np.uint8))     # keep the soft edge of the person out of the plate
        S.append(bgr); K.append(cv2.resize(m,(W,H))<20)
    S,K=room_frames(np.stack(S),np.stack(K)); need=min(3,len(S))                   # one stray "empty" sample is a mask dropout, not the room
    plate=np.zeros((H,W,3),np.uint8); hole=np.zeros((H,W),np.uint8)
    for y0 in range(0,H,120):
        s=S[:,y0:y0+120].astype(np.float32); k=K[:,y0:y0+120]; h=k.sum(0)<need
        s[~k]=np.nan; s[:,h]=0
        plate[y0:y0+120]=np.nanmedian(s,axis=0).astype(np.uint8); hole[y0:y0+120]=h
    hole=cv2.morphologyEx(hole,cv2.MORPH_CLOSE,np.ones((31,31),np.uint8))   # specks inside the hole are not real room
    return plate,cv2.dilate(hole,np.ones((25,25),np.uint8))

def fill_cv2(plate,hole):
    sp=cv2.inpaint(cv2.resize(plate,(270,480)),cv2.resize(hole,(270,480),interpolation=cv2.INTER_NEAREST),12,cv2.INPAINT_TELEA)
    return cv2.GaussianBlur(cv2.resize(sp,(W,H),interpolation=cv2.INTER_CUBIC),(0,0),3)

def fill_lama(plate,hole):
    # LaMa works on 512x512: give it the square-ish region around the hole (with room around it for context), not the whole frame
    import onnxruntime as ort
    ys,xs=np.where(hole>0); x0,x1,y0,y1=xs.min(),xs.max()+1,ys.min(),ys.max()+1
    side=min(max(W,H),int(max(x1-x0,y1-y0)*1.3)); cw,ch=min(W,side),min(H,side)
    cx0=int(np.clip((x0+x1-cw)//2,0,W-cw)); cy0=int(np.clip((y0+y1-ch)//2,0,H-ch))
    crop=plate[cy0:cy0+ch,cx0:cx0+cw]; hm=hole[cy0:cy0+ch,cx0:cx0+cw]
    img=cv2.cvtColor(cv2.resize(crop,(512,512),interpolation=cv2.INTER_AREA),cv2.COLOR_BGR2RGB).astype(np.float32)/255
    mk=(cv2.resize(hm,(512,512),interpolation=cv2.INTER_NEAREST)>0).astype(np.float32)
    img*=(1-mk[...,None])
    so=ort.SessionOptions(); so.intra_op_num_threads=2
    sess=ort.InferenceSession(LAMA,so,providers=['CPUExecutionProvider'])
    out=sess.run(None,{'image':img.transpose(2,0,1)[None],'mask':mk[None,None]})[0][0].transpose(1,2,0)
    if out.max()<=1.5: out=out*255
    out=cv2.cvtColor(np.clip(out,0,255).astype(np.uint8),cv2.COLOR_RGB2BGR)
    up=cv2.resize(out,(cw,ch),interpolation=cv2.INTER_CUBIC).astype(np.float32)
    # the fill is upscaled, so it is smoother than the footage: add back grain measured from the plate outside the hole
    g=cv2.cvtColor(crop,cv2.COLOR_BGR2GRAY).astype(np.float32); hp=(g-cv2.GaussianBlur(g,(0,0),1.5))[hm==0]
    sd=float(np.median(np.abs(hp))*1.48) if hp.size else 0.0
    up+=cv2.GaussianBlur(np.random.default_rng(7).normal(0,1,(ch,cw)).astype(np.float32),(0,0),0.7)[...,None]*min(sd,6.0)*1.6
    full=plate.copy(); full[cy0:cy0+ch,cx0:cx0+cw]=np.clip(up,0,255).astype(np.uint8); return full

def build(src,masks,work):
    open(os.path.join(work,'plate.src'),'w',encoding='utf-8').write(plate_source(work)+'\n')
    out=os.path.join(work,'plate.png'); u=user_plate(work)
    plate,hole=temporal(src,masks); how='temporal only'
    if hole.any():
        fill=None
        if os.path.exists(LAMA):
            try: fill=fill_lama(plate,hole); how='temporal + LaMa'
            except Exception as e: print('plate: LaMa failed, using cv2 inpaint:',e,flush=True)
        if fill is None: fill=fill_cv2(plate,hole); how='temporal + cv2 inpaint (no LaMa model)'
        a=cv2.GaussianBlur(hole.astype(np.float32),(0,0),6)[...,None]
        plate=(plate*(1-a)+fill*a).astype(np.uint8)
    cv2.imwrite(os.path.join(work,'plate-hole.png'),hole*255)
    if u is not None:
        res,rep=align_plate(u,plate,hole)
        if res is not None:
            cv2.imwrite(out,res); cv2.imwrite(os.path.join(work,'plate-user-aligned.png'),res)
            import json; json.dump(rep,open(os.path.join(work,'plate-align.json'),'w',encoding='utf-8'))
            print('plate: the supplied empty-room picture, lined up with the take',rep,flush=True); return
        print('plate: the supplied empty-room picture could not be lined up with the take ('+str(rep)+'), using it as it is',flush=True)
        cv2.imwrite(out,u); return
    cv2.imwrite(out,plate)
    print('plate:',how,'hole frac',round(float(hole.mean()),3),flush=True)

if __name__=='__main__':
    build(sys.argv[1],np.load(os.path.join(sys.argv[2],'masks.npy'),mmap_mode='r'),sys.argv[2])
