# The Modal side of Studio's cloud boost: what runs in Modal's containers. Deployed once as the app
# "aigent-studio-cloud" by kit/cloud/modal_bridge.py (again whenever this file, kit/mask_refine.py or
# kit/studio/tx_chunks.py change), so a call starts in seconds and nothing stays up between calls.
# In:  (from the bridge) matte batches: [(frame id, JPEG bytes)] plus a BiRefNet model name; Whisper jobs: 16 kHz WAV
#      bytes plus how to read them; test shards: a tarball of the repo and the test files to run; render chunks: a job's
#      files and the kit's code on the render Volume, plus one chunk's spec (kit/cloud/render-chunks.mjs)
# Out: mattes as 16-bit PNG bytes (the format of kit/mask.py's cache), word lists in kit/tx.py / tx_chunks.py format,
#      per-shard pass/fail with the tail of the output, one chunk of a reel's final picture (an MP4 on the render Volume)
# Cost guards: every function has a short timeout and a 15 s scale-down window, and a cap on containers.
# Matting reuses kit/mask_refine.py (BiRefNet, MIT) on the GPU, so a cloud matte is the same matte the kit makes on
# the processor and drops into the same cache. Robust Video Matting is GPL-3.0 and stays out (see README.md).
# Whisper reuses kit/studio/tx_chunks.py read_chunk(), so VAD, the dense re-read and onset fixes are the same as local.
# Patterns from modal-labs/modal-examples (06_gpu_and_ml/audio-to-text/whisperx_transcribe.py: weights in a Volume,
# CUDA base image; 06_gpu_and_ml/blender/blender_video.py: fan a render out with .map/.starmap).
import os
import time
import uuid
import modal

KIT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APP_NAME = "aigent-studio-cloud"
GPU = ["L4", "A10"]          # first free of these; L4 is the cheap one
SCALEDOWN = 15               # seconds a container waits for the next call before it stops billing
weights = modal.Volume.from_name("aigent-studio-weights", create_if_missing=True)
W = "/weights"

matte_image = (
    modal.Image.debian_slim(python_version="3.12")
    .apt_install("libgl1", "libglib2.0-0")
    .pip_install("onnxruntime-gpu[cuda,cudnn]==1.32.0", "opencv-python-headless==5.1.0.95", "numpy==2.5.5")
    .add_local_file(os.path.join(KIT, "mask_refine.py"), "/kit/mask_refine.py")
)
whisper_image = (
    modal.Image.from_registry("nvidia/cuda:12.8.1-cudnn-runtime-ubuntu22.04", add_python="3.12")
    .apt_install("ffmpeg")
    .pip_install("faster-whisper==1.2.1", "ctranslate2==4.9.2", "av==15.1.0", "numpy==2.5.5")  # av 16+ breaks faster-whisper 1.2.1 (metadata_errors)
    .env({"HF_HOME": W + "/hf"})
    .add_local_file(os.path.join(KIT, "studio", "tx_chunks.py"), "/kit/tx_chunks.py")
)
shard_image = (
    modal.Image.debian_slim(python_version="3.12")
    .apt_install("ffmpeg", "curl", "ca-certificates", "xz-utils", "git", "chromium", "fonts-liberation")
    .env({"CHROME_PATH": "/usr/bin/chromium"})  # the tests that draw frames find Chrome here
    .run_commands("curl -fsSL https://nodejs.org/dist/v22.12.0/node-v22.12.0-linux-x64.tar.xz | tar -xJ -C /opt && ln -s /opt/node-v22.12.0-linux-x64/bin/node /usr/local/bin/node && ln -s /opt/node-v22.12.0-linux-x64/bin/npm /usr/local/bin/npm")
    .pip_install("numpy==2.5.5", "opencv-python-headless==5.1.0.95")
    .pip_install_from_requirements(os.path.join(os.path.dirname(KIT), "requirements.txt"))  # the kit's own Python tools
)
app = modal.App(APP_NAME)

URLS = {  # the same files kit/mask_refine.py fetches through rembg
    "birefnet-general-lite": "https://github.com/danielgatis/rembg/releases/download/v0.0.0/BiRefNet-general-bb_swin_v1_tiny-epoch_232.onnx",
    "birefnet-general": "https://github.com/danielgatis/rembg/releases/download/v0.0.0/BiRefNet-general-epoch_244.onnx",
    "birefnet-portrait": "https://github.com/danielgatis/rembg/releases/download/v0.0.0/BiRefNet-portrait-epoch_150.onnx",
}
SESSIONS, WHISPERS = {}, {}


def weights_file(name):
    import urllib.request
    p = f"{W}/birefnet/{name}.onnx"
    if not os.path.exists(p):
        try:
            weights.reload()   # a file another container committed after this one started
        except Exception:
            pass
    if not os.path.exists(p):
        os.makedirs(os.path.dirname(p), exist_ok=True)
        urllib.request.urlretrieve(URLS[name], p + ".part"); os.replace(p + ".part", p)
        weights.commit()
    return p


@app.function(image=matte_image, volumes={W: weights}, timeout=900, scaledown_window=SCALEDOWN)
def ensure_weights(model):
    """Put a matte model's weights in the Volume once (no GPU, so no GPU is billed for the 928 MB download), before the GPU
    containers start. The bridge calls this ahead of every matte batch: with the default now birefnet-portrait on the cloud,
    four containers must not each fetch the same file at the same moment. A file already in the Volume costs nothing.
    Returns [file name, size in MB, whether it was already there]."""
    import sys
    sys.path.insert(0, "/kit")
    import mask_refine as R
    name = R.MATTE_MODELS[model]
    had = os.path.exists(f"{W}/birefnet/{name}.onnx")
    p = weights_file(name)
    return [name, round(os.path.getsize(p) / 1048576), had]


@app.function(image=matte_image, gpu=GPU, volumes={W: weights}, timeout=600, scaledown_window=SCALEDOWN, max_containers=4)
def matte(model, frames):
    """frames: [(id, JPEG bytes)] -> [(id, 16-bit PNG bytes, seconds)]. Each frame is matted with the kit's own
    boxed pass (whole frame, then the padded person box at full detail)."""
    import sys, time
    import numpy as np, cv2
    import onnxruntime as ort
    sys.path.insert(0, "/kit")
    import mask_refine as R
    name = R.MATTE_MODELS[model]
    if name not in SESSIONS:
        ort.preload_dlls()
        R.matte_weights = lambda m: weights_file(R.MATTE_MODELS[m])
        s = R.Matter(model, provider="CUDAExecutionProvider")
        if s.provider != "CUDAExecutionProvider":
            raise RuntimeError(f"no GPU in the container (ONNX Runtime picked {s.provider})")
        SESSIONS[name] = s
    s, out = SESSIONS[name], []
    for fid, jpg in frames:
        t = time.time()
        rgb = cv2.cvtColor(cv2.imdecode(np.frombuffer(jpg, np.uint8), cv2.IMREAD_COLOR), cv2.COLOR_BGR2RGB)
        raw, _ = R.matte_raw_boxed(s, rgb, None)
        ok, png = cv2.imencode(".png", np.clip(raw * 65535 + 0.5, 0, 65535).astype(np.uint16))
        out.append((fid, png.tobytes(), round(time.time() - t, 3)))
    return out


@app.function(image=whisper_image, gpu=GPU, volumes={W: weights}, timeout=900, scaledown_window=SCALEDOWN, max_containers=4)
def whisper(job):
    """job: {wav: bytes, model, kind: "chunk" | "plain", t0, hints, opts} -> {words, dense, seconds}.
    chunk: kit/studio/tx_chunks.py read_chunk (VAD, a second listen, the dense re-read). plain: one transcribe() with
    opts, as kit/tx.py does."""
    import sys, time, tempfile
    sys.path.insert(0, "/kit")
    from faster_whisper import WhisperModel
    t = time.time()
    name = job.get("model") or "small.en"
    if name not in WHISPERS:
        WHISPERS[name] = WhisperModel(name, device="cuda", compute_type=job.get("compute") or "float16")
        weights.commit()
    m = WHISPERS[name]
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as f:
        f.write(job["wav"]); wav = f.name
    if job.get("kind") == "chunk":
        import tx_chunks
        words, dense = tx_chunks.read_chunk(m, wav, float(job.get("t0") or 0), job.get("hints"))
    else:
        segs, _ = m.transcribe(wav, **(job.get("opts") or {}))
        words = [[round(w.start, 2), round(w.end, 2), w.word.strip()] for g in segs for w in (g.words or [])]
        dense = False
    os.remove(wav)
    import json  # plain floats: the caller's Python may have no numpy to unpickle numpy numbers with
    words = json.loads(json.dumps(words, default=float))
    return {"words": words, "dense": bool(dense), "seconds": round(time.time() - t, 2), "model": name}


shards_vol = modal.Volume.from_name("aigent-studio-shards", create_if_missing=True)


@app.function(image=shard_image, cpu=4, memory=8192, volumes={"/shards": shards_vol}, timeout=1200, scaledown_window=SCALEDOWN, max_containers=16)
def shard(tar_name, tests, env=None):
    """Unpack the repo tarball (uploaded once to the shards Volume by the bridge), npm ci once per container, run each
    test file with node; [(file, ok, seconds, tail)]."""
    import subprocess, tarfile, time
    root = "/tmp/repo-" + tar_name.split(".")[0]
    if not os.path.exists(root + "/.unpacked"):
        shards_vol.reload()
        os.makedirs(root, exist_ok=True)
        with tarfile.open("/shards/" + tar_name) as t:
            t.extractall(root, filter="data")
        p = subprocess.run(["npm", "ci", "--no-audit", "--no-fund", "--ignore-scripts"], cwd=root, capture_output=True, text=True)
        if p.returncode != 0:  # every test of the shard fails with the reason, instead of an exception the caller cannot read
            return [(t, False, 0.0, "npm ci failed in the container: " + (p.stdout + p.stderr)[-1200:]) for t in tests]
        open(root + "/.unpacked", "w", encoding="utf-8").close()
    out = []
    for t in tests:
        s = time.time()
        try:
            p = subprocess.run(["node", t], cwd=root, capture_output=True, text=True, timeout=900, env={**os.environ, "CI": "1", "STUDIO_CLOUD": "off", **(env or {})})
            out.append((t, p.returncode == 0, round(time.time() - s, 1), (p.stdout + p.stderr)[-1500:]))
        except subprocess.TimeoutExpired:
            out.append((t, False, round(time.time() - s, 1), "timed out after 900 s"))
    return out


# The final picture in time chunks (kit/cloud/render-chunks.mjs). Debian 13 like this machine, so ffmpeg is the same
# 7.1 with the same x264, and Node runs the kit's own assemble.cjs; the kit's code comes from the render Volume, named
# by its hash, so a change to the kit needs no new image. No Chrome: the overlay frames are drawn once on the person's
# computer (kit/cover.py and kit/legibility.py read them there) and come up with the job.
RENDER_VOL, RENDER_CPU, RENDER_GIB = "aigent-studio-render", 4, 4
render_image = modal.Image.from_registry("debian:trixie-slim", add_python="3.12").apt_install("ffmpeg", "nodejs")
render_vol = modal.Volume.from_name(RENDER_VOL, create_if_missing=True)
BOOT, BOX = time.time(), uuid.uuid4().hex[:10]  # when this container started, and which it is: the bill counts containers


@app.function(image=render_image, cpu=RENDER_CPU, memory=RENDER_GIB * 1024, volumes={"/render": render_vol}, timeout=600, scaledown_window=SCALEDOWN, max_containers=20)
def render_chunk(job, kit_tar, spec):
    """One time chunk of a reel's final picture: kit/cloud/render-chunks.mjs --chunk on the job's files in the render
    Volume. The chunk goes back to the Volume (out/<k>.mp4; returned as bytes, 10 chunks of 14 MB took two minutes to
    arrive one by one) -> {k, size, secs, boot, end, box}."""
    import json, shutil, subprocess, tarfile
    t = time.time()
    render_vol.reload()
    kit = "/tmp/" + kit_tar.split(".")[0]
    if not os.path.exists(kit + "/.unpacked"):
        with tarfile.open("/render/" + kit_tar) as tf:
            tf.extractall(kit, filter="data")
        open(kit + "/.unpacked", "w", encoding="utf-8").close()
    work = f"/tmp/{job}-{spec['k']}"
    shutil.rmtree(work, ignore_errors=True)
    os.makedirs(work)
    with open(work + "/spec.json", "w", encoding="utf-8") as f:
        json.dump(dict(spec, root=f"/render/{job}", dir=work), f)
    p = subprocess.run(["node", kit + "/kit/cloud/render-chunks.mjs", "--chunk", work + "/spec.json"], capture_output=True, text=True, timeout=540, env={**os.environ, "STUDIO_CLOUD": "off"})
    if p.returncode != 0:
        raise RuntimeError(f"chunk {spec['k']}: " + (p.stdout + p.stderr)[-1500:])
    os.makedirs(f"/render/{job}/out", exist_ok=True)
    shutil.copyfile(work + "/out.mp4", f"/render/{job}/out/{spec['k']}.mp4")
    render_vol.commit()
    with open(work + "/times.json", encoding="utf-8") as f:
        steps = json.load(f)
    size = os.path.getsize(work + "/out.mp4")
    shutil.rmtree(work, ignore_errors=True)
    return {"k": spec["k"], "size": size, "secs": round(time.time() - t, 2), "boot": BOOT, "end": time.time(), "box": BOX, **steps}
