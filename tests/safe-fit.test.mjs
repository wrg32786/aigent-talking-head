// The one frame of an export and its app (kit/safe-fit.cjs). Studio lays every video out for the Reels export, whose own margins start 220 px from the top, and
// in Loop 4c titles stood where the app has its top bar. That layout now leaves no less room than the app the video is posted on (kit/safe-areas) on any edge,
// and has its button column. It took the place of the 230 px minimum that stood in for it (kit/safe-floor.cjs): the frames drawn here are the ones of that test.
// Run: node tests/safe-fit.test.mjs   (the frames need Chrome; part of npm run check)
import assert from 'assert';
import { execFileSync } from 'child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), KIT = join(dirname(dirname(fileURLToPath(import.meta.url))), 'kit'), work = mkdtempSync(join(tmpdir(), 'safefit-'));
const SF = require('../kit/safe-fit.cjs'), SA = require('../kit/safe-areas/index.cjs'), X = require('../kit/exports.cjs'), LK = require('../kit/look.cjs'), { findChrome } = await import('../kit/chrome.mjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };

try {
  await t('a 9:16 export leaves no less room than the app on any edge and has its button column; a 4:5 or square post is a frame of its own', () => {
    const reels = SF.frame(X.frameOf('reels'), SA.frame());
    assert.deepStrictEqual([reels.name, reels.safe, reels.column], ['reels', { top: 250, bottom: 430, left: 65, right: 130 }, { width: 200, fromY: 960 }]);
    assert.ok(reels.safe.top >= 230 && reels.safe.bottom >= 420, 'the least Loop 4c asked for: 230 px at the top, and the band at the foot');
    // the app that was picked rules and the export only adds to it: TikTok picked in Studio, which still lays out for the Reels export
    const tt = SF.frame(X.frameOf('reels'), SA.frame('tiktok')); assert.deepStrictEqual([tt.safe, tt.column, tt.gridCrop], [{ top: 220, bottom: 480, left: 140, right: 140 }, { width: 300, fromY: 840 }, null]);
    for (const name of ['feed45', 'square']) assert.deepStrictEqual(SF.frame(X.frameOf(name), SA.frame()), X.frameOf(name), name);
    // one of the two alone is that one (a draft from before the rule keeps its export's margins), and neither is no frame
    assert.deepStrictEqual([SF.frame(null, SA.frame()), SF.frame(X.frameOf('reels'), undefined), SF.frame(undefined, null), SF.frame('reels', 'x')], [SA.frame(), X.frameOf('reels'), null, null]);
    assert.deepStrictEqual(X.frameOf('reels').safe, { top: 220, bottom: 420, left: 60, right: 120 }, 'the export presets themselves are as they were');
  });
  await t('the column step: what reaches below the top of the button column ends left of it, the opening title stays in the grid, the rest stays', () => {
    const F = SA.frame(), R = SA.rect(), box = (x0, y0, x1, y1) => ({ x0, y0, x1, y1 }), thing = (b, more) => ({ raw: b, box: b, xf: null, ...more });
    const low = SF.extra(F, R, thing(box(600, 1100, 950, 1300))); assert.ok(low && low.box.x1 <= 880 && low.xf.s === 1 && low.xf.dx === -70, JSON.stringify(low));
    assert.strictEqual(SF.extra(F, R, thing(box(600, 500, 950, 700))), null, 'above the column nothing moves');
    assert.strictEqual(SF.extra(F, R, thing(box(300, 1100, 880, 1300))), null, 'left of it neither');
    const wide = SF.extra(F, R, thing(box(65, 1100, 950, 1300))); assert.ok(wide && wide.xf.s < 1 && wide.xf.s >= 0.6 && wide.box.x1 <= 880.5 && wide.box.x0 >= 64.5, 'too wide for the room left of it: smaller, never under 60%: ' + JSON.stringify(wide));
    // TikTok has no grid, Instagram's is put on it here: only the opening title has to clear it
    const G = { ...SA.frame('tiktok'), gridCrop: SA.frame().gridCrop }, RT = SA.rect('tiktok'), top = box(300, 170, 700, 300);
    assert.strictEqual(SF.extra(G, RT, thing(top, { open: false })), null); assert.strictEqual(SF.extra(G, RT, thing(top, { open: true })).box.y0, 240);
  });
  await t('the frame of the app reaches the page through the look, and a look copied from a reel does not take it back', () => {
    const d = join(work, 'look'); mkdirSync(d); writeFileSync(join(d, 'cut.json'), '{"segs":[]}');
    writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ flips: [], safeFrame: SA.frame('tiktok') }) + ';\n');
    const o = LK.open(d); assert.deepStrictEqual(o.look.words.safeFrame, SA.frame('tiktok')); assert.ok(!('safeFrame' in o.caps), 'a drawer finds it in the look only');
    assert.ok(LK.WORDS.includes('safeFrame'), 'so tests/look-boundary and tests/module-boundaries hold every drawer and module to it');
    writeFileSync(join(d, 'look.json'), JSON.stringify({ from: 'reference', captions: {}, cut: {}, transitions: [] })); LK.seal(d);
    assert.deepStrictEqual(LK.open(d).look.words.safeFrame, SA.frame('tiktok'), 'sealed: the frame is still there');
  });
  let chrome = true; try { findChrome(); } catch { chrome = false; console.log('skipped: no Chrome to draw frames with'); }
  const draw = (flips, more = {}) => { const d = join(work, 'd' + Math.random().toString(36).slice(2)), words = f => f.text.split(/[ |]/).map((w, i) => [+(f.start + i * 0.15).toFixed(2), +(f.start + 0.13 + i * 0.15).toFixed(2), w]); mkdirSync(d); writeFileSync(join(d, 'cut.json'), '{"segs":[]}');
    writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ captionStyle: 'classic', captionPosition: 'bottom', fonts: 'anton', fontRoles: { hero: 'alumni-sans', small: 'alumni-sans', accent: 'protest-revolution', sub: 'alumni-sans' }, titleRoles: { caps: ['hero', 'accent', 'sub'] }, titleEntrance: 'none', titleFlicker: false, safeFrame: SA.frame(), ...more, flips: flips.map(f => ({ phrase: true, snap: false, words: words(f), ...f })) }) + ';\n');
    execFileSync(process.execPath, [join(KIT, 'render.mjs'), '9'], { cwd: d, stdio: 'pipe', env: { ...process.env, THEME: 'neutral', SHOWN: 'only', TEXTCHECK: '0', FACECHECK: '0', WORDCHECK: '0' } });
    return { L: JSON.parse(readFileSync(join(d, 'layout.json'), 'utf8')), W: JSON.parse(readFileSync(join(d, 'shown.json'), 'utf8')).words.map(w => ({ w: w.w, top: w.box[1] * 1920, foot: (w.box[1] + w.box[3]) * 1920, right: (w.box[0] + w.box[2]) * 1080, kind: w.kind })) }; };
  const FLIPS = [{ mode: 7, start: 0.2, end: 2, text: 'newsletter|never|missed a send', key: 'newsletter', lines: 'stack', wordEdit: true, build: 'line', place: 'above' }, { mode: 7, start: 2.2, end: 4, text: 'Back here', stack: 'italic-over', place: 'above', build: 'word' },
    { mode: 7, start: 4.2, end: 6, text: 'They write our|content', key: 'content', wordEdit: true, build: 'word', place: 'above' }, { mode: 0, start: 6.2, end: 8.5, text: 'and our business kept running' }];
  const R = SA.rect();
  if (chrome) for (const [how, more] of [['as Studio lays a video out, for the Reels export', { exportFrame: X.frameOf('reels') }], ['in a draft with no export', {}]]) await t(`on the frames, ${how}: a stack of three lines, a brush title, a title with a small line and a caption all stand inside the safe area of the app`, () => {
    const { L, W } = draw(FLIPS, more); assert.deepStrictEqual([L.safe.y0, L.safe.y1, L.safe.x0, L.safe.x1], [R.y0, R.y1, R.x0, R.x1], JSON.stringify(L.safe));
    assert.ok(W.length >= 14 && W.some(x => x.kind === 'caption'), JSON.stringify(W.map(x => x.w)));
    for (const x of W) assert.ok(x.top >= R.y0 - 6 && x.foot <= R.y1 + 6, `"${x.w}" stands from ${Math.round(x.top)} to ${Math.round(x.foot)}: the app's top bar ends at ${R.y0} and its caption area starts at ${R.y1}`);
    const top = Math.min(...W.map(x => x.top)); assert.ok(top >= R.y0 + SF.GAP - 8 && top < R.y0 + SF.GAP + 30, `the titles start under the top bar with room (${SF.GAP} px, Loop 4d had them touch it), and no further down than that: ${Math.round(top)}`);
  });
  if (chrome) await t('Loop 4d: a title is set under the top bar from the start, with room where the head leaves it, never set into the bar and pushed down onto the head', () => {
    // the face of the forest take: crown at 638. Titles were set round a middle 345 px down, so a title began in the bar and the pass pushed it down to touch it
    const face = { faceTrack: { fps: 8, zones: Array.from({ length: 40 }, () => [430, 695, 747, 1022, 638]) } }, { L, W } = draw([{ mode: 7, start: 0.2, end: 2.6, text: 'I spent two|weeks', key: 'weeks', place: 'above', build: 'word' }], { exportFrame: X.frameOf('reels'), ...face });
    const e = L.elements.find(x => x.kind === 'title'), top = Math.min(...W.filter(x => x.kind === 'title').map(x => x.top));
    assert.ok(!/safe-area/.test(e.action) && top >= R.y0 + SF.GAP - 8, `set inside, with room under the bar: ${Math.round(top)} (${e.action})`);
    assert.deepStrictEqual([SF.top(SA.frame(), { crown: 638, height: 300 }), SF.top(SA.frame(), { crown: 638, height: 400 }), SF.top(null)], [R.y0 + SF.GAP, R.y0, 70], 'a title that would reach the head with the room starts at the bar itself');
  });
  if (chrome) await t('a title whose words found their own spots keeps its place in the column step, and a plain title there ends left of the buttons', () => {
    const each = [{ i: 0, n: 1, size: 150, at: [0.3, 0.62] }, { i: 1, n: 1, size: 150, at: [0.72, 0.64] }], { L } = draw([{ mode: 7, start: 0.2, end: 2, text: 'AWAY TOO', build: 'pile', each }, { mode: 7, start: 3, end: 5, text: 'THE LONGEST BIG TITLE EVER', y: 1180 }]);
    const pile = L.elements.find(e => e.text === 'AWAY TOO'), plain = L.elements.find(e => e.text === 'THE LONGEST BIG TITLE EVER'), col = R.column;
    assert.ok(pile.box.x1 > col.x0 && pile.box.y1 > col.y0, 'the pile does reach into the column: ' + JSON.stringify(pile.box));
    assert.ok(!/safe-area/.test(pile.action) && ['x0', 'x1', 'y0', 'y1'].every(k => Math.abs(pile.final[k] - pile.box[k]) < 1), `its words were placed one by one, so the pass leaves them: ${pile.action} ${JSON.stringify(pile.final)}`);
    assert.ok(/safe-area/.test(plain.action) && plain.final.x1 <= col.x0 + 1, JSON.stringify(plain));
  });
  if (chrome) await t('words that find their own spots keep clear of the buttons by themselves: a cluster round the head and two piles', () => {
    const { L, W } = draw([{ mode: 7, start: 0.2, end: 2.5, text: 'two weeks away and back again today', build: 'cluster', key: 'away' }, { mode: 7, start: 3, end: 5.5, text: 'we never missed a single newsletter send', build: 'pile', key: 'newsletter' }, { mode: 7, start: 6, end: 8.5, text: 'they write and post and build all of it', build: 'pile' }], { exportFrame: X.frameOf('reels') });
    const col = R.column, low = W.filter(x => x.foot > col.y0 + 6); assert.ok(W.length >= 20 && low.length >= 2 && L.elements.every(e => !e.gone), /* fewer go low since a pile keeps off the caption line, and since lap5e the words after a cluster's big word stack together */ JSON.stringify([W.length, low.length, L.elements.map(e => e.gone)]));
    for (const x of low) assert.ok(x.right <= col.x0 + 6, `"${x.w}" ends at ${Math.round(x.right)}, under the like and comment buttons (they start at ${col.x0})`);
  });
  console.log(`\nsafe fit: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
