// A page on the split and the titles (kit/split-cards.cjs, kit/overlay.html). lap4a: the agent set AIGENT ACADEMY big, in front, while the Skool page was up on
// the top half, and it never showed: every title waited for the page, as for a card over the whole frame. Now a title that was up before the page hands over
// to it, and one that comes with the page or after it is drawn, off the panel; a card over the whole frame still holds every title.
// Run: node tests/split-cards.test.mjs   (the frames need Chrome; part of npm run check)
import assert from 'assert';
import { execFileSync } from 'child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit'), SC = require('../kit/split-cards.cjs'), work = mkdtempSync(join(tmpdir(), 'split-cards-'));
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const page = { at: 1, dur: 3, card: true, split: 'top', panel: [0, 0, 1080, 960] }, full = { at: 5, dur: 2, card: true };
try {
  await t('a page on the split holds back the title that was up before it, not one that comes with it or after; a card over the whole frame holds every title', () => {
    assert.deepStrictEqual([SC.holds(page, 0.2), SC.holds(page, 0.9), SC.holds(page, 1.5), SC.holds(full, 5.5)], [true, false, false, true]);
    assert.deepStrictEqual([SC.held([page, full], 0.2, 2), SC.held([page, full], 1.5, 2), SC.held([page, full], 1.5, 5.5), SC.held([page], 0.2, 4.2)], [true, false, true, false]);
    assert.deepStrictEqual(SC.off([page, full], 0.2, 0.2, 8), [[0.2, 1], [4, 5], [7, 8]]); assert.deepStrictEqual(SC.off([page, full], 1.5, 1.5, 8), [[1.5, 5], [7, 8]]);
    assert.deepStrictEqual(SC.panels([page, full]).map(p => [p.box, p.s, p.e]), [[{ x0: 0, y0: 0, x1: 1080, y1: 960 }, 1, 4]], 'only the split has a panel to keep off');
  });
  await t('the panel of a page on the split goes to the page with its time (lockover.js)', async () => {
    const OF = await import('../kit/overlay-files.mjs'), L = OF.lockoverDoc({ inserts: [{ file: 'pages/page-x.jpg', place: 'top', at: 1, dur: 3, card: true, y: 1430 }, { file: 'clip.mp4', place: 'top', at: 6, dur: 2 }] });
    assert.deepStrictEqual(L.inserts.map(s => [s.at, s.split, s.card || false, s.panel || null]), [[1, 'top', true, [0, 0, 1080, 960]], [6, 'top', false, null]]);
    assert.ok(readFileSync(join(KIT, 'overlay-files.mjs'), 'utf8').includes("'split-cards.cjs'"), 'the page has the rule');
  });
  await t('lap4a: the page on two spots one after the other is one shot, so it never blinks off between them (0:08.6 to 0:08.8); another picture, or a real gap, stays two', async () => {
    const { applyLane } = await import('../kit/studio/broll-run.mjs'), b = join(work, 'lane'); mkdirSync(b); const pic = join(b, 'skool-page.jpg'), other = join(b, 'elk.jpg'); writeFileSync(pic, 'x'); writeFileSync(other, 'x');
    const lane = ins => { const cut = { segs: [] }; applyLane({ cut, caps: { flips: [] }, rplan: null, plan: { inserts: ins, skipped: [] }, build: b }); return cut.inserts.map(x => [x.at, +(+x.at + +x.dur).toFixed(2), x.file, (x.fx || {}).in || null, (x.fx || {}).out || null]); };
    const a = { file: pic, at: 7.04, dur: 1.6, in: 0, place: 'top', image: true, beat: 3, fx: { motion: 'still', in: 'fade', out: 'pop' } }, c = { file: pic, at: 8.84, dur: 1, in: 0, place: 'top', image: true, beat: 4, fx: { in: 'cut', out: 'cut' } };
    assert.deepStrictEqual(lane([a, c]), [[7.04, 9.84, 'skool-page.jpg', 'fade', 'cut']], 'one shot, from the first in to the last out');
    assert.strictEqual(lane([a, { ...c, file: other }]).length, 2, 'another picture after it is a cut'); assert.strictEqual(lane([a, { ...c, at: 9.5 }]).length, 2, 'a real gap stays');
  });
  let chrome = true; try { (await import('../kit/chrome.mjs')).findChrome(); } catch { chrome = false; console.log('skipped: no Chrome to draw frames with'); }
  if (chrome) await t('on the frames, lap4a: the title up before the page leaves when it comes; a title and a word pile that come with it stand under the panel, never on it', () => {
    const d = join(work, 'f'); mkdirSync(d); const at = (text, from) => text.split(' ').map((w, i) => [+(from + i * 0.3).toFixed(2), +(from + i * 0.3 + 0.25).toFixed(2), w]);
    writeFileSync(join(d, 'cut.json'), JSON.stringify({ segs: [], inserts: [{ file: 'pages/page-the-academy.jpg', place: 'top', at: 1, dur: 3, card: true, y: 1500, page: { name: 'The Academy' } }] }));
    const flips = [{ start: 0.2, end: 1.6, mode: 7, text: 'Mike and I set|the direction', key: 'direction', phrase: true, snap: false, build: 'word', words: at('Mike and I set the direction', 0.2) },
      { start: 1.5, end: 2.6, mode: 7, text: 'THE ACADEMY', key: 'THE ACADEMY', phrase: true, snap: false, build: 'word', layer: 'front', words: at('THE ACADEMY', 1.5) },
      { start: 2.7, end: 3.9, mode: 7, text: 'teach this and more', key: 'teach', phrase: true, snap: false, build: 'pile', each: [{ i: 1, n: 1, size: 'huge', place: 'above' }], words: at('teach this and more', 2.7) }];
    writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ captionStyle: 'classic', fonts: 'anton', faceTrack: { fps: 8, zones: Array.from({ length: 40 }, () => [400, 1000, 680, 1330, 890]) }, flips }) + ';\n');
    execFileSync(process.execPath, [join(KIT, 'render.mjs'), '4.5'], { cwd: d, stdio: 'pipe', env: { ...process.env, THEME: 'neutral', SHOWN: 'only', TEXTCHECK: '0', FACECHECK: '0', WORDCHECK: '0' } });
    const S = JSON.parse(readFileSync(join(d, 'shown.json'), 'utf8')), fr = s => Math.round(s * S.fps), of = a => S.words.filter(w => Math.abs(w.at - a) < 0.01);
    const first = of(0.2); assert.ok(first.length && first.every(w => w.b <= fr(1) + 1), `the title up before the page is gone when it comes: ${JSON.stringify(first.map(w => [w.w, w.a, w.b]))}`);
    for (const a of [1.5, 2.7]) {
      const ws = of(a), up = ws.filter(w => w.b > fr(a + 0.4)); assert.ok(up.length >= (a === 1.5 ? 2 : 1), `the title of ${a} s shows while the page is up: ${JSON.stringify(ws.map(w => [w.w, w.a, w.b]))}`);
      for (const w of up) assert.ok(w.box[1] * 1920 >= 960 - 4, `"${w.w}" stands under the panel, not on it: its top at ${Math.round(w.box[1] * 1920)} px`);
    }
  });
  // lap5c: the page's name and stars, set by hand over the strip (a locked title), stood half on the page: across the top edge of the page's own picture
  const bakery = { panel: [0, 0, 1080, 960], pic: [0, 312, 1080, 859] }, R = { y0: 250, y1: 1490 };
  await t('lap5c: a title stands wholly on the page on the split or wholly off it, never across one of its edges; the shortest move, never onto the face', async () => {
    assert.strictEqual(SC.edge({ x0: 54, x1: 1026, y0: 263, y1: 467 }, [bakery], R), 57, 'across the top of the page: onto it, the one place it fits');
    assert.strictEqual(SC.edge({ x0: 54, x1: 1026, y0: 330, y1: 500 }, [bakery], R), 0, 'wholly on the page already');
    assert.strictEqual(SC.edge({ x0: 54, x1: 1026, y0: 1000, y1: 1200 }, [bakery], R), 0, 'wholly under the panel already');
    assert.strictEqual(SC.edge({ x0: 200, x1: 900, y0: 900, y1: 1100 }, [bakery], R), 68, 'across the panel\'s lower edge: under it, the shorter move');
    assert.strictEqual(SC.edge({ x0: 200, x1: 900, y0: 900, y1: 1100 }, [bakery], R, { x0: 400, x1: 700, y0: 1000, y1: 1350 }), -249, 'but never onto the face: up onto the page');
    assert.strictEqual(SC.edge({ x0: 54, x1: 1026, y0: 200, y1: 900 }, [bakery], R), 0, 'too tall for any one place: left for the check of the render to say');
    const OF = await import('../kit/overlay-files.mjs'), L = OF.lockoverDoc({ inserts: [{ file: 'pages/page-b.jpg', place: 'top', at: 1, dur: 3, card: true, pic: [0, 312, 1080, 859] }] });
    assert.deepStrictEqual(L.inserts[0].pic, [0, 312, 1080, 859], 'where the page\'s picture lies goes to the overlay page with its panel');
  });
  if (chrome) await t('on the frames, lap5c: a title set by hand across the page\'s top edge is drawn wholly on the page', () => {
    const d = join(work, 'g'); mkdirSync(d);
    writeFileSync(join(d, 'cut.json'), JSON.stringify({ segs: [], inserts: [{ file: 'pages/page-bakery.jpg', place: 'top', at: 1, dur: 3, card: true, pic: [0, 312, 1080, 859], y: 1500, page: { name: 'Bright IDEA Bakery' } }] }));
    const flips = [{ start: 1.6, end: 3.8, mode: 7, text: 'Bright IDEA Bakery|4.9 stars', key: '4.9 stars', phrase: true, snap: false, build: 'word', lock: { at: [0.5, 0.19], width: 0.9 }, words: [[1.6, 1.9, 'Bright'], [1.9, 2.2, 'IDEA'], [2.2, 2.5, 'Bakery']] }];
    writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ captionStyle: 'classic', fonts: 'anton', faceTrack: { fps: 8, zones: Array.from({ length: 40 }, () => [400, 1000, 680, 1330, 890]) }, flips }) + ';\n');
    execFileSync(process.execPath, [join(KIT, 'render.mjs'), '4.5'], { cwd: d, stdio: 'pipe', env: { ...process.env, THEME: 'neutral', SHOWN: 'only', TEXTCHECK: '0', FACECHECK: '0', WORDCHECK: '0' } });
    const S = JSON.parse(readFileSync(join(d, 'shown.json'), 'utf8')), ws = S.words.filter(w => Math.abs(w.at - 1.6) < 0.01 && w.b > Math.round(2.6 * S.fps));
    assert.ok(ws.length >= 3, JSON.stringify(S.words.map(w => [w.w, w.a, w.b])));
    const y0 = Math.min(...ws.map(w => w.box[1] * 1920)), y1 = Math.max(...ws.map(w => (w.box[1] + w.box[3]) * 1920));
    assert.ok((y0 >= 312 - 2 && y1 <= 960 + 2) || y1 <= 312 + 2, `the title stands wholly on the page or wholly off it: rows ${Math.round(y0)} to ${Math.round(y1)}, the page from 312`);
  });
  console.log(`\nsplit cards: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
