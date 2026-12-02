// The clean plate can be a short clip of the empty room: the renderer takes the per-pixel median of frames,
// so a person walking through part of the clip is gone. Needs ffmpeg and the spoken-fx Python (skipped without them).
// Run: node --test test/plate-clip.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const PY = process.env.PYTHON || [join(ROOT, '.venv', 'bin', 'python'), join(ROOT, '.venv', 'Scripts', 'python.exe')].find(f => existsSync(f)) || 'python3';
const have = spawnSync('ffmpeg', ['-version']).status === 0 && spawnSync(PY, ['-c', 'import cv2,numpy']).status === 0;

test('clip as the clean plate: median of frames removes something that crosses part of the clip', { skip: !have && 'no ffmpeg or python with cv2' }, () => {
  const d = mkdtempSync(join(tmpdir(), 'plate-clip-'));
  try {
    const mp4 = join(d, 'plate-user.mp4');
    // grey room, a white box that sits on the left for the first 20% and then leaves
    const f = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x506070:s=270x480:r=10:d=5', '-vf',
      "drawbox=x=40:y=100:w=80:h=200:color=white:t=fill:enable='lt(t,1)',format=yuv420p", mp4]);
    assert.equal(f.status, 0, String(f.stderr));
    const code = `import sys,cv2,numpy as np; sys.path.insert(0,${JSON.stringify(join(ROOT, 'kit', 'spoken_fx'))}); import plate
r=plate.clip_plate(${JSON.stringify(mp4)}); assert r.shape==(1920,1080,3),r.shape
print(int(r[800,300,0]),int(r[800,300,2]))`;
    const p = spawnSync(PY, ['-c', code], { env: { ...process.env, PYTHONPATH: '' }, encoding: 'utf8' });
    assert.equal(p.status, 0, p.stderr);
    const [b, rr] = p.stdout.trim().split('\n').pop().split(' ').map(Number);
    assert.ok(Math.abs(b - 0x70) < 12 && Math.abs(rr - 0x50) < 12, 'the box is gone: ' + p.stdout);   // BGR of the grey room
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test('a clip from a different camera spot is lined up with the take, and what it does not reach comes from the take', { skip: !have && 'no ffmpeg or python with cv2' }, () => {
  const code = `import sys,cv2,numpy as np; sys.path.insert(0,${JSON.stringify(join(ROOT, 'kit', 'spoken_fx'))}); import plate
rng=np.random.default_rng(3); base=cv2.normalize(cv2.GaussianBlur(rng.integers(0,255,(1920,1080,3),dtype=np.uint8),(0,0),3),None,0,255,cv2.NORM_MINMAX)
for y in range(0,1920,160): cv2.line(base,(0,y),(1080,y+90),(255,255,255),5)
for x in range(0,1080,180): cv2.circle(base,(x+60,300+x),70,(30,60,200),8)
ref=base.copy(); hole=np.zeros((1920,1080),np.uint8); hole[900:1700,300:900]=1
# the supplied picture: the same room seen 10% nearer and 250 px lower in the frame, a bit darker
M=np.float32([[1.1,0,-40],[0,1.1,-330]]); user=cv2.warpAffine(base,M,(1080,1920),flags=cv2.INTER_CUBIC); user=(user*0.8).astype(np.uint8)
res,rep=plate.align_plate(user,ref,hole)
assert res is not None,rep
d=np.abs(res.astype(int)-ref.astype(int)).mean(2); ok=hole==0
print(round(float(d[ok].mean()),1),rep['covered'])
bad,why=plate.align_plate(np.full((1920,1080,3),90,np.uint8),ref,hole)
assert bad is None,'a flat grey picture cannot be lined up'; print(why)`;
  const p = spawnSync(PY, ['-c', code], { env: { ...process.env, PYTHONPATH: '' }, encoding: 'utf-8' });
  assert.equal(p.status, 0, p.stderr);
  const [err, cov] = p.stdout.split('\n')[0].split(' ').map(Number);
  assert.ok(err < 6, 'lined up and brightness matched: mean difference ' + err);
  assert.ok(cov < 0.95 && cov > 0.5);
});
