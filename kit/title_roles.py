#!/usr/bin/env python3
"""The colours and the layer of a reference's titles, read from the title's own pixels while it is up.

    python kit/title_roles.py <video> --breakdown breakdown.json --titles titles.json --out title-roles.json

For each title, three moments of it: every word the text reader boxed then, its letters' flat colour, and where the
letters meet the person (MediaPipe mask). Writes:
  titles  one row each: key (the key word's colour), small (the other words'), layer behind | front | null (never meets the person)
  look    the reel's key word colour, small word colour and accent, and how many titles each was read from. outline: "thin" when most
          of its titles have one round their letters, "none" when not, null when the picture behind was too dark to say
  mask    false when there is no person mask, so no layer was read
"""
import argparse, json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)


def sat(c):
    mx = max(c)
    return (mx - min(c)) / mx if mx else 0.0


def dist(a, b):
    return sum((float(x) - float(y)) ** 2 for x, y in zip(a, b)) ** 0.5


def norm(s):
    return re.sub(r"[^a-z0-9]", "", str(s).lower())


def same(a, b):
    """The same word, allowing for a letter or two misread (CREATIMITY)."""
    import difflib
    a, b = norm(a), norm(b)
    return bool(a and b) and (a == b or (min(len(a), len(b)) >= 4 and (a in b or b in a)) or (len(a) >= 4 and difflib.SequenceMatcher(None, a, b).ratio() >= 0.75))


def letters(img, bb):
    """The letters in a box: (mask in frame size, flat colour BGR), or None when nothing flat and bright stands out."""
    import cv2, numpy as np
    from titlelook import letter_mask, core_mask
    H, W = img.shape[:2]
    x0, y0 = max(0, int(bb[0] * W) - 4), max(0, int(bb[1] * H) - 4)
    x1, y1 = min(W, int((bb[0] + bb[2]) * W) + 4), min(H, int((bb[1] + bb[3]) * H) + 4)
    if x1 - x0 < 10 or y1 - y0 < 8:
        return None
    crop = img[y0:y1, x0:x1]
    m = letter_mask(crop)
    if m.sum() < 60:
        return None
    core, _ = core_mask(crop, m)

    def flat(mask):  # its colour, off the middle of the strokes (the edges are blended with the picture), when it is one
        inner = cv2.erode(mask, np.ones((3, 3), np.uint8))
        px = crop[(inner if inner.sum() >= 30 else mask) > 0].astype(np.float32)
        c = np.median(px, axis=0) if len(px) >= 30 else np.zeros(3)
        return c if c.max() >= 140 and float((np.linalg.norm(px - c, axis=1) < 45).mean()) >= 0.6 else None
    col = flat(core)
    if col is None:  # a dark outline stands out more than the letters in it: they are what it goes round
        r = np.zeros_like(core)
        cv2.drawContours(r, cv2.findContours(core, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)[0], -1, 1, -1)
        col = flat(r & (1 - cv2.dilate(core, np.ones((3, 3), np.uint8))))
    if col is None:
        return None
    full = np.zeros((H, W), np.uint8)
    full[y0:y1, x0:x1] = (np.linalg.norm(crop.astype(np.float32) - col, axis=2) < 60) & (cv2.dilate(m, np.ones((3, 3), np.uint8)) > 0)
    return full, tuple(float(v) for v in col)


def lined(img, ink):
    """Is there an outline round these letters (a 0/1 mask)? It is a dark line right at them that ends at once. A shadow and a
    glow fade. None when the picture behind is too dark to show one."""
    import cv2, numpy as np
    ys, xs = np.where(ink.any(1))[0], np.where(ink.any(0))[0]
    if len(ys) < 12:
        return None
    h = int(ys[-1] - ys[0] + 1)
    p = int(h * 0.6)
    box = np.s_[max(0, ys[0] - p):ys[-1] + p, max(0, xs[0] - p):xs[-1] + p]
    g = cv2.cvtColor(img[box], cv2.COLOR_BGR2GRAY).astype(np.float32)
    d = cv2.distanceTransform(1 - ink[box].astype(np.uint8), cv2.DIST_L2, 5)
    away = (d > 0.3 * h) & (d < 0.6 * h)
    far = float(np.median(g[away])) if away.sum() > 50 else 0.0
    if far < 60:
        return None
    # ring by ring out from the letters: 1 is black, 0 is the picture farther out
    dark = [1 - float(np.median(g[(d > k - 0.5) & (d <= k + 0.5)])) / far for k in range(1, int(0.22 * h) + 2)]
    top = int(np.argmax(dark[:max(3, int(0.1 * h))]))
    end = next((k for k in range(top, len(dark)) if dark[k] < 0.35 * dark[top]), None)
    if dark[top] < 0.4 or end is None:
        return False
    return end - max(k for k in range(end) if dark[k] >= 0.75 * dark[top]) <= max(2, 0.03 * h)


def layer_at(ink, person):
    """Letters that stop where the person starts are behind; letters well inside the person are in front; letters that
    never meet the person say nothing (None). ink, person: 0/1 masks of one frame."""
    import cv2, numpy as np
    n = int(ink.sum())
    if n < 60 or not person.any():
        return None
    k = max(3, ink.shape[1] // 90) | 1
    ker = np.ones((k, k), np.uint8)
    p = person.astype(np.uint8)
    inside = int((ink & cv2.erode(p, ker)).sum())
    if inside > 0.08 * n:
        return "front"
    # how long a stretch of the person's outline the letters run into
    edge = p & (1 - cv2.erode(p, np.ones((3, 3), np.uint8)))
    touch = int((edge & cv2.dilate(ink, ker)).sum())
    return "behind" if touch >= 0.03 * ink.shape[1] else None


def most(vals):
    return max(sorted(set(vals)), key=vals.count) if vals else None


def groups(rows):
    """Colours that look the same, biggest first: [(colour, ink, titles)]."""
    out = []
    for col, w, n in rows:
        g = next((g for g in out if dist(g[0], col) < 70), None)
        if g:
            if w > g[3]:
                g[0], g[3] = col, w
            g[1] += w
            g[2].add(n)
        else:
            out.append([col, w, {n}, w])
    return sorted(out, key=lambda g: (-len(g[2]), -g[1]))


def read_video(video, titles, cues, frame_at, seg):
    from titlelook import _snap
    rows, keys, smalls, lines = [], [], [], []
    for i, t in enumerate(titles):
        a, z, key = float(t["start"]), float(t["end"]), t.get("key") or ""
        got, lay, line = [], [], []
        for q in (0.4, 0.7, 0.92):
            at = a + (z - a) * q
            here = [c for c in cues if c.get("bbox") and c["t0"] - 0.2 <= at <= c["t1"] + 0.2 and min(c["t1"], z) > max(c["t0"], a) - 0.2]
            if not here:
                continue
            img = frame_at(video, at, 540)
            if img is None:
                continue
            person = seg(img) if seg else None
            for c in here:
                r = letters(img, c["bbox"])
                if not r:
                    continue
                ink, col = r
                is_key = any(same(w, c["text"]) for w in str(key).split()) if key else False
                got.append((col, int(ink.sum()), is_key))
                line.append(lined(img, ink))
                if person is not None:
                    lay.append((layer_at(ink, person), is_key))
        lines.append(most([x for x in line if x is not None]))
        ks = [g for g in got if g[2]] or [g for g in got if sat(g[0]) > 0.45]
        k = max(ks, key=lambda g: g[1])[0] if ks else None
        rest = [g for g in got if not g[2] and (k is None or dist(g[0], k) >= 70)]
        s = max(rest, key=lambda g: (sat(g[0]) < 0.2, g[1]))[0] if rest else None
        keys += [(g[0], g[1], i) for g in got if sat(g[0]) > 0.45]
        smalls += [(g[0], g[1], i) for g in got if sat(g[0]) < 0.2]
        # the key word says where the title sits; the small words can be on either side of the person
        said = [l for l, isk in lay if isk and l] or [l for l, _ in lay if l]
        rows.append({"key": _snap(k) if k else None, "small": _snap(s) if s else None, "layer": most(said)})
    kg, sg = groups(keys), groups(smalls)
    look = {"key": _snap(kg[0][0]) if kg else None, "small": _snap(sg[0][0]) if sg else None,
            "accent": _snap(kg[1][0]) if len(kg) > 1 and len(kg[1][2]) > 1 else None,
            "outline": {True: "thin", False: "none", None: None}[most([x for x in lines if x is not None])],
            "n": {"titles": len(titles), "key": len(kg[0][2]) if kg else 0, "small": len(sg[0][2]) if sg else 0}}
    return {"titles": rows, "look": look, "mask": bool(seg)}


def selftest():
    import numpy as np
    p = np.zeros((960, 540), np.uint8); p[400:, 150:390] = 1
    word = np.zeros((960, 540), np.uint8); word[330:430, 40:500] = 1
    assert layer_at(word & (1 - p), p) == "behind"
    assert layer_at(word, p) == "front"
    up = np.zeros((960, 540), np.uint8); up[100:180, 40:500] = 1
    assert layer_at(up, p) is None
    assert same("CREATIVITY", "CREATIMITY") and not same("the", "they")
    img = np.zeros((960, 540, 3), np.uint8); img[:] = (90, 40, 20)
    import cv2
    cv2.putText(img, "WOODS", (60, 300), cv2.FONT_HERSHEY_SIMPLEX, 4, (36, 249, 206), 22)
    r = letters(img, [0.08, 0.2, 0.85, 0.14])
    assert r and dist(r[1], (36, 249, 206)) < 30, r and r[1]
    # an outline is one, a wide soft shadow is none
    word = np.zeros((960, 540), np.uint8); cv2.putText(word, "WOODS", (60, 300), cv2.FONT_HERSHEY_SIMPLEX, 4, 1, 22)
    for want, dark in ((True, cv2.dilate(word, np.ones((9, 9), np.uint8))), (False, 0.5 * cv2.GaussianBlur(np.roll(word, 5, (0, 1)).astype(np.float32), (0, 0), 12))):
        img = np.full((960, 540, 3), (170, 160, 150)) * (1 - dark[..., None])
        img[word > 0] = (36, 249, 206)
        img = img.astype(np.uint8)
        r = letters(img, [0.08, 0.2, 0.85, 0.14])
        assert r and lined(img, r[0]) is want, (want, r and lined(img, r[0]))
    # read_video on drawn frames: a lime key word behind the person, then one in front, white small words above
    lime, body = (0, 252, 207), np.zeros((960, 540), np.uint8)
    body[400:, 150:390] = 1

    def frame(video, at, width):
        f = np.zeros((960, 540, 3), np.uint8); f[:] = (90, 40, 20)
        cv2.putText(f, "two weeks", (60, 200), cv2.FONT_HERSHEY_SIMPLEX, 2, (255, 255, 255), 12)
        person = cv2.merge([body] * 3) > 0
        if at < 3:
            cv2.putText(f, "WOODS", (40, 440), cv2.FONT_HERSHEY_SIMPLEX, 4, lime, 22)
        f[person] = 60
        if at >= 3:
            cv2.putText(f, "PLAN", (60, 600), cv2.FONT_HERSHEY_SIMPLEX, 4, lime, 22)
        return f
    cue = lambda a, text, y, h: {"t0": a, "t1": a + 2, "text": text, "bbox": [0.05, y, 0.92, h]}
    out = read_video(None, [{"start": 0, "end": 2, "key": "WOODS"}, {"start": 3, "end": 5, "key": "PLAN"}],
                     [cue(0, "two weeks", 0.13, 0.1), cue(0, "WOODS", 0.35, 0.13), cue(3, "two weeks", 0.13, 0.1), cue(3, "PLAN", 0.51, 0.14)], frame, lambda img: body)
    assert [t["layer"] for t in out["titles"]] == ["behind", "front"], out
    assert out["look"]["key"] == out["titles"][0]["key"] == "#cffc00" and out["look"]["small"] == "#ffffff" and out["look"]["outline"] != "thin", out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("video"); ap.add_argument("--breakdown"); ap.add_argument("--titles"); ap.add_argument("--out")
    if sys.argv[1:] == ["--selftest"]:
        selftest(); print("title roles ok"); return
    a = ap.parse_args()
    import teardown as T
    b = json.load(open(a.breakdown, encoding="utf-8"))
    titles = json.load(open(a.titles, encoding="utf-8"))
    out = read_video(a.video, titles, ((b.get("packaging") or {}).get("text_cues")) or [], T.frame_at, T.person_mask_fn())
    json.dump(out, open(a.out, "w", encoding="utf-8"), indent=1, allow_nan=False)
    k = out["look"]
    print(f"title colours: key words {k['key'] or 'not read'}, small words {k['small'] or 'not read'}, accent {k['accent'] or 'none'}; "
          + (f"{sum(r['layer'] == 'behind' for r in out['titles'])} of {len(titles)} titles go behind the person" if out["mask"] else "no person mask, so front or behind was not read"))


if __name__ == "__main__":
    main()
    sys.stdout.flush()
    os._exit(0)  # MediaPipe can raise on the way out after the work is done
