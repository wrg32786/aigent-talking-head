// A brush over bold title (italic-over): which word lies over which, how big each one is and where it sits, and the capitals and colors of its reel. Plain numbers and
// words in and out, so it runs in the overlay's page (kit/overlay-files.mjs brings it) and in a test. The sizes, S, are "sizes" in kit/fonts/faces.json, the colors and
// capitals are the look's titleRoles (kit/studio/font-match.mjs). Both come through kit/look.cjs, and kit/title_fonts.py draws its pictures by the same ones.
// In: the words of a title, which of them is the key word, and the look's titleRoles and sizes
// Out: its rows, which row lies over the key word, and the size, place and color of each
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.BrushTitle = make(); })(this, () => {
  // the colors of a title that names none: the key word's, and the word's over it. T: the titleRoles
  const colors = (title, T) => { const P = (T || {}).pair || {}; if (P.key) Object.assign(title, { color: title.color || P.key, stackColor: P.over }); };
  // the rows of a title: the key word (words a to z) and over it the brush line, the words next to it. The rest stays small, above or below, in reading order.
  // As in the reel the style is from (CONTENT with CREATION, GOOD with AFFORDABLE), the brush line is one word, or two on one line: the first word next to the key
  // word that is not a small one (in, the, a), with the small ones before it when all of it fits across the key word (fits: at the least size the look gives a
  // brush word, kit/overlay.html measures it). Else that word alone, and the small ones are left out (skip: their places in words). In Loop 4d "IN THE / WOODS"
  // lay over WEEKS in three thin words. over: which row lies over the key word; every word is in a row, in order
  const SMALL = new Set('a an and as at by for from in into of on or our so the their them then to up we with my your his her its it is are was'.split(' ')), bare = w => String(w).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  function rows(words, a, z, fits = () => true) {
    const before = words.slice(0, a), after = words.slice(z + 1), next = after.length > 0, from = next ? after : before, near = (next ? from.slice(0, 3) : from.slice(-3).reverse()), key = words.slice(a, z + 1);
    let k = near.findIndex(w => !SMALL.has(bare(w))); if (k < 0) k = 0;
    const all = near.slice(0, k + 1), line = l => (next ? l : [...l].reverse()), whole = all.length <= 2 && fits(line(all)), at = i => (next ? z + 1 + i : a - 1 - i);
    const skip = new Set(all.map((_, i) => i).filter(i => !whole && i !== k).map(at)), over = line(all);
    const list = (next ? [before, key, over, after.slice(all.length)] : [before.slice(0, before.length - all.length), over, key]).filter(l => l.length);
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
  // word (in Loop 4d OWNS A ran out past JOB). t: what it measures at 100 px, { w, asc, desc }, the height of its font's capitals (cap), and if it has any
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
  // font sizes of the word laid over the key word and of the line under them. tall, wide: the key word's capitals and its width. A long word makes the whole title
  // smaller later on, never the key word small beside it. A brush word that crosses the middle (a line stands under them) is about S.reach as tall as the key
  // word, so it never covers more of it than one that lies on its lower part
  // mid: it crosses the middle, which only a brush word long enough to span most of the key word there does (AFFORDABLE across GOOD); a short one with a
  // line after it lies on the foot as one alone does, and the line stands under it (NEVER, MISSED, A SEND)
  const fit = (S, { tall, wide, over, under }) => { const m = under ? size(over, tall, S.reach - 0.04, S.reach + 0.04, wide * 1.04) : 0, mid = !!under && (m * over.w) / 100 >= wide * 0.7;
    return { mid, over: mid ? m : size(over, tall, S.accent[0] + 0.04, S.accent[1], wide * 1.04), under: under ? size(under, tall, S.sub[0] + 0.02, S.sub[1] - 0.01, wide * 0.6, false) : 0 }; };
  // the room under line i, less than nothing where the next line lies on it, null where it is like any other. ls: [{ asc, desc }] from the top, key: which lines are
  // the key word, over: the line laid over it. apart: the line under them has another color than the key word, else it stands clear of it. As in the reels the
  // style is from: a brush word alone reaches S.reach up the key word (CONTENT with CREATION), with a line under them it crosses the middle (GOOD, AFFORDABLE, MICROPHONE)
  function room(S, ls, key, over, i, apart, mid = true) {
    const below = over > 0 && key[over - 1], K = below ? ls[over - 1] : ls[over + 1], O = ls[over], U = below && mid && ls[over + 1];
    if (over < 0 || !K || !(below || key[over + 1])) return null;
    if (U) return i === over - 1 ? -(K.asc * S.middle + O.asc / 2 + K.desc) : i === over ? K.asc * S.middle - U.asc * (apart ? S.foot : -0.14) - O.asc / 2 - O.desc : null;
    return i === (below ? over - 1 : over) ? -ls[i].desc - K.asc * S.reach : null;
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
  return { colors, rows, dress, fits, measured, fit, room, clear, runs };
});
