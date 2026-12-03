#!/usr/bin/env python3
"""Pictures for real logos and matched mascots (kit/logo-fetch.mjs and kit/mascot.mjs call this; each prints one JSON line).

  brand_art.py clean <in> <out.png>
      a logo as a trimmed PNG: a solid background (every corner the same colour) becomes transparent
  brand_art.py mascot <video> <out dir> <slug> --times 0.5,8.6 [--bbox x,y,w,h]
      the clearest view of a character near those times, rebuilt on its own pixel grid: <slug>.png (sprite sheet),
      <slug>.svg (one rect per pixel run), <slug>-ref.png (the reference crop), <slug>-compare.png (the two side by side)
      and <slug>.json (grid, palette, frames, similarity). bbox is in fractions of the frame.
"""
import argparse
import json
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw

MAX_COLOURS = 16


def lab(rgb):
    """real Lab units (OpenCV's 8-bit Lab is scaled)"""
    a = np.asarray(rgb, np.float32) / 255.0
    return cv2.cvtColor(a.reshape(-1, 1, 3) if a.ndim < 3 else a, cv2.COLOR_RGB2LAB).reshape(a.shape)


def dist(a, b):
    return np.linalg.norm(a - b, axis=-1)


# ---------- logos ----------
def clean(im):
    """(RGBA picture, facts). shortcut: only the background joined to the corners goes (the hole in an "o" keeps it),
    upgrade with a cut-out model if logos with closed counters on a solid colour turn out common."""
    im = im.convert("RGBA")
    if max(im.size) > 2048:
        im.thumbnail((2048, 2048), Image.LANCZOS)
    a = np.array(im)
    h, w = a.shape[:2]
    clear, cut = float((a[..., 3] < 128).mean()) > 0.02, False
    if not clear:
        k = max(2, min(h, w) // 40)
        corners = [a[:k, :k, :3], a[:k, -k:, :3], a[-k:, :k, :3], a[-k:, -k:, :3]]
        mid = np.array([np.median(c.reshape(-1, 3), axis=0) for c in corners], np.float32)
        if np.ptp(mid, axis=0).max() <= 14 and max(c.reshape(-1, 3).std(axis=0).max() for c in corners) <= 10:
            bg = np.median(mid, axis=0)
            pad = cv2.copyMakeBorder(np.ascontiguousarray(a[..., :3]), 1, 1, 1, 1, cv2.BORDER_CONSTANT, value=[float(x) for x in bg])
            mask = np.zeros((h + 4, w + 4), np.uint8)
            cv2.floodFill(pad, mask, (0, 0), 0, (22,) * 3, (22,) * 3, 4 | (255 << 8) | cv2.FLOODFILL_FIXED_RANGE | cv2.FLOODFILL_MASK_ONLY)
            gone = mask[2:-2, 2:-2] > 0
            if 0.02 < gone.mean() < 0.985:
                cut = True
                # soft edge: how far each edge pixel is from the background, against the solid colour next to it
                rgb = a[..., :3].astype(np.float32)
                d = np.linalg.norm(rgb - bg, axis=2)
                full = cv2.dilate(d, np.ones((7, 7), np.uint8))
                near = cv2.dilate(gone.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
                al = np.where(near, np.clip(d / np.maximum(full, 1), 0, 1), 1.0)
                al[gone] = 0
                rgb = np.where((al > 0.02)[..., None], (rgb - (1 - al[..., None]) * bg) / np.maximum(al[..., None], 0.02), rgb)
                a = np.dstack([np.clip(rgb, 0, 255), al * 255]).round().astype(np.uint8)
    on = a[..., 3] > 40
    if not on.any():
        raise ValueError("an empty picture")
    ys, xs = np.where(on.any(1))[0], np.where(on.any(0))[0]
    a = a[ys[0]:ys[-1] + 1, xs[0]:xs[-1] + 1]
    al = a[..., 3].astype(np.float32) / 255
    lum = float(((a[..., :3] @ np.array([0.299, 0.587, 0.114])) * al).sum() / al.sum())
    # GitHub's own picture for an account without one: a 5 x 5 pattern in one colour on #f0f0f0
    ident = im.size[0] == im.size[1] and im.getpixel((0, 0))[:3] == (240, 240, 240) and len(im.getcolors(1 << 20) or range(9)) <= 2
    hsv = cv2.cvtColor(np.ascontiguousarray(a[..., :3]), cv2.COLOR_RGB2HSV)
    vivid = a[..., :3][(al > 0.5) & (hsv[..., 1] > 90) & (hsv[..., 2] > 90)]
    out = Image.fromarray(a, "RGBA")
    return out, {"colour": hexc(int(v) for v in np.median(vivid, axis=0)) if len(vivid) > 0.15 * (al > 0.5).sum() else None, "w": out.width, "h": out.height, "transparent": clear or cut, "cut": cut, "placeholder": ident,
                 "tone": "light" if lum > 165 else "dark" if lum < 75 else "mid"}


# ---------- mascots ----------
def find_body(rgb):
    """the largest flat, saturated blob that stands out from what is round it: (x0, y0, x1, y1, its colour in Lab) or None"""
    s = 540 / rgb.shape[1]
    sm = cv2.resize(rgb, None, fx=s, fy=s, interpolation=cv2.INTER_AREA) if s < 1 else rgb
    s = min(s, 1)
    H, W = sm.shape[:2]
    hsv, L = cv2.cvtColor(sm, cv2.COLOR_RGB2HSV), lab(sm)
    vivid = (hsv[..., 1] > 90) & (hsv[..., 2] > 70)
    q = (sm >> 4).astype(np.int32)
    key = (q[..., 0] << 8 | q[..., 1] << 4 | q[..., 2])[vivid]
    if not key.size:
        return None
    best, top = None, np.argsort(-np.bincount(key, minlength=4096))[:24]
    for k in top:
        c = lab(np.array([[(k >> 8 & 15) * 16 + 8, (k >> 4 & 15) * 16 + 8, (k & 15) * 16 + 8]], np.uint8))[0]
        n, lb, st, _ = cv2.connectedComponentsWithStats((dist(L, c) < 13).astype(np.uint8), connectivity=4)
        for i in range(1, n):
            x, y, w, h, area = st[i]
            if area < 0.0006 * H * W or min(w, h) < 14 or not 0.35 < w / h < 3 or area / (w * h) < 0.3:
                continue
            if x < 2 or y < 2 or x + w > W - 2 or y + h > H - 2:
                continue
            m = lb[y:y + h, x:x + w] == i
            px = L[y:y + h, x:x + w][m]
            if px.std(axis=0).max() > 6:
                continue
            p = 6
            y0, x0 = max(0, y - p), max(0, x - p)
            box = np.zeros((min(H, y + h + p) - y0, min(W, x + w + p) - x0), np.uint8)
            box[y - y0:y - y0 + h, x - x0:x - x0 + w] = m
            ring = (cv2.dilate(box, np.ones((9, 9), np.uint8)) > 0) & (cv2.dilate(box, np.ones((5, 5), np.uint8)) == 0)
            c2 = np.median(px, axis=0)
            con = float(np.median(dist(L[y0:y0 + box.shape[0], x0:x0 + box.shape[1]][ring], c2)))
            score = area * min(con, 80) * float(np.hypot(*c2[1:]))
            if con > 22 and (best is None or score > best[0]):
                best = (score, (x, y, x + w, y + h), c2)
    if best is None:
        return None
    x0, y0, x1, y1 = [v / s for v in best[1]]
    return x0, y0, x1, y1, best[2]


def outline(m):
    """tight box of a mask, ignoring stray pixels"""
    ys, xs = np.where(m.sum(1) >= max(2, 0.03 * m.shape[1]))[0], np.where(m.sum(0) >= max(2, 0.03 * m.shape[0]))[0]
    return (xs[0], ys[0], xs[-1] + 1, ys[-1] + 1) if len(xs) > 3 and len(ys) > 3 else None


def biggest(m):
    n, lb, st, _ = cv2.connectedComponentsWithStats(m.astype(np.uint8), connectivity=4)
    return lb == 1 + int(np.argmax(st[1:, 4])) if n > 1 else m


def solid(body):
    """a mask with its holes filled (eyes and mouth are part of the character)"""
    m = cv2.copyMakeBorder((~body).astype(np.uint8), 1, 1, 1, 1, cv2.BORDER_CONSTANT, value=1)
    cv2.floodFill(m, None, (0, 0), 2)
    return m[1:-1, 1:-1] != 2


def cut_out(rgb, bbox=None):
    """(crop, mask of the character in it, its box on the frame) or None. Without a box the character is its body colour and what
    that encloses. shortcut: a part in another colour outside the body (a hat) needs the box, upgrade when one turns up."""
    H, W = rgb.shape[:2]
    if bbox:
        x, y, w, h = bbox
        x0, y0, x1, y1 = [int(round(v)) for v in (x * W, y * H, (x + w) * W, (y + h) * H)]
        x0, y0, x1, y1 = max(0, x0), max(0, y0), min(W, x1), min(H, y1)
        crop = rgb[y0:y1, x0:x1]
        if min(crop.shape[:2]) < 12:
            return None
        L = lab(crop)
        edge = np.concatenate([L[0], L[-1], L[:, 0], L[:, -1]])
        _, _, c = cv2.kmeans(edge, min(4, len(edge)), None, (3, 20, 1.0), 3, cv2.KMEANS_PP_CENTERS)
        m = solid(biggest(np.min([dist(L, k) for k in c], axis=0) > 16))
    else:
        b = find_body(rgb)
        if not b:
            return None
        p = 8
        x0, y0, x1, y1 = max(0, int(b[0]) - p), max(0, int(b[1]) - p), min(W, int(b[2]) + p), min(H, int(b[3]) + p)
        crop = rgb[y0:y1, x0:x1]
        m = solid(biggest(dist(lab(crop), b[4]) < 22))
    o = outline(m)
    if not o or min(o[2] - o[0], o[3] - o[1]) < 12:
        return None
    return crop[o[1]:o[3], o[0]:o[2]], m[o[1]:o[3], o[0]:o[2]], (x0 + o[0], y0 + o[1], x0 + o[2], y0 + o[3])


def grids_of(crop, mask):
    """[(columns, rows, how well the edges sit on that grid, up to 1)]. The character fills its box, so a grid is a whole
    number of square cells; on the right one the colour edges fall on cell lines, and on a finer one they fall there by luck."""
    L = lab(cv2.GaussianBlur(crop, (3, 3), 0))
    L = np.where(mask[..., None], L, np.array([-60, 0, 0], np.float32))
    h, w = mask.shape
    def energy(ax):
        e = np.linalg.norm(np.diff(L, axis=ax), axis=2)
        return np.where(e > 6, e, 0).sum(axis=1 - ax)
    ex, ey = energy(1), energy(0)
    out = []
    for n in range(4, 65):
        cx = w / n
        m = round(h / cx)
        if cx < 3 or m < 3 or not 0.88 < (h / m) / cx < 1.14:
            continue
        hit = tot = luck = 0.0
        for e, c, k in ((ex, cx, n), (ey, h / m, m)):
            pos = np.arange(1, len(e) + 1)
            tol = max(1.5, 0.12 * c)
            inner = (pos > tol) & (pos < len(e) + 1 - tol)
            on = np.abs(pos / c - np.round(pos / c)) * c <= tol
            hit += e[inner & on].sum()
            tot += e[inner].sum()
            luck += e[inner].sum() * on[inner].mean()
        out.append((n, m, float((hit - luck) / tot) if tot else 0.0))
    return out


def palette(cols, weight=None):
    """colours merged until there are at most 16: (palette, index of each colour)"""
    L, step = lab(cols[:, None, :]).reshape(-1, 3), 11
    while True:
        heads, idx = [], np.zeros(len(L), int)
        near = [int((dist(L, x) < step).sum()) for x in L]
        for i in np.argsort(-np.array(near), kind="stable"):
            for k, j in enumerate(heads):
                if dist(L[i], L[j]) < step:
                    idx[i] = k
                    break
            else:
                idx[i] = len(heads)
                heads.append(i)
        if len(heads) <= MAX_COLOURS:
            return [tuple(int(v) for v in np.median(cols[idx == k], axis=0)) for k in range(len(heads))], idx
        step *= 1.25


def sprite(crop, mask, n, m):
    """the character on its n x m grid: (cells, -1 for clear, else the colour's number; palette)"""
    h, w = mask.shape
    cells, cols, at = np.full((m, n), -1, int), [], []
    for j in range(m):
        for i in range(n):
            def span(k, c):
                a, b = int(np.floor((k + 0.28) * c)), int(np.ceil((k + 0.72) * c))
                return slice(a, max(a + 1, b))
            s = (span(j, h / m), span(i, w / n))
            if mask[s].mean() > 0.5:
                cols.append(np.median(crop[s].reshape(-1, 3), axis=0))
                at.append((j, i))
    if not cols:
        return cells, []
    pal, idx = palette(np.array(cols, np.uint8))
    for (j, i), k in zip(at, idx):
        cells[j, i] = k
    return cells, pal


def eyes_of(cells, pal):
    """the two eyes as [x, y, w, h] cells: a level pair of small dark patches inside the character"""
    main = int(np.bincount(cells[cells >= 0]).argmax())
    dark = np.array([lab(np.array([[c]], np.uint8))[0, 0, 0] < 35 for c in pal])
    if dark[main]:
        return main, []
    m = np.where(cells >= 0, np.append(dark, False)[cells], False)
    n, _, st, _ = cv2.connectedComponentsWithStats(m.astype(np.uint8), connectivity=4)
    e = [[int(v) for v in st[i][:4]] for i in range(1, n) if st[i][4] == st[i][2] * st[i][3]]
    ok = len(e) == 2 and e[0][1:] == e[1][1:] and e[0][1] < cells.shape[0] * 0.6
    return main, sorted(e) if ok else []


def rects(cells):
    """one [x, y, w, colour] per run of the same colour"""
    out = []
    for j, row in enumerate(cells):
        i = 0
        while i < len(row):
            k = i
            while k < len(row) and row[k] == row[i]:
                k += 1
            if row[i] >= 0:
                out.append([i, j, k - i, int(row[i])])
            i = k
    return out


def frames_of(cells, pal):
    """the poses: [{ name, cells, lids (blink bars), smile (^ points) }]. Blink and happy need eyes to be found."""
    fr = [{"name": "open", "cells": cells, "lids": [], "smile": []}]
    main, eyes = eyes_of(cells, pal)
    if eyes:
        shut, ink = cells.copy(), int(cells[eyes[0][1], eyes[0][0]])
        for x, y, w, h in eyes:
            shut[y:y + h, x:x + w] = main
        fr.append({"name": "blink", "cells": shut, "lids": [[x, y + h * 0.55, w, h * 0.25, ink] for x, y, w, h in eyes], "smile": []})
        fr.append({"name": "happy", "cells": shut, "lids": [], "smile": [[[x + w / 2 - 0.8 * w, y + h * 1.1], [x + w / 2, y + h * 0.1], [x + w / 2 + 0.8 * w, y + h * 1.1], 0.42 * w, ink] for x, y, w, h in eyes]})
    return fr


def hexc(c):
    return "#%02x%02x%02x" % tuple(c)


def svg_of(frames, pal):
    """the open pose is what shows; file.svg#blink and file.svg#happy show the others"""
    m, n = frames[0]["cells"].shape
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{n}" height="{m}" viewBox="0 0 {n} {m}" shape-rendering="crispEdges">']
    for k, f in enumerate(frames):
        ox = k * (n + 1)
        if k:
            out.append(f'<view id="{f["name"]}" viewBox="{ox} 0 {n} {m}"/>')
        out += [f'<rect x="{x + ox}" y="{y}" width="{w}" height="1" fill="{hexc(pal[c])}"/>' for x, y, w, c in rects(f["cells"])]
        out += [f'<rect x="{x + ox:g}" y="{y:g}" width="{w:g}" height="{h:g}" fill="{hexc(pal[c])}"/>' for x, y, w, h, c in f["lids"]]
        out += [f'<path shape-rendering="auto" fill="none" stroke="{hexc(pal[c])}" stroke-width="{t:g}" d="M{a[0] + ox:g} {a[1]:g}L{b[0] + ox:g} {b[1]:g}L{d[0] + ox:g} {d[1]:g}"/>' for a, b, d, t, c in f["smile"]]
    return "\n".join(out) + "\n</svg>\n"


def png_of(frames, pal, s):
    """the sprite sheet: the poses side by side, s pixels per cell"""
    m, n = frames[0]["cells"].shape
    im = Image.new("RGBA", (n * s * len(frames), m * s))
    d = ImageDraw.Draw(im)
    for k, f in enumerate(frames):
        def box(x, y, w, h, c):
            d.rectangle([round((x + k * n) * s), round(y * s), round((x + w + k * n) * s) - 1, round((y + h) * s) - 1], fill=pal[c] + (255,))
        for x, y, w, c in rects(f["cells"]):
            box(x, y, w, 1, c)
        for r in f["lids"]:
            box(*r)
        for a, b, e, t, c in f["smile"]:
            d.line([((x + k * n) * s, y * s) for x, y in (a, b, e)], fill=pal[c] + (255,), width=max(1, round(t * s)), joint="curve")
    return im


def likeness(crop, mask, cells, pal):
    """(similarity, shape, colour), each 0 to 1, the sprite laid over the reference crop pixel by pixel"""
    h, w = mask.shape
    up = cv2.resize(cells.astype(np.int16), (w, h), interpolation=cv2.INTER_NEAREST)
    on, both, any_ = up >= 0, (up >= 0) & mask, (up >= 0) | mask
    if not both.any():
        return 0.0, 0.0, 0.0
    d = np.clip(dist(lab(crop), lab(np.array(pal, np.uint8)[None])[0][np.where(on, up, 0)]) / 100, 0, 1)
    return tuple(round(float(v), 3) for v in (1 - np.where(both, d, 1.0)[any_].mean(), both.sum() / any_.sum(), 1 - d[both].mean()))


def rebuild(crop, mask):
    def on(n, m, fit, pixel):
        cells, pal = sprite(crop, mask, n, m)
        return {"cells": cells, "pal": pal, "grid": [n, m], "fit": round(max(0.0, fit), 3), "pixel": pixel, "like": likeness(crop, mask, cells, pal) if pal else (0.0, 0.0, 0.0)}
    # half the true grid also has its lines on edges, so what it looks like decides between the grids that fit
    gs = grids_of(crop, mask)
    top = max((g[2] for g in gs), default=0)
    tries = [on(*g, True) for g in gs if g[2] > max(0.2, top - 0.25)]
    best = max(tries, key=lambda r: r["fit"] + 2 * r["like"][0], default=None)
    if best and best["like"][0] > 0.8:
        return best
    n = max(4, min(64, mask.shape[1] // 3))  # not pixel art: a fine grid keeps its outline
    return on(n, max(3, round(mask.shape[0] * n / mask.shape[1])), top, False)


def read_frames(video, times):
    """frames from 0.2 s before to 0.2 s after each time"""
    cap = cv2.VideoCapture(str(video))
    if not cap.isOpened():
        raise ValueError("cannot read that video")
    for t in sorted({round(max(0, t + k * 0.067), 3) for t in times for k in range(-3, 4)}):
        cap.set(cv2.CAP_PROP_POS_MSEC, t * 1000)
        ok, f = cap.read()
        if ok:
            yield t, cv2.cvtColor(f, cv2.COLOR_BGR2RGB)
    cap.release()


def match(video, times, bbox=None):
    best = None
    for t, rgb in read_frames(video, times):
        c = cut_out(rgb, bbox)
        if not c:
            continue
        crop, mask, box = c
        r = rebuild(crop, mask)
        chroma = float(np.median(np.hypot(*np.moveaxis(lab(crop)[mask][:, 1:], 1, 0))))
        sharp = float(np.percentile(np.abs(cv2.Laplacian(cv2.cvtColor(crop, cv2.COLOR_RGB2GRAY), cv2.CV_32F)), 99))
        # solid (not fading in), large, sharp, upright (a tilted or squashed one sits badly on its grid)
        r.update(t=t, crop=crop, mask=mask, box=box, score=r["like"][0] ** 2 * (0.3 + r["fit"] if r["pixel"] else 0.15) * min(1, crop.shape[1] / 200) * min(1, chroma / 50 + 0.3) * min(1, 0.5 + sharp / 400))
        if best is None or r["score"] > best["score"]:
            best = r
    return best


def mascot(a):
    times = [float(x) for x in a.times.split(",")]
    r = match(a.video, times, [float(x) for x in a.bbox.split(",")] if a.bbox else None)
    if not r:
        return {"error": "no character found at those times: give the box it sits in (bbox: x, y, w, h in fractions of the frame)"}
    out, frames = Path(a.out), frames_of(r["cells"], r["pal"])
    out.mkdir(parents=True, exist_ok=True)
    n, m = r["grid"]
    png_of(frames, r["pal"], max(4, round(512 / max(n, m)))).save(out / f"{a.slug}.png")
    (out / f"{a.slug}.svg").write_text(svg_of(frames, r["pal"]), encoding="utf-8")
    ref = Image.fromarray(r["crop"])
    ref.save(out / f"{a.slug}-ref.png")
    H, pad = 420, 40
    W = round(H * ref.width / ref.height)
    both = Image.new("RGB", (2 * W + 3 * pad, H + 2 * pad), tuple(int(v) for v in np.median(r["crop"][~r["mask"]], axis=0)) if (~r["mask"]).any() else (240, 240, 240))
    both.paste(ref.resize((W, H), Image.LANCZOS), (pad, pad))
    one = png_of(frames[:1], r["pal"], 48).resize((W, H), Image.NEAREST)
    both.paste(one, (2 * pad + W, pad), one)
    both.save(out / f"{a.slug}-compare.png")
    s, shape, colour = r["like"]
    meta = {"slug": a.slug, "grid": {"cols": n, "rows": m, "fit": r["fit"]}, "pixelArt": r["pixel"], "palette": [hexc(c) for c in r["pal"]], "frames": [f["name"] for f in frames],
            "similarity": s, "shape": shape, "colour": colour, "time": r["t"], "box": [int(v) for v in r["box"]], "video": str(a.video)}
    (out / f"{a.slug}.json").write_text(json.dumps(meta, indent=1) + "\n", encoding="utf-8")
    return meta


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    c = sub.add_parser("clean")
    c.add_argument("src")
    c.add_argument("out")
    k = sub.add_parser("mascot")
    k.add_argument("video")
    k.add_argument("out")
    k.add_argument("slug")
    k.add_argument("--times", required=True)
    k.add_argument("--bbox")
    a = ap.parse_args()
    try:
        if a.cmd == "clean":
            im, r = clean(Image.open(a.src))
            im.save(a.out)
        else:
            r = mascot(a)
    except Exception as e:  # one plain line for the caller, never a traceback
        r = {"error": str(e)[:300] or type(e).__name__}
    print(json.dumps(r))
    sys.exit(1 if "error" in r else 0)


if __name__ == "__main__":
    main()
