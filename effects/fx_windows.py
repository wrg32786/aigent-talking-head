"""The effects pass on the stretches that have effects only. The rest of the picture is copied, not drawn again.

A 95 s reel with one 1.5 s effect was read, drawn and encoded whole: six minutes for 36 frames (ad take 4, 12-15).
Here the picture is cut at its own keyframes round each effect, those pieces go through the same loop as before
(fx_runner.py main, with each frame's own number and time), and they are joined back with the untouched pieces, -c copy.

In:  the plan's effects, the picture (kit/assemble.cjs BASEONLY: H.264 with closed groups), where the result goes
Out: Windows.of() -> the plan of pieces, or None when the whole picture has to be drawn (said in .why); .finish() writes dst
     and raises when a frame is missing, and the caller then draws the whole picture as before. FX_WINDOWS=off turns it off.
"""
import os, shutil, subprocess, tempfile

MOST = 0.8       # with more than this share of the picture in pieces, one pass over all of it is simpler
TRACK = 0.5      # fx.py follows the person from half a second before an effect to half a second after it
# as kit/assemble.cjs encodes the picture (BASEONLY), so the pieces and the untouched parts share one set of headers
ENC = ['-c:v', 'libx264', '-crf', '14', '-preset', 'fast', '-pix_fmt', 'yuv420p']
TAGS = 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=range=tv:colorspace=bt709:color_primaries=bt709:color_trc=bt709,setsar=1'
why = ''


def out(cmd): return subprocess.run(cmd, capture_output=True, text=True, check=True).stdout


def packets(src):
    """(how many frames, the frame numbers of the keyframes), from the file's index: nothing is decoded."""
    rows = [l.split(',') for l in out(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=r_frame_rate:packet=pts_time,flags', '-of', 'csv=p=0', src]).split() if l]
    num, den = next(r for r in rows if len(r) == 1)[0].split('/'); fps = float(num) / float(den)
    rows = [r for r in rows if len(r) >= 2]
    return len(rows), sorted(round(float(t) * fps) for t, f, *_ in rows if 'K' in f), fps


def headers(f):
    """The stream's own H.264 headers (SPS and PPS), hashed. Pieces joined with -c copy play everywhere only when theirs are the same."""
    return out(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=extradata_hash', '-show_data_hash', 'md5', '-of', 'csv=p=0', f]).strip()


class Windows:
    def __init__(self, src, dst, spans, total, fps, pieces):
        self.src, self.dst, self.spans, self.total, self.fps, self.pieces = src, dst, spans, total, fps, pieces
        self.dir = tempfile.mkdtemp(prefix='.fx-windows-', dir=os.path.dirname(os.path.abspath(dst)))
        self.enc, self.at = None, -1

    @classmethod
    def of(cls, effects, src, dst, card_fx=(), names=False):
        global why
        why = ('it is turned off' if os.environ.get('FX_WINDOWS') == 'off' else 'the list of effect names runs to the end' if names
               else 'an effect shows pictures from the whole video' if any(d['fx'] in card_fx and not d.get('images') for d in effects) else '')
        if why or not effects: return None
        total, keys, fps = packets(src)
        if not keys or keys[0] != 0 or fps > 30.5: why = 'the picture has no keyframe to cut at'; return None
        keys = sorted(set(keys)) + [total]; spans = []; pieces = []
        for d in sorted(effects, key=lambda d: float(d['start'])):
            a, b = max(0, int(float(d['start']) * fps)), min(total, int(float(d['end']) * fps) + 2)
            if a >= total or b <= a: continue
            spans.append((max(0, a - int(TRACK * fps) - 2), min(total, b + int(TRACK * fps) + 2)))
            lo, hi = max(k for k in keys if k <= a), min(k for k in keys if k >= b)
            if pieces and lo <= pieces[-1][1]: pieces[-1][1] = max(pieces[-1][1], hi)
            else: pieces.append([lo, hi])
        if not pieces: why = 'no effect is inside the picture'; return None
        if sum(b - a for a, b in pieces) > MOST * total: why = 'the effects cover most of the picture'; return None
        merged = []
        for a, b in sorted(spans):
            if merged and a <= merged[-1][1]: merged[-1][1] = max(merged[-1][1], b)
            else: merged.append([a, b])
        return cls(src, dst, merged, total, fps, pieces)

    def frames(self, read, ranges, W, H, fr):
        """(frame number, picture) of each range, read from its own start."""
        for a, b in ranges:
            n = 0
            for f in read(self.src, W, H, fr, ['-ss', f'{max(0.0, a / self.fps - 0.001):.6f}'] if a else [], b - a):
                yield a + n, f; n += 1
            if n != b - a: raise RuntimeError(f'frames {a} to {b}: {n} were read')

    def write(self, i, frame, W, H, fr):
        """One drawn frame into the encoder of its piece."""
        k = next(k for k, (a, b) in enumerate(self.pieces) if a <= i < b)
        if k != self.at:
            self.close(); self.at = k
            self.enc = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(fr), '-i', '-', '-vf', TAGS, *ENC, '-an', os.path.join(self.dir, f'fx{k}.mp4')], stdin=subprocess.PIPE)
        self.enc.stdin.write(frame.tobytes())

    def close(self):
        if not self.enc: return
        self.enc.stdin.close(); code = self.enc.wait(); self.enc = None
        if code: raise RuntimeError('a piece was not encoded')

    def finish(self):
        """The untouched parts cut out at the same keyframes, then every part joined in order with the picture's own sound."""
        self.close(); at = lambda n: os.path.join(self.dir, n); size = lambda f: packets(f)[0]
        cuts = sorted({x for p in self.pieces for x in p if 0 < x < self.total}); edges = [0, *cuts, self.total]
        if cuts: out(['ffmpeg', '-v', 'error', '-y', '-i', self.src, '-map', '0:v:0', '-c', 'copy', '-f', 'segment', '-segment_frames', ','.join(map(str, cuts)), '-reset_timestamps', '1', at('p%d.mp4')])
        else: shutil.copyfile(self.src, at('p0.mp4'))
        parts = []
        for j, (a, b) in enumerate(zip(edges, edges[1:])):
            k = next((k for k, p in enumerate(self.pieces) if p[0] <= a < p[1]), None); f = f'p{j}.mp4' if k is None else f'fx{k}.mp4'
            if size(at(f)) != b - a: raise RuntimeError(f'part {j} has {size(at(f))} frames, not {b - a}')
            if headers(at(f)) != headers(self.src): raise RuntimeError(f'part {j} has other video headers than the picture')
            parts.append((f, b - a))
        with open(at('list.txt'), 'w', encoding='utf-8') as fh:
            fh.write('ffconcat version 1.0\n' + ''.join(f"file '{f}'\nduration {n / self.fps}\n" for f, n in parts))
        tmp = at('joined.mp4')
        out(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', at('list.txt'), '-i', self.src, '-map', '0:v', '-map', '1:a:0?', '-c', 'copy', '-movflags', '+faststart', tmp])
        if size(tmp) != self.total: raise RuntimeError(f'the joined picture has {size(tmp)} frames, not {self.total}')
        os.replace(tmp, self.dst)

    def drop(self):
        if self.enc: self.enc.kill(); self.enc = None
        shutil.rmtree(self.dir, ignore_errors=True)
