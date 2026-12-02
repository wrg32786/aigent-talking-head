// Card edits (kit/card-edits.cjs): the check on what is saved, the merge, and the apply step on a small job made in a
// temp folder (build/captions.js and cut.json). No server, no render.
// Run: node --test test/card-edits.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const CE = require('../kit/card-edits.cjs'), R = require('../kit/rules.cjs'), CH = require('../kit/choices.cjs');

const ROOT = mkdtempSync(join(tmpdir(), 'card-edits-test-'));
test.after(() => rmSync(ROOT, { recursive: true, force: true }));

// the shape of a real draft: captions, then a misheard title that took its phrase off the caption track
const flips = () => [
  { start: 0.11, end: 1.38, text: 'Every effect in this', mode: 0, words: [[0.11, 0.85, 'Every'], [0.73, 1.15, 'effect'], [0.99, 1.35, 'in'], [1.35, 1.43, 'this']], hero: [1] },
  { start: 1.38, end: 1.54, text: 'reel.', mode: 0, words: [[1.38, 1.43, 'reel.']], hero: [0] },
  { start: 1.54, end: 2.42, text: 'Land is the Hebdo', mode: 0, hero: [3] },
  { start: 2.42, end: 4.17, text: 'States name. Spotlight', hero: [2], mode: 7, entrance: 'slam' },
  { start: 4.29, end: 5.3, text: 'Backdrop', hero: [0], mode: 7, entrance: 'slam' },
  { start: 5.4, end: 6.4, text: 'and the last words', mode: 0 },
];
function job(name, { cut = { segs: [{ file: 'a.mp4', in: 0, out: 7 }], titles: 'ovlt/%04d.png' }, fl = flips() } = {}) {
  const jd = join(ROOT, 'jobs', name), build = join(jd, 'build');
  mkdirSync(build, { recursive: true });
  writeFileSync(join(build, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ captionStyle: 'kinetic', flips: fl }) + ';\n');
  writeFileSync(join(build, 'cut.json'), JSON.stringify(cut));
  return { jd, build, caps: () => R.readCaptions(join(build, 'captions.js')) };
}
const EDITS = { titles: { add: [{ start: 0.1, end: 1.5, text: 'Every effect in this reel' }], remove: [{ start: 2.5, end: 3 }] }, captionsOff: [{ start: 1.5, end: 3.7 }] };

test('validate: a good edit comes back clean, bad ones get plain errors', () => {
  const v = CE.validate({ titles: { add: [{ start: 1.004, end: 2, text: '  Hello   there ' }] } });
  assert.deepEqual(v.errs, []);
  assert.deepEqual(v.edits, { titles: { add: [{ start: 1, end: 2, text: 'Hello there' }], remove: [] }, captionsOff: [] });
  assert.deepEqual(CE.validate({}).edits, CE.EMPTY());
  const bad = [
    [null, /must be an object/], [[], /must be an object/], [{ title: {} }, /unknown key "title"/],
    [{ titles: { put: [] } }, /unknown key "titles.put"/], [{ titles: { add: {} } }, /titles.add must be a list/],
    [{ titles: { add: [{ start: 1, end: 2 }] } }, /text must be/], [{ titles: { add: [{ start: 1, end: 2, text: 'x'.repeat(81) }] } }, /up to 80/],
    [{ titles: { remove: [{ start: 2, end: 1 }] } }, /must be after start/], [{ captionsOff: [{ start: '1', end: 2 }] }, /must be seconds/],
    [{ captionsOff: [{ start: -1, end: 2 }] }, /must be seconds/], [{ captionsOff: [{ start: 1, end: 2, text: 'no' }] }, /unknown key "text"/],
    [{ titles: { add: [{ start: 1, end: 3, text: 'a' }, { start: 2, end: 4, text: 'b' }] } }, /overlaps/],
    // rounds to 1 and 1: no time left
    [{ captionsOff: [{ start: 1, end: 1.004 }] }, /end \(1\) must be after start \(1\)/], [{ titles: { add: [{ start: 2.996, end: 3.004, text: 'a' }] } }, /must be after start/],
  ];
  for (const [x, re] of bad) assert.match(CE.validate(x).errs.join('; '), re, JSON.stringify(x));
});

test('read and write: no file is null, a bad file or a bad edit throws and nothing is written', () => {
  const { jd } = job('rw');
  assert.equal(CE.read(jd), null);
  assert.throws(() => CE.write(jd, { captionsOff: [{ start: 3, end: 1 }] }), /refused/);
  assert.equal(existsSync(CE.fileOf(jd)), false);
  CE.write(jd, EDITS);
  assert.deepEqual(CE.read(jd), CE.validate(EDITS).edits);
  writeFileSync(CE.fileOf(jd), '{ "captionsOff": [{ "start": 3, "end": 1 }] }');
  assert.throws(() => CE.read(jd), /card-edits.json problems/);
  writeFileSync(CE.fileOf(jd), 'nope');
  assert.throws(() => CE.read(jd), /not JSON/);
});

test('merge: adds to what is saved, a new title replaces the one it overlaps, a range is listed once', () => {
  const m = CE.merge(EDITS, { titles: { add: [{ start: 1, end: 2, text: 'New' }, { start: 5, end: 6, text: 'Later' }], remove: [{ start: 2.5, end: 3 }] }, captionsOff: [{ start: 6, end: 7 }] });
  assert.deepEqual(m.titles.add.map(t => t.text), ['New', 'Later']);
  assert.equal(m.titles.remove.length, 1);
  assert.deepEqual(m.captionsOff, [{ start: 1.5, end: 3.7 }, { start: 6, end: 7 }]);
  assert.deepEqual(CE.validate(m).errs, []);
  assert.deepEqual(CE.merge(null, EDITS), CE.validate(EDITS).edits);
});

test('apply: no file changes nothing', () => {
  const { build } = job('none'), was = readFileSync(join(build, 'captions.js'), 'utf8');
  assert.deepEqual(CE.applyToBuild(build), []);
  assert.equal(readFileSync(join(build, 'captions.js'), 'utf8'), was);
});

test('apply: remove a title, add one, hide captions; choices.json agrees; a second pass changes nothing', () => {
  const { jd, build, caps } = job('all');
  CE.write(jd, EDITS);
  const log = CE.applyToBuild(build), fl = caps().flips, titles = fl.filter(f => f.mode === 7);
  assert.equal(log.length, 3, log.join('\n'));
  // the misheard title is gone, the other drafted title stays
  assert.deepEqual(titles.map(t => t.text), ['Every effect in this reel', 'Backdrop']);
  // the added title: the job's entrance (every drafted title here is slam), marked, with a key word
  assert.deepEqual(titles[0], { start: 0.1, end: 1.5, text: 'Every effect in this reel', hero: [1], mode: 7, entrance: 'slam', cardEdit: true });
  // the two captions the title says are dropped; no caption is left on screen inside 1.5 to 3.7
  const c = fl.filter(f => f.mode === 0);
  assert.deepEqual(c.map(f => f.text), ['and the last words']);
  assert.equal(c.some(f => f.start < 3.7 && f.end > 1.5), false);
  // choices.json is made from the same captions.js, so its titles are these
  assert.deepEqual(CH.explain(build).titles.map(t => [t.start, t.text]), [[0.1, 'Every effect in this reel'], [4.29, 'Backdrop']]);
  const was = readFileSync(join(build, 'captions.js'), 'utf8');
  assert.deepEqual(CE.applyToBuild(build), []); // the render pass after the draft
  assert.equal(readFileSync(join(build, 'captions.js'), 'utf8'), was);
});

test('apply: a removed title gives its words back to the captions, up to the next caption', () => {
  const { jd, build, caps } = job('remove');
  CE.write(jd, { titles: { remove: [{ start: 4.5, end: 4.6 }] } });
  CE.applyToBuild(build);
  const fl = caps().flips;
  assert.deepEqual(fl.filter(f => f.mode === 7).map(t => t.text), ['States name. Spotlight']);
  assert.deepEqual(fl.find(f => f.text === 'Backdrop'), { start: 4.29, end: 5.3, text: 'Backdrop', mode: 0, hero: [0] });
});

test('apply: captions off drops a caption mostly inside, trims one that sticks out, leaves titles alone', () => {
  const { jd, build, caps } = job('off');
  CE.write(jd, { captionsOff: [{ start: 1.2, end: 1.9 }] });
  CE.applyToBuild(build);
  const fl = caps().flips;
  assert.deepEqual(fl.filter(f => f.mode === 0).map(f => [f.start, f.end, f.text]), [[0.11, 1.2, 'Every effect in this'], [1.9, 2.42, 'Land is the Hebdo'], [5.4, 6.4, 'and the last words']]);
  assert.equal(fl.filter(f => f.mode === 7).length, 2);
});

test('apply: a title on a job with no titles has no entrance named and turns the title layer on; a changed edit moves it', () => {
  const { jd, build, caps } = job('first', { cut: { segs: [{ file: 'a.mp4', in: 0, out: 7 }] }, fl: flips().filter(f => f.mode === 0) });
  CE.write(jd, { titles: { add: [{ start: 5.4, end: 6.4, text: 'Brand new' }] } });
  CE.applyToBuild(build);
  let t = caps().flips.filter(f => f.mode === 7);
  assert.deepEqual(t, [{ start: 5.4, end: 6.4, text: 'Brand new', hero: [0], mode: 7, cardEdit: true }]);
  assert.equal(caps().flips.some(f => f.text === 'and the last words'), true); // different words: the caption stays
  assert.equal(JSON.parse(readFileSync(join(build, 'cut.json'), 'utf8')).titles, 'ovlt/%04d.png');
  CE.write(jd, CE.merge(CE.read(jd), { titles: { add: [{ start: 5.5, end: 6, text: 'Changed' }] } }));
  CE.applyToBuild(build);
  t = caps().flips.filter(f => f.mode === 7);
  assert.deepEqual(t.map(f => [f.start, f.text]), [[5.5, 'Changed']]);
});

test('apply: an added title takes the place of the automatic title under it, whose words do not come back', () => {
  for (const [name, edits] of [['over', { titles: { add: [{ start: 2.5, end: 4, text: 'Lando is the name' }] } }],
    ['over-remove', { titles: { add: [{ start: 2.5, end: 4, text: 'Lando is the name' }], remove: [{ start: 2.5, end: 3 }] } }]]) {
    const { jd, build, caps } = job(name);
    CE.write(jd, edits);
    const log = CE.applyToBuild(build), fl = caps().flips, titles = fl.filter(f => f.mode === 7);
    assert.deepEqual(titles.map(t => t.text), ['Lando is the name', 'Backdrop'], name);
    assert.equal(fl.some(f => f.text === 'States name. Spotlight'), false, name + ': the wrong words are off the screen\n' + log.join('\n'));
    assert.equal(titles.some(t => titles.some(o => o !== t && o.start < t.end && t.start < o.end)), false, name);
    const was = readFileSync(join(build, 'captions.js'), 'utf8');
    assert.deepEqual(CE.applyToBuild(build), []);
    assert.equal(readFileSync(join(build, 'captions.js'), 'utf8'), was);
  }
});

test('re-cut: edits saved on one cut are skipped on another, with a line saying so, until they are saved again', () => {
  const { jd, build } = job('recut');
  CE.write(jd, EDITS);
  assert.equal(JSON.parse(readFileSync(CE.fileOf(jd), 'utf8')).cut, CE.cutSig(jd));
  assert.deepEqual(CE.read(jd), CE.validate(EDITS).edits); // the signature is not part of the edits
  assert.equal(CE.stale(jd), false);
  // the same cut drafted again (other keys change, the pieces do not): applied
  job('recut', { cut: { segs: [{ file: 'a.mp4', in: 0, out: 7, section: 'hook' }], titles: 'ovlt/%04d.png', glitch: false } });
  assert.equal(CE.stale(jd), false);
  assert.equal(CE.applyToBuild(build).length, 3);
  // tightened: the pieces moved, so the times are other words now
  const { caps } = job('recut', { cut: { segs: [{ file: 'a.mp4', in: 0, out: 3 }, { file: 'a.mp4', in: 3.4, out: 7 }], titles: 'ovlt/%04d.png' } });
  const was = readFileSync(join(build, 'captions.js'), 'utf8');
  assert.equal(CE.stale(jd), true);
  const log = CE.applyToBuild(build);
  assert.equal(log.length, 1);
  assert.match(log[0], /card edits skipped: the cut changed/);
  assert.equal(readFileSync(join(build, 'captions.js'), 'utf8'), was);
  assert.equal(caps().flips.some(f => f.cardEdit), false);
  // saved again on this cut: applied
  CE.write(jd, EDITS);
  assert.equal(CE.stale(jd), false);
  assert.equal(CE.applyToBuild(build).length, 3);
  // a file with no signature (written by hand) is applied on any cut; an empty list is never stale
  const j2 = job('recut-hand');
  writeFileSync(CE.fileOf(j2.jd), JSON.stringify(EDITS));
  assert.equal(CE.stale(j2.jd), false);
  assert.equal(CE.applyToBuild(j2.build).length, 3);
  CE.write(j2.jd, {});
  job('recut-hand', { cut: { segs: [{ file: 'b.mp4', in: 0, out: 7 }] } });
  assert.equal(CE.stale(j2.jd), false);
});
