# matte_src.py: the person matte for the spoken effects from the job's own cutout (kit/mask.py, the video or best quality
# on the cloud GPU) in place of the selfie segmenter, for the frames where that can be trusted. prep.py calls take().
# In:  the reel the effects draw on, the job's build folder (base.mp4 with base.sig, cut.json), the plan's effect windows
# Out: {reel frame: matte at W x H, uint8} and notes; every frame not in it keeps the selfie matte (no cloud, a base older
#      than the cut, a retimed segment, a frame inside a drawn transition or just after a shake, a frame whose picture or
#      person does not match the base, and one frame each side of a miss, any failure)
import json, os, shutil, subprocess, sys, tempfile
import numpy as np, cv2

KIT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
FPS, OW, OH = 24, 1080, 1920   # kit/mask.py's size
CLOUD_MODELS = ('video', 'best', 'birefnet-portrait')
RETIME_KEYS = ('speed', 'retimed')   # cut.json per segment (kit/retime.py): the reel then runs on another clock
HIT_AFTER = 0.4   # seconds a shake or glitch hit moves the reel and not the base (kit/assemble.cjs shake)


def model_of(cut, cloud=False):
    """The quality the job named; nothing named is kit/mask.py's own default: best on the cloud GPU (take 2 v6, 12-13), else none."""
    m = cut.get('mask') if isinstance(cut.get('mask'), dict) else {}
    return str(cut.get('maskModel') or m.get('model') or os.environ.get('MASK_MODEL') or ('best' if cloud else '')).lower()


def windows(plan, n):
    """The plan's effect windows as inclusive reel frame ranges, merged."""
    w = sorted((max(0, int(float(x['start']) * FPS)), min(n - 1, int(float(x['end']) * FPS) + 1)) for x in plan.get('effects') or [] if 'start' in x and 'end' in x)
    out = []
    for a, b in w:
        if a > b: continue
        if out and a <= out[-1][1] + 1: out[-1] = (out[-1][0], max(out[-1][1], b))
        else: out.append((a, b))
    return out


def frames_to_take(cut, ids, n_reel, n_base, wins, hits=()):
    """-> (the reel frames the cutout may stand in for, a note or None). Reel frame k is base frame k only where
    frame-ids names it (null: inside a drawn transition, which the cutout never saw), and never just after a hit."""
    if any(k in s for s in cut.get('segs') or [] for k in RETIME_KEYS):
        return [], 'a segment is retimed ("speed"), and the reel no longer runs on the base clock'
    if n_reel != n_base or len(ids) < n_reel:
        return [], f'the reel has {n_reel} frames, the base {n_base} and the frame ids {len(ids)}'
    hit = set(k for h in hits for k in range(int(float(h[0]) * FPS), int((float(h[0]) + HIT_AFTER) * FPS) + 1))   # the look's hits (kit/look.cjs)
    return [k for a, b in wins for k in range(a, b + 1) if ids[k] is not None and k not in hit], None


def same_picture(base, reel, matte=None):
    """Base and reel frame (BGR, 1080x1920) show the same picture: small and grey above the caption band, by median (titles
    over a part do not count); and, given the cutout, the person's own box above the caption band matches closely too,
    which a frame or two of offset on a still room does not. A level the whole picture moves by is no difference: the effects
    pass's reel (build/spoken-fx/fx-vN.mp4) sits 3.5 below the base on every pixel (take 2 v7, 12-13), so each difference is
    taken from its own median first."""
    g = lambda f, w, h: cv2.cvtColor(cv2.resize(f, (w, h), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY).astype(np.float32)
    level = lambda d: np.abs(d - np.median(d))
    if float(np.median(level(g(base, 54, 96) - g(reel, 54, 96))[10:60])) > 10:
        return False
    if matte is None:
        return True
    m = cv2.resize(matte, (270, 480), interpolation=cv2.INTER_AREA)[:300] > 127   # above the caption band (lower 3/8)
    if m.sum() < 200:
        return True   # no person above the band to compare
    d = level((g(base, 270, 480) - g(reel, 270, 480))[:300][m])
    return float(np.percentile(d, 90)) <= 4   # measured 12-12: the same frame re-encoded 1.0 at most; a frame off 2-6 still, 8-21 moving


def current(build, cut):
    """-> (the base's signature now, the frame ids now, the shake and glitch hits): kit/placing.cjs as kit/reel.cjs baseSig and
    frame-ids.json, the hits from kit/look.cjs (its open function) as kit/assemble.cjs reads them."""
    js = ("const PL=require(process.argv[1]),fs=require('fs'),c=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));"
          "process.stdout.write(JSON.stringify([PL.pictureSig(c,process.argv[3]),PL.frameIds(c,process.argv[3]),require(process.argv[4]).open(process.argv[3]).look.hits||[]]))")
    r = subprocess.run(['node', '-e', js, os.path.join(KIT, 'placing.cjs'), os.path.join(build, 'cut.json'), build, os.path.join(KIT, 'look.cjs')], capture_output=True, text=True, check=True, timeout=120)
    return json.loads(r.stdout)


def count(src):
    return int(subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-count_packets', '-show_entries', 'stream=nb_read_packets', '-of', 'csv=p=0', src],
                              capture_output=True, text=True, check=True).stdout.strip().split(',')[0] or 0)


def frames(src, fmt, w, h):
    """One frame at a time from a video (fmt 'bgr24' or 'gray'), as numpy arrays; None at the end."""
    p = subprocess.Popen(['ffmpeg', '-v', 'error', '-i', src, '-vf', f'scale={w}:{h}', '-f', 'rawvideo', '-pix_fmt', fmt, '-'], stdout=subprocess.PIPE)
    c = 3 if fmt == 'bgr24' else 1
    def nxt():
        b = p.stdout.read(w * h * c)
        return np.frombuffer(b, np.uint8).reshape((h, w, c) if c == 3 else (h, w)) if len(b) == w * h * c else None
    nxt.stop = lambda: (p.stdout.close(), p.kill() if p.poll() is None else None)
    return nxt


def take(reel, build, plan, W, H):
    cut = json.load(open(os.path.join(build, 'cut.json'), encoding='utf-8'))
    sys.path.insert(0, KIT)
    from cloud import cloud_env
    cloud = cloud_env.provider()
    model = model_of(cut, bool(cloud))
    if model not in CLOUD_MODELS:
        return {}, [f'the job\'s cutout is "{model or "default"}", not video or best']
    if any(k in s for s in cut.get('segs') or [] for k in RETIME_KEYS):
        return {}, ['a segment is retimed ("speed"), and the reel no longer runs on the base clock']
    base, sigf = os.path.join(build, 'base.mp4'), os.path.join(build, 'base.sig')
    if not (os.path.exists(base) and os.path.exists(sigf)):
        return {}, ['no base.mp4 with its base.sig in the build']
    sig, ids, hits = current(build, cut)
    if open(sigf, encoding='utf-8').read() != sig:
        return {}, ['base.mp4 is from an older cut than cut.json (base.sig differs)']
    if not cloud:
        return {}, ['no cloud GPU (STUDIO_CLOUD=modal)']
    n = count(reel)
    want, why = frames_to_take(cut, ids, n, count(base), windows(plan, n), hits)
    if why or not want:
        return {}, [why or 'no frame of the effect windows can take the cutout']
    tmp = tempfile.mkdtemp(prefix='fx-matte-')
    try:
        idf, out = os.path.join(tmp, 'frame-ids.json'), os.path.join(tmp, 'person.mkv')
        json.dump(ids, open(idf, 'w', encoding='utf-8'))
        spans = ','.join(f'{a / FPS:.3f}-{(b + 1) / FPS:.3f}' for a, b in windows(plan, n))
        subprocess.run([sys.executable, os.path.join(KIT, 'mask.py'), base, out, '--ids', idf, '--windows', spans, '--model', model, '--cache', os.path.join(build, 'maskcache')],
                       cwd=build, check=True, timeout=3600, env={**os.environ, 'MASK_KEEP_DONE': '1'})
        return check(reel, base, out, set(want), W, H)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def check(reel, base, person, want, W, H):
    """Every wanted frame: the cutout, the base and the reel side by side, one frame at a time. A frame whose picture or
    person does not match is dropped with one frame each side of it."""
    fm, fb, fr = frames(person, 'gray', OW, OH), frames(base, 'bgr24', OW, OH), frames(reel, 'bgr24', OW, OH)
    good, bad = {}, set()
    try:
        for k in range(max(want) + 1):
            m, b, r = fm(), fb(), fr()
            if m is None or b is None or r is None: break
            if k not in want: continue
            if same_picture(b, r, m): good[k] = cv2.resize(m, (W, H), interpolation=cv2.INTER_AREA)
            else: bad.add(k)
    finally:
        for f in (fm, fb, fr): f.stop()
    for k in bad:
        good.pop(k - 1, None); good.pop(k + 1, None)
    notes = [f'{len(bad)} frame{"" if len(bad) == 1 else "s"} where the reel does not show the base picture or person (first at {min(bad) / FPS:.2f} s), with a frame each side, keep the selfie matte'] if bad else []
    return good, notes
