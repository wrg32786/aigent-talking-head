# Cloud backends behind one small interface, so Modal is one plug and another (RunPod, a home GPU box) can be added
# next to it without touching the steps that use the cloud.
# In:  a task name (ping, matte, video_matte, depth, whisper, shards, render) and a job folder holding job.json plus its input files
# Out: Provider.run() -> the parsed result.json the backend wrote into the job folder; raises CloudError on any failure,
#      and the caller runs the step on this machine instead
import json, os, subprocess, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))


class CloudError(RuntimeError):
    pass


class Provider:
    """A backend runs a task on a job folder and leaves result.json in it."""
    name = "none"

    def run(self, task, job_dir, timeout=900):
        raise NotImplementedError


class ModalProvider(Provider):
    """Modal (modal.com): per-second billing, GPU for the cut-out and Whisper, CPU containers for test shards and the
    time chunks of a final render.
    The modal package can live in another Python than the one running the step (the effects venv has no modal), so
    the work goes through kit/cloud/modal_bridge.py in a Python that has it (kit/cloud/cloud_env.py modal_python)."""
    name = "modal"

    def run(self, task, job_dir, timeout=900):
        import cloud_env
        py = cloud_env.modal_python()
        if not py:
            raise CloudError("no Python with the modal package")
        res = os.path.join(job_dir, "result.json")
        if os.path.exists(res):
            os.remove(res)
        t0 = time.time()
        try:
            # the bridge's notes (deploys, container starts, progress) go straight to our stderr
            p = subprocess.run([py, os.path.join(HERE, "modal_bridge.py"), task, job_dir], env=cloud_env.clean_env(),
                               stdout=sys.stderr, stderr=sys.stderr, timeout=timeout)
        except subprocess.TimeoutExpired:
            raise CloudError(f"modal {task} took over {timeout} s")
        if p.returncode != 0 or not os.path.exists(res):
            raise CloudError(f"modal {task} failed (exit {p.returncode})")
        with open(res, encoding="utf-8") as f:
            out = json.load(f)
        if not out.get("ok"):
            raise CloudError(out.get("error") or f"modal {task} failed")
        out.setdefault("wall_s", round(time.time() - t0, 2))
        return out


REGISTRY = {"modal": ModalProvider}


def get(name):
    cls = REGISTRY.get(name)
    if not cls:
        raise CloudError(f"no cloud backend called {name}")
    return cls()


if __name__ == "__main__":  # python kit/cloud/providers.py <task> <job folder>: run one task on the configured cloud
    sys.path.insert(0, HERE)
    import cloud_env
    prov = cloud_env.provider()
    if not prov:
        print(json.dumps({"ok": False, "error": cloud_env.status().get("why") or "the cloud is off (STUDIO_CLOUD=modal turns it on)"}))
        sys.exit(2)
    try:
        r = prov.run(sys.argv[1], sys.argv[2], timeout=int(os.environ.get("STUDIO_CLOUD_TIMEOUT") or 1800))
        print(json.dumps({"ok": True, "result": "result.json"}))
    except Exception as e:  # CloudError from the imported copy of this file is another class than __main__'s
        print(json.dumps({"ok": False, "error": str(e)})); sys.exit(1)
