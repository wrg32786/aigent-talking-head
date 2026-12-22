#!/usr/bin/env python3
"""Which of our faces a reference sets its titles in, and the colours of their letters (Studio's studio_match_font).

A title has roles: the big word (hero), the brush or script word on it (accent), the line under it (sub) and the small words (small);
a reference can have more, such as a condensed word of its own. For each role we cut its words out of the frames, draw the same words in
every face of kit/fonts/faces.json, as big and as soft as the frame has them, and put the faces in order by what the eye goes by: how
heavy the strokes are, how wide, how slanted and how ragged the letters are, where their ink sits (the x-height) and how well one word
covers the other. Nothing leaves the machine and every face is free to ship.

    In: words cut out of frames with their role, or pairs of fonts to draw a title in
    Out: JSON with our faces by how alike they are and the colours of the letters, or the pictures that were drawn

    python kit/title_fonts.py --json items.json [--pictures folder] [--pick '{"accent": "kristi"}']
    items: [{"image": "frame.png", "box": [x, y, w, h] in fractions of it (or none), "text": "GOOD", "fill": "#fbc03e", "role": "hero"}]
    python kit/title_fonts.py --lockups spec.json      the same title in several pairs of fonts, as the video sets it (kit/studio/font-match.mjs)
"""
import argparse, json, math, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from fontmatch import FONTS, bgr, font_at, tight, letters, render_mask, stroke_ratio
from titlelook import slant

ROLES = {"hero": "Big word", "accent": "Brush or script word", "sub": "Line under it", "small": "Small words"}
MATCHED, CLOSE = 0.75, 2.35  # how far apart two words are (apart) for the same face or nearly, and for the same kind of face


def faces():
    """Our faces (kit/fonts/faces.json), with the ones fetched on this computer (kit/font-fetch.mjs)."""
    f, was = {}, {}
    for n in ("faces.json", os.path.join("local", "faces.json")):
        if os.path.exists(os.path.join(FONTS, n)):
            j = json.load(open(os.path.join(FONTS, n), encoding="utf8"))
            f.update(j["faces"])
            was.update(j.get("was", {}))

    class Faces(dict):  # a face by a name it had once
        __missing__ = lambda self, k: self[was[k]]
    return Faces({k: {**v, "id": k, "file": os.path.join(FONTS, v["file"])} for k, v in f.items()})


def ragged(m):
    """How ragged an outline is: how much of its length goes when its small bumps are smoothed away. A dry brush is ragged;
    a marker, a serif and a thin hairline are not."""
    import cv2, numpy as np
    length = [0.0, 0.0]
    for c in cv2.findContours(m, cv2.RETR_LIST, cv2.CHAIN_APPROX_NONE)[0]:
        p = c[:, 0, :].astype(np.float32)
        if len(p) < 60:
            continue
        for j, sigma in enumerate((1.5, 6)):
            r = int(sigma * 3) + 1
            k = cv2.getGaussianKernel(2 * r + 1, sigma).astype(np.float32).ravel()
            q = np.stack([np.convolve(np.r_[p[-r:, i], p[:, i], p[:r, i]], k, "valid") for i in (0, 1)], 1)
            length[j] += float(np.hypot(*(np.roll(q, 1, 0) - q).T).sum())
    return length[0] / length[1] - 1 if length[1] else 0.0


def shape(m):
    """What the eye goes by, in numbers, from a letter mask. All of them at one height, so a word on a small crop compares with a big one."""
    import cv2, numpy as np
    H = 200
    # drawn up smoothly, or the pixel steps of a small crop read as ragged edges
    a = (cv2.resize(m * 255, (max(8, round(m.shape[1] * H / m.shape[0])), H), interpolation=cv2.INTER_AREA if len(m) > H else cv2.INTER_CUBIC) > 127).astype(np.uint8)
    g = cv2.GaussianBlur((a * 255).astype(np.float32), (0, 0), 2)
    gx, gy = cv2.Sobel(g, cv2.CV_32F, 1, 0), cv2.Sobel(g, cv2.CV_32F, 0, 1)
    way = np.histogram(np.degrees(np.arctan2(gy, gx)) % 180, 12, (0, 180), weights=np.hypot(gx, gy))[0]
    row = a.mean(1)
    band = np.where((np.cumsum(row) / row.sum() > 0.1) & (np.cumsum(row) / row.sum() < 0.9))[0]
    down = np.array([x.mean() for x in np.array_split(row, 16)])
    return {"stroke": stroke_ratio(a) or 0.01, "width": m.shape[1] / m.shape[0], "slant": slant(a), "rough": min(1.0, max(0.0, (ragged(a) - 0.045) / 0.04)),
            "xheight": (band[-1] - band[0] + 1) / H if len(band) else 1.0, "ink": float(a.mean()), "way": way / max(1e-6, way.sum()), "down": down / max(1e-6, down.sum())}


def traits(face):
    """What a face measures in capitals ("traits" in faces.json): how heavy its strokes and how wide its letters are against their height,
    how far it slants and how ragged its edges are."""
    import numpy as np
    t = [shape(render_mask(face, w, 200)) for w in ("HAMBURG", "CREATION")]
    t = [(s["stroke"], s["width"] / n, s["slant"], s["rough"]) for s, n in zip(t, (7, 8))]
    return {k: round(float(v), 2) for k, v in zip(("weight", "width", "slant", "rough"), np.mean(t, axis=0))}


def apart(a, b, cover):
    """How far two words look from each other: 0 is the same. From their shapes, and how well one covers the other (0 to 1)."""
    import numpy as np
    log = lambda k, top: min(top, abs(math.log(a[k] / b[k])))
    half = lambda k: float(np.abs(a[k] - b[k]).sum()) / 2
    return (1.6 * (1 - cover) + 1.3 * log("stroke", 1.2) + 1.6 * min(0.5, abs(a["slant"] - b["slant"])) + 0.8 * abs(a["rough"] - b["rough"])
            + log("width", 1.0) + 1.2 * half("way") + 0.8 * half("down") + 0.6 * min(0.5, abs(a["ink"] - b["ink"])))


def draw(face, text, px, track=0):
    """The word in this face as a tight mask, as small and as soft as a frame has it when its letters are px high there."""
    import cv2, numpy as np
    b = render_mask(face, text, 160, track)
    if b is None or px > 100:
        return b
    k = cv2.resize(b * 255, (max(2, round(b.shape[1] * px / len(b))), max(2, round(px))), interpolation=cv2.INTER_AREA)
    return tight((cv2.GaussianBlur(cv2.copyMakeBorder(k, 2, 2, 2, 2, cv2.BORDER_CONSTANT), (0, 0), 0.8) > 120).astype(np.uint8))


def far(face, w):
    """How far this face is from a word of the reference (read()), and what its letters measure there."""
    import cv2, numpy as np
    m, hid, text = w["m"], w["hid"], w["text"]
    b = draw(face, text, w["px"])
    if b is None or min(b.shape) < 8:
        return 9.0, None
    ours = dict(shape(b) if hid is None else {}, width=b.shape[1] / b.shape[0])
    # spaced to the word's own width first, so a tight or a loose setting is not read as another face
    track = 160 * max(-0.1, min(0.14, (m.shape[1] / m.shape[0] - ours["width"]) * 0.72 / max(1, len(text) - 1)))
    c = draw(face, text, w["px"], track) if abs(track) > 2 else b
    if c is None:
        return 9.0, None
    if hid is not None:  # what another word lies on is left out of ours too
        c = (cv2.resize(c * 255, m.shape[::-1], interpolation=cv2.INTER_AREA) > 110).astype(np.uint8) & (1 - hid)
        ours = dict(shape(c), width=ours["width"])
    W = int(max(8, min(900, round(64 * m.shape[1] / m.shape[0]))))
    A, B = (cv2.resize(x * 255, (W, 64), interpolation=cv2.INTER_AREA) > 100 for x in (m, c))
    return apart(w["shape"], ours, float((A & B).sum()) / max(1, (A | B).sum())), ours


def ink(img, m):
    """The colour of the letters from their top to their foot (BGR), off the middle of the strokes: one when it is flat, else three."""
    import cv2, numpy as np
    k = max(1, round(len(m) * 0.02))
    core = cv2.erode(m, np.ones((2 * k + 1, 2 * k + 1), np.uint8))
    core = core if core.sum() > 60 else m
    mid = lambda a, z: np.median(img[a:z][core[a:z] > 0].astype(np.float32), axis=0) if core[a:z].sum() > 20 or z - a == len(m) else None
    band = [mid(int(a * len(m)), int(z * len(m))) for a, z in ((0, 0.22), (0.39, 0.61), (0.78, 1))]
    if any(b is None for b in band) or max(np.linalg.norm(x - y) for x in band for y in band) < 26:
        band = [mid(0, len(m))]
    return band


def turn(a, deg):
    import cv2
    h, w = a.shape
    r = int(math.hypot(h, w)) + 4
    c = cv2.copyMakeBorder(a, (r - h) // 2, (r - h + 1) // 2, (r - w) // 2, (r - w + 1) // 2, cv2.BORDER_CONSTANT)
    return (cv2.warpAffine(c * 255, cv2.getRotationMatrix2D((r / 2, r / 2), deg, 1), (r, r)) > 110).astype(a.dtype)


def tilt(m):
    """The turn that sets a tilted word in capitals level: the one that makes it least tall."""
    import cv2
    s = (cv2.resize(m * 255, (max(8, round(m.shape[1] * 60 / len(m))), 60), interpolation=cv2.INTER_AREA) > 110).astype(m.dtype)
    tall = {d: len(tight(turn(s, d))) for d in range(-14, 15, 2)}
    d = min(tall, key=lambda d: (tall[d], abs(d)))
    return d if tall[d] < 0.94 * tall[0] else 0


def read(it, items):
    """One word cut out of its frame: its letters, what hides some of them, its shape and its colour. None when there is nothing to read."""
    import cv2, numpy as np
    img = cv2.imread(it["image"])
    if img is None:
        return None
    role, own = it.get("role") or "hero", it.get("fill")
    here = [o for o in items if o["image"] == it["image"] and o.get("fill") and o["fill"] != own]  # the other words of this frame
    if it.get("box"):
        (h, w), (x, y, bw, bh) = img.shape[:2], it["box"]
        q = 0.05 * bh  # a box drawn by eye can cut a letter
        img = img[max(0, int((y - q) * h)):int((y + bh + q) * h), max(0, int((x - q) * w)):int((x + bw + q) * w)]
    tall, k = len(img), min(3.0, max(1.0, 260 / max(1, len(img))))  # a video keeps colour at half its size: cut where it stands, the edges come out in steps
    img = cv2.resize(img, None, fx=k, fy=k, interpolation=cv2.INTER_CUBIC)
    m = letters(img, own, [bgr(o["fill"]) for o in here])
    if m is None:
        return None
    pic = cv2.resize(img, m.shape[::-1], interpolation=cv2.INTER_CUBIC)
    if it.get("box"):  # what fills a corner of the crop is the picture (a pale wall behind white words), not a letter
        for x, y in ((0, 0), (m.shape[1] - 1, 0), (0, len(m) - 1), (m.shape[1] - 1, len(m) - 1)):
            if m[y, x]:
                cv2.floodFill(m, None, (x, y), 0)
    # a brush word laid over the big word hides part of it, with the dark edge such a word has
    hid, meet = None, lambda a, b: a[0] < b[0] + b[2] and b[0] < a[0] + a[2] and a[1] < b[1] + b[3] and b[1] < a[1] + a[3]
    for o in here:
        if role == "hero" and (o.get("role") or "hero") != "hero" and it.get("box") and o.get("box") and meet(it["box"], o["box"]):
            q = letters(img, o["fill"], [bgr(own)] if own else ())
            if q is not None:
                q = cv2.dilate(q, np.ones((5, 5), np.uint8))
                hid = q if hid is None else hid | q
    ys, xs = np.where(m)
    if not len(ys) or min(np.ptp(ys), np.ptp(xs)) < 9:
        return None
    box = (slice(ys.min(), ys.max() + 1), slice(xs.min(), xs.max() + 1))
    open_ = m[box] if hid is None else m[box] & (1 - hid[box])
    if open_.sum() < 120:  # another word lies over nearly all of it
        return None
    colour = ink(pic[box], open_)
    deg = tilt(m[box]) if it["text"] == it["text"].upper() else 0
    if deg:
        m, hid = turn(m, deg), None if hid is None else turn(hid, deg)
        ys, xs = np.where(m)
        box = (slice(ys.min(), ys.max() + 1), slice(xs.min(), xs.max() + 1))
    m, hid = m[box], None if hid is None else hid[box]
    seen = m if hid is None else m & (1 - hid)
    return {"role": role, "text": it["text"], "pic": pic, "m": seen, "hid": hid, "px": len(m) * tall / len(pic), "shape": dict(shape(seen), width=m.shape[1] / m.shape[0]), "ink": colour}


def fit(im, h, w):
    import cv2
    k = min(h / im.shape[0], w / im.shape[1])
    return cv2.resize(im, (max(2, int(im.shape[1] * k)), max(2, int(im.shape[0] * k))), interpolation=cv2.INTER_AREA)


def label():
    return font_at({"file": os.path.join(FONTS, "InterTight-VF.ttf"), "weight": 650}, 17)


def ground(words):
    """What these words are drawn on (a word: its colours, B G R): of dark, light and grey, the one farthest in lightness from the word nearest to it."""
    tones = [sum(.114 * c[0] + .587 * c[1] + .299 * c[2] for c in w) / len(w) for w in words]
    return max((24, 225, 120), key=lambda g: min(abs(t - g) for t in tones))


def lockup(F, pair, words, fill, H, W):
    """A title in a pair of fonts, as the video sets it (kit/brush-title.cjs): the accent over the lower part of the big word, or across its middle
    and thinner with a line under them on its foot, each as tall as "sizes" in faces.json lets it be. A picture of H by W."""
    import cv2, numpy as np
    sizes = json.load(open(os.path.join(FONTS, "faces.json"), encoding="utf8"))["sizes"]
    K, put, top = 300, [], 0.0
    three = all(words.get(r) and pair.get(r) for r in ("accent", "sub"))
    for role in ("hero", "accent", "sub"):
        if not (words.get(role) and pair.get(role)):
            continue
        face, text = F[pair[role]], words[role]
        text = text.upper() if role in pair.get("caps", ()) else text.lower() if text.isupper() else text
        m = render_mask(face, text, 400)
        x0, up, x1, down = font_at(face, 400).getbbox(text, anchor="ls")
        rise = len(m) * -up / max(1, down - up)  # how much of the word stands over its line
        if role == "hero":
            k, y = K / rise, 0
        else:
            lo, hi = (sizes["reach"] - 0.06, sizes["reach"] + 0.05) if three and role == "accent" else sizes[role]  # across the middle it is thinner
            wide = put[0][0].shape[1] * (1.04 if role == "accent" else 0.6) / m.shape[1]
            k = max((lo + 0.02) * K / rise, min((hi - 0.01) * K / rise, wide))
            y = K - sizes["foot"] * k * len(m) if role == "sub" else ((1 - sizes["middle"]) * K - k * rise / 2 if three else (1 - sizes["reach"]) * K)
        m = cv2.resize(m * 255, (max(2, round(m.shape[1] * k)), max(2, round(len(m) * k))), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
        put.append((m, y, fill.get(role) or ["#ffffff"]))
        top = min(top, y)
    w, h = int(max(m.shape[1] for m, _, _ in put)) + 40, int(max(y + len(m) for m, y, _ in put) - top) + 40
    back = ground([[bgr(c) for c in stops] for _, _, stops in put])
    im = np.full((h, w, 3), back, np.float32)
    for m, y, stops in put:
        a, b = int(y - top) + 20, (w - m.shape[1]) // 2
        edge = np.zeros((h, w), np.float32)
        edge[a:a + len(m), b:b + m.shape[1]] = m
        soft = cv2.GaussianBlur(np.roll(edge, 4, 0), (0, 0), 11)[..., None]  # the shadow of kit/text-ink.cjs, and no outline
        c = np.array([bgr(c) for c in stops], np.float32)
        run = np.stack([np.interp(np.linspace(0, len(c) - 1, len(m)), range(len(c)), c[:, j]) for j in range(3)], 1)
        col = np.zeros((h, 1, 3), np.float32)
        col[a:a + len(m), 0] = run
        im = im * (1 - 0.35 * soft) * (1 - edge[..., None]) + col * edge[..., None]
    k, out = fit(im, H - 12, W - 12), np.full((H, W, 3), back, np.uint8)
    y, x = (H - len(k)) // 2, (W - k.shape[1]) // 2
    out[y:y + len(k), x:x + k.shape[1]] = k.clip(0, 255)
    return out


def lockups(q):
    """q: { words, fill, pairs: { id: { hero, accent, sub, caps } }, out: folder, crop: { image, box }, main: id, as: file }. Writes pair-<id>.jpg for
    each pair, and the main one beside the reel's own title with the colours under them."""
    import cv2, numpy as np
    from PIL import Image, ImageDraw
    F, done = faces(), {}
    for k, p in q["pairs"].items():
        done[k] = os.path.join(q["out"], "pair-%s.jpg" % k)
        cv2.imwrite(done[k], lockup(F, p, q["words"], q["fill"], 210, 420), [cv2.IMWRITE_JPEG_QUALITY, 88])
    H, W, p, half = 300, 560, q["pairs"][q["main"]], []
    if q.get("crop"):
        im = cv2.imread(q["crop"]["image"])
        (h, w), (x, y, bw, bh), g = im.shape[:2], q["crop"]["box"], 0.012
        side = 0.15  # the box holds the words that were matched, not the whole line: room for the rest of it
        half.append((fit(im[max(0, int((y - g) * h)):int((y + bh + g) * h), max(0, int((x - side) * w)):int((x + bw + side) * w)], H, W), "The reel"))
    half.append((lockup(F, p, q["words"], q["fill"], H, W), "Yours: " + " + ".join(dict.fromkeys(F[p[r]]["family"] for r in ("hero", "accent", "sub") if p.get(r)))))
    sheet = np.full((H + 76, W * len(half), 3), 14, np.uint8)
    for i, (im, _) in enumerate(half):
        y, x = (H - im.shape[0]) // 2, i * W + (W - im.shape[1]) // 2
        sheet[y:y + im.shape[0], x:x + im.shape[1]] = im
    pil = Image.fromarray(sheet[:, :, ::-1].copy())
    d, x = ImageDraw.Draw(pil), 12
    for i, (_, says) in enumerate(half):
        d.text((i * W + 12, H + 6), says, font=label(), fill=(225, 228, 234))
    for role in ("hero", "accent", "sub"):  # the colours of each role, running as the letters do
        c = q["fill"].get(role)
        if c and q["words"].get(role):
            rgb = [bgr(v)[::-1] for v in c]
            for j in range(28):
                d.line([(x, H + 40 + j), (x + 28, H + 40 + j)], fill=tuple(int(np.interp(j / 27 * (len(c) - 1), range(len(c)), [v[n] for v in rgb])) for n in range(3)))
            d.rectangle((x, H + 40, x + 28, H + 67), outline=(110, 114, 122))  # a dark colour shows on the dark sheet
            says = ROLES[role] + "  " + (c[0] if len(c) == 1 else c[0] + " to " + c[-1])
            d.text((x + 38, H + 44), says, font=label(), fill=(190, 195, 205))
            x += 62 + int(d.textlength(says, font=label()))
    pil.save(q["as"], quality=90)
    return {"pairs": done, "picture": q["as"]}


def pictures(folder, rows):
    """rank.jpg: the reference's word beside the four nearest of ours, a row for each role, for whoever chooses by eye."""
    import cv2, numpy as np
    from PIL import Image, ImageDraw
    H, W, P = 150, 520, 16
    type_ = label()

    def ours(face, text, fill):
        m = fit(render_mask(face, text, 300) * 255, H - 2 * P, W - 2 * P).astype(np.float32)[..., None] / 255
        stops = np.array([bgr(c) for c in fill], np.float32)
        down = np.stack([np.interp(np.linspace(0, len(stops) - 1, len(m)), range(len(stops)), stops[:, j]) for j in range(3)], 1)[:, None, :]
        back = ground([stops])
        return back * (1 - m) + down * m, back

    def cell(im, back, says):
        c = np.full((H + 30, W, 3), back, np.uint8)
        h, w = im.shape[:2]
        y, x = (H - h) // 2, (W - w) // 2
        c[y:y + h, x:x + w] = np.clip(im, 0, 255)
        c[H:] = 14
        pil = Image.fromarray(c[:, :, ::-1].copy())
        ImageDraw.Draw(pil).text((10, H + 5), says, font=type_, fill=(225, 228, 234))
        return np.asarray(pil)[:, :, ::-1]

    sheet = []
    for r in rows:
        line = [cell(fit(r["word"]["pic"], H, W), 14, "The reel: " + ROLES.get(r["role"], r["role"].replace("-", " ")))]
        line += [cell(*ours(f, r["word"]["text"], r["fill"]), f"{i + 1}. {f['id']}  {score}") for i, (f, score) in enumerate(r["near"])]
        sheet.append(np.hstack(line))
    cv2.imwrite(os.path.join(folder, "rank.jpg"), np.vstack(sheet), [cv2.IMWRITE_JPEG_QUALITY, 88])


def styles(items, folder=None, pick=None):
    """For each role: the faces, nearest first, and the colour of its letters from top to foot. pick: {role: face}, chosen by eye."""
    import numpy as np
    F, per = faces(), {}
    for w in filter(None, (read(it, items) for it in items)):
        w["far"] = {k: far(f, w)[0] for k, f in F.items()}
        per.setdefault(w["role"], []).append(w)
    out, rows = [], []
    for role, ws in per.items():
        mean = {k: float(np.mean([w["far"][k] for w in ws])) for k in F}
        order = sorted(F, key=lambda k: (k != (pick or {}).get(role), mean[k]))
        best = order[0]
        row = lambda k: {"font": k, "family": F[k]["family"], "kind": F[k]["kind"], "score": round(math.exp(-mean[k] / 4), 2)}
        # a title is seen with its words on it, so its colours come from the words that have one over them, when there are any
        src = [w for w in ws if w["hid"] is not None] or ws
        lead = max(src, key=lambda w: w["m"].size)
        src = [w for w in src if np.linalg.norm(w["ink"][0] - lead["ink"][0]) < 60]
        n = max(len(w["ink"]) for w in src)
        fill = [np.mean([w["ink"][j if len(w["ink"]) > 1 else 0] for w in src], axis=0) for j in range(n)]
        if n == 3:  # the bands it was read in sit inside the letter: carry the run on to its top and its foot
            fill = [fill[0] + (fill[0] - fill[1]) * 0.28, fill[1], fill[2] + (fill[2] - fill[1]) * 0.28]
        fill = ["#%02x%02x%02x" % tuple(int(round(min(255, max(0, v)))) for v in c[::-1]) for c in fill]
        say = lambda s: {k: round(float(s[k]), 2) for k in ("stroke", "width", "xheight", "slant", "rough")}
        odd = [w["text"] for w in ws if min(w["far"].values()) + 0.8 < w["far"][best]] if len(ws) > 1 else []  # words of two faces under one role come out as neither
        out.append({"role": role, "words": len(ws), "far": {k: round(v, 2) for k, v in mean.items()}, "best": row(best), "match": "matched" if mean[best] < MATCHED else "close" if mean[best] < CLOSE else "guess", "next": [row(k) for k in order[1:5]],
                    "fill": fill, "caps": all(w["text"] == w["text"].upper() for w in ws), "over": any(w["hid"] is not None for w in ws), "shape": {"reel": say(lead["shape"]), "ours": say(far(F[best], lead)[1] or lead["shape"])}, **({"odd": odd} if odd else {})})
        rows.append({"role": role, "word": lead, "near": [(F[k], row(k)["score"]) for k in order[:4]], "fill": fill})
    if folder and rows:
        pictures(folder, rows)
    return out


if __name__ == "__main__":
    a = argparse.ArgumentParser()
    a.add_argument("--json"); a.add_argument("--pictures"); a.add_argument("--pick", default="{}"); a.add_argument("--measure", help="all, or one face, { file, weight }: its traits"); a.add_argument("--lockups")
    a = a.parse_args()
    print(json.dumps(lockups(json.load(open(a.lockups, encoding="utf8"))) if a.lockups else {k: traits(f) for k, f in faces().items()} if a.measure == "all" else traits(json.loads(a.measure)) if a.measure else styles(json.load(open(a.json, encoding="utf8")), a.pictures, json.loads(a.pick))))
