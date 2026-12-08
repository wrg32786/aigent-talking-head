// Locates book decisions and edit proposals on Studio's beat and shot clock.
// In: a compiled rule, a Studio beat, or an assembled insert
// Out: normalized beat type, duration in seconds and half-open applicability band
'use strict';
const data = require('./precedence.json');
const {BEAT_TYPES} = require('./contracts.cjs');
const aliases = {hero:'hero-broll', reveal:'payoff', transition:'seam', number:'proof', name:'name-drop', close:'cta'};
const normalize = value => {
  const key = String(value || '').trim().toLowerCase().replace(/b-roll/g,'broll').replace(/[ _]/g,'-');
  return Object.hasOwn(aliases,key) ? aliases[key] : key;
};
function beatType(beat = {}) {
  if (beat.payoff === true || beat.hero === true) return beat.hero ? 'hero-broll' : 'payoff';
  const labels = [beat.beatType, beat.role, beat.kind, ...(beat.moments || []), beat.type, beat.sense?.class, beat.sense?.kind];
  return labels.map(normalize).find(id => BEAT_TYPES.includes(id)) || (beat.broll ? 'broll' : 'talking-point');
}
function duration(beat) {
  const value = beat.dur ?? beat.duration ?? beat.seconds ?? (beat.end - (beat.start ?? beat.at));
  return Number.isFinite(+value) ? Math.max(0,+value) : 0;
}
function scopeOf(rule) {
  const id = rule.rule || rule.id || rule;
  const spec = data.book[id] || data.system[id] || {};
  const group = spec.scope || ({role:'all',motion:'all',beat:'picture'}[rule.scope] || rule.scope);
  const structural = {hook:'hook',close:'close',seam:'seam',insert:'insert',beat:'picture'}[rule.scope];
  const types = rule.beatTypes ?? rule.scope?.beatTypes ?? spec.beatTypes ?? data.scopes[group] ?? data.scopes.all;
  const [min,max] = rule.lengthBand || rule.scope?.lengthBand || (Array.isArray(rule.scope?.length) && rule.scope.length) || (Array.isArray(rule.length) && rule.length) || spec.length || [];
  return {beatTypes: BEAT_TYPES.filter(t => types.includes(t) && (!structural || data.scopes[structural].includes(t))),length:[min ?? 0,max ?? Infinity]};
}
function applies(beat, rule) {
  const {beatTypes,length:[min,max]} = scopeOf(rule), seconds = duration(beat);
  const mode = data.system[rule.rule || rule.id || rule]?.mode;
  if (mode === 'ref2' && String(beat.referenceId || '').split('/').at(-1) !== 'DgX1p06g24W') return false;
  return beatTypes.includes(beatType(beat)) && seconds >= min && seconds < max;
}
module.exports = {scopeOf,beatType,duration,applies};
