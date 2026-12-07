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
//      caption with their boxes ({ text, box: { x0, y0, x1, y1 }, from, to }), and the most of a title the head may hide (cut.json "behindMax",
//      through kit/look.cjs; MOST when none is set)
// How much may hide (2026-12-06, Will's yes to FINDINGS item 2): HyperFrames (heygen-com/hyperframes, Apache-2.0, skills/hyperframes/references/
// captions.md) measured that a big word behind the head reads best 30 to 55 percent covered: under about 15 it floats, over about 65 it is eaten. The
// kit hid 22 percent at most, which kept words floating clear of the head. MOST is 0.55 now, and the face stays clear by a rule of its own: no word goes
// behind the face from the eyes down (LIMIT.eyes of the face's height under its top), however little of it the head hides. Tried on the frames of the elk
// take first (a gold word over the cap, swept from clear of the head down over the face): with the face clear, a word about as wide as the head reaches
// 30 to 33 percent hidden over the cap and hair; a word twice as wide reaches 23 percent before it crosses the eyes, so for it the face is the limit.
// Out: head() the head and the hat as one box. plan() what happens to those words: { on, move, why, word, share }. asked() what a layer asked for does. windows() the times the cut-out is
//      needed for, from what the page reported (layout.json). start() the check of every frame (kit/word-checks.mjs): a flag for a word that stands on
//      the head in front of it, and for one the head hides too much of
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.HeadFront = make(); })(this, () => {
  // on: the share of a word that has to be on the head before anything happens. round: a head is rounder than its box. first: how much of the first letter
  // may be gone. short: a word of that many letters or fewer is never behind a head. more: how much over the share the check lets pass, as it counts ink
  // and the plan counts boxes. last: the seconds a flag has to last
  // small: a word less than half as tall as the biggest one of its title may lose this much at most (MINI under WAVELINK in Loop 4d); a big one is counted with its title
  // eyes: where the face that stays clear begins, as a share of the tracked face's height from its top. sweet: the cover a big word reads best at, and
  // float: under it a word behind the head floats (both measured by HyperFrames; reads() names them for the agent, nothing is moved for them)
  const MOST = 0.55, LIMIT = { on: 0.02, round: 0.85, first: 0.85, short: 3, more: 0.08, last: 0.25, small: 0.12, eyes: 0.35, sweet: [0.3, 0.55], float: 0.15 };
  const FIX = {
    front: 'Draft again: Studio puts a word that lies on the head behind it by itself. If it stays in front, the person cannot be cut out here (npm run effects:setup), or the title is locked: move it off the head.',
    most: 'Move the title up, down or to the side until the head hides less of it, or make it smaller. Studio does that by itself unless the title is locked or has places of its own (lock, each): take those off.',
    face: 'Move the title up until it is clear of the face from the eyes down (over the cap and the hair is the place for it), or make it smaller. Studio does that by itself unless the title is locked or has places of its own (lock, each): take those off.',
  };
  const area = b => Math.max(0, b.x1 - b.x0) * Math.max(0, b.y1 - b.y0), meet = (a, b) => ({ x0: Math.max(a.x0, b.x0), x1: Math.min(a.x1, b.x1), y0: Math.max(a.y0, b.y0), y1: Math.min(a.y1, b.y1) });
  const letters = w => (String(w).match(/[\p{L}\p{N}]/gu) || []).length;
  // as wide as the face is tracked (that has a margin already, and words beside a face keep their distance from it), and up to the crown
  function head(z) {
    if (!z) return null; const [x0, y0, x1, y1, crown] = Array.isArray(z) ? z : [z.x0, z.y0, z.x1, z.y1, z.crown];
    return { x0, x1, y0: crown > 0 ? Math.min(crown, y0) : y0, y1 };
  }
  // the face that stays clear: from the eyes down to the chin, as wide as the face is tracked
  function face(z) {
    if (!z) return null; const [x0, y0, x1, y1] = Array.isArray(z) ? z : [z.x0, z.y0, z.x1, z.y1];
    return { x0, x1, y0: y0 + (y1 - y0) * LIMIT.eyes, y1 };
  }
  // one word and the head at one moment: how much of it the head hides (area and share), and why that word cannot stay there, if it cannot: it is short,
  // its first letter is gone, or it is a small word of its title (less than half as tall as its biggest) that loses more than LIMIT.small (part). In Loop 4d
  // the head hid "ni" of MINI, the small line under WAVELINK: the title as a whole lost 3 percent, only that was counted, and nothing fired. A big word may
  // lose more (a third of the brush word HERE across the cap, as the reels have it): the share of the whole title is counted for it (plan)
  // F: the face from the eyes down (face()): a word that reaches behind it cannot stay, however little of it is hidden
  function hidden(word, H, small = false, F = null) {
    const a = area(word.box); if (!a || !H) return { share: 0, gone: 0 };
    const gone = area(meet(word.box, H)) * LIMIT.round, share = gone / a; if (share <= LIMIT.on) return { share: 0, gone: 0 };
    const n = Math.max(1, letters(word.text)), first = { ...word.box, x1: word.box.x0 + (word.box.x1 - word.box.x0) / n };
    return { share, gone, why: n <= LIMIT.short ? 'short' : F && area(meet(word.box, F)) > a * LIMIT.on ? 'face' : area(meet(first, H)) >= area(first) * LIMIT.first ? 'first' : small && share > LIMIT.small ? 'part' : null };
  }
  // how a share of a big word behind the head reads (HyperFrames' measure): 'floats' under LIMIT.float, 'reads' in the sweet range, else null
  const reads = share => (share > LIMIT.on && share < LIMIT.float ? 'floats' : share >= LIMIT.sweet[0] && share <= LIMIT.sweet[1] ? 'reads' : null);
  // zones: the face at each moment the words are up, [{ t, x0, y0, x1, y1, crown }]. on: a word lies on the head, so the title goes under the person.
  // move: it could not be read there, so it moves off the head instead. share: the most of the title the head hides at one moment
  function plan(words, zones, most) {
    let share = 0, bad = null, on = false; most = typeof most === 'number' ? most : MOST;
    for (const z of zones || []) {
      const H = head(z), up = (words || []).filter(w => z.t == null || (z.t >= (w.from ?? -1e9) && z.t < (w.to ?? 1e9))), tall = Math.max(0, ...up.map(w => w.box.y1 - w.box.y0)), hs = up.map(w => hidden(w, H, w.box.y1 - w.box.y0 < tall * 0.5, face(z))), all = up.reduce((n, w) => n + area(w.box), 0);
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
      const H = headFront === false ? null : head(zone), F = face(zone), els = new Map(), tall = new Map(); if (!H) return; for (const q of L) tall.set(q.el, Math.max(tall.get(q.el) || 0, q.box.px));
      for (const q of L) {
        if (!['title', 'caption'].includes(q.kind) || q.alpha < 0.9 || q.ring || q.fx) continue;
        const b = { x0: q.box.x, y0: q.box.y, x1: q.box.x + q.box.w, y1: q.box.y + q.box.h }, on = meet(b, H), all = ink(q, b), there = area(on) ? ink(q, on) : 0, e = els.get(q.el) || els.set(q.el, { all: 0, there: 0, q }).get(q.el);
        e.all += all; e.n = (e.n || 0) + 1; if (there <= Math.max(200, all * LIMIT.on)) continue; e.there += there;
        if (!q.back) { hit(q.el + 'front' + q.w, t, { why: 'front', w: q.w, start: q.start }); continue; }
        const nl = Math.max(1, letters(q.w)), first = { ...b, x1: b.x0 + (b.x1 - b.x0) / nl }, f1 = ink(q, first), fon = meet(first, H);
        const fc = F && meet(b, F), why = nl <= LIMIT.short ? 'short' : fc && area(fc) && ink(q, fc) > Math.max(200, all * LIMIT.on) ? 'face' : f1 > 0 && area(fon) && ink(q, fon) >= f1 * LIMIT.first ? 'first' : null;
        if (why) { e.said = true; hit(q.el + why + q.w, t, { why, w: q.w, start: q.start }); } else if (q.box.px < (tall.get(q.el) || 0) * 0.5 && there / Math.max(1, all) > LIMIT.small + LIMIT.more) (e.parts = e.parts || []).push({ w: q.w, share: there / Math.max(1, all) });
      }
      // the share of a whole title the head hides, as the reels are measured. One thing is said of a title: a word of it that cannot be read comes first
      // and a small word of a title the head hides too much of, though the title as a whole loses less (MINI under WAVELINK in Loop 4d)
      for (const [el, e] of els) { const p = e.q.back && !e.said && (e.parts || [])[0];
        if (p) hit(el + 'part' + p.w, t, { why: 'part', w: p.w, start: e.q.start, share: p.share }); else if (e.q.back && !e.said && e.there / Math.max(1, e.all) > most + LIMIT.more) hit(el + 'most', t, { why: 'most', w: e.q.say ? e.q.say.join(' ') : e.q.w, start: e.q.start, share: e.there / e.all }); }
    }
    const WHAT = { front: s => `the word "${s.w}" lies on the head, in front of it`, short: s => `the short word "${s.w}" is behind the head, where a word of ${LIMIT.short} letters or fewer cannot be read`, first: s => `the first letter of "${s.w}" is behind the head`, face: s => `"${s.w}" is behind the face from the eyes down, where a title crowds the face`, part: s => `the head hides ${Math.round(s.share * 100)} percent of the small word "${s.w}", where ${Math.round(LIMIT.small * 100)} is the most a small word can lose and be read`, most: s => `the head hides ${Math.round(s.share * 100)} percent of the title "${s.w}", where ${Math.round(most * 100)} is the most a big word can lose and be read` };
    const end = () => [...seen.values()].filter(s => s.n / fps >= LIMIT.last).map(s => ({ check: 'head', at: +s.at.toFixed(2), end: +s.to.toFixed(2), words: [s.w], what: WHAT[s.why](s), fix: FIX[s.why === 'front' ? 'front' : s.why === 'face' ? 'face' : 'most'], start: s.start }));
    return { frame, end };
  }
  // what an agent asked for with layer: front on a title or a word of it (set_word_edits), said back before the draft: in Loop 4d "Mini" was asked in front and
  // stayed behind the head, and nobody knew until the person saw it. titles: the titles of the edit. Returns one plain line for each that asked
  const asked = (titles = []) => titles.filter(t => t && (t.layer === 'front' || (t.words || []).some(w => w && w.layer === 'front'))).map(t => `"${t.say}": front puts it in front of everything else, never of the head. A word of it that lies on the head goes behind the head while it can be read there, and the title moves off the head when the head would hide a word that cannot be read then (a small one, a short one, its first letter, one behind the face from the eyes down, or more of the title than the head may hide): the storyboard says which.`);
  return { MOST, LIMIT, FIX, head, face, hidden, reads, plan, windows, start, asked };
});
