"""Measure changes of view between neighboring frames of the delivered reel.
In: consecutive decoded BGR frames at the export frame rate.
Out: true for a cut to another scale or scene supported across the picture.
"""
import cv2
import numpy as np


class Observer:
    def __init__(self):
        self.previous = None
        self.features = cv2.ORB_create(nfeatures=900, edgeThreshold=9, fastThreshold=9)
        self.matcher = cv2.BFMatcher(cv2.NORM_HAMMING)

    def frame(self, picture):
        gray = cv2.cvtColor(cv2.resize(picture, (216, 384), interpolation=cv2.INTER_AREA),
                             cv2.COLOR_BGR2GRAY)
        prev, self.previous = self.previous, gray
        if prev is None:
            return False
        cells = cv2.absdiff(prev, gray).reshape(6, 64, 6, 36).mean(axis=(1, 3))
        if np.median(cells) < 3.5:
            return False
        a, da = self.features.detectAndCompute(prev, None)
        b, db = self.features.detectAndCompute(gray, None)
        if da is None or db is None or len(db) < 2:
            return False
        pairs = [m for m, n in self.matcher.knnMatch(da, db, k=2) if m.distance < .76*n.distance]
        if len(pairs) >= 6:
            src = np.float32([a[m.queryIdx].pt for m in pairs])
            dst = np.float32([b[m.trainIdx].pt for m in pairs])
            matrix, keep = cv2.estimateAffinePartial2D(src, dst, ransacReprojThreshold=2)
            if matrix is not None:
                pts = src[keep.ravel() == 1]
                if len(pts) >= 8 and np.ptp(pts[:, 0]) > 45 and np.ptp(pts[:, 1]) > 65:
                    scale = np.hypot(matrix[0, 0], matrix[1, 0])
                    return bool(scale > 1.17 or scale < 1/1.17)
        # A different scene has no matching background, even well below the titles.
        return bool(np.median(cells) > 17 and np.median(cells[3:]) > 14)
