// Plan fidelity on the words as they are really drawn (owner, 2026-12-05 13:49: "the storyboard and the render must faithfully follow the plan"). It is one of
// the checks of every frame (kit/word-checks.mjs), so it reads what the overlay page drew, after its layout moved things, for every planned line of
// kit/script-sense, and says in plain words where the drawing left the plan (lap2: the list small in a corner, AIGENT-OS small and low on the chest, the
// captions gone; lap3: aigent-os drawn in small letters under a caps style with a second copy above it, SUCCESS. with its full stop):
//   hero      the line's hero word is on screen, in a title, as big as a hero (HERO_H of the frame high and bigger than the words round it), in the free
//             area above or beside the head and never low on the chest, in capitals when the hero style is capitals, once, without a full stop or comma
//   list      a list line shows its items together, one under the other, filling its area (LIST_W of the frame wide), not small in a corner, nothing over it
//   captions  a line the plan gives captions shows most of its words while it is said
// The same rules run in Node on observations a test makes by hand (judge), so a drift can be replayed without Chrome.
// In:  start({ plan: [line], fps, accent: the brush face }) with line { n, a, b, said, cls, hero: [words], items: [words] | null, titled, where: above | any, captions, want: [words], capsHero };
//      then frame(f, t, words, face) for every frame (words: [{ w, box: { x, y, w, h }, kind, el, alpha }], face: { x0, y0, x1, y1 } or null)
// Out: end() [{ check: 'plan', drift, n, at, end, words, what, fix, start }]; judge(lines, obs) the same from observations; observe(lines) the collector;
//      norm(word) a word as the checks compare it; SMALL the words that only lead in
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.PlanFidelity = make(); })(this, () => {
  const W = 1080, H = 1920, HERO_H = 0.055, OVER = 1.15, LIST_W = 0.5, LIST_H = 0.035, CAPS = 0.6, AFTER = 0.3, SMALL = /^(a|an|the|and|or|but|so|to|of|in|on|at|for|with|is|it|it's|its|i|you|we|they|our|your|my|me|us|this|that|be|are|was|just|can|will|do|did|have|has|had|from|by|as|if|then|than|not|no|too|very)$/;
  const norm = w => String(w || '').toLowerCase().replace(/[‘’]/g, "'").replace(/^[^\p{L}\p{N}$£€]+|[^\p{L}\p{N}%]+$/gu, '');
  const PUNCT = /[.,;:!…]["'”’)]*$/, pct = v => `${Math.round(v * 1000) / 10}%`, up = s => String(s).toUpperCase(), clock = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
  const said = L => `"${String(L.said).split(/\s+/).slice(0, 9).join(' ')}${String(L.said).split(/\s+/).length > 9 ? ' ...' : ''}"`;
  const inter = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  const union = bs => { const x0 = Math.min(...bs.map(b => b.x)), y0 = Math.min(...bs.map(b => b.y)); return { x: x0, y: y0, w: Math.max(...bs.map(b => b.x + b.w)) - x0, h: Math.max(...bs.map(b => b.y + b.h)) - y0 }; };

  // what each planned line shows while it is said: for every word its biggest sighting outside the captions, the forms it is drawn in, and for a list the frame
  // that shows the most of its items with what else is on it. accent: the brush face, whose word lies over the big word by design (kit/brush-title.cjs)
  function observe(lines, accent = null) {
    const obs = lines.map(() => ({ words: new Map(), seen: new Set(), list: null, twice: new Set() }));
    function frame(f, t, words, face) {
      lines.forEach((L, i) => {
        if (t < L.a - 0.02 || t > L.b + AFTER) return;
        const o = obs[i], items = new Set((L.items || []).map(norm)), forms = new Map();
        for (const q of words || []) {
          if (!q || !q.box || q.alpha < 0.5 || q.part) continue; // part: some letters of a word still coming in (lap4a: WEEK, rising, taller than WEEKS)
          const k = norm(q.w); if (!k) continue;
          o.seen.add(k);
          if (q.kind === 'caption') continue;
          const s = o.words.get(k) || { forms: new Set(), best: null }; s.forms.add(String(q.w));
          if (!s.best || q.box.h > s.best.box.h) s.best = { box: q.box, el: q.el, t, face: face || null, w: String(q.w), brush: !!accent && String(q.font || '').replace(/["']/g, '').trim() === accent };
          o.words.set(k, s);
          if (L.hero.map(norm).includes(k)) { const was = forms.get(k); if (was && was !== String(q.w).replace(PUNCT, '')) o.twice.add(k); else forms.set(k, String(q.w).replace(PUNCT, '')); }
        }
        if (items.size) {
          const got = (words || []).filter(q => q && q.box && q.alpha >= 0.5 && q.kind !== 'caption' && items.has(norm(q.w)));
          const n = new Set(got.map(q => norm(q.w))).size;
          const els = new Set(got.map(q => q.el)); // the list's own lines are no words over it
          if (!o.list || n >= o.list.n) o.list = { n, t, spatial:got.some(q=>q.spatial), items: got.map(q => ({ w: String(q.w), box: q.box })), others: (words || []).filter(q => q && q.box && q.alpha >= 0.5 && !items.has(norm(q.w)) && !els.has(q.el)).map(q => ({ w: String(q.w), box: q.box, kind: q.kind })) };
        }
      });
    }
    return { frame, obs };
  }

  function judge(lines, obs) {
    const out = [], flag = (L, drift, words, what, fix) => out.push({ check: 'plan', drift, n: L.n, at: +L.a.toFixed(2), end: +L.b.toFixed(2), words, what, fix, start: +L.a.toFixed(2) });
    lines.forEach((L, i) => {
      const o = obs[i];
      const hw = L.hero.map(norm).filter(Boolean), H0 = up(L.hero.join(' ')), got = hw.map(k => o.words.get(k)).filter(s => s && s.best);
      if (L.titled && hw.length && !(L.items || []).length) {
        if (got.length < hw.length) flag(L, 'hero-missing', L.hero, `"${H0}" is the big word of ${said(L)} in the plan, but it is not in a title on screen while it is said`, 'Keep that word in the title of its line. If they asked for the line another way (no title, another big word), change the plan for that line first, so the board follows what they asked.');
        else {
          const best = got.reduce((a, s) => (s.best.box.h > a.best.box.h ? s : a)), b = best.best.box;
          const others = [...o.words.entries()].filter(([k, s]) => !hw.includes(k) && s.best && s.best.el === best.best.el && !s.best.brush).map(([, s]) => s.best.box.h), most = others.length ? Math.max(...others) : 0; // the brush word over it is its partner (lap4a: AWAY over TWO WEEKS)
          if (b.h < HERO_H * H || (most && b.h < most * OVER)) flag(L, 'hero-small', L.hero, `"${H0}" is drawn ${pct(b.h / H)} of the frame high${most && b.h < most * OVER ? `, no bigger than the words round it` : ''}: the plan makes it the big word of ${said(L)} (at least ${pct(HERO_H)} high and the biggest word there)`, 'Give the title more room (less push-in, or the free area above the head) and let the hero fill it; leave the other words small.');
          const z = best.best.face; if (L.where === 'above' && z && b.y + b.h / 2 > z.y1) flag(L, 'hero-low', L.hero, `"${H0}" sits low on the chest at ${clock(best.best.t)}: the plan puts the big word of ${said(L)} in the free area above the head, or beside it`, 'Place it above the head (or behind it, the head biting into its foot), not under the chin.');
        }
      }
      // how the big word is written, wherever it is drawn big (a title, a card): capitals when the hero style is, once, without the sentence's full stop
      if (got.length && !(L.items || []).length) {
        const forms = got.flatMap(s => [...s.forms]);
        if (L.capsHero && forms.some(w => /\p{Ll}/u.test(w.replace(PUNCT, '')))) flag(L, 'hero-case', L.hero, `"${forms.find(w => /\p{Ll}/u.test(w))}" is drawn in small letters: the hero style of this reel is capitals, so the big word reads "${H0}"`, 'The hero style wins over how the name is written: draw the big word in capitals.');
        if (hw.some(k => o.twice.has(k))) flag(L, 'hero-twice', L.hero, `"${H0}" is on screen twice at once, in two spellings: the plan has it once, as the big word`, 'Take the second copy out (a kicker or lead-in that repeats the big word).');
        if (forms.some(w => PUNCT.test(w))) flag(L, 'hero-punct', L.hero, `"${forms.find(w => PUNCT.test(w))}" keeps the full stop or comma of the sentence: a big word stands without it`, 'Draw the big word without its punctuation.');
      }
      if ((L.items || []).length) {
        const l = o.list, want = L.items.length;
        const rows = l ? l.items.map(q => q.box.y + q.box.h / 2).sort((a, b) => a - b).filter((y, k, a) => !k || y - a[k - 1] > 0.5 * Math.min(...l.items.map(q => q.box.h))).length : 0; // items one under the other
        const centers = l?.items.map(q=>q.box.x+q.box.w/2) || [];
        const separate = l?.spatial ? Math.max(...centers)-Math.min(...centers)>W*.18 : rows >= want;
        if (!l || l.n < want || !separate) flag(L, 'list-not-list', L.items, `${said(L)} is a list in the plan: ${L.items.map(up).join(', ')} join on their spoken beats, but ${!l || !l.n ? 'none of them is on screen as a list' : l.n < want ? `only ${l.n} of ${want} are on screen together` : 'they stand on one line of a sentence'}`, 'Draw the items, not the whole sentence: each item big as it is said, held in its own space.');
        else {
          const u = union(l.items.map(q => q.box)), small = u.w < LIST_W * W && l.items.every(q => q.box.h < LIST_H * H * 2), cx = u.x + u.w / 2;
          if (small) flag(L, cx < W * 0.3 || cx > W * 0.7 ? 'list-corner' : 'list-small', L.items, `the list of ${said(L)} fills ${pct(u.w / W)} of the frame width${cx < W * 0.3 || cx > W * 0.7 ? ', small in a corner' : ''}: the plan draws it big, filling its area (at least ${pct(LIST_W)} wide)`, 'Set the items big and stacked in the free area: each item as wide as the others.');
          const over = l.others.filter(q => l.items.some(item => inter(q.box, item.box) > 0.2 * q.box.w * q.box.h));
          if (over.length) flag(L, 'list-overlap', over.map(q => q.w), `"${over.map(q => q.w).slice(0, 4).join(' ')}" lies over the list of ${said(L)}: nothing may cover its items`, 'Leave the lead-in out while the list is up, or move it clear of the list.');
        }
      }
      if (L.captions) {
        const ws = L.want || String(L.said).split(/\s+/).map(norm).filter(w => w && !SMALL.test(w)), n = ws.filter(w => o.seen.has(w)).length;
        if (ws.length >= 2 && n < CAPS * ws.length) flag(L, 'captions-missing', ws.filter(w => !o.seen.has(w)), `only ${n} of the ${ws.length} words of ${said(L)} are on screen while it is said: the plan gives this line captions`, 'Turn the captions back on for this line, or put its words in its title.');
      }
    });
    return out;
  }

  // the check of every frame, next to the others (kit/word-checks.mjs)
  function start(o = {}) {
    const lines = (o.plan || []).filter(L => L && isFinite(L.a) && isFinite(L.b) && L.b > L.a).map(L => ({ ...L, hero: L.hero || [], items: L.items || null })), ob = observe(lines, o.accent);
    return { frame: (f, t, words, face) => ob.frame(f, t, words, face), end: () => judge(lines, ob.obs) };
  }
  return { start, judge, observe, norm, SMALL, LIMITS: { HERO_H, OVER, LIST_W, LIST_H, CAPS, AFTER } };
});
