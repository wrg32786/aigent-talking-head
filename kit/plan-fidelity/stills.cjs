// Every planned element is on at least one picture of the storyboard (lap3c, 3e: the Skool panel and the TEACH words were planned and drawn, but each card's
// stills fell between them, so the person never saw them before the render). An element is a title or graphic of captions.js or a B-roll insert, seen once
// it has settled (its words in, before its way out).
// In:  flips (captions.js), inserts (cut.inserts as placed), and the times of the stills [seconds]
// Out: elementsOf(flips, inserts) [{ what, text, a, b }]; missing(elements, times) the ones no still shows; times(elements, have) the stills to add, one each
'use strict';
const r2 = x => +(+x).toFixed(2);
function elementsOf(flips, inserts) {
  const els = [];
  for (const f of flips || []) {
    if (!f || f.mode === 0 || f.mode === 1 || !(+f.end > +f.start)) continue; // captions run on every line: the cards show them anyway
    const a = +f.start, b = +f.end > 90 ? a + 4 : +f.end, w = Array.isArray(f.words) && f.words.length && Array.isArray(f.words[f.words.length - 1]) ? +f.words[f.words.length - 1][0] + 0.25 : a + (b - a) * 0.55, all = Math.min(w, b - 0.15); // as the storyboard's own stills read it (kit/studio/board-preview.mjs momentsOf)
    if (b - a <= 0.3) continue;
    els.push({ what: f.mode === 7 ? 'title' : f.mode === 39 ? 'scene' : 'graphic', text: String(f.text || f.scene || f.kind || '').replace(/\|/g, ' ').slice(0, 40), a: r2(all), b: r2(Math.max(all, b - 0.3)) });
  }
  for (const x of inserts || []) if (x && !x.skip && +x.dur > 0.3) els.push({ what: x.page || x.card ? 'page' : 'B-roll', text: String((x.page && x.page.name) || x.file || '').split('/').pop().slice(0, 40), a: r2(+x.at + Math.min(0.4, x.dur * 0.4)), b: r2(+x.at + +x.dur - Math.min(0.3, x.dur * 0.3)) });
  return els.filter(e => e.b >= e.a);
}
const missing = (els, times) => els.filter(e => !(times || []).some(t => t >= e.a - 0.05 && t <= e.b + 0.05));
// one still for each element none shows yet, late in its span (all its words are in), and shared where two overlap
function times(els, have) {
  const add = [];
  for (const e of missing(els, have).sort((p, q) => p.b - q.b)) if (!add.some(t => t >= e.a - 0.05 && t <= e.b + 0.05)) add.push(e.b);
  return add.map(r2);
}
module.exports = { elementsOf, missing, times };
