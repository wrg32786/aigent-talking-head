// Size and wrap sentence captions using the lowercase x of the face that draws them.
// In: the caption, its resolved type and available width, or the words recorded on each frame.
// Out: rows, font size and minimum layout scale; sustained runs under the floor for the storyboard judge.
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.CaptionFloor = make(); })(this, () => {
  const XH = 28; // pixels on the 1080 × 1920 canvas. Measurements and rationale in topics/judge.md.
  const sentence = style => ['classic', 'pill', 'hormozi', 'karaoke'].includes(style);
  const heights = new Map();
  let measure;
  function xHeight(font) {
    if (heights.has(font)) return heights.get(font);
    measure ||= document.createElement('canvas').getContext('2d');
    measure.font = font;
    const m = measure.measureText('x'), h = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
    if (document.fonts.status === 'loaded') heights.set(font, h);
    return h;
  }
  // Fit as before when it reads. Once the floor is reached, wrap whole words with their times.
  function layout({ words, font, preferred, width, caps, ctx }) {
    const printed = row => row.map(w => caps ? String(w[2]).toUpperCase() : w[2]).join(' ');
    const min = Math.ceil(XH * 100 / xHeight(font(100)));
    let size = Math.max(min, preferred);
    while (xHeight(font(size)) < XH) size++;
    ctx.save(); ctx.font = font(size); ctx.letterSpacing = '0px';
    const line = printed(words);
    while (size > min && ctx.measureText(line).width > width) {
      const next = Math.max(min, size - 4);
      if (xHeight(font(next)) < XH) break;
      size = next; ctx.font = font(size);
    }
    const rows = []; let row = [];
    for (const word of words) {
      if (row.length && ctx.measureText(printed([...row, word])).width > width) { rows.push(row); row = []; }
      row.push(word);
    }
    if (row.length) rows.push(row);
    ctx.restore();
    return { size, rows, least: XH / xHeight(font(size)) };
  }

  // Each layout belongs to one flip and its resolved font pairing.
  function lines(c, style, { ctx, font, width, room: page, themeSize, captionSize, light, words }) {
    if (c.capLayout) return c.capLayout;
    const pill = style === 'pill', plate = pill && light;
    const caps = style === 'hormozi' || style === 'karaoke';
    const factor = caps ? 1.25 : plate ? .95 : pill ? .86 : ({small: .66, medium: .85}[captionSize] || 1);
    const room = Math.min(caps ? 960 : plate ? 940 : pill ? 900 : 980, (page ? Math.min(width,page.right - page.left) : width) - (pill ? 90 : 12));
    const tokens = style === 'classic' ? c[2].split(/\s+/).filter(Boolean).map(w => [0, 0, w]) : words(c);
    const measured = layout({words: tokens, font, ctx, width: room, preferred: themeSize * factor, caps});
    const half = measured.rows.length * measured.size * (pill ? 1.65 : 1.25) / 2;
    const at = page && { x: (page.left + page.right) / 2,
      y: Math.max(page.top + half, Math.min(page.bottom - half, page.preferred)) };
    c.capLayout = { ...measured, at, rows: measured.rows.map((ws, i) => ({
      flip: [c[0], c[1], ws.map(w => w[2]).join(' '), 0, {...c[4], words: ws}],
      dy: (i - (measured.rows.length - 1) / 2) * measured.size * (pill ? 1.65 : 1.25)
    })) };
    return c.capLayout;
  }

  function drawn(q) {
    const d = q.d?.find(x => x.font && x.m);
    return d && xHeight(d.font) * Math.hypot(d.m[2], d.m[3]);
  }
  // A kinetic phrase can use several faces and sizes. Sample the settled parts of its
  // spoken words so an entrance can animate without setting the size of the whole phrase.
  function leastScale(c, tokens, samples, read) {
    const times = new Set(samples);
    for (const [a, z] of tokens) if (z > a) times.add(Math.min(c[1] - .001, a + .85 * (z - a)));
    const settled = new Map();
    for (const t of times) for (const q of read(c, t)) {
      const h = drawn(q);
      if (h > 0 && q.alpha >= .35) {
        const key = q.w + '|' + q.d[0].font;
        settled.set(key, Math.max(h, settled.get(key) || 0));
      }
    }
    return settled.size ? XH / Math.min(...settled.values()) : 0;
  }
  function start({ fps = 24, xh = drawn } = {}) {
    const runs = [], open = new Map();
    function frame(f, t, words) {
      for (const q of words) {
        if (!(q.kind === 'caption' || q.caption) || q.alpha < .35) continue;
        const h = xh(q);
        if (!(h > 0 && h < XH - .5)) continue;
        let r = open.get(q.el);
        if (!r || r.last < f - 1) {
          r = { first: f, last: f, height: h, words: new Set(), start: q.from, to: q.to };
          runs.push(r); open.set(q.el, r);
        }
        r.last = f; r.height = Math.min(r.height, h); r.words.add(q.w);
      }
    }
    const end = () => runs.filter(r => (r.last - r.first + 1) / fps >= .16 || (r.first / fps <= r.start + 1/fps && (r.last + 1)/fps >= r.to)).map(r => ({
      check: 'too small', at: +(r.first / fps).toFixed(2), end: +((r.last + 1) / fps).toFixed(2), words: [...r.words], start: r.start,
      what: `The caption "${[...r.words].join(' ')}" has a ${Math.round(r.height)} px x-height, below the ${XH} px floor.`,
      fix: 'Give the caption another row or move it to a clear part of the picture.'
    }));
    return { frame, end };
  }
  return { XH, sentence, lines, leastScale, start };
});
