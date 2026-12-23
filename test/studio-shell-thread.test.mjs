// The chat and the top bar of the new Studio page as plain rules (kit/studio/web/src/studio/thread.js and shell.js),
// with no Chrome: a message reads as the chat page draws it (static/chat.html richText and drawThread), an old answer
// never replaces a newer state, the page's own notes stay where they were said, the status says what runs and where a
// render goes, and the buttons post to the routes the chat page uses.
// Run: node --test test/studio-shell-thread.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as T from '../kit/studio/web/src/studio/thread.js';
import * as S from '../kit/studio/web/src/studio/shell.js';

const SRC = join(dirname(dirname(fileURLToPath(import.meta.url))), 'kit', 'studio', 'web', 'src', 'studio'), read = f => readFileSync(join(SRC, f), 'utf8');

test('a message in parts: plain text, a swatch beside a hex colour, and a fenced script or cues block', () => {
  assert.deepStrictEqual(T.parts('hello'), [{ t: 'text', v: 'hello' }]);
  assert.deepStrictEqual(T.parts('teal #5cf9e2, ink #0b0907.'), [{ t: 'text', v: 'teal ' }, { t: 'swatch', hex: '#5cf9e2' }, { t: 'text', v: ', ink ' }, { t: 'swatch', hex: '#0b0907' }, { t: 'text', v: '.' }]);
  assert.deepStrictEqual(T.parts('x&#123456 #12345 #1234567'), [{ t: 'text', v: 'x&#123456 #12345 #1234567' }], 'an entity, a short code and a long one are text');
  assert.deepStrictEqual(T.parts('Here it is:\n\n```script\nLine one\nLine two\n\n```\nThen record it.'), [
    { t: 'text', v: 'Here it is:\n' }, { t: 'block', kind: 'script', title: 'Script to film', sub: 'only the words you say, in order', body: 'Line one\nLine two' }, { t: 'text', v: 'Then record it.' }]);
  assert.deepStrictEqual(T.parts('```cues note\nslow down\n```').map(p => [p.kind, p.title, p.body]), [['cues', 'Delivery cues', 'slow down']]);
  assert.deepStrictEqual(T.parts('```json\n{}\n```').map(p => [p.title, p.sub]), [['Json', '']]);
  assert.deepStrictEqual(T.parts('```\nplain\n```').map(p => p.title), ['Text']);
  assert.deepStrictEqual(T.parts('Ready: jobs/a-b/review-out/v2/video.mp4. Look.'), [{ t: 'text', v: 'Ready: ' }, { t: 'file', v: 'jobs/a-b/review-out/v2/video.mp4' }, { t: 'text', v: '. Look.' }], 'a video of this Studio is a link');
  assert.deepStrictEqual(T.parts('see /jobs/x.mp4x, notjobs/a.mp4 and jobs/../x.mp4').map(p => p.t), ['text'], 'not any path');
  assert.deepStrictEqual(T.parts(null), []);
});

test('who said it, and how it is drawn', () => {
  assert.deepStrictEqual([T.kindOf({ role: 'user' }), T.whoOf({ role: 'user' }), T.whoOf({ role: 'user', to: 'agent' }), T.whoOf({ role: 'user', toAgent: true })], ['me', 'You', 'You, to your agent', 'You, to your agent']);
  assert.deepStrictEqual([T.kindOf({ role: 'assistant', from: 'agent' }), T.whoOf({ role: 'assistant', from: 'agent' }), T.whoOf({ role: 'assistant', channel: 'agent' })], ['them', 'Agent', 'Agent']);
  assert.deepStrictEqual([T.kindOf({ role: 'assistant', kind: 'action' }), T.kindOf({ role: 'assistant', from: 'studio' }), T.whoOf({ role: 'assistant', from: 'studio' }), T.whoOf({ role: 'assistant' })], ['note', 'note', 'Studio', 'Studio']);
  assert.strictEqual(T.textOf({ text: 'Pick a palette\nA\nB', palettes: [{}] }), 'Pick a palette', 'their first line; the choices are drawn under it (Picks.jsx)');
  assert.strictEqual(T.textOf({ text: 'a\nb' }), 'a\nb');
  assert.deepStrictEqual(T.changesOf({ changed: ['captions bigger', 'music softer'], more: 2, same: ['cuts'] }), { changed: 'captions bigger; music softer and 2 more', same: 'cuts' });
  assert.deepStrictEqual(T.changesOf({ changed: [], same: [] }), { changed: '', same: 'nothing' }); assert.strictEqual(T.changesOf(null), null);
  assert.strictEqual(T.LAST, 200);
  assert.notStrictEqual(T.keyOf([{ id: 1, text: 'a' }]), T.keyOf([{ id: 1, text: 'ab' }]), 'a growing answer redraws');
});

test('an answer older than the state on screen is dropped; a restarted Studio always wins', () => {
  const a = { boot: 'x', seq: 5 };
  assert.ok(T.newer(null, a)); assert.ok(!T.newer(a, null));
  assert.ok(!T.newer(a, { boot: 'x', seq: 4 }), 'older'); assert.ok(T.newer(a, { boot: 'x', seq: 5 })); assert.ok(T.newer(a, { boot: 'x', seq: 6 }));
  assert.ok(T.newer(a, { boot: 'y', seq: 1 }), 'a new run of the server');
});

test('the page\'s own notes stay in the thread, by time, between the messages around them', () => {
  const at = s => new Date(Date.UTC(2026, 0, 1, 0, 0, s)).toISOString(), t = s => Date.parse(at(s));
  const chat = [{ id: 1, at: at(10) }, { id: 2, at: at(20) }, { id: 3 }];
  const notes = [{ note: true, id: 'b', at: t(25) }, { note: true, id: 'a', at: t(15) }, { note: true, id: 'c', at: t(5) }];
  assert.deepStrictEqual(T.merge(chat, notes).map(m => m.id), ['c', 1, 'a', 2, 3, 'b']);
  assert.deepStrictEqual(T.merge([], notes).map(m => m.id), ['c', 'a', 'b']); assert.deepStrictEqual(T.merge(chat, []).map(m => m.id), [1, 2, 3]);
});

test('reference links in a message start a teardown; other links do not', () => {
  assert.deepStrictEqual(T.teardownLinks('like https://www.instagram.com/reel/abc and https://youtu.be/x1 but not https://github.com/me/tool'), ['https://www.instagram.com/reel/abc', 'https://youtu.be/x1']);
  assert.deepStrictEqual(T.teardownLinks('https://tiktok.com/@a/video/1'), ['https://tiktok.com/@a/video/1']); assert.deepStrictEqual(T.teardownLinks(''), []);
});

test('while the agent has a message, the chat says what it is doing, for how long, and what to type when it has gone quiet', () => {
  const at = 1_000_000_000_000, iso = s => new Date(at + s * 1000).toISOString(), m = (status, seen, more = {}) => ({ role: 'user', to: 'agent', status, at: iso(0), ...(seen != null ? { seenAt: iso(seen) } : {}), ...more });
  const here = { name: 'Claude Code', connected: true, listening: false }, gone = { name: 'Claude Code', connected: false, listening: false }, w = (chat, a, s) => T.working(chat, a, at + s * 1000);
  assert.deepStrictEqual(w([m('answered', 1), m('seen', 2)], here, 40), { text: 'Your agent is working on your last message', since: at + 2000 });
  assert.strictEqual(w([m('seen', 2), m('queued'), m('queued')], here, 40).text, 'Your agent is working. 2 more messages are waiting.');
  assert.deepStrictEqual(w([m('answered', 1), m('queued')], here, 40), { text: 'Your agent is working. 1 more message is waiting.', since: null }, 'busy with something before it');
  for (const [chat, a] of [[[m('answered', 1)], here], [[], here], [[m('seen', 2)], { ...here, listening: true }], [[m('queued')], gone], [null, null], [[{ role: 'user', text: 'x' }], here]]) assert.strictEqual(w(chat, a, 40), null);
  // no call from it for a while: first it may still be thinking, then the line says what to type
  assert.strictEqual(w([m('seen', 0)], gone, 150).text, 'Your agent is working on your last message');
  const quiet = (s, where, chat = [m('seen', 0)], a = gone) => assert.deepStrictEqual(w(chat, a, 250), { text: `Your agent read ${s} If it stays quiet, type this ${where}: Keep listening to Studio until I say stop.`, since: at, quiet: true });
  quiet('your last message and hasn\u2019t answered yet.', 'in the Claude app');
  quiet('your message and hasn\u2019t answered yet, and 1 more message is waiting.', 'in the Claude app', [m('seen', 0), m('queued')]);
  quiet('your last message and hasn\u2019t answered yet.', 'in Codex', undefined, { ...gone, name: 'Codex' });
  quiet('your last message and hasn\u2019t answered yet.', 'to your agent', undefined, { ...gone, name: null });
  assert.strictEqual(w([m('seen', 0)], gone, 250).text, w([m('seen', 0)], gone, 900).text, 'the line does not change with the minutes: it is read out once');
  // the header never says there is no agent while the line says it works
  for (const [s, says] of [[150, ['busy', 'Claude Code is working']], [250, ['', 'No agent connected']]]) assert.deepStrictEqual(T.agentLine({ env: { agent: gone } }, w([m('seen', 0)], gone, s)), says);
  assert.strictEqual(w([m('seen', 0)], here, 900).text, 'Your agent is working on your last message', 'still calling Studio: at work, however long');
  assert.deepStrictEqual([{ ...here, listening: true }, here, { ...here, name: null }, gone].map(agent => T.agentLine({ env: { agent } })), [['on', 'Agent listening: Claude Code'], ['busy', 'Claude Code is working'], ['busy', 'Your agent is working'], ['', 'No agent connected']]);
  assert.strictEqual(T.queuedSaid({ via: 'agent', agent: here }), ''); assert.match(T.queuedSaid({ via: 'agent', agent: gone }), /^Queued for the agent\./); assert.strictEqual(T.queuedSaid({ via: 'model' }), '');
  const rail = read('ChatRail.jsx');
  assert.match(rail, /agentLine\(v, useWork\(v\)\[0\]\)/);
  assert.match(rail, /<p role="status">\{w \? w\.text : ''\}<\/p>\{w && w\.since != null && <span className="time" aria-hidden="true">/, 'the line is read out when it changes, the seconds never');
  assert.match(rail, /if \(!on\) return; const t = setInterval/, 'nothing ticks while nothing waits');
});

test('the status: what runs with its time, a failure, or where a render goes', () => {
  const v = (task, settings = {}) => ({ state: {}, task, env: { settings } }), now = 1_000_000;
  assert.deepStrictEqual(S.status(v({ kind: 'quick render', status: 'running', startedAt: now - 65_000 }), now), { text: 'Quick render', time: '1:05', tone: 'busy', title: 'Working on this computer' });
  assert.deepStrictEqual(S.status(v({ kind: 'render', status: 'running', startedAt: now }, { cloudRender: true, cloudReady: true }), now), { text: 'Rendering', time: '0:00', tone: 'busy', title: 'Rendering on your Modal account' });
  assert.strictEqual(S.status(v({ kind: 'draft', status: 'running', cancelling: true, startedAt: now }), now).text, 'Drafting, stopping');
  assert.deepStrictEqual([S.status(v({ kind: 'render', status: 'failed' })).text, S.status(v({ kind: 'render', status: 'failed' })).tone], ['Render failed', 'bad']);
  assert.deepStrictEqual([S.status(v({ kind: 'review copy', status: 'running', startedAt: now }), now).text, S.status(v({ kind: 'review copy', status: 'failed' })).text], ['Making a review copy', 'Review copy failed']);
  assert.strictEqual(S.status(v({ kind: 'quick render', status: 'done' })).text, 'Renders locally');
  assert.strictEqual(S.status(v(null, { cloudRender: true, cloudReady: true })).text, 'Renders on Modal');
  assert.deepStrictEqual([S.status(v(null, { cloudRender: true, cloudReady: false })).text, S.status(v(null, { cloudRender: true })).tone], ['Modal not set up', 'warn']);
  assert.strictEqual(S.status(v(null, { cloudRender: false, cloudReady: true })).text, 'Renders locally');
  assert.deepStrictEqual([true, false].map(cloudReady => S.status(v(null, { cloudRender: false, cloudReady })).title), ['Full renders run on this computer, and some steps may run on your Modal account', 'Full renders run on this computer']);
  assert.strictEqual(S.status(null).text, 'Loading'); assert.strictEqual(S.status(v(null), now, false).text, 'Reconnecting');
  assert.deepStrictEqual([S.busy(v({ status: 'running' })), S.busy(v({ status: 'done' })), S.busy(null)], [true, false, false]);
  assert.deepStrictEqual([S.clock(0), S.clock(65.9), S.clock(3600), S.clock(-5)], ['0:00', '1:05', '60:00', '0:00']);
  // a failure says what ran last and the way on, under the chat
  assert.strictEqual(S.failure(v({ kind: 'render', status: 'failed', lines: ['NOTE: cloud off', 'error: ffmpeg exited 1.'] })), 'The render failed: error: ffmpeg exited 1. Ask the chat what to do next, or try again.');
  assert.strictEqual(S.failure(v({ kind: 'draft', status: 'failed' })), 'The draft failed. Ask the chat what to do next, or try again.');
  assert.strictEqual(S.failure(v({ kind: 'draft', status: 'running' })), null); assert.strictEqual(S.failure(null), null);
});

test('Quick render is on only when there is a draft to render, as POST /api/quick asks', () => {
  assert.ok(!S.hasDraft(null)); assert.ok(!S.hasDraft({ state: {} })); assert.ok(!S.hasDraft({ state: { job: 'a' } }), 'a video with no draft yet');
  assert.ok(S.hasDraft({ state: { job: 'a', drafted: { key: 'k' } } })); assert.ok(S.hasDraft({ state: { job: 'a' }, draftPreview: { cards: [] } }));
  assert.ok(!S.hasDraft({ state: { job: null, drafted: { key: 'k' } } }), 'no video open');
  assert.match(S.NO_DRAFT_TIP, /^Make a draft in the chat first/);
});

test('Ctrl or Cmd and K is read by platform, and the buttons post where the chat page posts', () => {
  assert.ok(S.isCommands({ ctrlKey: true, key: 'k' }, 'Win32')); assert.ok(S.isCommands({ metaKey: true, key: 'K' }, 'MacIntel'));
  assert.ok(!S.isCommands({ metaKey: true, key: 'k' }, 'Win32')); assert.ok(!S.isCommands({ ctrlKey: true, shiftKey: true, key: 'k' }, 'Win32')); assert.ok(!S.isCommands({ key: 'k' }, 'Win32'));
  assert.strictEqual(S.QUICK_TIP, 'The whole draft small and rough, in one to three minutes');
  const store = read('store.jsx'), bar = read('TopBar.jsx');
  for (const route of ["'/api/state'", "'/api/events'", "'/api/chat'", "'/api/reference/url'", "'/api/quick'", "'/api/videos/new'"]) assert.ok(store.includes(route), route);
  assert.match(bar, /<Tooltip content=\{draft \? QUICK_TIP : NO_DRAFT_TIP\}[^>]*>\s*<button[^>]*id="quick" className="btn primary"[^>]*onClick=\{quick\}>Quick render<\/button>/, 'Quick render: the one primary button, with its tooltip');
  assert.strictEqual(bar.split('btn primary').length, 2, 'one primary button in the top bar');
});
