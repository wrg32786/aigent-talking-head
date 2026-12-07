// Sticky words stacked (brief26 A3): a line that is a run of three or four short beats ("Squat, push, pull, and rest", "Flour, water, salt, and time",
// "They write our content, build our courses, and post our reels") gets
// one line a beat, stacked, each coming up on its own word's onset, then all held together before they leave. It is the kit's built list (kit/overlay.html,
// titleBuild:built-list), each row on its item’s onset: the joining "and" rides with the beat after it, and a beat that leads in with small words is its thing alone.
// In:  a line as it is said
// Out: stickyOf(said) { say, text, items, big } (say: the words it sits on; text: those words with | between the beats; items: the beats; big: the word of
//      each beat that comes up big, its thing: CONTENT, COURSES, REELS), or null; HOLD
'use strict';
const { SMALL, norm } = require('../script-sense/index.cjs').words, meaning = b => b.filter(w => !SMALL.has(norm(w)));
const HOLD = 0.6; // all of it stays up at least this long after the last beat lands (brief26 B2 holds a lockup 0.45 s)
function stickyOf(said, planned = false) {
  const textSaid = String(said || '');
  const split = planned && !textSaid.includes(',') ? /\s+(?=and\s+|or\s+)/i : /,\s*/;
  const parts = textSaid.split(split).map(p => p.trim()).filter(Boolean); if (parts.length < (planned ? 2 : 3) || parts.length > 4) return null;
  const beats = parts.map(p => p.replace(/[.!?;:]+$/, '').split(/\s+/).filter(Boolean)), items = beats.map(b => b.filter(w => !/^(and|or)$/i.test(w)));
  if (items.some(b => b.length < 1 || b.length > 4 || !meaning(b).length || meaning(b).length > 2)) return null; // a beat says one or two things ("write our content", lap1), in four words at most
  const bare = w => w.replace(/[^\p{L}\p{N}'$%]/gu, '');
  // a beat that leads in with small words ("They write our content", "build our courses") is drawn as its thing alone (CONTENT, COURSES): lap3, the whole sentence
  // in three small lines left each item small and the head on top of them. A beat of things only ("salt and time") stays as it is said
  const big = items.map(b => bare(meaning(b).pop())), text = beats.map((b, k) => (b.some(w => SMALL.has(norm(w)) && !/^(and|or)$/i.test(w)) ? big[k] : b.map(bare).join(' '))).join('|');
  return { say: beats.flat().map(bare).join(' '), text, items: items.map(b => b.map(bare).join(' ')), big };
}
module.exports = { stickyOf, HOLD };
