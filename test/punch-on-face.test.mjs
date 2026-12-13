// A zoom-punch cut zooms in on the face, not the middle of the frame: take 2 v3 (12-12), frames 513-514, the punch on a
// face right of centre pushed it past the right edge. kit/xfx.cjs zoom-punch takes a centre; kit/assemble.cjs gives it the
// face at the cut (build/facezone.json). Run: node --test test/punch-on-face.test.mjs (needs ffmpeg; skips without it)
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const FF = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0;

test('a zoom-punch cut onto a face right of centre keeps the face inside the frame', { skip: !FF && 'no ffmpeg' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'th-punch-')), ff = a => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]);
  try {
    const tone = ['-f', 'lavfi', '-i', 'sine=f=220:r=48000', '-shortest', '-c:a', 'aac'];
    ff(['-f', 'lavfi', '-i', 'color=c=0x202020:s=540x960:r=24:d=1.5', ...tone, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', join(dir, 'head.mp4')]);
    // the next shot: a bright "face" at x 700 to 1000 of the 1080-wide frame, right of centre
    ff(['-f', 'lavfi', '-i', 'color=c=0x202020:s=540x960:r=24:d=1.5', ...tone, '-vf', 'drawbox=x=350:y=500:w=150:h=200:color=white:t=fill', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', join(dir, 'face.mp4')]);
    writeFileSync(join(dir, 'facezone.json'), JSON.stringify({ fps: 8, size: [1080, 1920], zones: Array.from({ length: 24 }, () => [700, 1000, 1000, 1400, 1000]) }));
    writeFileSync(join(dir, 'cut.json'), JSON.stringify({ segs: [{ file: 'head.mp4', in: 0, out: 1 }, { file: 'face.mp4', in: 0, out: 1, transition: 'zoom-punch' }], tail: 0, punch: false, beatSync: false, vignette: false }));
    execFileSync(process.execPath, [join(ROOT, 'kit', 'assemble.cjs'), 'out.mp4'], { cwd: dir, env: { ...process.env, NOSFX: '1', NOBED: '1', STUDIO_CLOUD: 'off' }, stdio: 'pipe' });
    // the right edge of the frame on the first frames of the punch, where it is closest: the face must not reach it
    for (const n of [24, 25, 26]) {
      const px = execFileSync('ffmpeg', ['-v', 'error', '-i', join(dir, 'out.mp4'), '-vf', `select=eq(n\\,${n}),crop=12:300:1068:1050,format=gray`, '-frames:v', '1', '-f', 'rawvideo', '-'], { maxBuffer: 1 << 24 });
      const bright = [...px].filter(v => v > 128).length;
      assert.equal(bright, 0, `frame ${n}: ${bright} bright pixels at the right edge (the face was pushed out of the frame)`);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
