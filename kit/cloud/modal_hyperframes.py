"""HyperFrames' engine on Modal, apart from the media stages: it runs a page the agent wrote, so it gets one job's archive and nothing else.
In: the composition archive (bytes, packed by kit/hyperframes/engine.mjs) and { format, args } from kit/hyperframes, sent by the hyperframes
    stage of kit/cloud/modal_stages.py.
Out: the rendered video as bytes. The page renders in a Modal Sandbox made from this function's own image: no files volume (other jobs'
     media), no network, no secrets, a bare environment for the CLI (hyperframes_task.py) and its own ceilings. This function moves the
     archive in and the video out through the Sandbox's file API, so bytes of any size travel with the network closed where the page runs.
     Deployed by npm run cloud:setup beside modal_stages.py, as "<stages app>-hyperframes".
"""
import json
import os
from pathlib import Path

import modal

app = modal.App(os.getenv("STUDIO_STAGES_APP", "aigent-studio-stages") + "-hyperframes")
kit = Path(__file__).resolve().parents[1]
# Node 22 from nodejs.org (its published SHA-256 checked), the pinned CLI from kit/hyperframes/lock (each package checked against its
# integrity hash, no install scripts) and its headless Chrome; Debian's chromium brings the libraries, ffmpeg encodes
NODE = "v22.19.0", "c0649af18e6a24f6fe5535a3e86b341dd49a8e71117c8b68bde973ef834f16f2"
image = (modal.Image.debian_slim(python_version="3.11")
         .apt_install("ffmpeg", "curl", "ca-certificates", "xz-utils", "chromium", "fonts-liberation", "fontconfig")
         .env({"HYPERFRAMES_NO_TELEMETRY": "1", "HYPERFRAMES_NO_UPDATE_CHECK": "1", "HYPERFRAMES_SKIP_SKILLS": "1"})
         .run_commands(f"curl -fsSLo /tmp/node.tar.xz https://nodejs.org/dist/{NODE[0]}/node-{NODE[0]}-linux-x64.tar.xz",
                       f"echo '{NODE[1]}  /tmp/node.tar.xz' | sha256sum -c -", "tar -xJf /tmp/node.tar.xz -C /usr/local --strip-components=1",
                       "rm /tmp/node.tar.xz")
         .add_local_file(kit / "hyperframes/lock/package.json", "/opt/hyperframes/package.json", copy=True)
         .add_local_file(kit / "hyperframes/lock/package-lock.json", "/opt/hyperframes/package-lock.json", copy=True)
         .run_commands("cd /opt/hyperframes && npm ci --ignore-scripts --no-audit --no-fund",
                       "ln -s /opt/hyperframes/node_modules/.bin/hyperframes /usr/local/bin/hyperframes", "hyperframes browser ensure")
         .add_local_dir(kit / "fonts", "/usr/local/share/fonts/studio", ignore=lambda path: Path(path).suffix != ".ttf" or "local" in Path(path).parts, copy=True)
         .run_commands("fc-cache -f")
         # copy=True: in the image itself, since the Sandbox is made from the image alone, without a function's mounts
         .add_local_file(kit / "cloud/stage_task.py", "/studio/kit/cloud/stage_task.py", copy=True)
         .add_local_file(kit / "cloud/hyperframes_task.py", "/studio/kit/cloud/hyperframes_task.py", copy=True)) if modal.is_local() else modal.Image.debian_slim()
OUTPUT = 1 << 30  # kit/hyperframes/engine.mjs LIMITS.output and hyperframes_task.py OUTPUT


@app.function(image=image, cpu=1, memory=3072, timeout=1900, scaledown_window=10, max_containers=2)
def engine(archive, opts):
    # the Sandbox the page runs in: this image, no network, no volumes, no secrets, a time limit, 4 CPUs and 8 GB; always terminated
    box = modal.Sandbox.create(app=app, image=modal.Image.from_id(os.environ["MODAL_IMAGE_ID"]), block_network=True, timeout=1800, cpu=4, memory=8192)
    try:
        box.filesystem.make_directory("/work")
        box.filesystem.write_bytes(archive, "/work/project.tar.gz")
        box.filesystem.write_bytes(json.dumps(opts).encode("utf-8"), "/work/opts.json")  # the options go in as a file, never into the command
        run = box.exec("python", "/studio/kit/cloud/stage_task.py", "hyperframes", "/work/project.tar.gz", "/work/out", "@/work/opts.json")
        run.wait()
        if run.returncode:
            raise RuntimeError("hyperframes render failed: " + run.stderr.read()[-800:])
        if box.filesystem.stat("/work/out").size > OUTPUT:
            raise ValueError("The HyperFrames render is too big")
        return box.filesystem.read_bytes("/work/out")
    finally:
        box.terminate()
