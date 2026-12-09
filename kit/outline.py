#!/usr/bin/env python3
"""The line over a person's head and shoulders, for words that bend round them (a title with build "arc").

    python kit/outline.py path clip.mp4 1.2-3.4 [5.0-6.1 ...]   -> one JSON list: [[x, y], ...] or null for each stretch
    python kit/outline.py look stills.json, and compose jobs.json                     -> storyboard previews (kit/studio/board-preview.mjs)
    python kit/outline.py mask base.mp4 mask.mkv 1.2-3.4 [...]                        -> a rough cutout for a quick render (kit/studio/quick-render.mjs)

The person is cut out of a few frames of the stretch with the small MediaPipe model and the cut-outs are added up, so the
line stays off them however they move. It never climbs steeper than about 55 degrees, so every letter stays readable.
"""
import json, os, subprocess, sys
import numpy as np

W, H, S = 270, 480, 4


def line_of(fg, lift=44):
    """fg: H x W bool. Points in the 1080 x 1920 frame, left to right, or None with no person to follow."""
    if fg is None or not 0.04 < fg.mean() < 0.9:
        return None
    cols = fg.any(axis=0)
    if cols.sum() < W * 0.15:
        return None
    top = np.where(cols, fg.argmax(axis=0), H).astype(float)
    x = np.arange(W)
    env = np.min(top[None, :] + 1.4 * np.abs(x[:, None] - x[None, :]), axis=1)  # the lowest line over the person with that slope
    k = np.exp(-0.5 * (np.arange(-14, 15) / 6.0) ** 2); k /= k.sum()
    sm = np.convolve(np.pad(env, 14, mode="edge"), k, mode="valid")
    sm -= max(0.0, float((sm - env).max()))  # smoothing cuts the corner at the crown: lift it clear again
    keep = np.where(sm < H * 0.86)[0]
    if len(keep) < W * 0.3:
        return None
    return [[int(i * S), int(round(sm[i] * S - lift))] for i in keep[::2]]


def person():
    import teardown
    fn = teardown.person_mask_fn()
    if fn is None:
        raise SystemExit("the person cut-out is not set up (npm run effects:setup)")
    return fn


def frame(clip, t):
    b = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{max(0, t):.3f}", "-i", clip, "-frames:v", "1", "-vf", "scale=540:960", "-f", "rawvideo", "-pix_fmt", "bgr24", "-"], capture_output=True).stdout
    return np.frombuffer(b, np.uint8).reshape(960, 540, 3).copy() if len(b) == 960 * 540 * 3 else None


def small(m):
    return m.reshape(H, 2, W, 2).mean(axis=(1, 3)) > 0.4


def best_person():
    """The same cut-out the render uses, when its weights are here and there is memory for it, else the small model."""
    try:
        import cv2
        import mask_refine as MR
        if MR.cached_weights("birefnet-lite") and MR.avail_gb() > MR.matte_need_gb("birefnet-lite"):
            sess = MR.matte_session("birefnet-lite")
            return lambda f: MR.matte_raw(sess, cv2.resize(cv2.cvtColor(f, cv2.COLOR_BGR2RGB), (1080, 1920))).reshape(960, 2, 540, 2).mean(axis=(1, 3)) > 0.3
    except Exception:
        pass
    return person()


def blob(m):
    """The person alone: thin leaks into the wall behind cut off, then the biggest piece."""
    import cv2
    m = cv2.morphologyEx(m.astype("uint8"), cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (41, 41)))
    n, lab, st, _ = cv2.connectedComponentsWithStats(m)
    return lab == 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA])) if n > 1 else m > 0


def main():
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    if sys.argv[1] == "look":
        return look(json.load(open(sys.argv[2], encoding="utf8")))
    if sys.argv[1] == "compose":
        return compose(json.load(open(sys.argv[2], encoding="utf8")))
    if sys.argv[1] == "mask":
        return mask(sys.argv[2], sys.argv[3], [tuple(map(float, r.split("-"))) for r in sys.argv[4:]])
    clip, out, fn = sys.argv[2], [], best_person()
    for r in sys.argv[3:]:
        a, b = map(float, r.split("-"))
        ms = [small(blob(fn(f))) for f in (frame(clip, a + (b - a) * q) for q in (0.1, 0.5, 0.9)) if f is not None]
        out.append(line_of(np.any(ms, axis=0)) if ms else None)
    print(json.dumps(out))


def mask(clip, out, windows):
    """The person on every frame of the windows, black on the others: small, with the small model, good enough to judge layers by."""
    import cv2
    fn, cap, i = person(), cv2.VideoCapture(clip), 0
    fps, w, h = cap.get(cv2.CAP_PROP_FPS) or 24, int(cap.get(3)), int(cap.get(4))
    enc = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "gray", "-s", f"{w}x{h}", "-r", str(fps), "-i", "-", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", out], stdin=subprocess.PIPE)
    while True:
        ok, im = cap.read()
        if not ok:
            break
        m = np.zeros((h, w), np.uint8)
        if any(a <= i / fps <= b for a, b in windows):
            m = cv2.GaussianBlur(cv2.resize(fn(cv2.resize(im, (540, 960))).astype(np.uint8) * 255, (w, h)), (0, 0), 1.2)
        enc.stdin.write(m.tobytes())
        i += 1
    enc.stdin.close()
    if enc.wait():
        raise SystemExit("the cutout could not be written")


def look(files):
    """For each still: where the face is (facezone.py) and the line over the person."""
    import cv2
    import facezone as F
    det, out = cv2.FaceDetectorYN.create(F.YUNET, "", (F.AW, F.AH), 0.6, 0.3, 20), []
    try:
        fn = person()
    except SystemExit:
        fn = None
    for f in files:
        im = cv2.resize(cv2.imread(f), (F.AW, F.AH))
        face = F.pick(det.detect(im)[1], None)
        out.append({"zone": None if face is None else [round(v, 1) for v in F.zone_of(face)], "line": line_of(small(blob(fn(im)))) if fn and face is not None else None})
    print(json.dumps(out))


def compose(job):
    """Each shot: picture, then the words behind the person, the person, then screen cards, the words in front and the cut's mark.
    Prints, for each shot, how much of the letters behind the person the person covers (0 to 1), or null."""
    from PIL import Image, ImageDraw, ImageFont
    trace = os.environ.get("STUDIO_TEST_CV_TRACE")
    if trace:
        import importlib.util, pathlib, time, importlib.metadata
        def record_cv(event):
            spec = importlib.util.find_spec("cv2")
            files = [] if not spec or not spec.origin else [str(p) for p in pathlib.Path(spec.origin).parent.glob("cv2*.so")]
            wheels = [d.version for d in importlib.metadata.distributions(name="opencv-python-headless")]
            with open(trace, "a") as f:
                print(json.dumps(dict(time=time.time(), job=pathlib.Path(sys.argv[2]).parents[3].name,
                                      event=event, python=sys.executable, files=files, wheels=wheels)), file=f)
        record_cv("compose import")
    try:
        import cv2
    except ImportError as error:
        if trace:
            record_cv(str(error))
        raise
    if trace:
        record_cv("loaded " + str(getattr(getattr(cv2, "_native", cv2), "__file__", None)) + " " + cv2.__version__)
    fn, detector, hid = None, None, []
    for s in job["shots"]:
        hid.append(None)
        im = Image.open(s["picture"]).convert("RGBA").resize((540, 960))
        layer = lambda k: Image.open(s[k]).convert("RGBA").resize((540, 960), Image.LANCZOS) if s.get(k) and os.path.exists(s[k]) else None
        back = layer("behind")
        if back is not None and back.getchannel("A").getextrema()[1] > 8:
            base = im.copy()
            im.alpha_composite(back)
            try:
                fn = fn or person()
                m = fn(cv2.cvtColor(np.asarray(base.convert("RGB")), cv2.COLOR_RGB2BGR)).astype("uint8") * 255
                ink = np.asarray(back.getchannel("A")) > 128
                if 150 < ink.sum() < ink.size * 0.5:  # more than that is a scene behind the person, not letters
                    hid[-1] = round(float((ink & (m > 128)).sum()) / float(ink.sum()), 3)
                zone, box = s.get("zone"), s.get("headBox")
                if s.get("titleInk") and not box:
                    # A revised cut can put a sample between tracked faces. Measure this picture directly.
                    import facezone as F
                    from head_top import regions
                    if not m.any():
                        box = dict.fromkeys(("x0", "y0", "x1", "y1"), 0)
                    else:
                        detector = detector or cv2.FaceDetectorYN.create(F.YUNET, "", (F.AW, F.AH), 0.6, 0.3, 20)
                        face = F.pick(detector.detect(cv2.cvtColor(np.asarray(base), cv2.COLOR_RGBA2BGR))[1], None)
                        if face is not None:
                            zone = F.zone_of(face)
                            measured = regions(m > 128, zone)
                            head = (measured or {}).get("head") or [zone[0], min(zone[1], zone[4]), zone[2], zone[3]]
                            box = dict(zip(("x0", "y0", "x1", "y1"), head))
                if s.get("titleInk"):
                    from title_occlusion import anatomy, report
                    parts = anatomy(m > 128, zone, box)
                    titles = [report(title, parts) for title in s["titleInk"]]
                    if not box:
                        for title in titles:
                            title["overlap"] = None
                    hid[-1] = {"covered": hid[-1], "titles": titles}
                base.putalpha(Image.fromarray(cv2.GaussianBlur(m, (0, 0), 1.2)))
                im.alpha_composite(base)
            except (Exception, SystemExit) as e:
                print(f"note: {e}; the words behind the person are drawn in front in this preview", file=sys.stderr)
        for k in ("panels", "front"):  # shortcut: screen cards cover the top of the hair here (the render has it over them); use kit/headmask.py if that ever misleads
            up = layer(k)
            if up is not None:
                im.alpha_composite(up)
        if s.get("mark"):
            f, d = ImageFont.truetype(job["font"], 22), ImageDraw.Draw(im, "RGBA")
            w = int(d.textlength(s["mark"], font=f))
            d.rounded_rectangle((12, 12, 12 + w + 28, 52), 10, fill=(0, 0, 0, 190), outline=(255, 255, 255, 160))
            d.text((26, 18), s["mark"], font=f, fill=(255, 255, 255, 255))
        im.convert("RGB").save(s["out"], quality=84)
    print(json.dumps(hid))


if __name__ == "__main__":
    main()
