# Run the repo's test files on Modal: shards of CPU containers (and an optional GPU container for the mask tests),
# so a full unit + e2e run takes minutes and the local machine stays free for building.
#   env -u MODAL_TOKEN_ID -u MODAL_TOKEN_SECRET STUDIO_ALLOW_LIVE=1 ~/.modal-venv/bin/modal run scripts/modal_tests.py \
#       [--kind unit|e2e|all] [--shards 12] [--only <regex>] [--gpu <regex>] [--out results.json]
# It is its own app ("aigent-studio-tests"), separate from Studio's deployed cloud app (kit/cloud/modal_app.py, whose
# shard() and kit/cloud/shards.mjs this reuses the approach of), so a test run never redeploys what Studio uses.
# Every file runs as `node --test <file>` with no CI flag, the same way a local run does, so nothing is skipped by CI
# gates; the runner checks that every file sent came back, and sums Node's own tests/pass/fail/skipped counts.
# The image has Node 22, ffmpeg, Chromium, the kit's requirements.txt and the effects tools (OpenCV, rembg, onnxruntime,
# mediapipe) in /opt/fx, linked as effects/.venv in the unpacked repo. BiRefNet weights are cached in a Volume.
# Parity (2026-12-08): on the known-green fix/audit-unflatten (300/300 locally) 289/300 files passed here; the other 11 are
# environment gaps (Studio's server dropping connections in the container, palette numbers from other wheels, no stock
# library), so --retry-local runs every cloud failure again on this machine before it counts. Close those gaps before
# trusting a cloud-only run.
# In: the repo in the current directory (git ls-files -co --exclude-standard, no symlinks). Out: a summary on stdout,
#     every failing file with the tail of its output, and the per-file results as JSON (--out).
import hashlib, io, json, os, re, subprocess, sys, tarfile, time
import modal

# billed on Modal: refuse at import on this machine, before `modal run` builds or starts anything (containers skip this)
if modal.is_local() and os.environ.get("STUDIO_ALLOW_LIVE") != "1":
    print("refused: this run is billed on Modal. Set STUDIO_ALLOW_LIVE=1 to run it.", file=sys.stderr)
    sys.exit(78)

ROOT = os.environ.get("TESTS_ROOT") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # TESTS_ROOT: another checkout
app = modal.App("aigent-studio-tests")
FX = ["numpy==2.5.5", "opencv-contrib-python-headless==5.1.0.95", "onnxruntime==1.32.0", "rembg==2.0.89", "mediapipe==1.3.0",
      "scikit-image==0.26.0", "scipy==1.18.1", "PyMatting==1.1.16", "pillow==13.0.0", "librosa>=0.10.0", "requests"]
image = (
    modal.Image.debian_slim(python_version="3.12")
    .apt_install("ffmpeg", "curl", "ca-certificates", "xz-utils", "git", "chromium", "fonts-liberation", "dbus", "libgl1", "libglib2.0-0")
    .run_commands("curl -fsSL https://nodejs.org/dist/v22.12.0/node-v22.12.0-linux-x64.tar.xz | tar -xJ -C /opt"
                  " && ln -s /opt/node-v22.12.0-linux-x64/bin/node /usr/local/bin/node && ln -s /opt/node-v22.12.0-linux-x64/bin/npm /usr/local/bin/npm"
                  " && ln -s /opt/node-v22.12.0-linux-x64/bin/npx /usr/local/bin/npx")
    .pip_install_from_requirements(os.path.join(ROOT, "requirements.txt"))
    .run_commands("python -m venv --system-site-packages /opt/fx && /opt/fx/bin/pip install -q " + " ".join(f"'{p}'" for p in FX))
    .env({"CHROME_PATH": "/usr/bin/chromium", "U2NET_HOME": "/weights/u2net", "PYTHON": "/usr/local/bin/python"})
)
gpu_image = image.run_commands("/opt/fx/bin/pip install -q 'onnxruntime-gpu==1.32.0'")
repo_vol = modal.Volume.from_name("aigent-studio-tests-repo", create_if_missing=True)
weights = modal.Volume.from_name("aigent-studio-weights", create_if_missing=True)
VOLS = {"/repo": repo_vol, "/weights": weights}
COUNT = re.compile(r"^(?:ℹ|#) (tests|pass|fail|skipped|todo|cancelled) (\d+)$", re.M)


def run_files(tar_name, files):
    root = "/tmp/repo-" + tar_name.split(".")[0]
    if not os.path.exists(root + "/.ready"):
        repo_vol.reload()
        os.makedirs(root, exist_ok=True)
        with tarfile.open("/repo/" + tar_name) as t:
            t.extractall(root, filter="data")
        p = subprocess.run(["npm", "ci", "--no-audit", "--no-fund", "--ignore-scripts"], cwd=root, capture_output=True, text=True)
        if p.returncode:
            return [{"file": f, "ok": False, "s": 0, "counts": {}, "tail": "npm ci failed: " + (p.stdout + p.stderr)[-1500:]} for f in files]
        os.makedirs(root + "/effects", exist_ok=True)
        if not os.path.exists(root + "/effects/.venv"):
            os.symlink("/opt/fx", root + "/effects/.venv")
        # a git index of the unpacked files, so tests that list the kit's files (module-boundaries) check them as they do locally
        subprocess.run("git init -q && git add -A", shell=True, cwd=root, capture_output=True)
        open(root + "/.ready", "w").close()
    env = {k: v for k, v in os.environ.items() if not k.startswith("MODAL_")}
    env.update({"STUDIO_CLOUD": "off", "HOME": "/tmp/home"}); env.pop("CI", None)
    os.makedirs("/tmp/home", exist_ok=True)
    out = []
    for f in files:
        s = time.time()
        try:
            p = subprocess.run(["dbus-run-session", "--", "node", "--test", "--test-timeout=600000", f], cwd=root, capture_output=True, text=True, timeout=1500, env=env)
            text = p.stdout + p.stderr
            out.append({"file": f, "ok": p.returncode == 0, "s": round(time.time() - s, 1), "counts": {k: int(v) for k, v in COUNT.findall(text)}, "tail": text[-2500:]})
        except subprocess.TimeoutExpired:
            out.append({"file": f, "ok": False, "s": round(time.time() - s, 1), "counts": {}, "tail": "timed out after 1500 s"})
    if os.path.exists("/weights/u2net"):
        try: weights.commit()
        except Exception: pass
    return out


@app.function(image=image, cpu=4, memory=8192, volumes=VOLS, timeout=3600, scaledown_window=15, max_containers=16)
def cpu_shard(tar_name, files):
    return run_files(tar_name, files)


@app.function(image=gpu_image, gpu=["L4", "A10"], cpu=4, memory=16384, volumes=VOLS, timeout=3600, scaledown_window=15, max_containers=2)
def gpu_shard(tar_name, files):
    return run_files(tar_name, files)


def test_files(kind, only):
    pat = {"unit": r"\.test\.(mjs|cjs)$", "e2e": r"\.e2e\.mjs$", "all": r"\.(test\.(mjs|cjs)|e2e\.mjs)$"}[kind]
    files = sorted("tests/" + f for f in os.listdir(os.path.join(ROOT, "tests")) if re.search(pat, f))
    return [f for f in files if not only or re.search(only, f)]


def balance(files, n, times):
    bins = [[0.0, []] for _ in range(max(1, min(n, len(files))))]
    for f in sorted(files, key=lambda f: -times.get(f, 30)):
        b = min(bins, key=lambda b: b[0]); b[1].append(f); b[0] += times.get(f, 30)
    return [b[1] for b in bins if b[1]]


@app.local_entrypoint()
def main(kind: str = "all", shards: int = 12, only: str = "", gpu: str = "", out: str = "", retry_local: bool = False):
    files = test_files(kind, only)
    tfile = os.path.join(os.path.expanduser("~"), ".cache", "aigent-studio", "modal-test-times.json")
    try: times = json.load(open(tfile))
    except Exception: times = {}
    listing = subprocess.run(["git", "ls-files", "-co", "--exclude-standard", "-z"], cwd=ROOT, capture_output=True, check=True).stdout.decode().split("\0")
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w:gz") as t:
        for f in listing:
            p = os.path.join(ROOT, f)
            if f and os.path.isfile(p) and not os.path.islink(p) and not f.startswith(("node_modules/", "effects/.venv")):
                t.add(p, arcname=f, recursive=False)
    data = buf.getvalue(); name = hashlib.sha1(data).hexdigest()[:16] + ".tar.gz"
    if name not in {e.path.strip("/") for e in repo_vol.listdir("/")}:
        with repo_vol.batch_upload() as b:
            b.put_file(io.BytesIO(data), "/" + name)
    gpu_files = [f for f in files if gpu and re.search(gpu, f)]
    cpu_groups = balance([f for f in files if f not in gpu_files], shards, times)
    print(f"{len(files)} files: {sum(map(len, cpu_groups))} on {len(cpu_groups)} CPU shards, {len(gpu_files)} on GPU; repo {len(data) / 1e6:.0f} MB")
    t0 = time.time(); res = []
    calls = [gpu_shard.spawn(name, gpu_files)] if gpu_files else []
    for r in cpu_shard.starmap([(name, g) for g in cpu_groups], order_outputs=False):
        res.extend(r); print(f"  {len(res)}/{len(files)} files back ({time.time() - t0:.0f} s)")
    for c in calls:
        res.extend(c.get())
    sent, back = set(files), {r["file"] for r in res}
    missing = sorted(sent - back)
    for r in res: times[r["file"]] = r["s"]
    os.makedirs(os.path.dirname(tfile), exist_ok=True); json.dump(times, open(tfile, "w"), indent=1)
    tot = {k: sum(r["counts"].get(k, 0) for r in res) for k in ("tests", "pass", "fail", "skipped", "todo", "cancelled")}
    bad = [r for r in res if not r["ok"]]
    if retry_local and bad:  # the container is not yet an exact copy of a dev machine (see the note at the top): a cloud
        print(f"{len(bad)} failed in the cloud; running each again here, one at a time")  # failure counts only if it fails here too
        env = {k: v for k, v in os.environ.items() if not k.startswith("MODAL_")}; env.pop("CI", None)
        for r in bad:
            p = subprocess.run(["node", "--test", r["file"]], cwd=ROOT, capture_output=True, text=True, env=env)
            text = p.stdout + p.stderr
            r.update(local=True, ok=p.returncode == 0, counts={k: int(v) for k, v in COUNT.findall(text)}, tail=text[-2500:])
            print(f"  {r['file']}: {'pass' if r['ok'] else 'FAIL'} here")
        bad = [r for r in res if not r["ok"]]
        tot = {k: sum(r["counts"].get(k, 0) for r in res) for k in tot}
    for r in bad:
        print(f"FAIL {r['file']} ({r['s']} s)\n" + "\n".join(r["tail"].splitlines()[-25:]))
    print(f"files: {len(sent)} sent, {len(back)} back, {len(missing)} missing {missing if missing else ''}")
    print(f"files passed {len(res) - len(bad)}/{len(res)}; node counts " + ", ".join(f"{k} {v}" for k, v in tot.items()) + f"; {time.time() - t0:.0f} s")
    if out:
        json.dump({"files": len(sent), "missing": missing, "totals": tot, "results": res}, open(out, "w"), indent=1)
    if bad or missing or tot["skipped"] or tot["todo"] or tot["cancelled"]:
        raise SystemExit(1)
