// In: a small sentence caption on a face, a long sentence, and measured frames.
// Out: assertions on the actual drawn words and the storyboard legibility flag.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import CF from '../kit/caption-floor.cjs';
import { CHECKS } from '../kit/word-checks.mjs';
import { findChrome } from '../kit/chrome.mjs';

assert.equal(CF.XH, 28);
assert.equal(CHECKS.CaptionFloor, 'caption-floor.cjs');
const check = CF.start({ fps: 10, xh: q => q.height });
const sample = (f, height, style = 'classic') => check.frame(f, f / 10,
  [{ el: 'sample', kind: 'caption', style, from: 0, w: 'seeds', alpha: 1, height }]);
sample(0, 20); // an entrance
sample(1, 28);
sample(2, 28);
for (let f = 3; f <= 7; f++) sample(f, 21);
sample(8, 29);
sample(9, 18, 'kinetic');
const [flag, ...other] = check.end();
assert.equal(other.length, 0);
assert.deepEqual([flag.check, flag.at, flag.end, flag.words], ['too small', .3, .8, ['seeds']]);
assert.match(flag.what, /21 px.*28 px/);
console.log('ok sustained undersize is flagged even when earlier frames passed');
for (const style of ['one-word', 'oneword', 'kinetic']) {
  const audit = CF.start({fps: 10, xh: q => q.height});
  for (let f = 0; f < 4; f++) audit.frame(f, f/10, [{el: style, style, kind: 'caption', w: 'moss', height: 18, alpha: 1}]);
  assert.equal(audit.end()[0]?.check, 'too small', style);
}

try { findChrome(); } catch { console.log('no Chrome for drawn captions'); process.exit(0); }
const dir = mkdtempSync(join(tmpdir(), 'caption-floor-'));
try {
  const long = 'our garden grows more herbs when we water the soil around the roots';
  const flips = ['our roses', long, 'more moss'].map((text, i) => ({ start: i + .1, end: i + 1, mode: 0, text }));
  for (const [i, style] of ['one-word', 'oneword', 'kinetic'].entries()) {
    flips.push({ start: i + 3.1, end: i + 4, mode: 0, text: 'our moss', style });
  }
  flips.push({start: 6.1, end: 7, mode: 39, scene: 'ref-caption', text: 'moss', html: '<b>{{text}}</b>',
    css: 'b{display:block;text-align:center;font:24px Arial}', x: .1, y: .7, w: .8, h: .06, layer: 'front'});
  const caps = { captionStyle: 'classic', captionSize: 'small', fontRoles: { small: 'inter-tight' },
    theme: {fonts: {caption: {size: 36}}},
    faceTrack: { fps: 8, zones: Array(56).fill([330, 1280, 750, 1700, 600]) }, flips };
  writeFileSync(join(dir, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify(caps));
  writeFileSync(join(dir, 'cut.json'), '{"segs":[]}');
  execFileSync(process.execPath, [fileURLToPath(new URL('../kit/render.mjs', import.meta.url)), '7'], {
    cwd: dir, env: { ...process.env, THEME: 'neutral', SHOWN: 'only', TEXTCHECK: '0', FACECHECK: '0', WORDCHECK: '0' }
  });
  const read = f => JSON.parse(readFileSync(join(dir, f)));
  const flags = read('textflags.json').flags.filter(f => ['too small', 'cut off', 'on the face'].includes(f.check));
  assert.deepEqual(flags, []);
  const words = read('shown.json').words;
  const ours = words.filter(w => w.w === 'our' && w.at < 3);
  assert.equal(ours.length, 2);
  assert.ok(ours.every(w => w.px >= CF.XH - 1 && w.px < 36), JSON.stringify(ours));
  assert.ok(long.split(' ').every(w => words.some(q => q.at === 1.1 && q.w === w)));
  for (const flip of flips.slice(3)) assert.ok(words.some(q => q.at === flip.start && q.w.toLowerCase() === 'moss'), flip.style);
  assert.ok(words.every(w => w.box[0] >= 0 && w.box[0] + w.box[2] <= 1), 'even long sentences fit the picture');
  console.log('ok small captions keep their x-height, fit the frame and clear the face');
} finally { rmSync(dir, { recursive: true, force: true }); }
