// Enumerates decisions from the actual beat plan.
// In: a compiled rule scope and the planned lines and fires
// Out: addressable beat, seam, role or element records
'use strict';
const roles = ['hero','accent','sub','small'];
function targets(scope, plan) {
  const beats = plan.beats || [];
  const rows = beats.map((beat,i) => ({at:'beat-'+beat.n, beat, previous:beats[i-1], i, plan}));
  switch (scope) {
    case 'insert': return require('./broll-hold.cjs').shotsOf(plan).map(shot => ({shot,at:shot.key,plan}));
    case 'reel': return [{at:'reel',plan}];
    case 'hook': return rows.slice(0,1);
    case 'close': return rows.slice(-1);
    case 'beat': return rows;
    case 'seam': return [...(plan.timeline?.seams || []), ...rows.slice(1).map(r => ({...r,at:'seam-'+r.previous.n+'-'+r.beat.n}))];
    case 'role': return roles.map(role => ({at:'title-'+role,role,plan}));
    case 'motion': return [...(plan.timeline?.motion || []).map(m => ({...m,plan})), ...rows.flatMap(r => (r.beat.fires || []).flatMap((fire,i) => {
      const moves = [fire.id,...['entrance','build','effect','exit'].flatMap(k => fire.fields?.[k] ? [k+'-'+fire.fields[k]] : [])];
      return moves.map(move => ({...r,fire,move,at:r.at+'/'+(i+1)+'/'+move}));
    }))];
  }
}
module.exports = {targets};
