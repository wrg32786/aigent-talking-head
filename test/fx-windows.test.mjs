// The effects pass draws the stretches that have effects and copies the rest (effects/fx_windows.py). Before, a 95 s reel with one 1.5 s effect
// was drawn whole. Run: node --test test/fx-windows.test.mjs   (needs ffmpeg and a Python with OpenCV; skips without)
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), own = join(ROOT, 'effects', '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const PY = process.env.FX_PYTHON || (existsSync(own) ? own : process.platform === 'win32' ? 'python' : 'python3');
const ok = spawnSync('ffmpeg', ['-version']).status === 0 && spawnSync(PY, ['-c', 'import cv2, numpy, PIL']).status === 0;
const skip = !ok && 'no ffmpeg or no Python with OpenCV here';

const d = skip ? null : mkdtempSync(join(tmpdir(), 'fx-windows-')); test.after(() => d && rmSync(d, { recursive: true, force: true }));
// a stand-in for MediaPipe, which CI's Python does not have: the same block of "person" in every frame; the effects here do not draw with it
if (!skip) { mkdirSync(join(d, 'py', 'mediapipe'), { recursive: true }); writeFileSync(join(d, 'py', 'mediapipe', '__init__.py'), `import sys
from types import SimpleNamespace as N
from unittest.mock import MagicMock
import numpy as np
M = MagicMock(); ImageFormat = N(SRGB=1); Image = lambda image_format, data: data
for n in ('tasks', 'tasks.python', 'tasks.python.core', 'tasks.python.core.base_options'): sys.modules['mediapipe.' + n] = M
def mask(img, ms):
    m = np.zeros(img.shape[:2], np.float32); h, w = m.shape; m[h // 3:, w // 3:2 * w // 3] = 1
    return N(confidence_masks=[N(numpy_view=lambda: m)])
M.vision.ImageSegmenter.create_from_options.return_value.segment_for_video = mask
`); }
const at = f => join(d, f), ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]);
const frames = f => execFileSync('ffmpeg', ['-v', 'error', '-i', at(f), '-map', '0:v', '-f', 'framemd5', '-'], { maxBuffer: 1 << 26 }).toString().split('\n').filter(l => l && l[0] !== '#').map(l => l.split(',').pop().trim());
const draw = (effects, out, env = {}) => {
  writeFileSync(at('plan.json'), JSON.stringify({ effects }));
  const r = spawnSync(PY, [join(ROOT, 'effects', 'fx_runner.py'), '--plan', at('plan.json'), '--names', '', '--width', '270', at('pic.mp4'), at(out)], { encoding: 'utf8', env: { ...process.env, PYTHONUTF8: '1', PYTHONPATH: join(d, 'py'), FX_MATTE: '', FX_MATTE_CLOUD: '', STUDIO_CLOUD: 'off', ...env } });
  assert.equal(r.status, 0, r.stdout + r.stderr); return r.stdout;
};
const psnr = (a, b, from, n) => +/average:([\d.]+|inf)/.exec(spawnSync('ffmpeg', ['-i', at(a), '-i', at(b), '-lavfi', `[0:v]trim=start_frame=${from}:end_frame=${from + n},setpts=PTS-STARTPTS[x];[1:v]trim=start_frame=${from}:end_frame=${from + n},setpts=PTS-STARTPTS[y];[x][y]psnr`, '-f', 'null', '-'], { encoding: 'utf8' }).stderr)[1].replace('inf', '99');
// 20 s at 24 fps, a keyframe every 2 s, encoded as the base picture is, with a sound
if (!skip) ff('-f', 'lavfi', '-i', 'testsrc2=s=270x480:r=24:d=20', '-f', 'lavfi', '-i', 'sine=d=20', '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=range=tv:colorspace=bt709:color_primaries=bt709:color_trc=bt709', '-c:v', 'libx264', '-crf', '14', '-preset', 'fast', '-g', '48', '-keyint_min', '48', '-sc_threshold', '0', '-c:a', 'aac', at('pic.mp4'));

test('one short effect: only its own stretch is drawn, every other frame is the same picture, and the effect is the one the whole pass draws', { skip }, () => {
  const fx = [{ fx: 'moody', grade: 'bw', start: 7, end: 8.5 }];
  assert.match(draw(fx, 'win.mp4'), /drawing 96 of 480 frames/); draw(fx, 'full.mp4', { FX_WINDOWS: 'off' });
  const pic = frames('pic.mp4'), win = frames('win.mp4'); assert.equal(win.length, 480);
  assert.deepEqual(win.flatMap((h, i) => (h !== pic[i] && (i < 144 || i >= 240) ? [i] : [])), [], 'frames 0 to 143 and 240 to 479 are copied');
  assert.ok(psnr('win.mp4', 'full.mp4', 168, 36) > 40, 'the effect looks as it did'); assert.ok(psnr('win.mp4', 'pic.mp4', 175, 20) < 35, 'and it is there');
  const keys = f => new Set([...execFileSync('ffmpeg', ['-v', 'error', '-i', at(f), '-map', '0:v', '-c', 'copy', '-bsf:v', 'h264_mp4toannexb', '-f', 'h264', '-'], { maxBuffer: 1 << 28 }).toString('latin1').matchAll(/\x00\x00\x01([\x67\x68][^]*?)(?=\x00\x00[\x00\x01])/g)].map(m => m[1]));
  assert.deepEqual([...keys('win.mp4')].sort(), [...keys('pic.mp4')].sort(), 'one set of video headers from end to end, the source\'s own'); assert.equal(keys('win.mp4').size, 2);
  const len = s => +execFileSync('ffprobe', ['-v', 'error', '-select_streams', s, '-show_entries', 'stream=duration', '-of', 'csv=p=0', at('win.mp4')]).toString();
  assert.ok(Math.abs(len('v') - 20) < 0.05 && Math.abs(len('a') - 20) < 0.1, 'picture and sound are whole');
  assert.deepEqual(readdirSync(d).filter(f => f.startsWith('.fx-windows')), [], 'the pieces are cleaned up');
});

test('two effects, one at the very start and one at the very end', { skip }, () => {
  draw([{ fx: 'moody', grade: 'bw', start: 0, end: 1 }, { fx: 'moody', grade: 'bw', start: 19, end: 20 }], 'ends.mp4');
  const pic = frames('pic.mp4'), got = frames('ends.mp4'); assert.equal(got.length, 480);
  assert.ok(got.slice(48, 432).every((h, i) => h === pic[i + 48]) && got[10] !== pic[10] && got[470] !== pic[470]);
});

test('effects over most of the reel, or one that shows pictures from all of it: the whole picture is drawn, as before', { skip }, () => {
  assert.match(draw([{ fx: 'moody', grade: 'bw', start: 1, end: 19 }], 'most.mp4'), /the whole picture, because the effects cover most/);
  assert.match(draw([{ fx: 'orbit', start: 7, end: 8 }], 'cards.mp4'), /the whole picture, because an effect shows pictures/);
});
