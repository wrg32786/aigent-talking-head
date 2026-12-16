# The person cut-out on the picture after the effects. An effect that zooms, slides or freezes the presenter moves the head; the cut-out was made before it, so
# each of its frames is carried along by the very matrix the effect used. No model runs: the edge is the one kit/mask.py made, at the new place.
#   python kit/fx_mask.py moves.json [--check base.mp4 base-fx.mp4 mask.mkv] in.mkv=out.mkv ...
# In:  moves.json from effects/fx_runner.py --moves; gray masks or a BGRA person layer; for --check the picture before and after the effects and the mask
# Out: each out.mkv, as many frames as its input; the last line printed is JSON: {"moved", "frames", "off"}. off: the frames on which the picture does not
#      lie where the matrix puts it, so nobody trusts a cut-out that slipped
import json, subprocess, sys
import cv2, numpy as np

OFF_PX = 3        # a mask edge this far off shows as a seam in a letter
CHECKS = 24       # frames looked at, spread over the ones that moved


def size_of(f):
    s = json.loads(subprocess.check_output(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,r_frame_rate,pix_fmt', '-of', 'json', f]))['streams'][0]
    return s['width'], s['height'], s['r_frame_rate'], s['pix_fmt']


def frames(f, pix, ch, size=None, pick=None):
    w, h = size or size_of(f)[:2]
    vf = ([f"select='{'+'.join(f'eq(n,{n})' for n in pick)}'"] if pick else []) + ([f'scale={w}:{h}'] if size else [])
    p = subprocess.Popen(['ffmpeg', '-v', 'error', '-i', f, *(['-vf', ','.join(vf), '-fps_mode', 'passthrough'] if vf else []), '-f', 'rawvideo', '-pix_fmt', pix, '-'], stdout=subprocess.PIPE)
    n = w * h * ch
    while True:
        b = p.stdout.read(n)
        if len(b) < n: break
        yield np.frombuffer(b, np.uint8).reshape((h, w, ch) if ch > 1 else (h, w))
    p.stdout.close(); p.wait()


def matrix(row, w, h, W, H):
    """The 2x3 matrix of a move for a picture of another size than the effects pass drew."""
    S = np.diag([w / W, h / H, 1.0]); M = np.vstack([np.float64(row[1:]).reshape(2, 3), [0, 0, 1]])
    return (S @ M @ np.linalg.inv(S))[:2]


def carry(src, out, mv):
    w, h, fps, pix = size_of(src); color = pix not in ('gray', 'gray8'); fmt, ch = ('bgra', 4) if color else ('gray', 1)
    rows = {int(k): v for k, v in mv['frames'].items()}; keep, held = {v[0] for k, v in rows.items() if v[0] != k}, {}
    enc = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', fmt, '-s', f'{w}x{h}', '-r', fps, '-i', '-', '-c:v', 'ffv1', '-pix_fmt', pix, out], stdin=subprocess.PIPE)
    n = moved = 0
    for i, m in enumerate(frames(src, fmt, ch)):
        if i in keep: held[i] = m.copy()
        r = rows.get(i)
        if r:
            a = held.get(r[0], m)
            if color:   # colours under a clear edge must not darken it: carried multiplied by their alpha
                f = a.astype(np.float32); al = f[..., 3:] / 255; f[..., :3] *= al; f = cv2.warpAffine(f, matrix(r, w, h, mv['w'], mv['h']), (w, h), flags=cv2.INTER_LINEAR)
                f[..., :3] /= np.maximum(f[..., 3:] / 255, 1e-4); m = np.clip(f + 0.5, 0, 255).astype(np.uint8)
            else: m = cv2.warpAffine(a, matrix(r, w, h, mv['w'], mv['h']), (w, h), flags=cv2.INTER_LINEAR)
            moved += 1
        enc.stdin.write(m.tobytes()); n += 1
    enc.stdin.close()
    if enc.wait(): raise SystemExit(f'could not write {out}')
    return n, moved


def check(mv, base, after, mask, W=540, H=960):
    """On some of the frames that moved: the person of the picture before, carried by the matrix, against the picture after. How far one lies from the other
    (phase correlation of their edges) is how far the cut-out is off. Returns [[frame, pixels at 1080 wide], ...] for the ones that are off."""
    rows = {int(k): v for k, v in mv['frames'].items()}; ks = sorted(rows)
    ks = [ks[round(j * (len(ks) - 1) / (min(CHECKS, len(ks)) - 1 or 1))] for j in range(min(CHECKS, len(ks)))]; ks = sorted(set(ks)); srcs = sorted({rows[k][0] for k in ks})
    A = dict(zip(srcs, frames(base, 'gray', 1, (W, H), srcs))); P = dict(zip(srcs, frames(mask, 'gray', 1, (W, H), srcs))); B = dict(zip(ks, frames(after, 'gray', 1, (W, H), ks)))
    edge = lambda im: cv2.magnitude(cv2.Sobel(im, cv2.CV_32F, 1, 0), cv2.Sobel(im, cv2.CV_32F, 0, 1)); off = []
    for k in ks:
        s = rows[k][0]
        if s not in A or s not in P or k not in B: continue
        M = matrix(rows[k], W, H, mv['w'], mv['h']); put = lambda im: cv2.warpAffine(im, M, (W, H), flags=cv2.INTER_LINEAR)
        m = cv2.erode(put(P[s]), np.ones((9, 9), np.uint8)).astype(np.float32) / 255
        if m.mean() < 0.02: continue   # nobody there
        a, b = (cv2.GaussianBlur(x.astype(np.float32), (0, 0), 1.2) for x in (put(A[s]), B[k]))
        (dx, dy), sure = cv2.phaseCorrelate(np.log1p(edge(a)) * m, np.log1p(edge(b)) * m)
        d = float(np.hypot(dx, dy)) * 1080 / W
        if sure > 0.05 and d > OFF_PX: off.append([k, round(d, 1)])
    return off


if __name__ == '__main__':
    a = sys.argv[1:]; mv = json.load(open(a.pop(0), encoding='utf-8')); chk = None
    if a and a[0] == '--check': chk = a[1:4]; a = a[4:]
    n = moved = 0
    for pair in a: n, moved = carry(*pair.split('=', 1), mv)
    print(json.dumps({'moved': moved, 'frames': n, 'off': check(mv, *chk) if chk and mv['frames'] else []}))
