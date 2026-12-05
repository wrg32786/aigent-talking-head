// A brush word laid over a bold one leaves both of them readable. In Loop 4c HERE lay across more than half of BACK, and under the cap. The reels this style is
// taken from cover about four tenths of the bold word: on its lower part (CONTENT with CREATION), or thinner across its middle with a small line on its foot (GOOD,
// AFFORDABLE, MICROPHONE). That share is "reach" in the title sizes of the look (kit/fonts/faces.json, through kit/look.cjs). It runs in the overlay's page as a
// check of every frame (kit/word-checks.mjs), and in a test. Where a brush word meets the head is no matter of this check any more: the head goes in front
// of every word that lies on it (kit/head-front.cjs).
// In: every word on screen on every frame, the title sizes of the look, and how much ink a word has in a part of the frame
// Out: a flag for a brush word that covers more of the height of the word under it than the look has it
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.BrushCheck = make(); })(this, () => {
  // more: how much more of the word under it than the look it may cover. bands: how fine its height is looked at. ink: the share of a band that is brush ink.
  // last: the seconds it has to last
  const LIMIT = { more: 0.08, bands: 20, ink: 0.04, last: 0.25 }, FIX = {
    over: 'Let the brush word lie on the word under it at the size and place the look gives it: take its own size, place or lock off. If it still covers too much, the word under it is too short for a brush word: give that title none.',
  };
  function start({ fps = 24, sizes = {}, inFace = () => 0 } = {}) {
    const reach = +(sizes || {}).reach || 0.4, seen = new Map(), known = new Map(), hit = (k, t, o) => { const s = seen.get(k) || seen.set(k, { at: t, n: 0, ...o }).get(k); s.n++; s.to = t; };
    // how much of the height of the word under it the brush word's ink covers. Words that stand still are looked at once
    const covers = (q, kb) => { const k = [q.el, q.w, ...[q.box.x, q.box.y, q.box.w, kb.x0, kb.y0, kb.y1].map(Math.round)].join(); if (!known.has(k)) { const h = (kb.y1 - kb.y0) / LIMIT.bands, x0 = Math.max(kb.x0, q.box.x), x1 = Math.min(kb.x1, q.box.x + q.box.w); let n = 0; for (let i = 0; i < LIMIT.bands; i++) if (inFace(q, { x0, x1, y0: kb.y0 + i * h, y1: kb.y0 + (i + 1) * h }) > (x1 - x0) * h * LIMIT.ink) n++; known.set(k, n / LIMIT.bands); } return known.get(k); };
    function frame(n, t, L) {
      const els = new Map(); for (const q of L) if (q.kind === 'title' && q.stack && q.alpha > 0.9 && !q.part && !q.fx && !q.ring) (els.get(q.el) || els.set(q.el, []).get(q.el)).push(q);
      for (const [el, l] of els) {
        // the word under: the tallest letters. The brush word: one in another font that lies on it
        const top = l.reduce((a, b) => (b.box.px > a.box.px ? b : a)), K = l.filter(q => q.font === top.font && q.box.px >= top.box.px * 0.8), kb = { x0: Math.min(...K.map(q => q.box.x)), y0: Math.min(...K.map(q => q.box.y)), x1: Math.max(...K.map(q => q.box.x + q.box.w)), y1: Math.max(...K.map(q => q.box.y + q.box.h)) };
        for (const q of l.filter(q => q.font !== top.font)) {
          const b = q.box, o = { start: q.start, a: q.w, b: K.map(x => x.w).join(' ') }; if (!(b.x < kb.x1 && b.x + b.w > kb.x0 && b.y < kb.y1 && b.y + b.h > kb.y0) || kb.y1 - kb.y0 < 20) continue;
          const share = covers(q, kb); if (share > reach + LIMIT.more) hit(el + 'over' + q.w, t, { ...o, why: 'over', share });
        }
      }
    }
    const end = () => [...seen.values()].filter(s => s.n / fps >= LIMIT.last).map(s => ({ check: 'brush', at: +s.at.toFixed(2), end: +s.to.toFixed(2), words: [s.a, ...s.b.split(' ')], what: `the brush word "${s.a}" covers ${Math.round(s.share * 100)} percent of the height of "${s.b}", in the reels this style is from it is ${Math.round(reach * 100)}: neither reads well`, fix: FIX[s.why], start: s.start }));
    return { frame, end };
  }
  return { LIMIT, FIX, start };
});
