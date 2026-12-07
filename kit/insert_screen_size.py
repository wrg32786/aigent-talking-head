"""Measure the foreground in the encoded insert by matching source detail.
In: source and rendered clip, start times, duration and normalized subject box.
Out: per-frame subject height, projected bounds and blurred cover, or median height.
"""
import json
import sys

import cv2
import numpy as np


def sample(capture, time, longest=960):
    capture.set(cv2.CAP_PROP_POS_MSEC, time * 1000)
    ok, image = capture.read()
    if not ok:
        return None
    h, w = image.shape[:2]
    scale = min(1, longest/max(w, h))
    return cv2.resize(cv2.cvtColor(image, cv2.COLOR_BGR2GRAY),
                      (round(w*scale), round(h*scale)), interpolation=cv2.INTER_AREA)


def edge_cover(src, dst, transform):
    """Find a blurred outer band even when the extrapolated source spans the frame."""
    h,w = dst.shape
    source = cv2.warpAffine(src, transform,(w,h),borderMode=cv2.BORDER_REPLICATE)
    def detail(im):
        f = im.astype(np.float32)
        return f-cv2.GaussianBlur(f,(0,0),1.6)
    a,b = detail(source),detail(dst)
    def blurred(x,y):
        # A sharp transcode keeps local detail even when the grade shifts.
        rms = np.mean(x*x)
        return rms>2 and np.mean(y*y)<.18*rms and np.mean(x*y)<.32*rms
    def extent(x,y):
        strips = np.array_split(np.arange(len(x)),48)
        flags = [blurred(x[idx],y[idx]) for idx in strips]
        count = 0
        for flag in flags:
            if not flag: break
            count += 1
        for flag in reversed(flags[count:]):
            if not flag: break
            count += 1
        return count/len(flags)
    return 1-(1-extent(a,b))*(1-extent(a.T,b.T))


def projection(src, dst, box, guard=None, vertical=False):
    sift = cv2.SIFT_create(1500)
    source, a = sift.detectAndCompute(src, None)
    encoded, b = sift.detectAndCompute(dst, None)
    if a is None or b is None or len(b) < 2:
        return None
    pairs = [m for m, n in cv2.BFMatcher().knnMatch(a, b, k=2) if m.distance < .75*n.distance]
    if len(pairs) < 6:
        return None
    transform, good = cv2.estimateAffinePartial2D(
        np.float32([source[m.queryIdx].pt for m in pairs]),
        np.float32([encoded[m.trainIdx].pt for m in pairs]), ransacReprojThreshold=2)
    if transform is None or good.sum() < 6:
        return None
    x0,y0,x1,y1 = np.asarray(box)*np.tile(src.shape[1::-1],2)
    corners = cv2.transform(np.float32([[[x0,y0],[x1,y0],[x0,y1],[x1,y1]]]), transform)[0]
    h,w = dst.shape[:2]
    left,top = corners.min(axis=0) / [w,h]
    right,bottom = corners.max(axis=0) / [w,h]
    full = np.float32([[[0,0],[src.shape[1],src.shape[0]]]])
    panel = np.clip(cv2.transform(full, transform)[0] / [w,h], 0, 1)
    bounds = corners
    if guard is not None:
        l,t,r,b = np.asarray(guard)*np.tile(src.shape[1::-1],2)
        bounds = cv2.transform(np.float32([[[l,t],[l,b],[r,t],[r,b]]]), transform)[0]
    area = float(1-np.prod(panel[1]-panel[0]))
    if vertical:
        # Subpixel registration noise at the source boundary is not a cover.
        area = max(edge_cover(src,dst,transform),area if area>2/min(h,w) else 0)
    return {"matches":int(good.sum()), "guard": [*(bounds.min(axis=0)/[w,h]), *(bounds.max(axis=0)/[w,h])],
            "height": float(max(0,min(1,bottom)-max(0,top))) if left<1 and right>0 else 0.,
            "box": [left,top,right,bottom], "cover": area}


def fraction(src, dst, box):
    result = projection(src, dst, box)
    return result["height"] if result else None


def measure(source, video, start, at, duration, box, details=False, guard=None, keys=None):
    src, dst = cv2.VideoCapture(source), cv2.VideoCapture(video)
    values = []
    try:
        for i,offset in enumerate(np.linspace(0, max(0,duration-1/24), 5)):
            output_offset = round(offset*24)/24
            b = sample(dst,at+output_offset)
            if b is None:
                continue
            key = keys[i] if keys and i<len(keys) else None
            # fps conversion samples on the output clock. Check adjacent source
            # frames so a one-frame camera move cannot be mistaken for a crop.
            dt = 1/(src.get(cv2.CAP_PROP_FPS) or 24)
            matches = []
            for delta in ([0,-dt,dt] if keys else [0]):
                a = sample(src,max(start,start+output_offset+delta))
                if a is not None:
                    value = projection(a,b,box,key if key is not None else guard,keys is not None)
                    if value is not None:
                        matches.append(value)
            if matches:
                value = max(matches,key=lambda v:v['matches'])
                if key is not None:
                    value["key"] = value["guard"]
                values.append(value)
    finally:
        src.release()
        dst.release()
    return values if details else float(np.median([v["height"] for v in values])) if values else None


if __name__ == '__main__':
    cv2.setNumThreads(1)
    print(json.dumps(measure(*sys.argv[1:3], *map(float,sys.argv[3:6]), json.loads(sys.argv[6]), "--details" in sys.argv[7:],
                             json.loads(sys.argv[8]) if len(sys.argv)>8 else None, json.loads(sys.argv[9]) if len(sys.argv)>9 else None)))
