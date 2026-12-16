// The text check: is every word on screen readable, on every frame? It runs in the overlay's page (kit/render.mjs), so the storyboard, the
// quick preview and the render are all checked the same way, and it looks inside the scenes an agent made too (kit/scene-words.mjs).
// What it finds is written to textflags.json, each with its time, its words and a plain reason. The storyboard is not ready while one is open.
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.TextCheck = make(); })(this, () => {
  // seconds a thing has to last to count: an entrance may cross another word or stretch for a moment
  const LAST = { touch: 0.15, stretch: 0.25, order: 0.15, face: 0.2, cut: 0.25, lean: 0.25 }, STRETCH = 1.12, LEAN = 50, SIDE = 34, FIX = {
    'letters on letters': 'Show one of them at a time, or give each its own room.',
    'text on text': 'Move one of them to a free spot, end it before the other starts, or leave the smaller one out.',
    stretched: 'Set the letters in their own shape: pick a size, and never force a width or a height (no textLength, preserveAspectRatio none or scaleY).',
    'word order': 'Put the words in the order they are said: the first one above or to the left.',
    'on the face': 'Give the words another place (above, chest, left, right), or put them behind the person.',
    'cut off': 'Make it smaller, or move it in from the edge.',
    steep: 'Set it straight. A curve goes over the middle of the head, and no letter of it stands steeper than 42 degrees.',
    'a curve to one side': 'Put the middle of the curve over the middle of the head, or set the title straight.',
  };
  const norm = w => String(w).toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''), box = b => ({ x0: b.x, y0: b.y, x1: b.x + b.w, y1: b.y + b.h, px: b.px });
  const over = (a, b, m = 0) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > -m && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > -m;
  // how each letter of a word leans, in degrees
  const leans = q => (q.d || []).filter(x => x.m).map(x => Math.atan2(x.m[1], x.m[0]) * 180 / Math.PI), avg = l => l.reduce((a, b) => a + b, 0) / (l.length || 1);
  const quote = l => `"${l.join(' ')}"`;
  const far = (a, b) => { const v = c => { const m = /^#([0-9a-f]{6})$/i.exec(c) ? [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)) : (String(c).match(/[\d.]+/g) || [0, 0, 0]).slice(0, 3).map(Number); return m; }, A = v(a), B = v(b); return Math.hypot(...A.map((x, i) => x - B[i])); };

  // meets(a, b, gap): do their letters share ink, or come closer than gap? inFace(word, zone): its letters on the face, in pixels.
  // flipped(A, B): does B read before A? (kit/overlay.html has all three.) said: [{ start, end, word }] on the same clock
  function start({ fps = 24, W = 1080, H = 1920, meets = () => true, inFace = () => 1e9, flipped = () => false, said = [] } = {}) {
    const open = new Map(), shut = [], T = [];
    const hit = (check, key, f, o) => { const k = check + '|' + key; let r = open.get(k); if (r && f - r.z > 2) { shut.push(r); r = null; } if (!r) open.set(k, r = { check, a: f, z: null, n: 0, A: new Map(), B: new Map(), ...o }); if (r.z !== f) r.n++; r.z = f; for (const [m, l] of [['A', o.wa], ['B', o.wb]]) for (const w of l || []) r[m].set(w, 1); if (o.k > (r.k || 0)) { r.k = o.k; r.tall = o.tall; } };
    const seq = new Map(), near = new Map(); // the words of each element in order; and two words that stand still are only looked at once
    const touch = (a, b, gap) => { const k = [a, b].map(q => `${q.id}@${Math.round(q.box.x)},${Math.round(q.box.y)},${Math.round(q.box.w)}`).join('|'); if (!near.has(k)) near.set(k, !!meets(a, b, gap)); return near.get(k); };
    // which spoken word each word of one element is: the stretch of speech round its time that has most of its words, in the order they are said.
    // A title with words nobody says there goes by its own text
    const span = new Map(), heard = said.map(x => norm(x.word)), stretch = (el, T, q) => {
      if (!span.has(el)) { let b = null; heard.forEach((_, i) => { if (said[i].end < q.from - 2 || said[i].start > q.to + 2) return; const have = heard.slice(i, i + T.length), n = T.filter(w => { const k = have.indexOf(w); if (k >= 0) have[k] = null; return k >= 0; }).length, d = Math.abs(said[i].start - q.from); if (!b || n > b.n || (n === b.n && d < b.d)) b = { n, d, i }; }); span.set(el, b && b.n >= Math.max(2, T.length * 0.7) ? [b.i, b.i + T.length] : null); }
      return span.get(el); };
    const order = (el, L) => { const T = L[0].say || seq.get(el).map(norm), at = stretch(el, T, L[0]); if (!at && L[0].say) { const t = [...T]; return L.map(q => { const k = t.indexOf(norm(q.w)); if (k >= 0) t[k] = null; return k; }); } if (!at) return L.map(() => -1); const used = new Set(); return L.map(q => { for (let k = at[0]; k < at[1]; k++) if (!used.has(k) && heard[k] === norm(q.w)) { used.add(k); return k; } return -1; }); };

    // L: every word on screen at t, each { el, kind, w, box: { x, y, w, h, px }, alpha, color, st, font, d, back, from, to } and, when its
    // element says so, stack (a word laid over another on purpose), ring, fx (a title effect that moves its letters), room: { x0, y0, x1, y1 }.
    // zone: the face then, or null when none is on screen
    function frame(f, t, L, zone) {
      const up = L.filter(q => q.alpha >= 0.35 && q.box.px >= 10); for (const q of up) q.id = q.el + '/' + q.w;
      for (let i = 0; i < up.length; i++) for (let j = i + 1; j < up.length; j++) {
        const a = up[i], b = up[j], same = a.el === b.el; if (a.d && a.d === b.d) continue;
        if (same && (a.ring || a.fx || a.part || b.part || (a.stack && (a.font !== b.font || far(a.color, b.color) > 60)) || (a.font !== b.font && a.kind === 'scene' && far(a.color, b.color) > 60))) continue; // an effect in the middle of its move, or a script word over a bold one, with the small line on its foot in another color
        if (a.ring && b.ring) continue;
        const gap = same ? 0 : 5; if (!over(box(a.box), box(b.box), gap - 2) || !touch(a, b, gap)) continue;
        // the one in front first: the bigger of the two is what people see
        const [p, q] = !same && b.box.px > a.box.px ? [b, a] : [a, b]; if (same) hit('letters on letters', a.el, f, { p, q, wa: [a.w], wb: [b.w] }); else hit('text on text', [p.el, q.el].join('+'), f, { p, q, wa: [p.w], wb: [q.w] });
      }
      const els = new Map(); for (const q of up) (els.get(q.el) || els.set(q.el, []).get(q.el)).push(q); for (const [el, l] of els) if (l.length > (seq.get(el) || []).length) seq.set(el, l.map(q => q.w));
      for (const q of up) {
        const s = q.st || 1, k = Math.max(s, 1 / s); if (k > STRETCH && !q.fx && !q.ring) hit('stretched', q.id, f, { p: q, wa: [q.w], k, tall: s > 1 });
        const b = box(q.box), R = q.room || { x0: 0, y0: 0, x1: W, y1: H }, m = (lo, hi) => Math.max(6, (hi - lo) * 0.04);
        if (!q.ring && (b.x0 < R.x0 - m(b.x0, b.x1) || b.x1 > R.x1 + m(b.x0, b.x1) || b.y0 < R.y0 - m(b.y0, b.y1) || b.y1 > R.y1 + m(b.y0, b.y1)) && over(b, R)) hit('cut off', q.el, f, { p: q, wa: [q.w], own: !!q.room });
        if (!q.ring && !q.fx && !q.part && Math.abs(avg(leans(q))) > LEAN) hit('steep', q.el, f, { p: q, wa: [q.w] });
        if (zone && !q.back && over(b, zone) && inFace(q, zone) > Math.max(200, q.box.w * q.box.h * 0.02)) hit('on the face', q.el, f, { p: q, wa: [q.w] });
      }
      for (const [el, l] of els) {
        // a curve: its letters lean from one side to the other, and as far on both
        const A = l.some(q => q.ring || q.fx) ? [] : l.flatMap(leans), lo = Math.min(...A), hi = Math.max(...A); if (A.length > 5 && l.length >= (seq.get(el) || []).length && hi - lo > 45 && Math.abs(hi + lo) > SIDE) hit('a curve to one side', el, f, { p: l[0], wa: l.map(q => q.w) });
        if (l.length < 2 || l.some(q => q.ring || q.fx || q.stack) || !(l[0].kind === 'title' || l[0].kind === 'scene')) continue;
        const n = order(el, l), s = l.map((q, i) => ({ q, n: n[i] })).filter(x => x.n >= 0).sort((a, b) => a.n - b.n);
        for (let i = 0; i + 1 < s.length; i++) if (s[i + 1].n - s[i].n < 4 && flipped(box(s[i].q.box), box(s[i + 1].q.box), l.length < 4 && l[0].kind === 'title')) hit('word order', el + s[i].q.w + s[i + 1].q.w, f, { p: s[i].q, wb: [s[i + 1].q.w, s[i].q.w] });
      }
      T[f] = t;
    }
    // the flags, the first in time first
    function end() {
      const out = [], long = [...shut, ...open.values()].filter(r => r.n / fps >= { 'letters on letters': LAST.touch, 'text on text': LAST.touch, stretched: LAST.stretch, 'word order': LAST.order, 'on the face': LAST.face, 'cut off': LAST.cut, steep: LAST.lean, 'a curve to one side': LAST.lean }[r.check] - 1e-6);
      // each word stretches for itself (they come in one after the other), and the ones that stay stretched are one flag
      const L = long.filter(r => { const m = r.check === 'stretched' && long.find(x => x.check === r.check && x.p.el === r.p.el); if (!m || m === r) return true; m.a = Math.min(m.a, r.a); m.z = Math.max(m.z, r.z); for (const w of r.A.keys()) m.A.set(w, 1); if (r.k > m.k) Object.assign(m, { k: r.k, tall: r.tall }); return false; });
      for (const r of L) {
        const list = (m, q) => { const l = seq.get((q || r.p).el) || []; return q && q.ring ? [q.text] : [...m.keys()].sort((x, y) => l.indexOf(x) - l.indexOf(y)); }, a = list(r.A, r.p), b = r.check === 'word order' ? [...r.B.keys()] : list(r.B, r.q), name = q => ({ caption: 'the caption', title: 'the title', graphic: 'the graphic', scene: q.small ? 'the small caption' : 'the graphic' })[q.kind] || 'the text', at = r.a / fps, to = (r.z + 1) / fps;
        const what = r.check === 'letters on letters' ? `the letters of ${quote([...new Set([...a, ...b])])} lie on each other, so nobody can read them` : r.check === 'text on text' ? `${name(r.p)} ${quote(a)} sits on ${name(r.q)} ${quote(b)}`
          : r.check === 'stretched' ? `${quote(a)} is ${r.tall ? 'stretched tall' : 'squeezed flat'}: ${r.k.toFixed(1)} times off the shape of its font` : r.check === 'word order' ? `it reads "${b.join(' ')}", and "${b.slice().reverse().join(' ')}" is what is said`
            : r.check === 'on the face' ? `${quote(a)} covers the face` : r.check === 'steep' ? `${quote(a)} stands so steep that people have to tilt their head` : r.check === 'a curve to one side' ? `the curve of ${quote(a)} hangs to one side` : `${quote(a)} is cut off by the edge of ${r.own ? 'its own box' : 'the frame'}`;
        const held = r.p.lock || (r.q && r.q.lock); // what was locked stays, and is said
        out.push({ check: r.check, at: +at.toFixed(2), end: +to.toFixed(2), words: [...new Set([...a, ...b])], what: held ? `${what} (it is locked there)` : what, fix: held ? 'Its place is locked, so Studio did not move it: lock it somewhere free, or take the lock off.' : FIX[r.check], start: r.p.start });
      }
      return out.sort((x, y) => x.at - y.at || (x.check < y.check ? -1 : 1));
    }
    return { frame, end };
  }
  // textcheck.json looks at whole elements and left out the words inside one title, so it could say no overlap beside a textflags.json that names six. This
  // writes those into it: every reader of either file gets the same answer. tc: textcheck.json; flags: textflags.json. Returns tc
  function into(tc, flags, fps = 24) {
    const on = (flags || []).filter(x => x.check === 'letters on letters' || x.check === 'text on text'), hit = new Set((tc.clashes || []).map(c => Math.round(c.t * fps))), had = hit.size, pairs = [...(tc.pairs || [])], clashes = [...(tc.clashes || [])];
    for (const x of on) {
      const a = x.words[0], b = x.words.slice(1).join(' '), f0 = Math.round(x.at * fps), f1 = Math.max(f0 + 1, Math.round(x.end * fps)), kinds = ['word', 'word'];
      if (clashes.some(c => c.t >= x.at - 0.05 && c.t <= x.end + 0.05 && x.words.some(w => `${c.a} ${c.b}`.toLowerCase().includes(String(w).toLowerCase())))) continue; // it has this one
      for (let f = f0; f < f1; f++) hit.add(f); pairs.push({ a, b, kinds, from: x.at, to: x.end, frames: f1 - f0, maxPx: null }); clashes.push({ t: x.at, a, b, kinds, px: null });
    }
    return hit.size === had ? tc : { ...tc, clashFrames: Math.max(tc.clashFrames || 0, hit.size), pairs, clashes: clashes.slice(0, 200) };
  }
  return { start, into, FIX };
});
