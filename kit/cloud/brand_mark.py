"""Build a solid from the owner's transparent mark and light it on Modal.
In: cleaned RGBA picture, requested finish.
Out: tightly framed transparent PNG.
"""
import json
from pathlib import Path
import subprocess
import tempfile
import cv2
import numpy as np


def outline(image):
    if image is None or image.ndim != 3 or image.shape[2] != 4:
        raise ValueError("The mark needs a transparent outline")
    h, w = image.shape[:2]
    mask = np.uint8(image[:, :, 3] > 127)
    if not mask.any():
        raise ValueError("The mark contains no visible pixels")
    curves, _ = cv2.findContours(np.pad(mask, 1), cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)
    scale = 2 / max(w, h)
    rings = []
    for curve in curves:
        if cv2.contourArea(curve) < 1:
            continue
        points = cv2.approxPolyDP(curve, 0.45, True)[:, 0]
        if len(points) >= 3:
            rings.append([[(x-1-w/2)*scale, (h/2-y+1)*scale] for x, y in points])
    if not rings:
        raise ValueError("No printable outline")
    return {"rings": rings, "width": w*scale, "height": h*scale,
            "light": float(image[mask != 0, :3].mean()) > 150}


def pigments(image):
    """Extend edge colour outside the outline for the bevel and sidewall texture."""
    visible = image[:, :, 3] >= 128
    _, nearest = cv2.distanceTransformWithLabels(np.uint8(~visible), cv2.DIST_L2, 5,
                                                 labelType=cv2.DIST_LABEL_PIXEL)
    lookup = np.zeros((nearest.max()+1, 3), dtype=np.uint8)
    lookup[nearest[visible]] = image[visible, :3]
    return lookup[nearest]


def render(src, dst, opts):
    style = opts.get("style")
    if style not in ("extruded", "glass", "badge"):
        raise ValueError("Unknown mark finish")
    picture = cv2.imread(str(src), cv2.IMREAD_UNCHANGED)
    spec = outline(picture)
    with tempfile.TemporaryDirectory() as folder:
        root = Path(folder)
        source, output, scene = root/"mark.png", root/"render.png", root/"scene.json"
        cv2.imwrite(str(source), pigments(picture))
        scene.write_text(json.dumps(dict(spec, source=str(source), output=str(output), style=style)))
        subprocess.run(["blender", "--background", "--factory-startup", "--threads", "4",
                        "--python-exit-code", "1", "--python", str(Path(__file__).with_name("brand_scene.py")),
                        "--", str(scene)], check=True)
        rendered = cv2.imread(str(output), cv2.IMREAD_UNCHANGED)
        x, y, w, h = cv2.boundingRect(np.uint8(rendered[:, :, 3] > 4))
        if min(w, h) < 12 or max(w, h) < 200:
            raise ValueError("Incomplete brand mark render")
        crop = rendered[max(0, y-4):y+h+4, max(0, x-4):x+w+4]
        Path(dst).write_bytes(cv2.imencode(".png", crop)[1].tobytes())
