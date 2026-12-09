"""Give an integration test a private pip install location with the kit's dependencies.
In: the kit interpreter runs this script with a new directory in the test's temp folder.
Out: the path to a Python whose installs and uninstalls stay in that directory.
"""
from pathlib import Path
import site
import subprocess
import sys
import venv


def main(directory):
    venv.create(directory, with_pip=True)
    python = directory / ("Scripts/python.exe" if sys.platform == "win32" else "bin/python")
    packages = subprocess.check_output(
        [python, "-c", "import sysconfig; print(sysconfig.get_path('purelib'))"], text=True
    ).strip()
    # Also works when the kit itself runs in a venv. --system-site-packages alone
    # would expose the base Python's packages and miss the kit venv's packages.
    paths = site.getsitepackages()
    if site.ENABLE_USER_SITE:
        paths.insert(0, site.getusersitepackages())
    Path(packages, "kit-dependencies.pth").write_text(
        "".join(str(path) + "\n" for path in paths if Path(path).is_dir()), encoding="utf-8"
    )
    print(python)


if __name__ == "__main__":
    main(Path(sys.argv[1]).resolve())
