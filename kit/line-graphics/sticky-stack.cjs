// Sticky words stacked (brief26 A3): a line that is a run of three or four short beats ("Squat, push, pull, and rest", "Flour, water, salt, and time",
// "They write our content, build our courses, and post our reels") gets
// one line a beat, stacked, each coming up on its own word's onset, then all held together before they leave. It is the kit's line build (kit/overlay.html,
// titleBuild:line) with every said word kept, so each word keeps its time: the joining "and" rides small with the beat after it.
// In:  a line as it is said
// Out: stickyOf(said) { say, text, items, big } (say: the words it sits on; text: those words with | between the beats; items: the beats; big: the word of
//      each beat that comes up big, its thing: CONTENT, COURSES, REELS), or null; HOLD
'use strict';
const { SMALL, norm } = require('../script-sense/index.cjs').words, meaning = b => b.filter(w => !SMALL.has(norm(w)));
const HOLD = 0.6; // all of it stays up at least this long after the last beat lands (brief26 B2 holds a lockup 0.45 s)
function stickyOf(said) {
  const parts = String(said || '').split(/,\s*/).map(p => p.trim()).filter(Boolean); if (parts.length < 3 || parts.length > 4) return null;
  const beats = parts.map(p => p.replace(/[.!?;:]+$/, '').split(/\s+/).filter(Boolean)), items = beats.map(b => b.filter(w => !/^(and|or)$/i.test(w)));
  if (items.some(b => b.length < 1 || b.length > 4 || !meaning(b).length || meaning(b).length > 2)) return null; // a beat says one or two things ("write our content", lap1), in four words at most
  const bare = w => w.replace(/[^\p{L}\p{N}'$%]/gu, '');
  return { say: beats.flat().map(bare).join(' '), text: beats.map(b => b.map(bare).join(' ')).join('|'), items: items.map(b => b.map(bare).join(' ')), big: items.map(b => bare(meaning(b).pop())) };
}
module.exports = { stickyOf, HOLD };
