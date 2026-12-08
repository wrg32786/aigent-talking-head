// Builds and revises the mandatory record from the same words Studio plans.
// In: a beat plan, Studio session, reference study and optional agent decisions
// Out: versioned decisions, compiled context, and remaining work
'use strict';
const SS = require('../script-sense/index.cjs');
const {load,decide,inspect} = require('./index.cjs');

function script(plan, opts) {
  const {pitch} = SS.sense(plan.beats,opts);
  const claims = SS.claims(plan.beats.map(b => ({...b,sense:undefined})));
  const findings = [...pitch.warnings,...claims].map(w => ({
    check:w.rule === 'unbacked claim' ? 'script-sense' : w.rule === 'no concrete or gap' ? 'stick' : 'pitch',
    drift:w.rule,at:'beat-'+w.n,what:w.why
  }));
  return {pitch,findings};
}
function compose(plan, state, study, supplied, previous) {
  const books = load();
  const options = {ad:state.output?.goal === 'ad',names:plan.beats.filter(b => b.sense?.kind === 'name').flatMap(b => b.sense.hero),
    brand:(state.brands || []).map(b => b.word || b.name).filter(Boolean)};
  const {pitch,findings} = script(plan,options);
  const colors = state.reference?.colors || {};
  const input = {...plan,study,pitch,concrete:SS.stick(pitch.hook?.said),
    colourRoles:'Use '+(colors.key || study?.palette?.[0] || 'the selected key colour')+' for the lead, '+
      (colors.small || 'the supporting colour')+' for reading and '+(colors.accent || 'the chosen accent')+' for emphasis.'};
  plan.books = {...(previous || decide(input,books)),...supplied};
  plan.scriptOptions = options;
  return {bookRules:books,missingDecisions:inspect(plan,[],books),bookFindings:inspect(plan,findings,books)};
}
module.exports = {script,compose};
