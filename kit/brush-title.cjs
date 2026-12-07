// A brush over bold title (italic-over): which word lies over which, how big each one is and where it sits, and the capitals and colors of its reel. Plain numbers and
// words in and out, so it runs in the overlay's page (kit/overlay-files.mjs brings it) and in a test. The sizes, S, are "sizes" in kit/fonts/faces.json, the colors and
// capitals are the look's titleRoles (kit/studio/font-match.mjs). Both come through kit/look.cjs, and kit/title_fonts.py draws its pictures by the same ones.
// In: the words of a title, which of them is the key word, and the look's titleRoles and sizes
// Out: its rows, which row lies over the key word, and the size, place and color of each; thick() makes a thin brush face as heavy as the reels it is from;
//      sizes(S, title) the sizes with the title's own share when the person asked for one (overShare)
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.BrushTitle = make(); })(this, () => {
  // the colors of a title that names none: the key word's, and the word's over it. T: the titleRoles
  const colors = (title, T) => { const P = (T || {}).pair || {}; if (P.key) Object.assign(title, { color: title.color || P.key, stackColor: P.over }); };
  // the rows of a title: the key word (words a to z) and over it the brush line, the words after it. The rest stays small, above or below, in reading order.
  // As in the reel the style is from (CONTENT with CREATION, GOOD with AFFORDABLE), the brush line is one word, or two on one line: the first word next to the key
  // word that is not a small one (in, the, a), with the small ones before it when all of it fits across the key word (fits: at the least size the look gives a
  // brush word, kit/overlay.html measures it). Else that word alone, and the small ones are left out (skip: their places in words). In Loop 4d "IN THE / DUNES"
  // lay over WEEKS in three thin words. over: which row lies over the key word; every word is in a row, in order
  const SMALL = new Set('a an and as at by for from in into of on or our so the their them then to up we with my your his her its it is are was'.split(' ')), bare = w => String(w).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  function rows(words, a, z, fits = () => true) {
    const before = words.slice(0, a), after = words.slice(z + 1), key = words.slice(a, z + 1);
    // a brush word lies across the foot of the key word, as in the reels (CONTENT creation): it is a word said after it. With none, the words before stay small
    // over it and nothing hides it (lap1: YOU'RE, said before AWAY, lay across its top and middle and hid most of it)
    if (!after.length) return { rows: [before, key].filter(l => l.length), over: -1, skip: new Set() };
    const near = after.slice(0, 3); let k = near.findIndex(w => !SMALL.has(bare(w))); if (k < 0) k = 0;
    const all = near.slice(0, k + 1), whole = all.length <= 2 && fits(all), over = all, skip = new Set(all.map((_, i) => i).filter(i => !whole && i !== k).map(i => z + 1 + i));
    const list = [before, key, over, after.slice(all.length)].filter(l => l.length);
    return { rows: list, over: list.indexOf(over), skip };
  }
  // each word as its reel has it: capitals, the color of the word laid over, the font and color of the line under it. own(word): it was given a look by hand, which stays
  function dress(words, over, T, { title, font, color, own }) {
    const P = (T || {}).pair || {}, line = Math.max(over, words.find(w => w.key).li);
    for (const w of words) {
      const role = w.key ? 'hero' : w.ov ? 'accent' : w.li > line ? 'sub' : 'small'; if (((T || {}).caps || []).includes(role)) w.txt = w.txt.toUpperCase();
      if (role === 'accent' && P.over && !own(w)) w.e = { color: title.stackColor }; if (role === 'sub') { w.sub = w.ov = true; if (!own(w)) w.e = { font, color }; }
    }
  }
  // the font size at which a word is this wide, held between lo and hi of the key word's capitals, and never wider than wide: a brush line stays inside the key
  // word (in Loop 4d DOES A ran out past JOB). t: what it measures at 100 px, { w, asc, desc }, the height of its font's capitals (cap), and if it has any
  // (caps): a word with no tall letters is not blown up to look like one
  const tallOf = t => { const h = t.asc + (t.caps ? Math.max(0, t.desc) : 0); return t.caps ? h : Math.max(h, t.cap); };
  const size = (t, tall, lo, hi, wide, inside = true) => { const W = wide / Math.max(1, t.w), h = t.asc + (t.caps ? Math.max(0, t.desc) : 0), s = Math.max((lo * tall) / tallOf(t), Math.min((hi * tall) / h, W)); return 100 * (inside ? Math.min(W, s) : s); }; // inside: never wider (the brush line); the small line under it keeps its least size
  // can these words lie across the key word on one line, at the least size the look gives a brush word? tall, wide: the key word's capitals and width; over: as in size
  const fits = (S, { tall, wide, over }) => (((S.accent[0] + 0.04) * tall) / tallOf(over)) * over.w <= wide * 1.04;
  // fits() for rows(), from the page's own measure: meas(font, px, tracking, text) -> { w, asc, desc }. key: the key words, up(role): the look sets that role in capitals
  const measured = (S, meas, { key, keyFont, overFont, track = 0, up = () => false }) => {
    const K = up('hero') ? key.toUpperCase() : key, tall = meas(keyFont, 100, 0, 'H').asc, wide = meas(keyFont, 100, track * 100, K).w, cap = meas(overFont, 100, 0, 'H').asc;
    return l => { const t = up('accent') ? l.join(' ').toUpperCase() : l.join(' '); return fits(S, { tall, wide, over: { ...meas(overFont, 100, 0, t), cap, caps: /\p{Lu}/u.test(t) } }); };
  };
  // Preserve authored breaks within the bold phrase. If it would take an
  // oversized brush to span a single long row, balance it on two rows.
  function layoutRows(lines, a, z, S, meas, fonts) {
    const flat = lines.flat(), key = flat.slice(a, z + 1).join(' ');
    const plan = rows(flat, a, z, measured(S, meas, { ...fonts, key }));
    if (plan.over < 0 || a === z) return plan;
    let at = 0;
    const bold = lines.map(line => line.filter(() => { const i = at++; return i >= a && i <= z; })).filter(line => line.length);
    const width = ws => meas(fonts.keyFont, 100, fonts.track * 100, fonts.up('hero') ? ws.join(' ').toUpperCase() : ws.join(' ')).w;
    const ink = plan.rows[plan.over].filter((_, i) => !plan.skip.has(z + 1 + i)).join(' ');
    const over = meas(fonts.overFont, 100, 0, fonts.up('accent') ? ink.toUpperCase() : ink);
    const natural = over.w * S.accent[1] * meas(fonts.keyFont, 100, 0, 'H').asc / Math.max(1, over.asc + over.desc);
    if (bold.length === 1 && width(bold[0]) > natural * 1.5) {
      const line = bold.pop();
      let best = 1, least = Infinity;
      for (let i = 1; i < line.length; i++) {
        const gap = Math.abs(width(line.slice(0, i)) - width(line.slice(i)));
        if (gap < least) { least = gap; best = i; }
      }
      bold.push(line.slice(0, best), line.slice(best));
    }
    plan.rows.splice(plan.over - 1, 1, ...bold);
    plan.over += bold.length - 1;
    return plan;
  }
  // Fit the drawn brush to the shortest bold row. Preserve the font's shape.
  // An explicitly sized brush keeps its height and takes extra letter spacing.
  function emphasis(key, over, compact, title) {
    if (over < 1) return false;
    if (title.overShare > 0) return title.overShare >= .8;
    return !compact || key.filter(Boolean).length > 1;
  }
  function fitLines(lines, metrics, key, over, meas, fixedHeight, sizes, emphatic, gap) {
    if (over < 1) return;
    const base = metrics[over - 1], letters = lines[over - 1].flatMap(k => [...k.txt].filter(c => /[\p{L}\p{N}]/u.test(c)).map(c => meas(k.f, k.size, 0, c)));
    if (letters.length) base.depth = Math.min(...letters.map(m => sizes.overlap * (m.asc + m.desc) - m.desc));
    const shortest = Math.min(...metrics.filter((_, i) => key[i]).map(l => l.w));
    const row = metrics[over], words = lines[over], target = shortest * 1.035;
    if (!row.w) return;
    // A brush can span a short upper row and still read small against the row
    // it actually crosses. Measure H in the two faces: swashes and descenders
    // add height to a bounding box without making the capitals any larger.
    const cap = k => meas(k.f, k.size, 0, 'H').cap;
    const capScale = emphatic && !fixedHeight
      ? sizes.emphasisCap * Math.max(...lines[over - 1].map(cap)) / Math.max(1, ...words.map(cap)) : 1;
    const widest = Math.max(...metrics.filter((_, i) => key[i]).map(l => l.w));
    const spanScale = Math.max(1, target / row.w);
    const inside = widest * 1.04 / row.w;
    // If even the minimum readable capitals would overhang the bold line, put
    // the brush on its own line. Overall width is still fitted to the frame.
    row.separate = emphatic && !fixedHeight && inside < capScale * sizes.minEmphasisCap / sizes.emphasisCap;
    const grow = Math.max(spanScale, row.separate ? capScale : Math.min(capScale, inside));
    // A multi-row headline reserves a complete band for the accent, including its ink below the baseline.
    if (key.filter(Boolean).length > 1) row.separate = true;
    if (grow === 1) return;
    const gaps = words.reduce((n, k) => n + [...k.txt].length, 0) - 1;
    const scale = fixedHeight && gaps > 0 ? 1 : grow;
    const tracking = scale === 1 ? (target - row.w) / gaps : 0;
    let x = 0;
    row.asc = row.desc = 0;
    for (const k of words) {
      k.size *= scale;
      k.track = tracking;
      const m = meas(k.f, k.size, k.track, k.txt);
      k.w = m.w; k.asc = m.asc; k.dx = x;
      x += m.w + k.size * .24 + tracking;
      row.asc = Math.max(row.asc, m.asc); row.desc = Math.max(row.desc, m.desc);
    }
    row.w = words.at(-1).dx + words.at(-1).w;
  }
  // Initial brush and detail sizes, before fitting to the drawn rows. A long brush
  // with a detail line uses the more compact size from the look.
  const fit = (S, { tall, wide, over, under }) => { const m = under ? size(over, tall, S.reach - 0.04, S.reach + 0.04, wide * 1.04) : 0, mid = !!under && (m * over.w) / 100 >= wide * 0.7;
    return { mid, over: mid ? m : size(over, tall, S.accent[0] + 0.04, S.accent[1], wide * 1.04), under: under ? size(under, tall, S.sub[0] + 0.02, S.sub[1] - 0.01, wide * 0.6, false) : 0 }; };
  // Set the brush on the lowest third of the bold letters, including their
  // descenders. The following line clears the brush, whatever its color.
  function room(S, ls, key, over, i, apart) {
    if (over < 0) return null;
    const below = over > 0 && key[over - 1], K = ls[below ? over - 1 : over + 1];
    if (!K || !(below || key[over + 1])) return null;
    if (below && i === over - 1 && ls[over].separate) return K.asc * .06;
    if (i === (below ? over - 1 : over)) return -ls[i].desc - (K.depth ?? K.asc * (S.overlap ?? .30));
    if (below && i === over && ls[i + 1]) return ls[i + 1].asc * (apart ? .12 : .22);
    return null;
  }
  // Ink-to-ink leading, measured again whenever the whole headline is fitted to its available width or height.
  // A single bold row with an explicitly overlaid accent keeps that treatment.
  function leading(ls, key, over, i, preferred) {
    const next = ls[i+1];
    if (!next) return 0;
    if (preferred < 0 && !ls[over]?.separate && key.filter(Boolean).length === 1) return preferred;
    const cap = Math.max(ls[i].cap || ls[i].asc, next.cap || next.asc);
    return Math.max(preferred, cap * (over === i || over === i+1 ? .18 : .14));
  }
  // A title color can run down its letters, from the top of a capital to its foot: fills has the color and its stops, read off the letters of a reel. Every text
  // drawn in that color has it, in any entrance and on a curve. While words are only read (reading) they keep the one color they are named by
  function runs(proto, fills, reading) {
    const draw = proto.fillText; proto.fillText = function (text, x, y, max) {
      const was = this.fillStyle, run = !reading() && fills[was]; if (run) { const m = this.measureText('H'), g = this.createLinearGradient(0, y - m.actualBoundingBoxAscent, 0, y + m.actualBoundingBoxDescent); run.forEach((c, i) => g.addColorStop(i / (run.length - 1), c)); this.fillStyle = g; }
      draw.call(this, text, x, y, max); if (run) this.fillStyle = was;
    };
  }
  // behind the head a bold word tucks its foot behind the hair or cap. A brush word is thin: all of its title stays clear of the head. lines: how many the title
  // has, key: the line of the key word. Returns the line whose foot counts, and how far over the bare crown it stays, in heights of the key word
  const clear = (stack, lines, key) => (stack ? { li: lines - 1, up: 0.45 } : { li: key, up: 0.12 });
  // A thin brush reads light at reel size. In Loop 4e KEPT, MISSED and AWAY were a dry brush with strokes of 10 to 16 px, and the reel it copied draws 19 to 23
  // (kit/brush-check.cjs measures both the same way: twice the ink over the pixels on its edge). So the letters of a brush face are drawn heavier, in their own
  // color, by stroking their edge as well: weight, never an outline or a glow. How much: the least edge that brings the stroke, measured that way at the size it
  // is drawn, to BOLD of its cap height, and never more than MOST of it, so the shape and the rough edge of the face the reel matched stay. A heavy brush stays.
  // What was looked at first (2026-12-05): the OFL brush faces of Google Fonts (Protest Riot, Finger Paint, Knewave, Kaushan Script, Mansalva, Sedgwick Ave,
  // Caveat Brush); the heavy ones are no dry brush, and the face the reel matched has the right shape and is only thin. brush: the families to thicken
  // BOLD: the second reel of Loop 4e (DgX1p06g24W) has brush strokes of 19 to 23 px on capitals of about 110 to 130 px in its 1080 frame
  const BOLD = 0.17, MOST = 0.1;
  // measure(L): the stroke of the face drawn with an edge of L px. The least L that reaches the aim, found in halves
  function weight(measure, cap) {
    const want = BOLD * cap; let lo = 0, hi = MOST * cap; if (!(measure(0) < want)) return 0; if (measure(hi) < want) return hi;
    for (let k = 0; k < 8; k++) { const m = (lo + hi) / 2; if (measure(m) < want) lo = m; else hi = m; } return hi;
  }
  function thick(proto, brush) {
    const fams = new Set((brush || []).filter(Boolean)); if (!fams.size || typeof document === 'undefined') return;
    const draw = proto.fillText, known = new Map(), famOf = f => (String(f).match(/px\s+"?([^",]+)/) || [])[1];
    const width = font => { if (known.has(font)) return known.get(font); let L = 0;
      try { const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true }); x.font = font; const m = x.measureText('HAMBURG'), cap = x.measureText('H').actualBoundingBoxAscent, pad = Math.ceil(MOST * cap) + 20, w = Math.ceil(m.width) + 2 * pad, h = Math.ceil(m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) + 2 * pad;
        c.width = w; c.height = h; const measure = e2 => { x.clearRect(0, 0, w, h); x.font = font; x.fillStyle = x.strokeStyle = '#fff'; x.lineWidth = e2; x.lineJoin = 'round'; if (e2 > 0) x.strokeText('HAMBURG', pad, pad + m.actualBoundingBoxAscent); draw.call(x, 'HAMBURG', pad, pad + m.actualBoundingBoxAscent);
          const a = x.getImageData(0, 0, w, h).data, ink = i => a[i * 4 + 3] > 128; let n = 0, e = 0; for (let y = 1; y < h - 1; y++) for (let i = y * w + 1; i < y * w + w - 1; i++) if (ink(i)) { n++; if (!ink(i - 1) || !ink(i + 1) || !ink(i - w) || !ink(i + w)) e++; } return e ? (2 * n) / e : Infinity; };
        L = weight(measure, cap); } catch { /* no canvas: as it is */ }
      if (!document.fonts || document.fonts.check(font)) known.set(font, L); return L; }; // a face still loading is measured again
    proto.fillText = function (text, x, y, max) {
      const L = fams.has(famOf(this.font)) ? width(this.font) : 0, at = max === undefined ? [text, x, y] : [text, x, y, max];
      if (!(L > 0.5)) return draw.apply(this, at);
      const was = [this.strokeStyle, this.lineWidth, this.lineJoin, this.shadowColor]; this.strokeStyle = this.fillStyle; this.lineWidth = L; this.lineJoin = 'round'; this.strokeText(...at);
      this.shadowColor = 'rgba(0,0,0,0)'; draw.apply(this, at); [this.strokeStyle, this.lineWidth, this.lineJoin, this.shadowColor] = was; // the shadow once, from the heavier letters
    };
  }
  // A requested height changes the brush size. It leaves the overlap limit intact.
  const sizes = (S, o) => { const v = +((o || {}).overShare || 0); return v > 0 ? { ...S, reach: v, accent: [Math.max(0.2, v - 0.04), v + 0.04] } : S; };
  return { colors, rows, layoutRows, emphasis, fitLines, dress, fits, measured, fit, room, leading, clear, runs, thick, weight, sizes, BOLD, MOST };
});
