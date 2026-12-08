#!/usr/bin/env python3
"""What is on screen, measured: the words and where they sit, the boxes things are in, the colours, and in a
split shot how the speaker is framed. Two uses, one set of rulers:

    python kit/scene_look.py shots <video> --shots shots.json --out screen.json     every shot of a reference (kit/teardown.mjs)
    python kit/scene_look.py compare <reference> <ours> --at 7 --our-at 7 --out pair.jpg [--panel 0.5]

shots.json is [{ "start", "end" }, ...]. screen.json: { "ocr": true, "shots": [{ n, start, end, at,
  "lines":  [{ "text", "box" }]      each line of text as read, top to bottom, box = [x, y, w, h] shares of the frame
  "boxes":  [[x, y, w, h], ...]      the cards, windows and pictures, the biggest first
  "colours": ["#rrggbb", ...]
  "speaker": { "seam", "h", "eye", "cx" } }],     a split shot: where the panel with the speaker starts and the face in the frame
  "captions": { "words", "y", "splitY", "plate", "reads" } }   the running captions: the most words at once, their middle line
        (splitY: in split shots), the plate behind them (light: see-through grey, dark or none) and every caption in order
compare writes the two frames side by side with our frame over the reference's, and prints one JSON line with what differs.
--panel: ours is only the top part of the frame (a motion panel), this share of its height.
The text needs rapidocr; without it everything else is still measured ("ocr": false).
"""
import argparse, difflib, json, os, sys
import cv2
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import framing
import teardown as TD

W = 1080
_OCR = []


def ocr_engine():
    if not _OCR:
        try:
            from rapidocr_onnxruntime import RapidOCR
        except ImportError:
            try:
                from rapidocr import RapidOCR
            except ImportError:
                RapidOCR = None
        _OCR.append(RapidOCR() if RapidOCR else None)
    return _OCR[0]


def lines(img, min_conf=0.55):
    """Text lines top to bottom: words the reader split but that share a row and sit close are one line again."""
    eng = ocr_engine()
    if eng is None:
        return None
    h, w = img.shape[:2]
    res = eng(img)
    res = res[0] if isinstance(res, tuple) else list(zip(res.boxes, res.txts, res.scores)) if getattr(res, "boxes", None) is not None else None
    items = []
    for box, txt, conf in res or []:
        if float(conf) < min_conf or not str(txt).strip():
            continue
        xs, ys = [p[0] for p in box], [p[1] for p in box]
        items.append([min(xs), min(ys), max(xs), max(ys), str(txt).strip()])
    out = []
    for it in sorted(items, key=lambda i: (i[1] + i[3]) / 2):
        mate = next((o for o in reversed(out) if abs((o[1] + o[3]) / 2 - (it[1] + it[3]) / 2) < 0.4 * min(o[3] - o[1], it[3] - it[1])
                     and -0.5 * (it[3] - it[1]) < max(it[0] - o[2], o[0] - it[2]) < 3.5 * (it[3] - it[1])), None)
        if mate is None:
            out.append(it)
            continue
        mate[4] = f"{mate[4]} {it[4]}" if it[0] > mate[0] else f"{it[4]} {mate[4]}"
        mate[:4] = [min(mate[0], it[0]), min(mate[1], it[1]), max(mate[2], it[2]), max(mate[3], it[3])]
    return [{"text": o[4], "box": [round(float(v), 3) for v in (o[0] / w, o[1] / h, (o[2] - o[0]) / w, (o[3] - o[1]) / h)]} for o in out]


def is_caption(l):
    """A running caption: a short line of big letters set on the frame's middle, in its lower part."""
    x, y, w, h = l["box"]
    return abs(x + w / 2 - 0.5) < 0.015 and 0.024 < h < 0.06 and y > 0.42


def boxes(img, skip=(), n=8):
    """The cards, windows and pictures on a plain backdrop: groups of edges, the biggest first. skip: boxes to leave out (captions)."""
    h0, w0 = img.shape[:2]
    g = cv2.GaussianBlur(cv2.resize(img, (270, max(2, round(h0 * 270 / w0))), interpolation=cv2.INTER_AREA), (3, 3), 0)
    e = np.zeros(g.shape[:2], np.uint8)
    for c in range(3):
        e |= cv2.Canny(g[..., c], 24, 60)
    for x, y, bw, bh in skip:  # the plate reaches a little past its letters
        e[max(0, int((y - 0.012) * e.shape[0])):int((y + bh + 0.014) * e.shape[0]) + 1, max(0, int((x - 0.03) * e.shape[1])):int((x + bw + 0.03) * e.shape[1]) + 1] = 0
    e = cv2.morphologyEx(e, cv2.MORPH_CLOSE, np.ones((11, 11), np.uint8))
    h, w = e.shape
    st = cv2.connectedComponentsWithStats(e, 8)[2][1:]
    found = [[round(float(v), 3) for v in (x / w, y / h, bw / w, bh / h)] for x, y, bw, bh, _ in st if bw * bh > 0.006 * w * h]
    return sorted(found, key=lambda b: -b[2] * b[3])[:n]


def colours(img, k=4):
    return [c["hex"] for c in TD.dominant_colours([img], k) if c["share"] >= 0.04]


def seam(imgs):
    """The row where a split screen's picture ends and the speaker's begins: a hard step across the frame, in every frame given."""
    share = None
    for img in imgs:
        g = cv2.cvtColor(cv2.resize(img, (270, 480), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY).astype(np.float32)
        s = (np.abs(g[2:] - g[:-2]) > 14).mean(axis=1)
        share = s if share is None else np.minimum(share, s)
    a, b = int(480 * 0.3), int(480 * 0.7)
    k = 235 + int(np.argmax(share[235:243]))  # halves are the rule: a card's edge elsewhere can step harder
    if share[k] < 0.45:
        k = a + int(np.argmax(share[a:b]))
    if share[k] < 0.45 or share[k] < 2.2 * float(np.median(share[a:b])) + 0.08:
        return None
    y = (k + 1.5) / 480
    return 0.5 if abs(y - 0.5) < 0.012 else round(y, 3)


def speaker(video, a, b):
    """How a split shot frames its speaker: the seam, and the face's height, eye line and centre in the whole frame."""
    ts = [a + (b - a) * q for q in (0.3, 0.6, 0.85)]
    det, faces, imgs = framing.detector(), [], []
    for t in ts:
        img = framing.cover_frame(video, t)
        f = None if img is None else framing.face_of(det, img)
        if f:
            faces.append(f); imgs.append(img)
    if len(faces) < 2:
        return None
    mid = lambda k: float(np.median([f[k] for f in faces]))
    if mid("y0") < 0.35:  # a face up there is a full shot
        return None
    y = seam(imgs)
    return None if y is None or y > mid("y0") + 0.02 else {"seam": y, "h": round(mid("h"), 3), "eye": round(mid("eye_y"), 3), "cx": round(mid("cx"), 3)}


def look(img, cut=None):
    """cut: the seam of a split shot; the boxes and colours are then of the part above it."""
    ls, h = lines(img), img.shape[0]
    top = img[:round(h * cut)] if cut else img
    k = top.shape[0] / h
    skip = [[l["box"][0], l["box"][1] / k, l["box"][2], l["box"][3] / k] for l in ls or [] if is_caption(l)]
    return {"lines": ls, "boxes": [[x, round(y * k, 3), w, round(bh * k, 3)] for x, y, w, bh in boxes(top, skip)], "colours": colours(top)}


def split_of(img):
    """The seam of one frame when a speaker sits in its lower part, else None."""
    f = framing.face_of(framing.detector(), cv2.resize(img, (framing.AW, framing.AH)))
    return seam([img]) if f and f["y0"] > 0.35 else None


def plate_at(img, box):
    """How light the picture is right beside a caption's letters and well away from them: (near, far), 0 to 255."""
    h, w = img.shape[:2]
    x, y, bw, bh = box[0] * w, box[1] * h, box[2] * w, box[3] * h
    g = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)[int(y + bh * 0.25):int(y + bh * 0.75) + 1]
    col = lambda a, b: g[:, max(0, int(a)):max(1, int(b))]
    near, far = [np.median(np.hstack([col(x - d1, x - d0), col(x + bw + d0, x + bw + d1)])) for d0, d1 in ((2, 8), (50, 80))]
    return float(near), float(far)


def caption_style(rows, plates):
    """The running captions, when most shots have a line in the same place (one place in split shots, one in the rest)."""
    got = [(r, l) for r in rows for l in r.get("lines") or [] if is_caption(l)]
    mid = lambda l: l["box"][1] + l["box"][3] / 2
    ys = {}
    for split in (False, True):
        v = [mid(l) for r, l in got if ("speaker" in r) == split]
        ys[split] = float(np.median(v)) if v else None
    same = [(r, l) for r, l in got if abs(mid(l) - ys["speaker" in r]) < 0.02]
    if len(same) < 5 or len({r["n"] for r, _ in same}) < 0.6 * len(rows):
        return None
    n = sorted(len(l["text"].split()) for _, l in same)
    out = {"words": max(1, n[int(0.9 * (len(n) - 1))]), "y": round(ys[False] or ys[True], 3), **({"splitY": round(ys[True], 3)} if ys[True] else {}), "plate": "none"}
    # a see-through plate pulls a light picture down and a dark one up: near = k * far + c, so how it covers shows in k
    p = np.array([plates[r["n"]] for r, _ in same if r["n"] in plates])
    if len(p) >= 4 and np.ptp(p[:, 1]) > 60:
        k, c = np.polyfit(p[:, 1], p[:, 0], 1)
        if k < 0.75:
            out["plate"] = "light" if c / max(0.05, 1 - k) > 34 else "dark"
    elif len(p) >= 4 and np.median(np.abs(p[:, 0] - p[:, 1])) > 25:
        out["plate"] = "dark" if np.median(p[:, 0]) < 60 else "light"
    return out


def caption_reads(video, rows, cap, step=0.2):
    """Every caption in the order it came up: only its own band is read, five times a second."""
    import subprocess
    h, out, half = 1920, [], 0.034
    p = subprocess.Popen(["ffmpeg", "-v", "error", "-i", video, "-vf", f"fps={1 / step:.3f},scale={W}:{h}", "-f", "rawvideo", "-pix_fmt", "bgr24", "-"], stdout=subprocess.PIPE)
    i = 0
    while True:
        buf = p.stdout.read(W * h * 3)
        if len(buf) < W * h * 3:
            break
        t = i * step; i += 1
        r = next((r for r in rows if r["start"] <= t < r["end"]), None)
        y = cap.get("splitY", cap["y"]) if r and "speaker" in r else cap["y"]
        band = np.frombuffer(buf, np.uint8).reshape(h, W, 3)[int((y - half) * h):int((y + half) * h)]
        ls = [l for l in lines(band, 0.7) or [] if abs(l["box"][0] + l["box"][2] / 2 - 0.5) < 0.02 and l["box"][3] > 0.35]
        txt = ls[0]["text"] if len(ls) == 1 else None
        if txt and not (out and difflib.SequenceMatcher(None, squash(out[-1]), squash(txt)).ratio() > 0.8):
            out.append(txt)
    p.wait()
    return out


def shot_rows(video, spans, offset=0):
    out, plates = [], {}
    for i, s in enumerate(spans, offset):
        a, b = float(s["start"]), float(s["end"])
        at = round(a + (b - a) * 0.75, 2)  # things have come in by then, and the next cut is not near
        img = TD.frame_at(video, at, W)
        row = {"n": i + 1, "start": a, "end": b, "at": at}
        if img is not None:
            sp = speaker(video, a, b)
            cv2.setRNGSeed(row["n"])  # identical k-means centres whichever worker owns the shot
            row.update(look(img, sp and sp["seam"]))
            row["lines"] = row["lines"] or []
            if sp:
                row["speaker"] = sp
            for l in row["lines"]:
                if is_caption(l):
                    plates[row["n"]] = plate_at(img, l["box"])
        out.append(row)
    return out, plates


def finish_shots(video, out, plates):
    cap = caption_style(out, plates)
    if cap:
        cap["reads"] = caption_reads(video, out, cap)
        cap.update({k: min(0.9, max(0.1, cap[k])) for k in ("y", "splitY") if k in cap})  # what caption-at takes
    return {"ocr": ocr_engine() is not None, "shots": out, **({"captions": cap} if cap else {})}


def shots(video, spans):
    return finish_shots(video, *shot_rows(video, spans))


pct = lambda v: round(100 * v, 1)
squash = lambda t: "".join(c for c in t.lower() if c.isalnum())


def differences(ref, ours):
    """What to change in ours to match the reference: the main box, every line of text, the colours."""
    out = {"main": None, "text": {"matched": [], "missing": [], "extra": []}, "colours": {"reference": ref["colours"], "ours": ours["colours"]}, "todo": []}
    if ref["boxes"] and ours["boxes"]:
        r, o = ref["boxes"][0], ours["boxes"][0]
        dx, dy = r[0] + r[2] / 2 - o[0] - o[2] / 2, r[1] + r[3] / 2 - o[1] - o[3] / 2
        out["main"] = {"reference": r, "ours": o, "move": [pct(dx), pct(dy)], "scale": [round(r[2] / o[2], 2), round(r[3] / o[3], 2)]}
        if max(abs(dx), abs(dy)) > 0.012 or max(abs(r[2] / o[2] - 1), abs(r[3] / o[3] - 1)) > 0.05:
            out["todo"].append(f"main element: put it at x {pct(r[0])}% y {pct(r[1])}%, {pct(r[2])}% wide and {pct(r[3])}% high (ours is x {pct(o[0])}% y {pct(o[1])}%, {pct(o[2])}% by {pct(o[3])}%)")
    elif ref["boxes"] or ours["boxes"]:
        out["todo"].append("an element is only in " + ("the reference" if ref["boxes"] else "ours"))
    if ref["lines"] is None or ours["lines"] is None:
        out["text"] = None
        return out
    left = list(ours["lines"])
    for l in ref["lines"]:
        key = squash(l["text"])
        if not key:
            continue
        best = max(left, key=lambda m: difflib.SequenceMatcher(None, key, squash(m["text"])).ratio(), default=None)
        sim = difflib.SequenceMatcher(None, key, squash(best["text"])).ratio() if best else 0
        if sim < 0.7:
            out["text"]["missing"].append(l)
            continue
        left.remove(best)
        r, o = l["box"], best["box"]
        row = {"reference": l["text"], "ours": best["text"], "move": [pct(r[0] + r[2] / 2 - o[0] - o[2] / 2), pct(r[1] + r[3] / 2 - o[1] - o[3] / 2)]}
        # the width of the same words is a steadier ruler for the type size than the height of the box
        row["size"] = round((r[2] / max(1, len(key))) / (o[2] / max(1, len(squash(best["text"])))), 2)
        out["text"]["matched"].append(row)
    out["text"]["extra"] = [l for l in left if squash(l["text"])]
    sizes = [m["size"] for m in out["text"]["matched"] if len(squash(m["reference"])) > 5]
    if sizes and abs(float(np.median(sizes)) - 1) > 0.06:
        out["todo"].append(f"type size: make the text {float(np.median(sizes)):.2f} times its size")
    for k, say in (("missing", "only in the reference"), ("extra", "only in ours")):
        if out["text"][k]:
            out["todo"].append(f"text {say}: " + " / ".join(l["text"] for l in out["text"][k][:8]))
    return out


def compare(ref, ours, at, our_at, out, panel=None):
    r, o = TD.frame_at(ref, at, W), cv2.imread(ours) if ours.lower().endswith((".png", ".jpg")) else TD.frame_at(ours, our_at, W)
    if r is None or o is None:
        raise SystemExit(f"no picture at {at if r is None else our_at} s in {ref if r is None else ours}")
    if panel:
        r = r[:round(r.shape[0] * panel)]
    o = cv2.resize(o, (r.shape[1], r.shape[0]), interpolation=cv2.INTER_AREA)
    res = {"ocr": ocr_engine() is not None, "at": at, "ourAt": our_at, **differences(look(r, not panel and split_of(r)), look(o, not panel and split_of(o)))}
    tiles = [r, o, cv2.addWeighted(r, 0.5, o, 0.5, 0)]
    for t, name in zip(tiles, ("reference", "ours", "one over the other")):
        cv2.rectangle(t, (0, 0), (30 + 24 * len(name), 54), (0, 0, 0), -1)
        cv2.putText(t, name, (14, 38), cv2.FONT_HERSHEY_SIMPLEX, 1.1, (0, 230, 255), 2, cv2.LINE_AA)
    pic = np.hstack(tiles)
    cv2.imwrite(out, cv2.resize(pic, (1620, round(pic.shape[0] * 1620 / pic.shape[1])), interpolation=cv2.INTER_AREA), [cv2.IMWRITE_JPEG_QUALITY, 88])
    return {"picture": out, **res}


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("shots"); p.add_argument("video"); p.add_argument("--shots", required=True); p.add_argument("--out", required=True); p.add_argument("--no-ocr", action="store_true")
    p = sub.add_parser("compare"); p.add_argument("reference"); p.add_argument("ours"); p.add_argument("--at", type=float, required=True)
    p.add_argument("--our-at", type=float, required=True); p.add_argument("--out", required=True); p.add_argument("--panel", type=float)
    a = ap.parse_args()
    if a.cmd == "shots":
        if a.no_ocr:
            _OCR.append(None)
        res = shots(a.video, json.load(open(a.shots, encoding="utf-8")))
        json.dump(res, open(a.out, "w", encoding="utf-8"), indent=1, ensure_ascii=False)
        print(f"on screen: {sum(len(s.get('lines') or []) for s in res['shots'])} lines of text and {sum(len(s.get('boxes') or []) for s in res['shots'])} boxes in {len(res['shots'])} shots, {sum('speaker' in s for s in res['shots'])} split shots with the speaker framed" + ("" if res["ocr"] else "; text not read (pip install rapidocr-onnxruntime)"))
    else:
        print(json.dumps(compare(a.reference, a.ours, a.at, a.our_at, a.out, a.panel), ensure_ascii=False))


if __name__ == "__main__":
    main()
