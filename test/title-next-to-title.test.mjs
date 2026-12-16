// Two titles on phrases next to each other: both are in the draft. Spoken words overlap by a few hundredths ("AI" ends at 4.381, "and" starts at 4.333), and that
// cost the first title its place: "you need to figure out AI" was in the plan, the agent told the person it was there, and the video had 2 seconds of talk with no words.
import test from 'node:test'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module'; import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'; import { join } from 'node:path'; import { tmpdir } from 'node:os';
const require = createRequire(import.meta.url), WE = require('../kit/word-edits.cjs'), R = require('../kit/rules.cjs');
const W = [['feel', 2.1, 2.4], ['behind', 2.4, 2.7], ['you', 2.875, 3.02], ['know', 3, 3.3], ['you', 3.25, 3.46], ['need', 3.416, 3.6], ['to', 3.583, 3.7], ['figure', 3.666, 3.84], ['out', 3.791, 4.02], ['AI', 4.041, 4.381], ['and', 4.333, 5.06], ['you', 4.916, 5.16], ['have', 5.125, 5.26], ['no', 5.25, 5.5], ['idea', 5.708, 5.82]].map(([word, start, end]) => ({ word, start, end }));
const T = (say, text, hero) => ({ say, text, hero, effect: ['titleBuild:line'] }), titles = [T('feel behind', 'feel | behind', 'behind'), T('you know you need to figure out AI', 'you need to | figure out | AI', 'AI'), T('and you have no idea', 'no | idea', 'idea')];
const draw = (edits, authored, caps = { flips: [] }) => { WE.applyCaptions(caps, { ...WE.EMPTY(), titles: edits }, W, [], authored); return caps.flips.filter(f => f.mode === R.TITLE_MODE).map(f => [f.text, f.start, f.end]); };

test('a title keeps its place when its last word ends after the next title began, and it ends where the next one starts', () => {
  for (const authored of [true, false]) for (const list of [titles, [...titles].reverse()]) {
    const got = draw(list, authored); assert.deepEqual(got.map(f => f[1]), [2.1, 2.875, 4.333], JSON.stringify(got));
    for (let i = 1; i < got.length; i++) assert.ok(got[i - 1][2] < got[i][1], `${got[i - 1][0]} is gone at ${got[i - 1][2]}, before ${got[i][0]} at ${got[i][1]}`);
  }
  // a title that starts inside the words of another takes over there; one on the same first word takes its place
  assert.deepEqual(draw([titles[1], T('figure out AI and', 'figure it out', 'out')], true).map(f => [f[1], f[2]]), [[2.875, 3.626], [3.666, 5.66]]);
  assert.equal(draw([titles[1], T('you know', 'you know', 'know')], true).length, 1);
});

test('a title that is not in the draft is said, with its words and its moment', () => {
  const d = mkdtempSync(join(tmpdir(), 'title-')), b = join(d, 'build'); mkdirSync(b);
  try {
    writeFileSync(join(b, 'cut.json'), JSON.stringify({ segs: [{ file: 'take.mp4', in: 0, out: 7 }], tail: 0 })); writeFileSync(join(b, 'words.json'), JSON.stringify({ 'take.mp4': W.map(w => [w.start, w.end, w.word]) }));
    const run = flips => { writeFileSync(join(b, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ flips }) + ';\n'); WE.write(d, { titles }); return WE.applyToBuild(b).filter(l => /^WARNING: the title/.test(l)); };
    assert.deepEqual(run([]), []);
    // a title the person pinned reaches into this one's words: theirs stays, and the one that went is named
    const [line, ...more] = run([{ mode: R.TITLE_MODE, start: 3.4, end: 3.9, text: 'need it', pinned: true }]); assert.match(line, /"you need to \| figure out \| AI" is not in this draft: nothing is up when its first word is said, at 2\.875s/); assert.equal(more.length, 0);
  } finally { rmSync(d, { recursive: true, force: true }); }
});
