// The storyboard never shows an older render as this draft's video (Will 2026-12-10 14:26 PT: "it is confusing because I
// see the old render at top"): a plain banner says what it is, Quick render is the main button, the old video is folded.
// Runs the page's own drawBoard() from the served chat.html, without starting Studio.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const ui = readFileSync(new URL('../kit/studio/public/chat.html', import.meta.url), 'utf8');
const drawing = ui.slice(ui.indexOf('function decisionHtml'), ui.indexOf('async function drawLib'));
const draw = current => runInNewContext(drawing + '\ndrawBoard()', {
  board: {ready: true, preview: {file: 'jobs/x/build/reel-fx-v1.mp4', kind: 'render', current}, cards: [], versions: {}, music: {}},
  cmp: '', ts: String, fileUrl: String, esc: s => String(s), fontsHtml: () => '', motionHtml: () => '', cardEdit: () => '',
});

test('an older render than this draft: a banner, Quick render first, the old video folded away', () => {
  const h = draw(false), [open] = h.split('<details>');
  assert.ok(h.includes('This is your last render, from an earlier draft.') && h.includes('No video of this draft yet: Quick render makes one.'));
  assert.ok(open.includes('<button id="quick" class="acc"'), 'Quick render is the main button');
  assert.ok(!open.includes('<video'), 'no video outside the fold');
  assert.ok(/<summary>Watch the last render anyway<\/summary><div class="pv"><video src="jobs\/x\/build\/reel-fx-v1\.mp4"[^>]*preload="none"/.test(h));
});

test('a render of this draft is shown as before', () => {
  const h = draw(true);
  assert.ok(!h.includes('This is your last render') && !h.includes('<details><summary>Watch the last render anyway'));
  assert.ok(/<div class="pv"><video src="jobs\/x\/build\/reel-fx-v1\.mp4" controls/.test(h) && h.includes('<button id="quick"'));
});
