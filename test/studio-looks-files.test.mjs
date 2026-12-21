// The Looks and Files cards of the new Studio page's chat (kit/studio/web/src/studio/cards.js, ChatCards.jsx), with no
// Chrome: the person's saved looks are offered in a video with no look yet and never in AI-first mode, and only the
// person's own click uses one; the open video's files show as the chat page's Files tab did, with a render's open flags
// asked about in the chat box, unsent.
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

test('Looks: offered in a video with no look yet, never in AI-first mode, the first few with how many more', () => {
  for (const [v, mode, looks] of [[V, 'ai-first', LOOKS], [V, null, LOOKS], [{ state: { job: 'x', lookPicked: true } }, 'gated', LOOKS], [V, 'gated', []], [V, 'gated', null], [{ state: {} }, 'gated', LOOKS]])
    assert.strictEqual(looksCard(v, mode, looks), null, JSON.stringify([v, mode, looks && looks.length]));
  const c = looksCard(V, 'gated', LOOKS);
  assert.strictEqual(c.title, 'Use one of your looks?');
  assert.deepStrictEqual(c.looks.map(l => [l.name, l.label, l.from]), [['bold-red', 'Bold red', 'a reel'], ['calm', 'calm', '']]);
  assert.deepStrictEqual(c.more, []);
  const many = Array.from({ length: LOOKS_SHOWN + 3 }, (_, i) => ({ name: 'l' + i }));
  const m = looksCard(V, 'gated', many);
  assert.deepStrictEqual([m.looks.length, m.more], [LOOKS_SHOWN, ['l6', 'l7', 'l8']], 'the rest by name, so the person can name one');
  assert.deepStrictEqual(useLook('bold-red'), { route: '/api/style-looks/use', body: { name: 'bold-red' } });
});

test('Looks: only the person\u2019s own click uses one; a script\u2019s click does nothing', () => {
  const src = read('ChatCards.jsx'), use = src.slice(src.indexOf('const use = async (e, name) =>'));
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
  assert.match(read('ChatCards.jsx'), /onClick=\{\(\) => ask\(files\.ask\)\}>Ask about the flags</);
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
