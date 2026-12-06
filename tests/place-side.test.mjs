// A line beside the head is sized from the face at its own moment (fleet 24, 40; brief26 C4, kit/place-side.cjs): the room came from one fixed head
// box for the whole reel and a side caption was capped at 1.7 times the caption size (about 99 px), so "LIVE CALLS every week" beside a head with
// 320 px of room drew as a sliver, and a wide room still drew small words. Now a side caption may grow to 3 times the caption size, its room follows
// the face track, and a line that would be drawn under 60% of its own size goes to the chest band, which layout.json says ("place").
// Run: node tests/place-side.test.mjs   (the drawn part needs Chrome; it says so and skips without it)
import assert from 'assert';
import { execFileSync } from 'child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), KIT = join(dirname(dirname(fileURLToPath(import.meta.url))), 'kit'), PS = require('../kit/place-side.cjs');
const d = mkdtempSync(join(tmpdir(), 'place-side-')); let n = 0; const t = async (name, fn) => { if (await fn() === 'skip') return; n++; console.log('ok ' + name); };
try {
  await t('the rule: room from the face then, a caption up to 3 times the caption size, under 60% of its own size is too small', () => {
    const narrow = { x0: 330, y0: 520, x1: 750, y1: 1000 }, wide = { x0: 100, y0: 520, x1: 420, y1: 1000 };
    assert.ok(PS.room('right', wide, 70) > PS.room('right', narrow, 70) + 300);
    assert.strictEqual(PS.spec('right', { kind: 'K' }, 'K', wide, 76, 70).P.max, 228);
    assert.ok(PS.tooSmall(50, 100) && !PS.tooSmall(70, 100) && !PS.tooSmall(0, 100));
  });
  const { findChrome } = await import('../kit/chrome.mjs'); let chrome = null; try { chrome = findChrome(); } catch { /* no Chrome here */ }
  await t('as drawn: a squeezed side line goes to the chest band and says so, a wide room is not capped small, and the room follows the face', () => {
    if (!chrome) { console.log('skip: no Chrome for the drawn lines'); return 'skip'; }
    // the face sits in the middle for 6 s, then at the left
    const mid = [330, 520, 750, 1000], left = [100, 520, 420, 1000], zones = [...Array(48).fill(mid), ...Array(40).fill(left)];
    const line = (a, s, hero, place) => ({ start: a, end: a + 2.3, mode: 0, text: s, words: s.split(' ').map((w, i) => [+(a + i * 0.3).toFixed(2), +(a + i * 0.3 + 0.28).toFixed(2), w]), hero, place });
    writeFileSync(join(d, 'cut.json'), '{"segs":[]}');
    writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ captionStyle: 'kinetic', fonts: 'theme', faceTrack: { fps: 8, zones }, flips: [line(0.2, 'LIVE CALLS every week', [0, 1], 'right'), line(3.0, 'a big WIN', [2], 'right'), line(6.3, 'a big WIN', [2], 'right')] }) + ';\n');
    execFileSync(process.execPath, [join(KIT, 'render.mjs'), '9', '1.5'], { cwd: d, stdio: 'pipe', env: { ...process.env, THEME: 'aigent', TEXTCHECK: '0', FACECHECK: '0' } });
    const L = JSON.parse(readFileSync(join(d, 'layout.json'), 'utf8')).elements, [live, before, wide] = [0.2, 3.0, 6.3].map(s => L.find(e => e.start === s)), h = e => e.final.y1 - e.final.y0;
    assert.deepStrictEqual([live.place && live.place.asked, live.place && live.place.drawn], ['right', 'chest'], JSON.stringify(live));
    assert.ok(live.final.x1 - live.final.x0 > 320 && live.final.y0 > 1000, `on the chest band, not a sliver: ${JSON.stringify(live.final)}`);
    assert.ok(!wide.place && wide.final.x0 > 420 && wide.final.y1 - wide.final.y0 > 220, `beside the head on the wide side, bigger than the old cap: ${JSON.stringify(wide.final)}`);
    assert.ok((before.place && before.place.drawn === 'chest') || h(before) < h(wide) * 0.8, `the same line beside the face before it moved has less room: ${JSON.stringify(before)}`);
  });
  console.log(`\n${n} side placement tests passed`);
} finally { rmSync(d, { recursive: true, force: true }); }
