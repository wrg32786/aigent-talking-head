// How a brush over bold title is put together: the word laid over the key word crosses its middle, the line under it sits on its foot, and each is as tall as its
// job asks. Plain numbers in and out, so it runs in the overlay's page (kit/overlay-files.mjs brings it) and in a test. The numbers, S, are "sizes" in
// kit/fonts/faces.json and come through the look (kit/look.cjs); kit/title_fonts.py draws its pictures by the same ones.
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.Lockup = make(); })(this, () => {
  // the font size at which a word is this wide, held between lo and hi of the key word's capitals. t: what it measures at 100 px, { w, asc, desc }, the height
  // of its font's capitals (cap), and if it has any (caps): a word with no tall letters is not blown up to look like one
  const size = (t, tall, lo, hi, wide) => { const h = t.asc + (t.caps ? Math.max(0, t.desc) : 0); return 100 * Math.max((lo * tall) / (t.caps ? h : Math.max(h, t.cap)), Math.min((hi * tall) / h, wide / Math.max(1, t.w))); };
  // font sizes of the word laid over the key word and of the line under them. tall, wide: the key word's capitals and its width. A long word makes the whole title
  // smaller later on, never the key word small beside it
  const fit = (S, { tall, wide, over, under }) => ({ over: size(over, tall, S.accent[0] + 0.04, under ? S.accent[0] + 0.06 : S.accent[1], wide * 1.04), under: under ? size(under, tall, S.sub[0] + 0.02, S.sub[1] - 0.01, wide * 0.6) : 0 });
  // the room under line i, less than nothing where the next line lies on it, null where it is like any other. ls: [{ asc, desc }] from the top, key: which lines are
  // the key word, over: the line laid over it. apart: the line under them has another color than the key word, else it stands clear of it
  function room(S, ls, key, over, i, apart) {
    const below = over > 0 && key[over - 1], K = below ? ls[over - 1] : ls[over + 1], O = ls[over], U = below && ls[over + 1];
    if (over < 0 || !K || !(below || key[over + 1])) return null;
    if (U) return i === over - 1 ? -(K.asc * S.middle + O.asc / 2 + K.desc) : i === over ? K.asc * S.middle - U.asc * (apart ? S.foot : -0.14) - O.asc / 2 - O.desc : null;
    return i === (below ? over - 1 : over) ? -ls[i].desc - K.asc * S.reach : null;
  }
  return { fit, room };
});
