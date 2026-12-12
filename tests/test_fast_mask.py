#!/usr/bin/env python3
"""The fast person mask's keyframes (kit/mask.py flush), with BiRefNet stubbed out so it runs anywhere with numpy,
OpenCV and ffmpeg. Run: python3 tests/test_fast_mask.py (tests/fast-cutout.test.mjs runs it when it can).

A 2 s clip: a dark box sliding on grey, then a hard cut at 1 s to a white room with the box somewhere else. The stub
"BiRefNet" returns the dark pixels. Checks: fast keys every 7th frame, at most one extra pass per gap, every frame's
mask matches the truth (no ghost of the first shot after the cut), and best runs the model on every frame."""
import json
import os
import runpy
import shutil
import subprocess
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
import io
from pathlib import Path
from unittest.mock import Mock, patch

import numpy as np

if os.environ.get("STUDIO_TEST_CLOUD") != "1":  # run by hand too: this file's mask runs never reach Modal (kit/cloud/modal_bridge.py)
    os.environ["STUDIO_TEST"] = "1"

KIT = Path(__file__).resolve().parents[1] / "kit"
sys.path.insert(0, str(KIT))
import mask_refine as matte  # noqa: E402

W, H, N = 1080, 1920, 48


def truth(k):
    m = np.zeros((H, W), bool)
    if k < 24:
        x = 200 + 10 * k
        m[500:1500, x:x + 420] = True
    else:
        x = 520 - 6 * (k - 24)
        m[700:1700, x:x + 380] = True
    return m


def frame(k):
    bg = 128 if k < 24 else 235
    f = np.full((H, W, 3), bg, np.uint8)
    f[truth(k)] = (30, 40, 60)
    # some texture so the flow has something to follow
    f[::64, :, :] = np.clip(f[::64, :, :].astype(int) + 12, 0, 255).astype(np.uint8)
    return f


class FakeMatter:
    provider = "CPUExecutionProvider"

    def __init__(self):
        self.passes = 0

    def close(self):
        pass


@unittest.skipUnless(shutil.which("ffmpeg"), "needs ffmpeg")
class FastMaskTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dir = tempfile.mkdtemp(prefix="fastmask-")
        enc = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", "24", "-i", "-",
                                "-c:v", "ffv1", os.path.join(cls.dir, "clip.mkv")], stdin=subprocess.PIPE)
        for k in range(N):
            enc.stdin.write(frame(k).tobytes())
        enc.stdin.close(); enc.wait()

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.dir, ignore_errors=True)

    def run_mask(self, model, out):
        calls = []

        def raw_boxed(m, rgb, box):
            m.passes += 1
            calls.append(1)
            return (rgb.mean(axis=2) < 80).astype(np.float32), None

        runtime = Mock(); runtime.get_available_providers.return_value = ["CPUExecutionProvider"]
        cwd = os.getcwd(); os.chdir(self.dir)
        try:
            with (
                patch.dict(sys.modules, {"onnxruntime": runtime, "rembg": Mock()}),
                patch.dict(os.environ, {"MASK_FORCE": "0", "MASK_MODEL": "", "MASK_PROVIDER": "cpu", "MASK_KEY_EVERY": ""}),
                patch.object(sys, "argv", ["mask.py", "clip.mkv", out, "--model", model, "--windows", "0-2", "--cache", ""]),
                patch.object(matte, "cached_weights", return_value=True),
                patch.object(matte, "avail_gb", return_value=64.0),
                patch.object(matte, "matte_session", side_effect=lambda *a, **k: FakeMatter()),
                patch.object(matte, "matte_raw_boxed", side_effect=raw_boxed),
                redirect_stdout(io.StringIO()),
            ):
                runpy.run_path(str(KIT / "mask.py"), run_name="__main__")
            with open(os.path.splitext(out)[0] + ".json", encoding="utf-8") as f:
                meta = json.load(f)
            raw = subprocess.run(["ffmpeg", "-v", "error", "-i", out, "-f", "rawvideo", "-pix_fmt", "gray", "-"], capture_output=True).stdout
            masks = np.frombuffer(raw, np.uint8).reshape(-1, H, W)
        finally:
            os.chdir(cwd)
        return meta, masks, len(calls)

    def test_fast_keys_cap_and_no_ghost(self):
        meta, masks, calls = self.run_mask("fast", "fast.mkv")
        self.assertEqual((meta["quality"], meta["model"], meta["key_every"]), ("fast", "birefnet-lite", 7))
        self.assertEqual(meta["masked_frames"], N)
        keys = len(range(0, N, 7)) + 1  # every 7th frame plus the window's last frame
        self.assertLessEqual(calls, keys + (keys - 1), "at most one extra pass per gap")
        self.assertLess(calls, N / 2)
        self.assertEqual(meta["birefnet_frames"] + meta["flow_frames"], N)
        for k in range(N):
            got, want = masks[k] > 127, truth(k)
            iou = (got & want).sum() / max(1, (got | want).sum())
            self.assertGreater(iou, 0.9, f"frame {k}: IoU {iou:.3f}")
            if k >= 24:
                old = truth(23) & ~want
                self.assertLess(got[old].mean(), 0.02, f"frame {k}: the first shot's mask ghosts after the cut")

    def test_best_is_every_frame(self):
        meta, _, calls = self.run_mask("best", "best.mkv")
        self.assertEqual((meta["quality"], meta["model"], meta["key_every"]), ("best", "birefnet-portrait", 1))
        self.assertEqual(calls, N)


if __name__ == "__main__":
    unittest.main()
