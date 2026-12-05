// The bold word of a caption line (brief26 B4, after Higgsfield 4.4). In Pheme's two-doors reel the bold word was often "It's", "it.", "Then", "Before" or
// "while", and a lone filler got a big line of its own. Will: "Most times the action would make sense bold." The order:
//   a number or a price ("$9" before "one"), the word they should write ("Comment DOORS"), a name (the person's names, or a capital inside the line), the
//   question word of a question (brief26 B3: "What" is the main word of "what does it cost?"), a negation (ISN'T, NO), the action word (a verb: build, pay,
//   type, spent, changed), else the longest word that is no small word or filler (then, before, after, while, when, because, still, also, really, very,
//   about, from are small here). A goal word (the point of the video) beats the plain longest. A line of only small words has none: it joins its neighbour.
// In:  the words of one caption line (strings), and { question (the sentence it is in asks), names [the person's names], goal (word) -> true for a goal word }
// Out: captionHero(words, o) { i, why } or null; captionHeroes(flips, o) the caption flips with hero set where none was (the person's own stays), and a
//      line with no hero joined to its neighbour
'use strict';
const W = require('./words.cjs');
const VERB = new Set([...W.IMPERATIVE, ...'spent built made paid typed learned changed grew sold lost won started quit moved wrote bought saved earned got gave took kept ran works runs pays builds grows sells wins helps helped'.split(' ')]);
const WHY = { number: 'a number or price people should remember', ask: 'the word they should write', name: 'a name', question: 'the main word of the question', negation: 'the word that turns it', action: 'the action', claim: 'what it is about', goal: 'the point of the video' };
function captionHero(words, o = {}) {
  const ws = (words || []).map(String), x = ws.map(W.norm), small = i => W.SMALL.has(x[i]) || W.FILLER.has(x[i]) || !x[i];
  const hit = (test, why) => { const i = ws.findIndex((w, k) => test(w, k)); return i >= 0 ? { i, why: WHY[why] } : null; };
  const names = new Set((o.names || []).map(n => W.norm(n)));
  return hit(w => /[$£€]\s?\d|\d/.test(w), 'number')
    || hit((w, k) => k > 0 && /^(comment|type|write|dm|reply)$/.test(x[k - 1]) && /^["“']?\p{Lu}{2,}/u.test(w), 'ask') // a code word in capitals: "Comment DOORS"
    || hit((w, k) => W.isNumber(w) && x[k] !== 'one', 'number')
    || hit((w, k) => names.has(x[k]) || (k > 0 && /^\p{Lu}\p{Ll}/u.test(w) && !small(k)), 'name')
    || (o.question ? hit((w, k) => W.QUESTION.has(x[k]), 'question') : null)
    || hit((w, k) => W.NEGATION.has(x[k]) && !/^else('s)?$/.test(x[k]), 'negation')
    || hit((w, k) => VERB.has(x[k]) || (x[k].length >= 5 && /ed$/.test(x[k]) && !small(k)), 'action')
    || (o.goal ? hit((w, k) => !small(k) && o.goal(x[k]), 'goal') : null)
    || (() => { const c = ws.map((w, k) => k).filter(k => !small(k) && x[k].length >= 3); if (!c.length) return null; const i = c.reduce((a, b) => (x[b].length > x[a].length ? b : a)); return { i, why: WHY.claim }; })();
}
// flips: kinetic caption lines with their words ([[start, end, word]]) as kit/autocaption.mjs makes them. The question a line is in is the sentence that ends
// with "?" after it, as far as the next full stop
function captionHeroes(flips, o = {}) {
  const out = [];
  flips.forEach((f, k) => {
    if (f.mode !== 0 || !Array.isArray(f.words)) { out.push(f); return; }
    const end = flips.slice(k).find(g => /[.?!]$/.test(String(g.text || '').trim())), h = f.hero !== undefined ? { i: [].concat(f.hero)[0] } : captionHero(f.words.map(w => w[2]), { ...o, question: !!end && /\?$/.test(String(end.text).trim()) });
    const prev = out[out.length - 1];
    if (!h && f.words.length <= 2 && prev && prev.mode === 0 && Array.isArray(prev.words) && f.start - prev.end < 0.6) { prev.words = [...prev.words, ...f.words]; prev.text = `${prev.text} ${f.text}`; prev.end = f.end; if (f._beatEnd !== undefined) prev._beatEnd = f._beatEnd; return; } // a lone filler joins the line before
    out.push(h ? { ...f, hero: [h.i] } : f);
  });
  return out;
}
module.exports = { captionHero, captionHeroes };
