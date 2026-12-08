// Builds and revises the mandatory record from the same words Studio plans.
// In: a beat plan, Studio session, reference study and optional agent decisions
// Out: versioned decisions, compiled context, and remaining work
'use strict';
const SS = require('../script-sense/index.cjs');
const {load,decide,inspect} = require('./index.cjs');

function script(plan, opts) {
  const lines = plan.beats.map(b => ({...b,class:b.sense?.class}));
  const last = lines.at(-1);
  const close = opts.endCard && last ? [...lines,{n:last.n,said:opts.endCard,class:'cta',start:last.end,end:last.end+3}] : lines;
  const pitch = SS.pitch(close,opts);
  const claims = SS.claims(plan.beats.map(b => ({...b,sense:undefined})));
  const findings = [...pitch.warnings,...claims].map(w => ({
    check:w.rule === 'unbacked claim' ? 'script-sense' : w.rule === 'no concrete or gap' ? 'stick' : 'pitch',
    drift:w.rule,at:'beat-'+w.n,what:w.why
  }));
  for (const b of lines) {
    const spoken = b.sense;
    if (!spoken) continue;
    const fires = (b.fires || []).filter(f => /^(title|entrance:)/.test(f.id));
    const titles = [...new Set(fires.map(f => f.say))].map(say => {
      const same = fires.filter(f => f.say === say);
      return {...Object.assign({},...same.map(f => f.fields)),say,effect:same.map(f => f.id)};
    });
    const result = SS.guard(titles,[{said:b.said,class:spoken.class,hero:spoken.hero,kind:spoken.kind}]);
    for (const what of result.notes) findings.push({check:'script-sense',drift:'spoken emphasis',at:'beat-'+b.n,what,
      fix:'Resize the spoken hero, add its companion words or move the list items into reading order.'});
  }
  return {pitch,findings};
}
function compose(plan, state, study, supplied, previous) {
  const books = load();
  require('./broll-hold.cjs').planHolds(plan);
  const options = {endCard:state.endCard || plan.scriptOptions?.endCard,ad:state.output?.goal === 'ad',names:plan.beats.filter(b => b.sense?.kind === 'name').flatMap(b => b.sense.hero),
    brand:(state.brands || []).map(b => b.word || b.name).filter(Boolean)};
  const {pitch,findings} = script(plan,options);
  const colors = state.reference?.colors || {};
  plan.study = study || null;
  plan.referenceComparison = !!(state.reference?.mode && state.reference.mode !== 'off' && (state.reference.active || state.reference.extracted || state.reference.url));
  const input = {...plan,study,pitch,endCard:options.endCard,concrete:SS.stick(pitch.hook?.said),
    colourRoles:'Use '+(colors.key || study?.palette?.[0] || 'the selected key colour')+' for the lead, '+
      (colors.small || 'the supporting colour')+' for reading and '+(colors.accent || 'the chosen accent')+' for emphasis.'};
  plan.books = {...(previous || decide(input,books)),...supplied};
  plan.scriptOptions = options;
  return {bookRules:books,missingDecisions:inspect(plan,[],books),bookFindings:inspect(plan,findings,books)};
}
module.exports = {script,compose};
