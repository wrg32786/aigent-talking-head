// The presenter flicker (spoken effect presenter-flicker; kit/spoken-fx.json, kit/spoken_fx/effects.py fx21, checked in kit/spoken-fx.cjs):
// for four frames from its start the person is gone (the clean plate where they were), in negative, gone, in negative, then back, and the
// room never changes. Will 12-11 (board row f8be8357; Studio reference 11, kalylsfilms, 22.18 to 22.34 s), ported from Pheme's shutter.py
// (12-04: a negative inside the person mask) and the 11-25 Studio ad's flick (Will 11-26: the flicker stays in the presenter).
// The plan check needs nothing; the drawing needs Python with numpy, OpenCV and Pillow (the effects venv, or the CI smoke job's), and is
// skipped without one. Every flashing effect counts toward three a second (Titus 12-11): the flicker two, a white or black dip cut and a flash
// scene one each, refused when the plan is saved and again before it is drawn.
// Run: node --test tests/presenter-flicker.test.mjs
import nodeTest from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), FX = createRequire(import.meta.url)('../kit/spoken-fx.cjs');
const PY = [process.env.PYTHON, join(ROOT, 'effects', '.venv', 'Scripts', 'python.exe'), join(ROOT, 'effects', '.venv', 'bin', 'python'), 'python3', 'python']
  .filter(Boolean).find(p => spawnSync(p, ['-c', 'import numpy, cv2, PIL'], { stdio: 'ignore' }).status === 0);
const FF = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0;
const errs = effects => FX.validate({ effects }).errs.join(' | ');

nodeTest('the plan: four frames at least, and a second at least between two flickers (no more than three flashes a second)', () => {
  assert.equal(errs([{ id: 'presenter-flicker', start: 2, end: 2.2 }]), '', 'one flicker of 0.2 s');
  assert.match(errs([{ id: 'presenter-flicker', start: 2, end: 2.1 }]), /presenter-flicker at 2s: four frames at least \(0\.17 s\)/);
  assert.match(errs([{ id: 'presenter-flicker', start: 2, end: 2.9 }]), /presenter-flicker at 2s: four frames, 0\.5 s at most/);
  assert.match(errs([{ id: 'presenter-flicker', start: 2, end: 2.2 }, { id: 'presenter-flicker', start: 2.8, end: 3 }]), /presenter-flicker at 2\.8s starts 0\.6 s after the one before: a second at least, so there are never more than three flashes a second/);
  assert.equal(errs([{ id: 'presenter-flicker', start: 2, end: 2.2 }, { id: 'presenter-flicker', start: 3.2, end: 3.4 }, { id: 'presenter-flicker', start: 9, end: 9.2 }]), '', 'three flash spots a second or more apart, as take 1 has');
  assert.ok(FX.catalog().effects.some(e => e.id === 'presenter-flicker' && e.name === 'Presenter flicker'), 'in the list the agent reads (list_spoken_effects)');
});

nodeTest('the drawing: gone, negative, gone, negative, then back, inside the person only; the room never changes', { skip: (!PY && 'no Python with numpy, OpenCV and Pillow') || (!FF && 'no ffmpeg') }, t => {
  const dir = mkdtempSync(join(tmpdir(), 'presenter-flicker-')); t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'plan.json'), JSON.stringify({ effects: [{ id: 'presenter-flicker', start: 2, end: 2.2 }] }));
  // a room in one grey, a person in a block of another colour, a plate of a third colour so the gone frames can be told apart. effects.py
  // reads its fps from the video, so a small one at 24 fps stands in; the frames themselves are handed to frame() as the renderer does
  spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=black:s=64x64:r=24', '-frames:v', '80', '-pix_fmt', 'yuv420p', join(dir, 'src.mp4')]);
  const py = `
import os, sys, json, numpy as np, cv2
W, H = 1080, 1920
work = sys.argv[1]
m = np.zeros((H // 4, W // 4), np.uint8); m[120:400, 80:190] = 255
np.save(os.path.join(work, 'masks.npy'), np.repeat(m[None], 80, 0)); np.save(os.path.join(work, 'faces.npy'), np.zeros((80, 4), np.float32))
cv2.imwrite(os.path.join(work, 'plate.png'), np.full((H, W, 3), (90, 160, 40), np.uint8))  # BGR on disk: (40, 160, 90) as effects.py reads it
os.environ.update(SPOKEN_FX_WORK=work, SPOKEN_FX_SRC=os.path.join(work, 'src.mp4'), SPOKEN_FX_PLAN=os.path.join(work, 'plan.json'))
sys.path.insert(0, ${JSON.stringify(join(ROOT, 'kit', 'spoken_fx'))}); import effects as E
fr = np.full((H, W, 3), 128, np.uint8); fr[480:1600, 320:760] = (200, 60, 30)
inside, room = (1000, 540), (100, 900)
out = {}
for i in range(int(round(2 * E.FPS)) - 1, int(round(2 * E.FPS)) + 6):
    o = E.frame(fr.copy(), i); out[i - int(round(2 * E.FPS))] = [o[inside].tolist(), o[room].tolist()]
assert E.FPS == 24, E.FPS
print(json.dumps(out))`;
  writeFileSync(join(dir, 'draw.py'), py);
  const r = spawnSync(PY, [join(dir, 'draw.py'), dir], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr.slice(-800));
  const got = JSON.parse(r.stdout.trim().split('\n').pop()), person = [200, 60, 30], plate = [40, 160, 90], negative = person.map(v => 255 - v), grey = [128, 128, 128];
  assert.deepEqual(Object.fromEntries(Object.entries(got).map(([j, [a]]) => [j, a])), { '-1': person, 0: plate, 1: negative, 2: plate, 3: negative, 4: person, 5: person },
    'the frame before, then gone, negative, gone, negative, then the person again');
  assert.ok(Object.values(got).every(([, b]) => b.join() === grey.join()), 'the room never changes');
});

// a title over the person stays as drawn while they flicker (take 1, 12-11: '$' of '$9' inverted and ghosted at frames 530-533, 3688537c): the
// spoken pass draws on the finished reel, so kit/spoken_fx/keep_ink.py puts the front overlay's ink (build/ovl) back over gone and negative frames
nodeTest('a title over the person stays as drawn through the flicker; without the overlay frames it flickers with them', { skip: (!PY && 'no Python with numpy, OpenCV and Pillow') || (!FF && 'no ffmpeg') }, t => {
  const dir = mkdtempSync(join(tmpdir(), 'flicker-ink-')); t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'plan.json'), JSON.stringify({ effects: [{ id: 'presenter-flicker', start: 2, end: 2.2 }] }));
  spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=black:s=64x64:r=24', '-frames:v', '80', '-pix_fmt', 'yuv420p', join(dir, 'src.mp4')]);
  const py = `
import os, sys, json, numpy as np, cv2
W, H = 1080, 1920
work, ovl = sys.argv[1], sys.argv[2]
m = np.zeros((H // 4, W // 4), np.uint8); m[120:400, 80:190] = 255
np.save(os.path.join(work, 'masks.npy'), np.repeat(m[None], 80, 0)); np.save(os.path.join(work, 'faces.npy'), np.zeros((80, 4), np.float32))
cv2.imwrite(os.path.join(work, 'plate.png'), np.full((H, W, 3), (90, 160, 40), np.uint8))
if ovl != '-':
    os.makedirs(ovl, exist_ok=True)
    for i in range(40, 60):
        o = np.zeros((H, W, 4), np.uint8); o[650:750, 450:550] = (0, 255, 255, 255); cv2.imwrite(os.path.join(ovl, f'{i:04d}.png'), o)  # yellow title ink, BGRA
    os.environ['SPOKEN_FX_OVERLAY'] = ovl
os.environ.update(SPOKEN_FX_WORK=work, SPOKEN_FX_SRC=os.path.join(work, 'src.mp4'), SPOKEN_FX_PLAN=os.path.join(work, 'plan.json'))
sys.path.insert(0, ${JSON.stringify(join(ROOT, 'kit', 'spoken_fx'))}); import effects as E
fr = np.full((H, W, 3), 128, np.uint8); fr[480:1600, 320:760] = (200, 60, 30); fr[650:750, 450:550] = (255, 255, 0)  # the reel: the title already on it
title, person = (700, 500), (1000, 540)
out = {}
for i in range(47, 54):
    o = E.frame(fr.copy(), i); out[i - 48] = [o[title].tolist(), o[person].tolist()]
print(json.dumps(out))`;
  writeFileSync(join(dir, 'draw.py'), py);
  const draw = ovl => { const r = spawnSync(PY, [join(dir, 'draw.py'), dir, ovl], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr.slice(-800)); return JSON.parse(r.stdout.trim().split('\n').pop()); };
  const yellow = [255, 255, 0], person = [200, 60, 30], plate = [40, 160, 90], negative = person.map(v => 255 - v);
  const kept = draw(join(dir, 'ovl'));
  assert.ok(Object.values(kept).every(([a]) => a.join() === yellow.join()), 'the title stays yellow on every frame: ' + JSON.stringify(kept));
  assert.deepEqual(Object.fromEntries(Object.entries(kept).map(([j, [, b]]) => [j, b])), { '-1': person, 0: plate, 1: negative, 2: plate, 3: negative, 4: person, 5: person }, 'the person still flickers');
  const bare = draw('-');
  assert.notDeepEqual(bare[0][0], yellow, 'with no overlay frames the title goes with the person (the old way), so the check above can fail');
});

nodeTest('overlayFor: the build\'s overlay frames only while that build made the reel (same render-sig.json)', t => {
  const job = mkdtempSync(join(tmpdir(), 'overlay-for-')); t.after(() => rmSync(job, { recursive: true, force: true }));
  mkdirSync(join(job, 'build', 'ovl'), { recursive: true }); mkdirSync(join(job, 'reel-v2.build'), { recursive: true });
  writeFileSync(join(job, 'build', 'ovl', '0000.png'), 'x'); writeFileSync(join(job, 'build', 'render-sig.json'), '{"cut":"a"}');
  writeFileSync(join(job, 'reel-v2.build', 'render-sig.json'), '{"cut":"a"}');
  assert.equal(FX.overlayFor(job, 2), join(job, 'build', 'ovl'));
  writeFileSync(join(job, 'reel-v2.build', 'render-sig.json'), '{"cut":"b"}');
  assert.equal(FX.overlayFor(job, 2), null, 'a later draft: its titles are not this reel\'s');
  assert.equal(FX.overlayFor(job, 3), null, 'no build kept for that reel');
});

nodeTest('a flickering title counts too: two blinks from its first blink, so a title and a presenter flicker in one second are refused (Titus 12-11)', t => {
  const R = createRequire(import.meta.url)('../kit/rules.cjs');
  assert.deepEqual(R.TITLE_BLINKS, [9, 11], 'the title hides on frames 9 and 11 of its first half second at 24 a second: two blinks');
  const overlay = readFileSync(join(ROOT, 'kit', 'overlay.html'), 'utf8'), drawn = [...overlay.matchAll(/c\.flick&&dt<\.55\)\{const fr=Math\.floor\(dt\*24\);if\((\[[\d,]+\])\.includes\(fr\)\)return\}/g)].map(m => JSON.parse(m[1]));
  assert.deepEqual(drawn, [R.TITLE_BLINKS, R.TITLE_BLINKS], 'the overlay draws the blinks the rule counts (titleSolo and title)');
  const job = mkdtempSync(join(tmpdir(), 'title-flicker-flash-')); t.after(() => rmSync(job, { recursive: true, force: true }));
  const build = join(job, 'build'); mkdirSync(build, { recursive: true });
  writeFileSync(join(build, 'cut.json'), JSON.stringify({ segs: [{ file: 'a.mp4', in: 0, out: 9 }] }));
  writeFileSync(join(build, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ flips: [{ start: 1, end: 2.5, mode: R.TITLE_MODE, text: 'If you run a', flicker: true }, { start: 5, end: 6, mode: R.TITLE_MODE, text: 'middle' }, { start: 8, end: 8.9, mode: R.TITLE_MODE, text: 'the end' }] }) + ';\n');
  const at = start => ({ effects: [{ id: 'presenter-flicker', start, end: start + 0.2 }] });
  assert.deepEqual(FX.flashes(job, at(1.5)).filter(x => /title/.test(x.what)).map(x => [x.at, x.n]), [[1.38, 2], [8.38, 2]], 'the first and the last title (it flickers by default), each at its first blink (start + 9/24 s), two blinks; the middle one never');
  assert.throws(() => FX.write(job, at(1.5)), /5 flashes within one second \(the title "If you run a" flicker at 1\.38s \(2\), presenter-flicker at 1\.5s \(3\)\)/);
  assert.equal(FX.tooManyFlashes(job, at(2.5)), null, 'more than a second after the first blink: two and two');
  // the count reads the renderer's own decision (look.words.titles from the full captions.js): a reference-look draft turns the job's flicker
  // off (titleFlicker: false), so nothing flickers and nothing counts; a job that turns it on counts its first and last title (Titus, PR 213 F1)
  const caps = o => writeFileSync(join(build, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ ...o, flips: [{ start: 1, end: 2.5, mode: R.TITLE_MODE, text: 'If you run a' }, { start: 5, end: 6, mode: R.TITLE_MODE, text: 'the end' }] }) + ';\n');
  caps({ titleFlicker: false }); assert.deepEqual(FX.flashes(job, at(1.5)).filter(x => /title/.test(x.what)), [], 'a reference look: no flicker drawn, none counted');
  assert.equal(FX.tooManyFlashes(job, at(1.5)), null);
  caps({ authoredPlan: true, titleFlicker: true }); assert.deepEqual(FX.flashes(job, at(1.5)).filter(x => /title/.test(x.what)).map(x => x.at), [1.38, 5.38], 'turned on for the job: both counted');
});

nodeTest('placed more than once, the flicker plays at every placement, and it is never a row of the panel (Pheme 12-11: take 1 had three, only the last drew)', { skip: (!PY && 'no Python with numpy, OpenCV and Pillow') || (!FF && 'no ffmpeg') }, t => {
  const dir = mkdtempSync(join(tmpdir(), 'presenter-flicker-3-')); t.after(() => rmSync(dir, { recursive: true, force: true }));
  const starts = [0.5, 1.75, 3];
  writeFileSync(join(dir, 'plan.json'), JSON.stringify({ effects: starts.map(start => ({ id: 'presenter-flicker', start, end: start + 0.2 })), panel: { title: 'IN THIS VIDEO' } }));
  spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=black:s=64x64:r=24', '-frames:v', '90', '-pix_fmt', 'yuv420p', join(dir, 'src.mp4')]);
  const py = `
import os, sys, json, numpy as np, cv2
W, H = 1080, 1920
work = sys.argv[1]
m = np.zeros((H // 4, W // 4), np.uint8); m[120:400, 80:190] = 255
np.save(os.path.join(work, 'masks.npy'), np.repeat(m[None], 90, 0)); np.save(os.path.join(work, 'faces.npy'), np.zeros((90, 4), np.float32))
cv2.imwrite(os.path.join(work, 'plate.png'), np.full((H, W, 3), (90, 160, 40), np.uint8))
os.environ.update(SPOKEN_FX_WORK=work, SPOKEN_FX_SRC=os.path.join(work, 'src.mp4'), SPOKEN_FX_PLAN=os.path.join(work, 'plan.json'))
sys.path.insert(0, ${JSON.stringify(join(ROOT, 'kit', 'spoken_fx'))}); import effects as E
fr = np.full((H, W, 3), 128, np.uint8); fr[480:1600, 320:760] = (200, 60, 30)
out = []
for s in ${JSON.stringify(starts)}:
    i0 = int(round(s * E.FPS)); out.append([E.frame(fr.copy(), i)[1000, 540].tolist() for i in range(i0, i0 + 5)])
print(json.dumps({'runs': out, 'rows': E.ORDER}))`;
  writeFileSync(join(dir, 'draw.py'), py);
  const r = spawnSync(PY, [join(dir, 'draw.py'), dir], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr.slice(-800));
  const got = JSON.parse(r.stdout.trim().split('\n').pop()), person = [200, 60, 30], plate = [40, 160, 90], negative = person.map(v => 255 - v);
  got.runs.forEach((run, k) => assert.deepEqual(run, [plate, negative, plate, negative, person], `the placement at ${starts[k]} s: gone, negative, gone, negative, back`));
  assert.deepEqual(got.rows, [], 'the panel lists the effects whose names are said; the flicker is placed, never said');
});

nodeTest('three flashes a second at most across every effect: the flicker (two), a white or black dip cut, a flash scene (Titus 12-11: the ads are public)', t => {
  const job = mkdtempSync(join(tmpdir(), 'presenter-flicker-job-')); t.after(() => rmSync(job, { recursive: true, force: true }));
  const build = join(job, 'build'); mkdirSync(build, { recursive: true });
  // a draft of two shots, the second cut in with a white flash at 2.5 s, and a camera-flash scene made from a reference at 2.1 s
  writeFileSync(join(build, 'cut.json'), JSON.stringify({ segs: [{ file: 'a.mp4', in: 0, out: 2.5 }, { file: 'a.mp4', in: 2.5, out: 9, transition: 'flash' }] }));
  writeFileSync(join(build, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ flips: [{ start: 2.1, end: 2.5, mode: 39, scene: 'ref-camera-flash-white-3b71ac', text: '' }] }) + ';\n');
  const flicker = start => ({ effects: [{ id: 'presenter-flicker', start, end: start + 0.2 }] });
  assert.throws(() => FX.write(job, flicker(2)), /5 flashes within one second \(presenter-flicker at 2s \(3\), the ref-camera-flash-white-3b71ac scene at 2\.1s, a flash cut at 2\.5s\): three at most, the photosensitivity limit \(WCAG 2\.3\.1\)/);
  assert.ok(!existsSync(FX.fileOf(job)), 'nothing was saved');
  assert.deepEqual(FX.flashes(job, flicker(2)).map(x => [x.at, x.n]), [[2, 3], [2.1, 1], [2.5, 1]], 'the flicker counts three (five changes: gone, negative, gone, negative, back), the scene and the cut one each');
  assert.equal(FX.tooManyFlashes(job, flicker(4)), null, 'a second or more away: the scene and the cut are two in their second, the flicker three in its own');
  FX.write(job, flicker(4)); assert.ok(existsSync(FX.fileOf(job)), 'saved');
  // the draft changes after the plan was saved: a dip to black at 4.3 s and the flash scene at 4.5 s, in the flicker's second
  writeFileSync(join(build, 'cut.json'), JSON.stringify({ segs: [{ file: 'a.mp4', in: 0, out: 4.3 }, { file: 'a.mp4', in: 4.3, out: 9, transition: 'dip-black' }] }));
  writeFileSync(join(build, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ flips: [{ start: 4.5, end: 4.9, mode: 39, scene: 'ref-camera-flash-white-3b71ac', text: '' }] }) + ';\n');
  assert.match(FX.tooManyFlashes(job, FX.read(job)), /^5 flashes within one second \(presenter-flicker at 4s \(3\), a dip-black cut at 4\.3s, the ref-camera-flash-white-3b71ac scene at 4\.5s\)/, 'counted again before the effects are drawn (kit/spoken-fx.cjs --name)');
});

// Will 12-11 20:25 PT (Inbox card pheme-take1-smear): negative only. mode: 'negative' on a placement flickers negative, normal, negative,
// normal: no clean plate, so a take without an empty-room clip (or with an end card in its plate frames) never shows a smear. Still 2 flashes.
nodeTest('mode negative: the plan takes it on the flicker only', () => {
  const v = FX.validate({ effects: [{ id: 'presenter-flicker', start: 2, end: 2.2, mode: 'negative' }] });
  assert.equal(v.errs.join(' | '), ''); assert.equal(v.plan.effects[0].mode, 'negative', 'kept in the saved plan');
  assert.match(errs([{ id: 'presenter-flicker', start: 2, end: 2.2, mode: 'blink' }]), /presenter-flicker.*mode is "negative" or left out/);
  const other = FX.catalog().effects.find(e => e.id !== 'presenter-flicker').id;
  assert.match(errs([{ id: other, start: 2, end: 3, mode: 'negative' }]), /unknown key "mode"/);
});

nodeTest('mode negative: negative, the person, negative, the person, never the plate; the default placement beside it unchanged', { skip: (!PY && 'no Python with numpy, OpenCV and Pillow') || (!FF && 'no ffmpeg') }, t => {
  const dir = mkdtempSync(join(tmpdir(), 'presenter-flicker-neg-')); t.after(() => rmSync(dir, { recursive: true, force: true }));
  const starts = [0.5, 2];
  writeFileSync(join(dir, 'plan.json'), JSON.stringify({ effects: [{ id: 'presenter-flicker', start: 0.5, end: 0.7 }, { id: 'presenter-flicker', start: 2, end: 2.2, mode: 'negative' }] }));
  spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=black:s=64x64:r=24', '-frames:v', '80', '-pix_fmt', 'yuv420p', join(dir, 'src.mp4')]);
  const py = `
import os, sys, json, numpy as np, cv2
W, H = 1080, 1920
work = sys.argv[1]
m = np.zeros((H // 4, W // 4), np.uint8); m[120:400, 80:190] = 255
np.save(os.path.join(work, 'masks.npy'), np.repeat(m[None], 80, 0)); np.save(os.path.join(work, 'faces.npy'), np.zeros((80, 4), np.float32))
cv2.imwrite(os.path.join(work, 'plate.png'), np.full((H, W, 3), (90, 160, 40), np.uint8))
os.environ.update(SPOKEN_FX_WORK=work, SPOKEN_FX_SRC=os.path.join(work, 'src.mp4'), SPOKEN_FX_PLAN=os.path.join(work, 'plan.json'))
sys.path.insert(0, ${JSON.stringify(join(ROOT, 'kit', 'spoken_fx'))}); import effects as E
fr = np.full((H, W, 3), 128, np.uint8); fr[480:1600, 320:760] = (200, 60, 30)
out = []
for s in ${JSON.stringify(starts)}:
    i0 = int(round(s * E.FPS)); out.append([[E.frame(fr.copy(), i)[p].tolist() for p in ((1000, 540), (100, 900))] for i in range(i0, i0 + 5)])
print(json.dumps(out))`;
  writeFileSync(join(dir, 'draw.py'), py);
  const r = spawnSync(PY, [join(dir, 'draw.py'), dir], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr.slice(-800));
  const [def, neg] = JSON.parse(r.stdout.trim().split('\n').pop()), person = [200, 60, 30], plate = [40, 160, 90], negative = person.map(v => 255 - v), grey = [128, 128, 128];
  assert.deepEqual(def.map(([a]) => a), [plate, negative, plate, negative, person], 'the default: gone, negative, gone, negative, back');
  assert.deepEqual(neg.map(([a]) => a), [negative, person, negative, person, person], 'negative only: negative, the person, negative, the person, back');
  assert.ok([...def, ...neg].every(([, b]) => b.join() === grey.join()), 'the room never changes');
});

nodeTest('mode negative counts two flashes in the same one-second sum as titles, scenes and cuts (Titus, PR 228 review)', t => {
  const job = mkdtempSync(join(tmpdir(), 'presenter-flicker-neg-cap-')); t.after(() => rmSync(job, { recursive: true, force: true }));
  const build = join(job, 'build'); mkdirSync(build, { recursive: true });
  writeFileSync(join(build, 'cut.json'), JSON.stringify({ segs: [{ file: 'a.mp4', in: 0, out: 2.5 }, { file: 'a.mp4', in: 2.5, out: 9, transition: 'flash' }] }));
  writeFileSync(join(build, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ flips: [{ start: 2.1, end: 2.5, mode: 39, scene: 'ref-camera-flash-white-3b71ac', text: '' }] }) + ';\n');
  const neg = start => ({ effects: [{ id: 'presenter-flicker', start, end: start + 0.2, mode: 'negative' }] });
  // negative, the person, negative, the person: four opposing changes, two flashes, the same count as the default
  assert.deepEqual(FX.flashes(job, neg(2)).map(x => [x.at, x.n]), [[2, 2], [2.1, 1], [2.5, 1]]);
  assert.throws(() => FX.write(job, neg(2)), /4 flashes within one second/);
  assert.equal(FX.tooManyFlashes(job, neg(4)), null);
});

// one count for every flicker (Titus 12-11 20:40, row a86611fc): a flash is a pair of opposing changes (WCAG 2.3.1), so ceil(changes / 2), from
// the frames each one draws. The default presenter flicker is five changes (3), negative only four (2), a title's two blinks four (2)
nodeTest('one flash count: ceil(opposing changes / 2), from the frames effects.py draws', () => {
  assert.deepEqual([['a', 'b', 'a'], ['a', 'b', 'a', 'b', 'a'], ['a', 'b', 'c', 'b', 'c', 'a'], ['a', 'a', 'b']].map(FX.flashesOf), [1, 2, 3, 1]);
  const py = readFileSync(join(ROOT, 'kit', 'spoken_fx', 'effects.py'), 'utf8'), tuple = name => JSON.parse('[' + py.match(new RegExp(name + "=\\(([^)]*)\\)"))[1].replace(/'/g, '"') + ']');
  assert.deepEqual(FX.FLICK_SEQ.gone.slice(1, -1), tuple('FLICK'), 'the default as effects.py draws it, between the person and the person');
  assert.deepEqual(FX.FLICK_SEQ.negative.slice(1, -1).map(s => s === 'person' ? 'normal' : s), tuple('FLICK_NEG'), 'negative only as effects.py draws it');
  const n = mode => FX.flashes(mkdtempSync(join(tmpdir(), 'flash-count-')), { effects: [{ id: 'presenter-flicker', start: 2, end: 2.2, ...(mode ? { mode } : {}) }] })[0].n;
  assert.deepEqual([n(), n('negative')], [3, 2]);
});

// a B-roll insert placed "flicker" (kit/broll-places.cjs) strobes in: clip, the picture under it, clip, under, clip, then holds. Five
// opposing changes, three flashes, in the same one-second sum (Titus, PR 231 review: it was never counted). The states are read from the
// enable kit/assemble.cjs draws it with (BP.flickerOn), frame by frame, so the count follows the drawing
nodeTest('a flickering B-roll counts three flashes, read from the enable that draws it', t => {
  const BP = createRequire(import.meta.url)('../kit/broll-places.cjs');
  // the enable as ffmpeg reads it, evaluated with ffmpeg's between, lt, mod and floor, a frame before the clip to two after its strobe
  const expr = BP.flickerOn(2, "'between(t,2,3)'").slice(1, -1), at = Function('between', 'lt', 'mod', 'floor', 't', 'return ' + expr);
  const drawn = [-1, 0, 1, 2, 3, 4, 5, 6].map(f => at((x, a, b) => +(x >= a && x <= b), (a, b) => +(a < b), (a, b) => ((a % b) + b) % b, Math.floor, 2 + f / 24) ? 'clip' : 'under');
  assert.deepEqual(FX.BROLL_SEQ, drawn.slice(0, FX.BROLL_SEQ.length), 'the counted states are the drawn frames: ' + drawn.join(' '));
  assert.equal(FX.flashesOf(FX.BROLL_SEQ), 3);
  // every start on the 24 fps grid (inserts are snapped to it, kit/insert-gaps.cjs) to 600 s, in the window kit/assemble.cjs draws it in: five
  // changes each, never a sixth frame (Titus, PR 232: start and threshold both rounded to 5 places let one in at 23% of starts)
  const IG = createRequire(import.meta.url)('../kit/insert-gaps.cjs'), changes = {};
  for (let n = 0; n <= 14400; n++) { const e = BP.flickerOn(n / 24, IG.enableWindow(n / 24, 1)).replace(/^enable='|'$/g, ''), f = Function('between', 'lt', 'mod', 'floor', 't', 'return ' + e);
    let prev = null, c = 0; for (let k = n - 1; k <= n + 10; k++) { const s = f((x, a, b) => +(x >= a && x <= b), (a, b) => +(a < b), (a, b) => ((a % b) + b) % b, Math.floor, k / 24) ? 1 : 0; if (prev !== null && s !== prev) c++; prev = s; }
    changes[c] = (changes[c] || 0) + 1; }
  assert.deepEqual(changes, { 5: 14401 }, 'opposing changes drawn, by count of starts');
  const job = mkdtempSync(join(tmpdir(), 'broll-flicker-')); t.after(() => rmSync(job, { recursive: true, force: true }));
  const build = join(job, 'build'); mkdirSync(build, { recursive: true });
  writeFileSync(join(build, 'cut.json'), JSON.stringify({ segs: [{ file: 'a.mp4', in: 0, out: 9 }], inserts: [{ file: 'b.mp4', at: 2.4, dur: 1, place: 'flicker' }] }));
  writeFileSync(join(build, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ flips: [] }) + ';\n');
  const neg = start => ({ effects: [{ id: 'presenter-flicker', start, end: start + 0.2, mode: 'negative' }] });
  assert.deepEqual(FX.flashes(job, neg(6)).map(x => [x.at, x.n]), [[2.4, 3], [6, 2]], 'the B-roll flicker at its start, three');
  assert.throws(() => FX.write(job, neg(2)), /5 flashes within one second \(presenter-flicker at 2s \(2\), a flickering B-roll at 2\.4s \(3\)\)/);
  assert.equal(FX.tooManyFlashes(job, { effects: [] }), null, 'a lone B-roll flicker is three: it passes');
  assert.match(FX.tooManyFlashes(job, neg(1.41)) || '', /^5 flashes/, '0.99 s before it: the same second');
  assert.equal(FX.tooManyFlashes(job, neg(1.4)), null, '1.00 s before it: a second of its own');
});

// the backdrop word's flicker (Titus, PR 231 review, row 439d06a1): kit/spoken-fx.cjs BACKDROP_SEQ is what it counts, so it is read here from
// what effects/fx_runner.py backdrop_letters draws on frames j = 0, 1, 2 ... after the word has risen: the frames it skips are gone, the ones
// it inverts negative, the rest shown. Either side changed alone turns this red
nodeTest('the backdrop word counts the states fx_runner.py draws', () => {
  const py = readFileSync(join(ROOT, 'effects', 'fx_runner.py'), 'utf8'), set = re => JSON.parse('[' + (py.match(re) || [, ''])[1].replace(/,\s*$/, '') + ']');
  const gone = set(/if j in \(([^)]*)\): return\s+# gone/), neg = set(/neg = j in \(([^)]*)\)/);
  assert.ok(gone.length && neg.length, 'fx_runner.py backdrop_letters still has its gone and negative frames');
  const drawn = ['shown', ...Array.from({ length: Math.max(...gone, ...neg) + 2 }, (_, j) => gone.includes(j) ? 'gone' : neg.includes(j) ? 'negative' : 'shown')];
  assert.deepEqual(FX.BACKDROP_SEQ, drawn, 'the counted states are the drawn frames: ' + drawn.join(' '));
  assert.equal(FX.flashesOf(FX.BACKDROP_SEQ), 3);
});

// Pheme 12-12 23:39 PT, take 2 v6: adding one presenter flicker changed the whole look. Studio turned off the opening fade and the vignette
// (kit/reel.cjs --no-open-glitch --no-vignette) for any spoken effect, though only a reel that opens on its own intro title, or lists the
// effects it names, needs that. A placed flicker is never said and never a row of the panel: the look stays as signed (v1 to v5)
nodeTest('a lone placed flicker keeps the opening fade and the vignette; an intro title or a said effect turns them off', () => {
  const said = FX.catalog().effects.find(e => e.said !== false).id, flick = { id: 'presenter-flicker', start: 2, end: 2.2 };
  assert.equal(FX.opensOwnIntro({ effects: [flick] }), false, 'a placed flicker alone');
  assert.equal(FX.opensOwnIntro({ effects: [flick, { ...flick, start: 4, end: 4.2, mode: 'negative' }], panel: { title: 'IN THIS VIDEO' } }), false, 'a panel with no said effect has no rows');
  assert.equal(FX.opensOwnIntro({ effects: [flick, { id: said, start: 5, end: 6 }] }), true, 'a said effect: the effects reel');
  assert.equal(FX.opensOwnIntro({ effects: [], intro: { text: 'Five tools' } }), true, 'an intro title');
  assert.equal(FX.opensOwnIntro({}), false); assert.equal(FX.opensOwnIntro(null), false);
  const server = readFileSync(join(ROOT, 'kit', 'studio', 'server.mjs'), 'utf8');
  assert.match(server, /if \(SPFX\.opensOwnIntro\(JSON\.parse\(readFileSync\(join\(ROOT, 'jobs', s\.job, 'spoken-fx\.json'\), 'utf8'\)\)\)\) args\.push\('--no-open-glitch', '--no-vignette'\)/, 'the render step asks it');
  assert.doesNotMatch(server, /\(sp\.effects \|\| \[\]\)\.length \|\| sp\.intro\) args\.push\('--no-open-glitch'/, 'never for any effect at all');
});

// Pheme 12-12 23:30 PT, take 2 v6: a flicker placed at 21.18 s drew one negative of two. A frame draws only from the start on (S <= t), and
// fx21 counted its four from round(start * fps): frame 508 (21.167 s) is that round but before the start, so the first of the four was lost
nodeTest('a start between two frames: all four from the first frame at or after it, in both modes', { skip: (!PY && 'no Python with numpy, OpenCV and Pillow') || (!FF && 'no ffmpeg') }, t => {
  const dir = mkdtempSync(join(tmpdir(), 'presenter-flicker-off-')); t.after(() => rmSync(dir, { recursive: true, force: true }));
  const starts = [0.51, 2.01]; // 12.24 and 48.24 frames at 24 a second: frames 12 and 48 are before the start, 13 and 49 the first drawn
  writeFileSync(join(dir, 'plan.json'), JSON.stringify({ effects: [{ id: 'presenter-flicker', start: 0.51, end: 0.71 }, { id: 'presenter-flicker', start: 2.01, end: 2.21, mode: 'negative' }] }));
  spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=black:s=64x64:r=24', '-frames:v', '80', '-pix_fmt', 'yuv420p', join(dir, 'src.mp4')]);
  const py = `
import os, sys, json, math, numpy as np, cv2
W, H = 1080, 1920
work = sys.argv[1]
m = np.zeros((H // 4, W // 4), np.uint8); m[120:400, 80:190] = 255
np.save(os.path.join(work, 'masks.npy'), np.repeat(m[None], 80, 0)); np.save(os.path.join(work, 'faces.npy'), np.zeros((80, 4), np.float32))
cv2.imwrite(os.path.join(work, 'plate.png'), np.full((H, W, 3), (90, 160, 40), np.uint8))
os.environ.update(SPOKEN_FX_WORK=work, SPOKEN_FX_SRC=os.path.join(work, 'src.mp4'), SPOKEN_FX_PLAN=os.path.join(work, 'plan.json'))
sys.path.insert(0, ${JSON.stringify(join(ROOT, 'kit', 'spoken_fx'))}); import effects as E
fr = np.full((H, W, 3), 128, np.uint8); fr[480:1600, 320:760] = (200, 60, 30)
out = []
for s in ${JSON.stringify(starts)}:
    i0 = math.floor(s * E.FPS); out.append([E.frame(fr.copy(), i)[1000, 540].tolist() for i in range(i0, i0 + 6)])
print(json.dumps(out))`;
  writeFileSync(join(dir, 'draw.py'), py);
  const r = spawnSync(PY, [join(dir, 'draw.py'), dir], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr.slice(-800));
  const [def, neg] = JSON.parse(r.stdout.trim().split('\n').pop()), person = [200, 60, 30], plate = [40, 160, 90], negative = person.map(v => 255 - v);
  assert.deepEqual(def, [person, plate, negative, plate, negative, person], 'the default at 0.51 s: the frame before the start untouched, then gone, negative, gone, negative, back');
  assert.deepEqual(neg, [person, negative, person, negative, person, person], 'negative only at 2.01 s: both negatives drawn');
});
