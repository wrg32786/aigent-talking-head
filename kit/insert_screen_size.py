"""Measure the foreground in the encoded insert by matching source detail.
In: source and rendered clip, start times, duration and normalized subject box.
Out: median visible subject height as a fraction of the output, or null.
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


def fraction(src, dst, box):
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
    if corners[:,0].max() < 0 or corners[:,0].min() >= dst.shape[1]:
        return 0.
    y = np.clip(corners[:,1], 0, dst.shape[0])
    return float(np.ptp(y)/dst.shape[0])


def measure(source, video, start, at, duration, box):
    src, dst = cv2.VideoCapture(source), cv2.VideoCapture(video)
    values = []
    try:
        for offset in [.25*duration,.5*duration,.75*duration]:
            a, b = sample(src,start+offset), sample(dst,at+offset)
            if a is not None and b is not None:
                value = fraction(a,b,box)
                if value is not None:
                    values.append(value)
    finally:
        src.release()
        dst.release()
    return float(np.median(values)) if values else None


if __name__ == '__main__':
    print(json.dumps(measure(*sys.argv[1:3], *map(float,sys.argv[3:6]), json.loads(sys.argv[6]))))
