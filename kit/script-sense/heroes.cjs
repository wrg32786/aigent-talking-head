// One line, one hero word (two for a pair, one per item for a list): the word that still carries the claim if everything else is deleted (Higgsfield 4.4). The
// words before it lead in, small; the words after it are its tail, in the script face. Where to look first follows what the line is doing (its class):
//   a number, price or count         the number, with the thing it counts ("3 THINGS", "MILLIONS")
//   a "not this" line                its negation ("ISN'T", "EVERYONE ELSE'S")
//   a turn or an order               the verb that opens it, with "it" or "this" ("TRY", "ASK IT")
//   a brand or a product name        the name itself ("AIGENT-OS"), without "the"
//   a list                           the first word of each item ("WRITES / TESTS / READS"), four at most; when every item does something to a
//                                    thing, the thing ("write our CONTENT, build our COURSES, post our REELS", lap1)
//   a punchline, a tagline           its last word ("ONCE", "EXISTED")
//   anything else                    what the line is about: its longest word that is no pronoun, article, connective, preposition or filler ("AVERAGE")
// A line of only small words has no hero (brief26 B4: it joins its neighbour instead of becoming a big line).
// In:  the words of a line (strings, as said), its class (classes.cjs) and the name it says, if any
// Out: heroes(words, cls, name) { hero: [indices], kind, roles: ['lead' | 'hero' | 'tail'], why }
'use strict';
const W = require('./words.cjs');
const WHY = { number: 'a number people should remember', negation: 'the word that turns the line', imperative: 'the line tells them to do it', list: 'one item of the list each',
  punch: 'the last word lands the line', claim: 'what the line is about', name: 'the name they should remember', ask: 'the word they should write', none: 'only small words: no word of its own to stand out' };

const content = (ws, i) => W.kind(ws[i]) === 'content';
const partner = (ws, i) => (i + 1 < ws.length && /^(it|them)$/.test(W.norm(ws[i + 1])) ? [i, i + 1] : [i]); // "ASK IT", "GIVE IT"; "TRY" with "this" as its tail
// "one step" is no number to remember: "one" counts only in a line that counts
function heroes(words, cls, name) {
  const ws = (words || []).map(String), x = ws.map(W.norm), pick = (hero, kind) => ({ hero, kind, roles: ws.map((_, i) => (i < hero[0] ? 'lead' : hero.includes(i) ? 'hero' : i < hero[hero.length - 1] ? 'lead' : 'tail')), why: WHY[kind] });
  const q = x.findIndex(w => W.QUESTION.has(w)); // a question word is never small (brief26 B3): "Here's HOW"
  if (name && ['name', 'brand'].includes(cls)) { const n = String(name).split(/\s+/).map(W.norm).filter((w, k, l) => !(k === 0 && l.length > 1 && w === 'the')), k = x.findIndex((_, i) => n.every((w, j) => x[i + j] === w));
    if (k >= 0) return pick(n.map((_, j) => k + j), 'name'); }
  if (!ws.some((_, i) => content(ws, i) || W.isNumber(ws[i]) || W.kind(ws[i]) === 'negation')) return q >= 0 ? pick([q], 'claim') : { ...pick([], 'none'), roles: ws.map(() => 'lead') };
  const nums = ws.map((w, i) => (W.isNumber(w) && (x[i] !== 'one' || cls === 'count') ? i : -1)).filter(i => i >= 0), neg = x.map((w, i) => (W.NEGATION.has(w) && w !== 'no' ? i : -1)).filter(i => i >= 0);
  const opener = (() => { let i = 0; while (i < ws.length && /^(so|now|just|then|okay|ok|first|next)$/.test(x[i])) i++; return i < ws.length && W.IMPERATIVE.has(x[i]) ? i : -1; })(); // "and put" goes on a sentence, it opens none
  const last = (() => { for (let i = ws.length - 1; i >= 0; i--) if (content(ws, i)) return i; return -1; })();
  const weight = i => x[i].length + (W.BAD.has(x[i]) ? 3 : 0), claim = () => ws.reduce((b, w, i) => (content(ws, i) && x[i].length >= 3 && (b < 0 || weight(i) > weight(b)) ? i : b), -1); // a charged word (soggy, stuck, average) carries a claim
  const number = () => { const i = nums[0]; return i + 1 < ws.length && content(ws, i + 1) && !W.IMPERATIVE.has(x[i + 1]) ? [i, i + 1] : [i]; };
  const negation = () => { const i = neg[0]; return /^else('s)?$/.test(x[i]) && i > 0 ? [i - 1, i] : [i]; };
  // the word they should write: "Comment FREEDOM", "type GUIDE"
  if (cls === 'cta') { const k = x.findIndex(w => /^(comment|type|write|dm|reply)$/.test(w)); if (k >= 0 && k + 1 < ws.length) return pick([k + 1], 'ask'); if (nums.length) return pick(number(), 'number'); if (opener >= 0) return pick(partner(ws, opener), 'imperative'); }
  if (['price', 'credential', 'count'].includes(cls) && nums.length) return pick(number(), 'number');
  // a list: its items run from comma to comma; the first item's last word ("writes,"), then each item's first word that says something ("tests", "reads")
  if (cls === 'list') { const segs = [[]]; ws.forEach((w, i) => { segs[segs.length - 1].push(i); if (/[,;]$/.test(w)) segs.push([]); });
    const G = segs.filter(g => g.length), things = G.every(g => g.filter(i => content(ws, i)).length >= 2); // every item a verb and its thing: the things
    const items = G.map((g, k) => { const c = g.filter(i => content(ws, i)); return c.length ? (k && !things ? c[0] : c[c.length - 1]) : g.find(i => !/^(and|or)$/.test(x[i])); }).filter(i => i != null);
    if (items.length >= 2) return pick(items.slice(0, 4), 'list'); }
  if (cls === 'symbol') { const k = x.findIndex(w => W.SYMBOL[w]); if (k >= 0) return pick([k], 'claim'); }
  if (cls === 'contrast-pair' && neg.length) return pick(negation(), 'negation');
  if (cls === 'turn' && last >= 0 && last !== opener) return pick([last], 'punch'); // "Do that ONCE"; "TRY this" is the order itself
  if ((cls === 'turn' || cls === 'screen-action') && opener >= 0) return pick(partner(ws, opener), 'imperative');
  if ((cls === 'tagline' || cls === 'turn' || ws.length <= 4) && last >= 0 && x[last].length + 1 >= x[Math.max(0, claim())].length) return pick([last], 'punch'); // "EXISTED" lands a tagline, "make" does not
  if (nums.length) return pick(number(), 'number');
  if (opener >= 0 && cls !== 'hook') return pick(partner(ws, opener), 'imperative');
  if (neg.length && ['contrast-pair', 'bad-consequence'].includes(cls)) return pick(negation(), 'negation');
  const c = claim(); if (c >= 0) return pick(W.IMPERATIVE.has(x[c]) ? partner(ws, c) : [c], 'claim'); if (neg.length) return pick(negation(), 'negation'); if (last >= 0) return pick([last], 'punch');
  const k = ws.findIndex(w => ['negation', 'number'].includes(W.kind(w))); return pick([k], W.kind(ws[k])); // "No.", "One.": the word itself (it was no word at all, "UNDEFINED" on its card)
}
module.exports = { heroes, WHY };
