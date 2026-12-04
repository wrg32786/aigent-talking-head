# Draws effects on a plain dark frame, with no video and nobody in it:
#   python fx-colors.py <effects folder> <plan.json> ...
# Prints for each plan what each of its effects has on screen: the hues (0 to 348), and how well every word of it reads on what is round it (WCAG, 1 to 21).
import json, random, sys
sys.dont_write_bytecode = True
sys.path.insert(0, sys.argv[1])
import cv2
import numpy as np
from PIL import Image, ImageDraw
import fx_runner
W, H, AT, text, marked = 540, 960, (0.7, 2), ImageDraw.ImageDraw.text, False


def write(self, xy, s, fill=None, *a, **k):   # to find the letters they are drawn once in magenta. Shadows stay
    return text(self, xy, s, (255, 0, 255) + fill[3:] if marked and isinstance(fill, tuple) and fill != (0, 0, 0, 160) else fill, *a, **k)


ImageDraw.ImageDraw.text = write


def frame(g, d, t):
    c, e = g['Ctx'](), g['Fx'](dict(d, start=0, end=3), 24)
    c.W, c.H, c.t, c.fps, c.lt, c.drop = W, H, t, 24, t, 0
    c.img, c.m, c.fx, c.fy, c.fw = np.full((H, W, 3), 0.1, np.float32), np.zeros((H, W), np.float32), W / 2, H * 0.4, W * 0.18
    e.cards = [Image.new('RGB', (200, 356), (90, 90, 90))] * 10
    random.seed(1); g['EFFECTS'][d['fx']][0](c, e)
    return np.clip(c.img, 0, 1)


def words(letters, img):
    out, grow = [], lambda im, w, h: cv2.dilate(im, np.ones((h, w), np.uint8))
    n, word, box, _ = cv2.connectedComponentsWithStats(grow(letters, 15, 5))
    for i in range(1, n):
        x, y, w, h = box[i][:4]; part = np.s_[max(0, y - 9):y + h + 9, max(0, x - 9):x + w + 9]; ink = letters[part] * (word[part] == i)
        px = img[part]; light = np.where(px <= 0.04045, px / 12.92, ((px + 0.055) / 1.055) ** 2.4) @ np.float32([0.2126, 0.7152, 0.0722])
        on, off = light[ink > 0], light[(grow(ink, 9, 9) > 0) & (grow(letters[part], 3, 3) == 0)]
        if min(len(on), len(off)) > 25: a, b = sorted((float(np.median(on)), float(np.median(off)))); out.append(round((b + 0.05) / (a + 0.05), 2))
    return out


plans = [json.load(open(f, encoding='utf-8')) for f in sys.argv[2:]]; fx = [fx_runner.load(p) for p in plans]; out = [{} for _ in plans]
for n, d in enumerate(plans[0]['effects']):
    for t in AT:
        marked = True; m = frame(fx[0], d, t); marked = False; letters = cv2.inRange((m * 255).astype(np.uint8), (217, 0, 217), (255, 38, 255)) // 255
        for p, g, o in zip(plans, fx, out):
            img = frame(g, p['effects'][n], t); r = o.setdefault('/'.join(filter(None, (d['fx'], d.get('look')))), {'hues': set(), 'words': []}); r['words'] += words(letters, img)
            h, sat, v = cv2.split(cv2.cvtColor((img * 255).astype(np.uint8), cv2.COLOR_RGB2HSV)); h = h[sat.astype(int) * v > 110 * 255] // 6
            r['hues'] |= {int(x) * 12 for x in np.unique(h) if (h == x).sum() > 200}
print(json.dumps(out, default=sorted))
