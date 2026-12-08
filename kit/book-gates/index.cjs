// Applies compiled book rules and validates decisions independently of the planner.
// In: a Studio beat plan, the installed book digests and measured findings
// Out: per-book decisions and actionable, located gate failures
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {load} = require('./parser.cjs');
const {targets} = require('./targets.cjs');
const text = s => typeof s === 'string' && !!s.trim();
function slots(rule, plan) {
  const items = targets(rule.scope,plan);
  return items.length ? items : [{at:'reel',absent:true,plan}];
}
function decide(plan, books = load()) {
  return Object.fromEntries(books.map(({id,version,rules}) => {
    const file = path.join(__dirname,id+'.cjs');
    const apply = fs.existsSync(file) && !['parser','index','targets'].includes(id) ? require(file) : {};
    const decisions = rules.flatMap(rule => slots(rule,plan).flatMap(item => {
      const choice = item.absent ? 'Hold the continuous shot. This plan has no '+rule.scope+' to time.'
        : typeof apply[rule.rule] === 'function' ? apply[rule.rule](item) : null;
      return choice ? [{rule:rule.rule,at:item.at,choice,why:rule.rule+' — '+rule.reason}] : [];
    }));
    return [id,{version,decisions}];
  }));
}
function inspect(plan, findings = [], books = load()) {
  const failures = [];
  for (const {id,version,rules} of books) {
    const entry = plan?.books?.[id];
    const fail = (rule,at,what,fix) => failures.push({book:id,rule,at,what,fix,version});
    const first = rules[0];
    if (entry?.version !== version || !Array.isArray(entry?.decisions)) {
      fail(first.rule,'reel',entry ? 'Book version or decision list is invalid.' : 'Book decisions are missing.', 'Add decisions from the current book rules.');
    } else {
      const allowed = new Map(rules.flatMap(r => slots(r,plan).map(t => [r.rule+'@'+t.at,r])));
      for (const d of entry.decisions) {
        const key = d?.rule+'@'+d?.at;
        if (!allowed.has(key)) fail(d?.rule || first.rule,d?.at || 'reel','Unknown, misplaced or repeated decision.', 'Re-describe the decision with its compiled rule and current location.');
        else {
          allowed.delete(key);
          if (!text(d.choice) || !text(d.why) || !d.why.includes(d.rule) || d.why.trim() === d.rule)
            fail(d.rule,d.at,'A choice and a reason citing its rule are required.', 'Re-describe the choice and explain why this rule applies here.');
        }
      }
      for (const [key,r] of allowed) fail(r.rule,key.slice(r.rule.length+1),'Missing decision.',r.requires);
    }
    for (const f of findings) {
      const matching = rules.filter(r => {
        const [check,drifts] = r.check.split(':');
        return check === f.check && (!drifts || drifts.split(',').includes(f.drift));
      });
      for (const r of matching) fail(r.rule,f.at,f.what,f.fix || r.requires);
    }
  }
  return failures;
}
module.exports = {load,decide,inspect};
