"""Is every caption word readable against what's behind it? Measures the finished reel, not the plan.

    python kit/legibility.py <build dir> <reel.mp4> [--min 3.0] [--every 3] [--json out.json] [--in 1.2-3.4,5-6]

--in measures only those seconds: the second look of a reel whose other frames were measured a moment ago and did not change.

For each sampled frame, the text layers (build/ovl/NNNN.png, and build/ovlt/ for words behind the person) say where the letters are. The script compares the
letters' brightness in the finished reel with a ring of picture just outside them (WCAG contrast ratio, the measure for
text on a background), read pixel by pixel at the 20th percentile (kit/band_ink.py: a busy ground passed on its average
and failed in practice). Under --min (3.0, the floor for large text) the moment is listed. Frames where the caption layer
is a type card or a glitch frame are skipped, since their ink is set against a flat colour. Exit code 1 when any moment is
under the floor, so npm run verify and the smoke test can use it.

Why: curved text over a busy painting washed out (Will, 2026-11-11). The glow and edge in overlay.html fix most of it;
this catches the rest.
"""
import json, os, re, subprocess, sys
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from band_ink import p20  # noqa: E402

W, H = 1080, 1920
PATCH = 2.0


def ffmpeg(args, what):
    """ffmpeg's raw output; on failure the check stops with ffmpeg's own words (a bare CalledProcessError hid them, 12-13)"""
    r = subprocess.run(['ffmpeg', '-v', 'error', *args], capture_output=True)
    if r.returncode != 0:
        why = r.stderr.decode('utf-8', 'replace').strip().splitlines()[-3:] or [f'exit {r.returncode}']
        sys.exit(f"legibility: ffmpeg could not read {what} ({r.returncode}): {' / '.join(why)}")
    return r.stdout


def quarters(args, what):
    """The frames of an rgb24 read, a quarter of the size each way (every 4th pixel of every 4th row), one at a time: whole, a 95 s reel is
    4.5 GB in memory, and nothing here looks at more than this."""
    import tempfile
    out = []
    with tempfile.TemporaryFile() as err:
        p = subprocess.Popen(['ffmpeg', '-v', 'error', *args], stdout=subprocess.PIPE, stderr=err, bufsize=1 << 24)
        while len(b := p.stdout.read(W * H * 3)) == W * H * 3: out.append(np.frombuffer(b, np.uint8).reshape(H, W, 3)[::4, ::4].copy())
        if p.wait() or b:  # a part of a frame is a broken read too
            err.seek(0); why = err.read().decode('utf-8', 'replace').strip().splitlines()[-3:] or [f'exit {p.returncode}']
            sys.exit(f"legibility: ffmpeg could not read {what} ({p.returncode}): {' / '.join(why)}")
    return out


def lum(rgb):
    c = rgb.astype(np.float32) / 255
    c = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    return 0.2126 * c[..., 0] + 0.7152 * c[..., 1] + 0.0722 * c[..., 2]


def ratio(a, b):
    hi, lo = max(a, b), min(a, b)
    return (hi + 0.05) / (lo + 0.05)


def dilate(m, r):
    out = m.copy()
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            if dx * dx + dy * dy <= r * r: out |= np.roll(np.roll(m, dy, 0), dx, 1)
    return out


def check(alpha, frame):
    """alpha: HxW caption layer alpha (0..1), frame: HxWx3 finished frame. Contrast of the letters against the ring
    around them, or None when there's no text or the layer is a full-frame card. Measured at quarter size."""
    a = alpha if alpha.shape[0] == H // 4 else alpha[::4, ::4]; f = frame if frame.shape[0] == H // 4 else frame[::4, ::4]
    if (a > 0.9).mean() > 0.15: return None  # a type card (or a glitch frame's bars): not text on the picture
    core = a > 0.9
    if core.sum() < 30: return None
    ring = dilate(core, 4) & ~dilate(core, 1)
    if ring.sum() < 30: return None
    L = lum(f)
    whole = p20(float(np.median(L[core])), L[ring])
    # a bright patch under part of the words (a campfire in a cutaway): read the letters in small squares. When three or
    # more are under PATCH the moment is as bad as the third worst, however dark the picture is under the rest.
    S, rs = 24, []
    for y in range(0, a.shape[0], S):
        for x in range(0, a.shape[1], S):
            c, r = core[y:y + S, x:x + S], ring[y:y + S, x:x + S]
            if c.sum() >= 15 and r.sum() >= 15:
                p = L[y:y + S, x:x + S]
                rs.append(p20(float(np.median(p[c])), p[r]))
    rs.sort()
    return min(whole, rs[2]) if len(rs) > 2 and rs[2] < PATCH else whole


def each(f, n):
    """[f(0) ... f(n - 1)]: every frame is read on its own, so they are shared out over the processor's cores. Where a process can
    be copied as it stands (Linux, the cloud machine) each core gets its own; elsewhere threads, which share one interpreter."""
    cores = len(os.sched_getaffinity(0)) if hasattr(os, 'sched_getaffinity') else os.cpu_count() or 2
    if sys.platform != 'linux':
        from concurrent.futures import ThreadPoolExecutor
        with ThreadPoolExecutor(max(1, min(16, cores // 2))) as pool: return list(pool.map(f, range(n)))
    import multiprocessing as mp
    global _F
    _F = f
    with mp.get_context('fork').Pool(max(1, cores - 1)) as pool: return pool.map(_one, range(n), chunksize=4)


def _one(k): return _F(k)


def selftest():
    a = np.zeros((H, W), np.float32); a[900:1000, 400:700] = 1  # a block of "text"
    f = np.full((H, W, 3), 230, np.uint8); f[900:1000, 400:700] = 255  # white text on a near-white wall: unreadable
    r = check(a, f); assert r is not None and r < 1.5, r
    f[880:1020, 380:720] = 20; f[900:1000, 400:700] = 255  # the same text with a dark glow round it: readable
    r = check(a, f); assert r > 7, r
    a[:] = 0; f[:] = 10; f[700:1200, :450] = 250  # white letters on a dark picture, a fire under a part of them
    for x in range(100, 1000, 60): a[900:1000, x:x + 30] = 1; f[900:1000, x:x + 30] = 255
    r = check(a, f); assert r < PATCH, r
    assert check(np.ones((H, W), np.float32), f) is None  # a card
    a[:] = 0; f[:] = 0; a[900:1000, 400:700] = 1; f[900:1000, 400:700] = 255  # white letters, and white in 3 of every 10 columns round them:
    f[860:1040, 360:740][:, np.arange(380) % 10 < 3] = 255; f[900:1000, 400:700] = 255  # the average ring is dark, the 20th percentile is not
    r = check(a, f); assert r < 3, r


def main():
    selftest()
    build, reel = sys.argv[1], sys.argv[2]
    lim = float(sys.argv[sys.argv.index('--min') + 1]) if '--min' in sys.argv else 3.0
    every = int(sys.argv[sys.argv.index('--every') + 1]) if '--every' in sys.argv else 3
    ovl = os.path.join(build, 'ovl')
    n = len([x for x in os.listdir(ovl) if x.endswith('.png')])
    # words behind the person are on the title layer, ovlt/ (a title's key word, captions behind you), and the person mask
    # hides whatever overlaps the head: both layers are measured, only the visible part of the letters
    under = os.path.join(build, 'ovlt')
    under = under if os.path.isdir(under) else None
    masks = None
    if under:
        try: cut = json.load(open(os.path.join(build, 'cut.json'), encoding='utf-8'))
        except (OSError, ValueError): cut = {}
        mf = cut.get('mask') if isinstance(cut.get('mask'), str) else (cut.get('mask') or {}).get('file') if isinstance(cut.get('mask'), dict) else None
        mf = os.path.join(build, mf) if mf else None
        if mf and os.path.exists(mf):  # a quarter of the size, as check() measures
            mraw = ffmpeg(['-i', mf, '-vf', f'fps=24,scale={W // 4}:{H // 4},format=gray', '-f', 'rawvideo', '-'], 'the person mask ' + mf)
            masks = np.frombuffer(mraw, np.uint8).reshape(-1, H // 4, W // 4)
    total = -(-n // every)
    spans = [tuple(map(float, s.split('-'))) for s in sys.argv[sys.argv.index('--in') + 1].split(',')] if '--in' in sys.argv else None
    at = [k * every for k in range(total) if spans is None or any(a <= k * every / 24 <= b for a, b in spans)]  # the frames that are read
    runs = []
    for i in at if spans else []:
        if runs and i == runs[-1][1] + every: runs[-1][1] = i
        else: runs.append([i, i])
    pick = f'not(mod(n\\,{every}))' + (f"*({'+'.join(f'between(n{chr(92)},{a}{chr(92)},{b})' for a, b in runs) or 0})" if spans else '')
    frames = quarters(['-i', reel, '-vf', f'fps=24:start_time=0,select={pick},scale={W}:{H}', '-fps_mode', 'vfr', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], 'the reel ' + reel)
    # the glitch hits on a cut (cut.json "hits", captions.js "glitchAt") scramble the picture on purpose: skip them
    hits = []
    try: hits += [float(h[0]) for h in json.load(open(os.path.join(build, 'cut.json'), encoding='utf-8')).get('hits', [])]
    except (OSError, ValueError): pass
    try: hits += [float(h) for h in json.loads(re.search(r'=\s*(\{.*\})\s*;?\s*$', open(os.path.join(build, 'captions.js'), encoding='utf-8').read(), re.S).group(1)).get('glitchAt', [])]
    except (OSError, ValueError, AttributeError): pass
    # graphics (ordinal stickers, app labels, screen cards: modes 9 to 11) bring their own backing, and their opaque
    # tiles and cards would be read as giant letters: skip the moments they are up
    gfx = []
    try: gfx = [(float(f['start']), float(f['end'])) for f in json.loads(re.search(r'=\s*(\{.*\})\s*;?\s*$', open(os.path.join(build, 'captions.js'), encoding='utf-8').read(), re.S).group(1)).get('flips', []) if f and 9 <= int(f.get('mode', 0)) <= 11]
    except (OSError, ValueError, AttributeError, KeyError, TypeError): pass
    def worst(k):  # the best of the three reads of frame at[k], or None when it is not read
        i, fr = at[k], frames[k]
        if any(-0.08 <= i / 24 - h <= 0.3 for h in hits): return None
        if any(a - 0.05 <= i / 24 <= b + 0.05 for a, b in gfx): return None
        # the caption layer can land a frame early or late on the picture at a cut: take the best of the three
        def alpha(j):
            read = lambda d: np.asarray(Image.open(os.path.join(d, f'{j:04d}.png')).convert('RGBA'))[::4, ::4, 3].astype(np.float32) / 255
            a = read(ovl)
            if under and os.path.exists(os.path.join(under, f'{j:04d}.png')):
                u = read(under)
                if masks is not None and j < len(masks): u = u * (1 - masks[j].astype(np.float32) / 255)
                a = np.maximum(a, u)
            return a
        rs = [check(alpha(j), fr) for j in (i - 1, i, i + 1) if 0 <= j < n]
        return None if any(x is None for x in rs) else max(rs)  # a card or a glitch on one of them: not a fair read
    got = each(worst, min(len(frames), len(at)))
    seen = sum(r is not None for r in got)
    bad = [(at[k] / 24, r) for k, r in enumerate(got) if r is not None and r < lim]
    # group the bad moments into spans
    spans = []
    for t, r in bad:
        if spans and t - spans[-1][1] <= every / 24 + 0.01: spans[-1][1] = t; spans[-1][2] = min(spans[-1][2], r)
        else: spans.append([t, t, r])
    print(f'legibility: {seen} caption frames checked, {len(bad)} under {lim}:1')
    for a, b, r in spans: print(f'  {a:6.2f}-{b:6.2f} s  worst {r:.2f}:1')
    # The overlay measures the face's lowercase x after the final layout transform.
    # Older builds have no word report and can still be checked for contrast.
    try:
        with open(os.path.join(build, 'textflags.json'), encoding='utf-8') as fh:
            small = [f for f in json.load(fh)['flags'] if f.get('check') == 'too small']
    except FileNotFoundError:
        small = []
    for f in small:
        print(f"  {f['at']:6.2f}-{f['end']:6.2f} s  {f['what']}")
    if '--json' in sys.argv:
        with open(sys.argv[sys.argv.index('--json') + 1], 'w', encoding='utf-8') as fh:
            json.dump({'undersized': small, 'checked': seen, 'under': len(bad), 'min': lim, 'spans': [[round(x, 2), round(y, 2), round(r, 2)] for x, y, r in spans]}, fh)
    sys.exit(1 if spans or small else 0)


if __name__ == '__main__':
    main()
