"""Fixed media operations shared by rented machines and Modal.
In: stage name, local input file, output file, validated stage options.
Out: JSON measurements, JPEG still, or a ZIP containing the rea-video package.
"""
import json
import math
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time
import zipfile

KIT = Path(__file__).resolve().parents[1]

def run(stage, src, dst, opts):
    if stage == "page_motion":
        from page_motion import render
        return render(src, dst, opts)
    if stage == "brandmark":
        from brand_mark import render
        return render(src, dst, opts)
    if stage == "hyperframes":
        from hyperframes_task import render
        return render(src, dst, opts)
    if stage == "motion":
        from motion_preview import render
        return render(src,dst,opts)
    if stage == "head_region":
        sys.path.insert(0, str(KIT))
        from head_regions import sample
        Path(dst).write_text(json.dumps(sample(src, opts)), encoding="utf-8")
        return
    if stage == "speech":
        import re
        model = opts.get("model", "base.en")
        if not re.fullmatch(r"(tiny|base|small|medium)(\.en)?|large(-v[123])?|turbo", model):
            raise ValueError("Unsupported Whisper model")
        if opts.get("bank"):
            subprocess.run([sys.executable, KIT / "studio/tx_chunks.py", src, dst, "--chunk", "120"],
                           env={**os.environ, "TX_MODEL": model, "STUDIO_CLOUD": "off"}, check=True)
            return
        sys.path.insert(0, str(KIT))
        import teardown
        result = teardown.speech_words(src, model)
        if not result or not result.get("ok"):
            raise RuntimeError("Whisper unavailable")
        Path(dst).write_text(json.dumps(result), encoding="utf-8")
        return
    if stage == "picture":
        from picture_task import draw
        return draw(src, dst, opts)
    if stage == "composite":
        from composite import draw
        return draw(src, dst, opts)
    if stage == "judge":
        from review import review
        return review(src, dst, opts)
    if stage == "capture":
        from capture_task import draw
        return draw(src, dst, opts)
    if stage in {"base", "sound", "preview"}:
        from assembly_archive import assemble
        return assemble(stage, src, dst)
    if stage == "smoke":
        args = ["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "testsrc2=s=160x90:r=24:d=10",
                "-threads", "1", "-f", "framemd5", dst]
    elif stage == "frames":
        args = [sys.executable, KIT / "frames_log.py", "read", src, "--out", dst]
    elif stage == "still":
        t = float(opts.get("time", 0))
        if not math.isfinite(t) or t < 0:
            raise ValueError("Invalid frame time")
        width, quality = (240, 5) if opts.get("storyboard") else (320, 4)
        args = ["ffmpeg", "-v", "error", "-ss", str(t), "-i", src, "-frames:v", "1",
                "-vf", f"scale={width}:-2", "-q:v", str(quality), "-threads", "1",
                "-c:v", "mjpeg", "-f", "image2", dst]
    elif stage == "teardown":
        with tempfile.TemporaryDirectory() as folder:
            pkg = Path(folder) / "videomd"
            exe = shutil.which("rea-video") or Path(sys.executable).parent / "rea-video"
            name = Path(opts.get("filename", "reference.mp4")).name
            in_file = Path(folder) / ("input-" + name if name in {"videomd", "", ".", ".."} else name)
            try:
                os.link(src, in_file)
            except OSError:
                shutil.copyfile(src, in_file)
            launcher = [sys.executable, KIT / "cloud/rea_stage.py"] if os.getenv("STUDIO_REA_CUDA") == "1" or os.getenv("STUDIO_REA_OCR_RESULT") else [exe]
            args = [*launcher, "decompose", in_file, "-o", pkg, "--lang", "en", "--no-vlm"]
            args += [flag for flag in ["--no-ocr", "--no-asr"] if flag in opts.get("flags", [])]
            with subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL) as child:
                seen = set()
                while child.poll() is None:
                    if "captions" not in seen and ((pkg/"audio.png").exists() or any((pkg/"shots").glob("*_first.jpg"))):
                        print("stage captions", flush=True)
                        seen.add("captions")
                    if "camera" not in seen and ((pkg/"packaging").exists() or any((pkg/"shots").glob("shot_[0-9][0-9][0-9].jpg"))):
                        print("stage camera", flush=True)
                        seen.add("camera")
                    time.sleep(0.5)
                if child.returncode:
                    raise ValueError("Reference reader failed")
            if not (pkg / "breakdown.json").is_file():
                raise ValueError("Incomplete reference package")
            with zipfile.ZipFile(dst, "w") as z:
                for path in sorted(pkg.rglob("*")):
                    if path.is_file() and not path.is_symlink():
                        z.write(path, path.relative_to(pkg))
        return
    else:
        raise ValueError("Unknown media stage")
    subprocess.run(args, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    if not Path(dst).stat().st_size:
        raise ValueError("Empty stage result")

if __name__ == "__main__":
    run(*sys.argv[1:4], json.loads(Path(sys.argv[4][1:]).read_text(encoding="utf-8") if sys.argv[4].startswith("@") else sys.argv[4]))
