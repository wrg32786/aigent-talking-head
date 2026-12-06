// A text card on screen and the titles (kit/overlay.html). A card that fills the frame, or sits in a box where titles stand, holds every title back while it is
// up: no word is laid over the card's text. A page on the split (kit/split.cjs, the page in the top half and you under it) holds back only a title that was up
// before it came, which hands over to the page; a title that comes with the page or after it is drawn, kept off the panel (lap4a: AIGENT ACADEMY, set in front,
// never showed while the Skool page was up, because every title waited for the page).
// Plain numbers in and out, so it runs in the overlay's page (kit/overlay-files.mjs brings it) and in a test.
// In:  cards [{ at, dur, card, split, panel: [x0, y0, x1, y1] }] (lockover.js: inserts and boxed cards with "card"), a title's start c0, times
// Out: holds(s, c0) does card s hold back a title that comes on at c0; held(cards, c0, t); off(cards, c0, a, z) the parts of a..z such a title is not held;
//      panels(cards) the split panels a title keeps off, as elements of the layout pass: { kind, c, s, e, box, raw, split }; LEAD
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.SplitCards = make(); })(this, () => {
  const LEAD = 0.25; // a title that comes on this little before the page comes with it
  const holds = (s, c0) => !s.split || c0 < s.at - LEAD;
  const held = (cards, c0, t) => (cards || []).some(s => t >= s.at && t < s.at + s.dur && holds(s, c0));
  const off = (cards, c0, a, z) => (cards || []).filter(s => holds(s, c0)).reduce((sp, s) => sp.flatMap(([p, q]) => (s.at >= q || s.at + s.dur <= p ? [[p, q]] : [[p, s.at], [s.at + s.dur, q]].filter(([u, v]) => v > u + 1e-6))), [[a, z]]);
  const panels = cards => (cards || []).filter(s => s.split && Array.isArray(s.panel)).map(s => { const box = { x0: s.panel[0], y0: s.panel[1], x1: s.panel[2], y1: s.panel[3] };
    return { kind: 'graphic', c: [s.at, s.at + s.dur, '', -1, {}], s: s.at, e: s.at + s.dur, box, raw: box, split: s, fills: false, takeover: false, hide: [], action: 'none' }; });
  return { LEAD, holds, held, off, panels };
});
