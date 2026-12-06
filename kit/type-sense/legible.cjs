// Type sense, words on a busy picture (ideas from Craig and Scala, Designing with Type): type over a picture that runs from light to dark is hard to read
// in any colour. A heavier, bigger face holds up better than a light one, and when nothing works the words go on a calm part of the picture or on a plain
// panel. Studio measures every render's words against the picture round them (kit/legibility.py, legibility.json) and darkens the picture behind a
// moment under 3:1 before it measures again; what is still under is here, with the faces it is set in.
// In:  spans [[start, end, ratio]] of legibility.json; els: the titles and captions on screen (onscreen.cjs elementsOf); faces { title, caption }: the
//      face of kit/fonts/faces.json each is set in, or nothing
// Out: legible(spans, els, faces) [{ kind: 'hard to read', at, end, ratio, text, light: [family] }]; LIGHT
'use strict';
const { LIMIT } = require('../caption-contrast.cjs');
// a face whose strokes are this thin against its height or thinner is light (kit/fonts/faces.json traits.weight): Bebas Neue, 0.15, is the big word
// topics/font-pairing.md keeps off busy footage, and the brushes, scripts and thin italics are under it. least: legibility.py reads every third frame,
// so one reading alone is an eighth of a second, most often a cut, and no moment anyone reads; two in a row are
const LIGHT = 0.16, LEAST = 0.1;

function legible(spans, els, faces = {}) {
  return (Array.isArray(spans) ? spans : []).filter(s => Array.isArray(s) && +s[2] < LIMIT.floor && +s[1] - +s[0] >= LEAST).map(([a, b, r]) => {
    const on = (els || []).filter(e => e.at < +b + 0.05 && e.end > +a - 0.05);
    const light = [...new Set(on.map(e => faces[e.kind]).filter(f => f && f.traits && f.traits.weight < LIGHT).map(f => f.family))];
    return { kind: 'hard to read', at: +a, end: +b, ratio: +r, text: on.map(e => e.text).join(' '), light };
  });
}

module.exports = { legible, LIGHT };
