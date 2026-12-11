"""Render one HyperFrames composition with the real hyperframes CLI (Apache-2.0, heygen-com/hyperframes).
In: a tar.gz of the project folder (index.html, compositions/, assets/) and { format, args } from kit/hyperframes.
Out: the rendered video file at dst (mp4, webm, mov or gif).
"""
import os
from pathlib import Path
import shutil
import subprocess
import tarfile
import tempfile

FORMATS = {"mp4": ".mp4", "webm": ".webm", "mov": ".mov", "gif": ".gif"}
CHOICES = {"--quality": {"draft", "looks", "delivery"},
           "--resolution": {"portrait", "landscape", "square", "portrait-1440p", "landscape-1440p", "square-1440p",
                            "portrait-4k", "landscape-4k", "square-4k"}}
RANGES = {"--fps": (1, 120), "--start": (0, 600), "--end": (0.04, 600)}
# the same ceilings as kit/hyperframes/engine.mjs LIMITS: entries and unpacked bytes of the archive, and the render that comes back
ENTRIES, UNPACKED, OUTPUT = 2000, 1 << 30, 1 << 30
# the engine runs a page the agent wrote, so it gets only what it needs: no keys or tokens of the machine or container it runs in
KEEP = ("PATH", "HOME", "LANG", "LC_ALL", "TMPDIR", "SYSTEMROOT", "TEMP", "TMP", "USERPROFILE", "LOCALAPPDATA", "APPDATA")


def flags(opts):
    """The same render flags kit/hyperframes/index.cjs builds, checked again here; anything else is refused."""
    fmt = opts.get("format")
    if fmt not in FORMATS:
        raise ValueError("Unsupported HyperFrames format")
    args, out = list(opts.get("args") or []), []
    if len(args) % 2:
        raise ValueError("Invalid HyperFrames flags")
    for key, value in zip(args[::2], args[1::2]):
        value = str(value)
        if key == "--format":
            if value != fmt:
                raise ValueError("Format mismatch")
            continue
        if key in CHOICES:
            if value not in CHOICES[key]:
                raise ValueError("Invalid " + key)
        elif key in RANGES:
            low, high = RANGES[key]
            if not low <= float(value) <= high:
                raise ValueError("Invalid " + key)
        else:
            raise ValueError("Unsupported HyperFrames flag")
        out += [key, value]
    return fmt, out


def unpack(src, dest):
    with tarfile.open(src, "r:gz") as archive:
        members = archive.getmembers()
        if len(members) > ENTRIES or sum(m.size for m in members) > UNPACKED:
            raise ValueError("The composition archive is too big")
        try:
            archive.extractall(dest, filter="data")
        except TypeError:  # Python before 3.11.4: refuse links and paths outside the folder by hand
            for member in archive.getmembers():
                target = (Path(dest) / member.name).resolve()
                if not (member.isfile() or member.isdir()) or not target.is_relative_to(Path(dest).resolve()):
                    raise ValueError("Unsafe entry in the composition archive")
            archive.extractall(dest)


def render(src, dst, opts):
    fmt, extra = flags(opts)
    work = Path(tempfile.mkdtemp(prefix="hf-"))
    try:
        project = work / "project"
        project.mkdir()
        unpack(src, project)
        if not (project / "index.html").is_file():
            raise ValueError("The composition archive has no index.html")
        out = work / ("out" + FORMATS[fmt])
        env = {**{k: os.environ[k] for k in KEEP if k in os.environ}, "HYPERFRAMES_NO_TELEMETRY": "1", "HYPERFRAMES_NO_UPDATE_CHECK": "1", "HYPERFRAMES_SKIP_SKILLS": "1"}
        cmd = [os.environ.get("HYPERFRAMES_BIN", "hyperframes"), "render", str(project), "-o", str(out), "--format", fmt, *extra,
               "--workers", "auto", "--quiet"]
        done = subprocess.run(cmd, cwd=project, env=env, capture_output=True, text=True, timeout=1800)
        if done.returncode != 0 or not out.is_file() or not out.stat().st_size:
            raise RuntimeError("hyperframes render failed: " + (done.stderr or done.stdout)[-800:])
        if out.stat().st_size > OUTPUT:
            raise ValueError("The HyperFrames render is too big")
        shutil.move(str(out), dst)
    finally:
        shutil.rmtree(work, ignore_errors=True)
