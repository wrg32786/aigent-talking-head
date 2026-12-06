// What someone types, in a line that says so (brief26 A0 typed-line): after "type", "ask", "write", "prompt", "search", "say" or "tell it", the words up to a
// comma, a full stop or the next "and", "but", "so", "then" or "because", two to ten of them. "Most people type one line and hope" types "one line"; "just ask
// it to plan your week" types "plan your week". A line longer than ten words is no chat line.
// In:  a line as it is said
// Out: typedOf(said) the words that are typed, as they are said, or null; tooLong(said) the plain reason a line that types more than ten words has no box, or null
'use strict';
const VERB = /\b(?:type|types|typed|typing|ask|asks|write|writes|prompt|prompts|search|searches|say|says|tell it|text)\b/i;
const SKIP = /^(?:it|them|this|chatgpt|claude|gemini|the|ai|to|for|in|just|a|an|something|like)$/i, STOP = /^(?:and|but|so|then|because|or|while|until|before|after)$/i;
function typedOf(said) {
  const t = String(said || ''), m = VERB.exec(t); if (!m) return null;
  const ws = t.slice(m.index + m[0].length).trim().split(/\s+/).filter(Boolean), out = []; let i = 0;
  while (i < ws.length && SKIP.test(ws[i].replace(/[^\p{L}\p{N}']/gu, '')) && out.length === 0 && !/^(?:one|two|three)$/i.test(ws[i])) i++;
  for (; i < ws.length; i++) { const w = ws[i], bare = w.replace(/[^\p{L}\p{N}'$%]/gu, ''); if (!bare || STOP.test(bare)) break; out.push(bare); if (/[,.;:!?]$/.test(w)) break; }
  return out.length >= 2 && out.length <= 10 ? out.join(' ') : null;
}
// the words after the verb, all of them up to the end of the thought: more than ten is no chat line, and the plan says so
function tooLong(said) { const t = String(said || ''), m = VERB.exec(t); if (!m || typedOf(said)) return null; const n = t.slice(m.index + m[0].length).split(/[,.;:!?]/)[0].trim().split(/\s+/).filter(Boolean).length; return n > 10 ? `It types ${n} words, more than a chat box shows, so this line has none.` : null; }
module.exports = { typedOf, tooLong };
