// A web page over the video is a page card (kit/page-card.mjs, kit/page_card.py): the top of the page with its name and picture, with no picture its own head (its bar
// and its name), or a card with its name in the look of the reel. Never the body text, never fine print, never under the caption or the app's buttons, never a fade
// over the face. And the storyboard says so when a page is shown another way.
// Run: node tests/page-card.test.mjs   (npm run check runs it too; needs Python with OpenCV and Pillow, and says so without)
import { left } from './fixtures/tools.cjs';
import assert from 'assert';
import { execFileSync, spawnSync } from 'child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join, resolve } from 'path';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import { PY } from '../kit/logo-fetch.mjs';
import * as PAGE from '../kit/page-card.mjs';
import * as LANE from '../kit/studio/lane.mjs';
import { applyLane } from '../kit/studio/broll-run.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), work = mkdtempSync(join(tmpdir(), 'page-card-')), F = f => join(work, f), json = f => JSON.parse(readFileSync(f, 'utf8'));
let n = 0; const t = async (name, fn) => { const mode = process.env.STUDIO_MODE; try { await fn(); } finally { if (mode === undefined) delete process.env.STUDIO_MODE; else process.env.STUDIO_MODE = mode; } n++; console.log('ok ' + name); };
const FX = join(ROOT, 'effects', '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python'), has = py => spawnSync(py, ['-c', 'import cv2, numpy, PIL'], { stdio: 'ignore' }).status === 0;
if (!has(PY)) { console.log('skipped: this test needs Python with OpenCV and Pillow'); rmSync(work, { recursive: true, force: true }); process.exit(0); }

// ---------- the pictures: a page as a phone shows it. The body text is blue and the fine print is red, so a card that has any of it is found by its color ----------
writeFileSync(F('draw.py'), `import json, sys
from PIL import Image, ImageDraw, ImageFont
font = lambda px: ImageFont.truetype(${JSON.stringify(join(ROOT, 'kit', 'fonts', 'InterTight-VF.ttf'))}, px)
def page(out, hero, lines, price=False, box=False, named=True):
    im = Image.new('RGB', (1080, 1920), (248, 248, 248)); d = ImageDraw.Draw(im)
    d.rounded_rectangle([156, 42, 227, 113], 14, fill=(12, 60, 70)); d.text((255, 52), 'The Aigent Academy', font=font(44), fill=(30, 30, 30)); d.text((845, 56), 'LOG IN', font=font(40), fill=(150, 150, 150))
    if named: d.text((42, 215), 'The Aigent Academy', font=font(64), fill=(30, 30, 30))
    y = 420 if named else 215   # a page with no name of its own under its bar has no head to show
    if price: d.text((42, 318), 'JOIN $9/month', font=font(50), fill=(235, 20, 20))
    if price and not hero: y = 520   # the price is a line of the head, with room under it before the text of the page starts
    if box:   # a box in one color with text in it stands where a picture would
        d.rectangle([42, 420, 1037, 977], fill=(28, 60, 120))
        for i in range(7): d.text((80, 470 + i * 66), 'Run your business from the dunes and keep it', font=font(38), fill=(245, 245, 245))
        y = 1040
    if hero:
        for x in range(42, 1038): d.line([x, 420, x, 977], fill=(30 + x % 60, 90 + 2 * (x % 70), 60 + (x - 42) // 12))
        d.rectangle([480, 640, 599, 759], fill=(255, 0, 255)); y = 1040
        for s in ('$9/month', '27 members'): d.text((42, y), s, font=font(46), fill=(235, 20, 20)); y += 70
        y += 60
    for i in range(lines): d.text((42, y), 'Run your business from the dunes and keep it going', font=font(38), fill=(20, 40, 230)); y += 62
    im.save(out, quality=95)
page(sys.argv[1], True, 9); page(sys.argv[2], False, 22); page(sys.argv[4], True, 9, True); page(sys.argv[6], False, 4, False, True); page(sys.argv[7], False, 24, named=False); page(sys.argv[8], False, 20, True)
im = Image.new('RGB', (1440, 900), (20, 22, 26)); d = ImageDraw.Draw(im)   # a wide page on a dark ground, as a desktop shows it
d.rectangle([40, 24, 87, 71], fill=(250, 200, 60)); d.text((104, 28), 'Elk Tools', font=font(34), fill=(240, 240, 240)); d.text((40, 120), 'Tools for the back country', font=font(56), fill=(240, 240, 240)); d.text((40, 200), 'Maps, packs and a radio', font=font(30), fill=(170, 170, 170))
for x in range(40, 1400): d.line([x, 290, x, 779], fill=(30 + x % 60, 90 + 2 * (x % 70), 60 + (x - 42) // 12))
d.rectangle([660, 480, 779, 599], fill=(255, 0, 255)); im.save(sys.argv[5], quality=95)
im = Image.new('RGB', (1080, 1920)); d = ImageDraw.Draw(im)
for y in range(1920): d.line([0, y, 1079, y], fill=(40 + y // 10, 120 + (y % 97), 200 - y // 12))
im.save(sys.argv[3], quality=95)
`);
writeFileSync(F('count.py'), `import json, sys
import numpy as np
from PIL import Image
a = np.asarray(Image.open(sys.argv[1]).convert('RGB')).astype(int); r, g, b = a[..., 0], a[..., 1], a[..., 2]
print(json.dumps({ 'size': [a.shape[1], a.shape[0]], 'ground': [int(v) for v in a[4, 4]], 'magenta': int(((r > 200) & (g < 90) & (b > 200)).sum()), 'red': int(((r > 190) & (g < 80) & (b < 80)).sum()),
  'blue': int(((b > 170) & (r < 90) & (g < 110)).sum()), 'orange': int(((r > 225) & (g > 110) & (g < 200) & (b < 100)).sum()) }))
`);
execFileSync(PY, [F('draw.py'), F('hero.jpg'), F('text.jpg'), F('photo.jpg'), F('price.jpg'), F('wide.jpg'), F('box.jpg'), F('bar.jpg'), F('fine.jpg')]);
const count = f => JSON.parse(execFileSync(PY, [F('count.py'), f]).toString()), read = (py, f, ...a) => JSON.parse(execFileSync(py, [join(ROOT, 'kit', 'page_card.py'), 'read', f, ...a]).toString().trim().split('\n').pop());
const reader = read(PY, F('hero.jpg'), '--words').words !== null; if (!reader) left('no text reader (rapidocr) reads the words on a picture here');

// ---------- a build in a look of its own: an orange key color, captions at 80% of the height ----------
const build = F('build'), LOOK = accent => `window.THEME = { name: 'reference', colors: { accent: '${accent}', text: '#ffffff' } };\n`;
mkdirSync(build); writeFileSync(join(build, 'theme.js'), LOOK('#ff9a1f')); writeFileSync(join(build, 'cut.json'), JSON.stringify({ segs: [{ file: 'a.mp4', in: 0, out: 20 }] }));
const CAPS = { captionStyle: 'classic', captionAt: '0.80', fontRoles: { hero: 'alumni-sans', small: 'alumni-sans' }, names: ['The AIgent Academy on Skool'], flips: [] }; writeFileSync(join(build, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify(CAPS) + ';\n');
const mark = { name: 'The Aigent Academy | Skool', url: 'https://www.skool.com/the-aigent-academy/about' }, soft = { motion: 'still', zoom: 1, in: 'pop', out: 'fade' };
const lane = (file, place, o = {}) => ({ file, at: 4, dur: 2, in: 0, place, image: true, fx: soft, page: mark, ...o }), note = x => json(x.file.replace(/\.jpg$/, '.json'));

try {
  await t('fine print is a price, a member count, a guarantee, a discount or a countdown, and a name or a rating is none', () => {
    for (const s of ['$9/month', 'JOIN $9/month', '27 members', '1.2k Members', 'Your money back.', '30-day money-back guarantee', 'Full refund', '50% off annual premium membership!', 'Sale ends in 2 days', '9€ per month']) assert.ok(PAGE.fine(s), s);
    for (const s of ['The AIgent Academy', '5.0 · 4 reviews', 'Private', 'By Mike Johnson', 'LOG IN', 'Members', 'Our team members help', 'Run your business from the dunes', 'skool.com/the-aigent-academy', '3:55']) assert.strictEqual(PAGE.fine(s), null, s);
  });
  await t('a picture is read: a page with its picture, a page that is a wall of text, a photo that is no page', () => {
    for (const py of [PY, ...(existsSync(FX) && has(FX) ? [FX] : [])]) { // the other Python of the kit has a newer OpenCV
      const a = read(py, F('hero.jpg')), b = read(py, F('text.jpg')), c = read(py, F('photo.jpg')), near = (x, y, d = 14) => Math.abs(x - y) <= d;
      assert.ok(a.page && !a.wall && a.hero && near(a.hero[0], 42) && near(a.hero[1], 420) && near(a.hero[2], 996) && near(a.hero[3], 558) && near(a.header, 990), JSON.stringify(a));
      assert.ok(b.page && b.wall && !b.hero && b.header === null, JSON.stringify(b));
      // with no picture the head of the page is its bar and its name: it can be cut under each of them, and ends before the body text
      assert.ok(a.head === null && b.head.length === 2 && b.head[0] > 113 && b.head[0] < 215 && b.head[1] > 270 && b.head[1] < 420, 'the head: ' + JSON.stringify([a.head, b.head])); assert.strictEqual(read(py, F('bar.jpg')).head, null, 'a bar alone is no head');
      assert.ok(b.logo && near(b.logo[0], 156) && near(b.logo[1], 42) && near(b.logo[2], 72) && near(b.logo[3], 72), 'the mark in its bar: ' + JSON.stringify(b.logo));
      assert.ok(!c.page && !c.wall && !c.hero, JSON.stringify(c)); assert.strictEqual(a.words, null, 'words only when they are asked for');
      assert.deepStrictEqual([read(py, F('box.jpg')).page, read(py, F('box.jpg')).hero], [true, null], 'a box in one color with text in it is no picture');
    }
    assert.match(read(PY, F('draw.py')).error, /cannot be read/);
  });
  await t('a page with a picture is shown as its own top: bar, name and picture, with no body text and none of the fine print under it', () => {
    const x = PAGE.onLane(lane(F('hero.jpg'), 'full'), build), c = count(x.file), s = note(x);
    assert.ok(x.file.startsWith(join(build, 'pages')) && /page-the-aigent-academy-skool-\w+\.jpg$/.test(x.file), x.file); assert.deepStrictEqual([s.card, s.size, c.size], ['page', [1080, 1920], [1080, 1920]]);
    assert.ok(c.magenta > 4000, 'its picture is on the card'); assert.deepStrictEqual([c.blue, c.red], [0, 0], 'the body text and the fine print are not');
    assert.ok(s.words.includes('skool.com/the-aigent-academy'), 'its address under it, with no https, www or /about: ' + s.words);
    // a price over the picture: where the words can be read, the card with the name is shown instead, and the price is on neither
    const p = PAGE.onLane(lane(F('price.jpg'), 'full'), build); assert.strictEqual(note(p).card, reader ? 'name' : 'page'); if (reader) assert.deepStrictEqual([count(p.file).red, count(p.file).magenta], [0, 0]);
  });
  await t('a page with no picture is shown as its own head: its bar and its name, with no body text, and cut over the first fine print', () => {
    const x = PAGE.onLane(lane(F('text.jpg'), 'full'), build), c = count(x.file), s = note(x), teal = f => JSON.parse(execFileSync(PY, ['-c', 'import sys,json,numpy as np\nfrom PIL import Image\na=np.asarray(Image.open(sys.argv[1]).convert("RGB")).astype(int)\nprint(int(((a[...,0]<50)&(a[...,1]>35)&(a[...,1]<90)&(a[...,2]>45)&(a[...,2]<100)).sum()))', f]).toString());
    assert.deepStrictEqual([s.card, c.blue, c.red, c.orange], ['page', 0, 0, 0], 'the page itself, and none of its body text: ' + JSON.stringify(c)); assert.ok(teal(x.file) > 1500, 'with the mark in its bar');
    assert.ok(s.words.includes('skool.com/the-aigent-academy') && (!reader || s.words.some(w => /Academy/.test(w))), String(s.words));
    // a price under the name: where the words can be read the head ends over it, with the bar and the name still on the card
    const p = PAGE.onLane(lane(F('fine.jpg'), 'full'), build); assert.strictEqual(note(p).card, 'page'); if (reader) { assert.strictEqual(count(p.file).red, 0, 'the price is not on it'); assert.ok(teal(p.file) > 1500 && !note(p).words.some(PAGE.fine), String(note(p).words)); }
  });
  await t('a page with no picture and no head is a card with its name and its mark, in the colors and the font of the reel', () => {
    const x = PAGE.onLane(lane(F('bar.jpg'), 'full'), build), c = count(x.file), s = note(x);
    assert.deepStrictEqual([s.card, s.words], ['name', ['The AIgent Academy', 'skool.com/the-aigent-academy']], 'the name as the person writes it, without the name of the site after it');
    assert.ok(c.orange > 3000 && c.blue === 0 && c.red === 0, 'the name in the key color of the reel, and no page text: ' + JSON.stringify(c)); assert.ok(Math.max(...c.ground) < 40, 'on the dark ground of its cards');
    assert.deepStrictEqual(note(PAGE.onLane(lane(F('bar.jpg'), 'full', { page: { name: 'GitHub - elk/tools: Maps and packs', url: 'https://github.com/elk/tools' } }), build)).words, ['elk/tools', 'github.com/elk/tools'], 'the name of the site is not the name of the page');
    // another look, another card; the same look, the same file
    const again = PAGE.onLane(lane(F('bar.jpg'), 'full'), build); assert.deepStrictEqual([again.file, statSync(again.file).mtimeMs], [x.file, statSync(x.file).mtimeMs], 'made once');
    writeFileSync(join(build, 'theme.js'), LOOK('#ff00ff')); const pink = PAGE.onLane(lane(F('bar.jpg'), 'full'), build); assert.notStrictEqual(pink.file, x.file); assert.ok(count(pink.file).magenta > 3000 && count(pink.file).orange === 0);
    writeFileSync(join(build, 'theme.js'), LOOK('#ff9a1f'));
  });
  await t('the card leaves the line of the captions free, in the safe area, in every place it can get', () => {
    for (const f of ['hero.jpg', 'text.jpg', 'bar.jpg']) {
      const full = PAGE.onLane(lane(F(f), 'full'), build), a = note(full).content; assert.strictEqual(full.y, 1536, 'the captions keep their own line while it is up');
      assert.ok(a[0] >= 120 && a[2] <= 960 && a[1] >= 225 && a[3] <= 1536 - 160, `${f} full: ${a}`);
      // a split screen (Loop 4d: the Skool page was a card 45 percent as wide on dark ground): the top of the page fills the top half, and the captions stand
      // on the person's half, under the chin, so they show on time and on nothing they cannot be read on
      const top = PAGE.onLane(lane(F(f), 'top'), build), b = note(top); assert.deepStrictEqual(b.size, [1080, 960]); assert.strictEqual(top.y, 1920 - 420 - 60, `${f}: the captions on the person's half, over the export's bottom margin`);
      assert.ok(b.content[1] >= 225 && b.content[3] <= 960, `${f} top: ${b.card} ${b.content}`); if (b.card === 'page') assert.ok(b.content[2] - b.content[0] >= 0.65 * 1080, `${f}: the page fills the half from side to side: ${b.content}`);
      const box = PAGE.onLane(lane(F(f), 'pip'), build), p = note(box); assert.ok(p.content[0] >= 0 && p.content[1] >= 0 && p.content[2] <= p.size[0] && p.content[3] <= p.size[1], `${f} in a box: ${p.content} of ${p.size}`);
    }
    // a wide capture of a dark page, as a desktop shows it, is the same kind of card
    const wide = PAGE.onLane(lane(F('wide.jpg'), 'full'), build), w = note(wide); assert.ok(w.card === 'page' && count(wide.file).magenta > 2000 && w.content[0] >= 120 && w.content[2] <= 960 && w.content[3] <= 1536 - 160, JSON.stringify(w));
    writeFileSync(join(build, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ ...CAPS, captionAt: undefined, captionPosition: 'top' }) + ';\n');
    const low = PAGE.onLane(lane(F('text.jpg'), 'full'), build); assert.ok(low.y === 300 && note(low).content[1] >= 300 + 160 && note(low).content[3] <= 1500, 'captions at the top: the card is under them');
    // with the frame of the app the video is posted on (kit/safe-areas, through the look): out of its top bar, and never under its like and comment buttons
    // A still grows by 8% while it is up, so the card is held to where it ends: grown from the middle of the frame, and on the top half from its foot too
    const SA = createRequire(import.meta.url)('../kit/safe-areas/index.cjs'), grown = ([x0, y0, x1, y1], cy = 960) => [540 + (x0 - 540) * 1.08, cy + (y0 - cy) * 1.08, 540 + (x1 - 540) * 1.08, cy + (y1 - cy) * 1.08];
    const inApp = (b, app) => { const R = SA.rect(app), c = R.column; return b[0] >= R.x0 - 1 && b[2] <= R.x1 + 1 && b[1] >= R.y0 - 1 && b[3] <= R.y1 + 1 && (!c || b[3] <= c.y0 || b[2] <= c.x0); };
    for (const more of [{}, { captionAt: undefined, captionPosition: 'top' }]) { writeFileSync(join(build, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ ...CAPS, ...more, safeFrame: SA.frame() }) + ';\n');
      for (const f of ['hero.jpg', 'text.jpg', 'bar.jpg']) { const b = note(PAGE.onLane(lane(F(f), 'full'), build)).content; assert.ok(inApp(b) && inApp(grown(b)), `${f} ${JSON.stringify(more)}: ${b}, grown ${grown(b).map(Math.round)}`); }
      const b = note(PAGE.onLane(lane(F('text.jpg'), 'top'), build)).content; assert.ok(inApp(b) && inApp(grown(b)) && inApp(grown(b, 480)) && b[3] <= 960, 'on the top half: ' + b); }
    const tt = PAGE.room('full', { safeFrame: SA.frame('tiktok') }).free; assert.ok(inApp(tt, 'tiktok') && inApp(grown(tt), 'tiktok') && tt[3] <= 830, 'TikTok has its buttons higher up and wider: ' + tt);
    writeFileSync(join(build, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify(CAPS) + ';\n');
  });
  await t('it cuts in and out where it covers the person, titles wait for it, and what is no captured page is left alone', () => {
    for (const place of ['full', 'top', 'frame']) { const x = PAGE.onLane(lane(F('bar.jpg'), place), build); assert.deepStrictEqual([x.fx.in, x.fx.out, x.fx.motion, x.card], ['cut', 'cut', 'still', true], place); }
    assert.deepStrictEqual(PAGE.onLane(lane(F('text.jpg'), 'pip'), build).fx, soft, 'a box beside them may fade');
    const clip = { file: F('a.mp4'), at: 1, dur: 2, place: 'full', fx: soft }, photo = lane(F('photo.jpg'), 'full'), own = { ...lane(F('text.jpg'), 'full'), page: undefined };
    for (const x of [clip, photo, own]) assert.strictEqual(PAGE.onLane(x, build), x);
    assert.strictEqual(PAGE.onLane(lane(F('gone.jpg'), 'full'), build).file, F('gone.jpg'), 'a file that is not there stays what it was');
  });
  await t('Studio does it by itself: the lane marks a captured page, and the page goes into the draft as its card', () => {
    process.env.STUDIO_MODE = 'gated';
    const rec = { id: 'c', kind: 'image', source: 'capture', from: { type: 'link', what: 'page' }, name: mark.name, sourceUrl: mark.url }, beat = { n: 1, start: 0, seconds: 6, ref: { slot: { n: 2, kind: 'panel', start: 4, end: 6, y: 0.162, w: 1, layer: 'behind', fx: soft } } };
    const [ins] = LANE.inserts({ 1: { clip: 'c', place: 'full' } }, [beat], () => rec, () => F('text.jpg')); assert.deepStrictEqual(ins.page, mark);
    delete process.env.STUDIO_MODE; const [open] = LANE.inserts({ 1: { clip: 'c', place: 'full' } }, [beat], () => rec, () => F('text.jpg')); process.env.STUDIO_MODE = 'gated';
    assert.deepStrictEqual([open.page, open.fit, open.place], [undefined, 'whole', 'full'], 'without the gates the agent places the capture itself, whole');
    assert.ok(!('y' in ins) && !('w' in ins), 'where the panel of the reference sat is not the line of the captions');
    assert.strictEqual(LANE.inserts({ 1: { clip: 'c' } }, [beat], () => ({ ...rec, source: 'upload', from: { type: 'file' } }), () => F('text.jpg'))[0].page, undefined, 'a file of their own is no captured page');
    assert.strictEqual(LANE.inserts({ 1: { clip: 'c' } }, [beat], () => ({ ...rec, sourceUrl: 'https://x.test/photos/elk.jpg?w=1200' }), () => F('photo.jpg'))[0].page, undefined, 'nor is a picture that was taken by its own address');
    const cut = { segs: [] }, caps = { flips: [] }; applyLane({ cut, caps, rplan: null, plan: { inserts: [ins], skipped: [] }, build });
    assert.ok(/^pages\/page-[\w-]+\.jpg$/.test(cut.inserts[0].file) && existsSync(resolve(build, cut.inserts[0].file)), cut.inserts[0].file); assert.deepStrictEqual([cut.inserts[0].fx.out, cut.inserts[0].place, cut.inserts[0].y, cut.inserts[0].card], ['cut', 'top', 1440, true], 'a page on the talking take is the split, its captions on the person\'s half (Loop 4e, kit/studio/lane.mjs placeFor)');
    // under the person as a panel it is the card too
    const c2 = { segs: [] }, p2 = { flips: [] }; applyLane({ cut: c2, caps: p2, rplan: null, plan: { inserts: [{ ...ins, place: 'card' }], skipped: [] }, build }); assert.ok(/pages[\\/]page-/.test(p2.flips[0].src) && note({ file: p2.flips[0].src }).size[0] === 960); delete process.env.STUDIO_MODE;
  });
  await t('the storyboard says when a page is shown another way: a wall of text, fine print, a caption on it, a fade over the face', async () => {
    const card = PAGE.onLane(lane(F('hero.jpg'), 'full'), build), cap = (w, a, b, y) => ({ w, a, b, box: [0.3, y, 0.2, 0.03], kind: 'caption', mode: 0 }), ins = (file, at, o = {}) => ({ file, at, dur: 2, in: 0, place: 'full', image: true, ...o });
    const set = inserts => { writeFileSync(join(build, 'cut.json'), JSON.stringify({ segs: [{ file: 'a.mp4', in: 0, out: 30 }], inserts })); };
    writeFileSync(join(build, 'shown.json'), JSON.stringify({ fps: 24, frames: 720, words: [cap('dunes', 30, 60, 0.4), cap('academy', 110, 140, 0.77), cap('gone', 215, 217, 0.4), { ...cap('title', 30, 60, 0.4), kind: 'title' }] }));
    // a captured page that is still the capture (page: the lane's mark). 1: a page of text, with a caption on it. 4: the card, its caption under it. 8.9: a page with a picture, fading out.
    // 10.9: a photo. 13: their own file. 16: one that is left out. 19: a screenshot from a recipe, which nobody captured as a page
    set([ins(F('text.jpg'), 1, { page: mark }), { ...card, at: 4, dur: 2 }, ins(F('hero.jpg'), 8.9, { fx: soft, page: mark }), ins(F('photo.jpg'), 10.9, { fx: soft, page: mark }), ins(F('text.jpg'), 13, { own: true, page: mark }), ins(F('text.jpg'), 16, { place: 'pip', fx: soft, skip: true, page: mark }), ins(F('text.jpg'), 19, { fx: soft })]);
    const f = await PAGE.flags(build), of = at => f.filter(x => x.at === at).map(x => x.words[1]), what = id => f.find(x => x.words[1] === id).what;
    assert.deepStrictEqual(of(1), ['text', 'caption'], JSON.stringify(f)); assert.match(what('text'), /block of small page text/); assert.match(what('caption'), /the caption "dunes" sits on the page/);
    assert.deepStrictEqual(of(4), [], 'a page card with its caption under it has nothing to say: ' + JSON.stringify(f.filter(x => x.at === 4)));
    assert.deepStrictEqual(of(8.9), [...(reader ? ['fine print'] : []), 'fade']); assert.match(what('fade'), /fades over the face as it leaves/); if (reader) assert.match(what('fine print'), /month|members/);
    assert.deepStrictEqual([of(10.9), of(13), of(16), of(19)], [[], [], [], []], 'a photo, a file of their own, one that is left out, and a screenshot of a recipe');
    assert.ok(f.every(x => x.check === 'still' && x.fix && x.end === x.at + 2 && x.words[0].endsWith('.jpg')), 'each with its time and what to do');
    // a caption that goes onto the card, and fine print somebody put on one, are found on the card too
    writeFileSync(join(build, 'shown.json'), JSON.stringify({ fps: 24, frames: 720, words: [cap('on', 100, 140, 0.5), cap('it', 100, 140, 0.9)] })); set([{ ...card, at: 4, dur: 2 }]);
    assert.deepStrictEqual((await PAGE.flags(build)).map(x => [x.words[1], x.what]), [['caption', 'the caption "on" sits on the page, so neither can be read']]);
    const n2 = card.file.replace(/\.jpg$/, '.json'), was = readFileSync(n2, 'utf8'); writeFileSync(n2, JSON.stringify({ ...JSON.parse(was), words: ['The Elk Academy', 'JOIN $9/month'] })); writeFileSync(join(build, 'shown.json'), '{}');
    assert.match((await PAGE.flags(build))[0].what, /shows fine print: "JOIN \$9\/month"/); writeFileSync(n2, was);
    set([]); assert.deepStrictEqual(await PAGE.flags(build), []); assert.deepStrictEqual(await PAGE.flags(F('none')), []);
    // lap3i: a page on the split over the top of the head. Framed as the reference frames its speaker, with no person cut-out, the head stands above the seam
    writeFileSync(join(build, 'facezone.json'), JSON.stringify({ fps: 8, zones: Array.from({ length: 80 }, () => [400, 420, 680, 800, 400]) }));
    set([{ ...card, at: 4, dur: 2, place: 'top', speaker: { h: 0.2, eye: 0.42, cx: 0.5 } }]); const hd = (await PAGE.flags(build)).filter(x => x.words[1] === 'head');
    assert.ok(hd.length === 1 && /^the page on the split covers the top of the head at 4\.0 s, by up to \d+ px/.test(hd[0].what) && hd[0].fix, JSON.stringify(hd));
    set([{ ...card, at: 4, dur: 2, place: 'top' }]); assert.deepStrictEqual((await PAGE.flags(build)).filter(x => x.words[1] === 'head'), [], 'placed by Studio itself, the head is under the page'); rmSync(join(build, 'facezone.json'));
  });
  await t('lap3b: on a split a phone-tall head of a page is fitted whole into the band, its name and all, with the page\'s own color beside it; never cut at the seam', () => {
  // a tall page: a bar, a big picture, the name in magenta and the byline in red under it; the head is cut under the name
  execFileSync(PY, ['-c', `from PIL import Image, ImageDraw
im = Image.new('RGB', (1080, 2400), (250, 250, 250)); d = ImageDraw.Draw(im)
d.rectangle([0, 150, 1080, 1350], fill=(20, 140, 150)); d.rectangle([60, 1400, 900, 1480], fill=(230, 0, 230)); d.rectangle([60, 1560, 600, 1600], fill=(230, 0, 0))
im.save(${JSON.stringify(F('tall.jpg'))})`]);
  const spec = { picture: F('tall.jpg'), out: F('band.jpg'), size: [1080, 960], free: [70, 160, 1010, 840], crop: [0, 0, 1080, 1500], fill: true, logo: null, name: '', address: '', colors: { ground: '#111111', panel: '#222222', line: '#333333', name: '#ffffff', small: '#999999' }, faces: { name: { file: join(ROOT, 'kit', 'fonts', 'InterTight-VF.ttf'), weight: 800 }, small: { file: join(ROOT, 'kit', 'fonts', 'InterTight-VF.ttf'), weight: 500 } } };
  writeFileSync(F('band.json'), JSON.stringify(spec)); execFileSync(PY, [join(ROOT, 'kit', 'page_card.py'), 'make', F('band.json')]);
  const c = JSON.parse(execFileSync(PY, ['-c', 'import sys, json, numpy as np\nfrom PIL import Image\na=np.asarray(Image.open(sys.argv[1]).convert("RGB")).astype(int)\nm=(a[...,0]>180)&(a[...,1]<80)&(a[...,2]>180)\nr=(a[...,0]>180)&(a[...,1]<80)&(a[...,2]<80)\nys=np.where(m.any(1))[0]\nprint(json.dumps([int(m.sum()), int(r.sum()), int(ys.max()) if len(ys) else -1, [float(x) for x in a[480,10]]]))', F('band.jpg')]).toString());
  assert.ok(c[0] > 15000 && c[2] < 950, `the name is in the band, all of it: ${c[0]} magenta px down to row ${c[2]}`); assert.strictEqual(c[1], 0, 'the byline under it is not');
  assert.ok(c[3].every(v => v > 230), `beside the fitted page is the page's own light color, not dark ground: ${c[3]}`);
});
await t('lap5c: the strip shows the page\'s name and rating by default, never just its byline; the agent can choose its bar, its name or a part of it', () => {
  // a reading as kit/page_card.py gives it: the bar with the logo, the name (read with a small l for the capital I), the rating, the byline, then body text
  const R = { w: 1080, h: 1920, head: [157, 312, 403, 547], words: [{ text: 'LOG IN', box: [845, 56, 152, 38] }, { text: 'Bright lDEA Bakery', box: [159, 56, 485, 44] }, { text: 'Bright lDEA Bakery', box: [42, 223, 558, 60] },
    { text: '4.9  12 reviews', box: [327, 319, 270, 36] }, { text: 'Private', box: [121, 451, 136, 38] }, { text: 'By Ana Ruiz', box: [625, 455, 322, 36] }, { text: 'Fresh bread every morning for the whole town', box: [40, 636, 878, 48] }] };
  assert.deepStrictEqual(PAGE.stripOf(R, 547, 'Bright IDEA Bakery'), [0, 0, 1080, 403], 'down to the rating: the byline is left out');
  assert.deepStrictEqual(PAGE.stripOf(R, 547, 'Bright IDEA Bakery', 'name'), [0, 0, 1080, 312]);
  assert.deepStrictEqual(PAGE.stripOf(R, 547, 'Bright IDEA Bakery', 'header'), [0, 0, 1080, 157]);
  assert.deepStrictEqual(PAGE.stripOf(R, 547, 'Bright IDEA Bakery', [0, 0.1, 1, 0.3]), [0, 192, 1080, 384], 'a part they give, as shares of the capture');
  const plain = { ...R, words: R.words.filter(l => !/reviews/.test(l.text)) };
  assert.deepStrictEqual(PAGE.stripOf(plain, 547, 'Bright IDEA Bakery'), [0, 0, 1080, 312], 'no rating: down to its name');
  assert.deepStrictEqual(PAGE.stripOf(plain, 547, 'Somebody Else'), [0, 0, 1080, 547], 'no line with its name: its whole head, as before');
  // the choice goes from the agent's page_region to the slot, the insert of the lane and the card
  const ins = LANE.inserts({ 1: { clip: 'pg', place: 'top', region: 'name' } }, [{ n: 1, start: 0, end: 3, seconds: 3 }], id => ({ id, kind: 'image', from: { what: 'page' }, name: 'Bright IDEA Bakery', sourceUrl: 'https://bright.example' }), c => `/x/${c.id}.jpg`);
  assert.strictEqual(ins[0].region, 'name');
  const mcp = readFileSync(join(ROOT, 'kit/mcp.mjs'), 'utf8'), api = readFileSync(join(ROOT, 'kit/studio/broll-api.mjs'), 'utf8');
  assert.ok(/name: 'page_region'/.test(mcp) && /'\/api\/broll\/slot', \{ beat: a\.beat, region: a\.region/.test(mcp), 'the agent tool takes it'); assert.match(api, /PAGE_REGION/, 'and the slot API checks it');
});
console.log(`${n} page card tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
