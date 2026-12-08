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

def read_ocr(video):
    configure_gpu()
    from rea_video.media import video_info
    from rea_video.packaging import ocr_pass
    return ocr_pass(video, video_info(video))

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
                result = json.loads(file.read_text())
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
