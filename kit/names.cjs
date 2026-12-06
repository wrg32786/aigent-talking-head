// Names the way the person writes them. A name they gave (in a message, in their word list, in a fix of the transcript) is on screen with the same capitals and the
// same dash, also where a style sets everything else in capitals. The draft writes them (kit/reel.cjs), the overlay's page leaves them alone and checks them on every
// frame (kit/word-checks.mjs). kit/studio/names.mjs finds them.
// In: the names, what is said with its times, and the captions and titles of captions.js
// Out: the same captions and titles with each name as it is written ("keep": the words of one that capitals leave alone; "upper": a name a title sets in capitals,
//      as the big word of a caps hero style, all its words, or as the person wrote it; "asWritten" on a title: exactly as typed), the words of a take with the
//      same (cased), and a flag for a name that is not
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.Names = make(); })(this, () => {
  const up = String.prototype.toUpperCase, core = w => String(w).replace(/^[^\p{L}\p{N}@#$]+|['’]s$|[^\p{L}\p{N}%+]+$/gu, '').replace(/['’]s$/u, ''), bare = w => up.call(core(w)).replace(/[^\p{L}\p{N}]/gu, '');
  const plain = n => /^(\p{Lu}\p{Ll}*|\p{Lu}+)$/u.test(n); // an ordinary word but for its capitals (Mike, FREEDOM): the transcript says where it is the name
  const list = v => [...new Set((Array.isArray(v) ? v : String(v || '').split(';')).map(n => String(n).trim().replace(/\s+/g, ' ')).filter(Boolean))].sort((a, b) => b.length - a.length);

  // the words of a text that are in a name: for each word how it is written, or nothing. loose: an ordinary word counts as the name whatever its capitals are
  function find(words, names, loose = false) {
    const out = words.map(() => null), W = words.map(bare);
    for (let i = 0; i < W.length; i++) for (const n of W[i] ? names : []) {
      const want = bare(n), parts = n.split(' '); let got = '', j = i; while (j < W.length && got.length < want.length) got += W[j++];
      if (got !== want || parts.length !== j - i || (plain(n) && !loose && core(words[i]) !== n)) continue;
      parts.forEach((p, k) => { out[i + k] = core(p); }); i = j - 1; break;
    }
    // a run of two words or more of a longer name, with a part that has letters of its own in it, is that name too (lap5c: "THE AIGENT ACADEMY" of "The AIgent
    // Academy on Skool" knew only AIgent as the name, so the check flagged THE and ACADEMY in capitals)
    for (const n of names.filter(n => /\s/.test(n))) { const P = n.split(' '); for (let i = 0; i < W.length; i++) for (let j = 0; j < P.length && !out[i]; j++) {
      let k = 0; while (i + k < W.length && j + k < P.length && !out[i + k] && W[i + k] && W[i + k] === bare(P[j + k])) k++;
      if (k >= 2 && P.slice(j, j + k).some(p => !plain(p))) { for (let q = 0; q < k; q++) out[i + q] = core(P[j + q]); i += k - 1; break; } } }
    // a part with letters of its own (AIgent) is never another word
    const own = names.flatMap(n => n.split(' ')).filter(p => !plain(p) && !/^\p{Ll}+$/u.test(p)); return out.map((n, i) => n || core(own.find(p => bare(p) === W[i]) || '') || null);
  }
  // the words of a take ([[start, end, word]]) with each name as it is written, whatever capitals the transcript gave it: the transcript Studio shows and drafts
  // from. A word written all in capitals (FREEDOM) is that wherever it is said; an ordinary name (Mike) stays where the transcript says it is the name
  const cased = (words, names) => { const W = words || [], use = list(names).filter(n => !plain(n) || /^\p{Lu}{2,}$/u.test(n)), n = use.length ? find(W.map(w => w[2]), use, true) : []; return W.map((w, i) => (n[i] ? [w[0], w[1], String(w[2]).replace(core(w[2]), () => n[i]), ...w.slice(3)] : w)); };
  // what is said, where it is a name: [{ start, end, n, b }]
  const heard = (said, names) => find(said.map(s => s.word), names).map((n, i) => n && { start: said[i].start, end: said[i].end, n, b: bare(n) }).filter(Boolean);
  const during = (marks, w, a, z) => { const b = bare(w), m = b && marks.filter(m => m.b === b && m.start < z + 0.5 && m.end > a - 0.5).sort((x, y) => Math.abs(x.start - a) - Math.abs(y.start - a))[0]; return m ? m.n : null; };

  // a name of one word that was typed as two ("AIGENT OS") is one word again, with the times of both. caps: typed all in capitals in a title of their own, it
  // stays in capitals, with the name's own dash (lap3h: the agent's "AIGENT OS" came back as "aigent-os")
  function glue(f, names, caps = false) {
    const T = f.text.split(/([\s|]+)/), W = Array.isArray(f.words) && f.words.length === T.filter((w, i) => !(i % 2) && w).length ? f.words : null;
    for (const n of names.filter(n => !/\s/.test(n))) for (let i = 0; i < T.length; i += 2) {
      let j = i, got = bare(T[i]); while (got && got.length < bare(n).length && T[j + 1] === ' ') got += bare(T[j += 2]); if (j === i || got !== bare(n)) continue;
      const typed = T.slice(i, j + 1).join(''), m = caps && /\p{L}/u.test(typed) && typed === up.call(typed) ? up.call(n) : n;
      const a = i / 2, more = (j - i) / 2, shift = k => (k > a ? Math.max(a, k - more) : k); T.splice(i, j - i + 1, m); if (W) W.splice(a, more + 1, [W[a][0], W[a + more][1], m]);
      for (const e of f.each || []) e.i = shift(e.i); if (Array.isArray(f.hero)) f.hero = [...new Set(f.hero.map(shift))];
    }
    f.text = T.join('');
  }
  // flips of captions.js, in place. Returns a line for each name that was written another way
  // o.capsHero: the reel sets the big word of a title in capitals (captions.js titleRoles). A name that is that big word follows it (lap3f: "aigent-os" stayed in
  // small letters under a caps hero style), and so does a name the person or the agent wrote in capitals in a title of theirs: their capitals are the override.
  // A title the person asked for (asked, or their edit of a card) has the name as they typed it, small letters too (lap4a: "go with small letters for now")
  function write(flips, names, said = [], o = {}) {
    const marks = heard(said, names), log = [];
    for (const f of flips) {
      const own = f.mode === 7 && (f.wordEdit || f.cardEdit || f.asked != null), theirs = f.mode === 7 && (f.cardEdit || f.asked != null), keep = [], upper = [], was = JSON.stringify([f.text, f.words]); if (typeof f.text === 'string') glue(f, names, own);
      const key = f.mode === 7 && typeof f.key === 'string' ? [...f.key.split(/\s+/), f.key].map(bare) : []; // the whole key too: "AIGENT OS" is the name aigent-os
      for (const k of ['text', 'name', 'sub', 'left', 'right', 'title']) {
        if (typeof f[k] !== 'string' || !f[k].trim()) continue;
        const T = f[k].split(/([\s|]+)/), at = T.map((_, i) => i).filter(i => !(i % 2) && T[i]), W = k === 'text' && Array.isArray(f.words) && f.words.length === at.length && Array.isArray(f.words[0]) ? f.words : null;
        const free = find(at.map(i => T[i]), names, !W);
        at.forEach((i, q) => { const n = (W && during(marks, T[i], W[q][0], W[q][1])) || free[q]; if (!n) return;
          const caps = /\p{L}/u.test(core(T[i])) && core(T[i]) === up.call(core(T[i])) && core(T[i]) !== n; // typed in capitals
          if (f.mode === 7 && f.asWritten) { keep.push(core(T[i])); return; } // a title they asked to keep as written: exactly as typed, the style's capitals too
          const small = /\p{Ll}/u.test(core(T[i])) && !/\p{Lu}/u.test(core(T[i])); // typed all in small letters in a title they asked for: their answer to a caps style (lap4a)
          if (k === 'text' && ((o.capsHero && key.includes(bare(n)) && !(theirs && small)) || (own && caps))) { upper.push(n); return; } // capitals win here: the big word of a caps style, or typed so
          keep.push(n); T[i] = T[i].replace(core(T[i]), () => n); if (W) W[q][2] = String(W[q][2]).replace(core(W[q][2]), () => n); });
        f[k] = T.join('');
      }
      if (upper.length) f.upper = [...new Set(upper)]; else delete f.upper;
      if (keep.length) f.keep = [...new Set(keep)]; else delete f.keep;
      if (was !== JSON.stringify([f.text, f.words])) log.push(`names: written the way you write them in "${String(f.text).replace(/\|/g, ' ')}"`);
    }
    return log;
  }
  // a draft is done, or a render starts: the names of the video (jobs/<job>/names.json) go into its captions.js. Only runs in Node
  function into(build) {
    const fs = require('fs'), path = require('path'), R = require('./rules.cjs'), S = require('./spoken.cjs'), file = path.join(build, 'captions.js'), json = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
    if (!fs.existsSync(file)) return [];
    const caps = R.readCaptions(file), names = list((json(path.join(path.dirname(path.resolve(build)), 'names.json')) || {}).names || caps.names), cut = json(path.join(build, 'cut.json')); if (!names.length) return [];
    let said = []; try { said = S.timeline(cut.segs, build); } catch { /* no transcript: the names alone */ }
    // what was said, with their case: a word they wrote in capitals (FREEDOM) is that word wherever it is said, also in clips read again.
    // shortcut: every time the word is said; upgrade to the phrase they wrote it in if an ordinary word is said in another sense
    const sc = cased(said.map(x => [x.start, x.end, x.word]), names); said = said.map((x, i) => ({ ...x, word: sc[i][2] }));
    let roles = null; try { roles = require('./look.cjs').open(build).look.words.titleRoles; } catch { /* no look: no caps hero style */ }
    const log = write(caps.flips, names, said, { capsHero: ((roles || {}).caps || []).includes('hero') }); caps.names = names; fs.writeFileSync(file, 'window.CAPTIONS=' + JSON.stringify(caps, null, 1) + ';\n'); return log;
  }

  // ---------- in the page ----------
  let now = [], always = [], skip = []; const made = new WeakMap(), rule = w => [new RegExp(`(^|[^\\p{L}\\p{N}])${up.call(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=[^\\p{L}\\p{N}]|$)`, 'gu'), w];
  // the words that keep their case everywhere, but for the names the element drawn now sets in capitals (skip: its "upper"; lap4a: the shipped word list kept
  // "aigent-os" in small letters, so a caps hero of it was drawn "aigent-os" whatever the title said)
  const still = () => (skip.length ? always.filter(([, w]) => !skip.includes(bare(w))) : always);
  // everything that is set in capitals from here on leaves the names as they are. always: words that keep their case everywhere ("keepCase", kit/glossary.cjs)
  function capitals(words = []) {
    always = words.filter(w => typeof w === 'string' && w.trim()).map(rule);
    String.prototype.toUpperCase = function () { const s = String(this); let x = up.call(s); for (const [r, w] of still()) x = x.replace(r, (m, a) => a + w); for (const [r, w] of now) if (s.includes(w)) x = x.replace(r, (m, a) => a + w); return x; };
  }
  // the element that is drawn next
  const on = o => { skip = o && Array.isArray(o.upper) ? o.upper.map(bare) : []; if (!o || !o.keep) { now = []; return; } if (!made.has(o)) made.set(o, o.keep.map(rule)); now = made.get(o); };
  const kept = w => [...now, ...still()].some(([, n]) => n === core(w)); // a word that keeps its letters as they are

  // the check of every frame, next to the others (kit/word-checks.mjs)
  function start({ names = [], said = [], fps = 24, flips = [] } = {}) {
    const marks = heard(said, list(names)), own = new Map(list(names).filter(n => !plain(n) && !/\s/.test(n)).map(n => [bare(n), n])), seen = new Map();
    const caps = (flips || []).filter(f => f && Array.isArray(f.upper)).map(f => [+f.start, f.upper]); // a name a title sets in capitals on purpose (write)
    const asIs = (flips || []).filter(f => f && f.mode === 7 && f.asWritten).map(f => +f.start); // a title they asked to keep as written
    function frame(f, t, L) {
      for (const q of L) {
        if (q.alpha < 0.6 || q.part || q.fx || q.ring) continue; // letters an effect is still changing
        const n = during(marks, q.w, q.from, q.to) || own.get(bare(q.w)); if (!n || core(q.w) === n) continue;
        if ((core(q.w) === up.call(n) && caps.some(([a, u]) => Math.abs(a - q.start) < 0.002 && u.includes(n))) || asIs.some(a => Math.abs(a - q.start) < 0.002)) continue;
        const e = seen.get(q.el) || { at: t, start: q.start, words: new Map() }, w = e.words.get(n) || { w: core(q.w), x: q.box.x + q.box.y * 9, frames: 0 }; w.frames++; e.to = t; e.words.set(n, w); seen.set(q.el, e);
      }
    }
    const end = () => [...seen.values()].map(e => ({ ...e, l: [...e.words].filter(([, w]) => w.frames / fps >= 0.2).sort((a, b) => a[1].x - b[1].x) })).filter(e => e.l.length).map(e => ({ check: 'name', at: +e.at.toFixed(2), end: +e.to.toFixed(2), words: e.l.map(([, w]) => w.w),
      what: `"${e.l.map(([, w]) => w.w).join(' ')}" is not how they write it: ${e.l.map(([n]) => n).join(' ')}`, fix: 'Type the name letter for letter, or leave the text of that title out: Studio writes what is said the way they write it.', start: e.start }));
    return { frame, end };
  }
  // a text on a page of ours that sets it in capitals (a B-roll card): its names are written as they are, and stay so. esc: makes a piece safe to put in the page
  const html = (text, names, esc = x => x) => { const T = String(text).split(/(\s+)/), at = T.map((_, i) => i).filter(i => !(i % 2) && T[i]), n = names.length ? find(at.map(i => T[i]), names, true) : []; return T.map((w, i) => { const name = n[at.indexOf(i)]; return name ? `<span style="text-transform:none">${esc(w.replace(core(w), () => name))}</span>` : esc(w); }).join(''); };
  return { list, find, cased, write, into, capitals, on, kept, start, html };
});
