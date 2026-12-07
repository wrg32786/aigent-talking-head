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


def projection(src, dst, box, guard=None):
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
    return {"guard": [*(bounds.min(axis=0)/[w,h]), *(bounds.max(axis=0)/[w,h])],
            "height": float(max(0,min(1,bottom)-max(0,top))) if left<1 and right>0 else 0.,
            "box": [left,top,right,bottom], "cover": float(1-np.prod(panel[1]-panel[0]))}


def fraction(src, dst, box):
    result = projection(src, dst, box)
    return result["height"] if result else None


def measure(source, video, start, at, duration, box, details=False, guard=None):
    src, dst = cv2.VideoCapture(source), cv2.VideoCapture(video)
    values = []
    try:
        for offset in np.linspace(0, max(0,duration-1/24), 5):
            a, b = sample(src,start+offset), sample(dst,at+offset)
            if a is not None and b is not None:
                value = projection(a,b,box,guard)
                if value is not None:
                    values.append(value)
    finally:
        src.release()
        dst.release()
    return values if details else float(np.median([v["height"] for v in values])) if values else None


if __name__ == '__main__':
    print(json.dumps(measure(*sys.argv[1:3], *map(float,sys.argv[3:6]), json.loads(sys.argv[6]), "--details" in sys.argv[7:],
                             json.loads(sys.argv[8]) if len(sys.argv)>8 else None)))
