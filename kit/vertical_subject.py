"""Track a key region throughout a vertical insert, including the opening frame.
In: source video capture, selected start time and duration.
Out: per-sample key boxes, a stable crop envelope and worst-case caption texture.
"""
import cv2
import numpy as np
from insert_focus import footprint
from facezone import YUNET, pick, zone_of


def track(cap, start, duration):
    fps = cap.get(cv2.CAP_PROP_FPS) or 24
    last = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))-1
    frames = {}
    def read(t):
        n = round(t*fps)
        if n<0 or n>last:
            return None
        if n not in frames:
            cap.set(cv2.CAP_PROP_POS_FRAMES,n)
            ok, frame = cap.read()
            if not ok:
                return None
            h,w = frame.shape[:2]
            frames[n] = cv2.resize(frame,(round(384*w/h),384),interpolation=cv2.INTER_AREA)
        return frames[n]

    boxes, grids = [], []
    detector = None
    for t in np.linspace(start, start+max(0,duration-1/24),5):
        frame = read(t)
        if frame is None:
            boxes.append(None)
            continue
        h,w = frame.shape[:2]
        gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
        lap = np.abs(cv2.Laplacian(gray, cv2.CV_32F))
        grids.append(cv2.resize(lap, (16,20), interpolation=cv2.INTER_AREA))
        if detector is None:
            try:
                detector = cv2.FaceDetectorYN.create(YUNET,"",(w,h),.7,.3,20)
            except (cv2.error,AttributeError):
                detector = False
        face = pick(detector.detect(frame)[1],None) if detector else None
        if face is not None:
            l,_,r,b,crown = zone_of(face,s=1)
            box = np.array([l/w,crown/h,r/w,b/h])
        else:
            box = footprint(read,t)
        if box is not None:
            # Include untextured features attached to the moving core.
            pad = np.maximum([.035,.035] if face is not None else [.12,.17],
                             (box[2:]-box[:2]) * [.18,.28])
            box = np.clip(box + np.r_[-pad,pad], 0, 1)
        boxes.append(None if box is None else box.tolist())
    if not grids:
        return {}
    result = dict(keyBoxes=boxes, quiet=np.round(np.max(grids, axis=0),1).tolist())
    good = [box for box in boxes if box is not None]
    if good:
        union = np.r_[np.min(good,axis=0)[:2], np.max(good,axis=0)[2:]]
        result.update(box=union.tolist(), subject=((union[:2]+union[2:])/2).tolist(),
                      guard=union.tolist() if len(good)==5 else [0,0,1,1])
    return result
