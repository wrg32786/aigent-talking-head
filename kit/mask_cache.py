# How a mask run keeps work it has already done: the loaded matte model, and a finished
# stretch of frames (read back when nothing about how it was made has changed, else written
# as it is made).
# In: the model name and the rembg helper; a cache folder, how the stretch was made, the
#     source file, frame size, fps, the windows and frame ids
# Out: a loaded matte session; a stretch opened for reading or writing, then closed
import json, os, hashlib, subprocess, time

matter = None

def session(model, R, cloud=None):
    """The model, loaded when the first frame needs it: with every frame kept from before there is nothing to load. With a cloud (kit/cloud/cloud_matte.py) the cut-out runs there."""
    global matter
    if matter is None and cloud is not None:
        matter = cloud.session(model)
    if matter is None:
        t_load = time.time()
        matter = R.matte_session(model)
        print(f"{R.MATTE_MODELS[model]} ready in {time.time() - t_load:.1f}s on {matter.provider}", flush=True)
    return matter

def close_session():
    global matter
    if matter is not None:
        matter.close()
        matter = None

class Stretch:
    """A finished stretch is kept by the frames in it and how it was made, so a change somewhere else does not clean it up again.
    (Not with a person layer: that is too big to keep.)"""

    def __init__(self, done_dir, how, src, fps, size, windows, ids, id_of, win_of):
        self.done_dir, self.how, self.src, self.fps = done_dir, how, src, fps
        self.size, self.windows, self.ids, self.id_of, self.win_of = size, windows, ids, id_of, win_of
        self.file = self.inp = self.out = None
        self.used = set()
        if done_dir:
            os.makedirs(done_dir, exist_ok=True)

    def open_stretch(self, k, wi, stats):
        """The stretch that starts at frame k: read back when there is one like it, else written down as it is made."""
        ids, n = [], k
        while n < len(self.ids) and self.win_of(n / self.fps) == wi:
            ids.append(self.id_of(n) or [self.src, n]); n += 1
        f = os.path.join(self.done_dir, hashlib.sha1(json.dumps([self.how, ids or [self.src, k, self.windows[wi][1]]]).encode()).hexdigest())
        self.used.add(os.path.basename(f))
        self.file = f
        raw = ["-f", "rawvideo", "-pix_fmt", "gray"]
        ow, oh = self.size
        if os.path.exists(f + ".json"):  # written last
            old = json.load(open(f + ".json", encoding="utf-8")); worst = old["room"]["worst"]
            if worst: worst["time"] += self.windows[wi][0] - old["window"][0]
            stats[wi].update({q: old[q] for q in ("frames", "person", "coverage", "band", "room")})
            self.inp = subprocess.Popen(["ffmpeg", "-v", "error", "-i", f + ".mkv", *raw, "-"], stdout=subprocess.PIPE)
        else:
            self.out = subprocess.Popen(["ffmpeg", "-v", "error", "-y", *raw, "-s", f"{ow}x{oh}", "-r", str(self.fps), "-i", "-", "-c:v", "ffv1", f + ".tmp.mkv"], stdin=subprocess.PIPE)

    def close_stretch(self, wi, stats):
        if self.inp:
            self.inp.stdout.close(); self.inp.wait()
        elif self.out:
            self.out.stdin.close()
            if self.out.wait() == 0:
                os.replace(self.file + ".tmp.mkv", self.file + ".mkv"); json.dump(stats[wi], open(self.file + ".json", "w", encoding="utf-8"))
        self.file = self.inp = self.out = None

    def write_frame(self, mu):
        if self.out:
            self.out.stdin.write(mu)

    def read_frame(self, n):
        return self.inp.stdout.read(n).ljust(n, b"\0")

    def cleanup(self):
        if not self.done_dir:
            return
        for f in os.listdir(self.done_dir):
            if f.split(".")[0] not in self.used:
                os.remove(os.path.join(self.done_dir, f))
