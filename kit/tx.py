# Word timings for each take or clip. Writes words.json keyed by file name.
#   python3 kit/tx.py take1.mp4 take2.mp4 ...   (default: every seg*.mp4 / clip-*.mp4 in the current folder)
#   (Windows: py -3 kit/<script>.py ...)
#   env TX_PROMPT="the script text" hints the words you read (Studio sets it for takes filmed from a script).
#   env TX_MODEL=large-v3 for the repeat-word check (catches "build, build"); default small.en is faster.
import sys, json, glob, os
for _s in (sys.stdout, sys.stderr):   # the words are printed: utf-8, whatever the Windows code page
    try:
        _s.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cloud import cloud_whisper as CW  # STUDIO_CLOUD=modal: Whisper on a cloud GPU, else here (kit/cloud/README.md)
files = sys.argv[1:] or sorted(glob.glob("seg*.mp4") + glob.glob("clip-*.mp4"))
OPTS = dict(language="en", word_timestamps=True, vad_filter=False, condition_on_previous_text=False, initial_prompt=os.environ.get("TX_PROMPT") or None)
out = (CW.plain(files, os.environ.get("TX_MODEL", "small.en"), OPTS) if CW.active() else None) or {}
if not out:
    from faster_whisper import WhisperModel
    m = WhisperModel(os.environ.get("TX_MODEL", "small.en"), device="cpu", compute_type=os.environ.get("TX_COMPUTE", "float32"))
    for f in files:
        segs, _ = m.transcribe(f, **OPTS)
        out[os.path.basename(f)] = [[round(w.start, 2), round(w.end, 2), w.word.strip()] for g in segs for w in g.words]
for f in files:
    words = [w[2] for w in out[os.path.basename(f)]]
    rep = [words[i] for i in range(1, len(words)) if words[i].lower().strip(",.?!") == words[i-1].lower().strip(",.?!")]
    print(os.path.basename(f), " ".join(words), ("  <<REPEATED: " + ", ".join(rep) + ">>") if rep else "")
json.dump(out, open("words.json", "w", encoding="utf-8"), indent=0)
