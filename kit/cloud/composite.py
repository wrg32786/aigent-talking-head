"""Composite a frame range of the 12 fps overlay onto the quick preview's 24 fps picture.
In: a deterministic archive of the picture, optional mask, overlay PNGs and full-screen insert ranges.
Out: one silent H.264 chunk with exactly the requested frames.
"""
import json
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile

LAYERS = ("ovl","ovlt","ovlp")

def pack(manifest, dst):
    spec = json.loads(Path(manifest).read_text(encoding="utf-8"))
    with zipfile.ZipFile(dst, "w") as z:
        def put(src, name):
            with open(src, "rb") as f, z.open(zipfile.ZipInfo(name), "w", force_zip64=True) as out:
                shutil.copyfileobj(f, out)
        put(spec["picture"], "picture.mp4")
        if spec.get("mask"):
            put(spec["mask"], "mask.mkv")
        for layer in LAYERS:
            for file in sorted((Path(spec["dir"]) / layer).glob("*.png")):
                if re.fullmatch(r"\d{4,}\.png", file.name):
                    put(file, layer + "/" + file.name)
        z.writestr(zipfile.ZipInfo("full.json"),json.dumps(spec["full"]))
        if spec.get("size", [540, 960]) != [540, 960]:  # a Wide job; a vertical archive stays as it was
            z.writestr(zipfile.ZipInfo("size.json"),json.dumps(spec["size"]))

def draw(src, dst, opts):
    a,b = opts["start"],opts["end"]
    if not isinstance(a,int) or not isinstance(b,int) or a < 0 or a % 2 or b <= a:
        raise ValueError("Bad frame range")
    with tempfile.TemporaryDirectory() as tmp, zipfile.ZipFile(src) as z:
        root = Path(tmp)
        names = set(z.namelist())
        w, h = json.loads(z.read("size.json")) if "size.json" in names else (540, 960)
        # the overlay is drawn at 1080x1920: on another frame it is scaled to the height and centred, as kit/canvas.cjs layer() does
        fit = "scale=540:960" if (w, h) == (540, 960) else f"format=rgba,scale=-2:{h},pad={w}:{h}:(ow-iw)/2:0:color=black@0"
        def get(name):
            p = root / name
            p.parent.mkdir(exist_ok=True)
            with p.open("wb") as out, z.open(name) as file:
                shutil.copyfileobj(file,out)
        get("picture.mp4")
        t = a/24
        args = ["ffmpeg","-nostdin","-v","error","-ss",str(t),"-i","picture.mp4"]
        graph=[]; layers={}
        n=1
        for layer in LAYERS:
            if layer+"/0000.png" not in names:
                continue
            # The quick preview repeats its last PNG when a rounded last frame has no partner.
            first=min(a//2,max(int(Path(p).stem) for p in names if p.startswith(layer+"/")))
            for i in range(first,(b+1)//2):
                name=f"{layer}/{i:04d}.png"
                if name in names:
                    get(name)
            args += ["-framerate","12","-start_number",str(first),"-i",layer+"/%04d.png"]
            layers[layer]=n
            graph.append(f"[{n}:v]{fit}[{layer}]")
            n+=1
        base="0:v"
        if "ovlt" in layers:
            full=json.loads(z.read("full.json"))
            ranges=[f"between(t,{lo-t:.6f},{hi-t:.6f})" for lo,hi in full if hi>=t and lo<b/24]
            on=":enable='not("+"+".join(ranges)+")'" if ranges else ""
            if "mask.mkv" in names:
                get("mask.mkv")
                args+=["-ss",str(t),"-i","mask.mkv"]
                graph+=["[0:v]split[bg][person]",f"[bg][ovlt]overlay=eof_action=repeat{on}[under]",
                        f"[{n}:v]format=gray,scale={w}:{h},fps=24[m]","[person][m]alphamerge[p]","[under][p]overlay=eof_action=pass[g]"]
            else:
                graph+=[f"[0:v][ovlt]overlay=eof_action=repeat{on}[g]"]
            base="g"
        if "ovlp" in layers:
            graph.append(f"[{base}][ovlp]overlay=eof_action=repeat[cards]")
            base="cards"
        graph.append(f"[{base}][ovl]overlay=eof_action=repeat,format=yuv420p[out]")
        subprocess.run(args+["-filter_complex",";".join(graph),"-map","[out]","-frames:v",str(b-a),
                             "-r","24","-c:v","libx264","-preset","veryfast","-crf","25","-color_range","tv","-colorspace","bt709","-color_primaries","bt709","-color_trc","bt709","-f","mp4",str(dst)],
                       check=True,cwd=root,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)

if __name__ == "__main__":
    pack(*sys.argv[1:])
