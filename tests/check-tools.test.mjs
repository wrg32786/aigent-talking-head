// kit/check-tools.mjs: a part left out for a missing tool is found in a passing file's output, and an ordinary test about skipping is not.
// No Chrome, no ffmpeg. Run: node tests/check-tools.test.mjs   (part of npm run check)
import assert from 'node:assert/strict';
import { files, skips } from '../kit/check-tools.mjs';

for (const l of ['skipped: no Chrome to draw frames with', 'skip: no ffmpeg for the frame read', '(noise finder skipped: no ffmpeg)', 'skipped the frames: no Chrome or no Python with Pillow and numpy',
  '  note: skipped (Pillow is not installed on this Python)', 'ok 3 - a see-through render # SKIP no ffmpeg', '# skipped 2', 'ℹ skipped 1'])
  assert.equal(skips('ok one\n' + l + '\nok two').length, 1, 'not found: ' + l);
for (const l of ['ok skipped shots and empty reels say nothing', 'ok a one-off with no ffmpeg call is skipped', '✔ the frames are skipped without Chrome (3ms)', '# skipped 0', 'ℹ skipped 0'])
  assert.deepEqual(skips(l), [], 'taken for a missing tool: ' + l);
assert.deepEqual(skips('ok 23 - the real engine # SKIP HyperFrames is not installed (npm run hyperframes:setup)\n# skipped 1'), [], 'a setup of its own is a note');
assert.equal(skips('ok 1 - a # SKIP HyperFrames is not installed\nok 2 - b # SKIP no ffmpeg\n# skipped 2').length, 1, 'and never hides a missing tool');
const list = files();
for (const f of ['clip-sync.test.mjs', 'scene-hold.test.mjs', 'judge.test.mjs', 'hyperframes.test.mjs', 'book-gates-render-review.test.mjs']) assert.ok(list.includes(f), f + ' is not picked');
assert.ok(!list.includes('clip-sound.test.mjs'), 'smoke runs clip-sound already');
console.log('CHECK TOOLS TEST PASS');
