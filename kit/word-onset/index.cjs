// Word onsets: when each word is heard, and when what says it comes on screen. Higgsfield section 4, the foundation the rest of the edit is placed on: every
// caption, title, graphic and B-roll anchor reads these times (kit/spoken.cjs wordsReader, the one clock), the voice is never moved, cuts keep their own
// rules (kit/cutpoints.cjs). A word comes on 0.06 s before its sound, on the frame grid: a caption that starts on the very frame of the sound reads late,
// because the eye waits for it to land (section 4.3). Its parts are private: islands.cjs (the voice between its pauses), heard.cjs (each word's onset),
// titles.cjs (a title comes up on its first word, never after it), hook.cjs (the reel opens on its big word: lap5d).
// In:  words [[start, end, word, ...]] on one file's clock and that file's envelope (kit/cutpoints.cjs envelopeSync), or a time in seconds
// Out: islands(env), onsets(words, env) [{ i, start, onset, how }], heard(words, env) the words starting LEAD before their onset, show(t) frame_snap(t),
//      onTime(flips), hookFirst(caps) and into(build): titles on their first word and the first title from the first frame, with what moved in plain lines
'use strict';
const { islands } = require('./islands.cjs');
const { onsets, heardWords } = require('./heard.cjs');
const { onTime } = require('./titles.cjs');
const phrase = require('./phrase.cjs');
const { hookFirst } = require('./hook.cjs');
// the one call a draft and a render make, last of their passes: build/captions.js
function into(build) {
  const fs = require('fs'), file = require('path').join(build, 'captions.js'); if (!fs.existsSync(file)) return [];
  const caps = require('../rules.cjs').readCaptions(file);
  const cut = require('path').join(build, 'cut.json');
  const spoken = fs.existsSync(cut) && caps.flips?.some(f => f.mode === 7 && f.phrase && !f.words?.length)
    ? require('../spoken.cjs').timeline(JSON.parse(fs.readFileSync(cut)).segs || [], build) : [];
  const log = [...phrase.restore(caps.flips, spoken), ...onTime(caps.flips), ...hookFirst(caps)]; if (log.length) fs.writeFileSync(file, 'window.CAPTIONS=' + JSON.stringify(caps, null, 1) + ';\n'); return log;
}
const LEAD = 0.06, FPS = 24; // the kit's reels are 24 fps (kit/rules.cjs)
// on the frame grid of the reel, never before 0: the frame's time to the millisecond below it, so every 3-decimal rounding after this (kit/word-edits.cjs) keeps
// it on that frame and none shows it a frame late
const show = (t, fps = FPS) => Math.max(0, Math.floor((Math.round(+t * fps) / fps) * 1000 + 1e-6) / 1000);
// the words as they come on screen: LEAD before they are heard (frame-snapped where the reel's clock is known: kit/spoken.cjs timeline, kit/autocaption.mjs)
const heard = (words, env) => heardWords(words, env).map(w => [+Math.max(0, w[0] - LEAD).toFixed(3), ...w.slice(1)]);
module.exports = { phrase, islands, onsets, heard, show, onTime, hookFirst, into, LEAD, FPS };
