// A lockup's parts keep their ink apart (fleet 56, 35, 57; brief26 C6). In the two-doors v25 four script lines lay on the caps under them ("and the
// answers" on STOP SOUNDING), an inline script ran into its bold word ("with youLIVE"), and Mr Dafoe packed "Start for just" into "Startforjust":
// the parts were placed by their advance widths and boxes, and a script's loops reach past both, more so when it is tilted. Here every word is an
// ink box, measured in its own font (descenders and overhang counted) and turned by the tilt it is drawn at, and a partner line that touches the bold
// word moves away a little at a time until it is clear: down for a line under it, up for one above, out to the side for an inline one. A partner
// that cannot get clear within the room it may move is kept in R.touch, so the text check can say so. Runs in the overlay's page
// (kit/overlay-files.mjs brings it, kit/overlay.html lockup() calls it) and in a test.
// In:  R as kit/overlay.html lockup() builds it: { arr, heroes: [{ txt, font, track, size, x, y }], parts: [{ toks: [{ txt, dx, font?, track? }], font,
//      track, size, x, y, w, rot }] }; measure(font, track, text) -> { w, l, r, a, d } (canvas measureText: advance, ink left and right of the start,
//      ascent, descent); { gap } in em of the bold word
// Out: apart(R) moves R.parts in place and sets R.moved (steps) and R.touch ([{ i, px }]); touching(R) lists what meets; space() is the room
//      between two words of a face (its own space, or the wordSpace it needs); wordGap() the least ink gap between words set that way;
//      alpha() a part's see-through (heroAlpha, partnerAlpha); loopI() whether a script with a loop I must give a line to the other face
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.LockupRules = make(); })(this, () => {
  const GAP = { inline: 0.12, other: 0.03 }, STEP = 0.03, MOST = 1.2; // of the bold word's size; the step and the most a partner moves are of its own size
  const ink = (m, x, y) => ({ x0: x - m.l, x1: x + m.r, y0: y - m.a, y1: y + m.d });
  // a box turned by rot about (cx, cy), as the smallest upright box round it
  const turn = (b, rot, cx, cy) => { if (!rot) return b; const c = Math.cos(rot), s = Math.sin(rot), P = [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]].map(([x, y]) => [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c]);
    return { x0: Math.min(...P.map(p => p[0])), x1: Math.max(...P.map(p => p[0])), y0: Math.min(...P.map(p => p[1])), y1: Math.max(...P.map(p => p[1])) }; };
  // the bold lines are drawn centred on x; a partner's words from its left end, turned about its middle (kit/overlay.html partnerDraw)
  function inkBoxes(R, measure) {
    const heroes = R.heroes.map(h => { const m = measure(h.font, h.track || 0, h.txt); return ink(m, h.x - m.w / 2, h.y); });
    const parts = R.parts.map(p => p.toks.map(k => { const m = measure(k.font || p.font, k.track ?? p.track ?? 0, k.txt), b = ink(m, p.x + k.dx, p.y); return turn(b, p.rot || 0, p.x + p.w / 2, p.y); }));
    return { heroes, parts };
  }
  const meet = (a, b, g) => a.x0 < b.x1 + g && b.x0 < a.x1 + g && a.y0 < b.y1 + g && b.y0 < a.y1 + g;
  const sizeOf = R => Math.max(...R.heroes.map(h => h.size || 0), 1), gapOf = (R, gap) => (gap ?? (R.arr === 'inline' ? GAP.inline : GAP.other)) * sizeOf(R);
  // what meets: [{ i (the partner line), px (how far its words reach into the bold word's box) }]
  function touching(R, measure, gap) {
    const g = gapOf(R, gap), B = inkBoxes(R, measure), out = [];
    B.parts.forEach((l, i) => { let px = 0; for (const w of l) for (const h of B.heroes) if (meet(w, h, g)) px = Math.max(px, Math.min(w.x1, h.x1) - Math.max(w.x0, h.x0) + g, Math.min(w.y1, h.y1) - Math.max(w.y0, h.y0) + g); if (px > 0) out.push({ i, px: Math.round(px) }); });
    return out;
  }
  function apart(R, measure, { gap, most = MOST } = {}) {
    R.moved = 0; R.touch = []; if (!R.parts.length) return R;
    const g = gapOf(R, gap), hx = R.heroes.reduce((a, h) => a + h.x, 0) / R.heroes.length, hy = R.heroes.reduce((a, h) => a + h.y, 0) / R.heroes.length;
    R.parts.forEach((p, i) => {
      const side = R.arr === 'inline' ? [p.x + p.w / 2 < hx ? -1 : 1, 0] : [0, p.y > hy ? 1 : -1], st = Math.max(1, (p.size || 40) * STEP), n = Math.ceil(most / STEP);
      const hits = () => { const B = inkBoxes({ heroes: R.heroes, parts: [p] }, measure); return B.parts[0].some(w => B.heroes.some(h => meet(w, h, g))); };
      let k = 0; while (k < n && hits()) { p.x += side[0] * st; p.y += side[1] * st; k++; }
      R.moved += k; if (hits()) R.touch.push(touching({ ...R, parts: [p] }, measure, gap).map(x => ({ ...x, i }))[0] || { i, px: 1 });
    });
    // an inline lockup that grew wider stays centred on the bold word's line
    if (R.arr === 'inline' && R.moved) { const xs = [...R.heroes.flatMap(h => [h.x - h.w / 2, h.x + h.w / 2]), ...R.parts.flatMap(p => [p.x, p.x + p.w])], dx = 540 - (Math.min(...xs) + Math.max(...xs)) / 2; for (const q of [...R.heroes, ...R.parts]) q.x += dx; }
    return R;
  }
  // the room between two words of a face: its own space, or as much as it needs (faces.json wordSpace, in em: Mr Dafoe's letters overhang its space)
  const space = (measure, font, track, size, wordSpace = 0) => Math.max(measure(font, track, ' ').w + track, size * (+wordSpace || 0));
  function wordGap(measure, font, track, size, wordSpace, words) {
    let x = 0, last = null, least = Infinity; const sp = space(measure, font, track, size, wordSpace);
    for (const w of words) { const m = measure(font, track, w), b = { x0: x - m.l, x1: x + m.r }; if (last) least = Math.min(least, b.x0 - last.x1); last = b; x += m.w - track + sp; }
    return least;
  }
  // how see-through a part of a lockup is drawn (lockup heroAlpha, partnerAlpha: fleet 45): 0 to 1, anything else is whole
  const alpha = v => (+v > 0 && +v < 1 ? +v : 1);
  // a script whose capital I is a loop (faces.json capitalI, fleet 29: "AI" read "AQ" in Mr Dafoe) never sets a line with one: that line goes to the other face
  const loopI = (face, texts) => !!face && face.iloop === true && texts.some(x => /I/.test(String(x)));
  return { GAP, inkBoxes, touching, apart, space, wordGap, alpha, loopI };
});
