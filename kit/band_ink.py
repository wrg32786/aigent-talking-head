"""How well an ink reads on the picture behind a caption, pixel by pixel (fleet 19, brief26 D1).

An average hides a busy ground: on stripes of black and orange an orange word reads 3.2:1 against the average colour and
not at all on the orange half. So the contrast is the WCAG ratio of the ink against every pixel of the band, and the
band reads as well as its 20th percentile: four fifths of the picture behind the words is at least that far from the ink.

    python kit/band_ink.py < reads.json > out.json

In:  {"colours": ["#rrggbb", ...], "reads": [{"file": clip, "t": seconds, "size": [w, h], "rect": [x, y, w, h], "cx": 0.5, "cy": 0.5}]}
     size: the clip is scaled to cover w x h and cropped there (cx, cy: where the crop sits, as kit/assemble.cjs does); rect is in
     those pixels. One process reads every band, one frame each (ffmpeg).
Out: {"p20": [[ratio of each colour], ... one list per read, or null when that frame cannot be read]}
p20(ink_lum, ground_lums) is the same measure for kit/legibility.py, which reads the ring of picture round drawn letters.
"""
import json, subprocess, sys
import numpy as np

Q = 20  # the percentile: the band reads as well as its poorest fifth


def lum(rgb):
    c = np.asarray(rgb, np.float32) / 255
    c = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    return 0.2126 * c[..., 0] + 0.7152 * c[..., 1] + 0.0722 * c[..., 2]


def hexlum(h):
    return float(lum([int(h[i:i + 2], 16) for i in (1, 3, 5)]))


def p20(ink, ground):
    """ink: the ink's relative luminance; ground: the luminances of the pixels behind it. The 20th percentile of the ratio."""
    g = np.asarray(ground, np.float32).ravel()
    if not g.size: return None
    r = (np.maximum(g, ink) + 0.05) / (np.minimum(g, ink) + 0.05)
    return float(np.percentile(r, Q))


def band(file, t, size, rect, cx=0.5, cy=0.5):
    """The pixels of rect in one frame of file at t, the frame covering size. None when it cannot be read."""
    w, h = size; x, y, rw, rh = [int(round(v)) for v in rect]
    x, y = max(0, min(w - 1, x)), max(0, min(h - 1, y)); rw, rh = max(1, min(rw, w - x)), max(1, min(rh, h - y))
    vf = f'scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h}:(iw-{w})*{cx}:(ih-{h})*{cy},crop={rw}:{rh}:{x}:{y}'
    try:
        raw = subprocess.run(['ffmpeg', '-v', 'error', '-ss', f'{max(0.0, float(t)):.3f}', '-i', file, '-frames:v', '1', '-vf', vf, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
                             capture_output=True, check=True, timeout=60).stdout
    except (subprocess.SubprocessError, OSError): return None
    if len(raw) < rw * rh * 3: return None
    return np.frombuffer(raw[:rw * rh * 3], np.uint8).reshape(rh, rw, 3)


def selftest():
    black, orange, white = (float(lum(np.array(v))) for v in ([0, 0, 0], [255, 140, 0], [255, 255, 255]))
    stripes = np.array([black, orange] * 50)
    avg = lum(np.array([[127, 70, 0]]))[0]  # what an average of the two reads as
    assert (max(orange, avg) + 0.05) / (min(orange, avg) + 0.05) > 3, 'the average passes'
    assert p20(orange, stripes) < 1.1, 'the orange half fails'
    assert p20(white, np.full(10, black)) > 20 and p20(white, []) is None


def main():
    selftest()
    req = json.load(sys.stdin)
    inks = [hexlum(c) for c in req.get('colours', [])]
    out = []
    for r in req.get('reads', []):
        px = band(r['file'], r['t'], r.get('size', [1080, 1920]), r['rect'], r.get('cx', 0.5), r.get('cy', 0.5))
        g = lum(px) if px is not None else None
        out.append(None if g is None else [round(p20(k, g), 2) for k in inks])
    json.dump({'p20': out}, sys.stdout)


if __name__ == '__main__':
    main()
