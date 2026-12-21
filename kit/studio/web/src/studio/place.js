// Putting an effect on a storyboard card of the new Studio page, as plain rules with no React and no DOM, so
// test/studio-place.test.mjs reads them. A placed effect is a request: it waits in the chat box (one per card, with an x),
// goes to the agent as that card's note (POST /api/storyboard/note, the route the note under a card uses), and shows on the
// card as "Requested" until the board has the effect there. Nothing is kept by the page: the server keeps the note with its
// words, so after a reload the request, and what was on the card when it was sent, are read back from the note itself.
// In:  the board (GET /api/storyboard: cards with their effects, openNotes), an effect's id, a card, the moment of a frame
// Out: FX_TYPE, nameOf, askLine, waitSaid, putOn, noteOf, readNote, held, sendAsks, failSaid, asksOf, cardRows
import { ts, fileUrl, list } from './board.js';

export const FX_TYPE = 'application/x-studio-effect'; // what a dragged effect is, so a card takes nothing else
export const nameOf = id => String(id).replace(/[-_]+/g, ' '); // as the Effects drawer writes it; the agent gets the id
const cap = x => x[0].toUpperCase() + x.slice(1);
const at = r => (r.at != null ? ` at ${ts(r.at)}` : '');

// a waiting request in the chat box: its chip, and the name its x says
export const askLine = r => `Effect: ${nameOf(r.id)} on card ${r.n}${at(r)}`;

// what the drawer says after a drop, while it stays open for the next one; was: the request this one took the place of
export const waitSaid = (r, was) => `${cap(nameOf(r.id))} waits in the chat box for card ${r.n}${was ? `, in place of ${nameOf(was.id)}` : ''}. Add words if you like, then press Send.`;

// one request waits per card: another effect on the same card takes the place of the one that waits, never of one sent
export const putOn = (asks, r) => [...asks.filter(x => x.text || x.job !== r.job || x.n !== r.n), r];

// The note a request sends, with the person's words under it. It names what is on the card now: the agent knows what it
// works beside, and the page can tell a new effect from an old one after a reload.
export function noteOf(r, card, words = '') {
  const had = ((card && card.effects) || []).map(e => e.id), w = String(words || '').trim();
  const ask = `Requested effect: ${r.id} on this card${at(r)}. ${r.at != null ? 'Place it there, timed to the words.' : 'Place it where it fits.'}${had.length ? ` On the card now: ${had.join(', ')}.` : ''}`;
  return { n: r.n, text: w ? ask + '\n' + w : ask, ...(r.at != null ? { at: r.at } : {}) };
}
const NOTE = /^Requested effect: (\S+) on this card(?: at (\d+):(\d+(?:\.\d+)?))?\. (?:Place it where it fits|Place it there, timed to the words)\.(?: On the card now: ([^\n]+)\.)?(?:\n|$)/;
export function readNote(text) {
  const m = NOTE.exec(String(text || '')); if (!m) return null;
  return { id: m[1], at: m[2] != null ? +m[2] * 60 + +m[3] : null, had: m[4] ? m[4].split(', ') : [] };
}
// the board has a sent request's note, so the page's own copy of it can go
export const held = (b, r) => ((b && b.openNotes) || []).some(x => +x.n === +r.n && x.text === r.text.slice(0, 2000)); // the server keeps a note's first 2000 characters

// Send every waiting request, one after the other. words go with each one, since each card's note stands on its own. A
// refused one says why and still waits; the others go. post(body) throws what the server said; drafting: a draft runs now
export async function sendAsks(asks, { board, words, post, drafting }) {
  const sent = [], failed = [];
  for (const r of asks) {
    const body = noteOf(r, ((board && board.cards) || []).find(c => +c.n === +r.n), words);
    try { sent.push({ ...r, err: '', text: body.text, answer: await post(body) }); } catch (e) { failed.push({ ...r, err: whyNot(e && e.message, drafting) }); }
  }
  return { sent, failed };
}
function whyNot(m, drafting) {
  m = String(m || 'Studio said no').replace(/[.\s]+$/, '');
  if (/there is no storyboard yet/i.test(m)) return drafting ? 'A new draft is being made. Send it when the draft is ready.' : 'There is no storyboard to put it on. Ask the chat for a draft first.';
  if (/^no card \d+$/i.test(m)) return 'The storyboard no longer has this card. Take it out and place it on another one.';
  return cap(m) + '.';
}
// what the chat says when some were refused: which, and each reason once
export const failSaid = failed => `Not sent: ${list(failed.map(r => `${nameOf(r.id)} on card ${r.n}`))}. ${[...new Set(failed.map(r => r.err))].join(' ')}`;

const less = (xs, ys) => { const left = [...ys]; return xs.filter(x => { const i = left.indexOf(x.id); if (i < 0) return true; left.splice(i, 1); return false; }); };
const near = (es, t) => (t == null ? es[0] : es.reduce((a, e) => (Math.abs(e.at - t) < Math.abs(a.at - t) ? e : a)));
// The requests sent for a card that it is not signed since (openNotes; mine: those sent that the board on screen does not
// have yet), each with what became of it: 'sent', 'placed' (the board has one more of that effect on the card than when it
// was asked for) or 'instead' (another effect came on the card, one nobody asked for by name). e: that effect of the card
// ponytail: an effect changed in place counts as still asked for, until the card is signed; the board does not say more
export function asksOf(b, c, mine = []) {
  const asks = new Map(); // the newest request for an effect stands for the older ones
  for (const x of [...((b && b.openNotes) || []), ...mine.filter(r => !held(b, r))]) { const a = +x.n === +c.n && readNote(x.text); if (a) { asks.delete(a.id); asks.set(a.id, a); } }
  const fx = c.effects || [], used = new Set();
  return [...asks.values()].map(a => {
    const more = less(fx, a.had), own = more.filter(e => e.id === a.id), other = more.filter(e => !asks.has(e.id) && !used.has(e));
    const e = own.length ? near(own, a.at) : other.length ? near(other, a.at) : null; if (e) used.add(e);
    return { ...a, state: own.length ? 'placed' : e ? 'instead' : 'sent', e };
  });
}

// the cards to choose from: number, time, first words and picture, with why one cannot be chosen and what already waits on it
const FIRST = 9;
export function cardRows(b, waiting = []) {
  return ((b && b.ready && b.cards) || []).map(c => {
    const ws = String(c.said || '').split(/\s+/).filter(Boolean), w = waiting.find(r => +r.n === +c.n);
    return { n: c.n, when: `${ts(c.start)} to ${ts(c.end)}`, words: ws.length ? `\u201c${ws.length > FIRST ? ws.slice(0, FIRST).join(' ').replace(/[.,;:!?]+$/, '') + '\u2026' : ws.join(' ')}\u201d` : 'No words', img: fileUrl(c.thumb), signed: !!c.ready,
      locked: !!(c.pin && c.pin.locked), waits: w ? nameOf(w.id) : '' };
  });
}
