// "Looks good, sign all" on the new Studio page (found while making a real ad: checking 28 cards one at a time was slow).
// It signs every card that is not checked yet, as it stands (its current revision), one at a time through the route its own
// checkbox uses, and only on the person's own click on the page. A card they locked, one with text nobody can read, one
// whose text is still being checked, one with a B-roll clip gone, one where a title and the captions say the same words and
// one with a question they wrote under it are skipped and named; so is one the server refuses. The rules are signoff.js.
// Run: node --test test/studio-board-signall.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { signPlan, signAll, planSaid, skipRows, signSaid, holdOf } from '../kit/studio/web/src/studio/signoff.js';
import { noteOf, offNote } from '../kit/studio/web/src/studio/place.js';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), SRC = join(ROOT, 'kit', 'studio', 'web', 'src', 'studio');
const read = f => readFileSync(join(SRC, f), 'utf8');
const card = (n, more = {}) => ({ n, start: n - 1, end: n, said: 'line ' + n, ready: false, readyWhy: 'not checked yet', revision: 'rev-' + n, pin: { locked: false }, ...more });
function board() {
  return {
    ready: true, editorMode: 'ai-first',
    cards: [
      card(1, { ready: true, readyWhy: null }),                       // checked already
      card(2),                                                          // to sign
      card(3, { pin: { locked: true } }),                               // locked by the person
      card(4),                                                          // text nobody can read (signoff.text)
      card(5, { unchecked: { why: 'its text is still being checked' } }),
      card(6, { missing: ['B-roll "office.mp4" is gone'] }),
      card(7, { doubles: [{ start: 6.2, end: 6.8, title: 'GROW', words: 'grow' }] }),
      card(8),                                                          // a note under it, not answered yet
      card(9, { readyWhy: 'changed since you checked it', revision: 'rev-9b' }), // to sign, at its new revision
    ],
    signoff: { total: 9, readyCount: 1, allReady: false, text: [{ n: 4, at: 3.4, what: 'letters on letters', check: 'blob' }] },
    openNotes: [{ n: 8, text: 'make it shorter', at: 1 }],
  };
}

test('the plan: sign the open cards as they are, skip and name every card with something to look at', () => {
  const p = signPlan(board());
  assert.deepStrictEqual(p.sign, [{ n: 2, revision: 'rev-2' }, { n: 9, revision: 'rev-9b' }]);
  assert.deepStrictEqual(p.ready, [1]);
  assert.deepStrictEqual(p.skip, [
    { n: 3, why: 'locked by you' }, { n: 4, why: '0:03.4 letters on letters' }, { n: 5, why: 'its text is still being checked' },
    { n: 6, why: 'a B-roll clip it uses is gone' }, { n: 7, why: 'a title and the captions show the same words' }, { n: 8, why: 'your agent hasn\u2019t answered your note yet' },
  ]);
  assert.strictEqual(planSaid(p), 'Signs 2 cards as they are now: cards 2 and 9. Skips 6.');
  // each card it leaves out is a row: why, and a button to the card
  assert.deepStrictEqual(skipRows(p).filter(x => x.n > 6), [{ n: 7, says: 'Card 7: a title and the captions show the same words.' }, { n: 8, says: 'Card 8: your agent hasn\u2019t answered your note yet.' }]);
  assert.match(read('Storyboard.jsx'), /skipRows\(shown\.plan\)\.map\(s => <li key=\{s\.n\}><span>\{s\.says\}<\/span><button type="button" className="btn sm" onClick=\{\(\) => jump\(s\.n\)\}>Go to card \{s\.n\}<\/button>/);
  // a note the agent has answered holds the card no longer
  const said = { ...board(), openNotes: [{ n: 8, text: 'make it shorter', at: 1, done: true }] };
  assert.strictEqual(holdOf(said, card(8)), null);
  assert.ok(signPlan(said).sign.some(x => x.n === 8));
  // a lock wins over everything else on the card
  assert.strictEqual(holdOf(board(), card(4, { pin: { locked: true } })), 'locked by you');
  // no board, or one not drawn yet: nothing to sign
  assert.deepStrictEqual(signPlan({ ready: false, why: 'draft first' }), { sign: [], skip: [], ready: [] });
  assert.strictEqual(planSaid(signPlan({ ready: true, cards: [card(1, { ready: true })], signoff: {} })), 'Every card is already signed.');
  assert.match(planSaid(signPlan({ ready: true, cards: [card(1, { pin: { locked: true } })], signoff: {} })), /^Nothing to sign: every card left has something to look at first\.$/);
});

test('a card with an effect they asked for, or asked to take off, waits until that is done, whatever the agent answered', () => {
  const fx = { id: 'scribble', at: 7.5 }, ask = noteOf({ id: 'scribble', n: 8, said: 'line 8', had: [] }).text, off = offNote(fx, card(8)), why = 'your scribble request isn\u2019t done yet';
  const on = (notes, effects = [], more = {}) => { const b = board(); b.cards = b.cards.map(c => (c.n === 8 ? { ...c, effects, ...more } : c)); b.openNotes = notes.map(text => ({ n: 8, text, at: 1, done: true })); return b; };
  const of8 = (b, mine) => { const p = signPlan(b, mine); return (p.skip.find(x => x.n === 8) || {}).why || (p.sign.some(x => x.n === 8) && 'signs'); };
  assert.strictEqual(of8(on([off], [fx])), why, 'asked to take off, answered, and still on it');
  assert.strictEqual(of8(on([off])), 'signs', 'and gone');
  assert.strictEqual(of8(on([ask])), why, 'asked for, answered, and not on it');
  assert.strictEqual(of8(on([ask], [fx])), 'signs', 'and on it');
  assert.strictEqual(of8(on([ask], [{ id: 'orbit', at: 7.5 }])), why, 'another effect came in its place: they look first');
  assert.strictEqual(of8(on([]), [{ n: 8, id: 'scribble', text: ask }]), why, 'sent a moment ago, and the board not read again yet');
  // a new draft numbered the cards again: the card that shows the request waits, and so does the one its note is under, since signing that one closes it
  const moved = on([ask]); moved.cards = moved.cards.map(c => (c.n === 8 ? { ...c, said: 'new words' } : c.n === 9 ? { ...c, said: 'line 8' } : c));
  assert.deepStrictEqual(signPlan(moved).skip.filter(x => x.n > 7), [{ n: 8, why }, { n: 9, why }]);
  assert.match(read('Storyboard.jsx'), /plan: signPlan\(b, sent\)/); assert.match(read('Storyboard.jsx'), /B\.signAll\(shown\.board, sent\)/); assert.match(read('Storyboard.jsx'), /<SignOff b=\{b\} B=\{B\} note=\{S\.note\} jump=\{jump\} sent=\{place\.sent\} \/>/);
});

test('signing: one card after the other, each through POST /api/storyboard/ready with its revision, never two at once', async () => {
  const sent = []; let open = 0, most = 0;
  const post = async body => { open++; most = Math.max(most, open); sent.push(body); await new Promise(r => setTimeout(r, 5)); open--; return { ok: true }; };
  const r = await signAll(board(), post);
  assert.deepStrictEqual(sent, [{ n: 2, ready: true, revision: 'rev-2' }, { n: 9, ready: true, revision: 'rev-9b' }], 'no textOk, no locked card, no card with something to fix');
  assert.strictEqual(most, 1, 'one at a time: each writes the job\u2019s storyboard.ready.json');
  assert.deepStrictEqual(r.signed, [2, 9]);
  assert.deepStrictEqual(r.skipped.map(x => x.n), [3, 4, 5, 6, 7, 8]);
});

test('a card the server refuses is named with its reason, and the others still go through', async () => {
  const post = async body => { if (body.n === 2) throw new Error('Show the storyboard with its stills before approval.'); if (body.n === 9) throw new Error('Letters on letters at 0:08. Your agent is asked to fix it.'); return {}; };
  const b = board(); b.cards.push(card(10));
  const r = await signAll(b, post);
  assert.deepStrictEqual(r.signed, [10]);
  assert.deepStrictEqual(r.skipped.filter(x => [2, 9].includes(x.n)), [{ n: 2, why: 'it changed after this page loaded it' }, { n: 9, why: 'letters on letters at 0:08. Your agent is asked to fix it' }]);
  assert.match(signSaid(r), /^Signed card 10\. Not signed: card 2, it changed after this page loaded it; card 3, locked by you; /);
  assert.strictEqual(signSaid({ signed: [], skipped: [] }), 'Signed no card.');
});

test('only the person\u2019s own click on the page signs: no other caller, and a script\u2019s click does nothing', () => {
  const files = readdirSync(SRC).filter(f => /\.(jsx?|mjs)$/.test(f)), calls = files.filter(f => /\bsignAll\b/.test(read(f)));
  // signoff.js defines it, useBoard.jsx wraps it for the page, Storyboard.jsx calls it from the one button
  assert.deepStrictEqual(calls.sort(), ['Storyboard.jsx', 'signoff.js', 'useBoard.jsx'].sort());
  const sb = read('Storyboard.jsx'), go = sb.slice(sb.indexOf('const go = async e =>'), sb.indexOf('const all = '));
  assert.match(go, /if \(!e\.isTrusted \|\| busy/, 'a click a script makes (isTrusted false) signs nothing');
  assert.match(go, /B\.signAll\(shown\.board, sent\)/, 'it signs the board the step shows');
  assert.match(sb, /const shown = step \? \{ board: b, plan: signPlan\(b, sent\) \} : null;/, 'the step is worked out from the board on screen each time it is drawn, so a card locked while it is open drops out');
  assert.match(sb, />Looks good, sign all</);
  // the route is the card's own checkbox's: no other route, no textOk, and nothing in the chat or the agent's tools sends it
  assert.match(read('useBoard.jsx'), /signEach\(board, body => call\('\/api\/storyboard\/ready', body\), mine\)/);
  assert.doesNotMatch(read('signoff.js'), /textOk/);
  for (const f of ['ChatRail.jsx', 'thread.js', 'store.jsx']) assert.doesNotMatch(read(f), /signAll|sign all/i, f);
  assert.doesNotMatch(readFileSync(join(ROOT, 'kit', 'mcp.mjs'), 'utf8'), /sign all/i);
});
