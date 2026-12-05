// Every change after the first draft is a version: what changed, what was left alone, undo, redo, compare and going back.
// Run: node tests/versions.test.mjs
import assert from 'assert';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), work = mkdtempSync(join(tmpdir(), 'versions-')); process.env.STUDIO_DIR = join(work, 'studio'); process.env.FFMPEG = join(work, 'no-ffmpeg');
const C = await import('../kit/studio/core.mjs'), V = await import('../kit/studio/versions.mjs'), CH = await import('../kit/studio/channel.mjs'), { storyboard } = await import('../kit/studio/storyboard.mjs'), WE = require('../kit/word-edits.cjs'), PINS = require('../kit/card-pins.cjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const JOB = `versions-test-${process.pid}`, jd = join(ROOT, 'jobs', JOB), b = join(jd, 'build'); mkdirSync(b, { recursive: true });
const lines = ['We left the office.', 'Two weeks in the woods.', 'Comment ELK for the guide.'], words = lines.flatMap((l, i) => l.split(' ').map((w, k) => [i * 3 + 0.1 + k * 0.4, i * 3 + 0.45 + k * 0.4, w]));
writeFileSync(join(b, 'words.json'), JSON.stringify({ 'take.mp4': words })); writeFileSync(join(b, 'cut.json'), JSON.stringify({ segs: [{ file: 'take.mp4', in: 0, out: 9 }], tail: 0 })); writeFileSync(join(b, 'captions.js'), 'window.CAPTIONS={"flips":[]};\n');
const titles = l => writeFileSync(join(jd, 'choices.json'), JSON.stringify({ titles: l, beats: [], graphics: [] })); titles([{ text: 'two weeks', start: 3.1, end: 4.5 }]);
const s = { ...C.defaultState(), job: JOB, music: { bed: 'auto', energy: 'auto', upload: null } }, board = () => storyboard(ROOT, s, null), snap = by => V.snap(s, board(), { by });

try {
  await t('a change is a version, and nothing changed is none; it says which cards changed and what stayed the same', () => {
    assert.deepStrictEqual(snap().changed, ['First draft']); assert.strictEqual(snap(), null); titles([{ text: 'TWO WEEKS', start: 3.1, end: 4.5 }]); const v = snap('agent'); assert.deepStrictEqual([v.n, v.changed, v.by], [2, ['Card 2: titles'], 'agent']); assert.ok(v.same[0] === 'cards 1, 3' && v.same.includes('music'), v.same.join(' | '));
    titles([{ text: 'TWO WEEKS', start: 3.22, end: 4.6 }]); assert.strictEqual(snap(), null, 'a render that puts a title on the beat is no change'); s.music.bed = 'none'; const m = snap(); assert.deepStrictEqual(m.changed, ['Music']); assert.ok(m.same.includes('every card'));
    WE.write(jd, { titles: [{ say: 'the guide', effect: 'titleBuild:arc' }] }); assert.deepStrictEqual(snap().changed, ['title on "the guide" (with the next draft)']);
  });

  await t('undo, redo, and back to any version: files and settings as they were, and nothing is lost', () => {
    assert.strictEqual(V.list(JOB).at, 4); V.step(s, 'undo'); assert.strictEqual(WE.read(jd), null, 'the edit on the word is gone'); assert.strictEqual(s.music.bed, 'none'); V.step(s, 'undo'); assert.strictEqual(s.music.bed, 'auto'); assert.deepStrictEqual([V.list(JOB).at, V.list(JOB).redo], [2, 3]);
    V.step(s, 'redo'); assert.strictEqual(s.music.bed, 'none'); V.go(s, 1); assert.strictEqual(JSON.parse(readFileSync(join(jd, 'choices.json'), 'utf8')).titles[0].text, 'two weeks'); assert.strictEqual(snap(), null, 'going back is not a new version'); assert.strictEqual(V.list(JOB).versions.length, 4); assert.throws(() => V.step(s, 'undo'), /nothing to undo/); assert.throws(() => V.go(s, 99), /no version 99/);
    const at = () => JSON.parse(readFileSync(join(jd, 'choices.json'), 'utf8')).titles[0].start; titles([{ text: 'two weeks', start: 3.2, end: 4.5 }]); assert.strictEqual(snap(), null); V.go(s, 2); assert.notStrictEqual(at(), 3.2); V.go(s, 1); assert.strictEqual(at(), 3.2, 'a small move that is no version of its own is not lost');
    V.go(s, 4); assert.ok(WE.read(jd).titles.length); const c = V.compare(JOB, 1, 4); assert.ok(c.changed.includes('Card 2: titles') && c.changed.includes('Music') && c.same.some(x => /cards 1, 3/.test(x)) && c.cards[0].card === 2, JSON.stringify(c));
    // only version numbers: a path that leads to real facts.json, here this job's own version 1, is refused
    assert.throws(() => V.compare(JOB, `../../${JOB}/versions/1`, 4), /version numbers/); assert.throws(() => V.compare(JOB, 1, '4/../4'), /version numbers/); assert.strictEqual(V.compare(JOB, '1', '4').to, 4);
  });

  await t('a draft that copied a reference has its look back after undo and redo, and one before it has none', () => {
    const look = join(b, 'look.json'), at = V.list(JOB).at; writeFileSync(look, '{"from":"reference"}'); titles([{ text: 'in its look', start: 3.1, end: 4.5 }]); const v = snap();
    V.go(s, at); assert.ok(!existsSync(look), 'the look of a later draft stays with it'); V.go(s, v.n); assert.strictEqual(readFileSync(look, 'utf8'), '{"from":"reference"}'); V.go(s, at);
  });

  await t('the answer says what changed and what was left alone, read from the edit, once', () => {
    C.applyPatch(s, { say: 'change the title on card 2', toAgent: true }); C.save(s); const reply = text => { const r = CH.reply({ text, agent: 'claude', changes: x => V.since(x) }); assert.deepStrictEqual(r.errs || [], []); return C.load().chat.at(-1); };
    assert.strictEqual(reply('On it.').changes, undefined, 'the first answer has nothing to compare with'); titles([{ text: 'FOURTEEN DAYS', start: 3.1, end: 4.5 }]); Object.assign(s, C.load()); snap(); const m = reply('Done.'); assert.deepStrictEqual(m.changes.changed, ['Card 2: titles']); assert.ok(m.changes.same.includes('cards 1, 3') && m.changes.same.includes('colors')); assert.strictEqual(reply('Anything else?').changes, undefined, 'said once');
  });

  await t('a card the person locked: an agent cannot go back over it, the person can', () => {
    Object.assign(s, C.load()); const at = V.list(JOB).at, card = board().cards[1]; PINS.setLock(jd, 'card', { start: card.start, end: card.end }, true); assert.throws(() => V.go(s, 1, { agent: true }), /locked card 2/); V.go(s, 1); V.go(s, at); assert.ok(PINS.lockedIn(jd, card.start, card.end).length, 'the lock itself never goes back'); assert.throws(() => V.go({ ...s, task: { status: 'running' } }, 1), /wait/);
  });
  console.log(`\n${n} version tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); rmSync(jd, { recursive: true, force: true }); }
