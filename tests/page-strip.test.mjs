// The page on the split looks designed (lap5e item 5: the Skool page on the split was the page as it is, edge to edge on its own white with 312 px of that
// white over it for the app's bar: it read as a bare white bar; a video taken off a page can leave a blank band where it was). Here a bakery's page:
//   1. a blank band inside the strip (a hidden video that kept its box) is taken out, and blank rows over its bar too: the strip starts at the page's bar
//   2. on a split the strip is a card on the ground of the look: framed, rounded, with a shadow; the page box is where its picture lies, for the titles
//   3. its name and stars are as big as the reel can show them: the strip is at least 65 percent of the frame's width
//   4. a page whose head is too tall to read framed still fills the half (Loop 4d, lap3b), and a picture of one color is no blank band
// Run: node tests/page-strip.test.mjs
import assert from 'assert';
import { execFileSync, spawnSync } from 'child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { findChrome } from '../kit/chrome.mjs';
import rendered from '../kit/plan-fidelity/rendered.cjs';
import splitCards from '../kit/split-cards.cjs';
import { PY } from '../kit/logo-fetch.mjs';
import * as PAGE from '../kit/page-card.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), work = mkdtempSync(join(tmpdir(), 'page-strip-')), F = f => join(work, f);
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
if (spawnSync(PY, ['-c', 'import cv2, numpy, PIL'], { stdio: 'ignore' }).status !== 0) { console.log('skipped: this test needs Python with OpenCV and Pillow'); rmSync(work, { recursive: true, force: true }); process.exit(0); }

try {
  // a bakery's page as a phone shows it: its bar, a blank band where its video was (kept its box, on a plain light ground), its name, its stars, then its text
  execFileSync(PY, ['-c', `from PIL import Image, ImageDraw, ImageFont
font = lambda px: ImageFont.truetype(${JSON.stringify(join(ROOT, 'kit', 'fonts', 'InterTight-VF.ttf'))}, px)
def page(out, band):
    im = Image.new('RGB', (1080, 1920), (252, 252, 252)); d = ImageDraw.Draw(im)
    d.rounded_rectangle([40, 40, 110, 110], 14, fill=(150, 80, 30)); d.text((135, 50), 'Bright Loaf Bakery', font=font(44), fill=(30, 30, 30)); d.text((860, 54), 'LOG IN', font=font(40), fill=(150, 150, 150))
    d.line([0, 135, 1080, 135], fill=(225, 225, 225), width=3)
    y = 170
    if band: d.rectangle([0, 150, 1080, 770], fill=(245, 245, 243)); y = 800
    d.text((42, y), 'Bright Loaf Bakery', font=font(64), fill=(30, 30, 30))
    for i in range(5): d.regular_polygon((62 + 46 * i, y + 112, 20), 5, fill=(250, 190, 40))
    d.text((300, y + 92), '4.9 · 12 reviews', font=font(38), fill=(130, 130, 130))
    for i in range(12): d.text((42, y + 200 + i * 62), 'Sourdough every morning, baked on stone in the old town', font=font(38), fill=(20, 40, 230))
    im.save(out, quality=95)
page('${F('band.jpg')}', True); page('${F('plain.jpg')}', False)`]);
  const build = F('build'); mkdirSync(build);
  writeFileSync(join(build, 'theme.js'), "window.THEME = { name: 'reference', colors: { accent: '#e8be5a', text: '#ffffff' } };\n");
  writeFileSync(join(build, 'cut.json'), JSON.stringify({ segs: [{ file: 'a.mp4', in: 0, out: 20 }] }));
  writeFileSync(join(build, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ captionStyle: 'classic', captionColor: '#e8be5a', flips: [] }) + ';\n');
  const lane = file => ({ file, at: 4, dur: 2, in: 0, place: 'top', image: true, fx: { motion: 'still', zoom: 1, in: 'pop', out: 'fade' }, page: { name: 'Bright Loaf Bakery', url: 'https://brightloaf.example/about' } });
  const note = x => JSON.parse(readFileSync(x.file.replace(/\.jpg$/, '.json'), 'utf8'));
  // the card's pixels: its ground, and inside the page box the tallest run of rows all of one grey or white
  const look = (file, box) => JSON.parse(execFileSync(PY, ['-c', `import json, sys, numpy as np
from PIL import Image
a = np.asarray(Image.open(sys.argv[1]).convert('RGB')).astype(int); x0, y0, x1, y1 = json.loads(sys.argv[2])
p = a[y0 + 6:y1 - 6, x0 + 12:x1 - 12]; m = p.mean(1); flat = ((p.max(1) - p.min(1)).max(1) <= 12) & ((m.max(1) - m.min(1)) <= 14)
run = best = 0
for f in flat: run = run + 1 if f else 0; best = max(best, run)
print(json.dumps({ 'corner': a[4, 4].tolist(), 'outside': a[(y0 + y1) // 2, x0 - 8].tolist(), 'inside': a[(y0 + y1) // 2, x0 + 30].tolist(), 'blank': best, 'height': int(y1 - y0) }))`, file, JSON.stringify(box)]).toString());
  let banded, plainCard;
  await t('on a split the strip is a card on the ground of the look: framed, its page box given, its name and stars as big as the reel can show them', () => {
    const x = PAGE.onLane(lane(F('plain.jpg')), build), c = note(x);
    assert.ok(x.card && c.card === 'page' && Array.isArray(c.picture), JSON.stringify(c));
    const [x0, y0, x1] = c.picture; assert.ok(x1 - x0 >= 0.65 * 1080, `the page is ${x1 - x0} px wide, its name and stars readable`);
    const L = look(x.file, c.picture); plainCard = L;
    assert.ok(L.corner.every(v => v < 40), `the ground of the look round it, not the page's white: ${L.corner}`);
    assert.ok(L.outside.every(v => v < 60) && L.inside.every(v => v > 200), `framed: the ground just outside the page box, the page just inside: ${L.outside} ${L.inside}`);
    assert.deepStrictEqual(x.pic, c.picture, 'the titles know where the page lies (the lap5c on and off checks)');
    assert.ok(y0 >= 250, `under the app's bar: ${y0}`);
  });
  await t('a blank band where a video was is taken out: the strip is the page\'s bar, its name and its stars', () => {
    const x = PAGE.onLane(lane(F('band.jpg')), build), c = note(x), L = look(x.file, c.picture); banded = L;
    assert.ok(L.blank <= 40, `no blank band in the card: the tallest is ${L.blank} px`);
    assert.ok(Math.abs(L.height - plainCard.height) <= 0.15 * plainCard.height, `as tall as the same page with no band: ${L.height} against ${plainCard.height}`);
    assert.ok(c.picture[2] - c.picture[0] >= 0.65 * 1080, 'and as big');
  });
  await t('a head too tall to read framed fills the half as before, and a picture of one color is no blank band', () => {
    execFileSync(PY, ['-c', `from PIL import Image, ImageDraw
im = Image.new('RGB', (1080, 2400), (250, 250, 250)); d = ImageDraw.Draw(im)
d.rectangle([0, 150, 1080, 1350], fill=(20, 140, 150)); d.rectangle([60, 1400, 900, 1480], fill=(230, 0, 230))
im.save('${F('tall.jpg')}')`]);
    const spec = { picture: F('tall.jpg'), out: F('tall-card.jpg'), size: [1080, 960], free: [160, 284, 920, 645], crop: [0, 0, 1080, 1500], fill: true, logo: null, name: '', address: '',
      colors: { ground: '#111111', panel: '#222222', line: '#333333', name: '#ffffff', small: '#999999' }, faces: { name: { file: join(ROOT, 'kit', 'fonts', 'InterTight-VF.ttf'), weight: 800 }, small: { file: join(ROOT, 'kit', 'fonts', 'InterTight-VF.ttf'), weight: 500 } } };
    writeFileSync(F('tall.json'), JSON.stringify(spec)); const r = JSON.parse(execFileSync(PY, [join(ROOT, 'kit', 'page_card.py'), 'make', F('tall.json')]).toString().trim().split('\n').pop());
    const L = look(F('tall-card.jpg'), r.picture); assert.ok(L.corner.every(v => v > 230), `the page's own light color over it: ${L.corner}`);
    assert.ok(r.picture[3] - r.picture[1] >= 600, `the teal picture is kept, all of it: ${r.picture}`);
  });
  await t('a caption spanning the split has room beside the presenter below the page', () => {
    const page = { s: .25, e: 1.75, box: { y1: 960 }, split: { y: 1450 } };
    const room = splitCards.captionRoom([page], 0, 2, { x0: 65, x1: 950, y0: 250, y1: 1490 }, null, { x0: 450, x1: 860, y1: 1435 }, 64);
    assert.deepEqual(room, { left: 65, right: 432, top: 968, bottom: 1490, preferred: 1450 });
  });
  let chrome; try { chrome = findChrome(); } catch { console.log('skipped split caption render: Chrome unavailable'); }
  if (chrome) await t('a caption spanning a split stays readable below the page and its soft backing leaves the crop clean', () => {
    const shot = PAGE.onLane(lane(F('plain.jpg')), build);
    const words = 'See how the bakery makes sourdough';
    const cut = { inserts: [{ ...shot, at: .25, dur: 1.5 }], segs: [] };
    const caps = { captionStyle: 'classic', captionSize: 'small', captionAt: .80,
      safeFrame: { w: 1080, h: 1920, safe: { top: 250, bottom: 430, left: 65, right: 130 } },
      faceTrack: { fps: 8, zones: Array.from({ length: 16 }, (_, i) =>
        i >= 2 && i < 14 ? [450, 1000, 860, 1435, 880] : [450, 730, 860, 1160, 616]) },
      flips: [{ start: 0, end: 2, mode: 0, text: words, contrast: 1 }] };
    writeFileSync(join(build, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify(caps));
    writeFileSync(join(build, 'cut.json'), JSON.stringify(cut));
    const render = [join(ROOT, 'kit/render.mjs'), '2'];
    execFileSync(process.execPath, render, { cwd: build, env: { ...process.env, SHOWN: 'only' } });
    const shown = JSON.parse(readFileSync(join(build, 'shown.json')));
    assert.deepEqual(new Set(shown.words.map(w => w.w)), new Set(words.split(' ')));
    assert.ok(shown.words.every(w => w.box[1] >= .5 && w.box[1] + w.box[3] <= 1491/1920));
    execFileSync(process.execPath, [...render, '1'], { cwd: build });
    // Composite the real caption layer over the page. In the bad case add the
    // same kind of translucent blurred rectangle the old compositor painted.
    execFileSync(PY, ['-c', `from PIL import Image, ImageDraw, ImageFilter
import sys
base = Image.new("RGB", (1080,1920))
base.paste(Image.open(sys.argv[1]), (0,0))
caption = Image.open(sys.argv[2]).convert("RGBA")
base.paste(caption, mask=caption.getchannel("A"))
base.save(sys.argv[3])
mask = Image.new("L", base.size)
ImageDraw.Draw(mask).rectangle((110,435,960,610), fill=145)
base.paste((0,0,0), (0,0,1080,1920), mask.filter(ImageFilter.GaussianBlur(32)))
base.save(sys.argv[4])`, shot.file, join(build, 'stills/t1.00.png'), F('clear.png'), F('blur.png')]);
    const panels = rendered.asks(cut, 24, rendered.noteIn(build)).panels;
    writeFileSync(F('ask.json'), JSON.stringify({ words: [], cuts: [], panels }));
    for (const image of ['clear', 'blur']) {
      execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-loop', '1', '-i', F(image + '.png'),
        '-vf', 'scale=540:960', '-r', '24', '-t', '2', '-pix_fmt', 'yuv420p', F('split.mp4')]);
      const read = JSON.parse(execFileSync(PY, [join(ROOT, 'kit/judge_frames.py'), F('split.mp4'), F('ask.json')]));
      const flags = rendered.flags({ cut, shown, panels: read.panels });
      assert.equal(flags.some(f => f.drift === 'page-smear'), image === 'blur', JSON.stringify(read.panels));
    }
  });
  console.log(`\npage strip: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
