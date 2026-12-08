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
      // The judge uses ours/reference for size, density and pace. Being twice
      // the target and being half the target earn the same partial credit.
      const ratio = row.ratio;
      const credit = row.ok ? 1 : Number.isFinite(ratio) && ratio > 0 ? Math.min(ratio,1/ratio) : 0;
      const at = row.at?.[0];
      const detail = [row.ours,row.theirs && 'reference '+row.theirs,at?.what].filter(Boolean).join('. ');
      result.push({ok:row.ok,credit, text:row.id + ' — ' + detail, at:at?.at});
    }
    return result;
  };
}

function holds(rule, artifact, hold) {
  if (!['broll-min-hold','broll-payoff-hold'].includes(rule.rule)) return [];
  const plan = artifact.plan || {};
  const measured = artifact.render?.inserts ?? plan.timeline?.broll ?? artifact.storyboard?.inserts;
  const provider = existsSync(join(__dirname,'broll-hold.cjs')) ? require('./broll-hold.cjs') : null;
  const shots = measured ?? plan.inserts ?? [];
  hold ??= provider?.brollHold;
  if (!hold) return [{ok:false,text:'The reference hold measurement is unavailable.'}];
  return shots.filter(shot => !shot.skip).flatMap(shot => {
    const at = shot.at ?? shot.start;
    const context = plan.beats?.find(b => b.start <= at && at < b.end);
    const {need, min, payoffMin, ok} = hold({...context,...shot}, artifact.refs);
    const payoff = need === payoffMin && payoffMin > min;
    if ((rule.rule === 'broll-payoff-hold') !== payoff) return [];
    const seconds = shot.dur ?? shot.duration ?? shot.seconds ?? shot.end - at;
    return [{ok,at,credit:ok ? 1 : Math.min(1,Math.max(0,seconds/need)),
      text:'Shot at ' + at + ' s holds for ' + seconds + ' s. The reference minimum is ' + need + ' s.'}];
  });
}

// The editor can attach a review to a located decision through studio_plan_video.
// Unreviewed decisions use the same conservative, reproducible plan rubric offline.
function intent(rule, artifact, decisions, judge) {
  const assess = (value, source) => ({
    score:Number.isFinite(value?.score) && typeof value?.evidence === 'string' && /\S+\s+\S+/u.test(value.evidence.trim()) ? value.score : 0,
    evidence:source + ' — ' + (value?.evidence || 'A score and its supporting observation are missing.')
  });
  if (judge) return assess(judge(rule,artifact),'Editor review');
  const assessments = decisions.map(d => {
    if (d.review) return assess(d.review,d.at);
    const grounded = /[“"][^”"]+[”"]|\b\d+(?:\.\d+)? s\b/u.test(d.choice);
    return {score:grounded ? 8 : 7,evidence:'Offline review of ' + d.at + ' — ' + d.choice};
  });
  if (!assessments.length) return {score:0,evidence:'A located editorial choice is missing.'};
  return {score:assessments.reduce((sum,x) => sum+x.score,0)/assessments.length,
    lowest:Math.min(...assessments.map(x => x.score)),
    evidence:assessments.map(x => x.evidence + ' (' + x.score + '/10)').join(' ')};
}
module.exports = {fromRows, holds, intent};
