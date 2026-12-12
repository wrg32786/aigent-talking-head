# matte_src.py: the person matte for the spoken effects from the job's own cutout (kit/mask.py, the video or best quality
# on the cloud GPU) in place of the selfie segmenter, for the frames where that can be trusted. prep.py calls take().
# In:  the reel the effects draw on, the job's build folder (base.mp4, cut.json, frame-ids.json), the plan's effect windows
# Out: {reel frame: matte at W x H, uint8} and notes; every frame not in it keeps the selfie matte (no cloud, a segment with
#      "speed", a frame inside a drawn transition, a window whose picture does not match the base, any failure)
import json, os, shutil, subprocess, sys, tempfile
import numpy as np, cv2

KIT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
FPS = 24
CLOUD_MODELS = ('video', 'best', 'birefnet-portrait')


def model_of(cut):
    m = cut.get('mask') if isinstance(cut.get('mask'), dict) else {}
    return str(cut.get('maskModel') or m.get('model') or os.environ.get('MASK_MODEL') or '').lower()


def windows(plan, n):
    """The plan's effect windows as inclusive reel frame ranges, merged."""
    w = sorted((max(0, int(float(x['start']) * FPS)), min(n - 1, int(float(x['end']) * FPS) + 1)) for x in plan.get('effects') or [] if 'start' in x and 'end' in x)
    out = []
    for a, b in w:
        if a > b: continue
        if out and a <= out[-1][1] + 1: out[-1] = (out[-1][0], max(out[-1][1], b))
        else: out.append((a, b))
    return out


def frames_to_take(cut, ids, n_reel, n_base, wins):
    """-> (the reel frames the cutout may stand in for, a note or None). Reel frame k is base frame k only where
    frame-ids.json names it (null is a frame inside a drawn transition, which the cutout never saw)."""
    if any(s.get('speed') not in (None, 1, 1.0) for s in cut.get('segs') or []):
        return [], 'a segment has "speed", and the reel no longer runs on the base clock'
    if n_reel != n_base or len(ids) < n_reel:
        return [], f'the reel has {n_reel} frames, the base {n_base} and frame-ids.json {len(ids)}'
    return [k for a, b in wins for k in range(a, b + 1) if ids[k] is not None], None


def same_picture(base, reel):
    """Base frame and reel frame (BGR) show the same picture: small and grey, the band above the lower third (where the
    captions sit) compared, the median difference small enough that titles over a part of it do not count."""
    g = lambda f: cv2.cvtColor(cv2.resize(f, (54, 96), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY).astype(np.int16)[10:60]
    return float(np.median(np.abs(g(base) - g(reel)))) <= 10


def frame_at(src, k):
    cap = cv2.VideoCapture(src); cap.set(cv2.CAP_PROP_POS_FRAMES, k); ok, f = cap.read(); cap.release()
    return f if ok else None


def count(src):
    return int(subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-count_packets', '-show_entries', 'stream=nb_read_packets', '-of', 'csv=p=0', src],
                              capture_output=True, text=True, check=True).stdout.strip().split(',')[0] or 0)


def take(reel, build, plan, W, H):
    cut = json.load(open(os.path.join(build, 'cut.json'), encoding='utf-8'))
    model = model_of(cut)
    if model not in CLOUD_MODELS:
        return {}, [f'the job\'s cutout is "{model or "default"}", not video or best']
    sys.path.insert(0, KIT)
    from cloud import cloud_env
    if not cloud_env.provider():
        return {}, ['no cloud GPU (STUDIO_CLOUD=modal)']
    base, idf = os.path.join(build, 'base.mp4'), os.path.join(build, 'frame-ids.json')
    if not (os.path.exists(base) and os.path.exists(idf)):
        return {}, ['no base.mp4 or frame-ids.json in the build']
    ids, n = json.load(open(idf, encoding='utf-8')), count(reel)
    want, why = frames_to_take(cut, ids, n, count(base), windows(plan, n))
    if why:
        return {}, [why]
    notes, keep = [], set()
    for a, b in windows(plan, n):   # one or two frames of each window must show the same picture in both
        ks = [k for k in want if a <= k <= b]
        if not ks: continue
        probe = sorted({ks[0], ks[len(ks) // 2]})
        if all((lambda x, y: x is not None and y is not None and same_picture(x, y))(frame_at(base, k), frame_at(reel, k)) for k in probe): keep.update(ks)
        else: notes.append(f'{a / FPS:.2f}-{b / FPS:.2f} s: the reel does not show the base picture there')
    if not keep:
        return {}, notes
    tmp = tempfile.mkdtemp(prefix='fx-matte-'); out = os.path.join(tmp, 'person.mkv')
    try:
        return read(base, out, idf, plan, n, model, build, keep, W, H), notes
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def read(base, out, idf, plan, n, model, build, keep, W, H):
    """kit/mask.py over the windows, then the frames kept, one at a time at W x H."""
    spans = ','.join(f'{a / FPS:.3f}-{(b + 1) / FPS:.3f}' for a, b in windows(plan, n))
    subprocess.run([sys.executable, os.path.join(KIT, 'mask.py'), base, out, '--ids', idf, '--windows', spans, '--model', model, '--cache', os.path.join(build, 'maskcache')],
                   cwd=build, check=True, timeout=3600)
    got, dec = {}, subprocess.Popen(['ffmpeg', '-v', 'error', '-i', out, '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], stdout=subprocess.PIPE)
    size, k = 1080 * 1920, 0   # mask.py writes 1080x1920 (kit/mask.py OW, OH); one frame at a time
    while True:
        buf = dec.stdout.read(size)
        if len(buf) < size: break
        if k in keep: got[k] = cv2.resize(np.frombuffer(buf, np.uint8).reshape(1920, 1080), (W, H), interpolation=cv2.INTER_AREA)
        k += 1
    dec.wait()
    return got
