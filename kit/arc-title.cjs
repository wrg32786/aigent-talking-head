// A title on a curve: centered over the head, the same on both sides, and no letter so steep that the words run up the picture. When it cannot be that and still be
// big enough to read, it is no curve: the same words are set straight (kit/overlay.html). Plain numbers in and out, so it runs in the overlay's page and in a test.
// In: the words with the width of each letter at a size, the head, the line over the person (kit/outline.py) and the safe area
// Out: where each letter sits and how it leans, or null
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.ArcTitle = make(); })(this, () => {
  // lean: the steepest a letter stands, in degrees. min: how big the key word is at least, at 1080 wide. key: how much bigger it is than the others
  const LIMIT = { lean: 42, min: 92, key: 1.25, gap: 0.3, lift: 26 }, rad = d => d * Math.PI / 180;

  // letters(size): [[width of each letter] per word] at that size, with the key word as big as it is set. keyed: is there a key word
  // head: { x0, x1, y0, crown }. line: [[x, y]] over hair, hat and shoulders, or null. safe: { x0, x1, y0, y1 }
  function lay({ letters, keyed = true, head, line = null, safe, max = 136 }) {
    const mid = (head.x0 + head.x1) / 2, hw = (head.x1 - head.x0) / 2, half = rad(LIMIT.lean);
    for (let s = max; s * (keyed ? LIMIT.key : 1) >= LIMIT.min; s -= 4) {
      const W = letters(s), tall = s * (keyed ? LIMIT.key : 1) * 0.8, L = W.reduce((a, w) => a + w.reduce((x, y) => x + y, 0), 0) + (W.length - 1) * s * LIMIT.gap;
      // as round as the head allows, and never steeper at its ends than a letter may stand. A very short title keeps a little of the curve
      const r = Math.max(hw * 1.7, L / (2 * half)), end = L / (2 * r), reach = r * Math.sin(end) + tall * 0.35; if (mid - reach < safe.x0 || mid + reach > safe.x1) continue;
      let top = Math.min(head.crown, head.y0) - LIMIT.lift; const at = u => { const f = u / r; return [mid + r * Math.sin(f), top + r * (1 - Math.cos(f)), f]; };
      // clear of hair, hat and shoulders all along
      if (line) { let up = 0; for (let u = -L / 2; u <= L / 2; u += 12) { const [x, y] = at(u), p = line.reduce((b, q) => (!b || Math.abs(q[0] - x) < Math.abs(b[0] - x) ? q : b), null); if (p && Math.abs(p[0] - x) < 40 && Math.abs(x - mid) < hw * 2.2) up = Math.max(up, y - p[1]); } top -= Math.min(up, hw); }
      if (top - tall < safe.y0) continue;
      let u = -L / 2; return { size: s, words: W.map(w => { const g = w.map(cw => { const [x, y, an] = at(u + cw / 2); u += cw; return { x, y, an }; }); u += s * LIMIT.gap; return g; }) };
    }
    return null;
  }
  // the same words straight: the key word on a line of its own, small words before and after it
  const straight = (text, key) => { const T = String(text).split(/[\s|]+/).filter(Boolean), bare = w => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''), K = String(key || '').split(/\s+/).map(bare).filter(Boolean), i = K.length ? T.findIndex((_, i) => K.every((k, n) => bare(T[i + n] || '') === k)) : -1; return i < 0 ? T.join(' ') : [T.slice(0, i), T.slice(i, i + K.length), T.slice(i + K.length)].filter(l => l.length).map(l => l.join(' ')).join('|'); };
  return { LIMIT, lay, straight };
});
