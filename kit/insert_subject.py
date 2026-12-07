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


def center(file, start, duration):
    capture = cv2.VideoCapture(file)
    faces, motion, subjects = [], [], []
    previous = detector = None
    try:
        for share in (.1, .35, .6, .85):
            capture.set(cv2.CAP_PROP_POS_MSEC, 1000 * (start + share * duration))
            ok, source = capture.read()
            if not ok:
                continue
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
                faces.append([(left+right)/2/size[0], (bottom+crown)/2/size[1]])
            gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
            detail = salience(frame, gray)
            weight = np.maximum(0, detail-np.percentile(detail, 85))
            if weight.sum() > 0:
                y,x=np.indices(gray.shape)
                subjects.append([(weight*x).sum()/weight.sum()/size[0], (weight*y).sum()/weight.sum()/size[1]])
            if previous is not None:
                flow = cv2.calcOpticalFlowFarneback(previous, gray, None, .5, 3, 19, 3, 5, 1.2, 0)
                residual = np.linalg.norm(flow-np.median(flow,axis=(0,1)),axis=2)
                weight = np.maximum(0, residual-max(.6, np.percentile(residual,85)))
                if weight.sum() > 1:
                    y,x=np.indices(gray.shape)
                    motion.append([(weight*x).sum()/weight.sum()/size[0], (weight*y).sum()/weight.sum()/size[1]])
            previous=gray
    finally:
        capture.release()
    subjects = faces or motion or subjects
    return np.median(subjects,axis=0).tolist() if subjects else None


if __name__ == '__main__':
    print(json.dumps(center(sys.argv[1], float(sys.argv[2]), float(sys.argv[3]))))
