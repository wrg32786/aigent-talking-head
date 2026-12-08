#!/usr/bin/env python3
"""How a title color runs down its letters (light at the top, deep at the foot), read off a reel's own frames.

    python kit/palette_read.py video.mp4 ask.json      -> one JSON line: { "#rrggbb": ["#top", "#foot"] or null, ... }

ask   [{ "color": "#rrggbb", "looks": [[seconds, [x, y, w, h]], ...] }]   boxes are shares of the frame, around words in that color
A flat color gives null. (kit/studio/palettes.mjs makes the swatches of the chat from it.)
"""
import json, sys
import cv2
import numpy as np


def letters(im, box, color):
    """The median color of the letters on each row of the box, top to bottom: pixels with the hue of the color, as bright as letters are."""
    H, W = im.shape[:2]
    x, y, w, h = box
    p = im[max(0, int(y * H)):int((y + h) * H), max(0, int(x * W)):int((x + w) * W)]
    if p.size < 300:
        return None
    hsv, want = cv2.cvtColor(p, cv2.COLOR_BGR2HSV).astype(int), cv2.cvtColor(np.uint8([[color]]), cv2.COLOR_BGR2HSV)[0, 0].astype(int)
    dh = np.abs(hsv[..., 0] - want[0])
    hit = (np.minimum(dh, 180 - dh) < 11) & (hsv[..., 1] > 60) & (hsv[..., 2] > 130)
    rows = [np.median(p[r][hit[r]], axis=0) for r in range(len(p)) if hit[r].sum() > max(6, p.shape[1] * 0.08)]
    return np.array(rows) if len(rows) > 12 else None


def main(video, ask):
    cap, out = cv2.VideoCapture(video), {}
    for q in json.load(open(ask, encoding="utf-8")):
        c, ends = [int(q["color"][k:k + 2], 16) for k in (5, 3, 1)], []
        for t, box in q["looks"]:
            cap.set(cv2.CAP_PROP_POS_MSEC, t * 1000)
            ok, im = cap.read()
            rows = letters(im, box, c) if ok else None
            if rows is not None:
                # Sample the ends of the ink, where the renderer places the stops.
                n = max(2, len(rows) // 12)
                ends.append([np.median(rows[:n], axis=0), np.median(rows[-n:], axis=0)])
        out[q["color"]] = None
        # some titles run and some are flat: when a quarter of them run, that is how its big titles look
        run = [e for e in ends if np.linalg.norm(e[0] - e[1]) >= 26]
        if run and len(run) >= len(ends) / 4:
            out[q["color"]] = ["#%02x%02x%02x" % tuple(int(round(v)) for v in e[::-1]) for e in np.median(np.array(run), axis=0)]
    print(json.dumps(out))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
