"""The small files of one whole render in one archive whose bytes depend only on the files: names, contents and times.
In:  the Studio folder, a list of relative paths (one a line), the archive to write
Out: a .tar.gz, the same for the same files
"""
import gzip, os, sys, tarfile

root, names, out = sys.argv[1:4]
with open(names, encoding="utf-8") as f:
    files = [l for l in f.read().split("\n") if l]
code = os.path.basename(out).startswith("code")
with open(out, "wb") as raw, gzip.GzipFile(filename="", fileobj=raw, mode="wb", mtime=0, compresslevel=5) as gz, tarfile.open(fileobj=gz, mode="w|") as tar:
    for name in files:
        info = tar.gettarinfo(os.path.join(root, name), name)
        info.uid = info.gid = 0; info.uname = info.gname = ""; info.mode = 0o644
        if code:
            info.mtime = 0  # Studio's own code: the same version is the same archive on every computer
        with open(os.path.join(root, name), "rb") as f:
            tar.addfile(info, f)
