// What goes round the letters of titles and captions: a very soft shadow, and nothing else. Clean type gets its contrast from its color, its size and weight and a
// calm place in the picture. An outline or a glow is there only when the look has one (kit/look.cjs): the reel that is copied shows it in its frames, or the person
// asked for it. Then it is the only thing round the letters, and thin enough to leave their holes open (kit/blob-check.cjs measures that). A brush or a script never
// gets an outline. Runs in the overlay's page (kit/overlay-files.mjs brings it) and in a test.
// In: a canvas, a text with its size and place, and what the look has round its letters
// Out: the text drawn, with a soft shadow or the outline or glow of the look
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.TextInk = make(); })(this, () => {
  const LINE = { thin: [0.01, 3], thick: [0.015, 4] }; // of the font size, and the most it can be at 1080 wide
  const light = c => { const m = /^#([0-9a-f]{6})$/i.exec(String(c || '')); if (!m) return true; const n = parseInt(m[1], 16); return ((n >> 16) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114) > 140; };
  // how many pixels of outline show outside the letters
  const outline = (how, size) => { const l = LINE[how]; return l ? Math.max(1, Math.min(l[1], size * l[0])) : 0; };
  const hands = new Set(); // the families of brushes and scripts on the page
  const none = c => { c.shadowColor = 'transparent'; c.shadowBlur = c.shadowOffsetX = c.shadowOffsetY = 0; };
  // the outline under a text that is drawn next. With one there is no shadow
  function edge(c, how, size, text, x, y, color) { const w = outline(how, size); if (!w || [...hands].some(f => c.font.includes(f))) return; none(c); const was = [c.strokeStyle, c.lineWidth, c.lineJoin]; c.strokeStyle = color || '#000'; c.lineWidth = w * 2; c.lineJoin = 'round'; c.strokeText(text, x, y); [c.strokeStyle, c.lineWidth, c.lineJoin] = was; }
  // how: none, soft (what every text has), or strong, a wide one that somebody asked for. ink: the color of the letters. A small light word (a caption, the
  // small line of a title, under SMALL px) gets a darker soft shadow by itself, as the reel copied in Loop 4d has under its small gold captions: with the plain
  // one "for internet back at base" in gold on a beige shirt could not be read. Dark letters and big ones keep the plain one
  const SMALL = 72;
  // which shadow a word gets, in order: none on a colour card (flat ink), soft on a moment the legibility pass boosted (kit/reel.cjs), the title's own
  // (or a shade pinned to a word, kit/word-edits.cjs), then the reel's captionShadow: none there takes it off every caption and title (fleet 2). undefined is the default
  const how = ({ flat, boost, own, look } = {}) => (flat ? 'none' : boost ? 'soft' : own || (look === 'none' ? 'none' : undefined));
  function shadow(c, size, how, ink) { none(c); if (how === 'none') return; const strong = how === 'strong', dark = !how && size < SMALL && typeof ink === 'string' && light(ink);
    c.shadowColor = `rgba(0,0,0,${strong ? 0.6 : dark ? 0.62 : 0.35})`; c.shadowBlur = strong ? Math.min(72, size * 0.24) : dark ? Math.min(26, size * 0.3) : Math.min(22, size * 0.16); c.shadowOffsetY = Math.min(4, size * (dark ? 0.04 : 0.025)); }
  // one even patch behind words that read too weakly against the picture (kit/legibility.py finds them): dark behind light letters, light behind dark ones. k: 0 to 1.
  // It reaches 80 px past the words, so its blurred edge is not under their own edges (read at the 20th percentile since fleet 19)
  function shade(c, [x0, y0, x1, y1], k, ink, clip) {
    c.save();
    if (clip) { // The caption moves in word coordinates. The page edge stays in frame coordinates.
      const word = c.getTransform();
      c.setTransform(clip.matrix);
      const path = new Path2D();
      path.rect(0, clip.edge, 1080, 1920 - clip.edge);
      c.clip(path);
      c.setTransform(word);
    }
    none(c); c.globalAlpha *= 0.5 * k; c.filter = 'blur(64px)'; c.fillStyle = light(ink) ? '#000' : '#fff'; c.fillRect(x0 - 80, y0 - 80, x1 - x0 + 160, y1 - y0 + 160); c.restore(); }
  // a glow in a color, how strong it is from 0 to 1
  function glow(c, size, color, how) { none(c); const m = /^#([0-9a-f]{6})$/i.exec(String(color)), n = m ? parseInt(m[1], 16) : 0xffffff; c.shadowColor = `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${(0.5 + 0.3 * how).toFixed(2)})`; c.shadowBlur = size * (0.28 + 0.17 * how); }
  // how often a glow is drawn: once for heavy letters, whose holes it would fill, more for thin ones, which hardly glow. By how much of their room is ink
  const INK = {}, passes = font => (INK[font = font.replace(/[\d.]+px/, '40px')] ??= (() => {
    const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); c.font = font; c.fillText('HOan', 10, 60); const m = c.measureText('HOan'), w = Math.ceil(m.width), h = Math.ceil(m.actualBoundingBoxAscent);
    const d = c.getImageData(10, 60 - h, w, h).data; let n = 0; for (let i = 3; i < d.length; i += 4) n += d[i] / 255; return Math.max(1, Math.min(4, Math.round((0.45 * w * h) / Math.max(1, n)))); })());
  // a text with what goes round it. A shadow is black, a glow is not
  function text(c, how, size, s, x, y, color) { edge(c, how, size, s, x, y, color); for (let n = /^(rgba?\(|#)(?!0, 0, 0|000000)/.test(c.shadowColor) ? passes(c.font) : 1; n > 0; n--) c.fillText(s, x, y); }
  // for a page of HTML that is made into pictures (scenes, made cards, motion graphics): a font has the weight of its file, and words that grow are drawn at the
  // size they have, not blown up from the one they started with
  const css = 'html{font-synthesis-weight:none}*{will-change:auto!important}';
  return { hands, outline, how, shadow, shade, glow, text, css, SMALL };
});
