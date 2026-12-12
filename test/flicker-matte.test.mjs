// kit/spoken_fx/matte_src.py: the presenter effects (prep.py) take the job's own cutout (kit/mask.py, video or best on the
// cloud GPU) for the frames of the plan's windows where reel frame k is base frame k, and keep the selfie matte elsewhere:
// inside a drawn transition (gl or xfade), where the reel does not show the base picture, when a segment has "speed", when
// the frame counts differ, without the cloud.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), FX = join(ROOT, 'kit', 'spoken_fx');
const PY = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const hasCv = spawnSync(PY, ['-c', 'import numpy, cv2'], { stdio: 'ignore' }).status === 0;
const hasFfmpeg = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0;
const py = (code, env = {}) => { const r = spawnSync(PY, ['-c', `import sys, json; sys.path.insert(0, ${JSON.stringify(FX)})\nimport matte_src as M\n${code}`], { encoding: 'utf8', env: { ...process.env, ...env } });
  assert.equal(r.status, 0, r.stderr); return JSON.parse(r.stdout.trim().split('\n').pop()); };

test('which frames the cutout stands in for: named frames in the windows, never inside a drawn seam; speed or a count mismatch keeps the selfie', { skip: !hasCv && 'needs a Python with numpy and OpenCV' }, () => {
  const plan = { effects: [{ id: 'a', start: 1, end: 1.5 }, { id: 'b', start: 1.4, end: 2 }, { id: 'c', start: 3, end: 3.2 }] };
  const ids = Array.from({ length: 96 }, (_, k) => (k >= 40 && k < 46 ? null : ['shot', k]));   // frames 40-45: inside a gl seam
  const [wins, take, speed, counts] = py(`
plan, ids, cut = json.loads(${JSON.stringify(JSON.stringify(plan))}), json.loads(${JSON.stringify(JSON.stringify(ids))}), {"segs": [{"file": "a.mp4"}, {"file": "b.mp4", "transition": "gl:CrossWarp"}]}
w = M.windows(plan, 96)
print(json.dumps([w, M.frames_to_take(cut, ids, 96, 96, w), M.frames_to_take({"segs": [{"speed": 0.5}]}, ids, 96, 96, w), M.frames_to_take(cut, ids, 96, 97, w)]))`);
  assert.deepEqual(wins, [[24, 49], [72, 77]], 'overlapping effects are one window');
  assert.equal(take[1], null);
  assert.ok(!take[0].some(k => k >= 40 && k < 46), 'no frame inside the seam');
  assert.equal(take[0].length, (49 - 24 + 1) - 6 + 6);
  assert.deepEqual(speed[0], []); assert.match(speed[1], /speed/);
  assert.deepEqual(counts[0], []); assert.match(counts[1], /97/);
});

test('the same picture under a caption box is the same; another picture is not', { skip: !hasCv && 'needs a Python with numpy and OpenCV' }, () => {
  const [captioned, other] = py(`
import numpy as np, cv2
rng = np.random.default_rng(1)
base = cv2.resize(rng.integers(0, 255, (48, 27, 3), dtype=np.uint8), (1080, 1920), interpolation=cv2.INTER_CUBIC)
reel = base.copy(); cv2.rectangle(reel, (80, 1300), (1000, 1520), (255, 255, 255), -1); cv2.putText(reel, "CAPTION", (120, 1450), cv2.FONT_HERSHEY_SIMPLEX, 4, (0, 0, 0), 12)
cv2.putText(reel, "TITLE", (100, 500), cv2.FONT_HERSHEY_SIMPLEX, 5, (40, 200, 255), 20)
print(json.dumps([M.same_picture(base, reel), M.same_picture(base, cv2.flip(base, 1))]))`);
  assert.equal(captioned, true, 'a caption box and a title over part of it still match');
  assert.equal(other, false, 'a different picture does not');
});

test('without the cloud, or with a cutout quality the cloud does not make, nothing is taken and it says why', { skip: !(hasCv && hasFfmpeg) && 'needs Python, OpenCV and ffmpeg' }, () => {
  const build = mkdtempSync(join(tmpdir(), 'fx-matte-'));
  for (const [mm, env, want] of [['video', { STUDIO_CLOUD: '' }, /no cloud GPU/], ['fast', { STUDIO_CLOUD: 'modal' }, /not video or best/]]) {
    writeFileSync(join(build, 'cut.json'), JSON.stringify({ maskModel: mm, segs: [{ file: 'a.mp4', in: 0, out: 1 }] }));
    const [n, notes] = py(`got, notes = M.take("reel.mp4", ${JSON.stringify(build)}, {"effects": [{"start": 0, "end": 0.5}]}, 540, 960)\nprint(json.dumps([len(got), notes]))`, env);
    assert.equal(n, 0); assert.match(notes.join(' '), want);
  }
  assert.match(readFileSync(join(FX, 'run.py'), 'utf8'), /'mask\.v2'/, 'masks made before this are made again');
  assert.match(readFileSync(join(FX, 'prep.py'), 'utf8'), /matte_src\.take\(SRC,B,/);
});
