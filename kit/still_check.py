#!/usr/bin/env python3
"""The play button of a video and the faces in a picture. kit/clean-still.mjs asks, for every picture that is shown over the video.

    python kit/still_check.py picture.jpg clip.mp4@2.5 ...      (a clip with the second to look at)

A play button is a solid triangle that points right, in one color on another. Faces are found by YuNet, as in kit/facezone.py.
In: pictures, or clips with a time
Out: one JSON line: { "pictures": [{ "w", "h", "marks": [{ "what": "play" | "face", "x", "y", "w", "h" (pixels) }] } or null for one that cannot be read] }
"""
import json, os, re, sys
import cv2
import numpy as np

YUNET = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "effects", "vendor", "claude-video-effects", "models", "yunet.onnx")
W = 900  # every picture is looked at this wide


def flat(lab, x, y, w, h):
    """One color inside the triangle, and another one round it."""
    g = max(2, int(h * 0.18))
    X, Y = np.meshgrid(np.arange(max(0, x - g), min(lab.shape[1], x + w + g)), np.arange(max(0, y - g), min(lab.shape[0], y + h + g)))
    fx, fy = (X - x) / w, np.abs(Y - (y + h / 2)) / (h / 2)
    a, b = lab[Y, X][(fx > 0.12) & (fy < 0.82 - fx)], lab[Y, X][((fy > 1.3 - fx) & (fx < 1.1)) | (fx < -0.08)]
    if len(a) < 8 or len(b) < 8:
        return False
    ink = np.median(a, 0)
    return np.median(np.abs(a - ink).max(1)) <= 14 and np.abs(ink - np.median(b, 0)).max() >= 55


def plays(im, least=13):
    lab, out = cv2.cvtColor(im, cv2.COLOR_BGR2LAB).astype(np.float32), []
    for t in (45, 80, 115, 150, 185, 215, 238):
        light = (lab[..., 0] >= t).astype(np.uint8)
        for part in (light, 1 - light):
            for c in cv2.findContours(part, cv2.RETR_LIST, cv2.CHAIN_APPROX_NONE)[0]:
                x, y, w, h = cv2.boundingRect(c)
                if not least <= h <= im.shape[1] * 0.3 or not 0.62 <= w / h <= 1.15 or any(abs(x - q[0]) < 8 and abs(y - q[1]) < 8 for q in out):
                    continue
                m = np.zeros((h, w), np.uint8)
                cv2.drawContours(m, [c], -1, 1, -1, offset=(-x, -y))
                # each column is shorter than the one before it, and the same above and below the middle
                if np.abs(m.sum(0) - h * (1 - (np.arange(w) + 0.5) / w)).mean() <= 0.13 * h and (m != m[::-1]).mean() <= 0.1 and flat(lab, x, y, w, h):
                    out.append((x, y, w, h))
    return out


def faces(im):
    if not os.path.isfile(YUNET):
        return []
    r = cv2.FaceDetectorYN.create(YUNET, "", (im.shape[1], im.shape[0]), 0.8, 0.3, 50).detect(im)[1]
    return [] if r is None else [tuple(float(v) for v in f[:4]) for f in r]


def look(arg):
    clip = re.match(r"(.+)@([\d.]+)$", arg)
    f, at = clip.groups() if clip and not os.path.isfile(arg) else (arg, None)
    if at:
        cap = cv2.VideoCapture(f)
        cap.set(cv2.CAP_PROP_POS_MSEC, float(at) * 1000)
        im = cap.read()[1]
    else:
        im = cv2.imread(f)
    if im is None:
        return None
    h, w = im.shape[:2]
    k = W / w
    s = cv2.resize(im, (W, max(1, round(h * k))), interpolation=cv2.INTER_AREA if k < 1 else cv2.INTER_LINEAR)
    marks = [dict(what=what, **{n: round(v / k) for n, v in zip("xywh", b)}) for what, found in (("play", plays(s)), ("face", faces(s))) for b in found]
    return {"w": w, "h": h, "marks": marks}


if __name__ == "__main__":
    print(json.dumps({"pictures": [look(a) for a in sys.argv[1:]]}))
