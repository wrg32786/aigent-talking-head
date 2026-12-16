// The layout of a title the agent gave no place, in AI-first mode: the lines down to the big word stand tight over the head, the big word as big as it can be with its foot
// behind the crown (a title in front stands on it), and what comes after it goes on the chest, bigger there. It is the layout of an ad that was placed by hand, word by word.
// Stacked over the head as one block, three lines shrank to a third of the size the reference has.
// In:  is(): a title of the page (c[0] start, c[2] text with | between lines, c[4] the flip), captions.js, whether the agent placed it, its end
//      lay(): LT the words of each line and ls the lines, as kit/overlay.html phLay() builds them; { S the safe area, top its first line, right the edge left of the app's buttons,
//      face the head's box while the title is up, crown the top of the hair or hat, behind, size of the big word when it has one, measure(font, size, track, text), px(size name) }
// Out: is() whether it gets this layout; lay() sets size, place and box of every word and line; parts() the blocks over the head and on the chest, with the room a caption keeps
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.TitleTower = make(); })(this, () => {
  // px at 1080x1920: the small lines, the smallest they get, the big word and the least of it, the air between lines, a caption's distance
  const LEAD = 66, LEAST = 54, HERO = 250, HERO_LEAST = 90, GAP = 8, CLEAR = 90;
  const TUCK = 0.3, CHEST = 1.45, WIDE = 0.86; // how much of the big word is behind the crown; the chest lines to the small ones; the widest line, as a share of the frame
  const bare = t => String(t || '').toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '').trim(), sum = (l, f) => l.reduce((a, x) => a + f(x), 0);
  function is(c, caps, placed, end) {
    const o = c[4], F = caps.faceTrack, key = bare(o.key), lines = String(c[2]).split('|').map(bare);
    if (!caps.authoredPlan || !F || !o.wordEdit || o.stack || placed || !key || !lines.some(l => ` ${l} `.includes(` ${key} `))) return false;
    if (o.layer === 'behind' ? !o.ownPlace : o.layer !== 'front' || o.place) return false; // ownPlace: Studio's own (kit/word-edits.cjs), not an "above" of the agent's
    // the face is tracked while this title is up: lost there, nothing says where the head is
    return (F.zones || []).slice(Math.max(0, Math.floor(c[0] * F.fps)), Math.ceil(end * F.fps) + 1).some(z => z && z[4] > 0);
  }
  function lay(LT, ls, { S, top, right, face, crown, behind, size, measure, px }) {
    const kl = LT.reduce((a, r, i) => (r.some(k => k.key) ? i : a), 0), W = Math.min(S.x1 - S.x0, 1080 * WIDE), plain = LT.flat().find(k => !k.key && !k.e.font), xh = f => measure(f, 100, 0, 'x').asc || 50;
    // a script has small letters: as tall to the eye as the words round it
    const own = k => (k.e.font && plain ? Math.max(1, Math.min(1.9, (xh(plain.f) / xh(k.f)) * 1.15)) : 1);
    // a line at these sizes, no wider than max. Beside small words only the big word gives way: shrunk with it, they were too small to read
    const line = (r, want, max) => {
      const mix = r.some(k => k.key) && r.some(k => !k.key);
      const at = q => { let x = 0, asc = 0, desc = 0; const words = r.map((k, j) => { const s = want(k) * (mix && !k.key ? 1 : q), track = (k.track / k.size) * s, m = measure(k.f, s, track, k.txt), o = { k, size: s, track, w: m.w, asc: m.asc, dx: x }; asc = Math.max(asc, m.asc); desc = Math.max(desc, m.desc); x += m.w + (j < r.length - 1 ? s * (k.key ? 0.24 : 0.3) : 0); return o; }); return { words, w: x, asc, desc }; };
      let q = 1, L = at(1); for (let n = 0; n < 12 && L.w > max + 0.5; n++) { q *= mix ? Math.max(0.5, 1 - (L.w - max) / Math.max(1, sum(L.words.filter(o => o.k.key), o => o.w))) : max / L.w; L = at(q); }
      return L;
    };
    const put = (L, l, cx, y) => { Object.assign(l, { w: L.w, asc: L.asc, desc: L.desc, x: cx - L.w / 2, top: y - L.asc, y }); for (const o of L.words) Object.assign(o.k, { size: o.size, track: o.track, w: o.w, asc: o.asc, dx: o.dx, x: l.x + o.dx, y, box: [l.x + o.dx, y - L.asc, l.x + o.dx + o.w, y + L.desc] }); };
    const named = k => (k.e.size ? px(k.e.size) : 0);
    let lead = LEAD, hero = size || HERO, B, base;
    for (let n = 0; n < 60; n++) { // the small lines give way first, then the big word
      B = LT.slice(0, kl + 1).map(r => line(r, k => named(k) || (k.key ? hero : lead * own(k)), W)); const h = B[kl], wide = sum(h.words.filter(o => o.k.key), o => o.w);
      base = crown + (!behind ? -GAP - h.desc : wide > (face.x1 - face.x0) * 1.5 ? h.asc * TUCK : -GAP); // a short word stands on the crown: the head would hide most of it
      if (base - h.asc - sum(B.slice(0, kl), L => L.asc + L.desc + GAP) >= top || hero < HERO_LEAST) break; if (lead > LEAST) lead -= 3; else hero -= 8;
    }
    for (let i = kl, y = base; i >= 0; i--) { put(B[i], ls[i], 540, y); y = ls[i].top - GAP - (i ? B[i - 1].desc : 0); }
    // under the chin, clear of the app's buttons; many lines shrink until they end above the foot of the safe area
    const half = Math.min(540 - S.x0, right - 540), from = face.y1 + Math.max(60, (face.y1 - face.y0) * 0.4), rest = LT.slice(kl + 1), tail = c => rest.map(r => line(r, k => (named(k) || LEAD * CHEST * own(k)) * c, right - S.x0)), high = T => sum(T, L => L.asc + L.desc + GAP * 2);
    let T = tail(1); for (let c = 0.95; high(T) > S.y1 - from && c > 0.2; c *= 0.95) T = tail(c);
    let y = from; T.forEach((L, i) => { put(L, ls[kl + 1 + i], L.w <= half * 2 ? 540 : (S.x0 + right) / 2, y + L.asc); y += L.asc + L.desc + GAP * 2; });
  }
  function parts(words) { // a caption keeps a line's height clear of each block, or it reads as one more line of the title
    const kl = Math.max(...words.filter(k => k.key).map(k => k.li)), box = (r, i) => (f => f(...r.map(k => k.box[i]))); return [words.filter(k => k.li <= kl), words.filter(k => k.li > kl)].filter(r => r.length).map(r => ({ x0: box(r, 0)(Math.min), y0: box(r, 1)(Math.min) - CLEAR, x1: box(r, 2)(Math.max), y1: box(r, 3)(Math.max) + CLEAR }));
  }
  return { is, lay, parts, LEAD, LEAST, HERO, GAP, CLEAR };
});
