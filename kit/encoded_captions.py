"""Measure consecutive word visibility and shared caption/headline bands after encoding.
In: overlay word tracks, decoded frames and the judge's word-color probe.
Out: longest confirmed run per word and the individual frames with competing bands.
"""
import re


def card_share(image, run):
    # A fitted backing can end before the normal probe's outer sampling ring.
    # Confirm the letters inside the glyph box in their own ink color.
    import numpy as np
    h, w = image.shape[:2]
    x, y, bw, bh = run['box']
    pixels = image[max(0, round(y*h)):max(0, round((y+bh)*h)),
                   max(0, round(x*w)):max(0, round((x+bw)*w))]
    if not pixels.size:
        return 0
    color = [int(run['color'][i:i+2], 16) for i in (5, 3, 1)]
    return float((np.linalg.norm(pixels.astype(float)-color, axis=2)<60).mean())


class CaptionFrames:
    def __init__(self, tracks, threshold, cards=()):
        self.frames = {}
        self.cards = cards
        self.contrast = {}
        self.threshold = threshold
        self.longest = [0] * len(tracks)
        self.visible = [[] for _ in tracks]
        self.last = {}
        self.overlap = []
        for i, track in enumerate(tracks):
            for run in track['runs']:
                if not re.fullmatch(r'#[a-fA-F0-9]{6}', run.get('color') or ''):
                    continue
                for n in range(run['a'], run['b']):
                    self.frames.setdefault(n, []).append((i, track, run))

    def observe(self, n, image, probe):
        bands = {'caption': [], 'headline': []}
        for i, track, run in self.frames.get(n, []):
            share = probe(image, run)[0]
            on_card = track['role'] == 'caption' and any(a <= n < b for a, b in self.cards)
            if on_card:
                from list_read import measure
                read = measure(image, run)
                ratio = read['contrast'] if read else 0
                if ratio >= 4.5 and (share is None or share < self.threshold):
                    share = card_share(image, run)
                if share is None or share < self.threshold:
                    ratio = 0
                self.contrast[i] = min(self.contrast.get(i, 21), ratio)
            if share is None or share < self.threshold:
                continue
            spans = self.visible[i]
            if spans and spans[-1][1] == n:
                spans[-1][1] += 1
            else:
                spans.append([n, n+1])
            last, count = self.last.get(i, (-2, 0))
            count = count + 1 if last == n - 1 else 1
            self.longest[i] = max(count, self.longest[i])
            self.last[i] = (n, count)
            _, y, _, h = run['box']
            bands[track['role']].append((y, y+h, track['w']))
        for y, bottom, caption in bands['caption']:
            for top, end, headline in bands['headline']:
                if y < end and top < bottom:
                    self.overlap.append(dict(frame=n, caption=caption, headline=headline))
                    return

    def finish(self):
        return dict(longest=self.longest, overlap=self.overlap, visible=self.visible, contrast=self.contrast)
