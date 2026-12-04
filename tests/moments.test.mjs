// Moment picking: talk-length profiles, whole-thought clips, row picks, windows, duplicate marks and the recommended set.
// Run: node tests/moments.test.mjs   (npm run check runs it). No ffmpeg and no Whisper needed.
import assert from 'assert';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { sentences } from '../kit/studio/cut.mjs';
import * as H from '../kit/highlights.mjs';
import * as M from '../kit/moments.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok ' + name); };

// [start seconds, text]; each line is spoken in 5.4 of its 6 seconds, so lines run close together and a gap of more than 0.9 s would split sentences
function wordsOf(lines) {
  const words = [];
  for (const [start, text] of lines) {
    const toks = text.split(/\s+/); let t0 = start;
    for (const w of toks) { const d = 5.4 / toks.length; words.push([+t0.toFixed(2), +(t0 + d - 0.05).toFixed(2), w]); t0 += d; }
  }
  return words;
}
// a podcast: the host asks, the guest answers; the clip window will end right after the next question starts
const POD = [
  [0, 'Welcome back to the show everyone.'],
  [6, 'Today we are talking about how a small team ships fast.'],
  [12, 'So how do you decide what to build first?'],
  [18, 'We only build what a customer already asked for twice.'],
  [24, 'That rule saved us from three months of wasted work.'],
  [30, 'Nobody argues with a request that came in twice.'],
  [36, 'It keeps the roadmap honest and the team calm.'],
  [42, 'Fair enough, and what about hiring for that kind of team?'],
  [48, 'Honestly we hire slowly.'],
  [54, 'Next question about pricing is a good one though.'],
  [60, 'What is the biggest pricing mistake you made?'],
  [66, 'We priced it far too low for the first year.'],
  [72, 'It took one honest customer call to see that.'],
  [78, 'Now we raise the price every time the waitlist doubles.'],
  [84, 'That one habit paid for the whole next hire.'],
  [90, 'Thanks so much for coming on and sharing all of that.'],
];

t('profileFor sizes the job by the length of the talk', () => {
  assert.strictEqual(M.profileFor(240).tier, 'short');
  assert.strictEqual(M.profileFor(20 * 60).tier, 'medium');
  const long = M.profileFor(2 * 3600);
  assert.strictEqual(long.tier, 'long');
  assert.ok(long.n >= 10 && long.n <= 20 && long.max >= 60);
  assert.ok(M.profileFor(240).n < M.profileFor(20 * 60).n && M.profileFor(20 * 60).n <= long.n);
  assert.strictEqual(M.profileFor(0).tier, 'short');
});

t('options marks a request with no size as auto, and a stated size as not', () => {
  assert.strictEqual(H.options({}).auto, true);
  assert.strictEqual(H.options({ n: 5 }).auto, false);
  assert.strictEqual(H.options({ min: 30, max: 90 }).auto, false);
});

t('fromWords sizes by talk length when nothing was asked, and honours a stated size', () => {
  const words = wordsOf(POD), dur = words[words.length - 1][1];
  const auto = H.fromWords(words, { duration: dur });
  assert.strictEqual(auto.tier, 'short');
  assert.strictEqual(auto.min, 15); assert.strictEqual(auto.max, 45);
  const set = H.fromWords(words, { n: 3, min: 10, max: 40, duration: dur });
  assert.strictEqual(set.min, 10); assert.strictEqual(set.max, 40);
  assert.ok(set.report && set.report.picked === set.candidates.length);
});

t('rowsText lists one numbered line per sentence and rowsToRange turns rows into times', () => {
  const S = sentences(wordsOf(POD));
  const text = M.rowsText(S);
  assert.strictEqual(text.split('\n').length, S.length);
  assert.match(text.split('\n')[2], /^2\|0:12\|So how do you decide what to build first\?$/);
  const r = M.rowsToRange(S, 3, 5);
  assert.deepStrictEqual([r.first, r.last, r.start, r.end], [3, 5, S[3].start, S[5].end]);
  assert.strictEqual(M.rowsToRange(S, 500, 600), null, 'far outside the talk is a misread');
  const edge = M.rowsToRange(S, S.length - 1, S.length + 1);
  assert.strictEqual(edge.last, S.length - 1, 'a row a little past the end is pulled in');
  assert.strictEqual(M.rowsToRange(S, 'x', 2), null);
});

t('windows cover a long talk, share the overlap, and respect the size', () => {
  const S = Array.from({ length: 600 }, (_, i) => ({ i, start: i * 10, end: i * 10 + 9, text: 'word '.repeat(10).trim() }));
  const w = M.windows(S, { sec: 1800, overlap: 120, chars: 1e6 });
  assert.ok(w.length >= 3);
  assert.strictEqual(w[0].first, 0);
  assert.strictEqual(w[w.length - 1].last, S.length - 1);
  for (let k = 0; k < w.length; k++) {
    assert.ok(w[k].end - w[k].start <= 1800 + 9);
    if (k) assert.ok(w[k].first <= w[k - 1].last && w[k].first > w[k - 1].first, 'windows share rows and move forward');
  }
  assert.deepStrictEqual(M.windows([]), []);
  assert.strictEqual(M.windows(S).length, 2, 'an hour plus is two windows at the default size');
  const tight = M.windows(S, { sec: 1e6, overlap: 0, chars: 500 });
  assert.ok(tight.every(x => S.slice(x.first, x.last + 1).reduce((a, s) => a + s.text.length, 0) <= 500 + 60));
});

t('completeThought drops the next topic\'s question when only a stub of its answer follows', () => {
  const S = sentences(wordsOf(POD));
  // rows 3 to 10 end on "What is the biggest pricing mistake you made?" then a short stub row 11
  const a = S[3].start, b = S[11].end;
  const done = M.completeThought(S, a, b, { minSec: 10, maxSec: 90, stub: 8 });
  assert.ok(done.ops.some(o => /next topic/.test(o)), JSON.stringify(done));
  const strict = M.completeThought(S, a, b, { minSec: 10, maxSec: 90, stub: 2 });
  assert.ok(!strict.ops.some(o => /next topic/.test(o)), 'a longer answer after the question is a real answer');
  assert.ok(done.end < S[10].start + 0.5, 'ends before the pricing question: ' + done.end);
});

t('completeThought leaves a question that is the very last sentence, and a question that repeats the opening', () => {
  const S = sentences(wordsOf(POD));
  const last = M.completeThought(S, S[3].start, S[10].end, { minSec: 10, maxSec: 90 });
  assert.ok(!last.ops.some(o => /next topic/.test(o)), 'a final question could be a hook, so it stays');
  const loop = sentences(wordsOf([
    [0, 'Why does the last line matter so much?'], [6, 'Because it points back to the start of the story.'], [12, 'People rewatch when the end meets the beginning.'],
    [18, 'It is the cheapest trick in short video.'], [24, 'Why does the last line matter so much?'], [30, 'Try it on your next clip.'],
  ]));
  const kept = M.completeThought(loop, loop[0].start, loop[5].end, { minSec: 10, maxSec: 90, stub: 8 });
  assert.ok(!kept.ops.some(o => /next topic/.test(o)), 'a repeated opening question is a loop');
});

t('completeThought brings in the question that frames the answer, within the lead window', () => {
  const S = sentences(wordsOf(POD));
  const done = M.completeThought(S, S[3].start, S[6].end, { minSec: 10, maxSec: 90 });
  assert.ok(done.ops.some(o => /frames the answer/.test(o)), JSON.stringify(done));
  assert.ok(done.start <= S[2].start - 0.1 && done.start >= S[2].start - 0.2, 'starts a breath before the question');
  // too far back stays out
  const far = M.completeThought(S, S[3].start, S[6].end, { minSec: 10, maxSec: 90, lead: 3 });
  assert.ok(!far.ops.some(o => /frames the answer/.test(o)));
  // it must not push the clip past the longest allowed
  const full = M.completeThought(S, S[3].start, S[6].end, { minSec: 10, maxSec: 14 });
  assert.ok(!full.ops.some(o => /frames the answer/.test(o)));
});

t('completeThought is idempotent and changes nothing it should not', () => {
  const S = sentences(wordsOf(POD));
  const once = M.completeThought(S, S[3].start, S[6].end, { minSec: 10, maxSec: 90 });
  const twice = M.completeThought(S, once.start, once.end, { minSec: 10, maxSec: 90 });
  assert.strictEqual(twice.start, once.start); assert.strictEqual(twice.end, once.end); assert.deepStrictEqual(twice.ops, []);
  const plain = M.completeThought(S, S[0].start, S[1].end, { minSec: 5, maxSec: 90 });
  assert.deepStrictEqual(plain.ops, []);
  assert.deepStrictEqual(M.completeThought([], 1, 2).ops, []);
});

t('a last sentence with no end mark runs on to the sentence that finishes it', () => {
  const S = sentences(wordsOf([[0, 'We tried the old way first.'], [6, 'It broke every single time because the'], [13, 'cache never cleared.'], [20, 'So we rewrote it.']]));
  const done = M.completeThought(S, S[0].start, S[1].end, { minSec: 5, maxSec: 60 });
  assert.ok(done.ops.includes('finished the last sentence'), JSON.stringify([S.map(s => s.text), done]));
  assert.ok(done.end >= S[2].end);
});

t('dedupe keeps the better of two picks of the same moment and leaves different ones alone', () => {
  const items = [{ id: 'a', start: 0, end: 30, score: 60 }, { id: 'b', start: 5, end: 32, score: 80 }, { id: 'c', start: 100, end: 130, score: 50 }, { id: 'd', start: 28, end: 60, score: 40 }];
  const { kept, dropped } = M.dedupe(items);
  assert.deepStrictEqual(kept.map(x => x.id), ['b', 'd', 'c'], 'time order');
  assert.deepStrictEqual(dropped.map(x => [x.id, x.sameAs]), [['a', 'b']]);
});

t('recommend keeps a floor and a cap, and a threshold in between', () => {
  const mk = scores => scores.map((score, k) => ({ id: 'h' + k, start: k * 100, end: k * 100 + 30, score }));
  assert.deepStrictEqual([...M.recommend(mk([90, 80, 40, 30]), { threshold: 70, minKeep: 2, maxClips: 5 })].sort(), ['h0', 'h1']);
  assert.strictEqual(M.recommend(mk([50, 45, 40, 30]), { threshold: 70, minKeep: 2, maxClips: 5 }).size, 2, 'floor tops up from the best of the rest');
  assert.strictEqual(M.recommend(mk([95, 90, 85, 80, 75]), { threshold: 70, minKeep: 1, maxClips: 3 }).size, 3, 'cap');
  assert.strictEqual(M.recommend([], {}).size, 0);
});

t('applyScores accepts startRow and endRow, finishes the thought, marks recommended and overlaps', () => {
  const words = wordsOf(POD), dur = words[words.length - 1][1];
  const found = H.fromWords(words, { n: 3, min: 10, max: 60, duration: dur });
  const S = found.sentences;
  const next = H.applyScores(found, [
    { startRow: 3, endRow: 6, score: 88, reason: 'The twice rule' },
    { startRow: 4, endRow: 6, score: 60, reason: 'Same answer, a row shorter' },
    { startRow: 400, endRow: 500, score: 99, reason: 'Misread' },
  ], { words, duration: dur });
  assert.strictEqual(next.skipped, 1);
  const best = next.candidates.find(c => c.reason === 'The twice rule');
  assert.ok(best && best.recommended, 'the best pick is recommended');
  assert.ok(best.finished && best.finished.some(o => /frames the answer/.test(o)), 'the host question came in');
  assert.ok(best.start < S[3].start);
  const twin = next.candidates.find(c => c.reason === 'Same answer, a row shorter');
  assert.ok(twin && twin.overlaps === best.id && !twin.recommended, 'a worse pick of the same moment points at the better one');
  assert.ok(next.report && next.report.picked === next.candidates.length && next.report.skipped === 1);
  // a pick sent by id keeps its time
  const again = H.applyScores(next, [{ id: best.id, score: 90, reason: 'Still the one' }], { words, duration: dur });
  const same = again.candidates.find(c => c.id === best.id);
  assert.strictEqual(same.start, best.start); assert.strictEqual(same.end, best.end);
});

t('the user\'s tick wins over a higher score when two picks cover the same moment', () => {
  const words = wordsOf(POD), dur = words[words.length - 1][1];
  const found = H.fromWords(words, { n: 3, min: 10, max: 60, duration: dur });
  const first = H.applyScores(found, [{ startRow: 3, endRow: 6, score: 50, reason: 'Ticked one' }], { words, duration: dur });
  const ticked = first.candidates.find(c => c.reason === 'Ticked one');
  const kept = H.setKeep(first, [ticked.id], true);
  const next = H.applyScores(kept, [{ id: ticked.id, score: 30, reason: 'Ticked one' }, { startRow: 4, endRow: 6, score: 95, reason: 'Higher but not ticked' }], { words, duration: dur });
  const a = next.candidates.find(c => c.id === ticked.id), b = next.candidates.find(c => c.reason === 'Higher but not ticked');
  assert.ok(a.keep, 'the tick stays');
  assert.ok(a.recommended || b.overlaps === a.id, 'the ticked clip is the one kept in the recommended set');
});

t('rules candidates come back finished once, and sending them back changes nothing', () => {
  const words = wordsOf(POD), dur = words[words.length - 1][1];
  const found = H.fromWords(words, { n: 4, min: 10, max: 60, duration: dur });
  assert.ok(found.candidates.length >= 1);
  for (const c of found.candidates) {
    assert.ok(typeof c.recommended === 'boolean');
    const snap = H.snapToSentences(c.start, c.end, found.sentences, found.duration);
    assert.deepStrictEqual(snap, [c.start, c.end], `${c.id} moved on the way back`);
  }
  const next = H.applyScores(found, found.candidates.map(c => ({ start: c.start, end: c.end, score: c.score, reason: c.reason })), { words, duration: dur });
  assert.deepStrictEqual(next.candidates.map(c => [c.start, c.end]).sort(), found.candidates.map(c => [c.start, c.end]).sort());
});

t('the skill, the chat prompt and the video-editor agent all point at pick-moments', () => {
  const skill = readFileSync(join(ROOT, 'skills', 'pick-moments', 'SKILL.md'), 'utf8');
  assert.match(skill, /^---\nname: pick-moments\ndescription: .+\n---/);
  for (const h of ['## When to use it', '## How', '## Where', '## Avoid']) assert.ok(skill.includes(h), h);
  for (const f of [['skills', 'aigent-studio', 'CHAT-FIRST.md'], ['skills', 'aigent-studio', 'SKILL.md'], ['agents', 'video-editor.md'], ['AGENTS.md']]) {
    assert.ok(readFileSync(join(ROOT, ...f), 'utf8').includes('pick-moments'), f.join('/'));
  }
});

t('no em dashes in the module, the skill or this test', () => {
  for (const f of [['kit', 'moments.mjs'], ['skills', 'pick-moments', 'SKILL.md'], ['tests', 'moments.test.mjs']]) assert.ok(!/\u2014/.test(readFileSync(join(ROOT, ...f), 'utf8')), f.join('/'));
});

console.log(`\n${n} checks passed`);
