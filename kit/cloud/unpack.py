"""Unpack a complete reference result in a fresh staging directory.
In: ZIP path and new directory path.
Out: validated package tree.
"""
import json
from pathlib import Path
import shutil
import sys
import zipfile

def unpack(archive, root, manifest="breakdown.json"):
    if manifest not in {"extras.json", "breakdown.json"}:
        raise ValueError("Unknown reference manifest")
    root.mkdir()
    with zipfile.ZipFile(archive) as z:
        if sum(i.file_size for i in z.infolist()) > 4 * 1024**3:
            raise ValueError("Package too large")
        for i in z.infolist():
            dst = (root / i.filename).resolve()
            if not dst.is_relative_to(root.resolve()) or i.is_dir():
                raise ValueError("Unexpected entry")
            dst.parent.mkdir(parents=True, exist_ok=True)
            with z.open(i) as src, dst.open("xb") as out:
                shutil.copyfileobj(src, out)
    json.loads((root / manifest).read_text(encoding="utf-8"))

if __name__ == "__main__":
    unpack(sys.argv[1], Path(sys.argv[2]), *sys.argv[3:])
