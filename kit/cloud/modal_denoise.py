# Cleaner take sound on a cloud CPU: DeepFilterNet3 takes the room noise out of a take's sound, sample for sample the same
# length. Its own Modal app, so it never touches "aigent-studio-cloud".
# In:  a 48 kHz WAV's name in the aigent-studio-video Volume (put there once, named by its hash), options (attenuation limit)
# Out: the cleaned sound as 48 kHz 16-bit WAV bytes with exactly the input's samples and channels; seconds per stage
# Licences: Rikorose/DeepFilterNet code and the DeepFilterNet3 weights, MIT or Apache-2.0 (its README, "License"): deepfilternet
# 0.5.6 from PyPI; the weights zip from the repo at a pinned commit, used only when its sha256 and those of the files taken from
# it match the pins, and loaded as tensors only (torch.load weights_only=True), never as a pickle that could run code.
# Bench: py -3 -m modal run kit/cloud/modal_denoise.py --wav take.wav --out dir
import hashlib
import io
import os
import time
import modal

APP_NAME = "aigent-studio-denoise"
DF_COMMIT = "7b14b895fe7fc42cab72b4a4c1e49c982bd6404b"   # Rikorose/DeepFilterNet main, 2026-11-06
ZIP_URL = f"https://raw.githubusercontent.com/Rikorose/DeepFilterNet/{DF_COMMIT}/models/DeepFilterNet3.zip"
PINS = {   # sha256, read 12-12 from two separate downloads
    "zip": "49c52edc8947ae1f9bf50d81530beaf3a2c3245aeaf34b6f31ff535cd22284d2",
    "DeepFilterNet3/checkpoints/model_120.ckpt.best": "23b92884f63ccf54bb026014604625ab231657b6480df65db4095c4c171e6003",
    "DeepFilterNet3/config.ini": "415eb925d44990d938fb739f514aa3662c1ec0ea836cff044fa1291b82cb4290",
}
SR, CHUNK, OVER = 48000, 30.0, 0.5   # seconds a piece and of overlap: a long take never sits in the model whole
W = "/weights"
weights = modal.Volume.from_name("aigent-studio-weights", create_if_missing=True)
videos = modal.Volume.from_name("aigent-studio-video", create_if_missing=True)
image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("ffmpeg", "git")   # deepfilternet reads its own version through git
    .pip_install("torch==2.0.1", "torchaudio==2.0.2", index_url="https://download.pytorch.org/whl/cpu")
    .pip_install("deepfilternet==0.5.6", "numpy==1.26.4")
)
app = modal.App(APP_NAME)
BOOT = time.time()
NET = {}


def model():
    """DeepFilterNet3 from the pinned zip (fetched into the Volume the first time), its checkpoint read as tensors only."""
    import functools, urllib.request, zipfile, torch
    if "m" in NET:
        return NET["m"]
    d, z = W + "/deepfilternet3", W + "/deepfilternet3/DeepFilterNet3.zip"
    if not os.path.exists(z) or hashlib.sha256(open(z, "rb").read()).hexdigest() != PINS["zip"]:
        os.makedirs(d, exist_ok=True)
        with urllib.request.urlopen(ZIP_URL, timeout=120) as r:
            data = r.read()
        if hashlib.sha256(data).hexdigest() != PINS["zip"]:
            raise RuntimeError("the DeepFilterNet3 download is not the pinned file; refused")
        with open(z + ".tmp", "wb") as f:
            f.write(data)
        os.replace(z + ".tmp", z)
        weights.commit()
    with zipfile.ZipFile(z) as zf:
        for name in ("DeepFilterNet3/checkpoints/model_120.ckpt.best", "DeepFilterNet3/config.ini"):
            if hashlib.sha256(zf.read(name)).hexdigest() != PINS[name]:
                raise RuntimeError(f"{name} in the DeepFilterNet3 zip is not the pinned file; refused")
        zf.extractall("/tmp/df")
    from df.enhance import init_df
    load, torch.load = torch.load, functools.partial(torch.load, weights_only=True)   # the checkpoint is a plain state dict
    try:
        m, state, _ = init_df(model_base_dir="/tmp/df/DeepFilterNet3", log_level="ERROR")
    finally:
        torch.load = load
    NET["m"] = (m, state)
    return NET["m"]


@app.function(image=image, cpu=4, memory=8192, volumes={W: weights, "/videos": videos}, timeout=1800, scaledown_window=15, max_containers=4)
def denoise(src, opts=None):
    """src: a 48 kHz WAV's file name in the Volume. opts: {"atten_lim_db": None or dB} -> {"wav": 16-bit WAV bytes, "samples",
    "channels", "t"}. Pieces of CHUNK s with OVER s of overlap each side, cross-faded, so memory stays flat on a long take."""
    import subprocess, wave, numpy as np, torch
    from df.enhance import enhance
    o = {"atten_lim_db": None, **(opts or {})}
    t, T0 = {"since_boot": round(time.time() - BOOT, 2)}, time.time()
    if not os.path.exists("/videos/" + src):
        videos.reload()
    with wave.open("/videos/" + src, "rb") as w:
        ch, rate, n = w.getnchannels(), w.getframerate(), w.getnframes()
    if rate != SR:
        raise ValueError(f"the sound must be {SR} Hz (it is {rate})")
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", "/videos/" + src, "-f", "f32le", "-ac", str(ch), "-"], capture_output=True, check=True).stdout
    x = np.frombuffer(raw, np.float32).reshape(-1, ch).T[:, :n]
    m, state = model()
    t["model"] = round(time.time() - T0, 2); s = time.time()
    step, over, y = int(CHUNK * SR), int(OVER * SR), np.zeros_like(x)
    fade = np.linspace(0, 1, 2 * over, dtype=np.float32) if over else None
    with torch.inference_mode():
        for a in range(0, n, step):
            lo, hi = max(0, a - over), min(n, a + step + over)
            e = enhance(m, state, torch.from_numpy(np.ascontiguousarray(x[:, lo:hi])), pad=True, atten_lim_db=o["atten_lim_db"]).numpy()[:, :hi - lo]
            if lo == 0 or not over:
                y[:, lo:hi] = e
            else:   # cross-fade the overlap with the piece before
                k = min(2 * over, hi - lo)
                y[:, lo:lo + k] = y[:, lo:lo + k] * (1 - fade[:k]) + e[:, :k] * fade[:k]
                y[:, lo + k:hi] = e[:, k:]
    t["denoise"] = round(time.time() - s, 2)
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(ch); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((np.clip(y, -1, 1) * 32767).round().astype("<i2").T.tobytes())
    t["total"] = round(time.time() - T0, 2)
    return {"wav": buf.getvalue(), "samples": int(n), "channels": int(ch), "t": t}


@app.local_entrypoint()
def bench(wav: str, out: str, runs: int = 2):
    """The WAV (48 kHz), `runs` times (cold, then warm). Writes run<i>.wav and prints the timings."""
    import sys
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from modal_video_matte import put_video
    os.makedirs(out, exist_ok=True)
    name = put_video(wav)
    fn = denoise.with_options(scaledown_window=60)
    for i in range(1, runs + 1):
        st = time.time()
        r = fn.remote(name)
        r["t"]["wall"] = round(time.time() - st, 2)
        with open(os.path.join(out, f"run{i}.wav"), "wb") as f:
            f.write(r.pop("wav"))
        print(f"run {i}: {r['samples']} samples x {r['channels']}, t {r['t']}")
