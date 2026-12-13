"""Build the content-addressed assembly runtime and stage it once per container.
In: Git-tracked kit runtime files, or the deployment's immutable runtime archive.
Out: an archive digest at deploy time, or the extracted kit root at execution time.
"""
import gzip
import hashlib
import io
import os
from pathlib import Path
import shutil
import subprocess
import tarfile
import tempfile

def pack(root, folder):
    tracked = subprocess.check_output(["git","ls-files","-z","--","kit","package.json","effects/catalog.json"],cwd=root)
    cloud = {"index.cjs","backend.cjs","base-pieces.cjs","render-chunks.mjs","picture_task.py","stage_task.py","assembly_archive.py"}
    archive, files = Path(folder) / "runtime.tar.gz", hashlib.sha256()
    with archive.open("wb") as dest, gzip.GzipFile(fileobj=dest,mode="wb",filename="",mtime=0) as gz, tarfile.open(fileobj=gz,mode="w|") as tar:
        for raw in sorted(tracked.split(b"\0")):
            if not raw:
                continue
            name = Path(os.fsdecode(raw))
            if name.is_absolute() or any(p.startswith(".") or p in {"local","vault","node_modules"} for p in name.parts):
                continue
            if name.parts[:2] in {("kit","example"),("kit","studio")}:
                continue
            if name.parts[:2] == ("kit","cloud"):
                if name.name not in cloud:
                    continue
            elif name.suffix not in {".cjs",".json",".mp3",".wav"}:
                continue
            src = root / name
            if src.is_symlink() or not src.is_file():
                continue
            info = tar.gettarinfo(str(src),name.as_posix())
            info.uid = info.gid = info.mtime = 0
            info.uname = info.gname = ""
            data = src.read_bytes()
            files.update(name.as_posix().encode() + b"\0" + hashlib.sha256(data if name.suffix in {".mp3",".wav"} else data.replace(b"\r\n",b"\n")).digest())
            tar.addfile(info,io.BytesIO(data))
    # the digest is of the files, not of the gzip bytes, which another zlib can write differently, and text is read with LF line ends, so a
    # Windows clone (CRLF) and the WSL clone a deploy runs from (LF) agree: Studio packs its own kit to compare (kit/cloud/stages.mjs)
    return archive, files.hexdigest()

def open_kit(digest, volume):
    root = Path("/tmp") / ("studio-kit-" + digest)
    if root.is_dir():
        return root
    archive = Path("/data") / ("kit-" + digest + ".tar.gz")
    if not archive.is_file():
        temp = archive.with_name(archive.name + "." + os.urandom(8).hex())
        shutil.copyfile("/opt/studio-runtime.tar.gz",temp)
        os.replace(temp,archive)
        volume.commit()
    with tempfile.TemporaryDirectory() as tmp, tarfile.open(archive) as tar:
        dest = Path(tmp) / "kit-runtime"
        tar.extractall(dest,filter="data")
        dest.rename(root)
    return root
