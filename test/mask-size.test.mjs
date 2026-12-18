// kit/mask.py at a size of its own: MASK_SIZE=1920x1080 keeps a 16:9 take 16:9 (hyperframes_cutout sets it to the clip's size). Without it
// mask.py works at 1080x1920 as before, so a 16:9 take came out squeezed into a 9:16 mask. Needs ffmpeg and the effects Python
// (npm run effects:setup), so the smoke's ffmpeg group leaves it out, as it does fx-whole. Run: node --test test/mask-size.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const FX = join(ROOT, 'effects', '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');

test('mask.py with MASK_SIZE keeps a 16:9 clip 16:9; without it the mask is 1080x1920 as before', { skip: !existsSync(FX) && 'no effects/.venv (npm run effects:setup)' }, t => {
  const dir = mkdtempSync(join(tmpdir(), 'mask-size-')); t.after(() => rmSync(dir, { recursive: true, force: true }));
  const src = join(dir, 'wide.mp4'), size = f => execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', join(dir, f)], { encoding: 'utf8' }).trim();
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=s=320x180:r=25:d=0.4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', src]);
  const run = (out, env, ...extra) => execFileSync(FX, [join(ROOT, 'kit', 'mask.py'), src, out, '--windows', '0-0.4', '--fps', '25', '--model', 'mediapipe', '--cache', '', ...extra], { cwd: dir, env: { ...process.env, PYTHONUTF8: '1', STUDIO_CLOUD: 'off', ...env }, stdio: 'pipe' });
  run('native.mkv', { MASK_SIZE: '320x180' }, '--person', 'person.mkv');
  assert.deepEqual([size('native.mkv'), size('person.mkv')], ['320,180', '320,180']);
  run('tall.mkv', { MASK_SIZE: '' });
  assert.equal(size('tall.mkv'), '1080,1920');
});
