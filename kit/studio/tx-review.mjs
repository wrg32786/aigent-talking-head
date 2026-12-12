// Transcript review (chat-first Studio): the connected agent reads Studio's transcript of a take, corrects the words
// Whisper got wrong, shows the person, and the person signs it off before any draft, caption or effect uses it.
//
// Saved beside the transcript cache: <media>/<key>.tx.review.json
//   { version: 1, base: <sig of the Whisper words it corrects>, status: 'pending' | 'approved',
//     words: [[start, end, word]], changes: [{ start, end, from, to, why, by, at }],
//     editedBy, editedAt, approvedBy, approvedAt, approvedMessage }
// The Whisper read (<key>.tx.json) is never changed: the review is laid over it (overlay) while its base still
// matches; a new read of the take (other words) leaves the review stale and the take is pending again.
// With the sign-off gate on (STUDIO_TX_SIGNOFF=1) a draft or render refuses a take whose transcript is not approved.
import { readFileSync, writeFileSync, existsSync, renameSync } from 'fs';
import { createHash } from 'crypto';

import { gated } from './editor-mode.mjs';
export const gateOn = () => gated() && /^(1|on|true|yes)$/i.test(String(process.env.STUDIO_TX_SIGNOFF || ''));
export const sig = words => createHash('sha1').update(JSON.stringify((words || []).map(w => [+(+w[0]).toFixed(2), +(+w[1]).toFixed(2), String(w[2])]))).digest('hex').slice(0, 16);
export const fileOf = txFile => String(txFile).replace(/\.tx\.json$/, '') + '.tx.review.json';
const r2 = x => +(+x).toFixed(2);
const textOf = words => (words || []).map(w => w[2]).join(' ').replace(/\s+/g, ' ').trim();
// a fix that moves only times (the same words in the same order) keeps the person's sign-off: they approved the words.
// Any other word, one more or less, or another order is pending again
const sameWords = (a, b) => JSON.stringify((a || []).map(w => String(w[2]))) === JSON.stringify((b || []).map(w => String(w[2])));
const signOff = (prev, words) => prev && prev.status === 'approved' && sameWords(prev.words, words)
  ? { status: 'approved', approvedBy: prev.approvedBy || null, approvedAt: prev.approvedAt || null, approvedMessage: prev.approvedMessage ?? null } : { status: 'pending' };

export function read(txFile) { try { return JSON.parse(readFileSync(fileOf(txFile), 'utf8')); } catch { return null; } }
function save(txFile, r) { const f = fileOf(txFile), t = f + '.tmp'; writeFileSync(t, JSON.stringify(r, null, 1)); renameSync(t, f); return r; }

// the review that applies to this read of the take, or null (none yet, or made for another read)
export function current(t, txFile) { const r = read(txFile); return r && t && r.base === sig(t.words) && Array.isArray(r.words) ? r : null; }
// the transcript Studio uses: the reviewed words when there is a review for this read, else Whisper's; review says which
export function overlay(t, txFile) {
  if (!t) return t;
  const r = current(t, txFile);
  if (!r) return { ...t, review: { status: 'pending', edited: false, approved: false } };
  return { ...t, words: r.words, whisperWords: t.words, review: { status: r.status, edited: (r.changes || []).length > 0, approved: r.status === 'approved', editedBy: r.editedBy || null, approvedBy: r.approvedBy || null, approvedAt: r.approvedAt || null, editedAt: r.editedAt || null } };
}

// what looks wrong in Whisper's read: words a second of speech, speech pieces no word sits in, words that cannot be
// right (zero length, no letters, the same word stacked on one time). pieces: [[start, end, onset]] of the take (optional)
const SHORT = new Set('a i ok no so to do go we me he my by up on in at it is be or an as us of if oh hi am'.split(' '));
export function flags(words, pieces = null, seconds = null) {
  const W = words || [], uncertain = [];
  W.forEach((w, i) => { const why = [];
    if (!(w[1] > w[0])) why.push('no length');
    const core = String(w[2]).replace(/[^a-z0-9']/gi, '');
    if (!core || (core.length <= 2 && !SHORT.has(core.toLowerCase()))) why.push('not a word');
    if (i && W[i - 1][0] === w[0] && W[i - 1][1] === w[1]) why.push('stacked on the word before');
    if (i && String(W[i - 1][2]).toLowerCase().replace(/[^a-z]/g, '') === String(w[2]).toLowerCase().replace(/[^a-z]/g, '') && w[0] - W[i - 1][1] < 0.05) why.push('repeated');
    if (why.length) uncertain.push({ i, start: r2(w[0]), end: r2(w[1]), word: w[2], why: why.join(', ') }); });
  const P = (pieces || []).map(p => ({ start: r2(p[0]), end: r2(p[1]), onset: r2(p[2] != null ? p[2] : p[0]) }));
  // a word that starts in one speech piece and ends in the next: Whisper smeared it over a pause, so its time is off
  if (P.length) W.forEach((w, i) => { const pa = P.findIndex(p => w[0] >= p.start && w[0] < p.end), pb = P.findIndex(p => w[1] > p.start && w[1] <= p.end);
    if (pa >= 0 && pb > pa && !uncertain.some(u => u.i === i)) uncertain.push({ i, start: r2(w[0]), end: r2(w[1]), word: w[2], why: `runs across ${pb - pa + 1} speech pieces, so its time is likely off (the piece it belongs to starts at ${P[pb].onset} s)` }); });
  uncertain.sort((x, y) => x.i - y.i);
  const inP = p => W.filter(w => { const m = (w[0] + w[1]) / 2; return m >= p.start && m < p.end; });
  const gaps = P.filter(p => inP(p).length === 0).map(p => ({ start: p.onset, end: p.end }));
  const speech = P.length ? P.reduce((a, p) => a + (p.end - p.onset), 0) : (seconds || 0);
  const wps = speech ? +(W.length / speech).toFixed(2) : null;
  const thin = !!(speech && (W.length / speech < 1.2 || (P.length && gaps.length / P.length > 0.25)));
  return { thin, wps, speechSeconds: r2(speech), words: W.length, pieces: P, gaps, uncertain,
    note: thin ? `Whisper's read looks thin: ${W.length} words in ${Math.round(speech)} s of speech${P.length ? `, ${gaps.length} of ${P.length} speech pieces have no word` : ''}. Check it against what the person said before anything uses it.` : null };
}

function checkWords(words, seconds) {
  const errs = [];
  if (!Array.isArray(words) || !words.length) return ['words must be [[start, end, "word"], ...] with at least one word'];
  let last = -1;
  words.forEach((w, i) => {
    if (!Array.isArray(w) || w.length < 3 || !Number.isFinite(+w[0]) || !Number.isFinite(+w[1]) || typeof w[2] !== 'string' || !w[2].trim()) { errs.push(`word ${i}: [start, end, "word"]`); return; }
    if (+w[0] < 0) errs.push(`word ${i} "${w[2]}": starts before the take`);
    if (+w[1] < +w[0]) errs.push(`word ${i} "${w[2]}": ends before it starts`);
    if (+w[0] < last - 0.001) errs.push(`word ${i} "${w[2]}": starts before the word before it`);
    if (seconds && +w[1] > seconds + 0.5) errs.push(`word ${i} "${w[2]}": past the end of the take (${seconds} s)`);
    last = +w[0];
  });
  return errs;
}
// text over [start, end]: one word per token, timed on the old words' times when the counts match (and the old times
// are usable: each has a length and none overlap, which Whisper's stacked junk words do not), else spread by letters
// heard: [[start, end] | null per word] from the speech (kit/studio/tx_chunks.py --align), used where given; words in
// between are spread by letters between their heard neighbours. Old times are kept only when the count matches, they
// are sane and every one lies inside [start, end] (a word Whisper put early or late is not kept there).
function timeText(text, start, end, old, heard = null) {
  const toks = String(text).trim().split(/\s+/).filter(Boolean); if (!toks.length) return [];
  const spread = (ws, a, b) => { const len = ws.reduce((x, w) => x + w.length + 1, 0), d = b - a; let t = a;
    return ws.map(w => { const x = t, y = t + d * (w.length + 1) / len; t = y; return [r2(x), r2(Math.min(b, y - 0.02 > x ? y - 0.02 : y)), w]; }); };
  if (Array.isArray(heard) && heard.length === toks.length && heard.some(h => Array.isArray(h))) {
    const out = new Array(toks.length); let i = 0;
    const usable = h => Array.isArray(h) && h[1] > h[0] && h[0] >= start - 0.01 && h[1] <= end + 0.01;   // one test for "heard here", so the loop below always moves on
    while (i < toks.length) {
      const h = heard[i];
      if (usable(h)) { out[i] = [r2(Math.max(start, h[0])), r2(Math.min(end, h[1])), toks[i]]; i++; continue; }
      let j = i + 1; while (j < toks.length && !usable(heard[j])) j++;
      const a = i ? out[i - 1][1] : start, b = j < toks.length ? Math.max(a, heard[j][0]) : end;
      spread(toks.slice(i, j), a, b > a ? b : Math.min(end, a + 0.05 * (j - i))).forEach((w, k) => { out[i + k] = w; }); i = j;
    }
    return out;
  }
  if (old.length === toks.length && old.every((w, i) => w[1] > w[0] && w[0] >= start - 0.01 && w[1] <= end + 0.01 && (!i || w[0] >= old[i - 1][1]))) return toks.map((w, i) => [old[i][0], old[i][1], w]);
  return spread(toks, start, end);
}

// changes: [{ start, end, text, why }]: the words whose middle is in [start, end) are replaced by text ('' removes
// them). why is required: what the fix is based on (the person said so, a speech piece, a known effect name...).
export function correct(t, txFile, changes, { by = 'agent', seconds = null } = {}) {
  if (!t || !Array.isArray(t.words)) throw Object.assign(new Error('the take has no transcript yet'), { code: 409 });
  if (!Array.isArray(changes) || !changes.length) throw Object.assign(new Error('changes: [{ start, end, text, why }]'), { code: 400 });
  const prev = current(t, txFile); let words = (prev ? prev.words : t.words).map(w => [r2(w[0]), r2(w[1]), w[2]]);
  const log = [...((prev && prev.changes) || [])], at = Date.now(), errs = [];
  // a fix that only puts a comma in or takes one out: it is never drawn, and the person would have to sign off again for nothing
  const noComma = x => textOf(x).replace(/[,;:]/g, ''), comma = c => { const old = words.filter(w => (w[0] + w[1]) / 2 >= +c.start && (w[0] + w[1]) / 2 < +c.end), neu = [[0, 0, c.text]]; return textOf(old) !== textOf(neu) && noComma(old) === noComma(neu); };
  if (changes.every(c => c && typeof c.text === 'string' && comma(c))) throw Object.assign(new Error('Only commas would change, so nothing was saved. Captions do not need them: they break by themselves where the person pauses or a thought ends. When the person wants some words in one caption, use set_word_edits with together: ["the phrase"].'), { code: 400 });
  const sorted = [...changes].sort((a, b) => (a ? a.start : 0) - (b ? b.start : 0));
  sorted.forEach((c, k) => { if (!(c && Number.isFinite(+c.start) && Number.isFinite(+c.end) && +c.end > +c.start)) errs.push(`change ${k}: start < end, in seconds`);
    else if (typeof c.text !== 'string') errs.push(`change ${k}: text (the right words, "" to remove)`);
    else if (!c.why || !String(c.why).trim()) errs.push(`change ${k}: why (what this fix is based on)`);
    if (k && +c.start < +sorted[k - 1].end) errs.push(`change ${k}: overlaps the change before it`); });
  if (errs.length) throw Object.assign(new Error(errs.join('; ')), { code: 400 });
  for (const c of sorted) {
    const a = +c.start, b = +c.end, mid = w => (w[0] + w[1]) / 2;
    const old = words.filter(w => mid(w) >= a && mid(w) < b);
    if (!old.length && !c.text.trim()) throw Object.assign(new Error(`no words between ${a} and ${b} s to remove`), { code: 400 });
    const keep = words.filter(w => !(mid(w) >= a && mid(w) < b));
    // new words stay clear of the kept words that reach into the span from either side
    const lo = Math.max(a, ...keep.filter(w => mid(w) < a).map(w => w[1])), hi = Math.min(b, ...keep.filter(w => mid(w) >= b).map(w => w[0]));
    const neu = hi > lo ? timeText(c.text, lo, hi, old, c.heard) : timeText(c.text, a, b, old, c.heard);
    words = [...keep, ...neu].sort((x, y) => x[0] - y[0] || x[1] - y[1]);
    log.push({ start: r2(a), end: r2(b), from: textOf(old), to: neu.map(w => w[2]).join(' '), why: String(c.why).slice(0, 300), by, at, timed: Array.isArray(c.heard) && c.heard.some(Array.isArray) ? 'from the speech' : 'spread over the span' });
  }
  const bad = checkWords(words, seconds); if (bad.length) throw Object.assign(new Error(bad.slice(0, 5).join('; ')), { code: 400 });
  const kept = signOff(prev, words); if (kept.status === 'approved') log.slice(-sorted.length).forEach(c => { c.timesOnly = true; });
  return save(txFile, { version: 1, base: sig(t.words), ...kept, words, changes: log, editedBy: by, editedAt: at });
}
// the whole word list at once (words: [[start, end, word]]), why required
export function replace(t, txFile, words, why, { by = 'agent', seconds = null } = {}) {
  if (!t || !Array.isArray(t.words)) throw Object.assign(new Error('the take has no transcript yet'), { code: 409 });
  if (!why || !String(why).trim()) throw Object.assign(new Error('why: what the new words are based on'), { code: 400 });
  const bad = checkWords(words, seconds); if (bad.length) throw Object.assign(new Error(bad.slice(0, 5).join('; ')), { code: 400 });
  const prev = current(t, txFile), at = Date.now(), W = words.map(w => [r2(w[0]), r2(w[1]), String(w[2]).trim()]);
  const kept = signOff(prev, W);
  return save(txFile, { version: 1, base: sig(t.words), ...kept, words: W, changes: [...((prev && prev.changes) || []), { ...(kept.status === 'approved' ? { timesOnly: true } : {}), start: r2(W[0][0]), end: r2(W[W.length - 1][1]), from: textOf(prev ? prev.words : t.words), to: textOf(W), why: String(why).slice(0, 300), by, at, whole: true }], editedBy: by, editedAt: at });
}
// put Whisper's words back (the review is dropped, the take is pending)
export function reset(txFile) { const f = fileOf(txFile); if (existsSync(f)) renameSync(f, f + '.dropped-' + Date.now()); }
// a change the person said yes to in the message that asked for it ("ok do 2, transcript change approved", lap5e) is signed off with that message, no
// second ok. chat: the messages of the session; id: theirs. Returns the message; refuses one that is not theirs, is older than the last change or sign-off
// of the transcript (it is about another change), or says no yes
const YES = /\b(ok(?:ay)?|yes|yep|yeah|approved?|go(?: ahead)?|sure|fine|do it|sounds good|that'?s (?:right|fine))\b/i, NOT = /\b(don'?t|do not|not yet|wait|hold on)\b/i;
export function ahead(chat, t, txFile, id) {
  const m = (chat || []).find(x => x.id === +id && x.role === 'user' && x.from === 'ui'), r = current(t, txFile), last = Math.max((r && r.editedAt) || 0, (r && r.approvedAt) || 0);
  if (!m) throw Object.assign(new Error("message: the id of the person's chat message that approves this change"), { code: 400 });
  if (Date.parse(m.at) < last) throw Object.assign(new Error(`message ${m.id} is from before the last change to the transcript: show the person this change and wait for their ok`), { code: 409 });
  if (!YES.test(m.text || '') || NOT.test(m.text || '')) throw Object.assign(new Error(`message ${m.id} does not say yes to the change: show the person this change and wait for their ok`), { code: 409 });
  return m;
}
// the person signs off. by: 'page' (the button) or the chat message that said ok ({ by: 'chat', message: id })
export function approve(t, txFile, { by = 'page', message = null } = {}) {
  if (!t || !Array.isArray(t.words)) throw Object.assign(new Error('the take has no transcript yet'), { code: 409 });
  const prev = current(t, txFile), at = Date.now();
  const r = prev || { version: 1, base: sig(t.words), words: t.words.map(w => [r2(w[0]), r2(w[1]), w[2]]), changes: [], editedBy: null, editedAt: null };
  return save(txFile, { ...r, status: 'approved', approvedBy: by, approvedAt: at, approvedMessage: message });
}
// the plain view the page and the agent read
export function view(t, txFile, { pieces = null, seconds = null, source = null } = {}) {
  if (!t) return { source, status: 'none', gate: gateOn(), words: null };
  const r = current(t, txFile), words = r ? r.words : t.words;
  return { source, gate: gateOn(), status: r ? r.status : 'pending', seconds: seconds || t.duration || null,
    text: textOf(words), words, whisper: { words: t.words.length, text: textOf(t.words), model: t.model || null },
    changes: r ? r.changes || [] : [], editedBy: r ? r.editedBy || null : null, approvedBy: r ? r.approvedBy || null : null, approvedAt: r ? r.approvedAt || null : null,
    flags: flags(t.words, pieces, seconds || t.duration) };
}
