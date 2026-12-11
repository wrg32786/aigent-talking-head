// The presenter flicker (spoken effect presenter-flicker; kit/spoken-fx.json, kit/spoken_fx/effects.py fx21, checked in kit/spoken-fx.cjs):
// for four frames from its start the person is gone (the clean plate where they were), in negative, gone, in negative, then back, and the
// room never changes. Will 12-11 (board row f8be8357; Studio reference 11, kalylsfilms, 22.18 to 22.34 s), ported from Pheme's shutter.py
// (12-04: a negative inside the person mask) and the 11-25 Studio ad's flick (Will 11-26: the flicker stays in the presenter).
// The plan check needs nothing; the drawing needs Python with numpy, OpenCV and Pillow (the effects venv, or the CI smoke job's), and is
// skipped without one.
// Run: node --test tests/presenter-flicker.test.mjs
import nodeTest from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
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
