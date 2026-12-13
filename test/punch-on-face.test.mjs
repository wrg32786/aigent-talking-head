// A zoom-punch cut zooms in on the face, not the middle of the frame: take 2 v3 (12-12), frames 513-514, the punch on a
// face right of centre pushed it past the right edge. kit/xfx.cjs zoom-punch takes a point (punchAt); kit/assemble.cjs gives it
// the face of the shot it lands on (build/facezone.json), moved so the whole face stays inside the frame at the punch's 1.38.
// Run: node --test test/punch-on-face.test.mjs (the renders need ffmpeg and skip without it; kit/smoke.mjs runs them where it is)
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), XFX = createRequire(import.meta.url)('../kit/xfx.cjs');
const FF = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0;
// the face box of take 2's beat 8 (12-12): clipped at the right edge where the track read the punch itself, settled near the edge after it
const CLIPPED = [707.9, 1208.2, 1080, 1727], SETTLED = [672.7, 1195, 1029.5, 1556.5], take2 = n => (n >= 8 && n <= 10 ? CLIPPED : SETTLED);

// a 1 s shot, then a zoom-punch cut onto a bright "face" (x0, y0, w, h in the 540-wide picture) with the face track given per 1/8 s
function brightAtRightEdge(face, zone, transition = 'zoom-punch', frames = [24, 25, 26]) {
  const dir = mkdtempSync(join(tmpdir(), 'th-punch-')), ff = a => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]);
  try {
    const tone = ['-f', 'lavfi', '-i', 'sine=f=220:r=48000', '-shortest', '-c:a', 'aac'];
    ff(['-f', 'lavfi', '-i', 'color=c=0x202020:s=540x960:r=24:d=1.5', ...tone, ...(transition === 'zoom-punch' ? [] : ['-vf', `drawbox=x=${face[0]}:y=${face[1]}:w=${face[2]}:h=${face[3]}:color=white:t=fill`]), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', join(dir, 'head.mp4')]);
    ff(['-f', 'lavfi', '-i', 'color=c=0x202020:s=540x960:r=24:d=1.5', ...tone, '-vf', `drawbox=x=${face[0]}:y=${face[1]}:w=${face[2]}:h=${face[3]}:color=white:t=fill`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', join(dir, 'face.mp4')]);
    writeFileSync(join(dir, 'facezone.json'), JSON.stringify({ fps: 8, size: [1080, 1920], zones: Array.from({ length: 24 }, (_, n) => zone(n)) }));
    writeFileSync(join(dir, 'cut.json'), JSON.stringify({ segs: [{ file: 'head.mp4', in: 0, out: 1 }, { file: 'face.mp4', in: 0, out: 1, transition }], tail: 0, punch: false, beatSync: false, vignette: false }));
    execFileSync(process.execPath, [join(ROOT, 'kit', 'assemble.cjs'), 'out.mp4'], { cwd: dir, env: { ...process.env, NOSFX: '1', NOBED: '1', STUDIO_CLOUD: 'off' }, stdio: 'pipe' });
    // the right edge of the frame on the first frames of the punch, where it is closest: the face must not reach it
    return frames.map(n => [...execFileSync('ffmpeg', ['-v', 'error', '-i', join(dir, 'out.mp4'), '-vf', `select=eq(n\\,${n}),crop=12:400:1068:1000,format=gray`, '-frames:v', '1', '-f', 'rawvideo', '-'], { maxBuffer: 1 << 24 })].filter(v => v > 128).length);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

test('a zoom-punch cut onto a face right of centre keeps the face inside the frame', { skip: !FF && 'no ffmpeg on this machine' }, () => {
  assert.deepEqual(brightAtRightEdge([350, 500, 150, 200], () => [700, 1000, 1000, 1400]), [0, 0, 0], 'bright pixels at the right edge on the first frames of the punch');
});

test('take 2 beat 8: a face near the edge, its track clipped at the cut, stays whole in the punch', { skip: !FF && 'no ffmpeg on this machine' }, () => {
  // the face as it is in the shot: the settled box (the clipped one is the punch the track read)
  assert.deepEqual(brightAtRightEdge([336, 598, 179, 181], take2), [0, 0, 0], 'bright pixels at the right edge on the first frames of the punch');
});

test('punchAt: the narrowest box near the cut, moved only as far as the frame needs', () => {
  const fz = zone => ({ fps: 8, size: [1080, 1920], zones: Array.from({ length: 24 }, (_, n) => zone(n)) });
  const [x, y] = XFX.punchAt(fz(take2), 1, 2), p = x * 1080, z = 1.38;
  assert.ok(SETTLED[0] - (SETTLED[0] - p) * z >= 43 && p + (SETTLED[2] - p) * z <= 1080 - 43, `the settled face, zoomed about ${p}, is inside the frame by the margin`);
  assert.ok(x > (SETTLED[0] + SETTLED[2]) / 2 / 1080, 'moved off the face middle towards the edge it is near');
  assert.deepEqual(XFX.punchAt(fz(() => [400, 800, 680, 1100]), 1), [0.5, 0.495], 'a face in the middle is zoomed about its own middle');
  assert.equal(XFX.punchAt(null, 1), undefined); assert.equal(XFX.punchAt({ zones: [] }, 1), undefined);
  assert.ok(Math.abs(y * 1920 - (SETTLED[1] + SETTLED[3]) / 2) < 1, 'up and down it had room: its own middle');
});

// take 2 v5 (12-12) frames 410-412: the zoom-blur seam at 17 s zoomed on the frame's middle, so a face right of centre slid half off the
// right edge, blurred. It zooms into the shot before and out of the one after, about each one's face, kept inside at its own deepest zoom
test('a zoom-blur seam between two shots with a face right of centre keeps the face inside the frame', { skip: !FF && 'no ffmpeg on this machine' }, () => {
  const frames = Array.from({ length: 14 }, (_, k) => 18 + k); // the whole blend, both halves, and a frame or two each side
  assert.deepEqual(brightAtRightEdge([350, 500, 150, 200], () => [700, 1000, 1000, 1400], 'zoom-blur', frames), frames.map(() => 0), 'bright pixels at the right edge, frame by frame');
});

test('zoom-blur: the shot before zooms about o.from, the shot after about o.at, each the middle without; the clamp is at its deepest zoom', () => {
  const e = o => XFX.xfadeOpts({ custom: 'zoom-blur' }, o), mid = /a0\(W\/2\+\(X-W\/2\)/;
  assert.match(e({}), mid, 'no face track: the middle, as before'); assert.match(e({}), /b0\(W\/2\+\(X-W\/2\)/);
  const both = e({ from: [0.31, 0.42], at: [0.72, 0.4] });
  assert.match(both, /a0\(W\*0\.31\+\(X-W\*0\.31\)/, 'the shot before, about its face'); assert.match(both, /b0\(W\*0\.72\+\(X-W\*0\.72\)/, 'the shot after, about its face');
  assert.match(e({ at: [0.72, 0.4] }), mid, 'a B-roll clip going out (only at given) is zoomed about its middle');
  assert.equal(XFX.zoomOf({ custom: 'zoom-blur' }), 2.76); assert.equal(XFX.zoomOf({ custom: 'zoom-punch' }), 1.38); assert.equal(XFX.zoomOf('fade'), 1.38);
  const fz = { fps: 8, size: [1080, 1920], zones: Array.from({ length: 24 }, () => SETTLED) }, [x] = XFX.punchAt(fz, 1, 2, 2.76), p = x * 1080;
  assert.ok(SETTLED[0] - (SETTLED[0] - p) * 2.76 >= 42 && p + (SETTLED[2] - p) * 2.76 <= 1080 - 42, `take 2's face, zoomed 2.76 about ${p}, is inside the frame by the margin (less 1 px: the point is kept to 3 decimals)`);
  assert.ok(String(readFileSync(join(ROOT, 'kit', 'assemble.cjs'), 'utf8')).includes('from: XFX.punchAt(FZ, Math.max(TL.segs[i - 1].start, TL.segs[i].start - 1), TL.segs[i].start, XFX.zoomOf(tr.m))'), 'a seam hands it the face of the shot before');
});
