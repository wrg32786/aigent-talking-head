// Every caption line is drawn, in one color, and can be read (kit/caption-breaks.cjs, kit/word-cover.cjs, kit/text-ink.cjs). In Loop 4d the look of the
// copied reel had phrase titles and so no running captions; the plan took most of those titles out, the word cover made a "fill" caption for their words, and the
// regroup right after it kept the hidden running caption of the same words instead: 12 of 18 lines were never drawn and the agent set them by hand. The ones
// that were drawn were small and gold on a beige shirt with the faint shadow every text has, and AWAY TOO of a title stood on the caption line in white.
// Run: node tests/captions-shown.test.mjs   (the frames need Chrome and the kit's Python; part of npm run check)
import assert from 'assert';
import { execFileSync } from 'child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit'), work = mkdtempSync(join(tmpdir(), 'captions-shown-'));
const CB = require('../kit/caption-breaks.cjs'), CC = require('../kit/caption-contrast.cjs'), WC = require('../kit/word-cover.cjs'), TI = require('../kit/text-ink.cjs'), R = require('../kit/rules.cjs'), { PY } = await import('../kit/logo-fetch.mjs'), { findChrome } = await import('../kit/chrome.mjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const at = (text, from, step = 0.25) => text.split(' ').map((w, i) => [+(from + i * step).toFixed(2), +(from + i * step + 0.2).toFixed(2), w]);

try {
  await t('Loop 4d: a word that is in a hidden running caption and in the fill caption made for it is one word, and its caption is drawn', () => {
    const run = { start: 1.5, end: 2.42, mode: 0, text: 'with just my radio', words: at('with just my radio', 1.5) }, fill = { start: 1.5, end: 2.6, mode: 0, text: 'with just my radio', words: at('with just my radio', 1.5), fill: true };
    assert.deepStrictEqual(CB.regroup([run, fill], { style: 'classic' }).flips.map(f => [f.text, !!f.fill]), [['with just my radio', true]]);
    assert.deepStrictEqual(CB.regroup([run], { style: 'classic' }).flips.map(f => !!f.fill), [false], 'a running caption alone stays as it was');
    // APP AND THE NEWSLETTER: "app" is on the app label, so only the rest has a fill caption; with no running captions the hidden "app" does not take the line with it
    const app = { start: 11.05, end: 12.03, mode: 0, text: 'app and the newsletter', words: at('app and the newsletter', 11.05) }, rest = { start: 11.3, end: 12.1, mode: 0, text: 'and the newsletter', words: at('app and the newsletter', 11.05).slice(1), fill: true };
    assert.deepStrictEqual(CB.regroup([app, rest], { style: 'classic', running: false }).flips.map(f => [f.text, !!f.fill]), [['and the newsletter', true]]);
  });
  await t('a draft with no running captions: every line said and shown by no title is in a caption that is drawn', () => {
    // the build of a draft: the look turned running captions off, the plan took the phrase titles out, the running captions of the reel are still there
    const said = [...at('I spent two weeks in the dunes', 0.25, 0.17), ...at('with just my radio and our business kept growing the whole time', 1.5)], build = join(work, 'build'); mkdirSync(build, { recursive: true });
    const caps = { captionStyle: 'classic', runningCaptions: false, flips: [{ start: 0.25, end: 1.5, mode: 7, text: 'I spent two weeks in the dunes', key: 'weeks', words: said.slice(0, 7) }, { start: 1.5, end: 2.5, mode: 0, text: 'with just my radio', words: said.slice(7, 11) }, { start: 2.5, end: 3.4, mode: 0, text: 'and our business', words: said.slice(11, 14) }, { start: 3.4, end: 4.6, mode: 0, text: 'kept growing the whole time', words: said.slice(14) }] };
    writeFileSync(join(build, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify(caps) + ';\n'); writeFileSync(join(build, 'cut.json'), JSON.stringify({ segs: [{ file: 'clip-001.mp4', in: 0, out: 10 }] })); writeFileSync(join(build, 'words.json'), JSON.stringify({ 'clip-001.mp4': said }));
    WC.applyToBuild(build); const after = R.readCaptions(join(build, 'captions.js')), drawn = after.flips.filter(f => f.mode === 0 && f.fill);
    assert.deepStrictEqual(drawn.flatMap(f => f.words.map(w => w[2])), said.slice(7).map(w => w[2]), JSON.stringify(after.flips.map(f => [f.text, f.fill])));
    assert.deepStrictEqual(WC.missing(after, said.map(([start, end, word]) => ({ start, end, word }))), [], 'and the word cover finds nothing missing');
  });
  await t('a small light word gets a darker soft shadow by itself; a big one and a dark one keep the plain one', () => {
    const c = () => ({}), of = (size, ink, how) => { const x = c(); TI.shadow(x, size, how, ink); return x.shadowColor; };
    assert.deepStrictEqual([of(56, '#f3c45d'), of(56, '#ffffff'), of(140, '#f3c45d'), of(56, '#1a1a1a'), of(56, '#f3c45d', 'none'), of(56, '#f3c45d', 'strong')], ['rgba(0,0,0,0.62)', 'rgba(0,0,0,0.62)', 'rgba(0,0,0,0.35)', 'rgba(0,0,0,0.35)', 'transparent', 'rgba(0,0,0,0.6)']);
  });

  await t('the draft measures the picture under each caption: on the beige of the shirt a gold caption gets a soft dark shadow and patch, on a dark picture nothing', () => {
    const caps = { flips: [{ mode: 0, start: 7.41, end: 8.85, text: 'for internet back at base' }, { mode: 0, start: 9.1, end: 10, text: 'every night' }, { mode: 0, start: 7.5, end: 8, text: 'mine', shadow: 'none' }] }, cut = { segs: [{ file: '../clips/clip-001.mp4', in: 0, out: 20 }] };
    // read pixel by pixel at the 20th percentile (kit/caption-scene-color.cjs, fleet 19): a stand-in gives each band's ratio for the gold ink and its dark ink
    const CSC = require('../kit/caption-scene-color.cjs'), on = (reads, at) => reads.map(r => (r.t < 9 ? [1.01, 5] : [8, 1.2]));
    const need = CSC.plan(caps, cut, { inks: ['#f3c45d'], y: 1300, own: false }, on); assert.deepStrictEqual(need.map(j => [j.f.text, j.parts.map(p => p.need)]), [['for internet back at base', ['shade']], ['every night', ['as']]], 'a shadow set by hand stays');
    assert.ok(CSC.plan(caps, { ...cut, inserts: [{ at: 7, dur: 4 }] }, { inks: ['#f3c45d'], y: 1300 }, on).every(j => j.parts.every(p => p.need === null)), 'over B-roll the picture is another one');
    // the real step on a draft: a clip that is beige where the captions stand, read with ffmpeg
    let ff = true; try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); } catch { ff = false; console.log('skipped: no ffmpeg to measure the picture under the captions'); }
    const job = join(work, 'job'), build = join(job, 'build'), clips = join(job, 'clips'); mkdirSync(build, { recursive: true }); mkdirSync(clips);
    if (ff) {
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0xd6c8b0:s=540x960:r=12:d=4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', join(clips, 'clip-001.mp4')]);
    writeFileSync(join(build, 'cut.json'), JSON.stringify({ segs: [{ file: '../clips/clip-001.mp4', in: 0, out: 4 }] })); writeFileSync(join(build, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ captionStyle: 'classic', captionColor: '#f3c45d', flips: [{ mode: 0, start: 1, end: 2.5, text: 'for internet back at base' }] }) + ';\n');
    writeFileSync(join(build, 'theme.js'), "window.THEME={name:'reference',colors:{accent:'#f3c45d',text:'#ffffff'}};\n"); // Loop 4d copied a reel: its gold stays, with that reel's shadow
    const log = CC.into(build); assert.match(log[0], /^"for internet back at base" gets a soft dark shadow and patch: no ink reads there \(1\.\d+:1 at the 20th percentile\)/, log.join()); assert.deepStrictEqual(['shadow', 'contrast'].map(k => R.readCaptions(join(build, 'captions.js')).flips[0][k]), ['strong', 1]);
    }
    assert.ok(/CC\.into\(build\)/.test(readFileSync(join(KIT, 'reel.cjs'), 'utf8')) && (readFileSync(join(KIT, 'reel.cjs'), 'utf8').match(/\.\.\.CC\.into\(build\)/g) || []).length === 2, 'every draft and every render');
  });

  await t('the shadow the draft gives a caption is no hand edit: a later regroup (a render after a title came in) still groups it, and no caption runs into it', () => {
    const said = [['So', 0, 0.25], ['I', 0.3, 0.4], ['went', 0.42, 0.7], ['out', 0.72, 1], ['to', 1.05, 1.15], ['the', 1.17, 1.3], ['camp.', 1.32, 1.8], ['It', 2, 2.2], ['was', 2.22, 2.5], ['cold', 2.52, 2.9], ['and', 2.95, 3.1], ['dark.', 3.12, 3.6]].map(([word, start, end]) => ({ word, start, end }));
    const first = CB.regroup([{ start: 0, end: 4, text: said.map(w => w.word).join(' '), mode: 0, words: said.map(w => [w.start, w.end, w.word]) }], { style: 'classic', said }).flips, title = { start: 2.52, end: 3.6, text: 'COLD', mode: 7, words: [[2.52, 2.9, 'cold']] };
    const marked = JSON.parse(JSON.stringify(first)); Object.assign(marked.find(f => f.text === 'to the camp.'), { shadow: 'strong', contrast: 1, contrastRead: 1.3 }); // what kit/caption-contrast.cjs into() writes
    const show = l => l.filter(f => f.mode === 0).map(f => `${f.start}-${f.end} ${f.text}`), again = CB.regroup([...marked, title], { style: 'classic', said }).flips;
    assert.deepStrictEqual(show(again), show(CB.regroup([...first, title], { style: 'classic', said }).flips), 'grouped as if it had no shadow (the draft reads it again after)');
    const caps = again.filter(f => f.mode === 0); for (let i = 1; i < caps.length; i++) assert.ok(caps[i].start >= caps[i - 1].end - 1e-9, `"${caps[i - 1].text}" runs into "${caps[i].text}"`);
    assert.strictEqual(CB.regroup([...JSON.parse(JSON.stringify(first)).map(f => (f.text === 'to the camp.' ? { ...f, shadow: 'strong' } : f)), title], { style: 'classic', said }).flips.find(f => f.text === 'to the camp.').shadow, 'strong', 'a shadow set by hand stays as it is');
  });

  let chrome = true; try { findChrome(); } catch { chrome = false; console.log('skipped: no Chrome to draw frames with'); }
  let pil = true; try { execFileSync(process.env.PYTHON || (process.platform === 'win32' ? 'py' : 'python3'), ['-c', 'from PIL import Image; import numpy']); } catch { pil = false; console.log('skipped: no Pillow/numpy to read caption frames'); }
  const draw = (flips, more = {}, env = {}) => { const d = join(work, 'd' + Math.random().toString(36).slice(2)); mkdirSync(d); writeFileSync(join(d, 'cut.json'), '{"segs":[]}');
    writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ captionStyle: 'classic', captionPosition: 'bottom', captionColor: '#f3c45d', captionSize: 'small', fonts: 'anton', fontRoles: { hero: 'alumni-sans', small: 'tiktok-sans', accent: 'protest-revolution', sub: 'alumni-sans' }, titleRoles: { caps: ['hero', 'accent', 'sub'] }, titleEntrance: 'none', titleFlicker: false, ...more, flips }) + ';\n');
    execFileSync(process.execPath, [join(KIT, 'render.mjs'), '4', ...(env.SHOWN ? [] : ['1.6'])], { cwd: d, stdio: 'pipe', env: { ...process.env, THEME: 'neutral', STILLS_LAYERS: '1', TEXTCHECK: '0', FACECHECK: '0', ...env } }); return d; };
  if (chrome && pil) await t('on the frames: a small gold caption over the beige of the shirt in Loop 4d reads at 3:1 or more against the picture round its letters', () => {
    const contrast = more => { const d = draw([{ start: 0.2, end: 3.5, mode: 0, text: 'for internet back at base', words: at('for internet back at base', 0.2), fill: true, ...more }], { runningCaptions: false });
    // the front layer laid on the shirt's color (measured on the board), then the letters against a ring of picture just outside them, as kit/legibility.py does
    const r = +execFileSync(PY, ['-c', `import sys, numpy as np
from PIL import Image
im = Image.open(sys.argv[1]).convert('RGBA'); bg = Image.new('RGBA', im.size, (214, 200, 176, 255)); bg.alpha_composite(im); a = np.array(im)[..., 3] > 200; rgb = np.array(bg.convert('RGB')).astype(float) / 255
l = np.where(rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4); L = 0.2126 * l[..., 0] + 0.7152 * l[..., 1] + 0.0722 * l[..., 2]
ring = np.zeros_like(a)
for dy in range(-3, 4):
  for dx in range(-3, 4):
    if dx * dx + dy * dy <= 9: ring |= np.roll(np.roll(a, dy, 0), dx, 1)
ring &= ~a; hi, lo = max(L[a].mean(), L[ring].mean()), min(L[a].mean(), L[ring].mean()); print((hi + 0.05) / (lo + 0.05))`, join(d, 'stills-front', 't1.60.png')]).toString(); return r; };
    const plain = contrast({ shadow: 'soft' }), treated = contrast({ shadow: 'strong', contrast: 1 }); // the treatment the draft gives it there (kit/caption-contrast.cjs)
    assert.ok(plain < 3 && treated >= 3, `with the faint shadow ${plain.toFixed(2)}:1, with the soft dark shadow and patch ${treated.toFixed(2)}:1`);
  });
  if (chrome && pil) await t('on the frames: the words of a title stay off the caption line, so nothing on it has another color than the captions (AWAY TOO in Loop 4d)', () => {
    const d = draw([{ start: 0.2, end: 3.6, mode: 7, phrase: true, snap: false, build: 'pile', text: 'Want two weeks away too', key: 'weeks', words: at('Want two weeks away too', 0.2), wordEdit: true }], {}, { SHOWN: 'only' });
    const sh = JSON.parse(readFileSync(join(d, 'shown.json'), 'utf8')).words.filter(w => w.kind === 'title'), Y = 1300 - 76 * 1.2; assert.ok(sh.length >= 4, JSON.stringify(sh.map(w => w.w)));
    for (const w of sh) assert.ok((w.box[1] + w.box[3]) * 1920 <= Y + 2, `"${w.w}" ends at ${Math.round((w.box[1] + w.box[3]) * 1920)}, the caption line starts at ${Y}`);
  });
  console.log(`\ncaptions shown: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
