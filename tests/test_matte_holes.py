#!/usr/bin/env python3
"""kit/mask_refine.py islands_and_holes: a hole the model reads as background stays out of the person; a speck it was unsure of is filled.
Take 1's spotlight (row 1ebb251f c): the wall between a hanging arm and the torso is an enclosed background hole (frame 200: 3797 and
6247 px, raw matte mean 0.06), and the fill made it person, so the spotlight kept it lit. Over take 1's 520 cached mattes, every hole the
model scored under 0.15 was 2881 px or more (a real gap), and the uncertain ones were mostly specks of 1 to 9 px.
Run: python3 tests/test_matte_holes.py (tests/matte-holes.test.mjs runs it when it can)."""
import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "kit"))
import mask_refine as MR  # noqa: E402

W, H = 1080, 1920


def body():
    a = np.zeros((H, W), np.float32)
    a[700:1800, 300:700] = 1          # torso
    a[700:1800, 720:800] = 1          # a hanging arm, 20 px from the torso
    a[700:1020, 700:720] = 1          # joined to the torso above the gap
    a[1220:1800, 700:720] = 1         # and below it: the wall between is a 20 x 200 px enclosed hole (4000 px, like take 1's)
    return a


class Holes(unittest.TestCase):
    def test_a_real_gap_stays_background(self):
        a = body()
        a[1020:1220, 700:720] = 0.04  # the wall the model saw between arm and torso
        out = MR.islands_and_holes(a.copy())
        self.assertLess(float(out[1040:1200, 705:715].mean()), 0.15, "the wall between arm and torso stays background")

    def test_an_unsure_speck_is_filled(self):
        a = body()
        a[1000:1020, 450:470] = 0.45  # a patch inside the torso the model was unsure of
        out = MR.islands_and_holes(a.copy())
        self.assertGreater(float(out[1010, 460]), 0.9, "a speck inside the body is filled")


    def hole(self, raw, w, h):   # a w x h enclosed hole in the middle of the torso at a given raw score; returns its mean after the cleanup
        a = body(); a[1200:1200 + h, 400:400 + w] = raw
        return float(MR.islands_and_holes(a.copy())[1205:1195 + h, 405:395 + w].mean())

    def test_the_score_boundary_on_a_large_hole(self):   # 20 x 100 = 2000 px, over GAP_MIN_AREA
        self.assertLess(self.hole(0.149, 20, 100), 0.2, "just under GAP_RAW: a large hole stays open")
        self.assertGreater(self.hole(MR.GAP_RAW, 20, 100), 0.9, "at GAP_RAW: filled")

    def test_the_size_boundary_on_a_dark_hole(self):   # raw 0.05, just under and just over GAP_MIN_AREA
        self.assertGreater(self.hole(0.05, 20, 74), 0.9, "1480 px, under GAP_MIN_AREA: filled whatever the score")
        self.assertLess(self.hole(0.05, 20, 76), 0.2, "1520 px, over GAP_MIN_AREA: a real gap, open")

    def test_a_dark_torso_dropout_stays_filled(self):   # dark clothes: a 30 x 30 px patch the model scored 0.05 inside the shirt
        self.assertGreater(self.hole(0.05, 30, 30), 0.9, "a small dark dropout inside the body is filled")


if __name__ == "__main__":
    unittest.main()
