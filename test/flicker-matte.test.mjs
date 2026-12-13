// kit/spoken_fx/matte_src.py: the presenter effects (prep.py) take the job's own cutout (kit/mask.py, video or best on the
// cloud GPU) for the frames of the plan's windows where reel frame k is base frame k, and keep the selfie matte elsewhere:
// inside a drawn transition (gl or xfade), just after a shake hit, on any frame whose picture or person does not match the
// base (with a frame each side), when the base is older than the cut, when a segment is retimed, without the cloud.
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
const ff = (...x) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...x]);

test('which frames: named ones in the windows; none inside a drawn seam or just after a hit; a retimed segment or a count mismatch takes none', { skip: !hasCv && 'needs a Python with numpy and OpenCV' }, () => {
  const plan = { effects: [{ id: 'a', start: 1, end: 1.5 }, { id: 'b', start: 1.4, end: 2 }, { id: 'c', start: 3, end: 3.2 }] };
  const ids = Array.from({ length: 96 }, (_, k) => (k >= 40 && k < 46 ? null : ['shot', k]));   // frames 40-45: inside a gl seam
  const [wins, take, hit, speed, retimed, counts] = py(`
plan, ids = json.loads(${JSON.stringify(JSON.stringify(plan))}), json.loads(${JSON.stringify(JSON.stringify(ids))})
cut = {"segs": [{"file": "a.mp4"}, {"file": "b.mp4", "transition": "gl:CrossWarp"}]}
w = M.windows(plan, 96)
print(json.dumps([w, M.frames_to_take(cut, ids, 96, 96, w), M.frames_to_take(cut, ids, 96, 96, w, [[1.25, 14]]),
  M.frames_to_take({"segs": [{"speed": 0.5}]}, ids, 96, 96, w), M.frames_to_take({"segs": [{"retimed": {"speed": 0.5}}]}, ids, 96, 96, w), M.frames_to_take(cut, ids, 96, 97, w)]))`);
  assert.deepEqual(wins, [[24, 49], [72, 77]], 'overlapping effects are one window');
  assert.equal(take[1], null);
  assert.ok(!take[0].some(k => k >= 40 && k < 46), 'no frame inside the seam');
  assert.equal(take[0].length, 26);
  assert.ok(!hit[0].some(k => k >= 30 && k <= 39) && hit[0].includes(29), 'the 0.4 s after a hit at 1.25 s (frames 30-39) keep the selfie');
  for (const r of [speed, retimed]) { assert.deepEqual(r[0], []); assert.match(r[1], /retimed/); }
  assert.deepEqual(counts[0], []); assert.match(counts[1], /97/);
});

test('the same picture under a caption box is the same; another picture is not; a person off by a frame is not', { skip: !hasCv && 'needs a Python with numpy and OpenCV' }, () => {
  const [captioned, other, shifted, sameWithPerson] = py(`
import numpy as np, cv2
rng = np.random.default_rng(1)
room = cv2.resize(rng.integers(0, 255, (48, 27, 3), dtype=np.uint8), (1080, 1920), interpolation=cv2.INTER_CUBIC)
PERSON = cv2.resize(np.random.default_rng(2).integers(0, 255, (40, 20, 3), dtype=np.uint8), (400, 800), interpolation=cv2.INTER_NEAREST)
base = room.copy(); base[300:1100, 340:740] = PERSON
reel = base.copy(); cv2.rectangle(reel, (80, 1300), (1000, 1520), (255, 255, 255), -1); cv2.putText(reel, "TITLE", (100, 200), cv2.FONT_HERSHEY_SIMPLEX, 5, (40, 200, 255), 20)
moved = room.copy(); moved[300:1100, 352:752] = PERSON   # the next frame: the person 12 px on
matte = np.zeros((1920, 1080), np.uint8); matte[300:1100, 340:740] = 255
print(json.dumps([M.same_picture(base, reel), M.same_picture(base, cv2.flip(base, 1)), M.same_picture(base, moved, matte), M.same_picture(base, reel, matte)]))`);
  assert.equal(captioned, true, 'a caption box and a title over part of it still match');
  assert.equal(other, false, 'a different picture does not');
  assert.equal(shifted, false, 'the person a frame on, on a still room, does not');
  assert.equal(sameWithPerson, true, 'the same frame with the person checked still matches');
});

test('every frame is checked: a cutaway in the middle of a window keeps the selfie on it and one frame each side', { skip: !(hasCv && hasFfmpeg) && 'needs Python, OpenCV and ffmpeg' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'fx-check-')), base = join(dir, 'base.mp4'), reel = join(dir, 'reel.mp4'), person = join(dir, 'person.mkv');
  ff('-f', 'lavfi', '-i', 'testsrc2=s=270x480:r=24:d=1', '-c:v', 'libx264', '-crf', '12', '-pix_fmt', 'yuv420p', base);
  ff('-i', base, '-vf', "drawbox=x=0:y=0:w=270:h=480:color=purple:t=fill:enable='between(n,10,12)'", '-c:v', 'libx264', '-crf', '12', '-pix_fmt', 'yuv420p', reel);   // a cutaway, frames 10-12
  ff('-f', 'lavfi', '-i', 'color=c=black:s=270x480:r=24:d=1,drawbox=x=60:y=80:w=150:h=250:color=white:t=fill', '-pix_fmt', 'gray', '-c:v', 'ffv1', person);
  const [kept, notes] = py(`got, notes = M.check(${JSON.stringify(reel)}, ${JSON.stringify(base)}, ${JSON.stringify(person)}, set(range(4, 20)), 540, 960)\nprint(json.dumps([sorted(got), notes]))`);
  assert.deepEqual(kept, [4, 5, 6, 7, 8, 14, 15, 16, 17, 18, 19], 'frames 9-13 keep the selfie');
  assert.match(notes.join(' '), /3 frames .*first at 0\.42 s/);
});

test('without the cloud, with another quality or with a base older than the cut, nothing is taken and it says why', { skip: !(hasCv && hasFfmpeg) && 'needs Python, OpenCV and ffmpeg' }, () => {
  const build = mkdtempSync(join(tmpdir(), 'fx-matte-'));
  ff('-f', 'lavfi', '-i', 'color=c=gray:s=108x192:r=24:d=1', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', join(build, 'base.mp4'));
  const run = (cut, sig, env) => { writeFileSync(join(build, 'cut.json'), JSON.stringify(cut)); writeFileSync(join(build, 'base.sig'), sig);
    return py(`got, notes = M.take("reel.mp4", ${JSON.stringify(build)}, {"effects": [{"start": 0, "end": 0.5}]}, 540, 960)\nprint(json.dumps([len(got), notes]))`, env); };
  const cut = { maskModel: 'video', segs: [{ file: 'base.mp4', in: 0, out: 1 }] };
  const sig = execFileSync(process.execPath, ['-e', `const PL=require(${JSON.stringify(join(ROOT, 'kit', 'placing.cjs'))});process.stdout.write(PL.pictureSig(${JSON.stringify(cut)},${JSON.stringify(build)}))`], { encoding: 'utf8' });
  for (const [c, s, env, want] of [[cut, sig, { STUDIO_CLOUD: '' }, /no cloud GPU/], [{ ...cut, maskModel: 'fast' }, sig, { STUDIO_CLOUD: 'modal' }, /not video or best/],
    [cut, 'an older cut', { STUDIO_CLOUD: '' }, /older cut/], [{ ...cut, segs: [{ ...cut.segs[0], speed: 0.5 }] }, sig, { STUDIO_CLOUD: 'modal' }, /retimed/]]) {
    const [n, notes] = run(c, s, env);
    assert.equal(n, 0); assert.match(notes.join(' '), want);
  }
  assert.match(readFileSync(join(FX, 'run.py'), 'utf8'), /'mask\.v2'/, 'masks made before this are made again');
  assert.match(readFileSync(join(FX, 'prep.py'), 'utf8'), /matte_src\.take\(SRC,B,/);
  assert.match(readFileSync(join(ROOT, 'kit', 'mask.py'), 'utf8'), /if os\.environ\.get\("MASK_KEEP_DONE"\) != "1": stretch\.cleanup\(\)/, 'the title windows\' stretches stay');
});

// Pheme 12-13 00:58 PT, take 2 v6: with the cloud on and Studio's quality Normal (no maskModel), model_of gave "" and take() kept the selfie
// matte (a wide white halo), though kit/mask.py's own default on the cloud GPU is best. The cloud is stubbed here: nothing reaches Modal
test('nothing named: best on the cloud GPU, none without it; a named quality always wins', { skip: !hasCv && 'needs a Python with numpy and OpenCV' }, () => {
  const build = mkdtempSync(join(tmpdir(), 'fx-model-')); writeFileSync(join(build, 'cut.json'), JSON.stringify({ segs: [{ file: 'a.mp4' }] }));
  const [named, cloudDefault, local, env, onCloud, offCloud] = py(`
import os
sys.path.insert(0, M.KIT)
from cloud import cloud_env
build = ${JSON.stringify(build)}
out = [M.model_of({"maskModel": "fast"}, True), M.model_of({}, True), M.model_of({}), M.model_of({}, True)]
cloud_env.provider = lambda: "modal"; on = M.take("reel.mp4", build, {"effects": []}, 64, 64)[1]
cloud_env.provider = lambda: None; off = M.take("reel.mp4", build, {"effects": []}, 64, 64)[1]
print(json.dumps(out + [on, off]))`, { MASK_MODEL: '' });
  assert.equal(named, 'fast', 'a named quality wins on the cloud too'); assert.equal(cloudDefault, 'best'); assert.equal(local, '');
  assert.equal(env, 'best');
  assert.deepEqual(onCloud, ['no base.mp4 with its base.sig in the build'], 'on the cloud with nothing named: past the quality check (best)');
  assert.deepEqual(offCloud, ['the job\'s cutout is "default", not video or best'], 'without the cloud: refused, as before');
  assert.equal(py(`print(json.dumps(M.model_of({}, True)))`, { MASK_MODEL: 'video' }), 'video', 'MASK_MODEL wins over the default');
});

// Pheme 12-13, take 2 v7: the halo stayed. The effects pass's reel (build/spoken-fx/fx-v7.mp4) is the base 3.5 levels darker on every
// pixel; the person check read that as a different picture on all six frames and kept the selfie matte. A level shift is no difference
test('a reel the whole picture of which is a few levels darker or lighter is the same picture; a person a frame on still is not', { skip: !hasCv && 'needs a Python with numpy and OpenCV' }, () => {
  const [darker, lighter, shiftedDarker] = py(`
import numpy as np, cv2
rng = np.random.default_rng(1)
room = cv2.resize(rng.integers(0, 255, (48, 27, 3), dtype=np.uint8), (1080, 1920), interpolation=cv2.INTER_CUBIC)
PERSON = cv2.resize(np.random.default_rng(2).integers(0, 255, (40, 20, 3), dtype=np.uint8), (400, 800), interpolation=cv2.INTER_NEAREST)
base = room.copy(); base[300:1100, 340:740] = PERSON
moved = room.copy(); moved[300:1100, 352:752] = PERSON
matte = np.zeros((1920, 1080), np.uint8); matte[300:1100, 340:740] = 255
shift = lambda f, v: np.clip(f.astype(np.int16) + v, 0, 255).astype(np.uint8)
print(json.dumps([M.same_picture(base, shift(base, -5), matte), M.same_picture(base, shift(base, 6), matte), M.same_picture(base, shift(moved, -5), matte)]))`);
  assert.equal(darker, true, 'the base 5 levels darker: the same picture');
  assert.equal(lighter, true, 'the base 6 levels lighter: the same picture');
  assert.equal(shiftedDarker, false, 'the person a frame on, darker too: still not');
});
