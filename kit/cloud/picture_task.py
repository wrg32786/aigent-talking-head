"""Prepare trusted Studio chunk data for the existing renderer without accepting executable job scripts.
In: a staged graded picture, frame sequences, masks, B-roll and chunk specifications.
Out: a deterministic bundle or one silent MP4.
"""
import json
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import zipfile

KIT = Path(__file__).resolve().parents[1]

def pack(job, output):
    folder = Path(job)
    data = json.loads((folder / "job.json").read_text(encoding="utf-8"))
    with zipfile.ZipFile(output,"w") as z:
        for f in data["upload"]:
            if f in {"captions.js","theme.js"}:
                continue
            with (folder/f).open("rb") as src, z.open(zipfile.ZipInfo(f),"w",force_zip64=True) as dst:
                shutil.copyfileobj(src,dst)
        z.writestr(zipfile.ZipInfo("parts.json"),json.dumps(data["chunks"]))
        z.writestr(zipfile.ZipInfo("styles.json"), (folder / "styles.json").read_bytes())


def draw(src, dst, opts):
    with tempfile.TemporaryDirectory() as tmp, zipfile.ZipFile(src) as z:
        root=Path(tmp)
        spec=json.loads(z.read("parts.json"))[int(opts["index"])]
        names=[spec["base"],spec["tar"],*spec["masks"].values(),*(i["file"] for i in spec["cut"]["inserts"])]
        for f in set(names):
            if not re.fullmatch(r"(base\.[A-Za-z0-9]+|c\d+\.tar|(mask|person|headMask)\.mkv|ins/\d+\.[A-Za-z0-9]+)", f):
                raise ValueError("Unknown picture input")
            path=root/f
            path.parent.mkdir(exist_ok=True)
            with z.open(f) as a,path.open("xb") as b:
                shutil.copyfileobj(a,b)
        with tarfile.open(root/spec["tar"]) as tar:
            for member in tar:
                name=member.name.removeprefix("./")
                if (member.isdir() and name in {".","overlay","titles","panels"}) or (member.isfile() and re.fullmatch(r"(overlay|titles|panels)/\d+\.png",name)):
                    continue
                raise ValueError("Unknown overlay entry")
        for name, data in json.loads(z.read("styles.json")).items():
            if name in {"captions","theme"} and data is not None:
                (root/(name+".js")).write_text("window."+name.upper()+"="+json.dumps(data)+";", encoding="utf-8")
        # makeChunk derives all paths from this job and only passes the render settings used by Studio.
        allowed={"SAMPLE_FAST","SAMPLE_SCALE","SAMPLE_MUTE","REEL_EFFORT","SPLIT_NO_MASK","SPLIT_AS_MASKED","MASK_MODEL","OVL_OFF"}
        spec["env"]={k:v for k,v in spec["env"].items() if k in allowed}
        spec.update(root=tmp,dir=str(root/"work"))
        specfile=root/"spec.json"
        specfile.write_text(json.dumps(spec), encoding="utf-8")
        subprocess.run(["node",KIT/"cloud/render-chunks.mjs","--chunk",specfile],cwd=root,check=True,
                       stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        shutil.copyfile(root/"work/out.mp4",dst)

if __name__ == "__main__":
    pack(*sys.argv[1:])
