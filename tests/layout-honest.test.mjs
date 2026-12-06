// The layout pass says what it did (fleet 41, brief26 C1): it hid "people TYPE" for 1.3 s and moved a title 290 px, and the render log said only how
// many. kit/layout-report.cjs makes one plain line per hide (its seconds), per move over 40 px (how far, which way, why) and per line sent to the chest
// band; kit/render.mjs prints each, and the count it prints is the number of lines.
// Run: node tests/layout-honest.test.mjs   (the drawn part needs Chrome; it says so and skips without it)
import assert from 'assert';
import { execFileSync } from 'child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), KIT = join(dirname(dirname(fileURLToPath(import.meta.url))), 'kit'), LR = require('../kit/layout-report.cjs'), X = require('../kit/exports.cjs');
const d = mkdtempSync(join(tmpdir(), 'layout-honest-')); let n = 0; const t = async (name, fn) => { if (await fn() === 'skip') return; n++; console.log('ok ' + name); };
try {
  await t('one plain line per hide, per move over 40 px and per line sent to the chest band; a small move is no line', () => {
    const L = { elements: [
      { kind: 'caption', start: 12.3, end: 14.5, text: 'people TYPE', action: 'hide', hide: [[12.3, 14.1]] },
      { kind: 'title', start: 2.2, end: 4, text: 'stop sounding like everyone', action: 'safe-area', move: { dx: 0, dy: -290, s: 1 } },
      { kind: 'caption', start: 5, end: 6, text: 'a nudge', action: 'shift', move: { dx: 0, dy: 12, s: 1 } },
      { kind: 'caption', start: 7, end: 9, text: 'LIVE CALLS every week', action: 'none', place: { asked: 'right', drawn: 'chest', share: 0.39 } },
      { kind: 'caption', start: 9, end: 11, text: 'off the face', action: 'face', move: { dx: 0, dy: 180, s: 0.8 } }] };
    const l = LR.lines(L).map(x => x.line);
    assert.deepStrictEqual(l, [
      '"stop sounding like everyone" moved 290 px up at 2.20 s, to stay inside the frame\'s safe area.',
      '"LIVE CALLS every week" at 7.00 s is on the chest band, not right of the head: there it would be 39% of its size.',
      '"off the face" moved 180 px down at 9.00 s, at 80% of its size, off the face.',
      '"people TYPE" hidden 12.30 to 14.10 s, while a graphic that fills the frame shows the same words. Move the graphic, or say the line another way.']);
  });
  const { findChrome } = await import('../kit/chrome.mjs'); let chrome = null; try { chrome = findChrome(); } catch { /* no Chrome here */ }
  await t('as drawn: the render log prints each line, and its count is the number of lines', () => {
    if (!chrome) { console.log('skip: no Chrome for the layout pass'); return 'skip'; }
    const words = (a, s) => s.split(' ').map((w, i) => [+(a + i * 0.3).toFixed(2), +(a + i * 0.3 + 0.28).toFixed(2), w]);
    writeFileSync(join(d, 'cut.json'), '{"segs":[]}');
    writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ captionStyle: 'kinetic', fonts: 'theme', exportFrame: X.frameOf('feed45'), faceTrack: { fps: 8, zones: Array(40).fill([330, 520, 750, 1000]) },
      flips: [{ start: 0.2, end: 2, mode: 7, text: 'stop sounding like everyone', key: 'everyone', y: 1700 }, { start: 2.5, end: 4.5, mode: 0, text: 'LIVE CALLS every week', words: words(2.5, 'LIVE CALLS every week'), hero: [0, 1], place: 'right' }] }) + ';\n');
    const log = execFileSync(process.execPath, [join(KIT, 'render.mjs'), '5', '1'], { cwd: d, encoding: 'utf8', env: { ...process.env, THEME: 'aigent', TEXTCHECK: '0', FACECHECK: '0' } });
    const m = /layout: (\d+) things? moved, hidden or sent elsewhere \(layout\.json\):\n((?:  .*\n)*)/.exec(log); assert.ok(m, log);
    const printed = m[2].trim().split('\n'); assert.strictEqual(+m[1], printed.length, m[0]);
    assert.ok(printed.some(x => /"stop sounding like everyone" moved \d+ px up at 0\.20 s, to stay inside the frame's safe area/.test(x)) && printed.some(x => /"LIVE CALLS every week" at 2\.50 s is on the chest band, not right of the head/.test(x)), printed.join('\n'));
  });
  console.log(`\n${n} honest layout tests passed`);
} finally { rmSync(d, { recursive: true, force: true }); }
