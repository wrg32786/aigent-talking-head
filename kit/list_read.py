"""Read the background between and immediately around the letters of a list item.
In: decoded BGR frame, normalized word box and the ink color.
Out: caption p20 contrast and mean local luminance gradient outside the ink.
"""
import cv2
import numpy as np
from band_ink import hexlum, lum, p20


def measure(frame, word, pad=2):
    h, w = frame.shape[:2]
    x, y, bw, bh = word['box']
    crop = frame[max(0, round(y*h)-pad):min(h, round((y+bh)*h)+pad),
                 max(0, round(x*w)-pad):min(w, round((x+bw)*w)+pad), ::-1]
    if not crop.size:
        return None
    color = word['color']
    ink = np.array([int(color[i:i+2], 16) for i in (1, 3, 5)])
    painted = np.linalg.norm(crop.astype(float)-ink, axis=2) < 65
    # Include the antialiased edges in the exclusion.
    background = cv2.dilate(painted.astype(np.uint8), np.ones((5, 5), np.uint8)) == 0
    if background.sum() < 6 and pad == 2:
        # The antialiased edge of a narrow glyph may fill its entire two-pixel margin.
        return measure(frame, word, pad=7)
    if not background.any():
        return None
    g = lum(crop)
    dx = abs(np.diff(g, axis=1))[background[:, 1:] & background[:, :-1]]
    dy = abs(np.diff(g, axis=0))[background[1:] & background[:-1]]
    edges = np.concatenate([dx, dy])
    return dict(contrast=round(p20(hexlum(color), g[background]), 2),
                texture=round(float(edges.mean()), 4) if edges.size else 0)
