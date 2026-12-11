# Word timings for one long take, a chunk at a time, for Studio's footage player and Cut step.
#   python3 kit/studio/tx_chunks.py <video> <out.json> [--chunk 120]
# Prints "progress <done> <total>" after each chunk and saves after each one, so a stopped run picks up where it left
# off. Words are [start, end, word] in seconds of the whole take. TX_MODEL picks the Whisper model (default small.en;
# base.en or tiny.en when free memory is tight and TX_MODEL is unset).
# Voice activity detection is on (VAD), so a long pause never becomes one 12 s word and sentence breaks are found;
# a transcript made before VAD (no "vad" field) or by an older VAD_VERSION is redone once. clip.py reads the same words (one transcript per take).
import atexit, json, os, shutil, subprocess, sys, tempfile

def avail_gb():
    """Memory the OS can hand out now, in GB, or None. Kept local so this file does not import OpenCV."""
    try:
        if sys.platform.startswith("linux"):
            for line in open("/proc/meminfo", encoding="utf-8"):
                if line.startswith("MemAvailable:"):
                    return int(line.split()[1]) / 1048576
        if sys.platform == "win32":
            import ctypes
            class MS(ctypes.Structure):
                _fields_ = [("dwLength", ctypes.c_ulong), ("dwMemoryLoad", ctypes.c_ulong), ("ullTotalPhys", ctypes.c_ulonglong), ("ullAvailPhys", ctypes.c_ulonglong),
                            ("ullTotalPageFile", ctypes.c_ulonglong), ("ullAvailPageFile", ctypes.c_ulonglong), ("ullTotalVirtual", ctypes.c_ulonglong),
                            ("ullAvailVirtual", ctypes.c_ulonglong), ("ullAvailExtendedVirtual", ctypes.c_ulonglong)]
            m = MS(); m.dwLength = ctypes.sizeof(MS); ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(m))
            return m.ullAvailPhys / 1073741824
        if sys.platform == "darwin":
            import re
            out = subprocess.run(["vm_stat"], capture_output=True, text=True).stdout
            ps = int(re.search(r"page size of (\d+)", out).group(1))
            pages = sum(int(re.search(k + r":\s+(\d+)", out).group(1)) for k in ("Pages free", "Pages inactive", "Pages speculative"))
            return pages * ps / 1073741824
    except Exception:
        return None
    return None

def pick_tx_model():
    """TX_MODEL when set; otherwise small.en, or a smaller model when free memory is tight."""
    named = os.environ.get("TX_MODEL")
    if named:
        return named
    free = avail_gb()
    if free is not None and free < 1.5:
        print(f"note: only {free:.1f} GB is free, so this transcript uses the tiny Whisper model (less accurate). Close other apps to use the usual model.", flush=True)
        return "tiny.en"
    if free is not None and free < 2.5:
        print(f"note: only {free:.1f} GB is free, so this transcript uses the base Whisper model. Close other apps to use the usual model.", flush=True)
        return "base.en"
    return "small.en"

# the VAD settings every transcript in the kit uses (kit/clip.py imports the same numbers): pauses over 0.7 s are
# skipped, with 0.3 s of padding kept around speech so no soft first or last sound is lost
VAD = {"min_silence_duration_ms": 700, "speech_pad_ms": 300}
VAD_VERSION = 3  # 3: a sparse read is read again in short pieces (dense()); 2: hear() listens again when speech was dropped; transcripts from version 1 are redone

def thin(words, speech_s):
    """True when the words span under half of the speech VAD found: a decode that dropped speech (seen on a 49 s take
    whose first 35 s went missing, with every word bunched at the end)."""
    return speech_s > 5 and (not words or words[-1][1] - words[0][0] < 0.5 * speech_s)

def hear(m, path, t0=0.0, vad=VAD, prob=False, **kw):
    """The words of each segment, [[start, end, word], ...] per segment, with VAD on. When they cover much less than
    the speech VAD found, we listen once more without VAD and keep the fuller result, so speech is not dropped.
    prob: each word also carries how sure the model was, [start, end, word, p] (kit/clip.py)."""
    def run(**o):
        segs, info = m.transcribe(path, word_timestamps=True, condition_on_previous_text=False, **o, **kw)
        out = [[[round(w.start + t0, 2), round(w.end + t0, 2), w.word.strip()] + ([float(getattr(w, "probability", 0.9) or 0.9)] if prob else []) for w in (g.words or []) if w.word.strip()] for g in segs]
        return [x for x in out if x], info
    flat = lambda segs: [w for g in segs for w in g]
    segs, info = run(vad_filter=True, vad_parameters=vad)
    if thin(flat(segs), getattr(info, "duration_after_vad", 0) or 0):
        print("note: the first listen missed some speech, so we listen again without skipping the quiet parts.", file=sys.stderr, flush=True)
        again, _ = run(vad_filter=False)
        if len(flat(again)) > len(flat(segs)):
            segs = again
    return segs

# Dense pass (v1.32.1-fx20): a rapid list ("clone line, color flip, halo ring...") read as one 27 s window comes back
# with a handful of words smeared over the take, and thin() above passes it because the words still SPAN the speech.
# So the density is checked too: under DENSE_WPS words a second of speech, the take is read again in short pieces
# cut at the quiet between words (50 ms level dips, or VAD at 250 ms), each piece on its own, and the fuller result wins.
DENSE_WPS = 1.2
HALLUCINATIONS = ("thank you for watching", "thanks for watching", "subscribe", "that's it for this video")

def sparse(words, speech_s):
    return speech_s > 5 and len(words) / speech_s < DENSE_WPS

def pieces(path, sr=16000):
    """Short pieces of speech, [(start, end)] in seconds: cut where the level drops 33 dB under the loudest 50 ms for
    at least 0.1 s, then joined up so no piece is under 0.35 s or over 4 s."""
    import numpy as np
    from faster_whisper.audio import decode_audio
    a = decode_audio(path, sampling_rate=sr); hop = int(0.05 * sr); n = len(a) // hop
    if n < 4: return [], a
    db = np.array([20 * np.log10(np.sqrt((a[k * hop:(k + 1) * hop] ** 2).mean()) + 1e-6) for k in range(n)])
    quiet = db < db.max() - 33
    cuts, run = [], 0
    for k, q in enumerate(quiet):
        if q: run += 1
        else:
            if run >= 2: cuts.append((k - run, k))
            run = 0
    edges = [0] + [(c0 + c1) // 2 for c0, c1 in cuts] + [n]
    out = []
    for e0, e1 in zip(edges, edges[1:]):
        seg = db[e0:e1]
        if not len(seg) or seg.max() < db.max() - 30: continue
        s, e = e0 * 0.05, e1 * 0.05
        if out and (s - out[-1][1] < 0.06 and (out[-1][1] - out[-1][0] < 0.35 or e - s < 0.35)) and e - out[-1][0] <= 4: out[-1] = (out[-1][0], e)
        else: out.append((s, e))
    return out, a

def named(text, hints):
    """True when the text is one of the hint names (or holds all its words): the piece was heard as a name we know."""
    import difflib, re
    t = re.sub(r"[^a-z ]", " ", text.lower()).split()
    for h in (hints or "").split(","):
        n = re.sub(r"[^a-z ]", " ", h.lower()).split()
        if n and (all(w in t for w in n) or difflib.SequenceMatcher(None, " ".join(t), " ".join(n)).ratio() > 0.8): return True
    return False

def dense(m, path, t0=0.0, hints=None, prob=False):
    """Read the take again piece by piece (pieces()). A piece read as nothing, or as words that are none of the hint
    names (the names Studio's spoken effects answer to, or TX_PROMPT), is read once more with the hints as the prompt
    and the read that is a known name wins; a line Whisper makes up on silence is dropped. Each piece's words are moved
    so the first one starts where its sound starts (Whisper puts it at the start of the piece)."""
    import numpy as np
    ps, a = pieces(path)
    hop = 800; db = np.array([20 * np.log10(np.sqrt((a[k * hop:(k + 1) * hop] ** 2).mean()) + 1e-6) for k in range(len(a) // hop)])
    top = db.max() if len(db) else 0
    segs = []
    for s, e in ps:
        s0, e0 = max(0, s - 0.08), min(len(a) / 16000, e + 0.08)
        clip = a[int(s0 * 16000):int(e0 * 16000)]
        def read(prompt):
            r, _ = m.transcribe(clip, language="en", word_timestamps=True, condition_on_previous_text=False, vad_filter=False, beam_size=5, temperature=0.0, initial_prompt=prompt)
            ws = [[w.start + s0, w.end + s0, w.word.strip()] + ([float(getattr(w, "probability", 0.9) or 0.9)] if prob else []) for g in r for w in (g.words or []) if w.word.strip().strip(".,-")]
            text = " ".join(w[2] for w in ws).lower()
            if any(h in text for h in HALLUCINATIONS) or len(ws) > max(3, (e0 - s0) * 6): return []
            return ws
        ws = read(None)
        if hints and not named(" ".join(w[2] for w in ws), hints) and len(ws) <= 3:
            again = read(hints)
            if again and named(" ".join(w[2] for w in again), hints): ws = again
        if not ws: continue
        loud = [k for k in range(int(s / 0.05), min(len(db), int(e / 0.05) + 1)) if db[k] > top - 25]
        onset = loud[0] * 0.05 if loud else s
        if ws[0][0] < onset:
            d = onset - ws[0][0]
            ws = [[min(w[0] + d, max(w[0], e - 0.05)), max(w[1], min(w[1] + d, e))] + w[2:] for w in ws]
        segs.append([[round(w[0] + t0, 2), round(w[1] + t0, 2)] + w[2:] for w in ws])
    return segs

def probe(f):
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "json", f], capture_output=True, text=True)
    return float(json.loads(r.stdout or "{}").get("format", {}).get("duration") or 0)

def hint_words():
    """The names Studio's spoken effects answer to (kit/spoken-fx.json), as a prompt for pieces Whisper hears nothing in."""
    try:
        j = json.load(open(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "spoken-fx.json"), encoding="utf-8"))
        return ", ".join(e["name"] for e in j["effects"] if e.get("said") is not False) + "."  # said: false is placed, never spoken
    except Exception:
        return None

def chunk_hints():
    """The prompt for pieces Whisper hears nothing in: TX_PROMPT, else the effect names in chat-first Studio."""
    return os.environ.get("TX_PROMPT") or (hint_words() if os.environ.get("STUDIO_TX_SIGNOFF", "").lower() in ("1", "on", "true", "yes") else None)

def read_chunk(m, wav, t0, hints=None):
    """The words of one chunk of a take ([start, end, word] in take seconds) and whether the dense re-read won. The
    same reading runs in the cloud (kit/cloud/modal_app.py imports this), so a cloud transcript matches a local one."""
    ws = [w for g in hear(m, wav, t0, language="en") for w in g]
    sp = sum(e - s for s, e in pieces(wav)[0])
    if sparse(ws, sp):
        print(f"note: only {len(ws)} words in {sp:.0f} s of speech, so we read it again in short pieces.", file=sys.stderr, flush=True)
        again = [w for g in dense(m, wav, t0, hints) for w in g]
        if len(again) > len(ws): return again, True
    return ws, False

def cloud_whisper():
    """kit/cloud/cloud_whisper.py when STUDIO_CLOUD has a cloud on and set up, else None."""
    try:
        sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
        from cloud import cloud_whisper as CW
        return CW if CW.active() else None
    except Exception:
        return None

def cloud_chunks(CW, src, chunk, todo, model_name, st, out, n):
    """Every chunk still to do, read at once on the cloud GPU; True when the transcript is done, False to read here."""
    tmp = tempfile.mkdtemp(prefix="studio-tx-cloud-")
    try:
        wavs = []
        for k in todo:
            wav = os.path.join(tmp, f"c{k}.wav")
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(k * chunk), "-t", str(chunk), "-i", src, "-vn", "-ac", "1", "-ar", "16000", wav], check=True)
            wavs.append(wav)
        res = CW.chunks(wavs, model_name, [k * chunk for k in todo], chunk_hints())
        if res is None:
            return False
        for k, (ws, was_dense) in zip(todo, res):
            st["words"] = sorted(st["words"] + [list(w) for w in ws], key=lambda w: w[0])
            st["done"].append(k)
            if was_dense: st["dense"] = True
        st["cloud"] = True
        json.dump(st, open(out + ".tmp", "w", encoding="utf-8"))
        os.replace(out + ".tmp", out)
        print(f"progress {len(st['done'])} {n}", flush=True)
        return True
    finally:
        shutil.rmtree(tmp, ignore_errors=True)

def main():
    a = sys.argv[1:]
    # tx_chunks.py --pieces <video>: the speech pieces (pieces()) as JSON [[start, end, onset], ...] in seconds, for lining up
    # names that Whisper could not read (kit/spoken-fx.cjs get_spoken_words align)
    if a[:1] == ["--pieces"] and len(a) > 1:
        tmp = tempfile.mkdtemp(prefix="studio-pieces-"); atexit.register(shutil.rmtree, tmp, True); wav = os.path.join(tmp, "p.wav")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", a[1], "-vn", "-ac", "1", "-ar", "16000", wav], check=True)
        import numpy as np
        ps, au = pieces(wav); hop = 800
        db = np.array([20 * np.log10(np.sqrt((au[k * hop:(k + 1) * hop] ** 2).mean()) + 1e-6) for k in range(len(au) // hop)])
        top = db.max() if len(db) else 0
        def onset(s, e):  # where the sound of the piece starts (the piece edge sits mid-pause)
            loud = [k for k in range(int(s / 0.05), min(len(db), int(e / 0.05) + 1)) if db[k] > top - 25]
            return round(loud[0] * 0.05, 2) if loud else round(s, 2)
        print(json.dumps([[round(x, 2), round(y, 2), onset(x, y)] for x, y in ps])); return
    # tx_chunks.py --align <video> <spans.json>: word times from the speech for words someone corrected (the transcript
    # review, kit/studio/tx-review.mjs). spans: [{start, end, text}] in take seconds. Each span is heard again on its own
    # with its text as the prompt; heard words that match the text in order give their times. Prints one JSON list:
    # per span [[start, end] or null per word of text], or null when under half of the words were matched.
    if a[:1] == ["--align"] and len(a) > 2:
        import difflib
        spans = json.load(open(a[2], encoding="utf-8"))
        tmp = tempfile.mkdtemp(prefix="studio-align-"); atexit.register(shutil.rmtree, tmp, True); wav = os.path.join(tmp, "a.wav")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", a[1], "-vn", "-ac", "1", "-ar", "16000", wav], check=True)
        import numpy as np, wave
        with wave.open(wav) as f: au = np.frombuffer(f.readframes(f.getnframes()), np.int16).astype(np.float32) / 32768
        from faster_whisper import WhisperModel
        m = WhisperModel(os.environ.get("TX_MODEL") or pick_tx_model(), device="cpu", compute_type=os.environ.get("TX_COMPUTE", "float32"))
        norm = lambda w: "".join(ch for ch in w.lower() if ch.isalnum())
        out = []
        for sp in spans:
            toks = str(sp.get("text", "")).split()
            if not toks: out.append(None); continue
            pad = 0.15; s0 = max(0.0, float(sp["start"]) - pad); s1 = float(sp["end"]) + pad
            clip = au[int(s0 * 16000):int(s1 * 16000)]
            heard = []
            for prompt in (sp.get("text"), None):
                try:
                    segs, _ = m.transcribe(clip, word_timestamps=True, condition_on_previous_text=False, vad_filter=False, initial_prompt=prompt, language="en")
                    hw = [(w.start + s0, w.end + s0, norm(w.word)) for g in segs for w in (g.words or []) if norm(w.word)]
                except Exception:
                    hw = []
                if len(hw) > len(heard): heard = hw
                if len(heard) >= len(toks): break
            times = [None] * len(toks); j = 0
            for i, t in enumerate(toks):  # in order: each word takes the next heard word that looks like it
                nt = norm(t)
                for k in range(j, min(len(heard), j + 4)):
                    if nt and difflib.SequenceMatcher(None, nt, heard[k][2]).ratio() >= 0.6:
                        a0 = max(float(sp["start"]), heard[k][0]); a1 = min(float(sp["end"]), heard[k][1])
                        if a1 > a0: times[i] = [round(a0, 2), round(a1, 2)]
                        j = k + 1; break
            ok = sum(1 for x in times if x)
            out.append(times if ok * 2 >= len(toks) else None)
        print(json.dumps(out)); return
    if len(a) < 2:
        print("usage: tx_chunks.py <video> <out.json> [--chunk 120]"); sys.exit(2)
    src, out = a[0], a[1]
    chunk = float(a[a.index("--chunk") + 1]) if "--chunk" in a else 120.0
    dur = probe(src)
    if dur <= 0:
        print("error: could not read the length of " + src); sys.exit(1)
    n = max(1, int((dur + chunk - 0.001) // chunk))
    CW = cloud_whisper()
    model_name = CW.cloud_model(os.environ.get("TX_MODEL") or "small.en") if CW else pick_tx_model()
    st = {"file": src, "duration": round(dur, 2), "chunk": chunk, "total": n, "done": [], "words": [], "model": model_name, "vad": VAD_VERSION}
    if os.path.exists(out):
        try:
            old = json.load(open(out, encoding="utf-8"))
            if old.get("chunk") == chunk and old.get("total") == n and old.get("model") == model_name and old.get("vad") == VAD_VERSION: st = old
        except Exception:
            pass
    todo = [k for k in range(n) if k not in st["done"]]
    print(f"progress {len(st['done'])} {n}", flush=True)
    if not todo:
        return
    if CW and cloud_chunks(CW, src, chunk, todo, model_name, st, out, n):
        return
    from faster_whisper import WhisperModel
    device = os.environ.get("STUDIO_REFERENCE_DEVICE", "cpu")
    m = WhisperModel(model_name, device=device, compute_type=os.environ.get("TX_COMPUTE", "float16" if device == "cuda" else "float32"))
    tmp = tempfile.mkdtemp(prefix="studio-tx-")
    for k in todo:
        t0 = k * chunk
        wav = os.path.join(tmp, f"c{k}.wav")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(t0), "-t", str(chunk), "-i", src, "-vn", "-ac", "1", "-ar", "16000", wav], check=True)
        ws, was_dense = read_chunk(m, wav, t0, chunk_hints())
        if was_dense: st["dense"] = True
        st["words"] = sorted(st["words"] + ws, key=lambda w: w[0])
        st["done"].append(k)
        os.remove(wav)
        json.dump(st, open(out + ".tmp", "w", encoding="utf-8"))
        os.replace(out + ".tmp", out)
        print(f"progress {len(st['done'])} {n}", flush=True)
    del m

if __name__ == "__main__":
    main()
