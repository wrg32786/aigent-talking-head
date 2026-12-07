"""Locate counted words in the decoded frames against their settled ink.
In: word boxes, a settled reference frame and the search range on the export clock.
Out: first frame matching each noun, or null if it never becomes legible.
"""
import numpy as np


class ListOnsets:
    def __init__(self, words):
        self.frames = {}
        self.samples = {}
        self.refs = {}
        for i, w in enumerate(words):
            if 'onset' not in w:
                continue
            start, stop, ref = w['onset']
            self.refs[i] = ref
            self.samples[i] = {}
            for n in {*range(start, stop + 1), ref}:
                self.frames.setdefault(n, []).append((i, w))

    def observe(self, n, frame):
        h, w = frame.shape[:2]
        for i, word in self.frames.get(n, []):
            x, y, bw, bh = word['box']
            crop = frame[max(0, round(y*h)):round((y+bh)*h), max(0, round(x*w)):round((x+bw)*w)]
            ink = np.array([int(word['color'][k:k+2], 16) for k in (5, 3, 1)])
            mask = np.max(abs(crop.astype('int16')-ink), axis=2) < 45
            self.samples[i][n] = np.packbits(mask)

    def finish(self):
        result = {}
        for i, frames in self.samples.items():
            ref = frames.get(self.refs[i])
            result[i] = None
            if ref is None:
                continue
            letters = np.unpackbits(ref).astype(bool)
            if letters.sum() < 12 or letters.mean() > .88:
                continue
            for n, packed in sorted(frames.items()):
                ink = np.unpackbits(packed).astype(bool)
                # Reject a similarly colored wall: it also paints the counters and gaps.
                if ink[letters].mean() >= .65 and ink[~letters].mean() < .3:
                    result[i] = n
                    break
        return result
