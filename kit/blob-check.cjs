// The blob check: are the letters clean, or did they run together? Every word on screen is drawn once more at its final size, with everything that is round its
// letters there (outline, shadow, glow, letter spacing), and compared with the letters as their font has them. It runs in the overlay's page next to
// kit/text-check.cjs (kit/render.mjs), and what it finds is one more flag in textflags.json: a storyboard with one is not ready, and the judge names it.
// In: the words of a page as they are drawn, with their font, size, outline, shadow and spacing
// Out: a flag for each word whose letters ran together, with why and what to do
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.BlobCheck = make(); })(this, () => {
  // fat: the letters against their font's own. open: how much of the room between their strokes (the hole of an o, the arms of an E) is left by what is round them.
  // joined: how much of a letter's height touches the next one, more than in the font. room: how much of the room between the strokes is 3 pixels wide or more at all.
  // thin: how much of the letters is lines under 3 pixels
  const LIMIT = { fat: 1.12, open: 0.55, joined: 0.1, room: 0.25, thin: 0.35 }, WHY = {
    fat: [w => `the letters of ${w} are thicker than their font has them`, 'Take the font as it is, or one that has a real bold. No bold on a font without one, and no stroke in the color of the letters.'],
    open: [w => `what is round the letters of ${w} fills their holes`, 'Take the outline and the glow off. Contrast comes from the color, the size and a calm place.'],
    joined: [w => `the letters of ${w} run into each other`, 'Give heavy letters the spacing of their font: no negative letter spacing.'],
    room: [w => `${w} is too small for such heavy letters: their holes close`, 'Make it bigger, or take a lighter font for small words.'],
    thin: [w => `the thin lines of ${w} are under 3 pixels, so they break up on a phone`, 'Make it bigger, or take a heavier font.'],
  };
  // two canvases on the page, so they draw as the page does. The second one never makes up a bold: there the letters are the font's own
  let K = null; const canvases = () => K || (K = [0, 1].map(i => { const c = document.head.appendChild(document.createElement('canvas')); if (i) c.style.fontSynthesisWeight = 'none'; return c.getContext('2d', { willReadFrequently: true }); }));
  const rgb = c => { const h = /^#([0-9a-f]{6})$/i.exec(c); return h ? [0, 2, 4].map(i => parseInt(h[1].slice(i, i + 2), 16)) : (String(c).match(/[\d.]+/g) || [255, 255, 255]).slice(0, 3).map(Number); };
  const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 90, r2 = v => Math.round(v * 100) / 100;
  const wipe = k => { k.setTransform(1, 0, 0, 1, 0, 0); k.clearRect(0, 0, k.canvas.width, k.canvas.height); k.shadowColor = 'transparent'; k.filter = 'none'; k.lineJoin = 'round'; };
  const set = (k, d, z, R, dx = 0) => { const [a, b, c, e, f, g] = d.m; k.setTransform(a * z, b * z, c * z, e * z, (f - R.x) * z, (g - R.y) * z); k.translate(dx, 0); k.font = d.font; k.letterSpacing = d.ls; k.textAlign = d.al; k.textBaseline = d.bl; };

  // d: what was drawn, [{ s, font, ls, al, bl, m: the transform, x, y, ink: its layers, [[line width, or 0 for the letters, color, shadow color, blur, x, y, filter]] }]
  function measure({ d, color }) {
    const [k, own] = canvases(), R = { x: 1e9, y: 1e9, X: -1e9, Y: -1e9 }, C = rgb(color); let px = 0; wipe(k);
    for (const q of d) {
      set(k, q, 1, { x: 0, y: 0 }); const e = k.measureText(q.s), [a, b, c, f, g, h] = q.m; px = Math.max(px, (e.actualBoundingBoxAscent + e.actualBoundingBoxDescent) * Math.hypot(c, f));
      for (const x of [q.x - e.actualBoundingBoxLeft, q.x + e.actualBoundingBoxRight]) for (const y of [q.y - e.actualBoundingBoxAscent, q.y + e.actualBoundingBoxDescent]) { const X = a * x + c * y + g, Y = b * x + f * y + h; R.x = Math.min(R.x, X); R.X = Math.max(R.X, X); R.y = Math.min(R.y, Y); R.Y = Math.max(R.Y, Y); }
    }
    R.x -= 3; R.y -= 3; const z = Math.min(1, 1100 / (R.X - R.x + 3), 700 / (R.Y - R.y + 3)), W = Math.ceil((R.X - R.x + 3) * z), H = Math.ceil((R.Y - R.y + 3) * z), N = W * H; px *= z; if (!(px >= 10) || !(N > 0)) return null;
    for (const c of [k, own]) { c.canvas.width = W; c.canvas.height = H; }
    const read = c => c.getImageData(0, 0, W, H).data, mask = c => { const D = read(c), m = new Uint8Array(N); for (let i = 0; i < N; i++) m[i] = D[i * 4 + 3] > 127 ? 1 : 0; return m; };
    const draw = (round, use) => { wipe(k); for (const q of d) for (const l of q.ink || []) { const [w, col, sc, sb, sx, sy, fl] = l; if (!use(w, col, l === q.ink.find(x => !x[0]))) continue; set(k, q, z, R); if (round) { k.shadowColor = sc; k.shadowBlur = sb * z; k.shadowOffsetX = sx * z; k.shadowOffsetY = sy * z; k.filter = fl; } k.fillStyle = k.strokeStyle = col; k.lineWidth = w; if (w) k.strokeText(q.s, q.x, q.y); else k.fillText(q.s, q.x, q.y); } };
    wipe(own); for (const q of d) { set(own, q, z, R); own.fillText(q.s, q.x, q.y); } const M = mask(own); // the letters as the font has them
    draw(false, (w, col, fill) => (w ? near(rgb(col), C) : fill)); const F = mask(k); // as they are drawn, with a stroke only when it has their color
    draw(true, () => true); const A = read(k), full = p => A[p * 4 + 3] > (near([A[p * 4], A[p * 4 + 1], A[p * 4 + 2]], C) ? 115 : 178); // everything. Filled: 70 percent of the picture behind is gone there, or 45 percent for a color like the letters'
    // the room between two strokes, side by side or one over the other
    const G = new Uint8Array(N), far = px * 0.45;
    for (const [n, len, at] of [[H, W, (y, x) => y * W + x], [W, H, (x, y) => y * W + x]]) for (let i = 0; i < n; i++) for (let j = 0, last = -1e9; j < len; j++) if (M[at(i, j)]) { if (j - last > 1 && j - last <= far) for (let q = last + 1; q < j; q++) G[at(i, q)] = 1; last = j; }
    const inside = (p, ok) => ok(p) && ok(p - 1) && ok(p + 1) && ok(p - W) && ok(p + W), solid = p => M[p], free = p => G[p], open = p => G[p] && !full(p); let ink = 0, drawn = 0, kept = 0, gap = 0, room = 0, left = 0;
    for (let p = W; p < N - W; p++) { drawn += F[p]; if (M[p]) { ink++; if (inside(p, solid) || inside(p - 1, solid) || inside(p + 1, solid) || inside(p - W, solid) || inside(p + W, solid)) kept++; } if (G[p]) { gap++; if (inside(p, free)) { room++; if (inside(p, open)) left++; } } }
    return { px: Math.round(px), n: d.reduce((a, q) => a + [...q.s].filter(ch => ch.trim()).length, 0), fat: r2(drawn / Math.max(1, ink)), open: r2(room ? left / room : 1), joined: r2(joined(d, z, R, px, mask)), room: r2(gap > px * px * 0.02 ? room / gap : 1), thin: r2(1 - kept / Math.max(1, ink)) };
  }
  // every second letter on a canvas of its own, a pixel bigger all round: where the two meet, letters touch. Once as they are set, once as the font sets them.
  // shortcut: words on a curve are drawn letter by letter with no spacing written down, so tight ones pass there. Write it down (overlay.html bend) when that shows
  function joined(d, z, R, px, mask) {
    const [k, own] = canvases(), L = []; let i = 0;
    for (const q of d) {
      set(k, q, 1, { x: 0, y: 0 }); const T = [...q.s], ls = parseFloat(q.ls) || 0, w = k.measureText(q.s).width, x0 = q.al === 'center' ? q.x - w / 2 : q.al === 'right' || q.al === 'end' ? q.x - w : q.x; if (T.length > 1) i = 0;
      T.forEach((ch, n) => { if (ch.trim()) L.push({ q: { ...q, al: 'left' }, ch, x: T.length > 1 ? x0 + k.measureText(T.slice(0, n).join('')).width : x0, apart: -ls * i, odd: i % 2 }); i++; });
    }
    if (L.length < 2 || !L.some(l => l.apart > 0.5)) return 0;
    const touch = natural => {
      for (const [c, odd] of [[k, 0], [own, 1]]) { wipe(c); c.fillStyle = c.strokeStyle = '#000'; for (const l of L) if (l.odd === odd) { set(c, l.q, z, R, natural ? l.apart : 0); c.lineWidth = 2 / Math.max(0.05, z * Math.hypot(l.q.m[0], l.q.m[1])); c.fillText(l.ch, l.x, l.q.y); c.strokeText(l.ch, l.x, l.q.y); } }
      const a = mask(k), b = mask(own); let n = 0; for (let p = 0; p < a.length; p++) n += a[p] & b[p]; return n / (px * 3 * (L.length - 1));
    };
    const font = touch(true); return font > 0.05 ? 0 : touch(false) - font; // a script's letters join by themselves
  }
  // what is wrong with what was measured: the limit it is over, or null
  // one thin letter alone (an "I" of a small line) is a stem a dozen pixels wide: one pixel of rounding is more than the limit, so it is not judged for thickness
  const wrong = m => m && (m.fat > LIMIT.fat && !(m.n === 1 && m.px < 90) ? 'fat' : m.open < LIMIT.open ? 'open' : m.joined > LIMIT.joined ? 'joined' : m.room < LIMIT.room ? 'room' : m.thin > LIMIT.thin ? 'thin' : null);

  // every word once, as it stands when it is all there and still. frame() takes what the text check takes
  function start() {
    const seen = new Map();
    function frame(f, t, L) {
      for (const q of L) {
        if (!['title', 'caption', 'scene'].includes(q.kind) || q.ring || q.part || !(q.d || []).length || (q.kind === 'scene' && q.box.px < 40)) continue; // the small print of a scene is part of its picture
        const id = q.el + '|' + q.d.map(d => d.s).join('|'); let s = seen.get(id); if (!s) seen.set(id, s = { q, at: t, words: new Set() }); s.to = t; s.words.add(q.w);
        if (q.alpha > 0.94) { if (Math.abs((s.px || 0) - q.box.px) <= 1) s.still = q; s.px = q.box.px; }
      }
    }
    function end() {
      const out = new Map();
      for (const s of seen.values()) {
        const why = s.still && wrong(measure(s.still)); if (!why) continue; const id = s.q.el + why, o = out.get(id) || { why, at: s.at, to: s.to, words: [], start: s.q.start };
        out.set(id, { ...o, at: Math.min(o.at, s.at), to: Math.max(o.to, s.to), words: [...new Set([...o.words, ...s.words])] });
      }
      return [...out.values()].sort((a, b) => a.at - b.at).map(o => ({ check: 'blob', at: r2(o.at), end: r2(o.to), words: o.words, what: WHY[o.why][0](`"${o.words.join(' ')}"`), fix: WHY[o.why][1], start: o.start }));
    }
    return { frame, end };
  }
  return { start, measure, wrong, LIMIT };
});
