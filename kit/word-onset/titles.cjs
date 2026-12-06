// A title comes up when its first word is said, never after it (lap3, fx26 run 2b item 7: on the first render the ask title started 0.31 s after "Comment"
// was said, behind the title before it, and Studio's judge said "some words come late"). A title that has the times of its words starts on its first word
// when anything put it later; the title before it, still up, hands over there, but not before its own words have come up. A frame late is on time.
// In:  flips (captions.js, changed in place); a build folder for into()
// Out: onTime(flips) [plain lines] what moved; into(build) the same on build/captions.js
'use strict';
const fs = require('fs'), path = require('path');
const FRAME = 1 / 24, MIN = 0.2; // MIN: the least a title before keeps after its last word comes up
const said = f => (Array.isArray(f.words) && f.words.length && f.words.every(w => Array.isArray(w)) ? f.words.map(w => +w[0]).filter(Number.isFinite) : []);
function onTime(flips) {
  const T = (flips || []).filter(f => f && f.mode === 7 && said(f).length).sort((a, b) => a.start - b.start), log = [];
  for (const f of T) {
    const first = Math.min(...said(f)); if (!(f.start > first + FRAME + 1e-6)) continue;
    const before = (flips || []).filter(q => q !== f && q.mode === 7 && q.start < f.start && q.end > first), to = Math.max(first, ...before.map(q => Math.max(q.start, ...said(q)) + MIN));
    if (!(f.start - to > FRAME + 1e-6)) continue;
    const was = f.start; f.start = +to.toFixed(3); for (const q of before) if (q.end > f.start) q.end = f.start;
    log.push(`titles: "${String(f.text || '').replace(/\|/g, ' ')}" comes up on its first word, ${(was - f.start).toFixed(2)} s sooner`);
  }
  return log;
}
function into(build) {
  const file = path.join(build, 'captions.js'); if (!fs.existsSync(file)) return [];
  const R = require('../rules.cjs'), caps = R.readCaptions(file), log = onTime(caps.flips); if (log.length) fs.writeFileSync(file, 'window.CAPTIONS=' + JSON.stringify(caps, null, 1) + ';\n'); return log;
}
module.exports = { onTime, into };
