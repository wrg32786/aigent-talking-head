"""Sends one whole render to Modal and brings its files home (kit/cloud/whole.mjs starts it, in a Python that has modal).
In:  a job file: {id, key, name, root, steps, tars: [{sha, file}], files: [{path, sha, mtime, file} | {path, empty}]}; a file is sent only
     when its content is not on the Volume yet
Out: the steps' own lines on stdout as they come; <job file>.result.json {code, files, gone, secs, up_mb, up_s, down_mb, down_s}; the
     changed files under <job file>.out/<sha>. Exit 0 when the cloud ran the steps, whatever they returned; 3 when it did not.
"""
import json, os, signal, sys, threading, time
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
WAIT = 300  # seconds in line for a free cloud machine before the render is made on the person's computer


def main(path):
    if os.environ.get("STUDIO_TEST") and os.environ.get("STUDIO_TEST_CLOUD") != "1":
        sys.exit("a test run never calls Modal (STUDIO_TEST is set); STUDIO_TEST_CLOUD=1 lets one")
    import modal, modal_whole
    from modal_bridge import own_fn
    sys.stdout.reconfigure(encoding="utf-8", errors="replace", line_buffering=True)
    with open(path, encoding="utf-8") as f:
        job = json.load(f)
    fn, vol = own_fn("modal_whole", "whole"), modal.Volume.from_name(modal_whole.VOL, create_if_missing=True, version=2)
    t = time.time()
    need = {r["sha"]: r["file"] for r in job["tars"] + job["files"] if r.get("sha")}
    try:
        have = {e.path.rsplit("/", 1)[-1] for e in vol.iterdir("/blobs", recursive=False)}
    except Exception:  # the first render: nothing is there yet
        have = set()
    new = {h: f for h, f in need.items() if h not in have}
    up = sum(os.path.getsize(f) for f in new.values())
    if new:
        print(f"cloud: sending {len(new)} files, {up / 1048576:.0f} MB", flush=True)
        with vol.batch_upload(force=True) as b:
            for h, f in new.items():
                b.put_file(f, "/blobs/" + h)
    up_s = time.time() - t
    print(f"cloud: {up / 1048576:.0f} MB up in {up_s:.0f} s, {len(need) - len(new)} files were there already", flush=True)
    call = {**job, "tars": [r["sha"] for r in job["tars"]], "files": [{k: v for k, v in r.items() if k != "file"} for r in job["files"]]}
    end, alive = None, modal.Dict.from_name(modal_whole.APP_NAME + "-alive", create_if_missing=True)

    def beat():  # the cloud machine ends the render when this count stops (modal_whole.py watch)
        n = 0
        while True:
            try:
                alive[job["id"]] = n
            except Exception:
                pass
            n += 1; time.sleep(10)

    def stop(*_):  # Cancel in Studio on Linux and a Mac; Windows ends this program at once, and the count stops
        alive[job["id"]] = "stop"; os._exit(143)
    signal.signal(signal.SIGTERM, stop)
    threading.Thread(target=beat, daemon=True).start()
    up = threading.Event()

    def line():  # 12-15: no 32-core machine was free for minutes, and nothing said so
        for s in range(30, WAIT + 1, 30):
            if up.wait(30):
                return
            print(f"cloud: waiting for a free cloud machine ({s} s)", flush=True)
        alive[job["id"]] = "stop"  # if one comes after all, it ends at once
        print("cloud: no cloud machine came free", flush=True)
        os._exit(3)
    threading.Thread(target=line, daemon=True).start()
    for ev in fn.remote_gen(call):
        up.set()
        if "line" in ev:
            print(ev["line"], flush=True)
        else:
            end = ev
    if not end:
        raise RuntimeError("the cloud stopped before the render ended")
    t, out, mine = time.time(), path + ".out", {r["sha"] for r in job["files"] if r.get("sha")}
    os.makedirs(out, exist_ok=True)
    get = {r["sha"]: r["size"] for r in end["files"] if r["sha"] not in mine}

    def fetch(h):
        with open(os.path.join(out, h), "wb") as f:
            vol.read_file_into_fileobj("/blobs/" + h, f)
        if os.path.getsize(os.path.join(out, h)) != get[h]:
            raise RuntimeError("a file came back short")
    with ThreadPoolExecutor(8) as pool:
        list(pool.map(fetch, sorted(get, key=get.get, reverse=True)))
    end.update(up_mb=round(up / 1048576, 1), up_s=round(up_s, 1), down_mb=round(sum(get.values()) / 1048576, 1), down_s=round(time.time() - t, 1))
    with open(path + ".result.json", "w", encoding="utf-8") as f:
        json.dump(end, f)
    print(f"cloud: {end['down_mb']:.0f} MB back in {end['down_s']:.0f} s", flush=True)


if __name__ == "__main__":
    try:
        main(sys.argv[1])
    except SystemExit:
        raise
    except BaseException as e:
        print(f"cloud: the whole render did not run ({type(e).__name__}: {str(e)[:400]})", flush=True)
        sys.exit(3)
