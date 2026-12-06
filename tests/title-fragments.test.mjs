// In: timed, multi-line titles with stagger, drop, typing and slide entrances.
// Out: every readable draw is a complete word. A single damaged frame reaches Studio's text flags.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import { findChrome } from '../kit/chrome.mjs';
import { checkWords } from '../kit/word-checks.mjs';
import TextCheck from '../kit/text-check.cjs';

const sample = { kind: 'title', el: 'title-1', start: 1, w: 'WIN', expected: 'WINTER', say: ['win', 'winter'],
  alpha: 1, box: { x: 80, y: 120, w: 90, h: 70, px: 70 } };
function flag(word) {
  const check = TextCheck.start({ fps: 60 });
  check.frame(60, 1, [word]);
  return check.end();
}
assert.equal(flag(sample)[0].check, 'partial word', 'a prefix can also be a real word elsewhere in the title');
assert.equal(flag({ ...sample, w: 'WINTER' }).length, 0);
assert.equal(flag({ ...sample, kind: 'caption' }).length, 0);
assert.equal(flag({ ...sample, box: { ...sample.box, px: 5 } }).length, 0);
assert.equal(flag({ ...sample, w: 'WINTER', box: { ...sample.box, x: 1050 } })[0].check, 'cut off');

let chrome;
try { chrome = findChrome(); } catch { console.log('no Chrome for the title entrance frame checks'); process.exit(0); }
const dir = mkdtempSync(join(tmpdir(), 'title-fragments-'));
try {
  const flips = ['stagger-rise', 'drop', 'slide-left', 'typewriter', 'slam'].flatMap((entrance, i) =>
    ['phrase', 'lockup', 'solo'].map((path, j) => {
      const start = (i*3 + j) * 1.6;
      return { start, end: start + 1.5, mode: 7, entrance, text: 'WIN|WINTER', key: 'WIN WINTER', hero: 'WIN WINTER',
        ...(path === 'solo' ? { lockup: false } : path === 'phrase' ? {
          build: 'word', phrase: true, words: [[start, start+.2, 'WIN'], [start+.21, start+.6, 'WINTER']]
        } : {}) };
    }));
  const seconds = flips.at(-1).end;
  writeFileSync(join(dir, 'cut.json'), '{"segs":[]}');
  writeFileSync(join(dir, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({
    fonts: 'anton', titleLockup: 'full', titleFlicker: false, flips
  }));
  execFileSync(process.execPath, [join(import.meta.dirname, '../kit/render.mjs'), String(seconds)], {
    cwd: dir, env: { ...process.env, SHOWN: 'only', THEME: 'neutral', TEXTCHECK: '0', FACECHECK: '0' }
  });
  const words = JSON.parse(readFileSync(join(dir, 'shown.json'))).words;
  for (const f of flips) {
    const title = words.filter(w => w.at === f.start);
    assert.deepEqual(new Set(title.map(w => w.w)), new Set(['WIN', 'WINTER']), f.entrance);
    if (f.words) assert.ok(title.find(w => w.w === 'WINTER').a / 24 >= f.words[1][0]);
    if (f.lockup === false && f.entrance === 'typewriter')
      assert.ok(title.find(w => w.w === 'WINTER').a / 24 - f.start < .3, 'the first line sets when the second starts');
  }
  const browser = await chromium.launch({ executablePath: chrome });
  try {
    const page = await browser.newPage();
    await page.goto(pathToFileURL(join(dir, 'overlay.html')).href);
    await page.waitForFunction(() => window.__ready);
    const bad = await page.evaluate(seconds => {
      const bad = [];
      window.__shown(seconds, 60, (frame, t, words) => {
        for (const q of words) if (q.box.px >= 28 && q.alpha >= .35 && (!['WIN', 'WINTER'].includes(q.w) ||
          q.box.x < -1 || q.box.x + q.box.w > 1081)) bad.push([frame, q.w]);
      });
      return bad;
    }, seconds);
    assert.deepEqual(bad, [], 'even between the 24 fps samples, every readable word is whole');
    // Damage exactly one real draw. The correct word is up again on the next frame and shown.json
    // merges the prefix, but the frame check must still flag it with the intended word and time.
    await page.evaluate(() => {
      const proto = CanvasRenderingContext2D.prototype, draw = proto.fillText;
      let caught = false;
      proto.fillText = function (text, ...args) {
        if (!caught && window.__rec?.expected === 'WINTER' && text === 'WINTER' && this.globalAlpha > .6) {
          caught = true;
          return draw.call(this, 'WIN', ...args);
        }
        return draw.call(this, text, ...args);
      };
    });
    const { flags } = await checkWords(page, { seconds: 1.5, fps: 24 });
    const fragments = flags.filter(f => f.check === 'partial word');
    assert.equal(fragments.length, 1);
    assert.ok(fragments[0].end - fragments[0].at < .051);
    assert.match(fragments[0].what, /"WIN".*"winter"/i);
  } finally { await browser.close(); }
  console.log('ok whole title entrances at 24 and 60 fps, a single truncated draw reaches the judge');
} finally { rmSync(dir, { recursive:true, force:true }); }
