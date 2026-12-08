// Applies the same scoped edit constraints to frame-judge rows before they enter review and scoring.
// In: measured native judge rows, the matching spoken plan, assembled inserts, and the judge's pace band
// Out: rows with non-removal repairs and any documented precedence decision
'use strict';
const {existsSync,readFileSync} = require('node:fs');
const {resolve,dirname,join} = require('node:path');
const Holds = require('./broll-hold.cjs');
const Policy = require('./policy.cjs');
const {activeRules,conflicts} = require('./precedence.cjs');
// Prefer the immutable plan beside a rendered version. Older builds and quick previews
// use the job plan, up to two levels above the build directory.
function planFor(build) {
  let dir = resolve(build);
  for (let depth=0; depth<3; depth++,dir=dirname(dir)) {
    const files = depth ? ['notes.json'] : ['book-prediction.json','notes.json'];
    for (const name of files) {
      const file = join(dir,name);
      if (existsSync(file)) {
        const plan = JSON.parse(readFileSync(file,'utf8')).plan;
        if (Array.isArray(plan?.beats)) return plan;
      }
    }
  }
  return null;
}
function rows(checks,shots,paceBand) {
  const keep = conflicts([{rule:'preserve-richness'},{rule:'simplify-by-removal'}])[0].resolution.fix;
  const resolved = checks.map(row => {
    if (row.ok !== false) return row;
    if (row.id === 'pace') {
      const intervals = row.at || [];
      const protectedHold = interval => shots.some(shot => {
        const floor = Holds.brollHold(shot), rule = floor.need === floor.payoffMin ? 'broll-payoff-hold' : 'broll-min-hold';
        // Times in this row are rounded to hundredths. A longer editable hold retains the pace finding.
        const start = shot.visibleAt ?? shot.at;
        return floor.ok && shot.dur <= floor.need+1e-8 && Math.abs(interval.at-start) <= 0.005001 &&
          Math.abs(interval.end-start-shot.dur) <= 0.005001 &&
          activeRules(shot,[{rule},{rule:'judge-cut-faster'}]).every(r => r.rule === rule);
      });
      // A row with eight locations may be truncated. An independent global density miss still blocks.
      if (intervals.length && intervals.length < 8 && intervals.every(protectedHold) && row.ratio != null &&
          row.ratio >= paceBand[0] && row.ratio <= paceBand[1]) {
        return {...row,ok:true,note:'Each long shot is a measured B-roll minimum. Overall cut density is within the reference band.'};
      }
      return {...row,fix:'Retime picture changes outside the protected insert holds. Keep every planned shot.'};
    }
    const fixes = {
      'missing words':'Bring the spoken words into clear space. Move or resize the covering picture.',
      'cuts like the reference':'Move authored cuts to the matching completed thought. Keep the planned treatments.',
      'cuts look right':'Retime the edge of the transition to avoid a stray frame.',
      'text on the face':'Move the text into clear space on its reference plane.',
      'text on text':'Resize the supporting text or stagger its entrance.'
    };
    let fix = fixes[row.id] || row.fix;
    if (fix && Policy.removesElement(fix)) fix = keep;
    return fix !== row.fix ? {...row,fix} : row;
  });
  if (shots.length) {
    const misses = Holds.findings({timeline:{broll:shots}});
    resolved.push({id:'broll hold',ok:!misses.length,ours:(shots.length-misses.length)+' of '+shots.length+' inserts meet their hold on the assembled output clock',
      at:misses.map(f => ({at:f.at,end:f.end,drift:f.drift,what:f.what})),
      ...(misses.length ? {fix:misses[0].fix} : {})});
  }
  return resolved;
}
module.exports = {rows,planFor};
