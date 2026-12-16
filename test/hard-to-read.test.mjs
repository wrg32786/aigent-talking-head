// A draft with red words over a red painting looked fine in numbers and could not be read; the agent saw it only in the finished video. The look at a draft now names
// such a word before the sign-off. Needs ffmpeg and a Python with OpenCV and Pillow.
import test from 'node:test'; import assert from 'node:assert/strict'; import { execFileSync, spawnSync } from 'node:child_process'; import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'; import { join } from 'node:path'; import { tmpdir } from 'node:os';
import { hardOf, hardToRead, HARD } from '../kit/studio/hard-to-read.mjs'; import { PY } from '../kit/logo-fetch.mjs';
const why = spawnSync('ffmpeg', ['-version']).status !== 0 ? 'no ffmpeg' : spawnSync(PY, ['-c', 'import cv2, numpy, PIL']).status !== 0 ? 'no Python with OpenCV and Pillow' : false;

test('only a small word in the colour of the picture behind it, or close to it, is named; big, calm, light and shadowed ones are not', { skip: why }, () => {
  const build = mkdtempSync(join(tmpdir(), 'hard-')), board = join(build, 'storyboard'), keep = join(build, 'quick', 'keep'); mkdirSync(board); mkdirSync(keep, { recursive: true });
  try {
    // a painting of red, orange and brown dabs on the left, a dark wall on the right, with the grain and the compression of a real draft; the words are letters of bars, drawn on it as a board draws them
    execFileSync(PY, ['-c', `
import sys, json, numpy as np
from PIL import Image, ImageDraw, ImageFilter
b = sys.argv[1]; rng = np.random.default_rng(3); W, H = 540, 960
dabs = np.array([[150,40,34],[170,96,60],[120,60,44],[196,120,70],[90,40,34],[160,70,60]])
a = np.zeros((H // 6, W // 6, 3), np.uint8) + np.array([20,44,38], np.uint8); a[:, :60] = dabs[rng.integers(0, 6, (H // 6, 60))]
big = np.asarray(Image.fromarray(a).resize((W, H), Image.NEAREST), float); plain = Image.fromarray(np.clip(big + rng.normal(0, 5, (H, W, 1)), 0, 255).astype(np.uint8)); plain.save(b + '/plain.png'); still = plain.copy()
shade = Image.new('L', (W, H), 0); ImageDraw.Draw(shade).rectangle((10, 470, 330, 580), fill=235); still.paste((6, 6, 6), mask=shade.filter(ImageFilter.GaussianBlur(8)))
d = ImageDraw.Draw(still); words = []
def word(w, at, x, y, n, h, color, px, box=None):
    if box: d.rectangle(box, fill=tuple(int(color[i:i+2], 16) for i in (1, 3, 5)))
    for k in range(n):
        c = tuple(int(color[i:i+2], 16) for i in (1, 3, 5)) if not box else (10, 10, 10); X = x + k * h * .8; d.rectangle((X, y, X + h * .22, y + h), fill=c); d.rectangle((X, y + h * .4, X + h * .55, y + h * .6), fill=c)
    words.append({'w': w, 'a': 0, 'b': 24, 'full': [0, 24], 'px': px, 'color': color, 'box': [x / W, y / H, n * h * .8 / W, h / H], 'at': at, 'mode': 7, 'kind': 'title'})
word('lost', 1, 20, 60, 6, 46, '#fb0401', 92); word('white', 2, 20, 160, 6, 46, '#ffffff', 92); word('big', 3, 20, 260, 4, 90, '#fb0401', 180); word('wall', 4, 390, 60, 3, 46, '#fb0401', 92)
word('shadow', 5, 24, 500, 6, 46, '#fb0401', 92); word('card', 6, 60, 700, 4, 46, '#59f2f4', 92, (40, 680, 300, 770)); word('gone', 7, 390, 200, 3, 46, '#142c26', 92); word('covered', 8, 390, 300, 3, 46, '#142c26', 92); words[-1]['behind'] = True
still.save(b + '/still.png'); json.dump({'fps': 24, 'frames': 24, 'words': words + [dict(words[0], kind='caption', at=9)]}, open(b + '/storyboard/shown.json', 'w'))`, build]);
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-loop', '1', '-i', join(build, 'plain.png'), '-t', '1', '-r', '24', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-crf', '20', join(keep, 'all.mp4')]);
    const P = { picture: 'all.mp4', shots: [{ n: 7, t: 0.5, file: join(build, 'still.png') }] }, got = hardToRead(build, P);
    assert.deepEqual(got.map(x => [x.card, x.at, x.check, x.what.split('"')[1]]), [[7, 0.5, 'hard to read', 'lost'], [7, 0.5, 'hard to read', 'gone']], JSON.stringify(got)); assert.match(got[1].what, /\(1\.0 to 1,/); assert.match(got[0].what, /\(1\.\d to 1, and it is only 92 px tall\)\. Give it a much lighter or darker colour/);
    // in the middle of a fade to white, and where the titles are hidden, there is nothing to judge
    const one = more => hardToRead(build, { ...P, shots: [{ ...P.shots[0], ...more }] }).map(x => x.what.split('"')[1]); assert.deepEqual(one({ transition: 'dip-white' }), []); assert.deepEqual(one({ shows: { texts: [{ start: 1, hidden: true }, { start: 7, hidden: false }] } }), ['gone']);
    assert.deepEqual(hardToRead(build, { ...P, picture: 'gone.mp4' }), [], 'without the picture the look goes on'); assert.deepEqual(hardToRead(build, { shots: [] }), []);
  } finally { rmSync(build, { recursive: true, force: true }); }
});

test('the words of one title make one finding, and the limits are where they were measured', () => {
  const row = (w, at, ratio, px) => ({ w, at, t: at + 1, px, ratio }), l = hardOf([row('catch', 3, 1.9, 107), row('up', 3, 1.5, 107), row('moment', 8, HARD.ratio, 93), row('won', 9, 1.86, HARD.px)], [{ n: 5, t: 4 }]);
  assert.deepEqual(l.map(x => [x.card, x.what.slice(0, 11)]), [[5, '"catch up" ']]);
});
