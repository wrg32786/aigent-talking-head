// A card keeps the height it was given (kit/overlay.html layoutPass). A card's y is a share of the frame, a title's is in pixels. The layout
// read both as pixels, so feature cards at y 0.58 were moved to pixel 1 and cut off by the top edge.
// Run: node --test test/card-height.test.mjs   (needs Chrome; skips without)
import test from 'node:test';
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const KIT = join(dirname(dirname(fileURLToPath(import.meta.url))), 'kit');
const { findChrome } = await import('../kit/chrome.mjs'); let chrome = null; try { chrome = findChrome(); } catch { /* no Chrome here */ }

test('a card with a height of its own is drawn there, and a title still reads its height in pixels', { skip: !chrome && 'no Chrome' }, t => {
  const d = mkdtempSync(join(tmpdir(), 'card-height-')); t.after(() => rmSync(d, { recursive: true, force: true }));
  const flips = [
    { start: 0, end: 3, mode: 32, y: 0.58, authoredBox: true, text: 'Results vary', items: 'Ben;Tyler;Amanda', details: 'One;Two;Three', glyph: 'star' },
    { start: 4, end: 7, mode: 15, y: 0.4, authoredBox: true, text: 'It paid for itself in a week' },
    { start: 8, end: 11, mode: 7, y: 760, size: 190, authoredBox: true, place: 'above', phrase: true, snap: false, text: 'FIELD', key: 'FIELD', build: 'word' },
  ];
  writeFileSync(join(d, 'cut.json'), '{"segs":[]}');
  writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ runningCaptions: false, flips }) + ';\n');
  execFileSync(process.execPath, [join(KIT, 'render.mjs'), '12', '2,6,10'], { cwd: d, env: { ...process.env, THEME: 'neutral' }, stdio: 'pipe' });
  const at = JSON.parse(readFileSync(join(d, 'layout.json'), 'utf8')).elements;
  for (const [mode, want] of [[32, 0.58 * 1920], [15, 0.4 * 1920], [7, 760]]) {
    const e = at.find(x => x.mode === mode), box = e.final || e.box, mid = (box.y0 + box.y1) / 2;
    assert.ok(Math.abs(mid - want) < 70, `mode ${mode}: its middle is at ${Math.round(mid)} px, wanted about ${Math.round(want)}`);
  }
});
