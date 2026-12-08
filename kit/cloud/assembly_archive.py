"""Transport data-only assembly recipes and their explicitly listed assets.
In: a private manifest, or a Studio-generated archive.
Out: deterministic ZIP, validated assembly, or local video and mix record.
"""
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile

KIT = Path(__file__).resolve().parents[1]

def pack(manifest, dst):
    job = json.loads(Path(manifest).read_text(encoding="utf-8"))
    with zipfile.ZipFile(dst, "w") as z:
        z.writestr(zipfile.ZipInfo("job.json"), json.dumps(job["spec"]))
        for src, name in job["files"]:
            with open(src, "rb") as f, z.open(zipfile.ZipInfo(name), "w", force_zip64=True) as g:
                shutil.copyfileobj(f, g)

def extract(archive, root, pattern):
    with zipfile.ZipFile(archive) as z:
        if sum(i.file_size for i in z.infolist()) > 16 * 1024**3:
            raise ValueError("Media archive too large")
        for i in z.infolist():
            if not re.fullmatch(pattern, i.filename):
                raise ValueError("Unexpected file")
            dst = root / i.filename
            dst.parent.mkdir(parents=True, exist_ok=True)
            with z.open(i) as f, dst.open("xb") as g:
                shutil.copyfileobj(f, g)

def assemble(stage, src, dst):
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        extract(src, root, r"job\.json|media/\d+\.[a-z0-9]{2,5}")
        job = json.loads((root / "job.json").read_text(encoding="utf-8"))
        for key, name in [("cut","cut.json"), ("faces","facezone.json"), ("hits","sfx-hits.json"), ("fx","fx-hits.json")]:
            if key in job:
                (root / name).write_text(json.dumps(job[key]), encoding="utf-8")
        for key in ["captions", "theme"]:
            if key in job:
                (root / (key + ".js")).write_text("window." + key.upper() + "=" + json.dumps(job[key]) + ";", encoding="utf-8")
        keys = {"BASE", "BASEONLY", "SAMPLE_FAST", "SAMPLE_MUTE", "SAMPLE_SCALE", "SPLIT_NO_MASK",
                "SPLIT_AS_MASKED", "REEL_EFFORT", "NOSFX", "NOBED", "BEDVOL", "BEDNOFADE", "MASK_MODEL", "OVL_OFF"}
        opts = {k: str(v) for k,v in job["opts"].items() if k in keys}
        if "fx" in job:
            opts["FX_HITS"] = "fx-hits.json"
        if stage == "base":
            opts["BASEONLY"] = "1"
            opts["STUDIO_BASE_PIECES"] = "1"
        env = {"PATH": os.defpath + os.pathsep + os.environ.get("PATH", ""), "STUDIO_CLOUD": "off", **opts}
        subprocess.run(["node", KIT / "assemble.cjs", "out.mp4"], env=env, cwd=root, check=True,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        with zipfile.ZipFile(dst, "w") as z:
            z.write(root / "out.mp4", "out.mp4")
            if (root / "out.sounds.json").exists():
                z.write(root / "out.sounds.json", "sound.json")

if __name__ == "__main__":
    if sys.argv[1] == "pack":
        pack(*sys.argv[2:])
    elif sys.argv[1] == "result":
        extract(sys.argv[2], Path(sys.argv[3]), r"out\.mp4|sound\.json")
