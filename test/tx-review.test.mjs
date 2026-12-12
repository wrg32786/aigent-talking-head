// Transcript review (kit/studio/tx-review.mjs): corrections laid over Whisper's read, with a sign-off.
// node --test test/tx-review.test.mjs   (no server; works in a temp dir)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import * as TXR from '../kit/studio/tx-review.mjs';

// a real garbled read: the person said a rapid list of effect names
const WORDS = [[3,3.34,"all"],[3.34,3.58,"-built"],[4.28,4.44,"of"],[4.44,4.44,"course"],[4.44,4.54,"a"],[4.54,4.74,"grab"],[4.74,5.06,".s."],[6.25,6.85,"to"],[6.85,7,"flip."],[9.3,9.74,"You,"],[10.15,10.55,"I,"],[10.55,10.55,"and,"],[10.55,10.55,"and,"],[10.55,10.55,"and."],[11.1,11.84,"rain"],[12.3,12.78,"Room"],[12.78,12.95,"drop."],[13.1,13.54,"layer"],[13.54,13.92,"split,"],[15.15,15.49,"to"],[21.8,22.26,"Comic"],[23.9,24.22,"s"],[24.22,24.5,"s"]];
const ONSETS = [0.95, 3.0, 4.2, 5.25, 6.25, 7.35, 8.4, 9.3, 10.15, 11.1, 12.3, 13.1, 14.25, 15.15, 16.85, 17.95, 18.85, 19.9, 21.0, 21.8, 22.8, 23.9, 25.05, 25.85];
const SECONDS = 27;
const PIECES = ONSETS.map((o, i) => [o - 0.05, (i + 1 < ONSETS.length ? ONSETS[i + 1] : SECONDS) - 0.05, o]);

const take = (words = WORDS) => ({ words: words.map(w => [...w]), duration: SECONDS, model: 'small.en' });
const fresh = () => join(mkdtempSync(join(tmpdir(), 'txr-')), 'take.tx.json');
const text = words => words.map(w => w[2]).join(' ');
const is400 = e => e.code === 400;
// every word has a length, sits in [a, b] and does not run into the next one
const tidy = (words, a, b) => words.forEach((w, i) => {
  assert.ok(w[1] > w[0], `"${w[2]}" has a length`);
  assert.ok(w[0] >= a - 0.001 && w[1] <= b + 0.001, `"${w[2]}" ${w[0]}-${w[1]} inside ${a}-${b}`);
  if (i) assert.ok(w[0] >= words[i - 1][1] - 0.001, `"${w[2]}" starts after "${words[i - 1][2]}" ends`);
});

test('no review: pending, Whisper\'s words', () => {
  const f = fresh(), o = TXR.overlay(take(), f);
  assert.deepEqual(o.words, WORDS);
  assert.deepEqual(o.review, { status: 'pending', edited: false, approved: false });
  assert.equal(TXR.overlay(null, f), null);
  assert.equal(TXR.current(take(), f), null);
  assert.equal(TXR.view(take(), f).status, 'pending');
  assert.equal(TXR.view(null, f).status, 'none');
});

test('correct: same number of words keeps their times', () => {
  const f = fresh();
  TXR.correct(take(), f, [{ start: 4.5, end: 5.1, text: 'graphs, yes', why: 'the person said so' }], { by: 'claude', seconds: SECONDS });
  const o = TXR.overlay(take(), f);
  assert.deepEqual(o.words.slice(5, 7), [[4.54, 4.74, 'graphs,'], [4.74, 5.06, 'yes']]);
  assert.equal(o.words.length, WORDS.length);
  assert.deepEqual(o.words[4], WORDS[4]); assert.deepEqual(o.words[7], WORDS[7]);   // neighbours untouched
  assert.deepEqual(o.whisperWords, WORDS);                                             // Whisper's read is still there
  const { editedAt, ...rv } = o.review; assert.ok(editedAt > 0, 'when it was edited');
  assert.deepEqual(rv, { status: 'pending', edited: true, approved: false, editedBy: 'claude', approvedBy: null, approvedAt: null });
});

test('correct: another number of words is spread by letters inside the span', () => {
  const f = fresh();
  const r = TXR.correct(take(), f, [{ start: 13.1, end: 13.92, text: 'a splitting layer', why: 'speech pieces' }], { seconds: SECONDS });
  const neu = r.words.filter(w => w[0] >= 13.1 && w[0] < 13.92);
  assert.equal(text(neu), 'a splitting layer');
  tidy(neu, 13.1, 13.92);
  assert.equal(neu[0][0], 13.1);
  const len = w => w[1] - w[0];
  assert.ok(len(neu[1]) > len(neu[2]) && len(neu[2]) > len(neu[0]), 'longer words get more time');
  assert.equal(r.words.length, WORDS.length + 1);
  assert.deepEqual(r.words.map(w => w[0]), [...r.words.map(w => w[0])].sort((a, b) => a - b), 'still in time order');
});

test('correct: stacked zero-length words do not hand their times to the right words', () => {
  const f = fresh();   // "You, I, and, and, and." is 5 words, 3 of them stacked on 10.55: the 5 names must not land there
  const r = TXR.correct(take(), f, [{ start: 9.3, end: 10.6, text: 'Uma, Ivy, Anders, Andy, Anna', why: 'the person listed the names' }], { seconds: SECONDS });
  const neu = r.words.filter(w => w[0] >= 9.3 && w[0] < 10.6);
  assert.equal(text(neu), 'Uma, Ivy, Anders, Andy, Anna');
  tidy(neu, 9.3, 10.6);
  assert.equal(TXR.flags(neu).uncertain.length, 0);
});

test('correct: new words stay clear of kept words that reach into the span', () => {
  const f = fresh(), t = take([[1, 2.4, 'before'], [2.4, 2.6, 'x'], [2.9, 4, 'after']]);
  const r = TXR.correct(t, f, [{ start: 2, end: 3, text: 'one two three', why: 'heard it' }]);
  assert.equal(text(r.words), 'before one two three after');
  tidy(r.words, 1, 4);
  // a span thinner than a hundredth still gives words that do not end before they start
  const g = fresh(), thin = TXR.correct(take([[1, 1, 'uh'], [2, 3, 'ok']]), g, [{ start: 0.999, end: 1.003, text: 'oh no', why: 'heard it' }]);
  thin.words.forEach(w => assert.ok(w[1] >= w[0]));
});

test('correct: text "" removes the words and leaves the neighbours alone', () => {
  const f = fresh();
  const r = TXR.correct(take(), f, [{ start: 23.8, end: 24.6, text: '', why: 'noise, not words' }]);
  assert.deepEqual(r.words, WORDS.slice(0, -2));
  assert.deepEqual(r.changes.map(c => [c.from, c.to]), [['s s', '']]);
  // half-open span: the stacked "and"s at 10.55 go, "I," ending there and "rain" stay
  const r2 = TXR.correct(take(), f, [{ start: 10.5, end: 10.6, text: '', why: 'stacked junk' }]);
  assert.equal(r2.words.length, WORDS.length - 5);
  assert.ok(r2.words.some(w => w[2] === 'I,') && r2.words.some(w => w[2] === 'rain') && !r2.words.some(w => /^and/.test(w[2])));
  assert.throws(() => TXR.correct(take(), f, [{ start: 17, end: 18, text: '', why: 'nothing there' }]), is400);
});

test('correct: refuses bad changes and saves nothing', () => {
  const f = fresh(), t = take(), ok = { start: 3, end: 3.6, text: 'pre-built', why: 'heard it' };
  assert.throws(() => TXR.correct(t, f, [{ ...ok, why: '' }]), e => is400(e) && /why/.test(e.message));
  assert.throws(() => TXR.correct(t, f, [{ ...ok, why: '   ' }]), is400);
  assert.throws(() => TXR.correct(t, f, [{ ...ok, end: 3 }]), e => is400(e) && /start < end/.test(e.message));
  assert.throws(() => TXR.correct(t, f, [{ ...ok, start: 4 }]), is400);
  assert.throws(() => TXR.correct(t, f, [{ ...ok, text: null }]), is400);
  assert.throws(() => TXR.correct(t, f, [{ start: 4, end: 5, text: 'b', why: 'y' }, ok, { start: 3.5, end: 4.2, text: 'c', why: 'z' }]), e => is400(e) && /overlaps/.test(e.message));
  assert.throws(() => TXR.correct(t, f, [null]), is400);
  assert.throws(() => TXR.correct(t, f, []), is400);
  assert.throws(() => TXR.correct(t, f, [{ start: 26, end: 29, text: 'way past the end', why: 'x' }], { seconds: SECONDS }), e => is400(e) && /past the end/.test(e.message));
  assert.throws(() => TXR.correct(null, f, [ok]), e => e.code === 409);
  assert.equal(TXR.read(f), null);
  TXR.correct(t, f, [ok, { start: 3.6, end: 4.45, text: 'of course', why: 'touching spans are fine' }]);
});

test('the changes log keeps from, to, why, by; a second correct builds on the first', () => {
  const f = fresh();
  TXR.correct(take(), f, [{ start: 12.3, end: 12.95, text: 'Raindrop.', why: 'effect name in the menu' }], { by: 'claude' });
  const r = TXR.correct(take(), f, [{ start: 3, end: 3.6, text: 'pre-built', why: 'the person said so' }], { by: 'codex' });
  assert.equal(r.changes.length, 2);
  const [a, b] = r.changes;
  assert.deepEqual([a.start, a.end, a.from, a.to, a.why, a.by], [12.3, 12.95, 'Room drop.', 'Raindrop.', 'effect name in the menu', 'claude']);
  assert.deepEqual([b.from, b.to, b.why, b.by], ['all -built', 'pre-built', 'the person said so', 'codex']);
  assert.ok(a.at <= b.at && Number.isFinite(a.at));
  const o = TXR.overlay(take(), f);
  assert.ok(text(o.words).includes('Raindrop.') && text(o.words).startsWith('pre-built of course'), 'both fixes are in');
  assert.equal(o.words.length, WORDS.length - 2);
  assert.equal(o.review.editedBy, 'codex');
  const v = TXR.view(take(), f, { pieces: PIECES, seconds: SECONDS, source: 'rec/a.mp4' });
  assert.equal(v.changes.length, 2); assert.equal(v.whisper.words, WORDS.length); assert.equal(v.flags.thin, true);
});

test('approve: signs off; any edit after it is pending again', () => {
  const f = fresh(), t = take();
  TXR.correct(t, f, [{ start: 3, end: 3.6, text: 'pre-built', why: 'heard it' }]);
  TXR.approve(t, f, { by: 'chat', message: 12 });
  let o = TXR.overlay(t, f);
  assert.equal(o.review.status, 'approved'); assert.equal(o.review.approved, true); assert.equal(o.review.approvedBy, 'chat');
  assert.equal(TXR.read(f).approvedMessage, 12);
  TXR.correct(t, f, [{ start: 23.8, end: 24.6, text: '', why: 'noise' }]);
  o = TXR.overlay(t, f);
  assert.deepEqual([o.review.status, o.review.approved, o.review.approvedBy, o.review.approvedAt], ['pending', false, null, null]);
  assert.equal(TXR.read(f).changes.length, 2, 'the log survives the sign-off');
  TXR.approve(t, f);
  assert.equal(TXR.overlay(t, f).review.approvedBy, 'page');
  TXR.replace(t, f, [[3, 3.5, 'pre-built'], [4.3, 4.5, 'of']], 'the person retyped it');
  assert.equal(TXR.overlay(t, f).review.status, 'pending');
});

test('approve with no edits', () => {
  const f = fresh(), t = take(), o = (TXR.approve(t, f), TXR.overlay(t, f));
  assert.deepEqual(o.words, WORDS);
  assert.deepEqual([o.review.status, o.review.edited, o.review.approved, o.review.approvedBy], ['approved', false, true, 'page']);
  assert.throws(() => TXR.approve({}, f), e => e.code === 409);
});

test('replace: checks the order and the take length', () => {
  const f = fresh(), t = take(), o = { seconds: SECONDS };
  assert.throws(() => TXR.replace(t, f, [[5, 5.5, 'b'], [3, 3.5, 'a']], 'x', o), e => is400(e) && /starts before the word before/.test(e.message));
  assert.throws(() => TXR.replace(t, f, [[3, 3.5, 'a'], [29, 30, 'late']], 'x', o), e => is400(e) && /past the end/.test(e.message));
  assert.throws(() => TXR.replace(t, f, [[3, 2.5, 'a']], 'x', o), is400);
  assert.throws(() => TXR.replace(t, f, [[-1, 0.5, 'a']], 'x', o), is400);
  assert.throws(() => TXR.replace(t, f, [[3, 3.5, ' ']], 'x', o), is400);
  assert.throws(() => TXR.replace(t, f, [], 'x', o), is400);
  assert.throws(() => TXR.replace(t, f, 'words', 'x', o), is400);
  assert.throws(() => TXR.replace(t, f, [[3, 3.5, 'a']], '', o), is400);
  assert.equal(TXR.read(f), null);
  const r = TXR.replace(t, f, [[3, 3.456, ' pre-built '], [26.5, 27.2, 'end']], 'the person retyped it', { ...o, by: 'claude' });
  assert.deepEqual(r.words, [[3, 3.46, 'pre-built'], [26.5, 27.2, 'end']]);
  const c = r.changes.at(-1);
  assert.deepEqual([c.from, c.to, c.why, c.by, c.whole], [text(WORDS), 'pre-built end', 'the person retyped it', 'claude', true]);
  assert.deepEqual(TXR.overlay(t, f).words, r.words);
});

test('a review made for another read is ignored', () => {
  const f = fresh(), t = take();
  TXR.correct(t, f, [{ start: 3, end: 3.6, text: 'pre-built', why: 'heard it' }]); TXR.approve(t, f);
  const again = take([...WORDS.slice(0, -1), [24.22, 24.5, 'yes']]);   // Whisper read the take again, other words
  assert.notEqual(TXR.sig(again.words), TXR.sig(t.words));
  assert.equal(TXR.current(again, f), null);
  const o = TXR.overlay(again, f);
  assert.deepEqual(o.words, again.words);
  assert.deepEqual(o.review, { status: 'pending', edited: false, approved: false });
  assert.equal(TXR.overlay(t, f).review.status, 'approved', 'the old read still has its sign-off');
  // a fix on the new read starts from the new words, not the stale review
  const r = TXR.correct(again, f, [{ start: 23.8, end: 24.3, text: '', why: 'noise' }]);
  assert.equal(r.changes.length, 1); assert.equal(text(r.words), text(again.words.filter(w => w[2] !== 's')));
});

test('reset puts Whisper\'s words back', () => {
  const f = fresh(), t = take();
  TXR.reset(f);   // nothing to drop: fine
  TXR.correct(t, f, [{ start: 3, end: 3.6, text: 'pre-built', why: 'heard it' }]); TXR.approve(t, f);
  TXR.reset(f);
  assert.equal(TXR.read(f), null);
  assert.deepEqual(TXR.overlay(t, f).words, WORDS);
  assert.equal(TXR.overlay(t, f).review.status, 'pending');
  assert.ok(readdirSync(join(f, '..')).some(n => n.includes('.dropped-')), 'the dropped review is kept aside');
});

test('flags on the real garbled read', () => {
  const fl = TXR.flags(WORDS, PIECES, SECONDS);
  assert.equal(fl.thin, true); assert.ok(fl.note); assert.ok(fl.wps < 1.2); assert.equal(fl.words, 23); assert.equal(fl.pieces.length, 24);
  assert.deepEqual(fl.gaps.map(g => g.start), [0.95, 5.25, 7.35, 8.4, 14.25, 16.85, 17.95, 18.85, 19.9, 21, 22.8, 25.05, 25.85]);
  assert.deepEqual(fl.gaps[0], { start: 0.95, end: 2.95 });
  const why = i => (fl.uncertain.find(u => u.i === i) || {}).why || '';
  assert.match(why(6), /not a word/);                       // ".s."
  assert.match(why(21), /not a word/); assert.match(why(22), /not a word/); assert.match(why(22), /repeated/);   // "s" "s"
  assert.match(why(3), /no length/);                        // "course" 4.44-4.44
  assert.match(why(11), /no length/);
  for (const i of [12, 13]) { assert.match(why(i), /no length/); assert.match(why(i), /stacked/); assert.match(why(i), /repeated/); }
  for (const i of [0, 4, 8, 10, 14, 20]) assert.equal(why(i), '', `"${WORDS[i][2]}" is fine`);   // "a", "I," are real short words
  assert.deepEqual(fl.uncertain.map(u => u.i), [3, 6, 11, 12, 13, 21, 22]);
  // a healthy read is not thin; with no pieces the take length is the measure
  const good = Array.from({ length: 30 }, (_, i) => [i * 0.3, i * 0.3 + 0.25, 'word']);
  assert.equal(TXR.flags(good, null, 10).thin, false);
  assert.equal(TXR.flags(WORDS, null, SECONDS).thin, true);
  assert.deepEqual([TXR.flags([]).thin, TXR.flags([]).wps], [false, null]);
});

test('gateOn reads STUDIO_TX_SIGNOFF', () => {
  const was = process.env.STUDIO_TX_SIGNOFF;
  const mode = process.env.STUDIO_MODE;
  try {
    process.env.STUDIO_TX_SIGNOFF = '1';
    assert.equal(TXR.gateOn(), false, 'AI-first can review the transcript without requiring sign-off');
    process.env.STUDIO_MODE = 'gated';
    for (const v of ['1', 'on', 'TRUE', 'yes']) { process.env.STUDIO_TX_SIGNOFF = v; assert.equal(TXR.gateOn(), true, v); }
    for (const v of ['0', '', 'off', 'no']) { process.env.STUDIO_TX_SIGNOFF = v; assert.equal(TXR.gateOn(), false, v); }
    delete process.env.STUDIO_TX_SIGNOFF; assert.equal(TXR.gateOn(), false);
    process.env.STUDIO_TX_SIGNOFF = '1'; assert.equal(TXR.view(null, 'x.tx.json').gate, true);
  } finally { if (mode === undefined) delete process.env.STUDIO_MODE; else process.env.STUDIO_MODE = mode;
    if (was === undefined) delete process.env.STUDIO_TX_SIGNOFF; else process.env.STUDIO_TX_SIGNOFF = was; }
});

// fix-the-rest additions: word times from the speech (heard), old times outside the span are not kept, smeared words flagged
test('correct() uses heard times from the speech and spreads only the words not heard', () => {
  const dir = mkdtempSync(join(tmpdir(), 'txr-heard-')), tf = join(dir, 'a.tx.json');
  const t = { duration: 20, words: [[10, 10.2, 'x'], [14.3, 14.6, 'to']] };
  const r = TXR.correct(t, tf, [{ start: 15.15, end: 16.6, text: 'and I will show', why: 'the person said it', heard: [[15.15, 15.2], null, [15.34, 15.46], [15.46, 15.54]] }]);
  const ws = r.words.filter(w => w[0] >= 15);
  assert.deepEqual(ws.map(w => w[2]), ['and', 'I', 'will', 'show']);
  assert.deepEqual([ws[0][0], ws[0][1]], [15.15, 15.2]);
  assert.ok(ws[1][0] >= 15.2 && ws[1][1] <= 15.34, 'the unheard word sits between its heard neighbours');
  assert.equal(r.changes.at(-1).timed, 'from the speech');
});
test('correct() does not keep an old time that lies outside the span', () => {
  const dir = mkdtempSync(join(tmpdir(), 'txr-room-')), tf = join(dir, 'a.tx.json');
  const t = { duration: 20, words: [[11.72, 12.48, 'room'], [12.48, 12.95, 'drop,.']] };
  const r = TXR.correct(t, tf, [{ start: 11.9, end: 12.95, text: 'Room drop.', why: 'effect 9 on its speech piece' }]);
  assert.ok(r.words[0][0] >= 11.9, 'Room starts inside the span, not at Whisper\'s early 11.72');
});
test('flags() marks a word that runs across two speech pieces', () => {
  const f = TXR.flags([[11.72, 12.48, 'room']], [[11.05, 12.25, 11.1], [12.25, 13.05, 12.3]], 20);
  assert.ok(f.uncertain.some(u => /speech pieces/.test(u.why)));
});
test('correct() never loops on a heard time that lies outside its span', () => {
  const dir = mkdtempSync(join(tmpdir(), 'txr-loop-')), tf = join(dir, 'a.tx.json');
  const t = { duration: 20, words: [[10, 10.2, 'x'], [14.3, 14.6, 'to']] };
  const r = TXR.correct(t, tf, [{ start: 15, end: 16, text: 'one two three', why: 'the person said it', heard: [[14.2, 14.4], [15.2, 15.4], [18, 18.5]] }]);
  assert.deepEqual(r.words.filter(w => w[0] >= 15).map(w => w[2]), ['one', 'two', 'three']);
  assert.ok(r.words.filter(w => w[0] >= 15).every(w => w[0] >= 15 && w[1] <= 16.01), 'all inside the span');
});

test('a fix that only moves times (same words, same order) keeps the sign-off; another word, order or count is pending again', () => {
  const f = fresh(), t = take(), W = [[3, 3.5, 'pre-built'], [4.3, 4.5, 'of'], [26.5, 27.2, 'end']];
  TXR.replace(t, f, W, 'the person retyped it'); TXR.approve(t, f, { by: 'chat', message: 7 });
  const moved = [[3, 3.4, 'pre-built'], [4.2, 4.6, 'of'], [26.4, 27.1, 'end']];
  let r = TXR.replace(t, f, moved, 'three end words retimed from the speech');
  assert.deepEqual([r.status, r.approvedBy, r.approvedMessage, r.changes.at(-1).timesOnly], ['approved', 'chat', 7, true], 'set_transcript, times only: still signed off');
  assert.deepEqual(TXR.overlay(t, f).words, moved, 'the new times are used');
  r = TXR.correct(t, f, [{ start: 26.3, end: 27.3, text: 'end', why: 'heard it', heard: [[26.6, 27.2]] }]);
  assert.deepEqual([r.status, r.changes.at(-1).timesOnly], ['approved', true], 'correct_transcript, times only: still signed off');
  for (const [words, what] of [[[[3, 3.4, 'prebuilt'], [4.2, 4.6, 'of'], [26.4, 27.1, 'end']], 'another word'], [[[3, 3.4, 'of'], [4.2, 4.6, 'pre-built'], [26.4, 27.1, 'end']], 'another order'], [[[3, 3.4, 'pre-built'], [4.2, 4.6, 'of']], 'a word fewer']]) {
    const g = fresh(); TXR.replace(t, g, W, 'x'); TXR.approve(t, g);
    const x = TXR.replace(t, g, words, 'y');
    assert.deepEqual([x.status, x.approvedBy, !!x.changes.at(-1).timesOnly], ['pending', undefined, false], what);
  }
  const p = fresh(); TXR.replace(t, p, W, 'x');
  assert.equal(TXR.replace(t, p, moved, 'y').status, 'pending', 'not signed off before: still pending');
});
