#!/usr/bin/env python3
"""Run the vendored claude-video-effects fx.py with a few small, named patches applied in memory.

Same CLI as upstream fx.py (python fx_runner.py --plan plan.json in.mp4 out.mp4 [--still 1.2,3.4] / --list).
The vendored file stays upstream's apart from the identity scrub in effects/update.mjs, so `npm run effects:update` stays a clean copy. Patches only
stop upstream demo identity from leaking into a teammate's reel; each one has to match upstream exactly, and
`npm run effects:check` fails loudly if an update breaks one. Fonts and models still load from the vendor folder.
"""
import json, os, re, sys

VENDOR = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'vendor', 'claude-video-effects', 'scripts', 'fx.py')

PATCHES = [
    # the cloud cut-out mattes every frame the tracking pass will use in one parallel batch first (Tracker.prefetch, matte_tracker)
    ("""trk = Tracker(aw, ah); masks, faces, thumbs = {}, [], []""",
     """trk = Tracker(aw, ah); getattr(trk, 'prefetch', lambda *a: None)(src, aw, ah, fr, fps, inwin, max((f.end for f in fxs), default=0) + 0.5); masks, faces, thumbs = {}, [], []"""),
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
]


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
    src = open(VENDOR, encoding='utf-8').read()
    for old, new in PATCHES:
        if old not in src:
            print(f'warning: runner patch no longer matches upstream, skipped: {old[:60]}', file=sys.stderr)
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
    g['EFFECTS']['backdrop-word'] = (backdrop_letters(g), 'a giant word in tall type rises in behind you, letter by letter')
    return g


def backdrop_letters(g):
    """backdrop-word, rebuilt (Will, 2026-11-10: "a bigger taller font, and letter by letter reveals").

    The word is set in Anton, a tall condensed face, as wide as the frame allows. Its letters rise up from behind the
    speaker one after another, overshoot a little and settle, each with a tilt that straightens. It lands low, with the
    head over the bottom of the word, holds a beat, then eases up so the head only just cuts into it and the word reads
    (Will, 2026-11-11: "not fully covered just slightly and they should rise up with motion after they land").
    "drop" moves the landing lower. Options: text, color, font (any upstream font name; default anton), rise (how far
    it eases up, as a share of the word's height; default 0.3, 0 keeps it where it lands).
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
        letters = [(im.crop((a, 0, b, im.height)), (a + b) / 2) for a, b in zip(cuts, cuts[1:]) if b > a]
        return letters, im.width, im.height, 0.03 * size

    def fx(c, e):
        letters, w, h, gap = cached(e, 'letters', lambda: build(c, e))
        al = clamp((e.d - c.lt) / 0.2)
        if al <= 0: return
        n = len(letters); st = min(0.06, 0.5 / max(1, n))   # the whole word is in by about 0.9 s
        cx, cy = c.W / 2 * 0.6 + c.fx * 0.4, c.fy - c.fw * 0.95 - h * 0.08
        left = cx - (w + gap * (n - 1)) / 2
        land = (n - 1) * st + 0.42   # the last letter has settled
        cy -= float(e.o.get('rise', 0.3)) * h * ease_out(clamp((c.lt - land - 0.15) / 0.45))
        for i, (im, mx) in enumerate(letters):
            t = c.lt - i * st
            if t <= 0: break
            k = ease_back(t / 0.42)
            place(c, im, left + mx + i * gap, cy + (1 - k) * h * 0.55, 1 + 0.12 * (1 - ease_out(t / 0.35)),
                  (1 - ease_out(t / 0.5)) * (7 if i % 2 else -7), al * clamp(t / 0.1), behind=True)
    return fx


if __name__ == '__main__':
    try:
        load(json.load(open(sys.argv[sys.argv.index('--plan') + 1], encoding='utf-8')) if '--plan' in sys.argv else None)['main'](); code = 0
    except SystemExit as e:
        code = e.code if isinstance(e.code, int) else (print(e.code, file=sys.stderr) or 1)
    # MediaPipe's segmenter can raise a harmless error in __del__ at interpreter shutdown; skip it.
    sys.stdout.flush(); sys.stderr.flush(); os._exit(code or 0)
