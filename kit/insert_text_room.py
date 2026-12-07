"""Find room for a restarted title on a full-frame insert.
In: source file, in point and duration, center-cropped as in assemble.cjs.
Out: a normalized rectangle in the quietest part clear of the detected subject.
"""
import json
import sys

import cv2
import numpy as np
from facezone import YUNET, pick, zone_of


def salience(frame, gray):
    """Foreground detail and local colour contrast used for both framing and text placement."""
    edges = cv2.Canny(gray, 35, 90)
    # Thin foreground details matter as much as solid edges.
    cost = cv2.dilate(edges, np.ones((5,5), np.uint8)).astype(float)
    # A smooth subject can have fewer edges than its background. Penalize
    # colors that stand out from both the scene and their local surround.
    lab = cv2.cvtColor(frame, cv2.COLOR_BGR2LAB).astype(float)
    smooth = cv2.GaussianBlur(lab, (0, 0), 4)
    chroma = np.linalg.norm(smooth[:, :, 1:] - np.median(lab[:, :, 1:], axis=(0, 1)), axis=2)
    surround = np.linalg.norm(smooth - cv2.GaussianBlur(smooth, (0, 0), 32), axis=2)
    cost += 20 * (chroma + .22 * surround)
    return cost


def room(file, start, duration, native=None):
    width, height = 216, 384
    cap = cv2.VideoCapture(file)
    try:
        det = cv2.FaceDetectorYN.create(YUNET, "", (width, height), .6, .3, 20)
    except (cv2.error, AttributeError):
        det = None
    costs = []
    previous = None
    for offset in (.1, .5, .9):
        cap.set(cv2.CAP_PROP_POS_MSEC, 1000 * (start + duration * offset))
        ok, image = cap.read()
        if not ok:
            image = cv2.imread(file) if cap.get(cv2.CAP_PROP_FRAME_COUNT) <= 1 else None
        if image is None:
            continue
        h, w = image.shape[:2]
        k = min(w / width, h / height)
        cx, cy = (native or {}).get("subject", [.5,.5])
        x = round(np.clip(w*cx-width*k/2,0,max(0,w-width*k)))
        y = round(np.clip(h*cy-height*k/2,0,max(0,h-height*k)))
        frame = cv2.resize(image[y:y+round(height*k), x:x+round(width*k)], (width,height))
        if native and max(1080/w,1920/h)>1.6:
            frame = cv2.GaussianBlur(frame,(0,0),8)
            scale = min(width/w,height/h,1.6*width/1080)
            fw,fh=max(1,round(w*scale)),max(1,round(h*scale))
            dx,dy=(width-fw)//2,(height-fh)//2
            frame[dy:dy+fh,dx:dx+fw] = cv2.resize(image,(fw,fh))
        gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
        cost = salience(frame, gray)
        if previous is not None:
            flow = cv2.calcOpticalFlowFarneback(previous, gray, None, .5, 3, 19, 3, 5, 1.2, 0)
            background = np.median(flow.reshape(-1, 2), axis=0)
            motion = np.linalg.norm(flow - background, axis=2)
            cost += 150 * np.minimum(motion, 10)
        previous = gray
        face = pick(det.detect(frame)[1], None) if det is not None else None
        if face is not None:
            left, _, right, bottom, crown = zone_of(face, s=1)
            cost[int(crown):int(bottom)+1, int(left):int(right)+1] += 10000
        # A calm patch inside a large moving subject is still part of it.
        # Prefer the opposite side from the concentration of visual detail.
        yy, xx = np.indices(cost.shape)
        weight = np.maximum(cost - np.percentile(cost, 75), 0)
        if weight.sum():
            cx, cy = (weight * xx).sum()/weight.sum(), (weight * yy).sum()/weight.sum()
            cost += 900 * np.exp(-.5 * (((xx-cx)/(.27*width))**2 + ((yy-cy)/(.37*height))**2))
        costs.append(cv2.integral(cost))
    cap.release()
    if not costs:
        return None
    # Leave space along the edges for the posting app. Prefer one patch that
    # stays quiet across all sampled frames, including the subject's motion.
    bw, bh = 80, 54
    candidates = []
    for y in range(56, 292-bh+1, 6):
        for x in range(16, 184-bw+1, 6):
            score = max(m[y+bh,x+bw]-m[y,x+bw]-m[y+bh,x]+m[y,x] for m in costs)
            candidates.append((score, x, y))
    _, x, y = min(candidates)
    return [x/width, y/height, bw/width, bh/height]


if __name__ == "__main__":
    print(json.dumps(room(sys.argv[1], float(sys.argv[2]), float(sys.argv[3]),json.loads(sys.argv[4]) if len(sys.argv)>4 else None)))
