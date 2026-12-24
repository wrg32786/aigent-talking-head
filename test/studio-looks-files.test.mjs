// Your looks and Files of this video, on the shelf over the new Studio page's message box (kit/studio/web/src/studio/cards.js,
// Shelf.jsx), with no Chrome: they are always in the same place, in every mode, and ask nothing; only the person's own click
// uses a look; a render's open flags are asked about in the chat box, unsent.
// Run: node --test test/studio-looks-files.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { modeOf, looksCard, filesCard, useLook, LOOKS_SHOWN } from '../kit/studio/web/src/studio/cards.js';
import { endScroll } from '../kit/studio/web/src/studio/thread.js';

const SRC = join(dirname(dirname(fileURLToPath(import.meta.url))), 'kit', 'studio', 'web', 'src', 'studio'), read = f => readFileSync(join(SRC, f), 'utf8');
const LOOKS = [{ name: 'bold-red', label: 'Bold red', thumb: '/api/templates/preview/bold-red', from: 'a reel' }, { name: 'calm', label: null }];
const V = { state: { job: 'daily-3-signs' } };

test('the board\u2019s editor mode: AI-first as the board says it, the gated mode when a board names none, nothing before a board', () => {
  assert.strictEqual(modeOf(null), null);
  assert.strictEqual(modeOf({ ready: false, failed: 'Studio is not running', offline: true }), null);
  assert.strictEqual(modeOf({ ready: true, editorMode: 'ai-first' }), 'ai-first');
  assert.strictEqual(modeOf({ ready: true, cards: [] }), 'gated');
});

test('Looks: there for every open video when one is saved, a video that has a look too, the first few with how many more', () => {
  for (const [v, looks] of [[V, []], [V, null], [{ state: {} }, LOOKS]]) assert.strictEqual(looksCard(v, looks), null, JSON.stringify([v, looks && looks.length]));
  const c = looksCard({ state: { job: 'x', lookPicked: true } }, LOOKS);
  assert.strictEqual(c.title, 'Your looks, 2 saved');
  assert.deepStrictEqual(c.looks.map(l => [l.name, l.label, l.from]), [['bold-red', 'Bold red', 'a reel'], ['calm', 'calm', '']]);
  assert.deepStrictEqual(c.more, []);
  const many = Array.from({ length: LOOKS_SHOWN + 3 }, (_, i) => ({ name: 'l' + i }));
  const m = looksCard(V, many);
  assert.deepStrictEqual([m.looks.length, m.more], [LOOKS_SHOWN, ['l6', 'l7', 'l8']], 'the rest by name, so the person can name one');
  assert.deepStrictEqual(useLook('bold-red'), { route: '/api/style-looks/use', body: { name: 'bold-red' } });
});

test('Looks: only the person\u2019s own click uses one; a script\u2019s click does nothing', () => {
  const src = read('Shelf.jsx'), use = src.slice(src.indexOf('const use = async (e, name) =>'));
  assert.match(use, /^const use = async \(e, name\) => \{\r?\n\s+if \(!e\.isTrusted \|\| busy\) return;/);
  assert.ok(use.indexOf('!e.isTrusted') < use.indexOf('call(u.route, u.body)'), 'the check comes before the request');
  assert.match(src, /onClick=\{e => use\(e, l\.name\)\}/);
});

test('Files: the footage, takes, reference and renders of the open video, each render with what its checks found', () => {
  assert.strictEqual(filesCard({ state: {} }), null, 'no video');
  assert.strictEqual(filesCard({ state: { job: 'x' } }), null, 'a video with no files yet');
  const f = filesCard({
    state: { job: 'x', footage: ['inbox/studio/x/take one.mp4'], takes: [{ id: 2, status: 'kept', file: 'jobs\\x\\take-2.mp4' }], reference: { url: 'https://www.instagram.com/reel/abc/', status: 'ready' } },
    outputs: ['jobs/x/reel-v4.mp4', 'jobs/x/reel-v5.mp4', 'jobs/x/reel-v6.mp4'],
    judged: { 'jobs/x/reel-v4.mp4': { open: 0, flags: [] }, 'jobs/x/reel-v5.mp4': { open: 2, flags: ['word timing', 'dead air'] } },
  });
  assert.strictEqual(f.summary, '1 clip, 1 take, the reference, 3 renders');
  assert.deepStrictEqual([f.footage, f.takes, f.ref], [['take one.mp4'], ['Take 2: kept, take-2.mp4'], { name: 'https://www.instagram.com/reel/abc/', status: 'ready' }]);
  assert.deepStrictEqual(f.renders.map(r => [r.name, r.checks]), [['reel-v4.mp4', 'All checks pass'], ['reel-v5.mp4', '2 open flags: word timing, dead air'], ['reel-v6.mp4', '']]);
  assert.strictEqual(f.renders[0].url, '/files/jobs/x/reel-v4.mp4');
  assert.strictEqual(f.ask, 'The checks found this in reel-v5.mp4: word timing, dead air. Fix it.');
  assert.strictEqual(filesCard({ state: { job: 'x', footage: ['a.mp4'] }, outputs: ['jobs/x/r.mp4'], judged: { 'jobs/x/r.mp4': { open: 0, flags: [] } } }).ask, null, 'nothing to ask');
  // the ask only fills the chat box
  assert.match(read('Shelf.jsx'), /onClick=\{\(\) => go\(files\.ask\)\}>Ask about the flags</);
});

test('the shelf: between the thread and the message box, one list open at a time, opening upward, and Escape gives the focus back to its button', () => {
  const src = read('Shelf.jsx'), rail = read('ChatRail.jsx'), css = read('drawers.css');
  assert.match(rail, /<Waits P=\{place\} done=\{toThread\} \/>\s+\{shelf\}\s+<Asks A=\{add\} \/>\s+<form className="composer"/);
  assert.doesNotMatch(read('ChatCards.jsx'), /looksCard|filesCard/, 'and nowhere else');
  assert.match(src, /said = \(s\.chat \|\| \[\]\)\.length/); assert.match(src, /\}, \[s\.job, said, shown === 'looks'\]\);/, 'the first look saved while the video is open shows its button: the agent says so in the chat');
  assert.match(src, /aria-expanded=\{is === id\}[^\n]*onClick=\{\(\) => setShown\(is === id \? '' : id\)\}/);
  assert.match(src, /e\.preventDefault\(\); box\.current\.querySelector\('\[aria-expanded="true"\]'\)\?\.focus\(\); setShown\(''\);/);
  assert.match(css, /\.shelf \{ display: flex; flex-direction: column-reverse;/); assert.match(css, /#shelf-in \{[^}]*max-height: min\(320px, 45dvh\); overflow-y: auto;/);
  assert.match(css, /\.shelf:has\(#shelf-in\) \{ flex-shrink: 999; min-height: 112px; \}/, 'an open list scrolls in the room there is, before the message box gives any'); assert.match(css, /\.shelf-b \{ flex-shrink: 0;/); assert.match(css, /#shelf-in \{ min-height: 0;/);
});

test('the thread rests on the last message when the cards after it would push it out of view', () => {
  assert.strictEqual(endScroll({ scrollHeight: 1000, clientHeight: 400, lastTop: null }), 600, 'no message: the very end');
  assert.strictEqual(endScroll({ scrollHeight: 1000, clientHeight: 400, lastTop: 800 }), 600, 'the last message is in view at the end');
  assert.strictEqual(endScroll({ scrollHeight: 1600, clientHeight: 400, lastTop: 800 }), 792, 'tall cards: the message at the top, the cards after it');
  assert.strictEqual(endScroll({ scrollHeight: 300, clientHeight: 400, lastTop: 20 }), 0, 'nothing to scroll');
  const rail = read('ChatRail.jsx');
  assert.match(rail, /const land = \(\) => \{ const t = th\.current; if \(!t\) return; stick\.current = true; setFresh\(false\); t\.scrollTop = end\(\); \};/);
  assert.match(rail, /setSending\(true\); land\(\);/, 'a message sent from down in the cards comes into view');
  assert.match(rail, /if \(stick\.current\) t\.scrollTop = end\(\); else if \(seen\.current\) setFresh\(true\);/, 'elsewhere in the thread, a button says a message came');
  assert.match(rail, /\{fresh && <button type="button" className="btn sm fresh" onClick=\{\(\) => toThread\(true\)\}>Show the new message<\/button>\}/);
  assert.match(rail, /if \(!t \|\| !lastNote\) return; stick\.current = true; t\.scrollTop = end\(\); \}, \[lastNote\]\);/, 'the page\u2019s own line always comes into view');
  assert.match(rail, /const gap = end\(\) - t\.scrollTop; stick\.current = gap > -2 && gap < 80;/, 'down in the cards stays put');
});
