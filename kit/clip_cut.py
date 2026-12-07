# clip_cut.py: the ffmpeg cut of one clip out of its take (kit/clip.py), picture and sound in sync, at one level per take.
# In: the take, the clip's start and length in seconds, the picture filter, the encoder's arguments, the file to write, the take's gain
# Out: the ffmpeg command; grid() puts a clip's ends on the take's 24 fps grid; gain_db() is the one gain of a take
#
# Why (fleet 47): a seek before the input plus fps=24 put a clip's first frame at 0.041 s whenever the take's first frame after the
# seek fell over half a frame late, and kit/assemble.cjs (setpts=PTS-STARTPTS) then played the picture up to 62 ms before its sound.
# Now the picture goes on the take's own 24 fps grid (fps on the take's clock, -copyts -start_at_zero) and picture and sound are cut
# at the same grid time (trim and atrim), so both start at 0 and a clip is a whole number of frames. A single-pass loudnorm on each
# clip is replaced by one gain per take (measured once with ebur128): no clip is levelled on its own, and nothing moves in time.
# After the trim, a hole of 10 ms or more and a sound track that starts after the picture are filled with silence (aresample
# async, first_pts=0), then stamps are counted from the samples (asetpts=N/SR/TB). The fill has to happen after the window is
# shifted to 0, or first_pts=0 would insert silence for the take time before the cut. Counting from samples is only right once
# holes are filled; otherwise later speech plays early (tests/clip-sound.test.mjs). The timestamps are shifted by the clip's
# start, not PTS-STARTPTS, or a late first packet would become 0 and the late start would be dropped.
import math, re, subprocess

FPS = 24

def grid(s, e, dur=None):
    """a clip's start and end on the take's 24 fps grid: the start down and the end up (at most 1/24 s, always away from the
    words: kit/cutpoints.cjs keeps 50 ms after the line before and 60 ms before the next sound), never past the take"""
    a = math.floor(s * FPS + 1e-6)
    b = math.ceil(e * FPS - 1e-6)
    if dur is not None:
        b = min(b, math.floor(dur * FPS + 1e-6))
    return max(0, a) / FPS, max(a + 1, b) / FPS

def gain_db(src, target=-16.0, peak=-1.5):
    """the take's loudness to target LUFS with its true peak kept under peak dBTP: one gain for every clip of it. 0 when there is
    nothing to measure"""
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", src, "-map", "0:a:0", "-af", "ebur128=peak=true", "-f", "null", "-"],
                       capture_output=True, text=True, encoding="utf-8", errors="replace")
    tail = r.stderr[r.stderr.rfind("Summary:"):] if "Summary:" in r.stderr else ""
    i, p = re.search(r"I:\s+(-?[\d.]+) LUFS", tail), re.search(r"Peak:\s+(-?[\d.]+) dBFS", tail)
    if not i or float(i.group(1)) <= -70:
        return 0.0
    g = target - float(i.group(1))
    return round(min(g, peak - float(p.group(1))) if p else g, 2)

def command(src, s, d, vf, enc, out, gain=0.0):
    a = grid(s, s)[0]  # clip.py's starts are on the grid already; any other goes down to a frame
    e = a + max(1, round(d * FPS)) / FPS
    pre = max(0, math.floor(a) - 1)  # seek to a whole second before (fast), then trim on the take's own clock (exact)
    t = f"start={a:.6f}:end={e:.6f}"
    return ["ffmpeg", "-v", "error", "-y", "-ss", str(pre), "-t", f"{e - pre + 1:.3f}", "-copyts", "-start_at_zero", "-i", src,
            "-vf", f"fps={FPS}:start_time={pre},trim={t},setpts=PTS-STARTPTS,{vf}",
            "-af", (f"atrim={t},asetpts=PTS-{a:.6f}/TB,aresample=48000:async=1:min_hard_comp=0.01:first_pts=0,"
                    f"volume={gain:.2f}dB,aresample=48000,asetpts=N/SR/TB"), *enc,
            "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", out]
