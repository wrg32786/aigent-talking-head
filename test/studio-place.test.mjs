// Putting an effect on a storyboard card of the new Studio page (kit/studio/web/src/studio/place.js, usePlace.jsx,
// PlaceList.jsx, BoardCard.jsx, ChatRail.jsx), with no Chrome: a request waits on its card, one per card, with words of its own
// and an x; "Send to your agent" over the chat box posts each as its card's note, with the number, the text and the moment of
// the frame, and the chat box sends chat only; the card shows it as requested, also after a reload, until the board has the
// effect there, or shows what came in its place; a refused one says why on the card and still waits. The last test goes
// through a real throwaway Studio and its real board.
// Run: node --test test/studio-place.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { FX_TYPE, waitSaid, whySaid, putOn, onBoard, standing, goneSaid, noteOf, readNote, offNote, readOff, shortNote, held, answered, sendAsks, failSaid, asksOf, cardRows } from '../kit/studio/web/src/studio/place.js';
import { tagsOf } from '../kit/studio/web/src/studio/board.js';
import { textOf } from '../kit/studio/web/src/studio/thread.js';
import { signPlan } from '../kit/studio/web/src/studio/signoff.js';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), SRC = join(ROOT, 'kit', 'studio', 'web', 'src', 'studio'), read = f => readFileSync(join(SRC, f), 'utf8');
const req = (id, n, more = {}) => ({ key: id + n, job: 'j', n, id, at: null, words: '', err: '', ...more });
const card = (n, effects = [], more = {}) => ({ n, start: n * 10, end: n * 10 + 5, said: 'you use AI for the little things like a recipe', effects, ...more });
const fx = (id, at) => ({ id, at, seconds: 1, label: 'What ' + id + ' does.' });

test('sending posts the card\u2019s note: its number, its text with its own words, and the moment when it was dropped on a frame', async () => {
  const board = { ready: true, cards: [card(3, [fx('whip-zoom', 31)]), card(5)] }, posts = [], on = r => onBoard({ ...r, said: card(1).said, from: r.n * 10 }, board);
  const r = await sendAsks([on(req('tape-label', 3, { words: ' keep it short ' })), on(req('led-sign', 5, { at: 52.25 }))], { post: async b => { posts.push(b); return { ok: true }; } });
  assert.deepStrictEqual(posts, [
    { n: 3, text: 'Requested effect: tape-label on this card (\u201cyou use AI for the little things like a recipe\u201d). Place it where it fits. On the card now: whip-zoom.\nkeep it short' },
    { n: 5, text: 'Requested effect: led-sign on this card (\u201cyou use AI for the little things like a recipe\u201d) at 0:52.3. Place it there, timed to the words.', at: 52.25 },
  ], 'each has its own words, or none');
  assert.deepStrictEqual([r.sent.map(x => [x.n, x.text]), r.failed], [posts.map(p => [p.n, p.text]), []]);
  // the note is read back as it was written, whatever the person typed under it
  assert.deepStrictEqual(readNote(posts[0].text), { id: 'tape-label', line: 'you use AI for the little things like a recipe', at: null, had: ['whip-zoom'] });
  assert.deepStrictEqual(readNote(posts[1].text), { id: 'led-sign', line: 'you use AI for the little things like a recipe', at: 52.3, had: [] });
  assert.deepStrictEqual(readNote(noteOf(req('orbit', 1, { said: 'He said \u201cgo\u201d (twice)\nand  left' })).text), { id: 'orbit', line: 'He said go (twice) and left', at: null, had: [] }, 'a line with quotes of its own');
  assert.strictEqual(readNote('Make this bigger. Requested effect: tape-label on this card.'), null, 'a note the person wrote is no request');
});

test('one request waits per card: another takes its place, on its own video only, and never that of one already sent', () => {
  let asks = putOn([], req('tape-label', 3));
  asks = putOn(asks, req('led-sign', 5));
  asks = putOn(asks, req('huge-strike', 3, { at: 31.2 }));
  assert.deepStrictEqual(asks.map(x => [x.id, x.n, x.at]), [['led-sign', 5, null], ['huge-strike', 3, 31.2]]);
  assert.strictEqual(putOn([req('tape-label', 3, { job: 'other' })], req('led-sign', 3)).length, 2, 'the same card of another video');
  assert.strictEqual(putOn([req('tape-label', 3, { text: 'sent' })], req('led-sign', 3)).length, 2, 'one that was sent stays');
  assert.strictEqual(putOn([req('tape-label', 3, { going: true })], req('led-sign', 3)).length, 2, 'nor does one on its way go');
  assert.deepStrictEqual(putOn([req('tape-label', 3, { words: 'slow, please' })], req('led-sign', 3, { at: 31 })).map(x => [x.id, x.at, x.words]), [['led-sign', 31, 'slow, please']], 'the words typed for the card stay');
  assert.strictEqual(waitSaid(req('led-sign', 3), req('tape-label', 3)), 'Led sign waits on card 3, in place of tape label. Add words for it there if you like, then press Send to your agent, over the chat box.');
});

test('the card shows the request until the board has the effect there; then the effect\u2019s own label says so', () => {
  const note = { n: 3, text: noteOf(req('tape-label', 3, { had: ['whip-zoom'] })).text, at: 1 }, b = { openNotes: [{ n: 3, text: 'slower here', at: 0 }, note] };
  const was = card(3, [fx('whip-zoom', 31)]), now = card(3, [fx('whip-zoom', 31), fx('tape-label', 32.4)]);
  assert.deepStrictEqual(asksOf(b, was).map(a => [a.id, a.state]), [['tape-label', 'sent']]);
  assert.deepStrictEqual(asksOf(b, card(4)), [], 'on its card only');
  const asks = asksOf(b, now);
  assert.deepStrictEqual(asks.map(a => [a.id, a.state, a.e.at]), [['tape-label', 'placed', 32.4]]);
  assert.deepStrictEqual(tagsOf(now, asks).map(t => [t.tone, t.text]), [['quiet', 'effect What whip-zoom does. at 0:31.0'], ['mine', 'effect tape label at 0:32.4, as you asked']]);
  assert.deepStrictEqual(tagsOf(now).map(t => t.tone), ['quiet', 'quiet'], 'signed since: the note is closed, and the label is like the others');
  // the same effect was on the card already: one more of it is the answer, the old one is not
  const again = { openNotes: [{ n: 3, text: noteOf(req('whip-zoom', 3, { had: ['whip-zoom'] })).text }] };
  assert.strictEqual(asksOf(again, was)[0].state, 'sent');
  assert.strictEqual(asksOf(again, card(3, [fx('whip-zoom', 31), fx('whip-zoom', 34)]))[0].state, 'placed');
});

test('another effect came instead: the label names what was used, and an effect asked for by name is never taken for one', () => {
  const b = { openNotes: [{ n: 3, text: noteOf(req('tape-label', 3)).text }] }, c = card(3, [fx('headline-box', 33)]);
  assert.deepStrictEqual(asksOf(b, c).map(a => a.state), ['instead']);
  assert.strictEqual(tagsOf(c, asksOf(b, c))[0].text, 'effect headline box at 0:33.0, in place of tape label');
  const two = { openNotes: [...b.openNotes, { n: 3, text: noteOf(req('headline-box', 3)).text }] };
  assert.deepStrictEqual(asksOf(two, c).map(a => [a.id, a.state]), [['tape-label', 'sent'], ['headline-box', 'placed']]);
});

test('the x on an effect, or on a request the agent has, asks to have it off; the card says so until it is gone and answered', () => {
  const c = card(3, [fx('whip-zoom', 31), fx('tape-label', 32.4)]), ask = noteOf(req('tape-label', 3)).text, off = offNote({ id: 'tape-label', at: 32.4 }, c);
  assert.strictEqual(off, 'Take off effect: tape-label on this card (\u201cyou use AI for the little things like a recipe\u201d) at 0:32.4. Leave the rest of the card as it is.');
  assert.deepStrictEqual(readOff(off), { id: 'tape-label', line: 'you use AI for the little things like a recipe', at: 32.4 });
  assert.strictEqual(readNote(off), null); assert.strictEqual(readOff(ask), null); assert.strictEqual(readOff('Take off effect: tape-label on this card. And make it blue.'), null, 'only the line the x writes');
  const at = (notes, on = c) => ({ asks: asksOf({ openNotes: notes }, on), tags: tagsOf(on, asksOf({ openNotes: notes }, on)) }), n = (text, done) => ({ n: 3, text, done });
  // it is still on the card: its label is the ask, and the x is gone from it; the other effect keeps its own
  const one = at([n(ask), n(off)]);
  assert.deepStrictEqual(one.asks.map(a => [a.id, a.state]), [['tape-label', 'off']]);
  assert.deepStrictEqual(one.tags.map(t => [t.tone, t.text, t.fx && t.fx.id]), [['quiet', 'effect What whip-zoom does. at 0:31.0', 'whip-zoom'], ['ask', 'Asked to take off: tape label', undefined]]);
  // gone from the board, the answer not there yet: the card still says it; answered: nothing is left
  const gone = card(3, [fx('whip-zoom', 31)]);
  assert.deepStrictEqual(at([n(ask), n(off)], gone).asks.map(a => [a.state, a.e]), [['off', null]]);
  assert.deepStrictEqual(at([n(ask, true), n(off, true)], gone).asks, []);
  assert.deepStrictEqual(at([n(ask, true), n(off, true)]).asks.map(a => a.state), ['off'], 'answered, and still there: it says so');
  // asked for again after that: a request like any other
  assert.deepStrictEqual(at([n(off, true), n(noteOf(req('tape-label', 3, { had: ['whip-zoom'] })).text)], gone).asks.map(a => a.state), ['sent']);
  // the words of their own, "remove the effect we added": the request that never came goes once both are answered
  const words = n('remove the effect we added', true);
  assert.deepStrictEqual(at([n(ask, true), words], card(3)).asks, []);
  assert.deepStrictEqual(at([n(ask, true), { ...words, done: false }], card(3)).asks.map(a => a.state), ['sent']);
  assert.deepStrictEqual(at([n(ask, true)], card(3)).asks.map(a => a.state), ['sent'], 'answered only: the draft may still be on its way');
  // a later note about something else, or about another effect, answers nothing about this one
  const led = noteOf(req('led-sign', 3)).text, ids = notes => at(notes.map(x => n(x, true)), card(3)).asks.map(a => a.id);
  assert.deepStrictEqual(ids([ask, 'make the caption bigger']), ['tape-label']);
  assert.deepStrictEqual(ids([ask, led]), ['tape-label', 'led-sign']);
  assert.deepStrictEqual(ids([ask, led, 'remove the led sign effect']), ['tape-label']);
  assert.deepStrictEqual(ids([ask, led, 'remove the effect we added']), ['tape-label'], '\u201cthe effect\u201d is the last one asked for');
  assert.deepStrictEqual(ids([ask, led, 'no tape label please']), ['led-sign']);
  assert.strictEqual(shortNote('[Card 3, 0:30.0 to 0:35.0, "you use AI"] ' + off), 'Take tape label off card 3');
  const bc = read('BoardCard.jsx');
  assert.match(bc, /aria-label=\{`Ask your agent to take \$\{nameOf\(x\.id\)\} off card \$\{c\.n\}`\}/);
  assert.match(bc, /const off1 = x => \(locked \? null :/, 'a locked card has no x: the agent may not change it');
  assert.match(bc, /if \(await act\.sendNote\(c, offNote\(x, c\)\)\) toCard\(\);/, 'the x goes with its press, so the card takes the focus');
});

test('a note is answered when the chat message it went as is; one the thread does not have waits', () => {
  const m = (text, status, more = {}) => ({ role: 'user', to: 'agent', text, status, ...more }), b = { openNotes: [{ n: 5, text: 'remove it' }, { n: 5, text: 'and make it blue' }, { n: 12, text: 'remove it' }] };
  const say = (n, t) => `[Card ${n}, 0:15.4 to 0:16.8, "your business."] ${t}`;
  assert.deepStrictEqual(answered(b, [m(say(5, 'remove it'), 'answered'), m(say(5, 'and make it blue'), 'seen')]), [true, false, false]);
  assert.deepStrictEqual(answered(b, [m(say(5, 'remove it'), 'answered'), m(say(5, 'remove it'), 'queued')]), [false, false, false], 'sent twice: both');
  assert.deepStrictEqual(answered(b, [m('[Card 12, 0:30.0 to 0:31.0, "x"] (watching at 0:30.5 of the draft) remove it', 'answered')]), [false, false, true]);
  assert.deepStrictEqual(answered(b, [m(say(5, 'remove it'), 'answered', { role: 'assistant' })]), [false, false, false]);
  assert.deepStrictEqual([answered(null, []), answered({ openNotes: [{ n: 1, text: 'x' }] }, null)], [[], [false]]);
  assert.match(read('Storyboard.jsx'), /openNotes: raw\.openNotes\.map\(\(x, i\) => \(\{ \.\.\.x, done: d\[i\] === 'true' \}\)\)/);
});

test('a sent request shows from the page until the board on screen has its note, then from the board alone', () => {
  const text = noteOf(req('tape-label', 3, { words: 'now' })).text, mine = [req('tape-label', 3, { text })];
  assert.strictEqual(asksOf({ openNotes: [] }, card(3), mine).length, 1, 'sent, the board not read again yet');
  assert.strictEqual(held({ openNotes: [] }, mine[0]), false);
  assert.strictEqual(held({ openNotes: [{ n: 3, text }] }, mine[0]), true);
  assert.strictEqual(asksOf({ openNotes: [{ n: 3, text }] }, card(3), mine).length, 1, 'never twice');
  const long = req('tape-label', 3, { text: text + 'x'.repeat(3000) });
  assert.strictEqual(held({ openNotes: [{ n: 3, text: long.text.slice(0, 2000) }] }, long), true, 'the server keeps the first 2000 characters');
  const hook = read('usePlace.jsx');
  assert.match(hook, /mine = all\.filter\(r => r\.job === job\)/, 'a request stays with its video');
  assert.match(hook, /rs\.filter\(r => !out\.has\(r\.key\) && !\(r\.text && held\(b, r\)\)\)/);
  assert.match(hook, /const b = board && board\.job && board\.job !== job \? null : board;/, 'and is never read against the board of another');
  assert.match(hook, /const remove = key => \{ const r = waiting\.find\(x => x\.key === key\); if \(!r \|\| r\.going\) return; setOff\(\{ rs: \[r\], one: true \}\); out\(\[r\]\); \};/, 'the x takes out only what waits, and it can be put back');
});

test('a refused one says why, in plain words, and still waits; the others go', async () => {
  const post = m => async b => { if (b.n === 3) throw new Error(m); return {}; }, asks = [req('tape-label', 3), req('led-sign', 5)];
  const r = await sendAsks(asks, { post: post('no card 3') });
  assert.deepStrictEqual([r.sent.map(x => x.n), r.failed.map(x => [x.n, x.text, x.err])], [[5], [[3, undefined, 'The storyboard no longer has this card. Take it out and place it on another one.']]]);
  assert.strictEqual(failSaid(r.failed), 'Not sent: tape label on card 3. The storyboard no longer has this card. Take it out and place it on another one.');
  const why = async (m, drafting) => (await sendAsks(asks.slice(0, 1), { post: post(m), drafting: () => drafting })).failed[0].err;
  assert.strictEqual(await why('there is no storyboard yet: draft first', true), 'A new draft is being made. Send it when the draft is ready.');
  assert.strictEqual(await why('there is no storyboard yet: draft first', false), 'There is no storyboard to put it on. Ask the chat for a draft first.');
  assert.strictEqual(await why('that message is too long.'), 'That message is too long.');
  const bc = read('BoardCard.jsx');
  assert.strictEqual(whySaid(r.failed[0]), 'Not sent. The storyboard no longer has this card. Take it out and place it on another one.');
  assert.match(bc, /why = whySaid\(r\)[\s\S]*?\{why \? <p className="hint bad" id=\{id \+ '-why'\}>\{why\}<\/p> : null\}/, 'on the card');
  assert.match(read('usePlace.jsx'), /if \(r\.failed\.length\) note\(failSaid\(r\.failed\)\);\s+reload\(\); return !r\.failed\.length;/, 'and in the chat');
});

test('a waiting request follows its card into a new draft, and says when the card is gone, locked or another one', () => {
  const c = (n, start, said, more) => ({ n, start, end: start + 5, said, effects: [], ...more }), r = req('orbit', 3, { said: 'Sign two,', from: 8.5, at: 9.25 }), b = (...cards) => ({ ready: true, cards });
  const now = (...cards) => { const x = onBoard(r, b(...cards)); return [x.n, x.at, x.why]; };
  assert.deepStrictEqual(now(c(3, 8.5, 'Sign two,')), [3, 9.25, '']);
  assert.deepStrictEqual(now(c(1, 0, 'Hi'), c(2, 6, 'Sign two,'), c(3, 9, 'you use')), [2, 6.75, ''], 'its words are card 2 now, and the moment moved with them');
  assert.deepStrictEqual(now(c(1, 0, 'Hi')), [3, 9.25, 'gone']);
  assert.deepStrictEqual(now(c(3, 8.5, 'Sign two,', { pin: { locked: true } })).slice(2), ['locked']);
  assert.deepStrictEqual(now(c(3, 8.5, 'you use AI')).slice(1), [null, 'other']);
  assert.match(noteOf(onBoard(r, b(c(3, 8.5, 'A new line about pricing')))).text, /on this card \(\u201cA new line about pricing\u201d\)\./, 'the note names the line the card has now');
  assert.strictEqual(whySaid({ why: 'other', err: 'Too long.' }), 'Not sent. Too long. This card says something else now. Take the effect out if it is the wrong card.', 'both reasons');
  assert.deepStrictEqual(onBoard(r, { ready: false }), r, 'a board that is being drawn changes nothing');
  assert.deepStrictEqual(onBoard(r, { ...b(c(1, 0, 'Hi')), job: 'another' }), r, 'nor does the board of another video');
  assert.deepStrictEqual([whySaid({ why: 'locked' }), whySaid({ why: 'other' }), whySaid({ why: '' })], ['This card is locked now. Untick Lock on it, or take the effect out.', 'This card says something else now. Take the effect out if it is the wrong card.', '']);
  assert.strictEqual(goneSaid([{ ...r, words: 'slow' }]), 'Orbit waited on card 3, whose line is no longer on the storyboard, so it was taken out. Your words for it: \u201cslow\u201d. Place it on another card if you still want it.');
  assert.match(read('usePlace.jsx'), /const gone = waiting\.filter\(r => r\.why === 'gone' && !r\.going\)[\s\S]*?lose\(gone\);/, 'nothing waits where nobody can see it');
  assert.strictEqual(putOn([r], req('led-sign', 2), b(c(2, 6, 'Sign two,'))).length, 1, 'one per card, where the card is now');
});

test('a new draft that drops a line: its request never hides behind another on the same card, in either order', () => {
  const c = (n, said) => ({ n, start: n * 5, end: n * 5 + 5, said, effects: [] }), b = { ready: true, cards: [c(1, 'one'), c(2, 'two'), c(3, 'four')] }; // 'three' was cut, so card 4 is card 3 now
  const orbit = req('orbit', 3, { said: 'three', from: 15 }), todo = req('todo', 4, { said: 'four', from: 20 });
  for (const asks of [[orbit, todo], [todo, orbit]]) assert.deepStrictEqual(standing(asks, b).filter(r => r.why !== 'gone').map(r => [r.id, r.n]), [['todo', 3]]);
  assert.deepStrictEqual(standing([orbit], b).map(r => [r.n, r.why]), [[3, 'other']], 'alone on the card, it stays and the card asks');
});

test('a refusal is said for as long as it is true: the server\u2019s until the board changes, a lock while there is one', () => {
  const b = (signature, locked) => ({ ready: true, signature, cards: [{ ...card(3), pin: { locked } }] }), r = req('orbit', 3, { said: card(3).said, from: 30, err: 'A new draft is being made. Send it when the draft is ready.', sig: 'a' });
  assert.match(whySaid(onBoard(r, b('a'))), /^Not sent\. A new draft/); assert.strictEqual(whySaid(onBoard(r, b('b'))), '', 'another board');
  assert.match(whySaid(onBoard(r, b('b', true))), /locked now/);
  assert.match(read('usePlace.jsx'), /err: x\.why === 'locked' \|\| x\.why === 'gone' \? '' : x\.err, sig: here\.current\.sig/);
  assert.strictEqual(failSaid([req('todo', 4, { err: 'It is locked.' }), req('moody', 8, { err: 'Too long.' }), req('orbit', 5, { err: 'It is locked.' })]), 'Not sent: todo on card 4 and orbit on card 5. It is locked.\nNot sent: moody on card 8. Too long.', 'each reason with its own cards');
});

test('a sent request stays with its line when a new draft numbers the cards again', () => {
  const c = (n, said, effects = []) => ({ n, start: n * 5, end: n * 5 + 5, said, effects }), text = noteOf(req('orbit', 4, { said: 'four' })).text;
  const b = { openNotes: [{ n: 4, text }], cards: [c(1, 'one'), c(2, 'two'), c(3, 'four', [fx('orbit', 16)]), c(4, 'five')] };
  assert.deepStrictEqual(b.cards.map(x => asksOf(b, x).map(a => a.state)), [[], [], ['placed'], []]);
  const cut = { ...b, cards: [c(1, 'one'), c(4, 'five')] }; assert.deepStrictEqual(asksOf(cut, cut.cards[1]).map(a => a.state), ['sent'], 'no card says it any more: it stays where the server has it');
});

test('before each note the waiting list is read again: one taken out, locked or of another video is not sent, and one that changed goes as it is now', async () => {
  const posts = [], told = [], asks = [1, 2, 3, 4].map(n => req('fx-' + n, n)); let page = asks;
  const r = await sendAsks(asks, { now: x => page.find(y => y.key === x.key), each: x => told.push([x.n, !!x.text, posts.length]), post: async b => {
    posts.push([b.n, b.text.split('\n')[1]]); if (b.n === 1) page = [{ ...asks[1], why: 'locked' }, { ...asks[3], n: 5, words: 'typed since' }]; return { state: { job: 'j' } }; } }); // while the first one goes: 2 is locked, 3 taken out, 4 is card 5 in a new draft
  assert.deepStrictEqual([posts, told], [[[1, undefined], [5, 'typed since']], [[1, true, 1], [2, false, 1], [5, true, 2]]]);
  assert.strictEqual(r.failed[0].err, 'This card is locked now. Untick Lock on it, then send again.');
  const other = []; await sendAsks(asks, { post: async b => { other.push(b.n); return { state: { job: 'another' } }; } });
  assert.deepStrictEqual(other, [1], 'the video changed with the first answer: the rest stay');
  const hook = read('usePlace.jsx');
  assert.match(hook, /here\.current = \{ waiting,/); assert.match(hook, /now: x => here\.current\.waiting\.find\(y => y\.key === x\.key\)/, 'the page hands over what waits now, of the open video only');
  assert.match(hook, /if \(sending\) return false; setSending\(true\);/, 'one send at a time');
  const on = []; await sendAsks([asks[0], { ...asks[1], why: 'locked' }], { start: x => on.push(x.n), post: async () => ({}) }); assert.deepStrictEqual(on, [1], 'only one that is posted is on its way');
});

test('the thread shows a request short; every other message stays as it is', () => {
  const t = '[Card 4, 0:10.0 to 0:15.4, "you use [AI] for"] (watching at 0:12.0 of the draft) ' + noteOf(req('countdown-flip', 4, { at: 12, had: ['orbit'], words: 'slow\nplease' })).text;
  assert.strictEqual(shortNote(t), 'Effect: countdown flip on card 4 at 0:12.0\nslow\nplease');
  assert.strictEqual(textOf({ role: 'user', text: '[Card 4, 0:10.0 to 0:15.4, "you"] slower here' }), '[Card 4, 0:10.0 to 0:15.4, "you"] slower here');
  assert.strictEqual(textOf({ role: 'assistant', text: t }), t);
});

test('the chat box sends chat only; one line over it counts the waiting effects, sends them and clears them', () => {
  const rail = read('ChatRail.jsx'), app = read('App.jsx');
  assert.match(rail, /try \{ if \(await \(pinned \? sendPinned\(t\) : send\(t\)\)\)/, 'the words go to the chat, or with a pinned point, whatever waits');
  assert.match(rail, /if \(sending \|\| !text\.trim\(\)\) return;/, 'and an empty box sends nothing');
  assert.strictEqual([...rail.matchAll(/P\.send\(\)/g)].length, 1); assert.doesNotMatch(app, /P\.send/, 'one button sends the effects, and nothing else does');
  assert.match(rail, /onClick=\{go\}>\{P\.sending \? 'Sending' : 'Send to your agent'\}<\/button>/);
  assert.match(rail, /moved\.current = true; P\.clear\(\); \}\}>Clear</); assert.match(rail, /P\.putBack\(\); \}\}>Put \{u === 1 \? 'it' : 'them'\} back<\/button>/, 'Clear can be taken back');
  assert.match(rail, /onKeyDown=\{e => \{ if \(e\.repeat\) e\.preventDefault\(\); \}\} onClick=\{go\}/, 'a held Enter that lands here sends nothing');
  assert.match(read('shell.css'), /\.composer \{ flex: 0 1 auto; min-height: 0; overflow-y: auto;/, 'a short window scrolls the message box inside the chat, never under the stage');
});

test('the page: a button on every effect opens the cards, the pill on the card has words of its own and an x, and a drag is an extra', () => {
  const dr = read('Drawer.jsx'), bc = read('BoardCard.jsx'), app = read('App.jsx'), pl = read('PlaceList.jsx');
  assert.match(dr, /onClick=\{\(\) => \(rows\.length \? open\(x\) : ask\(x\.ask\)\)\}>\{rows\.length \? 'Place on card\\u2026' : 'Use'\}/, 'with no storyboard it asks in the chat, as before');
  assert.match(pl, /aria-disabled=\{r\.locked \|\| undefined\} onClick=\{\(\) => \{ if \(!r\.locked\) place\(r\.n\); \}\}/);
  assert.match(pl, /onClick=\{\(\) => ask\(x\.ask\)\}>[^\n]*Let your agent choose the card/);
  assert.match(bc, /<p className="tag ask x">Requested: \{name\}\{when\}\{r\.going \? ', sending' : ', not sent yet'\}<button type="button" className="btn icon" aria-disabled=\{r\.going \|\| undefined\}/);
  assert.match(bc, /readOnly=\{!!r\.going\}/, 'one on its way takes no words that would not go');
  assert.match(read('usePlace.jsx'), /const newer = !x\.text && here\.current\.waiting\.find\(y => y\.key !== x\.key && y\.n === x\.n && !y\.going\);/, 'a refused one never shares its card with one placed meanwhile');
  assert.match(bc, /onDrop: e => \{ if \(fx\(e\)\) e\.preventDefault\(\);/, 'nor does a field of a locked card take the drop');
  assert.match(pl, /r\.waits === x\.name \? 'It waits there already\.'/);
  assert.match(bc, /Took \{nameOf\(off\.id\)\} off\. <button[^\n]*place\.putBack\(\); \}\}>Put it back<\/button>/, 'the x can be taken back');
  assert.match(bc, /queueMicrotask\(\(\) => \{ if \(document\.activeElement !== document\.body\) return; const to = document\.querySelector\(`\[data-ask=/, 'words that move to another card keep the focus');
  assert.match(read('Storyboard.jsx'), /waits\.has\(s\.n\) \? ' wait' : ''/, 'the bar marks the cards that have one'); assert.match(app, /if \(phone\) S\.note\(said\); else tell\(said\);/);
  assert.match(bc, /value=\{r\.words \|\| ''\}[^\n]*onChange=\{e => place\.say\(r\.key, e\.target\.value\)\}/);
  // the drag: only an effect, never on a locked card, and a frame gives its moment
  assert.strictEqual(FX_TYPE, FX_TYPE.toLowerCase(), 'a browser lowercases the type');
  assert.match(dr, /draggable=\{rows\.length > 0 && !sheet\}/);
  assert.match(bc, /const fx = e => \[\.\.\.e\.dataTransfer\.types\]\.includes\(FX_TYPE\), takes = e => !locked && fx\(e\);/);
  assert.match(bc, /if \(locked && fx\(e\) && !on\) \{ setOver\('card'\); refuse\(c\.n\); \}/, 'a locked card says so in the drawer');
  assert.match(bc, /document\.addEventListener\('dragend', off\)/, 'a drag ended with Escape takes the ring away');
  assert.match(bc, /drop\(e\.dataTransfer\.getData\(FX_TYPE\), c\.n, t === 'card' \? null : t\);/);
  assert.match(app, /if \(words\) \{ words\.closest\('\.bcard'\)\.scrollIntoView\(\{ block: 'nearest' \}\); words\.focus\(\); \}/, 'from the list, the words on the card take the focus');
  assert.match(dr, /useEffect\(\(\) => \{ if \(pick && !rows\.length\) setPick\(null\); \}, \[pick, rows\.length\]\);/); assert.match(pl, /if \(mayFocus\(\)\) h\.current\?\.focus/, 'the list never takes the focus out of the chat box');
});

test('the cards to choose from: number, time, first words, picture; a locked one says so, and what waits there', () => {
  const b = { ready: true, cards: [card(1, [], { thumb: 'jobs/j/a b.jpg', ready: true }), card(2, [], { pin: { locked: true }, said: 'Sign two,' }), card(3, [], { said: '' })] };
  const rows = cardRows(b, [req('tape-label', 3)]);
  assert.deepStrictEqual(rows.map(r => [r.n, r.when, r.words, r.img, r.locked, r.signed, r.waits]), [
    [1, '0:10.0 to 0:15.0', '\u201cyou use AI for the little things like a\u2026\u201d', '/files/jobs/j/a%20b.jpg', false, true, ''],
    [2, '0:20.0 to 0:25.0', '\u201cSign two,\u201d', '', true, false, ''], [3, '0:30.0 to 0:35.0', 'No words', '', false, false, 'tape label']]);
  assert.deepStrictEqual(cardRows(b, [req('tape-label', 3, { words: 'slow' })]).map(r => r.typed), [false, false, true], 'words typed for what waits there stay');
  assert.deepStrictEqual([cardRows(null), cardRows({ ready: false }), cardRows({ ready: false, failed: 'x' })], [[], [], []], 'no storyboard: no list');
});

test('a real Studio keeps the request and gives it back; the pill turns solid when its board has the effect', async () => {
  const STATE = mkdtempSync(join(tmpdir(), 'place-')), JOB = 'place-test-' + process.pid, JD = join(ROOT, 'jobs', JOB), BUILD = join(JD, 'build');
  mkdirSync(BUILD, { recursive: true });
  writeFileSync(join(BUILD, 'words.json'), JSON.stringify({ 'x.mp4': [[0, 0.4, 'hello'], [0.4, 1, 'there'], [1.2, 2.2, 'friend']] }));
  writeFileSync(join(BUILD, 'cut.json'), JSON.stringify({ segs: [{ file: 'x.mp4', in: 0, out: 6 }], titles: 'ovlt/%04d.png' }));
  writeFileSync(join(BUILD, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ captionStyle: 'kinetic', flips: [] }) + ';\n');
  // STUDIO_MODE gated: the board shows as the files stand, with no stills to draw first (no Chrome here)
  const env = { ...process.env, CI: '1', STUDIO_MODE: 'gated', STUDIO_DIR: STATE, STUDIO_CLOUD: 'off', STUDIO_CHAT: 'agent', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '', CHROME_PATH: join(STATE, 'no-chrome') };
  const srv = spawn(process.execPath, [join(ROOT, 'kit', 'studio', 'server.mjs'), '--port', '0', '--no-open'], { cwd: ROOT, env });
  try {
    const url = await new Promise((ok, bad) => { let out = ''; srv.stdout.on('data', d => { out += d; const m = out.match(/Studio: (http:\/\/127\.0\.0\.1:\d+)/); if (m) ok(m[1]); }); srv.stderr.on('data', d => { out += d; }); srv.on('close', c => bad(new Error('studio exited ' + c + '\n' + out))); setTimeout(() => bad(new Error('no start\n' + out)), 20000).unref(); });
    const call = async (p, body) => { const r = await fetch(url + p, body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), j = await r.json(); if (!r.ok) throw new Error(j.error); return j; };
    const board = () => call('/api/storyboard'), post = body => call('/api/storyboard/note', body);
    await call('/api/state', { job: JOB });
    const b0 = await board(); assert.strictEqual(b0.ready, true, b0.why);
    const r = await sendAsks([onBoard(req('tape-label', 1, { at: 1.2, job: JOB, said: b0.cards[0].said, from: b0.cards[0].start, words: 'big' }), b0), req('led-sign', 99, { job: JOB })], { post });
    assert.deepStrictEqual([r.sent.map(x => x.n), r.failed.map(x => x.err)], [[1], ['The storyboard no longer has this card. Take it out and place it on another one.']]);
    const said = (await call('/api/state')).state.chat.map(m => m.text).find(t => /Requested effect/.test(t));
    assert.match(said, /^\[Card 1, 0:00\.0 to 0:0\d\.\d, "[^"]*"\] \(watching at 0:01\.2 of the draft\) Requested effect: tape-label on this card \(\u201chello there friend\u201d\) at 0:01\.2\. Place it there, timed to the words\.\nbig$/, 'the agent gets the card, the moment and the words');
    assert.strictEqual(textOf({ role: 'user', text: said }), 'Effect: tape label on card 1 at 0:01.2\nbig', 'and the thread shows it short');
    const b1 = await board(); // as a reloaded page reads it: nothing of the page's own
    assert.deepStrictEqual(asksOf(b1, b1.cards[0]).map(a => [a.id, a.state, a.at]), [['tape-label', 'sent', 1.2]]);
    // the agent reads it and answers, as its tool does (channel.mjs): the answer alone lets go of a plain note, never of a request that is not on the card
    const was = process.env.STUDIO_DIR; process.env.STUDIO_DIR = STATE;
    try {
      const CH = await import('../kit/studio/channel.mjs'), plan = async () => { const b = await board(), chat = (await call('/api/state')).state.chat, d = answered(b, chat); return signPlan({ ...b, signoff: {}, cards: b.cards.map(c => ({ ...c, unchecked: null, missing: [] })), openNotes: b.openNotes.map((x, i) => ({ ...x, done: d[i] })) }); }; // its x.mp4 is no real file: what is wrong with that is not what is tested
      const says = async text => { assert.ok(CH.take().messages.length, 'the agent got it'); assert.deepStrictEqual(CH.reply({ text, agent: 'claude-code' }).errs, []); return plan(); };
      assert.deepStrictEqual((await plan()).skip, [{ n: 1, why: 'your agent hasn\u2019t answered your note yet' }]);
      assert.deepStrictEqual((await says('I will put it in the next draft.')).skip, [{ n: 1, why: 'your tape label request isn\u2019t done yet' }]);
      await post({ n: 1, text: 'forget the tape label' }); assert.deepStrictEqual((await says('Fine, I left it out.')).sign.map(x => x.n), [1]);
      await post({ n: 1, text: noteOf(req('tape-label', 1, { said: b0.cards[0].said })).text }); assert.strictEqual((await says('It goes in now.')).sign.length, 0, 'asked for again');
    } finally { if (was === undefined) delete process.env.STUDIO_DIR; else process.env.STUDIO_DIR = was; }
    writeFileSync(join(JD, 'word-edits.json'), JSON.stringify({ effects: [{ say: 'friend', effect: 'tape-label', fields: { text: 'FRIEND' } }] })); // what the agent's tool writes
    const b2 = await board(), a2 = asksOf(b2, b2.cards[0]);
    assert.deepStrictEqual(a2.map(a => [a.id, a.state]), [['tape-label', 'placed']], JSON.stringify(b2.cards[0].effects));
    assert.ok(tagsOf(b2.cards[0], a2).some(t => t.tone === 'mine' && t.text === 'effect tape label at 0:01.2, as you asked'));
  } finally { srv.kill('SIGKILL'); await new Promise(ok => setTimeout(ok, 200)); rmSync(JD, { recursive: true, force: true }); rmSync(STATE, { recursive: true, force: true }); }
});
