// Beat-timed effects (brief26 A7): an effect the plan puts on a line fires on the voice of its word, not on a music beat. Each fire of the plan says which word
// of its line it is on ({ at: index of the word in the line, snap: 'onset' }), and this is the one function that turns that into a time: the start of that word
// on the reel's clock, which kit/word-onset makes the word's onset less 0.06 s, on a frame (Higgsfield 4.3 and 7.4: a word, a hit and a focus zoom come one
// or two frames before the sound). Music beat-sync (kit/beats.py) stays for the bed.
// In:  the reel's words [{ start, end, word }] (kit/spoken.cjs timeline), a line { start, end }, and the index of a word in it
// Out: onsetAt(words, line, at) { i, start, word } (i: the index in words), or null when the line has no such word
'use strict';
function onsetAt(words, line, at) {
  const mine = (words || []).map((w, i) => ({ ...w, i })).filter(w => (w.start + w.end) / 2 >= line.start && (w.start + w.end) / 2 < line.end), w = mine[+at];
  return w ? { i: w.i, start: w.start, word: w.word } : null;
}
module.exports = { onsetAt };
