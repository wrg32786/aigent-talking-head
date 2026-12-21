// Putting an effect on a storyboard card of the new Studio page, as plain rules with no React and no DOM, so
// test/studio-place.test.mjs reads them. A placed effect is a request: it waits on its card (one per card, with words of its
// own if the person adds any, and an x) until "Send to your agent" over the chat box sends it as that card's note (POST
// /api/storyboard/note, the route the note under a card uses). The card shows it as "Requested" until the board has the
// effect there. The chat box is for the chat only: nothing typed there goes with an effect. Nothing is kept by the page: the server keeps the note with its
// words, so after a reload the request, and what was on the card when it was sent, are read back from the note itself.
// A request that waits follows its card: a new draft can number the cards again, or drop one, or the person can lock it.
// In:  the board (GET /api/storyboard: cards with their effects, openNotes), an effect's id, a card, the moment of a frame
// Out: FX_TYPE, nameOf, waitSaid, whySaid, putOn, onBoard, goneSaid, noteOf, readNote, shortNote, held, sendAsks, failSaid,
//      asksOf, cardRows
import { ts, fileUrl, list } from './board.js';

export const FX_TYPE = 'application/x-studio-effect'; // what a dragged effect is, so a card takes nothing else
export const nameOf = id => String(id).replace(/[-_]+/g, ' '); // as the Effects drawer writes it; the agent gets the id
const cap = x => x[0].toUpperCase() + x.slice(1);
const at = r => (r.at != null ? ` at ${ts(r.at)}` : '');

// why a waiting one would not go as it stands, or did not go, as its card says it
const STOP = { gone: 'The storyboard no longer has this card. Take it out and place it on another one.', locked: 'This card is locked now. Untick Lock on it, then send again.' };
export const whySaid = r => (r.why === 'other' ? 'This card says something else now. Take the effect out if it is the wrong card.' : r.why === 'locked' ? 'This card is locked now. Untick Lock on it, or take the effect out.' : r.err ? 'Not sent. ' + r.err : '');

// what the page says once one waits; was: the request this one took the place of
export const waitSaid = (r, was) => `${cap(nameOf(r.id))} waits on card ${r.n}${was ? `, in place of ${nameOf(was.id)}` : ''}. Add words for it there if you like, then press Send to your agent, over the chat box.`;

// one request waits per card: another effect on the same card takes the place of the one that waits, never of one sent
export const putOn = (asks, r, b) => [...asks.filter(x => x.text || x.job !== r.job || onBoard(x, b).n !== r.n), r];

// A waiting request on the board as it is now (said, from: the words and the start of its card when it was placed). It stays
// with those words when the cards are numbered again, and its moment moves with them. had: the effects on the card now. why:
// 'gone', 'locked', 'other' (the card says something else, and no one card says the old words), or ''
export function onBoard(r, b) {
  const cs = b && b.ready && b.cards; if (!cs || !cs.length || (b.job && b.job !== r.job)) return r; // no board, or another video's
  const here = cs.find(c => +c.n === +r.n), alike = cs.filter(c => c.said === r.said), same = here && here.said === r.said ? here : alike.length === 1 ? alike[0] : null, c = same || here;
  if (!c) return { ...r, why: 'gone' };
  const why = c.pin && c.pin.locked ? 'locked' : same ? '' : 'other', had = (c.effects || []).map(e => e.id);
  return same ? { ...r, had, n: c.n, from: c.start, at: r.at == null ? null : +(r.at + c.start - r.from).toFixed(2), why } : { ...r, had, at: null, why };
}
// the new draft has no card for these: they wait no more, and the chat keeps the words that were typed for them
export const goneSaid = rs => rs.map(r => `${cap(nameOf(r.id))} waited on card ${r.n}, which the storyboard no longer has, so it was taken out${r.words ? `. Your words for it: \u201c${r.words}\u201d` : ''}. Place it on another card if you still want it.`).join(' ');

// The note a request sends, with its own words under it. It names what is on the card now: the agent knows what it
// works beside, and the page can tell a new effect from an old one after a reload.
export function noteOf(r) {
  const had = r.had || [], w = String(r.words || '').trim();
  const ask = `Requested effect: ${r.id} on this card${at(r)}. ${r.at != null ? 'Place it there, timed to the words.' : 'Place it where it fits.'}${had.length ? ` On the card now: ${had.join(', ')}.` : ''}`;
  return { n: r.n, text: w ? ask + '\n' + w : ask, ...(r.at != null ? { at: r.at } : {}) };
}
const NOTE = /^Requested effect: (\S+) on this card(?: at (\d+):(\d+(?:\.\d+)?))?\. (?:Place it where it fits|Place it there, timed to the words)\.(?: On the card now: ([^\n]+)\.)?(?:\n|$)/;
export function readNote(text) {
  const m = NOTE.exec(String(text || '')); if (!m) return null;
  return { id: m[1], at: m[2] != null ? +m[2] * 60 + +m[3] : null, had: m[4] ? m[4].split(', ') : [] };
}
// a request in the chat's thread, shorter than what the agent got: the effect, the card and the person's own words
const TAG = /^\[Card (\d+), [\s\S]*?"\](?: \(watching at [\d:.]+ of the draft\))? (?=Requested effect: )/;
export function shortNote(text) {
  const m = TAG.exec(text), note = m && text.slice(m[0].length), a = note && readNote(note); if (!a) return text;
  const w = note.indexOf('\n'); return `Effect: ${nameOf(a.id)} on card ${m[1]}${at(a)}` + (w < 0 ? '' : note.slice(w));
}
// the board has a sent request's note, so the page's own copy of it can go
export const held = (b, r) => ((b && b.openNotes) || []).some(x => +x.n === +r.n && x.text === r.text.slice(0, 2000)); // the server keeps a note's first 2000 characters

// Send every waiting request, one after the other. Before each one, now(r) gives it as the page stands: its card and words as
// they are then, or null when it was taken out or its video is no longer the open one, and then it is not sent. A refused one
// says why and still waits; the others go. post(body) throws what the server said; drafting(): a draft runs now; each(r): what
// became of one, as soon as it is known
export async function sendAsks(asks, { post, now = r => r, drafting = () => false, each = () => {} }) {
  const sent = [], failed = []; let answer = null;
  for (const a of asks) {
    const r = now(a); if (!r || (answer && answer.state && answer.state.job !== r.job)) continue; // the last answer names the open video too
    const body = noteOf(r); let x;
    if (STOP[r.why]) x = { ...r, err: STOP[r.why] };
    else try { answer = await post(body); x = { ...r, err: '', text: body.text }; } catch (e) { x = { ...r, err: whyNot(e && e.message, drafting()) }; }
    (x.text ? sent : failed).push(x); each(x);
  }
  return { sent, failed, answer };
}
function whyNot(m, drafting) {
  m = String(m || 'Studio said no').replace(/[.\s]+$/, '');
  if (/there is no storyboard yet/i.test(m)) return drafting ? 'A new draft is being made. Send it when the draft is ready.' : 'There is no storyboard to put it on. Ask the chat for a draft first.';
  if (/^no card \d+$/i.test(m)) return STOP.gone;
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
