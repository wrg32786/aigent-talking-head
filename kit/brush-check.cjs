// A brush word laid over a bold one leaves both of them readable. In Loop 4c HERE lay across more than half of BACK, and under the cap. The reels this style is
// taken from cover about four tenths of the bold word: on its lower part (CONTENT with CREATION), or thinner across its middle with a small line on its foot (GOOD,
// AFFORDABLE, MICROPHONE). That share is "reach" in the title sizes of the look (kit/fonts/faces.json, through kit/look.cjs). It runs in the overlay's page as a
// check of every frame (kit/word-checks.mjs), and in a test. Where a brush word meets the head is no matter of this check any more: the head goes in front
// of every word that lies on it (kit/head-front.cjs).
// Loop 4d: IN THE / WOODS lay over WEEKS in thin letters, 45 percent as wide as it, and OWNS A ran out past JOB. Measured on the reel (DgX1p06g24W, 2026-12-05):
// CREATION is 101 percent as wide as CONTENT and AFFORDABLE 109 percent of GOOD, with strokes of 19 to 23 px in a 1080 frame (2 x ink / edge, the stroke width
// of a letter); IN THE was 12 px. So a brush line is also flagged when it is much narrower than the word under it, wider than it, thin, or of nearly its color.
// In: every word on screen on every frame, the title sizes of the look, how much ink a word has in a part of the frame, and (in the page, by itself) the stroke of a word
// Out: a flag for a brush word that covers more of the height of the word under it than the look has it, that is too narrow, too wide, thin or of its color
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.BrushCheck = make(); })(this, () => {
  // more: how much more of the word under it than the look it may cover. bands: how fine its height is looked at. ink: the share of a band that is brush ink.
  // last: the seconds it has to last
  // narrow, wide: the brush line against the width of the word under it (narrow counts while its letters are under small of the height of that word). stroke: the least stroke in px in a 1080 frame (the brush face of the reel draws
  // 10 px across the middle of a big word and 16 across the foot of one; the reel's own, heavier, 19 to 23). color: the least color difference (CIE76)
  const LIMIT = { more: 0.08, bands: 20, ink: 0.04, last: 0.25, narrow: 0.7, small: 0.6, wide: 1.12, stroke: 9, color: 30 }, FIX = {
    over: 'Let the brush word lie on the word under it at the size and place the look gives it: take its own size, place or lock off. If it still covers too much, the word under it is too short for a brush word: give that title none.',
    narrow: 'Let the brush line be one word, or two that fit, at the size the look gives it: take its own size off. If the word under it is too short for that, give the title a longer key word or no brush word.',
    wide: 'Let the brush line be its key word only, at the size the look gives it, or give the title a longer key word.',
    thin: 'Let the brush word be as wide as the word under it (one word, its own size off), or give the title a longer key word or no brush word.',
    color: 'Give the brush word the accent color of the palette, not one close to the color of the word under it.',
  };
  // the stroke width of a word as the page draws it: twice its ink over the pixels on its edge, at the size and scale it has. Only in the page
  const STROKE = new Map(), strokeOf = q => {
    const d = (q.d || [])[0]; if (!d || typeof document === 'undefined') return null; const k = d.font + '|' + d.s;
    if (!STROKE.has(k)) { try { const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true }); x.font = d.font; const m = x.measureText(d.s), w = Math.ceil(m.width) + 40, h = Math.ceil(m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) + 40; c.width = w; c.height = h; x.font = d.font; x.letterSpacing = d.ls || '0px'; x.textBaseline = 'alphabetic'; x.fillText(d.s, 20, 20 + m.actualBoundingBoxAscent);
      const a = x.getImageData(0, 0, w, h).data, ink = i => a[i * 4 + 3] > 128; let n = 0, e = 0; for (let y = 1; y < h - 1; y++) for (let i = y * w + 1; i < y * w + w - 1; i++) if (ink(i)) { n++; if (!ink(i - 1) || !ink(i + 1) || !ink(i - w) || !ink(i + w)) e++; } STROKE.set(k, e ? (2 * n) / e : null); } catch { STROKE.set(k, null); } }
    const s = STROKE.get(k); return s == null ? null : s * Math.hypot(d.m[2], d.m[3]);
  };
  const lab = h => { const v = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(c => (c > 0.04045 ? ((c + 0.055) / 1.055) ** 2.4 : c / 12.92)), f = t => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116), X = f((0.4124 * v[0] + 0.3576 * v[1] + 0.1805 * v[2]) / 0.95047), Y = f(0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]), Z = f((0.0193 * v[0] + 0.1192 * v[1] + 0.9505 * v[2]) / 1.08883); return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)]; };
  const apart = (a, b) => (/^#[0-9a-f]{6}$/i.test(a || '') && /^#[0-9a-f]{6}$/i.test(b || '') ? Math.hypot(...lab(a).map((v, i) => v - lab(b)[i])) : Infinity);
  // accent: the family of the brush face (the look's fonts), so a brush word as tall as the word under it is still the brush word
  function start({ fps = 24, sizes = {}, inFace = () => 0, stroke = strokeOf, accent = null, flips = [] } = {}) {
    const own = new Map((flips || []).filter(f => f && +f.overShare > 0).map(f => [+f.start, +f.overShare])), shareOf = q => [...own].find(([a]) => Math.abs(a - q.start) < 0.002)?.[1]; // a share the person asked for on that title
    const reach = +(sizes || {}).reach || 0.4, seen = new Map(), known = new Map(), hit = (k, t, o) => { const s = seen.get(k) || seen.set(k, { at: t, n: 0, ...o }).get(k); s.n++; s.to = t; };
    // how much of the height of the word under it the brush word's ink covers. Words that stand still are looked at once
    const covers = (q, kb) => { const k = [q.el, q.w, ...[q.box.x, q.box.y, q.box.w, kb.x0, kb.y0, kb.y1].map(Math.round)].join(); if (!known.has(k)) { const h = (kb.y1 - kb.y0) / LIMIT.bands, x0 = Math.max(kb.x0, q.box.x), x1 = Math.min(kb.x1, q.box.x + q.box.w); let n = 0; for (let i = 0; i < LIMIT.bands; i++) if (inFace(q, { x0, x1, y0: kb.y0 + i * h, y1: kb.y0 + (i + 1) * h }) > (x1 - x0) * h * LIMIT.ink) n++; known.set(k, n / LIMIT.bands); } return known.get(k); };
    function frame(n, t, L) {
      const els = new Map(); for (const q of L) if (q.kind === 'title' && q.stack && q.alpha > 0.9 && !q.part && !q.fx && !q.ring) (els.get(q.el) || els.set(q.el, []).get(q.el)).push(q);
      for (const [el, l] of els) {
        // the word under: the tallest letters. The brush word: one in another font that lies on it
        const fam = q => String(q.font || '').replace(/["']/g, '').trim(), bold = accent ? l.filter(q => fam(q) !== accent) : l, top = (bold.length ? bold : l).reduce((a, b) => (b.box.px > a.box.px ? b : a)), K = l.filter(q => q.font === top.font && q.box.px >= top.box.px * 0.8), kb = { x0: Math.min(...K.map(q => q.box.x)), y0: Math.min(...K.map(q => q.box.y)), x1: Math.max(...K.map(q => q.box.x + q.box.w)), y1: Math.max(...K.map(q => q.box.y + q.box.h)) };
        const on = l.filter(q => q.font !== top.font && q.box.x < kb.x1 && q.box.x + q.box.w > kb.x0 && q.box.y < kb.y1 && q.box.y + q.box.h > kb.y0); if (kb.y1 - kb.y0 < 20) continue;
        for (const q of on) {
          const o = { start: q.start, a: q.w, b: K.map(x => x.w).join(' ') }, share = covers(q, kb), R = shareOf(q) || reach; if (share > R + LIMIT.more) hit(el + 'over' + q.w, t, { ...o, why: 'over', share, reach: R });
          const px = stroke(q); if (px != null && px < LIMIT.stroke) hit(el + 'thin' + q.w, t, { ...o, why: 'thin', px });
          if (apart(q.color, top.color) < LIMIT.color) hit(el + 'color' + q.w, t, { ...o, why: 'color' });
        }
        // the brush line, all its words, against the width of the word under it
        if (on.length) { const line = (Math.max(...on.map(q => q.box.x + q.box.w)) - Math.min(...on.map(q => q.box.x))) / Math.max(1, kb.x1 - kb.x0), o = { start: on[0].start, a: on.map(q => q.w).join(' '), b: K.map(x => x.w).join(' '), line };
          // narrow only while it is small too: a short brush word as tall as the look lets it be over a long bold one (NOW over FREEDOM) reads well
          const tall = Math.max(...on.map(q => q.box.px)) / Math.max(1, top.box.px); if (line < LIMIT.narrow && tall < LIMIT.small) hit(el + 'narrow', t, { ...o, why: 'narrow' }); else if (line > LIMIT.wide) hit(el + 'wide', t, { ...o, why: 'wide' }); }
      }
    }
    const what = s => ({ over: `the brush word "${s.a}" covers ${Math.round(s.share * 100)} percent of the height of "${s.b}", in the reels this style is from it is ${Math.round((s.reach || reach) * 100)}: neither reads well`,
      narrow: `the brush line "${s.a}" is ${Math.round(s.line * 100)} percent as wide as "${s.b}", in the reels this style is from it is as wide as the word under it: it reads small and thin`,
      wide: `the brush line "${s.a}" is ${Math.round(s.line * 100)} percent as wide as "${s.b}": it runs out past the word under it`,
      thin: `the strokes of the brush word "${s.a}" are ${Math.round(s.px)} px, in the reels this style is from 19 to 23 and ${LIMIT.stroke} at the least: it is hard to read`,
      color: `the brush word "${s.a}" is nearly the color of "${s.b}" under it: it does not stand out` })[s.why];
    const end = () => [...seen.values()].filter(s => s.n / fps >= LIMIT.last).map(s => ({ check: 'brush', at: +s.at.toFixed(2), end: +s.to.toFixed(2), words: [...s.a.split(' '), ...s.b.split(' ')], what: what(s), fix: FIX[s.why], start: s.start }));
    return { frame, end };
  }
  return { LIMIT, FIX, start };
});
