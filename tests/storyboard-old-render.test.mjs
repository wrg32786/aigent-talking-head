// The storyboard never passes an older render off as this draft's video (Will 2026-12-10 14:26 PT: "it is confusing
// because I see the old render at top"): its label says what it is and Quick render is the main button, and the cards do not
// play it. The newest video itself stays on the stage, labelled rough or final, never folded or only in Files (Will 2026-12-13,
// pick 2 and 11:59 PT: "i dont like it only in files"). Runs the page's own drawBoard() and cardVid() from the served chat.html.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const ui = readFileSync(new URL('../kit/studio/public/chat.html', import.meta.url), 'utf8');
const slice = (a, b) => ui.slice(ui.indexOf(a), ui.indexOf(b));
const drawing = slice('function decisionHtml', 'async function drawLib'), cardVid = slice('function cardVid(box)', 'function cardPlay(');
const card = {n: 1, start: 0, end: 2, said: 'Look again', cuts: [], titles: [], graphics: [], broll: [], effects: [], previews: [{at: 0.5, file: 'jobs/x/build/storyboard/c1.jpg'}]};
const draw = (preview, view = 'board') => runInNewContext(drawing + '\ndrawBoard()', {
  board: {ready: true, preview, cards: [card], versions: {}, music: {}},
  cmp: '', ts: String, fileUrl: String, esc: s => String(s), fontsHtml: () => '', motionHtml: () => '', cardEdit: () => '', firing: () => [],
  localStorage: {getItem: () => view},
});
const old = {file: 'jobs/x/build/reel-fx-v1.mp4', kind: 'render', current: false, olderThan: 'the captions'};

test('an older render than this draft: on the stage, labelled final, the banner says how old, Quick render first, no fold', () => {
  const h = draw(old);
  assert.ok(/^<div class="pv"><video src="jobs\/x\/build\/reel-fx-v1\.mp4" controls/.test(h), 'the newest video leads the storyboard: ' + h.slice(0, 120));
  assert.ok(!h.includes('<details') && !h.includes('Watch it anyway'), 'not folded');
  assert.ok(h.includes('<b>Final</b> · render, from an older draft (the captions changed since). Quick render makes one of this draft.'));
  assert.ok(h.includes('<button id="quick" class="acc"'), 'Quick render is the main button');
  assert.ok(draw({...old, kind: 'draft sample', olderThan: undefined}).includes('<b>Rough</b> · draft sample, from an older draft.'), 'a draft sample is rough, not called a render');
  assert.ok(draw({...old, kind: 'quick render', current: true}).includes('<b>Rough</b> · quick render'), 'a quick render is rough');
});

test('a board that is not ready still shows the newest video, labelled', () => {
  const h = runInNewContext(drawing + '\ndrawBoard()', {board: {ready: false, why: 'add a placement for SFX 15-glitch-digital-a at 1.8576 s', preview: old},
    cmp: '', ts: String, fileUrl: String, esc: s => String(s), fontsHtml: () => '', motionHtml: () => '', cardEdit: () => '', firing: () => [], localStorage: {getItem: () => 'board'}});
  assert.ok(/^<div class="pv"><video src="jobs\/x\/build\/reel-fx-v1\.mp4"/.test(h) && h.includes('<b>Final</b>') && h.includes('Storyboard: add a placement'), h.slice(0, 300));
});

test('the cards of a draft with an older render do not play it, in either view', () => {
  for (const view of ['board', 'detail']) {
    assert.ok(draw(old, view).includes('c1.jpg'), view + ': the card still shows');
    assert.ok(!draw(old, view).includes('class="thumbbox"'), view + ': no hover-to-play box');
    assert.ok(draw({...old, current: true}, view).includes('class="thumbbox"'), view + ': a current render does play on the card');
  }
  const made = [], doc = {createElement: () => { const v = {}; made.push(v); return v; }};
  const box = {querySelector: () => null, dataset: {start: '0', end: '2', card: '1'}, appendChild() {}, insertBefore() {}};
  assert.equal(runInNewContext(cardVid + '\ncardVid(box)', {board: {preview: old}, box, document: doc, fileUrl: String}), null);
  assert.equal(made.length, 0, 'no video is made for an older render');
  const cached = {querySelector: () => ({cached: true}), dataset: {start: '0', end: '2', card: '1'}};
  assert.equal(runInNewContext(cardVid + '\ncardVid(box)', {board: {preview: old}, box: cached, document: doc, fileUrl: String}), null, 'a video already made before the render went old is not played again');
});

test('a render of this draft, or one whose age is not known, is shown as before with no claim about its age', () => {
  for (const preview of [{...old, current: true}, {file: old.file, kind: 'render'}]) {
    const h = draw(preview);
    assert.ok(!h.includes('from an older draft') && !h.includes('older than this draft') && !h.includes('Watch it anyway'));
    assert.ok(/<div class="pv"><video src="jobs\/x\/build\/reel-fx-v1\.mp4" controls/.test(h) && h.includes('<button id="quick"'));
  }
});

test('from build/quick only the finished quick.mp4 is the board\'s video: not one being written, nor the face pass\'s head.mp4', async () => {
  const {mkdirSync, writeFileSync, rmSync, utimesSync} = await import('node:fs'), {join} = await import('node:path');
  const C = await import('../kit/studio/core.mjs'), SB = await import('../kit/studio/storyboard.mjs');
  const JOB = 'old-render-test-' + process.pid, jd = join(C.ROOT, 'jobs', JOB), build = join(jd, 'build');
  try {
    mkdirSync(join(build, 'quick'), {recursive: true});
    writeFileSync(join(build, 'cut.json'), JSON.stringify({segs: [{file: 'take.mp4', in: 0, out: 2}], tail: 0.3}));
    writeFileSync(join(build, 'words.json'), JSON.stringify({'take.mp4': [[0.1, 0.5, 'Look'], [0.6, 1.2, 'again']]}));
    const old = Date.now() / 1000 - 600;
    for (const f of ['cut.json', 'words.json']) utimesSync(join(build, f), old, old);
    writeFileSync(join(build, 'quick', 'quick.mp4'), 'done'); utimesSync(join(build, 'quick', 'quick.mp4'), old + 60, old + 60);
    writeFileSync(join(build, 'quick', 'quick.mp4.part.mp4'), 'half');   // newer: a quick render being written, or one that failed
    writeFileSync(join(build, 'quick', 'head.mp4'), 'take');   // newest: the take a stopped quick render's face pass left there
    const B = SB.storyboard(C.ROOT, {...C.defaultState(), job: JOB}, C.catalog());
    assert.ok(B.preview && /quick\/quick\.mp4$/.test(B.preview.file), JSON.stringify(B.preview));
  } finally { rmSync(jd, {recursive: true, force: true}); }
});
