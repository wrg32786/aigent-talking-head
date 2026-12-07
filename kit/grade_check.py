#!/usr/bin/env python3
"""Grade check: what a picture's grade is, in the numbers a picked grade is held to (kit/grade-pick.cjs).

    python kit/grade_check.py measure <video|picture> [--times 0.5,2.1] [--vf <ffmpeg filters>]
    python kit/grade_check.py tune <video> --times 0.5,2.1 --vfs '["lut3d=...,colorbalance=...", ...]'

measure  the grade of a few frames of a video (or of one picture), through --vf when given
tune     the same for each filter chain of --vfs, on the same frames of the take: what each strength of a finish would give

Per frame, as the teardown reads a grade (kit/teardown.py grade_stats), but so that a dark picture still has a top:
  mean_l, std_l   lightness, 0..100, and its spread (the contrast)
  dark            the share of the frame under lightness 20
  shadow_a/_b     the colour of the darkest 30 percent, black left out (b under 0 is blue, a under 0 green: teal)
  warm_a/_b       the colour of the lit skin (skin colours in the brightest quarter), or of the brightest 10 percent with
                  little of it (b over 0 is orange, a over 0 red)
  split           warm_b - shadow_b: teal shadows under orange skin is a split of 15 or more, as the teardown reads teal
The mean over the frames goes with them as "all". Frames are scaled to cover 9:16 and centre cropped, like kit/framing.py.

In:  a video and times in it (or a picture), and ffmpeg filter chains to put its frames through
Out: JSON on stdout: {"frames": [...], "all": {...}} for measure, {"tries": [{...} per chain]} for tune; {"error": ...} when it stops
"""
import argparse, json, os, subprocess, sys
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from framing import cover_frame  # noqa: E402
from grade_match import skin_weight  # noqa: E402

W, H = 270, 480  # small is enough for a grade, and quick


def stats(img):
    """The grade of one BGR picture."""
    import cv2
    lab = cv2.cvtColor(img, cv2.COLOR_BGR2LAB).astype(np.float32)
    L, a, b = lab[..., 0] * 100 / 255, lab[..., 1] - 128, lab[..., 2] - 128
    lo, top = L <= np.percentile(L, 30), L >= np.percentile(L, 75)
    if (lo & (L >= 4)).mean() >= 0.01:
        lo &= L >= 4  # black has no hue: the shadows' colour is in the ones that still have some light
    # lit skin: skin colours among the brightest quarter (a brown chair or a wooden wall has skin colours too, in the dark)
    skin = (skin_weight(img[..., ::-1].reshape(-1, 3).astype(np.float64) / 255).reshape(L.shape) > 0.5) & top
    warm = skin if skin.mean() >= 0.01 else L >= np.percentile(L, 90)
    r = lambda v: round(float(v), 2)
    shadow=L<30
    out = {"luma":r(cv2.cvtColor(img,cv2.COLOR_BGR2GRAY).mean()),"shadow_tint":r(b[shadow].mean()) if shadow.any() else 0,
           "mean_l": r(L.mean()), "std_l": r(L.std()), "dark": round(float((L < 20).mean()), 3),
           "shadow_a": r(a[lo].mean()), "shadow_b": r(b[lo].mean()), "warm_a": r(a[warm].mean()), "warm_b": r(b[warm].mean()),
           "skin": round(float(skin.mean()), 3)}
    out["split"] = r(out["warm_b"] - out["shadow_b"])
    return out


def mean(rows):
    rows = [x for x in rows if x]
    return {k: round(float(np.mean([x[k] for x in rows])), 2) for k in rows[0]} if rows else None


def frames(path, times):
    """BGR frames at the analysis size: a picture once, a video at each time."""
    import cv2
    if os.path.splitext(path)[1].lower() in (".png", ".jpg", ".jpeg", ".webp"):
        img = cv2.imread(path)
        if img is None:
            raise RuntimeError(f"cannot read {path}")
        h, w = img.shape[:2]
        k = max(W / w, H / h)  # cover, then the middle
        img = cv2.resize(img, (max(W, round(w * k)), max(H, round(h * k))), interpolation=cv2.INTER_AREA)
        y, x = (img.shape[0] - H) // 2, (img.shape[1] - W) // 2
        return [img[y:y + H, x:x + W].copy()]
    out = []
    for t in times or [0.5]:
        f = cover_frame(path, t)
        if f is not None:
            out.append(cv2.resize(f, (W, H), interpolation=cv2.INTER_AREA))
    return out


def through(imgs, vf):
    """The frames through an ffmpeg filter chain, as the render puts them through it."""
    if not vf or not imgs:
        return imgs
    raw = b"".join(np.ascontiguousarray(i).tobytes() for i in imgs)
    r = subprocess.run(["ffmpeg", "-v", "error", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}", "-i", "-", "-vf", vf,
                        "-f", "rawvideo", "-pix_fmt", "bgr24", "-"], input=raw, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    if r.returncode or len(r.stdout) < len(raw):
        raise RuntimeError((r.stderr.decode("utf-8", "replace").strip().splitlines() or ["the filters stopped"])[-1])
    n = W * H * 3
    return [np.frombuffer(r.stdout[k * n:(k + 1) * n], np.uint8).reshape(H, W, 3) for k in range(len(imgs))]


def measure(path, times=None, vf=None):
    rows = [stats(f) for f in through(frames(path, times), vf)]
    return {"frames": rows, "all": mean(rows)}


def tune(path, times, vfs):
    base = frames(path, times)
    return {"tries": [mean([stats(f) for f in through(base, vf)]) for vf in vfs]}


def self_test():
    """A bright green office with a face: teal shadows and orange skin come from colorbalance, darkness from a curve."""
    img = np.zeros((H, W, 3), np.uint8)
    img[:] = (110, 170, 130)  # a light green wall (BGR)
    img[300:, :] = (40, 45, 50)  # a dark chair
    img[120:260, 90:180] = (150, 190, 245)  # a lit face in skin tones
    raw = stats(img)
    graded = stats(through([img], "curves=all='0/0 0.5/0.3 1/0.85',colorbalance=rs=-0.3:gs=0.1:bs=0.35:rh=0.18:gh=0.06:bh=-0.12")[0])
    assert raw["skin"] > 0.05, raw
    assert graded["mean_l"] < raw["mean_l"] - 8, (raw, graded)
    assert graded["shadow_b"] < raw["shadow_b"] - 2, (raw, graded)
    assert graded["split"] > raw["split"], (raw, graded)
    print("grade_check self-test ok")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("measure"); p.add_argument("path"); p.add_argument("--times"); p.add_argument("--vf")
    p = sub.add_parser("tune"); p.add_argument("path"); p.add_argument("--times", required=True); p.add_argument("--vfs", required=True)
    sub.add_parser("self-test")
    a = ap.parse_args()
    try:
        ts = [float(x) for x in a.times.split(",") if x] if getattr(a, "times", None) else None
        if a.cmd == "measure":
            print(json.dumps(measure(a.path, ts, a.vf)))
        elif a.cmd == "tune":
            print(json.dumps(tune(a.path, ts, json.loads(a.vfs))))
        else:
            self_test()
    except Exception as e:  # the caller gets one line it can pass on
        print(json.dumps({"error": f"{type(e).__name__}: {e}"}))
        sys.exit(1)
