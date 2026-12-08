"""Isolated Studio media stages. Each invocation uses its own output and shares immutable inputs.
In: content-addressed media in this app's Volume and a named operation.
Out: an output file in the Volume and the container identity for timing.
"""
import os
import re
import subprocess
import tempfile
import uuid
from pathlib import Path

import modal

NAME = os.getenv("STUDIO_STAGES_APP", "aigent-studio-stages")
if not re.fullmatch(r"aigent-studio-stages(?:-[a-z0-9-]+)?", NAME):
    raise ValueError("Choose a Studio stages app name")
app = modal.App(NAME)
volume = modal.Volume.from_name(NAME + "-files", create_if_missing=True)
kit = Path(__file__).resolve().parents[1]
base = (modal.Image.debian_slim(python_version="3.11")
        .apt_install("ffmpeg", "libgomp1")
        .pip_install("opencv-python-headless>=4.8,<5", "numpy"))
rea = (base.env({"REA_VIDEO_MODELS": "/data/models"}).apt_install("git", "libsndfile1")
       .pip_install("rea-video[ocr] @ git+https://github.com/JuneYaooo/rea-video@78160e053d378018e970d802d7bb7fa976c649f3"))
def code(image):
    for name in ["cloud/review.py", "page_panel_check.py", "cloud/composite.py", "cloud/rea_stage.py", "judge_frames.py", "facezone.py", "cloud/capture_task.py", "frames_log.py", "tx_hints.py", "cloud/stage_task.py"]:
        image = image.add_local_file(kit / name, "/studio/kit/" + name)
    model = "effects/vendor/claude-video-effects/models/yunet.onnx"
    return image.add_local_file(kit.parent / model, "/studio/" + model)

resources = dict(cpu=int(os.getenv("STUDIO_CLOUD_CPU", "8")), memory=8192,
                 volumes={"/data": volume}, timeout=2400, scaledown_window=10,
                 max_containers=8)
# Mount only shipped runtime data. The image layers cache independently of job media.
def assembly_image():
    image = base.apt_install("nodejs")
    if not modal.is_local():
        return image
    import atexit
    import sys
    sys.path.insert(0, str(kit / "cloud"))
    from runtime import pack
    temp = tempfile.TemporaryDirectory()
    atexit.register(temp.cleanup)
    archive, digest = pack(kit.parent, temp.name)
    return (image.env({"STUDIO_KIT_DIGEST":digest})
            .add_local_file(archive, "/opt/studio-runtime.tar.gz")
            .add_local_file(kit / "cloud/runtime.py", "/opt/studio_runtime.py"))


BOX = uuid.uuid4().hex

def execute(stage, digest, opts, job, progress=None, extra_env=None):
    if not re.fullmatch("[a-f0-9]{64}", digest) or not re.fullmatch("[a-f0-9]{32}", job):
        raise ValueError("Invalid stage inputs")
    import json
    volume.reload()
    with tempfile.TemporaryDirectory() as temp:
        result = Path(temp) / "result"
        options = Path(temp) / "options.json"
        options.write_text(json.dumps(opts))
        root = Path("/studio")
        if stage in {"base","sound","picture","preview"}:
            import sys
            sys.path.insert(0, "/opt")
            from studio_runtime import open_kit
            root = open_kit(os.environ["STUDIO_KIT_DIGEST"], volume)
        cmd = ["python", str(root / "kit/cloud/stage_task.py"), stage,
                        "/data/" + digest, str(result), "@" + str(options)]
        with subprocess.Popen(cmd, cwd=temp, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, env={**os.environ, **(extra_env or {})}) as child:
            for line in child.stdout:
                if progress and line.strip() in {"stage camera","stage captions"}:
                    progress(line.strip())
            if child.wait():
                raise RuntimeError("Media stage failed")
        import shutil
        shutil.copyfile(result, "/data/" + job)
    volume.commit()
    return BOX

@app.function(image=code(base), **resources)
def media(stage, digest, opts, job):
    return execute(stage, digest, opts, job)

GPU = [s.strip() for s in os.getenv("STUDIO_CLOUD_GPU", "T4,L4,A10").split(",") if s.strip()]
gpu_ocr = os.getenv("STUDIO_REA_CUDA", "0") == "1"
ocr_image = (rea.pip_install("onnxruntime-gpu[cuda,cudnn]").env({"STUDIO_REA_CUDA": "1"})
             if gpu_ocr else rea)

@app.function(image=code(ocr_image), gpu=GPU if gpu_ocr else None, **resources)
def whole_ocr(digest):
    if not re.fullmatch("[a-f0-9]{64}", digest):
        raise ValueError("Invalid media digest")
    import sys
    sys.path.insert(0, "/studio/kit/cloud")
    from rea_stage import read_ocr
    volume.reload()
    from rea_video.util import write_json
    with tempfile.TemporaryDirectory() as tmp:
        out = Path(tmp) / "ocr.json"
        write_json(out, read_ocr("/data/" + digest), compact=True)
        return out.read_text()

@app.function(image=code(rea), **resources)
def decompose(digest, opts, job):
    import json
    import queue
    from concurrent.futures import ThreadPoolExecutor
    events = queue.Queue()
    with tempfile.TemporaryDirectory() as temp, ThreadPoolExecutor(max_workers=2) as pool:
        ready = Path(temp) / "ocr.json"
        def prefetch(call):
            try:
                result = call.get(timeout=600)
            except Exception:
                result = "null"  # the intact upstream reader retries on this CPU
                try:
                    call.cancel()
                except Exception:
                    pass
            tmp = ready.with_suffix(".part")
            tmp.write_text(result)
            tmp.replace(ready)
        env = {}
        if "--no-ocr" not in opts.get("flags", []):
            pool.submit(prefetch, whole_ocr.spawn(digest))
            env["STUDIO_REA_OCR_RESULT"] = str(ready)
        future = pool.submit(execute, "teardown", digest, opts, job, events.put, env)
        future.add_done_callback(lambda _: events.put(None))
        while True:
            event = events.get()
            if event is None:
                break
            yield event
        yield future.result()


@app.function(image=assembly_image(), **resources)
def assembly(stage, digest, opts, job):
    if stage not in {"base", "sound", "preview", "picture"}:
        raise ValueError("Unknown assembly")
    return execute(stage, digest, opts, job)

@app.function(image=code(base.apt_install("chromium", "fonts-liberation").pip_install("playwright")), **resources)
def capture(digest, opts, job):
    return execute("capture", digest, opts, job)
