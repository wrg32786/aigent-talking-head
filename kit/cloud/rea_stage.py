"""Run rea-video's whole-timeline OCR independently from sound, shot detection and shared decodes.
In: the original media, or the normal decompose arguments and an optional pending OCR result.
Out: upstream OCR items in source order, or the original reference package.
"""
import json
import os
from pathlib import Path
import sys
import time

def configure_gpu():
    if os.getenv("STUDIO_REA_CUDA") != "1":
        return
    import onnxruntime as ort
    import rapidocr_onnxruntime as ocr
    from functools import partial
    if hasattr(ort, "preload_dlls"):
        ort.preload_dlls()
    if "CUDAExecutionProvider" not in ort.get_available_providers():
        raise RuntimeError("CUDA OCR provider unavailable")
    ocr.RapidOCR = partial(ocr.RapidOCR, det_use_cuda=True, cls_use_cuda=True, rec_use_cuda=True)

def read_ocr(video, shard=0, count=1):
    configure_gpu()
    from rea_video.media import video_info
    from rea_video import packaging
    from unittest.mock import patch
    info = video_info(video)
    if count == 1 or info.duration <= 0:
        return packaging.ocr_pass(video, info)
    # Decode the global sample grid in every shard. Keeping the overlapping decode
    # preserves upstream's change detector across cuts and long static captions.
    # Only the owner recognizes a changed frame. Its cached lines carry across
    # the boundary until upstream detects another change.
    engine = packaging.get_ocr()
    if engine is None:
        raise RuntimeError("OCR engine unavailable")
    frames = packaging.iter_frames
    fps = min(packaging.OCR_FPS, max(0.5, packaging.OCR_MAX / info.duration))
    owner = 0

    def sampled(*args, **kwargs):
        nonlocal owner
        for index, frame in enumerate(frames(*args, **kwargs)):
            owner = min(count - 1, int(index * count / (fps * info.duration)))
            yield frame

    def recognize(frame):
        return engine(frame) if owner == shard else ([], None)

    with patch.object(packaging, "iter_frames", sampled), patch.object(packaging, "get_ocr", lambda: recognize):
        return packaging.ocr_pass(video, info)

def decompose():
    from rea_video import packaging
    pending = os.getenv("STUDIO_REA_OCR_RESULT")
    if pending:
        original = packaging.ocr_pass
        def receive(*args, **kwargs):
            seconds = getattr(args[1], "duration", 0) if len(args) > 1 else 0
            deadline = time.monotonic() + min(600, max(60, 3 * seconds))
            file = Path(pending)
            while not file.exists() and time.monotonic() < deadline:
                time.sleep(.2)
            if file.exists():
                result = json.loads(file.read_text(encoding="utf-8"))
                if result is not None:
                    return result
            return original(*args, **kwargs)
        packaging.ocr_pass = receive
    else:
        configure_gpu()
    from rea_video.cli import main
    return main(sys.argv[1:])

if __name__ == "__main__":
    sys.exit(decompose())
