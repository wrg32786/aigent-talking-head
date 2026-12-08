// Lines of a title that stand over each other look like one thing. A short word that belongs to the big one ("AI" to AGENTS, "3" to STEPS) is on its line, as big as it
// is, not a small piece on top. And two big lines are about as wide, the way the references do it: in their stacks the narrow line is 75 to 100 percent of the wide one
// and sits over its middle. It runs in the overlay's page, where it is also a check of every frame (kit/word-checks.mjs), and in a test.
// In: the lines of a title and which words are the big ones, with the title roles of the look; or the words on screen
// Out: the lines with short words in their place, a stack or a small line set as the reels of the look have them; or a flag for a stack that does not hold together
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.TitleStack = make(); })(this, () => {
  // wide: the least a big line may be of the one it stands on. off: how far its middle may be from the other's, in widths of the wider one
  // tall: how much bigger than the widest line a short line of a stack may be set, to be about as wide
  const LIMIT = { wide: 0.5, off: 0.16, big: 0.62, tall: 1.7 };
  const SMALL = new Set('a an and are as at be but by do for go he i if in is it me my no not of oh on or our she so the to up us we you'.split(' ')), bare = w => String(w).replace(/[^\p{L}\p{N}]/gu, '');
  // a short word that says something of its own: AI, 3, 24/7, TV, PR. "the" and "my" do not
  const short = w => { const b = bare(w); return /^\d+$/.test(b) || (b.length > 0 && b.length <= 3 && !SMALL.has(b.toLowerCase()) && (w === w.toUpperCase() || /\d/.test(w))); };

  // rows: [[word, ...], ...] from the top. a, z: the first and the last big word, counted through all rows. The same back, with the short words next to them on their line
  function unit(rows, a, z) {
    const flat = rows.flatMap((r, li) => r.map(w => ({ w, li }))), li = (flat[a] || {}).li; if (li == null || (flat[z] || {}).li !== li) return { rows, a, z };
    let from = a, to = z; while (from > 0 && flat[from - 1].li === li - 1 && short(flat[from - 1].w)) from--; while (from > 0 && flat[from - 1].li === li && short(flat[from - 1].w)) from--; while (to + 1 < flat.length && flat[to + 1].li === li + 1 && short(flat[to + 1].w)) to++;
    if (from === a && to === z) return { rows, a, z }; for (let i = from; i <= to; i++) flat[i].li = li;
    return { rows: rows.map((_, i) => flat.filter(x => x.li === i).map(x => x.w)).filter(r => r.length), a: from, z: to };
  }

  // The reels a look is taken from have no small plain text in a title. Three lines are a stack (ABSOLUTE / BIGGEST / GAME CHANGER): every line in the heavy
  // letters of the big word, the middle one in the color of the accent. And a line beside a big word is a small clean line in capitals (MICROPHONE under GOOD,
  // SINGLE RECEIVER under ONE), in the font and color the look has for it.
  // is this title such a stack: three lines or more as they were typed, with no big word named and no word given a place or size of its own
  const stacked = (text, e = {}) => String(text).split('|').filter(l => l.trim()).length >= 3 && !e.hero && !e.key && !(e.words || []).some(w => w.place || w.at || w.size);
  // toks: the words of a title, [{ li: its line, key, txt, e: its own look }], changed in place. T: the look's titleRoles (none: the title stays as it is).
  // stack: it is one. font, color: of the small line. own(word): it was given a look by hand, which stays
  function dress(toks, T, { stack, font, color, own = () => false } = {}) {
    if (!T || !Array.isArray(T.caps)) return; const over = (T.pair || {}).over;
    for (const w of toks) {
      if (stack) { w.key = true; if (T.caps.includes('hero')) w.txt = w.txt.toUpperCase(); if (w.li % 2 && over && !own(w)) w.e = { ...w.e, color: over }; continue; }
      if (w.key) continue; if (T.caps.includes('sub')) w.txt = w.txt.toUpperCase(); if (!own(w)) w.e = { ...w.e, ...(font ? { font } : {}), ...(color ? { color } : {}) };
    }
  }
  // the sizes of the lines of a stack: a shorter line is set bigger, until it is about as wide as the widest or LIMIT.tall times its letters. lines: [[word]],
  // wide(text): how wide a line is at 100 px, room: how wide the title may be, most: the biggest letters a title may have
  function even(lines, wide, room, most = 300) {
    const W = lines.map(r => Math.max(1, wide(r.map(k => k.txt).join(' ')))), top = Math.max(...W), base = Math.min(most / LIMIT.tall, 100 * room / top);
    lines.forEach((r, li) => { const size = Math.round(base * Math.min(LIMIT.tall, top / W[li])); for (const k of r) k.e = { size, ...k.e }; });
  }

  // the check of every frame: the big lines of one title that stand close over each other
  function start({ fps = 24 } = {}) {
    const seen = new Map();
    function frame(f, t, L) {
      const els = new Map(); for (const q of L) if (q.kind === 'title' && q.alpha > 0.9 && !q.ring && !q.fx && !q.part && q.box.px >= 40) (els.get(q.el) || els.set(q.el, []).get(q.el)).push(q);
      for (const [el, l] of els) {
        const top = Math.max(...l.map(q => q.box.px)), lines = []; if (l.some(q => (q.d || []).some(d => d.m && Math.abs(Math.atan2(d.m[1], d.m[0])) > 0.2))) continue; // words on a curve or thrown about are no stack
        for (const q of l.filter(q => q.box.px >= top * LIMIT.big).sort((x, y) => x.box.y - y.box.y)) { const r = lines.find(r => Math.min(r.y1, q.box.y + q.box.h) - Math.max(r.y0, q.box.y) > q.box.h * 0.5 && r.font === q.font); if (r) { r.x0 = Math.min(r.x0, q.box.x); r.x1 = Math.max(r.x1, q.box.x + q.box.w); r.w.push(q); } else lines.push({ x0: q.box.x, x1: q.box.x + q.box.w, y0: q.box.y, y1: q.box.y + q.box.h, font: q.font, w: [q] }); }
        for (let i = 0; i + 1 < lines.length; i++) {
          const [A, B] = [lines[i], lines[i + 1]], gap = B.y0 - A.y1, wa = A.x1 - A.x0, wb = B.x1 - B.x0, [n, w] = wa < wb ? [A, B] : [B, A], over = Math.min(A.x1, B.x1) - Math.max(A.x0, B.x0); if (A.font !== B.font || gap > (A.y1 - A.y0) * 0.6 || gap < -(A.y1 - A.y0) * 0.3 || over < Math.min(wa, wb) * 0.5) continue;
          const ratio = Math.min(wa, wb) / Math.max(wa, wb), off = Math.abs((A.x0 + A.x1 - B.x0 - B.x1) / 2) / Math.max(wa, wb), edge = Math.min(Math.abs(A.x0 - B.x0), Math.abs(A.x1 - B.x1)) / Math.max(wa, wb), tall = r => Math.max(...r.w.map(q => q.box.px)), why = ratio < LIMIT.wide && bare(n.w.map(q => q.w).join('')).length <= 3 && tall(n) <= tall(w) * 1.25 /* the big word under a small line is no piece that fell off */ ? 'small' : off > LIMIT.off && edge > 0.03 ? 'off' : null; if (!why) continue;
          const k = el + why, say = r => `"${r.w.sort((x, y) => x.box.x - y.box.x).map(q => q.w).join(' ')}"`, s = seen.get(k) || seen.set(k, { why, at: t, frames: 0, start: l[0].start, words: [...n.w, ...w.w].map(q => q.w), a: say(n), b: say(w), where: n === A ? 'over' : 'under' }).get(k); s.frames++; s.to = t;
        }
      }
    }
    const end = () => [...seen.values()].filter(s => s.frames / fps >= 0.25).map(s => ({ check: 'stack', at: +s.at.toFixed(2), end: +s.to.toFixed(2), words: s.words, what: s.why === 'small' ? `${s.a} ${s.where} ${s.b} looks like a piece that fell off` : `${s.a} does not stand over the middle of ${s.b}`,
      fix: s.why === 'small' ? 'Put them on one line as one unit (hero with both words), or give that title no places of its own.' : 'Give both lines the same middle, or the same left edge, or give that title no places of its own.', start: s.start }));
    return { frame, end };
  }
  return { LIMIT, short, unit, stacked, dress, even, start };
});
