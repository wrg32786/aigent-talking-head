#!/usr/bin/env python3
"""A captured web page as a card: what its picture holds, and the card that is shown for it. kit/page-card.mjs asks.

    python kit/page_card.py read <picture> [--words]     what the picture holds
    python kit/page_card.py make <spec.json>             the card, as a picture

A page is a flat ground with lines of text on it. Its header ends under its first big picture (the hero). A page with no picture has a head of its own: its
bar and its name, the lines before its body text. Three or more small lines that follow each other are body text, and a picture that is mostly body text is a
wall of text. The words are read when rapidocr is there (kit/scene_look.py), else "words" is null.
In: a picture of a page. For make: { picture, out, size: [w, h], free: [x0, y0, x1, y1], crop: [x, y, w, h] or null, fill (a split screen: the crop covers it all), logo: [x, y, w, h] or null, name, address,
    colors: { ground, panel, line, name, small }, faces: { name: { file, weight }, small: { file, weight } } }, all colors and fonts from the look of the reel
Out: one JSON line. read: { w, h, page, hero, header, head, logo, wall, words } with boxes in pixels as [x, y, w, h], or { error }. head: the heights at which
     the head of a page with no picture can be cut, under each of its lines, the last one under all of it; null with a picture or with no head.
     make: { content: [x0, y0, x1, y1] }
"""
import json, os, sys
import cv2
import numpy as np

A = 540  # every picture is looked at this wide


def lines_of(im):
    """Each run of rows with ink on it: a line of text, a picture, or something else. Returns (the lines, how much of the picture is plain ground)."""
    q = (im >> 4).astype(np.int32)
    q = q[..., 0] * 256 + q[..., 1] * 16 + q[..., 2]
    vals, n = np.unique(q, return_counts=True)
    g = int(vals[n.argmax()])
    ink = np.abs(im.astype(np.int32) - (np.array([g >> 8 & 15, g >> 4 & 15, g & 15]) * 16 + 8)).max(2) > 40
    rows, runs, a = ink.mean(1) > 0.004, [], None
    for y in range(len(rows) + 1):
        on = y < len(rows) and rows[y]
        if on and a is None:
            a = y
        if not on and a is not None:
            if runs and a - runs[-1][1] <= 3:  # a dot or a tail under the line is the same line
                runs[-1][1] = y
            else:
                runs.append([a, y])
            a = None
    out = []
    for a, b in runs:
        cols = np.where(ink[a:b].any(0))[0]
        x0, x1 = int(cols[0]), int(cols[-1]) + 1
        fill, tall = ink[a:b, x0:x1].mean(), b - a
        # a picture has many colors. A panel is one color, and so is a box with text in it, which is most of it
        varied = cv2.cvtColor(im[a:b, x0:x1], cv2.COLOR_BGR2GRAY).std() >= 18 and np.unique(q[a:b, x0:x1], return_counts=True)[1].max() <= 0.72 * (b - a) * (x1 - x0)
        kind = "picture" if tall >= 0.16 * A and fill >= 0.5 and varied else "text" if 5 <= tall <= 0.11 * A and fill <= 0.45 else "other"  # taller than a button
        out.append({"y0": a, "y1": b, "x0": x0, "x1": x1, "kind": kind, "ink": ink[a:b, x0:x1]})
    return out, float(n.max()) / q.size


def body_of(L):
    """The lines that are body text: three or more of about one height that follow each other closely."""
    out, run = [], []
    for l in L + [None]:
        p = run[-1] if run else None
        if l and l["kind"] == "text" and (not p or (l["y0"] - p["y1"] <= 1.3 * max(l["y1"] - l["y0"], p["y1"] - p["y0"]) and 0.6 <= (l["y1"] - l["y0"]) / (p["y1"] - p["y0"]) <= 1.67)):
            run.append(l)
            continue
        if len(run) >= 3:
            out += run
        run = [l] if l and l["kind"] == "text" else []
    return out


def logo_of(L):
    """A solid square mark in the bar at the top of the page, left of its name: [x0, y0, x1, y1], or None."""
    bar = L[0] if L and L[0]["y0"] < 0.15 * A and L[0]["y1"] - L[0]["y0"] <= 0.12 * A else None
    if not bar:
        return None
    tall = bar["y1"] - bar["y0"]
    n, _, st, _ = cv2.connectedComponentsWithStats(bar["ink"].astype(np.uint8), 8)
    marks = [s for s in st[1:n] if s[3] >= max(14, 0.6 * tall) and 0.75 <= s[2] / s[3] <= 1.33 and s[4] >= 0.6 * s[2] * s[3] and bar["x0"] + s[0] < 0.5 * A]
    if not marks:
        return None
    x, y, w, h = min(marks, key=lambda s: s[0])[:4]
    return [bar["x0"] + int(x), bar["y0"] + int(y), bar["x0"] + int(x + w), bar["y0"] + int(y + h)]


def read(path, words=False):
    src = cv2.imread(path)
    if src is None:
        return {"error": "that picture cannot be read"}
    h0, w0 = src.shape[:2]
    k = A / w0
    im = cv2.resize(src, (A, max(1, round(h0 * k))), interpolation=cv2.INTER_AREA)
    H = im.shape[0]
    L, ground = lines_of(im)
    body = body_of(L)
    first = body[0]["y0"] if body else H
    # the hero: the first big picture, near the top and before any body text
    hero = next((l for l in L if l["kind"] == "picture" and l["y0"] < min(first, 1.2 * A)), None)
    pictures = sum(l["y1"] - l["y0"] for l in L if l["kind"] == "picture")
    # the head of a page with no picture: what stands before its body text, no taller than most of its width. It is cut in the room under a line. A blank
    # band as tall as a banner does not count in that height: a video taken off the page leaves one, and the strip leaves it out (strip; lap5e)
    gaps = [(m["y0"], m["y0"] - l["y1"]) for l, m in zip(L, L[1:]) if m["y0"] - l["y1"] >= 0.15 * A]
    lost = lambda y: sum(g - 16 for at, g in gaps if at <= y)
    top = [l for l in L if l["y1"] <= first and l["y1"] - lost(l["y0"]) <= 0.8 * A] if body and not hero else []
    after = lambda l: min([m["y0"] for m in L if m["y0"] >= l["y1"]] or [H])
    head = [l["y1"] + min((after(l) - l["y1"]) / 2, 0.04 * A) for l in top] if len(top) >= 2 and top[-1]["y1"] >= 0.12 * A else None
    px = lambda v: int(round(v / k))
    box = lambda x0, y0, x1, y1: [px(x0), px(y0), px(x1 - x0), px(y1 - y0)]
    out = {
        "w": w0, "h": h0,
        "page": bool(ground >= 0.25 and sum(l["kind"] == "text" for l in L) >= 3),
        "hero": box(hero["x0"], hero["y0"], hero["x1"], hero["y1"]) if hero else None,
        "header": min(h0, px(hero["y1"] + 6)) if hero else None,
        "head": [min(h0, px(y)) for y in head] if head else None,
        "logo": (lambda m: box(*m) if m else None)(logo_of(L)),
        "wall": bool(len(body) >= 6 and sum(l["y1"] - l["y0"] for l in body) >= 0.12 * H and body[-1]["y1"] - body[0]["y0"] >= 0.3 * H and pictures < 0.15 * H),
        "words": None,
    }
    if words:
        try:
            sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
            import scene_look as SL
            got = SL.lines(src, 0.5)
            out["words"] = None if got is None else [{"text": l["text"], "box": [round(l["box"][0] * w0), round(l["box"][1] * h0), round(l["box"][2] * w0), round(l["box"][3] * h0)]} for l in got]
        except Exception:
            pass  # no reader here: the picture is still measured
    return out


def face(f, px):
    """A face of the reel at a size. A variable font gets the weight the look has it in."""
    from PIL import ImageFont
    font = ImageFont.truetype(f["file"], max(8, round(px * (f.get("size") or 100) / 100)))
    try:
        font.set_variation_by_axes([min(a["maximum"], max(a["minimum"], f.get("weight") or a["default"])) if a["name"] in ("Weight", b"Weight") else a["default"] for a in font.get_variation_axes()])
    except Exception:
        pass  # one weight only
    return font


def rounded(im, r):
    from PIL import Image, ImageDraw
    m = Image.new("L", im.size, 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, im.width - 1, im.height - 1], r, fill=255)
    return m


def strip(src, crop):
    """The part of the capture a card shows, with its blank bands taken out: rows of one colour at its top and at its foot, and a band of them inside it
    as tall as a banner (lap5e: a video taken off the page leaves a blank band where it was; the strip starts at the page's own bar or name)."""
    from PIL import Image
    x, y, w, h = crop
    im = src.crop((x, y, x + w, y + h))
    a = np.asarray(im.convert("RGB")).astype(np.int16)
    m = a.mean(axis=1)  # a row with something on it: not all one grey, white or near black (a picture of one colour is something)
    busy = ((a.max(axis=1) - a.min(axis=1)).max(axis=1) > 12) | ((m.max(axis=1) - m.min(axis=1)) > 14)
    if not busy.any():
        return im
    rows = np.where(busy)[0]
    keep, run, band, edge = [], [], max(160, round(0.3 * h)), 28  # edge: the page's own margin kept round what is on it
    for r in range(max(0, rows[0] - edge), min(h, rows[-1] + 1 + edge)):
        if busy[r]:
            if len(run) >= band:  # a blank band as tall as a banner: a gap of a line is left of it
                run = run[:32]
            keep += run + [r]
            run = []
        else:
            run.append(r)
    keep += run[:edge]
    out = Image.new("RGB", (w, len(keep)))
    out.paste(Image.fromarray(np.asarray(im.convert("RGB"))[keep]), (0, 0))
    return out


def fill(spec, W, H, crop, src):
    """The head of the page over the whole panel, all of it: as wide as the panel when it fits, else fitted in its height and centred, with the page's own
    color beside it. Its top starts under the app's top bar (the top of free, which leaves room for the 8 percent a still grows), with the color of the page's
    own top above it, so its name bar is never under the bar. Loop 4d: a phone-tall capture fitted whole into the top half was a card 45 percent as wide, on
    dark ground; lap3b: the head of a phone-tall page as wide as the panel ran past its seam and showed half the name, then the byline. Only for a head too
    tall to read framed: a strip of a page is a card on the ground of the look (make; lap5e: a short strip with the page's white over it was a bare bar)."""
    from PIL import Image
    w, h = src.size
    x0, top, x1, y1 = spec["free"]  # what must be read stays in free: the page runs on under it to the seam
    k = min(W / w, max(1, H - round(top)) / h)  # the whole head in the panel: as wide as it, or as tall as its room
    big = src.resize((max(1, round(w * k)), max(1, round(h * k))), Image.LANCZOS)
    color = lambda b: tuple(int(v) for v in np.median(np.array(b).reshape(-1, 3), axis=0))
    im = Image.new("RGB", (W, H), color(big.crop((0, 0, big.width, max(1, round(4 * k))))))  # the color of the page's own top: above it, and beside it when it is fitted
    if big.height < H - top:
        im.paste(color(big.crop((0, big.height - max(1, round(4 * k)), big.width, big.height))), (0, round(top) + big.height, W, H))
    left = (W - big.width) // 2
    im.paste(big.crop((0, 0, big.width, min(big.height, H - round(top)))), (left, round(top)))
    os.makedirs(os.path.dirname(os.path.abspath(spec["out"])), exist_ok=True)
    tmp = spec["out"] + ".tmp.jpg"
    im.save(tmp, quality=92)
    os.replace(tmp, spec["out"])
    return {"content": [round(max(x0, left)), round(top), round(min(x1, left + big.width)), round(min(y1, top + big.height))],
            "picture": [left, round(top), left + big.width, min(H, round(top) + big.height)]}  # where the page's own picture lies: a title stands on it or off it


def make(spec):
    from PIL import Image, ImageDraw, ImageFilter
    W, H = spec["size"]
    x0, y0, x1, y1 = spec["free"]
    C, F, crop = spec["colors"], spec["faces"], spec.get("crop")
    fw, fh = x1 - x0, y1 - y0
    im = Image.new("RGB", (W, H), C["ground"])
    d = ImageDraw.Draw(im)
    src = Image.open(spec["picture"]).convert("RGB")
    piece = strip(src, crop) if crop else None
    # a split screen: a strip of the page is a card on the ground of the look, framed, so it never reads as a bare white bar (lap5e); a head too tall to
    # read framed fills the half, as a page in a real split screen (Loop 4d)
    if spec.get("fill") and crop and piece.width * min(fw / piece.width, fh / piece.height) < 0.65 * W:
        return fill(spec, W, H, crop, piece)
    address, words = str(spec.get("address") or "").strip(), str(spec.get("name") or "").split()
    size = lambda p: p.size if hasattr(p, "size") else (d.textlength(p[0], font=p[1]), p[1].size)

    def lay(u):
        """What stands over each other at this size: [(a picture or (text, font, color), the room under it)]."""
        parts, apx = [], 4.4 * u
        small = face(F["small"], apx)
        while address and small.getlength(address) > fw * 0.9 and apx > 10:  # a long address is set smaller, never cut
            apx *= 0.92
            small = face(F["small"], apx)
        if crop:
            w, h = piece.size
            k = min(fw / w, (fh - (3 * u + small.size if address else 0)) / h)
            parts.append((piece.resize((max(1, round(w * k)), max(1, round(h * k))), Image.LANCZOS), 3 * u))
        else:
            if spec.get("logo"):
                x, y, w, h = spec["logo"]
                parts.append((src.crop((x, y, x + w, y + h)).resize((round(20 * u), round(20 * u * h / w)), Image.LANCZOS), 4 * u))
            px = 12 * u
            while True:  # the name in up to three lines, as big as it fits
                big, rows = face(F["name"], px), [""]
                for word in words:
                    if rows[-1] and big.getlength(rows[-1] + " " + word) > fw * 0.86:
                        rows.append(word)
                    else:
                        rows[-1] = (rows[-1] + " " + word).strip()
                if px < 3 * u or (len(rows) <= 3 and all(big.getlength(r) <= fw * 0.86 for r in rows)):
                    break
                px *= 0.92
            parts += [((r, big, C["name"]), 0.18 * big.size) for r in rows if r]
            if parts:
                parts[-1] = (parts[-1][0], 3 * u)
        if address:
            parts.append(((address, small, C["small"]), 0))
        return parts

    u = min(fw, fh * 1.5) / 100
    for _ in range(16):  # smaller until it is all inside the free part
        parts, pad = lay(u), 0 if crop else 6 * u
        tall = sum(size(p)[1] + gap for p, gap in parts) - (parts[-1][1] if parts else 0)
        wide = max([size(p)[0] for p, _ in parts] or [0])
        if tall + 2 * pad <= fh and wide + 2 * pad <= fw:
            break
        u *= 0.92
    y = y0 + (fh - tall) / 2
    box = [(x0 + x1 - wide) / 2 - pad, y - pad, (x0 + x1 + wide) / 2 + pad, y + tall + pad]
    if not crop and parts:  # a card of its own: a panel under the name
        d.rounded_rectangle(box, 4 * u, fill=C["panel"], outline=C["line"], width=max(2, round(0.3 * u)))
    picture = None
    for p, gap in parts:
        w, h = size(p)
        x = round((x0 + x1 - w) / 2)
        if hasattr(p, "size"):  # the page, or its mark: rounded, the page with a soft shadow under it
            r = round((2.4 if crop else 4) * u)
            if crop:
                sh = Image.new("RGBA", (w + round(12 * u), h + round(12 * u)), (0, 0, 0, 0))
                ImageDraw.Draw(sh).rounded_rectangle([round(6 * u), round(7 * u), round(6 * u) + w, round(7 * u) + h], r, fill=(0, 0, 0, 150))
                sh = sh.filter(ImageFilter.GaussianBlur(2.5 * u))
                im.paste(sh, (x - round(6 * u), round(y) - round(6 * u)), sh)
            im.paste(p, (x, round(y)), rounded(p, r))
            if crop:
                d.rounded_rectangle([x, round(y), x + w - 1, round(y) + h - 1], r, outline=C["line"], width=max(2, round(0.25 * u)))
                picture = [x, round(y), x + w, round(y) + h]  # where the page's own picture lies: a title stands on it or off it
        else:
            b = d.textbbox((0, 0), p[0], font=p[1])
            d.text((x - b[0], round(y) - b[1] + (h - (b[3] - b[1])) / 2), p[0], font=p[1], fill=p[2])
        y += h + gap
    os.makedirs(os.path.dirname(os.path.abspath(spec["out"])), exist_ok=True)
    tmp = spec["out"] + ".tmp.jpg"
    im.save(tmp, quality=92)
    os.replace(tmp, spec["out"])
    return {"content": [round(v) for v in box], **({"picture": picture} if picture else {})}


if __name__ == "__main__":
    try:
        if sys.argv[1] == "read":
            print(json.dumps(read(sys.argv[2], "--words" in sys.argv)))
        else:
            with open(sys.argv[2], encoding="utf-8") as f:
                print(json.dumps(make(json.load(f))))
    except Exception as e:  # the caller gets one line it can pass on
        print(json.dumps({"error": f"{type(e).__name__}: {e}"}))
        sys.exit(1)
