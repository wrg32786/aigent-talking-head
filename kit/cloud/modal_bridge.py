# Runs one cloud task on Modal, in a Python that has the modal package (kit/cloud/providers.py starts it). It deploys
# kit/cloud/modal_app.py when that code changed since the last deploy, then calls the deployed functions.
#   python kit/cloud/modal_bridge.py <ping|matte|whisper|shards|deploy|serve> <job folder>
# In:  <job folder>/job.json and the files it names (frames, WAVs, a repo tarball); the Modal token from the
#      environment or ~/.modal.toml (cloud_env.clean_env already dropped a malformed environment token)
# Out: <job folder>/result.json {"ok": true, ...} or {"ok": false, "error": ...}; matte writes out/<id>.png
# Never prints a token.
import hashlib, json, os, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
KIT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
STATE = os.path.join(os.path.expanduser("~"), ".cache", "aigent-studio", "modal-deploy.json")
MATTE_PER_GPU = 12  # frames per container before another GPU is worth its cold start (about 10 s each)
MATTE_GPUS = 4      # at most (modal_app.py max_containers)


def note(*a):
    print("cloud:", *a, file=sys.stderr, flush=True)


def code_hash():
    import modal
    h = hashlib.sha1(modal.__version__.encode())
    for f in (os.path.join(HERE, "modal_app.py"), os.path.join(KIT, "mask_refine.py"), os.path.join(KIT, "studio", "tx_chunks.py")):
        with open(f, "rb") as fh:
            h.update(fh.read())
    return h.hexdigest()


def deployed_hash():
    try:
        with open(STATE, encoding="utf-8") as f:
            return json.load(f).get("hash")
    except Exception:
        return None


def deploy():
    import modal, modal_app
    t = time.time()
    note("deploying the Studio cloud functions to Modal (once per code change; the first build of the images takes a few minutes)")
    import contextlib
    with contextlib.redirect_stdout(sys.stderr), modal.enable_output():  # stdout is the serve protocol
        modal_app.app.deploy(name=modal_app.APP_NAME)
    os.makedirs(os.path.dirname(STATE), exist_ok=True)
    with open(STATE, "w", encoding="utf-8") as f:
        json.dump({"hash": code_hash(), "at": time.time()}, f)
    note(f"deployed in {time.time() - t:.0f} s")


def fn(name):
    import modal, modal_app
    if deployed_hash() != code_hash():
        deploy()
    f = modal.Function.from_name(modal_app.APP_NAME, name)
    try:
        f.hydrate()
    except Exception:
        deploy(); f = modal.Function.from_name(modal_app.APP_NAME, name); f.hydrate()
    return f


def read(job_dir, name):
    with open(os.path.join(job_dir, name), "rb") as f:
        return f.read()


def run_matte(job, job_dir):
    frames = job["frames"]
    n_calls = max(1, min(MATTE_GPUS, -(-len(frames) // MATTE_PER_GPU)))
    size = -(-len(frames) // n_calls)
    batches = [[(x["id"], read(job_dir, x["file"])) for x in frames[i:i + size]] for i in range(0, len(frames), size)]
    out_dir = os.path.join(job_dir, "out"); os.makedirs(out_dir, exist_ok=True)
    f, done, gpu_s, per = fn("matte"), {}, 0.0, []
    t = time.time()
    for res in f.map([job["model"]] * len(batches), batches):
        for fid, png, secs in res:
            p = os.path.join(out_dir, f"{fid}.png")
            with open(p, "wb") as fh:
                fh.write(png)
            done[fid] = p; gpu_s += secs; per.append(secs)
        note(f"matte {len(done)}/{len(frames)} frames, {time.time() - t:.0f} s")
    per.sort()
    note(f"matte per frame: first-in-container frames included, median {per[len(per) // 2] if per else 0} s, max {per[-1] if per else 0} s")
    return {"frames": done, "infer_s": round(gpu_s, 2), "calls": len(batches), "call_s": round(time.time() - t, 2), "median_s": per[len(per) // 2] if per else None}


def run_whisper(job, job_dir):
    jobs = [dict({k: v for k, v in j.items() if k != "file"}, wav=read(job_dir, j["file"])) for j in job["jobs"]]
    t = time.time()
    res = list(fn("whisper").map(jobs))
    return {"results": res, "call_s": round(time.time() - t, 2)}


def run_shards(job, job_dir):
    """The repo tarball goes to the shards Volume once (named by its hash), then every shard reads it from there."""
    import modal
    tar = os.path.join(job_dir, job["repo"])
    with open(tar, "rb") as fh:
        name = hashlib.sha1(fh.read()).hexdigest()[:16] + ".tar.gz"
    vol = modal.Volume.from_name("aigent-studio-shards", create_if_missing=True)
    have = {e.path.strip("/") for e in vol.listdir("/")}
    t = time.time()
    if name not in have:
        with vol.batch_upload() as b:
            b.put_file(tar, "/" + name)
        note(f"uploaded the repo ({os.path.getsize(tar) / 1048576:.0f} MB) in {time.time() - t:.0f} s")
    groups = job["groups"]
    f = fn("shard")
    res = []
    for g in f.starmap([(name, grp, job.get("env")) for grp in groups], order_outputs=False):
        res.extend(g); note(f"shards: {len(res)} test files back")
    return {"results": res, "call_s": round(time.time() - t, 2), "tar": name}


def serve(job_dir):
    """One frame per line on stdin ({"model", "file"}), one answer per line on stdout ({"ok", "file"}), until stdin
    closes: the Modal client and the GPU container stay warm between frames."""
    f = fn("matte")
    for line in sys.stdin:
        if not line.strip():
            continue
        try:
            req = json.loads(line)
            with open(req["file"], "rb") as fh:
                jpg = fh.read()
            [(fid, png, secs)] = f.remote(req["model"], [("x", jpg)])
            out = req["file"] + ".png"
            with open(out, "wb") as fh:
                fh.write(png)
            ans = {"ok": True, "file": out, "infer_s": secs}
        except Exception as e:
            ans = {"ok": False, "error": f"{type(e).__name__}: {str(e)[:300]}"}
        sys.stdout.write(json.dumps(ans) + "\n"); sys.stdout.flush()


def main():
    if len(sys.argv) < 3:
        raise SystemExit("usage: modal_bridge.py <ping|matte|whisper|shards|deploy|serve> <job folder>")
    task, job_dir = sys.argv[1], sys.argv[2]
    if task == "serve":
        return serve(job_dir)
    res_path = os.path.join(job_dir, "result.json")
    try:
        job = {}
        if os.path.exists(os.path.join(job_dir, "job.json")):
            with open(os.path.join(job_dir, "job.json"), encoding="utf-8") as f:
                job = json.load(f)
        if task == "deploy":
            deploy(); out = {}
        elif task == "ping":
            fn("matte"); out = {}
        else:
            out = {"matte": run_matte, "whisper": run_whisper, "shards": run_shards}[task](job, job_dir)
        out["ok"] = True
    except Exception as e:  # the caller falls back to this machine; say why without any secret
        out = {"ok": False, "error": f"{type(e).__name__}: {str(e)[-1500:]}"}
        note("failed:", out["error"])
    with open(res_path, "w", encoding="utf-8") as f:
        json.dump(out, f)
    sys.exit(0 if out["ok"] else 1)


if __name__ == "__main__":
    main()
