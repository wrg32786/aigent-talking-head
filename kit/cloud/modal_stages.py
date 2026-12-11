"""Isolated Studio media stages. Each invocation uses its own output and shares immutable inputs.
In: content-addressed media in this app's Volume and a named operation.
Out: an output file in the Volume and the container identity for timing.
"""
import json
import sys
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
# Match the editing host's Python ABI and OCR stack (including the OpenCV wheel).
rea_base = (modal.Image.debian_slim(python_version="3.13")
            .apt_install("ffmpeg", "libgomp1"))
rea = (rea_base.env({"REA_VIDEO_MODELS": "/data/models"}).apt_install("git", "libsndfile1")
       .pip_install("numpy==2.5.4", "pillow==13.0.0", "rapidocr-onnxruntime==1.2.3",
                    "onnxruntime==1.31.1", "opencv-python-headless==4.14.0.94",
                    "rea-video[ocr] @ git+https://github.com/JuneYaooo/rea-video@78160e053d378018e970d802d7bb7fa976c649f3"))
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
    sys.path.insert(0, str(kit / "cloud"))
    from runtime import pack
    temp = tempfile.TemporaryDirectory()
    atexit.register(temp.cleanup)
    archive, digest = pack(kit.parent, temp.name)
    return (image.env({"STUDIO_KIT_DIGEST":digest})
            .add_local_file(archive, "/opt/studio-runtime.tar.gz")
            .add_local_file(kit / "cloud/runtime.py", "/opt/studio_runtime.py"))


BOX = uuid.uuid4().hex

def _check_digest(digest):
    if not re.fullmatch("[a-f0-9]{64}", digest):
        raise ValueError("Invalid media digest")

def _check_job(digest, job):
    if not re.fullmatch("[a-f0-9]{64}", digest) or not re.fullmatch("[a-f0-9]{32}", job):
        raise ValueError("Invalid stage inputs")

def execute(stage, digest, opts, job, progress=None, extra_env=None):
    _check_job(digest, job)
    volume.reload()
    with tempfile.TemporaryDirectory() as temp:
        result = Path(temp) / "result"
        options = Path(temp) / "options.json"
        options.write_text(json.dumps(opts), encoding="utf-8")
        root = Path("/studio")
        if stage in {"base","sound","picture","preview"}:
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
speech_image = (modal.Image.from_registry("nvidia/cuda:12.8.1-cudnn-runtime-ubuntu22.04", add_python="3.12")
                .apt_install("ffmpeg")
                .pip_install("faster-whisper==1.2.1", "ctranslate2==4.9.2", "av==15.1.0")
                .env({"HF_HOME": "/data/models/hf", "STUDIO_REFERENCE_DEVICE": "cuda"})
                .add_local_file(kit / "studio/tx_chunks.py", "/studio/kit/studio/tx_chunks.py")
                .add_local_file(kit / "teardown.py", "/studio/kit/teardown.py"))

@app.function(image=code(speech_image), gpu=GPU, **resources)
def speech(stage, digest, opts, job):
    return execute("speech", digest, opts, job)

gpu_ocr = os.getenv("STUDIO_REA_CUDA", "0") == "1"
ocr_image = (rea.pip_install("onnxruntime-gpu[cuda,cudnn]").env({"STUDIO_REA_CUDA": "1"})
             if gpu_ocr else rea)

@app.function(image=code(ocr_image), gpu=GPU if gpu_ocr else None, **resources)
def whole_ocr(digest, shard=0, count=1):
    if digest == "warm":
        from rea_video.packaging import get_ocr
        get_ocr()
        return ""
    _check_digest(digest)
    sys.path.insert(0, "/studio/kit/cloud")
    from rea_stage import read_ocr
    volume.reload()
    from rea_video.util import write_json
    with tempfile.TemporaryDirectory() as tmp:
        out = Path(tmp) / "ocr.json"
        write_json(out, read_ocr("/data/" + digest, shard, count), compact=True)
        return out.read_text(encoding="utf-8")

@app.function(image=code(rea), **resources)
def decompose(digest, opts, job):
    import queue
    from concurrent.futures import ThreadPoolExecutor
    events = queue.Queue()
    with tempfile.TemporaryDirectory() as temp, ThreadPoolExecutor(max_workers=2) as pool:
        ready = Path(temp) / "ocr.json"
        def prefetch():
            try:
                parts = [json.loads(raw) for raw in whole_ocr.starmap(
                    [(digest, index, 4) for index in range(4)])]
                items = sorted((item for rows, _ in parts for item in rows), key=lambda row: row["t"])
                result = json.dumps([items, parts[0][1]])
            except Exception:
                result = "null"  # the intact upstream reader retries on this CPU
            tmp = ready.with_suffix(".part")
            tmp.write_text(result, encoding="utf-8")
            tmp.replace(ready)
        env = {}
        if "--no-ocr" not in opts.get("flags", []):
            pool.submit(prefetch)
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

screen_image = code(rea).add_local_dir(kit / "fonts", "/studio/kit/fonts",
                                       ignore=lambda path: "local" in Path(path).parts)
for path in ["scene_look.py", "framing.py", "teardown.py", "ref_text.py", "titlelook.py", "fontmatch.py"]:
    screen_image = screen_image.add_local_file(kit / path, "/studio/kit/" + path)

@app.function(image=screen_image, **resources)
def screen_rows(digest, spans, offset):
    sys.path.insert(0, "/studio/kit")
    from scene_look import shot_rows
    _check_digest(digest)
    volume.reload()
    return shot_rows("/data/" + digest, spans, offset)

@app.function(image=screen_image, **resources)
def screen(stage, digest, opts, job):
    sys.path.insert(0, "/studio/kit")
    from scene_look import finish_shots
    _check_job(digest, job)
    spans = opts["shots"]
    size = max(1, (len(spans) + 3) // 4)
    parts = screen_rows.starmap([(digest, spans[i:i+size], i) for i in range(0, len(spans), size)])
    rows, plates = [], {}
    for batch, samples in parts:
        rows.extend(batch)
        plates.update(samples)
    volume.reload()
    result = finish_shots("/data/" + digest, rows, plates)
    Path("/data/" + job).write_text(json.dumps(result), encoding="utf-8")
    volume.commit()
    return BOX

@app.function(image=screen_image, **resources)
def text_samples(digest, fps, first, stop):
    sys.path.insert(0, "/studio/kit")
    from ref_text import sample_lines
    _check_digest(digest)
    volume.reload()
    return sample_lines("/data/" + digest, fps, 180, first, stop)


@app.function(image=screen_image, **resources)
def reference_text(stage, digest, opts, job):
    import math
    sys.path.insert(0, "/studio/kit")
    from ref_text import read
    _check_job(digest, job)
    fps = float(opts["fps"])
    if not 0 < fps <= 12:
        raise ValueError("Invalid sample rate")
    volume.reload()
    video = "/data/" + digest
    duration = float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries",
                     "format=duration", "-of", "csv=p=0", video], text=True))
    count = max(1, math.ceil(min(180, duration) * fps))
    step = max(1, math.ceil(count / 6))
    parts = text_samples.starmap([(digest, fps, first, first + step if first + step < count else 2147483647)
                                  for first in range(0, count, step)])
    result = read(video, fps, 180, [row for batch in parts for row in batch])
    result["fps"] = fps
    Path("/data/" + job).write_text(json.dumps(result), encoding="utf-8")
    volume.commit()
    return BOX


effects_image = (modal.Image.debian_slim(python_version="3.12")
                 .apt_install("ffmpeg", "libgl1", "libegl1", "libgles2", "libglib2.0-0", "fonts-dejavu-core")
                 .pip_install("numpy==2.5.5", "pillow==13.0.0", "opencv-python==5.1.0.95", "mediapipe==1.3.0"))
motion_image = effects_image.apt_install("chromium", "fonts-liberation").pip_install("playwright")
effects_image = effects_image.add_local_dir(kit / "fonts", "/studio/kit/fonts", ignore=lambda path: "local" in Path(path).parts)
for path in ["cloud/stage_task.py", "head_regions.py", "head_top.py", "facezone.py", "teardown.py", "framing.py", "grade_match.py", "camera_move.py", "fontmatch.py", "title_roles.py", "titlelook.py"]:
    effects_image = effects_image.add_local_file(kit / path, "/studio/kit/" + path)
model_dir = "effects/vendor/claude-video-effects/models/"
for model in ["selfie_segmenter.tflite", "yunet.onnx"]:
    effects_image = effects_image.add_local_file(kit.parent / model_dir / model, "/studio/" + model_dir + model)


for path in ["cloud/stage_task.py","cloud/motion_preview.py","cloud/capture_task.py","teardown.py","fonts/ArchivoBlack-Regular.ttf"]:
    motion_image = motion_image.add_local_file(kit / path, "/studio/kit/" + path)
motion_image = motion_image.add_local_file(kit.parent / model_dir / "selfie_segmenter.tflite", "/studio/"+model_dir+"selfie_segmenter.tflite")

for path in ["kit/spoken_fx","effects/vendor/claude-video-effects/fonts"]:
    motion_image = motion_image.add_local_dir(kit.parent / path, "/studio/"+path, ignore=["**/__pycache__/**"])
for path in ["kit/spoken-fx.json","kit/fonts/DMSerifDisplay-Regular.ttf",model_dir+"yunet.onnx"]:
    motion_image = motion_image.add_local_file(kit.parent / path, "/studio/"+path)

page_image = base.add_local_file(kit / "cloud/stage_task.py", "/studio/kit/cloud/stage_task.py").add_local_file(
    kit / "cloud/page_motion.py", "/studio/kit/cloud/page_motion.py")

@app.function(image=page_image, **resources)
def page_motion(stage, digest, opts, job):
    return execute("page_motion", digest, opts, job)


brand_image = base.apt_install("blender")
for path in ["cloud/stage_task.py", "cloud/brand_mark.py", "cloud/brand_scene.py"]:
    brand_image = brand_image.add_local_file(kit / path, "/studio/kit/" + path)

@app.function(image=brand_image, **resources)
def brandmark(stage, digest, opts, job):
    return execute("brandmark", digest, opts, job)

@app.function(image=motion_image, **resources)
def motion(stage, digest, opts, job):
    return execute("motion", digest, opts, job)


def hyperframes_image():
    # Node 22 and the pinned hyperframes CLI (kit/hyperframes/pin.json) with its headless Chrome; Debian's chromium brings the libraries and fonts.
    if not modal.is_local():
        return base
    version = json.loads((kit / "hyperframes/pin.json").read_text(encoding="utf-8"))["version"]
    image = (base.apt_install("curl", "ca-certificates", "chromium", "fonts-liberation", "fontconfig")
             .env({"HYPERFRAMES_NO_TELEMETRY": "1", "HYPERFRAMES_NO_UPDATE_CHECK": "1", "HYPERFRAMES_SKIP_SKILLS": "1"})
             .run_commands("curl -fsSL https://deb.nodesource.com/setup_22.x | bash -", "apt-get install -y nodejs",
                           "npm install -g --no-audit --no-fund hyperframes@" + version, "hyperframes browser ensure")
             .add_local_dir(kit / "fonts", "/usr/local/share/fonts/studio",
                            ignore=lambda path: Path(path).suffix != ".ttf" or "local" in Path(path).parts, copy=True)
             .run_commands("fc-cache -f"))
    for path in ["cloud/stage_task.py", "cloud/hyperframes_task.py"]:
        image = image.add_local_file(kit / path, "/studio/kit/" + path)
    return image

@app.function(image=hyperframes_image(), **resources)
def hyperframes(stage, digest, opts, job):
    return execute("hyperframes", digest, opts, job)


@app.function(image=effects_image, **resources)
def shot_looks(digest, shots, graphics, start, stop):
    sys.path.insert(0, "/studio/kit")
    import teardown
    _check_digest(digest)
    volume.reload()
    rows = [{} for shot in shots]
    teardown.shot_looks("/data/" + digest, shots, rows, graphics)
    return rows[start:stop]


@app.function(image=effects_image, **resources)
def title_style(digest, kind, shots, titles, cues):
    sys.path.insert(0, "/studio/kit")
    import fontmatch
    import teardown
    import titlelook
    _check_digest(digest)
    volume.reload()
    video = "/data/" + digest
    if kind == "font":
        return fontmatch.match_video(video, cues, teardown.frame_at)
    return titlelook.read_video(video, titles, shots, teardown.frame_at, cues)


@app.function(image=effects_image, **resources)
def extras(stage, digest, opts, job):
    if stage == "head_region":
        return execute(stage, digest, opts, job)
    import zipfile
    from types import SimpleNamespace
    sys.path.insert(0, "/studio/kit")
    import teardown
    from unittest.mock import patch
    import fontmatch
    import titlelook
    _check_job(digest, job)
    def parallel_looks(video, shots, rows, graphics):
        size = max(1, (len(shots) + 3) // 4)
        work = []
        for start in range(0, len(shots), size):
            stop = min(start + size, len(shots))
            left = max(0, start - 1)
            work.append((digest, shots[left:stop+1], graphics, start - left, stop - left))
        merged = [row for batch in shot_looks.starmap(work) for row in batch]
        if len(rows) != len(merged):
            raise ValueError("Incomplete segment measurements")
        for row, measured in zip(rows, merged):
            row.update(measured)
    volume.reload()
    with tempfile.TemporaryDirectory() as temp:
        root = Path(temp)
        for key in ["breakdown", "titles"]:
            (root / key).write_text(json.dumps(opts[key]), encoding="utf-8")
        args = SimpleNamespace(video="/data/" + digest, breakdown=root/"breakdown", titles=root/"titles",
                               out=root/"extras.json", sheet=str(root/"contact.jpg"))
        shots = opts["breakdown"]["shots"]
        cues = opts["breakdown"]["packaging"].get("text_cues") or []
        font = title_style.spawn(digest, "font", [], [], cues)
        titles = title_style.spawn(digest, "titles", shots, opts["titles"], cues)
        with (patch.object(teardown, "shot_looks", parallel_looks),
              patch.object(fontmatch, "match_video", lambda *_: font.get()),
              patch.object(titlelook, "read_video", lambda *_: titles.get())):
            teardown.cmd_extras(args)
        result = json.loads(args.out.read_text(encoding="utf-8"))
        if not result.get("mask") or "title_look" not in result:
            raise RuntimeError("Incomplete reference effects measurements")
        with zipfile.ZipFile("/data/" + job, "w") as archive:
            for key in ["extras.json", "contact.jpg"]:
                if (root/key).is_file():
                    archive.write(root/key, key)
    volume.commit()
    return BOX


def capture_fonts(image):
    # Desktop Chromium resolves Arial and generic CSS families through fontconfig.
    # Mirror redistributable system fallbacks resolved on the deployment host.
    import shutil
    from xml.etree import ElementTree as ET
    config = ET.Element("fontconfig")
    added = set()
    if modal.is_local() and shutil.which("fc-list"):
        families = subprocess.check_output(["fc-list", "-f", "%{family}\n"], text=True).splitlines()
        # A font present only on Debian can intercept the page's fallback list
        # before the family that the editing machine actually selected.
        if "Liberation Sans Narrow" not in families:
            reject = ET.SubElement(ET.SubElement(config, "selectfont"), "rejectfont")
            pattern = ET.SubElement(reject, "pattern")
            ET.SubElement(ET.SubElement(pattern, "patelt", name="family"), "string").text = "Liberation Sans Narrow"
    if modal.is_local() and shutil.which("fc-match"):
        for family in ("Arial", "Helvetica", "sans-serif", "system-ui", "serif", "monospace"):
            for style in ("Regular", "Bold", "Italic", "Bold Italic"):
                found = subprocess.check_output(["fc-match", "-f", "%{family[0]}\n%{file}", family + ":style=" + style], text=True)
                name, filename = found.splitlines()
                path = Path(filename).resolve()
                if (name not in {"Arimo", "Noto Sans", "Noto Serif", "DejaVu Sans Mono", "Liberation Sans",
                                 "DejaVu Sans", "DejaVu Serif", "Liberation Serif", "Liberation Mono"}
                        or not path.is_relative_to("/usr/share/fonts") or not path.is_file()):
                    continue
                if path not in added:
                    image = image.add_local_file(path, "/usr/local/share/fonts/studio-system/" + path.name, copy=True)
                    added.add(path)
                if style == "Regular":
                    alias = ET.SubElement(config, "alias", binding="strong")
                    ET.SubElement(alias, "family").text = family
                    ET.SubElement(ET.SubElement(alias, "prefer"), "family").text = name
    import shlex
    xml = ET.tostring(config, encoding="unicode")
    return image.run_commands("printf %s " + shlex.quote(xml) + " > /etc/fonts/conf.d/01-studio.conf", "fc-cache -f")


capture_image = capture_fonts(base.apt_install("chromium", "fonts-liberation", "fontconfig")
                 .pip_install("playwright")
                 .add_local_dir(kit / "fonts", "/usr/local/share/fonts/studio",
                                ignore=lambda path: Path(path).suffix != ".ttf" or "local" in Path(path).parts, copy=True))

@app.function(image=code(capture_image), **resources)
def capture(digest, opts, job):
    return execute("capture", digest, opts, job)
