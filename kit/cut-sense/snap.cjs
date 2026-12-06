// Cut sense, snap: the ends of thoughts in what is said, and a time moved onto the nearest one. A cut is not felt where a viewer would blink: at the end
// of a thought, never inside one (an idea from Walter Murch, In the Blink of an Eye). A sentence end is the strongest; then a phrase that ends on a comma,
// a colon or a pause, unless the word before the pause leans on the next one ("the", "with": kit/caption-breaks.cjs leans).
// In:  words [{ start, end, word, heard? }] on one clock, in time order; times [seconds] in time order; o { maxShift, minStub, pause, from, to }
// Out: ends(words, o) [{ after, at, kind, said }]: a thought ends after word number `after`, at is the blink point in the pause after it, kind 'sentence'
//      or 'phrase'. snap(times, words, o) { times, moves: [{ k, from, to, after, kind, where, said, why }], stuck: [{ k, at, where, why }] }: each time inside a thought moves
//      to the nearest end within maxShift (a sentence end first), never inside a word and never where a part would be shorter than minStub; stuck is a time
//      inside a thought with no end in reach. A time on an end, or before or after the words, stays as it is
'use strict';
const { leans } = require('../caption-breaks.cjs');
const SENT = /[.?!…]["”’')\]]*$/, CLAUSE = /[,;:]["”’')\]]*$/, MAX_SHIFT = 1, MIN_STUB = 1, PAUSE = 0.3, BLINK = 0.1, NEAR = 0.02;
const txt = w => String((w && w.word) || '').trim(), heard = w => +(w.heard ?? w.start), s1 = x => Math.abs(x).toFixed(1);

function ends(words, o = {}) {
  const W = words || [], T = W.map(txt), pause = o.pause ?? PAUSE, out = [];
  for (let i = 0; i + 1 < W.length; i++) {
    const gap = Math.max(0, heard(W[i + 1]) - +W[i].end), kind = SENT.test(T[i]) ? 'sentence' : CLAUSE.test(T[i]) || (gap >= pause && !leans(T, i)) ? 'phrase' : null;
    if (kind) out.push({ after: i, at: +W[i].end + Math.min(gap / 2, BLINK), kind, said: `${T[i]} | ${T[i + 1]}` });
  }
  return out;
}

function snap(times, words, o = {}) {
  const W = words || [], E = ends(W, o), max = o.maxShift ?? MAX_SHIFT, stub = o.minStub ?? MIN_STUB, T = (times || []).map(Number);
  const from = o.from ?? (W.length ? +W[0].start : 0), to = o.to ?? (W.length ? +W[W.length - 1].end : 0), out = [], moves = [], stuck = [];
  T.forEach((t, k) => {
    out.push(t); if (!Number.isFinite(t) || t <= from || t >= to) return; // no thought to be inside
    const j = W.findIndex((w, i) => i + 1 < W.length && t >= +w.end - NEAR && t <= heard(W[i + 1]) + NEAR); // the pause it falls in
    if (j >= 0 && E.some(e => e.after === j)) return;
    const w = W.find(x => +x.start < t && t < +x.end), where = w && j < 0 ? `inside the word "${txt(w)}"` : j >= 0 ? `between "${txt(W[j])}" and "${txt(W[j + 1])}"` : 'inside a thought';
    const lo = Math.max(from, k ? out[k - 1] : -Infinity) + stub, hi = Math.min(to, k + 1 < T.length ? T[k + 1] : Infinity) - stub;
    const near = E.filter(e => Math.abs(e.at - t) <= max && e.at >= lo && e.at <= hi), pick = near.some(e => e.kind === 'sentence') ? near.filter(e => e.kind === 'sentence') : near;
    const e = pick.sort((a, b) => Math.abs(a.at - t) - Math.abs(b.at - t))[0];
    if (!e) { stuck.push({ k, at: t, where, why: `${where}, in the middle of a thought, and no end of one within ${max} s that leaves each part ${stub} s` }); return; }
    out[k] = e.at; moves.push({ k, from: t, to: e.at, after: e.after, kind: e.kind, where, said: e.said, why: `${where}: ${s1(e.at - t)} s ${e.at > t ? 'later' : 'earlier'}, to the end of the ${e.kind} ("${e.said}")` });
  });
  return { times: out, moves, stuck };
}

module.exports = { ends, snap, MAX_SHIFT, MIN_STUB, PAUSE, BLINK };
