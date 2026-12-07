# The person cut-out (kit/mask.py) on a cloud GPU. Two thin hooks, so mask.py's keyframes, optical flow, cache and
# cleanup stay exactly as they are:
#   prefetch()   before mask.py's frame loop: works out which frames will be keyframes, mattes the ones not in the
#                cache on the cloud in one parallel batch, and writes them into the cache. The loop then finds them there.
#   CloudMatter  stands in for mask_refine.Matter for the frames nobody could predict (fast's extra pass on a frame
#                the flow got wrong): one warm bridge process, one frame per round trip.
# In:  the source video, the title windows, fps, the keyframe step, mask.py's frame ids and cache name rule, the model
# Out: prefetch() -> {"frames", "matted", "cached", "wall_s", "infer_s"} or None (cloud off or failed: mask.py goes on
#      locally); CloudMatter.boxed(rgb, box) -> (raw matte, next box), as mask_refine.matte_raw_boxed
# A matte from the cloud is the same BiRefNet as the local one (kit/cloud/modal_app.py runs kit/mask_refine.py on the
# GPU) from a JPEG (quality 95) of the frame: within a few levels of the local matte, and the cleanup after it is local.
import json, os, shutil, subprocess, sys, tempfile, time
import numpy as np, cv2

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import cloud_env  # noqa: E402
import mask_refine as R  # noqa: E402

JPEG_Q = 95


def active():
    """The provider when the cloud is on and set up, else None."""
    return cloud_env.provider()


def default_quality(on=None):
    """The person mask's default quality setting when nobody picked one: best (birefnet-portrait on every frame) when the
    cloud GPU is on and set up, else fast (birefnet-lite on every 7th frame, the one that is quick on a plain CPU). On the
    rented L4 portrait is about 0.66 s a frame, a few cents a reel, and it has no chair ghost or soft keyframe flow."""
    on = active() is not None if on is None else on
    return "best" if on else "fast"


class KeyPicker:
    """mask.py's keyframe rule, one frame at a time: in each title window its first frame, every frame whose number in
    its shot (frame_id(k)[1], else k) is a multiple of the step, and its last frame. feed(k) returns the frames that
    are now known to be keyframes (the last frame of a window is only known one frame later)."""
    def __init__(self, windows, fps, key, frame_id):
        self.windows, self.fps, self.key, self.frame_id = windows, fps, key, frame_id
        self.prev_w, self.maybe_last = None, None

    def win(self, k):
        return next((i for i, (x, y) in enumerate(self.windows) if x <= k / self.fps <= y), None)

    def feed(self, k):
        out, w = [], self.win(k)
        if self.prev_w is not None and w != self.prev_w and self.maybe_last is not None:
            out.append(self.maybe_last)
        self.maybe_last = None
        if w is not None:
            fid = self.frame_id(k)
            if w != self.prev_w or (fid[1] if fid else k) % self.key == 0:
                out.append(k)
            else:
                self.maybe_last = k
        self.prev_w = w
        return out

    def end(self):
        last, self.maybe_last = self.maybe_last, None
        return [last] if last is not None else []


def prefetch(src, windows, fps, key, frame_id, cache_dir, cache_name, model, size, decode_args):
    """Matte the keyframes missing from the cache on the cloud, into the cache. Never raises."""
    prov = active()
    if not prov or not cache_dir or not windows:
        return None
    t0 = time.time()
    job = tempfile.mkdtemp(prefix="studio-cloud-matte-")
    try:
        OW, OH = size
        dec = subprocess.Popen(decode_args, stdout=subprocess.PIPE)
        n, k, cached, held, files = OW * OH * 3, 0, 0, {}, []

        def take(kk):  # a keyframe: skip it when cached, else a JPEG of it for the upload (no raw frames pile up)
            nonlocal cached
            name = cache_name(held[kk], kk)
            if os.path.exists(os.path.join(cache_dir, name + ".png")):
                cached += 1; return
            rgb = np.frombuffer(held[kk], np.uint8).reshape(OH, OW, 3)
            ok, jpg = cv2.imencode(".jpg", cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, JPEG_Q])
            with open(os.path.join(job, f"f{kk:06d}.jpg"), "wb") as f:
                f.write(jpg.tobytes())
            files.append({"id": name, "file": f"f{kk:06d}.jpg"})

        kp = KeyPicker(windows, fps, key, frame_id)
        while True:
            buf = dec.stdout.read(n)
            if len(buf) < n:
                break
            held[k] = buf                       # this frame may still turn out to be its window's last
            for kk in kp.feed(k):
                take(kk)
            held = {q: v for q, v in held.items() if q == kp.maybe_last}
            k += 1
        for kk in kp.end():
            take(kk)
        held = None
        dec.wait()
        res = {"infer_s": 0.0, "frames": {}}
        if files:
            with open(os.path.join(job, "job.json"), "w", encoding="utf-8") as f:
                json.dump({"model": model, "frames": files}, f)
            print(f"cloud: matting {len(files)} keyframes on {prov.name} ({cached} already cached)", flush=True)
            res = prov.run("matte", job, timeout=max(300, 6 * len(files)))
        put = 0
        for name, p in res["frames"].items():
            m = cv2.imread(p, cv2.IMREAD_UNCHANGED)
            if m is None or m.shape != (OH, OW):
                continue
            tmp = os.path.join(cache_dir, name + ".tmp.png")
            shutil.copyfile(p, tmp); os.replace(tmp, os.path.join(cache_dir, name + ".png")); put += 1
        out = {"frames": len(files) + cached, "matted": put, "cached": cached, "wall_s": round(time.time() - t0, 2), "infer_s": res.get("infer_s", 0)}
        print(f"cloud: {put} keyframe mattes from {prov.name} in {out['wall_s']} s (GPU {out['infer_s']} s), {cached} were cached", flush=True)
        return out
    except Exception as e:
        print(f"note: the cloud cut-out did not run ({e}); this mask is made on this machine", flush=True)
        prefetch.failed = True   # mask.py: a default of best was only for a working cloud, so it goes back to fast
        return None
    finally:
        shutil.rmtree(job, ignore_errors=True)


class CloudMatter:
    """mask_refine.Matter's place for single frames: a warm bridge process (modal_bridge.py serve) keeps the Modal
    client and the container hot, so a frame is one round trip."""
    def __init__(self, provider, model):
        py = cloud_env.modal_python()
        if not py or provider.name != "modal":
            raise RuntimeError("no warm bridge for this backend")
        self.model, self.passes, self.provider = model, 0, "cloud:" + provider.name
        self.dir = tempfile.mkdtemp(prefix="studio-cloud-frame-")
        self.p = subprocess.Popen([py, os.path.join(HERE, "modal_bridge.py"), "serve", self.dir], stdin=subprocess.PIPE,
                                  stdout=subprocess.PIPE, stderr=sys.stderr, env=cloud_env.clean_env(), text=True)
        self.k = 0

    def boxed(self, rgb, box=None):
        self.passes += 1; self.k += 1
        fn = os.path.join(self.dir, f"s{self.k}.jpg")
        ok, jpg = cv2.imencode(".jpg", cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, JPEG_Q])
        with open(fn, "wb") as f:
            f.write(jpg.tobytes())
        self.p.stdin.write(json.dumps({"model": self.model, "file": fn}) + "\n"); self.p.stdin.flush()
        line = self.p.stdout.readline()
        r = json.loads(line) if line.strip() else {"ok": False, "error": "the bridge stopped"}
        os.remove(fn)
        if not r.get("ok"):
            raise RuntimeError(r.get("error"))
        m = cv2.imread(r["file"], cv2.IMREAD_UNCHANGED); os.remove(r["file"])
        raw = m.astype(np.float32) / (65535 if m.dtype == np.uint16 else 255)
        if raw.shape != rgb.shape[:2]:
            raw = cv2.resize(raw, (rgb.shape[1], rgb.shape[0]), interpolation=cv2.INTER_LINEAR)
        return raw, R.person_box(raw)

    def close(self):
        try:
            self.p.stdin.close(); self.p.wait(timeout=30)
        except Exception:
            self.p.kill()
        shutil.rmtree(self.dir, ignore_errors=True)


def session(model):
    """A CloudMatter when the cloud is on, else None (mask.py loads the local model)."""
    prov = active()
    if not prov:
        return None
    try:
        return CloudMatter(prov, model)
    except Exception as e:
        print(f"note: no cloud session ({e}); the model loads on this machine", flush=True)
        return None
