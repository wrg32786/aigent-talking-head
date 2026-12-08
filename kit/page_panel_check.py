"""Detect a caption backing on the captured page in a split.
In: decoded frame, canvas-space panel bounds and original card file.
Out: whether a soft patch covers the clean page background.
"""
from functools import lru_cache

import cv2
import numpy as np


@lru_cache(maxsize=8)
def _card(file, size):
    ref = cv2.imread(file)
    return cv2.resize(ref, size, interpolation=cv2.INTER_AREA) if ref is not None else None


def smear(panel, file):
    """Compare flat areas to the approved crop. Ignore glyphs, photo detail,
    the rim and the presenter's breakout at the seam. A scrim has a broad
    changed interior and a softer transition back to the local background."""
    w = 256
    h = max(1, round(w * panel.shape[0] / panel.shape[1]))
    ref = _card(file, (w, h))
    if ref is None or h < 16:
        return False
    actual = cv2.resize(panel, (w, h), interpolation=cv2.INTER_AREA)
    kernel = np.ones((7, 7), np.uint8)
    flat = (cv2.dilate(ref, kernel) - cv2.erode(ref, kernel)).max(axis=2) < 14
    flat[:4] = flat[round(.87 * h):] = False
    flat[:, :4] = flat[:, -4:] = False
    if flat.sum() < .08 * w * h:
        return False
    # Subtract the common change of exposure between the source and export.
    delta = actual.astype(np.int16) - ref.astype(np.int16)
    diff = np.max(np.abs(delta - np.median(delta[flat], axis=0)), axis=2)
    diff = cv2.medianBlur(diff.astype(np.float32), 5)
    core = (flat & (diff > 30)).astype(np.uint8)
    _, labels, stats, _ = cv2.connectedComponentsWithStats(core)
    for i, (x, y, bw, bh, area) in enumerate(stats[1:], 1):
        if bw < .12 * w or bh < .035 * h or area < max(.007 * w * h, .50 * bw * bh):
            continue
        # The feather can cross text that the flat-area mask excludes.
        radius = max(3, round(.05 * min(w, h)))
        surround = np.ones((2 * radius + 1, 2 * radius + 1), np.uint8)
        rim = (cv2.dilate((labels == i).astype(np.uint8), surround) != 0) & flat & (core == 0)
        if (rim & (diff > 7)).sum() > .8 * (bw + bh):
            return True
    return False


def measure(im, panel, card):
    h, w = im.shape[:2]
    x, y, xx, yy = np.rint(np.array(panel) * ([w / 1080, h / 1920] * 2)).astype(int)
    p = im[max(0, y):yy, max(0, x):xx]
    return bool(p.size and smear(p, card))
