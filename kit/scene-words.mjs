// The words on a scene's page (kit/scenes.cjs) at one moment, as they are drawn: an agent's scene is a picture to the overlay, so
// without this nobody saw that its letters were stretched, or lay on other letters. Runs inside the page (kit/studio/broll-make.mjs).
// [{ w, font, ls, color, a: how solid, d: [[text, a, b, c, d, e, f], ...], ink }] d: each piece of the word with the transform that
// puts its left end and baseline on the page, so the text check can draw the same letters again (kit/text-check.cjs). ink: what is
// round them, as kit/blob-check.cjs reads it: the shadows, the letters, the stroke
export function pageWords() {
  const out = [], cv = document.createElement('canvas').getContext('2d'), r = v => Math.round(v * 1000) / 1000;
  const up = (el, f) => { for (let e = el; e && e.nodeType === 1; e = e.parentElement) f(e, getComputedStyle(e)); };
  const fontOf = s => `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`, cased = (t, s) => (s.textTransform === 'uppercase' ? t.toUpperCase() : s.textTransform === 'lowercase' ? t.toLowerCase() : t);
  // what of the box is left after everything round it that cuts things off (the edge of the page is for the check itself)
  const clipOf = (el, b) => { let B = { l: b.left, t: b.top, r: b.right, b: b.bottom }; const cut = (l, t, q, u) => { B = { l: Math.max(B.l, l), t: Math.max(B.t, t), r: Math.min(B.r, q), b: Math.min(B.b, u) }; };
    up(el, (e, s) => { const q = e.getBoundingClientRect(); if (e !== document.body && e !== document.documentElement && /hidden|clip|auto|scroll/.test(s.overflow + s.overflowX + s.overflowY) && !(e instanceof SVGElement)) cut(q.left, q.top, q.right, q.bottom);
      const m = /^inset\(([^)]*?)(?: round .*)?\)$/.exec(s.clipPath || ''); if (m) { const v = m[1].trim().split(/\s+/), p = (x, n) => (/%$/.test(x) ? parseFloat(x) / 100 * n : parseFloat(x) || 0), [a, b2 = a, c = a, d = b2] = v; cut(q.left + p(d, q.width), q.top + p(a, q.height), q.right - p(b2, q.width), q.bottom - p(c, q.height)); } });
    const all = (b.right - b.left) * (b.bottom - b.top); return all > 0 ? Math.max(0, B.r - B.l) * Math.max(0, B.b - B.t) / all : 0; };
  // shortcut: shadows and blur made with a CSS filter are not read. Add them when a scene uses one on its words
  const inkOf = (s, ink, svg, z) => {
    const shadows = (s.textShadow === 'none' ? '' : s.textShadow).split(/,(?![^(]*\))/).map(x => /^\s*(\S.*?\)|\S+) (-?[\d.]+)px (-?[\d.]+)px ([\d.]+)px/.exec(x)).filter(Boolean).map(m => [0, ink, m[1], m[4] * z, m[2] * z, m[3] * z, 'none']);
    const w = parseFloat(svg ? s.strokeWidth : s.webkitTextStrokeWidth) || 0, col = svg ? s.stroke : s.webkitTextStrokeColor, line = w && !/^(none|transparent|rgba\(.*, 0\))$/.test(col) ? [[w, col, 'transparent', 0, 0, 0, 'none']] : [], fill = shadows.length ? shadows : [[0, ink, 'transparent', 0, 0, 0, 'none']];
    return /^stroke/.test(s.paintOrder) ? [...line, ...fill] : [...fill, ...line]; };
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const el = n.parentElement; if (!el || !n.data.trim() || /^(style|script|title|desc)$/i.test(el.tagName)) continue;
    const s = getComputedStyle(el); let a = 1, M = new DOMMatrix(); if (s.visibility === 'hidden' || s.display === 'none') continue;
    up(el, (e, q) => { a *= +q.opacity; const L = new DOMMatrix(); if (q.rotate && q.rotate !== 'none') L.rotateSelf(0, 0, parseFloat(q.rotate)); if (q.scale && q.scale !== 'none') { const [x, y = x] = q.scale.split(' ').map(Number); L.scaleSelf(x, y); } if (q.transform !== 'none') L.multiplySelf(new DOMMatrix(q.transform)); M = L.multiply(M); });
    const svg = el instanceof SVGElement && el.getNumberOfChars ? el : null, ink = svg ? s.fill : s.webkitTextFillColor || s.color; if (a < 0.02 || /^(none|transparent|rgba\(.*, 0\))$/.test(ink)) continue;
    cv.font = fontOf(s); cv.letterSpacing = s.letterSpacing === 'normal' ? '0px' : s.letterSpacing;
    // SVG text can be squeezed to a length of its own (textLength): how wide its letters are against how wide the font has them
    const all = svg ? [...Array(svg.getNumberOfChars()).keys()] : [], at = i => svg.getStartPositionOfChar(i), run = svg ? all.reduce((q, i) => { const e = svg.getEndPositionOfChar(i), b = at(i); return q + Math.hypot(e.x - b.x, e.y - b.y); }, 0) : 0;
    const C = svg && svg.getScreenCTM(), gx = svg && svg.textLength && svg.getAttribute('textLength') && svg.lengthAdjust.baseVal === 2 ? run / Math.max(1, cv.measureText(cased(n.data.trim(), s)).width) : 1;
    for (const m of n.data.matchAll(/\S+/g)) {
      const w = cased(m[0], s); let d, box;
      if (svg) {
        const off = svg.textContent.indexOf(n.data) + m.index, lead = svg.textContent.slice(0, off).replace(/^\s+/, '').length; // the spaces before the first letter are no characters of it
        d = [...w].map((ch, k) => { const i = Math.min(all.length - 1, lead + k); if (i < 0) return null; const p = at(i), T = new DOMMatrix([C.a, C.b, C.c, C.d, C.e, C.f]).translate(p.x, p.y).rotate(svg.getRotationOfChar(i)).scale(gx, 1); return [ch, T.a, T.b, T.c, T.d, T.e, T.f].map((v, q) => (q ? r(v) : v)); }).filter(Boolean); if (!d.length) continue;
        const bs = d.map((_, k) => { const e = svg.getExtentOfChar(Math.min(all.length - 1, lead + k)), P = [[e.x, e.y], [e.x + e.width, e.y + e.height]].map(([x, y]) => [C.a * x + C.c * y + C.e, C.b * x + C.d * y + C.f]); return P; }).flat(); box = { left: Math.min(...bs.map(p => p[0])), right: Math.max(...bs.map(p => p[0])), top: Math.min(...bs.map(p => p[1])), bottom: Math.max(...bs.map(p => p[1])) };
      } else {
        const R = document.createRange(); R.setStart(n, m.index); R.setEnd(n, m.index + m[0].length); box = R.getBoundingClientRect(); if (box.width < 1 || box.height < 1) continue;
        // a word in perspective has no flat transform: it is drawn in its own box, in its own shape (a title on a wall read as letters on letters)
        const z = cv.measureText(w), k = M.is2D ? 0 : Math.min(box.width / z.width, box.height / (z.fontBoundingBoxAscent + z.fontBoundingBoxDescent)), T = new DOMMatrix([...(k ? [k, 0, 0, k] : [M.a, M.b, M.c, M.d]), (box.left + box.right) / 2, (box.top + box.bottom) / 2]).translate(-z.width / 2, (z.fontBoundingBoxAscent - z.fontBoundingBoxDescent) / 2);
        d = [[w, ...[T.a, T.b, T.c, T.d, T.e, T.f].map(r)]];
      }
      const v = clipOf(el, box); if (v < 0.3) continue;
      out.push({ w, font: cv.font, ls: cv.letterSpacing, color: ink, a: r(a), d, ink: inkOf(s, ink, svg, Math.hypot(d[0][3], d[0][4])) });
    }
  }
  return out;
}
