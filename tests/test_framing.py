#!/usr/bin/env python3
"""Tests for kit/framing.py cover-crop x that centres the presenter. Run: python3 tests/test_framing.py"""
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "kit"))

import framing as F  # noqa: E402


class CoverCropx(unittest.TestCase):
    def test_a_face_right_of_centre_in_landscape_shifts_the_crop_right(self):
        # 1920x1080 take, face at 1065.2 (about 105 px right of centre) needs cropx ~0.58, not 0.5
        x = F.cropx_to_center(1920, 1080, 1065.2)
        self.assertGreater(x, 0.57)
        self.assertLess(x, 0.59)
        self.assertAlmostEqual(x, 0.5802, places=3)

    def test_a_centred_face_stays_at_half(self):
        self.assertAlmostEqual(F.cropx_to_center(1920, 1080, 960), 0.5, places=4)

    def test_an_already_vertical_source_stays_at_half(self):
        self.assertEqual(F.cropx_to_center(1080, 1920, 700), 0.5)

    def test_missing_or_bad_values_stay_at_half(self):
        self.assertEqual(F.cropx_to_center(1920, 1080, None), 0.5)
        self.assertEqual(F.cropx_to_center(0, 1080, 960), 0.5)

    def test_a_face_hard_left_or_right_clamps(self):
        self.assertEqual(F.cropx_to_center(1920, 1080, 0), 0.0)
        self.assertEqual(F.cropx_to_center(1920, 1080, 1920), 1.0)


if __name__ == "__main__":
    unittest.main()
