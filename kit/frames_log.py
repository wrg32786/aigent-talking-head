#!/usr/bin/env python3
"""Every frame of a reference, read once and kept as numbers: what changes on it, where the text is, where the person is.

    python kit/frames_log.py read video.mp4 --out frames.json
    python kit/frames_log.py sheet video.mp4 out.jpg --frames 0-59      a contact sheet of every frame in a stretch

frames.json (no pictures, about 100 KB a minute): "fps", "frames", "seconds", and
  per      one number for each frame: diff (how much changed since the frame before, 0 to 255), light, zoom (size change in
           thousandths), dx and dy (how far the picture moved, thousandths of the width), face ([x, y, w, h] in percent, or 0)
  texts    every piece of text: f0 and f1 (first and last frame), box [x, y, w, h] in percent, color, size (small, medium, big)
           and place (above the head, left of the head, on the chest, ...)
  events   the same in time order: cut, transition, word on, word off, flash, shake, zoom, with t (seconds) and f (frame)
Text is found by its look, not read: flat colour, sharp edges, letters in a row. The person who looks at the frames decides.
"""
import argparse, json, os, subprocess, sys
import cv2
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import tx_hints as TX  # noqa: E402

YUNET = os.path.join(os.path.dirname(HERE), "effects", "vendor", "claude-video-effects", "models", "yunet.onnx")
W = 324  # the width every frame is looked at: a caption of 2 percent of the height is still 11 px


def stream(f):
    """Every frame the file has, once, at W wide: (index, bgr)."""
    cap = cv2.VideoCapture(f)
    i = 0
    while True:
        ok, im = cap.read()
        if not ok:
            break
        yield i, cv2.resize(im, (W, int(round(im.shape[0] * W / im.shape[1]))), interpolation=cv2.INTER_AREA)
        i += 1
    cap.release()


def boxes(im):
    """Text on one frame: [(x, y, w, h, (b, g, r), shape)]. Letters are narrower than a tenth of the frame, flat in colour, as tall as
    the ones beside them and stand on one line; light ones are white or strongly coloured, dark ones sit on a light plate."""
    H = im.shape[0]
    k = cv2.getStructuringElement(cv2.MORPH_RECT, (31, 1))
    gray = im.max(axis=2)
    out = []
    for op in (cv2.MORPH_TOPHAT, cv2.MORPH_BLACKHAT):
        dark = op == cv2.MORPH_BLACKHAT
        if dark and (gray > 170).mean() < 0.04:
            continue
        hat = cv2.morphologyEx(im, op, k).max(axis=2)
        n, lab, st, _ = cv2.connectedComponentsWithStats((hat > 70).astype(np.uint8), connectivity=8)
        if n < 2:
            continue
        x, y, w, h, a = (st[1:, i] for i in range(5))
        fill = a / (w * h)
        keep = np.where((h >= H * 0.011) & (h <= H * 0.3) & (w <= W * 0.75) & (a >= 12) & (fill > 0.16) & (fill < 0.97) & (w < h * 14))[0]
        if not len(keep) or len(keep) > 600:
            continue
        L = []
        for i in keep:
            r = (slice(y[i], y[i] + h[i]), slice(x[i], x[i] + w[i]))
            px = im[r][lab[r] == i + 1].astype(np.float32)
            c = np.median(px, axis=0)  # the colour of the strokes: the soft edges do not count
            top, low = float(c.max()), float(c.min())
            if np.abs(px - c).mean() > 30 or (dark and top > 80) or (not dark and not (low > 165 or (top > 150 and (top - low) / top > 0.35))):
                continue
            L.append((int(x[i]), int(y[i]), int(w[i]), int(h[i]), c, i + 1))
        L.sort(key=lambda b: b[0])
        groups = []
        for b in L:
            for g in groups:
                q = g[-1]
                big = max(b[3], q[3])
                if b[0] - (q[0] + q[2]) < big * 0.75 and abs(b[1] + b[3] - q[1] - q[3]) < big * 0.4 and 0.5 < b[3] / q[3] < 2 and np.abs(b[4] - q[4]).mean() < 36:
                    g.append(b)
                    break
            else:
                groups.append([b])
        for g in groups:
            x0, y0 = min(b[0] for b in g), min(b[1] for b in g)
            x1, y1 = max(b[0] + b[2] for b in g), max(b[1] + b[3] for b in g)
            w0, h0 = x1 - x0, y1 - y0
            # fewer than three letters is text only when it is big, or one joined word of a script
            if len(g) < 3 and not (h0 > H * 0.05 and len(g) == 2) and not (w0 > h0 * 2 and w0 > W * 0.12 and h0 > H * 0.02):
                continue
            if dark and np.median(gray[max(0, y0 - 2):y1 + 2, max(0, x0 - 4):x1 + 4]) < 150:
                continue
            # what the letters look like, to tell a new word in the same place from the same one
            shape = cv2.resize(np.isin(lab[y0:y1, x0:x1], [b[5] for b in g]).astype(np.float32), (28, 10), interpolation=cv2.INTER_AREA)
            if dark and any(min(x1, q[0] + q[2]) > max(x0, q[0]) and min(y1, q[1] + q[3]) > max(y0, q[1]) for q in out):
                continue  # the dark between light letters
            out.append((x0, y0, w0, h0, np.mean([b[4] for b in g], axis=0), shape))
    return out


def motion(a, b):
    """How the picture moved from a to b (small gray frames): (dx, dy, zoom), or zeros."""
    p = cv2.goodFeaturesToTrack(a, 90, 0.02, 6)
    if p is None or len(p) < 12:
        return 0.0, 0.0, 1.0
    q, st, _ = cv2.calcOpticalFlowPyrLK(a, b, p, None, winSize=(13, 13), maxLevel=2)
    k = st.ravel() == 1
    if k.sum() < 10:
        return 0.0, 0.0, 1.0
    M, inl = cv2.estimateAffinePartial2D(p[k], q[k], ransacReprojThreshold=1.2)
    if M is None or inl.mean() < 0.4:
        return 0.0, 0.0, 1.0
    h, w = a.shape
    c = M @ np.array([w / 2, h / 2, 1.0])
    return (c[0] - w / 2) / w, (c[1] - h / 2) / w, float(np.hypot(M[0, 0], M[1, 0]))


def place(b, face):
    """Where a box [x, y, w, h] sits next to the person's face (all in percent)."""
    cx, cy = b[0] + b[2] / 2, b[1] + b[3] / 2
    if not face:
        return "no person on screen"
    x, y, w, h = face
    if cy < y - h * 0.15:
        return "above the head"
    if cy > y + h * 1.15:
        return "below the shoulders" if cy > y + h * 3.2 else "across the chest" if abs(cx - x - w / 2) < w * 0.9 else "beside the shoulders"
    return "left of the head" if b[0] + b[2] < x + w * 0.2 else "right of the head" if b[0] > x + w * 0.8 else "over the face"


def read(f):
    det = cv2.FaceDetectorYN.create(YUNET, "", (W, W * 16 // 9), 0.6) if os.path.exists(YUNET) else None
    grays, light, diff, dx, dy, zm, faces, texts, live, where = [], [], [], [], [], [], [], [], [], []
    prev = prevs = face = None
    n = 0
    for i, im in stream(f):
        n = i + 1
        H = im.shape[0]
        g = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY)
        grays.append(cv2.resize(g, (TX.W, TX.H), interpolation=cv2.INTER_AREA).astype(np.float32))
        light.append(round(float(g.mean())))
        small = cv2.resize(g, (162, int(H / 2)), interpolation=cv2.INTER_AREA)
        d = float(cv2.absdiff(g, prev).mean()) if prev is not None else 0.0
        diff.append(round(d))
        mx, my, z = motion(prevs, small) if prevs is not None and d < 30 else (0.0, 0.0, 1.0)
        dx.append(round(mx * 1000)); dy.append(round(my * 1000)); zm.append(round((z - 1) * 1000))
        if det is not None and (i % 3 == 0 or d > 18):
            det.setInputSize((W, H))
            _, r = det.detect(im)
            b = max((q for q in r if q[14] >= r[:, 14].max() - 0.15), key=lambda q: q[2] * q[3]) if r is not None and len(r) else None
            face = [round(float(b[0]) * 100 / W), round(float(b[1]) * 100 / H), round(float(b[2]) * 100 / W), round(float(b[3]) * 100 / H)] if b is not None else None
        faces.append(face or 0)
        # each piece of text carries on from the frame before when it is in the same place in the same colour
        found = boxes(im)
        where.append([(x / W, y / H, w / W, h / H) for x, y, w, h, _, _ in found])
        for x, y, w, h, c, shape in found:
            best = None
            for t in live:
                p = t["b"]
                ix = min(x + w, p[0] + p[2]) - max(x, p[0]); iy = min(y + h, p[1] + p[3]) - max(y, p[1])
                o = ix * iy / min(w * h, p[2] * p[3]) if ix > 0 and iy > 0 else 0
                if o > 0.45 and np.abs(c - t["c"]).mean() < 55 and t["last"] >= i - 4 and t["last"] < i and (best is None or o > best[0]):
                    best = (o, t)
            # a different word, all at once, where the last one was
            if best and (abs(w - best[1]["b"][2]) > w * 0.12 or np.abs(shape - best[1]["s"]).mean() > 0.2) and best[1]["n"] > 2:
                best = None
            t = best[1] if best else {"f0": i, "c": c, "full": (0, None, None), "n": 0}
            if not best:
                live.append(t)
            t.update(s=shape, b=(x, y, w, h), last=i, n=t["n"] + 1, c=t["c"] * 0.8 + c * 0.2)
            if w * h > t["full"][0]:  # where it stands when it is complete
                t["full"] = (w * h, (x, y, w, h), face)
        texts += [t for t in live if t["last"] < i - 4]
        live = [t for t in live if t["last"] >= i - 4]
        prev, prevs = g, small
    texts += live
    fps = fps_of(f, n)
    H = H if n else 1
    T = []
    for t in sorted(texts, key=lambda t: t["f0"]):
        if t["n"] < max(3, fps * 0.12) or t["n"] < (t["last"] - t["f0"] + 1) * 0.6:
            continue  # a flicker of light, not a word
        x, y, w, h = t["full"][1]
        b = [round(x * 100 / W), round(y * 100 / H), max(1, round(w * 100 / W)), max(1, round(h * 100 / H))]
        T.append({"f0": t["f0"], "f1": t["last"], "box": b, "color": "#%02x%02x%02x" % tuple(int(min(255, v)) for v in t["c"][::-1]),
                  "size": "big" if h > H * 0.055 else "medium" if h > H * 0.025 else "small", "place": place(b, t["full"][2])})
    return {"version": 1, "fps": round(fps, 3), "frames": n, "seconds": round(n / fps, 3) if fps else 0,
            "per": {"diff": diff, "light": light, "zoom": zm, "dx": dx, "dy": dy, "face": faces}, "texts": T,
            "events": events(np.array(grays), fps, T, where, light, dx, dy, zm)}


def fps_of(f, n):
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=avg_frame_rate", "-of", "csv=p=0", f], capture_output=True, text=True).stdout.strip().strip(",")
    a, b = (r.split("/") + ["1"])[:2]
    return float(a) / float(b or 1) if a and float(b or 1) and float(a) else 24.0


def same_place(F, where, i, j):
    """Is the picture outside the text the same on both frames? Then a title came or went: no cut."""
    m = np.ones((TX.H, TX.W), bool)
    for q in range(max(0, i - 1), min(len(where), j + 2)):
        for x, y, w, h in where[q]:
            m[max(0, int((y - 0.02) * TX.H)):int((y + h + 0.03) * TX.H) + 1, max(0, int((x - 0.04) * TX.W)):int((x + w + 0.04) * TX.W) + 1] = False
    a, b = F[i][m], F[j][m]
    return m.mean() > 0.35 and a.std() > 1 and b.std() > 1 and np.corrcoef(a, b)[0, 1] > 0.94


def events(F, fps, T, where, light, dx, dy, zm):
    E, cut = [], set()
    s = lambda i: round(i / fps, 3)
    for c in TX.cuts_of(F, fps):
        if same_place(F, where, max(0, int(round(c["from"] * fps)) - 2), min(len(F) - 1, int(round(c["to"] * fps)) + 2)):
            continue
        i = int(round(c["t"] * fps)); cut.update(range(int(c["from"] * fps) - 1, int(c["to"] * fps) + 3))
        hard = c["likely"][0] == "hard cut"
        E.append({"t": c["t"], "f": i, "type": "cut" if hard else "transition", **({} if hard else {"looks": c["likely"], "from": c["from"], "to": c["to"]})})
    for t in T:
        E.append({"t": s(t["f0"]), "f": t["f0"], "type": "word on", "box": t["box"], "color": t["color"], "size": t["size"], "place": t["place"], "until": s(t["f1"] + 1)})
        E.append({"t": s(t["f1"] + 1), "f": t["f1"] + 1, "type": "word off", "box": t["box"]})
    n, k = len(light), max(4, int(fps * 0.3))
    i = 1
    while i < n - k:  # moves of the camera inside a shot
        w = slice(i, i + k)
        if not cut.intersection(range(i, i + k)):
            x, y = np.array(dx[w], float), np.array(dy[w], float)
            turns = int(((x[1:] * x[:-1] < -4) | (y[1:] * y[:-1] < -4)).sum())
            z = float(np.sum(zm[w]))
            if turns >= 3 and max(np.abs(x).max(), np.abs(y).max()) >= 5:
                E.append({"t": s(i), "f": i, "type": "shake"}); i += k * 2; continue
            if abs(z) >= 45:
                j = i + k
                while j < n - 1 and j not in cut and zm[j] * z > 0 and abs(zm[j]) >= 2:
                    z += zm[j]; j += 1
                E.append({"t": s(i), "f": i, "type": "zoom in" if z > 0 else "zoom out", "to": s(j), "by": round(abs(z) / 1000, 2)}); i = j; continue
            if light[i + 1] - light[i - 1] > 45:
                E.append({"t": s(i), "f": i, "type": "flash"}); i += k; continue
        i += 1
    return sorted(E, key=lambda e: (e["f"], e["type"]))


def sheet(f, out, a, b, cols=10, tile=190):
    """Frames a to b, every one, with its number and time under it."""
    cap = cv2.VideoCapture(f); cap.set(cv2.CAP_PROP_POS_FRAMES, max(0, a - 12))
    while int(cap.get(cv2.CAP_PROP_POS_FRAMES)) < a and cap.grab():
        pass
    fps, tiles = fps_of(f, 0), []
    for i in range(a, b + 1):
        ok, im = cap.read()
        if not ok:
            break
        h = int(round(im.shape[0] * tile / im.shape[1]))
        c = np.full((h + 16, tile + 4, 3), 24, np.uint8); c[:h, 2:tile + 2] = cv2.resize(im, (tile, h), interpolation=cv2.INTER_AREA)
        cv2.putText(c, f"{i}  {i / fps:.2f}s", (4, h + 12), cv2.FONT_HERSHEY_SIMPLEX, 0.38, (255, 255, 255), 1, cv2.LINE_AA)
        tiles.append(c)
    if not tiles:
        raise SystemExit("no frames there")
    while len(tiles) % cols:
        tiles.append(np.full_like(tiles[0], 24))
    cv2.imwrite(out, np.vstack([np.hstack(tiles[r:r + cols]) for r in range(0, len(tiles), cols)]), [cv2.IMWRITE_JPEG_QUALITY, 82])


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("what", choices=["read", "sheet"]); ap.add_argument("video"); ap.add_argument("image", nargs="?"); ap.add_argument("--out"); ap.add_argument("--frames")
    o = ap.parse_args()
    if o.what == "read":
        j = json.dumps(read(o.video), separators=(",", ":"))
        open(o.out, "w", encoding="utf-8").write(j) if o.out else print(j)
    else:
        sheet(o.video, o.image, *map(int, o.frames.split("-")))
