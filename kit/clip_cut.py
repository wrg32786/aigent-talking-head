# clip_cut.py: the ffmpeg cut of one clip out of its take (kit/clip.py), picture and sound in sync, at one level per take.
# In: the take, the clip's start and length in seconds, the picture filter, the encoder's arguments, the file to write, the take's gain
# Out: the ffmpeg command; grid() puts a clip's ends on the take's 24 fps grid; gain_db() is the one gain of a take
#
# Why: a seek before the input plus fps=24 put a clip's first frame at 0.041 s whenever the take's first frame after the
# seek fell over half a frame late, and kit/assemble.cjs (setpts=PTS-STARTPTS) then played the picture up to 62 ms before its sound.
# Now the picture goes on the take's own 24 fps grid (fps on the take's clock, -copyts -start_at_zero) and picture and sound are cut
# at the same grid time (trim and atrim) and moved back by that one time, the cut's start, so the picture starts at 0 and a clip is a
# whole number of frames. Neither is moved by its own first stamp: a sound track that starts late inside the cut stays that late
# (tests/clip-sound.test.mjs). A single-pass loudnorm on each clip is replaced by one gain per take (measured once with ebur128): no
# clip is levelled on its own, and nothing moves in time.
import math, re, subprocess

FPS = 24

def grid(s, e, dur=None):
    """the frames around a cut, on the take's 24 fps grid: the start down and the end up, at most 1/24 s each (command() keeps
    the sound of that part silent). The end stops at the frame the take ends in, so a whole take keeps its last sound, and a
    cut at the take's very end gets that last frame, never one past it"""
    a = math.floor(s * FPS + 1e-6)
    b = math.ceil(e * FPS - 1e-6)
    if dur is not None:
        last = math.ceil(dur * FPS - 1e-6)  # the frame the take ends in
        a, b = min(a, last - 1), min(b, last)
    a = max(0, a)
    return a / FPS, max(a + 1, b) / FPS

def gain_db(src, target=-16.0, peak=-1.5):
    """the take's loudness to target LUFS with its true peak kept under peak dBTP: one gain for every clip of it, read from the
    sound track ffmpeg picks by itself, as command() does. 0 when there is nothing to measure; a take too short for a
    loudness is only turned down to its peak"""
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", src, "-vn", "-af", "ebur128=peak=true", "-f", "null", "-"],
                       capture_output=True, text=True, encoding="utf-8", errors="replace")
    tail = r.stderr[r.stderr.rfind("Summary:"):] if "Summary:" in r.stderr else ""
    i, p = re.search(r"I:\s+(-?[\d.]+) LUFS", tail), re.search(r"Peak:\s+(-?[\d.]+) dBFS", tail)
    room = peak - float(p.group(1)) if p else None
    if not i or float(i.group(1)) <= -70:
        return round(min(0.0, room), 2) if room is not None else 0.0
    g = target - float(i.group(1))
    return round(g if room is None else min(g, room), 2)

def command(src, s, d, vf, enc, out, gain=0.0, keep=None):
    """keep: the take's times whose sound the clip keeps (clip.py's cut, before grid() put the picture on the frames around
    it). The sound outside them fades out in 2 ms, so a word next to the cut is not heard in the frame the picture adds"""
    a = grid(s, s)[0]  # clip.py's starts are on the grid already; any other goes down to a frame
    n = max(1, round(d * FPS))
    e = a + n / FPS
    pre = max(0, math.floor(a) - 1)  # seek to a whole second before (fast), then trim on the take's own clock (exact)
    t = f"start={a:.6f}:end={e:.6f}"
    back = f"round(PTS-{round(a * FPS)}/{FPS}/TB)"  # the cut's start in whole frames; round, as setpts cuts a fraction off
    quiet = ""
    if keep and keep[0] - a > 1e-4:
        quiet += f",afade=t=in:st={keep[0] - a:.6f}:d=0.002"
    if keep and keep[1] - a < n / FPS - 1e-4:
        quiet += f",afade=t=out:st={max(0.0, keep[1] - a - 0.002):.6f}:d=0.002"
    return ["ffmpeg", "-v", "error", "-y", "-ss", str(pre), "-t", f"{e - pre + 1:.3f}", "-copyts", "-start_at_zero", "-i", src,
            "-vf", f"fps={FPS}:start_time={pre},tpad=stop_mode=clone:stop_duration={n / FPS + 1:.3f},trim={t},setpts={back},{vf}",  # the last picture held for as long as the cut, so a take whose sound outlasts its picture still has every frame
            "-af", f"atrim={t},asetpts={back}{quiet},volume={gain:.2f}dB,aresample=48000", *enc,
            "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", out]
