#!/usr/bin/env python3
"""Is what should be on screen really on the frames? Reads one finished video and checks words and cuts on its own pixels.

    python kit/judge_frames.py video.mp4 ask.json      -> one JSON line (kit/studio/judge.mjs)

ask.json   { "words": [{ "f": [frames to look at, the best one counts: a title may flicker], "color": "#rrggbb", "box": [x, y, w, h] shares of the frame }], "cuts": [frame, ...],
             "faces": [frame, ...] (optional: the frames whose face the plan check of the render reads, kit/plan-fidelity/rendered.cjs) }
answer     { "frames", "words": [[how much of the box has the word's color (letters fill a quarter to a half), the color as it
             is in the video or null, the color of the picture round it], ...], "cuts": [{ "f", "change": how much the picture changes there (0 to 255),
             "black": a black frame on it, "stray": a frame on it that belongs to neither shot, "moving": the frames from half a second before it to a third
             of a second after it on which the whole picture moves (a plain cut has none: one change, on the cut; lap5d, a title's exit moved it for 9) }],
             "faces": { frame: [x0, y0, x1, y1, eye line] of the person on a 1080 x 1920 frame (YuNet and its pick, kit/facezone.py), or null } }
"""
import json, os, sys
import cv2
import numpy as np

W, H = 540, 960
# the frames read round a cut, and how much a frame changes from the one before when the whole picture moves (a talking head and a title coming on stay
# under 11 on the 0 to 255 scale; the shrink-to-card of lap5d was 13 to 38 on 8 frames)
BEFORE, AFTER, MOVES = 12, 8, 15


def face(im, det):
    """The person on a frame (the largest sure face, as kit/facezone.py picks it: a small face in a page's byline is no presenter), on 1080 x 1920."""
    import facezone as FZ
    _, got = det.detect(im)
    f = FZ.pick(got, None)
    if f is None:
        return None
    k = 1080 / W
    return [round(float(f[0]) * k), round(float(f[1]) * k), round(float(f[0] + f[2]) * k), round(float(f[1] + f[3]) * k), round(float(f[5] + f[7]) / 2 * k)]


def word(im, w):
    """Letters in their own color inside the word's box, and what that color is on the frame. A thin letter is never quite its
    color on a small frame, so what counts is how far a pixel goes from the picture round the word to the color of the word."""
    x, y, bw, bh = w["box"]
    x0, y0, x1, y1 = max(0, int(round(x * W))), max(0, int(round(y * H))), int(round((x + bw) * W)) + 1, int(round((y + bh) * H)) + 1
    if x1 <= x0 or y1 <= y0 or x0 >= W or y0 >= H:
        return [0.0, None]
    p = im[y0:y1, x0:x1].reshape(-1, 3).astype(float)
    if not len(p):
        return [0.0, None]
    ring = np.concatenate([im[max(0, y0 - 7):max(0, y0 - 2), x0:x1].reshape(-1, 3), im[y1 + 2:y1 + 7, x0:x1].reshape(-1, 3)]).astype(float)
    c, back = np.array([int(w["color"][k:k + 2], 16) for k in (5, 3, 1)], float), np.median(ring, axis=0) if len(ring) else np.zeros(3)
    d, behind = c - back, "#%02x%02x%02x" % tuple(int(min(255, v)) for v in back[::-1])  # what the word is read against (kit/plan-fidelity/rendered.cjs)
    if np.abs(d).max() < 45:
        return [None, None, behind]  # letters the color of the picture: nobody can tell
    go = (p - back) @ d / (d @ d)
    off = np.linalg.norm(p - back - np.outer(go, d), axis=1)  # on the way there, not a third color
    hit = p[(go > 0.5) & (go < 1.35) & (off < 60)]
    pure = p[(go > 0.8) & (go < 1.2) & (off < 45)]
    return [round(len(hit) / len(p), 3), "#%02x%02x%02x" % tuple(int(min(255, v)) for v in np.median(pure, axis=0)[::-1]) if len(pure) > 12 else None, behind]


def seam_ink(near, cut):
    """A transient band across the picture, absent on both sides of the seam."""
    before, after = near.get(cut - BEFORE), near.get(cut + AFTER)
    if before is None or after is None:
        return []
    ink = []
    for n in range(cut - BEFORE + 1, cut + AFTER):
        frame = near.get(n)
        if frame is None:
            continue
        delta = np.minimum(abs(frame - before), abs(frame - after))
        # The edge can be ragged, so count columns over a narrow vertical strip.
        mask = ((delta > 52) & ((frame > 215) | (frame < 25))).astype(np.uint8)
        if cv2.dilate(mask, np.ones((9, 1), np.uint8)).mean(axis=1).max() > .76:
            ink.append(n)
    return ink


def main(video, ask):
    q = json.load(open(ask, encoding="utf-8"))
    at, near = {}, {}
    for i, w in enumerate(q["words"]):
        for f in w["f"] if isinstance(w["f"], list) else [w["f"]]:
            at.setdefault(int(f), []).append(i)
    for c in q["cuts"]:
        for f in range(int(c) - BEFORE, int(c) + AFTER + 1):
            near[f] = None
    from page_panel_check import measure
    panels = {int(f): box for f, box in (q.get("panels") or {}).items()}
    from insert_detail import measure as detail
    detail_asks = {int(f): entry for f, entry in q.get("insertDetail", {}).items()}
    insert_detail = {}
    from list_read import measure as list_ground
    from encoded_onsets import ListOnsets
    from encoded_captions import CaptionFrames
    captions = CaptionFrames(q.get('captionTracks') or [], q.get('seen', .1), q.get('captionCards', []))
    onsets = ListOnsets(q["words"])
    list_reads = {}
    measured = {}
    faces, det = {int(f): None for f in q.get("faces") or []}, None
    if faces:
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        import facezone as FZ
        det = cv2.FaceDetectorYN.create(FZ.YUNET, "", (W, H), 0.6, 0.3, 20)
    from framing_changes import Observer
    framing = Observer() if q.get("trackFraming") else None
    changes = []
    cap, n, out = cv2.VideoCapture(video), 0, [None] * len(q["words"])
    while True:
        ok, im = cap.read()
        if not ok:
            break
        if framing and framing.frame(im):
            changes.append(n / (cap.get(cv2.CAP_PROP_FPS) or 24))
        if n in detail_asks:
            insert_detail[n] = detail(im, **detail_asks[n])
        if n in panels:
            measured[n] = measure(im, **panels[n])
        if n in at or n in near or n in faces or n in onsets.frames or n in captions.frames:
            s = cv2.resize(im, (W, H), interpolation=cv2.INTER_AREA)
            captions.observe(n, s, word)
            onsets.observe(n, s)
            if n in faces:
                faces[n] = face(s, det)
            for i in at.get(n, []):
                if q["words"][i].get("list"):
                    read = list_ground(s, q["words"][i])
                    if read:
                        prev = list_reads.get(i, read)
                        list_reads[i] = dict(contrast=min(prev['contrast'], read['contrast']),
                                             texture=max(prev['texture'], read['texture']))
                r = word(s, q["words"][i])
                if out[i] is None or (r[0] or 0) > (out[i][0] or 0):
                    out[i] = r
            if n in near:
                near[n] = cv2.resize(cv2.cvtColor(s, cv2.COLOR_BGR2GRAY), (90, 160), interpolation=cv2.INTER_AREA).astype(np.float32)
        n += 1
    cap.release()
    diff = lambda a, b: float(np.abs(a - b).mean()) if a is not None and b is not None else 0.0
    cuts = []
    for c in q["cuts"]:
        c = int(c)
        F = [near.get(f) for f in range(c - 3, c + 4)]  # F[3] is the first frame of the new shot
        dark = [f is not None and f.mean() < 8 for f in F]
        lit = [f for f in F if f is not None and f.mean() > 20]
        # one frame that looks like neither the one before nor the one after, while those two belong together
        stray = any(min(diff(F[k], F[k - 1]), diff(F[k], F[k + 1])) > 26 and diff(F[k - 1], F[k + 1]) < 9 for k in range(1, 6))
        # the whole picture moving round the cut: frame after frame changes as much as a move of the frame does, the cut itself left out
        moving = sum(1 for f in range(c - BEFORE, c + AFTER) if f != c - 1 and diff(near.get(f), near.get(f + 1)) > MOVES)
        cuts.append({"f": c, "change": round(max(diff(F[k], F[k + 1]) for k in range(1, 5)), 1), "black": any(dark[1:6]) and len(lit) >= 2, "stray": stray, "moving": moving, "ink": seam_ink(near,c) if q.get("plain") or c in q.get("plainFrames", []) else []})
    print(json.dumps({"captionFrames": captions.finish(), "frames": n, "words": [o or [0.0, None] for o in out], "cuts": cuts, "panels": measured, "insertDetail": insert_detail, "listReads": list_reads, "listOnsets": onsets.finish(), "framingChanges": changes if framing else None, "faces": {str(k): v for k, v in faces.items()}}))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
