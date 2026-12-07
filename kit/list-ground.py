"""Measure the ground behind a spoken list on the same scale as caption contrast.
In: sampled picture paths, times, and the list ink as a JSON argument.
Out: worst local contrast and texture across the held frames, on a 27 by 48 grid.
"""
import json
import sys

import numpy as np
from band_ink import band, hexlum, lum


def grid(reads, color):
    frames = []
    for file, time in reads:
        pixels = band(file, time, [216, 384], [0, 0, 216, 384])
        if pixels is None:
            continue
        ground = lum(pixels)
        ink = hexlum(color)
        ratio = (np.maximum(ground, ink) + .05) / (np.minimum(ground, ink) + .05)
        blocks = lambda a: a.reshape(48, 8, 27, 8).transpose(0, 2, 1, 3)
        contrast = np.percentile(blocks(ratio), 20, axis=(2, 3))
        edges = np.maximum(abs(np.diff(ground, axis=0, prepend=ground[:1])),
                           abs(np.diff(ground, axis=1, prepend=ground[:, :1])))
        texture = blocks(edges).mean(axis=(2, 3))
        frames.append((contrast, texture))
    if frames:
        return [np.round(fn([f[i] for f in frames], axis=0).astype(float), 3).ravel().tolist()
                for i, fn in enumerate((np.min, np.max))]


if __name__ == '__main__':
    print(json.dumps([grid(**q) for q in json.loads(sys.argv[1])]))
