// Place a single hero and its supporting words as one readable pile.
// In: ordered tokens, font measurements in the picked look, the safe frame, head and occupied boxes.
// Out: true when the whole phrase fits. Each placed token gets its baseline, size and ink box.
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.PilePhrase = make(); })(this, () => {
  const gap = 18;
  const width = row => row.reduce((w, k) => w + k.w + gap, -gap);
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

  // Short centered lines keep the first pair near the middle even before the rest is said.
  function rows(words, maxWidth) {
    const result = [];
    for (const word of words) {
      const row = result.at(-1);
      if (row && row.length < 3 && width(row) + gap + word.w <= maxWidth) row.push(word);
      else result.push([word]);
    }
    return result;
  }

  function place(tokens, { safe, head, behind, blocked, measure, sizeOf, tracking }) {
    const index = tokens.findIndex(k => k.key);
    if (index < 0 || tokens.length < 2 || tokens.filter(k => k.key).length !== 1) return false;
    if (tokens.some(k => k.e.at || k.e.place || k.e.angle || k.e.curve)) return false;
    const words = tokens.map(token => {
      const size = sizeOf(token);
      return { token, size, ...measure(token, size) };
    });
    const hero = words[index], maxWidth = Math.min(safe.x1 - safe.x0, Math.max(hero.w, (safe.x1 - safe.x0) * .65));
    // Each supporting block has a common left edge, so an unfinished line keeps its alignment as it builds.
    const blocks = [rows(words.slice(0, index), maxWidth), [[hero]], rows(words.slice(index + 1), maxWidth)];
    const lines = blocks.flatMap(block => {
      const blockWidth = Math.max(0, ...block.map(width));
      return block.map(row => ({ row, w: blockWidth, asc: Math.max(...row.map(k => k.asc)), desc: Math.max(...row.map(k => k.desc)) }));
    });
    const w = Math.max(...lines.map(l => l.w)), h = lines.reduce((v, l) => v + l.asc + l.desc + gap, -gap);
    const mid = (head.x0 + head.x1) / 2;
    const above = { ...safe, y1: Math.min(safe.y1, head.crown - gap) };
    const below = { ...safe, y0: Math.max(safe.y0, head.y1 + gap) };
    const bands = !behind && index === 0 ? [below, above] : [above, below];
    bands.push({ ...safe, x1: Math.min(safe.x1, head.x0 - gap) }, { ...safe, x0: Math.max(safe.x0, head.x1 + gap) });
    // Test the entire block at its preferred spot, and flush against any obstacle in the band.
    for (const band of bands) {
      for (let scale = Math.min(1, (band.x1-band.x0)/w, (band.y1-band.y0)/h); scale >= .45; scale *= .9) {
        const W = w * scale, H = h * scale;
        const xs = [clamp(mid - W/2, band.x0, band.x1 - W), ...blocked.flatMap(b => [b.x0 - gap - W, b.x1 + gap])];
        const anchorY = band === above ? band.y1 - H : band === below ? band.y0 : clamp(head.crown, band.y0, band.y1 - H);
        const ys = [anchorY, ...blocked.flatMap(b => [b.y0 - gap - H, b.y1 + gap])];
        for (const y of ys) for (const x of xs) {
          if (x < band.x0 - .01 || x + W > band.x1 + .01 || y < band.y0 - .01 || y + H > band.y1 + .01) continue;
          if (blocked.some(b => x < b.x1 && x + W > b.x0 && y < b.y1 && y + H > b.y0)) continue;
          let top = y;
          for (const line of lines) {
            let left = x + (W - line.w * scale) / 2;
            const baseline = top + line.asc * scale;
            for (const k of line.row) {
              const size = k.size * scale, m = measure(k.token, size);
              Object.assign(k.token, { x: left, y: baseline, size, track: tracking(k.token, size),
                w: m.w, asc: m.asc, al: true, box: [left, baseline - m.asc, left + m.w, baseline + m.desc] });
              left += (k.w + gap) * scale;
            }
            top += (line.asc + line.desc + gap) * scale;
          }
          return true;
        }
      }
    }
    return false; // the existing free-spot layout can still fit words around obstacles separately
  }
  return { place };
});
