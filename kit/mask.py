# mask.py: person mask for the kinetic titles, so big text sits behind the speaker and in front of the background.
# Runs with the effects venv (npm run effects:setup). reel.cjs runs it when cut.json has "titles" + "mask".
#
#   effects/.venv/bin/python kit/mask.py base.mp4 mask.mkv [--windows 0.4-2.1,5.0-7.2] [--clear 0.0,0.0,0.2,0.3]
#       [--model fast|best|video|birefnet-portrait|birefnet-general|birefnet-lite|mediapipe] [--person person.mkv]
#       [--key-every 3] [--cache maskcache] [--download] [--no-download]
#
# Quality settings (what --model, MASK_MODEL and cut.json "maskModel" usually say):
#   fast      DEFAULT on a plain CPU (on the cloud GPU the default is best, see below). birefnet-lite on a keyframe every 7th frame (MASK_KEY_EVERY or --key-every changes it), with the
#             frames between filled by the optical-flow warp below, then the usual temporal smoothing. At most one
#             extra BiRefNet pass per gap, on its worst frame, when a big move (a hand) throws the flow off. On an 8-core CPU
#             it measured about 6x quicker per second of video than "best" on a gesture-heavy clip (MASK_FAST_EXTRA=0,
#             keyframes only, about 7x). If the lite weights are missing and downloads
#             are off, it uses the cached portrait weights on the same keyframes instead.
#   best      DEFAULT when the job runs on the cloud GPU (STUDIO_CLOUD=modal and set up, kit/cloud/README.md). birefnet-portrait on
#             every frame (key-every 1): the finest hair edge, and the slowest on a CPU. On a rented L4 it is about 0.66 s a frame,
#             cents a reel, and it has no chair ghost or soft flow between keyframes. If the cloud call fails and best was only the
#             default, mask.py starts over as fast on this machine. Naming a quality (--model, MASK_MODEL, "maskModel") always wins.
#   video     Cloud GPU only (STUDIO_CLOUD=modal). SAM 2.1 tracks the person through each window and shot from a birefnet-portrait
#             matte of its first frame; ViTMatte makes each frame's soft edge (kit/cloud/modal_video_matte.py). About 0.17 s a
#             frame on an L4, 5 cents for 720 frames. A frame the cloud did not send back is made with birefnet-portrait.
# Backends (all BiRefNet weights are MIT, ZhengPeng7/BiRefNet; rembg hosts the ONNX exports and is MIT):
#   birefnet-portrait  Best edge ("birefnet" means this here; keyframed every 3rd frame by default). Swin-L at 1024x1024, trained on
#             people: the best hair edge in a side-by-side on real footage. ~928 MB of weights, downloaded once into
#             rembg's cache. About 12 s per BiRefNet frame on an 8-core CPU, about 2 s on a DirectX 12 / CUDA GPU.
#   birefnet-general   Same tier and speed as portrait, trained on everything; use it when the subject holds a product.
#   birefnet-lite      birefnet-general-lite: Swin-T, about 2.5x faster (4.6 s/frame on CPU), but it can keep a chair
#             back or a lamp as part of the person. ("birefnet-general-lite" also works.)
#   mediapipe Vendored MediaPipe Selfie Segmenter at 360x640: a fast PREVIEW only (blobby hair, no fine edge). Used when
#             the BiRefNet weights or rembg are missing, with a warning. --mask mediapipe on npm run reel picks it.
#   Not used: BiRefNet_HR (2048 input, the slowest and best tier, ~4x the compute), bria-rmbg (non-commercial licence),
#   Robust Video Matting (GPL).
#
# Speed, without giving up the edge:
# - Only frames inside the title windows are segmented; every other frame is alpha 0 (nothing sits behind the head there).
#   Windows default to the mode-7 flips in captions.js in the current folder, plus 0.1 s either side.
# - Keyframes: BiRefNet runs on every --key-every'th frame of the source (default 3, counted from the start of base.mp4 so
#   a rebuild hits the cache) and on the first and last frame of each window. The frames between are the two nearest
#   keyframe mattes warped onto them with optical flow and blended by distance; a frame that moved too much for the flow
#   to be trusted (mean warp error over the person above --max-err) gets its own BiRefNet pass. --key-every 1 runs
#   BiRefNet on every frame.
# BiRefNet crops to the person's padded box to keep fine hair visible. Each model frame passes its box to the next.
# A person who reaches a crop edge gets a fresh whole-frame check. Something that enters the frame outside the box,
# and never touches it, is first seen at the start of the next window.
#
# The room check sees only frames inside title windows. A spot covered for the whole window has no background plate.
# Dark clothing can match a dark room, so a match is a note for review.
# - Cache: every BiRefNet matte is saved under --cache (default build/maskcache/<model>/). --ids frame-ids.json (kit/placing.cjs) says which
#   shot, and which frame of it, each frame is: a matte is kept by that, so a change in one shot, or a shot that moved, costs only what is
#   new. Without it, and in a drawn transition, it is kept by a hash of the frame's pixels. Finished stretches are kept the same way
#   (maskcache/done/), and the model is only loaded when a frame needs it.
# Then kit/mask_refine.py: hole fill, speck removal, guided edge refine, flow-guided temporal smoothing plus an EMA on
# the solid interior (no flicker), hair-friendly erode + feather (strands stay soft). --person writes a BGRA layer
# with edge decontamination (no background halo).
#
# - --clear x0,y0,x1,y1 (0..1 of the frame, repeatable) zeroes alpha in a box. cut.json "maskClear": [[x0,y0,x1,y1], ...]
#   does the same.
# - cut.json "mask": "mask.mkv" or {"file":"mask.mkv","model":"birefnet","person":"person.mkv"}; "maskModel" also works.
#   CLI --model and MASK_MODEL override. --no-mask on npm run reel skips this step.
# - Writes mask.json next to the mask: per window, frames, share of frames with a person, mean coverage, and the
#   mean alpha in the title band, plus the backend, seconds per BiRefNet frame, keyframes, cache hits and wall time.
# - Memory: the portrait mask needs about 8.8 GB free on the processor and 25.8 GB on the graphics chip (DirectML).
#   If the graphics chip does not fit and the processor does, the kit uses the processor (slower, same quality). With
#   less than the processor needs, the default falls back to the MediaPipe preview with a warning; an explicit --model
#   exits with code 3 and says how to get out (titles in front, or --mask mediapipe). MASK_FORCE=1 tries anyway.
#   Judge quality on composited stills, by eye.
import sys, os, json, re, subprocess, argparse, time, hashlib, gc
import numpy as np, cv2

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import mask_refine as R  # noqa: E402
import mask_cache as MC  # noqa: E402
from cloud import cloud_matte as CLOUD  # noqa: E402  (STUDIO_CLOUD=modal: BiRefNet on a cloud GPU, kit/cloud/README.md)
CLOUD_ON = CLOUD.active() is not None

# What nobody asked for: best (birefnet-portrait on every frame) when the job runs on the cloud GPU (STUDIO_CLOUD=modal and set
# up: about 0.66 s a frame on an L4, cents a reel), fast (birefnet-lite on every 7th frame, flow between) on a plain CPU, where
# portrait on every frame would take about 12 s a frame. An explicit --model, MASK_MODEL, cut.json "maskModel" or "mask": {"model"} always wins.
DEFAULT_MODEL = CLOUD.default_quality(CLOUD_ON)
# quality settings: (model, keyframe step). An explicit --key-every or MASK_KEY_EVERY still wins.
PROFILES = {"fast": ("birefnet-lite", 7), "best": ("birefnet-portrait", 1), "video": (CLOUD.VIDEO, 1)}
FALLBACK = {CLOUD.VIDEO: "birefnet-portrait"}  # the model for a frame the video cut-out did not send back
# fast caps the extra BiRefNet passes: at most this many per gap between keyframes, only on a frame whose flow warp is
# off by more than FAST_EXTRA_ERR (mean grey error over the person). Talking hands move a lot in 7 frames, and the plain
# rule (a pass on every frame over --max-err) ran BiRefNet on 35 of 49 frames of a 2 s clip, which is barely faster.
FAST_MAX_EXTRA, FAST_EXTRA_ERR = int(os.environ.get("MASK_FAST_EXTRA") or 1), 12.0  # MASK_FAST_EXTRA=0: keyframes only
MODELS = {"fast": "fast", "best": "best", "video": "video", "birefnet": "birefnet-portrait", "birefnet-portrait": "birefnet-portrait", "birefnet-general": "birefnet-general",
          "birefnet-lite": "birefnet-lite", "birefnet-general-lite": "birefnet-lite", "mediapipe": "mediapipe"}
OW, OH = 1080, 1920
SW, SH = 360, 640  # MediaPipe analysis size (a full-size MediaPipe pass adds time, not quality)
FW, FH = 540, 960  # optical-flow size

ap = argparse.ArgumentParser()
ap.add_argument("src", nargs="?")
ap.add_argument("out", nargs="?")
ap.add_argument("--windows", default=None)
ap.add_argument("--clear", action="append", default=[])
ap.add_argument("--fps", type=float, default=24)
ap.add_argument("--model", default=None, help="fast (default on a CPU: lite keyframes + flow), best (default on the cloud GPU: portrait, every frame), video (cloud GPU only: SAM 2.1 tracking + ViTMatte), birefnet-portrait, birefnet-general, birefnet-lite or mediapipe (preview)")
ap.add_argument("--person", default=None, help="write a BGRA person layer (edge-decontaminated) to this path")
ap.add_argument("--key-every", type=int, default=int(os.environ["MASK_KEY_EVERY"]) if os.environ.get("MASK_KEY_EVERY") else None,
                help="BiRefNet on every Nth frame, flow between (1 = every frame; default 7 for fast, 1 for best, 3 for a named model)")
ap.add_argument("--max-err", type=float, default=6.0, help="mean warp error (0..255 grey) over the person above which an in-between frame gets its own BiRefNet pass")
ap.add_argument("--cache", default=os.environ.get("MASK_CACHE", "maskcache"), help="matte cache folder ('' turns it off)")
ap.add_argument("--ids", help="frame-ids.json: which shot and frame each frame of the video is")
ap.add_argument("--download", action="store_true", help="download the default BiRefNet weights (or --model's) into rembg's cache and exit")
ap.add_argument("--no-download", action="store_true", help="do not fetch weights; fall back to mediapipe if they are missing")
ap.add_argument("--native-size", action="store_true", help="keep the source's own frame size (a 16:9 take cut out for HyperFrames) in place of 1080x1920")
a = ap.parse_args()
if a.native_size and a.src:
    # the flow and MediaPipe sizes stay a half and a third of the frame, as they are at 1080x1920
    _w, _h = map(int, subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", a.src],
                                     capture_output=True, text=True, check=True).stdout.strip().split(",")[:2])
    OW, OH = _w // 2 * 2, _h // 2 * 2
    FW, FH, SW, SH = OW // 2, OH // 2, OW // 3, OH // 3

def cut_json():
    if not os.path.exists("cut.json"):
        return {}
    return json.load(open("cut.json", encoding="utf-8"))

def cut_mask(cut):
    m = cut.get("mask")
    if isinstance(m, dict):
        return m.get("file") or m.get("path") or "mask.mkv", m.get("model"), m.get("person")
    return m, cut.get("maskModel"), cut.get("person")

def windows():
    if a.windows:
        return [tuple(map(float, w.split("-"))) for w in a.windows.split(",") if w]
    src = open("captions.js", encoding="utf-8").read() if os.path.exists("captions.js") else ""
    m = re.search(r"window\.CAPTIONS\s*=\s*(\{.*\})\s*;?\s*$", src, re.S)
    flips = json.loads(m.group(1)).get("flips", []) if m else []
    return [(max(0, f["start"] - 0.1), f["end"] + 0.1) for f in flips if f and f.get("mode") == 7]  # an empty entry is no title

def have_rembg():
    try:
        import rembg, onnxruntime  # noqa: F401
        return True
    except ImportError:
        return False

def resolve_profile(requested, allow_download):
    """(model name or None, keyframe step) for a quality setting (fast or best); (None, None) for anything else.
    fast without its lite weights (and no download) takes the cached portrait weights on the same keyframes."""
    key = MODELS.get((requested or "").lower()) or (DEFAULT_MODEL if not requested else None)
    if key not in PROFILES:
        return None, None
    model, step = PROFILES[key]
    if key == "fast" and have_rembg() and not R.cached_weights(model) and not allow_download and R.cached_weights("birefnet-portrait"):
        model = "birefnet-portrait"
    return model, step

def resolve_model(requested, allow_download):
    """(model, note). A BiRefNet model is used when rembg is importable and its weights are cached or may be fetched;
    otherwise the MediaPipe preview, with a note saying so."""
    key = (requested or "").lower()
    if requested and key not in MODELS:
        raise SystemExit(f"unknown --model {requested!r}; use fast, best, video, birefnet-portrait, birefnet-general, birefnet-lite or mediapipe")
    want = MODELS.get(key) or DEFAULT_MODEL
    if want in PROFILES:
        want = resolve_profile(requested, allow_download)[0]
    if want == CLOUD.VIDEO:  # SAM 2.1 and ViTMatte live only in the cloud app
        return (want, None) if CLOUD_ON else sys.exit("the video quality runs on the cloud GPU only: set STUDIO_CLOUD=modal (kit/cloud/README.md), or use best or fast")
    if want == "mediapipe":
        return "mediapipe", None
    if CLOUD_ON and not requested:  # the default on the cloud GPU: the model runs there, so no rembg or weights are needed here
        return want, None
    if not have_rembg():
        if requested:
            raise SystemExit("rembg is not installed. Run: npm run effects:setup")
        return "mediapipe", "rembg is not installed (npm run effects:setup), so this mask is the MediaPipe preview: rough hair edges"
    if not R.cached_weights(want) and not allow_download:
        if requested:
            raise SystemExit(f"{want} weights are not cached and downloads are off (--no-download or MASK_NODL). Run: npm run effects:setup -- --birefnet")
        return "mediapipe", f"{want} weights are not cached and downloads are off, so this mask is the MediaPipe preview. Run: npm run effects:setup -- --birefnet"
    if CLOUD_ON:  # the model runs on the cloud GPU: no local memory needed (a fallback to local checks again)
        return want, None
    # memory (Will's Windows session, 2026-11-19: a BiRefNet mask was killed with 10 to 12 GB free): check before loading.
    # If the graphics chip does not fit and the processor does, use the processor.
    preferred, provider = R.preferred_provider(), R.pick_provider(want)
    need, free = R.matte_need_gb(want, provider), R.avail_gb()
    if preferred != provider and free is not None:
        note = (f"This computer has {free:.1f} GB free. The high-quality person mask on the graphics chip needs about "
                f"{R.matte_need_gb(want, preferred):.1f} GB, so this render uses the processor instead (about {need:.1f} GB). It can take longer.")
    else:
        note = None
    if free is not None and free < need and os.environ.get("MASK_FORCE") not in ("1", "true"):
        where = "on the graphics chip " if provider == "DmlExecutionProvider" else ""
        msg = (f"not enough free memory for the high-quality person mask: {where}it needs about {need:.1f} GB and {free:.1f} GB is free. "
               "Close other apps, or put the titles in front (--no-mask, or Title layer: front), or use the lighter mask (--mask mediapipe). "
               "MASK_FORCE=1 tries anyway.")
        if requested:
            print("ERROR: " + msg, flush=True)
            sys.exit(3)
        return "mediapipe", msg + " Using the MediaPipe preview for this render."
    return want, note

if a.download:
    m = MODELS.get((a.model or "").lower()) or DEFAULT_MODEL
    m = PROFILES[m][0] if m in PROFILES else m
    if m == "mediapipe":
        sys.exit(0)
    print(f"downloading {R.MATTE_MODELS[m]} (~{R.MATTE_MB[R.MATTE_MODELS[m]]} MB) from {R.MATTE_URLS[R.MATTE_MODELS[m]]}", flush=True)
    p = R.matte_weights(m)
    print("cached", p, f"({os.path.getsize(p) / 1048576:.0f} MB)")
    sys.exit(0)

if not a.src or not a.out:
    raise SystemExit("usage: mask.py src.mp4 mask.mkv [--model fast|best|video|birefnet-portrait|birefnet-general|birefnet-lite|mediapipe] [--windows ...] [--person person.mkv]")

cut = cut_json()
_, cut_model, cut_person = cut_mask(cut)
requested = a.model or os.environ.get("MASK_MODEL") or cut_model
allow_dl = not a.no_download and os.environ.get("MASK_NODL") not in ("1", "true")
model, note = resolve_model(requested, allow_dl)
profile = MODELS.get((requested or "").lower()) or DEFAULT_MODEL  # resolve_model already refused an unknown name
profile = profile if profile in PROFILES and model != "mediapipe" else None
if note:
    print("WARNING: " + note, flush=True)
person_path = a.person or cut_person
print(f"mask backend: {model}" + (f" ({profile})" if profile else "") + (" + person layer" if person_path else ""), flush=True)

W = windows()
clear = [list(map(float, c.split(","))) for c in a.clear]
clear += cut.get("maskClear", [])

def open_mediapipe():
    import mediapipe as mp
    from mediapipe.tasks.python import vision
    from mediapipe.tasks.python.core.base_options import BaseOptions
    mpath = os.path.join(ROOT, "effects", "vendor", "claude-video-effects", "models", "selfie_segmenter.tflite")
    if not os.path.exists(mpath):
        raise SystemExit("MediaPipe selfie segmenter missing: " + mpath)
    return vision.ImageSegmenter.create_from_options(vision.ImageSegmenterOptions(
        base_options=BaseOptions(model_asset_path=mpath),
        running_mode=vision.RunningMode.VIDEO, output_confidence_masks=True, output_category_mask=False)), mp

seg = mp = None
if model == "mediapipe":
    try:
        seg, mp = open_mediapipe()
    except (OSError, ImportError) as e:   # Windows Smart App Control blocks MediaPipe's unsigned DLL; ONNX Runtime still loads
        fb = next((m for m in ("birefnet-portrait", "birefnet-lite") if have_rembg() and R.cached_weights(m)), None)
        if not fb:
            raise SystemExit(f"MediaPipe could not load ({e}). Run: npm run effects:setup -- --birefnet")
        model, _ = resolve_model(fb, allow_dl)
        print(f"note: MediaPipe could not load ({e}); using {model} instead", flush=True)

def session():
    """The matte session (kit/mask_cache.py keeps it): the cloud one when STUDIO_CLOUD asks for it, else the model on this machine."""
    return MC.session(FALLBACK.get(model, model), R, CLOUD if CLOUD_ON else None)

cache_dir = os.path.join(a.cache, R.MATTE_MODELS.get(model, model)) if (a.cache and model != "mediapipe") else None
if cache_dir:
    os.makedirs(cache_dir, exist_ok=True)
# keyframe step: --key-every / MASK_KEY_EVERY, else the quality setting's (fast 7, best 1), else every 3rd frame
KEY = max(1, a.key_every if a.key_every is not None else (PROFILES[profile][1] if profile else 3)) if model != "mediapipe" else 1
MAX_EXTRA, EXTRA_ERR = (FAST_MAX_EXTRA, FAST_EXTRA_ERR) if profile == "fast" else (None, a.max_err)
perf = {"infer": 0, "extra_passes": 0, "infer_s": 0.0, "cache": 0, "flow": 0, "flow_fallback": 0, "kept": 0}
next_box = None
IDS = json.load(open(a.ids, encoding="utf-8")) if a.ids and os.path.exists(a.ids) else []
id_of = lambda k: IDS[k] if k < len(IDS) else None
DECODE = ["ffmpeg", "-v", "error", "-i", a.src, "-vf", f"scale={OW}:{OH}:flags=bicubic", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]

def cache_name(buf, k):
    """A matte's name in the cache: by shot and frame (frame-ids.json), else by the frame's pixels."""
    return "shot-v1-" + hashlib.sha1(json.dumps(id_of(k)).encode()).hexdigest() if id_of(k) else "boxed-v1-" + hashlib.sha1(buf).hexdigest()

def birefnet(rgb, at):
    """Raw matte for one frame: from the cache, else BiRefNet (then cached). at: (the frame's bytes, its number)."""
    global next_box, CLOUD_ON
    h, (buf, k) = None, at
    if cache_dir:
        h = cache_name(buf, k)
        f = os.path.join(cache_dir, h + ".png")
        if os.path.exists(f):
            m = cv2.imread(f, cv2.IMREAD_UNCHANGED)
            if m is not None and m.shape == (OH, OW):
                perf["cache"] += 1
                raw = m.astype(np.float32) / (65535 if m.dtype == np.uint16 else 255)
                next_box = R.person_box(raw)
                return raw
    m = session(); t = time.time(); passes = m.passes
    try:
        raw, next_box = m.boxed(rgb, next_box) if hasattr(m, "boxed") else R.matte_raw_boxed(m, rgb, next_box)
    except Exception as e:  # the cloud went away mid-run: the rest of the frames are matted here
        print(f"note: cloud cut-out stopped ({e}); going on with the model on this machine", flush=True)
        m.close(); MC.matter = None; CLOUD_ON = False  # session() would open the cloud again, and the local matte has no cloud session
        if R.avail_gb() is not None and R.avail_gb() < R.matte_need_gb(FALLBACK.get(model, model)) and os.environ.get("MASK_FORCE") not in ("1", "true"):
            print("ERROR: not enough free memory to go on with the person mask on this machine. MASK_FORCE=1 tries anyway.", flush=True); sys.exit(3)
        m = session(); passes = m.passes
        raw, next_box = R.matte_raw_boxed(m, rgb, next_box)
    perf["infer_s"] += time.time() - t; perf["infer"] += 1
    perf["extra_passes"] += m.passes - passes - 1
    if cache_dir and model not in FALLBACK:  # a stand-in matte stays out of the video cache, so the next run tries the cloud again
        tmp = os.path.join(cache_dir, h + ".tmp.png")
        cv2.imwrite(tmp, np.clip(raw * 65535 + 0.5, 0, 65535).astype(np.uint16)); os.replace(tmp, os.path.join(cache_dir, h + ".png"))
    return raw

def small_gray(rgb):
    return cv2.resize(cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY), (FW, FH), interpolation=cv2.INTER_AREA)

GX, GY = np.meshgrid(np.arange(FW, dtype=np.float32), np.arange(FH, dtype=np.float32))

def person_area(key):
    """Where the keyframe's person is, dilated, at the flow size (kept on the key)."""
    if "p" not in key:
        p = cv2.resize(key["a"], (FW, FH), interpolation=cv2.INTER_AREA) > 0.3
        key["p"] = cv2.dilate(p.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15))).astype(bool)
    return key["p"]

def warp_from(key, g, area=None):
    """Warp a keyframe's raw matte onto the frame with grey g. Returns (matte, mean error over the person). area is
    where to judge the error (both bracketing keys' people, so an empty key is judged where the other key's person is);
    by default the key's own person, and the whole frame when nobody is in it."""
    kg, ka = key["g"], key["a"]
    fl = cv2.calcOpticalFlowFarneback(g, kg, None, 0.5, 4, 21, 3, 5, 1.1, 0)  # for each pixel here, where it is in the key
    mx, my = GX + fl[..., 0], GY + fl[..., 1]
    wg = cv2.remap(kg, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    mxF = cv2.resize(mx * (OW / FW), (OW, OH)); myF = cv2.resize(my * (OH / FH), (OW, OH))
    wa = cv2.remap(ka, mxF, myF, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    person = person_area(key) if area is None else area
    diff = np.abs(wg.astype(np.int16) - g.astype(np.int16))
    err = float(diff[person].mean()) if person.any() else float(diff.mean())
    return wa, err

if CLOUD_ON and model != "mediapipe":  # the keyframes on the cloud GPU in one batch, into the cache the loop reads
    perf["cloud"] = CLOUD.prefetch(a.src, W, a.fps, KEY, id_of, cache_dir, cache_name, model, (OW, OH), DECODE)
    if getattr(CLOUD.prefetch, "failed", False) and not requested and profile == "best" and not os.environ.get("MASK_CLOUD_RETRIED"):
        # best was only the default because the cloud was up. It is not (the call failed), and best on every frame here is about
        # 12 s a frame, so start again with the cloud off (nothing is written yet): the plain default, fast, with its usual
        # fallbacks (the MediaPipe preview without rembg). An explicit best stays best and goes on here.
        print("note: the cloud cut-out failed, and best was only the default for it: going back to the fast mask on this machine", flush=True)
        os.execve(sys.executable, [sys.executable] + sys.argv, {**os.environ, "STUDIO_CLOUD": "off", "MASK_CLOUD_RETRIED": "1"})
dec = subprocess.Popen(DECODE, stdout=subprocess.PIPE)
enc = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "gray", "-s", f"{OW}x{OH}", "-r", str(a.fps), "-i", "-",
                        "-c:v", "ffv1", "-pix_fmt", "gray", a.out], stdin=subprocess.PIPE)
penc = None
if person_path:
    penc = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgra", "-s", f"{OW}x{OH}", "-r", str(a.fps), "-i", "-",
                             "-c:v", "ffv1", "-pix_fmt", "bgra", person_path], stdin=subprocess.PIPE)

zero = np.zeros((OH, OW), np.uint8)
zero_bgra = np.zeros((OH, OW, 4), np.uint8)
stats = [{"window": [round(x, 2), round(y, 2)], "frames": 0, "person": 0, "coverage": 0.0, "band": 0.0,
          "room": {"frames": 0, "worst": None}} for x, y in W]
room_frames, room_alphas = [], []
state = {"prev_a": None, "prev_g": None, "grid": None, "ema": None}
t0 = time.time()

done_dir = os.path.join(a.cache, "done") if a.cache and not person_path else None
HOW = [hashlib.sha1(b"".join(open(f, "rb").read() for f in (__file__, MC.__file__, R.__file__))).hexdigest(), model, profile, KEY, a.max_err, clear] if done_dir else None
SRC = [os.path.getsize(a.src), os.stat(a.src).st_mtime_ns] if done_dir else None
def win_of(t):
    return next((i for i, (x, y) in enumerate(W) if x <= t <= y), None)

stretch = MC.Stretch(done_dir, HOW, SRC, a.fps, (OW, OH), W, IDS, id_of, win_of)

def emit(raw, rgb, wi):
    """Clean up one raw matte and write it (and the person layer)."""
    alpha, _ = R.refine_frame(raw, rgb, state)
    for x0, y0, x1, y1 in clear:
        alpha[int(y0 * OH):int(y1 * OH), int(x0 * OW):int(x1 * OW)] = 0
    mu = np.ascontiguousarray(np.clip(alpha * 255 + 0.5, 0, 255).astype(np.uint8))
    s = stats[wi]; on = mu > 127
    s["frames"] += 1; s["person"] += int(on.mean() > 0.02); s["coverage"] += float(on.mean())
    s["band"] += float(mu[int(OH * 0.22):int(OH * 0.36)].mean() / 255)
    enc.stdin.write(mu.tobytes())
    stretch.write_frame(mu.tobytes())
    if (s["frames"] - 1) % room_step(wi) == 0:
        room_frames.append(cv2.resize(rgb, (270, 480), interpolation=cv2.INTER_AREA))
        room_alphas.append(cv2.resize(mu, (270, 480), interpolation=cv2.INTER_AREA))
    if penc:
        prgb, pa = R.decontaminate(rgb, alpha)
        penc.stdin.write(np.ascontiguousarray(np.dstack([prgb[..., 2], prgb[..., 1], prgb[..., 0], pa])).tobytes())

def room_step(wi):
    """Every how many frames the room check keeps one. A long window is thinned to about 240 frames: the model already
    holds most of the memory, and 240 small frames are about 125 MB."""
    return max(1, -(-int((W[wi][1] - W[wi][0]) * a.fps + 1) // 240))

def finish_room(wi, end_frame):
    room = stats[wi]["room"]
    first, step = end_frame - stats[wi]["frames"], room_step(wi)
    for hit in R.room_patches(room_frames, room_alphas):
        room["frames"] += 1
        patch = max(hit["patches"], key=lambda p: p["size"])
        if room["worst"] is None or patch["size"] > room["worst"]["size"]:
            room["worst"] = dict(patch, time=(first + hit["frame"] * step) / a.fps)
    room_frames.clear()
    room_alphas.clear()

def bracket(keys, k):
    """The nearest keyframe at or before frame k and the nearest at or after it."""
    lo = max((q for q in keys if q["k"] <= k), key=lambda q: q["k"], default=None)
    hi = min((q for q in keys if q["k"] >= k), key=lambda q: q["k"], default=None)
    return [q for q in (lo, hi) if q is not None]

def parts_for(keys, k, g):
    qs = bracket(keys, k)
    area = np.logical_or.reduce([person_area(q) for q in qs])
    return [(*warp_from(q, g, area), abs(k - q["k"])) for q in qs]

def blend(parts, limit):
    """The warped keyframe mattes, weighted by nearness; a warp over the error limit is left out. If all are over it
    (a hard cut inside a capped gap), only the best one is used, so the other shot's matte never ghosts in."""
    use = [p for p in parts if p[1] <= limit] or [min(parts, key=lambda p: p[1])]
    wsum = sum(1.0 / (d + 1e-3) for _, _, d in use)
    return sum(wa * (1.0 / (d + 1e-3)) for wa, _, d in use) / wsum

def flush(pending, key0, key1, wi):
    """Frames between two keyframes: flow-warp the nearest keys onto each and blend by distance.
    Unlimited (MAX_EXTRA None, a named model): a frame whose warp error says the flow cannot be trusted gets its own
    BiRefNet pass. Capped (the fast setting): the worst frame of the gap over EXTRA_ERR gets one pass and becomes a key
    for its neighbours, and the rest are warped even when the flow is rough, so the cost per second stays bounded."""
    keys = [q for q in (key0, key1) if q is not None]
    if not keys:
        for (k, rgb, buf, g) in pending:
            emit(birefnet(rgb, buf), rgb, wi)
        return
    raw_of = {}
    parts = {k: parts_for(keys, k, g) for (k, _, _, g) in pending}
    for _ in range(MAX_EXTRA or 0):
        bad = [(min(p[1] for p in parts[k]), k, rgb, buf, g) for (k, rgb, buf, g) in pending if k not in raw_of]
        bad = [b for b in bad if b[0] > EXTRA_ERR]
        if not bad:
            break
        _, k, rgb, buf, g = max(bad, key=lambda b: b[0])
        key = {"k": k, "g": g, "a": birefnet(rgb, buf)}
        perf["flow_fallback"] += 1
        raw_of[k] = key["a"]; keys.append(key)
        parts = {kk: parts_for(keys, kk, gg) for (kk, _, _, gg) in pending if kk not in raw_of}
    for (k, rgb, buf, g) in pending:
        if k in raw_of:
            emit(raw_of[k], rgb, wi); continue
        ps = parts[k]
        if MAX_EXTRA is None and min(p[1] for p in ps) > a.max_err:
            raw = birefnet(rgb, buf); perf["flow_fallback"] += 1
        else:
            raw = blend(ps, a.max_err * 1.5); perf["flow"] += 1
        emit(raw, rgb, wi)

k = -1
cur_w, key0, pending = None, None, []
while True:
    buf = dec.stdout.read(OW * OH * 3)
    k += 1
    end = len(buf) < OW * OH * 3
    t = k / a.fps
    wi = None if end else win_of(t)
    # leaving a window (or the file): finish the frames waiting for their next keyframe
    if cur_w is not None and wi != cur_w:
        if pending:
            last = pending.pop()  # the window's last frame is always a keyframe
            lk = {"k": last[0], "g": last[3], "a": birefnet(last[1], last[2]) if model != "mediapipe" else None}
            flush(pending, key0, lk, cur_w); emit(lk["a"], last[1], cur_w)
        if not stretch.inp: finish_room(cur_w, k)
        stretch.close_stretch(cur_w, stats)
        pending, key0, next_box = [], None, None
    if end:
        break
    if wi is None:
        enc.stdin.write(zero.tobytes())
        if penc: penc.stdin.write(zero_bgra.tobytes())
        cur_w = None
        continue
    rgb = np.frombuffer(buf, np.uint8).reshape(OH, OW, 3)
    if wi != cur_w:
        state.update(prev_a=None, prev_g=None, ema=None)
        cur_w = wi
        if done_dir: stretch.open_stretch(k, wi, stats)
    if stretch.inp:
        enc.stdin.write(stretch.read_frame(OW * OH)); perf["kept"] += 1
        continue
    if model == "mediapipe":
        sm = cv2.resize(rgb, (SW, SH), interpolation=cv2.INTER_AREA)
        tt = time.time()
        m = seg.segment_for_video(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(sm)), int(t * 1000))
        raw = cv2.resize(m.confidence_masks[-1].numpy_view().reshape(SH, SW).astype(np.float32), (OW, OH), interpolation=cv2.INTER_LINEAR)
        perf["infer_s"] += time.time() - tt; perf["infer"] += 1
        emit(raw, rgb, wi)
        continue
    g, buf = small_gray(rgb), (buf, k)
    # keyframes count from the start of their shot, so they are the same frames when the shot moves
    if key0 is None or (id_of(k)[1] if id_of(k) else k) % KEY == 0:
        key = {"k": k, "g": g, "a": birefnet(rgb, buf)}
        flush(pending, key0, key, wi); pending = []
        emit(key["a"], rgb, wi)
        key0 = key
    else:
        pending.append((k, rgb.copy(), buf, g))
    done = perf["infer"] + perf["cache"] + perf["flow"]
    if done and done % 24 == 0:
        print(f"mask {model}: {done} frames ({perf['infer']} BiRefNet, {perf['cache']} cached, {perf['flow']} flow), {time.time() - t0:.0f}s", flush=True)

written = k
if os.environ.get("MASK_KEEP_DONE") != "1": stretch.cleanup()   # kit/spoken_fx/matte_src.py runs on the same cache: the title windows' stretches stay
enc.stdin.close()
if penc: penc.stdin.close()
dec.stdout.close(); enc.wait(); dec.wait()
if penc: penc.wait()
for s in stats:
    n = max(1, s["frames"]); s["person"] = round(s["person"] / n, 3); s["coverage"] = round(s["coverage"] / n, 3); s["band"] = round(s["band"] / n, 3)
spf = round(perf["infer_s"] / perf["infer"], 3) if perf["infer"] else None
wall = round(time.time() - t0, 1)
masked = sum(s["frames"] for s in stats)
meta = {"src": a.src, "frames": written, "size": [OW, OH], "model": model, "quality": profile,
        "session": R.MATTE_MODELS.get(model, "selfie_segmenter"), "key_every": KEY,
        "s_per_frame": spf, "masked_frames": masked, "birefnet_frames": perf["infer"], "cached_frames": perf["cache"], "kept_frames": perf["kept"],
        "extra_passes": perf["extra_passes"], "flow_frames": perf["flow"], "flow_fallback": perf["flow_fallback"], "wall_s": wall,
        "windows": stats, "clear": clear, "person": person_path, "note": note, "cloud": perf.get("cloud")}
# drop the model before leftover cleanup, so peak memory falls once the last frame is encoded
MC.close_session()
seg = mp = None
gc.collect()
try:  # the matte read back as it will be used: full range, as many frames as the picture, on its own frame, and the head on every frame (kit/matte_check.py)
    import matte_check
    meta["checks"] = matte_check.check(a.out, a.src, [w[:2] for w in W] or None)
    for line in meta["checks"]["why"]:
        print(f"WARNING: the person cut-out: {line}", flush=True)
except Exception as e:  # never stop a render for the check itself: it says it did not run
    meta["checks"] = {"ok": None, "why": [f"the cut-out was not checked ({e})"]}
json.dump(meta, open(os.path.splitext(a.out)[0] + ".json", "w", encoding="utf-8"), indent=1)
for s in stats:
    print(f"mask {s['window'][0]:.2f}-{s['window'][1]:.2f}s: person in {s['person'] * 100:.0f}% of frames, coverage {s['coverage'] * 100:.1f}%, title band alpha {s['band']:.2f}")
    if s["room"]["frames"]:
        worst = s["room"]["worst"]
        print(f"Room match in {s['room']['frames']} frames. Largest at {worst['time']:.2f}s in box {[round(v, 3) for v in worst['box']]} ({worst['size']} analysis pixels). It may be room kept as part of the person.")
print(f"wrote {a.out} [{model}: {masked} frames masked, {perf['infer']} {'MediaPipe' if model == 'mediapipe' else 'BiRefNet'} at {spf if spf is not None else 'n/a'} s/frame, {perf['cache']} from the cache, {perf['flow']} by flow, {perf['kept']} as they were; {wall}s]")
if person_path:
    print("wrote", person_path)
