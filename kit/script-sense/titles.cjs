// What a line is doing wins over a title put on it, by the agent or by hand (lap1, 2026-12-05). On the live path the agent moved the gold off "aigent-os",
// the name the line is about, onto "operating system" when the brush made the name hard to read; a list line got one big CONTENT; and a cluster scattered
// "two", "away" and "too" round the head on a calm take. Each title is checked against the line it is on, and changed where it would lose what the line does:
//   the hero stays the big word   a title in the hero's part of the line (no comma or full stop between them) has the hero as its big word, and one that left
//                                 the hero out takes it in, up to MOST words. A brush word then lies on a word beside the hero (kit/brush-title.cjs rows)
//   a list is a list              a title on a list line is the stacked list: each item comes up as it is said, its thing big (kit/line-graphics stickyOf)
//   words round the head need     a cluster puts each word in a spot of its own: it needs COMPANY words besides its big ones that say something; with fewer
//   company                       the title is its big words alone and the rest stays in the captions, so no lone small word floats over the shot
// A title the person asked for (asked: the id of their message) is theirs and stays as it is.
// In:  titles as word edits ({ say, effect: [ids], hero, words, text, asked }, kit/word-edits.cjs), and the lines ({ said, class, hero: [words], kind }, index.cjs
//      sense: kind is how the hero was found; only a name, a number, the ask, a "not" or the agent's own reading wins over a title's big word)
// Out: guard(titles, lines) { titles (new objects, same order), notes: [what changed and why, in plain words, for the agent] }
'use strict';
const W = require('./words.cjs'), lists = require('../built-list.cjs');
const MOST = 7, COMPANY = 2, STRONG = ['name', 'number', 'ask', 'negation', 'agent']; // heroes sure enough to win over a title's own
const toks = s => String(s || '').split(/\s+/).filter(Boolean), bare = w => String(w).replace(/^[^\p{L}\p{N}$£€]+|[^\p{L}\p{N}%'’-]+$/gu, '');
const at = (ws, sub, from = 0) => { for (let i = from; i + sub.length <= ws.length; i++) if (sub.every((w, j) => ws[i + j] === w)) return i; return -1; };
const up = ws => ws.map(w => bare(w).toUpperCase()).join(' '), q = ws => `"${ws.map(bare).join(' ')}"`;
const ends = w => /[,.;:!?]["'”’)]*$/.test(w); // a clause ends after this word

function guard(titles, lines) {
  const notes = [], LG = require('../line-graphics/index.cjs'); // here, not on top: line-graphics reads this module's word tables
  const out = (titles || []).map(t0 => {
    const t = { ...t0 }, fx = [].concat(t.effect || []), sw = toks(t.say).map(W.norm);
    const pickedPile = fx.some(lists.pile);
    const itemText = pickedPile && t.text?.includes('|') && lists.rows(t.text).length <= 4 && !t.words?.some(w=>w.place || w.at);
    if ((t.text && !itemText) || t.learned || t.asked != null || !sw.length) return t; // its own text, an effect learned from a reel, or one the person asked for (asked: their message): theirs as it is
    const L = (lines || []).find(l => at(toks(l.said).map(W.norm), sw) >= 0); if (!L) return t;
    if(itemText){
      if(L.class !== 'list')return t;
      return {...t,effect:['titleBuild:built-list'],listLayout:t.listLayout || 'zones'};
    }
    const raw = toks(L.said), ws = raw.map(W.norm), p = at(ws, sw), H = (L.hero || []).map(W.norm).filter(Boolean);
    if (L.class === 'list') {
      const st = LG.stickyOf(L.said,true); if (!st) return t;
      if (fx.includes('titleBuild:built-list')) return { ...t, say: st.say, text: st.text, ...(pickedPile && !t.listLayout ? {listLayout:'zones'} : {}) };
      notes.push(`${q(raw)} is a list: ${st.big.map(w => w.toUpperCase()).join(', ')} each come up big as they are said, and stay visible together, instead of ${fx.length ? 'one title on ' + q(toks(t.say)) : 'one word'}.`);
      const { hero, key, words, ...keep } = t; return { ...keep, say: st.say, effect: ['titleBuild:built-list'], ...(pickedPile && !t.listLayout ? {listLayout:'zones'} : {}), text: st.text }; // a stack: every line as wide as the others, so each item is big (kit/title-stack.cjs)
    }
    const h = H.length ? at(ws, H) : -1, inside = h >= p && h + H.length <= p + sw.length;
    if (h >= 0 && STRONG.includes(L.kind)) { // a name, a number, the ask, a "not": the hero wins. A guessed one (the longest word) leaves their choice alone
      const a = Math.min(p, h), z = Math.max(p + sw.length, h + H.length); // the span with the hero in it
      if (!inside) { // the title left the hero out
        if (raw.slice(a, z - 1).some(ends) || z - a > MOST) return t; // another part of the line: its own title
        notes.push(`${up(raw.slice(h, h + H.length))} is what the line is about, so the title on ${q(toks(t.say))} takes it in and it is the big word: ${q(raw.slice(a, z))}.`);
        t.say = raw.slice(a, z).map(bare).join(' ');
      } else if (t.hero && !toks(t.hero).every(w => H.includes(W.norm(w))) && at(toks(t.hero).map(W.norm), H) < 0) notes.push(`${up(raw.slice(h, h + H.length))} stays the big word of ${q(toks(t.say))}, not ${up(toks(t.hero))}: it is what the line is about. A brush word goes on a word beside it.`);
      if (!(t.hero && at(toks(t.hero).map(W.norm), H) >= 0)) { t.hero = raw.slice(h, h + H.length).map(bare).join(' '); delete t.key; } // their big words with the hero in them stand
      if (t.words) t.words = t.words.map(x => (x.size === 'huge' && at(H, [W.norm(x.word)]) < 0 ? { ...x, size: 'medium' } : x)); // one huge word: the hero
    }
    // words round the head, each in its own spot: with too few words besides the big ones that say something, the big ones alone
    if (fx.includes('titleBuild:cluster') || (t.words || []).some(x => x.place || x.at)) {
      const s0 = at(ws, toks(t.say).map(W.norm)), mine = raw.slice(s0, s0 + toks(t.say).length), K = toks(t.hero || t.key || (inside ? H.join(' ') : '')).map(W.norm), k = at(mine.map(W.norm), K);
      const rest = mine.filter((w, i) => (i < k || i >= k + K.length) && ['content', 'number'].includes(W.kind(w)));
      if (K.length && k >= 0 && mine.length > K.length && rest.length < COMPANY) { // with only its big words there is nothing to scatter
        notes.push(`Only ${up(mine.slice(k, k + K.length))} comes up big on ${q(mine)}: ${rest.length ? `${q(rest)} alone round the head` : 'small words alone round the head'} would look scattered, so the rest stays in the captions.`);
        const { words, key, ...keep } = t; return { ...keep, say: mine.slice(k, k + K.length).map(bare).join(' '), hero: mine.slice(k, k + K.length).map(bare).join(' '), effect: fx.map(x => (x === 'titleBuild:cluster' ? 'titleBuild:word' : x)) };
      }
    }
    return t;
  });
  return { titles: out, notes };
}
module.exports = { guard, MOST, COMPANY };
