"""Find hand-sized regions matching the presenter's skin below or beside the face.
In: an analysis frame, its face detection and the output coordinate scale.
Out: up to two hand rectangles in output pixels.
"""
import cv2
import numpy as np


def hands(frame, face, scale):
    if face is None:
        return []
    x,y,w,h = map(int,face[:4])
    if min(w,h)<8:
        return []
    chroma=cv2.cvtColor(frame,cv2.COLOR_BGR2YCrCb)
    cheek=chroma[max(0,y+h//2):y+3*h//4,max(0,x+w//4):x+3*w//4,1:]
    if not cheek.size:
        return []
    delta=chroma[:,:,1:].astype(float)-np.median(cheek,axis=(0,1))
    mask=np.uint8((np.linalg.norm(delta,axis=2)<16) & (chroma[:,:,0]>18))
    mask[:max(0,y+h//4)]=0
    mask[max(0,y-h//3):y+int(h*1.3),max(0,x-w//5):x+int(w*1.2)]=0
    mask[:,:max(0,x-3*w)]=0
    mask[:,x+4*w:]=0
    mask=cv2.morphologyEx(mask,cv2.MORPH_OPEN,np.ones((3,3),np.uint8))
    _,_,stats,_=cv2.connectedComponentsWithStats(mask)
    candidates=[]
    for left,top,bw,bh,area in stats[1:]:
        if .035*w*h < area < 2*w*h and .12*w<bw<2*w and .18*h<bh<3*h:
            candidates.append((area,[float(v*scale) for v in (left,top,left+bw,top+bh)]))
    return [box for _,box in sorted(candidates,reverse=True)[:2]]


def relative(box, face):
    return [(v-face[i%2])/max(1,face[i%2+2]-face[i%2]) for i,v in enumerate(box)]
