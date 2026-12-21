// Putting an effect on a storyboard card of the new Studio page (kit/studio/web/src/studio/place.js, usePlace.jsx,
// PlaceList.jsx, BoardCard.jsx, ChatRail.jsx), with no Chrome: a request waits in the chat box, one per card, and can be
// taken out; sending it posts the card's note with its number, its text and the moment of the frame; the card shows it as
// requested, also after a reload, until the board has the effect there, or shows what came in its place; a refused one says
// why on the card and still waits. The last test goes through a real throwaway Studio and its real board.
// Run: node --test test/studio-place.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { FX_TYPE, askLine, waitSaid, putOn, noteOf, readNote, held, sendAsks, failSaid, asksOf, cardRows } from '../kit/studio/web/src/studio/place.js';
import { tagsOf } from '../kit/studio/web/src/studio/board.js';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), SRC = join(ROOT, 'kit', 'studio', 'web', 'src', 'studio'), read = f => readFileSync(join(SRC, f), 'utf8');
const req = (id, n, more = {}) => ({ key: id + n, job: 'j', n, id, at: null, err: '', ...more });
const card = (n, effects = [], more = {}) => ({ n, start: n * 10, end: n * 10 + 5, said: 'you use AI for the little things like a recipe', effects, ...more });
const fx = (id, at) => ({ id, at, seconds: 1, label: 'What ' + id + ' does.' });

test('placing sends the card\u2019s note: its number, its text, and the moment when it was dropped on a frame', async () => {
  const board = { cards: [card(3, [fx('whip-zoom', 31)]), card(5)] }, posts = [];
  const r = await sendAsks([req('tape-label', 3), req('led-sign', 5, { at: 52.25 })], { board, words: ' keep it short ', post: async b => { posts.push(b); return { ok: true }; } });
  assert.deepStrictEqual(posts, [
    { n: 3, text: 'Requested effect: tape-label on this card. Place it where it fits. On the card now: whip-zoom.\nkeep it short' },
    { n: 5, text: 'Requested effect: led-sign on this card at 0:52.3. Place it there, timed to the words.\nkeep it short', at: 52.25 },
  ]);
  assert.deepStrictEqual([r.sent.map(x => [x.n, x.text === posts[x.n === 3 ? 0 : 1].text]), r.failed], [[[3, true], [5, true]], []]);
  assert.deepStrictEqual(noteOf(req('tape-label', 5), card(5), ''), { n: 5, text: 'Requested effect: tape-label on this card. Place it where it fits.' }, 'no words, no moment: neither is sent');
  // the note is read back as it was written, whatever the person typed under it
  assert.deepStrictEqual(readNote(posts[0].text), { id: 'tape-label', at: null, had: ['whip-zoom'] });
  assert.deepStrictEqual(readNote(posts[1].text), { id: 'led-sign', at: 52.3, had: [] });
  assert.strictEqual(readNote('Make this bigger. Requested effect: tape-label on this card.'), null, 'a note the person wrote is no request');
});

test('one request waits per card: another takes its place, on its own video only, and never that of one already sent', () => {
  let asks = putOn([], req('tape-label', 3));
  asks = putOn(asks, req('led-sign', 5));
  asks = putOn(asks, req('huge-strike', 3, { at: 31.2 }));
  assert.deepStrictEqual(asks.map(askLine), ['Effect: led sign on card 5', 'Effect: huge strike on card 3 at 0:31.2']);
  assert.strictEqual(putOn([req('tape-label', 3, { job: 'other' })], req('led-sign', 3)).length, 2, 'the same card of another video');
  assert.strictEqual(putOn([req('tape-label', 3, { text: 'sent' })], req('led-sign', 3)).length, 2, 'one that was sent stays');
  assert.strictEqual(waitSaid(req('led-sign', 3), req('tape-label', 3)), 'Led sign waits in the chat box for card 3, in place of tape label. Add words if you like, then press Send.');
});

test('the card shows the request until the board has the effect there; then the effect\u2019s own label says so', () => {
  const note = { n: 3, text: noteOf(req('tape-label', 3), card(3, [fx('whip-zoom', 31)])).text, at: 1 }, b = { openNotes: [{ n: 3, text: 'slower here', at: 0 }, note] };
  const was = card(3, [fx('whip-zoom', 31)]), now = card(3, [fx('whip-zoom', 31), fx('tape-label', 32.4)]);
  assert.deepStrictEqual(asksOf(b, was).map(a => [a.id, a.state]), [['tape-label', 'sent']]);
  assert.deepStrictEqual(asksOf(b, card(4)), [], 'on its card only');
  const asks = asksOf(b, now);
  assert.deepStrictEqual(asks.map(a => [a.id, a.state, a.e.at]), [['tape-label', 'placed', 32.4]]);
  assert.deepStrictEqual(tagsOf(now, asks).map(t => [t.tone, t.text]), [['quiet', 'effect What whip-zoom does. at 0:31.0'], ['mine', 'effect tape label at 0:32.4, as you asked']]);
  assert.deepStrictEqual(tagsOf(now).map(t => t.tone), ['quiet', 'quiet'], 'signed since: the note is closed, and the label is like the others');
  // the same effect was on the card already: one more of it is the answer, the old one is not
  const again = { openNotes: [{ n: 3, text: noteOf(req('whip-zoom', 3), was).text }] };
  assert.strictEqual(asksOf(again, was)[0].state, 'sent');
  assert.strictEqual(asksOf(again, card(3, [fx('whip-zoom', 31), fx('whip-zoom', 34)]))[0].state, 'placed');
});

test('another effect came instead: the label names what was used, and an effect asked for by name is never taken for one', () => {
  const b = { openNotes: [{ n: 3, text: noteOf(req('tape-label', 3), card(3)).text }] }, c = card(3, [fx('headline-box', 33)]);
  assert.deepStrictEqual(asksOf(b, c).map(a => a.state), ['instead']);
  assert.strictEqual(tagsOf(c, asksOf(b, c))[0].text, 'effect headline box at 0:33.0, in place of tape label');
  const two = { openNotes: [...b.openNotes, { n: 3, text: noteOf(req('headline-box', 3), card(3)).text }] };
  assert.deepStrictEqual(asksOf(two, c).map(a => [a.id, a.state]), [['tape-label', 'sent'], ['headline-box', 'placed']]);
});

test('a sent request shows from the page until the board on screen has its note, then from the board alone', () => {
  const text = noteOf(req('tape-label', 3), card(3), 'now').text, mine = [req('tape-label', 3, { text })];
  assert.strictEqual(asksOf({ openNotes: [] }, card(3), mine).length, 1, 'sent, the board not read again yet');
  assert.strictEqual(held({ openNotes: [] }, mine[0]), false);
  assert.strictEqual(held({ openNotes: [{ n: 3, text }] }, mine[0]), true);
  assert.strictEqual(asksOf({ openNotes: [{ n: 3, text }] }, card(3), mine).length, 1, 'never twice');
  const long = req('tape-label', 3, { text: text + 'x'.repeat(3000) });
  assert.strictEqual(held({ openNotes: [{ n: 3, text: long.text.slice(0, 2000) }] }, long), true, 'the server keeps the first 2000 characters');
  const hook = read('usePlace.jsx');
  assert.match(hook, /mine = all\.filter\(r => r\.job === job\)/, 'a request stays with its video');
  assert.match(hook, /rs\.filter\(r => !\(r\.text && held\(board, r\)\)\)/);
  assert.match(hook, /const remove = n => setAll\(rs => rs\.filter\(r => r\.text \|\| r\.job !== job \|\| r\.n !== n\)\);/, 'the x takes out only what was not sent');
});

test('a refused one says why, in plain words, and still waits; the others go', async () => {
  const board = { cards: [card(3), card(5)] }, post = m => async b => { if (b.n === 3) throw new Error(m); return {}; }, asks = [req('tape-label', 3), req('led-sign', 5)];
  const r = await sendAsks(asks, { board, words: '', post: post('no card 3') });
  assert.deepStrictEqual([r.sent.map(x => x.n), r.failed.map(x => [x.n, x.text, x.err])], [[5], [[3, undefined, 'The storyboard no longer has this card. Take it out and place it on another one.']]]);
  assert.strictEqual(failSaid(r.failed), 'Not sent: tape label on card 3. The storyboard no longer has this card. Take it out and place it on another one.');
  const why = async (m, drafting) => (await sendAsks(asks.slice(0, 1), { board, words: '', post: post(m), drafting })).failed[0].err;
  assert.strictEqual(await why('there is no storyboard yet: draft first', true), 'A new draft is being made. Send it when the draft is ready.');
  assert.strictEqual(await why('there is no storyboard yet: draft first', false), 'There is no storyboard to put it on. Ask the chat for a draft first.');
  assert.strictEqual(await why('that message is too long.'), 'That message is too long.');
  const bc = read('BoardCard.jsx');
  assert.match(bc, /\{wait && wait\.err \? <p className="hint bad">Not sent\. \{wait\.err\}<\/p> : null\}/, 'on the card');
  assert.match(read('usePlace.jsx'), /if \(r\.failed\.length\) note\(failSaid\(r\.failed\)\);\s+return !r\.failed\.length;/, 'and in the chat, whose words stay in the box');
});

test('the page: a button on every effect opens the cards, the chip and the pill each have an x, and a drag is an extra', () => {
  const dr = read('Drawer.jsx'), bc = read('BoardCard.jsx'), rail = read('ChatRail.jsx'), app = read('App.jsx'), pl = read('PlaceList.jsx');
  assert.match(dr, /onClick=\{\(\) => \(rows\.length \? open\(x\) : ask\(x\.ask\)\)\}>\{rows\.length \? 'Place on card\\u2026' : 'Use'\}/, 'with no storyboard it asks in the chat, as before');
  assert.match(pl, /aria-disabled=\{r\.locked \|\| undefined\} onClick=\{\(\) => \{ if \(!r\.locked\) place\(r\.n\); \}\}/);
  assert.match(pl, /onClick=\{\(\) => ask\(x\.ask\)\}>[^\n]*Let your agent choose the card/);
  assert.match(bc, /className="tag ask x">Requested: \{nameOf\(wait\.id\)\}\{when\(wait\)\}<button type="button" className="btn icon" aria-label=/);
  assert.match(rail, /\{askLine\(r\)\}<\/span><button type="button" className="btn icon sm" aria-label=\{`Take the \$\{nameOf\(r\.id\)\} for card \$\{r\.n\} out of the chat box`\} onClick=\{\(\) => unask\(r\.n\)\}/);
  assert.match(rail, /if \(asks\.length && !\(await sendAsks\(pinned \? '' : t\)\)\) return;/, 'a point waiting too: the words are the point\u2019s');
  // the drag: only an effect, never on a locked card, and a frame gives its moment
  assert.strictEqual(FX_TYPE, FX_TYPE.toLowerCase(), 'a browser lowercases the type');
  assert.match(dr, /draggable=\{rows\.length > 0 && !sheet\}/);
  assert.match(bc, /const takes = e => !locked && \[\.\.\.e\.dataTransfer\.types\]\.includes\(FX_TYPE\);/);
  assert.match(bc, /drop\(e\.dataTransfer\.getData\(FX_TYPE\), c\.n, t === 'card' \? null : t\);/);
  assert.match(app, /const placeOn = \(id, n\) => \{ P\.place\(id, n\);[^\n]*opener\.current = \{ focus: \(\) => showSay\(\) \}; close\(true\); \};/, 'from the list, the chat box takes the focus');
});

test('the cards to choose from: number, time, first words, picture; a locked one says so, and what waits there', () => {
  const b = { ready: true, cards: [card(1, [], { thumb: 'jobs/j/a b.jpg', ready: true }), card(2, [], { pin: { locked: true }, said: 'Sign two,' }), card(3, [], { said: '' })] };
  const rows = cardRows(b, [req('tape-label', 3)]);
  assert.deepStrictEqual(rows.map(r => [r.n, r.when, r.words, r.img, r.locked, r.signed, r.waits]), [
    [1, '0:10.0 to 0:15.0', '\u201cyou use AI for the little things like a\u2026\u201d', '/files/jobs/j/a%20b.jpg', false, true, ''],
    [2, '0:20.0 to 0:25.0', '\u201cSign two,\u201d', '', true, false, ''], [3, '0:30.0 to 0:35.0', 'No words', '', false, false, 'tape label']]);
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
    const r = await sendAsks([req('tape-label', 1, { at: 1.2 }), req('led-sign', 99)], { board: b0, words: 'big', post });
    assert.deepStrictEqual([r.sent.map(x => x.n), r.failed.map(x => x.err)], [[1], ['The storyboard no longer has this card. Take it out and place it on another one.']]);
    const said = (await call('/api/state')).state.chat.map(m => m.text).find(t => /Requested effect/.test(t));
    assert.match(said, /^\[Card 1, 0:00\.0 to 0:0\d\.\d, "[^"]*"\] \(watching at 0:01\.2 of the draft\) Requested effect: tape-label on this card at 0:01\.2\. Place it there, timed to the words\.\nbig$/, 'the agent gets the card, the moment and the words');
    const b1 = await board(); // as a reloaded page reads it: nothing of the page's own
    assert.deepStrictEqual(asksOf(b1, b1.cards[0]).map(a => [a.id, a.state, a.at]), [['tape-label', 'sent', 1.2]]);
    writeFileSync(join(JD, 'word-edits.json'), JSON.stringify({ effects: [{ say: 'friend', effect: 'tape-label', fields: { text: 'FRIEND' } }] })); // what the agent's tool writes
    const b2 = await board(), a2 = asksOf(b2, b2.cards[0]);
    assert.deepStrictEqual(a2.map(a => [a.id, a.state]), [['tape-label', 'placed']], JSON.stringify(b2.cards[0].effects));
    assert.ok(tagsOf(b2.cards[0], a2).some(t => t.tone === 'mine' && t.text === 'effect tape label at 0:01.2, as you asked'));
  } finally { srv.kill('SIGKILL'); await new Promise(ok => setTimeout(ok, 200)); rmSync(JD, { recursive: true, force: true }); rmSync(STATE, { recursive: true, force: true }); }
});
