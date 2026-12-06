// Captions read on the picture behind them, pixel by pixel and scene by scene (fleet 4, 19, 20; brief26 D1, D2, D4): kit/band_ink.py reads
// the 20th percentile of the contrast over every pixel of the band, and kit/caption-scene-color.cjs (through kit/caption-contrast.cjs, on
// every draft and render) gives each part of a caption between two cuts the ink that reads there. Synthetic clips, no footage.
// Run: node tests/contrast-p20.test.mjs   (the drawn part needs Chrome; it says so and skips without it)
import assert from 'assert';
import { execFileSync } from 'child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit');
const CC = require('../kit/caption-contrast.cjs'), CSC = require('../kit/caption-scene-color.cjs'), R = require('../kit/rules.cjs');
const d = mkdtempSync(join(tmpdir(), 'p20-')), clips = join(d, 'clips'); mkdirSync(clips);
const PY = [join(ROOT, '.venv', 'bin', 'python'), join(ROOT, '.venv', 'Scripts', 'python.exe')].find(existsSync) || 'python3';
let n = 0; const t = async (name, fn) => { if (await fn() === 'skip') return; n++; console.log('ok ' + name); };
// a 540x960 clip: a flat colour, or stripes of two greys four pixels wide (kit/assemble.cjs scales it to the frame)
const clip = (name, vf) => { const f = join(clips, name + '.mp4'); execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `nullsrc=s=540x960:r=12:d=4,${vf}`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', f]); return '../clips/' + name + '.mp4'; };
const flat = (name, y) => clip(name, `geq=lum=${y}:cb=128:cr=128`), LIGHT = flat('light', 220), DARK = flat('dark', 30), STRIPES = clip('stripes', "geq=lum='if(lt(mod(X\\,8)\\,4)\\,235\\,16)':cb=128:cr=128");
const said = (a, ws) => ws.map((w, i) => [+(a + i * 0.45).toFixed(2), +(a + i * 0.45 + 0.4).toFixed(2), w]);
const line = (a, b, text) => ({ mode: 0, start: a, end: b, text, words: said(a, text.split(' ')) });
const job = (name, cut, flips, theme) => { const b = join(d, name, 'build'); mkdirSync(b, { recursive: true }); writeFileSync(join(b, 'cut.json'), JSON.stringify(cut));
  writeFileSync(join(b, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ captionStyle: 'classic', captionColor: '#ffffff', flips }) + ';\n'); if (theme) writeFileSync(join(b, 'theme.js'), theme);
  symlink(b); return b; };
const symlink = b => { const c = join(dirname(b), 'clips'); if (!existsSync(c)) execFileSync('ln', ['-s', clips, c]); };
const caps = b => R.readCaptions(join(b, 'captions.js'));
try {
  await t('the band reads as well as its poorest fifth: stripes of black and white pass on their average and fail pixel by pixel', () => {
    const read = (file, colours) => JSON.parse(execFileSync(PY, [join(KIT, 'band_ink.py')], { input: JSON.stringify({ colours, reads: [{ file: join(clips, file), t: 1, size: [1080, 1920], rect: [216, 1265, 648, 70] }] }), encoding: 'utf8' })).p20[0];
    // what the averaged read saw (the old way: the band in 12 cells, the poorer quarter): white on the stripes passed
    const raw = execFileSync('ffmpeg', ['-v', 'error', '-ss', '1', '-i', join(clips, 'stripes.mp4'), '-frames:v', '1', '-vf', 'scale=1080:1920,crop=648:70:216:1265,scale=12:1:flags=area', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
    const avg = [...Array(12).keys()].map(i => CC.ratio(CC.lum([raw[i * 3], raw[i * 3 + 1], raw[i * 3 + 2]]), 1)).sort((a, b) => a - b)[2];
    assert.ok(avg > 3, `the average passes (${avg.toFixed(2)}:1)`);
    const [white, black] = read('stripes.mp4', ['#ffffff', '#000000']); assert.ok(white < 1.5 && black < 1.5, `neither reads on the stripes pixel by pixel (${white}, ${black})`);
    const [w2] = read('dark.mp4', ['#ffffff']); assert.ok(w2 > 10, `a flat dark ground reads as before (${w2})`);
  });
  await t('a caption no ink can carry gets the soft dark shadow and patch, and the log says which words and why', () => {
    const b = job('stripes', { segs: [{ file: STRIPES, in: 0, out: 4 }] }, [line(0.5, 2.4, 'busy ground behind us')]);
    const said = CC.into(b); assert.deepStrictEqual(['shadow', 'contrast'].map(k => caps(b).flips[0][k]), ['strong', 1]);
    assert.match(said.join('\n'), /"busy ground behind us" gets a soft dark shadow and patch: no ink reads there \(\d+(\.\d+)?:1 at the 20th percentile\)/);
  });
  await t('on a light picture our own look turns the caption to the dark ink that reads, and on a dark one nothing changes', () => {
    const b = job('light', { segs: [{ file: LIGHT, in: 0, out: 4 }] }, [line(0.5, 2.4, 'light wall behind me')]);
    const said = CC.into(b), c = caps(b); assert.deepStrictEqual(c.inkDark, [[0.5, 2.4]]); assert.strictEqual(c.flips[0].shadow, undefined);
    assert.match(said[0], /"light wall behind me" is in dark ink from 0\.50 to 2\.40 s: \d+(\.\d+)?:1 there, the look's ink 1\.\d+:1/);
    const k = job('dark', { segs: [{ file: DARK, in: 0, out: 4 }] }, [line(0.5, 2.4, 'dark room behind me')]); assert.deepStrictEqual(CC.into(k), []); assert.ok(!('inkDark' in caps(k)));
    // a reel that copies a reference keeps its colours: there the treatment is the shadow and patch, as in Loop 4d
    const r = job('ref', { segs: [{ file: LIGHT, in: 0, out: 4 }] }, [line(0.5, 2.4, 'for internet back at camp')], "window.THEME={name:'reference',colors:{accent:'#f3c45d',text:'#ffffff'}};\n");
    CC.into(r); assert.strictEqual(caps(r).flips[0].shadow, 'strong'); assert.ok(!('inkDark' in caps(r)));
  });
  await t('a line over a cut from a light clip to a dark one is split at the cut, each piece in the ink that reads there', () => {
    const b = job('cut', { segs: [{ file: LIGHT, in: 0, out: 2 }, { file: DARK, in: 0, out: 2 }] }, [{ mode: 0, start: 1, end: 3, text: 'every single night here', words: [[1, 1.4, 'every'], [1.4, 1.9, 'single'], [2.1, 2.5, 'night'], [2.5, 2.9, 'here']], hero: 'single' }]);
    const said = CC.into(b), c = caps(b); assert.deepStrictEqual(c.flips.map(f => [f.start, f.end, f.text]), [[1, 2, 'every single'], [2, 3, 'night here']]);
    assert.deepStrictEqual(c.inkDark, [[1, 2]], 'the dark ink on the light clip only'); assert.strictEqual(c.flips[0].hero, 'single'); assert.ok(c.flips[1].hero != null, 'each piece has its bold word');
    assert.match(said.join('\n'), /"every single night here" is split at 2\.00 s, where the picture changes and so does its ink/);
    // each piece reads: run the plan again on what was written: nothing more is needed
    const again = CSC.plan(c, { segs: [{ file: LIGHT, in: 0, out: 2 }, { file: DARK, in: 0, out: 2 }] }, { inks: ['#ffffff'], y: 1300 }, (reads, colours) => CSC.bandInk(reads, colours, b));
    assert.deepStrictEqual(again.flatMap(j => j.parts.map(p => p.need)), ['dark', 'as']); assert.ok(again.every(j => j.parts.every(p => (p.need === 'dark' ? p.dark : p.as) >= 3)));
  });
  await t('a split with a bright B-roll panel under the caption line gets the dark ink there (fleet 20)', () => {
    const PANEL = flat('panel', 235), cut = { segs: [{ file: DARK, in: 0, out: 4 }], inserts: [{ at: 0.5, dur: 2.5, file: PANEL, place: 'top' }] };
    const b = job('split', cut, [line(0.8, 2.6, 'look at this page')]); const said = CC.into(b);
    assert.deepStrictEqual(caps(b).inkDark, [[0.8, 2.6]]); assert.match(said[0], /\(on the split panel\)/);
    const at = CSC.pictureAt(cut, 1.5, 1300); assert.ok(at.split && at.size[1] === 960 && at.rect[1] > 700, JSON.stringify(at));
  });
  const { findChrome } = await import('../kit/chrome.mjs'); let chrome = null; try { chrome = findChrome(); } catch { /* no Chrome here */ }
  await t('as drawn: in a dark ink window the caption is drawn in dark ink', () => {
    if (!chrome) { console.log('skip: no Chrome for the drawn words'); return 'skip'; }
    const ink = w => { const b = join(d, 'drawn-' + (w ? 'dark' : 'plain')); mkdirSync(b, { recursive: true }); writeFileSync(join(b, 'cut.json'), '{"segs":[]}');
      writeFileSync(join(b, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ captionStyle: 'classic', captionColor: '#ffffff', ...(w ? { inkDark: [[0, 3]] } : {}), flips: [line(0.2, 2.8, 'light wall behind me')] }) + ';\n');
      execFileSync(process.execPath, [join(KIT, 'render.mjs'), '3', '1.5'], { cwd: b, stdio: 'pipe', env: { ...process.env, THEME: 'neutral', FONTS: 'theme', TEXTCHECK: '0', FACECHECK: '0' } });
      const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', join(b, 'stills', 't1.50.png'), '-vf', 'format=rgba', '-f', 'rawvideo', '-'], { maxBuffer: 1 << 25 }); let light = 0, darkpx = 0;
      for (let i = 0; i < raw.length; i += 4) if (raw[i + 3] > 200) { if (raw[i] + raw[i + 1] + raw[i + 2] > 600) light++; else if (raw[i] + raw[i + 1] + raw[i + 2] < 150) darkpx++; } return { light, darkpx }; };
    const plain = ink(false), dark = ink(true); assert.ok(plain.light > 1500 && dark.darkpx > 1500 && dark.light < plain.light / 10, JSON.stringify({ plain, dark }));
  });
  console.log(`\n${n} contrast tests passed`);
} finally { rmSync(d, { recursive: true, force: true }); }
