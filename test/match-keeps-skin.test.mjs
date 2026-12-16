// Under a bright reference the colour match makes the room lighter, and a lit face with it: a dark office matched to a white studio turned the presenter's face white
// (lightness of the lit skin 72 before, 91 after; well lit takes end at 78 to 81). Skin now stops at SKIN_TOP, the room does not. Needs ffmpeg and a Python with OpenCV.
import test from 'node:test'; import assert from 'node:assert/strict'; import { execFileSync, spawnSync } from 'node:child_process'; import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'; import { join, dirname } from 'node:path'; import { tmpdir } from 'node:os'; import { fileURLToPath } from 'node:url';
const KIT = join(dirname(dirname(fileURLToPath(import.meta.url))), 'kit'), PY = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const why = spawnSync('ffmpeg', ['-version']).status !== 0 ? 'no ffmpeg' : spawnSync(PY, ['-c', 'import cv2, numpy']).status !== 0 ? 'no Python with OpenCV' : false;

test('a bright reference lightens the room and leaves lit skin natural; a dark one still takes the face with it', { skip: why }, () => {
  const d = mkdtempSync(join(tmpdir(), 'skin-')), v = join(d, 'take.mp4');
  try {
    // a dark green wall, a dark shirt with some grey in it, and a lit face
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x1d3a32:s=540x960:r=24:d=4', '-vf', 'drawbox=x=0:y=560:w=540:h=400:c=0x222226:t=fill,drawbox=x=60:y=640:w=420:h=60:c=0x8a8a88:t=fill,drawbox=x=190:y=240:w=160:h=220:c=0xd8a184:t=fill', '-pix_fmt', 'yuv420p', v]);
    const fit = (name, mean, std) => {
      const t = join(d, name + '.json'), out = join(d, name); writeFileSync(t, JSON.stringify([{ mean, std }]));
      const r = JSON.parse(execFileSync(PY, [join(KIT, 'grade_match.py'), 'fit', v, '--spans', '0-4', '--targets', t, '--out-dir', out]).toString().trim().split(/\r?\n/).pop()); assert.ok(r.ok, JSON.stringify(r));
      // the picture as ffmpeg draws it: lightness at the middle of the face and of the wall
      const raw = execFileSync('ffmpeg', ['-v', 'error', '-ss', '1', '-i', v, '-frames:v', '1', '-vf', `lut3d='${r.shots[0].lut.replace(/\\/g, '/').replace(/:/g, '\\:')}',format=rgb24`, '-f', 'rawvideo', '-'], { maxBuffer: 1 << 26 });
      const L = (x, y) => { const c = [0, 1, 2].map(k => raw[(y * 540 + x) * 3 + k] / 255).map(u => (u <= 0.04045 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4)), Y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; return Y > 0.008856 ? 116 * Math.cbrt(Y) - 16 : 903.3 * Y; };
      return { face: L(270, 350), wall: L(60, 120), light: r.shots[0].skin_light };
    };
    const bright = fit('bright', [61.4, 2.8, 17.2], [28.2, 23.8, 21.2]), dark = fit('dark', [14, 0, 4], [12, 5, 7]), same = fit('same', [26, 0, 4], [18, 9, 8]);
    assert.ok(bright.face <= 84, `the lit face ends at ${bright.face.toFixed(1)}, it was 71`); assert.ok(bright.face >= 72, `and no darker than it was: ${bright.face.toFixed(1)}`); assert.ok(bright.light < 1);
    assert.ok(bright.wall >= 30, `the wall still gets lighter: ${bright.wall.toFixed(1)}, it was 22`);
    assert.ok(dark.face < 66 && dark.light === undefined, `a dark reference still takes the face with the room: ${dark.face.toFixed(1)}`);
    assert.equal(same.light, undefined, 'a match that leaves the face natural is not held');
  } finally { rmSync(d, { recursive: true, force: true }); }
});
