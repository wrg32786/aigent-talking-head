// When a caption moment is hard to read, kit/reel.cjs darkens the picture behind it and draws the reel again. Only the frames of that moment
// change, so only they are drawn (kit/render.mjs REDRAW) and measured (kit/legibility.py --in) the second time; before, a 93 s reel was drawn
// whole twice for one word. Run: node --test test/second-draw.test.mjs   (needs Chrome, ffmpeg and a Python with numpy and Pillow; skips without)
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findChrome } from '../kit/chrome.mjs';
import { PY } from '../kit/logo-fetch.mjs';
const KIT = join(dirname(dirname(fileURLToPath(import.meta.url))), 'kit');
const chrome = (() => { try { return !!findChrome(); } catch { return false; } })();
const skip = !(chrome && spawnSync('ffmpeg', ['-version']).status === 0 && spawnSync(PY, ['-c', 'import numpy, PIL']).status === 0) && 'needs Chrome, ffmpeg and a Python with numpy and Pillow';
const d = skip ? null : mkdtempSync(join(tmpdir(), 'second-draw-')); test.after(() => d && rmSync(d, { recursive: true, force: true }));
const words = [[0.1, 0.5, 'Only'], [0.5, 0.9, 'this'], [0.9, 1.4, 'moment'], [1.4, 1.9, 'gets'], [1.9, 2.4, 'drawn'], [2.4, 2.9, 'again']];
const caps = boost => 'window.CAPTIONS=' + JSON.stringify({ flips: [{ start: 0, end: 3, mode: 0, words }], ...(boost ? { boost } : {}) }) + ';\n';
const build = (name, boost) => { const b = join(d, name); mkdirSync(b, { recursive: true }); writeFileSync(join(b, 'captions.js'), caps(boost)); return b; };
const draw = (b, env = {}) => execFileSync(process.execPath, [join(KIT, 'render.mjs'), '3'], { cwd: b, encoding: 'utf8', env: { ...process.env, THEME: 'neutral', STUDIO_CLOUD: 'off', RENDER_PAGES: '1', ...env } });
const set = b => Object.fromEntries(readdirSync(join(b, 'ovl')).sort().map(f => [f, readFileSync(join(b, 'ovl', f)).toString('base64')]));

test('the moment drawn again over the first set is the set a whole second draw makes, and only its frames are drawn', { skip }, () => {
  const a = build('a'); draw(a); const first = set(a); cpSync(a, join(d, 'b'), { recursive: true });
  const whole = build('whole', [[1, 1.5]]); draw(whole);
  build('b', [[1, 1.5]]); assert.match(draw(join(d, 'b'), { REDRAW: '1-1.5' }), /capture: 13 frames/);
  const want = set(whole), got = set(join(d, 'b')); assert.deepEqual(Object.keys(got), Object.keys(want)); assert.equal(Object.keys(got).length, 72);
  assert.deepEqual(Object.keys(want).filter(f => got[f] !== want[f]), [], 'every frame is the one a whole draw makes');
  const changed = Object.keys(want).filter(f => want[f] !== first[f]); assert.ok(changed.length > 5 && changed.every(f => +f.slice(0, 4) >= 24 && +f.slice(0, 4) <= 36), 'the moment itself changed, and nothing else: ' + changed);
});

test('a set with a frame missing is drawn whole', { skip }, () => {
  const b = join(d, 'b'); rmSync(join(b, 'ovl', '0070.png')); assert.match(draw(b, { REDRAW: '1-1.5' }), /capture: 72 frames/); assert.equal(Object.keys(set(b)).length, 72);
});

test('the second look measures the moment only, and reads the same contrast there', { skip }, () => {
  const b = join(d, 'b'), reel = join(b, 'reel.mp4'), look = (...more) => { const r = spawnSync(PY, [join(KIT, 'legibility.py'), b, reel, '--min', '30', '--json', join(b, 'l.json'), ...more], { encoding: 'utf8', env: { ...process.env, PYTHONUTF8: '1' } }); assert.doesNotMatch(r.stderr, /Traceback/); return JSON.parse(readFileSync(join(b, 'l.json'), 'utf8')); };
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x707070:s=1080x1920:r=24:d=3', '-framerate', '24', '-i', join(b, 'ovl', '%04d.png'), '-filter_complex', '[0][1]overlay', '-pix_fmt', 'yuv420p', '-crf', '12', reel]);
  const all = look(), part = look('--in', '1-1.5,2.5-2.55'); assert.ok(all.checked >= 15, 'frames with words: ' + all.checked);
  assert.equal(part.checked, 6, 'frames 24 to 36 by 3, and 60'); assert.deepEqual(part.spans.map(([x, y]) => [x, y]), [[1, 1.5], [2.5, 2.5]]);
  assert.ok(part.spans.every(([, , r]) => r >= all.spans[0][2]), 'no lower than the worst of the whole reel');
});
