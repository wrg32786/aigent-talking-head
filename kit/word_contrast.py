"""How well each title word of a storyboard stands out from what is behind it, before anything is rendered.

    python kit/word_contrast.py < request.json

kit/legibility.py measures the captions of a finished reel. This one reads the stills of a draft, so a word nobody can read is found while it costs nothing to
change it: red titles over a red painting were only seen in the finished video, twenty minutes later.

In:  on stdin { "picture": the draft's video without words, "shots": [{ "t", "file", "hidden": [starts of titles not up there] }], "fps", "words": [shown.json rows: w, a, b, full, px, color, box, at] }
Out: on stdout [{ "w", "at", "t", "px", "ratio" }]: the WCAG contrast of the letters as drawn against the middle pixel of what is round them, shadow and all. A word
that is on no still, or whose letters are not found there (a card in its own colour), is left out.
"""
import io, json, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np


def lab(rgb):
    import cv2
    return cv2.cvtColor((rgb / 255).astype(np.float32), cv2.COLOR_RGB2Lab)


def light(rgb):
    c = rgb / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4) @ np.array([0.2126, 0.7152, 0.0722])


def ratio(still, plain, color, front=True):
    """The letters are where the still has their colour and the picture without words has another one, so a red wall is not taken for red letters."""
    import cv2
    s, p = lab(still), lab(plain)
    ink = lab(np.array([[[int(color[i:i + 2], 16) for i in (1, 3, 5)]]], float))[0, 0]
    changed = np.linalg.norm(s - p, axis=-1)
    letters = (np.linalg.norm(s - ink, axis=-1) < 38) & (changed > 14)
    if letters.sum() < 30:
        return 1.0 if front and (changed > 14).mean() < 0.03 else None  # nothing changed where a word stands: it has the colour of the picture. Behind the person it may only be covered
    drawn = np.median(still[letters], axis=0)
    round_ = (cv2.dilate(letters.astype(np.uint8), np.ones((3, 3))) == 0) & ((changed < 30) | (s[..., 0] < p[..., 0] + 2))  # a shadow under the word counts, its edges do not
    if round_.sum() < 60 or np.median(np.linalg.norm(s[round_] - lab(drawn[None, None])[0, 0], axis=-1)) < 10:
        return None
    a, b = light(drawn), light(still[round_])
    return float(np.median((np.maximum(a, b) + 0.05) / (np.minimum(a, b) + 0.05)))


def main(q):
    from PIL import Image
    todo = []
    for w in q['words']:
        a, b = w.get('full') or [w['a'], w['b']]
        on = [s for s in q['shots'] if a / q['fps'] - 0.02 <= s['t'] <= b / q['fps'] + 0.02 and w['at'] not in s.get('hidden', [])]
        if on and w.get('color', '').startswith('#') and len(w['color']) == 7:
            todo.append((w, on[len(on) // 2]))

    def pair(s):
        still = np.asarray(Image.open(s['file']).convert('RGB'), float)
        r = subprocess.run(['ffmpeg', '-v', 'error', '-ss', f"{s['t']:.3f}", '-i', q['picture'], '-frames:v', '1', '-vf', f'scale={still.shape[1]}:{still.shape[0]}', '-f', 'image2pipe', '-c:v', 'png', '-'], stdout=subprocess.PIPE)
        return (still, np.asarray(Image.open(io.BytesIO(r.stdout)).convert('RGB'), float)) if r.stdout else None

    shots = {s['t']: s for _, s in todo}
    with ThreadPoolExecutor(4) as pool:
        frames = dict(zip(shots, pool.map(pair, shots.values())))
    out = []
    for w, s in todo:
        if not frames[s['t']]:
            continue
        still, plain = frames[s['t']]
        H, W = still.shape[:2]
        x, y, ww, hh = w['box']
        m = hh * 0.12
        cut = np.s_[int(max(0, (y - m) * H)):int(min(H, (y + hh + m) * H)), int(max(0, x * W)):int(min(W, (x + ww) * W))]
        r = ratio(still[cut], plain[cut], w['color'], not w.get('behind')) if still[cut].size else None
        if r is not None:
            out.append({'w': w['w'], 'at': w['at'], 't': s['t'], 'px': w['px'], 'ratio': round(r, 2)})
    return out


if __name__ == '__main__':
    print(json.dumps(main(json.load(sys.stdin))))
