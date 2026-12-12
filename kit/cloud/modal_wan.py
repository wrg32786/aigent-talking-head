# Studio's own video generation on a cloud GPU: Wan2.2-TI2V-5B makes a 5 s clip at 24 fps, 704 x 1280 (or 1280 x 704), from
# words, or from a picture and words. No sound: the model makes none. Its own Modal app, so it never touches "aigent-studio-cloud".
# In:  prepare(): nothing. generate(job): {prompt, negative, seed, steps, aspect: 9:16 | 16:9, image: a picture's name in the
#      aigent-studio-video Volume (put there by the bridge) or none}
# Out: prepare() -> the seconds it took, once the weights sit verified in the Volume; generate() -> {name: the clip in the
#      video Volume, frames, seconds per stage, gpu}. The bridge streams the clip down and removes it (modal_bridge.py run_wan)
# Licences: Wan-AI/Wan2.2-TI2V-5B-Diffusers, Apache-2.0 (its model card), fetched from huggingface.co at a pinned revision only.
# Every weights and tokenizer file is hashed against its pin on a CPU before any GPU run, and a mismatch refuses the run.
# Bench: py -3 -m modal run kit/cloud/modal_wan.py --prompt "..." [--image pic.png] --out dir
import hashlib
import json
import os
import time
import uuid
import modal

APP_NAME = "aigent-studio-wan"
REPO, REVISION = "Wan-AI/Wan2.2-TI2V-5B-Diffusers", "b8fff7315c768468a5333511427288870b2e9635"   # 2025-08-09
PINS = {   # sha256, the Hub's own LFS ids for these files at REVISION (huggingface.co/api/models/<repo>/tree/<rev>, read 2026-12-12)
    "text_encoder/model-00001-of-00003.safetensors": "a8e861969c7433e707cc5a74065d795d36cca07ec96eb6763eb4083df7248f58",
    "text_encoder/model-00002-of-00003.safetensors": "d57d948ece4837d850b7a859a4415121d57cacf8b9ee1d4db200c67f592902d7",
    "text_encoder/model-00003-of-00003.safetensors": "0da9ee284e21d1406df708788db1d502d95d75f69faa25cd26151bf8829b7c5f",
    "tokenizer/spiece.model": "e3909a67b780650b35cf529ac782ad2b6b26e6d1f849d3fbb6a872905f452458",
    "tokenizer/tokenizer.json": "20a46ac256746594ed7e1e3ef733b83fbc5a6f0922aa7480eda961743de080ef",
    "transformer/diffusion_pytorch_model-00001-of-00005.safetensors": "511bec832a201caa410d09c5ce7dbbf8ad2708c345d82038f684fc74cce982be",
    "transformer/diffusion_pytorch_model-00002-of-00005.safetensors": "7c42724912b1911429125dc50c0e9a49ccbada5a601b657d4ed2e15e7597c193",
    "transformer/diffusion_pytorch_model-00003-of-00005.safetensors": "e9c3d0c76de786566382f8258101fea973ae37681c6e9fe0e5fe1fb93b806424",
    "transformer/diffusion_pytorch_model-00004-of-00005.safetensors": "a331121771790939678db6f585553fd5184609f7d02593c699a4d241b0d834c5",
    "transformer/diffusion_pytorch_model-00005-of-00005.safetensors": "78b655685c47efdb2349f36826bb101264e9f212a16325d584aeb5f53c88e719",
    "vae/diffusion_pytorch_model.safetensors": "62cd18f19438e35b32ac63020e2852f566e9b02f46b6cdbd87972a356e3c6f4b",
}
NEG = "blurry, low quality, jpeg artifacts, deformed hands, extra fingers, static, watermark, text, subtitles"
SIZE = {"9:16": (704, 1280), "16:9": (1280, 704)}   # the model card's 720P sizes (width, height)
W = "/weights"
DIR = W + "/wan22-ti2v-5b/" + REVISION
STAMP = DIR + "/verified.json"
weights = modal.Volume.from_name("aigent-studio-weights", create_if_missing=True)
videos = modal.Volume.from_name("aigent-studio-video", create_if_missing=True)
image = (
    modal.Image.debian_slim(python_version="3.12")   # numpy 2.5 needs 3.12
    .apt_install("ffmpeg")
    .pip_install("torch==2.15.0", "diffusers==0.43.0", "transformers==5.27.1", "accelerate==1.16.0", "sentencepiece==0.2.3",
                 "ftfy==6.3.1", "imageio==2.38.2", "imageio-ffmpeg==0.8.2", "huggingface_hub==2.7.0", "numpy==2.5.5")
    .env({"PYTORCH_CUDA_ALLOC_CONF": "expandable_segments:True", "HF_HUB_DISABLE_TELEMETRY": "1"})
)
app = modal.App(APP_NAME)
BOOT = time.time()


def check_pins(root, pins):
    """Each pinned file under root hashed in 8 MB reads; raises on a missing file or another hash. -> {path: bytes}"""
    sizes = {}
    for rel, want in pins.items():
        p, h = os.path.join(root, rel), hashlib.sha256()
        if not os.path.isfile(p):
            raise RuntimeError(f"{rel} is missing from the Wan download; refused")
        with open(p, "rb") as f:
            for b in iter(lambda: f.read(8 << 20), b""):
                h.update(b)
        if h.hexdigest() != want:
            raise RuntimeError(f"{rel} is not the pinned file (sha256 {h.hexdigest()[:12]}..., pinned {want[:12]}...); refused")
        sizes[rel] = os.path.getsize(p)
    return sizes


@app.function(image=image, cpu=4, memory=4096, volumes={W: weights}, timeout=1800, scaledown_window=15, max_containers=1)
def prepare():
    """The pinned revision from huggingface.co into the weights Volume once, every pin checked, then a stamp. Later calls
    only compare the stamp and the file sizes, so a GPU run never pays for the download or the hashing: a same-size
    change inside the private Volume would pass that check, and the small *.json configs are held by the revision alone."""
    from huggingface_hub import snapshot_download
    t = time.time()
    try:
        with open(STAMP, encoding="utf-8") as f:
            st = json.load(f)
        if st.get("pins") == PINS and all(os.path.getsize(os.path.join(DIR, r)) == n for r, n in st["sizes"].items()):
            return {"prepare_s": round(time.time() - t, 2), "cached": True}
    except (OSError, ValueError, KeyError):
        pass
    snapshot_download(REPO, revision=REVISION, local_dir=DIR, allow_patterns=["*.json", "*.safetensors", "tokenizer/*"])
    sizes = check_pins(DIR, PINS)
    with open(STAMP + ".tmp", "w", encoding="utf-8") as f:
        json.dump({"repo": REPO, "revision": REVISION, "pins": PINS, "sizes": sizes, "at": time.time()}, f)
    os.replace(STAMP + ".tmp", STAMP)
    weights.commit()
    return {"prepare_s": round(time.time() - t, 2), "cached": False}


@app.function(image=image, gpu="L40S", volumes={W: weights, "/videos": videos}, timeout=1800, scaledown_window=15, max_containers=2)
def generate(job):
    import torch
    from diffusers import AutoencoderKLWan, WanImageToVideoPipeline, WanPipeline
    from diffusers.utils import export_to_video, load_image
    t, T0 = {"since_boot": round(time.time() - BOOT, 2)}, time.time()
    with open(STAMP, encoding="utf-8") as f:   # prepare() ran first; a stamp for other pins means other weights
        if json.load(f).get("pins") != PINS:
            raise RuntimeError("the Wan weights in the Volume are not the pinned ones; refused")
    w, h = SIZE[job.get("aspect") or "9:16"]
    vae = AutoencoderKLWan.from_pretrained(DIR, subfolder="vae", torch_dtype=torch.float32)
    pic = job.get("image")
    pipe = (WanImageToVideoPipeline if pic else WanPipeline).from_pretrained(DIR, vae=vae, torch_dtype=torch.bfloat16).to("cuda")
    pipe.vae.enable_tiling(); pipe.vae.enable_slicing()   # the fp32 VAE decode of 121 frames runs out of memory on an L40S without them
    t["load"] = round(time.time() - T0, 2); s = time.time()
    args = dict(prompt=job["prompt"], negative_prompt=job.get("negative") or NEG, height=h, width=w, num_frames=121,
                num_inference_steps=int(job.get("steps") or 50), guidance_scale=5.0, generator=torch.Generator("cuda").manual_seed(int(job.get("seed") or 42)))
    if pic:
        if not os.path.exists("/videos/" + pic):
            videos.reload()
        from PIL import ImageOps
        args["image"] = ImageOps.fit(load_image("/videos/" + pic).convert("RGB"), (w, h))   # cropped to the clip's frame
    frames = pipe(**args).frames[0]
    t["generate"] = round(time.time() - s, 2); s = time.time()
    name = f"wan-{uuid.uuid4().hex[:12]}.mp4"
    export_to_video(frames, "/videos/" + name, fps=24)
    videos.commit()
    t["export"] = round(time.time() - s, 2); t["total"] = round(time.time() - T0, 2)
    return {"name": name, "frames": len(frames), "t": t, "gpu": torch.cuda.get_device_name(0), "peak_gpu_gb": round(torch.cuda.max_memory_allocated() / 2**30, 2)}


@app.local_entrypoint()
def bench(prompt: str, out: str, image: str = "", aspect: str = "9:16", runs: int = 2):
    """`runs` clips in one app (cold, then warm): prepare, then generate. Writes run<i>.mp4 and prints the timings."""
    import sys
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from modal_video_matte import put_video
    os.makedirs(out, exist_ok=True)
    print("prepare", prepare.remote())
    pic = put_video(image) if image else None
    fn = generate.with_options(scaledown_window=60)
    for i in range(1, runs + 1):
        st = time.time()
        r = fn.remote({"prompt": prompt, "aspect": aspect, "image": pic})
        with open(os.path.join(out, f"run{i}.mp4"), "wb") as f:
            videos.read_file_into_fileobj(r["name"], f)
        videos.remove_file(r["name"])
        print(f"run {i}: wall {time.time() - st:.1f} s, {r}")
