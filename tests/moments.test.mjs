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
  // the recommended cap sits below the search size, so it really trims
  for (const sec of [240, 20 * 60, 2 * 3600]) { const p = M.profileFor(sec); assert.ok(p.maxClips < p.n, p.tier + ' cap is below n'); }
});

t('options marks a request with no size as auto, and a stated size as not', () => {
  assert.strictEqual(H.options({}).auto, true);
  assert.strictEqual(H.options({ n: 5 }).auto, false);
  assert.strictEqual(H.options({ min: 30, max: 90 }).auto, false);
  assert.strictEqual(H.options({ n: 10, min: 20, max: 60 }).auto, false, 'a stated 10, 20 and 60 is honoured');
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
  const pulled = M.rowsToRange(S, S.length, S.length + 1);
  assert.ok(pulled, 'two rows just past the end are pulled in, not thrown');
  assert.strictEqual(pulled.first, S.length - 1);
  assert.strictEqual(pulled.last, S.length - 1);
  const start = M.rowsToRange(S, -2, -1);
  assert.ok(start, 'two rows just before the start are pulled in, not thrown');
  assert.strictEqual(start.first, 0);
  assert.strictEqual(start.last, 0);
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
  const dflt = M.windows(S);
  assert.ok(dflt.length >= 4 && dflt.every(x => x.end - x.start <= 1500 + 9), 'the default window is about 25 minutes');
  assert.strictEqual(dflt[dflt.length - 1].last, S.length - 1);
  const tight = M.windows(S, { sec: 1e6, overlap: 0, chars: 500 });
  assert.ok(tight.every(x => S.slice(x.first, x.last + 1).reduce((a, s) => a + s.text.length, 0) <= 500 + 60));
});

t('a three hour talk read window by window stays inside one reply, and every minute is in some window', () => {
  const S = Array.from({ length: 3 * 3600 / 5 }, (_, i) => ({ i, start: i * 5, end: i * 5 + 4.5, text: 'a sentence of about thirteen words that a person might say in five seconds ok' }));
  const w = M.windows(S);
  for (const x of w) assert.ok(M.rowsText(S, x).length < 40000, 'a window of rows stays small enough to read in one reply');
  const seen = new Set(); for (const x of w) for (let k = x.first; k <= x.last; k++) seen.add(k);
  assert.strictEqual(seen.size, S.length, 'no sentence is left out of every window');
  assert.ok(w.slice(1).every((x, k) => x.first <= w[k].last), 'neighbours overlap');
});

t('completeThought drops the next topic\'s question when only the cut-off start of its answer follows', () => {
  const S = sentences(wordsOf([
    [0, 'We only build what a customer already asked for twice.'], [6, 'That rule saved us from three months of wasted work.'], [12, 'It keeps the roadmap honest and the team calm.'],
    [18, 'What is the biggest pricing mistake you made?'], [24, 'We priced it far too low for the'],
  ]));
  const done = M.completeThought(S, S[0].start, S[4].end, { minSec: 10, maxSec: 90, stub: 8 });
  assert.ok(done.ops.some(o => /next topic/.test(o)), JSON.stringify(done));
  assert.ok(done.end < S[3].start + 0.5, 'ends before the pricing question: ' + done.end);
  const exact = M.completeThought(S, S[0].start, S[4].end, { minSec: 10, maxSec: 90, stub: 8, exact: true });
  assert.deepStrictEqual(exact.ops, [], 'exact: true leaves the range alone');
});

t('completeThought keeps a question that has a finished answer after it, even a short one', () => {
  const solo = sentences(wordsOf([
    [0, 'We asked forty customers about the old product.'], [6, 'You know what every single one of them said?'], [12, 'It was too slow.'], [18, 'So we rewrote the whole thing from scratch.'],
  ]));
  const done = M.completeThought(solo, solo[0].start, solo[2].end, { minSec: 10, maxSec: 90, stub: 8 });
  assert.ok(!done.ops.some(o => /next topic/.test(o)), 'a monologue question with its answer stays: ' + JSON.stringify(done));
  const S = sentences(wordsOf(POD));
  const pod = M.completeThought(S, S[3].start, S[11].end, { minSec: 10, maxSec: 90, stub: 8 });
  assert.ok(!pod.ops.some(o => /next topic/.test(o)), 'a finished answer after the question is a real answer');
});

t('completeThought drops a question that is the last sentence of the clip, unless it repeats the opening or the clip would be too short', () => {
  const S = sentences(wordsOf(POD));
  const last = M.completeThought(S, S[3].start, S[10].end, { minSec: 10, maxSec: 90 });
  assert.ok(last.ops.some(o => /next topic/.test(o)), 'the pricing question is the next topic, even with no stub after it: ' + JSON.stringify(last));
  assert.ok(last.end < S[10].start + 0.5);
  const tight = M.completeThought(S, S[9].start, S[10].end, { minSec: 10, maxSec: 90 });
  assert.ok(!tight.ops.some(o => /next topic/.test(o)), 'dropping it would make the clip too short, so it stays');
  const loop = sentences(wordsOf([
    [0, 'Why does the last line matter so much?'], [6, 'Because it points back to the start of the story.'], [12, 'People rewatch when the end meets the beginning.'],
    [18, 'It is the cheapest trick in short video.'], [24, 'Why does the last line matter so much?'], [30, 'Try it on your next'],
  ]));
  const kept = M.completeThought(loop, loop[0].start, loop[5].end, { minSec: 10, maxSec: 90, stub: 8 });
  assert.ok(!kept.ops.some(o => /next topic/.test(o)), 'a repeated opening question is a loop');
});

t('a tag question before the start does not frame the answer', () => {
  const S = sentences(wordsOf([
    [0, 'We hired slowly on purpose, right?'], [6, 'It kept the team small and calm for two years.'], [12, 'Nobody burned out and nobody left.'], [18, 'That is the whole secret.'],
  ]));
  const done = M.completeThought(S, S[1].start, S[3].end, { minSec: 10, maxSec: 90 });
  assert.ok(!done.ops.some(o => /frames the answer/.test(o)), JSON.stringify(done));
});

t('a question that only looks like a tag still frames the answer', () => {
  const S = sentences(wordsOf([
    [0, 'What trends do you see?'], [6, 'More small teams are shipping with agents every week.'], [12, 'They skip the meetings and keep the roadmap short.'], [18, 'That is the whole shift.'],
  ]));
  const done = M.completeThought(S, S[1].start, S[3].end, { minSec: 10, maxSec: 90 });
  assert.ok(done.ops.some(o => /frames the answer/.test(o)), JSON.stringify(done));
});

t('a pause mid-answer does not cost the punchline, and a transcript with no end marks is not stretched', () => {
  const S = sentences(wordsOf([
    [0, 'We asked forty customers about the old product.'], [6, 'You know what every single one of them said?'], [12, 'It was'], [20, 'too slow.'], [26, 'So we rewrote it.'],
  ]));
  const done = M.completeThought(S, S[0].start, S[2].end, { minSec: 10, maxSec: 90, stub: 8 });
  assert.ok(!done.ops.some(o => /next topic/.test(o)), 'the question stays: its answer finishes just past the end: ' + JSON.stringify(done));
  assert.ok(done.end >= S[3].end, 'and the clip runs on to the end of the answer');
  const flat = sentences(wordsOf(Array.from({ length: 20 }, (_, k) => [k * 8, 'and then we went on to talk about the next part of it'])));
  const same = M.completeThought(flat, flat[2].start, flat[5].end, { minSec: 10, maxSec: 200 });
  assert.ok(same.end - same.start < 40, 'no end marks anywhere: the clip is left near its size, not grown to the maximum: ' + (same.end - same.start));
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
  // run it on many ranges: a second call on the answer never changes it again
  for (let i = 0; i < S.length - 3; i++) for (let j = i + 1; j < Math.min(S.length, i + 8); j++) {
    const x = M.completeThought(S, S[i].start, S[j].end, { minSec: 6, maxSec: 90 }), y = M.completeThought(S, x.start, x.end, { minSec: 6, maxSec: 90 });
    assert.deepStrictEqual([y.start, y.end, y.ops], [x.start, x.end, []], `rows ${i} to ${j}`);
  }
});

t('a side that does not move keeps its own time, so a trimmed edge stays trimmed', () => {
  const S = sentences(wordsOf(POD));
  const a = S[3].start + 0.4, b = S[6].end - 0.3;
  const done = M.completeThought(S, a, b, { minSec: 10, maxSec: 90 });
  assert.ok(done.ops.some(o => /frames the answer/.test(o)));
  assert.strictEqual(done.end, b, 'the end did not move');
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

t('one moment scored by id and by rows in one call is one clip, with the higher score', () => {
  const words = wordsOf(POD), dur = words[words.length - 1][1];
  const found = H.fromWords(words, { n: 3, min: 10, max: 60, duration: dur });
  const first = H.applyScores(found, [{ startRow: 3, endRow: 6, score: 70, reason: 'The twice rule' }], { words, duration: dur });
  const c = first.candidates.find(x => x.reason === 'The twice rule');
  const kept = H.setKeep(first, [c.id], true);
  const next = H.applyScores(kept, [{ id: c.id, score: 60, reason: 'by id' }, { startRow: 3, endRow: 6, score: 90, reason: 'by rows' }], { words, duration: dur });
  const same = next.candidates.filter(x => x.start === c.start && x.end === c.end);
  assert.strictEqual(same.length, 1, 'one copy, so pick_highlights cannot extract it twice');
  assert.strictEqual(same[0].score, 90); assert.ok(same[0].keep);
});

t('rows sent with an id move that clip exactly, which undoes a finishing step', () => {
  const words = wordsOf(POD), dur = words[words.length - 1][1];
  const found = H.fromWords(words, { n: 3, min: 10, max: 60, duration: dur });
  const first = H.applyScores(found, [{ startRow: 3, endRow: 6, score: 80, reason: 'finished' }], { words, duration: dur });
  const c = first.candidates.find(x => x.reason === 'finished');
  assert.ok(c.finished && c.finished.length);
  const S = first.sentences;
  const next = H.applyScores(first, [{ id: c.id, startRow: 3, endRow: 6, score: 80, reason: 'as sent' }], { words, duration: dur });
  const m = next.candidates.find(x => x.id === c.id);
  assert.ok(m.start >= S[3].start - 0.13 && m.start < S[3].start, 'starts on row 3, not on the question before it: ' + m.start);
  assert.ok(!m.finished);
  const exact = H.applyScores(first, [{ startRow: 3, endRow: 6, exact: true, score: 80, reason: 'exact' }], { words, duration: dur });
  assert.ok(!exact.candidates.find(x => x.reason === 'exact').finished, 'exact: true skips the finishing step');
});

t('report.finished counts finished clips after scoring, and a rescore by id keeps the note', () => {
  const words = wordsOf(POD), dur = words[words.length - 1][1];
  const found = H.fromWords(words, { n: 3, min: 10, max: 60, duration: dur });
  const first = H.applyScores(found, [{ startRow: 3, endRow: 6, score: 80, reason: 'finished' }], { words, duration: dur });
  assert.ok(first.report.finished >= 1);
  const c = first.candidates.find(x => x.reason === 'finished');
  const again = H.applyScores(first, [{ id: c.id, score: 85, reason: 'finished' }], { words, duration: dur });
  assert.ok(again.candidates.find(x => x.id === c.id).finished.length, 'the finished note is carried');
  assert.ok(again.report.finished >= 1);
});

t('a pick that finishing would stretch past the longest allowed is kept as picked, not skipped', () => {
  const words = wordsOf(POD), dur = words[words.length - 1][1];
  const found = H.fromWords(words, { n: 3, min: 10, max: 20, duration: dur });
  // rows 3 to 5 are 18 s; the framing question would add 6 s, which is over max 20 x 1.1
  const next = H.applyScores(found, [{ startRow: 3, endRow: 5, score: 75, reason: 'near the limit' }], { words, duration: dur });
  const c = next.candidates.find(x => x.reason === 'near the limit');
  assert.ok(c, 'the pick was not skipped'); assert.strictEqual(next.skipped, 0);
  assert.ok(!c.finished, 'and it was not stretched');
});

t('the same id twice in one call is one clip, the later entry wins, and a tick stays', () => {
  const words = wordsOf(POD), dur = words[words.length - 1][1];
  const found = H.fromWords(words, { n: 3, min: 10, max: 60, duration: dur });
  const first = H.applyScores(found, [{ startRow: 3, endRow: 6, score: 70, reason: 'one' }], { words, duration: dur });
  const c = first.candidates.find(x => x.reason === 'one');
  const kept = H.setKeep(first, [c.id], true);
  const next = H.applyScores(kept, [{ id: c.id, score: 60, reason: 'first look' }, { id: c.id, startRow: 4, endRow: 6, score: 90, reason: 'corrected rows' }], { words, duration: dur });
  assert.strictEqual(next.candidates.filter(x => x.id === c.id).length, 1);
  const m = next.candidates.find(x => x.id === c.id);
  assert.strictEqual(m.reason, 'corrected rows'); assert.ok(m.keep);
  assert.strictEqual(next.candidates.filter(x => x.keep).length, 1, 'only one ticked clip, so only one extraction');
});

t('a ticked clip moved to a different moment loses its tick; a small nudge keeps it', () => {
  const words = wordsOf(POD), dur = words[words.length - 1][1];
  const found = H.fromWords(words, { n: 3, min: 10, max: 60, duration: dur });
  const first = H.applyScores(found, [{ startRow: 3, endRow: 6, score: 70, reason: 'one' }], { words, duration: dur });
  const c = first.candidates.find(x => x.reason === 'one');
  const kept = H.setKeep(first, [c.id], true);
  const nudge = H.applyScores(kept, [{ id: c.id, startRow: 4, endRow: 6, score: 70, reason: 'one' }], { words, duration: dur });
  assert.ok(nudge.candidates.find(x => x.id === c.id).keep, 'mostly the same moment');
  const far = H.applyScores(kept, [{ id: c.id, startRow: 11, endRow: 14, score: 70, reason: 'elsewhere' }], { words, duration: dur });
  const orig = far.candidates.find(x => x.id === c.id);
  assert.ok(orig && orig.keep && orig.reason === 'one', 'the ticked moment stays where it was');
  const moved = far.candidates.find(x => x.reason === 'elsewhere');
  assert.ok(moved && moved.id !== c.id && !moved.keep, 'the new range is a new unticked clip');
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

t('requestAuto is true only when sizes were not asked, or the first find has no report yet', () => {
  assert.strictEqual(H.requestAuto({}, null, 'a.mp4'), true);
  assert.strictEqual(H.requestAuto({ n: 10, min: 20, max: 60, auto: true }, null, 'a.mp4'), true, 'MCP sets auto when the agent left the sizes out');
  assert.strictEqual(H.requestAuto({ n: 10 }, null, 'a.mp4'), false, 'an agent who asks for 10 gets 10');
  assert.strictEqual(H.requestAuto({ n: 10, min: 20, max: 60 }, { source: 'a.mp4' }, 'a.mp4'), true, 'no report yet, even if n was saved during a failed transcription');
  assert.strictEqual(H.requestAuto({ n: 10, min: 20, max: 60 }, { source: 'a.mp4', report: { picked: 4 } }, 'a.mp4'), false, 'after a successful find, the page size is honoured');
});

t('leaving score off keeps the last one, and a later window of get_highlights is only the rows', () => {
  const words = wordsOf(POD), dur = words[words.length - 1][1];
  const found = H.fromWords(words, { n: 3, min: 10, max: 60, duration: dur });
  const first = H.applyScores(found, [
    { startRow: 3, endRow: 6, score: 88, reason: 'The twice rule' },
    { startRow: 11, endRow: 14, score: 70, reason: 'Pricing' },
  ], { words, duration: dur });
  const a = first.candidates.find(x => x.reason === 'The twice rule');
  const next = H.applyScores(first, [{ id: a.id, startRow: 3, endRow: 6, reason: 'as sent' }, { startRow: 11, endRow: 14, score: 70, reason: 'Pricing' }], { words, duration: dur });
  assert.strictEqual(next.candidates.find(x => x.id === a.id).score, 88, 'score left off keeps 88');
  assert.ok(next.candidates.some(x => x.reason === 'Pricing'), 'the other pick was resent and stayed');

  const long = { sentences: Array.from({ length: 800 }, (_, i) => ({ i, start: i * 10, end: i * 10 + 9, text: 'word '.repeat(20).trim() })), candidates: [{ id: 'h1', start: 0, end: 20, seconds: 20, score: 80, reason: 'x', text: 'x', keep: false }], brief: 'Please score...'.repeat(50), source: 'talk.mp4', duration: 8000, n: 10, min: 20, max: 75 };
  const firstWin = M.toolView(long, 0), later = M.toolView(long, 1);
  assert.ok(firstWin.candidates && firstWin.brief && firstWin.rows);
  assert.ok(later.rows && later.window === 1);
  assert.strictEqual(later.candidates, undefined);
  assert.strictEqual(later.brief, undefined);
  assert.ok(!('source' in later) && !('duration' in later), 'later windows omit the talk facts already sent');
});

t('a move that does not fit keeps the original clip, and a new pick does not reuse a dropped id', () => {
  const words = wordsOf(POD), dur = words[words.length - 1][1];
  const found = H.fromWords(words, { n: 3, min: 15, max: 30, duration: dur });
  const first = H.applyScores(found, [{ startRow: 3, endRow: 6, score: 80, reason: 'keep me' }], { words, duration: dur });
  const c = first.candidates.find(x => x.reason === 'keep me');
  // rows 0 to 1 are about 12 s, under min 15 * 0.9
  const bad = H.applyScores(first, [{ id: c.id, startRow: 0, endRow: 1, score: 90, reason: 'too short' }], { words, duration: dur });
  const kept = bad.candidates.find(x => x.id === c.id);
  assert.ok(kept && kept.start === c.start && kept.end === c.end, 'the original range stays');
  assert.strictEqual(kept.score, 90, 'the new score is applied');

  const dropped = H.applyScores(found, [{ startRow: 11, endRow: 14, score: 70, reason: 'only this' }], { words, duration: dur });
  assert.ok(!dropped.candidates.some(x => x.id === 'h1' && x.reason === 'only this'), 'a new pick does not take the old h1 number: ' + dropped.candidates.map(x => x.id + ':' + x.reason).join(','));
});

t('a typo just past the last row does not crash the batch, and a valid pick still lands', () => {
  const words = wordsOf(POD), S = sentences(words), dur = words[words.length - 1][1];
  const found = H.fromWords(words, { n: 3, min: 15, max: 45, duration: dur });
  const next = H.applyScores(found, [
    { startRow: S.length, endRow: S.length + 1, score: 90, reason: 'typo' },
    { startRow: 3, endRow: 6, score: 80, reason: 'Pricing' },
  ], { words, duration: dur });
  assert.ok(next.candidates.some(c => c.reason === 'Pricing'), 'the valid pick is kept');
  // the typo is pulled onto the last sentence, not thrown, so the rest of the batch is applied
});

t('moving an unticked clip onto a ticked one keeps that tick and id', () => {
  const S = Array.from({ length: 10 }, (_, i) => ({ i, start: i * 6, end: i * 6 + 5, text: 'Done.' }));
  const pad = (a, b) => ({ start: +(S[a].start - M.edgePad(S, a, 'before')).toFixed(2), end: +(S[b].end + M.edgePad(S, b, 'after')).toFixed(2) });
  const a = pad(0, 2), b = pad(5, 7);
  const cur = {
    sentences: S, duration: 60, min: 10, max: 30,
    candidates: [
      { id: 'h1', kind: 'highlight', start: a.start, end: a.end, seconds: +(a.end - a.start).toFixed(2), score: 70, reason: 'one', text: 'a', keep: false },
      { id: 'h2', kind: 'highlight', start: b.start, end: b.end, seconds: +(b.end - b.start).toFixed(2), score: 75, reason: 'two', text: 'b', keep: true },
    ],
  };
  const next = H.applyScores(cur, [{ id: 'h1', startRow: 5, endRow: 7, score: 80, reason: 'moved onto h2' }], { duration: 60 });
  const h2 = next.candidates.find(c => c.id === 'h2');
  assert.ok(h2 && h2.keep, 'the ticked clip keeps its id and tick');
  assert.strictEqual(h2.score, 80);
  assert.ok(!next.candidates.some(c => c.id === 'h1'), 'the unticked move does not replace the ticked clip');
});

t('padding on back-to-back sentences never cuts into the next word', () => {
  const S = [
    { i: 0, start: 0, end: 5, text: 'First point.' },
    { i: 1, start: 5.03, end: 10, text: 'Second point.' },
  ];
  assert.ok(M.edgePad(S, 0, 'after') <= 0.02, 'the breath after the first sentence fits in the gap');
  assert.ok(S[0].end + M.edgePad(S, 0, 'after') <= S[1].start, 'the end does not enter the next sentence');
  assert.ok(S[1].start - M.edgePad(S, 1, 'before') >= S[0].end, 'the start does not enter the last sentence');
  const done = M.completeThought(S, 5.03, 10, { minSec: 1, maxSec: 20, pad: 0.12, exact: false });
  // no finishing move needed, but if an edge did move it would still stay out of the neighbour
  assert.ok(done.end <= 10.12);
  const words = [[0, 5, 'First'], [5, 5, 'point.'], [5.03, 10, 'Second'], [10, 10, 'point.']];
  const found = { sentences: S, duration: 10, min: 1, max: 20, candidates: [] };
  const next = H.applyScores(found, [{ startRow: 0, endRow: 0, score: 80, reason: 'first', exact: true }], { words, duration: 10 });
  const c = next.candidates.find(x => x.reason === 'first');
  assert.ok(c, 'the first sentence is a clip');
  assert.ok(c.end <= S[1].start, 'row padding stops at the next sentence: ' + c.end);
});

t('scoreReady is true after a find with rows even when no local candidates were offered', () => {
  assert.strictEqual(H.scoreReady(null), false);
  assert.strictEqual(H.scoreReady({ pending: 'transcript', sentences: [{ i: 0, start: 0, end: 1, text: 'Hi.' }] }), false);
  assert.strictEqual(H.scoreReady({ sentences: [], candidates: [] }), false);
  assert.ok(H.scoreReady({ sentences: [{ i: 0, start: 0, end: 1, text: 'Hi.' }], candidates: [] }), 'rows are enough');
  assert.ok(H.scoreReady({ sentences: [], candidates: [{ id: 'h1' }] }), 'existing candidates are enough');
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
