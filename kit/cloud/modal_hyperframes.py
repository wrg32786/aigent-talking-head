"""HyperFrames' engine on Modal, apart from the media stages: it runs a page the agent wrote, so it gets one job's archive and nothing else.
In: the composition archive (bytes, packed by kit/hyperframes/engine.mjs) and { format, args } from kit/hyperframes, sent by the hyperframes
    stage of kit/cloud/modal_stages.py.
Out: the rendered video as bytes. The engine has no files volume (other jobs' media), no network, a bare environment (hyperframes_task.py)
     and its own ceilings. Deployed by npm run cloud:setup beside modal_stages.py, as "<stages app>-hyperframes".
"""
import os
import sys
import tempfile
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
         .add_local_file(kit / "cloud/hyperframes_task.py", "/studio/kit/cloud/hyperframes_task.py")) if modal.is_local() else modal.Image.debian_slim()


@app.function(image=image, cpu=4, memory=8192, timeout=1800, scaledown_window=10, max_containers=2, block_network=True)
def engine(archive, opts):
    sys.path.insert(0, "/studio/kit/cloud")
    from hyperframes_task import render
    with tempfile.TemporaryDirectory() as temp:
        src, dst = Path(temp) / "project.tar.gz", Path(temp) / "out"
        src.write_bytes(archive)
        render(str(src), str(dst), opts)
        return dst.read_bytes()
