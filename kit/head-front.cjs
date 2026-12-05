// HEAD IN FRONT. Whenever a word of a title or a caption lies on the head of the person, the head and the hat are in front of it: the word is drawn on the
// layer under the cut-out person, which the render, the quick preview and the storyboard already lay their pictures together from. In Loop 4c the red brush
// word HERE lay across the cap and the forehead. Legibility comes first: a word the head would hide too much of moves off the head instead, and so does every
// caption. It fires by itself, only where a word meets the head, and never while B-roll covers the person (there is no head in the face track then).
// What was looked at before this was written (2026-12-05): cloofsiu/text-behind-subject (MIT, but on ultralytics, AGPL: SAM 2 every few frames, optical flow
// between them, the same shape as kit/mask.py), jacob6re/text-behind-subject (an agent skill, no license, Apple Vision only), RexanWONG/text-behind-image
// (AGPL, pictures only), RobustVideoMatting (GPL-3.0), MatAnyone (not for commercial use), MODNet and SAM 2 (Apache-2.0). None of them decides when a word
// goes behind a head or whether it can still be read, and the kit has the cut-out already: rembg with BiRefNet lite (MIT) in the render, the MediaPipe
// selfie segmenter (Apache-2.0) in the previews. So the cut-out is reused, and only this rule is new.
// In:  the face as the kit tracks it (kit/facezone.py: [x0, y0, x1, y1, crown] or { x0, y0, x1, y1, crown }, with t for a moment), the words of one title or
//      caption with their boxes ({ text, box: { x0, y0, x1, y1 }, from, to }), and the share of a title the reels this is taken from hide (cut.json
//      "behindMax", through kit/look.cjs; 0.22 when none is set)
// Out: head() the head and the hat as one box. plan() what happens to those words: { on, move, why, word, share }. windows() the times the cut-out is
//      needed for, from what the page reported (layout.json). start() the check of every frame (kit/word-checks.mjs): a flag for a word that stands on
//      the head in front of it, and for one the head hides too much of
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.HeadFront = make(); })(this, () => {
  // on: the share of a word that has to be on the head before anything happens. round: a head is rounder than its box. first: how much of the first letter
  // may be gone. short: a word of that many letters or fewer is never behind a head. more: how much over the share the check lets pass, as it counts ink
  // and the plan counts boxes. last: the seconds a flag has to last
  const MOST = 0.22, LIMIT = { on: 0.02, round: 0.85, first: 0.85, short: 3, more: 0.08, last: 0.25 };
  const FIX = {
    front: 'Draft again: Studio puts a word that lies on the head behind it by itself. If it stays in front, the person cannot be cut out here (npm run effects:setup), or the title is locked: move it off the head.',
    most: 'Move the title up, down or to the side until the head hides less of it, or make it smaller. Studio does that by itself unless the title is locked or has places of its own (lock, each): take those off.',
  };
  const area = b => Math.max(0, b.x1 - b.x0) * Math.max(0, b.y1 - b.y0), meet = (a, b) => ({ x0: Math.max(a.x0, b.x0), x1: Math.min(a.x1, b.x1), y0: Math.max(a.y0, b.y0), y1: Math.min(a.y1, b.y1) });
  const letters = w => (String(w).match(/[\p{L}\p{N}]/gu) || []).length;
  // as wide as the face is tracked (that has a margin already, and words beside a face keep their distance from it), and up to the crown
  function head(z) {
    if (!z) return null; const [x0, y0, x1, y1, crown] = Array.isArray(z) ? z : [z.x0, z.y0, z.x1, z.y1, z.crown];
    return { x0, x1, y0: crown > 0 ? Math.min(crown, y0) : y0, y1 };
  }
  // one word and the head at one moment: how much of it the head hides (area and share), and why that word cannot stay there, if it cannot: it is short,
  // or its first letter is gone. The reels hide a share of the whole title, so that is counted over all its words (plan)
  function hidden(word, H) {
    const a = area(word.box); if (!a || !H) return { share: 0, gone: 0 };
    const gone = area(meet(word.box, H)) * LIMIT.round, share = gone / a; if (share <= LIMIT.on) return { share: 0, gone: 0 };
    const n = Math.max(1, letters(word.text)), first = { ...word.box, x1: word.box.x0 + (word.box.x1 - word.box.x0) / n };
    return { share, gone, why: n <= LIMIT.short ? 'short' : area(meet(first, H)) >= area(first) * LIMIT.first ? 'first' : null };
  }
  // zones: the face at each moment the words are up, [{ t, x0, y0, x1, y1, crown }]. on: a word lies on the head, so the title goes under the person.
  // move: it could not be read there, so it moves off the head instead. share: the most of the title the head hides at one moment
  function plan(words, zones, most) {
    let share = 0, bad = null, on = false; most = typeof most === 'number' ? most : MOST;
    for (const z of zones || []) {
      const H = head(z), up = (words || []).filter(w => z.t == null || (z.t >= (w.from ?? -1e9) && z.t < (w.to ?? 1e9))), hs = up.map(w => hidden(w, H)), all = up.reduce((n, w) => n + area(w.box), 0);
      const part = all ? hs.reduce((n, h) => n + h.gone, 0) / all : 0; if (part > share) share = part; if (hs.some(h => h.share > 0)) on = true;
      const k = hs.findIndex(h => h.why); if (k >= 0 && !bad) bad = { why: hs[k].why, word: up[k].text };
    }
    if (!bad && share > most) bad = { why: 'most', word: null };
    return { on, move: !!bad, why: bad ? bad.why : null, word: bad ? bad.word : null, share: +share.toFixed(3) };
  }
  // more: the windows there are already, [[from, to]]. layout: layout.json of the page, where a title that went under the person has "head"
  const windows = (layout, len, more = []) => [...more, ...((layout || {}).elements || []).filter(e => e.head).map(e => [Math.max(0, e.start - 0.1), Math.min(len, (e.end > 90 ? len : e.end) + 0.1)])]
    .sort((a, b) => a[0] - b[0]).reduce((m, w) => { const l = m[m.length - 1]; if (l && w[0] <= l[1] + 0.3) l[1] = Math.max(l[1], w[1]); else m.push(w.slice()); return m; }, []);
  // The check of every frame. L: every word on screen (kit/overlay.html textSeen: back = it is drawn under the person). zone: the face on that frame, null
  // while a card or B-roll covers the person. inFace(word, box): how much ink the word has in a box. on: false where nobody can be cut out, so nothing can
  // go behind a head and nothing is asked
  function start({ fps = 24, inFace = () => 0, headFront = true, most } = {}) {
    most = typeof most === 'number' ? most : MOST;
    const seen = new Map(), known = new Map(), hit = (k, t, o) => { const s = seen.get(k) || seen.set(k, { at: t, n: 0, ...o }).get(k); s.n++; s.to = t; s.share = Math.max(s.share || 0, o.share || 0); };
    const ink = (q, R) => { const k = [q.el, q.w, ...[q.box.x, q.box.y, q.box.w, R.x0, R.y0, R.x1, R.y1].map(v => Math.round(v / 4))].join(); if (!known.has(k)) known.set(k, inFace(q, R)); return known.get(k); };
    function frame(n, t, L, zone) {
      const H = headFront === false ? null : head(zone), els = new Map(); if (!H) return;
      for (const q of L) {
        if (!['title', 'caption'].includes(q.kind) || q.alpha < 0.9 || q.ring || q.fx) continue;
        const b = { x0: q.box.x, y0: q.box.y, x1: q.box.x + q.box.w, y1: q.box.y + q.box.h }, on = meet(b, H), all = ink(q, b), there = area(on) ? ink(q, on) : 0, e = els.get(q.el) || els.set(q.el, { all: 0, there: 0, q }).get(q.el);
        e.all += all; if (there <= Math.max(200, all * LIMIT.on)) continue; e.there += there;
        if (!q.back) { hit(q.el + 'front' + q.w, t, { why: 'front', w: q.w, start: q.start }); continue; }
        const nl = Math.max(1, letters(q.w)), first = { ...b, x1: b.x0 + (b.x1 - b.x0) / nl }, f1 = ink(q, first), fon = meet(first, H);
        const why = nl <= LIMIT.short ? 'short' : f1 > 0 && area(fon) && ink(q, fon) >= f1 * LIMIT.first ? 'first' : null;
        if (why) { e.said = true; hit(q.el + why + q.w, t, { why, w: q.w, start: q.start }); }
      }
      // the share of a whole title the head hides, as the reels are measured. One thing is said of a title: a word of it that cannot be read comes first
      for (const [el, e] of els) if (e.q.back && !e.said && e.there / Math.max(1, e.all) > most + LIMIT.more) hit(el + 'most', t, { why: 'most', w: e.q.say ? e.q.say.join(' ') : e.q.w, start: e.q.start, share: e.there / e.all });
    }
    const WHAT = { front: s => `the word "${s.w}" lies on the head, in front of it`, short: s => `the short word "${s.w}" is behind the head, where a word of ${LIMIT.short} letters or fewer cannot be read`, first: s => `the first letter of "${s.w}" is behind the head`, most: s => `the head hides ${Math.round(s.share * 100)} percent of the title "${s.w}", the reels this is taken from hide ${Math.round(most * 100)} at most` };
    const end = () => [...seen.values()].filter(s => s.n / fps >= LIMIT.last).map(s => ({ check: 'head', at: +s.at.toFixed(2), end: +s.to.toFixed(2), words: [s.w], what: WHAT[s.why](s), fix: FIX[s.why === 'front' ? 'front' : 'most'], start: s.start }));
    return { frame, end };
  }
  return { MOST, LIMIT, FIX, head, hidden, plan, windows, start };
});
