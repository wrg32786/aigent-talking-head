// A title that ended a moment after a cut stood on the first frame of the next shot, big and alone: two agents found it in their own finished videos, at three cuts and at two.
import test from 'node:test'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module'; import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'; import { join } from 'node:path'; import { tmpdir } from 'node:os';
const require = createRequire(import.meta.url), WE = require('../kit/word-edits.cjs'), R = require('../kit/rules.cjs');
const frames = f => [...Array(30 * 24).keys()].filter(n => n / 24 >= f.start && n / 24 < f.end), first = (cut, i) => Math.round(R.timeline(cut).segs[i].start * 24);

test('a title that ends up to three frames after a cut has no frame of the next shot; one that goes on over it is left alone', () => {
  const cut = { segs: [{ in: 0, out: 2.895 }, { in: 3, out: 5.813 }, { in: 6, out: 9 }] }, T = (start, end, more = {}) => ({ mode: R.TITLE_MODE, wordEdit: true, start, end, text: 'x', ...more });
  const over = [T(1, 2.918), T(3.2, 5.71), T(1, 2.99)]; WE.offTheCut({ flips: over }, cut); for (const [f, i] of [[over[0], 1], [over[1], 2], [over[2], 1]]) assert.equal(Math.max(...frames(f)), first(cut, i) - 1, `${JSON.stringify(f)} against the cut at frame ${first(cut, i)}`);
  const rest = [T(1, 3.4), T(1, 2.6), T(2.8, 2.95), T(1, 2.918, { wordEdit: false }), T(3, 99)], was = JSON.stringify(rest); WE.offTheCut({ flips: rest }, cut); assert.equal(JSON.stringify(rest), was);
});

test('a draft in AI-first mode: the cut on a word, and the title before it, which lasted into it', () => {
  const d = mkdtempSync(join(tmpdir(), 'cut-')), b = join(d, 'build'); mkdirSync(b); const W = [['miss', 1, 1.3], ['it', 1.3, 1.6], ['The', 2.583, 2.7], ['ones', 2.7, 3]], read = () => R.readCaptions(join(b, 'captions.js')).flips.find(f => f.mode === R.TITLE_MODE);
  try {
    writeFileSync(join(b, 'cut.json'), JSON.stringify({ segs: [{ file: 'take.mp4', in: 0, out: 4 }], tail: 0 })); writeFileSync(join(b, 'words.json'), JSON.stringify({ 'take.mp4': W.map(([w, a, z]) => [a, z, w]) })); writeFileSync(join(b, 'captions.js'), 'window.CAPTIONS={"flips":[]};\n');
    writeFileSync(join(d, 'notes.json'), JSON.stringify({ version: 1, notes: [], plan: { at: 1, ok: 1, authored: true, beats: [] } }));
    WE.write(d, { titles: [{ say: 'miss it', text: 'miss it', effect: ['titleBuild:line'], seconds: 1.63 }], cuts: [{ say: 'The', transition: 'cut', edge: 'start' }] }); WE.applyToBuild(b);
    const f = read(), seam = first(JSON.parse(readFileSync(join(b, 'cut.json'), 'utf8')), 1); assert.equal(seam, 62); assert.equal(Math.max(...frames(f)), 61, JSON.stringify(f));
  } finally { rmSync(d, { recursive: true, force: true }); }
});
