// A captured page on a split screen shows the head of the page: its bar, its name and its picture, the same crop for as long as it is up (lap2: two of three
// cards showed a zoomed slice of the page, only its byline row; lap3b: a phone-tall capture enlarged to fill the band showed half the name, then the byline).
// Studio makes that head as the page card (kit/page-card.mjs) and notes beside it what it cut ({ card: page | name, words }); a page shown any other way on a
// split, or with another cut of the same page on the same span, has left the plan.
// In:  the inserts as the render places them (cut.inserts: { file, place, at, dur, page: { name, url }, card }), and a reader of the card's note (file -> json)
// Out: drift(inserts, note) [{ at, end, name, why }]
'use strict';
const SPLITS = ['top', 'frame'], r2 = x => +(+x).toFixed(2);
const nameOf = x => (x.page && (x.page.name || x.page.url)) || String(x.file || '').split('/').pop();
function drift(inserts, note = () => null) {
  const out = [], pages = (inserts || []).filter(x => x && !x.skip && SPLITS.includes(x.place) && +x.dur > 0 && (x.page || /\/pages\/page-/.test(String(x.file || ''))));
  for (const x of pages) {
    const at = r2(x.at), end = r2(+x.at + +x.dur), n = note(x.file) || {};
    if (!x.card || !['page', 'name'].includes(n.card)) out.push({ at, end, name: nameOf(x), why: 'the page goes on the split as the capture itself, so the band shows a slice cut out of its middle, not the head of the page' });
    else if (x.zoom > 1.05 || x.crop || x.focus) out.push({ at, end, name: nameOf(x), why: 'the page on the split is zoomed in on a part of it, not its head with the whole name' });
  }
  // the same page on one span: one crop. Two pages back to back with different cuts of it are two different pictures of one page
  const by = new Map(); for (const x of pages) { const k = nameOf(x); by.set(k, [...(by.get(k) || []), x]); }
  for (const [k, xs] of by) { const s = xs.sort((p, q) => p.at - q.at); for (let i = 1; i < s.length; i++) if (+s[i].at - (+s[i - 1].at + +s[i - 1].dur) < 1.5 && s[i].file !== s[i - 1].file) out.push({ at: r2(s[i].at), end: r2(+s[i].at + +s[i].dur), name: k, why: 'the same page comes back with another part of it cut out: it keeps one crop for the whole span' }); }
  return out;
}
module.exports = { drift, SPLITS };
