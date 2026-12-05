// Letters that are drawn one by one (a word on a curve, letters that fly in, "I") put together as the words they are. Everything that asks which words are on screen
// counts on it: the judge, the text checks and a click on the picture (kit/overlay.html recAt). Without it "AWAY TOO" was one word and "I" was "II".
// In: each letter with its box, in the order they are drawn, and the text of the element they belong to
// Out: whole words with their boxes
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.LetterRuns = make(); })(this, () => {
  const bare = s => String(s).toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''), far = (p, q) => Math.hypot(p.x + p.w / 2 - q.x - q.w / 2, p.y + p.h / 2 - q.y - q.h / 2);
  // how many letters each word of a run has: the words of its text that follow each other and make up what was drawn. The last one may still be coming
  function lengths(drawn, text) {
    const W = String(text || '').split(/[\s|]+/).filter(w => bare(w)), all = [...drawn], want = bare(drawn);
    for (let i = 0; want && i < W.length; i++) {
      const out = []; let got = '', k = i, at = 0; while (k < W.length && got.length < want.length && want.startsWith((got + bare(W[k])).slice(0, want.length))) got += bare(W[k++]);
      if (got.length < want.length || k - i < 2) continue;
      for (let j = i; j < k; j++) { const n = bare(W[j]).length; let z = at, seen = 0; while (z < all.length && (seen < n || !bare(all[z]))) if (bare(all[z++])) seen++; out.push(z - at); at = z; }
      out[out.length - 1] += all.length - at; return out;
    }
    return [drawn.length];
  }
  // add(word, box, alpha, color, how it was drawn)
  function start(add, text) {
    let run = [];
    const joined = l => { const b = { ...l[0].b }, o = { ...l[0].o, d: l.flatMap(q => q.o.d || []) }; for (const { b: q } of l) { const x1 = Math.max(b.x + b.w, q.x + q.w), y1 = Math.max(b.y + b.h, q.y + q.h); b.x = Math.min(b.x, q.x); b.y = Math.min(b.y, q.y); b.w = x1 - b.x; b.h = y1 - b.y; b.px = Math.max(b.px, q.px); } add(l.map(q => q.s).join(''), b, Math.min(...l.map(q => q.a)), l[l.length - 1].color, o); };
    const end = () => { const l = run; run = []; if (!l.length) return; let at = 0; for (const n of lengths(l.map(q => q.s).join(''), text)) { if (n > 0) joined(l.slice(at, at + n)); at += n; } };
    function letter(s, b, a, color, o) {
      if (!s.trim()) return end(); const last = run[run.length - 1], px = last && Math.max(...run.map(q => q.b.px));
      // the same letter on the same spot is one more layer of it
      if (last && last.s === s && far(last.b, b) < Math.max(3, Math.min(b.w, b.h) * 0.3)) { last.a = Math.max(last.a, a); last.color = color; return; }
      if (last && !(far(last.b, b) < Math.max(last.b.h, b.h, last.b.w, b.w) * 1.9 && b.x - last.b.x - last.b.w < px * 0.3)) end();
      run.push({ s, b, a, color, o });
    }
    return { letter, end };
  }
  return { start, lengths };
});
