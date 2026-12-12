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


if __name__ == "__main__":
    unittest.main()
