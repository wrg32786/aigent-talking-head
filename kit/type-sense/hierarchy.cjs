// Type sense, which word leads (ideas from Craig and Scala, Designing with Type): a hierarchy needs an obvious step, in size, weight or colour. A word
// almost as big as the big one, in its colour, competes with it and looks like a mistake; a title no bigger than the captions reads as one more caption.
// The same holds for the whole frame (Jim Krause, Visual Design; Majid Nawaz, Typography Principle): one thing leads a moment. A title and a graphic, or
// two titles, up together with big words a small step apart are two voices shouting, and the eye has a second to choose and takes neither.
// In:  els: the titles and captions on screen (onscreen.cjs elementsOf; for leads() the graphics too); capPx: how tall the letters of the captions are, or null
// Out: hierarchy(els, capPx) [{ kind: 'flat title', at, end, text, hero, near: [{ w, share }] } | { kind: 'small title', at, end, text, times }];
//      leads(els, capPx) [{ kind: 'two leads', at, end, a, b, kinds: [a's, b's], share }]: the two up together, a the bigger; LIMITS
'use strict';
const { alike } = require('./onscreen.cjs');
// near: from this share of the big word's height a word in its colour competes with it. The notes put a heading at 1.5 to 2 times its text, so a
// support word stays under 2/3; Studio sets the line under the big word at a quarter to 35 percent (kit/fonts/faces.json sizes).
// same: from this share it is as big on purpose (a stack of equal lines, a second line of the big word, an accent as tall as it).
// title: the big word of a title at least this many times as tall as the captions (the notes' 1.5; on a phone a caption's letters are 36 to 80 px tall)
// cap: the captions' letters when a reel has none, the least of that range. together: two leads up at once this long are both read; a shorter overlap
// is one handing over to the next
const LIMITS = { near: 2 / 3, same: 0.9, title: 1.5, cap: 36, together: 0.5 };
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

// a title or a graphic whose big word is title-size leads; another up with it for a while, at two thirds of its height or more, leads too
function leads(els, capPx = null) {
  const out = [], loud = (els || []).filter(e => (e.kind === 'title' || e.kind === 'graphic') && e.words.length).map(e => ({ e, px: Math.max(...e.words.map(w => +w.px)) }));
  for (const [i, p] of loud.entries()) for (const q of loud.slice(i + 1)) {
    const [a, b] = p.px >= q.px ? [p, q] : [q, p], at = Math.max(a.e.at, b.e.at), end = Math.min(a.e.end, b.e.end);
    if (end - at >= LIMITS.together && a.px >= LIMITS.title * (capPx || LIMITS.cap) && b.px >= LIMITS.near * a.px) out.push({ kind: 'two leads', at, end, a: a.e.text, b: b.e.text, kinds: [a.e.kind, b.e.kind], share: pct(b.px / a.px) });
  }
  return out.sort((x, y) => x.at - y.at);
}

module.exports = { hierarchy, leads, LIMITS };
