# Word times from the sound itself: forced alignment (WhisperX's, a wav2vec2 CTC model) of the words Whisper heard,
# on a cloud CPU (the same times as on an L4 for about a quarter of the cost). Whisper's own word times scatter, worst
# at the head of a retake after a pause, so a title or a cut that starts on the word starts in the wrong place. Its
# own Modal app, deployed by
# kit/cloud/modal_bridge.py when this file changes, so it never redeploys "aigent-studio-cloud" (modal_app.py).
# In:  16 kHz mono WAV bytes, the words heard in it ([start, end, word] in seconds, the WAV starting at t0)
# Out: the same words with start and end from the alignment ([start, end, word]); a word the aligner cannot place
#      (digits, symbols) keeps Whisper's times, held between its neighbours; how many moved; seconds per stage
# License: WhisperX BSD-2-Clause (m-bain/whisperX); the English model is torchaudio's WAV2VEC2_ASR_BASE_960H
# (fairseq wav2vec 2.0, MIT).
# Bench: py -3 -m modal run kit/cloud/modal_align.py --wav take.wav --words words.json [--gpu L4]
import json
import os
import time
import modal

APP_NAME = "aigent-studio-align"
GAP = 0.6     # s of silence between words that starts a new piece
PAD = 1.0     # s a piece reaches back into the silence before it, so a word Whisper placed late can move earlier
W = "/weights"
weights = modal.Volume.from_name("aigent-studio-weights", create_if_missing=True)
image = (
    modal.Image.debian_slim(python_version="3.12")
    .apt_install("ffmpeg")
    .pip_install("whisperx==3.8.6")
    .env({"HF_HOME": W + "/hf", "TORCH_HOME": W + "/torch"})   # the aligner's weights stay in the Volume
)
app = modal.App(APP_NAME)
BOOT = time.time()
MODEL = {}


def pieces(words, dur):
    """Words -> [(first index, last index, start, end)]: runs of words without a GAP between them, each reaching PAD
    back into the silence before it (never into the piece before) and 0.3 s past its last word."""
    runs, i = [], 0
    for j in range(1, len(words) + 1):
        if j == len(words) or words[j][0] - words[j - 1][1] > GAP:
            runs.append([i, j - 1]); i = j
    out = []
    for n, (a, b) in enumerate(runs):
        prev_end = words[runs[n - 1][1]][1] if n else 0.0
        nxt = words[runs[n + 1][0]][0] if n + 1 < len(runs) else dur
        out.append((a, b, round(max(prev_end, words[a][0] - PAD, 0.0), 3), round(min(nxt, words[b][1] + 0.3, dur), 3)))
    return out


def good(w):
    """An aligned word's (start, end), or None when the aligner gave none, a NaN or infinity, or a start after its end:
    then the word keeps Whisper's times."""
    import math
    try:
        s, e = float(w["start"]), float(w["end"])
    except (KeyError, TypeError, ValueError):
        return None
    return (s, e) if math.isfinite(s) and math.isfinite(e) and s <= e else None


@app.function(image=image, volumes={W: weights}, cpu=4, memory=4096, timeout=600, scaledown_window=15, max_containers=4)
def align(wav, words, t0=0.0):
    """wav: 16 kHz mono WAV bytes starting at t0 s; words: [[start, end, word], ...] in seconds ->
    {"words", "moved", "kept", "t", "gpu"}"""
    import io, wave
    import numpy as np, torch, whisperx
    t, T0 = {"since_boot": round(time.time() - BOOT, 2)}, time.time()
    dev = "cuda" if torch.cuda.is_available() else "cpu"
    if dev not in MODEL:
        MODEL[dev] = whisperx.load_align_model(language_code="en", device=dev)
        weights.commit()
    model, meta = MODEL[dev]
    t["model"] = round(time.time() - T0, 2)
    with wave.open(io.BytesIO(wav)) as f:
        audio = np.frombuffer(f.readframes(f.getnframes()), np.int16).astype(np.float32) / 32768
    local = [[w[0] - t0, w[1] - t0, str(w[2])] for w in words]
    out = [list(w) for w in local]
    moved = kept = 0
    s = time.time()
    for a, b, ps, pe in pieces(local, len(audio) / 16000):
        toks = [w[2] for w in local[a:b + 1]]
        seg = {"start": ps, "end": pe, "text": " ".join(toks)}
        got = whisperx.align([seg], model, meta, audio, dev, return_char_alignments=False)["segments"]
        ws = [w for g in got for w in g.get("words", [])]
        if len(ws) != len(toks):   # the aligner split the words differently: keep Whisper's times for this piece
            kept += len(toks); continue
        for k, w in enumerate(ws):
            se = good(w)
            if se:
                out[a + k][0], out[a + k][1] = round(se[0], 3), round(se[1], 3); moved += 1
            else:
                kept += 1
    for k in range(len(out)):   # a word kept as Whisper had it stays between its aligned neighbours
        lo = out[k - 1][1] if k else 0.0
        out[k][0] = max(out[k][0], lo); out[k][1] = max(out[k][1], out[k][0])
    t["align"] = round(time.time() - s, 2)
    t["total"] = round(time.time() - T0, 2)
    return {"words": [[round(w[0] + t0, 2), round(w[1] + t0, 2), w[2]] for w in out], "moved": moved, "kept": kept,  # kit/tx.py's 0.01 s
            "t": t, "gpu": torch.cuda.get_device_name(0) if dev == "cuda" else "none (CPU)"}


@app.local_entrypoint()
def bench(wav: str, words: str, runs: int = 2, out: str = "", gpu: str = ""):
    """The WAV's words aligned `runs` times in one app (the first call cold, the next warm), on CPU or --gpu L4. Prints
    the seconds per stage and how far the word starts moved; --out writes the aligned words."""
    data = open(wav, "rb").read()
    ws = json.load(open(words, encoding="utf-8"))
    for i in range(1, runs + 1):
        s = time.time()
        r = (align.with_options(gpu=gpu) if gpu else align).remote(data, ws)
        r["t"]["wall"] = round(time.time() - s, 2)
        d = sorted(abs(a[0] - b[0]) for a, b in zip(r["words"], ws))
        print(f"run {i}: {r['gpu']}, {len(ws)} words, {r['moved']} aligned, {r['kept']} kept, starts moved median {d[len(d) // 2]:.3f} s, "
              f"max {d[-1]:.3f} s, t {r['t']}")
    if out:
        json.dump(r["words"], open(out, "w", encoding="utf-8"))
