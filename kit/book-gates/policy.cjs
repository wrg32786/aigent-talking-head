// Applies precedence to actual book locations, planning choices and competing measured findings.
// In: a compiled book rule, its located plan item or a current measurement
// Out: a scoped decision, a resolved non-removal repair or a superseded count requirement
'use strict';
const {applies,beatType,duration} = require('./scope.cjs');
const {activeRules,conflicts} = require('./precedence.cjs');
const Holds = require('./broll-hold.cjs');
const catalog = require('./precedence.json');
const sampledLime = require('../../library/eye/seed-david-garcia/DfcnXbpOozx.json').palette.find(p => p.role === 'title fill').hex;
const removal = /\b(?:remove|delete|strip|drop|hide|disable|omit|take away|turn off|leave out)\b.{0,42}\b(?:effects?|shots?|inserts?|transitions?|titles?|motion|icons?|fonts?|graphics?|cutaways?|cards?)\b/i;
const removesElement = choice => removal.test(choice.replace(/“[^”]*”|"[^"]*"/g,''));
const id = rule => ({rule});
function context(rule,item,plan) {
  if (item.shot) return item.shot;
  const b = item.beat || plan.beats?.find(b => b.start <= item.time && item.time < b.end);
  const type = {seam:'seam',hook:'hook',close:'cta',reel:'reel',role:'reel'}[rule.scope];
  return {...b,referenceId:plan.study?.id,beatType:type || (b ? beatType(b) : 'reel')};
}
const appliesAt = (rule,item,plan) => applies(context(rule,item,plan),rule);
function solution(beat,a,b) {
  const pair = [id(a),id(b)];
  if (!pair.every(r => applies(beat,r))) return null;
  const row = conflicts(pair)[0];
  if (!row) return null;
  const winners = activeRules(beat,pair);
  return {winner:winners[0].rule,fix:row.resolution.fix};
}
const isRef2 = plan => plan.study?.id?.split('/').at(-1) === 'DgX1p06g24W';
function choice(rule,item,plan,original) {
  if (item.absent) return original;
  const beat = context(rule,item,plan), name = rule.rule;
  if (name === 'colour-system' || name === 'colour-contrast') {
    if (isRef2(plan)) return solution(beat,'colour-system','ref2-roles').fix;
    if (/lime/i.test(original) || original.toLowerCase().includes(sampledLime)) return solution(beat,'literal-ref-hue','no-lime').fix+' Separate the reading text by lightness.';
  }
  let pair = ({
    'backed-claim':['backed-claim','invent-promise'], 'one-ask':['one-ask','extra-ask'], 'one-core':['one-core','extra-ask'],
    intensity:['intensity','grid-cadence']
  })[name];
  if (['poster-lead','attention'].includes(name) && item.beat?.fires?.length) pair = [name,'plan-fidelity'];
  if (name === 'reference-rhythm' && plan.study?.targets) pair = [name,'effect-spacing'];
  if (['voice-by-role','title-hierarchy'].includes(name) && ['sub','small'].includes(item.role)) pair = [name,'caption-floor'];
  if (['motivate-cut','thought-end'].includes(name)) pair = [name,'beat-sync'];
  if (name === 'pace' && item.beat?.broll) {
    const shot = Holds.annotate(typeof item.beat.broll === 'object' ? item.beat.broll : {},item.beat);
    const hold = shot.beatType === 'hero-broll' ? 'broll-payoff-hold' : 'broll-min-hold';
    return original+' '+solution(shot,name,hold).fix+' Allow at least '+Holds.brollHold(shot).need+' s.';
  }
  if (name === 'ease-depth' && plan.study?.placement === 'mixed' && item.beat && /^(?:title|entrance)/.test(item.fire?.id) && !item.fire?.fields?.layer) {
    const winner = activeRules(beat,[id('ref-title-above'),id('ref-title-beside')])[0];
    if (winner) return original.replace('on the mixed plane',catalog.system[winner.rule].demands['title-side']+' the head');
  }
  const fix = pair && solution(beat,...pair)?.fix;
  return fix ? original+' '+fix : original;
}
const intersects = (a,b) => {
  if (!Number.isFinite(a.at) || !Number.isFinite(b.at)) return false;
  return a.at === b.at || a.at < (b.end ?? b.at) && b.at < (a.end ?? a.at);
};
function finding(rule,f,plan,all) {
  const beats = plan.beats || [];
  const located = beats.find(b => f.at === 'beat-'+b.n || b.start <= f.at && f.at < b.end);
  const b = {...located,referenceId:plan.study?.id};
  // Some older readers aggregate several concerns in one check. A whole-beat
  // density measurement cannot fail Murch's seam decision merely by sharing the reader.
  if (rule.scope === 'seam' && f.check === 'cut-sense' && ['flat','busy','more with less'].includes(f.drift))
    return {applies:false};
  if (located && rule.scope === 'beat' && !applies(b,rule)) return {applies:false};
  if (located && typeof f.at === 'string' &&
      (rule.scope === 'hook' && located !== beats[0] || rule.scope === 'close' && located !== beats.at(-1)))
    return {applies:false};
  const shot = Holds.shotsOf(plan).find(s => intersects(f,{at:s.at,end:s.at+duration(s)}));
  let pair, beat = b;
  if (removesElement(f.fix || '')) {
    pair = ['preserve-richness','simplify-by-removal'];
  } else if (shot && ['even','still','flat','busy','more with less'].includes(f.drift)) {
    beat = shot;
    pair = [shot.beatType === 'hero-broll' ? 'broll-payoff-hold' : 'broll-min-hold','judge-cut-faster'];
  } else if (['on the beat','mid-thought','no reason','cut-on-word'].includes(f.drift)) {
    beat = {...beat,beatType:'seam'};
    pair = ['thought-end','beat-sync'];
  } else if (f.drift === 'brand-icon') {
    beat = {...beat,beatType:'name-drop'};
    pair = ['named-mark','budget-on-name'];
  } else if (['behind','title-vs-head','title-zone'].includes(f.drift)) {
    pair = ['ease-depth','safe-face-zone'];
  } else if (f.drift === 'hard to read') {
    pair = ['clean-type','contrast-by-glow'];
  } else if (f.drift === 'title at cut' && all.some(g => ['last line','last word','unread'].includes(g.drift) && intersects(f,g))) {
    pair = ['reading-hold','title-at-cut'];
  } else if (f.check === 'edit-sense' && f.drift === 'transitions' && plan.study?.targets?.transitions_per_10s > 0) {
    pair = ['eye-richness','effect-spacing'];
    // The reader flags more than one blend in ten. Only relax that upper bound when
    // it would force the measured edit below the two-way eye check's lower bound.
    const counts = /(\d+) of (?:the )?(\d+) cuts/.exec(f.what);
    const wanted = Math.round(plan.study.targets.transitions_per_10s * (plan.beats?.at(-1)?.end || 0)/10);
    if (counts && solution(beat,...pair)?.winner === 'eye-richness' &&
        Math.max(1,Math.floor(Number(counts[2])/10)) < Math.ceil(2*wanted/3) && +counts[1] <= wanted)
      return {applies:false};
  } else if (isRef2(plan) && ['many colours','title-colors'].includes(f.drift)) {
    pair = ['colour-system','ref2-roles'];
  } else if (f.check === 'eye' && f.drift === 'kinetic' && all.some(g => g.drift === 'two leads')) {
    pair = ['preserve-richness','simplify-by-removal'];
  }
  const result = pair && solution(beat,...pair);
  if (result) return {applies:true,fix:result.fix};
  return {applies:true};
}
// Ref2 has two headline inks. Its authorised white support is a third drawn colour.
// Keep all other two-way comparisons, including excessive counts and wrong inks.
function eyeTargets(draft,refs) {
  const colors = [...new Set([...(draft.titleColors || []),...(draft.titles || []).map(t => t.fill)].filter(Boolean).map(c => c.toLowerCase()))];
  if (colors.length !== 3 || !colors.every(c => /^#[0-9a-f]{6}$/.test(c))) return refs;
  const {plain} = require('../caption-look.cjs'), type = require('../type-sense/index.cjs');
  const white = c => plain(c) && [1,3,5].every(i => parseInt(c.slice(i,i+2),16) >= 224);
  if (colors.filter(white).length !== 1) return refs;
  return refs.map(ref => {
    const beat = {beatType:'reel',referenceId:ref.id};
    if (solution(beat,'eye-title-colors','ref2-roles')?.winner !== 'ref2-roles') return ref;
    const inks = (ref.palette || []).filter(p => ['title fill','accent'].includes(p.role));
    if (inks.length !== 2 || !inks.every(p => colors.some(c => !white(c) && type.distance(c,p.hex) <= type.LIMITS.palette.same))) return ref;
    return {...ref,targets:{...ref.targets,max_title_colors:Math.max(colors.length,ref.targets.max_title_colors)}};
  });
}
// A shorter exit at a cut is a candidate only after the required reading and word holds.
function readableExit(title,end,plan,final) {
  if (end >= title.end) return true;
  const craft = require('../craft-sense/index.cjs');
  const spoken = (plan?.beats || []).filter(b => b.start < end && b.end > title.start)
    .flatMap(b => String(b.said || '').toLowerCase().match(/[\p{L}\p{N}]+/gu) || []);
  const words = String(title.text || '').toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
  const unheard = words.filter(w => !spoken.includes(w)).length;
  const lastWord = Math.max(-Infinity,...(title.words || []).map(w => +w[0]).filter(Number.isFinite));
  return end-title.start >= Math.max(craft.need(unheard),final ? craft.LIMITS.holds.lastLine : 0)
    && end >= lastWord+craft.LIMITS.holds.tail;
}
module.exports = {appliesAt,choice,finding,removesElement,eyeTargets,readableExit};
