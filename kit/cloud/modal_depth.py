# How far each pixel is, frame by frame, on a cloud GPU: Depth Anything 3 (an Apache-2.0 variant) over a run of a
# video's frames, for effects that place something by distance (text behind near objects, fog behind the person,
# parallax). Its own Modal app, so it never touches "aigent-studio-cloud" (kit/cloud/modal_app.py).
# In:  a video's name in the aigent-studio-video Volume (put there once, named by its hash), a segment {k0, k1}, options
#      (frame size, model, processing resolution, frames per batch)
# Out: one depth per frame as a 16-bit PNG (0 far, 65535 near) at the model's own size (about 504x280 for a 1080x1920
#      frame; the caller resizes, so a 30 s clip comes back as about 120 MB, not 1.4 GB), normalized over the whole segment
#      so a frame does not change its mind about distance from the next; the near and far depth values; seconds per
#      stage; the GPU
# Licenses: code ByteDance-Seed/Depth-Anything-3 Apache-2.0; weights depth-anything/DA3MONO-LARGE, DA3-BASE, DA3-SMALL
# and DA3METRIC-LARGE Apache-2.0. DA3-LARGE, DA3-GIANT and the nested models are CC-BY-NC-4.0 and are never used.
# Bench: py -3 -m modal run kit/cloud/modal_depth.py --clip clip.mp4 --out dir
import hashlib
import json
import os
import time
import modal

APP_NAME = "aigent-studio-depth"
DA3_SHA = "3d835ec1a5802d64a8b8b15f817a1ab54809bfe4"   # ByteDance-Seed/Depth-Anything-3 main, 12-12
MODELS = {   # Hugging Face commits, read 12-12; Apache-2.0 only
    "depth-anything/DA3MONO-LARGE": "f465978e61",
    "depth-anything/DA3-BASE": "f4a6c9b3c9",
    "depth-anything/DA3-SMALL": "e08cab65ca",
}
MAX_SEG = 720
W = "/weights"
weights = modal.Volume.from_name("aigent-studio-weights", create_if_missing=True)
videos = modal.Volume.from_name("aigent-studio-video", create_if_missing=True)
image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("ffmpeg", "git", "libgl1", "libglib2.0-0")
    .pip_install("torch==2.10.0", "torchvision==0.25.0", "xformers==0.0.34")
    .env({"HF_HOME": W + "/hf"})
    .pip_install(f"git+https://github.com/ByteDance-Seed/Depth-Anything-3.git@{DA3_SHA}", "addict==2.4.0")   # its model imports addict, undeclared
)
app = modal.App(APP_NAME)
BOOT = time.time()
LOADED = {}


@app.function(image=image, gpu="L4", volumes={W: weights, "/videos": videos}, cpu=4, memory=16384, timeout=1200,
              scaledown_window=15, max_containers=4)
def depth(src, seg, opts=None):
    """src: the video's file name in the Volume. seg: {"k0", "k1" (inclusive)}. opts: {"size": [w, h], "model",
    "process_res", "batch"} -> {"depths": [PNG bytes per frame k0..k1], "near", "far", "t", "gpu", "peak_gpu_gb"}"""
    import glob, subprocess, tempfile
    import numpy as np, cv2, torch
    from concurrent.futures import ThreadPoolExecutor
    from huggingface_hub import snapshot_download
    o = {"size": [1080, 1920], "model": "depth-anything/DA3MONO-LARGE", "process_res": 504, "batch": 16, **(opts or {})}
    if o["model"] not in MODELS:
        raise ValueError("model: one of " + ", ".join(MODELS) + " (the Apache-2.0 variants)")
    k0, k1 = int(seg["k0"]), int(seg["k1"])
    if not 0 <= k0 <= k1 or k1 - k0 + 1 > MAX_SEG:
        raise ValueError(f"segment {k0}..{k1}: at most {MAX_SEG} frames")
    t, T0 = {"since_boot": round(time.time() - BOOT, 2)}, time.time()

    def lap(name, s):
        t[name] = round(time.time() - s, 2)
        return time.time()

    s = time.time()
    work = tempfile.mkdtemp()
    os.makedirs(work + "/f")
    if not os.path.exists("/videos/" + src):
        videos.reload()
    vf = f"select=between(n\\,{k0}\\,{k1}),scale={o['size'][0]}:{o['size'][1]}:flags=bicubic"
    subprocess.run(["ffmpeg", "-v", "error", "-i", "/videos/" + src, "-vf", vf, "-fps_mode", "passthrough", "-q:v", "2",
                    "-start_number", "0", work + "/f/%05d.jpg"], check=True)
    names = sorted(glob.glob(work + "/f/*.jpg"))
    if len(names) != k1 - k0 + 1:
        raise ValueError(f"segment {k0}..{k1}: the video gave {len(names)} frames")
    s = lap("frames_out", s)

    from depth_anything_3.api import DepthAnything3
    if o["model"] not in LOADED:
        path = snapshot_download(o["model"], revision=MODELS[o["model"]])   # the pinned commit, into the Volume
        LOADED[o["model"]] = DepthAnything3.from_pretrained(path).to(torch.device("cuda")).eval()
        weights.commit()
    model = LOADED[o["model"]]
    s = lap("model", s)

    raw = []
    with torch.inference_mode():
        for i in range(0, len(names), o["batch"]):   # each frame on its own (a monocular model), a batch at a time
            pred = model.inference(names[i:i + o["batch"]], process_res=o["process_res"])
            raw.extend(np.asarray(pred.depth, np.float32))
    s = lap("depth", s)

    # one scale for the whole segment: inverse depth (near is large), clipped at its 1st and 99th percentiles
    inv = [1.0 / np.maximum(d, 1e-6) for d in raw]
    allv = np.concatenate([x.ravel()[::97] for x in inv])
    lo, hi = float(np.percentile(allv, 1)), float(np.percentile(allv, 99))

    def png(x):
        return cv2.imencode(".png", np.clip((x - lo) / max(hi - lo, 1e-9) * 65535 + 0.5, 0, 65535).astype(np.uint16))[1].tobytes()
    with ThreadPoolExecutor(4) as pool:
        pngs = list(pool.map(png, inv))
    lap("encode", s)
    t["total"] = round(time.time() - T0, 2)
    return {"depths": pngs, "near": hi, "far": lo, "t": t, "gpu": torch.cuda.get_device_name(0), "model": o["model"],
            "peak_gpu_gb": round(torch.cuda.max_memory_allocated() / 2**30, 2), "depth_size": list(raw[0].shape)}


def put_video(path):
    """The video in the Volume once, named by its hash -> its name there."""
    h = hashlib.sha1()
    with open(path, "rb") as f:   # 1 MB at a time
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    name = h.hexdigest()[:16] + os.path.splitext(path)[1]
    if name not in {e.path.strip("/") for e in videos.listdir("/")}:
        with videos.batch_upload() as b:
            b.put_file(path, "/" + name)
    return name


@app.local_entrypoint()
def bench(clip: str, out: str, runs: int = 2, k0: int = 0, k1: int = 719, model: str = "depth-anything/DA3MONO-LARGE",
          batch: int = 16, samples: str = "0,200,400,719"):
    """The clip's frames k0..k1, `runs` times (cold, then warm). Writes run<i>.json and the sample frames' depth PNGs."""
    os.makedirs(out, exist_ok=True)
    name = put_video(clip)
    fn = depth.with_options(scaledown_window=60)
    for i in range(1, runs + 1):
        s = time.time()
        r = fn.remote(name, {"k0": k0, "k1": k1}, {"model": model, "batch": batch})
        r["t"]["wall"] = round(time.time() - s, 2)
        pngs = r.pop("depths")
        r["png_mb"] = round(sum(map(len, pngs)) / 1048576, 1)
        for k in (int(v) for v in samples.split(",")):
            if k0 <= k <= k1:
                with open(os.path.join(out, f"run{i}-depth{k}.png"), "wb") as f:
                    f.write(pngs[k - k0])
        with open(os.path.join(out, f"run{i}.json"), "w", encoding="utf-8") as f:
            json.dump(r, f)
        print(f"run {i}: {r['gpu']}, {r['model']}, {len(pngs)} frames at {r['depth_size']}, peak {r['peak_gpu_gb']} GB, {r['png_mb']} MB, t {r['t']}")
