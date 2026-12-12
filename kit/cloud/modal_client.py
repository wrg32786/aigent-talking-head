"""Transfer one stage's immutable input once and download its unique output.
In: stages app name, stage, input path, temporary output path, JSON options.
Out: complete local output, with a nonzero exit on failure.
"""
from concurrent.futures import ThreadPoolExecutor
from hashlib import file_digest
import json
import re
from pathlib import Path
import sys
import uuid
import os
if os.environ.get("STUDIO_TEST") and os.environ.get("STUDIO_TEST_CLOUD") != "1":  # kit/check.mjs, kit/smoke.mjs, tests/
    sys.exit("a test run never calls Modal (STUDIO_TEST is set); STUDIO_TEST_CLOUD=1 lets one")
import modal

def main(app, stage, src, dst, options):
    if not re.fullmatch(r"aigent-studio-stages(?:-[a-z0-9-]+)?", app):
        raise ValueError("Invalid stages app")
    if stage == "warm":
        modal.Function.from_name(app, "whole_ocr").spawn("warm")
        return
    name = "extras" if stage == "head_region" else "assembly" if stage in {"base", "sound", "preview", "picture"} else stage if stage in {"page_motion", "brandmark", "hyperframes", "motion", "extras", "reference_text", "screen", "speech", "capture"} else "decompose" if stage == "teardown" else "media"
    func = modal.Function.from_name(app, name)
    func.hydrate()
    if stage == "check":
        names = ["decompose", "whole_ocr", "speech", "screen", "screen_rows", "reference_text",
                 "text_samples", "extras", "shot_looks", "title_style", "capture", "assembly", "brandmark", "motion", "page_motion"]
        with ThreadPoolExecutor(max_workers=6) as pool:
            list(pool.map(lambda item: modal.Function.from_name(app, item).hydrate(), names))
        return
    vol = modal.Volume.from_name(app + "-files")
    with open(src, "rb") as f:
        digest = file_digest(f, "sha256").hexdigest()
    try:
        cached = bool(vol.listdir("/" + digest))
    except (FileNotFoundError, modal.exception.NotFoundError):
        cached = False
    if not cached:
        with vol.batch_upload(force=True) as batch:
            batch.put_file(src, "/" + digest)
    opts = json.loads(Path(options[1:]).read_text(encoding="utf-8") if options.startswith("@") else options)
    if stage == "hyperframes":
        opts["engine"] = app + "-hyperframes"  # the stage's container cannot see its own app name
    def part(option, out):
        job = uuid.uuid4().hex
        args = [digest, option, job]
        if stage not in {"teardown", "capture"}:
            args.insert(0, stage)
        try:
            if stage == "teardown":
                for event in func.remote_gen(*args):
                    if event in {"stage camera","stage captions"}:
                        print(event, flush=True)
                    else:
                        box = event
            else:
                box = func.remote(*args)
            with open(out, "wb") as f:
                for chunk in vol.read_file(job):
                    f.write(chunk)
            print(box)
        finally:
            try:
                vol.remove_file(job)
            except Exception:
                pass

    if isinstance(opts, list):
        with ThreadPoolExecutor(max_workers=8) as pool:
            futures = [pool.submit(part, option, Path(dst) / str(i)) for i, option in enumerate(opts)]
            for future in futures:
                future.result()
    else:
        part(opts, dst)

if __name__ == "__main__":
    try:
        main(*sys.argv[1:])
    except Exception as exc:
        print("Modal stage failed (" + type(exc).__name__ + ")", file=sys.stderr)
        sys.exit(1)
