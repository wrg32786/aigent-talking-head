// Resolves simultaneous editing demands on one target after intersecting their scopes.
// In: compiled book rules, competing system proposals, a beat and optional measured eye studies
// Out: scoped winning rules and a pairwise audit with explicit or missing resolutions
'use strict';
const data = require('./precedence.json');
const {brollHold} = require('./broll-hold.cjs');
const {scopeOf, applies, beatType} = require('./scope.cjs');
const studies = [
  require('../../library/eye/seed-david-garcia/DfcnXbpOozx.json'),
  require('../../library/eye/kalylsfilms/DgX1p06g24W.json')
];
const idOf = r => r.rule || r.id || r;
const compareId = (a,b) => a < b ? -1 : a > b ? 1 : 0;
const specOf = r => data.book[idOf(r)] || data.system[idOf(r)] || {};
const demands = r => r.demands || (r.target && r.demand ? {[r.target]:r.demand} : specOf(r).demands);
const tier = r => data.order.indexOf(r.tier || specOf(r).tier);
const systemRules = Object.keys(data.system).map(rule => ({rule,...data.system[rule]}));
const byId = new Map(systemRules.map(r => [r.rule,r]));
function overlap(a,b) {
  const A = scopeOf(a), B = scopeOf(b), beatTypes = A.beatTypes.filter(t => B.beatTypes.includes(t));
  const length = [Math.max(A.length[0],B.length[0]),Math.min(A.length[1],B.length[1])];
  return beatTypes.length && length[1] > length[0] ? {beatTypes,length} : null;
}
function conflicts(rules) {
  const rows = [], sorted = [...rules].sort((a,b) => compareId(idOf(a),idOf(b)));
  for (const [i,a] of sorted.entries()) {
    const name = idOf(a), left = demands(a);
    if (!left || tier(a) < 0) {
      rows.push({a:name,b:'policy inventory',target:'unmapped',scope:scopeOf(a),resolution:null});
      continue;
    }
    for (const b of sorted.slice(i+1)) {
      const right = demands(b), scope = overlap(a,b);
      if (!right || !scope) continue;
      for (const target of Object.keys(left).sort()) {
        const x = left[target], y = right[target];
        if (y == null || x === y || data.compatible[target]?.some(pair => pair.includes(x) && pair.includes(y))) continue;
        const other = idOf(b);
        const entry = data.resolutions.find(p => p.target === target &&
          ((p.a.includes(name) && p.b.includes(other)) || (p.b.includes(name) && p.a.includes(other))));
        const winner = tier(a) < tier(b) ? name : tier(b) < tier(a) ? other : null;
        const resolution = entry && (winner || entry.metric) ? {winner,metric:entry.metric || null,fix:entry.fix} : null;
        rows.push({a:name,b:other,target,scope,resolution});
      }
    }
  }
  return rows;
}
function support(rule, beat, target, metric, refs) {
  const type = beatType(beat), want = demands(rule)[target];
  // Each sampled title is one observation. A study with no samples on this kind of beat abstains.
  let count = 0;
  for (const ref of refs) {
    const windows = data.references[ref.id]?.[type] || [];
    count += (ref.titles || []).filter(t => windows.some(([a,b]) => t.t >= a && t.t < b) && t[metric] === want).length;
  }
  return count;
}
function activeRules(beat, rules, refs = studies) {
  const invariant = byId.get('preserve-richness');
  const scoped = rules.filter(r => applies(beat,r) && (!beat.target || demands(r)?.[beat.target] != null));
  // Even a lone removal proposal is subject to the gate's permanent invariant.
  const candidates = scoped.some(r => demands(r)?.inventory === 'subtract') && !scoped.some(r => idOf(r) === invariant.rule)
    ? [...scoped,invariant] : scoped;
  const rows = conflicts(candidates), incompatible = new Map(), votes = new Map();
  const register = (a,b) => {
    if (!incompatible.has(a)) incompatible.set(a,new Set());
    incompatible.get(a).add(b);
  };
  for (const row of rows) {
    if (!row.resolution) throw new Error('Unresolved editing rule: '+row.a+' / '+row.b+' ('+row.target+')');
    if (row.target === 'shot-hold' && Number.isFinite(beat.proposedDuration) && brollHold({...beat,dur:beat.proposedDuration}).ok) continue;
    if (beat.target && row.target !== beat.target) continue;
    register(row.a,row.b); register(row.b,row.a);
    if (row.resolution.metric) {
      for (const id of [row.a,row.b]) {
        const r = candidates.find(r => idOf(r) === id);
        votes.set(id,support(r,beat,row.target,row.resolution.metric,refs));
      }
    }
  }
  const sorted = [...candidates].sort((a,b) => tier(a)-tier(b) ||
    (votes.get(idOf(b)) || 0)-(votes.get(idOf(a)) || 0) || compareId(idOf(a),idOf(b)));
  const retained = [];
  for (const r of sorted) if (!retained.some(w => incompatible.get(idOf(w))?.has(idOf(r)))) retained.push(r);
  return retained.filter(r => scoped.includes(r));
}
module.exports = {scopeOf,activeRules,conflicts,systemRules};
