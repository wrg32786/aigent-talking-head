"""Measure the frame judge and extract its review JPEGs while the original media is on the worker.
In: video, judge request, optional comparison cards and review times.
Out: frame measurements plus JPEGs for the review and book scoring, and an optional full frame log.
"""
import base64
from concurrent.futures import ThreadPoolExecutor
import json
import math
from pathlib import Path
import subprocess
import sys
import tempfile

KIT = Path(__file__).resolve().parents[1]

def review(video, dst, request):
    data = dict(request)
    times = data.pop("reviewTimes", [])
    complete = data.pop("frameLog", False)
    cards = data.pop("cards", [])
    if len(cards) > 64 or len(times) > 6:
        raise ValueError("Too many review assets")
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        for i, b64 in enumerate(cards):
            (root / f"card-{i}").write_bytes(base64.b64decode(b64, validate=True))
        for panel in (data.get("panels") or {}).values():
            index = panel["card"]
            if not isinstance(index, int) or not 0 <= index < len(cards):
                raise ValueError("Unknown comparison card")
            panel["card"] = str(root / f"card-{index}")
        ask = root / "ask.json"
        ask.write_text(json.dumps(data), encoding="utf-8")
        with ThreadPoolExecutor(max_workers=2) as pool:
            scan = None
            if complete:
                frame_file = root / "frames.json"
                scan = pool.submit(subprocess.run, [sys.executable, KIT/"frames_log.py", "read", video, "--out", frame_file],
                                   check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            result = json.loads(subprocess.check_output([sys.executable, KIT/"judge_frames.py", video, ask],
                                                        stderr=subprocess.DEVNULL))
            images = []
            for t in times:
                if not math.isfinite(t) or t < 0:
                    raise ValueError("Invalid time")
                jpg = subprocess.check_output(["ffmpeg","-v","error","-ss",str(t),"-i",video,"-frames:v","1",
                                              "-vf","scale=320:-2","-q:v","4","-threads","1","-c:v","mjpeg",
                                              "-f","image2pipe","-"],stderr=subprocess.DEVNULL)
                images.append(base64.b64encode(jpg).decode("ascii"))
            if images:
                result["reviewImages"] = images
            if scan:
                scan.result()
                result["frameLog"] = json.loads(frame_file.read_text(encoding="utf-8"))
        Path(dst).write_text(json.dumps(result, separators=(",",":")), encoding="utf-8")
