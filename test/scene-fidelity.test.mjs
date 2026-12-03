// Recreations that match: how a split shot frames the speaker, captions that break and sit like the reference's, what is
// on screen measured (kit/scene_look.py), and the motion scenes that copy it (terminal, screens, rings, layout.box).
// node --test test/scene-fidelity.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
const dir = mkdtempSync(join(tmpdir(), 'scene-fidelity-')); process.env.STUDIO_DIR = dir; delete process.env.MOTION_DIR;
const require = createRequire(import.meta.url), KIT = join(dirname(dirname(fileURLToPath(import.meta.url))), 'kit');
const SPL = require('../kit/split.cjs'), RS = require('../kit/ref-screen.cjs'), PG = require('../kit/phrase-group.cjs'), E = require('../kit/motion/engine.cjs'), L = require('../kit/motion/layout.cjs'), V = require('../kit/videomd2reel.cjs'), RM = require('../kit/reelmd.cjs');
const { PY } = await import('../kit/logo-fetch.mjs'), TB = await import('../kit/studio/td-bank.mjs');
const near = (a, b, tol, m) => assert.ok(Math.abs(a - b) <= tol, `${m || ''}: ${a} is not within ${tol} of ${b}`);
const py = spawnSync(PY, ['-c', 'import cv2, numpy'], { stdio: 'ignore' }).status === 0, ff = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0;

test('a split shot frames you as the reference frames its speaker: face size, eye line and place', () => {
  const speaker = { seam: 0.5, h: 0.173, eye: 0.617, cx: 0.45 }, face = { crown: 120, cx: 560, top: 250, bottom: 900, h: 620, eye: 450 }; // a tight phone take
  const g = SPL.layout({ place: 'top', overlap: 0, speaker }, face, { mask: false });
  near(face.h * g.s / 1920, speaker.h, 0.02, 'face height'); near((face.eye * g.s + g.dy) / 1920, speaker.eye, 0.02, 'eye line'); near((face.cx * g.s + g.dx) / 1080, speaker.cx, 0.02, 'centre');
  assert.ok(g.dy <= g.seam && g.dy + 1920 * g.s >= 1919, 'your picture still fills the panel from the seam to the bottom');
  assert.ok(g.dx >= 0 && g.dx + g.sw <= 1080 && g.sw % 2 === 0);
  const wide = SPL.layout({ place: 'top', speaker }, { crown: 560, cx: 500, top: 600, bottom: 980, h: 330, eye: 690 }, { mask: false });
  assert.equal(wide.s, 1, 'a take framed like it is left at its size'); near((690 + wide.dy) / 1920, speaker.eye, 0.01, 'and moved to its eye line');
  const plain = SPL.layout({ place: 'top' }, face, { mask: false });
  assert.equal(plain.s, 1, 'without a reference: your own size');
  assert.equal(SPL.layout({ place: 'top' }, { crown: 400, cx: 540 }, {}).s, 1, 'no face measured: as it was');
  assert.deepEqual(SPL.mapZone([100, 200, 300, 400, 100], g), [100, 200, 300, 400, 100].map((v, i) => Math.round(v * g.s + (i % 2 || i === 4 ? g.dy : g.dx))).map((v, i) => i === 4 ? Math.round(100 * g.s + g.dy) : v), 'the face keep-out zone moves along');
});

test('the render: your picture scaled down, its sides drawn on from its own edges', { skip: !ff }, () => {
  const b = mkdtempSync(join(dir, 'r-')), run = a => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]), enc = ['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p'];
  run(['-f', 'lavfi', '-i', 'color=c=0x30a040:s=1080x1920:r=24:d=2,drawbox=x=400:y=0:w=280:h=1920:c=white:t=fill', '-f', 'lavfi', '-i', 'sine=f=300:d=2', '-shortest', ...enc, join(b, 'base.mp4')]);
  run(['-f', 'lavfi', '-i', 'color=c=red:s=1080x960:r=24:d=2', ...enc, join(b, 'panel.mp4')]);
  writeFileSync(join(b, 'facezone.json'), JSON.stringify({ fps: 8, zones: Array(17).fill([200, 250, 880, 950, 100]) }));
  writeFileSync(join(b, 'cut.json'), JSON.stringify({ segs: [{ file: 'base.mp4', in: 0, out: 2 }], tail: 0, inserts: [{ file: 'panel.mp4', at: 0.5, dur: 1, place: 'top', overlap: 0, speaker: { seam: 0.5, h: 0.17, eye: 0.62, cx: 0.5 } }] }));
  execFileSync(process.execPath, [join(KIT, 'assemble.cjs'), 'out.mp4'], { cwd: b, env: { ...process.env, NOBED: '1', NOSFX: '1', MASK_WARNED: '1' }, stdio: 'pipe' });
  const px = (t, x, y) => [...execFileSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', join(b, 'out.mp4'), '-frames:v', '1', '-vf', `format=rgb24,crop=2:2:${x}:${y}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'])].slice(0, 3);
  const white = p => p.every(v => v > 190), green = p => p[1] > p[0] + 40 && p[1] > p[2] + 30;
  assert.ok(white(px(1, 540, 1500)), 'you in the middle'); assert.ok(green(px(1, 420, 1500)), 'the white column is half as wide'); assert.ok(white(px(1.7, 420, 1500)), 'and full size after the split');
  for (const x of [8, 1070]) assert.ok(green(px(1, x, 1500)), `the room goes on at x ${x}`); assert.ok(px(1, 540, 300)[0] > 200, 'the panel on top');
});

test('which reference framing a moment gets: its own split shot, else the usual one', () => {
  const sp = (h, a, b) => ({ start: a, end: b, speaker: { seam: 0.5, h, eye: 0.6, cx: 0.5 } }), s = { shots: [sp(0.2, 0, 2), { start: 2, end: 5 }, sp(0.16, 5, 7), sp(0.17, 8, 9)] };
  assert.equal(RS.speakerAt(s, 5.5, 6.5).h, 0.16); assert.equal(RS.speakerAt(s, 2.5, 4).h, 0.17, 'the middle one'); assert.equal(RS.speakerAt({ shots: [{ start: 0, end: 2 }] }, 0, 1), null); assert.equal(RS.speakerAt(null, 0, 1), null);
});

test('captions break where the reference\'s do, also with the reader\'s slips and a caption it missed', () => {
  const words = 'The first is RTK, which cleans up all the messy output from the terminal'.split(' ');
  const f = PG.follow(words, ['The', 'firstis RTK', 'which', 'cleansup', 'allthe messy', 'fromthe', 'terminaI']);
  assert.deepEqual(f.filter(x => x.n).map(x => words.slice(x.i, x.i + x.n).join(' ')), ['The', 'first is RTK,', 'which', 'cleans up', 'all the messy', 'from the', 'terminal']);
  assert.deepEqual(PG.follow('The first is RTK'.split(' '), ['firstis RTK']).map(x => x.n), [0, 3], 'a word the reference has no caption for stays out of the next one');
  assert.deepEqual(PG.follow(['something', 'else'], ['The', 'firstis RTK']).map(x => x.n), [0, 0], 'other words: left to the usual rule');
  const b = mkdtempSync(join(dir, 'c-')); let t = 0;
  writeFileSync(join(b, 'cut.json'), JSON.stringify({ segs: [{ file: 'a.mp4', in: 0, out: 8 }], tail: 0 }));
  writeFileSync(join(b, 'words.json'), JSON.stringify({ 'a.mp4': words.map(w => [t, (t += 0.3), w]) })); writeFileSync(join(b, 'reads.json'), JSON.stringify(['The', 'firstis RTK', 'which', 'cleansup', 'allthe messy', 'output', 'fromthe', 'terminal']));
  execFileSync(process.execPath, [join(KIT, 'autocaption.mjs'), '--out', 'captions.js', '--force', '--style', 'pill', '--words', '3', '--reads', 'reads.json'], { cwd: b, stdio: 'pipe' });
  const caps = JSON.parse(readFileSync(join(b, 'captions.js'), 'utf8').replace(/^window\.CAPTIONS=|;\s*$/g, ''));
  assert.deepEqual(caps.flips.map(x => x.text), ['The', 'first is RTK', 'which', 'cleans up', 'all the messy', 'output', 'from the', 'terminal']);
});

test('a teardown with measured captions says so in the recipe, and does not take them for titles', () => {
  const cue = (t0, text) => ({ t0, t1: t0 + 0.5, text, kind: 'label', band: 'middle', conf: 0.95, line_h: 0.045, bbox: [0.3, 0.63, 0.4, 0.045], style: {} }), says = ['first is RTK', 'cleans up', 'all the messy', 'output here', 'before Claude', 'reads it'];
  const b = { source: { duration: 6 }, shots: says.map((x, i) => ({ start: i, end: i + 1, text: { items: [{ t: i, text: x, bbox: [0.3, 0.63, 0.4, 0.045], conf: 0.9 }] } })), packaging: { text_cues: says.map((x, i) => cue(i, x)) }, speech: { words: [] }, audio: {} };
  const was = V.convert(b, {}, { name: 'x' }), r = V.convert(b, { screen: { captions: { words: 3, y: 0.653, splitY: 0.495, plate: 'light', reads: says } } }, { name: 'x' });
  assert.match(was.md, /running-captions: off/, 'read from the cues alone they look like titles'); assert.doesNotMatch(r.md, /running-captions: off/);
  for (const l of ['captions: pill', 'caption-plate: light', 'caption-words: 3', 'caption-at: 0.65', 'caption-split-at: 0.49']) assert.ok(r.md.includes('- ' + l), l + ' in the recipe');
  assert.equal(r.titles.length, 0); const pre = RM.toPreset(RM.parse(r.md)); assert.equal(pre.captionPlate, 'light'); assert.equal(pre.captionAt, '0.65'); assert.deepEqual(RM.validate(RM.parse(r.md)).errs.filter(e => /caption/.test(e)), []);
  const top = RM.toPreset(RM.parse(r.md.replace('caption-position: bottom', 'caption-position: top'))); assert.deepEqual([top.captionPosition, top.captionAt, top.captionSplitAt], ['top', undefined, undefined], 'a position changed by hand wins');
});

test('scene content lands on the box measured in the reference, in a half panel too', () => {
  const box = { x0: 100, y0: 100, x1: 500, y1: 300 };
  for (const H of [960, 1920]) { const t = L.solve(box, { fit: 'none', box: [0.1, 0.15, 0.8, 0.3] }, 1080, H, false), p = L.place(box, t); near(p.x0 / 1080, 0.1, 0.005, 'left'); near(p.x1 / 1080, 0.9, 0.005, 'right'); near((p.y0 + p.y1) / 2 / 1920, 0.3, 0.005, 'middle'); }
  assert.ok(L.check({ box: [1, 2] }).length); assert.deepEqual(L.check({ box: [0, 0, 1, 1], main: '.card' }), []);
});

test('terminal, screens and rings: exact lines at the asked size, real pictures copied in, a placeholder only without them', () => {
  E.create({ name: 'fid', duration: 6, h: 1920 }); const pic = join(E.motionDir(), 'shot.png'); writeFileSync(pic, 'x');
  const line = 'test auth::tests::refresh_token_expired ... FAILED';
  E.upsertScene('fid', { id: 'a', start: 0, end: 2, template: 'terminal', params: { box: [0.08, 0.15, 0.85, 0.5], size: 22, title: 'zsh', lines: ['$ cargo test', { t: line, tone: 'bad' }, { t: 'noise', noise: true }, { bar: 0.5 }], at: { scan: 0.3 } }, rings: [{ x: 0.5, y: 0.3, r: 0.2, color: '#2fcf92' }] });
  E.upsertScene('fid', { id: 'b', start: 2, end: 4, template: 'screens', params: { images: [pic, pic] } }); E.upsertScene('fid', { id: 'c', start: 4, end: 6, template: 'screens', params: {} });
  const [a, b, c] = E.resolve(E.load('fid')).scenes;
  assert.ok(a.html.includes(line)); assert.match(a.css, /font:500 22\.00px/); assert.match(a.css, /white-space:pre/); assert.match(a.css, /left:86px;top:288px;width:918px;height:960px/); assert.match(a.html, /class="ring0" data-fixed/); assert.ok(a.anim.some(x => x.sel === '.q2' && x.add === 'gone'));
  assert.equal((b.html.match(/src="asset:shot\.png"/g) || []).length, 2); assert.ok(!/class="ph"/.test(b.html)); assert.match(c.html, /class="ph"/);
  const other = join(mkdtempSync(join(E.motionDir(), 'p-')), 'shot.png'); writeFileSync(other, 'y');
  const { images, photo } = E.upsertScene('fid', { id: 'd', start: 4, end: 5, template: 'screens', params: { images: [other, pic], photo: 'data:image/png;base64,eA==' } }).track.scenes.find(s => s.id === 'd').params;
  assert.match(images[0], /^asset:\w{8}-shot\.png$/, 'another picture with the same name'); assert.equal(images[1], 'asset:shot.png'); assert.equal(photo, 'data:image/png;base64,eA=='); E.removeScene('fid', 'd');
  const fit = E.resolve({ name: 'x', duration: 2, h: 960, scenes: [{ id: 'q', start: 0, end: 2, template: 'terminal', params: { lines: ['x'.repeat(90)] } }] }).scenes[0].css.match(/font:500 ([\d.]+)px\/[\d.]+px 'JetBrains/)[1];
  assert.ok(90 * fit * 0.6 <= 0.85 * 1080, 'a long line gets smaller, it never wraps');
  assert.ok(E.checkScene({ id: 'z', start: 0, end: 1, template: 'stamp', rings: [{ x: 0.5 }] }).some(e => /rings/.test(e)));
  assert.deepEqual(E.inserts(E.resolve(E.load('fid')), 'p.mp4').map(i => [i.place, i.at, i.dur]), [['full', 0, 2], ['full', 2, 2], ['full', 4, 2]], 'a full-frame track covers the frame, it is no half panel');
});

test('what differs between two frames is measured: place, size, and the picture pair', { skip: !py || !ff }, () => {
  const card = (f, x, y, w, h) => execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=0xe8ecf5:s=1080x1920:r=10:d=1,drawbox=x=${x}:y=${y}:w=${w}:h=${h}:c=0x141411:t=fill`, '-pix_fmt', 'yuv420p', f]);
  card(join(dir, 'ref.mp4'), 86, 288, 918, 960); card(join(dir, 'our.mp4'), 160, 400, 800, 700);
  const r = JSON.parse(execFileSync(PY, [join(KIT, 'scene_look.py'), 'compare', join(dir, 'ref.mp4'), join(dir, 'our.mp4'), '--at', '0.3', '--our-at', '0.3', '--out', join(dir, 'pair.jpg')], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim().split('\n').pop());
  [0.08, 0.15, 0.85, 0.5].forEach((v, i) => near(r.main.reference[i], v, 0.02, 'the box')); near(r.main.scale[0], 918 / 800, 0.04, 'scale'); near(r.main.move[1], 100 * (768 - 750) / 1920, 1.2, 'move');
  assert.ok(r.todo.some(t => /main element/.test(t))); assert.ok(readFileSync(join(dir, 'pair.jpg')).length > 5000);
  const same = JSON.parse(execFileSync(PY, [join(KIT, 'scene_look.py'), 'compare', join(dir, 'ref.mp4'), join(dir, 'ref.mp4'), '--at', '0.3', '--our-at', '0.5', '--out', join(dir, 'pair.jpg')], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim().split('\n').pop());
  assert.deepEqual(same.todo, [], 'the same picture: nothing to do');
});

test('the caption style is read off the lines every shot shares, and the plate off how it tints the picture', { skip: !py }, () => {
  const code = `import sys,json; sys.path.insert(0,${JSON.stringify(KIT)}); import scene_look as S
rows=[{"n":i,"start":i,"end":i+1,"lines":[{"text":t,"box":[0.35,0.472 if i%3==0 else 0.632,0.3,0.044]},{"text":"a title","box":[0.1,0.2,0.3,0.1]}],**({"speaker":{}} if i%3==0 else {})} for i,t in enumerate(["the three","first is RTK","cleans up","output","before Claude","reads it"])]
far=[10,230,60,200,20,120]
print(json.dumps([S.caption_style(rows,{i:(0.28*f+53,f) for i,f in enumerate(far)}), S.caption_style(rows,{i:(f,f) for i,f in enumerate(far)}), S.caption_style(rows[:3],{})]))`;
  const [light, none, few] = JSON.parse(execFileSync(PY, ['-c', code]).toString());
  assert.deepEqual([light.words, light.plate], [2, 'light']); near(light.y, 0.654, 0.002); near(light.splitY, 0.494, 0.002); assert.equal(none.plate, 'none'); assert.equal(few, null);
});

test('an older teardown is read in the background: pending at once, and a failure is kept', async () => {
  const d = join(dir, 'teardowns', 'late'); mkdirSync(d, { recursive: true }); writeFileSync(join(d, 'v.mp4'), ''); writeFileSync(join(d, 'meta.json'), JSON.stringify({ video: join(d, 'v.mp4') })); writeFileSync(join(d, 'Reel.md'), '#01 0.0-1.0 | story x\n');
  assert.match(RS.ofBankNow('late', process.execPath).why, /^pending/); // node cannot run the python file
  for (let i = 0; i < 100 && /^pending/.test(RS.ofBankNow('late', process.execPath).why); i++) await new Promise(ok => setTimeout(ok, 50));
  assert.match(RS.ofBankNow('late', process.execPath).why, /^failed/);
  writeFileSync(join(d, 'screen.json'), '{"shots":[]}'); assert.deepEqual(RS.ofBankNow('late', process.execPath), { screen: { shots: [] } });
});

test('a banked teardown gives its on-screen text and boxes in a short form', () => {
  const o = TB.onScreen({ captions: { words: 3 }, shots: [{ n: 1, start: 0, end: 1, at: 0.7, lines: [{ text: 'cargo test', box: [0.1, 0.2, 0.3, 0.01] }], boxes: [[0, 0, 1, 1]], colours: ['#111111'] }] });
  assert.deepEqual(o.onScreen[0].text, [['cargo test', 0.1, 0.2, 0.3, 0.01]]); assert.deepEqual(TB.onScreen(null), {});
  const d = join(dir, 'teardowns', 'old'); mkdirSync(d, { recursive: true }); writeFileSync(join(d, 'meta.json'), '{}'); assert.equal(RS.ofBank('old', PY), null, 'no video kept: nothing to read, nothing breaks');
  assert.deepEqual(RS.ofBankNow('old', PY), { screen: null, why: undefined });
});
