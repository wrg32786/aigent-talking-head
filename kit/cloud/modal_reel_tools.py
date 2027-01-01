"""Modal backend for AIgent Studio's viral reel tools:
- Lemo-Opuscar fast-cut style montage (CPU FFmpeg)
- Plain-English FFmpeg silence / dead-air trim (CPU FFmpeg)
- HyperFrames brand preset HTML-to-video renderer (CPU Chromium + Playwright + FFmpeg)
- Lemo clip restyle + raw-vs-finished side-by-side (GPU L4/A10 + BiRefNet 'best' portrait mask from aigent-studio-weights)
- One-command Reel Recipe final assembly (CPU FFmpeg, -14 LUFS loudness)

Run locally via kit/cloud/reel_modal_client.mjs (which executes `modal run`), keeping all heavy work off the local box.
"""
import json
import os
import re
import subprocess
import tempfile
from pathlib import Path
import modal

KIT = Path(__file__).resolve().parents[1]
APP_NAME = os.getenv("STUDIO_REEL_TOOLS_APP", "aigent-studio-reel-tools")
GPU = ["L4", "A10"]
SCALEDOWN = 15
W = "/weights"
weights = modal.Volume.from_name("aigent-studio-weights", create_if_missing=True)

ffmpeg_image = (
    modal.Image.debian_slim(python_version="3.12")
    .apt_install("ffmpeg", "fonts-dejavu-core", "fonts-liberation")
)

browser_image = (
    modal.Image.debian_slim(python_version="3.12")
    .apt_install("ffmpeg", "chromium", "fonts-liberation", "fonts-dejavu-core")
    .pip_install("playwright==1.49.1")
    .env({"PLAYWRIGHT_BROWSERS_PATH": "/usr/bin"})
)

restyle_gpu_image = (
    modal.Image.debian_slim(python_version="3.12")
    .apt_install("ffmpeg", "libgl1", "libglib2.0-0", "fonts-dejavu-core", "fonts-liberation")
    .pip_install("onnxruntime-gpu[cuda,cudnn]==1.32.0", "opencv-python-headless==5.1.0.95", "numpy==2.5.5")
    .add_local_file(str(KIT / "mask_refine.py"), "/kit/mask_refine.py")
)

app = modal.App(APP_NAME)

BIREFNET_URLS = {
    "birefnet-general-lite": "https://github.com/danielgatis/rembg/releases/download/v0.0.0/BiRefNet-general-bb_swin_v1_tiny-epoch_232.onnx",
    "birefnet-general": "https://github.com/danielgatis/rembg/releases/download/v0.0.0/BiRefNet-general-epoch_244.onnx",
    "birefnet-portrait": "https://github.com/danielgatis/rembg/releases/download/v0.0.0/BiRefNet-portrait-epoch_150.onnx",
}


def _esc_drawtext(text: str) -> str:
    return (
        str(text)
        .replace("\\", "\\\\")
        .replace(":", "\\:")
        .replace("'", "\\'")
        .replace("%", "\\%")
    )


def _probe_duration(path: str) -> float:
    out = subprocess.check_output(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", path],
        text=True,
    ).strip()
    return float(out) if out else 0.0


def _has_audio(path: str) -> bool:
    out = subprocess.check_output(
        ["ffprobe", "-v", "error", "-select_streams", "a", "-show_entries", "stream=codec_type", "-of", "csv=p=0", path],
        text=True,
    ).strip()
    return bool(out)


def _weights_file(name: str) -> str:
    import urllib.request
    p = f"{W}/birefnet/{name}.onnx"
    if not os.path.exists(p):
        try:
            weights.reload()
        except Exception:
            pass
    if not os.path.exists(p):
        os.makedirs(os.path.dirname(p), exist_ok=True)
        urllib.request.urlretrieve(BIREFNET_URLS[name], p + ".part")
        os.replace(p + ".part", p)
        weights.commit()
    return p


@app.function(image=ffmpeg_image, cpu=4, memory=4096, timeout=600, scaledown_window=SCALEDOWN)
def render_montage(clips: list[dict], opts: dict) -> bytes:
    """Build a vertical 1080x1920 (or 1080x1350) fast-cut montage from N Lemo style clips with CC BY 4.0 credit."""
    width = int(opts.get("width", 1080))
    height = int(opts.get("height", 1920))
    fps = int(opts.get("fps", 30))
    clip_dur = float(opts.get("clipDuration", 0.5))
    credit = str(opts.get("credit", "Styles: Lemo-Opuscar by Lemomo (LemoLab) (CC BY 4.0)"))
    headline = str(opts.get("headline", "")).strip()
    show_labels = bool(opts.get("showLabels", True))
    font = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"

    with tempfile.TemporaryDirectory() as td:
        seg_paths = []
        for idx, item in enumerate(clips):
            src = os.path.join(td, f"in_{idx}.mp4")
            Path(src).write_bytes(item["bytes"])
            dur = _probe_duration(src)
            start = float(item.get("start", min(max(1.5, dur * 0.25), max(0.0, dur - clip_dur - 0.1))))
            label = str(item.get("name", item.get("slug", f"Style {idx+1}"))).upper()
            seg = os.path.join(td, f"seg_{idx}.mp4")

            vf_parts = [
                f"scale={width}:{height}:force_original_aspect_ratio=increase",
                f"crop={width}:{height}",
                f"fps={fps}",
                "format=yuv420p",
            ]
            if show_labels:
                vf_parts.append(
                    f"drawbox=x=48:y={height-210}:w=560:h=68:color=0x0b0907@0.86:t=fill"
                )
                vf_parts.append(
                    f"drawbox=x=48:y={height-210}:w=8:h=68:color=0x65f4df@1.0:t=fill"
                )
                vf_parts.append(
                    f"drawtext=fontfile={font}:text='{_esc_drawtext(label)}':x=72:y={height-192}:fontsize=34:fontcolor=0xf1e8dc"
                )
            if headline:
                vf_parts.append(
                    f"drawbox=x=48:y=160:w={width-96}:h=126:color=0x0b0907@0.88:t=fill"
                )
                vf_parts.append(
                    f"drawbox=x=48:y=160:w=10:h=126:color=0x65f4df@1.0:t=fill"
                )
                vf_parts.append(
                    f"drawtext=fontfile={font}:text='{_esc_drawtext(headline)}':x=82:y=194:fontsize=58:fontcolor=0xf1e8dc"
                )
            # Mandatory CC BY 4.0 credit bar
            vf_parts.append(
                f"drawbox=x=0:y={height-56}:w={width}:h=56:color=0x0b0907@0.84:t=fill"
            )
            vf_parts.append(
                f"drawtext=fontfile={font}:text='{_esc_drawtext(credit)}':x=(w-text_w)/2:y={height-38}:fontsize=20:fontcolor=0xa39585"
            )

            cmd = [
                "ffmpeg", "-y", "-ss", f"{start:.3f}", "-t", f"{clip_dur:.3f}", "-i", src,
                "-f", "lavfi", "-t", f"{clip_dur:.3f}", "-i", "anullsrc=r=48000:cl=stereo",
                "-vf", ",".join(vf_parts),
                "-map", "0:v:0", "-map", "1:a:0",
                "-c:v", "libx264", "-preset", "fast", "-crf", "19",
                "-c:a", "aac", "-b:a", "128k", "-shortest", seg,
            ]
            subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
            seg_paths.append(seg)

        concat_txt = os.path.join(td, "concat.txt")
        with open(concat_txt, "w") as f:
            for p in seg_paths:
                f.write(f"file '{p}'\n")

        out_path = os.path.join(td, "montage.mp4")
        subprocess.run(
            ["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", concat_txt, "-c", "copy", "-movflags", "+faststart", out_path],
            check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE,
        )
        return Path(out_path).read_bytes()


@app.function(image=ffmpeg_image, cpu=4, memory=4096, timeout=600, scaledown_window=SCALEDOWN)
def trim_video(video_bytes: bytes, plan: dict) -> dict:
    """Detect silences / dead air and trim with smooth 15ms audio micro-fades on Modal."""
    noise_db = float(plan.get("noiseDb", -35))
    min_silence = float(plan.get("minSilence", 0.35))
    pad = float(plan.get("pad", 0.08))
    trim_start = float(plan.get("trimStart", 0.0))
    trim_end = float(plan.get("trimEnd", 0.0))
    range_start = plan.get("rangeStart")
    range_end = plan.get("rangeEnd")
    remove_silences = bool(plan.get("removeSilences", True))

    with tempfile.TemporaryDirectory() as td:
        src = os.path.join(td, "input.mp4")
        Path(src).write_bytes(video_bytes)
        total_dur = _probe_duration(src)
        t0 = float(range_start) if range_start is not None else max(0.0, trim_start)
        t1 = float(range_end) if range_end is not None else max(t0 + 0.2, total_dur - trim_end)
        t1 = min(total_dur, t1)

        silences = []
        has_aud = _has_audio(src)
        if remove_silences and has_aud:
            proc = subprocess.run(
                ["ffmpeg", "-i", src, "-af", f"silencedetect=noise={noise_db}dB:d={min_silence}", "-f", "null", "-"],
                stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True,
            )
            cur_start = None
            for line in proc.stderr.splitlines():
                m_s = re.search(r"silence_start:\s*([0-9.]+)", line)
                m_e = re.search(r"silence_end:\s*([0-9.]+)", line)
                if m_s:
                    cur_start = float(m_s.group(1))
                elif m_e and cur_start is not None:
                    silences.append((cur_start, float(m_e.group(1))))
                    cur_start = None
            if cur_start is not None:
                silences.append((cur_start, total_dur))

        # Compute kept speech intervals inside [t0, t1]
        kept = []
        removed = []
        cursor = t0
        for s_start, s_end in silences:
            cut_a = max(t0, s_start + pad)
            cut_b = min(t1, s_end - pad)
            if cut_b - cut_a < 0.12:
                continue
            if cut_a > cursor + 0.05:
                kept.append((round(cursor, 3), round(cut_a, 3)))
            removed.append((round(cut_a, 3), round(cut_b, 3)))
            cursor = max(cursor, cut_b)
        if t1 > cursor + 0.05:
            kept.append((round(cursor, 3), round(t1, 3)))
        if not kept:
            kept = [(round(t0, 3), round(t1, 3))]

        # Build FFmpeg filter_complex with 15ms audio micro-fades per kept segment
        filters = []
        labels = []
        for i, (a, b) in enumerate(kept):
            seg_len = max(0.05, b - a)
            fade = min(0.015, seg_len / 4.0)
            filters.append(f"[0:v]trim=start={a}:end={b},setpts=PTS-STARTPTS[v{i}]")
            labels.append(f"[v{i}]")
            if has_aud:
                filters.append(
                    f"[0:a]atrim=start={a}:end={b},asetpts=PTS-STARTPTS,"
                    f"afade=t=in:st=0:d={fade:.3f},afade=t=out:st={max(0.0, seg_len-fade):.3f}:d={fade:.3f}[a{i}]"
                )
                labels.append(f"[a{i}]")

        if has_aud:
            filters.append(f"{''.join(labels)}concat=n={len(kept)}:v=1:a=1[vout][aout]")
            maps = ["-map", "[vout]", "-map", "[aout]"]
        else:
            filters.append(f"{''.join(labels)}concat=n={len(kept)}:v=1:a=0[vout]")
            maps = ["-map", "[vout]"]

        out_path = os.path.join(td, "trimmed.mp4")
        subprocess.run(
            [
                "ffmpeg", "-y", "-i", src,
                "-filter_complex", ";".join(filters),
                *maps,
                "-c:v", "libx264", "-preset", "fast", "-crf", "19", "-pix_fmt", "yuv420p",
                *(["-c:a", "aac", "-b:a", "160k"] if has_aud else []),
                "-movflags", "+faststart", out_path,
            ],
            check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE,
        )
        out_dur = _probe_duration(out_path)
        return {
            "bytes": Path(out_path).read_bytes(),
            "originalDuration": round(total_dur, 3),
            "trimmedDuration": round(out_dur, 3),
            "secondsSaved": round(max(0.0, total_dur - out_dur), 3),
            "kept": kept,
            "removed": removed,
        }


@app.function(image=browser_image, cpu=4, memory=4096, timeout=600, scaledown_window=SCALEDOWN)
def render_html_preset(html: str, opts: dict) -> bytes:
    """Render a HyperFrames brand preset HTML page deterministically via Chromium + FFmpeg on Modal."""
    from playwright.sync_api import sync_playwright

    width = int(opts.get("width", 1080))
    height = int(opts.get("height", 1920))
    fps = int(opts.get("fps", 30))
    duration = float(opts.get("duration", 3.0))
    transparent = bool(opts.get("transparent", False))
    total_frames = max(1, int(round(duration * fps)))

    with tempfile.TemporaryDirectory() as td:
        html_path = os.path.join(td, "index.html")
        Path(html_path).write_text(html, encoding="utf-8")
        frames_dir = os.path.join(td, "frames")
        os.makedirs(frames_dir, exist_ok=True)

        with sync_playwright() as p:
            browser = p.chromium.launch(
                executable_path="/usr/bin/chromium",
                args=["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
            )
            page = browser.new_page(viewport={"width": width, "height": height}, device_scale_factor=1)
            page.goto(f"file://{html_path}", wait_until="networkidle")
            page.wait_for_function("window.READY === true", timeout=15000)

            for fidx in range(total_frames):
                t = fidx / fps
                page.evaluate(f"if (window.render) window.render({t:.5f});")
                page.screenshot(
                    path=os.path.join(frames_dir, f"frame_{fidx:05d}.png"),
                    omit_background=transparent,
                )
            browser.close()

        if transparent:
            out_path = os.path.join(td, "overlay.mov")
            cmd = [
                "ffmpeg", "-y", "-framerate", str(fps),
                "-i", os.path.join(frames_dir, "frame_%05d.png"),
                "-c:v", "prores_ks", "-profile:v", "4444", "-pix_fmt", "yuva444p10le",
                out_path,
            ]
        else:
            out_path = os.path.join(td, "card.mp4")
            cmd = [
                "ffmpeg", "-y", "-framerate", str(fps),
                "-i", os.path.join(frames_dir, "frame_%05d.png"),
                "-f", "lavfi", "-t", f"{duration:.3f}", "-i", "anullsrc=r=48000:cl=stereo",
                "-c:v", "libx264", "-preset", "fast", "-crf", "18", "-pix_fmt", "yuv420p",
                "-c:a", "aac", "-b:a", "128k", "-shortest", "-movflags", "+faststart",
                out_path,
            ]
        subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
        return Path(out_path).read_bytes()


def _apply_lemo_style(frame_bgr, mask_f, style_slug: str, ref_palette=None):
    """Apply a clean, distinct Lemo-inspired visual treatment using BiRefNet foreground/background separation."""
    import cv2
    import numpy as np

    h, w = frame_bgr.shape[:2]
    m = np.clip(mask_f, 0.0, 1.0)[..., None]

    if style_slug == "blueprint":
        gray = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2GRAY)
        edges = cv2.Canny(cv2.GaussianBlur(gray, (3, 3), 0), 50, 140)
        bg = np.full_like(frame_bgr, (108, 52, 16))  # classic cyanotype BGR
        # Technical grid on background
        bg[::40, :] = np.clip(bg[::40, :].astype(np.int16) + 28, 0, 255).astype(np.uint8)
        bg[:, ::40] = np.clip(bg[:, ::40].astype(np.int16) + 28, 0, 255).astype(np.uint8)
        fg_tinted = np.zeros_like(frame_bgr)
        fg_tinted[..., 0] = np.clip(gray.astype(np.float32) * 1.15 + 45, 0, 255)
        fg_tinted[..., 1] = np.clip(gray.astype(np.float32) * 0.92 + 25, 0, 255)
        fg_tinted[..., 2] = np.clip(gray.astype(np.float32) * 0.55 + 10, 0, 255)
        fg_tinted[edges > 0] = (250, 248, 240)
        bg_edges = cv2.dilate(edges, np.ones((2, 2), np.uint8))
        bg[bg_edges > 0] = (220, 210, 180)
        out = (fg_tinted * m + bg * (1.0 - m)).astype(np.uint8)
        return out

    if style_slug == "chalkboard":
        gray = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2GRAY)
        edges = cv2.Canny(cv2.GaussianBlur(gray, (3, 3), 0), 45, 130)
        bg = np.full_like(frame_bgr, (34, 40, 30))  # dark slate green-black
        chalk = np.stack([gray, gray, gray], axis=-1).astype(np.float32) * 0.72 + 22
        chalk[edges > 0] = (223, 244, 101)  # teal chalk accent BGR for #65f4df
        bg[edges > 0] = (210, 215, 205)
        return np.clip(chalk * m + bg * (1.0 - m), 0, 255).astype(np.uint8)

    if style_slug == "ascii-crt":
        small = cv2.resize(frame_bgr, (max(48, w // 6), max(48, h // 6)), interpolation=cv2.INTER_LINEAR)
        pix = cv2.resize(small, (w, h), interpolation=cv2.INTER_NEAREST)
        gray = cv2.cvtColor(pix, cv2.COLOR_BGR2GRAY).astype(np.float32)
        crt = np.zeros_like(frame_bgr, dtype=np.float32)
        crt[..., 0] = np.clip(gray * 0.92, 0, 255)
        crt[..., 1] = np.clip(gray * 1.15, 0, 255)
        crt[..., 2] = np.clip(gray * 0.42, 0, 255)
        crt[::3, :, :] *= 0.62  # CRT scanlines
        bg = crt * 0.35
        return np.clip(crt * m + bg * (1.0 - m), 0, 255).astype(np.uint8)

    if style_slug in ("comic-history", "engraving"):
        smooth = cv2.bilateralFilter(frame_bgr, 7, 60, 60)
        quant = (smooth // 42) * 42 + 21
        gray = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2GRAY)
        edges = cv2.adaptiveThreshold(cv2.medianBlur(gray, 5), 255, cv2.ADAPTIVE_THRESH_MEAN_C, cv2.THRESH_BINARY, 9, 6)
        ink = cv2.bitwise_and(quant, quant, mask=edges)
        if style_slug == "engraving":
            g = cv2.cvtColor(ink, cv2.COLOR_BGR2GRAY)
            paper = np.stack([g * 0.85 + 28, g * 0.93 + 26, g * 0.98 + 24], axis=-1)
            return np.clip(paper, 0, 255).astype(np.uint8)
        bg = cv2.GaussianBlur(ink, (15, 15), 0)
        return np.clip(ink * m + (bg * 0.68) * (1.0 - m), 0, 255).astype(np.uint8)

    if style_slug == "dark-documentary":
        lab = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2LAB).astype(np.float32)
        lab[..., 0] = np.clip((lab[..., 0] - 128) * 1.22 + 118, 0, 255)
        graded = cv2.cvtColor(lab.astype(np.uint8), cv2.COLOR_LAB2BGR).astype(np.float32)
        # Cool dark background, warm crisp foreground
        bg = graded.copy()
        bg[..., 0] = np.clip(bg[..., 0] * 0.95 + 14, 0, 255)
        bg[..., 1] = np.clip(bg[..., 1] * 0.78 + 6, 0, 255)
        bg[..., 2] = np.clip(bg[..., 2] * 0.52, 0, 255)
        bg = cv2.GaussianBlur(bg.astype(np.uint8), (21, 21), 0).astype(np.float32) * 0.62
        return np.clip(graded * m + bg * (1.0 - m), 0, 255).astype(np.uint8)

    # Default / cel-anime-80s / general Lemo style:
    # Cel-quantized foreground with backlit teal/neon rim + stylized atmospheric background
    smooth = cv2.bilateralFilter(frame_bgr, 7, 55, 55)
    cel_fg = ((smooth // 28) * 28 + 14).astype(np.float32)
    gray = cv2.cvtColor(smooth, cv2.COLOR_BGR2GRAY)
    edges = cv2.Canny(gray, 55, 150)
    cel_fg[edges > 0] = cel_fg[edges > 0] * 0.35

    # Backlit rim around the BiRefNet portrait edge
    m_u8 = (np.clip(mask_f, 0.0, 1.0) * 255).astype(np.uint8)
    dil = cv2.dilate(m_u8, np.ones((9, 9), np.uint8))
    rim = np.clip(dil.astype(np.float32) - m_u8.astype(np.float32), 0, 255) / 255.0

    bg = cv2.GaussianBlur(frame_bgr, (25, 25), 0).astype(np.float32) * 0.45
    if ref_palette is not None:
        # Blend background toward the Lemo reference film's dominant color palette
        pal = np.array(ref_palette, dtype=np.float32).reshape(1, 1, 3)
        bg = bg * 0.45 + pal * 0.55
    else:
        bg[..., 0] = np.clip(bg[..., 0] * 1.15 + 32, 0, 255)
        bg[..., 1] = np.clip(bg[..., 1] * 0.90 + 18, 0, 255)
        bg[..., 2] = np.clip(bg[..., 2] * 0.65 + 10, 0, 255)

    out = cel_fg * m + bg * (1.0 - m)
    # Add subtle #65f4df backlit cel glow on the silhouette rim (BGR: 223, 244, 101)
    rim_color = np.array([223.0, 244.0, 101.0]).reshape(1, 1, 3)
    out = np.clip(out + rim[..., None] * rim_color * 0.55, 0, 255)
    # Subtle 80s CRT scanlines for cel-anime-80s
    if style_slug == "cel-anime-80s":
        out[::4, :, :] *= 0.92
    return out.astype(np.uint8)


@app.function(image=restyle_gpu_image, gpu=GPU, volumes={W: weights}, timeout=900, scaledown_window=SCALEDOWN, max_containers=4)
def restyle_and_compare(video_bytes: bytes, opts: dict, ref_film_bytes: bytes | None = None) -> dict:
    """Restyle a talking-head clip on Modal GPU using BiRefNet 'best' portrait matte + Lemo style shader.
    Optionally builds a raw-vs-finished side-by-side comparison clip.
    """
    import sys
    import cv2
    import onnxruntime as ort

    sys.path.insert(0, "/kit")
    import mask_refine as R

    style_slug = str(opts.get("styleSlug", "cel-anime-80s"))
    style_name = str(opts.get("styleName", style_slug))
    max_sec = float(opts.get("maxSeconds", 6.0))
    start_sec = float(opts.get("startSeconds", 0.0))
    width = int(opts.get("width", 1080))
    height = int(opts.get("height", 1920))
    fps = int(opts.get("fps", 24))
    make_sbs = bool(opts.get("sideBySide", True))
    layout = str(opts.get("layout", "lr"))  # lr (left/right) or tb (top/bottom)
    credit = str(opts.get("credit", "Style: Lemo-Opuscar by Lemomo (LemoLab) (CC BY 4.0)"))
    font = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"

    # Best BiRefNet portrait mask on GPU (reusing aigent-studio-weights Volume)
    ort.preload_dlls()
    R.matte_weights = lambda m: _weights_file(R.MATTE_MODELS[m])
    matter = R.Matter("birefnet-portrait", provider="CUDAExecutionProvider")
    if matter.provider != "CUDAExecutionProvider":
        raise RuntimeError(f"Expected CUDAExecutionProvider on Modal GPU, got {matter.provider}")

    with tempfile.TemporaryDirectory() as td:
        src_raw = os.path.join(td, "src_raw.mp4")
        Path(src_raw).write_bytes(video_bytes)

        # Extract normalized raw slice at target resolution
        raw_norm = os.path.join(td, "raw_norm.mp4")
        subprocess.run(
            [
                "ffmpeg", "-y", "-ss", f"{start_sec:.3f}", "-t", f"{max_sec:.3f}", "-i", src_raw,
                "-vf", f"scale={width}:{height}:force_original_aspect_ratio=increase,crop={width}:{height},fps={fps},format=yuv420p",
                "-c:v", "libx264", "-preset", "fast", "-crf", "18",
                "-c:a", "aac", "-b:a", "160k", raw_norm,
            ],
            check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE,
        )

        # Optional palette sampling from Lemo reference film
        ref_palette = None
        if ref_film_bytes:
            ref_path = os.path.join(td, "ref.mp4")
            Path(ref_path).write_bytes(ref_film_bytes)
            rcap = cv2.VideoCapture(ref_path)
            rcap.set(cv2.CAP_PROP_POS_MSEC, 2500)
            ok, rframe = rcap.read()
            rcap.release()
            if ok and rframe is not None:
                ref_palette = rframe.reshape(-1, 3).mean(axis=0).tolist()

        # Frame-by-frame BiRefNet portrait matting + Lemo restyle
        cap = cv2.VideoCapture(raw_norm)
        styled_no_audio = os.path.join(td, "styled_no_audio.mp4")
        writer = cv2.VideoWriter(styled_no_audio, cv2.VideoWriter_fourcc(*"mp4v"), fps, (width, height))
        frames_done = 0
        while True:
            ok, bgr = cap.read()
            if not ok:
                break
            rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
            matte_f, _ = R.matte_raw_boxed(matter, rgb, None)
            styled = _apply_lemo_style(bgr, matte_f, style_slug, ref_palette)
            writer.write(styled)
            frames_done += 1
        cap.release()
        writer.release()

        # Mux audio + credit bar onto styled output
        styled_out = os.path.join(td, "styled.mp4")
        has_aud = _has_audio(raw_norm)
        credit_vf = (
            f"drawbox=x=0:y={height-54}:w={width}:h=54:color=0x0b0907@0.82:t=fill,"
            f"drawtext=fontfile={font}:text='{_esc_drawtext(credit)}':x=(w-text_w)/2:y={height-36}:fontsize=20:fontcolor=0xa39585"
        )
        subprocess.run(
            [
                "ffmpeg", "-y", "-i", styled_no_audio, "-i", raw_norm,
                "-vf", credit_vf,
                "-map", "0:v:0", *(["-map", "1:a:0"] if has_aud else []),
                "-c:v", "libx264", "-preset", "fast", "-crf", "19", "-pix_fmt", "yuv420p",
                *(["-c:a", "aac", "-b:a", "160k"] if has_aud else []),
                "-shortest", "-movflags", "+faststart", styled_out,
            ],
            check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE,
        )

        result = {
            "styledBytes": Path(styled_out).read_bytes(),
            "frames": frames_done,
            "matteModel": "birefnet-portrait (best)",
            "provider": matter.provider,
        }

        if make_sbs:
            sbs_out = os.path.join(td, "side_by_side.mp4")
            half_w = width // 2
            half_h = height // 2
            if layout == "tb":
                fc = (
                    f"[0:v]scale={width}:{half_h}:force_original_aspect_ratio=increase,crop={width}:{half_h},"
                    f"drawbox=x=36:y=36:w=150:h=58:color=0x0b0907@0.88:t=fill,"
                    f"drawtext=fontfile={font}:text='RAW':x=64:y=50:fontsize=34:fontcolor=0xf1e8dc[top];"
                    f"[1:v]scale={width}:{half_h}:force_original_aspect_ratio=increase,crop={width}:{half_h},"
                    f"drawbox=x=36:y=36:w=360:h=58:color=0x0b0907@0.88:t=fill,"
                    f"drawbox=x=36:y=36:w=8:h=58:color=0x65f4df@1.0:t=fill,"
                    f"drawtext=fontfile={font}:text='{_esc_drawtext(style_name.upper())}':x=60:y=50:fontsize=30:fontcolor=0x65f4df[bot];"
                    f"[top][bot]vstack=inputs=2,"
                    f"drawbox=x=0:y={half_h-3}:w={width}:h=6:color=0x65f4df@1.0:t=fill,"
                    f"drawbox=x=0:y={height-54}:w={width}:h=54:color=0x0b0907@0.86:t=fill,"
                    f"drawtext=fontfile={font}:text='{_esc_drawtext(credit)}':x=(w-text_w)/2:y={height-36}:fontsize=20:fontcolor=0xa39585[vout]"
                )
            else:
                fc = (
                    f"[0:v]scale={half_w}:{height}:force_original_aspect_ratio=increase,crop={half_w}:{height},"
                    f"drawbox=x=28:y=120:w=140:h=60:color=0x0b0907@0.88:t=fill,"
                    f"drawtext=fontfile={font}:text='RAW':x=56:y=135:fontsize=34:fontcolor=0xf1e8dc[left];"
                    f"[1:v]scale={half_w}:{height}:force_original_aspect_ratio=increase,crop={half_w}:{height},"
                    f"drawbox=x=28:y=120:w=240:h=60:color=0x0b0907@0.88:t=fill,"
                    f"drawbox=x=28:y=120:w=8:h=60:color=0x65f4df@1.0:t=fill,"
                    f"drawtext=fontfile={font}:text='FINISHED':x=52:y=135:fontsize=34:fontcolor=0x65f4df[right];"
                    f"[left][right]hstack=inputs=2,"
                    f"drawbox=x={half_w-3}:y=0:w=6:h={height}:color=0x65f4df@1.0:t=fill,"
                    f"drawbox=x=0:y={height-54}:w={width}:h=54:color=0x0b0907@0.86:t=fill,"
                    f"drawtext=fontfile={font}:text='{_esc_drawtext(credit)}':x=(w-text_w)/2:y={height-36}:fontsize=20:fontcolor=0xa39585[vout]"
                )
            subprocess.run(
                [
                    "ffmpeg", "-y", "-i", raw_norm, "-i", styled_no_audio,
                    "-filter_complex", fc,
                    "-map", "[vout]", *(["-map", "0:a:0"] if has_aud else []),
                    "-c:v", "libx264", "-preset", "fast", "-crf", "19", "-pix_fmt", "yuv420p",
                    *(["-c:a", "aac", "-b:a", "160k"] if has_aud else []),
                    "-shortest", "-movflags", "+faststart", sbs_out,
                ],
                check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE,
            )
            result["sideBySideBytes"] = Path(sbs_out).read_bytes()

        return result


@app.function(image=ffmpeg_image, cpu=4, memory=4096, timeout=600, scaledown_window=SCALEDOWN)
def assemble_reel(segments: list[dict], opts: dict) -> bytes:
    """Normalize segments (with optional transparent HyperFrames overlays) and concatenate into a -14 LUFS Reel."""
    width = int(opts.get("width", 1080))
    height = int(opts.get("height", 1920))
    fps = int(opts.get("fps", 30))

    with tempfile.TemporaryDirectory() as td:
        norm_paths = []
        for idx, seg in enumerate(segments):
            src = os.path.join(td, f"seg_in_{idx}.mp4")
            Path(src).write_bytes(seg["bytes"])
            dur = _probe_duration(src)
            has_aud = _has_audio(src)
            ov_bytes = seg.get("overlayBytes")
            out_seg = os.path.join(td, f"seg_norm_{idx}.mp4")

            inputs = ["-i", src]
            base = f"scale={width}:{height}:force_original_aspect_ratio=increase,crop={width}:{height},fps={fps}"
            if ov_bytes:
                ov = os.path.join(td, f"ov_{idx}.mov")
                Path(ov).write_bytes(ov_bytes)
                inputs += ["-i", ov]
                fc = (
                    f"[0:v]{base},format=rgba[base];"
                    f"[1:v]scale={width}:{height},fps={fps},format=rgba[ov];"
                    "[base][ov]overlay=0:0:shortest=0,format=yuv420p[vout]"
                )
                video = ["-filter_complex", fc, "-map", "[vout]"]
            else:
                video = ["-vf", f"{base},format=yuv420p", "-map", "0:v:0"]

            a_map = "0:a:0"
            if not has_aud:
                inputs += ["-f", "lavfi", "-t", f"{dur:.3f}", "-i", "anullsrc=r=48000:cl=stereo"]
                a_map = "2:a:0" if ov_bytes else "1:a:0"
            cmd = [
                "ffmpeg", "-y", *inputs, *video, "-map", a_map,
                "-c:v", "libx264", "-preset", "fast", "-crf", "19",
                "-c:a", "aac", "-ar", "48000", "-ac", "2", "-b:a", "160k",
                "-t", f"{dur:.3f}", out_seg,
            ]
            subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
            norm_paths.append(out_seg)

        concat_txt = os.path.join(td, "concat.txt")
        with open(concat_txt, "w") as f:
            for p in norm_paths:
                f.write(f"file '{p}'\n")

        raw_concat = os.path.join(td, "raw_concat.mp4")
        subprocess.run(
            ["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", concat_txt, "-c", "copy", raw_concat],
            check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE,
        )

        final_out = os.path.join(td, "reel_final.mp4")
        subprocess.run(
            [
                "ffmpeg", "-y", "-i", raw_concat,
                "-c:v", "copy",
                "-af", "loudnorm=I=-14:TP=-1.5:LRA=11",
                "-c:a", "aac", "-ar", "48000", "-ac", "2", "-b:a", "160k",
                "-movflags", "+faststart", final_out,
            ],
            check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE,
        )
        return Path(final_out).read_bytes()


def _emit(job: dict, payload: dict):
    text = json.dumps(payload)
    if job.get("resultOut"):
        Path(job["resultOut"]).write_text(text, encoding="utf-8")
    print(text)


@app.local_entrypoint()
def main(job_json: str):
    """Single clean JSON entrypoint called by kit/cloud/reel_modal_client.mjs."""
    job = json.loads(Path(job_json).read_text(encoding="utf-8"))
    op = job["op"]
    meta = {}
    side_by_side = None

    if op == "montage":
        clips = []
        for c in job["clips"]:
            clips.append({
                "slug": c["slug"],
                "name": c["name"],
                "bytes": Path(c["path"]).read_bytes(),
                **({"start": c["start"]} if "start" in c else {}),
            })
        out_bytes = render_montage.remote(clips, job["opts"])

    elif op == "trim":
        meta = trim_video.remote(Path(job["input"]).read_bytes(), job["plan"])
        out_bytes = meta.pop("bytes")

    elif op == "html_preset":
        html = Path(job["htmlPath"]).read_text(encoding="utf-8")
        out_bytes = render_html_preset.remote(html, job["opts"])

    elif op == "restyle":
        ref_bytes = Path(job["refFilm"]).read_bytes() if job.get("refFilm") else None
        res = restyle_and_compare.remote(Path(job["input"]).read_bytes(), job["opts"], ref_bytes)
        out_bytes = res["styledBytes"]
        meta = {key: res[key] for key in ("frames", "matteModel", "provider")}
        side_by_side = res.get("sideBySideBytes")

    elif op == "assemble":
        segs = []
        for s in job["segments"]:
            item = {"bytes": Path(s["path"]).read_bytes()}
            if s.get("overlayPath"):
                item["overlayBytes"] = Path(s["overlayPath"]).read_bytes()
            segs.append(item)
        out_bytes = assemble_reel.remote(segs, job["opts"])

    else:
        raise ValueError(f"Unknown op: {op}")

    out = Path(job["out"])
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_bytes(out_bytes)
    if job.get("sideBySideOut") and side_by_side is not None:
        comparison = Path(job["sideBySideOut"])
        comparison.parent.mkdir(parents=True, exist_ok=True)
        comparison.write_bytes(side_by_side)
        meta.update(sideBySideOut=job["sideBySideOut"], sideBySideBytes=len(side_by_side))
    meta.update(ok=True, op=op, out=job["out"], bytes=len(out_bytes))
    _emit(job, meta)
