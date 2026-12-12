#!/usr/bin/env python3
"""The spotlight lights by a colour alpha in the cut-out's soft edge (effects/fx_runner.py light_matte, row 1ebb251f c). On take 1
BiRefNet's edge ramped over about 12 px where the real edge was about 3: the wall pixels in the ramp were lit as half person and drew
a pale ring round him once the room went dark, and his own edge pixels were dimmed as half wall.
A bright wall, a dark person with a sharp edge at x 120, and a matte that ramps from x 108 to 132.
Run: python3 tests/test_spotlight_edge.py (tests/spotlight-edge.test.mjs runs it when it can)."""
import importlib.util
import types
import unittest
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("fx_runner", ROOT / "effects" / "fx_runner.py")
FR = importlib.util.module_from_spec(spec); spec.loader.exec_module(FR)
H, W, EDGE = 200, 300, 120


def frame(person=0.2):
    c = types.SimpleNamespace()
    c.img = np.full((H, W, 3), 0.8, np.float32)                       # a bright wall
    c.img[:, EDGE:] = person                                          # the person, from x 120
    c.m = np.tile(np.clip((np.arange(W) - 108) / 24, 0, 1), (H, 1)).astype(np.float32)
    return c


def lit(c, m, k=1.0):   # the spotlight's own light (fx.py fx_spotlight) with the pool left out
    bright = 1 - k * 0.8
    return c.img * (bright * (1 - m) + m * (1 + 0.04 * k))[..., None]


class Edge(unittest.TestCase):
    def test_no_ring_round_the_person(self):
        c = frame(); light = FR.light_matte({"np": np, "cv2": cv2})
        plain, fixed = lit(c, c.m), lit(c, light(c))
        wall, person = 0.8 * 0.2, 0.2 * 1.04
        self.assertGreater(float(plain[:, 108:EDGE].max()), wall + 0.1, "the ring: wall in the soft edge lit as person")
        self.assertLessEqual(float(fixed[:, 100:EDGE].max()), wall + 0.02, "the wall in the soft edge stays dark")
        self.assertGreaterEqual(float(fixed[:, EDGE:140].min()), person - 0.02, "and the person's own edge stays lit")

    def test_alike_colours_keep_the_matte(self):
        c = frame(person=0.8); m = FR.light_matte({"np": np, "cv2": cv2})(c)
        self.assertTrue(np.allclose(m, c.m), "a person the colour of the wall keeps the cut-out's edge")

    def test_matte_untouched(self):
        c = frame(); before = c.m.copy(); FR.light_matte({"np": np, "cv2": cv2})(c)
        self.assertTrue(np.array_equal(before, c.m), "c.m stays for the effects after the spotlight")


if __name__ == "__main__":
    unittest.main()
