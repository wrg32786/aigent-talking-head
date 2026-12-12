// Hand tweaks and locks (kit/card-pins.cjs): what the person set on the storyboard is saved apart from the agent's card
// edits, put back on every draft, and the agent's tools refuse on what they locked. No server, no render.
// Run: node --test test/card-pins.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { withOverrides } from '../kit/motion/render.mjs';

const require = createRequire(import.meta.url);
const P = require('../kit/card-pins.cjs'), CE = require('../kit/card-edits.cjs'), R = require('../kit/rules.cjs');
const ROOT = mkdtempSync(join(tmpdir(), 'card-pins-test-'));
test.after(() => rmSync(ROOT, { recursive: true, force: true }));

const flips = () => [
  { start: 0.1, end: 1.4, text: 'Every effect in this', mode: 0, hero: [1] },
  { start: 1.5, end: 2.4, text: 'Land is the Hebdo', mode: 7, entrance: 'slam', hero: [3] },
  { start: 2.5, end: 4.1, text: 'and then the rest', mode: 0 },
];
function job(name) {
  const jd = join(ROOT, 'jobs', name), build = join(jd, 'build'); mkdirSync(build, { recursive: true });
  const cut = { segs: [{ file: 'a.mp4', in: 0, out: 7 }], titles: 'ovlt/%04d.png', inserts: [{ file: '/tmp/a.mp4', at: 2.5, dur: 1, place: 'top' }, { file: 'm.mp4', at: 0, dur: 5, motion: true }] };
  writeFileSync(join(build, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ captionStyle: 'kinetic', flips: flips() }) + ';\n');
  writeFileSync(join(build, 'cut.json'), JSON.stringify(cut));
  return { jd, build, caps: () => R.readCaptions(join(build, 'captions.js')), cut: () => JSON.parse(readFileSync(join(build, 'cut.json'), 'utf8')) };
}

test('a title, caption and b-roll tweak survive a fresh draft and a card-edit replace', () => {
  const j = job('a'), clip = join(ROOT, 'new.mp4'); writeFileSync(clip, 'x');
  P.setOverride(j.jd, 'title', { start: 1.5, end: 2.4, text: 'Every effect' });
  P.setOverride(j.jd, 'caption', { start: 0.1, end: 1.4, text: 'Every single effect' });
  P.setOverride(j.jd, 'broll', { at: 2.5, clip: 'c1', file: clip, name: 'My clip' });
  const log = P.applyToBuild(j.build);
  assert.ok(log.some(l => /title "Every effect"/.test(l)) && log.some(l => /caption at 0.1s/.test(l)) && log.some(l => /B-roll at 2.5s is "My clip"/.test(l)), log.join('|'));
  const t = j.caps().flips.find(f => f.mode === 7), c = j.caps().flips.find(f => f.mode === 0 && f.start === 0.1);
  assert.equal(t.text, 'Every effect'); assert.equal(t.entrance, 'slam'); assert.equal(t.pinned, true);
  assert.equal(c.text, 'Every single effect');
  assert.equal(j.cut().inserts[0].file, clip);
  assert.equal(j.cut().inserts[1].file, 'm.mp4', 'a motion insert is never swapped');
  // applying again changes nothing
  const before = readFileSync(join(j.build, 'captions.js'), 'utf8');
  assert.deepEqual(P.applyToBuild(j.build), []); assert.equal(readFileSync(join(j.build, 'captions.js'), 'utf8'), before);
  // a new draft: the picker starts over, the agent's card edit tries to replace that title, the person's version still wins
  writeFileSync(join(j.build, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ captionStyle: 'kinetic', flips: flips() }) + ';\n');
  CE.write(j.jd, { titles: { add: [{ start: 1.5, end: 2.4, text: 'Agent title' }], remove: [] } });
  CE.applyToBuild(j.build); P.applyToBuild(j.build);
  assert.equal(j.caps().flips.filter(f => f.mode === 7).map(f => f.text).join(), 'Every effect');
});

test('take a tweak back and the next draft goes back to the picker', () => {
  const j = job('b');
  P.setOverride(j.jd, 'title', { start: 1.5, end: 2.4, text: 'Mine' });
  P.clearOverride(j.jd, 'title', { start: 1.5, end: 2.4 });
  assert.deepEqual(P.applyToBuild(j.build), []);
  assert.equal(j.caps().flips.find(f => f.mode === 7).text, 'Land is the Hebdo');
});

test('bad input is refused in plain words and a hand-edited file never stops a draft', () => {
  const j = job('c');
  assert.throws(() => P.setOverride(j.jd, 'title', { start: 2, end: 1, text: 'x' }), /must be after start/);
  assert.throws(() => P.setOverride(j.jd, 'title', { start: 1, end: 2, text: '' }), /words/);
  assert.throws(() => P.setOverride(j.jd, 'caption', { start: 1, end: 2, text: 'x'.repeat(81) }), /up to 80/);
  assert.throws(() => P.setOverride(j.jd, 'motion', { track: 'Bad Name', scene: 's', params: { a: 1 } }), /track, scene and params/);
  assert.throws(() => P.setOverride(j.jd, 'motion', { track: 't', scene: 's', params: { a: { x: 1 } } }), /simple values/);
  assert.throws(() => P.setLock(j.jd, 'card', { start: 1, end: 1 }, true), /must be after start/);
  writeFileSync(P.fileOf(j.jd), '{ not json'); assert.deepEqual(P.applyToBuild(j.build), []);
  writeFileSync(P.fileOf(j.jd), JSON.stringify({ overrides: { titles: [{ start: 'a' }], broll: [{ at: 1 }] }, locks: { cards: [null], motion: ['Bad Name'] } }));
  assert.deepEqual(P.read(j.jd).locks, { cards: [], motion: [] }); assert.deepEqual(P.applyToBuild(j.build), []);
});

test('a re-cut: a tweak with no words under it is lost with a line, and the locks stay', () => {
  const j = spoken('d');
  P.setOverride(j.jd, 'title', { start: 1.41, end: 1.49, text: 'Mine' });   // in the pause between two words
  P.setLock(j.jd, 'card', { start: 0, end: 2.5 }, true);
  assert.equal(P.stale(j.jd), false);
  writeFileSync(join(j.build, 'cut.json'), JSON.stringify({ segs: [{ file: 'a.mp4', in: 1, out: 6 }] }));
  assert.equal(P.stale(j.jd), true);
  assert.match(P.applyToBuild(j.build).join(), /title "Mine" did not follow the new cut: no words were said under it, so it has nothing to follow; it is listed on the storyboard/);
  assert.equal(j.caps().flips.find(f => f.mode === 7).text, 'Land is the Hebdo');
  assert.equal(P.view(j.jd, [{ n: 1, start: 0, end: 2.5 }]).cards[0].locked, true);
});

test('locks: the agent is refused with the reason, until the person unlocks', () => {
  const j = job('e');
  P.setLock(j.jd, 'card', { start: 1.5, end: 2.5 }, true);
  assert.throws(() => P.guardRange(j.jd, 1.6, 2, 'B-roll'), /Locked by the user.*0:01\.5 to 0:02\.5.*B-roll.*only they can/s);
  assert.doesNotThrow(() => P.guardRange(j.jd, 2.5, 3, 'B-roll'), 'touching edges is not overlap');
  const e = CE.validate({ titles: { add: [{ start: 1.6, end: 2, text: 'No' }] } }).edits;
  assert.throws(() => P.guardCardEdits(j.jd, e, null, false), /Locked by the user/);
  assert.doesNotThrow(() => P.guardCardEdits(j.jd, CE.validate({ captionsOff: [{ start: 3, end: 3.5 }] }).edits, null, false));
  // replace: true must not drop what is saved inside the locked card
  CE.write(j.jd, { titles: { add: [{ start: 1.6, end: 2, text: 'Old' }], remove: [] } });
  assert.throws(() => P.guardCardEdits(j.jd, CE.validate({ captionsOff: [{ start: 3, end: 3.5 }] }).edits, CE.read(j.jd), true), /would be dropped/);
  P.setLock(j.jd, 'card', { start: 1.5, end: 2.5 }, false);
  assert.doesNotThrow(() => P.guardRange(j.jd, 1.6, 2, 'B-roll'));
  P.setLock(j.jd, 'motion', 'my-track', true);
  assert.throws(() => P.guardMotion(j.jd, 'my-track', 'add scenes'), /motion track "my-track" is locked/);
  assert.doesNotThrow(() => P.guardMotion(j.jd, 'other', 'x'));
});

test('motion scene tweaks: stored per track and scene, merged into a copy of the track', () => {
  const j = job('f');
  P.setOverride(j.jd, 'motion', { track: 't1', scene: 'intro', params: { big: '10/10', size: 90 } });
  P.setOverride(j.jd, 'motion', { track: 't1', scene: 'intro', params: { sub: 'skills' } });
  assert.deepEqual(P.motionOverrides(j.jd, 't1'), { intro: { big: '10/10', size: 90, sub: 'skills' } });
  assert.equal(P.motionOverrides(j.jd, 'other'), null);
  const track = { name: 't1', scenes: [{ id: 'intro', template: 'x', params: { big: '9/10', keep: 1 } }, { id: 'html', html: '<p/>' }] };
  const out = withOverrides(track, P.motionOverrides(j.jd, 't1'));
  assert.deepEqual(out.scenes[0].params, { big: '10/10', keep: 1, size: 90, sub: 'skills' });
  assert.equal(track.scenes[0].params.big, '9/10', 'the saved track is not touched');
  P.clearOverride(j.jd, 'motion', { track: 't1', scene: 'intro' });
  assert.equal(P.motionOverrides(j.jd, 't1'), null);
});

test('view: locked and changed state per card, for the page and get_storyboard', () => {
  const j = job('g');
  P.setLock(j.jd, 'card', { start: 0, end: 1.5 }, true);
  P.setOverride(j.jd, 'title', { start: 1.5, end: 2.4, text: 'Mine' });
  P.setOverride(j.jd, 'broll', { at: 2.6, clip: 'c', file: '/x/y.mp4', name: 'y' });
  const v = P.view(j.jd, [{ n: 1, start: 0, end: 1.5 }, { n: 2, start: 1.5, end: 2.5 }, { n: 3, start: 2.5, end: 4 }]);
  assert.deepEqual(v.cards.map(c => [c.n, c.locked, c.changed]), [[1, true, 0], [2, false, 1], [3, false, 1]]);
  assert.equal(v.cards[1].overrides.titles[0].text, 'Mine'); assert.equal(v.cards[2].overrides.broll[0].name, 'y');
  assert.equal(v.changes, 2);
});

test('review fixes: unlock after a re-cut, an old-cut tweak follows its words on a new save, lone lock keeps the cut, caption and b-roll details', () => {
  const j = spoken('h');
  P.setLock(j.jd, 'card', { start: 0, end: 2.5 }, true);
  P.setOverride(j.jd, 'title', { start: 1.5, end: 2.4, text: 'Old cut' });
  writeFileSync(join(j.build, 'cut.json'), JSON.stringify({ segs: [{ file: 'a.mp4', in: 1, out: 6 }] }));
  assert.equal(P.stale(j.jd), true);
  P.setLock(j.jd, 'card', { start: 0, end: 3 }, true);              // a lock alone does not make old tweaks look current
  assert.equal(P.stale(j.jd), true);
  P.setLock(j.jd, 'card', { start: 0.5, end: 2 }, false);           // different range, still hits: every overlapping lock goes
  assert.deepEqual(P.read(j.jd).locks.cards, []);
  P.setOverride(j.jd, 'title', { start: 2.5, end: 3.5, text: 'New cut' });   // saved on this cut: the old-cut tweak follows its words first
  assert.deepEqual(P.read(j.jd).overrides.titles.map(x => x.text), ['Old cut', 'New cut']); assert.equal(P.stale(j.jd), false);
  assert.ok(Math.abs(P.read(j.jd).overrides.titles[0].start - 0.5) < 0.02, 'moved with its words, never kept at its old time');
  assert.ok(P.read(j.jd).editedAt > 0);
  // a caption tweak needs half the caption inside its range; one whose caption is gone goes back as its own line
  const caps = { flips: [{ start: 0, end: 2, text: 'one', mode: 0 }, { start: 2, end: 4, text: 'two', mode: 0 }] };
  P.apply(caps, { overrides: { titles: [], captions: [{ start: 1.9, end: 2.05, text: 'wrong place' }] } });
  assert.deepEqual(caps.flips.map(f => f.text), ['one', 'two']);
  const gone = { flips: [{ start: 5, end: 6, text: 'later', mode: 0 }] };
  P.apply(gone, { overrides: { titles: [], captions: [{ start: 1, end: 2, text: 'kept' }] } });
  assert.deepEqual(gone.flips.map(f => f.text), ['kept', 'later']);
  // a swap clears what the old clip needed
  const cut = { inserts: [{ file: 'a.png', at: 1, image: true, run: { x: 1 }, cuts: [1] }] }, f = join(ROOT, 'v.mp4'); writeFileSync(f, 'x');
  P.applyBroll(cut, { overrides: { broll: [{ at: 1, file: f, name: 'v' }] } });
  assert.deepEqual(Object.keys(cut.inserts[0]).sort(), ['at', 'file', 'in', 'pinned']);
});

test('reel.cjs and the tools that use the pins still load, and the reel applies the pins on draft, rebuild and after locks', async () => {
  const { spawnSync } = await import('node:child_process');
  for (const f of ['kit/reel.cjs', 'kit/mcp.mjs', 'kit/motion/tools.mjs', 'kit/studio/server.mjs']) assert.equal(spawnSync(process.execPath, ['--check', join(import.meta.dirname, '..', f)]).status, 0, f + ' parses');
  const r = readFileSync(join(import.meta.dirname, '..', 'kit/reel.cjs'), 'utf8');
  assert.equal((r.match(/PINS\.applyToBuild\(build\)/g) || []).length, 4); // and after effects on words (kit/word-edits.cjs)
  assert.match(r, /'--overrides', of/);
});

// words said in a.mp4 and b.mp4 (build/words.json, keyed by file name), so hand changes have words to follow
const SAID = [[0.1, 0.5, 'Every'], [0.5, 0.9, 'effect'], [0.9, 1.4, 'in'], [1.5, 1.9, 'land'], [1.9, 2.1, 'is'], [2.1, 2.4, 'the'], [2.5, 3.0, 'and'], [3.0, 3.5, 'then'], [3.5, 4.1, 'rest']];
function spoken(name) { const j = job(name); writeFileSync(join(j.build, 'words.json'), JSON.stringify({ 'a.mp4': SAID, 'b.mp4': SAID.slice(3, 6).map(w => [w[0] - 1.4, w[1] - 1.4, w[2]]) })); return j; }
const recut = (j, segs) => writeFileSync(join(j.build, 'cut.json'), JSON.stringify({ segs, titles: 'ovlt/%04d.png', inserts: [{ file: '/tmp/a.mp4', at: 1.5, dur: 1, place: 'top' }] }));

test('a re-cut: a title, caption and B-roll swap follow their words to where they are said now', () => {
  const j = spoken('follow'), clip = join(ROOT, 'follow.mp4'); writeFileSync(clip, 'x');
  P.setOverride(j.jd, 'title', { start: 1.5, end: 2.4, text: 'Mine' });
  P.setOverride(j.jd, 'caption', { start: 2.5, end: 4.1, text: 'and the rest of it' });
  P.setOverride(j.jd, 'broll', { at: 2.5, clip: 'c1', file: clip, name: 'My clip' });
  assert.deepEqual(P.read(j.jd).overrides.titles[0].anchor.said, ['land', 'is', 'the'], 'the words said under it are kept');
  recut(j, [{ file: 'a.mp4', in: 1, out: 6 }]);   // the first second is cut: everything is said 1 s earlier
  const shown = P.view(j.jd, [{ n: 1, start: 0, end: 2 }]);
  assert.equal(shown.stale, false); assert.deepEqual(shown.lost, []);
  assert.ok(Math.abs(shown.cards[0].overrides.titles[0].start - 0.5) < 0.02, 'the board shows it where its words are now');
  assert.ok(P.stale(j.jd), 'the board only shows it; the draft saves it');
  const log = P.applyToBuild(j.build);
  assert.ok(log.some(l => /title "Mine" followed its words to 0\.5\d*s \(was 1\.5s\)/.test(l)), log.join('|'));
  assert.ok(log.some(l => /B-roll swap "My clip" followed its words to 1\.5\d*s/.test(l)), log.join('|'));
  const d = P.read(j.jd), t = d.overrides.titles[0];
  assert.ok(Math.abs(t.start - 0.5) < 0.02 && Math.abs(t.end - 1.4) < 0.02, JSON.stringify(t)); assert.equal(P.stale(j.jd), false);
  assert.ok(j.caps().flips.some(f => f.mode === R.TITLE_MODE && f.text === 'Mine' && Math.abs(f.start - 0.5) < 0.02), 'drawn on the new cut');
  assert.equal(j.cut().inserts[0].file, clip, 'the swap lands on the insert at its words');
  assert.ok(d.editedAt > 0 && d.lost.length === 0);
});

test('a re-cut: a change whose words are said more than once, or are gone, is lost and listed, never guessed; dismiss clears it', () => {
  const j = spoken('lost');
  P.setOverride(j.jd, 'title', { start: 1.5, end: 2.4, text: 'Twice' });
  P.setOverride(j.jd, 'caption', { start: 0.1, end: 1.4, text: 'Gone words' });
  recut(j, [{ file: 'a.mp4', in: 1.45, out: 4.2 }, { file: 'b.mp4', in: 0, out: 1.1 }]);   // "land is the" twice, "every effect in" cut out
  const v = P.view(j.jd, [{ n: 1, start: 0, end: 5 }]);
  assert.deepEqual(v.lost.map(l => [l.kind, l.what]), [['title', 'Twice'], ['caption', 'Gone words']]);
  assert.match(v.lost[0].why, /are said 2 times in the new cut, so Studio does not guess which/);
  assert.match(v.lost[1].why, /are not in the new cut/);
  assert.equal(v.cards[0].overrides.titles.length + v.cards[0].overrides.captions.length, 0, 'nothing drawn for them');
  const log = P.applyToBuild(j.build);
  assert.ok(log.filter(l => /did not follow the new cut: .*listed on the storyboard/.test(l)).length === 2, log.join('|'));
  assert.ok(!j.caps().flips.some(f => f.text === 'Twice'), 'not drawn anywhere');
  assert.equal(P.read(j.jd).lost.length, 2, 'kept until dismissed');
  P.dismissLost(j.jd); assert.deepEqual(P.read(j.jd).lost, []);
});

test('an anchor is widened until its words are said once: a title on the 2nd of three "yes" never moves to another "yes"', () => {
  const j = job('yes'), Y = [[0.1, 0.4, 'I'], [0.4, 0.7, 'said'], [0.7, 1.0, 'yes'], [1.0, 1.4, 'today'], [1.6, 1.9, 'yes'], [1.9, 2.1, 'we'], [2.1, 2.4, 'can'], [2.6, 2.9, 'and'], [2.9, 3.2, 'yes'], [3.2, 3.6, 'again']];
  writeFileSync(join(j.build, 'words.json'), JSON.stringify({ 'a.mp4': Y }));
  P.setOverride(j.jd, 'title', { start: 1.6, end: 1.9, text: 'YES' });
  const a = P.read(j.jd).overrides.titles[0].anchor;
  assert.ok(a.said.length > 1 && a.said.includes('yes'), 'widened past the lone word: ' + a.said.join(' '));
  recut(j, [{ file: 'a.mp4', in: 2.5, out: 3.7 }]);   // only "and yes again" is left: one "yes", not the one the title was on
  const v = P.view(j.jd, [{ n: 1, start: 0, end: 2 }]);
  assert.deepEqual(v.lost.map(l => [l.kind, l.what]), [['title', 'YES']]); assert.match(v.lost[0].why, /are not in the new cut/);
  assert.equal(v.cards[0].overrides.titles.length, 0, 'not moved onto the other "yes"');
});

test('words the new cut cannot read: nothing moves, nothing is lost or drawn, and a new hand change waits', () => {
  const j = spoken('unread');
  P.setOverride(j.jd, 'title', { start: 1.5, end: 2.4, text: 'Mine' });
  recut(j, [{ file: 'a.mp4', in: 1, out: 6 }]); rmSync(join(j.build, 'words.json'));
  const v = P.view(j.jd, [{ n: 1, start: 0, end: 7 }]);
  assert.deepEqual(v.lost, []); assert.equal(P.read(j.jd).overrides.titles[0].start, 1.5, 'kept as it was');
  assert.deepEqual(P.applyToBuild(j.build), ['your hand changes are kept as they were: the words of the new cut could not be read, so they were not moved or drawn on it yet']);
  assert.ok(!j.caps().flips.some(f => f.text === 'Mine'), 'not drawn on a cut it was not placed on');
  assert.equal(P.stale(j.jd), true, 'nothing saved'); assert.equal(P.read(j.jd).overrides.titles.length, 1);
  assert.throws(() => P.setOverride(j.jd, 'title', { start: 3, end: 3.5, text: 'New' }), /cannot be read yet, so your earlier hand changes cannot be placed on it/);
  assert.deepEqual(P.read(j.jd).overrides.titles.map(t => t.text), ['Mine']);
});

test('a cut that truly has no words (every piece read, none said): clear works, and set says the cut has no words (Titus on PR 249)', () => {
  const j = spoken('wordless');
  P.setOverride(j.jd, 'title', { start: 1.5, end: 2.4, text: 'Mine' }); P.setOverride(j.jd, 'caption', { start: 2.5, end: 4.1, text: 'and the rest of it' });
  recut(j, [{ file: 'b.mp4', in: 0, out: 3 }]); writeFileSync(join(j.build, 'words.json'), JSON.stringify({ 'b.mp4': [] }));   // B-roll only: read, and silent
  assert.throws(() => P.setOverride(j.jd, 'title', { start: 0.5, end: 1, text: 'New' }), /this cut has no words/);
  P.clearOverride(j.jd, 'title', { start: 1.5, end: 2.4 });   // taking a change back never needs words
  assert.deepEqual([P.read(j.jd).overrides.titles.length, P.read(j.jd).overrides.captions.map(c => c.text)], [0, ['and the rest of it']]);
  P.clearOverride(j.jd, 'caption', { start: 2.5, end: 4.1 });
  P.setOverride(j.jd, 'title', { start: 0.5, end: 1, text: 'New' });   // nothing old left to mix with: a new one is saved on this cut
  assert.deepEqual(P.read(j.jd).overrides.titles.map(t => t.text), ['New']);
});

test('a change taken back while the new cut\'s words are not read yet leaves the others on their own cut, so they still follow their words', () => {
  const j = spoken('unread-clear');
  P.setOverride(j.jd, 'title', { start: 1.5, end: 2.4, text: 'Mine' }); P.setOverride(j.jd, 'caption', { start: 2.5, end: 4.1, text: 'and the rest of it' });
  recut(j, [{ file: 'a.mp4', in: 1, out: 6 }]); const words = readFileSync(join(j.build, 'words.json')); rmSync(join(j.build, 'words.json'));
  P.clearOverride(j.jd, 'title', { start: 1.5, end: 2.4 });
  writeFileSync(join(j.build, 'words.json'), words);   // the words come in
  const c = P.view(j.jd, [{ n: 1, start: 0, end: 7 }]).cards[0].overrides.captions[0];
  assert.ok(c && Math.abs(c.start - 1.5) < 0.05, 'the caption followed its words 1 s earlier: ' + JSON.stringify(c));
});

test('every lost change is kept, past twenty', () => {
  const j = spoken('many');
  for (let i = 0; i < 25; i++) P.setOverride(j.jd, 'title', { start: 4.2 + i * 0.1, end: 4.25 + i * 0.1, text: 'Quiet ' + i });   // over silence: nothing to follow
  recut(j, [{ file: 'a.mp4', in: 0.05, out: 7 }]);
  P.applyToBuild(j.build);
  assert.equal(P.read(j.jd).lost.length, 25); assert.equal(P.read(j.jd).overrides.titles.length, 0);
});

test('a motion tweak saved against the kept board\'s cut keeps that cut, so a title made there still follows its words', () => {
  const j = spoken('kmotion'), K = CE.cutSig(j.jd), tl = P.said(j.build);
  P.setOverride(j.jd, 'title', { start: 1.5, end: 2.4, text: 'Mine' }, { cut: K, tl });
  recut(j, [{ file: 'a.mp4', in: 1, out: 6 }]);   // the draft already wrote its new cut when the motion edit comes
  P.setOverride(j.jd, 'motion', { track: 'bg', scene: 's1', params: { speed: 2 } }, { cut: K, tl });
  assert.equal(P.read(j.jd).cut, K, 'saved against the kept cut, not the new one');
  P.applyToBuild(j.build);
  assert.ok(Math.abs(P.read(j.jd).overrides.titles[0].start - 0.5) < 0.02, 'the title followed its words onto the new cut');
});
