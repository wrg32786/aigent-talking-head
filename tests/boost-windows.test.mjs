// The moments the legibility pass boosts (captions.js "boost", kit/boost-windows.cjs) are worked out again on every render
// (9 windows of earlier builds stayed, and the halo switched on after the scene had changed), and "boost off" reaches
// the render as well as the draft (only the draft got --no-boost, so every render put the halos back). No Chrome.
// Run: node tests/boost-windows.test.mjs
import assert from 'assert';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), KIT = join(dirname(dirname(fileURLToPath(import.meta.url))), 'kit'), R = require('../kit/rules.cjs');
const d = mkdtempSync(join(tmpdir(), 'boost-win-')); process.env.STUDIO_DIR = join(d, 'studio');
let n = 0; const ok = async (name, f) => { await f(); n++; console.log('ok ' + name); };
try {
  const BW = require('../kit/boost-windows.cjs');
  // seams at 4 and 8, a B-roll insert from 9 to 11
  const cut = { segs: [{ in: 0, out: 4 }, { in: 10, out: 14 }, { in: 20, out: 26 }], inserts: [{ at: 9, dur: 2, file: 'x.mp4' }] };
  await ok('a low moment is padded 0.3 s, but never across a cut of the picture or past the reel', () => {
    assert.deepStrictEqual(BW.windows([[1, 2]], cut, 14), [[0.7, 2.3]]);
    assert.deepStrictEqual(BW.windows([[4.1, 5]], cut, 14), [[4, 5.3]], 'starts on the seam, not before it');
    assert.deepStrictEqual(BW.windows([[7, 7.9]], cut, 14), [[6.7, 8]], 'ends on the seam');
    assert.deepStrictEqual(BW.windows([[9.1, 10.9]], cut, 14), [[9, 11]], 'the edges of a B-roll insert are cuts too');
    assert.deepStrictEqual(BW.windows([[13.9, 14]], cut, 14), [[13.6, 14]]);
    assert.deepStrictEqual(BW.windows([[0, 0.2], [0.4, 1]], cut, 14), [[0, 1.3]], 'two that meet are one');
    assert.deepStrictEqual(BW.windows([], cut, 14), []);
  });
  await ok('every render works them out again: the same picture gives the same windows twice, and none of an earlier build stays', () => {
    const b = join(d, 'build'), capF = join(b, 'captions.js'); mkdirSync(b); writeFileSync(join(b, 'cut.json'), JSON.stringify(cut));
    writeFileSync(capF, 'window.CAPTIONS=' + JSON.stringify({ flips: [], boost: [[5, 7.2], [11.5, 13]] }) + ';\n'); // two from an earlier build
    const render = spans => { BW.clear(b); return BW.into(b, spans, cut, 14); };
    assert.deepStrictEqual(render([[1, 2]]), [[0.7, 2.3]]); const first = R.readCaptions(capF).boost;
    assert.deepStrictEqual(first, [[0.7, 2.3]], 'the old windows are gone');
    render([[1, 2]]); assert.deepStrictEqual(R.readCaptions(capF).boost, first, 'a second render of the same picture: the same windows');
    assert.deepStrictEqual(render([]), []); assert.ok(!('boost' in R.readCaptions(capF)), 'a render that reads well everywhere has none');
    writeFileSync(capF, 'window.CAPTIONS=' + JSON.stringify({ flips: [], boost: [[5, 7.2]] }) + ';\n');
    assert.match(BW.clear(b), /1 marked moment/); assert.strictEqual(BW.clear(b), null, 'nothing to say when there was none');
  });
  await ok('the render line uses them: cleared before the first drawing, worked out from what the render measured', () => {
    const reel = readFileSync(join(KIT, 'reel.cjs'), 'utf8');
    assert.ok(/BW\.clear\(build/.test(reel) && /BW\.into\(build, spans, cut, LEN\)/.test(reel), 'reel.cjs calls the module');
    assert.ok(!/have\.concat\(add\)/.test(reel), 'no window is kept from an earlier build');
  });
  await ok('boost off reaches the render as well as the draft (one boostArgs for both)', async () => {
    const C = await import('../kit/studio/core.mjs'), s = { ...C.defaultState(), job: 'boost-test' };
    assert.deepStrictEqual(C.boostArgs(s), ['--no-boost'], 'AI-first leaves titles clean by default');
    C.applyPatch(s, {boost:'on'}); assert.deepStrictEqual(C.boostArgs(s), []);
    C.applyPatch(s, { boost: 'off' }); assert.deepStrictEqual(C.boostArgs(s), ['--no-boost']);
    assert.ok(C.compose(s).args.includes('--no-boost'), 'the draft');
    assert.ok(/args\.push\(\.\.\.C\.boostArgs\(s\)\)/.test(readFileSync(join(KIT, 'studio', 'server.mjs'), 'utf8')), 'the render (renderSteps) sends it too');
  });
  console.log(`\n${n} boost window tests passed`);
} finally { rmSync(d, { recursive: true, force: true }); }
