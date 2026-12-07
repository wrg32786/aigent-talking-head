"""How much of each title behind the head does the person cover? Measured from the person mask, not guessed.

    python kit/cover.py <build dir> <spans json>      spans: [[start, end], ...], one per title behind the head

For each title, three moments after its entrance settle (0.6 s in, the middle, 0.15 s before it ends): the title layer
(build/ovlt/NNNN.png, the part drawn behind the person) says where its letters are, and the person mask (cut.json
"mask", 255 = person) says which of those pixels the head hides. Prints one JSON list, the covered fraction of the
letters per title (the worst of the three moments), or null when the title layer has no letters there. With facezone.json in the build, each
title is a pair [covered, face]: face is the share of its letters behind the face from the eyes down (kit/head-front.cjs face(), LIMIT.eyes 0.35).
kit/reel.cjs uses it: a word whose covered fraction is over cut.json "behindMax" (default kit/head-front.cjs MOST, 0.55: HyperFrames measured that a
big word behind the head reads 30 to 55 percent covered) moves in front, and so does one behind the face from the eyes down, to the slot above the head.
Common short-form editing advice: a word tucked behind the head reads only while most of its letters show.
"""
import json, os, subprocess, sys
import numpy as np
from PIL import Image

W, H, FPS = 1080, 1920, 24


def covered(alpha, mask):
    """alpha: HxW title layer alpha 0..255, mask: HxW person mask 0..255 -> covered fraction of the letters, or None"""
    ink = alpha > 128
    n = int(ink.sum())
    if n < 200: return None
    return float((ink & (mask > 128)).sum()) / n


EYES = 0.35  # kit/head-front.cjs LIMIT.eyes: the face that stays clear starts this far down the tracked face


def on_face(alpha, zone):
    """alpha: HxW title layer alpha, zone: [x0, y0, x1, y1, ...] the tracked face -> share of the letters behind the face from the eyes down, or None"""
    ink = alpha > 128
    n = int(ink.sum())
    if n < 200 or not zone: return None
    x0, y0, x1, y1 = [float(v) for v in zone[:4]]
    top = int(round(y0 + (y1 - y0) * EYES))
    return float(ink[max(0, top):max(0, int(round(y1))), max(0, int(round(x0))):max(0, int(round(x1)))].sum()) / n


def zone_at(fz, t):
    """the tracked face at t seconds from facezone.json ({ fps, zones: [[x0, y0, x1, y1, crown] or null] }), or None"""
    if not fz or not fz.get('zones'): return None
    i = int(round(t * float(fz.get('fps') or 8)))
    z = fz['zones'][min(max(i, 0), len(fz['zones']) - 1)]
    return z if isinstance(z, list) and len(z) >= 4 else None


def selftest():
    a = np.zeros((H, W), np.uint8); a[800:900, 200:880] = 255
    m = np.zeros((H, W), np.uint8); m[:, 400:700] = 255
    r = covered(a, m); assert abs(r - 300 / 680) < 1e-6, r
    assert covered(np.zeros((H, W), np.uint8), m) is None
    f = on_face(a, [400, 600, 700, 1000, 550]); assert abs(f - 300 / 680) < 1e-6, f  # the face from y 740 down holds rows 800..900, columns 400..700
    assert on_face(a, [400, 100, 700, 300, 50]) == 0.0 and on_face(a, None) is None
    assert zone_at({'fps': 8, 'zones': [[1, 2, 3, 4, 0], None]}, 0.01) == [1, 2, 3, 4, 0] and zone_at({'fps': 8, 'zones': [[1, 2, 3, 4, 0], None]}, 0.2) is None


def main():
    selftest()
    build, spans = sys.argv[1], json.loads(sys.argv[2])
    cut = json.load(open(os.path.join(build, 'cut.json'), encoding='utf-8'))
    mf = cut.get('mask') if isinstance(cut.get('mask'), str) else (cut.get('mask') or {}).get('file')
    mf = os.path.join(build, mf or 'mask.mkv')
    ovlt = os.path.join(build, 'ovlt')
    if not os.path.exists(mf) or not os.path.isdir(ovlt):
        print(json.dumps([None] * len(spans))); return
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', mf, '-vf', f'fps={FPS},scale={W}:{H},format=gray', '-f', 'rawvideo', '-'], capture_output=True, check=True).stdout
    masks = np.frombuffer(raw, np.uint8).reshape(-1, H, W)
    fz = None
    try: fz = json.load(open(os.path.join(build, 'facezone.json'), encoding='utf-8'))
    except (OSError, ValueError): pass
    out = []
    for a, b in spans:
        ts = sorted({min(b - 0.15, a + 0.6), (a + b) / 2, b - 0.15})
        best = face = None
        for t in ts:
            i = int(round(max(a, t) * FPS)); f = os.path.join(ovlt, f'{i:04d}.png')
            if i >= len(masks) or not os.path.exists(f): continue
            alpha = np.asarray(Image.open(f).convert('RGBA'))[..., 3]
            r = covered(alpha, masks[i])
            if r is not None: best = r if best is None else max(best, r)
            g = on_face(alpha, zone_at(fz, max(a, t)))
            if g is not None: face = g if face is None else max(face, g)
        r = None if best is None else round(best, 3)
        out.append([r, round(face, 3)] if fz and r is not None and face is not None else r)
    print(json.dumps(out))


if __name__ == '__main__':
    main()
