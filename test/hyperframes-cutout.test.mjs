// hyperframes_cutout: the person in a clip as a see-through .webm beside it, for words behind the head. In the $9 VSL v5 the words were cut
// with shapes traced by hand (one x edge per 5 px row), which cannot follow a cap brim; Will saw the rough edge. The matte here is kit/mask.py
// at the clip's own size (--native-size; it was 1080x1920 always, so a 16:9 take came out squeezed into a 9:16 mask).
// Needs ffmpeg with libvpx-vp9; the mask.py test also needs effects/.venv. Run: node --test test/hyperframes-cutout.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cutout } from '../kit/hyperframes/engine.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const vp9 = spawnSync('ffmpeg', ['-hide_banner', '-encoders'], { encoding: 'utf8' }).stdout?.includes('libvpx-vp9');
const skip = vp9 ? false : 'this needs ffmpeg with libvpx-vp9';
const FX = join(ROOT, 'effects', '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const dir = mkdtempSync(join(tmpdir(), 'cutout-'));
test.after(() => rmSync(dir, { recursive: true, force: true }));
const ff = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args]);

// a composition with a one-second 320x180 clip at 25 fps (25 frames)
function comp(name) {
  const root = join(dir, name); mkdirSync(join(root, 'card', 'assets'), { recursive: true });
  writeFileSync(join(root, 'card', 'index.html'), '<div id="root" data-composition-id="card" data-start="0" data-duration="1" data-width="320" data-height="180"><video class="clip" data-start="0" data-duration="1" src="assets/p1.mp4"></video></div>');
  ff('-f', 'lavfi', '-i', 'testsrc=s=320x180:r=25:d=1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', join(root, 'card', 'assets', 'p1.mp4'));
  return root;
}
// a stand-in for the cloud matte: a half see-through red person layer of `frames` frames
const standIn = (frames = 25) => async (src, tmp) => ff('-f', 'lavfi', '-i', `color=c=red:s=320x180:r=25:d=${frames / 25}`, '-vf', 'format=bgra,colorchannelmixer=aa=0.5', '-c:v', 'ffv1', join(tmp, 'person.mkv'));

test('the cutout lands beside the clip, its size, rate and frame count, with real alpha', { skip }, async () => {
  const root = comp('ok'), got = await cutout(root, 'card', 'assets/p1.mp4', { matte: standIn() });
  assert.deepEqual([got.file, got.frames, got.fps, got.w, got.h], ['assets/p1-cutout.webm', 25, 25, 320, 180]);
  assert.match(got.use, /assets\/p1-cutout\.webm[\s\S]*Never trace/);
  const means = [...String(spawnSync('ffmpeg', ['-v', 'info', '-c:v', 'libvpx-vp9', '-i', join(root, 'card', got.file), '-vf', 'alphaextract,signalstats,metadata=print:key=lavfi.signalstats.YAVG', '-f', 'null', '-'], { encoding: 'utf8' }).stderr).matchAll(/YAVG=([\d.]+)/g)].map(m => +m[1]);
  assert.equal(means.length, 25);
  assert.ok(means.every(y => y > 100 && y < 160), `the alpha is the half see-through of the matte, not opaque or empty: ${means.slice(0, 3)}`);
  assert.deepEqual(readdirSync(root).filter(f => f.startsWith('.cutout-')), [], 'the temp folder is gone');
});

test('a cutout that does not match the clip is refused and nothing is saved', { skip }, async () => {
  const root = comp('short');
  await assert.rejects(cutout(root, 'card', 'assets/p1.mp4', { matte: standIn(20) }), /20 frames[\s\S]*25 frames[\s\S]*Nothing was saved/);
  assert.equal(existsSync(join(root, 'card', 'assets', 'p1-cutout.webm')), false);
});

test('only a video in the composition\'s assets, and only best or video', { skip }, async () => {
  const root = comp('names');
  for (const clip of ['../p1.mp4', 'p1.mp4', 'assets/../index.html', 'assets/p1.png', 'assets/p1-cutout.webm']) await assert.rejects(cutout(root, 'card', clip, { matte: standIn() }), /clip: a video/, clip);
  await assert.rejects(cutout(root, 'card', 'assets/gone.mp4', { matte: standIn() }), /No assets\/gone\.mp4/);
  await assert.rejects(cutout(root, 'card', 'assets/p1.mp4', { quality: 'fast', matte: standIn() }), /quality: best or video/);
  await assert.rejects(cutout(root, 'nope', 'assets/p1.mp4', { matte: standIn() }), /No HyperFrames composition/);
});

test('mask.py --native-size keeps a 16:9 clip 16:9; without it the mask is 1080x1920 as before', { skip: !existsSync(FX) && 'no effects/.venv (npm run effects:setup)' }, () => {
  const src = join(dir, 'wide.mp4'), size = f => execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', join(dir, f)], { encoding: 'utf8' }).trim();
  ff('-f', 'lavfi', '-i', 'testsrc=s=320x180:r=25:d=0.4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', src);
  const run = (out, ...extra) => execFileSync(FX, [join(ROOT, 'kit', 'mask.py'), src, out, '--windows', '0-0.4', '--fps', '25', '--model', 'mediapipe', '--cache', '', ...extra], { cwd: dir, env: { ...process.env, PYTHONUTF8: '1', STUDIO_CLOUD: 'off' }, stdio: 'pipe' });
  run('native.mkv', '--native-size', '--person', 'person.mkv');
  assert.deepEqual([size('native.mkv'), size('person.mkv')], ['320,180', '320,180']);
  run('tall.mkv');
  assert.equal(size('tall.mkv'), '1080,1920');
});
