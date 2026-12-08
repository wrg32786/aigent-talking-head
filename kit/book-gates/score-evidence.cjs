// Matches a compiled book rule to the measurements available at this stage.
// In: a rule, a contract artifact and the book's additional render judge row ids
// Out: measured observations, or a cited editorial assessment for intention
'use strict';
const { existsSync } = require('node:fs');
const { join } = require('node:path');

function fromRows(byRule = {}) {
  return (rule, artifact) => {
    const [check, filters] = rule.check.split(':');
    const ids = byRule[rule.rule] || [];
    const rows = artifact.render?.judge?.checks || [];
    const result = [];
    for (const row of rows) {
      if (typeof row.ok !== 'boolean') continue;
      const primary = row.id === check.replaceAll('-', ' ') || row.id === check;
      if (!primary && !ids.includes(row.id)) continue;
      if (primary && filters && !row.ok) {
        // A sense row reports the drift names in "ours"; eye rows list them at each time.
        const drifts = [...String(row.ours || '').split(': ').slice(1).join(': ').split(', '),
          ...(row.at || []).map(at => at.drift || at.what)];
        if (!filters.split(',').some(d => drifts.includes(d))) continue;
      }
      result.push({ok:row.ok, text:row.id + ' — ' + row.ours, at:row.at?.[0]?.at});
    }
    return result;
  };
}

function holds(rule, artifact, hold) {
  if (!['broll-min-hold','broll-payoff-hold'].includes(rule.rule)) return [];
  const shots = artifact.render?.inserts ?? artifact.storyboard?.inserts ?? artifact.plan?.inserts ?? [];
  if (!hold && existsSync(join(__dirname,'precedence.cjs'))) hold = require('./precedence.cjs').brollHold;
  if (!hold) return [{ok:false,text:'The reference hold measurement is unavailable.'}];
  return shots.filter(shot => !shot.skip).flatMap(shot => {
    const {need, min, payoffMin, ok} = hold(shot, artifact.refs);
    const payoff = need === payoffMin && payoffMin > min;
    if ((rule.rule === 'broll-payoff-hold') !== payoff) return [];
    return [{ok, at:shot.at ?? shot.start, text:'Shot at ' + (shot.at ?? shot.start) + ' s holds for ' +
      (shot.dur ?? shot.seconds ?? shot.end - shot.start) + ' s. The reference minimum is ' + need + ' s.'}];
  });
}

// The editor can attach a review to a located decision through studio_plan_video.
// Unreviewed decisions use the same conservative, reproducible plan rubric offline.
function intent(rule, artifact, decisions, judge) {
  const assess = (value, source) => ({
    score:Number.isFinite(value?.score) && typeof value?.evidence === 'string' && value.evidence.trim() ? value.score : 0,
    evidence:source + ' — ' + (value?.evidence || 'A score and its supporting observation are missing.')
  });
  if (judge) return assess(judge(rule,artifact),'Editor review');
  const assessments = decisions.map(d => {
    if (d.review) return assess(d.review,d.at);
    return {score:8,evidence:d.at + ' — ' + d.choice};
  });
  if (!assessments.length) return {score:0,evidence:'A located editorial choice is missing.'};
  return {score:assessments.reduce((sum,x) => sum+x.score,0)/assessments.length,
    evidence:assessments.map(x => x.evidence).join(' ')};
}
module.exports = {fromRows, holds, intent};
