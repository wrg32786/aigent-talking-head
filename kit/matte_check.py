"""The person matte, checked after it is made (Higgsfield sections 5.2 and 16: a matte written through a filter in TV range made the person 7 percent see-through,
and a chunk resumed after a seek ran one frame late). It reads the matte back as it will be used and measures:
  range     the body reads 1.00 and the wall 0.00 (the inside of the person, its edge eaten away, against what is far from it): full range, nothing see-through
  frames    as many frames as the picture it is for, so frame n of the matte is frame n of the picture
  align     the matte moves when the picture moves, on the same frame: its change from frame to frame against the picture's, at one frame before, the same
            frame and one after; the same frame must match best (skipped when too little moves to tell)
  heads     where the head is on every frame, from the matte at quarter size: the top row of the person (hair, a cap) and the head's sides in a band under it
In:  matte (a grey video, kit/mask.py), source (the picture it is for), optional windows [[a, b] seconds] where the matte has a person
Out: check(matte, source, windows) {ok, range, frames, align, heads, why: [plain lines]}; python kit/matte_check.py matte.mkv source.mp4 [a-b,c-d] prints it as JSON
"""
import json
import subprocess
import sys

import numpy as np

QW, QH = 270, 480  # quarter of 1080 x 1920: enough to see a person and cheap to read
BODY, WALL = 250, 5  # 0.98 and 0.02 of full range


def _probe(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-count_frames", "-show_entries", "stream=nb_read_frames,r_frame_rate,width,height",
                          "-of", "json", path], capture_output=True, text=True).stdout
    s = (json.loads(out or "{}").get("streams") or [{}])[0]
    a, b = (s.get("r_frame_rate") or "24/1").split("/")
    return int(s.get("nb_read_frames") or 0), float(a) / float(b or 1), int(s.get("width") or 0), int(s.get("height") or 0)


def _frames(path, w=QW, h=QH):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-vf", f"scale={w}:{h}:flags=area", "-f", "rawvideo", "-pix_fmt", "gray", "-"], capture_output=True).stdout
    n = len(raw) // (w * h)
    return np.frombuffer(raw[: n * w * h], np.uint8).reshape(n, h, w)


def _shrink(m, k):  # erosion by a (2k+1) square, no wrap at the edges: the frame's edge counts as outside
    out = m.copy(); h, w = m.shape
    for dy in range(-k, k + 1):
        for dx in range(-k, k + 1):
            s = np.zeros_like(m); s[max(0, -dy): h - max(0, dy), max(0, -dx): w - max(0, dx)] = m[max(0, dy): h - max(0, -dy), max(0, dx): w - max(0, -dx)]
            out &= s
    return out


def check(matte, source, windows=None):
    why, (n_m, fps, mw, mh), n_s = [], _probe(matte), _probe(source)[0]
    M = _frames(matte).astype(np.int16)  # at quarter size: the inside of the person and the far wall keep their values
    on = [i for i in range(len(M)) if (M[i] > 127).mean() > 0.02 and (not windows or any(a <= i / fps <= b for a, b in windows))]
    # range: the body (the person with its edge eaten away) and the wall (far from the person), on the frames with a person
    body, wall = [], []
    for i in on[:: max(1, len(on) // 40)]:
        core = M[i] > 127
        inner, ring = _shrink(core, 2), _shrink(~core, 6)
        if inner.sum() > 50:
            body.append(float(np.percentile(M[i][inner], 5)))
        if ring.sum() > 50:
            wall.append(float(np.percentile(M[i][ring], 95)))
    rng = {"body": round(min(body) / 255, 3) if body else None, "wall": round(max(wall) / 255, 3) if wall else None}
    rng["ok"] = (not body or min(body) >= BODY) and (not wall or max(wall) <= WALL)
    if not rng["ok"]:
        why.append(f"the person reads {rng['body']} and the wall {rng['wall']} in the matte, not 1.00 and 0.00: "
                   + ("the person is see-through (a matte written in TV range reads about 0.92)" if body and min(body) < BODY else "the wall shows through"))
    frames = {"matte": n_m, "source": n_s, "ok": n_m == n_s}
    if not frames["ok"]:
        why.append(f"the matte has {n_m} frames and the picture {n_s}: frame n of one is not frame n of the other")
    # align: the change of the matte from frame to frame against the change of the picture, at -1, 0 and +1 frames, only between
    # frames that both have the person: where the matte switches on or off (a title window's edges) its jump says nothing
    # about its timing, and it read as a lag on a matte on its own frame (take 2 v8) or hid a real one
    S, Mq = _frames(source).astype(np.int16), M
    n = min(len(S), len(Mq))
    has = [(Mq[i] > 127).mean() > 0.02 for i in range(n)]
    runs, cur = [], []
    for i in range(1, n):
        if has[i] and has[i - 1]: cur.append(i)
        elif cur: runs.append(cur); cur = []
    if cur: runs.append(cur)
    pairs, pm_all, mm_all = {lag: ([], []) for lag in (-1, 0, 1)}, [], []
    for r in runs:
        pm = [float(np.abs(S[i] - S[i - 1])[Mq[i] > 64].mean()) for i in r]
        mm = [float(np.abs(Mq[i] - Mq[i - 1]).mean()) for i in r]
        pm_all += pm; mm_all += mm
        for lag in (-1, 0, 1):
            pairs[lag][0].extend(mm[max(0, -lag): len(mm) - max(0, lag)]); pairs[lag][1].extend(pm[max(0, lag): len(pm) - max(0, -lag)])
    pm, mm = np.array(pm_all), np.array(mm_all)
    align = {"ok": None, "lags": {}}
    if len(pm) > 12 and pm.std() > 0.3 and mm.std() > 0.05:
        for lag in (-1, 0, 1):
            a, b = pairs[lag]
            align["lags"][str(lag)] = round(float(np.corrcoef(a, b)[0, 1]), 3)
        best = max(align["lags"], key=align["lags"].get)
        align.update(best=int(best), ok=best == "0")
        if not align["ok"]:
            why.append(f"the matte moves {'one frame after' if best == '-1' else 'one frame before'} the picture: it is not on its own frame")
    else:
        align["why"] = "too little moves to tell"
    # heads: the top of the person and the sides of the head under it, on every frame, at quarter size
    boxes = []
    for i in range(len(Mq)):
        rows = np.where((Mq[i] > 127).sum(1) >= 3)[0]
        if not len(rows):
            boxes.append(None)
            continue
        top = int(rows[0]); band = Mq[i][top + 8: top + 62] > 127  # 32 to 248 px under the top at full size
        cols = np.where(band.any(0))[0]
        boxes.append([int(cols[0] * 4), top * 4, int(cols[-1] * 4 + 4), top * 4 + 335] if len(cols) else None)
    ok = rng["ok"] and frames["ok"] and align["ok"] is not False
    return {"ok": ok, "range": rng, "frames": frames, "align": align, "heads": {"fps": fps, "boxes": boxes}, "why": why}


if __name__ == "__main__":
    w = [tuple(float(x) for x in p.split("-")) for p in sys.argv[3].split(",")] if len(sys.argv) > 3 and sys.argv[3] else None
    print(json.dumps(check(sys.argv[1], sys.argv[2], w)))
