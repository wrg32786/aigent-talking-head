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
  const caps = R.readCaptions(file), piles = (caps.flips || []).filter(f => f && f.mode === R.TITLE_MODE && f.build === 'pile' && !(f.each || []).some(e => e && (e.place || e.at))); if (!piles.length) return [];
  for (const f of piles) f.build = 'cluster'; fs.writeFileSync(file, 'window.CAPTIONS=' + JSON.stringify(caps, null, 1) + ';\n');
  return [`titles: ${piles.length} word pile${piles.length === 1 ? '' : 's'} round the head and shoulders, as ${want.from || 'the reel'} has its clusters`];
}
// Older kinetic plans stored just the required count. New ones also carry the picked phrase limit.
function setting(build) {
  const w = json(path.join(path.dirname(build),'clusters.json'));
  return w && (w.continuous || w.maxWords || w.need > 0) ? w : null;
}
function cover(build,caps,words,off = []) {
  const pick = setting(build);
  const cut = json(path.join(build,'cut.json'));
  if (!cut) return [];
  const live=require('./live-groups.cjs');
  const base = live.clean(caps.flips).filter(f=>!f.coveragePile), previous = caps.flips.filter(f=>f.coveragePile);
  const enabled = !!pick && cut.locks?.maxTitles == null;
  const settingChanged = !!caps.pileCoverage !== enabled || (caps.wordCadence || null) !== (enabled && pick.rate || null);
  if (!enabled && !previous.length && !settingChanged) return [];
  const taken = base.filter(f=>f.mode === R.TITLE_MODE).concat(off.map(r=>({...r,blocked:true})));
  const pages = (cut.inserts||[]).filter(s=>s.page && !s.skip);
  for (const s of pages) taken.push({start:s.at,end:s.at+s.dur,blocked:true});
  const shots = require('./shot-phrases.cjs'), {cuts} = shots.picture(cut,build);
  const coverage = require('./pile-coverage.cjs');
  const timed = pick?.steady || pick?.rate;
  const added = enabled ? (timed ? coverage.stressed(words,taken,cuts,pick,R.timeline(cut).total) : coverage.phrases(words,taken,cuts,pick.maxWords))
    .map(f=>({...f,coveragePile:true})) : [];
  const before = JSON.stringify(caps.flips);
  const merged = {flips:base.concat(added).sort((a,b)=>a.start-b.start || a.mode-b.mode)};
  shots.arrange(merged,cut,build);
  require('./title-handoff.cjs').apply(merged.flips,cuts,words);
  for (const f of merged.flips) {
    if (!f.coveragePile) delete f.groupCap;
    const floor = enabled && timed && coverage.heroFloor(f);
    if (floor) f.groupCap=floor;
  }
  if(enabled && !pick.steady)live.arrange(merged.flips,live.cutsOf(cut,build,cuts),words,pick);
  if (!settingChanged && JSON.stringify(merged.flips) === before) return [];
  caps.pileCoverage = enabled;
  caps.wordCadence = enabled ? pick.rate : null;
  caps.flips = merged.flips;
  return [enabled ? `titles: large-word coverage checked, ${added.length} cues fill uncovered speech`
    : 'titles: cleared automatic piles after the selection changed'];
}
module.exports = { is, count, flags, into, setting, cover };
