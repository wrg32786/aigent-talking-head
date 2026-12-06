// Type sense, which word leads (ideas from Craig and Scala, Designing with Type): a hierarchy needs an obvious step, in size, weight or colour. A word
// almost as big as the big one, in its colour, competes with it and looks like a mistake; a title no bigger than the captions reads as one more caption.
// In:  els: the titles and captions on screen (onscreen.cjs elementsOf); capPx: how tall the letters of the captions are, or null
// Out: hierarchy(els, capPx) [{ kind: 'flat title', at, end, text, hero, near: [{ w, share }] } | { kind: 'small title', at, end, text, times }]; LIMITS
'use strict';
const { alike } = require('./onscreen.cjs');
// near: from this share of the big word's height a word in its colour competes with it. The notes put a heading at 1.5 to 2 times its text, so a
// support word stays under 2/3; Studio sets the line under the big word at a quarter to 35 percent (kit/fonts/faces.json sizes).
// same: from this share it is as big on purpose (a stack of equal lines, a second line of the big word, an accent as tall as it).
// title: the big word of a title at least this many times as tall as the captions (the notes' 1.5; on a phone a caption's letters are 36 to 80 px tall)
const LIMITS = { near: 2 / 3, same: 0.9, title: 1.5 };
const pct = x => Math.round(x * 100);

function hierarchy(els, capPx = null) {
  const out = [];
  for (const e of (els || []).filter(x => x.kind === 'title' && x.words.length)) {
    const hero = e.words.reduce((m, w) => (+w.px > +m.px ? w : m)), H = +hero.px;
    const near = e.words.filter(w => +w.px >= LIMITS.near * H && +w.px < LIMITS.same * H && alike(w.color, hero.color)).map(w => ({ w: w.w, share: pct(+w.px / H) }));
    if (near.length) out.push({ kind: 'flat title', at: e.at, end: e.end, text: e.text, hero: hero.w, near });
    if (capPx && H < LIMITS.title * capPx) out.push({ kind: 'small title', at: e.at, end: e.end, text: e.text, times: +(H / capPx).toFixed(1) });
  }
  return out;
}

module.exports = { hierarchy, LIMITS };
