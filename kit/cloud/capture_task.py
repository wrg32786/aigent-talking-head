"""Draw a portable overlay at exact timestamps in an offline Chromium page.
In: captured page resources and the layer/time batch.
Out: ZIP of indexed transparent PNGs.
"""
import base64
import json
import mimetypes
import re
import shutil
import sys
import zipfile
from pathlib import Path
from urllib.parse import urlsplit

def virtual(url):
    return url.replace("file:///", "http://studio.invalid/")

def pack(manifest, dst):
    job = json.loads(Path(manifest).read_text(encoding="utf-8"))
    with zipfile.ZipFile(dst, "w") as z:
        contents = {}
        for i, (url, src) in enumerate(job["assets"].items()):
            key = str(i)
            contents[virtual(url)] = key
            with open(src, "rb") as f, z.open(zipfile.ZipInfo(key), "w") as out:
                shutil.copyfileobj(f, out)
        z.writestr(zipfile.ZipInfo("pages.json"), json.dumps([virtual(job["page"]), contents]))

def draw(src, dst, opts):
    from playwright.sync_api import sync_playwright
    with zipfile.ZipFile(src) as assets, sync_playwright() as driver:
        entry, urls = json.loads(assets.read("pages.json"))
        browser = driver.chromium.launch(executable_path=shutil.which("chromium") or shutil.which("google-chrome"))
        page = browser.new_page(viewport={"width":1080, "height":1920}, device_scale_factor=1)
        def serve(route):
            url = route.request.url
            if url not in urls:
                return route.fulfill(status=404, body="")
            data = assets.read(urls[url])
            mime = mimetypes.guess_type(urlsplit(url).path)[0] or "application/octet-stream"
            if mime in {"text/javascript","application/javascript","text/html","text/css"}:
                data = data.replace(b"file:///", b"http://studio.invalid/")
            if url.startswith("https://fonts.googleapis.com/"):
                mime = "text/css"
            route.fulfill(body=data, content_type=mime, headers={"Access-Control-Allow-Origin":"*"})
        page.route("**/*", serve)
        page.goto(entry)
        page.wait_for_function("window.__ready === true", timeout=20000)
        times = opts["times"]
        page.evaluate("""async ts => {for(const t of ts) window.seek(t,'all'); await document.fonts.ready;
          if(typeof IMGP !== 'undefined') await Promise.all(IMGP);
          await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));}""", opts.get("warm") or times)
        with zipfile.ZipFile(dst,"w") as result:
            for layer in opts["layers"]:
                if layer not in {"front","titles","panels","all"}:
                    raise ValueError("Unknown layer")
                for k,t in enumerate(times,opts["start"]):
                    pixel = page.evaluate("""([t,l])=>{window.seek(t,l);
                      return document.getElementById('c').toDataURL('image/png').split(',')[1]}""",[t,layer])
                    result.writestr(f"{layer}-{k}.png", base64.b64decode(pixel, validate=True))
        browser.close()

def unpack(src, folder):
    with zipfile.ZipFile(src) as z:
        for name in z.namelist():
            if not re.fullmatch(r"(all|titles|panels|front)-\d+\.png",name):
                raise ValueError("Unexpected capture file")
            with z.open(name) as f, (Path(folder)/name).open("xb") as out:
                shutil.copyfileobj(f,out)

if __name__ == "__main__":
    {"pack":pack,"unpack":unpack}[sys.argv[1]](*sys.argv[2:])
