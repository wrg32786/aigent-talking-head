// A sound placed by its time alone (set_word_edits sounds { id, at }, no say) is saved: word-edits.cjs validate allows it, and the save
// (kit/studio/memory-tools.mjs placeOnWords) checked every edit's words with WE.find, which threw on an empty say ("Cannot read
// properties of undefined (reading '1')", Pheme 12-11 on take 1) and saved nothing.
// Run: node --test test/sounds-at-edit.test.mjs
import test from 'node:test';
import assert from 'node:assert';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), work = mkdtempSync(join(tmpdir(), 'sounds-at-')), JOB = `sounds-at-${process.pid}`;
process.env.STUDIO_DIR = join(work, 'studio');
const C = await import('../kit/studio/core.mjs'), LT = await import('../kit/studio/memory-tools.mjs'), WE = require('../kit/word-edits.cjs');
const dir = join(ROOT, 'jobs', JOB), build = join(dir, 'build');
const WORDS = 'Join for nine dollars a month'.split(' ').map((w, i) => [+(0.2 + i * 0.4).toFixed(3), +(0.5 + i * 0.4).toFixed(3), w]);
test.before(() => {
  mkdirSync(build, { recursive: true });
  writeFileSync(join(build, 'cut.json'), JSON.stringify({ segs: [{ file: 'take.mp4', in: 0, out: 3 }], tail: 0.3 }));
  writeFileSync(join(build, 'words.json'), JSON.stringify({ 'take.mp4': WORDS }));
});
test.after(() => { rmSync(dir, { recursive: true, force: true }); rmSync(work, { recursive: true, force: true }); });

test('find gives nothing for no words, it does not throw', () => {
  const words = WORDS.map(([start, end, word]) => ({ start, end, word }));
  assert.strictEqual(WE.find(words, undefined), null);
  assert.strictEqual(WE.find(words, ''), null);
  assert.deepStrictEqual([WE.find(words, 'nine dollars').start, WE.find(words, 'nine dollars').end], [1, 1.7]);
});

test('a sound with at and no say is saved, beside one pinned to its word', () => {
  const s = { ...C.defaultState(), job: JOB };
  LT.placeOnWords(s, { sounds: [{ id: '40-cinematic-woosh', at: 2.6 }, { id: '33-ui-mouse-click', say: 'nine dollars' }] });
  assert.deepStrictEqual(WE.read(dir).sounds.map(x => [x.id, x.at ?? x.say]), [['40-cinematic-woosh', 2.6], ['33-ui-mouse-click', 'nine dollars']]);
  assert.throws(() => LT.placeOnWords(s, { sounds: [{ id: '33-ui-mouse-click', say: 'twelve dollars' }] }), /is not said in this cut/, 'a word that is not said is still refused');
});

// Titus, gate on PR 218 (row 46ab6216): an at past the reel's end was saved and written as a sound hit that never plays. The reel here is
// 3 s of voice and the 0.3 s tail; an end card on "a month" (ends 2.5 s) runs it to 2.5 + 0.04 + 2.3 = 4.84 s.
test('a sound at past the reel\'s end is refused; on the end card it is saved', () => {
  const s = { ...C.defaultState(), job: JOB };
  assert.throws(() => LT.placeOnWords(s, { sounds: [{ id: '40-cinematic-woosh', at: 3.5 }] }, { replace: true }), /past the reel's end \(3\.3 s\)/);
  LT.placeOnWords(s, { sounds: [{ id: '40-cinematic-woosh', at: 3.3 }] }, { replace: true });
  LT.placeOnWords(s, { graphics: [{ say: 'a month', graphic: 'end-card' }], sounds: [{ id: '33-ui-mouse-click', at: 4.5 }] }, { replace: true });
  assert.deepStrictEqual(WE.read(dir).sounds.map(x => x.at), [4.5]);
  assert.throws(() => LT.placeOnWords(s, { sounds: [{ id: '33-ui-mouse-click', at: 4.9 }] }), /past the reel's end \(4\.84 s\)/);
});
