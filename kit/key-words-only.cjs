// Key words only: fast speech in a kinetic reel shows the main words of each caption line and leaves the small ones out.
// Will: question words are never small ("What" is the main word of "what does it cost?"); numbers, names, negations and the line's bold word are never left
// out; a line keeps one word for every 0.6 s it is up at the least (the longest small words come back first), and a line of only small words keeps its
// longest. The .srt keeps every word: it is made from the transcript (kit/phrase-group.cjs toSrt). Not "keyWords" (kit/rules.cjs: how big the strongest is).
// In:  caption flips (mode 0) with their words ([[start, end, word]]) and hero ([index]), and the names of the video
// Out: keyWords(flips, { names }) { flips, log }: each line with fewer words, its whole text kept as full, the hero moved to its place; log: "dropped: ..."
//      a line. fast(words) the words a second of what is said, for the choice (FAST)
'use strict';
const W = require('./script-sense/index.cjs').words;
const PER = 0.6, FAST = 3.3;
const fast = words => { const w = (words || []).filter(x => x && +x[1] > +x[0]); return w.length < 4 ? 0 : w.length / Math.max(0.5, +w[w.length - 1][1] - +w[0][0]); };
function keyWords(flips, { names = [] } = {}) {
  const NAMES = new Set(names.map(n => W.norm(n))), log = [], omitted = [];
  const out = flips.map(f => {
    if (f.mode !== 0 || !Array.isArray(f.words) || f.words.length < 2) return f;
    const ws = f.words.map(w => String(w[2])), x = ws.map(W.norm), hero = new Set([].concat(f.hero || []));
    const must = i => hero.has(i) || W.QUESTION.has(x[i]) || W.isNumber(ws[i]) || W.NEGATION.has(x[i]) || NAMES.has(x[i]) || (i > 0 && /^\p{Lu}/u.test(ws[i]));
    const small = i => W.SMALL.has(x[i]) || W.FILLER.has(x[i]);
    const keep = new Set(ws.map((w, i) => i).filter(i => must(i) || !small(i))), least = Math.max(1, Math.floor((+f.end - +f.start) / PER));
    for (const i of ws.map((w, k) => k).filter(k => !keep.has(k)).sort((a, b) => x[b].length - x[a].length)) { if (keep.size >= Math.min(least, ws.length)) break; keep.add(i); }
    if (keep.size === ws.length) return f;
    const idx = [...keep].sort((a, b) => a - b), dropped = ws.filter((w, i) => !keep.has(i));
    omitted.push(...f.words.filter((_, i) => !keep.has(i)));
    log.push(`dropped: ${dropped.join(' ')} (from "${f.text}")`);
    const h = [].concat(f.hero || []).map(i => idx.indexOf(i)).filter(i => i >= 0);
    return { ...f, full: f.text, text: idx.map(i => ws[i]).join(' '), words: idx.map(i => f.words[i]), ...(h.length ? { hero: h } : {}) };
  });
  return { flips: out, log, omitted };
}
module.exports = { keyWords, fast, FAST, PER };
