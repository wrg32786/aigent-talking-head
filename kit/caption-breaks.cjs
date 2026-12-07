// Where captions break: where you pause or a thought ends, never on a word that leans on the next one ("with", "with only", "each one"), never inside a name. The
// transcript is only read for it: no comma has to go in to force a break. It is drafted with (kit/autocaption.mjs) and runs once more when the titles are in place,
// so a title never leaves half a phrase behind (kit/reel.cjs).
// In: the words with their times, and what stays together or apart
// Out: captions as lists of words, or captions.js with its captions grouped again
'use strict';
const { sameWord } = require('./spoken.cjs');
const set = s => new Set(s.split(/\s+/)), bare = w => String(w).toLowerCase().replace(/[’]/g, "'").replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}%]+$/gu, '');
// words that lean on the next one. SOFT ones only a little. START: what usually begins a new part of a sentence
const PREP = set('in on at by for from with without within of to into onto as than like about over under between through during until till per via against'), JOIN = set('and or but nor so because if when while where which who whose whether though although unless since that what how'), WHO = set('i we they he she');
const LEAN = new Set([...PREP, ...JOIN, ...WHO, ...set("a an the my your our his its their every each no another is are was were be been being am do does did have has had can could will would shall should may might must i'm you're we're they're he's she's it's that's there's i've we've you've they've i'll we'll you'll they'll i'd we'd not don't doesn't didn't can't cannot couldn't won't wouldn't isn't aren't wasn't weren't hasn't haven't only just never always almost nearly even very really numerous several")]);
const SOFT = set('that so you how her some any many few two three four five six seven eight nine ten twelve twenty thirty hundred thousand get got make made take took use need want give keep kept start started stop stopped set owns own write build built post teach run show went go said say spend spent'), START = new Set([...PREP, ...JOIN, ...WHO, 'just']);
const PAUSE = 0.45, MAX = { words: 6, chars: 28 }; // a pause that always ends a caption; the most one holds

const DET = /^(an?|the|my|your|our|his|her|its|their|this|these|those|two|three|four|five|six|seven|eight|nine|ten|\d.*)$/;
// "check in | from base", "saves you | 30 hours": that "in" and that "you" belong to the word before them
const tail = (w, i) => { const x = bare(w[i]), n = bare(w[i + 1] || ''); return (PREP.has(x) && (PREP.has(n) || /^(and|or|but|so|because|if|when|while)$/.test(n))) || (/^(you|it|me|us|them|him)$/.test(x) && (DET.test(n) || PREP.has(n))); };
// how badly a caption would end on word i (0: fine)
function leans(w, i) {
  const x = bare(w[i]), next = bare(w[i + 1] || ''), was = bare(w[i - 1] || '');
  if (/[.?!,;:]["”)]?$/.test(w[i])) return 0; if (/^ones?$/.test(x) && /^(each|every|this|that|which|the|another|no)$/.test(was)) return 8;
  if (tail(w, i)) return 0;
  if (x === 'i' && was === 'and') return LEAN.has(next) && next !== 'just' ? 8 : 1; // "Mike and I | just set", and not "write me and I | will"
  if (/^\p{Lu}/u.test(w[i]) && /^\p{Lu}/u.test(w[i + 1] || '') && x !== 'i' && next !== 'i') return 5; // two words of a name: Wavelink Mini
  return LEAN.has(x) ? 8 : SOFT.has(x) || /^\d/.test(x) ? 2.5 : 0;
}
// words: [{ start, end, word }]. together: [[first, last]] of words that share one caption, however long it gets. apart: words a caption ends on
function group(words, { maxWords = MAX.words, maxChars = MAX.chars, pause = PAUSE, together = [], apart = new Set() } = {}) {
  const T = words.map(w => String(w.word)), out = [], held = i => together.some(([a, b]) => i >= a && i < b); // no break after word i
  const spans = []; let cur = []; words.forEach((w, i) => { cur.push(i); const n = words[i + 1]; if (!n || (!held(i) && (apart.has(i) || n.start - w.end >= pause || /[.?!]["”)]?$/.test(T[i])))) { spans.push(cur); cur = []; } });
  for (const s of spans) {
    const n = s.length, best = Array(n + 1).fill(Infinity), next = Array(n + 1).fill(n); best[n] = 0;
    for (let i = n - 1; i >= 0; i--) for (let j = i + 1; j <= n; j++) {
      const a = s[i], z = s[j - 1], L = j - i, chars = T.slice(a, z + 1).join(' ').length;
      if ((L > maxWords || chars > maxChars) && L > 1 && !together.some(([p, q]) => p <= a && q >= z)) continue;
      const d = words[z].end - words[a].start; let c = 1.2 + (L === 1 && n > 1 ? (j === n ? 4.5 : 2.5) : L === 2 ? 0.3 : L > 5 ? 0.8 : 0) + (chars > 24 ? 0.7 : 0) + (d < 0.4 && n > 1 ? 1.5 : 0);
      if (j < n) c += held(z) ? 50 : 1 + leans(T, z) - (tail(T, z + 1) ? -4 : START.has(bare(T[z + 1])) ? 1.6 : /^.{3,}ing$/.test(bare(T[z + 1])) ? 0.5 : DET.test(bare(T[z + 1])) ? -0.8 : 0) - Math.min(0.4, Math.max(0, words[z + 1].start - words[z].end)) * 8 - (/[,;:]["”)]?$/.test(T[z]) ? 2.5 : 0);
      if (c + best[j] < best[i] - 1e-9) { best[i] = c + best[j]; next[i] = j; }
    }
    for (let i = 0; i < n; i = next[i]) out.push(words.slice(s[i], s[next[i] - 1] + 1));
  }
  return out;
}
// the big word of a caption set in two fonts: a number, else a word of the point of the video (isGoal), else the longest that is no small word
const SMALL = set('a an the and or but of to in on at for with is are was it this that you your i we my our be as by so if do just'), big = (words, isGoal = () => false) => { const v = words.map(w => { const x = bare(w); return /\d/.test(x) ? 99 : SMALL.has(x) ? x.length / 10 : (isGoal(x) ? 50 : 0) + x.length; }); return v.indexOf(Math.max(...v)); };

// A title on words i to i + n - 1 takes the words along that would be left dangling next to it: "with only a | WAVELINK MINI", "NEVER MISSED | a send".
// words: everything that is said. free(k): no other title has word k. Returns how many before it and after it
function along(words, i, n, free = () => true) {
  const T = words.map(w => String(w.word)), near = (a, b) => words[b] && words[b].start - words[a].end < PAUSE; let lead = 0, tail = 0;
  while (lead < 4 && i - lead > 0 && free(i - lead - 1) && near(i - lead - 1, i - lead) && leans(T, i - lead - 1) >= 2) lead++;
  const z = i + n - 1, ends = k => /[.?!,;:]["\u201d)]?$/.test(T[k]) || !near(k, k + 1);
  if (near(z, z + 1) && !/[.?!]["\u201d)]?$/.test(T[z])) for (let k = 1; k <= 2 && free(z + k) && words[z + k]; k++) if (ends(z + k)) { tail = k; break; }
  return { lead, tail };
}

// The flips of captions.js once its titles are in place: what a title says while it is up leaves the captions, and the rest is grouped again. style: how captions are
// drawn. said: everything that is said. together: phrases the person wants in one caption. running: false where the look has no running captions. What was
// edited by hand stays as it is. Returns { flips, n }: n of them changed
const PLAIN = new Set(['start', 'end', 'text', 'mode', 'words', 'hero', 'fill', 'keep', 'was']), r2 = x => +(+x).toFixed(2);
// the contrast adjustment a draft gives a caption that reads poorly (kit/caption-contrast.cjs, which marks it contrastRead and runs again after this) are no hand edit:
// kept as one, the caption stood still while the rest was grouped round it, and the caption before it ran 0.2 s into it
const READ = ['shadow', 'contrast', 'contrastRead', 'contrastY'], plain = f => Object.keys(f).every(k => PLAIN.has(k) || (f.contrastRead != null && READ.includes(k)));
// a said word a title shows at its time: lifted out of the captions into the title. titles: the mode 7 flips; w: { start, word }
function liftedBy(titles) {
  const T = titles.map(t => (Array.isArray(t.words) ? t.words.map(x => [x[0], bare(x[2])]) : String(t.text || '').split(/[\s|]+/).map(x => [null, bare(x)])));
  return w => titles.some((t, k) => w.start >= t.start - 0.1 && w.start < t.end && T[k].some(([a, b]) => sameWord(w.word, b) && (a == null || (a < t.end && Math.abs(a - w.start) < 0.3))));
}
// A caption never reads with a hole (lap5d: TEACH was lifted into its own title and the caption read "We this and more"). A lifted word between the first and the
// last word of a caption goes back into it; at its edge it stays out, the caption still reads. words [[start, end, word]], said [{ start, end, word }]
function keepWhole(words, said, lifted) {
  if (!Array.isArray(words) || words.length < 2) return words; const a = words[0][0], z = words[words.length - 1][0];
  const back = (said || []).filter(w => w.start > a + 0.02 && w.start < z - 0.02 && bare(w.word) && !words.some(x => Math.abs(x[0] - w.start) < 0.05) && lifted(w)).map(w => [r2(w.start), r2(w.end), String(w.word).replace(/[,;:]+$/, '')]);
  return back.length ? [...words, ...back].sort((p, q) => p[0] - q[0]) : words;
}
function regroup(flips = [], { style = 'kinetic', said = [], together = [], running = true } = {}) {
  const two = ['kinetic', 'oneword'].includes(style), own = flips.filter(f => f.mode === 0 && Array.isArray(f.words) && f.words.length && plain(f)); if (style === 'one-word' || !own.length) return { flips, n: 0 };
  const titles = flips.filter(f => f.mode === 7), shown = liftedBy(titles);
  const mark = w => { const x = said.find(q => Math.abs(q.start - w.start) < 0.15 && bare(q.word) === bare(w.word)); return x ? /[.?!,;:]*["\u201d)]?$/.exec(x.word)[0] : ''; };
  // a word twice at one time (a running caption and the "fill" one kit/word-cover.cjs made for it) is one word, and it keeps "fill": in Loop 4d the hidden
  // running caption was kept, the caption grouped from it lost "fill", and where the reference has no running captions 12 of 18 lines were never drawn
  const W = own.flatMap(f => f.words.map(x => ({ start: x[0], end: x[1], word: String(x[2]), fill: !!f.fill }))).sort((a, b) => a.start - b.start).filter(w => !shown(w))
    .reduce((l, w) => { const p = l[l.length - 1]; if (p && Math.abs(p.start - w.start) < 0.02 && bare(p.word) === bare(w.word)) p.fill = p.fill || w.fill; else l.push(w); return l; }, [])
    .filter(w => running || w.fill); // with no running captions only the fill words are drawn: a hidden one in their group would hide them all ("app" of APP AND THE NEWSLETTER)
  const apart = new Set(W.flatMap((w, i) => (W[i + 1] && titles.some(t => t.start > w.start && t.start <= W[i + 1].start + 0.02) ? [i] : []))), one = [];
  for (const p of together) { const want = String(p).split(/\s+/).map(bare).filter(Boolean); for (let i = 0; want.length > 1 && i + want.length <= W.length; i++) if (want.every((x, k) => bare(W[i + k].word) === x)) one.push([i, i + want.length - 1]); }
  const groups = group(W.map(w => ({ ...w, word: w.word.replace(/[.?!,;:]+$/, '') + mark(w), w })), { ...(two ? { maxWords: 4, maxChars: 22 } : {}), apart, together: one }).map(g => g.map(x => x.w));
  const next = groups.map((g, i) => { const n = groups[i + 1], last = g[g.length - 1], words = keepWhole(g.map(w => [r2(w.start), r2(w.end), w.word]), said, shown), t = titles.map(q => q.start).filter(x => x >= last.start + 0.1);
    const end = Math.min(n ? n[0].start : Infinity, ...t, Math.max(last.end + (n ? 0.25 : 0.6), g[0].start + 0.5)); return { start: r2(g[0].start), end: r2(Math.max(end, last.start + 0.12)), text: words.map(w => w[2]).join(' ').replace(/[,;:]+$/, ''), mode: 0, words, ...(two ? { hero: [big(words.map(w => w[2]))] } : {}), ...(g.every(w => w.fill) ? { fill: true } : {}) }; });
  const is = l => l.map(f => f.text + '@' + f.start).join('|'); if (is(next) === is(own)) return { flips, n: 0 };
  return { flips: [...flips.filter(f => !own.includes(f)), ...next].sort((a, b) => a.start - b.start || a.mode - b.mode), n: next.filter(f => !own.some(o => o.text === f.text && o.start === f.start)).length };
}
module.exports = { MAX, group, leans, big, along, regroup, liftedBy, keepWhole };
