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

    def run_mask(self, model, out, cache=""):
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
                patch.object(sys, "argv", ["mask.py", "clip.mkv", out, "--model", model, "--windows", "0-2", "--cache", cache]),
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

    def test_video_needs_the_cloud(self):
        sys.path.insert(0, str(KIT / "cloud"))
        import cloud_env
        with patch.object(cloud_env, "provider", return_value=None), self.assertRaises(SystemExit) as e:
            self.run_mask("video", "video-off.mkv")
        self.assertIn("cloud GPU only", str(e.exception))

    def test_video_takes_whole_tracks_from_the_cloud(self):
        """--model video: each title window's frames come back from the cloud as one track (a fake provider here, which
        draws the true person) into the cache, no matte model loads on this machine, and a second run sends nothing."""
        import cv2
        sys.path.insert(0, str(KIT / "cloud"))
        import cloud_env
        jobs = []

        class Cloud:
            name = "fake"

            def run(self, task, job_dir, timeout=900):
                with open(os.path.join(job_dir, "job.json"), encoding="utf-8") as f:
                    job = json.load(f)
                jobs.append((task, job, sorted(os.listdir(job_dir))))
                out = {}
                for g in job["segments"]:
                    for i, fid in enumerate(g["ids"]):
                        out[fid] = os.path.join(job_dir, fid + ".png")
                        cv2.imwrite(out[fid], truth(g["k0"] + i).astype(np.uint16) * 65535)
                return {"frames": out, "infer_s": 1.0}

        cache = os.path.join(self.dir, "vcache")
        with patch.object(cloud_env, "provider", return_value=Cloud()):
            meta, masks, calls = self.run_mask("video", "video.mkv", cache)
            self.run_mask("video", "video2.mkv", cache)
        self.assertEqual(calls, 0, "no matte model on this machine")
        self.assertEqual((meta["quality"], meta["model"], meta["key_every"]), ("video", "sam2-vitmatte", 1))
        self.assertEqual(len(jobs), 1, "the second run finds every frame in the cache")
        task, job, files = jobs[0]
        self.assertEqual(task, "video_matte")
        self.assertEqual([(g["k0"], g["k1"], len(g["ids"]), g["seeds"]) for g in job["segments"]], [(0, N - 1, N, [[0, "s000000.jpg"]])])
        self.assertEqual(files, ["job.json", "s000000.jpg"], "only the seed frame goes up as a picture; the cloud reads the video")
        self.assertEqual((job["model"], job["size"], os.path.basename(job["src"])), ("sam2-vitmatte", [W, H], "clip.mkv"))
        for k in (0, 23, 24, 47):
            t, m = truth(k), masks[k] > 127
            self.assertGreater((t & m).sum() / (t | m).sum(), 0.9, f"frame {k} follows the cloud's matte")


class VideoSeedTests(unittest.TestCase):
    def test_a_track_whose_first_frame_is_empty_is_seeded_where_the_person_is(self):
        """A walk-in take: nobody in the track's first frame. The track is seeded on the first seed matte with a person
        (kit/cloud/modal_video_matte.py tracks back from there), not left empty from an empty seed."""
        import cv2
        src = (KIT / "cloud" / "modal_video_matte.py").read_text(encoding="utf-8")
        ns = {}
        exec(src[src.index("def pick_seed("):src.index("@app.function")], ns)
        png = lambda m: cv2.imencode(".png", (m * 65535).astype(np.uint16))[1].tobytes()
        empty, person = np.zeros((H, W)), truth(30).astype(float)
        k, mask = ns["pick_seed"]([[100, png(empty)], [148, png(person)], [196, png(person)]], 100)
        self.assertEqual(k, 48)
        self.assertTrue((mask == truth(30)).all())
        self.assertIsNone(ns["pick_seed"]([[0, png(empty)], [48, png(empty)]], 0), "nobody in any seed: no seed")


if __name__ == "__main__":
    unittest.main()
