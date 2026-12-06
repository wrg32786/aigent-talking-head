// Type sense, the colours of the words (ideas from Jim Krause, Visual Design, with Majid Nawaz, Typography Principle, and Craig and Scala): a reel's
// words keep one key colour and one accent, and the rest white, grey or black, because an accent has punch only among plain colours. One colour does
// one job through the whole reel: two that almost match look like a slip, not a choice. And two colours of about the same lightness never touch, however
// far apart their hues: the eye reads shapes by light and dark, so their edge blurs and buzzes.
// In:  els: the titles and captions on screen (onscreen.cjs elementsOf), each word with the colour it is drawn in
// Out: palette(els) [{ kind: 'near colours', at, end, a, b, d, wa, wb } (a the colour more words have, d how far apart) | { kind: 'many colours', at,
//      end, colors: [{ c, words }] } | { kind: 'same lightness', at, end, a, b, ca, cb, ratio }]; distance(a, b); LIMITS
'use strict';
const { plain } = require('../caption-look.cjs'), { lum, ratio } = require('../caption-contrast.cjs');
// seen, same: how far apart two colours look, on the scale of the judge (kit/studio/judge.mjs colorDistance): under 3 nobody sees it, over 14 it is
// another colour. In between they read as one colour gone wrong, and from 5 the eye sees that at a glance. hues: a key colour and one accent with a hue.
// lightness: two colours with a hue whose contrast is under this blur where they touch: red next to green or blue is 1.1 to 1.4, Studio's gold next to
// its red 2.3. touch: words of a title this many heights of the smaller one apart, or closer, touch
const LIMITS = { seen: 5, same: 14, hues: 2, lightness: 1.4, touch: 0.5 };
const HEX = /^#[0-9a-f]{6}$/i, rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)), W = 1080, H = 1920;
// the Lab distance the judge measures colours by, so a warning here and the judge's colour row mean the same distance
const lab = c => {
  const [r, g, b] = rgb(c).map(v => ((v /= 255) > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92)), f = v => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116);
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047), y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
};
const distance = (a, b) => { const p = lab(a), q = lab(b); return Math.round(Math.hypot(...p.map((v, i) => v - q[i]))); };
// how far apart two words of one title stand, in px: the bigger of the gaps across and down (under 0 when their boxes meet)
const gap = (p, q) => { const [a, b] = [p, q].map(w => ({ x0: w.box[0] * W, x1: (w.box[0] + w.box[2]) * W, y0: w.box[1] * H, y1: (w.box[1] + w.box[3]) * H })); return Math.max(b.x0 - a.x1, a.x0 - b.x1, b.y0 - a.y1, a.y0 - b.y1); };

function palette(els) {
  const out = [], by = new Map(), titles = (els || []).filter(e => e.kind === 'title');
  for (const e of (els || []).filter(x => x.kind === 'title' || x.kind === 'caption')) for (const w of e.rows.flatMap(r => r.words).filter(x => HEX.test(x.color || ''))) {
    const c = w.color.toLowerCase(), u = by.get(c) || by.set(c, { c, words: [], at: e.at, end: e.end }).get(c);
    u.words.push(w.w); u.at = Math.min(u.at, e.at); u.end = Math.max(u.end, e.end);
  }
  const l = [...by.values()].sort((p, q) => q.words.length - p.words.length);
  for (const [i, p] of l.entries()) for (const q of l.slice(i + 1)) {
    const d = distance(p.c, q.c); if (d > LIMITS.seen && d <= LIMITS.same) out.push({ kind: 'near colours', at: Math.min(p.at, q.at), end: Math.max(p.end, q.end), a: p.c, b: q.c, d, wa: p.words, wb: q.words });
  }
  // the colours with a hue, each with those that almost match it: one colour gone wrong is still one colour here
  const fam = [];
  for (const u of l.filter(x => !plain(x.c))) { const g = fam.find(f => f.some(v => distance(v.c, u.c) <= LIMITS.same)); if (g) g.push(u); else fam.push([u]); }
  if (fam.length > LIMITS.hues) out.push({ kind: 'many colours', at: Math.min(...fam.flat().map(u => u.at)), end: Math.max(...fam.flat().map(u => u.end)), colors: fam.map(f => ({ c: f[0].c, words: f.flatMap(u => u.words) })) });
  for (const e of titles) {
    const ws = e.words.filter(w => HEX.test(w.color || '') && !plain(w.color)), said = new Set();
    for (const [i, p] of ws.entries()) for (const q of ws.slice(i + 1)) {
      const [ca, cb] = [p.color, q.color].map(c => c.toLowerCase()), k = [ca, cb].sort().join(), r = ratio(lum(rgb(ca)), lum(rgb(cb)));
      if (said.has(k) || distance(ca, cb) <= LIMITS.same || r >= LIMITS.lightness || gap(p, q) > LIMITS.touch * Math.min(+p.px, +q.px)) continue;
      said.add(k); out.push({ kind: 'same lightness', at: e.at, end: e.end, a: p.w, b: q.w, ca, cb, ratio: +r.toFixed(2) });
    }
  }
  return out;
}

module.exports = { palette, distance, LIMITS };
