// In: a list of garden jobs and the word times from a cut.
// Out: proof that Studio plans one list and draws stable, separate rows on each onset.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import WE from '../kit/word-edits.cjs';
import R from '../kit/rules.cjs';
import flash from '../kit/caption-flashes.cjs';
import cover from '../kit/word-cover.cjs';
import onset from '../kit/word-onset/index.cjs';
import { findChrome } from '../kit/chrome.mjs';

const dir = mkdtempSync(join(tmpdir(), 'built-list-'));
process.env.STUDIO_DIR = join(dir, 'studio');
try {
  const { suggest, editsOf } = await import('../kit/studio/beat-plan.mjs');
  const { defaultState } = await import('../kit/studio/core.mjs');
  const { guide } = await import('../kit/studio/ref-effects.mjs');
  const id = 'titleBuild:built-list';
  assert.ok(R.TITLE_BUILDS.includes('built-list'));
  assert.ok(guide({ids: [id]}).some(g => g.id === id && g.use));
  const said = 'We plant our bulbs, prune our roses, and water our herbs.';
  const words = said.split(' ').map((word,i) => ({ word, start: i*.29, end: i*.29+.16 }));
  const plan = suggest(defaultState(), [{ n: 1, start: 0, end: 4, said }]);
  assert.ok(plan.beats[0].fires.some(f => f.id === id));
  const edits = editsOf(plan), caps = { flips: [], titleEntrance: 'none', titleFlicker: false, fonts: 'anton',
    titleRoles: { caps: ['hero'], pair: { over: '#bb4444' } } };
  assert.equal(edits.titles.length, 1);
  WE.applyCaptions(caps, edits, words);
  const title = caps.flips.find(f => f.mode === 7);
  assert.equal(title.build, 'built-list');
  assert.equal(title.text.toLowerCase(), 'bulbs|roses|herbs');
  assert.deepEqual(title.words.map(w => w[0]), [0.87, 1.74, 2.9]);
  cover.fill(caps, words);
  flash.tidy(caps, 'classic', words);
  assert.equal(title.text.toLowerCase(), 'bulbs|roses|herbs', 'caption cleanup must preserve the named rows');
  assert.ok(caps.flips.some(f => f.mode === 0 && f.text === 'We plant our'), 'the lead stays in small captions');
  const opening = {flips: [title]};
  onset.hookFirst(opening);
  assert.equal(title.start, 0);
  assert.deepEqual(onset.hookFirst(opening), [], 'preparing a second draft is idempotent');
  for (const edit of [{say: said, effect: [id]}, {say: said, text: 'bulbs|roses|herbs', effect: ['titleBuild:line']}]) {
    const draft = {flips: []}; WE.applyCaptions(draft, {...WE.EMPTY(), titles: [edit]}, words);
    assert.equal(draft.flips[0].build, 'built-list');
    assert.equal(draft.flips[0].text, title.text);
  }
  console.log('ok list planned with three item onsets on the speech clock');

  try { findChrome(); } catch { console.log('no Chrome for drawn lists'); process.exit(0); }
  const custom = structuredClone(title);
  delete custom.openingList;
  const shift = 5; custom.start += shift; custom.end += shift;
  custom.words.forEach(w => { w[0] += shift; w[1] += shift; });
  custom.each = [{i: 1, n: 1, color: '#8163bb'}];
  const pinned = structuredClone(title);
  delete pinned.openingList;
  pinned.build = 'pile'; pinned.start += 10; pinned.end += 10;
  pinned.words.forEach(w => { w[0] += 10; w[1] += 10; });
  pinned.each = pinned.words.map((w, i) => ({i, n: 1, at: [.5, .15 + i*.11], size: 'big'}));
  caps.flips.push(custom, pinned);
  writeFileSync(join(dir, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify(caps));
  writeFileSync(join(dir, 'cut.json'), '{"segs":[]}');
  execFileSync(process.execPath, [fileURLToPath(new URL('../kit/render.mjs', import.meta.url)), String(pinned.end + .1)], {
    cwd: dir, env: { ...process.env, THEME: 'neutral', SHOWN: 'only', FACECHECK: '0', TEXTCHECK: '0', WORDCHECK: '0' }
  });
  const {words: shown, fps} = JSON.parse(readFileSync(join(dir, 'shown.json')));
  for (const flip of [title, custom, pinned]) {
    const rows = shown.filter(q => q.kind === 'title' && q.at === flip.start);
    assert.equal(rows.length, 3);
    rows.sort((a,b) => a.a - b.a);
    for (const [i,q] of rows.entries()) {
      assert.equal(q.w.toLowerCase(), flip.words[i][2].toLowerCase());
      if (flip === title && !i) assert.equal(q.a, 0, 'the whole first row is visible on frame zero');
      else assert.ok(Math.abs(q.a/fps - flip.words[i][0]) <= 1.5/fps, JSON.stringify(q));
      assert.ok(q.b/fps >= flip.end - 1/fps, 'every previous item stays');
      if (i) assert.ok(q.box[1] > rows[i-1].box[1] + rows[i-1].box[3] + .004, 'space between rows');
    }
    assert.equal(new Set(rows.map(q => q.color)).size, flip === custom ? 2 : 1);
    if (flip === custom) assert.equal(rows[1].color, '#8163bb');
  }
  console.log('ok the first draft has three spaced rows, held together, with only the requested color override');
} finally { rmSync(dir, {recursive: true, force: true}); }
