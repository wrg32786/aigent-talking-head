"""Fit a selected region of a captured web page to its split panel.
In: the region's pixels, the source row for each row after blank-banner removal, OCR boxes and panel size.
Out: a full-bleed image and the location of its heading in panel pixels.
"""
import numpy as np
from PIL import Image


def cover(piece, rows, size, crop, focus, safe_top=0):
    W, H = size
    w, h = piece.size
    # Keep the heading and stars together. With no OCR, cover the selected region
    # directly. A tall header ends at the selected line just above the seam.
    title = None
    width = min(w, h * W / H)
    cx, bottom = w / 2, h
    if focus:
        boxes = []
        for x, y, bw, bh in focus:
            a, b = np.searchsorted(rows, [y - crop[1], y + bh - crop[1]])
            boxes.append([x - crop[0], a, x + bw - crop[0], b])
        title = boxes[0]
        left = min(b[0] for b in boxes)
        right = max(b[2] for b in boxes)
        # OCR boxes include ascenders and some margin. Allow room for a 40 px
        # capital and keep both ends of the requested text visible.
        readable = W * max(1, title[3] - title[1]) * .70 / 40
        width = min(w, max((right - left) * 1.12, min(width, readable)))
        cx = (left + right) / 2
        bottom = min(h, max(b[3] for b in boxes) + .05 * width)

    width = max(1, round(width))
    left = max(0, min(w - width, round(cx - width / 2)))
    height = max(1, round(width * H / W))
    top = max(0, min(h - height, round(bottom - height)))
    region = piece.crop((left, top, left + width, min(h, top + height)))
    source = np.asarray(region)
    if height > region.height:
        # A shallow strip cannot cover both axes at its natural aspect ratio
        # and keep a long heading intact. Give the page's own line spacing
        # more leading. Every glyph keeps its aspect and every row is page ink
        # or page background from the requested region.
        flat = np.ptp(source.astype(np.int16), axis=1).max(axis=1) < 16
        weights = np.ones(len(source))
        if flat.any():
            leading = flat
            if title:
                y = np.arange(len(source))
                before = flat & (y < title[1] - top)
                after = flat & (y >= title[3] - top)
                if after.any():
                    # Put the heading near the upper quarter, below the app's
                    # top bar. Adjust the navigation's whitespace only.
                    target = max(.25, safe_top / H) * height
                    shift = min(height - len(source), target - (title[1] - top))
                    if before.any():
                        weights[before] += max(-.85, shift / before.sum())
                    leading = after
            weights[leading] += (height - weights.sum()) / leading.sum()
            ink_rows = np.flatnonzero(~flat)
            if len(ink_rows):
                trailing = np.arange(len(source)) > ink_rows[-1]
                gaps = leading & ~trailing
                margin = weights[trailing].sum()
                if margin > .24 * height and gaps.any():
                    weights[gaps] += (margin - .24 * height) / gaps.sum()
                    weights[trailing] *= .24 * height / margin
            edges = np.r_[0, np.cumsum(weights)]
            source = source[np.searchsorted(edges[1:], np.arange(height) + .5)]
        else:
            # A textured header has no expendable spacing. Cover it with a
            # tighter crop so its artwork and type retain their proportions.
            height = region.height
            width = max(1, round(height * W / H))
            left = max(0, min(w - width, round(cx - width / 2)))
            source = np.asarray(piece.crop((left, top, left + width, top + height)))
            edges = np.arange(height + 1)
    else:
        edges = np.arange(len(source) + 1)
    if title:
        x0, y0, x1, y1 = title
        yy = lambda y: round(H * edges[np.clip(y - top, 0, len(edges) - 1)] / height)
        title = [max(0, round((x0 - left) * W / width)), yy(y0),
                 min(W, round((x1 - left) * W / width)), yy(y1)]
    return Image.fromarray(source).resize((W, H), Image.Resampling.LANCZOS), title
