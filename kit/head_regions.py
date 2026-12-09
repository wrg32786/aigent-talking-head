"""Measure the presenter in selected frames using the same face and mask readers as the draft.
In: portrait edit media or a source take, sampled times, optional tracked face boxes.
Out: per-time head and upper shoulder mask bounds in the 1080 by 1920 editing frame.
"""
import math
import subprocess
import cv2
import numpy as np
import facezone
import head_top
import teardown


def sample(src, opts):
    times = opts["times"]
    if not 1 <= len(times) <= 24 or not all(math.isfinite(t) and t >= 0 for t in times):
        raise ValueError("Choose up to 24 nonnegative sample times")
    matte = opts.get("matte", False)
    person = None if matte else teardown.person_mask_fn()
    if not matte and person is None:
        raise RuntimeError("Person mask unavailable")
    w, h = facezone.AW, facezone.AH
    detector = None if 'zones' in opts else cv2.FaceDetectorYN.create(facezone.YUNET, '', (w, h), 0.6, 0.3, 20)
    rows = []
    for i, t in enumerate(times):
        zone = opts["zones"][i] if opts.get("zones") is not None else None
        frame = subprocess.check_output(["ffmpeg", "-v", "error", *(["-ss", str(t)] if t else []), "-i", src,
            "-frames:v", "1", "-vf", f"scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h}",
            "-f", "rawvideo", "-pix_fmt", "bgr24", "-"])
        region = None
        if len(frame) == w*h*3:
            img = np.frombuffer(frame, np.uint8).reshape(h, w, 3)
            if zone is None and "zones" not in opts:
                _, faces = detector.detect(img)
                face = facezone.pick(faces, None)
                zone = facezone.zone_of(face) if face is not None else None
            if zone is not None:
                region = head_top.regions(img[:, :, 0] > 127 if matte else person(img), zone)
        rows.append({"at": t, "head": None, "shoulders": None, **(region or {})})
    return rows
