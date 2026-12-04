// The storyboard stop (chat-first Studio): every card has a "looks good" box the PERSON checks, and a text box under it
// for a question or an edit. Render refuses (409) until every card is checked after its last change.
//
// Saved beside the job: jobs/<job>/storyboard.ready.json
//   { version: 1, ready: { "<n>": { fp, at, by, message } }, notes: [{ n, text, at }] }
// A card counts as ready only when (1) its fingerprint is the one it had when it was checked (anything on the card
// changed: its line, cut, titles, graphics, B-roll, effects, intro, call to action => it unchecks itself, and a card
// that moved because the cut changed does too), and (2) no note was sent about it after the check (an edit or a
// question is open until the person checks the card again). The agent cannot check a box on its own: `ready` comes from
// the person's click on the page (POST /api/storyboard/ready), or from what they say in the chat, with the id of that
// message (POST /api/storyboard/approve, kit/studio/memory-api.mjs).
// The gate is on with the transcript sign-off (STUDIO_TX_SIGNOFF=1), the chat-first mode.
import { readFileSync, writeFileSync, renameSync, mkdirSync } from 'fs';
import { createHash } from 'crypto';
import { join, dirname } from 'path';

const r2 = x => +(+x).toFixed(2);
export const fileOf = (root, job) => join(root, 'jobs', job, 'storyboard.ready.json');
const empty = () => ({ version: 1, ready: {}, notes: [] });
export function read(root, job) { try { const d = JSON.parse(readFileSync(fileOf(root, job), 'utf8')); return { ...empty(), ...d, ready: d.ready || {}, notes: d.notes || [] }; } catch { return empty(); } }
function save(root, job, d) { const f = fileOf(root, job); mkdirSync(dirname(f), { recursive: true }); const t = f + '.tmp'; writeFileSync(t, JSON.stringify(d, null, 1)); renameSync(t, f); return d; }

// what the person looks at on a card, nothing else (not thumbnails, not wps): a change here changes the card
export function cardFp(c) {
  const pick = {
    n: c.n, start: r2(c.start), end: r2(c.end), said: c.said || '', cutIn: c.cutIn || null,
    titles: (c.titles || []).map(x => [x.text, r2(x.at), x.entrance || null, ...['stack', 'build', 'effect', 'layer', 'shadow', 'contrast'].filter(k => x[k] != null).map(k => `${k} ${x[k]}`)]),
    graphics: (c.graphics || []).map(x => [x.kind, x.text || null, r2(x.at)]),
    broll: (c.broll || []).map(x => [x.name, x.place, r2(x.at), r2(x.seconds)]),
    effects: (c.effects || []).map(x => [x.id, r2(x.at), r2(x.seconds)]),
    extras: (c.extras || []).map(x => [x.kind, x.text || null, r2(x.at), r2(x.seconds)]),
  };
  return createHash('sha1').update(JSON.stringify(pick)).digest('hex').slice(0, 12);
}

// [{ n, ready, why }] for the cards of a storyboard (board.cards)
export function status(root, job, cards) {
  const d = read(root, job);
  return (cards || []).map(c => {
    const r = d.ready[String(c.n)], fp = cardFp(c);
    if (!r) return { n: c.n, ready: false, why: 'not checked yet' };
    if (r.fp !== fp) return { n: c.n, ready: false, why: 'changed since you checked it' };
    const open = d.notes.filter(x => +x.n === +c.n && x.at > r.at);
    if (open.length) return { n: c.n, ready: false, why: 'you wrote under it after checking it' };
    return { n: c.n, ready: true, why: null, at: r.at };
  });
}
// the open notes (a question or an edit the person sent under a card that nothing has checked since)
export function openNotes(root, job) { const d = read(root, job); return d.notes.filter(x => { const r = d.ready[String(x.n)]; return !r || x.at > r.at; }); }

// the person checks (or unchecks) one card. The caller passes the current card so the fingerprint is the one on screen.
export function setReady(root, job, card, on, now = Date.now(), how = {}) {
  if (!card) throw Object.assign(new Error('no such card'), { code: 404 });
  const d = read(root, job);
  if (on) d.ready[String(card.n)] = { fp: cardFp(card), at: now, ...how }; else delete d.ready[String(card.n)];
  return save(root, job, d);
}
export function addNote(root, job, card, text, now = Date.now()) {
  if (!card) throw Object.assign(new Error('no such card'), { code: 404 });
  const t = String(text || '').trim(); if (!t) throw Object.assign(new Error('write something under the card'), { code: 400 });
  const d = read(root, job); d.notes.push({ n: card.n, text: t.slice(0, 2000), at: now }); if (d.notes.length > 200) d.notes.shift();
  // a note makes the card open from now on: if it was checked a moment ago, the note is newer, so it is open (status())
  return save(root, job, d);
}

export const gateOn = () => /^(1|on|true|yes)$/i.test(String(process.env.STUDIO_TX_SIGNOFF || ''));
// summary used by render's 409, get_task_log, get_storyboard and the page header
export function summary(root, job, cards) {
  const st = status(root, job, cards), open = st.filter(x => !x.ready);
  return { total: st.length, readyCount: st.length - open.length, allReady: st.length > 0 && !open.length, open: open.map(x => ({ n: x.n, why: x.why })), cards: st };
}
export function gateMessage(sum) {
  if (!sum || sum.allReady) return null;
  const list = sum.open.map(x => `card ${x.n} (${x.why})`);
  return `Waiting for the storyboard: ${sum.readyCount} of ${sum.total} cards are checked. Still open: ${list.slice(0, 12).join(', ')}${list.length > 12 ? `, and ${list.length - 12} more` : ''}. The person checks "looks good" under each card on the Storyboard tab, or says so in the chat (then approve_storyboard with that message; you cannot decide it for them). A card they change or write under unchecks. Walk them through the open cards, answer what they write under a card, change only that card, then wait.`;
}
