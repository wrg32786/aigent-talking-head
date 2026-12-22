// Putting an effect on a storyboard card of the new Studio page, as plain rules with no React and no DOM, so
// test/studio-place.test.mjs reads them. A placed effect is a request: it waits on its card (one per card, with words of its
// own if the person adds any, and an x) until "Send to your agent" over the chat box sends it as that card's note (POST
// /api/storyboard/note, the route the note under a card uses). The card shows it as "Requested" until the board has the
// effect there. The chat box is for the chat only: nothing typed there goes with an effect. Nothing is kept by the page: the server keeps the note with its
// words, so after a reload the request, and what was on the card when it was sent, are read back from the note itself.
// A request that waits follows its card: a new draft can number the cards again, or drop one, or the person can lock it.
// In:  the board (GET /api/storyboard: cards with their effects, openNotes), an effect's id, a card, the moment of a frame
// Out: FX_TYPE, nameOf, waitSaid, whySaid, putOn, onBoard, standing, goneSaid, noteOf, readNote, offNote, readOff, shortNote, held,
//      answered, sendAsks, failSaid, asksOf, cardRows
import { ts, fileUrl, list } from './board.js';

export const FX_TYPE = 'application/x-studio-effect'; // what a dragged effect is, so a card takes nothing else
export const nameOf = id => String(id).replace(/[-_]+/g, ' '); // as the Effects drawer writes it; the agent gets the id
const cap = x => x[0].toUpperCase() + x.slice(1);
const at = r => (r.at != null ? ` at ${ts(r.at)}` : '');

// why a waiting one would not go as it stands, or did not go, as its card says it
const STOP = { gone: 'The storyboard no longer has this card. Take it out and place it on another one.', locked: 'This card is locked now. Untick Lock on it, then send again.' };
const NOW = { other: 'This card says something else now. Take the effect out if it is the wrong card.', locked: 'This card is locked now. Untick Lock on it, or take the effect out.' };
export const whySaid = r => [r.err && 'Not sent. ' + r.err, NOW[r.why]].filter(Boolean).join(' ');

// what the page says once one waits; was: the request this one took the place of
export const waitSaid = (r, was) => `${cap(nameOf(r.id))} waits on card ${r.n}${was ? `, in place of ${nameOf(was.id)}` : ''}. Add words for it there if you like, then press Send to your agent, over the chat box.`;

// one request waits per card: another effect on the same card takes the place of the one that waits and keeps the words typed
// for it; one that was sent, or is on its way (going), stays
export function putOn(asks, r, b) {
  const there = x => !x.text && !x.going && x.job === r.job && onBoard(x, b).n === r.n, was = asks.find(there);
  return [...asks.filter(x => !there(x)), { ...r, words: r.words || (was && was.words) || '' }];
}

// A waiting request on the board as it is now (said, from: the words and the start of its card when it was placed). It stays
// with those words when the cards are numbered again, and its moment moves with them. had, line: the effects on the card and what it says now. why:
// 'gone', 'locked', 'other' (the card says something else, and no one card says the old words: lost), or ''. err: what the
// server said, for as long as the board is the one it said it of (sig)
export function onBoard(r, b) {
  const cs = b && b.ready && b.cards; if (!cs || !cs.length || (b.job && b.job !== r.job)) return r; // no board, or another video's
  const here = cs.find(c => +c.n === +r.n), alike = cs.filter(c => c.said === r.said), same = here && here.said === r.said ? here : alike.length === 1 ? alike[0] : null, c = same || here;
  if (r.err && r.sig !== b.signature) r = { ...r, err: '' };
  if (!c) return { ...r, why: 'gone', lost: true };
  const why = c.pin && c.pin.locked ? 'locked' : same ? '' : 'other', had = (c.effects || []).map(e => e.id);
  return same ? { ...r, had, line: c.said, n: c.n, from: c.start, at: r.at == null ? null : +(r.at + c.start - r.from).toFixed(2), why, lost: false } : { ...r, had, line: c.said, at: null, why, lost: true };
}
// all that wait, on the board as it is: one whose own line is gone never shares a card with another request, it is gone too
export function standing(asks, b) {
  const all = asks.map(r => onBoard(r, b));
  return all.map(r => (r.lost && all.some(x => x !== r && !x.going && x.n === r.n) ? { ...r, why: 'gone' } : r));
}
// the new draft has no card for these: they wait no more, and the chat keeps the words that were typed for them
export const goneSaid = rs => rs.map(r => `${cap(nameOf(r.id))} waited on card ${r.n}, whose line is no longer on the storyboard, so it was taken out${r.words ? `. Your words for it: \u201c${r.words}\u201d` : ''}. Place it on another card if you still want it.`).join(' ');

// The note a request sends, with its own words under it. It names the card's line and what is on the card now: the agent knows
// what it works beside, and after a reload the page finds the card again and can tell a new effect from an old one.
const lineOf = s => String(s || '').replace(/[\u201c\u201d]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60).trim();
export function noteOf(r) {
  const had = r.had || [], w = String(r.words || '').trim(), line = lineOf(r.line ?? r.said);
  const ask = `Requested effect: ${r.id} on this card${line ? ` (\u201c${line}\u201d)` : ''}${at(r)}. ${r.at != null ? 'Place it there, timed to the words.' : 'Place it where it fits.'}${had.length ? ` On the card now: ${had.join(', ')}.` : ''}`;
  return { n: r.n, text: w ? ask + '\n' + w : ask, ...(r.at != null ? { at: r.at } : {}) };
}
const NOTE = /^Requested effect: (\S+) on this card(?: \(\u201c([^\u201d]*)\u201d\))?(?: at (\d+):(\d+(?:\.\d+)?))?\. (?:Place it where it fits|Place it there, timed to the words)\.(?: On the card now: ([^\n]+)\.)?(?:\n|$)/;
export function readNote(text) {
  const m = NOTE.exec(String(text || '')); if (!m) return null;
  return { id: m[1], line: m[2] || '', at: m[3] != null ? +m[3] * 60 + +m[4] : null, had: m[5] ? m[5].split(', ') : [] };
}
// The x on an effect of a card, or on a request the agent has: it asks at once, as that card's note, to have it off (x: the
// effect, with its moment once the board has it)
// shortcut: a card with the same effect twice shows the one that is left as asked for too, until the card is signed; the board gives effects no id of their own
export const offNote = (x, c) => `Take off effect: ${x.id} on this card${lineOf(c.said) ? ` (\u201c${lineOf(c.said)}\u201d)` : ''}${at(x)}. Leave the rest of the card as it is.`;
const OFF = /^Take off effect: (\S+) on this card(?: \(\u201c([^\u201d]*)\u201d\))?(?: at (\d+):(\d+(?:\.\d+)?))?\. Leave the rest of the card as it is\.$/;
export function readOff(text) { const m = OFF.exec(String(text || '')); return m && { id: m[1], line: m[2] || '', at: m[3] != null ? +m[3] * 60 + +m[4] : null }; }
// a request in the chat's thread, shorter than what the agent got: the effect, the card and the person's own words
const TAG = /^\[Card (\d+), [\s\S]*?"\](?: \(watching at [\d:.]+ of the draft\))? (?=Requested effect: |Take off effect: )/;
export function shortNote(text) {
  const m = TAG.exec(text), note = m && text.slice(m[0].length), a = note && readNote(note), o = note && readOff(note);
  if (o) return `Take ${nameOf(o.id)} off card ${m[1]}`;
  if (!a) return text;
  const w = note.indexOf('\n'); return `Effect: ${nameOf(a.id)} on card ${m[1]}${at(a)}` + (w < 0 ? '' : note.slice(w));
}
// the board has a sent request's note, so the page's own copy of it can go
export const held = (b, r) => ((b && b.openNotes) || []).some(x => +x.n === +r.n && x.text === r.text.slice(0, 2000)); // the server keeps a note's first 2000 characters

// The board with each note under a card marked done once the agent has answered it. The server keeps a note open until its card
// is signed again, and the chat message it went as says when it was answered: the one of that card that ends with its words (all
// of them, when it was sent twice). One the thread does not have is not answered. flags: the same board comes back while none changed
const ANSWERS = (x, m) => m.role === 'user' && m.to === 'agent' && String(m.text).startsWith(`[Card ${x.n}, `) && (String(m.text).endsWith(' ' + x.text) || (x.text.length >= 2000 && m.text.includes(' ' + x.text)));
export const answered = (b, chat) => ((b && b.openNotes) || []).map(x => { const ms = (chat || []).filter(m => ANSWERS(x, m)); return ms.length > 0 && ms.every(m => m.status === 'answered'); });

// Send every waiting request, one after the other. Before each one, now(r) gives it as the page stands: its card and words as
// they are then, or null when it was taken out or its video is no longer the open one, and then it is not sent. A refused one
// says why and still waits; the others go. post(body) throws what the server said; drafting(): a draft runs now; start(r): this
// one is on its way; each(r): what became of it, as soon as it is known
export async function sendAsks(asks, { post, now = r => r, drafting = () => false, start = () => {}, each = () => {} }) {
  const sent = [], failed = []; let answer = null;
  for (const a of asks) {
    const r = now(a); if (!r || (answer && answer.state && answer.state.job !== r.job)) continue; // the last answer names the open video too
    const body = noteOf(r); let x;
    if (STOP[r.why]) x = { ...r, err: STOP[r.why] };
    else try { start(r); answer = await post(body); x = { ...r, err: '', text: body.text }; } catch (e) { x = { ...r, err: whyNot(e && e.message, drafting()) }; }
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
// what the chat says when some were refused: a line for each reason, with the effects it stopped
export const failSaid = failed => [...new Set(failed.map(r => r.err))].map(e => `Not sent: ${list(failed.filter(r => r.err === e).map(r => `${nameOf(r.id)} on card ${r.n}`))}. ${e}`).join('\n');

const less = (xs, ys) => { const left = [...ys]; return xs.filter(x => { const i = left.indexOf(x.id); if (i < 0) return true; left.splice(i, 1); return false; }); };
const near = (es, t) => (t == null ? es[0] : es.reduce((a, e) => (Math.abs(e.at - t) < Math.abs(a.at - t) ? e : a)));
// The requests sent for a card that it is not signed since (openNotes; mine: those sent that the board on screen does not
// have yet), each with what became of it: 'sent', 'placed' (the board has one more of that effect on the card than when it
// was asked for) or 'instead' (another effect came on the card, one nobody asked for by name); or 'off', one they asked to have
// off the card, until it is gone and the agent has answered. e: that effect of the card; under: the card its note is under. A
// request that never came on the board goes once the agent has answered it and a later note there about that effect: one that
// names it, or says "the effect" with no other asked for in between and none named ("remove the effect we added")
// A new draft can number the cards again: a request is on the card that says its line, when just one other than its own does
// ponytail: an effect changed in place counts as still asked for, until the card is signed; the board does not say more
export function asksOf(b, c, mine = []) {
  const asks = new Map(), cs = (b && b.cards) || []; // the newest request for an effect stands for the older ones
  const now = (n, line) => { const says = x => line && lineOf(x.said) === line, own = cs.find(x => +x.n === +n), alike = cs.filter(says); return own && says(own) ? +n : alike.length === 1 ? +alike[0].n : +n; };
  const notes = [...((b && b.openNotes) || []), ...mine.filter(r => !held(b, r))], reqs = notes.map(x => readOff(x.text) || readNote(x.text));
  const names = (id, t) => t.includes(id) || t.includes(nameOf(id)), there = (i, k) => k > i && +notes[k].n === +notes[i].n;
  const about = (i, k) => { const id = reqs[i].id, t = notes[k].text.toLowerCase(); return reqs[k] ? reqs[k].id === id : names(id, t) || (/\beffect\b/.test(t) && !reqs.some((r, j) => r && r.id !== id && ((there(i, j) && j < k) || names(r.id, t)))); };
  const since = i => notes.some((y, k) => there(i, k) && y.done && about(i, k));
  notes.forEach((x, i) => { const a = reqs[i]; if (a && now(x.n, a.line) === +c.n) { asks.delete(a.id); asks.set(a.id, { ...a, under: x.n, off: !!readOff(x.text), done: !!x.done, over: !!x.done && since(i) }); } });
  const fx = c.effects || [], used = new Set();
  return [...asks.values()].map(({ off, done, over, ...a }) => {
    if (off) { const its = fx.filter(e => e.id === a.id), e = its.length ? near(its, a.at) : null; return (e || !done) && { ...a, state: 'off', e }; }
    const more = less(fx, a.had), own = more.filter(e => e.id === a.id), other = more.filter(e => !asks.has(e.id) && !used.has(e));
    const e = own.length ? near(own, a.at) : other.length ? near(other, a.at) : null; if (e) used.add(e);
    return (e || !over) && { ...a, state: own.length ? 'placed' : e ? 'instead' : 'sent', e };
  }).filter(Boolean);
}

// the cards to choose from: number, time, first words and picture, with why one cannot be chosen and what already waits on it
const FIRST = 9;
export function cardRows(b, waiting = []) {
  return ((b && b.ready && b.cards) || []).map(c => {
    const ws = String(c.said || '').split(/\s+/).filter(Boolean), w = waiting.find(r => +r.n === +c.n && !r.going);
    return { n: c.n, when: `${ts(c.start)} to ${ts(c.end)}`, words: ws.length ? `\u201c${ws.length > FIRST ? ws.slice(0, FIRST).join(' ').replace(/[.,;:!?]+$/, '') + '\u2026' : ws.join(' ')}\u201d` : 'No words', img: fileUrl(c.thumb), signed: !!c.ready,
      locked: !!(c.pin && c.pin.locked), waits: w ? nameOf(w.id) : '', typed: !!(w && w.words) };
  });
}
