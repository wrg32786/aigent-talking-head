#!/usr/bin/env python3
"""Where a reference cuts, and what the change looks like: hints for the agent, which then looks at the frames.

    python kit/tx_hints.py video.mp4   -> JSON {"fps", "cuts": [{"t", "from", "to", "likely": ["flash", ...]}, ...]}

Read off small frames: a jump between two frames is a cut; a spike of light is a flash; sharpness that goes away is a blur
(sideways only: a whip); the picture that comes in bigger and settles is a zoom punch; one that jumps about is a shake; a
change that travels across, or out from the middle, is a wipe or an iris; several jumps in a row are a glitch.
"""
import json, subprocess, sys
import cv2
import numpy as np

W, H = 90, 160


def frames(f):
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=avg_frame_rate", "-of", "csv=p=0", f], capture_output=True, text=True).stdout.strip().strip(",")
    n, d = (r.split("/") + ["1"])[:2]
    fps = min(30.0, float(n) / float(d or 1)) if float(n or 0) else 24.0
    b = subprocess.run(["ffmpeg", "-v", "error", "-i", f, "-vf", f"fps={fps},scale={W}:{H}:flags=area", "-f", "rawvideo", "-pix_fmt", "gray", "-"], capture_output=True).stdout
    return np.frombuffer(b, np.uint8)[: len(b) // (W * H) * W * H].reshape(-1, H, W).astype(np.float32), fps


def size_of(a, b):
    """How much bigger a is than b, and how alike they are then."""
    best = (0, 1.0)
    for z in np.arange(1.0, 1.45, 0.03):
        w, h = int(W / z), int(H / z)
        c = cv2.resize(b[(H - h) // 2:(H - h) // 2 + h, (W - w) // 2:(W - w) // 2 + w], (W, H))
        best = max(best, (float(np.corrcoef(a.ravel(), c.ravel())[0, 1]) if a.std() > 1 and c.std() > 1 else 0, float(z)))
    return best


def kinds(F, i0, i1, light, gx, gy, fps, top):
    """i0 to i1: the frames that change; top: where they change most."""
    out, n, w = [], len(F), int(fps * 0.3)
    A, B = F[max(0, i0 - 2)], F[min(n - 1, i1 + max(2, int(fps * 0.4)))]
    pre, post = slice(max(0, i0 - w), max(1, i0 - 1)), slice(min(n - 1, i1 + w // 2), min(n, i1 + w + w // 2))
    near = slice(max(0, i0 - 2), min(n, i1 + 4))
    la, lb = float(np.median(light[pre])), float(np.median(light[post]))
    if light[near].max() > max(la, lb) + 30 and light[near].max() > 130:
        out.append("flash")
    if light[near].min() < min(la, lb) - 25 and light[near].min() < 25:
        out.append("dip to black")
    sx, sy = (np.median(gx[pre]) + np.median(gx[post])) / 2, (np.median(gy[pre]) + np.median(gy[post])) / 2
    k = near.start + int(np.argmin(gx[near] / (sx + 1) + gy[near] / (sy + 1)))
    q = near.start + int(np.argmin((gx[near] + 1) / (gy[near] + 1)))  # the frame that is smeared sideways the most
    if not out and gx[k] < sx * 0.55 and gy[k] < sy * 0.6:
        out.append("blur")
    elif not out and gx[q] < sx * 0.75 and gx[q] / (sx + 1) < 0.75 * gy[q] / (sy + 1):
        out += ["whip", "blur"]
    elif not out and i1 - i0 >= 3:
        # A sampled whip may retain sharp vertical edges. Track translation
        # between successive frames: a wipe reveals stationary pictures.
        shifts = [cv2.phaseCorrelate(F[j - 1], F[j]) for j in range(max(1, i0), i1 + 1)]
        pans = [x for ((x, y), score) in shifts if score > .18 and abs(x) > .03 * W and abs(y) < 1.5]
        if max(sum(x > 0 for x in pans), sum(x < 0 for x in pans)) >= 3:
            out.append("whip")
    # the new shot: does it come in bigger and settle, does it jump about?
    S = F[min(n - 1, i1 + int(fps * 0.45))]
    like, z = size_of(F[min(n - 1, top)], S)
    if like > 0.75 and z >= 1.09:
        out.append("zoom punch")
    mv = [cv2.phaseCorrelate(S, F[j]) for j in range(top, min(n, top + int(fps * 0.4)))]
    xs = np.array([m[0] for m in mv if m[1] > 0.15])
    if len(xs) > 4:
        d = np.diff(xs, axis=0)
        if np.abs(xs).max() > 1.4 and sum((d[1:, a] * d[:-1, a] < -0.15).sum() for a in (0, 1)) >= 3:
            out.append("shake")
    # a change over several frames: when does each spot turn from the old picture into the new one?
    if i1 - i0 >= 3 and not out:
        T = F[i0 - 1:i1 + 1]
        turned = np.abs(T - B) < np.abs(T - A)
        seen = np.abs(A - B) > 20
        when = turned.argmax(axis=0).astype(np.float32)
        if seen.mean() > 0.15 and when[seen].std() > 0.5:
            yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
            c = {"wipe": max(abs(np.corrcoef(when[seen], q[seen])[0, 1]) for q in (xx, yy, xx / W + yy / H, xx / W - yy / H)),
                 "iris": abs(np.corrcoef(when[seen], np.hypot(xx - W / 2, yy - H / 2)[seen])[0, 1])}
            b = max(c, key=c.get)
            if c[b] > 0.55:
                out += [b, "torn paper"] if b == "wipe" else [b]
        if not out:
            out.append("crossfade")
    return out


def cuts_of(F, fps):
    """Every cut in gray frames (n, H, W): when, from and to, and what it looks like."""
    if len(F) < 8:
        return []
    d = np.r_[0, np.abs(np.diff(F, axis=0)).mean(axis=(1, 2))]
    light = F.mean(axis=(1, 2))
    gx, gy = np.abs(np.diff(F, axis=2)).mean(axis=(1, 2)), np.abs(np.diff(F, axis=1)).mean(axis=(1, 2))
    base = np.array([np.median(d[max(0, i - 12):i + 13]) for i in range(len(d))])
    hot = np.where(d > np.maximum(7, base * 3.2 + 3))[0]
    groups = []
    for i in hot:  # jumps within a quarter of a second are one change
        if groups and i - groups[-1][-1] <= fps * 0.25:
            groups[-1].append(int(i))
        else:
            groups.append([int(i)])
    cuts = []
    for g in groups:
        a, b = F[max(0, g[0] - 2)], F[min(len(F) - 1, g[-1] + int(fps * 0.4))]
        top, i0, i1 = g[int(np.argmax(d[g]))], g[0], g[-1]
        soft = lambda i: 0 < i < len(d) and d[i] > base[i] * 1.8 + 1.5 and abs(i - top) < fps * 0.5  # the slow ends of the same change
        while soft(i0 - 1):
            i0 -= 1
        while soft(i1 + 1):
            i1 += 1
        k = kinds(F, i0, i1, light, gx, gy, fps, top)
        same = np.corrcoef(a.ravel(), b.ravel())[0, 1] > 0.97 if a.std() > 1 and b.std() > 1 else False
        if same and not k:
            continue  # something moved or a word came in: not a cut
        peaks = sum(d[i] > 0.4 * max(d[g]) for i in g)
        if peaks >= 4 and "crossfade" in k:
            k = ["glitch"]
        cuts.append({"t": round(top / fps, 3), "from": round(i0 / fps, 3), "to": round(i1 / fps, 3), "likely": k or ["hard cut", "match cut"], **({"sameShot": True} if same else {})})
    return cuts


def burns(f, fps, cuts):
    """A film burn is purple and pink for a few frames, where neither shot is: only color tells it from a flash."""
    b = subprocess.run(["ffmpeg", "-v", "error", "-i", f, "-vf", f"fps={fps},scale=18:32:flags=area", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True).stdout
    C = np.frombuffer(b, np.uint8)[: len(b) // 1728 * 1728].reshape(-1, 32, 18, 3).astype(int)
    pink = ((C[..., 0] > C[..., 1] + 25) & (C[..., 2] > C[..., 1] + 25)).mean(axis=(1, 2)) if len(C) else np.zeros(0)
    for c in cuts:
        a, z = int(c["from"] * fps), int(c["to"] * fps)
        mid, out = pink[max(0, a - 1):z + 3], np.r_[pink[max(0, a - 8):max(0, a - 3)], pink[z + 6:z + 12]]
        if len(mid) and len(out) and mid.max() > 0.5 and np.median(out) < 0.25:
            c["likely"] = ["film burn"] + [k for k in c["likely"] if k != "film burn"]
    return cuts


if __name__ == "__main__":
    F, rate = frames(sys.argv[1])
    print(json.dumps({"fps": round(rate, 3), "cuts": burns(sys.argv[1], rate, cuts_of(F, rate))}))
