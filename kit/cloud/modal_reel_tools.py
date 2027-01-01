"""Modal backend for AIgent Studio viral reel tools (montage, silence trim, HTML presets, BiRefNet GPU restyle, assembly).
In:  job JSON file path via `modal run kit/cloud/modal_reel_tools.py --job-json <path>`
Out: rendered MP4/MOV on disk and JSON status file at job['resultOut']
"""
import json, os, re, subprocess, tempfile
from pathlib import Path
import modal

KIT = Path(__file__).resolve().parents[1]
APP_NAME = os.getenv("STUDIO_REEL_TOOLS_APP", "aigent-studio-reel-tools")
GPU, SCALEDOWN, W = ["L4", "A10"], 15, "/weights"
weights = modal.Volume.from_name("aigent-studio-weights", create_if_missing=True)
BRAND_TOKENS = json.loads((KIT / "hyperframes" / "brand-tokens.json").read_text(encoding="utf-8"))["ffmpeg"]

ffmpeg_image = modal.Image.debian_slim(python_version="3.12").apt_install("ffmpeg", "fonts-dejavu-core", "fonts-liberation")
browser_image = (modal.Image.debian_slim(python_version="3.12").apt_install("ffmpeg", "chromium", "fonts-liberation", "fonts-dejavu-core")
                 .pip_install("playwright==1.49.1").env({"PLAYWRIGHT_BROWSERS_PATH": "/usr/bin"}))
restyle_gpu_image = (modal.Image.debian_slim(python_version="3.12").apt_install("ffmpeg", "libgl1", "libglib2.0-0", "fonts-dejavu-core", "fonts-liberation")
                     .pip_install("onnxruntime-gpu[cuda,cudnn]==1.32.0", "opencv-python-headless==5.1.0.95", "numpy==2.5.5")
                     .add_local_file(str(KIT / "mask_refine.py"), "/kit/mask_refine.py")
                     .add_local_file(str(KIT / "cloud" / "lemo_shaders.py"), "/kit/lemo_shaders.py"))

app = modal.App(APP_NAME)
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
BIREFNET_URLS = {
    "birefnet-general-lite": "https://github.com/danielgatis/rembg/releases/download/v0.0.0/BiRefNet-general-bb_swin_v1_tiny-epoch_232.onnx",
    "birefnet-general": "https://github.com/danielgatis/rembg/releases/download/v0.0.0/BiRefNet-general-epoch_244.onnx",
    "birefnet-portrait": "https://github.com/danielgatis/rembg/releases/download/v0.0.0/BiRefNet-portrait-epoch_150.onnx",
}


def _txt(td: str, name: str, value: str) -> str:
    p = os.path.join(td, name + ".txt")
    Path(p).write_text(str(value), encoding="utf-8")
    return p


def _probe_duration(path: str) -> float:
    out = subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", path], text=True).strip()
    return float(out) if out else 0.0


def _has_audio(path: str) -> bool:
    return bool(subprocess.check_output(["ffprobe", "-v", "error", "-select_streams", "a", "-show_entries", "stream=codec_type", "-of", "csv=p=0", path], text=True).strip())


def _weights_file(name: str) -> str:
    import urllib.request
    p = f"{W}/birefnet/{name}.onnx"
    if not os.path.exists(p):
        try: weights.reload()
        except Exception: pass
    if not os.path.exists(p):
        os.makedirs(os.path.dirname(p), exist_ok=True)
        urllib.request.urlretrieve(BIREFNET_URLS[name], p + ".part")
        os.replace(p + ".part", p)
        weights.commit()
    return p


@app.function(image=ffmpeg_image, cpu=4, memory=4096, timeout=600, scaledown_window=SCALEDOWN)
def render_montage(clips: list[dict], opts: dict, colors: dict) -> bytes:
    width, height, fps = int(opts.get("width", 1080)), int(opts.get("height", 1920)), int(opts.get("fps", 30))
    clip_dur = float(opts.get("clipDuration", 0.5))
    credit = str(opts.get("credit", "Styles: Lemo-Opuscar by Lemomo (LemoLab) (CC BY 4.0)"))
    headline, show_labels = str(opts.get("headline", "")).strip(), bool(opts.get("showLabels", True))
    bg, acc, txt, mut = colors["bg"], colors["accent"], colors["text"], colors["muted"]

    with tempfile.TemporaryDirectory() as td:
        credit_f = _txt(td, "credit", credit)
        hl_f = _txt(td, "headline", headline) if headline else None
        segs = []
        for idx, item in enumerate(clips):
            src = os.path.join(td, f"in_{idx}.mp4")
            Path(src).write_bytes(item["bytes"])
            dur = _probe_duration(src)
            start = float(item.get("start", min(max(1.5, dur * 0.25), max(0.0, dur - clip_dur - 0.1))))
            seg = os.path.join(td, f"seg_{idx}.mp4")
            vf = [f"scale={width}:{height}:force_original_aspect_ratio=increase", f"crop={width}:{height}", f"fps={fps}", "format=yuv420p"]
            if show_labels:
                lbl_f = _txt(td, f"lbl_{idx}", str(item.get("name", item.get("slug", f"Style {idx+1}"))).upper())
                vf += [f"drawbox=x=48:y={height-210}:w=560:h=68:color={bg}@0.86:t=fill", f"drawbox=x=48:y={height-210}:w=8:h=68:color={acc}@1.0:t=fill",
                       f"drawtext=fontfile={FONT}:textfile={lbl_f}:expansion=none:x=72:y={height-192}:fontsize=34:fontcolor={txt}"]
            if hl_f:
                vf += [f"drawbox=x=48:y=160:w={width-96}:h=126:color={bg}@0.88:t=fill", f"drawbox=x=48:y=160:w=10:h=126:color={acc}@1.0:t=fill",
                       f"drawtext=fontfile={FONT}:textfile={hl_f}:expansion=none:x=82:y=194:fontsize=58:fontcolor={txt}"]
            vf += [f"drawbox=x=0:y={height-56}:w={width}:h=56:color={bg}@0.84:t=fill",
                   f"drawtext=fontfile={FONT}:textfile={credit_f}:expansion=none:x=(w-text_w)/2:y={height-38}:fontsize=20:fontcolor={mut}"]
            subprocess.run(["ffmpeg", "-y", "-ss", f"{start:.3f}", "-t", f"{clip_dur:.3f}", "-i", src, "-f", "lavfi", "-t", f"{clip_dur:.3f}", "-i", "anullsrc=r=48000:cl=stereo",
                            "-vf", ",".join(vf), "-map", "0:v:0", "-map", "1:a:0", "-c:v", "libx264", "-preset", "fast", "-crf", "19", "-c:a", "aac", "-b:a", "128k", "-shortest", seg],
                           check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
            segs.append(seg)
        concat_txt = os.path.join(td, "concat.txt")
        Path(concat_txt).write_text("".join(f"file '{p}'\n" for p in segs), encoding="utf-8")
        out_path = os.path.join(td, "montage.mp4")
        subprocess.run(["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", concat_txt, "-c", "copy", "-movflags", "+faststart", out_path], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
        return Path(out_path).read_bytes()


@app.function(image=ffmpeg_image, cpu=4, memory=4096, timeout=600, scaledown_window=SCALEDOWN)
def trim_video(video_bytes: bytes, plan: dict) -> dict:
    noise_db, min_silence, pad = float(plan.get("noiseDb", -35)), float(plan.get("minSilence", 0.35)), float(plan.get("pad", 0.08))
    trim_start, trim_end = float(plan.get("trimStart", 0.0)), float(plan.get("trimEnd", 0.0))
    r0, r1, remove_sil = plan.get("rangeStart"), plan.get("rangeEnd"), bool(plan.get("removeSilences", True))

    with tempfile.TemporaryDirectory() as td:
        src = os.path.join(td, "input.mp4")
        Path(src).write_bytes(video_bytes)
        total_dur, has_aud = _probe_duration(src), _has_audio(src)
        base_start = float(r0) if r0 is not None else 0.0
        base_end = min(total_dur, float(r1)) if r1 is not None else total_dur
        t0 = max(0.0, base_start + trim_start)
        t1 = max(t0 + 0.1, min(total_dur, base_end - trim_end))

        silences = []
        if remove_sil and has_aud:
            proc = subprocess.run(["ffmpeg", "-i", src, "-af", f"silencedetect=noise={noise_db}dB:d={min_silence}", "-f", "null", "-"], stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
            cur = None
            for line in proc.stderr.splitlines():
                ms, me = re.search(r"silence_start:\s*([0-9.]+)", line), re.search(r"silence_end:\s*([0-9.]+)", line)
                if ms: cur = float(ms.group(1))
                elif me and cur is not None: silences.append((cur, float(me.group(1)))); cur = None
            if cur is not None: silences.append((cur, total_dur))

        kept, removed, cursor = [], [], t0
        for s_a, s_b in silences:
            ca, cb = max(t0, s_a + pad), min(t1, s_b - pad)
            if cb - ca < 0.12: continue
            if ca > cursor + 0.05: kept.append((round(cursor, 3), round(ca, 3)))
            removed.append((round(ca, 3), round(cb, 3)))
            cursor = max(cursor, cb)
        if t1 > cursor + 0.05: kept.append((round(cursor, 3), round(t1, 3)))
        if not kept: kept = [(round(t0, 3), round(t1, 3))]

        filters, v_lbls, a_lbls = [], [], []
        for i, (a, b) in enumerate(kept):
            fade = min(0.015, max(0.05, b - a) / 4.0)
            filters.append(f"[0:v]trim=start={a}:end={b},setpts=PTS-STARTPTS[v{i}]"); v_lbls.append(f"[v{i}]")
            if has_aud:
                filters.append(f"[0:a]atrim=start={a}:end={b},asetpts=PTS-STARTPTS,afade=t=in:st=0:d={fade:.3f},afade=t=out:st={max(0.0, b-a-fade):.3f}:d={fade:.3f}[a{i}]"); a_lbls.append(f"[a{i}]")
        if has_aud:
            filters.append("".join(f"{v}{a}" for v, a in zip(v_lbls, a_lbls)) + f"concat=n={len(kept)}:v=1:a=1[vout][aout]")
            maps, a_enc = ["-map", "[vout]", "-map", "[aout]"], ["-c:a", "aac", "-b:a", "160k"]
        else:
            filters.append("".join(v_lbls) + f"concat=n={len(kept)}:v=1:a=0[vout]")
            maps, a_enc = ["-map", "[vout]"], []
        out_path = os.path.join(td, "trimmed.mp4")
        subprocess.run(["ffmpeg", "-y", "-i", src, "-filter_complex", ";".join(filters), *maps, "-c:v", "libx264", "-preset", "fast", "-crf", "19", "-pix_fmt", "yuv420p", *a_enc, "-movflags", "+faststart", out_path], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
        out_dur = _probe_duration(out_path)
        return {"bytes": Path(out_path).read_bytes(), "originalDuration": round(total_dur, 3), "trimmedDuration": round(out_dur, 3), "secondsSaved": round(max(0.0, total_dur - out_dur), 3), "kept": kept, "removed": removed}


@app.function(image=browser_image, cpu=4, memory=4096, timeout=600, scaledown_window=SCALEDOWN)
def render_html_preset(html: str, opts: dict) -> bytes:
    from playwright.sync_api import sync_playwright
    width, height, fps = int(opts.get("width", 1080)), int(opts.get("height", 1920)), int(opts.get("fps", 30))
    duration, transparent = float(opts.get("duration", 3.0)), bool(opts.get("transparent", False))
    total_frames = max(1, int(round(duration * fps)))
    with tempfile.TemporaryDirectory() as td:
        html_path, frames_dir = os.path.join(td, "index.html"), os.path.join(td, "frames")
        Path(html_path).write_text(html, encoding="utf-8")
        os.makedirs(frames_dir, exist_ok=True)
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path="/usr/bin/chromium", args=["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"])
            page = browser.new_page(viewport={"width": width, "height": height}, device_scale_factor=1)
            page.goto(f"file://{html_path}", wait_until="networkidle")
            page.wait_for_function("window.READY === true", timeout=15000)
            for fidx in range(total_frames):
                page.evaluate(f"if (window.render) window.render({fidx / fps:.5f});")
                page.screenshot(path=os.path.join(frames_dir, f"frame_{fidx:05d}.png"), omit_background=transparent)
            browser.close()
        out_path = os.path.join(td, "overlay.mov" if transparent else "card.mp4")
        cmd = (["ffmpeg", "-y", "-framerate", str(fps), "-i", os.path.join(frames_dir, "frame_%05d.png"), "-c:v", "prores_ks", "-profile:v", "4444", "-pix_fmt", "yuva444p10le", out_path] if transparent
               else ["ffmpeg", "-y", "-framerate", str(fps), "-i", os.path.join(frames_dir, "frame_%05d.png"), "-f", "lavfi", "-t", f"{duration:.3f}", "-i", "anullsrc=r=48000:cl=stereo",
                     "-c:v", "libx264", "-preset", "fast", "-crf", "18", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", "-shortest", "-movflags", "+faststart", out_path])
        subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
        return Path(out_path).read_bytes()


@app.function(image=restyle_gpu_image, gpu=GPU, volumes={W: weights}, timeout=900, scaledown_window=SCALEDOWN, max_containers=4)
def restyle_and_compare(video_bytes: bytes, opts: dict, colors: dict, ref_film_bytes: bytes | None = None) -> dict:
    import sys, cv2, onnxruntime as ort
    sys.path.insert(0, "/kit")
    import mask_refine as R
    from lemo_shaders import apply_lemo_style

    style_slug, style_name = str(opts.get("styleSlug", "cel-anime-80s")), str(opts.get("styleName", "80s Cel Anime"))
    max_sec, start_sec = float(opts.get("maxSeconds", 5.0)), float(opts.get("startSeconds", 0.0))
    width, height, fps = int(opts.get("width", 1080)), int(opts.get("height", 1920)), int(opts.get("fps", 24))
    make_sbs, layout = bool(opts.get("sideBySide", True)), str(opts.get("layout", "lr"))
    credit = str(opts.get("credit", "Styles: Lemo-Opuscar by Lemomo (LemoLab) (CC BY 4.0)"))
    bg, acc, txt, mut = colors["bg"], colors["accent"], colors["text"], colors["muted"]

    ort.preload_dlls()
    R.matte_weights = lambda m: _weights_file(R.MATTE_MODELS[m])
    matter = R.Matter("birefnet-portrait", provider="CUDAExecutionProvider")
    if matter.provider != "CUDAExecutionProvider":
        raise RuntimeError(f"Expected CUDAExecutionProvider on Modal GPU, got {matter.provider}")

    with tempfile.TemporaryDirectory() as td:
        src_raw, raw_norm = os.path.join(td, "src_raw.mp4"), os.path.join(td, "raw_norm.mp4")
        Path(src_raw).write_bytes(video_bytes)
        subprocess.run(["ffmpeg", "-y", "-ss", f"{start_sec:.3f}", "-t", f"{max_sec:.3f}", "-i", src_raw,
                        "-vf", f"scale={width}:{height}:force_original_aspect_ratio=increase,crop={width}:{height},fps={fps},format=yuv420p",
                        "-c:v", "libx264", "-preset", "fast", "-crf", "18", "-c:a", "aac", "-b:a", "160k", raw_norm], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
        ref_palette = None
        if ref_film_bytes:
            ref_path = os.path.join(td, "ref.mp4"); Path(ref_path).write_bytes(ref_film_bytes)
            rcap = cv2.VideoCapture(ref_path); rcap.set(cv2.CAP_PROP_POS_MSEC, 2500); ok, rframe = rcap.read(); rcap.release()
            if ok and rframe is not None: ref_palette = rframe.reshape(-1, 3).mean(axis=0).tolist()

        cap, styled_no_audio = cv2.VideoCapture(raw_norm), os.path.join(td, "styled_no_audio.mp4")
        writer = cv2.VideoWriter(styled_no_audio, cv2.VideoWriter_fourcc(*"mp4v"), fps, (width, height))
        frames_done = 0
        while True:
            ok, bgr = cap.read()
            if not ok: break
            matte_f, _ = R.matte_raw_boxed(matter, cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB), None)
            writer.write(apply_lemo_style(bgr, matte_f, style_slug, ref_palette))
            frames_done += 1
        cap.release(); writer.release()

        has_aud, credit_f = _has_audio(raw_norm), _txt(td, "credit", credit)
        styled_out = os.path.join(td, "styled.mp4")
        cvf = f"drawbox=x=0:y={height-54}:w={width}:h=54:color={bg}@0.82:t=fill,drawtext=fontfile={FONT}:textfile={credit_f}:expansion=none:x=(w-text_w)/2:y={height-36}:fontsize=20:fontcolor={mut}"
        subprocess.run(["ffmpeg", "-y", "-i", styled_no_audio, "-i", raw_norm, "-vf", cvf, "-map", "0:v:0", *(["-map", "1:a:0"] if has_aud else []),
                        "-c:v", "libx264", "-preset", "fast", "-crf", "19", "-pix_fmt", "yuv420p", *(["-c:a", "aac", "-b:a", "160k"] if has_aud else []), "-shortest", "-movflags", "+faststart", styled_out],
                       check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
        result = {"styledBytes": Path(styled_out).read_bytes(), "frames": frames_done, "matteModel": "birefnet-portrait (best)", "provider": matter.provider}
        if make_sbs:
            sbs_out, raw_f = os.path.join(td, "sbs.mp4"), _txt(td, "raw", "RAW")
            fin_f = _txt(td, "fin", style_name.upper() if layout == "tb" else "FINISHED")
            hw, hh = width // 2, height // 2
            fc = (f"[0:v]scale={width}:{hh}:force_original_aspect_ratio=increase,crop={width}:{hh},drawbox=x=36:y=36:w=150:h=58:color={bg}@0.88:t=fill,drawtext=fontfile={FONT}:textfile={raw_f}:expansion=none:x=64:y=50:fontsize=34:fontcolor={txt}[a];"
                  f"[1:v]scale={width}:{hh}:force_original_aspect_ratio=increase,crop={width}:{hh},drawbox=x=36:y=36:w=360:h=58:color={bg}@0.88:t=fill,drawbox=x=36:y=36:w=8:h=58:color={acc}@1.0:t=fill,drawtext=fontfile={FONT}:textfile={fin_f}:expansion=none:x=60:y=50:fontsize=30:fontcolor={acc}[b];"
                  f"[a][b]vstack=inputs=2,drawbox=x=0:y={hh-3}:w={width}:h=6:color={acc}@1.0:t=fill,{cvf}[vout]" if layout == "tb"
                  else f"[0:v]scale={hw}:{height}:force_original_aspect_ratio=increase,crop={hw}:{height},drawbox=x=28:y=120:w=140:h=60:color={bg}@0.88:t=fill,drawtext=fontfile={FONT}:textfile={raw_f}:expansion=none:x=56:y=135:fontsize=34:fontcolor={txt}[a];"
                       f"[1:v]scale={hw}:{height}:force_original_aspect_ratio=increase,crop={hw}:{height},drawbox=x=28:y=120:w=240:h=60:color={bg}@0.88:t=fill,drawbox=x=28:y=120:w=8:h=60:color={acc}@1.0:t=fill,drawtext=fontfile={FONT}:textfile={fin_f}:expansion=none:x=52:y=135:fontsize=34:fontcolor={acc}[b];"
                       f"[a][b]hstack=inputs=2,drawbox=x={hw-3}:y=0:w=6:h={height}:color={acc}@1.0:t=fill,{cvf}[vout]")
            subprocess.run(["ffmpeg", "-y", "-i", raw_norm, "-i", styled_no_audio, "-filter_complex", fc, "-map", "[vout]", *(["-map", "0:a:0"] if has_aud else []),
                            "-c:v", "libx264", "-preset", "fast", "-crf", "19", "-pix_fmt", "yuv420p", *(["-c:a", "aac", "-b:a", "160k"] if has_aud else []), "-shortest", "-movflags", "+faststart", sbs_out],
                           check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
            result["sideBySideBytes"] = Path(sbs_out).read_bytes()
        return result


@app.function(image=ffmpeg_image, cpu=4, memory=4096, timeout=600, scaledown_window=SCALEDOWN)
def assemble_reel(segments: list[dict], opts: dict) -> bytes:
    width, height, fps = int(opts.get("width", 1080)), int(opts.get("height", 1920)), int(opts.get("fps", 30))
    with tempfile.TemporaryDirectory() as td:
        norm_paths = []
        for idx, seg in enumerate(segments):
            src, out_seg = os.path.join(td, f"in_{idx}.mp4"), os.path.join(td, f"norm_{idx}.mp4")
            Path(src).write_bytes(seg["bytes"])
            dur, has_aud, ov_bytes = _probe_duration(src), _has_audio(src), seg.get("overlayBytes")
            inputs = ["-i", src]
            if ov_bytes:
                ov = os.path.join(td, f"ov_{idx}.mov"); Path(ov).write_bytes(ov_bytes); inputs += ["-i", ov]
            if not has_aud:
                inputs += ["-f", "lavfi", "-t", f"{dur:.3f}", "-i", "anullsrc=r=48000:cl=stereo"]
            a_map = "0:a:0" if has_aud else f"{2 if ov_bytes else 1}:a:0"
            v_args = (["-filter_complex", f"[0:v]scale={width}:{height}:force_original_aspect_ratio=increase,crop={width}:{height},fps={fps},format=rgba[b];[1:v]scale={width}:{height},fps={fps},format=rgba[o];[b][o]overlay=0:0:shortest=0,format=yuv420p[vout]", "-map", "[vout]"]
                      if ov_bytes else ["-vf", f"scale={width}:{height}:force_original_aspect_ratio=increase,crop={width}:{height},fps={fps},format=yuv420p", "-map", "0:v:0"])
            subprocess.run(["ffmpeg", "-y", *inputs, *v_args, "-map", a_map, "-c:v", "libx264", "-preset", "fast", "-crf", "19", "-c:a", "aac", "-ar", "48000", "-ac", "2", "-b:a", "160k", "-t", f"{dur:.3f}", out_seg],
                           check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
            norm_paths.append(out_seg)
        concat_txt, raw_concat, final_out = os.path.join(td, "concat.txt"), os.path.join(td, "raw.mp4"), os.path.join(td, "final.mp4")
        Path(concat_txt).write_text("".join(f"file '{p}'\n" for p in norm_paths), encoding="utf-8")
        subprocess.run(["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", concat_txt, "-c", "copy", raw_concat], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
        subprocess.run(["ffmpeg", "-y", "-i", raw_concat, "-c:v", "copy", "-af", "loudnorm=I=-14:TP=-1.5:LRA=11", "-c:a", "aac", "-ar", "48000", "-ac", "2", "-b:a", "160k", "-movflags", "+faststart", final_out], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
        return Path(final_out).read_bytes()


def _emit(job: dict, payload: dict):
    text = json.dumps(payload)
    if job.get("resultOut"): Path(job["resultOut"]).write_text(text, encoding="utf-8")
    print(text)


@app.local_entrypoint()
def main(job_json: str):
    job = json.loads(Path(job_json).read_text(encoding="utf-8"))
    op = job["op"]
    if op == "montage":
        clips = [{"slug": c["slug"], "name": c["name"], "bytes": Path(c["path"]).read_bytes(), **({"start": c["start"]} if "start" in c else {})} for c in job["clips"]]
        out_bytes = render_montage.remote(clips, job["opts"], BRAND_TOKENS)
        Path(job["out"]).parent.mkdir(parents=True, exist_ok=True); Path(job["out"]).write_bytes(out_bytes)
        _emit(job, {"ok": True, "op": op, "out": job["out"], "bytes": len(out_bytes)})
    elif op == "trim":
        res = trim_video.remote(Path(job["input"]).read_bytes(), job["plan"])
        Path(job["out"]).parent.mkdir(parents=True, exist_ok=True); Path(job["out"]).write_bytes(res["bytes"])
        _emit(job, {**{k: v for k, v in res.items() if k != "bytes"}, "ok": True, "op": op, "out": job["out"], "bytes": len(res["bytes"])})
    elif op == "html_preset":
        out_bytes = render_html_preset.remote(Path(job["htmlPath"]).read_text(encoding="utf-8"), job["opts"])
        Path(job["out"]).parent.mkdir(parents=True, exist_ok=True); Path(job["out"]).write_bytes(out_bytes)
        _emit(job, {"ok": True, "op": op, "out": job["out"], "bytes": len(out_bytes)})
    elif op == "restyle":
        ref_bytes = Path(job["refFilm"]).read_bytes() if job.get("refFilm") else None
        res = restyle_and_compare.remote(Path(job["input"]).read_bytes(), job["opts"], BRAND_TOKENS, ref_bytes)
        Path(job["out"]).parent.mkdir(parents=True, exist_ok=True); Path(job["out"]).write_bytes(res["styledBytes"])
        meta = {"ok": True, "op": op, "out": job["out"], "bytes": len(res["styledBytes"]), "frames": res["frames"], "matteModel": res["matteModel"], "provider": res["provider"]}
        if job.get("sideBySideOut") and "sideBySideBytes" in res:
            Path(job["sideBySideOut"]).parent.mkdir(parents=True, exist_ok=True); Path(job["sideBySideOut"]).write_bytes(res["sideBySideBytes"])
            meta.update({"sideBySideOut": job["sideBySideOut"], "sideBySideBytes": len(res["sideBySideBytes"])})
        _emit(job, meta)
    elif op == "assemble":
        segs = [{"bytes": Path(s["path"]).read_bytes(), **({"overlayBytes": Path(s["overlayPath"]).read_bytes()} if s.get("overlayPath") else {})} for s in job["segments"]]
        out_bytes = assemble_reel.remote(segs, job["opts"])
        Path(job["out"]).parent.mkdir(parents=True, exist_ok=True); Path(job["out"]).write_bytes(out_bytes)
        _emit(job, {"ok": True, "op": op, "out": job["out"], "bytes": len(out_bytes)})
    else:
        raise ValueError(f"Unknown op: {op}")
