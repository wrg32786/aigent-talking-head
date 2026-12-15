"""One whole render on one large Modal container: the same steps Studio runs on the person's computer (kit/reel.cjs --rebuild,
the effects pass, the judge), in the same order, with the same code.
In:  a job (kit/cloud/whole.mjs): the files by content hash on this app's Volume, the steps, and the Studio folder's own path
Out: a stream of {"line"} as the steps print them, then {"code", "files", "secs"}; changed job files go to the Volume by hash
Own app and own Volume, so nothing here redeploys or touches the apps a render uses today. The cut-outs still go to the GPU app
(aigent-studio-cloud), called from inside Modal. Cost guards: one hour at most, two at a time, no idle wait, and it ends by itself when
the person's computer is gone (stopped there, switched off, asleep): Modal goes on with a call whose caller was killed (measured 12-15).
"""
import os
import modal

APP_NAME, VOL = "aigent-studio-whole", "aigent-studio-whole-files"
CPU, GIB = 32, 64
LEAST = (16, 32)  # cores and GiB kept for a render; it uses up to CPU and GIB when the machine has them. All 32 kept meant minutes in line (12-15)
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
# what the image is built from, beside this file: a change in one deploys again (modal_bridge.py own_fn)
DEPENDS = ["requirements.txt", "effects/requirements-mask.txt", "effects/vendor/claude-video-effects/requirements.txt", "package.json", "package-lock.json"]
NODE = "node-v22.12.0-linux-x64"
image = (
    modal.Image.from_registry("debian:trixie-slim", add_python="3.12")  # ffmpeg 7.1, as the chunk app has
    .apt_install("ffmpeg", "curl", "ca-certificates", "xz-utils", "chromium", "fontconfig", "fonts-liberation", "fonts-noto-color-emoji", "libgl1", "libegl1", "libgles2", "libglib2.0-0")
    .run_commands(f"curl -fsSL https://nodejs.org/dist/v22.12.0/{NODE}.tar.xz | tar -xJ -C /opt && ln -s /opt/{NODE}/bin/node /usr/local/bin/node && ln -s /opt/{NODE}/bin/npm /usr/local/bin/npm")
    .env({"CHROME_PATH": "/usr/bin/chromium", "PYTHONUTF8": "1"})
)
if modal.is_local():
    for n, f in enumerate(DEPENDS[:3]):
        image = image.pip_install_from_requirements(os.path.join(ROOT, f))
    image = (image.pip_install("modal")
             .add_local_file(os.path.join(ROOT, "package.json"), "/opt/app/package.json", copy=True)
             .add_local_file(os.path.join(ROOT, "package-lock.json"), "/opt/app/package-lock.json", copy=True)
             .run_commands("cd /opt/app && npm ci --no-audit --no-fund --ignore-scripts"))
app = modal.App(APP_NAME)
files = modal.Volume.from_name(VOL, create_if_missing=True, version=2)
alive = modal.Dict.from_name(APP_NAME + "-alive", create_if_missing=True)  # job id -> a count the person's computer raises every 10 s, or "stop"
QUIET = 90  # seconds without a new count before the render ends
TEXT = (".json", ".js", ".md", ".txt", ".srt", ".html")


def sha(path):
    import hashlib
    with open(path, "rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def swap(path, pairs):
    """The Studio folder's path inside the job's own text files, as each file writes it: the person's here, the container's there."""
    with open(path, "rb") as f:
        b = f.read()
    c = b
    for old, new in pairs:
        c = c.replace(old, new)
    if c != b:
        st = os.stat(path)
        with open(path, "wb") as f:
            f.write(c)
        os.utime(path, (st.st_atime, st.st_mtime))


def spellings(root):
    """C:\\x as a path, inside JSON, inside JSON inside JSON, and as a file address. Longest first."""
    s = root.replace("\\", "/")
    b = s.replace("/", "\\")
    return [x.encode() for x in dict.fromkeys([b.replace("\\", "\\\\\\\\"), b.replace("\\", "\\\\"), "/" + s if s[1:2] == ":" else s, b, s])]


def watch(read, gone, every=5, quiet=QUIET, clock=None, wait=None):
    """Calls gone() once when read() says "stop", or the same thing for `quiet` seconds. A read that fails says nothing either way."""
    import time
    clock, wait = clock or time.time, wait or time.sleep
    last, at = None, clock()
    while True:
        try:
            v = read()
        except Exception:
            v, last = None, object()
        if v == "stop" or (v == last and clock() - at > quiet):
            return gone(v)
        if v != last:
            last, at = v, clock()
        wait(every)


@app.function(image=image, cpu=(LEAST[0], CPU), memory=(LEAST[1] * 1024, GIB * 1024), volumes={"/files": files}, timeout=3600, scaledown_window=2, max_containers=2)
def whole(job):
    import json, re, shutil, signal, subprocess, sys, tarfile, threading, time
    from concurrent.futures import ThreadPoolExecutor
    secs, t0 = {}, time.time()
    yield {"line": "cloud: a cloud machine has the render"}
    if not re.fullmatch(r"[\w-]+", job["id"]):
        raise ValueError("job id")
    files.reload()
    root = f"/ws/{job['id']}/studio"
    os.makedirs(root)
    for name in job["tars"]:
        with tarfile.open(f"/files/blobs/{name}") as t:
            t.extractall(root, filter="data")

    def put(row):
        dst = os.path.normpath(os.path.join(root, row["path"]))
        if not dst.startswith(root + "/"):
            raise ValueError("a file outside the Studio folder")
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        if row.get("empty"):  # an earlier reel that stayed at home: its name is taken, so this one gets the next number
            open(dst, "wb").close()
        else:
            shutil.copyfile("/files/blobs/" + row["sha"], dst)
            os.utime(dst, (row["mtime"], row["mtime"]))
    with ThreadPoolExecutor(16) as pool:
        list(pool.map(put, job["files"]))
    os.symlink("/opt/app/node_modules", root + "/node_modules")
    os.makedirs(root + "/effects/.venv/bin", exist_ok=True)
    os.symlink(sys.executable, root + "/effects/.venv/bin/python")
    there, inside = spellings(job["root"]), [x.encode() for x in (root, root, root, root, root)]
    base = f"{root}/jobs/{job['name']}"
    tree = lambda: [os.path.join(d, f) for d, _, fs in os.walk(base) for f in fs]
    for f in tree():
        if f.endswith(TEXT) and os.path.getsize(f) < 2e7:
            swap(f, list(zip(there, inside)))
    keep = f"/files/keep/{job['key']}"  # the graded picture and the cut-outs of this video's last render, made in the cloud
    if os.path.isdir(keep):
        for d, _, fs in os.walk(keep):
            for f in fs:
                dst = os.path.join(base, "build", os.path.relpath(os.path.join(d, f), keep))
                if not os.path.exists(dst):
                    os.makedirs(os.path.dirname(dst), exist_ok=True); shutil.copy2(os.path.join(d, f), dst)
    was = {f: (os.path.getsize(f), os.path.getmtime(f)) for f in tree()}
    secs["unpack"] = round(time.time() - t0, 1)
    env = {**os.environ, "STUDIO_CLOUD": "modal", "STUDIO_INSIDE": "1", "STUDIO_BASE_PIECES": "1", "STUDIO_CHUNKS": f"/tmp/chunks-{job['id']}", "RENDER_PAGES": "8", "PYTHON": sys.executable, "FX_PYTHON": sys.executable, "STUDIO_DIR": root + "/jobs/.studio"}
    now = {"gone": False, "p": None}

    def end(p):  # a step and every program it started
        try:
            os.killpg(p.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass

    def gone(v):
        now["gone"] = True
        print("the render was stopped" if v == "stop" else "the computer that asked for this render is gone", flush=True)
        if now["p"]:
            end(now["p"])
    threading.Thread(target=watch, args=(lambda: alive.get(job["id"]), gone), daemon=True).start()
    code, marks = 0, []  # marks: when each program of a step started and each file was written, to see where the time goes
    for n, (script, args, extra) in enumerate(job["steps"]):
        t = time.time()
        yield {"line": f"cloud: step {n + 1} of {len(job['steps'])}, {script}"}
        p = subprocess.Popen(["node", os.path.join(root, script), *args], cwd=root, env={**env, **(extra or {})}, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, start_new_session=True)
        now["p"] = p
        if now["gone"]:
            end(p)
        for raw in p.stdout:
            line = raw.decode("utf-8", "replace").rstrip("\r\n")
            if re.match(r"> |wrote |capture: |legibility: |cloud: |effects: |export \w+: /|saved the build|Done: ", line):
                marks.append([round(time.time() - t0, 1), line.replace(root, "")[:120]])
            yield {"line": line}
        code = p.wait()
        if now["gone"]:  # nobody is there to take anything back
            return
        secs[f"{n + 1} {os.path.basename(script)}"] = round(time.time() - t, 1)
        if code:
            break
    t = time.time()
    back = []
    skip = re.compile(r"/build/(ovl\w*|maskcache|quick)/|\.pieces/|/build/(fx/)?base(-fx)?\.(mp4|sig)$|/\.fx-windows-")
    rel = lambda f: os.path.relpath(f, root)
    for f in tree():
        st = (os.path.getsize(f), os.path.getmtime(f))
        if was.get(f) == st or skip.search(f):
            continue
        if f.endswith(TEXT) and st[0] < 2e7:
            swap(f, [(root.encode(), job["root"].replace("\\", "/").encode())])
        back.append(f)

    def send(f):
        h = sha(f)
        if not os.path.exists("/files/blobs/" + h):
            tmp = f"/files/blobs/.{job['id']}-{h[:16]}"
            shutil.copyfile(f, tmp); os.replace(tmp, "/files/blobs/" + h)
        return {"path": rel(f), "sha": h, "size": os.path.getsize(f), "mtime": os.path.getmtime(f)}
    with ThreadPoolExecutor(8) as pool:
        rows = list(pool.map(send, back))
    gone = [rel(f) for f in was if not os.path.exists(f) and not skip.search(f)]
    if not code:
        shutil.rmtree(keep, ignore_errors=True)
        for n in ("base.mp4", "base.sig", "maskcache"):
            src = os.path.join(base, "build", n)
            if os.path.isdir(src):
                shutil.copytree(src, os.path.join(keep, n))
            elif os.path.exists(src):
                os.makedirs(keep, exist_ok=True); shutil.copy2(src, keep)
    files.commit()
    secs["send"] = round(time.time() - t, 1)
    secs["all"] = round(time.time() - t0, 1)
    yield {"code": code, "files": rows, "gone": gone, "secs": secs, "marks": marks, "cpu": CPU, "gib": GIB}
