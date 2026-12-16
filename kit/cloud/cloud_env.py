# Cloud boost: is a cloud backend on, which one, and how to talk to it. The heavy steps (the person cut-out, Whisper)
# ask here first and fall back to running on this machine on any error, so turning the cloud off never breaks a job.
# In:  STUDIO_CLOUD (modal | auto | off; off is the default, so nothing is billed unless asked; auto means "modal when it
#      is set up"), MODAL_TOKEN_ID and
#      MODAL_TOKEN_SECRET or ~/.modal.toml (or MODAL_CONFIG_PATH), STUDIO_CLOUD_PYTHON (a Python that has the modal
#      package; else this one, else ~/.modal-venv, else `modal` on PATH's own Python)
# Out: provider() -> a Provider (kit/cloud/providers.py) or None; status() -> a dict for Studio's setup page; clean_env()
#      -> the environment for the bridge, with a malformed token left out so the toml is used
# Docs: kit/cloud/README.md (how, when, where, what to avoid)
import os, re, shutil, subprocess, sys

TOKEN_ID = re.compile(r"^ak-[A-Za-z0-9]+$")
TOKEN_SECRET = re.compile(r"^as-[A-Za-z0-9]+$")
HERE = os.path.dirname(os.path.abspath(__file__))
_python_cache = {}


def mode():
    """modal, auto, or off (the default: a cloud bill only when someone asked for it). Anything unknown is off."""
    requested = os.environ.get("STUDIO_CLOUD")
    if not requested:
        import json
        config = os.environ.get("STUDIO_STAGES_CONFIG") or os.path.join(
            os.environ.get("STUDIO_DIR") or os.path.expanduser("~/.config/aigent-studio"), "cloud.json")
        try:
            with open(config, encoding="utf-8") as f:
                requested = json.load(f).get("backend")
        except (OSError, ValueError, AttributeError):
            pass
    m = (requested or "off").strip().lower()
    if m in ("0", "no", "false", "remote", "local", "none", ""):
        return "off"
    if m not in ("modal", "off", "auto", "1", "on", "true", "yes"):
        print("note: unknown cloud selection; using this machine", file=sys.stderr)
        return "off"
    return "modal" if m in ("1", "on", "true", "yes") else m


def env_token_ok(env=None):
    """True when the environment carries a well-formed Modal token pair."""
    env = os.environ if env is None else env
    return bool(TOKEN_ID.match(env.get("MODAL_TOKEN_ID", "") or "") and TOKEN_SECRET.match(env.get("MODAL_TOKEN_SECRET", "") or ""))


def clean_env(env=None):
    """A copy of the environment for anything that imports modal. A MODAL_TOKEN_ID or MODAL_TOKEN_SECRET that is not
    well formed (a pasted command, a stray quote) would override a good ~/.modal.toml, so the pair is dropped then."""
    out = dict(os.environ if env is None else env)
    if ("MODAL_TOKEN_ID" in out or "MODAL_TOKEN_SECRET" in out) and not env_token_ok(out):
        out.pop("MODAL_TOKEN_ID", None); out.pop("MODAL_TOKEN_SECRET", None)
    return out


def toml_path():
    return os.environ.get("MODAL_CONFIG_PATH") or os.path.join(os.path.expanduser("~"), ".modal.toml")


def toml_token_ok():
    """True when the Modal config file has an active (or the only) profile with a well-formed token pair."""
    p = toml_path()
    if not os.path.exists(p):
        return False
    try:
        try:
            import tomllib
        except ImportError:  # Python before 3.11: a plain read of the two keys is enough here
            tomllib = None
        if tomllib:
            with open(p, "rb") as f:
                d = tomllib.load(f)
        else:
            d, cur = {}, None
            with open(p, encoding="utf-8") as f:
                for line in f:
                    s = line.strip()
                    if s.startswith("[") and s.endswith("]"):
                        cur = d.setdefault(s[1:-1], {})
                    elif cur is not None and "=" in s:
                        k, v = s.split("=", 1); cur[k.strip()] = v.strip().strip('"')
        profs = [v for v in d.values() if isinstance(v, dict)]
        pick = next((v for v in profs if v.get("active")), profs[0] if len(profs) == 1 else None)
        return bool(pick and TOKEN_ID.match(str(pick.get("token_id", ""))) and TOKEN_SECRET.match(str(pick.get("token_secret", ""))))
    except Exception:
        return False


def modal_python():
    """A Python that can import modal, or None. Looked up once per process."""
    if "py" in _python_cache:
        return _python_cache["py"]
    cands = [os.environ.get("STUDIO_CLOUD_PYTHON"), sys.executable,
             os.path.join(os.path.expanduser("~"), ".modal-venv", "bin", "python"),
             os.path.join(os.path.expanduser("~"), ".modal-venv", "Scripts", "python.exe")]
    exe = shutil.which("modal")
    if exe:  # the Python the modal command was installed with
        try:
            with open(exe, encoding="utf-8", errors="replace") as f:
                first = f.readline()
            if first.startswith("#!"):
                cands.append(first[2:].strip().split()[0])
        except OSError:
            pass
    found = None
    for c in cands:
        if not c or not os.path.exists(c):
            continue
        try:
            r = subprocess.run([c, "-c", "import modal"], capture_output=True, timeout=60, env=clean_env())
            if r.returncode == 0:
                found = c; break
        except Exception:
            continue
    _python_cache["py"] = found
    return found


def modal_configured():
    """(ok, why): the modal package can be found and a token is set up. No network call."""
    if not (env_token_ok() or toml_token_ok() or os.environ.get("STUDIO_INSIDE")):  # inside a Modal container (modal_whole.py) Modal knows who asks
        return False, "no Modal token (run `modal token new`, or set MODAL_TOKEN_ID and MODAL_TOKEN_SECRET)"
    if not modal_python():
        return False, "the modal Python package is not installed (pip install modal, or set STUDIO_CLOUD_PYTHON)"
    return True, None


def provider():
    """The cloud backend to use now, or None (off, or not set up). Never raises."""
    try:
        m = mode()
        if m == "off":
            return None
        ok, why = modal_configured()
        if not ok:
            if m == "modal":
                print(f"note: STUDIO_CLOUD=modal but {why}; running on this machine", file=sys.stderr)
            return None
        sys.path.insert(0, HERE)
        import providers
        return providers.get("modal")
    except Exception as e:
        print(f"note: cloud check failed ({e}); running on this machine", file=sys.stderr)
        return None


def status():
    """configured: Modal can be used here; on: the heavy steps will use it now (STUDIO_CLOUD=modal or auto)."""
    ok, why = modal_configured()
    m = mode()
    return {"mode": m, "provider": "modal", "configured": ok, "on": ok and m != "off", "why": why if not ok else (None if m != "off" else "set up; turn it on with STUDIO_CLOUD=modal")}


if __name__ == "__main__":
    import json
    print(json.dumps(status()))
