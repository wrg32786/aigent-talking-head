# Slow motion on a cloud GPU: Practical-RIFE 4.25 makes the frames between a run of a video's frames, so a segment
# plays slower and stays smooth (cut.json "speed" below 1). Its own Modal app, so it never touches "aigent-studio-cloud".
# In:  a video's name in the aigent-studio-video Volume (put there once, named by its hash), a run of frames {k0, k1},
#      options (speed, frame size, quality)
# Out: the run, retimed, as one H.264 video (no sound: the caller lays the sound), its frame count, seconds per stage
# Licences: code hzwer/Practical-RIFE at bbfd2ea9, MIT. Weights: the README's 4.25 link (Google Drive file
# 1ZKjcbmt1hypiFprJPIKW0Tt0lr_2i7bg), which its README (line 16) puts under the same MIT licence. The zip is fetched once
# into the weights Volume and used only when its sha256 and those of the files taken from it match the pins below; the
# weights load as tensors only (torch.load weights_only=True), never as a pickle that could run code.
# Bench: py -3 -m modal run kit/cloud/modal_rife.py --clip clip.mp4 --out dir
import hashlib
import os
import time
import modal

APP_NAME = "aigent-studio-rife"
RIFE_SHA = "bbfd2ea909"   # hzwer/Practical-RIFE main, 2026-08-27 (MIT): model/warplayer.py
ZIP_ID = "1ZKjcbmt1hypiFprJPIKW0Tt0lr_2i7bg"   # the README's 4.25 link
PINS = {   # sha256, read 12-12 from two separate downloads
    "zip": "e63d481b7ae5d4a4e6ad7ac5b410ff78f3bf7be3b51b2e38ca8152747abde5b4",
    "train_log/flownet.pkl": "6615790efd627772917205db291f51cd392528a157ecbb2ecaeec3bff8eb6de2",
    "train_log/IFNet_HDv3.py": "655b4c772b037967b86c2dd31c8fa3b5323b79dd9a0e0088708d89149bbc8a32",
}
MAX_SEG = 720
W = "/weights"
weights = modal.Volume.from_name("aigent-studio-weights", create_if_missing=True)
videos = modal.Volume.from_name("aigent-studio-video", create_if_missing=True)
image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("ffmpeg", "git")
    .pip_install("torch==2.10.0", "numpy==2.2.6")
    .run_commands(f"git clone https://github.com/hzwer/Practical-RIFE /rife && cd /rife && git checkout {RIFE_SHA}")
)
app = modal.App(APP_NAME)
BOOT = time.time()
NET = {}


def sha(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    return h.hexdigest()


def model():
    """The 4.25 network on the GPU, from the pinned zip (fetched into the Volume the first time)."""
    import io, sys, zipfile, urllib.request, torch
    if "net" in NET:
        return NET["net"]
    d, z = W + "/rife-4.25", W + "/rife-4.25/rife-4.25.zip"
    if not os.path.exists(z) or sha(z) != PINS["zip"]:
        os.makedirs(d, exist_ok=True)
        with urllib.request.urlopen(f"https://drive.usercontent.google.com/download?id={ZIP_ID}&export=download&confirm=t", timeout=120) as r:
            data = r.read()
        if hashlib.sha256(data).hexdigest() != PINS["zip"]:
            raise RuntimeError("the RIFE 4.25 download is not the pinned file; refused")
        with open(z + ".tmp", "wb") as f:
            f.write(data)
        os.replace(z + ".tmp", z)
        weights.commit()
    with zipfile.ZipFile(z) as zf:
        for name in ("train_log/flownet.pkl", "train_log/IFNet_HDv3.py"):
            if hashlib.sha256(zf.read(name)).hexdigest() != PINS[name]:
                raise RuntimeError(f"{name} in the RIFE zip is not the pinned file; refused")
        zf.extract("train_log/IFNet_HDv3.py", d)
        state = torch.load(io.BytesIO(zf.read("train_log/flownet.pkl")), map_location="cpu", weights_only=True)
    sys.path[:0] = [d, "/rife"]   # IFNet_HDv3 from the pinned zip first (the repo has a train_log of its own), model/warplayer.py from the repo
    from train_log.IFNet_HDv3 import IFNet
    net = IFNet()
    state = {k.replace("module.", ""): v for k, v in state.items()}
    state = {k: v for k, v in state.items() if not k.startswith(("teacher.", "caltime."))}   # training-only parts, unused by IFNet at inference
    net.load_state_dict(state, strict=True)   # every other tensor, no more, no less
    NET["net"] = net.cuda().eval()
    return NET["net"]


@app.function(image=image, gpu="L4", volumes={W: weights, "/videos": videos}, cpu=4, memory=16384, timeout=1800,
              scaledown_window=15, max_containers=4)
def retime(src, seg, opts=None):
    """src: the video's file name in the Volume. seg: {"k0", "k1" (inclusive)}. opts: {"speed" (0.25 to 1), "size": [w, h],
    "crf"} -> {"video": H.264 bytes, "frames": count, "t", "gpu", "peak_gpu_gb"}. Frame j of the result shows the source at
    k0 + j * speed: the frames between are made by RIFE, one pair of source frames in memory at a time."""
    import subprocess, numpy as np, torch, torch.nn.functional as F
    o = {"speed": 0.5, "size": [1080, 1920], "crf": 14, **(opts or {})}
    s, (w, h) = float(o["speed"]), o["size"]
    k0, k1 = int(seg["k0"]), int(seg["k1"])
    if not 0.25 <= s <= 1:
        raise ValueError("speed: 0.25 to 1 here (faster than 1 needs no new frames)")
    if not 0 <= k0 < k1 or k1 - k0 + 1 > MAX_SEG:
        raise ValueError(f"segment {k0}..{k1}: 2 to {MAX_SEG} frames")
    t, T0 = {"since_boot": round(time.time() - BOOT, 2)}, time.time()
    if not os.path.exists("/videos/" + src):
        videos.reload()
    net = model()
    t["model"] = round(time.time() - T0, 2)
    n_in, size = k1 - k0 + 1, w * h * 3
    n_out = int(round((n_in - 1) / s)) + 1
    dec = subprocess.Popen(["ffmpeg", "-v", "error", "-i", "/videos/" + src, "-vf", f"fps=24,select=between(n\\,{k0}\\,{k1}),scale={w}:{h}:flags=bicubic",
                            "-fps_mode", "passthrough", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE)
    out = "/tmp/retimed.mp4"
    enc = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{w}x{h}", "-r", "24", "-i", "-",
                            "-c:v", "libx264", "-preset", "medium", "-crf", str(o["crf"]), "-pix_fmt", "yuv420p", out], stdin=subprocess.PIPE)
    ph, pw = ((h - 1) // 128 + 1) * 128, ((w - 1) // 128 + 1) * 128   # sides padded to 128, as Practical-RIFE does at scale 1
    gpu_t = 0.0

    def frame():
        b = dec.stdout.read(size)
        if len(b) < size:
            return None
        x = torch.from_numpy(np.frombuffer(b, np.uint8).reshape(h, w, 3).copy()).cuda().permute(2, 0, 1)[None].float() / 255
        return F.pad(x, (0, pw - w, 0, ph - h))
    a, b, ka = frame(), frame(), 0   # the source pair (ka, ka + 1) around the time asked for
    with torch.inference_mode(), torch.autocast("cuda", dtype=torch.float16):   # fp16 where safe, as Practical-RIFE --fp16
        for j in range(n_out):
            at = j * s
            while at >= ka + 1 and b is not None and ka + 1 < n_in - 1:
                a, b, ka = b, frame(), ka + 1
            f = at - ka
            if f < 1e-3 or b is None:
                y = a
            elif f > 1 - 1e-3:
                y = b
            else:
                g = time.time()
                y = net(torch.cat((a, b), 1), f, [16, 8, 4, 2, 1])[2][-1]   # the 4.25 default scales
                torch.cuda.synchronize(); gpu_t += time.time() - g
            enc.stdin.write((y[0, :, :h, :w].clamp(0, 1) * 255 + 0.5).byte().permute(1, 2, 0).contiguous().cpu().numpy().tobytes())
    enc.stdin.close(); enc.wait(); dec.stdout.close(); dec.wait()
    if enc.returncode != 0:
        raise RuntimeError("the retimed frames could not be encoded")
    t["interp_gpu"] = round(gpu_t, 2)
    t["total"] = round(time.time() - T0, 2)
    with open(out, "rb") as f:
        data = f.read()
    return {"video": data, "frames": n_out, "t": t, "gpu": torch.cuda.get_device_name(0),
            "peak_gpu_gb": round(torch.cuda.max_memory_allocated() / 2**30, 2)}


@app.local_entrypoint()
def bench(clip: str, out: str, runs: int = 2, k0: int = 0, k1: int = 359, speed: float = 0.5):
    """The clip's frames k0..k1 at `speed`, `runs` times (cold, then warm). Writes run<i>.mp4 and prints the timings."""
    import sys
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from modal_video_matte import put_video
    os.makedirs(out, exist_ok=True)
    name = put_video(clip)
    fn = retime.with_options(scaledown_window=60)
    for i in range(1, runs + 1):
        st = time.time()
        r = fn.remote(name, {"k0": k0, "k1": k1}, {"speed": speed})
        r["t"]["wall"] = round(time.time() - st, 2)
        with open(os.path.join(out, f"run{i}.mp4"), "wb") as f:
            f.write(r.pop("video"))
        print(f"run {i}: {r['gpu']}, {k1 - k0 + 1} frames at speed {speed} -> {r['frames']}, peak {r['peak_gpu_gb']} GB, t {r['t']}")
