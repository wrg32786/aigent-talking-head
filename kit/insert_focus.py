"""Find an independently moving subject and a stable source window around it.
In: native landscape footage, selected source time and duration.
Out: a motion-supported box spanning the interval, source detail and caption room.
"""
import cv2
import numpy as np


def moving_points(gray, other, points):
    """Track real features in both directions and remove the camera's motion."""
    opts = dict(winSize=(19,19), maxLevel=3)
    target, status, error = cv2.calcOpticalFlowPyrLK(gray, other, points, None, **opts)
    if target is None or status is None or error is None:
        return []
    back, found, _ = cv2.calcOpticalFlowPyrLK(other, gray, target, None, **opts)
    if back is None or found is None:
        return []
    keep = ((status.ravel()>0) & (found.ravel()>0) & (error.ravel()<18) &
            (np.linalg.norm(back-points,axis=2).ravel()<1.2))
    a,b = points[keep],target[keep]
    if len(a)<16:
        return []
    camera,_ = cv2.estimateAffinePartial2D(a,b,ransacReprojThreshold=1.)
    if camera is None:
        return []
    residual = np.linalg.norm(b-cv2.transform(a,camera),axis=2).ravel()
    keep = residual>max(1.2,np.percentile(residual,65)*1.6)
    if keep.sum()<8:
        return []
    _, same = cv2.estimateAffinePartial2D(a[keep],b[keep],ransacReprojThreshold=2.)
    return a[keep][same.ravel()>0,0] if same is not None else []


def footprint(read,t):
    image=read(t)
    if image is None:
        return None
    h,w=image.shape[:2]
    gray=cv2.cvtColor(image,cv2.COLOR_BGR2GRAY)
    points=cv2.goodFeaturesToTrack(gray,900,.002,3)
    if points is None:
        return None
    tracks=[]
    for dt in (-.65,-.2,.2,.65):
        other=read(t+dt)
        if other is not None:
            tracks.extend(moving_points(gray,cv2.cvtColor(other,cv2.COLOR_BGR2GRAY),points))
    if len(tracks)<16:
        return None
    xy=np.clip(np.int32(np.round(tracks)),[0,0],[w-1,h-1])
    counts=np.zeros((h,w),np.float32)
    np.add.at(counts,(xy[:,1],xy[:,0]),1)
    density=cv2.GaussianBlur(counts,(0,0),8)
    n,labels,_,_=cv2.connectedComponentsWithStats(np.uint8(density>density.max()*.035))
    if n<2:
        return None
    label=max(range(1,n),key=lambda i:counts[labels==i].sum())
    xy=xy[labels[xy[:,1],xy[:,0]]==label]
    lo,hi=np.percentile(xy,[.5,99.5],axis=0)/[w,h]
    if np.prod(hi-lo)<.02:
        return None
    return np.r_[lo,hi]


def window(read,start,duration):
    times=[start+duration*k for k in (.02,.5,.96)]
    boxes=[b for t in times if (b:=footprint(read,t)) is not None]
    if len(boxes)<2:
        return None
    # Never centre a crop on a background feature that appeared for one sample.
    mid=np.median(boxes,axis=0)
    boxes=[b for b in boxes if np.all(b[:2]<mid[2:]) and np.all(b[2:]>mid[:2])]
    if len(boxes)<2:
        return None
    box=np.r_[np.min(boxes,axis=0)[:2],np.max(boxes,axis=0)[2:]]
    pad=np.maximum([.016,.035],(box[2:]-box[:2])*.065)
    box=np.clip(box+np.r_[-pad,pad],0,1)
    # The focal plane has to retain detail at phone viewing size. Measure on
    # the subject, not the roofline, grass or edges elsewhere in the source.
    grids=[];detail=[]
    for t in times:
        frame=read(t)
        if frame is None:
            continue
        gray=cv2.cvtColor(frame,cv2.COLOR_BGR2GRAY)
        h,w=gray.shape
        l,top,r,b=np.int32(box*np.array([w,h,w,h]))
        lap=cv2.Laplacian(gray,cv2.CV_32F)
        if top>=b or l>=r:
            return None
        detail.append(float(lap[top:b,l:r].var()))
        grids.append(cv2.resize(np.abs(lap),(16,12),interpolation=cv2.INTER_AREA))
    if not detail:
        return None
    # Features track the textured core. Allow for attached low-contrast detail
    # (for example the ends of thin branches) beyond the last tracked corner.
    guard=np.maximum([.035,.055], (box[2:]-box[:2])*[.45,.32])
    bounds=box+np.r_[-guard,guard]
    return dict(box=box.tolist(),guard=bounds.tolist(),subject=((box[:2]+box[2:])/2).tolist(),
                focusDetail=round(min(detail),2),quiet=np.round(np.max(grids,axis=0),1).tolist())


def select(capture,start,duration,file):
    fps=capture.get(cv2.CAP_PROP_FPS)
    if fps<=0:
        return {}
    seconds=capture.get(cv2.CAP_PROP_FRAME_COUNT)/fps
    w,h=capture.get(cv2.CAP_PROP_FRAME_WIDTH),capture.get(cv2.CAP_PROP_FRAME_HEIGHT)
    if not w>h or duration<=0 or h<=0:
        return {}
    cache={}
    def read(t):
        n=round(t*fps)
        if n not in cache:
            if n<0 or n>=round(seconds*fps):
                return None
            capture.set(cv2.CAP_PROP_POS_FRAMES,n)
            ok,image=capture.read()
            cache[n]=cv2.resize(image,(400,round(400*h/w)),interpolation=cv2.INTER_AREA) if ok else None
        return cache[n]
    # Nearby windows overlap the chosen action. Do not jump to a different shot
    # to improve the crop. Asset ranking can try a closer source if none fits.
    from insert_moment import candidates
    best=None
    local=[start+k*min(duration,1.) for k in (.45,-.45,.85,-.85,.25,-.25)]
    probes=[start,*local]
    for i,at in enumerate(probes):
        if i==len(local) and not (best and best[0][0]):
            probes.extend(candidates(file,start,duration,seconds))
        if i:
            at=round(max(0,min(seconds-duration,at))*fps)/fps
        if at<0 or at+duration>seconds+.001:
            continue
        if i:
            # Reject scene changes even when the sound continues over the cut.
            def histogram(t):
                im=read(t+duration/2)
                if im is None:
                    return None
                hsv=cv2.cvtColor(im,cv2.COLOR_BGR2HSV)
                hist=cv2.calcHist([hsv],[0,1],None,[18,8],[0,180,0,256])
                return cv2.normalize(hist,None,1,0,cv2.NORM_L1)
            a,b=histogram(start),histogram(at)
            if a is None or b is None or cv2.compareHist(a,b,cv2.HISTCMP_BHATTACHARYYA)>.48:
                continue
        candidate=window(read,at,duration)
        if not candidate:
            continue
        x,y,r,b=candidate['guard']
        margin=min(x,1-r,y,1-b)
        scale=min(3. if candidate["focusDetail"]>=32 else 1.6, 1920/h,
                  1080*.97/((r-x)*w),1920*.97/((b-y)*h))
        size=(candidate["box"][3]-candidate["box"][1])*h*scale/1920
        fill=min(1,h*scale/1920)
        score=(margin>=.005 and size>=.35 and fill>=.75, margin>=.005, min(0,margin), min(size,.68)+min(fill,.95)*.7, -abs(at-start))
        if best is None or score>best[0]:
            best=score,dict(candidate,sourceIn=at)
        if score[0]:
            break
    return best[1] if best else {}
