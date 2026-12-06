// Type sense, how long a line is (ideas from Craig and Scala, Designing with Type): line length and size set how easily a line is read, and display type
// is a few words, broken where the phrase breaks. Print's 35 to 70 characters are for a page held still; on a phone the line is read in a glance while
// the person talks, and the frame is only 1080 px wide.
// In:  els: the titles and captions on screen (onscreen.cjs elementsOf)
// Out: lineLength(els) [{ kind: 'long line', of: 'title' | 'caption', big, at, end, text, words, chars }]: the longest line of each, when it is over;
//      big: what is counted is the words of the line set as big as the title's big word; LIMITS
'use strict';
const { MAX } = require('../caption-breaks.cjs'), { LIMITS: HL } = require('./hierarchy.cjs');
// big: the words of a line set as big as the title's big word (hierarchy.cjs same). A big word needs letters at least 1.5 times a caption's (about a
// 100 px font), where a display sans sets about 50 px a character: 18 fill the 900 px between the margins, and four words of English are about that many.
// any: every line, a title's small words too, holds what Studio keeps a caption to (kit/caption-breaks.cjs MAX)
const LIMITS = { big: { words: 4, chars: 18 }, any: { words: MAX.words, chars: MAX.chars } };
const over = (x, L) => x.words > L.words || x.chars > L.chars, line = l => { const text = l.map(w => w.w).join(' '); return { text, words: l.length, chars: text.length }; };

function lineLength(els) {
  const out = [];
  for (const e of (els || []).filter(x => (x.kind === 'title' || x.kind === 'caption') && x.words.length)) {
    const H = Math.max(...e.words.map(w => +w.px));
    const long = e.rows.flatMap(r => {
      const all = line(r.words), big = e.kind === 'title' ? line(r.words.filter(w => +w.px >= HL.same * H)) : null;
      return [...(over(all, LIMITS.any) ? [{ ...all, big: false }] : []), ...(big && big.words && over(big, LIMITS.big) ? [{ ...big, big: true }] : [])];
    }).sort((p, q) => q.chars - p.chars)[0];
    if (long) out.push({ kind: 'long line', of: e.kind, at: e.at, end: e.end, ...long });
  }
  return out;
}

module.exports = { lineLength, LIMITS };
