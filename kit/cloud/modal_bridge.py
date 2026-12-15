# Runs one cloud task on Modal, in a Python that has the modal package (kit/cloud/providers.py starts it). It deploys
# kit/cloud/modal_app.py when that code changed since the last deploy, then calls the deployed functions.
#   python kit/cloud/modal_bridge.py <ping|matte|video_matte|depth|retime|denoise|whisper|shards|render|wan|deploy|serve> <job folder>
# In:  <job folder>/job.json and the files it names (frames, WAVs, a repo tarball, a render's picture and chunks); the
#      Modal token from the environment or ~/.modal.toml (cloud_env.clean_env already dropped a malformed one)
# Out: <job folder>/result.json {"ok": true, ...} or {"ok": false, "error": ...}; matte and video_matte write out/<id>.png, render
#      out/<chunk>.mp4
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
    if os.environ.get("STUDIO_INSIDE"):  # a whole render in the cloud uses what is deployed; only a person's computer deploys
        return modal.Function.from_name(modal_app.APP_NAME, name)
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
    # the weights are put in the Volume first, once, on a plain CPU container: the 928 MB portrait file is fetched one time ever,
    # not once per GPU container, and nothing is billed on a GPU for the download
    try:
        name, mb, had = fn("ensure_weights").remote(job["model"])
        note(f"{name} weights: {mb} MB, " + ("already in the Volume" if had else "fetched into the Volume now"))
    except Exception as e:
        note(f"could not check the weights ahead of the GPU ({e}); the GPU containers fetch them if needed")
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


def own_fn(mod, name):
    """A function of a Studio app that has its own Modal app (modal_video_matte.py, modal_align.py), deployed when that
    file changed. Each keeps its own record of what is deployed (modal-deploy-<file>.json), so none of them ever
    redeploys aigent-studio-cloud."""
    import contextlib, importlib, modal
    V = importlib.import_module(mod)
    if os.environ.get("STUDIO_INSIDE"):
        return modal.Function.from_name(V.APP_NAME, name)
    h = hashlib.sha1(modal.__version__.encode())
    for f in [os.path.join(HERE, mod + ".py")] + [os.path.join(os.path.dirname(KIT), x) for x in getattr(V, "DEPENDS", [])]:
        with open(f, "rb") as fh:
            h.update(fh.read())
    h = h.hexdigest()
    state = os.path.join(os.path.dirname(STATE), f"modal-deploy-{mod}.json")
    try:
        with open(state, encoding="utf-8") as f:
            old = json.load(f).get("hash")
    except Exception:
        old = None
    if old != h:
        t = time.time()
        note(f"deploying {V.APP_NAME} to Modal (once per code change; the first image build takes a few minutes)")
        with contextlib.redirect_stdout(sys.stderr), modal.enable_output():
            V.app.deploy(name=V.APP_NAME)
        os.makedirs(os.path.dirname(state), exist_ok=True)
        with open(state, "w", encoding="utf-8") as f:
            json.dump({"hash": h, "at": time.time()}, f)
        note(f"deployed in {time.time() - t:.0f} s")
    return modal.Function.from_name(V.APP_NAME, name)


def run_video_matte(job, job_dir):
    """The video quality (kit/cloud/cloud_matte.py prefetch): the source video goes to the video Volume once (named by
    its hash), every SEED_EVERY-th frame of each track is matted with BiRefNet portrait (the matte function), and SAM 2.1
    + ViTMatte follow the person from the first of those with a person in it, one track per GPU container. out/<id>.png
    for every frame."""
    import modal_video_matte as V
    segs = job["segments"]
    f = own_fn("modal_video_matte", "track_and_matte")
    t = time.time()
    name = V.put_video(job["src"])
    note(f"video: the source is in the Volume as {name} ({time.time() - t:.0f} s)")
    note(f"video: {len(segs)} tracks; matting their seed frames")
    seeds = run_matte({"model": "birefnet-portrait", "frames": [{"id": f"{i}-{k}", "file": fn} for i, g in enumerate(segs) for k, fn in g["seeds"]]}, job_dir)["frames"]
    out_dir = os.path.join(job_dir, "out"); os.makedirs(out_dir, exist_ok=True)
    args = [(name, {"k0": g["k0"], "k1": g["k1"], "seeds": [[k, read(job_dir, seeds[f"{i}-{k}"])] for k, _ in g["seeds"]]}, {"size": job["size"]}) for i, g in enumerate(segs)]
    done, gpu_s, t = {}, 0.0, time.time()
    for i, r in enumerate(f.starmap(args)):   # in order: answer i is track i
        for fid, png in zip(segs[i]["ids"], r["alphas"]):
            p = os.path.join(out_dir, f"{fid}.png")
            with open(p, "wb") as fh:
                fh.write(png)
            done[fid] = p
        gpu_s += r["t"].get("total", 0)
        if r["note"]:
            note(f"video: WARNING track {i + 1}: {r['note']}"); continue
        if r["seed_k"] != segs[i]["k0"]:
            note(f"video: track {i + 1} has nobody in its first frame; seeded on frame {r['seed_k']}, tracked back to {segs[i]['k0']}")
        note(f"video: track {i + 1}/{len(segs)}, {len(r['alphas'])} frames on {r['gpu']} in {r['t']['total']} s (SAM {r['t']['sam_track']} s, ViTMatte {r['t']['vitmatte']} s, models {r['t']['models']} s), {time.time() - t:.0f} s since the call")
    return {"frames": done, "infer_s": round(gpu_s, 2), "calls": len(segs), "call_s": round(time.time() - t, 2)}


def run_retime(job, job_dir):
    """Slow motion (kit/retime.py): the source video goes to the video Volume once (modal_video_matte.put_video), then
    Practical-RIFE (modal_rife.py) makes each run's frames at its speed, one run per GPU container. out/<i>.mp4 per run."""
    import modal_video_matte as V
    runs, t = job["runs"], time.time()
    f, name = own_fn("modal_rife", "retime"), V.put_video(job["src"])
    out_dir = os.path.join(job_dir, "out"); os.makedirs(out_dir, exist_ok=True)
    done, gpu_s = [], 0.0
    for i, r in enumerate(f.starmap([(name, {"k0": g["k0"], "k1": g["k1"]}, {"speed": g["speed"], "size": job["size"]}) for g in runs])):
        p = os.path.join(out_dir, f"{i}.mp4")
        with open(p, "wb") as fh:
            fh.write(r["video"])
        done.append({"file": p, "frames": r["frames"]}); gpu_s += r["t"]["total"]
        note(f"retime: run {i + 1}/{len(runs)}, {r['frames']} frames on {r['gpu']} in {r['t']['total']} s, {time.time() - t:.0f} s since the call")
    return {"runs": done, "infer_s": round(gpu_s, 2), "calls": len(runs), "call_s": round(time.time() - t, 2)}


def run_depth(job, job_dir):
    """Depth for runs of frames (kit/near.py): the source video goes to the video Volume once (modal_video_matte.put_video),
    then Depth Anything 3 (modal_depth.py) gives each run's frames, one run per GPU container. out/<id>.png per frame."""
    import modal_video_matte as V
    segs, t = job["segments"], time.time()
    f, name = own_fn("modal_depth", "depth"), V.put_video(job["src"])
    out_dir = os.path.join(job_dir, "out"); os.makedirs(out_dir, exist_ok=True)
    done, gpu_s = {}, 0.0
    for i, r in enumerate(f.starmap([(name, {"k0": g["k0"], "k1": g["k1"]}, {"size": job["size"]}) for g in segs])):
        for fid, png in zip(segs[i]["ids"], r["depths"]):
            p = os.path.join(out_dir, f"{fid}.png")
            with open(p, "wb") as fh:
                fh.write(png)
            done[fid] = p
        gpu_s += r["t"]["total"]
        note(f"depth: run {i + 1}/{len(segs)}, {len(r['depths'])} frames on {r['gpu']} in {r['t']['total']} s, {time.time() - t:.0f} s since the call")
    return {"frames": done, "infer_s": round(gpu_s, 2), "calls": len(segs), "call_s": round(time.time() - t, 2)}


def run_wan(job, job_dir):
    """A generated clip (kit/studio/gen.mjs, provider "studio"): the weights verified on a CPU (modal_wan.prepare), a picture
    to the video Volume when there is one, then Wan2.2-TI2V-5B on a GPU (modal_wan.generate). The clip is streamed to
    out/clip.mp4 and removed from the Volume."""
    import modal_video_matte as V
    t = time.time()
    p = own_fn("modal_wan", "prepare").remote()
    note(f"wan: weights {'already verified' if p['cached'] else 'downloaded and verified'} in {p['prepare_s']} s")
    pic = V.put_video(job["image"]) if job.get("image") else None
    r = own_fn("modal_wan", "generate").remote({k: job.get(k) for k in ("prompt", "negative", "seed", "steps", "aspect")} | {"image": pic})
    out_dir = os.path.join(job_dir, "out"); os.makedirs(out_dir, exist_ok=True)
    clip = os.path.join(out_dir, "clip.mp4")
    try:
        with open(clip + ".part", "wb") as fh:
            V.videos.read_file_into_fileobj(r["name"], fh)
        os.replace(clip + ".part", clip)
    finally:
        try:
            V.videos.remove_file(r["name"])
        except Exception as e:  # a stale clip costs storage, not the result
            note(f"wan: {r['name']} stays on the Volume ({type(e).__name__})")
    note(f"wan: {r['frames']} frames on {r['gpu']} in {r['t']['total']} s (generate {r['t']['generate']} s), {time.time() - t:.0f} s since the call")
    return {"file": clip, "frames": r["frames"], "gpu": r["gpu"], "infer_s": r["t"]["total"], "t": r["t"], "prepare": p, "call_s": round(time.time() - t, 2)}


def run_denoise(job, job_dir):
    """Cleaner take sound (kit/denoise.py): the 48 kHz WAV goes to the video Volume once (modal_video_matte.put_video), then
    DeepFilterNet3 (modal_denoise.py) on a cloud CPU. out/clean.wav, with the input's samples and channels."""
    import modal_video_matte as V
    t, f, name = time.time(), own_fn("modal_denoise", "denoise"), V.put_video(job["wav"])
    r = f.remote(name, job.get("opts") or {})
    out_dir = os.path.join(job_dir, "out"); os.makedirs(out_dir, exist_ok=True)
    p = os.path.join(out_dir, "clean.wav")
    with open(p, "wb") as fh:
        fh.write(r["wav"])
    note(f"denoise: {r['samples']} samples x {r['channels']} in {r['t']['total']} s, {time.time() - t:.0f} s since the call")
    return {"file": p, "samples": r["samples"], "infer_s": r["t"]["total"], "call_s": round(time.time() - t, 2)}


def run_whisper(job, job_dir):
    jobs = [dict({k: v for k, v in j.items() if k != "file"}, wav=read(job_dir, j["file"])) for j in job["jobs"]]
    t = time.time()
    res = list(fn("whisper").map(jobs))
    if os.environ.get("TX_ALIGN", "on").strip().lower() != "off":  # word times from the sound (modal_align.py); Whisper's stay if it fails
        try:
            a = time.time()
            got = list(own_fn("modal_align", "align").starmap([(j["wav"], r["words"], float(j.get("t0") or 0)) for j, r in zip(jobs, res)]))
            for r, g in zip(res, got):
                r["words"], r["aligned"] = g["words"], g["moved"]
            note(f"aligned {sum(g['moved'] for g in got)} of {sum(len(r['words']) for r in res)} words to the sound in {time.time() - a:.0f} s")
        except Exception as e:
            note(f"alignment did not run ({type(e).__name__}: {str(e)[:200]}); Whisper's word times stay")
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


def kit_code(job_dir):
    """The kit's code that a render chunk runs (its .cjs, .mjs, .js and .json files; no media, fonts, Studio page or
    presets of the person), as kit-<hash>.tar.gz in the job folder: on the Volume once per version of the kit."""
    import tarfile
    skip = {"node_modules", "example", "public", "web", "local", "__pycache__"}  # media are left out by their extension
    files = []
    for d, ds, fs in os.walk(KIT):
        ds[:] = sorted(x for x in ds if x not in skip and not x.startswith("."))
        files += [os.path.join(d, f) for f in sorted(fs) if f.endswith((".cjs", ".mjs", ".js", ".json"))]
    h = hashlib.sha1()
    for f in files:
        with open(f, "rb") as fh:
            h.update(os.path.relpath(f, KIT).encode() + b"\0" + fh.read())
    name = "kit-" + h.hexdigest()[:16] + ".tar.gz"
    with tarfile.open(os.path.join(job_dir, name), "w:gz") as t:
        for f in files:
            t.add(f, arcname="kit/" + os.path.relpath(f, KIT).replace(os.sep, "/"))
    return name


def run_render(job, job_dir):
    """A reel's final picture in time chunks (kit/cloud/render-chunks.mjs): the job's files go to the render Volume once,
    every chunk is made on its own CPU container, out/<k>.mp4 come back, and the job's files leave the Volume."""
    import modal, modal_app
    vol = modal.Volume.from_name(modal_app.RENDER_VOL, create_if_missing=True)
    kit, jid, n = kit_code(job_dir), job["id"], len(job["chunks"])
    entries = vol.listdir("/")
    up = sum(os.path.getsize(os.path.join(job_dir, x)) for x in job["upload"])
    f = fn("render_chunk")  # deploys first when modal_app.py changed
    t = time.time()
    with vol.batch_upload(force=True) as b:
        if kit not in {e.path.strip("/") for e in entries}:
            b.put_file(os.path.join(job_dir, kit), "/" + kit)
        for x in job["upload"]:
            b.put_file(os.path.join(job_dir, x), f"/{jid}/{x}")
    up_s = time.time() - t
    for e in entries:  # the kit's code of earlier versions, a day old: a render uses its own within minutes
        if e.path.strip("/").startswith("kit-") and e.path.strip("/") != kit and time.time() - e.mtime > 86400:
            vol.remove_file(e.path)
    note(f"render: {up / 1048576:.0f} MB up in {up_s:.0f} s; {n} chunks on their own containers")
    from concurrent.futures import ThreadPoolExecutor
    out, per, called = os.path.join(job_dir, "out"), [], time.time()
    os.makedirs(out, exist_ok=True)

    def fetch(k):  # each chunk comes down from the Volume as soon as it is made, several at once
        with open(os.path.join(out, f"{k}.mp4"), "wb") as fh:
            vol.read_file_into_fileobj(f"/{jid}/out/{k}.mp4", fh)
    try:
        with ThreadPoolExecutor(8) as pool:
            got = []
            for r in f.map([jid] * n, [kit] * n, job["chunks"], order_outputs=False):
                got.append(pool.submit(fetch, r["k"])); per.append(dict(r, called=called))
                note(f"render: chunk {r['k']} made ({len(per)}/{n}), its work {r['end'] - r['secs'] - called:.0f} s after the call on a container {'started for it' if r['boot'] > called - 1 else 'already up'}: {r['secs']} s (cutting {r.get('cut_s', 0):.1f} s, assemble.cjs {r.get('assemble_s', 0):.1f} s), {time.time() - t:.0f} s in all")
            for g in got:
                g.result()
        note(f"render: all {n} chunks here, {time.time() - t:.0f} s in all")
        down = sum(r["size"] for r in per)
    finally:
        try:
            vol.remove_file("/" + jid, recursive=True)
        except Exception as e:  # a stale job folder costs storage, not the render
            note(f"render: the job's files stay on the Volume ({type(e).__name__}); `modal volume rm {modal_app.RENDER_VOL} /{jid} -r` clears them")
    return {"upload_s": round(up_s, 2), "up_bytes": up, "down_bytes": down, "chunks": per, "call_s": round(time.time() - t, 2),
            "cpu": modal_app.RENDER_CPU, "gib": modal_app.RENDER_GIB, "idle": modal_app.SCALEDOWN}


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
    if os.environ.get("STUDIO_TEST") and os.environ.get("STUDIO_TEST_CLOUD") != "1":  # kit/check.mjs, kit/smoke.mjs, tests/
        msg = "a test run never deploys to or calls Modal (STUDIO_TEST is set); STUDIO_TEST_CLOUD=1 lets one"
        if len(sys.argv) > 2 and sys.argv[1] != "serve" and os.path.isdir(sys.argv[2]):
            with open(os.path.join(sys.argv[2], "result.json"), "w", encoding="utf-8") as f:
                json.dump({"ok": False, "error": msg}, f)
        note(msg); sys.exit(1)
    if len(sys.argv) < 3:
        raise SystemExit("usage: modal_bridge.py <ping|matte|video_matte|depth|retime|denoise|whisper|shards|render|wan|deploy|serve> <job folder>")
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
            out = {"matte": run_matte, "video_matte": run_video_matte, "depth": run_depth, "retime": run_retime, "denoise": run_denoise, "whisper": run_whisper, "shards": run_shards, "render": run_render, "wan": run_wan}[task](job, job_dir)
        out["ok"] = True
    except Exception as e:  # the caller falls back to this machine; say why without any secret
        out = {"ok": False, "error": f"{type(e).__name__}: {str(e)[-1500:]}"}
        note("failed:", out["error"])
    with open(res_path, "w", encoding="utf-8") as f:
        json.dump(out, f)
    sys.exit(0 if out["ok"] else 1)


if __name__ == "__main__":
    main()
