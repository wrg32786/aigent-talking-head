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
  const sameScale = require('./plan-fidelity/index.cjs').camera.OVER;
  let previous;
  return R.timeline(cut).segs.map(({ start, s, i }) => {
    const source = takeOf(s) || s.file;
    const take = i === 0 || previous !== source;
    previous = source;
    // Automatic subdivisions also mark the ends of camera moves. If the same
    // footage and framing run straight through, there is no new shot on screen.
    const prior = cut.segs[i - 1];
    const continuous = s.recut && !s.wordCut && !s.wordWas && !s.jump && !take &&
      prior.file === s.file && Math.abs(prior.out - s.in) < .001 && !s.pad;
    const z = (s.zoom || 1) / (prior?.zoom || 1);
    const sameFrame = z <= sameScale && 1/z <= sameScale &&
      Math.abs((s.punchX ?? .5) - (prior?.punchX ?? .5)) < .01 &&
      Math.abs((s.punchY ?? .5) - (prior?.punchY ?? .5)) < .01;
    return { at: WO.show(start), take, shot: !(continuous && sameFrame), ...(s.cadenceCut ? {cadence:true} : {}) };
  });
}
// A list explicitly built from a cut through later spoken rows owns those intervening
// edits within the take. Other titles hand over at the next edit unless the plan carries them.
function endOfTitle(title, clock) {
  if (title.carryOver === true) return;
  const firstFrame = Math.ceil(title.start * 24 - 1e-6);
  const listThrough = title.firstRowAt != null && title.build === 'built-list'
    ? Math.max(title.start, ...(title.words || []).map(w => w[0])) : title.start;
  return clock.find(c => c.shot && !c.cadence && Math.round(c.at * 24) > firstFrame && (c.take || c.at > listThrough))?.at;
}
module.exports = { takeOfFor, starts, endOfTitle };
