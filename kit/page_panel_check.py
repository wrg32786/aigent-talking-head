"""Measure the empty bands and text size on a decoded split-page frame.
In: the frame and page/optional heading bounds in 1080 × 1920 canvas pixels.
Out: the largest consecutive empty band as a panel fraction and an estimated capital height in reel pixels.
"""
import cv2
import numpy as np


def cap_height(gray):
    # Opposite-contrast edges of a character close into a component on either
    # a light or dark page. Require several characters on the same baseline so
    # a page border, icon or the presenter's hair cannot count as the title.
    edges = cv2.Canny(gray, 45, 120)
    _, _, stats, _ = cv2.connectedComponentsWithStats(edges)
    glyphs = [(y + h, h) for x, y, w, h, n in stats[1:]
              if 3 <= h <= gray.shape[0] and .08 * h <= w <= 1.7 * h and n >= h]
    lines = []
    for baseline, h in glyphs:
        nearby = [hh for b, hh in glyphs if abs(b - baseline) <= max(2, .14 * h) and .6 * h <= hh <= 1.3 * h]
        if len(nearby) >= 3:
            lines.append(np.percentile(nearby, 85))
    return max(lines, default=None)


def measure(im, panel, title=None):
    h, w = im.shape[:2]

    def window(bounds):
        x, y, xx, yy = np.rint(np.array(bounds) * ([w / 1080, h / 1920] * 2)).astype(int)
        return im[max(0, y):yy, max(0, x):xx]

    p = window(panel)
    if not p.size:
        return {}
    gray = cv2.cvtColor(p, cv2.COLOR_BGR2GRAY)
    # Consecutive featureless rows or columns, ignoring the rounded rim of a
    # framed split and isolated compression specks.
    longest = 0
    for axis in (0, 1):
        flat = np.ptp(np.percentile(gray, [1, 99], axis=axis), axis=0) < 10
        ends = np.flatnonzero(np.diff(np.r_[False, flat, False]))
        for start, end in zip(ends[::2], ends[1::2]):
            # Interior space between sections belongs to the layout. The
            # empty margins of an inset card touch the outside of the panel.
            if start <= 2 or end >= len(flat) - 2 or end - start > .45 * len(flat):
                longest = max(longest, (end - start) / len(flat))
    roi = window(title) if title else p[:max(1, int(.90 * len(p)))]
    cap = cap_height(cv2.cvtColor(roi, cv2.COLOR_BGR2GRAY)) if roi.size else None
    return {"empty": round(longest, 3), "cap": round(cap * 1920 / h) if cap is not None else None}
