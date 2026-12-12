# The "video" person cut-out on a cloud GPU: SAM 2.1 follows the person through a run of frames from one seed matte on
# its first frame (the BiRefNet portrait matte modal_app.py makes), and ViTMatte turns each frame's tracked mask into a
# soft alpha (hair, fingers, the gap under an arm) in a band around its edge. Its own Modal app, deployed by
# kit/cloud/modal_bridge.py when this file changes, so it never redeploys "aigent-studio-cloud" (modal_app.py).
# In:  a video's name in the aigent-studio-video Volume (the bridge puts it there once, named by its hash), a segment
#      {k0, k1, seeds: [[k, 16-bit PNG matte of frame k], ...] every SEED_EVERY frames}, options (frame size, trimap band)
# Out: one alpha per frame as a 16-bit PNG (the format of kit/mask.py's cache), the frame the track was seeded on (the
#      first seed with a person; the frames before it are tracked backwards), a note when no seed has a person (then
#      every alpha is 0), the person's area per frame, seconds per stage, the GPU and its peak memory
# Licenses: SAM 2.1 code and weights Apache-2.0 (facebookresearch/sam2, facebook/sam2.1-hiera-*); ViTMatte code MIT,
# weights hustvl/vitmatte-small-composition-1k Apache-2.0. SAM 3.1 (Meta SAM License, gated) is not used.
# Pattern: modal-labs/modal-examples 06_gpu_and_ml/sam/segment_anything.py (SAM 2 video propagation in a Modal function).
# Bench: py -3 -m modal run kit/cloud/modal_video_matte.py --clip clip.mp4 --seed matte0.png --out dir
import hashlib
import json
import os
import time
import modal

APP_NAME = "aigent-studio-video-matte"
VIDEO_VOL = "aigent-studio-video"
SAM2_SHA = "2b90b9f5ceec907a1c18123530e92e794ad901a4"   # facebookresearch/sam2 main, 12-11 (PyPI "sam2" is someone's fork)
SAM_MODEL, SAM_REV = "facebook/sam2.1-hiera-small", "ee5bba1d82bb8749febdf90f45e84b687142ba03"   # Hugging Face commits,
VITMATTE, VITMATTE_REV = "hustvl/vitmatte-small-composition-1k", "6a58ad7646403c1df626fbd746900aec7361ea1d"  # read 12-12
SEED_EVERY = 48   # frames between the seed mattes a track is offered, so a person who walks in later is still found
MAX_SEG = 720   # frames in one call: SAM holds every frame on the GPU (12.6 MB each); 720 peaked at 19 GB of the L4's 24
W = "/weights"
weights = modal.Volume.from_name("aigent-studio-weights", create_if_missing=True)
videos = modal.Volume.from_name(VIDEO_VOL, create_if_missing=True)

image = (
    modal.Image.debian_slim(python_version="3.12")
    .apt_install("ffmpeg", "git")
    .pip_install("torch==2.14.1", "torchvision==0.29.2")
    .env({"SAM2_BUILD_CUDA": "0", "HF_HOME": W + "/hf"})   # no CUDA build: only SAM's hole filling uses it
    .pip_install(f"git+https://github.com/facebookresearch/sam2.git@{SAM2_SHA}", "transformers==5.27.1",
                 "opencv-python-headless==5.1.0.95", "numpy==2.5.5")
)
app = modal.App(APP_NAME)
BOOT = time.time()
MODELS = {}


def pick_seed(seeds, k0):
    """The first seed matte with a person in it -> (its frame within the track, its mask), or None when nobody is in any."""
    import numpy as np, cv2
    for k, png in seeds:
        m = cv2.imdecode(np.frombuffer(png, np.uint8), cv2.IMREAD_UNCHANGED)
        m = m.astype(np.float32) / (65535 if m.dtype == np.uint16 else 255) > 0.5
        if m.mean() > 0.001:
            return k - k0, m
    return None


@app.function(image=image, gpu="L4", volumes={W: weights, "/videos": videos}, cpu=4, memory=16384, timeout=1200,
              scaledown_window=15, max_containers=4)
def track_and_matte(src, seg, opts=None):
    """src: the video's file name in the Volume. seg: {"k0", "k1" (inclusive), "seeds": [[k, PNG bytes], ...]}.
    opts: {"size": [w, h], "inner", "outer"} -> {"alphas": [PNG bytes per frame k0..k1], "seed_k", "note", "area", "t",
    "gpu", "peak_gpu_gb"}"""
    import subprocess, tempfile
    import numpy as np, cv2, torch
    import torch.nn.functional as F
    from concurrent.futures import ThreadPoolExecutor
    o = {"size": [1080, 1920], "inner": 10, "outer": 20, **(opts or {})}
    k0, k1 = int(seg["k0"]), int(seg["k1"])
    if not 0 <= k0 <= k1 or k1 - k0 + 1 > MAX_SEG:
        raise ValueError(f"segment {k0}..{k1}: at most {MAX_SEG} frames")
    t, T0 = {"since_boot": round(time.time() - BOOT, 2)}, time.time()
    n = k1 - k0 + 1
    seed = pick_seed(seg["seeds"], k0)
    if seed is None:   # nobody in any seed frame: the honest answer is an empty matte, said out loud
        empty = cv2.imencode(".png", np.zeros((o["size"][1], o["size"][0]), np.uint16))[1].tobytes()
        return {"alphas": [empty] * n, "seed_k": None, "note": f"no person in any seed frame of {k0}..{k1}; its mattes are empty",
                "area": [0.0] * n, "t": t, "gpu": None, "peak_gpu_gb": 0}

    def lap(name, s):
        t[name] = round(time.time() - s, 2)
        return time.time()

    s = time.time()
    work = tempfile.mkdtemp()
    os.makedirs(work + "/f")
    if not os.path.exists("/videos/" + src):
        videos.reload()   # put there after this container started
    vf = f"select=between(n\\,{k0}\\,{k1}),scale={o['size'][0]}:{o['size'][1]}:flags=bicubic"   # kit/mask.py's frames
    subprocess.run(["ffmpeg", "-v", "error", "-i", "/videos/" + src, "-vf", vf, "-fps_mode", "passthrough", "-q:v", "2",
                    "-start_number", "0", work + "/f/%05d.jpg"], check=True)
    names = sorted(os.listdir(work + "/f"))
    if len(names) != n:
        raise ValueError(f"segment {k0}..{k1}: the video gave {len(names)} frames")
    s = lap("frames_out", s)

    from huggingface_hub import hf_hub_download
    from sam2.build_sam import HF_MODEL_ID_TO_FILENAMES, build_sam2_video_predictor
    from transformers import VitMatteForImageMatting
    if not MODELS:   # weights at pinned commits, into the Volume on the first run for every later container
        cfg, ckpt = HF_MODEL_ID_TO_FILENAMES[SAM_MODEL]
        MODELS["sam"] = build_sam2_video_predictor(cfg, hf_hub_download(SAM_MODEL, ckpt, revision=SAM_REV), device="cuda")
        MODELS["vm"] = VitMatteForImageMatting.from_pretrained(VITMATTE, revision=VITMATTE_REV).cuda().half().eval()
        weights.commit()
    sam, vm = MODELS["sam"], MODELS["vm"]
    s = lap("models", s)

    alphas, area, vit = {}, {}, 0.0

    def matte(k, logits):
        m = (logits[0, 0] > 0).float()[None, None]
        near = F.max_pool2d(m, 2 * o["outer"] + 1, 1, o["outer"])          # dilate (square)
        fg = 1 - F.max_pool2d(1 - m, 2 * o["inner"] + 1, 1, o["inner"])    # erode
        tm = torch.where(fg > 0, 1.0, torch.where(near > 0, 128 / 255, 0.0))[0]  # the processor's trimap / 255
        H, Wd = m.shape[-2:]
        a = torch.zeros((H, Wd), device="cuda")
        rows, cols = torch.where(near[0, 0].any(1))[0], torch.where(near[0, 0].any(0))[0]
        if len(rows):   # ViTMatte only on the box that can hold the person, padded; outside it the alpha is 0
            y0, y1 = max(0, rows[0].item() - 32), min(H, rows[-1].item() + 33)
            x0, x1 = max(0, cols[0].item() - 32), min(Wd, cols[-1].item() + 33)
            bgr = cv2.imread(f"{work}/f/{names[k]}")[y0:y1, x0:x1]
            img = torch.from_numpy(bgr).cuda().permute(2, 0, 1).flip(0).float() / 127.5 - 1   # RGB, mean 0.5 std 0.5
            tc = tm[:, y0:y1, x0:x1]
            h, w = y1 - y0, x1 - x0
            x = F.pad(torch.cat([img, tc])[None], (0, -w % 32, 0, -h % 32)).half()   # as VitMatteImageProcessor
            crop = vm(pixel_values=x).alphas[0, 0, :h, :w].float()
            a[y0:y1, x0:x1] = torch.where(tc[0] == 1, 1.0, torch.where(tc[0] == 0, 0.0, crop))
        area[k] = round(m.mean().item(), 4)
        alphas[k] = (a * 65535 + 0.5).clamp(0, 65535).to(torch.int32).cpu().numpy().astype(np.uint16)

    with torch.inference_mode(), torch.autocast("cuda", dtype=torch.bfloat16):
        # async: frames load onto the GPU while SAM tracks
        state = sam.init_state(work + "/f", offload_video_to_cpu=False, async_loading_frames=True)
        sam.add_new_mask(state, frame_idx=seed[0], obj_id=1, mask=seed[1])
        s = lap("sam_init", s)
        # from the seed to the end, then (a person who walked in) from the seed back to the first frame
        for rev in ([False, True] if seed[0] else [False]):
            for k, _, logits in sam.propagate_in_video(state, start_frame_idx=seed[0], reverse=rev):
                if k not in alphas:
                    v = time.time()
                    with torch.autocast("cuda", enabled=False):   # all on the GPU: one copy back per frame
                        matte(k, logits)
                    vit += time.time() - v
    t["vitmatte"] = round(vit, 2)
    s = lap("track_and_matte", s)
    t["sam_track"] = round(t["track_and_matte"] - vit, 2)
    with ThreadPoolExecutor(4) as pool:   # cv2 lets go of the GIL
        pngs = list(pool.map(lambda k: cv2.imencode(".png", alphas[k])[1].tobytes(), range(n)))
    lap("encode", s)
    t["total"] = round(time.time() - T0, 2)
    return {"alphas": pngs, "seed_k": k0 + seed[0], "note": None, "area": [area[k] for k in range(n)], "t": t,
            "gpu": torch.cuda.get_device_name(0), "peak_gpu_gb": round(torch.cuda.max_memory_allocated() / 2**30, 2)}


def put_video(path):
    """The video in the Volume once, named by its hash -> its name there."""
    h = hashlib.sha1()
    with open(path, "rb") as f:   # 1 MB at a time: a long take never sits in memory
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    name = h.hexdigest()[:16] + os.path.splitext(path)[1]
    if name not in {e.path.strip("/") for e in videos.listdir("/")}:
        with videos.batch_upload() as b:
            b.put_file(path, "/" + name)
    return name


@app.local_entrypoint()
def bench(clip: str, out: str, seed: str, runs: int = 2, k0: int = 0, k1: int = 719, samples: str = "0,200,400,719",
          inner: int = 10, outer: int = 20):
    """The clip's frames k0..k1, `runs` times in one app: the first call starts a container (cold), the next ones find it
    warm. Writes run<i>.json (seconds, areas, bytes) and the sample frames' alphas to `out`."""
    os.makedirs(out, exist_ok=True)
    s = time.time()
    name = put_video(clip)
    print(f"video in the Volume as {name} in {time.time() - s:.1f} s")
    seg = {"k0": k0, "k1": k1, "seeds": [[k0, open(seed, "rb").read()]]}
    fn = track_and_matte.with_options(scaledown_window=60)   # a 117 MB answer takes longer to come down than 15 s
    for i in range(1, runs + 1):
        s = time.time()
        r = fn.remote(name, seg, {"inner": inner, "outer": outer})
        r["t"]["wall"] = round(time.time() - s, 2)
        pngs = r.pop("alphas")
        r["png_mb"] = round(sum(map(len, pngs)) / 1048576, 1)
        for k in (int(v) for v in samples.split(",")):
            if k0 <= k <= k1:
                with open(os.path.join(out, f"run{i}-alpha{k}.png"), "wb") as f:
                    f.write(pngs[k - k0])
        with open(os.path.join(out, f"run{i}.json"), "w", encoding="utf-8") as f:
            json.dump(r, f)
        a = r["area"]
        jumps = sum(1 for x, y in zip(a, a[1:]) if abs(y - x) > 0.02)
        print(f"run {i}: {r['gpu']}, {len(pngs)} frames, peak {r['peak_gpu_gb']} GB, {r['png_mb']} MB of PNG, area {min(a)}-{max(a)}, jumps>2% {jumps}, t {r['t']}")
