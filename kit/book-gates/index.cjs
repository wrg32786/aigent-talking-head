// Applies compiled book rules and validates decisions independently of the planner.
// In: a Studio beat plan, the installed book digests and measured findings
// Out: per-book decisions and actionable, located gate failures
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {load} = require('./parser.cjs');
const {targets} = require('./targets.cjs');
const text = s => typeof s === 'string' && !!s.trim();
const Policy = require('./policy.cjs');
const Holds = require('./broll-hold.cjs');
function slots(rule, plan) {
  const items = targets(rule.scope,plan).filter(item => Policy.appliesAt(rule,item,plan));
  return items.length ? items : [{at:'reel',absent:true,plan}];
}
function adapter(id) {
  const file = path.join(__dirname,id+'.cjs');
  return fs.existsSync(file) && !['parser','index','targets','planning','repairs'].includes(id) ? require(file) : {};
}
function decide(plan, books = load()) {
  return Object.fromEntries(books.map(({id,version,rules}) => {
    const apply = adapter(id);
    const decisions = rules.flatMap(rule => slots(rule,plan).flatMap(item => {
      const choice = item.absent ? 'This plan has no '+rule.scope+' location. Keep the continuous picture.'
        : typeof apply[rule.rule] === 'function' ? apply[rule.rule](item) : (rule.choice || (rule.requires+' At {at}, apply it to “{said}”.')).replace(/\{(at|said|role|move)\}/g,(_,k) => item[k] || item.beat?.[k] || 'reel');
      return choice ? [{rule:rule.rule,at:item.at,choice:Policy.choice(rule,item,plan,choice),why:rule.rule+' — '+rule.reason}] : [];
    }));
    return [id,{version,decisions}];
  }));
}
function inspect(plan, findings = [], books = load()) {
  const failures = [];
  findings = [...findings,...Holds.findings(plan || {})];
  for (const id of Object.keys(plan?.books || {})) if (!books.some(b => b.id === id))
    failures.push({book:id,rule:'book-id',at:'reel',what:'Unknown book.',fix:'Re-describe this choice under an installed book rule.'});
  for (const {id,version,rules} of books) {
    const entry = plan?.books?.[id];
    const fail = (rule,at,what,fix,detail) => failures.push({book:id,rule,at,what,fix,version,...detail});
    const first = rules[0];
    if (entry?.version !== version || !Array.isArray(entry?.decisions)) {
      const what = entry ? 'Book version or decision list is invalid.' : 'Book decisions are missing.';
      for (const rule of rules) for (const item of slots(rule,plan || {})) {
        fail(rule.rule,item.at,what,'Add the current book decision. '+rule.requires);
      }
    } else {
      const allowed = new Map(rules.flatMap(rule => slots(rule,plan).map(t => [rule.rule+'@'+t.at,{rule,item:t}])));
      const validate = adapter(id).validate || {};
      for (const d of entry.decisions) {
        const key = d?.rule+'@'+d?.at;
        if (!allowed.has(key)) fail(d?.rule || first.rule,d?.at || 'reel','Unknown, misplaced or repeated decision.', 'Re-describe the decision with its compiled rule and current location.');
        else {
          const {rule,item} = allowed.get(key);
          allowed.delete(key);
          if (!text(d.choice) || !/\S+\s+\S+/.test(d.choice.trim()) || !text(d.why) || !d.why.includes(d.rule) || d.why.trim() === d.rule)
            fail(d.rule,d.at,'A choice and a reason citing its rule are required.', 'Re-describe the choice and explain why this rule applies here.');
          else if (Policy.removesElement(d.choice) || /^(looks good|keep it|sounds good|same as above|use the rule)[.!]?$/i.test(d.choice.trim()) ||
              (item.absent ? rule.scope === 'insert' && !/no (?:placed |payoff |hero |supporting )?(?:insert|b-roll)|continuous (?:take|picture)/i.test(d.choice) : validate[d.rule] && !validate[d.rule](d.choice,item)))
            fail(d.rule,d.at,'The choice does not describe the required edit.',rule.requires);
        }
      }
      for (const {rule,item} of allowed.values()) fail(rule.rule,String(item.at),'Missing decision.',rule.requires);
    }
    for (const f of findings) {
      const matching = rules.filter(r => {
        const [check,drifts] = r.check.split(':');
        return check === f.check && (!drifts || drifts.split(',').includes(f.drift));
      });
      for (const r of matching) {
        const resolution = Policy.finding(r,f,plan || {},findings);
        if (resolution.applies) fail(r.rule,f.at,f.what,resolution.fix || f.fix || r.requires,{measurement:f.drift,end:f.end});
      }
    }
  }
  return failures;
}
module.exports = {load,decide,inspect,adapter,slots};
