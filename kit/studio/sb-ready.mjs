// The storyboard stop (chat-first Studio): every card has a "looks good" box the PERSON checks, and a text box under it
// for a question or an edit. Render refuses (409) until every card is checked after its last change.
//
// Saved beside the job: jobs/<job>/storyboard.ready.json
//   { version: 1, ready: { "<n>": { fp, at, by, message } }, notes: [{ n, text, at }], textOk: { "<problem>": { at, by, message } } }
// A card with text nobody can read (board.cards problems, from kit/text-check.cjs and kit/blob-check.cjs) is never ready, whoever checked it. The agent fixes it
// first. Only the person can say it is fine as it is (textOk). Words on words and words in the wrong order stop in every mode (stops); in the ai-first mode
// the other findings are advice: they stand on the card, and the sign-off names them (checksSay).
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

import { gated } from './editor-mode.mjs';
const r2 = x => +(+x).toFixed(2);
export const fileOf = (root, job) => join(root, 'jobs', job, 'storyboard.ready.json');
const empty = () => ({ version: 1, ready: {}, notes: [] });
export function read(root, job) { try { const d = JSON.parse(readFileSync(fileOf(root, job), 'utf8')); return { ...empty(), ...d, ready: d.ready || {}, notes: d.notes || [] }; } catch { return empty(); } }
function save(root, job, d) { const f = fileOf(root, job); mkdirSync(dirname(f), { recursive: true }); const t = f + '.tmp'; writeFileSync(t, JSON.stringify(d, null, 1)); renameSync(t, f); return d; }

// what the person looks at on a card, nothing else (not thumbnails, not wps): a change here changes the card.
// A sign-off says "this card's own content is right". What the card prints from its beat (plan, skill, source, why,
// sense, a placement with no matching draft event) and what plays in its seconds (own, kit/studio/storyboard.mjs) reopen it. The look and
// sound of the whole video (draft style, the music bed, its file, volume or beat sync; pace only through the cut it changes) and times or
// lists that show nothing (the plan's time, the board revision, the draft's finish time, the plan's look and skill lists, the references)
// reopen no card: a plan resubmit that changes 2 cards reopens those 2, not all 19.
// How much of a title behind the head the sampled stills show hidden (headOverlap, sampledAt, occlusion) is a measurement, taken again whenever
// the stills are rebuilt: it reopens no card. A title the head hides is still flagged on its card (problems) and still blocks.
// Known limits: a one-word caption the renderer holds up to 0.25 s past its end into the next card does not reopen that card. A file replaced by
// another with the same name and byte size is not seen. A sign-off carried over from the old formula (oldFp) carries with it a change that
// formula could not see, such as a motion scene's times. With a pad, a cut piece's from and to are labels for the fingerprint, not the frames shown.
const hashOf = o => createHash('sha1').update(JSON.stringify(o)).digest('hex').slice(0, 12);
const MEASURED = ['headOverlap', 'sampledAt', 'occlusion', 'occlusionNote'];
const unmeasured = events => Array.isArray(events) ? events.map(e => e && typeof e === 'object' ? Object.fromEntries(Object.entries(e).filter(([k]) => !MEASURED.includes(k))) : e) : events;
const shown = c => ({
  n: c.n, start: r2(c.start), end: r2(c.end), said: c.said || '', cutIn: c.cutIn || null,
  titles: (c.titles || []).map(x => [x.text, r2(x.at), x.entrance || null, ...['stack', 'build', 'effect', 'layer', 'shadow', 'contrast'].filter(k => x[k] != null).map(k => `${k} ${x[k]}`)]),
  graphics: (c.graphics || []).map(x => [x.kind, x.text || null, r2(x.at)]),
  broll: (c.broll || []).map(x => [x.name, x.place, r2(x.at), r2(x.seconds)]),
  effects: (c.effects || []).map(x => [x.id, r2(x.at), r2(x.seconds)]),
  extras: (c.extras || []).map(x => [x.kind, x.text || null, r2(x.at), r2(x.seconds)]),
});
const fpOf = (c, events) => hashOf({ ...(gated() ? {} : { plain: c.plain || null, choices: c.choices || [], placements: c.placements || [], credit: [c.skill ?? null, c.source ?? null, c.why ?? null],
  sense: c.sense || null, unmatched: c.unmatchedPlacements || [], own: c.own || null, events, captions: c.captions, cuts: c.cuts }), ...shown(c) });
export const cardFp = c => fpOf(c, unmeasured(c.events));
// the fingerprint before 12-15, with the stills' measurements in it: a sign-off stored with it stays signed while the card and those stills are as
// they were, and is stored again with cardFp
const measuredFp = c => fpOf(c, c.events);
// the fingerprint before PR 192, with the board-wide revision: a sign-off stored with it stays signed while the card is as it was then, and is
// stored again with cardFp, so the pull that ends the 19 reopened cards does not reopen them once more
const oldFp = c => hashOf({ revision: c.revision, events: c.events, captions: c.captions, cuts: c.cuts, ...shown(c) });

// what stops a sign-off and a render. An ad draft went out to be signed with six words lying on others and one line in the wrong order: the checks had
// found all seven, and outside the gated mode nothing read them
export const UNREADABLE = ['letters on letters', 'text on text', 'word order'];
const inFront = p => p.check === 'head' && /lies on the head, in front of it/.test(p.what); // a word drawn over the hat or the face (kit/head-front.cjs); one partly behind the head is a look
const stops = text => text.filter(p => gated() || UNREADABLE.includes(p.check) || inFront(p));
const idOf = p => [p.check, ...(p.words || [])].join(' ').toLowerCase();
// what nobody can read on a card, without what the person said is fine as it is
const unreadable = (d, c) => (c.problems || []).filter(p => (p.check === 'book' || !(d.textOk || {})[idOf(p)]) && !waiverOf(d, p));
// a drift from the plan the person chose on purpose ("keep it", "small letters for now", "drop it", lap4a): that one flag is waived with their message and
// why, written down, shown on its card, and blocks neither the sign-off nor the render. Kept by what drifted on which words, so a later draft keeps it.
// Book findings also require the person to name the individual rule and location.
export const WAIVE = ['plan','book'];
const waiveId = p => [p.check, p.drift, ...(p.words || [])].join(' ').toLowerCase(), err = (m, code) => Object.assign(new Error(m), { code });
export const waiverOf = (d, p) => (WAIVE.includes(p.check) && (d.waived || {})[waiveId(p)]) || null;
export const marked = (d, problems) => (problems || []).map(p => (waiverOf(d, p) ? { ...p, waived: waiverOf(d, p) } : p));
// how: { drift, why, message, said, by }. Returns the waiver
export function waive(root, job, card, how = {}, now = Date.now()) {
  const p = (card.problems || []).find(x => (x.drift || x.check) === how.drift || (!how.drift && WAIVE.includes(x.check))), why = String(how.why || '').trim();
  if (!p) throw err(`card ${card.n} has no "${how.drift || 'plan'}" flag now`, 404);
  if (!WAIVE.includes(p.check)) throw err(`card ${card.n}: ${p.what}. That is text nobody can read: it is fixed, not waived`, 409);
  if (p.check === 'book' && (!how.message || String(how.said).trim().replace(/[.!]$/,'').toLowerCase() !== ('waive '+p.drift).toLowerCase()))
    throw err('This rule needs an explicit person waiver. Ask them to write "waive '+p.drift+'" if they choose to keep this finding.',409);
  if (!why) throw err('why: what they chose, in plain words', 400);
  const d = read(root, job), w = { n: card.n, drift: p.drift, what: p.what, why: why.slice(0, 300), at: now, by: how.by || 'chat', ...(how.message ? { message: how.message, said: p.check === 'book' ? String(how.said) : String(how.said || '').slice(0, 200) } : {}) };
  d.waived = { ...(d.waived || {}), [waiveId(p)]: w }; save(root, job, d); return w;
}
// the person looked at it and wants it like that
export function textOk(root, job, cards, how = {}, now = Date.now()) { const d = read(root, job); d.textOk = d.textOk || {}; for (const c of cards) for (const p of c.problems || []) d.textOk[idOf(p)] = { at: now, ...how }; return save(root, job, d); }
const clock = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

// [{ n, ready, why }] for the cards of a storyboard (board.cards). text: what nobody can read on it
export function status(root, job, cards) {
  const d = read(root, job); let carried = false;
  const st = (cards || []).map(c => {
    const r = d.ready[String(c.n)], fp = cardFp(c), text = stops(unreadable(d, c));
    if (text.length) return { n: c.n, ready: false, why: text.map(p => `${clock(p.at)} ${p.what}`).join('; '), text };
    // nothing is ready while the text check runs. Where it cannot run, the card says so and the person's own look decides
    if (gateOn() && c.unchecked && !(r && c.unchecked.failed)) return { n: c.n, ready: false, why: c.unchecked.why };
    if (!r) return { n: c.n, ready: false, why: 'not checked yet' };
    if (r.fp !== fp && !gated() && (r.fp === oldFp(c) || r.fp === measuredFp(c))) { r.fp = fp; carried = true; }
    if (r.fp !== fp) return { n: c.n, ready: false, why: 'changed since you checked it' };
    const open = d.notes.filter(x => +x.n === +c.n && x.at > r.at);
    if (open.length) return { n: c.n, ready: false, why: 'you wrote under it after checking it' };
    return { n: c.n, ready: true, why: null, at: r.at };
  });
  if (carried) save(root, job, d);
  return st;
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
// A render writes files the board is read from: the B-roll lane into cut.json, snapped to a cut on a word; a click on a word placed again; the
// arc a title travels, measured on the base. That is not the person's change, so it takes back no sign-off of the board the render was made
// from. renderStarted notes the signed cards and the person's edits (the edit files and the plan); renderEnded signs those cards again with what
// the render left, unless an edit changed while it ran. A note written meanwhile stays open (status). A pick made in the session while it ran
// (a B-roll or effect pick in the chat) reaches the board through the lane and ahead files, which only the session writes while a render runs
// (laneNow waits for it): written before the end, they count as an edit; after it, they reopen the cards they touch (later reads the board
// without writing them).
const EDITS = ['word-edits.json', 'card-edits.json', 'spoken-fx.json', 'motion.json', 'cleanup.json', 'build/storyboard/lane.json', 'build/storyboard/ahead.json'];
const editsOf = (root, job) => { const f = n => { try { return readFileSync(join(root, 'jobs', job, n), 'utf8'); } catch { return null; } }, notes = f('notes.json');
  let plan = null; try { plan = JSON.parse(notes).plan ?? null; } catch {} return hashOf([...EDITS.map(f), plan]); };
export function renderStarted(root, job, cards) {
  return { edits: editsOf(root, job), signed: Object.fromEntries(status(root, job, cards).filter(x => x.ready).map(x => [x.n, x.at])) };
}
// the cards of the board as the render left it; returns the numbers of those it signed again
export function renderEnded(root, job, cards, was) {
  if (!was || editsOf(root, job) !== was.edits) return [];
  const d = read(root, job), again = [];
  for (const c of cards || []) { const r = d.ready[String(c.n)], fp = cardFp(c); if (r && r.at === was.signed[c.n] && r.fp !== fp) { r.fp = fp; again.push(c.n); } }
  if (again.length) save(root, job, d);
  return again;
}
// the runTask end hook of a render made from board b (the one the gate checked); later() reads the board the render left, or nothing, without
// writing the session's lane and effects into it first
export function keepSigned(root, job, b, later) {
  const was = b && b.ready && job ? renderStarted(root, job, b.cards) : null;
  return () => { if (!was) return; const n = later(); if (n && n.ready) renderEnded(root, job, n.cards, was); };
}
export function addNote(root, job, card, text, now = Date.now()) {
  if (!card) throw Object.assign(new Error('no such card'), { code: 404 });
  const t = String(text || '').trim(); if (!t) throw Object.assign(new Error('write something under the card'), { code: 400 });
  const d = read(root, job); d.notes.push({ n: card.n, text: t.slice(0, 2000), at: now }); if (d.notes.length > 200) d.notes.shift();
  // a note makes the card open from now on: if it was checked a moment ago, the note is newer, so it is open (status())
  return save(root, job, d);
}

// what a reference asks for and the person may decline: how often the reel's word clusters come, titles that move as the reel's do (check motion). Their
// sign-off of the board is their answer (lap3g: "looks good, render it" was refused until the clusters stood on a second line). Text nobody can read and a
// drift from the plan they did not choose are never theirs to wave through: those are fixed (one they chose is waived, above)
export const SOFT = ['motion'], soft = p => SOFT.includes(p && p.check), hard = text => (text || []).filter(p => !soft(p));
export const gateOn = () => !gated() || /^(1|on|true|yes)$/i.test(String(process.env.STUDIO_TX_SIGNOFF || ''));
// summary used by render's 409, get_task_log, get_storyboard and the page header
export function summary(root, job, cards) {
  const st = status(root, job, cards), open = st.filter(x => !x.ready);
  return { total: st.length, readyCount: st.length - open.length, allReady: st.length > 0 && !open.length, open: open.map(x => ({ n: x.n, why: x.why })), cards: st, text: st.flatMap(x => (x.text || []).map(p => ({ n: x.n, ...p }))) };
}
// the one thing that comes before showing a storyboard
// a cutaway that shows somebody's video, or titles that all stand still, is no text nobody can read: the agent passes these words on
const KIND = { blob: 'letters that ran together', name: 'a name that is not written the way they write it', stack: 'lines of a title that do not hold together', still: 'a cutaway with something in it that does not belong there', motion: 'titles that stand still', unplanned: 'a title that is not in the plan they said yes to', brush: 'a brush word that covers what it lies on', head: 'a word that lies on the head, or is hidden behind it', plan: 'something drawn another way than the plan they said yes to' };
export const textMessage = sum => `The storyboard is not ready: ${sum.text.length === 1 ? 'one place has' : `${sum.text.length} places have`} ${sum.text.every(p => p.check === sum.text[0].check) && KIND[sum.text[0].check] || (sum.text.some(p => ['still', 'motion', 'unplanned', 'plan'].includes(p.check)) ? 'something to fix first' : 'text nobody can read')}. ${sum.text.slice(0, 8).map(p => `Card ${p.n}, ${clock(p.at)}: ${p.what}`).join('. ')}${sum.text.length > 8 ? `. And ${sum.text.length - 8} more` : ''}. Tell them in plain words what is still off and how you would fix it (each "fix" says how), and fix it all in your next draft when they say go: one draft for each go. Nothing renders until it is fixed${sum.text.some(p => WAIVE.includes(p.check)) ? ', or, for a drift from the plan they chose on purpose ("keep it", "small letters for now"), waived: waive_flag with their message and why' : ''}.`;
// what the checks found on these cards, for the person who signs them off without Studio in front of them (kit/studio/inbox-approve.mjs)
export function checksSay(cards, most = 6) {
  const l = (cards || []).flatMap(c => (c.problems || []).filter(p => !p.waived));
  return l.length ? `Studio's checks found ${l.length === 1 ? 'one thing' : `${l.length} things`} to look at. ${l.slice(0, most).map(p => `${clock(p.at)}: ${p.what}`).join('. ')}${l.length > most ? `. And ${l.length - most} more` : ''}.` : 'Studio\'s checks found nothing wrong.';
}
// why: what the board itself says when it is not ready (prepareBoard: homework, a draft behind the edits), said first; the approval line stays
export function gateMessage(sum, why = null) {
  if ((!sum || !sum.total) && gated()) return null;
  if (!sum || !sum.total) return why ? `The storyboard is not ready: ${String(why).trim().replace(/([^.!?])$/, '$1.')} Then have the person approve it before rendering.` : 'Make a storyboard and have the person approve it before rendering.';
  if (sum.allReady) return null;
  if ((sum.text || []).length) return textMessage(sum);
  const list = sum.open.map(x => `card ${x.n} (${x.why})`);
  return `Waiting for the storyboard: ${sum.readyCount} of ${sum.total} cards are checked. Still open: ${list.slice(0, 12).join(', ')}${list.length > 12 ? `, and ${list.length - 12} more` : ''}. The person checks "looks good" under each card on the Storyboard tab, or says so in the chat (then approve_storyboard with that message; you cannot decide it for them). A card they change or write under unchecks. Walk them through the open cards, answer what they write under a card, change only that card, then wait.`;
}
