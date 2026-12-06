// A cut can move the person to another place in the frame (fleet 24, brief26 E2): Will wanted cuts that move him around with the words on the open
// side; cut.json had zoom, punchX and punchY per shot, and Studio had no control for them. A cut pinned to a word (set_word_edits cuts) now takes
// a frame too: zoom, punchX, punchY on the shot that starts there, with or without a transition, put back as it was when the edit goes, and
// pinned to the words so a new cut keeps it where it is said (kit/cut-frames.cjs checks the values). No Chrome.
// Run: node tests/cut-frame.test.mjs
import assert from 'assert';
import { createRequire } from 'module';
const require = createRequire(import.meta.url), WE = require('../kit/word-edits.cjs'), CF = require('../kit/cut-frames.cjs');
let n = 0; const ok = (name, f) => { f(); n++; console.log('ok ' + name); };
const said = 'we built it in a weekend then two people joined'.split(' ').map((word, i) => ({ word, start: +(i * 0.5).toFixed(2), end: +(i * 0.5 + 0.4).toFixed(2) }));
const take = () => ({ segs: [{ file: 'take.mp4', in: 0, out: 6 }] });
const edits = cuts => ({ titles: [], graphics: [], effects: [], cuts, shade: [] });
ok('the values are held to what the picture allows: zoom 1 to 1.6, the window 0 to 1; a frame is any of the three', () => {
  assert.deepStrictEqual(CF.frameOf({ zoom: 1.3, punchX: 0.25 }), { zoom: 1.3, punchX: 0.25 });
  assert.deepStrictEqual(CF.frameOf({ zoom: 3, punchX: -1, punchY: 2 }), { zoom: 1.6, punchX: 0, punchY: 1 });
  assert.strictEqual(CF.frameOf({ transition: 'whip' }), null); assert.strictEqual(CF.frameOf({ zoom: 'big' }), null);
});
ok('a cut on a word with a frame: the shot that starts there is framed so, and the one before is not', () => {
  const cut = take(), log = WE.applyCut(cut, edits([{ say: 'two', zoom: 1.35, punchX: 0.3 }]), said);
  assert.strictEqual(cut.segs.length, 2, JSON.stringify(cut.segs)); assert.deepStrictEqual([cut.segs[1].zoom, cut.segs[1].punchX, cut.segs[0].zoom], [1.35, 0.3, undefined]);
  assert.strictEqual(cut.segs[1].transition, undefined, 'no transition was asked for'); assert.match(log.join('\n'), /framed/);
});
ok('taken back, the shot is as it was', () => {
  const cut = take(); cut.segs[0].zoom = 1.1; WE.applyCut(cut, edits([{ say: 'weekend', zoom: 1.4, punchY: 0.2, transition: 'whip' }]), said);
  const framed = cut.segs.find(s => s.zoom === 1.4); assert.ok(framed && framed.transition === 'whip' && framed.punchY === 0.2);
  WE.applyCut(cut, edits([]), said); assert.ok(cut.segs.every(s => s.zoom === 1.1 && s.punchY === undefined), JSON.stringify(cut.segs));
});
ok('the agent may ask for a frame with no transition, and a bad value is refused in plain words', () => {
  assert.deepStrictEqual(WE.validate({ cuts: [{ say: 'two', zoom: 1.3, punchX: 0.3 }] }).errs, []);
  assert.match(WE.validate({ cuts: [{ say: 'two', zoom: 'big' }] }).errs.join(), /zoom is a number from 1 to 3/);
  assert.match(WE.validate({ cuts: [{ say: 'two' }] }).errs.join(), /no transition/, 'a cut with neither a transition nor a frame says what is missing');
});
console.log(`\n${n} cut frame tests passed`);
