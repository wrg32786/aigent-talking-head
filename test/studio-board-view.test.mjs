// The storyboard of the new Studio page as plain rules (kit/studio/web/src/studio/board.js and animatic.js), with no Chrome:
// a card reads as the chat page's drawBoard drew it (its frames by time with what fires there, its labels, the credits of its
// choices, "Kept as you chose"), the strip and the sign-off line, the animatic's clock, and every Edit by hand field has a
// name a screen reader says. The page draws what these return, with no animation over the plan's 300 ms.
// Run: node --test test/studio-board-view.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as B from '../kit/studio/web/src/studio/board.js';
import * as A from '../kit/studio/web/src/studio/animatic.js';

const SRC = join(dirname(dirname(fileURLToPath(import.meta.url))), 'kit', 'studio', 'web', 'src', 'studio'), read = f => readFileSync(join(SRC, f), 'utf8');
const C = {
  n: 3, start: 8.5, end: 12, said: 'Sign two', section: 'body', ready: false, readyWhy: 'changed since you checked it', revision: 'r3',
  previews: [{ at: 10.2, file: 'jobs/j/build/storyboard/b.jpg' }, { at: 8.8, file: 'jobs/j/build/storyboard/a.jpg', transition: 'crossfade' }, { at: 'x', file: 'jobs/j/no.jpg' }],
  motionPreviews: [{ at: 9.5, file: 'jobs/j/build/storyboard/m.webp', label: 'stat card' }],
  titles: [{ text: 'SIGN TWO', at: 8.6, end: 9.6 }], captions: [{ text: 'Sign two', at: 8.5, end: 9.4 }],
  effects: [{ id: 'glow-pulse', at: 10, seconds: 1, label: 'Glow pulse' }], broll: [{ at: 11, seconds: 0.8, place: 'full', name: 'desk.mp4' }],
  cuts: [{ kind: 'scene', transition: 'cut', word: 'two', at: 9 }], graphics: [{ kind: 'list', text: 'Three signs' }], deadAir: [{ at: 9.3, seconds: 0.74 }],
  sense: { kind: 'point', hero: ['two'], why: 'The second sign lands here.' },
  problems: [{ check: 'book', what: 'a long hold', waived: { why: 'it reads better slow' } }, { check: 'book', what: 'not waived' }],
  pin: { locked: true, overrides: { titles: [{ start: 8.6, end: 9.6, text: 'SIGN 2' }], captions: [], broll: [] } },
  skill: 'video-ai-skills/motion/SKILL.md', source: '40@00:05.2', why: 'Hold the grid still.', plain: 'Second sign',
  events: [{ kind: 'title', text: 'SIGN TWO', start: 8.6, end: 9.6, attributions: [{ id: 'title-2', say: 'two', skill: 'type', source: 'lucide:check,star', why: 'mark it' }] }],
  unmatchedPlacements: [{ kind: 'graphic', id: 'page0', skill: 'hf', source: 'hyperframes:signs-large', why: 'the page' }],
  choices: [{ id: 'title-2', say: 'two', skill: 'type', source: 'lucide:check,star', why: 'mark it' }, { id: 'sfx', say: 'two', skill: 'sound', source: 'sfx:pop', why: 'a beat' }],
};

test('a card\u2019s frames: stills and moving previews by time, each with what fires there; a frame with no time is left out', () => {
  const f = B.framesOf(C);
  assert.deepStrictEqual(f.map(x => [x.kind, x.at]), [['still', 8.8], ['moving', 9.5], ['still', 10.2]]);
  assert.deepStrictEqual(f[0].fires, ['crossfade', 'title: SIGN TWO']);
  assert.deepStrictEqual(f[2].fires, ['glow pulse']);
  assert.strictEqual(f[1].alt, 'stat card at 0:09.5, moving');
  assert.deepStrictEqual(B.framesOf({ n: 1, thumb: 'jobs/j/t.jpg' }).map(x => [x.kind, x.at, x.alt]), [['still', null, 'Card 1']], 'no previews: the card\u2019s still');
  assert.strictEqual(B.fileUrl('jobs/a b/c#.jpg'), '/files/jobs/a%20b/c%23.jpg');
});

test('what a card says: its labels, its credits and what the person kept', () => {
  assert.deepStrictEqual(B.tagsOf(C).map(t => t.tone + ' ' + t.text), [
    'quiet point: two', 'lock locked by you', 'quiet cut: cut on \u201ctwo\u201d at 0:09.0', 'quiet title: SIGN TWO at 0:08.6', 'quiet list: Three signs',
    'quiet B-roll full 0.8 s at 0:11.0', 'bad dead air 0.74 s at 0:09.3', 'quiet effect Glow pulse at 0:10.0', 'mine your title: SIGN 2']);
  const cr = B.creditsOf(C);
  assert.deepStrictEqual(cr.map(x => x.label), ['Second sign', 'title, SIGN TWO, 0:08.6 to 0:09.6', 'Planned graphic, page0 (no matching draft event)', 'sfx on \u201ctwo\u201d']);
  assert.deepStrictEqual(cr[0].credits[0], [['Skill', 'video-ai-skills/motion/SKILL.md'], ['Reference', '40@00:05.2'], ['Why', 'Hold the grid still.']]);
  assert.deepStrictEqual(cr[1].credits[0][2], ['Icon', 'Lucide: check, star']);
  assert.deepStrictEqual(cr[2].credits[0][2], ['Composition', 'HyperFrames: signs-large']);
  assert.deepStrictEqual(B.creditsOf({ n: 1 }), [], 'no skill: no credits');
  assert.deepStrictEqual(B.keptOf(C), ['Kept as you chose: a long hold (it reads better slow)']);
});

test('Edit by hand: every field names what it is, when and on which card, and saves or takes back through the pin route', () => {
  const rows = B.editRows(C);
  assert.deepStrictEqual(rows.map(r => r.name), ['Title at 0:08.6, card 3', 'Caption at 0:08.5, card 3', 'B-roll at 0:11.0: desk.mp4, card 3. Swap it for']);
  for (const r of rows) assert.strictEqual(r.shown + r.more, r.name, 'the name is the label you see, then the card in hidden text');
  assert.deepStrictEqual(rows.map(r => [r.value || r.now, r.mine]), [['SIGN 2', true], ['Sign two', false], ['desk.mp4', false]]);
  assert.deepStrictEqual(rows[0].set('SIGN II'), { action: 'set', kind: 'title', start: 8.6, end: 9.6, text: 'SIGN II' });
  assert.deepStrictEqual(rows[0].clear, { action: 'clear', kind: 'title', start: 8.6, end: 9.6 });
  assert.deepStrictEqual(rows[2].set('clip-9'), { action: 'set', kind: 'broll', at: 11, clip: 'clip-9' });
  assert.strictEqual(B.mineCount(C), 1);
  // Take back removes the person's own change: the row keeps what it was, and the card offers Put it back with it
  assert.deepStrictEqual(rows.map(r => r.was), ['SIGN 2', null, null]);
  assert.deepStrictEqual(B.editRows({ ...C, pin: { overrides: { titles: [], captions: [], broll: [{ at: 11, clip: 'clip-7', name: 'office.mp4' }] } } })[2].was, 'clip-7');
  // the page: each field is named by the label tied to it (what you see, then the card in hidden text), with no aria-label over it,
  // and its buttons say which field they act on
  const jsx = read('BoardCard.jsx'), edit = jsx.slice(jsx.indexOf('function EditByHand'), jsx.indexOf('function Note'));
  assert.strictEqual((edit.match(/<label htmlFor=\{`e-\$\{c\.n\}-\$\{r\.id\}`\}>\{r\.shown\}<span className="vh">\{r\.more\}<\/span><\/label>/g) || []).length, 2, 'a label for the text fields and one for the B-roll swap');
  assert.strictEqual((edit.match(/<(input|select) id=\{`e-\$\{c\.n\}-\$\{r\.id\}`\}/g) || []).length, 2);
  assert.doesNotMatch(edit, /aria-label=\{r\.name\}/, 'an aria-label would hide the label you see');
  assert.match(edit, /aria-label=\{`\$\{r\.kind === 'broll' \? 'Swap' : 'Save'\} the \$\{r\.label\.toLowerCase\(\)\} at \$\{ts\(r\.at\)\}`\}/);
  assert.match(edit, /aria-label=\{`Take back your \$\{r\.label\.toLowerCase\(\)\} at \$\{ts\(r\.at\)\}`\}/);
  assert.match(edit, /if \(await act\.pin\(r\.clear\)\) \{ drop\(r\.id\); setUndo\(r\.was \? \{ r, was: r\.was \} : null\); \}/);
  assert.match(edit, /Took back your \{undo\.r\.label\.toLowerCase\(\)\} at \{ts\(undo\.r\.at\)\}\. <button type="button" className="link" onClick=\{putBack\}>Put it back<\/button>/);
  assert.match(jsx, /<label htmlFor=\{id\}>Ask or change something on card \{c\.n\}<\/label>/, 'the note under a card has a label you can see, not only a placeholder');
});

test('the strip, the head and the sign-off line', () => {
  const b = { seconds: 12, effectsPlaced: 1, cards: [{ ...C, n: 1, start: 0, end: 8.5, ready: true, pin: {} }, C], signoff: { total: 2, readyCount: 1, text: [] } };
  const s = B.stripOf(b);
  assert.deepStrictEqual(s.map(x => [x.n, x.grow, x.ready, x.locked]), [[1, 8.5, true, false], [3, 3.5, false, true]]);
  assert.deepStrictEqual(s[1].ticks, [42.9, 2.9, 71.4]);
  assert.strictEqual(s[1].label, 'Card 3, 0:08.5 to 0:12.0, 3 placed on it, locked');
  assert.strictEqual(B.head(b), '2 cards, 12 s, 1 effect placed');
  assert.deepStrictEqual([B.cardAt(b, 0), B.cardAt(b, 9), B.cardAt(b, 12), B.cardAt(b, 30)], [1, 3, 3, 3]);
  assert.deepStrictEqual(B.readyLine(b).count, '1 of 2 cards signed');
  assert.match(B.readyLine({ ...b, signoff: { ...b.signoff, text: [{ n: 3, at: 9, what: 'text on text' }] } }).text, /^Not ready to look at yet: one place has text nobody can read/);
  assert.strictEqual(B.readyLine({ ...b, signoff: { total: 2, readyCount: 2, allReady: true, text: [] } }).text, 'Every card is signed, so Render can start.');
  assert.deepStrictEqual(B.previewLabel({ file: 'q.mp4', kind: 'quick', current: false, olderThan: 'the captions' }), { kind: 'Rough', what: 'quick', old: true, note: 'From an older draft (the captions changed since). Quick render makes one of this draft.', checked: null });
  assert.strictEqual(B.previewLabel({ file: 'r.mp4', kind: 'render', current: true, checked: { open: 0, text: 'checked' } }).checked.tone, 'ok');
  const quick = { file: 'jobs/a b/build/quick/quick.mp4', kind: 'quick render' }; assert.notStrictEqual(B.videoUrl({ ...quick, stamp: 1 }), B.videoUrl({ ...quick, stamp: 2 }), 'every quick render writes the same file: the second is a new address, so the player loads it');
  assert.deepStrictEqual([B.videoUrl({ ...quick, stamp: 2 }), B.videoUrl(quick), B.videoUrl(null)], ['/files/jobs/a%20b/build/quick/quick.mp4?v=2', '/files/jobs/a%20b/build/quick/quick.mp4', '']);
  assert.strictEqual(B.ratio({ canvas: [1920, 1080] }), '1920 / 1080'); assert.strictEqual(B.isWide({ canvas: [1920, 1080] }), true); assert.strictEqual(B.ratio({}), '1080 / 1920');
  assert.deepStrictEqual([B.clampSize(10), B.clampSize(121), B.clampSize(999), B.clampSize('x')], [72, 120, 240, 120]);
  assert.match(B.lostLine({ pins: { lost: [{ kind: 'broll', what: 'desk.mp4', why: 'its card is gone' }] } }), /^One of your hand changes could not follow the new cut: B-roll swap \u201cdesk\.mp4\u201d, its card is gone\. Make it again/);
});

test('the animatic: the take\u2019s pieces in reel time, a pad is silence, the frame shown is the last one started', () => {
  const take = [{ at: 0, end: 4.5, file: 'jobs/j/clips/a.mp4', in: 1.2 }, { at: 5, end: 9, file: 'jobs/j/clips/a.mp4', in: 7 }];
  assert.strictEqual(A.pieceAt(take, 4.7), null, 'between pieces: silence');
  assert.strictEqual(A.pieceAt(take, 6).in, 7);
  assert.strictEqual(A.seekOf(take[1], 6), 8);
  const frames = [{ at: 0.3 }, { at: 1.8 }, { at: null }, { at: 3.8 }];
  assert.deepStrictEqual([A.frameAt(frames, 0), A.frameAt(frames, 2), A.frameAt(frames, 4)], [0, 1, 3]);
  assert.strictEqual(A.endOf({ seconds: 0, take }), 9);
  assert.strictEqual(A.canPlay({ take: [{ at: 0, end: 1 }] }), false);
  assert.deepStrictEqual(A.framesInOrder({ cards: [C] }, B.framesOf).map(f => [f.card, f.at]), [[3, 8.8], [3, 9.5], [3, 10.2]]);
});

test('the page: one Media Chrome player, Astryx Lightbox and Slider, no default Drawer, nothing over 300 ms', () => {
  const all = readdirSync(SRC).filter(f => /\.(jsx?|css)$/.test(f)).map(read).join('\n');
  assert.doesNotMatch(all, /@astryxdesign\/core\/Drawer/, 'the default Drawer animates at 410 ms');
  assert.match(read('Watch.jsx'), /from 'media-chrome\/react'/);
  assert.strictEqual((all.match(/<MediaController\b/g) || []).length, 1, 'one player for the draft and the finished video');
  assert.match(read('FrameViewer.jsx'), /from '@astryxdesign\/core\/Lightbox'/);
  assert.match(read('Storyboard.jsx'), /from '@astryxdesign\/core\/Slider'/);
  // a board that could not be read says so and offers to load it again, apart from one not drafted yet
  assert.match(read('useBoard.jsx'), /catch \(e\) \{ nb = \{ ready: false, failed: e\.message, offline: e\.message === OFFLINE \}; \}/);
  const css = read('board.css').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of css.matchAll(/(\d+(?:\.\d+)?)(ms|s)\b/g)) assert.ok((m[2] === 's' ? +m[1] * 1000 : +m[1]) <= 300, 'board.css: ' + m[0]);
  assert.doesNotMatch(css, /transition:\s*all/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  // the player is clipped, never a scroll container the capped column could squeeze
  assert.match(css, /\.player \{[^}]*overflow: clip;/); assert.doesNotMatch(css, /\.player \{[^}]*overflow: hidden/);
});

test('a board that did not load: Studio not answering is told apart from what it said, and a retry says it is loading and puts the focus on the board', () => {
  const sb = read('Storyboard.jsx'), ub = read('useBoard.jsx');
  assert.match(ub, /nb = \{ ready: false, failed: e\.message, offline: e\.message === OFFLINE \}/);
  assert.match(sb, /b\.offline \? 'Studio did not answer the page\. If it just restarted, load it again\.' : 'Studio said: ' \+ b\.failed/);
  assert.match(sb, /tries\.current \? 'The storyboard still did not load' : 'The storyboard did not load'/);
  assert.match(sb, /\{retrying \? 'Loading' : 'Load it again'\}/); assert.match(sb, /role="status">\{retrying \? 'Loading the storyboard' : tries\.current \? 'The storyboard still did not load' : ''\}/);
  assert.match(sb, /if \(refocus\.current && ready\) \{ refocus\.current = false; document\.getElementById\('stage-h'\)\?\.focus/);
  // a comparison that opens under the fold of the capped player column brings its heading into view
  assert.match(read('Watch.jsx'), /if \(col && row && col\.scrollHeight > col\.clientHeight\) col\.scrollTop \+= row\.getBoundingClientRect\(\)\.top - col\.getBoundingClientRect\(\)\.top - 8; else box\.current\.querySelector\('h3'\)\?\.scrollIntoView\(\{ block: 'nearest' \}\);/);
});
