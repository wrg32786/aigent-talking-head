# Whisper word timings on a cloud GPU (faster-whisper, float16). Thin hooks for kit/tx.py (one plain read per file)
# and kit/studio/tx_chunks.py (chunks read with VAD, a second listen and the dense re-read, all chunks at once).
# In:  media files or chunk WAVs, the Whisper model name, TX_PROMPT-style hints, faster-whisper options
# Out: plain(files, model, opts) -> {basename: [[start, end, word], ...]} or None; chunks(wavs, model, hints) ->
#      [(words, dense)] in the order given, or None. None means the cloud is off or failed: run Whisper here.
# On the cloud the bridge also aligns the words to the sound (kit/cloud/modal_align.py), so their times are steadier
# than Whisper's own; TX_ALIGN=off skips that, and a failed alignment keeps Whisper's times.
import json, os, shutil, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import cloud_env  # noqa: E402


def active():
    return cloud_env.provider()


def cloud_model(local_choice):
    """The cloud has memory to spare: the free-memory downgrade to base.en or tiny.en is not needed there."""
    return os.environ.get("TX_MODEL") or ("small.en" if local_choice in ("tiny.en", "base.en") else local_choice)


def _wav(src, dst):
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", src, "-vn", "-ac", "1", "-ar", "16000", dst], check=True)


def _run(jobs, files):
    prov = active()
    if not prov:
        return None
    job = tempfile.mkdtemp(prefix="studio-cloud-tx-")
    try:
        for j, (fn, src, as_is) in zip(jobs, files):
            dst = os.path.join(job, fn)
            shutil.copyfile(src, dst) if as_is else _wav(src, dst)
            j["file"] = fn
        with open(os.path.join(job, "job.json"), "w", encoding="utf-8") as f:
            json.dump({"jobs": jobs}, f)
        print(f"cloud: Whisper on {prov.name} for {len(jobs)} piece{'s' if len(jobs) != 1 else ''}", file=sys.stderr, flush=True)
        res = prov.run("whisper", job, timeout=900)
        return res["results"]
    except Exception as e:
        print(f"note: cloud Whisper did not run ({e}); transcribing on this machine", file=sys.stderr, flush=True)
        return None
    finally:
        shutil.rmtree(job, ignore_errors=True)


def plain(files, model, opts):
    """kit/tx.py: one transcribe() per file with opts; {basename: words} or None."""
    jobs = [{"model": model, "kind": "plain", "opts": opts} for _ in files]
    res = _run(jobs, [(f"p{i}.wav", f, False) for i, f in enumerate(files)])
    return None if res is None else {os.path.basename(f): r["words"] for f, r in zip(files, res)}


def chunks(wavs, model, t0s, hints):
    """kit/studio/tx_chunks.py: each 16 kHz chunk WAV read with read_chunk(); [(words, dense)] or None."""
    jobs = [{"model": model, "kind": "chunk", "t0": t0, "hints": hints} for t0 in t0s]
    res = _run(jobs, [(f"c{i}.wav", w, True) for i, w in enumerate(wavs)])
    return None if res is None else [(r["words"], r["dense"]) for r in res]
