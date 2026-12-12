// A title or graphic ends on its nearest frame (kit/overlay.html flip, row 1ebb251f). Its last 0.05 s faded out, about one frame at 24 fps, so an end
// that fell between two frames left a faint copy on the frame before it: take 1's titles at frames 78, 122, 350, 473 and 641 (10 to 35 percent) and its
// ChatGPT logo at 121, seen by Pheme's frame review (12-11).
// Run: node --test test/flip-end-frame.test.mjs   (needs Chrome; skips without)
import test from 'node:test';
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const KIT = join(dirname(dirname(fileURLToPath(import.meta.url))), 'kit'), d = mkdtempSync(join(tmpdir(), 'flip-end-'));
const { findChrome } = await import('../kit/chrome.mjs'); let chrome = null; try { chrome = findChrome(); } catch { /* no Chrome here */ }
test.after(() => rmSync(d, { recursive: true, force: true }));

test('a title whose end falls between frames is whole on the frame before and gone on the next, with no faint copy', { skip: !chrome && 'no Chrome' }, async () => {
  // take 1's "You've asked ChatGPT questions": ends at 5.091 s, frame 122.18
  writeFileSync(join(d, 'cut.json'), '{"segs":[]}');
  writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ flips: [{ start: 3.291, end: 5.091, mode: 7, phrase: true, snap: false, text: 'You asked ChatGPT', key: 'ChatGPT', build: 'line' }] }) + ';\n');
  execFileSync(process.execPath, [join(KIT, 'render.mjs'), '6', '1,3'], { cwd: d, encoding: 'utf8', env: { ...process.env, THEME: 'neutral' }, stdio: ['ignore', 'pipe', 'pipe'] });
  const { chromium } = await import('playwright-core'), b = await chromium.launch({ executablePath: chrome });
  try {
    const p = await b.newPage(); await p.goto(pathToFileURL(join(d, 'overlay.html')).href); await p.waitForFunction(() => window.__ready === true, null, { timeout: 20000 });
    const ink = f => p.evaluate(t => { window.seek(t); const c = document.getElementById('c'), a = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let s = 0; for (let i = 3; i < a.length; i += 4) s += a[i]; return s; }, f / 24);
    const [before, at] = [await ink(121), await ink(122)];
    assert.ok(before > 0, 'the title is up on frame 121');
    assert.strictEqual(at, 0, `frame 122 has ${Math.round(100 * at / before)} percent of the title left`);
  } finally { await b.close(); }
});
