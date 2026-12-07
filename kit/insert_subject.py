"""Locate the subject before cropping a landscape insert.
In: native clip and the interval being used.
Out: median face centre, or foreground motion centre for a non-human subject.
"""
import json
import sys

import cv2
import numpy as np
from facezone import YUNET, pick, zone_of
from insert_text_room import salience
from insert_focus import select


def component(weight):
    h, w = weight.shape
    mask = np.uint8(weight > max(.01, weight.max()*.08))
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8))
    n, labels, stats, _ = cv2.connectedComponentsWithStats(mask)
    if n < 2:
        return None
    label = max(range(1,n), key=lambda i: weight[labels == i].sum())
    x, y, bw, bh, area = stats[label]
    if area < 12 or area > .75*w*h:
        return None
    return [x/w, y/h, (x+bw)/w, (y+bh)/h]


def center(file, start, duration, vertical=False):
    capture = cv2.VideoCapture(file)
    faces, motion, subjects = [], [], []
    edges = []
    previous = detector = None
    try:
        if vertical:
            from vertical_subject import track
            return track(capture, start, duration)
        for share in (.1,.35,.6,.85):
            capture.set(cv2.CAP_PROP_POS_MSEC, 1000 * (start + share * duration))
            ok, source = capture.read()
            if not ok:
                continue
            last = source
            h, w = source.shape[:2]
            size = (320, max(32, round(320*h/w)))
            frame = cv2.resize(source, size)
            if detector is None:
                try:
                    detector = cv2.FaceDetectorYN.create(YUNET, "", size, .65, .3, 20)
                except (cv2.error, AttributeError):
                    detector = False
            face = pick(detector.detect(frame)[1], None) if detector else None
            if face is not None:
                left, _, right, bottom, crown = zone_of(face, s=1)
                faces.append([left/size[0], crown/size[1], right/size[0], bottom/size[1]])
            gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
            strip = max(2, round(gray.shape[0]*.075))
            edges.append([cv2.Laplacian(edge, cv2.CV_32F).var()
                          for edge in (gray[:strip], gray[-strip:])])
            detail = salience(frame, gray)
            weight = np.maximum(0, detail-np.percentile(detail, 85))
            box = component(weight)
            if box:
                subjects.append(box)
            if previous is not None:
                flow = cv2.calcOpticalFlowFarneback(previous, gray, None, .5, 3, 19, 3, 5, 1.2, 0)
                residual = np.linalg.norm(flow-np.median(flow,axis=(0,1)),axis=2)
                weight = np.maximum(0, residual-max(.6, np.percentile(residual,85)))
                if weight.sum() > 1:
                    box = component(weight)
                    if box:
                        motion.append(box)
            previous=gray
    finally:
        capture.release()
    measured = {"edges": dict(zip(("top","bottom"), map(float, np.median(edges,axis=0))))} if edges else {}
    subjects = faces or motion or subjects
    if not subjects:
        return measured
    box = np.clip(np.median(subjects,axis=0), 0, 1)
    if motion and not faces:
        # Moving extremities at different heights belong to the same vertical subject
        # when their horizontal intervals overlap across samples.
        related = [b for b in motion if b[0] < box[2] and b[2] > box[0]]
        if related:
            box = np.r_[np.min(related,axis=0)[:2],np.max(related,axis=0)[2:]]
    x,y,r,b = box
    # A turning head can be the only moving part. Segment its attached, still foreground.
    if motion and not faces:
        mask = np.full(gray.shape, cv2.GC_BGD, np.uint8)
        cx, cy = (x+r)/2, (y+b)/2
        dx, dy = max(.20,(r-x)*1.8), max(.52,(b-y)*2)
        def region(x0,y0,x1,y1):
            return np.s_[max(0,int(y0*size[1])):min(size[1],int(np.ceil(y1*size[1]))),
                         max(0,int(x0*size[0])):min(size[0],int(np.ceil(x1*size[0])))]
        mask[region(cx-dx,cy-dy,cx+dx,cy+dy)] = cv2.GC_PR_FGD
        mask[region((x+cx)/2,(y+cy)/2,(r+cx)/2,(b+cy)/2)] = cv2.GC_FGD
        if (mask==cv2.GC_BGD).any() and (mask==cv2.GC_FGD).any():
            cv2.grabCut(frame,mask,None,np.zeros((1,65)),np.zeros((1,65)),4,cv2.GC_INIT_WITH_MASK)
            _, labels, stats, _ = cv2.connectedComponentsWithStats(mask%2)
            label = labels[min(size[1]-1,int(cy*size[1])),min(size[0]-1,int(cx*size[0]))]
            if label:
                sx,sy,sw,sh,_ = stats[label]
                x,y,r,b = min(x,sx/size[0]),min(y,sy/size[1]),max(r,(sx+sw)/size[0]),max(b,(sy+sh)/size[1])
                box = [x,y,r,b]
    crop = last[int(y*h):int(np.ceil(b*h)),int(x*w):int(np.ceil(r*w))]
    if not crop.size:
        return measured
    sample = cv2.resize(cv2.cvtColor(crop,cv2.COLOR_BGR2GRAY),None,fx=1.9,fy=1.9)
    return {**measured,**({"face":True} if faces else {}),"box":list(box),"subject":[(x+r)/2,(y+b)/2],
            "sharpness":round(cv2.Laplacian(sample,cv2.CV_64F).var(),2)}


if __name__ == '__main__':
    cv2.setNumThreads(1)
    file,start,duration=sys.argv[1],float(sys.argv[2]),float(sys.argv[3])
    result=center(file,start,duration,"--vertical" in sys.argv)
    if "--portrait" in sys.argv and not result.get("face"):
        cap=cv2.VideoCapture(file)
        try:
            result.update(select(cap,start,duration,file))
        finally:
            cap.release()
    print(json.dumps(result))
