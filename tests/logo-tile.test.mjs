// A logo on a tile is always seen (kit/logo-tile.cjs). In Loop 4d the Wavelink logo from its own site was a white word mark on a clear ground,
// laid on a white tile and blown up to fill it: the sticker was an empty white square. Pictures made here stand in for the logos of that
// video: a white word mark eight times as wide as it is tall, a white and a dark mark, and an app icon with its own ground.
// Run: node tests/logo-tile.test.mjs   (the frames need Chrome and the kit's Python; part of npm run check)
import assert from 'assert';
import { execFileSync } from 'child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit'), work = mkdtempSync(join(tmpdir(), 'logo-tile-'));
const LT = require('../kit/logo-tile.cjs'), { PY } = await import('../kit/logo-fetch.mjs'), { findChrome } = await import('../kit/chrome.mjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
// pixels as getImageData gives them: a mark of color c on a clear ground, w x h, where at(x, y) says it has ink
const pic = (w, h, c, at) => { const d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (at(x, y)) d.set([...c, 255], (y * w + x) * 4); return LT.measureData(d, w, h); };
const bars = (x, y) => y > 1 && y < 10 && x % 10 > 1, ring = (x, y) => { const r = Math.hypot(x - 24, y - 24); return r < 20 && r > 9; };

try {
  await t('Loop 4d: a white word mark on a clear ground has no tile it can be read on, so the tile is left out', () => {
    const f = LT.fit(pic(96, 12, [255, 255, 255], bars), 210); assert.strictEqual(f.show, false); assert.match(f.why, /word mark too wide/);
  });
  await t('a white mark sits whole on a dark tile, a dark one on a white tile, an app icon fills it, and an empty picture shows nothing', () => {
    const w = LT.fit(pic(48, 48, [255, 255, 255], ring), 210), k = LT.fit(pic(48, 48, [20, 20, 20], ring), 210);
    assert.deepStrictEqual([w.show, w.tile, w.cover, k.show, k.tile, k.cover], [true, '#141414', false, true, '#ffffff', false]);
    assert.ok(w.box[0] > 30 && w.box[2] < 150, 'whole inside the tile, with room round it: ' + w.box);
    const icon = LT.fit(pic(48, 48, [217, 119, 87], () => true), 210); assert.deepStrictEqual([icon.show, icon.cover], [true, true]);
    assert.strictEqual(LT.fit(pic(48, 48, [255, 255, 255], () => false), 210).show, false);
    // a mark of white and black halves: half of it reads on either tile, which is enough
    assert.strictEqual(LT.fit(pic(48, 48, [0, 0, 0], (x, y) => ring(x, y) && x < 24 ? false : ring(x, y)), 210).show, true);
  });
  await t('transparent margins leave a small square of visible ink centered and legible', () => {
    const m = pic(200, 50, [255, 255, 255], (x, y) => x >= 150 && x < 158 && y >= 20 && y < 28);
    const f = LT.fit(m, 100); assert.ok(f.show); assert.strictEqual(f.tile, '#141414');
    assert.ok(Math.abs(f.box[0] + f.box[2] * 154 / 200 - 50) < 0.01);
    assert.ok(f.box[2] * 8 / 200 > 60);
  });
  await t('it is drawn into the page, and the big page only calls it', () => {
    assert.match(readFileSync(join(KIT, 'overlay-files.mjs'), 'utf8'), /DRAWS = \[[^\]]*'logo-tile\.cjs'/);
    const lines = readFileSync(join(KIT, 'overlay.html'), 'utf8').split('\n').filter(l => /LogoTile\./.test(l)); assert.strictEqual(lines.length, 4, 'the keyword plate, the app label, the icon badge and the logo bug');
    assert.ok(!/fillStyle='#ffffff';ctx\.fill\(\);ctx\.save\(\);P\(\);ctx\.clip\(\);const k=Math\.max\(S\//.test(readFileSync(join(KIT, 'overlay.html'), 'utf8')), 'no logo is blown up over a white tile any more');
  });

  let chrome = true; try { findChrome(); } catch { chrome = false; console.log('skipped: no Chrome to draw frames with'); }
  let pil = true; try { execFileSync(PY, ['-c', 'from PIL import Image']); } catch { pil = false; console.log('skipped: no Pillow to make or read logo fixtures'); }
  if (chrome && pil) {
    const logos = join(work, 'logos'); mkdirSync(logos);
    execFileSync(PY, ['-c', `from PIL import Image, ImageDraw
import sys
o = sys.argv[1]
w = Image.new('RGBA', (640, 80), (0, 0, 0, 0)); d = ImageDraw.Draw(w)
for i in range(8): d.rectangle([i * 80 + 6, 6, i * 80 + 66, 74], fill=(255, 255, 255, 255))
w.save(o + '/wide-white.png')
s = Image.new('RGBA', (200, 200), (0, 0, 0, 0)); d = ImageDraw.Draw(s); d.ellipse([20, 20, 180, 180], fill=(255, 255, 255, 255)); d.ellipse([60, 60, 140, 140], fill=(0, 0, 0, 0)); s.save(o + '/square-white.png')`, logos]);
    // one app label as a draft has it, drawn by the render's own page: the pixels of its tile and of its name plate
    const draw = icon => { const d = join(work, 'd' + Math.random().toString(36).slice(2)); mkdirSync(d); writeFileSync(join(d, 'cut.json'), '{"segs":[]}');
      writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ captionStyle: 'classic', flips: [{ start: 0.2, end: 3.6, mode: 10, text: 'Wavelink Mini', icon, x: 0.1, y: 0.4, size: 210 }] }) + ';\n');
      execFileSync(process.execPath, [join(KIT, 'render.mjs'), '4', '1.6'], { cwd: d, stdio: 'pipe', env: { ...process.env, THEME: 'neutral', STILLS_LAYERS: '1', TEXTCHECK: '0', FACECHECK: '0', FRAMECHECK: '0' } });
      const box = b => JSON.parse(execFileSync(PY, ['-c', 'import sys,json\nfrom PIL import Image, ImageStat\nb=json.loads(sys.argv[2])\na=Image.open(sys.argv[1]).convert("RGBA").crop(b)\nal=a.getchannel("A")\nL=a.convert("L")\nprint(json.dumps([sum(al.histogram()[129:])/(a.width*a.height), ImageStat.Stat(L, al.point(lambda v: 255 if v > 128 else 0)).stddev[0] if sum(al.histogram()[129:]) else 0]))', join(d, 'stills-front', 't1.60.png'), JSON.stringify(b)]).toString());
      return { tile: box([108 + 25, 768 + 25, 108 + 185, 768 + 185]), plate: box([108, 768 + 232, 108 + 400, 768 + 330]) }; };
    await t('on the frames: the white word mark leaves its tile out and keeps the name; a white mark is drawn on a dark tile, and both can be seen', () => {
      const wide = draw(join(logos, 'wide-white.png')), sq = draw(join(logos, 'square-white.png'));
      assert.ok(wide.tile[0] < 0.05, 'no white square where the tile was: ' + JSON.stringify(wide)); assert.ok(wide.plate[0] > 0.2, 'the name plate is there: ' + JSON.stringify(wide));
      assert.ok(sq.tile[0] > 0.9 && sq.tile[1] > 40, 'a tile with a mark on it that stands out: ' + JSON.stringify(sq));
    });
  }
  console.log(`\nlogo-tile: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
