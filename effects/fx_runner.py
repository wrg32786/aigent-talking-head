#!/usr/bin/env python3
"""Run the vendored claude-video-effects fx.py with a few small, named patches applied in memory.

Same CLI as upstream fx.py (python fx_runner.py --plan plan.json in.mp4 out.mp4 [--still 1.2,3.4] / --list).
The vendored file stays upstream's apart from the identity scrub in effects/update.mjs, so `npm run effects:update` stays a clean copy. Patches only
stop upstream demo identity from leaking into a teammate's reel; each one has to match upstream exactly, and
`npm run effects:check` fails loudly if an update breaks one. Fonts and models still load from the vendor folder.
"""
import json, math, os, re, sys

VENDOR = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'vendor', 'claude-video-effects', 'scripts', 'fx.py')

PATCHES = [
    # the effects picture is encoded with the BT.709 matrix and tagged so: from raw RGB it was converted with the default
    # (BT.601) matrix and left untagged, and the reel's Modal chunks then joined untagged and tagged pieces (take 2, 12-12)
    ("""'-i', src, '-map', '0:v', '-map', '1:a:0?', '-c:v', 'libx264', '-crf', '17', '-preset', 'medium', '-pix_fmt', 'yuv420p',""",
     """'-i', src, '-map', '0:v', '-map', '1:a:0?', '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=range=tv:colorspace=bt709:color_primaries=bt709:color_trc=bt709', '-c:v', 'libx264', '-crf', '17', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',"""),
    # the picture is read with exact rounding: the default scaler lost about one luma level from YUV to RGB, so every effects pass
    # darkened its reel (take 2 v7, row 6386e5e6); the tags above go on the frames (setparams), which ffmpeg 8 encodes from
    ("""f'fps={fr},scale={W}:{H}:flags=bicubic,format=rgb24'""",
     """f'fps={fr},scale={W}:{H}:flags=bicubic+accurate_rnd+full_chroma_int,format=rgb24'"""),
    # spotlight: the room goes dark by a colour alpha in the cut-out's soft edge, so the wall there stays dark and the person's own edge
    # stays lit (take 1 row 1ebb251f c: a pale ring round him; light_matte)
    ("""    f = bright * (1 - c.m) + c.m * (1 + 0.04 * k)""",
     """    m = _light_matte(c) if k > 0 else c.m
    f = bright * (1 - m) + m * (1 + 0.04 * k)"""),
    # the cloud cut-out mattes every frame the tracking pass will use in one parallel batch first (Tracker.prefetch, matte_tracker)
    ("""trk = Tracker(aw, ah); masks, faces, thumbs = {}, [], []""",
     """trk = Tracker(aw, ah); getattr(trk, 'prefetch', lambda *a: None)(src, aw, ah, fr, fps, inwin, max((f.end for f in fxs), default=0) + 0.5); masks, faces, thumbs = {}, [], []"""),
    # only the stretches that have effects are read, drawn and encoded; the rest of the picture is copied (effects/fx_windows.py)
    ("""def read_frames(path, W, H, fr):""", """def read_frames(path, W, H, fr, at=(), n=0):"""),
    ("""    p = subprocess.Popen(['ffmpeg', '-v', 'error', '-i', path, '-vf', f'fps=""", """    p = subprocess.Popen(['ffmpeg', '-v', 'error', *at, '-i', path, *(['-frames:v', str(n)] if n else []), '-vf', f'fps="""),
    ("""    fxs = [Fx(d, fps) for d in plan]""", """    fxs = [Fx(d, fps) for d in plan]; _win = _windows(a, plan, src, dst, (W, H) == (sw, sh))"""),
    ("""    for i, fr_ in enumerate(read_frames(src, aw, ah, fr)):""",
     """    for i, fr_ in (_win.frames(read_frames, _win.spans, aw, ah, fr) if _win else enumerate(read_frames(src, aw, ah, fr))):
        if len(faces) < i: faces.extend([None] * (i - len(faces))); trk.prev = None"""),
    ("""    sm = smooth(faces, fps)""", """    if _win: faces.extend([None] * (_win.total - len(faces)))
    sm = smooth(faces, fps)"""),
    ("""    if not stills:
        enc = """, """    if not stills and not _win:
        enc = """),
    ("""    for i, frame in enumerate(read_frames(src, W, H, fr)):""", """    for i, frame in (_win.frames(read_frames, _win.pieces, W, H, fr) if _win else enumerate(read_frames(src, W, H, fr))):"""),
    ("""            enc.stdin.write(frame.tobytes())""", """            _win.write(i, frame, W, H, fr) if _win else enc.stdin.write(frame.tobytes())"""),
    ("""    if enc: enc.stdin.close(); enc.wait(); print('Done:', dst)""", """    if enc: enc.stdin.close(); enc.wait(); print('Done:', dst)
    if _win: _win.finish(); print('Done:', dst)"""),
    # name-list: draw the running list of effect names last on every frame from its first row on (see name_list below).
    # The caller names the file (--names; kit/fx.cjs and Studio pass the job's), else it is the one beside the plan
    ("""    ap.add_argument('--list', action='store_true')""",
     """    ap.add_argument('--list', action='store_true'); ap.add_argument('--names', help='name-list.json for the running list of effect names (default: beside the plan; "" for none)')"""),
    ("""    print('Pass 2: adding the effects...', flush=True)""",
     """    print('Pass 2: adding the effects...', flush=True); _nl = _name_list_load(a.names, a.plan, fxs, int(dur * fps), fps)"""),
    ("""        if act:
            c = Ctx()""",
     """        if act or (_nl and t >= _nl['rows'][0][0]):
            c = Ctx()"""),
    ("""            frame = (np.clip(c.img, 0, 1) * 255 + 0.5).astype(np.uint8)""",
     """            if _nl: _name_list_draw(c, t, act, _nl)
            frame = (np.clip(c.img, 0, 1) * 255 + 0.5).astype(np.uint8)"""),
    # headline-wall: the per-card handle was hard-coded (upstream's author, scrubbed to @yourhandle); use the plan's "handle" (blank if none)
    ("""('@yourhandle  ·  ' + meta) if meta else '@yourhandle'""",
     """('  ·  '.join(x for x in (e.o.get('handle', ''), meta) if x))"""),
    # glass-widgets: the "Edited by Claude" pill text was fixed; read "pill" (text|bold part)
    ("""pre, hi = 'Edited by ', 'Claude'""",
     """pre, hi = (e.o.get('pill', 'Edited by |Claude').split('|') + [''])[:2]"""),
    # glass-widgets: skip the pill entirely when "pill" is empty (kit/fx.cjs sends "" unless the plan opts in)
    ("""    show(shadowed(q, 14, 6, 70), W / 2, py, 7, front=True)""",
     """    if pre or hi: show(shadowed(q, 14, 6, 70), W / 2, py, 7, front=True)"""),
    ("""    place(c, shadowed(q, 14, 6, 70), W / 2, py, 0.7 + 0.3 * pop(c, 0.4), 0, al * clamp((c.lt - 0.4) / 0.1), guard=True)""",
     """    if pre or hi: place(c, shadowed(q, 14, 6, 70), W / 2, py, 0.7 + 0.3 * pop(c, 0.4), 0, al * clamp((c.lt - 0.4) / 0.1), guard=True)"""),
    # glass-widgets: the views artifact ("Top reels", "197K" and fixed bars) comes from "chart": "label::value::v1|v2|..."
    ("""def glass_widgets_v2(c, e):""",
     """def _chart(e):
    parts = (str(e.o.get('chart') or 'Stats::::7|6|5|4|3|2|1').split('::') + ['', '', ''])[:3]
    try: vals = [float(x) for x in parts[2].split('|') if x.strip()][:7]
    except ValueError: vals = []
    vals = (vals or [7, 6, 5, 4, 3, 2, 1]) + [0] * (7 - len(vals or [1] * 7))
    return parts[0], parts[1], vals


def glass_widgets_v2(c, e):"""),
    ("""di.text((16 * u, 40 * u), 'Top reels', """, """di.text((16 * u, 40 * u), _chart(e)[0], """),
    ("""di.text((16 * u, 72 * u), '197K', """, """di.text((16 * u, 72 * u), _chart(e)[1], """),
    ("""vals = [197, 140, 124, 83, 50, 40, 38]; """, """vals = _chart(e)[2]; """),
    ("""hh = (ih * 0.42) * v / 197 * q""", """hh = (ih * 0.42) * v / (max(vals) or 1) * q"""),
    ("""'artifact · views.html'""", """e.o.get('chart_tag', 'artifact · stats.html')"""),
    ("""'sfx · 25.7s'""", """e.o.get('song_sub', 'edit')"""),
    # glass-widgets: the day on the calendar takes "color". It is on the glass, and the rest of that red is under white words
    ("""'WED'), font=font('uib', 22 * u), fill=(255, 92, 82, 255)""",
     """'WED'), font=font('uib', 22 * u), fill=rgb(e.o.get('color'), (255, 92, 82)) + (255,)"""),
    # any effect: "face": 0.7 lays it out as if the tracked face were 70% as wide. The effects size and place
    # themselves from the face width, so a tight shot pushes fans, rings and lines off the frame; under 1 pulls them in.
    # any effect: "drop": 0.4 moves everything it draws behind the person down by 0.4 face widths. Upstream sets
    # behind-head words above the head; the point of them is that the head covers part of the word (Will, 2026-11-10),
    # so drop them until it does and read a check frame.
    ("""c.lt = t - f.start; EFFECTS[f.name][0](c, f)""",
     """c.lt = t - f.start; _k = float(f.o.get('face', 1)); c.drop = float(f.o.get('drop', 0)) * c.fw; c.fw *= _k; EFFECTS[f.name][0](c, f); c.fw /= _k; c.drop = 0"""),
    ("""h, w = L.shape[:2]; x, y = int(round(x)), int(round(y))""",
     """h, w = L.shape[:2]; x, y = int(round(x)), int(round(y + (getattr(c, 'drop', 0) if behind else 0)))"""),
    # pastel-word: the profile card sat at a fixed 86.5% of the height, under Instagram's own caption; "card_y" moves it
    ("""cy = H * 0.865 + (1 - ease_out((c.lt - 0.15) / 0.35)) * H * 0.2""",
     """cy = H * float(e.o.get('card_y', 0.865)) + (1 - ease_out((c.lt - 0.15) / 0.35)) * H * 0.2"""),
    # pastel-word: the face guard erased half the card (and its Follow button) when the speaker leans in; "card_guard": "off" keeps it whole
    ("""place(c, shadowed(card_, 18, 8, 90), W / 2, cy, sq, 0, al * clamp((c.lt - 0.15) / 0.12), guard=True)""",
     """place(c, shadowed(card_, 18, 8, 90), W / 2, cy, sq, 0, al * clamp((c.lt - 0.15) / 0.12), guard=str(e.o.get('card_guard', 'on')) != 'off')"""),
    # pause-point: the arrow always ended right of the face, so with the speaker right of centre the label sat over the
    # head and the arrow pointed at the wall (Will, 2026-12-10). A label left of the face ("label_x" under the face's x)
    # now mirrors the arrow: it starts on the label's near side and ends at the left of the face. The side is chosen
    # from the face as it was frozen, so the zoom never carries the arrow across mid-pause.
    ("""pts = arrow_pts(tx - c.W * 0.05, ty + c.W * 0.06, c.fx + c.fw * 0.75, c.fy - c.fw * 0.35, 0.3)""",
     """_sd = -1 if tx < e.state['f'][2] else 1; pts = arrow_pts(tx - _sd * c.W * 0.05, ty + c.W * 0.06, c.fx + _sd * c.fw * 0.75, c.fy - c.fw * 0.35, 0.3 * _sd)"""),
    # led-sign: the sign took 0.9 s to spell itself whatever its length, so on a 1 s slot the word was whole only while
    # it faded. "type": 0.4 spells it in 0.4 of that time; anything but a finite positive number keeps the 0.9 s.
    ("""sweep = clamp((c.lt - 0.15) / 0.75) * (cols + 4)""",
     """try: _ty = float(e.o.get('type', 1))
    except (TypeError, ValueError): _ty = 1.0
    _ty = _ty if 0 < _ty < math.inf else 1.0; sweep = clamp((c.lt - 0.15 * _ty) / (0.75 * _ty)) * (cols + 4)"""),
    # rabbit-hole: the person mask faded with the tunnel, so for the first 0.4 s and last 0.3 s the tunnelled copies
    # ghosted across the speaker's face. Keep the speaker fully in front; the tunnel still fades in and out behind.
    ("""m = c.m[..., None] * k  # you stay in front while the room tunnels behind you""",
     """m = c.m[..., None]  # you stay in front while the room tunnels behind you"""),
    # the person is tracked and cut out at 540 px wide; FX_TRACK_W raises it so a sharper matte (FX_MATTE) keeps its edge
    ("""aw = 540 if sw <= sh else int(round(540 * sw / sh / 2)) * 2;""",
     """_tw = int(os.environ.get('FX_TRACK_W', 540)); aw = _tw if sw <= sh else int(round(_tw * sw / sh / 2)) * 2;"""),
    # comment-box: the commenter's avatar letter was the upstream author's initial; take it from the plan's handle
    ("""'V', font=font('uib', sz * 0.5)""",
     """next((ch for ch in str(e.o.get('handle', '')) if ch.isalnum()), '').upper(), font=font('uib', sz * 0.5)"""),
    # pastel-word: the handle line's default carried its own separator, so a
    # filled handle ran into the role ("@showcasecreator"); add the separator when there is a role to follow
    ("""h1 = e.o.get('handle', '@yourhandle  ·  ')""",
     """h1 = e.o.get('handle', ''); h1 += '  ·  ' if h1 and e.o.get('role', 'creator') and not h1.rstrip().endswith('·') else ''"""),
    # the reel's cut-out goes where the camera takes the presenter (--moves, kit/fx-mask.cjs): each zoom, slide, shake and frozen frame is written
    # down, so words behind them are cut where the head is on the final picture, not where it was before the effect
    ("""    c.fx, c.fy, c.fw = (c.fx - x0) * zoom, (c.fy - y0) * zoom, c.fw * zoom""",
     """    c.fx, c.fy, c.fw = (c.fx - x0) * zoom, (c.fy - y0) * zoom, c.fw * zoom; _moved(c, M)"""),
    ("""flags=cv2.INTER_LINEAR); c.fy += dy""", """flags=cv2.INTER_LINEAR); c.fy += dy; _moved(c, M)"""),
    ("""        c.img = cv2.warpAffine(c.img, M, (c.W, c.H), borderMode=cv2.BORDER_REFLECT)""",
     """        c.img = cv2.warpAffine(c.img, M, (c.W, c.H), borderMode=cv2.BORDER_REFLECT); _moved(c, M)"""),
    ("""    img, m, c.fx, c.fy, c.fw = e.state['f']; c.img, c.m = img.copy(), m""",
     """    img, m, c.fx, c.fy, c.fw = e.state['f']; c.img, c.m = img.copy(), m; c.mv = e.state.setdefault('mv', _move_of(c))"""),
    ("""    a = ap.parse_args()
    if a.list:""",
     """    ap.add_argument('--moves', help='write how each frame moved the presenter to this file (kit/fx-mask.cjs)'); _mv = {}
    a = ap.parse_args()
    if a.list:"""),
    ("""frame = (np.clip(c.img, 0, 1) * 255 + 0.5).astype(np.uint8)""",
     """if hasattr(c, 'mv'): _mv[i] = c.mv
            frame = (np.clip(c.img, 0, 1) * 255 + 0.5).astype(np.uint8)"""),
    ("""    if enc: enc.stdin.close(); enc.wait(); print('Done:', dst)""",
     """    if enc: enc.stdin.close(); enc.wait(); print('Done:', dst)
    if a.moves and not stills: _moves_write(a.moves, _mv, W, H)"""),
]


def moves(g):
    """How the presenter is carried on each frame: c.mv is (the frame the picture is from, a 3x3 matrix from that frame to this one).
    The moves file: {"w", "h", "frames": {"<frame>": [from frame, a, b, tx, c, d, ty]}}, only the frames that moved."""
    np = g['np']
    of = lambda c: getattr(c, 'mv', None) or (int(round(c.t * c.fps)), np.eye(3))

    def moved(c, M):
        src, A = of(c); c.mv = (src, np.vstack([M, [0, 0, 1]]).astype(np.float64) @ A)

    def write(file, mv, W, H):
        rows = {str(i): [int(s), *(round(float(x), 6) for x in A[:2].ravel())] for i, (s, A) in sorted(mv.items()) if s != i or not np.allclose(A, np.eye(3), atol=1e-6)}
        with open(file, 'w', encoding='utf-8') as f: json.dump({'w': W, 'h': H, 'frames': rows}, f)
    return of, moved, write


def cloud_provider():
    """The cloud backend kit/mask.py uses for the titles (kit/cloud/cloud_env.py: STUDIO_CLOUD=modal and set up,
    kit/cloud/README.md), or None when it is off or cannot load here."""
    kit = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'kit')
    for p in (kit, os.path.join(kit, 'cloud')):
        if p not in sys.path: sys.path.insert(0, p)
    try:
        import cloud_env
        return cloud_env.provider()
    except Exception as e:
        print(f'note: no cloud cut-out here ({e})', flush=True)
        return None


CLOUD_EXIT = 75   # FX_MATTE_CLOUD=only and the cloud cannot do it: kit/fx.cjs runs the local cut-out instead
CLOUD_MAX_FRAMES = 3000   # the most frames one render sends to the cloud GPU; FX_CLOUD_MAX_FRAMES can lower it, never raise it


def cloud_budget():
    """FX_CLOUD_MAX_FRAMES, read only when frames are about to go to the cloud. Above the cap it is the cap; 0 or less
    sends nothing; a value that is not a whole number is the cap, said once."""
    v = os.environ.get('FX_CLOUD_MAX_FRAMES', '').strip()
    try: return max(0, min(int(v), CLOUD_MAX_FRAMES)) if v else CLOUD_MAX_FRAMES
    except ValueError:
        print(f'note: FX_CLOUD_MAX_FRAMES={v!r} is not a whole number, so the cloud limit stays {CLOUD_MAX_FRAMES} frames', flush=True)
        return CLOUD_MAX_FRAMES


def matte_tracker(g):
    """FX_MATTE=<birefnet | birefnet-portrait>: cut the person out with rembg instead of MediaPipe's selfie segmenter.

    Same matte as the titles get in kit/mask.py: the model, the GPU session and the cleanup (hole fill, speck removal,
    guided edge, flow-guided temporal smoothing, light erode + feather) all come from kit/mask_refine.py.
    Why: the selfie segmenter leaves a ragged fringe round a cap (birefnet-portrait won a five-way side-by-side,
    2026-11-10), and its unsigned DLL is blocked by Windows Smart App Control, while ONNX Runtime loads.
    The raw matte is the slow part (about 1 to 2 s a frame on an Arc GPU), so each one is cached in FX_MATTE_CACHE
    under a hash of the frame's pixels, its size and where it was made: a re-render only infers frames that changed.
    Cleanup always runs fresh.
    FX_MATTE_CLOUD (kit/fx.cjs): "only" uses the cloud GPU and nothing else, exiting 75 before anything is drawn when it
    cannot; "allow" uses the cloud when it is on and this machine for the rest; anything else never uses the cloud.
    The cloud gets the frames in one deduplicated job, at most CLOUD_MAX_FRAMES a render (cloud_budget()).
    """
    import hashlib
    sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'kit'))
    import mask_refine as MR
    from PIL import Image
    cv2, np = g['cv2'], g['np']
    model = os.environ['FX_MATTE']
    if model not in MR.MATTE_MODELS: sys.exit(f"unknown matte model {model!r}; use one of {', '.join(MR.MATTE_MODELS)}")
    cache = os.environ.get('FX_MATTE_CACHE') and os.path.join(os.environ['FX_MATTE_CACHE'], 'matte-' + MR.MATTE_MODELS[model])
    if cache: os.makedirs(cache, exist_ok=True)
    mode = os.environ.get('FX_MATTE_CLOUD', '')
    prov = cloud_provider() if mode in ('only', 'allow') and cache else None
    if mode == 'only' and not prov: sys.exit(CLOUD_EXIT)

    def key(rgb, where):   # the frame's pixels and size, and where the matte was made (cloud or here)
        return os.path.join(cache, f'{hashlib.sha1(rgb.tobytes()).hexdigest()}-{rgb.shape[1]}x{rgb.shape[0]}-{where}.png')

    def read(f, shape):   # a cached matte, or None when it is missing, unreadable or the wrong size
        try:
            a = np.asarray(Image.open(f), np.float32) / 255
            return a if a.shape == shape else None
        except Exception:
            return None

    def write(f, a):   # written aside and moved into place, so a stopped run never leaves half a file under the real name
        tmp = f'{f}.{os.getpid()}.tmp.png'
        Image.fromarray(np.clip(a * 255 + 0.5, 0, 255).astype(np.uint8)).save(tmp); os.replace(tmp, f)

    class Tracker:
        def __init__(self, aw, ah):
            self.cloud = prov is not None   # Will, 2026-12-10: the cut-out on the cloud GPU when it is on
            self.sess = None if self.cloud else MR.matte_session(model)
            # the face detector stays at upstream's 540 px: at full size it misses a close face and the layout drifts
            self.k = aw / 540; self.fs = (540, int(round(ah / self.k / 2)) * 2)
            self.fd = cv2.FaceDetectorYN.create(os.path.join(g['ROOT'], 'models', 'yunet.onnx'), '', self.fs, 0.6, 0.3, 20)
            self.state = {'prev_a': None, 'prev_g': None, 'grid': None}; self._prev = None; self.made = self.hit = 0
            print(f'matte: {MR.MATTE_MODELS[model]} on {"cloud:" + prov.name if self.cloud else self.sess.inner_session.get_providers()[0]}, {aw}x{ah}', flush=True)

        def local(self, why):   # "allow": the rest of the frames are made here; "only": kit/fx.cjs runs the local cut-out
            # a WARNING line: kit/studio/server.mjs keeps it with the finished render (effectsCutout) and in its notes
            if mode == 'only':
                print(f'WARNING: the effects cut-out was made on this computer, not the cloud GPU: {why}', flush=True); sys.exit(CLOUD_EXIT)
            print(f'WARNING: the effects cut-out was made on this computer, not the cloud GPU: {why}', flush=True); self.cloud = False

        def prefetch(self, src, aw, ah, fr, fps, inwin, until):
            """Before the tracking pass: matte every frame it will use that is not in the cache, on the cloud GPU in one
            parallel job (the provider's "matte" stage, as kit/cloud/cloud_matte.py prefetches the titles' keyframes),
            into the cache, so the pass reads them there. One frame per round trip was about 2.4 s; this is about 1 s
            a frame over four GPUs. Identical frames go once; past the frame budget nothing is sent."""
            if not self.cloud: return
            import shutil, tempfile, time
            job, want, t0, budget = None, {}, time.time(), cloud_budget()
            try:
                try:   # staging the frames and the cloud call: either failing hands the cut-out back (exit 75 on "only")
                    job = tempfile.mkdtemp(prefix='studio-fx-matte-')
                    for i, rgb in enumerate(g['read_frames'](src, aw, ah, fr)):   # the same decode as the pass, so the same keys
                        if i / fps >= until: break   # past the last effect: no frame after it is tracked
                        if not inwin(i / fps): continue
                        f = key(rgb, 'cloud')
                        if f in want or read(f, rgb.shape[:2]) is not None: continue
                        if len(want) >= budget: return self.local(f'it needs more than {budget} frames, the cloud limit for one render, so none were sent')
                        ok, jpg = cv2.imencode('.jpg', cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 95])
                        with open(os.path.join(job, f'f{i:06d}.jpg'), 'wb') as fh: fh.write(jpg.tobytes())
                        want[f] = f'f{i:06d}.jpg'
                    if not want: return
                    files = [{'id': os.path.basename(f)[:-4], 'file': n} for f, n in want.items()]
                    with open(os.path.join(job, 'job.json'), 'w', encoding='utf-8') as fh: json.dump({'model': model, 'frames': files}, fh)
                    print(f'cloud: matting {len(files)} effect frames on {prov.name} in one job', flush=True)
                    res = prov.run('matte', job, timeout=max(300, 6 * len(files)))
                except Exception as e: return self.local(f'the cloud cut-out did not run ({e})')
                put = 0
                for name, p in res.get('frames', {}).items():
                    m = cv2.imread(p, cv2.IMREAD_UNCHANGED)
                    if m is None or m.shape != (ah, aw): continue
                    write(os.path.join(cache, name + '.png'), m.astype(np.float32) / (65535 if m.dtype == np.uint16 else 255)); put += 1
                print(f'cloud: {put} of {len(files)} effect mattes in {time.time() - t0:.0f} s (GPU {res.get("infer_s", 0)} s)', flush=True)
                if put < len(files) and mode == 'only': self.local(f'{len(files) - put} frames came back without a matte')
            finally:
                if job: shutil.rmtree(job, ignore_errors=True)

        @property
        def prev(self): return self._prev

        @prev.setter
        def prev(self, v):   # upstream sets prev = None between effect windows: start the temporal smoothing afresh
            self._prev = v
            if v is None: self.state['prev_a'] = self.state['prev_g'] = None

        def raw(self, rgb):
            if self.cloud:
                a = read(key(rgb, 'cloud'), rgb.shape[:2])
                if a is not None: self.hit += 1; return a
                if mode == 'only': self.local('a frame the cloud job did not matte')   # exits before anything is drawn
            f = key(rgb, 'here') if cache else None
            a = read(f, rgb.shape[:2]) if f else None   # FX_MATTE_CACHE='' is no cache: never an empty string for a matte
            if a is not None: self.hit += 1; return a
            if self.sess is None: self.sess = MR.matte_session(model)
            a = MR.matte_raw(self.sess, rgb)
            if f: write(f, a)
            self.made += 1
            if self.made % 50 == 0: print(f'matte: {self.made} masks made, {self.hit} from cache', flush=True)
            return a

        def __call__(self, rgb, ms):   # same contract as upstream: (uint8 mask, (face x, face y, face width) or None)
            a, _ = MR.refine_frame(self.raw(rgb), rgb, self.state)
            m = np.clip(a * 255 + 0.5, 0, 255).astype(np.uint8); self._prev = m
            _, f = self.fd.detect(cv2.cvtColor(cv2.resize(rgb, self.fs, interpolation=cv2.INTER_AREA), cv2.COLOR_RGB2BGR))
            face = None
            if f is not None and len(f):
                r = max(f, key=lambda r: r[2] * r[3] * r[-1]); face = ((r[0] + r[2] / 2) * self.k, (r[1] + r[3] / 2) * self.k, r[2] * self.k)
            else:   # no face found: estimate it from the top of the matte, as upstream does
                rows = np.where((m > 127).sum(1) > m.shape[1] * 0.01)[0]
                if len(rows):
                    top = rows[0]; band = m[top:top + max(4, int(m.shape[0] * 0.06))] > 127; xs = np.where(band.any(0))[0]
                    fw = max(8.0, (xs.max() - xs.min()) * 0.8); face = (float(xs.mean()), top + fw * 0.7, fw)
            return m, face
    return Tracker


# what these draw is on the wall behind you or on something dark, and todo's is on a white card. What the others draw has white words on it, or dark ones
DARK = ('comment_sheet', 'fx_checklist', 'fx_select_resize', 'fx_wave_trim', 'fx_huge_strike', 'fx_crayon_write')


def recolour(src, colours):
    """The colours of the reel in place of the effects' own: each one written in fx.py becomes the one of theirs, or black or white, that is nearest
    in brightness and can be read in the same places. White, grey and black stay."""
    mine = [tuple(int(c[i:i + 2], 16) for i in (1, 3, 5)) for c in colours] + [(17, 17, 17), (255, 255, 255)]
    lum = lambda c: 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
    # how bright it is, 0 to 1 (WCAG): white words can be read on it up to 0.32, and it can be read on black from 0.12
    light = lambda c: lum([x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in (v / 255 for v in c)])

    def part(m):   # one function
        fn, code = m.group(1), re.sub(r'\[(\d+, \d+, \d+)\]', r'[*(\1)]', m.group(0))   # some are in square brackets

        def own(m):
            c = [int(x) for x in m.groups()]
            # three small numbers in brackets are places or counts, not a colour
            if not 100 <= max(c) <= 255 or max(c) - min(c) < 0.2 * max(c): return m.group(0)
            fits = lambda x: light(x) >= 0.12 if fn in DARK else (light(x) <= 0.32) == (fn == 'fx_todo' or light(c) <= 0.32)
            return '(%d, %d, %d' % min(filter(fits, mine), key=lambda x: abs(lum(x) - lum(c)))
        if fn in DARK: code = re.sub(r'\b(?:BLUE|RED|CRAYON)\b', '(238, 34, 34)', code)   # a colour that others use too, so it is written out here
        return re.sub(r'\((\d{1,3}), (\d{1,3}), (\d{1,3})(?=[,)])', own, code)
    return re.sub(r'(?ms)^(?:def (\w+))?.+?(?=^def |\Z)', part, src)


# the big words that upstream sets in the interface font, and measures in it. They get a font name of their own, so set_in() can tell them from a button
HEADS = ("c.W * 0.98, 'uib'", "c.W * 0.8, 'uib'", " W * 0.84, 'uib'", " W * 0.96, 'uib'", " W * 0.13, 'uib'", "ln, size, 'uib'", "ln, S, 'uib'", "f = font('uib', S)",
         "'mont', 'ui', 'serif'")


def set_in(g, faces, text):
    """The faces of the reel for the words an effect sets big. Buttons and messages keep their interface font, and so does everything when a
    letter of the plan is missing in the reel's face."""
    from PIL import ImageFont
    for k in (g['FONT'], g['WGHT']): k['head'] = k['uib']
    for role, kinds in (('hero', ('bold', 'anton', 'didone', 'didoneb', 'mont', 'monts', 'montb', 'head')), ('accent', ('serif', 'didonei', 'hand'))):
        face = faces.get(role) or faces.get('hero')
        if not face: continue
        f = ImageFont.truetype(face['file'], 40); none = bytes(f.getmask('\uffff'))
        if any(bytes(f.getmask(ch)) == none for ch in set(text) if ch.isalpha()): continue
        try: axes = [face['weight'] if a['name'] in ('Weight', b'Weight') else face.get('width', a['default']) if a['name'] in ('Width', b'Width') else a['default'] for a in f.get_variation_axes()]
        except OSError: axes = None   # one weight
        for k in kinds:
            g['FONT'][k] = face['file']; g['WGHT'].pop(k, None)
            if axes: g['WGHT'][k] = axes


def load(plan=None):
    """plan: kit/look.cjs effectsIn(). With colours or faces of the reel in it, the effects are drawn in those."""
    look = plan if isinstance(plan, dict) else {}
    src, missed = open(VENDOR, encoding='utf-8').read(), False
    for old, new in PATCHES:
        if old not in src:
            print(f'warning: runner patch no longer matches upstream, skipped: {old[:60]}', file=sys.stderr); missed = True
            continue
        src = src.replace(old, new)
    if look.get('colors'): src = recolour(src, look['colors'])
    if look.get('faces'):
        for x in HEADS: src = src.replace(x, re.sub("'uib?'", "'head'", x))
        # split-headline: on the line Inter stands on, whatever face it is, so the box is behind the word
        src = re.sub(r'd\.text\(\(x, y\), (core|tail), ', r"d.text((x, y + S * 0.97), \1, anchor='ls', ", src)
    g = {'__name__': 'fx_vendored', '__file__': VENDOR}
    exec(compile(src, VENDOR, 'exec'), g)
    if look.get('faces'): set_in(g, look['faces'], json.dumps(look['effects'], ensure_ascii=False))
    if os.environ.get('FX_MATTE'): g['Tracker'] = matte_tracker(g)
    else:
        up = g['Tracker']

        def tracker(aw, ah):
            try: return up(aw, ah)
            except (OSError, ImportError) as e:   # a blocked DLL can surface as either
                # Windows Smart App Control blocks MediaPipe's unsigned DLL (WinError 4551); ONNX Runtime still loads,
                # so use the rembg matte, the same fallback kit/mask.py takes for the titles
                print(f'note: MediaPipe could not load ({e}); using birefnet instead', flush=True)
                os.environ['FX_MATTE'] = 'birefnet'
                try: return matte_tracker(g)(aw, ah)
                except ImportError: sys.exit('The birefnet cut-out is not installed. Run: npm run effects:setup -- --birefnet')
        g['Tracker'] = tracker
    g['_name_list_load'], g['_name_list_draw'] = name_list(g)
    g['_light_matte'] = light_matte(g)
    g['_move_of'], g['_moved'], g['_moves_write'] = moves(g)
    if missed: g['_moves_write'] = lambda *a: None   # a half-hooked report would say "nothing moved": no file, and kit/fx-mask.cjs says so

    def windows(a, plan, src, dst, same_size):   # the pieces to draw, or None for the whole picture
        import fx_windows
        if a.still or not a.plan or not same_size: return None
        names = a.names if a.names is not None else os.path.join(os.path.dirname(os.path.abspath(a.plan)), 'name-list.json')
        try: w = fx_windows.Windows.of(plan, src, dst, g['CARD_FX'], bool(names) and os.path.isfile(names))
        except Exception as e: w, fx_windows.why = None, f'the picture could not be read for it ({e})'
        if w: print(f"effects: drawing {sum(b - a for a, b in w.pieces)} of {w.total} frames, the rest of the picture is copied", flush=True)
        elif fx_windows.why: print(f'effects: drawing the whole picture, because {fx_windows.why}', flush=True)
        g['_win_now'] = w
        return w
    g['_windows'] = windows
    g['EFFECTS']['backdrop-word'] = (backdrop_letters(g), 'a giant word in tall type rises in behind you, letter by letter')
    return g


def name_list(g):
    """The running list of the effects named in a reel (Will, 2026-12-10: "the list that slowly stack of the names of
    each effect"), in the look of the first effects reel's IN THIS VIDEO panel, with bigger rows.

    It is not a plan effect. It is drawn last, in screen space, on every frame from its first row on, so camera moves and
    grades leave it alone. A row lands when its effect starts and stays lit until the next row lands.
    jobs/<job>/name-list.json: { "names": { "<effect id>": "ROW TEXT" }, "title": "IN THIS VIDEO", "x": 0.022, "y": 0.245,
    "hide": ["led-sign"], "rows": 11 } (x, y: the top left corner as a share of the frame; hide: effects it fades out for,
    one name or a list; rows: how many show at once). Only effects that are on screen for at least one frame get a row.
    The caller passes the file (--names); without --names it is the one beside the plan. No file: nothing is drawn. A
    file that is wrong is named in one note and the effects are drawn without the list.
    """
    font, rrect, to_np, clamp, ease_out = (g[k] for k in ('font', 'rrect', 'to_np', 'clamp', 'ease_out'))
    np, ImageDraw = g['np'], g['ImageDraw']
    AMBER, CREAMY, DIM = (251, 192, 61, 255), (244, 233, 216, 255), (150, 160, 156, 255)   # the reel's gold and cream
    cache = {}
    num = lambda v: isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)

    def check(cfg):   # what is wrong with the file, or None
        if not isinstance(cfg, dict): return 'it is not a JSON object'
        if not isinstance(cfg.get('names'), dict) or not all(isinstance(v, str) for v in cfg['names'].values()): return '"names" must map effect names to the text of their rows'
        for k in ('x', 'y'):
            if k in cfg and not num(cfg[k]): return f'"{k}" must be a number, a share of the frame'
        if 'rows' in cfg and not (num(cfg['rows']) and cfg['rows'] == int(cfg['rows']) and cfg['rows'] >= 1): return '"rows" must be a whole number of 1 or more'
        if 'title' in cfg and not isinstance(cfg['title'], str): return '"title" must be text'
        h = cfg.get('hide')
        if h is not None and not isinstance(h, str) and not (isinstance(h, list) and all(isinstance(x, str) for x in h)): return '"hide" must be an effect name or a list of them'
        return None

    def load(path, plan_path, fxs, total, fps):
        if path is None: path = os.path.join(os.path.dirname(os.path.abspath(plan_path)), 'name-list.json') if plan_path else ''
        if not path or not os.path.isfile(path): return None
        try:
            with open(path, encoding='utf-8') as fh: cfg = json.load(fh)
        except (OSError, ValueError) as e: cfg, why = None, f'it is not valid JSON ({e})'
        else: why = check(cfg)
        if why: print(f'note: the list of effect names is left out: {path}: {why}', flush=True); return None
        h = cfg.get('hide'); cfg = {**cfg, 'hide': [h] if isinstance(h, str) else h or []}
        plays = lambda x: math.ceil(max(0.0, x.start) * fps - 1e-6) < min(total, x.end * fps - 1e-6)   # a frame i with start <= i / fps < end
        rows = [(x.start, x.end, cfg['names'][x.name]) for x in sorted(fxs, key=lambda x: x.start) if x.name in cfg['names'] and plays(x)]
        return {'cfg': cfg, 'rows': rows} if rows else None

    def fit(s, f, room):   # cut a name short when even the smallest size does not fit it
        if f.getlength(s) <= room: return s
        while len(s) > 1 and f.getlength(s + '…') > room: s = s[:-1]
        return s.rstrip() + '…'

    def card(n, lit, u, nl, H):
        rows, total, cfg = nl['rows'], len(nl['rows']), nl['cfg']
        # rows big enough to read on a phone (Will, 2026-12-10: "too small I can't read it"): the newest "rows" of them show and the
        # older ones roll off the top, the count stays up
        show = max(1, min(int(cfg.get('rows', 11)), int((H / u - 68) // 48))); first = max(0, n - show); k = n - first   # no more rows than the frame holds
        w, head, pitch, pad = 340 * u, 56 * u, 48 * u, 12 * u
        size, room = 38 * u, w - 84 * u
        while size > 12 * u and max(font('anton', size).getlength(r[2]) for r in rows) > room: size -= u   # the widest name, measured, sets the size
        im = rrect(w, head + show * pitch + pad, 0, (0, 0, 0, 0)); d = ImageDraw.Draw(im)
        d.rounded_rectangle([0, 0, w - 1, head + k * pitch + pad - 1], int(22 * u), fill=(38, 52, 51, 230), outline=(70, 86, 82, 255), width=max(1, int(2 * u)))
        d.text((18 * u, 28 * u), str(cfg.get('title') or 'IN THIS VIDEO'), font=font('mono', 18 * u), fill=AMBER, anchor='lm')
        d.text((w - 18 * u, 28 * u), f'{n:02d} / {total}', font=font('anton', 28 * u), fill=CREAMY, anchor='rm')
        for j in range(k):
            i = first + j; y = head + j * pitch; mid = y + pitch / 2 - 2 * u
            if i == lit: d.rounded_rectangle([8 * u, y, w - 8 * u, y + pitch - 4 * u], int(8 * u), fill=(80, 79, 53, 230))   # the gold at 50/255 over the card, worked out: ImageDraw replaces pixels, so a 50-alpha fill made a hole in the card
            d.text((18 * u, mid), f'{i + 1:02d}', font=font('mono', 21 * u), fill=AMBER if i == lit else DIM, anchor='lm')
            d.text((66 * u, mid), fit(rows[i][2], font('anton', size), room), font=font('anton', size), fill=AMBER if i == lit else CREAMY, anchor='lm')
        return to_np(im)

    def draw(c, t, act, nl):
        rows, cfg = nl['rows'], nl['cfg']
        if t < rows[0][0]: return
        hide = set(cfg['hide'])
        k = 1 - max([min(clamp((t - f.start) / 0.15), clamp((f.end - t) / 0.15)) for f in act if f.name in hide] or [0])
        if k <= 0: return
        u = c.W / 1080.0; n = sum(1 for r in rows if t >= r[0]); last = rows[n - 1][0]
        lit, was = n - 1, sum(1 for r in rows if r[0] < last)   # rows that start together land together, the last of them lit

        def get(m, li):
            if (m, li, c.W, c.H) not in cache: cache[(m, li, c.W, c.H)] = card(m, li, u, nl, c.H)
            return cache[(m, li, c.W, c.H)]
        lay = get(n, lit); grow = ease_out((t - last) / 0.25)
        if grow < 1: lay = get(was, -1) * (1 - grow) + lay * grow   # the card grows from what showed before and the new rows fade in
        # clipped at the frame's edges, never wrapped round to the other side
        x0, y0 = int(math.floor(c.W * float(cfg.get('x', 0.022)))), int(math.floor(c.H * float(cfg.get('y', 0.245))))
        ax, ay, bx, by = max(0, x0), max(0, y0), min(c.W, x0 + lay.shape[1]), min(c.H, y0 + lay.shape[0])
        if bx <= ax or by <= ay: return
        part = lay[ay - y0:by - y0, ax - x0:bx - x0]; a = part[..., 3:4] * k
        c.img[ay:by, ax:bx] = c.img[ay:by, ax:bx] * (1 - a) + part[..., :3] * a
    return load, draw


def light_matte(g):
    """The matte the spotlight lights by (row 1ebb251f c). BiRefNet's soft edge ramps over about 12 px where the real edge is about 3, so
    the spotlight lit the wall inside the ramp as half person (a pale ring round them once the room went dark) and dimmed the person's
    own edge as half wall. In the soft band each pixel is placed on the line from the wall colour next to it to the person colour next
    to it (each spread from the solid parts, as kit/mask_refine.py decontaminate spreads the person), and that is its alpha where
    the two colours differ; where they look alike, or nothing solid is near, the cut-out's own edge stays.
    In: the frame context (c.img, c.m floats 0..1). Out: a matte; c.m is left for the effects after this one."""
    cv2, np = g['cv2'], g['np']

    def spread(img, w):   # the mean colour of the w pixels round each pixel, and how much of w is near
        den = cv2.GaussianBlur(w, (0, 0), 8)
        return cv2.GaussianBlur(img * w[..., None], (0, 0), 8) / np.maximum(den, 1e-4)[..., None], den

    def run(c):
        m = c.m; band = (m > 0.02) & (m < 0.98)
        if not band.any(): return m
        F, nf = spread(c.img, (m >= 0.98).astype(np.float32)); B, nb = spread(c.img, (m <= 0.02).astype(np.float32))
        d = F - B; dd = (d * d).sum(2)
        a = np.clip(((c.img - B) * d).sum(2) / np.maximum(dd, 1e-6), 0, 1)
        w = np.clip((np.sqrt(dd) - 0.06) / 0.1, 0, 1) * (np.minimum(nf, nb) > 1e-3)
        return np.where(band, w * a + (1 - w) * m, m).astype(np.float32)
    return run


def backdrop_letters(g):
    """backdrop-word, rebuilt (Will, 2026-11-10: "a bigger taller font, and letter by letter reveals").

    The word is set in Anton, a tall condensed face, as wide as the frame allows. Its letters rise up from behind the
    speaker one after another, overshoot a little and settle, each with a tilt that straightens. It lands low, with the
    head over the bottom of the word, holds a beat, then eases up so the head only just cuts into it and the word reads
    (Will, 2026-11-11: "not fully covered just slightly and they should rise up with motion after they land").
    "drop" moves the landing lower. Options: text, color, font (any upstream font name; default anton), rise (how far
    it eases up, as a share of the word's height; default 0.3, 0 keeps it where it lands), flicker (true: once the word has fully
    risen it flickers as the presenter flicker does, Will 2026-12-11: gone, negative, gone, negative, then back, one frame each).
    """
    font, text_img, place, rgb, clamp, ease_back, ease_out, cached = (g[k] for k in ('font', 'text_img', 'place', 'rgb', 'clamp', 'ease_back', 'ease_out', 'cached'))

    def build(c, e):
        word, kind = str(e.o.get('text', 'CLAUDE')), e.o.get('font', 'anton')
        size = int(c.H * 0.26)
        while size > 10 and font(kind, size).getlength(word) + 0.03 * size * (len(word) - 1) > c.W * 0.94: size = int(size * 0.95)
        f, im = font(kind, size), text_img(word, size, kind, fill=rgb(e.o.get('color'), g['CREAM']), shadow=10)
        bb = f.getbbox(word); x0 = (im.width - (bb[2] - bb[0])) / 2 - bb[0]   # where the text origin sits in the image
        # one slice per letter, cut at the advance boundaries so every letter keeps the shared baseline
        cuts = [0] + [round(x0 + f.getlength(word[:i])) for i in range(1, len(word))] + [im.width]
        cut = lambda im, cuts: [(im.crop((a, 0, b, im.height)), (a + b) / 2) for a, b in zip(cuts, cuts[1:]) if b > a]
        letters, gap = cut(im, cuts), 0.03 * size
        span, shown = reach(letters, gap), im.getchannel('A').getbbox() is not None
        fits = lambda: span is None or span[1] - span[0] <= c.W or widest(letters, gap, c.W) <= c.W   # the quick bound, then frame by frame
        for _ in range(8):   # wider than the frame even at the smallest size: scale the drawn word down until every frame of it fits
            if fits(): break   # a word that fits is left as it was set
            k = min(0.9, c.W / (span[1] - span[0]) * 0.98)   # at least a tenth smaller each try
            im = im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))))
            cuts, gap = [round(x * k) for x in cuts[:-1]] + [im.width], gap * k
            letters, was = cut(im, cuts), span[1] - span[0]; span = reach(letters, gap)
            if span is not None and span[1] - span[0] >= was: break   # one-pixel letters stop shrinking
        # it cannot fit the frame, or shrinking it left nothing to see: leave the word out, and say so
        if (span is None and shown) or not fits():
            print(f'note: backdrop-word "{word[:24]}" is too long to fit the frame; it is left out', flush=True)
            return [], im.width, im.height, gap, 0.0, 0.0
        return letters, im.width, im.height, gap, *(span or (0.0, 0.0))

    # a letter t seconds into its entrance: its scale and its tilt in degrees (the side it leans to alternates), as fx() draws it
    pose = lambda t: (1 + 0.12 * (1 - ease_out(t / 0.35)), 7 * (1 - ease_out(t / 0.5)))

    def ext(im, box, k, r):
        """How far a letter can draw left and right of its centre when scaled by k and turned r degrees about it, bound by
        construction: its alpha box (every pixel above 0, the faint edge of the shadow too) as a turned rectangle, plus
        4 px for place()'s resize, its bicubic turn and its rounding."""
        cos, y = math.cos(math.radians(r)), max(im.height / 2 - box[1], box[3] - im.height / 2) * math.sin(math.radians(r))
        out = lambda x: (lambda v: v * k if v > 0 else v)(max(x, x * cos) + y)   # the furthest that side reaches from the centre
        return -out(im.width / 2 - box[0]) - 4, out(box[2] - im.width / 2) + 4

    def reach(letters, gap):
        """How far left and right of the word image's left edge the row can draw at any frame time: every letter at the
        most it is scaled and turned on the way in (1.12, 7 degrees). None when no letter has a visible pixel."""
        lo = hi = None
        for i, (im, mx) in enumerate(letters):
            box = im.getchannel('A').getbbox()
            if not box: continue
            l, r = ext(im, box, 1.12, 7)
            lo, hi = (mx + i * gap + l, mx + i * gap + r) if lo is None else (min(lo, mx + i * gap + l), max(hi, mx + i * gap + r))
        return None if lo is None else (lo, hi)

    def widest(letters, gap, W):
        """The widest the row is in any one frame, each letter at the pose fx() gives it then: at rest its alpha box and
        place()'s rounding, coming in its bound (ext). Taken a millisecond apart through the entrance, plus the most the
        bound can change in a millisecond (the scale's and the tilt's fastest change), so it holds between frames too."""
        n, boxes = len(letters), [im.getchannel('A').getbbox() for im, _ in letters]; st = min(0.06, 0.5 / max(1, n))
        rest = [(mx + i * gap + b[0] - im.width / 2 - 0.5, mx + i * gap + b[2] - im.width / 2 + 0.5) for i, ((im, mx), b) in enumerate(zip(letters, boxes)) if b]
        if not rest or max(r for _, r in rest) - min(l for l, _ in rest) > W: return math.inf   # it does not fit even at rest
        size = max(max(im.width / 2 - b[0], b[2] - im.width / 2) + max(im.height / 2 - b[1], b[3] - im.height / 2) for (im, _), b in zip(letters, boxes) if b)
        most = 0.0
        for k in range(int(((n - 1) * st + 0.5) * 1000) + 2):
            T, lo, hi = k / 1000, math.inf, -math.inf
            for i, ((im, mx), b) in enumerate(zip(letters, boxes)):
                t = T - i * st
                if t <= 0: break
                if not b: continue
                sc, r = pose(t)
                l, rr = (b[0] - im.width / 2 - 0.5, b[2] - im.width / 2 + 0.5) if abs(sc - 1) <= 0.005 and r <= 0.05 else ext(im, b, sc, r)
                lo, hi = min(lo, mx + i * gap + l), max(hi, mx + i * gap + rr)
            most = max(most, hi - lo)
        return most + 2 * 0.001 * 1.3 * size   # each side moves at most about 1.3 x the letter's reach a second

    def fx(c, e):
        letters, w, h, gap, lo, hi = cached(e, 'letters', lambda: build(c, e))
        al = clamp((e.d - c.lt) / 0.2)
        if al <= 0: return
        n = len(letters); st = min(0.06, 0.5 / max(1, n))   # the whole word is in by about 0.9 s
        cx, cy = c.W / 2 * 0.6 + c.fx * 0.4, c.fy - c.fw * 0.95 - h * 0.08
        left = cx - (w + gap * (n - 1)) / 2
        # the shift toward the face pushed a frame-wide word off the edge (BACKDROP, effects reel 2, 2026-12-10): all it
        # draws stays inside the frame (build fits it). Only when the most it could reach crosses an edge are this frame's
        # letters looked at, as place() puts them: a letter at rest exactly to the pixel, one still coming in by its bound.
        # A word that fits where base puts it is not moved; one that does not moves by whole pixels, just enough
        if left + lo < 0 or left + hi > c.W:
            boxes, a, b = cached(e, 'boxes', lambda: [im.getchannel('A').getbbox() for im, _ in letters]), 0.0, 0.0
            for i, (im, mx) in enumerate(letters):
                t, box = c.lt - i * st, boxes[i]
                if t <= 0: break
                if not box: continue
                k, r = pose(t)
                if abs(k - 1) <= 0.005 and r <= 0.05:   # place() neither resizes nor turns it: its pixels land exactly here
                    x = round(left + mx + i * gap - im.width / 2); l, rr = x + box[0], x + box[2]
                else: l, rr = (left + mx + i * gap + d for d in ext(im, box, k, r))
                a, b = max(a, -l), max(b, rr - c.W)
            left += math.ceil(a) if a > 0 else -math.ceil(b) if b > 0 else 0
        land = (n - 1) * st + 0.42   # the last letter has settled
        cy -= float(e.o.get('rise', 0.3)) * h * ease_out(clamp((c.lt - land - 0.15) / 0.45))
        neg = False
        if e.o.get('flicker') is True:   # from the frame the word has fully risen (land + 0.6 s, kit/spoken-fx.cjs counts it there too)
            j = math.floor((c.lt - land - 0.6) * c.fps + 1e-6)
            if j in (0, 2): return   # gone
            neg = j in (1, 3)
            cached(e, 'flicker-fits', lambda: e.d >= land + 0.6 + 5 / c.fps or print(f'note: backdrop-word "{str(e.o.get("text", ""))[:24]}" ends before its flicker: give it {land + 0.6 + 5 / c.fps:.2f} s or more', flush=True))
        if neg: from PIL import Image; letters = cached(e, 'negative', lambda: [(Image.merge('RGBA', (*Image.eval(im.convert('RGB'), lambda v: 255 - v).split(), im.getchannel('A'))), mx) for im, mx in letters])
        for i, (im, mx) in enumerate(letters):
            t = c.lt - i * st
            if t <= 0: break
            k, (sc, r) = ease_back(t / 0.42), pose(t)
            place(c, im, left + mx + i * gap, cy + (1 - k) * h * 0.55, sc, r if i % 2 else -r, al * clamp(t / 0.1), behind=True)
    return fx


if __name__ == '__main__':
    def run():
        g = load(json.load(open(sys.argv[sys.argv.index('--plan') + 1], encoding='utf-8')) if '--plan' in sys.argv else None)
        try: g['main']()
        except Exception as e:   # a piece that did not come out right: the whole picture is drawn instead, as before
            if not g.get('_win_now'): raise
            print(f'note: the effects could not be drawn in pieces ({e}); drawing the whole picture', flush=True)
            g['_win_now'].drop(); os.environ['FX_WINDOWS'] = 'off'; return run()
        finally:
            if g.get('_win_now'): g['_win_now'].drop()
    try:
        run(); code = 0
    except SystemExit as e:
        code = e.code if isinstance(e.code, int) else (print(e.code, file=sys.stderr) or 1)
    # MediaPipe's segmenter can raise a harmless error in __del__ at interpreter shutdown; skip it.
    sys.stdout.flush(); sys.stderr.flush(); os._exit(code or 0)
