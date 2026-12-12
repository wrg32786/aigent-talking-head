# near.py: things nearer than the person (a mic, a product held out, a desk in front) cover the titles too. Runs after
# kit/mask.py when cut.json has "maskNear": for the frames inside the title windows it takes depth from Depth Anything 3
# on the cloud GPU (kit/cloud/modal_depth.py, cached), and every pixel nearer than the person by more than a margin
# joins mask.mkv, the matte of what sits in front of the titles.
#   python kit/near.py base.mp4 mask.mkv [--ids frame-ids.json] [--windows 0.4-2.1,5.0-7.2] [--margin 0.08] [--cache maskcache]
# In:  the base video, the person mask kit/mask.py wrote, the title windows, frame-ids.json, STUDIO_CLOUD=modal
# Out: mask.mkv with the near things added (frames outside the windows as they were) and near.json (what it did). Without
#      the cloud, or with nobody in a frame, the mask stays as it was and near.json says why.
import argparse, hashlib, json, os, shutil, subprocess, sys, tempfile
import numpy as np, cv2

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from cloud import cloud_env, cloud_matte  # noqa: E402  (cloud_matte.segments: the same runs as the video mask)

MARGIN = 0.08   # how much nearer than the person (of the clip's depth range) a thing must be to cover the titles
OW, OH, FPS = 1080, 1920, 24   # kit/mask.py's frame size and rate
MODEL = "da3mono-large"


def combine(mask, depth, margin=MARGIN):
    """mask: uint8 matte (255 in front of the titles); depth: uint16 at any size (the model's own; resized to the mask's
    here), 65535 nearest. -> (matte with the things nearer than the person by more than margin added, with a soft edge;
    the share of the frame added). A frame with no person in it is left as it is: there is nothing to be nearer than."""
    person = mask > 127
    if person.sum() < 0.002 * mask.size:
        return mask, 0.0
    d = cv2.resize(depth.astype(np.float32) / 65535, (mask.shape[1], mask.shape[0]), interpolation=cv2.INTER_CUBIC)
    near = np.clip((d - float(np.median(d[person])) - margin) / 0.03, 0, 1)   # a 3% ramp, then a small blur: a soft edge
    near = cv2.GaussianBlur(near, (0, 0), 1.5)
    added = (near > 0.5) & ~person
    return np.maximum(mask, (near * 255 + 0.5).astype(np.uint8)), float(added.mean())


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("src"); ap.add_argument("mask")
    ap.add_argument("--ids"); ap.add_argument("--windows", default="")
    ap.add_argument("--margin", type=float, default=MARGIN)
    ap.add_argument("--cache", default=os.environ.get("MASK_CACHE", "maskcache"))
    a = ap.parse_args()
    W = [tuple(map(float, w.split("-"))) for w in a.windows.split(",") if w]
    ids = json.load(open(a.ids, encoding="utf-8")) if a.ids and os.path.exists(a.ids) else []
    id_of = lambda k: ids[k] if k < len(ids) else None
    report = os.path.splitext(a.mask)[0] + "-near.json"
    if not os.path.exists(a.mask):   # the person mask did not run (the reel goes on without it): nothing to add to
        print("note: no person mask, so nothing nearer than you is added; the titles stay as they are", flush=True)
        json.dump({"skipped": "no mask", "frames": 0}, open(report, "w", encoding="utf-8")); return
    n = int(subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-count_packets", "-show_entries", "stream=nb_read_packets", "-of", "csv=p=0", a.mask],
                           capture_output=True, text=True, check=True).stdout.strip() or 0)
    win = lambda k: next((i for i, (x, y) in enumerate(W) if x <= k / FPS <= y), None)
    ks = [k for k in range(n) if win(k) is not None]
    h = hashlib.sha1()
    with open(a.src, "rb") as f:   # 1 MB at a time: a long base never sits in memory
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    src_id = h.hexdigest()
    name = lambda k: "depth-v1-" + hashlib.sha1(json.dumps(id_of(k) if id_of(k) else [src_id, k]).encode()).hexdigest()
    cache = os.path.join(a.cache, MODEL) if a.cache else tempfile.mkdtemp(prefix="near-")
    os.makedirs(cache, exist_ok=True)
    have = lambda k: os.path.exists(os.path.join(cache, name(k) + ".png"))
    todo = cloud_matte.segments([(k, win(k), name(k), have(k)) for k in ks], id_of)
    if todo:
        prov = cloud_env.provider()
        if not prov:
            print("note: things nearer than you cannot cover the titles without the cloud GPU (STUDIO_CLOUD=modal); the titles stay behind you only", flush=True)
            json.dump({"skipped": "no cloud", "frames": len(ks)}, open(report, "w", encoding="utf-8")); return
        job = tempfile.mkdtemp(prefix="studio-cloud-depth-")
        try:
            segs = [{"k0": r[0][0], "k1": r[-1][0], "ids": [x[2] for x in r]} for r in todo]
            json.dump({"src": os.path.abspath(a.src), "size": [OW, OH], "segments": segs}, open(os.path.join(job, "job.json"), "w", encoding="utf-8"))
            print(f"cloud: depth for {sum(len(r) for r in todo)} frames on {prov.name}", flush=True)
            for fid, p in prov.run("depth", job, timeout=900 + 2 * len(ks))["frames"].items():
                shutil.copyfile(p, os.path.join(cache, fid + ".tmp.png")); os.replace(os.path.join(cache, fid + ".tmp.png"), os.path.join(cache, fid + ".png"))
        except Exception as e:   # the titles stay behind the person only; the reel goes on
            print(f"note: the depth for near things did not run ({e}); the titles stay behind you only", flush=True)
            json.dump({"skipped": str(e)[:300], "frames": len(ks)}, open(report, "w", encoding="utf-8")); return
        finally:
            shutil.rmtree(job, ignore_errors=True)
    tmp, added, inside = a.mask + ".near.mkv", [], set(ks)   # one frame at a time: a long reel's mask never sits in memory
    dec = subprocess.Popen(["ffmpeg", "-v", "error", "-i", a.mask, "-f", "rawvideo", "-pix_fmt", "gray", "-"], stdout=subprocess.PIPE)
    enc = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "gray", "-s", f"{OW}x{OH}", "-r", str(FPS), "-i", "-",
                            "-c:v", "ffv1", "-pix_fmt", "gray", tmp], stdin=subprocess.PIPE)
    for k in range(n):
        buf = dec.stdout.read(OW * OH)
        if len(buf) < OW * OH:
            break
        m = np.frombuffer(buf, np.uint8).reshape(OH, OW)
        d = cv2.imread(os.path.join(cache, name(k) + ".png"), cv2.IMREAD_UNCHANGED) if k in inside and have(k) else None
        if d is not None:
            m, share = combine(m, d, a.margin); added.append(share)
        enc.stdin.write(np.ascontiguousarray(m).tobytes())
    enc.stdin.close(); dec.wait()
    if enc.wait() != 0 or dec.returncode != 0:
        raise SystemExit("near.py: the mask could not be rewritten (ffmpeg failed); mask.mkv is unchanged")
    os.replace(tmp, a.mask)
    stats = {"frames": len(ks), "with_depth": len(added), "margin": a.margin, "model": MODEL, "added_mean": round(float(np.mean(added)) if added else 0.0, 4),
             "frames_with_near_things": sum(s > 0.001 for s in added)}
    json.dump(stats, open(report, "w", encoding="utf-8"))
    print(f"near things: {stats['frames_with_near_things']} of {len(ks)} title frames have something nearer than you covering the titles (margin {a.margin})", flush=True)


if __name__ == "__main__":
    main()
