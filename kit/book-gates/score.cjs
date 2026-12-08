// Scores the current version of every book against the edit and its available readers.
// In: contract artifact, optional compiled books, judge and calibration hooks
// Out: a per-rule evidence record, weighted book scores and the overall gate
'use strict';
const {DEFAULTS, clamp10} = require('./contracts.cjs');
const {load, inspect, adapter, slots} = require('./index.cjs');
const {script} = require('./planning.cjs');
const {fromRows, holds, intent} = require('./score-evidence.cjs');
const generic = fromRows();

function findings(artifact) {
  const board = artifact.storyboard || {};
  const detected = board.findings || [];
  const eye = (board.eye?.diffs || []).map(d => ({check:'eye',drift:d.what,what:d.say,at:d.t ?? 'reel'}));
  const spoken = artifact.plan?.beats ? script(artifact.plan,artifact.plan.scriptOptions || {}).findings : [];
  return [...spoken,...detected,...eye];
}

function scoreRule(book, rule, artifact, flags, opts) {
  const [reader] = rule.check.split(':');
  const decisions = artifact.plan?.books?.[book.id]?.decisions;
  const choices = Array.isArray(decisions) ? decisions.filter(d => d?.rule === rule.rule) : [];
  const matched = flags.filter(f => f.rule === rule.rule);
  const open = matched.filter(f => !f.waived);
  const waived = matched.filter(f => f.waived);
  const observations = [...(adapter(book.id).score || generic)(rule,artifact), ...holds(rule,artifact,opts.brollHold)];
  const scoreWaiver = waived.some(f => f.measurement === 'score');
  const failed = observations.filter(o => !o.ok && !waived.some(f => f.measurement === rule.rule && f.at === o.at));
  const cites = [book.id + '/' + rule.rule, ...choices.map(d => 'plan/' + d.at)];
  const evidence = [...open.map(f => f.location ? f.what : f.at+' — '+f.what), ...observations.map(o => o.text)];
  const required = slots(rule,artifact.plan || {});
  const absent = required.every(item => item.absent);
  const measured = observations.length || artifact.storyboard?.readers?.includes(reader) ||
    artifact.storyboard?.eye?.checked && reader === 'eye' || ['script-sense','pitch','stick'].includes(reader);
  const missing = new Set(open.map(f => f.location ?? f.at));
  const opportunityCount = required.length;
  let kind = 'measured', raw, lowest = 10;
  if (open.length || failed.length) {
    const coverage = 1 - missing.size / opportunityCount;
    const lostCredit = failed.reduce((sum,o) => sum+1-(o.credit || 0),0);
    const observed = observations.length ? 1 - lostCredit / observations.length : 1;
    raw = 10 * Math.max(0,Math.min(coverage,observed));
  } else if (waived.length && !choices.length) {
    raw = 10;
  } else if (absent && !observations.length) {
    raw = 10;
    evidence.push('No applicable '+rule.scope+' location in the edit.');
  } else if (rule.judgeIntent && !observations.length && !(reader === 'eye' && artifact.storyboard?.eye?.checked)) {
    const review = intent(rule,artifact,choices,opts.judge);
    raw = review.score; lowest = review.lowest ?? raw; kind = 'judged'; evidence.push(review.evidence);
  } else {
    raw = measured ? 10 : 8;
    evidence.push(choices.length + ' located decisions checked. ' +
      (measured ? reader + ' has no open finding for this rule.' : 'Plan evidence only.'));
    const first = choices.find(d => typeof d.choice === 'string');
    if (first) evidence.push(first.at + ' — ' + first.choice);
  }
  if (measured || open.some(f => f.measurement)) cites.push(reader);
  if (artifact.render && observations.length) cites.push(artifact.render.file || 'render/judge');
  if (kind === 'measured' && artifact.storyboard?.sources?.[reader]) cites.push(artifact.storyboard.sources[reader]);
  const must = rule.must ?? true;
  const threshold = book.threshold ?? DEFAULTS.threshold;
  const rawScore = clamp10(raw);
  evidence.push(...waived.map(f => 'Person kept ' + f.what));
  const prediction = opts.adjust ? clamp10(opts.adjust(book,rule,rawScore,artifact.stage)) : rawScore;
  const score = scoreWaiver && !open.length ? 10 : prediction;
  const hardFail = open.some(f => !f.measurement) || must && !scoreWaiver && (open.length > 0 || failed.length > 0 || Math.min(score,rawScore,lowest) < threshold);
  return {rule:rule.rule,weight:rule.weight ?? 1,score,rawScore,kind,evidence:evidence.join(' '),cites,must,hardFail,fix:rule.requires};
}

function evaluateBook(book, artifact, flags, opts) {
  const rules = book.rules.map(rule => scoreRule(book,rule,artifact,flags,opts));
  const totalWeight = rules.reduce((sum,r) => sum+r.weight,0);
  const score = totalWeight ? rules.reduce((sum,r) => sum+r.weight*r.score,0)/totalWeight : 0;
  const floor = book.threshold ?? DEFAULTS.threshold;
  const threshold = artifact.stage === 'pre' && opts.adjust?.threshold ? Math.max(floor,clamp10(opts.adjust.threshold(book,floor))) : floor;
  const hardFails = rules.filter(r => r.hardFail).map(r => r.rule);
  for (const f of flags) if (!f.waived && !rules.some(r => r.rule === f.rule) && !hardFails.includes(f.rule)) hardFails.push(f.rule);
  return {book:book.id,version:book.version,stage:artifact.stage,score,threshold,pass:rules.length > 0 && score >= threshold && !hardFails.length,hardFails,rules};
}
function scoreBook(book, artifact, opts = {}) {
  const flags = opts.flags ?? inspect(artifact.plan,findings(artifact),[book]);
  return evaluateBook(book,artifact,flags.filter(f => f.book === book.id),opts);
}
function scoreCard(artifact, books = load(), opts = {}) {
  const flags = opts.flags ?? inspect(artifact.plan,findings(artifact),books);
  const scores = books.map(book => evaluateBook(book,artifact,flags.filter(f => f.book === book.id),opts));
  const failing = scores.filter(b => !b.pass).map(b => b.book);
  for (const f of flags) if (!f.waived && !scores.some(b => b.book === f.book) && !failing.includes(f.book)) failing.push(f.book);
  const overall = scores.length ? scores.reduce((sum,b) => sum+b.score,0)/scores.length : 0;
  const bar = opts.bar ?? DEFAULTS.bar;
  return {stage:artifact.stage,books:Object.fromEntries(scores.map(b => [b.book,b])),overall,bar,
    pass:scores.length > 0 && !failing.length && overall >= bar,failing};
}
module.exports = {scoreBook,scoreCard};
