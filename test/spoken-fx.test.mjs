// Spoken effects (kit/spoken-fx.cjs): the check on a plan, save and read back, the merge, and finding where the names
// are said in a word list with joined, split and misheard names. No server, no render.
// Run: node --test test/spoken-fx.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SF = createRequire(import.meta.url)('../kit/spoken-fx.cjs');
const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const PY = process.env.PYTHON || [join(ROOT, '.venv', 'bin', 'python'), join(ROOT, '.venv', 'Scripts', 'python.exe')].find(f => existsSync(f)) || (process.platform === 'win32' ? 'py' : 'python3');
const HAVE_PY = spawnSync(PY, ['--version']).status === 0;
const DIR = mkdtempSync(join(tmpdir(), 'spoken-fx-test-'));
test.after(() => rmSync(DIR, { recursive: true, force: true }));

test('the catalog lists the 21 and the extras; the 20 said by name, and the presenter flicker placed where the editor chooses', () => {
  const c = SF.catalog();
  assert.equal(c.effects.length, 21);
  assert.deepEqual(c.effects.filter(e => e.said === false).map(e => e.id), ['presenter-flicker']);
  assert.deepEqual(Object.keys(c.effects[0]), ['id', 'name', 'aliases', 'does', 'seconds', 'fullscreen']);
  assert.deepEqual(c.extras.map(x => x.id), ['panel', 'intro-title', 'cta']);
});

test('validate: a good plan passes and comes back sorted and rounded', () => {
  const v = SF.validate({ effects: [{ id: 'room-drop', start: 6, end: 7.004 }, { id: 'cursor-grab', start: 4.1, end: 5.15 }],
    panel: { title: 'IN THIS VIDEO', cta: 'Comment BUILD' },
    intro: { start: 0.9, end: 5.4, text: '20 video effects in 20 seconds', line2: 'built with Claude', accent: 'Claude' },
    cta: { start: 14.15, end: 16.75, words: [[14.3, 'Comment'], [14.68, 'BUILD']], keyword: 'BUILD', handle: 'the.aigent', card: "BUILD and I'll show you how" } });
  assert.deepEqual(v.errs, []);
  assert.deepEqual(v.plan.effects, [{ id: 'cursor-grab', start: 4.1, end: 5.15 }, { id: 'room-drop', start: 6, end: 7 }]);
  assert.equal(v.plan.cta.words[1][1], 'BUILD');
});

test('validate: refuses unknown ids, bad times, overlaps and unknown keys', () => {
  const errs = x => SF.validate(x).errs.join('\n');
  assert.match(errs({ effects: [{ id: 'nope', start: 1, end: 2 }] }), /unknown effect "nope"/);
  assert.match(errs({ effects: [{ id: 'room-drop', start: 2, end: 2 }] }), /must be after start/);
  assert.match(errs({ effects: [{ id: 'room-drop', start: -1, end: 2 }] }), /0 or more/);
  assert.match(errs({ effects: [{ id: 'room-drop', start: '1', end: 2 }] }), /must be seconds/);
  assert.match(errs({ effects: [{ id: 'room-drop', start: 1, end: 2 }, { id: 'halo-ring', start: 1.5, end: 3 }] }), /cannot overlap/);
  assert.match(errs({ effects: [], extra: 1 }), /unknown key "extra"/);
  assert.match(errs({ intro: { start: 1, end: 2 } }), /intro: text must be text/);
  assert.match(errs({ cta: { start: 1, end: 2, words: [['x', 'y']] } }), /cta: words/);
  assert.match(errs([]), /must be an object/);
  // back to back is not an overlap
  assert.deepEqual(SF.validate({ effects: [{ id: 'room-drop', start: 1, end: 2 }, { id: 'halo-ring', start: 2, end: 3 }] }).errs, []);
});

test('write and read: the saved file is the contract shape; a bad plan or file throws', () => {
  assert.equal(SF.read(DIR), null);
  SF.write(DIR, { effects: [{ id: 'cursor-grab', start: 4.1, end: 5.15 }] });
  assert.deepEqual(JSON.parse(readFileSync(SF.fileOf(DIR), 'utf8')), { effects: [{ id: 'cursor-grab', start: 4.1, end: 5.15 }], panel: null, intro: null, cta: null });
  assert.deepEqual(SF.read(DIR).effects, [{ id: 'cursor-grab', start: 4.1, end: 5.15 }]);
  assert.throws(() => SF.write(DIR, { effects: [{ id: 'nope', start: 1, end: 2 }] }), /refused/);
  assert.equal(SF.read(DIR).effects.length, 1); // a refused write leaves the file alone
  writeFileSync(SF.fileOf(DIR), '{"effects":[{"id":"nope","start":1,"end":2}]}');
  assert.throws(() => SF.read(DIR), /spoken-fx\.json problems/);
});

test('merge: same id or an overlap is replaced; extras change only when sent', () => {
  const old = { effects: [{ id: 'room-drop', start: 1, end: 2 }, { id: 'halo-ring', start: 3, end: 4 }, { id: 'blade-cut', start: 8, end: 9 }], panel: { title: 'T' }, intro: { start: 0, end: 1, text: 'hi' } };
  const m = SF.merge(old, { effects: [{ id: 'room-drop', start: 5, end: 6 }, { id: 'comic-hit', start: 3.5, end: 4.5 }], intro: null });
  assert.deepEqual(m.effects.map(e => e.id), ['comic-hit', 'room-drop', 'blade-cut']);
  assert.deepEqual(m.panel, { title: 'T' });
  assert.equal(m.intro, null);
  assert.deepEqual(SF.validate(m).errs, []);
});

// a rapid list as a transcript writes it: [start, word], each word 0.3 s long
const W = list => list.map(([start, word]) => ({ start, end: +(start + 0.3).toFixed(2), word }));

test('suggest: finds names said plainly, joined, split, misheard and by alias', () => {
  const words = W([[0.2, 'Here'], [0.5, 'we'], [0.8, 'go.'],
    [1.0, 'Cursor'], [1.3, 'grab,'],        // plain, two words
    [2.0, 'roomdrop,'],                     // joined
    [3.0, 'Post-grid.'],                    // hyphenated into one word
    [4.0, 'vertigo'], [4.3, 'zoom'],
    [4.6, 'halo'],                          // alias, 0.6 s after the one before
    [6.0, 'rum'], [6.3, 'drop'],            // a second, worse hearing of room drop: the exact one wins
    [7.0, 'blade'], [7.3, 'cuts'],          // one letter off
    [8.0, 'code'], [8.3, 'by'],             // a known mishearing
    [9.0, 'lay'], [9.3, 'er'], [9.6, 'split'], // split into three
    [10.5, 'and'], [10.8, 'that'], [11.1, 'is'], [11.4, 'it.']]);
  const r = SF.suggest(words, 12);
  const by = Object.fromEntries(r.suggestions.map(s => [s.id, s]));
  assert.deepEqual(r.suggestions.map(s => s.id), ['cursor-grab', 'room-drop', 'post-grid', 'vertigo-zoom', 'halo-ring', 'blade-cut', 'code-body', 'layer-split']);
  assert.deepEqual([by['cursor-grab'].start, by['cursor-grab'].end, by['cursor-grab'].confidence], [0.9, 1.9, 1]); // next name at 1.9, inside the 1.6 s limit
  assert.deepEqual([by['room-drop'].start, by['room-drop'].heard, by['room-drop'].confidence], [1.9, 'roomdrop,', 1]);
  assert.equal(by['vertigo-zoom'].end, 4.5); // cut short by halo
  assert.equal(by['halo-ring'].how, 'alias');
  assert.equal(by['halo-ring'].end, 5.9); // 4.5 + the longest 1.4 s, the next name is later
  assert.equal(by['blade-cut'].how, 'sounds like');
  assert.equal(by['blade-cut'].confidence, 0.7);
  assert.equal(by['code-body'].confidence, 0.9);
  assert.equal(by['layer-split'].heard, 'lay er split');
  assert.equal(r.notFound.length, 12);
  assert.ok(r.notFound.some(x => x.id === 'dust-away') && !r.notFound.some(x => x.id === 'room-drop'));
  // what it suggests can be saved as it is
  assert.deepEqual(SF.validate({ effects: r.suggestions.map(({ id, start, end }) => ({ id, start, end })) }).errs, []);
});

test('suggest: plain talk fires nothing, and the last effect stops at the end of the video', () => {
  assert.equal(SF.suggest(W([[0, 'I'], [0.3, 'posted'], [0.6, 'a'], [0.9, 'grid'], [1.2, 'of'], [1.5, 'colours'], [1.8, 'in'], [2.1, 'my'], [2.4, 'room']]), 3).suggestions.length, 0);
  const r = SF.suggest(W([[5.0, 'dust'], [5.3, 'away']]), 5.8);
  assert.deepEqual(r.suggestions.map(s => [s.id, s.start, s.end]), [['dust-away', 4.9, 5.8]]);
  assert.deepEqual(SF.suggest([], 0).suggestions, []);
});

// Lining names up on speech pieces. Fake pieces, 0.9 s long with the sound 0.2 s in, unless given.
const IDS = SF.catalog().effects.filter(e => e.said !== false).map(e => e.id); // the names that are said
const PC = (start, len = 0.9) => ({ start, end: +(start + len).toFixed(2), onset: +(start + 0.2).toFixed(2) });
const FOUR = ['cursor-grab', 'clone-line', 'color-flip', 'halo-ring'];

test('align: no words at all, one piece per name: every name takes its piece in order', () => {
  const r = SF.align([], 21, IDS.map((_, i) => PC(i)));
  assert.deepEqual(r.suggestions.map(s => s.id), IDS);
  assert.ok(r.suggestions.every(s => s.source === 'aligned' && s.confidence === 0.5));
  assert.deepEqual(r.suggestions.slice(0, 2).map(s => [s.start, s.end]), [[0.1, 1], [1.1, 2]]); // onset - 0.1, to 0.1 before the next start
  assert.deepEqual([r.suggestions[19].start, r.suggestions[19].end], [19.1, 19.9]); // the last one ends with its piece
  assert.deepEqual([r.notFound, r.alsoSpoken], [[], []]);
  assert.deepEqual(SF.validate({ effects: r.suggestions.map(({ id, start, end }) => ({ id, start, end })) }).errs, []);
});

test('align: heard names are anchors, the others fill the pieces between them', () => {
  // five pieces for four names, the fourth too long for a name; the first and last names are heard
  const r = SF.align(W([[0.2, 'cursor'], [0.5, 'grab'], [5.2, 'halo'], [5.5, 'ring']]), 7, [PC(0), PC(1), PC(2), PC(3, 1.8), PC(5)], FOUR);
  assert.deepEqual(r.suggestions.map(s => [s.id, s.source, s.start]), [['cursor-grab', 'heard', 0.1], ['clone-line', 'aligned', 1.1], ['color-flip', 'aligned', 2.1], ['halo-ring', 'heard', 5.1]]);
  assert.equal(r.suggestions[0].confidence, 1);
  assert.equal(r.suggestions[2].end, 3); // the piece after it took no name: stop where it starts
  assert.deepEqual(r.alsoSpoken.map(a => [a.start, a.end]), [[3.2, 4.8]]);
  // five like pieces: the first name heard on the second piece pins it there, so the first piece is left over
  const m = SF.align(W([[1.2, 'cursor'], [1.5, 'grab']]), 6, [PC(0), PC(1), PC(2), PC(3), PC(4)], FOUR);
  assert.deepEqual(m.suggestions.map(s => [s.id, s.source, s.start]), [['cursor-grab', 'heard', 1.1], ['clone-line', 'aligned', 2.1], ['color-flip', 'aligned', 3.1], ['halo-ring', 'aligned', 4.1]]);
  assert.deepEqual(m.alsoSpoken.map(a => a.start), [0.2]);
});

test('align: intro and CTA pieces (sentences, long pieces) take no name and come back as alsoSpoken', () => {
  const pcs = [{ start: 0, end: 2.4, onset: 0.3 }, PC(2.4, 1.1), PC(3.5), PC(4.5), PC(5.5, 1.1), PC(6.6, 1.2), PC(7.8), PC(8.8)];
  const words = W([[0.3, 'Four'], [0.6, 'video'], [0.9, 'effects'], [1.2, 'in'], [1.5, 'four'], [1.8, 'seconds'], [2.6, 'built'], [2.9, 'with'], [3.1, 'Claude'],
    // the first three names: nothing transcribed. "comment" is a name word (Comment rain), the other three are not
    [5.6, 'Then'], [5.8, 'comment'], [6.0, 'BUILD'], [6.3, 'and'], [6.8, "I'll"], [7.1, 'show'], [7.4, 'you'],
    [9.0, 'halo'], [9.3, 'ring']]);
  const r = SF.align(words, 10, pcs, FOUR);
  assert.deepEqual(r.suggestions.map(s => [s.id, s.source, s.start, s.end]), [['cursor-grab', 'aligned', 3.6, 4.5], ['clone-line', 'aligned', 4.6, 5.5], ['color-flip', 'aligned', 7.9, 8.8], ['halo-ring', 'heard', 8.9, 9.7]]);
  assert.deepEqual(r.alsoSpoken.map(a => [a.start, a.end, a.text]), [[0.3, 3.5, 'Four video effects in four seconds built with Claude'], [5.7, 7.8, "Then comment BUILD and I'll show you"]]);
  assert.deepEqual(r.alsoSpoken[1].words[2], [6, 'BUILD']);
  assert.deepEqual(r.notFound, []);
});

test('align: too few pieces leaves names notFound; a sentence piece gives 0.3; long pieces, the 2.5 s cap, a bad order', () => {
  const r = SF.align([], 5, [PC(0), PC(1)], ['cursor-grab', 'clone-line', 'color-flip']);
  assert.deepEqual([r.suggestions.length, r.notFound.length], [2, 1]);
  const s = SF.align(W([[0.1, 'so'], [0.3, 'here'], [0.5, 'we']]), 5, [PC(0)], ['cursor-grab']);
  assert.deepEqual([s.suggestions[0].source, s.suggestions[0].confidence], ['aligned', 0.3]);
  assert.equal(SF.align([], 30, [PC(0, 5), PC(5)], ['dust-away']).suggestions[0].start, 5.1); // the long piece is passed over
  assert.equal(SF.align([], 30, [PC(1, 5)], ['dust-away']).suggestions[0].end, 3.6); // never longer than 2.5 s
  assert.throws(() => SF.align([], 5, [PC(0)], ['nope']), /unknown effect "nope"/);
  assert.deepEqual(SF.align(W([[1, 'room'], [1.3, 'drop']]), 5, []).suggestions.map(x => [x.id, x.source]), [['room-drop', 'heard']]); // no pieces: only what was heard
});

test('align: an effect that is not said (the presenter flicker) is refused in the order, so it never takes a piece', () => {
  // taking a piece would push every name after it one piece late
  assert.throws(() => SF.align([], 5, [PC(0), PC(1), PC(2)], ['cursor-grab', 'presenter-flicker', 'clone-line']), /"presenter-flicker" is not said/);
});

test('the Whisper hint words are the names that are said, never the presenter flicker', { skip: !HAVE_PY && 'no python' }, () => {
  const p = spawnSync(PY, ['-c', 'import sys; sys.path.insert(0, sys.argv[1]); from tx_chunks import hint_words; print(hint_words())', join(ROOT, 'kit', 'studio')], { encoding: 'utf8' });
  const words = p.stdout.trim();
  assert.ok(words.includes('Room drop'), p.stderr || words);
  assert.ok(!/presenter flicker/i.test(words), words);
});

test('spokenWords: pieces go on the output clock as the words do (in, out, pad, earlier segs)', () => {
  const job = join(DIR, 'job'), build = join(job, 'build');
  mkdirSync(build, { recursive: true });
  writeFileSync(join(build, 'cut.json'), JSON.stringify({ segs: [{ file: 'a.mp4', in: 2, out: 5, pad: 0.5 }, { file: 'a.mp4', in: 10, out: 12 }] }));
  writeFileSync(join(build, 'words.json'), JSON.stringify({ 'a.mp4': [[10.3, 10.8, 'clone'], [10.8, 11, 'line']] }));
  let calls = 0;
  const provider = () => { calls++; return [[1, 1.9, 1.2], [3, 3.9, 3.2], [4.6, 5.4, 4.8], [5.4, 6, 5.5], [10, 11, 10.2]]; };
  assert.deepEqual(SF.pieces(job, provider), [{ start: 1, end: 1.9, onset: 1.2 }, { start: 2.6, end: 3, onset: 2.8 }, { start: 3.5, end: 4.5, onset: 3.7 }]);
  assert.equal(calls, 1); // the file both segs share is read once
  const r = SF.spokenWords(job, { order: ['cursor-grab', 'clone-line'], provider });
  assert.equal(r.seconds, 5.5);
  assert.deepEqual(r.suggestions.map(s => [s.id, s.source, s.start]), [['cursor-grab', 'aligned', 1.1], ['clone-line', 'heard', 3.6]]);
  assert.deepEqual(r.alsoSpoken.map(a => a.start), [2.8]);
  assert.deepEqual(SF.spokenWords(job, { align: false, provider }).suggestions.map(s => s.id), ['clone-line']);
  const broken = SF.spokenWords(job, { provider: () => { throw new Error('no python'); } });
  assert.match(broken.note, /pauses could not be read/);
  assert.deepEqual(broken.suggestions.map(s => s.id), ['clone-line']);
});
