// Check the brush title against the measured look and the legibility of each crossed letter.
// The reference brush lines span 101% (CREATION / CONTENT) and 109% (AFFORDABLE / GOOD).
// Their ink reaches about four tenths of the bold word's height, with 19 to 23 px strokes at 1080 wide.
// The head's foreground mask is checked separately by kit/head-front.cjs.
// In: every word on screen on every frame, the title sizes of the look, how much ink a word has in a part of the frame, and (in the page, by itself) the stroke of a word
// Out: a flag for a brush word that covers more of the height of the word under it than the legibility limit allows, that is too short for emphasis, too narrow, too wide, thin or of its color
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.BrushCheck = make(); })(this, () => {
  // Allow a little rounding at line ends. The overlap limit applies to each letter.
  const LIMIT = { overlap: 0.35, more: 0.08, bands: 20, ink: 0.04, last: 0.25, narrow: 0.7, small: 0.6, wide: 1.12, stroke: 9, strokeShare: .12, color: 30 }, FIX = {
    over: 'Move the brush down to the foot of the bold letters until each letter is readable.',
    reach: 'Reduce the brush overlap to the share chosen for this title.',
    height: 'Increase the brush size or give it a longer bold line so both words read at phone size.',
    narrow: 'Let the brush line be one word, or two that fit, at the size the look gives it: take its own size off. If the word under it is too short for that, give the title a longer key word or no brush word.',
    wide: 'Let the brush line be its key word only, at the size the look gives it, or give the title a longer key word.',
    weight: 'Increase the same-colour weight of the brush letters.',
    thin: 'Use a heavier brush face or increase the brush size.',
    color: 'Give the brush word the accent color of the palette, not one close to the color of the word under it.',
  };
  // the stroke width of a word as the page draws it: twice its ink over the pixels on its edge, at the size and scale it has. Only in the page
  const STROKE = new Map(), strokeOf = (q, stem = false) => {
    const d = (q.d || [])[0]; if (!d || typeof document === 'undefined') return null; const k = d.font + '|' + d.s + '|' + stem;
    if (!STROKE.has(k)) { try { const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true }); x.font = d.font; const m = x.measureText(d.s), w = Math.ceil(m.width) + 40, h = Math.ceil(m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) + 40; c.width = w; c.height = h; x.font = d.font; x.letterSpacing = d.ls || '0px'; x.textBaseline = 'alphabetic'; x.fillText(d.s, 20, 20 + m.actualBoundingBoxAscent);
      const a = x.getImageData(0, 0, w, h).data, ink = i => a[i * 4 + 3] > 128; let n = 0, e = 0; for (let y = 1; y < h - 1; y++) for (let i = y * w + 1; i < y * w + w - 1; i++) if (ink(i)) { n++; if (!ink(i - 1) || !ink(i + 1) || !ink(i - w) || !ink(i + w)) e++; } STROKE.set(k, stem ? StemWeight.pixels(a,w,h) : e ? (2 * n) / e : null); } catch { STROKE.set(k, null); } }
    const s = STROKE.get(k); return s == null ? null : s * Math.hypot(d.m[2], d.m[3]);
  };
  const caps = new Map();
  function capHeight(q) {
    const d = q.d?.[0];
    if (!d?.font || typeof document === 'undefined') return q.box.h;
    if (!caps.has(d.font)) {
      const ctx = document.createElement('canvas').getContext('2d');
      ctx.font = d.font;
      const h = ctx.measureText('H');
      caps.set(d.font, h.actualBoundingBoxAscent + h.actualBoundingBoxDescent);
    }
    return caps.get(d.font) * Math.hypot(d.m[2], d.m[3]);
  }
  const lab = h => { const v = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(c => (c > 0.04045 ? ((c + 0.055) / 1.055) ** 2.4 : c / 12.92)), f = t => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116), X = f((0.4124 * v[0] + 0.3576 * v[1] + 0.1805 * v[2]) / 0.95047), Y = f(0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]), Z = f((0.0193 * v[0] + 0.1192 * v[1] + 0.9505 * v[2]) / 1.08883); return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)]; };
  const apart = (a, b) => (/^#[0-9a-f]{6}$/i.test(a || '') && /^#[0-9a-f]{6}$/i.test(b || '') ? Math.hypot(...lab(a).map((v, i) => v - lab(b)[i])) : Infinity);
  // Count covered ink rows per glyph. A long word with one obscured letter
  // must not average that letter away. Both masks use the canvas transforms
  // of this frame, including the font, tracking and entrance.
  function coveredLetters(base, brush, readInk) {
    const b = base.box, r = { x0: b.x, y0: b.y, x1: b.x + b.w, y1: b.y + b.h };
    const z = Math.min(1, 360 / Math.max(b.w, b.h)), width = Math.min(360, Math.ceil((r.x1 - r.x0) * z));
    const gold = readInk(base, r, z), accent = readInk(brush, r, z);
    const height = gold.length / (4 * width);
    let rows = new Set(), hidden = new Set(), worst = 0;
    for (let x = 0; x <= width; x++) {
      let letter = false;
      for (let y = 0; x < width && y < height; y++) {
        const i = 4 * (y * width + x) + 3;
        if (gold[i] > 110) {
          letter = true; rows.add(y);
          if (accent[i] > 110) hidden.add(y);
        }
      }
      if (!letter && rows.size) {
        if (rows.size >= .3 * height) worst = Math.max(worst, hidden.size / rows.size);
        rows.clear(); hidden.clear();
      }
    }
    return worst;
  }

  const span = ws => Math.max(...ws.map(q => q.box.x + q.box.w)) - Math.min(...ws.map(q => q.box.x));
  function boldLines(words) {
    const lines = [];
    for (const word of words) {
      const same = lines.find(([q]) => Math.abs(word.box.y - q.box.y) < .5 * q.box.h);
      if (same) same.push(word); else lines.push([word]);
    }
    return lines;
  }
  function start({ fps = 24, sizes, inFace = () => 0, readInk, stroke = strokeOf, accent = null, stemRatio = null, stem = q => strokeOf(q,true), flips = [] } = {}) {
    const minCap = sizes?.minEmphasisCap ?? .8;
    const reach = sizes?.reach || .4;
    const shares = (flips || []).filter(f => f && +f.overShare > 0);
    const seen = new Map(), known = new Map(), hit = (k, t, o) => { const s = seen.get(k) || seen.set(k, { at: t, n: 0, ...o }).get(k); s.n++; s.to = t; };
    // Count horizontal bands containing brush ink, even where there is space between the bold glyphs.
    function bandShare(q, bounds) {
      const x0 = Math.max(bounds.x0, q.box.x), x1 = Math.min(bounds.x1, q.box.x + q.box.w);
      if (x1 <= x0 || q.box.y >= bounds.y1 || q.box.y + q.box.h <= bounds.y0) return 0;
      const h = (bounds.y1 - bounds.y0) / LIMIT.bands;
      const key = ['bands', q.el, q.w, ...[q.box.x, q.box.y, q.box.w, q.box.h, x0, x1, bounds.y0, bounds.y1].map(Math.round)].join();
      if (!known.has(key)) {
        let count = 0;
        for (let i = 0; i < LIMIT.bands; i++) {
          if (inFace(q, { x0, x1, y0: bounds.y0 + i*h, y1: bounds.y0 + (i+1)*h }) > (x1-x0)*h*LIMIT.ink) count++;
        }
        known.set(key, count / LIMIT.bands);
      }
      return known.get(key);
    }
    function covers(q, base) {
      const b = base.box, x0 = Math.max(b.x, q.box.x), x1 = Math.min(b.x + b.w, q.box.x + q.box.w);
      if (x0 >= x1 || q.box.y >= b.y + b.h || q.box.y + q.box.h <= b.y) return 0;
      const k = [q.el, q.w, base.w, ...[q.box, b].flatMap(box => [box.x, box.y, box.w, box.h].map(Math.round))].join();
      if (!known.has(k)) {
        const share = readInk && q.d && base.d ? coveredLetters(base, q, readInk)
          : bandShare(q, { x0, x1, y0: b.y, y1: b.y + b.h });
        known.set(k, share);
      }
      return known.get(k);
    }
    function frame(n, t, L) {
      const els = new Map(); for (const q of L) if (q.kind === 'title' && (q.stack || stemRatio>0 && accent) && q.alpha > 0.9 && !q.part && !q.fx && !q.ring) (els.get(q.el) || els.set(q.el, []).get(q.el)).push(q);
      for (const [el, l] of els) {
        // the word under: the tallest letters. The brush word: one in another font that lies on it
        const fam = q => String(q.font || '').replace(/["']/g, '').trim(), bold = accent ? l.filter(q => fam(q) !== accent) : l, top = (bold.length ? bold : l).reduce((a, b) => (b.box.px > a.box.px ? b : a)), K = l.filter(q => q.font === top.font && q.box.px >= top.box.px * 0.8), kb = { x0: Math.min(...K.map(q => q.box.x)), y0: Math.min(...K.map(q => q.box.y)), x1: Math.max(...K.map(q => q.box.x + q.box.w)), y1: Math.max(...K.map(q => q.box.y + q.box.h)) };
        const on = l.filter(q => q.font !== top.font && ((accent && fam(q) === accent) || q.box.x < kb.x1 && q.box.x + q.box.w > kb.x0 && q.box.y < kb.y1 && q.box.y + q.box.h > kb.y0)); if (kb.y1 - kb.y0 < 20) continue;
        for (const q of on) {
          const o = { start: q.start, a: q.w, b: K.map(x => x.w).join(' ') };
          const crossed = K.filter(b => b.box.y <= q.box.y + q.box.h && b.box.y + b.box.h >= q.box.y);
          const base = crossed.length ? crossed : boldLines(K).at(-1);
          const cap = capHeight(q), baseCap = Math.max(0, ...base.map(capHeight));
          const emphasis = fam(q) === accent || q.brushEmphasis !== false;
          if(emphasis && stemRatio>0 && (!accent || fam(q)===accent)) {
            const baseWeight=Math.max(...base.map(b=>stem(b)/Math.max(1,capHeight(b))));
            const brushWeight=stem(q)/Math.max(1,cap);
            if(baseWeight>0 && brushWeight>0 && brushWeight < .75*stemRatio*baseWeight)
              hit(el+'weight'+q.w,t,{...o,why:'weight',ratio:brushWeight/baseWeight,target:stemRatio});
          }
          if(!q.stack) continue;
          const target = +(shares.find(f => Math.abs(f.start - q.start) < .002)?.overShare ?? reach);
          const covered = bandShare(q, kb);
          if (covered > target + LIMIT.more) hit(el + 'reach' + q.w, t, { ...o, why: 'reach', share: covered, target });
          const share = Math.max(...K.map(base => covers(q, base)));
          if (share > LIMIT.overlap + 1e-6) hit(el + 'over' + q.w, t, { ...o, why: 'over', share });
          if (emphasis && cap + 1 < minCap * baseCap)
            hit(el + 'height' + q.w, t, { ...o, why: 'height', ratio: cap / baseCap });
          const least = Math.max(LIMIT.stroke, emphasis ? LIMIT.strokeShare * cap : 0);
          const px = stroke(q); if (px != null && px < least) hit(el + 'thin' + q.w, t, { ...o, why: 'thin', px, least });
          if (apart(q.color, top.color) < LIMIT.color) hit(el + 'color' + q.w, t, { ...o, why: 'color' });
        }
        // the brush line, all its words, against the width of the word under it
        if (on.length) {
          const widths = boldLines(K).map(span), width = span(on);
          const narrow = width / Math.max(1, Math.min(...widths)), wide = width / Math.max(1, Math.max(...widths));
          const o = { start: on[0].start, a: on.map(q => q.w).join(' '), b: K.map(x => x.w).join(' ') };
          const tall = Math.max(...on.map(q => q.box.px)) / Math.max(1, top.box.px);
          if (narrow < LIMIT.narrow && tall < LIMIT.small) hit(el + 'narrow', t, { ...o, line: narrow, why: 'narrow' });
          else if (!on[0].brushSeparate && !(on.length===1 && (on[0].brushEmphasis || flips.find(f=>f.start===on[0].start)?.speechBlock?.emph!=null)) && wide > LIMIT.wide) hit(el + 'wide', t, { ...o, line: wide, why: 'wide' });
        }
      }
    }
    const what = s => ({ over: `the brush word "${s.a}" covers ${Math.round(s.share * 100)} percent of a letter in "${s.b}". Keep the overlap within 35 percent so both words read`,
      reach: `the brush word "${s.a}" covers ${Math.round(s.share * 100)} percent of the height of "${s.b}", above the chosen reach of ${Math.round(s.target * 100)} percent`,
      height: `the brush word "${s.a}" has ${Math.round(100 * s.ratio)} percent of the cap height of "${s.b}". An emphasis word needs at least ${Math.round(100 * minCap)} percent`,
      narrow: `the brush line "${s.a}" is ${Math.round(s.line * 100)} percent as wide as "${s.b}", in the reels this style is from it is as wide as the word under it: it reads small and thin`,
      wide: `the brush line "${s.a}" is ${Math.round(s.line * 100)} percent as wide as "${s.b}": it runs out past the word under it`,
      weight: `the brush stems in "${s.a}" are ${Math.round(100*s.ratio/s.target)} percent of the reference proportion`,
      thin: `the strokes of the brush word "${s.a}" are ${Math.round(s.px)} px, below the ${Math.round(s.least)} px needed to read it at this size`,
      color: `the brush word "${s.a}" is nearly the color of "${s.b}" under it: it does not stand out` })[s.why];
    const end = () => [...seen.values()].filter(s => s.n / fps >= LIMIT.last).map(s => ({ check: 'brush', at: +s.at.toFixed(2), end: +s.to.toFixed(2), words: [...s.a.split(' '), ...s.b.split(' ')], what: what(s), fix: FIX[s.why], start: s.start }));
    return { frame, end };
  }
  return { LIMIT, FIX, start };
});
