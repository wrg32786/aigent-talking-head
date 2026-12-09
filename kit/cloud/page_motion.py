"""Encode a short camera move over masked browser pixels.
In: a stream of JPEG viewport frames or one JPEG and a target inside it.
Out: a silent H.264 MP4 with a frame-exact landing and optional end hold.
"""
import math
import subprocess

FPS = 24


def render(src, dst, opts):
    mode = opts["mode"]
    frames, hold = opts["frames"], opts["holdFrames"]
    if not (isinstance(frames, int) and 2 <= frames <= FPS * 12
            and isinstance(hold, int) and 0 <= hold <= FPS * 6):
        raise ValueError("Invalid page motion duration")
    args = ["ffmpeg", "-nostdin", "-y", "-v", "error", "-threads", "2",
            "-f", "mjpeg", "-framerate", str(FPS), "-i", src]
    filters = []
    output_clock = []
    if mode == "zoom":
        x, y, z = (opts[k] for k in ("x", "y", "zoom"))
        if not all(math.isfinite(n) for n in (x, y, z)) or not (0 <= x <= 1 and 0 <= y <= 1 and 1 <= z <= 4):
            raise ValueError("Invalid zoom target")
        height = opts["sourceHeight"]
        if not isinstance(height, int) or not 1920 <= height <= 2880:
            raise ValueError("Invalid page height")
        t = f"(on/{frames - 1})"
        ease = f"({t}*{t}*(3-2*{t}))"
        # zoompan expands each input frame into the entire move.
        filters.append("trim=end_frame=1")
        # Translate in source pixels as the window shrinks. Both corners are
        # reachable without letting the crop extend beyond the source image.
        filters.append(f"zoompan=z='1+{z-1}*{ease}':x='(iw-iw/zoom)*{x}':"
                       f"y='(ih-ih/zoom)*{y}':d={frames}:s=1080x{height}:fps={FPS}")
        # The same vertical fraction controls the crop within the tall source.
        t = f"(n/{frames - 1})"
        filters.append(f"crop=1080:1920:0:'(ih-oh)*{y}*{t}*{t}*(3-2*{t})'")
    elif mode != "scroll":
        raise ValueError("Unknown page motion")
    if hold:
        filters.append(f"tpad=stop_mode=clone:stop={hold}")
    if mode == "zoom":
        # Count both the move and the hold on one clock, independent of MJPEG EOF timing.
        filters.extend([f"settb=1/{FPS}", "setpts=N"])
        # Keep packet order equal to presentation order as well.
        output_clock = ["-r", str(FPS), "-fps_mode", "cfr", "-bf", "0"]
    filters.append("setsar=1")
    subprocess.run(args + ["-vf", ",".join(filters), "-frames:v", str(frames + hold),
                   *output_clock, "-an", "-c:v", "libx264", "-threads", "2", "-crf", "17",
                   "-preset", "veryfast", "-pix_fmt", "yuv420p", "-movflags", "+faststart",
                   "-f", "mp4", dst], check=True)
