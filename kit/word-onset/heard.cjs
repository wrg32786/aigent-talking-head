// When each word is heard. Speech recognisers give a phrase's first word the pause before it: in Higgsfield's take it started up to 0.57 s early, on the words
// that carry the cuts and the accents (section 4.1). So (4.2):
// - the first word of each speech island starts at the island's first sound (it may have been 0.6 s early, or 0.1 s late)
// - a word inside a phrase starts where the voice rises again after a dip of 9 dB or more, looked for from 0.10 s before its start to 0.35 s after it (and
//   never past its own end), held to 0.10 s earlier or 0.25 s later than the transcript (brief26 B1); no such dip, it keeps its start
// - starts stay in their order, at least 0.06 s apart, and every word keeps at least 0.05 s of its own
// The voice itself is never moved: this only says when the words are heard.
// In:  words [[start, end, word, ...]] on the clock of one file, its envelope (kit/cutpoints.cjs) and its islands (islands.cjs)
// Out: onsets(words, env) [{ i, start, onset, how }] (how: island, dip or kept), and the same as words with their start at the onset
'use strict';
const CP = require('../cutpoints.cjs');
const { islands } = require('./islands.cjs');
const EARLY = 0.6, LATE = 0.1, BACK = 0.1, ON = 0.25, LOOK = 0.35, DIP = 9, APART = 0.06, OWN = 0.05;
const r3 = x => +(+x).toFixed(3);

// the rise after the deepest dip of 9 dB or more between a and b, or null
function dipNear(env, a, b) {
  const e = env.e, hop = env.hop, at = x => Math.max(0, Math.min(e.length - 1, Math.round((x - env.win / 2) / hop))), w = Math.round(0.1 / hop);
  let best = null;
  for (let i = at(a); i <= at(b); i++) {
    if (i <= 0 || i >= e.length - 1 || !(e[i] <= e[i - 1] && e[i] <= e[i + 1])) continue;
    let before = -Infinity, after = -Infinity; for (let k = Math.max(0, i - w); k < i; k++) before = Math.max(before, e[k]); for (let k = i + 1; k <= Math.min(e.length - 1, i + w); k++) after = Math.max(after, e[k]);
    const depth = Math.min(before, after) - e[i]; if (depth < DIP || (best && depth <= best.depth)) continue;
    let j = i; while (j + 1 < e.length && e[j + 1] < e[i] + 3) j++; best = { depth, t: j * hop + env.win - hop / 2 }; // the window that first holds the rise ends at it
  }
  return best && best.t;
}
function onsets(words, env) {
  if (!Array.isArray(words) || !words.length) return [];
  const out = words.map((w, i) => ({ i, start: +w[0], onset: +w[0], how: 'kept' })); if (!CP.isEnv(env)) return out;
  const isl = islands(env), first = new Set(); let prevEnd = -Infinity, k = 0;
  for (const [a, b] of isl) {
    // its first word: the first after the last island that ends near it or in it. One that ends well before it is a word no sound was found for: it stays
    while (k < words.length && (+words[k][1] <= a - 0.1 || +words[k][0] < prevEnd - 0.05)) k++;
    const w = words[k];
    if (w && +w[0] < b && +w[0] >= a - EARLY && +w[0] <= a + LATE) { out[k].onset = r3(a); out[k].how = 'island'; first.add(k); }
    prevEnd = b;
  }
  for (const o of out) if (!first.has(o.i)) { const t = dipNear(env, o.start - BACK, Math.min(o.start + LOOK, +words[o.i][1] - OWN)); if (t != null && Math.abs(t - o.start) > 0.01) { o.onset = r3(Math.max(o.start - BACK, Math.min(o.start + ON, t))); o.how = 'dip'; } }
  // a word moved onto its island had its end wrong too: it ends no sooner than OWN after its onset (heardWords); any other keeps OWN of its own
  for (let i = 0; i < out.length; i++) { const o = out[i], end = +words[i][1]; if (i) o.onset = Math.max(o.onset, out[i - 1].onset + APART); o.onset = r3(o.how === 'island' ? o.onset : Math.min(o.onset, Math.max(o.start, end - OWN))); }
  return out;
}
const heardWords = (words, env) => { const o = onsets(words, env); return words.map((w, i) => (o[i] ? [o[i].onset, r3(Math.max(+w[1], o[i].onset + OWN)), ...w.slice(2)] : w)); };
module.exports = { onsets, heardWords, dipNear, EARLY, LATE, BACK, ON, APART };
