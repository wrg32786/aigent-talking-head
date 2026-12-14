// The clean plate (kit/spoken_fx/plate.py, the room the presenter flicker shows on its gone frames) is made from the reel's frames where the
// person is not on a pixel. A full B-roll cutaway or the end card has no person in it, so it counted as room: take 1 (12-11) showed its end card
// and a B-roll title inside his silhouette (258d297c; measured on take 1's own reel and masks 12-13: main filled every pixel from them, the fix
// left out 22 of 83 samples). Now a sampled frame whose room does not look like the room is left out.
// Run: node tests/plate-cutaways.test.mjs   (Python with numpy and OpenCV)
import assert from 'assert';
import { spawnSync } from 'child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const PY = [process.env.PYTHON, join(ROOT, 'effects', '.venv', 'Scripts', 'python.exe'), join(ROOT, 'effects', '.venv', 'bin', 'python'), 'python3', 'python']
  .filter(Boolean).find(p => spawnSync(p, ['-c', 'import numpy, cv2'], { stdio: 'ignore' }).status === 0);
if (!PY) { console.log('skip: no Python with numpy and OpenCV'); process.exit(0); }
const dir = mkdtempSync(join(tmpdir(), 'plate-cutaways-'));
try {
  writeFileSync(join(dir, 'run.py'), `
import os, sys, json, numpy as np, cv2
sys.path.insert(0, ${JSON.stringify(join(ROOT, 'kit', 'spoken_fx'))}); import plate as P
W, H, d = 1080, 1920, sys.argv[1]
src = os.path.join(d, 'src.mp4'); vw = cv2.VideoWriter(src, cv2.VideoWriter_fourcc(*'mp4v'), 24, (W, H))
masks = np.zeros((120, H // 4, W // 4), np.uint8)
for i in range(120):
    if i < 90:   # the take: a grey room, the person standing in one block they never leave
        f = np.full((H, W, 3), 128, np.uint8); f[600:1600, 380:700] = (30, 60, 200); masks[i, 150:400, 95:175] = 255
    else:        # a full-frame cutaway (an end card): another picture, no person
        f = np.full((H, W, 3), (40, 200, 240), np.uint8)
    vw.write(f)
vw.release()
S, K = [], []
cap = cv2.VideoCapture(src)
for i in range(120):
    ok, b = cap.read()
    if i % 9 == 0: S.append(b); K.append(cv2.resize(cv2.dilate(masks[i], np.ones((9, 9), np.uint8)), (W, H)) < 20)
s, k = P.room_frames(np.stack(S), np.stack(K))
plate, hole = P.temporal(src, masks)
print(json.dumps({'sampled': len(S), 'kept': len(s), 'person_spot': plate[1100, 540].tolist(), 'hole_there': int(hole[1100, 540]), 'room_spot': plate[300, 100].tolist()}))
`);
  const r = spawnSync(PY, [join(dir, 'run.py'), dir], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr.slice(-800));
  const got = JSON.parse(r.stdout.trim().split('\n').pop());
  assert.strictEqual(got.sampled - got.kept, 4, 'the four cutaway samples are left out: ' + JSON.stringify(got));
  assert.strictEqual(got.hole_there, 1, 'where the person always stands is a hole to fill, never the cutaway: ' + JSON.stringify(got));
  assert.ok(Math.abs(got.room_spot[0] - 128) < 8, 'the room stays the room: ' + JSON.stringify(got));
  console.log('ok a cutaway or end card never becomes the clean plate where the person stands');
} finally { rmSync(dir, { recursive: true, force: true }); }
