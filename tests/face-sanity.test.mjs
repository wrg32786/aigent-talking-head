// The face track keeps no misread, and a track cleaned by hand stays. YuNet once took the whole chest for a face
// for one sample (1.13, 24.25 and 27.00 s in the two-doors ad), which pushed the captions up; and the build wrote its cached face over a
// facezone.json cleaned by hand. kit/facezone.py hold_misreads(): a face far bigger than the recent ones, or whose top is in the lowest
// third, is held to the last good one when it lasts under a second; one that lasts is a new framing. kit/placing.cjs face(): a track
// marked "hand": true is used as it is while the picture is the one it was made for. Run: node tests/face-sanity.test.mjs
import { left } from './fixtures/tools.cjs';
import assert from 'assert';
import { execFileSync, spawnSync } from 'child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit'), PL = require('../kit/placing.cjs');
const d = mkdtempSync(join(tmpdir(), 'face-sanity-')); let n = 0; const t = async (name, fn) => { if (await fn() === 'skip') return; n++; console.log('ok ' + name); };
const pys = [process.env.PYTHON, ...['.venv', 'effects/.venv'].map(v => join(ROOT, v, process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python'))].filter(p => {
  const r = p && spawnSync(p, ['-c', 'import cv2, numpy'], { encoding: 'utf8' }); if (!r || (r.error && r.error.code === 'ENOENT')) return false; // no such Python here
  if (r.status !== 0) left(`${p} is here but cannot import cv2 and numpy: ${String(r.error || r.stderr).trim().slice(-300)}`);
  return r.status === 0;
});
try {
  await t('three chest-sized boxes in a face track are held to the last good face, and the count is said; a closer shot that lasts stays', () => {
    if (!pys.length) return left('no Python with numpy');
    // 8 samples a second: the face, three one-sample misreads over the chest, then from sample 64 a close-up twice the size for 2 s
    const face = k => [380 + (k % 3), 500, 700 + (k % 3), 900, 300], chest = [120, 1010, 980, 1900, 900], close = [240, 420, 840, 1220, 200];
    const raw = Array.from({ length: 80 }, (_, k) => ([9, 30, 55].includes(k) ? chest : k >= 64 ? close : face(k)));
    for (const py of pys) {
      const out = JSON.parse(execFileSync(py, ['-c', `import json, sys; sys.path.insert(0, ${JSON.stringify(KIT)}); import facezone as F; z, held = F.hold_misreads(json.load(sys.stdin), 8.0); print(json.dumps({"z": z, "held": held}))`], { input: JSON.stringify(raw), encoding: 'utf8' }));
      assert.strictEqual(out.held, 3, py); assert.ok(!out.z.some(z => z && z[1] === 1010), 'no chest box is kept: ' + py);
      assert.deepStrictEqual(out.z[9], face(8), 'the last good face stands in'); assert.deepStrictEqual(out.z.slice(64), raw.slice(64), 'a closer framing that lasts is no misread');
    }
    const src = readFileSync(join(KIT, 'facezone.py'), 'utf8'); assert.ok(/hold_misreads\(raw, fps\)/.test(src) && /held/.test(src), 'the face pass runs it and says how many it held');
  });
  await t('a face track cleaned by hand ("hand": true) is used as it is and never written over while the picture is the same', () => {
    const b = join(d, 'hand'); execFileSync('mkdir', ['-p', b]);
    const mine = JSON.stringify({ hand: true, fps: 8, size: [1080, 1920], zones: [[380, 500, 700, 900, 300], [380, 500, 700, 900, 300]] }) + '\n';
    writeFileSync(join(b, 'facezone.json'), mine); writeFileSync(join(b, 'placing.json'), JSON.stringify({ sig: 'pic-1', face: { fps: 8, zones: [[100, 1000, 980, 1900, 900]] } })); // a cached misread
    const never = () => { throw new Error('the picture was made: the face would be read again'); };
    for (let k = 0; k < 2; k++) { const fz = PL.face(b, 'pic-1', b, 'base.mp4', never); assert.deepStrictEqual(fz.zones[0], [380, 500, 700, 900, 300]); }
    assert.strictEqual(readFileSync(join(b, 'facezone.json'), 'utf8'), mine, 'byte for byte the same after two builds');
    // another picture (a new cut): it is read again, and the one cleaned by hand is kept beside it
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=gray:s=270x480:r=8:d=1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', join(b, 'base.mp4')]);
    let made = false; const fz = PL.face(b, 'pic-2', b, 'base.mp4', () => { made = true; }, pys[0] || 'python3');
    assert.ok(made && !fz.hand, 'read again for the new picture'); assert.strictEqual(readFileSync(join(b, 'facezone.hand.json'), 'utf8'), mine, 'the hand track is kept, never deleted');
  });
  console.log(`\n${n} face sanity tests passed`);
} finally { rmSync(d, { recursive: true, force: true }); }
