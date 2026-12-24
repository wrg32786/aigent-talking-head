// A text card on screen and the titles (kit/overlay.html). A card that fills the frame, or sits in a box where titles stand, holds every title back while it is
// up: no word is laid over the card's text. A page on the split (kit/split.cjs, the page in the top half and you under it) holds back only a title that was up
// before it came, which hands over to the page; a title that comes with the page or after it is drawn, kept off the panel (lap4a: AIGENT ACADEMY, set in front,
// never showed while the Skool page was up, because every title waited for the page).
// Plain numbers in and out, so it runs in the overlay's page (kit/overlay-files.mjs brings it) and in a test.
// In:  cards [{ at, dur, card, split, panel: [x0, y0, x1, y1] }] (lockover.js: inserts and boxed cards with "card"), a title's start c0, times
// Out: holds(s, c0) does card s hold back a title that comes on at c0; held(cards, c0, t); off(cards, c0, a, z) the parts of a..z such a title is not held;
//      panels(cards) the split panels a title keeps off, as elements of the layout pass: { kind, c, s, e, box, raw, split }; LEAD; edge(box, pages, R, face) the
//      move that puts a title wholly on a page or wholly off it
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.SplitCards = make(); })(this, () => {
  const LEAD = 0.25; // a title that comes on this little before the page comes with it
  const holds = (s, c0) => !s.split || c0 < s.at - LEAD;
  const held = (cards, c0, t) => (cards || []).some(s => t >= s.at && t < s.at + s.dur && holds(s, c0));
  // Opt-in shots carry their own text. Leave unrelated graphics (logos, panels, scenes) alone.
  const cleanAt = (cards, t) => cards.some(s => s.cleanPicture && t >= s.at - 1e-7 && t < s.at + s.dur - 1e-7);
  const cleanModes = new Set([0, 1, 2, 3, 6, 7, 9, 20, 37]); // caption, title, sticker, count, CTA, ordinal, sticker-pop, keyword caption
  const off = (cards, c0, a, z) => (cards || []).filter(s => holds(s, c0)).reduce((sp, s) => sp.flatMap(([p, q]) => (s.at >= q || s.at + s.dur <= p ? [[p, q]] : [[p, s.at], [s.at + s.dur, q]].filter(([u, v]) => v > u + 1e-6))), [[a, z]]);
  const panels = cards => (cards || []).filter(s => s.split && Array.isArray(s.panel)).map(s => { const box = { x0: s.panel[0], y0: s.panel[1], x1: s.panel[2], y1: s.panel[3] };
    return { kind: 'graphic', c: [s.at, s.at + s.dur, '', -1, {}], s: s.at, e: s.at + s.dur, box, raw: box, split: s, fills: false, takeover: false, hide: [], action: 'none' }; });
  // a title on a page on the split stands wholly on the page's own picture or wholly off it, never across one of its edges (lap5c: the page's name and stars,
  // set by hand over the strip, stood half on the page). b: the title's box { x0, y0, x1, y1 }; pages: the cards up with it ({ panel, pic: [x0, y0, x1, y1] });
  // R: the safe rows { y0, y1 }; face: a box it keeps off, or null. -> the shortest move down (+) or up (-) that puts it in one piece (above the page's picture,
  // on it, or under the panel), 0 when it is in one piece already or fits nowhere
  const edge = (b, pages, R, face = null, m = 8) => {
    for (const p of pages || []) {
      const P = p.panel, Q = Array.isArray(p.pic) ? p.pic : P; if (!Array.isArray(P) || b.x1 <= P[0] || b.x0 >= P[2] || b.y0 >= P[3] || b.y1 <= P[1]) continue;
      const Z = [[Math.max(R.y0, P[1]), Q[1]], [Math.max(R.y0, Q[1]), Math.min(Q[3], P[3])], [P[3], R.y1]].filter(([u, v]) => v > u), h = b.y1 - b.y0;
      if (Z.some(([u, v]) => b.y0 >= u - 1 && b.y1 <= v + 1)) continue;
      const hit = d => face && b.x0 < face.x1 && b.x1 > face.x0 && b.y0 + d < face.y1 && b.y1 + d > face.y0;
      const ds = Z.filter(([u, v]) => v - u >= h + 2 * m).map(([u, v]) => Math.min(Math.max(b.y0, u + m), v - m - h) - b.y0).filter(d => !hit(d)).sort((x, y) => Math.abs(x) - Math.abs(y));
      return ds.length ? ds[0] : 0;
    }
    return 0;
  };
  // One caption can begin before the page and end after it. Give that phrase one
  // stable reading area. When the chin leaves too little room at the bottom,
  // wrap the sentence in the wider clear column beside the presenter.
  function captionRoom(pages, start, end, safe, column, face, lineHeight) {
    const up = pages.filter(p => p.s < end && p.e > start);
    if (!up.length) return null;
    const top = Math.max(safe.y0, ...up.map(p => p.box.y1)) + 8;
    const right = column && safe.y1 > column.y0 ? Math.min(column.x0, safe.x1) : safe.x1;
    const bottom = safe.y1, left = safe.x0;
    const below = face ? Math.max(top, face.y1 + 8) : top;
    const preferred = up[0].split.y;
    if (face && bottom - below < lineHeight) {
      const sides = [[left, Math.min(right, face.x0 - 18)], [Math.max(left, face.x1 + 18), right]];
      const [a, b] = sides.sort(([a, b], [c, d]) => (d - c) - (b - a))[0];
      if (b - a >= 3 * lineHeight) return { left: a, right: b, top, bottom, preferred };
    }
    return { left, right, top: below < bottom ? below : top, bottom, preferred };
  }
  return { LEAD, holds, held, off, panels, edge, captionRoom, cleanAt, cleanModes };
});
