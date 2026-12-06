// Locate take and edit boundaries on the same 24 fps clock as the assembled picture.
// In: cut.json and the build directory its clip paths are relative to.
// Out: one entry per segment with its first frame time and whether a new take starts there.
'use strict';
const fs = require('fs'), path = require('path');
const R = require('./rules.cjs'), WO = require('./word-onset/index.cjs');

function takeOfFor(build) {
  const cache = new Map();
  return seg => {
    if (seg.take) return seg.take;
    const file = path.resolve(build, seg.file || ''), dir = path.dirname(file);
    if (!cache.has(dir)) {
      let clips = [];
      try { clips = JSON.parse(fs.readFileSync(path.join(dir, 'clips.json'), 'utf8')).clips || []; } catch {}
      cache.set(dir, new Map(clips.map(c => [path.basename(c.file || ''), c.take])));
    }
    return cache.get(dir).get(path.basename(file)) || null;
  };
}
function starts(cut, build) {
  const takeOf = takeOfFor(build);
  let previous;
  return R.timeline(cut).segs.map(({ start, s, i }) => {
    const source = takeOf(s) || s.file;
    const take = i === 0 || previous !== source;
    previous = source;
    return { at: WO.show(start), take };
  });
}
module.exports = { takeOfFor, starts };
