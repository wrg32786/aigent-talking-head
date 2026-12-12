# retime.py: one piece of a take at another speed, for cut.json "speed" on a segment (0.25 to 4; below 1 is slow motion).
# Slow motion makes its new frames with Practical-RIFE on the cloud GPU (kit/cloud/modal_rife.py, through the bridge);
# without the cloud, or if that fails, ffmpeg blends the frames here instead and says so. Faster than 1 needs no new frames.
#   python kit/retime.py <src> <in s> <out s> <speed> <out.mp4>
# In:  the take (any frame rate: it is read at 24 fps, the kit's rate, so frame k is k / 24 s), the piece's in and out (seconds),
#      the speed, STUDIO_CLOUD=modal for the RIFE frames
# Out: <out.mp4> at 24 fps, 1080x1920 unless the take is smaller: exactly round((n - 1) / speed) + 1 frames for the n frames
#      of the piece, and a sound track of exactly that length: the piece's sound at the new speed (atempo, pitch kept) when
#      the speed is 0.5 to 2, else silence. Prints one JSON line {frames, seconds, how, sound}.
import json, os, shutil, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
FPS = 24


def plan(t_in, t_out, speed):
    """-> (k0, k1, n_out): the piece's first and last frame at 24 fps, and how many frames it plays at `speed`."""
    if not 0.25 <= speed <= 4:
        raise ValueError("speed: 0.25 to 4")
    k0, k1 = round(t_in * FPS), round(t_out * FPS) - 1
    if k1 <= k0:
        raise ValueError("the piece needs 2 frames or more")
    return k0, k1, int(round((k1 - k0) / speed)) + 1


def sound_filter(speed):
    """The piece's sound at the new speed with its pitch kept, or None when the speed is outside what atempo keeps clean."""
    return f"atempo={speed:.6g}" if 0.5 <= speed <= 2 else None


def rate_of(src):
    a, b = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=r_frame_rate", "-of", "csv=p=0", src],
                          capture_output=True, text=True, check=True).stdout.strip().split(",")[0].split("/")
    return round(int(a) / int(b or 1), 3)


def size_of(src):
    w, h = map(int, subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", src],
                                   capture_output=True, text=True, check=True).stdout.strip().split(",")[:2])
    return (1080, 1920) if w >= 1080 and h >= 1920 else (w - w % 2, h - h % 2)


def picture(src, k0, k1, n_out, speed, size, work):
    """-> (a silent H.264 file with n_out frames, how it was made)."""
    w, h = size
    out = os.path.join(work, "picture.mp4")
    if speed < 1:
        try:
            from cloud import cloud_env
            prov = cloud_env.provider()
            if not prov:
                raise RuntimeError("no cloud GPU (STUDIO_CLOUD=modal)")
            job = os.path.join(work, "job"); os.makedirs(job)
            json.dump({"src": os.path.abspath(src), "size": [w, h], "runs": [{"k0": k0, "k1": k1, "speed": speed}]}, open(os.path.join(job, "job.json"), "w", encoding="utf-8"))
            run = prov.run("retime", job, timeout=1800)["runs"][0]
            shutil.copyfile(run["file"], out)
            return out, "rife"
        except Exception as e:   # the reel goes on: frames blended here, softer than RIFE's
            print(f"note: slow motion without the cloud GPU ({str(e)[:200]}); the frames between are blended on this machine", file=sys.stderr, flush=True)
            how = "blend"
    else:
        how = "drop"
    # frame k of the piece at time k / 24 / speed, then 24 fps: blended in between when slower, dropped when faster
    vf = ((f"fps={FPS}," if rate_of(src) != FPS else "") + f"select=between(n\\,{k0}\\,{k1}),setpts=(N/{FPS}/{speed:.6g})/TB,scale={w}:{h}:flags=bicubic,"
          + (f"minterpolate=fps={FPS}:mi_mode=blend," if speed < 1 else f"fps={FPS},") + f"tpad=stop={FPS}:stop_mode=clone,trim=end_frame={n_out},setpts=N/{FPS}/TB")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", src, "-vf", vf, "-an", "-c:v", "libx264", "-preset", "medium", "-crf", "14", "-pix_fmt", "yuv420p", out], check=True)
    return out, how


def main():
    src, t_in, t_out, speed, dst = sys.argv[1], float(sys.argv[2]), float(sys.argv[3]), float(sys.argv[4]), sys.argv[5]
    k0, k1, n_out = plan(t_in, t_out, speed)
    work = tempfile.mkdtemp(prefix="retime-")
    try:
        pic, how = picture(src, k0, k1, n_out, speed, size_of(src), work)
        secs, af = n_out / FPS, sound_filter(speed)
        has_sound = bool(subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a", "-show_entries", "stream=index", "-of", "csv=p=0", src], capture_output=True, text=True).stdout.strip())
        sound = ["-ss", f"{k0 / FPS:.6f}", "-t", f"{(k1 - k0 + 1) / FPS:.6f}", "-i", src] if af and has_sound else ["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo"]
        afull = f"{af + ',' if af and has_sound else ''}aresample=48000,apad,atrim=end={secs:.6f}"   # exactly the picture's length
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", pic, *sound, "-filter_complex", f"[1:a]{afull}[a]", "-map", "0:v", "-map", "[a]",
                        "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-frames:v", str(n_out), dst], check=True)
        print(json.dumps({"frames": n_out, "seconds": round(secs, 4), "how": how, "sound": "atempo" if af and has_sound else "silent"}), flush=True)
    finally:
        shutil.rmtree(work, ignore_errors=True)


if __name__ == "__main__":
    main()
