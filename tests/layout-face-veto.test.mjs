// A graphic is never slid onto the face (fleet 30, brief26 C2): a scene past the Reels safe edge was slid 191 px left by the safe-area fit, onto the
// face, and nothing was said. kit/safe-fit.cjs offFace(): when the move puts more of a graphic on the eyes than it had, it shrinks where it stands,
// else goes to the other side of the face, else under the chin (no smaller than 60%), else it is left out, and the render log says which.
// Run: node tests/layout-face-veto.test.mjs   (the drawn part needs Chrome; it says so and skips without it)
import assert from 'assert';
import { execFileSync } from 'child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), KIT = join(dirname(dirname(fileURLToPath(import.meta.url))), 'kit'), SF = require('../kit/safe-fit.cjs'), SA = require('../kit/safe-areas/index.cjs');
const d = mkdtempSync(join(tmpdir(), 'face-veto-')); let n = 0; const t = async (name, fn) => { if (await fn() === 'skip') return; n++; console.log('ok ' + name); };
const meets = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1, moved = (b, k) => ({ x0: k.cx + (b.x0 - k.cx) * k.s + k.dx, x1: k.cx + (b.x1 - k.cx) * k.s + k.dx, y0: k.cy + (b.y0 - k.cy) * k.s + k.dy, y1: k.cy + (b.y1 - k.cy) * k.s + k.dy });
try {
  await t('the rule: a move onto the eyes is turned down for a place off them; a move that keeps off, or a box already there, stays', () => {
    const R = { x0: 60, x1: 950, y0: 220, y1: 1500 }, Z = { x0: 520, x1: 860, y0: 500, y1: 836 }, raw = { x0: 870, y0: 600, x1: 1270, y1: 900 };
    const k = SF.offFace({ raw, k: { cx: 1070, cy: 750, dx: -320, dy: 0, s: 1 }, R, Z }), B = moved(raw, k);
    assert.ok(!meets(B, Z) && B.x0 >= R.x0 - 1 && B.x1 <= R.x1 + 1, JSON.stringify(B));
    const keep = { cx: 200, cy: 350, dx: 10, dy: 0, s: 1 }; assert.strictEqual(SF.offFace({ raw: { x0: 100, y0: 300, x1: 300, y1: 400 }, k: keep, R, Z }), keep);
    assert.strictEqual(SF.offFace({ raw: { x0: 700, y0: 520, x1: 1200, y1: 900 }, k: { cx: 950, cy: 710, dx: -250, dy: 0, s: 1 }, R: { x0: 60, x1: 950, y0: 220, y1: 960 }, Z: { x0: 100, x1: 1000, y0: 300, y1: 900 } }), null, 'nothing fits: left out, and the caller says so');
  });
  const { findChrome } = await import('../kit/chrome.mjs'); let chrome = null; try { chrome = findChrome(); } catch { /* no Chrome here */ }
  await t('as drawn: a sticker past the Reels safe edge does not land on the face, and the log says where it went', () => {
    if (!chrome) { console.log('skip: no Chrome for the layout pass'); return 'skip'; }
    const face = [520, 500, 860, 980], eyes = { x0: 520, x1: 860, y0: 500, y1: 500 + 480 * 0.7 };
    writeFileSync(join(d, 'cut.json'), '{"segs":[]}');
    writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ captionStyle: 'kinetic', fonts: 'theme', safeFrame: SA.frame(), faceTrack: { fps: 8, zones: Array(40).fill(face) }, faceTop: 500, faceBottom: 980, flips: [{ start: 0.3, end: 3, text: '42%', sub: 'more reach', mode: 13, x: 0.9, y: 0.36 }] }) + ';\n');
    const log = execFileSync(process.execPath, [join(KIT, 'render.mjs'), '3.5', '1.5'], { cwd: d, encoding: 'utf8', env: { ...process.env, THEME: 'aigent', TEXTCHECK: '0', FACECHECK: '0', BOXES_AT: '1,2' } });
    const el = JSON.parse(readFileSync(join(d, 'layout.json'), 'utf8')).elements.find(e => e.text === '42%'), drawn = JSON.parse(readFileSync(join(d, 'boxes.json'), 'utf8')).flatMap(m => m.boxes).filter(b => b.text === '42%');
    assert.ok(el.box.x1 > 1080, 'it starts partly off the frame: ' + JSON.stringify(el.box));
    assert.ok(drawn.length === 2 && drawn.every(b => !meets(b.box, eyes)), 'drawn off the eyes: ' + JSON.stringify(drawn.map(b => b.box)));
    assert.match(log, /"42%" moved \d+ px left at 0\.30 s/);
  });
  console.log(`\n${n} face veto tests passed`);
} finally { rmSync(d, { recursive: true, force: true }); }
