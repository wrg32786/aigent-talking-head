// A video that copies a kinetic reel has word clusters on several lines: words of mixed sizes that come on one by one round the head and shoulders. How many
// its reel calls for is worked out with the plan (jobs/<job>/clusters.json, kit/studio/ref-clusters.mjs). This counts the ones a draft really has, so a draft
// with one, or none, as in Loop 4c, is named before anybody sees the storyboard (kit/render.mjs puts it with the flags of the word checks).
// In: the folder of a draft (its captions.js, and clusters.json beside the build)
// Out: how many of its titles are word clusters, a flag when that is fewer than its reel calls for, and (into) its piles round the head and shoulders
'use strict';
const fs = require('fs'), path = require('path'), R = require('./rules.cjs');
const json = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
// a title whose words stand each in a spot of its own: a pile or a cluster, or words somebody placed
const is = f => f.mode === R.TITLE_MODE && (['pile', 'cluster'].includes(f.build) || (f.each || []).filter(e => e.place || e.at).length > 1);
const count = caps => ((caps || {}).flips || []).filter(is).length;
function flags(build) {
  const dir = path.resolve(build), want = json(path.join(path.dirname(dir), 'clusters.json')) || json(path.join(path.dirname(path.dirname(dir)), 'clusters.json')), file = path.join(dir, 'captions.js'); if (!want || !(want.need >= 1) || !fs.existsSync(file)) return [];
  const caps = R.readCaptions(file), T = (caps.flips || []).filter(f => f.mode === R.TITLE_MODE).sort((a, b) => a.start - b.start), n = count(caps); if (n >= want.need || !T.length) return [];
  return [{ check: 'motion', at: +T[0].start.toFixed(2), end: +T[0].end.toFixed(2), words: [], what: `${n === 1 ? 'only one title is' : n ? `only ${n} titles are` : 'no title is'} a cluster of words round the head and shoulders, and ${want.from || 'the reel'} has them all through it (${want.times} in ${Math.round(want.seconds)} s): ${want.need} lines should have one`,
    fix: `Plan again (studio_plan_video puts them on ${want.need} lines), or put titleBuild:cluster on a short phrase of ${want.need - n} more line${want.need - n > 1 ? 's' : ''}, each with its big word as hero. One idea to a line. When they want it on fewer lines, their sign-off of the storyboard ("looks good") is their answer: record it as usual.`, start: T[0].start }];
}
// Loop 4d: they picked the clusters of the kinetic reel, the plan carried them as piles, and a pile stacks its words from the top: every title stood at the
// top. Where the reel's clusters were picked (clusters.json), a pile is a cluster: each word on a spot of its own beside the head, above it or across the
// shoulders, off the face (kit/overlay.html cluster). A draft is done: its captions.js, changed in place. Returns a line for the log
function into(build) {
  const dir = path.resolve(build), want = json(path.join(path.dirname(dir), 'clusters.json')), file = path.join(dir, 'captions.js'); if (!want || !(want.need >= 1) || !fs.existsSync(file)) return [];
  // a pile whose words somebody placed (each with a place or a spot) stays a pile: a cluster finds its own spots and would drop theirs; it counts as one (is)
  const caps = R.readCaptions(file), piles = (caps.flips || []).filter(f => f && f.mode === R.TITLE_MODE && f.build === 'pile' && !f.authoredBuild && !(f.each || []).some(e => e && (e.place || e.at))); if (!piles.length) return [];
  for (const f of piles) f.build = 'cluster'; fs.writeFileSync(file, 'window.CAPTIONS=' + JSON.stringify(caps, null, 1) + ';\n');
  return [`titles: ${piles.length} word pile${piles.length === 1 ? '' : 's'} round the head and shoulders, as ${want.from || 'the reel'} has its clusters`];
}
// Older kinetic plans stored just the required count. New ones also carry the picked phrase limit.
const selections = build => json(path.join(path.dirname(build),'clusters.json'));
function setting(build) {
  const w = selections(build);
  return w && (w.continuous || w.maxWords || w.need > 0) ? w : null;
}
function clearCoverage(caps) {
  // Older drafts contain generated title flips. Return their words to the
  // ordinary caption repair before evaluating any new promotion candidates.
  const previous = caps.flips.some(f => f.coveragePile) || caps.pileCoverage;
  if (previous) {
    caps.flips = require('./live-groups.cjs').clean(caps.flips.filter(f => !f.coveragePile));
  }
  delete caps.pileCoverage;
  delete caps.wordCadence;
  return previous ? ['captions: restored ordinary captions in place of automatic titles'] : [];
}
function cover(build,caps,words,off=[]) {
  const cut=json(path.join(build,'cut.json'));
  if(!cut)return [];
  const before=JSON.stringify(caps);
  const style=require('./look.cjs').wordsOf(caps,cut);
  const log=clearCoverage(caps);
  const repaired=require('./word-cover.cjs').fill(caps,words,off);
  if(log.length){
    const together=require('./word-edits.cjs').read(path.dirname(build))?.together || [];
    caps.flips=require('./caption-breaks.cjs').regroup(caps.flips,{style:style.captionStyle,said:words,together,
      running:style.runningCaptions!==false}).flips;
  }
  const pick=selections(build);
  if ((pick?.steady || pick?.rate) && cut.locks?.maxTitles==null) {
    for (const f of caps.flips) {
      const floor=require('./pile-coverage.cjs').heroFloor(f);
      if (floor) f.groupCap=floor;
    }
  }
  require('./caption-phrases.cjs').prepare(caps,words,off,cut,pick,style);
  if(JSON.stringify(caps)===before)return [];
  return [...log,`captions: checked phrase boundaries and restored ${repaired.length} spoken words`];
}
module.exports = { is, count, flags, into, setting, cover };
