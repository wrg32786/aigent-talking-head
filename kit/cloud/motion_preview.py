"""Capture and composite a short section of the prepared storyboard picture.
In: a portable overlay page and its picture, or tiny locally captured layer frames.
Out: a labelled looping WebP from the original edit clock.
"""
import io
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import textwrap
import zipfile
from urllib.parse import unquote, urlsplit
import re

KIT = Path(__file__).resolve().parents[1]
LAYERS = ('titles','panels','front')


def pack(folder, picture, dst):
    from capture_task import pack as pack_page
    folder = Path(folder).resolve()
    files = {}
    for name in ['overlay.html','captions.js','fonts.js','look.js','gfx.js','fxzones.js','lockover.js']:
        f = folder / name
        files[f.as_uri()] = str(f)
        if name not in ('gfx.js','fonts.js'):
            continue
        for url in set(re.findall(r'file:///[^"\s]+', f.read_text(encoding="utf-8"))):
            p = Path(unquote(urlsplit(url).path)).resolve()
            if not any(p.is_relative_to(parent) for parent in [KIT/'fonts',folder/'gfx']) or p.suffix.lower() not in {'.ttf','.woff2','.otf','.png','.jpg','.webp'}:
                raise ValueError('Unsupported external preview asset')
            files[url] = str(p)
    with tempfile.TemporaryDirectory() as tmp:
        manifest = Path(tmp)/'page.json'
        manifest.write_text(json.dumps(dict(page=(folder/'overlay.html').as_uri(),assets=files)), encoding="utf-8")
        pack_page(manifest,dst)
    with zipfile.ZipFile(dst,'a') as archive:
        archive.write(picture,'picture.mp4')


def render(src, dst, opts, local_layers=None):
    import cv2
    import numpy as np
    from PIL import Image, ImageDraw, ImageFont
    times = opts['times']
    if not 1 <= len(times) <= 24 or not all(0 <= t < 86400 for t in times):
        raise ValueError('Invalid preview timestamps')
    with tempfile.TemporaryDirectory() as tmp:
        picture = Path(tmp)/'picture.mp4'
        with zipfile.ZipFile(src) as archive, archive.open('picture.mp4') as inp, picture.open('wb') as out:
            shutil.copyfileobj(inp,out)
        if local_layers is None:
            from capture_task import draw
            layers = Path(tmp)/'layers.zip'
            draw(src,layers,dict(times=times,layers=LAYERS,start=0))
        frames = []
        segment = None
        cap = cv2.VideoCapture(str(picture))
        try:
            for i,t in enumerate(times):
                cap.set(cv2.CAP_PROP_POS_FRAMES,round(t*24))
                ok,bgr = cap.read()
                if not ok:
                    raise ValueError('Storyboard picture has no frame at the requested time')
                base = Image.fromarray(cv2.cvtColor(bgr,cv2.COLOR_BGR2RGB)).convert('RGBA')
                im = base.copy()
                for layer in LAYERS:
                    name = f'{layer}-{i}.png'
                    if local_layers is None:
                        with zipfile.ZipFile(layers) as z:
                            data = z.read(name)
                    else:
                        data = (Path(local_layers)/name).read_bytes()
                    overlay = Image.open(io.BytesIO(data)).convert('RGBA').resize(base.size,Image.Resampling.LANCZOS)
                    if not overlay.getchannel('A').getbbox():
                        continue
                    im.alpha_composite(overlay)
                    if layer == 'titles':
                        sys.path.insert(0,str(KIT))
                        from teardown import person_mask_fn
                        segment = segment or person_mask_fn()
                        if segment is None:
                            raise ValueError('Presenter mask unavailable')
                        mask = cv2.GaussianBlur(segment(bgr).astype(np.uint8)*255,(0,0),1.2)
                        im.paste(base,mask=Image.fromarray(mask))
                frames.append(im.convert('RGB'))
        finally:
            cap.release()
        if opts.get('spoken'):
            frames = spoken_frames(frames, opts, Path(tmp))
        for im in frames:
            im.thumbnail((240,428))
            draw_label = ImageDraw.Draw(im)
            font = ImageFont.truetype(str(KIT/'fonts'/'ArchivoBlack-Regular.ttf'),12)
            label = '\n'.join(textwrap.wrap(opts['label'],24))
            bounds = draw_label.multiline_textbbox((6,5),label,font=font)
            draw_label.rectangle((0,0,im.width,bounds[3]+5),fill='black')
            draw_label.multiline_text((6,5),label,font=font,fill='white')
        frames[0].save(dst,'WEBP',save_all=True,append_images=frames[1:],duration=125,loop=0,quality=78)


def spoken_frames(frames, opts, folder):
    """Run the shipped final-pass effect on this sample window, on its own clock."""
    from PIL import Image
    start = opts['times'][0]
    plan = {'effects':[{**e,'start':e['start']-start,'end':e['end']-start} for e in opts['spoken']]}
    (folder/'spoken.json').write_text(json.dumps(plan), encoding="utf-8")
    for i, im in enumerate(frames):
        im.save(folder/f'input-{i:03}.png')
    src = folder/'spoken.mp4'
    subprocess.run(['ffmpeg','-v','error','-framerate','8','-i',str(folder/'input-%03d.png'),
                    '-vf','scale=1080:1920','-pix_fmt','yuv420p',str(src)],check=True)
    times = [i/8 for i in range(len(frames))]
    subprocess.run([sys.executable,str(KIT/'spoken_fx/run.py'),'--in',str(src),'--plan',str(folder/'spoken.json'),
                    '--work',str(folder/'work'),'--still',','.join(map(str,times)),'--still-out',str(folder)],check=True)
    return [Image.open(folder/f'still-{t:05.2f}.png').convert('RGB') for t in times]


if __name__ == '__main__':
    if sys.argv[1]=='pack':
        pack(*sys.argv[2:])
    else:
        render(sys.argv[2],sys.argv[3],json.loads(Path(sys.argv[4]).read_text(encoding="utf-8")),sys.argv[5])
